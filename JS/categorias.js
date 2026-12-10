document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  const formCategoria = document.getElementById('formCategoria');
  const listaCategorias = document.getElementById('listaCategorias');

  try {
    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
    return;
  }

  async function renderCategorias() {
    try {
      const categories = await getCategoriesApi();
      listaCategorias.innerHTML = categories.map((category) => {
        const isDefault = category.user_id === null;
        const typeLabel = category.type === 'gasto' ? 'GASTO' : 'INGRESO';
        return `
          <tr>
            <td>${category.id}</td>
            <td>${category.name}</td>
            <td>${typeLabel}</td>
            <td>S/ 0.00</td>
            <td>${category.created_at.slice(0, 10)}</td>
            <td>
              <button type="button" class="btn btn-sm btn-outline-danger" data-category-id="${category.id}" ${isDefault ? 'disabled title="Categoría predeterminada"' : ''}>Eliminar</button>
            </td>
          </tr>
        `;
      }).join('');

      listaCategorias.querySelectorAll('[data-category-id]').forEach((button) => {
        button.addEventListener('click', async () => {
          if (!confirm('¿Eliminar esta categoría?')) return;
          try {
            await deleteCategoryApi(Number(button.dataset.categoryId));
            await renderCategorias();
          } catch (error) {
            alert(error.message);
          }
        });
      });
    } catch (error) {
      listaCategorias.innerHTML = `<tr><td colspan="6" class="text-danger">${error.message}</td></tr>`;
    }
  }

  formCategoria?.addEventListener('submit', async (event) => {
    event.preventDefault();

    const name = document.getElementById('nombreCategoria').value.trim();
    const frontendType = document.getElementById('tipoCategoria').value;

    if (!name || !frontendType) {
      return;
    }

    try {
      await createCategoryApi({
        name,
        type: frontendType === 'GASTO' ? 'gasto' : 'ingreso',
      });
      formCategoria.reset();
      document.getElementById('modalCategoria').style.display = 'none';
      await renderCategorias();
    } catch (error) {
      alert(error.message);
    }
  });

  document.getElementById('btnNuevaCategoria')?.addEventListener('click', () => {
    document.getElementById('modalCategoria').style.display = 'block';
  });

  document.getElementById('cerrarCategoria')?.addEventListener('click', () => {
    document.getElementById('modalCategoria').style.display = 'none';
  });

  await renderCategorias();
});
