document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  const formGasto = document.getElementById('formGasto');
  const listaGastos = document.getElementById('listaGastos');
  const selectCategoria = document.getElementById('categoria');
  const filtroCategoria = document.getElementById('filtroCategoria');
  const resumenCategoriaSeleccionada = document.getElementById('categoriaSeleccionadaResumen');
  const resumenCategorias = document.getElementById('resumenCategoriasGasto');
  const usarFechaActual = document.getElementById('usarFechaActual');
  const fechaInput = document.getElementById('fecha');
  const fechaContainer = document.getElementById('fechaPersonalizadaContainer');
  let editingExpenseId = null;
  let categoryOptions = [];

  try {
    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
    return;
  }

  function setDefaultDate() {
    const today = new Date().toISOString().slice(0, 10);
    if (fechaInput) fechaInput.value = today;
  }

  function toggleCustomDate() {
    const useCurrent = usarFechaActual && usarFechaActual.checked;
    if (fechaContainer) fechaContainer.classList.toggle('d-none', useCurrent);
    if (useCurrent) setDefaultDate();
  }

  async function renderCategoryOptions() {
    categoryOptions = await getCategoriesApi('gasto');
    const options = categoryOptions.map((category) => `<option value="${category.id}">${category.name}</option>`).join('');
    if (selectCategoria) selectCategoria.innerHTML = `<option value="">Seleccione categoría</option>${options}`;
    if (filtroCategoria) filtroCategoria.innerHTML = `<option value="">Todas las categorías</option>${options}`;
  }

  async function renderCategorySummary() {
    if (!resumenCategorias) return;
    try {
      const charts = await getDashboardChartsApi();
      const totals = new Map(charts.expenses_by_category.map((item) => [item.category_id, item.total]));

      resumenCategorias.innerHTML = categoryOptions.map((category) => {
        const gastado = Number(totals.get(category.id) || 0);
        return `
          <div class="budget-card success">
            <div class="budget-header">
              <span class="budget-name">${category.name}</span>
              <span class="budget-badge">Gastado</span>
            </div>
            <div class="budget-amount">${formatMoney(gastado)}</div>
            <span class="budget-meta">Presupuesto: Pendiente de implementar</span>
          </div>
        `;
      }).join('');
    } catch (error) {
      resumenCategorias.innerHTML = `<div class="alert alert-danger">${error.message}</div>`;
    }
  }

  async function renderGastos() {
    try {
      const params = {
        transaction_type: 'gasto',
        limit: 100,
      };
      if (filtroCategoria?.value) params.category_id = filtroCategoria.value;

      const page = await getTransactionsApi(params);
      const categoryNames = new Map(categoryOptions.map((item) => [item.id, item.name]));

      listaGastos.innerHTML = page.items.map((gasto) => `
        <tr>
          <td>${gasto.id}</td>
          <td>${categoryNames.get(gasto.category_id) || 'Sin categoría'}</td>
          <td>${gasto.description || 'Sin descripción'}</td>
          <td>${formatMoney(Number(gasto.amount))}</td>
          <td>${gasto.transaction_date}</td>
          <td>
            <button type="button" class="btn btn-sm btn-outline-primary me-2" data-action="edit" data-id="${gasto.id}">Editar</button>
            <button type="button" class="btn btn-sm btn-outline-danger" data-action="delete" data-id="${gasto.id}">Eliminar</button>
          </td>
        </tr>
      `).join('');

      listaGastos.querySelectorAll('button[data-action]').forEach((button) => {
        button.addEventListener('click', async () => {
          const id = Number(button.dataset.id);
          const action = button.dataset.action;

          if (action === 'delete') {
            if (!confirm('¿Eliminar este gasto?')) return;
            try {
              await deleteTransactionApi(id);
              await renderGastos();
              await renderCategorySummary();
            } catch (error) {
              alert(error.message);
            }
            return;
          }

          if (action === 'edit') {
            const expense = page.items.find((item) => item.id === id);
            if (!expense) return;
            editingExpenseId = id;
            selectCategoria.value = expense.category_id;
            document.getElementById('descripcion').value = expense.description || '';
            document.getElementById('monto').value = expense.amount;
            fechaInput.value = expense.transaction_date;
            usarFechaActual.checked = false;
            fechaContainer.classList.remove('d-none');
            document.getElementById('modalGasto').style.display = 'block';
          }
        });
      });
    } catch (error) {
      listaGastos.innerHTML = `<tr><td colspan="6" class="text-danger">${error.message}</td></tr>`;
    }
  }

  formGasto?.addEventListener('submit', async (event) => {
    event.preventDefault();

    const payload = {
      category_id: Number(selectCategoria.value),
      type: 'gasto',
      description: document.getElementById('descripcion').value.trim(),
      amount: document.getElementById('monto').value,
      transaction_date: usarFechaActual.checked ? new Date().toISOString().slice(0, 10) : fechaInput.value,
    };

    if (!payload.category_id || !payload.amount || !payload.transaction_date) return;

    try {
      if (editingExpenseId) {
        await updateTransactionApi(editingExpenseId, payload);
      } else {
        await createTransactionApi(payload);
      }

      formGasto.reset();
      editingExpenseId = null;
      setDefaultDate();
      usarFechaActual.checked = true;
      toggleCustomDate();
      document.getElementById('modalGasto').style.display = 'none';
      await renderGastos();
      await renderCategorySummary();
    } catch (error) {
      alert(error.message);
    }
  });

  filtroCategoria?.addEventListener('change', renderGastos);
  usarFechaActual?.addEventListener('change', toggleCustomDate);
  selectCategoria?.addEventListener('change', () => {});

  document.getElementById('btnNuevoGasto')?.addEventListener('click', () => {
    editingExpenseId = null;
    formGasto.reset();
    setDefaultDate();
    usarFechaActual.checked = true;
    toggleCustomDate();
    document.getElementById('modalGasto').style.display = 'block';
  });

  document.getElementById('cerrarModal')?.addEventListener('click', () => {
    document.getElementById('modalGasto').style.display = 'none';
    editingExpenseId = null;
  });

  setDefaultDate();
  usarFechaActual.checked = true;
  toggleCustomDate();
  await renderCategoryOptions();
  await renderGastos();
  await renderCategorySummary();
});
