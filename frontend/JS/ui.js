function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function showAppToast(message, type = 'success') {
  let container = document.getElementById('appToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.className = 'ff-toast-container';
    container.id = 'appToastContainer';
    container.setAttribute('aria-live', 'polite');
    container.setAttribute('aria-atomic', 'false');
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `ff-toast is-${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.textContent = message;
  container.appendChild(toast);
  window.setTimeout(() => toast.remove(), 4500);
}

function confirmAppAction(message, title = 'Confirmar acción') {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'ff-confirm-dialog';
    const heading = document.createElement('h2');
    heading.textContent = title;
    const description = document.createElement('p');
    description.textContent = message;
    const actions = document.createElement('div');
    actions.className = 'ff-confirm-actions';
    const cancelButton = document.createElement('button');
    cancelButton.type = 'button';
    cancelButton.className = 'ff-confirm-cancel';
    cancelButton.textContent = 'Cancelar';
    const confirmButton = document.createElement('button');
    confirmButton.type = 'button';
    confirmButton.className = 'ff-confirm-delete';
    confirmButton.textContent = 'Continuar';
    actions.append(cancelButton, confirmButton);
    dialog.append(heading, description, actions);
    document.body.appendChild(dialog);

    let completed = false;
    const finish = (confirmed) => {
      if (completed) return;
      completed = true;
      dialog.close();
      dialog.remove();
      resolve(confirmed);
    };

    cancelButton.addEventListener('click', () => finish(false));
    confirmButton.addEventListener('click', () => finish(true));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(false);
    });
    dialog.showModal();
  });
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}
