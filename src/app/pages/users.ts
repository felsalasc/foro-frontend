import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ForumStore } from '../core/forum-store';
import { Role } from '../core/models';
import { emailFormat, strongPassword, trimmedLength } from '../core/validators';
import { Confirmation } from '../shared/confirm-dialog';
import { FieldErrors } from '../shared/field-errors';
import { PasswordRules } from '../shared/password-rules';
@Component({
  selector: 'app-users',
  imports: [FormsModule, ReactiveFormsModule, FieldErrors, PasswordRules],
  templateUrl: './users.html',
})
export class Users {
  store = inject(ForumStore);
  private fb = inject(FormBuilder);
  private confirm = inject(Confirmation);
  private router = inject(Router);
  query = signal('');
  editing = signal<number | null>(null);
  showForm = signal(false);
  rows = computed(() => {
    this.store.revision();
    return this.store.engine.state.users.filter((u) =>
      `${u.name} ${u.email}`
        .toLocaleLowerCase('es')
        .includes(this.query().trim().toLocaleLowerCase('es')),
    );
  });
  form = this.fb.nonNullable.group({
    name: ['', trimmedLength(2, 100)],
    email: ['', [Validators.required, emailFormat]],
    role: ['USUARIO' as Role, Validators.required],
    password: ['', [Validators.required, strongPassword]],
  });
  edit(id?: number) {
    const user = this.store.engine.state.users.find((u) => u.id === id);
    this.editing.set(id ?? null);
    this.showForm.set(true);
    this.form.reset({
      name: user?.name ?? '',
      email: user?.email ?? '',
      role: user?.role ?? 'USUARIO',
      password: '',
    });
    this.form.controls.password.setValidators(id ? [] : [Validators.required, strongPassword]);
    this.form.controls.password.updateValueAndValidity();
    queueMicrotask(() => document.getElementById('user-name')?.focus());
  }
  async save() {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    if (
      await this.store.perform(
        () => this.store.engine.saveUser(this.form.getRawValue(), this.editing() ?? undefined),
        'Usuario guardado.',
      )
    ) {
      this.showForm.set(false);
      if (this.store.currentUser()?.role !== 'ADMINISTRADOR') await this.router.navigateByUrl('/');
    }
  }
  async deactivate(id: number) {
    if (
      !(await this.confirm.ask(
        '¿Desactivar esta cuenta?',
        'La persona no podrá iniciar sesión. Sus temas y comentarios se conservarán.',
      ))
    )
      return;
    if (await this.store.perform(() => this.store.engine.deactivateUser(id), 'Cuenta desactivada.'))
      if (!this.store.currentUser()) await this.router.navigateByUrl('/');
  }
}
