import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const buildDirectory = path.resolve('build');
const budgets = {
	// ~53 KiB: Tailwind scans only the Flowbite folders in use (was ~70), and
	// the unused typography plugin and dead utilities are gone (was ~55)
	cssGzipBytes: 60 * 1024,
	// The map stack (Leaflet, MapLibre and its worker) is two thirds of the
	// JavaScript, loads on one page and changes only with a dependency bump. In a
	// single total it left the site's own code 4 KiB of room, so any update to
	// either could fail the build over the other.
	javascriptGzipBytes: 245 * 1024,
	mapJavascriptGzipBytes: 500 * 1024,
	// Page data is inlined in the HTML, which no script budget sees: the
	// references page had grown to ~100 KiB that way. The paper reader is exempt:
	// its ~130 KiB is the text of the paper.
	largestHtmlGzipBytes: 60 * 1024,
	// Static import descendants are eager even when absent from the HTML.
	// Dynamic imports have a separate ceiling; this does not imply that a
	// component waits for interaction before requesting them.
	largestEagerAssetGzipBytes: 60 * 1024,
	largestLazyAssetGzipBytes: 300 * 1024,
	largestRouteJavascriptGzipBytes: 180 * 1024
};

async function filesIn(directory) {
	const entries = await readdir(directory, { withFileTypes: true });
	const files = await Promise.all(
		entries.map(async (entry) => {
			const file = path.join(directory, entry.name);
			return entry.isDirectory() ? filesIn(file) : [file];
		})
	);
	return files.flat();
}

const allFiles = await filesIn(buildDirectory);
const assets = allFiles.filter((file) => /\.(?:css|js)$/u.test(file));

const manifest = JSON.parse(
	await readFile('.svelte-kit/output/client/.vite/manifest.json', 'utf8')
);
const byFile = new Map(Object.entries(manifest).map(([key, value]) => [value.file, key]));
const byBasename = new Map([...byFile].map(([file, key]) => [path.basename(file), key]));
function staticAssets(roots) {
	const seen = new Set();
	const files = new Set();
	function visit(key) {
		if (seen.has(key) || !manifest[key]) return;
		seen.add(key);
		const chunk = manifest[key];
		files.add(chunk.file);
		for (const file of [...(chunk.css || []), ...(chunk.assets || [])]) files.add(file);
		for (const imported of chunk.imports || []) visit(imported);
	}
	for (const root of roots) visit(root);
	return files;
}

const htmlFiles = allFiles.filter((file) => file.endsWith('.html'));
const markup = await Promise.all(htmlFiles.map((file) => readFile(file, 'utf8')));
const eagerNames = new Set();
const routeAssets = markup.map((html) => {
	const roots = new Set();
	for (const match of html.matchAll(/[\w.-]+\.(?:css|js)/gu)) {
		eagerNames.add(match[0]);
		const key = byBasename.get(match[0]);
		if (key) roots.add(key);
	}
	// SvelteKit also lists its initially hydrated route modules by node ID.
	const nodeIds = html.match(/node_ids:\s*\[([\d,\s]*)\]/)?.[1];
	for (const id of nodeIds?.match(/\d+/g) || []) {
		for (const [key, chunk] of Object.entries(manifest)) {
			if (chunk.name === `nodes/${id}` || (/\/nodes\//.test(key) && key.endsWith(`/${id}.js`)))
				roots.add(key);
		}
	}
	const files = staticAssets(roots);
	for (const file of files) eagerNames.add(path.basename(file));
	return files;
});

const sizedAssets = await Promise.all(
	assets.map(async (file) => ({
		// Manifest entries use '/', so key build files the same way on Windows.
		file: path.relative(buildDirectory, file).split(path.sep).join('/'),
		extension: path.extname(file),
		eager: eagerNames.has(path.basename(file)),
		gzipBytes: gzipSync(await readFile(file)).length,
		bytes: (await stat(file)).size
	}))
);

const total = (extension) =>
	sizedAssets
		.filter((asset) => asset.extension === extension)
		.reduce((sum, asset) => sum + asset.gzipBytes, 0);
const cssGzipBytes = total('.css');
// Recognised by class names the libraries set at runtime, which survive
// minification, and by the worker's file name.
const isMapAsset = async (file) =>
	/maplibre/.test(path.basename(file)) ||
	/leaflet-tile-container|maplibregl-canvas/.test(await readFile(file, 'utf8'));
const mapFiles = new Set();
for (const asset of sizedAssets)
	if (asset.extension === '.js' && (await isMapAsset(path.join(buildDirectory, asset.file))))
		mapFiles.add(asset);
const mapJavascriptGzipBytes = [...mapFiles].reduce((sum, asset) => sum + asset.gzipBytes, 0);
const javascriptGzipBytes = total('.js') - mapJavascriptGzipBytes;
const largestOf = (assetsToRank) =>
	assetsToRank.reduce((largest, asset) => (asset.gzipBytes > largest.gzipBytes ? asset : largest), {
		file: '(none)',
		gzipBytes: 0
	});
const largestEagerAsset = largestOf(sizedAssets.filter((asset) => asset.eager));
const largestLazyAsset = largestOf(sizedAssets.filter((asset) => !asset.eager));
const assetSizes = new Map(sizedAssets.map((asset) => [asset.file, asset]));
const routeSizes = await Promise.all(
	routeAssets.map(async (files, index) => {
		const javascript = [...files].filter((file) => file.endsWith('.js'));
		const fonts = [...files].filter((file) => /\.woff2?$/.test(file));
		return {
			route: path.relative(buildDirectory, htmlFiles[index]),
			javascriptGzipBytes: javascript.reduce((sum, file) => {
				const asset = assetSizes.get(file);
				if (!asset) throw new Error(`manifest chunk missing from build: ${file}`);
				return sum + asset.gzipBytes;
			}, 0),
			htmlGzipBytes: gzipSync(markup[index]).length,
			// This is the complete referenced font inventory, not a claim that all
			// unicode-range subsets are downloaded by every browser.
			referencedFontBytes: (
				await Promise.all(fonts.map((file) => stat(path.join(buildDirectory, file))))
			).reduce((sum, file) => sum + file.size, 0)
		};
	})
);
console.table(routeSizes.sort((a, b) => b.javascriptGzipBytes - a.javascriptGzipBytes));

console.table(sizedAssets.sort((a, b) => b.gzipBytes - a.gzipBytes).slice(0, 12));
console.log(
	`CSS gzip: ${(cssGzipBytes / 1024).toFixed(1)} KiB / ${budgets.cssGzipBytes / 1024} KiB`
);
console.log(
	`Map JavaScript gzip: ${(mapJavascriptGzipBytes / 1024).toFixed(1)} KiB / ${budgets.mapJavascriptGzipBytes / 1024} KiB (${mapFiles.size} files)`
);
const largestHtml = routeSizes
	.filter(({ route }) => route.split(path.sep).join('/') !== 'position-paper/read.html')
	.reduce((a, b) => (b.htmlGzipBytes > a.htmlGzipBytes ? b : a));
console.log(
	`Largest HTML gzip: ${(largestHtml.htmlGzipBytes / 1024).toFixed(1)} KiB / ${budgets.largestHtmlGzipBytes / 1024} KiB (${largestHtml.route})`
);
console.log(
	`Other JavaScript gzip: ${(javascriptGzipBytes / 1024).toFixed(1)} KiB / ${budgets.javascriptGzipBytes / 1024} KiB`
);
console.log(
	`Largest eager asset: ${(largestEagerAsset.gzipBytes / 1024).toFixed(1)} KiB / ${budgets.largestEagerAssetGzipBytes / 1024} KiB (${largestEagerAsset.file})`
);
console.log(
	`Largest lazy asset: ${(largestLazyAsset.gzipBytes / 1024).toFixed(1)} KiB / ${budgets.largestLazyAssetGzipBytes / 1024} KiB (${largestLazyAsset.file})`
);

const violations = [
	routeSizes.some((route) => route.javascriptGzipBytes > budgets.largestRouteJavascriptGzipBytes) &&
		'per-route static JavaScript gzip budget exceeded',
	cssGzipBytes > budgets.cssGzipBytes && 'total CSS gzip budget exceeded',
	javascriptGzipBytes > budgets.javascriptGzipBytes && 'site JavaScript gzip budget exceeded',
	mapJavascriptGzipBytes > budgets.mapJavascriptGzipBytes && 'map JavaScript gzip budget exceeded',
	// Renamed chunks must not quietly move the map into the other budget.
	mapFiles.size === 0 && 'no map JavaScript was recognised',
	largestHtml.htmlGzipBytes > budgets.largestHtmlGzipBytes &&
		`largest HTML gzip budget exceeded: ${largestHtml.route}`,
	largestEagerAsset.gzipBytes > budgets.largestEagerAssetGzipBytes &&
		`largest eager asset gzip budget exceeded: ${largestEagerAsset.file}`,
	largestLazyAsset.gzipBytes > budgets.largestLazyAssetGzipBytes &&
		`largest lazy asset gzip budget exceeded: ${largestLazyAsset.file}`
].filter(Boolean);

if (violations.length) {
	throw new Error(violations.join('; '));
}
