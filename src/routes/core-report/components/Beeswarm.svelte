<!-- Plots every downtown core (filled) and every region (hollow) independently
     along one value axis, so clusters and outliers read at a glance. The plot
     grows taller when a crowded swarm needs the room. Used by every swarm
     module of the Core Report explorer. -->

<script>
	import { GROUPINGS, STAR_POINTS, format, packSwarm } from '../coreMetrics.js';

	/**
	 * Props:
	 *   cities        - rows carrying `downtown` and `cma`, which `value` reads
	 *   value         - (profile) => number, reads the measure being plotted
	 *   valueFormat   - format key passed to format()
	 *   unit          - suffix appended in the tooltip
	 *   scale         - 'lin' | 'sqrt' | 'log'
	 *   zeroFloor     - anchor the axis at zero (used for percentage shares)
	 *   domain        - fixed [min, max] for the axis, so animated frames share one axis
	 *   compare       - optional (profile) => number for a comparison year; hovering or
	 *                   following a city then traces each dot back to where it was
	 *   compareLabel  - names the comparison (e.g. "2001")
	 *   stamp         - large label behind the swarm (e.g. the census year on show)
	 *   duration      - milliseconds for dots to glide to new positions
	 *   kinds         - { core, region }: which kinds of dot to draw
	 *   grouping      - how dots are coloured; each group gets an average bar under the swarm
	 *   featured      - optional Set of case study city keys, drawn as stars
	 *   averageCities - the downtowns the averages are taken over, when that is more than
	 *                   the ones drawn; the averages are then labelled as covering all of them
	 *   selectedCity  - bindable city key; clicking a dot isolates that city (a
	 *                   shared region selects the first downtown listed in it)
	 */
	let {
		cities = [],
		value,
		valueFormat = 'pct',
		unit = '',
		scale = 'lin',
		zeroFloor = false,
		domain = null,
		compare = null,
		compareLabel = '',
		stamp = '',
		duration = 600,
		kinds = { core: true, region: true },
		grouping = GROUPINGS[0],
		featured = null,
		averageCities = null,
		selectedCity = $bindable(null)
	} = $props();

	let width = $state(1080);
	let hovered = $state(null);

	const swarm = $derived(
		width > 0
			? packSwarm({
					cities,
					value,
					width,
					scale,
					zeroFloor,
					domain,
					compare,
					kinds,
					grouping,
					featured,
					averageCities
				})
			: null
	);
	// Room above the axis and its labels (38px) for the swarm's full reach.
	const height = $derived(Math.max(width < 640 ? 300 : 340, 2 * (swarm?.extent ?? 0) + 72));
	const centre = $derived((height - 38) / 2);
	const hoveredDot = $derived(swarm?.dots.find((d) => d.key === hovered) ?? null);

	// Dots traced back to the comparison year: the hovered one plus both dots of
	// a followed city. Showing every trail at once would bury the swarm.
	const trails = $derived(
		compare && swarm
			? swarm.dots.filter(
					(d) => d.compareX != null && (d.key === hovered || d.cityKeys.includes(selectedCity))
				)
			: []
	);

	function toggleCity(cityKeys) {
		selectedCity = cityKeys.includes(selectedCity) ? null : cityKeys[0];
	}
</script>

<div class="swarm-wrap" bind:clientWidth={width} style:--move="{duration}ms">
	<div class="swarm" style:height="{height}px">
		{#if stamp}
			<div class="stamp" aria-live="polite">{stamp}</div>
		{/if}

		{#if swarm}
			<div class="axis"></div>

			{#if swarm.compareAverageX != null}
				<div class="average is-compare" style:left="{swarm.compareAverageX}px"></div>
			{/if}

			{#if swarm.averageX != null}
				<div class="average" style:left="{swarm.averageX}px"></div>
				<div class="average-label" style:left="{swarm.averageX}px">
					core average · {format(swarm.average, valueFormat)}
					{#if averageCities}<span class="average-compare">(all {averageCities.length})</span>{/if}
					{#if swarm.compareAverage != null}
						<span class="average-compare">
							({compareLabel}: {format(swarm.compareAverage, valueFormat)})
						</span>
					{/if}
				</div>
			{/if}

			<!-- Each group's core average, dotted in the group's colour and drawn
			     beneath the dots. The strip below the swarm names them. -->
			{#each swarm.groupAverages as group (group.key)}
				<div
					class="group-line"
					style:left="{group.x}px"
					style:border-color={group.color}
					title="{group.label}: {format(group.average, valueFormat)}{unit}"
				></div>
			{/each}

			{#each swarm.ticks as tick (tick.x)}
				<div class="tick" style:left="{tick.x}px">{format(tick.value, valueFormat)}</div>
			{/each}

			{#each trails as trail (trail.key)}
				<div
					class="trail"
					style:left="{Math.min(trail.compareX, trail.x)}px"
					style:top="{centre + trail.y}px"
					style:width="{Math.abs(trail.x - trail.compareX)}px"
					style:border-color={trail.color}
				></div>
				<div
					class="ghost"
					style:left="{trail.compareX}px"
					style:top="{centre + trail.y}px"
					style:border-color={trail.color}
				></div>
			{/each}

			{#each swarm.dots as dot (dot.key)}
				{@const active = dot.key === hovered}
				{@const core = dot.kind === 'core'}
				{@const size =
					(active ? dot.radius * 2 + 6 : dot.radius * 2 + (core ? 2 : -2)) + (dot.featured ? 8 : 0)}
				<button
					type="button"
					class="dot"
					class:is-core={core}
					class:is-star={dot.featured}
					aria-label="{dot.name} {core ? 'core' : 'region'}: {format(dot.value, valueFormat)}{unit}"
					style:left="{dot.x}px"
					style:top="{centre + dot.y}px"
					style:width="{size}px"
					style:height="{size}px"
					style:background={dot.featured ? 'transparent' : core ? dot.color : 'var(--core-surface)'}
					style:border-color={core ? 'rgba(255, 255, 255, 0.55)' : dot.color}
					style:opacity={selectedCity && !dot.cityKeys.includes(selectedCity) ? 0.16 : 1}
					onclick={() => toggleCity(dot.cityKeys)}
					onmouseenter={() => (hovered = dot.key)}
					onmouseleave={() => (hovered = null)}
					onfocus={() => (hovered = dot.key)}
					onblur={() => (hovered = null)}
				>
					{#if dot.featured}
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<polygon
								points={STAR_POINTS}
								fill={core ? dot.color : 'var(--core-surface)'}
								stroke={core ? 'rgba(255, 255, 255, 0.8)' : dot.color}
								stroke-width="1.6"
								stroke-linejoin="round"
							/>
						</svg>
					{/if}
				</button>
			{/each}

			{#if hoveredDot}
				<div
					class="tooltip"
					style:left="{hoveredDot.x}px"
					style:top="{centre + hoveredDot.y - 20}px"
				>
					<div class="tooltip-name">{hoveredDot.name}</div>
					{#if hoveredDot.featured}
						<div class="tooltip-case">Case study city</div>
					{/if}
					{#if hoveredDot.groupLabel}
						<div class="tooltip-compare">{hoveredDot.groupLabel}</div>
					{/if}
					<div class="tooltip-value">
						{hoveredDot.kind === 'core' ? 'Core' : 'Region'} · {format(
							hoveredDot.value,
							valueFormat
						)}{unit}
					</div>
					{#if hoveredDot.cityKeys.length > 1}
						<div class="tooltip-compare">Region of {hoveredDot.cityKeys.length} downtowns</div>
					{/if}
					{#if compare && hoveredDot.compareValue != null}
						<div class="tooltip-compare">
							{compareLabel} · {format(hoveredDot.compareValue, valueFormat)}{unit}
						</div>
					{/if}
				</div>
			{/if}
		{/if}
	</div>

	{#if swarm?.groupAverages.length}
		<div class="group-averages" role="list" aria-label="Core average by group">
			<div class="group-averages-title">
				Core average by group{averageCities ? ` · all ${averageCities.length} downtowns` : ''}
			</div>
			{#each swarm.groupAverages as group (group.key)}
				{@const flip = group.x > width * 0.62}
				<div class="group-row" role="listitem">
					<div class="group-track"></div>
					<div
						class="group-bar"
						style:left="{group.x}px"
						style:background={group.color}
						title="{group.label}: {format(
							group.average,
							valueFormat
						)}{unit} across {group.count} {group.count === 1 ? 'core' : 'cores'}"
					></div>
					<div
						class="group-label"
						class:is-flipped={flip}
						style:left="{group.x}px"
						style:color={group.color}
					>
						{group.label}
						<span class="group-value">{format(group.average, valueFormat)}{unit}</span>
						<span class="group-count">n={group.count}</span>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.swarm-wrap {
		width: 100%;
	}

	.group-averages {
		position: relative;
		margin-top: 0.5rem;
		padding-top: 1.5rem;
		border-top: 1px solid var(--core-line);
	}

	.group-averages-title {
		position: absolute;
		top: 0.5rem;
		left: 0;
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	.group-row {
		position: relative;
		height: 28px;
	}

	.group-track {
		position: absolute;
		left: 0;
		right: 0;
		top: 50%;
		height: 1px;
		background: var(--core-grid);
	}

	.group-bar {
		position: absolute;
		top: 4px;
		width: 6px;
		height: 20px;
		border-radius: 3px;
		transform: translateX(-50%);
		box-shadow: 0 0 0 2px var(--core-surface);
		transition: left var(--move, 0.6s) cubic-bezier(0.4, 1.2, 0.4, 1);
	}

	.group-label {
		position: absolute;
		top: 50%;
		transform: translate(12px, -50%);
		font-size: 0.72rem;
		font-weight: 700;
		white-space: nowrap;
		transition: left var(--move, 0.6s) cubic-bezier(0.4, 1.2, 0.4, 1);
	}

	.group-label.is-flipped {
		transform: translate(calc(-100% - 12px), -50%);
	}

	.group-value {
		color: #fff;
		margin-left: 0.25rem;
	}

	.group-count {
		color: var(--core-text-muted);
		font-weight: 600;
		margin-left: 0.25rem;
	}

	.swarm {
		position: relative;
		width: 100%;
		transition: height var(--move, 0.6s) ease;
	}

	.stamp {
		position: absolute;
		top: 0;
		left: 0;
		font-family: Gelasio, serif;
		font-weight: 600;
		font-size: clamp(2.5rem, 7vw, 4.5rem);
		line-height: 1;
		color: rgba(255, 255, 255, 0.09);
		pointer-events: none;
		user-select: none;
	}

	.axis {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 38px;
		height: 1px;
		background: var(--core-line);
	}

	.average {
		position: absolute;
		top: 8px;
		bottom: 38px;
		width: 0;
		border-left: 2px dashed var(--brandYellow);
		transition: left var(--move, 0.8s) cubic-bezier(0.4, 1.2, 0.4, 1);
	}

	.group-line {
		position: absolute;
		top: 8px;
		bottom: 38px;
		width: 0;
		border-left: 2px dotted;
		opacity: 0.9;
		pointer-events: none;
		transition: left var(--move, 0.6s) cubic-bezier(0.4, 1.2, 0.4, 1);
	}

	.average.is-compare {
		border-left: 2px dotted rgba(241, 197, 0, 0.35);
	}

	.average-label {
		position: absolute;
		bottom: 12px;
		transform: translateX(-50%);
		font-size: 0.7rem;
		font-weight: 700;
		color: var(--brandYellow);
		white-space: nowrap;
		transition: left var(--move, 0.8s) cubic-bezier(0.4, 1.2, 0.4, 1);
	}

	.average-compare {
		font-weight: 600;
		opacity: 0.6;
	}

	.tick {
		position: absolute;
		bottom: 38px;
		transform: translateX(-50%);
		font-size: 0.7rem;
		color: var(--core-text-faint);
	}

	.trail {
		position: absolute;
		height: 0;
		border-top: 2px dotted;
		opacity: 0.7;
		pointer-events: none;
		z-index: 5;
	}

	.ghost {
		position: absolute;
		width: 10px;
		height: 10px;
		border: 2px dashed;
		border-radius: 50%;
		transform: translate(-50%, -50%);
		opacity: 0.8;
		pointer-events: none;
		z-index: 5;
	}

	.dot {
		position: absolute;
		padding: 0;
		border-radius: 50%;
		border-style: solid;
		border-width: 2px;
		transform: translate(-50%, -50%);
		cursor: pointer;
		transition:
			width 0.2s,
			height 0.2s,
			left var(--move, 0.6s) cubic-bezier(0.4, 1.2, 0.4, 1),
			top var(--move, 0.6s) cubic-bezier(0.4, 1.2, 0.4, 1),
			opacity 0.3s;
	}

	.dot.is-core {
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
	}

	.dot:hover,
	.dot:focus-visible {
		border-color: #fff;
		outline: none;
		z-index: 30;
	}

	.tooltip {
		position: absolute;
		transform: translate(-50%, -100%);
		background: #fff;
		color: var(--brandDarkBlue);
		padding: 0.5rem 0.75rem;
		border-radius: 0.5rem;
		box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
		pointer-events: none;
		z-index: 40;
		white-space: nowrap;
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

	.tooltip-case {
		font-size: 0.7rem;
		font-weight: 700;
		color: var(--brandOrange);
	}

	/* A case study city: the dot's circle gives way to a star. */
	.dot.is-star {
		border: none;
		border-radius: 0;
		box-shadow: none;
		overflow: visible;
	}

	.dot.is-star svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
		filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.4));
	}

	.dot.is-star:hover svg polygon,
	.dot.is-star:focus-visible svg polygon {
		stroke: #fff;
	}

	.tooltip-compare {
		font-size: 0.7rem;
		color: #5f8296;
		font-weight: 600;
	}

	@media (prefers-reduced-motion: reduce) {
		.dot,
		.average,
		.average-label,
		.group-bar,
		.group-line,
		.group-label {
			transition: none;
		}
	}
</style>
