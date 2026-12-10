import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { atLocalTime, emptyState, localDoses, prune, upcoming, reminderPayload } from '../public/schedule.js';
import { formatTime, medicationsView, todayView } from '../public/views.js';

const zone = 'Asia/Jerusalem';
const takeDay = '2026-12-10';
const at = (day, time) => atLocalTime(day, time, zone);

function fixture(time = '08:00') {
    const state = emptyState();
    const id = randomUUID(), slot = randomUUID();
    const plan = {
        from: at('2026-12-09', '00:00'), until: null, name: 'Private medication', notes: 'Private note',
        look: { shape: 'capsule', color: 'blue-white' }, days: [1, 4, 5],
        slots: [{ id: slot, time, reminder: true }],
    };
    state.medications.push({ id, versions: [plan] });
    return { state, id, slot, plan };
}

test('the expected windows and daylight-saving transitions use the local dose time', () => {
    assert.equal(new Date(atLocalTime('2026-03-08', '02:30', 'America/New_York')).toISOString(), '2026-03-08T07:30:00.000Z');
    assert.equal(new Date(atLocalTime('2026-11-01', '01:30', 'America/New_York')).toISOString(), '2026-11-01T05:30:00.000Z');
    const { state } = fixture();
    assert.equal(localDoses(state, '2026-12-09', zone).length, 0);
    assert.equal(localDoses(state, takeDay, zone)[0].at, at(takeDay, '08:00'));
});

test('early completion cancels the upcoming reminder for just that dose, and undo restores it', () => {
    const { state, plan } = fixture();
    plan.slots.push({ id: randomUUID(), time: '20:00', reminder: true });
    const [morning, evening] = localDoses(state, takeDay, zone);
    const now = at(takeDay, '07:00');
    assert.deepEqual(upcoming(reminderPayload(state, zone, now), now).slice(0, 2).map(dose => dose.id), [morning.id, evening.id]);
    state.records[morning.id] = { dose: morning, taken: now, snooze: null };
    const planState = reminderPayload(state, zone, now);
    assert.equal(upcoming(planState, now)[0].id, evening.id);
    assert.doesNotMatch(JSON.stringify(planState), /Private|notes|name/);
    delete state.records[morning.id];
    assert.equal(upcoming(reminderPayload(state, zone, now), now)[0].id, morning.id);
});

test('snooze can cross midnight and a reminder with the same fire time is delivered at most once', () => {
    const { state } = fixture('23:55');
    const original = localDoses(state, takeDay, zone)[0];
    const snooze = at('2026-12-11', '00:10');
    const before = at('2026-12-11', '00:05');
    state.records[original.id] = { dose: original, taken: null, snooze };
    const schedule = reminderPayload(state, zone, before);
    const next = upcoming(schedule, before)[0];
    assert.equal(next.id, original.id);
    assert.equal(next.fire, snooze);
    assert.notEqual(upcoming(schedule, before, { [next.delivery]: snooze })[0].id, original.id);
    state.records[original.id].taken = before;
    assert.notEqual(upcoming(reminderPayload(state, zone, before), before)[0].id, original.id);
});

test('a disabled reminder remains on the checklist, and removing an item keeps past doses', () => {
    const { state, plan } = fixture();
    plan.slots[0].reminder = false;
    assert.equal(localDoses(state, takeDay, zone).length, 1);
    assert.equal(upcoming(reminderPayload(state, zone), at(takeDay, '07:00')).length, 0);
    plan.until = at(takeDay, '09:00');
    assert.equal(localDoses(state, takeDay, zone).length, 1);
    assert.equal(localDoses(state, '2026-12-11', zone).length, 0);
});

test('a Thursday-to-Friday edit removes the earlier unchecked Thursday dose and its snooze', () => {
    const { state, plan, id } = fixture();
    const atEdit = at(takeDay, '12:00');
    const friday = '2026-12-11';
    plan.from = at('2026-12-01', '00:00');
    plan.days = [4];
    const [thursdayDose] = localDoses(state, takeDay, zone);
    state.records[thursdayDose.id] = { dose: thursdayDose, taken: null, snooze: at(takeDay, '12:15') };
    plan.until = atEdit;
    const revised = { ...plan, from: atEdit, until: null, days: [5] };
    state.medications[0].versions.push(revised);

    assert.deepEqual(localDoses(state, takeDay, zone), []);
    assert.equal(localDoses(state, '2026-12-03', zone).length, 1);
    assert.equal(localDoses(state, friday, zone).length, 1);
    assert.equal(upcoming(reminderPayload(state, zone, atEdit), atEdit)[0].fire, at(friday, '08:00'));
    assert.match(medicationsView({ shapes: [] }, [{ id, version: revised }]), /Medication · Friday ·/);

    state.records[thursdayDose.id].taken = at(takeDay, '08:00');
    assert.deepEqual(localDoses(state, takeDay, zone).map(dose => dose.id), [thursdayDose.id]);
});

test('moving an elapsed dose updates Today and schedules its new time without reviving an old snooze', () => {
    const { state, plan } = fixture();
    const editTime = at(takeDay, '12:00');
    const newTime = at(takeDay, '20:00');
    const [oldDose] = localDoses(state, takeDay, zone);
    state.records[oldDose.id] = { dose: oldDose, taken: null, snooze: at(takeDay, '12:15') };
    plan.until = editTime;
    state.medications[0].versions.push({
        ...plan, from: editTime, until: null,
        slots: [{ ...plan.slots[0], time: '20:00', from: at('2026-12-11', '00:00') }],
    });

    const [rescheduled] = localDoses(state, takeDay, zone);
    assert.equal(rescheduled.id, oldDose.id);
    assert.equal(rescheduled.at, newTime);
    assert.equal(upcoming(reminderPayload(state, zone, editTime), editTime)[0].fire, newTime);
    state.records[oldDose.id].taken = oldDose.at;
    assert.notEqual(upcoming(reminderPayload(state, zone, editTime), editTime)[0].id, oldDose.id);
});

test('moving a dose to an earlier time updates the checklist without sending a retroactive reminder', () => {
    const { state, plan } = fixture('20:00');
    const editTime = at(takeDay, '12:00');
    plan.until = editTime;
    state.medications[0].versions.push({
        ...plan, from: editTime, until: null, slots: [{ ...plan.slots[0], time: '08:00' }],
    });
    assert.equal(localDoses(state, takeDay, zone)[0].time, '08:00');
    assert.equal(upcoming(reminderPayload(state, zone, editTime), editTime)[0].fire, at('2026-12-11', '08:00'));
});

test('history expires after one calendar year', () => {
    const { state, plan } = fixture();
    plan.from = at('2024-01-03', '00:00');
    const oldDose = localDoses(state, '2025-12-01', zone)[0];
    const recentDose = localDoses(state, takeDay, zone)[0];
    state.records[oldDose.id] = { dose: oldDose, taken: oldDose.at };
    state.records[recentDose.id] = { dose: recentDose, taken: recentDose.at };
    prune(state, at(takeDay, '12:00'));
    assert.deepEqual(Object.keys(state.records), [recentDose.id]);
    assert.equal(localDoses(state, oldDose.day, zone).length, 0);
});

test('the picker includes five shapes with six transparent 192px images per shape', async () => {
    const root = new URL('../public/assets/pills/', import.meta.url);
    const palette = JSON.parse(await readFile(new URL('palette.json', root), 'utf8'));
    assert.equal(palette.shapes.length, 5);
    for (const shape of palette.shapes) {
        assert.equal(shape.colors.length, 6);
        for (const color of shape.colors) {
            const asset = await readFile(new URL(color.file, root));
            assert.equal(asset.readUInt32BE(16), 192);
            assert.equal(asset.readUInt32BE(20), 192);
            assert.equal(asset[25], 6);
        }
    }
    assert.equal(palette.shapes.find(shape => shape.id === 'softgel').colors[1].id, 'teal');
    assert.equal(palette.shapes.at(-1).id, 'syringe');
});

test('the English checklist keeps Hebrew names and notes distinct from the surrounding UI', () => {
    const { state, plan } = fixture();
    plan.name = 'ויטמין D';
    plan.notes = 'עם אוכל';
    const html = todayView({ shapes: [] }, state, {}, takeDay);
    assert.match(html, /<h1>Today<\/h1>/);
    assert.match(html, /<bdi>ויטמין D<\/bdi>/);
    assert.match(html, /<bdi>עם אוכל<\/bdi>/);
    assert.equal(formatTime('00:00'), '12:00 AM');
    assert.equal(formatTime('20:30'), '8:30 PM');
});

test('Today has ten successive happiness steps for a day with ten doses', () => {
    const { state, plan } = fixture();
    plan.slots = Array.from({ length: 10 }, (_, index) =>
        ({ id: randomUUID(), time: '08:' + String(index).padStart(2, '0'), reminder: true }));
    const doses = localDoses(state, takeDay, zone);
    for (let taken = 0; taken <= 10; taken++) {
        assert.match(todayView({ shapes: [] }, state, {}, takeDay), new RegExp('data-happiness="' + taken + '"'));
        if (taken < 10) {
            const dose = doses[taken];
            state.records[dose.id] = { dose, taken: dose.at };
        }
    }
    assert.match(todayView({ shapes: [] }, emptyState(), {}, takeDay), /data-happiness="0"/);
});
