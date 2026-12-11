document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  let user;
  try {
    user = await getCurrentProfileApi();
    setCurrentUser(user);
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
    return;
  }

  async function updateDashboardValues() {
    try {
      const summary = await getDashboardSummaryApi();
      const patrimonio = document.getElementById('dashboardPatrimonio');
      const ingresos = document.getElementById('dashboardIngresos');
      const gastos = document.getElementById('dashboardGastos');
      const ahorro = document.getElementById('dashboardAhorro');
      const saldoActual = document.getElementById('dashboardSaldoActual');

      if (patrimonio) patrimonio.textContent = formatMoney(Number(summary.totals.balance));
      if (ingresos) ingresos.textContent = formatMoney(Number(summary.totals.income));
      if (gastos) gastos.textContent = formatMoney(Number(summary.totals.expense));
      if (ahorro) ahorro.textContent = formatMoney(0);
      if (saldoActual) saldoActual.textContent = formatMoney(Number(summary.totals.balance));
    } catch (error) {
      console.error(error);
    }
  }

  window.updateDashboardValues = updateDashboardValues;

  const toggle = document.getElementById('menuToggle');
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');

  function updateToggleIcon() {
    if (!toggle || !sidebar) return;
    const icon = toggle.querySelector('i');
    if (!icon) return;
    if (sidebar.classList.contains('active')) {
      icon.classList.remove('bi-list');
      icon.classList.add('bi-x');
      toggle.setAttribute('aria-label', 'Cerrar menú');
    } else {
      icon.classList.remove('bi-x');
      icon.classList.add('bi-list');
      toggle.setAttribute('aria-label', 'Abrir menú');
    }
  }

  toggle?.addEventListener('click', () => {
    sidebar.classList.toggle('active');
    updateToggleIcon();
  });

  overlay?.addEventListener('click', () => {
    sidebar.classList.remove('active');
    updateToggleIcon();
  });

  const dashboardHeader = document.querySelector('.topbar h2');
  const dashboardUser = document.getElementById('dashboardUserName');

  if (dashboardHeader) {
    dashboardHeader.textContent = `Buenas noches, ${user.name.split(' ')[0]} 👋`;
  }

  if (dashboardUser) {
    dashboardUser.textContent = user.name;
  }

  await updateDashboardValues();

  const logoutButton = document.querySelector('.logout');
  logoutButton?.addEventListener('click', () => {
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
  });
});
