import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ForumStore } from '../core/forum-store';
import { AccountStore } from '../core/account-store';
import { AccountApiError } from '../core/account-api';
import { emailFormat, equalPasswords, strongPassword, trimmedLength } from '../core/validators';
import { FieldErrors } from '../shared/field-errors';
import { PasswordRules } from '../shared/password-rules';
import { Confirmation } from '../shared/confirm-dialog';

@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, FieldErrors, PasswordRules],
  templateUrl: './profile.html',
})
export class Profile {
  store = inject(ForumStore);
  account = inject(AccountStore);
  private fb = inject(FormBuilder);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private confirmation = inject(Confirmation);
  readonly confirming = signal(false);
  form = this.fb.nonNullable.group({
    name: [this.account.currentUser()?.name ?? '', trimmedLength(1, 100)],
    email: [this.account.currentUser()?.email ?? '', [Validators.required, emailFormat]],
  });
  passwordForm = this.fb.nonNullable.group(
    {
      currentPassword: ['', [Validators.required, Validators.maxLength(256)]],
      password: ['', [Validators.required, strongPassword]],
      confirm: ['', Validators.required],
    },
    { validators: equalPasswords },
  );
  constructor() {
    this.destroyRef.onDestroy(() => this.passwordForm.reset());
  }
  async save() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    await this.store.perform(async () => {
      try {
        await this.account.updateProfile(v.name, v.email);
      } catch (error) {
        if (error instanceof AccountApiError) {
          for (const [field, message] of Object.entries(error.fields)) {
            const name = ({ nombre: 'name', correo: 'email' } as Record<string, string>)[field];
            this.form.get(name ?? '')?.setErrors({ server: message });
          }
        }
        throw error;
      }
    }, 'Tu perfil está actualizado.');
  }

  async changePassword(): Promise<void> {
    if (this.store.busy() || this.confirming()) return;
    this.passwordForm.markAllAsTouched();
    if (this.passwordForm.invalid) return;
    const input = this.passwordForm.getRawValue();
    const ok = await this.store.perform(async () => {
      try {
        await this.account.changePassword(input.currentPassword, input.password);
      } catch (error) {
        if (!this.destroyRef.destroyed && error instanceof AccountApiError) {
          for (const [field, message] of Object.entries(error.fields)) {
            const name = (
              { passwordActual: 'currentPassword', passwordNuevo: 'password' } as Record<
                string,
                string
              >
            )[field];
            if (name) this.passwordForm.get(name)?.setErrors({ server: message });
          }
        }
        throw error;
      }
    }, 'Contraseña actualizada. Ingresa con tu nueva contraseña.');
    if (ok && !this.destroyRef.destroyed) {
      this.passwordForm.reset();
      await this.router.navigateByUrl('/login');
    }
  }

  async deactivate(): Promise<void> {
    if (this.store.busy() || this.confirming()) return;
    const identity = this.account.currentUser();
    if (!identity) return;
    this.confirming.set(true);
    try {
      const accepted = await this.confirmation.ask(
        'Desactivar mi cuenta',
        `Se desactivará ${identity.email} y se cerrará tu sesión. Tus aportes se conservarán. No podrás iniciar sesión con esta cuenta. ¿Deseas continuar?`,
      );
      if (!accepted || this.destroyRef.destroyed || this.account.currentUser() !== identity) return;
      if (
        await this.store.perform(
          () => this.account.deactivateSelf(),
          'Tu cuenta está desactivada. Tus aportes se conservaron.',
        )
      )
        if (!this.destroyRef.destroyed) await this.router.navigateByUrl('/login');
    } finally {
      this.confirming.set(false);
    }
  }
}
