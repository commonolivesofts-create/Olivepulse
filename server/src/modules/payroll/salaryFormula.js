/**
 * Salary structure maths (row 141). Pure functions, no database.
 *
 * Formulas are parsed by this small parser and never run as code. They may use numbers, + - * / ( ), component
 * codes of the same structure (letters, digits and underscore, starting with a letter), GROSS (the employee's monthly
 * gross) and MIN(a, b, …), MAX(a, b, …), ROUND(x) / ROUND(x, digits).
 *
 * Each structure line is FIXED (an amount), PERCENT (of GROSS or of another component), FORMULA, or BALANCE (gross
 * minus all other earnings, e.g. "Special allowance"). Lines are calculated in dependency order; a loop is refused.
 */

export class FormulaError extends Error {}

const FUNCTIONS = {
  MIN: { min: 1, run: (...a) => Math.min(...a) },
  MAX: { min: 1, run: (...a) => Math.max(...a) },
  ROUND: {
    min: 1,
    max: 2,
    run: (x, digits = 0) => {
      const f = 10 ** Math.max(0, Math.min(4, Math.trunc(digits)));
      return Math.round((x + Number.EPSILON) * f) / f;
    },
  },
};
export const FORMULA_CODE = /^[A-Z][A-Z0-9_]*$/;

function tokenize(text) {
  const tokens = [];
  const src = String(text ?? '');
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i += 1;
    } else if (/[0-9.]/.test(ch)) {
      const m = /^\d+(\.\d+)?|^\.\d+/.exec(src.slice(i));
      if (!m) throw new FormulaError(`Unexpected "${ch}" at position ${i + 1}.`);
      tokens.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
    } else if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      tokens.push({ t: 'id', v: m[0].toUpperCase() });
      i += m[0].length;
    } else if ('+-*/(),'.includes(ch)) {
      tokens.push({ t: ch });
      i += 1;
    } else {
      throw new FormulaError(`"${ch}" is not allowed in a formula.`);
    }
  }
  return tokens;
}

/** Parses a formula into a tree; throws FormulaError with a readable message. */
export function parseFormula(text) {
  const tokens = tokenize(text);
  if (tokens.length === 0) throw new FormulaError('Enter a formula.');
  let pos = 0;
  const peek = () => tokens[pos];
  const take = (t) => {
    if (peek()?.t !== t) throw new FormulaError(t === ')' ? 'A closing bracket is missing.' : `Expected "${t}".`);
    pos += 1;
  };

  function expr() {
    let node = term();
    while (peek()?.t === '+' || peek()?.t === '-') {
      const op = tokens[pos++].t;
      node = { op, a: node, b: term() };
    }
    return node;
  }
  function term() {
    let node = factor();
    while (peek()?.t === '*' || peek()?.t === '/') {
      const op = tokens[pos++].t;
      node = { op, a: node, b: factor() };
    }
    return node;
  }
  function factor() {
    const tok = peek();
    if (!tok) throw new FormulaError('The formula ends too early.');
    if (tok.t === '-') {
      pos += 1;
      return { op: 'neg', a: factor() };
    }
    if (tok.t === 'num') {
      pos += 1;
      return { num: tok.v };
    }
    if (tok.t === '(') {
      pos += 1;
      const inner = expr();
      take(')');
      return inner;
    }
    if (tok.t === 'id') {
      pos += 1;
      if (peek()?.t === '(') {
        const fn = FUNCTIONS[tok.v];
        if (!fn) throw new FormulaError(`Unknown function ${tok.v}. Use MIN, MAX or ROUND.`);
        pos += 1;
        const args = [expr()];
        while (peek()?.t === ',') {
          pos += 1;
          args.push(expr());
        }
        take(')');
        if (args.length < fn.min || (fn.max && args.length > fn.max)) {
          throw new FormulaError(`${tok.v} has the wrong number of values.`);
        }
        return { fn: tok.v, args };
      }
      return { ref: tok.v };
    }
    throw new FormulaError(`Unexpected "${tok.t}".`);
  }

  const tree = expr();
  if (pos < tokens.length) throw new FormulaError(`Unexpected "${tokens[pos].v ?? tokens[pos].t}".`);
  return tree;
}

/** Component codes (and GROSS) a formula uses. */
export function formulaRefs(tree, found = new Set()) {
  if (tree.ref) found.add(tree.ref);
  if (tree.a) formulaRefs(tree.a, found);
  if (tree.b) formulaRefs(tree.b, found);
  for (const arg of tree.args ?? []) formulaRefs(arg, found);
  return found;
}

function evaluate(tree, values) {
  if (tree.num != null) return tree.num;
  if (tree.ref) {
    if (!(tree.ref in values)) throw new FormulaError(`${tree.ref} has no value.`);
    return values[tree.ref];
  }
  if (tree.fn) return FUNCTIONS[tree.fn].run(...tree.args.map((x) => evaluate(x, values)));
  const a = evaluate(tree.a, values);
  if (tree.op === 'neg') return -a;
  const b = evaluate(tree.b, values);
  if (tree.op === '+') return a + b;
  if (tree.op === '-') return a - b;
  if (tree.op === '*') return a * b;
  if (b === 0) throw new FormulaError('The formula divides by zero.');
  return a / b;
}

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * What each structure line depends on. Lines: { code, kind, calcMethod, amount, percent, percentOfCode, formula }.
 * Throws FormulaError for unknown references, a second BALANCE line, or a loop.
 */
export function planStructure(lines) {
  const codes = new Set(lines.map((l) => l.code));
  const deps = new Map();
  const trees = new Map();
  const balances = lines.filter((l) => l.calcMethod === 'BALANCE');
  if (balances.length > 1) throw new FormulaError('Only one component can take the balance.');
  if (balances[0] && balances[0].kind !== 'EARNING') {
    throw new FormulaError('Only an earning can take the balance of the gross.');
  }
  for (const line of lines) {
    const needs = new Set();
    if (line.calcMethod === 'PERCENT' && line.percentOfCode) needs.add(line.percentOfCode);
    if (line.calcMethod === 'FORMULA') {
      let tree;
      try {
        tree = parseFormula(line.formula);
      } catch (error) {
        throw new FormulaError(`${line.code}: ${error.message}`);
      }
      trees.set(line.code, tree);
      for (const ref of formulaRefs(tree)) if (ref !== 'GROSS') needs.add(ref);
    }
    if (line.calcMethod === 'BALANCE') {
      for (const other of lines) if (other.kind === 'EARNING' && other.code !== line.code) needs.add(other.code);
    }
    for (const ref of needs) {
      if (!codes.has(ref)) throw new FormulaError(`${line.code} uses ${ref}, which is not in this structure.`);
      if (ref === line.code) throw new FormulaError(`${line.code} cannot use itself.`);
    }
    deps.set(line.code, needs);
  }

  // Depth-first order with loop detection.
  const order = [];
  const state = new Map();
  const visit = (code, path) => {
    if (state.get(code) === 'done') return;
    if (state.get(code) === 'busy') {
      const loop = [...path.slice(path.indexOf(code)), code].join(' → ');
      throw new FormulaError(`These components depend on each other in a loop: ${loop}.`);
    }
    state.set(code, 'busy');
    for (const dep of deps.get(code)) visit(dep, [...path, code]);
    state.set(code, 'done');
    order.push(code);
  };
  for (const line of lines) visit(line.code, []);
  return { order, trees };
}

/**
 * Monthly amount of each component for a gross. Returns { amounts: { CODE: n }, totals, warnings }.
 * Amounts are rounded to paise; the balance absorbs the rounding of the other earnings.
 */
export function calculateStructure(lines, gross) {
  const { order, trees } = planStructure(lines);
  const byCode = new Map(lines.map((l) => [l.code, l]));
  const values = { GROSS: gross };
  const warnings = [];
  for (const code of order) {
    const line = byCode.get(code);
    let value;
    if (line.calcMethod === 'FIXED') value = Number(line.amount ?? 0);
    else if (line.calcMethod === 'PERCENT') {
      const of = line.percentOfCode ? values[line.percentOfCode] : gross;
      value = (of * Number(line.percent ?? 0)) / 100;
    } else if (line.calcMethod === 'FORMULA') {
      try {
        value = evaluate(trees.get(code), values);
      } catch (error) {
        throw new FormulaError(`${code}: ${error.message}`);
      }
    } else {
      const others = lines.filter((l) => l.kind === 'EARNING' && l.code !== code);
      value = gross - others.reduce((sum, l) => sum + values[l.code], 0);
      if (value < 0) {
        warnings.push(`The other earnings add up to more than the gross; ${code} would be negative and is set to 0.`);
        value = 0;
      }
    }
    if (!Number.isFinite(value)) throw new FormulaError(`${code} does not give a number.`);
    values[code] = round2(Math.max(0, value));
  }
  delete values.GROSS;
  const sum = (kind) => round2(lines.filter((l) => l.kind === kind).reduce((s, l) => s + values[l.code], 0));
  const totals = { earnings: sum('EARNING'), deductions: sum('DEDUCTION'), employer: sum('EMPLOYER_CONTRIBUTION') };
  if (!lines.some((l) => l.calcMethod === 'BALANCE') && Math.abs(totals.earnings - gross) >= 0.01) {
    warnings.push(`The earnings add up to ${totals.earnings.toFixed(2)}, not the gross ${gross.toFixed(2)}.`);
  }
  return { amounts: values, totals, warnings };
}
