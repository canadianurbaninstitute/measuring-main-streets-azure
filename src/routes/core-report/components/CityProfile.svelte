<!-- A profile of one downtown: how its core compares with its region, chapter
     by chapter. A map beside the text keeps the downtown in national context and recolours to match the
     chapter being read. -->

<script>
	import { format } from '../coreMetrics.js';
	import { CHAPTERS, CITY_COORDS, RAMP_GRADIENT, chapterText, dataNote, profilePair } from '../profileData.js';
	import CityMap from './CityMap.svelte';
	import DumbbellRows from './DumbbellRows.svelte';
	import StackCompare from './StackCompare.svelte';
	import StatTiles from './StatTiles.svelte';

	/**
	 * Props:
	 *   city         - the downtown this profile is of
	 *   caseCities   - the case study downtowns: pinned on the map, compared in the dot strips
	 *   allCities    - every downtown
	 *   options      - [{ label, cities }]: groups for the downtown picker
	 *   selectedCity - bindable city key
	 *   onback       - called to return to the map of all downtowns
	 */
	let {
		city,
		caseCities = [],
		allCities = [],
		options = [],
		selectedCity = $bindable(null),
		onback = () => {}
	} = $props();

	const pair = $derived(profilePair(city));
	const core = $derived(pair.core ?? {});
	const region = $derived(pair.region ?? {});
	const coreName = $derived(`${city.name} core`);
	const regionName = $derived(`${city.cmaName} region`);

	// The strips compare the case study cities, and always include this downtown.
	const compared = $derived(caseCities.some((c) => c.key === city.key) ? caseCities : [...caseCities, city]);

	// The chapter nearest the top of the screen decides what the map shows.
	let active = $state(0);
	let frame = 0;
	function updateActive() {
		if (frame) return;
		frame = requestAnimationFrame(() => {
			frame = 0;
			const anchor = window.innerHeight * 0.34;
			let best = 0;
			let distance = Infinity;
			for (const el of document.querySelectorAll('[data-chapter]')) {
				const box = el.getBoundingClientRect();
				if (box.bottom < 80) {
					best = Math.max(best, Number(el.dataset.chapter));
					continue;
				}
				const d = Math.abs(box.top - anchor);
				if (d < distance) {
					distance = d;
					best = Number(el.dataset.chapter);
				}
			}
			active = best;
		});
	}

	const chapter = $derived(CHAPTERS[Math.min(active, CHAPTERS.length - 1)]);
	const mapMetric = $derived(chapter.map);
	const range = $derived.by(() => {
		const values = caseCities.map((c) => mapMetric.get(c.now.downtown)).filter((v) => v != null);
		return values.length ? [Math.min(...values), Math.max(...values)] : null;
	});
	const pinned = $derived(Boolean(CITY_COORDS[city.key]));
</script>

<svelte:window onscroll={updateActive} />

<div class="profile">
	<button type="button" class="back" onclick={onback}>← All downtowns</button>

	<div class="eyebrow">Downtown profile</div>
	<h2 class="title">
		Inside
		<select aria-label="Choose a downtown" bind:value={selectedCity}>
			{#each options as group (group.label)}
				<optgroup label={group.label}>
					{#each group.cities as option (option.key)}
						<option value={option.key}>{option.name}, {option.province}</option>
					{/each}
				</optgroup>
			{/each}
		</select>
		<span class="vs">core versus its region, {city.cmaName}</span>
	</h2>
	{#each dataNote(city) as note}
		<p class="data-note">{note}</p>
	{/each}

	<div class="grid">
		<div class="main">
			{#each CHAPTERS as ch, i (ch.key)}
				{@const text = chapterText(ch.key, core, region, city.name, city)}
				<section class="chapter" data-chapter={i}>
					<div class="number" style:color={ch.color}>{ch.number} · {ch.label}</div>
					<h3>{text.title}</h3>
					<p class="blurb">{text.blurb}</p>
					<p class="key">
						Bright = <b>{coreName}</b> · muted = {regionName} · percentile = where the core falls among
						all {allCities.length} downtowns (higher figure, higher percentile)
					</p>

					<StatTiles tiles={ch.tiles} {core} {region} {city} year={pair.year} peers={allCities.map((c) => c.now.downtown)} />

					{#each ch.blocks as block (block.key)}
						{#if block.type === 'stack'}
							<StackCompare
								{block}
								{core}
								{region}
								{coreName}
								{regionName}
								cities={compared}
								anchorKey={city.key}
								onpick={(key) => (selectedCity = key)}
							/>
						{:else}
							<DumbbellRows
								{block}
								{core}
								{region}
								{coreName}
								{regionName}
								cities={compared}
								anchorKey={city.key}
								onpick={(key) => (selectedCity = key)}
							/>
						{/if}
					{/each}
				</section>
			{/each}
		</div>

		<aside class="side">
			<div class="panel">
				<div class="panel-head">
					<div class="now">Now showing</div>
					<div class="metric" style:color={chapter.color}>{mapMetric.label}</div>
				</div>
				<CityMap cities={caseCities} bind:selectedCity metric={mapMetric} compact />
				{#if range}
					<div class="scale">
						<span>{format(range[0], mapMetric.format)}</span>
						<span class="ramp" style:background={RAMP_GRADIENT}></span>
						<span>{format(range[1], mapMetric.format)}</span>
					</div>
				{/if}
				<div class="readouts">
					<div>
						<span>{coreName}</span>
						<b>{format(mapMetric.get(core), mapMetric.format)}</b>
					</div>
					<div class="muted">
						<span>{regionName}</span>
						<b>{format(mapMetric.get(region), mapMetric.format)}</b>
					</div>
				</div>
			</div>
			<p class="panel-note">
				{#if pinned}
					Pins are the case study downtowns. Click one to open its profile.
				{:else}
					{city.name} is not a case study downtown, so it is not pinned. Click a pin to open one.
				{/if}
			</p>
		</aside>
	</div>
</div>

<style>
	.profile {
		margin-bottom: 2.5rem;
	}

	.back {
		margin-bottom: 1rem;
		padding: 0.35rem 0.85rem;
		border: 1px solid var(--core-line);
		border-radius: 999px;
		background: transparent;
		font-family: Inter, sans-serif;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--core-text-soft);
		cursor: pointer;
	}

	.back:hover {
		color: #fff;
		border-color: var(--core-text-muted);
	}

	.eyebrow {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	.title {
		margin: 0.25rem 0 1.75rem;
		font-family: Gelasio, serif;
		font-size: clamp(1.9rem, 4.5vw, 3rem);
		font-weight: 600;
		line-height: 1.15;
		color: #fff;
	}

	.title select {
		max-width: 100%;
		padding: 0 0.25rem;
		border: none;
		border-bottom: 2px solid var(--brandLightBlue);
		background: transparent;
		font: inherit;
		color: var(--brandLightBlue);
		cursor: pointer;
	}

	.title select option,
	.title select optgroup {
		font-family: Inter, sans-serif;
		font-size: 0.9rem;
		color: #002940;
		background: #fff;
	}

	.data-note {
		margin: 0.3rem 0 0;
		max-width: 46rem;
		font-size: 0.8rem;
		line-height: 1.45;
		color: var(--core-text-muted);
	}
	.vs {
		display: block;
		margin-top: 0.25rem;
		font-family: Inter, sans-serif;
		font-size: 1rem;
		font-weight: 500;
		color: var(--core-text-muted);
	}

	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 24rem;
		gap: 2rem;
		align-items: start;
	}

	.chapter {
		margin-bottom: 3rem;
		scroll-margin-top: 2rem;
	}

	.number {
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}

	.chapter h3 {
		margin: 0.35rem 0 0.5rem;
		font-family: Gelasio, serif;
		font-size: 1.875rem;
		font-weight: 600;
		line-height: 1.12;
		color: #fff;
	}

	.blurb {
		max-width: 62ch;
		margin: 0 0 0.75rem;
		font-size: 0.9rem;
		line-height: 1.55;
		color: var(--core-text-body);
	}

	.key {
		margin: 0 0 0.75rem;
		font-size: 0.7rem;
		color: var(--core-text-muted);
	}

	.key b {
		color: var(--brandLightBlue);
	}

	.side {
		position: sticky;
		top: 1.25rem;
	}

	.panel {
		overflow: hidden;
		border: 1px solid var(--core-line);
		border-radius: 1rem;
		background: var(--core-surface);
	}

	.panel-head {
		padding: 0.9rem 1.1rem 0.7rem;
		border-bottom: 1px solid var(--core-line);
	}

	.now {
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	.metric {
		margin-top: 0.15rem;
		font-family: Gelasio, serif;
		font-size: 1.15rem;
		font-weight: 600;
	}

	.scale {
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 0.6rem;
		align-items: center;
		padding: 0.7rem 1.1rem 0.2rem;
		font-size: 0.65rem;
		font-variant-numeric: tabular-nums;
		color: var(--core-text-muted);
	}

	.ramp {
		height: 0.5rem;
		border-radius: 999px;
	}

	.readouts {
		padding: 0.5rem 1.1rem 0.9rem;
		font-size: 0.78rem;
	}

	.readouts div {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.2rem 0;
		color: var(--core-text-soft);
	}

	.readouts b {
		font-family: Gelasio, serif;
		font-size: 1rem;
		color: #fff;
		font-variant-numeric: tabular-nums;
	}

	.readouts .muted b {
		color: var(--core-text-muted);
	}

	.panel-note {
		margin: 0.6rem 0.25rem 0;
		font-size: 0.7rem;
		line-height: 1.4;
		color: var(--core-text-muted);
		text-align: center;
	}

	@media (max-width: 1023px) {
		.grid {
			grid-template-columns: 1fr;
		}

		.side {
			position: static;
			order: -1;
		}
	}
</style>
