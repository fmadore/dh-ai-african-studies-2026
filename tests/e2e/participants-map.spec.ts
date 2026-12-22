import { expect, test } from './fixtures';
import { showMap, sitePath } from './helpers';
import sharp from 'sharp';
import type { Locator } from '@playwright/test';

/** Share of the canvas painted in pure green (`channel` 1) or blue (2). */
async function fillShare(canvas: Locator, channel: 1 | 2): Promise<number> {
	const { data, info } = await sharp(await canvas.screenshot())
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const other = channel === 1 ? 2 : 1;
	let colored = 0;
	for (let i = 0; i < data.length; i += info.channels) {
		if (data[i] < 30 && data[i + channel] > 220 && data[i + other] < 30) colored++;
	}
	return colored / (info.width * info.height);
}

test('basemap worker renders geometry through theme, zoom and resize changes', async ({
	page,
	isMobile
}) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	// A GeoJSON source exercises the real bundled worker without depending on
	// the public tile service. A background-only canvas must fail this test.
	await page.route('https://tiles.openfreemap.org/styles/*', async (route) => {
		const dark = route.request().url().endsWith('/dark');
		await route.fulfill({
			json: {
				version: 8,
				sources: {
					land: {
						type: 'geojson',
						data: {
							type: 'Feature',
							properties: {},
							geometry: {
								type: 'Polygon',
								coordinates: [
									[
										[-60, -40],
										[60, -40],
										[60, 70],
										[-60, 70],
										[-60, -40]
									]
								]
							}
						}
					}
				},
				layers: [
					{ id: 'background', type: 'background', paint: { 'background-color': '#ffffff' } },
					{
						id: 'land',
						type: 'fill',
						source: 'land',
						paint: { 'fill-color': dark ? '#0000ff' : '#00ff00' }
					}
				]
			}
		});
	});
	await page.goto(sitePath('/participants'));
	await showMap(page, isMobile);
	const map = page.locator('.map-canvas');
	await map.scrollIntoViewIfNeeded();
	const canvas = map.locator('canvas');
	await expect(canvas).toBeVisible();
	const originalCanvas = await canvas.elementHandle();
	for (const dark of [false, true, false]) {
		await page.evaluate((value) => document.documentElement.classList.toggle('dark', value), dark);
		await expect
			.poll(() => fillShare(canvas, dark ? 2 : 1), { timeout: 20_000 })
			.toBeGreaterThan(0.01);
		await expect(canvas).toHaveCount(1);
		await expect(originalCanvas!.evaluate((element) => element.isConnected)).resolves.toBe(true);
		await map.getByRole('button', { name: 'Zoom in', exact: true }).click();
		await page.setViewportSize({ width: dark ? 900 : 700, height: 850 });
	}
	await map.locator('.custom-map-marker').first().press('Enter');
	await expect(page.locator('.participant-popup')).toBeVisible();
	expect(errors).toEqual([]);
});

test('missing WebGL2 shows the participant directory fallback', async ({ page, isMobile }) => {
	await page.addInitScript(() => {
		const getContext = HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.getContext = function (
			this: HTMLCanvasElement,
			...args: Parameters<typeof getContext>
		) {
			if (String(args[0]).startsWith('webgl')) return null;
			return getContext.apply(this, args);
		} as typeof getContext;
	});
	await page.goto(sitePath('/participants'));
	await showMap(page, isMobile);
	await expect(page.getByText('The interactive map could not be loaded.')).toBeVisible();
	await expect(
		page.getByText(
			'The directory below lists every participant with their affiliation and country.'
		)
	).toBeVisible();
});

test('a theme flipped while the map chunks load is the only basemap requested', async ({
	page,
	isMobile
}) => {
	const styleRequests: string[] = [];
	await page.route('https://tiles.openfreemap.org/styles/*', async (route) => {
		const url = route.request().url();
		styleRequests.push(url);
		// Distinct colours, so the canvas shows which style the map settled on.
		const color = url.endsWith('/dark') ? '#0000ff' : '#00ff00';
		await route.fulfill({
			json: {
				version: 8,
				sources: {},
				layers: [{ id: 'background', type: 'background', paint: { 'background-color': color } }]
			}
		});
	});
	// Hold back the chunk that carries Leaflet, so the theme can change between
	// the map effect starting and the map existing. `leaflet-tile-container` is a
	// class name Leaflet sets at runtime, so minification keeps it, and no other
	// script chunk carries it. Should that
	// ever change, `held` stays false and the test fails below instead of
	// passing without having held anything back.
	let release!: () => void;
	const gate = new Promise<void>((resolve) => (release = resolve));
	let held = false;
	await page.route('**/*.js', async (route) => {
		const response = await route.fetch();
		const body = await response.text();
		if (body.includes('leaflet-tile-container')) {
			held = true;
			await gate;
		}
		await route.fulfill({ response, body });
	});

	await page.goto(sitePath('/participants'));
	await showMap(page, isMobile);
	// The map effect requested its chunks only after hydration, and one of
	// them is now in flight: the flip below lands mid-import for certain.
	await expect
		.poll(() => held, { message: 'no Leaflet chunk was intercepted, so nothing was held' })
		.toBe(true);
	expect(styleRequests).toEqual([]);
	await page.evaluate(() => document.documentElement.classList.add('dark'));
	release();

	const canvas = page.locator('.map-canvas canvas');
	await expect(canvas).toBeVisible();
	// Markers are added in the same task that sets mapReady, so by the time
	// they are visible the theme effect has run and issued any setStyle(); the
	// blue canvas then shows the map finished loading the dark style.
	await expect(page.locator('.custom-map-marker').first()).toBeAttached();
	await expect.poll(() => fillShare(canvas, 2), { timeout: 20_000 }).toBeGreaterThan(0.01);
	// A light style created mid-flip and then swapped by setStyle() could leave
	// a blank map; the map must start on the theme showing when it is built.
	expect(styleRequests.length).toBeGreaterThan(0);
	expect(styleRequests.every((url) => url.endsWith('/dark'))).toBe(true);
	await expect(page.getByText('The interactive map could not be loaded.')).toHaveCount(0);
});

test('a pin keeps the directory search and leaves a clean URL', async ({ page, isMobile }) => {
	await page.goto(sitePath('/participants'));
	await showMap(page, isMobile);
	await expect(page.getByLabel('Search participants')).toBeVisible();
	const marker = page.locator('.custom-map-marker').first();
	await marker.scrollIntoViewIfNeeded();
	await marker.press('Enter');
	const search = page.getByLabel('Search participants');
	await expect(search).toBeFocused();
	await expect(search).not.toHaveValue('');
	await expect(page).toHaveURL(new RegExp(`${sitePath('/participants')}$`));
	await expect(page.getByRole('status').filter({ hasText: 'of' })).toContainText('participants');
});

test('the map libraries load only once the map is near the viewport', async ({
	page,
	isMobile
}) => {
	test.skip(isMobile, 'phones load the map on request');
	// A short window keeps the map well below the fold.
	await page.setViewportSize({ width: 900, height: 90 });
	const styles: string[] = [];
	await page.route('https://tiles.openfreemap.org/styles/*', async (route) => {
		styles.push(route.request().url());
		await route.fulfill({ json: { version: 8, sources: {}, layers: [] } });
	});
	await page.goto(sitePath('/participants'));
	const map = page.locator('.map-canvas');
	const top = await map.evaluate((element) => element.getBoundingClientRect().top);
	expect(top, 'the map must start out of range for this test to mean anything').toBeGreaterThan(
		290
	);
	await page.waitForLoadState('networkidle');
	expect(styles).toEqual([]);
	await expect(page.locator('.custom-map-marker')).toHaveCount(0);
	await map.scrollIntoViewIfNeeded();
	await expect(page.locator('.custom-map-marker').first()).toBeAttached();
	await expect.poll(() => styles.length).toBeGreaterThan(0);
});

test('a phone loads the map only when asked, and hands it the focus', async ({
	page,
	isMobile
}) => {
	test.skip(!isMobile, 'wider screens load the map by themselves');
	const styles: string[] = [];
	await page.route('https://tiles.openfreemap.org/styles/*', async (route) => {
		styles.push(route.request().url());
		await route.fulfill({ json: { version: 8, sources: {}, layers: [] } });
	});
	await page.goto(sitePath('/participants'));
	const button = page.getByRole('button', { name: 'Show map' });
	await expect(button).toBeInViewport();
	const map = page.locator('.map-canvas');
	const waiting = (await map.boundingBox())!.height;
	// Neither time nor turning the phone counts as asking.
	await page.setViewportSize({ width: 844, height: 390 });
	await page.waitForLoadState('networkidle');
	expect(styles).toEqual([]);
	await expect(page.locator('.leaflet-container')).toHaveCount(0);

	await page.setViewportSize({ width: 390, height: 664 });
	await button.click();
	await expect(map).toBeFocused();
	await expect(page.locator('.custom-map-marker').first()).toBeAttached();
	await expect(page.locator('.map-prompt')).toHaveCount(0);
	expect((await map.boundingBox())!.height).toBeGreaterThan(waiting);
	await expect.poll(() => styles.length).toBeGreaterThan(0);
});
