<!-- The profile map with a third axis, drawn in 3D. The same PCA as the flat map,
     one more direction: drag to turn the box, or jump to a flat view of any two
     axes. It is plain SVG with a small perspective projection (no 3D library), so
     it prerenders, stays keyboard-reachable and shares the stars, tooltip and
     colours of the flat map. Distances are drawn on one scale for all three axes. -->

<script>
	import { BASE_YEAR, REGION_GROWTH_OF, STAR_POINTS, format, groupColor, population, regionColor } from '../coreMetrics.js';

	/**
	 * Props:
	 *   map          - from profileMap(): { points (x, y, z), axes, measures, left }
	 *   shown        - Set of city keys on show; the rest are drawn faint
	 *   grouping     - how dots are coloured
	 *   featured     - Set of case study city keys, drawn as stars
	 *   labelStars   - name every star (false: only the selected downtown)
	 *   selectedCity - bindable city key
	 */
	let {
		map,
		shown,
		grouping,
		featured = new Set(),
		labelStars = true,
		showRegions = false,
		selectedCity = $bindable(null)
	} = $props();

	let width = $state(900);
	let hovered = $state(null);
	let hoveredRegion = $state(null);
	const height = $derived(width < 640 ? 380 : 500);

	// The camera: degrees. yaw turns the box about its vertical axis; pitch tips it
	// toward (+) or away from (−) the viewer.
	const START = { yaw: 35, pitch: 20 };
	let yaw = $state(START.yaw);
	let pitch = $state(START.pitch);
	let spinning = $state(false);
	let visible = $state(false);
	let box = $state(null);

	const VIEWS = [
		{ label: 'Angled', yaw: START.yaw, pitch: START.pitch },
		{ label: 'Axes 1 × 2', yaw: 0, pitch: 0 },
		{ label: 'Axes 1 × 3', yaw: 0, pitch: -90 },
		{ label: 'Axes 3 × 2', yaw: 90, pitch: 0 }
	];

	const reduced = () =>
		typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	// Slow turn until the reader takes over; paused off screen and under the pointer.
	$effect(() => {
		spinning = !reduced();
	});

	$effect(() => {
		if (!box || typeof IntersectionObserver === 'undefined') return;
		const watch = new IntersectionObserver(([entry]) => (visible = entry.isIntersecting));
		watch.observe(box);
		return () => watch.disconnect();
	});

	$effect(() => {
		if (!spinning || !visible || hovered) return;
		let frame;
		let last = performance.now();
		const tick = (now) => {
			yaw += (now - last) * 0.012;
			last = now;
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	});

	let glide = 0;
	function goTo(view) {
		spinning = false;
		cancelAnimationFrame(glide);
		if (reduced()) {
			yaw = view.yaw;
			pitch = view.pitch;
			return;
		}
		const from = { yaw, pitch };
		// Turn the short way round.
		const turn = ((((view.yaw - from.yaw) % 360) + 540) % 360) - 180;
		const start = performance.now();
		const step = (now) => {
			const t = Math.min(1, (now - start) / 600);
			const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
			yaw = from.yaw + turn * ease;
			pitch = from.pitch + (view.pitch - from.pitch) * ease;
			if (t < 1) glide = requestAnimationFrame(step);
		};
		glide = requestAnimationFrame(step);
	}

	// Drag to turn. Capture the pointer only once it has really moved, so a plain
	// click still reaches the dot under it; a drag swallows the click that ends it.
	let drag = null;
	let swallowClick = false;
	function down(event) {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		swallowClick = false;
		drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch, moved: false };
	}
	function move(event) {
		if (!drag || event.pointerId !== drag.id) return;
		const dx = event.clientX - drag.x;
		const dy = event.clientY - drag.y;
		if (!drag.moved) {
			if (Math.hypot(dx, dy) < 4) return;
			drag.moved = true;
			spinning = false;
			cancelAnimationFrame(glide);
			event.currentTarget.setPointerCapture(event.pointerId);
		}
		yaw = drag.yaw + dx * 0.4;
		pitch = Math.max(-90, Math.min(90, drag.pitch + dy * 0.4));
	}
	function up() {
		if (drag?.moved) swallowClick = true;
		drag = null;
	}
	function clickCapture(event) {
		if (swallowClick) {
			event.stopPropagation();
			swallowClick = false;
		}
	}

	// ---- Geometry --------------------------------------------------------------

	// All three axes share one scale, centred on the middle of each range.
	const frame = $derived.by(() => {
		// Regions sit partly outside the downtown cloud, so the box stretches to take them in.
		const regions = showRegions ? (map.regions ?? []) : [];
		const range = (key) => {
			const values = [...map.points, ...regions].map((p) => p[key]);
			return [Math.min(...values), Math.max(...values)];
		};
		const [x0, x1] = range('x');
		const [y0, y1] = range('y');
		const [z0, z1] = range('z');
		const k = 1 / Math.max((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2);
		const centre = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
		const half = [((x1 - x0) / 2) * k, ((y1 - y0) / 2) * k, ((z1 - z0) / 2) * k];
		return { k, centre, half, origin: [-centre[0] * k, -centre[1] * k, -centre[2] * k] };
	});

	const maxPopulation = $derived(
		Math.max(...map.points.map((p) => population(p.city.now.downtown) ?? 0))
	);

	const CAMERA = 4.5;
	const radiusPx = $derived(Math.min(width / 2, height / 2) / 1.35);

	// A point in box units (x right, y up, z toward the reader) to the screen.
	const project = $derived.by(() => {
		const a = (yaw * Math.PI) / 180;
		const b = (pitch * Math.PI) / 180;
		const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
		return ([u, v, w]) => {
			const x1 = u * ca + w * sa;
			const z1 = -u * sa + w * ca;
			const y2 = v * cb - z1 * sb;
			const z2 = v * sb + z1 * cb;
			const f = CAMERA / (CAMERA - z2);
			return {
				sx: width / 2 + x1 * f * radiusPx,
				sy: height / 2 - y2 * f * radiusPx,
				depth: z2,
				f
			};
		};
	});

	const scene = $derived.by(() => {
		const { k, centre, half, origin } = frame;
		const [hx, hy, hz] = half;
		const corners = [];
		for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) corners.push([sx * hx, sy * hy, sz * hz]);
		// Corners that differ in exactly one axis are joined.
		const edges = [];
		for (let i = 0; i < 8; i++)
			for (let j = i + 1; j < 8; j++) {
				const diff = [0, 1, 2].filter((d) => corners[i][d] !== corners[j][d]).length;
				if (diff === 1) edges.push([project(corners[i]), project(corners[j])]);
			}

		const floor = [
			[-hx, -hy, -hz],
			[hx, -hy, -hz],
			[hx, -hy, hz],
			[-hx, -hy, hz]
		].map(project);

		// The three zero lines cross where every measure is at its typical value.
		const ends = [
			[
				[-hx, origin[1], origin[2]],
				[hx, origin[1], origin[2]]
			],
			[
				[origin[0], -hy, origin[2]],
				[origin[0], hy, origin[2]]
			],
			[
				[origin[0], origin[1], -hz],
				[origin[0], origin[1], hz]
			]
		];
		const axes = ends.map(([from, to], i) => ({
			name: `Axis ${i + 1}`,
			from: project(from),
			to: project(to)
		}));

		const dots = map.points
			.map((p) => {
				const at = [(p.x - centre[0]) * k, (p.y - centre[1]) * k, (p.z - centre[2]) * k];
				const { sx, sy, depth, f } = project(at);
				const on = shown.has(p.city.key);
				// Nearer dots are a little brighter, which is most of what shows depth.
				const near = 0.5 + 0.5 * ((depth + 1.4) / 2.8);
				return {
					key: p.city.key,
					city: p.city,
					cx: sx,
					cy: sy,
					depth,
					radius: (3.5 + Math.sqrt((population(p.city.now.downtown) ?? 0) / maxPopulation) * 9) * f * 0.9,
					color: groupColor(grouping, p.city.key),
					shown: on,
					featured: featured.has(p.city.key),
					opacity: on ? Math.min(1, near + 0.15) : 0.18,
					foot: project([at[0], -hy, at[2]])
				};
			})
			.sort((a, b) => a.depth - b.depth);

		// Regions: hollow circles on the downtowns' axes, a little smaller than a downtown dot.
		const regionDots = (showRegions ? (map.regions ?? []) : [])
			.map((r) => {
				const at = [(r.x - centre[0]) * k, (r.y - centre[1]) * k, (r.z - centre[2]) * k];
				const { sx, sy, depth, f } = project(at);
				const near = 0.5 + 0.5 * ((depth + 1.4) / 2.8);
				const on = r.cityKeys.some((key) => shown.has(key));
				return {
					key: r.key,
					name: r.name,
					cityKeys: r.cityKeys,
					color: regionColor(grouping, r.cmaKey),
					growth: REGION_GROWTH_OF.get(r.cmaKey) ?? null,
					cx: sx,
					cy: sy,
					depth,
					radius: 6 * f * 0.9,
					opacity: on ? Math.min(1, near + 0.15) : 0.25
				};
			})
			.sort((a, b) => a.depth - b.depth);

		return { edges, floor, axes, dots, regionDots };
	});

	const hoveredDot = $derived(scene.dots.find((d) => d.key === hovered) ?? null);
	const selectedDot = $derived(scene.dots.find((d) => d.key === selectedCity) ?? null);
	const hoveredRegionDot = $derived(scene.regionDots.find((r) => r.key === hoveredRegion) ?? null);
	const regionOf = (cityKey) => scene.regionDots.find((r) => r.cityKeys.includes(cityKey)) ?? null;
	const regionNames = (region) => {
		const names = region.cityKeys.map((key) => scene.dots.find((d) => d.key === key)?.city.name).filter(Boolean);
		return names.length > 4 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', ');
	};

	// Lines from a region to its downtowns: those of the region under the pointer, or
	// the region of the downtown being hovered or followed.
	const links = $derived.by(() => {
		const focus = hovered ?? selectedCity;
		const region = hoveredRegionDot ?? (focus ? regionOf(focus) : null);
		if (!region) return [];
		const keys = hoveredRegionDot ? region.cityKeys : [focus];
		return keys
			.map((key) => scene.dots.find((d) => d.key === key))
			.filter((d) => d && (d.shown || d.key === selectedCity))
			.map((d) => ({ key: d.key, x1: region.cx, y1: region.cy, x2: d.cx, y2: d.cy }));
	});
	const labelAllStars = $derived(
		labelStars && scene.dots.filter((d) => d.shown && d.featured).length <= 30
	);

	const toggle = (key) => (selectedCity = selectedCity === key ? null : key);
	const shorten = (name) => (name.length > 12 ? name.slice(0, 11) + '…' : name);
</script>

<div class="controls">
	<span class="hint">Drag to turn the box</span>
	{#each VIEWS as view (view.label)}
		<button type="button" class="chip" onclick={() => goTo(view)}>{view.label}</button>
	{/each}
	<button type="button" class="chip" aria-pressed={spinning} class:is-on={spinning} onclick={() => (spinning = !spinning)}>
		{spinning ? 'Stop spinning' : 'Spin'}
	</button>
</div>

<div class="map" bind:this={box} bind:clientWidth={width} style:height="{height}px">
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<svg
		{width}
		{height}
		role="group"
		aria-label="3D map of downtown profiles. Drag to turn it."
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
		onclickcapture={clickCapture}
	>
		<polygon class="floor" points={scene.floor.map((p) => `${p.sx},${p.sy}`).join(' ')} />
		{#each scene.edges as [a, b], i (i)}
			<line class="edge" x1={a.sx} y1={a.sy} x2={b.sx} y2={b.sy} />
		{/each}
		{#each scene.axes as axis (axis.name)}
			<line class="guide" x1={axis.from.sx} y1={axis.from.sy} x2={axis.to.sx} y2={axis.to.sy} />
			<text class="axis-name" x={axis.to.sx} y={axis.to.sy - 6} text-anchor="middle">{axis.name} +</text>
		{/each}

		{#if selectedDot}
			<line
				class="drop"
				x1={selectedDot.cx}
				y1={selectedDot.cy}
				x2={selectedDot.foot.sx}
				y2={selectedDot.foot.sy}
			/>
			<circle class="foot" cx={selectedDot.foot.sx} cy={selectedDot.foot.sy} r="3" />
		{/if}

		{#each links as link (link.key)}
			<line x1={link.x1} y1={link.y1} x2={link.x2} y2={link.y2} class="link" />
		{/each}

		<!-- Regions are drawn under the downtown dots, so a downtown on top of one stays clickable. -->
		{#each scene.regionDots as region (region.key)}
			{@const active = region.cityKeys.includes(selectedCity)}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<circle
				cx={region.cx}
				cy={region.cy}
				r={region.radius}
				class="region"
				class:is-active={active}
				style:--region={region.color}
				opacity={region.opacity}
				role="img"
				tabindex="0"
				aria-label="{region.name} region"
				onmouseenter={() => (hoveredRegion = region.key)}
				onmouseleave={() => (hoveredRegion = null)}
				onfocus={() => (hoveredRegion = region.key)}
				onblur={() => (hoveredRegion = null)}
			/>
		{/each}

		{#each scene.dots as dot (dot.key)}
			{@const active = dot.key === selectedCity}
			{#if dot.featured}
				{@const size = dot.radius * 2 + 8}
				<g
					transform="translate({dot.cx - size / 2} {dot.cy - size / 2}) scale({size / 24})"
					opacity={dot.opacity}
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
					fill-opacity={dot.opacity * 0.9}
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

		{#each scene.dots as dot (dot.key)}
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

<style>
	.controls {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-bottom: 0.5rem;
	}

	.hint {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--core-text-muted);
		margin-right: 0.25rem;
	}

	.chip {
		border: 1px solid var(--core-line);
		background: transparent;
		color: var(--core-text-soft);
		cursor: pointer;
		font-family: Inter, sans-serif;
		font-weight: 600;
		font-size: 0.74rem;
		padding: 0.35rem 0.75rem;
		border-radius: 999px;
	}

	.chip:hover,
	.chip:focus-visible {
		color: #fff;
		border-color: var(--core-text-soft);
		outline: none;
	}

	.chip.is-on {
		color: #fff;
		border-color: var(--brandLightBlue);
	}

	.map {
		position: relative;
		margin-bottom: 0.75rem;
	}

	svg {
		display: block;
		cursor: grab;
		/* Sideways drags turn the box; the page still scrolls up and down. */
		touch-action: pan-y;
		user-select: none;
	}

	svg:active {
		cursor: grabbing;
	}

	.floor {
		fill: rgba(255, 255, 255, 0.025);
		stroke: none;
	}

	.edge {
		stroke: rgba(207, 227, 238, 0.35);
		stroke-width: 1;
	}

	/* The axes through the box: light enough to read against the dark surface. */
	.guide {
		stroke: rgba(207, 227, 238, 0.6);
		stroke-width: 1.5;
		stroke-dasharray: 6 4;
	}

	.axis-name {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		fill: var(--core-text-soft);
		pointer-events: none;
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

	.drop {
		stroke: rgba(255, 255, 255, 0.55);
		stroke-width: 1;
		stroke-dasharray: 2 3;
	}

	.foot {
		fill: rgba(255, 255, 255, 0.55);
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
</style>
