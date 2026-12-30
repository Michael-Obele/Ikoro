<script lang="ts">
	/** Four states as chips: none, low, medium, high. Tapping the active one clears it. */
	import { Chips, Chip } from 'material/svelte';
	import type { Priority } from '$lib/db/schema';

	let {
		priority = $bindable(0),
		onchange
	}: {
		priority?: Priority;
		onchange?: () => void;
	} = $props();

	const OPTIONS = [
		{ value: 'none', priority: 0, label: 'None' },
		{ value: 'low', priority: 1, label: 'Low' },
		{ value: 'medium', priority: 2, label: 'Medium' },
		{ value: 'high', priority: 3, label: 'High' }
	] as const;

	const selected = $derived(OPTIONS.find((o) => o.priority === priority)?.value ?? 'none');

	function pick(value: Priority) {
		priority = priority === value ? 0 : value;
		onchange?.();
	}

	// `selectionRequired` swallows deselect in `change`, so catch a tap on the active chip directly.
	function onChipClick(value: Priority) {
		if (priority === value) pick(0);
	}

	function onChipChange(event: CustomEvent<{ value: string | string[] | null }>) {
		const found = OPTIONS.find((option) => option.value === event.detail.value);
		if (found) pick(found.priority);
	}
</script>

<Chips
	class="tall-chips"
	selection="single"
	selectionRequired
	ariaLabel="Priority"
	value={selected}
	onchange={onChipChange}
>
	{#each OPTIONS as option (option.value)}
		<Chip value={option.value} variant="filter" onclick={() => onChipClick(option.priority)}>
			{option.label}
		</Chip>
	{/each}
</Chips>

<style>
	/* material 3.23.22 fixes .mtrl-chip at 32px; ::part(chip) is auto-exposed by define.js. */
	:global(m-chips.tall-chips::part(chip)) {
		height: 48px;
	}
</style>
