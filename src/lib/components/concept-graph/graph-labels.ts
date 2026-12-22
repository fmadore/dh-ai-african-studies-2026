import type { ConceptNode } from '#lib/types/concept-graph';
import type { GraphView } from './graph-renderer';

/** Smallest size a label is drawn at, in CSS pixels, however far out the view is. */
export const MIN_LABEL_PX = 11;
/** And the largest: past this, zooming in makes room for more labels instead. */
export const MAX_LABEL_PX = 15;
/** Label size in graph units in between, where it follows the zoom. */
const LABEL_UNITS = 10;
/** Clear space kept around each label, in CSS pixels. */
const GAP_X = 6;
const GAP_Y = 3;
/** Between a circle's edge and its label's baseline, in CSS pixels. */
export const LABEL_OFFSET_PX = 5;

export interface LabelLayoutOptions {
	view: GraphView;
	width: number;
	height: number;
	getNodeRadius: (degree: number) => number;
	/** Width of a label at a font size of 1, so it scales with any size. */
	measure: (label: string) => number;
	/** The hovered or selected concept: always labelled, and first in line. */
	spot: ConceptNode | null;
	/** With a spotlight, only it and its neighbours are labelled. */
	spotIds: ReadonlySet<string> | null;
}

type Box = { left: number; right: number; top: number; bottom: number };

/** Font size in graph units: follows the zoom between the two on-screen limits. */
export function labelFontUnits(scale: number, focused = false): number {
	const pixels = Math.min(MAX_LABEL_PX, Math.max(MIN_LABEL_PX, LABEL_UNITS * scale));
	return (pixels / scale) * (focused ? 1.2 : 1);
}

/**
 * Which concepts to label: the best connected first, each only where it touches
 * no label already placed and is not cut off by the stage. Fixed degree
 * thresholds used to decide this, which at the opening zoom drew 74 labels at
 * under 6px, half of them on top of one another. Zooming in makes room, so more
 * appear on their own.
 */
export function placeLabels(
	nodes: readonly ConceptNode[],
	{ view, width, height, getNodeRadius, measure, spot, spotIds }: LabelLayoutOptions
): Set<string> {
	const candidates = (spotIds ? nodes.filter((node) => spotIds.has(node.id)) : [...nodes]).sort(
		(a, b) =>
			Number(b.id === spot?.id) - Number(a.id === spot?.id) ||
			b.degree - a.degree ||
			(a.id < b.id ? -1 : 1)
	);
	const placed: Box[] = [];
	const labelled = new Set<string>();

	for (const node of candidates) {
		const focused = node.id === spot?.id;
		const size = labelFontUnits(view.k, focused) * view.k;
		const halfWidth = (measure(node.label) * size) / 2;
		const x = (node.x ?? 0) * view.k + view.x;
		const baseline =
			((node.y ?? 0) - getNodeRadius(node.degree)) * view.k + view.y - LABEL_OFFSET_PX;
		const box: Box = {
			left: x - halfWidth - GAP_X / 2,
			right: x + halfWidth + GAP_X / 2,
			top: baseline - size - GAP_Y / 2,
			bottom: baseline + size * 0.25 + GAP_Y / 2
		};
		if (!focused) {
			if (box.left < 0 || box.right > width || box.top < 0 || box.bottom > height) continue;
			if (
				placed.some(
					(other) =>
						box.left < other.right &&
						box.right > other.left &&
						box.top < other.bottom &&
						box.bottom > other.top
				)
			)
				continue;
		}
		placed.push(box);
		labelled.add(node.id);
	}
	return labelled;
}
