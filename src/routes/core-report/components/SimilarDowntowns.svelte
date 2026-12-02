<!-- "Downtowns like this one": the followed downtown's closest matches in the
     country, found by comparing profiles across a set of measures. Matching is
     either on the few measures most tied to growth, or on the whole profile.
     Growth itself is held out of the matching, so the list doubles as a test:
     do downtowns that look alike also grow alike? -->

<script>
	import { isSizeAdjacent, similarDowntowns } from '../coreAnalysis.js';
	import { CENSUS_YEARS, LATEST_YEAR } from '../coreCensus.js';
	import { GROWTH_OF, format, groupColor } from '../coreMetrics.js';
	import ChipGroup from './ChipGroup.svelte';

	/**
	 * Props:
	 *   cities       - the downtowns matches are drawn from
	 *   table        - from measureTable()
	 *   links        - from growthLinks() across all downtowns, strongest first
	 *   grouping     - how a downtown's dot is coloured
	 *   selectedCity - bindable city key: the downtown to find matches for
	 */
	let { cities = [], table = [], links = [], grouping, selectedCity = $bindable(null) } = $props();

	const MATCH_ON = [
		{ key: 'growth', label: 'Growth-linked measures' },
		{ key: 'profile', label: 'Whole profile' }
	];
	let matchOn = $state('growth');
	const GROWTH_MEASURES = 8;

	const sorted = $derived([...cities].sort((a, b) => a.name.localeCompare(b.name, 'en-CA')));

	// Growth-linked: the measures most tied to growth that are not growth in
	// disguise. Whole profile: every measure except growth and the size-adjacent
	// ones (counts and density), so matches are alike in character, not just size.
	const matchRows = $derived.by(() => {
		if (matchOn === 'growth') {
			// The ranking in 01 is across all downtowns; a measure this pool lacks is skipped.
			return links
				.filter((link) => !link.overlaps)
				.map((link) => table.find((row) => row.measure === link.measure))
				.filter(Boolean)
				.slice(0, GROWTH_MEASURES);
		}
		return table.filter((row) => !isSizeAdjacent(row.measure));
	});

	const result = $derived(selectedCity ? similarDowntowns(cities, selectedCity, matchRows) : null);
	const anchor = $derived(cities.find((c) => c.key === selectedCity) ?? null);

	const growthOf = (city) => GROWTH_OF[city.key];
	const percent = (value) => (value == null ? 'no 2001 figure' : format(value, 'change'));

	const median = (values) => {
		const sortedValues = [...values].sort((a, b) => a - b);
		return sortedValues.length ? sortedValues[Math.floor(sortedValues.length / 2)] : null;
	};

	const peerGrowth = $derived(
		result ? median(result.peers.map((p) => growthOf(p.city)).filter((v) => v != null)) : null
	);
</script>

<div class="controls">
	<ChipGroup
		label="Match on"
		options={MATCH_ON}
		bind:selected={matchOn}
		accent="var(--brandPink)"
	/>
	<label class="pick">
		<span class="pick-label">Downtown</span>
		<select bind:value={selectedCity}>
			<option value={null}>Choose a downtown…</option>
			{#each sorted as city (city.key)}
				<option value={city.key}>{city.name}, {city.province}</option>
			{/each}
		</select>
	</label>
</div>

<details class="matched">
	<summary>
		Compared on {matchRows.length} measures{matchOn === 'growth'
			? ', the ones most tied to growth'
			: ', the whole census profile'}
	</summary>
	<p>{matchRows.map((row) => row.measure.label).join(' · ')}</p>
</details>

{#if !anchor}
	<p class="empty">
		Choose a downtown above, or follow one anywhere on the page, to see the downtowns that most
		resemble it.
	</p>
{:else if !result}
	<p class="empty">
		{anchor.name} is missing too many of these measures to be matched reliably. Try the other
		setting.
	</p>
{:else}
	<p class="summary">
		The {result.peers.length} downtowns closest to <b>{anchor.name}</b>, out of {result.compared}.
		{#if growthOf(anchor) != null && peerGrowth != null}
			{anchor.name} grew <b>{percent(growthOf(anchor))}</b> from 2001 to 2021; these matches,
			which were chosen without looking at growth, grew a median of <b>{percent(peerGrowth)}</b>.
		{:else if growthOf(anchor) == null}
			{anchor.name} has no 2001 downtown figure, so there is no growth to compare.
		{/if}
	</p>

	<div class="peers-head" aria-hidden="true">
		<span></span>
		<span>Downtown</span>
		<span>Closeness</span>
		<span>Growth</span>
		<span>Differs most{anchor ? ` · match vs ${anchor.name}` : ''}</span>
	</div>

	<ol class="peers">
		{#each result.peers as peer, index (peer.city.key)}
			<li>
				<button
					type="button"
					class="peer"
					title="Find downtowns like {peer.city.name}"
					onclick={() => (selectedCity = peer.city.key)}
				>
					<span class="rank">{index + 1}</span>
					<span class="who">
						<span class="swatch" style:background={groupColor(grouping, peer.city.key)}></span>
						<span class="name">{peer.city.name}</span>
						<span class="province">{peer.city.province}</span>
					</span>
					<span class="close" title="How much closer than a typical downtown">
						<span class="closeness">
							<span class="fill" style:width="{peer.closeness * 100}%"></span>
						</span>
						<span class="close-value">{Math.round(peer.closeness * 100)}%</span>
					</span>
					<span class="growth">{percent(growthOf(peer.city))}</span>
					<span class="gaps">
						{#each peer.gaps as gap (gap.measure.key)}
							<span class="gap">
								<span class="gap-measure">{gap.measure.label}</span>
								<span class="gap-values">
									<b>{peer.city.name}</b>
									{format(gap.peer, gap.measure.format)}
									<span class="vs">· {anchor.name} {format(gap.anchor, gap.measure.format)}</span>
								</span>
							</span>
						{/each}
					</span>
				</button>
			</li>
		{/each}
	</ol>

	<div class="legend-line">
		<span><b>Closeness</b> how much closer than a typical downtown (100% = identical, 0% = no closer than typical)</span>
		<span><b>Growth</b> population change {CENSUS_YEARS[0]}–{LATEST_YEAR}</span>
		<span><b>Differs most</b> the two measures where the match and {anchor?.name ?? 'the followed downtown'} are furthest apart, with each city's value (the closest is {result.peers[0].distance.toFixed(1)} standard deviations apart on average)</span>
	</div>
{/if}

<details class="method" open>
	<summary>How the matches are found</summary>
	<ol>
		<li>
			<b>Choose the measures.</b> “Growth-linked” uses the {GROWTH_MEASURES} measures with the
			strongest rank correlation to growth across all downtowns (the chart above), leaving out ones that are growth by
			another name (new construction, population, density). “Whole profile” uses every census measure
			that at least half the downtowns have, except raw counts and density, so matches are alike in
			character and not only in size.
		</li>
		<li>
			<b>Put them on one scale.</b> Counts like population are logged and density is
			square-rooted, because they are heavily skewed. Each measure is then converted to a z-score,
			how many standard deviations a downtown sits from the typical one, capped at ±3 so one extreme
			value cannot dominate.
		</li>
		<li>
			<b>Measure the gap.</b> The distance between two downtowns is the root-mean-square gap in
			z-scores across the measures both have (at least 70% of them). Every measure counts equally.
			The closest downtowns by this distance are listed.
		</li>
		<li>
			<b>Read the closeness.</b> It compares a match's distance with the followed downtown's median
			distance to every other downtown: 100% is identical, 0% is no closer than a typical
			downtown. Growth itself is never part of it; it is shown separately.
		</li>
		<li>
			<b>Growth is held out.</b> It is never part of the matching, so comparing growth rates tests
			whether downtowns that look alike also grow alike.
		</li>
	</ol>
	<p>
		Matches are drawn from all downtowns, use 2021 values, and describe resemblance,
		not cause. The growth-linked measures were picked from the downtowns that have a growth figure,
		so they inherit that smaller sample.
	</p>
</details>

<style>
	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem 2rem;
		margin-bottom: 1rem;
	}

	.pick {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		max-width: 100%;
	}

	.pick-label {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	select {
		font-family: Inter, sans-serif;
		font-weight: 600;
		font-size: 0.78rem;
		color: #fff;
		background: #022a3f;
		border: 1.5px solid var(--brandPink);
		border-radius: 999px;
		padding: 0.5rem 0.875rem;
		min-width: 0;
		max-width: min(16rem, calc(100vw - 9rem));
		cursor: pointer;
	}

	.matched {
		margin: 0 0 1rem;
		font-size: 0.78rem;
		color: var(--core-text-body);
		max-width: 80ch;
	}

	.matched summary {
		cursor: pointer;
		color: var(--core-text-soft);
		font-weight: 600;
	}

	.matched p {
		margin: 0.4rem 0 0;
		line-height: 1.5;
	}

	.empty,
	.summary {
		margin: 0 0 1rem;
		font-size: 0.9rem;
		line-height: 1.55;
		color: var(--core-text-body);
		max-width: 74ch;
	}

	.summary b {
		color: #fff;
	}

	.peers {
		list-style: none;
		margin: 0 0 0.75rem;
		padding: 0;
		border-top: 1px solid var(--core-line);
	}

	.peers li {
		border-bottom: 1px solid var(--core-line);
	}

	.peer {
		display: grid;
		grid-template-columns: 1.5rem minmax(10rem, 14rem) 8.5rem 6.5rem 1fr;
		align-items: center;
		gap: 0.75rem;
		width: 100%;
		padding: 0.6rem 0.25rem;
		border: none;
		background: transparent;
		font-family: Inter, sans-serif;
		color: var(--core-text-soft);
		text-align: left;
		cursor: pointer;
	}

	.peer:hover,
	.peer:focus-visible {
		background: rgba(255, 255, 255, 0.04);
	}

	.rank {
		font-size: 0.75rem;
		color: var(--core-text-muted);
		font-variant-numeric: tabular-nums;
	}

	.who {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	.swatch {
		flex: none;
		width: 0.7rem;
		height: 0.7rem;
		border-radius: 50%;
	}

	.name {
		font-size: 0.85rem;
		font-weight: 700;
		color: #fff;
	}

	.province {
		font-size: 0.7rem;
		color: var(--core-text-muted);
	}

	.close {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.close-value {
		flex: none;
		width: 2.4rem;
		font-size: 0.78rem;
		font-variant-numeric: tabular-nums;
		color: var(--core-text-soft);
		text-align: right;
	}

	.closeness {
		flex: 1;
		height: 0.5rem;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.08);
		overflow: hidden;
	}

	.fill {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: var(--brandPink);
	}

	.peers-head {
		display: grid;
		grid-template-columns: 1.5rem minmax(10rem, 14rem) 8.5rem 6.5rem 1fr;
		gap: 0.75rem;
		padding: 0 0.25rem 0.35rem;
		font-size: 0.65rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	.growth {
		font-size: 0.85rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: #fff;
	}

	.gaps {
		display: flex;
		flex-wrap: wrap;
		gap: 0.15rem 1rem;
		font-size: 0.72rem;
		color: var(--core-text-body);
	}

	.gap {
		display: flex;
		flex-direction: column;
		gap: 0.05rem;
	}

	.gap-measure {
		color: var(--core-text-muted);
		font-size: 0.68rem;
	}

	.gap-values b {
		color: var(--core-text-soft);
		font-weight: 600;
	}

	.vs {
		color: var(--core-text-muted);
	}

	.legend-line {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.5rem;
		font-size: 0.68rem;
		color: var(--core-text-muted);
	}

	.legend-line b {
		color: var(--core-text-soft);
		font-weight: 600;
	}

	.method {
		margin-top: 1.5rem;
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

	.method ol {
		margin: 0 0 0.5rem;
		padding-left: 1.1rem;
		list-style: decimal;
	}

	.method li {
		margin-bottom: 0.35rem;
	}

	.method b {
		color: var(--core-text-soft);
		font-weight: 600;
	}

	.method p {
		margin: 0;
		font-size: 0.78rem;
		line-height: 1.5;
		color: var(--core-text-muted);
	}

	@media (max-width: 767px) {
		.peers-head {
			display: none;
		}

		.peer {
			grid-template-columns: 1.25rem 1fr;
			grid-template-areas:
				'rank who'
				'. bar'
				'. growth'
				'. gaps';
		}

		.rank {
			grid-area: rank;
		}

		.who {
			grid-area: who;
		}

		.growth {
			grid-area: growth;
		}

		.close {
			grid-area: bar;
		}

		.gaps {
			grid-area: gaps;
		}
	}
</style>
