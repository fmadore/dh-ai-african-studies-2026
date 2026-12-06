/**
 * Pure filtering / sorting / pagination helpers for the references page.
 */

import type { CslName, CslReference } from '#lib/types/csl';
import { getCslYear } from '#lib/utils/citation-export';
import { foldForSearch } from '#lib/utils/text';

/** "Given Family", or an institution's single-field name as written. */
export function formatPersonName(name: CslName): string {
	return [name.given, name.family].filter(Boolean).join(' ') || name.literal || '';
}

/**
 * Zotero reading-status tags that are workflow metadata, not subject tags.
 * Matched exactly — prefix matching would swallow legitimate tags like
 * "Lusophone Africa".
 */
const READING_STATUS_TAGS = new Set(['Lu', 'Non lu', 'À lire', 'To read']);

export function stripReadingStatusTags(refs: CslReference[]): CslReference[] {
	return refs.map((ref) => ({
		...ref,
		tags: Array.isArray(ref.tags) ? ref.tags.filter((t) => !READING_STATUS_TAGS.has(t)) : ref.tags
	}));
}

export interface ReferenceFilters {
	searchQuery: string;
	selectedTypes: string[];
	selectedYears: string[];
	selectedTags: string[];
	selectedLanguages: string[];
}

/* The helpers are structural so they serve both the full CSL records and the
 * lean ReferenceListItem index the page actually renders from. */
type Filterable = Pick<
	CslReference,
	'title' | 'author' | 'editor' | 'type' | 'issued' | 'tags' | 'language'
>;
type Sortable = Pick<CslReference, 'issued' | 'title' | 'author' | 'editor'>;

/*
 * The folded haystack depends only on the record, never on the query, so it is
 * built once per record rather than for every record on every keystroke. Keyed
 * weakly by the record object: the page's index is immutable page data.
 */
const searchTextCache = new WeakMap<Filterable, string>();

function searchText(ref: Filterable): string {
	let text = searchTextCache.get(ref);
	if (text === undefined) {
		// Title, author, keyword: what the search field's placeholder promises.
		// Editors count as authors here: an edited volume has no other creator.
		text = foldForSearch(
			[
				ref.title,
				...(ref.author?.map(formatPersonName) ?? []),
				...(ref.editor?.map(formatPersonName) ?? []),
				...(ref.tags ?? [])
			].join(' ')
		);
		searchTextCache.set(ref, text);
	}
	return text;
}

/** The sort name of a record's first creator: an author, else an editor. */
function firstCreatorName(ref: Sortable): string {
	const creator = ref.author?.[0] ?? ref.editor?.[0];
	return creator?.family || creator?.literal || '';
}

export function filterReferences<T extends Filterable>(
	references: T[],
	filters: ReferenceFilters
): T[] {
	const query = foldForSearch(filters.searchQuery.trim());

	return references.filter((ref) => {
		const matchesSearch = query === '' || searchText(ref).includes(query);

		const matchesType =
			filters.selectedTypes.length === 0 || filters.selectedTypes.includes(ref.type);

		const year = getCslYear(ref.issued);
		const matchesYear =
			filters.selectedYears.length === 0 || (year !== null && filters.selectedYears.includes(year));

		const refTags = ref.tags || [];
		const matchesTags =
			filters.selectedTags.length === 0 ||
			filters.selectedTags.some((tag) => refTags.includes(tag));

		const matchesLanguage =
			filters.selectedLanguages.length === 0 ||
			(ref.language != null && filters.selectedLanguages.includes(ref.language));

		return matchesSearch && matchesType && matchesYear && matchesTags && matchesLanguage;
	});
}

export type ReferenceSort = 'newest' | 'oldest' | 'title' | 'author';

export function sortReferences<T extends Sortable>(references: T[], sort: string): T[] {
	const numericYear = (ref: Sortable): number | null => {
		const year = Number(ref.issued?.['date-parts']?.[0]?.[0]);
		return Number.isFinite(year) && year > 0 ? year : null;
	};
	/** Undated works go last in either direction rather than heading "oldest". */
	const byYear = (a: Sortable, b: Sortable, direction: 1 | -1) => {
		const yearA = numericYear(a);
		const yearB = numericYear(b);
		if (yearA === null || yearB === null)
			return (yearA === null ? 1 : 0) - (yearB === null ? 1 : 0);
		return direction * (yearA - yearB);
	};

	return [...references].sort((a, b) => {
		switch (sort) {
			case 'newest':
				return byYear(a, b, -1);
			case 'oldest':
				return byYear(a, b, 1);
			case 'title':
				return (a.title || '').localeCompare(b.title || '');
			case 'author':
				return firstCreatorName(a).localeCompare(firstCreatorName(b));
			default:
				return 0;
		}
	});
}

/** Compact pagination model: first, last, current ±1, with ellipses */
export function buildPageItems(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
	const pages: (number | 'ellipsis')[] = [];
	if (totalPages <= 7) {
		for (let i = 1; i <= totalPages; i++) pages.push(i);
		return pages;
	}
	pages.push(1);
	if (currentPage > 3) pages.push('ellipsis');
	const start = Math.max(2, currentPage - 1);
	const end = Math.min(totalPages - 1, currentPage + 1);
	for (let i = start; i <= end; i++) pages.push(i);
	if (currentPage < totalPages - 2) pages.push('ellipsis');
	pages.push(totalPages);
	return pages;
}

export function formatCitation(ref: Pick<CslReference, 'author' | 'editor' | 'issued'>): {
	authors: string;
	year: string;
} {
	let authors = 'Unknown Author';

	if (ref.author && ref.author.length > 0) {
		authors = ref.author.map(formatPersonName).join(', ');
	} else if (ref.editor && ref.editor.length > 0) {
		const editorNames = ref.editor.map(formatPersonName).join(', ');
		authors = `${editorNames} (ed${ref.editor.length > 1 ? 's' : ''})`;
	}

	const year = getCslYear(ref.issued) ?? 'n.d.';
	return { authors, year };
}

export function getAccessLink(ref: Pick<CslReference, 'DOI' | 'URL'>): string {
	if (ref.DOI) {
		return ref.DOI.startsWith('http') ? ref.DOI : `https://doi.org/${ref.DOI}`;
	}
	const url = ref.URL || '';
	return /^https?:\/\//.test(url) ? url : '';
}
