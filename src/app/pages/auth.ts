import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ForumStore } from '../core/forum-store';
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
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  mode: 'login' | 'register' | 'recover' = this.route.snapshot.data['mode'];
  sent = signal(false);
  form = this.fb.nonNullable.group(
    {
      name: ['', this.mode === 'register' ? [trimmedLength(2, 100)] : []],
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
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      queueMicrotask(() => document.querySelector<HTMLElement>('input.ng-invalid')?.focus());
      return;
    }
    const value = this.form.getRawValue();
    if (this.mode === 'recover') {
      this.sent.set(true);
      return;
    }
    const ok = await this.store.perform(
      () =>
        this.mode === 'register'
          ? this.store.engine.register(value)
          : this.store.engine.login(value.email, value.password),
      this.mode === 'register'
        ? 'Tu cuenta está lista. Ya puedes iniciar sesión.'
        : 'Bienvenido a Nexo.',
    );
    if (ok) {
      const destination = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/';
      await this.router.navigateByUrl(
        this.mode === 'register'
          ? '/login'
          : destination.startsWith('/') && !destination.startsWith('//')
            ? destination
            : '/',
      );
    }
  }
}
