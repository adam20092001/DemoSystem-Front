import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { R7Base } from './r7-base';
import { R7PromptComponent } from './r7-prompt.component';
import { R7Action, R7Column, R7TableComponent } from './r7-table.component';
import { R7Service, Row } from './r7.service';

const LINKS: Record<string, { label: string; route: string }> = {
  RECEIVABLES: { label: 'Ver cuentas por cobrar', route: '/receivables' }, PAYABLES: { label: 'Ver cuentas por pagar', route: '/payables' },
  INVENTORY: { label: 'Ver valorización', route: '/valuation' }, TREASURY: { label: 'Ver tesorería', route: '/treasury' },
  FIXED_ASSETS: { label: 'Ver activos fijos', route: '/fixed-assets' }, IMPORT_COSTS: { label: 'Ver importaciones', route: '/import-capitalization' },
};

/** Centro de conciliaciones (R7): seis controles auxiliar↔mayor, solo lectura; las excepciones se limitan a diferencias no materiales. */
@Component({
  selector: 'app-controls',
  imports: [FormsModule, R7PromptComponent, R7TableComponent],
  styleUrls: ['../commercial/commercial-page.shared.scss', '../accounting/accounting.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<header class="page-header"><div><p class="eyebrow">Contabilidad</p><h1>Conciliaciones y controles</h1></div><button class="btn btn--ghost" type="button" (click)="reload()">Actualizar</button></header>
@if (notice()) { <div class="notice notice--ok">{{ notice() }}<button (click)="notice.set(null)">×</button></div> } @if (error()) { <div class="notice notice--error">{{ error() }}<button (click)="error.set(null)">×</button></div> }
<section class="panel"><div class="panel__head"><h2>Auxiliares vs. Libro Mayor</h2><small class="muted">Nunca se ajusta nada automáticamente. Materialidad vigente: {{ data()?.['materialityAmount'] ?? '0.00' }}. El cierre mensual muestra las diferencias; el anual bloquea las materiales o sin explicación.</small></div><div class="panel__body">
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Control</th><th class="number">Auxiliar</th><th class="number">Mayor</th><th class="number">Diferencia</th><th>Estado</th><th>Nota</th><th></th></tr></thead><tbody>
  @for (c of controls(); track c['control']) { <tr><td><strong>{{ c['label'] }}</strong></td><td class="number">{{ c['auxiliary'] === null ? '—' : fmt(c['auxiliary']) }}</td><td class="number">{{ c['ledger'] === null ? '—' : fmt(c['ledger']) }}</td><td class="number">{{ c['difference'] === null ? '—' : fmt(c['difference']) }}</td><td><span class="badge" [class.badge--ok]="c['status'] === 'OK'" [class.badge--neutral]="c['status'] !== 'OK'">{{ statusLabel(c['status']) }}</span></td><td>{{ c['note'] ?? '' }}</td><td><div class="row-actions"><a class="row-action" [href]="link(c['control']).route">{{ link(c['control']).label }}</a>@if (canWrite() && c['status'] === 'DIFFERENCE') { <button class="row-action" type="button" (click)="justify(c)">Justificar</button> }</div></td></tr> }</tbody></table></div>
</div></section>
<section class="panel" style="margin-top: 16px"><div class="panel__head"><h2>Excepciones justificadas</h2></div><div class="panel__body"><app-r7-table [columns]="exceptionCols" [rows]="exceptions()" empty="Sin excepciones." /></div></section>
<app-r7-prompt [config]="prompt()" (submitted)="submitPrompt($event)" (cancelled)="cancelPrompt()" />
`,
})
export class ControlsPage extends R7Base implements OnInit {
  private readonly api = inject(R7Service);
  private readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly data = signal<Row | null>(null);
  protected readonly controls = computed(() => ((this.data()?.['controls'] ?? []) as Row[]));
  protected readonly exceptions = computed(() => ((this.data()?.['exceptions'] ?? []) as Row[]));
  protected readonly exceptionCols: R7Column[] = [{ key: 'referenceKey', label: 'Control y periodo' }, { key: 'category', label: 'Categoría', type: 'badge' }, { key: 'amount', label: 'Importe', type: 'money' }, { key: 'reason', label: 'Motivo' }, { key: 'createdAt', label: 'Registrada' }];
  protected readonly noActions: R7Action[] = [];
  ngOnInit(): void { this.reload(); }
  protected reload(): void { this.load(this.api.get<Row>('accounting-controls/summary'), r => this.data.set(r)); }
  protected statusLabel(s: string): string { return s === 'OK' ? 'Conciliado' : s === 'DIFFERENCE' ? 'Con diferencia' : 'Sin configurar'; }
  protected link(c: string): { label: string; route: string } { return LINKS[c] ?? { label: 'Ver', route: '/accounting' }; }
  protected justify(c: Row): void {
    this.ask({
      title: 'Justificar diferencia de conciliación',
      message: 'Solo procede para diferencias no materiales. Un motivo genérico no reemplaza la regularización contable.',
      confirmLabel: 'Registrar excepción',
      fields: [
        { key: 'periodKey', label: 'Periodo (AAAA-MM para el cierre mensual, AAAA para el anual)', required: true, value: new Date().toISOString().slice(0, 7) },
        { key: 'category', label: 'Categoría', type: 'select', required: true, options: [{ value: 'TIMING_DIFFERENCE', label: 'Diferencia de oportunidad' }, { value: 'LEGACY_UNASSIGNED', label: 'Histórico sin asignar' }, { value: 'ROUNDING', label: 'Redondeo' }, { value: 'DOCUMENTED_PENDING_ADJUSTMENT', label: 'Ajuste documentado pendiente' }] },
        { key: 'reason', label: 'Origen detallado de la diferencia', type: 'textarea', required: true, minLength: 30 },
      ],
    }, v => this.run(this.api.post('accounting-controls/exceptions', { control: c['control'], periodKey: v['periodKey'], category: v['category'], reason: v['reason'] }), 'Excepción registrada y auditada.', () => this.reload()));
  }
}
