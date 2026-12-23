/* Notification worker. Registered once per feed with that feed's scope, /@handle
   (src/lib/feedPush.ts), so a feed's notifications belong to that feed's installed app.
   It caches nothing and handles no page requests. Rules are tested in src/test/feedPush.test.ts. */
const feedOf = (url) => {
  try {
    const m = /^\/(?:@|feed\/)([^/?#]+)/.exec(new URL(url, self.location.origin).pathname);
    return m && m[1] !== 'topic' ? m[1] : null;
  } catch (e) { return null; }
};
const typeOf = (url) => {
  const m = /\/(daily|weekly|story)(?:\/|$)/.exec(String(url || ''));
  return m ? m[1] : 'update';
};
/* By feed and type: a newer daily replaces an older daily, never a weekly. */
const tagFor = (feed, type) => `${feed || 'feed'}:${type}`;
/* An open tab is reused only when it is in the same feed. Never the Desk, dashboard or another feed. */
const pickClient = (clients, url) => {
  const feed = feedOf(url);
  if (!feed) return null;
  return clients.find((c) => feedOf(c.url) === feed) || null;
};
self.curatrPush = { feedOf, typeOf, tagFor, pickClient };

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/* When the payload can't be read: this scope's own feed name and icon, never Curatr's. */
const identity = async () => {
  const feed = feedOf(self.registration.scope);
  let name = feed || 'New update';
  if (feed) {
    try {
      const r = await fetch(`/@${feed}/manifest.webmanifest`);
      if (r.ok) { const m = await r.json(); name = m.short_name || m.name || name; }
    } catch (e) { /* keep the handle */ }
  }
  return { name, icon: feed ? `/@${feed}/install-icon-192.png` : undefined };
};

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let p = null;
    try { p = event.data ? event.data.json() : null; if (p && p.notification) p = p.notification; } catch (e) { p = null; }
    let title = p && p.title;
    let icon = p && p.icon;
    if (!title || !icon) { const id = await identity(); title = title || id.name; icon = icon || id.icon; }
    const url = (p && p.url) || self.registration.scope;
    const options = { body: (p && p.body) || '', tag: tagFor(feedOf(self.registration.scope) || feedOf(url), typeOf(url)), data: { url } };
    if (icon) options.icon = icon;
    await self.registration.showNotification(title, options);
  })());
});

self.addEventListener('notificationclick', (event) => {
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.notification.close();
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = pickClient(open, url);
    if (tab && 'focus' in tab) {
      try { await tab.focus(); if ('navigate' in tab) await tab.navigate(url); return; } catch (e) { /* open a new one */ }
    }
    await self.clients.openWindow(url);
  })());
});
