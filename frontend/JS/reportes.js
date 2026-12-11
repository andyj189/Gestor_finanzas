document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  try {
    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
    const summary = await getDashboardSummaryApi();

    document.getElementById('reportIngresos').textContent = formatMoney(Number(summary.totals.income));
    document.getElementById('reportGastos').textContent = formatMoney(Number(summary.totals.expense));
    document.getElementById('reportAhorro').textContent = formatMoney(0);
    document.getElementById('reportSaldo').textContent = formatMoney(Number(summary.totals.balance));
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
  }
});
