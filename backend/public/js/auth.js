// public/js/auth.js
// Global cache for items used in stock dropdown search
let allItemsForSelect = [];
let allItemsForHistory = [];
let allItemsForScrapSelect = [];
const ITEM_FORM_LAST_LOCATION_KEY = 'ims_last_item_location';
let aiSettingsCache = {
  enabled: false,
  host: '',
  port: 11434,
  model: '',
  timeout_ms: 60000
};

// Add this helper function at the top of auth.js
function formatDate(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  const day   = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year  = d.getFullYear();
  const hrs   = String(d.getHours()).padStart(2, '0');
  const mins  = String(d.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hrs}:${mins}`;
}


async function handleLogin() {
  const usernameInput = document.getElementById('login-username');
  const passwordInput = document.getElementById('login-password');
  const errorDiv = document.getElementById('login-error');
  const loginBtn = document.getElementById('login-btn');
  if (loginBtn && loginBtn.disabled) return;

  errorDiv.classList.add('hidden');
  errorDiv.textContent = '';

  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (!username || !password) {
    errorDiv.textContent = 'Username and password required';
    errorDiv.classList.remove('hidden');
    return;
  }

  loginBtn.disabled = true;

  try {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });

        localStorage.setItem('ims_token', res.token);
    localStorage.setItem('ims_user', JSON.stringify(res.user));
    showAppLayout();
    showView('view-stock');
    loadStock();
    loadItems();
    loadDepartmentsAndRoles();
    loadUsers();

  } catch (err) {
    errorDiv.textContent = err.message || 'Login failed';
    errorDiv.classList.remove('hidden');
  } finally {
    loginBtn.disabled = false;
  }
}

function showLoginSection() {
  document.getElementById('login-section').classList.remove('hidden');
  document.getElementById('app-layout').classList.add('hidden');
  document.getElementById('user-info').textContent = '';
}


function showAppLayout() {
  document.getElementById('login-section').classList.add('hidden');
  document.getElementById('app-layout').classList.remove('hidden');

  const userInfoSpan = document.getElementById('user-info');
  const userJson = localStorage.getItem('ims_user');
  if (userJson) {
    const user = JSON.parse(userJson);
    userInfoSpan.textContent = `${user.username} (${user.role})`;
	 initializeRoleBasedUI(user);
	 initStockItemSelect();
	 initTransactionDates();
  }

}

// helper to render receive serial inputs based on current qty + item
function renderReceiveSerialInputs(item) {
  const container = document.getElementById('receive-serials-container');
  container.innerHTML = '';
  if (!item || !item.has_serial) return;
  const qty = parseInt(document.getElementById('receive-qty').value, 10) || 0;
  for (let i = 1; i <= qty; i++) {
    const div = document.createElement('div');
    div.className = 'field';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.placeholder = `Serial Number ${i}`;
    inp.style.width = '100%';
    div.appendChild(inp);
    container.appendChild(div);
  }
}

// fetch available serials from backend and render checkboxes in issue form
async function loadIssueSerialCheckboxes(item) {
  const container = document.getElementById('issue-serials-container');
  container.innerHTML = '';
  if (!item || !item.has_serial) return;
  try {
    const res = await apiRequest(`/api/stock/item-units?item_id=${item.id}&status=in_stock`);
    const units = res.data || [];
    if (units.length === 0) {
      container.textContent = '(no available serials)';
      return;
    }
    units.forEach(u => {
      const div = document.createElement('div');
      div.style.fontSize = '13px';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = u.serial_number;
      cb.id = `issue-sn-${u.id}`;
      const label = document.createElement('label');
      label.htmlFor = cb.id;
      label.textContent = `${u.serial_number} (In Stock)`;
      div.appendChild(cb);
      div.appendChild(label);
      container.appendChild(div);
    });
  } catch (e) {
    container.textContent = '(could not load serials)';
  }
}

// ===== NEW FUNCTION: Role-based UI control =====
function initializeRoleBasedUI(user) {
  const role = user.role;

  // Get all sidebar buttons
  const btnStock        = document.querySelector('[data-view="view-stock"]');
  const btnItems        = document.querySelector('[data-view="view-items"]');
  const btnTransactions = document.querySelector('[data-view="view-transactions"]');
  const btnScrap        = document.querySelector('[data-view="view-scrap"]');
  const btnMasters      = document.querySelector('[data-view="view-masters"]');
  const btnReports      = document.querySelector('[data-view="view-reports"]');
  const btnSettings     = document.querySelector('[data-view="view-settings"]');

  // Hide all first
  if (btnStock)        btnStock.style.display        = 'none';
  if (btnItems)        btnItems.style.display        = 'none';
  if (btnTransactions) btnTransactions.style.display = 'none';
  if (btnScrap)        btnScrap.style.display        = 'none';
  if (btnMasters)      btnMasters.style.display      = 'none';
  if (btnReports)      btnReports.style.display      = 'none';
  if (btnSettings)     btnSettings.style.display     = 'none';

  // Show based on role
  if (role === 'super_admin') {
    if (btnStock)        btnStock.style.display        = 'block';
    if (btnItems)        btnItems.style.display        = 'block';
    if (btnTransactions) btnTransactions.style.display = 'block';
    if (btnScrap)        btnScrap.style.display        = 'block';
    if (btnMasters)      btnMasters.style.display      = 'block';
    if (btnReports)      btnReports.style.display      = 'block';
    if (btnSettings)     btnSettings.style.display     = 'block';

  } else if (role === 'department_admin') {
    if (btnStock)        btnStock.style.display        = 'block';
    if (btnItems)        btnItems.style.display        = 'block';
    if (btnTransactions) btnTransactions.style.display = 'block';
    if (btnScrap)        btnScrap.style.display        = 'block';
    if (btnReports)      btnReports.style.display      = 'block';
    // Masters - hidden

  } else if (role === 'store_keeper') {
    if (btnStock)        btnStock.style.display        = 'block';
    if (btnTransactions) btnTransactions.style.display = 'block';
    if (btnScrap)        btnScrap.style.display        = 'block';
    // Items, Masters, Reports - hidden

  } else if (role === 'technician' || role === 'auditor') {
    if (btnStock)        btnStock.style.display        = 'block';
    if (btnTransactions) btnTransactions.style.display = 'block';
    if (btnScrap)        btnScrap.style.display        = 'block';

  } else if (role === 'viewer') {
    if (btnStock)        btnStock.style.display        = 'block';
    // Items, Transactions, Masters, Reports - hidden
  }

  // Add Item button - only department_admin
  const addItemBtn = document.getElementById('add-item-btn');
  if (addItemBtn) {
    addItemBtn.style.display = 
      role === 'department_admin' ? 'block' : 'none';
  }
}




async function loadStock() {
  const messageDiv = document.getElementById('stock-message');
  const tbody = document.querySelector('#stock-table tbody');

  messageDiv.classList.add('hidden');
  messageDiv.textContent = '';

  tbody.innerHTML = '<tr><td colspan="7">Loading...</td></tr>';

  try {
    const res = await apiRequest('/api/stock');
    const rows = res.data || [];

    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7">No stock records.</td></tr>';
      return;
    }

    tbody.innerHTML = '';
    rows.forEach(row => {
      const tr = document.createElement('tr');
      tr.style.cursor = 'pointer';
      let availableDisplay = row.quantity_available;
      if (row.has_serial) {
        availableDisplay = `Available: ${row.available_units || 0} | Issued: ${row.issued_units || 0}`;
      }
      tr.innerHTML = `
        <td>${row.item_id}</td>
        <td>${row.name}</td>
        <td>${row.category || ''}</td>
        <td>${row.unit || ''}</td>
        <td>${row.quantity_on_hand}</td>
        <td>${row.quantity_reserved}</td>
        <td>${availableDisplay}</td>
		<td>${row.location_name || ''}</td>
      `;
      tr.addEventListener('click', () => {
        // select item in dropdown and trigger change so info box appears
        const sel = document.getElementById('stock-item-select');
        if (sel) {
          sel.value = row.item_id;
          sel.dispatchEvent(new Event('change'));
        }
      });
      tbody.appendChild(tr);
    });

    messageDiv.textContent = 'Stock loaded successfully';
    messageDiv.classList.remove('hidden');
  } catch (err) {
    tbody.innerHTML = '<tr><td colspan="7">Failed to load stock.</td></tr>';
    messageDiv.textContent = err.message || 'Error loading stock';
    messageDiv.classList.remove('hidden');
  }
}

function rebuildItemSelectOptions(filterText = '') {
  const itemSelect = document.getElementById('stock-item-select');
  if (!itemSelect) return;

  const search = filterText.toLowerCase().trim();
  const terms = search ? search.split(/\s+/) : [];

  itemSelect.innerHTML = '';

  const filtered = allItemsForSelect.filter(it => {
    if (!search) return true;
    const name = (it.name || '').toLowerCase();
    // multi-word AND match
    return terms.every(t => name.includes(t));
  });

  if (filtered.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '(No matching items)';
    itemSelect.appendChild(opt);
    return;
  }

  filtered.forEach(it => {
    const opt = document.createElement('option');
    opt.value = it.id;
    opt.textContent = `${it.id} - ${it.name}`;
    itemSelect.appendChild(opt);
  });
}

function expandFilterDropdown(selectEl) {
  if (!selectEl) return;
  selectEl.size = Math.min(Math.max(selectEl.options.length, 2), 8);
}

function collapseFilterDropdown(selectEl) {
  if (!selectEl) return;
  selectEl.size = 1;
}

function normalizeItemName(name) {
  return String(name || '').toLowerCase().trim().replace(/\s+/g, ' ');
}

function isItemAddMode() {
  const btn = document.getElementById('add-item-btn');
  return !!btn && !btn.dataset.editingId;
}

function getExactDuplicateItem(nameText) {
  const target = normalizeItemName(nameText);
  if (!target) return null;
  return allItemsForSelect.find(it => normalizeItemName(it.name) === target) || null;
}

function setItemDuplicateUI(duplicateItem) {
  const hint = document.getElementById('item-duplicate-hint');
  const addBtn = document.getElementById('add-item-btn');
  if (!hint || !addBtn) return;

  if (!isItemAddMode()) {
    hint.classList.add('hidden');
    hint.textContent = '';
    addBtn.disabled = false;
    return;
  }

  if (duplicateItem) {
    hint.textContent = `Item already found: ${duplicateItem.name} (ID: ${duplicateItem.id}). No need to create again.`;
    hint.classList.remove('hidden');
    addBtn.disabled = true;
  } else {
    hint.classList.add('hidden');
    hint.textContent = '';
    addBtn.disabled = false;
  }
}

function hideItemNameSuggestions() {
  const suggestions = document.getElementById('item-name-suggestions');
  if (!suggestions) return;
  suggestions.classList.add('hidden');
  suggestions.innerHTML = '';
}

function rebuildItemNameSuggestions(filterText = '') {
  const suggestions = document.getElementById('item-name-suggestions');
  if (!suggestions) return;

  const search = String(filterText || '').toLowerCase().trim();
  const terms = search ? search.split(/\s+/) : [];
  suggestions.innerHTML = '';

  if (!search || !isItemAddMode()) {
    hideItemNameSuggestions();
    return;
  }

  const filtered = allItemsForSelect.filter(it => {
    const name = String(it.name || '').toLowerCase();
    return terms.every(t => name.includes(t));
  });

  if (filtered.length === 0) {
    hideItemNameSuggestions();
    return;
  }

  filtered.forEach(it => {
    const opt = document.createElement('option');
    opt.value = String(it.id);
    opt.textContent = `${it.id} - ${it.name}`;
    suggestions.appendChild(opt);
  });

  suggestions.size = Math.min(Math.max(filtered.length, 2), 8);
  suggestions.classList.remove('hidden');
}

function applyItemDuplicateGuard() {
  const input = document.getElementById('item-name');
  if (!input) return;
  setItemDuplicateUI(getExactDuplicateItem(input.value));
}

function initItemNameDuplicateGuard() {
  const input = document.getElementById('item-name');
  const suggestions = document.getElementById('item-name-suggestions');
  if (!input || !suggestions) return;
  if (input.dataset.boundDuplicateGuard === '1') return;

  input.addEventListener('input', () => {
    rebuildItemNameSuggestions(input.value);
    applyItemDuplicateGuard();
  });

  input.addEventListener('keydown', e => {
    if ((e.key === 'ArrowDown' || e.key === 'Enter') && !suggestions.classList.contains('hidden')) {
      e.preventDefault();
      if (suggestions.options.length > 0) {
        suggestions.selectedIndex = 0;
        suggestions.focus();
      }
    }
  });

  suggestions.addEventListener('change', () => {
    const selected = suggestions.options[suggestions.selectedIndex];
    if (!selected) return;
    const item = allItemsForSelect.find(it => String(it.id) === String(selected.value));
    if (!item) return;
    input.value = item.name || '';
    applyItemDuplicateGuard();
    hideItemNameSuggestions();
  });

  suggestions.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      suggestions.dispatchEvent(new Event('change', { bubbles: true }));
      input.focus();
    }
  });

  document.addEventListener('click', e => {
    if (e.target !== input && e.target !== suggestions) {
      hideItemNameSuggestions();
    }
  });

  input.dataset.boundDuplicateGuard = '1';
}

function getUniqueItemCategories() {
  const set = new Set();
  allItemsForSelect.forEach(it => {
    const cat = String(it.category || '').trim();
    if (cat) set.add(cat);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function hideItemCategorySuggestions() {
  const suggestions = document.getElementById('item-category-suggestions');
  if (!suggestions) return;
  suggestions.classList.add('hidden');
  suggestions.innerHTML = '';
}

function rebuildItemCategorySuggestions(filterText = '') {
  const suggestions = document.getElementById('item-category-suggestions');
  if (!suggestions) return;

  const search = String(filterText || '').toLowerCase().trim();
  const terms = search ? search.split(/\s+/) : [];
  suggestions.innerHTML = '';

  if (!search) {
    hideItemCategorySuggestions();
    return;
  }

  const filtered = getUniqueItemCategories().filter(cat => {
    const lower = cat.toLowerCase();
    return terms.every(t => lower.includes(t));
  });

  if (filtered.length === 0) {
    hideItemCategorySuggestions();
    return;
  }

  filtered.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    suggestions.appendChild(opt);
  });

  suggestions.classList.remove('hidden');
  suggestions.size = Math.min(Math.max(filtered.length, 2), 8);
}

function initItemCategorySuggestionControls() {
  const input = document.getElementById('item-category');
  const suggestions = document.getElementById('item-category-suggestions');
  if (!input || !suggestions) return;
  if (input.dataset.boundCategorySuggest === '1') return;

  input.addEventListener('input', () => {
    rebuildItemCategorySuggestions(input.value);
  });

  input.addEventListener('keydown', e => {
    if ((e.key === 'ArrowDown' || e.key === 'Enter') && !suggestions.classList.contains('hidden')) {
      e.preventDefault();
      if (suggestions.options.length > 0) {
        suggestions.selectedIndex = 0;
        suggestions.focus();
      }
    }
  });

  suggestions.addEventListener('change', () => {
    const selected = suggestions.options[suggestions.selectedIndex];
    if (!selected) return;
    input.value = selected.value;
    suggestions.classList.add('hidden');
  });

  suggestions.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      suggestions.dispatchEvent(new Event('change', { bubbles: true }));
      input.focus();
    }
  });

  document.addEventListener('click', e => {
    if (e.target !== input && e.target !== suggestions) {
      suggestions.classList.add('hidden');
    }
  });

  input.dataset.boundCategorySuggest = '1';
}

function getUniqueItemLocations() {
  const set = new Set();
  allItemsForSelect.forEach(it => {
    const loc = String(it.location_name || '').trim();
    if (loc) set.add(loc);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function normalizeLooseFilterText(value) {
  return String(value || '').toLowerCase().replace(/-/g, '').replace(/\s+/g, ' ').trim();
}

function getLastItemLocation() {
  return sessionStorage.getItem(ITEM_FORM_LAST_LOCATION_KEY) || '';
}

function saveLastItemLocation(location) {
  const clean = String(location || '').trim();
  if (!clean) return;
  sessionStorage.setItem(ITEM_FORM_LAST_LOCATION_KEY, clean);
}

function applyItemFormSessionDefaults() {
  if (!isItemAddMode()) return;
  const unitInput = document.getElementById('item-unit');
  const locInput = document.getElementById('item-location');
  if (unitInput && !String(unitInput.value || '').trim()) {
    unitInput.value = 'Nos';
  }
  if (locInput && !String(locInput.value || '').trim()) {
    const lastLoc = getLastItemLocation();
    if (lastLoc) locInput.value = lastLoc;
  }
}

function rebuildItemLocationSuggestions(filterText = '') {
  const suggestions = document.getElementById('item-location-suggestions');
  if (!suggestions) return;
  const search = normalizeLooseFilterText(filterText);
  const terms = search ? search.split(/\s+/) : [];
  suggestions.innerHTML = '';

  if (!search) {
    suggestions.classList.add('hidden');
    return;
  }

  const filtered = getUniqueItemLocations().filter(loc => {
    const lower = normalizeLooseFilterText(loc);
    return terms.every(t => lower.includes(t));
  });

  if (filtered.length === 0) {
    suggestions.classList.add('hidden');
    return;
  }

  filtered.forEach(loc => {
    const opt = document.createElement('option');
    opt.value = loc;
    opt.textContent = loc;
    suggestions.appendChild(opt);
  });

  suggestions.classList.remove('hidden');
  suggestions.size = Math.min(Math.max(filtered.length, 2), 8);
}

function initItemLocationSuggestionControls() {
  const input = document.getElementById('item-location');
  const suggestions = document.getElementById('item-location-suggestions');
  if (!input || !suggestions) return;
  if (input.dataset.boundLocationSuggest === '1') return;

  input.addEventListener('input', () => {
    rebuildItemLocationSuggestions(input.value);
  });

  input.addEventListener('keydown', e => {
    if ((e.key === 'ArrowDown' || e.key === 'Enter') && !suggestions.classList.contains('hidden')) {
      e.preventDefault();
      if (suggestions.options.length > 0) {
        suggestions.selectedIndex = 0;
        suggestions.focus();
      }
    }
  });

  suggestions.addEventListener('change', () => {
    const selected = suggestions.options[suggestions.selectedIndex];
    if (!selected) return;
    input.value = selected.value;
    suggestions.classList.add('hidden');
  });

  suggestions.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      suggestions.dispatchEvent(new Event('change', { bubbles: true }));
      input.focus();
    }
  });

  document.addEventListener('click', e => {
    if (e.target !== input && e.target !== suggestions) {
      suggestions.classList.add('hidden');
    }
  });

  input.dataset.boundLocationSuggest = '1';
}


async function loadItems() {
  const tbody = document.querySelector('#items-table tbody');
  const msg = document.getElementById('item-message');
  const err = document.getElementById('item-error');
  const itemSelect = document.getElementById('stock-item-select');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  tbody.innerHTML = '<tr><td colspan="5">Loading...</td></tr>';
  if (itemSelect) {
    itemSelect.innerHTML = '<option value="">Loading...</option>';
  }

  try {
    const res = await apiRequest('/api/items');
    const items = res.data || [];
	// cache for search
    allItemsForSelect = items;

    if (items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5">No items found.</td></tr>';
      if (itemSelect) itemSelect.innerHTML = '<option value="">No items</option>';
      hideItemNameSuggestions();
      hideItemCategorySuggestions();
      setItemDuplicateUI(null);
      applyItemFormSessionDefaults();
      updateItemAIVerifyButtonVisibility();
      return;
    }

    tbody.innerHTML = '';
        items.forEach(it => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${it.id}</td>
        <td>${it.name}</td>
        <td>${it.category || ''}</td>
        <td>${it.unit || ''}</td>
        <td>${it.has_serial ? 'Yes' : 'No'}</td>
        <td>${it.min_quantity}</td>
        <td>${it.location_name || ''}</td>
        <td>
          <button class="item-edit-btn" data-item-id="${it.id}" style="padding:4px 8px; font-size:12px; margin-right:4px;">Edit</button>
          <button class="item-delete-btn" data-item-id="${it.id}" style="padding:4px 8px; font-size:12px; background:#dc2626;">Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    });


    //if (itemSelect) {
    //  itemSelect.innerHTML = '';
    //  items.forEach(it => {
    //    const opt = document.createElement('option');
    //    opt.value = it.id;
    //    opt.textContent = `${it.id} - ${it.name}`;
    //    itemSelect.appendChild(opt);
    //  });
    //}
	rebuildItemSelectOptions();
    rebuildItemNameSuggestions(document.getElementById('item-name')?.value || '');
    rebuildItemCategorySuggestions(document.getElementById('item-category')?.value || '');
    rebuildItemLocationSuggestions(document.getElementById('item-location')?.value || '');
    applyItemDuplicateGuard();
    applyItemFormSessionDefaults();
    updateItemAIVerifyButtonVisibility();
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="5">Failed to load items.</td></tr>';
    if (itemSelect) itemSelect.innerHTML = '<option value="">Error loading items</option>';
    err.textContent = e.message || 'Error loading items';
    err.classList.remove('hidden');
  }
}


// Show selected item info in stock operations
function initStockItemSelect() {
  const select = document.getElementById('stock-item-select');
  if (!select) return;

  // handle keyboard navigation (arrow keys + enter)
  select.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) {
      // defer slightly to let browser update the selected option
      setTimeout(() => {
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }, 10);
    }
  });

  select.addEventListener('change', async function () {
    const itemId = parseInt(this.value, 10);
    const infoDiv = document.getElementById('selected-item-info');

    // clear serial-related sections regardless
    document.getElementById('receive-serials-container').innerHTML = '';
    document.getElementById('issue-serials-container').innerHTML = '';

    if (!itemId) {
      infoDiv.style.display = 'none';
      return;
    }

    try {
      // Get stock info for selected item
      const stockRes = await apiRequest('/api/stock');
      const stockItems = stockRes.data || [];
      const stockItem = stockItems.find(s => s.item_id === itemId);

      // Get item details
      const itemRes = await apiRequest(`/api/items/${itemId}`);
      const item = itemRes.data;

      // Fill info div
      document.getElementById('info-item-name').textContent = item.name;
      document.getElementById('info-category').textContent  = item.category || '-';
      document.getElementById('info-unit').textContent      = item.unit || '-';
      document.getElementById('info-location').textContent  = item.location_name || '-';
      document.getElementById('info-min-qty').textContent   = item.min_quantity || 0;
      document.getElementById('info-has-serial').textContent =
        item.has_serial ? 'Has Serial: YES' : 'Has Serial: NO';
      document.getElementById('info-has-serial').style.color = item.has_serial ? '#0369a1' : '#444';

      if (stockItem) {
        document.getElementById('info-on-hand').textContent  = stockItem.quantity_on_hand || 0;
        document.getElementById('info-reserved').textContent = stockItem.quantity_reserved || 0;
        document.getElementById('info-available').textContent = stockItem.quantity_available || 0;
      } else {
        document.getElementById('info-on-hand').textContent  = 0;
        document.getElementById('info-reserved').textContent = 0;
        document.getElementById('info-available').textContent = 0;
      }

      // show / prepare serial inputs
      if (item.has_serial) {
        // attach listener on qty field to render receive inputs
        const receiveQty = document.getElementById('receive-qty');
        receiveQty.addEventListener('input', () => renderReceiveSerialInputs(item));
        // initial rendering in case qty already entered
        renderReceiveSerialInputs(item);

        // load available unit checkboxes for issue form
        await loadIssueSerialCheckboxes(item);
      }

      // Show info div
      infoDiv.style.display = 'block';

    } catch (err) {
      console.error('Item info error:', err.message);
      infoDiv.style.display = 'none';
    }
  });
}


// Set default dates for receive/issue forms
function initTransactionDates() {
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

  const receiveDate = document.getElementById('receive-date');
  const issueDate   = document.getElementById('issue-date');

  if (receiveDate) receiveDate.value = today;
  if (issueDate)   issueDate.value   = today;
}



async function populateHistoryItemsDropdown() {
  const select = document.getElementById('history-item');
  const searchInput = document.getElementById('history-item-search');
  if (!select) return;

  try {
    const res = await apiRequest('/api/items');
    allItemsForHistory = res.data || [];
    rebuildHistoryItemOptions(searchInput ? searchInput.value : '');
  } catch (e) {
    // simple fallback
    select.innerHTML = '<option value="">(Error loading items)</option>';
  }
}

function canCorrectTransactions() {
  const userJson = localStorage.getItem('ims_user');
  if (!userJson) return false;
  try {
    const user = JSON.parse(userJson);
    return user.role === 'super_admin' || user.role === 'department_admin';
  } catch (e) {
    return false;
  }
}

function rebuildHistoryItemOptions(filterText = '') {
  const select = document.getElementById('history-item');
  if (!select) return;

  const currentValue = select.value;
  const search = filterText.toLowerCase().trim();
  const terms = search ? search.split(/\s+/) : [];

  const filtered = allItemsForHistory.filter(it => {
    if (!search) return true;
    const name = (it.name || '').toLowerCase();
    return terms.every(t => name.includes(t));
  });

  select.innerHTML = '';

  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = 'All Items';
  select.appendChild(allOpt);

  filtered.forEach(it => {
    const opt = document.createElement('option');
    opt.value = it.id;
    opt.textContent = `${it.id} - ${it.name}`;
    select.appendChild(opt);
  });

  // auto-select single unique match while typing; otherwise keep "All Items".
  if (search && filtered.length === 1) {
    select.value = String(filtered[0].id);
  } else if (currentValue && filtered.some(it => String(it.id) === String(currentValue))) {
    select.value = currentValue;
  } else {
    select.value = '';
  }
}

function expandHistoryItemDropdown() {
  const select = document.getElementById('history-item');
  if (!select) return;
  const visibleRows = Math.min(Math.max(select.options.length, 2), 8);
  select.size = visibleRows;
}

function collapseHistoryItemDropdown() {
  const select = document.getElementById('history-item');
  if (!select) return;
  select.size = 1;
}

function initHistoryItemFilterControls() {
  const searchInput = document.getElementById('history-item-search');
  const select = document.getElementById('history-item');
  if (!searchInput || !select) return;
  if (searchInput.dataset.bound === '1') return;

  searchInput.addEventListener('input', () => {
    rebuildHistoryItemOptions(searchInput.value);
    // Show filtered list immediately while typing.
    expandHistoryItemDropdown();
  });

  // ArrowDown / Enter in search field moves focus to dropdown for keyboard selection.
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault();
      if (select.options.length > 1 && select.selectedIndex <= 0) {
        select.selectedIndex = 1;
      }
      expandHistoryItemDropdown();
      select.focus();
    }
  });

  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim()) {
      expandHistoryItemDropdown();
    }
  });

  // Arrow key or Enter on dropdown should commit currently highlighted selection.
  select.addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) {
      setTimeout(() => {
        select.dispatchEvent(new Event('change', { bubbles: true }));
        if (e.key === 'Enter') {
          collapseHistoryItemDropdown();
        }
      }, 10);
    }
  });

  // Mouse selection should keep normal behavior and then collapse list.
  select.addEventListener('change', () => {
    collapseHistoryItemDropdown();
  });

  // Collapse when user clicks outside filter controls.
  document.addEventListener('click', e => {
    if (e.target !== searchInput && e.target !== select) {
      collapseHistoryItemDropdown();
    }
  });

  searchInput.dataset.bound = '1';
}

async function loadHistory() {
  const tbody = document.querySelector('#history-table tbody');
  const errDiv = document.getElementById('history-error');
  const itemSelect = document.getElementById('history-item');
  const fromInput = document.getElementById('history-from');
  const toInput = document.getElementById('history-to');

  if (!tbody) return;

  errDiv.classList.add('hidden');
  errDiv.textContent = '';
  tbody.innerHTML = '<tr><td colspan="12">Loading...</td></tr>';

  const params = new URLSearchParams();

  if (itemSelect && itemSelect.value) {
    params.append('item_id', itemSelect.value);
  }
  if (fromInput && fromInput.value) {
    params.append('from', fromInput.value);
  }
  if (toInput && toInput.value) {
    params.append('to', toInput.value);
  }
const typeSelect = document.getElementById('history-type');
if (typeSelect && typeSelect.value) {
  params.append('type', typeSelect.value);
}

  const query = params.toString() ? `?${params.toString()}` : '';

  try {
    const res = await apiRequest(`/api/stock/history${query}`);
    const rows = res.data || [];
    const allowCorrection = canCorrectTransactions();

    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="12">No transactions found.</td></tr>';
      return;
    }

    tbody.innerHTML = '';
    rows.forEach(r => {
      const tr = document.createElement('tr');
      const entryMode = (r.entry_mode || 'NORMAL').toUpperCase();
      const isVoid = Number(r.is_void) === 1;

      const qtyDisplay =
        r.movement_type === 'ISSUE' ? `-${r.quantity}` : `+${r.quantity}`;

      let status = 'NORMAL';
      if (isVoid) status = 'VOIDED';
      else if (entryMode === 'REVERSAL') status = 'REVERSAL ENTRY';
      else if (entryMode === 'VOID') status = 'VOID ENTRY';
      else if (entryMode === 'ADJUSTMENT') status = 'ADJUSTMENT';

      const canActOnRow =
        allowCorrection &&
        !isVoid &&
        entryMode === 'NORMAL' &&
        !r.parent_history_id;

      const actionHtml = canActOnRow
        ? `<button class="history-reverse-btn" data-history-id="${r.id}" style="padding:4px 8px; font-size:12px; margin-right:4px;">Reverse</button>
           <button class="history-void-btn" data-history-id="${r.id}" style="padding:4px 8px; font-size:12px; background:#b91c1c;">Void</button>`
        : '-';

      tr.innerHTML = `
        <td>${formatDate(r.created_at)}</td> 
        <td>${r.item_name || ''}</td>
        <td>${r.movement_type}</td>
        <td>${r.serial_number || ''}</td>
        <td>${qtyDisplay}</td>
        <td>${r.stock_before}</td>
        <td>${r.stock_after}</td>
        <td>${r.reference || ''}</td>
        <td>${r.issued_to || ''}</td>
        <td>${r.created_by_username || ''}</td>
        <td>${status}</td>
        <td>${actionHtml}</td>
      `;
      tbody.appendChild(tr);
    });
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="12">Failed to load history.</td></tr>';
    errDiv.textContent = e.message || 'Error loading history';
    errDiv.classList.remove('hidden');
  }
}

async function handleReverseTransaction(historyId) {
  const errDiv = document.getElementById('history-error');
  errDiv.classList.add('hidden');
  errDiv.textContent = '';

  const reason = prompt('Enter reversal reason (mandatory):');
  if (reason === null) return;
  const trimmed = reason.trim();
  if (!trimmed) {
    errDiv.textContent = 'Reversal reason is required';
    errDiv.classList.remove('hidden');
    return;
  }

  try {
    await apiRequest(`/api/stock/reverse/${historyId}`, {
      method: 'POST',
      body: JSON.stringify({ reason: trimmed })
    });
    await loadHistory();
    await loadStock();
    await loadLowStock();
  } catch (e) {
    errDiv.textContent = e.message || 'Failed to reverse transaction';
    errDiv.classList.remove('hidden');
  }
}

async function handleVoidTransaction(historyId) {
  const errDiv = document.getElementById('history-error');
  errDiv.classList.add('hidden');
  errDiv.textContent = '';

  const reason = prompt('Enter void reason (mandatory):');
  if (reason === null) return;
  const trimmed = reason.trim();
  if (!trimmed) {
    errDiv.textContent = 'Void reason is required';
    errDiv.classList.remove('hidden');
    return;
  }

  if (!confirm('This will void the original transaction with full audit trail. Continue?')) {
    return;
  }

  try {
    await apiRequest(`/api/stock/void/${historyId}`, {
      method: 'POST',
      body: JSON.stringify({ reason: trimmed })
    });
    await loadHistory();
    await loadStock();
    await loadLowStock();
  } catch (e) {
    errDiv.textContent = e.message || 'Failed to void transaction';
    errDiv.classList.remove('hidden');
  }
}



async function loadDepartmentsAndRoles() {
  const deptSelect = document.getElementById('user-dept');
  const roleSelect = document.getElementById('user-role');

  if (!deptSelect || !roleSelect) return;

  deptSelect.innerHTML = '<option value="">Loading...</option>';
  roleSelect.innerHTML = '<option value="">Loading...</option>';

  try {
    const [deptRes, roleRes] = await Promise.all([
      apiRequest('/api/departments'),
      apiRequest('/api/roles')
    ]);

    if (deptRes.data && deptRes.data.length > 0) {
      deptSelect.innerHTML = '<option value="">-- Select Department --</option>';
      deptRes.data.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.id;
        opt.textContent = `${d.code || ''} ${d.name}`.trim();
        deptSelect.appendChild(opt);
      });
    } else {
      deptSelect.innerHTML = '<option value="">No departments</option>';
    }

    if (roleRes.data && roleRes.data.length > 0) {
      roleSelect.innerHTML = '<option value="">-- Select Role --</option>';
      roleRes.data.forEach(r => {
        const opt = document.createElement('option');
        opt.value = r.id;
        opt.textContent = r.name;
        opt.dataset.roleName = r.name;
        roleSelect.appendChild(opt);
      });
    } else {
      roleSelect.innerHTML = '<option value="">No roles</option>';
    }

    updateUserDepartmentRequirement();
  } catch (e) {
    deptSelect.innerHTML = '<option value="">Error loading</option>';
    roleSelect.innerHTML = '<option value="">Error loading</option>';
  }
}

function isSuperAdminRoleSelected() {
  const roleSelect = document.getElementById('user-role');
  if (!roleSelect) return false;
  const selected = roleSelect.options[roleSelect.selectedIndex];
  if (!selected) return false;
  const roleName = String(selected.dataset.roleName || selected.textContent || '').trim().toLowerCase();
  return roleName === 'super_admin';
}

function updateUserDepartmentRequirement() {
  const deptSelect = document.getElementById('user-dept');
  const deptLabel = document.querySelector('label[for="user-dept"]');
  if (!deptSelect) return;

  const optional = isSuperAdminRoleSelected();
  if (optional) {
    deptSelect.value = '';
    deptSelect.disabled = true;
    if (deptLabel) deptLabel.textContent = 'Department (Optional for super_admin)';
  } else {
    deptSelect.disabled = false;
    if (deptLabel) deptLabel.textContent = 'Department';
  }
}

async function loadUsers() {
  const tbody = document.querySelector('#users-table tbody');
  const err = document.getElementById('user-error');

  if (!tbody) return;

  err.classList.add('hidden');
  err.textContent = '';
  tbody.innerHTML = '<tr><td colspan="7">Loading...</td></tr>';

  try {
    const res = await apiRequest('/api/users');
    const users = res.data || [];

    if (users.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7">No users found.</td></tr>';
      return;
    }

    tbody.innerHTML = '';
    users.forEach(u => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${u.id}</td>
        <td>${u.username}</td>
        <td>${u.full_name || ''}</td>
        <td>${u.department_name || ''}</td>
        <td>${u.role_name || ''}</td>
        <td>${u.email || ''}</td>
        <td>${u.is_active ? 'Yes' : 'No'}</td>
        <td>
          <button class="user-edit-btn" data-user-id="${u.id}" style="padding:4px 8px; font-size:12px; margin-right:4px;">Edit</button>
          <button class="user-delete-btn" data-user-id="${u.id}" style="padding:4px 8px; font-size:12px; background:#dc2626;">Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="7">Failed to load users.</td></tr>';
    err.textContent = e.message || 'Error loading users';
    err.classList.remove('hidden');
  }
}

async function loadDepartmentsForMaster() {
  const tbody = document.querySelector('#departments-table tbody');
  const msg = document.getElementById('dept-message');
  const err = document.getElementById('dept-error');

  if (!tbody) return;

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';
  tbody.innerHTML = '<tr><td colspan="4">Loading...</td></tr>';

  try {
    const res = await apiRequest('/api/departments');
    const depts = res.data || [];

    if (depts.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4">No departments found.</td></tr>';
      return;
    }

        tbody.innerHTML = '';
    depts.forEach(d => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${d.id}</td>
        <td>${d.code || ''}</td>
        <td>${d.name}</td>
        <td></td>
        <td>
          <button class="edit-btn" data-dept-id="${d.id}" style="padding:4px 8px; font-size:12px; margin-right:4px;">Edit</button>
          <button class="delete-btn" data-dept-id="${d.id}" style="padding:4px 8px; font-size:12px; background:#dc2626;">Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    });


    msg.textContent = `${depts.length} department(s) loaded`;
    msg.classList.remove('hidden');
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="4">Failed to load departments.</td></tr>';
    err.textContent = e.message || 'Error loading departments';
    err.classList.remove('hidden');
  }
}

async function loadLowStock() {
  const tbody = document.querySelector('#low-stock-table tbody');
  const msg = document.getElementById('low-stock-message');

  if (!tbody) return;

  msg.textContent = '';
  tbody.innerHTML = '<tr><td colspan="3">Loading...</td></tr>';

  try {
    const res = await apiRequest('/api/stock/low');
    const lowItems = res.data || [];

    if (lowItems.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" style="color:#059669;">No low stock items</td></tr>';
      return;
    }

    tbody.innerHTML = '';
    lowItems.forEach(item => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="font-weight:500;">${item.name}</td>
        <td style="color:#dc2626;">${item.quantity_on_hand || 0}</td>
        <td style="color:#ea580c;">${item.min_quantity}</td>
      `;
      tbody.appendChild(tr);
    });

    msg.textContent = `${lowItems.length} item(s) below minimum stock`;
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="3">Failed to load low stock data</td></tr>';
    msg.textContent = 'Error loading low stock';
  }
}

async function loadStockSummary() {
  const summaryDiv = document.getElementById('stock-summary');
  const errDiv = document.getElementById('reports-error');

  if (!summaryDiv) return;

  errDiv.classList.add('hidden');
  errDiv.textContent = '';
  summaryDiv.innerHTML = 'Loading...';

  try {
    const [stockRes, itemsRes] = await Promise.all([
      apiRequest('/api/stock'),
      apiRequest('/api/items')
    ]);

    const stockItems = stockRes.data || [];
    const totalItems = itemsRes.data ? itemsRes.data.length : 0;
    const stockedItems = stockItems.filter(s => s.quantity_on_hand > 0).length;
    const totalStock = stockItems.reduce((sum, s) => sum + (s.quantity_on_hand || 0), 0);

    summaryDiv.innerHTML = `
      <div>Total Items: <strong>${totalItems}</strong></div>
      <div>Items in Stock: <strong>${stockedItems}</strong></div>
      <div>Total Quantity: <strong>${totalStock}</strong></div>
    `;
  } catch (e) {
    summaryDiv.innerHTML = 'Failed to load summary';
    errDiv.textContent = e.message || 'Summary error';
    errDiv.classList.remove('hidden');
  }
}

async function loadMovementSummary() {
  const summaryDiv = document.getElementById('movement-summary');
  const fromInput = document.getElementById('report-from');
  const toInput = document.getElementById('report-to');
  const errDiv = document.getElementById('reports-error');

  if (!summaryDiv) return;

  errDiv.classList.add('hidden');
  errDiv.textContent = '';
  summaryDiv.innerHTML = 'Loading...';

  const params = new URLSearchParams();
  if (fromInput && fromInput.value) params.append('from', fromInput.value);
  if (toInput && toInput.value) params.append('to', toInput.value);
  const query = params.toString() ? `?${params.toString()}` : '';

  try {
    const res = await apiRequest(`/api/stock/history${query}`);
    const history = res.data || [];

    const receiveTotal = history
      .filter(h => h.movement_type === 'RECEIVE')
      .reduce((sum, h) => sum + h.quantity, 0);
    const issueTotal = history
      .filter(h => h.movement_type === 'ISSUE')
      .reduce((sum, h) => sum + h.quantity, 0);
    const netMovement = receiveTotal - issueTotal;
    const totalTxns = history.length;

    summaryDiv.innerHTML = `
      <div>📥 Received: <strong>${receiveTotal}</strong></div>
      <div>📤 Issued: <strong>${issueTotal}</strong></div>
      <div>📊 Net: <strong>${netMovement >= 0 ? '+' : ''}${netMovement}</strong></div>
      <div>📝 Transactions: <strong>${totalTxns}</strong></div>
    `;
  } catch (e) {
    summaryDiv.innerHTML = 'Failed to load movement summary';
    errDiv.textContent = e.message || 'Movement summary error';
    errDiv.classList.remove('hidden');
  }
}

async function loadEmailSettings() {
  const msg = document.getElementById('settings-message');
  const err = document.getElementById('settings-error');

  if (!msg || !err) return;
  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  try {
    const res = await apiRequest('/api/settings/email');
    const s = res.data || {};

    document.getElementById('email-alert-enabled').checked = !!s.enabled;
    document.getElementById('email-alert-schedule').value = s.schedule || 'weekly';
    document.getElementById('smtp-host').value = s.smtp_host || '192.168.0.3';
    document.getElementById('smtp-port').value = s.smtp_port || 587;
    document.getElementById('smtp-from-email').value = s.from_email || '';
    document.getElementById('smtp-from-password').value = s.from_password || '';

    const testFrom = document.getElementById('test-from-email');
    if (testFrom && !testFrom.value) {
      testFrom.value = s.from_email || '';
    }
  } catch (e) {
    err.textContent = e.message || 'Failed to load email settings';
    err.classList.remove('hidden');
  }
}

async function handleSaveEmailSettings() {
  const msg = document.getElementById('settings-message');
  const err = document.getElementById('settings-error');
  const saveBtn = document.getElementById('save-email-settings-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  const payload = {
    enabled: document.getElementById('email-alert-enabled').checked ? 1 : 0,
    schedule: document.getElementById('email-alert-schedule').value,
    smtp_host: document.getElementById('smtp-host').value.trim(),
    smtp_port: parseInt(document.getElementById('smtp-port').value, 10) || 587,
    from_email: document.getElementById('smtp-from-email').value.trim(),
    from_password: document.getElementById('smtp-from-password').value
  };

  if (!payload.smtp_host) {
    err.textContent = 'SMTP host is required';
    err.classList.remove('hidden');
    return;
  }
  if (!payload.from_email) {
    err.textContent = 'From email is required';
    err.classList.remove('hidden');
    return;
  }
  if (!payload.from_password) {
    err.textContent = 'From email password is required';
    err.classList.remove('hidden');
    return;
  }

  saveBtn.disabled = true;
  try {
    const res = await apiRequest('/api/settings/email', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    msg.textContent = res.message || 'Email settings saved';
    msg.classList.remove('hidden');

    const testFrom = document.getElementById('test-from-email');
    if (testFrom && !testFrom.value) {
      testFrom.value = payload.from_email;
    }
  } catch (e) {
    err.textContent = e.message || 'Failed to save email settings';
    err.classList.remove('hidden');
  } finally {
    saveBtn.disabled = false;
  }
}

async function handleTestEmailSettings() {
  const msg = document.getElementById('settings-message');
  const err = document.getElementById('settings-error');
  const testBtn = document.getElementById('test-email-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  const from_email = document.getElementById('test-from-email').value.trim();
  const to_email = document.getElementById('test-to-email').value.trim();

  if (!from_email || !to_email) {
    err.textContent = 'Both test from email and test to email are required';
    err.classList.remove('hidden');
    return;
  }

  const payload = {
    smtp_host: document.getElementById('smtp-host').value.trim(),
    smtp_port: parseInt(document.getElementById('smtp-port').value, 10) || 587,
    from_email,
    from_password: document.getElementById('smtp-from-password').value,
    to_email
  };

  testBtn.disabled = true;
  try {
    const res = await apiRequest('/api/settings/email/test', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    msg.textContent = res.message || 'Test email sent';
    msg.classList.remove('hidden');
  } catch (e) {
    err.textContent = e.message || 'Failed to send test email';
    err.classList.remove('hidden');
  } finally {
    testBtn.disabled = false;
  }
}

function updateItemAIVerifyButtonVisibility() {
  const btn = document.getElementById('item-ai-verify-btn');
  if (!btn) return;
  if (aiSettingsCache.enabled) btn.classList.remove('hidden');
  else btn.classList.add('hidden');
}

async function loadAISettings() {
  const msg = document.getElementById('settings-message');
  const err = document.getElementById('settings-error');
  if (!msg || !err) return;

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  try {
    const res = await apiRequest('/api/settings/ai');
    const s = res.data || {};

    aiSettingsCache = {
      enabled: !!s.enabled,
      host: s.host || '',
      port: s.port || 11434,
      model: s.model || '',
      timeout_ms: s.timeout_ms || 60000
    };

    const aiEnabled = document.getElementById('ai-enabled');
    const aiHost = document.getElementById('ai-host');
    const aiPort = document.getElementById('ai-port');
    const aiModel = document.getElementById('ai-model');
    const aiTimeout = document.getElementById('ai-timeout-ms');
    if (aiEnabled) aiEnabled.checked = aiSettingsCache.enabled;
    if (aiHost) aiHost.value = aiSettingsCache.host;
    if (aiPort) aiPort.value = aiSettingsCache.port;
    if (aiModel) aiModel.value = aiSettingsCache.model;
    if (aiTimeout) aiTimeout.value = aiSettingsCache.timeout_ms;
  } catch (e) {
    // no UI error needed outside settings page
  } finally {
    updateItemAIVerifyButtonVisibility();
  }
}

async function handleSaveAISettings() {
  const msg = document.getElementById('settings-message');
  const err = document.getElementById('settings-error');
  const saveBtn = document.getElementById('save-ai-settings-btn');
  if (!msg || !err || !saveBtn) return;

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  const payload = {
    enabled: document.getElementById('ai-enabled')?.checked ? 1 : 0,
    host: document.getElementById('ai-host')?.value.trim(),
    port: parseInt(document.getElementById('ai-port')?.value, 10) || 11434,
    model: document.getElementById('ai-model')?.value.trim() || 'llama3.1',
    timeout_ms: parseInt(document.getElementById('ai-timeout-ms')?.value, 10) || 60000
  };

  if (!payload.host) {
    err.textContent = 'AI host is required';
    err.classList.remove('hidden');
    return;
  }

  saveBtn.disabled = true;
  try {
    const res = await apiRequest('/api/settings/ai', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    msg.textContent = res.message || 'AI settings saved';
    msg.classList.remove('hidden');
    aiSettingsCache = {
      enabled: !!payload.enabled,
      host: payload.host,
      port: payload.port,
      model: payload.model,
      timeout_ms: payload.timeout_ms
    };
  } catch (e) {
    err.textContent = e.message || 'Failed to save AI settings';
    err.classList.remove('hidden');
  } finally {
    saveBtn.disabled = false;
    updateItemAIVerifyButtonVisibility();
  }
}

async function handleVerifyItemWithAI() {
  const input = document.getElementById('item-name');
  const box = document.getElementById('item-ai-result');
  const btn = document.getElementById('item-ai-verify-btn');
  if (!input || !box || !btn) return;

  const itemName = input.value.trim();
  if (!itemName) {
    box.textContent = 'Enter item name before AI verification.';
    box.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  box.textContent = 'Checking with AI...';
  box.classList.remove('hidden');

  try {
    const res = await apiRequest('/api/ai/verify-item', {
      method: 'POST',
      body: JSON.stringify({ item_name: itemName })
    });
    const d = res.data || {};
    const verdictText =
      d.verdict === 'duplicate_likely' ? 'Likely Duplicate' :
      d.verdict === 'new_item_likely' ? 'Likely New Item' :
      'Possible Variant';
    const matches = Array.isArray(d.matches) && d.matches.length
      ? d.matches.join(', ')
      : 'None';
    const cls = d.classification || {};
    const classificationHtml = `
      <div style="margin-top:6px;"><strong>Classification</strong></div>
      <div>Brand: ${cls.brand || '-'}</div>
      <div>Model: ${cls.model || '-'}</div>
      <div>Class: ${cls.item_class || '-'}</div>
      <div>Category: ${cls.category || '-'}</div>
    `;

    box.innerHTML = `
      <div><strong>AI Result: ${verdictText}</strong> (confidence: ${d.confidence || 0}%)</div>
      <div style="margin-top:4px;">Matches: ${matches}</div>
      <div style="margin-top:4px;">Reason: ${d.reason || '-'}</div>
      ${classificationHtml}
      <div style="margin-top:6px; color:#475569;">Warning only. You can continue based on your review.</div>
    `;
  } catch (e) {
    box.textContent = `AI check failed: ${e.message || 'unknown error'}. You can continue normal create flow.`;
  } finally {
    btn.disabled = false;
  }
}

function showScrapMessage(text, isError = false) {
  const msg = document.getElementById('scrap-message');
  const err = document.getElementById('scrap-error');
  if (!msg || !err) return;
  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';
  if (isError) {
    err.textContent = text;
    err.classList.remove('hidden');
  } else {
    msg.textContent = text;
    msg.classList.remove('hidden');
  }
}

function toggleScrapSourceFields() {
  const source = document.getElementById('scrap-source-type')?.value;
  const master = document.getElementById('scrap-master-fields');
  const legacy = document.getElementById('scrap-legacy-fields');
  if (!master || !legacy) return;
  if (source === 'LEGACY_ITEM') {
    master.classList.add('hidden');
    legacy.classList.remove('hidden');
  } else {
    legacy.classList.add('hidden');
    master.classList.remove('hidden');
  }
}

function rebuildScrapItemOptions(filterText = '') {
  const sel = document.getElementById('scrap-item-id');
  if (!sel) return;
  const search = String(filterText || '').toLowerCase().trim();
  const terms = search ? search.split(/\s+/) : [];

  const filtered = allItemsForScrapSelect.filter(it => {
    if (!search) return true;
    const name = String(it.name || '').toLowerCase();
    return terms.every(t => name.includes(t));
  });

  sel.innerHTML = '<option value="">-- Select Item --</option>';
  filtered.forEach(it => {
    const opt = document.createElement('option');
    opt.value = it.id;
    opt.textContent = `${it.id} - ${it.name}`;
    sel.appendChild(opt);
  });
}

function initScrapItemFilterControls() {
  const input = document.getElementById('scrap-item-search');
  const sel = document.getElementById('scrap-item-id');
  if (!input || !sel) return;
  if (input.dataset.bound === '1') return;

  input.addEventListener('input', () => {
    rebuildScrapItemOptions(input.value);
    expandFilterDropdown(sel);
  });

  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault();
      if (sel.options.length > 1 && sel.selectedIndex <= 0) sel.selectedIndex = 1;
      expandFilterDropdown(sel);
      sel.focus();
    }
  });

  sel.addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) {
      setTimeout(() => {
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        if (e.key === 'Enter') collapseFilterDropdown(sel);
      }, 10);
    }
  });

  sel.addEventListener('change', () => {
    collapseFilterDropdown(sel);
  });

  document.addEventListener('click', e => {
    if (e.target !== input && e.target !== sel) {
      collapseFilterDropdown(sel);
    }
  });

  input.dataset.bound = '1';
}

async function loadScrapItemsDropdown() {
  const sel = document.getElementById('scrap-item-id');
  if (!sel) return;
  sel.innerHTML = '<option value="">Loading...</option>';
  try {
    const res = await apiRequest('/api/items');
    allItemsForScrapSelect = res.data || [];
    const input = document.getElementById('scrap-item-search');
    rebuildScrapItemOptions(input ? input.value : '');
  } catch (e) {
    sel.innerHTML = '<option value="">Failed to load items</option>';
  }
}

async function loadScrapLocations() {
  const sel = document.getElementById('scrap-location-id');
  if (!sel) return;
  sel.innerHTML = '<option value="">Loading...</option>';
  try {
    const res = await apiRequest('/api/scrap/locations');
    const rows = res.data || [];
    sel.innerHTML = '<option value="">-- Select Scrap Location --</option>';
    rows.forEach(r => {
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = `${r.code ? r.code + ' - ' : ''}${r.name}`;
      sel.appendChild(opt);
    });
  } catch (e) {
    sel.innerHTML = '<option value="">Failed to load locations</option>';
  }
}

function currentUserRole() {
  try {
    const user = JSON.parse(localStorage.getItem('ims_user') || '{}');
    return String(user.role || '');
  } catch (e) {
    return '';
  }
}

function canManageScrapLocations() {
  const role = currentUserRole();
  return role === 'super_admin' || role === 'department_admin';
}

async function handleAddScrapLocation() {
  if (!canManageScrapLocations()) {
    showScrapMessage('Only department_admin or super_admin can add scrap location', true);
    return;
  }
  const code = document.getElementById('scrap-location-code')?.value.trim() || '';
  const name = document.getElementById('scrap-location-name')?.value.trim() || '';
  if (!name) {
    showScrapMessage('Scrap location name is required', true);
    return;
  }
  try {
    await apiRequest('/api/scrap/locations', {
      method: 'POST',
      body: JSON.stringify({ code, name })
    });
    showScrapMessage('Scrap location added');
    document.getElementById('scrap-location-code').value = '';
    document.getElementById('scrap-location-name').value = '';
    await loadScrapLocations();
  } catch (e) {
    showScrapMessage(e.message || 'Failed to add scrap location', true);
  }
}

async function handleAddScrapItem() {
  const sourceType = document.getElementById('scrap-source-type')?.value;
  const itemId = parseInt(document.getElementById('scrap-item-id')?.value, 10) || null;
  const legacyName = document.getElementById('scrap-legacy-name')?.value.trim() || '';
  const legacyCategory = document.getElementById('scrap-legacy-category')?.value.trim() || '';
  const legacyUnit = document.getElementById('scrap-legacy-unit')?.value.trim() || '';
  const hasSerial = document.getElementById('scrap-has-serial')?.checked ? 1 : 0;
  const serials = document.getElementById('scrap-serials')?.value.trim() || '';
  const qty = parseInt(document.getElementById('scrap-qty')?.value, 10) || 0;
  const locId = parseInt(document.getElementById('scrap-location-id')?.value, 10) || null;
  const reason = document.getElementById('scrap-reason')?.value.trim() || '';
  const remarks = document.getElementById('scrap-remarks')?.value.trim() || '';

  if (!sourceType) return;
  if (sourceType === 'MASTER_ITEM' && !itemId) {
    showScrapMessage('Select an item from master', true);
    return;
  }
  if (sourceType === 'LEGACY_ITEM' && !legacyName) {
    showScrapMessage('Legacy item name is required', true);
    return;
  }
  if (qty <= 0) {
    showScrapMessage('Quantity must be greater than 0', true);
    return;
  }
  if (!reason) {
    showScrapMessage('Reason is required', true);
    return;
  }

  const payload = {
    source_type: sourceType,
    item_id: itemId,
    legacy_item_name: legacyName,
    legacy_category: legacyCategory,
    legacy_unit: legacyUnit,
    has_serial: hasSerial,
    serial_numbers: serials,
    quantity: qty,
    scrap_location_id: locId,
    reason,
    remarks
  };

  try {
    await apiRequest('/api/scrap', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    showScrapMessage('Scrap item added to pool');
    document.getElementById('scrap-serials').value = '';
    document.getElementById('scrap-reason').value = '';
    document.getElementById('scrap-remarks').value = '';
    await loadScrapPool();
    await loadScrapBatches();
  } catch (e) {
    showScrapMessage(e.message || 'Failed to add scrap item', true);
  }
}

async function loadScrapPool() {
  const tbody = document.querySelector('#scrap-pool-table tbody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="11">Loading...</td></tr>';
  try {
    const res = await apiRequest('/api/scrap/pool');
    const rows = res.data || [];
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="11">No items in scrap pool</td></tr>';
      return;
    }
    tbody.innerHTML = '';
    rows.forEach(r => {
      const tr = document.createElement('tr');
      const displayName = r.source_type === 'MASTER_ITEM' ? (r.item_name || '') : (r.legacy_item_name || '');
      tr.innerHTML = `
        <td><input type="checkbox" class="scrap-pool-select" value="${r.id}" /></td>
        <td>${r.id}</td>
        <td>${displayName}</td>
        <td>${r.source_type}</td>
        <td>${r.quantity}</td>
        <td>${r.scrap_location_name || ''}</td>
        <td>${r.serial_numbers || ''}</td>
        <td>${r.reason || ''}</td>
        <td>${r.remarks || ''}</td>
        <td>${formatDate(r.created_at)}</td>
        <td>
          <button class="scrap-pool-edit-btn" data-scrap-id="${r.id}" data-scrap-location-id="${r.scrap_location_id || ''}" data-scrap-reason="${(r.reason || '').replace(/"/g, '&quot;')}" data-scrap-remarks="${(r.remarks || '').replace(/"/g, '&quot;')}" data-scrap-serials="${(r.serial_numbers || '').replace(/"/g, '&quot;')}" style="padding:4px 8px; font-size:12px;">Edit</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="11">Failed to load scrap pool</td></tr>';
  }
}

function openScrapPoolEditPanel(data) {
  const panel = document.getElementById('scrap-pool-edit-panel');
  if (!panel) return;

  const idLabel = document.getElementById('scrap-edit-id-label');
  const reason = document.getElementById('scrap-edit-reason');
  const remarks = document.getElementById('scrap-edit-remarks');
  const serials = document.getElementById('scrap-edit-serials');
  const locSel = document.getElementById('scrap-edit-location-id');
  const sourceLocSel = document.getElementById('scrap-location-id');

  if (idLabel) idLabel.textContent = String(data.scrapId || '');
  if (reason) reason.value = data.reason || '';
  if (remarks) remarks.value = data.remarks || '';
  if (serials) serials.value = data.serials || '';

  if (locSel && sourceLocSel) {
    locSel.innerHTML = sourceLocSel.innerHTML;
    if (data.locationId) locSel.value = String(data.locationId);
  }

  panel.dataset.scrapId = String(data.scrapId || '');
  panel.classList.remove('hidden');
}

function closeScrapPoolEditPanel() {
  const panel = document.getElementById('scrap-pool-edit-panel');
  if (!panel) return;
  panel.classList.add('hidden');
  panel.dataset.scrapId = '';
}

async function handleUpdateScrapPoolItemInline() {
  const panel = document.getElementById('scrap-pool-edit-panel');
  if (!panel) return;
  const scrapId = parseInt(panel.dataset.scrapId, 10);
  if (!scrapId) return;

  const reason = document.getElementById('scrap-edit-reason')?.value.trim() || '';
  const remarks = document.getElementById('scrap-edit-remarks')?.value.trim() || '';
  const serials = document.getElementById('scrap-edit-serials')?.value.trim() || '';
  const locId = parseInt(document.getElementById('scrap-edit-location-id')?.value, 10) || null;

  if (!reason) {
    showScrapMessage('Reason is required', true);
    return;
  }

  try {
    await apiRequest(`/api/scrap/${scrapId}`, {
      method: 'PUT',
      body: JSON.stringify({
        reason,
        remarks,
        serial_numbers: serials,
        scrap_location_id: locId
      })
    });
    showScrapMessage('Scrap pool item updated');
    closeScrapPoolEditPanel();
    await loadScrapPool();
  } catch (e) {
    showScrapMessage(e.message || 'Failed to update scrap item', true);
  }
}

async function handleManualAlertTrigger(type) {
  const msg = document.getElementById('settings-message');
  const err = document.getElementById('settings-error');
  if (!msg || !err) return;
  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  try {
    const res = await apiRequest('/api/settings/alerts/trigger', {
      method: 'POST',
      body: JSON.stringify({ type })
    });
    msg.textContent = res.message || 'Manual alert trigger completed';
    msg.classList.remove('hidden');
  } catch (e) {
    err.textContent = e.message || 'Failed to trigger alerts';
    err.classList.remove('hidden');
  }
}

async function handleCreateScrapBatch() {
  const ids = Array.from(document.querySelectorAll('.scrap-pool-select:checked')).map(x => parseInt(x.value, 10)).filter(Boolean);
  if (ids.length === 0) {
    showScrapMessage('Select at least one scrap item from pool', true);
    return;
  }
  try {
    await apiRequest('/api/scrap/batches', {
      method: 'POST',
      body: JSON.stringify({ scrap_ids: ids })
    });
    showScrapMessage('Approval batch created');
    await loadScrapPool();
    await loadScrapBatches();
  } catch (e) {
    showScrapMessage(e.message || 'Failed to create batch', true);
  }
}

async function loadScrapBatches() {
  const tbody = document.querySelector('#scrap-batches-table tbody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="8">Loading...</td></tr>';
  try {
    const res = await apiRequest('/api/scrap/batches');
    const rows = res.data || [];
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8">No batches found</td></tr>';
      return;
    }
    tbody.innerHTML = '';
    rows.forEach(b => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${b.id}</td>
        <td>${b.batch_code || ''}</td>
        <td>${b.status}</td>
        <td>${b.total_items || 0}</td>
        <td>${b.approved_items || 0}</td>
        <td>${b.rejected_items || 0}</td>
        <td>${b.doc_count || 0}</td>
        <td>
          <button class="scrap-batch-view-btn" data-batch-id="${b.id}" style="padding:4px 8px; font-size:12px; margin-right:4px;">Review</button>
          <button class="scrap-batch-upload-btn" data-batch-id="${b.id}" style="padding:4px 8px; font-size:12px;">Upload Copy</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="8">Failed to load batches</td></tr>';
  }
}

async function handleReviewBatch(batchId) {
  try {
    const res = await apiRequest(`/api/scrap/batches/${batchId}/items`);
    const items = res.data?.items || [];
    if (items.length === 0) {
      showScrapMessage('No items in this batch', true);
      return;
    }

    // Build item-level decision prompts only for approvers
    const user = JSON.parse(localStorage.getItem('ims_user') || '{}');
    const isApprover = user.role === 'super_admin' || user.role === 'department_admin';
    if (!isApprover) {
      const names = items.map(i => `${i.scrap_id}: ${i.source_type === 'MASTER_ITEM' ? (i.item_name || '') : (i.legacy_item_name || '')}`).join('\n');
      alert(`Batch items:\n${names}`);
      return;
    }

    const rejectCsv = prompt('Enter scrap IDs to reject (comma separated). Leave blank to approve all:') || '';
    const rejectIds = rejectCsv.split(',').map(x => parseInt(x.trim(), 10)).filter(Boolean);
    const decisions = items.map(i => ({
      scrap_id: i.scrap_id,
      decision: rejectIds.includes(i.scrap_id) ? 'REJECT' : 'APPROVE',
      remarks: rejectIds.includes(i.scrap_id) ? 'Rejected in review' : 'Approved'
    }));

    await apiRequest(`/api/scrap/batches/${batchId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ decisions })
    });
    showScrapMessage(`Batch ${batchId} processed successfully`);
    await loadScrapPool();
    await loadScrapBatches();
  } catch (e) {
    showScrapMessage(e.message || 'Failed to review batch', true);
  }
}

async function handleUploadBatchCopy(batchId) {
  try {
    const fileName = prompt('Enter file name (example: approval_batch.pdf):');
    if (!fileName) return;
    const base64 = prompt('Paste base64 content of scanned file:');
    if (!base64) return;
    await apiRequest(`/api/scrap/batches/${batchId}/document`, {
      method: 'POST',
      body: JSON.stringify({
        file_name: fileName,
        file_content_base64: base64
      })
    });
    showScrapMessage('Approval copy uploaded');
    await loadScrapBatches();
  } catch (e) {
    showScrapMessage(e.message || 'Failed to upload copy', true);
  }
}

async function loadScrapModule() {
  initScrapItemFilterControls();
  const box = document.getElementById('scrap-location-create-box');
  if (box) box.style.display = canManageScrapLocations() ? 'block' : 'none';
  await Promise.all([
    loadScrapItemsDropdown(),
    loadScrapLocations(),
    loadScrapPool(),
    loadScrapBatches()
  ]);
}

async function loadScrapAlertSettings() {
  const msg = document.getElementById('settings-message');
  const err = document.getElementById('settings-error');
  if (!msg || !err) return;
  try {
    const res = await apiRequest('/api/settings/scrap-alert');
    const s = res.data || {};
    const enabled = document.getElementById('scrap-alert-enabled');
    const threshold = document.getElementById('scrap-alert-threshold');
    const schedule = document.getElementById('scrap-alert-schedule');
    if (enabled) enabled.checked = !!s.enabled;
    if (threshold) threshold.value = s.threshold_count || 5;
    if (schedule) schedule.value = s.schedule || 'weekly';
  } catch (e) {
    // keep silent outside settings usage
  }
}

async function handleSaveScrapAlertSettings() {
  const msg = document.getElementById('settings-message');
  const err = document.getElementById('settings-error');
  const btn = document.getElementById('save-scrap-alert-settings-btn');
  if (!msg || !err || !btn) return;
  msg.classList.add('hidden');
  err.classList.add('hidden');

  const payload = {
    enabled: document.getElementById('scrap-alert-enabled')?.checked ? 1 : 0,
    threshold_count: parseInt(document.getElementById('scrap-alert-threshold')?.value, 10) || 5,
    schedule: document.getElementById('scrap-alert-schedule')?.value || 'weekly'
  };

  btn.disabled = true;
  try {
    const res = await apiRequest('/api/settings/scrap-alert', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    msg.textContent = res.message || 'Scrap alert settings saved';
    msg.classList.remove('hidden');
  } catch (e) {
    err.textContent = e.message || 'Failed to save scrap alert settings';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
  }
}



async function handleAddDepartment() {
  const code = document.getElementById('dept-code').value.trim();
  const name = document.getElementById('dept-name').value.trim();
  const desc = document.getElementById('dept-desc').value.trim();
  const msg = document.getElementById('dept-message');
  const err = document.getElementById('dept-error');
  const btn = document.getElementById('add-dept-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  if (!name) {
    err.textContent = 'Department name is required';
    err.classList.remove('hidden');
    return;
  }

  btn.disabled = true;

  try {
    await apiRequest('/api/departments', {
      method: 'POST',
      body: JSON.stringify({
        code: code || null,
        name
      })
    });

    msg.textContent = 'Department created successfully';
    msg.classList.remove('hidden');

    // clear form
    document.getElementById('dept-code').value = '';
    document.getElementById('dept-name').value = '';
    document.getElementById('dept-desc').value = '';

    await loadDepartmentsForMaster();
  } catch (e) {
    err.textContent = e.message || 'Failed to create department';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
  }
}

async function handleUpdateDepartment(deptId) {
  const code = document.getElementById('dept-code').value.trim();
  const name = document.getElementById('dept-name').value.trim();
  const desc = document.getElementById('dept-desc').value.trim();
  const msg = document.getElementById('dept-message');
  const err = document.getElementById('dept-error');
  const btn = document.getElementById('add-dept-btn');

  if (!name) {
    err.textContent = 'Department name is required';
    err.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Updating...';

  try {
    await apiRequest(`/api/departments/${deptId}`, {
      method: 'PUT',
      body: JSON.stringify({
        code: code || null,
        name
      })
    });

    msg.textContent = 'Department updated successfully';
    msg.classList.remove('hidden');

    // Reset form + button (CRITICAL - full reset)
    document.getElementById('dept-code').value = '';
    document.getElementById('dept-name').value = '';
    document.getElementById('dept-desc').value = '';

    btn.textContent = 'Add Department';
    btn.removeAttribute('data-editing-id');
    
    // Remove onclick completely + re-attach original handler
    //btn.onclick = null;
    //btn.onclick = handleAddDepartment;

    await loadDepartmentsForMaster();
  } catch (e) {
    err.textContent = e.message || 'Failed to update department';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    if (btn.textContent === 'Updating...') {
      btn.textContent = 'Add Department';
    }
  }
}


async function handleDeleteDepartment(deptId) {
  const msg = document.getElementById('dept-message');
  const err = document.getElementById('dept-error');

  try {
    await apiRequest(`/api/departments/${deptId}`, {
      method: 'DELETE'
    });

    msg.textContent = 'Department deleted successfully';
    msg.classList.remove('hidden');

    await loadDepartmentsForMaster();
  } catch (e) {
    err.textContent = e.message || 'Failed to delete department';
    err.classList.remove('hidden');
  }
}


async function handleEditDepartment(deptId) {
  try {
    const res = await apiRequest(`/api/departments/${deptId}`);
    const dept = res.data;

    document.getElementById('dept-code').value = dept.code || '';
    document.getElementById('dept-name').value = dept.name;
    document.getElementById('dept-desc').value = '';


        // Change Add button to Update
    const btn = document.getElementById('add-dept-btn');
    btn.textContent = 'Update Department';
    btn.dataset.editingId = deptId;
    //btn.onclick = () => handleUpdateDepartment(deptId);

  } catch (e) {
    alert('Failed to load department: ' + (e.message || 'Unknown error'));
  }
}


async function handleAddItem() {
  const nameInput = document.getElementById('item-name');
  const catInput = document.getElementById('item-category');
  const unitInput = document.getElementById('item-unit');
  const minQtyInput = document.getElementById('item-min-qty');
  const locInput = document.getElementById('item-location');
  const hasSerialInput = document.getElementById('item-has-serial');

  const msg = document.getElementById('item-message');
  const err = document.getElementById('item-error');
  const btn = document.getElementById('add-item-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  const name = nameInput.value.trim();
  const category = catInput.value.trim();
  const unit = unitInput.value.trim() || 'Nos';
  const minQty = parseInt(minQtyInput.value, 10) || 0;
  const location = locInput.value.trim();
  const hasSerial = hasSerialInput.checked ? 1 : 0;
  const duplicate = getExactDuplicateItem(name);

  if (!name) {
    err.textContent = 'Item name is required';
    err.classList.remove('hidden');
    return;
  }
  if (duplicate) {
    err.textContent = `Item already found: ${duplicate.name} (ID: ${duplicate.id}).`;
    err.classList.remove('hidden');
    setItemDuplicateUI(duplicate);
    return;
  }

  btn.disabled = true;

  try {
     await apiRequest('/api/items', {
      method: 'POST',
      body: JSON.stringify({
        name,
        category,
        unit,
        min_quantity: minQty,
        location,
        has_serial: hasSerial
      })
    });

    msg.textContent = 'Item created successfully';
    msg.classList.remove('hidden');

    nameInput.value = '';
    catInput.value = '';
    unitInput.value = 'Nos';
    minQtyInput.value = '0';
    saveLastItemLocation(location);
    locInput.value = getLastItemLocation();
    hasSerialInput.checked = false;
    hideItemNameSuggestions();
    hideItemCategorySuggestions();
    setItemDuplicateUI(null);

    await loadItems();
    await loadStock();
  } catch (e) {
    err.textContent = e.message || 'Failed to create item';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
  }
}

// ===== ITEMS: Edit / Update / Delete =====

async function handleEditItem(itemId) {
  try {
    const res = await apiRequest(`/api/items/${itemId}`);
    const item = res.data;

    document.getElementById('item-name').value = item.name || '';
    document.getElementById('item-category').value = item.category || '';
    document.getElementById('item-unit').value = item.unit || 'Nos';
    document.getElementById('item-min-qty').value = item.min_quantity || 0;
    document.getElementById('item-location').value = item.location_name || '';
    document.getElementById('item-has-serial').checked = !!item.has_serial;

    const btn = document.getElementById('add-item-btn');
    btn.textContent = 'Update Item';
    btn.dataset.editingId = itemId;
    hideItemNameSuggestions();
    hideItemCategorySuggestions();
    setItemDuplicateUI(null);
  } catch (e) {
    alert('Failed to load item: ' + (e.message || 'Unknown error'));
  }
}

async function handleUpdateItem(itemId) {
  const nameInput = document.getElementById('item-name');
  const catInput = document.getElementById('item-category');
  const unitInput = document.getElementById('item-unit');
  const minQtyInput = document.getElementById('item-min-qty');
  const locInput = document.getElementById('item-location');
  const hasSerialInput = document.getElementById('item-has-serial');

  const msg = document.getElementById('item-message');
  const err = document.getElementById('item-error');
  const btn = document.getElementById('add-item-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  const name = nameInput.value.trim();
  const category = catInput.value.trim();
  const unit = unitInput.value.trim() || 'Nos';
  const minQty = parseInt(minQtyInput.value, 10) || 0;
  const location = locInput.value.trim();
  const hasSerial = hasSerialInput.checked ? 1 : 0;


  if (!name) {
    err.textContent = 'Item name is required';
    err.classList.remove('hidden');
    return;
  }
  btn.disabled = true;
  btn.textContent = 'Updating...';

  try {
    await apiRequest(`/api/items/${itemId}`, {
      method: 'PUT',
      body: JSON.stringify({
        name,
        category,
        unit,
        min_quantity: minQty,
        location,
        has_serial: hasSerial
      })
    });

    msg.textContent = 'Item updated successfully';
    msg.classList.remove('hidden');

    // reset form + button
    nameInput.value = '';
    catInput.value = '';
    unitInput.value = 'Nos';
    minQtyInput.value = '0';
    saveLastItemLocation(location);
    locInput.value = getLastItemLocation();
    hasSerialInput.checked = false;
    hideItemNameSuggestions();
    hideItemCategorySuggestions();
    setItemDuplicateUI(null);


    btn.textContent = 'Add Item';
    btn.removeAttribute('data-editing-id');

    await loadItems();
    await loadStock();
  } catch (e) {
    err.textContent = e.message || 'Failed to update item';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    if (btn.textContent === 'Updating...') {
      btn.textContent = 'Add Item';
    }
  }
}

async function handleDeleteItem(itemId) {
  const msg = document.getElementById('item-message');
  const err = document.getElementById('item-error');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  try {
    await apiRequest(`/api/items/${itemId}`, {
      method: 'DELETE'
    });

    msg.textContent = 'Item deleted successfully';
    msg.classList.remove('hidden');

    await loadItems();
    await loadStock();
  } catch (e) {
    err.textContent = e.message || 'Failed to delete item';
    err.classList.remove('hidden');
  }
}



async function handleReceiveStock() {
  const select = document.getElementById('stock-item-select');
  const qtyInput = document.getElementById('receive-qty');
  const refInput = document.getElementById('receive-ref');
  const dateInput = document.getElementById('receive-date');
  const msg = document.getElementById('receive-msg');
  const err = document.getElementById('receive-err');
  const btn = document.getElementById('receive-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  const itemId = parseInt(select.value, 10);
  const qty = parseInt(qtyInput.value, 10) || 0;
  const reference = refInput.value.trim();
  const txnDate   = dateInput?.value || '';

  if (!itemId) {
    err.textContent = 'Please select an item';
    err.classList.remove('hidden');
    return;
  }
  if (qty <= 0) {
    err.textContent = 'Quantity must be greater than 0';
    err.classList.remove('hidden');
    return;
  }

  // collect serial numbers if any
  let serials = null;
  const serialContainer = document.getElementById('receive-serials-container');
  if (serialContainer && serialContainer.children.length) {
    serials = [];
    Array.from(serialContainer.querySelectorAll('input')).forEach((inp) => {
      if (inp.value.trim()) serials.push(inp.value.trim());
    });
  }

  btn.disabled = true;

  try {
    await apiRequest('/api/stock/receive', {
      method: 'POST',
      body: JSON.stringify({
        item_id: itemId,
        quantity: qty,
        reference,
        transaction_date: txnDate,
        serial_numbers: serials
      })
    });

    msg.textContent = 'Stock received successfully';
    msg.classList.remove('hidden');

    qtyInput.value = '0';
    refInput.value = '';
    document.getElementById('receive-serials-container').innerHTML = '';

    await loadStock();
  } catch (e) {
    err.textContent = e.message || 'Failed to receive stock';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
  }
}

async function handleIssueStock() {
  const select = document.getElementById('stock-item-select');
  const qtyInput = document.getElementById('issue-qty');
  const toInput = document.getElementById('issue-to');
  const refInput = document.getElementById('issue-ref');
  const dateInput = document.getElementById('issue-date');
  const msg = document.getElementById('issue-msg');
  const err = document.getElementById('issue-err');
  const btn = document.getElementById('issue-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  const itemId = parseInt(select.value, 10);
  const qty = parseInt(qtyInput.value, 10) || 0;
  const issued_to = toInput.value.trim();
  const reference = refInput.value.trim();
  const txnDate   = dateInput?.value || '';

  if (!itemId) {
    err.textContent = 'Please select an item';
    err.classList.remove('hidden');
    return;
  }
  if (qty <= 0) {
    err.textContent = 'Quantity must be greater than 0';
    err.classList.remove('hidden');
    return;
  }

  // gather selected serials if any
  let selectedSerials = null;
  const issueContainer = document.getElementById('issue-serials-container');
  if (issueContainer && issueContainer.querySelectorAll('input[type="checkbox"]')) {
    selectedSerials = [];
    issueContainer.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      if (cb.checked) selectedSerials.push(cb.value);
    });
  }

  btn.disabled = true;

  try {
    await apiRequest('/api/stock/issue', {
      method: 'POST',
      body: JSON.stringify({
        item_id: itemId,
        quantity: qty,
        issued_to,
        reference,
        transaction_date: txnDate,
        selected_serials: selectedSerials
      })
    });

    msg.textContent = 'Stock issued successfully';
    msg.classList.remove('hidden');

    qtyInput.value = '0';
    toInput.value = '';
    refInput.value = '';
    document.getElementById('issue-serials-container').innerHTML = '';
    toInput.value = '';
    refInput.value = '';

    await loadStock();
  } catch (e) {
    err.textContent = e.message || 'Failed to issue stock';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
  }
}

async function handleAddUser() {
  const username = document.getElementById('user-username').value.trim();
  const password = document.getElementById('user-password').value;
  const fullName = document.getElementById('user-fullname').value.trim();
  const email = document.getElementById('user-email').value.trim();
  const deptId = document.getElementById('user-dept').value;
  const roleId = document.getElementById('user-role').value;
  const activeVal = document.getElementById('user-active').value;
  const msg = document.getElementById('user-message');
  const err = document.getElementById('user-error');
  const btn = document.getElementById('add-user-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  if (!username || !password) {
    err.textContent = 'Username and password are required';
    err.classList.remove('hidden');
    return;
  }

  if (!roleId) {
    err.textContent = 'Role is required';
    err.classList.remove('hidden');
    return;
  }

  if (!isSuperAdminRoleSelected() && !deptId) {
    err.textContent = 'Department is required for non-super_admin roles';
    err.classList.remove('hidden');
    return;
  }

  btn.disabled = true;

  try {
    await apiRequest('/api/users', {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        full_name: fullName,
        email,
        department_id: deptId ? parseInt(deptId, 10) : null,
        role_id: parseInt(roleId, 10),
        is_active: parseInt(activeVal, 10)
      })
    });

    msg.textContent = 'User created successfully';
    msg.classList.remove('hidden');

    document.getElementById('user-username').value = '';
    document.getElementById('user-password').value = '';
    document.getElementById('user-fullname').value = '';
    document.getElementById('user-email').value = '';

    await loadUsers();
  } catch (e) {
    err.textContent = e.message || 'Failed to create user';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
  }
}

// ===== USERS: Edit / Update / Delete =====

async function handleEditUser(userId) {
  try {
    const res = await apiRequest(`/api/users/${userId}`);
    const u = res.data;

    document.getElementById('user-username').value = u.username || '';
    // password field blankவாச்சு இருக்கட்டும்
    document.getElementById('user-password').value = '';
    document.getElementById('user-fullname').value = u.full_name || '';
    document.getElementById('user-email').value = u.email || '';

    // department & role dropdowns
    if (u.department_id) {
      document.getElementById('user-dept').value = String(u.department_id);
    }
    if (u.role_id) {
      document.getElementById('user-role').value = String(u.role_id);
    }
    updateUserDepartmentRequirement();

    // active flag
    document.getElementById('user-active').value = u.is_active ? '1' : '0';

    const btn = document.getElementById('add-user-btn');
    btn.textContent = 'Update User';
    btn.dataset.editingId = userId;
  } catch (e) {
    alert('Failed to load user: ' + (e.message || 'Unknown error'));
  }
}

async function handleUpdateUser(userId) {
  const username = document.getElementById('user-username').value.trim();
  const password = document.getElementById('user-password').value; // optional during edit
  const fullName = document.getElementById('user-fullname').value.trim();
  const email = document.getElementById('user-email').value.trim();
  const deptId = document.getElementById('user-dept').value;
  const roleId = document.getElementById('user-role').value;
  const activeVal = document.getElementById('user-active').value;
  const msg = document.getElementById('user-message');
  const err = document.getElementById('user-error');
  const btn = document.getElementById('add-user-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  if (!username) {
    err.textContent = 'Username is required';
    err.classList.remove('hidden');
    return;
  }
  if (!roleId) {
    err.textContent = 'Role is required';
    err.classList.remove('hidden');
    return;
  }
  if (!isSuperAdminRoleSelected() && !deptId) {
    err.textContent = 'Department is required for non-super_admin roles';
    err.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Updating...';

  try {
    await apiRequest(`/api/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify({
        username,
        // password optional; backend should update only if provided
        password: password || null,
        full_name: fullName,
        email,
        department_id: deptId ? parseInt(deptId, 10) : null,
        role_id: parseInt(roleId, 10),
        is_active: parseInt(activeVal, 10)
      })
    });

    msg.textContent = 'User updated successfully';
    msg.classList.remove('hidden');

    // clear fields (password always cleared)
    document.getElementById('user-username').value = '';
    document.getElementById('user-password').value = '';
    document.getElementById('user-fullname').value = '';
    document.getElementById('user-email').value = '';
    document.getElementById('user-dept').value = '';
    document.getElementById('user-role').value = '';
    document.getElementById('user-active').value = '1';
    updateUserDepartmentRequirement();

    btn.textContent = 'Add User';
    btn.removeAttribute('data-editing-id');

    await loadUsers();
  } catch (e) {
    err.textContent = e.message || 'Failed to update user';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    if (btn.textContent === 'Updating...') {
      btn.textContent = 'Add User';
    }
  }
}

async function handleDeleteUser(userId) {
  const msg = document.getElementById('user-message');
  const err = document.getElementById('user-error');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  try {
    await apiRequest(`/api/users/${userId}`, {
      method: 'DELETE'
    });

    msg.textContent = 'User deleted successfully';
    msg.classList.remove('hidden');

    await loadUsers();
  } catch (e) {
    err.textContent = e.message || 'Failed to delete user';
    err.classList.remove('hidden');
  }
}





function showView(viewId) {
  const views = document.querySelectorAll('.app-view');
  views.forEach(v => v.classList.add('hidden'));

  const target = document.getElementById(viewId);
  if (target) target.classList.remove('hidden');

  const btns = document.querySelectorAll('.sidebar-btn');
  btns.forEach(b => {
    if (b.dataset.view === viewId) b.classList.add('active');
    else b.classList.remove('active');
  });
}



function handleLogout() {
  localStorage.removeItem('ims_token');
  localStorage.removeItem('ims_user');
  showLoginSection();
}

window.addEventListener('DOMContentLoaded', () => {
  const token = localStorage.getItem('ims_token');
  if (token) {
    showAppLayout();
    showView('view-stock');
    loadStock();
    loadItems();
    loadDepartmentsAndRoles();
    loadUsers();
    loadAISettings();
  } else {
    showLoginSection();
  }

  document.getElementById('login-btn').addEventListener('click', handleLogin);
  const loginUsernameInput = document.getElementById('login-username');
  const loginPasswordInput = document.getElementById('login-password');
  if (loginUsernameInput) {
    loginUsernameInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleLogin();
      }
    });
  }
  if (loginPasswordInput) {
    loginPasswordInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleLogin();
      }
    });
  }
  document.getElementById('logout-link').addEventListener('click', handleLogout);
  initHistoryItemFilterControls();
  initItemNameDuplicateGuard();
  initItemCategorySuggestionControls();
  initItemLocationSuggestionControls();
  applyItemFormSessionDefaults();

  
    // Items - Add / Update button
  const addItemBtn = document.getElementById('add-item-btn');
  if (addItemBtn) {
    addItemBtn.addEventListener('click', () => {
      const editingId = addItemBtn.dataset.editingId;
      if (editingId) {
        handleUpdateItem(parseInt(editingId, 10));
      } else {
        handleAddItem();
      }
    });
  }

  document.getElementById('receive-btn').addEventListener('click', handleReceiveStock);
  document.getElementById('issue-btn').addEventListener('click', handleIssueStock);
    // Users - Add / Update button
  const addUserBtn = document.getElementById('add-user-btn');
  if (addUserBtn) {
    addUserBtn.addEventListener('click', () => {
      const editingId = addUserBtn.dataset.editingId;
      if (editingId) {
        handleUpdateUser(parseInt(editingId, 10));
      } else {
        handleAddUser();
      }
    });
  }

  document.getElementById('history-load-btn').addEventListener('click', loadHistory);
  document.getElementById('load-stock-summary-btn').addEventListener('click', loadStockSummary);
  document.getElementById('load-movement-summary-btn').addEventListener('click', loadMovementSummary);
  const saveEmailBtn = document.getElementById('save-email-settings-btn');
  if (saveEmailBtn) saveEmailBtn.addEventListener('click', handleSaveEmailSettings);
  const testEmailBtn = document.getElementById('test-email-btn');
  if (testEmailBtn) testEmailBtn.addEventListener('click', handleTestEmailSettings);
  const saveAiBtn = document.getElementById('save-ai-settings-btn');
  if (saveAiBtn) saveAiBtn.addEventListener('click', handleSaveAISettings);
  const itemAiBtn = document.getElementById('item-ai-verify-btn');
  if (itemAiBtn) itemAiBtn.addEventListener('click', handleVerifyItemWithAI);
  const scrapSourceType = document.getElementById('scrap-source-type');
  if (scrapSourceType) scrapSourceType.addEventListener('change', toggleScrapSourceFields);
  const scrapAddBtn = document.getElementById('scrap-add-btn');
  if (scrapAddBtn) scrapAddBtn.addEventListener('click', handleAddScrapItem);
  const scrapCreateBatchBtn = document.getElementById('scrap-create-batch-btn');
  if (scrapCreateBatchBtn) scrapCreateBatchBtn.addEventListener('click', handleCreateScrapBatch);
  const scrapAddLocationBtn = document.getElementById('scrap-add-location-btn');
  if (scrapAddLocationBtn) scrapAddLocationBtn.addEventListener('click', handleAddScrapLocation);
  const scrapPoolUpdateBtn = document.getElementById('scrap-pool-update-btn');
  if (scrapPoolUpdateBtn) scrapPoolUpdateBtn.addEventListener('click', handleUpdateScrapPoolItemInline);
  const scrapPoolCancelBtn = document.getElementById('scrap-pool-cancel-btn');
  if (scrapPoolCancelBtn) scrapPoolCancelBtn.addEventListener('click', closeScrapPoolEditPanel);
  const saveScrapAlertBtn = document.getElementById('save-scrap-alert-settings-btn');
  if (saveScrapAlertBtn) saveScrapAlertBtn.addEventListener('click', handleSaveScrapAlertSettings);
  const triggerLowBtn = document.getElementById('trigger-low-stock-alert-btn');
  if (triggerLowBtn) triggerLowBtn.addEventListener('click', () => handleManualAlertTrigger('low_stock'));
  const triggerScrapBtn = document.getElementById('trigger-scrap-alert-btn');
  if (triggerScrapBtn) triggerScrapBtn.addEventListener('click', () => handleManualAlertTrigger('scrap'));
  const userRoleSelect = document.getElementById('user-role');
  if (userRoleSelect) {
    userRoleSelect.addEventListener('change', updateUserDepartmentRequirement);
  }

  // Departments - Add / Update button
  const addDeptBtn = document.getElementById('add-dept-btn');
  if (addDeptBtn) {
    addDeptBtn.addEventListener('click', () => {
      const editingId = addDeptBtn.dataset.editingId;
      if (editingId) {
        handleUpdateDepartment(parseInt(editingId, 10));
      } else {
        handleAddDepartment();
      }
    });
  }


  // Stock item search box handler
  const itemSearchInput = document.getElementById('stock-item-search');
  const itemSelect = document.getElementById('stock-item-select');

  if (itemSearchInput && itemSelect) {
    // typing = filter
    itemSearchInput.addEventListener('input', () => {
      const text = itemSearchInput.value;
      rebuildItemSelectOptions(text);
      expandFilterDropdown(itemSelect);
    });

    // Enter in search box -> focus dropdown
    itemSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        expandFilterDropdown(itemSelect);
        itemSelect.focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        // if dropdown has options, focus it
        if (itemSelect.options.length > 0) {
          expandFilterDropdown(itemSelect);
          itemSelect.focus();
        }
      }
    });

    itemSelect.addEventListener('change', () => {
      collapseFilterDropdown(itemSelect);
    });

    document.addEventListener('click', e => {
      if (e.target !== itemSearchInput && e.target !== itemSelect) {
        collapseFilterDropdown(itemSelect);
      }
    });
  }




  // sidebar clicks
  document.querySelectorAll('.sidebar-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view;
      showView(view);

      if (view === 'view-stock') {
        loadStock();
        loadLowStock();
        loadItems();
      } else if (view === 'view-items') {
        loadItems();
        loadAISettings();
      } else if (view === 'view-transactions') {
        populateHistoryItemsDropdown();
        loadHistory();
      } else if (view === 'view-scrap') {
        toggleScrapSourceFields();
        loadScrapModule();
      } else if (view === 'view-masters') {
        loadDepartmentsAndRoles();
        loadDepartmentsForMaster();
        loadUsers();
      } else if (view === 'view-reports') {
        loadStockSummary();
        loadMovementSummary();
      } else if (view === 'view-settings') {
        loadEmailSettings();
        loadAISettings();
        loadScrapAlertSettings();
      }

    });
  });

  // Users Edit/Delete handlers (event delegation)
  document.addEventListener('click', (e) => {
    if (e.target.classList.contains('user-edit-btn')) {
      const userId = parseInt(e.target.dataset.userId, 10);
      handleEditUser(userId);
    } else if (e.target.classList.contains('user-delete-btn')) {
      const userId = parseInt(e.target.dataset.userId, 10);
      if (confirm('Delete this user?')) {
        handleDeleteUser(userId);
      }
    }
  });

  // Scrap batch actions
  document.addEventListener('click', (e) => {
    if (e.target.classList.contains('scrap-pool-edit-btn')) {
      const scrapId = parseInt(e.target.dataset.scrapId, 10);
      const locationId = parseInt(e.target.dataset.scrapLocationId, 10) || null;
      const reason = e.target.dataset.scrapReason || '';
      const remarks = e.target.dataset.scrapRemarks || '';
      const serials = e.target.dataset.scrapSerials || '';
      if (scrapId) openScrapPoolEditPanel({ scrapId, locationId, reason, remarks, serials });
    } else if (e.target.classList.contains('scrap-batch-view-btn')) {
      const batchId = parseInt(e.target.dataset.batchId, 10);
      if (batchId) handleReviewBatch(batchId);
    } else if (e.target.classList.contains('scrap-batch-upload-btn')) {
      const batchId = parseInt(e.target.dataset.batchId, 10);
      if (batchId) handleUploadBatchCopy(batchId);
    }
  });

  // Transactions Reverse/Void handlers (event delegation)
  document.addEventListener('click', (e) => {
    if (e.target.classList.contains('history-reverse-btn')) {
      const id = parseInt(e.target.dataset.historyId, 10);
      if (id) handleReverseTransaction(id);
    } else if (e.target.classList.contains('history-void-btn')) {
      const id = parseInt(e.target.dataset.historyId, 10);
      if (id) handleVoidTransaction(id);
    }
  });


  // Items Edit/Delete handlers (event delegation)
  document.addEventListener('click', (e) => {
    if (e.target.classList.contains('item-edit-btn')) {
      const itemId = parseInt(e.target.dataset.itemId, 10);
      handleEditItem(itemId);
    } else if (e.target.classList.contains('item-delete-btn')) {
      const itemId = parseInt(e.target.dataset.itemId, 10);
      if (confirm('Delete this item?')) {
        handleDeleteItem(itemId);
      }
    }
  });


    // Department Edit/Delete handlers (event delegation)
  document.addEventListener('click', (e) => {
    if (e.target.classList.contains('edit-btn')) {
      const deptId = parseInt(e.target.dataset.deptId, 10);
      handleEditDepartment(deptId);
    } else if (e.target.classList.contains('delete-btn')) {
      const deptId = parseInt(e.target.dataset.deptId, 10);
      if (confirm('Delete this department?')) {
        handleDeleteDepartment(deptId);
      }
    }
  });

  
});

