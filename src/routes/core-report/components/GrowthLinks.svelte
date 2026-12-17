<!-- Every measure ranked by how closely it tracks population growth, as bars
     that run right (rises with growth) or left (falls with growth) from a
     centre line. Bars within the noise floor are faded; measures that are
     growth by another name (new construction, population itself) are marked,
     because they will always top the list. Clicking a row plots it against
     growth in the relationship scatter. -->

<script>
	import { noiseFloor } from '../coreAnalysis.js';

	/**
	 * Props:
	 *   links       - from growthLinks(): [{ measure, rho, n, overlaps }], strongest first
	 *   hideOverlap - bindable: leave out measures that are growth by another name
	 *   onpick      - called with a measure when its row is clicked
	 */
	let { links = [], hideOverlap = $bindable(true), onpick = () => {} } = $props();

	const SHOWN = 12;
	let all = $state(false);

	const rows = $derived(hideOverlap ? links.filter((l) => !l.overlaps) : links);
	const visible = $derived(all ? rows : rows.slice(0, SHOWN));

	const sign = (r) => (r > 0 ? '+' : '−') + Math.abs(r).toFixed(2);
</script>

<div class="links">
	<div class="head">
		<span class="axis-label left">← falls where growth is higher</span>
		<label class="toggle">
			<input type="checkbox" bind:checked={hideOverlap} />
			Hide measures that are growth by another name
		</label>
		<span class="axis-label right">rises where growth is higher →</span>
	</div>

	{#each visible as link (link.measure.key)}
		{@const faded = Math.abs(link.rho) < noiseFloor(link.n)}
		<button
			type="button"
			class="row"
			class:is-faded={faded}
			title="Plot {link.measure.label} against population growth"
			onclick={() => onpick(link.measure)}
		>
			<span class="name">
				{link.measure.label}
				{#if link.overlaps}<span class="tag">≈ growth itself</span>{/if}
			</span>
			<span class="track">
				<span class="centre"></span>
				<span
					class="bar"
					class:is-negative={link.rho < 0}
					class:is-overlap={link.overlaps}
					style:width="{Math.abs(link.rho) * 50}%"
					style:left={link.rho < 0 ? `${50 - Math.abs(link.rho) * 50}%` : '50%'}
				></span>
			</span>
			<span class="value">{sign(link.rho)}</span>
		</button>
	{/each}

	{#if rows.length > SHOWN}
		<button type="button" class="more" onclick={() => (all = !all)}>
			{all ? 'Show fewer' : `Show all ${rows.length}`}
		</button>
	{/if}
</div>

<style>
	.links {
		max-width: 60rem;
		margin: 0 0 1.25rem;
	}

	.head {
		display: grid;
		grid-template-columns: minmax(8rem, 15rem) 1fr 3rem;
		align-items: end;
		gap: 0.75rem;
		margin-bottom: 0.375rem;
		font-size: 0.68rem;
		color: var(--core-text-muted);
	}

	.axis-label {
		grid-row: 1;
		font-weight: 600;
	}

	.axis-label.left {
		grid-column: 2;
		justify-self: start;
	}

	.axis-label.right {
		grid-column: 2;
		justify-self: end;
	}

	.toggle {
		grid-column: 1;
		grid-row: 1;
		display: flex;
		gap: 0.4rem;
		align-items: flex-start;
		line-height: 1.3;
		cursor: pointer;
	}

	.row {
		display: grid;
		grid-template-columns: minmax(8rem, 15rem) 1fr 3rem;
		align-items: center;
		gap: 0.75rem;
		width: 100%;
		padding: 0.2rem 0;
		border: none;
		background: transparent;
		font-family: Inter, sans-serif;
		color: var(--core-text-soft);
		text-align: left;
		cursor: pointer;
	}

	.row:hover .name,
	.row:focus-visible .name {
		color: #fff;
	}

	.row.is-faded {
		opacity: 0.4;
	}

	.name {
		font-size: 0.78rem;
		font-weight: 600;
		line-height: 1.25;
	}

	.tag {
		display: inline-block;
		margin-left: 0.25rem;
		font-size: 0.62rem;
		font-weight: 600;
		color: var(--core-text-muted);
		white-space: nowrap;
	}

	.track {
		position: relative;
		height: 0.75rem;
	}

	.centre {
		position: absolute;
		left: 50%;
		top: -2px;
		bottom: -2px;
		width: 1px;
		background: var(--core-text-faint);
	}

	.bar {
		position: absolute;
		top: 0;
		bottom: 0;
		border-radius: 2px;
		background: var(--brandLightBlue);
	}

	.bar.is-negative {
		background: var(--brandPink);
	}

	.bar.is-overlap {
		opacity: 0.45;
		background-image: repeating-linear-gradient(
			135deg,
			transparent 0 3px,
			rgba(4, 49, 74, 0.7) 3px 5px
		);
	}

	.value {
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
		color: var(--core-text-body);
		text-align: right;
	}

	.more {
		margin-top: 0.5rem;
		border: 1px solid var(--core-line);
		background: transparent;
		color: var(--core-text-soft);
		font-family: Inter, sans-serif;
		font-weight: 600;
		font-size: 0.75rem;
		padding: 0.35rem 0.75rem;
		border-radius: 999px;
		cursor: pointer;
	}

	.more:hover {
		color: #fff;
		border-color: var(--core-text-muted);
	}

	@media (max-width: 639px) {
		.head,
		.row {
			grid-template-columns: minmax(6.5rem, 9rem) 1fr 2.6rem;
			gap: 0.5rem;
		}

		.axis-label {
			display: none;
		}
	}
</style>
