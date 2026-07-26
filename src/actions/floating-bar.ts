import { HIERARCHY } from '../types.js';
import type { ClausulaType, FloatingBarButtonName } from '../types.js';
import { ALL_FLOATING_BUTTONS } from '../types.js';

// ── SVG Icons ──

const AGREE_ALL_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 12 9 17 20 6"/></svg>`;

const DISAGREE_ALL_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;

const LOCK_ALL_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;

const JUDGE_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="3"/><path d="M12 8v4"/><line x1="5" y1="12" x2="19" y2="12"/><line x1="5" y1="12" x2="5" y2="16"/><line x1="19" y1="12" x2="19" y2="16"/><line x1="12" y1="12" x2="12" y2="20"/><rect x="8" y="20" width="8" height="2" rx="1"/></svg>`;

const SHARE_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>`;

const SIGN_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3l4 4-10 10H7v-4L17 3z"/><path d="M2 21h20"/><path d="M14 7l4 4"/></svg>`;

export interface FloatingBarCallbacks {
  onAgreeAll?: () => void;
  onDisagreeAll?: () => void;
  onLockAll?: () => void;
  onJudge?: () => void;
  onShare?: () => void;
  onSign?: () => void;
}

const BAR_SPECS: Record<
  FloatingBarButtonName,
  { className: string; title: string; svg: string; key: keyof FloatingBarCallbacks }
> = {
  'agree-all': { className: 'ql-floating-agree-all', title: 'Aprovar tudo', svg: AGREE_ALL_SVG, key: 'onAgreeAll' },
  'disagree-all': { className: 'ql-floating-disagree-all', title: 'Reprovar tudo', svg: DISAGREE_ALL_SVG, key: 'onDisagreeAll' },
  'lock-all': { className: 'ql-floating-lock-all', title: 'Bloquear tudo', svg: LOCK_ALL_SVG, key: 'onLockAll' },
  judge: { className: 'ql-floating-judge', title: 'Parecer da IA', svg: JUDGE_SVG, key: 'onJudge' },
  share: { className: 'ql-floating-share', title: 'Compartilhar', svg: SHARE_SVG, key: 'onShare' },
  sign: { className: 'ql-floating-sign', title: 'Assinar', svg: SIGN_SVG, key: 'onSign' },
};

export function createFloatingBar(
  doc: Document,
  buttons: FloatingBarButtonName[] = ALL_FLOATING_BUTTONS,
  callbacks: FloatingBarCallbacks = {},
): HTMLDivElement {
  const bar = doc.createElement('div');
  bar.className = 'ql-clausula-floating-bar';
  bar.setAttribute('contenteditable', 'false');

  const wanted = new Set(buttons);
  for (const name of ALL_FLOATING_BUTTONS) {
    if (!wanted.has(name)) continue;
    const spec = BAR_SPECS[name];
    const el = doc.createElement('button');
    el.className = `ql-floating-btn ${spec.className}`;
    el.setAttribute('type', 'button');
    el.setAttribute('title', spec.title);
    el.innerHTML = spec.svg;
    const cb = callbacks[spec.key];
    if (cb) {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        cb();
      });
    }
    bar.appendChild(el);
  }

  return bar;
}

/**
 * Check if all clausula items (leaf-level, non-parent) have all users agreed.
 * Returns true only when every leaf item has `agreed[user] === true` for every user.
 */
export function isContractFullyAgreed(
  allItems: HTMLElement[],
  users: string[],
): boolean {
  if (users.length === 0 || allItems.length === 0) return false;

  // Only check leaf items: non-parent items, plus parent clausulas that
  // have no children (otherwise a contract of only top-level clausulas
  // could never be fully agreed).
  const isParent = (el: HTMLElement) => {
    const type = el.getAttribute('data-clausula-type') as ClausulaType | null;
    return type ? HIERARCHY[type] === 0 : false;
  };
  const leafItems = allItems.filter((el, i) => {
    if (!isParent(el)) return true;
    const next = allItems[i + 1];
    return next === undefined || isParent(next); // childless parent is a leaf
  });

  if (leafItems.length === 0) return false;

  return leafItems.every((el) => {
    const raw = el.getAttribute('data-agreed');
    if (!raw) return false;
    try {
      const agreed = JSON.parse(raw) as Record<string, boolean>;
      return users.every((u) => agreed[u] === true);
    } catch {
      return false;
    }
  });
}
