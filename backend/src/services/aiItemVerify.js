const dbManager = require('../config/database');

const AI_SETTINGS_KEY = 'ai_settings';

const DEFAULT_AI_SETTINGS = {
  enabled: false,
  host: '192.168.0.99',
  port: 11434,
  model: 'llama3.1',
  timeout_ms: 60000
};

function normalizeAiSettings(input = {}) {
  return {
    enabled: input.enabled === true || input.enabled === 1 || input.enabled === '1',
    host: String(input.host || DEFAULT_AI_SETTINGS.host).trim(),
    port: parseInt(input.port, 10) || DEFAULT_AI_SETTINGS.port,
    model: String(input.model || DEFAULT_AI_SETTINGS.model).trim(),
    timeout_ms: parseInt(input.timeout_ms, 10) || DEFAULT_AI_SETTINGS.timeout_ms
  };
}

function getAiSettings(db) {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(AI_SETTINGS_KEY);
  if (!row || !row.value) return { ...DEFAULT_AI_SETTINGS };
  try {
    return normalizeAiSettings(JSON.parse(row.value));
  } catch (err) {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

function saveAiSettings(db, settingsInput) {
  const settings = normalizeAiSettings(settingsInput);
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = CURRENT_TIMESTAMP
  `).run(AI_SETTINGS_KEY, JSON.stringify(settings));
  return settings;
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function normalizeText(text) {
  return tokenize(text).join(' ');
}

function extractModelTokens(text) {
  const raw = String(text || '').toUpperCase();
  const candidates = raw.match(/[A-Z]*\d+[A-Z0-9-]*/g) || [];
  // Include roman suffix style model variants as separate token: "2175 II"
  const roman = raw.match(/\b[IVX]{1,4}\b/g) || [];
  return Array.from(new Set([...candidates, ...roman]));
}

function findBrandToken(tokens) {
  const knownBrands = [
    'epson', 'brother', 'dell', 'hp', 'lenovo', 'canon', 'seagate', 'dlink', 'tp', 'link',
    'samsung', 'lg', 'intel', 'amd', 'nvidia', 'asus', 'acer'
  ];
  return tokens.find(t => knownBrands.includes(t)) || '';
}

function inferItemClass(tokens) {
  const text = tokens.join(' ');
  const hasAny = words => words.some(w => text.includes(w));
  if (hasAny(['ribbon', 'toner', 'cartridge', 'powder', 'ink', 'drum'])) return 'consumable';
  if (hasAny(['adapter', 'cable', 'case', 'cover', 'battery', 'charger'])) return 'accessory';
  if (hasAny(['printer', 'laptop', 'desktop', 'monitor', 'switch', 'router'])) return 'main_unit';
  return 'unknown';
}

function extractJsonObject(text) {
  const str = String(text || '').trim();
  const first = str.indexOf('{');
  const last = str.lastIndexOf('}');
  if (first >= 0 && last > first) {
    const maybe = str.slice(first, last + 1);
    try {
      return JSON.parse(maybe);
    } catch (err) {
      return null;
    }
  }
  return null;
}

function sanitizeClassification(parsed, inputName) {
  const safe = parsed || {};
  return {
    brand: String(safe.brand || '').trim() || null,
    model: String(safe.model || '').trim() || null,
    item_class: ['main_unit', 'consumable', 'accessory', 'unknown'].includes(String(safe.item_class || '').trim())
      ? String(safe.item_class).trim()
      : 'unknown',
    category: String(safe.category || '').trim() || null,
    attributes: Array.isArray(safe.attributes) ? safe.attributes.slice(0, 8).map(x => String(x)) : [],
    input_name: inputName
  };
}

async function callOllamaGenerate(settings, prompt) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), settings.timeout_ms);
  try {
    const res = await fetch(`http://${settings.host}:${settings.port}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: settings.model,
        prompt,
        stream: false
      }),
      signal: controller.signal
    });

    if (!res.ok) {
      throw new Error(`AI server error: ${res.status}`);
    }
    const data = await res.json();
    return String(data?.response || '');
  } finally {
    clearTimeout(timeoutId);
  }
}

function scoreCandidate(inputInfo, itemName) {
  const inputTokens = inputInfo.tokens;
  const itemTokens = tokenize(itemName);
  const itemModels = extractModelTokens(itemName);
  let score = 0;

  // Strong exact-name rule
  if (normalizeText(inputInfo.raw) === normalizeText(itemName)) score += 100;

  // Brand weighting
  if (inputInfo.brand && itemTokens.includes(inputInfo.brand)) score += 15;

  // Model weighting
  const modelOverlap = inputInfo.models.filter(m => itemModels.includes(m)).length;
  score += modelOverlap * 25;

  // Type/class keywords overlap
  const overlap = inputTokens.filter(t => itemTokens.includes(t)).length;
  score += Math.min(overlap, 8) * 2;

  // Penalize if brand present but mismatched
  if (inputInfo.brand && !itemTokens.includes(inputInfo.brand)) score -= 8;

  return score;
}

function pickCandidateItemsV2(items, inputName, classification, limit = 20) {
  const tokens = tokenize(inputName);
  const brand = (classification.brand || '').toLowerCase();
  const models = extractModelTokens(inputName);
  const inputClass = classification.item_class || inferItemClass(tokens);

  const scored = items.map(it => {
    const s = scoreCandidate(
      { raw: inputName, tokens, brand, models, item_class: inputClass },
      it.name
    );
    return { ...it, _score: s };
  });

  scored.sort((a, b) => b._score - a._score || String(a.name).localeCompare(String(b.name)));
  // strict threshold to avoid random unrelated suggestions
  return scored.filter(x => x._score >= 8).slice(0, limit);
}

function deterministicFallback(inputName, classification, candidates) {
  const top = candidates[0];
  if (!top) {
    return {
      verdict: 'new_item_likely',
      matches: [],
      reason: 'No close candidates found by deterministic filters.',
      confidence: 85
    };
  }
  if (top._score >= 45) {
    return {
      verdict: 'duplicate_likely',
      matches: candidates.slice(0, 3).map(x => x.name),
      reason: 'High deterministic similarity on brand/model tokens.',
      confidence: 88
    };
  }
  if (top._score >= 20) {
    return {
      verdict: 'possible_variant',
      matches: candidates.slice(0, 3).map(x => x.name),
      reason: 'Partial model/type overlap; manual review needed.',
      confidence: 60
    };
  }
  return {
    verdict: 'new_item_likely',
    matches: [],
    reason: 'Candidates are weak similarity only.',
    confidence: 75
  };
}

async function verifyItemWithAi(inputName) {
  const db = dbManager.getInstance();
  const settings = getAiSettings(db);
  if (!settings.enabled) {
    throw new Error('AI verification is disabled in settings');
  }

  const itemName = String(inputName || '').trim();
  if (!itemName) {
    throw new Error('Item name is required');
  }

  const allItems = db.prepare('SELECT id, name FROM items ORDER BY id DESC').all();

  // Step 1: classification
  const classifyPrompt = [
    'Classify this inventory item name into structured JSON.',
    `Item Name: "${itemName}"`,
    'Return JSON only:',
    '{"brand":"", "model":"", "item_class":"main_unit|consumable|accessory|unknown", "category":"", "attributes":["..."]}'
  ].join('\n');

  let classification = null;
  try {
    const raw = await callOllamaGenerate(settings, classifyPrompt);
    classification = sanitizeClassification(extractJsonObject(raw), itemName);
  } catch (err) {
    const tokens = tokenize(itemName);
    classification = {
      brand: findBrandToken(tokens) || null,
      model: extractModelTokens(itemName).join(' ') || null,
      item_class: inferItemClass(tokens),
      category: null,
      attributes: [],
      input_name: itemName
    };
  }

  const candidates = pickCandidateItemsV2(allItems, itemName, classification, 20);

  // short-circuit: no relevant candidates
  if (candidates.length === 0) {
    return {
      input_name: itemName,
      verdict: 'new_item_likely',
      matches: [],
      reason: 'No relevant existing candidates found.',
      confidence: 90,
      classification,
      candidates: []
    };
  }

  // Step 2: duplicate decision
  const decisionPrompt = [
    'Decide if inventory item is duplicate / variant / new item.',
    `Input item: "${itemName}"`,
    `Classification JSON: ${JSON.stringify(classification)}`,
    'Candidate existing item names:',
    ...candidates.slice(0, 12).map((c, idx) => `${idx + 1}. ${c.name}`),
    'Rules:',
    '- Handle spelling mistakes and abbreviation expansion.',
    '- Model variant suffixes (II/III/PRO/PLUS etc.) can indicate possible_variant.',
    '- Never return unrelated random matches.',
    'Return JSON only:',
    '{"verdict":"duplicate_likely|possible_variant|new_item_likely","matches":["name1","name2"],"reason":"short reason","confidence":0-100}'
  ].join('\n');

  let parsed = null;
  try {
    const rawDecision = await callOllamaGenerate(settings, decisionPrompt);
    parsed = extractJsonObject(rawDecision);
  } catch (err) {
    parsed = null;
  }

  if (!parsed) {
    parsed = deterministicFallback(itemName, classification, candidates);
  }

  const allowedVerdicts = ['duplicate_likely', 'possible_variant', 'new_item_likely'];
  const verdict = allowedVerdicts.includes(parsed.verdict) ? parsed.verdict : 'possible_variant';
  let matches = Array.isArray(parsed.matches) ? parsed.matches.slice(0, 5) : [];
  // keep only matches present in candidate list to avoid unrelated hallucinations
  const candidateNames = new Set(candidates.map(x => x.name));
  matches = matches.filter(m => candidateNames.has(m));
  if (matches.length === 0 && verdict !== 'new_item_likely') {
    matches = candidates.slice(0, 3).map(x => x.name);
  }

  const confidence = Math.max(0, Math.min(100, parseInt(parsed.confidence, 10) || 0));
  const reason = String(parsed.reason || '').trim() || 'Reason not provided.';

  return {
    input_name: itemName,
    verdict,
    matches,
    reason,
    confidence,
    classification,
    candidates: candidates.map(x => x.name)
  };
}

module.exports = {
  DEFAULT_AI_SETTINGS,
  getAiSettings,
  saveAiSettings,
  verifyItemWithAi
};
