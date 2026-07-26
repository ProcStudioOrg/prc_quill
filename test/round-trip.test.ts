import { describe, it, expect } from 'vitest';
import { importMarkdown } from '../src/import/markdown-importer.js';
import { exportMarkdown, parseDeltaToLines } from '../src/export/exporter.js';
import { DEFAULT_OPTIONS } from '../src/types.js';

/**
 * Markdown no formato que CONTRATO_OUTPUT_RULES manda a IA produzir.
 * Este teste é o contrato entre o prompt do backend e o importador: se ele
 * quebrar, ou o prompt mudou sem o importador acompanhar, ou vice-versa.
 */
const CONTRATO_MD = `
CONTRATANTE: João da Silva, brasileiro, casado, empresário, CPF 111.111.111-11

CONTRATADO: Maria Oliveira, brasileira, solteira, advogada, CPF 222.222.222-22

OBJETO: Prestação de serviços advocatícios

## CLÁUSULA PRIMEIRA — DO OBJETO

1.1 O presente contrato tem por objeto a prestação de serviços.

§1º O prazo é de 12 meses.

I — primeira obrigação

a) detalhe da primeira obrigação

## CLÁUSULA SEGUNDA — DO PREÇO

2.1 O valor é de R$ 10.000,00.

Parágrafo Único. O pagamento é mensal.
`.trim();

function typesOf(md: string): string[] {
  const delta = importMarkdown(md);
  return parseDeltaToLines(delta, DEFAULT_OPTIONS)
    .filter((l) => l.kind === 'clausula' || l.kind === 'parte' || l.kind === 'objeto')
    .map((l) => l.clausulaType ?? l.kind);
}

describe('round-trip markdown → delta → markdown → delta', () => {
  it('reconhece toda a estrutura do contrato na primeira importação', () => {
    expect(typesOf(CONTRATO_MD)).toEqual([
      'parte', 'parte', 'objeto',
      'clausula', 'subclausula', 'paragrafo', 'inciso', 'alinea',
      'clausula', 'subclausula', 'paragrafo',
    ]);
  });

  it('a estrutura sobrevive a exportar e reimportar', () => {
    const delta1 = importMarkdown(CONTRATO_MD);
    const md2 = exportMarkdown(delta1, DEFAULT_OPTIONS);
    expect(typesOf(md2)).toEqual(typesOf(CONTRATO_MD));
  });

  it('não duplica rótulo: o texto da cláusula não contém o número', () => {
    const delta = importMarkdown(CONTRATO_MD);
    const linhas = parseDeltaToLines(delta, DEFAULT_OPTIONS);
    const primeira = linhas.find((l) => l.clausulaType === 'clausula');
    expect(primeira?.text).toBe('DO OBJETO');
    expect(primeira?.text).not.toContain('CLÁUSULA');
  });

  it('markdown sem estrutura de cláusula não produz cláusula nenhuma', () => {
    // é o caso que dispara o banner "a IA não estruturou" no frontend
    const delta = importMarkdown('Um parágrafo qualquer.\n\nOutro parágrafo.');
    const clausulas = parseDeltaToLines(delta, DEFAULT_OPTIONS)
      .filter((l) => l.kind === 'clausula');
    expect(clausulas).toHaveLength(0);
  });
});
