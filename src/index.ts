import Quill from 'quill';
import ClausulaModule from './module.js';
import ClausulaItem from './blots/clausula-item.js';
import ClausulaContainer from './blots/clausula-container.js';
import ParteItem from './blots/parte-item.js';
import ParteContainer from './blots/parte-container.js';
import ObjetoItem from './blots/objeto-item.js';
import ObjetoContainer from './blots/objeto-container.js';
import AssinaturaEmbed from './blots/assinatura-embed.js';
import LockedAttribute from './formats/locked.js';
import AgreedAttribute from './formats/agreed.js';
import GhostAttribute from './formats/ghost.js';
import { LineHeightAttribute, ParagraphSpacingAttribute } from './formats/spacing.js';
// NOTE: the stylesheet is intentionally NOT imported here — a CSS import
// would leak into the emitted index.d.ts and break consumers that check
// library types. The build copies it to dist/quill-clausula.css; consumers
// import 'quill-clausula/dist/quill-clausula.css' explicitly.

export function register() {
  Quill.register('modules/clausula', ClausulaModule);
}

export { createActionButtons, syncButtonState } from './actions/action-buttons.js';
export { createFloatingBar, isContractFullyAgreed } from './actions/floating-bar.js';
export {
  ClausulaModule,
  ClausulaItem,
  ClausulaContainer,
  ParteItem,
  ParteContainer,
  ObjetoItem,
  ObjetoContainer,
  AssinaturaEmbed,
  LockedAttribute,
  AgreedAttribute,
  GhostAttribute,
  LineHeightAttribute,
  ParagraphSpacingAttribute,
};
export { LINE_HEIGHTS, PARAGRAPH_SPACINGS } from './formats/spacing.js';
export type {
  ClausulaType,
  ClausulaFormat,
  SubclausulaFormat,
  ParagrafoFormat,
  IncisoFormat,
  AlineaFormat,
  ClausulaModuleOptions,
  ClausulaActionName,
  FloatingBarButtonName,
  ClausulaIndex,
  ClausulaLabel,
  ConversationContext,
  ParteType,
  ParteIndex,
  AssinaturaConfig,
  SignatureLine,
} from './types.js';
export { ALL_ACTIONS, ALL_FLOATING_BUTTONS } from './types.js';
export { toExtenso, toExtensoUpper } from './numbering/extenso.js';
export { toRoman, toRomanLower } from './numbering/roman.js';
export { computeIndices, computeIndicesFromTypes } from './numbering/counter.js';
export { formatLabel } from './numbering/formatter.js';
export { computeParteIndices, computeParteIndicesFromTypes, formatParteLabel } from './partes/partes-counter.js';
export { extractSignatureLines } from './assinatura/assinatura-sync.js';
export { renderAssinatura } from './assinatura/assinatura-renderer.js';
export { matchTrigger, matchExtraTrigger, AUTOFILL_PREFIX } from './autofill.js';
export { exportMarkdown, exportHTML, exportLabels, parseDeltaToLines } from './export/exporter.js';
export type { ExportLine, ExportSegment, DeltaLike } from './export/exporter.js';
export { importMarkdown, parseInline } from './import/markdown-importer.js';
export { GhostCut, findGhostRange } from './actions/ghost-cut.js';
export { DragOrganizer } from './actions/drag-organizer.js';
export { buildMoveOps } from './actions/move-delta.js';
