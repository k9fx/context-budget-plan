import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlan, planBudget, PlanError } from '../src/plan.ts';

test('parses sections and defaults priority', () => {
  const sections = parsePlan(`
; context plan
[system]
tokens = 400
priority = 8

[retrieved-docs]
tokens = 2400
`);
  assert.deepEqual(sections, [
    { name: 'system', tokens: 400, priority: 8 },
    { name: 'retrieved-docs', tokens: 2400, priority: 1 },
  ]);
});

test('rejects a missing token count', () => {
  assert.throws(() => parsePlan('[system]\npriority = 2\n'), PlanError);
});

test('rejects duplicate sections', () => {
  assert.throws(
    () => parsePlan('[system]\ntokens = 10\n[system]\ntokens = 20\n'),
    /duplicate section/,
  );
});

test('rejects unknown keys', () => {
  assert.throws(
    () => parsePlan('[system]\ntokens = 10\nweight = 2\n'),
    /unknown key/,
  );
});

test('keeps every request when the plan fits', () => {
  const sections = parsePlan('[a]\ntokens = 10\n[b]\ntokens = 20\n');
  const result = planBudget(sections, 100);
  assert.equal(result.allocated, 30);
  assert.equal(result.free, 70);
  assert.deepEqual(result.sections.map((row) => row.allocated), [10, 20]);
});

test('fills the window when requests exceed it', () => {
  const sections = parsePlan('[a]\ntokens = 100\n[b]\ntokens = 100\n');
  const result = planBudget(sections, 100);
  assert.equal(result.allocated, 100);
  assert.equal(result.free, 0);
  assert.deepEqual(result.sections.map((row) => row.allocated), [50, 50]);
});

test('uses priority when allocating pressure', () => {
  const sections = parsePlan('[a]\ntokens = 100\npriority = 3\n[b]\ntokens = 100\npriority = 1\n');
  const result = planBudget(sections, 100);
  assert.deepEqual(result.sections.map((row) => row.allocated), [75, 25]);
});

test('caps sections and redistributes leftover tokens', () => {
  const sections = parsePlan('[a]\ntokens = 10\npriority = 100\n[b]\ntokens = 100\npriority = 1\n');
  const result = planBudget(sections, 50);
  assert.deepEqual(result.sections.map((row) => row.allocated), [10, 40]);
  assert.equal(result.free, 0);
});

test('rejects a non-positive window', () => {
  const sections = parsePlan('[a]\ntokens = 10\n');
  assert.throws(() => planBudget(sections, 0), /positive integer/);
});
