import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { R7Base } from './r7-base';
import { R7PromptComponent } from './r7-prompt.component';
import { R7Action, R7Column, R7TableComponent } from './r7-table.component';
import { R7Service, Row } from './r7.service';

const CATEGORY_LABELS: Record<string, string> = { FREIGHT: 'Flete', INSURANCE: 'Seguro', CUSTOMS_DUTY: 'Derechos arancelarios', PORT_HANDLING: 'Manipuleo portuario', STORAGE: 'Almacenaje', INLAND_TRANSPORT: 'Transporte interno', OTHER: 'Otros' };

/** Capitalización de costos de importación (R7): políticas por categoría, vista previa, ejecución, reversión y resumen de costo final. */
@Component({
  selector: 'app-import-capitalization',
  imports: [FormsModule, R7PromptComponent, R7TableComponent],
  styleUrls: ['../commercial/commercial-page.shared.scss', '../accounting/accounting.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<header class="page-header"><div><p class="eyebrow">Compras</p><h1>Capitalización de importaciones</h1></div></header>
@if (notice()) { <div class="notice notice--ok">{{ notice() }}<button (click)="notice.set(null)">×</button></div> } @if (error()) { <div class="notice notice--error">{{ error() }}<button (click)="error.set(null)">×</button></div> }

<section class="panel"><div class="panel__head"><h2>Política por categoría de gasto</h2><small class="muted">La define el contador. Sin política, el gasto no se capitaliza. Las facturas de gastos de importación usan el propósito «Costo de importación».</small></div><div class="panel__body"><div class="table-wrap"><table class="data-table"><thead><tr><th>Categoría</th><th>Tratamiento</th></tr></thead><tbody>@for (p of policies(); track p['category']) { <tr><td>{{ label(p['category']) }}</td><td><select class="input" [ngModel]="p['treatment']" (ngModelChange)="setPolicy(p['category'], $event)" [disabled]="!canPolicy()"><option [ngValue]="null">Sin definir</option><option value="CAPITALIZABLE">Capitalizable (costo del inventario)</option><option value="PERIOD_EXPENSE">Gasto del periodo</option><option value="RECOVERABLE_TAX">Impuesto recuperable</option></select></td></tr> }</tbody></table></div></div></section>

<section class="panel" style="margin-top: 16px"><div class="panel__head"><h2>Operación de importación</h2></div><div class="panel__body">
  <div class="filters"><label class="field filter--wide"><span>Operación</span><select class="input" [(ngModel)]="operationId" (ngModelChange)="loadAll()"><option value="">Seleccione</option>@for (o of operations(); track o['id']) { <option [value]="o['id']">{{ o['reference'] }} · {{ o['status'] }}</option> }</select></label></div>
  @if (preview(); as p) {
    <h3>Vista previa</h3>
    <p>A inventario <strong>{{ fmt(p['totals']['toInventory']) }}</strong> · A costo de ventas (regularización de lo ya vendido) <strong>{{ fmt(p['totals']['toCostOfSales']) }}</strong> · A gasto del periodo / impuestos <strong>{{ fmt(p['totals']['toPeriodExpense']) }}</strong> · {{ p['readyCount'] }} listos / {{ p['blockedCount'] }} con condiciones pendientes</p>
    <app-r7-table [columns]="previewCols" [rows]="previewRows()" empty="Sin gastos finalizados con reparto." />
    @if (canExecute()) { <button class="btn btn--primary" type="button" (click)="capitalize()" [disabled]="busy() || !p['readyCount']">Capitalizar costos pendientes</button> }
    <h3>Capitalizaciones registradas</h3><app-r7-table [columns]="capCols" [rows]="caps()" [actions]="capActions" (action)="reverse($event.row)" empty="Sin capitalizaciones." />
    <h3>Costo final y trazabilidad por línea recibida</h3><app-r7-table [columns]="summaryCols" [rows]="summaryLines()" empty="Sin recepciones vinculadas." />
  }
</div></section>
<app-r7-prompt [config]="prompt()" (submitted)="submitPrompt($event)" (cancelled)="cancelPrompt()" />
`,
})
export class ImportCapitalizationPage extends R7Base implements OnInit {
  private readonly api = inject(R7Service);
  private readonly auth = inject(AuthService);
  protected readonly canPolicy = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly canExecute = computed(() => ['ADMIN', 'ACCOUNTANT', 'PURCHASING'].includes(this.auth.role() ?? ''));
  protected readonly policies = signal<Row[]>([]);
  protected readonly operations = signal<Row[]>([]);
  protected readonly preview = signal<Row | null>(null);
  protected readonly caps = signal<Row[]>([]);
  protected readonly summary = signal<Row | null>(null);
  protected operationId = '';
  protected readonly previewRows = computed(() => ((this.preview()?.['rows'] ?? []) as Row[]).map(r => ({ ...r, categoryLabel: CATEGORY_LABELS[r['category']] ?? r['category'], status: r['problems'].length ? r['problems'].join(', ') : r['ready'] ? 'Listo' : 'Sin diferencia' })));
  protected readonly summaryLines = computed(() => ((this.summary()?.['lines'] ?? []) as Row[]));
  protected readonly previewCols: R7Column[] = [{ key: 'categoryLabel', label: 'Categoría' }, { key: 'attributable', label: 'Atribuible', type: 'money' }, { key: 'alreadyCapitalized', label: 'Ya capitalizado', type: 'money' }, { key: 'delta', label: 'Por capitalizar', type: 'money' }, { key: 'toInventory', label: 'A inventario', type: 'money' }, { key: 'toCostOfSales', label: 'A costo de ventas', type: 'money' }, { key: 'toPeriodExpense', label: 'A gasto', type: 'money' }, { key: 'status', label: 'Estado' }];
  protected readonly capCols: R7Column[] = [{ key: 'number', label: 'N.º' }, { key: 'accountingDate', label: 'Fecha' }, { key: 'capitalizedTotal', label: 'A inventario', type: 'money' }, { key: 'regularizedTotal', label: 'A costo de ventas', type: 'money' }, { key: 'periodExpenseTotal', label: 'A gasto', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly capActions: R7Action[] = [{ id: 'reverse', label: 'Revertir', show: r => this.canPolicy() && r['status'] === 'CONFIRMED' }];
  protected readonly summaryCols: R7Column[] = [{ key: 'description', label: 'Producto' }, { key: 'receivedQuantity', label: 'Recibido', type: 'number' }, { key: 'merchandiseCost', label: 'Costo mercadería', type: 'money' }, { key: 'capitalizedToInventory', label: 'Capitalizado', type: 'money' }, { key: 'regularizedToCostOfSales', label: 'A costo de ventas', type: 'money' }, { key: 'periodExpense', label: 'Gasto', type: 'money' }, { key: 'pendingToCapitalize', label: 'Por capitalizar', type: 'money' }, { key: 'finalUnitCost', label: 'Costo unitario final', type: 'money' }];

  ngOnInit(): void { this.load(this.api.get('import-capitalization/policies'), r => this.policies.set(r)); this.load(this.api.get<Row>('import-operations', { limit: 100 }), r => this.operations.set((r['data'] ?? r) as Row[])); }
  protected label(c: string): string { return CATEGORY_LABELS[c] ?? c; }
  protected setPolicy(category: string, treatment: string | null): void { if (treatment) this.run(this.api.put(`import-capitalization/policies/${category}`, { treatment }), 'Política guardada.', () => this.ngOnInit()); }
  protected loadAll(): void {
    if (!this.operationId) { this.preview.set(null); return; }
    this.load(this.api.get<Row>(`import-capitalization/operations/${this.operationId}/preview`), r => this.preview.set(r));
    this.load(this.api.get(`import-capitalization/operations/${this.operationId}`), r => this.caps.set(r));
    this.load(this.api.get<Row>(`import-capitalization/operations/${this.operationId}/cost-summary`), r => this.summary.set(r));
  }
  protected capitalize(): void { this.run(this.api.post(`import-capitalization/operations/${this.operationId}/capitalize`, {}, { 'Idempotency-Key': crypto.randomUUID() }), 'Costos capitalizados.', () => this.loadAll()); }
  protected reverse(row: Row): void {
    this.ask({ title: 'Revertir capitalización', fields: [{ key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 10 }], confirmLabel: 'Revertir' }, v =>
      this.run(this.api.post(`import-capitalization/${row['id']}/reverse`, { reason: v['reason'] }), 'Capitalización revertida.', () => this.loadAll()));
  }
}
