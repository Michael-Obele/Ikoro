/** Alarm lifecycle: re-arm on start and on every resume (Android deletes armed alarms on revoke), route taps back. All idempotent. */
import { App as CapApp } from '@capacitor/app';
import * as repo from '$lib/db/repo';
import { getScheduler, AndroidScheduler, armAlarm } from '$lib/alarms/scheduler';
import { completeTask } from '$lib/tasks/complete';
import { rederiveForZoneChange } from '$lib/utils/time';
import { IkoroAlarm } from './plugin';
import { stopRinging } from '$lib/alarms/ringing.svelte';
import { ringtoneFor } from './ringtone';
import { reconcile, type ReconcileReport } from './reconcile';
import type { AlarmPermissionStatus, ScheduleOutcome } from './types';

/** Svelte-rune-free holders so a `.ts` module can publish state to components. */
type Listener<T> = (value: T) => void;

let status: AlarmPermissionStatus | null = null;
let report: ReconcileReport | null = null;
let missedCount = 0;
let running = false;

const statusListeners = new Set<Listener<AlarmPermissionStatus | null>>();
const reportListeners = new Set<Listener<ReconcileReport | null>>();

export function currentStatus(): AlarmPermissionStatus | null {
	return status;
}

export function currentReport(): ReconcileReport | null {
	return report;
}

export function onStatus(listener: Listener<AlarmPermissionStatus | null>): () => void {
	statusListeners.add(listener);
	listener(status);
	return () => statusListeners.delete(listener);
}

export function onReport(listener: Listener<ReconcileReport | null>): () => void {
	reportListeners.add(listener);
	listener(report);
	return () => reportListeners.delete(listener);
}

function publishStatus(next: AlarmPermissionStatus | null) {
	status = next;
	for (const listener of statusListeners) listener(next);
}

function publishReport(next: ReconcileReport | null) {
	report = next;
	missedCount = next?.missed.length ?? 0;
	for (const listener of reportListeners) listener(next);
}

/** Re-read permissions and re-arm. Guarded by `running`: `appStateChange` can fire twice and both would schedule the same alarm. */
export async function syncAlarms(): Promise<ReconcileReport | null> {
	if (running) return report;
	running = true;
	try {
		const scheduler = getScheduler();
		publishStatus(await scheduler.ensureReady());
		const next = await reconcile({ scheduler });
		publishReport(next);
		return next;
	} catch (error) {
		// A failed sync must not take the app down; the store is still the truth and the next resume retries.
		console.error('[ikoro] alarm sync failed', error);
		return report;
	} finally {
		running = false;
	}
}

/** Stamp a delivered alarm, so a later reconcile does not report it as missed. */
export async function markDelivered(taskId: string, firedAt: string): Promise<void> {
	await repo.updateTask(taskId, { alarmFiredAt: firedAt });
}

/**
 * Native snooze re-armed the platform alarm at `at` (ISO UTC). Adopt it before `syncAlarms()`:
 * `alarmAt` stays in the future, so reconcile preserves the snoozed alarm and its `alarmId`.
 */
export async function applySnooze(taskId: string, at: string): Promise<void> {
	const when = new Date(at);
	if (!taskId || Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) return;
	const task = await repo.getTask(taskId);
	if (!task || task.deletedAt !== null || task.completedAt !== null) return;
	await repo.updateTask(taskId, { alarmAt: when.toISOString() });
}

/** Arm a live task at `at`, reusing the stable `hashId` via the scheduler. */
async function armTaskAt(
	task: Awaited<ReturnType<typeof repo.getTask>> & object,
	at: string,
	now: Date
): Promise<ScheduleOutcome | null> {
	const scheduler = getScheduler();
	if (task.alarmId) await scheduler.cancel(task.alarmId);
	await repo.updateTask(task.id, { alarmAt: at, alarmId: null });
	if (new Date(at).getTime() <= now.getTime()) return null;
	const outcome = await armAlarm(scheduler, {
		taskId: task.id,
		title: task.title,
		at,
		ringtone: ringtoneFor(task),
		description: task.notes
	});
	await repo.updateTask(task.id, { alarmId: outcome.ok ? outcome.platformId : null });
	return outcome;
}

/**
 * On `ACTION_TIMEZONE_CHANGED` / `TIME_SET` (a system change, NOT a fire): re-derive `alarmAt`
 * from pending armed tasks' local `dueDate + dueTime` in the CURRENT zone and re-arm with the
 * same stable `hashId`, so wall-clock appointments survive DST and travel.
 */
export async function rescheduleForTimeChange(now: Date = new Date()): Promise<void> {
	const tasks = await repo.getAllTasks();
	for (const task of tasks) {
		if (task.alarmAt === null || task.completedAt !== null || task.deletedAt !== null) continue;
		// A snoozed alarm (delivery already stamped) is an absolute one-off, not a wall-clock appointment.
		if (task.alarmFiredAt !== null) continue;
		const at = rederiveForZoneChange(task);
		if (!at || at === task.alarmAt) continue;
		await armTaskAt(task, at, now);
	}
	await syncAlarms();
}

/**
 * "Mark done" from the ringing screen: completes a one-off, or advances a repeating task to its
 * next occurrence and arms it. Resolves the re-arm outcome so a failed or degraded alarm is visible.
 */
export async function markTaskDoneForAlarm(taskId: string): Promise<ScheduleOutcome | null> {
	const task = await repo.getTask(taskId);
	if (!task || task.deletedAt !== null || task.completedAt !== null) return null;
	const outcome = await completeTask(task);
	await syncAlarms();
	return outcome;
}

/** One-tap "Remind me in 5 min" for a missed alarm, under the same stable `hashId`. */
export async function remindMissedLater(
	taskId: string,
	minutes = 5,
	now: Date = new Date()
): Promise<ScheduleOutcome | null> {
	const task = await repo.getTask(taskId);
	if (!task || task.deletedAt !== null || task.completedAt !== null) return null;
	return armTaskAt(task, new Date(now.getTime() + minutes * 60_000).toISOString(), now);
}

/** Take the user to the screen that can grant exact alarms. */
export async function openExactAlarmSettings(): Promise<void> {
	const scheduler = getScheduler();
	if (scheduler instanceof AndroidScheduler) {
		await scheduler.openExactAlarmSettings();
		return;
	}
	const browser = scheduler as { requestPermission?: () => Promise<void> };
	await browser.requestPermission?.();
}

/** Ask for notification permission in the browser shell. */
export async function requestNotificationPermission(): Promise<void> {
	const scheduler = getScheduler();
	const browser = scheduler as { requestPermission?: () => Promise<void> };
	await browser.requestPermission?.();
	publishStatus(await scheduler.ensureReady());
}

let wired = false;

/** Wire the native lifecycle; called once from the layout, safe to repeat. `appStateChange` -> `active` is the resume hook. */
export async function wireAlarmLifecycle(): Promise<() => void> {
	if (wired) return () => {};
	wired = true;

	await syncAlarms();

	const scheduler = getScheduler();
	scheduler.onAction(() => {
		// Deliberately NO `alarmFiredAt` write: `reconcile` stamps the DUE instant, and writing the tap
		// time here would corrupt the number the "missed while Ikoro was closed" report depends on.
		void syncAlarms();
	});

	const withDelivery = scheduler as { onDelivery?: (h: (id: string, at: string) => void) => void };
	withDelivery.onDelivery?.((taskId, firedAt) => void markDelivered(taskId, firedAt));

	const snoozeHandle = await IkoroAlarm.addListener('alarmSnoozed', ({ taskId, at }) => {
		if (!taskId || !at) return;
		void applySnooze(taskId, at).then(() => syncAlarms());
	});

	const timeoutHandle = await IkoroAlarm.addListener('alarmTimedOut', () => {
		stopRinging();
		void syncAlarms();
	});

	const timeChangeHandle = await IkoroAlarm.addListener('alarmTimeChanged', () => {
		void rescheduleForTimeChange();
	});

	const handle = await CapApp.addListener('appStateChange', ({ isActive }) => {
		if (isActive) void syncAlarms();
	});

	return () => {
		wired = false;
		void snoozeHandle.remove();
		void timeoutHandle.remove();
		void timeChangeHandle.remove();
		void handle.remove();
	};
}

export function currentMissedCount(): number {
	return missedCount;
}
