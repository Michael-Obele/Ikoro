// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Bug fixes that cross the alarm/store boundary: DST + timezone wall-clock preservation (BUG-4),
 * recurring alarm completion from the ringing screen (BUG-6), and one-tap missed-alarm recovery (P1-5).
 */

vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn() } }));
vi.mock('#lib/alarms/plugin', () => ({ IkoroAlarm: { addListener: vi.fn() } }));

const { db } = await import('#lib/db/schema');
const { createList, createTask, deleteTask, getTask, updateTask } = await import('#lib/db/repo');
const { setScheduler } = await import('#lib/alarms/scheduler');
const {
	markTaskDoneForAlarm,
	remindMissedLater,
	rescheduleForTimeChange
} = await import('#lib/alarms/lifecycle');
const { deriveAlarmAt, rederiveForZoneChange } = await import('#lib/utils/time');
const { onCalendarForLocal } = await import('#lib/alarms/systemd');
const { hashId } = await import('#lib/utils/id');
import type { AlarmRequest, AlarmScheduler, ScheduleOutcome } from '#lib/alarms/types';

class FakeScheduler implements AlarmScheduler {
	readonly platform = 'android' as const;
	pending = new Set<string>();
	scheduled: AlarmRequest[] = [];
	cancelled: string[] = [];

	async ensureReady() {
		return { notifications: 'granted' as const, exact: 'granted' as const, fullScreenIntent: 'granted' as const };
	}
	async schedule(alarm: AlarmRequest): Promise<ScheduleOutcome> {
		this.scheduled.push(alarm);
		const platformId = String(hashId(alarm.taskId));
		this.pending.add(platformId);
		return { ok: true, platformId, exact: true };
	}
	async cancel(platformId: string) {
		this.cancelled.push(platformId);
		this.pending.delete(platformId);
	}
	async getPending() {
		return new Set(this.pending);
	}
	onAction(_handler: (taskId: string) => void): void {}
}

let fake: FakeScheduler;
let listId: string;

beforeEach(async () => {
	await db.tasks.clear();
	await db.lists.clear();
	fake = new FakeScheduler();
	setScheduler(fake);
	listId = (await createList('Tasks')).id;
});

afterEach(() => {
	setScheduler(null);
});

function withTz<T>(tz: string, fn: () => Promise<T> | T): Promise<T> {
	const original = process.env.TZ;
	process.env.TZ = tz;
	return Promise.resolve()
		.then(fn)
		.finally(() => {
			process.env.TZ = original;
		});
}

describe('timezone / clock change', () => {
	it('rederiveForZoneChange preserves the local wall-clock across an offset shift', async () => {
		const utc = await withTz('UTC', () => deriveAlarmAt('2026-10-05', '09:30'));
		expect(utc).toBe('2026-10-05T09:30:00.000Z');

		const eastern = await withTz('America/New_York', () =>
			rederiveForZoneChange({ dueDate: '2026-10-05', dueTime: '09:30', alarmAt: utc })
		);
		expect(eastern).toBe('2026-10-05T13:30:00.000Z');

		await withTz('America/New_York', () => {
			const local = new Date(eastern as string);
			expect(local.getHours()).toBe(9);
			expect(local.getMinutes()).toBe(30);
		});
	});

	it('onCalendarForLocal emits explicit LOCAL wall-clock, matching Android after re-derivation', () => {
		expect(onCalendarForLocal('2026-10-05', '09:30')).toBe('2026-10-05 09:30:00');
		expect(onCalendarForLocal(null, '09:30')).toBeNull();
	});

	it('rescheduleForTimeChange re-arms the pending alarm with the same hashId in the current zone', async () => {
		const day = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
		const original = await withTz('UTC', () =>
			createTask({
				listId,
				title: 'Fixed appointment',
				dueDate: day,
				dueTime: '09:30',
				alarmAt: deriveAlarmAt(day, '09:30')
			})
		);
		await updateTask(original.id, { alarmId: String(hashId(original.id)) });
		fake.pending.add(String(hashId(original.id)));

		const { expected, wallClock } = await withTz('America/New_York', async () => {
			await rescheduleForTimeChange();
			const at = deriveAlarmAt(day, '09:30');
			const local = new Date(at as string);
			return { expected: at, wallClock: [local.getHours(), local.getMinutes()] };
		});

		const after = await getTask(original.id);
		expect(expected).not.toBe(original.alarmAt);
		expect(after?.alarmAt).toBe(expected);
		expect(wallClock).toEqual([9, 30]);
		expect(fake.cancelled).toEqual([String(hashId(original.id))]);
		expect(fake.scheduled).toHaveLength(1);
		expect(fake.scheduled[0].at).toBe(after?.alarmAt);
		expect(fake.scheduled[0].taskId).toBe(original.id);
		// One platform alarm per task: the re-arm uses the stable hashId, never a new slot.
		expect(fake.pending.size).toBe(1);
		expect(after?.alarmId).toBe(String(hashId(original.id)));
	});

	it('does not overwrite a snoozed alarm with the wall-clock time', async () => {
		const snoozeAt = new Date(Date.now() + 5 * 60_000).toISOString();
		const task = await createTask({
			listId,
			title: 'Snoozed',
			dueDate: '2026-10-05',
			dueTime: '09:30',
			alarmAt: snoozeAt
		});
		await updateTask(task.id, {
			alarmId: String(hashId(task.id)),
			alarmFiredAt: new Date(Date.now() - 60_000).toISOString()
		});
		fake.pending.add(String(hashId(task.id)));

		await rescheduleForTimeChange();

		expect((await getTask(task.id))?.alarmAt).toBe(snoozeAt);
		expect(fake.scheduled).toHaveLength(0);
	});
});

describe('markTaskDoneForAlarm', () => {
	it('advances a repeating task and arms its next occurrence', async () => {
		const future = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
		const task = await createTask({
			listId,
			title: 'Take medication',
			dueDate: future,
			dueTime: '09:30',
			repeat: 'daily',
			alarmAt: new Date(Date.now() - 60_000).toISOString()
		});

		const outcome = await markTaskDoneForAlarm(task.id);

		const after = await getTask(task.id);
		expect(outcome?.ok).toBe(true);
		expect(after?.completedAt).toBeNull();
		expect(after?.dueDate).not.toBe(task.dueDate);
		expect(after?.alarmAt).toBe(deriveAlarmAt(after?.dueDate ?? null, '09:30'));
		expect(fake.scheduled).toHaveLength(1);
	});

	it('completes a one-off task without arming anything', async () => {
		const task = await createTask({
			listId,
			title: 'One off',
			dueDate: '2026-10-05',
			alarmAt: new Date(Date.now() - 60_000).toISOString()
		});

		const outcome = await markTaskDoneForAlarm(task.id);

		expect(outcome).toBeNull();
		expect((await getTask(task.id))?.completedAt).not.toBeNull();
		expect(fake.scheduled).toHaveLength(0);
	});
});

describe('remindMissedLater', () => {
	it('arms a missed alarm 5 minutes from now under the same hashId', async () => {
		const now = new Date('2026-10-05T12:00:00.000Z');
		const task = await createTask({
			listId,
			title: 'Missed',
			dueDate: '2026-10-05',
			dueTime: '09:30',
			alarmAt: '2026-10-05T09:30:00.000Z'
		});

		const outcome = await remindMissedLater(task.id, 5, now);

		expect(outcome?.ok).toBe(true);
		expect((await getTask(task.id))?.alarmAt).toBe('2026-10-05T12:05:00.000Z');
		expect(fake.scheduled).toHaveLength(1);
		expect(fake.scheduled[0].at).toBe('2026-10-05T12:05:00.000Z');
		expect((await getTask(task.id))?.alarmId).toBe(String(hashId(task.id)));
	});

	it('never resurrects a deleted or completed task', async () => {
		const deleted = await createTask({ listId, title: 'deleted', alarmAt: '2026-10-05T09:30:00.000Z' });
		const done = await createTask({ listId, title: 'done', alarmAt: '2026-10-05T09:30:00.000Z' });
		await deleteTask(deleted.id);
		await updateTask(done.id, { completedAt: '2026-10-05T10:00:00.000Z' });

		expect(await remindMissedLater(deleted.id)).toBeNull();
		expect(await remindMissedLater(done.id)).toBeNull();
		expect(fake.scheduled).toHaveLength(0);
	});
});
