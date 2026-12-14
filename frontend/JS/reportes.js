document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  const periodSelect = document.getElementById('reportPeriod');
  const customRange = document.getElementById('reportCustomRange');
  const dateFromInput = document.getElementById('reportDateFrom');
  const dateToInput = document.getElementById('reportDateTo');
  const categoryContainer = document.getElementById('reportExpenseCategories');
  const evolutionContainer = document.getElementById('reportEvolution');
  const goalsContainer = document.getElementById('reportGoals');
  const status = document.getElementById('reportStatus');
  const downloadButtons = [
    document.getElementById('downloadExcel'),
    document.getElementById('downloadPdf'),
  ];
  let refreshTimer;
  let requestNumber = 0;
  let isDownloading = false;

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
      case 'custom':
        if (!dateFromInput.value || !dateToInput.value) {
          throw new Error('Selecciona ambas fechas para consultar el rango personalizado.');
        }
        if (dateFromInput.value > dateToInput.value) {
          throw new Error('La fecha inicial no puede ser posterior a la fecha final.');
        }
        return {
          date_from: dateFromInput.value,
          date_to: dateToInput.value,
          period: 'custom',
        };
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

  function showEmpty(container, message) {
    const empty = document.createElement('p');
    empty.className = 'report-empty';
    empty.textContent = message;
    container.replaceChildren(empty);
  }

  function renderCategoryBreakdown(items) {
    categoryContainer.replaceChildren();
    if (items.length === 0) {
      showEmpty(categoryContainer, 'No hay gastos para este periodo.');
      return;
    }

    const total = items.reduce((sum, item) => sum + Number(item.total), 0);
    items.forEach((item) => {
      const amount = Number(item.total);
      const row = document.createElement('article');
      row.className = 'report-category-item';
      const heading = document.createElement('div');
      heading.className = 'report-row-heading';
      const name = document.createElement('span');
      name.textContent = item.name;
      const value = document.createElement('strong');
      value.textContent = formatMoney(amount);
      heading.append(name, value);

      const track = document.createElement('div');
      track.className = 'report-category-track';
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-label', `${item.name}, ${formatMoney(amount)}`);
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', '100');
      const bar = document.createElement('span');
      bar.style.width = `${total > 0 ? (amount / total) * 100 : 0}%`;
      if (item.color) bar.style.backgroundColor = item.color;
      track.appendChild(bar);
      row.append(heading, track);
      categoryContainer.appendChild(row);
    });
  }

  function renderEvolution(items) {
    evolutionContainer.replaceChildren();
    if (items.length === 0) {
      showEmpty(evolutionContainer, 'No hay movimientos para mostrar.');
      return;
    }

    const maxValue = Math.max(
      1,
      ...items.flatMap((item) => [Number(item.ingreso), Number(item.gasto)]),
    );
    items.forEach((item) => {
      const row = document.createElement('article');
      row.className = 'report-evolution-item';
      const heading = document.createElement('div');
      heading.className = 'report-evolution-heading';
      const month = document.createElement('span');
      month.textContent = item.period;
      const balance = document.createElement('strong');
      balance.textContent = `Balance ${formatMoney(Number(item.balance))}`;
      heading.append(month, balance);

      const bars = document.createElement('div');
      [
        ['Ingresos', Number(item.ingreso), 'is-income'],
        ['Gastos', Number(item.gasto), 'is-expense'],
      ].forEach(([label, amount, className]) => {
        const line = document.createElement('div');
        line.className = `report-evolution-line ${className}`;
        const track = document.createElement('div');
        track.className = `report-evolution-track ${className}`;
        const bar = document.createElement('span');
        bar.style.width = `${Math.max((amount / maxValue) * 100, amount > 0 ? 2 : 0)}%`;
        track.appendChild(bar);
        const value = document.createElement('small');
        value.textContent = `${label}: ${formatMoney(amount)}`;
        line.append(track, value);
        bars.appendChild(line);
      });

      row.append(heading, bars);
      evolutionContainer.appendChild(row);
    });
  }

  function renderGoals(goals) {
    goalsContainer.replaceChildren();
    if (goals.length === 0) {
      showEmpty(goalsContainer, 'Todavía no tienes metas. Crea una y sigue aquí su avance.');
      return;
    }

    goals.forEach((goal) => {
      const percentage = Math.min(Number(goal.progress_percentage) || 0, 100);
      const item = document.createElement('article');
      item.className = 'report-goal-item';

      const heading = document.createElement('div');
      heading.className = 'report-goal-heading';
      const name = document.createElement('span');
      name.textContent = goal.name;
      const progressValue = document.createElement('strong');
      progressValue.textContent = `${percentage.toFixed(0)}%`;
      heading.append(name, progressValue);

      const track = document.createElement('div');
      track.className = 'report-goal-track';
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-label', `Avance de ${goal.name}`);
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', '100');
      track.setAttribute('aria-valuenow', String(percentage));
      const bar = document.createElement('span');
      bar.style.width = `${percentage}%`;
      track.appendChild(bar);

      const meta = document.createElement('div');
      meta.className = 'report-goal-meta';
      const amounts = document.createElement('span');
      amounts.textContent = `${formatMoney(Number(goal.current_amount))} de ${formatMoney(Number(goal.target_amount))}`;
      const state = document.createElement('span');
      state.textContent = goal.completed ? 'Completada' : 'En progreso';
      meta.append(amounts, state);

      item.append(heading, track, meta);
      goalsContainer.appendChild(item);
    });
  }

  function handleAuthFailure(error) {
    if (error.status !== 401 && error.status !== 403) return false;
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
    return true;
  }

  async function loadReport() {
    const currentRequest = ++requestNumber;
    status.textContent = 'Actualizando reporte...';
    document.querySelector('.report-shell')?.setAttribute('aria-busy', 'true');
    try {
      const [summaryResult, goalsResult] = await Promise.allSettled([
        getDashboardSummaryApi(periodDates()),
        getGoalsApi(),
      ]);
      if (currentRequest !== requestNumber) return;
      if (summaryResult.status === 'rejected') throw summaryResult.reason;

      const summary = summaryResult.value;
      setText('reportIngresos', formatMoney(Number(summary.totals.income)));
      setText('reportGastos', formatMoney(Number(summary.totals.expense)));
      setText('reportSaldo', formatMoney(Number(summary.totals.balance)));
      setText('reportAhorro', formatMoney(Number(summary.allocation.savings)));
      setText('reportPeriodLabel', `Periodo: ${summary.period.from} al ${summary.period.to}`);
      renderCategoryBreakdown(summary.expenses_by_category);
      renderEvolution(summary.evolution);

      if (goalsResult.status === 'fulfilled') {
        renderGoals(goalsResult.value);
      } else {
        if (handleAuthFailure(goalsResult.reason)) return;
        showEmpty(goalsContainer, `No se pudieron cargar las metas: ${goalsResult.reason.message}`);
        showAppToast(goalsResult.reason.message, 'error');
      }

      status.textContent = `Actualizado ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
    } catch (error) {
      if (currentRequest !== requestNumber || handleAuthFailure(error)) return;
      status.textContent = `No se pudo actualizar el reporte: ${error.message}`;
      showAppToast(error.message, 'error');
    } finally {
      if (currentRequest === requestNumber) {
        document.querySelector('.report-shell')?.setAttribute('aria-busy', 'false');
      }
    }
  }

  function scheduleRefresh() {
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(loadReport, 250);
  }

  async function downloadReport(format, button) {
    if (isDownloading) return;
    isDownloading = true;
    downloadButtons.forEach((downloadButton) => {
      downloadButton.disabled = true;
    });
    status.textContent = `Preparando reporte ${format === 'excel' ? 'Excel' : 'PDF'}...`;
    try {
      const filename = await downloadReportApi(format, periodDates());
      status.textContent = `Descarga iniciada: ${filename}`;
    } catch (error) {
      if (!handleAuthFailure(error)) {
        status.textContent = `No se pudo descargar el reporte: ${error.message}`;
        showAppToast(error.message, 'error');
      }
    } finally {
      isDownloading = false;
      downloadButtons.forEach((downloadButton) => {
        downloadButton.disabled = false;
      });
      button.blur();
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

  periodSelect.addEventListener('change', () => {
    const isCustom = periodSelect.value === 'custom';
    customRange.classList.toggle('is-visible', isCustom);
    if (isCustom) {
      const today = new Date();
      const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
      if (!dateFromInput.value) dateFromInput.value = localDateString(monthStart);
      if (!dateToInput.value) dateToInput.value = localDateString(today);
      return;
    }
    loadReport();
  });
  document.getElementById('reportApplyRange').addEventListener('click', loadReport);
  document.getElementById('reportRefresh').addEventListener('click', loadReport);
  document.getElementById('downloadExcel').addEventListener('click', (event) => {
    downloadReport('excel', event.currentTarget);
  });
  document.getElementById('downloadPdf').addEventListener('click', (event) => {
    downloadReport('pdf', event.currentTarget);
  });
  window.addEventListener('financeflow:transactions-changed', scheduleRefresh);
  window.addEventListener('financeflow:goals-changed', scheduleRefresh);
  window.addEventListener('focus', scheduleRefresh);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleRefresh();
  });
  if (typeof BroadcastChannel !== 'undefined') {
    ['transactions', 'goals'].forEach((eventName) => {
      const channel = new BroadcastChannel(`financeflow-${eventName}`);
      channel.addEventListener('message', scheduleRefresh);
    });
  }
  await loadReport();
});
