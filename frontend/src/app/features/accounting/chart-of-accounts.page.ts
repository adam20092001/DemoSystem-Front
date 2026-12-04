import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, take } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PaginatedResponse } from '../../core/models/paginated-response.model';
import { requestErrorMessage } from '../commercial/commercial.util';
import { AccountType, AccountingSystemKey, ChartAccount } from './accounting.model';
import { AccountingService } from './accounting.service';
import { canUseParent } from './accounting-validation';

const KEY_LABELS: Record<AccountingSystemKey, string> = {
  CASH: 'Caja', BANK: 'Bancos', ACCOUNTS_RECEIVABLE: 'Cuentas por cobrar', VAT_PAYABLE: 'IGV por pagar',
  SALES_REVENUE: 'Ingresos por ventas', DISCOUNTS: 'Descuentos sobre ventas', ACCOUNTS_PAYABLE: 'Cuentas por pagar',
  VAT_RECEIVABLE: 'IGV crédito fiscal', PURCHASE_RESALE_INVENTORY: 'Mercadería para reventa',
  PURCHASE_INTERNAL_CONSUMPTION: 'Consumo interno', PURCHASE_FIXED_ASSET: 'Activos fijos',
  PURCHASE_OPERATING_EXPENSE: 'Gastos operativos', PURCHASE_OTHER: 'Otras compras', COST_OF_GOODS_SOLD: 'Costo de ventas',
  FX_GAIN_REALIZED: 'Ganancia por diferencia de cambio', FX_LOSS_REALIZED: 'Pérdida por diferencia de cambio',
};

@Component({ selector: 'app-chart-of-accounts', imports: [FormsModule], templateUrl: './chart-of-accounts.page.html', styleUrls: ['../commercial/commercial-page.shared.scss', './accounting.page.scss'], changeDetection: ChangeDetectionStrategy.OnPush })
export class ChartOfAccountsPage implements OnInit {
  private readonly api = inject(AccountingService);
  private readonly auth = inject(AuthService);
  protected readonly canWrite = computed(() => this.auth.role() === 'ADMIN');
  protected readonly result = signal<PaginatedResponse<ChartAccount> | null>(null);
  protected readonly allAccounts = signal<ChartAccount[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<ChartAccount | null>(null);
  protected readonly automaticKeys = Object.keys(KEY_LABELS) as AccountingSystemKey[];
  protected readonly pending = signal<{ title: string; description: string; run: () => void } | null>(null);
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
        this.mapping = Object.fromEntries(this.automaticKeys.map(key => [key, accounts.find(account => account.systemKey === key)?.id ?? '']));
        this.allAccounts.set(accounts);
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
    this.form = { code: account.code, name: account.name, type: account.type, parentId: account.parentId ?? '', isPostable: account.isPostable };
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
    const body = { code, name, type: this.form.type, parentId: parentId || undefined, isPostable: this.form.isPostable };
    this.busy.set(true); this.formError.set(null);
    (editing ? this.api.updateChartAccount(editing.id, { name, type: body.type, parentId: parentId || null, isPostable: body.isPostable }) : this.api.createChartAccount(body))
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
    this.formError.set(null);
    this.pending.set({
      title: 'Confirmar asignación automática',
      description: this.keyLabel(key) + ' → ' + account.code + ' · ' + account.name + '. Se aplicará a los asientos nuevos.',
      run: () => this.run(this.api.assignSystemKey(key, account.id), 'Asignación actualizada.'),
    });
  }
  private run(request: ReturnType<AccountingService['assignSystemKey']>, message: string): void {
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
  protected keyLabel(key: AccountingSystemKey): string { return KEY_LABELS[key]; }
  protected typeLabel(type: AccountType): string { return ({ ASSET: 'Activo', LIABILITY: 'Pasivo', REVENUE: 'Ingreso', CONTRA_REVENUE: 'Contra ingreso', EQUITY: 'Patrimonio', EXPENSE: 'Gasto', COST: 'Costo' })[type]; }
  protected assignable(key: AccountingSystemKey): ChartAccount[] {
    return (this.allAccounts() ?? []).filter(account =>
      account.systemKey === key || account.status === 'ACTIVE' && account.isPostable && !account.systemKey);
  }
  protected hasAssignment(key: AccountingSystemKey): boolean {
    return !!this.allAccounts()?.some(account => account.systemKey === key && account.id === this.mapping[key]);
  }
}
function emptyForm(): { code: string; name: string; type: AccountType; parentId: string; isPostable: boolean } {
  return { code: '', name: '', type: 'ASSET', parentId: '', isPostable: true };
}
