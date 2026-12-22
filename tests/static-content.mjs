import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prerenderedMainText } from './helpers/prerendered-text.mjs';

for (const [route, expected] of [
	['participants', ['Albrecht Hofheinz', 'Frédérick Madore', 'Vincent Hiribarren']],
	[
		'schedule',
		[
			'Registration & Welcome Coffee',
			'Reflection on Day One',
			'Aims of Day 3',
			"What's Next / Conclusion"
		]
	],
	['position-paper/read', ['For Whom and For What Purpose?', 'References']]
]) {
	const text = prerenderedMainText(await readFile(`build/${route}.html`, 'utf8'));
	for (const phrase of expected) {
		assert.ok(text.includes(phrase), `${route}: missing prerendered content: ${phrase}`);
	}
}

// The references page prerenders its first 20 works; the index it fetches and
// the .bib a visitor without JavaScript downloads must each hold all of them.
const records = JSON.parse(await readFile('src/lib/data/references.json', 'utf8'));
const index = JSON.parse(await readFile('build/references/index.json', 'utf8'));
assert.equal(index.length, records.length, 'references/index.json: incomplete');
const bibliography = await readFile('build/references/bibliography.bib', 'utf8');
assert.equal(
	bibliography.match(/^@\w+\{/gm)?.length,
	records.length,
	'references/bibliography.bib: incomplete'
);
const referencesPage = await readFile('build/references.html', 'utf8');
assert.ok(
	referencesPage.includes('/references/bibliography.bib'),
	'references: no link to the complete bibliography'
);
console.log('Programme, directory, paper and bibliography are present before hydration.');
