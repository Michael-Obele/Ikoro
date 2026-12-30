<script lang="ts">
	/** Search: narrow every live task by one keyword, over title and notes. */
	import { Button, TextField } from 'material/svelte';
	import Search from '@lucide/svelte/icons/search';
	import EmptyState from '#lib/components/shell/EmptyState.svelte';
	import TaskRow from '#lib/components/task/TaskRow.svelte';
	import TaskSheet from '#lib/components/task/TaskSheet.svelte';
	import type { Task } from '#lib/db/schema';
	import { liveTasks } from '#lib/stores/view';

	let query = $state('');
	let editing = $state<Task | null>(null);
	let sheetOpen = $state(false);

	const needle = $derived(query.trim().toLowerCase());

	// `liveAll()` is not index-aware, so the single live subscription is narrowed here.
	const results = $derived.by(() => {
		if (!needle) return [];
		return liveTasks().filter(
			(t) =>
				t.title.toLowerCase().includes(needle) || (t.notes ?? '').toLowerCase().includes(needle)
		);
	});

	function openTask(task: Task) {
		editing = task;
		sheetOpen = true;
	}
</script>

<svelte:head>
	<title>Search · Ikoro</title>
</svelte:head>

<div class="mx-auto w-full max-w-2xl px-4 py-6">
	<header class="mb-3 flex items-baseline gap-3">
		<h1 class="text-xl font-semibold tracking-tight">Search</h1>
		{#if needle}
			<span class="text-xs text-muted-foreground" aria-live="polite">
				{results.length}
				{results.length === 1 ? 'result' : 'results'}
			</span>
		{/if}
	</header>

	<TextField label="Search tasks" ariaLabel="Search tasks" type="text" bind:value={query} />

	{#if !needle}
		<EmptyState icon={Search} title="Type to search your tasks" />
	{:else if results.length === 0}
		<EmptyState icon={Search} title="Nothing matches '{query.trim()}'">
			{#snippet action()}
				<Button variant="outlined" size="s" onclick={() => (query = '')}>Clear search</Button>
			{/snippet}
		</EmptyState>
	{:else}
		<ul class="mt-3">
			{#each results as task (task.id)}
				<li><TaskRow {task} onopen={openTask} /></li>
			{/each}
		</ul>
	{/if}
</div>

<TaskSheet bind:task={editing} bind:open={sheetOpen} />
