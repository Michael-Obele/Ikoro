<script lang="ts">
	import { Button, Checkbox, Switch } from 'material/svelte';
	let checked = $state(false);
	let on = $state(true);
</script>

<Switch bind:checked ariaLabel="Spike switch">Spike switch</Switch>
<Checkbox bind:checked={on} ariaLabel="Spike checkbox">Spike checkbox</Checkbox>
<Button variant="filled" onclick={() => (checked = !checked)}>Spike button</Button>
