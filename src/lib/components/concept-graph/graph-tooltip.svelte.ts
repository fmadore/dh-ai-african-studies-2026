import type { GraphView } from './graph-renderer';
import type { ConceptNode } from '#lib/types/concept-graph';

/**
 * Where the hover tooltip sits, in stage coordinates. The stage's rectangle is
 * read once per hovered node rather than on every pointermove, and dropped
 * when the stage resizes or anything scrolls.
 */
export class GraphTooltipPosition {
	x = $state(0);
	y = $state(0);
	#stage: () => HTMLElement | undefined;
	#rect: DOMRect | null = null;

	constructor(stage: () => HTMLElement | undefined) {
		this.#stage = stage;
		$effect(() => {
			// Capture: a scroll inside any ancestor (the expanded stage scrolls) moves it too
			window.addEventListener('scroll', this.invalidate, { capture: true, passive: true });
			return () => window.removeEventListener('scroll', this.invalidate, { capture: true });
		});
	}

	invalidate = (): void => {
		this.#rect = null;
	};

	/** Measure the stage afresh: the pointer has entered a node. */
	begin(): void {
		this.#rect = this.#stage()?.getBoundingClientRect() ?? null;
	}

	followPointer = (event: PointerEvent): void => {
		this.#rect ??= this.#stage()?.getBoundingClientRect() ?? null;
		if (!this.#rect) return;
		this.x = event.clientX - this.#rect.left;
		this.y = event.clientY - this.#rect.top;
	};

	/** Keyboard focus has no pointer to follow, so the tooltip sits on the node. */
	anchorTo(node: ConceptNode, view: GraphView): void {
		this.x = (node.x ?? 0) * view.k + view.x;
		this.y = (node.y ?? 0) * view.k + view.y;
	}
}
