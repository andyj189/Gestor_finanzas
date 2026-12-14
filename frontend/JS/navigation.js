document.addEventListener('DOMContentLoaded', () => {
  if (document.querySelector('.ff-sidebar')) return;

  const body = document.body;
  const pageName = decodeURIComponent(window.location.pathname)
    .split('/')
    .pop()
    .toLowerCase();
  const navigationItems = [
    { label: 'Dashboard', href: 'Dashboard.html', icon: 'bi-grid-1x2-fill', page: 'dashboard.html' },
    { label: 'Movimientos', href: 'movimientos.html', icon: 'bi-arrow-left-right', page: 'movimientos.html' },
    { label: 'Registrar gasto', href: 'gastos.html?action=new', icon: 'bi-cart-plus', page: 'gastos.html' },
    { label: 'Registrar ingreso', href: 'ingresos.html?action=new', icon: 'bi-cash-coin', page: 'ingresos.html' },
    { label: 'Categorías', href: 'categorias.html', icon: 'bi-tags', page: 'categorias.html' },
    { label: 'Presupuestos', href: 'presupuestos.html', icon: 'bi-pie-chart', page: 'presupuestos.html' },
    { label: 'Metas de ahorro', href: 'metas.html', icon: 'bi-bullseye', page: 'metas.html' },
    { label: 'Reportes', href: 'reportes.html', icon: 'bi-bar-chart-line', page: 'reportes.html' },
    { label: 'Configuración', href: 'configuracion.html', icon: 'bi-gear', page: 'configuracion.html' },
  ];

  const content = document.createElement('div');
  content.className = 'ff-page-content';
  Array.from(body.childNodes).forEach((node) => {
    if (!(node.nodeType === Node.ELEMENT_NODE && node.tagName === 'SCRIPT')) {
      content.appendChild(node);
    }
  });
  body.appendChild(content);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'ff-nav-toggle';
  toggle.setAttribute('aria-label', 'Abrir menú de navegación');
  toggle.setAttribute('aria-controls', 'financeflowNavigation');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.innerHTML = '<i class="bi bi-list" aria-hidden="true"></i>';

  const overlay = document.createElement('button');
  overlay.type = 'button';
  overlay.className = 'ff-nav-overlay';
  overlay.setAttribute('aria-label', 'Cerrar menú de navegación');

  const sidebar = document.createElement('aside');
  sidebar.className = 'ff-sidebar';
  sidebar.id = 'financeflowNavigation';
  sidebar.setAttribute('aria-label', 'Navegación principal');
  sidebar.setAttribute('aria-hidden', 'false');

  const links = navigationItems.map((item) => {
    const active = item.page === pageName;
    const current = active ? ' aria-current="page"' : '';
    const activeClass = active ? ' is-active' : '';
    return `<a class="ff-nav-link${activeClass}" href="${item.href}"${current}><i class="bi ${item.icon}" aria-hidden="true"></i><span>${item.label}</span></a>`;
  }).join('');

  sidebar.innerHTML = `
    <a class="ff-brand" href="Dashboard.html">
      <span class="ff-brand-mark"><i class="bi bi-wallet2" aria-hidden="true"></i></span>
      <span><span class="ff-brand-name">FinanceFlow</span><span class="ff-brand-caption">Tus finanzas, en orden</span></span>
    </a>
    <p class="ff-nav-section">Mi espacio</p>
    <nav class="ff-nav-links">${links}</nav>
    <div class="ff-nav-footer">
      <a class="ff-nav-link ff-logout" href="login.html"><i class="bi bi-box-arrow-right" aria-hidden="true"></i><span>Cerrar sesión</span></a>
    </div>
  `;

  body.prepend(toggle, overlay, sidebar);

  const mobileViewport = window.matchMedia('(max-width: 900px)');
  let isOpen = !mobileViewport.matches;

  function applyMenuState() {
    const mobileOpen = mobileViewport.matches && isOpen;
    const desktopCollapsed = !mobileViewport.matches && !isOpen;

    body.classList.toggle('ff-nav-expanded', mobileOpen);
    body.classList.toggle('ff-nav-collapsed', desktopCollapsed);
    body.classList.toggle('ff-nav-mobile-open', mobileOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', isOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación');
    toggle.innerHTML = `<i class="bi ${isOpen ? 'bi-x-lg' : 'bi-list'}" aria-hidden="true"></i>`;
    sidebar.setAttribute('aria-hidden', String(mobileViewport.matches && !isOpen));
    if (mobileViewport.matches) {
      body.style.overflow = mobileOpen ? 'hidden' : '';
    } else {
      body.style.overflow = '';
    }
  }

  function closeMenu() {
    isOpen = false;
    applyMenuState();
  }

  toggle.addEventListener('click', () => {
    isOpen = !isOpen;
    applyMenuState();
    if (isOpen) {
      const activeLink = sidebar.querySelector('[aria-current="page"]');
      (activeLink || sidebar.querySelector('a'))?.focus();
    }
  });
  overlay.addEventListener('click', closeMenu);
  sidebar.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (link.classList.contains('ff-logout')) {
        event.preventDefault();
        clearAuthToken();
        clearCurrentUser();
        window.location.assign('login.html');
        return;
      }
      closeMenu();
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen) closeMenu();
  });

  const handleViewportChange = () => {
    isOpen = !mobileViewport.matches;
    applyMenuState();
  };
  if (typeof mobileViewport.addEventListener === 'function') {
    mobileViewport.addEventListener('change', handleViewportChange);
  } else {
    mobileViewport.addListener(handleViewportChange);
  }
  applyMenuState();
});
