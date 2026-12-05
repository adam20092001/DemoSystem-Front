import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { R7Base } from './r7-base';
import { R7PromptComponent } from './r7-prompt.component';
import { R7DialogComponent } from './r7-dialog.component';
import { R7Action, R7Column, R7TableComponent } from './r7-table.component';
import { R7Service, Row } from './r7.service';

type Tab = 'returns' | 'terms' | 'advances' | 'adjustments' | 'installments' | 'statement' | 'categories' | 'expenses' | 'reconciliation';

/** Compras y cuentas por pagar (R7): condiciones, cuotas, anticipos, ajustes, gastos, estado de cuenta y conciliación. */
@Component({
  selector: 'app-payables-r7',
  imports: [FormsModule, R7PromptComponent, R7TableComponent, R7DialogComponent],
  styleUrls: ['../commercial/commercial-page.shared.scss', '../accounting/accounting.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<header class="page-header"><div><p class="eyebrow">Compras</p><h1>Pagos, anticipos y gastos</h1></div></header>
@if (notice()) { <div class="notice notice--ok">{{ notice() }}<button (click)="notice.set(null)">×</button></div> } @if (error()) { <div class="notice notice--error">{{ error() }}<button (click)="error.set(null)">×</button></div> }
<div class="filters">@for (t of tabs; track t.id) { <button class="btn" [class.btn--primary]="tab() === t.id" [class.btn--ghost]="tab() !== t.id" type="button" (click)="go(t.id)">{{ t.label }}</button> }</div>

@if (tab() === 'terms') {
<section class="panel"><div class="panel__head"><h2>Condiciones de pago</h2><button class="btn btn--primary" type="button" (click)="openTerm()">Nueva condición</button></div><div class="panel__body"><app-r7-table [columns]="termCols" [rows]="terms()" [actions]="[{ id: 'edit', label: 'Editar' }]" (action)="openTerm($event.row)" /></div></section>
}
@if (tab() === 'categories') {
<section class="panel"><div class="panel__head"><h2>Categorías de gasto</h2>@if (canAccount()) { <button class="btn btn--primary" type="button" (click)="openCategory()">Nueva categoría</button> }</div><div class="panel__body"><div class="notice">La cuenta de la categoría prevalece sobre la clave genérica de gasto operativo en las líneas de factura de compra con propósito «gasto».</div><app-r7-table [columns]="categoryCols" [rows]="categories()" [actions]="canAccount() ? [{ id: 'edit', label: 'Editar' }] : []" (action)="openCategory($event.row)" /></div></section>
}
@if (tab() === 'advances') {
<section class="panel"><div class="panel__head"><h2>Anticipos a proveedores</h2><button class="btn btn--primary" type="button" (click)="openAdvance()">Nuevo anticipo</button></div><div class="panel__body"><app-r7-table [columns]="advanceCols" [rows]="advances()" [actions]="advanceActions" (action)="onAdvance($event)" /></div></section>
}
@if (tab() === 'adjustments') {
<section class="panel"><div class="panel__head"><h2>Ajustes de compra internos</h2><button class="btn btn--primary" type="button" (click)="openAdjustment()">Nuevo descuento recibido</button></div><div class="panel__body"><div class="notice">Documento interno de descuento recibido; el ajuste de IGV crédito fiscal lo regulariza el contador con un asiento manual.</div><app-r7-table [columns]="adjustmentCols" [rows]="adjustments()" [actions]="[{ id: 'cancel', label: 'Anular', show: dynamicConfirmed }]" (action)="onAdjustment($event)" /></div></section>
}
@if (tab() === 'returns') {
<section class="panel"><div class="panel__head"><h2>Devoluciones físicas a proveedores</h2><button class="btn btn--primary" type="button" (click)="openReturn()">Nueva devolución</button></div><div class="panel__body"><div class="notice">La devolución retira stock al costo de la recepción y se asienta en una cuenta de regularización; <strong>no</strong> reduce la deuda ni ajusta el IGV. La regularización con el proveedor es un paso separado, con el importe y el documento que correspondan.</div><app-r7-table [columns]="returnCols" [rows]="returns()" [actions]="returnActions" (action)="onReturn($event)" /></div></section>
}
@if (tab() === 'installments') {
<section class="panel"><div class="panel__head"><h2>Cuotas y pago inmediato</h2></div><div class="panel__body">
  <div class="filters"><label class="field filter--wide"><span>Factura de compra (confirmada)</span><select class="input" [(ngModel)]="invoiceId" (ngModelChange)="loadInstallments()"><option value="">Seleccione</option>@for (i of invoices(); track i['id']) { <option [value]="i['id']">{{ i['documentSeries'] }}-{{ i['documentNumber'] }} · {{ i['supplierName'] ?? i['supplier']?.['legalName'] }} · {{ i['currencyCode'] }} {{ fmt(i['totalAmountOriginal'] ?? i['totalAmount']) }}</option> }</select></label></div>
  @if (invoiceId) { <app-r7-table [columns]="installmentCols" [rows]="installments()" empty="Sin cuotas definidas (pago único)." />
  <h3>Definir cuotas</h3><div class="filters"><label class="field"><span>Cantidad de cuotas</span><input class="input" type="number" min="1" max="24" [(ngModel)]="installmentCount"></label><label class="field"><span>Primer vencimiento</span><input class="input" type="date" [(ngModel)]="firstDue"></label><label class="field"><span>Días entre cuotas</span><input class="input" type="number" [(ngModel)]="installmentDays"></label><div class="filter-actions"><button class="btn btn--primary" type="button" (click)="saveInstallments()" [disabled]="busy()">Generar cuotas iguales</button></div></div>
  <h3>Pago inmediato del saldo (gasto o compra pagada directamente)</h3><div class="filters"><label class="field"><span>Método</span><input class="input" [(ngModel)]="payMethod" placeholder="CASH"></label><label class="field"><span>Cuenta financiera</span><select class="input" [(ngModel)]="payAccountId"><option value="">Según método</option>@for (a of finAccounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} ({{ a['currencyCode'] }})</option> }</select></label><div class="filter-actions"><button class="btn btn--primary" type="button" (click)="payNow()" [disabled]="busy()">Pagar saldo</button></div></div> }
</div></section>
}
@if (tab() === 'statement') {
<section class="panel"><div class="panel__head"><h2>Estado de cuenta del proveedor</h2></div><div class="panel__body">
  <div class="filters"><label class="field"><span>Proveedor</span><select class="input" [(ngModel)]="supplierId" (ngModelChange)="loadStatement()"><option value="">Seleccione</option>@for (s of suppliers(); track s['id']) { <option [value]="s['id']">{{ s['legalName'] }}</option> }</select></label></div>
  @if (statement()) { <p>Saldo adeudado (PEN): <strong>{{ fmt(statement()!['closingBalance']) }}</strong></p><app-r7-table [columns]="statementCols" [rows]="statement()!['lines']" /><h3>Anticipos del proveedor</h3><app-r7-table [columns]="advanceCols" [rows]="statement()!['advances']" /> }
</div></section>
}
@if (tab() === 'expenses') {
<section class="panel"><div class="panel__head"><h2>Gastos por categoría y mes</h2></div><div class="panel__body"><div class="filters"><label class="field"><span>Desde</span><input class="input" type="date" [(ngModel)]="from"></label><label class="field"><span>Hasta</span><input class="input" type="date" [(ngModel)]="to"></label><div class="filter-actions"><button class="btn btn--primary" type="button" (click)="loadExpenses()">Aplicar</button></div></div><app-r7-table [columns]="expenseCols" [rows]="expenses()" /></div></section>
}
@if (tab() === 'reconciliation') {
<section class="panel"><div class="panel__head"><h2>Cuentas por pagar vs. Libro Mayor</h2><small class="muted">Complementa la verificación documental de Cuentas por pagar con una conciliación real del auxiliar contra el mayor.</small></div><div class="panel__body">
  @if (reconciliation(); as r) { @if (r['configured'] === false) { <div class="notice">{{ r['message'] }}</div> } @else { <h3>Obligaciones con proveedores</h3><div class="table-wrap"><table class="data-table"><tbody><tr><td>Auxiliar (saldo en libros de facturas confirmadas)</td><td class="number">{{ fmt(r['payables']['auxiliary']) }}</td></tr><tr><td>Libro Mayor</td><td class="number">{{ fmt(r['payables']['ledger']) }}</td></tr><tr><td><strong>Diferencia</strong></td><td class="number"><strong>{{ fmt(r['payables']['difference']) }}</strong></td></tr><tr><td>Asientos manuales sobre la cuenta</td><td class="number">{{ fmt(r['payables']['manualEntriesTotal']) }}</td></tr><tr><td>Revaluación cambiaria no realizada</td><td class="number">{{ fmt(r['payables']['unrealizedRevaluationTotal']) }}</td></tr><tr><td>Diferencia no explicada</td><td class="number">{{ fmt(r['payables']['explainedDifference']) }}</td></tr></tbody></table></div>
  <h3>Movimiento del mayor por origen</h3><app-r7-table [columns]="sourceCols" [rows]="r['payables']['bySource']" />
  <h3>Anticipos a proveedores</h3><div class="table-wrap"><table class="data-table"><tbody><tr><td>Auxiliar</td><td class="number">{{ fmt(r['advances']['auxiliary']) }}</td></tr><tr><td>Libro Mayor</td><td class="number">{{ fmt(r['advances']['ledger']) }}</td></tr><tr><td><strong>Diferencia</strong></td><td class="number"><strong>{{ fmt(r['advances']['difference']) }}</strong></td></tr></tbody></table></div> } }
</div></section>
}

@if (termOpen()) { <app-r7-dialog title="Condición de pago" [busy]="busy()" (closed)="termOpen.set(false)" (confirmed)="saveTerm()"><div class="form-grid"><label class="field"><span>Código *</span><input class="input" [(ngModel)]="form['code']"></label><label class="field"><span>Nombre *</span><input class="input" [(ngModel)]="form['name']"></label><label class="field"><span>Días *</span><input class="input" type="number" [(ngModel)]="form['days']"></label><label class="checkbox"><input type="checkbox" [(ngModel)]="form['active']">Activa</label></div></app-r7-dialog> }
@if (categoryOpen()) { <app-r7-dialog title="Categoría de gasto" [busy]="busy()" (closed)="categoryOpen.set(false)" (confirmed)="saveCategory()"><div class="form-grid"><label class="field"><span>Código *</span><input class="input" [(ngModel)]="form['code']"></label><label class="field"><span>Nombre *</span><input class="input" [(ngModel)]="form['name']"></label><label class="field"><span>Naturaleza</span><select class="input" [(ngModel)]="form['nature']"><option value="ADMINISTRATIVE">Administrativo</option><option value="COMMERCIAL">Comercial</option><option value="FINANCIAL">Financiero</option></select></label><label class="field"><span>Cuenta de gasto *</span><select class="input" [(ngModel)]="form['accountId']"><option value="">Seleccione</option>@for (a of expenseAccounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} · {{ a['name'] }}</option> }</select></label><label class="checkbox"><input type="checkbox" [(ngModel)]="form['active']">Activa</label></div></app-r7-dialog> }
@if (advanceOpen()) { <app-r7-dialog title="Anticipo a proveedor" [busy]="busy()" (closed)="advanceOpen.set(false)" (confirmed)="saveAdvance()"><div class="form-grid"><label class="field"><span>Proveedor *</span><select class="input" [(ngModel)]="form['supplierId']"><option value="">Seleccione</option>@for (s of suppliers(); track s['id']) { <option [value]="s['id']">{{ s['legalName'] }}</option> }</select></label><label class="field"><span>Importe *</span><input class="input" [(ngModel)]="form['amount']"></label><label class="field"><span>Moneda</span><select class="input" [(ngModel)]="form['currencyCode']"><option value="PEN">PEN</option><option value="USD">USD</option></select></label>@if (form['currencyCode'] === 'USD') { <label class="field"><span>Tipo de cambio *</span><input class="input" [(ngModel)]="form['exchangeRate']"></label> }<label class="field"><span>Método *</span><input class="input" [(ngModel)]="form['paymentMethod']"></label><label class="field"><span>Cuenta financiera</span><select class="input" [(ngModel)]="form['financialAccountId']"><option value="">Según método</option>@for (a of finAccounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} ({{ a['currencyCode'] }})</option> }</select></label></div></app-r7-dialog> }
@if (applyOpen()) { <app-r7-dialog title="Aplicar anticipo a una factura" confirmLabel="Aplicar" [busy]="busy()" (closed)="applyOpen.set(false)" (confirmed)="applyAdvance()"><div class="form-grid"><label class="field"><span>Factura *</span><select class="input" [(ngModel)]="form['purchaseInvoiceId']"><option value="">Seleccione</option>@for (i of invoices(); track i['id']) { <option [value]="i['id']">{{ i['documentSeries'] }}-{{ i['documentNumber'] }} ({{ i['currencyCode'] }})</option> }</select></label><label class="field"><span>Importe *</span><input class="input" [(ngModel)]="form['amount']"></label></div></app-r7-dialog> }
@if (returnOpen()) { <app-r7-dialog title="Nueva devolución a proveedor" [busy]="busy()" (closed)="returnOpen.set(false)" (confirmed)="saveReturn()"><div class="form-grid">
  <label class="field"><span>Factura *</span><select class="input" [(ngModel)]="form['purchaseInvoiceId']" (ngModelChange)="loadReceipts()"><option value="">Seleccione</option>@for (i of invoices(); track i['id']) { <option [value]="i['id']">{{ i['documentSeries'] }}-{{ i['documentNumber'] }} ({{ i['currencyCode'] }})</option> }</select></label>
  <label class="field"><span>Recepción *</span><select class="input" [(ngModel)]="form['purchaseReceiptId']" (ngModelChange)="loadReturnable()"><option value="">Seleccione</option>@for (r of receipts(); track r['id']) { <option [value]="r['id']">{{ r['number'] ?? r['id'] }} · {{ r['status'] }}</option> }</select></label>
  <label class="field span-2"><span>Motivo *</span><input class="input" [(ngModel)]="form['reason']" maxlength="300"></label></div>
  @if (returnable().length) { <div class="table-wrap"><table class="data-table"><thead><tr><th>Línea</th><th class="number">Recibido</th><th class="number">Ya devuelto</th><th class="number">Disponible</th><th>Cantidad a devolver</th></tr></thead><tbody>@for (l of returnable(); track l['purchaseReceiptLineId']) { <tr><td>{{ l['description'] }}</td><td class="number">{{ l['received'] }}</td><td class="number">{{ l['returned'] }}</td><td class="number">{{ l['available'] }}</td><td>@if (l['isProduct']) { <input class="input" [(ngModel)]="returnQty[l['purchaseReceiptLineId']]"> } @else { <span class="muted">No es producto</span> }</td></tr> }</tbody></table></div> }
</app-r7-dialog> }
@if (adjustmentOpen()) { <app-r7-dialog title="Descuento recibido" [busy]="busy()" (closed)="adjustmentOpen.set(false)" (confirmed)="saveAdjustment()"><div class="form-grid"><label class="field"><span>Factura *</span><select class="input" [(ngModel)]="form['purchaseInvoiceId']"><option value="">Seleccione</option>@for (i of invoices(); track i['id']) { <option [value]="i['id']">{{ i['documentSeries'] }}-{{ i['documentNumber'] }} ({{ i['currencyCode'] }})</option> }</select></label><label class="field"><span>Importe *</span><input class="input" [(ngModel)]="form['amount']"></label><label class="field span-2"><span>Motivo *</span><input class="input" [(ngModel)]="form['reason']" maxlength="300"></label></div></app-r7-dialog> }
<app-r7-prompt [config]="prompt()" (submitted)="submitPrompt($event)" (cancelled)="cancelPrompt()" />
`,
})
export class PayablesR7Page extends R7Base implements OnInit {
  private readonly api = inject(R7Service);
  private readonly auth = inject(AuthService);
  protected readonly canAccount = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly tab = signal<Tab>('advances');
  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'advances', label: 'Anticipos' }, { id: 'adjustments', label: 'Ajustes de compra' }, { id: 'returns', label: 'Devoluciones a proveedores' }, { id: 'installments', label: 'Cuotas y pago inmediato' }, { id: 'statement', label: 'Estado de cuenta' },
    { id: 'terms', label: 'Condiciones de pago' }, { id: 'categories', label: 'Categorías de gasto' }, { id: 'expenses', label: 'Gastos' }, { id: 'reconciliation', label: 'Conciliación' },
  ];
  protected readonly terms = signal<Row[]>([]);
  protected readonly categories = signal<Row[]>([]);
  protected readonly advances = signal<Row[]>([]);
  protected readonly adjustments = signal<Row[]>([]);
  protected readonly returns = signal<Row[]>([]);
  protected readonly receipts = signal<Row[]>([]);
  protected readonly returnable = signal<Row[]>([]);
  protected readonly returnOpen = signal(false);
  protected returnQty: Record<string, string> = {};
  protected readonly installments = signal<Row[]>([]);
  protected readonly statement = signal<Row | null>(null);
  protected readonly expenses = signal<Row[]>([]);
  protected readonly reconciliation = signal<Row | null>(null);
  protected readonly suppliers = signal<Row[]>([]);
  protected readonly invoices = signal<Row[]>([]);
  protected readonly finAccounts = signal<Row[]>([]);
  protected readonly expenseAccounts = signal<Row[]>([]);
  protected readonly termOpen = signal(false);
  protected readonly categoryOpen = signal(false);
  protected readonly advanceOpen = signal(false);
  protected readonly applyOpen = signal(false);
  protected readonly adjustmentOpen = signal(false);
  protected form: Row = {};
  protected invoiceId = '';
  protected supplierId = '';
  protected installmentCount = 2;
  protected firstDue = '';
  protected installmentDays = 30;
  protected payMethod = 'CASH';
  protected payAccountId = '';
  protected from = '';
  protected to = '';
  private applyId = '';
  protected readonly dynamicConfirmed = (r: Row): boolean => r['status'] === 'CONFIRMED';

  protected readonly termCols: R7Column[] = [{ key: 'code', label: 'Código' }, { key: 'name', label: 'Nombre' }, { key: 'days', label: 'Días', type: 'number' }, { key: 'active', label: 'Activa' }];
  protected readonly categoryCols: R7Column[] = [{ key: 'code', label: 'Código' }, { key: 'name', label: 'Nombre' }, { key: 'nature', label: 'Naturaleza', type: 'badge' }, { key: 'account', label: 'Cuenta' }, { key: 'active', label: 'Activa' }];
  protected readonly advanceCols: R7Column[] = [{ key: 'number', label: 'N.º' }, { key: 'supplier', label: 'Proveedor' }, { key: 'paidAt', label: 'Fecha' }, { key: 'currencyCode', label: 'Moneda' }, { key: 'amount', label: 'Importe', type: 'money' }, { key: 'balance', label: 'Saldo', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly advanceActions: R7Action[] = [{ id: 'apply', label: 'Aplicar', show: r => r['status'] === 'CONFIRMED' && Number(r['balance']) > 0 }, { id: 'refund', label: 'Devolución', show: r => r['status'] === 'CONFIRMED' && Number(r['balance']) > 0 }, { id: 'cancel', label: 'Anular', show: r => r['status'] === 'CONFIRMED' }];
  protected readonly adjustmentCols: R7Column[] = [{ key: 'number', label: 'N.º' }, { key: 'invoice', label: 'Factura' }, { key: 'total', label: 'Importe', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }, { key: 'reason', label: 'Motivo' }];
  protected readonly returnCols: R7Column[] = [{ key: 'number', label: 'N.º' }, { key: 'invoice', label: 'Factura' }, { key: 'lines', label: 'Líneas', type: 'number' }, { key: 'totalCost', label: 'Costo devuelto', type: 'money' }, { key: 'settledBase', label: 'Regularizado', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }, { key: 'reason', label: 'Motivo' }];
  protected readonly returnActions: R7Action[] = [{ id: 'settle', label: 'Regularizar con proveedor', show: r => r['status'] === 'CONFIRMED' }, { id: 'unsettle', label: 'Anular regularización', show: r => Number(r['settledBase']) > 0 }, { id: 'cancel', label: 'Anular', show: r => r['status'] === 'CONFIRMED' }];
  protected readonly installmentCols: R7Column[] = [{ key: 'number', label: 'Cuota', type: 'number' }, { key: 'dueDate', label: 'Vence' }, { key: 'amount', label: 'Importe', type: 'money' }, { key: 'paid', label: 'Pagado', type: 'money' }, { key: 'pending', label: 'Pendiente', type: 'money' }];
  protected readonly statementCols: R7Column[] = [{ key: 'date', label: 'Fecha' }, { key: 'kind', label: 'Documento', type: 'badge' }, { key: 'reference', label: 'Referencia' }, { key: 'credit', label: 'Cargo (deuda)', type: 'money' }, { key: 'debit', label: 'Abono', type: 'money' }, { key: 'balance', label: 'Saldo', type: 'money' }];
  protected readonly expenseCols: R7Column[] = [{ key: 'month', label: 'Mes' }, { key: 'category', label: 'Categoría' }, { key: 'nature', label: 'Naturaleza', type: 'badge' }, { key: 'total', label: 'Total', type: 'money' }];
  protected readonly sourceCols: R7Column[] = [{ key: 'source', label: 'Origen', type: 'badge' }, { key: 'manual', label: 'Manual sobre cuenta de control' }, { key: 'net', label: 'Movimiento', type: 'money' }];

  ngOnInit(): void {
    this.load(this.api.get<Row>('suppliers', { limit: 100 }), r => this.suppliers.set((r['data'] ?? r) as Row[]));
    this.load(this.api.get<Row>('purchase-invoices', { limit: 100, status: 'CONFIRMED' }), r => this.invoices.set((r['data'] ?? r) as Row[]));
    this.load(this.api.get('payment-methods'), () => undefined);
    this.go('advances');
  }
  protected go(t: Tab): void {
    this.tab.set(t); this.error.set(null);
    if (t === 'terms') this.load(this.api.get('payables/payment-terms'), r => this.terms.set(r));
    if (t === 'categories') this.load(this.api.get('payables/expense-categories'), r => this.categories.set(r));
    if (t === 'advances') this.loadAdvances();
    if (t === 'adjustments') this.loadAdjustments();
    if (t === 'returns') this.loadReturns();
    if (t === 'installments') this.load(this.api.get('treasury/accounts'), r => this.finAccounts.set(r.filter(a => a['status'] === 'ACTIVE')));
    if (t === 'expenses') this.loadExpenses();
    if (t === 'reconciliation') this.load(this.api.get<Row>('payables/ledger-reconciliation'), r => this.reconciliation.set(r));
  }
  protected loadAdvances(): void { this.load(this.api.get('payables/advances'), r => this.advances.set(r)); }
  protected loadReturns(): void { this.load(this.api.get('purchase-returns'), r => this.returns.set(r)); }
  protected openReturn(): void { this.form = { purchaseInvoiceId: '', purchaseReceiptId: '', reason: '' }; this.returnQty = {}; this.receipts.set([]); this.returnable.set([]); this.returnOpen.set(true); }
  protected loadReceipts(): void { this.receipts.set([]); this.returnable.set([]); if (this.form['purchaseInvoiceId']) this.load(this.api.get(`purchase-invoices/${this.form['purchaseInvoiceId']}/receipts`), r => this.receipts.set((r as Row)['data'] ?? r)); }
  protected loadReturnable(): void { this.returnable.set([]); if (this.form['purchaseReceiptId']) this.load(this.api.get(`purchase-returns/receipts/${this.form['purchaseReceiptId']}/lines`), r => this.returnable.set(r)); }
  protected saveReturn(): void {
    const lines = this.returnable().filter(l => this.returnQty[l['purchaseReceiptLineId']]).map(l => ({ purchaseReceiptLineId: l['purchaseReceiptLineId'], quantity: this.returnQty[l['purchaseReceiptLineId']] }));
    if (!lines.length) { this.error.set('Indique la cantidad a devolver de al menos una línea.'); return; }
    this.run(this.api.post('purchase-returns', { purchaseReceiptId: this.form['purchaseReceiptId'], reason: this.form['reason'], lines }, { 'Idempotency-Key': crypto.randomUUID() }), 'Devolución registrada: stock, valorización y asiento actualizados.', () => { this.returnOpen.set(false); this.loadReturns(); });
  }
  protected onReturn(e: { id: string; row: Row }): void {
    const id = e.row['id'] as string;
    if (e.id === 'cancel') this.ask({ title: `Anular devolución ${e.row['number']}`, fields: [{ key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 10 }], confirmLabel: 'Anular' }, v => this.run(this.api.post(`purchase-returns/${id}/cancel`, { reason: v['reason'] }), 'Devolución anulada.', () => this.loadReturns()));
    if (e.id === 'settle') this.ask({ title: `Regularizar ${e.row['number']} con el proveedor`, message: 'Reduce la obligación de la factura. El importe (y el IGV que corresponda según el documento del proveedor) lo define usted; el sistema no ajusta el crédito fiscal.', fields: [{ key: 'amount', label: 'Importe a regularizar (moneda de la factura)', type: 'number', required: true }, { key: 'reason', label: 'Referencia del documento del proveedor' }], confirmLabel: 'Regularizar' }, v => this.run(this.api.post(`purchase-returns/${id}/settle`, { amount: v['amount'], reason: v['reason'] || undefined }), 'Regularización registrada.', () => this.loadReturns()));
    if (e.id === 'unsettle') this.ask({ title: 'Anular regularización', fields: [{ key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 10 }], confirmLabel: 'Anular' }, v => this.run(this.api.post(`purchase-returns/settlements/${(e.row['settlementIds'] as string[])[0]}/cancel`, { reason: v['reason'] }), 'Regularización anulada.', () => this.loadReturns()));
  }
  protected loadAdjustments(): void { this.load(this.api.get('payables/adjustments'), r => this.adjustments.set(r)); }
  protected loadExpenses(): void { this.load(this.api.get<Row>('payables/expense-report', { from: this.from, to: this.to }), r => this.expenses.set(r['rows'])); }
  protected loadStatement(): void { if (this.supplierId) this.load(this.api.get<Row>(`payables/suppliers/${this.supplierId}/statement`), r => this.statement.set(r)); }
  protected loadInstallments(): void { if (this.invoiceId) this.load(this.api.get(`payables/invoices/${this.invoiceId}/installments`), r => this.installments.set(r)); }
  protected openTerm(row?: Row): void { this.form = row ? { ...row } : { active: true, days: 30 }; this.termOpen.set(true); }
  protected saveTerm(): void { this.run(this.api.put('payables/payment-terms', { id: this.form['id'], code: this.form['code'], name: this.form['name'], days: Number(this.form['days']), active: !!this.form['active'] }), 'Condición guardada.', () => { this.termOpen.set(false); this.go('terms'); }); }
  protected openCategory(row?: Row): void { this.form = row ? { ...row } : { active: true, nature: 'ADMINISTRATIVE', accountId: '' }; this.load(this.api.get('accounts'), r => this.expenseAccounts.set(r.filter(a => ['EXPENSE', 'COST'].includes(a['type']) && a['status'] === 'ACTIVE'))); this.categoryOpen.set(true); }
  protected saveCategory(): void { this.run(this.api.put('payables/expense-categories', { id: this.form['id'], code: this.form['code'], name: this.form['name'], nature: this.form['nature'], accountId: this.form['accountId'], active: !!this.form['active'] }), 'Categoría guardada.', () => { this.categoryOpen.set(false); this.go('categories'); }); }
  protected openAdvance(): void { this.form = { supplierId: '', currencyCode: 'PEN', paymentMethod: 'CASH' }; this.load(this.api.get('treasury/accounts'), r => this.finAccounts.set(r.filter(a => a['status'] === 'ACTIVE'))); this.advanceOpen.set(true); }
  protected saveAdvance(): void { const body: Row = {}; for (const [k, v] of Object.entries(this.form)) if (v !== '' && v !== undefined) body[k] = v; this.run(this.api.post('payables/advances', body), 'Anticipo registrado.', () => { this.advanceOpen.set(false); this.loadAdvances(); }); }
  protected onAdvance(e: { id: string; row: Row }): void {
    const id = e.row['id'] as string;
    if (e.id === 'apply') { this.applyId = id; this.form = { purchaseInvoiceId: '', amount: '' }; this.applyOpen.set(true); }
    if (e.id === 'refund') this.ask({ title: 'Devolución del anticipo por el proveedor', fields: [{ key: 'amount', label: 'Importe devuelto', type: 'number', required: true }, { key: 'paymentMethod', label: 'Método de cobro (código)', required: true, value: 'CASH' }, { key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 5 }], confirmLabel: 'Registrar' }, v => this.run(this.api.post(`payables/advances/${id}/refund`, { amount: v['amount'], paymentMethod: v['paymentMethod'], reason: v['reason'] }), 'Devolución registrada.', () => this.loadAdvances()));
    if (e.id === 'cancel') this.ask({ title: 'Anular anticipo', fields: [{ key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 10 }], confirmLabel: 'Anular' }, v => this.run(this.api.post(`payables/advances/${id}/cancel`, { reason: v['reason'] }), 'Anticipo anulado.', () => this.loadAdvances()));
  }
  protected applyAdvance(): void { this.run(this.api.post(`payables/advances/${this.applyId}/apply`, { purchaseInvoiceId: this.form['purchaseInvoiceId'], amount: this.form['amount'] }), 'Anticipo aplicado.', () => { this.applyOpen.set(false); this.loadAdvances(); }); }
  protected openAdjustment(): void { this.form = { purchaseInvoiceId: '', amount: '', reason: '' }; this.adjustmentOpen.set(true); }
  protected saveAdjustment(): void { this.run(this.api.post('payables/adjustments', this.form), 'Ajuste registrado.', () => { this.adjustmentOpen.set(false); this.loadAdjustments(); }); }
  protected onAdjustment(e: { id: string; row: Row }): void { this.ask({ title: 'Anular ajuste de compra', fields: [{ key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 10 }], confirmLabel: 'Anular' }, v => this.run(this.api.post(`payables/adjustments/${e.row['id']}/cancel`, { reason: v['reason'] }), 'Ajuste anulado.', () => this.loadAdjustments())); }
  protected saveInstallments(): void {
    const inv = this.invoices().find(i => i['id'] === this.invoiceId);
    const total = Number(inv?.['totalAmountOriginal'] ?? inv?.['totalAmount'] ?? 0);
    if (!this.firstDue || total <= 0 || this.installmentCount < 1) { this.error.set('Indique primer vencimiento y cantidad de cuotas.'); return; }
    const each = Math.floor((total / this.installmentCount) * 100) / 100;
    const list: Row[] = [];
    for (let i = 0; i < this.installmentCount; i += 1) {
      const d = new Date(`${this.firstDue}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + i * this.installmentDays);
      list.push({ dueDate: d.toISOString().slice(0, 10), amount: (i === this.installmentCount - 1 ? total - each * (this.installmentCount - 1) : each).toFixed(2) });
    }
    this.run(this.api.put(`payables/invoices/${this.invoiceId}/installments`, { installments: list }), 'Cuotas definidas.', () => this.loadInstallments());
  }
  protected payNow(): void { this.run(this.api.post(`payables/invoices/${this.invoiceId}/pay-immediately`, { method: this.payMethod, financialAccountId: this.payAccountId || undefined }), 'Pago registrado.', () => this.loadInstallments()); }
}
