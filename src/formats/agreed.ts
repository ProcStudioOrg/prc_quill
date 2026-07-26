import Quill from 'quill';

// Import parchment through Quill so we share the exact copy Quill's
// registry uses (a second parchment instance would break instanceof
// checks and silently disable the attributor).
const { Attributor, Scope } = Quill.import('parchment') as any;

class AgreedAttributor extends Attributor {
  constructor(attrName: string, keyName: string, options?: Record<string, unknown>) {
    super(attrName, keyName, options);
  }

  add(node: HTMLElement, value: Record<string, boolean> | string) {
    const normalized = typeof value === 'string' ? JSON.parse(value) : value;
    node.setAttribute('data-agreed', JSON.stringify(normalized));

    const values = Object.values(normalized);
    const allAgreed = values.length > 0 && values.every(Boolean);
    const anyDisagreed = values.some((v) => v === false);
    node.classList.toggle('ql-agreed', allAgreed);
    node.classList.toggle('ql-disagreed', anyDisagreed);

    return true;
  }

  remove(node: HTMLElement) {
    node.removeAttribute('data-agreed');
    node.classList.remove('ql-agreed');
    node.classList.remove('ql-disagreed');
  }

  value(node: HTMLElement): Record<string, boolean> | undefined {
    const raw = node.getAttribute('data-agreed');
    if (!raw) return undefined;
    try {
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  }
}

const Agreed = new AgreedAttributor('agreed', 'data-agreed', {
  scope: Scope.BLOCK,
});

export default Agreed;
