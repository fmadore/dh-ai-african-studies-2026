/**
 * The bibliography as the site publishes it: one preparation shared by the
 * references page, its two JSON files and the BibTeX download, so they can
 * never disagree about a keyword. Runs at prerender time only.
 */

import type { CslReference } from '#lib/types/csl';
import referencesData from '#lib/data/references.json';
import { stripReadingStatusTags, unifyTagVariants } from '#lib/utils/references';

export const { references, tagAliases } = unifyTagVariants(
	stripReadingStatusTags(referencesData as unknown as CslReference[])
);
