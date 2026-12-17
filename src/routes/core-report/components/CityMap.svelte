<!-- A map of the case study downtowns. Used twice: large, as the way into the
     report (pick a downtown), and small beside a profile, coloured by whatever
     measure the chapter on screen is about, so the downtown can be seen against
     the others. Either way a click on a pin chooses that downtown. -->

<script>
	import 'mapbox-gl/dist/mapbox-gl.css';
	import { onMount } from 'svelte';
	import { format, population } from '../coreMetrics.js';
	import { CITY_COORDS, ramp } from '../profileData.js';

	/**
	 * Props:
	 *   cities       - the downtowns to pin (those without a known position are skipped)
	 *   selectedCity - bindable city key
	 *   metric       - optional { label, get, format }: colours pins by each core's value
	 *   compact      - the small version beside a profile
	 */
	let { cities = [], selectedCity = $bindable(null), metric = null, compact = false } = $props();

	const TOKEN =
		'pk.eyJ1IjoiY2FuYWRpYW51cmJhbmluc3RpdHV0ZSIsImEiOiJjbG95bzJiMG4wNW5mMmlzMjkxOW5lM241In0.o8ZurilZ00tGHXFV-gLSag';

	let container = $state();
	let map;
	let mapboxgl;
	let loaded = $state(false);

	const pinned = $derived(cities.filter((city) => CITY_COORDS[city.key]));

	// Biggest downtowns first, so their labels win when pins crowd together.
	const order = $derived(
		new Map(
			[...pinned]
				.sort(
					(a, b) =>
						(population(b.now.downtown) ?? 0) - (population(a.now.downtown) ?? 0)
				)
				.map((city, i) => [city.key, i])
		)
	);

	const values = $derived(
		metric ? new Map(pinned.map((city) => [city.key, metric.get(city.now.downtown)])) : null
	);
	const range = $derived.by(() => {
		if (!values) return null;
		const present = [...values.values()].filter((v) => v != null && Number.isFinite(v));
		return present.length ? [Math.min(...present), Math.max(...present)] : null;
	});

	const data = $derived({
		type: 'FeatureCollection',
		features: pinned.map((city) => {
			const value = values?.get(city.key);
			const t = range && value != null && range[1] > range[0] ? (value - range[0]) / (range[1] - range[0]) : 0.5;
			return {
				type: 'Feature',
				properties: {
					key: city.key,
					name: city.name,
					color: metric ? (value == null ? '#5f8296' : ramp(t)) : '#00adf2',
					text: metric ? `${metric.label}: ${format(value, metric.format)}` : '',
					selected: city.key === selectedCity ? 1 : 0,
					order: city.key === selectedCity ? -1 : (order.get(city.key) ?? 99)
				},
				geometry: { type: 'Point', coordinates: CITY_COORDS[city.key] }
			};
		})
	});

	onMount(() => {
		let removed = false;
		(async () => {
			mapboxgl = (await import('mapbox-gl')).default;
			if (removed) return;
			mapboxgl.accessToken = TOKEN;

			map = new mapboxgl.Map({
				container,
				style: 'mapbox://styles/mapbox/dark-v11',
				projection: 'mercator',
				bounds: [
					[-142, 41],
					[-50, 62]
				],
				fitBoundsOptions: { padding: compact ? 14 : 24 },
				scrollZoom: false,
				attributionControl: false,
				cooperativeGestures: false
			});
			map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');
			map.addControl(new mapboxgl.AttributionControl({ customAttribution: 'Canadian Urban Institute', compact: true }));

			map.on('load', () => {
				// The base map names cities of its own; ours are the ones that matter here.
				for (const layer of map.getStyle().layers) {
					if (/settlement|place-label|airport/.test(layer.id)) map.setLayoutProperty(layer.id, 'visibility', 'none');
				}
				map.addSource('cities', { type: 'geojson', data });
				map.addLayer({
					id: 'city-halo',
					type: 'circle',
					source: 'cities',
					paint: {
						'circle-radius': ['case', ['==', ['get', 'selected'], 1], compact ? 17 : 20, compact ? 10 : 13],
						'circle-color': ['get', 'color'],
						'circle-opacity': ['case', ['==', ['get', 'selected'], 1], 0.3, 0.16]
					}
				});
				map.addLayer({
					id: 'city-dot',
					type: 'circle',
					source: 'cities',
					paint: {
						'circle-radius': ['case', ['==', ['get', 'selected'], 1], compact ? 8 : 9, compact ? 5 : 6],
						'circle-color': ['get', 'color'],
						'circle-stroke-color': '#ffffff',
						'circle-stroke-width': ['case', ['==', ['get', 'selected'], 1], 2.5, 1]
					}
				});
				map.addLayer({
					id: 'city-label',
					type: 'symbol',
					source: 'cities',
					layout: {
						'text-field': ['get', 'name'],
						'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
						'text-size': compact ? 10.5 : 12,
						'text-offset': [0, 1],
						'text-anchor': 'top',
						'symbol-sort-key': ['get', 'order']
					},
					paint: {
						'text-color': '#ffffff',
						'text-halo-color': 'rgba(2, 30, 46, 0.9)',
						'text-halo-width': 1.4
					}
				});

				const popup = new mapboxgl.Popup({ closeButton: false, closeOnClick: false, offset: 14 });
				map.on('mouseenter', 'city-dot', (e) => {
					map.getCanvas().style.cursor = 'pointer';
					const { name, text } = e.features[0].properties;
					popup
						.setLngLat(e.features[0].geometry.coordinates)
						.setHTML(`<strong>${name}</strong>${text ? `<br>${text}` : '<br>Click to open its profile'}`)
						.addTo(map);
				});
				map.on('mouseleave', 'city-dot', () => {
					map.getCanvas().style.cursor = '';
					popup.remove();
				});
				map.on('click', 'city-dot', (e) => {
					selectedCity = e.features[0].properties.key;
					popup.remove();
				});
				loaded = true;
			});
		})();

		return () => {
			removed = true;
			map?.remove();
		};
	});

	$effect(() => {
		const next = data;
		if (loaded) map.getSource('cities')?.setData(next);
	});
</script>

<div class="frame" class:is-compact={compact}>
	<div bind:this={container} class="map" role="application" aria-label="Map of the case study downtowns"></div>
	{#if !loaded}<div class="loading">Loading map…</div>{/if}
</div>

<style>
	.frame {
		position: relative;
		height: 31rem;
		border-radius: 1rem;
		overflow: hidden;
		border: 1px solid var(--core-line);
		background: #0a2433;
	}

	.frame.is-compact {
		height: 21rem;
		border-radius: 0;
		border: none;
	}

	.map {
		position: absolute;
		inset: 0;
	}

	.loading {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		font-size: 0.8rem;
		color: var(--core-text-muted);
		pointer-events: none;
	}

	:global(.mapboxgl-popup-content) {
		font-family: Inter, sans-serif;
		font-size: 0.75rem;
		line-height: 1.4;
		color: #002940;
		padding: 0.5rem 0.75rem;
		border-radius: 0.5rem;
	}

	@media (max-width: 639px) {
		.frame {
			height: 24rem;
		}
	}
</style>
