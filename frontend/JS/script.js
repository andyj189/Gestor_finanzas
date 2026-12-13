document.addEventListener('DOMContentLoaded', async () => {
  const periodSelect = document.getElementById('dashboardPeriod');
  const customRange = document.getElementById('dashboardCustomRange');
  const dateFromInput = document.getElementById('dashboardDateFrom');
  const dateToInput = document.getElementById('dashboardDateTo');
  const status = document.getElementById('dashboardStatus');
  const recentRows = document.getElementById('dashboardRecentRows');
  let categoryNames = new Map();
  let isLoading = false;
  let refreshQueued = false;
  let refreshTimer;

  function localDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function showTableMessage(message) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 5;
    cell.className = 'dashboard-empty';
    cell.textContent = message;
    row.appendChild(cell);
    recentRows.replaceChildren(row);
  }

  function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  }

  function periodDates() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = localDateString(today);
    let startDate = today;

    switch (periodSelect.value) {
      case 'today':
        break;
      case 'week': {
        startDate = new Date(today);
        startDate.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        break;
      }
      case 'three-months':
        startDate = new Date(today.getFullYear(), today.getMonth() - 2, 1);
        break;
      case 'year':
        startDate = new Date(today.getFullYear(), 0, 1);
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
        startDate = new Date(today.getFullYear(), today.getMonth(), 1);
    }

    return {
      date_from: localDateString(startDate),
      date_to: end,
      period: periodSelect.value,
    };
  }

  function renderComparison(id, value, kind) {
    const element = document.getElementById(id);
    if (!element) return;
    const change = Number(value);
    const label = change > 0
      ? `+${formatMoney(change)}`
      : formatMoney(change);
    element.textContent = `Vs. periodo anterior: ${label}`;
    element.classList.remove('is-positive', 'is-negative');
    const isGood = kind === 'expense' ? change <= 0 : change >= 0;
    element.classList.add(isGood ? 'is-positive' : 'is-negative');
  }

  function createSvgElement(tagName, attributes = {}) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tagName);
    Object.entries(attributes).forEach(([name, value]) => {
      element.setAttribute(name, String(value));
    });
    return element;
  }

  function showChartMessage(container, message) {
    const text = document.createElement('p');
    text.className = 'dashboard-empty';
    text.textContent = message;
    container.replaceChildren(text);
  }

  function renderExpenseCategories(items) {
    const container = document.getElementById('chartExpensesCategory');
    container.replaceChildren();
    const total = items.reduce((sum, item) => sum + Number(item.total), 0);
    if (items.length === 0 || total === 0) {
      showChartMessage(container, 'No hay gastos para este periodo.');
      return;
    }

    const layout = document.createElement('div');
    layout.className = 'dashboard-donut-layout';
    const svg = createSvgElement('svg', {
      viewBox: '0 0 180 180',
      role: 'img',
      'aria-label': 'Distribución de gastos por categoría',
    });
    const circumference = 2 * Math.PI * 58;
    svg.appendChild(createSvgElement('circle', {
      cx: 90,
      cy: 90,
      r: 58,
      fill: 'none',
      stroke: 'rgba(148, 163, 184, 0.18)',
      'stroke-width': 24,
    }));

    let offset = 0;
    items.forEach((item, index) => {
      const value = Number(item.total);
      const segmentLength = (value / total) * circumference;
      const segment = createSvgElement('circle', {
        cx: 90,
        cy: 90,
        r: 58,
        fill: 'none',
        stroke: item.color || `hsl(${(index * 67) % 360} 68% 58%)`,
        'stroke-width': 24,
        'stroke-dasharray': `${segmentLength} ${circumference - segmentLength}`,
        'stroke-dashoffset': -offset,
        transform: 'rotate(-90 90 90)',
      });
      svg.appendChild(segment);
      offset += segmentLength;
    });

    const centerLabel = createSvgElement('text', {
      x: 90,
      y: 86,
      'text-anchor': 'middle',
      class: 'dashboard-donut-label',
    });
    centerLabel.textContent = 'Total';
    const centerValue = createSvgElement('text', {
      x: 90,
      y: 107,
      'text-anchor': 'middle',
      class: 'dashboard-donut-value',
    });
    centerValue.textContent = formatMoney(total);
    svg.append(centerLabel, centerValue);

    const legend = document.createElement('ul');
    legend.className = 'dashboard-chart-legend';
    items.forEach((item, index) => {
      const listItem = document.createElement('li');
      const marker = document.createElement('span');
      marker.className = 'dashboard-legend-marker';
      marker.style.backgroundColor = item.color || `hsl(${(index * 67) % 360} 68% 58%)`;
      marker.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.className = 'dashboard-legend-name';
      name.textContent = item.name;
      const amount = document.createElement('strong');
      amount.textContent = formatMoney(Number(item.total));
      listItem.append(marker, name, amount);
      legend.appendChild(listItem);
    });
    layout.append(svg, legend);
    container.appendChild(layout);
  }

  function renderIncomeExpense(totals) {
    const container = document.getElementById('chartIncomeExpense');
    container.replaceChildren();
    const items = [
      { label: 'Ingresos', value: Number(totals.income), color: '#34d399' },
      { label: 'Gastos', value: Number(totals.expense), color: '#fb7185' },
    ];
    const max = Math.max(...items.map((item) => item.value), 0);
    if (max === 0) {
      showChartMessage(container, 'No hay ingresos ni gastos para este periodo.');
      return;
    }

    items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'dashboard-compare-row';
      const heading = document.createElement('div');
      heading.className = 'dashboard-compare-heading';
      const label = document.createElement('span');
      label.textContent = item.label;
      const value = document.createElement('strong');
      value.textContent = formatMoney(item.value);
      heading.append(label, value);

      const track = document.createElement('div');
      track.className = 'dashboard-bar-track';
      const bar = document.createElement('span');
      bar.style.width = `${(item.value / max) * 100}%`;
      bar.style.backgroundColor = item.color;
      track.appendChild(bar);
      row.append(heading, track);
      container.appendChild(row);
    });
  }

  function renderLineChart(containerId, items, key, label, color, allowNegative = false) {
    const container = document.getElementById(containerId);
    container.replaceChildren();
    if (items.length === 0) {
      showChartMessage(container, 'No hay datos para mostrar.');
      return;
    }

    const values = items.map((item) => Number(item[key]));
    const minValue = allowNegative ? Math.min(0, ...values) : 0;
    const maxValue = Math.max(0, ...values);
    const range = maxValue - minValue || 1;
    const width = 560;
    const height = 220;
    const padding = { top: 18, right: 18, bottom: 34, left: 18 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;
    const yForValue = (value) => (
      padding.top + ((maxValue - value) / range) * chartHeight
    );
    const points = values.map((value, index) => {
      const x = items.length === 1
        ? width / 2
        : padding.left + (index / (items.length - 1)) * chartWidth;
      return { x, y: yForValue(value), value };
    });
    const svg = createSvgElement('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': label,
      preserveAspectRatio: 'xMidYMid meet',
    });

    [0, 0.5, 1].forEach((fraction) => {
      const y = padding.top + fraction * chartHeight;
      svg.appendChild(createSvgElement('line', {
        x1: padding.left,
        x2: width - padding.right,
        y1: y,
        y2: y,
        class: 'dashboard-chart-gridline',
      }));
    });
    if (allowNegative && minValue < 0 && maxValue > 0) {
      svg.appendChild(createSvgElement('line', {
        x1: padding.left,
        x2: width - padding.right,
        y1: yForValue(0),
        y2: yForValue(0),
        class: 'dashboard-chart-zero',
      }));
    }

    svg.appendChild(createSvgElement('polyline', {
      points: points.map((point) => `${point.x},${point.y}`).join(' '),
      fill: 'none',
      stroke: color,
      'stroke-width': 3,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }));
    points.forEach((point) => {
      svg.appendChild(createSvgElement('circle', {
        cx: point.x,
        cy: point.y,
        r: 4,
        fill: color,
      }));
    });
    const labelIndices = new Set([0, items.length - 1]);
    if (items.length > 4) {
      labelIndices.add(Math.floor((items.length - 1) / 2));
    }
    labelIndices.forEach((index) => {
      const tick = createSvgElement('text', {
        x: points[index].x,
        y: height - 8,
        'text-anchor': index === 0 ? 'start' : (index === items.length - 1 ? 'end' : 'middle'),
        class: 'dashboard-chart-tick',
      });
      tick.textContent = items[index].period;
      svg.appendChild(tick);
    });
    const summary = document.createElement('p');
    summary.className = 'dashboard-chart-caption';
    const lastValue = values[values.length - 1];
    summary.textContent = `${items[items.length - 1].period}: ${formatMoney(lastValue)}`;
    container.append(svg, summary);
  }

  function renderRecentMovements(items) {
    if (items.length === 0) {
      showTableMessage('No hay movimientos para este periodo.');
      return;
    }

    const fragment = document.createDocumentFragment();
    items.forEach((item) => {
      const row = document.createElement('tr');
      [
        item.transaction_date,
        item.description || 'Sin descripción',
        categoryNames.get(item.category_id) || 'Sin categoría',
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      });

      const typeCell = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `ff-movement-type ${item.type === 'ingreso' ? 'is-income' : 'is-expense'}`;
      badge.textContent = item.type;
      typeCell.appendChild(badge);
      row.appendChild(typeCell);

      const amountCell = document.createElement('td');
      amountCell.textContent = formatMoney(Number(item.amount));
      row.appendChild(amountCell);
      fragment.appendChild(row);
    });
    recentRows.replaceChildren(fragment);
  }

  function renderSummary(summary) {
    const availableBalance = formatMoney(Number(summary.available_balance));
    setText('dashboardPatrimonio', availableBalance);
    setText('dashboardSaldoActual', availableBalance);
    setText('dashboardIngresos', formatMoney(Number(summary.totals.income)));
    setText('dashboardGastos', formatMoney(Number(summary.totals.expense)));
    setText('dashboardBalancePeriodo', formatMoney(Number(summary.totals.balance)));
    renderComparison('dashboardIncomeComparison', summary.comparison.change.income, 'income');
    renderComparison('dashboardExpenseComparison', summary.comparison.change.expense, 'expense');
    renderComparison('dashboardBalanceComparison', summary.comparison.change.balance, 'balance');
    setText(
      'dashboardPeriodLabel',
      `${summary.period.from} al ${summary.period.to}`,
    );
    renderExpenseCategories(summary.expenses_by_category);
    renderIncomeExpense(summary.totals);
    renderLineChart(
      'chartMonthlyExpenses',
      summary.evolution,
      'gasto',
      'Evolución mensual de gastos',
      '#fb7185',
    );
    renderLineChart(
      'chartBalanceTrend',
      summary.evolution,
      'balance',
      'Tendencia mensual del balance',
      '#60d3b6',
      true,
    );
    setText(
      'dashboardStatus',
      `Periodo ${summary.period.from} al ${summary.period.to}. Comparado con ${summary.comparison.period.from} al ${summary.comparison.period.to}.`,
    );
  }

  async function loadDashboard() {
    if (isLoading) {
      refreshQueued = true;
      return;
    }
    isLoading = true;
    refreshQueued = false;
    let dates;
    try {
      dates = periodDates();
    } catch (error) {
      status.textContent = error.message;
      isLoading = false;
      return;
    }
    status.textContent = 'Actualizando resumen financiero...';
    document.querySelector('.app')?.setAttribute('aria-busy', 'true');
    showTableMessage('Cargando movimientos...');

    try {
      const [summaryResult, movementResult, categoryResult] = await Promise.allSettled([
        getDashboardSummaryApi(dates),
        getTransactionsApi({
          date_from: dates.date_from,
          date_to: dates.date_to,
          page: 1,
          limit: 5,
        }),
        getCategoriesApi('', true),
      ]);
      if (summaryResult.status === 'rejected') {
        throw summaryResult.reason;
      }
      renderSummary(summaryResult.value);

      if (movementResult.status === 'fulfilled') {
        renderRecentMovements(movementResult.value.items);
      } else {
        showTableMessage(`No se pudieron cargar los movimientos: ${movementResult.reason.message}`);
      }
      if (movementResult.status === 'rejected') {
        showAppToast(movementResult.reason.message, 'error');
      }
      if (categoryResult.status === 'fulfilled') {
        categoryNames = new Map(
          categoryResult.value.map((category) => [category.id, category.name]),
        );
        if (movementResult.status === 'fulfilled') {
          renderRecentMovements(movementResult.value.items);
        }
      }
    } catch (error) {
      status.textContent = `No se pudo cargar el Dashboard: ${error.message}`;
      showAppToast(error.message, 'error');
    } finally {
      document.querySelector('.app')?.setAttribute('aria-busy', 'false');
      isLoading = false;
      if (refreshQueued) scheduleRefresh();
    }
  }

  function scheduleRefresh() {
    window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(loadDashboard, 250);
  }

  if (!getAuthToken()) {
    window.location.assign('login.html');
    return;
  }

  let user;
  try {
    user = await getCurrentProfileApi();
    setCurrentUser(user);
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      clearAuthToken();
      clearCurrentUser();
      window.location.assign('login.html');
    } else {
      status.textContent = `No se pudo verificar la sesión: ${error.message}`;
      showAppToast(error.message, 'error');
    }
    return;
  }

  const firstName = user.name.split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Buenos días' : (hour < 19 ? 'Buenas tardes' : 'Buenas noches');
  setText('dashboardWelcome', `${greeting}, ${firstName}`);
  setText('dashboardUserName', user.name);
  setText('dashboardAvatar', firstName.charAt(0).toLocaleUpperCase());

  try {
    const categories = await getCategoriesApi('', true);
    categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  } catch (error) {
    showAppToast(`No se pudieron cargar los nombres de categorías: ${error.message}`, 'error');
  }

  periodSelect.addEventListener('change', () => {
    const isCustom = periodSelect.value === 'custom';
    customRange.hidden = !isCustom;
    if (!isCustom) loadDashboard();
  });
  document.getElementById('dashboardApplyRange').addEventListener('click', loadDashboard);
  window.addEventListener('financeflow:transactions-changed', scheduleRefresh);
  window.addEventListener('financeflow:categories-changed', scheduleRefresh);
  window.addEventListener('focus', scheduleRefresh);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleRefresh();
  });
  if (typeof BroadcastChannel !== 'undefined') {
    const transactionChannel = new BroadcastChannel('financeflow-transactions');
    transactionChannel.addEventListener('message', scheduleRefresh);
    const categoryChannel = new BroadcastChannel('financeflow-categories');
    categoryChannel.addEventListener('message', scheduleRefresh);
  }

  window.updateDashboardValues = loadDashboard;
  await loadDashboard();
});
