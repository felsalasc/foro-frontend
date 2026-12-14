# Foro Nexo

Frontend Angular de DSY2205. Desarrollo en curso para Semana 8, preparado para reutilizarse en la EFT de Semana 9. Estado verificado el 13 de diciembre de 2026.

Registro, ingreso, perfil, categorías, búsqueda, temas, comentarios, administración y recuperación utilizan las APIs reales. El enlace temporal permite restablecer la contraseña con Oracle; la demostración entrega instrucciones en un buzón privado local. Angular y los tres servicios Java se ejecutan localmente, sin Docker.

## Ejecutar localmente

Requisitos usados: Node 24.14.1, Angular 21, Java 17 para Usuarios y dependencias instaladas. Desde este directorio:

```powershell
npm.cmd ci
npm.cmd start -- --host 127.0.0.1
```

Abrir [Foro Nexo local](http://127.0.0.1:4200). El proxy de desarrollo remite las rutas de cuenta a Usuarios en 127.0.0.1:8081. Registro, login y perfil requieren ese servicio.

Desde la raíz de la asignatura se pueden iniciar ambos procesos en segundo plano:

```powershell
powershell.exe -NoProfile -File ./EXAMEN/USUARIOS_LOCAL/Iniciar-Usuarios.ps1
powershell.exe -NoProfile -File ./EXAMEN/USUARIOS_LOCAL/Iniciar-Frontend.ps1
```

Para leer y escribir conversaciones también se deben iniciar Contenido en 8082 y Moderación en 8083. La [guía de la candidata](docs/semana8/README.md) enlaza los tres servicios y su configuración Oracle. Los comandos EXAMEN anteriores corresponden al paquete de la asignatura; al clonar este repositorio por separado, iniciar cada servicio según su README. El perfil backend llamado local usa H2; esta comprobación inicia explícitamente oracle.

## Funciones disponibles en este incremento

| Ruta | Estado |
| --- | --- |
| /registro | POST /api/auth/registro; crea un usuario sin privilegios administrativos |
| /login | POST /api/auth/login; recibe token y cuenta del servidor |
| /perfil | GET /api/auth/me; PUT /api/usuarios/{id} para nombre/correo; PUT /api/auth/password con clave vigente y DELETE de la cuenta propia con confirmación |
| / | Portada anónima; con sesión carga categorías y búsqueda de temas desde Contenido |
| /temas/:id | Detalle y comentarios reales; permite comentar, editar y eliminar aportes propios |
| /recuperar | POST /api/auth/recuperacion, admisión 202 genérica y entrega privada local si corresponde |
| /restablecer | Token de fragmento, nueva clave/confirmación, POST /api/auth/restablecer y 204; no autologin |
| /publicar y /temas/:id/editar | Creación y edición del tema propio mediante POST/PUT, con autoría validada en servidor |
| /usuarios | Directorio activo, creación como USUARIO, edición, rol separado y desactivación; requiere ADMINISTRADOR verificado |
| /moderacion | Aportes visibles y últimas decisiones, baneo/restauración con motivo; requiere ADMINISTRADOR verificado |

El cambio personal exige la clave actual; la recuperación valida un enlace temporal/de un solo uso. Ambos aplican reglas de nuevas claves coherentes con registro y revocan tokens anteriores. La baja conserva aportes y cierra sesión. El token de recuperación no se guarda en storage y se elimina de la barra tras capturarlo; otra navegación de fragmento reemplaza el estado sin mezclar respuestas pendientes. La promoción a administrador y la protección del último administrador conservan pruebas con fixtures; no se ampliaron privilegios reales.

La identidad API no se mezcla con los usuarios de demostración aunque coincidan sus IDs. El servidor determina el rol y los permisos de sus endpoints. La sesión guarda únicamente token y vencimiento bajo nexo.api-session.v1 en sessionStorage; al recargar, consulta /me. Un token vencido o rechazado elimina la identidad. Logout impide que una respuesta pendiente restaure la cuenta.

Las pantallas ya no usan ForumEngine ni datos de demostración. El motor anterior conserva sus pruebas de dominio y su código histórico. No se borran ni se utilizan los datos antiguos del navegador para autenticar o escribir.

Los formularios siguen los DTO Java actuales: nombre 1–100 y título 1–200 después de recortar espacios; tema no blanco hasta 10000 caracteres y comentario no blanco hasta 2000 sin recortar. El editor de tema bloquea sus campos durante el guardado. Respuestas y confirmaciones de una página abandonada no redirigen ni actúan sobre otro contexto, y los comentarios conservan los borradores escritos durante una solicitud.

ContentApi valida y adapta los DTO. ContentStore usa categorías, temas y comentarios del servidor, maneja carga/error/reintento y descarta respuestas antiguas al cambiar filtros, ruta o sesión. No se envían autorId, rol ni fechas en los cuerpos de escritura. El backend determina al autor y comprueba sus permisos. Cada petición paralela maneja su propio 401.

Las categorías se leen de Oracle: se encontraron 18 existentes, incluidas Programación, Bases de datos, Tecnología, Videojuegos y Consultas académicas. No se renombraron ni se borraron categorías. Los autores se muestran como Tú o Miembro #ID porque el contrato actual no ofrece nombres públicos; no se consultan datos privados del directorio ni se inventan nombres.

## Pruebas y cobertura

```powershell
npm.cmd test -- --watch=false
npm.cmd run test:coverage
npm.cmd run build
```

Última verificación: **279 pruebas aprobadas en 15 archivos**, 293 pruebas backend y build de producción correcto. Se prueban contratos HTTP, sesión, datos remotos, carreras, formularios, navegación, errores, autoría, administración, operaciones personales y recuperación. HttpTestingController simula solo la frontera HTTP; Maven utiliza H2 y dobles. La validación general añadió 15 regresiones y 58 controles con Oracle real, más ingreso, perfil, errores, publicación, edición, búsqueda, recarga y permisos desde la interfaz. La administración positiva Oracle conserva la evidencia histórica de 4c; esta etapa no repitió sus escrituras.

La recuperación conserva su comprobación Oracle de enlace persistido, restablecimiento 204, credenciales antiguas 401 y uso único tras reinicios. Su formulario completo de nueva clave se prueba con frontera HTTP y el cambio real por API, sin afirmar un cambio manual completado en navegador.

Vitest y @vitest/coverage-v8 están fijados en 4.1.12. Se conserva Vitest conforme a la autorización del profesor informada por el estudiante.

La medición incluye todas las fuentes src/**/*.ts, excluyendo únicamente pruebas y auxiliares internos del ejecutor. Las fuentes pendientes siguen contándose. No se han añadido exclusiones para aumentar la cobertura.

| Medición actual | Resultado |
| --- | --- |
| Vitest: líneas | 92,85% |
| Vitest: instrucciones / funciones / ramas | 90,88% / 92,14% / 86,39% |
| SonarQube: cobertura global | **89,9%**, Quality Gate OK |
| SonarQube: líneas / condiciones | 93,1% / 86,4% |

**La versión integrada actual supera el mínimo de 80%.** Las mediciones anteriores de 81,7% (prototipo) y 75,5% (solo cuenta API) son históricas. El cumplimiento de cobertura no acredita por sí solo la entrega completa; se repetirá al modificar los recorridos pendientes.

Informes regenerables en coverage/foro-frontend: index.html, lcov.info y coverage-summary.json. Están excluidos de Git. SonarQube importa LCOV con sonar-project.properties.

El comando npm.cmd run sonar:local fija web y API del escáner en 127.0.0.1:9000. El servidor y SONAR_TOKEN deben estar configurados; la [guía de la candidata](docs/semana8/README.md#sonarqube-local) explica el alcance. [Panel local](http://127.0.0.1:9000/dashboard?id=foro-nexo-frontend). Un Quality Gate OK no sustituye el umbral de cobertura de la pauta.

## Estructura y siguiente incremento

AccountApi adapta Usuarios y AccountStore gestiona la cuenta remota. ContentApi/ContentStore gestionan datos de Contenido. ForumStore conserva notificaciones y las fuentes anteriores no utilizadas por los recorridos remotos. Las páginas usan formularios reactivos, validadores compartidos y mensajes por campo. El proxy evita configurar URLs de backend en los formularios.

Siguiente acción: revisar pantallas a 360, 768 y 1440 px. La validación general funcional está completa; ver [versión candidata y comprobaciones](docs/semana8/README.md) y [resumen de evidencia](docs/semana8/VERIFICACION.json). La documentación detallada EXAMEN se conserva en el espacio de la asignatura para el paquete final. El buzón local no envía correo por Internet ni se publica; la futura ejecución pública de Semana 9 necesita entrega para destinatarios remotos. La entrega y video de Semana 8 siguen pendientes.

El build actual genera 551,13 kB iniciales: advierte 1,13 kB sobre el presupuesto orientativo 550 kB, dentro del límite de error 1 MB. Queda registrado para la revisión de rendimiento, sin elevar presupuestos para ocultarlo.

La candidata se identifica con la etiqueta Git `semana8-2026-12-13-rc1`. Su [guía](docs/semana8/README.md) identifica los seis repositorios que la componen. El despliegue de la aplicación en nube queda para Semana 9.
