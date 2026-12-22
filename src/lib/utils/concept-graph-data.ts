import type { ConceptEdge, ConceptGraphData, ConceptNode } from '#lib/types/concept-graph';

interface RawConceptNode extends ConceptNode {
	/** Written by the export script but never read — the renderer maps
	 * group → color itself (graph-config.ts). */
	color?: string;
}

interface RawConceptGraph {
	nodes: RawConceptNode[];
	edges: ConceptEdge[];
}

/**
 * When the published map was last extracted from the reading vault. Update it
 * with every new extraction, not when a published snapshot is only repaired:
 * the page uses it to say which state of the bibliography the map describes.
 */
export const conceptGraphBuiltOn = '2026-07-29';

/**
 * Narrows the exported JSON to what the graph actually consumes, so the
 * prerendered page data carries no dead fields.
 */
export function toConceptGraphData(raw: unknown): ConceptGraphData {
	const { nodes, edges } = raw as RawConceptGraph;
	return {
		nodes: nodes.map(({ id, label, group, seed, degree }) => ({ id, label, group, seed, degree })),
		edges
	};
}
