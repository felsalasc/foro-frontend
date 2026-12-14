import { Credential } from './models';

export function passwordProblems(value: string): string[] {
  const errors: string[] = [];
  if (value.length < 8 || value.length > 64) errors.push('Entre 8 y 64 caracteres');
  if (new TextEncoder().encode(value).length > 72) errors.push('Hasta 72 bytes UTF-8');
  if (!/[A-ZÁÉÍÓÚÑ]/.test(value)) errors.push('Una mayúscula');
  if (!/[a-záéíóúñ]/.test(value)) errors.push('Una minúscula');
  if (!/\d/.test(value)) errors.push('Un número');
  if (!/[^\p{L}\p{N}\s]/u.test(value)) errors.push('Un carácter especial');
  if (/\s/.test(value)) errors.push('Sin espacios');
  return errors;
}
const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function derive(
  password: string,
  salt = hex(crypto.getRandomValues(new Uint8Array(16))),
): Promise<Credential> {
  if (!crypto.subtle)
    throw new Error('Para iniciar sesión abre el foro en localhost o mediante HTTPS.');
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 120000, salt: new TextEncoder().encode(salt) },
    key,
    256,
  );
  return { salt, hash: hex(new Uint8Array(bits)) };
}
export async function matches(password: string, credential: Credential) {
  return (await derive(password, credential.salt)).hash === credential.hash;
}
