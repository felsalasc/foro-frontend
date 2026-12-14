import { Component, Input } from '@angular/core';
import { passwordProblems } from '../core/credentials';
@Component({
  selector: 'app-password-rules',
  template:
    '<ul class="password-rules" aria-label="Reglas de contraseña">@for (rule of rules; track rule) { <li [class.met]="!problems().includes(rule)">{{ !problems().includes(rule) ? "✓" : "○" }} {{ rule }}</li> }</ul>',
})
export class PasswordRules {
  @Input() value = '';
  rules = [
    'Entre 8 y 64 caracteres',
    'Hasta 72 bytes UTF-8',
    'Una mayúscula',
    'Una minúscula',
    'Un número',
    'Un carácter especial',
    'Sin espacios',
  ];
  problems() {
    return passwordProblems(this.value);
  }
}
