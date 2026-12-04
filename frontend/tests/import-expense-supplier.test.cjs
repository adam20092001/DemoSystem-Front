const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.resolve(__dirname, '../src/app/features/imports/imports.page.ts'), 'utf8');
const html = fs.readFileSync(path.resolve(__dirname, '../src/app/features/imports/imports.page.html'), 'utf8');
const parsed = ts.createSourceFile('imports.page.ts', source, ts.ScriptTarget.Latest, true);
function method(name) {
  const declaration = parsed.statements.find(node => ts.isClassDeclaration(node) && node.name.text === 'ImportsPage');
  const member = declaration.members.find(node => node.name?.getText(parsed) === name);
  return new Function(...member.parameters.map(parameter => parameter.name.getText(parsed)), member.body.getText(parsed).slice(1, -1));
}
function signal(initial) { let value = initial; const getter = () => value; getter.set = next => value = next; getter.update = fn => value = fn(value); return getter; }
test('crear proveedor desde gasto lo agrega y selecciona sin borrar otros campos', () => {
  const form = { id: 'expense-draft', supplierId: 'previous', category: 'FREIGHT', expenseDate: '2026-11-28', currencyCode: 'USD', amount: '1250.50', description: 'Flete internacional', purchaseInvoiceLineId: 'invoice-line' };
  const before = { ...form };
  const context = { suppliers: signal([{ id: 'previous', legalName: 'Anterior' }]), expenseForm: form, creatingExpenseSupplier: signal(true) };
  const supplier = { id: 'new', legalName: 'Transportista nuevo' };
  method('expenseSupplierCreated').call(context, supplier);
  assert.equal(context.expenseForm, form);
  assert.deepEqual(form, { ...before, supplierId: 'new' });
  assert.equal(context.suppliers().at(-1), supplier);
  assert.equal(context.creatingExpenseSupplier(), false);
});
test('un resultado repetido no duplica proveedores en el selector', () => {
  const context = { suppliers: signal([{ id: 'new', legalName: 'Antes' }]), expenseForm: {}, creatingExpenseSupplier: signal(true) };
  method('expenseSupplierCreated').call(context, { id: 'new', legalName: 'Nuevo' });
  assert.equal(context.suppliers().length, 1);
  assert.equal(context.suppliers()[0].legalName, 'Nuevo');
});
test('alta de proveedor solo abre desde gasto editable y con permisos', () => {
  for (const [allowed, expenseOpen] of [[false, true], [true, false], [true, true]]) {
    const context = { canChange: () => allowed, expenseFormOpen: () => expenseOpen, creatingExpenseSupplier: signal(false) };
    method('openExpenseSupplier').call(context);
    assert.equal(context.creatingExpenseSupplier(), allowed && expenseOpen);
  }
});
test('reutiliza el alta existente y bloquea el gasto mientras se abre la ventana hija', () => {
  assert.match(html, /<app-suppliers class="nested-editor" \[createOnly\]="true" \(created\)="expenseSupplierCreated\(\$event\)" \(dismissed\)="creatingExpenseSupplier.set\(false\)"/);
  assert.match(html, /\[attr.inert\]="creatingExpenseSupplier\(\) \? '' : null"/);
});
