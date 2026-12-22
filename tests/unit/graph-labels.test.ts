import { describe, expect, it } from 'vitest';
import type { ConceptNode } from '#lib/types/concept-graph';
import {
	MAX_LABEL_PX,
	MIN_LABEL_PX,
	labelFontUnits,
	placeLabels,
	type LabelLayoutOptions
} from '#lib/components/concept-graph/graph-labels';

const node = (id: string, x: number, y: number, degree: number) =>
	({ id, label: 'A concept', x, y, degree }) as ConceptNode;

const options: LabelLayoutOptions = {
	view: { x: 0, y: 0, k: 1 },
	width: 800,
	height: 600,
	getNodeRadius: () => 6,
	measure: (label) => label.length * 0.5,
	spot: null,
	spotIds: null
};

describe('concept graph labels', () => {
	it('keeps the size on screen readable at every zoom', () => {
		const onScreen = (k: number) => labelFontUnits(k) * k;
		expect(onScreen(0.3)).toBeCloseTo(MIN_LABEL_PX);
		expect(onScreen(1.3)).toBeCloseTo(13);
		expect(onScreen(5)).toBeCloseTo(MAX_LABEL_PX);
	});

	it('gives crowded space to the better connected concept', () => {
		const nodes = [node('minor', 400, 300, 2), node('major', 405, 302, 20)];
		expect([...placeLabels(nodes, options)]).toEqual(['major']);
	});

	it('labels both once zooming in has separated them', () => {
		const nodes = [node('minor', 100, 100, 2), node('major', 125, 100, 20)];
		expect(placeLabels(nodes, options).size).toBe(1);
		expect(placeLabels(nodes, { ...options, view: { x: 0, y: 0, k: 3 } }).size).toBe(2);
	});

	it('leaves out a label the edge of the stage would cut', () => {
		expect(placeLabels([node('edge', 3, 300, 20)], options).size).toBe(0);
	});

	it('always labels the focused concept, and only its neighbours besides', () => {
		const focus = node('focus', 3, 300, 1);
		const nodes = [focus, node('neighbour', 400, 300, 2), node('other', 600, 500, 30)];
		const labelled = placeLabels(nodes, {
			...options,
			spot: focus,
			spotIds: new Set(['focus', 'neighbour'])
		});
		expect([...labelled]).toEqual(['focus', 'neighbour']);
	});
});
