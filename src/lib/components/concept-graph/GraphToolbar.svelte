<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import GraphFilters from './GraphFilters.svelte';
	import GraphSearch from './GraphSearch.svelte';

	/** The counts and group filters, with the search box beside them. */
	type Props = ComponentProps<typeof GraphFilters> & ComponentProps<typeof GraphSearch>;

	let { nodes, onselect, ...filters }: Props = $props();
</script>

<div class="graph-toolbar">
	<GraphFilters {...filters} />
	<GraphSearch {nodes} {onselect} />
</div>

<style>
	/* Toolbar: stats + search on one row, filters below */
	.graph-toolbar {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: var(--space-xs);
		align-items: center;
	}

	.graph-toolbar :global(.stats-bar) {
		grid-column: 1;
		grid-row: 1;
		justify-content: flex-start;
	}

	.graph-toolbar :global(.search-bar) {
		grid-column: 2;
		grid-row: 1;
	}

	.graph-toolbar :global(.group-filters) {
		grid-column: 1 / -1;
		grid-row: 2;
	}

	@media (max-width: 640px) {
		.graph-toolbar {
			grid-template-columns: 1fr;
		}

		.graph-toolbar :global(.search-bar) {
			grid-column: 1;
			grid-row: 1;
			max-width: 100%;
		}

		.graph-toolbar :global(.stats-bar) {
			grid-row: 2;
		}

		.graph-toolbar :global(.group-filters) {
			grid-column: 1;
			grid-row: 3;
		}
	}
</style>
