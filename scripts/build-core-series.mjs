// Builds the Core Report explorer's data from the two long-format census
// files in src/routes/lib/data/coredata/:
//
//   downtown_housing_and_population.csv   one row per downtown, year and variable
//   cma_housing_and_population.csv        the same for each census metropolitan
//                                         area or agglomeration (CMA/CA)
//
// and writes three compact files next to them, which the page imports:
//
//   coreCities.csv    one row per downtown: key, display name, province, its
//                     CMA/CA, the years it has downtown (dt_years) and region
//                     (cma_years) figures for, and the years among them that
//                     need looking into (dt_flags, cma_flags: year:ratio)
//   coreVariables.csv one row per census variable: theme, indicator, name,
//                     whether it is read as a share of its indicator or a value,
//                     the year its "current" figures come from (now_year), and
//                     (where known) what it is in each census
//   coreSeries.csv    one row per downtown and variable: the downtown (dt) and
//                     region (cma) figure in each year, and the current one
//                     (v_now_dt, v_now_cma): the latest year's figure where it
//                     is usable and the variable is in that year, else the last
//                     census's
//
// Usage:
//   npm run core-series
//   npm run core-series -- ./downtowns.csv ./cmas.csv

import { readFile, writeFile } from 'node:fs/promises';
import { csvFormat, csvParse } from 'd3';

const DATA_DIR = new URL('../src/routes/lib/data/coredata/', import.meta.url);

// 2026 is not a census year: these are estimates, from a source with
// different coverage. They lack some variables (commute times, bedrooms, rent
// and home value, part of mobility), so where a variable is missing from it the
// "current" figure is the last census's.
const ESTIMATE_YEARS = [2026];

// Every figure in the files is kept and treated as correct, but some look wrong
// and are flagged for the page to mark with an asterisk. A year is flagged when
// a downtown's or region's dwellings, set beside the last census's, change by
// more than real places do:
//  - an estimate with more than 1.4 times the last census's dwellings (real
//    downtowns and regions grow by up to a quarter in five years; the odd ones
//    are 1.5 to 16 times, e.g. Brampton's downtown 383,000 people, not 26,000);
//  - an earlier census with more than 1.25 times the last census's, which
//    usually means its census areas spilled past the downtown boundary.
const FLAG_ESTIMATE_RATIO = 1.4;
const FLAG_EARLIER_RATIO = 1.25;

const PROVINCES = {
	10: 'NL',
	11: 'PE',
	12: 'NS',
	13: 'NB',
	24: 'QC',
	35: 'ON',
	46: 'MB',
	47: 'SK',
	48: 'AB',
	59: 'BC',
	60: 'YT',
	61: 'NT',
	62: 'NU'
};

// The files do not say which region a downtown sits in. A downtown takes the
// region with its own name; these are the ones that sit in another's.
const REGION_OF = {
	Brampton: '35535',
	Mississauga: '35535',
	Markham: '35535',
	Vaughan: '35535',
	'Richmond Hill': '35535',
	Oakville: '35535',
	Burlington: '35537',
	Kitchener: '35541',
	Cambridge: '35541',
	Waterloo: '35541',
	Ottawa: '505',
	Gatineau: '505',
	Laval: '24462',
	Longueuil: '24462',
	Belleville: '35522',
	'St. Catharines': '35539',
	Abbotsford: '59932',
	Burnaby: '59933',
	Richmond: '59933',
	Surrey: '59933'
};

// A downtown's province is the first two digits of its region's id, except for
// the two that share Ottawa - Gatineau (id 505), which sit on either side of the river.
const PROVINCE_OF = { Ottawa: 'ON', Gatineau: 'QC' };

// Region names as shown, where the source name needs changing. Ottawa–Gatineau
// is one region in the source, shared by both downtowns.
const REGION_NAMES = {};

// Downtown names that need more than underscores turned into spaces.
const DOWNTOWN_NAMES = {
	'Greater Sudbury / Grand Sudbury': 'Greater Sudbury',
	Sault_Ste__Marie: 'Sault Ste. Marie',
	Saint_Hyacinthe: 'Saint-Hyacinthe',
	Chatham_Kent: 'Chatham-Kent'
};

// Variables whose source name misleads. In every census, "Built in previous 10
// years" holds the five years before the latest five (it equals the explicit
// "2011 to 2016" band in 2021), so the two together are the last ten years.
const VARIABLE_NAMES = {
	'Dwelling Construction|Built in previous 10 years': 'Built 6 to 10 years earlier'
};

// The explicit period bands ("2016 to 2021") repeat the two variables above
// under different names in each census, so they are dropped.
const isRepeatedPeriod = (row) =>
	row.indicator === 'Dwelling Construction' && /^\d{4} to \d{4}$/.test(row.variable_name);

const normalise = (name) =>
	String(name ?? '')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z]/g, '');

function round(raw, digits) {
	if (raw == null || raw === '' || raw === 'NA') return '';
	const value = Number(raw);
	return Number.isFinite(value) ? String(Number(value.toFixed(digits))) : '';
}

const read = async (path) => csvParse((await readFile(path, 'utf8')).replace(/^﻿/, ''));

const downtownRows = await read(process.argv[2] ?? new URL('downtown_housing_and_population.csv', DATA_DIR));
const cmaRows = await read(process.argv[3] ?? new URL('cma_housing_and_population.csv', DATA_DIR));

const years = [...new Set(downtownRows.map((row) => Number(row.year)))].sort((a, b) => a - b);

// The last year that is a census: the yardstick for every other year.
const reference = years.filter((year) => !ESTIMATE_YEARS.includes(year)).at(-1);

// ---- Regions ----------------------------------------------------------------

const regions = new Map();
for (const row of cmaRows) {
	if (regions.has(row.CMAPUID)) continue;
	regions.set(row.CMAPUID, {
		key: row.CMAPUID,
		source: row.CMANAME,
		name: REGION_NAMES[row.CMAPUID] ?? row.CMANAME.replace(/\s*\/.*$/, '')
	});
}

// ---- Downtowns, in source order ----------------------------------------------

const downtowns = new Map();
for (const row of downtownRows) {
	if (downtowns.has(row.DTNAME)) continue;
	const name = DOWNTOWN_NAMES[row.DTNAME] ?? row.DTNAME.replace(/_+/g, ' ');
	const regionKey =
		REGION_OF[name] ??
		[...regions.values()].find(
			(region) => normalise(region.source) === normalise(row.DTNAME) || region.name === name
		)?.key;
	if (!regionKey) throw new Error(`No region for the downtown "${row.DTNAME}": add it to REGION_OF`);
	downtowns.set(row.DTNAME, {
		key: normalise(name),
		name,
		province: PROVINCE_OF[name] ?? PROVINCES[regionKey.slice(0, 2)] ?? '',
		cma_key: regionKey,
		cma_name: regions.get(regionKey).name
	});
}
const keys = [...downtowns.values()].map((city) => city.key);
const duplicate = keys.find((key, i) => keys.indexOf(key) !== i);
if (duplicate) throw new Error(`Two downtowns share the key "${duplicate}"`);

// Years a downtown or region has figures for, and the ones to flag (see
// FLAG_ESTIMATE_RATIO). Dwellings are counted the same way for both.
const dwellingsOf = (rows, idField) => {
	const map = new Map();
	for (const row of rows)
		if (row.variable_name === 'Dwellings')
			map.set(`${row[idField]}|${row.year}`, Number(row.value));
	return map;
};
const yearsOf = (dwellings, id) =>
	years.filter((year) => year === reference || dwellings.get(`${id}|${year}`) > 0);
const flagsOf = (dwellings, id) =>
	years
		.filter((year) => year !== reference)
		.map((year) => {
			const ratio = dwellings.get(`${id}|${year}`) / dwellings.get(`${id}|${reference}`);
			const limit = ESTIMATE_YEARS.includes(year) ? FLAG_ESTIMATE_RATIO : FLAG_EARLIER_RATIO;
			return ratio > limit ? `${year}:${ratio.toFixed(2)}` : null;
		})
		.filter(Boolean)
		.join(' ');

const downtownDwellings = dwellingsOf(downtownRows, 'DTNAME');
const regionDwellings = dwellingsOf(cmaRows, 'CMAPUID');
for (const [source, city] of downtowns) {
	city.dt_years = yearsOf(downtownDwellings, source).join(' ');
	city.cma_years = yearsOf(regionDwellings, city.cma_key).join(' ');
	city.dt_flags = flagsOf(downtownDwellings, source);
	city.cma_flags = flagsOf(regionDwellings, city.cma_key);
}

// ---- Variables, in file order ------------------------------------------------

// "Total …" rows are denominators the explorer never plots. A variable with a
// share anywhere is read as a share; the rest are counts or averages.
const nameOf = (row) => VARIABLE_NAMES[`${row.indicator}|${row.variable_name}`] ?? row.variable_name;
const usable = (row) => !/^total\b/i.test(row.variable_name) && !isRepeatedPeriod(row);

const variables = new Map();
for (const row of [...downtownRows, ...cmaRows]) {
	if (!usable(row)) continue;
	const id = `${row.indicator}|${nameOf(row)}`;
	if (!variables.has(id)) {
		variables.set(id, {
			id: String(variables.size + 1),
			theme: row.theme,
			indicator: row.indicator,
			variable_name: nameOf(row),
			field: 'value'
		});
	}
	if (round(row.percent, 2) !== '') variables.get(id).field = 'percent';
}

// The year each variable's current figures come from: the latest year in which
// the variable's whole indicator is present (a mobility breakdown with three of
// its four parts is not a breakdown), else the last census. A downtown or region
// whose figures for that year are unusable falls back to the last census.
const variablesIn = new Map();
for (const row of downtownRows) {
	if (!usable(row)) continue;
	const key = `${row.indicator}|${row.year}`;
	if (!variablesIn.has(key)) variablesIn.set(key, new Set());
	variablesIn.get(key).add(nameOf(row));
}
for (const variable of variables.values()) {
	const base = variablesIn.get(`${variable.indicator}|${reference}`) ?? new Set();
	variable.now_year =
		[...years]
			.reverse()
			.find((year) => [...base].every((name) => variablesIn.get(`${variable.indicator}|${year}`)?.has(name))) ??
		reference;
}

// What each variable is in each census (Statistics Canada's labels and vectors)
// is not in the new files. Keep what the previous run had for years still here.
const previous = new Map();
try {
	for (const row of csvParse(await readFile(new URL('coreVariables.csv', DATA_DIR), 'utf8')))
		previous.set(`${row.indicator}|${row.variable_name}`, row);
} catch {}
for (const [id, variable] of variables) {
	for (const year of years)
		for (const field of ['label', 'codes', 'universe'])
			variable[`${field}_${year}`] = previous.get(id)?.[`${field}_${year}`] ?? '';
}

// ---- Series ------------------------------------------------------------------

const cells = new Map();
const cell = (city, variable) => {
	const id = `${city}|${variable}`;
	if (!cells.has(id)) cells.set(id, { city, variable });
	return cells.get(id);
};

for (const [rows, geo] of [
	[downtownRows, 'dt'],
	[cmaRows, 'cma']
]) {
	for (const row of rows) {
		if (!usable(row)) continue;
		const variable = variables.get(`${row.indicator}|${nameOf(row)}`);
		const cities =
			geo === 'dt'
				? [downtowns.get(row.DTNAME)]
				: [...downtowns.values()].filter((city) => city.cma_key === row.CMAPUID);
		const digits = variable.field === 'percent' ? 2 : 0;
		const text = round(row[variable.field], digits);
		for (const city of cities) {
			const allowed = geo === 'dt' ? city.dt_years : city.cma_years;
			if (!allowed.split(' ').includes(row.year)) continue;
			cell(city.key, variable.id)[`v_${row.year}_${geo}`] = text;
		}
	}
}

const cityByKey = new Map([...downtowns.values()].map((city) => [city.key, city]));
const variableById = new Map([...variables.values()].map((variable) => [variable.id, variable]));

const series = [...cells.values()].map((entry) => {
	const out = { city: entry.city, variable: entry.variable };
	for (const year of years) {
		out[`v_${year}_dt`] = entry[`v_${year}_dt`] ?? '';
		out[`v_${year}_cma`] = entry[`v_${year}_cma`] ?? '';
	}
	const city = cityByKey.get(entry.city);
	const wanted = variableById.get(entry.variable).now_year;
	for (const [geo, usableList] of [
		['dt', city.dt_years],
		['cma', city.cma_years]
	]) {
		const year = usableList.split(' ').includes(String(wanted)) ? wanted : reference;
		out[`v_now_${geo}`] = entry[`v_${year}_${geo}`] ?? '';
	}
	return out;
});

await writeFile(new URL('coreCities.csv', DATA_DIR), csvFormat([...downtowns.values()]) + '\n');
await writeFile(new URL('coreVariables.csv', DATA_DIR), csvFormat([...variables.values()]) + '\n');
await writeFile(new URL('coreSeries.csv', DATA_DIR), csvFormat(series) + '\n');

const flagged = (field) =>
	[...downtowns.values()]
		.filter((city) => city[field])
		.map((city) => `${city.name} (${city[field]})`)
		.join('; ') || 'none';
console.log(
	`${downtowns.size} downtowns, ${new Set([...downtowns.values()].map((c) => c.cma_key)).size} regions, ${variables.size} variables, years ${years.join(', ')}`
);
console.log(`Downtown years flagged (year:ratio of dwellings to ${reference}): ${flagged('dt_flags')}`);
console.log(`Region years flagged, by downtown: ${flagged('cma_flags')}`);
console.log(
	`Variables whose current figures are not from ${years.at(-1)}: ${[...variables.values()].filter((v) => v.now_year !== years.at(-1)).map((v) => v.indicator + ': ' + v.variable_name).join('; ') || 'none'}`
);
