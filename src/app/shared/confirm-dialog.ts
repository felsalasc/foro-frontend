import {
  Component,
  DestroyRef,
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
    if (this.request()) return Promise.resolve(false);
    return new Promise((resolve) => this.request.set({ title, message, resolve }));
  }
  answer(ok: boolean) {
    const request = this.request();
    this.request.set(null);
    request?.resolve(ok);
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
  private destroy = inject(DestroyRef);
  @ViewChild('dialog', { static: true }) dialog!: ElementRef<HTMLDialogElement>;
  constructor() {
    effect(() => {
      const request = this.confirm.request();
      if (request)
        queueMicrotask(() => {
          if (
            !this.destroy.destroyed &&
            this.confirm.request() === request &&
            !this.dialog.nativeElement.open
          )
            this.dialog.nativeElement.showModal();
        });
      else if (this.dialog?.nativeElement.open) this.dialog.nativeElement.close();
    });
    this.destroy.onDestroy(() => {
      if (this.dialog?.nativeElement.open) this.dialog.nativeElement.close();
      this.confirm.answer(false);
    });
  }
  cancel(event: Event) {
    event.preventDefault();
    this.answer(false);
  }
  answer(ok: boolean) {
    if (this.dialog.nativeElement.open) this.dialog.nativeElement.close();
    this.confirm.answer(ok);
  }
}
