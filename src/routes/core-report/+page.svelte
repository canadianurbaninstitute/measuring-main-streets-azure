<!-- Canada's Core Report — an unlisted explorer for spotting national trends
     across Canada's downtown cores and their wider regions. Not linked from
     the site navigation; reachable at /core-report/ only. -->

<script>
	import '../styles.css';
	import { browser } from '$app/environment';
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import { tick, untrack } from 'svelte';
	import ChipGroup from './components/ChipGroup.svelte';
	import CityMap from './components/CityMap.svelte';
	import CityProfile from './components/CityProfile.svelte';
	import CoreScatter from './components/CoreScatter.svelte';
	import GrowthLinks from './components/GrowthLinks.svelte';
	import KindToggle from './components/KindToggle.svelte';
	import MeasureInfo from './components/MeasureInfo.svelte';
	import MeasurePicker from './components/MeasurePicker.svelte';
	import SimilarDowntowns from './components/SimilarDowntowns.svelte';
	import GrowthModelChart from './components/GrowthModelChart.svelte';
	import SimilarityMap from './components/SimilarityMap.svelte';
	import TimeSwarm from './components/TimeSwarm.svelte';
	import ViewControls from './components/ViewControls.svelte';
	import { GROWTH, MIN_PAIR, growthLinks, growthModel, measureTable, profileMap } from './coreAnalysis.js';
	import { CENSUS_YEARS, CITIES, ESTIMATE_YEARS, LATEST_YEAR, THEMES, yearsWithData } from './coreCensus.js';
	import {
		CASE_STUDY_CITIES,
		CASE_STUDY_KEYS,
		GROUPINGS,
		GROWTH_OF,
		MEASURES,
		CALCULATED,
		MEASURE_GROUPS,
		SCOPES,
		SIZE_COLOR,
		SIZE_LABEL,
		SIZE_OF,
		SIZE_ORDER,
	} from './coreMetrics.js';

	// One selection is shared by every module, so isolating a city in one swarm
	// also isolates it in the scatter and the other swarms.
	let selectedCity = $state(null);

	// The followed downtown is also the one whose profile is open, and it lives in
	// the address: /core-report?city=toronto. Opening a profile adds a history
	// step, so Back returns to the map; with no city the page opens on the map.
	const validCity = (key) => (key && CITIES.some((c) => c.key === key) ? key : null);
	let urlRead = false;

	$effect(() => {
		if (!browser) return;
		const fromUrl = validCity(page.url.searchParams.get('city'));
		untrack(() => {
			if (selectedCity !== fromUrl) selectedCity = fromUrl;
		});
		urlRead = true;
	});

	$effect(() => {
		const key = selectedCity;
		if (!browser || !urlRead) return;
		untrack(() => {
			if (validCity(page.url.searchParams.get('city')) === key) return;
			const url = new URL(page.url);
			if (key) url.searchParams.set('city', key);
			else url.searchParams.delete('city');
			pushState(url, {});
			// A change made in the profile or the map should show the top of the profile;
			// one made down in the explorer should not move the page.
			tick().then(() => {
				const explore = document.getElementById('explore');
				if (explore && explore.getBoundingClientRect().top > 0)
					document.getElementById('profile-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
			});
		});
	});

	const profileCity = $derived(CITIES.find((c) => c.key === selectedCity) ?? null);
	const caseStudyList = [...CASE_STUDY_CITIES].sort((a, b) => a.name.localeCompare(b.name, 'en-CA'));
	const downtownOptions = [
		{ label: 'Case study downtowns', cities: caseStudyList },
		{
			label: 'Other downtowns',
			cities: CITIES.filter((c) => !CASE_STUDY_KEYS.has(c.key)).sort((a, b) =>
				a.name.localeCompare(b.name, 'en-CA')
			)
		}
	];

	// Core and region dots can be switched off to thin out busy swarms; the
	// choice applies to every swarm, like the followed downtown.
	let kinds = $state({ core: true, region: true });

	// Each chart that filters or colours downtowns has its own "Show" and "Group by":
	// every downtown or just the case study cities, and what colours the dots (and
	// splits the average bars): downtown size or population growth. The map (03)
	// opens coloured by growth, the others by size.
	let swarmScopeKey = $state('case');
	let scatterScopeKey = $state('case');
	let swarmGroupingKey = $state('size');
	let scatterGroupingKey = $state('size');
	let mapGroupingKey = $state('growth');
	let modelGroupingKey = $state('size');

	const groupingFor = (key) => GROUPINGS.find((g) => g.key === key) ?? GROUPINGS[0];
	const swarmGrouping = $derived(groupingFor(swarmGroupingKey));
	const scatterGrouping = $derived(groupingFor(scatterGroupingKey));
	const mapGrouping = $derived(groupingFor(mapGroupingKey));
	const modelGrouping = $derived(groupingFor(modelGroupingKey));

	// The downtowns a chart draws: its scope, plus the followed downtown if that
	// is outside it, so following one never leaves the chart without it.
	function drawn(scopeKey) {
		const scope = SCOPES.find((s) => s.key === scopeKey) ?? SCOPES[0];
		const base = CITIES.filter(scope.includes);
		const followed =
			selectedCity && !base.some((c) => c.key === selectedCity)
				? CITIES.find((c) => c.key === selectedCity)
				: null;
		return followed ? [...base, followed] : base;
	}
	const swarmCities = $derived(drawn(swarmScopeKey));
	const scatterCities = $derived(drawn(scatterScopeKey));

	// The case study cities are drawn as stars everywhere, so they stand out among
	// all the downtowns and are recognisable when shown alone.
	const featured = CASE_STUDY_KEYS;

	// Growth up the side, as module 01's clicks plot it. A downtown with no growth
	// figure (see growthGap) is left off the chart.
	let xMetric = $state('carfree');
	let yMetric = $state('growth');

	const x = $derived(MEASURES.find((m) => m.key === xMetric) ?? MEASURES[0]);
	const y = $derived(MEASURES.find((m) => m.key === yMetric) ?? MEASURES[1]);

	// The scatter compares cores in the latest census only.
	const latestCities = $derived(
		scatterCities.map((city) => ({
			...city,
			downtown: city.now.downtown,
			cma: city.now.cma
		}))
	);

	// 02 compares every downtown on the measures lined up across all of them.
	const matchTable = measureTable(CITIES);

	// 03's map is fitted on every downtown, or on one size group alone. A group
	// needs at least this many downtowns: below it the axes are mostly noise.
	const MIN_FIT = 10;
	const mapFits = [
		{ key: 'all', label: 'All downtowns', cities: CITIES },
		...SIZE_ORDER.map((key) => ({
			key,
			label: SIZE_LABEL[key].replace(' downtown', ''),
			cities: CITIES.filter((city) => SIZE_OF[city.key] === key)
		}))
	].map((fit) => ({
		...fit,
		map: fit.cities.length >= MIN_FIT ? profileMap(fit.cities, { minCities: MIN_FIT }) : null
	}));
	let mapFitKey = $state('all');
	const mapFit = $derived(mapFits.find((fit) => fit.key === mapFitKey) ?? mapFits[0]);
	const mapShown = $derived(new Set(mapFit.cities.map((city) => city.key)));
	// A group with too few downtowns to fit a map stays on the list, greyed out, so
	// it cannot be picked and swap the map for a note.
	const mapFitOptions = mapFits.map(({ key, label, cities, map }) => ({
		key,
		label: map ? label : `${label} (${cities.length})`,
		disabled: !map,
		title: map ? undefined : `Only ${cities.length} downtowns: a map needs at least ${MIN_FIT}`
	}));
	// `profile` (every downtown) is also what each downtown's own page places it on.
	const profile = mapFits[0].map;

	// 04 tests how far a downtown's profile predicts its growth.
	const growthFit = growthModel(CITIES);

	// 01 always reads all the downtowns: the case study
	// cities are too few to rank measures, let alone cut by size. It can also be
	// read within one size group.
	let growthView = $state('all');
	let hideOverlap = $state(true);

	const sizeName = (key) => SIZE_LABEL[key].replace(' downtown', '');
	const viewOptions = [
		{ key: 'all', label: 'All sizes' },
		...SIZE_ORDER.map((key) => ({ key, label: sizeName(key) }))
	];

	const allLinks = growthLinks(measureTable(CITIES));
	const growthCount = CITIES.filter((city) => GROWTH_OF[city.key] != null).length;

	const bySize = SIZE_ORDER.map((key) => {
		const cities = CITIES.filter((city) => SIZE_OF[city.key] === key);
		return {
			key,
			label: sizeName(key),
			color: SIZE_COLOR[key],
			total: cities.length,
			growthN: cities.filter((city) => GROWTH_OF[city.key] != null).length,
			links: growthLinks(measureTable(cities))
		};
	});

	const sizeGroup = $derived(bySize.find((group) => group.key === growthView) ?? null);

	// Clicking a bar plots that measure against growth in 06.
	function plot(xMeasure, yMeasure) {
		xMetric = xMeasure.key;
		yMetric = yMeasure.key;
		document.getElementById('relationship')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	// 05 · Every census measure offers every census variable that has downtown
	// values in at least two census years (commute times, for one, start in 2016).
	const censusThemes = THEMES.map((theme) => ({
		...theme,
		indicators: theme.indicators
			.map((indicator) => ({
				...indicator,
				variables: indicator.variables.filter((v) => yearsWithData(v.get).length > 1)
			}))
			.filter((indicator) => indicator.variables.length)
	})).filter((theme) => theme.indicators.length);

	// Calculated measures (density, car-free commuting…) sit after the census
	// variables as one more row of pills, each its own single-variable indicator.
	const calculatedTheme = {
		key: 'calculated',
		label: 'Calculated',
		indicators: CALCULATED.filter((metric) => yearsWithData(metric.get).length > 1).map(
			(metric) => ({
				key: `calculated--${metric.key}`,
				label: metric.label,
				variables: [
					{ ...metric, key: `calculated--${metric.key}`, title: metric.label, indicator: metric.label }
				]
			})
		)
	};

	const changeThemes = calculatedTheme.indicators.length
		? [...censusThemes, calculatedTheme]
		: censusThemes;

	// "Values are shares of private households by tenure", from the census universe.
	const shareOf = (measure) =>
		(measure.definition?.years.at(-1)?.universe ?? measure.indicator)
			.replace(/^Total\s*-\s*/i, '')
			.toLowerCase();

	let changeIndicatorKey = $state(changeThemes[0]?.indicators[0]?.key ?? '');
	let changeVariableKey = $state('');

	const changeIndicator = $derived.by(() => {
		const indicators = changeThemes.flatMap((t) => t.indicators);
		return indicators.find((i) => i.key === changeIndicatorKey) ?? indicators[0] ?? null;
	});
	const change = $derived(
		changeIndicator?.variables.find((v) => v.key === changeVariableKey) ??
			changeIndicator?.variables[0] ??
			null
	);

	// Keep the variable pills in step when a new indicator lands on its first variable.
	$effect(() => {
		if (change && change.key !== changeVariableKey) changeVariableKey = change.key;
	});

	const selectedName = $derived(CITIES.find((c) => c.key === selectedCity)?.name ?? null);

	// With this many dots, picking a downtown from a list beats hunting for it.
	const followOptions = $derived(
		[...CITIES].sort((a, b) => a.name.localeCompare(b.name, 'en-CA'))
	);
</script>

<svelte:head>
	<title>Canada's Core Report | Measuring Main Streets</title>
	<meta
		name="description"
		content="A visual field guide to {CITIES.length} Canadian downtown cores and the regions around them."
	/>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="core-report">
	<div class="page-inner">
		<header class="masthead">
			<div class="eyebrow">
				<span class="eyebrow-dot"></span>
				Canada's Core Report · a visual field guide
			</div>
			<h2 class="headline">{CITIES.length} downtowns, one national picture</h2>
			<!-- <p class="standfirst">
				Every measure below plots every core at once — no leaderboards, just the shape of the
				data. Each city appears twice: a <b>filled dot for the downtown core</b> and a
				<b>hollow dot for its wider region</b>. Click any city to follow it through all three views.
			</p> -->
		</header>

		<div id="profile-top">
			{#if profileCity}
				<CityProfile
					city={profileCity}
					caseCities={caseStudyList}
					allCities={CITIES}
					options={downtownOptions}
					bind:selectedCity
					onback={() => (selectedCity = null)}
				/>
			{:else}
				<section class="entry module">
					<div class="module-number">Start here</div>
					<h3 class="module-title">Pick a downtown</h3>
					<p class="module-blurb">
						{caseStudyList.length} case study downtowns, each set beside the region around it: who lives
						there, how they are housed, what they do for work and how they get around. Click a pin, or
						choose a downtown below.
					</p>
					<CityMap cities={caseStudyList} bind:selectedCity />
					<div class="city-chips">
						{#each caseStudyList as city (city.key)}
							<button type="button" class="city-chip" onclick={() => (selectedCity = city.key)}>
								{city.name}
							</button>
						{/each}
					</div>
				</section>
			{/if}
		</div>

		<div id="explore" class="explore-head">
			<div class="module-number is-purple">Explore</div>
			<h3 class="module-title">All {CITIES.length} downtowns, side by side</h3>
			<p class="module-blurb">
				A profile sets one downtown beside its region. The modules below put every downtown on the
				same measures, to look for national trends and kinds of downtown.
			</p>
		<div class="legend">
			<label class="follow">
				<span class="legend-title">Follow</span>
				<select bind:value={selectedCity}>
					<option value={null}>A downtown…</option>
					{#each followOptions as city (city.key)}
						<option value={city.key}>{city.name}, {city.province}</option>
					{/each}
				</select>
			</label>
			{#if selectedName}
				<button type="button" class="clear-selection" onclick={() => (selectedCity = null)}>
					Following {selectedName} · clear
				</button>
			{/if}
		</div>

		</div>

		<!-- 00 · The map -->
		<!-- <section class="module">
			<div class="module-number is-purple">00 · The map</div>
			<h3 class="module-title">Fifteen downtown-core boundaries</h3>
			<p class="module-blurb">
				Every filled shape is a downtown's actual boundary, coloured by size group. Click a
				downtown to follow it through every module below.
			</p>

			<CoreMap bind:selectedCity />
		</section> -->

		<!-- 01 · What moves with growth -->
		<section class="module">
			<div class="module-number is-yellow">01 · What moves with growth</div>
			<h3 class="module-title">Which measures track a downtown's growth?</h3>
			<p class="module-blurb">
				Each bar shows how closely one census measure moves with a downtown's population growth
				between {CENSUS_YEARS[0]} and {LATEST_YEAR}, across downtowns. A bar to the right means
				downtowns where that measure is higher tended to grow more; to the left, less. The longer the
				bar, the more consistent the pattern, from −1 to +1. This is Spearman rank correlation, which
				compares how downtowns rank, so a few very large downtowns or runaway growth rates cannot
				drive the result.
			</p>
			<p class="module-blurb">
				Faded bars are too weak to tell from chance for this many downtowns. Measures that are growth
				by another name, such as new construction, are hidden by default because they always rank
				first. A link is a pattern, not proof that one thing causes the other. Click a row to plot it
				against growth in the relationship chart below.
			</p>

			<div class="controls">
				<ChipGroup
					label="Downtowns"
					options={viewOptions}
					bind:selected={growthView}
					accent="var(--brandYellow)"
				/>
			</div>

			{#if growthView === 'all'}
				<p class="view-note">
					{growthCount} of the {CITIES.length} downtowns have a growth figure, so every number here
					rests on at most that many.
				</p>
				<GrowthLinks
					links={allLinks}
					bind:hideOverlap
					onpick={(measure) => plot(measure, MEASURES.find((m) => m.key === GROWTH))}
				/>
			{:else}
				<p class="view-note">
					{sizeGroup.growthN} of the {sizeGroup.total}
					{sizeGroup.label.toLowerCase()} downtowns have a growth figure.
					{#if sizeGroup.growthN < MIN_PAIR}
						That is too few to rank measures. A downtown only has a growth figure when its {CENSUS_YEARS[0]}
						census areas stayed inside the downtown.
					{/if}
				</p>
				{#if sizeGroup.growthN >= MIN_PAIR}
					<GrowthLinks
						links={sizeGroup.links}
						bind:hideOverlap
						onpick={(measure) => plot(measure, MEASURES.find((m) => m.key === GROWTH))}
					/>
				{/if}
			{/if}
		</section>

		<!-- 02 · Downtowns like this one -->
		<section class="module">
			<div class="module-number is-pink">02 · Downtowns like this one</div>
			<h3 class="module-title">Find a downtown's closest matches</h3>
			<p class="module-blurb">
				Downtowns are compared on a set of census measures, each put on a common scale so that
				renters, income and population count equally. The matches are the downtowns with the smallest
				overall gap.
			</p>

			<ViewControls
				groupingKey="size"
				cities={CITIES}
				{featured}
				withScope={false}
				withGrouping={false}
			/>

			<SimilarDowntowns
				cities={CITIES}
				table={matchTable}
				links={allLinks}
				grouping={GROUPINGS[0]}
				bind:selectedCity
			/>
		</section>

		<!-- 03 · A map of downtown character -->
		<section class="module">
			<div class="module-number is-purple">03 · A map of downtown character</div>
			<h3 class="module-title">Where every downtown sits</h3>
			<p class="module-blurb">
				Every downtown placed by how its census profile compares with the others: the closer two dots,
				the more alike the downtowns. {#if mapFit.key === 'all'}All {CITIES.length} downtowns are shown.{:else}Only the {mapFit.cities.length} {mapFit.label.toLowerCase()} downtowns are shown, and the map is fitted on them alone: its axes
				find what differs most among downtowns of this size, so they are not the same as the all-downtown map's.{/if} Click a dot to follow that downtown. Dots are coloured by {mapGrouping.colourBy}
				and sized by population; stars are case study cities.
			</p>

			<div class="fit-row">
				<ChipGroup label="Fit the map on" options={mapFitOptions} bind:selected={mapFitKey} accent="var(--brandPurple, #8a4285)" />
			</div>

			<ViewControls
				bind:groupingKey={mapGroupingKey}
				cities={mapFit.cities}
				{featured}
				withScope={false}
			/>

			{#if mapFit.map}
				<SimilarityMap
					map={mapFit.map}
					shown={mapShown}
					grouping={mapGrouping}
					{featured}
					fitLabel={mapFit.key === 'all' ? null : mapFit.label.toLowerCase()}
					bind:selectedCity
				/>
			{:else}
				<p class="view-note">
					There are only {mapFit.cities.length} {mapFit.label.toLowerCase()} downtowns. A map needs at
					least {MIN_FIT}: with {profile.measures.length} measures to describe so few, its axes would
					mostly be noise.
				</p>
			{/if}
		</section>

		<!-- 04 · What predicts growth -->
		{#if growthFit}
			<section class="module">
				<div class="module-number is-yellow">04 · What predicts growth</div>
				<h3 class="module-title">Can a downtown's profile predict how fast it grew?</h3>
				<p class="module-blurb">
					The map above ignores growth. Here the profile is used to predict it: each downtown's
					growth rank, guessed from its census measures by a model that never saw that downtown's
					growth. The closer a dot is to the dashed diagonal, the better the guess. Dots are
					coloured by {modelGrouping.colourBy} and sized by population; stars are case study cities.
				</p>

				<ViewControls
					bind:groupingKey={modelGroupingKey}
					cities={CITIES}
					{featured}
					withScope={false}
				/>

				<GrowthModelChart
					model={growthFit}
					grouping={modelGrouping}
					{featured}
					bind:selectedCity
					onpick={(measure) => plot(measure, MEASURES.find((m) => m.key === GROWTH))}
				/>
			</section>
		{/if}

		<!-- 05 · Every census measure -->
		{#if change}
			<section class="module">
				<div class="module-head">
					<div>
						<div class="module-number">05 · Every census measure</div>
						<h3 class="module-title">{change.title}: then and now</h3>
					</div>
					<KindToggle bind:kinds />
				</div>
				<p class="module-blurb">
					Every census variable that has figures for more than one census, plus measures calculated from them.
					Press play to watch the dots move between years.
					{#if change.format === 'pct'}Values are shares of {shareOf(change)}.{/if}
				</p>

				<ViewControls
					bind:scopeKey={swarmScopeKey}
					bind:groupingKey={swarmGroupingKey}
					cities={swarmCities}
					{featured}
				/>

				<div class="controls is-stacked">
					<div class="theme-groups">
						{#each changeThemes as theme (theme.key)}
							<ChipGroup
								label={theme.label}
								options={theme.indicators.map((i) => ({ key: i.key, label: i.label }))}
								bind:selected={changeIndicatorKey}
							/>
						{/each}
					</div>
					{#if changeIndicator.variables.length > 1}
						<ChipGroup
							options={changeIndicator.variables.map((v) => ({ key: v.key, label: v.label }))}
							bind:selected={changeVariableKey}
							accent="#d7a9d2"
						/>
					{/if}
				</div>

				<MeasureInfo measure={change} />

				<TimeSwarm
					measure={change}
					cities={swarmCities}
					grouping={swarmGrouping}
					{featured}
					averageCities={CITIES}
					{kinds}
					compareCities={CASE_STUDY_CITIES}
					bind:selectedCity
				/>
			</section>
		{/if}

		<!-- 06 · The relationship -->
		<section class="module" id="relationship">
			<div class="module-number is-green">06 · The relationship</div>
			<h3 class="module-title">{y.label} against {x.label.toLowerCase()}</h3>
			<p class="module-blurb">
				Each bubble is a downtown core in {LATEST_YEAR}, sized by population and coloured
				by {scatterGrouping.colourBy}. Choose any two measures for the axes, from the headline measures to every census variable,
				to hunt for relationships across the {scatterCities.length} cores.
			</p>

			<ViewControls
				bind:scopeKey={scatterScopeKey}
				bind:groupingKey={scatterGroupingKey}
				cities={scatterCities}
				{featured}
			/>

			<div class="controls is-stacked">
				<MeasurePicker
					label="Horizontal"
					groups={MEASURE_GROUPS}
					bind:selected={xMetric}
					accent="var(--brandDarkGreen)"
				/>
				<MeasurePicker
					label="Vertical"
					groups={MEASURE_GROUPS}
					bind:selected={yMetric}
					accent="var(--brandDarkGreen)"
				/>
			</div>

			<div class="measure-pair">
				<MeasureInfo measure={x} prefix="Horizontal" />
				<MeasureInfo measure={y} prefix="Vertical" />
			</div>

			<CoreScatter
				cities={latestCities}
				xMetric={x}
				yMetric={y}
				grouping={scatterGrouping}
				{featured}
				bind:selectedCity
			/>
		</section>

		<p class="source">
			Source: Statistics Canada, {new Intl.ListFormat('en-CA').format(CENSUS_YEARS.filter((y) => !ESTIMATE_YEARS.includes(y)).map(String))}
			Censuses, and {ESTIMATE_YEARS.join(', ')} estimates (via CUI <span class="mono">sdsc-data</span>). {CITIES.length} downtowns are covered. Positions encode
			values, not rank — the report never scores cities against each other.
		</p>
		<p class="source">
			* A name ending in * (for a downtown or its region) has figures that need looking into:
			{CITIES.filter((c) => c.name !== c.baseName).length} downtowns and
			{new Set(CITIES.filter((c) => c.cmaName?.endsWith('*')).map((c) => c.cmaKey)).size} regions, mostly
			{ESTIMATE_YEARS.join(', ')} estimates with far more dwellings than the last census, as if they covered more
			than the downtown. They are shown as given, not removed, and can stretch a chart's axis; a
			downtown's profile says what is odd about it.
		</p>
	</div>
</div>

<style>
	.core-report {
		/* Dark surface tokens for this explorer, built out of the site's brand blue. */
		--core-surface: #04314a;
		--core-line: #0d445f;
		--core-grid: #082e44;
		--core-text: #eaf4f9;
		--core-text-soft: #cfe3ee;
		--core-text-body: #a9c7d6;
		--core-text-muted: #6f93a4;
		--core-text-faint: #5f8296;

		background: var(--brandDarkBlue);
		color: var(--core-text);
		min-height: 100vh;
		padding: 0 0 5.5rem;
		overflow-x: hidden;
	}

	.page-inner {
		max-width: 1200px;
		margin: 0 auto;
		padding: 0 3rem;
	}

	.masthead {
		padding: 3.5rem 0 1.625rem;
	}

	.eyebrow {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		margin-bottom: 1.25rem;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--brandLightBlue);
	}

	.eyebrow-dot {
		width: 13px;
		height: 13px;
		border-radius: 50%;
		background: var(--brandLightBlue);
	}

	.headline {
		font-family: Gelasio, serif;
		font-weight: 600;
		font-size: clamp(2.375rem, 6vw, 4.25rem);
		line-height: 1.03;
		letter-spacing: -0.015em;
		margin: 0 0 1.25rem;
		max-width: 16ch;
		color: #fff;
	}

	.standfirst {
		font-size: 1.0625rem;
		line-height: 1.6;
		color: var(--core-text-body);
		max-width: 64ch;
		margin: 0;
	}

	.standfirst b {
		color: #fff;
	}

	.legend {
		padding: 0 0 1.875rem;
		display: flex;
		gap: 1.125rem;
		flex-wrap: wrap;
		align-items: center;
	}

	.legend-title {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--core-text-muted);
	}

	.follow {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
	}

	.follow select {
		font-family: Inter, sans-serif;
		font-weight: 600;
		font-size: 0.78rem;
		color: var(--core-text-soft);
		background: #022a3f;
		border: 1px solid var(--core-line);
		border-radius: 999px;
		padding: 0.35rem 0.75rem;
		max-width: 14rem;
		cursor: pointer;
	}

	.clear-selection {
		border: 1px solid var(--brandYellow);
		background: transparent;
		color: var(--brandYellow);
		font-family: Inter, sans-serif;
		font-weight: 600;
		font-size: 0.75rem;
		padding: 0.35rem 0.75rem;
		border-radius: 999px;
		cursor: pointer;
		transition: 0.18s;
	}

	.clear-selection:hover {
		background: var(--brandYellow);
		color: var(--brandDarkBlue);
	}

	.explore-head {
		margin: 3.5rem 0 1.5rem;
		padding-top: 2.25rem;
		border-top: 1px solid var(--core-line);
	}

	.city-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 1rem;
	}

	.city-chip {
		padding: 0.35rem 0.8rem;
		border: 1px solid var(--core-line);
		border-radius: 999px;
		background: transparent;
		font-family: Inter, sans-serif;
		font-size: 0.78rem;
		font-weight: 600;
		color: var(--core-text-soft);
		cursor: pointer;
		transition: 0.15s;
	}

	.city-chip:hover,
	.city-chip:focus-visible {
		border-color: var(--brandLightBlue);
		color: #fff;
		outline: none;
	}

	.module {
		margin: 0 0 1.625rem;
		background: var(--core-surface);
		border: 1px solid var(--core-line);
		border-radius: 1.375rem;
		padding: 1.875rem 2.125rem 2.25rem;
	}

	.measure-pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
		gap: 0 1rem;
	}

	.module-head {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 1.25rem;
		flex-wrap: wrap;
	}

	.module-number {
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--brandLightBlue);
		margin-bottom: 0.5rem;
	}

	.module-number.is-green {
		color: var(--brandDarkGreen);
	}

	.module-number.is-yellow {
		color: var(--brandYellow);
	}

	.module-number.is-pink {
		color: var(--brandPink);
	}

	.module-number.is-purple {
		color: var(--brandPurple);
	}

	.module-title {
		font-family: Gelasio, serif;
		font-weight: 600;
		font-size: 1.875rem;
		margin: 0;
		color: #fff;
		line-height: 1.1;
	}

	.module-blurb {
		font-size: 0.9rem;
		line-height: 1.55;
		color: var(--core-text-body);
		max-width: 74ch;
		margin: 0.5rem 0 1.125rem;
	}

	.fit-row {
		margin: 0 0 0.75rem;
	}
	.view-note {
		margin: 0 0 1rem;
		max-width: 74ch;
		font-size: 0.8rem;
		line-height: 1.5;
		color: var(--core-text-muted);
	}

	.controls {
		display: flex;
		gap: 1.25rem;
		flex-wrap: wrap;
		margin-bottom: 1.625rem;
	}

	.controls.is-stacked {
		flex-direction: column;
		gap: 0.75rem;
	}

	.theme-groups {
		display: flex;
		flex-direction: column;
		gap: 0.375rem;
	}

	.source {
		padding: 1.625rem 0 0;
		font-size: 0.75rem;
		color: var(--core-text-faint);
		line-height: 1.6;
	}

	.mono {
		font-family: ui-monospace, monospace;
	}

	@media (max-width: 767px) {
		.page-inner {
			padding: 0 1.25rem;
		}

		.masthead {
			padding: 2.25rem 0 1.25rem;
		}

		.module {
			border-radius: 1rem;
			padding: 1.25rem 1rem 1.5rem;
		}

		.module-title {
			font-size: 1.375rem;
		}
	}
</style>
