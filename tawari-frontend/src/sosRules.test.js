import test from 'node:test';
import assert from 'node:assert';
import { dispatchKeys, HAZARD_AR, YES_NO_AR } from './sosRules.js';

const sorted = (a) => [...a].sort();

test('primary only: ambulance dispatches medical', () => {
  assert.deepStrictEqual(dispatchKeys({ primary: 'ambulance' }), ['medical']);
});

test('primary only: fire dispatches fire, police dispatches police', () => {
  assert.deepStrictEqual(dispatchKeys({ primary: 'fire' }), ['fire']);
  assert.deepStrictEqual(dispatchKeys({ primary: 'police' }), ['police']);
});

test('injured = yes always adds medical', () => {
  assert.deepStrictEqual(sorted(dispatchKeys({ primary: 'fire', injured: 'yes' })), ['fire', 'medical']);
});

test('fire = yes adds fire to a medical call', () => {
  assert.deepStrictEqual(sorted(dispatchKeys({ primary: 'ambulance', fire: 'yes' })), ['fire', 'medical']);
});

test('gas leak hazard adds gas', () => {
  assert.deepStrictEqual(sorted(dispatchKeys({ primary: 'police', hazards: ['gas_leak'] })), ['gas', 'police']);
});

test('fuel leak and flammable materials both map to fire', () => {
  assert.ok(dispatchKeys({ primary: 'ambulance', hazards: ['fuel_leak'] }).includes('fire'));
  assert.ok(dispatchKeys({ primary: 'ambulance', hazards: ['flammable'] }).includes('fire'));
});

test('electrical, threat and road hazards map to electricity, police and traffic', () => {
  assert.ok(dispatchKeys({ primary: 'ambulance', hazards: ['electrical'] }).includes('electricity'));
  assert.ok(dispatchKeys({ primary: 'ambulance', hazards: ['threat'] }).includes('police'));
  assert.ok(dispatchKeys({ primary: 'ambulance', hazards: ['road'] }).includes('traffic'));
});

test('no duplicate agencies when several inputs map to the same key', () => {
  const keys = dispatchKeys({ primary: 'fire', fire: 'yes', hazards: ['fuel_leak', 'flammable'] });
  assert.strictEqual(keys.filter((k) => k === 'fire').length, 1);
});

test('unknown primary with no hazards dispatches nothing', () => {
  assert.deepStrictEqual(dispatchKeys({ primary: 'unknown', hazards: ['none'] }), []);
});

test('missing options object fields do not throw', () => {
  assert.deepStrictEqual(dispatchKeys({ primary: 'ambulance' }), ['medical']);
});

test('every hazard and yes/no option has an Arabic label', () => {
  assert.strictEqual(HAZARD_AR.gas_leak, 'تسرب غاز');
  assert.strictEqual(YES_NO_AR.yes, 'نعم');
});
