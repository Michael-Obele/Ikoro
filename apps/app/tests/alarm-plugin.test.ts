import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Guards the typed bridge to Kotlin's `getSilenceAfter` / `setSilenceAfter` methods. */

const native = {
	getSilenceAfter: vi.fn(),
	setSilenceAfter: vi.fn()
};

vi.mock('@capacitor/core', () => ({ registerPlugin: vi.fn(() => native) }));

const { IkoroAlarm } = await import('#lib/alarms/plugin');

beforeEach(() => {
	vi.clearAllMocks();
	native.getSilenceAfter.mockResolvedValue({ minutes: 5 });
	native.setSilenceAfter.mockResolvedValue({ minutes: 10 });
});

describe('silenceAfter bridge', () => {
	it('reads the stored timeout from the native plugin', async () => {
		expect(await IkoroAlarm.getSilenceAfter()).toEqual({ minutes: 5 });
		expect(native.getSilenceAfter).toHaveBeenCalledTimes(1);
	});

	it('passes minutes through and returns the stored echo, not the input', async () => {
		expect(await IkoroAlarm.setSilenceAfter({ minutes: 99 })).toEqual({ minutes: 10 });
		expect(native.setSilenceAfter).toHaveBeenCalledWith({ minutes: 99 });
	});

	it('surfaces a native rejection verbatim', async () => {
		native.setSilenceAfter.mockRejectedValue(new Error('setSilenceAfter requires minutes'));
		await expect(IkoroAlarm.setSilenceAfter({ minutes: NaN })).rejects.toThrow(
			'setSilenceAfter requires minutes'
		);
	});
});
