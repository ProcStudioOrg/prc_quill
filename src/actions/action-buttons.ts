import { HIERARCHY } from '../types.js';
import type { ClausulaType, ClausulaActionName } from '../types.js';
import { ALL_ACTIONS } from '../types.js';

const LOCK_SVG = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/></svg>`;
const AGREE_SVG = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3.5 8.5 6.5 11.5 12.5 4.5"/></svg>`;
const DISAGREE_SVG = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="4" x2="12" y2="12"/><line x1="12" y1="4" x2="4" y2="12"/></svg>`;
const CONVERSATION_SVG = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h12v8H6l-3 2.5V11H2z"/><circle cx="5.5" cy="7" r="0.5" fill="currentColor" stroke="none"/><circle cx="8" cy="7" r="0.5" fill="currentColor" stroke="none"/><circle cx="10.5" cy="7" r="0.5" fill="currentColor" stroke="none"/></svg>`;
const REVIEW_SVG = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 1.5l1.6 3.6L13.5 6.5l-2.8 2.5.7 3.8L8 11l-3.4 1.8.7-3.8L2.5 6.5l3.9-1.4z"/></svg>`;

const ACTION_SPECS: Record<
  ClausulaActionName,
  { className: string; title: string; svg: string }
> = {
  lock: { className: 'ql-clausula-lock', title: 'Bloquear', svg: LOCK_SVG },
  agree: { className: 'ql-clausula-agree', title: 'Aprovar', svg: AGREE_SVG },
  disagree: { className: 'ql-clausula-disagree', title: 'Reprovar', svg: DISAGREE_SVG },
  conversation: { className: 'ql-clausula-conversation', title: 'Comentar', svg: CONVERSATION_SVG },
  review: { className: 'ql-clausula-review', title: 'Revisar com IA', svg: REVIEW_SVG },
};

export function createActionButtons(
  doc: Document,
  actions: ClausulaActionName[] = ALL_ACTIONS,
): HTMLDivElement {
  const container = doc.createElement('div');
  container.className = 'ql-clausula-actions';
  container.setAttribute('contenteditable', 'false');

  const wanted = new Set(actions);
  // Itera a ordem canônica, não a ordem pedida: a posição dos botões na tela
  // não deve depender de como o host escreveu o array.
  for (const name of ALL_ACTIONS) {
    if (!wanted.has(name)) continue;
    const spec = ACTION_SPECS[name];
    const btn = doc.createElement('button');
    btn.className = `ql-clausula-btn ${spec.className}`;
    btn.setAttribute('tabindex', '-1');
    btn.setAttribute('type', 'button');
    btn.setAttribute('title', spec.title);
    btn.innerHTML = spec.svg;
    container.appendChild(btn);
  }

  return container;
}

export function syncButtonState(
  actionsContainer: HTMLElement,
  domNode: HTMLElement,
  currentUser: string | undefined,
  users: string[] | undefined,
  children?: HTMLElement[],
): void {
  const lockBtn = actionsContainer.querySelector('.ql-clausula-lock') as HTMLButtonElement | null;
  const agreeBtn = actionsContainer.querySelector('.ql-clausula-agree') as HTMLButtonElement | null;
  const disagreeBtn = actionsContainer.querySelector('.ql-clausula-disagree') as HTMLButtonElement | null;

  // lock/agree/disagree podem não existir: o host escolhe quais botões
  // renderizar. Cada bloco abaixo trata sua própria ausência.
  if (lockBtn) {
    lockBtn.classList.toggle('active', domNode.classList.contains('ql-locked-true'));
  }
  if (!agreeBtn || !disagreeBtn) return;
  const isLocked = domNode.classList.contains('ql-locked-true');

  // Disable agree/disagree on locked items
  agreeBtn.disabled = isLocked;
  disagreeBtn.disabled = isLocked;

  if (!currentUser) {
    agreeBtn.classList.remove('active');
    disagreeBtn.classList.remove('active');
    return;
  }

  const type = domNode.getAttribute('data-clausula-type') as ClausulaType | null;
  const isParent = type ? HIERARCHY[type] === 0 : false;

  if (isParent && children && children.length > 0) {
    // Parent clausula: agreed when ALL children have ALL users agreed
    const allUsers = users || [currentUser];
    const allAgreed = children.every((child) => {
      const raw = child.getAttribute('data-agreed');
      if (!raw) return false;
      try {
        const agreed = JSON.parse(raw) as Record<string, boolean>;
        return allUsers.every((u) => agreed[u] === true);
      } catch {
        return false;
      }
    });
    const anyDisagreed = children.some((child) => {
      const raw = child.getAttribute('data-agreed');
      if (!raw) return false;
      try {
        const agreed = JSON.parse(raw) as Record<string, boolean>;
        return agreed[currentUser!] === false;
      } catch {
        return false;
      }
    });
    agreeBtn.classList.toggle('active', allAgreed);
    disagreeBtn.classList.toggle('active', anyDisagreed);
    domNode.classList.toggle('ql-agreed', allAgreed);
    domNode.classList.toggle('ql-disagreed', anyDisagreed);
  } else {
    // Child or standalone: check own data-agreed
    const raw = domNode.getAttribute('data-agreed');
    let userAgreed = false;
    let userDisagreed = false;
    if (raw) {
      try {
        const agreed = JSON.parse(raw) as Record<string, boolean>;
        userAgreed = agreed[currentUser] === true;
        userDisagreed = agreed[currentUser] === false;
      } catch {
        // ignore
      }
    }
    agreeBtn.classList.toggle('active', userAgreed);
    disagreeBtn.classList.toggle('active', userDisagreed);
    domNode.classList.toggle('ql-disagreed', userDisagreed);
  }
}
