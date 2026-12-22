import type { Author } from '#lib/utils/seo';
import type { CitationReport } from './citations';

export interface TocItem {
	level: 2 | 3;
	id: string;
	text: string;
}

export interface ProcessedPaper {
	/** Server-rendered HTML string. */
	html: string;
	/** Headings (H2/H3) flattened for TOC rendering. */
	toc: TocItem[];
	/** How the author-date citation linker fared; logged at build time. */
	citations: CitationReport;
}

export interface PositionPaperMeta {
	title: string;
	subtitle?: string;
	authors: Author[];
	/**
	 * Note on how the byline is ordered, shown behind a marker after the last
	 * author. Bibliographic rather than editorial, so it lives with `authors`.
	 */
	authorshipNote?: string;
	/** ISO 8601 date, e.g. '2026-04-15'. */
	publicationDate: string;
	/** ISO 8601 date of last revision, if any. */
	revisedDate?: string;
	abstract: string;
	keywords: string[];
	/** BCP 47 language tag, e.g. 'en'. */
	language: string;
	/** Publisher name — the journal/series. */
	publisher: string;
	/** Parent periodical / series title. */
	journalTitle: string;
	/** Number within the journal or publication series (not a volume). */
	issue?: string;
	pageStart?: string;
	pageEnd?: string;
	doi?: string;
	issn?: string;
	/**
	 * The paper's own reuse terms, set by the publishing series — deliberately
	 * not the site licence. While undefined the landing page says the terms
	 * follow on publication rather than guessing at them.
	 */
	licence?: { name: string; url: string };
	/** Static asset path to the PDF. */
	pdfPath: string;
	/** Flip to `true` once the PDF is uploaded. */
	pdfAvailable: boolean;
}

export type ReaderFontFamily = 'sans' | 'serif' | 'accessible';
export type ReaderFontSize = 90 | 100 | 115 | 130;
