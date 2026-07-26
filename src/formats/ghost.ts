import Quill from 'quill';

// Import parchment through Quill so we share the exact copy Quill's
// registry uses.
const { ClassAttributor, Scope } = Quill.import('parchment') as any;

/**
 * Transient inline format used by Ghost Cut: text marked `ghost` is the
 * faded, inert content awaiting a paste-to-move. It is applied and removed
 * with SILENT source (no history entries) and never survives an export.
 */
const GhostAttribute = new ClassAttributor('ghost', 'ql-ghost', {
  scope: Scope.INLINE,
  whitelist: ['true'],
});

export default GhostAttribute;
