<!-- A row of headline figures for a chapter: the core's value large, the
     region's beneath it, and where the core falls among every downtown in the
     country (a percentile, with a marker on a 0 to 100 line). A tile whose core
     value is missing is left out. Where the measure has an earlier census to set
     it against, the card also says how it has changed since. -->

<script>
	import { format } from '../coreMetrics.js';
	import { CENSUS_YEARS } from '../coreCensus.js';

	/**
	 * Props:
	 *   tiles  - [{ label, get, format, note?, change? }]: change: false leaves out the change line
	 *   core   - the downtown's census profile
	 *   region - its region's census profile
	 *   city   - the downtown, for its earlier census profiles
	 *   year   - the year the core and region profiles are from
	 *   peers  - every downtown's census profile, to place the core among
	 */
	let { tiles = [], core, region, city = null, year = null, peers = [] } = $props();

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

	// How a measure changed from the first census that has it to the year shown, in
	// the core and in its region: percentage points for a share, per cent for a
	// count or an average. Null where it has no earlier census to compare with.
	function change(tile) {
		if (!city || tile.change === false || !['pct', 'int', 'money'].includes(tile.format)) return null;
		const since = (profiles, years, now) => {
			const usable = CENSUS_YEARS.filter((y) => years.includes(y) && y <= year && profiles[y] && tile.get(profiles[y]) != null);
			if (usable.length < 2) return null;
			const from = usable[0];
			const before = tile.get(profiles[from]);
			if (!(before > 0) && tile.format !== 'pct') return null;
			return {
				from,
				to: usable.at(-1),
				delta: tile.format === 'pct' ? now - before : (now / before - 1) * 100
			};
		};
		const mine = tile.get(core);
		if (mine == null || year == null) return null;
		const coreChange = since(city.downtown, city.downtownYears, mine);
		if (!coreChange) return null;
		const theirs = tile.get(region);
		// The region only counts when it is measured from the same census.
		const regionChange = theirs == null ? null : since(city.cma, city.cmaYears, theirs);
		return {
			from: coreChange.from,
			to: coreChange.to,
			core: coreChange.delta,
			region: regionChange?.from === coreChange.from ? regionChange.delta : null,
			unit: tile.format === 'pct' ? ' pts' : '%',
			nominal: tile.format === 'money',
			caveat: tile.caveat ?? null
		};
	}

	// A change that rounds to nothing has no sign: "0.0 pts", never "−0.0 pts".
	const signed = (v, unit) => {
		const text = Math.abs(v).toFixed(unit === '%' && Math.abs(v) >= 100 ? 0 : 1);
		return `${Number(text) === 0 ? '' : v >= 0 ? '+' : '−'}${text}${unit}`;
	};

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
		{@const since = change(tile)}
		<div class="tile">
			<div class="label">{tile.label}</div>
			<div class="core">{format(tile.get(core), tile.format)}</div>
			<div class="region">
				{#if regional != null}Region {format(regional, tile.format)}{:else}No region figure{/if}
			</div>
			{#if since}
				<div
					class="change"
					title="Change from the {since.from} Census to {since.to}{since.nominal ? ', in each census’s own dollars (not adjusted for inflation)' : ''}{since.caveat ? '. ' + since.caveat : ''}"
				>
					Since {since.from}: <b>{signed(since.core, since.unit)}</b>{#if since.nominal}<span class="nominal">&nbsp;nominal</span>{/if}
					{#if since.region != null}<span class="change-region">· region {signed(since.region, since.unit)}</span>{/if}
				</div>
			{/if}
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

	.change {
		margin-top: 0.35rem;
		font-size: 0.72rem;
		color: var(--core-text-body);
		font-variant-numeric: tabular-nums;
	}

	.change b {
		color: var(--core-text-soft);
		font-weight: 700;
	}

	.nominal,
	.change-region {
		color: var(--core-text-muted);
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
