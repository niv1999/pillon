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
export const dateLabel = (day, format) => new Intl.DateTimeFormat('he-IL', { ...format, timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
export const letters = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const firstLook = { shape: 'round-tablet', color: 'rose' };
const formats = { full: { weekday: 'long', day: 'numeric', month: 'long' }, short: { day: 'numeric', month: 'short' } };
const colorNames = {
    rose: 'ורוד', ivory: 'שמנת', lilac: 'לילך', mint: 'מנטה', 'sky-blue': 'תכלת', 'butter-yellow': 'צהוב',
    peach: 'אפרסק', 'soft-rose': 'ורוד עדין', 'coral-yellow': 'כתום וצהוב', 'red-ivory': 'אדום ושמנת',
    'blue-white': 'כחול ולבן', 'green-cream': 'ירוק ושמנת', 'violet-lilac': 'סגול ולילך', 'pink-ivory': 'ורוד ושמנת',
    apricot: 'משמש', teal: 'טורקיז', 'berry-pink': 'פטל', celadon: 'ירוק בהיר',
    lavender: 'לבנדר', 'ocean-blue': 'כחול',
};
export const shapeNames = { 'round-tablet': 'עגולה', 'oblong-tablet': 'מאורכת', capsule: 'קפסולה', softgel: 'סגלגלה' };

export function pill(palette, look = firstLook, className = '') {
    const shape = palette.shapes.find(item => item.id === look.shape) ?? palette.shapes[0];
    const variant = shape?.colors.find(item => item.id === look.color) ?? shape?.colors[0];
    const file = variant?.file ?? 'round-tablet/rose.png';
    return `<img alt="" draggable="false" class="pill ${className}" src="./assets/pills/${esc(file)}">`;
}

export function tabs(active) {
    return [
        ['today', 'היום', 'sun'], ['week', 'השבוע', 'calendar'], ['medications', 'תרופות', 'pills'], ['settings', 'הגדרות', 'settings'],
    ].map(([tab, label, image]) => `<button type="button" class="tab" data-tab="${tab}" ${tab === active ? 'aria-current="page"' : ''}>
        ${icon(image)}<span>${label}</span></button>`).join('');
}

const add = () => `<button type="button" class="icon-button" data-action="new" aria-label="הוספת תרופה או ויטמין">${icon('plus')}</button>`;
const head = (title, sub = '', trailing = '') => `<header class="head"><div><span dir="ltr" class="wordmark">Pillon</span>
    <h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${trailing}</header>`;
const progress = (taken, total) => `<div aria-hidden="true" class="progress ${taken && taken === total ? 'full' : ''}">
    <span style="width:${total ? Math.round(taken / total * 100) : 0}%"></span></div>`;
const countTaken = (doses, model) => doses.filter(dose => model.records[dose.id]?.taken).length;

function noDoses(palette, today) {
    return `<div class="card empty">${pill(palette, { shape: 'softgel', color: 'apricot' })}
        <h2>${today ? 'אין מנות להיום' : 'אין מנות ביום הזה'}</h2>
        ${today ? '<p>כשתוסיפי תרופה או ויטמין, המנות יופיעו כאן.</p><button class="primary" data-action="new">הוסיפי תרופה או ויטמין</button>' : ''}
        </div>`;
}

function doseRow(palette, model, dose, canChange) {
    const done = Boolean(model.records[dose.id]?.taken);
    return `<button class="dose ${done ? 'done' : ''}" data-action="take" data-id="${dose.id}" aria-pressed="${done}" ${canChange ? '' : 'disabled'}>
        ${pill(palette, dose.look)}<span class="dose-copy"><strong>${esc(dose.name)}</strong>
        <span class="dose-details"><time dir="ltr">${dose.time}</time>${icon(dose.reminder ? 'bell' : 'off') }
        <span>${done ? 'נלקחה' : canChange ? 'לקחתי' : 'מתוכננת'}</span></span>
        ${dose.notes ? `<span class="mini dose-notes">${esc(dose.notes)}</span>` : ''}</span>
        <span class="check">${icon('check')}</span></button>`;
}

function doseList(palette, state, doses, canChange) {
    const groups = [
        ['בוקר', 'morning', time => time < '12:00'],
        ['צהריים', 'sun', time => time >= '12:00' && time < '17:00'],
        ['ערב', 'moon', time => time >= '17:00'],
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
    return head('היום', dateLabel(today, formats.full), add()) +
        `<section class="hero" aria-label="התקדמות להיום"><div class="hero-meta">
        <h2 class="hero-title">מנות להיום</h2><p class="hero-count">${taken} מתוך ${doses.length}</p>
        ${progress(taken, doses.length)}</div>${pill(palette, firstLook, 'hero-image')}</section>` +
        (syncStatus.error ? `<p class="section notice">${esc(syncStatus.error)}</p>` : '') +
        (doses.length ? doseList(palette, state, doses, true) : `<section class="section">${noDoses(palette, true)}</section>`);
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
            aria-label="${dateLabel(day, formats.full)}, ${taken} מתוך ${list.length}">
            <span class="day-letter">${letters[offset]}</span><span class="day-number">${+day.slice(-2)}</span>
            <span class="ratio" dir="ltr">${list.length ? taken + '/' + list.length : '—'}</span>${progress(taken, list.length)}</button>`;
    }).join('');
    return head('השבוע', 'היסטוריית המנות שלך') +
        `<div class="week-head split"><button class="icon-button secondary" data-action="move-week" data-offset="-7" aria-label="השבוע הקודם">${icon('right')}</button>
        <h2>${dateLabel(start, formats.short)} – ${dateLabel(end, formats.short)}</h2>
        <button class="icon-button secondary" data-action="move-week" data-offset="7" aria-label="השבוע הבא">${icon('left')}</button></div>
        <div class="week-grid">${days}</div><div class="day-heading split">
        <h2>${selected === today ? 'היום' : dateLabel(selected, formats.full)}</h2>
        ${doses.length ? `<span class="mini">${taken} מתוך ${doses.length}</span>` : ''}</div>
        ${doses.length ? doseList(palette, state, doses, selected <= today) : noDoses(palette, false)}`;
}

export function medicationsView(palette, active) {
    return head('התרופות שלי', 'תרופות וויטמינים', add()) +
        (active.length ? `<div class="flow">${active.map(({ id, version }) => `
        <button class="medication" data-action="edit" data-id="${id}">
            ${pill(palette, version.look)}<span class="dose-copy"><strong>${esc(version.name)}</strong>
            <span class="mini">${version.kind === 'vitamin' ? 'ויטמין' : 'תרופה'} · ${version.days.length === 7 ? 'כל יום' : 'ימים נבחרים'} ·
            <bdi>${[...version.slots].sort((a, b) => a.time.localeCompare(b.time)).map(slot => slot.time).join(', ')}</bdi></span></span>
            ${icon('edit')}
        </button>`).join('')}</div>` : noDoses(palette, true));
}

export function settingsView(state, status) {
    const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const available = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
    const connected = Boolean(state.subscription && status.next !== undefined && !status.error);
    const blocked = available && Notification.permission === 'denied';
    return head('הגדרות') + `<div class="flow">
        ${ios && !installed ? '<section class="card flow"><h2>התקנה באייפון</h2><p class="mini">ב־Safari, לחצי על ״שיתוף״ ואז ״הוספה למסך הבית״. פתחי את Pillon מהאייקון החדש כדי להפעיל התראות.</p></section>' : ''}
        <section class="card flow"><h2>התראות</h2>
        ${status.error ? `<p class="notice" role="status">${esc(status.error)}</p>` : ''}
        ${connected ? '<p class="notice installed">ההתראות מחוברות</p>' : ''}
        ${blocked ? '<p class="notice">כדי לקבל התראות, אפשרי ל־Pillon לשלוח התראות בהגדרות האייפון.</p>' : ''}
        ${!state.setupKey && (!ios || installed) ? `<form id="connect-form" class="flow"><label class="field">קוד חיבור חד־פעמי
        <input class="setup-input" name="key" dir="ltr" type="password" required autocomplete="off" placeholder="הדביקי את קוד החיבור"></label>
        <button class="primary" type="submit">חיבור התראות</button></form>` : ''}
        ${state.setupKey && available && !blocked ? `<div class="cluster settings-actions">
        <button class="primary" data-action="enable">${state.subscription ? 'רענון חיבור' : 'הפעלת התראות'}</button>
        ${connected ? '<button class="soft" data-action="test">בדיקת התראה</button>' : ''}</div>` : ''}
        <label class="split settings-actions"><span>משך הדחייה</span><select id="snooze-setting">
        ${[5, 10, 15, 30].map(minutes => `<option value="${minutes}" ${minutes === state.snooze ? 'selected' : ''}>${minutes} דקות</option>`).join('')}
        </select></label></section>
        <section class="card flow"><h2>היסטוריה</h2><p class="mini">שמות, הערות וסימוני נטילה נשמרים במכשיר הזה. אפשר לתקן סימונים עד שנה אחורה.</p></section>
    </div>`;
}

export function appearanceControls(palette, look) {
    const selected = palette.shapes.find(shape => shape.id === look.shape) ?? palette.shapes[0];
    return `<div class="look-preview" id="look-preview">${pill(palette, look)}</div>
    <div class="shapes" aria-label="צורת כדור">${palette.shapes.map(shape => `<button type="button" class="chip shape" data-action="shape"
      data-shape="${shape.id}" aria-pressed="${look.shape === shape.id}">${pill(palette, { shape: shape.id, color: shape.colors[0].id })}
      <span>${shapeNames[shape.id]}</span></button>`).join('')}</div>
    <div class="carousel" aria-label="צבעים">${selected?.colors.map(color => `<button type="button" class="chip swatch-card" data-action="color"
      data-color="${color.id}" aria-pressed="${look.color === color.id}">${pill(palette, { shape: selected.id, color: color.id })}
      <span>${colorNames[color.id] ?? color.id}</span></button>`).join('') ?? ''}</div>`;
}

export const currentDay = () => dayKey();
