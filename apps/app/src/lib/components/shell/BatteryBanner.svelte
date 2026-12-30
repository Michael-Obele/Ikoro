<script lang="ts">
	/**
	 * Warns that battery saver / optimisation can make an alarm late. Dismissal is per
	 * state, so a new problem re-asks.
	 */
	import { PersistedState } from 'runed';
	import { App as CapApp } from '@capacitor/app';
	import { Button, IconButton } from 'material/svelte';
	import { iconSvg } from '#lib/icon-markup';
	import {
		batteryStatus,
		openBatterySaverSettings,
		requestBatteryExemption
	} from '$lib/alarms/battery';
	import type { IkoroBatteryStatus } from '$lib/alarms/plugin';

	let status = $state<IkoroBatteryStatus | null>(null);

	const dismissed = new PersistedState<string>('ikoro:battery-banner-dismissed', '');

	async function refresh(): Promise<void> {
		status = await batteryStatus();
	}

	$effect(() => {
		void refresh();
		// Re-checked on every resume: the user can come back from Settings having changed either switch.
		let disposed = false;
		let handle: { remove: () => Promise<void> } | null = null;
		void CapApp.addListener('appStateChange', ({ isActive }) => {
			if (isActive) void refresh();
		}).then((h) => {
			if (disposed) void h.remove();
			else handle = h;
		});
		return () => {
			disposed = true;
			void handle?.remove();
		};
	});

	const saverOn = $derived(status?.powerSaveMode === true);
	const needsExemption = $derived(status?.ignoringBatteryOptimizations === false);
	const signature = $derived(
		status ? `${status.powerSaveMode}-${status.ignoringBatteryOptimizations}` : ''
	);
	const visible = $derived(
		status !== null && (saverOn || needsExemption) && dismissed.current !== signature
	);
</script>

{#if visible}
	<div
		class="flex items-start gap-3 border-b bg-tertiary-container px-4 py-2.5 text-sm text-on-tertiary-container"
		role="status"
	>
		<span class="mt-0.5 shrink-0" aria-hidden="true">{@html iconSvg('battery-warning', 2, 16)}</span>

		<div class="flex-1">
			{#if saverOn}
				<p>Battery saver is on — it can hold your reminders back or delay them.</p>
				<Button
					variant="text"
					size="s"
					class="[--mtrl-button-text-color:var(--md-sys-color-on-tertiary-container)]"
					onclick={() => void openBatterySaverSettings()}
				>
					Open battery saver settings
				</Button>
			{/if}

			{#if needsExemption}
				<p>
					Android may restrict Ikoro in the background. Allow it to skip battery restrictions so
					alarms ring on time.
				</p>
				<Button
					variant="text"
					size="s"
					class="[--mtrl-button-text-color:var(--md-sys-color-on-tertiary-container)]"
					onclick={() => void requestBatteryExemption()}
				>
					Allow in battery settings
				</Button>
			{/if}
		</div>

		<IconButton
			ariaLabel="Dismiss"
			icon={iconSvg('x')}
			size="s"
			class="[--mtrl-icon-button-standard-color:var(--md-sys-color-on-tertiary-container)]"
			onclick={() => (dismissed.current = signature)}
		/>
	</div>
{/if}
