import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize, take } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { saveDownload } from '../../core/http/file-download';
import { DateInputComponent } from '../../shared/date-input.component';
import { dateTime, requestErrorMessage } from '../commercial/commercial.util';
import { CloseChecklist, FiscalYear, OpeningPreview, OpeningStatus, ResultPreview } from './accounting.model';
import { AccountingService } from './accounting.service';
import { displayAccountingAmount, limaDate } from './accounting-validation';

type Pending = { kind: 'close' | 'reopen'; year: FiscalYear } | null;

/** Ejercicios contables (R6): apertura, cierre/reapertura anual y saldos iniciales. */
@Component({
  selector: 'app-fiscal-years',
  imports: [FormsModule, DateInputComponent],
  templateUrl: './fiscal-years.page.html',
  styleUrls: ['../commercial/commercial-page.shared.scss', './accounting.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FiscalYearsPage implements OnInit {
  private readonly api = inject(AccountingService);
  private readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly isAdmin = computed(() => this.auth.role() === 'ADMIN');
  protected readonly years = signal<FiscalYear[]>([]);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly pending = signal<Pending>(null);
  protected readonly checklist = signal<CloseChecklist | null>(null);
  protected readonly preview = signal<ResultPreview | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly opening = signal<OpeningStatus | null>(null);
  protected readonly openingPreview = signal<OpeningPreview | null>(null);
  protected readonly formatMoney = displayAccountingAmount;
  protected newYear: number = Number(limaDate().slice(0, 4)) + 1;
  protected acknowledge = false;
  protected reason = '';
  protected ledgerStart = limaDate().slice(0, 4) + '-01-01';
  protected partialYear = false;
  protected file: File | null = null;

  ngOnInit(): void { this.load(); }
  protected load(): void {
    this.loading.set(true);
    this.api.fiscalYears().pipe(take(1), finalize(() => this.loading.set(false))).subscribe({ next: y => this.years.set(y), error: e => this.error.set(requestErrorMessage(e)) });
    this.api.openingStatus().pipe(take(1)).subscribe({ next: s => this.opening.set(s), error: () => this.opening.set(null) });
  }
  protected formatDateTime(value: string | null): string { return value ? dateTime(value) : '—'; }
  protected closedMonths(year: FiscalYear): number { return year.periods.filter(p => p.status === 'CLOSED').length; }
  protected create(): void {
    if (!Number.isInteger(this.newYear) || this.newYear < 2000 || this.newYear > 2100) { this.error.set('Ingresa un año entre 2000 y 2100.'); return; }
    this.run(this.api.createFiscalYear(this.newYear), 'Ejercicio abierto con sus 12 periodos.');
  }
  protected ask(kind: 'close' | 'reopen', year: FiscalYear): void {
    this.actionError.set(null); this.checklist.set(null); this.preview.set(null); this.acknowledge = false; this.reason = ''; this.pending.set({ kind, year });
    if (kind === 'close') {
      this.api.fiscalYearChecklist(year.id).pipe(take(1)).subscribe({ next: c => this.checklist.set(c), error: e => this.actionError.set(requestErrorMessage(e)) });
      this.api.fiscalYearPreview(year.id).pipe(take(1)).subscribe({ next: p => this.preview.set(p), error: () => undefined });
    }
  }
  protected confirm(): void {
    const action = this.pending();
    if (!action) return;
    if (action.kind === 'close') {
      const c = this.checklist();
      if (!c?.canClose) { this.actionError.set('Resuelva los bloqueantes antes de cerrar el ejercicio.'); return; }
      if (c.warnings.length && !this.acknowledge) { this.actionError.set('Confirme las advertencias para cerrar.'); return; }
      this.run(this.api.closeFiscalYear(action.year.id, this.acknowledge), 'Ejercicio cerrado.');
    } else {
      if (!this.reason.trim()) { this.actionError.set('Ingresa el motivo de la reapertura.'); return; }
      this.run(this.api.reopenFiscalYear(action.year.id, this.reason.trim()), 'Ejercicio reabierto; los asientos de cierre fueron revertidos.');
    }
  }
  protected pick(event: Event): void { this.file = (event.target as HTMLInputElement).files?.[0] ?? null; this.openingPreview.set(null); }
  protected openingTemplate(): void { this.api.openingTemplate().pipe(take(1)).subscribe({ next: b => saveDownload(b, 'plantilla-saldos-iniciales.xlsx'), error: e => this.error.set(requestErrorMessage(e)) }); }
  protected previewOpening(): void {
    if (!this.file) return;
    this.busy.set(true); this.error.set(null);
    this.api.openingPreview(this.file, this.ledgerStart, this.partialYear).pipe(take(1), finalize(() => this.busy.set(false))).subscribe({ next: p => this.openingPreview.set(p), error: e => this.error.set(requestErrorMessage(e)) });
  }
  protected confirmOpening(batchId: string): void { this.run(this.api.openingConfirm(batchId), 'Asiento de apertura contabilizado.', () => this.openingPreview.set(null)); }
  protected revertOpening(): void {
    if (!this.reason.trim()) { this.error.set('Ingresa el motivo para revertir la apertura.'); return; }
    this.run(this.api.openingRevert(this.reason.trim()), 'Apertura revertida.');
  }
  private run(request: Observable<unknown>, message: string, after?: () => void): void {
    this.busy.set(true); this.actionError.set(null); this.error.set(null);
    request.pipe(take(1), finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.pending.set(null); this.notice.set(message); after?.(); this.load(); },
      error: e => { const m = requestErrorMessage(e); if (this.pending()) this.actionError.set(m); else this.error.set(m); },
    });
  }
}
