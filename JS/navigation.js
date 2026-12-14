(() => {
  const navItems = [
    { key: 'dashboard', label: 'Dashboard', href: 'Dashboard.html', icon: 'bi-grid-1x2-fill' },
    { key: 'movimientos', label: 'Movimientos', href: 'gastos.html', icon: 'bi-arrow-left-right' },
    { key: 'registrar-gasto', label: 'Registrar gasto', href: 'gastos.html?accion=nuevo', icon: 'bi-dash-circle' },
    { key: 'registrar-ingreso', label: 'Registrar ingreso', href: 'ingresos.html?accion=nuevo', icon: 'bi-plus-circle' },
    { key: 'categorias', label: 'Categorías', href: 'categorias.html', icon: 'bi-tags' },
    { key: 'presupuestos', label: 'Presupuestos', href: 'gastos.html#resumenCategoriasGasto', icon: 'bi-pie-chart' },
    { key: 'metas', label: 'Metas de ahorro', href: 'metas.html', icon: 'bi-bullseye' },
    { key: 'reportes', label: 'Reportes', href: 'reportes.html', icon: 'bi-bar-chart-line' },
    { key: 'configuracion', label: 'Configuración', href: 'configuracion.html', icon: 'bi-gear' },
  ];

  function currentNavKey() {
    const page = window.location.pathname.split('/').pop().toLowerCase();
    const params = new URLSearchParams(window.location.search);

    if (page === 'dashboard.html') return 'dashboard';
    if (page === 'gastos.html') {
      if (params.get('accion') === 'nuevo') return 'registrar-gasto';
      if (window.location.hash === '#resumenCategoriasGasto') return 'presupuestos';
      return 'movimientos';
    }
    if (page === 'ingresos.html') return 'registrar-ingreso';
    if (page === 'categorias.html') return 'categorias';
    if (page === 'metas.html') return 'metas';
    if (page === 'reportes.html') return 'reportes';
    if (page === 'configuracion.html') return 'configuracion';
    return '';
  }

  function initializeNavigation() {
    if (typeof getAuthToken !== 'function' || !getAuthToken()) {
      window.location.replace('login.html');
      return;
    }

    document.body.classList.add('ff-has-nav');

    const activeKey = currentNavKey();
    const sidebar = document.createElement('aside');
    sidebar.className = 'ff-sidebar';
    sidebar.id = 'ffSidebar';
    sidebar.setAttribute('aria-label', 'Navegación principal');

    const links = navItems.map((item) => {
      const active = item.key === activeKey;
      return `
        <a class="ff-nav-link${active ? ' active' : ''}" href="${item.href}"${active ? ' aria-current="page"' : ''}>
          <i class="bi ${item.icon}" aria-hidden="true"></i>
          <span>${item.label}</span>
        </a>
      `;
    }).join('');

    sidebar.innerHTML = `
      <a class="ff-nav-brand" href="Dashboard.html" aria-label="FinanceFlow, ir al Dashboard">
        <span class="ff-nav-brand-mark"><i class="bi bi-gem" aria-hidden="true"></i></span>
        <span>
          <span class="ff-nav-brand-name">FinanceFlow</span>
          <span class="ff-nav-brand-caption">Tus finanzas, en orden</span>
        </span>
      </a>
      <p class="ff-nav-label">Menú principal</p>
      <nav class="ff-nav-links">${links}</nav>
      <span class="ff-nav-spacer"></span>
      <div class="ff-nav-divider" aria-hidden="true"></div>
      <a class="ff-nav-link ff-nav-link-logout" href="login.html" data-action="logout">
        <i class="bi bi-box-arrow-right" aria-hidden="true"></i>
        <span>Cerrar sesión</span>
      </a>
    `;

    const overlay = document.createElement('button');
    overlay.type = 'button';
    overlay.className = 'ff-nav-overlay';
    overlay.setAttribute('aria-label', 'Cerrar menú');
    overlay.tabIndex = -1;

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'ff-menu-toggle';
    toggle.setAttribute('aria-controls', sidebar.id);

    document.body.prepend(overlay);
    document.body.prepend(sidebar);
    document.body.prepend(toggle);

    const mobileQuery = window.matchMedia('(max-width: 900px)');

    function menuIsOpen() {
      return mobileQuery.matches
        ? document.body.classList.contains('ff-menu-open')
        : !document.body.classList.contains('ff-nav-collapsed');
    }

    function setMenuOpen(open) {
      if (mobileQuery.matches) {
        document.body.classList.toggle('ff-menu-open', open);
      } else {
        document.body.classList.toggle('ff-nav-collapsed', !open);
      }

      sidebar.setAttribute('aria-hidden', String(!open));
      sidebar.toggleAttribute('inert', !open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
      toggle.innerHTML = `<i class="bi ${open ? 'bi-x-lg' : 'bi-list'}" aria-hidden="true"></i>`;
    }

    setMenuOpen(!mobileQuery.matches);
    toggle.addEventListener('click', () => setMenuOpen(!menuIsOpen()));
    overlay.addEventListener('click', () => setMenuOpen(false));

    sidebar.addEventListener('click', (event) => {
      const link = event.target.closest('a');
      if (!link) return;

      if (link.dataset.action === 'logout') {
        clearAuthToken();
        if (typeof clearCurrentUser === 'function') clearCurrentUser();
      }
      setMenuOpen(false);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menuIsOpen()) {
        setMenuOpen(false);
        toggle.focus();
      }
    });

    mobileQuery.addEventListener('change', () => setMenuOpen(!mobileQuery.matches));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeNavigation, { once: true });
  } else {
    initializeNavigation();
  }
})();
