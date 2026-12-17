<!-- A map of every downtown's census profile. Position comes from principal
     component analysis (PCA): the two axes are the two directions along which
     downtowns differ most, so downtowns close together have similar profiles and
     distance means "less alike". The axes carry no units; what each one stands
     for is read from the measures that push downtowns along it. The map is fitted
     once on every downtown, so a downtown keeps its place whichever are on show;
     the ones off show are drawn faint for context. Regions are placed on the same
     axes as hollow circles, without taking part in the fit. -->

<script>
	import {
		BASE_YEAR,
		GROWTH_OF,
		REGION_GROWTH_OF,
		STAR_POINTS,
		format,
		groupColor,
		population,
		regionColor,
		spearman
	} from '../coreMetrics.js';
	import ChipGroup from './ChipGroup.svelte';
	import SimilarityMap3D from './SimilarityMap3D.svelte';

	/**
	 * Props:
	 *   map          - from profileMap(): { points, axes, measures, left }
	 *   shown        - Set of city keys on show; the rest are drawn faint
	 *   grouping     - how dots are coloured
	 *   featured     - Set of case study city keys, drawn as stars
	 *   labelStars   - name every star (false: only the selected downtown)
	 *   fitLabel     - when the map is fitted on one size group alone, its name ("medium"); null for all downtowns
	 *   selectedCity - bindable city key
	 */
	let {
		map,
		shown,
		grouping,
		featured = new Set(),
		labelStars = true,
		fitLabel = null,
		selectedCity = $bindable(null)
	} = $props();

	// Regions are drawn as hollow circles on the downtowns' axes.
	let regionsKey = $state('on');
	const showRegions = $derived(regionsKey === 'on');
	let hoveredRegion = $state(null);

	// Flat (two axes) or 3D (a third, smaller axis too).
	let view = $state('2d');
	const is3d = $derived(view === '3d');
	const AXIS_NAMES = ['Horizontal', 'Vertical'];

	let width = $state(900);
	let hovered = $state(null);
	const height = $derived(width < 640 ? 380 : 500);

	const PAD = 28;

	// One scale for both axes, so distances on the page mean the same either way.
	const layout = $derived.by(() => {
		// Regions sit partly outside the downtown cloud, so the scale stretches to take them in.
		const regions = showRegions ? (map.regions ?? []) : [];
		const xs = [...map.points, ...regions].map((p) => p.x);
		const ys = [...map.points, ...regions].map((p) => p.y);
		const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
		const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
		const scale = Math.min((width - PAD * 2) / (x1 - x0), (height - PAD * 2) / (y1 - y0));
		const left = (width - (x1 - x0) * scale) / 2;
		const top = (height - (y1 - y0) * scale) / 2;
		const maxPopulation = Math.max(
			...map.points.map((p) => population(p.city.now.downtown) ?? 0)
		);
		const dots = map.points.map((p) => ({
			key: p.city.key,
			city: p.city,
			cx: left + (p.x - x0) * scale,
			// Screen y runs down; the map's second axis runs up.
			cy: top + (y1 - p.y) * scale,
			radius: 3.5 + Math.sqrt((population(p.city.now.downtown) ?? 0) / maxPopulation) * 9,
			color: groupColor(grouping, p.city.key),
			shown: shown.has(p.city.key),
			featured: featured.has(p.city.key)
		}));
		const regionDots = regions.map((r) => ({
			key: r.key,
			name: r.name,
			cityKeys: r.cityKeys,
			color: regionColor(grouping, r.cmaKey),
			growth: REGION_GROWTH_OF.get(r.cmaKey) ?? null,
			cx: left + (r.x - x0) * scale,
			cy: top + (y1 - r.y) * scale,
			shown: r.cityKeys.some((key) => shown.has(key))
		}));
		return { dots, regionDots, zeroX: left + (0 - x0) * scale, zeroY: top + (y1 - 0) * scale };
	});

	// Faint context first, then what is on show, the followed downtown last.
	const ordered = $derived(
		[...layout.dots].sort(
			(a, b) =>
				Number(a.key === selectedCity) - Number(b.key === selectedCity) ||
				Number(a.featured) - Number(b.featured) ||
				Number(a.shown) - Number(b.shown)
		)
	);

	const hoveredDot = $derived(layout.dots.find((d) => d.key === hovered) ?? null);
	const regionOf = (cityKey) => layout.regionDots.find((r) => r.cityKeys.includes(cityKey)) ?? null;
	const hoveredRegionDot = $derived(layout.regionDots.find((r) => r.key === hoveredRegion) ?? null);

	// Lines from a region to its downtowns: those of the region under the pointer, or
	// the region of the downtown being hovered or followed.
	const links = $derived.by(() => {
		const focus = hovered ?? selectedCity;
		const region = hoveredRegionDot ?? (focus ? regionOf(focus) : null);
		if (!region) return [];
		const keys = hoveredRegionDot ? region.cityKeys : [focus];
		return keys
			.map((key) => layout.dots.find((d) => d.key === key))
			.filter((d) => d && (d.shown || d.key === selectedCity))
			.map((d) => ({ key: d.key, x1: region.cx, y1: region.cy, x2: d.cx, y2: d.cy }));
	});
	const regionNames = (region) => {
		const names = region.cityKeys.map((key) => layout.dots.find((d) => d.key === key)?.city.name).filter(Boolean);
		return names.length > 4 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', ');
	};
	// Names on every star would crowd the map; label them only while there are few.
	const labelAllStars = $derived(
		labelStars && layout.dots.filter((d) => d.shown && d.featured).length <= 30
	);

	const toggle = (key) => (selectedCity = selectedCity === key ? null : key);
	const shorten = (name) => (name.length > 12 ? name.slice(0, 11) + '…' : name);

	// What pushes a downtown along an axis: its three strongest measures each way.
	const ends = (axis) => ({
		high: axis.loadings.filter((l) => l.loading > 0).slice(0, 3),
		low: axis.loadings.filter((l) => l.loading < 0).slice(0, 3)
	});
	const shownAxes = $derived(map.axes.slice(0, is3d ? 3 : 2));
	const axisReads = $derived(shownAxes.map(ends));
	const names = (list) => list.map((l) => l.measure.label).join(' · ');
	const pct = (share) => Math.round(share * 100);

	// Growth is not used to build the map, but it can be read against it: how the
	// downtowns that have a growth figure rank on each axis versus how they grew.
	const growthFit = $derived.by(() => {
		const rows = map.points.filter((p) => GROWTH_OF[p.city.key] != null);
		const growth = rows.map((p) => GROWTH_OF[p.city.key]);
		return {
			n: rows.length,
			x: spearman(rows.map((p) => p.x), growth),
			y: spearman(rows.map((p) => p.y), growth),
			z: spearman(rows.map((p) => p.z), growth)
		};
	});
	const signed = (r) => (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(2);
</script>

<div class="view-row">
	<ChipGroup
		label="View"
		options={[
			{ key: '2d', label: 'Flat' },
			{ key: '3d', label: '3D' }
		]}
		bind:selected={view}
		accent="var(--brandPurple, #8a4285)"
	/>
	<ChipGroup
		label="Regions"
		options={[
			{ key: 'on', label: 'Show' },
			{ key: 'off', label: 'Hide' }
		]}
		bind:selected={regionsKey}
		accent="var(--brandPurple, #8a4285)"
	/>
	{#if showRegions}
		<span class="region-key"
			><i></i> Hollow circles are regions, placed on the same axes{#if grouping?.key === 'growth'}, coloured by the
			region's own growth{/if}</span
		>
	{/if}
</div>

{#if is3d}
	<SimilarityMap3D {map} {shown} {grouping} {featured} {labelStars} {showRegions} bind:selectedCity />
{:else}
<div class="map" bind:clientWidth={width} style:height="{height}px">
	<svg {width} {height} role="group" aria-label="Map of downtown profiles">
		<line x1={layout.zeroX} x2={layout.zeroX} y1="0" y2={height} class="guide" />
		<line x1="0" x2={width} y1={layout.zeroY} y2={layout.zeroY} class="guide" />

		{#each links as link (link.key)}
			<line x1={link.x1} y1={link.y1} x2={link.x2} y2={link.y2} class="link" />
		{/each}

		<!-- Regions sit under the downtown dots, so a downtown on top of one stays clickable. -->
		{#each layout.regionDots as region (region.key)}
			{@const active = region.cityKeys.includes(selectedCity)}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<circle
				cx={region.cx}
				cy={region.cy}
				r="6"
				class="region"
				class:is-active={active}
				style:--region={region.color}
				opacity={region.shown ? 1 : 0.25}
				role="img"
				tabindex="0"
				aria-label="{region.name} region"
				onmouseenter={() => (hoveredRegion = region.key)}
				onmouseleave={() => (hoveredRegion = null)}
				onfocus={() => (hoveredRegion = region.key)}
				onblur={() => (hoveredRegion = null)}
			/>
		{/each}

		{#each ordered as dot (dot.key)}
			{@const active = dot.key === selectedCity}
			{#if dot.featured}
				{@const size = dot.radius * 2 + 8}
				<g
					transform="translate({dot.cx - size / 2} {dot.cy - size / 2}) scale({size / 24})"
					opacity={dot.shown ? 1 : 0.18}
					class:is-live={dot.shown}
					role="button"
					tabindex={dot.shown ? 0 : -1}
					aria-label={dot.city.name}
					onclick={() => dot.shown && toggle(dot.key)}
					onkeydown={(e) => e.key === 'Enter' && dot.shown && toggle(dot.key)}
					onmouseenter={() => dot.shown && (hovered = dot.key)}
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
					fill-opacity={dot.shown ? 0.85 : 0.18}
					stroke={active ? '#fff' : 'none'}
					stroke-width="2"
					class:is-live={dot.shown}
					role="button"
					tabindex={dot.shown ? 0 : -1}
					aria-label={dot.city.name}
					onclick={() => dot.shown && toggle(dot.key)}
					onkeydown={(e) => e.key === 'Enter' && dot.shown && toggle(dot.key)}
					onmouseenter={() => dot.shown && (hovered = dot.key)}
					onmouseleave={() => (hovered = null)}
				/>
			{/if}
		{/each}

		{#each layout.dots as dot (dot.key)}
			{#if dot.key === selectedCity || (labelAllStars && dot.featured && dot.shown)}
				<text
					x={dot.cx}
					y={dot.cy + dot.radius + 13}
					text-anchor="middle"
					class="label"
					class:is-selected={dot.key === selectedCity}
				>
					{shorten(dot.city.name)}
				</text>
			{/if}
		{/each}
	</svg>

	{#if hoveredRegionDot}
		<div class="tooltip" style:left="{hoveredRegionDot.cx}px" style:top="{hoveredRegionDot.cy}px">
			<div class="tooltip-name">{hoveredRegionDot.name} region</div>
			<div class="tooltip-value">
				Region of {hoveredRegionDot.cityKeys.length === 1 ? 'downtown' : `${hoveredRegionDot.cityKeys.length} downtowns:`}
				{regionNames(hoveredRegionDot)}
			</div>
			{#if hoveredRegionDot.growth != null}
				<div class="tooltip-value">Region growth since {BASE_YEAR}: {format(hoveredRegionDot.growth, 'change')}</div>
			{/if}
		</div>
	{:else if hoveredDot}
		<div class="tooltip" style:left="{hoveredDot.cx}px" style:top="{hoveredDot.cy}px">
			<div class="tooltip-name">{hoveredDot.city.name}, {hoveredDot.city.province}</div>
			<div class="tooltip-value">
				{format(population(hoveredDot.city.now.downtown), 'int')} downtown residents
			</div>
		</div>
	{/if}
</div>
{/if}

<dl class="axes">
	{#each axisReads as read, i (i)}
		<div class="axis">
			<dt>
				{is3d ? `Axis ${i + 1}` : `${AXIS_NAMES[i]} axis`} · {pct(map.axes[i].share)}% of the differences
			</dt>
			<dd>
				<span class="end"><b>{is3d ? '+' : i === 0 ? 'Right' : 'Up'}:</b> {names(read.high)}</span>
				<span class="end"><b>{is3d ? '−' : i === 0 ? 'Left' : 'Down'}:</b> {names(read.low)}</span>
			</dd>
		</div>
	{/each}
</dl>

<details class="method" open>
	<summary>How to read this map</summary>
	<p>
		Each downtown is described by {map.measures.length} census measures (shares, rates and averages:
		renters, age, commuting, occupations, immigration, dwelling types). Raw counts such as population
		and dwellings are left out, along with growth, so the map shows what a downtown is
		like, not how big it is or how fast it grew. Dot area still shows population.
	</p>
	<p>
		{#if is3d}
			Principal component analysis finds the three directions along which these profiles differ
			most. Together the axes capture {pct(shownAxes.reduce((sum, axis) => sum + axis.share, 0))}% of
			all the differences, but the third carries only {pct(map.axes[2].share)}%, so turning the box
			mostly shows a smaller, finer difference. Depth is hard to judge on a flat screen: a dot that
			looks close in one view can be far apart in another, so check it from a second angle or use a
			flat view.
		{:else}
			Principal component analysis finds the two directions along which these profiles differ most.
			Together the axes capture {pct(map.axes[0].share + map.axes[1].share)}% of all the differences.
		{/if}
		The rest is not drawn, so two dots that look close can still differ on something the map
		cannot show. Use the closest matches above for a precise comparison. The axes have no units, and
		there are no groups drawn: any clusters you see are for you to judge.
	</p>
	{#if showRegions}
		<p>
			Each hollow circle is a region (the census metropolitan area around a downtown), placed on the
			same axes{#if grouping?.key === 'growth'} and coloured by the region's own population growth since {BASE_YEAR}, in the same groups as the downtowns{/if}. Regions take no part in finding the axes, so the axes still describe how downtowns
			differ from one another; a region's position says where it would sit among them. A region of
			several downtowns is drawn once. Hover a region or a downtown to see the line between them.
		</p>
	{/if}
	<p>
		Growth is not used to build the map, but it lines up with it: across the {growthFit.n} downtowns
		with a growth figure, growth has a rank correlation of {signed(growthFit.x)} with the horizontal
		position and {signed(growthFit.y)} with the vertical{#if is3d}, and {signed(growthFit.z)} with axis 3{/if}. That is why many of the measures that track
		growth in 01 also push downtowns along the horizontal axis, though the map picks measures for how
		much downtowns differ, not for how they relate to growth.
	</p>
	<p class="foot">
		{#if fitLabel}
			Fitted on the {map.n} {fitLabel} downtowns alone, so a downtown's place here is not its place
			on the all-downtown map. With {map.n < map.measures.length ? 'fewer downtowns than measures' : 'this few downtowns'},
			the axes are less stable: one downtown more or fewer can move them.
		{:else}
			Fitted on all downtowns, so a downtown keeps its place whichever are on show.
		{/if}
		{#if map.left}{map.left} downtowns missing too many measures are left off.{/if} A missing
		value counts as typical.
	</p>
</details>

<style>
	.map {
		position: relative;
		margin-bottom: 0.75rem;
	}

	svg {
		display: block;
	}

	/* The zero lines through the map: light enough to read against the dark surface. */
	.guide {
		stroke: rgba(207, 227, 238, 0.5);
		stroke-width: 1.5;
		stroke-dasharray: 6 4;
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

	.tooltip-value {
		font-size: 0.72rem;
		color: var(--brandBlue);
		font-weight: 600;
	}

	.view-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1.5rem;
		margin-bottom: 0.75rem;
	}

	.region-key {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.72rem;
		color: var(--core-text-muted);
	}

	.region-key i {
		width: 0.7rem;
		height: 0.7rem;
		border: 1.75px solid rgba(207, 227, 238, 0.9);
		border-radius: 50%;
	}

	/* A region takes its own growth colour (--region), lightly: a pale fill and a
	   firmer outline of the same colour. With no growth colour it is a neutral tone. */
	.region {
		fill: color-mix(in srgb, var(--region, #cfe3ee) 28%, transparent);
		stroke: color-mix(in srgb, var(--region, #cfe3ee) 85%, transparent);
		stroke-width: 1.75;
		cursor: help;
	}

	.region:hover,
	.region:focus-visible,
	.region.is-active {
		fill: color-mix(in srgb, var(--region, #cfe3ee) 55%, transparent);
		stroke: #fff;
		stroke-width: 2.5;
		outline: none;
	}

	.link {
		stroke: rgba(255, 255, 255, 0.7);
		stroke-width: 1.25;
		stroke-dasharray: 4 3;
		pointer-events: none;
	}

	.axes {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
		gap: 0.75rem 1.5rem;
		margin: 0 0 1.25rem;
	}

	.axis dt {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--core-text-muted);
		margin-bottom: 0.25rem;
	}

	.axis dd {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		font-size: 0.78rem;
		line-height: 1.45;
		color: var(--core-text-body);
	}

	.end b {
		color: var(--core-text-soft);
		font-weight: 600;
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
</style>
