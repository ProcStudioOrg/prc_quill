import type { DeltaLike } from '../export/exporter.js';
import type { ClausulaType, ParteType } from '../types.js';

/**
 * Markdown → Quill Delta importer.
 *
 * Converts AI-generated Brazilian legal documents (Markdown) into a Delta
 * whose lines carry quill-clausula attributes (`clausula`, `parte`,
 * `objeto`), with numbering labels STRIPPED — the module re-materializes
 * them dynamically, so imported numbers never go stale when clauses are
 * added, removed, or reordered in the editor.
 *
 * Recognized patterns (tolerant to the typical LLM output variance):
 *
 *   ## CLÁUSULA PRIMEIRA — DO OBJETO        → clausula (text: "DO OBJETO")
 *   CLÁUSULA 2ª - DO PREÇO                  → clausula
 *   **1.1** texto  /  1.1 texto  / 1.1. texto → subclausula
 *   §1º texto / § 2º. texto                 → paragrafo
 *   Parágrafo Único. texto / **Parágrafo Primeiro.** texto → paragrafo
 *   I — texto / IV - texto                  → inciso
 *   a) texto / b) texto                     → alinea
 *   CONTRATANTE: texto / **CONTRATADA:** texto → parte
 *   OBJETO: texto / DO OBJETO: texto / OBJETO DO CONTRATO: texto → objeto
 *
 * Inline `**bold**`, `*italic*` and `_italic_` are converted to Quill
 * attributes. YAML frontmatter is dropped.
 */

interface InsertOp {
  insert: string;
  attributes?: Record<string, unknown>;
}

interface LineMatch {
  attributes: Record<string, unknown>;
  /** Line content with the numbering label stripped */
  rest: string;
}

const CLAUSULA_HEADING =
  /^(?:#{1,6}\s*)?(?:\*\*)?CL[AÁ]USULA\s+[^\s—–:-]+\s*[ª°º]?\s*(?:[—–:-]+\s*)?(?:\*\*)?\s*(.*)$/i;

const SUBCLAUSULA = /^(?:\*\*)?(\d+)\.(\d+)(?:\*\*)?[.)]?\s+(.*)$/;

const PARAGRAFO_SYMBOL = /^(?:\*\*)?§\s*\d*º?\.?(?:\*\*)?\s+(.*)$/;
const PARAGRAFO_WORD =
  /^(?:\*\*)?PAR[AÁ]GRAFO\s+(?:[ÚU]NICO|PRIMEIRO|SEGUNDO|TERCEIRO|QUARTO|QUINTO|SEXTO|S[ÉE]TIMO|OITAVO|NONO|D[ÉE]CIMO(?:\s+\w+)?|\d+º?)\s*[.:—–-]?(?:\*\*)?\s*(.*)$/i;

const INCISO = /^([IVXLCDM]+|[ivxlcdm]+)\s*[—–-]\s+(.*)$/;

const ALINEA = /^([a-z])\\?\)\s+(.*)$/;

const PARTE =
  /^(?:\*\*)?(CONTRATANTE|CONTRATADO|CONTRATADA)S?\s*:?(?:\*\*)?:?\s*(.*)$/i;

// Requires a literal ":" (as the prompt always produces "OBJETO:") so a
// stray sentence that merely starts with the word "objeto" — e.g. prose
// inside a clause — never gets swallowed into the objeto block. Tolerates
// the "DO OBJETO:" / "OBJETO DO CONTRATO:" variants some models emit, and
// bold wrapping in either position ("**OBJETO:**" / "**OBJETO**:"). Clause
// headings like "## CLÁUSULA PRIMEIRA — DO OBJETO" never reach this regex:
// CLAUSULA_HEADING is checked first in matchLine() and wins.
const OBJETO =
  /^(?:\*\*)?(?:DO\s+)?OBJETO(?:\s+DO\s+CONTRATO)?\s*\**:\**\s*(.*)$/i;

const GENERIC_HEADING = /^#{1,6}\s+(.*)$/;

function matchLine(line: string): LineMatch | null {
  let m = line.match(CLAUSULA_HEADING);
  if (m) return { attributes: { clausula: 'clausula' satisfies ClausulaType }, rest: m[1] };

  m = line.match(SUBCLAUSULA);
  if (m) return { attributes: { clausula: 'subclausula' satisfies ClausulaType }, rest: m[3] };

  m = line.match(PARAGRAFO_SYMBOL) || line.match(PARAGRAFO_WORD);
  if (m) return { attributes: { clausula: 'paragrafo' satisfies ClausulaType }, rest: m[1] };

  m = line.match(INCISO);
  if (m) return { attributes: { clausula: 'inciso' satisfies ClausulaType }, rest: m[2] };

  m = line.match(ALINEA);
  if (m) return { attributes: { clausula: 'alinea' satisfies ClausulaType }, rest: m[2] };

  m = line.match(PARTE);
  if (m) {
    const role: ParteType =
      m[1].toUpperCase() === 'CONTRATANTE' ? 'contratante' : 'contratado';
    return { attributes: { parte: role }, rest: m[2] };
  }

  m = line.match(OBJETO);
  if (m) return { attributes: { objeto: 'true' }, rest: m[1] };

  return null;
}

/** Minimal inline Markdown parser: **bold**, *italic*, _italic_. */
export function parseInline(text: string): InsertOp[] {
  const ops: InsertOp[] = [];
  const pattern = /(\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|_([^_\s][^_]*)_)/g;
  let last = 0;
  let m: RegExpExecArray | null;

  while ((m = pattern.exec(text)) !== null) {
    if (m.index > last) ops.push({ insert: text.slice(last, m.index) });
    if (m[2] !== undefined) {
      ops.push({ insert: m[2], attributes: { bold: true } });
    } else {
      ops.push({ insert: m[3] ?? m[4], attributes: { italic: true } });
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) ops.push({ insert: text.slice(last) });
  return ops.filter((op) => op.insert.length > 0);
}

function stripFrontmatter(markdown: string): string {
  const m = markdown.match(/^---\n[\s\S]*?\n---\n?/);
  return m ? markdown.slice(m[0].length) : markdown;
}

/**
 * Converts legal-document Markdown into a Quill Delta with quill-clausula
 * line attributes. Feed the result to `quill.setContents(...)`.
 */
export function importMarkdown(markdown: string): DeltaLike {
  const ops: InsertOp[] = [];
  const lines = stripFrontmatter(markdown).split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue; // blank lines separate MD blocks; Quill lines don't need them
    if (/^[-*_]{3,}$/.test(line)) continue; // thematic breaks / signature rules

    const matched = matchLine(line);
    if (matched) {
      const text = matched.rest.trim();
      ops.push(...parseInline(text));
      ops.push({ insert: '\n', attributes: matched.attributes });
      continue;
    }

    // Generic headings (title, DOS FATOS sections, etc.): keep text, bold it
    const heading = line.match(GENERIC_HEADING);
    if (heading) {
      const inner = parseInline(heading[1].trim());
      for (const op of inner) {
        op.attributes = { ...op.attributes, bold: true };
      }
      ops.push(...inner);
      ops.push({ insert: '\n' });
      continue;
    }

    ops.push(...parseInline(line));
    ops.push({ insert: '\n' });
  }

  if (ops.length === 0) ops.push({ insert: '\n' });
  return { ops };
}
