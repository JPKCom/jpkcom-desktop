/* JPKCom Desktop — calculator engine: input state, precedence, percent, number format — © Jean Pierre Kolb — MIT License

   Pure (no DOM, no Desk): the calculator window (window.js) and the unit
   tests (tests/p08-calc.test.mjs) both use it. No eval — an expression is a
   flat list of canonical number strings and operators ('12.5', '*', '-3'),
   evaluated point before line, left to right. The stored history's checks
   (HISTORY, keepLast, cleanCalc) live in history.js — the descriptor needs
   them at boot — and are re-exported here.

   Numbers are kept as canonical strings ("-12.5"): whole numbers exactly as
   far as a double holds them (Number.MAX_SAFE_INTEGER; from 1e15 on only when
   nothing on the way to them was rounded), others with at most 12 significant
   digits, which hides binary noise (0.1 + 0.2 → 0.3) — 15 when the whole part
   alone needs that many. They are shown per language only when drawn
   (formatNum with the language's formatters and decimal separator). */

/** Operators: key → shown glyph */
export const OPS = Object.freeze({ '+': '+', '-': '−', '*': '×', '/': '÷' });
export const isOp = t => typeof t === 'string' && Object.hasOwn(OPS, t);
/** Digits one number may have */
export const MAX_DIGITS = 15;
/** Calculations the history keeps, keepLast, cleanCalc (history.js) */
export { HISTORY, keepLast, cleanCalc } from './history.js';

/* compute() plus exact: every number, typed or in between, is a whole one that a double holds exactly */
function evaluate(parts) {
	let exact = parts.every((p, i) => i % 2 || /^-?\d+$/.test(p));
	const step = n => {
		exact &&= Number.isSafeInteger(n);
		return n;
	};
	const nums = [Number(parts[0])];
	const ops = [];
	for (let i = 1; i < parts.length; i += 2) {
		const op = parts[i];
		const n = Number(parts[i + 1]);
		if (op === '*') nums.push(step(nums.pop() * n));
		else if (op === '/') nums.push(step(nums.pop() / n));
		else {
			ops.push(op);
			nums.push(n);
		}
	}
	let r = nums[0];
	ops.forEach((op, i) => { r = step(op === '+' ? r + nums[i + 1] : r - nums[i + 1]); });
	return { r, exact };
}

/** Point before line: × and ÷ first, then + and − (left to right). parts: ['2', '+', '3', '*', '4'] */
export const compute = parts => evaluate(parts).r;

/** Safe integers exactly; else 12 significant digits (15 from 1e11 on, so the whole part is never
   rounded); very large and very small values in exponent form ('1.5e+20'). exact: false — n may be
   rounded itself: from 1e15 on, where its last digits would be wrong, always the exponent form */
export function canonical(n, exact = true) {
	const v = Number(n);
	if (Number.isSafeInteger(v) && (exact || Math.abs(v) < 1e15)) return String(v);
	const r = Number(v.toPrecision(Math.abs(v) >= 1e11 ? 15 : 12));
	const a = Math.abs(r);
	if (a !== 0 && (a >= 1e15 || a < 1e-9)) return r.toExponential(8).replace(/\.?0+e/, 'e');
	return String(Object.is(r, -0) ? 0 : r);
}

/** The result of a stored calculation { e, r } as the display showed it (canonical string) */
export function resultOf({ e, r }) {
	const now = evaluate(e.split(' '));
	return canonical(r, now.exact && now.r === r);
}

/**
 * A canonical number string for display.
 *   fmt.int(n)  formats the integer part with the language's grouping (i18n.fmtNumber)
 *   fmt.sci(n)  formats exponent notation (i18n.fmtNumber(n, { notation: 'scientific', … }))
 *   fmt.decimal the language's decimal separator (i18n.decimalSep())
 *   fmt.digit(d) optional: one digit '0'–'9' in the language's digit system
 *               (i18n.fmtNumber(d)), so the fraction matches the integer part ('۱۲۳٫۴۵')
 * The minus is the typographic '−'; a typed trailing separator stays ('3,').
 */
export function formatNum(str, fmt) {
	const s = String(str);
	if (/e/i.test(s)) return fmt.sci(Number(s)).replace('-', '−');
	const neg = s.startsWith('-');
	const [int, frac] = s.replace('-', '').split('.');
	const digits = frac !== undefined && fmt.digit ? [...frac].map(d => fmt.digit(Number(d))).join('') : frac;
	return `${neg ? '−' : ''}${fmt.int(Number(int || '0'))}${frac !== undefined ? fmt.decimal + digits : ''}`;
}

/** An expression for display: '2 + 3 × 4' */
export const formatExpr = (parts, fmt) => parts.map(p => (isOp(p) ? OPS[p] : formatNum(p, fmt))).join(' ');

/**
 * The calculator's input state. press(key) with keys '0'–'9', '+', '-', '*',
 * '/', '=', 'dec', 'neg', 'percent', 'clear', 'back' → { result } after a
 * successful '=' (result: { e, r } for the history), else {}.
 * view() → { expr: parts | null, done: boolean (expr ends with '='),
 *            value: canonical string | null (null = error), clear: 'ac' | 'c', pending: op | null }
 */
export function createCalc() {
	let tokens = [];        // finished numbers and operators
	let entry = '';         // the number being typed
	let fixed = false;      // entry is a finished value (a result, a percentage, from the history): not typed on
	let evaluated = null;   // after "=": the full expression shown above the result
	let error = false;

	const lastNumber = () => [...tokens].reverse().find(t => !isOp(t));
	const currentValue = () => entry || (evaluated ? null : lastNumber()) || '0';

	function reset() {
		tokens = [];
		entry = '';
		fixed = false;
		evaluated = null;
		error = false;
	}

	/* After "=", an operator or the sign continues with the result */
	function fromResult() {
		if (!evaluated && !error) return;
		const v = error ? '' : entry;
		reset();
		entry = v;
		fixed = v !== '';
	}

	/* Typing starts a new number after a finished value */
	function startTyping() {
		if (evaluated || error) reset();
		else if (fixed) {
			entry = '';
			fixed = false;
		}
	}

	function digit(d) {
		startTyping();
		const count = entry.replace(/[-.]/g, '').length;
		if (entry === '0') entry = d;
		else if (entry === '-0') entry = `-${d}`;
		else if (count < MAX_DIGITS) entry += d;
	}

	function dot() {
		startTyping();
		if (!entry.includes('.')) entry = `${entry || '0'}.`;
	}

	function op(o) {
		if (error) return;
		fromResult();
		if (entry) {
			tokens.push(entry.replace(/\.$/, ''), o);
			entry = '';
			fixed = false;
		} else if (isOp(tokens.at(-1))) {
			tokens[tokens.length - 1] = o;
		} else {
			tokens.push('0', o);
		}
	}

	function neg() {
		fromResult();
		if (!entry) entry = '0';
		entry = entry.startsWith('-') ? entry.slice(1) : `-${entry}`;
	}

	/* With + or − pending, the percentage refers to the value so far
	   (200 + 10 % = 220); otherwise it is simply a hundredth. A value so far
	   that is none (1 ÷ 0) is an error, as with "=" */
	function percent() {
		fromResult();
		if (!entry) return;
		const last = tokens.at(-1);
		const base = last === '+' || last === '-' ? compute(tokens.slice(0, -1)) : 1;
		const v = (base * Number(entry)) / 100;
		if (!Number.isFinite(v)) {
			reset();
			error = true;
			return;
		}
		entry = canonical(v);
		fixed = true;
	}

	/* Takes back what was typed; a finished value has no digits to take back (its text may be '5e-7') */
	function back() {
		if (evaluated || error || fixed) return;
		entry = entry.slice(0, -1);
		if (entry === '-') entry = '';
	}

	function clear() {
		if (entry && !evaluated) {
			entry = '';
			fixed = false;
		} else reset();
	}

	function equals() {
		if (error || evaluated) return null;
		const parts = entry ? [...tokens, entry.replace(/\.$/, '')] : tokens.slice(0, isOp(tokens.at(-1)) ? -1 : undefined);
		if (parts.length < 3) return null;
		const { r, exact } = evaluate(parts);
		evaluated = parts;
		tokens = [];
		if (!Number.isFinite(r)) {
			error = true;
			entry = '';
			return null;
		}
		entry = canonical(r, exact);
		return { e: parts.join(' '), r: Number(entry) };
	}

	const ACTIONS = { clear, neg, percent, dec: dot, back };

	return {
		press(k) {
			if (/^\d$/.test(k)) digit(k);
			else if (isOp(k)) op(k);
			else if (k === '=') {
				const result = equals();
				return result ? { result } : {};
			} else ACTIONS[k]?.();
			return {};
		},
		/** Starts over with a value (a calculation picked from the history: resultOf()) */
		load(value) {
			reset();
			entry = /e/i.test(value) ? canonical(value, false) : canonical(value);
			fixed = true;
		},
		reset,
		view() {
			const clearKind = entry && !evaluated ? 'c' : 'ac';
			const pending = !entry && isOp(tokens.at(-1)) ? tokens.at(-1) : null;
			if (error) return { expr: evaluated, done: !!evaluated, value: null, clear: clearKind, pending };
			const expr = evaluated ?? (tokens.length ? (entry ? [...tokens, entry] : [...tokens]) : null);
			return { expr, done: !!evaluated, value: currentValue(), clear: clearKind, pending };
		},
		get error() { return error; }
	};
}
