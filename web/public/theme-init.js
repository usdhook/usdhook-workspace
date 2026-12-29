try {
  if (localStorage.getItem('usdhook_theme') === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
} catch (_) {}
