import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { finalize, take } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { NavigationItem, UserRole } from '../../core/models/navigation.model';
import { SireDemoService } from '../../features/sire-demo/sire-demo.service';
import { visibleErrorSignal } from '../../core/notifications/notification.service';
import { shortDate } from '../../features/commercial/commercial.util';

interface NavigationSection {
  label: string;
  items: NavigationItem[];
}

/** Iconos de trazo (24px, stroke 1.8) — un solo estilo para toda la navegación. */
const ICONS: Record<string, string> = {
  grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM13 13h7v7h-7zM4 13h7v7H4z"/>',
  cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M3 4h2l2.2 11.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.2L21 8H6"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  layers: '<path d="M12 3 2 8l10 5 10-5z"/><path d="M2 13l10 5 10-5M2 18l10 5 10-5"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M16 5.5a3.2 3.2 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  receipt: '<path d="M5 3h14v18l-2.3-1.5L14 21l-2-1.4L10 21l-2.7-1.5L5 21z"/><path d="M9 8h6M9 12h6"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h12v4M3 7v10a2 2 0 0 0 2 2h14V9H5a2 2 0 0 1-2-2z"/><circle cx="16.5" cy="14" r="1.2"/>',
  cash: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h.01M17 15h.01"/><circle cx="12" cy="12" r="3"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v17h4.5A2.5 2.5 0 0 1 20 22z"/>',
  chart: '<path d="M4 20V4M4 20h16M8 20v-6M12 20v-9M16 20v-4"/>',
  invoice: '<path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 6.6 19l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3 13.4H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 6.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 10 3.6V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 .9 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  truck: '<path d="M3 6h11v11H3zM14 10h4l3 3v4h-7z"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5V3h6v1.5M9 10h6M9 14h6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
};

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrador',
  SELLER: 'Vendedor',
  WAREHOUSE: 'Almacén',
  MANAGEMENT: 'Gerencia',
  ACCOUNTANT: 'Contador',
  PURCHASING: 'Compras',
};

@Component({
  selector: 'app-shell',
  imports: [FormsModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShellComponent implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly sire = inject(SireDemoService);
  protected readonly menuOpen = signal(false);
  protected readonly switchingRole = signal(false);
  protected readonly roleError = visibleErrorSignal();
  protected readonly sireAvailable = signal(false);
  private readonly roles: UserRole[] = ['ADMIN', 'SELLER', 'WAREHOUSE', 'MANAGEMENT', 'ACCOUNTANT', 'PURCHASING'];

  protected readonly nav: NavigationItem[] = [
    { label: 'Resumen', route: '/dashboard', icon: 'grid', roles: ['ADMIN', 'SELLER', 'WAREHOUSE', 'MANAGEMENT'] },
    { label: 'Punto de venta', route: '/pos', icon: 'cart', roles: ['ADMIN', 'SELLER'] },
    { label: 'Productos', route: '/products', icon: 'box', roles: ['ADMIN', 'SELLER', 'WAREHOUSE', 'MANAGEMENT', 'PURCHASING'] },
    { label: 'Inventario', route: '/inventory', icon: 'layers', roles: ['ADMIN', 'WAREHOUSE', 'MANAGEMENT'] },
    { label: 'Almacenes', route: '/warehouses', icon: 'box', roles: ['ADMIN', 'WAREHOUSE', 'MANAGEMENT', 'SELLER', 'PURCHASING'] },
    { label: 'Transferencias', route: '/transfers', icon: 'layers', roles: ['ADMIN', 'WAREHOUSE', 'MANAGEMENT'] },
    { label: 'Valorización', route: '/inventory-valuation', icon: 'chart', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Clientes', route: '/customers', icon: 'users', roles: ['ADMIN', 'SELLER', 'MANAGEMENT'] },
    { label: 'Cotizaciones', route: '/quotes', icon: 'file', roles: ['ADMIN', 'SELLER', 'MANAGEMENT'] },
    { label: 'Ventas', route: '/sales', icon: 'receipt', roles: ['ADMIN', 'SELLER', 'MANAGEMENT'] },
    { label: 'Pagos', route: '/payments', icon: 'wallet', roles: ['ADMIN', 'SELLER', 'MANAGEMENT'] },
    { label: 'Proveedores', route: '/suppliers', icon: 'truck', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT', 'PURCHASING'] },
    { label: 'Compras', route: '/purchases', icon: 'clipboard', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT', 'PURCHASING'] },
    { label: 'Recepción de mercadería', route: '/purchase-receiving', icon: 'box', roles: ['ADMIN', 'WAREHOUSE', 'MANAGEMENT', 'ACCOUNTANT', 'PURCHASING'] },
    { label: 'Cuentas por pagar', route: '/accounts-payable', icon: 'wallet', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT', 'PURCHASING'] },
    { label: 'Importaciones', route: '/imports', icon: 'truck', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT', 'PURCHASING'] },
    { label: 'Control de importaciones', route: '/import-reports', icon: 'chart', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT', 'PURCHASING'] },
    { label: 'SIRE Demo', route: '/sire-demo', icon: 'file', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'], feature: 'sire-demo' },
    { label: 'Contabilidad', route: '/accounting', icon: 'book', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Plan de cuentas', route: '/chart-of-accounts', icon: 'layers', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Periodos contables', route: '/accounting-periods', icon: 'calendar', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Ejercicios contables', route: '/fiscal-years', icon: 'calendar', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Estados financieros', route: '/financial-statements', icon: 'chart', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Asientos manuales', route: '/manual-journals', icon: 'file', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Libros contables', route: '/accounting-reports', icon: 'chart', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Tesorería', route: '/treasury', icon: 'wallet', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT', 'SELLER'] },
    { label: 'Cuentas por cobrar', route: '/receivables', icon: 'wallet', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT', 'SELLER'] },
    { label: 'Anticipos y gastos', route: '/payables', icon: 'clipboard', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT', 'PURCHASING'] },
    { label: 'Valorización y costos', route: '/valuation', icon: 'box', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT', 'WAREHOUSE'] },
    { label: 'Capitalización de importaciones', route: '/import-capitalization', icon: 'truck', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT', 'PURCHASING'] },
    { label: 'Moneda extranjera', route: '/fx', icon: 'chart', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Activos fijos', route: '/fixed-assets', icon: 'layers', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Conciliaciones', route: '/controls', icon: 'book', roles: ['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'] },
    { label: 'Reportes', route: '/reports', icon: 'chart', roles: ['ADMIN', 'MANAGEMENT', 'SELLER'] },
    { label: 'Comprobantes', route: '/electronic-documents', icon: 'invoice', roles: ['ADMIN', 'SELLER', 'MANAGEMENT'] },
    { label: 'Usuarios', route: '/users', icon: 'users', roles: ['ADMIN'] },
    { label: 'Configuración', route: '/settings', icon: 'settings', roles: ['ADMIN', 'MANAGEMENT'] },
  ];

  private readonly navSections: NavigationSection[] = [
    { label: 'Operación', items: this.nav.filter(item => ['/dashboard', '/pos', '/quotes', '/sales'].includes(item.route)) },
    { label: 'Catálogo', items: this.nav.filter(item => ['/products', '/inventory', '/warehouses', '/transfers', '/inventory-valuation', '/valuation', '/customers'].includes(item.route)) },
    { label: 'Compras', items: this.nav.filter(item => ['/suppliers', '/purchases', '/purchase-receiving', '/accounts-payable', '/payables', '/imports', '/import-reports', '/import-capitalization'].includes(item.route)) },
    { label: 'Finanzas', items: this.nav.filter(item => ['/payments', '/receivables', '/treasury', '/accounting', '/controls', '/fx', '/fixed-assets', '/chart-of-accounts', '/accounting-periods', '/fiscal-years', '/financial-statements', '/manual-journals', '/accounting-reports', '/reports', '/electronic-documents', '/sire-demo'].includes(item.route)) },
    { label: 'Administración', items: this.nav.filter(item => ['/users', '/settings'].includes(item.route)) },
  ];

  protected readonly visibleNavSections = computed(() =>
    this.navSections
      .map(section => ({ ...section, items: section.items.filter(item => item.roles.includes(this.auth.role()) && (item.feature !== 'sire-demo' || this.sireAvailable())) }))
      .filter(section => section.items.length > 0),
  );

  ngOnInit(): void {
    this.refreshSireAvailability();
  }

  private refreshSireAvailability(): void {
    this.sireAvailable.set(false);
    if (!['ADMIN', 'MANAGEMENT', 'ACCOUNTANT'].includes(this.auth.role())) return;
    this.sire.context().pipe(take(1)).subscribe({ next: () => this.sireAvailable.set(true), error: () => this.sireAvailable.set(false) });
  }

  protected readonly todayLabel = shortDate(new Date().toISOString());

  private readonly iconCache = new Map<string, SafeHtml>();

  protected icon(name: string): SafeHtml {
    if (!this.iconCache.has(name)) {
      const body = ICONS[name] ?? ICONS['grid'];
      const svg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
      this.iconCache.set(name, this.sanitizer.bypassSecurityTrustHtml(svg));
    }
    return this.iconCache.get(name)!;
  }

  protected roleLabel(role: UserRole): string {
    return ROLE_LABELS[role];
  }

  protected switchRole(role: UserRole): void {
    if (role === this.auth.role() || this.switchingRole()) return;
    this.switchingRole.set(true);
    this.roleError.set(null);
    this.auth.switchRole(role).pipe(take(1), finalize(() => this.switchingRole.set(false))).subscribe({
      next: session => { this.refreshSireAvailability(); this.router.navigateByUrl(session.role === 'ACCOUNTANT' ? '/accounting' : session.role === 'PURCHASING' ? '/purchases' : session.role === 'WAREHOUSE' ? '/purchase-receiving' : '/dashboard'); },
      error: () => this.roleError.set('No se pudo cambiar el rol activo.'),
    });
  }

  protected logout(): void {
    this.auth.logout().pipe(take(1)).subscribe({
      next: () => this.router.navigateByUrl('/login'),
      error: () => this.router.navigateByUrl('/login'),
    });
  }
}
