import type { ParteType, ParteIndex } from '../types.js';

interface ParteBlotLike {
  domNode: HTMLElement;
}

/**
 * Counts contratantes and contratados, then computes the label prefix for each.
 *
 * - 1 contratante  → "CONTRATANTE: "
 * - 2+ contratantes → "1º CONTRATANTE: ", "2º CONTRATANTE: "
 * - Same logic for contratado(s)
 */
export function computeParteIndices(items: ParteBlotLike[]): ParteIndex[] {
  return computeParteIndicesFromTypes(
    items.map(
      (item) => item.domNode.getAttribute('data-parte-type') as ParteType | null,
    ),
  );
}

/**
 * DOM-free variant: computes indices from a plain list of parte types
 * (e.g. extracted from a delta). `computeParteIndices` delegates here.
 */
export function computeParteIndicesFromTypes(
  types: (ParteType | null)[],
): ParteIndex[] {
  const counts: Record<ParteType, number> = { contratante: 0, contratado: 0 };

  // First pass: count totals per role (unknown types default to contratante)
  const normalized = types.map((t): ParteType => (t && t in counts ? t : 'contratante'));
  for (const type of normalized) {
    counts[type]++;
  }

  // Second pass: assign indices
  const running: Record<ParteType, number> = { contratante: 0, contratado: 0 };
  const results: ParteIndex[] = [];

  for (const type of normalized) {
    running[type]++;
    results.push({
      type,
      index: running[type],
      total: counts[type],
    });
  }

  return results;
}

/**
 * Formats a parte prefix label from an index.
 *
 * If there's only one party of that role, no ordinal number is shown.
 * If there are 2+, prefix with "1º ", "2º ", etc.
 */
export function formatParteLabel(info: ParteIndex): string {
  const roleLabel = info.type === 'contratante' ? 'CONTRATANTE' : 'CONTRATADO';

  if (info.total <= 1) {
    return `${roleLabel}: `;
  }

  return `${info.index}º ${roleLabel}: `;
}
