import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  charDiff,
  characterErrorRate,
  convertDigits,
  evaluate,
  formatJsonReport,
  formatTextReport,
  levenshtein,
  lineMetrics,
  normalizeArabic,
  perLineDiff,
  wordErrorRate,
} from '../src/index.js';

const execFileAsync = promisify(execFile);
const binPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'arabic-ocr-eval.js');
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} !== ${expected}`);

// All Arabic strings in this suite are synthetic examples.

test('identical text scores CER 0 and WER 0', () => {
  const text = 'السلام عليكم ورحمة الله';
  assert.equal(characterErrorRate(text, text).cer, 0);
  assert.equal(wordErrorRate(text, text).wer, 0);
});

test('CER counts a character substitution', () => {
  const result = characterErrorRate('باب', 'تاب');
  assert.equal(result.substitutions, 1);
  close(result.cer, 1 / 3);
});

test('CER counts a character deletion', () => {
  const result = characterErrorRate('كتاب', 'كتب');
  assert.equal(result.deletions, 1);
  close(result.cer, 0.25);
});

test('CER counts a character insertion and can exceed the naive rate', () => {
  const result = characterErrorRate('قلم', 'قلما');
  assert.equal(result.insertions, 1);
  close(result.cer, 1 / 3);
  assert.ok(characterErrorRate('قلم', 'قلممممم').cer > 1);
});

test('empty reference conventions', () => {
  assert.equal(characterErrorRate('', '').cer, 0);
  assert.equal(characterErrorRate('', 'سلام').cer, 1);
  assert.equal(wordErrorRate('', '').wer, 0);
  assert.equal(wordErrorRate('', 'سلام عليكم').wer, 1);
});

test('diacritics are scored in strict mode', () => {
  assert.ok(characterErrorRate('السَّلَامُ', 'السلام').cer > 0);
});

test('diacritic-insensitive mode ignores tashkeel', () => {
  const result = characterErrorRate('السَّلَامُ عَلَيْكُمْ', 'السلام عليكم', {
    diacriticInsensitive: true,
  });
  assert.equal(result.cer, 0);
  assert.equal(normalizeArabic('كِتَابٌ', { diacriticInsensitive: true }), 'كتاب');
});

test('Arabic-Indic digits fold to western digits by default', () => {
  assert.equal(characterErrorRate('العدد ١٢٣', 'العدد 123').cer, 0);
  assert.equal(convertDigits('٠١٢٣٤٥٦٧٨٩'), '0123456789');
});

test('Eastern Arabic-Indic digits also fold by default', () => {
  assert.equal(characterErrorRate('العدد ۱۲۳', 'العدد 123').cer, 0);
  assert.equal(convertDigits('۰۱۲۳۴۵۶۷۸۹'), '0123456789');
});

test('digitMode keep scores digit script differences as errors', () => {
  assert.equal(characterErrorRate('١٢٣', '123', { digitMode: 'keep' }).cer, 1);
});

test('digitMode arabic-indic folds western digits to ٠-٩', () => {
  assert.equal(normalizeArabic('123', { digitMode: 'arabic-indic' }), '١٢٣');
  assert.equal(
    characterErrorRate('العدد ١٢٣', 'العدد 123', { digitMode: 'arabic-indic' }).cer,
    0,
  );
});

test('WER counts a word substitution', () => {
  const result = wordErrorRate('هذا كتاب جديد', 'هذا دفتر جديد');
  assert.equal(result.substitutions, 1);
  close(result.wer, 1 / 3);
});

test('WER counts word deletion and insertion', () => {
  close(wordErrorRate('مرحبا بالعالم اليوم', 'مرحبا بالعالم').wer, 1 / 3);
  const inserted = wordErrorRate('مرحبا بالعالم', 'مرحبا بالعالم اليوم');
  assert.equal(inserted.insertions, 1);
  close(inserted.wer, 1 / 2);
});

test('line recall and precision for exact lines', () => {
  const reference = 'سطر أول\nسطر ثان\nسطر ثالث';
  const hypothesis = 'سطر أول\nسطر مختلف\nسطر ثالث';
  const result = lineMetrics(reference, hypothesis);
  assert.equal(result.matchedLines, 2);
  assert.equal(result.substitutedLines, 1);
  close(result.recall, 2 / 3);
  close(result.precision, 2 / 3);
  close(result.f1, 2 / 3);
});

test('an inserted line does not shift later lines into mismatches', () => {
  const reference = 'العنوان\nالمحتوى';
  const hypothesis = 'العنوان\nسطر إضافي\nالمحتوى';
  const result = lineMetrics(reference, hypothesis);
  assert.equal(result.matchedLines, 2);
  assert.equal(result.extraLines, 1);
  assert.equal(result.recall, 1);
  close(result.precision, 2 / 3);
});

test('per-line diff reports match, substitution, and insertion', () => {
  const diff = perLineDiff(
    'سطر أول\nسطر ثان\nسطر ثالث',
    'سطر أول\nسطر مختلف\nسطر ثالث\nسطر إضافي',
  );
  assert.deepEqual(
    diff.map((entry) => entry.type),
    ['match', 'substitution', 'match', 'insertion'],
  );
  assert.equal(diff[1].referenceIndex, 2);
  assert.equal(diff[1].hypothesisIndex, 2);
  assert.ok(diff[1].cer > 0);
  assert.equal(diff[3].referenceIndex, null);
  assert.equal(diff[3].cer, null);
});

test('per-line diff reports a missing line as deletion', () => {
  const diff = perLineDiff('سطر أول\nسطر ثان', 'سطر أول');
  assert.deepEqual(
    diff.map((entry) => entry.type),
    ['match', 'deletion'],
  );
  assert.equal(diff[1].hypothesis, null);
  assert.equal(diff[1].cer, 1);
});

test('evaluate returns a JSON-serializable report', () => {
  const report = evaluate('السلام عليكم\nالعدد ١٢٣', 'السلام عليكم\nالعدد 123');
  assert.equal(report.cer, 0);
  assert.equal(report.wer, 0);
  assert.equal(report.lineRecall, 1);
  assert.equal(report.linePrecision, 1);
  assert.equal(report.perLine.length, 2);
  const parsed = JSON.parse(formatJsonReport(report));
  assert.equal(parsed.tool, 'arabic-ocr-eval');
  assert.equal(parsed.options.digitMode, 'fold');
});

test('text report contains scores and diff markers', () => {
  const report = evaluate(
    'العنوان الرئيسي\nهذا كتاب جديد',
    'العنوان الرئيسي\nهذا دفتر جديد\nسطر إضافي',
  );
  const text = formatTextReport(report);
  assert.match(text, /CER: \d+\.\d{4}/);
  assert.match(text, /WER: \d+\.\d{4}/);
  assert.match(text, /Line recall:/);
  assert.match(text, /= L1:/);
  assert.match(text, /~ L2 -> H2/);
  assert.match(text, /\+ H3 extra:/);
});

test('letter-variant normalization is opt-in', () => {
  assert.ok(characterErrorRate('أهلا بالمدرسة', 'اهلا بالمدرسه').cer > 0);
  assert.equal(
    characterErrorRate('أهلا بالمدرسة', 'اهلا بالمدرسه', {
      normalizeLetterVariants: true,
    }).cer,
    0,
  );
});

test('tatweel is stripped by default and scored when kept', () => {
  assert.equal(characterErrorRate('ســلام', 'سلام').cer, 0);
  assert.ok(characterErrorRate('ســلام', 'سلام', { stripTatweel: false }).cer > 0);
});

test('charDiff merges equal runs and marks substitutions', () => {
  const diff = charDiff('كتاب', 'كتيب');
  assert.deepEqual(
    diff.map((op) => op.type),
    ['equal', 'substitute', 'equal'],
  );
  assert.equal(diff[0].reference, 'كت');
  assert.equal(diff[1].reference, 'ا');
  assert.equal(diff[1].hypothesis, 'ي');
});

test('levenshtein works on Arabic strings', () => {
  assert.equal(levenshtein('سلام', 'سلام'), 0);
  assert.equal(levenshtein('سلام', 'سلم'), 1);
});

test('invalid options throw a TypeError', () => {
  assert.throws(() => normalizeArabic('سلام', { digitMode: 'roman' }), TypeError);
  assert.throws(() => convertDigits('123', 'roman'), TypeError);
  assert.throws(() => characterErrorRate(null, 'سلام'), TypeError);
});

test('CLI prints a JSON report and honours diacritic-insensitive mode', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'arabic-ocr-eval-'));
  try {
    const ref = join(dir, 'reference.txt');
    const hyp = join(dir, 'hypothesis.txt');
    await writeFile(ref, 'السَّلَامُ عَلَيْكُمْ\nالعدد ١٢٣\n', 'utf8');
    await writeFile(hyp, 'السلام عليكم\nالعدد 123\n', 'utf8');
    const { stdout } = await execFileAsync(process.execPath, [
      binPath,
      '--ref',
      ref,
      '--hyp',
      hyp,
      '--format',
      'json',
      '--diacritic-insensitive',
    ]);
    const report = JSON.parse(stdout);
    assert.equal(report.cer, 0);
    assert.equal(report.lineRecall, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('CLI exits 2 when a CER threshold is exceeded', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'arabic-ocr-eval-'));
  try {
    const ref = join(dir, 'reference.txt');
    const hyp = join(dir, 'hypothesis.txt');
    await writeFile(ref, 'كتاب جديد\n', 'utf8');
    await writeFile(hyp, 'دفتر قديم\n', 'utf8');
    await assert.rejects(
      execFileAsync(process.execPath, [binPath, ref, hyp, '--fail-above-cer', '0.1']),
      (error) => error.code === 2,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
