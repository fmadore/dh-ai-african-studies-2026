import type { D3DragEvent } from 'd3-drag';
import type { Selection } from 'd3-selection';
import type { D3ZoomEvent } from 'd3-zoom';
import type { ConceptEdge, ConceptGraphData, ConceptNode } from '#lib/types/concept-graph';
import type { GraphView } from './graph-renderer';

/**
 * The D3 side of the concept graph: force layout, zoom and node dragging.
 *
 * ConceptGraph.svelte keeps the UI state and accessibility; GraphRenderer
 * paints. This module owns the D3 objects, loads them on demand (so none of
 * D3 is in the page's initial JavaScript), and hands back a small handle, so
 * the component no longer keeps D3 references and transition types of its own.
 */

export interface GraphSimulationOptions {
	data: ConceptGraphData;
	svg: SVGSVGElement;
	/**
	 * Read once D3 has loaded, not when this is called: by then the container
	 * has its measured size, and a reactive caller doesn't subscribe to it (a
	 * resize must not rebuild the layout).
	 */
	getSize: () => { width: number; height: number };
	getNodeRadius: (degree: number) => number;
	/** Settle the initial layout before showing it, without animated ticks. */
	reducedMotion?: boolean;
	/** Node positions moved (every tick). */
	onTick: () => void;
	/** The layout has come to rest. */
	onSettled: () => void;
	onZoom: (view: GraphView, fromGesture: boolean) => void;
	/** The node being dragged, or null when a drag ends. */
	onDrag: (node: ConceptNode | null) => void;
}

export interface GraphSimulation {
	/** Copies of the source data; d3-force writes positions into them in place. */
	readonly nodes: ConceptNode[];
	readonly edges: ConceptEdge[];
	/** (Re)attach dragging to the current `.node-group` elements. */
	bindDrag: () => void;
	zoomBy: (factor: number, durationMs: number) => void;
	zoomTo: (view: GraphView, durationMs: number) => void;
	setReducedMotion: (reduced: boolean) => void;
	destroy: () => void;
}

type DragSubject = { x?: number; y?: number };
type DragEvent = D3DragEvent<SVGGElement, unknown, DragSubject>;

// d3-zoom loads d3-transition, which adds `.transition()` to selections; its
// types aren't installed, so this is the slice of the API used here.
type Transition = {
	duration: (_milliseconds: number) => Transition;
	call: (_callback: unknown, ..._args: unknown[]) => Transition;
};
type SvgSelection = Selection<SVGSVGElement, unknown, null, undefined> & {
	transition: () => Transition;
	interrupt: () => SvgSelection;
};

export async function createGraphSimulation(
	options: GraphSimulationOptions
): Promise<GraphSimulation> {
	const [d3Force, d3Zoom, d3Selection, d3Drag] = await Promise.all([
		import('d3-force'),
		import('d3-zoom'),
		import('d3-selection'),
		import('d3-drag')
	]);
	const { data, getNodeRadius } = options;
	const { width, height } = options.getSize();
	let reducedMotion = options.reducedMotion ?? false;
	// With equal pulls the layout settles into a disc, which filled 40% of a wide
	// stage and pushed the opening zoom down to 0.57. Pulling harder along the
	// shorter side shapes it like the stage instead (95% and about 1.0).
	const aspect = Math.max(0.5, Math.min(2.2, width / height || 1));

	const nodes: ConceptNode[] = data.nodes.map((n) => ({ ...n }));
	const edges: ConceptEdge[] = data.edges.map((e) => ({ ...e }));

	const simulation = d3Force
		.forceSimulation(nodes)
		.stop()
		.alphaDecay(0.05)
		.velocityDecay(0.4)
		.force(
			'link',
			d3Force
				.forceLink<ConceptNode, ConceptEdge>(edges)
				.id((d) => d.id)
				.distance(140)
				.strength(0.15)
		)
		.force('charge', d3Force.forceManyBody().strength(-350).distanceMax(500))
		.force('center', d3Force.forceCenter(width / 2, height / 2))
		.force(
			'collide',
			d3Force
				.forceCollide<ConceptNode>()
				.radius((d) => getNodeRadius(d.degree) + 12)
				.strength(0.8)
		)
		.force('x', d3Force.forceX(width / 2).strength(0.02 / aspect ** 2))
		.force('y', d3Force.forceY(height / 2).strength(0.1 * aspect ** 2.6));

	// A tick only moves nodes; it never changes which nodes or edges exist.
	simulation.on('tick', options.onTick);
	simulation.on('end', options.onSettled);

	function settle() {
		simulation.stop().alphaTarget(0);
		// tick() intentionally does not dispatch events; notify the renderer once.
		const ticks = Math.ceil(
			Math.log(simulation.alphaMin() / simulation.alpha()) / Math.log(1 - simulation.alphaDecay())
		);
		if (ticks > 0) simulation.tick(ticks);
		options.onTick();
	}

	if (reducedMotion) settle();
	else {
		// Start with a legible spread; the remaining relaxation is brief.
		simulation.tick(60).restart();
	}

	// --- Zoom: pinch and drag always; the wheel only with Ctrl/⌘, so the page
	// still scrolls past the graph ---
	const svg = d3Selection.select(options.svg) as SvgSelection;
	const zoomBehavior = d3Zoom
		.zoom<SVGSVGElement, unknown>()
		.scaleExtent([0.05, 5])
		.filter((event: Event) => {
			if (event.type === 'wheel')
				return (event as WheelEvent).ctrlKey || (event as WheelEvent).metaKey;
			// d3-zoom's own default: no secondary or middle button, no Ctrl-click
			// (a right click on macOS), which would otherwise start a pan.
			const { button = 0, ctrlKey = false } = event as MouseEvent;
			return button === 0 && !ctrlKey;
		})
		.on('zoom', ({ transform, sourceEvent }: D3ZoomEvent<SVGSVGElement, unknown>) =>
			options.onZoom({ x: transform.x, y: transform.y, k: transform.k }, Boolean(sourceEvent))
		);
	svg.call(zoomBehavior);

	// --- Drag: events fire per pointer move, so resolve ids through a map ---
	const nodesById = new Map(nodes.map((n) => [n.id, n]));
	const nodeOf = (el: SVGGElement) => nodesById.get(el.getAttribute('data-node-id') ?? '');

	// A press only becomes a drag once the pointer moves a few pixels, so a
	// plain click (select) neither reheats the layout nor stops the view
	// refitting on resize.
	const DRAG_THRESHOLD = 4; // CSS pixels
	const moving = new Set<ConceptNode>();
	const pressedAt = new Map<ConceptNode, { x: number; y: number }>();
	const pointer = (event: DragEvent) => {
		const source = event.sourceEvent as MouseEvent | TouchEvent;
		const point = 'changedTouches' in source ? source.changedTouches[0] : source;
		return { x: point?.clientX ?? 0, y: point?.clientY ?? 0 };
	};
	const dragBehavior = d3Drag
		.drag<SVGGElement, unknown, DragSubject>()
		.clickDistance(DRAG_THRESHOLD)
		.subject(function () {
			const node = nodeOf(this);
			return node ? { x: node.x, y: node.y } : { x: 0, y: 0 };
		})
		.on('start', function (event: DragEvent) {
			const node = nodeOf(this);
			if (node) pressedAt.set(node, pointer(event));
		})
		.on('drag', function (event: DragEvent) {
			const node = nodeOf(this);
			if (!node) return;
			if (!moving.has(node)) {
				const start = pressedAt.get(node);
				const now = pointer(event);
				if (start && Math.hypot(now.x - start.x, now.y - start.y) < DRAG_THRESHOLD) return;
				if (moving.size === 0 && !reducedMotion) simulation.alphaTarget(0.3).restart();
				moving.add(node);
				options.onDrag(node);
			}
			node.fx = event.x;
			node.fy = event.y;
			if (reducedMotion) {
				node.x = event.x;
				node.y = event.y;
				options.onTick();
			}
		})
		.on('end', function () {
			const node = nodeOf(this);
			if (!node) return;
			pressedAt.delete(node);
			if (!moving.delete(node)) return;
			if (moving.size === 0) simulation.alphaTarget(0);
			node.fx = null;
			node.fy = null;
			options.onDrag(null);
		});

	return {
		nodes,
		edges,
		bindDrag: () => svg.selectAll<SVGGElement, unknown>('.node-group').call(dragBehavior),
		zoomBy: (factor, durationMs) => {
			svg.interrupt();
			if (durationMs === 0) svg.call(zoomBehavior.scaleBy, factor);
			else svg.transition().duration(durationMs).call(zoomBehavior.scaleBy, factor);
		},
		zoomTo: ({ x, y, k }, durationMs) => {
			const transform = d3Zoom.zoomIdentity.translate(x, y).scale(k);
			svg.interrupt();
			if (durationMs === 0) svg.call(zoomBehavior.transform, transform);
			else svg.transition().duration(durationMs).call(zoomBehavior.transform, transform);
		},
		setReducedMotion: (reduced) => {
			reducedMotion = reduced;
			if (reduced) {
				svg.interrupt();
				settle();
				options.onSettled();
			}
		},
		destroy: () => {
			simulation.stop();
			svg.interrupt();
			svg.on('.zoom', null);
			svg.selectAll('.node-group').on('.drag', null);
		}
	};
}
