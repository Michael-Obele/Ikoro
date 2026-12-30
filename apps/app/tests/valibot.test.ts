import { describe, expect, it } from 'vitest';
import * as v from 'valibot';
import { exportSchema, repeatSchema, taskInputSchema, taskSchema } from '#lib/valibot/task';

/** Guards the schemas' bounds -- 1024/8192 are Google's own title and notes caps, so import stays lossless. */

/** `taskSchema` is the complete form shape, so the base must be complete too. */
const minimal = {
	title: 'Buy milk',
	notes: null,
	dueDate: null,
	dueTime: null,
	priority: 0 as const
};

describe('taskSchema.title', () => {
	it('accepts exactly 1024 characters', () => {
		expect(v.safeParse(taskSchema, { ...minimal, title: 'x'.repeat(1024) }).success).toBe(true);
	});

	it('rejects 1025', () => {
		expect(v.safeParse(taskSchema, { ...minimal, title: 'x'.repeat(1025) }).success).toBe(false);
	});

	it('rejects an empty or whitespace-only title', () => {
		expect(v.safeParse(taskSchema, { ...minimal, title: '' }).success).toBe(false);
		expect(v.safeParse(taskSchema, { ...minimal, title: '   ' }).success).toBe(false);
	});
});

describe('taskSchema.notes', () => {
	it('accepts null, and exactly 8192 characters', () => {
		expect(v.safeParse(taskSchema, { ...minimal, notes: null }).success).toBe(true);
		expect(v.safeParse(taskSchema, { ...minimal, notes: 'x'.repeat(8192) }).success).toBe(true);
	});

	it('rejects 8193', () => {
		expect(v.safeParse(taskSchema, { ...minimal, notes: 'x'.repeat(8193) }).success).toBe(false);
	});
});

describe('taskSchema.dueDate', () => {
	it('accepts a zero-padded ISO calendar day', () => {
		expect(v.safeParse(taskSchema, { ...minimal, dueDate: '2026-01-01' }).success).toBe(true);
	});

	it('rejects unpadded and impossible dates', () => {
		expect(v.safeParse(taskSchema, { ...minimal, dueDate: '2026-1-1' }).success).toBe(false);
		expect(v.safeParse(taskSchema, { ...minimal, dueDate: '2026-13-99' }).success).toBe(false);
	});

	it('accepts null — an undated task is legitimate', () => {
		expect(v.safeParse(taskSchema, { ...minimal, dueDate: null }).success).toBe(true);
	});
});

describe('taskSchema.dueTime', () => {
	it('accepts zero-padded 24-hour times', () => {
		expect(v.safeParse(taskSchema, { ...minimal, dueTime: '09:05' }).success).toBe(true);
		expect(v.safeParse(taskSchema, { ...minimal, dueTime: '23:59' }).success).toBe(true);
	});

	it('rejects 24:00 and an unpadded hour', () => {
		expect(v.safeParse(taskSchema, { ...minimal, dueTime: '24:00' }).success).toBe(false);
		expect(v.safeParse(taskSchema, { ...minimal, dueTime: '9:05' }).success).toBe(false);
	});
});

describe('taskSchema.priority', () => {
	it('accepts 0..3 only', () => {
		expect(v.safeParse(taskSchema, { ...minimal, priority: 0 }).success).toBe(true);
		expect(v.safeParse(taskSchema, { ...minimal, priority: 3 }).success).toBe(true);
		expect(v.safeParse(taskSchema, { ...minimal, priority: 4 }).success).toBe(false);
		expect(v.safeParse(taskSchema, { ...minimal, priority: -1 }).success).toBe(false);
	});
});

describe('taskInputSchema', () => {
	it('requires only a title', () => {
		expect(v.safeParse(taskInputSchema, { title: 'only a title' }).success).toBe(true);
	});

	it('still enforces the length limits on optional fields', () => {
		expect(v.safeParse(taskInputSchema, { title: 'x', notes: 'x'.repeat(9000) }).success).toBe(
			false
		);
		expect(v.safeParse(taskInputSchema, { title: 'x', dueTime: '9:05' }).success).toBe(false);
	});
});

describe('exportSchema', () => {
	const envelope = {
		app: 'ikoro',
		schemaVersion: 1,
		exportedAt: '2026-10-03T12:00:00.000Z',
		lists: [{ id: 'l1', name: 'Tasks', sortOrder: 0, updatedAt: '2026-10-03T12:00:00.000Z' }],
		tasks: [
			{
				id: 't1',
				listId: 'l1',
				title: 'x',
				notes: null,
				dueDate: null,
				dueTime: null,
				priority: 0,
				alarmAt: null,
				updatedAt: '2026-10-03T12:00:00.000Z'
			}
		]
	};

	it('accepts a minimal valid envelope', () => {
		expect(v.safeParse(exportSchema, envelope).success).toBe(true);
	});

	it('accepts an optional repeat value and rejects an unknown one', () => {
		expect(
			v.safeParse(exportSchema, {
				...envelope,
				tasks: [{ ...envelope.tasks[0], repeat: 'weekdays' }]
			}).success
		).toBe(true);
		expect(
			v.safeParse(exportSchema, {
				...envelope,
				tasks: [{ ...envelope.tasks[0], repeat: 'hourly' }]
			}).success
		).toBe(false);
	});

	it('rejects a future schemaVersion', () => {
		expect(v.safeParse(exportSchema, { ...envelope, schemaVersion: 2 }).success).toBe(false);
	});

	it('rejects a foreign app id', () => {
		expect(v.safeParse(exportSchema, { ...envelope, app: 'something-else' }).success).toBe(false);
	});

	it('round-trips a custom repeat object inside the backup envelope', () => {
		const rule = { every: 2, unit: 'week', byDay: [1, 3, 5] };
		const result = v.safeParse(exportSchema, {
			...envelope,
			tasks: [{ ...envelope.tasks[0], repeat: rule }]
		});
		expect(result.success).toBe(true);
		if (result.success) expect(result.output.tasks[0].repeat).toEqual(rule);
	});

	it('reports the exact field path for an invalid custom repeat', () => {
		const result = v.safeParse(exportSchema, {
			...envelope,
			tasks: [{ ...envelope.tasks[0], repeat: { every: 0, unit: 'week' } }]
		});
		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.issues.map((i) => i.path?.map((s) => String(s.key)).join('.')).join(' ')).toMatch(
				/repeat\.every/
			);
		}
	});
});

describe('repeatSchema', () => {
	it('accepts null and the four legacy values', () => {
		for (const rule of [null, 'daily', 'weekdays', 'weekly', 'monthly']) {
			expect(v.safeParse(repeatSchema, rule).success).toBe(true);
		}
	});

	it('accepts valid custom repeats', () => {
		expect(v.safeParse(repeatSchema, { every: 1, unit: 'day' }).success).toBe(true);
		expect(v.safeParse(repeatSchema, { every: 2, unit: 'week', byDay: [0, 1, 6] }).success).toBe(
			true
		);
		expect(v.safeParse(repeatSchema, { every: 3, unit: 'month' }).success).toBe(true);
	});

	it('rejects invalid interval, unit, weekdays and extra keys', () => {
		const invalid = [
			{ every: 0, unit: 'day' },
			{ every: -1, unit: 'week' },
			{ every: 1.5, unit: 'day' },
			{ every: 2 ** 53, unit: 'day' },
			{ every: 2, unit: 'year' },
			{ every: 2, unit: 'week', byDay: [] },
			{ every: 2, unit: 'week', byDay: [7] },
			{ every: 2, unit: 'week', byDay: [-1] },
			{ every: 2, unit: 'week', byDay: [1.5] },
			{ every: 2, unit: 'day', alarmId: '12345' },
			'hourly'
		];
		for (const rule of invalid) {
			expect(v.safeParse(repeatSchema, rule).success).toBe(false);
		}
	});
});
