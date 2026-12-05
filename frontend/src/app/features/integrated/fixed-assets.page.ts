import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { R7Base } from './r7-base';
import { R7PromptComponent } from './r7-prompt.component';
import { R7DialogComponent } from './r7-dialog.component';
import { R7Action, R7Column, R7TableComponent } from './r7-table.component';
import { R7Service, Row } from './r7.service';

type Tab = 'assets' | 'categories' | 'depreciation' | 'reconciliation';

/** Activos fijos (R7): categorías y parámetros definidos por el contador, registro, depreciación mensual, baja o venta y conciliación. */
@Component({
  selector: 'app-fixed-assets',
  imports: [FormsModule, R7PromptComponent, R7TableComponent, R7DialogComponent],
  styleUrls: ['../commercial/commercial-page.shared.scss', '../accounting/accounting.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<header class="page-header"><div><p class="eyebrow">Contabilidad</p><h1>Activos fijos</h1></div></header>
@if (notice()) { <div class="notice notice--ok">{{ notice() }}<button (click)="notice.set(null)">×</button></div> } @if (error()) { <div class="notice notice--error">{{ error() }}<button (click)="error.set(null)">×</button></div> }
<div class="filters">@for (t of tabs; track t.id) { <button class="btn" [class.btn--primary]="tab() === t.id" [class.btn--ghost]="tab() !== t.id" type="button" (click)="go(t.id)">{{ t.label }}</button> }</div>

@if (tab() === 'assets') {
<section class="panel"><div class="panel__head"><h2>Registro de activos</h2>@if (canWrite()) { <button class="btn btn--primary" type="button" (click)="openAsset()">Nuevo activo</button> }</div><div class="panel__body">
  @if (pending().length) { <div class="notice">{{ pending().length }} línea(s) de compra con propósito «activo fijo» pendientes de alta.</div> }
  <app-r7-table [columns]="assetCols" [rows]="assets()" [actions]="assetActions" (action)="onAsset($event)" />
</div></section>
}
@if (tab() === 'categories') {
<section class="panel"><div class="panel__head"><h2>Categorías de activos</h2>@if (canWrite()) { <button class="btn btn--primary" type="button" (click)="openCategory()">Nueva categoría</button> }</div><div class="panel__body"><div class="notice">Cuentas, método y vida útil las define el contador; el sistema no impone tasas contables ni tributarias.</div><app-r7-table [columns]="categoryCols" [rows]="categories()" /></div></section>
}
@if (tab() === 'depreciation') {
<section class="panel"><div class="panel__head"><h2>Depreciación mensual</h2></div><div class="panel__body">
  <div class="filters"><label class="field"><span>Periodo</span><select class="input" [(ngModel)]="periodId" (ngModelChange)="loadPreview()"><option value="">Seleccione</option>@for (p of periods(); track p['id']) { <option [value]="p['id']">{{ p['year'] }}-{{ pad(p['month']) }}</option> }</select></label></div>
  @if (preview(); as p) { <app-r7-table [columns]="previewCols" [rows]="p['lines']" empty="Sin depreciación por registrar en el periodo." /><p>Total: <strong>{{ fmt(p['total']) }}</strong></p>@if (canWrite()) { <button class="btn btn--primary" type="button" (click)="post()" [disabled]="busy() || !p['lines'].length">Registrar depreciación del periodo</button> } }
  <h3>Depreciaciones registradas</h3><app-r7-table [columns]="runCols" [rows]="runs()" [actions]="runActions" (action)="reverse($event.row)" />
</div></section>
}
@if (tab() === 'reconciliation') {
<section class="panel"><div class="panel__head"><h2>Activos fijos vs. Libro Mayor</h2></div><div class="panel__body"><app-r7-table [columns]="recCols" [rows]="rec()" /></div></section>
}

@if (categoryOpen()) { <app-r7-dialog title="Categoría de activos" [busy]="busy()" (closed)="categoryOpen.set(false)" (confirmed)="saveCategory()"><div class="form-grid">
  <label class="field"><span>Código *</span><input class="input" [(ngModel)]="form['code']"></label><label class="field"><span>Nombre *</span><input class="input" [(ngModel)]="form['name']"></label>
  <label class="field"><span>Cuenta del activo *</span><select class="input" [(ngModel)]="form['assetAccountId']"><option value="">Seleccione</option>@for (a of accounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} · {{ a['name'] }}</option> }</select></label>
  <label class="field"><span>Depreciación acumulada *</span><select class="input" [(ngModel)]="form['accumulatedAccountId']"><option value="">Seleccione</option>@for (a of accounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} · {{ a['name'] }}</option> }</select></label>
  <label class="field"><span>Gasto por depreciación *</span><select class="input" [(ngModel)]="form['expenseAccountId']"><option value="">Seleccione</option>@for (a of accounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} · {{ a['name'] }}</option> }</select></label>
  <label class="field"><span>Método por defecto</span><select class="input" [(ngModel)]="form['defaultMethod']"><option [ngValue]="null">Sin definir</option><option value="STRAIGHT_LINE">Línea recta</option><option value="DECLINING_BALANCE">Saldo decreciente</option></select></label>
  <label class="field"><span>Vida útil por defecto (meses)</span><input class="input" type="number" [(ngModel)]="form['defaultUsefulLifeMonths']"></label>
</div></app-r7-dialog> }
@if (assetOpen()) { <app-r7-dialog title="Nuevo activo fijo" [busy]="busy()" (closed)="assetOpen.set(false)" (confirmed)="saveAsset()"><div class="form-grid">
  <label class="field"><span>Código *</span><input class="input" [(ngModel)]="form['code']"></label><label class="field"><span>Descripción *</span><input class="input" [(ngModel)]="form['name']"></label>
  <label class="field"><span>Categoría *</span><select class="input" [(ngModel)]="form['categoryId']" (ngModelChange)="onCategory()"><option value="">Seleccione</option>@for (c of categories(); track c['id']) { <option [value]="c['id']">{{ c['name'] }}</option> }</select></label>
  <label class="field"><span>Compra de origen</span><select class="input" [(ngModel)]="form['purchaseInvoiceLineId']"><option value="">Ninguna (activo existente)</option>@for (p of pending(); track p['lineId']) { <option [value]="p['lineId']">{{ p['invoice'] }} · {{ p['description'] }}</option> }</select></label>
  <label class="field"><span>Fecha de adquisición *</span><input class="input" type="date" [(ngModel)]="form['acquisitionDate']"></label><label class="field"><span>Puesta en uso *</span><input class="input" type="date" [(ngModel)]="form['inServiceDate']"></label>
  <label class="field"><span>Costo de adquisición *</span><input class="input" [(ngModel)]="form['acquisitionCost']"></label><label class="field"><span>Valor residual</span><input class="input" [(ngModel)]="form['residualValue']"></label>
  <label class="field"><span>Vida útil (meses) *</span><input class="input" type="number" [(ngModel)]="form['usefulLifeMonths']"></label>
  <label class="field"><span>Método *</span><select class="input" [(ngModel)]="form['method']"><option value="STRAIGHT_LINE">Línea recta</option><option value="DECLINING_BALANCE">Saldo decreciente</option></select></label>
  @if (form['method'] === 'DECLINING_BALANCE') { <label class="field"><span>Tasa anual (decimal, p. ej. 0.20)</span><input class="input" [(ngModel)]="form['decliningRate']"></label> }
  @if (!form['purchaseInvoiceLineId']) { <label class="field"><span>Activo existente: reconocimiento</span><select class="input" [(ngModel)]="form['openingRecognition']"><option value="LINK_EXISTING">Ya está en el asiento de apertura</option><option value="POST_NEW">Aún no reconocido (genera asiento)</option></select></label><label class="field"><span>Depreciación acumulada inicial</span><input class="input" [(ngModel)]="form['openingAccumulated']"></label> }
</div></app-r7-dialog> }
<app-r7-prompt [config]="prompt()" (submitted)="submitPrompt($event)" (cancelled)="cancelPrompt()" />
`,
})
export class FixedAssetsPage extends R7Base implements OnInit {
  private readonly api = inject(R7Service);
  private readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly tab = signal<Tab>('assets');
  protected readonly tabs: { id: Tab; label: string }[] = [{ id: 'assets', label: 'Activos' }, { id: 'categories', label: 'Categorías' }, { id: 'depreciation', label: 'Depreciación' }, { id: 'reconciliation', label: 'Conciliación' }];
  protected readonly assets = signal<Row[]>([]);
  protected readonly categories = signal<Row[]>([]);
  protected readonly pending = signal<Row[]>([]);
  protected readonly runs = signal<Row[]>([]);
  protected readonly periods = signal<Row[]>([]);
  protected readonly preview = signal<Row | null>(null);
  protected readonly rec = signal<Row[]>([]);
  protected readonly accounts = signal<Row[]>([]);
  protected readonly categoryOpen = signal(false);
  protected readonly assetOpen = signal(false);
  protected form: Row = {};
  protected periodId = '';
  protected readonly assetCols: R7Column[] = [{ key: 'code', label: 'Código' }, { key: 'name', label: 'Descripción' }, { key: 'category', label: 'Categoría' }, { key: 'inServiceDate', label: 'En uso desde' }, { key: 'cost', label: 'Costo', type: 'money' }, { key: 'accumulated', label: 'Dep. acumulada', type: 'money' }, { key: 'netBookValue', label: 'Valor neto', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly assetActions: R7Action[] = [{ id: 'activate', label: 'Activar', show: r => this.canWrite() && r['status'] === 'DRAFT' }, { id: 'dispose', label: 'Baja / venta', show: r => this.canWrite() && r['status'] === 'ACTIVE' }];
  protected readonly categoryCols: R7Column[] = [{ key: 'code', label: 'Código' }, { key: 'name', label: 'Nombre' }, { key: 'accounts', label: 'Activo / Dep. acum. / Gasto' }, { key: 'defaultMethod', label: 'Método', type: 'badge' }, { key: 'defaultUsefulLifeMonths', label: 'Vida útil (meses)', type: 'number' }];
  protected readonly previewCols: R7Column[] = [{ key: 'code', label: 'Activo' }, { key: 'amount', label: 'Depreciación del mes', type: 'money' }];
  protected readonly runCols: R7Column[] = [{ key: 'period', label: 'Periodo' }, { key: 'total', label: 'Total', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly runActions: R7Action[] = [{ id: 'reverse', label: 'Revertir', show: r => this.canWrite() && r['status'] === 'POSTED' }];
  protected readonly recCols: R7Column[] = [{ key: 'category', label: 'Categoría' }, { key: 'auxiliaryCost', label: 'Costo auxiliar', type: 'money' }, { key: 'ledgerCost', label: 'Costo mayor', type: 'money' }, { key: 'costDifference', label: 'Dif. costo', type: 'money' }, { key: 'auxiliaryAccumulated', label: 'Dep. auxiliar', type: 'money' }, { key: 'ledgerAccumulated', label: 'Dep. mayor', type: 'money' }, { key: 'accumulatedDifference', label: 'Dif. dep.', type: 'money' }];

  ngOnInit(): void { this.go('assets'); this.load(this.api.get('accounting/periods'), r => this.periods.set((r as unknown as Row)['data'] ?? r)); }
  protected pad(n: number): string { return String(n).padStart(2, '0'); }
  protected go(t: Tab): void {
    this.tab.set(t); this.error.set(null);
    if (t === 'assets') { this.load(this.api.get('fixed-assets'), r => this.assets.set(r)); this.load(this.api.get('fixed-assets/pending-purchases'), r => this.pending.set(r)); }
    if (t === 'categories' || t === 'assets') this.load(this.api.get('fixed-assets/categories'), r => this.categories.set(r));
    if (t === 'depreciation') this.load(this.api.get('fixed-assets/depreciation'), r => this.runs.set(r));
    if (t === 'reconciliation') this.load(this.api.get<Row>('fixed-assets/reconciliation'), r => this.rec.set(r['rows']));
  }
  protected loadPreview(): void { if (this.periodId) this.load(this.api.get<Row>('fixed-assets/depreciation/preview', { periodId: this.periodId }), r => this.preview.set(r)); }
  protected post(): void { this.run(this.api.post('fixed-assets/depreciation', { periodId: this.periodId }), 'Depreciación registrada.', () => { this.go('depreciation'); this.loadPreview(); }); }
  protected reverse(row: Row): void {
    this.ask({ title: 'Revertir depreciación', message: 'Se revertirá el asiento y la depreciación acumulada de los activos del periodo.', fields: [], confirmLabel: 'Revertir' }, () =>
      this.run(this.api.post(`fixed-assets/depreciation/${row['id']}/reverse`, {}), 'Depreciación revertida.', () => { this.go('depreciation'); this.loadPreview(); }));
  }
  protected openCategory(): void { this.form = { defaultMethod: null }; this.load(this.api.get('accounts'), r => this.accounts.set(r.filter(a => a['status'] === 'ACTIVE'))); this.categoryOpen.set(true); }
  protected saveCategory(): void { const f = this.form; this.run(this.api.put('fixed-assets/categories', { code: f['code'], name: f['name'], assetAccountId: f['assetAccountId'], accumulatedAccountId: f['accumulatedAccountId'], expenseAccountId: f['expenseAccountId'], defaultMethod: f['defaultMethod'], defaultUsefulLifeMonths: f['defaultUsefulLifeMonths'] ? Number(f['defaultUsefulLifeMonths']) : null }), 'Categoría guardada.', () => { this.categoryOpen.set(false); this.go('categories'); }); }
  protected openAsset(): void { this.form = { method: 'STRAIGHT_LINE', purchaseInvoiceLineId: '', openingRecognition: 'LINK_EXISTING', acquisitionDate: new Date().toISOString().slice(0, 10), inServiceDate: new Date().toISOString().slice(0, 10) }; this.assetOpen.set(true); }
  protected onCategory(): void { const c = this.categories().find(x => x['id'] === this.form['categoryId']); if (c?.['defaultMethod']) this.form['method'] = c['defaultMethod']; if (c?.['defaultUsefulLifeMonths']) this.form['usefulLifeMonths'] = c['defaultUsefulLifeMonths']; }
  protected saveAsset(): void {
    const f = this.form; const body: Row = { code: f['code'], name: f['name'], categoryId: f['categoryId'], acquisitionDate: f['acquisitionDate'], inServiceDate: f['inServiceDate'], acquisitionCost: f['acquisitionCost'], usefulLifeMonths: Number(f['usefulLifeMonths']), method: f['method'] };
    for (const k of ['residualValue', 'decliningRate', 'purchaseInvoiceLineId', 'openingAccumulated']) if (f[k]) body[k] = f[k];
    if (!f['purchaseInvoiceLineId']) body['openingRecognition'] = f['openingRecognition'];
    this.run(this.api.post('fixed-assets', body), 'Activo registrado como borrador.', () => { this.assetOpen.set(false); this.go('assets'); });
  }
  protected onAsset(e: { id: string; row: Row }): void {
    const id = e.row['id'] as string;
    if (e.id === 'activate') {
      const activate = (body: Row): void => this.run(this.api.post(`fixed-assets/${id}/activate`, body), 'Activo activado.', () => this.go('assets'));
      if (e.row['openingRecognition'] !== 'POST_NEW') { activate({}); return; }
      this.load(this.api.get('accounts'), accounts => this.ask({
        title: 'Activar activo existente',
        message: 'El activo aún no está reconocido en contabilidad: se generará el asiento con la contrapartida autorizada por el contador.',
        fields: [{ key: 'counterpartAccountId', label: 'Cuenta de contrapartida', type: 'select', required: true, options: accounts.filter((a: Row) => a['status'] === 'ACTIVE').map((a: Row) => ({ value: a['id'], label: `${a['code']} · ${a['name']}` })) }],
        confirmLabel: 'Activar',
      }, v => activate({ counterpartAccountId: v['counterpartAccountId'] })));
    }
    if (e.id === 'dispose') {
      this.load(this.api.get('treasury/accounts'), accounts => this.ask({
        title: 'Baja o venta de activo fijo',
        message: 'Se retira el costo y la depreciación acumulada; la diferencia con el precio se reconoce como ganancia o pérdida.',
        fields: [
          { key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 10 },
          { key: 'salePrice', label: 'Precio de venta (0 si es solo baja)', type: 'number', value: '0' },
          { key: 'settlementAccountId', label: 'Cuenta financiera que recibe el cobro (si hay precio)', type: 'select', options: accounts.filter((a: Row) => a['status'] === 'ACTIVE' && a['currencyCode'] === 'PEN').map((a: Row) => ({ value: a['id'], label: a['code'] })) },
        ],
        confirmLabel: 'Registrar baja',
      }, v => {
        if (Number(v['salePrice']) > 0 && !v['settlementAccountId']) { this.error.set('Indique la cuenta que recibe el cobro de la venta.'); return; }
        this.run(this.api.post(`fixed-assets/${id}/dispose`, { disposalDate: new Date().toISOString().slice(0, 10), reason: v['reason'], salePrice: v['salePrice'] || '0', settlementAccountId: v['settlementAccountId'] || undefined }), 'Activo dado de baja.', () => this.go('assets'));
      }));
    }
  }
}
