import { Component, Input } from '@angular/core';
import { AbstractControl } from '@angular/forms';
@Component({
  selector: 'app-field-errors',
  template:
    '@if (control?.invalid && control?.touched) { <p class="field-error" role="alert">{{ message() }}</p> }',
})
export class FieldErrors {
  @Input() control: AbstractControl | null = null;
  @Input() id = '';
  message() {
    const e = this.control?.errors;
    if (e?.['server']) return String(e['server']);
    if (e?.['required']) return 'Este campo es obligatorio.';
    if (e?.['email']) return 'Ingresa un correo válido, por ejemplo nombre@dominio.cl.';
    if (e?.['password']) return 'Cumple todas las reglas de contraseña indicadas abajo.';
    if (e?.['minlength']) return `Ingresa al menos ${e['minlength'].requiredLength} caracteres.`;
    if (e?.['maxlength']) return `El máximo es ${e['maxlength'].requiredLength} caracteres.`;
    if (e?.['trimmedLength'])
      return `Usa entre ${e['trimmedLength'].min} y ${e['trimmedLength'].max} caracteres de contenido.`;
    return 'Revisa el valor ingresado.';
  }
}
