// Synthetic example — run with: npm run example
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluate, formatTextReport } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const reference = readFileSync(join(here, 'reference.txt'), 'utf8');
const hypothesis = readFileSync(join(here, 'hypothesis.txt'), 'utf8');

// Diacritic-insensitive: the vocalized first line scores as a match.
// Digits fold by default, so ١٢٣ vs 123 is not an error either.
const report = evaluate(reference, hypothesis, { diacriticInsensitive: true });

console.log(formatTextReport(report));
console.log(
  JSON.stringify(
    {
      cer: report.cer,
      wer: report.wer,
      lineRecall: report.lineRecall,
      linePrecision: report.linePrecision,
    },
    null,
    2,
  ),
);
