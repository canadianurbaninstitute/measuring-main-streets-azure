// What a downtown's profile page shows, and the plain-language lines that go
// with it. Everything here is read off the census values already loaded: each
// downtown core is set beside its region (the census metropolitan area it sits
// in), chapter by chapter.
//
//  - CITY_COORDS    where each case study downtown is, for the map
//  - CHAPTERS       the four themed chapters: stat tiles, stacked bars, dumbbells
//  - chapterText    a headline and a sentence for each chapter, from the numbers

import { CENSUS_YEARS, LAST_CENSUS_YEAR, LATEST_YEAR, THEMES, flagNotes, variableKey } from './coreCensus.js';
import { METRICS, format } from './coreMetrics.js';

/** Approximate centre of each case study downtown, as [longitude, latitude]. */
export const CITY_COORDS = {
	stjohns: [-52.7126, 47.5615],
	halifax: [-63.5752, 44.6488],
	moncton: [-64.7782, 46.0878],
	montreal: [-73.5673, 45.5017],
	ottawa: [-75.6972, 45.4215],
	gatineau: [-75.7013, 45.4765],
	toronto: [-79.3832, 43.6532],
	hamilton: [-79.8711, 43.2557],
	london: [-81.2453, 42.9849],
	winnipeg: [-97.1384, 49.8951],
	saskatoon: [-106.67, 52.1332],
	lethbridge: [-112.8418, 49.6935],
	calgary: [-114.0719, 51.0447],
	edmonton: [-113.4938, 53.5461],
	vancouver: [-123.1207, 49.2827],
	woodbuffalo: [-111.3803, 56.7265],
	princegeorge: [-122.7497, 53.9171],
	charlottetown: [-63.1311, 46.2382],
	whitehorse: [-135.0568, 60.7212],
	northbay: [-79.4608, 46.3091]
};

// ---- Map colours -------------------------------------------------------------

// Low to high: deep blue, brand blue, near-white, readable on the dark map.
const STOPS = [
	[22, 92, 135],
	[0, 173, 242],
	[238, 250, 255]
];

/** The colour for a value a fraction `t` (0 to 1) of the way from lowest to highest. */
export const ramp = (t) => {
	const [a, b, k] = t < 0.5 ? [STOPS[0], STOPS[1], t / 0.5] : [STOPS[1], STOPS[2], (t - 0.5) / 0.5];
	const c = a.map((v, i) => Math.round(v + (b[i] - v) * k));
	return `rgb(${c[0]},${c[1]},${c[2]})`;
};

export const RAMP_GRADIENT = `linear-gradient(90deg, ${ramp(0)}, ${ramp(0.5)}, ${ramp(1)})`;

// ---- Reading values -------------------------------------------------------

// Every census variable, found by its indicator and plain label. A wrong name
// fails here, when the page loads, instead of showing a blank.
const variables = new Map();
for (const theme of THEMES)
	for (const indicator of theme.indicators)
		for (const variable of indicator.variables)
			variables.set(`${indicator.label}|${variable.label}`, variable.get);

const read = (indicator, label) => {
	const get = variables.get(`${indicator}|${label}`);
	if (!get) throw new Error(`Core Report profile: no census variable "${indicator}: ${label}"`);
	return get;
};

const isValue = (v) => v != null && Number.isFinite(v);

/** Adds several variables that share a denominator; missing if any part is. */
const sum =
	(...getters) =>
	(profile) => {
		const parts = getters.map((get) => get(profile));
		return parts.every(isValue) ? parts.reduce((a, b) => a + b, 0) : null;
	};

/** What is left of 100 after the named parts: the people or homes not counted by them. */
const rest =
	(...getters) =>
	(profile) => {
		const total = sum(...getters)(profile);
		return isValue(total) ? Math.max(0, 100 - total) : null;
	};

const metric = (key) => METRICS.find((m) => m.key === key).get;

// ---- Colours ---------------------------------------------------------------

const PALETTE = ['#00adf2', '#f45d01', '#43b171', '#db3069', '#f1c500', '#8a4285', '#2a5cac', '#8fdfff', '#58e965', '#e08fb0'];
const ORDERED = ['#8fdfff', '#00adf2', '#2a5cac', '#8a4285'];
const REMAINDER = '#4a6a7c';

const segments = (items, colours = PALETTE) =>
	items.map(([label, get], i) => ({ label, get, color: colours[i % colours.length] }));

// ---- Chapters ---------------------------------------------------------------

const age = (...labels) => sum(...labels.map((l) => read('Age', l)));
// Census age bands are five years wide; the chart groups them into ten-year bands
// from 15 on, so every band is the same width and 25 to 34 matches the "Aged 25
// to 34" tile. Children are picked out first, in the accent colour, and 65 and
// over is the open-ended last band.
const ageSpan = (from, to) =>
	age(...Array.from({ length: (to - from + 1) / 5 }, (_, i) => `Age ${from + 5 * i} to ${from + 5 * i + 4}`));
const CHILDREN = '#f45d01';
const SENIORS = '#db3069';
const AGE_COLOURS = ['#f9b27a', '#8fdfff', '#00adf2', '#2a5cac', '#8a4285'];
const ageBands = [
	['15 to 24', ageSpan(15, 24)],
	['25 to 34', ageSpan(25, 34)],
	['35 to 44', ageSpan(35, 44)],
	['45 to 54', ageSpan(45, 54)],
	['55 to 64', ageSpan(55, 64)]
];
const seniors = age('Age 65 to 69', 'Age 70 to 74', 'Age 75 to 79', 'Age 80 to 84', 'Age 85 and Over');

const household = (label) => read('Household Size', label);
const built = (label) => read('Dwelling Construction', label);
const bedrooms = (label) => read('Number of Bedrooms', label);
const householdIncome = (...labels) =>
	sum(...labels.map((l) => read('Household Income Groups', `Household Income ${l}`)));
// The two ends of the household income spread, as plain shares of households.
const lowIncome = householdIncome('$0 To $19,999', '$20,000 To $39,999');
const highIncome = householdIncome('$150,000 To $199,999', '$200,000 Or Over');
const commute = (label) => read('Commute Mode', label);
const dwelling = (label) => read('Dwelling Type', label);
const occupation = (label) => read('Occupation', label);

// Caveats the change line carries in its tooltip: the 2021 Census fell in the pandemic.
const PANDEMIC_COMMUTE = 'The 2021 Census was taken in May 2021, during the COVID-19 pandemic, when many people worked from home.';
const PANDEMIC_INCOME = 'The 2021 Census asked about income in 2020, the first year of the pandemic.';

const commuteModes = [
	['Car', commute('Car')],
	['Transit', commute('Public Transit')],
	['Walk', commute('Walk')],
	['Bike', commute('Bike')]
];

/**
 * The chapters, in order. `map` is the one measure the sidebar map colours the
 * downtowns by while a chapter is on screen. A block is either `stack` (shares
 * that add to 100, drawn as two bars: core and region) or `dumbbell` (separate
 * shares, each a pair of dots).
 */
export const CHAPTERS = [
	{
		key: 'people',
		number: '01',
		label: 'People & prosperity',
		color: '#db3069',
		map: { label: 'Employment income', get: metric('income'), format: 'money' },
		tiles: [
			// Population and its growth are the change already; the growth tile shows it.
			{ label: 'Population', get: read('Population', 'Population'), format: 'int', change: false },
			{ label: 'Population growth', get: metric('growth'), format: 'change', note: `Since ${CENSUS_YEARS[0]}`, change: false },
			{ label: 'Dwellings', get: read('Dwellings', 'Dwellings'), format: 'int' },
			{ label: 'University degree', get: read('Education', 'University Degree'), format: 'pct', note: 'Share of adults' },
			{ label: 'Employment income', get: metric('income'), format: 'money', note: 'Average, full-time full-year workers', caveat: PANDEMIC_INCOME },
			{ label: 'Children under 15', get: metric('children'), format: 'pct', note: 'Share of residents' },
			{ label: 'Aged 25 to 34', get: metric('youngAdults'), format: 'pct' },
			{ label: 'Moved in last 5 years', get: metric('movers'), format: 'pct' }
		],
		blocks: [
			{
				type: 'stack',
				key: 'age',
				title: 'Age of residents',
				segments: [
					{ label: 'Children under 15', get: metric('children'), color: CHILDREN },
					...segments(ageBands, AGE_COLOURS),
					{ label: '65 and over', get: seniors, color: SENIORS }
				]
			},
			{
				type: 'stack',
				key: 'mobility',
				title: 'Where residents lived five years earlier',
				segments: segments([
					['Same home', read('Mobility', 'Non movers')],
					['Moved within the city', read('Mobility', 'Non migrants')],
					['From elsewhere in Canada', read('Mobility', 'Internal migrants')],
					['From abroad', read('Mobility', 'External migrants')]
				])
			},
			// These groups overlap each other (a recent immigrant can also be a visible
			// minority, and is a first-generation Canadian), so each gets its own bar
			// split into itself and everyone else, never into one bar that adds them up.
			{
				type: 'stack',
				key: 'visible-minority',
				title: 'Visible minority (% of population)',
				segments: [
					{ label: 'Visible minority', get: read('Visible Minority', 'Visible Minorities'), color: PALETTE[0] },
					{ label: 'Not a visible minority', get: rest(read('Visible Minority', 'Visible Minorities')), color: REMAINDER }
				]
			},
			{
				type: 'stack',
				key: 'generation',
				title: 'Generational status',
				segments: [
					{ label: 'First generation', get: read('Generational Status', 'First generation'), color: PALETTE[1] },
					{ label: 'Second generation or more', get: rest(read('Generational Status', 'First generation')), color: REMAINDER }
				]
			},
			{
				type: 'stack',
				key: 'recent-arrivals',
				title: 'Recent arrivals (% of population)',
				segments: [
					{ label: 'Recent immigrants (last 5 years)', get: read('Recent Immigration and NPR', 'Recent Immigrant last 5 years'), color: PALETTE[2] },
					{ label: 'Non-permanent residents', get: read('Recent Immigration and NPR', 'Non-permanent residents'), color: PALETTE[4] },
					{
						label: 'Everyone else',
						get: rest(read('Recent Immigration and NPR', 'Recent Immigrant last 5 years'), read('Recent Immigration and NPR', 'Non-permanent residents')),
						color: REMAINDER
					}
				]
			}
		]
	},
	{
		key: 'housing',
		number: '02',
		label: 'Housing',
		color: '#f45d01',
		map: { label: 'Renters', get: metric('rented'), format: 'pct' },
		tiles: [
			{ label: 'Renters', get: metric('rented'), format: 'pct', note: 'Share of households' },
			{ label: 'Apartments', get: metric('apartments'), format: 'pct', note: 'Share of dwellings' },
			{ label: 'One-person households', get: metric('onePerson'), format: 'pct' },
			// Each census counts a different ten years, so the shares do not compare.
			{ label: 'Built in last 10 years', get: metric('newbuild'), format: 'pct', change: false },
			{ label: 'Average rent', get: read('Shelter Cost', 'Average Monthly Rent'), format: 'money', note: 'Per month, renter households' },
			{ label: 'Average home value', get: read('Shelter Cost', 'Average Dwelling Value'), format: 'money', note: 'Owner households' }
		],
		blocks: [
			{
				type: 'stack',
				key: 'dwelling-type',
				title: 'Dwelling type',
				segments: segments([
					['Single-detached', dwelling('Single-detached house')],
					['Semi-detached', dwelling('Semi-detached house')],
					['Row house', dwelling('Row house')],
					['Duplex', dwelling('Apartment or flat in a duplex')],
					['Low-rise apartment', dwelling('Apartment in a building that has fewer than five storeys')],
					['High-rise apartment', dwelling('Apartment in a building that has five or more storeys')]
				])
			},
			{
				type: 'stack',
				key: 'household-size',
				title: 'Household size',
				segments: [
					...segments(
						[
							['1 person', household('1 person')],
							['2 people', household('2 person')],
							['3 people', household('3 person')]
						],
						['#db3069', '#f45d01', '#f1c500']
					),
					{
						label: '4 or more',
						get: rest(household('1 person'), household('2 person'), household('3 person')),
						color: '#43b171'
					}
				]
			},
			{
				type: 'stack',
				key: 'bedrooms',
				title: 'Bedrooms per home',
				segments: segments(
					[
						['None (studio)', bedrooms('No bedrooms')],
						['1', bedrooms('One bedroom')],
						['2', bedrooms('Two bedrooms')],
						['3', bedrooms('Three bedrooms')],
						['4 or more', bedrooms('Four or more bedrooms')]
					],
					['#8fdfff', '#00adf2', '#2a5cac', '#8a4285', '#db3069']
				)
			},
			{
				type: 'stack',
				key: 'built',
				title: 'When homes were built',
				segments: [
					...segments(
						[
							['Last 5 years', built('Built in previous 5 years')],
							['5 to 10 years', built('Built 6 to 10 years earlier')]
						],
						['#b9ebff', '#00adf2']
					),
					{
						label: 'More than 10 years',
						get: rest(built('Built 6 to 10 years earlier'), built('Built in previous 5 years')),
						color: '#2a5cac'
					}
				]
			}
		]
	},
	{
		key: 'work',
		number: '03',
		label: 'Work & income',
		color: '#00adf2',
		map: { label: 'Business & admin jobs', get: occupation('Business & admin'), format: 'pct' },
		tiles: [
			{ label: 'Employment income', get: metric('income'), format: 'money', note: 'Average, full-time full-year workers', caveat: PANDEMIC_INCOME },
			// The income bands are not adjusted for inflation, so their shares do not compare across censuses.
			{ label: 'Households under $40k', get: lowIncome, format: 'pct', note: 'Share of households, before tax', change: false },
			{ label: 'Households over $150k', get: highIncome, format: 'pct', note: 'Share of households, before tax', change: false },
			// The count is defined differently from census to census (+500% since 2006), so it does not compare.
			{ label: 'Full-time full-year earners', get: read('Employment Income', 'FTFY employment income recipients'), format: 'int', change: false },
			// Occupation groups were redefined in the 2021 Census, so earlier shares do not compare.
			{ label: 'Business & admin', get: occupation('Business & admin'), format: 'pct', note: 'Share of workers', change: false },
			{ label: 'Sciences', get: occupation('Sciences'), format: 'pct', note: 'Share of workers', change: false }
		],
		blocks: [
			{
				type: 'stack',
				key: 'household-income',
				title: 'Household income (before tax)',
				segments: segments(
					[
						['Under $40k', householdIncome('$0 To $19,999', '$20,000 To $39,999')],
						['$40k to $80k', householdIncome('$40,000 To $59,999', '$60,000 To $79,999')],
						['$80k to $125k', householdIncome('$80,000 To $99,999', '$100,000 To $124,999')],
						['$125k and over', householdIncome('$125,000 To $149,999', '$150,000 To $199,999', '$200,000 Or Over')]
					],
					ORDERED
				)
			},
			{
				type: 'stack',
				key: 'occupation',
				title: 'Occupations (% of workers)',
				segments: segments(
					[
						'Management',
						'Business & admin',
						'Sciences',
						'Health',
						'Education, law & government',
						'Art & culture',
						'Sales & service',
						'Trades & transport',
						'Natural resources',
						'Manufacturing'
					].map((label) => [label, occupation(label)])
				)
			}
		]
	},
	{
		key: 'move',
		number: '04',
		label: 'Getting around',
		color: '#43b171',
		map: { label: 'Car-free commuting', get: metric('carfree'), format: 'pct' },
		tiles: [
			{ label: 'Car-free commuting', get: metric('carfree'), format: 'pct', note: 'Transit, walking and cycling', caveat: PANDEMIC_COMMUTE },
			{ label: 'Public transit', get: commute('Public Transit'), format: 'pct', caveat: PANDEMIC_COMMUTE },
			{ label: 'Walk', get: commute('Walk'), format: 'pct', caveat: PANDEMIC_COMMUTE },
			{ label: 'Commute under 15 minutes', get: read('Commute Duration', 'Less than 15 minutes'), format: 'pct' }
		],
		blocks: [
			{
				type: 'stack',
				key: 'commute-mode',
				title: 'How commuters travel to work',
				segments: [
					...segments(commuteModes, ['#6f93a4', '#00adf2', '#43b171', '#f1c500']),
					{ label: 'Other', get: rest(...commuteModes.map(([, get]) => get)), color: REMAINDER }
				]
			},
			{
				type: 'stack',
				key: 'commute-time',
				title: 'How long the commute takes',
				segments: segments(
					[
						['Under 15 min', read('Commute Duration', 'Less than 15 minutes')],
						['15 to 29', read('Commute Duration', '15 to 29 minutes')],
						['30 to 44', read('Commute Duration', '30 to 44 minutes')],
						['45 to 59', read('Commute Duration', '45 to 59 minutes')],
						['60 +', read('Commute Duration', 'Over 60 minutes')]
					],
					['#8fdfff', '#00adf2', '#2a5cac', '#8a4285', '#db3069']
				)
			}
		]
	}
];

// ---- Words -----------------------------------------------------------------

const pct = (v) => (isValue(v) ? `${Math.round(v)}%` : '—');
const times = (ratio) => (ratio >= 1.5 ? `about ${Math.round(ratio)}×` : null);

/** A core's and region's value of one measure; null where either is missing. */
const pair = (get, core, region) => {
	const a = get(core);
	const b = get(region);
	return isValue(a) && isValue(b) ? [a, b] : null;
};

/**
 * How much a count grew over the censuses for a downtown or its region: the
 * first census to the latest year it has, as { change, from, to } (change in
 * percent), or null where either end is missing. Figures the data flags as
 * implausible are shown as given: the asterisk and data note mark them, and
 * showing them is how bad source figures get found. Growth needs the city's own
 * year-by-year profiles, which is why the chapter text is handed the city.
 */
function growthOver(city, geo, indicator, variable) {
	if (!city) return null;
	const years = (geo === 'downtown' ? city.downtownYears : city.cmaYears) ?? [];
	const from = CENSUS_YEARS[0];
	const to = years.includes(LATEST_YEAR) ? LATEST_YEAR : LAST_CENSUS_YEAR;
	if (!years.includes(from) || to === from) return null;
	const key = variableKey(indicator, variable);
	const before = city[geo][from]?.[key]?.value;
	const after = city[geo][to]?.[key]?.value;
	if (!isValue(before) || !isValue(after) || before <= 0) return null;
	return { change: (after / before - 1) * 100, from, to };
}

const signed = (v) => `${v >= 0 ? 'up' : 'down'} ${Math.abs(Math.round(v))}%`;

/** "up 34% since 2006 (region: up 18%)", or just the core's if the region has none. */
function growthPhrase(core, region) {
	if (!core) return null;
	const span = core.to === LATEST_YEAR ? `since ${core.from}` : `from ${core.from} to ${core.to}`;
	return `${signed(core.change)} ${span}${region ? ` (region: ${signed(region.change)})` : ''}`;
}

/** Picks the words for the biggest differences from a list of candidates. */
function biggest(candidates, count) {
	return candidates
		.filter((c) => c.score != null && c.score >= c.min)
		.sort((a, b) => b.score - a.score)
		.slice(0, count)
		.map((c) => c.word);
}

const ratioCandidate = (core, region, get, high, low, min = 0.12) => {
	const p = pair(get, core, region);
	if (!p || p[1] === 0) return { score: null };
	const ratio = p[0] / p[1];
	return { score: Math.abs(Math.log(ratio)), min, word: ratio >= 1 ? high : low };
};

/** Faster- or slower-growing than the region, as a ratio of growth factors so shrinking cores compare too. */
const growthCandidate = (core, region) => {
	if (!core || !region) return { score: null };
	const ratio = (1 + core.change / 100) / (1 + region.change / 100);
	return ratio > 0 ? { score: Math.abs(Math.log(ratio)), min: 0.15, word: ratio >= 1 ? 'faster-growing' : 'slower-growing' } : { score: null };
};

/**
 * How the core's household incomes are spread against its region's: the share
 * of households under $40k and over $150k, each as [core, region].
 */
function incomeGap(low, high) {
	// Within 3 points counts as similar.
	const size = ([core, region]) => (Math.abs(core - region) < 3 ? 'a similar' : core > region ? 'a larger' : 'a smaller');
	return (
		`${pct(low[0])} of core households earn under $40k (region: ${pct(low[1])}) and ` +
		`${pct(high[0])} earn over $150k (region: ${pct(high[1])}), so the core has ${size(low)} ` +
		`low-income share and ${size(high)} high-income share than the region.`
	);
}

/** The headline and a sentence for a chapter, from a core's and its region's profiles. */
export function chapterText(key, core, region, name, city = null) {
	const num = (get) => pair(get, core, region);
	const ofRegion = 'its region';

	if (key === 'people') {
		const coreGrowth = growthOver(city, 'downtown', 'Population', 'Population');
		const regionGrowth = growthOver(city, 'cma', 'Population', 'Population');
		const words = biggest(
			[
				ratioCandidate(core, region, metric('income'), 'higher-earning', 'lower-earning', 0.06),
				growthCandidate(coreGrowth, regionGrowth),
				ratioCandidate(core, region, metric('children'), 'more family-oriented', 'less family-oriented', 0.25),
				ratioCandidate(core, region, metric('youngAdults'), 'younger', 'older', 0.15),
				ratioCandidate(core, region, metric('diversity'), 'more diverse', 'less diverse', 0.2),
				ratioCandidate(core, region, metric('movers'), 'more mobile', 'more settled', 0.2)
			],
			2
		);
		const income = num(metric('income'));
		const young = num(metric('youngAdults'));
		const kids = num(metric('children'));
		return {
			title: words.length ? `A ${words.join(', ')} core` : `A core much like ${ofRegion}`,
			blurb: [
				`Downtown ${name} is home to ${format(read('Population', 'Population')(core), 'int')} people${
					coreGrowth ? `, ${growthPhrase(coreGrowth, regionGrowth)}` : ''
				}.`,
				income && `Its full-time workers earn ${format(income[0], 'money')} on average (region: ${format(income[1], 'money')}).`,
				kids && `${pct(kids[0])} of residents are children under 15 (region: ${pct(kids[1])}).`,
				young && `${pct(young[0])} of residents are 25 to 34, against ${pct(young[1])} in the region.`
			]
				.filter(Boolean)
				.join(' ')
		};
	}

	if (key === 'housing') {
		const rent = num(metric('rented'));
		const apart = num(metric('apartments'));
		const detached = num(read('Dwelling Type', 'Single-detached house'));
		const value = num(read('Shelter Cost', 'Average Dwelling Value'));
		const homes = growthPhrase(
			growthOver(city, 'downtown', 'Dwellings', 'Dwellings'),
			growthOver(city, 'cma', 'Dwellings', 'Dwellings')
		);
		let title = `Housing much like ${ofRegion}`;
		if (rent) {
			const diff = rent[0] - rent[1];
			if (diff >= 15) title = rent[0] >= 50 ? 'A renter core, an owner region' : 'A core that rents more';
			else if (diff <= -15) title = 'A core of owners';
			else if (Math.abs(diff) >= 5) title = diff > 0 ? 'Somewhat more renting' : 'Somewhat more owning';
		}
		return {
			title,
			blurb: [
				homes && `The core’s housing stock is ${homes}.`,
				rent && `${pct(rent[0])} of households rent (region: ${pct(rent[1])}).`,
				apart &&
					`${pct(apart[0])} of dwellings are apartments${detached ? ` and ${pct(detached[0])} single-detached houses` : ''}, against ${pct(apart[1])}${detached ? ` and ${pct(detached[1])}` : ''} in the region.`,
				value && `The average home is worth ${format(value[0], 'money')} (region: ${format(value[1], 'money')}).`
			]
				.filter(Boolean)
				.join(' ')
		};
	}

	if (key === 'work') {
		const occupations = CHAPTERS.find((c) => c.key === 'work').blocks.find((b) => b.key === 'occupation').segments;
		const ranked = occupations
			.map((s) => ({ label: s.label, value: s.get(core), region: s.get(region) }))
			.filter((s) => isValue(s.value))
			.sort((a, b) => b.value - a.value);
		const top = ranked[0];
		const income = num(metric('income'));
		const low = num(lowIncome);
		const high = num(highIncome);
		const lean = ranked
			.filter((s) => isValue(s.region) && s.region > 0 && s.label !== top?.label)
			.map((s) => ({ ...s, ratio: s.value / s.region }))
			.sort((a, b) => b.ratio - a.ratio)[0];
		return {
			title: top ? `${top.label} leads the core’s work` : 'Work in the core',
			blurb: [
				top && `${pct(top.value)} of core workers are in ${top.label.toLowerCase()}.`,
				lean && lean.ratio >= 1.3 && `${lean.label} is where it leans most, ${times(lean.ratio) ?? 'above'} its share in the region.`,
				income && `Average full-time employment income is ${format(income[0], 'money')} (region: ${format(income[1], 'money')}).`,
				low && high && incomeGap(low, high)
			]
				.filter(Boolean)
				.join(' ')
		};
	}

	const carfree = num(metric('carfree'));
	const modes = commuteModes.map(([label, get]) => [label, get(core)]).filter(([, v]) => isValue(v));
	return {
		title: carfree ? `${pct(carfree[0])} of the core’s commuters skip the car` : 'Getting around the core',
		blurb: [
			carfree && `Transit, walking and cycling carry ${pct(carfree[0])} of core commuters, compared with ${pct(carfree[1])} in the region.`,
			modes.length === commuteModes.length &&
				`By main mode, ${modes.map(([label, v]) => `${label.toLowerCase()} is ${pct(v)}`).join(', ')}.`
		]
			.filter(Boolean)
			.join(' ')
	};
}

/**
 * The core and region profiles a downtown's page compares, always from one
 * year: the latest where both its core and its region have a usable figure
 * (with the last census's for the few variables the latest lacks), else the
 * last census for both. Setting a 2026 core beside a 2021 region would compare
 * five years of change, and dollars of different years.
 */
export function profilePair(city) {
	const { downtown, cma } = city.nowYear;
	const pair =
		downtown === LATEST_YEAR && cma === LATEST_YEAR
			? { core: city.now.downtown, region: city.now.cma, year: LATEST_YEAR }
			: { core: city.downtown[LAST_CENSUS_YEAR], region: city.cma[LAST_CENSUS_YEAR], year: LAST_CENSUS_YEAR };
	return { ...pair, ...withGrowth(city, pair.core, pair.region) };
}

const GROWTH_KEY = variableKey('Growth', 'Population growth');

/**
 * Adds population growth since the first census to a core and a region
 * profile. Growth is measured to the latest estimate, so the core's is added
 * even when the rest of the page falls back to the last census. The region's
 * is added only when it is measured over the same years; otherwise the tile
 * shows no region figure. Flagged figures are shown as given.
 */
function withGrowth(city, core, region) {
	const coreGrowth = city.now.downtown[GROWTH_KEY];
	const regionGrowth = growthOver(city, 'cma', 'Population', 'Population');
	return {
		core: isValue(coreGrowth?.value) ? { ...core, [GROWTH_KEY]: coreGrowth } : core,
		region:
			isValue(coreGrowth?.value) && regionGrowth?.to === LATEST_YEAR
				? { ...region, [GROWTH_KEY]: { value: regionGrowth.change, percent: null } }
				: region
	};
}

/**
 * Where a downtown page's figures come from, and what needs looking into: a
 * list of sentences, the first about the year, then one for each "*".
 */
export function dataNote(city) {
	const { year } = profilePair(city);
	const estimate = `${LATEST_YEAR} estimate`;
	const notes = [];
	if (year === LATEST_YEAR) {
		notes.push(
			`Figures are ${estimate}s, except commute times, bedrooms, rent, home value and where residents lived five years earlier, which the estimate does not have and are from the ${LAST_CENSUS_YEAR} Census.`
		);
	} else {
		const { downtown, cma } = city.nowYear;
		const missing =
			downtown !== LATEST_YEAR && cma !== LATEST_YEAR
				? 'this downtown or its region'
				: downtown !== LATEST_YEAR
					? 'this downtown'
					: 'its region';
		notes.push(
			`The ${estimate} file has no figures for ${missing}, so this page compares the core and its region in the ${LAST_CENSUS_YEAR} Census.`
		);
	}
	return [...notes, ...flagNotes(city)];
}
