// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * BUG-1: native snooze re-arms the platform alarm at `now + snoozeMinutes`, but JS used to leave
 * `task.alarmAt` in the past so the next reconcile cancelled the snoozed alarm. These tests drive
 * the actual `alarmSnoozed` listener through `wireAlarmLifecycle` with a fake scheduler.
 */

const capApp = { addListener: vi.fn() };
vi.mock('@capacitor/app', () => ({ App: capApp }));

const plugin = { addListener: vi.fn() };
vi.mock('#lib/alarms/plugin', () => ({ IkoroAlarm: plugin }));

const { db } = await import('#lib/db/schema');
const { createList, createTask, getTask } = await import('#lib/db/repo');
const { setScheduler } = await import('#lib/alarms/scheduler');
const { applySnooze, syncAlarms, wireAlarmLifecycle } = await import('#lib/alarms/lifecycle');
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
		const platformId = '42';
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

beforeEach(async () => {
	await db.tasks.clear();
	await db.lists.clear();
	fake = new FakeScheduler();
	setScheduler(fake);
	plugin.addListener.mockReset();
	plugin.addListener.mockResolvedValue({ remove: vi.fn() });
	capApp.addListener.mockReset();
	capApp.addListener.mockResolvedValue({ remove: vi.fn() });
});

afterEach(() => {
	setScheduler(null);
});

function emitSnoozed(payload: { taskId: string; at?: string }) {
	const call = plugin.addListener.mock.calls.find(([event]) => event === 'alarmSnoozed');
	if (!call) throw new Error('alarmSnoozed listener was not wired');
	const [, listener] = call;
	listener(payload);
}

describe('snooze survives reconcile', () => {
	it('adopts the native snooze instant before syncAlarms, keeping alarmId and cancelling nothing', async () => {
		const list = await createList('Tasks');
		const now = Date.now();
		const task = await createTask({
			listId: list.id,
			title: 'Take medication',
			dueDate: '2026-10-05',
			dueTime: '09:30',
			alarmAt: new Date(now + 3_600_000).toISOString()
		});

		const cleanup = await wireAlarmLifecycle();
		try {
			expect(fake.scheduled).toHaveLength(1);
			const originalAlarmId = (await getTask(task.id))?.alarmId;
			expect(originalAlarmId).toBe('42');

			// The alarm rang; native re-armed it for 5 minutes later under the same hashId.
			await db.tasks.put({
				...((await db.tasks.get(task.id)) as object),
				alarmAt: new Date(now - 60_000).toISOString(),
				alarmFiredAt: new Date(now).toISOString()
			} as never);
			const snoozeAt = new Date(now + 5 * 60_000).toISOString();

			emitSnoozed({ taskId: task.id, at: snoozeAt });
			await vi.waitFor(async () => {
				expect((await getTask(task.id))?.alarmAt).toBe(snoozeAt);
			});

			expect((await getTask(task.id))?.alarmId).toBe(originalAlarmId);
			expect(fake.cancelled).toEqual([]);
			expect(fake.scheduled).toHaveLength(1);
			expect((await syncAlarms())?.missed).toEqual([]);
			expect(fake.cancelled).toEqual([]);
			expect((await getTask(task.id))?.alarmAt).toBe(snoozeAt);
		} finally {
			await cleanup();
		}
	});

	it('wires alarmTimeChanged to re-derive wall-clock alarms in the current zone', async () => {
		const originalTz = process.env.TZ;
		try {
			process.env.TZ = 'UTC';
			const day = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
			const list = await createList('Tasks');
			const task = await createTask({
				listId: list.id,
				title: 'Fixed appointment',
				dueDate: day,
				dueTime: '09:30',
				alarmAt: new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), 9, 30)).toISOString()
			});
			await db.tasks.put({ ...((await db.tasks.get(task.id)) as object), alarmId: '42' } as never);
			fake.pending.add('42');

			const cleanup = await wireAlarmLifecycle();
			try {
				process.env.TZ = 'America/New_York';
				const call = plugin.addListener.mock.calls.find(
					([event]) => event === 'alarmTimeChanged'
				);
				if (!call) throw new Error('alarmTimeChanged listener was not wired');
				call[1]({});

				await vi.waitFor(async () => {
					const after = (await getTask(task.id))?.alarmAt;
					expect(after).not.toBe(task.alarmAt);
					expect(new Date(after as string).getTime()).toBeGreaterThan(Date.now());
				});
				expect((await getTask(task.id))?.alarmId).toBe('42');
			} finally {
				await cleanup();
			}
		} finally {
			process.env.TZ = originalTz;
		}
	});

	it('applySnooze ignores a missing or past instant rather than corrupting alarmAt', async () => {
		const list = await createList('Tasks');
		const future = new Date(Date.now() + 3_600_000).toISOString();
		const task = await createTask({ listId: list.id, title: 'x', alarmAt: future });
		await db.tasks.put({ ...((await db.tasks.get(task.id)) as object), alarmId: '42' } as never);

		await applySnooze(task.id, 'not a date');
		await applySnooze(task.id, new Date(Date.now() - 60_000).toISOString());

		expect((await getTask(task.id))?.alarmAt).toBe(future);
		expect((await getTask(task.id))?.alarmId).toBe('42');
	});
});
