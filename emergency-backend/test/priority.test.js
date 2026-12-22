const test = require('node:test');
const assert = require('node:assert');
const { levelFor } = require('../priority');

test('levelFor: critical at and above 50', () => {
  assert.strictEqual(levelFor(50), 'critical');
  assert.strictEqual(levelFor(87.5), 'critical');
});

test('levelFor: high from 40 up to 50', () => {
  assert.strictEqual(levelFor(40), 'high');
  assert.strictEqual(levelFor(49.99), 'high');
});

test('levelFor: medium from 30 up to 40', () => {
  assert.strictEqual(levelFor(30), 'medium');
  assert.strictEqual(levelFor(39.9), 'medium');
});

test('levelFor: low below 30', () => {
  assert.strictEqual(levelFor(29.99), 'low');
  assert.strictEqual(levelFor(0), 'low');
});

test('levelFor: boundaries never overlap', () => {
  const cases = [[49.99, 'high'], [50, 'critical'], [39.99, 'medium'], [40, 'high'], [29.99, 'low'], [30, 'medium']];
  for (const [score, expected] of cases) {
    assert.strictEqual(levelFor(score), expected, `score ${score}`);
  }
});
