document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.assign('login.html');
    return;
  }

  const form = document.getElementById('formIngreso');
  const rows = document.getElementById('listaIngresos');
  const modal = document.getElementById('modalIngreso');
  const categorySelect = document.getElementById('categoriaIngreso');
  const categoryFilter = document.getElementById('filtroCategoria');
  const dateFilter = document.getElementById('fechaFiltro');
  const searchInput = document.getElementById('buscarIngreso');
  const submitButton = document.getElementById('incomeSubmit');
  const formTitle = document.getElementById('incomeFormTitle');
  let categories = [];
  let incomes = [];
  let editingIncomeId = null;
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

  function setTableMessage(message) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 7;
    cell.className = 'ff-table-message';
    cell.textContent = message;
    row.appendChild(cell);
    rows.replaceChildren(row);
  }

  function addActionButton(cell, label, action, id, style) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn btn-sm btn-${style}`;
    button.dataset.action = action;
    button.dataset.id = String(id);
    button.textContent = label;
    cell.appendChild(button);
  }

  function renderIncomes() {
    const query = searchInput.value.trim().toLocaleLowerCase();
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
    const visibleIncomes = incomes.filter((income) => {
      const categoryName = categoryNames.get(income.category_id) || '';
      return [
        income.description,
        income.notes,
        categoryName,
      ].some((value) => String(value || '').toLocaleLowerCase().includes(query));
    });

    if (visibleIncomes.length === 0) {
      setTableMessage(query || categoryFilter.value || dateFilter.value
        ? 'No se encontraron ingresos para los filtros seleccionados.'
        : 'Aún no tienes ingresos registrados.');
      return;
    }

    const fragment = document.createDocumentFragment();
    visibleIncomes.forEach((income) => {
      const row = document.createElement('tr');
      [
        income.transaction_date,
        income.description || 'Sin descripción',
        categoryNames.get(income.category_id) || 'Categoría desactivada',
        income.payment_method.replaceAll('_', ' '),
        income.notes || '—',
        formatMoney(Number(income.amount)),
      ].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      });

      const actions = document.createElement('td');
      const actionGroup = document.createElement('div');
      actionGroup.className = 'ff-category-actions';
      addActionButton(actionGroup, 'Editar', 'edit', income.id, 'outline-primary');
      addActionButton(actionGroup, 'Eliminar', 'delete', income.id, 'outline-danger');
      actions.appendChild(actionGroup);
      row.appendChild(actions);
      fragment.appendChild(row);
    });
    rows.replaceChildren(fragment);
  }

  async function loadIncomes() {
    setTableMessage('Cargando ingresos...');
    try {
      const page = await getTransactionsApi({
        transaction_type: 'ingreso',
        category_id: categoryFilter.value || undefined,
        date_from: dateFilter.value || undefined,
        date_to: dateFilter.value || undefined,
        limit: 100,
      });
      incomes = page.items;
      renderIncomes();
    } catch (error) {
      incomes = [];
      setTableMessage(`No se pudieron cargar los ingresos: ${error.message}`);
      showAppToast(error.message, 'error');
    }
  }

  function setCategoryOptions(select, options, placeholder) {
    select.replaceChildren(new Option(placeholder, ''));
    options.forEach((category) => {
      select.add(new Option(category.name, String(category.id)));
    });
  }

  function resetForm() {
    form.reset();
    editingIncomeId = null;
    formTitle.textContent = 'Registrar ingreso';
    submitButton.textContent = 'Guardar ingreso';
    setCategoryOptions(
      categorySelect,
      categories.filter((category) => category.is_active),
      'Seleccione categoría',
    );
    document.getElementById('fechaIngreso').value = new Date().toISOString().slice(0, 10);
  }

  function openForm(income = null) {
    resetForm();
    if (income) {
      editingIncomeId = income.id;
      const category = categories.find((item) => item.id === income.category_id);
      if (category && !category.is_active) {
        categorySelect.add(new Option(`${category.name} (desactivada)`, String(category.id)));
      }
      categorySelect.value = String(income.category_id);
      document.getElementById('descripcionIngreso').value = income.description || '';
      document.getElementById('montoIngreso').value = income.amount;
      document.getElementById('fechaIngreso').value = income.transaction_date;
      document.getElementById('metodoPagoIngreso').value = income.payment_method;
      document.getElementById('notasIngreso').value = income.notes || '';
      formTitle.textContent = 'Editar ingreso';
      submitButton.textContent = 'Guardar cambios';
    }
    modal.style.display = 'flex';
    categorySelect.focus();
  }

  function closeForm() {
    modal.style.display = 'none';
    resetForm();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSaving || !form.reportValidity()) return;

    const payload = {
      category_id: Number(categorySelect.value),
      type: 'ingreso',
      description: document.getElementById('descripcionIngreso').value.trim(),
      amount: document.getElementById('montoIngreso').value,
      transaction_date: document.getElementById('fechaIngreso').value,
      payment_method: document.getElementById('metodoPagoIngreso').value,
      notes: document.getElementById('notasIngreso').value.trim(),
    };

    isSaving = true;
    submitButton.disabled = true;
    submitButton.textContent = 'Guardando...';
    try {
      if (editingIncomeId) {
        await updateTransactionApi(editingIncomeId, payload);
        showAppToast('Ingreso actualizado correctamente.');
      } else {
        await createTransactionApi(payload);
        showAppToast('Ingreso registrado correctamente.');
      }
      closeForm();
      await loadIncomes();
    } catch (error) {
      showAppToast(error.message, 'error');
    } finally {
      isSaving = false;
      submitButton.disabled = false;
      submitButton.textContent = editingIncomeId
        ? 'Guardar cambios'
        : 'Guardar ingreso';
    }
  });

  rows.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const income = incomes.find((item) => item.id === Number(button.dataset.id));
    if (!income) return;

    if (button.dataset.action === 'edit') {
      openForm(income);
      return;
    }

    if (button.dataset.action === 'delete'
      && await confirmAppAction('Este ingreso se eliminará de forma permanente.')) {
      button.disabled = true;
      try {
        await deleteTransactionApi(income.id);
        showAppToast('Ingreso eliminado correctamente.');
        await loadIncomes();
      } catch (error) {
        showAppToast(error.message, 'error');
      } finally {
        button.disabled = false;
      }
    }
  });

  categoryFilter.addEventListener('change', loadIncomes);
  dateFilter.addEventListener('change', loadIncomes);
  searchInput.addEventListener('input', renderIncomes);
  document.getElementById('btnNuevoIngreso').addEventListener('click', () => openForm());
  document.getElementById('incomeCancel').addEventListener('click', closeForm);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeForm();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.style.display === 'flex') closeForm();
  });

  try {
    categories = await getCategoriesApi('ingreso', true);
    setCategoryOptions(
      categorySelect,
      categories.filter((category) => category.is_active),
      'Seleccione categoría',
    );
    setCategoryOptions(categoryFilter, categories, 'Todas las categorías');
    resetForm();
    await loadIncomes();
  } catch (error) {
    setTableMessage(`No se pudieron cargar las categorías: ${error.message}`);
    showAppToast(error.message, 'error');
  }

  if (new URLSearchParams(window.location.search).get('action') === 'new') {
    openForm();
    window.history.replaceState(null, '', window.location.pathname);
  }
});
