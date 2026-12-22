import type { RequestHandler } from './$types';
import { references } from '#lib/server/references';
import { generateBibtex } from '#lib/utils/citation-export';

export const prerender = true;

/** The whole bibliography as a plain file, for readers without JavaScript. */
export const GET: RequestHandler = () =>
	new Response(generateBibtex(references), {
		headers: { 'content-type': 'application/x-bibtex; charset=utf-8' }
	});
