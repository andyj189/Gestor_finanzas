const loginTab = document.getElementById('loginTab');
const registerTab = document.getElementById('registerTab');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const loginMessage = document.getElementById('loginMessage');
const backendStatus = document.getElementById('backendStatus');
let backendCheckInProgress = false;

async function checkBackendStatus() {
  if (!backendStatus || backendCheckInProgress) return;
  backendCheckInProgress = true;
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch('http://127.0.0.1:8000/health', {
      signal: controller.signal,
      cache: 'no-store',
    });
    if (response.status === 503) {
      backendStatus.textContent = 'Base de datos no disponible';
      backendStatus.className = 'small text-danger mb-3';
      return;
    }
    if (!response.ok) throw new Error('Respuesta inválida');

    const health = await response.json();
    if (health.database !== 'connected') throw new Error('Base de datos no confirmada');
    backendStatus.textContent = 'Servidor y base de datos conectados';
    backendStatus.className = 'small text-success mb-3';
  } catch (error) {
    backendStatus.textContent = 'No se pudo verificar el servidor o la base de datos';
    backendStatus.className = 'small text-danger mb-3';
  } finally {
    window.clearTimeout(timeoutId);
    backendCheckInProgress = false;
  }
}

checkBackendStatus();
window.setInterval(checkBackendStatus, 15000);
window.addEventListener('online', checkBackendStatus);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkBackendStatus();
});

function showMessage(element, message, type = 'success') {
  element.className = `alert alert-${type} py-2 mb-3`;
  element.textContent = message;
}

function switchTab(tab) {
  const isLogin = tab === 'login';

  loginForm.classList.toggle('d-none', !isLogin);
  registerForm.classList.toggle('d-none', isLogin);

  loginTab.classList.toggle('btn-primary', isLogin);
  loginTab.classList.toggle('btn-outline-primary', !isLogin);
  registerTab.classList.toggle('btn-primary', !isLogin);
  registerTab.classList.toggle('btn-outline-primary', isLogin);

  loginMessage.textContent = '';
  loginMessage.className = '';
}

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function registerUser(event) {
  event.preventDefault();

  const name = document.getElementById('registerName').value.trim();
  const email = document.getElementById('registerEmail').value.trim();
  const password = document.getElementById('registerPassword').value;
  const confirmPassword = document.getElementById('registerConfirmPassword').value;

  if (!name || !email || !password || !confirmPassword) {
    showMessage(loginMessage, 'Completa todos los campos para continuar.', 'danger');
    return;
  }

  if (!validateEmail(email)) {
    showMessage(loginMessage, 'El correo electrónico no es válido.', 'danger');
    return;
  }

  if (password.length < 8) {
    showMessage(loginMessage, 'La contraseña debe tener al menos 8 caracteres.', 'danger');
    return;
  }

  if (password !== confirmPassword) {
    showMessage(loginMessage, 'Las contraseñas no coinciden.', 'danger');
    return;
  }

  const submitButton = registerForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Creando cuenta...';
  try {
    await registerUserApi({ name, email, password });
    registerForm.reset();
    switchTab('login');
    showMessage(loginMessage, 'Cuenta creada correctamente. Ya puedes iniciar sesión.', 'success');
  } catch (error) {
    showMessage(loginMessage, error.message, 'danger');
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = '<i class="bi bi-person-plus"></i> Crear cuenta';
  }
}

async function handleLogin(event) {
  event.preventDefault();

  const email = document.getElementById('loginIdentifier').value.trim();
  const password = document.getElementById('loginPassword').value;

  if (!email || !password) {
    showMessage(loginMessage, 'Ingresa tu correo electrónico y contraseña.', 'danger');
    return;
  }

  if (!validateEmail(email)) {
    showMessage(loginMessage, 'El correo electrónico no es válido.', 'danger');
    return;
  }

  const submitButton = loginForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Iniciando sesión...';
  try {
    const token = await loginUserApi({ email, password });
    setAuthToken(token.access_token);

    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
    window.location.href = 'Dashboard.html';
  } catch (error) {
    clearAuthToken();
    showMessage(loginMessage, error.message, 'danger');
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = '<i class="bi bi-box-arrow-in-right"></i> Iniciar Sesión';
  }
}

if (loginTab && registerTab) {
  loginTab.addEventListener('click', () => switchTab('login'));
  registerTab.addEventListener('click', () => switchTab('register'));
}

if (loginForm) {
  loginForm.addEventListener('submit', handleLogin);
}

if (registerForm) {
  registerForm.addEventListener('submit', registerUser);
}

async function checkExistingSession() {
  if (!getAuthToken()) {
    return;
  }

  try {
    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
    window.location.href = 'Dashboard.html';
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
  }
}

checkExistingSession();
