<!-- "Compare all the case study cores": for each category, one dot per
     downtown on a shared scale, with the one being read picked out. Clicking a
     dot opens that downtown's profile. -->

<script>
	import { format } from '../coreMetrics.js';

	/**
	 * Props:
	 *   rows      - [{ label, get, color? }]: the categories to compare
	 *   cities    - the downtowns drawn as dots
	 *   anchorKey - the downtown whose profile this is
	 *   onpick    - called with a city key when its dot is clicked
	 */
	let { rows = [], cities = [], anchorKey = null, onpick = () => {} } = $props();

	const lines = $derived(
		rows.map((row) => {
			const dots = cities
				.map((city) => ({ city, value: row.get(city.now.downtown) }))
				.filter((d) => d.value != null);
			const max = Math.max(1, ...dots.map((d) => d.value)) * 1.06;
			return {
				label: row.label,
				color: row.color ?? 'var(--brandLightBlue)',
				anchor: dots.find((d) => d.city.key === anchorKey) ?? null,
				dots: dots.map((d) => ({ ...d, at: (d.value / max) * 100 }))
			};
		})
	);
</script>

<div class="all">
	{#each lines as line (line.label)}
		<div class="line">
			<div class="name">{line.label}</div>
			<div class="track">
				{#each line.dots.filter((d) => d.city.key !== anchorKey) as dot (dot.city.key)}
					<button
						type="button"
						class="dot"
						style:left="{dot.at}%"
						title="{dot.city.name}: {format(dot.value, 'pct')}"
						aria-label="{dot.city.name}: {format(dot.value, 'pct')}"
						onclick={() => onpick(dot.city.key)}
					></button>
				{/each}
				{#if line.anchor}
					<span class="dot is-anchor" style:left="{line.dots.find((d) => d.city.key === anchorKey).at}%" style:background={line.color}></span>
				{/if}
			</div>
			<div class="value">{line.anchor ? format(line.anchor.value, 'pct') : '—'}</div>
		</div>
	{/each}
</div>

<style>
	.all {
		margin-top: 0.75rem;
		padding-top: 0.75rem;
		border-top: 1px dashed var(--core-line);
	}

	.line {
		display: grid;
		grid-template-columns: minmax(7rem, 12rem) 1fr 3.2rem;
		gap: 0.75rem;
		align-items: center;
		padding: 0.15rem 0;
	}

	.name {
		font-size: 0.72rem;
		font-weight: 600;
		color: var(--core-text-soft);
		line-height: 1.2;
	}

	.track {
		position: relative;
		height: 1.1rem;
	}

	.track::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 50%;
		height: 1px;
		background: var(--core-line);
	}

	.dot {
		position: absolute;
		top: 50%;
		width: 0.55rem;
		height: 0.55rem;
		margin: -0.275rem 0 0 -0.275rem;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: #6f93a4;
		opacity: 0.75;
		cursor: pointer;
	}

	.dot:hover,
	.dot:focus-visible {
		opacity: 1;
		background: #fff;
		outline: none;
	}

	.dot.is-anchor {
		width: 0.9rem;
		height: 0.9rem;
		margin: -0.45rem 0 0 -0.45rem;
		opacity: 1;
		border: 2px solid #fff;
		cursor: default;
		z-index: 1;
	}

	.value {
		font-size: 0.72rem;
		font-variant-numeric: tabular-nums;
		text-align: right;
		color: var(--core-text-body);
	}
</style>
