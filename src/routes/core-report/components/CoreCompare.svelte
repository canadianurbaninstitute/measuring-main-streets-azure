<!-- An accordion under each swarm: with a downtown selected, it lines that
     downtown up against every case study city on the chart's own measure, as
     lollipops. A dashed line marks the selected downtown's value; each case
     study city is a dot joined to that line by a stem, so the stem's length and
     direction read as "how different, and which way". Rows are grouped the way
     the chart is coloured (size or growth). Clicking a row moves the anchor to
     that city. It follows the chart's year, so the stems glide as it plays. -->

<script>
	import { CITIES } from '../coreCensus.js';
	import { GROUPINGS, format } from '../coreMetrics.js';

	/**
	 * Props:
	 *   measure       - the chart's measure: { get, format, scale, zeroFloor, unit? }
	 *   year          - the census year on show in the chart
	 *   cities        - the case study cities, the rows of the comparison
	 *   grouping      - how rows are grouped and coloured
	 *   selectedCity  - bindable city key: the anchor of the comparison. It can be
	 *                   any downtown, not only a case study city.
	 */
	let {
		measure,
		year,
		cities = [],
		grouping = GROUPINGS[0],
		selectedCity = $bindable(null)
	} = $props();

	let open = $state(false);

	// Selecting a downtown opens the comparison. The toggle still closes it, and it
	// stays closed until the selection changes again.
	$effect(() => {
		if (selectedCity) open = true;
	});
	let order = $state('name');

	const selected = $derived(CITIES.find((c) => c.key === selectedCity) ?? null);

	const valueOf = (city) => measure.get(city.downtown[year]);
	const present = (v) => v != null && Number.isFinite(v);

	const transforms = {
		lin: (v) => v,
		sqrt: (v) => Math.sqrt(Math.max(v, 0)),
		log: (v) => Math.log10(Math.max(v, 1))
	};

	const mean = (values) =>
		values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

	const view = $derived.by(() => {
		const rows = cities
			.map((city) => ({ city, value: valueOf(city) }))
			.filter((r) => present(r.value));
		const anchorValue = selected ? valueOf(selected) : null;

		// The axis covers the case study cities and the anchor, so a selected
		// downtown outside the 20 still lands on it.
		const values = [...rows.map((r) => r.value), ...(present(anchorValue) ? [anchorValue] : [])];
		const to = transforms[measure.scale] ?? transforms.lin;
		const lo = measure.zeroFloor ? 0 : Math.min(...values);
		const hi = Math.max(...values);
		const span = to(hi) - to(lo) || 1;
		const pos = (v) => 4 + ((to(v) - to(lo)) / span) * 92;
		const anchor = present(anchorValue) ? pos(anchorValue) : null;

		const groups = grouping.groups
			.map((group) => {
				const members = rows
					.filter((r) => grouping.of[r.city.key] === group.key)
					.map((r) => {
						const x = pos(r.value);
						return {
							key: r.city.key,
							name: r.city.name,
							value: r.value,
							x,
							left: anchor == null ? x : Math.min(x, anchor),
							width: anchor == null ? 0 : Math.abs(x - anchor),
							isSelected: r.city.key === selectedCity
						};
					});
				members.sort(
					order === 'value'
						? (a, b) => a.value - b.value
						: (a, b) => a.name.localeCompare(b.name, 'en-CA')
				);
				return { ...group, rows: members, average: mean(members.map((m) => m.value)) };
			})
			.filter((group) => group.rows.length);

		return {
			groups,
			anchor,
			anchorValue,
			average: mean(rows.map((r) => r.value)),
			count: rows.length
		};
	});

	const selectedGroup = $derived(
		selected ? grouping.groups.find((g) => g.key === grouping.of[selected.key]) : null
	);
</script>

<div class="accordion" class:is-open={open}>
	<button type="button" class="toggle" aria-expanded={open} onclick={() => (open = !open)}>
		<span class="caret">{open ? '▾' : '▸'}</span>
		{#if selected}
			Compare {selected.name} with the other {cities.length} case study cities
		{:else}
			Compare a downtown with the {cities.length} case study cities
		{/if}
	</button>

	{#if open}
		<div class="body">
			{#if !selected}
				<p class="hint">
					Select a downtown — click a dot above or use Follow — to line it up against every case
					study city on this measure.
				</p>
			{:else}
				<div class="readout">
					{#if view.anchor != null}
						<span class="readout-value">{format(view.anchorValue, measure.format)}</span>
						<span class="readout-detail">
							{selected.name}{measure.unit ?? ''} · {year}
							{#if selectedGroup}· <span style:color={selectedGroup.color}
									>{selectedGroup.label}</span
								>{/if}
							· case study average {format(view.average, measure.format)}
						</span>
					{:else}
						<span class="readout-detail">
							No {year} figure for {selected.name} on this measure, so there is no line to compare against.
						</span>
					{/if}
				</div>

				<div class="order" role="group" aria-label="Order within each group">
					<span class="order-label">Within each group</span>
					<button type="button" class:is-active={order === 'name'} onclick={() => (order = 'name')}>
						A–Z
					</button>
					<button
						type="button"
						class:is-active={order === 'value'}
						onclick={() => (order = 'value')}
					>
						Low to high
					</button>
				</div>

				<div class="list">
					{#each view.groups as group (group.key)}
						<section class="group">
							<div class="group-head" style:--tag={group.color}>
								<span class="group-name"><span class="tag-dot"></span>{group.label}</span>
								<span class="group-stat">
									{group.rows.length} · avg {format(group.average, measure.format)}
								</span>
							</div>
							{#each group.rows as row (row.key)}
								<button
									type="button"
									class="row"
									class:is-selected={row.isSelected}
									onclick={() => (selectedCity = row.key)}
								>
									<span class="row-name">{row.name}</span>
									<span class="track">
										{#if view.anchor != null}
											<span class="anchor" style:left="{view.anchor}%"></span>
											<span class="stem" style:left="{row.left}%" style:width="{row.width}%"></span>
										{/if}
										<span
											class="lolly"
											class:is-selected={row.isSelected}
											style:left="{row.x}%"
											style:background={group.color}
										></span>
									</span>
									<span class="row-value">{format(row.value, measure.format)}</span>
								</button>
							{/each}
						</section>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.accordion {
		margin-top: 1.25rem;
		border-top: 1px solid var(--core-line);
		padding-top: 0.9rem;
	}

	.toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		border: none;
		background: none;
		padding: 0;
		cursor: pointer;
		font-family: Inter, sans-serif;
		font-size: 0.85rem;
		font-weight: 700;
		color: var(--brandLightBlue);
		text-align: left;
	}

	.toggle:hover {
		color: #fff;
	}

	.caret {
		width: 1rem;
		font-size: 0.8rem;
	}

	.body {
		margin-top: 0.9rem;
		max-width: 46rem;
	}

	.hint {
		font-size: 0.8rem;
		line-height: 1.55;
		color: var(--core-text-muted);
		margin: 0;
	}

	.tag-dot {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--tag);
		display: inline-block;
	}

	.readout {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 0.2rem 0.6rem;
	}

	.readout-value {
		font-family: Gelasio, serif;
		font-weight: 600;
		font-size: 1.5rem;
		color: #fff;
	}

	.readout-detail {
		font-size: 0.75rem;
		color: var(--core-text-body);
		line-height: 1.4;
	}

	.order {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		margin: 0.9rem 0 0.4rem;
		font-size: 0.7rem;
	}

	.order-label {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--core-text-muted);
		margin-right: 0.25rem;
	}

	.order button {
		border: none;
		background: transparent;
		color: var(--core-text-muted);
		font-family: Inter, sans-serif;
		font-size: 0.7rem;
		font-weight: 600;
		cursor: pointer;
		padding: 0.1rem 0.35rem;
		border-bottom: 2px solid transparent;
	}

	.order button.is-active {
		color: #fff;
		border-bottom-color: var(--brandLightBlue);
	}

	.group-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		padding: 0.9rem 0 0.35rem;
		font-size: 0.72rem;
		font-weight: 700;
	}

	.group-name {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		color: #fff;
	}

	.group-stat {
		color: var(--core-text-muted);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.row {
		display: grid;
		grid-template-columns: 7rem 1fr 4rem;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding: 0.1rem 0.25rem;
		border: none;
		border-radius: 0.4rem;
		background: transparent;
		color: var(--core-text-soft);
		font-family: Inter, sans-serif;
		text-align: left;
		cursor: pointer;
	}

	.row:hover {
		background: rgba(255, 255, 255, 0.05);
	}

	.row.is-selected {
		background: rgba(0, 173, 242, 0.14);
		color: #fff;
	}

	.row-name {
		font-size: 0.72rem;
		font-weight: 600;
		line-height: 1.2;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.track {
		position: relative;
		height: 22px;
	}

	.track::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 50%;
		height: 1px;
		background: var(--core-grid);
	}

	.anchor {
		position: absolute;
		top: 1px;
		bottom: 1px;
		width: 0;
		border-left: 1px dashed var(--brandYellow);
		transition: left 0.5s cubic-bezier(0.2, 0.7, 0.2, 1);
	}

	.stem {
		position: absolute;
		top: 50%;
		height: 3px;
		border-radius: 2px;
		background: #4a6f84;
		transform: translateY(-50%);
		transition:
			left 0.5s cubic-bezier(0.2, 0.7, 0.2, 1),
			width 0.5s cubic-bezier(0.2, 0.7, 0.2, 1);
	}

	.lolly {
		position: absolute;
		top: 50%;
		width: 11px;
		height: 11px;
		border-radius: 50%;
		border: 2px solid var(--core-surface);
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
		transform: translate(-50%, -50%);
		transition: left 0.5s cubic-bezier(0.2, 0.7, 0.2, 1);
	}

	.lolly.is-selected {
		width: 15px;
		height: 15px;
		border-color: #fff;
	}

	.row-value {
		font-size: 0.7rem;
		font-weight: 700;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	@media (prefers-reduced-motion: reduce) {
		.anchor,
		.stem,
		.lolly {
			transition: none;
		}
	}
</style>
