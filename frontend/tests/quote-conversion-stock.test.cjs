const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.resolve(__dirname, '../src/app/features/commercial/quotes.page.ts'), 'utf8');
const parsed = ts.createSourceFile('quotes.page.ts', source, ts.ScriptTarget.Latest, true);
function method(name) {
  const member = parsed.statements.find(node => ts.isClassDeclaration(node) && node.name.text === 'QuotesPage').members.find(node => node.name?.getText(parsed) === name);
  const body = ts.transpileModule(member.body.getText(parsed), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function(...member.parameters.map(p => p.name.getText(parsed)), body.slice(body.indexOf('{') + 1, body.lastIndexOf('}')));
}
function context(quantity = '2', available = '3') {
  const value = {
    convertQuote: () => ({ items: [{ productId: 'p', productName: 'Máquina', quantity, stockInfo: {} }] }),
    conversionStockLoading: () => false,
    conversionStockError: () => false,
    conversionStock: () => ({ p: { locations: [{ location: { id: 'a' }, quantity: available }, { location: { id: 'b' }, quantity: '8' }] } }),
    conversionLocations: { p: 'a' },
    locationOptions: () => [{ id: 'a' }, { id: 'b' }],
  };
  value.conversionLocationStock = method('conversionLocationStock').bind(value);
  return value;
}
test('consulta las existencias de la ubicación elegida, no el total global', () => {
  const value = context();
  assert.equal(value.conversionLocationStock('p', 'a'), '3');
  assert.equal(value.conversionLocationStock('p', 'b'), '8');
  assert.equal(value.conversionLocationStock('p', 'empty'), '0');
});
test('existencias desconocidas o con error nunca se presentan como cero', () => {
  const value = context();
  assert.equal(value.conversionLocationStock('unknown', 'a'), null);
  value.conversionStockLoading = () => true;
  assert.equal(value.conversionLocationStock('p', 'a'), null);
  value.conversionStockLoading = () => false;
  value.conversionStockError = () => true;
  assert.equal(value.conversionLocationStock('p', 'a'), null);
});
test('valida cantidad contra la ubicación y admite decimales y cantidad exacta', () => {
  for (const [requested, available, valid] of [['3', '3', true], ['4', '3', false], ['0.5', '0.75', true], ['1', '0', false]]) {
    const issue = method('conversionStockIssue').call(context(requested, available));
    assert.equal(issue === null, valid);
  }
});
test('requiere ubicación activa y consulta correcta antes de convertir', () => {
  const value = context();
  value.conversionLocations.p = 'inactive';
  assert.match(method('conversionStockIssue').call(value), /Selecciona un almacén/);
  value.conversionStockLoading = () => true;
  assert.match(method('conversionStockIssue').call(value), /Espera/);
  value.conversionStockLoading = () => false;
  value.conversionStockError = () => true;
  assert.match(method('conversionStockIssue').call(value), /Intenta nuevamente/);
});
test('suma líneas del mismo producto y no exige stock para servicios', () => {
  const value = context('2', '3');
  value.convertQuote = () => ({ items: [{ productId: 'p', productName: 'Máquina', quantity: '2', stockInfo: {} }, { productId: 'p', productName: 'Máquina', quantity: '2', stockInfo: {} }] });
  assert.match(method('conversionStockIssue').call(value), /suficientes/);
  value.convertQuote = () => ({ items: [{ productId: 'service', quantity: '10', stockInfo: null }] });
  assert.equal(method('conversionStockIssue').call(value), null);
});
