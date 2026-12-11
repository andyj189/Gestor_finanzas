document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  const formIngreso = document.getElementById('formIngreso');
  const listaIngresos = document.getElementById('listaIngresos');
  const categoriaIngreso = document.getElementById('categoriaIngreso');
  const filtroCategoria = document.getElementById('filtroCategoria');
  const fechaFiltro = document.getElementById('fechaFiltro');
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

  async function renderCategoriaOptions() {
    const categories = await getCategoriesApi('ingreso');
    categoryOptions = categories;
    const options = categories
      .map((category) => `<option value="${category.id}">${category.name}</option>`)
      .join('');

    categoriaIngreso.innerHTML = `<option value="">Seleccione categoría</option>${options}`;
    filtroCategoria.innerHTML = `<option value="">Todas las categorías</option>${options}`;
  }

  async function renderIngresos() {
    try {
      const page = await getTransactionsApi({
        transaction_type: 'ingreso',
        category_id: filtroCategoria.value || undefined,
        date_from: fechaFiltro?.value || undefined,
        date_to: fechaFiltro?.value || undefined,
        limit: 100,
      });

      const categoryNames = new Map(categoryOptions.map((item) => [item.id, item.name]));
      listaIngresos.innerHTML = page.items.map((income) => `
        <tr>
          <td>${income.id}</td>
          <td>${categoryNames.get(income.category_id) || 'Sin categoría'}</td>
          <td>${income.description || 'Sin descripción'}</td>
          <td>${formatMoney(Number(income.amount))}</td>
          <td>${income.transaction_date}</td>
          <td><button type="button" class="btn btn-sm btn-outline-danger" data-income-id="${income.id}">Eliminar</button></td>
        </tr>
      `).join('');

      listaIngresos.querySelectorAll('[data-income-id]').forEach((button) => {
        button.addEventListener('click', async () => {
          if (!confirm('¿Eliminar este ingreso?')) return;
          try {
            await deleteTransactionApi(Number(button.dataset.incomeId));
            await renderIngresos();
          } catch (error) {
            alert(error.message);
          }
        });
      });
    } catch (error) {
      listaIngresos.innerHTML = `<tr><td colspan="6" class="text-danger">${error.message}</td></tr>`;
    }
  }

  formIngreso?.addEventListener('submit', async (event) => {
    event.preventDefault();

    const payload = {
      category_id: Number(categoriaIngreso.value),
      type: 'ingreso',
      description: document.getElementById('descripcionIngreso').value.trim(),
      amount: document.getElementById('montoIngreso').value,
      transaction_date: document.getElementById('fechaIngreso').value,
    };

    if (!payload.category_id || !payload.amount || !payload.transaction_date) {
      return;
    }

    try {
      await createTransactionApi(payload);
      formIngreso.reset();
      document.getElementById('modalIngreso').style.display = 'none';
      await renderIngresos();
    } catch (error) {
      alert(error.message);
    }
  });

  filtroCategoria?.addEventListener('change', renderIngresos);
  fechaFiltro?.addEventListener('change', renderIngresos);

  document.getElementById('btnNuevoIngreso')?.addEventListener('click', () => {
    document.getElementById('modalIngreso').style.display = 'block';
  });

  document.getElementById('cerrarModalIngreso')?.addEventListener('click', () => {
    document.getElementById('modalIngreso').style.display = 'none';
  });

  await renderCategoriaOptions();
  await renderIngresos();
});
