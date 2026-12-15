// Shared vocabulary for the Core Report trends explorer: downtown-size
// colouring, the measures that can be plotted, value formatting, and the
// beeswarm packer the swarm modules share.

import {
	CENSUS_YEARS,
	CITIES,
	LATEST_YEAR,
	THEMES,
	defineMeasure,
	variableKey
} from './coreCensus.js';

const isValue = (v) => v != null && Number.isFinite(v);

/**
 * Reads a census count (or average, for income) off a profile. The reader
 * carries its census definition, for the "what this measures" panels.
 */
const count = (indicator, variable) =>
	Object.assign((profile) => profile?.[variableKey(indicator, variable)]?.value ?? null, {
		definition: defineMeasure(indicator, [variable]),
		sources: [variableKey(indicator, variable)]
	});

/**
 * Reads a census share (0-100) off a profile, adding several variables of the
 * same indicator together (they share a denominator). Missing if any part is.
 */
const share = (indicator, ...variables) =>
	Object.assign(
		(profile) => {
			const parts = variables.map((v) => profile?.[variableKey(indicator, v)]?.percent);
			return parts.every(isValue) ? parts.reduce((a, b) => a + b, 0) : null;
		},
		{
			definition: defineMeasure(indicator, variables),
			// A share of a single variable duplicates that variable's own entry.
			sources: variables.length === 1 ? [variableKey(indicator, variables[0])] : []
		}
	);

export const population = count('Population', 'Population');

export const SIZE_ORDER = ['small', 'medium', 'large', 'veryLarge'];

export const SIZE_COLOR = {
	small: 'var(--brandLightBlue)',
	medium: 'var(--brandOrange)',
	large: 'var(--brandPink)',
	veryLarge: 'var(--brandGreen)'
};

export const SIZE_LABEL = {
	small: 'Small downtown',
	medium: 'Medium downtown',
	large: 'Large downtown',
	veryLarge: 'Very large downtown'
};

// Downtown residents (latest census) at which each larger group starts. The
// breaks are half-decades (10^3.5, 10^4, 10^4.5, rounded), evenly spaced on a
// log scale: downtowns run from a couple of thousand residents to over 100,000, and a
// linear split would lump nearly all of them into "small". Fixed breaks keep a
// downtown's group stable as more downtowns are added.
const SIZE_BREAKS = [3000, 10000, 30000];

const SIZE_RANGE = {
	small: `under ${SIZE_BREAKS[0].toLocaleString('en-CA')}`,
	medium: `${SIZE_BREAKS[0].toLocaleString('en-CA')}–${SIZE_BREAKS[1].toLocaleString('en-CA')}`,
	large: `${SIZE_BREAKS[1].toLocaleString('en-CA')}–${SIZE_BREAKS[2].toLocaleString('en-CA')}`,
	veryLarge: `${SIZE_BREAKS[2].toLocaleString('en-CA')}+`
};

function sizeOf(city) {
	const residents = population(city.now.downtown);
	if (residents == null) return null;
	return SIZE_ORDER[SIZE_BREAKS.filter((b) => residents >= b).length];
}

export const SIZE_OF = Object.fromEntries(CITIES.map((city) => [city.key, sizeOf(city)]));

export const SIZE_LEGEND = SIZE_ORDER.map((key) => ({
	key,
	label: SIZE_LABEL[key],
	range: SIZE_RANGE[key],
	color: SIZE_COLOR[key]
}));

// Fallback for a city without a group, so its dot still draws.
const FALLBACK_COLOR = '#7d97a5';

/**
 * The case study cities: the first fifteen downtowns the report covered, plus
 * Wood Buffalo, Prince George, Charlottetown, Whitehorse and North Bay. The
 * explorer can show these alone or all downtowns. Vancouver is not in the
 * current census files, so it has no row (CASE_STUDY_CITIES skips it).
 */
export const CASE_STUDY_KEYS = new Set([
	'stjohns',
	'halifax',
	'moncton',
	'montreal',
	'ottawa',
	'gatineau',
	'toronto',
	'hamilton',
	'london',
	'winnipeg',
	'saskatoon',
	'lethbridge',
	'calgary',
	'edmonton',
	'vancouver',
	'woodbuffalo',
	'princegeorge',
	'charlottetown',
	'whitehorse',
	'northbay'
]);

/** The case study cities' rows, whichever downtowns are on show. */
export const CASE_STUDY_CITIES = CITIES.filter((city) => CASE_STUDY_KEYS.has(city.key));

/**
 * A five-pointed star as SVG polygon points in a 24 × 24 box, the mark for a
 * case study city wherever dots are drawn.
 */
export const STAR_POINTS = Array.from({ length: 10 }, (_, i) => {
	const radius = i % 2 ? 4.9 : 11.6;
	const angle = (Math.PI / 5) * i - Math.PI / 2;
	return `${(12 + radius * Math.cos(angle)).toFixed(2)},${(12.6 + radius * Math.sin(angle)).toFixed(2)}`;
}).join(' ');

export const SCOPES = [
	{ key: 'all', label: 'All downtowns', includes: () => true },
	{ key: 'case', label: 'Case study cities', includes: (city) => CASE_STUDY_KEYS.has(city.key) }
];

// Growth is the change in downtown residents between the first census with
// usable downtown figures and the latest. A downtown whose earliest census
// areas spilled past its boundary has no first figure, so no growth.
export const BASE_YEAR = CENSUS_YEARS[0];

export const growth = count('Growth', 'Population growth');

/** Population change in the downtown, in percent, from the first census to the latest. */
export const GROWTH_OF = Object.fromEntries(
	CITIES.map((city) => [city.key, growth(city.now.downtown)])
);

// Percent change at which each faster group starts. The bands split the
// downtowns with figures roughly evenly, and read naturally: shrinking, then
// up to 15% (under 1% a year), up to 40%, and beyond.
const GROWTH_BREAKS = [0, 15, 40];

export const GROWTH_LEGEND = [
	{ key: 'shrinking', label: 'Shrinking', range: 'below 0%', color: 'var(--brandPink)' },
	{
		key: 'slow',
		label: 'Slow growth',
		range: `0–${GROWTH_BREAKS[1]}%`,
		color: 'var(--brandLightBlue)'
	},
	{
		key: 'moderate',
		label: 'Moderate growth',
		range: `${GROWTH_BREAKS[1]}–${GROWTH_BREAKS[2]}%`,
		color: 'var(--brandDarkGreen)'
	},
	{
		key: 'fast',
		label: 'Fast growth',
		range: `${GROWTH_BREAKS[2]}%+`,
		color: 'var(--brandOrange)'
	},
	{ key: 'unknown', label: 'No growth figure', range: '', color: FALLBACK_COLOR }
];

const growthGroupOfValue = (growth) =>
	growth == null ? 'unknown' : GROWTH_LEGEND[GROWTH_BREAKS.filter((b) => growth >= b).length].key;

function growthGroupOf(city) {
	return growthGroupOfValue(GROWTH_OF[city.key]);
}

/**
 * Population change in each region (by region key), first census to latest, in
 * percent: the same measure as a downtown's growth, so the same colours apply.
 * A region without figures for both years has none.
 */
export const REGION_GROWTH_OF = new Map();
for (const city of CITIES) {
	if (!city.cmaKey || REGION_GROWTH_OF.has(city.cmaKey)) continue;
	const before = population(city.cma[BASE_YEAR]);
	const after = population(city.cma[LATEST_YEAR]);
	const usable = city.cmaYears.includes(BASE_YEAR) && city.cmaYears.includes(LATEST_YEAR) && before > 0 && after != null;
	REGION_GROWTH_OF.set(city.cmaKey, usable ? (after / before - 1) * 100 : null);
}

/**
 * The colour of a region's dot under a grouping, and its growth. Regions have
 * no size group, so only the growth grouping colours them; under any other the
 * colour is null and they are drawn in a neutral tone.
 */
export function regionColor(grouping, cmaKey) {
	if (grouping?.key !== 'growth') return null;
	const key = growthGroupOfValue(REGION_GROWTH_OF.get(cmaKey));
	return GROWTH_LEGEND.find((g) => g.key === key)?.color ?? null;
}

/**
 * Ways to colour and average the downtowns. `of` maps a city key to its group
 * key; `groups` lists the groups in display order.
 */
export const GROUPINGS = [
	{
		key: 'size',
		label: 'Size',
		title: 'Coloured by downtown residents',
		colourBy: 'downtown size',
		groups: SIZE_LEGEND,
		of: SIZE_OF
	},
	{
		key: 'growth',
		label: 'Growth',
		title: `Coloured by downtown growth, ${BASE_YEAR}–${LATEST_YEAR}`,
		colourBy: `population growth since ${BASE_YEAR}`,
		groups: GROWTH_LEGEND,
		of: Object.fromEntries(CITIES.map((city) => [city.key, growthGroupOf(city)]))
	}
];

/** The colour a city's dot takes under a grouping. */
export function groupColor(grouping, cityKey) {
	return grouping.groups.find((g) => g.key === grouping.of[cityKey])?.color ?? FALLBACK_COLOR;
}

/** Formats a value for display. `null`/`NaN` render as an em dash. */
export function format(value, kind) {
	if (value == null || isNaN(value)) return '—';
	if (kind === 'money') return '$' + Math.round(value).toLocaleString('en-CA');
	if (kind === 'int') return Math.round(value).toLocaleString('en-CA');
	if (kind === 'pct') return value.toFixed(1) + '%';
	if (kind === 'change') return (value > 0 ? '+' : '') + value.toFixed(1) + '%';
	if (kind === 'dec') return value.toFixed(1);
	return String(value);
}

/**
 * The headline measures offered first in the relationship chart, each read
 * off one census-year profile. Shares are of the indicator's total
 * (households, dwellings, commuters, people).
 */
export const METRICS = [
	{
		key: 'growth',
		label: 'Population growth',
		note: `Change in downtown residents from the ${BASE_YEAR} Census to the ${LATEST_YEAR} estimate. A downtown whose ${BASE_YEAR} census areas spilled past its boundary, or whose ${LATEST_YEAR} estimate covers the wrong area, has no figure.`,
		get: growth,
		definition: defineMeasure('Population', ['Population']),
		format: 'change',
		scale: 'lin',
		zeroFloor: false
	},
	{
		key: 'population',
		label: 'Population',
		get: population,
		format: 'int',
		scale: 'log',
		zeroFloor: false
	},
	{
		key: 'income',
		label: 'Employment income',
		get: count('Employment Income', 'Average Employment Income FTFY'),
		format: 'money',
		scale: 'lin',
		zeroFloor: false,
		nominalDollars: true
	},
	{ key: 'rented', label: 'Renters', get: share('Dwelling Tenure', 'Renter') },
	{
		key: 'carfree',
		calculated: true,
		label: 'Car-free commuting',
		get: share('Commute Mode', 'Public Transit', 'Walk', 'Bike')
	},
	{
		key: 'diversity',
		label: 'Visible minority',
		get: share('Visible Minority', 'Visible Minorities')
	},
	{
		key: 'recentImmigrants',
		label: 'Recent immigrants',
		note: 'Immigrated in the five years before the census.',
		get: share('Recent Immigration and NPR', 'Recent Immigrant last 5 years')
	},
	{
		key: 'movers',
		calculated: true,
		label: 'Moved in last 5 years',
		get: share('Mobility', 'Non migrants', 'Internal migrants', 'External migrants')
	},
	{
		key: 'youngAdults',
		calculated: true,
		label: 'Aged 25 to 34',
		get: share('Age', 'Age 25 to 29', 'Age 30 to 34')
	},
	{
		key: 'children',
		calculated: true,
		label: 'Children under 15',
		note: 'Residents aged 0 to 14, as a share of everyone living in the core.',
		get: share('Age', 'Age 0 to 4', 'Age 5 to 9', 'Age 10 to 14')
	},
	{
		key: 'onePerson',
		label: 'One-person households',
		get: share('Household Size', 'Household Size: 1 person')
	},
	{
		key: 'apartments',
		calculated: true,
		label: 'Apartments',
		get: share(
			'Dwelling Type',
			'Apartment in a building that has fewer than five storeys',
			'Apartment in a building that has five or more storeys'
		)
	},
	{
		key: 'newbuild',
		calculated: true,
		label: 'Built in last 10 years',
		note: 'Homes built in the ten years before the census: the last five years plus the five before.',
		get: share('Dwelling Construction', 'Built in previous 5 years', 'Built 6 to 10 years earlier')
	}
].map((metric) => ({
	format: 'pct',
	scale: 'lin',
	zeroFloor: true,
	definition: metric.get.definition,
	...metric
}));

/**
 * The headline measures that are worked out from census data rather than read
 * off as one variable: the shares that add several variables together. Module 06's picker offers these alongside
 * the census variables.
 */
export const CALCULATED = METRICS.filter((metric) => metric.calculated);

/**
 * Every measure the relationship scatter can plot, in groups for its pickers:
 * the headline measures above, then every other census variable with downtown
 * values in the latest census, under its indicator. A census variable that a
 * headline measure already reads on its own is left out of its own group.
 */
const headlineSources = new Set(METRICS.flatMap((metric) => metric.get.sources ?? []));

const hasLatestValues = (get) => CITIES.some((city) => get(city.now.downtown) != null);

/** "Commute Mode: Car", but not "Age: Age 25 to 29". */
function fullLabel(variable) {
	return variable.label.toLowerCase().includes(variable.indicator.toLowerCase())
		? variable.label
		: `${variable.indicator}: ${variable.label}`;
}

export const MEASURE_GROUPS = [
	{ key: 'headline', label: 'Headline measures', measures: METRICS },
	...THEMES.flatMap((theme) =>
		theme.indicators.map((indicator) => ({
			key: indicator.key,
			label: `${theme.label} · ${indicator.label}`,
			measures: indicator.variables
				.filter(
					(v) => !headlineSources.has(variableKey(v.indicator, v.variableName)) && hasLatestValues(v.get)
				)
				.map((v) => ({ ...v, short: v.label, label: fullLabel(v) }))
		}))
	)
].filter((group) => group.measures.length);

/** All the scatter's measures, flat. */
export const MEASURES = MEASURE_GROUPS.flatMap((group) => group.measures);

export const SCALES = {
	lin: { to: (v) => v, from: (t) => t },
	sqrt: { to: (v) => Math.sqrt(Math.max(v, 0)), from: (t) => t * t },
	log: { to: (v) => Math.log10(Math.max(v, 1)), from: (t) => Math.pow(10, t) }
};

/**
 * Ticks for a log axis at 1, 3, 10, 30, 100… within [lo, hi] — the steps a
 * reader can place at a glance, and the same steps as the size groups.
 * Returns null when fewer than two fall inside, so the caller can fall back.
 */
export function logTicks(lo, hi) {
	const ticks = [];
	for (let exp = Math.floor(Math.log10(Math.max(lo, 1))); 10 ** exp <= hi; exp++) {
		for (const step of [1, 3]) {
			const tick = step * 10 ** exp;
			if (tick >= lo && tick <= hi) ticks.push(tick);
		}
	}
	return ticks.length >= 2 ? ticks : null;
}

/**
 * Packs one dot per downtown core and one per region along a horizontal value
 * axis, nudging collisions up and down so nothing overlaps. Downtowns sharing a
 * region (Toronto, Mississauga, Brampton…) share its one dot, so identical
 * region values never stack up as false clusters. Positions are laid out in the
 * measured pixel width of the container so the swarm stays legible on any
 * screen — values are encoded by position, never by rank. Missing values are
 * left off the swarm rather than drawn at zero.
 *
 * Dot `y` is relative to the swarm's centre line; `extent` is how far the
 * swarm reaches above or below it, so the caller can size the plot to fit.
 *
 * @param {object} options
 * @param {any[]} options.cities        rows carrying `downtown` and `cma`, which `value` reads
 * @param {(m: any) => number} options.value  reads the measure off a core/region profile
 * @param {number} options.width        measured pixel width of the plot area
 * @param {'lin'|'sqrt'|'log'} [options.scale] axis transform
 * @param {boolean} [options.zeroFloor] anchor the axis at zero (used for % shares)
 * @param {[number, number]} [options.domain] fixed axis range, so animated frames share one axis
 * @param {(m: any) => number} [options.compare] reads a comparison value (e.g. an earlier
 *        census year); each dot then carries `compareX`
 * @param {{ core: boolean, region: boolean }} [options.kinds] which kinds of dot to draw
 * @param {typeof GROUPINGS[number]} [options.grouping] how dots are coloured and averaged
 * @param {any[] | null} [options.averageCities] the downtowns the averages are taken over,
 *        when that is more than the ones drawn (defaults to `cities`)
 * @param {Set<string> | null} [options.featured] case study city keys; each dot carries
 *        `featured` and is drawn as a star (a shared region is featured if any of its
 *        downtowns is)
 */
export function packSwarm({
	cities,
	value,
	width,
	scale = 'lin',
	zeroFloor = false,
	domain = null,
	compare = null,
	kinds = { core: true, region: true },
	grouping = GROUPINGS[0],
	featured = null,
	averageCities = null
}) {
	const padLeft = 48;
	const padRight = 48;
	const inner = Math.max(width - padLeft - padRight, 1);

	const items = [];
	const regions = new Map();
	for (const city of cities) {
		const groupKey = grouping.of[city.key];
		const group = grouping.groups.find((g) => g.key === groupKey);
		const color = group?.color ?? FALLBACK_COLOR;
		const coreValue = kinds.core ? value(city.downtown) : null;
		if (isValue(coreValue)) {
			items.push({
				order: items.length,
				key: `core-${city.key}`,
				cityKeys: [city.key],
				name: city.name,
				groupLabel: group?.label ?? null,
				color,
				kind: 'core',
				value: coreValue,
				compareValue: compare ? compare(city.downtown) : null
			});
		}

		// A shared region takes the colour of the first downtown listed in it.
		const shared = regions.get(city.cmaKey);
		if (shared) {
			shared.cityKeys.push(city.key);
			continue;
		}
		const regionValue = kinds.region && city.cmaKey ? value(city.cma) : null;
		if (!isValue(regionValue)) continue;
		const region = {
			order: items.length,
			key: `region-${city.cmaKey}`,
			cityKeys: [city.key],
			name: city.cmaName ?? city.name,
			color,
			kind: 'region',
			value: regionValue,
			compareValue: compare ? compare(city.cma) : null
		};
		regions.set(city.cmaKey, region);
		items.push(region);
	}

	for (const item of items)
		item.featured = !!featured && item.cityKeys.some((k) => featured.has(k));

	const values = domain ?? items.map((d) => d.value);
	const lo = zeroFloor ? 0 : values.length ? Math.min(...values) : 0;
	const hi = values.length ? Math.max(...values) * (zeroFloor ? 1.02 : 1) || 1 : 1;
	const { to, from } = SCALES[scale] ?? SCALES.lin;
	const tLo = to(lo);
	const span = to(hi) - tLo || 1;
	const toX = (v) => padLeft + ((to(v) - tLo) / span) * inner;

	// Collision packing: walk left to right, offsetting each dot alternately above
	// and below the centre line until it clears everything already placed.
	// Hundreds of dots need smaller marks to stay a swarm rather than a wall.
	const crowded = items.length > 80;
	const radius = width < 640 ? (crowded ? 3 : 7) : crowded ? 4.5 : 10;
	const gap = 2 * radius + 1;
	const placed = [];
	let extent = radius;
	for (const item of [...items].sort((a, b) => a.value - b.value)) {
		const x = toX(item.value);
		const left = x - radius;
		const right = x + radius;
		// Placed dots run left to right, so only those reaching past `left` can touch.
		const near = placed.filter((p) => p.right >= left);
		let y = 0;
		let step = 0;
		while (near.some((p) => Math.abs(p.y - y) < gap)) {
			step++;
			y = (step % 2 ? -1 : 1) * Math.ceil(step / 2) * gap;
		}
		extent = Math.max(extent, Math.abs(y) + radius);
		const compareX = isValue(item.compareValue) ? toX(item.compareValue) : null;
		placed.push({ ...item, x, y, left, right, radius, compareX });
	}

	const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
	// Averages cover the full group even when only some downtowns are drawn.
	const averaged = averageCities ?? cities;
	const average = mean(averaged.map((c) => value(c.downtown)).filter(isValue));
	const compareAverage = compare
		? mean(averaged.map((c) => compare(c.downtown)).filter(isValue))
		: null;

	// The core average within each group, so groups can be read against each other.
	const groupAverages = grouping.groups
		.map((group) => {
			const values = averaged
				.filter((c) => grouping.of[c.key] === group.key)
				.map((c) => value(c.downtown))
				.filter(isValue);
			const groupAverage = mean(values);
			return {
				key: group.key,
				label: group.label,
				color: group.color,
				count: values.length,
				average: groupAverage,
				x: groupAverage == null ? null : toX(groupAverage)
			};
		})
		.filter((group) => group.count > 0);

	// Linear ticks are rounded to as few significant figures as keep them
	// distinct (9,253 → 9,300), then placed at their rounded value so they stay
	// truthful; log axes step 1, 3, 10, 30…
	let tickValues = scale === 'log' ? logTicks(lo, hi) : null;
	if (!tickValues) {
		const rawTicks = [0, 1, 2, 3, 4].map((i) => from(tLo + (i / 4) * span));
		tickValues = rawTicks;
		for (let digits = 2; digits <= 6; digits++) {
			const rounded = rawTicks.map((v) => Number(v.toPrecision(digits)));
			if (new Set(rounded).size === rounded.length) {
				tickValues = rounded;
				break;
			}
		}
	}
	const ticks = tickValues.map((tickValue) => ({ x: toX(tickValue), value: tickValue }));

	return {
		// Back in input order, so the dots render in the same DOM order every time.
		// Reordering keyed elements re-inserts them, and a re-inserted element
		// drops its CSS transition: dots would jump between years, not glide.
		dots: placed.sort((a, b) => a.order - b.order),
		extent,
		ticks,
		average,
		averageX: average == null ? null : toX(average),
		compareAverage,
		compareAverageX: compareAverage == null ? null : toX(compareAverage),
		groupAverages
	};
}

/**
 * Pearson correlation between two equal-length series, or `null` when either
 * series is flat. Used to tell the reader how strong a scatter pairing is.
 */
export function correlation(xs, ys) {
	const n = xs.length;
	if (n < 3) return null;
	const meanX = xs.reduce((a, b) => a + b, 0) / n;
	const meanY = ys.reduce((a, b) => a + b, 0) / n;
	let sxy = 0;
	let sxx = 0;
	let syy = 0;
	for (let i = 0; i < n; i++) {
		const dx = xs[i] - meanX;
		const dy = ys[i] - meanY;
		sxy += dx * dy;
		sxx += dx * dx;
		syy += dy * dy;
	}
	if (sxx === 0 || syy === 0) return null;
	return sxy / Math.sqrt(sxx * syy);
}

/** Ranks 1…n, with tied values sharing the average of the ranks they span. */
export function ranks(values) {
	const order = Array.from(values.keys()).sort((a, b) => values[a] - values[b]);
	const out = new Array(values.length);
	for (let i = 0; i < order.length; ) {
		let j = i;
		while (j + 1 < order.length && values[order[j + 1]] === values[order[i]]) j++;
		const rank = (i + j) / 2 + 1;
		for (let k = i; k <= j; k++) out[order[k]] = rank;
		i = j + 1;
	}
	return out;
}

/**
 * Spearman rank correlation: Pearson's r on the ranks. It asks "when one goes
 * up, does the other tend to?" without caring how far, so a handful of huge
 * downtowns or runaway growth rates can't drive the answer.
 */
export function spearman(xs, ys) {
	return xs.length < 3 ? null : correlation(ranks(xs), ranks(ys));
}

/** Plain-language reading of a correlation coefficient. */
export function correlationLabel(r) {
	if (r == null) return 'No relationship to read';
	const strength = Math.abs(r);
	const direction = r > 0 ? 'positive' : 'negative';
	if (strength >= 0.7) return `Strong ${direction} relationship`;
	if (strength >= 0.4) return `Moderate ${direction} relationship`;
	if (strength >= 0.2) return `Weak ${direction} relationship`;
	return 'Little to no relationship';
}
