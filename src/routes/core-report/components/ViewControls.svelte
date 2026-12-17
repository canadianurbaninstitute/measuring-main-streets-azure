<!-- The "Show" and "Group by" toggles for one module, with a legend for how its
     dots are coloured. Each module that colours or filters downtowns carries its
     own, so a choice made in one chart does not move another. Either toggle can
     be left out, leaving just the legend. -->

<script>
	import { GROUPINGS, SCOPES, STAR_POINTS } from '../coreMetrics.js';
	import ChipGroup from './ChipGroup.svelte';

	/**
	 * Props:
	 *   scopeKey     - bindable SCOPES key (all downtowns or case study cities)
	 *   groupingKey  - bindable GROUPINGS key (size or growth)
	 *   cities       - the downtowns drawn, counted in the legend
	 *   featured     - Set of case study city keys, counted next to the star
	 *   withScope    - show the "Show" toggle
	 *   withGrouping - show the "Group by" toggle
	 */
	let {
		scopeKey = $bindable('all'),
		groupingKey = $bindable('size'),
		cities = [],
		featured = new Set(),
		withScope = true,
		withGrouping = true
	} = $props();

	const scopeOptions = SCOPES.map((s) => ({ key: s.key, label: s.label }));
	const groupingOptions = GROUPINGS.map((g) => ({ key: g.key, label: g.label }));

	const grouping = $derived(GROUPINGS.find((g) => g.key === groupingKey) ?? GROUPINGS[0]);
	const legend = $derived(
		grouping.groups.map((group) => ({
			...group,
			count: cities.filter((city) => grouping.of[city.key] === group.key).length
		}))
	);
</script>

{#if withScope || withGrouping}
	<div class="toggles">
		{#if withScope}
			<ChipGroup label="Show" options={scopeOptions} bind:selected={scopeKey} />
		{/if}
		{#if withGrouping}
			<ChipGroup
				label="Group by"
				options={groupingOptions}
				bind:selected={groupingKey}
				accent="var(--brandOrange)"
			/>
		{/if}
	</div>
{/if}

<div class="legend">
	<span class="legend-title">{grouping.title}</span>
	{#each legend as group (group.key)}
		<span class="legend-item">
			<span class="legend-swatch" style:background={group.color}></span>{group.label}
			{#if group.range}<span class="legend-range">{group.range}</span>{/if}
			<span class="legend-range">· {group.count}</span>
		</span>
	{/each}
	<span class="legend-item">
		<svg class="legend-star" viewBox="0 0 24 24" aria-hidden="true">
			<polygon
				points={STAR_POINTS}
				fill="#7d97a5"
				stroke="rgba(255, 255, 255, 0.8)"
				stroke-width="1.6"
				stroke-linejoin="round"
			/>
		</svg>Case study city
		<span class="legend-range">· {cities.filter((c) => featured.has(c.key)).length}</span>
	</span>
</div>

<style>
	.toggles {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 2rem;
		margin-bottom: 0.875rem;
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1.125rem;
		margin-bottom: 1.375rem;
	}

	.legend-title {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	.legend-item {
		display: flex;
		align-items: center;
		gap: 0.4375rem;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--core-text-soft);
	}

	.legend-range {
		font-weight: 500;
		color: var(--core-text-muted);
	}

	.legend-star {
		width: 20px;
		height: 20px;
		flex: none;
	}

	.legend-swatch {
		width: 13px;
		height: 13px;
		border-radius: 50%;
	}
</style>
