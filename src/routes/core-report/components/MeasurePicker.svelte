<!-- A grouped dropdown for choosing among every measure: the headline measures
     first, then each census indicator's variables under its own heading. Too
     many to show as pills, so they sit in a select, styled like the pills. -->

<script>
	/**
	 * Props:
	 *   label    - eyebrow rendered before the select
	 *   groups   - array of { key, label, measures: [{ key, label, short? }] }
	 *   selected - bindable key of the chosen measure
	 *   accent   - CSS colour of the select's outline
	 */
	let {
		label = '',
		groups = [],
		selected = $bindable(''),
		accent = 'var(--brandLightBlue)'
	} = $props();
</script>

<label class="picker">
	{#if label}<span class="picker-label">{label}</span>{/if}
	<select bind:value={selected} style:border-color={accent}>
		{#each groups as group (group.key)}
			<optgroup label={group.label}>
				{#each group.measures as measure (measure.key)}
					<option value={measure.key}>{measure.short ?? measure.label}</option>
				{/each}
			</optgroup>
		{/each}
	</select>
</label>

<style>
	.picker {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.picker-label {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	select {
		font-family: Inter, sans-serif;
		font-weight: 600;
		font-size: 0.78rem;
		color: #fff;
		background: #022a3f;
		border: 1.5px solid var(--brandLightBlue);
		border-radius: 999px;
		padding: 0.5rem 0.875rem;
		max-width: min(24rem, 100%);
		cursor: pointer;
	}
</style>
