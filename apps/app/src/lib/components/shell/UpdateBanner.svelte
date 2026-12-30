<script lang="ts">
	/**
	 * Offers a newer GitHub release. Throttled inside `checkForUpdate`; a dismissal sticks
	 * per version, so the next release asks again.
	 */
	import { PersistedState } from 'runed';
	import { App as CapApp } from '@capacitor/app';
	import { IconButton } from 'material/svelte';
	import { iconSvg } from '#lib/icon-markup';
	import { checkForUpdate, type UpdateInfo } from '$lib/update';

	const VERSION = __IKORO_VERSION__;

	let update = $state<UpdateInfo | null>(null);
	const dismissed = new PersistedState<string>('ikoro:update-dismissed', '');

	async function check(): Promise<void> {
		update = await checkForUpdate(VERSION);
	}

	$effect(() => {
		void check();
		let disposed = false;
		let handle: { remove: () => Promise<void> } | null = null;
		void CapApp.addListener('appStateChange', ({ isActive }) => {
			if (isActive) void check();
		}).then((h) => {
			if (disposed) void h.remove();
			else handle = h;
		});
		return () => {
			disposed = true;
			void handle?.remove();
		};
	});

	const visible = $derived(update !== null && dismissed.current !== update.tag);
</script>

{#if visible && update}
	<div
		class="flex items-start gap-3 border-b bg-secondary-container px-4 py-2.5 text-sm text-on-secondary-container"
		role="status"
	>
		<span class="mt-0.5 shrink-0" aria-hidden="true">{@html iconSvg('download', 2, 16)}</span>

		<div class="flex-1">
			<p>Ikoro {update.tag} is out — you have {VERSION}.</p>
			<a
				href={update.url}
				target="_blank"
				rel="noopener noreferrer"
				class="inline-flex min-h-12 items-center text-sm font-medium underline underline-offset-4"
			>
				See what changed
			</a>
		</div>

		<IconButton
			ariaLabel="Dismiss"
			icon={iconSvg('x')}
			size="s"
			class="[--mtrl-icon-button-standard-color:var(--md-sys-color-on-secondary-container)]"
			onclick={() => update && (dismissed.current = update.tag)}
		/>
	</div>
{/if}
