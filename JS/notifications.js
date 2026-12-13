function showToast(message, type = 'success') {
  let region = document.getElementById('ffToastRegion');
  if (!region) {
    region = document.createElement('div');
    region.id = 'ffToastRegion';
    region.className = 'ff-toast-region';
    document.body.appendChild(region);
  }

  const toast = document.createElement('div');
  const isError = type === 'error';
  toast.className = `ff-toast ${isError ? 'ff-toast--error' : 'ff-toast--success'}`;
  toast.setAttribute('role', isError ? 'alert' : 'status');
  toast.setAttribute('aria-live', isError ? 'assertive' : 'polite');

  const icon = document.createElement('i');
  icon.className = `ff-toast-icon bi ${isError ? 'bi-exclamation-circle' : 'bi-check-circle'}`;
  icon.setAttribute('aria-hidden', 'true');

  const text = document.createElement('span');
  text.className = 'ff-toast-message';
  text.textContent = message;

  const close = document.createElement('button');
  close.className = 'ff-toast-close';
  close.type = 'button';
  close.setAttribute('aria-label', 'Cerrar notificación');
  close.innerHTML = '&times;';
  close.addEventListener('click', () => toast.remove());

  toast.append(icon, text, close);
  region.appendChild(toast);
  window.setTimeout(() => toast.remove(), 5000);
}

function confirmAction(message, options = {}) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'ff-confirm-dialog';

    const content = document.createElement('div');
    content.className = 'ff-confirm-content';

    const title = document.createElement('h2');
    title.textContent = options.title || 'Confirmar acción';

    const description = document.createElement('p');
    description.textContent = message;

    const form = document.createElement('form');
    form.method = 'dialog';
    form.className = 'ff-confirm-actions';

    const cancel = document.createElement('button');
    cancel.type = 'submit';
    cancel.value = 'cancel';
    cancel.className = 'ff-confirm-cancel';
    cancel.textContent = options.cancelLabel || 'Cancelar';

    const confirm = document.createElement('button');
    confirm.type = 'submit';
    confirm.value = 'confirm';
    confirm.className = `ff-confirm-submit${options.danger ? ' danger' : ''}`;
    confirm.textContent = options.confirmLabel || 'Continuar';

    form.append(cancel, confirm);
    content.append(title, description, form);
    dialog.appendChild(content);
    document.body.appendChild(dialog);

    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'confirm');
      dialog.remove();
    }, { once: true });

    dialog.showModal();
    cancel.focus();
  });
}
