<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import type { Photo, PhotoCategory } from '#lib/types/photo';
	import { resolveAssetPath } from '#lib/utils/paths';
	import { photoPositionLabel } from '#lib/data/photos';
	import { reveal } from '#lib/utils/reveal';
	import PhotoLightbox from '#lib/components/photo-viewer/PhotoLightbox.svelte';
	import { Heading, P, Button } from 'flowbite-svelte';
	import { ImageOutline } from 'flowbite-svelte-icons';

	let {
		photos,
		categories,
		initialCategory = 'All'
	}: {
		photos: Photo[];
		categories: PhotoCategory[];
		/** Seeded from `?day=` so the schedule can deep-link a single day. */
		initialCategory?: string;
	} = $props();

	/**
	 * Starts at 'All' so the prerendered markup and the first client render
	 * agree; the URL-derived category is applied after hydration. Seeding it
	 * during initialisation would render a different photo list on the client
	 * than the server produced.
	 */
	let activeCategory = $state<string>('All');

	// Effects run after hydration and also follow same-route URL navigation.
	$effect(() => {
		const next = categories.includes(initialCategory as PhotoCategory) ? initialCategory : 'All';
		if (next !== untrack(() => activeCategory)) {
			activeCategory = next;
			lightboxOpen = false;
			lightboxIndex = 0;
		}
	});
	let lightboxOpen = $state(false);
	let lightboxIndex = $state(0);
	// Read only imperatively (focus return), so plain bookkeeping, not state.
	const gridButtonRefs: HTMLButtonElement[] = [];

	/** The first row is the page's LCP: load it up front rather than lazily. */
	const EAGER_THUMBS = 4;

	let filteredPhotos = $derived(
		activeCategory === 'All' ? photos : photos.filter((p) => p.category === activeCategory)
	);

	let currentPhoto = $derived(filteredPhotos[lightboxIndex]);

	let categoryCounts = $derived.by(() => {
		const counts: Record<string, number> = { All: photos.length };
		for (const cat of categories) {
			counts[cat] = photos.filter((p) => p.category === cat).length;
		}
		return counts;
	});

	function openLightbox(index: number) {
		lightboxIndex = index;
		lightboxOpen = true;
	}

	function closeLightbox() {
		lightboxOpen = false;
		const btn = gridButtonRefs[lightboxIndex];
		if (btn) {
			requestAnimationFrame(() => btn.focus());
		}
	}

	function prevPhoto() {
		lightboxIndex = lightboxIndex <= 0 ? filteredPhotos.length - 1 : lightboxIndex - 1;
	}

	function nextPhoto() {
		lightboxIndex = lightboxIndex >= filteredPhotos.length - 1 ? 0 : lightboxIndex + 1;
	}

	// Preload adjacent images
	$effect(() => {
		if (!lightboxOpen || filteredPhotos.length <= 1) return;
		const prevIdx = lightboxIndex <= 0 ? filteredPhotos.length - 1 : lightboxIndex - 1;
		const nextIdx = lightboxIndex >= filteredPhotos.length - 1 ? 0 : lightboxIndex + 1;
		for (const idx of [prevIdx, nextIdx]) {
			const img = new Image();
			img.src = resolveAssetPath(filteredPhotos[idx].src) ?? '';
		}
	});

	function setCategory(cat: string) {
		activeCategory = cat;
		lightboxOpen = false;
		lightboxIndex = 0;
		if (typeof window === 'undefined') return;
		// A shallow, replacing navigation through SvelteKit's router (the native
		// history API conflicts with it): no load, no scroll, no history entry.
		const url = new URL(window.location.href);
		if (cat === 'All') url.searchParams.delete('day');
		else url.searchParams.set('day', cat);
		goto(url.pathname + url.search + url.hash, {
			state: page.state,
			shallow: true,
			replace: true
		}).catch(() => {
			// Superseded by a newer filter change before it settled; that one wins.
		});
	}

	/**
	 * Each cell takes width in proportion to its photo's own shape, which makes
	 * every row one height and leaves no holes: a justified gallery. Mixed grid
	 * spans left about 30% of it empty, and cropped the frames to do so.
	 */
	function aspectRatio(photo: Photo): string {
		const ratio = photo.width && photo.height ? photo.width / photo.height : 3 / 2;
		return ratio.toFixed(4);
	}

	/** Grouped by day, so the scroll always has a date attached. */
	let groupedPhotos = $derived.by(() => {
		const groups: { category: string; photos: { photo: Photo; index: number }[] }[] = [];
		filteredPhotos.forEach((photo, index) => {
			const last = groups.at(-1);
			if (last && last.category === photo.category) last.photos.push({ photo, index });
			else groups.push({ category: photo.category, photos: [{ photo, index }] });
		});
		return groups;
	});
</script>

<!-- Category filter pills (toggle buttons — not a tablist, which would require
     full tab keyboard semantics) -->
<div class="photo-filters" role="group" aria-label="Filter photos by day">
	<Button
		pill
		size="sm"
		color={activeCategory === 'All' ? 'secondary' : 'alternative'}
		outline={activeCategory === 'All'}
		aria-pressed={activeCategory === 'All'}
		onclick={() => setCategory('All')}
	>
		All <span class="ml-1 text-xs font-semibold">{categoryCounts.All}</span>
	</Button>
	{#each categories as cat (cat)}
		{@const count = categoryCounts[cat] ?? 0}
		{#if count > 0}
			<Button
				pill
				size="sm"
				color={activeCategory === cat ? 'secondary' : 'alternative'}
				outline={activeCategory === cat}
				aria-pressed={activeCategory === cat}
				onclick={() => setCategory(cat)}
			>
				{cat} <span class="ml-1 text-xs font-semibold">{count}</span>
			</Button>
		{/if}
	{/each}
</div>

<!-- Gallery -->
{#if filteredPhotos.length > 0}
	{#each groupedPhotos as group (group.category)}
		<section class="photo-day" aria-label={group.category}>
			<h2 class="photo-day__header">
				{group.category}
				<span class="photo-day__count">{group.photos.length}</span>
			</h2>
			<div class="photo-grid">
				{#each group.photos as { photo, index } (photo.id)}
					{@const delay = Math.min((index % 8) * 40, 320)}
					<div
						class="photo-cell animate-section-reveal"
						use:reveal
						style="--ratio: {aspectRatio(photo)}; transition-delay: {delay}ms"
					>
						<button
							type="button"
							class="photo-card"
							onclick={() => openLightbox(index)}
							bind:this={gridButtonRefs[index]}
							aria-label="View {photoPositionLabel(
								index,
								filteredPhotos.length,
								photo.category
							)}: {photo.alt}"
						>
							<img
								src={resolveAssetPath(photo.thumbnail ?? photo.src)}
								alt={photo.alt}
								width={photo.width}
								height={photo.height}
								loading={index < EAGER_THUMBS ? 'eager' : 'lazy'}
								fetchpriority={index === 0 ? 'high' : undefined}
								decoding="async"
								class="photo-card-image"
							/>
							{#if photo.caption}
								<span class="photo-card-overlay">{photo.caption}</span>
							{/if}
						</button>
					</div>
				{/each}
			</div>
		</section>
	{/each}
{:else}
	<!-- Reachable only through a stale or mistyped ?day= link: every category
	     with photos gets a pill, and the archive is complete. Past tense, with
	     a way back to the full gallery. -->
	<div class="empty-state">
		<div class="empty-state__icon">
			<ImageOutline class="size-icon-md" />
		</div>
		<Heading tag="h4" class="body-text-strong text-lg font-medium">
			No photos match this selection
		</Heading>
		<P class="body-text-muted mx-auto max-w-xs text-sm">
			Every photograph from the workshop is in the full gallery.
		</P>
		<Button color="primary" outline size="sm" onclick={() => setCategory('All')}>
			Show all photos
		</Button>
	</div>
{/if}

{#if lightboxOpen && currentPhoto}
	<PhotoLightbox
		photo={currentPhoto}
		index={lightboxIndex}
		total={filteredPhotos.length}
		onclose={closeLightbox}
		onprevious={prevPhoto}
		onnext={nextPhoto}
	/>
{/if}

<style>
	.photo-filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2xs);
		margin-bottom: var(--space-lg);
	}

	/* Day markers: the grouping already existed; making the label sticky keeps a
	   date attached to wherever the scroll happens to be. */
	.photo-day + .photo-day {
		margin-top: var(--space-xl);
	}

	.photo-day__header {
		position: sticky;
		top: var(--scroll-offset);
		z-index: var(--z-sticky);
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		margin-bottom: var(--space-sm);
		padding: var(--space-3xs) var(--space-sm);
		border-radius: var(--radius-full);
		/* Solid: glass is reserved for the site header and the lightbox chrome. */
		background-color: var(--surface-2);
		border: 1px solid var(--border-subtle);
		font-family: var(--font-family-display);
		font-weight: var(--font-weight-semibold);
		font-size: var(--text-sm);
		color: var(--text-primary);
	}

	.photo-day__count {
		font-variant-numeric: tabular-nums;
		font-weight: var(--font-weight-regular);
		color: var(--text-subtle);
	}

	/* Justified rows. A cell's basis and its share of the row's spare width are
	   both proportional to its photo's ratio, so all cells in a row end up the
	   same height. The pseudo-element absorbs the spare width of the last row,
	   whose few photos would otherwise be blown up to fill it. */
	.photo-grid {
		--row-height: clamp(8.5rem, 24vw, 15rem);
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2xs);
	}

	.photo-grid::after {
		content: '';
		flex: 1e4 1 0;
	}

	.photo-cell {
		flex: var(--ratio) 1 calc(var(--ratio) * var(--row-height));
		min-width: 0;
		content-visibility: auto;
		contain-intrinsic-size: auto calc(var(--ratio) * var(--row-height)) auto var(--row-height);
	}

	/* Card — no border, no radius, no shadow: the photograph is the object */
	.photo-card {
		position: relative;
		display: block;
		width: 100%;
		overflow: hidden;
		cursor: pointer;
		padding: 0;
		border: none;
		background: var(--bg-sunken);
		text-align: left;
		aspect-ratio: var(--ratio);
	}

	.photo-card-image {
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: transform var(--transition-slow);
	}

	.photo-card:hover .photo-card-image,
	.photo-card:focus-visible .photo-card-image {
		transform: scale(1.04);
	}

	/* Reduced motion keeps the caption fade, drops the zoom. */
	@media (prefers-reduced-motion: reduce) {
		.photo-card:hover .photo-card-image,
		.photo-card:focus-visible .photo-card-image {
			transform: none;
		}
	}

	.photo-card-overlay {
		position: absolute;
		inset: auto 0 0 0;
		background: linear-gradient(transparent, var(--bg-scrim));
		padding: var(--space-xl) var(--space-sm) var(--space-sm);
		color: #ffffff;
		font-size: var(--text-sm);
		font-weight: var(--font-weight-medium);
		opacity: 0;
		transition: opacity var(--transition-base);
	}

	.photo-card:hover .photo-card-overlay,
	.photo-card:focus-visible .photo-card-overlay {
		opacity: 1;
	}
</style>
