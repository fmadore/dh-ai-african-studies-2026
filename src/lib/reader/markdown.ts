import markdownit, { type MarkdownIt } from 'markdown-it';
import footnote from 'markdown-it-footnote';
import anchor from 'markdown-it-anchor';
import GithubSlugger from 'github-slugger';
import { createCitationRule, type CitationReport } from './citations';
import { SITE_BASE_URL } from '#lib/utils/seo/constants';

/**
 * Builds a configured markdown-it instance for the position paper.
 *
 * Features:
 *  - standard `[^1]` footnotes
 *  - heading anchors on H2/H3 via github-slugger (used by the TOC extractor)
 *  - a stable `data-footnote-ref` attribute on every footnote marker, for reader.css
 *  - author-date citations linked to the paper's own reference list
 */
export function createMarkdownIt(onCitationReport?: (_report: CitationReport) => void): MarkdownIt {
	const md = markdownit({
		html: false,
		linkify: true,
		typographer: true
	});

	// `typographer` bundles two core rules. `smartquotes` is kept as a safety net
	// for hand-edits, but `replacements` is disabled: it rewrites `(c)` as `©`,
	// which mangles the paper's `(a) Access + (b) Governance + (c) Sovereignty`
	// label. Its useful substitutions (`---`, `--`, `...`) have nothing to do
	// here — the markdown is converted from .docx and already carries literal
	// em dashes, en dashes, and ellipses.
	md.core.ruler.disable('replacements');

	md.use(footnote);
	md.use(anchor, {
		level: [2, 3],
		slugify: (() => {
			const slugger = new GithubSlugger();
			return (str: string) => slugger.slug(str);
		})(),
		permalink: false,
		tabIndex: false
	});
	// Registered last so its core rule runs at the end of the chain, after
	// linkify and smartquotes have settled the text it scans.
	md.use(createCitationRule(onCitationReport));

	const defaultLinkOpen = md.renderer.rules.link_open;
	md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
		const token = tokens[idx];
		const href = String(token.attrGet('href') ?? '');
		if (/^(?:https?:)?\/\//i.test(href)) {
			const url = new URL(href, SITE_BASE_URL);
			const site = new URL(SITE_BASE_URL);
			const internal =
				url.origin === site.origin &&
				(url.pathname === site.pathname || url.pathname.startsWith(`${site.pathname}/`));
			if (!internal) {
				token.attrSet('target', '_blank');
				token.attrSet('rel', 'noopener noreferrer');
			}
		}
		return defaultLinkOpen
			? defaultLinkOpen(tokens, idx, options, env, self)
			: self.renderToken(tokens, idx, options);
	};

	// Render footnote refs ourselves so the `data-footnote-ref` styling hook is
	// emitted directly, rather than being spliced into the plugin's output
	// string afterwards. The anchor name and caption still come from
	// markdown-it-footnote's own helpers, so ids and backrefs stay consistent
	// with the notes list it renders at the end of the document.
	md.renderer.rules.footnote_ref = (tokens, idx, options, env, self) => {
		const meta = (tokens[idx].meta ?? {}) as { subId?: number };
		const anchor = self.rules.footnote_anchor_name?.(tokens, idx, options, env, self) ?? '';
		const caption = self.rules.footnote_caption?.(tokens, idx, options, env, self) ?? '';
		const backrefId = meta.subId ? `${anchor}:${meta.subId}` : anchor;

		return `<sup class="footnote-ref" data-footnote-ref><a href="#fn${anchor}" id="fnref${backrefId}">${caption}</a></sup>`;
	};

	// Wrap the footnote block in an <aside> for semantics + styling scope.
	const defaultBlockOpen = md.renderer.rules.footnote_block_open;
	md.renderer.rules.footnote_block_open = (tokens, idx, options, env, self) => {
		const inner = defaultBlockOpen
			? defaultBlockOpen(tokens, idx, options, env, self)
			: '<hr class="footnotes-sep"><section class="footnotes"><ol class="footnotes-list">';
		return `<aside class="reader-footnotes" aria-labelledby="reader-footnotes-heading"><h2 id="reader-footnotes-heading" class="reader-footnotes-heading">Notes</h2>${inner.replace('<hr class="footnotes-sep">', '')}`;
	};
	const defaultBlockClose = md.renderer.rules.footnote_block_close;
	md.renderer.rules.footnote_block_close = (tokens, idx, options, env, self) => {
		const inner = defaultBlockClose
			? defaultBlockClose(tokens, idx, options, env, self)
			: '</ol></section>';
		return `${inner}</aside>`;
	};

	return md;
}
