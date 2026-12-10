document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  const formMeta = document.getElementById('formMeta');
  const listaMetas = document.getElementById('listaMetas');

  try {
    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
    return;
  }

  async function renderMetas() {
    try {
      const goals = await getGoalsApi();
      listaMetas.innerHTML = goals.map((goal) => `
        <article class="meta-card">
          <h3>${goal.name}</h3>
          <p>Objetivo: ${formatMoney(Number(goal.target_amount))}</p>
          <p>Ahorrado: ${formatMoney(Number(goal.current_amount))}</p>
          <div class="progress">
            <div class="progress-bar" style="width: ${Math.min(Number(goal.progress_percentage), 100)}%"></div>
          </div>
          <small>${Number(goal.progress_percentage).toFixed(0)}% completado</small>
          <div class="mt-2"><button type="button" class="btn btn-sm btn-outline-danger" data-goal-id="${goal.id}">Eliminar</button></div>
        </article>
      `).join('');

      listaMetas.querySelectorAll('[data-goal-id]').forEach((button) => {
        button.addEventListener('click', async () => {
          if (!confirm('¿Eliminar esta meta?')) return;
          try {
            await deleteGoalApi(Number(button.dataset.goalId));
            await renderMetas();
          } catch (error) {
            alert(error.message);
          }
        });
      });
    } catch (error) {
      listaMetas.innerHTML = `<div class="alert alert-danger">${error.message}</div>`;
    }
  }

  formMeta?.addEventListener('submit', async (event) => {
    event.preventDefault();

    const payload = {
      name: document.getElementById('nombreMeta').value.trim(),
      description: '',
      target_amount: document.getElementById('montoMeta').value,
      deadline: document.getElementById('fechaLimite').value || null,
    };

    const initialSaved = Number(document.getElementById('ahorradoMeta').value || 0);

    if (!payload.name || !payload.target_amount) {
      return;
    }

    try {
      const goal = await createGoalApi(payload);
      if (initialSaved > 0) {
        await addGoalContributionApi(goal.id, {
          amount: initialSaved,
          contribution_date: new Date().toISOString().slice(0, 10),
          description: 'Ahorro inicial',
        });
      }

      formMeta.reset();
      document.getElementById('modalMeta').style.display = 'none';
      await renderMetas();
    } catch (error) {
      alert(error.message);
    }
  });

  document.getElementById('btnNuevaMeta')?.addEventListener('click', () => {
    document.getElementById('modalMeta').style.display = 'block';
  });

  document.getElementById('cerrarModalMeta')?.addEventListener('click', () => {
    document.getElementById('modalMeta').style.display = 'none';
  });

  await renderMetas();
});
