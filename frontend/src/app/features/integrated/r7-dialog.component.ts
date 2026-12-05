import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Diálogo modal con el estilo del sistema; el contenido se proyecta. */
@Component({
  selector: 'app-r7-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="backdrop"><section class="dialog" role="dialog" aria-modal="true" [attr.aria-label]="title()"><header class="dialog__head"><h2>{{ title() }}</h2><button class="dialog__close" type="button" (click)="closed.emit()">×</button></header><div class="dialog__body"><ng-content /></div><footer class="dialog__foot"><button class="btn btn--ghost" type="button" (click)="closed.emit()">Cancelar</button><button class="btn btn--primary" type="button" (click)="confirmed.emit()" [disabled]="busy()">{{ confirmLabel() }}</button></footer></section></div>`,
})
export class R7DialogComponent {
  readonly title = input.required<string>();
  readonly confirmLabel = input('Guardar');
  readonly busy = input(false);
  readonly closed = output<void>();
  readonly confirmed = output<void>();
}
