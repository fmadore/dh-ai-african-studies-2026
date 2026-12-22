import { describe, expect, it } from 'vitest';
import { processPaper } from '#lib/reader/process-paper';

describe('footnote rendering', () => {
	it('numbers notes, links them both ways and reuses a repeated one', () => {
		const { html } = processPaper(
			'One[^1]. Two[^2]. Again[^1].\n\n[^1]: First note.\n\n[^2]: Second note.'
		);
		expect(html.match(/class="footnote-item"/g)).toHaveLength(2);
		expect(html).toContain('First note.');
		expect(html).toContain('href="#fn1" id="fnref1:1"');
		expect(html).toContain('href="#fnref1"');
	});

	it('escapes markup written inside a note', () => {
		const { html } = processPaper('One[^1].\n\n[^1]: A <script>note</script>.');
		expect(html).not.toContain('<script>');
	});
});
