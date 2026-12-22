import { readdirSync } from 'node:fs';
import { parse } from 'node:path';
import { expect, it } from 'vitest';
import { photoDescriptions } from '#lib/data/photo-descriptions';
import { loadWorkshopPhotos } from '#lib/server/photos';

it('describes every gallery photo, and only those, in words of its own', async () => {
	const files = readdirSync('static/images/photos').filter((file) => /\.jpe?g$/i.test(file));
	expect(Object.keys(photoDescriptions).sort()).toEqual(
		files.map((file) => parse(file).name).sort()
	);
	const alts = (await loadWorkshopPhotos()).map((photo) => photo.alt);
	expect(new Set(alts).size).toBe(files.length);
	for (const alt of alts) expect(alt.length, alt).toBeLessThanOrEqual(160);
});
