<script lang="ts">
	/**
	 * Sync is opt-in, and the panel says so before it asks for anything.
	 *
	 * Turning sync on marks every existing row dirty, because the server has
	 * never seen it — skip that and the user's tasks silently never appear on
	 * their other phone, with no error anywhere. It is the classic local-first
	 * sync bug and it is worth a sentence in the UI rather than only a line in a
	 * commit message.
	 */
	import { Button, TextField } from 'material/svelte';
	import { iconSvg } from '#lib/icon-markup';
	import Cloud from 'lucide-svelte/icons/cloud';
	import CloudOff from 'lucide-svelte/icons/cloud-off';
	import TriangleAlert from 'lucide-svelte/icons/triangle-alert';
	import {
		currentStatus,
		onStatus,
		sync,
		enableSync,
		disableSync,
		type SyncStatus
	} from '$lib/sync/client';
	import { getSyncSettings } from '$lib/sync/config';
	import { createHttpTransport } from '$lib/sync/transport';
	import { reconcile } from '$lib/alarms/reconcile';
	import { getScheduler } from '$lib/alarms/scheduler';

	let status = $state<SyncStatus>(currentStatus());
	let baseUrl = $state('');
	let editing = $state(false);
	let loaded = $state(false);

	$effect(() => {
		const stop = onStatus((next) => (status = next));
		if (!loaded) {
			loaded = true;
			void getSyncSettings().then((settings) => {
				baseUrl = settings.baseUrl;
				editing = !settings.enabled;
			});
		}
		return stop;
	});

	async function runSync() {
		const settings = await getSyncSettings();
		if (!settings.baseUrl) return;
		await sync(createHttpTransport(settings.baseUrl));
		// Imported alarms arrive as data, not as armed platform notifications, so
		// the store has to be reconciled against the platform after every pull.
		await reconcile({ scheduler: getScheduler() });
	}

	async function turnOn() {
		await enableSync(baseUrl);
		editing = false;
		await runSync();
	}

	async function turnOff() {
		await disableSync();
		editing = true;
	}

	const pending = $derived(status.pending);
	const enabled = $derived(status.state !== 'off');
</script>

<div class="grid grid-cols-1 gap-4">
	{#if !enabled && !editing}
		<div class="flex items-start gap-2 text-sm text-muted-foreground">
			<CloudOff class="mt-0.5 size-4 shrink-0" />
			<p>
				Sync is off. Everything stays on this device — there is no account, and nothing leaves it
				until you turn this on.
			</p>
		</div>
		<Button
			variant="outlined"
			size="s"
			icon={iconSvg('cloud')}
			class="[--mtrl-density:2]"
			onclick={() => (editing = true)}
		>
			Turn on sync
		</Button>
	{:else}
		<div class="flex items-start gap-2 text-sm">
			<Cloud class="mt-0.5 size-4 shrink-0 text-tertiary" />
			<p class="min-w-0">
				Syncing with <span class="font-medium break-all">{baseUrl || 'your server'}</span>
				{#if status.lastSyncedAt}
					— last synced {new Date(status.lastSyncedAt).toLocaleString()}.
				{/if}
			</p>
		</div>

		{#if status.state === 'error' && status.error}
			<p
				class="flex items-start gap-2 rounded-md bg-tertiary-container p-2 text-sm font-medium text-on-tertiary-container"
			>
				<TriangleAlert class="mt-0.5 size-4 shrink-0" />
				<span class="min-w-0 wrap-break-word"
					>{status.error} — your changes are safe and will be retried.</span
				>
			</p>
		{/if}

		{#if pending > 0}
			<p class="text-xs text-muted-foreground">
				{pending} change{pending === 1 ? '' : 's'} waiting to upload.
			</p>
		{/if}

		<div class="flex flex-wrap gap-2">
			<Button
				variant="outlined"
				size="s"
				icon={iconSvg('refresh-cw')}
				class="[--mtrl-density:2]"
				onclick={runSync}
				disabled={status.state === 'pushing' || status.state === 'pulling'}
			>
				{status.state === 'pushing' || status.state === 'pulling' ? 'Syncing…' : 'Sync now'}
			</Button>
			<Button variant="text" size="s" class="[--mtrl-density:2]" onclick={turnOff}>Turn off</Button>
		</div>

		<p class="text-xs text-muted-foreground">
			Turning sync on uploads everything currently on this device, including tasks you already wrote
			down. Nothing on this device is deleted when you turn it off.
		</p>
	{/if}

	{#if editing}
		<div class="grid grid-cols-1 gap-2 border-t pt-4">
			<TextField
				label="Your sync server"
				variant="outlined"
				type="url"
				placeholder="https://ikoro-sync.example.com"
				bind:value={baseUrl}
				oninput={(event) => (baseUrl = event.detail.value)}
			/>
			<div class="flex gap-2">
				<Button size="s" class="[--mtrl-density:2]" onclick={turnOn} disabled={!baseUrl.trim()}>
					Connect
				</Button>
				<Button
					size="s"
					variant="text"
					class="[--mtrl-density:2]"
					onclick={() => (editing = false)}
				>
					Cancel
				</Button>
			</div>
			<p class="text-xs text-muted-foreground">
				Self-hosted, and yours alone. Ikoro does not run one, and there is no account to create —
				you sign in with a passkey on the server you point this at.
			</p>
		</div>
	{/if}
</div>
