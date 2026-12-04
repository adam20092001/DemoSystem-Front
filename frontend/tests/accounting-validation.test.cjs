const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadTs(file) {
  const result = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  new Function('require', 'module', 'exports', source)(
    name => loadTs(path.resolve(path.dirname(file), name + '.ts')), result, result.exports,
  );
  return result.exports;
}
const {
  amountCents, decimalCents, displayAccountingAmount, limaDate, rangeIssue,
  journalTotals, lineIssues, postingIssue, canUseParent,
} = loadTs(path.resolve(__dirname, '../src/app/features/accounting/accounting-validation.ts'));
const line = (accountId, debitAmount, creditAmount) => ({ accountId, debitAmount, creditAmount });
const account = (id, parentId = null, isPostable = true, status = 'ACTIVE') => ({ id, parentId, isPostable, status });

test('acepta céntimos exactos y rechaza importes no admitidos por API', () => {
  assert.equal(amountCents('0.10'), 10n);
  assert.equal(amountCents('999999999999.99'), 99999999999999n);
  for (const value of ['', '1.234', '-1', '1e3', '1000000000000', 'NaN', '1,000']) assert.equal(amountCents(value), null);
  assert.equal(decimalCents(-10n), '-0.10');
  assert.equal(displayAccountingAmount('49999999999999.50'), '49,999,999,999,999.50');
  assert.equal(displayAccountingAmount(''), '—');
});
test('totales de lista y detalle usan todas las líneas sin redondear', () => {
  const lines = [line('a', '0.10', '0'), line('a', '0.20', '0'), line('b', '0', '0.30')];
  assert.deepEqual(journalTotals(lines), { debit: 30n, credit: 30n });
  assert.equal(journalTotals([line('a', '', '0')]), null);
});
test('permite borradores incompletos pero rechaza debe y haber en una misma línea', () => {
  assert.deepEqual(lineIssues(line('a', '0', '0'), false), []);
  assert.match(lineIssues(line('a', '0', '0'), true)[0], /no puede quedar en cero/);
  assert.match(lineIssues(line('a', '1', '1'), false)[0], /solo en Debe o en Haber/);
  assert.match(lineIssues(line('', '0', '0'), false)[0], /cuenta/);
});
test('contabilizar exige mínimo de líneas, cuadre y cuentas de movimiento activas', () => {
  const accounts = [account('a'), account('b')];
  const draft = [line('a', '0.30', '0'), line('b', '0', '0.30')];
  assert.equal(postingIssue(draft, accounts), null);
  assert.match(postingIssue(draft.slice(0, 1), accounts), /2 y 50/);
  assert.match(postingIssue([...draft, line('b', '0', '0')], accounts), /Línea 3/);
  assert.match(postingIssue([draft[0], line('b', '0', '0.29')], accounts), /igual/);
  assert.match(postingIssue(draft, [accounts[0], account('b', null, false)]), /cuenta activa/);
  assert.match(postingIssue(draft, [accounts[0], account('b', null, true, 'INACTIVE')]), /cuenta activa/);
});
test('fecha contable usa Lima y los filtros no admiten fechas imposibles o invertidas', () => {
  assert.equal(limaDate(new Date('2026-12-01T03:00:00Z')), '2026-11-30');
  assert.equal(rangeIssue('2028-02-29', '2028-02-29'), null);
  assert.match(rangeIssue('2027-02-29', '2027-03-01'), /válidas/);
  assert.match(rangeIssue('2026-12-02', '2026-12-01'), /posterior/);
  assert.equal(rangeIssue('', '', false), null);
  assert.notEqual(rangeIssue('', ''), null);
});
test('cuenta padre debe ser agrupadora activa y no crear ciclos', () => {
  const root = account('root', null, false), child = account('child', 'root', false), leaf = account('leaf', 'child');
  const chart = [root, child, leaf];
  assert.equal(canUseParent(chart, child, 'leaf'), true);
  assert.equal(canUseParent(chart, child, 'root'), false);
  assert.equal(canUseParent(chart, child, 'child'), false);
  assert.equal(canUseParent(chart, leaf), false);
  assert.equal(canUseParent(chart, account('inactive', null, false, 'INACTIVE')), false);
});
