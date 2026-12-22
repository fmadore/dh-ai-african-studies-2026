import { expect, test } from './fixtures';
import { sitePath } from './helpers';

// Positions are measured below, so nothing may still be sliding into place.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

test('gallery rows are filled edge to edge and no photo is cropped', async ({ page }) => {
	await page.goto(sitePath('/photos'));
	await expect(page.locator('.photo-grid').first()).toBeVisible();
	const grids = await page.locator('.photo-grid').evaluateAll((elements) =>
		elements.map((grid) => {
			const { right } = grid.getBoundingClientRect();
			const rows = new Map<number, DOMRect[]>();
			for (const cell of grid.querySelectorAll('.photo-cell')) {
				const box = cell.getBoundingClientRect();
				const top = Math.round(box.top);
				rows.set(top, [...(rows.get(top) ?? []), box]);
			}
			// Only the last row of a day may stop short.
			const full = [...rows.values()].slice(0, -1);
			return {
				rows: rows.size,
				gap: Math.max(...full.map((row) => right - row.at(-1)!.right)),
				uneven: Math.max(
					...full.map(
						(row) => Math.max(...row.map((b) => b.height)) - Math.min(...row.map((b) => b.height))
					)
				)
			};
		})
	);
	expect(grids).toHaveLength(3);
	for (const grid of grids) {
		expect(grid.rows).toBeGreaterThan(1);
		// The spacer that holds the last row back may take a sliver elsewhere
		expect(grid.gap).toBeLessThan(80);
		expect(grid.uneven).toBeLessThan(2);
	}
	const distortion = await page.locator('.photo-card img').evaluateAll((images) =>
		Math.max(
			...images.map((element) => {
				const image = element as HTMLImageElement;
				const natural = Number(image.getAttribute('width')) / Number(image.getAttribute('height'));
				return Math.abs(image.clientWidth / image.clientHeight / natural - 1);
			})
		)
	);
	expect(distortion).toBeLessThan(0.02);
});

test('photo buttons say what each picture shows', async ({ page }) => {
	await page.goto(sitePath('/photos'));
	const names = await page
		.locator('.photo-card')
		.evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label') ?? ''));
	expect(names[0]).toMatch(/^View photo 1 of 64, Day 1: \S.{20,}/);
	const descriptions = names.map((name) => name.split(': ').slice(1).join(': '));
	expect(new Set(descriptions).size).toBe(64);
});

test('hero text and page content share one left edge', async ({ page, isMobile }) => {
	test.skip(isMobile, 'the containers only diverge on wide screens');
	await page.setViewportSize({ width: 1440, height: 900 });
	for (const route of ['/', '/about', '/participants', '/schedule']) {
		await page.goto(sitePath(route));
		const left = (selector: string) =>
			page
				.locator(selector)
				.first()
				.evaluate((element) => element.getBoundingClientRect().left);
		const footer = await left('footer h2, footer h3, footer p');
		expect(Math.abs((await left('main h1')) - footer), route).toBeLessThan(2);
	}
});

test('the three programme days share one row of tabs equally', async ({ page }) => {
	await page.goto(sitePath('/schedule'));
	const tabs = page.getByRole('tab');
	await expect(tabs).toHaveCount(3);
	const boxes = await tabs.evaluateAll((elements) =>
		elements.map((element) => {
			const { top, height, width } = element.getBoundingClientRect();
			return {
				top: Math.round(top),
				height,
				width,
				clipped: element.scrollWidth > element.clientWidth + 1
			};
		})
	);
	expect(new Set(boxes.map((box) => box.top)).size).toBe(1);
	const widths = boxes.map((box) => box.width);
	expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(2);
	for (const box of boxes) {
		expect(box.height).toBeGreaterThanOrEqual(44);
		expect(box.clipped).toBe(false);
	}
});

test('accent labels are teal, not the grey of ordinary labels', async ({ page }) => {
	await page.goto(sitePath('/publications'));
	const colors = await page
		.locator('.text-label.text-accent')
		.first()
		.evaluate((element) => {
			const probe = document.createElement('p');
			probe.className = 'text-label';
			element.after(probe);
			const plain = getComputedStyle(probe).color;
			probe.remove();
			return { accent: getComputedStyle(element).color, plain };
		});
	expect(colors.accent).not.toBe(colors.plain);
});

test('the reader keeps its abstract to a readable measure', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto(sitePath('/position-paper/read'));
	const ratio = await page
		.getByText('African Studies scholars have been', { exact: false })
		.first()
		.evaluate((element) => {
			const probe = document.createElement('span');
			probe.style.cssText = 'position:absolute;width:1ch';
			element.append(probe);
			const ch = probe.getBoundingClientRect().width;
			probe.remove();
			return element.getBoundingClientRect().width / ch;
		});
	expect(ratio).toBeLessThanOrEqual(69);
});

test('the About menu returns to its first entry at the top of the page', async ({
	page,
	isMobile
}) => {
	test.skip(isMobile, 'the section menu is a desktop control');
	await page.goto(sitePath('/about'));
	const active = page.locator('.section-nav .active');
	const first = (await page.locator('.section-nav a').first().textContent())!.trim();
	await expect(active).toHaveText(first);
	await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
	await expect(active).not.toHaveText(first);
	await page.evaluate(() => window.scrollTo(0, 0));
	await expect(active).toHaveText(first);
});
