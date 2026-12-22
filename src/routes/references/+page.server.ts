import type { PageServerLoad } from './$types';
import { references, tagAliases } from '#lib/server/references';
import { DEFAULT_PAGE_SIZE, sortReferences, summariseFacets } from '#lib/utils/references';
import { toReferenceListItem } from '#lib/utils/reference-index';

/**
 * Only what the first paint shows: the newest works and the facets with their
 * most-used keywords. The page used to inline the index of every work, close
 * to 400 KB of HTML that grew with each discovery run to display twenty cards;
 * the rest now arrives from /references/index.json once the page is up.
 */
export const load: PageServerLoad = () => ({
	total: references.length,
	newest: sortReferences(references, 'newest').slice(0, DEFAULT_PAGE_SIZE).map(toReferenceListItem),
	facets: summariseFacets(references, 16),
	/** Spellings merged into another, so older shared links keep working. */
	tagAliases
});
