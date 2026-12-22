<script lang="ts">
	import { Heading, P } from 'flowbite-svelte';
	import type { PositionPaperMeta } from '#lib/reader/types';
	import AuthorByline from '#lib/components/AuthorByline.svelte';
	import PaperKeywords from '#lib/components/PaperKeywords.svelte';
	import { resolveAssetPath } from '#lib/utils/paths';
	import { mediaCredit } from '#lib/data/photos';
	import { formatLongDate } from '#lib/utils/formatters';

	interface Props {
		meta: PositionPaperMeta;
	}

	let { meta }: Props = $props();

	let formattedDate = $derived(formatLongDate(meta.publicationDate));
</script>

<header class="reader-masthead">
	<p class="text-caption reader-masthead__eyebrow">
		{meta.journalTitle} · {meta.language.toUpperCase()}
	</p>

	<Heading tag="h1" class="heading-display heading-lg animate-hero-title pb-2 tracking-tight">
		{meta.title}
	</Heading>

	{#if meta.subtitle}
		<P class="text-lead animate-hero-subtitle text-muted-ink">{meta.subtitle}</P>
	{/if}

	<dl class="reader-masthead__meta">
		<div class="reader-masthead__authors">
			<dt class="text-caption">Authors</dt>
			<dd class="body-text-strong">
				<AuthorByline authors={meta.authors} />
			</dd>
		</div>
		<div>
			<dt class="text-caption">Published</dt>
			<dd class="body-text">{formattedDate}</dd>
		</div>
		{#if meta.issue}
			<div>
				<dt class="text-caption">Issue</dt>
				<dd class="body-text">{meta.issue}</dd>
			</div>
		{/if}
		{#if meta.doi}
			<div>
				<dt class="text-caption">DOI</dt>
				<dd class="body-text">
					<a
						class="link-secondary"
						href="https://doi.org/{meta.doi}"
						target="_blank"
						rel="noopener noreferrer"
					>
						{meta.doi}
					</a>
				</dd>
			</div>
		{/if}
	</dl>

	<section
		class="reader-masthead__abstract card-surface surface-padding-sm"
		aria-labelledby="abstract-heading"
	>
		<Heading tag="h2" id="abstract-heading" class="text-caption mb-2">Abstract</Heading>
		<P class="body-text prose-measure">{meta.abstract}</P>
		<PaperKeywords keywords={meta.keywords} />
	</section>

	<figure class="reader-masthead__photo">
		<!-- The 640px gallery thumbnail (35 KB) serves phones; wider layouts
		     fall back to the 1920px JPEG (320 KB). Sizes track the masthead
		     panel inside the 80rem reader column. -->
		<img
			src={resolveAssetPath('/images/photos/3V7A0875.jpg')}
			srcset="{resolveAssetPath('/images/photos/thumbs/3V7A0875.webp')} 640w, {resolveAssetPath(
				'/images/photos/3V7A0875.jpg'
			)} 1920w"
			sizes="(min-width: 85rem) 76rem, calc(100vw - 4rem)"
			alt="Workshop participants posing together on the outdoor steps at Xplanatorium Herrenhausen on Day 3."
			width="1920"
			height="1280"
			loading="lazy"
			decoding="async"
		/>
		<figcaption class="text-caption">
			Some of the workshop participants at Xplanatorium Herrenhausen. Photo by
			<a class="link-secondary" href={mediaCredit.url} target="_blank" rel="noopener noreferrer">
				{mediaCredit.name}
			</a>.
		</figcaption>
	</figure>
</header>

<style>
	.reader-masthead {
		display: flex;
		flex-direction: column;
		gap: var(--space-md);
	}
	.reader-masthead__eyebrow {
		margin: 0;
	}
	.reader-masthead__meta {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: var(--space-md);
		padding-block: var(--space-md);
		border-block: 1px solid var(--border-subtle);
		margin: 0;
	}
	/* A byline this long needs the full measure, not a 12rem column. */
	.reader-masthead__authors {
		grid-column: 1 / -1;
	}
	.reader-masthead__meta dt {
		margin-block-end: var(--space-3xs);
	}
	.reader-masthead__meta dd {
		margin: 0;
	}
	.reader-masthead__photo {
		margin: 0;
	}
	.reader-masthead__photo img {
		display: block;
		width: 100%;
		height: auto;
		border-radius: var(--radius-md);
	}
	.reader-masthead__photo figcaption {
		margin-block-start: var(--space-xs);
	}
</style>
