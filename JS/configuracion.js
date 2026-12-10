document.addEventListener('DOMContentLoaded', async () => {
  if (!getAuthToken()) {
    window.location.href = 'login.html';
    return;
  }

  try {
    const profile = await getCurrentProfileApi();
    setCurrentUser(profile);
    document.getElementById('configUser').textContent = profile.name;
    document.getElementById('configEmail').textContent = profile.email;
  } catch (error) {
    clearAuthToken();
    clearCurrentUser();
    window.location.href = 'login.html';
  }
});
