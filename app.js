const STORAGE_KEY = 'rh-enterprise-customers';
const API_HOST = ''; // GitHub Pages 部署时改为后端地址，如 'http://your-server:3080'
const API_BASE = API_HOST + '/api/data';
const AUTH_URL = API_HOST + '/api/auth/login';
const LOGIN_KEY = 'rh-login-session';
const LOGIN_USER_KEY = 'rh-login-user';

/* ========== 登录 ========== */
function isLoggedIn() {
  return localStorage.getItem(LOGIN_KEY) === 'true';
}
function showApp() {
  document.getElementById('login-mask').classList.add('hidden');
  document.getElementById('app-topbar').classList.remove('hidden');
  document.getElementById('app-body').classList.remove('hidden');
  const userSpan = document.getElementById('topbar-user');
  if (userSpan) userSpan.textContent = localStorage.getItem(LOGIN_USER_KEY) || '';
}
function showLogin() {
  localStorage.removeItem(LOGIN_KEY);
  localStorage.removeItem(LOGIN_USER_KEY);
  document.getElementById('login-mask').classList.remove('hidden');
  document.getElementById('app-topbar').classList.add('hidden');
  document.getElementById('app-body').classList.add('hidden');
  document.getElementById('login-user').value = '';
  document.getElementById('login-pass').value = '';
  document.getElementById('login-error').classList.add('hidden');
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const u = document.getElementById('login-user').value.trim();
  const p = document.getElementById('login-pass').value;
  document.getElementById('login-error').classList.add('hidden');
  try {
    const res = await fetch(AUTH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user: u, pass: p }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      localStorage.setItem(LOGIN_KEY, 'true');
      localStorage.setItem(LOGIN_USER_KEY, data.user);
      showApp();
      initApp();
    } else {
      document.getElementById('login-error').classList.remove('hidden');
    }
  } catch (err) {
    document.getElementById('login-error').textContent = '连接服务器失败';
    document.getElementById('login-error').classList.remove('hidden');
  }
});

document.getElementById('logout-btn').addEventListener('click', () => {
  showLogin();
});

/* ========== 工具函数 ========== */
function getEnterprises() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch { return []; }
}
function saveEnterprises(list) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}
function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}
function escapeHtml(v) {
  if (v == null) return '';
  const d = document.createElement('div');
  d.textContent = String(v);
  return d.innerHTML;
}
function formatDate(val) {
  if (val == null || val === '') return '';
  const d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function parseUserIdsStr(s) {
  if (!s) return [];
  return String(s).split(/[\s,，、\n]+/).map((x) => x.trim()).filter(Boolean);
}
function defaultEnterprise() {
  return { id:'', name:'', userIds:[], businessScenario:'', serviceRegion:'', businessLaunchTime:'',
    aiServicesUsed:[], productAiServices:'', estimatedMonthlyConsumption:'', peakHours:'',
    suggestionsForRh:'', phone:'', email:'' };
}

/* ========== 页面路由 ========== */
function switchPage(name) {
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.page === name));
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === 'page-' + name));
  if (name === 'dashboard') loadDashboard();
}
document.querySelectorAll('.nav-item').forEach((n) => {
  n.addEventListener('click', (e) => { e.preventDefault(); switchPage(n.dataset.page); });
});

/* ========== 企业列表（侧边栏） ========== */
let currentEntId = null;
const entSummaryCache = {};

function fmtAmount(v, digits) {
  if (v == null) return '—';
  return Number(v).toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function renderSidebar(filter) {
  const list = getEnterprises();
  const el = document.getElementById('enterprise-list');
  const tip = document.getElementById('empty-tip');
  el.innerHTML = '';
  const kw = (filter || '').trim().toLowerCase();
  let filtered = kw ? list.filter((e) =>
    (e.name || '').toLowerCase().includes(kw) ||
    (Array.isArray(e.userIds) && e.userIds.some((uid) => String(uid).includes(kw)))
  ) : list;

  const sortVal = document.getElementById('enterprise-sort').value;
  if (sortVal === 'time-desc') {
    filtered = [...filtered].sort((a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0));
  } else if (sortVal !== 'default') {
    const [field, dir] = sortVal.split('-');
    const key = field === 'recharge' ? 'total' : 'totalConsume';
    filtered = [...filtered].sort((a, b) => {
      const va = entSummaryCache[a.id] ? Number(entSummaryCache[a.id][key] || 0) : 0;
      const vb = entSummaryCache[b.id] ? Number(entSummaryCache[b.id][key] || 0) : 0;
      return dir === 'desc' ? vb - va : va - vb;
    });
  }

  if (filtered.length === 0) { tip.classList.remove('hidden'); return; }
  tip.classList.add('hidden');
  filtered.forEach((ent) => {
    const div = document.createElement('div');
    div.className = 'ent-item' + (ent.id === currentEntId ? ' active' : '');
    const s = entSummaryCache[ent.id];
    const rechargeText = s ? fmtAmount(s.total, 2) : '…';
    const consumeText = s ? fmtAmount(s.totalConsume, 3) : '…';
    div.innerHTML = '<div class="ent-item-name">' + escapeHtml(ent.name) + '</div>' +
      '<div class="ent-item-stats">' +
      '<span class="stat-recharge">充值 ' + rechargeText + '</span>' +
      '<span class="stat-consume">消耗 ' + consumeText + '</span>' +
      '</div>';
    div.addEventListener('click', () => selectEnterprise(ent.id));
    div.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showContextMenu(e.pageX, e.pageY, ent.id, ent.name);
    });
    el.appendChild(div);
  });
}

function showContextMenu(x, y, entId, entName) {
  let menu = document.getElementById('ctx-menu');
  if (!menu) {
    menu = document.createElement('div');
    menu.id = 'ctx-menu';
    menu.className = 'ctx-menu';
    document.body.appendChild(menu);
  }
  menu.innerHTML = '<div class="ctx-menu-item ctx-menu-danger" data-action="delete">删除「' + escapeHtml(entName) + '」</div>';
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  menu.classList.add('visible');

  const onAction = (ev) => {
    const action = ev.target.dataset.action;
    if (action === 'delete') {
      if (confirm('确定删除企业「' + entName + '」？')) {
        saveEnterprises(getEnterprises().filter((e) => e.id !== entId));
        delete entSummaryCache[entId];
        if (currentEntId === entId) { currentEntId = null; showNoSelection(); }
        renderSidebar(document.getElementById('enterprise-search').value);
      }
    }
    hideContextMenu();
  };

  const hideContextMenu = () => {
    menu.classList.remove('visible');
    menu.removeEventListener('click', onAction);
    document.removeEventListener('click', hideContextMenu);
    document.removeEventListener('contextmenu', hideContextMenu);
  };

  setTimeout(() => {
    menu.addEventListener('click', onAction);
    document.addEventListener('click', hideContextMenu);
    document.addEventListener('contextmenu', hideContextMenu);
  }, 0);
}

let entSummaryLoading = false;
async function loadEntSummaries() {
  if (entSummaryLoading) return;
  entSummaryLoading = true;
  await new Promise((r) => setTimeout(r, 3000));
  const list = getEnterprises();
  for (const ent of list) {
    if (entSummaryCache[ent.id] || !ent.userIds || !ent.userIds.length) continue;
    try {
      const data = await fetchApi('/summary', ent.userIds);
      entSummaryCache[ent.id] = data;
      renderSidebar(document.getElementById('enterprise-search').value);
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 500));
  }
  entSummaryLoading = false;
}

document.getElementById('enterprise-search').addEventListener('input', (e) => renderSidebar(e.target.value));
document.getElementById('enterprise-sort').addEventListener('change', () => renderSidebar(document.getElementById('enterprise-search').value));

/* ========== 选中企业 ========== */
async function selectEnterprise(id) {
  currentEntId = id;
  renderSidebar(document.getElementById('enterprise-search').value);
  const ent = getEnterprises().find((e) => e.id === id);
  if (!ent) { showNoSelection(); return; }
  document.getElementById('no-selection').classList.add('hidden');
  document.getElementById('enterprise-detail').classList.remove('hidden');
  renderInfoDisplay(ent);
  hideInfoForm();
  await loadSummary(ent);
  loadAllTabs(ent);
}

function showNoSelection() {
  document.getElementById('no-selection').classList.remove('hidden');
  document.getElementById('enterprise-detail').classList.add('hidden');
}

/* ========== 汇总数据 ========== */
async function loadSummary(ent) {
  const $total = document.getElementById('sum-total');
  const $consume = document.getElementById('sum-consume');
  const $balance = document.getElementById('sum-balance');
  const $types = document.getElementById('sum-types');

  $total.textContent = '加载中…';
  $consume.textContent = '加载中…';
  $balance.textContent = '加载中…';
  $types.textContent = '正在查询数据库，ID 较多时可能需要等待…';

  if (!ent.userIds || !ent.userIds.length) {
    $total.textContent = '—';
    $consume.textContent = '—';
    $balance.textContent = '—';
    $types.textContent = '请先添加 RH 账号';
    return;
  }

  try {
    const data = await fetchApi('/summary', ent.userIds);
    entSummaryCache[ent.id] = data;
    renderSidebar(document.getElementById('enterprise-search').value);
    $total.textContent = data.total != null ? Number(data.total).toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2}) : '0.00';
    $consume.textContent = data.totalConsume != null ? Number(data.totalConsume).toLocaleString('zh-CN', {minimumFractionDigits: 3, maximumFractionDigits: 3}) : '0.000';
    $balance.textContent = data.walletBalance != null ? Number(data.walletBalance).toLocaleString('zh-CN', {minimumFractionDigits: 3, maximumFractionDigits: 3}) : '0.000';
    if (Array.isArray(data.byType) && data.byType.length) {
      $types.innerHTML = data.byType.map((t) =>
        '<span style="display:inline-block;margin-right:12px;">' + escapeHtml(t.typeName) + '：<b>' + escapeHtml(Number(t.amount).toLocaleString('zh-CN', {minimumFractionDigits: 2})) + '</b></span>'
      ).join('');
    } else {
      $types.textContent = '暂无充值记录';
    }
  } catch (err) {
    $total.textContent = '查询失败';
    $consume.textContent = '查询失败';
    $balance.textContent = '查询失败';
    $types.textContent = '错误：' + (err.message || '未知');
    console.error('summary error:', err);
  }
}

/* ========== API ========== */
async function fetchApi(path, userIds) {
  const url = API_BASE + path + '?ids=' + encodeURIComponent(userIds.join(','));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  let res;
  try { res = await fetch(url, { signal: controller.signal }); } finally { clearTimeout(timer); }
  const text = await res.text();
  if (!res.ok) {
    let msg = res.statusText;
    try { const j = JSON.parse(text); if (j && j.error) msg = j.error; } catch (_) {}
    throw new Error(msg);
  }
  return text ? JSON.parse(text) : [];
}

/* ========== 企业信息展示 ========== */
const fieldLabels = {
  name: '企业名称', userIds: 'RH 账号', businessScenario: '业务场景', serviceRegion: '服务区域',
  businessLaunchTime: '上线时间', aiServicesUsed: 'AI 服务', productAiServices: '产品 AI 服务',
  estimatedMonthlyConsumption: '预估月消耗', peakHours: '高峰时段', suggestionsForRh: '对 RH 建议',
  phone: '联系电话', email: '邮箱'
};

const wideFields = ['userIds', 'suggestionsForRh', 'productAiServices'];

document.getElementById('info-toggle').addEventListener('click', () => {
  const display = document.getElementById('info-display');
  const arrow = document.getElementById('toggle-arrow');
  const isCollapsed = display.classList.contains('collapsed');
  display.classList.toggle('collapsed', !isCollapsed);
  display.classList.toggle('expanded', isCollapsed);
  arrow.classList.toggle('open', isCollapsed);
});

function renderInfoDisplay(ent) {
  const el = document.getElementById('info-display');
  let html = '';
  for (const [k, label] of Object.entries(fieldLabels)) {
    let val = ent[k];
    if (Array.isArray(val)) val = val.join(', ');
    if (!val && val !== 0) val = '—';
    const wide = wideFields.includes(k) ? ' full-width' : '';
    html += '<div class="info-row' + wide + '"><span class="info-label">' + escapeHtml(label) + '</span><span class="info-value">' + escapeHtml(val) + '</span></div>';
  }
  el.innerHTML = html;
}

/* ========== 企业信息编辑 ========== */
function showInfoForm(ent) {
  document.getElementById('info-display').style.display = 'none';
  document.getElementById('edit-info-btn').style.display = 'none';
  document.getElementById('info-form').classList.remove('hidden');
  if (!ent) ent = defaultEnterprise();
  document.getElementById('edit-id').value = ent.id || '';
  document.getElementById('edit-name').value = ent.name || '';
  document.getElementById('edit-userIds').value = Array.isArray(ent.userIds) ? ent.userIds.join(', ') : '';
  document.getElementById('edit-businessScenario').value = ent.businessScenario || '';
  document.getElementById('edit-serviceRegion').value = ent.serviceRegion || '';
  document.getElementById('edit-businessLaunchTime').value = ent.businessLaunchTime || '';
  document.querySelectorAll('input[name="editAi"]').forEach((cb) => {
    cb.checked = Array.isArray(ent.aiServicesUsed) && ent.aiServicesUsed.includes(cb.value);
  });
  document.getElementById('edit-productAiServices').value = ent.productAiServices || '';
  document.getElementById('edit-estimatedMonthlyConsumption').value = ent.estimatedMonthlyConsumption || '';
  document.getElementById('edit-peakHours').value = ent.peakHours || '';
  document.getElementById('edit-suggestionsForRh').value = ent.suggestionsForRh || '';
  document.getElementById('edit-phone').value = ent.phone || '';
  document.getElementById('edit-email').value = ent.email || '';
}

function hideInfoForm() {
  document.getElementById('info-form').classList.add('hidden');
  document.getElementById('info-display').style.display = '';
  document.getElementById('edit-info-btn').style.display = '';
}

document.getElementById('edit-info-btn').addEventListener('click', () => {
  const ent = getEnterprises().find((e) => e.id === currentEntId);
  if (ent) {
    document.getElementById('info-display').classList.remove('collapsed');
    document.getElementById('info-display').classList.add('expanded');
    document.getElementById('toggle-arrow').classList.add('open');
    showInfoForm(ent);
  }
});

document.getElementById('cancel-edit-btn').addEventListener('click', hideInfoForm);

document.getElementById('info-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = document.getElementById('edit-id').value;
  const name = document.getElementById('edit-name').value.trim();
  const userIds = parseUserIdsStr(document.getElementById('edit-userIds').value);
  if (!name || !userIds.length) { alert('请填写企业名称和至少一个 RH 账号'); return; }
  const ent = {
    id: id || genId(), name, userIds,
    businessScenario: document.getElementById('edit-businessScenario').value.trim(),
    serviceRegion: document.getElementById('edit-serviceRegion').value.trim(),
    businessLaunchTime: document.getElementById('edit-businessLaunchTime').value.trim(),
    aiServicesUsed: Array.from(document.querySelectorAll('input[name="editAi"]:checked')).map((c) => c.value),
    productAiServices: document.getElementById('edit-productAiServices').value.trim(),
    estimatedMonthlyConsumption: document.getElementById('edit-estimatedMonthlyConsumption').value.trim(),
    peakHours: document.getElementById('edit-peakHours').value.trim(),
    suggestionsForRh: document.getElementById('edit-suggestionsForRh').value.trim(),
    phone: document.getElementById('edit-phone').value.trim(),
    email: document.getElementById('edit-email').value.trim(),
  };
  const list = getEnterprises();
  const idx = list.findIndex((x) => x.id === ent.id);
  if (idx >= 0) list[idx] = ent; else list.push(ent);
  saveEnterprises(list);
  renderSidebar(document.getElementById('enterprise-search').value);
  selectEnterprise(ent.id);
});

document.getElementById('delete-enterprise-btn').addEventListener('click', () => {
  if (!currentEntId || !confirm('确定删除该企业？')) return;
  saveEnterprises(getEnterprises().filter((e) => e.id !== currentEntId));
  currentEntId = null;
  renderSidebar();
  showNoSelection();
});

/* 新建企业 */
document.getElementById('add-enterprise-btn').addEventListener('click', () => {
  switchPage('customers');
  document.getElementById('no-selection').classList.add('hidden');
  document.getElementById('enterprise-detail').classList.remove('hidden');
  document.getElementById('summary-cards').style.display = 'none';
  document.querySelector('.data-tabs-section').style.display = 'none';
  showInfoForm(defaultEnterprise());
});

/* ========== 数据 Tabs（懒加载） ========== */
const tabLoaded = { recharge: false, consumption: false, running: false };

document.querySelectorAll('.data-tabs-section .tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.data-tabs-section .tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.data-tabs-section .tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    const panel = document.getElementById('panel-' + tab);
    if (panel) panel.classList.add('active');
    if (!tabLoaded[tab]) loadTab(tab);
  });
});

function setPanelState(panel, loading, empty, msg) {
  const ld = document.getElementById(panel + '-loading');
  const em = document.getElementById(panel + '-empty');
  if (ld) ld.classList.toggle('hidden', !loading);
  if (em) { em.classList.toggle('hidden', !empty); if (msg) em.textContent = msg; }
}

let rawRechargeData = [];
let rawConsumptionData = [];

function populateFilterSelect(selectId, rows, idField) {
  const sel = document.getElementById(selectId);
  const prev = sel.value;
  const uids = [...new Set(rows.map((r) => String(r[idField])))];
  sel.innerHTML = '<option value="">全部</option>';
  uids.forEach((uid) => {
    const opt = document.createElement('option');
    opt.value = uid;
    opt.textContent = uid;
    sel.appendChild(opt);
  });
  if (prev && uids.includes(prev)) sel.value = prev;
}

function renderRecharge(rows) {
  rawRechargeData = rows;
  populateFilterSelect('filter-recharge-uid', rows, 'user_id');
  applyRechargeFilter();
}

function applyRechargeFilter() {
  const filterUid = document.getElementById('filter-recharge-uid').value;
  const filtered = filterUid ? rawRechargeData.filter((r) => String(r.user_id) === filterUid) : rawRechargeData;
  const tbody = document.querySelector('#table-recharge tbody');
  tbody.innerHTML = '';
  filtered.forEach((r) => {
    const tr = document.createElement('tr');
    const cur = (r.currency && String(r.currency).trim()) || 'CNY';
    tr.innerHTML = '<td>' + escapeHtml(r.user_id) + '</td><td>' + escapeHtml(formatDate(r.date)) + '</td><td>' + escapeHtml(r.totalAmount) + '</td><td>' + escapeHtml(cur) + '</td>';
    tbody.appendChild(tr);
  });
  const total = filtered.reduce((s, r) => s + Number(r.totalAmount || 0), 0);
  document.getElementById('stat-recharge').innerHTML =
    '总充值：<b>' + total.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</b>';
}

document.getElementById('filter-recharge-uid').addEventListener('change', applyRechargeFilter);
document.getElementById('filter-consumption-uid').addEventListener('change', applyConsumptionFilter);

function renderConsumption(rows) {
  rawConsumptionData = rows;
  populateFilterSelect('filter-consumption-uid', rows, 'user_id');
  applyConsumptionFilter();
}

function applyConsumptionFilter() {
  const filterUid = document.getElementById('filter-consumption-uid').value;
  const filtered = filterUid ? rawConsumptionData.filter((r) => String(r.user_id) === filterUid) : rawConsumptionData;
  const tbody = document.querySelector('#table-consumption tbody');
  tbody.innerHTML = '';
  filtered.forEach((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td>' + escapeHtml(r.user_id) + '</td><td>' + escapeHtml(formatDate(r.consume_date)) + '</td><td>' + escapeHtml(r.wallet_consume) + '</td><td>' + escapeHtml(r.remaining_amount) + '</td>';
    tbody.appendChild(tr);
  });
  const totalConsume = filtered.reduce((s, r) => s + Number(r.wallet_consume || 0), 0);
  document.getElementById('stat-consumption').innerHTML =
    '总消耗：<b>' + totalConsume.toLocaleString('zh-CN', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + '</b>';
}

function renderRunning(rows) {
  const tbody = document.querySelector('#table-running tbody');
  tbody.innerHTML = '';
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td>' + escapeHtml(r.user_id) + '</td><td>' + escapeHtml(r.task_type) + '</td><td>' + escapeHtml(r.workflow_name) + '</td><td>' + escapeHtml(r.task_name_display) + '</td><td>' + escapeHtml(r.total_run_count) + '</td><td>' + escapeHtml(r.success_count) + '</td><td>' + escapeHtml(r.failed_count) + '</td>';
    tbody.appendChild(tr);
  });
}

let trendChart = null;

function renderTrend(data) {
  const ctx = document.getElementById('chart-trend');
  if (trendChart) { trendChart.destroy(); trendChart = null; }
  if (!data || !data.length) return;

  const labels = data.map((d) => d.month);
  trendChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: '充值',
          data: data.map((d) => d.recharge),
          borderColor: '#00b42a',
          backgroundColor: 'rgba(0,180,42,0.08)',
          fill: true,
          tension: 0.3,
          pointRadius: 4,
          pointHoverRadius: 6,
        },
        {
          label: '消耗',
          data: data.map((d) => Math.abs(d.consume)),
          borderColor: '#ff7d00',
          backgroundColor: 'rgba(255,125,0,0.08)',
          fill: true,
          tension: 0.3,
          pointRadius: 4,
          pointHoverRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top' },
        tooltip: {
          callbacks: {
            label: function (ctx) {
              return ctx.dataset.label + '：' + Number(ctx.parsed.y).toLocaleString('zh-CN', { minimumFractionDigits: 2 });
            }
          }
        }
      },
      scales: {
        y: { min: 0, beginAtZero: true, ticks: { callback: (v) => v.toLocaleString() } },
        x: { grid: { display: false } },
      }
    }
  });
}

function resetTabs() {
  tabLoaded.trend = false;
  tabLoaded.recharge = false;
  tabLoaded.consumption = false;
  tabLoaded.running = false;
  rawRechargeData = [];
  rawConsumptionData = [];
  if (trendChart) { trendChart.destroy(); trendChart = null; }
  document.querySelector('#table-recharge tbody').innerHTML = '';
  document.querySelector('#table-consumption tbody').innerHTML = '';
  document.querySelector('#table-running tbody').innerHTML = '';
  document.getElementById('filter-recharge-uid').innerHTML = '<option value="">全部</option>';
  document.getElementById('filter-consumption-uid').innerHTML = '<option value="">全部</option>';
}

async function loadTab(tab) {
  const ent = getEnterprises().find((e) => e.id === currentEntId);
  if (!ent || !ent.userIds || !ent.userIds.length) {
    setPanelState(tab, false, true, '请先添加 RH 账号');
    return;
  }
  setPanelState(tab, true, false);
  try {
    const apiMap = { trend: '/trend', recharge: '/recharge', consumption: '/consumption', running: '/running' };
    const renderMap = { trend: renderTrend, recharge: renderRecharge, consumption: renderConsumption, running: renderRunning };
    const data = await fetchApi(apiMap[tab], ent.userIds);
    setPanelState(tab, false, false);
    renderMap[tab](data || []);
    tabLoaded[tab] = true;
    if (!data || !data.length) setPanelState(tab, false, true, '暂无数据（近 90 天）');
  } catch (err) {
    setPanelState(tab, false, true, '加载失败：' + (err.message || ''));
    console.error(tab, err);
  }
}

function loadAllTabs(ent) {
  document.getElementById('summary-cards').style.display = '';
  document.querySelector('.data-tabs-section').style.display = '';
  resetTabs();
  const activeTab = document.querySelector('.tab-btn.active');
  const tab = activeTab ? activeTab.dataset.tab : 'recharge';
  loadTab(tab);
}

/* ========== 导入 ========== */
document.getElementById('import-toggle-btn').addEventListener('click', () => {
  document.getElementById('import-panel').classList.toggle('hidden');
});

function doImport(text) {
  const lines = text.split(/\n/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) { alert('没有可导入的内容'); return; }
  const list = getEnterprises();
  let added = 0;
  lines.forEach((line) => {
    const parts = line.split(/[,，\t]/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    const name = parts[0];
    const userIds = parts.slice(1).filter((p) => /^\d+$/.test(p));
    if (!name) return;
    list.push({ ...defaultEnterprise(), id: genId(), name, userIds });
    added++;
  });
  saveEnterprises(list);
  renderSidebar();
  alert('已导入 ' + added + ' 条企业');
}

document.getElementById('import-btn').addEventListener('click', () => {
  doImport(document.getElementById('import-text').value);
  document.getElementById('import-text').value = '';
});

document.getElementById('import-file').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { doImport(reader.result || ''); e.target.value = ''; };
  reader.readAsText(file, 'UTF-8');
});

/* ========== 导入企业信息（从 import-data.json） ========== */
async function mergeImportData() {
  try {
    const res = await fetch('/import-data.json');
    if (!res.ok) return;
    const importList = await res.json();
    if (!Array.isArray(importList) || !importList.length) return;

    const list = getEnterprises();
    let updated = 0;
    importList.forEach((imp) => {
      if (!imp.name) return;
      const ent = list.find((e) => e.name && e.name.trim() === imp.name.trim());
      if (!ent) return;
      const fields = ['businessScenario', 'serviceRegion', 'businessLaunchTime',
        'estimatedMonthlyConsumption', 'peakHours'];
      fields.forEach((f) => {
        if (imp[f] && imp[f] !== '-' && !ent[f]) ent[f] = imp[f];
      });
      updated++;
    });

    if (updated > 0) {
      saveEnterprises(list);
      renderSidebar(document.getElementById('enterprise-search').value);
      console.log('已合并 ' + updated + ' 条企业信息');
    }
  } catch (e) { console.log('import-data.json not found, skip'); }
}

/* ========== 数据看板 ========== */
let dbData = null;
let dbLoaded = false;
let dbTrendChart = null;
let dbRankType = 'recharge';
let dbRankDays = '7';
let dbCmpDays = '7';
let dbCmpSort = 'recharge';

async function loadDashboard() {
  if (dbLoaded && dbData) { renderDbSummary(); return; }
  const ents = getEnterprises();
  if (!ents.length) {
    document.getElementById('db-loading').textContent = '暂无企业数据，请先在客户管理中添加企业';
    document.getElementById('db-loading').classList.remove('hidden');
    return;
  }
  document.getElementById('db-loading').textContent = '正在加载数据看板（查询 ' + ents.length + ' 个企业），请稍候…';
  document.getElementById('db-loading').classList.remove('hidden');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    const res = await fetch(API_BASE + '/dashboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enterprises: ents.map((e) => ({ name: e.name, userIds: e.userIds || [] })) }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) { const t = await res.text(); throw new Error(t); }
    dbData = await res.json();
    dbLoaded = true;
    renderDbSummary();
    renderDbTrend();
    renderDbRanking();
    renderDbComparison();
    document.getElementById('db-loading').classList.add('hidden');
  } catch (err) {
    console.error('dashboard error', err);
    document.getElementById('db-loading').textContent = '加载失败：' + (err.message || '未知错误');
  }
}

function renderDbSummary() {
  if (!dbData || !dbData.summary) return;
  const periods = ['yesterday', 'last7days', 'thisMonth'];
  const fields = ['totalRecharge', 'memberRecharge', 'rhCoinRecharge', 'walletRecharge', 'walletConsume'];
  for (const p of periods) {
    const s = dbData.summary[p];
    if (!s) continue;
    for (const f of fields) {
      const el = document.getElementById('db-v-' + f + '-' + p);
      if (el) el.textContent = fmtAmount(s[f], f === 'walletConsume' ? 3 : 2);
    }
  }
}

function renderDbTrend() {
  if (dbTrendChart) { dbTrendChart.destroy(); dbTrendChart = null; }
  if (!dbData || !dbData.trend || !dbData.trend.length) return;
  const d = dbData.trend;
  dbTrendChart = new Chart(document.getElementById('db-chart-trend'), {
    type: 'line',
    data: {
      labels: d.map((r) => r.date.slice(5)),
      datasets: [
        { label: '充值', data: d.map((r) => r.recharge), borderColor: '#00b42a', backgroundColor: 'rgba(0,180,42,0.08)', fill: true, tension: 0.3, pointRadius: 3 },
        { label: '消耗', data: d.map((r) => r.consume), borderColor: '#ff7d00', backgroundColor: 'rgba(255,125,0,0.08)', fill: true, tension: 0.3, pointRadius: 3 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'top' }, tooltip: { callbacks: { label: (ctx) => ctx.dataset.label + '：' + Number(ctx.parsed.y).toLocaleString('zh-CN', { minimumFractionDigits: 2 }) } } },
      scales: { y: { min: 0, beginAtZero: true, ticks: { callback: (v) => v.toLocaleString() } }, x: { grid: { display: false } } },
    },
  });
}

function renderDbRanking() {
  if (!dbData || !dbData.ranking) return;
  const list = dbData.ranking[dbRankType + dbRankDays] || [];
  const tbody = document.querySelector('#db-rank-table tbody');
  tbody.innerHTML = '';
  list.forEach((r, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td>' + (i + 1) + '</td><td>' + escapeHtml(r.name) + '</td><td>' + fmtAmount(r.amount, 2) + '</td>';
    tbody.appendChild(tr);
  });
}

function renderDbComparison() {
  if (!dbData || !dbData.comparison) return;
  const days = dbCmpDays;
  const list = [...(dbData.comparison[days === '7' ? 'days7' : 'days30'] || [])];

  if (dbCmpSort === 'recharge') {
    list.sort((a, b) => b.rechargeCur - a.rechargeCur);
  } else {
    list.sort((a, b) => b.consumeCur - a.consumeCur);
  }

  const thead = document.getElementById('db-cmp-thead');
  const pLabel = days === '7' ? '7日' : '30日';
  thead.innerHTML = '<tr><th>企业名称</th>' +
    '<th>近' + pLabel + '充值</th><th>上个' + pLabel + '充值</th><th>充值差值</th><th>充值增长率</th>' +
    '<th>近' + pLabel + '消耗</th><th>上个' + pLabel + '消耗</th><th>消耗差值</th><th>消耗增长率</th></tr>';

  const tbody = document.querySelector('#db-cmp-table tbody');
  tbody.innerHTML = '';
  const valCls = (v) => v > 0 ? 'val-positive' : v < 0 ? 'val-negative' : '';
  const fmtRate = (v) => (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  const fmtDiff = (v, d) => (v > 0 ? '+' : '') + fmtAmount(v, d);

  list.forEach((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML =
      '<td>' + escapeHtml(r.name) + '</td>' +
      '<td>' + fmtAmount(r.rechargeCur, 2) + '</td>' +
      '<td>' + fmtAmount(r.rechargePrev, 2) + '</td>' +
      '<td class="' + valCls(r.rechargeDiff) + '">' + fmtDiff(r.rechargeDiff, 2) + '</td>' +
      '<td class="' + valCls(r.rechargeRate) + '">' + fmtRate(r.rechargeRate) + '</td>' +
      '<td>' + fmtAmount(r.consumeCur, 3) + '</td>' +
      '<td>' + fmtAmount(r.consumePrev, 3) + '</td>' +
      '<td class="' + valCls(r.consumeDiff) + '">' + fmtDiff(r.consumeDiff, 3) + '</td>' +
      '<td class="' + valCls(r.consumeRate) + '">' + fmtRate(r.consumeRate) + '</td>';
    tbody.appendChild(tr);
  });
}

/* Dashboard tab switching */
document.querySelectorAll('#db-tabs .tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#db-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.db-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('dbpanel-' + btn.dataset.dbtab).classList.add('active');
  });
});

document.querySelectorAll('[data-cmpsort]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-cmpsort]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    dbCmpSort = btn.dataset.cmpsort;
    renderDbComparison();
  });
});

document.querySelectorAll('[data-ranktype]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-ranktype]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    dbRankType = btn.dataset.ranktype;
    renderDbRanking();
  });
});

document.querySelectorAll('[data-rankdays]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-rankdays]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    dbRankDays = btn.dataset.rankdays;
    renderDbRanking();
  });
});

document.querySelectorAll('[data-cmpdays]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-cmpdays]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    dbCmpDays = btn.dataset.cmpdays;
    renderDbComparison();
  });
});

/* ========== 调研表自动导入 ========== */
const SURVEY_IMPORTED_KEY = 'rh-survey-imported';
async function importSurveys() {
  try {
    const res = await fetch(API_HOST + '/api/survey/list');
    if (!res.ok) return;
    const surveys = await res.json();
    if (!Array.isArray(surveys) || !surveys.length) return;
    const imported = JSON.parse(localStorage.getItem(SURVEY_IMPORTED_KEY) || '[]');
    const list = getEnterprises();
    let changed = 0;
    for (const s of surveys) {
      if (imported.includes(s.id)) continue;
      if (!s.userIds || !s.userIds.length) { imported.push(s.id); continue; }
      const existing = list.find((e) => e.name === s.name);
      if (existing) {
        const newIds = s.userIds.filter((uid) => !existing.userIds.includes(uid));
        if (newIds.length) { existing.userIds.push(...newIds); changed++; }
        for (const k of ['businessScenario','serviceRegion','businessLaunchTime','aiServicesUsed','productAiServices','estimatedMonthlyConsumption','peakHours','suggestionsForRh']) {
          if (s[k] && (!existing[k] || (Array.isArray(existing[k]) && !existing[k].length))) existing[k] = s[k];
        }
        changed++;
      } else {
        list.push({
          id: genId(), name: s.name, userIds: s.userIds,
          businessScenario: s.businessScenario || '',
          serviceRegion: s.serviceRegion || '',
          businessLaunchTime: s.businessLaunchTime || '',
          aiServicesUsed: s.aiServicesUsed || [],
          productAiServices: s.productAiServices || '',
          estimatedMonthlyConsumption: s.estimatedMonthlyConsumption || '',
          peakHours: s.peakHours || '',
          suggestionsForRh: s.suggestionsForRh || '',
          phone: '', email: ''
        });
        changed++;
      }
      imported.push(s.id);
    }
    localStorage.setItem(SURVEY_IMPORTED_KEY, JSON.stringify(imported));
    if (changed) { saveEnterprises(list); renderSidebar(); }
  } catch (e) { /* ignore */ }
}

/* ========== 初始化 ========== */
let appInitialized = false;
function initApp() {
  if (appInitialized) return;
  appInitialized = true;
  renderSidebar();
  switchPage('customers');
  mergeImportData();
  importSurveys();
  loadEntSummaries();
}

if (isLoggedIn()) {
  showApp();
  initApp();
}
