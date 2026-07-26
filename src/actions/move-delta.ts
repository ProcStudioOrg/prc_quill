/**
 * Builds the op list for an atomic "move" delta: remove `length` characters
 * at `start` and re-insert them (as `sliceOps`) at `target`, where `target`
 * is a position in the PRE-move document. The result applies as a single
 * updateContents call — one history entry, fully undoable.
 */
export function buildMoveOps(
  start: number,
  length: number,
  target: number,
  sliceOps: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  const ops: Array<Record<string, unknown>> = [];

  if (target <= start) {
    if (target > 0) ops.push({ retain: target });
    ops.push(...sliceOps);
    if (start - target > 0) ops.push({ retain: start - target });
    ops.push({ delete: length });
  } else {
    if (start > 0) ops.push({ retain: start });
    ops.push({ delete: length });
    // target beyond the moved range: positions after deletion shift left
    const gap = target - (start + length);
    if (gap > 0) ops.push({ retain: gap });
    ops.push(...sliceOps);
  }

  return ops;
}
