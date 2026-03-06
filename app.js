const STORAGE_KEY = 'customer-management-customers';

function getCustomers() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCustomers(customers) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(customers));
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function renderList() {
  const customers = getCustomers();
  const listEl = document.getElementById('customer-list');
  const emptyTip = document.getElementById('empty-tip');

  listEl.innerHTML = '';

  if (customers.length === 0) {
    emptyTip.classList.remove('hidden');
    return;
  }

  emptyTip.classList.add('hidden');

  customers.forEach((c) => {
    const item = document.createElement('div');
    item.className = 'customer-item';
    item.dataset.id = c.id;
    item.innerHTML = `
      <div class="customer-info">
        <div class="name">${escapeHtml(c.name)}</div>
        <div class="phone">${escapeHtml(c.phone)}</div>
        <div class="email">${escapeHtml(c.email || '')}</div>
      </div>
      <div class="customer-actions">
        <button type="button" class="btn btn-danger" data-delete="${c.id}">删除</button>
      </div>
    `;
    listEl.appendChild(item);
  });

  listEl.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', () => deleteCustomer(btn.dataset.delete));
  });
}

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function deleteCustomer(id) {
  const customers = getCustomers().filter((c) => c.id !== id);
  saveCustomers(customers);
  renderList();
}

function addCustomer(name, phone, email) {
  const customers = getCustomers();
  customers.push({
    id: generateId(),
    name: (name || '').trim(),
    phone: (phone || '').trim(),
    email: (email || '').trim(),
  });
  saveCustomers(customers);
  renderList();
}

document.getElementById('customer-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = document.getElementById('name').value.trim();
  const phone = document.getElementById('phone').value.trim();
  const email = document.getElementById('email').value.trim();

  if (!name || !phone) {
    alert('请填写姓名和电话。');
    return;
  }

  addCustomer(name, phone, email);
  e.target.reset();
  document.getElementById('name').focus();
});

renderList();
