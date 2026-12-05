import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize, take } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { saveDownload } from '../../core/http/file-download';
import { DateInputComponent } from '../../shared/date-input.component';
import { requestErrorMessage } from '../commercial/commercial.util';
import { AccountingSettings, BalanceSheetResponse, CashFlowResponse, EquityChangesResponse, IncomeStatementResponse, IncompleteReason, STATEMENT_SECTIONS, StatementMeta } from './accounting.model';
import { AccountingService } from './accounting.service';
import { displayAccountingAmount, limaDate, rangeIssue } from './accounting-validation';

type Tab = 'balance-sheet' | 'income-statement' | 'cash-flow' | 'equity-changes';
const SECTION_LABELS = Object.fromEntries(STATEMENT_SECTIONS.map(s => [s.value, s.label])) as Record<string, string>;
const CATEGORY_LABELS: Record<string, string> = { OPERATING: 'Actividades de operación', INVESTING: 'Actividades de inversión', FINANCING: 'Actividades de financiamiento' };
const COLUMN_LABELS: Record<string, string> = { EQUITY_CAPITAL: 'Capital', EQUITY_RESERVES: 'Reservas', EQUITY_RETAINED: 'Resultados acumulados', EQUITY_OTHER: 'Otros', RESULT: 'Resultado del ejercicio' };

/** Estados financieros de gestión (R6): situación financiera, resultados, flujo de efectivo y cambios en el patrimonio. */
@Component({
  selector: 'app-financial-statements',
  imports: [FormsModule, DateInputComponent],
  templateUrl: './financial-statements.page.html',
  styleUrls: ['../commercial/commercial-page.shared.scss', './accounting.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinancialStatementsPage implements OnInit {
  private readonly api = inject(AccountingService);
  private readonly auth = inject(AuthService);
  protected readonly canManage = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly tab = signal<Tab>('balance-sheet');
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly meta = signal<StatementMeta | null>(null);
  protected readonly balance = signal<BalanceSheetResponse | null>(null);
  protected readonly income = signal<IncomeStatementResponse | null>(null);
  protected readonly cash = signal<CashFlowResponse | null>(null);
  protected readonly equity = signal<EquityChangesResponse | null>(null);
  protected readonly settings = signal<AccountingSettings | null>(null);
  protected readonly format = displayAccountingAmount;
  protected readonly categoryLabels = CATEGORY_LABELS;
  protected readonly columnLabels = COLUMN_LABELS;
  protected readonly overrides: Record<string, { category: string; reason: string }> = {};
  protected dateTo = limaDate();
  protected dateFrom = this.dateTo.slice(0, 4) + '-01-01';
  protected compare = false;
  protected compareFrom = (Number(this.dateTo.slice(0, 4)) - 1) + '-01-01';
  protected compareTo = (Number(this.dateTo.slice(0, 4)) - 1) + '-12-31';

  ngOnInit(): void { this.load(); this.api.accountingSettings().pipe(take(1)).subscribe({ next: s => this.settings.set(s), error: () => undefined }); }
  protected switchTab(tab: Tab): void { if (tab !== this.tab()) { this.tab.set(tab); this.load(); } }
  protected sectionLabel(section: string): string { return SECTION_LABELS[section] ?? section; }
  protected reasons(): IncompleteReason[] {
    switch (this.tab()) {
      case 'balance-sheet': return this.balance()?.current.incompleteReasons ?? [];
      case 'income-statement': return this.income()?.current.incompleteReasons ?? [];
      case 'cash-flow': return this.cash()?.result.incompleteReasons ?? [];
      default: return this.equity()?.result.incompleteReasons ?? [];
    }
  }
  private query(): Record<string, string> {
    switch (this.tab()) {
      case 'balance-sheet': return { asOf: this.dateTo, ...(this.compare ? { compareAsOf: this.compareTo } : {}) };
      case 'income-statement': return { from: this.dateFrom, to: this.dateTo, ...(this.compare ? { compareFrom: this.compareFrom, compareTo: this.compareTo } : {}) };
      default: return { from: this.dateFrom, to: this.dateTo };
    }
  }
  protected load(event?: Event): void {
    event?.preventDefault();
    const issue = this.tab() === 'balance-sheet' ? rangeIssue(this.dateTo, this.dateTo) : rangeIssue(this.dateFrom, this.dateTo);
    if (issue) { this.error.set(issue); return; }
    this.error.set(null); this.loading.set(true);
    const q = this.query();
    const done = <T extends { meta: StatementMeta }>(set: (v: T) => void) => ({ next: (v: T) => { this.meta.set(v.meta); set(v); }, error: (e: unknown) => this.error.set(requestErrorMessage(e)) });
    switch (this.tab()) {
      case 'balance-sheet': this.api.balanceSheet(q).pipe(take(1), finalize(() => this.loading.set(false))).subscribe(done<BalanceSheetResponse>(v => this.balance.set(v))); break;
      case 'income-statement': this.api.incomeStatement(q).pipe(take(1), finalize(() => this.loading.set(false))).subscribe(done<IncomeStatementResponse>(v => this.income.set(v))); break;
      case 'cash-flow': this.api.cashFlow(q).pipe(take(1), finalize(() => this.loading.set(false))).subscribe(done<CashFlowResponse>(v => this.cash.set(v))); break;
      default: this.api.equityChanges(q).pipe(take(1), finalize(() => this.loading.set(false))).subscribe(done<EquityChangesResponse>(v => this.equity.set(v)));
    }
  }
  protected export(): void {
    this.exporting.set(true);
    const tab = this.tab();
    this.api.exportStatement(tab, this.query()).pipe(take(1), finalize(() => this.exporting.set(false))).subscribe({ next: b => saveDownload(b, tab + '-' + this.dateTo + '.xlsx'), error: e => this.error.set(requestErrorMessage(e)) });
  }
  protected saveSettings(): void {
    const s = this.settings();
    if (!s) return;
    this.api.updateAccountingSettings({ cashFlowInterestPaid: s.cashFlowInterestPaid, cashFlowInterestReceived: s.cashFlowInterestReceived }).pipe(take(1)).subscribe({ next: r => { this.settings.set(r); this.notice.set('Clasificación de intereses guardada.'); this.load(); }, error: e => this.error.set(requestErrorMessage(e)) });
  }
  protected override(entryId: string): { category: string; reason: string } { return this.overrides[entryId] ??= { category: '', reason: '' }; }
  protected classifyEntry(entryId: string): void {
    const o = this.override(entryId);
    if (!o.category || !o.reason.trim()) { this.error.set('Elige la categoría y escribe el motivo de la clasificación.'); return; }
    this.api.classifyCashFlow(entryId, o.category, o.reason.trim()).pipe(take(1)).subscribe({ next: () => { delete this.overrides[entryId]; this.notice.set('Asiento clasificado.'); this.load(); }, error: e => this.error.set(requestErrorMessage(e)) });
  }
  protected setInterest(field: keyof AccountingSettings, value: string): void { this.settings.update(s => s ? { ...s, [field]: (value || null) as AccountingSettings[typeof field] } : s); }
  protected equityValue(row: { values: Record<string, string> }, column: string): string { return row.values[column]; }
  protected asObservable<T>(o: Observable<T>): Observable<T> { return o; }
}
