<script lang="ts">
	/**
	 * How far the ringing screen's Snooze button pushes an alarm back.
	 *
	 * Four chips, not a dropdown — every choice is visible without opening
	 * anything. The value lives in SharedPreferences on the device (the ringing
	 * screen reads it with no Bridge); this row sets its state from the WRITE
	 * ECHO, never from its own input, so the UI cannot show a length the alarm
	 * will not honour.
	 *
	 * Android-only: desktop fires notifications, not ringing alarms, so there is
	 * nothing to snooze and the row honestly does not exist there.
	 */
	import { Chips, Chip } from 'material/svelte';
	import Clock from 'lucide-svelte/icons/clock';
	import {
		DEFAULT_SNOOZE_MINUTES,
		SNOOZE_CHOICES,
		setSnoozeMinutes,
		snoozeMinutes,
		snoozeSupported,
		type SnoozeMinutes
	} from '#lib/alarms/snooze';

	let minutes = $state<SnoozeMinutes>(DEFAULT_SNOOZE_MINUTES);
	let chipValue = $derived(String(minutes));

	// Device state, not app state: read the truth once, and only writes update it
	// afterwards. `snoozeSupported()` is not reactive, so this is a mount read.
	$effect(() => {
		if (!snoozeSupported()) return;
		void snoozeMinutes().then((stored) => (minutes = stored));
	});

	async function pick(value: SnoozeMinutes) {
		if (value === minutes) return;
		minutes = await setSnoozeMinutes(value);
	}

	function onChipChange(event: CustomEvent<{ value: string | string[] | null }>) {
		const choice = SNOOZE_CHOICES.find((c) => String(c) === event.detail.value);
		if (choice !== undefined) void pick(choice);
		// Chips writes the tapped value back after onchange; the device echo stays authoritative.
		queueMicrotask(() => (chipValue = String(minutes)));
	}
</script>

{#if snoozeSupported()}
	<!-- The control wraps below the label when it cannot fit beside it. -->
	<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
		<div class="flex min-w-0 grow basis-56 items-center gap-2">
			<Clock class="size-4 shrink-0 text-muted-foreground" />
			<div class="min-w-0">
				<p class="text-sm font-medium">Snooze length</p>
				<p class="text-xs text-muted-foreground">How far Snooze pushes a ringing alarm back</p>
			</div>
		</div>
		<div class="shrink-0">
			<Chips
				class="tall-chips"
				selection="single"
				selectionRequired
				bind:value={chipValue}
				ariaLabel="Snooze length"
				onchange={onChipChange}
			>
				{#each SNOOZE_CHOICES as choice (choice)}
					<Chip value={String(choice)} variant="filter">{choice} min</Chip>
				{/each}
			</Chips>
		</div>
	</div>
{/if}

<style>
	:global(m-chips.tall-chips::part(chip)) {
		height: 48px;
	}
</style>
