if (["hachile.org", "gpddev.github.io"].includes(location.hostname) && location.pathname.startsWith("/forum.hachile.org/")) {
  location.replace("https://forum.hachile.org/" + location.search + location.hash);
}
try { document.documentElement.dataset.theme = localStorage.getItem('forum-theme') || 'light' } catch {}
