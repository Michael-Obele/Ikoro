<script lang="ts">
	import { Snackbar } from 'material/svelte';
	import { snackbar } from '#lib/snackbar.svelte';
</script>

{#key snackbar.id}
	<Snackbar
		bind:open={snackbar.open}
		message={snackbar.message}
		queueBehavior="replace"
		duration="long"
		position="center"
		onclose={() => (snackbar.message = '')}
	/>
{/key}

<style>
	/* material 3.23.22 auto-exposes ::part(snackbar); lift it clear of the bottom nav. */
	:global(m-snackbar::part(snackbar)) {
		bottom: calc(env(safe-area-inset-bottom) + 80px);
	}
</style>
