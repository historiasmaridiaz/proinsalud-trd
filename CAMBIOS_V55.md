# V5.5
- Versión visible, cache busting de JS/CSS y elección inicial de texto libre. Plantillas PENDING no se envían.
- Reglas seleccionan plantillas compatibles y validan idioma. Sin reutilización incompatible para membresías/alianzas.
- Enviado/Respondido verde, Sin responder rojo y Aceptado sin confirmación amarillo. Errores de proveedor visibles. Mensajes históricos NaN requieren revisión.
- Webhook con diagnóstico público sin secretos y fecha persistente de último evento firmado; filtros de emisor/WABA, grupos y eventos de sistema. Registro de entrega y correlación de respuestas citadas inequívocas.
- Bandeja con nombres de clientes, estados y errores, respuesta API individual mediante cola y opción de abrir WhatsApp. La respuesta automática sigue separada y se procesa por Cron. No reintento de resultados inciertos.
- Se conserva la carga Excel incremental y configuración de V5.4. No nueva migración, no modificaciones a Supabase real. Revisar GUIA_WHATSAPP_V55.md antes de activar producción.
