document.addEventListener('DOMContentLoaded', async () => {
  const rows = document.getElementById('movementRows');
  const typeFilter = document.getElementById('movementType');
  const categoryFilter = document.getElementById('movementCategory');
  const dateFromFilter = document.getElementById('movementDateFrom');
  const dateToFilter = document.getElementById('movementDateTo');
  const pageLabel = document.getElementById('movementPageLabel');
  const previousButton = document.getElementById('movementPrevious');
  const nextButton = document.getElementById('movementNext');

  if (!getAuthToken()) {
    window.location.assign('login.html');
    return;
  }

  let pageNumber = 1;
  let pageCount = 1;
  let categoryNames = new Map();

  function showMessage(message) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.className = 'ff-table-message';
    cell.colSpan = 5;
    cell.textContent = message;
    row.appendChild(cell);
    rows.replaceChildren(row);
  }

  function renderItems(items) {
    if (items.length === 0) {
      showMessage('No hay movimientos para los filtros seleccionados.');
      return;
    }

    const fragment = document.createDocumentFragment();
    items.forEach((item) => {
      const row = document.createElement('tr');
      const values = [
        item.transaction_date,
        item.description || 'Sin descripción',
        categoryNames.get(item.category_id) || 'Sin categoría',
      ];

      values.forEach((value) => {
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
    rows.replaceChildren(fragment);
  }

  async function loadMovements() {
    if (dateFromFilter.value && dateToFilter.value && dateFromFilter.value > dateToFilter.value) {
      showMessage('La fecha inicial no puede ser posterior a la fecha final.');
      return;
    }

    showMessage('Cargando movimientos...');
    const params = {
      page: pageNumber,
      limit: 20,
      transaction_type: typeFilter.value || undefined,
      category_id: categoryFilter.value || undefined,
      date_from: dateFromFilter.value || undefined,
      date_to: dateToFilter.value || undefined,
    };

    try {
      const result = await getTransactionsApi(params);
      pageCount = Math.max(result.pages, 1);
      pageNumber = result.page;
      renderItems(result.items);
      pageLabel.textContent = `${result.total} movimiento${result.total === 1 ? '' : 's'} · Página ${pageNumber} de ${pageCount}`;
      previousButton.disabled = pageNumber <= 1;
      nextButton.disabled = pageNumber >= pageCount;
    } catch (error) {
      showMessage(error.message || 'No se pudieron cargar los movimientos.');
      pageLabel.textContent = '';
      previousButton.disabled = true;
      nextButton.disabled = true;
    }
  }

  try {
    await getCurrentProfileApi();
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      clearAuthToken();
      clearCurrentUser();
      window.location.assign('login.html');
    } else {
      showMessage(`No se pudo verificar la sesión: ${error.message}`);
    }
    return;
  }

  try {
    const categories = await getCategoriesApi('', true);
    categoryNames = new Map(categories.map((category) => [category.id, category.name]));
    categories.forEach((category) => {
      const option = document.createElement('option');
      option.value = category.id;
      option.textContent = category.name;
      categoryFilter.appendChild(option);
    });
  } catch (error) {
    showMessage(`No se pudieron cargar las categorías: ${error.message}`);
    return;
  }

  [typeFilter, categoryFilter, dateFromFilter, dateToFilter].forEach((filter) => {
    filter.addEventListener('change', () => {
      pageNumber = 1;
      loadMovements();
    });
  });
  previousButton.addEventListener('click', () => {
    if (pageNumber > 1) {
      pageNumber -= 1;
      loadMovements();
    }
  });
  nextButton.addEventListener('click', () => {
    if (pageNumber < pageCount) {
      pageNumber += 1;
      loadMovements();
    }
  });
  window.addEventListener('financeflow:transactions-changed', () => {
    pageNumber = 1;
    loadMovements();
  });
  window.addEventListener('financeflow:categories-changed', async () => {
    try {
      const categories = await getCategoriesApi('', true);
      categoryNames = new Map(categories.map((category) => [category.id, category.name]));
      renderItems((await getTransactionsApi({
        page: pageNumber,
        limit: 20,
        transaction_type: typeFilter.value || undefined,
        category_id: categoryFilter.value || undefined,
        date_from: dateFromFilter.value || undefined,
        date_to: dateToFilter.value || undefined,
      })).items);
    } catch (error) {
      showMessage(error.message);
    }
  });

  await loadMovements();
});
