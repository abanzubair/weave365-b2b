#!/usr/bin/env node
/**
 * Design Token Guardrail Audit Script
 *
 * Scans CSS and UI JSX/JS files under `src/` and `app/` to enforce the
 * Weave365 design token system before and after migration.
 *
 * Scanned:
 *   1. CSS files: `src/styles.css` and all `.css` files under `src/styles/`
 *      (and any `.css` under `src/` or `app/`), EXCLUDING `src/styles/tokens/**`.
 *   2. UI JSX/JS files: `.jsx`, `.js`, `.tsx`, `.ts` under `src/` and `app/`,
 *      EXCLUDING:
 *        - `app/api/**` (server-side route handlers & HTML email builders)
 *        - `src/utils/courierSlipGenerator.js` (standalone printable HTML doc)
 *      In UI files, audits:
 *        - Inline `style={{ ... }}` objects and `style={styleVar}` objects
 *        - Embedded `<style>` / `<style jsx>` / `dangerouslySetInnerHTML` CSS blocks
 *          (standalone `<!DOCTYPE html>` print/email HTML templates are skipped and
 *           reported as informational notes because they cannot use page CSS vars)
 *      Pure SVG XML attributes (e.g. `<circle fill="#..." />`) and non-style
 *      data/service objects are not flagged as inline UI style violations.
 *
 * Rules Enforced (non-zero exit code on any violation):
 *   CSS & Embedded <style>:
 *     - `css-px-font-size`: any `font-size` declaration containing `px`
 *     - `css-invalid-rem-font-size`: any `rem` in `font-size` outside the approved
 *       scale (0.75, 0.875, 1, 1.125, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3 rem),
 *       checking `clamp(min, mid, max)` min/max bounds while allowing vw/rem mid
 *     - `css-low-font-weight`: `font-weight` < 400 (e.g. 100, 200, 300, lighter)
 *     - `css-small-font-low-weight`: rule block with small font-size (`0.75rem`,
 *       `0.875rem`, `var(--text-xs)`, `var(--text-sm)`, `var(--small-size)`,
 *       `var(--caption-size)`, or `--admin-text-xs/sm` / `--admin-font-size-12/14`)
 *       paired with `font-weight` explicitly < 500 (e.g. `400`, `normal`, `var(--fw-regular)`)
 *     - `css-raw-hex`: raw hex color (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`)
 *       inside declarations, ignoring `url(#id)` fragments
 *
 *   JSX Inline Styles:
 *     - `jsx-px-font-size`: `fontSize` with numeric literal or `px` string
 *     - `jsx-invalid-rem-font-size`: `fontSize` with `rem` outside approved scale
 *     - `jsx-low-font-weight`: `fontWeight` < 400
 *     - `jsx-small-font-low-weight`: small `fontSize` paired with `fontWeight` < 500
 *     - `jsx-raw-hex`: raw hex color in inline style color/border/fill/stroke/etc.
 *
 * Usage:
 *   node scripts/audit-design-tokens.mjs [options]
 *     --summary        Show per-file counts and totals without per-line details
 *     --json           Output machine-readable JSON
 *     --css-only       Only audit CSS files (and embedded CSS)
 *     --jsx-only       Only audit JSX/JS inline styles
 *     --path <prefix>  Filter scanned files to those starting with <prefix>
 *     -h, --help       Show this help message
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();

const APPROVED_REM_SCALE = new Set([
  0.75,
  0.875,
  1,
  1.125,
  1.25,
  1.5,
  1.75,
  2,
  2.25,
  2.5,
  3,
]);

const SMALL_FONT_TOKENS = new Set([
  '--text-xs',
  '--text-sm',
  '--small-size',
  '--caption-size',
  '--admin-text-xs',
  '--admin-text-sm',
  '--admin-font-size-12',
  '--admin-font-size-14',
]);

const LOW_WEIGHT_VARS_LT_400 = new Set([
  '--fw-thin',
  '--fw-extralight',
  '--fw-light',
]);

const LOW_WEIGHT_VARS_LT_500 = new Set([
  '--fw-thin',
  '--fw-extralight',
  '--fw-light',
  '--fw-regular',
  '--body-weight',
  '--admin-font-weight-normal',
  '--admin-font-weight-regular',
]);

const STYLE_COLOR_KEYS = new Set([
  'color',
  'background',
  'backgroundColor',
  'backgroundImage',
  'border',
  'borderColor',
  'borderTop',
  'borderRight',
  'borderBottom',
  'borderLeft',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'outline',
  'outlineColor',
  'boxShadow',
  'textShadow',
  'fill',
  'stroke',
  'caretColor',
  'accentColor',
  'textDecorationColor',
  'columnRuleColor',
  'WebkitTextStrokeColor',
  'stopColor',
  'floodColor',
  'lightingColor',
]);

const EXCLUDED_EXACT_PATHS = new Set([
  'src/utils/courierSlipGenerator.js',
]);

const CODE_EXTENSIONS = new Set(['.jsx', '.js', '.tsx', '.ts']);

// ---------------------------------------------------------------------------
// CLI Argument Parsing
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = {
    summary: false,
    json: false,
    cssOnly: false,
    jsxOnly: false,
    pathFilter: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--summary') opts.summary = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--css-only') opts.cssOnly = true;
    else if (arg === '--jsx-only') opts.jsxOnly = true;
    else if (arg === '--path' && argv[i + 1]) {
      opts.pathFilter = argv[++i].replace(/\\/g, '/').replace(/^\.\//, '');
    } else if (arg.startsWith('--path=')) {
      opts.pathFilter = arg.slice('--path='.length).replace(/\\/g, '/').replace(/^\.\//, '');
    } else if (arg === '-h' || arg === '--help') {
      opts.help = true;
    }
  }
  return opts;
}

function printHelp() {
  console.log(`Design Token Guardrail Audit

Usage:
  npm run audit:tokens [-- options]
  node scripts/audit-design-tokens.mjs [options]

Options:
  --summary        Compact grouped counts per file + totals
  --json           Emit JSON report
  --css-only       Scan only CSS files (+ embedded <style> blocks)
  --jsx-only       Scan only UI JSX/JS inline styles
  --path <prefix>  Filter to files matching prefix (e.g. src/styles/checkout.css)
  -h, --help       Show this help

Scanned targets:
  - CSS: src/styles.css and src/styles/**/*.css (excluding src/styles/tokens/**)
  - UI JSX/JS: src/** and app/** (excluding app/api/** email/API routes and
    standalone print HTML builders like src/utils/courierSlipGenerator.js)
`);
}

// ---------------------------------------------------------------------------
// File Discovery & Line Mapping
// ---------------------------------------------------------------------------

function walkFiles(dirRel, predicate, out = []) {
  const dirAbs = path.join(ROOT_DIR, dirRel);
  if (!fs.existsSync(dirAbs)) return out;
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  for (const entry of entries) {
    const rel = path.posix.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git') continue;
      walkFiles(rel, predicate, out);
    } else if (entry.isFile() && predicate(rel)) {
      out.push(rel);
    }
  }
  return out;
}

function buildLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function offsetToLine(lineStarts, offset) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return hi + 1; // 1-based
}

function snippetOf(text, offset, maxLen = 90) {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  let lineEnd = text.indexOf('\n', offset);
  if (lineEnd === -1) lineEnd = text.length;
  const line = text.slice(lineStart, lineEnd).trim().replace(/\s+/g, ' ');
  return line.length > maxLen ? `${line.slice(0, maxLen - 1)}…` : line;
}

// ---------------------------------------------------------------------------
// Shared Value Evaluators (CSS + JSX)
// ---------------------------------------------------------------------------

/**
 * Splits arguments inside the first top-level `clamp(...)` call in `expr`,
 * returning `[arg0, arg1, arg2]` or `null` if no valid 3-arg `clamp` is found.
 */
function extractClampArgs(expr) {
  const match = /\bclamp\s*\(/i.exec(expr);
  if (!match) return null;
  const start = match.index + match[0].length;
  let depth = 1;
  const args = [];
  let argStart = start;
  for (let i = start; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) {
        args.push(expr.slice(argStart, i).trim());
        return { args, end: i + 1, start: match.index };
      }
    } else if (ch === ',' && depth === 1) {
      args.push(expr.slice(argStart, i).trim());
      argStart = i + 1;
    }
  }
  return null;
}

function findInvalidRemsInSegment(segment) {
  const invalid = [];
  const re = /(?<![a-zA-Z0-9_-])(-?\d*\.?\d+)rem\b/gi;
  let m;
  while ((m = re.exec(segment)) !== null) {
    const num = Number.parseFloat(m[1]);
    if (!APPROVED_REM_SCALE.has(num)) {
      invalid.push(`${m[1]}rem`);
    }
  }
  return invalid;
}

/**
 * Checks a font-size value expression for px units and non-scale rem units.
 * For `clamp(min, mid, max)`, allows viewport/fluid expressions in `mid` while
 * validating `min` and `max` bounds against the approved rem scale.
 */
function inspectFontSizeExpr(rawExpr) {
  const expr = String(rawExpr).replace(/!important/gi, '').trim();
  const hasPx = /(?<![a-zA-Z0-9_-])\d*\.?\d+px\b/i.test(expr);

  const clampInfo = extractClampArgs(expr);
  let invalidRems = [];
  if (clampInfo && clampInfo.args.length === 3) {
    const [minArg, , maxArg] = clampInfo.args;
    const before = expr.slice(0, clampInfo.start);
    const after = expr.slice(clampInfo.end);
    invalidRems = [
      ...findInvalidRemsInSegment(before),
      ...findInvalidRemsInSegment(minArg),
      ...findInvalidRemsInSegment(maxArg),
      ...findInvalidRemsInSegment(after),
    ];
  } else {
    invalidRems = findInvalidRemsInSegment(expr);
  }

  return { hasPx, invalidRems };
}

function isSmallFontSizeExpr(rawExpr) {
  const expr = String(rawExpr).replace(/!important/gi, '').trim().toLowerCase();
  if (expr === '0.75rem' || expr === '0.875rem') return true;
  const varRe = /var\(\s*(--[a-z0-9_-]+)/gi;
  let m;
  while ((m = varRe.exec(expr)) !== null) {
    if (SMALL_FONT_TOKENS.has(m[1])) return true;
  }
  const clampInfo = extractClampArgs(expr);
  if (clampInfo && clampInfo.args.length === 3) {
    const minNum = parseSingleRem(clampInfo.args[0]);
    const maxNum = parseSingleRem(clampInfo.args[2]);
    if (
      minNum !== null &&
      maxNum !== null &&
      (minNum === 0.75 || minNum === 0.875) &&
      (maxNum === 0.75 || maxNum === 0.875)
    ) {
      return true;
    }
  }
  return false;
}

function parseSingleRem(segment) {
  const m = /^\s*(\d*\.?\d+)rem\s*$/i.exec(segment);
  return m ? Number.parseFloat(m[1]) : null;
}

/**
 * Evaluates a CSS or JSX fontWeight value:
 *   - `lt400`: weight < 400 (100, 200, 300, lighter, --fw-light, etc.)
 *   - `lt500`: weight explicitly < 500 (includes 400, normal, --fw-regular, etc.)
 */
function inspectFontWeightExpr(rawExpr) {
  const expr = String(rawExpr).replace(/!important/gi, '').trim().toLowerCase();
  let lt400 = false;
  let lt500 = false;

  if (expr === 'lighter') {
    lt400 = true;
    lt500 = true;
  } else if (expr === 'normal') {
    lt500 = true;
  }

  const varRe = /var\(\s*(--[a-z0-9_-]+)(?:\s*,\s*([^)]+))?\)/gi;
  let vm;
  while ((vm = varRe.exec(expr)) !== null) {
    const varName = vm[1];
    if (LOW_WEIGHT_VARS_LT_400.has(varName)) lt400 = true;
    if (LOW_WEIGHT_VARS_LT_500.has(varName)) lt500 = true;
    if (vm[2]) {
      const fb = vm[2].trim();
      if (/^\d+$/.test(fb)) {
        const n = Number.parseInt(fb, 10);
        if (n > 0 && n < 400) lt400 = true;
        if (n > 0 && n < 500) lt500 = true;
      } else if (fb === 'normal') {
        lt500 = true;
      } else if (fb === 'lighter') {
        lt400 = true;
        lt500 = true;
      }
    }
  }

  // Strip var(...) before checking standalone numeric literals so e.g. var(--fw-300-fallback) won't misparse
  const withoutVars = expr.replace(/var\([^)]*\)/gi, ' ');
  const numRe = /(?<![a-z0-9_-])(\d+(?:\.\d+)?)(?![a-z0-9_-])/gi;
  let nm;
  while ((nm = numRe.exec(withoutVars)) !== null) {
    const n = Number.parseFloat(nm[1]);
    if (n > 0 && n < 400) lt400 = true;
    if (n > 0 && n < 500) lt500 = true;
  }

  return { lt400, lt500 };
}

function findRawHexColors(rawExpr) {
  // Ignore URL fragments like url(#id), url('#id'), url("data:image/svg+xml,...")
  const withoutUrls = String(rawExpr).replace(/url\((?:[^)(]+|\([^)(]*\))*\)/gi, ' ');
  const hexes = [];
  const re = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![0-9a-zA-Z_-])/g;
  let m;
  while ((m = re.exec(withoutUrls)) !== null) {
    hexes.push(m[0]);
  }
  return hexes;
}

// ---------------------------------------------------------------------------
// CSS Comment Stripper & Declaration Block Parser
// ---------------------------------------------------------------------------

function stripCssCommentsPreserveLines(css) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < css.length) {
    const ch = css[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < css.length) {
        out += css[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i++;
      continue;
    }
    if (ch === '/' && css[i + 1] === '*') {
      out += '  ';
      i += 2;
      while (i < css.length && !(css[i] === '*' && css[i + 1] === '/')) {
        out += css[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < css.length) {
        out += '  ';
        i += 2;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/**
 * Parses CSS into declaration blocks `{ declarations: [{ prop, value, offset }] }`,
 * properly supporting nested `@media` / `@supports` blocks without treating
 * CSS ID selectors (`#header { ... }`) as declaration values.
 */
function parseCssBlocks(cleanCss) {
  const blocks = [];
  const stack = [];
  let quote = null;
  let parenDepth = 0;

  for (let i = 0; i < cleanCss.length; i++) {
    const ch = cleanCss[i];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(') {
      parenDepth++;
      continue;
    }
    if (ch === ')' && parenDepth > 0) {
      parenDepth--;
      continue;
    }
    if (parenDepth > 0) continue;

    if (ch === '{') {
      // Flush any preamble text in parent (which is just a selector for this child)
      if (stack.length > 0) {
        stack[stack.length - 1].segmentStart = i + 1;
      }
      stack.push({ start: i + 1, segmentStart: i + 1, segments: [] });
    } else if (ch === '}' && stack.length > 0) {
      const top = stack.pop();
      if (top.segmentStart < i) {
        top.segments.push({ text: cleanCss.slice(top.segmentStart, i), offset: top.segmentStart });
      }
      const declarations = [];
      for (const seg of top.segments) {
        parseDeclarationsFromSegment(seg.text, seg.offset, declarations);
      }
      if (declarations.length > 0) {
        blocks.push({ declarations });
      }
      if (stack.length > 0) {
        stack[stack.length - 1].segmentStart = i + 1;
      }
    }
  }
  return blocks;
}

function parseDeclarationsFromSegment(text, baseOffset, out) {
  let quote = null;
  let parenDepth = 0;
  let declStart = 0;

  for (let i = 0; i <= text.length; i++) {
    const ch = i < text.length ? text[i] : ';';
    if (i < text.length) {
      if (quote) {
        if (ch === '\\') {
          i++;
          continue;
        }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
        continue;
      }
      if (ch === ')' && parenDepth > 0) {
        parenDepth--;
        continue;
      }
      if (parenDepth > 0) continue;
    }

    if (ch === ';') {
      const raw = text.slice(declStart, i);
      const colonIdx = raw.indexOf(':');
      if (colonIdx !== -1) {
        const prop = raw.slice(0, colonIdx).trim().toLowerCase();
        const value = raw.slice(colonIdx + 1).trim();
        // Exclude selector-like false fragments containing `{` or newlines in prop name
        if (prop && value && /^[a-z0-9_-]+$/i.test(prop)) {
          const leadingSpaces = raw.length - raw.trimStart().length;
          out.push({
            prop,
            value,
            offset: baseOffset + declStart + leadingSpaces,
          });
        }
      }
      declStart = i + 1;
    }
  }
}

function auditCssContent(rawCss, filePath, lineOffsetBase = 0, sourceTextForSnippet = rawCss) {
  const violations = [];
  const lineStarts = buildLineStarts(sourceTextForSnippet);
  const cleanCss = stripCssCommentsPreserveLines(rawCss);
  const blocks = parseCssBlocks(cleanCss);

  for (const block of blocks) {
    let blockSmallFont = null;
    let blockLowWeightLt500 = null;

    for (const decl of block.declarations) {
      const absOffset = lineOffsetBase + decl.offset;
      const line = offsetToLine(lineStarts, absOffset);
      const snippet = snippetOf(sourceTextForSnippet, absOffset);

      if (decl.prop === 'font-size') {
        const { hasPx, invalidRems } = inspectFontSizeExpr(decl.value);
        if (hasPx) {
          violations.push({
            file: filePath,
            line,
            rule: 'css-px-font-size',
            message: `Hardcoded px font-size: ${decl.value}`,
            snippet,
          });
        }
        if (invalidRems.length > 0) {
          violations.push({
            file: filePath,
            line,
            rule: 'css-invalid-rem-font-size',
            message: `Unapproved rem font-size (${invalidRems.join(', ')}): ${decl.value}`,
            snippet,
          });
        }
        if (isSmallFontSizeExpr(decl.value)) {
          blockSmallFont = { line, value: decl.value, snippet };
        }
      }

      if (decl.prop === 'font-weight') {
        const { lt400, lt500 } = inspectFontWeightExpr(decl.value);
        if (lt400) {
          violations.push({
            file: filePath,
            line,
            rule: 'css-low-font-weight',
            message: `font-weight < 400 is disallowed: ${decl.value}`,
            snippet,
          });
        }
        if (lt500) {
          blockLowWeightLt500 = { line, value: decl.value, snippet };
        }
      }

      const hexes = findRawHexColors(decl.value);
      if (hexes.length > 0) {
        violations.push({
          file: filePath,
          line,
          rule: 'css-raw-hex',
          message: `Raw hex color (${hexes.join(', ')}) in ${decl.prop}`,
          snippet,
        });
      }
    }

    if (blockSmallFont && blockLowWeightLt500) {
      violations.push({
        file: filePath,
        line: blockLowWeightLt500.line,
        rule: 'css-small-font-low-weight',
        message: `Small font-size (${blockSmallFont.value}) paired with font-weight < 500 (${blockLowWeightLt500.value}) in same block`,
        snippet: blockLowWeightLt500.snippet,
      });
    }
  }

  return violations;
}

// ---------------------------------------------------------------------------
// JSX / JS Inline Style & Embedded <style> Extractor
// ---------------------------------------------------------------------------

/**
 * Finds the matching `}` for an opening `{` at `openIdx` in JS/JSX source,
 * respecting strings, template literals (`${...}`), and comments.
 */
function findBalancedBraceEnd(src, openIdx) {
  let depth = 0;
  let i = openIdx;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "'" || ch === '"') {
      i = skipQuotedString(src, i, ch);
      continue;
    }
    if (ch === '`') {
      i = skipTemplateLiteral(src, i);
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/' && (i === 0 || src[i - 1] !== ':')) {
      const nl = src.indexOf('\n', i + 2);
      i = nl === -1 ? src.length : nl + 1;
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

function skipQuotedString(src, startIdx, quote) {
  let i = startIdx + 1;
  while (i < src.length) {
    if (src[i] === '\\') {
      i += 2;
      continue;
    }
    if (src[i] === quote) return i + 1;
    i++;
  }
  return src.length;
}

function skipTemplateLiteral(src, startIdx) {
  let i = startIdx + 1;
  while (i < src.length) {
    if (src[i] === '\\') {
      i += 2;
      continue;
    }
    if (src[i] === '$' && src[i + 1] === '{') {
      const end = findBalancedBraceEnd(src, i + 1);
      i = end === -1 ? src.length : end + 1;
      continue;
    }
    if (src[i] === '`') return i + 1;
    i++;
  }
  return src.length;
}

/**
 * Extracts all inline `style={{ ... }}` object literals, plus any top-level
 * style object variables referenced via `style={varName}` or `...varName`.
 */
function extractJsxStyleObjects(src) {
  const objects = [];
  const seenOffsets = new Set();
  const referencedVars = new Set();

  // 1. Match `style={{ ... }}` and `style={ident}`
  const styleAttrRe = /\bstyle\s*=\s*\{/g;
  let m;
  while ((m = styleAttrRe.exec(src)) !== null) {
    const outerOpen = m.index + m[0].length - 1;
    const outerClose = findBalancedBraceEnd(src, outerOpen);
    if (outerClose === -1) continue;

    let innerStart = outerOpen + 1;
    while (innerStart < outerClose && /\s/.test(src[innerStart])) innerStart++;

    if (src[innerStart] === '{') {
      const innerClose = findBalancedBraceEnd(src, innerStart);
      if (innerClose !== -1 && innerClose <= outerClose) {
        if (!seenOffsets.has(innerStart)) {
          seenOffsets.add(innerStart);
          objects.push({ start: innerStart, body: src.slice(innerStart + 1, innerClose) });
        }
        collectSpreadRefs(src.slice(innerStart + 1, innerClose), referencedVars);
      }
    } else {
      // e.g. style={headingStyle} or style={cond ? styleA : styleB}
      const expr = src.slice(innerStart, outerClose);
      const idRe = /\b([A-Za-z_$][A-Za-z0-9_$]*)\b/g;
      let idm;
      while ((idm = idRe.exec(expr)) !== null) {
        referencedVars.add(idm[1]);
      }
    }
  }

  // 2. Resolve any referenced style object variables (`const headingStyle = { ... }`)
  if (referencedVars.size > 0) {
    const declRe = /\b(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*\{/g;
    while ((m = declRe.exec(src)) !== null) {
      const name = m[1];
      if (!referencedVars.has(name)) continue;
      const openIdx = m.index + m[0].length - 1;
      const closeIdx = findBalancedBraceEnd(src, openIdx);
      if (closeIdx !== -1 && !seenOffsets.has(openIdx)) {
        seenOffsets.add(openIdx);
        objects.push({ start: openIdx, body: src.slice(openIdx + 1, closeIdx) });
      }
    }
  }

  return objects;
}

function collectSpreadRefs(body, set) {
  const spreadRe = /\.\.\.\s*([A-Za-z_$][A-Za-z0-9_$]*)/g;
  let m;
  while ((m = spreadRe.exec(body)) !== null) {
    set.add(m[1]);
  }
}

/**
 * Splits a JS object literal body into top-level `{ key, value, offset }` pairs.
 */
function parseJsObjectProperties(body, bodyStartOffset) {
  const props = [];
  let i = 0;
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let entryStart = 0;

  const flushEntry = (endIdx) => {
    const raw = body.slice(entryStart, endIdx);
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('...')) return;

    // Find first top-level `:` outside strings/templates/nested brackets
    let j = 0;
    let b = 0;
    let p = 0;
    let k = 0;
    let colonIdx = -1;
    while (j < raw.length) {
      const ch = raw[j];
      if (ch === "'" || ch === '"') {
        j = skipQuotedString(raw, j, ch);
        continue;
      }
      if (ch === '`') {
        j = skipTemplateLiteral(raw, j);
        continue;
      }
      if (ch === '{') b++;
      else if (ch === '}' && b > 0) b--;
      else if (ch === '(') p++;
      else if (ch === ')' && p > 0) p--;
      else if (ch === '[') k++;
      else if (ch === ']' && k > 0) k--;
      else if (ch === ':' && b === 0 && p === 0 && k === 0) {
        colonIdx = j;
        break;
      }
      j++;
    }

    if (colonIdx === -1) return;
    let key = raw.slice(0, colonIdx).trim();
    // Strip JS line/block comments before key
    key = key.replace(/^(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/|\s)+/, '');
    if ((key.startsWith("'") && key.endsWith("'")) || (key.startsWith('"') && key.endsWith('"'))) {
      key = key.slice(1, -1);
    }
    const value = raw.slice(colonIdx + 1).trim();
    const leadingSpaces = raw.length - raw.trimStart().length;
    if (key && value) {
      props.push({
        key,
        value,
        offset: bodyStartOffset + entryStart + leadingSpaces,
      });
    }
  };

  while (i < body.length) {
    const ch = body[i];
    if (ch === "'" || ch === '"') {
      i = skipQuotedString(body, i, ch);
      continue;
    }
    if (ch === '`') {
      i = skipTemplateLiteral(body, i);
      continue;
    }
    if (ch === '/' && body[i + 1] === '*') {
      const end = body.indexOf('*/', i + 2);
      i = end === -1 ? body.length : end + 2;
      continue;
    }
    if (ch === '/' && body[i + 1] === '/' && (i === 0 || body[i - 1] !== ':')) {
      const nl = body.indexOf('\n', i + 2);
      i = nl === -1 ? body.length : nl + 1;
      continue;
    }
    if (ch === '{') braceDepth++;
    else if (ch === '}' && braceDepth > 0) braceDepth--;
    else if (ch === '(') parenDepth++;
    else if (ch === ')' && parenDepth > 0) parenDepth--;
    else if (ch === '[') bracketDepth++;
    else if (ch === ']' && bracketDepth > 0) bracketDepth--;
    else if (ch === ',' && braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
      flushEntry(i);
      entryStart = i + 1;
    }
    i++;
  }
  if (entryStart < body.length) flushEntry(body.length);

  return props;
}

/**
 * Extracts string literals (single, double, or static template text) from a JS expression.
 */
function extractStringLiterals(expr) {
  const literals = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === "'" || ch === '"') {
      const end = skipQuotedString(expr, i, ch);
      literals.push(expr.slice(i + 1, end - 1));
      i = end;
      continue;
    }
    if (ch === '`') {
      const end = skipTemplateLiteral(expr, i);
      // Extract static text + literal strings inside ${...}
      literals.push(expr.slice(i + 1, end - 1));
      i = end;
      continue;
    }
    i++;
  }
  return literals;
}

function inspectJsxFontSizeValue(rawValue) {
  const trimmed = rawValue.trim();
  const result = { hasPx: false, invalidRems: [], isSmall: false, numericPx: false };

  // Pure numeric literal in React (e.g. fontSize: 12 or fontSize: 14.5) => treated as px
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    result.hasPx = true;
    result.numericPx = true;
    return result;
  }

  // Ternary / conditional or string literals inside JS expression
  const literals = extractStringLiterals(trimmed);
  for (const lit of literals) {
    const { hasPx, invalidRems } = inspectFontSizeExpr(lit);
    if (hasPx) result.hasPx = true;
    if (invalidRems.length > 0) result.invalidRems.push(...invalidRems);
    if (isSmallFontSizeExpr(lit)) result.isSmall = true;
  }

  // Also check bare numeric branches in ternary expressions, e.g. `isMobile ? 12 : 14`
  const withoutStrings = trimmed
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, ' ');
  if (/(?:^|[?:])\s*\d+(?:\.\d+)?\s*(?:$|:)/.test(withoutStrings)) {
    result.hasPx = true;
    result.numericPx = true;
  }

  return result;
}

function inspectJsxFontWeightValue(rawValue) {
  const trimmed = rawValue.trim();
  let lt400 = false;
  let lt500 = false;

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const n = Number.parseFloat(trimmed);
    if (n > 0 && n < 400) lt400 = true;
    if (n > 0 && n < 500) lt500 = true;
    return { lt400, lt500 };
  }

  const literals = extractStringLiterals(trimmed);
  for (const lit of literals) {
    const res = inspectFontWeightExpr(lit);
    if (res.lt400) lt400 = true;
    if (res.lt500) lt500 = true;
  }

  const withoutStrings = trimmed
    .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, ' ');
  const numRe = /(?:^|[?:])\s*(\d+(?:\.\d+)?)\s*(?:$|:)/g;
  let nm;
  while ((nm = numRe.exec(withoutStrings)) !== null) {
    const n = Number.parseFloat(nm[1]);
    if (n > 0 && n < 400) lt400 = true;
    if (n > 0 && n < 500) lt500 = true;
  }

  return { lt400, lt500 };
}

/**
 * Extracts embedded component CSS from `<style>{`...`}</style>`, `<style jsx>{`...`}</style>`,
 * and `<style dangerouslySetInnerHTML={{ __html: CONST }} />`, while skipping standalone
 * `<!DOCTYPE html>` print/email document templates.
 */
function extractEmbeddedCssBlocks(src) {
  const blocks = [];
  const infoNotes = [];

  // 1. `<style ...>{`...`}</style>`
  const styleTagRe = /<style(?:\s+jsx)?[^>]*>\s*\{\s*`([\s\S]*?)`\s*\}\s*<\/style>/g;
  let m;
  while ((m = styleTagRe.exec(src)) !== null) {
    const contentStart = m.index + m[0].indexOf('`') + 1;
    blocks.push({ css: m[1], offset: contentStart });
  }

  // 2. `<style dangerouslySetInnerHTML={{ __html: VAR }} />`
  const dangerRe = /<style[^>]*dangerouslySetInnerHTML\s*=\s*\{\s*\{\s*__html\s*:\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\}\s*\}\s*\/?>/g;
  while ((m = dangerRe.exec(src)) !== null) {
    const varName = m[1];
    const constRe = new RegExp(`\\b(?:const|let|var)\\s+${varName}\\s*=\\s*\`([\\s\\S]*?)\``);
    const cm = constRe.exec(src);
    if (cm) {
      const contentStart = cm.index + cm[0].indexOf('`') + 1;
      blocks.push({ css: cm[1], offset: contentStart });
    }
  }

  // 3. Detect standalone `<!DOCTYPE html>` print/email templates for informational reporting
  const doctypeRe = /<!DOCTYPE\s+html/gi;
  let docCount = 0;
  while (doctypeRe.exec(src) !== null) docCount++;
  if (docCount > 0) {
    infoNotes.push(`${docCount} standalone <!DOCTYPE html> print/email template(s) skipped`);
  }

  return { blocks, infoNotes };
}

function auditJsxFile(src, filePath, { includeInline = true, includeEmbeddedCss = true } = {}) {
  const violations = [];
  const infoNotes = [];
  const lineStarts = buildLineStarts(src);

  if (includeInline) {
    const styleObjects = extractJsxStyleObjects(src);
    for (const obj of styleObjects) {
      const props = parseJsObjectProperties(obj.body, obj.start + 1);
      let blockSmallFont = null;
      let blockLowWeightLt500 = null;

      for (const prop of props) {
        const line = offsetToLine(lineStarts, prop.offset);
        const snippet = snippetOf(src, prop.offset);

        if (prop.key === 'fontSize') {
          const { hasPx, invalidRems, isSmall } = inspectJsxFontSizeValue(prop.value);
          if (hasPx) {
            violations.push({
              file: filePath,
              line,
              rule: 'jsx-px-font-size',
              message: `Inline style px/numeric fontSize: ${prop.value}`,
              snippet,
            });
          }
          if (invalidRems.length > 0) {
            violations.push({
              file: filePath,
              line,
              rule: 'jsx-invalid-rem-font-size',
              message: `Inline style unapproved rem fontSize (${invalidRems.join(', ')}): ${prop.value}`,
              snippet,
            });
          }
          if (isSmall) {
            blockSmallFont = { line, value: prop.value, snippet };
          }
        }

        if (prop.key === 'fontWeight') {
          const { lt400, lt500 } = inspectJsxFontWeightValue(prop.value);
          if (lt400) {
            violations.push({
              file: filePath,
              line,
              rule: 'jsx-low-font-weight',
              message: `Inline style fontWeight < 400: ${prop.value}`,
              snippet,
            });
          }
          if (lt500) {
            blockLowWeightLt500 = { line, value: prop.value, snippet };
          }
        }

        if (STYLE_COLOR_KEYS.has(prop.key) || prop.key.startsWith('--')) {
          const hexes = [];
          for (const lit of extractStringLiterals(prop.value)) {
            hexes.push(...findRawHexColors(lit));
          }
          if (hexes.length > 0) {
            violations.push({
              file: filePath,
              line,
              rule: 'jsx-raw-hex',
              message: `Inline style raw hex (${hexes.join(', ')}) in ${prop.key}`,
              snippet,
            });
          }
        }
      }

      if (blockSmallFont && blockLowWeightLt500) {
        violations.push({
          file: filePath,
          line: blockLowWeightLt500.line,
          rule: 'jsx-small-font-low-weight',
          message: `Inline small fontSize (${blockSmallFont.value}) paired with fontWeight < 500 (${blockLowWeightLt500.value})`,
          snippet: blockLowWeightLt500.snippet,
        });
      }
    }
  }

  const { blocks, infoNotes: embeddedNotes } = extractEmbeddedCssBlocks(src);
  infoNotes.push(...embeddedNotes);

  if (includeEmbeddedCss) {
    for (const blk of blocks) {
      const embeddedViolations = auditCssContent(blk.css, filePath, blk.offset, src);
      violations.push(...embeddedViolations);
    }
  }

  return { violations, infoNotes };
}

// ---------------------------------------------------------------------------
// Runner & Reporting
// ---------------------------------------------------------------------------

function matchesFilter(filePath, prefix) {
  if (!prefix) return true;
  return filePath === prefix || filePath.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`) || filePath.startsWith(prefix);
}

function runAudit(opts) {
  const cssFiles = [];
  const jsxFiles = [];
  const excludedInfo = [];

  // Discover CSS files outside src/styles/tokens/
  const discoveredCss = [
    ...(fs.existsSync(path.join(ROOT_DIR, 'src/styles.css')) ? ['src/styles.css'] : []),
    ...walkFiles('src', (rel) => rel.endsWith('.css') && rel !== 'src/styles.css'),
    ...walkFiles('app', (rel) => rel.endsWith('.css')),
  ].filter((rel) => !rel.startsWith('src/styles/tokens/'));

  for (const rel of new Set(discoveredCss)) {
    if (matchesFilter(rel, opts.pathFilter)) cssFiles.push(rel);
  }
  cssFiles.sort();

  // Discover JSX/JS UI files in src/ and app/
  const discoveredCode = [
    ...walkFiles('src', (rel) => CODE_EXTENSIONS.has(path.extname(rel))),
    ...walkFiles('app', (rel) => CODE_EXTENSIONS.has(path.extname(rel))),
  ];

  for (const rel of discoveredCode.sort()) {
    if (rel.startsWith('app/api/')) {
      excludedInfo.push({ file: rel, reason: 'server-side API / email template builder' });
      continue;
    }
    if (EXCLUDED_EXACT_PATHS.has(rel)) {
      excludedInfo.push({ file: rel, reason: 'standalone print HTML generator' });
      continue;
    }
    if (matchesFilter(rel, opts.pathFilter)) jsxFiles.push(rel);
  }

  const allViolations = [];
  const fileNotes = new Map();

  if (!opts.jsxOnly) {
    for (const file of cssFiles) {
      const content = fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
      allViolations.push(...auditCssContent(content, file));
    }
  }

  for (const file of jsxFiles) {
    const content = fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
    const { violations, infoNotes } = auditJsxFile(content, file, {
      includeInline: !opts.cssOnly,
      includeEmbeddedCss: !opts.jsxOnly,
    });
    allViolations.push(...violations);
    if (infoNotes.length > 0) fileNotes.set(file, infoNotes);
  }

  return {
    scannedCssCount: opts.jsxOnly ? 0 : cssFiles.length,
    scannedJsxCount: jsxFiles.length,
    excludedInfo,
    fileNotes,
    violations: allViolations,
  };
}

function summarizeViolations(violations) {
  const byRule = {};
  const byFile = new Map();

  for (const v of violations) {
    byRule[v.rule] = (byRule[v.rule] || 0) + 1;
    let entry = byFile.get(v.file);
    if (!entry) {
      entry = { total: 0, byRule: {}, items: [] };
      byFile.set(v.file, entry);
    }
    entry.total++;
    entry.byRule[v.rule] = (entry.byRule[v.rule] || 0) + 1;
    entry.items.push(v);
  }

  return { byRule, byFile };
}

function printReport(result, opts) {
  const { byRule, byFile } = summarizeViolations(result.violations);

  if (opts.json) {
    const filesObj = {};
    for (const [file, data] of byFile.entries()) {
      filesObj[file] = { total: data.total, byRule: data.byRule, items: opts.summary ? undefined : data.items };
    }
    console.log(JSON.stringify({
      totalViolations: result.violations.length,
      filesWithViolations: byFile.size,
      scannedCssFiles: result.scannedCssCount,
      scannedUiFiles: result.scannedJsxCount,
      byRule,
      files: filesObj,
      excludedCount: result.excludedInfo.length,
      infoNotes: Object.fromEntries(result.fileNotes),
    }, null, 2));
    return;
  }

  if (!opts.summary && result.violations.length > 0) {
    for (const [file, data] of byFile.entries()) {
      console.log(`\n${file} (${data.total} violation${data.total === 1 ? '' : 's'})`);
      for (const item of data.items) {
        console.log(`  L${item.line} [${item.rule}] ${item.message}`);
        console.log(`      ${item.snippet}`);
      }
    }
    console.log('');
  }

  console.log('=== Design Token Audit Summary ===');
  console.log(`Scanned: ${result.scannedCssCount} CSS files (excluding src/styles/tokens/), ${result.scannedJsxCount} UI JSX/JS files`);
  console.log(`Excluded (info): ${result.excludedInfo.length} server API / email / standalone print files`);
  if (result.fileNotes.size > 0) {
    for (const [file, notes] of result.fileNotes.entries()) {
      console.log(`  [info] ${file}: ${notes.join('; ')}`);
    }
  }
  console.log(`Files with violations: ${byFile.size}`);
  console.log(`Total violations: ${result.violations.length}`);

  if (Object.keys(byRule).length > 0) {
    console.log('\nBy rule:');
    const sortedRules = Object.entries(byRule).sort((a, b) => b[1] - a[1]);
    for (const [rule, count] of sortedRules) {
      console.log(`  ${rule.padEnd(28)} ${count}`);
    }
  }

  if (byFile.size > 0) {
    console.log('\nBy file:');
    const sortedFiles = [...byFile.entries()].sort((a, b) => b[1].total - a[1].total);
    for (const [file, data] of sortedFiles) {
      const breakdown = Object.entries(data.byRule)
        .map(([r, c]) => `${r.replace(/^(css|jsx)-/, '$1:')}:${c}`)
        .join(', ');
      console.log(`  ${String(data.total).padStart(4)}  ${file} (${breakdown})`);
    }
  }

  if (result.violations.length === 0) {
    console.log('\nPASS: 0 design token violations found.');
  } else {
    console.log(`\nFAIL: ${result.violations.length} design token violation(s) found.`);
  }
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  printHelp();
  process.exit(0);
}

const result = runAudit(opts);
printReport(result, opts);
process.exit(result.violations.length > 0 ? 1 : 0);
