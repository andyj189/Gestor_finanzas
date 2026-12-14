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

  function renderDashboardGoals(goals) {
    const container = document.getElementById('dashboardGoals');
    container.replaceChildren();
    if (goals.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'dashboard-empty';
      empty.textContent = 'Aún no tienes metas. Crea una para seguir tu progreso de ahorro.';
      container.appendChild(empty);
      return;
    }

    goals.slice(0, 4).forEach((goal) => {
      const percentage = Math.min(Number(goal.progress_percentage) || 0, 100);
      const item = document.createElement('article');
      item.className = 'dashboard-goal-item';

      const heading = document.createElement('div');
      heading.className = 'dashboard-goal-heading';
      const name = document.createElement('h3');
      name.textContent = goal.name;
      const state = document.createElement('span');
      state.className = `dashboard-goal-state${goal.completed ? ' is-complete' : ''}`;
      state.textContent = goal.completed ? 'Completada' : `${percentage.toFixed(0)}%`;
      heading.append(name, state);

      const amounts = document.createElement('p');
      amounts.className = 'dashboard-goal-amounts';
      amounts.textContent = `${formatMoney(Number(goal.current_amount))} de ${formatMoney(Number(goal.target_amount))}`;

      const progress = document.createElement('div');
      progress.className = 'dashboard-goal-progress';
      progress.setAttribute('role', 'progressbar');
      progress.setAttribute('aria-label', `Avance de ${goal.name}`);
      progress.setAttribute('aria-valuemin', '0');
      progress.setAttribute('aria-valuemax', '100');
      progress.setAttribute('aria-valuenow', String(percentage));
      const bar = document.createElement('span');
      bar.style.width = `${percentage}%`;
      progress.appendChild(bar);

      item.append(heading, amounts, progress);
      if (goal.deadline) {
        const deadline = document.createElement('small');
        deadline.textContent = `Fecha límite: ${goal.deadline}`;
        item.appendChild(deadline);
      }
      container.appendChild(item);
    });
  }

  function createSvgElement(tagName, attributes = {}) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tagName);
    Object.entries(attributes).forEach(([name, value]) => {
      element.setAttribute(name, String(value));
    });
    return element;
  }

  function getUsageState(percentage) {
    if (percentage > 100) {
      return { label: 'Superado', className: 'is-over', color: '#fb7185' };
    }
    if (percentage >= 80) {
      return { label: 'Cerca del límite', className: 'is-near', color: '#c084fc' };
    }
    return { label: 'En control', className: 'is-stable', color: '#34d399' };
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
      const share = (Number(item.total) / total) * 100;
      amount.textContent = `${formatMoney(Number(item.total))} · ${share.toFixed(1)}%`;
      listItem.append(marker, name, amount);
      legend.appendChild(listItem);
    });
    layout.append(svg, legend);
    container.appendChild(layout);
  }

  function renderCategoryBudgets(items) {
    const container = document.getElementById('dashboardCategoryBudgets');
    container.replaceChildren();
    if (!Array.isArray(items) || items.length === 0) {
      showChartMessage(container, 'No hay categorías de gasto para mostrar.');
      return;
    }

    const fragment = document.createDocumentFragment();
    items.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'dashboard-category-budget';

      const heading = document.createElement('div');
      heading.className = 'dashboard-category-budget-heading';
      const name = document.createElement('h3');
      name.textContent = item.name;
      const budget = item.budget === null ? null : Number(item.budget);
      const spent = Number(item.spent);
      const percentage = budget === null ? null : Number(item.used_percentage);
      const state = percentage === null ? null : getUsageState(percentage);
      card.classList.add(state ? state.className : 'is-unbudgeted');
      const percentageLabel = document.createElement('strong');
      percentageLabel.className = state
        ? `dashboard-risk-badge ${state.className}`
        : 'dashboard-risk-badge is-unbudgeted';
      percentageLabel.textContent = percentage === null
        ? 'Sin presupuesto'
        : `${state.label} · ${percentage.toFixed(1)}%`;
      heading.append(name, percentageLabel);

      const track = document.createElement('div');
      track.className = 'dashboard-category-budget-track';
      if (budget !== null) {
        const bar = document.createElement('span');
        const cappedPercentage = Math.min(Math.max(percentage, 0), 100);
        bar.style.width = `${cappedPercentage}%`;
        bar.style.backgroundColor = state.color;
        track.classList.add(state.className);
        track.setAttribute('role', 'progressbar');
        track.setAttribute('aria-label', `Presupuesto de ${item.name}`);
        track.setAttribute('aria-valuemin', '0');
        track.setAttribute('aria-valuemax', '100');
        track.setAttribute('aria-valuenow', String(cappedPercentage));
        track.setAttribute('aria-valuetext', `${state.label}: ${percentage.toFixed(1)}% usado`);
        track.appendChild(bar);
      } else {
        track.classList.add('is-unbudgeted');
        track.setAttribute('aria-label', `Sin presupuesto mensual para ${item.name}`);
      }

      const details = document.createElement('div');
      details.className = 'dashboard-category-budget-details';
      const spentLabel = document.createElement('span');
      const remainingLabel = document.createElement('strong');
      if (budget === null) {
        spentLabel.textContent = `Gastado este mes: ${formatMoney(spent)}`;
        remainingLabel.textContent = 'Define un presupuesto para ver el disponible';
      } else {
        spentLabel.textContent = `${formatMoney(spent)} de ${formatMoney(budget)}`;
        const remaining = Number(item.remaining);
        remainingLabel.textContent = remaining >= 0
          ? `Disponible: ${formatMoney(remaining)}`
          : `Excedido por: ${formatMoney(Math.abs(remaining))}`;
      }
      details.append(spentLabel, remainingLabel);
      card.append(heading, track, details);
      fragment.appendChild(card);
    });
    container.appendChild(fragment);
  }

  function renderFinancialAllocation(allocation) {
    const container = document.getElementById('chartFinancialAllocation');
    container.replaceChildren();
    const income = Number(allocation.income);
    const expense = Number(allocation.expense);
    if (income <= 0) {
      showChartMessage(container, 'No hay ingresos en este periodo para calcular el porcentaje gastado.');
      return;
    }

    const expensePercentage = (expense / income) * 100;
    const state = getUsageState(expensePercentage);
    const plottedExpense = Math.min(expense, income);
    const items = [
      {
        label: 'Gastos',
        value: plottedExpense,
        amount: expense,
        percentage: expensePercentage,
        color: state.color,
      },
      {
        label: 'Resto de ingresos',
        value: Math.max(income - expense, 0),
        amount: Math.max(income - expense, 0),
        percentage: Math.max(100 - expensePercentage, 0),
        color: '#64748b',
      },
    ];

    const layout = document.createElement('div');
    layout.className = 'dashboard-donut-layout';
    const svg = createSvgElement('svg', {
      viewBox: '0 0 180 180',
      role: 'img',
      'aria-label': `Gastos equivalen al ${expensePercentage.toFixed(1)}% de los ingresos`,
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
    items.forEach((item) => {
      const segmentLength = (item.value / income) * circumference;
      if (segmentLength > 0) {
        svg.appendChild(createSvgElement('circle', {
          cx: 90,
          cy: 90,
          r: 58,
          fill: 'none',
          stroke: item.color,
          'stroke-width': 24,
          'stroke-dasharray': `${segmentLength} ${circumference - segmentLength}`,
          'stroke-dashoffset': -offset,
          transform: 'rotate(-90 90 90)',
        }));
      }
      offset += segmentLength;
    });

    const centerLabel = createSvgElement('text', {
      x: 90,
      y: 86,
      'text-anchor': 'middle',
      class: 'dashboard-donut-label',
    });
    centerLabel.textContent = 'Gastado';
    const centerValue = createSvgElement('text', {
      x: 90,
      y: 107,
      'text-anchor': 'middle',
      class: `dashboard-donut-value ${state.className}`,
    });
    centerValue.textContent = `${expensePercentage.toFixed(1)}%`;
    svg.append(centerLabel, centerValue);

    const legend = document.createElement('ul');
    legend.className = 'dashboard-chart-legend';
    items.forEach((item) => {
      const listItem = document.createElement('li');
      const marker = document.createElement('span');
      marker.className = 'dashboard-legend-marker';
      marker.style.backgroundColor = item.color;
      const name = document.createElement('span');
      name.className = 'dashboard-legend-name';
      name.textContent = item.label;
      const amount = document.createElement('strong');
      amount.textContent = `${formatMoney(item.amount)} · ${item.percentage.toFixed(1)}%`;
      listItem.append(marker, name, amount);
      legend.appendChild(listItem);
    });
    layout.append(svg, legend);
    container.appendChild(layout);
  }

  function renderIncomeExpense(totals, allocation) {
    const container = document.getElementById('chartIncomeExpense');
    container.replaceChildren();
    const items = [
      { label: 'Ingresos', value: Number(totals.income), color: '#34d399' },
      { label: 'Gastos', value: Number(totals.expense), color: '#fb7185' },
      { label: 'Ahorro en metas', value: Number(allocation?.savings || 0), color: '#60a5fa' },
      { label: 'Disponible', value: Number(allocation?.available || 0), color: '#94a3b8' },
    ];
    const income = Number(totals.income);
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
      const percentage = income > 0 ? (item.value / income) * 100 : null;
      const state = item.label === 'Gastos'
        ? getUsageState(percentage === null && item.value > 0 ? Infinity : percentage || 0)
        : null;
      value.textContent = percentage === null
        ? `${formatMoney(item.value)} · sin ingresos base`
        : `${formatMoney(item.value)} · ${percentage.toFixed(1)}% de ingresos`;
      if (state) value.classList.add('dashboard-risk-text', state.className);
      heading.append(label, value);

      const track = document.createElement('div');
      track.className = 'dashboard-bar-track';
      const bar = document.createElement('span');
      const barPercentage = percentage === null
        ? (max > 0 ? (item.value / max) * 100 : 0)
        : Math.min(Math.max(percentage, 0), 100);
      bar.style.width = `${barPercentage}%`;
      bar.style.backgroundColor = state ? state.color : item.color;
      if (state) track.classList.add(state.className);
      track.appendChild(bar);
      row.append(heading, track);
      container.appendChild(row);
    });
    const caption = document.createElement('p');
    caption.className = 'dashboard-chart-caption';
    caption.textContent = 'Gastos, ahorro y disponible se comparan con los ingresos del periodo.';
    container.appendChild(caption);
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
    const pointState = (item) => {
      const value = Number(item[key]);
      const income = Number(item.ingreso);
      if (key === 'gasto') {
        return income > 0
          ? getUsageState((value / income) * 100)
          : (value > 0 ? getUsageState(Infinity) : null);
      }
      if (key === 'balance') {
        if (value < 0) {
          return { label: 'Déficit', className: 'is-over', color: '#fb7185' };
        }
        if (income > 0 && (value / income) * 100 < 20) {
          return { label: 'Balance ajustado', className: 'is-near', color: '#c084fc' };
        }
        return income > 0
          ? { label: 'Balance estable', className: 'is-stable', color: '#34d399' }
          : null;
      }
      return null;
    };
    const pointDescription = (item) => {
      const income = Number(item.ingreso);
      const ratio = income > 0
        ? `${((Number(item[key]) / income) * 100).toFixed(1)}% de ingresos`
        : 'sin ingresos base';
      const metric = key === 'gasto' ? 'Gasto' : 'Balance';
      return `${item.period}: ${metric} ${formatMoney(Number(item[key]))} · ${ratio}`;
    };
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

    points.forEach((point, index) => {
      if (index > 0) {
        const state = pointState(items[index]);
        svg.appendChild(createSvgElement('line', {
          x1: points[index - 1].x,
          y1: points[index - 1].y,
          x2: point.x,
          y2: point.y,
          stroke: state?.color || color,
          'stroke-width': 3,
          'stroke-linecap': 'round',
        }));
      }
      const marker = createSvgElement('circle', {
        cx: point.x,
        cy: point.y,
        r: 5,
        fill: pointState(items[index])?.color || color,
      });
      const tooltip = createSvgElement('title');
      tooltip.textContent = pointDescription(items[index]);
      marker.appendChild(tooltip);
      svg.appendChild(marker);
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
    const lastItem = items[items.length - 1];
    const state = pointState(lastItem);
    if (state) summary.classList.add(state.className);
    summary.textContent = pointDescription(lastItem);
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
    renderCategoryBudgets(summary.monthly_category_budgets);
    renderFinancialAllocation(summary.allocation);
    renderIncomeExpense(summary.totals, summary.allocation);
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
      const [summaryResult, movementResult, categoryResult, goalsResult] = await Promise.allSettled([
        getDashboardSummaryApi(dates),
        getTransactionsApi({
          date_from: dates.date_from,
          date_to: dates.date_to,
          page: 1,
          limit: 20,
        }),
        getCategoriesApi('', true),
        getGoalsApi(),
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
      if (goalsResult.status === 'fulfilled') {
        renderDashboardGoals(goalsResult.value);
      } else {
        const goalsContainer = document.getElementById('dashboardGoals');
        goalsContainer.textContent = `No se pudieron cargar las metas: ${goalsResult.reason.message}`;
        showAppToast(goalsResult.reason.message, 'error');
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
  window.addEventListener('financeflow:budgets-changed', scheduleRefresh);
  window.addEventListener('financeflow:goals-changed', scheduleRefresh);
  window.addEventListener('focus', scheduleRefresh);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleRefresh();
  });
  if (typeof BroadcastChannel !== 'undefined') {
    ['transactions', 'categories', 'budgets', 'goals'].forEach((eventName) => {
      const channel = new BroadcastChannel(`financeflow-${eventName}`);
      channel.addEventListener('message', scheduleRefresh);
    });
  }

  window.updateDashboardValues = loadDashboard;
  await loadDashboard();
});
