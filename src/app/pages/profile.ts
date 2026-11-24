import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ForumStore } from '../core/forum-store';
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
  private fb = inject(FormBuilder);
  private confirm = inject(Confirmation);
  private router = inject(Router);
  form = this.fb.nonNullable.group({
    name: [this.store.currentUser()?.name ?? '', trimmedLength(2, 100)],
    email: [this.store.currentUser()?.email ?? '', [Validators.required, emailFormat]],
  });
  passwordForm = this.fb.nonNullable.group(
    {
      current: ['', Validators.required],
      password: ['', [Validators.required, strongPassword]],
      confirm: ['', Validators.required],
    },
    { validators: equalPasswords },
  );
  async save() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    await this.store.perform(
      () => this.store.engine.updateProfile(v.name, v.email),
      'Tu perfil está actualizado.',
    );
  }
  async changePassword() {
    this.passwordForm.markAllAsTouched();
    if (this.passwordForm.invalid) return;
    const v = this.passwordForm.getRawValue();
    if (
      await this.store.perform(
        () => this.store.engine.changePassword(v.current, v.password),
        'Contraseña actualizada.',
      )
    )
      this.passwordForm.reset();
  }
  async deactivate() {
    if (
      !(await this.confirm.ask(
        '¿Dar de baja tu cuenta?',
        'Tu sesión se cerrará y no podrás volver a entrar con esta cuenta. Tus aportes se conservarán.',
      ))
    )
      return;
    if (
      await this.store.perform(
        () => this.store.engine.deactivateUser(this.store.currentUser()!.id),
        'Tu cuenta fue dada de baja.',
      )
    )
      await this.router.navigateByUrl('/');
  }
}
