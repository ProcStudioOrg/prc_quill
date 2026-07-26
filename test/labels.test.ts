import { describe, it, expect } from 'vitest';
import { exportLabels } from '../src/export/exporter.js';
import { DEFAULT_OPTIONS } from '../src/types.js';

const delta = {
  ops: [
    { insert: 'Do Objeto\n', attributes: { clausula: 'clausula', clausulaId: 'id-1' } },
    { insert: 'Detalhe do objeto\n', attributes: { clausula: 'subclausula', clausulaId: 'id-2' } },
    { insert: 'Do Preço\n', attributes: { clausula: 'clausula', clausulaId: 'id-3' } },
    { insert: 'Em parcelas\n', attributes: { clausula: 'inciso', clausulaId: 'id-4' } },
    { insert: 'texto solto sem cláusula\n' },
  ],
};

describe('exportLabels', () => {
  it('devolve um item por cláusula, em ordem de documento', () => {
    const labels = exportLabels(delta, DEFAULT_OPTIONS);
    expect(labels.map((l) => l.id)).toEqual(['id-1', 'id-2', 'id-3', 'id-4']);
  });

  it('materializa o mesmo rótulo que o export', () => {
    const labels = exportLabels(delta, DEFAULT_OPTIONS);
    // DEFAULT_OPTIONS.clausulaFormat === 'extenso'
    expect(labels[0].label).toContain('PRIMEIRA');
    expect(labels[2].label).toContain('SEGUNDA');
    // subclausulaFormat === 'dotted'
    expect(labels[1].label).toContain('1.1');
    // incisoFormat === 'roman'
    expect(labels[3].label).toContain('I');
  });

  it('inclui tipo e texto da cláusula', () => {
    const labels = exportLabels(delta, DEFAULT_OPTIONS);
    expect(labels[0].type).toBe('clausula');
    expect(labels[0].text).toBe('Do Objeto');
  });

  it('ignora linhas sem cláusula', () => {
    const labels = exportLabels(delta, DEFAULT_OPTIONS);
    expect(labels).toHaveLength(4);
  });

  it('pula cláusulas sem id em vez de quebrar', () => {
    const semId = { ops: [{ insert: 'Sem id\n', attributes: { clausula: 'clausula' } }] };
    expect(exportLabels(semId, DEFAULT_OPTIONS)).toEqual([]);
  });
});
