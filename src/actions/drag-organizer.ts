/**
 * Clause organizer — a floating drag handle (⋮⋮) that appears to the left of
 * the cláusula under the mouse. Dragging it moves the WHOLE clause block
 * (parent cláusula + its children) to another position; a drop indicator
 * line shows the target boundary while dragging.
 *
 * The handle is an overlay on `quill.container` (never inside the editable
 * DOM), so Quill's document model is untouched until the actual move, which
 * the module performs as a single atomic delta.
 */

const HANDLE_SVG = `<svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor"><circle cx="2.5" cy="3" r="1.4"/><circle cx="7.5" cy="3" r="1.4"/><circle cx="2.5" cy="8" r="1.4"/><circle cx="7.5" cy="8" r="1.4"/><circle cx="2.5" cy="13" r="1.4"/><circle cx="7.5" cy="13" r="1.4"/></svg>`;

export interface DragBlock {
  /** Clausula item blots: parent first, then its children */
  items: any[];
}

export interface DragOrganizerCallbacks {
  getBlocks: () => DragBlock[];
  /** Move block `sourceIndex` to sit at boundary `targetBoundary` (0..blocks.length) */
  moveBlock: (sourceIndex: number, targetBoundary: number) => void;
}

export class DragOrganizer {
  private quill: any;
  private callbacks: DragOrganizerCallbacks;
  private container: HTMLElement;
  private handle: HTMLElement;
  private indicator: HTMLElement;

  private hoveredBlockIndex = -1;
  private hoveredParentEl: HTMLElement | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private dragging = false;
  private dropBoundary = -1;
  private blockRects: Array<{ top: number; bottom: number }> = [];

  private onMouseMove = (e: MouseEvent) => this.trackHover(e);
  private onMouseLeave = () => {
    if (!this.dragging) this.scheduleHide();
  };
  private onPointerDown = (e: PointerEvent) => this.startDrag(e);
  private onPointerMove = (e: PointerEvent) => this.trackDrag(e);
  private onPointerUp = (e: PointerEvent) => this.endDrag(e);

  constructor(quill: any, callbacks: DragOrganizerCallbacks) {
    this.quill = quill;
    this.callbacks = callbacks;
    this.container = quill.container as HTMLElement;
    const doc = this.container.ownerDocument;

    this.handle = doc.createElement('div');
    this.handle.className = 'ql-clausula-drag-handle';
    this.handle.setAttribute('contenteditable', 'false');
    this.handle.setAttribute('title', 'Arraste para reordenar a cláusula');
    this.handle.innerHTML = HANDLE_SVG;
    this.container.appendChild(this.handle);

    this.indicator = doc.createElement('div');
    this.indicator.className = 'ql-clausula-drop-indicator';
    this.container.appendChild(this.indicator);

    this.container.addEventListener('mousemove', this.onMouseMove);
    this.container.addEventListener('mouseleave', this.onMouseLeave);
    this.handle.addEventListener('pointerdown', this.onPointerDown);
  }

  private hideHandle() {
    this.cancelHide();
    this.handle.classList.remove('visible');
    this.hoveredBlockIndex = -1;
    this.hoveredParentEl = null;
  }

  /** Hide with a grace period so the mouse can travel to the handle. */
  private scheduleHide() {
    if (this.hideTimer !== null) return;
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      this.hideHandle();
    }, 350);
  }

  private cancelHide() {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  /**
   * While a block is hovered, the strip from the handle to the block's
   * right edge (with vertical slack) counts as "still hovering" — without
   * it the handle vanishes as soon as the mouse leaves the text on its
   * way to grab it.
   */
  private isInReachCorridor(e: MouseEvent): boolean {
    if (!this.hoveredParentEl || !this.handle.classList.contains('visible')) {
      return false;
    }
    const parentRect = this.hoveredParentEl.getBoundingClientRect();
    const handleRect = this.handle.getBoundingClientRect();
    return (
      e.clientY >= Math.min(handleRect.top, parentRect.top) - 10 &&
      e.clientY <= Math.max(handleRect.bottom, parentRect.bottom) + 10 &&
      e.clientX >= handleRect.left - 14 &&
      e.clientX <= parentRect.right
    );
  }

  private trackHover(e: MouseEvent) {
    if (this.dragging) return;

    // Hovering the handle itself always keeps it alive
    if ((e.target as HTMLElement).closest?.('.ql-clausula-drag-handle')) {
      this.cancelHide();
      return;
    }

    const target = (e.target as HTMLElement).closest?.('.ql-clausula-item');
    if (!target) {
      if (this.isInReachCorridor(e)) {
        this.cancelHide();
      } else {
        this.scheduleHide();
      }
      return;
    }

    const blocks = this.callbacks.getBlocks();
    const index = blocks.findIndex((b) =>
      b.items.some((item: any) => item.domNode === target),
    );
    if (index === -1) {
      this.scheduleHide();
      return;
    }

    this.cancelHide();
    this.hoveredBlockIndex = index;
    this.hoveredParentEl = blocks[index].items[0].domNode as HTMLElement;
    const rect = this.hoveredParentEl.getBoundingClientRect();
    const contRect = this.container.getBoundingClientRect();
    this.handle.style.top = `${rect.top - contRect.top + 2}px`;
    this.handle.style.left = `${Math.max(rect.left - contRect.left - 26, 2)}px`;
    this.handle.classList.add('visible');
  }

  private startDrag(e: PointerEvent) {
    if (this.hoveredBlockIndex === -1) return;
    e.preventDefault();
    this.dragging = true;
    this.dropBoundary = -1;
    try {
      this.handle.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events may carry an invalid pointerId */
    }
    this.handle.addEventListener('pointermove', this.onPointerMove);
    this.handle.addEventListener('pointerup', this.onPointerUp);
    this.container.classList.add('ql-clausula-dragging');

    // Snapshot block geometry and dim the source block
    const blocks = this.callbacks.getBlocks();
    const contRect = this.container.getBoundingClientRect();
    this.blockRects = blocks.map((b) => {
      const first = (b.items[0].domNode as HTMLElement).getBoundingClientRect();
      const last = (
        b.items[b.items.length - 1].domNode as HTMLElement
      ).getBoundingClientRect();
      return { top: first.top - contRect.top, bottom: last.bottom - contRect.top };
    });
    for (const item of blocks[this.hoveredBlockIndex].items) {
      (item.domNode as HTMLElement).classList.add('ql-drag-source');
    }
  }

  private trackDrag(e: PointerEvent) {
    if (!this.dragging) return;
    const contRect = this.container.getBoundingClientRect();
    const y = e.clientY - contRect.top;

    // Candidate boundaries: top of each block + bottom of the last block
    const boundaries = [
      ...this.blockRects.map((r) => r.top),
      this.blockRects.length > 0
        ? this.blockRects[this.blockRects.length - 1].bottom
        : 0,
    ];

    let best = 0;
    let bestDist = Infinity;
    boundaries.forEach((by, i) => {
      const dist = Math.abs(by - y);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });

    this.dropBoundary = best;
    const isNoop =
      best === this.hoveredBlockIndex || best === this.hoveredBlockIndex + 1;
    this.indicator.style.top = `${boundaries[best] - 1}px`;
    this.indicator.classList.toggle('visible', !isNoop);
  }

  private endDrag(e: PointerEvent) {
    try {
      this.handle.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.handle.removeEventListener('pointermove', this.onPointerMove);
    this.handle.removeEventListener('pointerup', this.onPointerUp);
    this.container.classList.remove('ql-clausula-dragging');
    this.indicator.classList.remove('visible');

    const source = this.hoveredBlockIndex;
    const boundary = this.dropBoundary;
    this.dragging = false;

    for (const el of this.container.querySelectorAll('.ql-drag-source')) {
      el.classList.remove('ql-drag-source');
    }

    const isNoop = boundary === -1 || boundary === source || boundary === source + 1;
    if (source !== -1 && !isNoop) {
      this.callbacks.moveBlock(source, boundary);
    }
    this.hideHandle();
  }

  destroy() {
    this.cancelHide();
    this.container.removeEventListener('mousemove', this.onMouseMove);
    this.container.removeEventListener('mouseleave', this.onMouseLeave);
    this.handle.removeEventListener('pointerdown', this.onPointerDown);
    this.handle.remove();
    this.indicator.remove();
  }
}
