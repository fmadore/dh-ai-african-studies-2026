import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { references } from '#lib/server/references';
import { toReferenceListItem } from '#lib/utils/reference-index';

export const prerender = true;

/**
 * The lean index of every work, which the references page fetches as soon as it
 * hydrates. Search, facets, sorting and paging all run on it.
 */
export const GET: RequestHandler = () => json(references.map(toReferenceListItem));
