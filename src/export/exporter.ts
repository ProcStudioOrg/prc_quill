import { computeIndicesFromTypes } from '../numbering/counter.js';
import { formatLabel } from '../numbering/formatter.js';
import {
  computeParteIndicesFromTypes,
  formatParteLabel,
} from '../partes/partes-counter.js';
import { renderAssinatura } from '../assinatura/assinatura-renderer.js';
import type {
  AssinaturaConfig,
  ClausulaLabel,
  ClausulaModuleOptions,
  ClausulaType,
  ParteType,
  SignatureLine,
} from '../types.js';

/**
 * Delta-based document export.
 *
 * The delta is the single source of truth for persistence; numbering labels
 * ("CLÁUSULA PRIMEIRA — ", "1.1", "§1º") exist only as presentation-side UI
 * nodes and are NOT part of the delta. These exporters re-materialize the
 * labels from the delta's line attributes, producing output that carries the
 * full legal numbering:
 *
 * - `exportMarkdown` → pandoc-friendly Markdown (e.g. for DOCX conversion)
 * - `exportHTML`     → clean, class-annotated HTML (print / PDF / preview)
 */

interface DeltaOp {
  insert?: string | Record<string, unknown>;
  attributes?: Record<string, any>;
}

export interface DeltaLike {
  ops: DeltaOp[];
}

export interface ExportSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface ExportLine {
  kind: 'clausula' | 'parte' | 'objeto' | 'assinatura' | 'table-cell' | 'text';
  /** Row identifier when kind is 'table-cell' (cells of the same row share it) */
  tableRow?: string;
  clausulaType?: ClausulaType;
  parteType?: ParteType;
  /** Materialized numbering/prefix label ('' when not applicable) */
  label: string;
  /** Plain text content of the line */
  text: string;
  segments: ExportSegment[];
  locked?: boolean;
  agreed?: Record<string, boolean>;
  assinatura?: AssinaturaConfig;
  /** Word-style spacing (CSS values), when set on the line */
  lineHeight?: string;
  spacingAfter?: string;
  /** Identidade estável da cláusula (quando presente no delta) */
  clausulaId?: string;
}

const INLINE_KEYS = ['bold', 'italic', 'underline'] as const;

function inlineAttrs(attributes?: Record<string, any>): Partial<ExportSegment> {
  const out: Partial<ExportSegment> = {};
  if (!attributes) return out;
  for (const key of INLINE_KEYS) {
    if (attributes[key]) out[key] = true;
  }
  return out;
}

function parseAssinaturaValue(value: unknown): AssinaturaConfig {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  return (value as AssinaturaConfig) || {};
}

/**
 * Parses a delta into a flat list of logical lines with materialized
 * numbering labels. This is the shared document model both exporters use.
 */
export function parseDeltaToLines(
  delta: DeltaLike,
  options: ClausulaModuleOptions,
): ExportLine[] {
  const lines: ExportLine[] = [];
  let segments: ExportSegment[] = [];

  const flushLine = (attributes?: Record<string, any>) => {
    const text = segments.map((s) => s.text).join('');
    const base: ExportLine = {
      kind: 'text',
      label: '',
      text,
      segments,
    };
    if (attributes?.locked === 'true') base.locked = true;
    if (attributes?.agreed && typeof attributes.agreed === 'object') {
      base.agreed = attributes.agreed;
    }
    if (typeof attributes?.lineheight === 'string') base.lineHeight = attributes.lineheight;
    if (typeof attributes?.spacing === 'string') base.spacingAfter = attributes.spacing;
    if (attributes?.clausula) {
      base.kind = 'clausula';
      base.clausulaType = attributes.clausula as ClausulaType;
      if (typeof attributes.clausulaId === 'string') {
        base.clausulaId = attributes.clausulaId;
      }
    } else if (attributes?.parte) {
      base.kind = 'parte';
      base.parteType = attributes.parte as ParteType;
    } else if (attributes?.objeto) {
      base.kind = 'objeto';
    } else if (attributes?.table) {
      base.kind = 'table-cell';
      base.tableRow = String(attributes.table);
    }
    lines.push(base);
    segments = [];
  };

  for (const op of delta.ops || []) {
    if (typeof op.insert === 'string') {
      const parts = op.insert.split('\n');
      parts.forEach((part, i) => {
        if (part) segments.push({ text: part, ...inlineAttrs(op.attributes) });
        if (i < parts.length - 1) flushLine(op.attributes);
      });
    } else if (op.insert && typeof op.insert === 'object') {
      if ('assinatura' in op.insert) {
        // Block embed: occupies its own line
        lines.push({
          kind: 'assinatura',
          label: '',
          text: '',
          segments: [],
          assinatura: parseAssinaturaValue(op.insert.assinatura),
        });
      }
      // Other embeds (images, etc.) carry no exportable text — skipped.
    }
  }
  if (segments.length > 0) flushLine();

  // Materialize clausula numbering labels
  const clausulaLines = lines.filter((l) => l.kind === 'clausula');
  const clausulaIndices = computeIndicesFromTypes(
    clausulaLines.map((l) => l.clausulaType || null),
  );
  clausulaLines.forEach((line, i) => {
    line.label = formatLabel(clausulaIndices[i], options);
  });

  // Materialize parte labels
  const parteLines = lines.filter((l) => l.kind === 'parte');
  const parteIndices = computeParteIndicesFromTypes(
    parteLines.map((l) => l.parteType || null),
  );
  parteLines.forEach((line, i) => {
    line.label = formatParteLabel(parteIndices[i]);
  });

  // Objeto label
  for (const line of lines) {
    if (line.kind === 'objeto') line.label = 'OBJETO: ';
  }

  return lines;
}

/**
 * Mapa de rótulo → identidade das cláusulas do documento.
 *
 * O parecer da IA cita a cláusula pelo rótulo visível ("CLÁUSULA QUINTA"),
 * porque um uuid no prompt seria mutilado pela anonimização e copiado errado
 * pelo modelo. Este mapa é o que traduz o rótulo de volta para o clausulaId
 * na hora de rolar até a cláusula apontada.
 */
export function exportLabels(
  delta: DeltaLike,
  options: ClausulaModuleOptions,
): ClausulaLabel[] {
  return parseDeltaToLines(delta, options)
    .filter((l): l is ExportLine & { clausulaId: string; clausulaType: ClausulaType } =>
      l.kind === 'clausula' && !!l.clausulaId && !!l.clausulaType,
    )
    .map((l) => ({
      id: l.clausulaId,
      label: l.label,
      type: l.clausulaType,
      text: l.text,
    }));
}

/** Groups a run of consecutive table-cell lines into rows (cells sharing a row id). */
function groupTableRows(cells: ExportLine[]): ExportLine[][] {
  const rows: ExportLine[][] = [];
  let currentRow: ExportLine[] = [];
  let currentId: string | undefined;
  for (const cell of cells) {
    if (cell.tableRow !== currentId && currentRow.length > 0) {
      rows.push(currentRow);
      currentRow = [];
    }
    currentId = cell.tableRow;
    currentRow.push(cell);
  }
  if (currentRow.length > 0) rows.push(currentRow);
  return rows;
}

/** Signature lines derived from the parsed parte lines (name = text before first comma). */
function signatureLinesFrom(lines: ExportLine[]): SignatureLine[] {
  const result: SignatureLine[] = [];
  for (const line of lines) {
    if (line.kind !== 'parte' || !line.parteType) continue;
    const commaIdx = line.text.indexOf(',');
    const nome = (commaIdx >= 0 ? line.text.slice(0, commaIdx) : line.text).trim();
    if (nome) result.push({ nome, role: line.parteType });
  }
  return result;
}

/* ── Markdown ── */

function escapeMarkdownText(text: string): string {
  return text.replace(/([\\`*_])/g, '\\$1');
}

function segmentToMarkdown(segment: ExportSegment): string {
  let text = escapeMarkdownText(segment.text);
  // Underline has no core Markdown syntax; use pandoc's span syntax so
  // `pandoc -t docx` renders real underline.
  if (segment.underline) text = `[${text}]{.underline}`;
  if (segment.italic) text = `*${text}*`;
  if (segment.bold) text = `**${text}**`;
  return text;
}

function lineTextToMarkdown(line: ExportLine): string {
  return line.segments.map(segmentToMarkdown).join('');
}

function assinaturaToMarkdown(
  config: AssinaturaConfig,
  signatures: SignatureLine[],
): string {
  const parts: string[] = [];
  const local = config.local || '[Local]';
  const data = config.dataAssinatura || '[Data]';
  parts.push(`${local}, ${data}`);

  const rule = '\\_'.repeat(36); // escaped: a bare underscore run would parse as a thematic break
  for (const sig of signatures) {
    const role = sig.role === 'contratante' ? 'CONTRATANTE' : 'CONTRATADO';
    parts.push(`${rule}\n${escapeMarkdownText(sig.nome)}\n${role}`);
  }

  const testemunhas = config.testemunhas ?? 2;
  if (testemunhas > 0) {
    parts.push('TESTEMUNHAS:');
    for (let i = 1; i <= testemunhas; i++) {
      parts.push(`${rule}\nTestemunha ${i}\nNome / CPF`);
    }
  }
  return parts.join('\n\n');
}

/**
 * Exports a delta as pandoc-friendly Markdown with all numbering labels
 * materialized. Cláusulas become `##` headings (mapping to Heading 2 in
 * DOCX); every other label is emitted as literal bold text so pandoc/word
 * processors never renumber the legal structure.
 */
export function exportMarkdown(
  delta: DeltaLike,
  options: ClausulaModuleOptions,
): string {
  const lines = parseDeltaToLines(delta, options);
  const signatures = signatureLinesFrom(lines);
  const blocks: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Consume a run of table cells as one pandoc pipe table
    if (line.kind === 'table-cell') {
      let j = i;
      while (j < lines.length && lines[j].kind === 'table-cell') j++;
      const rows = groupTableRows(lines.slice(i, j));
      const rowToMd = (row: ExportLine[]) =>
        `| ${row
          .map((c) => lineTextToMarkdown(c).replace(/\|/g, '\\|'))
          .join(' | ')} |`;
      const width = Math.max(...rows.map((r) => r.length));
      const separator = `|${' --- |'.repeat(width)}`;
      blocks.push(
        [rowToMd(rows[0]), separator, ...rows.slice(1).map(rowToMd)].join('\n'),
      );
      i = j - 1;
      continue;
    }

    const md = lineTextToMarkdown(line);
    switch (line.kind) {
      case 'clausula': {
        if (line.clausulaType === 'clausula') {
          blocks.push(`## ${line.label}${md}`);
        } else if (line.clausulaType === 'alinea') {
          // Escape ")" so pandoc's fancy_lists does not turn "a)" into a list
          blocks.push(`${line.label.replace(')', '\\)')}${md}`);
        } else if (line.clausulaType === 'inciso') {
          blocks.push(`${line.label}${md}`);
        } else {
          blocks.push(`**${line.label.trim()}** ${md}`);
        }
        break;
      }
      case 'parte':
      case 'objeto':
        blocks.push(`**${line.label.trim()}** ${md}`);
        break;
      case 'assinatura':
        blocks.push(assinaturaToMarkdown(line.assinatura || {}, signatures));
        break;
      default:
        if (line.text.trim()) blocks.push(md);
    }
  }

  return blocks.join('\n\n') + '\n';
}

/* ── HTML ── */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function segmentToHtml(segment: ExportSegment): string {
  let html = escapeHtml(segment.text);
  if (segment.underline) html = `<u>${html}</u>`;
  if (segment.italic) html = `<em>${html}</em>`;
  if (segment.bold) html = `<strong>${html}</strong>`;
  return html;
}

/**
 * Nome do estilo de parágrafo do Word aplicado a cada tipo de linha.
 *
 * O writer docx do pandoc ignora CSS mas honra o atributo `custom-style`,
 * mapeando-o para um estilo nomeado — que precisa existir no reference.docx
 * (api/app/assets/pandoc/contrato-reference.docx). É assim que inciso e
 * alínea ganham recuo de verdade no DOCX. O PDF não usa isto: o motor é o
 * weasyprint, que renderiza o CSS diretamente.
 */
const CUSTOM_STYLE: Record<string, string> = {
  clausula: 'Clausula',
  subclausula: 'Subclausula',
  paragrafo: 'Paragrafo',
  inciso: 'Inciso',
  alinea: 'Alinea',
};

function styleNameFor(line: ExportLine): string | null {
  if (line.kind === 'clausula' && line.clausulaType) {
    return CUSTOM_STYLE[line.clausulaType] ?? null;
  }
  if (line.kind === 'parte') return 'Parte';
  if (line.kind === 'objeto') return 'Objeto';
  return null;
}

/**
 * Classe(s) `qc-*` do bloco, replicadas aqui porque o PDF (weasyprint) só
 * enxerga CSS aplicado ao `<div>` que envolve o parágrafo — não ao `<p>`
 * em si. O pandoc lê o HTML de entrada e o converte para sua AST interna
 * antes de gerar o PDF; nessa AST, o nó `Para` não carrega atributos
 * (`class` incluso), então qualquer `class` posto direto no `<p>` é
 * descartado silenciosamente no round-trip. `Div` carrega atributos
 * normalmente, por isso a mesma classe precisa ir também no wrapper.
 * Mantém a combinação `qc-clausula qc-<nível>` para preservar a cascata de
 * CONTRATO_CSS (o nível mais específico sobrescreve peso de fonte/recuo,
 * mas herda o espaçamento genérico de `.qc-clausula`).
 */
function qcClassFor(line: ExportLine): string | null {
  if (line.kind === 'clausula' && line.clausulaType) {
    return `qc-clausula qc-${line.clausulaType}`;
  }
  if (line.kind === 'parte') return 'qc-parte';
  if (line.kind === 'objeto') return 'qc-objeto';
  return null;
}

function lineToHtml(line: ExportLine, signatures: SignatureLine[]): string {
  const content = line.segments.map(segmentToHtml).join('');
  const label = line.label
    ? `<span class="qc-label">${escapeHtml(line.label)}</span>`
    : '';
  const styles = [
    line.lineHeight ? `line-height:${line.lineHeight}` : '',
    line.spacingAfter ? `margin-bottom:${line.spacingAfter}` : '',
  ]
    .filter(Boolean)
    .join(';');
  const flags = [
    line.locked ? ' data-locked="true"' : '',
    line.agreed ? ` data-agreed='${escapeHtml(JSON.stringify(line.agreed))}'` : '',
    styles ? ` style="${styles}"` : '',
  ].join('');

  switch (line.kind) {
    case 'clausula':
      return `<p class="qc-clausula qc-${line.clausulaType}"${flags}>${label}${content}</p>`;
    case 'parte':
      return `<p class="qc-parte" data-parte-type="${line.parteType}"${flags}>${label}${content}</p>`;
    case 'objeto':
      return `<p class="qc-objeto"${flags}>${label}${content}</p>`;
    case 'assinatura':
      return `<div class="qc-assinatura ql-assinatura-block">${renderAssinatura(
        signatures,
        line.assinatura || {},
      )}</div>`;
    default:
      return line.text.trim() ? `<p class="qc-text"${flags}>${content}</p>` : '';
  }
}

/**
 * Exports a delta as clean, self-describing HTML with all numbering labels
 * materialized — suitable for print, PDF generation, or read-only display
 * outside the editor. (Unlike `quill.getSemanticHTML()`, which omits the
 * labels, and `quill.root.innerHTML`, which duplicates them on reload.)
 */
export function exportHTML(
  delta: DeltaLike,
  options: ClausulaModuleOptions,
): string {
  const lines = parseDeltaToLines(delta, options);
  const signatures = signatureLinesFrom(lines);
  const parts: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Consume a run of table cells as one <table>
    if (line.kind === 'table-cell') {
      let j = i;
      while (j < lines.length && lines[j].kind === 'table-cell') j++;
      const rows = groupTableRows(lines.slice(i, j));
      const rowsHtml = rows
        .map(
          (row) =>
            `<tr>${row
              .map((c) => `<td>${c.segments.map(segmentToHtml).join('')}</td>`)
              .join('')}</tr>`,
        )
        .join('\n');
      parts.push(`<table class="qc-table"><tbody>\n${rowsHtml}\n</tbody></table>`);
      i = j - 1;
      continue;
    }

    const html = lineToHtml(line, signatures);
    if (!html) continue;
    const style = styleNameFor(line);
    if (!style) {
      parts.push(html);
      continue;
    }
    const qcClass = qcClassFor(line);
    const classAttr = qcClass ? ` class="${qcClass}"` : '';
    parts.push(`<div custom-style="${style}"${classAttr}>${html}</div>`);
  }

  return `<div class="qc-document">\n${parts.join('\n')}\n</div>`;
}
