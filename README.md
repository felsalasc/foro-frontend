# Foro Nexo

Frontend Angular de la Sumativa 2 de Desarrollo Full Stack III (DSY2205).
Identidad visual propia inspirada en papel, sepia y terracota. Marca SVG local,
tipografía editorial y grid Bootstrap de 12 columnas.

## Ejecutar en Windows

Requisitos: Node.js compatible con Angular 21 (se utilizó Node 24.14.1), npm y
un navegador moderno. Angular CLI se instala dentro del proyecto.

```powershell
Set-Location 'C:\Users\fasc8\OneDrive\Documentos\DUOC\DESARROLLO DE SOFTWARE III\SEMANA 5\foro-frontend'
npm.cmd ci
npm.cmd start
```

Abrir `http://localhost:4200`. Si ya están instaladas las dependencias, basta
`npm.cmd start`. Detener con Ctrl+C. Los microservicios no son necesarios para
usar este frontend: la evaluación solicita manipular arreglos de Angular y
permite demostrar frontend y backend por separado.

Versiones resueltas y reproducibles en `package-lock.json`: Angular 21,
Bootstrap 5.3.9, TypeScript 5.9 y Vitest 4. El Node instalado no cumple el mínimo
de Angular 22 para la línea Node 24; se conserva Angular 21, todavía soportado.
Referencias oficiales: [compatibilidad de Angular](https://angular.dev/reference/versions)
y [distribución de Bootstrap](https://getbootstrap.com/docs/5.3/getting-started/download/).

## Cuentas ficticias de demostración

| Rol           | Correo            | Contraseña     |
| ------------- | ----------------- | -------------- |
| Administrador | admin@nexo.test   | Arcilla2026!   |
| Usuario       | usuario@nexo.test | Comunidad2026! |

Son cuentas exclusivamente locales; no corresponden a Oracle ni a usuarios
reales. Si editas sus correos o contraseñas, usa los nuevos datos al volver a
entrar. El registro público siempre crea un usuario sin privilegios de administrador.

## Pantallas y recorrido

| Ruta                | Funcionalidad                                                    |
| ------------------- | ---------------------------------------------------------------- |
| `/`                 | Cinco categorías, búsqueda por título/contenido y temas visibles |
| `/login`            | Acceso local y retorno a la página protegida solicitada          |
| `/registro`         | Alta con correo único, reglas de contraseña y confirmación       |
| `/recuperar`        | Solicitud de recuperación simulada con validación de correo      |
| `/perfil`           | Edición de perfil, cambio de contraseña y baja de cuenta         |
| `/publicar`         | Crear un tema con título, categoría y contenido                  |
| `/temas/:id`        | Detalle, comentarios y edición/eliminación por sus autores       |
| `/temas/:id/editar` | Modificación de un tema propio visible                           |
| `/moderacion`       | Administración de baneos/restauraciones y sus motivos            |
| `/usuarios`         | Administración de cuentas, roles y desactivación                 |
| Cualquier otra      | Página 404 con regreso al inicio                                 |

Las categorías son Tecnología, Educación, Videojuegos, Cultura y Comunidad.
Hay temas y comentarios de ejemplo en la primera visita.

Recorrido sugerido para demostrar:

1. Explorar inicio, buscar un tema y filtrar categorías.
2. Mostrar errores del registro y crear una cuenta con datos ficticios.
3. Iniciar sesión, crear tema, comentar, editar el contenido propio y actualizar
   el perfil. Comprobar que no hay gestión administrativa en el menú de usuario.
4. Cerrar sesión y entrar como administrador. Mostrar usuarios y protección del
   último administrador activo.
5. Banear un comentario y su tema desde Moderación, indicando motivos. Comprobar
   que el detalle público no muestra el tema ni permite comentar.
6. Restaurar primero el tema: el comentario sigue baneado. Restaurar después el
   comentario y comprobar que conserva su contenido.
7. Recargar la página para mostrar conservación local del estado.
8. Mostrar recuperación simulada y las vistas de móvil, tablet y escritorio.

## Patrón y estructura

Se aplica separación de presentación y lógica de negocio mediante un servicio
de estado inyectable (fachada). Los componentes gestionan formularios y vistas;
`ForumStore` coordina estado reactivo, carga y notificaciones; `ForumEngine`
aplica las reglas sobre arreglos tipados y persiste mediante adaptadores.

```text
src/app/core/
  models.ts           Contratos de usuarios, temas, comentarios y decisiones
  forum-engine.ts     Reglas de negocio, permisos y operaciones sobre arreglos
  forum-store.ts      Fachada inyectable y señales Angular
  storage.ts          Validación de datos persistidos
  seed.ts             Datos ficticios de inicio
  credentials.ts      Derivación de verificadores de contraseña
  validators.ts       Validadores reutilizados por formularios reactivos
  guards.ts           Protección de rutas por sesión y rol
src/app/pages/        Pantallas standalone con carga diferida
src/app/shared/       Errores, reglas de contraseña y confirmación accesible
src/styles.css        Paleta, Bootstrap y reglas adaptables
public/brand.svg      Marca original de conversación
```

Los guards controlan navegación y el motor vuelve a comprobar privilegios y
autoría en cada operación. Banear conserva datos. Banear un tema oculta también
sus comentarios; restaurarlo no cambia baneos individuales. Se impide borrar
un tema con comentarios baneados y quitar al último administrador activo.

## Validaciones y accesibilidad

- Contraseña de 8–64 caracteres, mayúscula, minúscula, número, símbolo y sin
  espacios; confirmación coincidente. Cambio exige contraseña actual.
- Nombre de 2–100; correo válido y único, normalizado sin espacios exteriores.
- Título de 5–150; contenido de 10–10.000; comentario de 1–2.000; motivo de
  moderación de 1–500. No se aceptan entradas compuestas solo por espacios.
- Validación HTML y Angular, mensajes por campo y bloqueo de doble envío.
- Etiquetas, foco visible, enlace para saltar al contenido, menú móvil con
  estado anunciado y confirmaciones mediante diálogo nativo con foco contenido.
- Estados identificados con texto además de color. Datos renderizados mediante
  interpolación Angular, sin insertar HTML de usuarios.
- Grid de 12 columnas y estilos previstos para 360, 768 y 1440 px.

## Almacenamiento y alcance

Las listas de Angular se mantienen en memoria y se guardan como
`nexo.forum.v1` en localStorage; la sesión, en `nexo.session.v1` en sessionStorage.
Cada origen/navegador tiene una demostración independiente. Para probar
conservación, usa siempre el mismo origen: localhost y 127.0.0.1 no comparten
almacenamiento. Cerrar la pestaña termina la sesión; recargar conserva los datos.

Las contraseñas se verifican mediante PBKDF2/SHA-256 con sal aleatoria por
cuenta, no se guardan en texto plano. Esto sigue siendo un prototipo educativo:
el usuario controla el almacenamiento del navegador y puede alterarlo. No usar
datos ni contraseñas reales. Para producción, la identidad debe validarse en el
backend. Web Crypto exige localhost o HTTPS.

La recuperación es simulada: valida el formulario y muestra una respuesta
genérica, pero no envía email ni restablece claves. La baja desactiva la cuenta y
conserva sus aportes. No hay pagos, servicios externos de correo ni dependencia
de Oracle en el frontend.

Datos inválidos o sin esquema compatible vuelven a cargar la semilla. Ante un
fallo de escritura, el cambio se rechaza y se informa; no se anuncia como guardado.
Los cambios de otras pestañas se actualizan mediante eventos de almacenamiento.
El motor relee los datos antes de autorizar escrituras: una pestaña antigua no
puede reactivar una cuenta ni sobrescribir un baneo con su copia anterior.
El almacenamiento local no ofrece transacciones distribuidas entre ventanas;
para la demostración usa una pestaña y cambia de rol mediante cerrar/iniciar sesión.

## Comprobaciones

```powershell
npm.cmd test -- --watch=false
npm.cmd run build
```

Las pruebas ejercitan dominio, persistencia, validadores y recorridos de rutas
y formularios Angular. El resultado de producción queda en
`dist/foro-frontend/browser`. Debe servirse mediante HTTP con fallback a
`index.html` para las rutas Angular; abrir el archivo directamente no basta.

Despliegue publico: https://foro-nexo.146-181-53-253.sslip.io. Docker Compose e instrucciones completas: https://github.com/felsalasc/foro-despliegue. Angular funciona con datos locales, independiente de las cuentas del backend. El ZIP y la grabacion son entregables separados.
