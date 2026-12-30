<script lang="ts">
	/** A date and an optional time — never a combined datetime: Google's API drops the time part. */
	import { Datepicker, Timepicker } from 'material/svelte';

	/**
	 * CONTROLLED, not bound: a local copy is what let the picker show a stale time. The
	 * parent decides what clearing the day means for the clock.
	 */
	let {
		dueDate,
		dueTime,
		ondatechange,
		ontimechange
	}: {
		dueDate: string | null;
		dueTime: string | null;
		/** Raw input value; `''` means the user cleared it. The parent decides what that means. */
		ondatechange?: (value: string) => void;
		ontimechange?: (value: string) => void;
	} = $props();
</script>

<!-- Stacked: the inline timepicker's hour/minute blocks need full width. -->
<div class="grid grid-cols-1 gap-3">
	<div>
		<Datepicker
			variant="modal-input"
			label="Due date"
			value={dueDate ?? ''}
			onchange={(event) => ondatechange?.(event.detail.value)}
		/>
	</div>

	<!-- `inline` + `type="input"` gives an editable field in the row; `oninput` is not wired. -->
	<div>
		<Timepicker
			inline
			type="input"
			format="24h"
			label="Time"
			disabled={!dueDate}
			value={dueTime ?? ''}
			onchange={(event) => ontimechange?.(event.detail.value)}
		/>
	</div>
</div>
