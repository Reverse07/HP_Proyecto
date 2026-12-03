# Terra & Brasa

Sistema local de reservas de mesa, carta por fecha, pedido anticipado, preferencias, pago simulado, confirmación SMTP y paneles por rol. React 18 + Vite, Express + TypeScript + pg + Zod, PostgreSQL 16. No requiere GitHub.

## Ejecutar en Windows

Requisitos: Node.js **22.19+** (o 20.19+ compatible con Vite), npm y Docker Desktop encendido con contenedores Linux. En PowerShell usa `npm.cmd` si `npm` está bloqueado por la política de scripts.

```powershell
cd C:\Users\USER\HP_Proyecto
# Solo si todavía no existe .env:
Copy-Item .env.example .env
npm.cmd install
npm.cmd run db:up
# Solo la primera vez o cuando quieras restaurar los datos demo:
npm.cmd run db:reset
npm.cmd run dev
```

Espera a que PostgreSQL esté sano (`docker compose ps`) antes de inicializarlo. **db:reset borra y recrea el esquema terra_brasa de la base configurada.** No lo ejecutes sobre datos que quieras conservar.

- Web: http://localhost:5173
- API: http://localhost:4000/api/health
- Correos en MailHog: http://localhost:8025
- PostgreSQL: localhost:**5433**, base terra_brasa, usuario terra (credenciales locales en .env).

Para próximos arranques: abre Docker Desktop, ejecuta `npm.cmd run db:up` y `npm.cmd run dev`. No hace falta volver a instalar ni reiniciar datos. Detén la web/API con Ctrl+C. `docker compose stop` detiene los servicios conservando los datos; no uses `down -v` si quieres conservarlos.

`npm.cmd run dev` comprueba PostgreSQL y SMTP antes de abrir la aplicación. Si Docker está abierto y los contenedores están detenidos, intenta iniciarlos conservando los datos. Si falta Docker o la configuración de la base no coincide, muestra una explicación y detiene el arranque. No borra ni reinicializa datos.

## Cuentas demo

| Rol | Correo | Contraseña |
| --- | --- | --- |
| Cliente | ana.torres@correo.com | Cliente123! |
| Administrador | admin@terrabrasa.pe | Admin123! |
| Cocina/personal | cocina@terrabrasa.pe | Cocina123! |

La reserva demo TB-0142 es de Ana, mesa 7, mañana a las 20:30, S/ 94.00, Confirmada. Su correo es un registro del seed; los nuevos pagos sí envían un mensaje real a MailHog.

## Probar el flujo

1. Elige una fecha desde mañana, la hora y los asistentes. El mapa sugiere la mesa libre que mejor se ajusta al grupo.
2. Para reservar solo mesa, elige «Reservar solo mesa», inicia sesión y confirma sin pagar. La reserva aparece en Mis reservas y en la agenda de administración. Puedes cancelarla antes de la visita para liberar la mesa.
3. Para adelantar un pedido, agrega dos porciones del mismo plato. Prueba asignar una cocción y una indicación distinta a cada una. Las alergias y restricciones se registran para toda la reserva.
4. Revisa y confirma el pedido. Dentro del plazo de 30 minutos, elige Yape o tarjeta y usa «Completar con datos de prueba». Cambia el código de Yape a `000000` para demostrar un rechazo y después usa `123456` para aprobar.
5. Abre el comprobante, descarga la cita de calendario y revisa la confirmación en MailHog. En el panel de cocina, comprueba que cada porción llegue con su propia indicación.
6. Para demostrar la protección del horario, selecciona la misma mesa y hora en dos sesiones antes de confirmar. Una confirmación tendrá éxito y la otra volverá al mapa con su pedido guardado.

Los pagos son simulados. Las confirmaciones se reciben en MailHog. Si falla el envío, la reserva permanece guardada y el administrador puede reenviar el correo desde el panel.

## Configuración

### Vistas y guardado de datos

- Al ingresar, el administrador abre `/admin` y el personal de cocina abre `/cocina`. Cada rol tiene su navegación y sus permisos; `/panel` redirige al espacio correspondiente.
- Cocina muestra por defecto pedidos de reservas pagadas o confirmadas de todas las fechas. Para preparar una fecha concreta, desmarca «Todas las fechas». Se actualiza cada 15 segundos y permite actualizar manualmente.
- La elección de mesa, platos y preferencias es un borrador del navegador hasta confirmar. PostgreSQL guarda la reserva, sus preferencias y el pedido anticipado cuando corresponde.
- El detalle de la reserva muestra el estado del pedido y lo consulta cada 15 segundos, además de actualizarlo al volver a la ventana.
- Los límites de solicitudes se aplican a los intentos de ingreso, registro y pago; las consultas de los paneles no consumen esos límites.

`.env` en la raíz se carga desde backend, DB y Vite. `.env.example` documenta todas las variables. DB_PORT=5433 también configura el puerto externo de Docker, para evitar conflictos con PostgreSQL instalado en Windows. Cambia JWT_SECRET para cualquier despliegue fuera de esta laptop. Solo VITE_API_URL se expone al navegador. La zona de negocio es America/Lima.

La carta inicial cubre 14 días desde la inicialización. Para otras fechas publica una carta desde Panel → Menú. Horarios configurables en backend/src/constants.ts, limitados además por la tabla horario.

Para actualizar una base existente, levanta PostgreSQL y ejecuta `npm.cmd run db:migrate` antes de iniciar el backend. La migración conserva los datos, libera las reservas pendientes vencidas e instala la restricción de cruces con `btree_gist`. La cuenta configurada debe poder instalar esa extensión y modificar la tabla de reservas. Si hay reservas vigentes solapadas, la actualización se revierte para que se puedan revisar esos registros.

## Validación

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd test
npm.cmd run test:report
```

Las pruebas crean/recrean una base **terra_brasa_test** separada usando las credenciales de `.env` (usuario con permiso de crear bases). Requieren PostgreSQL y MailHog activos. Incluyen concurrencia real, vencimiento, seguridad por roles y fallo SMTP inyectado. El reporte se guarda en docs/REPORTE_PRUEBAS.md y devuelve código de fallo si alguna prueba falla. `lint` es la revisión estricta de tipos TypeScript.

## Solución de problemas

- Error de conexión web/API: deja abierta la terminal con `npm.cmd run dev`; revisa los puertos 5173 y 4000.
- Error de contraseña PostgreSQL: comprueba DB_PORT=5433 y que docker compose ps publique 5433; el servicio local de Windows puede ocupar 5432.
- Docker no conecta: inicia Docker Desktop y espera a que el motor esté listo.
- El puerto 5433 ya está ocupado: elige otro DB_PORT en .env, ejecuta `npm.cmd run db:up` y reinicia la API.
- Si cambia el puerto de Vite, ajusta CORS_ORIGIN; el puerto 5173 es estricto para detectar conflictos.
- Sin correo: revisa el contenedor mailhog y SMTP_HOST/SMTP_PORT; consulta Panel → Correos tras solucionar SMTP.
- Mensaje «No hay conexión con la base de datos»: abre Docker Desktop y ejecuta `npm.cmd run db:up`. La API de salud devuelve HTTP 503 si PostgreSQL no responde; no informa que todo está bien solo porque Express está encendido.
- Una caída temporal no elimina la sesión: usa «Reintentar conexión». Si el pago tarda demasiado, consulta el detalle de tu reserva antes de repetirlo.
- Si una solicitud devuelve un código de referencia, consérvalo para localizar el fallo en la terminal del backend. Las validaciones muestran qué dato debes corregir.

## Documentación

- docs/API.md: endpoints y cuerpos.
- docs/SUPUESTOS.md: decisiones y alcance.
- docs/TRAZABILIDAD.md: casos, criterios y archivos de prueba.
- docs/REPORTE_PRUEBAS.md: última ejecución real.
- docs/VERIFICACION_ADMIN.md: comparación de los indicadores de administración con PostgreSQL de la aplicación. Se puede repetir con `node scripts/verify-admin.mjs`.
- docs/RECURSOS_VISUALES.md: recurso fotográfico, prompt y revisión visual de escritorio y celular.

Los commits se conservan en el repositorio Git local. No hay publicación ni sincronización con GitHub.
