<!-- "Compare all the case study cores": for each category, one dot per
     downtown on a shared scale, with the one being read picked out. Clicking a
     dot opens that downtown's profile. Hovering or focusing a dot shows a
     tooltip with the downtown, its figure and how it compares with the one
     being read. -->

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

	// The dot being hovered or focused: which row it is in, and which downtown.
	let hovered = $state(null);
	const anchorName = $derived(cities.find((city) => city.key === anchorKey)?.name ?? null);

	/** The gap to the downtown being read, in percentage points: "3.2 points more". */
	function versus(dot, anchor) {
		if (!anchor || !anchorName) return null;
		const diff = dot.value - anchor.value;
		if (Math.abs(diff) < 0.05) return `Same as ${anchorName}`;
		return `${Math.abs(diff).toFixed(1)} points ${diff > 0 ? 'above' : 'below'} ${anchorName}`;
	}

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
						class:is-hovered={hovered?.row === line.label && hovered?.key === dot.city.key}
						style:left="{dot.at}%"
						aria-label="{dot.city.name}: {format(dot.value, 'pct')}"
						onclick={() => onpick(dot.city.key)}
						onmouseenter={() => (hovered = { row: line.label, key: dot.city.key })}
						onmouseleave={() => (hovered = null)}
						onfocus={() => (hovered = { row: line.label, key: dot.city.key })}
						onblur={() => (hovered = null)}
					></button>
				{/each}
				{#if line.anchor}
					<span class="dot is-anchor" style:left="{line.dots.find((d) => d.city.key === anchorKey).at}%" style:background={line.color}></span>
				{/if}
				{#if hovered?.row === line.label}
					{@const dot = line.dots.find((d) => d.city.key === hovered.key)}
					{#if dot}
						{@const gap = versus(dot, line.anchor)}
						<div
							class="tooltip"
							class:is-left={dot.at < 15}
							class:is-right={dot.at > 85}
							style:left="{dot.at}%"
							role="tooltip"
						>
							<div class="tooltip-name">{dot.city.name}, {dot.city.province}</div>
							<div class="tooltip-value">{line.label} · {format(dot.value, 'pct')}</div>
							{#if gap}<div class="tooltip-compare">{gap}</div>{/if}
						</div>
					{/if}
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
	.dot:focus-visible,
	.dot.is-hovered {
		opacity: 1;
		background: #fff;
		outline: none;
	}

	/* The same white card the charts use. It sits above the dot, and is shifted
	   sideways near either end of the track so it stays on the page. */
	.tooltip {
		position: absolute;
		bottom: calc(100% + 0.2rem);
		transform: translateX(-50%);
		background: #fff;
		color: var(--brandDarkBlue);
		padding: 0.5rem 0.75rem;
		border-radius: 0.5rem;
		box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
		pointer-events: none;
		z-index: 40;
		white-space: nowrap;
	}

	.tooltip.is-left {
		transform: translateX(-1rem);
	}

	.tooltip.is-right {
		transform: translateX(calc(-100% + 1rem));
	}

	.tooltip-name {
		font-weight: 700;
		font-size: 0.8rem;
	}

	.tooltip-value {
		font-size: 0.75rem;
		color: var(--brandBlue);
		font-weight: 600;
	}

	.tooltip-compare {
		font-size: 0.7rem;
		color: #5f8296;
		font-weight: 600;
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
