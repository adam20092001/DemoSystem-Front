import { signal } from '@angular/core';
import { Observable, finalize, take } from 'rxjs';
import { requestErrorMessage } from '../commercial/commercial.util';
import { PromptConfig } from './r7-prompt.component';

/** Estado común de las páginas R7: aviso, error, ocupado y ejecución de una acción con recarga. */
export abstract class R7Base {
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** Modal de captura/confirmación activo (reemplaza a los diálogos nativos del navegador). */
  protected readonly prompt = signal<PromptConfig | null>(null);
  private promptHandler: ((values: Record<string, string>) => void) | null = null;

  protected ask(config: PromptConfig, handler: (values: Record<string, string>) => void): void {
    this.promptHandler = handler;
    this.prompt.set(config);
  }
  protected submitPrompt(values: Record<string, string>): void {
    const handler = this.promptHandler;
    this.prompt.set(null);
    this.promptHandler = null;
    handler?.(values);
  }
  protected cancelPrompt(): void { this.prompt.set(null); this.promptHandler = null; }

  protected run<T>(obs: Observable<T>, ok: string, then?: (r: T) => void): void {
    this.error.set(null);
    this.notice.set(null);
    this.busy.set(true);
    obs.pipe(take(1), finalize(() => this.busy.set(false))).subscribe({
      next: r => { this.notice.set(ok); then?.(r); },
      error: e => this.error.set(requestErrorMessage(e)),
    });
  }

  protected load<T>(obs: Observable<T>, into: (r: T) => void): void {
    obs.pipe(take(1)).subscribe({ next: into, error: e => this.error.set(requestErrorMessage(e)) });
  }

  protected fmt(value: unknown): string {
    const n = Number(value ?? 0);
    return Number.isFinite(n) ? n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
  }
}
