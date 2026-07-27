import Quill from 'quill';
import ClausulaItem from './blots/clausula-item.js';
import ClausulaContainer from './blots/clausula-container.js';
import ParteItem from './blots/parte-item.js';
import ParteContainer from './blots/parte-container.js';
import ObjetoItem from './blots/objeto-item.js';
import ObjetoContainer from './blots/objeto-container.js';
import AssinaturaEmbed from './blots/assinatura-embed.js';
import LockedAttribute from './formats/locked.js';
import ClausulaIdAttribute from './formats/clausula-id.js';
import AgreedAttribute from './formats/agreed.js';
import GhostAttribute from './formats/ghost.js';
import { LineHeightAttribute, ParagraphSpacingAttribute } from './formats/spacing.js';
import { GhostCut } from './actions/ghost-cut.js';
import { DragOrganizer } from './actions/drag-organizer.js';
import { buildMoveOps } from './actions/move-delta.js';
import { computeIndices } from './numbering/counter.js';
import { formatLabel } from './numbering/formatter.js';
import { assignClausulaIds } from './numbering/ids.js';
import { computeParteIndices, formatParteLabel } from './partes/partes-counter.js';
import { extractSignatureLines } from './assinatura/assinatura-sync.js';
import { renderAssinatura } from './assinatura/assinatura-renderer.js';
import { clausulaHandler, parteHandler, objetoHandler, assinaturaHandler } from './toolbar/handler.js';
import { AUTOFILL_PREFIX, matchTrigger, matchExtraTrigger } from './autofill.js';
import { PROMOTE_ORDER, HIERARCHY, DEFAULT_OPTIONS, ALL_ACTIONS, ALL_FLOATING_BUTTONS } from './types.js';
import { exportMarkdown, exportHTML, exportLabels } from './export/exporter.js';
import { createActionButtons, syncButtonState } from './actions/action-buttons.js';
import { createFloatingBar, isContractFullyAgreed } from './actions/floating-bar.js';
import type { ClausulaModuleOptions, ClausulaType, ConversationContext, ClausulaLabel } from './types.js';

const Module = Quill.import('core/module') as any;
const Sources = (Quill as any).sources || { USER: 'user', SILENT: 'silent', API: 'api' };

class ClausulaModule extends Module {
  static DEFAULTS = { ...DEFAULT_OPTIONS };

  options: ClausulaModuleOptions;
  private renumberScheduled = false;
  private rafId: number | null = null;
  private destroyed = false;
  private floatingBar: HTMLElement | null = null;
  private ghostCut: GhostCut | null = null;
  private dragOrganizer: DragOrganizer | null = null;
  // Identidade de blot -> clausulaId que ele tinha ao final do último sync.
  // Chave por objeto (não por id/índice, que mudam a cada edição) — é o que
  // permite ao de-dup de ids.ts saber qual posição JÁ possuía o id ANTES
  // desta edição, mesmo quando um paste-antes muda quem é "primeiro em
  // ordem de documento". Ver syncClausulaIds().
  private clausulaIdOwners = new WeakMap<object, string>();

  // Named handlers so destroy() can detach them
  private textChangeRenumber = () => this.scheduleRenumber();
  private lockedRevertHandler = (delta: any, oldDelta: any, source: string) => {
    if (source !== Sources.USER) return;
    if (this.doesDeltaTouchLockedLine(delta, oldDelta)) {
      // API source: the host sees the revert via text-change, and this
      // listener only reacts to USER deltas so it cannot re-enter itself.
      const inverse = delta.invert(oldDelta);
      this.quill.updateContents(inverse, Sources.API);
      const stack = this.quill.history?.stack;
      if (stack?.undo?.length) stack.undo.pop();
    }
  };
  private beforeInputHandler = (e: InputEvent) => {
    if (this.isSelectionOnLockedLine()) e.preventDefault();
  };
  private pasteHandler = (e: ClipboardEvent) => {
    if (this.isSelectionOnLockedLine()) {
      e.preventDefault();
      return;
    }
    this.ghostCut?.handlePaste(e);
  };
  private cutHandler = (e: ClipboardEvent) => {
    this.ghostCut?.handleCut(e);
  };

  static register() {
    Quill.register(ClausulaItem, true);
    Quill.register(ClausulaContainer, true);
    Quill.register(ParteItem, true);
    Quill.register(ParteContainer, true);
    Quill.register(ObjetoItem, true);
    Quill.register(ObjetoContainer, true);
    Quill.register(AssinaturaEmbed, true);
    Quill.register(LockedAttribute, true);
    Quill.register(ClausulaIdAttribute, true);
    Quill.register(AgreedAttribute, true);
    Quill.register(GhostAttribute, true);
    Quill.register(LineHeightAttribute, true);
    Quill.register(ParagraphSpacingAttribute, true);
  }

  constructor(quill: any, options: Partial<ClausulaModuleOptions>) {
    super(quill, options);
    this.options = { ...DEFAULT_OPTIONS, ...options };

    // Register toolbar handlers
    const toolbar = quill.getModule('toolbar');
    if (toolbar) {
      toolbar.addHandler('clausula', clausulaHandler);
      toolbar.addHandler('parte', parteHandler);
      toolbar.addHandler('objeto', objetoHandler);
      toolbar.addHandler('assinatura', assinaturaHandler);
      this.enhanceToolbar(toolbar);
    }

    // Add keyboard bindings
    this.addKeyboardBindings();

    // Listen for text changes to trigger renumbering
    quill.on('text-change', this.textChangeRenumber);

    // Locked-line edit prevention + Ghost Cut (cut/paste interception)
    this.ghostCut = new GhostCut(quill, {
      isRangeLocked: (index, length) => this.isRangeLocked(index, length),
    });
    this.addLockedLinePrevention();

    // Clause organizer (drag handle to reorder clause blocks)
    if (this.options.showDragHandle !== false) {
      this.dragOrganizer = new DragOrganizer(quill, {
        getBlocks: () => this.getClausulaBlocks(),
        moveBlock: (source, boundary) => this.moveClausulaBlock(source, boundary),
      });
    }

    // Floating action bar
    // floatingBar undefined = todos; [] = nenhum
    if (this.options.floatingBar?.length !== 0) {
      this.initFloatingBar();
    }

    // Initial renumber
    this.scheduleRenumber();
  }

  /**
   * Detaches all listeners and overlay DOM. Call when unmounting the editor
   * (SPAs); the module must not be used afterwards.
   */
  destroy() {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.quill.off('text-change', this.textChangeRenumber);
    this.quill.off('text-change', this.lockedRevertHandler);

    const root = this.quill.root as HTMLElement;
    root.removeEventListener('beforeinput', this.beforeInputHandler as any, true);
    root.removeEventListener('paste', this.pasteHandler, true);
    root.removeEventListener('cut', this.cutHandler, true);

    this.ghostCut?.destroy();
    this.ghostCut = null;
    this.dragOrganizer?.destroy();
    this.dragOrganizer = null;
    this.floatingBar?.remove();
    this.floatingBar = null;

    for (const el of root.querySelectorAll('.ql-clausula-actions')) {
      el.remove();
    }
  }

  /**
   * Add tooltips and visual enhancements to toolbar controls.
   */
  private enhanceToolbar(toolbar: any) {
    const container = toolbar.container as HTMLElement;
    if (!container) return;

    // Add tooltips to pickers and buttons
    const clausulaPicker = container.querySelector('.ql-clausula') as HTMLElement;
    if (clausulaPicker) {
      clausulaPicker.setAttribute('title', 'Tipo de cláusula (ou digite: cl, par, inc, al + Espaço)');
    }

    const partePicker = container.querySelector('.ql-picker.ql-parte') as HTMLElement;
    if (partePicker) {
      partePicker.setAttribute('title', 'Partes do contrato (ou digite: contratante, contratado + Espaço)');
    }

    const objetoBtn = container.querySelector('.ql-objeto') as HTMLElement;
    if (objetoBtn) {
      objetoBtn.setAttribute('title', 'Inserir OBJETO do contrato (ou digite: objeto + Espaço)');
    }

    const assinaturaBtn = container.querySelector('.ql-assinatura') as HTMLElement;
    if (assinaturaBtn) {
      assinaturaBtn.setAttribute('title', 'Inserir bloco de assinaturas');
    }
  }

  /**
   * Prepend a binding so it fires before Quill's built-in handlers.
   * Quill's addBinding() uses push(), so built-in Backspace/Enter handlers
   * consume events before late-registered bindings. We unshift instead.
   */
  private prependBinding(keyboard: any, key: string, binding: any) {
    keyboard.bindings[key] = keyboard.bindings[key] || [];
    keyboard.bindings[key].unshift(binding);
  }

  private removeClausulaFormat() {
    this.quill.format('clausula', false, Sources.USER);
  }

  private removeParteFormat() {
    this.quill.format('parte', false, Sources.USER);
  }

  private removeObjetoFormat() {
    this.quill.format('objeto', false, Sources.USER);
  }

  private addKeyboardBindings() {
    const keyboard = this.quill.getModule('keyboard') as any;
    const self = this;

    // ── Clausula bindings ──

    // Enter on empty clausula item: remove format
    this.prependBinding(keyboard, 'Enter', {
      key: 'Enter',
      collapsed: true,
      empty: true,
      format: ['clausula'],
      handler() {
        self.removeClausulaFormat();
        return false;
      },
    });

    // Backspace at offset 0 on clausula line: remove format
    this.prependBinding(keyboard, 'Backspace', {
      key: 'Backspace',
      collapsed: true,
      offset: 0,
      format: ['clausula'],
      shiftKey: null,
      metaKey: null,
      ctrlKey: null,
      altKey: null,
      handler() {
        self.removeClausulaFormat();
        return false;
      },
    });

    // Delete on empty clausula line: also remove format
    this.prependBinding(keyboard, 'Delete', {
      key: 'Delete',
      collapsed: true,
      empty: true,
      format: ['clausula'],
      shiftKey: null,
      metaKey: null,
      ctrlKey: null,
      altKey: null,
      handler() {
        self.removeClausulaFormat();
        return false;
      },
    });

    // Tab: promote to deeper type in hierarchy
    this.prependBinding(keyboard, 'Tab', {
      key: 'Tab',
      format: ['clausula'],
      handler(range: any, context: any) {
        if (context.collapsed && context.offset !== 0) return true;
        const currentType = context.format.clausula as ClausulaType;
        const currentIdx = PROMOTE_ORDER.indexOf(currentType);
        if (currentIdx < PROMOTE_ORDER.length - 1) {
          self.quill.format('clausula', PROMOTE_ORDER[currentIdx + 1], Sources.USER);
        }
        return false;
      },
    });

    // Shift+Tab: demote to shallower type
    this.prependBinding(keyboard, 'Tab', {
      key: 'Tab',
      shiftKey: true,
      format: ['clausula'],
      handler(range: any, context: any) {
        if (context.collapsed && context.offset !== 0) return true;
        const currentType = context.format.clausula as ClausulaType;
        const currentIdx = PROMOTE_ORDER.indexOf(currentType);
        if (currentIdx > 0) {
          self.quill.format('clausula', PROMOTE_ORDER[currentIdx - 1], Sources.USER);
        } else {
          self.removeClausulaFormat();
        }
        return false;
      },
    });

    // ── Parte bindings ──

    // Enter on empty parte item: remove format
    this.prependBinding(keyboard, 'Enter', {
      key: 'Enter',
      collapsed: true,
      empty: true,
      format: ['parte'],
      handler() {
        self.removeParteFormat();
        return false;
      },
    });

    // Backspace at offset 0 on parte line: remove format
    this.prependBinding(keyboard, 'Backspace', {
      key: 'Backspace',
      collapsed: true,
      offset: 0,
      format: ['parte'],
      shiftKey: null,
      metaKey: null,
      ctrlKey: null,
      altKey: null,
      handler() {
        self.removeParteFormat();
        return false;
      },
    });

    // Tab on parte line: toggle between contratante/contratado
    this.prependBinding(keyboard, 'Tab', {
      key: 'Tab',
      format: ['parte'],
      handler(range: any, context: any) {
        const currentType = context.format.parte;
        const newType = currentType === 'contratante' ? 'contratado' : 'contratante';
        self.quill.format('parte', newType, Sources.USER);
        return false;
      },
    });

    // ── Objeto bindings ──

    // Enter on empty objeto item: remove format
    this.prependBinding(keyboard, 'Enter', {
      key: 'Enter',
      collapsed: true,
      empty: true,
      format: ['objeto'],
      handler() {
        self.removeObjetoFormat();
        return false;
      },
    });

    // Backspace at offset 0 on objeto line: remove format
    this.prependBinding(keyboard, 'Backspace', {
      key: 'Backspace',
      collapsed: true,
      offset: 0,
      format: ['objeto'],
      shiftKey: null,
      metaKey: null,
      ctrlKey: null,
      altKey: null,
      handler() {
        self.removeObjetoFormat();
        return false;
      },
    });

    // ── Escape: cancel an active Ghost Cut ──
    this.prependBinding(keyboard, 'Escape', {
      key: 'Escape',
      handler() {
        // Returns true (propagate) when there was no ghost to cancel
        return !(self.ghostCut && self.ghostCut.cancel());
      },
    });

    // ── Autofill: type a trigger word + Space at the start of a plain line ──
    this.prependBinding(keyboard, ' ', {
      key: ' ',
      shiftKey: null,
      collapsed: true,
      format: {
        'code-block': false,
        blockquote: false,
        table: false,
        clausula: false,
        parte: false,
        objeto: false,
      },
      prefix: AUTOFILL_PREFIX,
      handler(range: any, context: any) {
        const triggerText = context.prefix as string;

        // Check clausula triggers first
        const clausulaType = matchTrigger(triggerText);
        // Check extra triggers (parte, objeto)
        const extraTrigger = matchExtraTrigger(triggerText);

        if (!clausulaType && !extraTrigger) return true;

        const formatName = clausulaType ? 'clausula' : extraTrigger!.format;
        const formatValue = clausulaType || extraTrigger!.value;

        const { length } = triggerText;
        const [line, offset] = self.quill.getLine(range.index);
        if (offset > length) return true;

        // Insert the space first so undo works cleanly
        self.quill.insertText(range.index, ' ', Sources.USER);
        self.quill.history.cutoff();

        // Delete the trigger text + the space we just inserted,
        // then apply the format to the line's trailing \n
        const delta = new (self.quill.constructor.import('delta'))()
          .retain(range.index - offset)
          .delete(length + 1)
          .retain(line.length() - 2 - offset)
          .retain(1, { [formatName]: formatValue });

        self.quill.updateContents(delta, Sources.USER);
        self.quill.history.cutoff();
        self.quill.setSelection(range.index - length, Sources.SILENT);
        return false;
      },
    });
  }

  private addLockedLinePrevention() {
    const root = this.quill.root as HTMLElement;

    // beforeinput: block typing on locked lines
    root.addEventListener('beforeinput', this.beforeInputHandler as any, true);

    // paste: block paste on locked lines, then Ghost Cut move
    root.addEventListener('paste', this.pasteHandler, true);

    // cut: Ghost Cut (non-destructive)
    root.addEventListener('cut', this.cutHandler, true);

    // Safety net: revert USER changes that touch locked lines. The
    // offending entry is dropped from the undo stack so history stays
    // consistent.
    this.quill.on('text-change', this.lockedRevertHandler);
  }

  private isRangeLocked(index: number, length: number): boolean {
    const lines = this.quill.getLines(index, Math.max(length, 1)) as any[];
    return lines.some(
      (line: any) => line?.domNode?.classList.contains('ql-locked-true'),
    );
  }

  private isSelectionOnLockedLine(): boolean {
    const selection = this.quill.getSelection();
    if (!selection) return false;
    return this.isRangeLocked(selection.index, selection.length);
  }

  /**
   * Checks the change against the OLD document (via oldDelta attributes),
   * so it still detects edits that deleted or merged away a locked line.
   * Line attributes live on the trailing \n of each line in the delta.
   */
  private doesDeltaTouchLockedLine(delta: any, oldDelta: any): boolean {
    // Collect [lineStart, newlineIndex, locked] spans from the old document.
    const lines: Array<{ start: number; end: number; locked: boolean }> = [];
    let pos = 0;
    let lineStart = 0;
    for (const op of oldDelta.ops) {
      if (typeof op.insert === 'string') {
        let from = 0;
        let nl = op.insert.indexOf('\n');
        while (nl !== -1) {
          const newlineIndex = pos + nl;
          lines.push({
            start: lineStart,
            end: newlineIndex,
            locked: op.attributes?.locked === 'true',
          });
          lineStart = newlineIndex + 1;
          from = nl + 1;
          nl = op.insert.indexOf('\n', from);
        }
        pos += op.insert.length;
      } else if (op.insert) {
        pos += 1;
      }
    }

    // from/to are INCLUSIVE old-document character positions.
    const touchesLocked = (from: number, to: number) =>
      lines.some((l) => l.locked && from <= l.end && to >= l.start);

    // Walk the change and test each affected range against old-doc lines.
    let index = 0;
    for (const op of delta.ops) {
      if (op.retain && !op.attributes) {
        index += op.retain;
      } else if (op.delete) {
        if (touchesLocked(index, index + op.delete - 1)) return true;
        index += op.delete;
      } else if (op.retain && op.attributes) {
        if (touchesLocked(index, index + op.retain - 1)) return true;
        index += op.retain;
      } else if (op.insert) {
        if (touchesLocked(index, index)) return true;
        // Inserts do not consume old-document positions.
      }
    }
    return false;
  }

  private initFloatingBar() {
    const doc = this.quill.root.ownerDocument;
    const editorContainer = this.quill.container as HTMLElement;

    this.floatingBar = createFloatingBar(
      doc,
      this.options.floatingBar ?? ALL_FLOATING_BUTTONS,
      {
        onAgreeAll: () => this.handleGlobalAgree(),
        onDisagreeAll: () => this.handleGlobalDisagree(),
        onLockAll: () => this.handleGlobalLock(),
        onJudge: () => this.options.onJudge?.(),
        onShare: () => this.options.onShare?.(),
        onSign: () => this.options.onSign?.(),
      },
    );

    editorContainer.appendChild(this.floatingBar);
  }

  private getAllItems(): any[] {
    const containers = this.quill.scroll.descendants(ClausulaContainer) as any[];
    const allItems: any[] = [];
    for (const container of containers) {
      if (!container.children) continue;
      let cur = container.children.head;
      while (cur) {
        allItems.push(cur);
        cur = cur.next;
      }
    }
    return allItems;
  }

  private getAllParteItems(): any[] {
    const containers = this.quill.scroll.descendants(ParteContainer) as any[];
    const allItems: any[] = [];
    for (const container of containers) {
      if (!container.children) continue;
      let cur = container.children.head;
      while (cur) {
        allItems.push(cur);
        cur = cur.next;
      }
    }
    return allItems;
  }

  private getAllObjetoItems(): any[] {
    const containers = this.quill.scroll.descendants(ObjetoContainer) as any[];
    const allItems: any[] = [];
    for (const container of containers) {
      if (!container.children) continue;
      let cur = container.children.head;
      while (cur) {
        allItems.push(cur);
        cur = cur.next;
      }
    }
    return allItems;
  }

  private handleGlobalAgree() {
    const currentUser = this.options.currentUser;
    if (!currentUser) return;

    const allItems = this.getAllItems();
    for (const item of allItems) {
      const domNode = item.domNode as HTMLElement;
      if (domNode.classList.contains('ql-locked-true')) continue;
      if (this.isParentWithChildren(item, allItems)) continue; // agreement lives on leaves
      this.setAgreed(item, currentUser, true);
    }
    this.scheduleRenumber();
  }

  private handleGlobalDisagree() {
    const currentUser = this.options.currentUser;
    if (!currentUser) return;

    const allItems = this.getAllItems();
    for (const item of allItems) {
      const domNode = item.domNode as HTMLElement;
      if (domNode.classList.contains('ql-locked-true')) continue;
      if (this.isParentWithChildren(item, allItems)) continue; // agreement lives on leaves
      this.setAgreed(item, currentUser, false);
    }
    this.scheduleRenumber();
  }

  private handleGlobalLock() {
    const allItems = this.getAllItems();
    // If any item is unlocked, lock all. If all are locked, unlock all.
    const anyUnlocked = allItems.some(
      (item: any) => !item.domNode.classList.contains('ql-locked-true'),
    );
    const newValue = anyUnlocked ? 'true' : false;

    for (const item of allItems) {
      const index = this.quill.getIndex(item);
      this.quill.formatLine(index, 1, 'locked', newValue, Sources.API);
    }
    this.scheduleRenumber();
  }

  private syncFloatingBar() {
    if (!this.floatingBar) return;

    const signBtn = this.floatingBar.querySelector('.ql-floating-sign') as HTMLButtonElement | null;
    if (!signBtn) return;

    const allItems = this.getAllItems();
    const domNodes = allItems.map((item: any) => item.domNode as HTMLElement);
    const users = this.options.users || (this.options.currentUser ? [this.options.currentUser] : []);

    const fullyAgreed = isContractFullyAgreed(domNodes, users);
    signBtn.disabled = !fullyAgreed;
    signBtn.classList.toggle('ready', fullyAgreed);
  }

  private scheduleRenumber() {
    if (this.renumberScheduled || this.destroyed) return;
    this.renumberScheduled = true;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.renumberScheduled = false;
      if (this.destroyed) return;
      this.renumber();
      this.renumberPartes();
      this.enforceSingletonObjeto();
      this.syncAssinatura();
    });
  }

  /**
   * Exports the current document as pandoc-friendly Markdown with all
   * numbering labels materialized (suitable for MD → DOCX pipelines).
   */
  exportMarkdown(): string {
    return exportMarkdown(this.quill.getContents(), this.options);
  }

  /**
   * Exports the current document as clean HTML with all numbering labels
   * materialized (suitable for print/PDF/read-only display).
   */
  exportHTML(): string {
    return exportHTML(this.quill.getContents(), this.options);
  }

  /**
   * Rótulos materializados pareados com o clausulaId — usado pelo host para
   * resolver a âncora que o parecer da IA cita ("CLÁUSULA QUINTA") de volta
   * para a identidade estável da cláusula.
   */
  getClausulaLabels(): ClausulaLabel[] {
    return exportLabels(this.quill.getContents(), this.options);
  }

  /**
   * Rola até a cláusula e a destaca por 2s. Devolve false quando o id não
   * existe mais no documento (cláusula apagada) — o host usa isso para exibir
   * o apontamento sem link em vez de um link quebrado.
   */
  scrollToClausula(id: string): boolean {
    const node = this.quill.root.querySelector(
      `[data-clausula-id="${CSS.escape(id)}"]`,
    ) as HTMLElement | null;
    if (!node) return false;

    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    node.classList.add('ql-clausula-highlight');
    setTimeout(() => node.classList.remove('ql-clausula-highlight'), 2000);
    return true;
  }

  renumber() {
    // Collect ALL clausula items across every container in document order.
    const containers = this.quill.scroll.descendants(
      ClausulaContainer,
    ) as any[];

    const allItems: any[] = [];
    for (const container of containers) {
      if (!container.children) continue;
      let cur = container.children.head;
      while (cur) {
        allItems.push(cur);
        cur = cur.next;
      }
    }

    const indices = computeIndices(allItems);

    this.syncClausulaIds(allItems);

    allItems.forEach((item: any, i: number) => {
      const info = indices[i];
      if (!info) return;
      const label = formatLabel(info, this.options);
      const uiNode = item.domNode.querySelector('.ql-ui');
      if (uiNode && uiNode.textContent !== label) {
        uiNode.textContent = label;
      }
    });

    // Update action buttons if enabled
    if (this.options.actions?.length !== 0) {
      this.updateActions(allItems);
    }

    // Sync floating bar sign button state
    this.syncFloatingBar();
  }

  /**
   * Garante que toda cláusula tenha um `clausulaId` único.
   *
   * Roda dentro do ciclo de renumeração (que já percorre todos os itens em
   * ordem de documento a cada text-change), então cobre de uma vez os quatro
   * caminhos de criação — toolbar, autofill, importMarkdown e promote/demote —
   * mais copiar-e-colar e split, que são justamente os que produzem id
   * repetido. Ver src/numbering/ids.ts para a regra de desempate.
   *
   * O desempate usa `clausulaIdOwners` (blot -> id do último sync) para
   * preferir, dentro de um grupo duplicado, a posição cujo BLOT já possuía
   * aquele id antes desta edição — não a primeira em ordem de documento.
   * Isso resolve colar uma cópia ANTES do original: o blot original mantém
   * sua identidade JS (é o mesmo objeto), só a cópia é um blot novo, então
   * mesmo a cópia virando a "primeira" na tela, ela não bate no WeakMap e
   * perde a disputa.
   */
  private syncClausulaIds(allItems: any[]) {
    const current = allItems.map(
      (item: any) => item.domNode.getAttribute('data-clausula-id') || null,
    );

    const resolveOwner = (id: string, candidateIndices: number[]): number => {
      const previousOwnerIndex = candidateIndices.find(
        (i) => this.clausulaIdOwners.get(allItems[i]) === id,
      );
      return previousOwnerIndex ?? candidateIndices[0];
    };

    const next = assignClausulaIds(current, undefined, resolveOwner);

    for (let i = 0; i < allItems.length; i++) {
      this.clausulaIdOwners.set(allItems[i], next[i]);
      if (current[i] === next[i]) continue;
      const index = this.quill.getIndex(allItems[i]);
      // Sources.API: o host enxerga via text-change (e deve escutar sem
      // filtrar source), mas o listener interno de revert só reage a USER,
      // então isto não pode re-entrar.
      this.quill.formatLine(index, 1, 'clausulaId', next[i], Sources.API);
    }
  }

  renumberPartes() {
    const allItems = this.getAllParteItems();
    if (allItems.length === 0) return;

    const indices = computeParteIndices(allItems);

    allItems.forEach((item: any, i: number) => {
      const info = indices[i];
      if (!info) return;
      const label = formatParteLabel(info);
      const uiNode = item.domNode.querySelector('.ql-ui');
      if (uiNode && uiNode.textContent !== label) {
        uiNode.textContent = label;
      }
    });
  }

  enforceSingletonObjeto() {
    const allItems = this.getAllObjetoItems();

    // Keep the first objeto, remove the rest by converting to plain text
    if (allItems.length > 1) {
      for (let i = 1; i < allItems.length; i++) {
        const index = this.quill.getIndex(allItems[i]);
        this.quill.formatLine(index, 1, 'objeto', false, Sources.API);
      }
    }

    // Sync the toolbar button active state
    this.syncObjetoButton(allItems.length > 0);
  }

  private syncObjetoButton(hasObjeto: boolean) {
    const toolbar = this.quill.getModule('toolbar') as any;
    if (!toolbar || !toolbar.container) return;
    const btn = toolbar.container.querySelector('.ql-objeto') as HTMLElement;
    if (!btn) return;
    btn.classList.toggle('ql-active', hasObjeto);
  }

  syncAssinatura() {
    const assinaturaBlots = this.quill.scroll.descendants(AssinaturaEmbed) as any[];
    if (assinaturaBlots.length === 0) return;

    const parteItems = this.getAllParteItems();
    const lines = extractSignatureLines(parteItems);

    for (const blot of assinaturaBlots) {
      const config = AssinaturaEmbed.value(blot.domNode);
      const html = renderAssinatura(lines, config);
      if (blot.domNode.innerHTML !== html) {
        blot.domNode.innerHTML = html;
      }
    }
  }

  private updateActions(allItems: any[]) {
    const doc = this.quill.root.ownerDocument;

    for (const item of allItems) {
      const domNode = item.domNode as HTMLElement;
      let actionsContainer = domNode.querySelector('.ql-clausula-actions') as HTMLElement | null;

      if (!actionsContainer) {
        actionsContainer = createActionButtons(doc, this.options.actions ?? ALL_ACTIONS);
        domNode.appendChild(actionsContainer);
        item.actionsNode = actionsContainer;

        // Event delegation on the actions container
        actionsContainer.addEventListener('mousedown', (e: MouseEvent) => {
          e.preventDefault(); // Keep editor focus
          const target = (e.target as HTMLElement).closest('.ql-clausula-btn') as HTMLElement | null;
          if (!target) return;

          // Recompute items at click time: this listener is registered once
          // and would otherwise operate on a stale snapshot of the document.
          const currentItems = this.getAllItems();
          if (!currentItems.includes(item)) return; // blot no longer in document

          if (target.classList.contains('ql-clausula-lock')) {
            this.handleLock(item, currentItems);
          } else if (target.classList.contains('ql-clausula-agree')) {
            if (!target.hasAttribute('disabled') && !(target as HTMLButtonElement).disabled) {
              this.handleAgree(item, currentItems);
            }
          } else if (target.classList.contains('ql-clausula-disagree')) {
            if (!target.hasAttribute('disabled') && !(target as HTMLButtonElement).disabled) {
              this.handleDisagree(item, currentItems);
            }
          } else if (target.classList.contains('ql-clausula-conversation')) {
            this.handleConversation(item);
          } else if (target.classList.contains('ql-clausula-review')) {
            this.options.onClauseReview?.(this.buildConversationContext(item));
          }
        });
      }

      // Sync button state
      const type = domNode.getAttribute('data-clausula-type') as ClausulaType | null;
      const isParent = type ? HIERARCHY[type] === 0 : false;
      const children = isParent
        ? this.getChildren(item, allItems).map((b: any) => b.domNode as HTMLElement)
        : undefined;

      syncButtonState(
        actionsContainer,
        domNode,
        this.options.currentUser,
        this.options.users,
        children,
      );
    }
  }

  private handleLock(blot: any, allItems: any[]) {
    const domNode = blot.domNode as HTMLElement;
    const type = domNode.getAttribute('data-clausula-type') as ClausulaType | null;
    const isParent = type ? HIERARCHY[type] === 0 : false;
    const isLocked = domNode.classList.contains('ql-locked-true');
    const newValue = isLocked ? false : 'true';

    // Apply to self
    const index = this.quill.getIndex(blot);
    this.quill.formatLine(index, 1, 'locked', newValue, Sources.API);

    // If parent clausula, cascade to children
    if (isParent) {
      const children = this.getChildren(blot, allItems);
      for (const child of children) {
        const childIndex = this.quill.getIndex(child);
        this.quill.formatLine(childIndex, 1, 'locked', newValue, Sources.API);
      }
    }

    this.scheduleRenumber();
  }

  private handleAgree(blot: any, allItems: any[]) {
    const currentUser = this.options.currentUser;
    if (!currentUser) return;

    const domNode = blot.domNode as HTMLElement;
    const type = domNode.getAttribute('data-clausula-type') as ClausulaType | null;
    const isParent = type ? HIERARCHY[type] === 0 : false;

    const children = isParent ? this.getChildren(blot, allItems) : [];
    if (children.length > 0) {
      // Agree all children for current user
      for (const child of children) {
        this.setAgreed(child, currentUser, true);
      }
    } else {
      // Agree self (leaf item, or a parent clausula with no children)
      this.setAgreed(blot, currentUser, true);
    }

    this.scheduleRenumber();
  }

  private handleDisagree(blot: any, allItems: any[]) {
    const currentUser = this.options.currentUser;
    if (!currentUser) return;

    const domNode = blot.domNode as HTMLElement;
    const type = domNode.getAttribute('data-clausula-type') as ClausulaType | null;
    const isParent = type ? HIERARCHY[type] === 0 : false;

    const children = isParent ? this.getChildren(blot, allItems) : [];
    if (children.length > 0) {
      // Disagree all children for current user
      for (const child of children) {
        this.setAgreed(child, currentUser, false);
      }
    } else {
      // Disagree self (leaf item, or a parent clausula with no children)
      this.setAgreed(blot, currentUser, false);
    }

    this.scheduleRenumber();
  }

  private handleConversation(blot: any) {
    const callback = this.options.onConversation;
    if (!callback) return;

    callback(this.buildConversationContext(blot));
  }

  /**
   * Monta o contexto de conversa/revisão de uma cláusula — usado tanto pelo
   * botão de comentário quanto pelo de revisão por IA, que compartilham a
   * mesma forma de âncora (tipo, texto, domNode, autor, clausulaId).
   */
  private buildConversationContext(blot: any): ConversationContext {
    const domNode = blot.domNode as HTMLElement;
    const type = domNode.getAttribute('data-clausula-type') as ClausulaType;
    const uiNode = domNode.querySelector('.ql-ui');
    const text = domNode.textContent?.replace(uiNode?.textContent || '', '').trim() || '';

    return {
      type,
      text,
      domNode,
      currentUser: this.options.currentUser,
      clausulaId: domNode.getAttribute('data-clausula-id') || undefined,
    };
  }

  private setAgreed(blot: any, user: string, agree: boolean) {
    const domNode = blot.domNode as HTMLElement;
    const raw = domNode.getAttribute('data-agreed');
    let agreed: Record<string, boolean> = {};
    if (raw) {
      try {
        agreed = JSON.parse(raw);
      } catch {
        agreed = {};
      }
    }

    agreed[user] = agree;

    const index = this.quill.getIndex(blot);
    const value = Object.keys(agreed).length > 0 ? agreed : false;
    this.quill.formatLine(index, 1, 'agreed', value, Sources.API);
  }

  /**
   * Groups clausula items into blocks led by a parent cláusula (level 0)
   * followed by its children. Items before the first parent are not part
   * of any draggable block.
   */
  private getClausulaBlocks(): Array<{ items: any[] }> {
    const blocks: Array<{ items: any[] }> = [];
    let current: { items: any[] } | null = null;
    for (const item of this.getAllItems()) {
      const type = (item.domNode as HTMLElement).getAttribute(
        'data-clausula-type',
      ) as ClausulaType | null;
      if (type && HIERARCHY[type] === 0) {
        current = { items: [item] };
        blocks.push(current);
      } else if (current) {
        current.items.push(item);
      }
    }
    return blocks;
  }

  /**
   * Moves a whole clause block to another boundary as ONE atomic delta
   * (single undo). Blocks containing locked lines move with API source so
   * the reorder is allowed while their content stays protected.
   */
  private moveClausulaBlock(sourceIndex: number, targetBoundary: number) {
    const blocks = this.getClausulaBlocks();
    const source = blocks[sourceIndex];
    if (!source) return;

    const firstItem = source.items[0];
    const lastItem = source.items[source.items.length - 1];
    const start = this.quill.getIndex(firstItem);
    const length = this.quill.getIndex(lastItem) + lastItem.length() - start;

    let target: number;
    if (targetBoundary < blocks.length) {
      target = this.quill.getIndex(blocks[targetBoundary].items[0]);
    } else {
      const lastBlock = blocks[blocks.length - 1];
      const tail = lastBlock.items[lastBlock.items.length - 1];
      target = this.quill.getIndex(tail) + tail.length();
    }
    if (target >= start && target <= start + length) return; // no-op

    const slice = this.quill.getContents(start, length);
    const containsLocked = slice.ops.some(
      (op: any) => op.attributes?.locked === 'true',
    );
    const ops = buildMoveOps(start, length, target, slice.ops);
    this.quill.updateContents(
      { ops },
      containsLocked ? Sources.API : Sources.USER,
    );
    this.scheduleRenumber();
  }

  private isParentWithChildren(item: any, allItems: any[]): boolean {
    const type = (item.domNode as HTMLElement).getAttribute('data-clausula-type') as ClausulaType | null;
    const isParent = type ? HIERARCHY[type] === 0 : false;
    return isParent && this.getChildren(item, allItems).length > 0;
  }

  /**
   * Get all children after the given clausula (level 0) until the next level-0 item.
   * Works across container boundaries using the flattened allItems array.
   */
  private getChildren(blot: any, allItems: any[]): any[] {
    const startIdx = allItems.indexOf(blot);
    if (startIdx === -1) return [];

    const children: any[] = [];
    for (let i = startIdx + 1; i < allItems.length; i++) {
      const node = allItems[i].domNode as HTMLElement;
      const childType = node.getAttribute('data-clausula-type') as ClausulaType | null;
      if (childType && HIERARCHY[childType] === 0) break; // Next parent clausula
      children.push(allItems[i]);
    }
    return children;
  }
}

export default ClausulaModule;
