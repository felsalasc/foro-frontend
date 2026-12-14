import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ForumStore } from '../core/forum-store';
import { AccountStore } from '../core/account-store';
import { AccountApiError } from '../core/account-api';
import { RecoveryApi } from '../core/recovery-api';
import { emailFormat, equalPasswords, strongPassword, trimmedLength } from '../core/validators';
import { FieldErrors } from '../shared/field-errors';
import { PasswordRules } from '../shared/password-rules';
@Component({
  selector: 'app-auth',
  imports: [ReactiveFormsModule, RouterLink, FieldErrors, PasswordRules],
  templateUrl: './auth.html',
})
export class Auth {
  store = inject(ForumStore);
  account = inject(AccountStore);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private recovery = inject(RecoveryApi);
  private destroy = inject(DestroyRef);
  mode: 'login' | 'register' | 'recover' = this.route.snapshot.data['mode'];
  sent = signal(false);
  form = this.fb.nonNullable.group(
    {
      name: ['', this.mode === 'register' ? [trimmedLength(1, 100)] : []],
      email: ['', [Validators.required, emailFormat]],
      password: [
        '',
        this.mode === 'register'
          ? [Validators.required, strongPassword]
          : this.mode === 'login'
            ? [Validators.required]
            : [],
      ],
      confirm: ['', this.mode === 'register' ? [Validators.required] : []],
    },
    { validators: this.mode === 'register' ? equalPasswords : null },
  );
  title =
    this.mode === 'register'
      ? 'Tu lugar en la conversación.'
      : this.mode === 'recover'
        ? 'Volvamos a conectar.'
        : 'Qué bueno encontrarte.';
  async submit() {
    if (this.store.busy()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      queueMicrotask(() => {
        if (!this.destroy.destroyed)
          document.querySelector<HTMLElement>('input.ng-invalid')?.focus();
      });
      return;
    }
    const value = this.form.getRawValue();
    if (this.mode === 'recover') {
      const ok = await this.store.perform(async () => {
        try {
          await this.recovery.request(value.email);
        } catch (error) {
          if (!this.destroy.destroyed && error instanceof AccountApiError && error.fields['correo'])
            this.form.controls.email.setErrors({ server: error.fields['correo'] });
          throw error;
        }
      });
      if (ok && !this.destroy.destroyed) {
        if (this.form.controls.email.value === value.email) this.sent.set(true);
        else
          this.store.notice.set({
            text: 'La solicitud anterior se recibió. El nuevo correo aún no se ha enviado.',
            error: false,
          });
      }
      return;
    }
    const ok = await this.store.perform(
      async () => {
        try {
          if (this.mode === 'register') await this.account.register(value);
          else await this.account.login(value.email, value.password);
        } catch (error) {
          if (!this.destroy.destroyed && error instanceof AccountApiError) {
            for (const [field, message] of Object.entries(error.fields)) {
              const name = (
                { nombre: 'name', correo: 'email', password: 'password' } as Record<string, string>
              )[field];
              this.form.get(name ?? '')?.setErrors({ server: message });
            }
          }
          throw error;
        }
      },
      this.mode === 'register'
        ? 'Tu cuenta está lista. Ya puedes iniciar sesión.'
        : 'Bienvenido a Nexo.',
    );
    if (ok && !this.destroy.destroyed) {
      const destination = this.route.snapshot.queryParamMap.get('returnUrl');
      const safeDestination =
        destination &&
        /^\/(?:perfil|publicar|usuarios|moderacion|temas\/[1-9]\d*(?:\/editar)?)?$/.test(
          destination,
        )
          ? destination
          : '/perfil';
      await this.router.navigateByUrl(this.mode === 'register' ? '/login' : safeDestination);
    }
  }
}
