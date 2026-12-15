// The analysis behind the Core Report's "what moves with growth" and
// "downtowns like this one" modules. Everything here is plain functions over
// the census values already loaded: no model is fitted and nothing is trained.
//
//  - measureTable   lines every measure up across the downtowns on show
//  - growthLinks    how each measure relates to population growth
//  - similarDowntowns   the downtowns closest to one downtown's profile
//  - profileMap     every downtown placed on a map of its profile (PCA): two axes, plus a third for the 3D view
//  - growthModel    how well a downtown's profile predicts its growth (PLS)

import { MEASURES, SCALES, ranks, spearman } from './coreMetrics.js';

/** The population-growth measure the other measures are read against. */
export const GROWTH = 'growth';

/** Fewest downtowns two measures must share before they are compared. */
export const MIN_PAIR = 12;

/**
 * Measures that are growth seen from another side: population is counted from
 * the same people, and the "built in the last N years" shares are
 * the new homes that growth produced. They correlate with growth almost by
 * definition, so they are flagged, and left out of "growth-linked" matching.
 */
export const overlapsGrowth = (measure) =>
	['population', 'newbuild'].includes(measure.key) ||
	measure.key.startsWith('dwellings--') ||
	measure.key.startsWith('dwelling-construction--');

/**
 * Measures that mostly say how big a downtown is: raw counts (population,
 * dwellings, income recipients).
 * Profiles compared for character leave them out; shares, rates and averages
 * stay. Growth is also left out, since it is what the profiles are tested on.
 */
export const isSizeAdjacent = (measure) => measure.format === 'int' || measure.key === GROWTH;

/**
 * Each measure's latest-census downtown value for every city, aligned to
 * `cities`. Measures that fewer than `minShare` of the cities have are dropped,
 * except growth, which only the downtowns with a usable first census have but
 * is the point.
 */
export function measureTable(cities, measures = MEASURES, minShare = 0.5, minCities = MIN_PAIR) {
	const needed = Math.max(minCities, Math.ceil(cities.length * minShare));
	return measures
		.map((measure) => ({
			measure,
			values: cities.map((city) => {
				const value = measure.get(city.now.downtown);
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
 * counts), subtracted from its mean and divided by its
 * standard deviation, then clipped to ±3. A downtown's z-scores say how many
 * standard deviations it sits from the typical downtown on each measure, in
 * units that are comparable between measures.
 */
function zScores(rows) {
	return rows.map((row) => {
		const standardise = standardiser(row);
		return row.values.map((v) => (v == null ? null : standardise(v)));
	});
}

/**
 * The function that puts one measure's raw values on its z-score scale, fixed
 * by the downtowns' own values. Anything else measured the same way, such as a
 * downtown's region, can then be placed on the same scale.
 */
function standardiser({ measure, values }) {
	const scale = SCALES[measure.scale] ?? SCALES.lin;
	const t = values.filter((v) => v != null).map((v) => scale.to(v));
	const mean = t.reduce((a, b) => a + b, 0) / t.length;
	const sd = Math.sqrt(t.reduce((a, b) => a + (b - mean) ** 2, 0) / t.length);
	return (v) => (sd === 0 ? 0 : Math.max(-3, Math.min(3, (scale.to(v) - mean) / sd)));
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
 * A third axis (smaller, at right angles to both) is returned for the 3D view;
 * the flat map and the closest-match ranking use the first two only.
 *
 * Each downtown's region is placed on the same axes (`regions`), scaled the way
 * the downtowns are, without taking part in the fit.
 *
 * Downtowns missing more than 20% of the measures are left off; a gap in a
 * kept one counts as typical (z = 0). Each axis returns the share of all the
 * variation it carries and its `loadings`: how strongly each measure pushes a
 * downtown to the positive side (+) or the negative side (−).
 */
export function profileMap(cities, { minCities = MIN_PAIR } = {}) {
	const rows = measureTable(cities, MEASURES, 0.8, minCities).filter(
		(row) => !isSizeAdjacent(row.measure)
	);
	if (rows.length < 3) return null;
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
	const axes = topEigen(cov, 3).map(({ value, vector }) => {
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
		y: X[i].reduce((sum, v, m) => sum + v * axes[1].vector[m], 0),
		// The third direction, drawn only by the 3D view.
		z: X[i].reduce((sum, v, m) => sum + v * axes[2].vector[m], 0)
	}));

	// Regions are not part of the fit: each is placed on the downtowns' axes with
	// the downtowns' own scaling, so the axes keep their meaning and a region's
	// position says how it compares with the downtowns. One point per region, even
	// where several downtowns share it; regions missing too many measures are left off.
	const standardisers = rows.map(standardiser);
	const regionByKey = new Map();
	for (const city of cities) {
		if (!city.cmaKey) continue;
		const known = regionByKey.get(city.cmaKey);
		if (known) {
			known.cityKeys.push(city.key);
			continue;
		}
		const z = rows.map(({ measure }, m) => {
			const v = measure.get(city.now.cma);
			return v != null && Number.isFinite(v) ? standardisers[m](v) : null;
		});
		if (z.filter((v) => v != null).length < needed) continue;
		const x = z.map((v, m) => (v == null ? 0 : v - means[m]));
		const at = (axis) => x.reduce((sum, v, m) => sum + v * axes[axis].vector[m], 0);
		regionByKey.set(city.cmaKey, {
			key: `region-${city.cmaKey}`,
			cmaKey: city.cmaKey,
			name: city.cmaName ?? city.name,
			cityKeys: [city.key],
			x: at(0),
			y: at(1),
			z: at(2)
		});
	}

	return {
		points,
		regions: [...regionByKey.values()],
		axes: axes.map(({ share, loadings }) => ({ share, loadings })),
		measures: rows.map((row) => row.measure),
		n: kept.length,
		left: cities.length - kept.length
	};
}

/** Most components the growth model may use; cross-validation picks how many. */
const PLS_MAX_COMPONENTS = 3;

const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

/**
 * Partial least squares for one outcome (NIPALS). Each component is the
 * direction in the measures that best lines up with what is left of the
 * outcome; its effect is subtracted and the next is found on the remainder.
 * `X` (downtowns × measures) and `y` must already be centred.
 */
function plsFit(X, y, count) {
	let x = X.map((row) => [...row]);
	let rest = [...y];
	const model = [];
	for (let c = 0; c < count; c++) {
		let w = x[0].map((_, j) => x.reduce((sum, row, i) => sum + row[j] * rest[i], 0));
		const length = Math.hypot(...w) || 1;
		w = w.map((v) => v / length);
		const t = x.map((row) => dot(row, w));
		const tt = dot(t, t) || 1;
		const p = x[0].map((_, j) => x.reduce((sum, row, i) => sum + row[j] * t[i], 0) / tt);
		const q = dot(rest, t) / tt;
		x = x.map((row, i) => row.map((v, j) => v - t[i] * p[j]));
		rest = rest.map((v, i) => v - q * t[i]);
		model.push({ w, p, q });
	}
	return model;
}

/** The outcome (centred) a fitted model predicts for one centred downtown, using its first `count` components. */
function plsPredict(model, row, count) {
	let left = [...row];
	let out = 0;
	for (let c = 0; c < count; c++) {
		const { w, p, q } = model[c];
		const t = dot(left, w);
		out += q * t;
		left = left.map((v, j) => v - t * p[j]);
	}
	return out;
}

/**
 * How well a downtown's census profile predicts its population growth, and
 * which measures the prediction leans on.
 *
 * The profile is the same z-scores as the profile map, minus the size-adjacent
 * measures and the ones that are growth seen from another side (new homes
 * built, dwelling counts). The outcome is each downtown's growth rank, as a
 * percentile among the downtowns that have a growth figure. Partial least
 * squares learns from those downtowns only.
 *
 * Every downtown's `predicted` percentile comes from a model that never saw
 * its own growth: leave-one-out for those with a figure, the full model for the
 * rest. So the match between predicted and actual is an honest test, not a fit.
 * Leave-one-out also picks the number of components, and gives each measure's
 * `stable` share: how often its direction held when one downtown was dropped.
 */
export function growthModel(cities) {
	const rows = measureTable(cities, MEASURES, 0.8).filter(
		(row) => !isSizeAdjacent(row.measure) && !overlapsGrowth(row.measure)
	);
	const growthMeasure = MEASURES.find((m) => m.key === GROWTH);
	const growthOf = (city) => {
		const v = growthMeasure.get(city.now.downtown);
		return v != null && Number.isFinite(v) ? v : null;
	};

	const z = zScores(rows);
	const p = rows.length;
	const needed = Math.ceil(p * 0.8);
	const scored = [];
	cities.forEach((city, c) => {
		if (z.filter((column) => column[c] != null).length >= needed) scored.push(c);
	});
	const trained = scored.filter((c) => growthOf(cities[c]) != null);
	const n = trained.length;
	if (n < MIN_PAIR) return null;

	const percentile = ranks(trained.map((c) => growthOf(cities[c]))).map((r) => ((r - 0.5) / n) * 100);

	// Centre on a training set's own means; a missing value counts as typical.
	const prepare = (fitOn) => {
		const means = z.map((column) => {
			const present = fitOn.map((c) => column[c]).filter((v) => v != null);
			return present.reduce((a, b) => a + b, 0) / present.length;
		});
		const row = (c) => z.map((column, m) => (column[c] == null ? 0 : column[c] - means[m]));
		return { row };
	};

	const unit = Array.from({ length: p }, (_, j) => Array.from({ length: p }, (_, i) => (i === j ? 1 : 0)));
	const fold = trained.map((_, i) => {
		const fitOn = trained.filter((__, j) => j !== i);
		const { row } = prepare(fitOn);
		const mean = percentile.filter((_, j) => j !== i).reduce((a, b) => a + b, 0) / (n - 1);
		const model = plsFit(
			fitOn.map(row),
			percentile.filter((_, j) => j !== i).map((v) => v - mean),
			PLS_MAX_COMPONENTS
		);
		return { model, mean, held: row(trained[i]) };
	});

	// Cross-validated fit (Q²: share of the outcome's spread predicted for downtowns left out).
	const avg = percentile.reduce((a, b) => a + b, 0) / n;
	const spread = percentile.reduce((sum, v) => sum + (v - avg) ** 2, 0);
	const fits = Array.from({ length: PLS_MAX_COMPONENTS }, (_, i) => {
		const count = i + 1;
		const predicted = fold.map((f) => f.mean + plsPredict(f.model, f.held, count));
		const press = percentile.reduce((sum, v, j) => sum + (v - predicted[j]) ** 2, 0);
		return { count, q2: 1 - press / spread, rho: spearman(predicted, percentile), predicted };
	});
	const best = fits.reduce((a, b) => (b.q2 > a.q2 ? b : a));

	const { row: fullRow } = prepare(trained);
	const fullModel = plsFit(trained.map(fullRow), percentile.map((v) => v - avg), best.count);
	const heldOut = new Map(trained.map((c, i) => [c, best.predicted[i]]));

	// The model is a straight-line fit, so a downtown whose profile is more extreme
	// than any it learned from can score past the ends of the scale (Vaughan's
	// comes out above the 100th percentile). `score` is that raw output; `predicted`
	// is the percentile it stands for, kept between 0 and 100. The fit statistics
	// above use the raw scores.
	const points = scored.map((c) => {
		const score = heldOut.get(c) ?? avg + plsPredict(fullModel, fullRow(c), best.count);
		return {
			city: cities[c],
			score,
			predicted: Math.min(100, Math.max(0, score)),
			actual: growthOf(cities[c]),
			heldOut: heldOut.has(c)
		};
	});

	// What the prediction leans on: the change in predicted percentile for a
	// one-standard-deviation rise in the measure, and how often its direction
	// survives dropping each downtown in turn.
	const coefficient = (model) => unit.map((e) => plsPredict(model, e, best.count));
	const full = coefficient(fullModel);
	const folds = fold.map((f) => coefficient(f.model));
	const drivers = rows
		.map((row, j) => ({
			measure: row.measure,
			coefficient: full[j],
			stable: folds.filter((b) => Math.sign(b[j]) === Math.sign(full[j])).length / folds.length
		}))
		.sort((a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient));

	return {
		points,
		drivers,
		components: best.count,
		fits: fits.map(({ count, q2, rho }) => ({ count, q2, rho })),
		q2: best.q2,
		rho: best.rho,
		trained: n,
		measures: p,
		left: cities.length - scored.length
	};
}
