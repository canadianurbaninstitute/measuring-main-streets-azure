<!-- How well a downtown's census profile predicts its growth. Each dot is a
     downtown: across is the growth rank its profile predicts, up is the growth
     rank it actually had, so a dot on the dashed diagonal was predicted exactly.
     Every prediction comes from a model that never saw that downtown's growth.
     Downtowns with no growth figure cannot be placed up the side, so they sit in
     a strip underneath, positioned by the prediction alone. Below the chart, the
     measures the prediction leans on. -->

<script>
	import { SIZE_OF, STAR_POINTS, groupColor, population, ranks } from '../coreMetrics.js';
	import { noiseFloor } from '../coreAnalysis.js';

	/**
	 * Props:
	 *   model        - from growthModel(): { points, drivers, components, q2, rho, trained, measures, left }
	 *   grouping     - how dots are coloured
	 *   featured     - Set of case study city keys, drawn as stars
	 *   selectedCity - bindable city key
	 *   onpick       - called with a measure when its row in the list is clicked
	 */
	let { model, grouping, featured = new Set(), selectedCity = $bindable(null), onpick = () => {} } = $props();

	let width = $state(900);
	let hovered = $state(null);

	const PLOT_HEIGHT = $derived(width < 640 ? 340 : 440);
	const STRIP_HEIGHT = 64;
	const height = $derived(PLOT_HEIGHT + STRIP_HEIGHT + 8);
	// The scatter itself stops short of PLOT_HEIGHT, leaving room for the axis labels.
	const LABELS = 44;
	const LEFT = 76;
	const RIGHT = 16;
	const TOP = 12;

	// Where each downtown with a growth figure ranks on it, as a percentile of
	// those downtowns: the same scale as the prediction.
	const measured = $derived(model.points.filter((p) => p.actual != null));
	const actualRank = $derived.by(() => {
		const r = ranks(measured.map((p) => p.actual));
		return new Map(measured.map((p, i) => [p.city.key, ((r[i] - 0.5) / measured.length) * 100]));
	});

	// Growth at a given percentile, to label the vertical axis in real terms.
	const growthAt = $derived.by(() => {
		const sorted = measured.map((p) => p.actual).sort((a, b) => a - b);
		return (q) => {
			const at = (q / 100) * (sorted.length - 1);
			const lo = Math.floor(at);
			const hi = Math.ceil(at);
			return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
		};
	});

	const domain = $derived.by(() => {
		const xs = model.points.map((p) => p.predicted);
		return [Math.min(0, ...xs) - 3, Math.max(100, ...xs) + 3];
	});
	const sx = (v) => LEFT + ((v - domain[0]) / (domain[1] - domain[0])) * (width - LEFT - RIGHT);
	const sy = (v) => TOP + (1 - (v - -3) / 106) * (PLOT_HEIGHT - LABELS - TOP);

	// A stable pseudo-random spread for the strip, from the downtown's key.
	const spread = (key) => {
		let h = 0;
		for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 997;
		return h / 997;
	};

	const maxPopulation = $derived(
		Math.max(...model.points.map((p) => population(p.city.now.downtown) ?? 0))
	);

	const dots = $derived(
		model.points.map((p) => {
			const hasActual = p.actual != null;
			return {
				key: p.city.key,
				city: p.city,
				predicted: p.predicted,
				score: p.score,
				actual: p.actual,
				cx: sx(p.predicted),
				cy: hasActual
					? sy(actualRank.get(p.city.key))
					: PLOT_HEIGHT + 22 + spread(p.city.key) * (STRIP_HEIGHT - 32),
				radius: 3 + Math.sqrt((population(p.city.now.downtown) ?? 0) / maxPopulation) * 8,
				color: groupColor(grouping, p.city.key),
				featured: featured.has(p.city.key)
			};
		})
	);

	const ordered = $derived(
		[...dots].sort(
			(a, b) =>
				Number(a.key === selectedCity) - Number(b.key === selectedCity) ||
				Number(a.featured) - Number(b.featured)
		)
	);
	const hoveredDot = $derived(dots.find((d) => d.key === hovered) ?? null);
	const toggle = (key) => (selectedCity = selectedCity === key ? null : key);
	const shorten = (name) => (name.length > 12 ? name.slice(0, 11) + '…' : name);

	const ticks = [0, 25, 50, 75, 100];
	const ordinal = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
	const signed = (r) => (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(2);
	const growthText = (v) => (v >= 0 ? '+' : '−') + Math.abs(Math.round(v)) + '%';

	const noStrip = $derived(dots.filter((d) => d.actual == null).length);
	const bigTrained = $derived(
		model.points.filter(
			(p) => p.actual != null && ['large', 'veryLarge'].includes(SIZE_OF[p.city.key])
		).length
	);

	const SHOWN = 12;
	let all = $state(false);
	const visible = $derived(all ? model.drivers : model.drivers.slice(0, SHOWN));
	const biggest = $derived(Math.abs(model.drivers[0]?.coefficient ?? 1));
	const points = (c) => (c >= 0 ? '+' : '−') + Math.abs(c).toFixed(1);
</script>

<div class="chart" bind:clientWidth={width} style:height="{height}px">
	<svg {width} {height} role="group" aria-label="Predicted against actual growth rank, by downtown">
		<!-- Frame and gridlines -->
		{#each ticks as t (t)}
			<line x1={LEFT} x2={width - RIGHT} y1={sy(t)} y2={sy(t)} class="grid" />
			<line x1={sx(t)} x2={sx(t)} y1={sy(0)} y2={sy(100)} class="grid" />
			<text x={LEFT - 10} y={sy(t) - 2} text-anchor="end" class="tick">{ordinal(t)}</text>
			<text x={LEFT - 10} y={sy(t) + 9} text-anchor="end" class="tick sub">
				{growthText(growthAt(t))}
			</text>
			<text x={sx(t)} y={sy(0) + 16} text-anchor="middle" class="tick">{ordinal(t)}</text>
		{/each}
		<line x1={sx(0)} y1={sy(0)} x2={sx(100)} y2={sy(100)} class="diagonal" />
		<text x={sx(100)} y={sy(100) - 6} text-anchor="end" class="note">predicted = actual</text>

		<text x={(LEFT + width - RIGHT) / 2} y={sy(0) + 34} text-anchor="middle" class="axis-title">
			Growth rank predicted from the profile (percentile) →
		</text>
		<text
			transform="translate(14 {(sy(0) + sy(100)) / 2}) rotate(-90)"
			text-anchor="middle"
			class="axis-title"
		>
			Actual growth rank (percentile) →
		</text>

		<!-- The strip for downtowns with no growth figure -->
		<line x1={LEFT} x2={width - RIGHT} y1={PLOT_HEIGHT + 2} y2={PLOT_HEIGHT + 2} class="grid" />
		<text x={LEFT} y={PLOT_HEIGHT + 14} class="note">
			No growth figure ({noStrip} downtowns): placed by their profile alone
		</text>

		{#each ordered as dot (dot.key)}
			{@const active = dot.key === selectedCity}
			{#if dot.featured}
				{@const size = dot.radius * 2 + 8}
				<g
					transform="translate({dot.cx - size / 2} {dot.cy - size / 2}) scale({size / 24})"
					class="is-live"
					role="button"
					tabindex="0"
					aria-label={dot.city.name}
					onclick={() => toggle(dot.key)}
					onkeydown={(e) => e.key === 'Enter' && toggle(dot.key)}
					onmouseenter={() => (hovered = dot.key)}
					onmouseleave={() => (hovered = null)}
				>
					<polygon
						points={STAR_POINTS}
						fill={dot.color}
						stroke={active ? '#fff' : 'rgba(255,255,255,0.8)'}
						stroke-width={active ? 2.6 : 1.6}
						stroke-linejoin="round"
					/>
				</g>
			{:else}
				<circle
					cx={dot.cx}
					cy={dot.cy}
					r={dot.radius}
					fill={dot.color}
					fill-opacity="0.85"
					stroke={active ? '#fff' : 'none'}
					stroke-width="2"
					class="is-live"
					role="button"
					tabindex="0"
					aria-label={dot.city.name}
					onclick={() => toggle(dot.key)}
					onkeydown={(e) => e.key === 'Enter' && toggle(dot.key)}
					onmouseenter={() => (hovered = dot.key)}
					onmouseleave={() => (hovered = null)}
				/>
			{/if}
		{/each}

		{#each dots as dot (dot.key)}
			{#if dot.key === selectedCity}
				<text x={dot.cx} y={dot.cy + dot.radius + 13} text-anchor="middle" class="label is-selected">
					{shorten(dot.city.name)}
				</text>
			{/if}
		{/each}
	</svg>

	{#if hoveredDot}
		<div class="tooltip" style:left="{hoveredDot.cx}px" style:top="{hoveredDot.cy}px">
			<div class="tooltip-name">{hoveredDot.city.name}, {hoveredDot.city.province}</div>
			<div class="tooltip-value">
				Profile predicts the {ordinal(Math.round(hoveredDot.predicted))} percentile
			</div>
			{#if hoveredDot.score > 100 || hoveredDot.score < 0}
				<div class="tooltip-compare">
					Model score {Math.round(hoveredDot.score)}: more extreme than any downtown it learned from
				</div>
			{/if}
			<div class="tooltip-value">
				{#if hoveredDot.actual != null}
					Actual growth {growthText(hoveredDot.actual)}, the {ordinal(
						Math.round(actualRank.get(hoveredDot.key))
					)} percentile
				{:else}
					No growth figure to compare with
				{/if}
			</div>
		</div>
	{/if}
</div>

<p class="fit">
	<b>How well it works:</b> for the {model.trained} downtowns with a growth figure, the profile
	predicted growth rank with a rank correlation of <b>{signed(model.rho)}</b> (the chance level at
	this sample size is about ±{noiseFloor(model.trained).toFixed(2)}), and accounts for about
	<b>{Math.round(model.q2 * 100)}%</b> of the differences in growth. Real, but far from exact: expect a
	downtown to land within a wide band of its prediction, not on it.
</p>

<h4 class="list-title">What the prediction leans on</h4>
<p class="list-sub">
	Change in predicted growth rank (percentile points) for a downtown that is one standard deviation
	higher on the measure, other things equal. Click a row to plot that measure against growth.
	Faded rows flip direction when a single downtown is left out.
</p>

<div class="drivers">
	{#each visible as driver (driver.measure.key)}
		<button
			type="button"
			class="row"
			class:is-faded={driver.stable < 0.9}
			title="Plot {driver.measure.label} against population growth"
			onclick={() => onpick(driver.measure)}
		>
			<span class="name">{driver.measure.label}</span>
			<span class="track">
				<span class="centre"></span>
				<span
					class="bar"
					class:is-negative={driver.coefficient < 0}
					style:width="{(Math.abs(driver.coefficient) / biggest) * 50}%"
					style:left={driver.coefficient < 0
						? `${50 - (Math.abs(driver.coefficient) / biggest) * 50}%`
						: '50%'}
				></span>
			</span>
			<span class="value">{points(driver.coefficient)}</span>
		</button>
	{/each}

	{#if model.drivers.length > SHOWN}
		<button type="button" class="more" onclick={() => (all = !all)}>
			{all ? 'Show fewer' : `Show all ${model.drivers.length}`}
		</button>
	{/if}
</div>

<details class="method" open>
	<summary>How the prediction is made</summary>
	<p>
		The profile is {model.measures} census measures (shares, rates and averages: renters, age,
		commuting, occupations, immigration, dwelling types), the same as the map above but without
		anything that is growth by another name, such as homes built recently. Partial least squares
		looks for the blend of those measures that best lines up with growth rank, then a second blend
		for what the first missed. {model.components} blend{model.components === 1 ? '' : 's'} predicted held-out
		downtowns best, so that is what is used.
	</p>
	<p>
		Each dot's prediction is made by a model that did not see that downtown's growth. For the {model.trained}
		with a figure, it is fitted on the other {model.trained - 1} and asked about the one left out; the
		rest are asked of the model fitted on all {model.trained}. That is why the dots scatter around the
		diagonal instead of hugging it.
	</p>
	<p>
		<b>Read the strip with care.</b> The model learned only from downtowns with a growth figure, and
		{bigTrained} of those {model.trained} are large or very large. For small and medium downtowns, a
		prediction says "this profile resembles faster-growing large downtowns", not that the downtown grew.
		It also describes an association in these data: it does not show that any measure causes growth.
	</p>
	<p class="foot">
		{#if model.left}{model.left} downtowns missing too many measures are left off. {/if}A missing
		value counts as typical. More census years and downtowns will change what it finds.
	</p>
</details>

<style>
	.chart {
		position: relative;
		margin-bottom: 0.75rem;
	}

	svg {
		display: block;
	}

	.grid {
		stroke: var(--core-line);
		stroke-width: 1;
		stroke-dasharray: 2 5;
	}

	.diagonal {
		stroke: var(--core-text-muted);
		stroke-width: 1.25;
		stroke-dasharray: 5 4;
	}

	.tick {
		font-size: 0.65rem;
		fill: var(--core-text-muted);
	}

	.tick.sub {
		fill: var(--core-text-faint);
		font-size: 0.6rem;
	}

	.note {
		font-size: 0.65rem;
		fill: var(--core-text-muted);
	}

	.axis-title {
		font-size: 0.68rem;
		font-weight: 600;
		fill: var(--core-text-soft);
	}

	.is-live {
		cursor: pointer;
	}

	.is-live:hover,
	.is-live:focus-visible {
		outline: none;
		stroke: #fff;
		stroke-width: 2;
	}

	g.is-live:hover polygon,
	g.is-live:focus-visible polygon {
		stroke: #fff;
	}

	.label {
		font-size: 0.65rem;
		font-weight: 600;
		fill: var(--core-text-soft);
		pointer-events: none;
	}

	.label.is-selected {
		fill: #fff;
		font-size: 0.75rem;
		font-weight: 700;
	}

	.tooltip {
		position: absolute;
		transform: translate(-50%, -135%);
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

	.tooltip-compare {
		font-size: 0.7rem;
		color: #5f8296;
		font-weight: 600;
	}

	.tooltip-value {
		font-size: 0.72rem;
		color: var(--brandBlue);
		font-weight: 600;
	}

	.fit {
		max-width: 70ch;
		margin: 0 0 1.5rem;
		font-size: 0.82rem;
		line-height: 1.55;
		color: var(--core-text-body);
	}

	.fit b {
		color: #fff;
	}

	.list-title {
		margin: 0 0 0.25rem;
		font-family: Inter, sans-serif;
		font-size: 0.85rem;
		font-weight: 700;
		letter-spacing: 0;
		text-transform: none;
		color: #fff;
	}

	.list-sub {
		max-width: 70ch;
		margin: 0 0 0.75rem;
		font-size: 0.75rem;
		line-height: 1.5;
		color: var(--core-text-muted);
	}

	.drivers {
		max-width: 60rem;
		margin: 0 0 1.25rem;
	}

	.row {
		display: grid;
		grid-template-columns: minmax(8rem, 15rem) 1fr 3rem;
		align-items: center;
		gap: 0.75rem;
		width: 100%;
		padding: 0.2rem 0;
		border: none;
		background: transparent;
		font-family: Inter, sans-serif;
		color: var(--core-text-soft);
		text-align: left;
		cursor: pointer;
	}

	.row:hover .name,
	.row:focus-visible .name {
		color: #fff;
	}

	.row.is-faded {
		opacity: 0.4;
	}

	.name {
		font-size: 0.78rem;
		font-weight: 600;
		line-height: 1.25;
	}

	.track {
		position: relative;
		height: 0.75rem;
	}

	.centre {
		position: absolute;
		left: 50%;
		top: -2px;
		bottom: -2px;
		width: 1px;
		background: var(--core-text-faint);
	}

	.bar {
		position: absolute;
		top: 0;
		bottom: 0;
		border-radius: 2px;
		background: var(--brandLightBlue);
	}

	.bar.is-negative {
		background: var(--brandPink);
	}

	.value {
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--core-text-body);
		text-align: right;
	}

	.more {
		margin-top: 0.5rem;
		border: 1px solid var(--core-line);
		background: transparent;
		color: var(--core-text-soft);
		font-family: Inter, sans-serif;
		font-weight: 600;
		font-size: 0.75rem;
		padding: 0.35rem 0.75rem;
		border-radius: 999px;
		cursor: pointer;
	}

	.more:hover {
		color: #fff;
		border-color: var(--core-text-muted);
	}

	.method {
		padding: 0.875rem 1rem;
		border: 1px solid var(--core-line);
		border-radius: 0.75rem;
		background: rgba(2, 42, 63, 0.6);
		font-size: 0.78rem;
		line-height: 1.5;
		color: var(--core-text-body);
		max-width: 80ch;
	}

	.method summary {
		cursor: pointer;
		font-family: Inter, sans-serif;
		font-size: 0.78rem;
		font-weight: 700;
		letter-spacing: 0;
		text-transform: none;
		color: var(--core-text-soft);
	}

	.method[open] summary {
		margin-bottom: 0.5rem;
	}

	.method summary:hover {
		color: #fff;
	}

	.method p {
		margin: 0 0 0.5rem;
		font-size: 0.78rem;
		line-height: 1.5;
		color: var(--core-text-body);
	}

	.method .foot {
		margin: 0;
		color: var(--core-text-muted);
	}

	@media (max-width: 639px) {
		.row {
			grid-template-columns: minmax(6.5rem, 9rem) 1fr 2.6rem;
			gap: 0.5rem;
		}
	}
</style>
