import { describe, it, expect } from 'vitest';
import { assignClausulaIds } from '../src/numbering/ids.js';

// Gerador determinístico para o teste não depender de crypto.randomUUID
function makeCounter() {
  let n = 0;
  return () => `gen-${++n}`;
}

describe('assignClausulaIds', () => {
  it('preserva ids existentes e únicos', () => {
    const out = assignClausulaIds(['a', 'b', 'c'], makeCounter());
    expect(out).toEqual(['a', 'b', 'c']);
  });

  it('atribui id novo onde está faltando', () => {
    const out = assignClausulaIds(['a', null, 'c'], makeCounter());
    expect(out).toEqual(['a', 'gen-1', 'c']);
  });

  it('trata string vazia como faltando', () => {
    const out = assignClausulaIds(['', 'b'], makeCounter());
    expect(out).toEqual(['gen-1', 'b']);
  });

  it('de-dup: a PRIMEIRA ocorrência mantém o id, as seguintes regeram', () => {
    // cenário: copiar-e-colar uma cláusula
    const out = assignClausulaIds(['a', 'b', 'a'], makeCounter());
    expect(out).toEqual(['a', 'b', 'gen-1']);
  });

  it('de-dup em split: duas linhas com o mesmo id viram uma antiga + uma nova', () => {
    // cenário: Enter no meio da cláusula 'x'
    const out = assignClausulaIds(['x', 'x'], makeCounter());
    expect(out[0]).toBe('x');
    expect(out[1]).toBe('gen-1');
  });

  it('regera para todas as repetições além da primeira', () => {
    const out = assignClausulaIds(['a', 'a', 'a'], makeCounter());
    expect(out).toEqual(['a', 'gen-1', 'gen-2']);
  });

  it('id gerado não colide com id existente mais adiante', () => {
    // o gerador produziria 'gen-1', que já existe na posição 2
    const out = assignClausulaIds([null, 'gen-1'], makeCounter());
    expect(out[0]).not.toBe('gen-1');
    expect(new Set(out).size).toBe(2);
  });

  it('lista vazia devolve lista vazia', () => {
    expect(assignClausulaIds([], makeCounter())).toEqual([]);
  });
});
