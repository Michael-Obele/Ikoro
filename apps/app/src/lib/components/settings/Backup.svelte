<script lang="ts">
	/**
	 * Export / import, and the stale-backup nudge.
	 *
	 * Import confirms first, and says out loud which side wins: a user who
	 * restores a two-week-old file onto a device with today's edits needs to know
	 * before the merge, not after.
	 *
	 * Validation errors are listed field by field. "Invalid file" is the least
	 * useful thing this panel could say.
	 */
	import { Button } from 'material/svelte';
	import { iconSvg } from '#lib/icon-markup';
	import { Upload, TriangleAlert } from 'lucide-svelte/icons';
	import { exportAll, importAll, markExported, lastExportAt, ImportError } from '$lib/db/backup';
	import { exportJson, fileNameFor, readJsonFile, FileReadError } from '$lib/utils/download';
	let pending = $state<File | null>(null);
	let result = $state<{ lists: number; tasks: number; skipped: number } | null>(null);
	let problems = $state<string[]>([]);
	let error = $state<string | null>(null);
	let busy = $state(false);
	let lastExport = $state<string | null>(null);
	let dismissed = $state(false);

	async function refreshLastExport() {
		lastExport = await lastExportAt();
	}

	async function exportNow() {
		busy = true;
		error = null;
		try {
			const dump = await exportAll();
			// Awaited: on Android this hands the file to the share sheet, and a
			// cancelled share must not be recorded as a completed backup.
			await exportJson(fileNameFor(new Date()), dump);
			await markExported();
			await refreshLastExport();
		} catch (caught) {
			// The share sheet rejecting is deliberate user action when they cancel,
			// so it is not an error worth a red banner.
			const message = caught instanceof Error ? caught.message : String(caught);
			if (!/cancel/i.test(message)) error = message;
		} finally {
			busy = false;
		}
	}

	function choose(file: File | null) {
		pending = file;
		result = null;
		problems = [];
		error = null;
	}

	async function confirmImport() {
		if (!pending) return;
		busy = true;
		error = null;
		problems = [];
		try {
			const parsed = await readJsonFile(pending);
			result = await importAll(parsed);
		} catch (caught) {
			if (caught instanceof ImportError) {
				error = caught.message;
				problems = caught.paths;
			} else if (caught instanceof FileReadError) {
				error = caught.message;
			} else {
				error = caught instanceof Error ? caught.message : 'Import failed.';
			}
			result = null;
		} finally {
			busy = false;
		}
	}

	const daysSinceExport = $derived(
		lastExport ? Math.floor((Date.now() - new Date(lastExport).getTime()) / 86_400_000) : null
	);
	const stale = $derived(daysSinceExport !== null && daysSinceExport > 7);

	$effect(() => {
		void refreshLastExport();
	});
</script>

<div class="grid grid-cols-1 gap-4">
	<div class="flex flex-wrap gap-2">
		<Button
			variant="outlined"
			size="s"
			icon={iconSvg('download')}
			class="[--mtrl-density:2]"
			onclick={exportNow}
			disabled={busy}
		>
			Export
		</Button>

		<!-- material has no file picker; keep the native input inside a relative label. -->
		<label class="relative inline-flex">
			<input
				type="file"
				accept="application/json,.json"
				class="sr-only"
				onchange={(e) => choose(e.currentTarget.files?.[0] ?? null)}
			/>
			<span
				class="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-md border border-outline px-4 text-sm transition-colors hover:bg-secondary-container"
			>
				<Upload class="size-4" /> Import
			</span>
		</label>
	</div>

	<p class="text-xs text-muted-foreground">
		The backup is a plain JSON file containing your task titles, notes, dates and alarms in the
		clear. Anyone who has it can read it.
	</p>

	{#if stale && !dismissed}
		<div
			class="flex items-start gap-2 rounded-md border border-outline bg-tertiary-container p-2.5 text-sm text-on-tertiary-container"
		>
			<TriangleAlert class="mt-0.5 size-4 shrink-0" />
			<div class="flex-1">
				<p>
					Last backup: {daysSinceExport}
					{daysSinceExport === 1 ? 'day' : 'days'} ago.
				</p>
				<Button variant="text" size="s" class="[--mtrl-density:2]" onclick={() => (dismissed = true)}>
					Dismiss
				</Button>
			</div>
		</div>
	{/if}

	{#if pending}
		<div class="rounded-md border border-outline p-3 text-sm">
			<p class="font-medium wrap-break-word">Restore from “{pending.name}”?</p>
			<p class="mt-1 text-muted-foreground">
				Records already on this device keep their newer edits. Only fields missing or older than the
				local copy are replaced.
			</p>
			<div class="mt-3 flex gap-2">
				<Button size="s" class="[--mtrl-density:2]" onclick={confirmImport} disabled={busy}>
					Restore
				</Button>
				<Button size="s" variant="text" class="[--mtrl-density:2]" onclick={() => choose(null)}>
					Cancel
				</Button>
			</div>
		</div>
	{/if}

	{#if result}
		<p class="text-sm">
			Imported {result.lists}
			{result.lists === 1 ? 'list' : 'lists'} · {result.tasks}
			{result.tasks === 1 ? 'task' : 'tasks'}
			{#if result.skipped > 0}
				<span class="font-medium text-tertiary">
					· {result.skipped}
					{result.skipped === 1 ? 'task was' : 'tasks were'} skipped: their list was not in the file
				</span>
			{/if}
		</p>
	{/if}

	{#if error}
		<div class="rounded-md border border-error bg-error-container p-3 text-sm text-on-error-container">
			<p class="font-medium">{error}</p>
			{#if problems.length > 0}
				<ul class="mt-1.5 grid min-w-0 gap-0.5 font-mono text-xs text-muted-foreground">
					{#each problems as problem (problem)}
						<li class="break-all">{problem}</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}
</div>
