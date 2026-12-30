<script lang="ts">
	/** "Add a task" — a ghost row that becomes a one-field form, shared by every screen. */
	import { Button, TextField } from 'material/svelte';
	import { iconSvg } from '#lib/icon-markup';
	import { tick } from 'svelte';
	import * as repo from '$lib/db/repo';
	import { liveLists } from '$lib/stores/view';

	let {
		listId,
		dueDate = null,
		label = 'Add a task'
	}: {
		listId?: string;
		/** Pre-fills the day, so a task added on Today lands on Today. */
		dueDate?: string | null;
		label?: string;
	} = $props();

	let adding = $state(false);
	let title = $state('');
	let field = $state<{ element: HTMLElement | null } | null>(null);

	// Already in the user's own order, so "first" is the list they put at the top.
	const targetListId = $derived(listId ?? liveLists()[0]?.id ?? null);

	// `delegatesFocus: true` on <m-text-field> sends focus() to its inner input.
	async function open() {
		adding = true;
		await tick();
		field?.element?.focus();
	}

	// A form because it has an input. `command` is only for input-less actions.
	async function addTask(event: SubmitEvent) {
		event.preventDefault();
		if (!targetListId) return;
		const trimmed = title.trim();
		if (!trimmed) return;
		await repo.createTask({ listId: targetListId, title: trimmed, dueDate });
		title = '';
		field?.element?.focus();
	}

	function clearAdd() {
		if (title.trim()) return;
		collapse();
	}

	function collapse() {
		title = '';
		adding = false;
	}
</script>

{#if targetListId}
	{#if adding}
		<form class="mb-2" onsubmit={addTask}>
			<TextField
				bind:this={field}
				name="title"
				label="Task title"
				variant="outlined"
				bind:value={title}
				oninput={(event) => (title = event.detail.value)}
				onfocusout={clearAdd}
				onkeydown={(e) => e.key === 'Escape' && collapse()}
			/>
			<!-- Hidden submit: Enter must submit; shadow-DOM Enter behaviour is unverified. -->
			<button type="submit" class="sr-only" tabindex="-1" aria-hidden="true">Add</button>
		</form>
	{:else}
		<!-- 48dp: `.mtrl-button--s` = 40px + 4px * --mtrl-density(2), host h-12 matches. -->
		<Button
			variant="outlined"
			size="s"
			icon={iconSvg('plus')}
			class="mb-2 h-12 w-full justify-start [--mtrl-density:2] [--mtrl-button-toolbar-min-width:100%]"
			onclick={open}
		>
			{label}
		</Button>
	{/if}
{/if}
