<!-- A row of headline figures for a chapter: the core's value large, the
     region's beneath it, and where the core falls among every downtown in the
     country (a percentile, with a marker on a 0 to 100 line). A tile whose core
     value is missing is left out. -->

<script>
	import { format } from '../coreMetrics.js';

	/**
	 * Props:
	 *   tiles  - [{ label, get, format, note? }]
	 *   core   - the downtown's census profile
	 *   region - its region's census profile
	 *   peers  - every downtown's census profile, to place the core among
	 */
	let { tiles = [], core, region, peers = [] } = $props();

	const shown = $derived(tiles.filter((tile) => tile.get(core) != null));

	// Percentile rank: the share of downtowns below this one, counting half of
	// any that tie. Left out when fewer than ten downtowns have the measure.
	function percentile(tile) {
		const value = tile.get(core);
		const all = peers.map((peer) => tile.get(peer)).filter((v) => v != null && Number.isFinite(v));
		if (all.length < 10) return null;
		const below = all.filter((v) => v < value).length;
		const equal = all.filter((v) => v === value).length;
		return { pct: Math.round((100 * (below + equal / 2)) / all.length), n: all.length };
	}

	const ordinal = (n) => {
		const mod100 = n % 100;
		if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
		return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
	};
</script>

<div class="tiles">
	{#each shown as tile (tile.label)}
		{@const regional = tile.get(region)}
		{@const rank = percentile(tile)}
		<div class="tile">
			<div class="label">{tile.label}</div>
			<div class="core">{format(tile.get(core), tile.format)}</div>
			<div class="region">
				{#if regional != null}Region {format(regional, tile.format)}{:else}No region figure{/if}
			</div>
			{#if rank}
				<div
					class="national"
					title="Higher than {rank.pct}% of the {rank.n} downtowns with this figure"
				>
					<div class="national-text"><b>{ordinal(rank.pct)}</b> percentile nationally</div>
					<div class="line"><span class="marker" style:left="{rank.pct}%"></span></div>
				</div>
			{/if}
			{#if tile.note}<div class="note">{tile.note}</div>{/if}
		</div>
	{/each}
</div>

<style>
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
		gap: 0.75rem;
		margin: 0 0 1.25rem;
	}

	.tile {
		padding: 0.875rem 1rem;
		border: 1px solid var(--core-line);
		border-radius: 0.875rem;
		background: rgba(2, 42, 63, 0.55);
	}

	.label {
		font-size: 0.65rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	.core {
		margin-top: 0.3rem;
		font-family: Gelasio, serif;
		font-size: 1.6rem;
		font-weight: 600;
		line-height: 1.1;
		color: #fff;
		font-variant-numeric: tabular-nums;
	}

	.region {
		margin-top: 0.2rem;
		font-size: 0.72rem;
		color: var(--core-text-muted);
		font-variant-numeric: tabular-nums;
	}

	.national {
		margin-top: 0.55rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--core-line);
	}

	.national-text {
		font-size: 0.7rem;
		color: var(--core-text-muted);
	}

	.national-text b {
		color: #fff;
	}

	.line {
		position: relative;
		height: 3px;
		margin-top: 0.4rem;
		border-radius: 2px;
		background: rgba(255, 255, 255, 0.14);
	}

	.marker {
		position: absolute;
		top: -3px;
		width: 9px;
		height: 9px;
		margin-left: -4.5px;
		border-radius: 50%;
		background: var(--brandLightBlue);
		box-shadow: 0 0 0 2px rgba(2, 42, 63, 0.9);
	}

	.note {
		margin-top: 0.25rem;
		font-size: 0.62rem;
		color: var(--core-text-faint);
		line-height: 1.3;
	}
</style>
