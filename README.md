# arabic-ocr-eval

**Evaluate Arabic OCR honestly: CER, WER, exact-line recall/precision, and a
per-line diff — with explicit handling of tashkeel (diacritics) and
Arabic-Indic digits. Zero dependencies, MIT licensed.**

> **قيّم جودة التعرّف الضوئي على الحروف العربية بصدق:** نسبة خطأ الحروف
> (CER)، ونسبة خطأ الكلمات (WER)، واستدعاء الأسطر ودقّتها، مع تقرير فروق
> لكل سطر — وتعامل صريح مع التشكيل والأرقام العربية المشرقية (١٢٣).
> مكتبة جافاسكريبت بلا أي اعتماديات، برخصة MIT.

Generic CER/WER tools quietly make decisions that change your score on
Arabic text: Is a missing shadda an error? Is `١٢٣` vs `123` an error?
Is `ة` vs `ه`? This library makes each of those an explicit, documented
option, records the options inside every report, and shows you exactly
which lines differ.

## Features

- **CER** (character error rate) with substitution / deletion / insertion counts
- **WER** (word error rate) with the same breakdown
- **Diacritic-insensitive mode** — strip tashkeel (`ً ُ ِ ّ ْ ٰ`) before scoring
- **Arabic-Indic digit handling** — fold `١٢٣` (U+0660–U+0669) and `۱۲۳`
  (U+06F0–U+06F9) to `123`, fold the other way, or score digit script strictly
- **Line recall / precision / F1** — exact-line matching with edit-distance
  line alignment, so one inserted line doesn't shift every later line
- **Per-line diff report** as JSON (machine-readable, for CI dashboards)
  or plain text (for humans), including per-line CER/WER and character diffs
- Optional letter-variant folding (`أ إ آ ة ى ؤ ئ`), tatweel handling,
  whitespace handling, and Unicode normalization form
- Library **and** CLI, Node.js ≥ 18, **zero dependencies**

## Install

```sh
# From a clone of this repository:
npm install        # no dependencies to fetch; just sets up the package
npm test           # runs the node:test suite
npm run example    # evaluates the synthetic files in examples/
```

To use it from another project before it is published to npm, depend on
the local path (`"arabic-ocr-eval": "file:../arabic-ocr-eval"`) or vendor
`src/index.js` — it is a single self-contained ES module.

## Library usage

```js
import { evaluate, formatTextReport } from 'arabic-ocr-eval';

const reference = 'السَّلَامُ عَلَيْكُمْ\nالعدد ١٢٣';
const hypothesis = 'السلام عليكم\nالعدد 123'; // OCR output

const report = evaluate(reference, hypothesis, {
  diacriticInsensitive: true, // tashkeel differences are not errors
  // digitMode defaults to 'fold': ١٢٣ and 123 score as equal
});

console.log(report.cer); // 0
console.log(report.wer); // 0
console.log(report.lineRecall, report.linePrecision); // 1 1
console.log(formatTextReport(report));
```

Individual metrics are exported too:

```js
import {
  characterErrorRate,
  wordErrorRate,
  lineMetrics,
  perLineDiff,
  charDiff,
  normalizeArabic,
  convertDigits,
  levenshtein,
} from 'arabic-ocr-eval';

characterErrorRate('كتاب', 'كتب'); // { cer: 0.25, deletions: 1, ... }
wordErrorRate('هذا كتاب جديد', 'هذا دفتر جديد'); // { wer: 0.333..., ... }
convertDigits('٠١٢٣٤٥٦٧٨٩'); // '0123456789'
normalizeArabic('كِتَابٌ', { diacriticInsensitive: true }); // 'كتاب'
```

### Report shape

`evaluate()` returns a JSON-serializable object:

```jsonc
{
  "schemaVersion": 1,
  "tool": "arabic-ocr-eval",
  "version": "0.1.0",
  "options": { "diacriticInsensitive": true, "digitMode": "fold", "...": "..." },
  "cer": 0.0123,
  "wer": 0.0456,
  "lineRecall": 0.9,
  "linePrecision": 0.9,
  "lineF1": 0.9,
  "characters": { "cer": 0.0123, "substitutions": 3, "deletions": 1,
                  "insertions": 0, "referenceLength": 325, "...": "..." },
  "words":      { "wer": 0.0456, "...": "..." },
  "lines":      { "recall": 0.9, "precision": 0.9, "f1": 0.9,
                  "matchedLines": 9, "substitutedLines": 1,
                  "missingLines": 0, "extraLines": 0, "...": "..." },
  "perLine": [
    { "type": "match",        "referenceIndex": 1, "hypothesisIndex": 1,
      "reference": "…", "hypothesis": "…", "cer": 0, "wer": 0, "diff": [] },
    { "type": "substitution", "referenceIndex": 2, "hypothesisIndex": 2,
      "reference": "…", "hypothesis": "…", "cer": 0.2, "wer": 0.5,
      "diff": [{ "type": "equal", "reference": "…", "hypothesis": "…" }] },
    { "type": "deletion",     "referenceIndex": 3, "hypothesisIndex": null, "...": "..." },
    { "type": "insertion",    "referenceIndex": null, "hypothesisIndex": 4, "...": "..." }
  ]
}
```

## CLI usage

```sh
arabic-ocr-eval --ref reference.txt --hyp ocr-output.txt
arabic-ocr-eval reference.txt ocr-output.txt --diacritic-insensitive
arabic-ocr-eval --ref reference.txt --hyp ocr-output.txt --format json --output report.json

# Fail a CI job when quality regresses (exit code 2):
arabic-ocr-eval --ref reference.txt --hyp ocr-output.txt --fail-above-cer 0.05
```

Example text report (synthetic files in `examples/`):

```text
Arabic OCR Evaluation
=====================
CER: 0.3111 (31.11%)  [S=4 D=0 I=10 / 45 chars]
WER: 0.3333 (33.33%)  [S=1 D=0 I=2 / 9 words]
Line recall:    0.7500 (75.00%)
Line precision: 0.6000 (60.00%)
Line F1:        0.6667 (66.67%)
Lines: 3 matched, 1 substituted, 0 missing, 1 extra (reference 4, hypothesis 5)

Per-line diff
-------------
  = L1: السلام عليكم
  ~ L2 -> H2 (CER 0.3077, WER 0.3333)
      ref: هذا كتاب جديد
      hyp: هذا دفتر جديد
  = L3: العدد 123
  + H4 extra: سطر إضافي
  = L4: سطر أخير
```

Run `arabic-ocr-eval --help` for all flags. Exit codes: `0` ok,
`1` usage/IO error, `2` a `--fail-above-*` threshold was exceeded.

## Options

Normalization choices change scores, so they are explicit — and the
resolved options are embedded in every report. Always publish them
alongside any number you quote.

| Option | Default | Effect |
| --- | --- | --- |
| `diacriticInsensitive` | `false` | Strip tashkeel (U+064B–U+065F, U+0670, U+06D6–U+06ED) before scoring |
| `digitMode` | `'fold'` | `'fold'`/`'western'`: `١٢٣`, `۱۲۳` → `123`. `'arabic-indic'`: `123` → `١٢٣`. `'keep'`: digit script differences are errors |
| `normalizeLetterVariants` | `false` | Fold `أ إ آ ٱ`→`ا`, `ة`→`ه`, `ى`→`ي`, `ؤ`→`و`, `ئ`→`ي` |
| `stripTatweel` | `true` | Remove `ـ` (U+0640) |
| `collapseWhitespace` | `true` | Collapse runs of spaces/tabs; line breaks are preserved |
| `stripWhitespace` | `false` | Remove all whitespace before scoring |
| `trim` | `true` | Trim leading/trailing whitespace |
| `unicodeNormalization` | `'NFC'` | `'NFC'`, `'NFD'`, `'NFKC'`, `'NFKD'`, or `'none'` |

## How the metrics are defined

- **CER** = (substitutions + deletions + insertions) / reference characters,
  counted by Unicode code point after normalization. A diacritic is one
  character in strict mode. CER can exceed 1 when the hypothesis inserts
  many characters. Empty reference: `0` if the hypothesis is also empty,
  otherwise `1`.
- **WER** = the same formula over whitespace-separated word tokens.
- **Line recall** = exactly matched lines / reference lines;
  **line precision** = exactly matched lines / hypothesis lines.
  A substituted line counts against both. Empty lines are ignored.
  Lines are aligned by edit distance where pairing two lines costs
  their normalized character distance, so similar lines pair up as
  substitutions and insertions/deletions are reported as extra/missing
  lines instead of cascading mismatches.
- Whole-document CER/WER treat a line break as a single space.

## Limitations

- Character counting is by code point, not grapheme cluster — deliberate,
  because strict-mode diacritic errors should be visible, but it means a
  base letter + shadda + vowel can cost up to 3 edits.
- Line matching is exact after normalization; there is no fuzzy/partial
  line credit. Per-line CER in the diff shows how close a substituted
  line was.
- Word tokenization is whitespace-only; punctuation stays attached to
  words. Normalize punctuation upstream if your ground truth requires it.
- This measures text similarity, not reading order or layout. A perfectly
  recognized page in the wrong line order will score poorly — as it should
  for most uses, but check the per-line diff before blaming the OCR engine.

## Development

```sh
npm test          # node:test suite (synthetic Arabic examples only)
npm run example   # run examples/example.mjs
```

No build step, no dependencies. See [CONTRIBUTING.md](CONTRIBUTING.md).

Suggested GitHub topics: `arabic`, `ocr`, `cer`, `wer`, `arabic-nlp`,
`evaluation`, `rtl`, `diacritics`, `tashkeel`, `javascript`.

## License

[MIT](LICENSE) © Islam Shaaban
