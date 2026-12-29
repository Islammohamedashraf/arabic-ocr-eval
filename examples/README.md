# Examples

All text in this directory is synthetic, written for demonstration.

- `reference.txt` — synthetic ground-truth text (vocalized first line,
  Arabic-Indic digits).
- `hypothesis.txt` — synthetic OCR output with one substituted word,
  western digits, and one extra line.
- `example.mjs` — library usage: evaluates the two files with
  `diacriticInsensitive: true` and prints a text report plus a JSON summary.

Run from the repository root:

```sh
npm run example

# Same files through the CLI:
node bin/arabic-ocr-eval.js \
  --ref examples/reference.txt \
  --hyp examples/hypothesis.txt \
  --diacritic-insensitive

node bin/arabic-ocr-eval.js \
  --ref examples/reference.txt \
  --hyp examples/hypothesis.txt \
  --diacritic-insensitive \
  --format json
```
