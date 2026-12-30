<script lang="ts">
	/**
	 * Navigation contents for both shells: desktop sidebar and phone drawer. Each row
	 * highlights itself from `page.url.pathname`.
	 */
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import ListIcon from 'lucide-svelte/icons/list';
	import CalendarClock from 'lucide-svelte/icons/calendar-clock';
	import CalendarDays from 'lucide-svelte/icons/calendar-days';
	import CheckCheck from 'lucide-svelte/icons/check-check';
	import Search from 'lucide-svelte/icons/search';
	import SettingsIcon from 'lucide-svelte/icons/settings';
	import { Button, IconButton, Menu, MenuItem } from 'material/svelte';
	import { iconSvg } from '#lib/icon-markup';
	import ThemeToggle from '$lib/components/theme/ThemeToggle.svelte';
	import ListDialog from './ListDialog.svelte';
	import { liveListById, liveLists } from '$lib/stores/view';

	// `variant` says which shell is asking: the drawer keeps only the lists, Settings and the theme.
	let { variant = 'sidebar' }: { variant?: 'sidebar' | 'drawer' } = $props();

	let dialog = $state<'create' | 'rename' | 'delete'>('create');
	let dialogListId = $state<string | null>(null);
	let menuOpeners = $state<Record<string, { readonly element: HTMLElement | null }>>({});
	// Visibility is tracked apart from `dialog`: 'create' is a mode, not "closed".
	let dialogOpen = $state(false);

	const lists = $derived(liveLists());
	const path = $derived(page.url.pathname);

	// Pulled out of VIEWS so the drawer can render them below the lists.
	const CALENDAR = { href: '/calendar', label: 'Calendar', icon: CalendarDays } as const;
	const SEARCH = { href: '/search', label: 'Search', icon: Search } as const;

	const VIEWS = [
		{ href: '/today', label: 'Today', icon: CalendarClock },
		SEARCH,
		{ href: '/upcoming', label: 'Upcoming', icon: CalendarDays },
		CALENDAR,
		{ href: '/done', label: 'Done', icon: CheckCheck }
	] as const;

	const SETTINGS = { href: '/settings', label: 'Settings', icon: SettingsIcon } as const;

	type NavItem = (typeof VIEWS)[number] | typeof SETTINGS;

	function isActive(href: string): boolean {
		return path === href || path.startsWith(`${href}/`);
	}

	function openDialog(mode: 'create' | 'rename' | 'delete', id: string | null) {
		dialog = mode;
		dialogListId = id;
		dialogOpen = true;
	}

	function onDialogDone(result: { created?: string; renamed?: string; deleted?: string }) {
		// Deleting the list you are standing in must move you somewhere real.
		if (result.deleted && path.startsWith(`/lists/${result.deleted}`)) {
			void goto('/today');
		}
		if (result.created) void goto(`/lists/${result.created}`);
	}

	function onMenuSelect(event: CustomEvent<{ value: string }>, id: string) {
		if (event.detail.value === 'rename') openDialog('rename', id);
		if (event.detail.value === 'delete') openDialog('delete', id);
	}
</script>

{#snippet navRow(item: NavItem)}
	<li>
		<!-- Same indicator language as the phone's bottom bar: secondary-container pill. -->
		<a
			href={item.href}
			aria-current={isActive(item.href) ? 'page' : undefined}
			class="flex min-h-12 items-center gap-3 rounded-full px-3 text-sm transition-colors
			       hover:bg-accent/60 data-[active=true]:bg-secondary-container data-[active=true]:font-medium data-[active=true]:text-on-secondary-container"
			data-active={isActive(item.href)}
		>
			<span class="inline-flex size-5 shrink-0 items-center justify-center opacity-70">
				<item.icon class="size-5" />
			</span>
			{item.label}
		</a>
	</li>
{/snippet}

{#snippet listsSection()}
	<div class="flex items-center justify-between px-2 {variant === 'sidebar' ? 'mt-5' : ''}">
		<span class="text-xs font-medium tracking-wide text-muted-foreground uppercase">Lists</span>
		<Button
			variant="text"
			size="m"
			icon={iconSvg('plus')}
			ariaLabel="New list"
			onclick={() => openDialog('create', null)}
		/>
	</div>

	<ul class="mt-1 grid gap-0.5">
		{#each lists as list (list.id)}
			<li class="group flex items-center">
				<a
					href="/lists/{list.id}"
					aria-current={path === `/lists/${list.id}` ? 'page' : undefined}
					class="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-full px-3 text-sm transition-colors
					       hover:bg-accent/60 data-[active=true]:bg-secondary-container data-[active=true]:font-medium data-[active=true]:text-on-secondary-container"
					data-active={path === `/lists/${list.id}`}
				>
					<span class="inline-flex size-5 shrink-0 items-center justify-center opacity-70">
						<ListIcon class="size-5" />
					</span>
					<span class="truncate">{list.name}</span>
				</a>

				<IconButton
					bind:this={menuOpeners[list.id]}
					size="m"
					width="narrow"
					icon={iconSvg('ellipsis')}
					ariaLabel="Actions for {list.name}"
					class="transition-opacity focus-visible:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"
				/>
				<Menu
					anchor={menuOpeners[list.id]?.element ?? undefined}
					position="bottom-end"
					onselect={(e) => onMenuSelect(e, list.id)}
				>
					<MenuItem value="rename" icon={iconSvg('pencil')}>Rename</MenuItem>
					<MenuItem value="delete" icon={iconSvg('trash-2')}>Delete</MenuItem>
				</Menu>
			</li>
		{/each}

		{#if lists.length === 0}
			<li class="px-3 py-1.5 text-sm text-muted-foreground">No lists yet</li>
		{/if}
	</ul>
{/snippet}

<nav
	class="flex h-full flex-col gap-1 p-3 {variant === 'drawer'
		? 'pb-[calc(0.75rem_+_max(env(safe-area-inset-bottom),3rem))]'
		: ''}"
	aria-label="Main"
>
	<!-- Sidebar carries the brand and the views; the drawer drops both — they already sit in the bottom bar. -->
	{#if variant === 'sidebar'}
		<a href="/today" class="mb-3 flex items-center gap-2 px-2 text-sm font-semibold tracking-tight">
			<CalendarClock class="size-4 text-primary" />
			Ikoro
		</a>

		<ul class="grid grid-cols-1 gap-0.5">
			{#each VIEWS as view (view.href)}
				{@render navRow(view)}
			{/each}
			{@render navRow(SETTINGS)}
		</ul>
	{/if}

	{@render listsSection()}

	<!-- Settings, Search and Calendar have no bottom-bar slot, so the drawer carries them. -->
	{#if variant === 'drawer'}
		<ul class="mt-5 grid gap-0.5">
			{@render navRow(SEARCH)}
			{@render navRow(CALENDAR)}
			{@render navRow(SETTINGS)}
		</ul>
	{/if}

	<!-- `mt-auto` pins it to the bottom, where a global setting is expected to be. -->
	<div class="mt-auto pt-4">
		<ThemeToggle />
	</div>
</nav>

<ListDialog
	bind:open={dialogOpen}
	bind:mode={dialog}
	bind:listId={dialogListId}
	listName={dialogListId ? (liveListById(dialogListId)?.name ?? '') : ''}
	ondone={onDialogDone}
/>
