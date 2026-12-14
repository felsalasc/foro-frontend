import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ForumStore } from '../core/forum-store';
import { AccountStore } from '../core/account-store';
import { AccountApiError } from '../core/account-api';
import { UserAdminStore } from '../core/user-admin-store';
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
export class Users implements OnInit {
  store = inject(ForumStore);
  account = inject(AccountStore);
  admin = inject(UserAdminStore);
  private fb = inject(FormBuilder);
  private confirm = inject(Confirmation);
  private destroyRef = inject(DestroyRef);
  private version = 0;
  query = signal('');
  editing = signal<number | null>(null);
  showForm = signal(false);
  rows = computed(() =>
    this.admin
      .users()
      .filter((user) =>
        (user.name + ' ' + user.email)
          .toLocaleLowerCase('es')
          .includes(this.query().trim().toLocaleLowerCase('es')),
      ),
  );
  form = this.fb.nonNullable.group({
    name: ['', trimmedLength(1, 100)],
    email: ['', [Validators.required, emailFormat]],
    password: ['', [Validators.required, strongPassword]],
  });
  roleForm = this.fb.nonNullable.group({ role: ['USUARIO' as Role, Validators.required] });
  ngOnInit(): void {
    void this.admin.load();
  }
  edit(id?: number): void {
    if (this.store.busy()) return;
    const user = this.admin.users().find((item) => item.id === id);
    if (id !== undefined && !user) return;
    this.version++;
    this.editing.set(id ?? null);
    this.showForm.set(true);
    this.form.reset({ name: user?.name ?? '', email: user?.email ?? '', password: '' });
    this.roleForm.reset({ role: user?.role ?? 'USUARIO' });
    this.form.controls.password.setValidators(
      id === undefined ? [Validators.required, strongPassword] : [],
    );
    this.form.controls.password.updateValueAndValidity();
    queueMicrotask(() => {
      if (!this.destroyRef.destroyed) document.getElementById('user-name')?.focus();
    });
  }
  close(): void {
    this.version++;
    this.showForm.set(false);
    this.form.reset();
  }
  async save(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const id = this.editing();
    const version = this.version;
    const value = this.form.getRawValue();
    const roleDraft = this.roleForm.controls.role.value;
    const ok = await this.store.perform(
      async () => {
        try {
          if (id === null) await this.admin.create(value);
          else await this.admin.update(id, value.name, value.email);
        } catch (error) {
          if (error instanceof AccountApiError)
            for (const [field, message] of Object.entries(error.fields)) {
              const name = (
                { nombre: 'name', correo: 'email', password: 'password' } as Record<string, string>
              )[field];
              this.form.get(name ?? '')?.setErrors({ server: message });
            }
          throw error;
        }
      },
      id === null ? 'Cuenta creada con rol Usuario.' : 'Datos del usuario guardados.',
    );
    if (ok && !this.destroyRef.destroyed && version === this.version) {
      const current = this.form.getRawValue();
      if (
        current.name === value.name &&
        current.email === value.email &&
        current.password === value.password &&
        this.roleForm.controls.role.value === roleDraft
      )
        this.close();
      else
        this.store.notice.set({
          text: 'Se guardaron los datos enviados. Tienes cambios nuevos sin guardar.',
          error: false,
        });
    }
  }
  async saveRole(): Promise<void> {
    this.roleForm.markAllAsTouched();
    const id = this.editing();
    const user = this.admin.users().find((item) => item.id === id);
    if (this.roleForm.invalid || id === null || !user || this.store.busy()) return;
    const role = this.roleForm.controls.role.value;
    const version = this.version;
    const identity = this.account.currentUser();
    if (
      !(await this.confirm.ask(
        '¿Cambiar el rol de ' + user.name + '?',
        'El nuevo rol será ' +
          (role === 'ADMINISTRADOR' ? 'Administrador' : 'Usuario') +
          '. Los datos personales se guardan por separado.',
      ))
    )
      return;
    if (
      this.destroyRef.destroyed ||
      version !== this.version ||
      this.account.currentUser() !== identity
    )
      return;
    await this.store.perform(async () => {
      try {
        await this.admin.changeRole(id, role);
      } catch (error) {
        if (error instanceof AccountApiError && error.fields['rol'])
          this.roleForm.controls.role.setErrors({ server: error.fields['rol'] });
        throw error;
      }
    }, 'Rol actualizado.');
  }
  async deactivate(id: number): Promise<void> {
    const user = this.admin.users().find((item) => item.id === id);
    const identity = this.account.currentUser();
    if (!user || this.store.busy()) return;
    if (
      !(await this.confirm.ask(
        '¿Desactivar la cuenta de ' + user.name + '?',
        'La persona no podrá iniciar sesión. Sus temas y comentarios se conservarán.',
      ))
    )
      return;
    if (this.destroyRef.destroyed || this.account.currentUser() !== identity) return;
    if (await this.store.perform(() => this.admin.deactivate(id), 'Cuenta desactivada.'))
      if (this.editing() === id && !this.destroyRef.destroyed) this.close();
  }
}
