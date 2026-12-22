import { createMarkdownIt } from './markdown';
import { extractToc } from './toc-extractor';
import type { CitationReport } from './citations';
import type { ProcessedPaper } from './types';

/**
 * Parses the markdown source, links author-date citations to the paper's own
 * reference list, and returns the SSR HTML + TOC.
 *
 * Run at build time from the +page.server.ts load() function.
 */
export function processPaper(source: string): ProcessedPaper {
	let citations: CitationReport = { linked: 0, issues: [] };
	const md = createMarkdownIt((report) => {
		citations = report;
	});

	// Normalise line endings — markdown-it tolerates CRLF in most paths but our
	// custom inline rule works on raw character codes, so be safe.
	const normalised = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

	const env = {};
	const tokens = md.parse(normalised, env);
	const toc = extractToc(tokens);
	const html = md.renderer.render(tokens, md.options, env);

	return {
		html,
		toc,
		citations
	};
}
