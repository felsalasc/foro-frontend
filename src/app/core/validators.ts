import { ValidatorFn } from '@angular/forms';
import { passwordProblems } from './credentials';
export const strongPassword: ValidatorFn = (control) =>
  passwordProblems(control.value ?? '').length ? { password: true } : null;
export const emailFormat: ValidatorFn = (control) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((control.value ?? '').trim()) &&
  (control.value ?? '').trim().length <= 254
    ? null
    : { email: true };
export const equalPasswords: ValidatorFn = (form) =>
  form.get('password')?.value === form.get('confirm')?.value ? null : { mismatch: true };
export const trimmedLength =
  (min: number, max: number): ValidatorFn =>
  (control) => {
    const length = (control.value ?? '').trim().length;
    return length >= min && length <= max ? null : { trimmedLength: { min, max } };
  };
