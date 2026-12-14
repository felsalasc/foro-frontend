import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { RecoveryApi } from '../core/recovery-api';
import { AccountApiError } from '../core/account-api';
import { AccountStore } from '../core/account-store';
import { equalPasswords, strongPassword } from '../core/validators';
import { FieldErrors } from '../shared/field-errors';
import { PasswordRules } from '../shared/password-rules';

@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, FieldErrors, PasswordRules],
  templateUrl: './reset-password.html',
})
export class ResetPassword implements OnInit {
  private api = inject(RecoveryApi);
  private account = inject(AccountStore);
  private destroy = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private location = inject(Location);
  private fb = inject(FormBuilder);
  private token: string | null = null;
  private linkVersion = 0;
  readonly valid = signal(false);
  readonly busy = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);
  form = this.fb.nonNullable.group(
    { password: ['', [Validators.required, strongPassword]], confirm: ['', Validators.required] },
    { validators: equalPasswords },
  );
  constructor() {
    this.destroy.onDestroy(() => {
      this.linkVersion++;
      this.token = null;
      this.form.reset();
    });
  }
  ngOnInit(): void {
    this.route.fragment.pipe(takeUntilDestroyed(this.destroy)).subscribe((fragment) => {
      this.linkVersion++;
      this.token = null;
      this.valid.set(false);
      this.busy.set(false);
      this.done.set(false);
      this.error.set(null);
      this.form.reset();
      const params = new URLSearchParams(fragment ?? '');
      const values = params.getAll('token');
      if (params.size === 1 && values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0])) {
        this.token = values[0];
        this.valid.set(true);
      }
      this.location.replaceState('/restablecer');
    });
  }
  async submit(): Promise<void> {
    if (this.busy() || this.done() || !this.token || this.destroy.destroyed) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const token = this.token;
    const version = this.linkVersion;
    const password = this.form.controls.password.value;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.reset(token, password);
      if (this.destroy.destroyed || version !== this.linkVersion) return;
      this.token = null;
      this.form.reset();
      this.done.set(true);
      if (this.account.hasSession()) void this.account.refreshIdentity().catch(() => undefined);
    } catch (error) {
      if (this.destroy.destroyed || version !== this.linkVersion) return;
      this.error.set(
        error instanceof Error ? error.message : 'No se pudo restablecer la contraseña.',
      );
      if (error instanceof AccountApiError && error.fields['passwordNuevo'])
        this.form.controls.password.setErrors({ server: error.fields['passwordNuevo'] });
    } finally {
      if (version === this.linkVersion) this.busy.set(false);
    }
  }
}
