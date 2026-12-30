<script lang="ts">
	/** System / Light / Dark as single-select chips: the third state has no on/off. */
	import { Chips, Chip } from 'material/svelte';
	import {
		THEME_CHOICES,
		resolvedTheme,
		setTheme,
		themeChoice,
		type ThemeChoice
	} from '#lib/theme/theme.svelte';

	let value = $derived(themeChoice.current);

	const LABELS: Record<ThemeChoice, string> = {
		system: 'System',
		light: 'Light',
		dark: 'Dark'
	};

	const DESCRIPTIONS: Record<ThemeChoice, string> = {
		system: 'Follow the device setting',
		light: 'Always use the light theme',
		dark: 'Always use the dark theme'
	};

	function select(next: string): void {
		// Chips emits null when nothing is selected; do not fall back to System.
		if (!next) return;
		if (!THEME_CHOICES.includes(next as ThemeChoice)) return;
		setTheme(next as ThemeChoice);
	}
</script>

<div class="flex flex-col gap-2">
	<Chips
		class="tall-chips"
		selection="single"
		selectionRequired
		ariaLabel="Colour theme"
		bind:value
		onchange={(event) => select(typeof event.detail.value === 'string' ? event.detail.value : '')}
	>
		{#each THEME_CHOICES as choice (choice)}
			<Chip value={choice} variant="filter" title={DESCRIPTIONS[choice]}>{LABELS[choice]}</Chip>
		{/each}
	</Chips>

	<!-- Announce the RESOLVED theme: "System" alone says nothing about what is on screen now. -->
	<p class="text-sm text-on-surface-variant" aria-live="polite">
		Showing the {resolvedTheme()} theme
	</p>
</div>

<style>
	/* material 3.23.22 fixes .mtrl-chip at 32px; ::part(chip) is auto-exposed by define.js. */
	:global(m-chips.tall-chips::part(chip)) {
		height: 48px;
	}
</style>
