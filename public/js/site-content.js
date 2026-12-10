(function () {
  'use strict';

  var CONTENT_API = 'https://the-website-dev.plat1num.dpdns.org/api/public-content';
  var DEFAULT_ORDER = ['announcements', 'instructions', 'promo', 'links', 'issues', 'moreInfo', 'navigation'];

  function makeText(tag, text, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = String(text == null ? '' : text);
    return node;
  }

  function safeUrl(value) {
    try {
      var url = new URL(String(value || ''), window.location.href);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
    } catch (e) {
      return '';
    }
  }

  function makeLink(item, isNavigation) {
    var url = safeUrl(item.url);
    if (!url) return null;
    var link = document.createElement('a');
    link.className = 'game-link' + (isNavigation ? ' managed-nav-link' : '');
    link.textContent = item.name || url;
    if (item.open === 'opensiteinside' && typeof window.openSiteInside === 'function') {
      link.href = '#';
      link.addEventListener('click', function (event) {
        event.preventDefault();
        window.openSiteInside(url);
      });
    } else {
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    return link;
  }

  function renderAnnouncements(host, items) {
    host.replaceChildren();
    items.forEach(function (item) {
      var box = document.createElement('div');
      box.className = 'privacy-box managed-announcement';
      box.appendChild(makeText('strong', item.name || 'Announcement'));
      var content = String(item.content || '');
      content.split(/\r?\n/).forEach(function (line) {
        var p = makeText('div', line);
        box.appendChild(p);
      });
      host.appendChild(box);
    });
    host.hidden = items.length === 0;
  }

  function renderPromos(host, items) {
    host.replaceChildren();
    items.forEach(function (item) {
      var card = document.createElement('div');
      card.className = 'promo-banner';
      var lines = String(item.content || '').split(/\r?\n/);
      if (lines[0]) card.appendChild(makeText('div', lines[0], 'promo-banner-badge'));
      var link = makeLink(item, false);
      if (link) {
        link.classList.remove('game-link');
        link.classList.add('promo-banner-title');
        link.target = '_blank';
        card.appendChild(link);
      } else {
        card.appendChild(makeText('div', item.name || 'Promotion', 'promo-banner-title'));
      }
      if (lines.slice(1).join('\n')) card.appendChild(makeText('div', lines.slice(1).join(' '), 'promo-banner-desc'));
      host.appendChild(card);
    });
    host.hidden = items.length === 0;
  }

  function renderLinks(host, items, isNavigation) {
    host.replaceChildren();
    items.forEach(function (item) {
      var link = makeLink(item, isNavigation);
      if (link) host.appendChild(link);
    });
    host.hidden = items.length === 0;
  }

  function placeModules(root, layout) {
    var nodes = {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-site-module]'), function (node) {
      nodes[node.getAttribute('data-site-module')] = node;
    });
    var order = Array.isArray(layout) ? layout.slice() : DEFAULT_ORDER.slice();
    DEFAULT_ORDER.forEach(function (key) {
      if (order.indexOf(key) === -1) order.push(key);
    });
    order.forEach(function (key) {
      if (nodes[key]) root.appendChild(nodes[key]);
    });
  }

  async function loadManagedContent() {
    var root = document.getElementById('managed-layout-root');
    if (!root) return;
    try {
      var response = await fetch(CONTENT_API, { method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store' });
      if (!response.ok) throw new Error('Content API returned HTTP ' + response.status);
      var data = await response.json();
      if (!data || !Array.isArray(data.items)) throw new Error('Invalid content response');
      var items = data.items.filter(function (item) { return item && item.enabled !== false; });
      items.sort(function (a, b) {
        var ao = Number(a.order);
        var bo = Number(b.order);
        if (!Number.isFinite(ao)) ao = Number(a.id) || 0;
        if (!Number.isFinite(bo)) bo = Number(b.id) || 0;
        return ao - bo;
      });
      renderAnnouncements(document.getElementById('managed-announcements'), items.filter(function (x) { return x.type === 'announcement' || (x.type === 'box' && !x.url); }));
      renderPromos(document.getElementById('managed-promo'), items.filter(function (x) { return x.type === 'promo'; }));
      renderLinks(document.getElementById('managed-links'), items.filter(function (x) { return x.type === 'link' || (x.type === 'box' && x.url); }), false);
      renderLinks(document.getElementById('managed-navigation'), items.filter(function (x) { return x.type === 'nav'; }), true);
      placeModules(root, data.settings && data.settings.layout);
      root.setAttribute('data-content-loaded', 'true');
    } catch (error) {
      console.warn('[managed-content] Could not load website content:', error);
      root.setAttribute('data-content-error', 'true');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadManagedContent, { once: true });
  } else {
    loadManagedContent();
  }
})();
