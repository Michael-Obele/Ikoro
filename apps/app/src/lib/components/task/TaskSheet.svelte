<script lang="ts">
	/** The task editor. Every field saves itself — there is no Save button to lose work behind. */
	import { useDebounce } from 'runed';
	import {
		BottomSheet,
		Button,
		Checkbox,
		Chip,
		Chips,
		IconButton,
		Select,
		SelectOption,
		TextField
	} from 'material/svelte';
	import { iconSvg } from '#lib/icon-markup';
	import DuePicker from './DuePicker.svelte';
	import PriorityPicker from './PriorityPicker.svelte';
	import AlarmSheet from './AlarmSheet.svelte';
	import * as repo from '$lib/db/repo';
	import { completeTask } from '$lib/tasks/complete';
	import { TASK_COLOR_IDS, TASK_COLORS, taskColorValue } from '$lib/task-colors';
	import { liveSubtasksByParent, liveTasks } from '$lib/stores/view';
	import { getScheduler, armAlarm } from '$lib/alarms/scheduler';
	import { ringtoneFor } from '$lib/alarms/ringtone';
	import { deriveAlarmAt } from '$lib/utils/time';
	import { dismissKeyboard } from '$lib/utils/keyboard';
	import { showSnackbar } from '#lib/snackbar.svelte';
	import type { CustomRepeat, Task } from '$lib/db/schema';

	let {
		task = $bindable(null),
		open = $bindable(false),
		onopenchange
	}: {
		task: Task | null;
		open?: boolean;
		onopenchange?: (open: boolean) => void;
	} = $props();

	const NOTES_DEBOUNCE_MS = 400;

	/** Mirrors PriorityPicker's chip labels — the prose form of the ramp. */
	const PRIORITY_NAMES = ['None', 'Low', 'Medium', 'High'] as const;

	// Drafts write straight through, so the row behind the sheet updates as you type.
	let title = $state('');
	let notes = $state('');
	let priority = $state<Task['priority']>(0);
	let color = $state<string | null>(null);
	let lastSavedNotes = $state<string | null>(null);
	let confirmingDelete = $state(false);
	let loadedId: string | null = null;

	$effect(() => {
		// Re-seed drafts only when a DIFFERENT task opens, keyed on the id.
		if (task && task.id !== loadedId) {
			loadedId = task.id;
			title = task.title;
			notes = task.notes ?? '';
			priority = task.priority;
			color = task.color ?? null;
			lastSavedNotes = task.notes ?? '';
			confirmingDelete = false;
			customOpen = false;
			draftSig = '';
			everyText = '2';
			unit = 'day';
			byDayChips = [];
		}
	});

	/** The live row behind the sheet — a route's tap-time snapshot goes stale on the first write. */
	const liveTask = $derived.by(() => {
		const id = task?.id;
		if (!id) return null;
		return liveTasks().find((row) => row.id === id) ?? task;
	});

	// No draft here: `DuePicker` is controlled by these two, so picker, alarm and row cannot disagree.
	const dueDate = $derived(liveTask?.dueDate ?? null);
	const dueTime = $derived(liveTask?.dueTime ?? null);
	const repeat = $derived(liveTask?.repeat ?? null);

	const REPEAT_OPTIONS = [
		{ value: 'never', label: 'Never' },
		{ value: 'daily', label: 'Daily' },
		{ value: 'weekdays', label: 'Weekdays' },
		{ value: 'weekly', label: 'Weekly' },
		{ value: 'monthly', label: 'Monthly' },
		{ value: 'custom', label: 'Custom…' }
	] as const;

	const CUSTOM_UNITS = [
		{ value: 'day', label: 'Days' },
		{ value: 'week', label: 'Weeks' },
		{ value: 'month', label: 'Months' }
	] as const;
	type CustomUnit = CustomRepeat['unit'];

	const WEEKDAYS = [
		{ value: '0', label: 'Sun' },
		{ value: '1', label: 'Mon' },
		{ value: '2', label: 'Tue' },
		{ value: '3', label: 'Wed' },
		{ value: '4', label: 'Thu' },
		{ value: '5', label: 'Fri' },
		{ value: '6', label: 'Sat' }
	] as const;

	const customRepeat = $derived(typeof repeat === 'object' && repeat !== null ? repeat : null);
	const repeatSelectValue = $derived(
		typeof repeat === 'object' && repeat !== null ? 'custom' : (repeat ?? 'never')
	);

	let customOpen = $state(false);
	let everyText = $state('2');
	let unit = $state<CustomUnit>('day');
	let byDayChips = $state<string[]>([]);
	let draftSig = '';

	const everyValid = $derived(
		/^\d+$/.test(everyText.trim()) &&
			Number.isSafeInteger(Number(everyText.trim())) &&
			Number(everyText.trim()) >= 1
	);
	const customError = $derived(
		!everyValid
			? 'Enter a whole number of 1 or more.'
			: byDayChips.some((d) => !/^[0-6]$/.test(d))
				? 'Weekdays must be between Sunday (0) and Saturday (6).'
				: null
	);

	// Re-seed custom drafts only when the stored value actually changes, so an invalid draft survives.
	$effect(() => {
		const sig = customRepeat
			? `${customRepeat.every}|${customRepeat.unit}|${Array.isArray(customRepeat.byDay) ? customRepeat.byDay.join(',') : ''}`
			: '';
		if (sig === draftSig) return;
		draftSig = sig;
		if (!customRepeat) return;
		everyText = String(customRepeat.every);
		unit = customRepeat.unit;
		byDayChips = Array.isArray(customRepeat.byDay)
			? customRepeat.byDay.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).map(String)
			: [];
	});

	/** Autosave, same as `savePriority`. */
	async function saveRepeat(value: Task['repeat']) {
		if (!task) return;
		await repo.updateTask(task.id, { repeat: value });
	}

	function onRepeatChange(value: string | null) {
		if (value === 'custom') {
			customOpen = true;
			if (!customRepeat) void saveRepeat({ every: 2, unit: 'day' });
			return;
		}
		customOpen = false;
		if (value === 'never' || value === null) {
			void saveRepeat(null);
			return;
		}
		if (value === 'daily' || value === 'weekdays' || value === 'weekly' || value === 'monthly') {
			void saveRepeat(value);
		}
	}

	function commitCustom() {
		if (!everyValid || customError) return;
		const days = [...new Set(byDayChips.map(Number))].sort((a, b) => a - b);
		void saveRepeat({
			every: Number(everyText.trim()),
			unit,
			...(unit === 'week' && days.length > 0 ? { byDay: days } : {})
		});
	}

	function onUnitChange(value: string | null) {
		if (value !== 'day' && value !== 'week' && value !== 'month') return;
		unit = value;
		commitCustom();
	}

	const saveNotes = useDebounce(async (value: string) => {
		if (!task) return;
		await repo.updateTask(task.id, { notes: value || null });
	}, NOTES_DEBOUNCE_MS);

	function onNotesInput(value: string) {
		notes = value;
		if (task && value !== lastSavedNotes) saveNotes(value);
	}

	async function saveTitle(value: string) {
		if (!task || !value.trim()) return;
		await repo.updateTask(task.id, { title: value.trim() });
	}

	/** Write the schedule and MOVE any armed alarm with it — `alarmAt` does not follow the date on its own. */
	let scheduleChain: Promise<void> = Promise.resolve();

	/**
	 * One schedule write at a time, with the row id captured at ENQUEUE time — a late
	 * lookup would land on whatever row the sheet had moved to.
	 */
	function queueSchedule(nextDate: string | null, nextTime: string | null): Promise<void> {
		const id = liveTask?.id ?? null;
		if (!id) return Promise.resolve();
		scheduleChain = scheduleChain.then(
			() => applySchedule(id, nextDate, nextTime),
			() => applySchedule(id, nextDate, nextTime)
		);
		return scheduleChain;
	}

	/**
	 * 300 ms of quiet: the first digit of a typed date must not clear the clock. Never
	 * call `.cancel()` first — runed's `cancel()` kills the next call too.
	 */
	const applyScheduleDebounced = useDebounce(
		(nextDate: string | null, nextTime: string | null) => {
			queueSchedule(nextDate, nextTime).catch(() => {});
		},
		300
	);

	function debounceSchedule(nextDate: string | null, nextTime: string | null) {
		// A superseded call rejects with 'Cancelled'; swallow it.
		applyScheduleDebounced(nextDate, nextTime).catch(() => {});
	}

	/** `''` is a real clear; a partial value is a keystroke still in progress. */
	function onDateChange(value: string) {
		if (value !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
		// Clearing the day clears the time too; both go through the debounce.
		debounceSchedule(value || null, value ? dueTime : null);
	}

	function onTimeChange(value: string) {
		if (value !== '' && !/^\d{2}:\d{2}$/.test(value)) return;
		debounceSchedule(dueDate, value || null);
	}

	async function applySchedule(
		rowId: string,
		nextDate: string | null,
		nextTime: string | null
	) {
		const row = liveTasks().find((candidate) => candidate.id === rowId);
		if (!row) return;
		await repo.updateTask(rowId, { dueDate: nextDate, dueTime: nextTime });
		if (row.alarmAt === null) return;

		const scheduler = getScheduler();
		const at = deriveAlarmAt(nextDate, nextTime);

		const disarm = async (note: string) => {
			if (row.alarmId) await scheduler.cancel(row.alarmId);
			await repo.updateTask(rowId, { alarmAt: null, alarmId: null, alarmFiredAt: null });
			showSnackbar(note);
		};

		if (!at) {
			return disarm(
				nextDate === null
					? 'Date cleared — reminder switched off.'
					: 'Time cleared — reminder switched off.'
			);
		}
		if (at === row.alarmAt) return;
		if (new Date(at).getTime() <= Date.now()) {
			return disarm('That time has already passed — reminder switched off.');
		}

		// Cancel only once the replacement is known to be valid and in the future.
		if (row.alarmId) await scheduler.cancel(row.alarmId);
		const outcome = await armAlarm(scheduler, {
			taskId: row.id,
			title: row.title,
			at,
			ringtone: ringtoneFor(row),
			description: row.notes
		});

		if (!outcome.ok) {
			await repo.updateTask(rowId, { alarmAt: null, alarmId: null, alarmFiredAt: null });
			showSnackbar('Could not move the reminder — check alarm permissions.');
			return;
		}

		await repo.updateTask(rowId, { alarmAt: at, alarmId: outcome.platformId, alarmFiredAt: null });
		const moved = `Reminder moved to ${new Date(at).toLocaleString()}`;
		showSnackbar(outcome.exact ? moved : `${moved} — ${outcome.warning}`);
	}

	async function savePriority() {
		if (!task) return;
		await repo.updateTask(task.id, { priority });
	}

	/** Autosave, same as `savePriority`. `null` is the explicit "None" choice. */
	async function saveColor(value: string | null) {
		color = value;
		if (!task) return;
		await repo.updateTask(task.id, { color: value });
	}

	async function remove() {
		if (!task) return;
		await repo.deleteTask(task.id);
		close();
	}

	// ── subtasks ────────────────────────────────────────────────────────────────

	/** Subtasks of the open task, only when it is TOP-LEVEL — subtasks are one level deep. */
	const subtasks = $derived(
		task && task.parentId === null ? (liveSubtasksByParent().get(task.id) ?? []) : []
	);
	const subtaskProgress = $derived(
		subtasks.length === 0
			? null
			: `${subtasks.filter((s) => s.completedAt !== null).length}/${subtasks.length}`
	);

	/** "Add subtask" — one field, Enter commits, Escape or empty-blur puts it away. */
	let addingSubtask = $state(false);
	let subtaskField = $state<{ element: HTMLElement | null } | null>(null);

	$effect(() => {
		if (addingSubtask) subtaskField?.element?.focus();
	});

	async function addSubtask(event: SubmitEvent) {
		event.preventDefault();
		if (!task) return;
		const form = event.currentTarget as HTMLFormElement;
		const title = String(new FormData(form).get('subtask-title') ?? '').trim();
		if (!title) {
			addingSubtask = false;
			return;
		}
		// repo.createTask inherits listId from the parent; passing it keeps the call honest.
		await repo.createTask({ listId: task.listId, title, parentId: task.id });
		form.reset();
		// The keyboard was hiding the list it just grew.
		dismissKeyboard();
		addingSubtask = false;
	}

	function clearSubtaskAdd(event: FocusEvent) {
		const value = (event.currentTarget as HTMLElement & { value?: string }).value ?? '';
		if (value.trim()) return;
		addingSubtask = false;
	}

	async function toggleSubtask(sub: Task) {
		await completeTask(sub);
	}

	async function removeSubtask(id: string) {
		await repo.deleteTask(id);
	}

	/** Close, flushing anything still in the debounce window. */
	async function close() {
		saveNotes.cancel();
		// A focused input keeps the keyboard up over a closing sheet.
		dismissKeyboard();
		if (task && notes !== lastSavedNotes) {
			await repo.updateTask(task.id, { notes: notes || null });
		}
		open = false;
		onopenchange?.(false);
	}
</script>

<BottomSheet
	open={open}
	onclose={() => close()}
	modal
	expanded
	ariaLabel="Edit this task"
>
	<!-- The drag handle's hardcoded "Close sheet" label is drag-only; give tap users a real button. -->
	{#snippet headline()}
		<div class="flex items-center justify-between gap-2">
			<span>Task</span>
			<IconButton
				icon={iconSvg('x')}
				ariaLabel="Close"
				class="[--mtrl-density:2]"
				onclick={close}
			/>
		</div>
	{/snippet}
	{#if task}
		<!-- `min-h-0` makes `overflow-y-auto` mean anything: a flex child defaults to min-height auto. -->
		<div
			class="flex min-h-0 flex-1 flex-col overflow-y-auto pb-[calc(1.5rem_+_max(env(safe-area-inset-bottom),3rem))]"
		>
			<div class="grid grid-cols-1 gap-1.5 border-b border-outline-variant py-4">
				<TextField
					label="Title"
					name="title"
					bind:value={title}
					oninput={(e) => saveTitle(e.detail.value)}
				/>
			</div>

			<div class="grid grid-cols-1 gap-1.5 border-b border-outline-variant py-4">
				<TextField
					type="multiline"
					rows={5}
					label="Notes"
					name="notes"
					placeholder="Add details"
					bind:value={notes}
					oninput={(e) => onNotesInput(e.detail.value)}
				/>
			</div>

			<div class="border-b border-outline-variant py-4">
				<DuePicker {dueDate} {dueTime} ondatechange={onDateChange} ontimechange={onTimeChange} />
				<div class="mt-3">
					<Select
						label="Repeat"
						name="repeat"
						value={repeatSelectValue}
						onchange={(e) => onRepeatChange(e.detail.value)}
					>
						{#each REPEAT_OPTIONS as opt (opt.value)}
							<SelectOption value={opt.value}>{opt.label}</SelectOption>
						{/each}
					</Select>
				</div>
				{#if customOpen || customRepeat}
					<div class="mt-3 flex flex-col gap-2 rounded-2xl bg-surface-container-low p-3">
						<div class="flex flex-wrap items-start gap-2">
							<div class="min-w-24 flex-1">
								<TextField
									label="Every"
									name="repeat-every"
									type="number"
									inputmode="numeric"
									bind:value={everyText}
									error={customError !== null}
									supportingText={customError ?? 'Interval count'}
									oninput={(e) => {
										everyText = e.detail.value;
										commitCustom();
									}}
								/>
							</div>
							<div class="min-w-32 flex-1">
								<Select
									label="Unit"
									name="repeat-unit"
									value={unit}
									onchange={(e) => onUnitChange(e.detail.value)}
								>
									{#each CUSTOM_UNITS as opt (opt.value)}
										<SelectOption value={opt.value}>{opt.label}</SelectOption>
									{/each}
								</Select>
							</div>
						</div>
						{#if unit === 'week'}
							<div>
								<p class="mb-1 text-xs text-muted-foreground">
									Weekdays (none = due day every {everyValid ? everyText.trim() : 'N'} weeks)
								</p>
								<Chips
									bind:value={byDayChips}
									ariaLabel="Repeat on weekdays"
									onchange={(e) => {
										byDayChips = Array.isArray(e.detail.value) ? e.detail.value.map(String) : [];
										commitCustom();
									}}
								>
									{#each WEEKDAYS as wd (wd.value)}
										<Chip value={wd.value} variant="filter">{wd.label}</Chip>
									{/each}
								</Chips>
							</div>
						{/if}
					</div>
				{/if}
			</div>

			<div class="grid grid-cols-1 gap-1.5 border-b border-outline-variant py-4">
				<!-- Current value in prose, so the section answers "what is it now?" at a glance. -->
				<div class="flex items-center justify-between">
					<span class="text-sm font-medium">Priority</span>
					<span class="text-sm text-muted-foreground" aria-live="polite">
						{PRIORITY_NAMES[priority]}
					</span>
				</div>
				<PriorityPicker bind:priority onchange={savePriority} />
			</div>

			<!-- Same swatch language as ThemeSchemePicker. "None" is a real choice, so it comes first. -->
			<div class="grid grid-cols-1 gap-1.5 border-b border-outline-variant py-4">
				<div class="flex items-center justify-between">
					<span class="text-sm font-medium">Color</span>
					<span class="text-sm text-muted-foreground" aria-live="polite">
						{color ? (TASK_COLORS[color]?.label ?? 'Custom') : 'None'}
					</span>
				</div>
				<div class="relative flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Color">
					<button
						type="button"
						role="radio"
						aria-checked={color === null}
						aria-label="No color"
						title="No color"
						onclick={() => saveColor(null)}
						class="relative flex size-12 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary"
					>
						<span
							class="size-8 rounded-full border-2 border-outline bg-transparent {color === null
								? 'ring-2 ring-primary ring-offset-2 ring-offset-surface-container-low'
								: ''}"
						></span>
						<span class="sr-only">No color</span>
					</button>

					{#each TASK_COLOR_IDS as id (id)}
						{@const selected = color === id}
						<button
							type="button"
							role="radio"
							aria-checked={selected}
							aria-label="{TASK_COLORS[id].label} color"
							title={TASK_COLORS[id].label}
							onclick={() => saveColor(id)}
							class="relative flex size-12 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary"
						>
							<span
								class="size-8 rounded-full border-2 border-outline {selected
									? 'ring-2 ring-primary ring-offset-2 ring-offset-surface-container-low'
									: ''}"
								style="background: {TASK_COLORS[id].value}"
							></span>
							<span class="sr-only">{TASK_COLORS[id].label}</span>
						</button>
					{/each}
				</div>
			</div>

			<!-- Gets the LIVE row, not the snapshot, or it arms from a stale date. -->
			<div class="border-b border-outline-variant py-4">
				<AlarmSheet task={liveTask ?? task} />
			</div>

			<!-- Subtasks, only for top-level tasks — they cannot nest. -->
			{#if task.parentId === null}
				<div class="border-b border-outline-variant py-4">
					<div class="flex items-center justify-between">
						<span class="text-sm font-medium">Subtasks</span>
						{#if subtaskProgress}
							<span class="text-xs text-muted-foreground tabular-nums" aria-live="polite">
								{subtaskProgress}
							</span>
						{/if}
					</div>

					{#if subtasks.length > 0}
						<ul class="mt-2">
							{#each subtasks as sub (sub.id)}
								<li
									class="flex items-center gap-1 border-b border-outline-variant/40 py-1 last:border-b-0"
								>
									<label class="flex size-12 shrink-0 cursor-pointer items-center justify-center">
										<Checkbox
											checked={sub.completedAt !== null}
											onchange={() => toggleSubtask(sub)}
											ariaLabel={sub.completedAt !== null
												? `Mark "${sub.title}" as not done`
												: `Mark "${sub.title}" as done`}
										/>
									</label>
									<!-- `task` is $bindable, so assigning swaps the sheet onto the subtask. -->
									<button
										type="button"
										class="min-w-0 flex-1 truncate py-1 text-left text-sm {sub.completedAt
											? 'text-muted-foreground line-through'
											: ''}"
										onclick={() => (task = sub)}
									>
										{sub.title}
									</button>
									<IconButton
										variant="standard"
										size="s"
										class="[--mtrl-density:2]"
										icon={iconSvg('trash-2')}
										ariaLabel="Delete {sub.title}"
										onclick={() => removeSubtask(sub.id)}
									/>
								</li>
							{/each}
						</ul>
					{/if}

					{#if addingSubtask}
						<form class="mt-2" onsubmit={addSubtask}>
							<TextField
								bind:this={subtaskField}
								name="subtask-title"
								label="Subtask title"
								onblur={clearSubtaskAdd}
								onkeydown={(e) => e.key === 'Escape' && (addingSubtask = false)}
							/>
							<button type="submit" class="sr-only" tabindex="-1" aria-hidden="true">Add</button>
						</form>
					{:else}
						<Button
							variant="outlined"
							size="s"
							class="mt-2 w-full [--mtrl-density:2]"
							onclick={() => (addingSubtask = true)}
						>
							Add subtask
						</Button>
					{/if}
				</div>
			{/if}

			<!-- mb-24 keeps the last controls scrollable above the lifted 48px snackbar. -->
			<div class="mt-auto mb-24 pt-4">
				{#if confirmingDelete}
					<div class="flex items-center gap-2">
						<p class="flex-1 text-sm text-muted-foreground">
							Delete this task? This cannot be undone.
						</p>
						<Button
							variant="text"
							size="s"
							class="[--mtrl-density:2]"
							onclick={() => (confirmingDelete = false)}
						>
							Keep
						</Button>
						<!-- Host-level M3 colour tokens: the internal button reads `--mtrl-sys-color-*`. -->
						<Button
							variant="filled"
							size="s"
							class="[--mtrl-density:2] [--mtrl-sys-color-primary:var(--md-sys-color-error)] [--mtrl-sys-color-on-primary:var(--md-sys-color-on-error)]"
							onclick={remove}
						>
							Delete
						</Button>
					</div>
				{:else}
					<Button
						variant="text"
						size="s"
						class="[--mtrl-density:2] [--mtrl-button-text-color:var(--md-sys-color-error)]"
						onclick={() => (confirmingDelete = true)}
					>
						Delete task
					</Button>
				{/if}
			</div>
		</div>
	{/if}
</BottomSheet>
