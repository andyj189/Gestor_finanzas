const toggle = document.getElementById("menuToggle");
const sidebar = document.getElementById("sidebar");
const overlay = document.getElementById("sidebarOverlay");

function updateToggleIcon() {
  const icon = toggle.querySelector("i");
  if (sidebar.classList.contains("active")) {
    icon.classList.remove("bi-list");
    icon.classList.add("bi-x");
    toggle.setAttribute("aria-label", "Cerrar menú");
  } else {
    icon.classList.remove("bi-x");
    icon.classList.add("bi-list");
    toggle.setAttribute("aria-label", "Abrir menú");
  }
}

toggle.addEventListener("click", () => {
  sidebar.classList.toggle("active");
  updateToggleIcon();
});

overlay.addEventListener("click", () => {
  sidebar.classList.remove("active");
  updateToggleIcon();
});