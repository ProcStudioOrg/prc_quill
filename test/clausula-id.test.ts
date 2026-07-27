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

  describe('resolveOwner (desempate por identidade, usado por module.ts)', () => {
    it('colar a cópia ANTES do original: sem resolveOwner, a cópia (agora primeira em ordem de documento) rouba o id', () => {
      // Reproduz o bug relatado: CLÁUSULA QUINTA original na posição 1; o
      // usuário cola uma cópia ANTES dela. Sem informação extra, o padrão
      // (primeira em ordem de documento) erra o dono.
      const out = assignClausulaIds(['x', 'x'], makeCounter());
      expect(out).toEqual(['x', 'gen-1']); // cópia (posição 0) fica com o id original — ERRADO
    });

    it('colar a cópia ANTES do original: resolveOwner preserva o dono anterior mesmo fora da posição 0', () => {
      // module.ts passa um resolveOwner apoiado em identidade de blot: sabe,
      // independente de ordem de documento, que a posição 1 é quem já
      // possuía 'x' antes desta edição (é o mesmo objeto blot de sempre).
      const resolveOwner = (id: string, candidateIndices: number[]) =>
        id === 'x' && candidateIndices.includes(1) ? 1 : candidateIndices[0];

      const out = assignClausulaIds(['x', 'x'], makeCounter(), resolveOwner);
      expect(out[0]).toBe('gen-1'); // cópia colada antes recebe id novo
      expect(out[1]).toBe('x'); // original mantém o id — comentários e parecer continuam ancorados nela
    });

    it('colar a cópia DEPOIS do original: resolveOwner concorda com o padrão (comportamento existente preservado)', () => {
      const resolveOwner = (id: string, candidateIndices: number[]) =>
        id === 'x' && candidateIndices.includes(0) ? 0 : candidateIndices[0];

      const out = assignClausulaIds(['x', 'x'], makeCounter(), resolveOwner);
      expect(out).toEqual(['x', 'gen-1']);
    });

    it('resolveOwner devolvendo índice fora do grupo cai para o padrão (primeira ocorrência)', () => {
      const badResolver = () => 99;
      const out = assignClausulaIds(['x', 'x'], makeCounter(), badResolver);
      expect(out).toEqual(['x', 'gen-1']);
    });

    it('resolveOwner só é consultado para grupos com mais de um candidato', () => {
      const resolveOwner = () => {
        throw new Error('não deveria ser chamado sem duplicata');
      };
      const out = assignClausulaIds(['a', 'b', 'c'], makeCounter(), resolveOwner);
      expect(out).toEqual(['a', 'b', 'c']);
    });
  });
});
