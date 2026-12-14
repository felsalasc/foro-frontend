# Foro Nexo · candidata de Semana 8

Identificador: `semana8-2026-12-13-rc1`. Fecha: 13 de diciembre de 2026. Candidata funcional con Angular y tres servicios Java locales, Oracle Cloud y SonarQube local. La revisión adaptable, el paquete y el video siguen pendientes.

## Componentes de la misma versión

La etiqueta identifica el commit correspondiente en cada repositorio. Frontend y Usuarios incorporan el trabajo de Semana 8; los otros cuatro componentes conservan su implementación anterior.

| Componente | Fuente identificada |
| --- | --- |
| Angular | [foro-frontend](https://github.com/felsalasc/foro-frontend/tree/semana8-2026-12-13-rc1) |
| Usuarios | [foro-usuarios](https://github.com/felsalasc/foro-usuarios/tree/semana8-2026-12-13-rc1) |
| Contenido | [foro-contenido](https://github.com/felsalasc/foro-contenido/tree/semana8-2026-12-13-rc1) |
| Moderación | [foro-moderacion](https://github.com/felsalasc/foro-moderacion/tree/semana8-2026-12-13-rc1) |
| Arquetipo Maven | [foro-microservicio-archetype](https://github.com/felsalasc/foro-microservicio-archetype/tree/semana8-2026-12-13-rc1) |
| Configuración de despliegue | [foro-despliegue](https://github.com/felsalasc/foro-despliegue/tree/semana8-2026-12-13-rc1) |

En una copia de cualquiera de los repositorios se puede seleccionar la candidata con:

```powershell
git fetch origin tag semana8-2026-12-13-rc1
git switch --detach semana8-2026-12-13-rc1
git rev-parse HEAD
```

El modo detached permite consultar esa versión. Para continuar desarrollando se puede volver a la rama de trabajo correspondiente.

## Ejecución local

Se usaron Node 24.14.1, Angular 21.2.31 y Java 17. Instalar las dependencias frontend desde el archivo lock:

```powershell
npm.cmd ci
npm.cmd start -- --host 127.0.0.1
```

Antes de utilizar las funciones autenticadas, iniciar Usuarios en 8081, Contenido en 8082 y Moderación en 8083. Cada servicio incluye su propio README y Maven Wrapper. Usar explícitamente el perfil `oracle`, configurar las variables privadas de conexión y el Wallet externo, y aplicar sus scripts SQL. Usuarios necesita además la migración aditiva `database/04_recuperacion.sql`. Los tres servicios mantienen esquemas separados y se comunican mediante HTTP.

El perfil `local` de los servicios usa H2. Las comprobaciones de integración descritas aquí utilizaron `oracle`. El proxy Angular incluido dirige `/api` a los servicios locales. Los scripts de arranque del espacio EXAMEN pertenecen al paquete de la asignatura y no se requieren para compilar los repositorios por separado.

La recuperación usa `APP_RECOVERY_OUTBOX` con un directorio privado, `APP_RECOVERY_FRONTEND_URL=http://127.0.0.1:4200` y servidor loopback. El propietario lee el mensaje local para abrir el enlace temporal. Este canal de demostración no envía correo por Internet. Las credenciales, Wallet, tokens y mensajes privados se configuran externamente y quedan fuera de Git.

## Comprobaciones

Desde la raíz del frontend:

```powershell
npm.cmd run test:coverage
npm.cmd run build
```

Desde cada servicio Java, con Java 17 configurado:

```powershell
.\mvnw.cmd test
```

| Control | Resultado |
| --- | --- |
| Frontend | 279 pruebas, 15 archivos |
| Usuarios / Contenido / Moderación | 119 / 148 / 26, total 293 |
| Vitest líneas / instrucciones / funciones / ramas | 92,85% / 90,88% / 92,14% / 86,39% |
| SonarQube global / líneas / condiciones | 89,9% / 93,1% / 86,4% |
| Quality Gate | OK, análisis procesado SUCCESS |
| Build | Correcto, inicial 551,13 kB; advertencia 1,13 kB sobre orientación 550 kB |
| Integración Oracle | 58 controles API, más recorridos de interfaz |

El [resumen de evidencia](VERIFICACION.json) registra el alcance de estas comprobaciones. Las suites Maven usan H2 y dobles; la integración utiliza Oracle real. La administración positiva Oracle conserva la evidencia del incremento 4c; la validación general añadió regresiones con fixtures y rechazos reales 401/403. No se ampliaron privilegios para probar la candidata.

Las pantallas utilizan APIs reales para registro, identidad/perfil, cuentas, categorías, búsqueda, temas, comentarios y moderación. Contraseña, baja personal y recuperación revocan las sesiones correspondientes. Se probaron errores por campo, límites, autoría, confirmaciones y respuestas pendientes. El enlace de recuperación vence a los 15 minutos y solo se consume una vez.

## SonarQube local

El proyecto incluye `sonar-project.properties` y `npm.cmd run sonar:local`, con web/API fijadas en 127.0.0.1:9000. Se usó SonarQube Community 26.12.0.136340. El servidor debe estar iniciado, el escáner necesita un Java compatible y `SONAR_TOKEN` debe proceder de la configuración privada del equipo. Generar primero LCOV mediante `test:coverage` y después ejecutar el escáner. No guardar el token en el repositorio.

La cobertura incluye las fuentes TypeScript y excluye únicamente pruebas y auxiliares del ejecutor. La autorización de usar Vitest en lugar de Karma fue comunicada por el estudiante como indicación del profesor.

## Pendientes de la entrega

Revisar pantallas a 360, 768 y 1440 px; preparar y comprobar el paquete completo; grabar/subir el video de Semana 8 de máximo 10 minutos. La cobertura backend mediante SonarQube y la ejecución Docker Cloud corresponden al trabajo posterior de Semana 9. Esta etiqueta identifica una candidata, sin afirmar que esos pendientes estén completados.
