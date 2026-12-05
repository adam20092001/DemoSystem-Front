import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { finalize, take } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PaginatedResponse } from '../../core/models/paginated-response.model';
import { DateInputComponent } from '../../shared/date-input.component';
import { MoneyInputDirective } from '../../shared/money-input.directive';
import { shortDate, requestErrorMessage } from '../commercial/commercial.util';
import { AccountingEntryListItem, ChartAccount, ManualJournalDraft, ManualJournalLine } from './accounting.model';
import { AccountingService } from './accounting.service';
import {
  MAX_JOURNAL_LINES, amountCents, decimalCents, displayAccountingAmount, journalTotals,
  limaDate, lineIssues, postingIssue, validAccountingDate,
} from './accounting-validation';

@Component({ selector: 'app-manual-journals', imports: [MoneyInputDirective, DateInputComponent, FormsModule], templateUrl: './manual-journals.page.html', styleUrls: ['../commercial/commercial-page.shared.scss', './accounting.page.scss'], changeDetection: ChangeDetectionStrategy.OnPush })
export class ManualJournalsPage implements OnInit {
  private readonly api = inject(AccountingService);
  private readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role()));
  protected readonly result = signal<PaginatedResponse<ManualJournalDraft> | null>(null);
  protected readonly accounts = signal<ChartAccount[] | null>(null);
  protected readonly usableAccounts = computed(() => (this.accounts() ?? []).filter(account => account.status === 'ACTIVE' && account.isPostable));
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<ManualJournalDraft | null>(null);
  protected readonly pending = signal<{ item: ManualJournalDraft; kind: 'post' | 'reverse' } | null>(null);
  protected status = '';
  protected accountingDate = limaDate();
  protected description = '';
  protected entryKind = 'STANDARD';
  protected relatedEntryId = '';
  protected readonly relatedEntries = signal<AccountingEntryListItem[]>([]);
  protected lines: ManualJournalLine[] = [];
  protected reason = '';
  protected readonly maxLines = MAX_JOURNAL_LINES;
  protected readonly formatDate = shortDate;
  protected readonly formatAmount = displayAccountingAmount;
  protected readonly lineIssues = lineIssues;
  private listRequest = 0;

  ngOnInit(): void { this.load(); this.loadAccounts(); }
  protected loadAccounts(): void {
    this.api.allChartAccounts().pipe(take(1)).subscribe({
      next: accounts => this.accounts.set(accounts),
      error: error => this.error.set(requestErrorMessage(error)),
    });
  }
  protected load(page = 1): void {
    const request = ++this.listRequest;
    this.loading.set(true);
    this.error.set(null);
    this.api.listManualJournals({ page, limit: 20, status: this.status }).pipe(take(1), finalize(() => {
      if (request === this.listRequest) this.loading.set(false);
    })).subscribe({
      next: value => { if (request === this.listRequest) this.result.set(value); },
      error: error => { if (request === this.listRequest) { this.result.set(null); this.error.set(requestErrorMessage(error)); } },
    });
  }
  protected openCreate(): void {
    if (!this.canWrite() || this.busy()) return;
    this.editing.set(null);
    this.accountingDate = limaDate();
    this.description = '';
    this.entryKind = 'STANDARD';
    this.relatedEntryId = '';
    this.lines = [];
    this.actionError.set(null);
    this.formOpen.set(true);
  }
  protected openEdit(item: ManualJournalDraft): void {
    if (!this.canWrite() || this.busy() || item.status !== 'DRAFT') return;
    this.editing.set(item);
    this.accountingDate = item.accountingDate;
    this.description = item.description;
    this.entryKind = item.entryKind === 'ADJUSTMENT' || item.entryKind === 'REGULARIZATION' ? item.entryKind : 'STANDARD';
    this.relatedEntryId = item.relatedEntryId ?? '';
    if (this.entryKind === 'REGULARIZATION') this.loadRelated();
    this.lines = item.lines.map(line => ({ ...line }));
    this.actionError.set(null);
    this.formOpen.set(true);
  }
  protected kindChanged(): void { if (this.entryKind !== 'REGULARIZATION') this.relatedEntryId = ''; else this.loadRelated(); }
  private loadRelated(): void {
    if (this.relatedEntries().length) return;
    this.api.listEntries({ page: 1, limit: 100 }).pipe(take(1)).subscribe({ next: r => this.relatedEntries.set(r.data.filter(e => e.eventType === 'ORIGINAL')), error: () => undefined });
  }
  protected addLine(): void {
    if (this.lines.length < MAX_JOURNAL_LINES) this.lines = [...this.lines, { accountId: '', debitAmount: '0.00', creditAmount: '0.00' }];
  }
  protected removeLine(line: ManualJournalLine): void { this.lines = this.lines.filter(item => item !== line); }
  protected total(lines: readonly ManualJournalLine[], field: 'debit' | 'credit' | 'difference'): string {
    const totals = journalTotals(lines);
    if (!totals) return '—';
    return displayAccountingAmount(decimalCents(field === 'difference' ? totals.debit - totals.credit : totals[field]));
  }
  protected save(form: NgForm): void {
    if (!this.canWrite() || this.busy()) return;
    form.control.markAllAsTouched();
    if (form.invalid || !this.description.trim() || this.description.trim().length > 200 || !validAccountingDate(this.accountingDate)) {
      this.actionError.set('Revisa la fecha, la descripción y los importes del borrador.'); return;
    }
    if (this.lines.length > MAX_JOURNAL_LINES) { this.actionError.set('El borrador admite hasta 50 líneas.'); return; }
    for (const [index, line] of this.lines.entries()) {
      const issue = lineIssues(line, false)[0];
      if (issue) { this.actionError.set('Línea ' + (index + 1) + ': ' + issue); return; }
    }
    const body = {
      accountingDate: this.accountingDate, description: this.description.trim(), entryKind: this.entryKind, ...(this.entryKind === 'REGULARIZATION' && this.relatedEntryId ? { relatedEntryId: this.relatedEntryId } : {}),
      lines: this.lines.map(line => ({
        accountId: line.accountId, debitAmount: decimalCents(amountCents(line.debitAmount)!),
        creditAmount: decimalCents(amountCents(line.creditAmount)!),
      })),
    };
    const editing = this.editing();
    this.busy.set(true);
    this.actionError.set(null);
    (editing ? this.api.updateManualJournal(editing.id, body) : this.api.createManualJournal(body))
      .pipe(take(1), finalize(() => this.busy.set(false))).subscribe({
        next: () => { this.formOpen.set(false); this.notice.set('Borrador guardado.'); this.load(); },
        error: error => this.actionError.set(requestErrorMessage(error)),
      });
  }
  protected askAction(item: ManualJournalDraft, kind: 'post' | 'reverse'): void {
    if (!this.canWrite() || this.busy()) return;
    this.actionError.set(null);
    this.error.set(null);
    this.reason = '';
    if (kind === 'post') {
      if (item.status !== 'DRAFT') return;
      const accounts = this.accounts();
      const issue = accounts ? postingIssue(item.lines, accounts) : 'No se ha podido consultar el plan de cuentas.';
      if (issue) { this.error.set(issue); return; }
      this.pending.set({ item, kind });
      return;
    }
    if (item.status !== 'POSTED' || !item.postedEntryId) return;
    this.busy.set(true);
    this.api.listEntries({ sourceType: 'MANUAL', sourceId: item.id, eventType: 'REVERSAL', page: 1, limit: 1 })
      .pipe(take(1), finalize(() => this.busy.set(false))).subscribe({
        next: result => result.total
          ? this.error.set('Este asiento ya fue revertido. Puedes consultar la reversión en Contabilidad.')
          : this.pending.set({ item, kind }),
        error: error => this.error.set(requestErrorMessage(error)),
      });
  }
  protected confirmAction(): void {
    const pending = this.pending();
    if (!pending || !this.canWrite() || this.busy()) return;
    const reason = this.reason.trim();
    if (pending.kind === 'reverse' && (!reason || reason.length > 200)) {
      this.actionError.set('Indica el motivo de la reversión (hasta 200 caracteres).'); return;
    }
    this.actionError.set(null);
    this.busy.set(true);
    const request = pending.kind === 'post' ? this.api.postManualJournal(pending.item.id, reason) : this.api.reverseManualJournal(pending.item.id, reason);
    request.pipe(take(1), finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.pending.set(null);
        this.notice.set(pending.kind === 'post' ? 'Asiento contabilizado.' : 'Asiento revertido.');
        this.load();
      },
      error: error => this.actionError.set(requestErrorMessage(error)),
    });
  }
  protected accountExists(id: string): boolean { return this.usableAccounts().some(account => account.id === id); }
}
