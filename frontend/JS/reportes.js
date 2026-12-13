document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  const periodSelect = document.getElementById('reportPeriod');
  const expenseContainer = document.getElementById('reportExpenseCategories');
  const evolutionContainer = document.getElementById('reportEvolution');

  function localDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function periodDates() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let start = today;
    switch (periodSelect.value) {
      case 'today':
        break;
      case 'week':
        start = new Date(today);
        start.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        break;
      case 'three-months':
        start = new Date(today.getFullYear(), today.getMonth() - 2, 1);
        break;
      case 'year':
        start = new Date(today.getFullYear(), 0, 1);
        break;
      case 'month':
      default:
        start = new Date(today.getFullYear(), today.getMonth(), 1);
    }
    return {
      date_from: localDateString(start),
      date_to: localDateString(today),
      period: periodSelect.value,
    };
  }

  function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  }

  function renderCategoryBreakdown(items) {
    if (!items.length) {
      expenseContainer.innerHTML = '<p class="dashboard-empty">No hay gastos en este periodo.</p>';
      return;
    }
    const total = items.reduce((sum, item) => sum + Number(item.total), 0);
    expenseContainer.innerHTML = `
      <div class="dashboard-chart-legend">
        ${items.map((item) => `
          <div class="d-flex justify-content-between align-items-center py-2 border-bottom">
            <span><span class="d-inline-block rounded-circle me-2" style="width:10px;height:10px;background:${item.color || '#087f72'}"></span>${escapeHTML(item.name)}</span>
            <strong>${formatMoney(Number(item.total))}</strong>
          </div>
        `).join('')}
      </div>
      <p class="dashboard-chart-caption mt-3">Total gastado: ${formatMoney(total)}</p>
    `;
  }

  function renderEvolution(items) {
    if (!items.length) {
      evolutionContainer.innerHTML = '<p class="dashboard-empty">No hay datos para este periodo.</p>';
      return;
    }
    evolutionContainer.innerHTML = items.map((item) => `
      <div class="d-flex justify-content-between align-items-center py-2 border-bottom">
        <span>${item.period}</span>
        <div class="text-end">
          <strong>${formatMoney(Number(item.balance))}</strong>
          <small class="d-block text-muted">Ingresos ${formatMoney(Number(item.ingreso))} · Gastos ${formatMoney(Number(item.gasto))}</small>
        </div>
      </div>
    `).join('');
  }

  async function loadReport() {
    try {
      const [summary, goals] = await Promise.all([
        getDashboardSummaryApi(periodDates()),
        getGoalsApi(),
      ]);
      setText('reportIngresos', formatMoney(Number(summary.totals.income)));
      setText('reportGastos', formatMoney(Number(summary.totals.expense)));
      setText('reportSaldo', formatMoney(Number(summary.available_balance)));
      const savings = goals.reduce(
        (sum, goal) => sum + Number(goal.current_amount),
        0,
      );
      setText('reportAhorro', formatMoney(savings));
      renderCategoryBreakdown(summary.expenses_by_category);
      renderEvolution(summary.evolution);
    } catch (error) {
      showAppToast(error.message, 'error');
      if (error.status === 401 || error.status === 403) {
        clearAuthToken();
        clearCurrentUser();
        window.location.href = 'login.html';
      }
    }
  }

  try {
    await getCurrentProfileApi();
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
    return;
  }

  periodSelect.addEventListener('change', loadReport);
  window.addEventListener('financeflow:transactions-changed', loadReport);
  window.addEventListener('financeflow:goals-changed', loadReport);
  await loadReport();
});
