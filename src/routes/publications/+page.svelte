<script lang="ts">
	import PageHero from '#lib/components/PageHero.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import AppButton from '#lib/components/AppButton.svelte';
	import AuthorByline from '#lib/components/AuthorByline.svelte';
	import { positionPaperMeta } from '#lib/data/position-paper-meta';
	import {
		citingPublications,
		conferenceContributions,
		featuredReport,
		reports
	} from '#lib/data/publications';
	import { formatLongDate } from '#lib/utils/formatters';
	import { createSeoMeta, createWebPageJsonLd } from '#lib/utils/seo';
	import { resolveAppPath, resolveAssetPath } from '#lib/utils/paths';

	const seo = createSeoMeta({
		title: 'Publications & reports',
		description:
			'Publications from and referring to the Hanover workshop on digital humanities and AI in African Studies, with workshop reports, news coverage and talks.',
		path: '/publications'
	});
	const jsonLd = createWebPageJsonLd({
		name: seo.title,
		description: seo.description,
		url: seo.canonical
	});
</script>

<SeoHead {seo} {jsonLd} />

{#snippet readLink(item: { url: string; action: string })}
	<a class="read-link" href={item.url} target="_blank" rel="noopener noreferrer">
		{item.action} <span aria-hidden="true">↗</span>
	</a>
{/snippet}

<PageHero
	eyebrow="Outcomes"
	title="Publications & reports"
	lede="The workshop’s collective position paper, publications drawing on its discussions, reports and conference contributions."
	width="wide"
	size="compact"
/>

<div class="padding-inline-section archive">
	<div class="content-width-wide">
		<section class="paper-lead" aria-labelledby="paper-title">
			<p class="text-label text-accent">
				Central workshop outcome · Published {formatLongDate(positionPaperMeta.publicationDate)}
			</p>
			<h2 id="paper-title">
				<a href={resolveAppPath('/position-paper')}>{positionPaperMeta.title}</a>
			</h2>
			<p class="prose-serif">
				The workshop’s central outcome is a collectively authored position paper on the purposes,
				responsibilities and conditions of digital humanities and AI in African studies.
			</p>
			<div class="paper-authors"><AuthorByline authors={positionPaperMeta.authors} /></div>
			<p class="paper-publication">
				<em>{positionPaperMeta.journalTitle}</em>, issue {positionPaperMeta.issue}, pp. {positionPaperMeta.pageStart}–{positionPaperMeta.pageEnd}
				· {positionPaperMeta.publisher}
			</p>
			{#if positionPaperMeta.doi}
				<p class="paper-doi">
					DOI: <a
						class="link-secondary"
						href="https://doi.org/{positionPaperMeta.doi}"
						target="_blank"
						rel="noopener noreferrer"
					>
						{positionPaperMeta.doi}
					</a>
				</p>
			{/if}
			<div class="paper-action">
				<AppButton href={resolveAppPath('/position-paper/read')}>Read the position paper</AppButton>
				<AppButton variant="secondary" href={resolveAppPath('/position-paper')}>
					Publication details and downloads
				</AppButton>
			</div>
		</section>
		<section class="conference" aria-labelledby="related-publications-title">
			<div>
				<h2 id="related-publications-title" class="heading-section">
					Publications referring to the workshop
				</h2>
				<p class="prose-serif-sm">
					Scholarship that cites the workshop or draws on its discussions.
				</p>
			</div>
			<div class="contributions">
				{#each citingPublications as item (item.url)}
					<article>
						<p class="text-label text-accent">{item.type} · {item.language}</p>
						<h3 lang={item.titleLang}>
							<a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a>
						</h3>
						<p class="byline">{item.authors}</p>
						<p class="text-caption">
							<em>{item.journal}</em>
							{item.issue} · <time datetime={item.datetime}>{item.date}</time>
						</p>
						<p class="prose-serif-sm">{item.description}</p>
						{@render readLink(item)}
					</article>
				{/each}
			</div>
		</section>

		<section class="reports" aria-labelledby="reports-title">
			<h2 id="reports-title" class="heading-section">Reports &amp; coverage</h2>
			<article class="feature">
				<figure>
					<a
						href={featuredReport.url}
						target="_blank"
						rel="noopener noreferrer"
						aria-label="Read {featuredReport.title}"
					>
						<img
							src={resolveAssetPath(featuredReport.image.src)}
							alt={featuredReport.image.alt}
							width={featuredReport.image.width}
							height={featuredReport.image.height}
						/>
					</a>
					<figcaption class="text-caption">{featuredReport.image.caption}</figcaption>
				</figure>
				<div class="feature-copy">
					<p class="text-label text-accent">{featuredReport.type} · {featuredReport.language}</p>
					<h3>
						<a href={featuredReport.url} target="_blank" rel="noopener noreferrer">
							{featuredReport.title}
						</a>
					</h3>
					<p class="subtitle">{featuredReport.subtitle}</p>
					<p class="byline">{featuredReport.authors}</p>
					<p class="text-caption">
						{featuredReport.venue} ·
						<time datetime={featuredReport.datetime}>{featuredReport.date}</time>
					</p>
					<p class="prose-serif">{featuredReport.description}</p>
					{@render readLink(featuredReport)}
				</div>
			</article>

			<div class="report-grid">
				{#each reports as report (report.url)}
					<article class="report">
						{#if report.image}
							<a
								class="report-preview"
								href={report.url}
								target="_blank"
								rel="noopener noreferrer"
								aria-label="Read {report.title}"
							>
								<img
									src={resolveAssetPath(report.image.src)}
									alt={report.image.alt}
									width={report.image.width}
									height={report.image.height}
									loading="lazy"
								/>
							</a>
						{/if}
						<p class="text-label text-accent">{report.type} · {report.language}</p>
						<h3 lang={report.titleLang}>
							<a href={report.url} target="_blank" rel="noopener noreferrer">{report.title}</a>
						</h3>
						<p class="byline">{report.authors}</p>
						<p class="text-caption">
							{report.venue} · <time datetime={report.datetime}>{report.date}</time>
						</p>
						<p class="prose-serif-sm">{report.description}</p>
						{@render readLink(report)}
					</article>
				{/each}
			</div>
		</section>

		<section class="conference" aria-labelledby="conference-title">
			<div>
				<h2 id="conference-title" class="heading-section">Conference contributions</h2>
				<p class="prose-serif-sm">Sessions that carried the workshop’s discussions further.</p>
			</div>
			<div class="contributions">
				{#each conferenceContributions as talk (talk.event)}
					<article>
						<p class="text-label text-accent">{talk.event} · {talk.language}</p>
						<h3 lang={talk.titleLang}>{talk.title}</h3>
						<p class="text-caption">
							<time datetime={talk.datetime}>{talk.date}</time> · {talk.place}
						</p>
						<p class="byline">{talk.authors}</p>
						{#if talk.chairs}
							<p class="chairs">Co-chairs: {talk.chairs}</p>
						{/if}
						{#each talk.abstract ?? [] as paragraph (paragraph)}
							<p class="prose-serif-sm">{paragraph}</p>
						{/each}
						{#if talk.session}
							<p class="prose-serif-sm">
								Presented in the session <span lang={talk.session.lang}>{talk.session.title}</span>
								at the <span lang={talk.session.lang}>{talk.session.conference}</span>.
							</p>
						{/if}
					</article>
				{/each}
			</div>
		</section>
	</div>
</div>

<style>
	.archive {
		padding-block: var(--space-lg) var(--space-4xl);
	}
	.paper-lead {
		padding: var(--space-2xl);
		background: var(--bg-sunken);
		border-radius: var(--radius-panel);
	}
	.paper-lead h2 {
		max-width: 30ch;
		font-size: clamp(2rem, 3vw, 3rem);
		margin-top: var(--space-sm);
	}
	.paper-lead .prose-serif {
		max-width: 68ch;
	}
	.paper-action {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		margin-top: var(--space-lg);
	}
	.paper-action > :global(a) {
		max-width: 100%;
		white-space: normal;
		text-align: center;
	}
	.paper-authors {
		margin-block: var(--space-md) var(--space-sm);
		font-size: var(--text-base);
		line-height: var(--leading-relaxed);
		color: var(--text-primary);
	}
	.paper-publication,
	.paper-doi {
		margin-block: var(--space-xs);
		font-size: var(--text-sm);
		line-height: var(--leading-relaxed);
		color: var(--text-secondary);
	}
	.feature {
		display: grid;
		grid-template-columns: minmax(0, 12rem) minmax(0, 1fr);
		gap: var(--space-3xl);
		align-items: center;
		padding: var(--space-xl);
		margin-top: var(--space-lg);
		border: 1px solid var(--border-default);
		border-radius: var(--radius-card);
	}
	figure {
		margin: 0;
		min-width: 0;
	}
	figure a {
		display: block;
		max-width: 23rem;
		margin-inline: auto;
	}
	figure img {
		display: block;
		width: 100%;
		height: auto;
		border: 1px solid var(--border-default);
	}
	figcaption {
		text-align: center;
		margin-top: var(--space-sm);
	}
	.feature-copy {
		min-width: 0;
	}
	h2,
	h3 {
		font-family: var(--font-family-display);
		font-weight: 600;
		line-height: 1.2;
		text-wrap: balance;
	}
	.feature h3 {
		font-size: clamp(1.375rem, 1.6vw, 1.75rem);
		margin-block: var(--space-sm);
	}
	h2 a,
	h3 a {
		color: var(--text-primary);
		text-decoration: none;
	}
	h2 a:hover,
	h3 a:hover {
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}
	.subtitle {
		font-size: var(--text-xl);
		color: var(--text-secondary);
		line-height: 1.5;
		margin-bottom: var(--space-lg);
	}
	.byline {
		font-weight: 600;
		margin-block: var(--space-md) var(--space-2xs);
	}
	.prose-serif,
	.prose-serif-sm {
		margin-top: var(--space-md);
	}
	.read-link {
		display: inline-flex;
		gap: var(--space-sm);
		align-items: center;
		min-height: 2.75rem;
		margin-top: var(--space-md);
		color: var(--text-accent);
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 0.25em;
	}
	.reports {
		margin-top: var(--space-3xl);
	}
	.report-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-xl);
		margin-top: var(--space-lg);
	}
	.report {
		padding: var(--space-xl);
		background: var(--bg-raised);
		border: 1px solid var(--border-default);
		border-radius: var(--radius-card);
	}
	.report-preview {
		display: block;
		max-width: 14rem;
		margin-bottom: var(--space-lg);
	}
	.report-preview img {
		display: block;
		width: 100%;
		height: auto;
		border: 1px solid var(--border-default);
	}
	h3 {
		font-size: clamp(1.375rem, 1.6vw, 1.75rem);
		margin-top: var(--space-sm);
	}
	.conference {
		display: grid;
		grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
		gap: var(--space-3xl);
		padding-block: var(--space-2xl);
		margin-top: var(--space-3xl);
		border-block: 1px solid var(--border-default);
	}
	.conference .text-caption {
		margin-top: var(--space-sm);
	}
	.contributions > article + article {
		margin-top: var(--space-2xl);
		padding-top: var(--space-2xl);
		border-top: 1px solid var(--border-default);
	}
	.chairs {
		font-size: var(--text-sm);
		color: var(--text-secondary);
	}
	@media (max-width: 700px) {
		.feature,
		.report-grid,
		.conference {
			grid-template-columns: minmax(0, 1fr);
		}
		.feature,
		.conference {
			gap: var(--space-xl);
		}
		.feature,
		.paper-lead {
			padding: var(--space-lg);
		}
		figure a {
			max-width: 10rem;
		}
	}
</style>
