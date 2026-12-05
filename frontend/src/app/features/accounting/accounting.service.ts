import { inject, Injectable } from '@angular/core';
import { Observable, expand, reduce } from 'rxjs';
import { ApiClient, QueryParams } from '../../core/http/api-client.service';
import { PaginatedResponse } from '../../core/models/paginated-response.model';
import {
  AccountingAccount,
  AccountingEntryDetail,
  AccountingEntryListItem,
  AccountingPeriod,
  AccountingSettings,
  BalanceSheetResponse,
  CashFlowResponse,
  BulkDeactivatePreview,
  CatalogPreview,
  CatalogSummary,
  ChartAccount,
  ChartImportPreview,
  CloseChecklist,
  EquityChangesResponse,
  FiscalYear,
  IncomeStatementResponse,
  OpeningPreview,
  OpeningStatus,
  ResultPreview,
  SystemKeyStatus,
  JournalReport,
  LedgerReport,
  ListAccountingEntriesQuery,
  ManualJournalDraft,
  TrialBalance,
} from './accounting.model';

@Injectable({ providedIn: 'root' })
export class AccountingService {
  private readonly api = inject(ApiClient);

  listAccounts(): Observable<AccountingAccount[]> {
    return this.api.get<AccountingAccount[]>('accounts');
  }

  listChartAccounts(query: object): Observable<PaginatedResponse<ChartAccount>> { return this.api.get('chart-of-accounts', queryParams(query)); }
  allChartAccounts(): Observable<ChartAccount[]> {
    return this.listChartAccounts({ page: 1, limit: 100 }).pipe(
      expand(result => result.page < result.totalPages ? this.listChartAccounts({ page: result.page + 1, limit: 100 }) : []),
      reduce((accounts, result) => [...accounts, ...result.data], [] as ChartAccount[]),
    );
  }
  createChartAccount(body: { code: string; name: string; type: string; parentId?: string; isPostable?: boolean; statementSection?: string; cashFlowCategory?: string; normalBalance?: string }): Observable<ChartAccount> { return this.api.post('chart-of-accounts', body); }
  updateChartAccount(id: string, body: { name?: string; type?: string; parentId?: string | null; isPostable?: boolean; statementSection?: string; cashFlowCategory?: string; normalBalance?: string; reason?: string }): Observable<ChartAccount> { return this.api.patch(`chart-of-accounts/${id}`, body); }
  setChartAccountActive(id: string, active: boolean): Observable<ChartAccount> { return this.api.post(`chart-of-accounts/${id}/${active ? 'activate' : 'deactivate'}`, {}); }
  systemKeys(): Observable<SystemKeyStatus[]> { return this.api.get('chart-of-accounts/system-keys'); }
  assignSystemKey(systemKey: string, accountId: string, reason: string): Observable<ChartAccount> { return this.api.patch(`chart-of-accounts/system-keys/${systemKey}`, { accountId, reason }); }
  unassignSystemKey(systemKey: string, reason: string): Observable<unknown> { return this.api.post(`chart-of-accounts/system-keys/${systemKey}/unassign`, { reason }); }
  catalogs(): Observable<CatalogSummary[]> { return this.api.get('chart-of-accounts/catalogs'); }
  previewCatalog(version: string): Observable<CatalogPreview> { return this.api.post(`chart-of-accounts/catalogs/${encodeURIComponent(version)}/preview`, {}); }
  installCatalog(version: string, previewHash: string): Observable<{ createdCount: number; skippedCount: number }> { return this.api.post(`chart-of-accounts/catalogs/${encodeURIComponent(version)}/install`, { previewHash }); }
  legacyCodesPreview(mappings: Array<{ accountId: string; targetCode: string }>): Observable<{ changes: Array<{ oldCode: string; newCode: string }>; errors: string[] }> { return this.api.post('chart-of-accounts/legacy-codes/preview', { mappings }); }
  legacyCodesApply(mappings: Array<{ accountId: string; targetCode: string }>, reason: string): Observable<{ changed: number }> { return this.api.post('chart-of-accounts/legacy-codes/apply', { mappings, reason }); }
  chartImportTemplate(): Observable<Blob> { return this.api.download('chart-of-accounts/import/template'); }
  chartImportPreview(file: File, mode: string): Observable<ChartImportPreview> { const body = new FormData(); body.append('file', file); body.append('mode', mode); return this.api.post('chart-of-accounts/import/preview', body); }
  chartImportConfirm(batchId: string): Observable<{ createdCount: number; updatedCount: number }> { return this.api.post('chart-of-accounts/import/confirm', { batchId }); }

  listEntries(
    query: ListAccountingEntriesQuery,
  ): Observable<PaginatedResponse<AccountingEntryListItem>> {
    return this.api.get<PaginatedResponse<AccountingEntryListItem>>(
      'accounting/entries',
      queryParams(query),
    );
  }

  getEntry(id: string): Observable<AccountingEntryDetail> {
    return this.api.get<AccountingEntryDetail>(`accounting/entries/${id}`);
  }

  listPeriods(query: object): Observable<PaginatedResponse<AccountingPeriod>> { return this.api.get('accounting/periods', queryParams(query)); }
  createPeriod(year: number, month: number): Observable<AccountingPeriod> { return this.api.post('accounting/periods', { year, month }); }
  closePeriod(id: string, acknowledgeWarnings: boolean): Observable<AccountingPeriod> { return this.api.post(`accounting/periods/${id}/close`, { acknowledgeWarnings }); }
  reopenPeriod(id: string, reason: string): Observable<AccountingPeriod> { return this.api.post(`accounting/periods/${id}/reopen`, { reason }); }
  periodChecklist(id: string): Observable<CloseChecklist> { return this.api.get(`accounting/periods/${id}/close-checklist`); }

  fiscalYears(): Observable<FiscalYear[]> { return this.api.get('accounting/fiscal-years'); }
  createFiscalYear(year: number): Observable<FiscalYear> { return this.api.post('accounting/fiscal-years', { year }); }
  fiscalYearChecklist(id: string): Observable<CloseChecklist> { return this.api.get(`accounting/fiscal-years/${id}/close-checklist`); }
  fiscalYearPreview(id: string): Observable<ResultPreview> { return this.api.get(`accounting/fiscal-years/${id}/result-preview`); }
  closeFiscalYear(id: string, acknowledgeWarnings: boolean): Observable<FiscalYear> { return this.api.post(`accounting/fiscal-years/${id}/close`, { acknowledgeWarnings }); }
  reopenFiscalYear(id: string, reason: string): Observable<FiscalYear> { return this.api.post(`accounting/fiscal-years/${id}/reopen`, { reason }); }

  openingStatus(): Observable<OpeningStatus> { return this.api.get('accounting/opening-balances'); }
  openingTemplate(): Observable<Blob> { return this.api.download('accounting/opening-balances/template'); }
  openingPreview(file: File, ledgerStartDate: string, declarePartialYear: boolean): Observable<OpeningPreview> { const body = new FormData(); body.append('file', file); body.append('ledgerStartDate', ledgerStartDate); body.append('declarePartialYear', String(declarePartialYear)); return this.api.post('accounting/opening-balances/preview', body); }
  openingConfirm(batchId: string): Observable<unknown> { return this.api.post('accounting/opening-balances/confirm', { batchId }); }
  openingRevert(reason: string): Observable<unknown> { return this.api.post('accounting/opening-balances/revert', { reason }); }

  accountingSettings(): Observable<AccountingSettings> { return this.api.get('accounting/settings'); }
  updateAccountingSettings(body: Partial<AccountingSettings>): Observable<AccountingSettings> { return this.api.patch('accounting/settings', body); }
  clearCashFlowClassification(entryId: string): Observable<unknown> { return this.api.delete(`accounting/cash-flow-classifications/${entryId}`); }
  bulkDeactivatePreview(filter: { origin?: string; catalogVersion?: string }): Observable<BulkDeactivatePreview> { return this.api.post('chart-of-accounts/bulk-deactivate/preview', filter); }
  bulkDeactivateConfirm(filter: { origin?: string; catalogVersion?: string }, previewHash: string, reason: string): Observable<{ deactivated: number }> { return this.api.post('chart-of-accounts/bulk-deactivate/confirm', { ...filter, previewHash, reason }); }
  classifyCashFlow(entryId: string, category: string, reason: string): Observable<unknown> { return this.api.put(`accounting/cash-flow-classifications/${entryId}`, { category, reason }); }

  balanceSheet(query: object): Observable<BalanceSheetResponse> { return this.api.get('accounting/reports/balance-sheet', queryParams(query)); }
  incomeStatement(query: object): Observable<IncomeStatementResponse> { return this.api.get('accounting/reports/income-statement', queryParams(query)); }
  cashFlow(query: object): Observable<CashFlowResponse> { return this.api.get('accounting/reports/cash-flow', queryParams(query)); }
  equityChanges(query: object): Observable<EquityChangesResponse> { return this.api.get('accounting/reports/equity-changes', queryParams(query)); }
  exportStatement(kind: 'balance-sheet' | 'income-statement' | 'cash-flow' | 'equity-changes', query: object): Observable<Blob> { return this.api.download(`accounting/reports/${kind}/export.xlsx`, queryParams(query)); }

  listManualJournals(query: object): Observable<PaginatedResponse<ManualJournalDraft>> { return this.api.get('accounting/manual-entries', queryParams(query)); }
  getManualJournal(id: string): Observable<ManualJournalDraft> { return this.api.get(`accounting/manual-entries/${id}`); }
  createManualJournal(body: { accountingDate: string; description: string; entryKind?: string; relatedEntryId?: string; lines: Array<{ accountId: string; debitAmount: string; creditAmount: string }> }): Observable<ManualJournalDraft> { return this.api.post('accounting/manual-entries', body); }
  updateManualJournal(id: string, body: object): Observable<ManualJournalDraft> { return this.api.patch(`accounting/manual-entries/${id}`, body); }
  postManualJournal(id: string, controlAccountReason?: string): Observable<ManualJournalDraft> { return this.api.post(`accounting/manual-entries/${id}/post`, controlAccountReason ? { controlAccountReason } : {}); }
  reverseManualJournal(id: string, reason: string): Observable<ManualJournalDraft> { return this.api.post(`accounting/manual-entries/${id}/reverse`, { reason }); }

  journalReport(query: object): Observable<JournalReport> { return this.api.get('accounting/reports/journal', queryParams(query)); }
  ledgerReport(query: object): Observable<LedgerReport> { return this.api.get('accounting/reports/ledger', queryParams(query)); }
  trialBalance(query: object): Observable<TrialBalance> { return this.api.get('accounting/reports/trial-balance', queryParams(query)); }
  exportReport(kind: 'journal' | 'ledger' | 'trial-balance', query: object): Observable<Blob> { return this.api.download(`accounting/reports/${kind}/export.xlsx`, queryParams(query)); }
}

function queryParams(query: object): QueryParams {
  return Object.fromEntries(
    Object.entries(query).filter(
      ([, value]) => value !== undefined && value !== null && value !== '',
    ),
  ) as QueryParams;
}
