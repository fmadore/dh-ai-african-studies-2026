import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { references } from '#lib/server/references';

export const prerender = true;

/**
 * The complete CSL records. The references page fetches them lazily — for
 * expanding an abstract past its preview and for Zotero export, never for the
 * collapsed list.
 */
export const GET: RequestHandler = () => json(references);
