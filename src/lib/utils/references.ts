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

/** Case, hyphenation and spacing apart, the same keyword. */
function tagVariantKey(tag: string): string {
	return tag
		.normalize('NFKC')
		.toLowerCase()
		.replace(/[\s\-\u2010-\u2015_]+/g, ' ')
		.trim();
}

const capitals = (tag: string) => tag.replace(/[^\p{Lu}]/gu, '').length;
const hyphens = (tag: string) => tag.replace(/[^-]/g, '').length;

/**
 * Merge keywords that differ only in case or hyphenation ("generative AI",
 * "generative ai"), which Zotero keeps apart: each spelling was a facet of its
 * own, and choosing one hid the works filed under the other. The most used
 * spelling wins; ties go to the one with more capitals, then more hyphens.
 */
export function unifyTagVariants(refs: CslReference[]): {
	references: CslReference[];
	tagAliases: Record<string, string>;
} {
	const counts = new Map<string, number>();
	for (const tag of refs.flatMap((ref) => ref.tags ?? []))
		counts.set(tag, (counts.get(tag) ?? 0) + 1);

	const preferred = new Map<string, string>();
	for (const [tag, count] of counts) {
		const key = tagVariantKey(tag);
		const current = preferred.get(key);
		const rank =
			current === undefined
				? 1
				: count - counts.get(current)! ||
					capitals(tag) - capitals(current) ||
					hyphens(tag) - hyphens(current) ||
					(tag < current ? 1 : -1);
		if (rank > 0) preferred.set(key, tag);
	}

	const tagAliases: Record<string, string> = {};
	for (const tag of [...counts.keys()].sort()) {
		const canonical = preferred.get(tagVariantKey(tag))!;
		if (canonical !== tag) tagAliases[tag] = canonical;
	}

	return {
		references: refs.map((ref) =>
			ref.tags ? { ...ref, tags: [...new Set(ref.tags.map((tag) => tagAliases[tag] ?? tag))] } : ref
		),
		tagAliases
	};
}

export interface ReferenceFacetSummary {
	types: string[];
	years: string[];
	/** Language codes present, with UNSPECIFIED_LANGUAGE last when any record has none. */
	languages: string[];
	/** Works per keyword; only the most used ones when built with a limit. */
	tagCounts: Record<string, number>;
	/** How many keywords there are in all, whatever the limit. */
	tagTotal: number;
}

/** Everything the facets panel offers, from the full records or the lean index. */
export function summariseFacets(
	refs: Pick<CslReference, 'type' | 'issued' | 'tags' | 'language'>[],
	tagLimit = Infinity
): ReferenceFacetSummary {
	const distinct = (values: (string | null | undefined)[]) => [
		...new Set(values.filter((value): value is string => Boolean(value)))
	];
	const counts = new Map<string, number>();
	for (const tag of refs.flatMap((ref) => ref.tags ?? []))
		counts.set(tag, (counts.get(tag) ?? 0) + 1);
	const ranked = [...counts].sort(
		([a, countA], [b, countB]) =>
			countB - countA || a.toLowerCase().localeCompare(b.toLowerCase(), 'en')
	);
	const languages = distinct(refs.map((ref) => ref.language)).sort();
	if (refs.some((ref) => !ref.language)) languages.push(UNSPECIFIED_LANGUAGE);

	return {
		types: distinct(refs.map((ref) => ref.type)),
		years: distinct(refs.map((ref) => getCslYear(ref.issued)))
			.sort()
			.reverse(),
		languages,
		tagCounts: Object.fromEntries(tagLimit === Infinity ? ranked : ranked.slice(0, tagLimit)),
		tagTotal: ranked.length
	};
}

/** The references page opens on this many works; the prerendered page holds them. */
export const DEFAULT_PAGE_SIZE = 20;

/**
 * Facet value for records without a language in Zotero. Two in five have none,
 * and choosing "English" dropped them without a word; as an option of its own
 * the gap is visible and those works stay reachable.
 */
export const UNSPECIFIED_LANGUAGE = 'unspecified';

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
			filters.selectedLanguages.includes(ref.language || UNSPECIFIED_LANGUAGE);

		return matchesSearch && matchesType && matchesYear && matchesTags && matchesLanguage;
	});
}

export type ReferenceSort = 'newest' | 'oldest' | 'title' | 'author';

export function sortReferences<T extends Sortable>(references: T[], sort: string): T[] {
	const datePart = (ref: Sortable, index: number): number | null => {
		const part = Number(ref.issued?.['date-parts']?.[0]?.[index]);
		return Number.isFinite(part) && part > 0 ? part : null;
	};
	/**
	 * Year, then month, then day. At each step a work without that part goes
	 * last in either direction: undated works never head "oldest", and one dated
	 * "2026" follows those with a known month instead of posing as January.
	 */
	const byDate = (a: Sortable, b: Sortable, direction: 1 | -1) => {
		for (let index = 0; index < 3; index++) {
			const partA = datePart(a, index);
			const partB = datePart(b, index);
			if (partA === null || partB === null) {
				if (partA === partB) return 0;
				return partA === null ? 1 : -1;
			}
			if (partA !== partB) return direction * (partA - partB);
		}
		return 0;
	};

	return [...references].sort((a, b) => {
		switch (sort) {
			case 'newest':
				return byDate(a, b, -1);
			case 'oldest':
				return byDate(a, b, 1);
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
