import { describe, expect, it } from 'vitest';
import type { CslReference } from '#lib/types/csl';
import {
	buildPageItems,
	filterReferences,
	formatCitation,
	formatPersonName,
	getAccessLink,
	sortReferences,
	stripReadingStatusTags,
	summariseFacets,
	unifyTagVariants
} from '#lib/utils/references';
import { toReferenceListItem } from '#lib/utils/reference-index';

const references: CslReference[] = [
	{
		id: 'one',
		type: 'book',
		title: 'African Archives',
		author: [{ given: 'Ada', family: 'Lovelace' }],
		issued: { 'date-parts': [[2024]] },
		tags: ['Archives', 'Lu'],
		language: 'en',
		DOI: '10.1234/example'
	},
	{
		id: 'two',
		type: 'article-journal',
		title: 'Machine Learning in Dakar',
		author: [{ given: 'Grace', family: 'Hopper' }],
		issued: { 'date-parts': [[2022]] },
		tags: ['AI'],
		language: 'fr',
		URL: 'https://example.org/article'
	},
	{
		id: 'three',
		type: 'report',
		title: 'A local report',
		editor: [{ given: 'Pat', family: 'Editor' }]
	}
];

describe('reference utilities', () => {
	it('removes only exact reading-status workflow tags', () => {
		const cleaned = stripReadingStatusTags(references);

		expect(cleaned[0].tags).toEqual(['Archives']);
		expect(references[0].tags).toEqual(['Archives', 'Lu']);
	});

	it('combines search, type, year, tag, and language filters', () => {
		const result = filterReferences(references, {
			searchQuery: 'lovelace',
			selectedTypes: ['book'],
			selectedYears: ['2024'],
			selectedTags: ['Archives'],
			selectedLanguages: ['en']
		});

		expect(result.map((ref) => ref.id)).toEqual(['one']);
	});

	it('matches search terms against keywords as well as titles and authors', () => {
		const search = (searchQuery: string) =>
			filterReferences(references, {
				searchQuery,
				selectedTypes: [],
				selectedYears: [],
				selectedTags: [],
				selectedLanguages: []
			}).map((ref) => ref.id);

		expect(search('ai')).toEqual(['two']);
		expect(search('hopper')).toEqual(['two']);
		expect(search('undefined')).toEqual([]);
		// An edited volume has no author; its editors must still be findable.
		expect(search('pat editor')).toEqual(['three']);
	});

	it('formats personal and institutional names without placeholders', () => {
		expect(formatPersonName({ given: 'Ada', family: 'Lovelace' })).toBe('Ada Lovelace');
		expect(formatPersonName({ family: 'FRANCE 24', given: '' })).toBe('FRANCE 24');
		expect(formatPersonName({ family: 'UNESCO' })).toBe('UNESCO');
		expect(formatPersonName({ literal: 'World Bank' })).toBe('World Bank');
	});

	it('sorts a copy of references and keeps the source order intact', () => {
		const sorted = sortReferences(references, 'newest');

		expect(sorted.map((ref) => ref.id)).toEqual(['one', 'two', 'three']);
		expect(references.map((ref) => ref.id)).toEqual(['one', 'two', 'three']);
	});

	it('puts undated works last whichever way the years run', () => {
		expect(sortReferences(references, 'newest').map((ref) => ref.id)).toEqual([
			'one',
			'two',
			'three'
		]);
		expect(sortReferences(references, 'oldest').map((ref) => ref.id)).toEqual([
			'two',
			'one',
			'three'
		]);
	});

	it('orders works of one year by month and day, the less precise dates after', () => {
		const dated = (id: string, ...parts: [number, number?, number?]): CslReference => ({
			id,
			type: 'book',
			issued: { 'date-parts': [parts] }
		});
		const works = [
			dated('year', 2026),
			dated('march', 2026, 3),
			dated('nov-20', 2026, 11, 20),
			dated('nov', 2026, 11),
			dated('nov-3', 2026, 11, 3),
			dated('older', 2025, 12, 31)
		];
		expect(sortReferences(works, 'newest').map((ref) => ref.id)).toEqual([
			'nov-20',
			'nov-3',
			'nov',
			'march',
			'year',
			'older'
		]);
		expect(sortReferences(works, 'oldest').map((ref) => ref.id)).toEqual([
			'older',
			'march',
			'nov-3',
			'nov-20',
			'nov',
			'year'
		]);
	});

	it('finds works without a language through a facet value of their own', () => {
		const byLanguage = (...selectedLanguages: string[]) =>
			filterReferences(references, {
				searchQuery: '',
				selectedTypes: [],
				selectedYears: [],
				selectedTags: [],
				selectedLanguages
			}).map((ref) => ref.id);
		expect(byLanguage('unspecified')).toEqual(['three']);
		expect(byLanguage('en', 'unspecified')).toEqual(['one', 'three']);
	});

	it('merges keywords that differ in case or hyphenation, keeping the most used', () => {
		const tagged = (id: string, ...tags: string[]): CslReference => ({ id, type: 'book', tags });
		const { references: unified, tagAliases } = unifyTagVariants([
			tagged('a', 'generative AI', 'low resource'),
			tagged('b', 'generative ai', 'low-resource'),
			tagged('c', 'low resource', 'generative AI', 'generative ai')
		]);
		expect(unified.map((ref) => ref.tags)).toEqual([
			['generative AI', 'low resource'],
			['generative AI', 'low resource'],
			['low resource', 'generative AI']
		]);
		expect(tagAliases).toEqual({
			'generative ai': 'generative AI',
			'low-resource': 'low resource'
		});
	});

	it('summarises facets, limiting the keywords but not their total', () => {
		const summary = summariseFacets(references, 1);
		expect(summary.types).toEqual(['book', 'article-journal', 'report']);
		expect(summary.years).toEqual(['2024', '2022']);
		expect(summary.languages).toEqual(['en', 'fr', 'unspecified']);
		expect(summary.tagCounts).toEqual({ AI: 1 });
		expect(summary.tagTotal).toBe(3);
	});

	it('sorts by the first author, falling back to an editor or an institution', () => {
		const people: CslReference[] = [
			{ id: 'zed', type: 'book', author: [{ given: 'Zoe', family: 'Zed' }] },
			{ id: 'edited', type: 'book', editor: [{ given: 'Mo', family: 'Mbeki' }] },
			{ id: 'institution', type: 'report', author: [{ literal: 'African Union' }] },
			{ id: 'empty-authors', type: 'book', author: [], editor: [{ family: 'Bello' }] }
		];

		expect(sortReferences(people, 'author').map((ref) => ref.id)).toEqual([
			'institution',
			'empty-authors',
			'edited',
			'zed'
		]);
	});

	it('searches folded text and returns the same results on repeat queries', () => {
		const accented: CslReference[] = [
			{ id: 'accent', type: 'book', title: 'Études', author: [{ given: 'Kọ́lá', family: 'Błoch' }] }
		];
		const search = (searchQuery: string) =>
			filterReferences(accented, {
				searchQuery,
				selectedTypes: [],
				selectedYears: [],
				selectedTags: [],
				selectedLanguages: []
			}).map((ref) => ref.id);

		expect(search('bloch')).toEqual(['accent']);
		expect(search('ETUDES')).toEqual(['accent']);
		expect(search('kola')).toEqual(['accent']);
		expect(search('nothing')).toEqual([]);
		expect(search('')).toEqual(['accent']);
	});

	it('builds compact pagination with ellipses', () => {
		expect(buildPageItems(5, 10)).toEqual([1, 'ellipsis', 4, 5, 6, 'ellipsis', 10]);
	});

	it('formats citations and normalises access links', () => {
		expect(formatCitation(references[2])).toEqual({ authors: 'Pat Editor (ed)', year: 'n.d.' });
		expect(getAccessLink(references[0])).toBe('https://doi.org/10.1234/example');
		expect(getAccessLink(references[1])).toBe('https://example.org/article');
		expect(getAccessLink(references[2])).toBe('');
	});
});

describe('toReferenceListItem', () => {
	it('keeps a short abstract whole and marks it complete', () => {
		const item = toReferenceListItem({
			id: 'short',
			type: 'book',
			abstract: 'A brief note.'
		});

		expect(item.abstractPreview).toBe('A brief note.');
		expect(item.abstractIsComplete).toBe(true);
	});

	it('truncates a long abstract at a word boundary with an ellipsis', () => {
		const abstract = `${'word '.repeat(80)}final`;
		const item = toReferenceListItem({ id: 'long', type: 'book', abstract });

		expect(item.abstractIsComplete).toBe(false);
		expect(item.abstractPreview!.length).toBeLessThanOrEqual(301);
		expect(item.abstractPreview!.endsWith('…')).toBe(true);
		expect(item.abstractPreview).not.toMatch(/wor…$/);
	});

	it('omits the preview when there is no abstract and drops heavy fields', () => {
		const item = toReferenceListItem({
			id: 'bare',
			type: 'report',
			note: 'internal note',
			accessed: { 'date-parts': [[2026, 1, 1]] }
		});

		expect(item.abstractPreview).toBeUndefined();
		expect(item.abstractIsComplete).toBe(true);
		expect('note' in item).toBe(false);
		expect('accessed' in item).toBe(false);
	});
});
