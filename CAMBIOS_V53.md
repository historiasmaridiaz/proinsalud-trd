# GMS CONTROL 5.3.0

Base: V5.2 PRIVADO. Se conservan la base de datos, carga masiva, interfaz, caché, Postventa, configuración de envío por YCloud y archivos de publicación.

- Consulta de plantillas paginada por WABA y selección de plantilla/idioma exactos desde YCloud. Se muestran las pendientes y no compatibles sin permitir su selección. Previsualización del cuerpo y cantidad de variables. Las plantillas con parámetros nombrados, contenido multimedia o componentes dinámicos adicionales no se admiten en este formulario.
- Revalidación de la plantilla antes de guardar y antes de enviar; validación del estado CONNECTED del número antes de programar. Mismo endpoint de envío directo que el usuario comprobó manualmente. Las plantillas sin parámetros no incluyen componentes de sustitución.
- Diagnóstico de error estructurado: HTTP, error.code, mensaje saneado y requestId cuando se devuelve. No se imprimen claves. No se reconstruyen errores antiguos ni se reintentan trabajos REVIEW/ATTEMPTED automáticamente.
- Los endpoints de pruebas y consulta de configuración no toman el bloqueo general de negocio; la programación se serializa con un bloqueo asesor propio de PostgreSQL. No cambia el esquema V5.
- Build y dev detectan la ausencia de pg. Comando diagnose-ycloud de solo lectura.
- Pruebas individuales habilitadas, envíos generales y respuestas apagados. No se modificó Supabase ni se envió ningún mensaje real.

Verificación local: 30 pruebas Node superadas con API y PostgreSQL simulados; sintaxis y carga de módulos internos verificadas. No fue posible instalar pg en el entorno de desarrollo (paquete no disponible en caché), ni validar navegador, conexión real, entrega o despliegue. Ejecutar npm ci y build en el computador antes de usar. El estado de aprobación y restricciones de YCloud depende de su cuenta. Referencias: https://docs.ycloud.com/api-reference/whatsapp-templates/list-templates y https://docs.ycloud.com/api-reference/whatsapp-templates/retrieve-a-template.
