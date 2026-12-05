import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { saveDownload } from '../../core/http/file-download';
import { R7Base } from './r7-base';
import { take } from 'rxjs';
import { requestErrorMessage } from '../commercial/commercial.util';
import { R7PromptComponent } from './r7-prompt.component';
import { R7DialogComponent } from './r7-dialog.component';
import { R7Action, R7Column, R7TableComponent } from './r7-table.component';
import { R7Service, Row } from './r7.service';

type Tab = 'settings' | 'method' | 'unvalued' | 'kardex' | 'openings' | 'adjustments';

/** Valorización de inventario (R7): parámetros, método por producto con candado, kardex valorizado, saldos iniciales y ajustes con aprobación. */
@Component({
  selector: 'app-valuation-r7',
  imports: [FormsModule, R7PromptComponent, R7TableComponent, R7DialogComponent],
  styleUrls: ['../commercial/commercial-page.shared.scss', '../accounting/accounting.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<header class="page-header"><div><p class="eyebrow">Inventario</p><h1>Valorización y costos</h1></div></header>
@if (notice()) { <div class="notice notice--ok">{{ notice() }}<button (click)="notice.set(null)">×</button></div> } @if (error()) { <div class="notice notice--error">{{ error() }}<button (click)="error.set(null)">×</button></div> }
<div class="filters">@for (t of tabs; track t.id) { @if (t.show()) { <button class="btn" [class.btn--primary]="tab() === t.id" [class.btn--ghost]="tab() !== t.id" type="button" (click)="go(t.id)">{{ t.label }}</button> } }</div>

@if (tab() === 'settings') {
<section class="panel"><div class="panel__head"><h2>Parámetros contables</h2></div><div class="panel__body">
  <div class="form-grid">
    <label class="field"><span>Tratamiento del IGV en anticipos de clientes (contador)</span><select class="input" [(ngModel)]="settings['advanceTaxMode']" [disabled]="!canWrite()"><option [ngValue]="null">Sin definir (bloquea anticipos)</option><option value="DEFER_TO_SALE">IGV se reconoce al aplicarse a la venta</option><option value="TAX_ON_RECEIPT">IGV se reconoce al recibir el anticipo (exige comprobante fiscal)</option></select></label>
    <label class="field"><span>Método de valorización por defecto</span><select class="input" [(ngModel)]="settings['defaultValuationMethod']" [disabled]="!canWrite()"><option [ngValue]="null">Sin método por defecto</option><option value="MOVING_WEIGHTED_AVERAGE">Promedio ponderado</option><option value="FIFO">PEPS / FIFO</option></select></label>
    <label class="field"><span>Materialidad (importe máximo de una diferencia justificable)</span><input class="input" [(ngModel)]="settings['materialityAmount']" [disabled]="!canWrite()"></label>
  </div>
  @if (canWrite()) { <button class="btn btn--primary" type="button" (click)="saveSettings()" [disabled]="busy()">Guardar parámetros</button> }
</div></section>
}

@if (tab() === 'method') {
<section class="panel"><div class="panel__head"><h2>Método de valorización por producto</h2><small class="muted">Cambiar el método con historial exige motivo, conciliación previa (stock físico = cantidad valorizada) y no recalcula costos históricos.</small></div><div class="panel__body">
  <div class="filters"><label class="field filter--wide"><span>Producto</span><select class="input" [(ngModel)]="productId"><option value="">Seleccione</option>@for (p of products(); track p['id']) { <option [value]="p['id']">{{ p['sku'] }} · {{ p['name'] }} @if (p['valuationMethod']) { ({{ p['valuationMethod'] === 'FIFO' ? 'FIFO' : 'Promedio' }}) }</option> }</select></label>
  <label class="field"><span>Nuevo método</span><select class="input" [(ngModel)]="newMethod"><option value="MOVING_WEIGHTED_AVERAGE">Promedio ponderado</option><option value="FIFO">PEPS / FIFO</option></select></label><label class="field"><span>Fecha de corte</span><input class="input" type="date" [(ngModel)]="cutDate"></label><label class="field filter--wide"><span>Motivo (si el producto ya tiene historial)</span><input class="input" [(ngModel)]="cutReason"></label>@if (canWrite()) { <div class="filter-actions"><button class="btn btn--primary" type="button" (click)="setMethod()" [disabled]="!productId || busy()">Aplicar</button></div> }</div>
</div></section>
}

@if (tab() === 'unvalued') {
<section class="panel"><div class="panel__head"><h2>Existencias sin valorizar</h2><small class="muted">Nunca se inventa un costo: asigne el costo con un saldo inicial valorizado.</small></div><div class="panel__body"><app-r7-table [columns]="unvaluedCols" [rows]="unvalued()" empty="Todo el stock está valorizado." /></div></section>
}

@if (tab() === 'kardex') {
<section class="panel"><div class="panel__head"><h2>Kardex valorizado</h2></div><div class="panel__body">
  <div class="filters"><label class="field filter--wide"><span>Producto</span><select class="input" [(ngModel)]="productId"><option value="">Seleccione</option>@for (p of products(); track p['id']) { <option [value]="p['id']">{{ p['sku'] }} · {{ p['name'] }}</option> }</select></label><label class="field"><span>Desde</span><input class="input" type="date" [(ngModel)]="from"></label><label class="field"><span>Hasta</span><input class="input" type="date" [(ngModel)]="to"></label><div class="filter-actions"><button class="btn btn--primary" type="button" (click)="loadKardex()" [disabled]="!productId">Consultar</button></div></div>
  @if (kardex()) { <p>Saldo inicial: {{ kardex()!['opening']['quantity'] }} u. / {{ fmt(kardex()!['opening']['value']) }} · Saldo final: <strong>{{ kardex()!['closing']['quantity'] }} u. / {{ fmt(kardex()!['closing']['value']) }}</strong></p><app-r7-table [columns]="kardexCols" [rows]="kardex()!['lines']" /> }
</div></section>
}

@if (tab() === 'openings') {
<section class="panel"><div class="panel__head"><h2>Saldos iniciales valorizados</h2>@if (canWrite()) { <button class="btn btn--primary" type="button" (click)="openOpening()">Nuevo saldo inicial</button> }</div><div class="panel__body">
  <div class="notice">Si el saldo ya está en un asiento de apertura, el documento solo vincula y concilia (no genera otro asiento). Si aún no fue reconocido, genera el asiento con la contrapartida que autorice el contador.</div>
  <app-r7-table [columns]="openingCols" [rows]="openings()" [actions]="openingActions" (action)="confirmOpening($event.row)" />
</div></section>
@if (canWrite()) {
<section class="panel" style="margin-top: 16px"><div class="panel__head"><h2>Carga masiva desde Excel</h2><button class="btn btn--ghost" type="button" (click)="downloadTemplate()">Descargar plantilla</button></div><div class="panel__body">
  <p class="muted">Columnas: sku, ubicacion (opcional, ALMACEN/UBICACION), cantidad y costo_unitario. La carga nunca crea cantidad y se confirma completa o no se aplica. Si el saldo ya está reconocido en la apertura de R6, solo se vincula y concilia (sin nuevo asiento).</p>
  <div class="form-grid">
    <label class="field"><span>Fecha contable *</span><input class="input" type="date" [(ngModel)]="imp['accountingDate']"></label>
    <label class="field"><span>Reconocimiento *</span><select class="input" [(ngModel)]="imp['recognition']"><option value="LINK_EXISTING">Ya reconocido en la apertura (solo vincular)</option><option value="POST_NEW">Aún no reconocido (genera asiento)</option></select></label>
    <label class="field"><span>Cuenta de existencias *</span><select class="input" [(ngModel)]="imp['inventoryAccountId']"><option value="">Seleccione</option>@for (a of accounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} · {{ a['name'] }}</option> }</select></label>
    @if (imp['recognition'] === 'POST_NEW') { <label class="field"><span>Contrapartida autorizada *</span><select class="input" [(ngModel)]="imp['counterpartAccountId']"><option value="">Seleccione</option>@for (a of accounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} · {{ a['name'] }}</option> }</select></label> }
    <label class="field"><span>Archivo (.xlsx o .csv) *</span><input class="input" type="file" accept=".xlsx,.csv" (change)="onImportFile($event)"></label>
  </div>
  <div class="row-actions"><button class="btn btn--ghost" type="button" (click)="previewImport()" [disabled]="!importFile || busy()">Vista previa</button><button class="btn btn--primary" type="button" (click)="confirmImport()" [disabled]="!importPreview()?.['canConfirm'] || busy()">Confirmar carga</button></div>
  @if (importPreview(); as p) {
    <div class="notice" [class.notice--error]="p['errorCount'] > 0">{{ p['rowCount'] }} filas · {{ p['validCount'] }} válidas · {{ p['errorCount'] }} con errores · valor {{ fmt(p['totalValue']) }}@if (p['alreadyImportedAs']) { · <strong>Archivo ya importado como {{ p['alreadyImportedAs'] }}</strong> }</div>
    @if (p['reconciliationWithOpening']; as r) { <p>Conciliación con la apertura: reconocido {{ fmt(r['recognizedInOpeningEntry']) }} · ya vinculado {{ fmt(r['alreadyLinked']) }} · esta carga {{ fmt(r['thisLoad']) }} · saldo restante <strong [class.danger-text]="!r['withinRecognizedBalance']">{{ fmt(r['remainingAfter']) }}</strong></p> }
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Fila</th><th>SKU</th><th>Ubicación</th><th class="number">Cantidad</th><th class="number">Costo unit.</th><th class="number">Valor</th><th>Resultado</th></tr></thead><tbody>@for (r of p['rows']; track r['rowNumber']) { <tr><td>{{ r['rowNumber'] }}</td><td>{{ r['sku'] }}</td><td>{{ r['location'] ?? '—' }}</td><td class="number">{{ r['quantity'] }}</td><td class="number">{{ r['unitCost'] }}</td><td class="number">{{ fmt(r['totalValue']) }}</td><td>@if (r['valid']) { <span class="badge badge--ok">Correcta</span> } @else { <span class="danger-text">{{ r['errors'].join('; ') }}</span> }</td></tr> }</tbody></table></div>
  }
</div></section>
}
}

@if (tab() === 'adjustments') {
<section class="panel"><div class="panel__head"><h2>Ajustes de inventario</h2><button class="btn btn--primary" type="button" (click)="openAdjustment()">Solicitar ajuste</button></div><div class="panel__body"><div class="notice">Almacén solicita; el contador aprueba. La aprobación mueve el stock, valoriza y contabiliza.</div><app-r7-table [columns]="adjustmentCols" [rows]="adjustments()" [actions]="adjustmentActions" (action)="onAdjustment($event)" /></div></section>
}

@if (openingOpen()) { <app-r7-dialog title="Nuevo saldo inicial valorizado" [busy]="busy()" (closed)="openingOpen.set(false)" (confirmed)="saveOpening()"><div class="form-grid">
  <label class="field"><span>Fecha contable *</span><input class="input" type="date" [(ngModel)]="form['accountingDate']"></label>
  <label class="field"><span>Reconocimiento *</span><select class="input" [(ngModel)]="form['recognition']"><option value="LINK_EXISTING">Ya reconocido en el asiento de apertura</option><option value="POST_NEW">Aún no reconocido (genera asiento)</option></select></label>
  <label class="field"><span>Cuenta de existencias *</span><select class="input" [(ngModel)]="form['inventoryAccountId']"><option value="">Seleccione</option>@for (a of accounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} · {{ a['name'] }}</option> }</select></label>
  @if (form['recognition'] === 'POST_NEW') { <label class="field"><span>Contrapartida autorizada *</span><select class="input" [(ngModel)]="form['counterpartAccountId']"><option value="">Seleccione</option>@for (a of accounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} · {{ a['name'] }}</option> }</select></label> }
  <label class="field"><span>Producto *</span><select class="input" [(ngModel)]="form['productId']"><option value="">Seleccione</option>@for (p of products(); track p['id']) { <option [value]="p['id']">{{ p['sku'] }} · {{ p['name'] }}</option> }</select></label>
  <label class="field"><span>Cantidad *</span><input class="input" [(ngModel)]="form['quantity']"></label><label class="field"><span>Costo unitario *</span><input class="input" [(ngModel)]="form['unitCost']"></label>
</div><p class="muted">Un documento por producto en esta pantalla; use varios documentos para cargar más productos. Nunca crea cantidad: solo asigna costo al stock físico aún sin valorizar.</p></app-r7-dialog> }

@if (adjustmentOpen()) { <app-r7-dialog title="Solicitud de ajuste de inventario" [busy]="busy()" (closed)="adjustmentOpen.set(false)" (confirmed)="saveAdjustment()"><div class="form-grid">
  <label class="field"><span>Producto *</span><select class="input" [(ngModel)]="form['productId']"><option value="">Seleccione</option>@for (p of products(); track p['id']) { <option [value]="p['id']">{{ p['sku'] }} · {{ p['name'] }}</option> }</select></label>
  <label class="field"><span>Ubicación *</span><select class="input" [(ngModel)]="form['locationId']"><option value="">Seleccione</option>@for (l of locations(); track l['id']) { <option [value]="l['id']">{{ l['label'] }}</option> }</select></label>
  <label class="field"><span>Sentido</span><select class="input" [(ngModel)]="form['isIncrease']"><option [ngValue]="false">Faltante (salida)</option><option [ngValue]="true">Sobrante (ingreso)</option></select></label>
  <label class="field"><span>Cantidad *</span><input class="input" [(ngModel)]="form['quantity']"></label>
  @if (form['isIncrease']) { <label class="field"><span>Costo unitario declarado</span><input class="input" [(ngModel)]="form['declaredUnitCost']"></label> }
  <label class="field span-2"><span>Motivo * (mínimo 10 caracteres)</span><input class="input" [(ngModel)]="form['reason']" maxlength="300"></label>
</div></app-r7-dialog> }
<app-r7-prompt [config]="prompt()" (submitted)="submitPrompt($event)" (cancelled)="cancelPrompt()" />
`,
})
export class ValuationR7Page extends R7Base implements OnInit {
  private readonly api = inject(R7Service);
  private readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly isWarehouse = computed(() => this.auth.role() === 'WAREHOUSE');
  protected readonly tab = signal<Tab>('adjustments');
  protected readonly tabs: { id: Tab; label: string; show: () => boolean }[] = [
    { id: 'adjustments', label: 'Ajustes de inventario', show: () => true },
    { id: 'settings', label: 'Parámetros', show: () => !this.isWarehouse() }, { id: 'method', label: 'Método por producto', show: () => !this.isWarehouse() },
    { id: 'unvalued', label: 'Sin valorizar', show: () => !this.isWarehouse() }, { id: 'kardex', label: 'Kardex valorizado', show: () => !this.isWarehouse() },
    { id: 'openings', label: 'Saldos iniciales', show: () => !this.isWarehouse() },
  ];
  protected readonly products = signal<Row[]>([]);
  protected readonly accounts = signal<Row[]>([]);
  protected readonly locations = signal<Row[]>([]);
  protected readonly unvalued = signal<Row[]>([]);
  protected readonly kardex = signal<Row | null>(null);
  protected readonly openings = signal<Row[]>([]);
  protected readonly adjustments = signal<Row[]>([]);
  protected readonly openingOpen = signal(false);
  protected readonly importPreview = signal<Row | null>(null);
  protected imp: Row = { recognition: 'LINK_EXISTING', accountingDate: new Date().toISOString().slice(0, 10), inventoryAccountId: '', counterpartAccountId: '' };
  protected importFile: File | null = null;
  protected readonly adjustmentOpen = signal(false);
  protected settings: Row = { advanceTaxMode: null, defaultValuationMethod: null, materialityAmount: '0.00' };
  protected form: Row = {};
  protected productId = '';
  protected newMethod = 'MOVING_WEIGHTED_AVERAGE';
  protected cutDate = '';
  protected cutReason = '';
  protected from = '';
  protected to = '';

  protected readonly unvaluedCols: R7Column[] = [{ key: 'code', label: 'SKU' }, { key: 'name', label: 'Producto' }, { key: 'method', label: 'Método' }, { key: 'stock', label: 'Stock', type: 'number' }, { key: 'valuedQuantity', label: 'Valorizado', type: 'number' }, { key: 'unvaluedQuantity', label: 'Sin valorizar', type: 'number' }];
  protected readonly kardexCols: R7Column[] = [{ key: 'date', label: 'Fecha' }, { key: 'kind', label: 'Evento', type: 'badge' }, { key: 'quantity', label: 'Cantidad', type: 'number' }, { key: 'unitCost', label: 'Costo unit.', type: 'money' }, { key: 'value', label: 'Valor', type: 'money' }, { key: 'balanceQuantity', label: 'Saldo cant.', type: 'number' }, { key: 'balanceValue', label: 'Saldo valor', type: 'money' }, { key: 'balanceUnitCost', label: 'Costo prom.', type: 'money' }];
  protected readonly openingCols: R7Column[] = [{ key: 'number', label: 'N.º' }, { key: 'accountingDate', label: 'Fecha' }, { key: 'recognition', label: 'Reconocimiento', type: 'badge' }, { key: 'lines', label: 'Líneas', type: 'number' }, { key: 'totalValue', label: 'Valor', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly openingActions: R7Action[] = [{ id: 'confirm', label: 'Confirmar', show: r => this.canWrite() && r['status'] === 'DRAFT' }];
  protected readonly adjustmentCols: R7Column[] = [{ key: 'number', label: 'N.º' }, { key: 'productCode', label: 'SKU' }, { key: 'productName', label: 'Producto' }, { key: 'isIncrease', label: 'Ingreso' }, { key: 'quantity', label: 'Cantidad', type: 'number' }, { key: 'reason', label: 'Motivo' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly adjustmentActions: R7Action[] = [{ id: 'approve', label: 'Aprobar', show: r => this.canWrite() && r['status'] === 'REQUESTED' }, { id: 'reject', label: 'Rechazar', show: r => this.canWrite() && r['status'] === 'REQUESTED' }];

  ngOnInit(): void {
    this.load(this.api.get<Row>('products', { limit: 100 }), r => this.products.set(((r['data'] ?? r) as Row[]).filter(p => p['isInventoryTracked'] !== false)));
    this.go(this.isWarehouse() ? 'adjustments' : 'settings');
  }
  protected go(t: Tab): void {
    this.tab.set(t); this.error.set(null);
    if (t === 'settings') this.load(this.api.get<Row>('valuation-admin/settings'), r => (this.settings = { ...r }));
    if (t === 'unvalued') this.load(this.api.get('valuation-admin/unvalued'), r => this.unvalued.set(r));
    if (t === 'openings') { this.load(this.api.get('valuation-admin/openings'), r => this.openings.set(r)); this.load(this.api.get('accounts'), r => this.accounts.set(r.filter((a: Row) => a['status'] === 'ACTIVE'))); }
    if (t === 'adjustments') this.load(this.api.get('valuation-admin/adjustments'), r => this.adjustments.set(r));
  }
  protected saveSettings(): void { this.run(this.api.put('valuation-admin/settings', { advanceTaxMode: this.settings['advanceTaxMode'], defaultValuationMethod: this.settings['defaultValuationMethod'], materialityAmount: String(this.settings['materialityAmount']) }), 'Parámetros guardados.'); }
  protected setMethod(): void { this.run(this.api.patch(`valuation-admin/products/${this.productId}/method`, { method: this.newMethod, effectiveDate: this.cutDate || undefined, reason: this.cutReason || undefined }), 'Método actualizado.', r => { if (r['requiresOpeningValuation']) this.notice.set('Método asignado. El producto tiene stock sin valorizar: registre un saldo inicial valorizado.'); }); }
  protected loadKardex(): void { this.load(this.api.get<Row>(`valuation-admin/products/${this.productId}/kardex`, { from: this.from, to: this.to }), r => this.kardex.set(r)); }
  protected openOpening(): void { this.form = { recognition: 'LINK_EXISTING', accountingDate: new Date().toISOString().slice(0, 10) }; this.load(this.api.get('accounts'), r => this.accounts.set(r.filter(a => a['status'] === 'ACTIVE'))); this.openingOpen.set(true); }
  protected saveOpening(): void {
    const f = this.form;
    this.run(this.api.post('valuation-admin/openings', { accountingDate: f['accountingDate'], recognition: f['recognition'], inventoryAccountId: f['inventoryAccountId'], counterpartAccountId: f['counterpartAccountId'] || undefined, lines: [{ productId: f['productId'], quantity: f['quantity'], unitCost: f['unitCost'] }] }), 'Saldo inicial registrado como borrador.', () => { this.openingOpen.set(false); this.go('openings'); });
  }
  protected downloadTemplate(): void { this.api.download('valuation-admin/openings/template').pipe(take(1)).subscribe({ next: blob => saveDownload(blob, 'plantilla-saldos-iniciales-valorizados.xlsx'), error: e => this.error.set(requestErrorMessage(e)) }); }
  protected onImportFile(ev: Event): void { this.importFile = (ev.target as HTMLInputElement).files?.[0] ?? null; this.importPreview.set(null); }
  private importFields(): Record<string, string> { const f: Record<string, string> = { accountingDate: this.imp['accountingDate'], recognition: this.imp['recognition'], inventoryAccountId: this.imp['inventoryAccountId'] }; if (this.imp['recognition'] === 'POST_NEW') f['counterpartAccountId'] = this.imp['counterpartAccountId']; return f; }
  protected previewImport(): void { if (!this.importFile) return; this.load(this.api.upload<Row>('valuation-admin/openings/import/preview', this.importFile, this.importFields()), r => this.importPreview.set(r)); }
  protected confirmImport(): void {
    const p = this.importPreview(); if (!this.importFile || !p) return;
    this.run(this.api.upload<Row>('valuation-admin/openings/import', this.importFile, { ...this.importFields(), previewHash: p['previewHash'] }), 'Carga confirmada: saldos valorizados registrados sin duplicar contabilidad.', () => { this.importFile = null; this.importPreview.set(null); this.go('openings'); });
  }
  protected confirmOpening(row: Row): void { this.run(this.api.post(`valuation-admin/openings/${row['id']}/confirm`), 'Saldo inicial confirmado.', () => this.go('openings')); }
  protected openAdjustment(): void {
    this.form = { isIncrease: false, locationId: '' };
    this.load(this.api.get('warehouses'), ws => { const out: Row[] = []; for (const w of ws) this.load(this.api.get(`warehouses/${w['id']}/locations`), ls => { for (const l of ls) out.push({ id: l['id'], label: `${w['code']}/${l['code']}` }); this.locations.set([...out]); }); });
    this.adjustmentOpen.set(true);
  }
  protected saveAdjustment(): void {
    const f = this.form;
    this.run(this.api.post('valuation-admin/adjustments', { productId: f['productId'], locationId: f['locationId'], isIncrease: !!f['isIncrease'], quantity: f['quantity'], declaredUnitCost: f['declaredUnitCost'] || undefined, reason: f['reason'] }), 'Solicitud registrada.', () => { this.adjustmentOpen.set(false); this.go('adjustments'); });
  }
  protected onAdjustment(e: { id: string; row: Row }): void {
    if (e.id === 'approve') this.run(this.api.post(`valuation-admin/adjustments/${e.row['id']}/approve`), 'Ajuste aprobado: stock, valorización y asiento registrados.', () => this.go('adjustments'));
    if (e.id === 'reject') this.ask({ title: 'Rechazar solicitud de ajuste', fields: [{ key: 'note', label: 'Motivo del rechazo', type: 'textarea', required: true, minLength: 5 }], confirmLabel: 'Rechazar' }, v => this.run(this.api.post(`valuation-admin/adjustments/${e.row['id']}/reject`, { note: v['note'] }), 'Solicitud rechazada.', () => this.go('adjustments')));
  }
}
