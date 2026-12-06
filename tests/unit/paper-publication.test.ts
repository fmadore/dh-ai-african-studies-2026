import { expect, it } from 'vitest';
import { paperPublicationDate, positionPaperMeta } from '#lib/data/position-paper-meta';
import { formatLongDate } from '#lib/utils/formatters';
import { createScholarlyMeta, createScholarlyArticleJsonLd } from '#lib/utils/seo';
import { paperScholarlyOptions } from '#lib/utils/paper-scholarly';

it('exports the published issue and pagination without advertising an unavailable PDF', () => {
	const options = { ...positionPaperMeta, abstractUrl: 'https://example.org/position-paper' };
	const tags = createScholarlyMeta(options);
	const value = (name: string) => tags.find((tag) => tag.name === name)?.content;
	expect(value('citation_abstract')).toBe(positionPaperMeta.abstract);
	expect(value('DC.description')).toBe(positionPaperMeta.abstract);
	expect(value('citation_publication_date')).toBe('2026/09/09');
	expect(value('citation_issue')).toBe('16');
	expect(value('citation_firstpage')).toBe('1');
	expect(value('citation_lastpage')).toBe('24');
	expect(value('citation_pdf_url')).toBeUndefined();
	expect(value('citation_fulltext_html_url')).toBeUndefined();
	expect(createScholarlyArticleJsonLd(options)).toMatchObject({
		datePublished: '2026-09-09',
		pageStart: '1',
		pageEnd: '24',
		isPartOf: {
			'@type': 'PublicationIssue',
			issueNumber: '16',
			isPartOf: { '@type': 'Periodical' }
		}
	});
});

it('points the landing page at its full-text HTML when there is one', () => {
	const tags = createScholarlyMeta({
		...positionPaperMeta,
		abstractUrl: 'https://example.org/position-paper',
		fullTextUrl: 'https://example.org/position-paper/read'
	});
	expect(tags.find((tag) => tag.name === 'citation_fulltext_html_url')?.content).toBe(
		'https://example.org/position-paper/read'
	);
});

it('prints the publication date as a calendar date in any time zone', () => {
	const zone = process.env.TZ;
	try {
		for (const tz of ['UTC', 'America/Los_Angeles', 'Pacific/Auckland']) {
			process.env.TZ = tz;
			expect(formatLongDate(paperPublicationDate)).toBe('9 September 2026');
		}
	} finally {
		// Assigning undefined would store the string "undefined".
		if (zone === undefined) delete process.env.TZ;
		else process.env.TZ = zone;
	}
	expect(positionPaperMeta.publicationDate).toBe(paperPublicationDate);
});

it('advertises citation_pdf_url only once the PDF is available', () => {
	const urls = { abstractUrl: 'https://example.org/position-paper' };
	const pdfUrl = (meta: typeof positionPaperMeta) =>
		createScholarlyMeta(paperScholarlyOptions(meta, urls)).find(
			(tag) => tag.name === 'citation_pdf_url'
		)?.content;
	expect(pdfUrl({ ...positionPaperMeta, pdfAvailable: false })).toBeUndefined();
	expect(pdfUrl({ ...positionPaperMeta, pdfAvailable: true })).toMatch(
		/^https:\/\/.+\/documents\/position-paper\.pdf$/
	);
});
