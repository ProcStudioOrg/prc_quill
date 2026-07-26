import { buildMoveOps } from './move-delta.js';

/**
 * Ghost Cut — a non-destructive cut, after Textualize's "ghost cut" idea
 * (https://ishmael.textualize.io/blog/ghost-cut/):
 *
 * - **Ctrl+X / Cmd+X (or menu Cut)**: nothing is deleted and nothing touches
 *   the clipboard. The selection just fades — it becomes "ghost" content.
 *   No undo entry is created.
 * - **Ctrl+V / Cmd+V**: the ghost content is moved to the cursor in ONE
 *   atomic delta — a single undo restores everything.
 * - **Escape**: the ghost returns to normal, nothing changed.
 * - A traditional destructive cut is still available as Ctrl+C + Backspace.
 *
 * When the selection covers whole line(s), the range is extended to include
 * the trailing newline so line formats (clausula, parte, objeto) travel with
 * the move — cutting a cláusula never leaves an orphaned numbered line
 * behind.
 */

interface GhostRange {
  index: number;
  length: number;
}

/** Scans a delta for the contiguous extent of `ghost` formatted content. */
export function findGhostRange(delta: { ops: any[] }): GhostRange | null {
  let pos = 0;
  let start = -1;
  let end = -1;
  for (const op of delta.ops || []) {
    const len =
      typeof op.insert === 'string' ? op.insert.length : op.insert ? 1 : 0;
    if (op.attributes?.ghost) {
      if (start === -1) start = pos;
      end = pos + len;
    }
    pos += len;
  }
  return start === -1 ? null : { index: start, length: end - start };
}

export class GhostCut {
  private quill: any;
  private isRangeLocked: (index: number, length: number) => boolean;

  constructor(
    quill: any,
    options: { isRangeLocked: (index: number, length: number) => boolean },
  ) {
    this.quill = quill;
    this.isRangeLocked = options.isRangeLocked;
  }

  get active(): boolean {
    return this.findRange() !== null;
  }

  private findRange(): GhostRange | null {
    return findGhostRange(this.quill.getContents());
  }

  /**
   * Expands a selection to include the trailing newline when it covers the
   * entire text of its line(s), so line formats move together.
   */
  private expandToLineBoundary(index: number, length: number): GhostRange {
    const quill = this.quill;
    const [startLine, startOffset] = quill.getLine(index);
    const [endLine, endOffset] = quill.getLine(index + length);
    if (!startLine || !endLine) return { index, length };

    const coversFromLineStart = startOffset === 0;
    // endLine.length() includes the trailing newline
    const coversToLineEnd = endOffset === endLine.length() - 1;
    const notLastDocLine = index + length + 1 < quill.getLength();

    if (coversFromLineStart && coversToLineEnd && notLastDocLine) {
      return { index, length: length + 1 };
    }
    return { index, length };
  }

  /** Handles a `cut` DOM event. Returns true when the event was consumed. */
  handleCut(event: ClipboardEvent): boolean {
    const selection = this.quill.getSelection();
    if (!selection || selection.length === 0) return false;

    event.preventDefault();
    if (this.isRangeLocked(selection.index, selection.length)) return true;

    this.cancel(); // only one ghost at a time — re-cutting re-targets

    const range = this.expandToLineBoundary(selection.index, selection.length);
    this.quill.formatText(range.index, range.length, 'ghost', 'true', 'silent');
    this.markGhostLines(range.index, range.length);
    this.quill.setSelection(range.index + range.length, 0, 'silent');
    return true;
  }

  /**
   * Lines fully covered by the ghost range get a line-level class so their
   * UI labels ("CLÁUSULA SEGUNDA — ", "2.1", "Parágrafo Primeiro.") fade
   * together with the content — the label is presentation DOM, not text,
   * so the inline ghost format alone cannot reach it.
   */
  private markGhostLines(index: number, length: number) {
    const lines = this.quill.getLines(index, Math.max(length, 1)) as any[];
    for (const line of lines) {
      if (!line?.domNode) continue;
      const lineStart = this.quill.getIndex(line);
      const lineEnd = lineStart + line.length(); // includes trailing \n
      const fullyCovered = lineStart >= index && lineEnd - 1 <= index + length;
      if (fullyCovered) line.domNode.classList.add('ql-ghost-line');
    }
  }

  private clearGhostLines() {
    const root = this.quill.root as HTMLElement;
    for (const el of root.querySelectorAll('.ql-ghost-line')) {
      el.classList.remove('ql-ghost-line');
    }
  }

  /** Handles a `paste` DOM event. Returns true when the event was consumed. */
  handlePaste(event: ClipboardEvent): boolean {
    const marked = this.findRange();
    if (!marked) return false;

    event.preventDefault();

    // Quill never applies inline formats to newline characters, so the
    // ghost attribute stops at the line text. Re-expand here so full-line
    // cuts move their trailing newline (and with it the line format) —
    // otherwise cutting a cláusula would leave an orphaned numbered line.
    const ghost = this.expandToLineBoundary(marked.index, marked.length);

    const selection = this.quill.getSelection(true);
    const target = selection ? selection.index : ghost.index;

    // Pasting inside the ghost itself: just wake the content back up.
    if (target > ghost.index && target < ghost.index + ghost.length) {
      this.cancel();
      return true;
    }
    if (this.isRangeLocked(target, 0)) {
      return true; // never move content into a locked line
    }

    // Strip the transient format first (silent), then move atomically.
    this.clearGhostLines();
    this.quill.formatText(marked.index, marked.length, 'ghost', false, 'silent');
    const slice = this.quill.getContents(ghost.index, ghost.length);
    const ops = buildMoveOps(ghost.index, ghost.length, target, slice.ops);
    this.quill.updateContents({ ops }, 'user');

    const finalIndex =
      target <= ghost.index ? target + ghost.length : target;
    this.quill.setSelection(finalIndex, 0, 'silent');
    return true;
  }

  /** Cancels an active ghost (Escape). Returns true when one was cleared. */
  cancel(): boolean {
    this.clearGhostLines();
    const ghost = this.findRange();
    if (!ghost) return false;
    this.quill.formatText(ghost.index, ghost.length, 'ghost', false, 'silent');
    return true;
  }

  destroy() {
    this.cancel();
  }
}
