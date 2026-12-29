/**
 * arabic-ocr-eval — zero-dependency evaluation of Arabic OCR output.
 *
 * Metrics: character error rate (CER), word error rate (WER),
 * exact-line recall / precision / F1, and a per-line diff report.
 *
 * Normalization is explicit and configurable because the choices
 * (diacritics, digit script, letter variants) change the score.
 * Always report the options alongside any published number.
 */

export const VERSION = '0.1.0';

// Arabic vowel marks / tashkeel: Fathatan..Sukun, superscript alef,
// and the Qur'anic annotation marks block.
const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL = /\u0640/g;

const LETTER_VARIANTS = new Map([
  ['\u0622', '\u0627'], // آ -> ا
  ['\u0623', '\u0627'], // أ -> ا
  ['\u0625', '\u0627'], // إ -> ا
  ['\u0671', '\u0627'], // ٱ -> ا
  ['\u0629', '\u0647'], // ة -> ه
  ['\u0649', '\u064A'], // ى -> ي
  ['\u0624', '\u0648'], // ؤ -> و
  ['\u0626', '\u064A'], // ئ -> ي
]);

const DIGIT_MODES = new Set(['fold', 'western', 'arabic-indic', 'keep']);
const UNICODE_FORMS = new Set(['NFC', 'NFD', 'NFKC', 'NFKD', 'none']);

/**
 * Convert digits between scripts.
 *
 * Arabic-Indic digits are U+0660..U+0669 (٠١٢٣٤٥٦٧٨٩) and
 * Eastern Arabic-Indic digits are U+06F0..U+06F9 (۰۱۲۳۴۵۶۷۸۹).
 *
 * @param {string} text
 * @param {'western'|'arabic-indic'} [target='western']
 *   'western' folds both Arabic digit blocks to 0-9.
 *   'arabic-indic' folds 0-9 and Eastern digits to ٠-٩.
 * @returns {string}
 */
export function convertDigits(text, target = 'western') {
  assertString(text, 'text');
  if (target === 'western') {
    return text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (ch) => {
      const code = ch.codePointAt(0);
      const value = code >= 0x06f0 ? code - 0x06f0 : code - 0x0660;
      return String(value);
    });
  }
  if (target === 'arabic-indic') {
    return text.replace(/[0-9\u06F0-\u06F9]/g, (ch) => {
      const code = ch.codePointAt(0);
      const value = code >= 0x06f0 ? code - 0x06f0 : code - 0x30;
      return String.fromCodePoint(0x0660 + value);
    });
  }
  throw new TypeError(
    `convertDigits target must be "western" or "arabic-indic", got ${JSON.stringify(target)}`,
  );
}

function assertString(value, name) {
  if (typeof value !== 'string') {
    throw new TypeError(`${name} must be a string, got ${typeof value}`);
  }
}

function resolveOptions(options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }
  const digitMode = options.digitMode ?? options.digits ?? 'fold';
  if (!DIGIT_MODES.has(digitMode)) {
    throw new TypeError(
      `digitMode must be one of ${[...DIGIT_MODES].join(', ')}, got ${JSON.stringify(digitMode)}`,
    );
  }
  const unicodeNormalization = options.unicodeNormalization ?? 'NFC';
  if (!UNICODE_FORMS.has(unicodeNormalization)) {
    throw new TypeError(
      `unicodeNormalization must be one of ${[...UNICODE_FORMS].join(', ')}, got ${JSON.stringify(unicodeNormalization)}`,
    );
  }
  return {
    diacriticInsensitive: Boolean(
      options.diacriticInsensitive ?? options.stripDiacritics ?? false,
    ),
    digitMode,
    normalizeLetterVariants: Boolean(options.normalizeLetterVariants ?? false),
    stripTatweel: options.stripTatweel ?? true,
    collapseWhitespace: options.collapseWhitespace ?? true,
    stripWhitespace: Boolean(options.stripWhitespace ?? options.ignoreWhitespace ?? false),
    trim: options.trim ?? true,
    unicodeNormalization,
  };
}

/**
 * Normalize Arabic text for comparison. Line breaks are preserved
 * (horizontal whitespace is collapsed, blank-line runs are capped).
 *
 * @param {string} text
 * @param {object} [options]
 * @param {boolean} [options.diacriticInsensitive=false]
 *   Strip tashkeel (ً ُ ِ ّ ْ ٰ ...) before comparing.
 * @param {'fold'|'western'|'arabic-indic'|'keep'} [options.digitMode='fold']
 *   'fold'/'western': ١٢٣ and ۱۲۳ become 123. 'arabic-indic': 123
 *   becomes ١٢٣. 'keep': digit script differences are scored as errors.
 * @param {boolean} [options.normalizeLetterVariants=false]
 *   Fold أ إ آ ٱ -> ا, ة -> ه, ى -> ي, ؤ -> و, ئ -> ي.
 * @param {boolean} [options.stripTatweel=true] Remove ـ (U+0640).
 * @param {boolean} [options.collapseWhitespace=true]
 * @param {boolean} [options.stripWhitespace=false] Remove all whitespace.
 * @param {boolean} [options.trim=true]
 * @param {'NFC'|'NFD'|'NFKC'|'NFKD'|'none'} [options.unicodeNormalization='NFC']
 * @returns {string}
 */
export function normalizeArabic(text, options = {}) {
  assertString(text, 'text');
  const opts = resolveOptions(options);
  let out = text;
  if (opts.unicodeNormalization !== 'none') {
    out = out.normalize(opts.unicodeNormalization);
  }
  if (opts.stripTatweel) out = out.replace(TATWEEL, '');
  if (opts.diacriticInsensitive) out = out.replace(DIACRITICS, '');
  if (opts.digitMode === 'fold' || opts.digitMode === 'western') {
    out = convertDigits(out, 'western');
  } else if (opts.digitMode === 'arabic-indic') {
    out = convertDigits(out, 'arabic-indic');
  }
  if (opts.normalizeLetterVariants) {
    out = Array.from(out, (ch) => LETTER_VARIANTS.get(ch) ?? ch).join('');
  }
  if (opts.stripWhitespace) {
    out = out.replace(/\s+/g, '');
  } else if (opts.collapseWhitespace) {
    out = out
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ +\n/g, '\n')
      .replace(/\n +/g, '\n')
      .replace(/\n{3,}/g, '\n\n');
  }
  if (opts.trim) out = out.trim();
  return out;
}

/** Split text into non-empty, normalized lines. Arrays pass through normalized. */
export function splitLines(input, options = {}) {
  const rawLines = Array.isArray(input) ? input : String(input).split(/\r\n|\r|\n/);
  return rawLines
    .map((line) => {
      assertString(line, 'line');
      return normalizeArabic(line, options);
    })
    .filter((line) => line.length > 0);
}

/** Split text into normalized whitespace-separated word tokens. */
export function tokenizeWords(text, options = {}) {
  assertString(text, 'text');
  const normalized = normalizeArabic(text, options);
  return normalized === '' ? [] : normalized.split(/\s+/);
}

/**
 * Align two sequences with Levenshtein edit distance.
 * Tie-breaking is deterministic: match/substitution, then deletion,
 * then insertion. Returns merged-count statistics plus raw operations.
 */
function alignSequences(reference, hypothesis, substitutionCostOf) {
  const costOf =
    substitutionCostOf ??
    ((refItem, hypItem) => (refItem === hypItem ? 0 : 1));
  const n = reference.length;
  const m = hypothesis.length;
  const dp = Array.from({ length: n + 1 }, (_, i) => {
    const row = new Array(m + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= m; j += 1) dp[0][j] = j;

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      dp[i][j] = Math.min(
        dp[i - 1][j - 1] + costOf(reference[i - 1], hypothesis[j - 1]),
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
      );
    }
  }

  const operations = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const equal = reference[i - 1] === hypothesis[j - 1];
      const diagonal = dp[i - 1][j - 1] + costOf(reference[i - 1], hypothesis[j - 1]);
      if (Math.abs(dp[i][j] - diagonal) < 1e-9) {
        operations.push({
          type: equal ? 'equal' : 'substitute',
          reference: reference[i - 1],
          hypothesis: hypothesis[j - 1],
          referenceIndex: i - 1,
          hypothesisIndex: j - 1,
        });
        i -= 1;
        j -= 1;
        continue;
      }
    }
    if (i > 0 && Math.abs(dp[i][j] - (dp[i - 1][j] + 1)) < 1e-9) {
      operations.push({
        type: 'delete',
        reference: reference[i - 1],
        hypothesis: null,
        referenceIndex: i - 1,
        hypothesisIndex: null,
      });
      i -= 1;
      continue;
    }
    operations.push({
      type: 'insert',
      reference: null,
      hypothesis: hypothesis[j - 1],
      referenceIndex: null,
      hypothesisIndex: j - 1,
    });
    j -= 1;
  }
  operations.reverse();

  const counts = { substitutions: 0, deletions: 0, insertions: 0, matches: 0 };
  for (const op of operations) {
    if (op.type === 'substitute') counts.substitutions += 1;
    else if (op.type === 'delete') counts.deletions += 1;
    else if (op.type === 'insert') counts.insertions += 1;
    else counts.matches += 1;
  }
  return { distance: dp[n][m], operations, ...counts };
}

/** Levenshtein distance between two strings (by code point) or arrays. */
export function levenshtein(reference, hypothesis) {
  const ref = Array.isArray(reference) ? reference : Array.from(String(reference));
  const hyp = Array.isArray(hypothesis) ? hypothesis : Array.from(String(hypothesis));
  return alignSequences(ref, hyp).distance;
}

function errorRate(distance, referenceLength, hypothesisLength) {
  if (referenceLength === 0) return hypothesisLength === 0 ? 0 : 1;
  return distance / referenceLength;
}

function singleLineText(text, options) {
  // Whole-document CER/WER treat line breaks as a single space.
  return normalizeArabic(text, options).replace(/\n+/g, ' ').trim();
}

/**
 * Character error rate: (substitutions + deletions + insertions) /
 * reference characters. Counted by Unicode code point after
 * normalization, so a diacritic is one character in strict mode.
 * CER can exceed 1 when the hypothesis inserts many characters.
 * Empty reference: 0 if the hypothesis is also empty, otherwise 1.
 */
export function characterErrorRate(reference, hypothesis, options = {}) {
  assertString(reference, 'reference');
  assertString(hypothesis, 'hypothesis');
  const refText = singleLineText(reference, options);
  const hypText = singleLineText(hypothesis, options);
  const refChars = Array.from(refText);
  const hypChars = Array.from(hypText);
  const aligned = alignSequences(refChars, hypChars);
  return {
    cer: errorRate(aligned.distance, refChars.length, hypChars.length),
    distance: aligned.distance,
    substitutions: aligned.substitutions,
    deletions: aligned.deletions,
    insertions: aligned.insertions,
    referenceLength: refChars.length,
    hypothesisLength: hypChars.length,
    reference: refText,
    hypothesis: hypText,
  };
}

/**
 * Word error rate: (substitutions + deletions + insertions) /
 * reference words, tokenized on whitespace after normalization.
 * Same empty-reference convention as CER.
 */
export function wordErrorRate(reference, hypothesis, options = {}) {
  assertString(reference, 'reference');
  assertString(hypothesis, 'hypothesis');
  const refWords = tokenizeWords(reference, options);
  const hypWords = tokenizeWords(hypothesis, options);
  const aligned = alignSequences(refWords, hypWords);
  return {
    wer: errorRate(aligned.distance, refWords.length, hypWords.length),
    distance: aligned.distance,
    substitutions: aligned.substitutions,
    deletions: aligned.deletions,
    insertions: aligned.insertions,
    referenceLength: refWords.length,
    hypothesisLength: hypWords.length,
    reference: refWords.join(' '),
    hypothesis: hypWords.join(' '),
  };
}

/**
 * Character-level diff with consecutive equal runs merged.
 * @returns {Array<{type:'equal'|'substitute'|'delete'|'insert',
 *   reference:string|null, hypothesis:string|null}>}
 */
export function charDiff(reference, hypothesis, options = {}) {
  assertString(reference, 'reference');
  assertString(hypothesis, 'hypothesis');
  const refChars = Array.from(singleLineText(reference, options));
  const hypChars = Array.from(singleLineText(hypothesis, options));
  const { operations } = alignSequences(refChars, hypChars);
  const merged = [];
  for (const op of operations) {
    const last = merged[merged.length - 1];
    if (op.type === 'equal' && last?.type === 'equal') {
      last.reference += op.reference;
      last.hypothesis += op.hypothesis;
    } else {
      merged.push({ type: op.type, reference: op.reference, hypothesis: op.hypothesis });
    }
  }
  return merged;
}

function lineAlignment(reference, hypothesis, options) {
  const refLines = splitLines(reference, options);
  const hypLines = splitLines(hypothesis, options);
  // Pairing two lines costs their normalized character distance
  // (0 for identical, up to 1), while inserting/deleting a line
  // costs 1. Similar lines therefore pair up as substitutions and
  // genuinely extra/missing lines are reported as such, instead of
  // an arbitrary pairing when several alignments tie at unit cost.
  const lineCost = (refLine, hypLine) => {
    if (refLine === hypLine) return 0;
    const refChars = Array.from(refLine);
    const hypChars = Array.from(hypLine);
    const distance = alignSequences(refChars, hypChars).distance;
    return distance / Math.max(refChars.length, hypChars.length);
  };
  const { operations } = alignSequences(refLines, hypLines, lineCost);
  return { refLines, hypLines, operations };
}

/**
 * Exact-line metrics. A line counts as matched only when it is
 * identical after normalization; substituted lines count against
 * both recall and precision. Lines are aligned by edit distance,
 * so one inserted line does not shift every following line into a
 * mismatch. Empty lines are ignored.
 */
export function lineMetrics(reference, hypothesis, options = {}) {
  const { refLines, hypLines, operations } = lineAlignment(reference, hypothesis, options);
  const matchedLines = operations.filter((op) => op.type === 'equal').length;
  const substitutedLines = operations.filter((op) => op.type === 'substitute').length;
  const missingLines = operations.filter((op) => op.type === 'delete').length;
  const extraLines = operations.filter((op) => op.type === 'insert').length;

  const recall =
    refLines.length === 0 ? (hypLines.length === 0 ? 1 : 0) : matchedLines / refLines.length;
  const precision =
    hypLines.length === 0 ? (refLines.length === 0 ? 1 : 0) : matchedLines / hypLines.length;
  const f1 = recall + precision === 0 ? 0 : (2 * recall * precision) / (recall + precision);

  return {
    recall,
    precision,
    f1,
    matchedLines,
    substitutedLines,
    missingLines,
    extraLines,
    referenceLines: refLines.length,
    hypothesisLines: hypLines.length,
  };
}

/**
 * Per-line diff entries in reading order.
 * type: 'match' | 'substitution' | 'deletion' (missing line) |
 *       'insertion' (extra line). Indexes are 1-based or null.
 * cer/wer are per-line scores; null for an inserted line, which has
 * no reference to score against.
 */
export function perLineDiff(reference, hypothesis, options = {}) {
  const { operations } = lineAlignment(reference, hypothesis, options);
  return operations.map((op) => {
    const type =
      op.type === 'equal'
        ? 'match'
        : op.type === 'substitute'
          ? 'substitution'
          : op.type === 'delete'
            ? 'deletion'
            : 'insertion';
    const entry = {
      type,
      referenceIndex: op.referenceIndex === null ? null : op.referenceIndex + 1,
      hypothesisIndex: op.hypothesisIndex === null ? null : op.hypothesisIndex + 1,
      reference: op.reference,
      hypothesis: op.hypothesis,
      cer: null,
      wer: null,
      diff: [],
    };
    if (type === 'match' || type === 'substitution') {
      entry.cer = characterErrorRate(op.reference, op.hypothesis, options).cer;
      entry.wer = wordErrorRate(op.reference, op.hypothesis, options).wer;
      entry.diff = charDiff(op.reference, op.hypothesis, options);
    } else if (type === 'deletion') {
      entry.cer = 1;
      entry.wer = 1;
      entry.diff = [{ type: 'delete', reference: op.reference, hypothesis: null }];
    } else {
      entry.diff = [{ type: 'insert', reference: null, hypothesis: op.hypothesis }];
    }
    return entry;
  });
}

/**
 * Full evaluation report. The returned object is JSON-serializable.
 *
 * @param {string} reference Ground-truth text.
 * @param {string} hypothesis OCR output text.
 * @param {object} [options] See normalizeArabic.
 */
export function evaluate(reference, hypothesis, options = {}) {
  assertString(reference, 'reference');
  assertString(hypothesis, 'hypothesis');
  const resolved = resolveOptions(options);
  const characters = characterErrorRate(reference, hypothesis, options);
  const words = wordErrorRate(reference, hypothesis, options);
  const lines = lineMetrics(reference, hypothesis, options);
  return {
    schemaVersion: 1,
    tool: 'arabic-ocr-eval',
    version: VERSION,
    options: resolved,
    cer: characters.cer,
    wer: words.wer,
    lineRecall: lines.recall,
    linePrecision: lines.precision,
    lineF1: lines.f1,
    characters,
    words,
    lines,
    perLine: perLineDiff(reference, hypothesis, options),
  };
}

function percent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

function fixed(value) {
  return value === null ? 'n/a' : value.toFixed(4);
}

/** Render an evaluate() report as a human-readable text report. */
export function formatTextReport(report) {
  const out = [];
  out.push('Arabic OCR Evaluation');
  out.push('=====================');
  out.push(
    `CER: ${fixed(report.cer)} (${percent(report.cer)})  ` +
      `[S=${report.characters.substitutions} D=${report.characters.deletions} ` +
      `I=${report.characters.insertions} / ${report.characters.referenceLength} chars]`,
  );
  out.push(
    `WER: ${fixed(report.wer)} (${percent(report.wer)})  ` +
      `[S=${report.words.substitutions} D=${report.words.deletions} ` +
      `I=${report.words.insertions} / ${report.words.referenceLength} words]`,
  );
  out.push(
    `Line recall:    ${fixed(report.lineRecall)} (${percent(report.lineRecall)})`,
  );
  out.push(
    `Line precision: ${fixed(report.linePrecision)} (${percent(report.linePrecision)})`,
  );
  out.push(`Line F1:        ${fixed(report.lineF1)} (${percent(report.lineF1)})`);
  out.push(
    `Lines: ${report.lines.matchedLines} matched, ` +
      `${report.lines.substitutedLines} substituted, ` +
      `${report.lines.missingLines} missing, ${report.lines.extraLines} extra ` +
      `(reference ${report.lines.referenceLines}, hypothesis ${report.lines.hypothesisLines})`,
  );
  out.push('');
  out.push('Per-line diff');
  out.push('-------------');
  if (report.perLine.length === 0) {
    out.push('(no lines)');
  }
  for (const entry of report.perLine) {
    if (entry.type === 'match') {
      out.push(`  = L${entry.referenceIndex}: ${entry.reference}`);
    } else if (entry.type === 'substitution') {
      out.push(
        `  ~ L${entry.referenceIndex} -> H${entry.hypothesisIndex} ` +
          `(CER ${fixed(entry.cer)}, WER ${fixed(entry.wer)})`,
      );
      out.push(`      ref: ${entry.reference}`);
      out.push(`      hyp: ${entry.hypothesis}`);
    } else if (entry.type === 'deletion') {
      out.push(`  - L${entry.referenceIndex} missing: ${entry.reference}`);
    } else {
      out.push(`  + H${entry.hypothesisIndex} extra: ${entry.hypothesis}`);
    }
  }
  return `${out.join('\n')}\n`;
}

/** Render an evaluate() report as pretty-printed JSON. */
export function formatJsonReport(report) {
  return `${JSON.stringify(report, null, 2)}\n`;
}

export default evaluate;
