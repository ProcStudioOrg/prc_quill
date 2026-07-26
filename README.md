# quill-clausula

Brazilian legal document formatting module for [Quill 2](https://quilljs.com) — auto-numbered **Cláusulas**, **Parágrafos**, **Incisos**, and **Alíneas**, plus contract **Partes** (CONTRATANTE/CONTRATADO), **OBJETO**, signature blocks, and per-clause Lock / Agree / Disagree workflow.

Also ships:

- **Markdown import** (`importMarkdown`) — AI-generated legal Markdown → Delta with live clause numbering
- **Markdown/HTML export** (`exportMarkdown` / `exportHTML`) — numbering labels materialized; MD is pandoc-friendly for DOCX pipelines
- **Ghost Cut** — non-destructive Ctrl+X ([Textualize's idea](https://ishmael.textualize.io/blog/ghost-cut/)): the selection fades instead of being deleted; Ctrl+V moves it atomically (single undo); Esc cancels
- **Clause organizer** — floating drag handle to reorder whole clause blocks (parent + children)
- **Word-style spacing** — `lineheight` and `spacing` (space-after) block formats
- Table export support (Quill 2's table module → pipe tables in MD, `<table>` in HTML)

## Installation

```sh
npm install quill-clausula quill
```

## Quick Start

```js
import Quill from 'quill';
import { register } from 'quill-clausula';
import 'quill-clausula/dist/quill-clausula.css';
import 'quill/dist/quill.snow.css';

register();

const quill = new Quill('#editor', {
  theme: 'snow',
  modules: {
    toolbar: {
      container: [
        [
          { clausula: ['clausula', 'subclausula', 'paragrafo', 'inciso', 'alinea', false] },
          { parte: ['contratante', 'contratado', false] },
        ],
        ['objeto', 'assinatura'],
        ['bold', 'italic', 'underline'],
      ],
    },
    clausula: {
      clausulaFormat: 'extenso',      // CLÁUSULA PRIMEIRA —
      paragrafoFormat: 'extenso',     // Parágrafo Primeiro. / Parágrafo Único.
      incisoFormat: 'roman',          // I —, II —
      alineaFormat: 'letter-parenthesis', // a), b)
      currentUser: 'user1',
      users: ['user1', 'user2'],
    },
  },
});
```

## Autofill

Type a trigger word at the start of a line followed by Space:

| Trigger | Result |
|---|---|
| `cl`, `clausula` | Cláusula |
| `sub`, `subclausula` | Sub-cláusula |
| `par`, `paragrafo`, `§` | Parágrafo |
| `inc`, `inciso` | Inciso |
| `al`, `alinea` | Alínea |
| `contratante`, `contratado` | Parte (with template) |
| `objeto` | Objeto |

Tab / Shift+Tab promote and demote clause levels.

## Numbering formats

- `clausulaFormat`: `extenso`, `numeric`, `numeric-padded`, `ordinal`, `abbreviation`, `regular`, `regular-padded`
- `subclausulaFormat`: `dotted` (1.1), `dotted-padded`, `numeric`, `extenso`
- `paragrafoFormat`: `extenso`, `uppercase`, `numeric`, `symbol` (§1º) — a single parágrafo renders as *Parágrafo Único*
- `incisoFormat`: `roman`, `roman-lower`
- `alineaFormat`: `letter-parenthesis`, `letter`

Change `module.options` at runtime and call `module.renumber()` to reformat.

## Import / Export

```js
import { importMarkdown, exportMarkdown, exportHTML } from 'quill-clausula';

// AI-generated legal Markdown -> Delta with clausula attributes
quill.setContents(importMarkdown(aiMarkdown));

// Delta -> pandoc-friendly Markdown / clean HTML (numbering materialized)
const module = quill.getModule('clausula');
const md = module.exportMarkdown();   // pipe into `pandoc -o contrato.docx`
const html = module.exportHTML();     // print / PDF / read-only display
```

`importMarkdown` recognizes the patterns LLMs produce for Brazilian legal
documents (`## CLÁUSULA PRIMEIRA — ...`, `1.1`, `§1º`, `Parágrafo Único.`,
`I —`, `a)`, `CONTRATANTE:`, `OBJETO:`) and STRIPS the numbering labels — the
module re-materializes them, so numbering never goes stale in the editor.

## Clause identity & AI review

Every cláusula/subcláusula/parágrafo/inciso/alínea gets a stable
`clausulaId` (survives renumbering, promote/demote, drag-reorder, and
copy/paste) exposed as `data-clausula-id` on the DOM node and as
`ConversationContext.clausulaId`. This is the anchor a host uses to tie an
AI-generated opinion or comment back to the exact clause it discusses, even
after the document has been edited and renumbered.

```js
const module = quill.getModule('clausula');

// Materialized labels paired with clausulaId — resolve an AI opinion's
// "CLÁUSULA QUINTA" reference back to a stable id.
const labels = module.getClausulaLabels();
// => [{ id, label: 'CLÁUSULA QUINTA — ', type: 'clausula', text: '...' }, ...]

// Scroll to and briefly highlight a clause by id; returns false (no throw)
// if the clause was deleted since the id was captured.
const found = module.scrollToClausula(someClausulaId);
```

The `review` per-clause button (part of the `actions` option) invokes
`onClauseReview(context)` with the same `ConversationContext` shape as
`onConversation` — `{ type, text, domNode, currentUser, clausulaId }` — so a
host can route it to an AI-review flow keyed by `clausulaId`.

## Persistence

Save and restore documents with **deltas only** (`quill.getContents()` / `quill.setContents()`).

> **Warning:** numbering labels ("CLÁUSULA PRIMEIRA — ", "1.1", "§1º") are presentation-only UI nodes. `quill.getSemanticHTML()` omits them, and saving `root.innerHTML` duplicates them on reload. For print/PDF HTML with numbering use `exportHTML()`; for DOCX use `exportMarkdown()` + pandoc.

## Editing UX

- **Ghost Cut**: Ctrl+X fades the selection (nothing is deleted, clipboard untouched, no undo entry); Ctrl+V moves it to the cursor as ONE undoable operation; Esc cancels. Full-line cuts carry the line format, so cutting a cláusula never leaves an orphaned number. Traditional cut = Ctrl+C + Backspace.
- **Clause organizer**: hover a cláusula and a ⋮⋮ handle appears on the left; drag it to move the whole block (cláusula + children) — numbering follows.
- **Tab / Shift+Tab** promote and demote clause levels; `destroy()` detaches everything for SPA unmounting.

## Options

| Option | Default | Description |
|---|---|---|
| `currentUser` | — | User id recording agree/disagree votes |
| `users` | — | All users that must agree before Sign enables |
| `actions` | all | Per-clause buttons to render, e.g. `['lock', 'conversation', 'review']`. Absent = all five (`lock`, `agree`, `disagree`, `conversation`, `review`); `[]` = none. Always rendered in canonical order regardless of array order. |
| `floatingBar` | all | Global action bar buttons to render, e.g. `['agree-all', 'lock-all', 'sign']`. Absent = all six (`agree-all`, `disagree-all`, `lock-all`, `judge`, `share`, `sign`); `[]` = none (bar is not created). |
| `showDragHandle` | `true` | Floating drag handle to reorder clause blocks |
| `onJudge` / `onShare` / `onSign` | — | Callbacks for the corresponding floating-bar buttons |
| `onConversation` | — | Callback for the per-clause comment button |
| `onClauseReview` | — | Callback for the per-clause AI-review button (`review` action). Receives the same `ConversationContext` as `onConversation`, including `clausulaId`. |

There is no `onUndo` / "remake contract" button anymore — hosts that need to
reset a contract should do it themselves (e.g. `quill.setContents(...)`).

## Development

```sh
npm run dev    # demo at localhost:5173
npm test       # vitest
npm run build  # dist/ (esm + cjs + css + types)
```

## License

MIT
