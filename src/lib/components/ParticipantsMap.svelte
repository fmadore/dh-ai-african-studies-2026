<script lang="ts">
	import type { Participant } from '#lib/types/participant';
	import { untrack } from 'svelte';
	import type * as Leaflet from 'leaflet';
	import type { Map as MaplibreMap } from 'maplibre-gl';
	import { useDarkMode } from '#lib/utils/dark-mode.svelte';
	import { whenVisibleAndIdle } from '#lib/utils/when-visible';
	import 'leaflet/dist/leaflet.css';

	interface Props {
		participants: Participant[];
		/**
		 * Called with an institution name when its pin is clicked, so a host
		 * page can filter a directory below the map. The map is the most
		 * compelling artefact on the participants page; making it a control
		 * rather than an illustration is most of its value.
		 */
		onselectlocation?: (_affiliation: string) => void;
	}

	let { participants, onselectlocation }: Props = $props();

	// $state because the element now lives in an {#if} branch: the binding can
	// come and go, and a plain let would not re-run anything that reads it.
	let mapContainer = $state<HTMLDivElement | undefined>(undefined);
	let map: Leaflet.Map | null = null;
	let glMap: MaplibreMap | null = null;
	// Which style URL the GL map is currently showing. Plain `let`, not $state:
	// the theme effect writes it, and making it reactive would re-trigger that
	// effect. setStyle() tears down and refetches the whole style, so calling it
	// with the style already in place is not a no-op — it re-enters the load
	// while the first one is still settling and the map ends up clean-but-empty,
	// never requesting a single tile.
	let appliedStyle: string | null = null;
	let mapReady = $state(false);
	let mapFailed = $state(false);
	let tilesUnavailable = $state(false);
	let attempt = $state(0);
	/** Leaflet and MapLibre are ~330 KB compressed and WebGL start-up blocks the
	 *  main thread, so they wait until the map is near the viewport and the
	 *  browser has finished with the page itself. */
	let wanted = $state(false);
	/** On a phone the map is always near the viewport, so it waits for a tap. */
	let asksFirst = $state(false);
	/** Keep in step with the media query on `.map-frame` below, which sizes the
	 *  prerendered panel before this runs. */
	const PHONE_QUERY = '(max-width: 639px), (max-height: 500px) and (pointer: coarse)';

	function showMap() {
		wanted = true;
		// The button is about to go; the map takes its focus.
		mapContainer?.focus({ preventScroll: true });
	}
	let styleTimeout: ReturnType<typeof setTimeout> | undefined;

	function failMap() {
		clearTimeout(styleTimeout);
		mapFailed = true;
		mapReady = false;
	}

	function beginStyleLoad() {
		clearTimeout(styleTimeout);
		tilesUnavailable = false;
		// Includes stalled style requests, which need not emit an error event.
		styleTimeout = setTimeout(failMap, 15_000);
	}

	// OpenFreeMap vector styles. CARTO began watermarking keyless raster tiles
	// and is considering freezing that endpoint entirely; OpenFreeMap needs no
	// key and no account, and its Positron/Dark pair is the same cartography
	// this map was already borrowing.
	const STYLE_URLS = {
		light: 'https://tiles.openfreemap.org/styles/positron',
		dark: 'https://tiles.openfreemap.org/styles/dark'
	} as const;

	// The style JSON carries no attribution of its own, so OpenFreeMap's
	// required credit is stated on Leaflet's control instead.
	const ATTRIBUTION =
		'<a href="https://openfreemap.org">OpenFreeMap</a> ' +
		'<a href="https://www.openmaptiles.org/">&copy; OpenMapTiles</a> ' +
		'Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

	const darkMode = useDarkMode();
	let isDarkMode = $derived(darkMode.isDark);

	function escapeHtml(value: string): string {
		return value
			.replaceAll('&', '&amp;')
			.replaceAll('<', '&lt;')
			.replaceAll('>', '&gt;')
			.replaceAll('"', '&quot;')
			.replaceAll("'", '&#39;');
	}

	// Group participants by coordinates. A plain Map is intentional: markers
	// are only built once at init, so reactive tracking would be wasted.
	let markerGroups = $derived.by(() => {
		const groups = new Map<string, Participant[]>(); // eslint-disable-line svelte/prefer-svelte-reactivity

		participants.forEach((participant) => {
			if (participant.affiliationCoordinates) {
				const key = `${participant.affiliationCoordinates.latitude},${participant.affiliationCoordinates.longitude}`;
				if (!groups.has(key)) {
					groups.set(key, []);
				}
				groups.get(key)!.push(participant);
			}
		});

		return groups;
	});

	$effect(() => {
		if (!mapContainer || untrack(() => wanted)) return;
		// Read once: turning the phone must not start the download by itself.
		asksFirst = window.matchMedia(PHONE_QUERY).matches;
		if (untrack(() => asksFirst)) return;
		return whenVisibleAndIdle(mapContainer, () => {
			wanted = true;
		});
	});

	// Initialize map (dynamic imports: client side only, and only once wanted)
	$effect(() => {
		if (!wanted) return;

		// Snapshot reactive values synchronously so the effect tracks them
		const groups = markerGroups;
		void attempt;
		mapFailed = false;
		tilesUnavailable = false;
		let destroyed = false;

		Promise.all([
			import('leaflet'),
			import('@maplibre/maplibre-gl-leaflet'),
			import('maplibre-gl'),
			import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url')
		])
			.then(([L, { maplibreGL }, { setWorkerUrl }, { default: workerUrl }]) => {
				if (destroyed || map || !mapContainer) return;
				// v6 ships a separate ESM worker. Vite must bundle its shared imports,
				// not copy it with ?url, or production maps silently lose their tiles.
				setWorkerUrl(workerUrl);
				map = L.map(mapContainer, {
					center: [20, 0],
					zoom: 2,
					zoomControl: true,
					scrollWheelZoom: true,
					// Set world bounds to prevent panning too far. Web Mercator
					// tops out near +/-85.05 degrees: MapLibre clamps there while
					// Leaflet would happily pan to the poles, which slides the GL
					// canvas out from under the markers.
					maxBounds: [
						[-85, -180], // Southwest coordinates
						[85, 180] // Northeast coordinates
					],
					maxBoundsViscosity: 0.9, // Keep within bounds but allow slight elastic feel
					minZoom: 2, // Prevent zooming out too far
					maxZoom: 18,
					worldCopyJump: true // Ensure the map snaps to the base world copy so markers stay visible
				});

				// Add the vector basemap for the current theme. MapLibre would
				// draw its own attribution inside the canvas; suppressed so the
				// credit sits in Leaflet's control with the rest of the chrome.
				// The theme is read now, after the chunks have loaded, not when the
				// effect started: a theme flipped during the import would otherwise
				// leave appliedStyle stale, and the theme effect below would call
				// setStyle() on the style still loading — the blank map described
				// at appliedStyle. Untracked: theme changes go through setStyle and
				// must not recreate the Leaflet map.
				const initialDark = untrack(() => darkMode.isDark);
				appliedStyle = initialDark ? STYLE_URLS.dark : STYLE_URLS.light;
				beginStyleLoad();
				glMap = maplibreGL({
					style: appliedStyle,
					attributionControl: false
				})
					.addTo(map)
					.getMaplibreMap();
				glMap.on('style.load', () => {
					if (destroyed) return;
					clearTimeout(styleTimeout);
				});
				glMap.on('error', (event) => {
					if (destroyed) return;
					const failedUrl = (event.error as Error & { url?: string }).url;
					// Failed/invalid style JSON prevents any basemap. Tile or source
					// failures retain the usable map and its participant controls.
					if (failedUrl === appliedStyle || !glMap?.getStyle()) failMap();
					else tilesUnavailable = true;
				});
				map.attributionControl.addAttribution(ATTRIBUTION);

				// Add markers for each location
				groups.forEach((participantsAtLocation, coordsKey) => {
					const [lat, lng] = coordsKey.split(',').map(Number);
					const affiliation = participantsAtLocation[0].affiliation;
					const participantCount = participantsAtLocation.length;
					const markerLabel = `Show ${participantCount} participant${participantCount === 1 ? '' : 's'} from ${affiliation}`;

					// The visual pin stays compact while its surrounding Leaflet icon offers a
					// 44px target for touch and keyboard users.
					const customIcon = L.divIcon({
						className: 'custom-map-marker',
						html: '<span class="marker-hit-area"><span class="marker-pin"></span></span>',
						iconSize: [44, 44],
						iconAnchor: [22, 43],
						popupAnchor: [0, -43]
					});

					const marker = L.marker([lat, lng], {
						icon: customIcon,
						keyboard: true,
						title: markerLabel,
						alt: markerLabel
					});

					marker.on('add', () => {
						const element = marker.getElement();
						element?.setAttribute('aria-label', markerLabel);
						element?.setAttribute('title', markerLabel);
						element?.setAttribute('role', 'button');
						// Leaflet's Enter handler only opens the popup: it does not
						// fire the click event that also selects this institution.
						// Give the div marker full button semantics through one path.
						element?.addEventListener('keydown', (event) => {
							if (event.key !== 'Enter' && event.key !== ' ') return;
							event.preventDefault();
							event.stopPropagation();
							if (!event.repeat) element.click();
						});
					});

					marker.addTo(map!);

					// Create popup content with profile photos
					const popupContent = `
						<div class="popup-card">
							<h3 class="popup-title">${escapeHtml(participantsAtLocation[0].affiliation)}</h3>
							<p class="popup-meta"><strong>${participantsAtLocation.length}</strong> participant${participantsAtLocation.length > 1 ? 's' : ''}</p>
							<div class="popup-list">
								${participantsAtLocation
									.map(
										(p) => `
									<div class="popup-participant">
										${
											p.photoUrl
												? `<img
											src="${escapeHtml(p.photoUrl)}"
											alt="${escapeHtml(p.name)}"
											width="40"
											height="40"
											class="popup-avatar"
											loading="lazy"
											onerror="this.style.display='none'"
										/>`
												: ''
										}
										<div class="popup-details">
											${
												p.website
													? `<a href="${escapeHtml(p.website)}" target="_blank" rel="noopener noreferrer" class="popup-name popup-name-link">${escapeHtml(p.name)}</a>`
													: `<p class="popup-name">${escapeHtml(p.name)}</p>`
											}
											<p class="popup-country">${escapeHtml(p.country)}</p>
										</div>
									</div>
								`
									)
									.join('')}
							</div>
						</div>
					`;

					marker.bindPopup(popupContent, {
						maxWidth: 350,
						className: 'participant-popup'
					});

					if (onselectlocation) {
						marker.on('click', () => onselectlocation(affiliation));
					}
				});

				mapReady = true;
			})
			.catch(() => {
				// A failed chunk load (flaky network) should degrade to a stated
				// alternative, not an empty grey rectangle.
				if (!destroyed) failMap();
			});

		return () => {
			// Cleanup map on component destroy
			destroyed = true;
			clearTimeout(styleTimeout);
			if (map) {
				map.remove();
				map = null;
				glMap = null;
				mapReady = false;
			}
		};
	});

	// Update basemap when theme changes
	$effect(() => {
		const nextStyle = isDarkMode ? STYLE_URLS.dark : STYLE_URLS.light;
		if (mapReady && glMap && appliedStyle !== nextStyle) {
			appliedStyle = nextStyle;
			beginStyleLoad();
			try {
				glMap.setStyle(nextStyle);
			} catch {
				failMap();
			}
		}
	});
</script>

<div class="map-frame" class:is-waiting={!wanted}>
	<div
		bind:this={mapContainer}
		class="map-canvas"
		role="group"
		aria-label="Map of participants"
		tabindex="-1"
		hidden={mapFailed}
	></div>
	{#if asksFirst && !mapReady && !mapFailed}
		<div class="map-prompt">
			{#if wanted}
				<p role="status">Loading the map…</p>
			{:else}
				<button type="button" class="map-button tap-target" onclick={showMap}>Show map</button>
				<p>Downloads about 1.5 MB</p>
			{/if}
		</div>
	{/if}
</div>

{#if mapFailed}
	<div class="map-canvas map-canvas--failed" role="status">
		<p class="map-failed__lead">The interactive map could not be loaded.</p>
		<p class="map-failed__body">
			The directory below lists every participant with their affiliation and country.
		</p>
		<button type="button" class="map-button tap-target" onclick={() => attempt++}>Retry map</button>
	</div>
{:else if tilesUnavailable}
	<div class="map-notice" role="status">
		<p>Some map tiles could not be loaded. Participant pins and the directory remain available.</p>
		<button type="button" class="map-button tap-target" onclick={() => attempt++}>Retry map</button>
	</div>
{/if}
<noscript>
	<p class="map-notice">
		The interactive map requires JavaScript. The complete participant directory is below.
	</p>
</noscript>

<style>
	.map-notice {
		padding: var(--space-sm) var(--space-lg);
		color: var(--text-muted);
		font-size: var(--text-sm);
	}
	.map-frame {
		position: relative;
	}
	.map-prompt {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: var(--space-2xs);
		color: var(--text-muted);
		font-size: var(--text-sm);
	}
	/* Until it is asked for, the map gives most of its height to the directory */
	@media (max-width: 639px), (max-height: 500px) and (pointer: coarse) {
		.map-frame.is-waiting .map-canvas {
			height: 9rem;
		}
	}
	.map-button {
		margin-top: var(--space-xs);
		padding-inline: var(--space-md);
		border: 1px solid var(--border-accent);
		border-radius: var(--radius-md);
		background: var(--bg-raised);
		color: var(--text-link);
		font-weight: var(--font-weight-semibold);
		cursor: pointer;
	}
	.map-canvas[hidden] {
		display: none;
	}
	:global(.map-canvas) {
		height: clamp(22rem, 48vw, 32rem);
		width: 100%;
		overflow: hidden;
		background: var(--bg-sunken);
	}

	/* Leaflet ships 30px zoom buttons; DESIGN.md puts map chrome on the same
	   2.75rem coarse-pointer floor as every other control. */
	@media (pointer: coarse) {
		:global(.map-canvas .leaflet-control-zoom a) {
			width: 2.75rem;
			height: 2.75rem;
			line-height: 2.75rem;
			font-size: 1.25rem;
		}
	}

	/* Same footprint as the map it replaces, in the system's empty-state
	   silhouette, so a failed chunk load doesn't collapse the page rhythm. */
	.map-canvas--failed {
		display: grid;
		place-content: center;
		gap: var(--space-2xs);
		border: 1px dashed var(--border-strong);
		border-radius: var(--radius-xl);
		text-align: center;
		padding: var(--space-lg);
	}

	.map-failed__lead {
		font-weight: var(--font-weight-semibold);
		color: var(--text-primary);
	}

	.map-failed__body {
		font-size: var(--text-sm);
		color: var(--text-muted);
	}

	:global(.participant-popup .leaflet-popup-content-wrapper) {
		border-radius: var(--radius-lg);
		padding: var(--space-sm);
		background: var(--bg-raised);
		color: var(--text-primary);
		border: 1px solid var(--border-default);
		box-shadow: var(--shadow-lg);
	}

	:global(.participant-popup .leaflet-popup-content) {
		margin: 0;
	}

	:global(.participant-popup .leaflet-popup-tip) {
		background: var(--bg-raised);
		border: 1px solid var(--border-default);
	}

	/* Custom scrollbar for popup */
	:global(.participant-popup .leaflet-popup-content div::-webkit-scrollbar) {
		width: 6px;
	}

	:global(.leaflet-container) {
		background: transparent !important;
	}

	/* maplibre-gl.css is 83 KB of control, popup, marker and gesture rules for
	   chrome this layer never renders: the GL map is created non-interactive
	   with its attribution control off, so Leaflet owns every gesture and every
	   piece of visible UI. These are the two rules that actually position the
	   canvas, lifted from that stylesheet rather than shipping all of it. */
	:global(.maplibregl-map) {
		position: relative;
		overflow: hidden;
	}

	:global(.maplibregl-canvas) {
		position: absolute;
		top: 0;
		left: 0;
	}

	/* Leaflet's translucent white attribution plate blends into dark map tiles,
	   dropping its default blue links below AA contrast. Use the site's semantic
	   surface and link tokens so the legal attribution remains readable in both
	   themes. */
	:global(.leaflet-control-attribution) {
		background: var(--bg-raised) !important;
		color: var(--text-muted);
	}

	:global(.leaflet-control-attribution a) {
		color: var(--text-link);
	}

	:global(.participant-popup .leaflet-popup-content div::-webkit-scrollbar-track) {
		background: var(--bg-sunken);
		border-radius: var(--radius-sm);
	}

	:global(.participant-popup .leaflet-popup-content div::-webkit-scrollbar-thumb) {
		background: var(--border-strong);
		border-radius: var(--radius-sm);
	}

	:global(.participant-popup .leaflet-popup-content div::-webkit-scrollbar-thumb:hover) {
		background: var(--text-subtle);
	}

	:global(.participant-popup .popup-card) {
		min-width: 260px;
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
	}

	:global(.participant-popup .popup-title) {
		font-size: var(--text-lg);
		font-weight: var(--font-weight-bold);
		margin: 0;
		color: var(--text-primary);
	}

	:global(.participant-popup .popup-meta) {
		font-size: var(--text-sm);
		margin: 0;
		color: var(--text-muted);
	}

	:global(.participant-popup .popup-list) {
		display: flex;
		flex-direction: column;
		gap: var(--space-sm);
		max-height: 300px;
		overflow-y: auto;
	}

	:global(.participant-popup .popup-participant) {
		display: flex;
		gap: var(--space-sm);
		padding-bottom: var(--space-sm);
		border-bottom: 1px solid var(--border-subtle);
		align-items: flex-start;
	}

	:global(.participant-popup .popup-participant:last-child) {
		border-bottom: none;
		padding-bottom: 0;
	}

	:global(.participant-popup .popup-avatar) {
		width: 3rem;
		height: 3rem;
		border-radius: var(--radius-full);
		object-fit: cover;
		border: 2px solid var(--border-accent);
		flex-shrink: 0;
	}

	:global(.participant-popup .popup-details) {
		flex: 1;
		min-width: 0;
	}

	:global(.participant-popup .popup-name) {
		margin: 0;
		font-size: var(--text-sm);
		font-weight: var(--font-weight-semibold);
		color: var(--text-primary);
	}

	:global(.participant-popup .popup-name-link) {
		display: block;
		color: var(--text-link);
		text-decoration: none;
		transition: color var(--transition-micro);
	}

	:global(.participant-popup .popup-name-link:hover) {
		color: var(--text-link-hover);
		text-decoration: underline;
	}

	:global(.participant-popup .popup-country) {
		margin: 0.125rem 0 0;
		font-size: var(--text-xs);
		color: var(--text-muted);
	}

	/* Custom Marker Styles */
	:global(.custom-map-marker) {
		background: transparent;
		border: none;
	}

	:global(.marker-hit-area) {
		display: block;
		width: 44px;
		height: 44px;
		position: relative;
	}

	:global(.marker-pin) {
		width: 30px;
		height: 30px;
		border-radius: 50% 50% 50% 0;
		background: var(--accent);
		position: absolute;
		transform: rotate(-45deg);
		left: 50%;
		top: 50%;
		margin: -15px 0 0 -15px;
		box-shadow: var(--shadow-md);
		border: 2px solid var(--bg-raised);
	}

	:global(.marker-pin::after) {
		content: '';
		width: 14px;
		height: 14px;
		margin: 6px 0 0 6px;
		background: var(--bg-raised);
		position: absolute;
		border-radius: 50%;
	}
</style>
