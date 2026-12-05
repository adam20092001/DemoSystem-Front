import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { R7Base } from './r7-base';
import { R7PromptComponent } from './r7-prompt.component';
import { R7DialogComponent } from './r7-dialog.component';
import { R7Action, R7Column, R7TableComponent } from './r7-table.component';
import { R7Service, Row } from './r7.service';

type Tab = 'aging' | 'statement' | 'advances' | 'adjustments' | 'reconciliation';

/** Cuentas por cobrar (R7): antigüedad por vencimiento, estado de cuenta, anticipos, ajustes comerciales internos y conciliación. */
@Component({
  selector: 'app-receivables-r7',
  imports: [FormsModule, R7PromptComponent, R7TableComponent, R7DialogComponent],
  styleUrls: ['../commercial/commercial-page.shared.scss', '../accounting/accounting.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<header class="page-header"><div><p class="eyebrow">Finanzas</p><h1>Cuentas por cobrar</h1></div></header>
@if (notice()) { <div class="notice notice--ok">{{ notice() }}<button (click)="notice.set(null)">×</button></div> } @if (error()) { <div class="notice notice--error">{{ error() }}<button (click)="error.set(null)">×</button></div> }
<div class="filters">@for (t of tabs; track t.id) { @if (t.show()) { <button class="btn" [class.btn--primary]="tab() === t.id" [class.btn--ghost]="tab() !== t.id" type="button" (click)="go(t.id)">{{ t.label }}</button> } }</div>

@if (tab() === 'aging') {
<section class="panel"><div class="panel__head"><h2>Antigüedad de la deuda</h2><small class="muted">Días vencidos desde el vencimiento de la venta; sin vencimiento definido se usa la fecha de la venta.</small></div><div class="panel__body">
  <div class="filters"><label class="field"><span>Cliente</span><select class="input" [(ngModel)]="customerId" (ngModelChange)="loadAging()"><option value="">Todos</option>@for (c of customers(); track c['id']) { <option [value]="c['id']">{{ c['name'] }}</option> }</select></label><label class="field"><span>Al</span><input class="input" type="date" [(ngModel)]="asOf" (ngModelChange)="loadAging()"></label></div>
  @if (aging()) { <div class="table-wrap"><table class="data-table"><thead><tr><th>No vencido</th><th>1–30</th><th>31–60</th><th>61–90</th><th>Más de 90</th><th>Total</th></tr></thead><tbody><tr><td>{{ fmt(aging()!['totals']['NOT_DUE']) }}</td><td>{{ fmt(aging()!['totals']['D1_30']) }}</td><td>{{ fmt(aging()!['totals']['D31_60']) }}</td><td>{{ fmt(aging()!['totals']['D61_90']) }}</td><td>{{ fmt(aging()!['totals']['D90_PLUS']) }}</td><td><strong>{{ fmt(aging()!['total']) }}</strong></td></tr></tbody></table></div>
  <app-r7-table [columns]="agingCols" [rows]="aging()!['rows']" [actions]="agingActions" (action)="setDueDate($event.row)" empty="Sin deuda pendiente." /> }
</div></section>
}

@if (tab() === 'statement') {
<section class="panel"><div class="panel__head"><h2>Estado de cuenta del cliente</h2></div><div class="panel__body">
  <div class="filters"><label class="field"><span>Cliente</span><select class="input" [(ngModel)]="customerId" (ngModelChange)="loadStatement()"><option value="">Seleccione</option>@for (c of customers(); track c['id']) { <option [value]="c['id']">{{ c['name'] }}</option> }</select></label></div>
  @if (statement()) { <p>Saldo inicial {{ fmt(statement()!['openingBalance']) }} · Saldo final <strong>{{ fmt(statement()!['closingBalance']) }}</strong> · Anticipos disponibles {{ fmt(statement()!['advanceBalance']) }}</p><app-r7-table [columns]="statementCols" [rows]="statement()!['lines']" /> }
</div></section>
}

@if (tab() === 'advances') {
<section class="panel"><div class="panel__head"><h2>Anticipos de clientes</h2><button class="btn btn--primary" type="button" (click)="openAdvance()">Nuevo anticipo</button></div><div class="panel__body">
  <app-r7-table [columns]="advanceCols" [rows]="advances()" [actions]="advanceActions" (action)="onAdvance($event)" />
</div></section>
}

@if (tab() === 'adjustments') {
<section class="panel"><div class="panel__head"><h2>Ajustes comerciales internos</h2><button class="btn btn--primary" type="button" (click)="openAdjustment()">Nuevo ajuste</button></div><div class="panel__body">
  <div class="notice">Documento interno: <strong>no es una nota de crédito electrónica</strong>. No se permiten sobre ventas con comprobante aceptado.</div>
  <app-r7-table [columns]="adjustmentCols" [rows]="adjustments()" [actions]="adjustmentActions" (action)="onAdjustment($event)" />
</div></section>
}

@if (tab() === 'reconciliation') {
<section class="panel"><div class="panel__head"><h2>Cuentas por cobrar vs. Libro Mayor</h2></div><div class="panel__body">
  @if (reconciliation(); as r) { @if (r['configured'] === false) { <div class="notice">{{ r['message'] }}</div> } @else { <p>Cuenta contable: {{ r['ledgerAccount'] }}</p><div class="table-wrap"><table class="data-table"><tbody><tr><td>Auxiliar (saldo de ventas vigentes)</td><td class="number">{{ fmt(r['auxiliary']) }}</td></tr><tr><td>Libro Mayor</td><td class="number">{{ fmt(r['ledger']) }}</td></tr><tr><td><strong>Diferencia</strong></td><td class="number"><strong>{{ fmt(r['difference']) }}</strong></td></tr><tr><td>Asientos manuales sobre la cuenta</td><td class="number">{{ fmt(r['manualEntriesTotal']) }}</td></tr></tbody></table></div>
  <h3>Ventas con diferencia</h3><app-r7-table [columns]="diffCols" [rows]="r['differences']" empty="Sin diferencias por venta." /> } }
</div></section>
}

@if (advanceOpen()) { <app-r7-dialog title="Registrar anticipo de cliente" [busy]="busy()" (closed)="advanceOpen.set(false)" (confirmed)="saveAdvance()"><div class="form-grid">
  <label class="field"><span>Cliente *</span><select class="input" [(ngModel)]="form['customerId']"><option value="">Seleccione</option>@for (c of customers(); track c['id']) { <option [value]="c['id']">{{ c['name'] }}</option> }</select></label>
  <label class="field"><span>Importe (PEN) *</span><input class="input" [(ngModel)]="form['amount']"></label>
  <label class="field"><span>Método *</span><input class="input" [(ngModel)]="form['paymentMethod']" placeholder="CASH, YAPE, TRANSFER…"></label>
  <label class="field"><span>Cuenta financiera (opcional)</span><select class="input" [(ngModel)]="form['financialAccountId']"><option value="">Según fondo / método</option>@for (a of finAccounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} ({{ a['currencyCode'] }})</option> }</select></label>
  @if (usdSelected()) { <label class="field"><span>Importe original USD</span><input class="input" [(ngModel)]="form['originalAmount']"></label><label class="field"><span>Tipo de cambio</span><input class="input" [(ngModel)]="form['exchangeRate']"></label> }
  <label class="field"><span>Referencia</span><input class="input" [(ngModel)]="form['reference']"></label>
  <label class="field"><span>Comprobante fiscal emitido (si el IGV se reconoce al recibir)</span><input class="input" [(ngModel)]="form['fiscalVoucherReference']"></label>
</div><p class="muted">El tratamiento del IGV de los anticipos lo define el contador en Parámetros contables. Sin esa definición el anticipo se bloquea.</p></app-r7-dialog> }

@if (applyOpen()) { <app-r7-dialog title="Aplicar anticipo a una venta" confirmLabel="Aplicar" [busy]="busy()" (closed)="applyOpen.set(false)" (confirmed)="applyAdvance()"><div class="form-grid">
  <label class="field"><span>Venta con saldo *</span><select class="input" [(ngModel)]="form['saleId']"><option value="">Seleccione</option>@for (s of openSales(); track s['saleId']) { <option [value]="s['saleId']">{{ s['number'] }} · {{ s['customer'] }} · saldo {{ fmt(s['balanceDue']) }}</option> }</select></label>
  <label class="field"><span>Importe *</span><input class="input" [(ngModel)]="form['amount']"></label></div></app-r7-dialog> }

@if (adjustmentOpen()) { <app-r7-dialog title="Nuevo ajuste comercial interno" [busy]="busy()" (closed)="adjustmentOpen.set(false)" (confirmed)="saveAdjustment()"><div class="form-grid">
  <label class="field"><span>Venta *</span><select class="input" [(ngModel)]="form['saleId']" (ngModelChange)="loadSaleItems()"><option value="">Seleccione</option>@for (s of sales(); track s['id']) { <option [value]="s['id']">{{ s['number'] }} · {{ s['customerName'] }}</option> }</select></label>
  <label class="field"><span>Tipo</span><select class="input" [(ngModel)]="form['type']"><option value="RETURN">Devolución</option><option value="PRICE_ADJUSTMENT">Ajuste de precio</option></select></label>
  <label class="field span-2"><span>Motivo *</span><input class="input" [(ngModel)]="form['reason']" maxlength="300"></label></div>
  @if (saleItems().length) { <h4>Líneas</h4><div class="table-wrap"><table class="data-table"><thead><tr><th>Producto</th><th class="number">Vendido</th><th>{{ form['type'] === 'RETURN' ? 'Cantidad a devolver' : 'Importe a ajustar' }}</th>@if (form['type'] === 'RETURN') { <th>Reingresa a stock</th> }</tr></thead><tbody>@for (i of saleItems(); track i['id']) { <tr><td>{{ i['productName'] ?? i['descriptionSnapshot'] ?? i['productId'] }}</td><td class="number">{{ i['quantity'] }}</td><td><input class="input" [(ngModel)]="lineInput[i['id']]"></td>@if (form['type'] === 'RETURN') { <td><input type="checkbox" [(ngModel)]="lineStock[i['id']]"></td> }</tr> }</tbody></table></div><p class="muted">Los productos valorizados reingresan al costo con el que salieron (promedio o capas FIFO) y revierten el costo de ventas. Si la venta no registró costo, use una solicitud de ajuste de inventario con su costo.</p> }
</app-r7-dialog> }
<app-r7-prompt [config]="prompt()" (submitted)="submitPrompt($event)" (cancelled)="cancelPrompt()" />
`,
})
export class ReceivablesR7Page extends R7Base implements OnInit {
  private readonly api = inject(R7Service);
  private readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly isManagement = computed(() => this.auth.role() === 'MANAGEMENT');
  protected readonly tab = signal<Tab>('aging');
  protected readonly tabs: { id: Tab; label: string; show: () => boolean }[] = [
    { id: 'aging', label: 'Antigüedad', show: () => true }, { id: 'statement', label: 'Estado de cuenta', show: () => true },
    { id: 'advances', label: 'Anticipos', show: () => true }, { id: 'adjustments', label: 'Ajustes comerciales', show: () => true },
    { id: 'reconciliation', label: 'Conciliación', show: () => this.auth.role() !== 'SELLER' },
  ];
  protected readonly customers = signal<Row[]>([]);
  protected readonly aging = signal<Row | null>(null);
  protected readonly statement = signal<Row | null>(null);
  protected readonly advances = signal<Row[]>([]);
  protected readonly adjustments = signal<Row[]>([]);
  protected readonly reconciliation = signal<Row | null>(null);
  protected readonly finAccounts = signal<Row[]>([]);
  protected readonly openSales = signal<Row[]>([]);
  protected readonly sales = signal<Row[]>([]);
  protected readonly saleItems = signal<Row[]>([]);
  protected readonly advanceOpen = signal(false);
  protected readonly applyOpen = signal(false);
  protected readonly adjustmentOpen = signal(false);
  protected customerId = '';
  protected asOf = '';
  protected form: Row = {};
  protected lineInput: Record<string, string> = {};
  protected lineStock: Record<string, boolean> = {};
  private applyAdvanceId = '';

  protected readonly agingCols: R7Column[] = [{ key: 'number', label: 'Venta' }, { key: 'customer', label: 'Cliente' }, { key: 'dueDate', label: 'Vence' }, { key: 'daysPastDue', label: 'Días vencidos', type: 'number' }, { key: 'bucket', label: 'Tramo', type: 'badge' }, { key: 'balanceDue', label: 'Saldo', type: 'money' }];
  protected readonly agingActions: R7Action[] = [{ id: 'due', label: 'Definir vencimiento' }];
  protected readonly statementCols: R7Column[] = [{ key: 'date', label: 'Fecha' }, { key: 'kind', label: 'Documento', type: 'badge' }, { key: 'reference', label: 'Venta' }, { key: 'debit', label: 'Cargo', type: 'money' }, { key: 'credit', label: 'Abono', type: 'money' }, { key: 'balance', label: 'Saldo', type: 'money' }];
  protected readonly advanceCols: R7Column[] = [{ key: 'number', label: 'N.º' }, { key: 'customer', label: 'Cliente' }, { key: 'receivedAt', label: 'Fecha' }, { key: 'amount', label: 'Importe', type: 'money' }, { key: 'taxMode', label: 'IGV', type: 'badge' }, { key: 'balance', label: 'Saldo', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly advanceActions: R7Action[] = [{ id: 'apply', label: 'Aplicar', show: r => r['status'] === 'CONFIRMED' && Number(r['balance']) > 0 }, { id: 'refund', label: 'Devolver', show: r => this.canWrite() && r['status'] === 'CONFIRMED' && Number(r['balance']) > 0 }, { id: 'cancel', label: 'Anular', show: r => this.canWrite() && r['status'] === 'CONFIRMED' }];
  protected readonly adjustmentCols: R7Column[] = [{ key: 'number', label: 'N.º' }, { key: 'saleNumber', label: 'Venta' }, { key: 'type', label: 'Tipo', type: 'badge' }, { key: 'total', label: 'Total', type: 'money' }, { key: 'appliedToBalance', label: 'Aplicado al saldo', type: 'money' }, { key: 'creditedToCustomer', label: 'Saldo a favor', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }, { key: 'reason', label: 'Motivo' }];
  protected readonly adjustmentActions: R7Action[] = [{ id: 'confirm', label: 'Confirmar', show: r => this.canWrite() && r['status'] === 'DRAFT' }, { id: 'cancel', label: 'Anular', show: r => this.canWrite() && r['status'] !== 'CANCELLED' }];
  protected readonly diffCols: R7Column[] = [{ key: 'number', label: 'Venta' }, { key: 'operational', label: 'Saldo operativo', type: 'money' }, { key: 'ledger', label: 'Mayor', type: 'money' }];

  ngOnInit(): void { this.load(this.api.get<Row>('customers', { limit: 100 }), r => this.customers.set((r['data'] ?? r) as Row[])); this.loadAging(); }
  protected usdSelected(): boolean { return this.finAccounts().find(a => a['id'] === this.form['financialAccountId'])?.['currencyCode'] === 'USD'; }
  protected go(t: Tab): void { this.tab.set(t); this.error.set(null); if (t === 'aging') this.loadAging(); if (t === 'advances') this.loadAdvances(); if (t === 'adjustments') this.loadAdjustments(); if (t === 'reconciliation') this.load(this.api.get<Row>('receivables/reconciliation'), r => this.reconciliation.set(r)); }
  protected loadAging(): void { this.load(this.api.get<Row>('receivables/aging', { customerId: this.customerId, asOf: this.asOf }), r => this.aging.set(r)); }
  protected loadStatement(): void { if (this.customerId) this.load(this.api.get<Row>(`receivables/customers/${this.customerId}/statement`), r => this.statement.set(r)); }
  protected loadAdvances(): void { this.load(this.api.get('receivables/advances'), r => this.advances.set(r)); }
  protected loadAdjustments(): void { this.load(this.api.get('receivables/adjustments'), r => this.adjustments.set(r)); }
  protected setDueDate(row: Row): void {
    this.ask({ title: `Vencimiento de la venta ${row['number']}`, fields: [{ key: 'days', label: 'Plazo de pago en días', type: 'number', required: true }], confirmLabel: 'Definir' }, v =>
      this.run(this.api.patch(`receivables/sales/${row['saleId']}/due-date`, { paymentTermsDays: Number(v['days']) }), 'Vencimiento definido.', () => this.loadAging()));
  }
  protected openAdvance(): void { this.form = { customerId: '', paymentMethod: 'CASH' }; this.load(this.api.get('treasury/accounts'), r => this.finAccounts.set(r.filter(a => a['status'] === 'ACTIVE'))); this.advanceOpen.set(true); }
  protected saveAdvance(): void {
    const body: Row = {}; for (const [k, v] of Object.entries(this.form)) if (v !== '' && v !== undefined) body[k] = v;
    if (this.usdSelected()) body['originalCurrencyCode'] = 'USD';
    this.run(this.api.post('receivables/advances', body), 'Anticipo registrado.', () => { this.advanceOpen.set(false); this.loadAdvances(); });
  }
  protected onAdvance(e: { id: string; row: Row }): void {
    const id = e.row['id'] as string;
    if (e.id === 'apply') { this.applyAdvanceId = id; this.form = { saleId: '', amount: '' }; this.load(this.api.get<Row>('receivables/aging', { customerId: e.row['customerId'] }), r => this.openSales.set(r['rows'])); this.applyOpen.set(true); }
    if (e.id === 'refund') this.ask({ title: 'Devolver saldo del anticipo', fields: [{ key: 'amount', label: 'Importe a devolver', type: 'number', required: true }, { key: 'paymentMethod', label: 'Método de pago (código)', required: true, value: 'CASH' }, { key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 5 }], confirmLabel: 'Devolver' }, v => this.run(this.api.post(`receivables/advances/${id}/refund`, { amount: v['amount'], paymentMethod: v['paymentMethod'], reason: v['reason'] }), 'Anticipo devuelto.', () => this.loadAdvances()));
    if (e.id === 'cancel') this.ask({ title: 'Anular anticipo', fields: [{ key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 10 }], confirmLabel: 'Anular' }, v => this.run(this.api.post(`receivables/advances/${id}/cancel`, { reason: v['reason'] }), 'Anticipo anulado.', () => this.loadAdvances()));
  }
  protected applyAdvance(): void { this.run(this.api.post(`receivables/advances/${this.applyAdvanceId}/apply`, { saleId: this.form['saleId'], amount: this.form['amount'] }), 'Anticipo aplicado a la venta.', () => { this.applyOpen.set(false); this.loadAdvances(); }); }
  protected openAdjustment(): void { this.form = { saleId: '', type: 'RETURN', reason: '' }; this.lineInput = {}; this.lineStock = {}; this.saleItems.set([]); this.load(this.api.get<Row>('sales', { limit: 100 }), r => this.sales.set(((r['data'] ?? r) as Row[]).filter(s => s['status'] === 'ACTIVE'))); this.adjustmentOpen.set(true); }
  protected loadSaleItems(): void { if (this.form['saleId']) this.load(this.api.get<Row>(`sales/${this.form['saleId']}`), r => this.saleItems.set((r['items'] ?? []) as Row[])); }
  protected saveAdjustment(): void {
    const isReturn = this.form['type'] === 'RETURN';
    const lines = this.saleItems().filter(i => this.lineInput[i['id']]).map(i => isReturn ? { saleItemId: i['id'], quantity: this.lineInput[i['id']], returnToStock: !!this.lineStock[i['id']] } : { saleItemId: i['id'], amount: this.lineInput[i['id']] });
    this.run(this.api.post('receivables/adjustments', { saleId: this.form['saleId'], type: this.form['type'], reason: this.form['reason'], lines }), 'Ajuste creado como borrador.', () => { this.adjustmentOpen.set(false); this.loadAdjustments(); });
  }
  protected onAdjustment(e: { id: string; row: Row }): void {
    const id = e.row['id'] as string;
    if (e.id === 'confirm') this.run(this.api.post(`receivables/adjustments/${id}/confirm`), 'Ajuste confirmado.', () => this.loadAdjustments());
    if (e.id === 'cancel') this.ask({ title: 'Anular ajuste comercial', fields: [{ key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 10 }], confirmLabel: 'Anular' }, v => this.run(this.api.post(`receivables/adjustments/${id}/cancel`, { reason: v['reason'] }), 'Ajuste anulado.', () => this.loadAdjustments()));
  }
}
