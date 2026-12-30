// @vitest-environment jsdom
/**
 * Wave C1 UI: custom repeat in TaskSheet and the silence-after setting.
 * Catches `[object Object]` in the repeat Select, invalid repeat writes, and
 * settings that show a tapped value instead of the native stored echo.
 */
import './material-jsdom';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import type { Task } from '#lib/db/schema';

const updateTask = vi.fn(async () => {});
vi.mock('#lib/db/repo', () => ({
	updateTask,
	createTask: vi.fn(async () => {}),
	deleteTask: vi.fn(async () => {})
}));
vi.mock('#lib/tasks/complete', () => ({ completeTask: vi.fn(async () => {}) }));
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

const native = {
	getSilenceAfter: vi.fn(),
	setSilenceAfter: vi.fn()
};
vi.mock('#lib/alarms/plugin', () => ({ IkoroAlarm: native }));
vi.mock('#lib/alarms/snooze', () => ({ snoozeSupported: () => true }));
const showSnackbar = vi.fn();
vi.mock('#lib/snackbar.svelte', () => ({ showSnackbar }));

const { default: TaskSheet } = await import('#lib/components/task/TaskSheet.svelte');
const { default: SilenceAfterSetting } =
	await import('#lib/components/settings/SilenceAfterSetting.svelte');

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

const repeatSelect = () =>
	document.querySelector<HTMLElement & { value?: string }>('m-select[name="repeat"]');
const customEvery = () =>
	document.querySelector<
		HTMLElement & { value?: string; error?: boolean; supportingText?: string }
	>('m-text-field[name="repeat-every"]');
const customUnit = () =>
	document.querySelector<HTMLElement & { value?: string }>('m-select[name="repeat-unit"]');

function change(host: Element, value: string | string[] | null) {
	host.dispatchEvent(new CustomEvent('change', { detail: { value }, bubbles: true }));
}

function input(host: Element, value: string) {
	host.dispatchEvent(new CustomEvent('input', { detail: { value }, bubbles: true }));
}

beforeEach(() => {
	vi.clearAllMocks();
	native.getSilenceAfter.mockResolvedValue({ minutes: 10 });
	native.setSilenceAfter.mockResolvedValue({ minutes: 15 });
});

afterEach(cleanup);

describe('TaskSheet custom repeat UI', () => {
	it('shows Custom… instead of [object Object] when the task has a CustomRepeat', () => {
		const { container } = render(TaskSheet, {
			props: {
				task: fixture({ repeat: { every: 3, unit: 'week', byDay: [1, 3] } }),
				open: true
			}
		});

		expect(repeatSelect()?.value).toBe('custom');
		expect(container.textContent).not.toContain('[object Object]');
		expect(customEvery()?.value).toBe('3');
		expect(customUnit()?.value).toBe('week');
		expect(screen.getByText('Sun')).toBeTruthy();
		expect(screen.getByText('Sat')).toBeTruthy();
	});

	it('saves the fresh custom default when Custom… is selected', async () => {
		render(TaskSheet, { props: { task: fixture(), open: true } });

		change(repeatSelect()!, 'custom');
		await tick();

		expect(updateTask).toHaveBeenCalledWith('task-1', {
			repeat: { every: 2, unit: 'day' }
		});
		expect(customEvery()?.value).toBe('2');
		expect(customUnit()?.value).toBe('day');
	});

	it('does not write an invalid "every" and shows the inline error', async () => {
		render(TaskSheet, {
			props: { task: fixture({ repeat: { every: 2, unit: 'day' } }), open: true }
		});
		updateTask.mockClear();

		input(customEvery()!, '0');
		await tick();

		expect(customEvery()?.error).toBe(true);
		expect(customEvery()?.supportingText).toBe('Enter a whole number of 1 or more.');
		expect(updateTask).not.toHaveBeenCalled();
	});

	it('saves a positive integer "every" and rejects fractions or blanks', async () => {
		render(TaskSheet, {
			props: { task: fixture({ repeat: { every: 2, unit: 'day' } }), open: true }
		});
		updateTask.mockClear();

		input(customEvery()!, '1.5');
		await tick();
		expect(customEvery()?.error).toBe(true);
		expect(updateTask).not.toHaveBeenCalled();

		input(customEvery()!, '');
		await tick();
		expect(customEvery()?.error).toBe(true);
		expect(updateTask).not.toHaveBeenCalled();

		input(customEvery()!, '4');
		await tick();
		expect(customEvery()?.error).toBe(false);
		expect(updateTask).toHaveBeenCalledWith('task-1', {
			repeat: { every: 4, unit: 'day' }
		});
	});

	it('saves a valid "every" change and omits byDay outside weeks', () => {
		render(TaskSheet, {
			props: { task: fixture({ repeat: { every: 2, unit: 'week', byDay: [1] } }), open: true }
		});

		change(customUnit()!, 'day');

		expect(updateTask).toHaveBeenCalledWith('task-1', {
			repeat: { every: 2, unit: 'day' }
		});
	});

	it('saves weekday chips as sorted 0..6 numbers and clears them to omit byDay', () => {
		render(TaskSheet, {
			props: { task: fixture({ repeat: { every: 2, unit: 'week' } }), open: true }
		});
		const chips = document.querySelector('m-chips[aria-label="Repeat on weekdays"]')!;

		change(chips, ['5', '1']);

		expect(updateTask).toHaveBeenCalledWith('task-1', {
			repeat: { every: 2, unit: 'week', byDay: [1, 5] }
		});

		change(chips, []);

		expect(updateTask).toHaveBeenCalledWith('task-1', {
			repeat: { every: 2, unit: 'week' }
		});
	});

	it('saves plain strings and null when changing away from custom', () => {
		render(TaskSheet, {
			props: { task: fixture({ repeat: { every: 2, unit: 'day' } }), open: true }
		});

		change(repeatSelect()!, 'weekly');
		expect(updateTask).toHaveBeenCalledWith('task-1', { repeat: 'weekly' });

		change(repeatSelect()!, 'never');
		expect(updateTask).toHaveBeenCalledWith('task-1', { repeat: null });
	});
});

describe('SilenceAfterSetting', () => {
	it('reflects the stored value from getSilenceAfter', async () => {
		render(SilenceAfterSetting);

		expect(screen.getByText('Silence after')).toBeTruthy();
		expect(
			screen.getByText('Stop ringing after this many minutes, even if not dismissed.')
		).toBeTruthy();
		await vi.waitFor(() => {
			expect(document.querySelector('m-chips')?.value).toBe('10');
		});
	});

	it('calls setSilenceAfter and reflects the stored echo', async () => {
		render(SilenceAfterSetting);
		await vi.waitFor(() => expect(document.querySelector('m-chips')?.value).toBe('10'));

		change(document.querySelector('m-chips')!, '15');

		expect(native.setSilenceAfter).toHaveBeenCalledWith({ minutes: 15 });
		await vi.waitFor(() => expect(document.querySelector('m-chips')?.value).toBe('15'));
	});

	it('shows a concise error on native failure and keeps the stored chip', async () => {
		native.setSilenceAfter.mockRejectedValue(new Error('native down'));
		render(SilenceAfterSetting);
		await vi.waitFor(() => expect(document.querySelector('m-chips')?.value).toBe('10'));

		change(document.querySelector('m-chips')!, '30');

		await vi.waitFor(() =>
			expect(showSnackbar).toHaveBeenCalledWith('Could not save the silence-after setting.')
		);
		expect(document.querySelector('m-chips')?.value).toBe('10');
	});
});
