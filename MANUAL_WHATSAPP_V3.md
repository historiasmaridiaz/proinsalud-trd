# GMS CONTROL V3 — instalación y WhatsApp Cloud API
**GARAJE MOTO SPA | 24 de diciembre de 2026**

## 1. Actualizar tu instalación sin perder datos
1. Detén el servidor de Visual Studio Code (Ctrl+C, responde S si se solicita).
2. Haz una copia de la carpeta GMS_CONTROL_WEB en una ubicación privada. Conserva tu archivo `.env`, `private/`, `supabase-ca.crt` y tus datos de Supabase. No los publiques en GitHub. Si una contraseña ha sido compartida en una captura, rótala en Supabase y actualiza `.env` antes de continuar.
3. Extrae el ZIP del parche **directamente en la carpeta GMS_CONTROL_WEB existente** y acepta reemplazar archivos. El ZIP no contiene `.env`, Excel, JSON privado ni credenciales. El ZIP completo es alternativo: copia tu `.env` y el certificado localmente si decides usar una carpeta nueva. No vuelvas a importar el Excel ni restablecer la contraseña.
4. En Supabase, abre el SQL Editor del proyecto de pruebas GMS-CONTROL. Crea una consulta nueva, copia el contenido de `supabase/03_actualizacion_v3.sql` y pulsa Run. Es una migración aditiva, no elimina registros. Crea versiones de tablas, índices y bandeja WhatsApp. No ejecutes de nuevo el esquema inicial ni los archivos de Cron por ahora.
5. Añade al final de `.env` las variables nuevas que se muestran abajo; si ya existen, edita su valor, no dupliques líneas. Mantén el modo seguro. No cambies DATABASE_URL ni DATABASE_CA si funcionan.

```env
WA_SEND_ENABLED=false
WA_AUTO_REPLY_ENABLED=false
WA_ALLOW_ALL_RECIPIENTS=false
WA_TEST_RECIPIENTS=
WA_PHONE_NUMBER_ID=
WA_ACCESS_TOKEN=
WA_GRAPH_VERSION=
WA_APP_SECRET=
WA_VERIFY_TOKEN=
CRON_CONFIGURED=false
```

En PowerShell, desde la raíz del proyecto:
```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
npm.cmd run perf-check
npm.cmd run dev
```
`perf-check` imprime milisegundos y número de tablas/registros transferidos, no datos personales. En una base sin cambios, la primera consulta carga los registros y las siguientes deberían mostrar 0 registros transferidos. No equivale a una medición del tiempo total de cada pantalla. Abre http://localhost:3000 y recarga con Ctrl+F5. Prueba login, agenda, clientes, motos, órdenes, caja, ventas, inventario, finanzas y Postventa. Los cambios que hagas en esta base de pruebas no se sincronizan con Apps Script.

## 2. Crear la aplicación en Meta y hacer una prueba
1. Accede con tu cuenta de Facebook a https://developers.facebook.com/apps/ y a https://business.facebook.com/settings/ . Crea o selecciona el portafolio empresarial de GARAJE MOTO SPA.
2. Crea una aplicación asociada al negocio. Selecciona un caso de uso de WhatsApp o agrega el producto WhatsApp (el nombre del menú puede variar). Abre WhatsApp > API Setup / Configuración de la API.
3. Utiliza el número de prueba que Meta ofrece. Añade tu propio celular de prueba como destinatario permitido, verifica el código que Meta envía y prueba el mensaje de ejemplo `hello_world` desde el panel de Meta. No uses aún los teléfonos de tus clientes.
4. Copia **Phone Number ID**, **token de acceso temporal** y la versión de Graph que muestra Meta (por ejemplo, v27.0 si es la versión indicada). No confundas Phone Number ID con el teléfono o el ID de WABA. El token temporal sirve para probar; caduca. Para producción genera un token de usuario del sistema con los permisos y activos adecuados (`whatsapp_business_messaging` y, cuando corresponda, `whatsapp_business_management`), revisando su caducidad.
5. En `.env` coloca los tres valores `WA_PHONE_NUMBER_ID`, `WA_ACCESS_TOKEN`, `WA_GRAPH_VERSION`. Mantén los envíos desactivados. En GMS CONTROL > Postventa > WhatsApp API pulsa Probar conexión. Si Meta devuelve el nombre del negocio o del número de prueba, la consulta de configuración funciona. Los valores de entorno tienen prioridad sobre los de la interfaz. No introduzcas el token en el navegador si ya está en `.env`.

## 3. Conectar tu WhatsApp Business actual SIN perderlo
Meta distingue la aplicación móvil WhatsApp Business y la plataforma Cloud API. La coexistencia permite usar el mismo número cuando tu cuenta, país y método de incorporación son elegibles. No siempre está disponible directamente desde una aplicación propia; puede requerir un proveedor/flujo Embedded Signup autorizado.
- Primero completa todo con el número de prueba. Si Meta muestra la opción de conectar una cuenta WhatsApp Business existente conservando la app móvil, sigue específicamente ese flujo de coexistencia; revisa requisitos, respaldo del historial y posibles cambios en dispositivos vinculados.
- Si no aparece esa opción, **no elimines la cuenta móvil, no desregistres tu número y no sigas un flujo de migración tradicional** sin entender sus consecuencias. Una alternativa es un segundo número/SIM exclusivo de la API. Puedes mantener tu número comercial actual operando hasta confirmar el método de coexistencia o elegir un proveedor autorizado (que puede cobrar).
- Para producción completa verificación empresarial, número, nombre visible, facturación, permisos y estado de la aplicación según lo que Meta solicite. El número de prueba no equivale al número definitivo.

## 4. Webhook: recibir mensajes y estados
El webhook requiere una URL HTTPS pública. Localhost no es accesible desde Meta. Publica una instancia de pruebas privada en lo posible (su endpoint webhook debe ser público), usando una base de pruebas y un dominio HTTPS. No uses aún la base definitiva ni el número de producción.
1. En Vercel > Settings > Environment Variables agrega las variables del servidor: DATABASE_URL, DATABASE_CA, APP_URL (dominio HTTPS), WA_PHONE_NUMBER_ID, WA_ACCESS_TOKEN, WA_GRAPH_VERSION, WA_APP_SECRET, WA_VERIFY_TOKEN, CRON_SECRET, los flags WA y CRON_CONFIGURED. No uses prefijos NEXT_PUBLIC_ o VITE_. No subas .env. Configura un plan de alojamiento que permita uso comercial antes de producción. Elige una región cercana a Supabase cuando sea posible.
2. En Meta > App Settings > Basic (Configuración básica) copia el App Secret a `WA_APP_SECRET`. Genera dos secretos diferentes con el comando siguiente, uno para WA_VERIFY_TOKEN y otro para CRON_SECRET. Nunca compartas los resultados.
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
3. Despliega nuevamente para aplicar las variables. En WhatsApp > Configuration / Webhooks configura Callback URL `https://TU-DOMINIO/api/whatsapp` y Verify token igual a `WA_VERIFY_TOKEN`. Pulsa Verify and save. Suscribe el campo `messages` del objeto WhatsApp Business Account. Confirma que tu aplicación está suscrita a la WABA correspondiente; si Meta no lo hace desde el panel, usa la operación `/{WABA-ID}/subscribed_apps` descrita en su documentación.
4. Escribe desde el celular de prueba al número de Meta. En GMS > Postventa > Bandeja WhatsApp > Actualizar, debe aparecer el mensaje recibido. La firma X-Hub-Signature-256 se valida sobre el cuerpo original. El webhook rechaza eventos sin firma válida y no envía respuestas directamente. Los estados `sent`, `delivered`, `read`, `failed` se registran y aparecen en Postventa si coinciden con el identificador de envío.
5. La bandeja solo incluye eventos recibidos desde que el webhook está activo. No descarga el historial anterior, archivos adjuntos ni ecos de conversaciones manuales de la app móvil. Acceso reservado al administrador.

## 5. Respuestas automáticas y seguridad
La V3 incluye respuestas de texto por palabras clave: saludo, agenda/citas, precios/cotización, horarios/ubicación. No inventa precios ni disponibilidad, no confirma reservas ni modifica órdenes. Solicitudes no reconocidas quedan para atención humana. Hay un máximo de una respuesta automática por contacto cada 24 horas, dentro de las 24 horas posteriores al mensaje recibido. El sistema registra intentos, evita reenvíos inciertos y excluye las bajas (`BAJA`, `STOP`, `no más mensajes`). El consentimiento de marketing se comprueba antes de plantillas de postventa.
1. En las variables del servidor de pruebas configura `WA_TEST_RECIPIENTS=57XXXXXXXXXX` con tu propio celular autorizado por Meta, sin + ni espacios. Puedes separar varios números de prueba con comas. Deja `WA_ALLOW_ALL_RECIPIENTS=false`.
2. En Supabase habilita las extensiones pg_cron y pg_net y usa Vault. Crea dos secretos (desde Vault si está disponible): `gms_postventa_url` con el dominio HTTPS de prueba, y `gms_postventa_cron_secret` con el mismo CRON_SECRET del servidor. No pegues secretos en archivos SQL que publicarás.
3. Ejecuta en SQL Editor `supabase/04_cron_respuestas_OPCIONAL.sql`. Programa una solicitud cada minuto al endpoint protegido `/api/index?job=whatsapp-replies`. Si quieres postventa automática, ejecuta también `02_cron_postventa_OPCIONAL.sql` (cada 15 minutos). Revisa Integrations > Cron > Jobs y el historial de ejecución. No programes ambos en un ambiente que comparte número/base con otro sistema activo.
4. Solo cuando el webhook reciba mensajes, establece `WA_SEND_ENABLED=true`, `WA_AUTO_REPLY_ENABLED=true`, `CRON_CONFIGURED=true`. Mantén la lista de prueba y vuelve a desplegar. Escribe `Hola`, luego otro día prueba `Quiero agendar`, `precio` y `BAJA`. La respuesta debe aparecer en la bandeja y en el celular en el siguiente ciclo de Cron. Si el estado es REVIEW/ATTEMPTED, comprueba Meta antes de repetir; no se reintenta automáticamente.
5. Cuando termines las pruebas y aceptes el costo, el alcance y el tratamiento de datos, configura el número final y un nuevo token. Solo entonces vacía WA_TEST_RECIPIENTS y establece WA_ALLOW_ALL_RECIPIENTS=true; conserva WA_SEND_ENABLED=true únicamente si quieres enviar realmente.
6. Para detener los envíos: pon WA_SEND_ENABLED=false y WA_AUTO_REPLY_ENABLED=false, vuelve a desplegar; también pausa ambos Cron en Supabase. No se pueden retirar mensajes ya aceptados por Meta. Para reactivar un contacto dado de baja, registra nuevamente su autorización antes de retirar su marca WA_OPTOUT en la base con un administrador.

## 6. Postventa programada: satisfacción y reactivación
En Meta > WhatsApp Manager > Message templates, crea y envía a aprobación las plantillas correspondientes. Usa idioma `es_CO` si está disponible para esa plantilla, o el idioma exacto aprobado. En GMS > Postventa > Reglas, escribe el nombre exacto y código de idioma. La versión exige tres parámetros de cuerpo, en este orden:
- Servicio normal: nombre del cliente, servicio, moto. Ejemplo `gms_seguimiento`: “Hola {{1}}, ¿cómo te fue con el servicio {{2}} de tu {{3}} en GARAJE MOTO SPA? Queremos conocer tu experiencia.” Meta decide la categoría.
- Reactivación: “Hola {{1}}, ha pasado un tiempo desde tu servicio {{2}} en tu {{3}}. ¿Te gustaría agendar una nueva visita a GARAJE MOTO SPA?” Es marketing.
- Membresía: nombre, membresía, número de usos disponibles. Alianza: nombre, alianza, servicio. Crea plantillas separadas y selecciona su nombre exacto. No uses fallback con significado distinto.
Activa la regla, marca Permitir envío automático y activa la configuración de WhatsApp API. Usa solo clientes autorizados, con fecha LISTO y número incluido en la lista de pruebas. Por seguridad, el cron excluye seguimientos vencidos hace más de siete días y procesa lotes pequeños. No recuperes el historial antiguo en producción antes de revisar a quién contactará. El botón manual abre WhatsApp; marca Enviado después de enviar realmente.

## 7. Costos y plan de uso
Meta cobra según mensajes entregados, categoría, país del destinatario y reglas aplicables. Para Colombia, referencias desde 1-oct-2026: marketing USD 0,0125; utilidad USD 0,0008. Desde 1-ene-2027 se ha anunciado utilidad/autenticación/servicio facturable USD 0,0020; marketing USD 0,0125 según reportes del tarifario. Verifica el tarifario oficial de tu WABA antes de activarlo. Los mensajes entrantes no se cobran; las respuestas de servicio tienen condiciones de gratuidad (desde octubre de 2026 se reporta un tramo gratuito de 1.000 al mes por número, luego tarifa aplicable); no asumas servicio ilimitado gratuito. Plantillas de utilidad dentro de ventana de servicio pueden tener condiciones gratuitas. Ejemplo: 200 mensajes marketing × USD 0,0125 = USD 2,50 (aprox. COP 10.000 a una tasa ilustrativa COP 4.000/USD). Alojamiento, impuestos y proveedores de coexistencia pueden tener costos adicionales. Vercel Hobby no está destinado a uso comercial; revisa Pro o un alojamiento compatible. Supabase tiene plan gratuito con límites.

## 8. Diagnóstico rápido
- Error 42P01 / tabla table_versions: ejecuta el SQL 03. Error SSL: conserva DATABASE_CA, no desactives la verificación TLS.
- Meta 401/403: token caducado, permisos, número equivocado o app en modo prueba. Regenera token autorizado; revisa IDs y versión. Webhook 403 en verificación: WA_VERIFY_TOKEN no coincide. Webhook 401 en POST: secreto o firma incorrectos. Webhook 503: revisa logs y conexión; Meta puede volver a intentar.
- Bandeja vacía: verifica dominio, suscripción messages y WABA, Phone Number ID y que la base tenga SQL 03. Asegúrate de que el dominio responde sin autenticación de Vercel para /api/whatsapp.
- No sale respuesta: verifica tres flags, destinatario de prueba, ventana de 24h, cola, estado Cron y ausencia de baja. Si ya hubo respuesta ese día, no enviará otra automáticamente.
- Rendimiento: ejecuta perf-check, compara navegador DevTools > Network, revisa [GMS PERF] en consola y latencia de Supabase. Las cargas iniciales y bloqueos de transacción todavía pueden ser lentos; no hay promesa de tiempo fijo.

## 9. Referencias oficiales y alcance
- Meta Cloud API: https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/
- Meta precios: https://developers.facebook.com/docs/whatsapp/pricing/
- Meta Webhooks: https://developers.facebook.com/docs/graph-api/webhooks/getting-started/
- Meta tokens: https://developers.facebook.com/docs/business-management-apis/system-users/install-apps-and-generate-tokens/
- Supabase Cron: https://supabase.com/docs/guides/cron ; Vault: https://supabase.com/docs/guides/database/vault
- Vercel Node.js: https://vercel.com/docs/functions/runtimes/node-js ; planes: https://vercel.com/pricing

**Pruebas de entrega:** sintaxis JS/MJS y 11 pruebas automatizadas aprobadas. Se probó autenticación, permisos, escritura local, firma, rechazo de eventos, reglas, lista de destinatarios y caché simulada. Además, 26 de 26 consultas de módulos respondieron correctamente sobre una copia local de los registros originales, con un usuario de prueba creado únicamente en memoria. No se ejecutó SQL en tu Supabase, no se usaron credenciales para conectar, no se enviaron mensajes reales ni se desplegó en Vercel. No hay prueba integral de interfaz/navegador o concurrencia real. Mantén una copia del proyecto previo; si necesitas regresar, restaura los archivos anteriores, deja las tablas nuevas (no alteran las antiguas) y desactiva los cron/flags. No borres tus datos.
