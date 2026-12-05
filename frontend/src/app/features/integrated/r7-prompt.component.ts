import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

export interface PromptField {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'select' | 'textarea' | 'date';
  required?: boolean;
  minLength?: number;
  value?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
}
export interface PromptConfig {
  title: string;
  message?: string;
  fields: PromptField[];
  confirmLabel?: string;
}

/** Modal del sistema para pedir motivos, importes y confirmaciones (reemplaza a los diálogos nativos del navegador). */
@Component({
  selector: 'app-r7-prompt',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (config(); as c) { <div class="backdrop"><form class="dialog dialog--small" role="dialog" aria-modal="true" [attr.aria-label]="c.title" (submit)="submit($event)"><header class="dialog__head"><h2>{{ c.title }}</h2><button class="dialog__close" type="button" (click)="cancelled.emit()">×</button></header>
<div class="dialog__body">@if (c.message) { <p>{{ c.message }}</p> }
@for (f of c.fields; track f.key) { <label class="field"><span>{{ f.label }}{{ f.required ? ' *' : '' }}</span>
@if (f.type === 'textarea') { <textarea class="input" [name]="f.key" [(ngModel)]="values[f.key]" [placeholder]="f.placeholder ?? ''" maxlength="300"></textarea> }
@else if (f.type === 'select') { <select class="input" [name]="f.key" [(ngModel)]="values[f.key]"><option value="">Seleccione</option>@for (o of f.options ?? []; track o.value) { <option [value]="o.value">{{ o.label }}</option> }</select> }
@else { <input class="input" [name]="f.key" [type]="f.type === 'number' ? 'text' : (f.type ?? 'text')" [attr.inputmode]="f.type === 'number' ? 'decimal' : null" [(ngModel)]="values[f.key]" [placeholder]="f.placeholder ?? ''"> }
</label> }
@if (error()) { <div class="notice notice--error" role="alert">{{ error() }}</div> }</div>
<footer class="dialog__foot"><button class="btn btn--ghost" type="button" (click)="cancelled.emit()">Cancelar</button><button class="btn btn--primary" type="submit">{{ c.confirmLabel ?? 'Confirmar' }}</button></footer></form></div> }`,
})
export class R7PromptComponent {
  readonly config = input<PromptConfig | null>(null);
  readonly submitted = output<Record<string, string>>();
  readonly cancelled = output<void>();
  protected readonly error = signal<string | null>(null);
  protected values: Record<string, string> = {};

  constructor() {
    effect(() => {
      const c = this.config();
      this.error.set(null);
      this.values = Object.fromEntries((c?.fields ?? []).map(f => [f.key, f.value ?? '']));
    });
  }

  protected submit(event: Event): void {
    event.preventDefault();
    for (const f of this.config()?.fields ?? []) {
      const v = (this.values[f.key] ?? '').trim();
      if (f.required && !v) { this.error.set(`${f.label}: es obligatorio.`); return; }
      if (f.minLength && v.length < f.minLength) { this.error.set(`${f.label}: indique al menos ${f.minLength} caracteres.`); return; }
      if (f.type === 'number' && v && !/^\d+(\.\d{1,8})?$/.test(v)) { this.error.set(`${f.label}: ingrese un número válido.`); return; }
    }
    this.submitted.emit(Object.fromEntries(Object.entries(this.values).map(([k, v]) => [k, v.trim()])));
  }
}
