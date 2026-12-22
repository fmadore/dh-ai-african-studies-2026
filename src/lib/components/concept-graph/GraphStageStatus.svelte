<script lang="ts">
	import { Spinner } from 'flowbite-svelte';

	/** Whether D3 or the layout failed to load, rather than still being on its way. */
	let { failed }: { failed: boolean } = $props();
</script>

{#if failed}
	<div class="loading-overlay graph-error" role="status">
		<p>The interactive graph could not be loaded.</p>
		<p>All concepts and connections are available in the text directory below.</p>
		<!-- A new document clears failed module imports retained by some browsers. -->
		<button class="graph-retry" onclick={() => window.location.reload()}>
			Reload page and retry
		</button>
	</div>
{:else}
	<div class="loading-overlay">
		<Spinner size="8" color="teal" />
		<p class="body-text-muted">Building concept network...</p>
	</div>
{/if}

<style>
	.loading-overlay {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-sm);
		z-index: 2;
	}

	.graph-error {
		padding: var(--space-lg);
		text-align: center;
		background: var(--graph-surface);
	}

	.graph-retry {
		min-height: 2.75rem;
		padding: var(--space-xs) var(--space-md);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-control);
		background: var(--graph-raised);
		color: var(--text-primary);
		cursor: pointer;
	}
</style>
