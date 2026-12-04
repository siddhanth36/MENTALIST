/*
 * Core logic for the Dumbathon OTP page.
 * - Secure random integers (crypto.getRandomValues with rejection sampling)
 * - Kannada-English maths parser (tokenizer + recursive descent, exact fractions, no eval)
 * - Non-repeating shuffled comment deck
 * Works in the browser (window.DumbCore) and in Node (module.exports) for tests.
 */
(function (root) {
  'use strict';

  /* ---------------- Random ---------------- */

  function randomUint32() {
    const c = root.crypto;
    if (c && typeof c.getRandomValues === 'function') {
      return c.getRandomValues(new Uint32Array(1))[0];
    }
    return Math.floor(Math.random() * 0x100000000);
  }

  // Uniform integer in [min, max] inclusive, without modulo bias.
  function randomInt(min, max) {
    const range = max - min + 1;
    const limit = Math.floor(0x100000000 / range) * range;
    let x;
    do { x = randomUint32(); } while (x >= limit);
    return min + (x % range);
  }

  function generateOtp() {
    return String(randomInt(1000, 9999)); // always exactly four digits
  }

  /* ---------------- Kannada number words ---------------- */

  const NUMBER_WORDS = {
    // 0 – 10
    sonne: 0, sonnae: 0, sunna: 0, shunya: 0,
    ondu: 1, ond: 1, onde: 1,
    eradu: 2, yeradu: 2, erdu: 2, yerdu: 2,
    mooru: 3, muru: 3,
    nalku: 4, naalku: 4, naaku: 4, nalaku: 4,
    aidu: 5, ayidu: 5, aydu: 5,
    aaru: 6, aru: 6,
    elu: 7, eelu: 7, yelu: 7, yeelu: 7,
    entu: 8, yentu: 8, ente: 8,
    ombattu: 9, ombhattu: 9, ombathu: 9, ombatthu: 9,
    hattu: 10, hathu: 10, hatthu: 10,
    // 11 – 19
    hannondu: 11, hanondu: 11,
    hanneradu: 12, haneradu: 12,
    hadimooru: 13, hadimuru: 13,
    hadinalku: 14, hadinaalku: 14,
    hadinaidu: 15, hadinaydu: 15,
    hadinaaru: 16, hadinaru: 16,
    hadinelu: 17, hadineelu: 17,
    hadinentu: 18, hadinyentu: 18,
    hattombattu: 19, hattombhattu: 19,
    // tens
    ippattu: 20, ipattu: 20, ippathu: 20,
    moovattu: 30, muvattu: 30, moovathu: 30,
    nalavattu: 40, nalvattu: 40, nalavathu: 40,
    aivattu: 50, aivathu: 50, aivatthu: 50,
    aravattu: 60, aravathu: 60,
    eppattu: 70, yeppattu: 70, eppathu: 70,
    embattu: 80, yembattu: 80, embathu: 80,
    tombattu: 90, thombattu: 90, tombathu: 90,
    // hundreds
    nooru: 100, nuru: 100,
    innooru: 200, innuru: 200,
    munnooru: 300, munnuru: 300,
    nannooru: 400, naanooru: 400,
    ainooru: 500, ainuru: 500,
    aarunooru: 600,
    elunooru: 700,
    entunooru: 800,
    ombainooru: 900, ombhainooru: 900,
    // thousand
    saavira: 1000, savira: 1000, saavra: 1000
  };

  const HUNDRED = 100;
  const THOUSAND = 1000;

  const OPERATOR_WORDS = {
    plus: '+', add: '+', '+': '+',
    minus: '-', '-': '-', '−': '-',
    into: '*', times: '*', multiply: '*', x: '*', '*': '*', '×': '*',
    divide: '/', by: '/', over: '/', '/': '/', '÷': '/'
  };

  // Multi-word phrases, matched before single words.
  const PHRASES = [
    [['open', 'bracket'], '('], [['bracket', 'open'], '('],
    [['close', 'bracket'], ')'], [['bracket', 'close'], ')'],
    [['open', 'paren'], '('], [['close', 'paren'], ')'],
    [['divided', 'by'], '/'], [['divide', 'by'], '/'],
    [['multiplied', 'by'], '*'], [['multiply', 'by'], '*']
  ];
  const SINGLE_BRACKETS = { open: '(', close: ')', '(': '(', ')': ')' };
  const has = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);

  class ParseError extends Error {}

  function tokenize(input) {
    if (typeof input !== 'string' || !input.trim()) throw new ParseError('Type an equation first.');
    const spaced = input
      .toLowerCase()
      .replace(/([()+\-*/×÷−])/g, ' $1 ')
      .replace(/[,.;:!?]/g, ' ');
    const words = spaced.split(/\s+/).filter(Boolean);
    const tokens = [];
    let numberRun = null; // words forming one number phrase

    const flushNumber = () => {
      if (numberRun) {
        tokens.push({ type: 'num', value: combineNumberWords(numberRun), text: numberRun.join(' ') });
        numberRun = null;
      }
    };

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (/\d/.test(w)) throw new ParseError(`Digits like "${w}" are not allowed. Use Kannada number words.`);

      const phrase = PHRASES.find(([p]) => p.every((pw, k) => words[i + k] === pw));
      if (phrase) {
        flushNumber();
        const sym = phrase[1];
        tokens.push(sym === '(' || sym === ')' ? { type: sym } : { type: 'op', value: sym });
        i += phrase[0].length - 1;
        continue;
      }
      if (has(NUMBER_WORDS, w)) {
        (numberRun = numberRun || []).push(w);
        continue;
      }
      flushNumber();
      if (has(SINGLE_BRACKETS, w)) tokens.push({ type: SINGLE_BRACKETS[w] });
      else if (has(OPERATOR_WORDS, w)) tokens.push({ type: 'op', value: OPERATOR_WORDS[w] });
      else if (w === 'bracket') throw new ParseError('Say "open bracket" or "close bracket". Just "bracket" is ambiguous.');
      else throw new ParseError(`Unknown word "${w}".`);
    }
    flushNumber();
    return tokens;
  }

  // Combines consecutive number words into one number:
  // "ippattu mooru" = 23, "eradu saavira aidu nooru nalavattu ondu" = 2541, "munnooru hattu" = 310.
  // Rejects nonsense like "ondu eradu" (use an operator between separate numbers).
  function combineNumberWords(words) {
    const bad = () => new ParseError(`"${words.join(' ')}" is not a valid number. Put an operator between separate numbers.`);
    const place = (v) => Math.pow(10, String(v).length); // 3 -> 10, 20 -> 100, 300 -> 1000
    let total = 0;   // thousands part
    let current = 0; // part below 1000
    let sawThousand = false;

    for (const w of words) {
      const v = NUMBER_WORDS[w];
      if (v === THOUSAND) {
        if (sawThousand || current >= 100) throw bad();
        total = (current || 1) * THOUSAND;
        current = 0;
        sawThousand = true;
      } else if (v === HUNDRED) {
        if (current >= 10) throw bad();          // multiplier must be a single digit
        current = (current || 1) * HUNDRED;
      } else {
        if (current !== 0 && current % place(v) !== 0) throw bad();
        current += v;
      }
    }
    return total + current;
  }

  /* ---------------- Exact fractions ---------------- */

  const DIV_ZERO = 'Division by zero (sonne) is not allowed.';
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a || 1; }
  function frac(n, d = 1) {
    if (d === 0) throw new ParseError(DIV_ZERO);
    if (d < 0) { n = -n; d = -d; }
    const g = gcd(n, d);
    return { n: n / g, d: d / g };
  }
  const F = {
    add: (a, b) => frac(a.n * b.d + b.n * a.d, a.d * b.d),
    sub: (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d),
    mul: (a, b) => frac(a.n * b.n, a.d * b.d),
    div: (a, b) => { if (b.n === 0) throw new ParseError(DIV_ZERO); return frac(a.n * b.d, a.d * b.n); }
  };

  /* ---------------- Recursive-descent parser ----------------
   * expr    := term (('+' | '-') term)*
   * term    := unary (('*' | '/') unary)*
   * unary   := '-' unary | primary
   * primary := NUMBER | '(' expr ')'
   */
  function parse(tokens) {
    let pos = 0;
    const peek = () => tokens[pos];
    const isOp = (t, ...ops) => t && t.type === 'op' && ops.includes(t.value);

    function expr() {
      let left = term();
      while (isOp(peek(), '+', '-')) {
        const op = tokens[pos++].value;
        const right = term();
        left = op === '+' ? F.add(left, right) : F.sub(left, right);
      }
      return left;
    }
    function term() {
      let left = unary();
      while (isOp(peek(), '*', '/')) {
        const op = tokens[pos++].value;
        const right = unary();
        left = op === '*' ? F.mul(left, right) : F.div(left, right);
      }
      return left;
    }
    function unary() {
      if (isOp(peek(), '-')) { pos++; return F.sub(frac(0), unary()); }
      return primary();
    }
    function primary() {
      const t = peek();
      if (!t) throw new ParseError('The equation ends too early. A number is missing.');
      if (t.type === 'num') { pos++; return frac(t.value); }
      if (t.type === '(') {
        pos++;
        const v = expr();
        if (!peek() || peek().type !== ')') throw new ParseError('A bracket was opened but never closed.');
        pos++;
        return v;
      }
      if (t.type === ')') throw new ParseError('Unexpected "close bracket". A number is missing.');
      throw new ParseError('Two operators in a row. A number is missing.');
    }

    const result = expr();
    if (pos < tokens.length) {
      const t = tokens[pos];
      if (t.type === ')') throw new ParseError('A bracket was closed that was never opened.');
      if (t.type === 'num' || t.type === '(') throw new ParseError('Missing operator between two parts of the equation.');
      throw new ParseError('Unexpected text at the end of the equation.');
    }
    return result;
  }

  // Returns { ok:true, value, padded } or { ok:false, error }
  function evaluateKannada(input) {
    try {
      const r = parse(tokenize(input));
      if (r.d !== 1) return { ok: false, error: `The result is ${r.n}/${r.d}, which is not a whole number.` };
      if (r.n < 0) return { ok: false, error: `The result is ${r.n}. An OTP cannot be negative.` };
      if (r.n > 9999) return { ok: false, error: `The result is ${r.n}. An OTP only has four digits.` };
      return { ok: true, value: r.n, padded: String(r.n).padStart(4, '0') };
    } catch (e) {
      if (e instanceof ParseError) return { ok: false, error: e.message };
      throw e;
    }
  }

  /* ---------------- Comment deck ----------------
   * Shuffles all items, deals one at a time, never repeats within a cycle,
   * reshuffles when exhausted, and never deals the same item twice in a row across cycles.
   * State is kept in sessionStorage so the session history survives a reload.
   */
  function createDeck(items, storage, key) {
    const n = items.length;
    let state = { order: [], idx: 0, last: null, cycle: 0, history: [] };

    try {
      const saved = storage && JSON.parse(storage.getItem(key) || 'null');
      if (saved && Array.isArray(saved.order) && saved.order.length === n) state = saved;
    } catch (_) { /* storage unavailable: start fresh */ }

    function save() {
      try { if (storage) storage.setItem(key, JSON.stringify(state)); } catch (_) { /* ignore */ }
    }

    function reshuffle() {
      const order = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) {
        const j = randomInt(0, i);
        [order[i], order[j]] = [order[j], order[i]];
      }
      if (n > 1 && order[0] === state.last) {
        const j = randomInt(1, n - 1);
        [order[0], order[j]] = [order[j], order[0]];
      }
      state.order = order;
      state.idx = 0;
      state.cycle += 1;
    }

    return {
      next() {
        if (state.idx >= state.order.length) reshuffle();
        const i = state.order[state.idx++];
        state.last = i;
        state.history.push(i);
        if (state.history.length > 1000) state.history = state.history.slice(-1000);
        save();
        return { text: items[i], number: i + 1, dealt: state.idx, total: n, cycle: state.cycle };
      },
      get history() { return state.history.slice(); }
    };
  }

  const api = { randomInt, generateOtp, tokenize, evaluateKannada, createDeck, NUMBER_WORDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DumbCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
