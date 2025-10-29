// Active l’onglet courant dans la topbar
(() => {
  const links = document.querySelectorAll('.nav__link');
  const here = location.pathname.replace(/\/+$/, '') || '/';
  links.forEach(a => {
    const href = a.getAttribute('href');
    const norm = href.replace(/\/+$/, '') || '/';
    if (norm === here) a.classList.add('is-active');
    else a.classList.remove('is-active');
  });
})();
