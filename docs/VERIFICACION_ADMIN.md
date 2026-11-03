# Verificación del panel de administración

Ejecución: 3 de noviembre de 2026 a las 10:50 a. m. (America/Lima).

Se consultó la API local con la cuenta de administrador y se comparó su respuesta con PostgreSQL de la aplicación, sin crear ni modificar reservas.

| Fecha | Reservas vigentes | Comensales | Pendientes | Ingresos cobrados | Filas de agenda | Mesas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026-11-02 | 0 | 0 | 0 | S/ 247.00 | 0 | 8 |
| 2026-11-03 | 1 | 4 | 0 | S/ 0.00 | 1 | 8 |
| 2026-11-04 | 0 | 0 | 0 | S/ 0.00 | 0 | 8 |

Resultado: todos los valores coinciden. También coinciden los códigos de reserva de la agenda, las siete fechas del gráfico y los identificadores de las mesas.

Las reservas y comensales se agrupan por fecha de visita. Los ingresos se agrupan por fecha de pago aprobado; el estado del salón corresponde al momento actual. La agenda incluye cancelaciones, que se excluyen de los indicadores de reservas vigentes. Un cero representa la ausencia de registros en ese filtro.

Para repetir: `node scripts/verify-admin.mjs` con el backend y PostgreSQL encendidos. Requiere que la cuenta demo de administrador conserve sus credenciales.
