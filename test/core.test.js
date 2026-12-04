// Run with: node --test test/core.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateKannada, generateOtp, createDeck, randomInt } = require('../core.js');

const ok = (expr, expected) => {
  const r = evaluateKannada(expr);
  assert.equal(r.ok, true, `${expr} -> ${r.error}`);
  assert.equal(r.value, expected, expr);
};
const bad = (expr, re) => {
  const r = evaluateKannada(expr);
  assert.equal(r.ok, false, `${expr} should fail but gave ${r.value}`);
  if (re) assert.match(r.error, re);
};

test('spec examples', () => {
  ok('ondu plus nalku', 5);
  ok('hattu minus mooru', 7);
  ok('eradu into mooru', 6);
  ok('hattu divide eradu', 5);
  ok('open bracket ondu plus eradu close bracket into mooru', 9);
});

test('operator precedence and parentheses', () => {
  ok('ondu plus eradu into mooru', 7);
  ok('hattu minus eradu minus mooru', 5);          // left associative
  ok('ippattu divide eradu divide eradu', 5);
  ok('hattu divide mooru into mooru', 10);         // exact fractions
  ok('open bracket hattu plus eradu close bracket divide open bracket mooru plus ondu close bracket', 3);
  ok('( ondu plus ( eradu into mooru ) ) into eradu', 14);
  ok('minus eradu plus aidu', 3);
  ok('ONDU   Plus   Nalku', 5);
});

test('compound Kannada numbers', () => {
  ok('ippattu mooru', 23);
  ok('nooru', 100);
  ok('eradu nooru aivattu', 250);
  ok('munnooru hattu', 310);
  ok('saavira', 1000);
  ok('elu saavira mooru nooru embattu nalku', 7384);
  ok('ombattu saavira ombainooru tombattu ombattu', 9999);
  ok('hadinelu plus hattombattu', 36);
});

test('padding to four digits', () => {
  assert.equal(evaluateKannada('aidu').padded, '0005');
  assert.equal(evaluateKannada('nooru plus ippattu').padded, '0120');
});

test('rejects invalid input', () => {
  bad('', /Type an equation/);
  bad('ondu plus', /missing/i);
  bad('ondu plus plus eradu', /Two operators/);
  bad('open bracket ondu plus eradu', /never closed/);
  bad('ondu plus eradu close bracket', /never opened/);
  bad('ondu eradu', /not a valid number/);
  bad('banana plus ondu', /Unknown word/);
  bad('1 plus 2', /Digits/);
  bad('hattu divide mooru', /not a whole number/);
  bad('ondu minus hattu', /negative/);
  bad('hattu saavira', /four digits/);
  bad('ondu; alert(1)', /Unknown word|Digits/);
});

test('rejects division by zero', () => {
  bad('hattu divide sonne', /zero/);
  bad('hattu divide open bracket eradu minus eradu close bracket', /zero/);
});

test('OTP is always four digits', () => {
  for (let i = 0; i < 5000; i++) assert.match(generateOtp(), /^\d{4}$/);
  for (let i = 0; i < 2000; i++) { const v = randomInt(3, 5); assert.ok(v >= 3 && v <= 5); }
});

test('comment deck: no repeats within a cycle, no consecutive duplicates across cycles', () => {
  const items = Array.from({ length: 23 }, (_, i) => `c${i}`);
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const deck = createDeck(items, storage, 'k');
  const dealt = Array.from({ length: 23 * 40 }, () => deck.next().text);
  for (let c = 0; c < 40; c++) {
    const cycle = dealt.slice(c * 23, c * 23 + 23);
    assert.equal(new Set(cycle).size, 23, `cycle ${c} repeated`);
  }
  for (let i = 1; i < dealt.length; i++) assert.notEqual(dealt[i], dealt[i - 1], `consecutive at ${i}`);

  // Session persistence: a new deck on the same storage continues where it left off.
  const deck2 = createDeck(items, storage, 'k');
  assert.equal(deck2.next().dealt, 1);
  assert.equal(deck2.history.length, 23 * 40 + 1);
});
