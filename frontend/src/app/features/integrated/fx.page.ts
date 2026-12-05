import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { R7Base } from './r7-base';
import { R7PromptComponent } from './r7-prompt.component';
import { R7Action, R7Column, R7TableComponent } from './r7-table.component';
import { R7Service, Row } from './r7.service';

/** Moneda extranjera (R7): tipos de cambio, revaluación no realizada con reversión, y saldos por moneda. */
@Component({
  selector: 'app-fx',
  imports: [FormsModule, R7PromptComponent, R7TableComponent],
  styleUrls: ['../commercial/commercial-page.shared.scss', '../accounting/accounting.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<header class="page-header"><div><p class="eyebrow">Contabilidad</p><h1>Moneda extranjera</h1></div></header>
@if (notice()) { <div class="notice notice--ok">{{ notice() }}<button (click)="notice.set(null)">×</button></div> } @if (error()) { <div class="notice notice--error">{{ error() }}<button (click)="error.set(null)">×</button></div> }
<section class="panel"><div class="panel__head"><h2>Tipos de cambio</h2><small class="muted">Moneda funcional por 1 unidad de moneda extranjera. Un tipo de cambio usado en una revaluación no se modifica.</small></div><div class="panel__body">
  @if (canWrite()) { <div class="filters"><label class="field"><span>Fecha</span><input class="input" type="date" [(ngModel)]="rateDate"></label><label class="field"><span>Moneda</span><select class="input" [(ngModel)]="rateCurrency"><option value="USD">USD</option></select></label><label class="field"><span>Tipo de cambio</span><input class="input" [(ngModel)]="rateValue" placeholder="3.7500"></label><div class="filter-actions"><button class="btn btn--primary" type="button" (click)="saveRate()" [disabled]="busy()">Registrar</button></div></div> }
  <app-r7-table [columns]="rateCols" [rows]="rates()" />
</div></section>
<section class="panel" style="margin-top: 16px"><div class="panel__head"><h2>Revaluación de partidas monetarias</h2><small class="muted">Cuentas financieras, facturas de proveedor y anticipos en moneda extranjera al cierre del periodo. La diferencia no realizada se reversa al inicio del periodo siguiente.</small></div><div class="panel__body">
  <div class="filters"><label class="field"><span>Periodo</span><select class="input" [(ngModel)]="periodId" (ngModelChange)="loadPreview()"><option value="">Seleccione</option>@for (p of periods(); track p['id']) { <option [value]="p['id']">{{ p['year'] }}-{{ pad(p['month']) }} ({{ p['status'] === 'OPEN' ? 'Abierto' : 'Cerrado' }})</option> }</select></label></div>
  @if (preview(); as p) { @if (p['missingRates'].length) { <div class="notice notice--error">Falta el tipo de cambio de {{ p['missingRates'].join(', ') }} al {{ p['valuationDate'] }}.</div> }
  <app-r7-table [columns]="previewCols" [rows]="p['lines']" empty="Sin partidas en moneda extranjera." /><p>Efecto neto en resultados: <strong>{{ fmt(p['netEffectOnResult']) }}</strong></p>
  @if (canWrite()) { <button class="btn btn--primary" type="button" (click)="post()" [disabled]="!p['canPost'] || busy()">Registrar revaluación al {{ p['valuationDate'] }}</button> } }
  <h3>Revaluaciones registradas</h3><app-r7-table [columns]="runCols" [rows]="runs()" [actions]="runActions" (action)="reverse($event.row)" empty="Sin revaluaciones." />
</div></section>
<section class="panel" style="margin-top: 16px"><div class="panel__head"><h2>Saldos por moneda</h2></div><div class="panel__body"><h3>Tesorería</h3><app-r7-table [columns]="balCols" [rows]="balances()?.['treasury'] ?? []" /><h3>Cuentas por pagar</h3><app-r7-table [columns]="balCols" [rows]="balances()?.['payables'] ?? []" /></div></section>
<app-r7-prompt [config]="prompt()" (submitted)="submitPrompt($event)" (cancelled)="cancelPrompt()" />
`,
})
export class FxPage extends R7Base implements OnInit {
  private readonly api = inject(R7Service);
  private readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly rates = signal<Row[]>([]);
  protected readonly runs = signal<Row[]>([]);
  protected readonly periods = signal<Row[]>([]);
  protected readonly preview = signal<Row | null>(null);
  protected readonly balances = signal<Row | null>(null);
  protected rateDate = new Date().toISOString().slice(0, 10);
  protected rateCurrency = 'USD';
  protected rateValue = '';
  protected periodId = '';
  protected readonly rateCols: R7Column[] = [{ key: 'date', label: 'Fecha' }, { key: 'currencyCode', label: 'Moneda' }, { key: 'rate', label: 'Tipo de cambio' }, { key: 'source', label: 'Fuente' }];
  protected readonly previewCols: R7Column[] = [{ key: 'label', label: 'Partida' }, { key: 'currencyCode', label: 'Moneda' }, { key: 'foreignBalance', label: 'Saldo en moneda ext.', type: 'money' }, { key: 'carryingBase', label: 'Valor en libros', type: 'money' }, { key: 'closingRate', label: 'T.C. de cierre' }, { key: 'revaluedBase', label: 'Valor revaluado', type: 'money' }, { key: 'difference', label: 'Diferencia', type: 'money' }];
  protected readonly runCols: R7Column[] = [{ key: 'period', label: 'Periodo' }, { key: 'valuationDate', label: 'Fecha' }, { key: 'netDifference', label: 'Diferencia neta', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly runActions: R7Action[] = [{ id: 'reverse', label: 'Revertir', show: r => this.canWrite() && r['status'] === 'POSTED' }];
  protected readonly balCols: R7Column[] = [{ key: 'currency', label: 'Moneda' }, { key: 'amount', label: 'Saldo en moneda original', type: 'money' }, { key: 'base', label: 'Equivalente funcional', type: 'money' }];
  ngOnInit(): void { this.reload(); this.load(this.api.get('accounting/periods'), r => this.periods.set((r as unknown as Row)['data'] ?? r)); }
  protected pad(n: number): string { return String(n).padStart(2, '0'); }
  private reload(): void { this.load(this.api.get('fx/rates'), r => this.rates.set(r)); this.load(this.api.get('fx/revaluations'), r => this.runs.set(r)); this.load(this.api.get<Row>('fx/balances'), r => this.balances.set(r)); }
  protected saveRate(): void { this.run(this.api.put('fx/rates', { rateDate: this.rateDate, currencyCode: this.rateCurrency, rate: this.rateValue }), 'Tipo de cambio registrado.', () => this.reload()); }
  protected loadPreview(): void { if (this.periodId) this.load(this.api.get<Row>('fx/revaluations/preview', { periodId: this.periodId }), r => this.preview.set(r)); else this.preview.set(null); }
  protected post(): void { this.run(this.api.post('fx/revaluations', { periodId: this.periodId }), 'Revaluación registrada.', () => { this.reload(); this.loadPreview(); }); }
  protected reverse(row: Row): void {
    this.ask({ title: 'Revertir revaluación', message: 'Se registrará la reversión el primer día del periodo siguiente (el periodo debe existir).', fields: [], confirmLabel: 'Revertir' }, () =>
      this.run(this.api.post(`fx/revaluations/${row['id']}/reverse`, {}), 'Revaluación revertida.', () => this.reload()));
  }
}
