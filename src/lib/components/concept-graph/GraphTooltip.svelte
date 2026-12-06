<script lang="ts">
	import type { ConceptNode } from '#lib/types/concept-graph';
	import { GROUP_COLORS } from './graph-config';

	interface Props {
		node: ConceptNode;
		/** Position within the graph stage, in CSS pixels. */
		x: number;
		y: number;
		/** Stage size, so the tooltip stays inside it near the edges. */
		boundsWidth: number;
		boundsHeight: number;
	}

	let { node, x, y, boundsWidth, boundsHeight }: Props = $props();

	const OFFSET = 14;
	const MARGIN = 4;
	let width = $state(0);
	let height = $state(0);

	/* Beside the pointer by default; flipped to its left near the right edge,
	   and held inside the stage vertically. */
	let left = $derived(
		x + OFFSET + width > boundsWidth - MARGIN ? Math.max(MARGIN, x - OFFSET - width) : x + OFFSET
	);
	let top = $derived(
		Math.max(MARGIN, Math.min(y - 10, Math.max(MARGIN, boundsHeight - height - MARGIN)))
	);
</script>

<div
	class="graph-tooltip"
	style="left: {left}px; top: {top}px;"
	bind:offsetWidth={width}
	bind:offsetHeight={height}
>
	<div class="tooltip-label">{node.label}</div>
	<div class="tooltip-meta">
		<span class="tooltip-dot" style="background-color: {GROUP_COLORS[node.group]}"></span>
		<span class="tooltip-group">{node.group}</span>
	</div>
	<div class="tooltip-stats">
		{node.degree} connection{node.degree !== 1 ? 's' : ''}
		{#if node.seed}
			<span class="tooltip-seed">· Seed</span>
		{/if}
	</div>
</div>

<style>
	.graph-tooltip {
		position: absolute;
		pointer-events: none;
		z-index: var(--z-dropdown);
		background: var(--bg-raised);
		border: 1px solid var(--border-default);
		border-radius: var(--radius-lg);
		padding: var(--space-2xs) var(--space-xs);
		box-shadow: var(--shadow-md);
		max-width: 14rem;
		white-space: nowrap;
	}

	.tooltip-label {
		font-size: var(--text-sm);
		font-weight: var(--font-weight-semibold);
		color: var(--text-primary);
		line-height: var(--leading-snug);
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tooltip-meta {
		display: flex;
		align-items: center;
		gap: 0.25rem;
		margin-top: 0.125rem;
	}

	.tooltip-dot {
		width: 0.375rem;
		height: 0.375rem;
		border-radius: var(--radius-full);
		flex-shrink: 0;
	}

	.tooltip-group {
		font-size: var(--text-xs);
		color: var(--text-subtle);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tooltip-stats {
		font-size: var(--text-xs);
		color: var(--text-subtle);
		margin-top: var(--space-3xs);
	}

	.tooltip-seed {
		color: var(--accent);
		font-weight: var(--font-weight-medium);
	}
</style>
