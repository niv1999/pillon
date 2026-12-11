import { DurableObject } from 'cloudflare:workers';
import webPush from 'web-push';
import { upcoming } from '../public/schedule.js';

const grace = 5 * 60_000;
const retention = 3 * 86_400_000;
const applePushSpacing = 2_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const occurrence = /^[0-9a-f-]{36}\.\d{4}-\d{2}-\d{2}$/i;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const b64 = /^[A-Za-z0-9_-]+$/;

function json(value, status = 200) {
    return Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function reminderProfile(request, env, connecting = false) {
    const auth = request.headers.get('Authorization') ?? '';
    if (!auth.startsWith('Bearer ') || auth.length > 200) return null;
    const enc = new TextEncoder();
    const digest = value => crypto.subtle.digest('SHA-256', enc.encode(value));
    const credential = auth.slice(7);
    const shortCode = connecting && credential.length === 10;
    const input = await digest(shortCode ? credential.toUpperCase() : credential);
    const ownerKey = shortCode ? env.PILLON_SETUP_CODE : env.PILLON_SETUP_KEY;
    const testKey = shortCode ? env.PILLON_TEST_CODE : env.PILLON_TEST_KEY;
    if (ownerKey && crypto.subtle.timingSafeEqual(input, await digest(ownerKey))) return 'pillon-owner';
    if (testKey && env.PILLON_TEST_KEY && crypto.subtle.timingSafeEqual(input, await digest(testKey))) return 'pillon-test';
    return null;
}

function cleanSubscription(subscription) {
    if (!subscription) return null;
    const endpoint = new URL(subscription.endpoint);
    const { auth, p256dh } = subscription.keys;
    const allowed = endpoint.hostname.endsWith('.push.apple.com') ||
        ['fcm.googleapis.com', 'updates.push.services.mozilla.com'].includes(endpoint.hostname);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.port ||
        !allowed || subscription.endpoint.length > 2048 ||
        !b64.test(auth) || auth.length !== 22 || !b64.test(p256dh) || p256dh.length !== 87) {
        throw Error('Invalid push subscription');
    }
    return { endpoint: endpoint.href, keys: { auth, p256dh } };
}

function cleanSchedule(input) {
    const { timeZone, slots, records, revision } = input;
    if (typeof timeZone !== 'string' || timeZone.length > 80 || !Number.isSafeInteger(revision) || revision < 0 ||
        !Array.isArray(slots) || slots.length > 120 || !Array.isArray(records) || records.length > 500) {
        throw Error('Invalid schedule');
    }
    new Intl.DateTimeFormat('en', { timeZone });
    const ids = new Set();
    const safeSlots = slots.map(({ id, time, days, from }) => {
        if (!uuid.test(id) || !clock.test(time) || !Array.isArray(days) || !days.length || days.length > 7 ||
            !days.every(day => Number.isInteger(day) && day >= 0 && day <= 6) ||
            !Number.isSafeInteger(from) || ids.has(id)) throw Error('Invalid slot');
        ids.add(id);
        return { id, time, days: [...new Set(days)], from };
    });
    const safeRecords = records.map(({ id, slot, taken, snooze }) => {
        if (!occurrence.test(id) || !uuid.test(slot) || !id.startsWith(slot + '.') || typeof taken !== 'boolean' ||
            (snooze !== null && !Number.isSafeInteger(snooze))) throw Error('Invalid reminder status');
        return { id, slot, taken, snooze };
    });
    return { timeZone, slots: safeSlots, records: safeRecords, revision, subscription: cleanSubscription(input.subscription) };
}

async function sendPush(env, schedule, item) {
    const url = new URL('/', schedule.origin);
    url.searchParams.set('dose', item.id);
    const tag = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(item.delivery)))
        .toString('base64url').slice(0, 32);
    const notification = {
        title: 'Pillon',
        body: item.id === 'test' ? 'Test notification' : 'It’s time for your dose.',
        lang: 'en-US',
        dir: 'auto',
        navigate: url.href,
        tag,
        data: { id: item.id },
        mutable: true,
    };
    const request = webPush.generateRequestDetails(
        schedule.subscription,
        JSON.stringify({ web_push: 8030, mutable: true, notification }),
        {
            TTL: 300, urgency: 'high', topic: tag,
            vapidDetails: { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
        }
    );
    return fetch(request.endpoint, {
        method: request.method, headers: request.headers, body: request.body,
        redirect: 'manual', signal: AbortSignal.timeout(8000),
    });
}

function eligible(schedule, delivered, now) {
    if (!schedule?.subscription) return [];
    const carry = new Set(schedule.carry);
    return upcoming(schedule, now, delivered, now - grace)
        .filter(item => item.fire >= schedule.updatedAt || carry.has(item.delivery));
}

function nextApplePushAt(schedule, delivered) {
    if (!new URL(schedule.subscription.endpoint).hostname.endsWith('.push.apple.com')) return 0;
    // Overlapping WebKit push events can replace the same proposed notification.
    const lastDelivery = Object.values(delivered).reduce((latest, time) => Math.max(latest, time), 0);
    return lastDelivery + applePushSpacing;
}

export class DeviceReminders extends DurableObject {
    async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === '/api/test') {
            const schedule = await this.ctx.storage.get('schedule');
            if (!schedule?.subscription) return json({ error: 'No connected device' }, 409);
            try {
                const result = await sendPush(this.env, schedule, { id: 'test', delivery: 'test@' + Date.now() });
                if (!result.ok) console.warn('Test notification rejected', { status: result.status });
                return json({ sent: result.ok }, result.ok ? 200 : 502);
            } catch (error) {
                console.warn('Test notification failed', { type: error?.name });
                return json({ sent: false }, 502);
            }
        }

        let incoming;
        try {
            const body = await request.text();
            if (body.length > 90_000) return json({ error: 'Schedule too large' }, 413);
            incoming = cleanSchedule(JSON.parse(body));
        } catch {
            return json({ error: 'Invalid schedule' }, 400);
        }

        return this.ctx.blockConcurrencyWhile(async () => {
            const now = Date.now();
            const previous = await this.ctx.storage.get('schedule');
            const delivered = await this.ctx.storage.get('delivered') ?? {};
            if (previous && incoming.revision < previous.revision) {
                return json({ next: await this.ctx.storage.getAlarm(), subscribed: !!previous.subscription });
            }
            let subscription = incoming.subscription;
            if (subscription?.endpoint === await this.ctx.storage.get('expiredEndpoint')) subscription = null;
            const carry = eligible(previous, delivered, now).filter(item => item.fire <= now).map(item => item.delivery);
            const schedule = { ...incoming, subscription, origin: url.origin, carry, updatedAt: now };
            await this.ctx.storage.put('schedule', schedule);
            const next = await this.arm(schedule, delivered, now);
            return json({ next, subscribed: !!subscription });
        });
    }

    async arm(schedule, delivered, now, retryAt = null) {
        const pending = eligible(schedule, delivered, now)[0];
        if (pending) {
            const backoff = pending.fire <= now ? retryAt ?? 0 : 0;
            await this.ctx.storage.setAlarm(Math.max(pending.fire, now + 100, backoff, nextApplePushAt(schedule, delivered)));
            return pending.fire;
        }
        await this.ctx.storage.deleteAlarm();
        return null;
    }

    async alarm() {
        const started = Date.now();
        const snapshot = await this.ctx.storage.get('schedule');
        const delivered = await this.ctx.storage.get('delivered') ?? {};
        const sent = Object.fromEntries(Object.entries(delivered).filter(([, time]) => time >= started - retention));
        let retry = false;

        for (const item of eligible(snapshot, sent, started).filter(candidate => candidate.fire <= started)) {
            const latest = await this.ctx.storage.get('schedule');
            const now = Date.now();
            if (!eligible(latest, sent, now).some(candidate => candidate.delivery === item.delivery)) continue;
            if (now < nextApplePushAt(latest, sent)) break;
            let result;
            try {
                result = await sendPush(this.env, latest, item);
            } catch (error) {
                console.warn('Scheduled notification failed', { type: error?.name });
                retry = true;
                continue;
            }
            if ([404, 410].includes(result.status)) {
                await this.ctx.blockConcurrencyWhile(async () => {
                    await this.ctx.storage.put('expiredEndpoint', latest.subscription.endpoint);
                    const current = await this.ctx.storage.get('schedule');
                    if (current?.subscription?.endpoint === latest.subscription.endpoint) {
                        await this.ctx.storage.put('schedule', { ...current, subscription: null });
                    }
                });
                break;
            }
            if (!result.ok) {
                console.warn('Scheduled notification rejected', { status: result.status });
                retry = true;
                continue;
            }
            sent[item.delivery] = Date.now();
            await this.ctx.storage.put('delivered', sent);
        }

        await this.ctx.blockConcurrencyWhile(async () => {
            await this.ctx.storage.put('delivered', sent);
            const latest = await this.ctx.storage.get('schedule');
            const now = Date.now();
            await this.arm(latest, sent, now, retry ? now + 45_000 : null);
        });
    }
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const path = url.pathname;
        if (!path.startsWith('/api/')) {
            if (path === '/' && url.origin === env.PILLON_LEGACY_ORIGIN && env.PILLON_PUBLIC_ORIGIN &&
                !url.searchParams.has('legacy') && !url.searchParams.has('dose')) {
                return new Response(null, { status: 302, headers: { Location: env.PILLON_PUBLIC_ORIGIN, 'Cache-Control': 'no-store' } });
            }
            return env.ASSETS.fetch(request);
        }
        if (!env.PILLON_SETUP_KEY || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
            return json({ error: 'Push has not been configured' }, 503);
        }
        const connecting = path === '/api/connect' && request.method === 'POST';
        const profile = await reminderProfile(request, env, connecting);
        if (!profile) return json({ error: 'Invalid setup key' }, 401);
        if (connecting) return json({ key: profile === 'pillon-owner' ? env.PILLON_SETUP_KEY : env.PILLON_TEST_KEY });
        if (path === '/api/config' && request.method === 'GET') return json({ publicKey: env.VAPID_PUBLIC_KEY });
        if ((path === '/api/schedule' && request.method === 'PUT') || (path === '/api/test' && request.method === 'POST')) {
            return env.REMINDERS.get(env.REMINDERS.idFromName(profile)).fetch(request);
        }
        return json({ error: 'Not found' }, 404);
    },
};
