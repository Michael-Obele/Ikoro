// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Silence-after timeout (P1-6): `alarmTimedOut` must bring down the web ringing overlay and
 * re-sync, without completing the task or cancelling an armed/snoozed alarm.
 */

const capApp = { addListener: vi.fn() };
vi.mock('@capacitor/app', () => ({ App: capApp }));

const plugin = { addListener: vi.fn() };
vi.mock('#lib/alarms/plugin', () => ({ IkoroAlarm: plugin }));

const { db } = await import('#lib/db/schema');
const { createList, createTask, getTask } = await import('#lib/db/repo');
const { setScheduler } = await import('#lib/alarms/scheduler');
const { ringingTaskId, startRinging, stopRinging } = await import('#lib/alarms/ringing.svelte');
const { wireAlarmLifecycle } = await import('#lib/alarms/lifecycle');
import type { AlarmRequest, AlarmScheduler, ScheduleOutcome } from '#lib/alarms/types';

class FakeScheduler implements AlarmScheduler {
	readonly platform = 'android' as const;
	pending = new Set<string>();
	scheduled: AlarmRequest[] = [];
	cancelled: string[] = [];
	ensureReadyCalls = 0;

	async ensureReady() {
		this.ensureReadyCalls++;
		return {
			notifications: 'granted' as const,
			exact: 'granted' as const,
			fullScreenIntent: 'granted' as const
		};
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
	stopRinging();
	fake = new FakeScheduler();
	setScheduler(fake);
	plugin.addListener.mockReset();
	plugin.addListener.mockImplementation(async () => ({ remove: vi.fn() }));
	capApp.addListener.mockReset();
	capApp.addListener.mockResolvedValue({ remove: vi.fn() });
});

afterEach(() => {
	stopRinging();
	setScheduler(null);
});

function emit(payload: { taskId: string }) {
	const call = plugin.addListener.mock.calls.find(([event]) => event === 'alarmTimedOut');
	if (!call) throw new Error('alarmTimedOut listener was not wired');
	const [, listener] = call;
	listener(payload);
}

describe('alarmTimedOut', () => {
	it('stops ringing, calls syncAlarms, and leaves an armed alarm intact', async () => {
		const list = await createList('Tasks');
		const alarmAt = new Date(Date.now() + 3_600_000).toISOString();
		const task = await createTask({ listId: list.id, title: 'Take medication', alarmAt });

		const cleanup = await wireAlarmLifecycle();
		try {
			expect(fake.ensureReadyCalls).toBe(1);
			expect(fake.scheduled).toHaveLength(1);
			startRinging(task.id);
			expect(ringingTaskId()).toBe(task.id);

			emit({ taskId: task.id });

			await vi.waitFor(() => {
				expect(ringingTaskId()).toBeNull();
				expect(fake.ensureReadyCalls).toBe(2);
			});
			expect(fake.cancelled).toEqual([]);
			expect(fake.scheduled).toHaveLength(1);
			expect(fake.pending.has('42')).toBe(true);
			const after = await getTask(task.id);
			expect(after?.alarmAt).toBe(alarmAt);
			expect(after?.alarmId).toBe('42');
			expect(after?.completedAt).toBeNull();
		} finally {
			await cleanup();
		}
	});

	it('does not cancel a pending snooze or mark the task done', async () => {
		const list = await createList('Tasks');
		const snoozeAt = new Date(Date.now() + 5 * 60_000).toISOString();
		const firedAt = new Date(Date.now() - 60_000).toISOString();
		const task = await createTask({ listId: list.id, title: 'Snoozed', alarmAt: snoozeAt });
		await db.tasks.put({ ...((await db.tasks.get(task.id)) as object), alarmId: '42', alarmFiredAt: firedAt } as never);
		fake.pending.add('42');

		const cleanup = await wireAlarmLifecycle();
		try {
			expect(fake.scheduled).toHaveLength(0);
			startRinging(task.id);

			emit({ taskId: task.id });

			await vi.waitFor(() => {
				expect(ringingTaskId()).toBeNull();
				expect(fake.ensureReadyCalls).toBe(2);
			});
			expect(fake.cancelled).toEqual([]);
			expect(fake.scheduled).toHaveLength(0);
			const after = await getTask(task.id);
			expect(after?.alarmAt).toBe(snoozeAt);
			expect(after?.alarmId).toBe('42');
			expect(after?.alarmFiredAt).toBe(firedAt);
			expect(after?.completedAt).toBeNull();
		} finally {
			await cleanup();
		}
	});

	it('removes the timeout listener on teardown', async () => {
		const cleanup = await wireAlarmLifecycle();
		const call = plugin.addListener.mock.calls.find(([event]) => event === 'alarmTimedOut');
		if (!call) throw new Error('alarmTimedOut listener was not wired');
		const handle = await plugin.addListener.mock.results[plugin.addListener.mock.calls.indexOf(call)].value;

		await cleanup();

		expect(handle.remove).toHaveBeenCalledTimes(1);
	});
});
