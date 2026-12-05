import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, Observable, take } from 'rxjs';
import { saveDownload } from '../../core/http/file-download';
import { DateInputComponent } from '../../shared/date-input.component';
import { shortDate, requestErrorMessage } from '../commercial/commercial.util';
import { ChartAccount, JournalReport, LedgerReport, TrialBalance } from './accounting.model';
import { AccountingService } from './accounting.service';
import { displayAccountingAmount, limaDate, rangeIssue } from './accounting-validation';

type ReportTab = 'journal' | 'ledger' | 'trial-balance';
type ReportFilters = { accountingDateFrom: string; accountingDateTo: string; accountId?: string; consolidated?: boolean; excludeClosingEntries?: boolean };

@Component({ selector: 'app-accounting-reports', imports: [DateInputComponent, FormsModule], templateUrl: './accounting-reports.page.html', styleUrls: ['../commercial/commercial-page.shared.scss', './accounting.page.scss'], changeDetection: ChangeDetectionStrategy.OnPush })
export class AccountingReportsPage implements OnInit {
  private readonly api = inject(AccountingService);
  protected readonly tab = signal<ReportTab>('journal');
  protected readonly accounts = signal<ChartAccount[]>([]);
  protected readonly accountsError = signal(false);
  protected readonly journal = signal<JournalReport | null>(null);
  protected readonly ledger = signal<LedgerReport | null>(null);
  protected readonly trial = signal<TrialBalance | null>(null);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly applied = signal<ReportFilters | null>(null);
  protected readonly formatMoney = displayAccountingAmount;
  protected readonly formatDate = shortDate;
  protected dateTo = limaDate();
  protected dateFrom = this.dateTo.slice(0, 7) + '-01';
  protected accountId = '';
  protected consolidated = false;
  protected excludeClosing = false;
  private generation = 0;

  ngOnInit(): void { this.load(); this.loadAccounts(); }
  protected loadAccounts(): void {
    this.accountsError.set(false);
    this.api.allChartAccounts().pipe(take(1)).subscribe({
      next: accounts => this.accounts.set(accounts),
      error: () => this.accountsError.set(true),
    });
  }
  protected switchTab(tab: ReportTab): void {
    if (tab === this.tab()) return;
    this.tab.set(tab);
    this.load();
  }
  protected load(event?: Event): void {
    event?.preventDefault();
    const tab = this.tab();
    const issue = rangeIssue(this.dateFrom, this.dateTo);
    if (issue || tab === 'ledger' && !this.accountId) {
      ++this.generation;
      this.loading.set(false);
      this.clearReports();
      this.applied.set(null);
      this.error.set(issue ?? (event ? 'Selecciona una cuenta para consultar el Mayor.' : null));
      return;
    }
    this.fetch(tab, { accountingDateFrom: this.dateFrom, accountingDateTo: this.dateTo, ...(tab === 'ledger' ? { accountId: this.accountId, ...(this.consolidated ? { consolidated: true } : {}) } : {}), ...(tab !== 'journal' && this.excludeClosing ? { excludeClosingEntries: true } : {}) }, 1);
  }
  protected page(number: number): void {
    const filters = this.applied();
    if (filters && !this.loading()) this.fetch(this.tab(), filters, number);
  }
  private clearReports(): void { this.journal.set(null); this.ledger.set(null); this.trial.set(null); }
  private fetch(tab: ReportTab, filters: ReportFilters, page: number): void {
    const requestId = ++this.generation;
    this.loading.set(true);
    this.error.set(null);
    this.applied.set(null);
    this.clearReports();
    const query = { ...filters, page, limit: 50 };
    const request: Observable<JournalReport | LedgerReport | TrialBalance> = tab === 'journal' ? this.api.journalReport(query) : tab === 'ledger' ? this.api.ledgerReport(query) : this.api.trialBalance(filters);
    request.pipe(take(1), finalize(() => { if (requestId === this.generation) this.loading.set(false); })).subscribe({
      next: value => {
        if (requestId !== this.generation) return;
        if (tab === 'journal') this.journal.set(value as JournalReport);
        else if (tab === 'ledger') this.ledger.set(value as LedgerReport);
        else this.trial.set(value as TrialBalance);
        this.applied.set(filters);
      },
      error: error => { if (requestId === this.generation) this.error.set(requestErrorMessage(error)); },
    });
  }
  protected export(): void {
    const filters = this.applied();
    if (!filters || this.loading() || this.exporting()) return;
    const tab = this.tab();
    this.exporting.set(true);
    this.api.exportReport(tab, filters).pipe(take(1), finalize(() => this.exporting.set(false))).subscribe({
      next: blob => saveDownload(blob, tab + '-' + filters.accountingDateFrom + '-' + filters.accountingDateTo + '.xlsx'),
      error: error => this.error.set(requestErrorMessage(error)),
    });
  }
  protected sourceLabel(source: string): string {
    return ({ SALE: 'Venta', PAYMENT: 'Cobro', PURCHASE: 'Compra', PURCHASE_RECEIPT: 'Recepción', SUPPLIER_PAYMENT: 'Pago a proveedor', MANUAL: 'Asiento manual', COGS: 'Costo de ventas', OPENING: 'Apertura', CLOSING_RESULT: 'Cierre: resultado', CLOSING_TRANSFER: 'Cierre: traslado' } as Record<string, string>)[source] ?? 'Otro';
  }
  protected balanceStatus(value: boolean | null): string {
    return value === null ? 'No aplica' : value ? 'Cuadrado' : 'Descuadrado';
  }
}
