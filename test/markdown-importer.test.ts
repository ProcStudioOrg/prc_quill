import { describe, it, expect } from 'vitest';
import { importMarkdown, parseInline } from '../src/import/markdown-importer.js';
import { exportMarkdown } from '../src/export/exporter.js';
import { DEFAULT_OPTIONS } from '../src/types.js';

// Representative of what IADocs' system prompts make the LLM produce
const aiGeneratedContract = `---
title: "Contrato de Prestação de Serviços"
---

# CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS

**CONTRATANTE:** João da Silva, brasileiro, casado, empresário, CPF nº [INSERIR]

**CONTRATADA:** Maria Oliveira Advocacia, inscrita na OAB/SP sob nº [INSERIR]

**OBJETO:** Prestação de serviços de consultoria jurídica

## CLÁUSULA PRIMEIRA — DO OBJETO

1.1 O presente contrato tem por objeto a prestação de serviços jurídicos.

**1.2** Os serviços serão prestados de forma *presencial e remota*.

§1º O prazo de vigência será de 12 (doze) meses.

Parágrafo Único. As partes acordam com a renovação automática.

I — Em parcelas mensais e consecutivas

II - Com vencimento no quinto dia útil

a) mediante depósito bancário

b) ou transferência via PIX

## CLÁUSULA SEGUNDA - DO PREÇO

2.1 O valor total é de R$ 120.000,00 (**cento e vinte mil reais**).

Nestes termos, pede deferimento.
`;

describe('importMarkdown', () => {
  const delta = importMarkdown(aiGeneratedContract);
  const lineAttrs = delta.ops
    .filter((op) => op.insert === '\n' || (typeof op.insert === 'string' && op.insert.includes('\n')))
    .map((op) => op.attributes || {});

  it('drops YAML frontmatter', () => {
    const fullText = delta.ops.map((op) => (typeof op.insert === 'string' ? op.insert : '')).join('');
    expect(fullText).not.toContain('title:');
  });

  it('recognizes partes and strips their labels', () => {
    const ops = delta.ops;
    const contratanteIdx = ops.findIndex(
      (op) => op.attributes && (op.attributes as any).parte === 'contratante',
    );
    expect(contratanteIdx).toBeGreaterThan(-1);
    // The text before the parte newline must NOT contain the CONTRATANTE label
    const textOp = ops[contratanteIdx - 2] || ops[contratanteIdx - 1];
    const parteText = ops
      .slice(0, contratanteIdx)
      .map((o) => (typeof o.insert === 'string' ? o.insert : ''))
      .join('');
    expect(parteText).toContain('João da Silva');
    expect(parteText).not.toContain('CONTRATANTE');
  });

  it('maps CONTRATADA (feminine) to contratado', () => {
    expect(lineAttrs.some((a) => (a as any).parte === 'contratado')).toBe(true);
  });

  it('recognizes objeto', () => {
    expect(lineAttrs.some((a) => (a as any).objeto === 'true')).toBe(true);
  });

  it('recognizes cláusulas from headings and strips numbering labels', () => {
    const clausulas = lineAttrs.filter((a) => (a as any).clausula === 'clausula');
    expect(clausulas).toHaveLength(2);
    const fullText = delta.ops.map((op) => (typeof op.insert === 'string' ? op.insert : '')).join('');
    expect(fullText).toContain('DO OBJETO');
    expect(fullText).not.toContain('CLÁUSULA PRIMEIRA');
    expect(fullText).not.toContain('CLÁUSULA SEGUNDA');
  });

  it('recognizes subcláusulas (plain and bold), stripping "1.1" labels', () => {
    const subs = lineAttrs.filter((a) => (a as any).clausula === 'subclausula');
    expect(subs).toHaveLength(3); // 1.1, 1.2, 2.1
    const fullText = delta.ops.map((op) => (typeof op.insert === 'string' ? op.insert : '')).join('');
    expect(fullText).not.toMatch(/1\.1 O presente/);
  });

  it('recognizes parágrafos in § and word form', () => {
    const pars = lineAttrs.filter((a) => (a as any).clausula === 'paragrafo');
    expect(pars).toHaveLength(2);
  });

  it('recognizes incisos with — and - separators', () => {
    const incisos = lineAttrs.filter((a) => (a as any).clausula === 'inciso');
    expect(incisos).toHaveLength(2);
  });

  it('recognizes alíneas', () => {
    const alineas = lineAttrs.filter((a) => (a as any).clausula === 'alinea');
    expect(alineas).toHaveLength(2);
  });

  it('converts inline bold/italic to attributes', () => {
    const bold = delta.ops.find(
      (op) => typeof op.insert === 'string' && op.insert === 'cento e vinte mil reais',
    );
    expect(bold?.attributes).toMatchObject({ bold: true });
    const italic = delta.ops.find(
      (op) => typeof op.insert === 'string' && op.insert === 'presencial e remota',
    );
    expect(italic?.attributes).toMatchObject({ italic: true });
  });

  it('round-trips: import → export regenerates the numbering', () => {
    const md = exportMarkdown(delta, DEFAULT_OPTIONS);
    expect(md).toContain('## CLÁUSULA PRIMEIRA — DO OBJETO');
    expect(md).toContain('## CLÁUSULA SEGUNDA — DO PREÇO');
    expect(md).toContain('**1.1** O presente contrato');
    expect(md).toContain('**CONTRATANTE:** João da Silva');
    expect(md).toContain('I — Em parcelas mensais');
    expect(md).toContain('a\\) mediante depósito bancário');
  });

  it('handles empty input', () => {
    expect(importMarkdown('').ops).toEqual([{ insert: '\n' }]);
  });
});

describe('parseInline', () => {
  it('parses mixed inline formatting', () => {
    expect(parseInline('a **b** c *d* e _f_')).toEqual([
      { insert: 'a ' },
      { insert: 'b', attributes: { bold: true } },
      { insert: ' c ' },
      { insert: 'd', attributes: { italic: true } },
      { insert: ' e ' },
      { insert: 'f', attributes: { italic: true } },
    ]);
  });

  it('leaves plain text untouched', () => {
    expect(parseInline('sem formatação')).toEqual([{ insert: 'sem formatação' }]);
  });
});
