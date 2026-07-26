// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { createActionButtons } from '../src/actions/action-buttons.js';
import { createFloatingBar } from '../src/actions/floating-bar.js';

describe('createActionButtons', () => {
  it('renderiza apenas os botões pedidos, na ordem canônica', () => {
    const el = createActionButtons(document, ['lock', 'conversation', 'review']);
    const classes = [...el.querySelectorAll('button')].map((b) => b.className);
    expect(classes.some((c) => c.includes('ql-clausula-lock'))).toBe(true);
    expect(classes.some((c) => c.includes('ql-clausula-conversation'))).toBe(true);
    expect(classes.some((c) => c.includes('ql-clausula-review'))).toBe(true);
    expect(classes.some((c) => c.includes('ql-clausula-agree'))).toBe(false);
    expect(classes.some((c) => c.includes('ql-clausula-disagree'))).toBe(false);
  });

  it('lista vazia não renderiza botão nenhum', () => {
    const el = createActionButtons(document, []);
    expect(el.querySelectorAll('button')).toHaveLength(0);
  });

  it('renderiza os cinco quando todos são pedidos', () => {
    const el = createActionButtons(document, [
      'lock', 'agree', 'disagree', 'conversation', 'review',
    ]);
    expect(el.querySelectorAll('button')).toHaveLength(5);
  });
});

describe('createFloatingBar', () => {
  it('renderiza apenas os botões pedidos', () => {
    const bar = createFloatingBar(document, ['lock-all', 'judge'], {});
    const classes = [...bar.querySelectorAll('button')].map((b) => b.className);
    expect(classes.some((c) => c.includes('ql-floating-lock-all'))).toBe(true);
    expect(classes.some((c) => c.includes('ql-floating-judge'))).toBe(true);
    expect(classes.some((c) => c.includes('ql-floating-agree-all'))).toBe(false);
    expect(classes.some((c) => c.includes('ql-floating-sign'))).toBe(false);
  });

  it('não expõe mais o botão de undo/remake', () => {
    const bar = createFloatingBar(
      document,
      ['agree-all', 'disagree-all', 'lock-all', 'judge', 'share', 'sign'],
      {},
    );
    const classes = [...bar.querySelectorAll('button')].map((b) => b.className);
    expect(classes.some((c) => c.includes('undo'))).toBe(false);
    expect(bar.querySelectorAll('button')).toHaveLength(6);
  });
});
