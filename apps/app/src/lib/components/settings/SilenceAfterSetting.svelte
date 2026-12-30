<script lang="ts">
	/**
	 * How long a ringing alarm keeps sounding before the device silences it.
	 * SharedPreferences on the device is the source of truth; the UI reflects the
	 * stored echo from `setSilenceAfter`, never the tapped value alone.
	 */
	import { Chips, Chip } from 'material/svelte';
	import Timer from 'lucide-svelte/icons/timer';
	import { IkoroAlarm } from '#lib/alarms/plugin';
	import { snoozeSupported } from '#lib/alarms/snooze';
	import { showSnackbar } from '#lib/snackbar.svelte';

	const CHOICES = [1, 2, 5, 10, 15, 30] as const;
	const DEFAULT_MINUTES = 5;

	let minutes = $state<number>(DEFAULT_MINUTES);
	let chipValue = $state(String(DEFAULT_MINUTES));

	function coerce(value: number): number {
		return (CHOICES as readonly number[]).includes(value) ? value : DEFAULT_MINUTES;
	}

	$effect(() => {
		if (!snoozeSupported()) return;
		void IkoroAlarm.getSilenceAfter()
			.then((stored) => {
				minutes = coerce(stored.minutes);
				chipValue = String(minutes);
			})
			.catch(() => {
				chipValue = String(minutes);
				showSnackbar('Could not read the silence-after setting.');
			});
	});

	async function pick(choice: number) {
		try {
			const echo = await IkoroAlarm.setSilenceAfter({ minutes: choice });
			minutes = coerce(echo.minutes);
			chipValue = String(minutes);
		} catch {
			chipValue = String(minutes);
			showSnackbar('Could not save the silence-after setting.');
		}
	}

	function onChipChange(event: CustomEvent<{ value: string | string[] | null }>) {
		const choice = CHOICES.find((c) => String(c) === event.detail.value);
		// Chips writes the tapped value back after onchange; the stored echo stays authoritative.
		queueMicrotask(() => (chipValue = String(minutes)));
		if (choice !== undefined && choice !== minutes) void pick(choice);
	}
</script>

{#if snoozeSupported()}
	<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
		<div class="flex min-w-0 grow basis-56 items-center gap-2">
			<Timer class="size-4 shrink-0 text-muted-foreground" />
			<div class="min-w-0">
				<p class="text-sm font-medium">Silence after</p>
				<p class="text-xs text-muted-foreground">
					Stop ringing after this many minutes, even if not dismissed.
				</p>
			</div>
		</div>
		<div class="shrink-0">
			<Chips
				class="tall-chips"
				selection="single"
				selectionRequired
				bind:value={chipValue}
				ariaLabel="Silence after"
				onchange={onChipChange}
			>
				{#each CHOICES as choice (choice)}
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
