# Cambios V5
- Adaptador de envío YCloud y prueba de conexión sin exponer credenciales; token anterior de Meta eliminado del .env privado, se mantiene compatibilidad de código Meta.
- Webhook firmado YCloud y estados de entrega, bandeja y respuestas por reglas.
- Pruebas programadas persistentes, destinatario único autorizado, tiempo en minutos/horas, historial/cancelación, sin reenvío automático ante incertidumbre.
- Carga masiva incremental Excel para CLIENTES, MOTOS y PROVEEDORES, validación de encabezados y duplicados, índice de búsqueda y auditoría. No incluye importación incremental financiera ni otras tablas.
- Conserva V4 y sus spinners; no se rediseñó arquitectura ni se midió rendimiento real.
- La clave se conserva en variables de servidor. El formulario no devuelve ni sobrescribe secretos.
- Migración SQL aditiva V5. Automatización deshabilitada por defecto.
