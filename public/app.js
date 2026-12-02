'use strict';

// ============================================================================
// 1. ESTADO GLOBAL, UTILIDADES DE SEGURIDAD Y CLIENTE API (MULTI-NAVEGADOR)
// ============================================================================
const appState = {
  currentUser: null,
  csrfToken: '',
  darkMode: true,
  activeTab: 'overview',
  period: 'week5',
  barMetric: 'leche',
  activeWeighingDate: '27/11/26',
  selectedRecordIndex: 0,
  searchQuery: '',
  cheesePriceUSD: 5.00,
  monthlyFixedCostUSD: 440,
  waMode: 'diario',
  geminiModel: 'gemini-3.5-flash',
  geminiConfigured: false,
  backendReachable: true
};

const securityState = {
  lockoutUntil: 0,
  lockoutTotalMs: 120000,
  lockoutIntervalId: null,
  expiringLinks: [],
  integrations: null
};

let cheeseRecords = [];
let correctionRequests = [];
let auditLogs = [];
let userDirectoryList = [];
let userActivityFeed = [];
let cheeseFormulaReports = [];
let scannerDiscrepancies = [];

let monthlyChartInstance = null;
let queseriaMainChartInstance = null;
let queseriaYieldChartInstance = null;
let herdWeighingChartInstance = null;

// Censo histórico del rebaño (4 cortes de pesaje)
const cowWeighingsByDate = {
  '06/11/26': [
    { id: '3009', nombre: 'Paraulata', litros: 2, weight: 405, status: 'Baja producción' },
    { id: '3001', nombre: 'Oregona', litros: 2, weight: 410, status: 'Próxima a secar' },
    { id: '22008', nombre: 'Bella', litros: 5, weight: 445, status: 'Ordeño Normal' },
    { id: '18028', nombre: 'Zamura', litros: 6, weight: 460, status: 'Alta Productora' },
    { id: '19013', nombre: 'Cachochivo', litros: 5, weight: 435, status: 'Ordeño Normal' },
    { id: '3039', nombre: 'Guallavita', litros: 3, weight: 415, status: 'Ordeño Normal' },
    { id: '3030', nombre: 'Parapara', litros: 4, weight: 425, status: 'Ordeño Normal' },
    { id: '4011', nombre: 'Corocora', litros: 2, weight: 398, status: 'Revisar curva' },
    { id: '3036', nombre: 'Caranegra', litros: 4, weight: 430, status: 'Ordeño Normal' },
    { id: '3034', nombre: 'Corazón', litros: 3, weight: 420, status: 'Ordeño Normal' },
    { id: '3037', nombre: 'Morena', litros: 5, weight: 440, status: 'Ordeño Normal' },
    { id: '4002', nombre: 'Barcolleno', litros: 3, weight: 418, status: 'Ordeño Normal' },
    { id: '19027', nombre: 'Mantequilla', litros: 6, weight: 465, status: 'Alta Productora' },
    { id: 'S/N', nombre: 'Nuvegris', litros: 2, weight: 395, status: 'Sin arete · Revisar' },
    { id: '21021', nombre: 'Purrón', litros: 8, weight: 485, status: 'Líder del Rebaño' },
    { id: '21012', nombre: 'Domino', litros: 8, weight: 475, status: 'Líder del Rebaño' },
    { id: '373', nombre: 'Cartajena', litros: 5, weight: 432, status: 'Ordeño Normal' }
  ],
  '13/11/26': [
    { id: '22008', nombre: 'Bella', litros: 4, weight: 445, status: 'Ordeño Normal' },
    { id: '18028', nombre: 'Zamura', litros: 6, weight: 460, status: 'Alta Productora' },
    { id: '19013', nombre: 'Cachochivo', litros: 4, weight: 435, status: 'Ordeño Normal' },
    { id: '3039', nombre: 'Guallavita', litros: 3, weight: 415, status: 'Ordeño Normal' },
    { id: '3030', nombre: 'Paraulata', litros: 3, weight: 422, status: 'Verificar nombre vs #3030 Parapara' },
    { id: '4011', nombre: 'Corocora', litros: 2, weight: 398, status: 'Revisar curva' },
    { id: '3036', nombre: 'Caranegra', litros: 4, weight: 430, status: 'Ordeño Normal' },
    { id: '3034', nombre: 'Corazón', litros: 3, weight: 420, status: 'Ordeño Normal' },
    { id: '3037', nombre: 'Morena', litros: 4, weight: 440, status: 'Ordeño Normal' },
    { id: '4002', nombre: 'Barcolleno', litros: 3, weight: 418, status: 'Ordeño Normal' },
    { id: '19027', nombre: 'Mantequilla', litros: 7, weight: 465, status: 'Alta Productora (+1 LT)' },
    { id: 'S/N', nombre: 'Nuvegris', litros: 2, weight: 395, status: 'Sin arete · Revisar' },
    { id: '21021', nombre: 'Purrón', litros: 8, weight: 485, status: 'Líder del Rebaño' },
    { id: '21012', nombre: 'Domino', litros: 7, weight: 475, status: 'Alta Productora' },
    { id: '373', nombre: 'Cartajena', litros: 5, weight: 432, status: 'Ordeño Normal' },
    { id: '4001', nombre: 'Campecina', litros: 4, weight: 428, status: 'Nuevo ingreso a ordeño' },
    { id: 'S/N', nombre: 'Garcita', litros: 3, weight: 412, status: 'Pendiente asignar arete' }
  ],
  '20/11/26': [
    { id: '22008', nombre: 'Bella', litros: 5, weight: 446, status: 'Recuperó a 5 LT' },
    { id: '18028', nombre: 'Zamura', litros: 6, weight: 462, status: 'Alta Productora constante' },
    { id: '19013', nombre: 'Cachochivo', litros: 4, weight: 435, status: 'Ordeño Normal' },
    { id: '3039', nombre: 'Guallavita', litros: 3, weight: 415, status: 'Ordeño Normal' },
    { id: '3030', nombre: 'Parapara', litros: 3, weight: 425, status: 'Ordeño Normal' },
    { id: '4011', nombre: 'Corocora', litros: 2, weight: 398, status: 'Evaluar secado (2 LT sostenido)' },
    { id: '3036', nombre: 'Caranegra', litros: 4, weight: 430, status: 'Ordeño Normal' },
    { id: '3034', nombre: 'Corazón', litros: 3, weight: 420, status: 'Ordeño Normal' },
    { id: '3037', nombre: 'Morena', litros: 5, weight: 442, status: 'Recuperó a 5 LT' },
    { id: '4002', nombre: 'Barcolleno', litros: 3, weight: 418, status: 'Ordeño Normal' },
    { id: '19027', nombre: 'Mantequilla', litros: 7, weight: 468, status: 'Alta Productora' },
    { id: 'S/N', nombre: 'Nuvegris', litros: 2, weight: 395, status: 'URGENTE: Sin arete · 2 LT' },
    { id: '21021', nombre: 'Purrón', litros: 8, weight: 486, status: 'Líder del Rebaño (8 LT)' },
    { id: '373', nombre: 'Cartajena', litros: 4, weight: 432, status: 'Ordeño Normal' },
    { id: '4001', nombre: 'Campecina', litros: 4, weight: 428, status: 'Estable en ordeño' },
    { id: '364', nombre: 'Garcita', litros: 3, weight: 415, status: 'Aretada correctamente (#364)' },
    { id: '88', nombre: 'Estrellita', litros: 3, weight: 408, status: 'Nuevo ingreso en ordeño' }
  ],
  '27/11/26': [
    { id: '22008', nombre: 'Bella', litros: 5, weight: 446, status: 'ÚLTIMO ORDEÑO (Secado 27/11)' },
    { id: '18028', nombre: 'Zamura', litros: 9, weight: 465, status: 'Subió a 9 LT · Verificar aviso #28028' },
    { id: '19013', nombre: 'Cachochivo', litros: 5, weight: 438, status: 'Subió +1 LT (5 LT)' },
    { id: '3039', nombre: 'Guallavita', litros: 3, weight: 415, status: 'Estable (3 LT)' },
    { id: '3030', nombre: 'Parapara', litros: 3, weight: 425, status: 'Estable (3 LT)' },
    { id: '4011', nombre: 'Corocora', litros: 3, weight: 402, status: 'Subió a 3 LT (+1 LT)' },
    { id: '3036', nombre: 'Caranegra', litros: 5, weight: 434, status: 'Subió a 5 LT (+1 LT)' },
    { id: '3034', nombre: 'Corazón', litros: 4, weight: 424, status: 'Subió a 4 LT (+1 LT)' },
    { id: '3037', nombre: 'Morena', litros: 5, weight: 442, status: 'Estable en alta (5 LT)' },
    { id: '4002', nombre: 'Barcolleno', litros: 4, weight: 420, status: 'Subió a 4 LT (+1 LT)' },
    { id: '19027', nombre: 'Mantequilla', litros: 8, weight: 470, status: 'Alta Productora (+1 LT)' },
    { id: 'S/N', nombre: 'Nuve Gris', litros: 3, weight: 398, status: 'Sin arete · Subió a 3 LT' },
    { id: '21021', nombre: 'Purrón', litros: 9, weight: 488, status: 'Élite del Rebaño (9 LT)' },
    { id: '21012', nombre: 'Domino', litros: 8, weight: 476, status: 'Regresó al ordeño (8 LT)' },
    { id: '373', nombre: 'Cartajena', litros: 5, weight: 435, status: 'Subió a 5 LT (+1 LT)' },
    { id: '4001', nombre: 'Campecina', litros: 5, weight: 432, status: 'Subió a 5 LT (+1 LT)' },
    { id: '364', nombre: 'Garcita', litros: 3, weight: 416, status: 'Estable (3 LT)' },
    { id: '88', nombre: 'Estrellita', litros: 3, weight: 410, status: 'Estable (3 LT)' },
    { id: '21029', nombre: 'Fondo blanco', litros: 10, weight: 492, status: 'NUEVA LÍDER RÉCORD (10 LT)' }
  ]
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function apiFetch(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData) && method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
  }
  if (appState.csrfToken && method !== 'GET' && method !== 'HEAD') {
    headers['X-CSRF-Token'] = appState.csrfToken;
  }
  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    method,
    headers
  });
  let data = {};
  try { data = await res.json(); } catch (_) {}
  if (res.status === 401 && url !== '/api/auth/login' && url !== '/api/auth/session') {
    showToast('Tu sesión expiró. Inicia sesión nuevamente.', 'warning');
    resetToLoginUI();
  }
  return { ok: res.ok, status: res.status, data };
}

let _iconTimer = null;
function refreshIcons() {
  if (_iconTimer) return;
  _iconTimer = requestAnimationFrame(() => {
    _iconTimer = null;
    try {
      if (window.lucide && typeof window.lucide.createIcons === 'function') {
        window.lucide.createIcons();
      }
    } catch (_) {}
  });
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const colors = {
    success: 'bg-[#121622] text-white border border-marca-naranja/60',
    warning: 'bg-marca-naranja text-white',
    info: 'bg-[#121622] text-white border border-white/15'
  };
  const toast = document.createElement('div');
  toast.className = `pointer-events-auto rounded-full px-4 py-2.5 text-[12.5px] font-semibold shadow-2xl backdrop-blur-md transition-all duration-300 ${colors[type] || colors.info}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    setTimeout(() => toast.remove(), 260);
  }, 3200);
}

function openModal(id) {
  const m = document.getElementById(id);
  if (m) { m.classList.remove('hidden'); m.classList.add('flex'); }
  refreshIcons();
}

function closeModal(id) {
  const m = document.getElementById(id);
  if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
}

function scrollToTopSlow() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function slowScrollToElement(el) {
  if (!el) return;
  const header = document.getElementById('stickyTopBar');
  const offset = header ? header.offsetHeight + 14 : 80;
  const targetY = Math.max(0, el.getBoundingClientRect().top + window.pageYOffset - offset);
  window.scrollTo({ top: targetY, behavior: 'smooth' });
}

// ============================================================================
// 2. TEMPORIZADOR SUAVE DE BLOQUEO TEMPORAL EN PANTALLA DE INICIO
// ============================================================================
function formatCountdownMMSS(msRemaining) {
  const totalSec = Math.max(0, Math.ceil(msRemaining / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function stopLockoutCountdown(clearStorage = true) {
  if (securityState.lockoutIntervalId) {
    clearInterval(securityState.lockoutIntervalId);
    securityState.lockoutIntervalId = null;
  }
  securityState.lockoutUntil = 0;
  if (clearStorage) {
    try { localStorage.removeItem('agronest_lockout_until'); localStorage.removeItem('agronest_lockout_total'); } catch (_) {}
  }
  const card = document.getElementById('lockoutCountdownCard');
  const btn = document.getElementById('loginSubmitBtn');
  const label = document.getElementById('loginSubmitLabel');
  if (card) card.classList.add('hidden');
  if (btn) btn.disabled = false;
  if (label) label.textContent = 'Entrar';
}

function startLockoutCountdown(lockedUntilMs, totalDurationMs = null) {
  const now = Date.now();
  if (!lockedUntilMs || lockedUntilMs <= now) {
    stopLockoutCountdown(true);
    return;
  }
  const remaining = lockedUntilMs - now;
  const totalMs = totalDurationMs && totalDurationMs >= remaining ? totalDurationMs : Math.max(remaining, 60000);
  securityState.lockoutUntil = lockedUntilMs;
  securityState.lockoutTotalMs = totalMs;

  try {
    localStorage.setItem('agronest_lockout_until', String(lockedUntilMs));
    localStorage.setItem('agronest_lockout_total', String(totalMs));
  } catch (_) {}

  const card = document.getElementById('lockoutCountdownCard');
  const timerText = document.getElementById('lockoutTimerText');
  const bar = document.getElementById('lockoutProgressBar');
  const btn = document.getElementById('loginSubmitBtn');
  const label = document.getElementById('loginSubmitLabel');

  if (card) card.classList.remove('hidden');
  if (btn) btn.disabled = true;

  const updateTick = () => {
    const leftMs = securityState.lockoutUntil - Date.now();
    if (leftMs <= 0) {
      stopLockoutCountdown(true);
      const errEl = document.getElementById('loginErrorMsg');
      if (errEl) errEl.classList.add('hidden');
      showToast('Bloqueo finalizado. Ya puedes iniciar sesión.', 'info');
      const userField = document.getElementById('loginUsername');
      if (userField) userField.focus();
      return;
    }
    const formatted = formatCountdownMMSS(leftMs);
    if (timerText) timerText.textContent = formatted;
    if (label) label.textContent = `Espera ${formatted}`;
    if (bar) {
      const pct = Math.max(0, Math.min(100, (leftMs / securityState.lockoutTotalMs) * 100));
      bar.style.width = `${pct.toFixed(1)}%`;
    }
  };

  if (securityState.lockoutIntervalId) clearInterval(securityState.lockoutIntervalId);
  updateTick();
  securityState.lockoutIntervalId = setInterval(updateTick, 250);
  refreshIcons();
}

async function syncLockoutStatusFromServer(username = '') {
  try {
    const cachedUntil = parseInt(localStorage.getItem('agronest_lockout_until') || '0', 10);
    const cachedTotal = parseInt(localStorage.getItem('agronest_lockout_total') || '0', 10);
    if (cachedUntil > Date.now()) {
      startLockoutCountdown(cachedUntil, cachedTotal || (cachedUntil - Date.now()));
    }
  } catch (_) {}

  try {
    const qs = username ? `?username=${encodeURIComponent(username)}` : '';
    const { ok, data } = await apiFetch(`/api/auth/lockout-status${qs}`);
    if (ok && data.locked && data.lockedUntil > Date.now()) {
      const totalMs = Math.max(data.retryAfterSeconds * 1000, securityState.lockoutTotalMs || 60000);
      startLockoutCountdown(data.lockedUntil, totalMs);
    } else if (ok && !data.locked) {
      stopLockoutCountdown(true);
    }
  } catch (_) {}
}

// ============================================================================
// 3. AUTENTICACIÓN CON SERVIDOR (SQLITE MULTI-NAVEGADOR) Y TEMA
// ============================================================================
function togglePasswordVisibility() {
  const input = document.getElementById('loginPassword');
  const icon = document.getElementById('loginEyeIcon');
  if (!input || !icon) return;
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  icon.setAttribute('data-lucide', isHidden ? 'eye-off' : 'eye');
  refreshIcons();
}

function applyTheme(isDark) {
  appState.darkMode = isDark;
  document.documentElement.classList.toggle('dark', isDark);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', isDark ? '#160A0D' : '#F1DFDD');
  document.querySelectorAll('.theme-icon-moon').forEach(el => el.classList.toggle('hidden', isDark));
  document.querySelectorAll('.theme-icon-sun').forEach(el => el.classList.toggle('hidden', !isDark));
  try { localStorage.setItem('agronest_theme_v2', isDark ? 'dark' : 'light'); } catch (_) {}

  if (appState.currentUser && appState.currentUser.role !== 'operator') {
    if (appState.activeTab === 'mensual') renderMonthlySummary();
    if (appState.activeTab === 'queseria') renderFullQueseriaView();
    if (appState.activeTab === 'rebano') renderHerdTable();
  }
}

function toggleTheme() { applyTheme(!appState.darkMode); }

async function handleSystemLogin(e) {
  e.preventDefault();
  const errEl = document.getElementById('loginErrorMsg');
  const btn = document.getElementById('loginSubmitBtn');
  const label = document.getElementById('loginSubmitLabel');

  if (securityState.lockoutUntil > Date.now()) {
    return;
  }

  const username = (document.getElementById('loginUsername').value || '').trim().toLowerCase();
  const password = document.getElementById('loginPassword').value || '';

  if (btn) btn.disabled = true;
  if (label) label.textContent = 'Verificando...';
  errEl.classList.add('hidden');

  try {
    const { ok, status, data } = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });

    if (!ok) {
      if (status === 429 && data.lockedUntil) {
        const totalMs = (data.retryAfterSeconds || 120) * 1000;
        startLockoutCountdown(data.lockedUntil, totalMs);
        errEl.textContent = data.error || 'Cuenta bloqueada temporalmente por seguridad.';
        errEl.classList.remove('hidden');
        showToast('Bloqueo temporal activado por intentos fallidos.', 'warning');
        return;
      }
      if (btn) btn.disabled = false;
      if (label) label.textContent = 'Entrar';
      errEl.textContent = data.error || 'Usuario o contraseña incorrectos.';
      errEl.classList.remove('hidden');
      showToast(data.error || 'Credenciales incorrectas.', 'warning');
      return;
    }

    stopLockoutCountdown(true);
    appState.currentUser = data.user;
    appState.csrfToken = data.csrfToken;

    await loadBootstrapData();

    const loginScreen = document.getElementById('loginScreen');
    loginScreen.classList.add('salida-login');
    setTimeout(() => {
      loginScreen.classList.add('hidden');
      loginScreen.classList.remove('salida-login');
      if (btn) btn.disabled = false;
      if (label) label.textContent = 'Entrar';
      enterAppForUser(appState.currentUser);
    }, 220);
  } catch (_) {
    if (btn) btn.disabled = false;
    if (label) label.textContent = 'Entrar';
    document.getElementById('backendOfflineBanner')?.classList.remove('hidden');
    errEl.textContent = 'No se pudo conectar con el servidor. Inicia el backend con "npm start".';
    errEl.classList.remove('hidden');
  }
}

async function loadBootstrapData() {
  const { ok, data } = await apiFetch('/api/bootstrap');
  if (!ok) return false;

  appState.cheesePriceUSD = Number(data.pricing?.cheesePriceUSD) || 5.00;
  appState.monthlyFixedCostUSD = Number(data.pricing?.monthlyFixedCostUSD) || 440;
  appState.geminiModel = data.geminiModel || 'gemini-3.5-flash';
  appState.geminiConfigured = Boolean(data.geminiConfigured);

  cheeseRecords = Array.isArray(data.records) ? data.records : [];
  appState.selectedRecordIndex = Math.max(0, cheeseRecords.length - 1);
  cheeseFormulaReports = Array.isArray(data.formulaReports) ? data.formulaReports : [];

  if (Array.isArray(data.corrections)) correctionRequests = data.corrections;
  if (Array.isArray(data.auditLogs)) auditLogs = data.auditLogs;
  if (Array.isArray(data.users)) userDirectoryList = data.users;
  if (Array.isArray(data.activityLogs)) userActivityFeed = data.activityLogs;
  if (Array.isArray(data.discrepancies)) scannerDiscrepancies = data.discrepancies;
  if (data.integrations) securityState.integrations = data.integrations;

  if (data.notifications) {
    autoWaState.phone = data.notifications.phone || '';
    autoWaState.enabled = data.notifications.enabled !== false;
    autoWaState.eodEnabled = data.notifications.eodEnabled !== false;
    autoWaState.eodTime = data.notifications.eodTime || '20:00';
    autoWaState.emailFallback = data.notifications.emailFallback !== false;
    syncNotificationInputsUI();
  }

  // Sincronizar operadores en desplegable de campo
  const opResp = document.getElementById('opResp');
  if (opResp && userDirectoryList.length) {
    const existingVals = new Set(Array.from(opResp.options).map(o => o.value));
    userDirectoryList.filter(u => u.role === 'operator' && u.status === 'active').forEach(u => {
      if (!existingVals.has(u.name)) {
        const opt = document.createElement('option');
        opt.value = u.name;
        opt.textContent = u.name;
        opResp.appendChild(opt);
      }
    });
  }

  updateGeminiKeyBadges();
  return true;
}

function enterAppForUser(user) {
  if (user.role === 'operator') {
    document.getElementById('adminAppShell').classList.add('hidden');
    document.getElementById('operatorAppShell').classList.remove('hidden');
    document.getElementById('operatorWelcomeName').textContent = user.name;
    document.getElementById('opDate').valueAsDate = new Date();
    const opResp = document.getElementById('opResp');
    if (opResp) {
      if (!Array.from(opResp.options).some(o => o.value === user.name)) {
        const opt = document.createElement('option');
        opt.value = user.name;
        opt.textContent = user.name;
        opResp.appendChild(opt);
      }
      opResp.value = user.name;
    }
    populateCorrectionSelect();
    mountCheeseCalculatorFor('operator');
    mountGeminiScannerFor('operator');
    switchOperatorTab('registro');
    showToast(`Bienvenido, ${user.name}.`, 'success');
  } else {
    document.getElementById('operatorAppShell').classList.add('hidden');
    document.getElementById('adminAppShell').classList.remove('hidden');

    document.getElementById('activeUserInitials').textContent = user.initials || 'US';
    document.getElementById('activeUserName').textContent = user.name;
    document.getElementById('activeUserRole').textContent = user.roleLabel;
    const pmn = document.getElementById('profileMenuName'); if (pmn) pmn.textContent = user.name;
    const pmr = document.getElementById('profileMenuRole'); if (pmr) pmr.textContent = user.roleLabel;
    document.getElementById('mobileUserRoleLabel').textContent = `${user.name} · ${user.roleLabel}`;

    const isDev = user.role === 'programmer';
    document.getElementById('railSistemaBtn').classList.toggle('hidden', !isDev);
    document.getElementById('mobileSistemaBtn').classList.toggle('hidden', !isDev);

    mountCheeseCalculatorFor('admin');
    mountGeminiScannerFor('admin');
    renderAll(false);
    switchAdminView('overview', false);
    showToast(`Sesión iniciada como ${user.name}.`, 'success');
  }
  refreshIcons();
}

function resetToLoginUI() {
  appState.currentUser = null;
  appState.csrfToken = '';
  document.getElementById('adminAppShell').classList.add('hidden');
  document.getElementById('operatorAppShell').classList.add('hidden');
  document.getElementById('operatorSuccessCard').classList.add('hidden');
  document.getElementById('loginUsername').value = '';
  document.getElementById('loginPassword').value = '';
  document.getElementById('loginErrorMsg').classList.add('hidden');
  document.getElementById('loginScreen').classList.remove('hidden');
  window.scrollTo(0, 0);
  syncLockoutStatusFromServer();
}

async function logoutUser() {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch (_) {}
  resetToLoginUI();
  showToast('Sesión cerrada.', 'info');
}

function reportActivityToServer(category, detail) {
  if (!appState.currentUser) return;
  apiFetch('/api/activity', {
    method: 'POST',
    body: JSON.stringify({ category, detail })
  }).catch(() => {});
}

// ============================================================================
// 4. ACTIVIDAD PRINCIPAL
// ============================================================================
function getActiveCheeseSubset() {
  if (appState.period === 'week5') return cheeseRecords.slice(-7);
  if (appState.period === 'week4') return cheeseRecords.filter(r => r.week === 'Sem 4 (13–19 Nov)');
  if (appState.period === 'nov') return cheeseRecords.filter(r => r.month === 'nov');
  if (appState.period === 'oct') return cheeseRecords.filter(r => r.month === 'oct');
  return cheeseRecords;
}

function setPeriodFilter(period) {
  appState.period = period;
  const sel = document.getElementById('periodSelect');
  if (sel) sel.value = period;
  renderOverview();
}

function setBarMetric(metric) {
  appState.barMetric = metric;
  renderWeeklyHatchedBars();
}

const _counterRafs = {};
function animateMetricCounter(elId, targetVal, formatter, duration = 480) {
  const el = document.getElementById(elId);
  if (!el) return;
  const safeTarget = Number.isFinite(Number(targetVal)) ? Number(targetVal) : 0;
  if (_counterRafs[elId]) { cancelAnimationFrame(_counterRafs[elId]); delete _counterRafs[elId]; }
  const startVal = Number(el.dataset.lastVal);
  const from = Number.isFinite(startVal) ? startVal : 0;
  el.dataset.lastVal = String(safeTarget);
  if (Math.abs(safeTarget - from) < 0.001) { el.textContent = formatter(safeTarget); return; }
  const t0 = performance.now();
  function step(now) {
    const p = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = formatter(from + (safeTarget - from) * eased);
    if (p < 1) _counterRafs[elId] = requestAnimationFrame(step);
    else { el.textContent = formatter(safeTarget); delete _counterRafs[elId]; }
  }
  _counterRafs[elId] = requestAnimationFrame(step);
}

function renderOverview() {
  const subset = getActiveCheeseSubset();
  const closed = subset.filter(r => r.queso !== null && Number.isFinite(Number(r.queso)) && Number(r.queso) > 0);
  const totalMilk = subset.reduce((s, r) => s + (Number(r.leche) || 0), 0);
  const closedMilk = closed.reduce((s, r) => s + (Number(r.leche) || 0), 0);
  const totalCheese = closed.reduce((s, r) => s + (Number(r.queso) || 0), 0);
  const commercialCheese = closed.filter(r => !r.isInternalConsumption).reduce((s, r) => s + (Number(r.queso) || 0), 0);
  const avgYield = totalCheese > 0 ? closedMilk / totalCheese : 0;
  const revenue = commercialCheese * (Number(appState.cheesePriceUSD) || 5.0);
  const totalCowDays = subset.reduce((s, r) => s + (Number(r.vacas) || 0), 0);
  const avgCows = subset.length > 0 ? totalCowDays / subset.length : 0;
  const avgMilkPerCow = totalCowDays > 0 ? totalMilk / totalCowDays : 0;

  const goalMilk = (appState.period === 'week5' || appState.period === 'week4') ? 550 : appState.period === 'oct' ? 680 : appState.period === 'nov' ? 1800 : 2500;
  const pct = goalMilk > 0 ? Math.min(100, Math.round((totalMilk / goalMilk) * 100)) : 0;
  const circumference = 2 * Math.PI * 88;
  const offset = circumference - (pct / 100) * circumference;

  const ringArc = document.getElementById('progressRingArc');
  if (ringArc) {
    ringArc.setAttribute('stroke-dasharray', circumference.toFixed(2));
    ringArc.style.strokeDashoffset = offset.toFixed(1);
  }
  const ringDot = document.getElementById('progressRingIndicatorGroup');
  if (ringDot) ringDot.style.transform = `rotate(${((pct / 100) * 360).toFixed(1)}deg)`;

  animateMetricCounter('ringMainNumber', totalMilk, v => `${Math.round(v).toLocaleString('es-VE')} LT`);
  document.getElementById('ringGoalSub').textContent = `/ ${goalMilk.toLocaleString('es-VE')} LT`;
  document.getElementById('ringContextLabel').textContent = `Meta del período: ${goalMilk.toLocaleString('es-VE')} LT`;

  animateMetricCounter('statGoalPct', pct, v => `${Math.round(v)}%`);
  animateMetricCounter('statCheeseTotal', totalCheese, v => `${v.toFixed(2)} Kg`);
  animateMetricCounter('statYieldAvg', avgYield, v => `${v.toFixed(2)} LT/Kg`);
  animateMetricCounter('statRevenueTotal', revenue, v => `$${v.toFixed(2)}`);

  const yields = closed.map(r => ({ ...r, y: r.leche / r.queso })).sort((a, b) => a.y - b.y);
  if (yields.length > 0) {
    const best = yields[0];
    const worst = yields[yields.length - 1];
    document.getElementById('kpiBestWorst').textContent = `${best.y.toFixed(2)} – ${worst.y.toFixed(2)}`;
    document.getElementById('kpiBestWorstSub').textContent = `Mejor: ${best.dia} (${best.fechaOrdeno}) · Peor: ${worst.dia}`;
  }

  document.getElementById('kpiAvgCow').textContent = `${avgMilkPerCow.toFixed(2)} LT/vaca`;
  document.getElementById('kpiAvgCowSub').textContent = `Promedio de ${avgCows.toFixed(1)} vacas en ordeño`;

  const fixedShare = (appState.monthlyFixedCostUSD / 28) * subset.length;
  const netProfit = revenue - fixedShare;
  animateMetricCounter('kpiNetProfit', netProfit, v => `$${v.toFixed(2)}`);
  document.getElementById('kpiNetProfitSub').textContent = `Precio: $${appState.cheesePriceUSD.toFixed(2)}/Kg · Gasto est.: $${fixedShare.toFixed(0)}`;

  const pendingCount = correctionRequests.filter(c => c.status === 'PENDIENTE').length;
  const railBadge = document.getElementById('railPendingBadge');
  if (railBadge) { railBadge.textContent = pendingCount; railBadge.classList.toggle('hidden', pendingCount === 0); }
  const mobileDot = document.getElementById('mobileDockPendingDot');
  if (mobileDot) mobileDot.classList.toggle('hidden', pendingCount === 0);
  const mobileMoreBadge = document.getElementById('mobileMorePendingBadge');
  if (mobileMoreBadge) { mobileMoreBadge.textContent = pendingCount; mobileMoreBadge.classList.toggle('hidden', pendingCount === 0); }

  renderWeeklyHatchedBars();
  renderOverviewTable();
  renderLotDetailPanel();
}

function renderWeeklyHatchedBars() {
  const last7 = cheeseRecords.slice(-7);
  const activeRec = cheeseRecords[appState.selectedRecordIndex];
  const maxVal = appState.barMetric === 'leche'
    ? Math.max(...last7.map(r => r.leche), 85)
    : Math.max(...last7.map(r => r.queso || 0), 11);

  document.getElementById('weeklyHatchedBars').innerHTML = last7.map(r => {
    const val = appState.barMetric === 'leche' ? r.leche : (r.queso || 0);
    const pct = Math.max(12, Math.min(100, (val / maxVal) * 100));
    const rend = r.queso ? r.leche / r.queso : 99;
    const isAlert = !r.queso || rend > 8.3;
    const isSelected = activeRec && activeRec.id === r.id;
    const barColor = isSelected ? 'bg-rosa-300' : isAlert ? 'bg-rosa-400/90' : (appState.darkMode ? 'bg-white/95' : 'bg-[#180810]/85');
    const valText = appState.barMetric === 'leche' ? `${r.leche}L` : (r.queso ? `${r.queso.toFixed(1)}k` : '—');
    const safeId = escapeHtml(r.id);

    return `
      <button type="button" onclick="selectCalendarDay('${safeId}')" class="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer">
        <div class="w-6 sm:w-8 h-28 sm:h-36 rounded-md bg-white/10 relative overflow-hidden flex items-end transition ${isSelected ? 'ring-2 ring-rosa-300' : ''}">
          <div class="act-bar-fill w-full ${barColor} rounded-t-sm" style="height: ${pct.toFixed(0)}%;"></div>
        </div>
        <span class="text-[11px] font-bold ${isSelected ? 'text-rosa-300' : 'texto-suave'}">${escapeHtml(r.dia.slice(0, 3))}</span>
        <span class="text-[10.5px] font-bold ${isSelected ? 'text-rosa-300' : 'texto-principal'} leading-none">${escapeHtml(valText)}</span>
      </button>
    `;
  }).join('');
}

function selectCalendarDay(recordId) {
  inspectRecord(recordId, false);
  const rec = cheeseRecords.find(r => r.id === recordId);
  if (rec) document.getElementById('barSelectedHint').textContent = `${rec.dia} ${rec.fechaOrdeno} · ${rec.leche} LT`;
  renderWeeklyHatchedBars();
}

function renderOverviewTable() {
  const resp = document.getElementById('overviewRespFilter').value;
  const q = appState.searchQuery.toLowerCase();
  const subset = getActiveCheeseSubset();
  const filtered = [...subset].reverse().filter(r => {
    const matchResp = resp === 'ALL' || r.responsable === resp;
    const matchQ = !q || r.dia.toLowerCase().includes(q) || r.responsable.toLowerCase().includes(q) || r.fechaOrdeno.includes(q);
    return matchResp && matchQ;
  });
  const activeRec = cheeseRecords[appState.selectedRecordIndex];

  document.getElementById('overviewCheeseTable').innerHTML = filtered.map(r => {
    const rend = r.queso ? r.leche / r.queso : null;
    const isAlert = !rend || rend > 8.3;
    const isSelected = activeRec && activeRec.id === r.id;
    const safeId = escapeHtml(r.id);

    let respPill = '';
    if (r.responsable === 'Victor Sobrino') respPill = '<span class="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-marca-hielo/90 text-black">Victor Sobrino</span>';
    else if (r.responsable === 'Sr. Jonny') respPill = '<span class="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-marca-acero/90 text-black">Sr. Jonny</span>';
    else if (r.responsable === 'Consumo Finca') respPill = '<span class="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-white/15 texto-principal">Consumo Finca</span>';
    else respPill = `<span class="inline-block px-3 py-1 rounded-full text-[11px] font-semibold bg-marca-naranja text-white">${escapeHtml(r.responsable)}</span>`;

    return `
      <tr onclick="inspectRecord('${safeId}')" class="act-row-line cursor-pointer ${isSelected ? 'bg-rosa-300/12' : ''}">
        <td class="py-3.5 px-3"><p class="font-semibold texto-principal leading-tight">${escapeHtml(r.dia)} · ${escapeHtml(r.fechaOrdeno)}</p><p class="text-[11.5px] texto-suave">${r.vacas} vacas</p></td>
        <td class="py-3.5 px-3 text-center">${respPill}</td>
        <td class="py-3.5 px-3 text-right font-semibold texto-principal">${r.leche} LT</td>
        <td class="py-3.5 px-3 text-right font-bold ${!r.queso ? 'text-marca-naranja' : 'texto-principal'}">${r.queso ? Number(r.queso).toFixed(3) + ' Kg' : 'Pendiente'}</td>
        <td class="py-3.5 px-3 text-center"><span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${isAlert ? 'bg-marca-naranja/15 text-marca-naranja' : 'subtarjeta-vidrio texto-principal'}">${rend ? rend.toFixed(2) + ' LT/Kg' : 'Sin peso'}</span></td>
        <td class="py-3.5 px-3 text-right text-[12px] texto-suave">${escapeHtml(r.timestamp || '07:00 AM')}</td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="6" class="py-8 text-center texto-suave">No se encontraron registros.</td></tr>';

  const mobileWrap = document.getElementById('overviewCheeseCardsMobile');
  if (mobileWrap) {
    mobileWrap.innerHTML = filtered.map(r => {
      const rend = r.queso ? r.leche / r.queso : null;
      const isAlert = !rend || rend > 8.3;
      const isSelected = activeRec && activeRec.id === r.id;
      const respClass = r.responsable === 'Victor Sobrino' ? 'bg-marca-hielo text-black' : r.responsable === 'Sr. Jonny' ? 'bg-marca-acero text-black' : r.responsable === 'Consumo Finca' ? 'bg-white/15 texto-principal' : 'bg-marca-naranja text-white';
      return `
        <button type="button" onclick="inspectRecord('${escapeHtml(r.id)}', true)" class="w-full text-left py-3.5 px-1 space-y-2 transition ${isSelected ? 'bg-rosa-300/10 rounded-xl px-2.5' : ''}">
          <div class="flex items-start justify-between gap-2">
            <div><p class="font-semibold text-[14px] texto-principal leading-tight">${escapeHtml(r.dia)} · ${escapeHtml(r.fechaOrdeno)}</p><p class="text-[11.5px] texto-suave mt-0.5">${r.vacas} vacas · ${escapeHtml(r.timestamp || '07:00 AM')}</p></div>
            <span class="px-2.5 py-1 rounded-full text-[10.5px] font-bold shrink-0 ${respClass}">${escapeHtml(r.responsable)}</span>
          </div>
          <div class="grid grid-cols-3 gap-2 pt-1 text-center">
            <div><p class="text-[10px] texto-suave">Leche</p><p class="text-[13px] font-bold texto-principal">${r.leche} LT</p></div>
            <div><p class="text-[10px] texto-suave">Queso</p><p class="text-[13px] font-bold ${!r.queso ? 'text-marca-naranja' : 'texto-principal'}">${r.queso ? Number(r.queso).toFixed(2) + ' Kg' : 'Pend.'}</p></div>
            <div><p class="text-[10px] texto-suave">Rend.</p><p class="text-[13px] font-bold ${isAlert ? 'text-marca-naranja' : 'texto-principal'}">${rend ? rend.toFixed(2) : '—'}</p></div>
          </div>
        </button>
      `;
    }).join('') || '<p class="py-6 text-center text-[13px] texto-suave">Sin resultados.</p>';
  }
}

function renderLotDetailPanel() {
  const r = cheeseRecords[appState.selectedRecordIndex] || cheeseRecords[cheeseRecords.length - 1];
  if (!r) return;
  const rend = r.queso ? r.leche / r.queso : null;
  const isAlert = !rend || rend > 8.3;
  const valueText = r.isInternalConsumption ? 'Consumo Interno' : r.queso ? `$${(r.queso * appState.cheesePriceUSD).toFixed(2)} USD` : 'Pendiente';

  document.getElementById('detailLotTitle').textContent = `${r.dia} · ${r.fechaOrdeno}`;
  const badge = document.getElementById('detailLotBadge');
  badge.textContent = !r.queso ? 'Sin Cierre' : isAlert ? 'Revisar' : 'Óptimo';
  badge.className = `px-3 py-1 rounded-full text-[11px] font-bold shrink-0 ${isAlert ? 'bg-marca-naranja text-white' : 'bg-marca-hielo text-black'}`;

  document.getElementById('detailMilk').textContent = `${r.leche} LT`;
  document.getElementById('detailCheese').textContent = r.queso ? `${Number(r.queso).toFixed(3)} Kg` : 'Pendiente';

  document.getElementById('detailMetaRows').innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-0.5">
      <div class="flex justify-between py-2 border-b act-stat-divider"><span class="texto-suave">Código</span><span class="font-mono font-bold texto-principal">${escapeHtml(r.id)}</span></div>
      <div class="flex justify-between py-2 border-b act-stat-divider"><span class="texto-suave">Responsable</span><span class="font-bold texto-principal">${escapeHtml(r.responsable)}</span></div>
      <div class="flex justify-between py-2 border-b act-stat-divider"><span class="texto-suave">Salida</span><span class="texto-principal">${escapeHtml(r.fechaSalida)}</span></div>
      <div class="flex justify-between py-2 border-b act-stat-divider"><span class="texto-suave">Rendimiento</span><span class="font-bold ${isAlert ? 'text-rosa-400' : 'texto-principal'}">${rend ? rend.toFixed(2) + ' LT/Kg' : 'Sin calcular'}</span></div>
      <div class="flex justify-between py-2 border-b act-stat-divider sm:col-span-2"><span class="texto-suave">Valor estimado</span><span class="font-black texto-principal">${escapeHtml(valueText)}</span></div>
    </div>
    ${r.scaleWeight ? `<p class="text-[12px] font-semibold text-rosa-300 pt-3">Balanza Maxi House verificada: ${Number(r.scaleWeight).toFixed(3)} Kg.</p>` : ''}
    <p class="text-[12px] texto-suave pt-2.5 leading-relaxed">${escapeHtml(r.note || 'Registro validado sin novedades.')}</p>
  `;
}

// ============================================================================
// 5. RESUMEN MENSUAL, QUESERÍA, REBAÑO, APROBACIONES Y AUDITORÍA (LAZY CHARTS)
// ============================================================================
function getChartColors() {
  return appState.darkMode
    ? { text: 'rgba(235, 240, 248, 0.65)', grid: 'rgba(255,255,255,0.07)', lineAccent: '#FFFFFF' }
    : { text: '#646B78', grid: 'rgba(0,0,0,0.06)', lineAccent: '#000000' };
}

function renderMonthlySummary() {
  const closed = cheeseRecords.filter(r => r.queso !== null);
  const totalMilk = cheeseRecords.reduce((s, r) => s + r.leche, 0);
  const closedMilk = closed.reduce((s, r) => s + r.leche, 0);
  const commercialCheese = closed.filter(r => !r.isInternalConsumption).reduce((s, r) => s + r.queso, 0);
  const internalCheese = closed.filter(r => r.isInternalConsumption).reduce((s, r) => s + r.queso, 0);
  const totalCheese = commercialCheese + internalCheese;
  const avgYield = totalCheese > 0 ? closedMilk / totalCheese : 0;
  const revenue = commercialCheese * appState.cheesePriceUSD;
  const net = revenue - appState.monthlyFixedCostUSD;

  document.getElementById('mTotalMilk').textContent = `${totalMilk.toLocaleString('es-VE')} LT`;
  document.getElementById('mAvgDailyMilk').textContent = `Prom. ${(cheeseRecords.length ? totalMilk / cheeseRecords.length : 0).toFixed(1)} LT/día`;
  document.getElementById('mTotalCheese').textContent = `${commercialCheese.toFixed(2)} Kg`;
  document.getElementById('mInternalCheese').textContent = `+${internalCheese.toFixed(2)} Kg consumo finca`;
  document.getElementById('mAvgYield').textContent = `${avgYield.toFixed(2)} LT/Kg`;
  document.getElementById('mRevenue').textContent = `$${revenue.toFixed(2)}`;
  document.getElementById('mNetAfterFixed').textContent = `Utilidad neta: $${net.toFixed(2)}`;
  document.getElementById('mCoverage').textContent = `${cheeseRecords.length} / 35 días`;

  const weekOrder = ['Sem 1 (23–29 Oct)', 'Sem 2 (30 Oct–05 Nov)', 'Sem 3 (06–12 Nov)', 'Sem 4 (13–19 Nov)', 'Sem 5 (20–26 Nov)'];
  const weekStats = weekOrder.map(w => {
    const list = cheeseRecords.filter(r => r.week === w);
    const wMilk = list.reduce((s, r) => s + r.leche, 0);
    const wClosed = list.filter(r => r.queso !== null);
    const wCheese = wClosed.reduce((s, r) => s + r.queso, 0);
    return { label: w.split(' ')[0] + ' ' + w.split(' ')[1], full: w, days: list.length, milk: wMilk, cheese: wCheese };
  });

  document.getElementById('monthlyWeeksMiniGrid').innerHTML = weekStats.map(w => `
    <div class="subtarjeta-vidrio p-3">
      <p class="text-[11px] texto-suave">${escapeHtml(w.full)}</p>
      <p class="cifra-destacada text-xl sm:text-2xl font-bold texto-principal mt-1">${w.milk} LT</p>
      <p class="text-[11px] texto-suave">${w.cheese.toFixed(1)} Kg · ${w.days}/7 días</p>
    </div>
  `).join('');

  // Renderizar Chart.js solo cuando la pestaña mensual está visible (evita errores de canvas 0x0)
  const ctx = document.getElementById('monthlyWeeklyChart');
  const cc = getChartColors();
  if (appState.activeTab === 'mensual' && ctx && window.Chart) {
    if (monthlyChartInstance) monthlyChartInstance.destroy();
    monthlyChartInstance = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: weekStats.map(w => w.label),
        datasets: [
          { label: 'Leche (LT)', data: weekStats.map(w => w.milk), backgroundColor: '#EEAAC3', borderRadius: 10, yAxisID: 'y' },
          { label: 'Queso (Kg)', data: weekStats.map(w => Number(w.cheese.toFixed(2))), type: 'line', borderColor: '#76172C', backgroundColor: '#76172C', borderWidth: 2.5, tension: 0.35, pointRadius: 4, yAxisID: 'y1' }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { color: cc.text, usePointStyle: true, font: { family: 'Lato', size: 11 } } } },
        scales: {
          x: { ticks: { color: cc.text }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { color: cc.text }, grid: { color: cc.grid } },
          y1: { beginAtZero: true, position: 'right', ticks: { color: cc.text }, grid: { drawOnChartArea: false } }
        }
      }
    });
  }

  const respTotals = {};
  closed.forEach(r => {
    if (!respTotals[r.responsable]) respTotals[r.responsable] = { kg: 0, lotes: 0 };
    respTotals[r.responsable].kg += r.queso;
    respTotals[r.responsable].lotes += 1;
  });
  document.getElementById('monthlyDispatchBreakdown').innerHTML = Object.entries(respTotals).sort((a, b) => b[1].kg - a[1].kg).map(([name, d]) => {
    const share = totalCheese > 0 ? Math.round((d.kg / totalCheese) * 100) : 0;
    const barBg = name === 'Victor Sobrino' ? 'bg-marca-hielo' : name === 'Sr. Jonny' ? 'bg-marca-acero' : 'bg-marca-naranja';
    return `
      <div class="subtarjeta-vidrio py-3 space-y-2">
        <div class="flex items-center justify-between text-[13px]">
          <span class="font-semibold texto-principal">${escapeHtml(name)}</span>
          <span class="font-bold texto-principal">${d.kg.toFixed(2)} Kg <span class="texto-suave font-normal">(${d.lotes})</span></span>
        </div>
        <div class="w-full h-2 rounded-full bg-white/10 overflow-hidden"><div class="${barBg} h-full rounded-full" style="width: ${share}%;"></div></div>
      </div>
    `;
  }).join('');

  const scaleRows = cheeseRecords.filter(r => r.scaleWeight !== null);
  document.getElementById('monthlyScaleAuditList').innerHTML = scaleRows.map(r => {
    const diffGrams = Math.round((r.scaleWeight - r.queso) * 1000);
    const exact = diffGrams === 0;
    return `
      <div class="subtarjeta-vidrio py-2.5 flex items-center justify-between gap-2 text-[12px]">
        <div><p class="font-semibold texto-principal">${escapeHtml(r.dia)} ${escapeHtml(r.fechaOrdeno)}</p><p class="texto-suave">Cuaderno: ${r.queso.toFixed(3)} Kg · Balanza: ${r.scaleWeight.toFixed(3)} Kg</p></div>
        <span class="px-2.5 py-1 rounded-full font-bold text-[11px] shrink-0 ${exact ? 'bg-marca-hielo text-black' : 'bg-marca-naranja text-white'}">${exact ? 'Exacto' : (diffGrams > 0 ? '+' : '') + diffGrams + ' g'}</span>
      </div>
    `;
  }).join('');

  const timelineItems = [
    { tag: 'Récord 27/11', color: 'bg-marca-hielo text-black', title: 'Salto a 100 LT en pesaje individual (+44.9%)', desc: '19 vacas promediaron 5.26 LT/vaca. Ingresó Fondo blanco (#21029) con 10 LT y volvió Domino (#21012) con 8 LT.' },
    { tag: 'Alerta Secado', color: 'bg-marca-naranja text-white', title: 'Último ordeño reportado: #22008 y #28028', desc: 'Bella (#22008, 5 LT) pasa a secado. Verificar urgente si #28028 es error por #18028 Zamura (9 LT), lo que restaría 14 LT/día.' },
    { tag: 'Alerta Rendimiento', color: 'bg-marca-naranja text-white', title: 'Martes 24/11 marcó 8.84 LT/Kg (peor del ciclo)', desc: '68 LT rindieron solo 7.692 Kg. Además verificar el peso 8.763 Kg repetido el viernes 20/11 y domingo 22/11.' },
    { tag: 'Crecimiento Hato', color: 'bg-marca-acero text-black', title: 'Herrado de 10 becerros el 27/11/26', desc: '7 hembras (6005–6011) y 3 machos (6505, 6507, 6508; confirmar correlativo #6506). Consumo finca Sem 5: 10.108 Kg.' }
  ];
  document.getElementById('monthlyTimelineGrid').innerHTML = timelineItems.map(it => `
    <div class="subtarjeta-vidrio p-4 space-y-1.5">
      <span class="inline-block px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${it.color}">${it.tag}</span>
      <p class="font-semibold text-[14px] texto-principal">${it.title}</p>
      <p class="text-[12px] texto-suave leading-relaxed">${it.desc}</p>
    </div>
  `).join('');

  const cowMap = {};
  ['06/11/26', '13/11/26', '20/11/26', '27/11/26'].forEach(date => {
    (cowWeighingsByDate[date] || []).forEach(c => {
      const key = c.nombre.toLowerCase().replace(/\s+/g, '') === 'nuvegris' ? 'Nuve Gris' : c.nombre;
      if (!cowMap[key]) cowMap[key] = { id: c.id, nombre: key, values: {}, notes: [] };
      if (c.id !== 'S/N') cowMap[key].id = c.id;
      cowMap[key].values[date] = c.litros;
      cowMap[key].notes.push(c.status);
    });
  });

  const rows = Object.values(cowMap).sort((a, b) => (b.values['27/11/26'] || 0) - (a.values['27/11/26'] || 0));
  document.getElementById('monthlyCowEvolutionBody').innerHTML = rows.map(c => {
    const v1 = c.values['06/11/26'], v2 = c.values['13/11/26'], v3 = c.values['20/11/26'], v4 = c.values['27/11/26'];
    const isSecado = c.id === '22008', isVerifyZamura = c.id === '18028';
    let trend = '<span class="px-2.5 py-0.5 rounded-full subtarjeta-vidrio texto-principal text-[11px] font-semibold">Estable</span>';
    if (isSecado) trend = '<span class="px-2.5 py-0.5 rounded-full bg-marca-naranja text-white text-[11px] font-bold">Secado</span>';
    else if (v3 !== undefined && v4 !== undefined && v4 > v3) trend = `<span class="px-2.5 py-0.5 rounded-full bg-marca-hielo text-black text-[11px] font-bold">+${v4 - v3} LT</span>`;
    else if (v3 !== undefined && v4 !== undefined && v4 < v3) trend = `<span class="px-2.5 py-0.5 rounded-full bg-marca-acero text-black text-[11px] font-bold">${v4 - v3} LT</span>`;
    else if (v3 === undefined && v4 !== undefined) trend = '<span class="px-2.5 py-0.5 rounded-full btn-primario text-[11px] font-bold">Ingreso</span>';
    const diag = isVerifyZamura ? 'Subió a 9 LT. Revisar si aviso #28028 se refiere a ella.' : (c.notes[c.notes.length - 1] || 'Estable');

    return `
      <tr class="fila-tabla">
        <td class="py-3 px-3 font-mono text-[12px] font-semibold ${c.id === 'S/N' ? 'text-marca-naranja' : 'texto-suave'}">${escapeHtml(c.id)}</td>
        <td class="py-3 px-3 font-semibold texto-principal">${escapeHtml(c.nombre)}</td>
        <td class="py-3 px-3 text-center texto-suave">${v1 !== undefined ? v1 + ' LT' : '—'}</td>
        <td class="py-3 px-3 text-center texto-suave">${v2 !== undefined ? v2 + ' LT' : '—'}</td>
        <td class="py-3 px-3 text-center texto-principal">${v3 !== undefined ? v3 + ' LT' : '—'}</td>
        <td class="py-3 px-3 text-center font-bold ${v4 >= 8 ? 'text-marca-acero' : 'texto-principal'}">${v4 !== undefined ? v4 + ' LT' : '—'}</td>
        <td class="py-3 px-3 text-center">${trend}</td>
        <td class="py-3 px-3 text-[12px] texto-suave">${escapeHtml(diag)}</td>
      </tr>
    `;
  }).join('');

  document.getElementById('monthlyCowCardsMobile').innerHTML = rows.map(c => {
    const v1 = c.values['06/11/26'], v2 = c.values['13/11/26'], v3 = c.values['20/11/26'], v4 = c.values['27/11/26'];
    const isAlert = c.id === '22008' || c.id === '18028';
    const diag = c.id === '18028' ? 'Subió a 9 LT · Verificar aviso #28028.' : (c.notes[c.notes.length - 1] || 'Estable');
    return `
      <div class="subtarjeta-vidrio py-3.5 space-y-2 border-b act-stat-divider">
        <div class="flex items-center justify-between gap-2">
          <div><p class="font-semibold text-[14px] texto-principal">${escapeHtml(c.nombre)}</p><p class="font-mono text-[11px] ${c.id === 'S/N' ? 'text-marca-naranja font-bold' : 'texto-suave'}">Arete ${escapeHtml(c.id)}</p></div>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${isAlert ? 'bg-marca-naranja text-white' : 'btn-suave'}">${v4 !== undefined ? v4 + ' LT' : 'Baja'}</span>
        </div>
        <div class="grid grid-cols-4 gap-1.5 text-center text-[11.5px]">
          <div><span class="block text-[10px] texto-suave">06/11</span><strong class="texto-principal">${v1 !== undefined ? v1 + 'L' : '—'}</strong></div>
          <div><span class="block text-[10px] texto-suave">13/11</span><strong class="texto-principal">${v2 !== undefined ? v2 + 'L' : '—'}</strong></div>
          <div><span class="block text-[10px] texto-suave">20/11</span><strong class="texto-principal">${v3 !== undefined ? v3 + 'L' : '—'}</strong></div>
          <div><span class="block text-[10px] texto-suave">27/11</span><strong class="text-marca-acero">${v4 !== undefined ? v4 + 'L' : '—'}</strong></div>
        </div>
        <p class="text-[11.5px] texto-suave">${escapeHtml(diag)}</p>
      </div>
    `;
  }).join('');
}

function renderFullQueseriaView() {
  const labels = cheeseRecords.map(r => r.fechaOrdeno.slice(0, 5));
  const milkData = cheeseRecords.map(r => r.leche);
  const cheeseData = cheeseRecords.map(r => r.queso);
  const yieldData = cheeseRecords.map(r => r.queso ? Number((r.leche / r.queso).toFixed(2)) : null);
  const cc = getChartColors();

  if (appState.activeTab === 'queseria' && window.Chart) {
    const c1 = document.getElementById('queseriaMainChart');
    if (c1) {
      if (queseriaMainChartInstance) queseriaMainChartInstance.destroy();
      queseriaMainChartInstance = new Chart(c1, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            { label: 'Leche (LT)', data: milkData, backgroundColor: '#EEAAC3', borderRadius: 8, yAxisID: 'y' },
            { label: 'Queso (Kg)', data: cheeseData, type: 'line', borderColor: cc.lineAccent, backgroundColor: cc.lineAccent, borderWidth: 2, tension: 0.3, pointRadius: 3, yAxisID: 'y1' }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: cc.text } } },
          scales: {
            x: { ticks: { color: cc.text }, grid: { display: false } },
            y: { beginAtZero: true, ticks: { color: cc.text }, grid: { color: cc.grid } },
            y1: { beginAtZero: true, position: 'right', ticks: { color: cc.text }, grid: { drawOnChartArea: false } }
          }
        }
      });
    }

    const c2 = document.getElementById('queseriaYieldChart');
    if (c2) {
      if (queseriaYieldChartInstance) queseriaYieldChartInstance.destroy();
      queseriaYieldChartInstance = new Chart(c2, {
        type: 'line',
        data: {
          labels,
          datasets: [
            { label: 'Rendimiento (LT/Kg)', data: yieldData, borderColor: '#D86487', backgroundColor: 'rgba(216,100,135,0.18)', fill: true, tension: 0.3, pointRadius: 3 },
            { label: 'Umbral Alerta (8.30)', data: labels.map(() => 8.3), borderColor: cc.lineAccent, borderDash: [5, 5], borderWidth: 1.4, pointRadius: 0 }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: cc.text } } },
          scales: {
            x: { ticks: { color: cc.text }, grid: { display: false } },
            y: { min: 6.8, max: 9.2, ticks: { color: cc.text }, grid: { color: cc.grid } }
          }
        }
      });
    }
  }

  document.getElementById('fullCheeseTableBody').innerHTML = [...cheeseRecords].reverse().map(r => {
    const rend = r.queso ? r.leche / r.queso : null;
    const val = r.isInternalConsumption ? 'Consumo' : r.queso ? `$${(r.queso * appState.cheesePriceUSD).toFixed(2)}` : 'Pendiente';
    return `
      <tr class="fila-tabla">
        <td class="py-3 px-3 font-semibold texto-principal">${escapeHtml(r.dia)}</td>
        <td class="py-3 px-3 texto-suave">${escapeHtml(r.fechaOrdeno)}</td>
        <td class="py-3 px-3 text-center texto-principal">${r.vacas}</td>
        <td class="py-3 px-3 text-right font-semibold texto-principal">${r.leche} LT</td>
        <td class="py-3 px-3 text-right font-bold ${!r.queso ? 'text-marca-naranja' : 'texto-principal'}">${r.queso ? Number(r.queso).toFixed(3) + ' Kg' : 'Sin peso'}</td>
        <td class="py-3 px-3 text-center font-bold ${(!rend || rend > 8.3) ? 'text-marca-naranja' : 'texto-principal'}">${rend ? rend.toFixed(2) + ' LT/Kg' : '—'}</td>
        <td class="py-3 px-3 texto-principal">${escapeHtml(r.responsable)}</td>
        <td class="py-3 px-3 text-right font-bold texto-principal">${escapeHtml(val)}</td>
      </tr>
    `;
  }).join('');

  document.getElementById('fullCheeseCardsMobile').innerHTML = [...cheeseRecords].reverse().map(r => {
    const rend = r.queso ? r.leche / r.queso : null;
    const val = r.isInternalConsumption ? 'Consumo' : r.queso ? `$${(r.queso * appState.cheesePriceUSD).toFixed(2)}` : 'Pendiente';
    return `
      <div class="py-3.5 border-b act-stat-divider space-y-1.5">
        <div class="flex items-center justify-between"><p class="font-semibold text-[14px] texto-principal">${escapeHtml(r.dia)} · ${escapeHtml(r.fechaOrdeno)}</p><span class="font-bold text-[14px] texto-principal">${escapeHtml(val)}</span></div>
        <div class="flex flex-wrap items-center justify-between text-[12px] texto-suave">
          <span>${r.vacas} vacas · <strong class="texto-principal">${r.leche} LT</strong> → <strong class="texto-principal">${r.queso ? Number(r.queso).toFixed(3) + ' Kg' : 'Sin peso'}</strong></span>
          <span class="font-bold ${(!rend || rend > 8.3) ? 'text-marca-naranja' : 'texto-principal'}">${rend ? rend.toFixed(2) + ' LT/Kg' : '—'}</span>
        </div>
        <p class="text-[11.5px] texto-suave">Responsable: <strong class="texto-principal">${escapeHtml(r.responsable)}</strong></p>
      </div>
    `;
  }).join('');
}

function switchWeighingDate() {
  appState.activeWeighingDate = document.getElementById('weighingDateSelect').value;
  renderHerdTable();
}

function renderHerdTable() {
  const cows = cowWeighingsByDate[appState.activeWeighingDate] || [];
  const tier = document.getElementById('herdTierFilter').value;
  const q = appState.searchQuery.toLowerCase();
  const filtered = cows.filter(c => {
    const matchTier = tier === 'ALL' || (tier === 'HIGH' && c.litros >= 5) || (tier === 'MID' && c.litros >= 3 && c.litros <= 4) || (tier === 'LOW' && c.litros <= 2);
    const matchQ = !q || c.nombre.toLowerCase().includes(q) || c.id.toLowerCase().includes(q);
    return matchTier && matchQ;
  });

  const totalMilk = cows.reduce((s, c) => s + c.litros, 0);
  const avgCow = cows.length ? totalMilk / cows.length : 0;
  const highCount = cows.filter(c => c.litros >= 5).length;
  const lowCount = cows.filter(c => c.litros <= 2).length;

  document.getElementById('herdStatsBar').innerHTML = `
    <div class="subtarjeta-vidrio p-3.5"><p class="text-[11px] texto-suave">Vacas Pesadas</p><p class="cifra-destacada text-2xl sm:text-3xl font-bold texto-principal mt-0.5">${cows.length}</p></div>
    <div class="subtarjeta-vidrio p-3.5"><p class="text-[11px] texto-suave">Leche del Pesaje</p><p class="cifra-destacada text-2xl sm:text-3xl font-bold texto-principal mt-0.5">${totalMilk} LT</p></div>
    <div class="subtarjeta-vidrio p-3.5"><p class="text-[11px] texto-suave">Promedio</p><p class="cifra-destacada text-2xl sm:text-3xl font-bold texto-principal mt-0.5">${avgCow.toFixed(2)} LT</p></div>
    <div class="subtarjeta-vidrio p-3.5"><p class="text-[11px] texto-suave">Alta / Revisar</p><p class="cifra-destacada text-2xl sm:text-3xl font-bold texto-principal mt-0.5">${highCount} / <span class="text-marca-naranja">${lowCount}</span></p></div>
  `;

  const hCtx = document.getElementById('herdWeighingChart');
  const cc = getChartColors();
  if (appState.activeTab === 'rebano' && hCtx && window.Chart) {
    const dates = ['06/11/26', '13/11/26', '20/11/26', '27/11/26'];
    const totals = dates.map(d => (cowWeighingsByDate[d] || []).reduce((s, c) => s + c.litros, 0));
    const avgs = dates.map(d => {
      const arr = cowWeighingsByDate[d] || [];
      return arr.length ? Number((arr.reduce((s, c) => s + c.litros, 0) / arr.length).toFixed(2)) : 0;
    });
    if (herdWeighingChartInstance) herdWeighingChartInstance.destroy();
    herdWeighingChartInstance = new Chart(hCtx, {
      type: 'bar',
      data: {
        labels: dates.map(d => d.slice(0, 5)),
        datasets: [
          { label: 'Total Leche (LT)', data: totals, backgroundColor: dates.map(d => d === appState.activeWeighingDate ? '#76172C' : '#EEAAC3'), borderRadius: 10, yAxisID: 'y' },
          { label: 'Prom. LT/vaca', data: avgs, type: 'line', borderColor: cc.lineAccent, backgroundColor: cc.lineAccent, borderWidth: 2.2, tension: 0.3, pointRadius: 4, yAxisID: 'y1' }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { color: cc.text, usePointStyle: true, font: { family: 'Lato', size: 11 } } } },
        scales: {
          x: { ticks: { color: cc.text }, grid: { display: false } },
          y: { beginAtZero: true, max: 115, ticks: { color: cc.text }, grid: { color: cc.grid } },
          y1: { beginAtZero: true, max: 7, position: 'right', ticks: { color: cc.text }, grid: { drawOnChartArea: false } }
        }
      }
    });
  }

  document.getElementById('herdTableBody').innerHTML = [...filtered].sort((a, b) => b.litros - a.litros).map(c => {
    const badge = c.litros >= 5 ? '<span class="px-3 py-1 rounded-full text-[11px] font-bold btn-primario">Alta</span>' : c.litros >= 3 ? '<span class="px-3 py-1 rounded-full text-[11px] font-bold bg-marca-hielo text-black">Media</span>' : '<span class="px-3 py-1 rounded-full text-[11px] font-bold bg-marca-naranja text-white">Baja</span>';
    return `
      <tr class="fila-tabla">
        <td class="py-3 px-3 font-mono text-[12px] font-semibold ${c.id === 'S/N' ? 'text-marca-naranja' : 'texto-suave'}">${escapeHtml(c.id)}</td>
        <td class="py-3 px-3 font-semibold texto-principal">${escapeHtml(c.nombre)}</td>
        <td class="py-3 px-3 text-right cifra-destacada text-xl font-bold texto-principal">${c.litros} LT</td>
        <td class="py-3 px-3">${badge}</td>
        <td class="py-3 px-3 text-center texto-suave">${c.weight || 420} Kg</td>
        <td class="py-3 px-3 text-[12.5px] texto-suave">${escapeHtml(c.status || 'Ordeño Normal')}</td>
      </tr>
    `;
  }).join('');

  document.getElementById('herdCardsMobile').innerHTML = [...filtered].sort((a, b) => b.litros - a.litros).map(c => {
    const badge = c.litros >= 5 ? '<span class="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold btn-primario">Alta</span>' : c.litros >= 3 ? '<span class="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-marca-hielo text-black">Media</span>' : '<span class="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-marca-naranja text-white">Baja</span>';
    return `
      <div class="py-3.5 border-b act-stat-divider flex items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2"><p class="font-semibold text-[14.5px] texto-principal">${escapeHtml(c.nombre)}</p>${badge}</div>
          <p class="text-[11.5px] font-mono ${c.id === 'S/N' ? 'text-marca-naranja font-bold' : 'texto-suave'} mt-0.5">Arete ${escapeHtml(c.id)} · ${c.weight || 420} Kg</p>
          <p class="text-[11.5px] texto-suave mt-1">${escapeHtml(c.status || 'Ordeño Normal')}</p>
        </div>
        <p class="cifra-destacada text-2xl sm:text-3xl font-bold texto-principal shrink-0">${c.litros} LT</p>
      </div>
    `;
  }).join('');
}

function renderCorrectionsView() {
  document.getElementById('correctionsListContainer').innerHTML = correctionRequests.map(req => {
    const isPending = req.status === 'PENDIENTE';
    const pill = isPending ? 'bg-marca-naranja text-white' : req.status === 'APROBADA' ? 'bg-marca-hielo text-black' : 'bg-white/15 texto-principal';
    const safeReqId = escapeHtml(req.id);
    return `
      <div class="subtarjeta-vidrio py-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div><p class="font-semibold text-[15px] texto-principal">${escapeHtml(req.recordLabel)}</p><p class="text-[11.5px] texto-suave">Solicitado por ${escapeHtml(req.requestedBy)} · ${escapeHtml(req.timestamp)}</p></div>
          <span class="px-3 py-1 rounded-full text-[11px] font-bold ${pill}">${escapeHtml(req.status)}</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
          <div class="panel-vidrio rounded-2xl p-3"><p class="text-[11px] texto-suave">Original (${escapeHtml(req.fieldLabel)})</p><p class="font-bold texto-principal mt-0.5">${escapeHtml(req.oldValue)}</p></div>
          <div class="bg-marca-hielo/15 rounded-2xl p-3"><p class="text-[11px] texto-suave">Propuesto</p><p class="font-bold texto-principal mt-0.5">${escapeHtml(req.newValue)}</p></div>
        </div>
        <p class="text-[12.5px] texto-suave"><strong class="texto-principal">Motivo:</strong> ${escapeHtml(req.reason)}</p>
        ${isPending ? `
          <div class="flex flex-wrap gap-2 pt-1">
            <button onclick="processCorrection('${safeReqId}', true)" class="btn-primario px-4 py-2 rounded-full text-[12px] font-bold cursor-pointer">Aprobar</button>
            <button onclick="processCorrection('${safeReqId}', false)" class="btn-suave px-4 py-2 rounded-full text-[12px] font-semibold cursor-pointer">Rechazar</button>
          </div>
        ` : ''}
      </div>
    `;
  }).join('') || '<p class="texto-suave text-[13px]">Sin solicitudes registradas.</p>';
}

async function processCorrection(reqId, approve) {
  const { ok, data } = await apiFetch(`/api/corrections/${encodeURIComponent(reqId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ approve })
  });
  if (!ok) {
    showToast(data.error || 'No se pudo procesar la solicitud.', 'warning');
    return;
  }
  await loadBootstrapData();
  renderAll();
  showToast(approve ? 'Ajuste aprobado y guardado en servidor.' : 'Solicitud rechazada.', approve ? 'success' : 'info');
}

function renderAuditLog() {
  const container = document.getElementById('auditLogContainer');
  if (!container) return;
  container.innerHTML = auditLogs.map(log => `
    <div class="subtarjeta-vidrio py-3.5 flex flex-wrap items-start justify-between gap-2">
      <div class="space-y-0.5">
        <p class="text-[13px] font-medium texto-principal">${escapeHtml(log.action)}</p>
        <p class="text-[11.5px] texto-suave"><strong class="texto-principal">${escapeHtml(log.actor)}</strong> · ${escapeHtml(log.role)}</p>
      </div>
      <span class="btn-suave px-3 py-1 rounded-full text-[11px] font-mono texto-suave">${escapeHtml(log.time)}</span>
    </div>
  `).join('') || '<p class="texto-suave text-[12.5px]">Sin eventos registrados aún.</p>';
}

// ============================================================================
// 6. GESTIÓN DE USUARIOS, SEGURIDAD E INTEGRACIONES (SOLO acke.dev)
// ============================================================================
function evaluatePasswordPolicy(pwd) {
  const checks = {
    len: pwd.length >= 8,
    letter: /[A-Za-z]/.test(pwd),
    digit: /[0-9]/.test(pwd),
    strong: pwd.length >= 10 && /[A-Z]/.test(pwd) && /[^A-Za-z0-9]/.test(pwd)
  };
  return { valid: checks.len && checks.letter && checks.digit, checks };
}

function updateNewPasswordStrength() {
  const el = document.getElementById('newUserPassword');
  const label = document.getElementById('newUserPwdStrength');
  if (!el || !label) return;
  const pwd = el.value;
  if (!pwd) {
    label.textContent = 'Mínimo 8 caracteres con al menos una letra y un número.';
    label.className = 'texto-suave';
    return;
  }
  const res = evaluatePasswordPolicy(pwd);
  if (res.valid) {
    label.textContent = res.checks.strong ? 'Contraseña muy fuerte y válida.' : 'Contraseña válida (añade un símbolo para mayor fuerza).';
    label.className = 'text-rosa-300 font-bold';
  } else {
    const missing = [];
    if (!res.checks.len) missing.push('mín. 8 caracteres');
    if (!res.checks.letter) missing.push('una letra');
    if (!res.checks.digit) missing.push('un número');
    label.textContent = `Falta: ${missing.join(', ')}.`;
    label.className = 'text-rosa-400 font-semibold';
  }
}

function generateStrongUserPassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ', lower = 'abcdefghijkmnopqrstuvwxyz', digits = '23456789', syms = '!@#$%*&_-';
  const all = upper + lower + digits + syms;
  const buf = new Uint32Array(14);
  crypto.getRandomValues(buf);
  const chars = [upper[buf[0] % upper.length], lower[buf[1] % lower.length], digits[buf[2] % digits.length], syms[buf[3] % syms.length]];
  for (let i = 4; i < 14; i++) chars.push(all[buf[i] % all.length]);
  for (let i = chars.length - 1; i > 0; i--) { const j = buf[i] % (i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  const generated = chars.join('');
  document.getElementById('newUserPassword').value = generated;
  document.getElementById('newUserPasswordConfirm').value = generated;
  updateNewPasswordStrength();
  if (navigator.clipboard) navigator.clipboard.writeText(generated).catch(() => {});
  showToast('Clave segura generada y copiada.', 'success');
}

async function handleCreateSecureUser(e) {
  e.preventDefault();
  const fb = document.getElementById('devCreateUserFeedback');
  const showFb = (msg, isErr) => {
    if (!fb) return;
    fb.textContent = msg;
    fb.className = isErr ? 'text-[12px] font-bold text-rosa-400 px-1' : 'text-[12px] font-bold text-rosa-300 px-1';
    fb.classList.remove('hidden');
  };

  const fullName = (document.getElementById('newUserFullName').value || '').trim();
  const username = (document.getElementById('newUserUsername').value || '').trim().toLowerCase().replace(/\s+/g, '.');
  const role = document.getElementById('newUserRole').value;
  const status = document.getElementById('newUserStatus').value;
  const password = (document.getElementById('newUserPassword').value || '').trim();
  const pwdConfirm = (document.getElementById('newUserPasswordConfirm').value || '').trim();

  if (password !== pwdConfirm) { showFb('Las contraseñas no coinciden.', true); return; }

  const { ok, data } = await apiFetch('/api/dev/users', {
    method: 'POST',
    body: JSON.stringify({ fullName, username, role, status, password })
  });
  if (!ok) {
    showFb(data.error || 'No se pudo crear el usuario.', true);
    return;
  }

  document.getElementById('devCreateUserForm').reset();
  updateNewPasswordStrength();
  await loadBootstrapData();
  renderUsersDirectory();
  renderUserActivityMonitor();
  renderAuditLog();
  showFb(`Usuario "@${username}" creado en el servidor SQLite. Ya funciona en cualquier navegador o celular.`, false);
  showToast(`Usuario @${username} creado en servidor.`, 'success');
}

function openResetUserPwdModal(userId, username, fullName) {
  document.getElementById('resetPwdUserId').value = userId;
  document.getElementById('resetPwdUsername').value = username;
  document.getElementById('resetPwdTargetLabel').textContent = `Usuario: ${fullName} (@${username})`;
  document.getElementById('resetPwdNew').value = '';
  document.getElementById('resetPwdConfirm').value = '';
  document.getElementById('resetPwdError').classList.add('hidden');
  openModal('resetUserPwdModal');
}

async function submitResetUserPassword(e) {
  e.preventDefault();
  const id = document.getElementById('resetPwdUserId').value;
  const username = document.getElementById('resetPwdUsername').value;
  const password = (document.getElementById('resetPwdNew').value || '').trim();
  const conf = (document.getElementById('resetPwdConfirm').value || '').trim();
  const errEl = document.getElementById('resetPwdError');
  if (password !== conf) {
    errEl.textContent = 'Las contraseñas no coinciden.';
    errEl.classList.remove('hidden');
    return;
  }
  const { ok, data } = await apiFetch(`/api/dev/users/${encodeURIComponent(id)}/password`, {
    method: 'PATCH',
    body: JSON.stringify({ password })
  });
  if (!ok) {
    errEl.textContent = data.error || 'No se pudo actualizar la contraseña.';
    errEl.classList.remove('hidden');
    return;
  }
  closeModal('resetUserPwdModal');
  await loadBootstrapData();
  renderUserActivityMonitor();
  showToast(`Contraseña de @${username} actualizada (sesiones previas revocadas).`, 'success');
}

async function setUserAccountStatus(userId, username, newStatus) {
  const { ok, data } = await apiFetch(`/api/dev/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: newStatus })
  });
  if (!ok) {
    showToast(data.error || 'No se pudo cambiar el estado.', 'warning');
    return;
  }
  await loadBootstrapData();
  renderUsersDirectory();
  renderUserActivityMonitor();
  showToast(`Usuario @${username} actualizado a ${newStatus}.`, 'success');
}

function renderUsersDirectory() {
  const container = document.getElementById('devUsersDirectoryList');
  const badge = document.getElementById('devUsersCountBadge');
  const filterSel = document.getElementById('activityUserFilter');
  if (badge) badge.textContent = `${userDirectoryList.length} usuarios`;
  if (filterSel) {
    const prev = filterSel.value || 'ALL';
    filterSel.innerHTML = '<option value="ALL">Todos los usuarios</option>' +
      userDirectoryList.map(u => `<option value="${escapeHtml(u.username)}">${escapeHtml(u.name)} (${escapeHtml(u.username)})</option>`).join('');
    filterSel.value = prev;
  }
  if (!container) return;
  container.innerHTML = userDirectoryList.map(u => {
    const statusPill = u.status === 'active'
      ? '<span class="px-2.5 py-0.5 rounded-full bg-rosa-300 text-[#16050D] text-[10.5px] font-black">Validado</span>'
      : u.status === 'pending'
      ? '<span class="px-2.5 py-0.5 rounded-full bg-white text-[#16050D] text-[10.5px] font-black">Pendiente</span>'
      : '<span class="px-2.5 py-0.5 rounded-full bg-white/15 texto-suave text-[10.5px] font-bold">Suspendido</span>';

    const safeU = escapeHtml(u.username);
    const safeN = escapeHtml(u.name);
    const actionBtn = u.username === 'acke.dev'
      ? '<span class="text-[11px] texto-suave font-semibold">Principal</span>'
      : u.status === 'active'
      ? `<button type="button" onclick="setUserAccountStatus(${Number(u.id)}, '${safeU}', 'suspended')" class="btn-suave px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer">Suspender</button>`
      : `<button type="button" onclick="setUserAccountStatus(${Number(u.id)}, '${safeU}', 'active')" class="btn-primario px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer">Validar / Activar</button>`;

    return `
      <div class="panel-vidrio rounded-2xl py-3 flex flex-wrap items-center justify-between gap-3">
        <div class="space-y-0.5">
          <div class="flex flex-wrap items-center gap-2"><span class="font-bold texto-principal">${safeN}</span><span class="font-mono text-[11px] texto-suave">@${safeU}</span>${statusPill}</div>
          <p class="text-[11.5px] texto-suave">${escapeHtml(u.roleLabel)} · Último acceso: <strong class="texto-principal">${escapeHtml(u.lastLogin)}</strong></p>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" onclick="openResetUserPwdModal(${Number(u.id)}, '${safeU}', '${safeN}')" class="btn-suave px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer">Clave</button>
          ${actionBtn}
        </div>
      </div>
    `;
  }).join('');
}

function renderUserActivityMonitor() {
  const container = document.getElementById('userActivityMonitorList');
  if (!container) return;
  const userFilter = (document.getElementById('activityUserFilter')?.value) || 'ALL';
  const catFilter = (document.getElementById('activityCategoryFilter')?.value) || 'ALL';
  const filtered = userActivityFeed.filter(ev => (userFilter === 'ALL' || ev.username === userFilter) && (catFilter === 'ALL' || ev.category === catFilter));

  container.innerHTML = filtered.map(ev => {
    const catBadge = ev.category === 'SEGURIDAD' ? 'bg-rosa-700/80 text-white' : ev.category === 'OPERACION' ? 'bg-rosa-300 text-[#16050D]' : ev.category === 'SESION' ? 'bg-white text-[#16050D]' : 'bg-white/15 texto-principal';
    return `
      <div class="panel-vidrio rounded-2xl py-2.5 flex flex-wrap items-start justify-between gap-2 text-[12px]">
        <div class="space-y-0.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${catBadge}">${escapeHtml(ev.category)}</span>
            <strong class="texto-principal">${escapeHtml(ev.name)}</strong>
            <span class="text-[11px] texto-suave">(${escapeHtml(ev.role)})</span>
          </div>
          <p class="texto-principal leading-snug">${escapeHtml(ev.detail)}</p>
        </div>
        <span class="font-mono text-[11px] texto-suave shrink-0">${escapeHtml(ev.time)}</span>
      </div>
    `;
  }).join('') || '<p class="text-[12px] texto-suave py-4 text-center">Sin actividad para este filtro.</p>';
}

function renderSecurityPanel() {
  const grid = document.getElementById('securityStatusGrid');
  const linksEl = document.getElementById('expiringLinksList');
  const integ = securityState.integrations;

  if (grid) {
    grid.innerHTML = `
      <div class="panel-vidrio rounded-2xl p-3"><p class="text-[10.5px] texto-suave">Autenticación</p><p class="font-bold texto-principal mt-0.5">SQLite + Scrypt + HttpOnly</p></div>
      <div class="panel-vidrio rounded-2xl p-3"><p class="text-[10.5px] texto-suave">Token CSRF Sesión</p><p class="font-mono font-bold texto-principal mt-0.5">${appState.csrfToken ? escapeHtml(appState.csrfToken.slice(0, 10)) + '…' : 'Inactivo'}</p></div>
      <div class="panel-vidrio rounded-2xl p-3"><p class="text-[10.5px] texto-suave">IA en Servidor</p><p class="font-bold texto-principal mt-0.5">${escapeHtml(appState.geminiModel)}</p></div>
      <div class="panel-vidrio rounded-2xl p-3"><p class="text-[10.5px] texto-suave">Respaldo Gmail</p><p class="font-bold text-rosa-300 mt-0.5 truncate">${escapeHtml(integ?.gmail?.to || 'ackecarreno@gmail.com')}</p></div>
    `;
  }

  if (integ) {
    const waBadge = document.getElementById('waApiStatusBadge');
    const waDet = document.getElementById('waIntegrationDetail');
    if (waBadge) {
      waBadge.textContent = integ.whatsapp.configured ? 'Conectado' : 'Sin token .env';
      waBadge.className = integ.whatsapp.configured ? 'px-2.5 py-0.5 rounded-full bg-rosa-300 text-[#16050D] text-[10px] font-black' : 'px-2.5 py-0.5 rounded-full bg-white/15 texto-suave text-[10px] font-bold';
    }
    if (waDet) waDet.textContent = integ.whatsapp.configured ? `Destino activo: +${integ.whatsapp.targetPhone}` : 'Sin WHATSAPP_CLOUD_API_TOKEN en .env. Se enviará respaldo a Gmail.';

    const gmBadge = document.getElementById('gmailStatusBadge');
    const gmDet = document.getElementById('gmailIntegrationDetail');
    if (gmBadge) {
      gmBadge.textContent = integ.gmail.configured ? 'SMTP Listo' : 'Falta App Password';
      gmBadge.className = integ.gmail.configured ? 'px-2.5 py-0.5 rounded-full bg-rosa-300 text-[#16050D] text-[10px] font-black' : 'px-2.5 py-0.5 rounded-full bg-rosa-700 text-white text-[10px] font-bold';
    }
    if (gmDet) gmDet.textContent = integ.gmail.configured ? `Envía alertas a ${integ.gmail.to} vía ${integ.gmail.smtpUser}.` : `Configura SMTP_USER y SMTP_APP_PASSWORD en .env para activar alertas a ${integ.gmail.to}.`;
  }

  if (linksEl) {
    if (!securityState.expiringLinks.length) {
      linksEl.innerHTML = '<p class="texto-suave text-[11.5px]">Sin enlaces temporales generados en esta sesión.</p>';
    } else {
      linksEl.innerHTML = securityState.expiringLinks.map(l => {
        const expired = Date.now() > l.expiresAt;
        return `<div class="panel-vidrio rounded-xl px-3 py-2 flex items-center justify-between gap-2">
          <span class="texto-principal font-semibold truncate">${escapeHtml(l.resource)} <span class="font-mono texto-suave text-[11px]">(${escapeHtml(l.token)})</span></span>
          <span class="px-2 py-0.5 rounded-full text-[10.5px] font-bold ${expired ? 'bg-white/15 texto-suave' : 'bg-rosa-300 text-[#16050D]'}">${expired ? 'Caducado' : 'Vigente hasta ' + escapeHtml(l.expStr)}</span>
        </div>`;
      }).join('');
    }
  }
}

async function createExpiringLink(resourceName) {
  const { ok, data } = await apiFetch('/api/admin/links/sign', {
    method: 'POST',
    body: JSON.stringify({ resource: resourceName })
  });
  if (!ok) { showToast(data.error || 'No se pudo generar el enlace.', 'warning'); return; }
  const expStr = new Date(data.expiresAt).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });
  securityState.expiringLinks.unshift({ resource: resourceName, token: data.tokenPreview, expiresAt: data.expiresAt, expStr });
  renderSecurityPanel();
  showToast(`Enlace firmado generado (caduca a las ${expStr}).`, 'success');
}

async function testGmailIntegration() {
  showToast('Enviando correo de prueba a Gmail...', 'info');
  const { ok, data } = await apiFetch('/api/dev/test-email', { method: 'POST' });
  if (!ok) {
    showToast(`Gmail falló: ${data.error || 'Revisa SMTP_APP_PASSWORD en .env'}`, 'warning');
    return;
  }
  showToast(`Correo de prueba enviado a ${data.to}.`, 'success');
}

async function testWhatsappIntegration() {
  const phone = (document.getElementById('waPhoneNumber')?.value || '').replace(/\D/g, '');
  showToast('Probando WhatsApp Cloud API...', 'info');
  const { ok, data } = await apiFetch('/api/dev/test-whatsapp', {
    method: 'POST',
    body: JSON.stringify({ phone })
  });
  if (!ok) {
    showToast(`WhatsApp API: ${data.error || 'No configurado en .env (Gmail cubre el respaldo).'}`, 'warning');
    return;
  }
  showToast(`Mensaje WhatsApp enviado a +${data.to}.`, 'success');
}

// ============================================================================
// 7. NAVEGACIÓN, OPERADOR Y MODALES FINANCIEROS / WHATSAPP / GMAIL
// ============================================================================
function toggleDockCollapsed() {
  const nav = document.getElementById('desktopRailNav');
  const icon = document.getElementById('dockCollapseIcon');
  const tip = document.getElementById('dockCollapseTooltip');
  if (!nav) return;
  const collapsed = nav.classList.toggle('dock-is-collapsed');
  if (icon) icon.style.transform = collapsed ? 'rotate(180deg)' : 'rotate(0deg)';
  if (tip) tip.textContent = collapsed ? 'Mostrar panel' : 'Recoger panel';
}

function toggleProfileMenu(e) {
  if (e) e.stopPropagation();
  const menu = document.getElementById('profileDropdownMenu');
  const trig = document.getElementById('profileMenuTrigger');
  if (!menu) return;
  const isHidden = menu.classList.toggle('hidden');
  if (trig) trig.setAttribute('aria-expanded', isHidden ? 'false' : 'true');
  refreshIcons();
}

function closeProfileMenu() {
  document.getElementById('profileDropdownMenu')?.classList.add('hidden');
  document.getElementById('profileMenuTrigger')?.setAttribute('aria-expanded', 'false');
}

document.addEventListener('click', (e) => {
  const menu = document.getElementById('profileDropdownMenu');
  if (!menu || menu.classList.contains('hidden')) return;
  if (!menu.contains(e.target) && !e.target.closest('#profileMenuTrigger')) closeProfileMenu();
});

function toggleDockMoreMenu() {
  const drawer = document.getElementById('dockMoreDrawer');
  const icon = document.getElementById('dockMorePlusIcon');
  const btn = document.getElementById('dockMoreToggleBtn');
  if (!drawer) return;
  const isOpen = drawer.classList.toggle('is-open');
  if (icon) icon.classList.toggle('is-open', isOpen);
  if (btn) btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

function switchAdminView(tabId, shouldScroll = true) {
  if (tabId === 'sistema' && (!appState.currentUser || appState.currentUser.role !== 'programmer')) return;
  appState.activeTab = tabId;
  closeMobileMoreSheet();

  ['overview', 'mensual', 'queseria', 'calcqueso', 'escaner', 'rebano', 'aprobaciones', 'auditoria', 'planillas', 'sistema'].forEach(t => {
    document.getElementById(`admin-view-${t}`)?.classList.toggle('hidden', t !== tabId);
  });

  document.querySelectorAll('#desktopRailNav button[data-tab]').forEach(btn => {
    if (btn.dataset.tab === 'sistema' && btn.classList.contains('hidden')) return;
    const inDrawer = !!btn.closest('#dockMoreDrawer');
    const sizeCls = inDrawer ? 'w-10 h-10' : 'w-11 h-11';
    const active = btn.dataset.tab === tabId;
    btn.className = active
      ? `rail-btn ${sizeCls} rounded-full bg-white text-[#4A202A] flex items-center justify-center transition cursor-pointer`
      : `rail-btn ${sizeCls} rounded-full ${inDrawer ? 'bg-white/10' : 'bg-rosa-300/20'} text-[#F1DFDD] hover:bg-rosa-300/40 flex items-center justify-center transition cursor-pointer`;
  });

  document.querySelectorAll('#mobileBottomDock button[data-mobile-tab]').forEach(btn => {
    const active = btn.dataset.mobileTab === tabId;
    if (btn.dataset.mobileTab === 'escaner') return;
    btn.className = active
      ? 'flex flex-col items-center justify-center w-12 h-11 rounded-full bg-white text-black transition'
      : 'flex flex-col items-center justify-center w-12 h-11 rounded-full text-white/75 hover:text-white transition';
  });

  if (tabId === 'overview') renderOverview();
  if (tabId === 'mensual') renderMonthlySummary();
  if (tabId === 'queseria') renderFullQueseriaView();
  if (tabId === 'calcqueso') calculateVenezuelanCheese();
  if (tabId === 'rebano') renderHerdTable();
  if (tabId === 'sistema') { renderUsersDirectory(); renderUserActivityMonitor(); renderDiscrepancyInbox(); renderSecurityPanel(); }

  if (shouldScroll) {
    const tabNames = { overview: 'Actividad', mensual: 'Resumen Mensual', queseria: 'Quesería', calcqueso: 'Calculadora Quesera', escaner: 'AgroNest IA', rebano: 'Rebaño', aprobaciones: 'Aprobaciones', auditoria: 'Auditoría', planillas: 'Resumen Multipágina', sistema: 'Sistema' };
    reportActivityToServer('NAVEGACION', `Ingresó a ${tabNames[tabId] || tabId}.`);
    requestAnimationFrame(() => slowScrollToElement(document.getElementById(`admin-view-${tabId}`)));
  }
  refreshIcons();
}

function openMobileMoreSheet() { openModal('mobileMoreSheet'); }
function closeMobileMoreSheet() { closeModal('mobileMoreSheet'); }

function openFinancialModal() {
  document.getElementById('inputCheesePrice').value = appState.cheesePriceUSD.toFixed(2);
  document.getElementById('inputFixedCosts').value = appState.monthlyFixedCostUSD;
  openModal('financialModal');
}

async function saveFinancialSettings(e) {
  e.preventDefault();
  const cheesePriceUSD = parseFloat(document.getElementById('inputCheesePrice').value);
  const monthlyFixedCostUSD = parseFloat(document.getElementById('inputFixedCosts').value);
  const { ok, data } = await apiFetch('/api/admin/pricing', {
    method: 'PUT',
    body: JSON.stringify({ cheesePriceUSD, monthlyFixedCostUSD })
  });
  if (!ok) { showToast(data.error || 'Error guardando precios.', 'warning'); return; }
  appState.cheesePriceUSD = data.cheesePriceUSD;
  appState.monthlyFixedCostUSD = data.monthlyFixedCostUSD;
  closeModal('financialModal');
  await loadBootstrapData();
  renderAll();
  showToast('Precios guardados en servidor.', 'success');
}

function inspectRecord(recordId, scrollToDetail = false) {
  const idx = cheeseRecords.findIndex(r => r.id === recordId);
  if (idx !== -1) {
    appState.selectedRecordIndex = idx;
    renderLotDetailPanel();
    renderOverviewTable();
    if (scrollToDetail) slowScrollToElement(document.getElementById('lotDetailAnchor'));
  }
}

function handleSearch(val) {
  appState.searchQuery = val.trim();
  renderOverviewTable();
  renderHerdTable();
}

async function submitOperatorEntry(e) {
  e.preventDefault();
  const rawDate = document.getElementById('opDate').value;
  const vacas = parseInt(document.getElementById('opCows').value, 10);
  const leche = parseFloat(document.getElementById('opMilk').value);
  const queso = parseFloat(document.getElementById('opCheese').value);
  const responsable = document.getElementById('opResp').value;

  const d = new Date(rawDate + 'T12:00:00');
  const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const fechaOrdeno = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`;

  const { ok, data } = await apiFetch('/api/records', {
    method: 'POST',
    body: JSON.stringify({
      fechaOrdeno,
      dia: dias[d.getDay()],
      vacas,
      leche,
      queso,
      responsable,
      isInternalConsumption: responsable === 'Consumo Finca'
    })
  });
  if (!ok) { showToast(data.error || 'No se pudo guardar el registro.', 'warning'); return; }

  await loadBootstrapData();
  const rend = queso > 0 ? (leche / queso).toFixed(2) : '—';
  document.getElementById('operatorEntryForm').reset();
  document.getElementById('opDate').valueAsDate = new Date();
  document.getElementById('opCows').value = vacas;
  document.getElementById('opResp').value = responsable;

  const card = document.getElementById('operatorSuccessCard');
  card.classList.remove('hidden');
  document.getElementById('operatorSuccessMsg').textContent = `Lote ${data.record.id} (${fechaOrdeno}): ${leche} LT y ${queso.toFixed(3)} Kg guardados en servidor. Rendimiento: ${rend} LT/Kg.`;
  populateCorrectionSelect();
  showToast('Jornada guardada en servidor.', 'success');
}

function populateCorrectionSelect() {
  const sel = document.getElementById('corrRecordSelect');
  if (!sel) return;
  sel.innerHTML = [...cheeseRecords].reverse().map(r => `
    <option value="${escapeHtml(r.id)}">${escapeHtml(r.dia)} ${escapeHtml(r.fechaOrdeno)} — ${r.leche} LT / ${r.queso ? Number(r.queso).toFixed(3) + ' Kg' : 'Sin peso'}</option>
  `).join('');
}

function openCorrectionFromDetail() {
  populateCorrectionSelect();
  const rec = cheeseRecords[appState.selectedRecordIndex];
  if (rec) document.getElementById('corrRecordSelect').value = rec.id;
  openModal('reportErrorModal');
}

async function submitCorrectionRequest(e) {
  e.preventDefault();
  const recordId = document.getElementById('corrRecordSelect').value;
  const field = document.getElementById('corrFieldSelect').value;
  const newValue = parseFloat(document.getElementById('corrNewValue').value);
  const reason = document.getElementById('corrReason').value.trim();

  const { ok, data } = await apiFetch('/api/corrections', {
    method: 'POST',
    body: JSON.stringify({ recordId, field, newValue, reason })
  });
  if (!ok) { showToast(data.error || 'No se pudo enviar la solicitud.', 'warning'); return; }

  closeModal('reportErrorModal');
  document.getElementById('corrNewValue').value = '';
  document.getElementById('corrReason').value = '';
  await loadBootstrapData();
  if (appState.currentUser && appState.currentUser.role !== 'operator') renderAll();
  showToast('Solicitud guardada y enviada para aprobación.', 'success');
}

// WhatsApp & Gmail Alerts
const autoWaState = { enabled: true, phone: '', eodEnabled: true, eodTime: '20:00', emailFallback: true };

function syncNotificationInputsUI() {
  const phoneEl = document.getElementById('waPhoneNumber');
  const toggleEl = document.getElementById('waAutoAlertToggle');
  const eodToggle = document.getElementById('waEodAutoToggle');
  const eodTime = document.getElementById('waEodTime');
  const emailFb = document.getElementById('waEmailFallbackToggle');
  if (phoneEl) phoneEl.value = autoWaState.phone;
  if (toggleEl) toggleEl.checked = autoWaState.enabled;
  if (eodToggle) eodToggle.checked = autoWaState.eodEnabled;
  if (eodTime) eodTime.value = autoWaState.eodTime;
  if (emailFb) emailFb.checked = autoWaState.emailFallback;
  updateEodStatusLabel();
}

function updateEodStatusLabel() {
  const el = document.getElementById('waEodStatusText');
  if (!el) return;
  el.textContent = autoWaState.eodEnabled
    ? `Programado automáticamente a las ${autoWaState.eodTime} cada día (el servidor lo envía por WhatsApp o Gmail).`
    : 'Cierre automático diario pausado.';
}

async function saveAutoWaConfig() {
  autoWaState.phone = (document.getElementById('waPhoneNumber')?.value || '').replace(/\D/g, '');
  autoWaState.enabled = Boolean(document.getElementById('waAutoAlertToggle')?.checked);
  autoWaState.eodEnabled = Boolean(document.getElementById('waEodAutoToggle')?.checked);
  autoWaState.eodTime = document.getElementById('waEodTime')?.value || '20:00';
  autoWaState.emailFallback = Boolean(document.getElementById('waEmailFallbackToggle')?.checked);
  updateEodStatusLabel();

  if (appState.currentUser && ['admin', 'programmer'].includes(appState.currentUser.role)) {
    const { ok, data } = await apiFetch('/api/admin/notifications', {
      method: 'PUT',
      body: JSON.stringify(autoWaState)
    });
    if (ok && data.integrations) {
      securityState.integrations = data.integrations;
      renderSecurityPanel();
    }
  }
}

function openWhatsappModal(mode = 'diario') {
  setWhatsappMode(mode);
  openModal('whatsappModal');
}

function setWhatsappMode(mode) {
  appState.waMode = mode;
  ['diario', 'mensual', 'alertas'].forEach(m => {
    const btn = document.getElementById('waMode' + m.charAt(0).toUpperCase() + m.slice(1));
    if (!btn) return;
    btn.className = m === mode ? 'py-2 rounded-full text-[12px] font-bold btn-primario cursor-pointer' : 'py-2 rounded-full text-[12px] font-semibold texto-suave cursor-pointer';
  });
  refreshWhatsappPreview();
}

function refreshWhatsappPreview() {
  const includeMoney = document.getElementById('waIncludeMoney').checked;
  const includeAlerts = document.getElementById('waIncludeAlerts').checked;
  const last = cheeseRecords[cheeseRecords.length - 1];
  if (!last) return;
  const lastRend = last.queso ? (last.leche / last.queso).toFixed(2) : 'Pendiente';
  const closed = cheeseRecords.filter(r => r.queso !== null);
  const totMilk = cheeseRecords.reduce((s, r) => s + r.leche, 0);
  const commCheese = closed.filter(r => !r.isInternalConsumption).reduce((s, r) => s + r.queso, 0);
  const intCheese = closed.filter(r => r.isInternalConsumption).reduce((s, r) => s + r.queso, 0);
  const avgYield = (commCheese + intCheese) > 0 ? (closed.reduce((s, r) => s + r.leche, 0) / (commCheese + intCheese)).toFixed(2) : '0.00';
  const pendingCount = correctionRequests.filter(c => c.status === 'PENDIENTE').length;

  let msg = '';
  if (appState.waMode === 'diario') {
    msg = `🐄 *AGRO FINCA LOS OLIVOS — CIERRE DIARIO*\n📅 ${last.dia} ${last.fechaOrdeno} (${last.vacas} vacas)\n🥛 Leche: *${last.leche} LT*\n🧀 Queso: *${last.queso ? Number(last.queso).toFixed(3) + ' Kg' : 'Pendiente'}*\n⚖️ Rendimiento: *${lastRend} LT/Kg*\n👤 Responsable: ${last.responsable}`;
    if (includeMoney && last.queso && !last.isInternalConsumption) msg += `\n💵 Valor estimado: *$${(last.queso * appState.cheesePriceUSD).toFixed(2)} USD*`;
    if (includeAlerts) msg += `\n\n⚠️ *Pendientes:* ${pendingCount} ajustes por aprobar | Secado #22008 y verificar #28028 vs #18028 Zamura.`;
  } else if (appState.waMode === 'mensual') {
    msg = `📊 *AGRO FINCA LOS OLIVOS — RESUMEN 5 SEMANAS*\n📅 Ciclo: 23 Oct – 26 Nov 2026 (${cheeseRecords.length}/35 días)\n🥛 Leche total: *${totMilk.toLocaleString('es-VE')} LT*\n🧀 Queso comercial: *${commCheese.toFixed(2)} Kg* (+${intCheese.toFixed(2)} Kg consumo)\n⚖️ Rendimiento promedio: *${avgYield} LT/Kg*`;
    if (includeMoney) {
      const rev = commCheese * appState.cheesePriceUSD;
      msg += `\n💵 Ingreso comercial: *$${rev.toFixed(2)} USD*\n💰 Utilidad neta est.: *$${(rev - appState.monthlyFixedCostUSD).toFixed(2)} USD*`;
    }
  } else {
    msg = `🚨 *AGRO FINCA LOS OLIVOS — ALERTAS ACTIVAS*\n1. Secado 27/11: #22008 Bella (5 LT) y código #28028 (verificar vs #18028 Zamura).\n2. Rendimiento crítico martes 24/11: 8.84 LT/Kg.\n3. Revisar peso repetido 8.763 Kg (20 y 22/11).\n4. ${pendingCount} solicitudes de ajuste pendientes.`;
  }
  document.getElementById('waMessagePreview').value = msg;
}

async function sendAlertViaServer(forceEmail = false) {
  const message = document.getElementById('waMessagePreview').value.trim();
  if (!message) return;
  showToast('Enviando reporte vía servidor...', 'info');
  const { ok, data } = await apiFetch('/api/alerts/send', {
    method: 'POST',
    body: JSON.stringify({ title: `Reporte ${appState.waMode.toUpperCase()}`, message, forceEmail })
  });
  if (!ok) {
    const waErr = data?.result?.whatsapp?.reason;
    const emErr = data?.result?.email?.reason;
    showToast(`No se pudo enviar automáticamente (${emErr || waErr || 'configura .env'}). Usa "Abrir WhatsApp".`, 'warning');
    return;
  }
  const sentVia = data.result?.whatsapp?.ok ? 'WhatsApp Cloud API' : 'Gmail (respaldo automático)';
  showToast(`Reporte enviado con éxito vía ${sentVia}.`, 'success');
}

function launchWhatsappDirect() {
  const msg = document.getElementById('waMessagePreview').value;
  const phone = (document.getElementById('waPhoneNumber').value || '').replace(/\D/g, '');
  const url = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

function copySummaryText() {
  const txt = document.getElementById('waMessagePreview').value;
  if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => showToast('Mensaje copiado.', 'success')).catch(() => showToast('Copia manualmente.', 'warning'));
}

// Exportación y sincronización CSV
function downloadCSV(filename, rows) {
  const csvContent = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Archivo ${filename} descargado.`, 'success');
}

function exportCheeseCSV() {
  downloadCSV('02_Control_Queso_AgroNest.csv', [
    ['Fecha_Ordeno', 'Dia_Semana', 'Cantidad_Vacas', 'Litros_Leche', 'Peso_Queso_Kg', 'Fecha_Salida', 'Responsable'],
    ...cheeseRecords.map(r => [r.fechaOrdeno, r.dia, r.vacas, r.leche, r.queso ?? '', r.fechaSalida, r.responsable])
  ]);
}

function exportHerdCSV() {
  const cows = cowWeighingsByDate[appState.activeWeighingDate] || [];
  downloadCSV(`03_Pesaje_Vacas_${appState.activeWeighingDate.replace(/\//g, '-')}.csv`, [
    ['Fecha_Pesaje', 'ID_Vaca', 'Nombre_Vaca', 'Litros_Leche', 'Estado'],
    ...cows.map(c => [appState.activeWeighingDate, c.id, c.nombre, c.litros, c.status])
  ]);
}

async function syncGoogleSheetCSV() {
  const url = (document.getElementById('sheetCheeseUrl')?.value || '').trim();
  if (!url.startsWith('https://')) { showToast('Solo se permiten enlaces HTTPS seguros.', 'warning'); return; }
  showToast('Para importar hojas CSV de forma segura en producción, configura GOOGLE_SHEETS_API_KEY en el servidor.', 'info');
}

// ============================================================================
// 8. CONSOLA CALCULADORA QUESERA AGRONEST OS
// ============================================================================
const VENEZUELAN_CHEESE_STYLES = {
  llanero: { name: 'Queso Blanco Semiduro Llanero', short: 'Llanero · 43%', covenin: 'COVENIN Semiduro (55–65% HSMG)', moisture: 43.0, saltPct: 4.15, cutNote: 'Coagulación ~30 min a 34–35 °C. Cortar al alcanzar firmeza con suero verde-amarillento.' },
  mano: { name: 'Queso de Mano (Pasta Hilada)', short: 'Mano · 45.7%', covenin: 'Pasta Hilada · INN 45.7% Hum.', moisture: 45.7, saltPct: 2.50, cutNote: 'Coagular ~30 min y preacidificar cuajada hasta pH ~5.2 antes del hilado.' },
  telita: { name: 'Queso Telita (Pasta Hilada Blanda)', short: 'Telita · 52%', covenin: 'Pasta Hilada · pH 5.1–5.3', moisture: 52.0, saltPct: 2.50, cutNote: 'Preacidificar hasta pH 5.1–5.3 antes del hilado y refrigerar a ±5 °C.' },
  duro: { name: 'Queso Blanco Duro (Sur del Lago)', short: 'Duro · 38%', covenin: 'COVENIN Duro (45–55% HSMG)', moisture: 38.0, saltPct: 4.50, cutNote: 'Corte fino en ciclos pausados, desuerado prolongado y prensado alto.' },
  fresco: { name: 'Queso Blanco Fresco / Cuajada', short: 'Fresco · 56%', covenin: 'COVENIN Blando (≥65% HSMG)', moisture: 56.0, saltPct: 2.20, cutNote: 'Corte en cubos medianos con lira tensa para retener humedad controlada.' }
};

const cqState = { style: 'llanero', mode: 'queseria', rennetType: 'liquid', current: '100', previous: null, operator: null, resetNext: false, reportOutcome: 'exacto', lastExpectedKg: 10.90, lastRecipeSummary: '' };

function mountCheeseCalculatorFor(target) {
  const root = document.getElementById('cheeseCalculatorRoot');
  const mount = document.getElementById(target === 'operator' ? 'operatorCalcMount' : 'adminCalcMount');
  const opBtn = document.getElementById('cqSendToOperatorFormBtn');
  if (root && mount) mount.appendChild(root);
  if (opBtn) opBtn.classList.toggle('hidden', target !== 'operator');
  calculateVenezuelanCheese();
  renderCheeseFormulaReports();
}

function switchOperatorTab(tab) {
  const shell = document.getElementById('operatorAppShell');
  const isReg = tab === 'registro', isCalc = tab === 'calcqueso', isScan = tab === 'escaner';
  document.getElementById('operator-view-registro')?.classList.toggle('hidden', !isReg);
  document.getElementById('operator-view-calcqueso')?.classList.toggle('hidden', !isCalc);
  document.getElementById('operator-view-escaner')?.classList.toggle('hidden', !isScan);
  if (shell) { shell.classList.toggle('max-w-xl', isReg); shell.classList.toggle('max-w-5xl', !isReg); }

  const activeCls = 'py-2.5 px-2.5 rounded-full text-[12px] font-bold btn-primario flex items-center justify-center gap-1.5 cursor-pointer';
  const idleCls = 'py-2.5 px-2.5 rounded-full text-[12px] font-semibold texto-suave flex items-center justify-center gap-1.5 cursor-pointer transition';
  document.getElementById('opTabBtnRegistro').className = isReg ? activeCls : idleCls;
  document.getElementById('opTabBtnCalcQueso').className = isCalc ? activeCls : idleCls;
  document.getElementById('opTabBtnEscaner').className = isScan ? activeCls : idleCls;
  if (isCalc) calculateVenezuelanCheese();
  refreshIcons();
}

function setOsCalcMode(mode) {
  cqState.mode = mode;
  document.getElementById('osModeBtnQueso').className = mode === 'queseria' ? 'os-vertical-tab text-[#D86487] cursor-pointer' : 'os-vertical-tab text-[#F1DFDD]/45 hover:text-[#F1DFDD] cursor-pointer';
  document.getElementById('osModeBtnCalc').className = mode === 'calculo' ? 'os-vertical-tab text-[#D86487] cursor-pointer' : 'os-vertical-tab text-[#F1DFDD]/45 hover:text-[#F1DFDD] cursor-pointer';
  document.getElementById('osCalcUnit')?.classList.toggle('hidden', mode !== 'queseria');
  calculateVenezuelanCheese();
}

function osSelectCheese(styleKey) {
  if (!VENEZUELAN_CHEESE_STYLES[styleKey]) return;
  cqState.style = styleKey;
  document.querySelectorAll('[data-os-cheese]').forEach(btn => btn.classList.toggle('is-active', btn.dataset.osCheese === styleKey));
  calculateVenezuelanCheese();
}

function osSetLitersPreset(liters) { cqState.current = String(liters); cqState.previous = null; cqState.operator = null; cqState.resetNext = false; calculateVenezuelanCheese(); }
function osToggleRennetType() { cqState.rennetType = cqState.rennetType === 'liquid' ? 'solid' : 'liquid'; const btn = document.getElementById('osRennetToggleBtn'); if (btn) btn.textContent = cqState.rennetType === 'liquid' ? 'Líq' : 'Pol'; calculateVenezuelanCheese(); }
function osPressDigit(d) { if (cqState.resetNext || cqState.current === '0' || cqState.current === 'Error') { cqState.current = d; cqState.resetNext = false; } else if (cqState.current.length < 10) { cqState.current += d; } calculateVenezuelanCheese(); }
function osPressDot() { if (cqState.resetNext || cqState.current === 'Error') { cqState.current = '0.'; cqState.resetNext = false; } else if (!cqState.current.includes('.')) { cqState.current += '.'; } calculateVenezuelanCheese(); }
function osBackspace() { if (cqState.resetNext || cqState.current === 'Error' || cqState.current.length <= 1) { cqState.current = '0'; cqState.resetNext = false; } else { cqState.current = cqState.current.slice(0, -1); } calculateVenezuelanCheese(); }
function osClearAll() { cqState.current = '0'; cqState.previous = null; cqState.operator = null; cqState.resetNext = false; calculateVenezuelanCheese(); }

function osCompute() {
  if (cqState.previous === null || !cqState.operator) return;
  const a = parseFloat(cqState.previous), b = parseFloat(cqState.current);
  if (isNaN(a) || isNaN(b)) return;
  let res = 0;
  if (cqState.operator === '+') res = a + b;
  else if (cqState.operator === '-') res = a - b;
  else if (cqState.operator === '*') res = a * b;
  else if (cqState.operator === '/') {
    if (b === 0) { cqState.current = 'Error'; cqState.previous = null; cqState.operator = null; cqState.resetNext = true; calculateVenezuelanCheese(); return; }
    res = a / b;
  }
  cqState.current = Number.isInteger(res) ? String(res) : String(Number(res.toFixed(3)));
  cqState.previous = null; cqState.operator = null; cqState.resetNext = true;
}
function osPressOp(op) { if (cqState.current === 'Error') cqState.current = '0'; if (cqState.previous !== null && cqState.operator && !cqState.resetNext) osCompute(); cqState.previous = cqState.current; cqState.operator = op; cqState.resetNext = true; calculateVenezuelanCheese(); }
function osPressEquals() { if (cqState.operator && cqState.previous !== null) osCompute(); calculateVenezuelanCheese(); }

function calculateVenezuelanCheese() {
  const style = VENEZUELAN_CHEESE_STYLES[cqState.style] || VENEZUELAN_CHEESE_STYLES.llanero;
  const mainEl = document.getElementById('osCalcMain');
  const exprEl = document.getElementById('osCalcExpr');
  const tagEl = document.getElementById('osCalcCheeseTag');
  if (mainEl) mainEl.textContent = cqState.current;
  if (tagEl) tagEl.textContent = style.short;

  const parsedVal = parseFloat(cqState.current);
  const liters = (!isNaN(parsedVal) && parsedVal > 0) ? parsedVal : 0;
  if (exprEl) {
    if (cqState.previous !== null && cqState.operator) {
      const sym = { '/': '÷', '*': '×', '-': '−', '+': '+' }[cqState.operator] || cqState.operator;
      exprEl.textContent = `${cqState.previous} ${sym} ${cqState.resetNext ? '' : cqState.current}`;
    } else exprEl.textContent = `${liters} LT · ${style.name}`;
  }

  const mLeche = liters * 1.030;
  const rTeorico = ((0.93 * 3.50 + (3.20 * 0.77 - 0.1)) * 1.09) / (1 - style.moisture / 100);
  const qEsperadoKg = mLeche * ((rTeorico * 0.9845) / 100);
  const litersPerKg = qEsperadoKg > 0 ? liters / qEsperadoKg : 0;
  const sueroUtilKg = Math.max(0, mLeche - qEsperadoKg) * 0.96;
  const caclGrams = mLeche * 0.2;
  const caclWaterMl = caclGrams * 10;
  const rennetQty = (liters / 100) * (cqState.rennetType === 'liquid' ? 15 : 2.5);
  const rennetWaterMl = rennetQty * 40;
  const rennetUnit = cqState.rennetType === 'liquid' ? 'mL' : 'g';
  const saltGrams = qEsperadoKg * (style.saltPct / 100) * 1000;
  cqState.lastExpectedKg = qEsperadoKg;

  const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  setTxt('osResCheeseKg', `${qEsperadoKg.toFixed(2)} Kg`);
  setTxt('osResRatio', litersPerKg > 0 ? `${litersPerKg.toFixed(2)} L/Kg` : '—');
  setTxt('osResWhey', `${sueroUtilKg.toFixed(1)} Kg`);
  setTxt('osResRicotta', `${(sueroUtilKg * 0.05).toFixed(1)}–${(sueroUtilKg * 0.06).toFixed(1)} Kg`);
  setTxt('osDosageHeading', `Dosificación exacta para ${liters} L · ${style.name}`);
  setTxt('osCoveninLine', style.covenin);
  setTxt('osDoseCaClVal', `${caclGrams.toFixed(1)} g`);
  setTxt('osDoseCaClSub', caclWaterMl >= 1000 ? `Prediluir en ${(caclWaterMl / 1000).toFixed(2)} L de agua limpia (1:10)` : `Prediluir en ${Math.round(caclWaterMl)} mL de agua limpia (1:10)`);
  setTxt('osDoseRennetVal', `${rennetQty.toFixed(1)} ${rennetUnit}`);
  setTxt('osDoseRennetSub', rennetWaterMl >= 1000 ? `Diluir en ${(rennetWaterMl / 1000).toFixed(2)} L de agua potable (1:40)` : `Diluir en ${Math.round(rennetWaterMl)} mL de agua potable (1:40)`);
  setTxt('osDoseSaltVal', saltGrams >= 1000 ? `${(saltGrams / 1000).toFixed(2)} Kg` : `${Math.round(saltGrams)} g`);
  setTxt('osDoseSaltSub', `${style.saltPct.toFixed(2)}% sobre ${qEsperadoKg.toFixed(2)} Kg esperados (${Math.round(saltGrams)} g)`);
  setTxt('osDoseCutSub', style.cutNote);

  cqState.lastRecipeSummary = `🧀 *AGRO FINCA LOS OLIVOS — RECETA DE TINA*\n📌 Queso: *${style.name}*\n🥛 Leche: *${liters} L*\n⚖️ Queso esperado: *${qEsperadoKg.toFixed(2)} Kg* (${litersPerKg.toFixed(2)} L/Kg)\n• CaCl₂: *${caclGrams.toFixed(1)} g*\n• Cuajo: *${rennetQty.toFixed(1)} ${rennetUnit}*\n• Sal: *${Math.round(saltGrams)} g*`;
}

function copyCheeseRecipeText() {
  if (navigator.clipboard && cqState.lastRecipeSummary) {
    navigator.clipboard.writeText(cqState.lastRecipeSummary).then(() => showToast('Receta copiada.', 'success')).catch(() => {});
  }
}

function sendCalcToOperatorForm() {
  const liters = parseFloat(cqState.current) || 0;
  document.getElementById('opMilk').value = liters.toFixed(1);
  document.getElementById('opCheese').value = (cqState.lastExpectedKg || 0).toFixed(3);
  switchOperatorTab('registro');
  showToast('Litros y queso cargados en el registro.', 'success');
}

function toggleOsReportDrawer() { document.getElementById('osReportDrawer')?.classList.toggle('hidden'); }
function setCqReportOutcome(outcome) {
  cqState.reportOutcome = outcome;
  const isBad = outcome === 'malo';
  document.getElementById('cqRepBtnExacto').className = !isBad ? 'py-2 px-3 rounded-full text-[12px] font-bold btn-primario cursor-pointer' : 'py-2 px-3 rounded-full text-[12px] font-semibold btn-suave cursor-pointer';
  document.getElementById('cqRepBtnMalo').className = isBad ? 'py-2 px-3 rounded-full text-[12px] font-bold bg-rosa-700 text-white cursor-pointer' : 'py-2 px-3 rounded-full text-[12px] font-semibold btn-suave cursor-pointer';
  document.getElementById('cqRepIssueWrap')?.classList.toggle('hidden', !isBad);
}

function renderCheeseFormulaReports() {
  const list = document.getElementById('cqReportsHistoryList');
  if (!list) return;
  list.innerHTML = cheeseFormulaReports.slice(0, 5).map(rep => {
    const isBad = rep.outcome === 'malo';
    return `
      <div class="py-2 border-b act-stat-divider text-[12px] flex flex-wrap items-center justify-between gap-2">
        <div>
          <span class="font-bold texto-principal">${escapeHtml(rep.cheese)} · ${rep.liters} L</span>
          <span class="texto-suave ml-2">${escapeHtml(rep.actor)} · ${escapeHtml(rep.time)}</span>
          ${rep.note ? `<p class="texto-suave text-[11.5px] mt-0.5">${escapeHtml(rep.note)}</p>` : ''}
        </div>
        <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black ${isBad ? 'bg-rosa-700 text-white' : 'bg-rosa-300 text-[#4A202A]'}">${isBad ? 'Novedad' : 'Exacta'}</span>
      </div>
    `;
  }).join('');
}

async function submitCheeseFormulaReport(openWa) {
  const style = VENEZUELAN_CHEESE_STYLES[cqState.style] || VENEZUELAN_CHEESE_STYLES.llanero;
  const milkLiters = parseFloat(cqState.current) || 0;
  const realKgVal = parseFloat(document.getElementById('cqRepRealKg').value);
  const realKg = !isNaN(realKgVal) && realKgVal > 0 ? realKgVal : null;
  const note = (document.getElementById('cqRepNote').value || '').trim();
  const isBad = cqState.reportOutcome === 'malo';
  const issue = isBad ? (document.getElementById('cqRepIssueSelect').value || '') : '';

  const { ok, data } = await apiFetch('/api/formula-reports', {
    method: 'POST',
    body: JSON.stringify({ cheeseStyle: style.name, milkLiters, realKg, outcome: cqState.reportOutcome, issue, note })
  });
  if (!ok) { showToast(data.error || 'No se pudo guardar el reporte.', 'warning'); return; }
  await loadBootstrapData();
  renderCheeseFormulaReports();
  document.getElementById('cqRepRealKg').value = '';
  document.getElementById('cqRepNote').value = '';
  if (openWa) {
    const msg = `${isBad ? '🚨 *ALERTA LOTE QUESERO*' : '✅ *FÓRMULA EXACTA*'}\n🧀 ${style.name} (${milkLiters} L)\n📝 ${note || issue || 'Sin novedades'}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  }
  showToast('Reporte guardado en servidor.', 'success');
}

// ============================================================================
// 9. CHATBOT CONVERSACIONAL Y ESCÁNER DE FOTOS (GEMINI 3.5 FLASH EN SERVIDOR)
// ============================================================================
const geminiScannerState = {
  pendingBlob: null,
  pendingFileName: '',
  pendingDataUrl: '',
  pendingMime: '',
  lastExtracted: null,
  lastDiscrepancies: [],
  scanHistory: [],
  chatMessages: [
    {
      sender: 'bot',
      text: '¡Hola! Soy AgroNest IA (Gemini 3.5 Flash). Pregúntame sobre la producción, alertas, vacas o fórmulas de quesería, o sube una foto de tu hoja de ordeño o balanza para leerla automáticamente.'
    }
  ]
};

function mountGeminiScannerFor(target) {
  const root = document.getElementById('geminiScannerRoot');
  const mount = document.getElementById(target === 'operator' ? 'operatorScannerMount' : 'adminScannerMount');
  if (root && mount) mount.appendChild(root);
  renderScannerChat();
  renderScannerHistoryList();
  updateGeminiKeyBadges();
}

function toggleScannerQuickTools() { document.getElementById('scannerQuickToolsBox')?.classList.toggle('hidden'); }

function clearScannerConversation() {
  geminiScannerState.chatMessages = [{ sender: 'bot', text: 'Conversación reiniciada. ¿En qué te ayudo hoy o qué hoja quieres escanear?' }];
  document.getElementById('scannerResultActionBox')?.classList.add('hidden');
  renderScannerChat();
}

function openScannerImageZoom() {
  if (!geminiScannerState.pendingDataUrl) return;
  document.getElementById('scannerZoomImg').src = geminiScannerState.pendingDataUrl;
  openModal('scannerZoomModal');
}

async function saveGeminiApiKeySession() {
  const apiKey = (document.getElementById('devGeminiApiKey').value || '').trim();
  const model = document.getElementById('devGeminiModel').value || 'gemini-3.5-flash';
  const { ok, data } = await apiFetch('/api/dev/gemini-config', {
    method: 'POST',
    body: JSON.stringify({ model, apiKey: apiKey || undefined })
  });
  if (!ok) { showToast(data.error || 'No se pudo actualizar Gemini API.', 'warning'); return; }
  document.getElementById('devGeminiApiKey').value = '';
  if (data.integrations) {
    securityState.integrations = data.integrations;
    appState.geminiModel = data.integrations.gemini.model;
    appState.geminiConfigured = data.integrations.gemini.configured;
  }
  updateGeminiKeyBadges();
  renderSecurityPanel();
  showToast(`Gemini configurado en servidor (${appState.geminiModel}).`, 'success');
}

async function clearGeminiApiKeySession() {
  const { ok, data } = await apiFetch('/api/dev/gemini-config', {
    method: 'POST',
    body: JSON.stringify({ clearKey: true, model: document.getElementById('devGeminiModel').value || 'gemini-3.5-flash' })
  });
  if (ok && data.integrations) {
    securityState.integrations = data.integrations;
    appState.geminiModel = data.integrations.gemini.model;
    appState.geminiConfigured = data.integrations.gemini.configured;
  }
  updateGeminiKeyBadges();
  renderSecurityPanel();
  showToast('Configuración restaurada desde .env del servidor.', 'info');
}

function updateGeminiKeyBadges() {
  const hasKey = appState.geminiConfigured;
  const model = appState.geminiModel || 'gemini-3.5-flash';
  const devBadge = document.getElementById('geminiKeyStatusBadge');
  const devDet = document.getElementById('geminiIntegrationDetail');
  const scanPill = document.getElementById('scannerModePill');
  const headerSub = document.getElementById('scannerHeaderSubtitle');
  const modelSel = document.getElementById('devGeminiModel');
  if (modelSel && Array.from(modelSel.options).some(o => o.value === model)) modelSel.value = model;

  if (devBadge) {
    devBadge.textContent = hasKey ? `Activo (${model})` : 'Falta GEMINI_API_KEY';
    devBadge.className = hasKey ? 'px-2.5 py-0.5 rounded-full bg-rosa-300 text-[#16050D] text-[10px] font-black' : 'px-2.5 py-0.5 rounded-full bg-rosa-700 text-white text-[10px] font-bold';
  }
  if (devDet) devDet.textContent = hasKey ? `Conectado en servidor con ${model}.` : `Configura GEMINI_API_KEY en .env para activar ${model}.`;
  if (scanPill) scanPill.textContent = hasKey ? `En línea · ${model}` : `Asistente local · ${model}`;
  if (headerSub) headerSub.textContent = hasKey ? `${model} activo · Pregunta o escanea una foto` : 'Asistente activo · Configura GEMINI_API_KEY en .env para visión IA';
}

function pushScannerChat(sender, text, imageUrl = '') {
  geminiScannerState.chatMessages.push({ sender, text, imageUrl });
  renderScannerChat();
}

function setScannerTyping(show) {
  document.getElementById('scannerTypingIndicator')?.classList.toggle('hidden', !show);
  const area = document.getElementById('scannerScrollArea');
  if (area) area.scrollTop = area.scrollHeight;
}

function renderScannerChat() {
  const feed = document.getElementById('scannerChatFeed');
  const area = document.getElementById('scannerScrollArea');
  if (!feed) return;
  feed.innerHTML = geminiScannerState.chatMessages.map(m => {
    const isUser = m.sender === 'user';
    const bubbleCls = isUser ? 'bg-[#16050D] dark:bg-rosa-700/90 text-white rounded-[22px] rounded-br-sm' : 'bg-black/5 dark:bg-white/10 texto-principal rounded-[22px] rounded-bl-sm';
    return `
      <div class="flex ${isUser ? 'justify-end' : 'justify-start'}">
        <div class="${bubbleCls} px-4 py-2.5 max-w-[88%] sm:max-w-[82%] leading-relaxed space-y-2 whitespace-pre-line">
          ${m.imageUrl ? `<img src="${m.imageUrl}" alt="Hoja subida" onclick="openScannerImageZoom()" class="rounded-xl max-h-40 w-auto object-contain cursor-pointer" />` : ''}
          <p>${escapeHtml(m.text)}</p>
        </div>
      </div>
    `;
  }).join('');
  if (area) area.scrollTop = area.scrollHeight;
}

function renderScannerHistoryList() {
  const listEl = document.getElementById('scannerHistoryList');
  const countEl = document.getElementById('scannerHistoryCount');
  const q = (document.getElementById('scannerHistorySearch')?.value || '').trim().toLowerCase();
  const filtered = geminiScannerState.scanHistory.filter(it => !q || it.fecha.toLowerCase().includes(q) || it.fileName.toLowerCase().includes(q));
  if (countEl) countEl.textContent = String(geminiScannerState.scanHistory.length);
  if (!listEl) return;
  if (!filtered.length) {
    listEl.innerHTML = '<p class="text-[11.5px] texto-suave py-3 text-center">Sin hojas escaneadas aún.</p>';
    return;
  }
  listEl.innerHTML = filtered.map((it, idx) => `
    <button type="button" onclick="loadScanFromHistory(${idx})" class="w-full text-left subtarjeta-vidrio px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer">
      <div class="min-w-0"><p class="font-bold text-[12px] texto-principal truncate">${escapeHtml(it.fecha)} · ${it.leche} LT</p><p class="text-[10.5px] texto-suave truncate">${escapeHtml(it.fileName)}</p></div>
      <span class="px-2 py-0.5 rounded-full text-[9.5px] font-black shrink-0 ${it.hasMismatch ? 'bg-rosa-700 text-white' : 'bg-rosa-300 text-[#16050D]'}">${escapeHtml(it.statusLabel)}</span>
    </button>
  `).join('');
}

function loadScanFromHistory(idx) {
  const it = geminiScannerState.scanHistory[idx];
  if (!it) return;
  if (it.dataUrl) {
    geminiScannerState.pendingDataUrl = it.dataUrl;
    document.getElementById('scannerImgPreview').src = it.dataUrl;
  }
  processExtractedSheetData(it.data, true);
}

// Compresión cliente de fotos de celular (máx 1600px JPEG 0.85) para velocidad móvil
function optimizeFileForUpload(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => resolve({ blob: file, dataUrl: String(reader.result || ''), mimeType: file.type, name: file.name });
      reader.onerror = () => reject(new Error('No se pudo leer el archivo PDF.'));
      reader.readAsDataURL(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1600;
        let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio); h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        canvas.toBlob(blob => {
          if (!blob) return reject(new Error('No se pudo optimizar la foto.'));
          resolve({ blob, dataUrl, mimeType: 'image/jpeg', name: file.name.replace(/\.[^.]+$/, '') + '.jpg' });
        }, 'image/jpeg', 0.85);
      };
      img.onerror = () => reject(new Error('Formato de imagen inválido (usa JPG, PNG o WEBP).'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Error leyendo archivo.'));
    reader.readAsDataURL(file);
  });
}

async function handleScannerFileSelect(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (file.size > 12 * 1024 * 1024) {
    showToast('La foto supera el límite máximo permitido.', 'warning');
    e.target.value = '';
    return;
  }
  try {
    const opt = await optimizeFileForUpload(file);
    geminiScannerState.pendingBlob = opt.blob;
    geminiScannerState.pendingFileName = opt.name;
    geminiScannerState.pendingMime = opt.mimeType;
    geminiScannerState.pendingDataUrl = opt.dataUrl;

    document.getElementById('scannerFileName').textContent = opt.name;
    document.getElementById('scannerFileSize').textContent = `${Math.round(opt.blob.size / 1024)} KB`;
    const imgWrap = document.getElementById('scannerImgPreviewWrap');
    if (opt.mimeType.startsWith('image/')) {
      document.getElementById('scannerImgPreview').src = opt.dataUrl;
      imgWrap.classList.remove('hidden');
    } else imgWrap.classList.add('hidden');
    document.getElementById('scannerPreviewCard').classList.remove('hidden');
    document.getElementById('scannerAnalyzeBtn')?.classList.remove('hidden');
    pushScannerChat('user', `Adjunté "${opt.name}".`, opt.mimeType.startsWith('image/') ? opt.dataUrl : '');
    refreshIcons();
  } catch (err) {
    pushScannerChat('bot', err.message || 'No se pudo procesar la imagen.');
  } finally {
    e.target.value = '';
  }
}

async function sendQuickChatPrompt(promptText) {
  const input = document.getElementById('scannerChatInput');
  if (input) input.value = '';
  await sendConversationalChat(promptText);
}

async function handleScannerTextPrompt(e) {
  e.preventDefault();
  const input = document.getElementById('scannerChatInput');
  const msg = (input?.value || '').trim();
  if (!msg) {
    if (geminiScannerState.pendingBlob) await analyzeUploadedSheetWithGemini();
    return;
  }
  input.value = '';
  if (geminiScannerState.pendingBlob && /lee|escanea|foto|imagen|hoja|jueves|viernes|balanza/i.test(msg)) {
    pushScannerChat('user', msg);
    await analyzeUploadedSheetWithGemini(msg);
    return;
  }
  await sendConversationalChat(msg);
}

async function sendConversationalChat(message) {
  const history = geminiScannerState.chatMessages.slice(-8).map(m => ({ sender: m.sender, text: m.text }));
  pushScannerChat('user', message);
  setScannerTyping(true);
  try {
    const { ok, data } = await apiFetch('/api/scanner/chat', {
      method: 'POST',
      body: JSON.stringify({ message, history })
    });
    setScannerTyping(false);
    if (!ok) {
      pushScannerChat('bot', data.error || 'No pude responder en este momento. Verifica la conexión con el servidor.');
      return;
    }
    pushScannerChat('bot', data.reply);
  } catch (_) {
    setScannerTyping(false);
    pushScannerChat('bot', 'Error de red al consultar AgroNest IA.');
  }
}

async function analyzeUploadedSheetWithGemini(extraInstruction = '') {
  if (!geminiScannerState.pendingBlob) {
    showToast('Primero selecciona o toma una foto de la hoja.', 'warning');
    return;
  }
  const btn = document.getElementById('scannerAnalyzeBtn');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '<span>Analizando...</span>'; }
  setScannerTyping(true);

  try {
    const formData = new FormData();
    formData.append('sheet', geminiScannerState.pendingBlob, geminiScannerState.pendingFileName || 'hoja.jpg');
    if (extraInstruction) formData.append('instruction', extraInstruction);

    const { ok, data } = await apiFetch('/api/scanner/analyze', {
      method: 'POST',
      body: formData
    });
    setScannerTyping(false);

    if (!ok) {
      pushScannerChat('bot', data.noKey
        ? 'Falta configurar GEMINI_API_KEY en el archivo .env del servidor para escanear fotos con Gemini 3.5 Flash. También puedes usar "Pruebas de verificación" en el botón de ajustes.'
        : `Error al escanear la hoja: ${data.error || 'intenta con una foto más nítida.'}`);
      showToast(data.error || 'Error en escaneo Gemini.', 'warning');
      return;
    }

    document.getElementById('scannerPreviewCard')?.classList.add('hidden');
    geminiScannerState.pendingBlob = null;
    processExtractedSheetData(data.extracted, false, data.discrepancies || []);
    if ((data.discrepancies || []).length > 0) await loadBootstrapData();
  } catch (_) {
    setScannerTyping(false);
    pushScannerChat('bot', 'Error de conexión al enviar la imagen al servidor.');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = origHtml; refreshIcons(); }
  }
}

function runSimulatedSheetScan(mode) {
  if (mode === 'match') {
    pushScannerChat('user', 'Prueba: Hoja nueva Sábado 28/11/26.');
    processExtractedSheetData({
      fechaOrdeno: '28/11/26', dia: 'Sábado', vacas: 19, leche: 96, queso: 12.150,
      responsable: 'Victor Sobrino', confianza: 'alta',
      textoLeido: 'Sáb 28/11/26 | 19 vacas | 96 LT | 12.150 Kg | Victor Sobrino',
      notas: 'Prueba de lectura válida.'
    });
  } else {
    pushScannerChat('user', 'Prueba: Hoja Jueves 26/11/26 con diferencia.');
    processExtractedSheetData({
      fechaOrdeno: '26/11/26', dia: 'Jueves', vacas: 16, leche: 82, queso: 8.950,
      responsable: 'Victor Sobrino', confianza: 'media',
      textoLeido: 'Jue 26/11/26 | 16 vacas | 82 LT | 8.950 Kg | Victor Sobrino',
      notas: 'Prueba de discrepancia.'
    });
  }
}

function evaluateCrossCheck(data) {
  const discrepancies = [];
  const existing = cheeseRecords.find(r => r.fechaOrdeno === data.fechaOrdeno);
  if (existing) {
    if (Math.abs(existing.leche - data.leche) > 0.5) discrepancies.push(`Leche difiere el ${data.fechaOrdeno}: hoja ${data.leche} LT vs plataforma ${existing.leche} LT.`);
    if (existing.queso !== null && data.queso !== null && Math.abs(existing.queso - data.queso) > 0.05) discrepancies.push(`Queso difiere: hoja ${Number(data.queso).toFixed(3)} Kg vs plataforma ${Number(existing.queso).toFixed(3)} Kg.`);
    if (existing.vacas !== data.vacas) discrepancies.push(`Vacas difieren: hoja ${data.vacas} vs plataforma ${existing.vacas}.`);
  }
  const rend = (data.queso && data.queso > 0) ? data.leche / data.queso : null;
  if (rend && (rend > 8.3 || rend < 5.5)) discrepancies.push(`Rendimiento atípico: ${rend.toFixed(2)} LT/Kg.`);
  return { existing, discrepancies };
}

function updateVerificationBannerUI(data) {
  const { existing, discrepancies } = evaluateCrossCheck(data);
  geminiScannerState.lastExtracted = data;
  geminiScannerState.lastDiscrepancies = discrepancies;
  const badge = document.getElementById('scannerVerifyStatusBadge');
  const mismatchEl = document.getElementById('scannerMismatchDetail');
  if (discrepancies.length > 0) {
    badge.textContent = `${discrepancies.length} Discrepancia(s)`;
    badge.className = 'px-2.5 py-1 rounded-full bg-rosa-700 text-white text-[10.5px] font-black';
    mismatchEl.classList.remove('hidden');
    mismatchEl.innerHTML = discrepancies.map(d => `<p>• ${escapeHtml(d)}</p>`).join('');
  } else {
    badge.textContent = existing ? 'Coincidencia Exacta' : 'Listo para Guardar';
    badge.className = 'px-2.5 py-1 rounded-full bg-rosa-300 text-[#16050D] text-[10.5px] font-black';
    mismatchEl.classList.add('hidden');
  }
  return { existing, discrepancies };
}

function reverifyEditedScanFields() {
  const base = geminiScannerState.lastExtracted || {};
  updateVerificationBannerUI({
    ...base,
    fechaOrdeno: (document.getElementById('scanEditFecha')?.value || '').trim(),
    dia: (document.getElementById('scanEditDia')?.value || '').trim() || 'Jornada',
    vacas: parseInt(document.getElementById('scanEditVacas')?.value, 10) || 18,
    leche: parseFloat(document.getElementById('scanEditLeche')?.value) || 0,
    queso: parseFloat(document.getElementById('scanEditQueso')?.value) || null,
    responsable: (document.getElementById('scanEditResp')?.value || '').trim() || 'Victor Sobrino'
  });
}

function processExtractedSheetData(data, fromHistory = false) {
  document.getElementById('scannerResultActionBox')?.classList.remove('hidden');
  document.getElementById('scanEditFecha').value = data.fechaOrdeno ?? '';
  document.getElementById('scanEditDia').value = data.dia ?? '';
  document.getElementById('scanEditVacas').value = data.vacas ?? '';
  document.getElementById('scanEditLeche').value = data.leche ?? '';
  document.getElementById('scanEditQueso').value = data.queso !== null && data.queso !== undefined ? data.queso : '';
  document.getElementById('scanEditResp').value = data.responsable ?? '';

  document.getElementById('scannerConfidenceText').textContent = `Confianza IA: ${(data.confianza || 'media').toUpperCase()}. Revisa y edita cualquier campo antes de guardar.`;
  const rawEl = document.getElementById('scannerRawOcrLine');
  if (data.textoLeido) { rawEl.textContent = `Lectura IA: ${data.textoLeido}`; rawEl.classList.remove('hidden'); }
  else rawEl.classList.add('hidden');

  const { existing, discrepancies } = updateVerificationBannerUI(data);
  if (!fromHistory) {
    geminiScannerState.scanHistory.unshift({
      fecha: data.fechaOrdeno, leche: data.leche,
      fileName: geminiScannerState.pendingFileName || 'Hoja escaneada',
      dataUrl: geminiScannerState.pendingDataUrl || '',
      hasMismatch: discrepancies.length > 0,
      statusLabel: discrepancies.length > 0 ? 'Discrepancia' : 'Verificada',
      data: { ...data }
    });
    renderScannerHistoryList();
    pushScannerChat('bot', discrepancies.length > 0
      ? `Leí la hoja (${data.fechaOrdeno}: ${data.leche} LT, ${data.queso ? Number(data.queso).toFixed(3) + ' Kg' : 'sin peso'}), pero detecté ${discrepancies.length} diferencia(s). Revisa los campos abajo antes de confirmar.`
      : existing
      ? `La hoja del ${data.fechaOrdeno} coincide exactamente con la base de datos.`
      : `Lectura completada (${data.fechaOrdeno}: ${data.leche} LT → ${data.queso ? Number(data.queso).toFixed(3) + ' Kg' : 'sin peso'}). Revisa los campos y pulsa "Confirmar y Guardar".`);
  }
}

async function applyScannedDataToStats() {
  reverifyEditedScanFields();
  const data = geminiScannerState.lastExtracted;
  if (!data) return;
  const { ok, data: resData } = await apiFetch('/api/records', {
    method: 'POST',
    body: JSON.stringify({
      ...data,
      idPrefix: 'AI',
      overwriteExisting: true,
      note: `Digitalizado y verificado con AgroNest IA (${appState.geminiModel}).`
    })
  });
  if (!ok) { showToast(resData.error || 'No se pudo guardar.', 'warning'); return; }
  await loadBootstrapData();
  if (appState.currentUser && appState.currentUser.role !== 'operator') renderAll();
  pushScannerChat('bot', `Confirmado. Datos del ${data.fechaOrdeno} guardados en SQLite y actualizados para todos los usuarios.`);
  showToast('Estadísticas guardadas en servidor.', 'success');
}

async function escalateDiscrepancyToAcke() {
  reverifyEditedScanFields();
  const data = geminiScannerState.lastExtracted;
  if (!data) return;
  const reasons = geminiScannerState.lastDiscrepancies.join(' ') || 'Revisión manual solicitada desde Escáner IA.';
  const { ok, data: resData } = await apiFetch('/api/scanner/discrepancies', {
    method: 'POST',
    body: JSON.stringify({ ...data, reasons })
  });
  if (!ok) { showToast(resData.error || 'No se pudo enviar.', 'warning'); return; }
  await loadBootstrapData();
  renderDiscrepancyInbox();
  pushScannerChat('bot', `Reporte ${resData.id} enviado a la bandeja de acke.dev (y alertado vía servidor).`);
  showToast('Discrepancia enviada a acke.dev.', 'success');
}

async function resolveScannerDiscrepancy(discId, accept) {
  const { ok, data } = await apiFetch(`/api/scanner/discrepancies/${encodeURIComponent(discId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ accept })
  });
  if (!ok) { showToast(data.error || 'Error procesando discrepancia.', 'warning'); return; }
  await loadBootstrapData();
  renderAll();
  showToast(`Discrepancia ${discId}: ${data.status}.`, 'success');
}

function renderDiscrepancyInbox() {
  const box = document.getElementById('devDiscrepancyInbox');
  const badge = document.getElementById('devDiscrepancyCountBadge');
  const pending = scannerDiscrepancies.filter(d => d.status === 'PENDIENTE').length;
  if (badge) badge.textContent = `${pending} pendientes`;
  if (!box) return;
  if (!scannerDiscrepancies.length) { box.innerHTML = '<p class="texto-suave text-[11.5px]">Sin discrepancias pendientes del escáner.</p>'; return; }
  box.innerHTML = scannerDiscrepancies.map(d => `
    <div class="panel-vidrio rounded-2xl py-2.5 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="font-bold texto-principal">${escapeHtml(d.id)} · ${escapeHtml(d.data.fechaOrdeno)} (${escapeHtml(d.sentBy)})</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${d.status === 'PENDIENTE' ? 'bg-rosa-700 text-white' : 'bg-white/15 texto-suave'}">${escapeHtml(d.status)}</span>
      </div>
      <p class="texto-suave leading-snug">${escapeHtml(d.reasons)}</p>
      ${d.status === 'PENDIENTE' ? `
        <div class="flex gap-2">
          <button type="button" onclick="resolveScannerDiscrepancy('${escapeHtml(d.id)}', true)" class="btn-primario px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer">Aplicar Hoja</button>
          <button type="button" onclick="resolveScannerDiscrepancy('${escapeHtml(d.id)}', false)" class="btn-suave px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer">Descartar</button>
        </div>
      ` : ''}
    </div>
  `).join('');
}

// ============================================================================
// 10. RESUMEN MULTIPÁGINA Y GENERACIÓN DE PDF REAL
// ============================================================================
const pdfSaveState = { type: 'resumen' };

function generatePlanillaPDFNow() {
  renderContingencyPreview();
  renderMultiPagePreview();
  switchPdfPreviewMode('resumen');
  switchAdminView('planillas', true);
}

function switchPdfPreviewMode(mode) {
  pdfSaveState.type = mode;
  const isRes = mode === 'resumen';
  document.getElementById('multiPagePreviewContainer')?.classList.toggle('hidden', !isRes);
  document.getElementById('printableContingencySheet')?.classList.toggle('hidden', isRes);
  document.getElementById('previewTabResumen').className = isRes ? 'btn-primario px-4 py-2 rounded-full text-[12px] font-bold cursor-pointer' : 'btn-suave px-4 py-2 rounded-full text-[12px] font-bold cursor-pointer';
  document.getElementById('previewTabPlanilla').className = !isRes ? 'btn-primario px-4 py-2 rounded-full text-[12px] font-bold cursor-pointer' : 'btn-suave px-4 py-2 rounded-full text-[12px] font-bold cursor-pointer';
  if (isRes) renderMultiPagePreview(); else renderContingencyPreview();
}

function renderContingencyPreview() {
  const cows = cowWeighingsByDate['27/11/26'] || [];
  const container = document.getElementById('printableCowChecklist');
  if (!container) return;
  container.innerHTML = cows.map((c, idx) => `
    <div class="flex items-center justify-between border-b border-black/25 py-1.5">
      <span><strong>${idx + 1}.</strong> [${escapeHtml(c.id)}] ${escapeHtml(c.nombre)}</span>
      <span class="text-neutral-500">______ LT | Estado: ________</span>
    </div>
  `).join('');
}

function getConsolidatedReportData() {
  const closed = cheeseRecords.filter(r => r.queso !== null && Number.isFinite(Number(r.queso)));
  const totMilk = cheeseRecords.reduce((s, r) => s + (Number(r.leche) || 0), 0);
  const closedMilk = closed.reduce((s, r) => s + (Number(r.leche) || 0), 0);
  const commCheese = closed.filter(r => !r.isInternalConsumption).reduce((s, r) => s + (Number(r.queso) || 0), 0);
  const intCheese = closed.filter(r => r.isInternalConsumption).reduce((s, r) => s + (Number(r.queso) || 0), 0);
  const totalCheese = commCheese + intCheese;
  const avgYield = totalCheese > 0 ? closedMilk / totalCheese : 0;
  const revenue = commCheese * appState.cheesePriceUSD;
  const netProfit = revenue - appState.monthlyFixedCostUSD;

  const weekOrder = ['Sem 1 (23–29 Oct)', 'Sem 2 (30 Oct–05 Nov)', 'Sem 3 (06–12 Nov)', 'Sem 4 (13–19 Nov)', 'Sem 5 (20–26 Nov)'];
  const weeks = weekOrder.map(w => {
    const list = cheeseRecords.filter(r => r.week === w);
    const wMilk = list.reduce((s, r) => s + (Number(r.leche) || 0), 0);
    const wClosed = list.filter(r => r.queso !== null);
    const wCheese = wClosed.reduce((s, r) => s + (Number(r.queso) || 0), 0);
    return { short: w.split(' ')[0] + ' ' + w.split(' ')[1], days: list.length, milk: wMilk, cheese: wCheese };
  });

  const respMap = {};
  closed.forEach(r => {
    if (!respMap[r.responsable]) respMap[r.responsable] = { kg: 0, lotes: 0 };
    respMap[r.responsable].kg += Number(r.queso) || 0;
    respMap[r.responsable].lotes += 1;
  });
  const dispatch = Object.entries(respMap).sort((a, b) => b[1].kg - a[1].kg);
  const weighSummary = ['06/11/26', '13/11/26', '20/11/26', '27/11/26'].map(date => {
    const arr = cowWeighingsByDate[date] || [];
    const tot = arr.reduce((s, c) => s + c.litros, 0);
    return { date, cows: arr.length, milk: tot, avg: arr.length ? tot / arr.length : 0 };
  });

  return { totMilk, commCheese, intCheese, totalCheese, avgYield, revenue, netProfit, weeks, dispatch, weighSummary, latestCows: cowWeighingsByDate['27/11/26'] || [] };
}

function renderMultiPagePreview() {
  const container = document.getElementById('multiPagePreviewContainer');
  if (!container) return;
  const d = getConsolidatedReportData();
  const todayStr = new Date().toLocaleDateString('es-VE', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const maxWeekMilk = Math.max(...d.weeks.map(w => w.milk), 600);

  const page1 = `
    <article class="report-a4-sheet">
      <div class="flex items-center justify-between text-[10px] report-muted tracking-[0.14em] uppercase"><span>AGRONEST FINCA</span><span>01 / 04</span></div>
      <div class="my-auto py-12 flex flex-col items-center justify-center text-center space-y-4">
        <img src="./logo.png" alt="AgroNest Finca" loading="lazy" class="w-16 h-16 object-contain" />
        <div>
          <p class="text-[18px] font-black tracking-[0.24em] text-[#4A202A] uppercase">AGRO FINCA LOS OLIVOS</p>
          <p class="text-[10px] tracking-[0.2em] report-muted uppercase mt-1">CONTROL LÁCTEO Y QUESERÍA</p>
        </div>
      </div>
      <div class="space-y-6">
        <div class="border-t report-rule-dark pt-5 max-w-md">
          <p class="text-[16px] font-bold text-[#1A1617]">Resumen Multipágina de Producción Mensual y Semanal</p>
          <p class="text-[12px] report-muted mt-1">2026 · Ciclo Auditado (23 Oct – 27 Nov) · ${cheeseRecords.length} Jornadas</p>
        </div>
        <div class="border-t report-hairline pt-4 flex flex-wrap items-center justify-between gap-3 text-[10px] report-muted">
          <span><strong>Emitido:</strong> ${todayStr}</span>
          <span><strong>Responsable:</strong> ${escapeHtml(appState.currentUser ? appState.currentUser.name : 'Administración')}</span>
          <span>Agro Finca Los Olivos</span>
        </div>
      </div>
    </article>`;

  const page2 = `
    <article class="report-a4-sheet space-y-6">
      <div class="flex items-center justify-between border-b report-hairline pb-3 text-[10px] report-muted tracking-[0.12em] uppercase">
        <span>AGRO FINCA LOS OLIVOS · BALANCE MENSUAL Y ESTADÍSTICA</span><span class="font-bold text-[#1A1617]">02</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
        <div class="sm:col-span-3 report-label pt-0.5">Resumen del Ciclo</div>
        <div class="sm:col-span-9 grid grid-cols-2 sm:grid-cols-4 gap-4 border-b report-hairline pb-4">
          <div><p class="text-[10px] report-muted uppercase">Leche Total</p><p class="text-[16px] font-black text-[#1A1617] mt-0.5">${d.totMilk.toLocaleString('es-VE')} LT</p></div>
          <div><p class="text-[10px] report-muted uppercase">Queso Comercial</p><p class="text-[16px] font-black text-[#1A1617] mt-0.5">${d.commCheese.toFixed(2)} Kg</p></div>
          <div><p class="text-[10px] report-muted uppercase">Rendimiento</p><p class="text-[16px] font-black text-[#4A202A] mt-0.5">${d.avgYield.toFixed(2)} LT/Kg</p></div>
          <div><p class="text-[10px] report-muted uppercase">Utilidad Neta</p><p class="text-[16px] font-black text-[#76172C] mt-0.5">$${d.netProfit.toFixed(2)}</p></div>
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
        <div class="sm:col-span-3 report-label pt-1">Estadística Semanal</div>
        <div class="sm:col-span-9 space-y-2.5 border-b report-hairline pb-5">
          ${d.weeks.map(w => {
            const pct = Math.max(8, Math.round((w.milk / maxWeekMilk) * 100));
            return `<div class="grid grid-cols-12 items-center gap-2 text-[11px]"><span class="col-span-3 font-bold text-[#1A1617] truncate">${escapeHtml(w.short)} (${w.days}/7)</span><div class="col-span-5 h-2.5 bg-[#F1DFDD] overflow-hidden"><div class="h-full bg-[#4A202A]" style="width:${pct}%"></div></div><span class="col-span-2 text-right font-bold">${w.milk} LT</span><span class="col-span-2 text-right report-muted">${w.cheese.toFixed(1)} Kg</span></div>`;
          }).join('')}
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
        <div class="sm:col-span-3 report-label pt-1">Despacho y Caja</div>
        <div class="sm:col-span-9 overflow-x-auto">
          <table class="w-full border-collapse text-[11.5px]">
            <thead><tr class="border-b report-rule-dark text-[10px] uppercase report-muted"><th class="py-2 text-left">Responsable</th><th class="py-2 text-right">Lotes</th><th class="py-2 text-right">Queso (Kg)</th><th class="py-2 text-right">Valor (USD)</th></tr></thead>
            <tbody class="divide-y report-hairline">${d.dispatch.map(([name, info]) => `<tr><td class="py-2 font-semibold">${escapeHtml(name)}</td><td class="py-2 text-right report-muted">${info.lotes}</td><td class="py-2 text-right font-semibold">${info.kg.toFixed(3)}</td><td class="py-2 text-right font-bold">${name === 'Consumo Finca' ? 'Interno' : '$' + (info.kg * appState.cheesePriceUSD).toFixed(2)}</td></tr>`).join('')}</tbody>
          </table>
          <div class="mt-4 ml-auto max-w-[260px] space-y-1.5 text-[11.5px] border-t report-hairline pt-3">
            <div class="flex justify-between"><span class="report-muted">Ingreso comercial bruto</span><span class="font-bold">$${d.revenue.toFixed(2)}</span></div>
            <div class="flex justify-between"><span class="report-muted">Gastos fijos mensuales</span><span class="font-semibold">-$${appState.monthlyFixedCostUSD.toFixed(2)}</span></div>
            <div class="flex justify-between border-t-2 report-rule-dark pt-2 text-[13px] font-black text-[#4A202A]"><span>Utilidad Neta Est.</span><span>$${d.netProfit.toFixed(2)} USD</span></div>
          </div>
        </div>
      </div>
      <div class="border-t report-hairline pt-3 flex justify-between text-[9.5px] report-muted"><span>Precio ref.: $${appState.cheesePriceUSD.toFixed(2)} USD/Kg · Consumo finca: ${d.intCheese.toFixed(2)} Kg</span><span>Agro Finca Los Olivos · 2026</span></div>
    </article>`;

  const page3 = `
    <article class="report-a4-sheet space-y-5">
      <div class="flex items-center justify-between border-b report-hairline pb-3 text-[10px] report-muted tracking-[0.12em] uppercase">
        <span>AGRO FINCA LOS OLIVOS · REGISTRO DIARIO DE QUESERÍA (${cheeseRecords.length} JORNADAS)</span><span class="font-bold text-[#1A1617]">03</span>
      </div>
      <div class="overflow-x-auto flex-1">
        <table class="w-full border-collapse text-[10.5px]">
          <thead><tr class="border-b report-rule-dark text-[9.5px] uppercase report-muted"><th class="py-1.5 text-left">Fecha</th><th class="py-1.5 text-left">Día</th><th class="py-1.5 text-right">Vacas</th><th class="py-1.5 text-right">Leche</th><th class="py-1.5 text-right">Queso</th><th class="py-1.5 text-right">Rend.</th><th class="py-1.5 text-left pl-3">Responsable</th><th class="py-1.5 text-right">USD</th></tr></thead>
          <tbody class="divide-y report-hairline">${cheeseRecords.map(r => {
            const rend = r.queso ? (r.leche / r.queso).toFixed(2) : '—';
            const val = r.isInternalConsumption ? 'Consumo' : r.queso ? '$' + (r.queso * appState.cheesePriceUSD).toFixed(2) : 'Pend.';
            return `<tr><td class="py-1.5 font-mono">${escapeHtml(r.fechaOrdeno)}</td><td class="py-1.5 report-muted">${escapeHtml(r.dia.slice(0, 3))}</td><td class="py-1.5 text-right">${r.vacas}</td><td class="py-1.5 text-right font-semibold">${r.leche}</td><td class="py-1.5 text-right font-semibold">${r.queso ? Number(r.queso).toFixed(3) : '—'}</td><td class="py-1.5 text-right ${r.queso && (r.leche / r.queso) > 8.3 ? 'font-bold text-[#76172C]' : 'report-muted'}">${rend}</td><td class="py-1.5 pl-3 truncate max-w-[110px]">${escapeHtml(r.responsable)}</td><td class="py-1.5 text-right font-bold">${escapeHtml(val)}</td></tr>`;
          }).join('')}</tbody>
          <tfoot><tr class="border-t-2 report-rule-dark font-black text-[11px] text-[#4A202A]"><td colspan="3" class="py-2">TOTAL CONSOLIDADO</td><td class="py-2 text-right">${d.totMilk} LT</td><td class="py-2 text-right">${d.totalCheese.toFixed(3)} Kg</td><td class="py-2 text-right">${d.avgYield.toFixed(2)}</td><td class="py-2 pl-3">Comercial</td><td class="py-2 text-right">$${d.revenue.toFixed(2)}</td></tr></tfoot>
        </table>
      </div>
      <div class="border-t report-hairline pt-3 flex justify-between text-[9.5px] report-muted"><span>Umbral óptimo de rendimiento: ≤ 8.30 LT/Kg</span><span>Agro Finca Los Olivos · 2026</span></div>
    </article>`;

  const page4 = `
    <article class="report-a4-sheet space-y-6">
      <div class="flex items-center justify-between border-b report-hairline pb-3 text-[10px] report-muted tracking-[0.12em] uppercase">
        <span>AGRO FINCA LOS OLIVOS · CENSO REBAÑO (27/11/26) Y AUDITORÍA</span><span class="font-bold text-[#1A1617]">04</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
        <div class="sm:col-span-3 report-label pt-1">Evolución Pesajes</div>
        <div class="sm:col-span-9 grid grid-cols-2 sm:grid-cols-4 gap-3 border-b report-hairline pb-4">
          ${d.weighSummary.map(w => `<div><p class="text-[10px] report-muted font-mono">${w.date}</p><p class="text-[15px] font-black">${w.milk} LT</p><p class="text-[10px] report-muted">${w.cows} vacas · ${w.avg.toFixed(2)} L/v</p></div>`).join('')}
        </div>
      </div>
      <div class="space-y-2">
        <p class="report-label">Censo Activo · Pesaje 27/11/26 (19 Vacas = 100 LT)</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-8 text-[10.5px]">
          ${d.latestCows.map(c => `<div class="flex items-center justify-between py-1.5 border-b report-hairline gap-2"><span class="truncate"><span class="font-mono report-muted mr-2">${escapeHtml(c.id)}</span><strong>${escapeHtml(c.nombre)}</strong></span><span class="shrink-0 font-bold text-[#4A202A]">${c.litros} LT</span></div>`).join('')}
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2 text-[10.5px]">
        <div class="space-y-1.5">
          <p class="report-label">Novedades y Reportes</p>
          <p class="report-muted leading-relaxed">• Secado 27/11: #22008 Bella (5 LT) y verificar #28028 vs #18028 Zamura (9 LT).</p>
          <p class="report-muted leading-relaxed">• Herrado 27/11: 10 becerros (7 hembras 6005–6011; 3 machos 6505, 6507, 6508).</p>
          <p class="report-muted leading-relaxed">• Reportes de fórmula: ${cheeseFormulaReports.length} · Solicitudes de ajuste: ${correctionRequests.length}.</p>
        </div>
        <div class="grid grid-cols-2 gap-6 items-end pt-6 text-center text-[10px] report-muted">
          <div class="border-t report-rule-dark pt-2">Operador de Campo</div>
          <div class="border-t report-rule-dark pt-2">Administración</div>
        </div>
      </div>
      <div class="border-t report-hairline pt-3 flex justify-between text-[9.5px] report-muted"><span>Documento generado automáticamente desde AgroNest Finca</span><span>04 / 04</span></div>
    </article>`;

  container.innerHTML = page1 + page2 + page3 + page4;
}

function openSaveAsPdfModal(type = 'resumen') { setPdfSaveType(type); openModal('saveAsPdfModal'); }

function setPdfSaveType(type) {
  pdfSaveState.type = type;
  const today = new Date();
  const isoDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const isRes = type === 'resumen';
  document.getElementById('pdfTypeBtnResumen').className = isRes ? 'btn-primario py-2.5 px-3 rounded-full text-[12px] font-bold cursor-pointer' : 'btn-suave py-2.5 px-3 rounded-full text-[12px] font-bold cursor-pointer';
  document.getElementById('pdfTypeBtnPlanilla').className = !isRes ? 'btn-primario py-2.5 px-3 rounded-full text-[12px] font-bold cursor-pointer' : 'btn-suave py-2.5 px-3 rounded-full text-[12px] font-bold cursor-pointer';
  document.getElementById('pdfSaveFileName').value = isRes ? `Resumen_Multipagina_Agro_Finca_Los_Olivos_${isoDate}.pdf` : `Planilla_Agro_Finca_Los_Olivos_${isoDate}.pdf`;
}

async function savePdfBlobWithSaveAsDialog(pdfBlob, rawFilename) {
  const filename = rawFilename.toLowerCase().endsWith('.pdf') ? rawFilename : `${rawFilename}.pdf`;
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({ suggestedName: filename, types: [{ description: 'Documento PDF', accept: { 'application/pdf': ['.pdf'] } }] });
      const writable = await handle.createWritable();
      await writable.write(pdfBlob);
      await writable.close();
      showToast(`Guardado como ${filename}`, 'success');
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
    }
  }
  try {
    const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
      await navigator.share({ title: filename, files: [pdfFile] });
      return true;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return false;
  }
  const blobUrl = URL.createObjectURL(pdfBlob);
  const link = document.createElement('a');
  link.href = blobUrl; link.download = filename;
  document.body.appendChild(link); link.click(); document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
  showToast(`PDF guardado: ${filename}`, 'success');
  return true;
}

function buildComprehensiveMultiPagePdf() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(), pageH = doc.internal.pageSize.getHeight(), m = 18, contentW = pageW - m * 2;
  const d = getConsolidatedReportData();
  const todayStr = new Date().toLocaleDateString('es-VE', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const actorName = appState.currentUser ? appState.currentUser.name : 'Administración';

  const drawHeader = (subtitle, pageNum) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(122, 112, 114);
    doc.text(`AGRO FINCA LOS OLIVOS  ·  ${subtitle}`, m, 14);
    doc.setFont('helvetica', 'bold'); doc.setTextColor(26, 22, 23);
    doc.text(`0${pageNum}`, pageW - m, 14, { align: 'right' });
    doc.setDrawColor(218, 212, 211); doc.setLineWidth(0.25); doc.line(m, 17, pageW - m, 17);
  };
  const drawFooter = (leftTxt, rightTxt) => {
    doc.setDrawColor(218, 212, 211); doc.setLineWidth(0.2); doc.line(m, pageH - 16, pageW - m, pageH - 16);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(122, 112, 114);
    doc.text(leftTxt, m, pageH - 11); doc.text(rightTxt, pageW - m, pageH - 11, { align: 'right' });
  };

  // Página 1
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(122, 112, 114);
  doc.text('AGRONEST FINCA', m, 16); doc.text('01 / 04', pageW - m, 16, { align: 'right' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(74, 32, 42);
  doc.text('A G R O   F I N C A   L O S   O L I V O S', pageW / 2, 108, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(122, 112, 114);
  doc.text('CONTROL LÁCTEO Y QUESERÍA', pageW / 2, 115, { align: 'center' });
  doc.setDrawColor(42, 30, 32); doc.setLineWidth(0.35); doc.line(m, 196, m + 95, 196);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13.5); doc.setTextColor(26, 22, 23);
  doc.text('Resumen Multipágina de Producción Mensual y Semanal', m, 205);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(122, 112, 114);
  doc.text(`2026  ·  Ciclo Auditado (23 Oct – 27 Nov)  ·  ${cheeseRecords.length} Jornadas`, m, 212);
  drawFooter(`Emitido: ${todayStr}  ·  Responsable: ${actorName}`, 'Agro Finca Los Olivos');

  // Página 2
  doc.addPage();
  drawHeader('BALANCE MENSUAL Y ESTADÍSTICA', 2);
  const colL = m, colR = m + 42, colRW = contentW - 42;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(74, 32, 42);
  doc.text('RESUMEN DEL CICLO', colL, 28);
  doc.autoTable({
    startY: 24, margin: { left: colR, right: m },
    head: [['Leche Total', 'Queso Comercial', 'Rendimiento Prom.', 'Utilidad Neta Est.']],
    body: [[`${d.totMilk.toLocaleString('es-VE')} LT`, `${d.commCheese.toFixed(2)} Kg`, `${d.avgYield.toFixed(2)} LT/Kg`, `$${d.netProfit.toFixed(2)} USD`]],
    theme: 'plain',
    headStyles: { textColor: [122, 112, 114], fontSize: 7.5, fontStyle: 'bold' },
    bodyStyles: { textColor: [26, 22, 23], fontSize: 11, fontStyle: 'bold' }
  });
  let y = doc.lastAutoTable.finalY + 9;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(74, 32, 42);
  doc.text('ESTADÍSTICA SEMANAL', colL, y);
  const maxMilk = Math.max(...d.weeks.map(w => w.milk), 600);
  d.weeks.forEach((w, idx) => {
    const rowY = y - 2 + idx * 9.5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.2); doc.setTextColor(26, 22, 23);
    doc.text(`${w.short} (${w.days}/7)`, colR, rowY + 3);
    const barX = colR + 28, barMaxW = colRW - 68;
    doc.setFillColor(241, 223, 221); doc.rect(barX, rowY, barMaxW, 3.6, 'F');
    doc.setFillColor(74, 32, 42); doc.rect(barX, rowY, Math.max(4, (w.milk / maxMilk) * barMaxW), 3.6, 'F');
    doc.text(`${w.milk} LT`, pageW - m - 20, rowY + 3, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setTextColor(122, 112, 114);
    doc.text(`${w.cheese.toFixed(1)} Kg`, pageW - m, rowY + 3, { align: 'right' });
  });
  y += d.weeks.length * 9.5 + 14;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(74, 32, 42);
  doc.text('DESPACHO Y CAJA', colL, y);
  doc.autoTable({
    startY: y - 4, margin: { left: colR, right: m },
    head: [['Responsable', 'Lotes', 'Queso (Kg)', 'Valor (USD)']],
    body: d.dispatch.map(([name, info]) => [name, String(info.lotes), info.kg.toFixed(3), name === 'Consumo Finca' ? 'Interno' : `$${(info.kg * appState.cheesePriceUSD).toFixed(2)}`]),
    theme: 'plain',
    styles: { fontSize: 8.5, cellPadding: 2.2, lineColor: [223, 217, 216], lineWidth: { bottom: 0.2 } },
    headStyles: { textColor: [122, 112, 114], fontStyle: 'bold', lineColor: [42, 30, 32], lineWidth: { bottom: 0.45 } },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right', fontStyle: 'bold' } }
  });
  drawFooter(`Precio ref.: $${appState.cheesePriceUSD.toFixed(2)} USD/Kg · Consumo finca: ${d.intCheese.toFixed(2)} Kg`, 'Agro Finca Los Olivos · 2026');

  // Página 3
  doc.addPage();
  drawHeader(`REGISTRO DIARIO DE QUESERÍA (${cheeseRecords.length} JORNADAS)`, 3);
  doc.autoTable({
    startY: 23, margin: { left: m, right: m },
    head: [['Fecha', 'Día', 'Vacas', 'Leche LT', 'Queso Kg', 'Rend.', 'Responsable', 'Valor USD']],
    body: cheeseRecords.map(r => {
      const rend = r.queso ? (r.leche / r.queso).toFixed(2) : '—';
      const val = r.isInternalConsumption ? 'Consumo' : r.queso ? `$${(r.queso * appState.cheesePriceUSD).toFixed(2)}` : 'Pend.';
      return [r.fechaOrdeno, r.dia.slice(0, 3), String(r.vacas), String(r.leche), r.queso ? Number(r.queso).toFixed(3) : '—', rend, r.responsable, val];
    }),
    foot: [['TOTAL', '', '', `${d.totMilk} LT`, d.totalCheese.toFixed(3), d.avgYield.toFixed(2), 'Comercial', `$${d.revenue.toFixed(2)}`]],
    theme: 'plain',
    styles: { fontSize: 7.4, cellPadding: 1.7, textColor: [26, 22, 23], lineColor: [223, 217, 216], lineWidth: { bottom: 0.18 } },
    headStyles: { textColor: [122, 112, 114], fontStyle: 'bold', lineColor: [42, 30, 32], lineWidth: { bottom: 0.45 } },
    footStyles: { textColor: [74, 32, 42], fontStyle: 'bold', lineColor: [42, 30, 32], lineWidth: { top: 0.5 } }
  });
  drawFooter('Umbral óptimo de rendimiento: <= 8.30 LT/Kg', 'Agro Finca Los Olivos · 2026');

  // Página 4
  doc.addPage();
  drawHeader('CENSO REBAÑO (27/11/26) Y AUDITORÍA', 4);
  doc.autoTable({
    startY: 26, margin: { left: m, right: m },
    head: [['Fecha Pesaje', 'Vacas Pesadas', 'Leche Total (LT)', 'Promedio LT/Vaca']],
    body: d.weighSummary.map(w => [w.date, String(w.cows), `${w.milk} LT`, `${w.avg.toFixed(2)} LT`]),
    theme: 'plain',
    styles: { fontSize: 8.2, cellPadding: 2, lineColor: [223, 217, 216], lineWidth: { bottom: 0.2 } },
    headStyles: { textColor: [122, 112, 114], fontStyle: 'bold', lineColor: [42, 30, 32], lineWidth: { bottom: 0.4 } }
  });
  const half = Math.ceil(d.latestCows.length / 2);
  const twoColRows = [];
  for (let i = 0; i < half; i++) {
    const L = d.latestCows[i], R = d.latestCows[i + half];
    twoColRows.push([L ? L.id : '', L ? L.nombre : '', L ? `${L.litros} LT` : '', '', R ? R.id : '', R ? R.nombre : '', R ? `${R.litros} LT` : '']);
  }
  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 10, margin: { left: m, right: m },
    head: [['Arete', 'Nombre', 'Leche', '', 'Arete', 'Nombre', 'Leche']],
    body: twoColRows, theme: 'plain',
    styles: { fontSize: 8, cellPadding: 1.9, lineColor: [223, 217, 216], lineWidth: { bottom: 0.18 } },
    headStyles: { textColor: [122, 112, 114], fontStyle: 'bold', lineColor: [42, 30, 32], lineWidth: { bottom: 0.4 } }
  });
  const sigY = pageH - 34;
  doc.setDrawColor(42, 30, 32); doc.setLineWidth(0.3);
  doc.line(m, sigY, m + 72, sigY); doc.line(pageW - m - 72, sigY, pageW - m, sigY);
  doc.setFontSize(8); doc.setTextColor(122, 112, 114);
  doc.text('Operador de Campo', m + 36, sigY + 5, { align: 'center' });
  doc.text('Administración / Verificación', pageW - m - 36, sigY + 5, { align: 'center' });
  drawFooter('Documento generado automáticamente desde AgroNest Finca', '04 / 04');
  return doc.output('blob');
}

async function downloadPlanillaPDF(customFileName = '') {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(), m = 13;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  doc.text('Planilla Diaria de Ordeño, Quesería y Pesaje', m, 20);
  doc.autoTable({
    startY: 28, margin: { left: m, right: m },
    head: [['Día', 'Fecha', 'Vacas', 'Litros', 'Queso (Kg)', 'Salida', 'Responsable']],
    body: ['Viernes', 'Sábado', 'Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves'].map(d => [d, '', '', '', '', '', '']),
    theme: 'grid', styles: { fontSize: 8.5, minCellHeight: 9 }
  });
  const cows = cowWeighingsByDate['27/11/26'] || [];
  const half = Math.ceil(cows.length / 2);
  const cowRows = [];
  for (let i = 0; i < half; i++) {
    const L = cows[i], R = cows[i + half];
    cowRows.push([L ? `${i + 1}. [${L.id}] ${L.nombre}` : '', '', R ? `${i + half + 1}. [${R.id}] ${R.nombre}` : '', '']);
  }
  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 8, margin: { left: m, right: m },
    head: [['Arete y Nombre', 'Litros / Obs.', 'Arete y Nombre', 'Litros / Obs.']],
    body: cowRows, theme: 'grid', styles: { fontSize: 8, minCellHeight: 8 }
  });
  await savePdfBlobWithSaveAsDialog(doc.output('blob'), customFileName || 'Planilla_Agro_Finca_Los_Olivos.pdf');
}

async function executeSaveAsPdf() {
  const rawName = (document.getElementById('pdfSaveFileName')?.value || 'Resumen_Multipagina.pdf').trim();
  if (!window.jspdf || !window.jspdf.jsPDF) { showToast('Librería PDF cargando, intenta en un segundo.', 'warning'); return; }
  closeModal('saveAsPdfModal');
  if (pdfSaveState.type === 'planilla') await downloadPlanillaPDF(rawName);
  else await savePdfBlobWithSaveAsDialog(buildComprehensiveMultiPagePdf(), rawName);
}

// ============================================================================
// 11. EFECTO CINÉTICO AUTO-PAUSABLE (SOLO ESCRITORIO), PALETAS Y ARRANQUE
// ============================================================================
function initKineticCursorMotion() {
  const isTouchOrNarrow = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768 || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (isTouchOrNarrow) return;

  let rafId = null;
  const st = { active: false, overInput: false, tx: window.innerWidth * 0.5, ty: window.innerHeight * 0.5, cx: window.innerWidth * 0.5, cy: window.innerHeight * 0.5, aX: 0, aY: 0, bX: 0, bY: 0 };
  const interactiveSelector = 'input, textarea, select, button, a, label, [role="button"]';

  function schedule() {
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  window.addEventListener('pointermove', (e) => {
    st.tx = e.clientX; st.ty = e.clientY;
    st.overInput = Boolean(e.target?.closest?.(interactiveSelector));
    st.active = true;
    schedule();
  }, { passive: true });

  window.addEventListener('pointerleave', () => { st.active = false; schedule(); }, { passive: true });

  function tick() {
    rafId = null;
    const w = window.innerWidth || 1280, h = window.innerHeight || 720;
    st.cx += (st.tx - st.cx) * 0.10;
    st.cy += (st.ty - st.cy) * 0.10;
    const strength = (st.active && !st.overInput) ? 1 : 0.2;
    const dxA = (w * 0.36) - st.cx, dyA = (h * 0.35) - st.cy, dA = Math.max(90, Math.hypot(dxA, dyA));
    const goalAX = (dxA / dA) * Math.min(100, 24000 / dA) * strength;
    const goalAY = (dyA / dA) * Math.min(100, 24000 / dA) * strength;
    const dxB = (w * 0.62) - st.cx, dyB = (h * 0.48) - st.cy, dB = Math.max(90, Math.hypot(dxB, dyB));
    const goalBX = (dxB / dB) * Math.min(110, 26000 / dB) * strength;
    const goalBY = (dyB / dB) * Math.min(110, 26000 / dB) * strength;

    st.aX += (goalAX - st.aX) * 0.08; st.aY += (goalAY - st.aY) * 0.08;
    st.bX += (goalBX - st.bX) * 0.08; st.bY += (goalBY - st.bY) * 0.08;

    const tfA = `translate3d(${st.aX.toFixed(1)}px, ${st.aY.toFixed(1)}px, 0)`;
    const tfB = `translate3d(${st.bX.toFixed(1)}px, ${st.bY.toFixed(1)}px, 0)`;
    const wA = document.getElementById('kineticWrapA'), wB = document.getElementById('kineticWrapB');
    const lA = document.getElementById('loginCircleA'), lB = document.getElementById('loginCircleB');
    if (wA) wA.style.transform = tfA; if (wB) wB.style.transform = tfB;
    if (lA) lA.style.transform = tfA; if (lB) lB.style.transform = tfB;

    const veilOp = (st.active && !st.overInput) ? '1' : '0';
    ['cursorClearVeil', 'loginCursorVeil'].forEach(id => {
      const v = document.getElementById(id);
      if (v) { v.style.setProperty('--mx', `${st.cx.toFixed(1)}px`); v.style.setProperty('--my', `${st.cy.toFixed(1)}px`); v.style.opacity = veilOp; }
    });

    // Auto-dormir al estabilizarse (0% CPU en reposo)
    const delta = Math.abs(st.tx - st.cx) + Math.abs(st.ty - st.cy) + Math.abs(goalAX - st.aX) + Math.abs(goalAY - st.aY);
    if (delta > 0.35) schedule();
  }
}

function detectDeviceProfile() {
  const isNarrow = window.innerWidth < 768;
  const mode = isNarrow ? 'mobile' : 'desktop';
  document.documentElement.setAttribute('data-device', mode);
  const readout = document.getElementById('deviceModeReadout');
  if (readout) readout.textContent = mode === 'mobile' ? 'Dispositivo detectado: Celular (optimizado)' : 'Dispositivo detectado: Escritorio';
}

function applyPalettePreset(palKey) {
  document.documentElement.setAttribute('data-palette', palKey);
  document.querySelectorAll('.style-pal-btn').forEach(btn => {
    btn.className = btn.dataset.palOpt === palKey
      ? 'style-pal-btn btn-primario py-2.5 px-3 rounded-full text-[11.5px] font-bold flex items-center gap-2 cursor-pointer'
      : 'style-pal-btn btn-suave py-2.5 px-3 rounded-full text-[11.5px] font-bold flex items-center gap-2 cursor-pointer';
  });
  try { localStorage.setItem('agronest_palette_v1', palKey); } catch (_) {}
}

function initCookieConsentBanner() {
  try {
    if (!localStorage.getItem('agronest_cookie_consent_v1')) {
      document.getElementById('cookieConsentBanner')?.classList.remove('hidden');
    }
  } catch (_) {}
}

function handleCookieConsent(level) {
  try { localStorage.setItem('agronest_cookie_consent_v1', level); } catch (_) {}
  document.getElementById('cookieConsentBanner')?.classList.add('hidden');
  showToast(level === 'accepted' ? 'Cookies aceptadas.' : 'Solo cookies esenciales activas.', 'info');
}

function renderAll(includeCharts = true) {
  renderOverview();
  if (includeCharts || appState.activeTab === 'mensual') renderMonthlySummary();
  if (includeCharts || appState.activeTab === 'queseria') renderFullQueseriaView();
  if (includeCharts || appState.activeTab === 'rebano') renderHerdTable();
  renderCorrectionsView();
  renderAuditLog();
  renderSecurityPanel();
  renderUsersDirectory();
  renderUserActivityMonitor();
  renderDiscrepancyInbox();
  renderContingencyPreview();
  renderMultiPagePreview();
  populateCorrectionSelect();
  refreshIcons();
}

async function initApp() {
  let savedTheme = 'dark';
  try { savedTheme = localStorage.getItem('agronest_theme_v2') || 'dark'; } catch (_) {}
  applyTheme(savedTheme === 'dark');

  try {
    const sp = localStorage.getItem('agronest_palette_v1');
    if (sp) applyPalettePreset(sp);
  } catch (_) {}

  osSelectCheese('llanero');
  detectDeviceProfile();
  window.addEventListener('resize', detectDeviceProfile, { passive: true });
  initKineticCursorMotion();
  initCookieConsentBanner();
  refreshIcons();

  // Verificar si el servidor backend está disponible y restaurar sesión activa automáticamente
  if (window.location.protocol === 'file:') {
    document.getElementById('backendOfflineBanner')?.classList.remove('hidden');
    return;
  }

  try {
    const health = await apiFetch('/api/health');
    if (!health.ok) {
      document.getElementById('backendOfflineBanner')?.classList.remove('hidden');
      return;
    }
    if (health.data?.geminiModel) appState.geminiModel = health.data.geminiModel;

    const sess = await apiFetch('/api/auth/session');
    if (sess.ok && sess.data?.user) {
      appState.currentUser = sess.data.user;
      appState.csrfToken = sess.data.csrfToken;
      await loadBootstrapData();
      document.getElementById('loginScreen').classList.add('hidden');
      enterAppForUser(appState.currentUser);
      return;
    }

    // Si no hay sesión, verificar bloqueo temporal en servidor para el temporizador de inicio
    await syncLockoutStatusFromServer();
  } catch (_) {
    document.getElementById('backendOfflineBanner')?.classList.remove('hidden');
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp);
else initApp();
