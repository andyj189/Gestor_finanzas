const loginTab = document.getElementById('loginTab');
const registerTab = document.getElementById('registerTab');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const loginMessage = document.getElementById('loginMessage');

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

  try {
    await registerUserApi({ name, email, password });
    registerForm.reset();
    switchTab('login');
    showMessage(loginMessage, 'Cuenta creada correctamente. Ya puedes iniciar sesión.', 'success');
  } catch (error) {
    showMessage(loginMessage, error.message, 'danger');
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

  try {
    const token = await loginUserApi({ email, password });
    setAuthToken(token.access_token);

    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
    window.location.href = 'Dashboard.html';
  } catch (error) {
    clearAuthToken();
    showMessage(loginMessage, error.message, 'danger');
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
