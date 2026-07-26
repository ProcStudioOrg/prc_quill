import { describe, it, expect } from 'vitest';
import { exportMarkdown, exportHTML, parseDeltaToLines } from '../src/export/exporter.js';
import { DEFAULT_OPTIONS } from '../src/types.js';

const sampleDelta = {
  ops: [
    {
      insert: 'João da Silva, brasileiro, casado, empresário\n',
      attributes: { parte: 'contratante' },
    },
    {
      insert: 'Maria Oliveira, brasileira, solteira, advogada\n',
      attributes: { parte: 'contratado' },
    },
    { insert: 'Prestação de serviços\n', attributes: { objeto: 'true' } },
    { insert: 'Do Objeto\n', attributes: { clausula: 'clausula' } },
    { insert: 'O contrato tem por objeto X.\n', attributes: { clausula: 'subclausula' } },
    { insert: 'Vigência de 12 meses.\n', attributes: { clausula: 'paragrafo' } },
    { insert: 'Em parcelas mensais\n', attributes: { clausula: 'inciso' } },
    { insert: 'mediante depósito\n', attributes: { clausula: 'alinea' } },
    { insert: 'Do Preço\n', attributes: { clausula: 'clausula', locked: 'true' } },
    { insert: 'Texto com ' },
    { insert: 'negrito', attributes: { bold: true } },
    { insert: ' e ' },
    { insert: 'itálico', attributes: { italic: true } },
    { insert: '\n', attributes: { clausula: 'subclausula' } },
    {
      insert: {
        assinatura: { local: 'São Paulo/SP', dataAssinatura: '1 de março de 2026', testemunhas: 1 },
      },
    },
    { insert: '\n' },
  ],
};

describe('parseDeltaToLines', () => {
  it('materializes clausula, parte, and objeto labels', () => {
    const lines = parseDeltaToLines(sampleDelta, DEFAULT_OPTIONS);

    expect(lines[0]).toMatchObject({ kind: 'parte', label: 'CONTRATANTE: ' });
    expect(lines[1]).toMatchObject({ kind: 'parte', label: 'CONTRATADO: ' });
    expect(lines[2]).toMatchObject({ kind: 'objeto', label: 'OBJETO: ' });
    expect(lines[3]).toMatchObject({
      kind: 'clausula',
      clausulaType: 'clausula',
      label: 'CLÁUSULA PRIMEIRA — ',
    });
    expect(lines[4]).toMatchObject({ label: '1.1 ' });
    expect(lines[5]).toMatchObject({ label: 'Parágrafo Único. ' });
    expect(lines[6]).toMatchObject({ label: 'I — ' });
    expect(lines[7]).toMatchObject({ label: 'a) ' });
    expect(lines[8]).toMatchObject({ label: 'CLÁUSULA SEGUNDA — ', locked: true });
  });

  it('captures inline formatting as segments', () => {
    const lines = parseDeltaToLines(sampleDelta, DEFAULT_OPTIONS);
    const formatted = lines.find((l) => l.text.includes('negrito'))!;
    expect(formatted.segments).toEqual([
      { text: 'Texto com ' },
      { text: 'negrito', bold: true },
      { text: ' e ' },
      { text: 'itálico', italic: true },
    ]);
  });

  it('captures the assinatura embed with its config', () => {
    const lines = parseDeltaToLines(sampleDelta, DEFAULT_OPTIONS);
    const assinatura = lines.find((l) => l.kind === 'assinatura')!;
    expect(assinatura.assinatura).toMatchObject({ local: 'São Paulo/SP', testemunhas: 1 });
  });
});

describe('exportMarkdown', () => {
  const md = exportMarkdown(sampleDelta, DEFAULT_OPTIONS);

  it('includes materialized numbering', () => {
    expect(md).toContain('## CLÁUSULA PRIMEIRA — Do Objeto');
    expect(md).toContain('**1.1** O contrato tem por objeto X.');
    expect(md).toContain('**Parágrafo Único.** Vigência de 12 meses.');
    expect(md).toContain('I — Em parcelas mensais');
    expect(md).toContain('a\\) mediante depósito'); // escaped: avoids pandoc fancy_lists
  });

  it('includes partes and objeto with labels', () => {
    expect(md).toContain('**CONTRATANTE:** João da Silva');
    expect(md).toContain('**CONTRATADO:** Maria Oliveira');
    expect(md).toContain('**OBJETO:** Prestação de serviços');
  });

  it('renders inline formatting', () => {
    expect(md).toContain('**negrito**');
    expect(md).toContain('*itálico*');
  });

  it('renders the signature block from partes', () => {
    expect(md).toContain('São Paulo/SP, 1 de março de 2026');
    expect(md).toContain('João da Silva\nCONTRATANTE');
    expect(md).toContain('Maria Oliveira\nCONTRATADO');
    expect(md).toContain('Testemunha 1');
    expect(md).not.toContain('Testemunha 2'); // config asked for 1
  });
});

describe('exportHTML', () => {
  const html = exportHTML(sampleDelta, DEFAULT_OPTIONS);

  it('includes labels as real text content', () => {
    expect(html).toContain('CLÁUSULA PRIMEIRA — ');
    expect(html).toContain('<span class="qc-label">1.1 </span>');
    expect(html).toContain('Parágrafo Único. ');
  });

  it('preserves lock metadata and inline formatting', () => {
    expect(html).toContain('data-locked="true"');
    expect(html).toContain('<strong>negrito</strong>');
    expect(html).toContain('<em>itálico</em>');
  });

  it('renders the signature block', () => {
    expect(html).toContain('ql-assinatura-block');
    expect(html).toContain('João da Silva');
    expect(html).toContain('TESTEMUNHAS:');
  });

  it('exports table cells as a pipe table (MD) and <table> (HTML)', () => {
    const tableDelta = {
      ops: [
        { insert: 'Sócio\n', attributes: { table: 'row-1' } },
        { insert: 'Quotas\n', attributes: { table: 'row-1' } },
        { insert: 'João\n', attributes: { table: 'row-2' } },
        { insert: '500 | 50%\n', attributes: { table: 'row-2' } },
        { insert: 'depois\n' },
      ],
    };
    const md = exportMarkdown(tableDelta, DEFAULT_OPTIONS);
    expect(md).toContain('| Sócio | Quotas |');
    expect(md).toContain('| --- | --- |');
    expect(md).toContain('| João | 500 \\| 50% |'); // pipes escaped inside cells

    const html = exportHTML(tableDelta, DEFAULT_OPTIONS);
    expect(html).toContain('<table class="qc-table">');
    expect(html).toContain('<tr><td>Sócio</td><td>Quotas</td></tr>');
  });

  it('exports Word-style spacing as inline styles (HTML)', () => {
    const spacedDelta = {
      ops: [
        { insert: 'texto espaçado' },
        { insert: '\n', attributes: { lineheight: '1.5', spacing: '1em' } },
      ],
    };
    const html = exportHTML(spacedDelta, DEFAULT_OPTIONS);
    expect(html).toContain('style="line-height:1.5;margin-bottom:1em"');
  });

  it('escapes HTML in content', () => {
    const evil = {
      ops: [{ insert: '<script>alert(1)</script>\n', attributes: { clausula: 'clausula' } }],
    };
    const out = exportHTML(evil, DEFAULT_OPTIONS);
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
  });
});

describe('exportHTML custom-style (pandoc → DOCX)', () => {
  it('envolve cada nível no seu estilo nomeado', () => {
    const html = exportHTML(sampleDelta, DEFAULT_OPTIONS);
    expect(html).toContain('custom-style="Clausula"');
    expect(html).toContain('custom-style="Subclausula"');
    expect(html).toContain('custom-style="Paragrafo"');
    expect(html).toContain('custom-style="Inciso"');
    expect(html).toContain('custom-style="Alinea"');
    expect(html).toContain('custom-style="Parte"');
    expect(html).toContain('custom-style="Objeto"');
  });

  it('mantém o rótulo materializado dentro do bloco estilizado', () => {
    const html = exportHTML(sampleDelta, DEFAULT_OPTIONS);
    // o número precisa continuar sendo texto de verdade, não CSS
    expect(html).toMatch(/custom-style="Clausula"[\s\S]*?PRIMEIRA/);
  });

  it('texto comum não recebe custom-style', () => {
    const html = exportHTML({ ops: [{ insert: 'só texto\n' }] }, DEFAULT_OPTIONS);
    expect(html).not.toContain('custom-style');
  });
});

describe('exportHTML qc-* class no wrapper (PDF via weasyprint)', () => {
  // O pandoc descarta o atributo `class` do <p> ao converter para sua AST
  // interna (o nó Para não carrega Attr) — só o <div> wrapper sobrevive ao
  // round-trip. Por isso o CSS do PDF só funciona se a classe qc-*
  // estiver no MESMO elemento que leva o custom-style. Um teste que só
  // procura a classe em algum lugar do documento não pegaria uma regressão
  // em que ela acabasse indo parar em outro elemento (ex.: só no <p>,
  // como era antes desta correção) — por isso a asserção casa os dois
  // atributos dentro da mesma tag <div ...>.
  const cases: Array<[style: string, qcClass: string]> = [
    ['Clausula', 'qc-clausula qc-clausula'],
    ['Subclausula', 'qc-clausula qc-subclausula'],
    ['Paragrafo', 'qc-clausula qc-paragrafo'],
    ['Inciso', 'qc-clausula qc-inciso'],
    ['Alinea', 'qc-clausula qc-alinea'],
    ['Parte', 'qc-parte'],
    ['Objeto', 'qc-objeto'],
  ];

  it.each(cases)(
    'div custom-style="%s" carrega class="%s" na mesma tag',
    (style, qcClass) => {
      const html = exportHTML(sampleDelta, DEFAULT_OPTIONS);
      const divTag = html.match(new RegExp(`<div[^>]*custom-style="${style}"[^>]*>`));
      expect(divTag).not.toBeNull();
      expect(divTag![0]).toContain(`class="${qcClass}"`);
    },
  );
});
