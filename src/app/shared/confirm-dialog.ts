import {
  Component,
  ElementRef,
  Injectable,
  ViewChild,
  effect,
  inject,
  signal,
} from '@angular/core';
@Injectable({ providedIn: 'root' })
export class Confirmation {
  readonly request = signal<{
    title: string;
    message: string;
    resolve: (ok: boolean) => void;
  } | null>(null);
  ask(title: string, message: string): Promise<boolean> {
    return new Promise((resolve) => this.request.set({ title, message, resolve }));
  }
  answer(ok: boolean) {
    this.request()?.resolve(ok);
    this.request.set(null);
  }
}
@Component({
  selector: 'app-confirm-dialog',
  template:
    '<dialog #dialog class="confirm-box" aria-labelledby="confirm-title" aria-describedby="confirm-message" (cancel)="cancel($event)"><h2 id="confirm-title">{{ confirm.request()?.title }}</h2><p id="confirm-message">{{ confirm.request()?.message }}</p><div class="actions mt-4"><button autofocus type="button" class="btn btn-light" (click)="answer(false)">Cancelar</button><button type="button" class="btn btn-primary" (click)="answer(true)">Confirmar</button></div></dialog>',
  styles: 'dialog::backdrop{background:#382a2470}dialog{border:1px solid var(--line)}',
})
export class ConfirmDialog {
  confirm = inject(Confirmation);
  @ViewChild('dialog', { static: true }) dialog!: ElementRef<HTMLDialogElement>;
  constructor() {
    effect(() => {
      const request = this.confirm.request();
      if (request) queueMicrotask(() => this.dialog.nativeElement.showModal());
    });
  }
  cancel(event: Event) {
    event.preventDefault();
    this.answer(false);
  }
  answer(ok: boolean) {
    this.dialog.nativeElement.close();
    this.confirm.answer(ok);
  }
}
