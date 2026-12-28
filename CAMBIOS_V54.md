# V5.4 — Pruebas YCloud sin depender de plantillas pendientes

- V5.3 devolvía correctamente PENDING para las tres plantillas y el desplegable quedaba vacío: no es una autorización válida para enviarlas. V5.4 muestra el estado y deja Texto libre como primera opción. Los campos de plantilla se ocultan y deshabilitan cuando no corresponden.
- Para texto libre, un administrador debe confirmar consentimiento y un único destinatario distinto del emisor. Antes de programar se comprueba la ventana de 24 horas hasta la hora prevista de envío más 15 segundos. Se revalida al procesar. Si el webhook no está configurado o no consta una entrada vigente, consulta GET /v2/contact/contacts/{id} con el teléfono E.164, comprueba lastSeen y lastMessageToPhoneNumber. No crea contactos ni inventa entradas. El proveedor conserva su decisión final de enviar.
- Botón Verificar conversación en YCloud: muestra expiración o razón de indisponibilidad; no envía mensajes. Si el contacto no figura o los datos de ventana no están disponibles, solicita que escriba de nuevo al negocio; si no se actualiza, configura webhook o usa plantilla aprobada.
- Consultar entrega en historial: GET /v2/whatsapp/messages/{id}, comprueba emisor e identificador. Consulta manual y no reenvía. No requiere webhook; la bandeja entrante y respuestas automáticas sí lo requieren.
- WhatsApp API / Probar conexión: informa por separado número, saldo, plantillas, secreto de webhook y configuración general Cron. La existencia del secreto no implica que se haya recibido un evento real. No genera mensajes.
- Se mantienen los controles de V5.3, la migración y todos los módulos; no hay migración nueva. No se activan envíos generales ni se repiten errores previos. El archivo privado conserva .env, sin publicar; renueva las credenciales ya expuestas.
- Producción en nube: seguir PUBLICAR_GITHUB_VERCEL.md y MANUAL_YCLOUD_V5.md. Necesita despliegue HTTPS, secretos de webhook y Cron, pruebas reales, plantillas aprobadas y autorización de clientes. No se ejecutaron operaciones remotas.

Referencias oficiales:
https://docs.ycloud.com/api-reference/contacts/retrieve-a-contact
https://docs.ycloud.com/api-reference/whatsapp-messages/retrieve-a-message
https://docs.ycloud.com/es/api-reference/guides/whatsapp-platform/manage-whatsapp-templates

Diagnóstico opcional de contacto: `npm.cmd run diagnose-ycloud -- 573156217484` (usa un número autorizado). Solo lectura.
Verificación: 36 pruebas automatizadas aprobadas; sintaxis JS y carga de módulos internos correctas. No se verificó pg instalado, navegador completo (Chromium no finalizó), Supabase real, entrega real, ni despliegue.
