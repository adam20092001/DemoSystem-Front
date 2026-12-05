import { limaDate } from './accounting-validation';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TitleCasePipe } from '@angular/common';
import { finalize, take } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PaginatedResponse } from '../../core/models/paginated-response.model';
import { dateTime, requestErrorMessage } from '../commercial/commercial.util';
import { AccountingPeriod, CloseChecklist } from './accounting.model';
import { AccountingService } from './accounting.service';

@Component({ selector: 'app-accounting-periods', imports: [FormsModule, TitleCasePipe], templateUrl: './accounting-periods.page.html', styleUrls: ['../commercial/commercial-page.shared.scss', './accounting.page.scss'], changeDetection: ChangeDetectionStrategy.OnPush })
export class AccountingPeriodsPage implements OnInit {
  private readonly api = inject(AccountingService); protected readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly result = signal<PaginatedResponse<AccountingPeriod> | null>(null); protected readonly loading = signal(false); protected readonly error = signal<string | null>(null); protected readonly notice = signal<string | null>(null);
  protected year: number | null = null;
  protected status = '';
  private filters: { year: number | null; status: string } = { year: null, status: '' };
  private queryRequest = 0;
  protected createYear: number | null = Number(limaDate().slice(0, 4));
  protected createMonth = Number(limaDate().slice(5, 7));
  protected readonly createOpen = signal(false);
  protected readonly pending = signal<AccountingPeriod | null>(null);
  protected readonly checklist = signal<CloseChecklist | null>(null);
  protected acknowledge = false;
  protected reason = '';
  protected readonly busy = signal(false);
  protected readonly actionError = signal<string | null>(null);
  ngOnInit(): void { this.load(); }
  protected load(page = 1): void {
    const request = ++this.queryRequest;
    this.loading.set(true);
    this.error.set(null);
    this.api.listPeriods({ page, limit: 20, ...this.filters }).pipe(take(1), finalize(() => {
      if (request === this.queryRequest) this.loading.set(false);
    })).subscribe({
      next: value => { if (request === this.queryRequest) this.result.set(value); },
      error: e => { if (request === this.queryRequest) { this.result.set(null); this.error.set(requestErrorMessage(e)); } },
    });
  }
  protected apply(e: Event): void {
    e.preventDefault();
    if (this.year !== null && !this.validYear(this.year)) { this.error.set('Ingresa un año entero entre 2000 y 2100.'); return; }
    this.filters = { year: this.year, status: this.status };
    this.load();
  }
  protected validYear(year: number | null): year is number { return year !== null && Number.isInteger(year) && year >= 2000 && year <= 2100; }
  protected create(): void {
    if (!this.canWrite() || this.busy()) return;
    const year = this.createYear, month = this.createMonth;
    if (!this.validYear(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      this.actionError.set('Elige un mes y un año válido entre 2000 y 2100.'); return;
    }
    this.run(this.api.createPeriod(year, month), 'Periodo abierto.');
  }
  protected askChange(item: AccountingPeriod): void {
    if (!this.canWrite() || this.busy()) return;
    this.actionError.set(null); this.checklist.set(null); this.acknowledge = false; this.reason = ''; this.pending.set(item);
    if (item.status === 'OPEN' && item.month !== 12) {
      this.api.periodChecklist(item.id).pipe(take(1)).subscribe({ next: c => this.checklist.set(c), error: e => this.actionError.set(requestErrorMessage(e)) });
    }
  }
  protected change(): void {
    const item = this.pending();
    if (!item || !this.canWrite() || this.busy()) return;
    if (item.status === 'OPEN') {
      const checklist = this.checklist();
      if (item.month === 12) { this.actionError.set('Diciembre se cierra desde «Ejercicios contables» mediante el cierre anual.'); return; }
      if (!checklist?.canClose) { this.actionError.set('Resuelva los bloqueantes antes de cerrar.'); return; }
      if (checklist.warnings.length && !this.acknowledge) { this.actionError.set('Confirme las advertencias para cerrar.'); return; }
      this.run(this.api.closePeriod(item.id, this.acknowledge), 'Periodo cerrado.');
      return;
    }
    if (!this.reason.trim()) { this.actionError.set('Ingresa el motivo de la reapertura.'); return; }
    this.run(this.api.reopenPeriod(item.id, this.reason.trim()), 'Periodo reabierto.');
  }
  private run(request: import('rxjs').Observable<unknown>, message: string): void {
    this.busy.set(true); this.actionError.set(null);
    request.pipe(take(1), finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.createOpen.set(false); this.pending.set(null); this.notice.set(message); this.load(this.result()?.page ?? 1); },
      error: e => this.actionError.set(requestErrorMessage(e)),
    });
  }
  protected monthName(month: number): string { return new Intl.DateTimeFormat('es-PE', { month: 'long' }).format(new Date(2026, month - 1, 1)); }
  protected formatDateTime(value: string | null): string { return value ? dateTime(value) : '—'; }
}
