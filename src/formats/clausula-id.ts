import Quill from 'quill';

// Import parchment through Quill so we share the exact copy Quill's
// registry uses (a second parchment instance would break instanceof
// checks and silently disable the attributor).
const { Attributor, Scope } = Quill.import('parchment') as any;

/**
 * Identidade estável de cláusula, persistida no Delta e no DOM.
 *
 * Diferente de `locked` (ClassAttributor), aqui o valor é livre — um uuid —
 * então precisa ser um Attributor de atributo, não de classe.
 */
const ClausulaId = new Attributor('clausulaId', 'data-clausula-id', {
  scope: Scope.BLOCK,
});

export default ClausulaId;
