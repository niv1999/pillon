import { dayKey, localDoses, shiftDay, weekday } from './schedule.js';

const glyphs = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19m0-14-1.4 1.4M6.4 17.6 5 19"/>',
    morning: '<path d="M2 18h20M5 22h14m-7-20v4M3.5 10l2 2m15-2-2 2M7 18a5 5 0 0 1 10 0"/>',
    moon: '<path d="M21 14a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z"/><path d="M18 3v4m-2-2h4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4m-7 7h2m3 0h2m-7 3h2"/>',
    pills: '<path d="M16.7 4.3a4.5 4.5 0 0 1 0 6.4l-6 6a4.5 4.5 0 1 1-6.4-6.4l6-6a4.5 4.5 0 0 1 6.4 0ZM7.5 7.5l6.4 6.4"/><path d="M16 15a3.5 3.5 0 1 1-1 5.1"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m10 3-.6 2.4-1.8 1L5.2 6l-2 3.5 1.7 1.8v2L3.2 15l2 3.5 2.4-.5 1.8 1 .6 2.5h4l.6-2.5 1.8-1 2.4.5 2-3.5-1.7-1.7v-2l1.7-1.8-2-3.5-2.4.5-1.8-1L14 3Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m5 12 4 4 10-10"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 8-2 8-2 9h16c0-1-2-1-2-9m-8 12a2 2 0 0 0 4 0"/>',
    off: '<path d="m3 3 18 18M6 8c0 8-2 8-2 9h12M18 13c0-1 0-2 0-5a6 6 0 0 0-9-5m1 17a2 2 0 0 0 4 0"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    edit: '<path d="m14 5 5 5M4 20l4-.8L20 7l-3-3L5 16l-1 4Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};

export const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${glyphs[name]}</svg>`;
export const esc = (value = '') => String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
export const dateLabel = (day, format) => new Intl.DateTimeFormat('en-US', { ...format, timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
const clock = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit', hour12: true });
export const formatTime = time => clock.format(new Date('1970-01-01T' + time + ':00Z'));
const fullWeekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const weekdays = fullWeekdays.map(name => name.slice(0, 3));
const dayList = new Intl.ListFormat('en-US', { type: 'conjunction', style: 'short' });
export const firstLook = { shape: 'round-tablet', color: 'rose' };
const formats = { full: { weekday: 'long', day: 'numeric', month: 'long' }, short: { day: 'numeric', month: 'short' } };
const colorNames = {
    rose: 'Pink', ivory: 'Ivory', lilac: 'Lilac', mint: 'Mint', 'sky-blue': 'Sky blue', 'butter-yellow': 'Butter yellow',
    peach: 'Peach', 'soft-rose': 'Soft rose', 'coral-yellow': 'Coral & yellow', 'red-ivory': 'Red & ivory',
    'blue-white': 'Blue & white', 'green-cream': 'Green & cream', 'violet-lilac': 'Violet & lilac', 'pink-ivory': 'Pink & ivory',
    apricot: 'Apricot', teal: 'Teal', 'berry-pink': 'Berry pink', celadon: 'Light green',
    lavender: 'Lavender', 'ocean-blue': 'Ocean blue',
};
export const shapeNames = { 'round-tablet': 'Round', 'oblong-tablet': 'Oblong', capsule: 'Capsule', softgel: 'Softgel', syringe: 'Syringe' };

export function pill(palette, look = firstLook, className = '') {
    const shape = palette.shapes.find(item => item.id === look.shape) ?? palette.shapes[0];
    const variant = shape?.colors.find(item => item.id === look.color) ?? shape?.colors[0];
    const file = variant?.file ?? 'round-tablet/rose.png';
    return `<img alt="" draggable="false" class="pill ${className}" src="./assets/pills/${esc(file)}">`;
}

export function tabs(active) {
    return [
        ['today', 'Today', 'sun'], ['week', 'This week', 'calendar'], ['medications', 'Meds', 'pills'], ['settings', 'Settings', 'settings'],
    ].map(([tab, label, image]) => `<button type="button" class="tab" data-tab="${tab}" ${tab === active ? 'aria-current="page"' : ''}>
        ${icon(image)}<span>${label}</span></button>`).join('');
}

const add = () => `<button type="button" class="icon-button" data-action="new" aria-label="Add a medication or vitamin">${icon('plus')}</button>`;
const head = (title, sub = '', trailing = '') => `<header class="head"><div><span dir="ltr" class="wordmark">Pillon
    <img class="brand-mark" src="./assets/icons/brand-mark.png?v=2" alt=""></span>
    <h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${trailing}</header>`;
const progressWidth = (taken, total) => (total ? Math.round(taken / total * 100) : 0) + '%';
const allTaken = (taken, total) => taken > 0 && taken === total;
const progress = (taken, total) => `<div aria-hidden="true" class="progress ${allTaken(taken, total) ? 'full' : ''}">
    <span style="width:${progressWidth(taken, total)}"></span></div>`;
const countTaken = (doses, model) => doses.filter(dose => model.records[dose.id]?.taken).length;
const happiness = (taken, total) => total ? Math.round(10 * taken / total) : 0;
const doseStatus = (done, canChange) => done ? 'Taken' : canChange ? 'Mark as taken' : 'Scheduled';
const countLabel = (taken, total) => `${taken} of ${total}`;
const dayRatio = (taken, total) => total ? taken + '/' + total : '—';
const dayLabel = (day, taken, total) => `${dateLabel(day, formats.full)}, ${countLabel(taken, total)} doses taken`;

function emptyCard(palette, title, showAdd = false) {
    return `<div class="card empty">${pill(palette, { shape: 'softgel', color: 'apricot' })}
        <h2>${title}</h2>
        ${showAdd ? '<button class="primary" data-action="new">Add a medication or vitamin</button>' : ''}
        </div>`;
}

function doseRow(palette, model, dose, canChange) {
    const done = Boolean(model.records[dose.id]?.taken);
    return `<button class="dose ${done ? 'done' : ''}" data-action="take" data-id="${dose.id}" aria-pressed="${done}" ${canChange ? '' : 'disabled'}>
        ${pill(palette, dose.look)}<span class="dose-copy"><strong><bdi>${esc(dose.name)}</bdi></strong>
        <span class="dose-details"><time>${formatTime(dose.time)}</time>${icon(dose.reminder ? 'bell' : 'off') }
        <span class="dose-status">${doseStatus(done, canChange)}</span></span>
        ${dose.notes ? `<span class="mini dose-notes"><bdi>${esc(dose.notes)}</bdi></span>` : ''}</span>
        <span class="check">${icon('check')}</span></button>`;
}

function doseList(palette, state, doses, canChange) {
    const groups = [
        ['Morning', 'morning', time => time < '12:00'],
        ['Afternoon', 'sun', time => time >= '12:00' && time < '17:00'],
        ['Evening', 'moon', time => time >= '17:00'],
    ];
    return groups.map(([title, image, match]) => {
        const entries = doses.filter(dose => match(dose.time));
        return entries.length ? `<section class="section"><h2 class="part-title">${icon(image)}${title}</h2>
            <div class="flow">${entries.map(dose => doseRow(palette, state, dose, canChange)).join('')}</div></section>` : '';
    }).join('');
}

export function todayView(palette, state, syncStatus, today) {
    const doses = localDoses(state, today);
    const taken = countTaken(doses, state);
    return head('Today', dateLabel(today, formats.full), add()) +
        `<section class="hero" aria-label="Today's progress"><div class="hero-meta">
        <h2 class="hero-title">Today's doses</h2><p class="hero-count" data-dose-count>${countLabel(taken, doses.length)}</p>
        ${progress(taken, doses.length)}</div><pillon-progress-pill class="hero-image" aria-hidden="true" data-happiness="${happiness(taken, doses.length)}">
        ${pill(palette)}</pillon-progress-pill></section>` +
        `<p class="section notice" data-sync-notice ${syncStatus.error ? '' : 'hidden'}>${esc(syncStatus.error ?? '')}</p>
        <div data-dose-list>${doses.length ? doseList(palette, state, doses, true) : `<section class="section">${emptyCard(palette, 'No doses today', true)}</section>`}</div>`;
}

export function weekView(palette, state, today, selected) {
    const start = shiftDay(selected, -weekday(selected));
    const end = shiftDay(start, 6);
    const doses = localDoses(state, selected);
    const taken = countTaken(doses, state);
    const days = Array.from({ length: 7 }, (_, offset) => {
        const day = shiftDay(start, offset);
        const list = localDoses(state, day);
        const taken = countTaken(list, state);
        return `<button class="week-day" data-action="choose-day" data-day="${day}" aria-pressed="${selected === day}"
            aria-label="${dayLabel(day, taken, list.length)}">
            <span class="day-letter">${weekdays[offset]}</span><span class="day-number">${+day.slice(-2)}</span>
            <span class="ratio" dir="ltr">${dayRatio(taken, list.length)}</span>${progress(taken, list.length)}</button>`;
    }).join('');
    return head('This week') +
        `<div class="week-head split"><button class="icon-button secondary" data-action="move-week" data-offset="-7" aria-label="Previous week">${icon('left')}</button>
        <h2>${dateLabel(start, formats.short)} – ${dateLabel(end, formats.short)}</h2>
        <button class="icon-button secondary" data-action="move-week" data-offset="7" aria-label="Next week">${icon('right')}</button></div>
        <div class="week-grid">${days}</div><div class="day-heading split">
        <h2>${selected === today ? 'Today' : dateLabel(selected, formats.full)}</h2>
        <span class="mini" data-dose-count ${doses.length ? '' : 'hidden'}>${countLabel(taken, doses.length)}</span></div>
        <div data-dose-list>${doses.length ? doseList(palette, state, doses, selected <= today) : emptyCard(palette, 'No doses that day')}</div>`;
}

function updateProgress(bar, taken, total) {
    bar.classList.toggle('full', allTaken(taken, total));
    bar.firstElementChild.style.width = progressWidth(taken, total);
}

export function updateDoseCheck(screen, palette, state, id, view, displayedDay) {
    if (view !== 'today' && view !== 'week') return;
    const day = id.slice(-10);
    const doses = localDoses(state, day);
    const taken = countTaken(doses, state);
    const total = doses.length;
    const weekTile = screen.querySelector(`.week-day[data-day="${day}"]`);
    if (weekTile) {
        weekTile.querySelector('.ratio').textContent = dayRatio(taken, total);
        weekTile.setAttribute('aria-label', dayLabel(day, taken, total));
        updateProgress(weekTile.querySelector('.progress'), taken, total);
    }
    if (day !== displayedDay) return;

    const counter = screen.querySelector('[data-dose-count]');
    counter.textContent = countLabel(taken, total);
    counter.hidden = view === 'week' && total === 0;
    if (view === 'today') {
        updateProgress(screen.querySelector('.hero .progress'), taken, total);
        screen.querySelector('pillon-progress-pill').dataset.happiness = happiness(taken, total);
    }

    const row = screen.querySelector(`.dose[data-id="${id}"]`);
    if (!row) return;
    if (doses.some(dose => dose.id === id)) {
        const done = Boolean(state.records[id]?.taken);
        row.classList.toggle('done', done);
        row.setAttribute('aria-pressed', String(done));
        row.querySelector('.dose-status').textContent = doseStatus(done, !row.disabled);
    } else {
        // A previously logged dose can disappear when cleared if its schedule was removed.
        const group = row.parentElement;
        row.remove();
        if (!group.childElementCount) group.closest('section').remove();
        if (!total) {
            const today = view === 'today';
            screen.querySelector('[data-dose-list]').innerHTML =
                today ? `<section class="section">${emptyCard(palette, 'No doses today', true)}</section>` :
                    emptyCard(palette, 'No doses that day');
        }
    }
}

function daysLabel(days) {
    if (days.length === 7) return 'Every day';
    if (days.length === 1) return fullWeekdays[days[0]];
    return dayList.format(weekdays.filter((_, index) => days.includes(index)));
}

export function medicationsView(palette, active) {
    return head('My medications', '', add()) +
        (active.length ? `<div class="flow">${active.map(({ id, version }) => `
        <button class="medication" data-action="edit" data-id="${id}">
            ${pill(palette, version.look)}<span class="dose-copy"><strong><bdi>${esc(version.name)}</bdi></strong>
            <span class="mini">${version.kind === 'vitamin' ? 'Vitamin' : 'Medication'} · ${daysLabel(version.days)} ·
            ${[...version.slots].sort((a, b) => a.time.localeCompare(b.time)).map(slot => formatTime(slot.time)).join(', ')}</span></span>
            ${icon('edit')}
        </button>`).join('')}</div>` : emptyCard(palette, 'No medications yet', true));
}

export function settingsView(state, status) {
    const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const available = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
    const connected = Boolean(state.subscription && status.next !== undefined && !status.error);
    const blocked = available && Notification.permission === 'denied';
    return head('Settings') + `<div class="flow">
        ${ios && !installed ? '<section class="card flow"><h2>Install on iPhone</h2><p class="mini">In Safari, tap Share, then Add to Home Screen. Open Pillon from its new icon to turn on notifications.</p></section>' : ''}
        <section class="card flow"><h2>Notifications</h2>
        ${status.error ? `<p class="notice" role="status">${esc(status.error)}</p>` : ''}
        ${connected ? '<p class="notice installed">Notifications are on</p>' : ''}
        ${blocked ? '<p class="notice">Allow notifications for Pillon in your device settings to receive reminders.</p>' : ''}
        ${!state.setupKey && (!ios || installed) ? `<form id="connect-form" class="flow"><label class="field">One-time setup code
        <input class="setup-input" name="key" dir="ltr" type="password" required autocomplete="off" aria-describedby="setup-code-help" placeholder="Paste the setup code"></label>
        <p class="mini" id="setup-code-help">Use the private 10-character code from the person who set up Pillon for you.</p>
        <button class="primary" type="submit">Connect</button></form>` : ''}
        ${state.setupKey && available && !blocked ? `<div class="cluster settings-actions">
        <button class="primary" data-action="enable">${state.subscription ? 'Reconnect' : 'Enable notifications'}</button>
        ${connected ? '<button class="soft" data-action="test">Send a test notification</button>' : ''}</div>` : ''}
        <label class="split settings-actions"><span>Snooze duration</span><select id="snooze-setting">
        ${[5, 10, 15, 30].map(minutes => `<option value="${minutes}" ${minutes === state.snooze ? 'selected' : ''}>${minutes} minutes</option>`).join('')}
        </select></label></section>
        <section class="card flow"><h2>History</h2><p class="mini">Medication names, notes, and dose history stay on this device. You can edit past doses for up to a year.</p></section>
    </div>`;
}

export function appearanceControls(palette, look) {
    const selected = palette.shapes.find(shape => shape.id === look.shape) ?? palette.shapes[0];
    return `<div class="look-preview" id="look-preview">${pill(palette, look)}</div>
    <div class="shapes" role="group" aria-label="Medication shape">${palette.shapes.map(shape => `<button type="button" class="chip shape" data-action="shape"
      data-shape="${shape.id}" aria-label="${esc(shapeNames[shape.id] ?? shape.id)}" aria-pressed="${look.shape === shape.id}">
      ${pill(palette, { shape: shape.id, color: shape.colors[0].id })}</button>`).join('')}</div>
    <div class="color-grid" role="group" aria-label="Appearance colors">${selected?.colors.map(color => `<button type="button" class="chip swatch-card" data-action="color"
      data-color="${color.id}" aria-label="${esc(colorNames[color.id] ?? color.id)}" aria-pressed="${look.color === color.id}">${pill(palette, { shape: selected.id, color: color.id })}</button>`).join('') ?? ''}</div>`;
}

export const currentDay = () => dayKey();
