import Quill from 'quill';

// Import parchment through Quill so we share the exact copy Quill's
// registry uses.
const { StyleAttributor, Scope } = Quill.import('parchment') as any;

/**
 * Word-style spacing controls, stored in the delta as line attributes:
 *
 * - `lineheight`: line spacing within the paragraph (Word's "entre linhas")
 * - `spacing`:    space after the paragraph (Word's "depois do parágrafo")
 *
 * Both are plain CSS style attributors, so they survive copy/paste and
 * export naturally as inline styles.
 */

export const LINE_HEIGHTS = ['1', '1.15', '1.5', '2', '2.5', '3'] as const;
export const PARAGRAPH_SPACINGS = ['0em', '0.5em', '1em', '1.5em', '2em'] as const;

export const LineHeightAttribute = new StyleAttributor('lineheight', 'line-height', {
  scope: Scope.BLOCK,
  whitelist: [...LINE_HEIGHTS],
});

export const ParagraphSpacingAttribute = new StyleAttributor('spacing', 'margin-bottom', {
  scope: Scope.BLOCK,
  whitelist: [...PARAGRAPH_SPACINGS],
});
