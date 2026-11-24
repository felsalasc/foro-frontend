import { describe, it, expect } from 'vitest';
import { FormControl, FormGroup } from '@angular/forms';
import { strongPassword, trimmedLength, equalPasswords, emailFormat } from './validators';
describe('Validaciones de formularios', () => {
  it('espacios no cuentan como comentario o nombre', () => {
    expect(trimmedLength(1, 2000)(new FormControl('   '))).toBeTruthy();
    expect(trimmedLength(2, 100)(new FormControl(' A '))).toBeTruthy();
    expect(trimmedLength(2, 100)(new FormControl(' Ana '))).toBeNull();
  });
  it('contraseña exige todas las reglas y admite la válida', () => {
    for (const value of [
      'abcdefgh1!',
      'ABCDEFGH1!',
      'Abcdefghi!',
      'Abcdefgh12',
      'Ab1!',
      'Clave 123!',
      'A'.repeat(65),
    ])
      expect(strongPassword(new FormControl(value))).toBeTruthy();
    expect(strongPassword(new FormControl('Arcilla2026!'))).toBeNull();
  });
  it('rechaza confirmación que no coincide', () => {
    const form = new FormGroup({
      password: new FormControl('Arcilla2026!'),
      confirm: new FormControl('OtraClave1!'),
    });
    expect(equalPasswords(form)).toBeTruthy();
    form.controls.confirm.setValue('Arcilla2026!');
    expect(equalPasswords(form)).toBeNull();
  });
  it('correo normalizado admite espacios exteriores y rechaza formato incorrecto', () => {
    expect(emailFormat(new FormControl(' USER@NEXO.TEST '))).toBeNull();
    expect(emailFormat(new FormControl('ADMIN'))).toBeTruthy();
    expect(emailFormat(new FormControl('user @nexo.test'))).toBeTruthy();
  });
});
