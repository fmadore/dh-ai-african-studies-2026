/**
 * Run `callback` once, when `element` is within `margin` of the viewport and
 * the page has loaded and gone idle. For heavy widgets that should neither
 * compete with the page's own rendering nor load for a visitor who never
 * scrolls to them. Returns a cancel function.
 */
export function whenVisibleAndIdle(
	element: Element,
	callback: () => void,
	{ margin = '200px', timeout = 2_000 }: { margin?: string; timeout?: number } = {}
): () => void {
	let cancelled = false;
	let idleHandle: number | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const run = () => {
		if (!cancelled) callback();
	};
	const scheduleIdle = () => {
		if (cancelled) return;
		// Safari has no requestIdleCallback; a short timeout still lets it paint first.
		if ('requestIdleCallback' in window) idleHandle = window.requestIdleCallback(run, { timeout });
		else timer = setTimeout(run, 200);
	};

	const observer = new IntersectionObserver(
		(entries) => {
			if (!entries.some((entry) => entry.isIntersecting)) return;
			observer.disconnect();
			if (document.readyState === 'complete') scheduleIdle();
			else window.addEventListener('load', scheduleIdle, { once: true });
		},
		{ rootMargin: margin }
	);
	observer.observe(element);

	return () => {
		cancelled = true;
		observer.disconnect();
		window.removeEventListener('load', scheduleIdle);
		if (idleHandle !== undefined) window.cancelIdleCallback(idleHandle);
		clearTimeout(timer);
	};
}
