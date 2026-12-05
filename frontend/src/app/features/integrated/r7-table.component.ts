import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Row } from './r7.service';

export interface R7Column { key: string; label: string; type?: 'text' | 'money' | 'badge' | 'number'; }
export interface R7Action { id: string; label: string; show?: (row: Row) => boolean; }

/** Tabla genérica con el estilo del sistema: columnas tipadas y acciones por fila. */
@Component({
  selector: 'app-r7-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="table-wrap"><table class="data-table"><thead><tr>@for (c of columns(); track c.key) { <th [class.number]="c.type === 'money' || c.type === 'number'">{{ c.label }}</th> }@if (actions().length) { <th></th> }</tr></thead>
<tbody>@for (r of rows(); track $index) { <tr>@for (c of columns(); track c.key) { <td [class.number]="c.type === 'money' || c.type === 'number'">@if (c.type === 'money') { {{ money(r[c.key]) }} } @else if (c.type === 'badge') { <span class="badge badge--neutral">{{ r[c.key] }}</span> } @else { {{ r[c.key] ?? '—' }} }</td> }
@if (actions().length) { <td><div class="row-actions">@for (a of actions(); track a.id) { @if (!a.show || a.show(r)) { <button class="row-action" type="button" (click)="action.emit({ id: a.id, row: r })">{{ a.label }}</button> } }</div></td> }</tr> } @empty { <tr><td [attr.colspan]="columns().length + (actions().length ? 1 : 0)" class="empty">{{ empty() }}</td></tr> }</tbody></table></div>`,
})
export class R7TableComponent {
  readonly columns = input.required<R7Column[]>();
  readonly rows = input.required<Row[]>();
  readonly actions = input<R7Action[]>([]);
  readonly empty = input('Sin registros.');
  readonly action = output<{ id: string; row: Row }>();
  protected money(v: unknown): string {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
  }
}
