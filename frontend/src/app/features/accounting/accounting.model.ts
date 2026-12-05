export type AccountType = 'ASSET' | 'LIABILITY' | 'REVENUE' | 'CONTRA_REVENUE' | 'EQUITY' | 'EXPENSE' | 'COST' | 'MEMO';
export type AccountingSystemKey =
  | 'CASH'
  | 'BANK'
  | 'ACCOUNTS_RECEIVABLE'
  | 'VAT_PAYABLE'
  | 'SALES_REVENUE'
  | 'DISCOUNTS' | 'ACCOUNTS_PAYABLE' | 'VAT_RECEIVABLE' | 'PURCHASE_RESALE_INVENTORY'
  | 'PURCHASE_INTERNAL_CONSUMPTION' | 'PURCHASE_FIXED_ASSET' | 'PURCHASE_OPERATING_EXPENSE' | 'PURCHASE_OTHER'
  | 'COST_OF_GOODS_SOLD' | 'FX_GAIN_REALIZED' | 'FX_LOSS_REALIZED' | 'INCOME_SUMMARY' | 'RETAINED_EARNINGS';
export type AccountingSourceType = 'SALE' | 'PAYMENT' | 'MANUAL' | 'PURCHASE' | 'PURCHASE_RECEIPT' | 'SUPPLIER_PAYMENT' | 'COGS' | 'OPENING' | 'CLOSING_RESULT' | 'CLOSING_TRANSFER';
export type AccountingEventType = 'ORIGINAL' | 'REVERSAL';

export interface AccountingAccount {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  systemKey: AccountingSystemKey | null;
}
export interface ChartAccount extends AccountingAccount {
  parentId: string | null;
  level: number;
  isPostable: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  normalBalance: 'DEBIT' | 'CREDIT';
  statementSection: StatementSection | null;
  cashFlowCategory: CashFlowCategory | null;
  origin: 'LEGACY_SYSTEM' | 'PCGE_STANDARD' | 'COMPANY_IMPORT' | 'MANUAL';
  catalogVersion: string | null;
  legacyCode: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccountingEntryListItem {
  id: string;
  sourceType: AccountingSourceType;
  sourceId: string;
  eventType: AccountingEventType;
  reversesEntryId: string | null;
  description: string;
  postedAt: string;
  createdAt: string;
  accountingDate: string;
  periodId: string;
  journalNumber: number;
}

export interface AccountingPeriod {
  id: string; year: number; month: number; status: 'OPEN' | 'CLOSED'; lastJournalNumber: number;
  closedAt: string | null; closedBy: AccountingEntryUser | null; reopenedAt: string | null; reopenedBy: AccountingEntryUser | null;
  createdAt: string; updatedAt: string;
}

export interface ManualJournalLine { id?: string; accountId: string; accountCode?: string; accountName?: string; debitAmount: string; creditAmount: string }
export interface ManualJournalDraft { id: string; accountingDate: string; description: string; entryKind?: string; relatedEntryId?: string | null; status: 'DRAFT' | 'POSTED'; postedEntryId: string | null; createdByUserId: string; createdAt: string; updatedAt: string; lines: ManualJournalLine[] }

export interface JournalReport { data: Array<AccountingEntryListItem & { periodYear: number; periodMonth: number; totalDebit: string; totalCredit: string; lines: AccountingEntryLine[] }>; page: number; limit: number; total: number; totalPages: number; accountingDateFrom: string; accountingDateTo: string; periodId: string | null }
export interface LedgerReport { accountId: string; accountCode: string; accountName: string; accountType: AccountType; accountStatus: 'ACTIVE' | 'INACTIVE'; normalBalance: 'DEBIT' | 'CREDIT'; accountingDateFrom: string; accountingDateTo: string; openingBalance: string; closingBalance: string; data: Array<{ entryId: string; accountingDate: string; journalNumber: number; description: string; eventType: AccountingEventType; sourceType: string; debitAmount: string; creditAmount: string; runningBalance: string }>; page: number; limit: number; total: number; totalPages: number }
export interface TrialBalance { accountingDateFrom: string; accountingDateTo: string; data: Array<{ accountId: string; accountCode: string; accountName: string; accountType: AccountType; accountStatus: 'ACTIVE' | 'INACTIVE'; openingDebit: string; openingCredit: string; periodDebit: string; periodCredit: string; endingDebit: string; endingCredit: string }>; reconciliation: { applicable: boolean; openingBalanced: boolean | null; periodBalanced: boolean | null; endingBalanced: boolean | null; totalOpeningDebit: string; totalOpeningCredit: string; totalPeriodDebit: string; totalPeriodCredit: string; totalEndingDebit: string; totalEndingCredit: string } }

export interface AccountingEntryUser {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
}

export interface AccountingEntryLine {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  debitAmount: string;
  creditAmount: string;
}

export interface AccountingEntryDetail extends AccountingEntryListItem {
  createdBy: AccountingEntryUser;
  lines: AccountingEntryLine[];
}

export interface ListAccountingEntriesQuery {
  page: number;
  limit: number;
  sourceType?: AccountingSourceType;
  eventType?: AccountingEventType;
  sourceId?: string;
  postedFrom?: string;
  postedTo?: string;
}

// ===== R6 — Contabilidad general =====
export type StatementSection = 'CURRENT_ASSET' | 'NON_CURRENT_ASSET' | 'CURRENT_LIABILITY' | 'NON_CURRENT_LIABILITY' | 'EQUITY_CAPITAL' | 'EQUITY_RESERVES' | 'EQUITY_RETAINED' | 'EQUITY_OTHER' | 'REVENUE_OPERATING' | 'COST_OF_SALES' | 'EXPENSE_SELLING' | 'EXPENSE_ADMIN' | 'INCOME_FINANCIAL' | 'EXPENSE_FINANCIAL' | 'INCOME_OTHER' | 'EXPENSE_OTHER' | 'INCOME_TAX' | 'NONE';
export type CashFlowCategory = 'CASH_EQUIVALENT' | 'OPERATING' | 'INVESTING' | 'FINANCING' | 'NON_CASH_ADJUSTMENT' | 'NONE';
export const STATEMENT_SECTIONS: Array<{ value: StatementSection; label: string }> = [
  { value: 'CURRENT_ASSET', label: 'Activo corriente' }, { value: 'NON_CURRENT_ASSET', label: 'Activo no corriente' },
  { value: 'CURRENT_LIABILITY', label: 'Pasivo corriente' }, { value: 'NON_CURRENT_LIABILITY', label: 'Pasivo no corriente' },
  { value: 'EQUITY_CAPITAL', label: 'Patrimonio: capital' }, { value: 'EQUITY_RESERVES', label: 'Patrimonio: reservas' },
  { value: 'EQUITY_RETAINED', label: 'Patrimonio: resultados acumulados' }, { value: 'EQUITY_OTHER', label: 'Patrimonio: otros' },
  { value: 'REVENUE_OPERATING', label: 'Ventas / ingresos operativos' }, { value: 'COST_OF_SALES', label: 'Costo de ventas' },
  { value: 'EXPENSE_SELLING', label: 'Gastos de venta' }, { value: 'EXPENSE_ADMIN', label: 'Gastos de administración' },
  { value: 'INCOME_FINANCIAL', label: 'Ingresos financieros' }, { value: 'EXPENSE_FINANCIAL', label: 'Gastos financieros' },
  { value: 'INCOME_OTHER', label: 'Otros ingresos' }, { value: 'EXPENSE_OTHER', label: 'Otros gastos' },
  { value: 'INCOME_TAX', label: 'Impuesto a la renta' }, { value: 'NONE', label: 'No aplica' },
];
export const CASH_FLOW_CATEGORIES: Array<{ value: CashFlowCategory; label: string }> = [
  { value: 'CASH_EQUIVALENT', label: 'Efectivo y equivalentes' }, { value: 'OPERATING', label: 'Operación' }, { value: 'INVESTING', label: 'Inversión' },
  { value: 'FINANCING', label: 'Financiamiento' }, { value: 'NON_CASH_ADJUSTMENT', label: 'Ajuste no monetario' }, { value: 'NONE', label: 'No aplica' },
];
export interface SystemKeyStatus { key: AccountingSystemKey; label: string; usedBy: string; compatibleTypes: AccountType[]; required: boolean; central: boolean; status: 'ASSIGNED' | 'UNASSIGNED' | 'INVALID_HOLDER'; account: { id: string; code: string; name: string; type: string; status: string; isPostable: boolean } | null }
export interface ChecklistItem { code: string; message: string; details?: Record<string, unknown> }
export interface CloseChecklist { blockers: ChecklistItem[]; warnings: ChecklistItem[]; canClose: boolean }
export interface FiscalYear { id: string; year: number; status: 'OPEN' | 'CLOSED'; origin: 'NORMAL' | 'ONBOARDING'; ledgerStartDate: string | null; openingEntryId: string | null; closedAt: string | null; reopenedAt: string | null; periods: Array<{ id: string; month: number; status: 'OPEN' | 'CLOSED' }>; cycles: Array<{ id: string; cycleNumber: number; status: 'CLOSED' | 'REVERSED'; closedAt: string; revertedAt: string | null; reopenReason: string | null }> }
export interface ResultPreview { fiscalYearId: string; year: number; lines: Array<{ accountId: string; code: string; name: string; balance: string }>; netResult: string; incomeTotal: string; expenseTotal: string }
export interface ImportRowError { row: number; field: string; code: string; message: string }
export interface OpeningPreview { valid: boolean; batchId: string | null; expiresAt: string | null; ledgerStartDate: string; openingDate: string; totalDebit: string; totalCredit: string; rows: Array<{ accountCode: string; accountName: string; debit: string; credit: string }>; errors: ImportRowError[] }
export interface OpeningStatus { hasOpening: boolean; entryId: string | null; openingDate: string | null; canRevert: boolean }
export interface ChartImportPreview { valid: boolean; batchId: string | null; mode: string; counts: { create: number; update: number; skip: number }; rows: Array<{ code: string; name: string; action: string }>; errors: ImportRowError[] }
export interface CatalogSummary { version: string; title: string; resolution: string | null; url: string | null; checksum: string; accountCount: number; installed: boolean }
export interface CatalogPreview { version: string; previewHash: string; toCreate: Array<{ code: string; name: string }>; skipped: number; conflicts: Array<{ code: string; reason: string }> }
export interface StatementMeta { generatedAt: string; disclaimer: string; hasOpeningBalances: boolean; partialLedger: boolean; ledgerStartDate: string | null }
export interface IncompleteReason { code: string; message: string; accounts?: Array<{ code: string; name: string }> }
export interface StatementLine { accountId: string; code: string; name: string; level: number; amount: string }
export interface StatementSectionBlock { section: string; total: string; lines: StatementLine[] }
export interface BalanceSheetPart { status: 'COMPLETE' | 'INCOMPLETE'; incompleteReasons: IncompleteReason[]; sections: StatementSectionBlock[]; currentYearResult: string; priorYearsUnclosedResult: string; totals: { assets: string; liabilities: string; equity: string; liabilitiesAndEquity: string; difference: string; balanced: boolean } }
export interface BalanceSheetResponse { meta: StatementMeta; asOf: string; current: BalanceSheetPart; comparative: (BalanceSheetPart & { asOf: string }) | null }
export interface IncomeStatementPart { status: 'COMPLETE' | 'INCOMPLETE'; incompleteReasons: IncompleteReason[]; sections: StatementSectionBlock[]; subtotals: { grossProfit: string; operatingIncome: string; incomeBeforeTax: string; netIncome: string }; ledgerResult: string; difference: string; openingResultCarried: string }
export interface IncomeStatementResponse { meta: StatementMeta; from: string; to: string; current: IncomeStatementPart; comparative: (IncomeStatementPart & { from: string; to: string }) | null; variation: { netIncomeAbsolute: string; netIncomePercent: string | null } | null }
export interface EquityChangesResponse { meta: StatementMeta; from: string; to: string; result: { status: 'COMPLETE' | 'INCOMPLETE'; incompleteReasons: IncompleteReason[]; columns: string[]; rows: Array<{ key: string; label: string; values: Record<string, string>; total: string }>; finalBalanceTotal: string; balanceSheetEquity: string; difference: string } }
export interface CashFlowResponse { meta: StatementMeta; from: string; to: string; result: { status: 'COMPLETE' | 'INCOMPLETE'; incompleteReasons: IncompleteReason[]; categories: Array<{ category: string; total: string; lines: Array<{ code: string; name: string; amount: string }> }>; unclassified: Array<{ code: string; name: string; amount: string }>; unclassifiedEntries: Array<{ entryId: string; description: string; amount: string }>; netChangeInCash: string; openingCash: string; closingCash: string; closingCashLedger: string; difference: string; indirect: { netIncome: string; nonCashAdjustments: string; workingCapitalChange: string; operatingIndirect: string; operatingAttributed: string; difference: string }; nonCashOperations: Array<{ entryId: string; description: string; amount: string }> } }
export interface AccountingSettings { cashFlowInterestPaid: 'OPERATING' | 'INVESTING' | 'FINANCING' | null; cashFlowInterestReceived: 'OPERATING' | 'INVESTING' | 'FINANCING' | null }
export interface BulkDeactivatePreview { previewHash: string; eligible: Array<{ id: string; code: string; name: string }>; blocked: Array<{ id: string; code: string; name: string; reason: string }> }
