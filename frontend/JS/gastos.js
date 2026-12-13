document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.assign('login.html');
    return;
  }

  const formGasto = document.getElementById('formGasto');
  const listaGastos = document.getElementById('listaGastos');
  const selectCategoria = document.getElementById('categoria');
  const filtroCategoria = document.getElementById('filtroCategoria');
  const resumenCategorias = document.getElementById('resumenCategoriasGasto');
  const usarFechaActual = document.getElementById('usarFechaActual');
  const fechaInput = document.getElementById('fecha');
  const fechaContainer = document.getElementById('fechaPersonalizadaContainer');
  const modal = document.getElementById('modalGasto');
  const searchInput = document.getElementById('buscar');
  const categoryStatus = document.getElementById('categoriaSeleccionadaResumen');
  const submitButton = formGasto.querySelector('[type="submit"]');
  let editingExpenseId = null;
  let activeCategories = [];
  let allCategories = [];
  let visibleExpenses = [];
  let isSaving = false;

  try {
    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.assign('login.html');
    return;
  }

  function setDefaultDate() {
    if (fechaInput) fechaInput.value = new Date().toISOString().slice(0, 10);
  }

  function toggleCustomDate() {
    const useCurrent = Boolean(usarFechaActual?.checked);
    fechaContainer?.classList.toggle('d-none', useCurrent);
    if (useCurrent) setDefaultDate();
  }

  function replaceCategoryOptions(select, options, placeholder) {
    if (!select) return;
    select.replaceChildren(new Option(placeholder, ''));
    options.forEach((category) => {
      const option = new Option(category.name, String(category.id));
      select.add(option);
    });
  }

  function updateSelectedCategoryStatus() {
    if (!categoryStatus) return;
    const categoryId = Number(selectCategoria?.value);
    const category = allCategories.find((item) => item.id === categoryId);
    if (!category) {
      categoryStatus.replaceChildren();
      return;
    }
    const pill = document.createElement('div');
    pill.className = 'budget-select-pill';
    const name = document.createElement('span');
    name.textContent = 'Categoría seleccionada';
    const value = document.createElement('strong');
    value.textContent = category.name;
    pill.append(name, value);
    categoryStatus.replaceChildren(pill);
  }

  async function loadCategories() {
    allCategories = await getCategoriesApi('gasto', true);
    activeCategories = allCategories.filter((category) => category.is_active);
    replaceCategoryOptions(selectCategoria, activeCategories, 'Seleccione categoría');
    replaceCategoryOptions(filtroCategoria, allCategories, 'Todas las categorías');
  }

  function createTableCell(value) {
    const cell = document.createElement('td');
    cell.textContent = value;
    return cell;
  }

  function createActionButton(label, action, id, style) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn btn-sm btn-${style}`;
    button.dataset.action = action;
    button.dataset.id = String(id);
    button.textContent = label;
    return button;
  }

  async function renderCategorySummary() {
    if (!resumenCategorias) return;

    try {
      const monthStart = `${new Date().toISOString().slice(0, 7)}-01`;
      const [charts, budgets] = await Promise.all([
        getDashboardChartsApi(),
        getBudgetsApi({ month_start: monthStart }),
      ]);
      const spentByCategory = new Map(
        charts.expenses_by_category.map((item) => [item.category_id, item.total]),
      );
      const budgetByCategory = new Map(budgets.map((item) => [item.category_id, item]));
      const fragment = document.createDocumentFragment();

      activeCategories.forEach((category) => {
        const spent = Number(spentByCategory.get(category.id) || 0);
        const budget = budgetByCategory.get(category.id);
        const card = document.createElement('article');
        card.className = `budget-card${budget && spent > Number(budget.amount) ? ' danger' : ' success'}`;
        const header = document.createElement('div');
        header.className = 'budget-header';
        const name = document.createElement('span');
        name.className = 'budget-name';
        name.textContent = category.name;
        const badge = document.createElement('span');
        badge.className = 'budget-badge';
        badge.textContent = budget ? 'Presupuesto mensual' : 'Sin presupuesto';
        header.append(name, badge);
        const spentLabel = document.createElement('div');
        spentLabel.className = 'budget-amount';
        spentLabel.textContent = formatMoney(spent);
        const limitLabel = document.createElement('span');
        limitLabel.className = 'budget-meta';
        limitLabel.textContent = budget
          ? `Límite: ${formatMoney(Number(budget.amount))} · Disponible: ${formatMoney(Number(budget.remaining_amount))}`
          : 'Crea un presupuesto para controlar esta categoría.';
        card.append(header, spentLabel, limitLabel);
        fragment.appendChild(card);
      });

      if (activeCategories.length === 0) {
        const message = document.createElement('p');
        message.className = 'ff-table-message';
        message.textContent = 'Crea o activa categorías de gasto para ver su resumen.';
        fragment.appendChild(message);
      }
      resumenCategorias.replaceChildren(fragment);
    } catch (error) {
      showAppToast(`No se pudo actualizar el resumen de presupuestos: ${error.message}`, 'error');
    }
  }

  async function renderGastos() {
    try {
      const params = {
        transaction_type: 'gasto',
        limit: 100,
      };
      if (filtroCategoria?.value) params.category_id = filtroCategoria.value;
      const dateFilter = document.getElementById('fechaFiltro')?.value;
      if (dateFilter) {
        params.date_from = dateFilter;
        params.date_to = dateFilter;
      }

      const page = await getTransactionsApi(params);
      const query = searchInput?.value.trim().toLocaleLowerCase() || '';
      const filteredItems = query
        ? page.items.filter((expense) => {
            const categoryName = allCategories
              .find((item) => item.id === expense.category_id)?.name || '';
            return [expense.description, expense.notes, expense.payment_method, categoryName]
              .some((value) => String(value || '').toLocaleLowerCase().includes(query));
          })
        : page.items;
      visibleExpenses = filteredItems;
      const categoryNames = new Map(allCategories.map((item) => [item.id, item.name]));
      const fragment = document.createDocumentFragment();

      if (filteredItems.length === 0) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 8;
        cell.className = 'ff-table-message';
        cell.textContent = 'No hay gastos para los filtros seleccionados.';
        row.appendChild(cell);
        listaGastos.replaceChildren(row);
        return;
      }

      filteredItems.forEach((expense) => {
        const row = document.createElement('tr');
        [
          String(expense.id),
          categoryNames.get(expense.category_id) || 'Sin categoría',
          expense.description || 'Sin descripción',
          formatMoney(Number(expense.amount)),
          expense.transaction_date,
          expense.payment_method.replaceAll('_', ' '),
          expense.notes || '—',
        ].forEach((value) => row.appendChild(createTableCell(value)));

        const actions = document.createElement('td');
        actions.append(
          createActionButton('Editar', 'edit', expense.id, 'outline-primary'),
          createActionButton('Eliminar', 'delete', expense.id, 'outline-danger'),
        );
        row.appendChild(actions);
        fragment.appendChild(row);
      });
      listaGastos.replaceChildren(fragment);
    } catch (error) {
      visibleExpenses = [];
      const row = document.createElement('tr');
      const cell = createTableCell(`No se pudieron cargar los gastos: ${error.message}`);
      cell.colSpan = 8;
      row.appendChild(cell);
      listaGastos.replaceChildren(row);
    }
  }

  function openExpenseForm(expense = null) {
    editingExpenseId = expense?.id || null;
    formGasto.reset();
    replaceCategoryOptions(selectCategoria, activeCategories, 'Seleccione categoría');

    if (expense) {
      const category = allCategories.find((item) => item.id === expense.category_id);
      if (category && !category.is_active) {
        selectCategoria.add(new Option(`${category.name} (desactivada)`, String(category.id)));
      }
      selectCategoria.value = String(expense.category_id);
      document.getElementById('descripcion').value = expense.description || '';
      document.getElementById('monto').value = expense.amount;
      fechaInput.value = expense.transaction_date;
      document.getElementById('metodoPago').value = expense.payment_method;
      document.getElementById('notasGasto').value = expense.notes || '';
      if (usarFechaActual) usarFechaActual.checked = false;
      fechaContainer?.classList.remove('d-none');
    } else {
      setDefaultDate();
      if (usarFechaActual) usarFechaActual.checked = true;
      toggleCustomDate();
    }
    modal.style.display = 'flex';
    updateSelectedCategoryStatus();
  }

  function closeExpenseForm() {
    modal.style.display = 'none';
    formGasto.reset();
    editingExpenseId = null;
    setDefaultDate();
  }

  selectCategoria?.addEventListener('change', updateSelectedCategoryStatus);
  modal?.addEventListener('click', (event) => {
    if (event.target === modal) closeExpenseForm();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal?.style.display === 'flex') closeExpenseForm();
  });

  formGasto.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSaving || !formGasto.reportValidity()) return;

    const payload = {
      category_id: Number(selectCategoria.value),
      type: 'gasto',
      description: document.getElementById('descripcion').value.trim(),
      amount: document.getElementById('monto').value,
      transaction_date: usarFechaActual?.checked
        ? new Date().toISOString().slice(0, 10)
        : fechaInput.value,
      payment_method: document.getElementById('metodoPago').value,
      notes: document.getElementById('notasGasto').value.trim(),
    };

    isSaving = true;
    submitButton.disabled = true;
    submitButton.textContent = 'Guardando...';
    try {
      if (editingExpenseId) {
        await updateTransactionApi(editingExpenseId, payload);
        showAppToast('Gasto actualizado correctamente.');
      } else {
        await createTransactionApi(payload);
        showAppToast('Gasto registrado correctamente.');
      }
      closeExpenseForm();
      await Promise.all([renderGastos(), renderCategorySummary()]);
    } catch (error) {
      showAppToast(error.message, 'error');
    } finally {
      isSaving = false;
      submitButton.disabled = false;
      submitButton.textContent = 'Guardar';
    }
  });

  listaGastos.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const id = Number(button.dataset.id);

    if (button.dataset.action === 'edit') {
      const expense = visibleExpenses.find((item) => item.id === id);
      if (expense) openExpenseForm(expense);
      return;
    }

    if (button.dataset.action === 'delete'
      && await confirmAppAction('Este gasto se eliminará de forma permanente.')) {
      button.disabled = true;
      try {
        await deleteTransactionApi(id);
        showAppToast('Gasto eliminado correctamente.');
        await Promise.all([renderGastos(), renderCategorySummary()]);
      } catch (error) {
        showAppToast(error.message, 'error');
      } finally {
        button.disabled = false;
      }
    }
  });

  filtroCategoria?.addEventListener('change', renderGastos);
  searchInput?.addEventListener('input', renderGastos);
  document.getElementById('fechaFiltro')?.addEventListener('change', renderGastos);
  usarFechaActual?.addEventListener('change', toggleCustomDate);
  document.getElementById('btnNuevoGasto')?.addEventListener('click', () => openExpenseForm());
  document.getElementById('cerrarModal')?.addEventListener('click', closeExpenseForm);

  setDefaultDate();
  try {
    await loadCategories();
    await Promise.all([renderGastos(), renderCategorySummary()]);
  } catch (error) {
    showAppToast(error.message, 'error');
  }

  if (new URLSearchParams(window.location.search).get('action') === 'new') {
    openExpenseForm();
    window.history.replaceState(null, '', window.location.pathname);
  }
});
