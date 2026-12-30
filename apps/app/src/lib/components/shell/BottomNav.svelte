<script lang="ts">
	/**
	 * The phone's primary navigation. The fourth slot is an ACTION that opens the lists
	 * drawer, not a route — a bottom bar beats a hamburger for 3-5 destinations.
	 */
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { NavigationBar, NavigationBarItem } from 'material/svelte';
	import { iconSvg } from '#lib/icon-markup';

	let { onopenlists }: { onopenlists: () => void } = $props();

	const path = $derived(page.url.pathname);

	function isActive(href: string): boolean {
		return path === href || path.startsWith(`${href}/`);
	}

	const TABS = [
		{ href: '/today', label: 'Today', icon: 'calendar-clock' },
		{ href: '/upcoming', label: 'Upcoming', icon: 'calendar-days' },
		{ href: '/done', label: 'Done', icon: 'check-check' }
	] as const;

	const active = $derived(TABS.find((tab) => isActive(tab.href))?.href ?? null);
	let value = $derived(active);

	function onselect(event: CustomEvent<{ value: string }>) {
		const id = event.detail.value;

		if (id === 'lists') {
			onopenlists();
			// The bar writes its own value back after this handler, so restore on the next tick.
			queueMicrotask(() => (value = active));
			return;
		}

		if (id !== active && TABS.some((tab) => tab.href === id)) {
			void goto(id);
		}
	}
</script>

<!--
	`md:hidden` lives here, not at the call site; the padding is a safe-area inset that
	resolves to zero until the shell opts into `viewport-fit=cover`.
-->
<div class="shrink-0 pb-[env(safe-area-inset-bottom)] md:hidden">
	<!-- NavigationBar sets aria-current="page" and the label on the active item itself.
	     Keyed by route: the element keeps internal selection across drawer-link
	     navigations, so remounting is what moves the pill (verified on device). -->
	{#key path}
	<NavigationBar bind:value ariaLabel="Main" onchange={onselect}>
		{#each TABS as tab (tab.href)}
			<!-- Lucide has no filled variant; a heavier stroke is the M3 active-state fallback. -->
			<NavigationBarItem
				value={tab.href}
				label={tab.label}
				icon={iconSvg(tab.icon)}
				selectedIcon={iconSvg(tab.icon, 2.25)}
			></NavigationBarItem>
		{/each}
		<NavigationBarItem
			value="lists"
			label="Lists"
			icon={iconSvg('list')}
			selectedIcon={iconSvg('list', 2.25)}
		></NavigationBarItem>
	</NavigationBar>
	{/key}
</div>
