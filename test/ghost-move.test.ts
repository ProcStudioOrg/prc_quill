import { describe, it, expect } from 'vitest';
import { buildMoveOps } from '../src/actions/move-delta.js';
import { findGhostRange } from '../src/actions/ghost-cut.js';

// Applies a delta (retain/delete/insert of plain strings) to a string — a
// tiny delta interpreter so the move math is verified end to end.
function apply(doc: string, ops: Array<Record<string, any>>): string {
  let out = '';
  let pos = 0;
  for (const op of ops) {
    if (op.retain) {
      out += doc.slice(pos, pos + op.retain);
      pos += op.retain;
    } else if (op.delete) {
      pos += op.delete;
    } else if (typeof op.insert === 'string') {
      out += op.insert;
    }
  }
  return out + doc.slice(pos);
}

describe('buildMoveOps', () => {
  const doc = 'AAABBBCCCDDD';

  it('moves a range forward', () => {
    // move "BBB" (3..6) to before "DDD" (9)
    const ops = buildMoveOps(3, 3, 9, [{ insert: 'BBB' }]);
    expect(apply(doc, ops)).toBe('AAACCCBBBDDD');
  });

  it('moves a range backward', () => {
    // move "CCC" (6..9) to position 0
    const ops = buildMoveOps(6, 3, 0, [{ insert: 'CCC' }]);
    expect(apply(doc, ops)).toBe('CCCAAABBBDDD');
  });

  it('moves to the very end', () => {
    const ops = buildMoveOps(0, 3, 12, [{ insert: 'AAA' }]);
    expect(apply(doc, ops)).toBe('BBBCCCDDDAAA');
  });

  it('handles adjacent forward target (no gap)', () => {
    const ops = buildMoveOps(0, 3, 6, [{ insert: 'AAA' }]);
    expect(apply(doc, ops)).toBe('BBBAAACCCDDD');
  });

  it('produces a single-entry-friendly op list (no zero retains)', () => {
    const ops = buildMoveOps(0, 3, 6, [{ insert: 'AAA' }]);
    expect(ops.every((op) => op.retain !== 0)).toBe(true);
  });
});

describe('findGhostRange', () => {
  it('finds a contiguous ghost range', () => {
    const delta = {
      ops: [
        { insert: 'antes ' },
        { insert: 'fantasma', attributes: { ghost: 'true' } },
        { insert: ' depois\n' },
      ],
    };
    expect(findGhostRange(delta)).toEqual({ index: 6, length: 8 });
  });

  it('spans multiple ghost ops (including formatted newlines)', () => {
    const delta = {
      ops: [
        { insert: 'x\n' },
        { insert: 'linha', attributes: { ghost: 'true' } },
        { insert: '\n', attributes: { ghost: 'true', clausula: 'clausula' } },
        { insert: 'resto\n' },
      ],
    };
    expect(findGhostRange(delta)).toEqual({ index: 2, length: 6 });
  });

  it('returns null when there is no ghost', () => {
    expect(findGhostRange({ ops: [{ insert: 'nada\n' }] })).toBeNull();
  });

  it('counts embeds as length 1', () => {
    const delta = {
      ops: [
        { insert: { assinatura: {} } },
        { insert: 'fantasma', attributes: { ghost: 'true' } },
      ],
    };
    expect(findGhostRange(delta)).toEqual({ index: 1, length: 8 });
  });
});
