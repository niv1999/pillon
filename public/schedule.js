const formatterCache = new Map();
const dayMs = 86_400_000;
export const snoozeOptions = [5, 10, 15, 30];
export const timeZoneNow = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function dateParts(at, timeZone) {
    if (!formatterCache.has(timeZone)) {
        formatterCache.set(timeZone, new Intl.DateTimeFormat('en-GB', {
            timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit',
        }));
    }
    return Object.fromEntries(formatterCache.get(timeZone).formatToParts(at).map(({ type, value }) => [type, value]));
}

export function dayKey(at = Date.now(), timeZone = timeZoneNow()) {
    const { year, month, day } = dateParts(at, timeZone);
    return [year, month, day].join('-');
}

export function shiftDay(day, offset) {
    return new Date(Date.parse(day + 'T00:00:00Z') + offset * dayMs).toISOString().slice(0, 10);
}

export const weekday = day => new Date(day + 'T00:00:00Z').getUTCDay();

function wallTime(at, timeZone) {
    const { year, month, day, hour, minute } = dateParts(at, timeZone);
    return Date.UTC(+year, month - 1, +day, +hour, +minute);
}

export function atLocalTime(day, time, timeZone) {
    const wall = Date.parse(day + 'T' + time + ':00Z');
    const offsets = [-dayMs, 0, dayMs].map(delta => {
        const sample = wall + delta;
        return wallTime(sample, timeZone) - sample;
    });
    const candidates = [...new Set(offsets)].map(offset => {
        const actual = wall - offset;
        return { actual, local: wallTime(actual, timeZone) };
    });
    return candidates.filter(candidate => candidate.local >= wall)
        .sort((a, b) => a.local - b.local || a.actual - b.actual)[0]?.actual ?? wall;
}

export function emptyState() {
    return { medications: [], records: {}, snooze: 15, setupKey: '', subscription: null, revision: 0 };
}

export function activeVersion(medication) {
    const version = medication.versions.at(-1);
    return version && version.until == null ? version : null;
}

export function doseId(slotId, day) {
    return slotId + '.' + day;
}

export function localDoses(state, day, timeZone = timeZoneNow()) {
    const found = new Map();
    const start = atLocalTime(day, '00:00', timeZone);
    const end = atLocalTime(shiftDay(day, 1), '00:00', timeZone);
    const dayOfWeek = weekday(day);
    for (const med of state.medications) {
        const versions = med.versions.filter(version => version.from < end && (version.until ?? Infinity) > start);
        if (!versions.at(-1)?.days.includes(dayOfWeek)) continue;
        for (const version of versions) {
            if (!version.days.includes(dayOfWeek)) continue;
            for (const slot of version.slots) {
                const at = atLocalTime(day, slot.time, timeZone);
                if (at < Math.max(version.from, slot.from ?? 0) || at >= (version.until ?? Infinity) || at >= end) continue;
                const id = doseId(slot.id, day);
                if (!found.has(id)) found.set(id, {
                    id, day, at, slotId: slot.id, medicationId: med.id, time: slot.time,
                    name: version.name, notes: version.notes, look: version.look, reminder: slot.reminder,
                });
            }
        }
    }
    for (const record of Object.values(state.records)) {
        if (record.taken && record.dose.day === day && !found.has(record.dose.id)) found.set(record.dose.id, record.dose);
    }
    return [...found.values()].sort((a, b) => a.at - b.at || a.name.localeCompare(b.name, 'en-US') || a.id.localeCompare(b.id));
}

export function reminderSlots(state) {
    return state.medications.flatMap(med => {
        const version = activeVersion(med);
        return version ? version.slots.filter(slot => slot.reminder).map(slot => ({
            id: slot.id, time: slot.time, days: version.days, from: Math.max(version.from, slot.from ?? 0),
        })) : [];
    });
}

export function reminderPayload(state, timeZone = timeZoneNow(), now = Date.now()) {
    const earliest = shiftDay(dayKey(now, timeZone), -2);
    const slots = reminderSlots(state);
    const records = Object.values(state.records).filter(record => record.dose.day >= earliest)
        .map(record => ({
            id: record.dose.id, slot: record.dose.slotId, taken: Boolean(record.taken),
            snooze: record.snooze ?? null,
        }));
    return { timeZone, slots, records, subscription: state.subscription, revision: state.revision };
}

export function upcoming(schedule, now, delivered = {}, earliest = now) {
    const records = new Map(schedule.records.map(record => [record.id, record]));
    const today = dayKey(now, schedule.timeZone);
    const result = new Map();
    const add = (id, slotId, fire) => {
        const delivery = id + '@' + fire;
        if (fire >= earliest && !records.get(id)?.taken && !Object.hasOwn(delivered, delivery)) {
            result.set(id, { id, slotId, fire, delivery });
        }
    };
    for (const slot of schedule.slots) {
        for (let offset = -1; offset <= 7; offset++) {
            const day = shiftDay(today, offset);
            if (!slot.days.includes(weekday(day))) continue;
            const id = doseId(slot.id, day);
            const at = atLocalTime(day, slot.time, schedule.timeZone);
            if (at >= slot.from) add(id, slot.id, records.get(id)?.snooze ?? at);
        }
        for (const record of records.values()) {
            if (record.slot !== slot.id || !record.snooze || result.has(record.id)) continue;
            if (slot.days.includes(weekday(record.id.slice(-10)))) add(record.id, slot.id, record.snooze);
        }
    }
    return [...result.values()].sort((a, b) => a.fire - b.fire || a.id.localeCompare(b.id));
}

export function prune(state, now = Date.now()) {
    const today = dayKey(now);
    const anniversary = new Date(today + 'T00:00:00Z');
    const month = anniversary.getUTCMonth();
    anniversary.setUTCFullYear(anniversary.getUTCFullYear() - 1);
    if (anniversary.getUTCMonth() !== month) anniversary.setUTCDate(0);
    const first = anniversary.toISOString().slice(0, 10);
    state.records = Object.fromEntries(Object.entries(state.records).filter(([, record]) => record.dose.day >= first));
    const cutoff = atLocalTime(first, '00:00', timeZoneNow());
    for (const med of state.medications) {
        med.versions = med.versions.filter(version => (version.until ?? Infinity) > cutoff);
        for (const version of med.versions) version.from = Math.max(version.from, cutoff);
    }
    state.medications = state.medications.filter(med => med.versions.length);
    return state;
}
