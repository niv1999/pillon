import { activeVersion, atLocalTime, dayKey, localDoses, prune, reminderPayload, shiftDay, timeZoneNow, weekday } from './schedule.js';
import { readState, updateState } from './storage.js';
import { appearanceControls, esc, firstLook, formatTime, icon, medicationsView, pill, settingsView, tabs, todayView, updateDoseCheck, weekdays, weekView } from './views.js';
import './mascot.js';

const main = document.querySelector('#screen');
const nav = document.querySelector('#tabbar');
const editor = document.querySelector('#editor');
const reminderDialog = document.querySelector('#reminder');
const toast = document.querySelector('#toast');
const statuses = {
    backend: 'Reminders are temporarily offline. Changes are saved on this device and will sync when you reconnect.',
    storage: 'Couldn’t save your changes. Try again.',
    permission: 'Couldn’t enable notifications. Check your notification permissions and internet connection.',
};
let palette;
let state;
let view = 'today';
let selectedDay = dayKey();
let shownDay = selectedDay;
let activeReminder;
let draft;
let toastTimer;
let synchronization = Promise.resolve();
let registration;
let pendingNotificationId;
const syncStatus = {};

function active() {
    return state.medications.flatMap(med => {
        const version = activeVersion(med);
        return version ? [{ id: med.id, version }] : [];
    }).sort((a, b) => a.version.name.localeCompare(b.version.name, 'en-US'));
}

function render() {
    if (!state || !palette) return;
    const today = dayKey();
    const views = {
        today: () => todayView(palette, state, syncStatus, today),
        week: () => weekView(palette, state, today, selectedDay),
        medications: () => medicationsView(palette, active()),
        settings: () => settingsView(state, syncStatus),
    };
    main.innerHTML = views[view]();
    nav.innerHTML = tabs(view);
    shownDay = today;
}

function toastText(text) {
    clearTimeout(toastTimer);
    toast.textContent = text;
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 6200);
}

async function api(route, { key = state.setupKey, body, method = body === undefined ? 'GET' : 'PUT' } = {}) {
    const response = await fetch('./api/' + route, {
        method, cache: 'no-store', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Backend returned ' + response.status);
    return response.json();
}

function sync() {
    if (!state?.setupKey) return synchronization;
    synchronization = synchronization.catch(() => {}).then(async () => {
        const current = await readState();
        if (!current.setupKey) return;
        try {
            const response = await api('schedule', { key: current.setupKey, body: reminderPayload(current) });
            syncStatus.next = response.next;
            syncStatus.error = current.subscription && !response.subscribed ? 'Your notification connection expired. Tap Reconnect.' : null;
        } catch {
            syncStatus.error = statuses.backend;
        }
        if (view === 'settings') render();
        const notice = main.querySelector('[data-sync-notice]');
        if (notice) {
            notice.textContent = syncStatus.error ?? '';
            notice.hidden = !syncStatus.error;
        }
    });
    return synchronization;
}

async function change(update, updateView = render) {
    state = await updateState(update);
    updateView();
    void sync();
    return state;
}

function findDose(id, snapshot = state) {
    if (!id || !/^[a-f0-9-]{36}\.\d{4}-\d{2}-\d{2}$/i.test(id)) return undefined;
    return localDoses(snapshot, id.slice(-10)).find(dose => dose.id === id);
}

async function take(id) {
    let didChange = false;
    await change(snapshot => {
        const dose = findDose(id, snapshot);
        if (!dose || dose.day > dayKey()) return false;
        const previous = snapshot.records[id];
        const taken = previous?.taken ? null : Date.now();
        if (taken || previous?.snooze) snapshot.records[id] = { dose, taken, snooze: previous?.snooze ?? null };
        else delete snapshot.records[id];
        didChange = true;
    }, () => {
        if (!didChange) return;
        if (shownDay !== dayKey()) render();
        else updateDoseCheck(main, palette, state, id, view, view === 'week' ? selectedDay : shownDay);
    });
    if (!didChange) return;
    if (reminderDialog.open) reminderDialog.close();
}

async function snooze(id) {
    let didChange = false;
    await change(snapshot => {
        const dose = findDose(id, snapshot);
        const current = snapshot.medications.find(med => med.id === dose?.medicationId);
        const slot = current && activeVersion(current)?.slots.find(item => item.id === dose?.slotId);
        if (!dose || !slot?.reminder || snapshot.records[id]?.taken) return false;
        snapshot.records[id] = { dose, taken: null, snooze: Date.now() + snapshot.snooze * 60_000 };
        didChange = true;
    });
    if (!didChange) return;
    reminderDialog.close();
    toastText('Reminder snoozed');
}

function openReminder(id) {
    if (id === 'test') {
        view = 'settings';
        render();
        toastText('Test notification received');
        return;
    }
    const dose = findDose(id);
    if (!dose) {
        if (id) toastText('This dose is no longer on your schedule');
        return;
    }
    if (view !== 'today' || shownDay !== dayKey()) {
        view = 'today';
        render();
    }
    activeReminder = dose.id;
    const taken = state.records[id]?.taken;
    const canSnooze = active().some(({ version }) => version.slots.some(slot => slot.id === dose.slotId && slot.reminder));
    reminderDialog.innerHTML = `<header class="dialog-head"><h2 id="reminder-title"><bdi>${esc(dose.name)}</bdi></h2>
        <button class="icon-button secondary" data-action="close-reminder" aria-label="Close">${icon('close')}</button></header>
        <div class="dialog-body reminder-form">${pill(palette, dose.look)}
        <p class="sub">${taken ? 'Already marked as taken' : `<time>${formatTime(dose.time)}</time>`}</p>
        ${dose.notes ? `<p><bdi>${esc(dose.notes)}</bdi></p>` : ''}
        ${taken ? '<button class="soft" data-action="close-reminder">Close</button>' : `<div class="cluster">
        <button class="primary" data-action="reminder-take">${icon('check')} Taken</button>
        ${canSnooze ? `<button class="soft" data-action="reminder-snooze">${icon('clock')} Snooze for ${state.snooze} min</button>` : ''}</div>`}</div>`;
    if (editor.open) editor.close();
    if (!reminderDialog.open) reminderDialog.showModal();
}

function openEditor(id) {
    const existing = active().find(item => item.id === id);
    draft = existing ? { id, ...structuredClone(existing.version) } : {
        id: null, name: '', kind: 'medication', notes: '', look: { ...firstLook },
        days: [0, 1, 2, 3, 4, 5, 6], slots: [{ id: crypto.randomUUID(), time: '08:00', reminder: true }],
    };
    editor.innerHTML = `<form id="med-form">
        <header class="dialog-head"><h2 id="editor-title">${existing ? 'Edit medication or vitamin' : 'Add medication or vitamin'}</h2>
        <button class="icon-button secondary" type="button" data-action="close-editor" aria-label="Close">${icon('close')}</button></header>
        <div class="dialog-body">
        <section class="card flow"><label class="field">Name<input name="name" dir="auto" value="${esc(draft.name)}" required maxlength="90" placeholder="Medication or vitamin name"></label>
        <div class="cluster" id="kinds"></div><label class="field">Notes <span class="mini">Optional</span><textarea name="notes" dir="auto" maxlength="500" placeholder="A note for yourself">${esc(draft.notes)}</textarea></label></section>
        <section class="card flow"><h3>Days and times</h3><div id="frequencies"></div><div id="times"></div>
        <button class="text-button" type="button" data-action="add-time">+ Add a time</button></section>
        <section class="card"><h3>Pill appearance</h3><div id="appearance"></div></section>
        <p class="notice" id="editor-error" role="alert" hidden></p></div>
        <footer class="dialog-save">${existing ? '<button class="danger" type="button" data-action="remove-med">Remove</button>' : ''}
        <button class="primary" type="submit">Save</button></footer></form>`;
    renderEditorParts();
    editor.showModal();
}

function renderEditorParts(part) {
    if (part == null || part === 'kinds') {
        editor.querySelector('#kinds').innerHTML = [['medication','Medication'], ['vitamin','Vitamin']].map(([id, label]) =>
            `<button class="chip" type="button" data-action="kind" data-kind="${id}" aria-pressed="${draft.kind === id}">${label}</button>`).join('');
    }
    if (part == null || part === 'frequency') {
        const all = draft.days.length === 7;
        editor.querySelector('#frequencies').innerHTML = `<div class="cluster">
            <button class="chip" type="button" data-action="all-days" aria-pressed="${all}">Every day</button>
            <button class="chip" type="button" data-action="some-days" aria-pressed="${!all}">Selected days</button></div>
            ${!all ? `<div class="weekday-buttons settings-actions">${weekdays.map((name, day) =>
                `<button class="chip" type="button" data-action="day" data-day="${day}" aria-pressed="${draft.days.includes(day)}">${name}</button>`
            ).join('')}</div>` : ''}`;
    }
    if (part == null || part === 'times') {
        editor.querySelector('#times').innerHTML = `<div class="times">${draft.slots.map((slot, index) => `<div class="time-row">
            <input type="time" value="${slot.time}" data-slot="${index}" data-field="time" required aria-label="Dose time ${index + 1}">
            <label>${icon('bell')} Reminder<input type="checkbox" data-slot="${index}" data-field="reminder" ${slot.reminder ? 'checked' : ''}></label>
            ${draft.slots.length > 1 ? `<button class="icon-button secondary" type="button" data-action="remove-time" data-slot="${index}" aria-label="Remove dose time ${index + 1}">${icon('close')}</button>` : ''}
            </div>`).join('')}</div>`;
    }
    if (part == null || part === 'look') editor.querySelector('#appearance').innerHTML = appearanceControls(palette, draft.look);
}

function editorError(message) {
    const error = editor.querySelector('#editor-error');
    error.hidden = false;
    error.textContent = message;
}

async function saveEditor(form) {
    const inputs = new FormData(form);
    const plan = { ...draft, name: inputs.get('name').trim(), notes: inputs.get('notes').trim() };
    if (!plan.name || !plan.days.length || plan.slots.some(slot => !slot.time)) {
        editorError('Enter a name, a time, and at least one day.');
        return;
    }
    if (new Set(plan.slots.map(slot => slot.time)).size !== plan.slots.length) {
        editorError('Choose a different time for each dose.');
        return;
    }
    const { id, ...version } = plan;
    version.slots = version.slots.map(({ id, time, reminder }) => ({ id, time, reminder }));
    await change(snapshot => {
        const now = Date.now();
        const existing = snapshot.medications.find(med => med.id === id);
        const previous = existing && activeVersion(existing);
        if (existing && !previous) return false;
        if (previous) {
            for (const [doseId, record] of Object.entries(snapshot.records)) {
                if (record.dose.medicationId !== id || !record.snooze) continue;
                const slot = version.slots.find(slot => slot.id === record.dose.slotId);
                if (slot?.reminder && slot.time === record.dose.time && version.days.includes(weekday(record.dose.day))) continue;
                if (record.taken) record.snooze = null;
                else delete snapshot.records[doseId];
            }
            previous.until = now;
            existing.versions.push({ ...version, from: now, until: null });
        } else {
            snapshot.medications.push({
                id: crypto.randomUUID(),
                versions: [{ ...version, from: atLocalTime(dayKey(), '00:00', timeZoneNow()), until: null }],
            });
        }
    });
    editor.close();
    toastText('Saved');
}

function editAction(button) {
    const { action, kind, day, slot, shape, color } = button.dataset;
    switch (action) {
        case 'kind': draft.kind = kind; renderEditorParts('kinds'); break;
        case 'all-days': draft.days = [0, 1, 2, 3, 4, 5, 6]; renderEditorParts('frequency'); break;
        case 'some-days':
            if (draft.days.length === 7) draft.days = [weekday(dayKey())];
            renderEditorParts('frequency');
            break;
        case 'day':
            draft.days = draft.days.includes(+day) ? draft.days.filter(value => value !== +day) : [...draft.days, +day].sort();
            renderEditorParts('frequency');
            break;
        case 'add-time': {
            const used = new Set(draft.slots.map(item => item.time));
            const time = Array.from({ length: 1440 }, (_, offset) => {
                const minute = (480 + offset) % 1440;
                return String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
            }).find(value => !used.has(value));
            if (time) draft.slots.push({ id: crypto.randomUUID(), time, reminder: true });
            renderEditorParts('times');
            break;
        }
        case 'remove-time': draft.slots.splice(+slot, 1); renderEditorParts('times'); break;
        case 'shape': draft.look = { shape, color: palette.shapes.find(item => item.id === shape).colors[0].id }; renderEditorParts('look'); break;
        case 'color':
            draft.look.color = color;
            editor.querySelector('#look-preview').innerHTML = pill(palette, draft.look);
            for (const option of editor.querySelectorAll('[data-color]')) option.setAttribute('aria-pressed', String(option === button));
            break;
        case 'close-editor': editor.close(); break;
        case 'remove-med':
            if (!confirm('Remove this medication or vitamin? Past doses will stay in your history.')) break;
            void change(snapshot => {
                const medication = snapshot.medications.find(item => item.id === draft.id);
                const version = medication && activeVersion(medication);
                if (version) version.until = Date.now();
            }).then(() => editor.close()).catch(() => toastText(statuses.storage));
            break;
    }
}

async function connect(form) {
    const key = String(new FormData(form).get('key')).trim();
    let connected;
    try {
        connected = await api('connect', { key, method: 'POST' });
    } catch {
        toastText('Couldn’t connect. Check the setup code and your internet connection.');
        return;
    }
    await change(snapshot => { snapshot.setupKey = connected.key; });
    toastText('Connected. You can now enable notifications.');
}

async function enableNotifications() {
    try {
        const permissionRequest = Notification.permission === 'granted' ? 'granted' : Notification.requestPermission();
        if (await permissionRequest !== 'granted') { render(); return; }
        const [config, worker] = await Promise.all([api('config'), registration]);
        if (!worker) throw Error('Service worker unavailable');
        const paddedKey = config.publicKey.replace(/-/g, '+').replace(/_/g, '/');
        const key = Uint8Array.from(atob(paddedKey.padEnd(Math.ceil(paddedKey.length / 4) * 4, '=')), c => c.charCodeAt(0));
        let subscription = await worker.pushManager.getSubscription();
        if (subscription && syncStatus.error && syncStatus.next !== undefined) {
            await subscription.unsubscribe();
            subscription = null;
        }
        subscription ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        await change(snapshot => { snapshot.subscription = subscription.toJSON(); });
        await synchronization;
    } catch {
        syncStatus.error = statuses.permission;
        render();
    }
}

function consumeRoute() {
    const url = new URL(location.href);
    const id = url.searchParams.get('dose');
    if (!id) return;
    url.searchParams.delete('dose');
    history.replaceState(null, '', url);
    openReminder(id);
}

document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.tab) {
        view = button.dataset.tab;
        render();
        window.scrollTo(0, 0);
        main.focus({ preventScroll: true });
        return;
    }
    if (editor.contains(button) && button.dataset.action) { editAction(button); return; }
    const { action, id, day, offset } = button.dataset;
    switch (action) {
        case 'new': openEditor(); break;
        case 'edit': openEditor(id); break;
        case 'take': void take(id).catch(() => toastText(statuses.storage)); break;
        case 'choose-day': selectedDay = day; render(); break;
        case 'move-week': selectedDay = shiftDay(selectedDay, +offset); render(); break;
        case 'close-reminder': reminderDialog.close(); break;
        case 'reminder-take': void take(activeReminder).catch(() => toastText(statuses.storage)); break;
        case 'reminder-snooze': void snooze(activeReminder).catch(() => toastText(statuses.storage)); break;
        case 'enable': void enableNotifications(); break;
        case 'test':
            void api('test', { method: 'POST', body: {} }).then(() => toastText('Test notification sent'))
                .catch(() => toastText('Couldn’t send a test notification.'));
            break;
    }
});

document.addEventListener('submit', event => {
    if (event.target.id === 'med-form' || event.target.id === 'connect-form') {
        event.preventDefault();
        const handler = event.target.id === 'med-form' ? saveEditor : connect;
        void handler(event.target).catch(() => toastText(statuses.storage));
    }
});

document.addEventListener('change', event => {
    const input = event.target;
    if (input.id === 'snooze-setting') {
        void change(snapshot => { snapshot.snooze = +input.value; }).catch(() => toastText(statuses.storage));
    } else if (input.dataset.field) {
        draft.slots[+input.dataset.slot][input.dataset.field] = input.type === 'checkbox' ? input.checked : input.value;
    }
});

if ('serviceWorker' in navigator) {
    registration = navigator.serviceWorker.register('./sw.js', { type: 'module' })
        .then(() => navigator.serviceWorker.ready).catch(() => undefined);
    navigator.serviceWorker.addEventListener('message', event => {
        if (event.data?.type === 'open-dose') {
            if (state && palette) openReminder(event.data.id);
            else pendingNotificationId = event.data.id;
        }
    });
}

window.addEventListener('online', () => void sync());
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state) {
        void readState().then(snapshot => {
            const changed = snapshot.revision !== state.revision || shownDay !== dayKey();
            state = snapshot;
            if (changed) render();
            consumeRoute();
            void sync();
        });
    }
});
setInterval(() => { if (shownDay !== dayKey()) render(); }, 30_000);

try {
    [palette, state] = await Promise.all([
        fetch('./assets/pills/palette.json').then(response => response.json()),
        updateState(snapshot => { prune(snapshot); }),
    ]);
    render();
    consumeRoute();
    if (pendingNotificationId) openReminder(pendingNotificationId);
    void sync();
} catch {
    main.innerHTML = '<h1>Pillon</h1><p class="notice">Your data is unavailable right now. Try reopening Pillon.</p>';
}
