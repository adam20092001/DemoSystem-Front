import { displayDate, parseDisplayDate } from '../../shared/input-format.util';
import type { ChartAccount, ManualJournalLine } from './accounting.model';

export const MAX_JOURNAL_LINES = 50;

export function limaDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-');
}

export function validAccountingDate(value: string): boolean {
  return !!value && parseDisplayDate(displayDate(value)) === value;
}

export function rangeIssue(from: string, to: string, required = true): string | null {
  if (((required || from) && !validAccountingDate(from)) || ((required || to) && !validAccountingDate(to))) {
    return 'Ingresa fechas válidas.';
  }
  return from && to && from > to ? 'La fecha Desde no puede ser posterior a Hasta.' : null;
}

export function amountCents(value: string): bigint | null {
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

export function decimalCents(value: bigint): string {
  const absolute = value < 0n ? -value : value;
  return (value < 0n ? '-' : '') + (absolute / 100n) + '.' + String(absolute % 100n).padStart(2, '0');
}

export function displayAccountingAmount(value: string): string {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) return '—';
  const [whole, fraction = ''] = value.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction.padEnd(2, '0');
}

export function lineIssues(line: ManualJournalLine, posting: boolean): string[] {
  const result: string[] = [];
  const debit = amountCents(line.debitAmount);
  const credit = amountCents(line.creditAmount);
  if (!line.accountId) result.push('Selecciona una cuenta.');
  if (debit === null || credit === null) result.push('Ingresa importes válidos, sin negativos y con hasta dos decimales.');
  else if (debit > 0n && credit > 0n) result.push('Registra el importe solo en Debe o en Haber.');
  else if (posting && debit === 0n && credit === 0n) result.push('La línea no puede quedar en cero al contabilizar.');
  return result;
}

export function journalTotals(lines: readonly ManualJournalLine[]): { debit: bigint; credit: bigint } | null {
  let debit = 0n, credit = 0n;
  for (const line of lines) {
    const d = amountCents(line.debitAmount), c = amountCents(line.creditAmount);
    if (d === null || c === null) return null;
    debit += d;
    credit += c;
  }
  return { debit, credit };
}

export function postingIssue(lines: readonly ManualJournalLine[], accounts: readonly ChartAccount[]): string | null {
  if (lines.length < 2 || lines.length > MAX_JOURNAL_LINES) return 'El asiento debe tener entre 2 y 50 líneas.';
  for (const [index, line] of lines.entries()) {
    const issue = lineIssues(line, true)[0];
    if (issue) return 'Línea ' + (index + 1) + ': ' + issue;
    if (!accounts.some(account => account.id === line.accountId && account.status === 'ACTIVE' && account.isPostable)) {
      return 'Línea ' + (index + 1) + ': selecciona una cuenta activa que admita movimientos.';
    }
  }
  const totals = journalTotals(lines);
  return totals && totals.debit === totals.credit ? null : 'El total del Debe debe ser igual al total del Haber.';
}

export function canUseParent(accounts: readonly ChartAccount[], candidate: ChartAccount, accountId?: string): boolean {
  if (candidate.status !== 'ACTIVE' || candidate.isPostable) return false;
  const seen = new Set<string>();
  let cursor: ChartAccount | undefined = candidate;
  while (cursor) {
    if (cursor.id === accountId || seen.has(cursor.id)) return false;
    seen.add(cursor.id);
    const parentId: string | null = cursor.parentId;
    cursor = accounts.find(account => account.id === parentId);
  }
  return true;
}
