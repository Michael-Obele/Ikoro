<script lang="ts">
	/**
	 * The in-app ringing screen, for when Android will not take over: a full-screen overlay,
	 * never a banner.
	 */
	import { Button } from 'material/svelte';
	import { iconSvg } from '#lib/icon-markup';
	import { ringingTaskId, stopRinging } from '$lib/alarms/ringing.svelte';
	import { markTaskDoneForAlarm } from '$lib/alarms/lifecycle';
	import { showSnackbar } from '#lib/snackbar.svelte';
	import { IkoroAlarm } from '$lib/alarms/plugin';
	import { liveTasks } from '$lib/stores/view';
	import { atLocal, todayISO } from '$lib/utils/time';
	import { hashId } from '$lib/utils/id';

	const task = $derived(
		ringingTaskId() ? (liveTasks().find((row) => row.id === ringingTaskId()) ?? null) : null
	);

	const alarmTime = $derived.by(() => {
		if (!task) return '';
		const iso =
			task.alarmAt ??
			(task.dueTime ? atLocal(task.dueDate ?? todayISO(), task.dueTime) : null);
		if (!iso) return '';
		return new Date(iso).toLocaleString(undefined, {
			weekday: 'short',
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	});

	let busy = $state(false);
	let snoozeButton = $state<{ element: HTMLElement | null } | null>(null);

	$effect(() => {
		if (ringingTaskId()) snoozeButton?.element?.focus();
	});

	async function answer(action: 'snooze' | 'dismiss') {
		const id = ringingTaskId();
		if (!id || busy) return;
		busy = true;
		try {
			const options = { id: hashId(id), taskId: id, title: task?.title ?? '' };
			await (action === 'snooze' ? IkoroAlarm.snooze(options) : IkoroAlarm.dismiss(options));
		} finally {
			// The overlay must come down even if the bridge call failed — `alarmSnoozed` /
			// `alarmDismissed` normally clear it.
			stopRinging();
			busy = false;
		}
	}

	async function markDone() {
		const id = ringingTaskId();
		if (!id || busy) return;
		busy = true;
		try {
			const outcome = await markTaskDoneForAlarm(id);
			if (outcome && (!outcome.ok || !outcome.exact)) {
				showSnackbar(
					outcome.ok ? outcome.warning : 'Could not arm the next reminder — check alarm permissions.'
				);
			}
		} finally {
			stopRinging();
			busy = false;
		}
	}
</script>

{#if ringingTaskId()}
	<div
		class="fixed inset-0 z-55 flex flex-col justify-center gap-6 bg-background px-6 pt-[calc(2.5rem_+_env(safe-area-inset-top))] pb-[calc(2.5rem_+_env(safe-area-inset-bottom))] text-center"
		role="alertdialog"
		aria-modal="true"
		aria-label="Alarm ringing"
	>
		<div class="flex flex-col items-center gap-3">
			<p class="text-xs tracking-widest text-muted-foreground uppercase">Reminder</p>
			<h2 class="text-2xl font-medium text-foreground">{task?.title ?? 'Reminder'}</h2>
			{#if task?.notes}
				<p class="max-w-prose text-sm text-muted-foreground">{task.notes}</p>
			{/if}
			{#if alarmTime}
				<p class="text-sm font-medium text-primary">{alarmTime}</p>
			{/if}
		</div>

		<div class="flex flex-col gap-3">
			<Button
				bind:this={snoozeButton}
				variant="filled"
				size="m"
				class="ringing-action block h-14 min-h-12 w-full"
				icon={iconSvg('bell')}
				onclick={() => answer('snooze')}
				disabled={busy}
			>
				Snooze
			</Button>
			<Button
				variant="tonal"
				size="m"
				class="ringing-action block h-14 min-h-12 w-full"
				onclick={() => answer('dismiss')}
				disabled={busy}
			>
				Dismiss
			</Button>
			{#if task?.repeat != null}
				<Button
					variant="tonal"
					size="m"
					class="ringing-action block h-14 min-h-12 w-full"
					icon={iconSvg('check')}
					onclick={markDone}
					disabled={busy}
				>
					Mark done
				</Button>
			{/if}
		</div>
	</div>
{/if}

<style>
	/* Auto-exposed by define.js from .mtrl-button; w-full on the host alone leaves the inner button short. */
	:global(m-button.ringing-action::part(button)) {
		width: 100%;
	}
</style>
