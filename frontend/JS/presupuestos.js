document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('budgetForm');
  const categorySelect = document.getElementById('budgetCategory');
  const monthInput = document.getElementById('budgetMonth');
  const amountInput = document.getElementById('budgetAmount');
  const rows = document.getElementById('budgetRows');
  const submitButton = document.getElementById('budgetSubmit');
  const cancelEditButton = document.getElementById('budgetCancelEdit');
  let categories = [];
  let budgets = [];
  let editingBudgetId = null;
  let isSaving = false;

  if (!getAuthToken()) {
    window.location.assign('login.html');
    return;
  }

  try {
    await getCurrentProfileApi();
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      clearAuthToken();
      clearCurrentUser();
      window.location.assign('login.html');
    } else {
      showAppToast(`No se pudo verificar la sesión: ${error.message}`, 'error');
    }
    return;
  }

  function setTableMessage(message) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 6;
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

  function renderBudgets() {
    if (budgets.length === 0) {
      setTableMessage('No hay presupuestos para este mes. Crea uno con el formulario.');
      return;
    }

    const fragment = document.createDocumentFragment();
    budgets.forEach((budget) => {
      const row = document.createElement('tr');
      const category = categories.find((item) => item.id === budget.category_id);
      const values = [
        category?.name || 'Categoría desactivada',
        formatMoney(Number(budget.amount)),
        formatMoney(Number(budget.spent_amount)),
        formatMoney(Number(budget.remaining_amount)),
      ];
      values.forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      });

      const progressCell = document.createElement('td');
      const spent = Number(budget.spent_amount);
      const limit = Number(budget.amount);
      const percentage = Math.min((spent / limit) * 100, 100);
      const progress = document.createElement('div');
      progress.className = `ff-budget-progress${spent > limit ? ' is-over' : ''}`;
      progress.setAttribute('role', 'progressbar');
      progress.setAttribute('aria-valuemin', '0');
      progress.setAttribute('aria-valuemax', '100');
      progress.setAttribute('aria-valuenow', String(Math.round(percentage)));
      const bar = document.createElement('span');
      bar.style.width = `${percentage}%`;
      progress.appendChild(bar);
      const progressLabel = document.createElement('small');
      progressLabel.textContent = `${Math.round((spent / limit) * 100)}%`;
      progressCell.append(progress, progressLabel);
      row.appendChild(progressCell);

      const actionsCell = document.createElement('td');
      const actionGroup = document.createElement('div');
      actionGroup.className = 'ff-category-actions';
      addActionButton(actionGroup, 'Editar', 'edit', budget.id, 'outline-primary');
      addActionButton(actionGroup, 'Eliminar', 'delete', budget.id, 'outline-danger');
      actionsCell.appendChild(actionGroup);
      row.appendChild(actionsCell);
      fragment.appendChild(row);
    });
    rows.replaceChildren(fragment);
  }

  async function loadBudgets() {
    if (!monthInput.value) return;
    setTableMessage('Cargando presupuestos...');
    try {
      budgets = await getBudgetsApi({ month_start: `${monthInput.value}-01` });
      renderBudgets();
    } catch (error) {
      setTableMessage(`No se pudieron cargar los presupuestos: ${error.message}`);
      showAppToast(error.message, 'error');
    }
  }

  function resetForm() {
    const selectedMonth = monthInput.value;
    form.reset();
    editingBudgetId = null;
    submitButton.textContent = 'Guardar presupuesto';
    cancelEditButton.hidden = true;
    monthInput.value = selectedMonth
      || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    categorySelect.replaceChildren(new Option('Selecciona una categoría', ''));
    categories.filter((category) => category.is_active).forEach((category) => {
      categorySelect.add(new Option(category.name, String(category.id)));
    });
    const firstActiveCategory = categories.find((category) => category.is_active);
    categorySelect.value = firstActiveCategory ? String(firstActiveCategory.id) : '';
  }

  function startEditing(budget) {
    editingBudgetId = budget.id;
    const category = categories.find((item) => item.id === budget.category_id);
    if (category && !category.is_active) {
      categorySelect.add(new Option(`${category.name} (desactivada)`, String(category.id)));
    }
    categorySelect.value = String(budget.category_id);
    monthInput.value = budget.month_start.slice(0, 7);
    amountInput.value = budget.amount;
    submitButton.textContent = 'Guardar cambios';
    cancelEditButton.hidden = false;
    amountInput.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSaving || !form.reportValidity()) return;

    const payload = {
      category_id: Number(categorySelect.value),
      month_start: `${monthInput.value}-01`,
      amount: amountInput.value,
    };
    isSaving = true;
    submitButton.disabled = true;
    submitButton.textContent = 'Guardando...';
    try {
      if (editingBudgetId) {
        await updateBudgetApi(editingBudgetId, payload);
        showAppToast('Presupuesto actualizado correctamente.');
      } else {
        await createBudgetApi(payload);
        showAppToast('Presupuesto creado correctamente.');
      }
      resetForm();
      await loadBudgets();
    } catch (error) {
      showAppToast(error.message, 'error');
    } finally {
      isSaving = false;
      submitButton.disabled = false;
      submitButton.textContent = editingBudgetId
        ? 'Guardar cambios'
        : 'Guardar presupuesto';
    }
  });

  rows.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const budget = budgets.find((item) => item.id === Number(button.dataset.id));
    if (!budget) return;

    if (button.dataset.action === 'edit') {
      startEditing(budget);
      return;
    }

    if (button.dataset.action === 'delete'
      && await confirmAppAction('Este presupuesto mensual se eliminará.')) {
      button.disabled = true;
      try {
        await deleteBudgetApi(budget.id);
        showAppToast('Presupuesto eliminado correctamente.');
        if (editingBudgetId === budget.id) resetForm();
        await loadBudgets();
      } catch (error) {
        showAppToast(error.message, 'error');
      } finally {
        button.disabled = false;
      }
    }
  });

  monthInput.addEventListener('change', () => {
    resetForm();
    loadBudgets();
  });
  cancelEditButton.addEventListener('click', resetForm);

  try {
    categories = await getCategoriesApi('gasto', true);
    const activeCategories = categories.filter((category) => category.is_active);
    categorySelect.replaceChildren(new Option('Selecciona una categoría', ''));
    activeCategories.forEach((category) => {
      categorySelect.add(new Option(category.name, String(category.id)));
    });
    resetForm();
    await loadBudgets();
  } catch (error) {
    setTableMessage(`No se pudieron cargar las categorías: ${error.message}`);
    showAppToast(error.message, 'error');
  }
});
