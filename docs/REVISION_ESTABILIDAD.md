# Revisión de estabilidad

Fecha: 4 de noviembre de 2026. Zona del negocio: America/Lima.

## Causa reproducida

La web y Express respondían, pero PostgreSQL rechazaba las conexiones en el puerto 5433. Docker Desktop no estaba iniciado. El endpoint de salud respondía correctamente sin consultar la base y los errores llegaban a la interfaz como un mensaje genérico.

Se inició Docker Desktop y se recuperaron PostgreSQL y MailHog con `docker compose up -d --wait postgres mailhog`, conservando la base existente.

## Correcciones

- El arranque comprueba los servicios y la inicialización antes de abrir la aplicación. No ejecuta `db:reset`.
- La salud consulta PostgreSQL. Los fallos de conexión y configuración devuelven HTTP 503 con instrucciones; los fallos inesperados tienen una referencia que también se registra en el backend sin exponer credenciales ni consultas SQL al navegador.
- Se validan categorías, identificadores, asistentes, fechas, estados y tarjetas. Una carta inválida no reemplaza la carta guardada.
- Las respuestas de registros inexistentes tienen mensajes explícitos.
- La sesión se conserva ante una caída temporal y puede recuperarse. Las respuestas antiguas no reemplazan una sesión nueva.
- El cliente HTTP limita la espera, controla respuestas inválidas y no repite escrituras automáticamente.
- El catálogo no permite publicar hasta que termina de cargar. Las acciones de guardado se bloquean mientras se envían para evitar duplicados. Los platos retirados no se vuelven a activar por editar otros campos.
- Se permite reintentar el detalle de una reserva y se limpia el borrador tras un pago exitoso. Una consulta fallida no se muestra como una lista vacía válida.
- El correo tiene tiempos de espera acotados; un fallo de SMTP conserva el pago y admite reenvío.

## Verificación

Las pruebas automáticas usan PostgreSQL real en `terra_brasa_test` y MailHog. Incluyen caída y recuperación simuladas de PostgreSQL, conservación de sesión, permisos, concurrencia, vencimiento, precios calculados en servidor, cancelación, SMTP fallido, validación y persistencia.

Además se recorrieron los formularios reales en Edge, dirigidos a una API aislada y a `terra_brasa_test`: creación y edición de plato, publicación de carta, selección de fecha, horario y mesa, pedido, confirmación, pago Yape y los tres avances de cocina. La última ejecución finalizó correctamente, sin errores de JavaScript.

El flujo de verificación no insertó platos, pagos ni reservas de prueba en la base principal.

El detalle actualizado de las pruebas automáticas está en `REPORTE_PRUEBAS.md`.
