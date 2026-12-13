document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('formCategoria');
  const rows = document.getElementById('listaCategorias');
  const modal = document.getElementById('modalCategoria');
  const formTitle = document.getElementById('tituloCategoria');
  const submitButton = form.querySelector('[type="submit"]');
  const search = document.getElementById('buscarCategoria');
  let categories = [];
  let editingCategoryId = null;
  let isSaving = false;

  if (!getAuthToken()) {
    window.location.assign('login.html');
    return;
  }

  try {
    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.assign('login.html');
    return;
  }

  function appendCell(row, value) {
    const cell = document.createElement('td');
    cell.textContent = value;
    row.appendChild(cell);
    return cell;
  }

  function createActionButton(label, action, categoryId, style = 'outline-primary') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn btn-sm btn-${style}`;
    button.dataset.action = action;
    button.dataset.categoryId = String(categoryId);
    button.textContent = label;
    return button;
  }

  function renderCategories() {
    const query = search.value.trim().toLocaleLowerCase();
    const visibleCategories = categories.filter((category) => (
      category.name.toLocaleLowerCase().includes(query)
    ));

    if (visibleCategories.length === 0) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 6;
      cell.className = 'ff-table-message';
      cell.textContent = query ? 'No se encontraron categorías.' : 'Aún no hay categorías disponibles.';
      row.appendChild(cell);
      rows.replaceChildren(row);
      return;
    }

    const fragment = document.createDocumentFragment();
    visibleCategories.forEach((category) => {
      const row = document.createElement('tr');
      if (!category.is_active) row.classList.add('is-inactive');
      appendCell(row, String(category.id));

      const nameCell = document.createElement('td');
      const icon = document.createElement('span');
      icon.className = 'ff-category-swatch';
      icon.style.setProperty('--category-color', category.color);
      const iconElement = document.createElement('i');
      iconElement.className = `bi ${category.icon}`;
      iconElement.setAttribute('aria-hidden', 'true');
      icon.appendChild(iconElement);
      nameCell.append(icon, document.createTextNode(category.name));
      row.appendChild(nameCell);

      appendCell(row, category.type === 'gasto' ? 'Gasto' : 'Ingreso');
      const statusCell = document.createElement('td');
      const status = document.createElement('span');
      status.className = `ff-category-status${category.is_active ? '' : ' is-inactive'}`;
      status.textContent = category.user_id === null
        ? 'Predeterminada'
        : (category.is_active ? 'Activa' : 'Desactivada');
      statusCell.appendChild(status);
      row.appendChild(statusCell);
      appendCell(row, category.created_at.slice(0, 10));

      const actions = document.createElement('td');
      const actionGroup = document.createElement('div');
      actionGroup.className = 'ff-category-actions';
      if (category.user_id !== null) {
        actionGroup.appendChild(createActionButton('Editar', 'edit', category.id));
        actionGroup.appendChild(createActionButton(
          category.is_active ? 'Desactivar' : 'Reactivar',
          'toggle',
          category.id,
          category.is_active ? 'outline-secondary' : 'outline-success',
        ));
        actionGroup.appendChild(createActionButton('Eliminar', 'delete', category.id, 'outline-danger'));
      } else {
        const label = document.createElement('span');
        label.textContent = 'Gestionada por FinanceFlow';
        actionGroup.appendChild(label);
      }
      actions.appendChild(actionGroup);
      row.appendChild(actions);
      fragment.appendChild(row);
    });
    rows.replaceChildren(fragment);
  }

  async function loadCategories() {
    try {
      categories = await getCategoriesApi('', true);
      renderCategories();
    } catch (error) {
      showAppToast(error.message, 'error');
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 6;
      cell.className = 'ff-table-message';
      cell.textContent = `No se pudieron cargar las categorías: ${error.message}`;
      row.appendChild(cell);
      rows.replaceChildren(row);
    }
  }

  function openEditor(category = null) {
    editingCategoryId = category?.id || null;
    document.getElementById('nombreCategoria').value = category?.name || '';
    document.getElementById('tipoCategoria').value = category?.type || '';
    document.getElementById('colorCategoria').value = category?.color || '#0f9f92';
    document.getElementById('iconoCategoria').value = category?.icon || 'bi-tag';
    formTitle.textContent = category ? 'Editar categoría' : 'Nueva categoría';
    submitButton.textContent = category ? 'Guardar cambios' : 'Guardar categoría';
    modal.style.display = 'flex';
  }

  function closeEditor() {
    modal.style.display = 'none';
    form.reset();
    document.getElementById('colorCategoria').value = '#0f9f92';
    formTitle.textContent = 'Nueva categoría';
    submitButton.textContent = 'Guardar categoría';
    editingCategoryId = null;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSaving) return;

    const payload = {
      name: document.getElementById('nombreCategoria').value.trim(),
      type: document.getElementById('tipoCategoria').value,
      color: document.getElementById('colorCategoria').value,
      icon: document.getElementById('iconoCategoria').value,
    };
    if (!form.reportValidity()) return;

    isSaving = true;
    submitButton.disabled = true;
    try {
      if (editingCategoryId) {
        await updateCategoryApi(editingCategoryId, payload);
        showAppToast('Categoría actualizada correctamente.');
      } else {
        await createCategoryApi(payload);
        showAppToast('Categoría creada correctamente.');
      }
      closeEditor();
      await loadCategories();
    } catch (error) {
      showAppToast(error.message, 'error');
    } finally {
      isSaving = false;
      submitButton.disabled = false;
    }
  });

  rows.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const category = categories.find((item) => item.id === Number(button.dataset.categoryId));
    if (!category) return;

    if (button.dataset.action === 'edit') {
      openEditor(category);
      return;
    }

    if (button.dataset.action === 'toggle') {
      button.disabled = true;
      try {
        await updateCategoryApi(category.id, { is_active: !category.is_active });
        showAppToast(category.is_active ? 'Categoría desactivada.' : 'Categoría reactivada.');
        await loadCategories();
      } catch (error) {
        showAppToast(error.message, 'error');
      } finally {
        button.disabled = false;
      }
      return;
    }

    if (button.dataset.action === 'delete'
      && await confirmAppAction('La categoría solo se eliminará si no tiene movimientos ni presupuestos asociados.')) {
      button.disabled = true;
      try {
        await deleteCategoryApi(category.id);
        showAppToast('Categoría eliminada correctamente.');
        await loadCategories();
      } catch (error) {
        showAppToast(error.message, 'error');
      } finally {
        button.disabled = false;
      }
    }
  });

  document.getElementById('btnNuevaCategoria').addEventListener('click', () => openEditor());
  document.getElementById('cerrarCategoria').addEventListener('click', closeEditor);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeEditor();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.style.display === 'flex') closeEditor();
  });
  search.addEventListener('input', renderCategories);

  await loadCategories();
});
