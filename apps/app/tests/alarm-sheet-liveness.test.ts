// @vitest-environment jsdom
/**
 * Guards that the "Remind me" control and timepicker read the live row, not the copy it
 * was opened with, and that a committed clock change still re-arms the platform alarm.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import AlarmSheet from '#lib/components/task/AlarmSheet.svelte';
import * as repo from '#lib/db/repo';
import { armAlarm } from '#lib/alarms/scheduler';
import type { Task } from '#lib/db/schema';
import './material-jsdom';

/** Guards that the "Remind me" control reads the live row, not the copy it was opened with. */
vi.mock('#lib/db/repo', () => ({ updateTask: vi.fn(async () => {}) }));
vi.mock('#lib/platform', () => ({ detectPlatform: () => 'android' }));
vi.mock('#lib/alarms/scheduler', () => ({
	getScheduler: () => ({
		platform: 'android',
		cancel: vi.fn(async () => {}),
		schedule: vi.fn(),
		getPending: vi.fn(async () => new Set<string>()),
		ensureReady: vi.fn(),
		onAction: vi.fn()
	}),
	armAlarm: vi.fn(async () => ({ ok: true, exact: true, platformId: '9' })),
	BROWSER_LIMITATION: 'Browser only.'
}));
vi.mock('#lib/alarms/ringtone', () => ({
	pickRingtone: vi.fn(),
	ringtoneFor: () => null,
	ringtoneSupported: () => false,
	ringtoneTitleOf: async () => null
}));

function fixture(overrides: Partial<Task> = {}): Task {
	return {
		id: 'task-1',
		listId: 'list-1',
		title: 'Call the dentist',
		notes: null,
		dueDate: '2026-11-02',
		dueTime: '09:00',
		priority: 0,
		parentId: null,
		repeat: null,
		completedAt: null,
		alarmAt: null,
		alarmId: null,
		alarmFiredAt: null,
		sortOrder: 0,
		createdAt: '2026-10-01T09:00:00.000Z',
		updatedAt: '2026-10-01T09:00:00.000Z',
		deletedAt: null,
		rev: null,
		dirty: 1,
		...overrides
	};
}

/** Roles live in shadow DOM; the `m-timepicker` host carries the live value property. */
const timePicker = () => document.querySelector<HTMLElement & { value?: string }>('m-timepicker');
const remindSwitch = () =>
	screen.getByLabelText('Remind me') as HTMLElement & { checked?: boolean };

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe('AlarmSheet — the row is the truth', () => {
	it('shows the clock from the task, and follows it when the row changes', async () => {
		const armedTask = fixture({
			dueTime: '09:00',
			alarmAt: '2026-11-02T09:00:00.000Z',
			alarmId: '7'
		});

		const { rerender } = render(AlarmSheet, { task: armedTask });
		expect(timePicker()?.value).toBe('09:00');

		await rerender({ task: fixture({ ...armedTask, dueTime: '14:30' }) });

		expect(timePicker()?.value).toBe('14:30');
	});

	it('reflects the store when the alarm is switched on or off from outside', async () => {
		const off = fixture({ dueTime: '09:00', alarmAt: null, alarmId: null });
		const { rerender } = render(AlarmSheet, { task: off });

		expect(remindSwitch().checked).toBe(false);
		expect(timePicker()).toBeNull();

		await rerender({
			task: fixture({ dueTime: '09:00', alarmAt: '2026-11-02T09:00:00.000Z', alarmId: '7' })
		});

		expect(remindSwitch().checked).toBe(true);
		expect(timePicker()?.value).toBe('09:00');
	});

	it('re-arms when the timepicker commits a new clock', async () => {
		const future = new Date(Date.now() + 86_400_000);
		const day = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
		const armedTask = fixture({
			dueDate: day,
			dueTime: '09:00',
			alarmAt: new Date(`${day}T09:00:00`).toISOString(),
			alarmId: '7'
		});

		render(AlarmSheet, { task: armedTask });
		const host = timePicker();
		expect(host).toBeTruthy();
		// `change` is material's committed-clock event; `oninput` is deliberately not wired.
		host!.dispatchEvent(
			new CustomEvent('change', { detail: { value: '14:30' }, bubbles: true })
		);
		await new Promise((resolve) => setTimeout(resolve, 320));

		expect(repo.updateTask).toHaveBeenCalledWith('task-1', { dueTime: '14:30' });
		expect(armAlarm).toHaveBeenCalledTimes(1);
		expect(repo.updateTask).toHaveBeenCalledWith(
			'task-1',
			expect.objectContaining({ alarmAt: new Date(`${day}T14:30:00`).toISOString(), alarmId: '9' })
		);
	});
});
