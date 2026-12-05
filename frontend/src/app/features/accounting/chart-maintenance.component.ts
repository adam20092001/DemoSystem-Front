import { ChangeDetectionStrategy, Component, input, output, signal, inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, take } from 'rxjs';
import { saveDownload } from '../../core/http/file-download';
import { requestErrorMessage } from '../commercial/commercial.util';
import { BulkDeactivatePreview, CatalogPreview, CatalogSummary, ChartAccount, ChartImportPreview } from './accounting.model';
import { AccountingService } from './accounting.service';

type Tab = 'import' | 'catalogs' | 'legacy' | 'bulk';

/** Diálogo de mantenimiento del plan de cuentas (R6): importación Excel, catálogos versionados y adecuación de códigos legados. */
@Component({
  selector: 'app-chart-maintenance',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<div class="backdrop"><section class="dialog" role="dialog" aria-modal="true" aria-label="Mantenimiento del plan de cuentas">
  <header class="dialog__head"><div><p class="eyebrow">Plan contable</p><h2>Importar, catálogos y códigos</h2></div><button class="dialog__close" type="button" (click)="closed.emit()" [disabled]="busy()">×</button></header>
  <div class="dialog__body">
    <div class="tabs"><button type="button" class="btn btn--ghost" [class.is-active]="tab() === 'import'" (click)="tab.set('import')">Importar Excel</button><button type="button" class="btn btn--ghost" [class.is-active]="tab() === 'catalogs'" (click)="tab.set('catalogs')">Catálogos</button><button type="button" class="btn btn--ghost" [class.is-active]="tab() === 'legacy'" (click)="tab.set('legacy')">Códigos legados</button><button type="button" class="btn btn--ghost" [class.is-active]="tab() === 'bulk'" (click)="tab.set('bulk')">Desactivación masiva</button></div>
    @if (error()) { <div class="notice notice--error" role="alert">{{ error() }}</div> } @if (message()) { <div class="notice notice--ok">{{ message() }}</div> }

    @if (tab() === 'import') {
      <p>Descargue la plantilla, complétela y cárguela. Primero se muestra una vista previa; nada se escribe hasta confirmar. Los códigos existentes nunca se sobrescriben salvo en modo «actualizar cuentas sin movimiento».</p>
      <div class="filter-actions"><button class="btn btn--ghost" type="button" (click)="template()" [disabled]="busy()">Descargar plantilla</button></div>
      <div class="form-grid"><label class="field"><span>Archivo .xlsx (máx. 2 MB)</span><input class="input" type="file" accept=".xlsx" (change)="pick($event)"></label>
      <label class="field"><span>Modo</span><select class="input" [(ngModel)]="mode"><option value="CREATE_ONLY">Solo crear cuentas nuevas</option><option value="UPDATE_NON_HISTORICAL">Crear y actualizar cuentas sin movimiento</option></select></label></div>
      <div class="filter-actions"><button class="btn btn--primary" type="button" (click)="preview()" [disabled]="busy() || !file">Vista previa</button></div>
      @if (importPreview(); as p) {
        <p><strong>{{ p.counts.create }}</strong> a crear · <strong>{{ p.counts.update }}</strong> a actualizar · <strong>{{ p.counts.skip }}</strong> sin cambios</p>
        @if (p.errors.length) { <div class="table-wrap"><table class="data-table"><thead><tr><th>Fila</th><th>Campo</th><th>Error</th></tr></thead><tbody>@for (e of p.errors; track $index) { <tr><td>{{ e.row }}</td><td>{{ e.field }}</td><td>{{ e.message }}</td></tr> }</tbody></table></div> }
        @else { <button class="btn btn--primary" type="button" (click)="confirmImport(p.batchId!)" [disabled]="busy() || !p.batchId">Confirmar importación</button> }
      }
    }

    @if (tab() === 'catalogs') {
      @if (!catalogs().length) { <p class="empty">No hay catálogos instalables en este despliegue. Los catálogos (por ejemplo el PCGE oficial del MEF) se agregan versionados y con checksum; el sistema nunca los descarga ni los instala automáticamente.</p> }
      @for (c of catalogs(); track c.version) { <div class="panel"><div class="panel__body"><strong>{{ c.version }}</strong> · {{ c.title }}<br><small class="muted">{{ c.resolution }} · {{ c.accountCount }} cuentas · checksum {{ c.checksum.slice(0, 12) }}…</small>
        <div class="filter-actions"><button class="btn btn--ghost" type="button" (click)="previewCatalog(c.version)" [disabled]="busy()">Vista previa</button>@if (catalogPreview()?.version === c.version) { <button class="btn btn--primary" type="button" (click)="installCatalog()" [disabled]="busy()">Instalar</button> }</div></div></div> }
      @if (catalogPreview(); as cp) { <p>{{ cp.toCreate.length }} cuentas nuevas · {{ cp.skipped }} ya existentes · {{ cp.conflicts.length }} conflictos (no se modifican). Las agrupadoras nacen activas; las cuentas que reciben movimiento nacen inactivas hasta que se habiliten.</p> }
    }

    @if (tab() === 'legacy') {
      <p>Cambia el código de cuentas existentes conservando su identidad e historial (se guarda el código anterior). Usted define la correspondencia; el sistema no la asume.</p>
      @for (row of rows(); track $index) { <div class="form-grid"><label class="field"><span>Cuenta</span><select class="input" [(ngModel)]="row.accountId"><option value="">Seleccione</option>@for (a of accounts(); track a.id) { <option [value]="a.id">{{ a.code }} · {{ a.name }}</option> }</select></label><label class="field"><span>Código nuevo</span><input class="input" [(ngModel)]="row.targetCode" maxlength="20"></label></div> }
      <div class="filter-actions"><button class="btn btn--ghost" type="button" (click)="addRow()">Agregar cuenta</button><button class="btn btn--ghost" type="button" (click)="legacyPreview()" [disabled]="busy()">Vista previa</button></div>
      @if (legacyResult(); as r) { @for (c of r.changes; track c.oldCode) { <p>{{ c.oldCode }} → {{ c.newCode }}</p> } @for (e of r.errors; track e) { <p class="muted">{{ e }}</p> }
        @if (!r.errors.length && r.changes.length) { <label class="field"><span>Motivo *</span><input class="input" [(ngModel)]="reason" maxlength="300"></label><button class="btn btn--primary" type="button" (click)="legacyApply()" [disabled]="busy()">Aplicar</button> } }
    }

    @if (tab() === 'bulk') {
      <p>Desactiva en lote las cuentas activas de un origen (por ejemplo, las del catálogo estándar que no usará). Se protegen las cuentas con movimientos o borradores, las claves del motor, los destinos de reclasificación y las jerarquías con subcuentas activas fuera de la selección. Primero se muestra una vista previa.</p>
      <div class="form-grid"><label class="field"><span>Origen</span><select class="input" [(ngModel)]="bulkOrigin"><option value="PCGE_STANDARD">Catálogo estándar (PCGE)</option><option value="COMPANY_IMPORT">Importación de la empresa</option><option value="MANUAL">Manual</option></select></label></div>
      <div class="filter-actions"><button class="btn btn--ghost" type="button" (click)="bulkPreview()" [disabled]="busy()">Vista previa</button></div>
      @if (bulk(); as b) {
        <p><strong>{{ b.eligible.length }}</strong> elegibles · <strong>{{ b.blocked.length }}</strong> protegidas</p>
        @if (b.blocked.length) { <div class="table-wrap"><table class="data-table"><thead><tr><th>Cuenta</th><th>Motivo de protección</th></tr></thead><tbody>@for (x of b.blocked.slice(0, 50); track x.id) { <tr><td>{{ x.code }} · {{ x.name }}</td><td>{{ bulkReason(x.reason) }}</td></tr> }</tbody></table></div> }
        @if (b.eligible.length) { <label class="field"><span>Motivo *</span><input class="input" [(ngModel)]="reason" maxlength="300"></label><button class="btn btn--primary" type="button" (click)="bulkConfirm()" [disabled]="busy()">Desactivar {{ b.eligible.length }} cuentas</button> }
      }
    }
  </div>
  <footer class="dialog__foot"><button class="btn btn--ghost" type="button" (click)="closed.emit()">Cerrar</button></footer>
</section></div>`,
})
export class ChartMaintenanceComponent implements OnInit {
  private readonly api = inject(AccountingService);
  readonly accounts = input<ChartAccount[]>([]);
  readonly closed = output<void>();
  readonly changed = output<void>();
  protected readonly tab = signal<Tab>('import');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly message = signal<string | null>(null);
  protected readonly importPreview = signal<ChartImportPreview | null>(null);
  protected readonly catalogs = signal<CatalogSummary[]>([]);
  protected readonly catalogPreview = signal<CatalogPreview | null>(null);
  protected readonly rows = signal<Array<{ accountId: string; targetCode: string }>>([{ accountId: '', targetCode: '' }]);
  protected readonly legacyResult = signal<{ changes: Array<{ oldCode: string; newCode: string }>; errors: string[] } | null>(null);
  protected file: File | null = null;
  protected mode = 'CREATE_ONLY';
  protected reason = '';
  protected bulkOrigin = 'PCGE_STANDARD';
  protected readonly bulk = signal<BulkDeactivatePreview | null>(null);

  ngOnInit(): void { this.api.catalogs().pipe(take(1)).subscribe({ next: c => this.catalogs.set(c), error: e => this.error.set(requestErrorMessage(e)) }); }
  protected pick(event: Event): void { this.file = (event.target as HTMLInputElement).files?.[0] ?? null; this.importPreview.set(null); }
  protected template(): void { this.run(this.api.chartImportTemplate(), blob => saveDownload(blob, 'plantilla-plan-de-cuentas.xlsx')); }
  protected preview(): void { if (this.file) this.run(this.api.chartImportPreview(this.file, this.mode), p => this.importPreview.set(p)); }
  protected confirmImport(batchId: string): void { this.run(this.api.chartImportConfirm(batchId), r => { this.message.set(`Importación confirmada: ${r.createdCount} creadas, ${r.updatedCount} actualizadas.`); this.importPreview.set(null); this.changed.emit(); }); }
  protected previewCatalog(version: string): void { this.run(this.api.previewCatalog(version), p => this.catalogPreview.set(p)); }
  protected installCatalog(): void { const p = this.catalogPreview(); if (p) this.run(this.api.installCatalog(p.version, p.previewHash), r => { this.message.set(`Catálogo instalado: ${r.createdCount} cuentas creadas.`); this.catalogPreview.set(null); this.changed.emit(); }); }
  protected addRow(): void { this.rows.update(rows => [...rows, { accountId: '', targetCode: '' }]); }
  protected legacyPreview(): void { this.run(this.api.legacyCodesPreview(this.validRows()), r => this.legacyResult.set(r)); }
  protected legacyApply(): void { if (!this.reason.trim()) { this.error.set('Ingresa el motivo.'); return; } this.run(this.api.legacyCodesApply(this.validRows(), this.reason.trim()), r => { this.message.set(`${r.changed} códigos adecuados.`); this.legacyResult.set(null); this.changed.emit(); }); }
  protected bulkPreview(): void { this.run(this.api.bulkDeactivatePreview({ origin: this.bulkOrigin }), p => this.bulk.set(p)); }
  protected bulkConfirm(): void {
    const preview = this.bulk();
    if (!preview) return;
    if (!this.reason.trim()) { this.error.set('Ingresa el motivo.'); return; }
    this.run(this.api.bulkDeactivateConfirm({ origin: this.bulkOrigin }, preview.previewHash, this.reason.trim()), r => { this.message.set(`${r.deactivated} cuentas desactivadas.`); this.bulk.set(null); this.reason = ''; this.changed.emit(); });
  }
  protected bulkReason(code: string): string {
    return ({ HAS_MOVEMENTS: 'Tiene movimientos o borradores', SYSTEM_KEY_ASSIGNED: 'Tiene una asignación del motor contable', REFERENCED_AS_RECLASSIFICATION_TARGET: 'Es destino de reclasificación', HAS_ACTIVE_CHILDREN_OUTSIDE_SELECTION: 'Tiene subcuentas activas que no se desactivan' } as Record<string, string>)[code] ?? code;
  }
  private validRows(): Array<{ accountId: string; targetCode: string }> { return this.rows().filter(r => r.accountId && r.targetCode.trim()); }
  private run<T>(request: import('rxjs').Observable<T>, next: (value: T) => void): void {
    this.busy.set(true); this.error.set(null); this.message.set(null);
    request.pipe(take(1), finalize(() => this.busy.set(false))).subscribe({ next, error: e => this.error.set(requestErrorMessage(e)) });
  }
}
