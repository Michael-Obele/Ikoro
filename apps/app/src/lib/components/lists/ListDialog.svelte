<script lang="ts">
	/** Create / rename / delete a list. Deleting cascades to every task inside it. */
	import { Button, Dialog, TextField } from 'material/svelte';
	import * as repo from '$lib/db/repo';

	// `open` shows the dialog; `mode` only says what for — 'create' is a real mode, not "closed".
	let {
		open = $bindable(false),
		mode = $bindable<'create' | 'rename' | 'delete'>('create'),
		listId = $bindable(null),
		listName = $bindable(''),
		ondone
	}: {
		open?: boolean;
		mode?: 'create' | 'rename' | 'delete';
		listId?: string | null;
		listName?: string;
		ondone?: (result: { created?: string; renamed?: string; deleted?: string }) => void;
	} = $props();

	let draft = $state('');
	let busy = $state(false);

	function seedDraft() {
		draft = mode === 'rename' ? listName : '';
	}

	function close() {
		open = false;
		// Two-way binding writes '' back into the material field, clearing it on close.
		draft = '';
		mode = 'create';
		listId = null;
	}

	// A form, because it has a text input. `command` is for input-less actions.
	async function submit(event?: SubmitEvent) {
		event?.preventDefault();
		if (busy) return;
		const value = draft.trim();
		if (mode === 'rename') {
			if (!listId || !value) return;
			busy = true;
			await repo.renameList(listId, value);
			busy = false;
			ondone?.({ renamed: listId });
			close();
			return;
		}
		if (!value) return;
		busy = true;
		const created = await repo.createList(value);
		busy = false;
		ondone?.({ created: created.id });
		close();
	}

	async function confirmDelete() {
		if (!listId || busy) return;
		busy = true;
		await repo.deleteList(listId);
		busy = false;
		ondone?.({ deleted: listId });
		close();
	}
</script>

<Dialog
	{open}
	onopen={seedDraft}
	onclose={() => close()}
	headline={mode === 'rename' ? 'Rename list' : mode === 'delete' ? 'Delete list' : 'New list'}
>
	<!-- One actions snippet at Dialog level: snippets declared inside {#if} never
	     reach the footer slot (device-verified 2026-12-30 — buttons didn't mount). -->
	{#snippet actions()}
		<Button variant="text" class="[--mtrl-density:2]" onclick={close}>Cancel</Button>
		{#if mode === 'delete'}
			<!-- Host-level M3 colour tokens: the shadow button reads `--mtrl-sys-color-*`. -->
			<Button
				variant="filled"
				class="[--mtrl-density:2] [--mtrl-sys-color-on-primary:var(--md-sys-color-on-error)] [--mtrl-sys-color-primary:var(--md-sys-color-error)]"
				onclick={confirmDelete}
			>
				Delete
			</Button>
		{:else}
			<Button
				variant="filled"
				class="[--mtrl-density:2]"
				onclick={() => void submit()}
				disabled={busy || !draft.trim()}
			>
				{mode === 'rename' ? 'Save' : 'Create'}
			</Button>
		{/if}
	{/snippet}
	{#if mode === 'delete'}
		<p>“{listName}” and every task inside it will be deleted. This cannot be undone.</p>
	{:else}
		<form id="list-name-form" class="grid grid-cols-1 gap-4" onsubmit={submit}>
			<TextField label="Name" name="name" bind:value={draft} />
		</form>
	{/if}
</Dialog>
