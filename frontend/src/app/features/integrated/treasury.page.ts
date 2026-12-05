import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { R7Base } from './r7-base';
import { R7PromptComponent } from './r7-prompt.component';
import { R7DialogComponent } from './r7-dialog.component';
import { R7Action, R7Column, R7TableComponent } from './r7-table.component';
import { R7Service, Row } from './r7.service';

type Tab = 'accounts' | 'ledger' | 'transactions' | 'statements' | 'funds' | 'reconciliation';

/** Tesorería (R7): cuentas financieras, libro unificado, movimientos, extractos y conciliación bancaria. */
@Component({
  selector: 'app-treasury',
  imports: [FormsModule, R7PromptComponent, R7TableComponent, R7DialogComponent],
  styleUrls: ['../commercial/commercial-page.shared.scss', '../accounting/accounting.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
<header class="page-header"><div><p class="eyebrow">Finanzas</p><h1>Tesorería</h1></div></header>
@if (notice()) { <div class="notice notice--ok">{{ notice() }}<button (click)="notice.set(null)">×</button></div> } @if (error()) { <div class="notice notice--error">{{ error() }}<button (click)="error.set(null)">×</button></div> }
<div class="filters">@for (t of tabs; track t.id) { @if (t.show()) { <button class="btn" [class.btn--primary]="tab() === t.id" [class.btn--ghost]="tab() !== t.id" type="button" (click)="go(t.id)">{{ t.label }}</button> } }</div>

@if (tab() === 'accounts') {
<section class="panel"><div class="panel__head"><h2>Cuentas financieras</h2>@if (canWrite()) { <button class="btn btn--primary" type="button" (click)="openAccount()">Nueva cuenta</button> }</div><div class="panel__body">
  <app-r7-table [columns]="accountCols" [rows]="accounts()" [actions]="accountActions" (action)="onAccount($event)" />
</div></section>
}

@if (tab() === 'ledger') {
<section class="panel"><div class="panel__head"><h2>Libro de tesorería</h2><small class="muted">Vista unificada de cobros, pagos, anticipos y movimientos propios. Cada documento aparece una sola vez.</small></div><div class="panel__body">
  <div class="filters"><label class="field"><span>Cuenta</span><select class="input" [(ngModel)]="filter.accountId"><option value="">Todas</option>@for (a of accounts(); track a.id) { <option [value]="a.id">{{ a.code }} · {{ a.name }}</option> }</select></label><label class="field"><span>Desde</span><input class="input" type="date" [(ngModel)]="filter.from"></label><label class="field"><span>Hasta</span><input class="input" type="date" [(ngModel)]="filter.to"></label><div class="filter-actions"><button class="btn btn--primary" type="button" (click)="loadLedger()">Aplicar</button></div></div>
  <app-r7-table [columns]="ledgerCols" [rows]="ledger()" />
</div></section>
}

@if (tab() === 'transactions') {
<section class="panel"><div class="panel__head"><h2>Movimientos de tesorería</h2>@if (canWrite()) { <button class="btn btn--primary" type="button" (click)="openTx()">Nuevo movimiento</button> }</div><div class="panel__body">
  <app-r7-table [columns]="txCols" [rows]="txs()" [actions]="txActions" (action)="onTx($event)" />
</div></section>
}

@if (tab() === 'statements') {
<section class="panel"><div class="panel__head"><h2>Extractos y conciliación bancaria</h2><small class="muted">Plantilla CSV/XLSX con columnas: fecha, descripcion, referencia, monto (abonos +, cargos −). Las sugerencias nunca se confirman solas.</small></div><div class="panel__body">
  <div class="filters"><label class="field"><span>Cuenta</span><select class="input" [(ngModel)]="stmtAccountId" (ngModelChange)="loadStatements()"><option value="">Seleccione</option>@for (a of bankAccounts(); track a.id) { <option [value]="a.id">{{ a.code }} · {{ a.name }}</option> }</select></label>
  @if (canWrite() && stmtAccountId) { <label class="field"><span>Archivo</span><input class="input" type="file" accept=".csv,.xlsx" (change)="onFile($event)"></label><label class="field"><span>Saldo inicial</span><input class="input" [(ngModel)]="openingBalance" placeholder="0.00"></label><div class="filter-actions"><button class="btn btn--ghost" type="button" (click)="previewFile()" [disabled]="!file">Vista previa</button><button class="btn btn--primary" type="button" (click)="importFile()" [disabled]="!file || busy()">Importar</button></div> }</div>
  @if (preview()) { <div class="notice">{{ preview()!['rowCount'] }} filas · período {{ preview()!['periodFrom'] }} a {{ preview()!['periodTo'] }} · abonos {{ fmt(preview()!['totalIn']) }} · cargos {{ fmt(preview()!['totalOut']) }}@if (preview()!['duplicateOf']) { · <strong>Extracto ya importado</strong> }</div> }
  @if (stmtAccountId) { <h3>Extractos</h3><app-r7-table [columns]="stmtCols" [rows]="statements()" [actions]="stmtActions" (action)="openLines($event.row['id'])" />
  <h3>Conciliación del libro con el extracto</h3>@if (bankRec()) { <p>Saldo del extracto: <strong>{{ bankRec()!['statementClosingBalance'] ?? '—' }}</strong> · Saldo del libro: <strong>{{ bankRec()!['bookBalance'] }}</strong> · Diferencia: <strong>{{ bankRec()!['difference'] ?? '—' }}</strong></p>
  <h4>Líneas del extracto pendientes</h4><app-r7-table [columns]="pendingLineCols" [rows]="bankRec()!['pendingStatementLines']" empty="Sin pendientes." />
  <h4>Movimientos del libro sin conciliar</h4><app-r7-table [columns]="unmatchedCols" [rows]="bankRec()!['unmatchedBookItems']" empty="Sin pendientes." /> } }
  @if (lines().length) { <h3>Líneas del extracto</h3><app-r7-table [columns]="lineCols" [rows]="lines()" [actions]="lineActions" (action)="onLine($event)" /> }
</div></section>
}

@if (tab() === 'funds') {
<section class="panel"><div class="panel__head"><h2>Fondos de vendedores</h2><small class="muted">Cobrado, rendido y pendiente de rendir por vendedor (modalidad configurable por cuenta).</small></div><div class="panel__body"><app-r7-table [columns]="fundCols" [rows]="funds()" /></div></section>
}

@if (tab() === 'reconciliation') {
<section class="panel"><div class="panel__head"><h2>Tesorería vs. Libro Mayor</h2></div><div class="panel__body"><app-r7-table [columns]="recCols" [rows]="rec()" /></div></section>
}

@if (accountOpen()) { <app-r7-dialog title="Nueva cuenta financiera" [busy]="busy()" (closed)="accountOpen.set(false)" (confirmed)="saveAccount()"><div class="form-grid">
  <label class="field"><span>Código *</span><input class="input" [(ngModel)]="form['code']" maxlength="30"></label><label class="field"><span>Nombre *</span><input class="input" [(ngModel)]="form['name']"></label>
  <label class="field"><span>Tipo</span><select class="input" [(ngModel)]="form['type']"><option value="BANK">Banco</option><option value="CASH">Caja</option><option value="PETTY_CASH">Caja chica</option><option value="SELLER_FUND">Fondo de vendedor</option></select></label>
  <label class="field"><span>Moneda</span><select class="input" [(ngModel)]="form['currencyCode']"><option value="PEN">PEN</option><option value="USD">USD</option></select></label>
  <label class="field"><span>Cuenta contable * (activo, de movimiento)</span><select class="input" [(ngModel)]="form['accountId']"><option value="">Seleccione</option>@for (a of ledgerAccounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} · {{ a['name'] }}</option> }</select></label>
  @if (form['type'] === 'SELLER_FUND') { <label class="field"><span>Responsable (usuario) *</span><select class="input" [(ngModel)]="form['custodianUserId']"><option value="">Seleccione</option>@for (u of users(); track u['id']) { <option [value]="u['id']">{{ u['username'] }}</option> }</select></label><label class="checkbox"><input type="checkbox" [(ngModel)]="form['receivesCollections']">Recibe automáticamente los cobros de este usuario</label> }
  @if (form['type'] === 'BANK') { <label class="field"><span>Banco</span><input class="input" [(ngModel)]="form['bankName']"></label><label class="field"><span>N.º de cuenta</span><input class="input" [(ngModel)]="form['accountNumber']"></label><label class="checkbox"><input type="checkbox" [(ngModel)]="form['allowOverdraft']">Permite sobregiro</label> }
  <label class="field"><span>Clasificación de flujo de efectivo</span><select class="input" [(ngModel)]="form['cashFlowCategory']"><option value="">Sin configurar</option><option value="CASH_EQUIVALENT">Efectivo y equivalentes</option><option value="OPERATING">Operación</option><option value="INVESTING">Inversión</option><option value="FINANCING">Financiamiento</option></select></label>
</div></app-r7-dialog> }

@if (txOpen()) { <app-r7-dialog title="Nuevo movimiento de tesorería" [busy]="busy()" (closed)="txOpen.set(false)" (confirmed)="saveTx()"><div class="form-grid">
  <label class="field"><span>Tipo</span><select class="input" [(ngModel)]="form['type']"><option value="OPENING_BALANCE">Saldo inicial</option><option value="TRANSFER">Transferencia entre cuentas propias</option><option value="SELLER_REMITTANCE">Rendición de fondo de vendedor</option><option value="BANK_FEE">Comisión bancaria</option><option value="BANK_INTEREST_INCOME">Interés ganado</option><option value="OTHER_INCOME">Otro ingreso</option><option value="OTHER_EXPENSE">Otro egreso</option></select></label>
  <label class="field"><span>Cuenta {{ isTransfer() ? 'de origen' : '' }} *</span><select class="input" [(ngModel)]="form['financialAccountId']"><option value="">Seleccione</option>@for (a of accounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} ({{ a['currencyCode'] }})</option> }</select></label>
  @if (isTransfer()) { <label class="field"><span>Cuenta de destino *</span><select class="input" [(ngModel)]="form['counterAccountId']"><option value="">Seleccione</option>@for (a of accounts(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} ({{ a['currencyCode'] }})</option> }</select></label><label class="field"><span>Importe de destino (si cambia la moneda)</span><input class="input" [(ngModel)]="form['counterAmount']"></label> }
  <label class="field"><span>Importe *</span><input class="input" [(ngModel)]="form['amount']"></label><label class="field"><span>Tipo de cambio (cuentas en USD)</span><input class="input" [(ngModel)]="form['exchangeRate']" placeholder="3.7000"></label>
  <label class="field"><span>Fecha *</span><input class="input" type="date" [(ngModel)]="form['transactionDate']"></label><label class="field"><span>Descripción *</span><input class="input" [(ngModel)]="form['description']" maxlength="200"></label>
  @if (form['type'] === 'OPENING_BALANCE') { <label class="field"><span>Reconocimiento *</span><select class="input" [(ngModel)]="form['recognition']"><option value="LINK_EXISTING">Ya está en el asiento de apertura (solo vincular)</option><option value="POST_NEW">Aún no reconocido (genera asiento)</option></select></label> }
  @if (needsCounterpart()) { <label class="field"><span>Cuenta de contrapartida (autorizada por el contador) *</span><select class="input" [(ngModel)]="form['counterpartAccountId']"><option value="">Seleccione</option>@for (a of ledgerAccountsAll(); track a['id']) { <option [value]="a['id']">{{ a['code'] }} · {{ a['name'] }}</option> }</select></label> }
</div></app-r7-dialog> }
<app-r7-prompt [config]="prompt()" (submitted)="submitPrompt($event)" (cancelled)="cancelPrompt()" />
`,
})
export class TreasuryPage extends R7Base implements OnInit {
  private readonly api = inject(R7Service);
  private readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly isSeller = computed(() => this.auth.role() === 'SELLER');
  protected readonly tab = signal<Tab>('accounts');
  protected readonly tabs: { id: Tab; label: string; show: () => boolean }[] = [
    { id: 'accounts', label: 'Cuentas', show: () => true },
    { id: 'ledger', label: 'Libro', show: () => true },
    { id: 'transactions', label: 'Movimientos', show: () => !this.isSeller() },
    { id: 'statements', label: 'Extractos y conciliación', show: () => !this.isSeller() },
    { id: 'funds', label: 'Fondos de vendedores', show: () => !this.isSeller() },
    { id: 'reconciliation', label: 'Conciliación contable', show: () => !this.isSeller() },
  ];
  protected readonly accounts = signal<Row[]>([]);
  protected readonly ledger = signal<Row[]>([]);
  protected readonly txs = signal<Row[]>([]);
  protected readonly funds = signal<Row[]>([]);
  protected readonly rec = signal<Row[]>([]);
  protected readonly statements = signal<Row[]>([]);
  protected readonly lines = signal<Row[]>([]);
  protected readonly bankRec = signal<Row | null>(null);
  protected readonly preview = signal<Row | null>(null);
  protected readonly ledgerAccounts = signal<Row[]>([]);
  protected readonly ledgerAccountsAll = signal<Row[]>([]);
  protected readonly users = signal<Row[]>([]);
  protected readonly accountOpen = signal(false);
  protected readonly txOpen = signal(false);
  protected readonly bankAccounts = computed(() => this.accounts().filter(a => a['type'] === 'BANK'));
  protected form: Row = {};
  protected filter: Row = { accountId: '', from: '', to: '' };
  protected stmtAccountId = '';
  protected file: File | null = null;
  protected openingBalance = '';
  protected stmtId = '';

  protected readonly accountCols: R7Column[] = [{ key: 'code', label: 'Código' }, { key: 'name', label: 'Nombre' }, { key: 'type', label: 'Tipo', type: 'badge' }, { key: 'currencyCode', label: 'Moneda' }, { key: 'ledgerAccount', label: 'Cuenta contable' }, { key: 'custodian', label: 'Responsable' }, { key: 'balance', label: 'Saldo', type: 'money' }, { key: 'balanceBase', label: 'Saldo (PEN)', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly accountActions: R7Action[] = [{ id: 'toggle', label: 'Activar/Desactivar', show: () => this.canWrite() }];
  protected readonly ledgerCols: R7Column[] = [{ key: 'date', label: 'Fecha' }, { key: 'accountCode', label: 'Cuenta' }, { key: 'kind', label: 'Origen', type: 'badge' }, { key: 'description', label: 'Descripción' }, { key: 'reference', label: 'Referencia' }, { key: 'user', label: 'Registró' }, { key: 'amount', label: 'Importe', type: 'money' }, { key: 'base', label: 'Equivalente PEN', type: 'money' }];
  protected readonly txCols: R7Column[] = [{ key: 'number', label: 'N.º' }, { key: 'date', label: 'Fecha' }, { key: 'type', label: 'Tipo', type: 'badge' }, { key: 'account', label: 'Cuenta' }, { key: 'counterAccount', label: 'Destino' }, { key: 'amount', label: 'Importe', type: 'money' }, { key: 'description', label: 'Descripción' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly txActions: R7Action[] = [{ id: 'cancel', label: 'Anular', show: r => this.canWrite() && r['status'] === 'CONFIRMED' }];
  protected readonly stmtCols: R7Column[] = [{ key: 'fileName', label: 'Archivo' }, { key: 'periodFrom', label: 'Desde' }, { key: 'periodTo', label: 'Hasta' }, { key: 'openingBalance', label: 'Saldo inicial', type: 'money' }, { key: 'closingBalance', label: 'Saldo final', type: 'money' }, { key: 'lines', label: 'Líneas', type: 'number' }, { key: 'pending', label: 'Pendientes', type: 'number' }];
  protected readonly stmtActions: R7Action[] = [{ id: 'lines', label: 'Ver líneas' }];
  protected readonly lineCols: R7Column[] = [{ key: 'date', label: 'Fecha' }, { key: 'description', label: 'Descripción' }, { key: 'reference', label: 'Referencia' }, { key: 'amount', label: 'Monto', type: 'money' }, { key: 'status', label: 'Estado', type: 'badge' }];
  protected readonly lineActions: R7Action[] = [{ id: 'suggest', label: 'Sugerencias', show: r => this.canWrite() && r['status'] === 'PENDING' }, { id: 'ignore', label: 'Ignorar', show: r => this.canWrite() && r['status'] === 'PENDING' }, { id: 'unmatch', label: 'Deshacer', show: r => this.canWrite() && r['status'] === 'MATCHED' }];
  protected readonly pendingLineCols: R7Column[] = [{ key: 'date', label: 'Fecha' }, { key: 'description', label: 'Descripción' }, { key: 'amount', label: 'Monto', type: 'money' }];
  protected readonly unmatchedCols: R7Column[] = [{ key: 'date', label: 'Fecha' }, { key: 'kind', label: 'Origen', type: 'badge' }, { key: 'description', label: 'Descripción' }, { key: 'amount', label: 'Monto', type: 'money' }];
  protected readonly fundCols: R7Column[] = [{ key: 'code', label: 'Fondo' }, { key: 'seller', label: 'Vendedor' }, { key: 'collected', label: 'Cobrado', type: 'money' }, { key: 'remitted', label: 'Rendido', type: 'money' }, { key: 'pending', label: 'Pendiente de rendir', type: 'money' }];
  protected readonly recCols: R7Column[] = [{ key: 'code', label: 'Cuenta financiera' }, { key: 'ledgerAccount', label: 'Cuenta contable' }, { key: 'auxiliary', label: 'Auxiliar', type: 'money' }, { key: 'ledger', label: 'Mayor', type: 'money' }, { key: 'difference', label: 'Diferencia', type: 'money' }];

  ngOnInit(): void { this.loadAccounts(); }
  protected go(t: Tab): void { this.tab.set(t); this.error.set(null); if (t === 'ledger') this.loadLedger(); if (t === 'transactions') this.load(this.api.get('treasury/transactions'), r => this.txs.set(r)); if (t === 'funds') this.load(this.api.get('treasury/seller-funds'), r => this.funds.set(r)); if (t === 'reconciliation') this.load(this.api.get<Row>('treasury/reconciliation'), r => this.rec.set(r['rows'])); }
  protected loadAccounts(): void { this.load(this.api.get('treasury/accounts'), r => this.accounts.set(r)); }
  protected loadLedger(): void { this.load(this.api.get('treasury/ledger', { accountId: this.filter['accountId'], from: this.filter['from'], to: this.filter['to'] }), r => this.ledger.set(r)); }
  protected isTransfer(): boolean { return ['TRANSFER', 'SELLER_REMITTANCE'].includes(this.form['type']); }
  protected needsCounterpart(): boolean { return ['OTHER_INCOME', 'OTHER_EXPENSE'].includes(this.form['type']) || (this.form['type'] === 'OPENING_BALANCE' && this.form['recognition'] === 'POST_NEW'); }
  protected openAccount(): void {
    this.form = { type: 'BANK', currencyCode: 'PEN', accountId: '', cashFlowCategory: '' };
    this.load(this.api.get('accounts'), r => { this.ledgerAccountsAll.set(r); this.ledgerAccounts.set(r.filter(a => a['type'] === 'ASSET')); });
    this.load(this.api.get('users/lookup'), r => this.users.set(r));
    this.accountOpen.set(true);
  }
  protected saveAccount(): void {
    const f = this.form;
    const body: Row = { code: f['code'], name: f['name'], type: f['type'], currencyCode: f['currencyCode'], accountId: f['accountId'] };
    for (const k of ['custodianUserId', 'bankName', 'accountNumber']) if (f[k]) body[k] = f[k];
    if (f['receivesCollections']) body['receivesCollections'] = true;
    if (f['allowOverdraft']) body['allowOverdraft'] = true;
    if (f['cashFlowCategory']) body['cashFlowCategory'] = f['cashFlowCategory'];
    this.run(this.api.post('treasury/accounts', body), 'Cuenta financiera creada.', () => { this.accountOpen.set(false); this.loadAccounts(); });
  }
  protected onAccount(e: { id: string; row: Row }): void {
    if (e.id === 'toggle') this.run(this.api.patch(`treasury/accounts/${e.row['id']}`, { status: e.row['status'] === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }), 'Estado actualizado.', () => this.loadAccounts());
  }
  protected openTx(): void {
    this.form = { type: 'TRANSFER', financialAccountId: '', counterAccountId: '', transactionDate: new Date().toISOString().slice(0, 10), recognition: 'LINK_EXISTING' };
    this.load(this.api.get('accounts'), r => this.ledgerAccountsAll.set(r.filter(a => a['status'] === 'ACTIVE' && a['isPostable'] !== false)));
    this.txOpen.set(true);
  }
  protected saveTx(): void {
    const f = this.form;
    const body: Row = { type: f['type'], financialAccountId: f['financialAccountId'], amount: f['amount'], transactionDate: f['transactionDate'], description: f['description'] };
    for (const k of ['counterAccountId', 'counterAmount', 'exchangeRate', 'counterpartAccountId']) if (f[k]) body[k] = f[k];
    if (f['type'] === 'OPENING_BALANCE') body['recognition'] = f['recognition'];
    this.run(this.api.post('treasury/transactions', body), 'Movimiento registrado.', () => { this.txOpen.set(false); this.go('transactions'); this.loadAccounts(); });
  }
  protected onTx(e: { id: string; row: Row }): void {
    this.ask({ title: `Anular movimiento ${e.row['number']}`, fields: [{ key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 10 }], confirmLabel: 'Anular' }, v =>
      this.run(this.api.post(`treasury/transactions/${e.row['id']}/cancel`, { reason: v['reason'] }), 'Movimiento anulado.', () => { this.go('transactions'); this.loadAccounts(); }));
  }
  // extractos
  protected loadStatements(): void { this.lines.set([]); this.stmtId = ''; this.preview.set(null); this.reloadBank(); }
  private reloadBank(): void { if (!this.stmtAccountId) { this.statements.set([]); this.bankRec.set(null); return; } this.load(this.api.get(`treasury/accounts/${this.stmtAccountId}/statements`), r => this.statements.set(r)); this.load(this.api.get<Row>(`treasury/accounts/${this.stmtAccountId}/bank-reconciliation`), r => this.bankRec.set(r)); }
  protected onFile(ev: Event): void { this.file = (ev.target as HTMLInputElement).files?.[0] ?? null; this.preview.set(null); }
  protected previewFile(): void { if (this.file) this.load(this.api.upload<Row>(`treasury/accounts/${this.stmtAccountId}/statements/preview`, this.file), r => this.preview.set(r)); }
  protected importFile(): void { if (this.file) this.run(this.api.upload<Row>(`treasury/accounts/${this.stmtAccountId}/statements`, this.file, { openingBalance: this.openingBalance }), 'Extracto importado.', () => { this.file = null; this.loadStatements(); }); }
  protected openLines(id: string): void { this.stmtId = id; this.load(this.api.get(`treasury/statements/${id}/lines`), r => this.lines.set(r)); }
  protected onLine(e: { id: string; row: Row }): void {
    const id = e.row['id'] as string;
    if (e.id === 'ignore') this.ask({ title: 'Ignorar línea del extracto', fields: [{ key: 'reason', label: 'Motivo', type: 'textarea', required: true, minLength: 5 }], confirmLabel: 'Ignorar' }, v => this.run(this.api.post(`treasury/lines/${id}/ignore`, { reason: v['reason'] }), 'Línea ignorada.', () => this.refreshLines()));
    if (e.id === 'unmatch') { const m = (e.row['matches'] as Row[])[0]; if (m) this.run(this.api.delete(`treasury/matches/${m['id']}`), 'Conciliación deshecha.', () => this.refreshLines()); }
    if (e.id === 'suggest') this.load(this.api.get(`treasury/lines/${id}/suggestions`), s => {
      if (!s.length) { this.error.set('Sin sugerencias para esta línea; concilie manualmente desde el libro.'); return; }
      const top = s[0];
      this.ask({ title: 'Confirmar conciliación sugerida', message: `Conciliar con: ${top['description']} (${top['date']}) por ${top['amount']}`, fields: [], confirmLabel: 'Conciliar' }, () => this.run(this.api.post(`treasury/lines/${id}/matches`, { sourceKind: top['kind'], sourceId: top['sourceId'] }), 'Línea conciliada.', () => this.refreshLines()));
    });
  }
  private refreshLines(): void { if (this.stmtId) this.openLines(this.stmtId); this.reloadBank(); }
}
