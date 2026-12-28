# GMS CONTROL 5.1 — pruebas independientes

- Separación de envíos individuales y envíos generales: WA_TEST_SEND_ENABLED=true permite pruebas sin activar WA_SEND_ENABLED.
- Selección explícita de destinatario por administrador y confirmación obligatoria; no permite enviar al propio emisor. Lista fija opcional. Una prueba nueva pendiente por vez. Las pruebas antiguas no se disparan al actualizar.
- Verificación de ventana de 24 horas antes de programar texto libre y nuevamente al ejecutar; sin webhook se debe usar plantilla aprobada.
- La clave YCloud sigue en entorno privado, nunca se devuelve al navegador.
- Migración aditiva 05_actualizacion_v5.sql actualizada. Ejecutar npm run migrate-v5 antes de iniciar.
- 23 pruebas automatizadas y validación de sintaxis superadas. No se realizó conexión real ni envío a clientes. No se comprobó la interfaz en navegador ni el despliegue real.
- No se alteraron las funcionalidades de importación incremental (CLIENTES, MOTOS, PROVEEDORES) ni las reglas de negocio de V5.
