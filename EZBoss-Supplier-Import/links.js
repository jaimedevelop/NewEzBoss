function collectProductLinks() {
  if (location.pathname.startsWith('/p/')) return [];
  const results = new Map();
  const anchors = document.querySelectorAll('a[href*="/p/"]');
  for (const anchor of anchors) {
    const url = new URL(anchor.href);
    const match = url.pathname.match(/^\/p\/(?:([^/]+)\/)?(\d{9,12})\/?$/);
    if (!['www.homedepot.com', 'homedepot.com'].includes(url.hostname) || !match) continue;
    if (anchor.closest('header, footer, nav') || !anchor.getClientRects().length) continue;
    const fallback = match[1]?.replaceAll('-', ' ') || 'Product ' + match[2];
    const name = (anchor.getAttribute('aria-label') || anchor.querySelector('img[alt]')?.alt ||
      anchor.innerText || '').trim().split(/\n/)[0];
    if (!results.has(match[2]) || name) {
      results.set(match[2], { url: 'https://www.homedepot.com' + url.pathname, name: name || fallback });
    }
  }
  return [...results.values()].slice(0, 30);
}

