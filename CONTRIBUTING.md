# Contributing

Thanks for helping improve arabic-ocr-eval.

## Ground rules

- **Zero dependencies.** The library and CLI must run on a stock
  Node.js ≥ 18 with no `npm install` of third-party packages. This is a
  feature, not an oversight — please don't add dependencies.
- **Synthetic examples only.** Tests, examples, and documentation must
  use invented Arabic text. Never commit real documents, scans, OCR
  output from private material, personal data, or copyrighted text
  (including religious texts) as fixtures.
- **Normalization changes are breaking changes.** Anything that changes
  a score for existing input (new default, different folding, different
  empty-input convention) needs a clear rationale in the pull request
  and a version bump discussion. New behaviour should normally be an
  opt-in option with the current behaviour as the default.
- **Document the option.** Every new option goes in the README options
  table, the JSDoc in `src/index.js`, and — if it affects scoring — a
  test that pins both the opt-in and default behaviour.

## Development

```sh
npm test          # node:test suite
npm run example   # synthetic end-to-end example
node bin/arabic-ocr-eval.js --help
```

There is no build step. `src/index.js` is the whole library;
`bin/arabic-ocr-eval.js` is a thin CLI over it.

## Tests

- Use `node:test` and `node:assert/strict`; add tests to
  `test/arabic-ocr-eval.test.js` (or a new `test/*.test.js` file).
- Every metric or option change needs a test with a hand-computed
  expected value — show the arithmetic in the test name or a comment
  when it isn't obvious (e.g. `1 deletion / 4 chars = 0.25`).
- A passing test that only prints output is not a test; assert on the
  actual numbers and diff entry types.

## Pull requests

- Keep each PR to one change; explain *why*, not just *what*.
- If you change a metric definition, update the README
  "How the metrics are defined" section in the same PR.
- CI (`.github/workflows/ci.yml`) runs the suite on Node 18, 20, and 22;
  it must be green before merge.

## Reporting issues

Include: the smallest synthetic reference/hypothesis pair that shows
the problem, the options you used, the score you got, and the score
you expected (with your arithmetic). Please do not attach private
documents or scans.
