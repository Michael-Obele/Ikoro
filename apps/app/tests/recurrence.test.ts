import { describe, expect, it } from 'vitest';
import { nextOccurrence } from '#lib/utils/recurrence';

/**
 * Guards calendar-day recurrence: Date-object arithmetic drifts across DST and
 * month ends, so a daily task must still land on the 1st and a Jan-31 monthly
 * must clamp to Feb-28/29 instead of rolling into March.
 */

describe('nextOccurrence', () => {
	it('advances daily across month end', () => {
		expect(nextOccurrence('2026-01-31', 'daily')).toBe('2026-02-01');
	});

	it('advances daily across year end', () => {
		expect(nextOccurrence('2026-12-31', 'daily')).toBe('2027-01-01');
	});

	it('maps weekdays Fri/Sat/Sun all to Monday', () => {
		expect(nextOccurrence('2026-01-02', 'weekdays')).toBe('2026-01-05');
		expect(nextOccurrence('2026-01-03', 'weekdays')).toBe('2026-01-05');
		expect(nextOccurrence('2026-01-04', 'weekdays')).toBe('2026-01-05');
	});

	it('advances weekdays mid-week by one day', () => {
		expect(nextOccurrence('2026-01-05', 'weekdays')).toBe('2026-01-06');
	});

	it('advances weekly by 7 days', () => {
		expect(nextOccurrence('2026-01-15', 'weekly')).toBe('2026-01-22');
	});

	it('clamps monthly to Feb-28 in a non-leap year', () => {
		expect(nextOccurrence('2026-01-31', 'monthly')).toBe('2026-02-28');
	});

	it('clamps monthly to Feb-29 in a leap year', () => {
		expect(nextOccurrence('2028-01-31', 'monthly')).toBe('2028-02-29');
	});

	it('rolls monthly across December to January', () => {
		expect(nextOccurrence('2026-12-15', 'monthly')).toBe('2027-01-15');
	});

	it('returns malformed input unchanged instead of throwing', () => {
		expect(nextOccurrence('not-a-date', 'daily')).toBe('not-a-date');
		expect(nextOccurrence('2026-13-40', 'weekly')).toBe('2026-13-40');
		expect(nextOccurrence('', 'monthly')).toBe('');
	});
});

describe('nextOccurrence — custom repeat', () => {
	it('advances every N calendar days across month, year and leap day', () => {
		expect(nextOccurrence('2026-01-28', { every: 3, unit: 'day' })).toBe('2026-01-31');
		expect(nextOccurrence('2026-12-30', { every: 5, unit: 'day' })).toBe('2027-01-04');
		expect(nextOccurrence('2028-02-27', { every: 2, unit: 'day' })).toBe('2028-02-29');
		expect(nextOccurrence('2026-03-07', { every: 1, unit: 'day' })).toBe('2026-03-08');
	});

	it('advances every N weeks without byDay', () => {
		expect(nextOccurrence('2026-01-15', { every: 2, unit: 'week' })).toBe('2026-01-29');
		expect(nextOccurrence('2026-12-24', { every: 2, unit: 'week' })).toBe('2027-01-07');
	});

	it('picks byDay within the anchor week, then every N weeks (Sunday=0)', () => {
		const every2mwf = { every: 2, unit: 'week' as const, byDay: [1, 3, 5] };
		expect(nextOccurrence('2026-01-05', every2mwf)).toBe('2026-01-07');
		expect(nextOccurrence('2026-01-07', every2mwf)).toBe('2026-01-09');
		expect(nextOccurrence('2026-01-09', every2mwf)).toBe('2026-01-19');
		expect(nextOccurrence('2026-01-19', every2mwf)).toBe('2026-01-21');
	});

	it('handles Sunday and Saturday, duplicate and unsorted byDay', () => {
		const sundaySaturday = { every: 1, unit: 'week' as const, byDay: [6, 0, 0] };
		expect(nextOccurrence('2026-01-04', sundaySaturday)).toBe('2026-01-10');
		expect(nextOccurrence('2026-01-10', sundaySaturday)).toBe('2026-01-11');
	});

	it('advances every N months and clamps to Feb-28/29', () => {
		expect(nextOccurrence('2026-01-15', { every: 2, unit: 'month' })).toBe('2026-03-15');
		expect(nextOccurrence('2026-01-31', { every: 1, unit: 'month' })).toBe('2026-02-28');
		expect(nextOccurrence('2028-01-31', { every: 1, unit: 'month' })).toBe('2028-02-29');
		expect(nextOccurrence('2026-11-30', { every: 3, unit: 'month' })).toBe('2027-02-28');
		expect(nextOccurrence('2026-12-15', { every: 1, unit: 'month' })).toBe('2027-01-15');
	});

	it('returns malformed repeat or from unchanged instead of throwing', () => {
		const invalid = [
			{ every: 0, unit: 'day' },
			{ every: -2, unit: 'week' },
			{ every: 1.5, unit: 'day' },
			{ every: 2 ** 53, unit: 'day' },
			{ every: 2, unit: 'year' },
			{ every: 2, unit: 'week', byDay: [] },
			{ every: 2, unit: 'week', byDay: [7] },
			{ every: 2, unit: 'week', byDay: [-1] },
			{ every: 2, unit: 'week', byDay: [1.5] },
			null
		];
		for (const rule of invalid) {
			expect(nextOccurrence('2026-01-15', rule as never)).toBe('2026-01-15');
		}
		expect(nextOccurrence('2026-13-40', { every: 2, unit: 'day' })).toBe('2026-13-40');
	});
});
