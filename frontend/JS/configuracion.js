document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  try {
    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
    document.getElementById('configName').value = profile.name;
    document.getElementById('configEmail').textContent = profile.email;
    document.getElementById('configEmail').value = profile.email;
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
  }

  const profileForm = document.getElementById('profileForm');
  profileForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!profileForm.reportValidity()) return;
    const submitButton = document.getElementById('profileSubmit');
    submitButton.disabled = true;
    submitButton.textContent = 'Guardando...';
    try {
      const profile = await updateCurrentProfileApi({
        name: document.getElementById('configName').value.trim(),
        email: document.getElementById('configEmail').value.trim(),
      });
      setCurrentUser(profile);
      showAppToast('Datos de la cuenta actualizados.');
    } catch (error) {
      showAppToast(error.message, 'error');
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = 'Guardar datos';
    }
  });

  const passwordForm = document.getElementById('passwordForm');
  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!passwordForm.reportValidity()) return;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    if (newPassword !== confirmPassword) {
      showAppToast('La nueva contraseña y la confirmación no coinciden.', 'error');
      return;
    }
    const submitButton = document.getElementById('passwordSubmit');
    submitButton.disabled = true;
    submitButton.textContent = 'Actualizando...';
    try {
      await changePasswordApi({
        current_password: document.getElementById('currentPassword').value,
        new_password: newPassword,
      });
      passwordForm.reset();
      showAppToast('Contraseña actualizada correctamente.');
    } catch (error) {
      showAppToast(error.message, 'error');
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = 'Actualizar contraseña';
    }
  });
});
