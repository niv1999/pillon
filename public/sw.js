import { localDoses } from './schedule.js';
import { readState } from './storage.js';

const cacheName = 'pillon-shell-v11';
const shell = [
    './', './pillon.css', './app.js', './views.js', './schedule.js', './storage.js', './mascot.js', './manifest.webmanifest',
    './assets/icons/icon-180.png?v=2', './assets/icons/icon-192.png?v=2', './assets/icons/icon-512.png?v=2', './assets/icons/brand-mark.png?v=2',
    './assets/pills/palette.json',
];
const root = new URL(self.registration.scope);

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(cacheName);
        const { shapes } = await fetch('./assets/pills/palette.json', { cache: 'reload' }).then(response => response.json());
        const art = shapes.flatMap(shape => shape.colors.map(color => './assets/pills/' + color.file));
        await cache.addAll([...shell, ...art].map(path => new Request(new URL(path, root), { cache: 'reload' })));
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        for (const key of await caches.keys()) {
            if (key.startsWith('pillon-shell-') && key !== cacheName) await caches.delete(key);
        }
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== root.origin || url.pathname.startsWith('/api/')) return;
    event.respondWith((async () => {
        if (request.destination === 'image' && url.pathname.startsWith('/assets/')) {
            const cache = await caches.open(cacheName);
            return await cache.match(request) ?? fetch(request);
        }
        try {
            return await fetch(request);
        } catch {
            const cache = await caches.open(cacheName);
            return await cache.match(request.mode === 'navigate' ? root.href : request) ?? Response.error();
        }
    })());
});

function appURL(value) {
    const url = new URL(value ?? root.href, root);
    return url.origin === root.origin && url.pathname === root.pathname ? url : root;
}

self.addEventListener('push', event => {
    event.waitUntil((async () => {
        let proposal = event.notification;
        if (!proposal && event.data) {
            try { proposal = event.data.json().notification; } catch { /* The fallback is displayed below. */ }
        }
        const url = new URL(appURL(proposal?.navigate));
        const id = url.searchParams.get('dose') ?? proposal?.data?.id;
        const isDose = typeof id === 'string' && /^[0-9a-f-]{36}\.\d{4}-\d{2}-\d{2}$/i.test(id);
        if (isDose || id === 'test') url.searchParams.set('dose', id);
        let title = proposal?.title ?? 'Pillon';
        let body = proposal?.body ?? 'Open Pillon to see your doses.';
        try {
            if (isDose) {
                const state = await readState();
                const dose = localDoses(state, id.slice(-10)).find(entry => entry.id === id);
                if (dose) title = dose.name;
                if (state.records[id]?.taken) body = 'This dose is already marked as taken.';
            }
        } catch { /* Keep the generic text if local data is temporarily unavailable. */ }
        await self.registration.showNotification(title, {
            body, lang: 'en-US', dir: 'auto', tag: proposal?.tag,
            icon: new URL('./assets/icons/icon-192.png?v=2', root).href,
            navigate: url.href, data: { url: url.href },
        });
    })());
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil((async () => {
        const target = appURL(event.notification.data?.url ?? event.notification.navigate);
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const client = windows.find(window => new URL(window.url).origin === root.origin);
        if (!client) { await self.clients.openWindow(target.href); return; }
        await client.focus();
        const id = target.searchParams.get('dose');
        if (id) client.postMessage({ type: 'open-dose', id });
    })());
});
