# Reporte de pruebas

Fecha: miércoles, 4 de noviembre de 2026, 7:20:35 p. m. (America/Lima)

Pruebas ejecutadas contra PostgreSQL aislado `terra_brasa_test` y SMTP MailHog.

| Suite | Caso | Resultado |
| --- | --- | --- |
| backend | comprueba la base de datos en salud y explica una caída sin exponer detalles internos | Aprobado |
| backend | clasifica fallos de conexión, configuración y datos sin convertirlos en errores genéricos | Aprobado |
| backend | rechaza categorías y registros inexistentes con mensajes útiles | Aprobado |
| backend | valida los filtros de cocina y asistentes antes de consultar PostgreSQL | Aprobado |
| backend | publicar una carta inválida conserva la carta que ya estaba guardada | Aprobado |
| backend | recorre crear y editar plato, publicar carta, reservar, pagar y completar cocina con PostgreSQL real | Aprobado |
| backend | cancelar una reserva pendiente libera la mesa para otra reserva | Aprobado |
| backend | CP01 crea reserva, pedido y preferencias en transacción | Aprobado |
| backend | CP02 rechaza hoy y ayer; permite mañana, sin exigir 24 horas | Aprobado |
| backend | CP03 mesa ocupada no puede reservarse | Aprobado |
| backend | CP04 capacidad mínima y mesas aptas para seis | Aprobado |
| backend | CP05 campos obligatorios con errores por campo | Aprobado |
| backend | CP06 exige sesión y permite registro/login sin filtrar hash | Aprobado |
| backend | CP07 concurrencia real deja una sola reserva y ningún pedido huérfano | Aprobado |
| backend | CP08 exige un plato disponible y valida cocción | Aprobado |
| backend | CP09 detalle incluye mesa, pedido y preferencias | Aprobado |
| backend | EX-PRECIO ignora precios del cliente | Aprobado |
| backend | EX-EXPIRACION libera la mesa después de 30 minutos | Aprobado |
| backend | EX-PAGO rechazos, aprobación real SMTP y pago duplicado | Aprobado |
| backend | EX-CORREO falla SMTP sin perder pago y permite reenvío admin | Aprobado |
| backend | EX-ROLES limita administración y transiciones del personal | Aprobado |
| backend | EX-ADMIN cambios de mesa, carta y disponibilidad se reflejan al cliente | Aprobado |
| backend | el resumen coincide con PostgreSQL para cada fecha y separa las mesas deshabilitadas | Aprobado |
| backend | las actualizaciones del panel no consumen los límites de ingreso y pago | Aprobado |
| backend | guarda la mesa en PostgreSQL y devuelve sus valores al volver a consultar | Aprobado |
| backend | cocina encuentra reservas futuras y conserva el estado después de otra consulta | Aprobado |
| frontend | permite volver a consultar una reserva cuando la carga inicial falla | Aprobado |
| frontend | FE-CP02 fecha de hoy muestra anticipación mínima | Aprobado |
| frontend | FE-CP03 mapa distingue ocupada, insuficiente y elegida | Aprobado |
| frontend | FE-CP08 pedido vacío bloquea el siguiente paso | Aprobado |
| frontend | FE-CP07 conserva pedido tras 409 y vuelve al mapa | Aprobado |
| frontend | FE-CP06 redirige al login y conserva ruta de retorno | Aprobado |
| frontend | conserva la sesión durante una caída y permite recuperar la conexión | Aprobado |
| frontend | una carga fallida del catálogo no permite publicar una carta vacía | Aprobado |
| frontend | administración consulta el resumen y las reservas para la fecha elegida | Aprobado |
| frontend | cocina guarda el cambio mediante la API y vuelve a consultar el pedido | Aprobado |
| frontend | abre la vista propia al ingresar como administrador | Aprobado |
| frontend | abre la vista propia al ingresar como personal | Aprobado |
| frontend | cocina redirige desde administración y muestra pedidos futuros sin filtro de hoy | Aprobado |
| frontend | explica una respuesta que no es JSON | Aprobado |
| frontend | explica un fallo de red y conserva el tipo de error | Aprobado |
| frontend | limita la espera y no repite automáticamente una escritura | Aprobado |

Resultado global: **Aprobado**.
