import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, take } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PaginatedResponse } from '../../core/models/paginated-response.model';
import { requestErrorMessage } from '../commercial/commercial.util';
import { AccountType, AccountingSystemKey, CASH_FLOW_CATEGORIES, ChartAccount, STATEMENT_SECTIONS, SystemKeyStatus } from './accounting.model';
import { ChartMaintenanceComponent } from './chart-maintenance.component';
import { AccountingService } from './accounting.service';
import { canUseParent } from './accounting-validation';

@Component({ selector: 'app-chart-of-accounts', imports: [FormsModule, ChartMaintenanceComponent], templateUrl: './chart-of-accounts.page.html', styleUrls: ['../commercial/commercial-page.shared.scss', './accounting.page.scss'], changeDetection: ChangeDetectionStrategy.OnPush })
export class ChartOfAccountsPage implements OnInit {
  private readonly api = inject(AccountingService);
  private readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => ['ADMIN', 'ACCOUNTANT'].includes(this.auth.role() ?? ''));
  protected readonly result = signal<PaginatedResponse<ChartAccount> | null>(null);
  protected readonly allAccounts = signal<ChartAccount[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<ChartAccount | null>(null);
  protected readonly keys = signal<SystemKeyStatus[] | null>(null);
  protected readonly sections = STATEMENT_SECTIONS;
  protected readonly flows = CASH_FLOW_CATEGORIES;
  protected readonly maintenanceOpen = signal(false);
  protected reasonText = '';
  protected readonly pending = signal<{ title: string; description: string; needsReason?: boolean; run: (reason: string) => void } | null>(null);
  protected search = '';
  protected type = '';
  protected status = '';
  protected form = emptyForm();
  protected mapping: Record<string, string> = {};
  private queryRequest = 0;
  private accountRequest = 0;
  private filters = { search: '', type: '', status: '' };

  ngOnInit(): void { this.load(); this.refreshAccounts(); }
  protected apply(event: Event): void {
    event.preventDefault();
    this.filters = { search: this.search.trim(), type: this.type, status: this.status };
    this.load();
  }
  protected load(page = 1): void {
    const request = ++this.queryRequest;
    this.loading.set(true);
    this.api.listChartAccounts({ page, limit: 25, ...this.filters }).pipe(take(1), finalize(() => {
      if (request === this.queryRequest) this.loading.set(false);
    })).subscribe({
      next: value => { if (request === this.queryRequest) this.result.set(value); },
      error: e => { if (request === this.queryRequest) { this.result.set(null); this.error.set(requestErrorMessage(e)); } },
    });
  }
  protected refreshAccounts(): void {
    const request = ++this.accountRequest;
    this.allAccounts.set(null);
    this.api.allChartAccounts().pipe(take(1)).subscribe({
      next: accounts => {
        if (request !== this.accountRequest) return;
        this.allAccounts.set(accounts);
        this.api.systemKeys().pipe(take(1)).subscribe({
          next: keys => {
            if (request !== this.accountRequest) return;
            this.mapping = Object.fromEntries(keys.map(key => [key.key, key.account?.id ?? '']));
            this.keys.set(keys);
          },
          error: e => { if (request === this.accountRequest) this.error.set(requestErrorMessage(e)); },
        });
      },
      error: e => { if (request === this.accountRequest) this.error.set(requestErrorMessage(e)); },
    });
  }
  protected openCreate(): void {
    if (!this.canWrite() || this.busy() || !this.allAccounts()) return;
    this.editing.set(null); this.form = emptyForm(); this.formError.set(null); this.formOpen.set(true);
  }
  protected openEdit(account: ChartAccount): void {
    if (!this.canWrite() || this.busy() || !this.allAccounts()) return;
    this.editing.set(account);
    this.form = { code: account.code, name: account.name, type: account.type, parentId: account.parentId ?? '', isPostable: account.isPostable, statementSection: account.statementSection ?? '', cashFlowCategory: account.cashFlowCategory ?? '', normalBalance: account.normalBalance, reason: '' };
    this.formError.set(null); this.formOpen.set(true);
  }
  protected hasChildren(id?: string): boolean { return !!id && !!this.allAccounts()?.some(account => account.parentId === id); }
  protected parentOptions(): ChartAccount[] {
    const accounts = this.allAccounts() ?? [];
    const editing = this.editing();
    return accounts.filter(account => account.id === editing?.parentId || canUseParent(accounts, account, editing?.id));
  }
  protected save(): void {
    if (!this.canWrite() || this.busy()) return;
    const accounts = this.allAccounts();
    if (!accounts) return;
    const code = this.form.code.trim(), name = this.form.name.trim();
    if (!code || code.length > 20 || !name || name.length > 150) { this.formError.set('Ingresa un código de hasta 20 caracteres y un nombre de hasta 150.'); return; }
    const editing = this.editing();
    const parentId = this.form.parentId;
    const parent = accounts.find(account => account.id === parentId);
    if (!editing && accounts.some(account => account.code.toUpperCase() === code.toUpperCase())) {
      this.formError.set('Ya existe una cuenta con ese código.'); return;
    }
    if (parentId && parentId !== editing?.parentId && (!parent || !canUseParent(accounts, parent, editing?.id))) {
      this.formError.set('La cuenta padre debe ser una agrupadora activa y no puede ser descendiente de esta cuenta.'); return;
    }
    if (editing && this.hasChildren(editing.id) && (parentId !== (editing.parentId ?? '') || this.form.isPostable)) {
      this.formError.set('No cambies la cuenta padre ni habilites movimientos mientras esta cuenta tenga subcuentas.'); return;
    }
    if (editing?.systemKey && !this.form.isPostable) { this.formError.set('Esta cuenta tiene una asignación automática y debe admitir movimientos.'); return; }
    if (this.form.isPostable && !this.form.statementSection && !(editing && editing.isPostable && editing.statementSection === null)) {
      this.formError.set('Selecciona la sección del estado financiero (usa «No aplica» para cuentas de orden u otras que no corresponden a un estado).'); return;
    }
    const classification = {
      ...(this.form.statementSection ? { statementSection: this.form.statementSection } : {}),
      ...(this.form.cashFlowCategory ? { cashFlowCategory: this.form.cashFlowCategory } : {}),
      normalBalance: this.form.normalBalance,
    };
    const body = { code, name, type: this.form.type, parentId: parentId || undefined, isPostable: this.form.isPostable, ...classification };
    this.busy.set(true); this.formError.set(null);
    (editing ? this.api.updateChartAccount(editing.id, { name, type: body.type, parentId: parentId || null, isPostable: body.isPostable, ...classification, ...(this.form.reason.trim() ? { reason: this.form.reason.trim() } : {}) }) : this.api.createChartAccount(body))
      .pipe(take(1), finalize(() => this.busy.set(false))).subscribe({
        next: () => { this.formOpen.set(false); this.changed('Cuenta guardada.'); },
        error: e => this.formError.set(requestErrorMessage(e)),
      });
  }
  protected toggle(account: ChartAccount): void {
    if (!this.canWrite() || this.busy()) return;
    const accounts = this.allAccounts();
    if (!accounts) return;
    const active = account.status === 'INACTIVE';
    if (!active && (account.systemKey || accounts.some(child => child.parentId === account.id && child.status === 'ACTIVE'))) {
      this.error.set('No se puede desactivar una cuenta con asignación automática o subcuentas activas.'); return;
    }
    if (active && account.parentId && !accounts.some(parent => parent.id === account.parentId && parent.status === 'ACTIVE')) {
      this.error.set('Activa primero la cuenta padre.'); return;
    }
    this.formError.set(null);
    this.pending.set({
      title: active ? 'Activar cuenta' : 'Desactivar cuenta',
      description: account.code + ' · ' + account.name,
      run: () => this.run(this.api.setChartAccountActive(account.id, active), active ? 'Cuenta activada.' : 'Cuenta desactivada.'),
    });
  }
  protected assign(key: AccountingSystemKey): void {
    if (!this.canWrite() || this.busy()) return;
    const account = this.assignable(key).find(item => item.id === this.mapping[key]);
    if (!account || account.systemKey === key) return;
    this.formError.set(null); this.reasonText = '';
    this.pending.set({
      title: 'Confirmar asignación automática',
      description: this.keyLabel(key) + ' → ' + account.code + ' · ' + account.name + '. Se aplicará a los asientos nuevos; el historial no cambia.',
      needsReason: true,
      run: reason => this.run(this.api.assignSystemKey(key, account.id, reason), 'Asignación actualizada.'),
    });
  }
  protected unassign(key: SystemKeyStatus): void {
    if (!this.canWrite() || this.busy() || !key.account) return;
    this.formError.set(null); this.reasonText = '';
    this.pending.set({
      title: 'Desasignar clave del motor',
      description: key.label + ' dejará de tener cuenta: los eventos que la usan responderán «falta asignación contable» hasta que se asigne otra.',
      needsReason: true,
      run: reason => this.run(this.api.unassignSystemKey(key.key, reason), 'Clave desasignada.'),
    });
  }
  protected confirmPending(action: { needsReason?: boolean; run: (reason: string) => void }): void {
    if (action.needsReason && !this.reasonText.trim()) { this.formError.set('Ingresa el motivo.'); return; }
    action.run(this.reasonText.trim());
  }
  protected canUnassign(key: SystemKeyStatus): boolean { return !!key.account && (!key.central || this.auth.role() === 'ADMIN'); }
  private run(request: import('rxjs').Observable<unknown>, message: string): void {
    if (!this.canWrite() || this.busy()) return;
    this.busy.set(true); this.formError.set(null);
    request.pipe(take(1), finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.pending.set(null); this.changed(message); },
      error: e => this.formError.set(requestErrorMessage(e)),
    });
  }
  private changed(message: string): void {
    this.error.set(null); this.notice.set(message); this.refreshAccounts(); this.load(this.result()?.page ?? 1);
  }
  protected keyLabel(key: AccountingSystemKey): string { return this.keys()?.find(item => item.key === key)?.label ?? key; }
  protected typeLabel(type: AccountType): string { return ({ ASSET: 'Activo', LIABILITY: 'Pasivo', REVENUE: 'Ingreso', CONTRA_REVENUE: 'Contra ingreso', EQUITY: 'Patrimonio', EXPENSE: 'Gasto', COST: 'Costo', MEMO: 'De orden / transitoria' })[type]; }
  protected assignable(key: AccountingSystemKey): ChartAccount[] {
    return (this.allAccounts() ?? []).filter(account =>
      account.systemKey === key || account.status === 'ACTIVE' && account.isPostable && !account.systemKey);
  }
  protected hasAssignment(key: AccountingSystemKey): boolean {
    return !!this.allAccounts()?.some(account => account.systemKey === key && account.id === this.mapping[key]);
  }
}
function emptyForm(): { code: string; name: string; type: AccountType; parentId: string; isPostable: boolean; statementSection: string; cashFlowCategory: string; normalBalance: 'DEBIT' | 'CREDIT'; reason: string } {
  return { code: '', name: '', type: 'ASSET', parentId: '', isPostable: true, statementSection: '', cashFlowCategory: '', normalBalance: 'DEBIT', reason: '' };
}
