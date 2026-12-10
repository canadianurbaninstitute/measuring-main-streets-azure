<!-- One distribution, two stacked bars: the downtown core (bold) over its region
     (muted), split into the same categories, with each category's two figures
     in the legend. "Compare all cores" opens a dot strip per category. -->

<script>
	import { format } from '../coreMetrics.js';
	import AllCores from './AllCores.svelte';

	/**
	 * Props:
	 *   block      - { title, segments: [{ label, get, color }] }
	 *   core       - the downtown's census profile
	 *   region     - its region's census profile
	 *   coreName   - label for the core bar
	 *   regionName - label for the region bar
	 *   cities     - the downtowns the expander compares
	 *   anchorKey  - the downtown this profile is of
	 *   onpick     - called with a city key when one is picked in the expander
	 */
	let { block, core, region, coreName, regionName, cities = [], anchorKey = null, onpick = () => {} } = $props();

	let open = $state(false);

	const bars = $derived(
		[
			{ name: coreName, profile: core, strong: true },
			{ name: regionName, profile: region, strong: false }
		].map((bar) => {
			const parts = block.segments.map((s) => ({ ...s, value: s.get(bar.profile) }));
			const total = parts.reduce((a, p) => a + (p.value ?? 0), 0) || 1;
			return { ...bar, parts: parts.map((p) => ({ ...p, width: ((p.value ?? 0) / total) * 100 })) };
		})
	);

	const legend = $derived(
		block.segments.map((s) => ({
			label: s.label,
			color: s.color,
			core: s.get(core),
			region: s.get(region)
		}))
	);
</script>

<div class="block">
	<h4>{block.title}</h4>

	{#each bars as bar (bar.name)}
		<div class="bar-name" class:is-region={!bar.strong}>{bar.name}</div>
		<div class="bar" class:is-region={!bar.strong}>
			{#each bar.parts as part (part.label)}
				<span
					class="seg"
					style:width="{part.width}%"
					style:background={part.color}
					title="{part.label}: {format(part.value, 'pct')}"
				></span>
			{/each}
		</div>
	{/each}

	<table class="legend">
		<thead>
			<tr>
				<th></th>
				<th>Core</th>
				<th>Region</th>
			</tr>
		</thead>
		<tbody>
			{#each legend as item (item.label)}
				<tr>
					<td><span class="swatch" style:background={item.color}></span>{item.label}</td>
					<td class="num">{format(item.core, 'pct')}</td>
					<td class="num muted">{format(item.region, 'pct')}</td>
				</tr>
			{/each}
		</tbody>
	</table>

	{#if cities.length > 1}
		<button type="button" class="expand" onclick={() => (open = !open)} aria-expanded={open}>
			{open ? '▾ Hide the other cores' : `▸ Compare all ${cities.length} case study cores`}
		</button>
		{#if open}
			<AllCores
				rows={block.segments.map((s) => ({ label: s.label, get: s.get, color: s.color }))}
				{cities}
				{anchorKey}
				{onpick}
			/>
		{/if}
	{/if}
</div>

<style>
	.block {
		margin: 0 0 1rem;
		padding: 1.125rem 1.25rem 1rem;
		border: 1px solid var(--core-line);
		border-radius: 0.875rem;
		background: rgba(2, 42, 63, 0.55);
	}

	h4 {
		margin: 0 0 0.75rem;
		font-family: Inter, sans-serif;
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	.bar-name {
		margin: 0.5rem 0 0.25rem;
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--brandLightBlue);
	}

	.bar-name.is-region {
		color: var(--core-text-muted);
		font-weight: 600;
	}

	.bar {
		display: flex;
		height: 1.5rem;
		border-radius: 0.4rem;
		overflow: hidden;
		background: rgba(255, 255, 255, 0.06);
	}

	.bar.is-region {
		height: 1.1rem;
		opacity: 0.8;
	}

	.seg {
		display: block;
		height: 100%;
		min-width: 0;
	}

	.seg + .seg {
		box-shadow: inset 1px 0 0 rgba(2, 42, 63, 0.6);
	}

	.legend {
		width: 100%;
		margin: 0.875rem 0 0.25rem;
		border-collapse: collapse;
		font-size: 0.74rem;
		color: var(--core-text-soft);
	}

	.legend th {
		padding: 0 0 0.25rem;
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--core-text-muted);
		text-align: right;
		width: 4.5rem;
	}

	.legend td {
		padding: 0.15rem 0;
	}

	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
		color: #fff;
		font-weight: 600;
	}

	.muted {
		color: var(--core-text-muted);
		font-weight: 500;
	}

	.swatch {
		display: inline-block;
		width: 0.6rem;
		height: 0.6rem;
		margin-right: 0.5rem;
		border-radius: 2px;
	}

	.expand {
		margin-top: 0.5rem;
		padding: 0;
		border: none;
		background: none;
		font-family: Inter, sans-serif;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--brandLightBlue);
		cursor: pointer;
	}

	.expand:hover {
		color: #fff;
	}
</style>
