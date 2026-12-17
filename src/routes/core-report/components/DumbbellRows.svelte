<!-- Several separate shares, each a core dot and a region dot on the same line,
     so how far the core sits from its region reads at a glance. -->

<script>
	import { format } from '../coreMetrics.js';
	import AllCores from './AllCores.svelte';

	/**
	 * Props:
	 *   block      - { title, rows: [{ label, get }] }
	 *   core, region, coreName, regionName, cities, anchorKey, onpick - as in StackCompare
	 */
	let { block, core, region, coreName, regionName, cities = [], anchorKey = null, onpick = () => {} } = $props();

	let open = $state(false);

	const rows = $derived.by(() => {
		const all = block.rows.map((row) => ({ label: row.label, core: row.get(core), region: row.get(region) }));
		const max = Math.max(1, ...all.flatMap((r) => [r.core ?? 0, r.region ?? 0])) * 1.12;
		return all.map((r) => ({
			...r,
			corePos: r.core == null ? null : (r.core / max) * 100,
			regionPos: r.region == null ? null : (r.region / max) * 100
		}));
	});
</script>

<div class="block">
	<h4>{block.title}</h4>
	<p class="key">
		<span class="swatch core"></span>{coreName}
		<span class="swatch region"></span>{regionName}
	</p>

	{#each rows as row (row.label)}
		<div class="line">
			<div class="name">{row.label}</div>
			<div class="track">
				{#if row.corePos != null && row.regionPos != null}
					<span
						class="link"
						style:left="{Math.min(row.corePos, row.regionPos)}%"
						style:width="{Math.abs(row.corePos - row.regionPos)}%"
					></span>
				{/if}
				{#if row.regionPos != null}<span class="dot region" style:left="{row.regionPos}%"></span>{/if}
				{#if row.corePos != null}<span class="dot core" style:left="{row.corePos}%"></span>{/if}
			</div>
			<div class="values">
				<b>{format(row.core, 'pct')}</b>
				<span>{format(row.region, 'pct')}</span>
			</div>
		</div>
	{/each}

	{#if cities.length > 1}
		<button type="button" class="expand" onclick={() => (open = !open)} aria-expanded={open}>
			{open ? '▾ Hide the other cores' : `▸ Compare all ${cities.length} case study cores`}
		</button>
		{#if open}
			<AllCores rows={block.rows} {cities} {anchorKey} {onpick} />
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
		margin: 0 0 0.5rem;
		font-family: Inter, sans-serif;
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	.key {
		margin: 0 0 0.75rem;
		font-size: 0.7rem;
		color: var(--core-text-muted);
	}

	.swatch {
		display: inline-block;
		width: 0.6rem;
		height: 0.6rem;
		margin: 0 0.35rem 0 0.75rem;
		border-radius: 50%;
	}

	.swatch:first-child {
		margin-left: 0;
	}

	.swatch.core {
		background: var(--brandLightBlue);
	}

	.swatch.region {
		border: 2px solid #6f93a4;
	}

	.line {
		display: grid;
		grid-template-columns: minmax(8rem, 14rem) 1fr 6rem;
		gap: 0.75rem;
		align-items: center;
		padding: 0.25rem 0;
	}

	.name {
		font-size: 0.76rem;
		font-weight: 600;
		color: var(--core-text-soft);
		line-height: 1.25;
	}

	.track {
		position: relative;
		height: 1rem;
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

	.link {
		position: absolute;
		top: 50%;
		height: 2px;
		margin-top: -1px;
		background: var(--core-text-faint);
	}

	.dot {
		position: absolute;
		top: 50%;
		width: 0.8rem;
		height: 0.8rem;
		margin: -0.4rem 0 0 -0.4rem;
		border-radius: 50%;
	}

	.dot.core {
		background: var(--brandLightBlue);
		border: 2px solid #fff;
		z-index: 1;
	}

	.dot.region {
		background: #04314a;
		border: 2px solid #6f93a4;
	}

	.values {
		display: flex;
		gap: 0.5rem;
		justify-content: flex-end;
		font-size: 0.74rem;
		font-variant-numeric: tabular-nums;
		color: var(--core-text-muted);
	}

	.values b {
		color: #fff;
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

	@media (max-width: 639px) {
		.line {
			grid-template-columns: minmax(6rem, 9rem) 1fr 4.5rem;
			gap: 0.5rem;
		}
	}
</style>
