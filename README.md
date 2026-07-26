# quill-clausula

Brazilian legal document formatting module for [Quill 2](https://quilljs.com) — auto-numbered **Cláusulas**, **Parágrafos**, **Incisos**, and **Alíneas**, plus contract **Partes** (CONTRATANTE/CONTRATADO), **OBJETO**, signature blocks, and per-clause Lock / Agree / Disagree workflow.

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

## Persistence

Save and restore documents with **deltas only** (`quill.getContents()` / `quill.setContents()`).

> **Warning:** numbering labels ("CLÁUSULA PRIMEIRA — ", "1.1", "§1º") are presentation-only UI nodes. `quill.getSemanticHTML()` omits them, and saving `root.innerHTML` duplicates them on reload. If you need print/PDF HTML with numbering, render it from the delta.

## Options

| Option | Default | Description |
|---|---|---|
| `currentUser` | — | User id recording agree/disagree votes |
| `users` | — | All users that must agree before Sign enables |
| `showActions` | `true` | Per-clause Lock/Agree/Disagree/Conversation buttons |
| `showFloatingBar` | `true` | Global action bar (Agree All, Lock All, Sign…) |
| `onJudge` / `onShare` / `onSign` / `onConversation` | — | Callbacks for the corresponding buttons |

## Development

```sh
npm run dev    # demo at localhost:5173
npm test       # vitest
npm run build  # dist/ (esm + cjs + css + types)
```

## License

MIT
