#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import {
  VERSION,
  evaluate,
  formatJsonReport,
  formatTextReport,
} from '../src/index.js';

const USAGE = `arabic-ocr-eval ${VERSION} — evaluate Arabic OCR output

Usage:
  arabic-ocr-eval --ref <reference.txt> --hyp <hypothesis.txt> [options]
  arabic-ocr-eval <reference.txt> <hypothesis.txt> [options]

Options:
  --ref <file>                 Ground-truth text file (UTF-8)
  --hyp <file>                 OCR output text file (UTF-8)
  --format <text|json>         Report format (default: text)
  --output <file>              Write the report to a file instead of stdout
  --diacritic-insensitive      Ignore tashkeel (diacritics) when scoring
  --normalize-letter-variants  Fold أ إ آ ة ى ؤ ئ to their base letters
  --digits <mode>              fold | western | arabic-indic | keep
                               (default: fold — ١٢٣ and ۱۲۳ score as 123)
  --keep-tatweel               Score ـ (tatweel) instead of stripping it
  --strip-whitespace           Ignore all whitespace in CER
  --fail-above-cer <number>    Exit 2 if CER is above this threshold
  --fail-above-wer <number>    Exit 2 if WER is above this threshold
  --help                       Show this help
  --version                    Show version

Exit codes: 0 = ok, 1 = usage/IO error, 2 = threshold exceeded.
`;

function fail(message) {
  process.stderr.write(`arabic-ocr-eval: ${message}\n`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { positional: [], options: {}, format: 'text' };
  const valueFlags = new Set([
    '--ref',
    '--hyp',
    '--format',
    '--output',
    '--digits',
    '--fail-above-cer',
    '--fail-above-wer',
  ]);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--version' || arg === '-v') args.version = true;
    else if (arg === '--diacritic-insensitive') args.options.diacriticInsensitive = true;
    else if (arg === '--normalize-letter-variants') {
      args.options.normalizeLetterVariants = true;
    } else if (arg === '--keep-tatweel') args.options.stripTatweel = false;
    else if (arg === '--strip-whitespace') args.options.stripWhitespace = true;
    else if (valueFlags.has(arg)) {
      const value = argv[i + 1];
      if (value === undefined) fail(`${arg} requires a value`);
      i += 1;
      if (arg === '--ref') args.ref = value;
      else if (arg === '--hyp') args.hyp = value;
      else if (arg === '--format') args.format = value;
      else if (arg === '--output') args.output = value;
      else if (arg === '--digits') args.options.digitMode = value;
      else if (arg === '--fail-above-cer') args.failAboveCer = Number(value);
      else if (arg === '--fail-above-wer') args.failAboveWer = Number(value);
    } else if (arg.startsWith('-')) {
      fail(`unknown option: ${arg}\n\n${USAGE}`);
    } else {
      args.positional.push(arg);
    }
  }

  if (!args.ref && args.positional.length > 0) args.ref = args.positional.shift();
  if (!args.hyp && args.positional.length > 0) args.hyp = args.positional.shift();
  if (args.positional.length > 0) fail(`unexpected argument: ${args.positional[0]}`);
  return args;
}

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  process.stdout.write(USAGE);
  process.exit(0);
}
if (args.version) {
  process.stdout.write(`${VERSION}\n`);
  process.exit(0);
}
if (!args.ref || !args.hyp) fail(`--ref and --hyp are required\n\n${USAGE}`);
if (args.format !== 'text' && args.format !== 'json') {
  fail(`--format must be "text" or "json", got ${JSON.stringify(args.format)}`);
}
for (const [name, value] of [
  ['--fail-above-cer', args.failAboveCer],
  ['--fail-above-wer', args.failAboveWer],
]) {
  if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
    fail(`${name} must be a non-negative number`);
  }
}

let reference;
let hypothesis;
try {
  reference = readFileSync(args.ref, 'utf8');
} catch (error) {
  fail(`cannot read reference file ${args.ref}: ${error.message}`);
}
try {
  hypothesis = readFileSync(args.hyp, 'utf8');
} catch (error) {
  fail(`cannot read hypothesis file ${args.hyp}: ${error.message}`);
}

let report;
try {
  report = evaluate(reference, hypothesis, args.options);
} catch (error) {
  fail(error.message);
}

const rendered = args.format === 'json' ? formatJsonReport(report) : formatTextReport(report);
if (args.output) {
  try {
    writeFileSync(args.output, rendered, 'utf8');
  } catch (error) {
    fail(`cannot write output file ${args.output}: ${error.message}`);
  }
} else {
  process.stdout.write(rendered);
}

if (args.failAboveCer !== undefined && report.cer > args.failAboveCer) {
  process.stderr.write(
    `arabic-ocr-eval: CER ${report.cer.toFixed(4)} exceeds --fail-above-cer ${args.failAboveCer}\n`,
  );
  process.exit(2);
}
if (args.failAboveWer !== undefined && report.wer > args.failAboveWer) {
  process.stderr.write(
    `arabic-ocr-eval: WER ${report.wer.toFixed(4)} exceeds --fail-above-wer ${args.failAboveWer}\n`,
  );
  process.exit(2);
}
