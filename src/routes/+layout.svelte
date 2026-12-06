<script lang="ts">
	import '../app.css';
	import Header from '#lib/components/Header.svelte';
	import Footer from '#lib/components/Footer.svelte';
	import ScrollToTop from '#lib/components/ScrollToTop.svelte';
	import { page } from '$app/state';

	let { children } = $props();

	// Route ids, not pathnames: an unknown URL ending in /embed renders the
	// 404 page (route id null) and must keep the site chrome.
	let isEmbed = $derived(page.route.id === '/concepts/embed');
	/* The dot mesh is direct visual competition for the concept map's own
	   node-link stage, so that one page runs without it. */
	let suppressMesh = $derived(page.route.id === '/concepts');
</script>

{#if isEmbed}
	{@render children?.()}
{:else}
	<div class="app-shell bg-page flex min-h-screen flex-col" class:app-shell--no-mesh={suppressMesh}>
		<a class="skip-link" href="#main-content">Skip to main content</a>

		<!-- Navigation -->
		<Header />

		<!-- Main Content -->
		<main id="main-content" class="relative z-10 flex-1" tabindex="-1">
			{@render children?.()}
		</main>

		<!-- Footer -->
		<Footer />
	</div>

	<ScrollToTop />
{/if}

<style>
	.skip-link {
		position: fixed;
		z-index: var(--z-notification);
		inset-block-start: var(--space-sm);
		inset-inline-start: var(--space-md);
		padding: var(--space-xs) var(--space-sm);
		border-radius: var(--radius-control);
		background: var(--surface-ink);
		color: var(--color-gray-50);
		font-size: var(--text-sm);
		font-weight: var(--font-weight-semibold);
		text-decoration: none;
		transform: translateY(calc(-100% - var(--space-md)));
		transition: transform var(--transition-micro);
	}

	.skip-link:focus-visible {
		transform: translateY(0);
	}

	/* Still parked off-screen until focused, but it appears in place rather
	   than sliding in. */
	@media (prefers-reduced-motion: reduce) {
		.skip-link {
			transition: none;
		}
	}
</style>
