document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  const formMeta = document.getElementById('formMeta');
  const listaMetas = document.getElementById('listaMetas');
  const modalMeta = document.getElementById('modalMeta');
  const modalAporte = document.getElementById('modalAporteMeta');
  const formAporte = document.getElementById('formAporteMeta');
  const searchMeta = document.getElementById('buscarMeta');
  let goals = [];
  let editingGoalId = null;
  let contributionGoalId = null;
  let isSaving = false;

  try {
    await getCurrentProfileApi();
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
    return;
  }

  function setModal(modal, visible) {
    modal.style.display = visible ? 'flex' : 'none';
  }

  function renderMetas() {
    const query = searchMeta?.value.trim().toLocaleLowerCase() || '';
    const visibleGoals = goals.filter((goal) => (
      [goal.name, goal.description]
        .some((value) => String(value || '').toLocaleLowerCase().includes(query))
    ));

    if (visibleGoals.length === 0) {
      listaMetas.innerHTML = `<p class="ff-table-message">${
        query ? 'No se encontraron metas.' : 'Aún no tienes metas de ahorro.'
      }</p>`;
      return;
    }

    listaMetas.innerHTML = visibleGoals.map((goal) => `
      <article class="meta-card">
        <h3>${escapeHTML(goal.name)}</h3>
        <p>${escapeHTML(goal.description || 'Sin descripción')}</p>
        <p>Objetivo: ${formatMoney(Number(goal.target_amount))}</p>
        <p>Ahorrado: ${formatMoney(Number(goal.current_amount))}</p>
        <div class="progress">
          <div class="progress-bar" style="width: ${Math.min(Number(goal.progress_percentage), 100)}%"></div>
        </div>
        <small>${Number(goal.progress_percentage).toFixed(0)}% completado</small>
        ${goal.deadline ? `<small>Fecha límite: ${goal.deadline}</small>` : ''}
        <div class="mt-3 ff-category-actions">
          <button type="button" class="btn btn-sm btn-outline-primary" data-action="contribution" data-id="${goal.id}" ${goal.completed ? 'disabled' : ''}>Agregar ahorro</button>
          <button type="button" class="btn btn-sm btn-outline-primary" data-action="edit" data-id="${goal.id}">Editar</button>
          <button type="button" class="btn btn-sm btn-outline-danger" data-action="delete" data-id="${goal.id}">Eliminar</button>
        </div>
      </article>
    `).join('');
  }

  async function loadMetas() {
    try {
      goals = await getGoalsApi();
      renderMetas();
    } catch (error) {
      listaMetas.innerHTML = `<p class="ff-table-message">No se pudieron cargar las metas: ${error.message}</p>`;
      showAppToast(error.message, 'error');
    }
  }

  function resetGoalForm() {
    formMeta.reset();
    editingGoalId = null;
    document.getElementById('ahorradoMeta').disabled = false;
    document.getElementById('tituloMeta').textContent = 'Nueva Meta';
    formMeta.querySelector('[type="submit"]').textContent = 'Guardar';
  }

  function openGoalForm(goal = null) {
    resetGoalForm();
    if (goal) {
      editingGoalId = goal.id;
      document.getElementById('nombreMeta').value = goal.name;
      document.getElementById('descripcionMeta').value = goal.description || '';
      document.getElementById('montoMeta').value = goal.target_amount;
      document.getElementById('ahorradoMeta').value = 0;
      document.getElementById('ahorradoMeta').disabled = true;
      document.getElementById('fechaLimite').value = goal.deadline || '';
      document.getElementById('tituloMeta').textContent = 'Editar Meta';
      formMeta.querySelector('[type="submit"]').textContent = 'Guardar cambios';
    } else {
      document.getElementById('fechaLimite').value = '';
    }
    setModal(modalMeta, true);
  }

  function closeGoalForm() {
    setModal(modalMeta, false);
    resetGoalForm();
  }

  formMeta?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSaving || !formMeta.reportValidity()) return;

    const payload = {
      name: document.getElementById('nombreMeta').value.trim(),
      description: document.getElementById('descripcionMeta').value.trim(),
      target_amount: document.getElementById('montoMeta').value,
      deadline: document.getElementById('fechaLimite').value || null,
    };
    const submitButton = formMeta.querySelector('[type="submit"]');

    isSaving = true;
    submitButton.disabled = true;
    submitButton.textContent = 'Guardando...';
    try {
      if (editingGoalId) {
        await updateGoalApi(editingGoalId, payload);
        showAppToast('Meta actualizada correctamente.');
      } else {
        await createGoalApi({
          ...payload,
          initial_amount: document.getElementById('ahorradoMeta').value || '0',
          initial_contribution_date: getLocalDateString(),
        });
        showAppToast('Meta creada correctamente.');
      }
      closeGoalForm();
      await loadMetas();
    } catch (error) {
      showAppToast(error.message, 'error');
    } finally {
      isSaving = false;
      submitButton.disabled = false;
      submitButton.textContent = editingGoalId ? 'Guardar cambios' : 'Guardar';
    }
  });

  listaMetas.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const goalId = Number(button.dataset.id);
    const goal = goals.find((item) => item.id === goalId);
    if (!goal) return;

    if (button.dataset.action === 'edit') {
      openGoalForm(goal);
      return;
    }

    if (button.dataset.action === 'contribution') {
      contributionGoalId = goalId;
      document.getElementById('montoAporteMeta').value = '';
      document.getElementById('fechaAporteMeta').value = getLocalDateString();
      document.getElementById('notaAporteMeta').value = '';
      setModal(modalAporte, true);
      document.getElementById('montoAporteMeta').focus();
      return;
    }

    if (button.dataset.action === 'delete'
      && await confirmAppAction('Esta meta y sus aportes se eliminarán permanentemente.', 'Eliminar meta')) {
      button.disabled = true;
      try {
        await deleteGoalApi(goalId);
        showAppToast('Meta eliminada correctamente.');
        await loadMetas();
      } catch (error) {
        showAppToast(error.message, 'error');
      }
    }
  });

  formAporte.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!contributionGoalId || !formAporte.reportValidity()) return;
    const submitButton = formAporte.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
      await addGoalContributionApi(contributionGoalId, {
        amount: document.getElementById('montoAporteMeta').value,
        contribution_date: document.getElementById('fechaAporteMeta').value,
        description: document.getElementById('notaAporteMeta').value.trim(),
      });
      showAppToast('Ahorro agregado correctamente.');
      setModal(modalAporte, false);
      contributionGoalId = null;
      await loadMetas();
    } catch (error) {
      showAppToast(error.message, 'error');
    } finally {
      submitButton.disabled = false;
    }
  });

  document.getElementById('btnNuevaMeta')?.addEventListener('click', () => openGoalForm());
  document.getElementById('cerrarModalMeta')?.addEventListener('click', closeGoalForm);
  document.getElementById('cerrarAporteMeta')?.addEventListener('click', () => {
    setModal(modalAporte, false);
    contributionGoalId = null;
  });
  modalMeta.addEventListener('click', (event) => {
    if (event.target === modalMeta) closeGoalForm();
  });
  modalAporte.addEventListener('click', (event) => {
    if (event.target === modalAporte) setModal(modalAporte, false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (modalMeta.style.display === 'flex') closeGoalForm();
    if (modalAporte.style.display === 'flex') setModal(modalAporte, false);
  });
  searchMeta?.addEventListener('input', renderMetas);

  await loadMetas();
});
