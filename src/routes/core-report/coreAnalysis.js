// The analysis behind the Core Report's "what moves with growth" and
// "downtowns like this one" modules. Everything here is plain functions over
// the census values already loaded: no model is fitted and nothing is trained.
//
//  - measureTable   lines every measure up across the downtowns on show
//  - growthLinks    how each measure relates to population growth
//  - similarDowntowns   the downtowns closest to one downtown's profile
//  - profileMap     every downtown placed on a two-axis map of its profile (PCA)

import { LATEST_YEAR } from './coreCensus.js';
import { MEASURES, SCALES, spearman } from './coreMetrics.js';

/** The population-growth measure the other measures are read against. */
export const GROWTH = 'growth';

/** Fewest downtowns two measures must share before they are compared. */
export const MIN_PAIR = 12;

/**
 * Measures that are growth seen from another side: population and density are
 * counted from the same people, and the "built in the last N years" shares are
 * the new homes that growth produced. They correlate with growth almost by
 * definition, so they are flagged, and left out of "growth-linked" matching.
 */
export const overlapsGrowth = (measure) =>
	['population', 'density', 'newbuild'].includes(measure.key) ||
	measure.key.startsWith('dwellings--') ||
	measure.key.startsWith('dwelling-construction--');

/**
 * Measures that mostly say how big a downtown is: raw counts (population,
 * dwellings, income recipients) and density, which is population over area.
 * Profiles compared for character leave them out; shares, rates and averages
 * stay. Growth is also left out, since it is what the profiles are tested on.
 */
export const isSizeAdjacent = (measure) => measure.format === 'int' || measure.key === GROWTH;

/**
 * Each measure's latest-census downtown value for every city, aligned to
 * `cities`. Measures that fewer than `minShare` of the cities have are dropped
 * (density, for one, exists only where a boundary is mapped), except growth,
 * which only the downtowns with a usable first census have but is the point.
 */
export function measureTable(cities, measures = MEASURES, minShare = 0.5) {
	const needed = Math.max(MIN_PAIR, Math.ceil(cities.length * minShare));
	return measures
		.map((measure) => ({
			measure,
			values: cities.map((city) => {
				const value = measure.get(city.downtown[LATEST_YEAR]);
				return value != null && Number.isFinite(value) ? value : null;
			})
		}))
		.filter(
			(row) =>
				row.measure.key === GROWTH || row.values.filter((v) => v != null).length >= needed
		);
}

/**
 * How small a correlation can be before it is indistinguishable from chance for
 * `n` downtowns: about two standard errors (2 / √n), the usual 95% yardstick.
 */
export const noiseFloor = (n) => (n > 0 ? 2 / Math.sqrt(n) : 1);

/**
 * Every other measure ranked by how strongly it tracks population growth
 * (|ρ|, strongest first): the Spearman correlation across the downtowns that
 * have both figures, and how many that is. Pairs with fewer than MIN_PAIR
 * downtowns are left out.
 */
export function growthLinks(table) {
	const growth = table.find((row) => row.measure.key === GROWTH);
	if (!growth) return [];
	return table
		.filter((row) => row !== growth)
		.map((row) => {
			const xs = [];
			const ys = [];
			growth.values.forEach((g, k) => {
				if (g != null && row.values[k] != null) {
					xs.push(row.values[k]);
					ys.push(g);
				}
			});
			return {
				measure: row.measure,
				rho: xs.length >= MIN_PAIR ? spearman(xs, ys) : null,
				n: xs.length,
				overlaps: overlapsGrowth(row.measure)
			};
		})
		.filter((link) => link.rho != null)
		.sort((a, b) => Math.abs(b.rho) - Math.abs(a.rho));
}

/**
 * Standardises each measure across `cities`: put on its own scale (log for
 * counts, square-root for density), subtracted from its mean and divided by its
 * standard deviation, then clipped to ±3. A downtown's z-scores say how many
 * standard deviations it sits from the typical downtown on each measure, in
 * units that are comparable between measures.
 */
function zScores(rows) {
	return rows.map(({ measure, values }) => {
		const scale = SCALES[measure.scale] ?? SCALES.lin;
		const t = values.map((v) => (v == null ? null : scale.to(v)));
		const present = t.filter((v) => v != null);
		const mean = present.reduce((a, b) => a + b, 0) / present.length;
		const sd = Math.sqrt(present.reduce((a, b) => a + (b - mean) ** 2, 0) / present.length);
		return t.map((v) => (v == null ? null : sd === 0 ? 0 : Math.max(-3, Math.min(3, (v - mean) / sd))));
	});
}

/**
 * The downtowns closest to `anchorKey` in profile. Distance is the root-mean-
 * square gap, in standard deviations, across the measures both downtowns have
 * (at least 70% of those matched on). `closeness` compares a peer's distance
 * with the anchor's median distance to every downtown: 1 is identical, 0 is no
 * closer than a typical downtown. `gaps` are the measures where the pair
 * differs most.
 */
export function similarDowntowns(cities, anchorKey, rows, limit = 8) {
	const a = cities.findIndex((city) => city.key === anchorKey);
	if (a < 0 || rows.length < 2) return null;

	const z = zScores(rows);
	const needed = Math.max(3, Math.ceil(rows.length * 0.7));

	const all = [];
	cities.forEach((city, c) => {
		if (c === a) return;
		let shared = 0;
		let sum = 0;
		const diffs = [];
		rows.forEach((row, m) => {
			const za = z[m][a];
			const zc = z[m][c];
			if (za == null || zc == null) return;
			shared++;
			sum += (za - zc) ** 2;
			diffs.push({ measure: row.measure, diff: zc - za, anchor: row.values[a], peer: row.values[c] });
		});
		if (shared >= needed) {
			all.push({
				city,
				shared,
				distance: Math.sqrt(sum / shared),
				gaps: diffs.sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff)).slice(0, 2)
			});
		}
	});
	if (!all.length) return null;

	const sorted = all.map((p) => p.distance).sort((p, q) => p - q);
	const typical = sorted[Math.floor(sorted.length / 2)];
	const peers = all
		.sort((p, q) => p.distance - q.distance)
		.slice(0, limit)
		.map((peer) => ({ ...peer, closeness: Math.max(0, Math.min(1, 1 - peer.distance / typical)) }));

	return { peers, typical, compared: all.length };
}

/**
 * Top two eigenvectors of a symmetric matrix by power iteration with
 * deflation: repeatedly multiply a vector by the matrix until it stops
 * changing, then subtract that direction and repeat. Plenty for ~50 measures.
 */
function topEigen(matrix, count = 2) {
	const size = matrix.length;
	const work = matrix.map((row) => [...row]);
	const found = [];
	for (let c = 0; c < count; c++) {
		// A start that is not symmetric, so it cannot be orthogonal to the answer.
		let v = Array.from({ length: size }, (_, i) => 1 + ((i * 7) % 5) * 0.1);
		let value = 0;
		for (let step = 0; step < 500; step++) {
			const next = work.map((row) => row.reduce((sum, w, j) => sum + w * v[j], 0));
			const norm = Math.hypot(...next) || 1;
			const unit = next.map((x) => x / norm);
			const change = Math.hypot(...unit.map((x, i) => x - v[i]));
			v = unit;
			value = norm;
			if (change < 1e-10) break;
		}
		found.push({ value, vector: v });
		for (let i = 0; i < size; i++) for (let j = 0; j < size; j++) work[i][j] -= value * v[i] * v[j];
	}
	return found;
}

/**
 * Places every downtown on a two-axis map of its census profile, by principal
 * component analysis (PCA). The profile is the z-scores of every measure that
 * at least 80% of the downtowns have, minus the size-adjacent ones. PCA finds
 * the direction along which downtowns differ most, then the next direction at
 * right angles to it, and each downtown's position is its score on the two.
 * Downtowns close on the map are close in profile, as far as two axes can show.
 *
 * Downtowns missing more than 20% of the measures are left off; a gap in a
 * kept one counts as typical (z = 0). Each axis returns the share of all the
 * variation it carries and its `loadings`: how strongly each measure pushes a
 * downtown to the positive side (+) or the negative side (−).
 */
export function profileMap(cities) {
	const rows = measureTable(cities, MEASURES, 0.8).filter((row) => !isSizeAdjacent(row.measure));
	const z = zScores(rows);
	const p = rows.length;
	const needed = Math.ceil(p * 0.8);

	const kept = [];
	cities.forEach((city, c) => {
		if (z.filter((column) => column[c] != null).length >= needed) kept.push(c);
	});

	// Centre each measure on the kept downtowns; a missing value becomes 0.
	const means = z.map((column) => {
		const present = kept.map((c) => column[c]).filter((v) => v != null);
		return present.reduce((a, b) => a + b, 0) / present.length;
	});
	const X = kept.map((c) => z.map((column, m) => (column[c] == null ? 0 : column[c] - means[m])));

	const n = X.length;
	const cov = Array.from({ length: p }, (_, i) =>
		Array.from({ length: p }, (_, j) => X.reduce((sum, row) => sum + row[i] * row[j], 0) / (n - 1))
	);
	const total = cov.reduce((sum, row, i) => sum + row[i], 0);
	const axes = topEigen(cov, 2).map(({ value, vector }) => {
		// Orient each axis so its strongest measure points to the positive side.
		const lead = vector.reduce((best, x, i) => (Math.abs(x) > Math.abs(vector[best]) ? i : best), 0);
		const sign = vector[lead] < 0 ? -1 : 1;
		const loadings = vector
			.map((x, i) => ({ measure: rows[i].measure, loading: x * sign }))
			.sort((a, b) => Math.abs(b.loading) - Math.abs(a.loading));
		return { share: value / total, vector: vector.map((x) => x * sign), loadings };
	});

	const points = kept.map((c, i) => ({
		city: cities[c],
		x: X[i].reduce((sum, v, m) => sum + v * axes[0].vector[m], 0),
		y: X[i].reduce((sum, v, m) => sum + v * axes[1].vector[m], 0)
	}));

	return {
		points,
		axes: axes.map(({ share, loadings }) => ({ share, loadings })),
		measures: rows.map((row) => row.measure),
		left: cities.length - kept.length
	};
}
