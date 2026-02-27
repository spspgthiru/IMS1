// public/js/auth.js
// Global cache for items used in stock dropdown search
let allItemsForSelect = [];


async function handleLogin() {
  const usernameInput = document.getElementById('login-username');
  const passwordInput = document.getElementById('login-password');
  const errorDiv = document.getElementById('login-error');
  const loginBtn = document.getElementById('login-btn');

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
  }

}

// ===== NEW FUNCTION: Role-based UI control =====
function initializeRoleBasedUI(user) {
  const addItemBtn = document.getElementById('add-item-btn');
  
  // Only department_admin can see/click Add Item button
  if (user.role === 'department_admin') {
    addItemBtn.style.display = 'block';
    addItemBtn.disabled = false;
  } else {
    addItemBtn.style.display = 'none';  // Hide button
    addItemBtn.disabled = true;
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
      tr.innerHTML = `
        <td>${row.item_id}</td>
        <td>${row.name}</td>
        <td>${row.category || ''}</td>
        <td>${row.unit || ''}</td>
        <td>${row.quantity_on_hand}</td>
        <td>${row.quantity_reserved}</td>
        <td>${row.quantity_available}</td>
		<td>${row.location_name || ''}</td>
      `;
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
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="5">Failed to load items.</td></tr>';
    if (itemSelect) itemSelect.innerHTML = '<option value="">Error loading items</option>';
    err.textContent = e.message || 'Error loading items';
    err.classList.remove('hidden');
  }
}

async function populateHistoryItemsDropdown() {
  const select = document.getElementById('history-item');
  if (!select) return;

  try {
    const res = await apiRequest('/api/items');
    const items = res.data || [];

    // base option
    select.innerHTML = '<option value="">All Items</option>';

    items.forEach(it => {
      const opt = document.createElement('option');
      opt.value = it.id;
      opt.textContent = `${it.id} - ${it.name}`;
      select.appendChild(opt);
    });
  } catch (e) {
    // simple fallback
    select.innerHTML = '<option value="">(Error loading items)</option>';
  }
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
  tbody.innerHTML = '<tr><td colspan="9">Loading...</td></tr>';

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

  const query = params.toString() ? `?${params.toString()}` : '';

  try {
    const res = await apiRequest(`/api/stock/history${query}`);
    const rows = res.data || [];

    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9">No transactions found.</td></tr>';
      return;
    }

    tbody.innerHTML = '';
    rows.forEach(r => {
      const tr = document.createElement('tr');

      const qtyDisplay =
        r.movement_type === 'ISSUE' ? `-${r.quantity}` : `+${r.quantity}`;

      tr.innerHTML = `
        <td>${r.created_at}</td>
        <td>${r.item_name || ''}</td>
        <td>${r.movement_type}</td>
        <td>${qtyDisplay}</td>
        <td>${r.stock_before}</td>
        <td>${r.stock_after}</td>
        <td>${r.reference || ''}</td>
        <td>${r.issued_to || ''}</td>
        <td>${r.created_by_username || ''}</td>
      `;
      tbody.appendChild(tr);
    });
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="9">Failed to load history.</td></tr>';
    errDiv.textContent = e.message || 'Error loading history';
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
        roleSelect.appendChild(opt);
      });
    } else {
      roleSelect.innerHTML = '<option value="">No roles</option>';
    }
  } catch (e) {
    deptSelect.innerHTML = '<option value="">Error loading</option>';
    roleSelect.innerHTML = '<option value="">Error loading</option>';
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

  const msg = document.getElementById('item-message');
  const err = document.getElementById('item-error');
  const btn = document.getElementById('add-item-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  const name = nameInput.value.trim();
  const category = catInput.value.trim();
  const unit = unitInput.value.trim();
  const minQty = parseInt(minQtyInput.value, 10) || 0;
  const location = locInput.value.trim();


  if (!name) {
    err.textContent = 'Item name is required';
    err.classList.remove('hidden');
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
        location
      })
    });

    msg.textContent = 'Item created successfully';
    msg.classList.remove('hidden');

    nameInput.value = '';
    catInput.value = '';
    unitInput.value = '';
    minQtyInput.value = '0';
    locInput.value = '';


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
    document.getElementById('item-unit').value = item.unit || '';
    document.getElementById('item-min-qty').value = item.min_quantity || 0;
    document.getElementById('item-location').value = item.location_name || '';


    const btn = document.getElementById('add-item-btn');
    btn.textContent = 'Update Item';
    btn.dataset.editingId = itemId;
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

  const msg = document.getElementById('item-message');
  const err = document.getElementById('item-error');
  const btn = document.getElementById('add-item-btn');

  msg.classList.add('hidden');
  err.classList.add('hidden');
  msg.textContent = '';
  err.textContent = '';

  const name = nameInput.value.trim();
  const category = catInput.value.trim();
  const unit = unitInput.value.trim();
  const minQty = parseInt(minQtyInput.value, 10) || 0;
  const location = locInput.value.trim();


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
        location
      })
    });

    msg.textContent = 'Item updated successfully';
    msg.classList.remove('hidden');

    // reset form + button
    nameInput.value = '';
    catInput.value = '';
    unitInput.value = '';
    minQtyInput.value = '0';
    locInput.value = '';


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

  btn.disabled = true;

  try {
    await apiRequest('/api/stock/receive', {
      method: 'POST',
      body: JSON.stringify({
        item_id: itemId,
        quantity: qty,
        reference
      })
    });

    msg.textContent = 'Stock received successfully';
    msg.classList.remove('hidden');

    qtyInput.value = '0';
    refInput.value = '';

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

  btn.disabled = true;

  try {
    await apiRequest('/api/stock/issue', {
      method: 'POST',
      body: JSON.stringify({
        item_id: itemId,
        quantity: qty,
        issued_to,
        reference
      })
    });

    msg.textContent = 'Stock issued successfully';
    msg.classList.remove('hidden');

    qtyInput.value = '0';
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

  if (!deptId || !roleId) {
    err.textContent = 'Department and Role are required';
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
        department_id: parseInt(deptId, 10),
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
  if (!deptId || !roleId) {
    err.textContent = 'Department and Role are required';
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
        department_id: parseInt(deptId, 10),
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
  } else {
    showLoginSection();
  }

  document.getElementById('login-btn').addEventListener('click', handleLogin);
  document.getElementById('logout-link').addEventListener('click', handleLogout);

  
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
    });

    // Enter in search box -> focus dropdown
    itemSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        itemSelect.focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        // if dropdown has options, focus it
        if (itemSelect.options.length > 0) {
          itemSelect.focus();
        }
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
      } else if (view === 'view-transactions') {
        populateHistoryItemsDropdown();
        loadHistory();
      } else if (view === 'view-masters') {
        loadDepartmentsAndRoles();
        loadDepartmentsForMaster();
        loadUsers();
      } else if (view === 'view-reports') {
        loadStockSummary();
        loadMovementSummary();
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

