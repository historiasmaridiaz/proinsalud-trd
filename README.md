# GMS CONTROL V4

**Instalación de la versión actual: sigue [LEEME_PRIMERO.md](LEEME_PRIMERO.md).** Cambios: [CAMBIOS_V4.md](CAMBIOS_V4.md). El resto de esta guía conserva la documentación base de V3.

# GMS CONTROL V3 — actualización de instalación existente

**Antes de iniciar:** ejecuta `supabase/03_actualizacion_v3.sql` en tu Supabase de pruebas. Conserva `.env`, certificado y datos. No repitas la importación. Consulta [MANUAL_WHATSAPP_V3.md](MANUAL_WHATSAPP_V3.md) para instalación, pruebas y Meta. `npm run perf-check` mide carga y reutilización de datos. Los envíos reales requieren autorización explícita y lista de prueba.

---

# GMS CONTROL WEB — GARAJE MOTO SPA

Migración de la aplicación Google Apps Script GMS CONTROL (versión original 1.2.6, esquema 1.3.0) a HTML/CSS/JavaScript, Node.js, PostgreSQL de Supabase y Vercel. Se conservan los módulos originales y su aspecto visual. No se requiere Google Drive ni Apps Script para las operaciones nuevas.

## 1. Estructura para Visual Studio Code

```text
GMS_CONTROL_WEB/
├── public/
│   ├── index.html              # Acceso, menú y pantalla principal original
│   ├── booking.html            # Reserva pública
│   ├── css/                    # Styles.css y PublicStyles.css originales
│   └── js/                     # ScriptsCore, ScriptsModules, PublicScripts, bridge
├── api/index.js                 # Endpoint HTTP privado y público con controles de acceso
├── server/
│   ├── modules/                # Archivos .gs convertidos a .js, uno por módulo
│   ├── runtime.js              # Capa de compatibilidad de servicios Google sobre Node
│   ├── db.js                   # Conexión PostgreSQL, transacciones y persistencia
│   └── schema.js               # Lectura de Schema.js
├── supabase/
│   ├── 01_schema.sql           # 73 tablas/particiones de módulos + tablas internas
│   ├── schema.json             # Columnas y claves originales
│   └── informe_excel.json      # Cantidades verificadas, sin datos personales
├── scripts/                    # Importación, contraseñas, desarrollo y verificación
├── tests/                      # Pruebas automatizadas
├── .env.example                # Variables de entorno, sin credenciales
├── .gitignore
├── package.json
└── vercel.json
```

## 2. Preparar Supabase

1. Instala [Node.js 22 LTS](https://nodejs.org/) y [Python 3](https://www.python.org/downloads/). Abre la carpeta raíz en [Visual Studio Code](https://code.visualstudio.com/).
2. Crea un proyecto **nuevo y privado** en https://supabase.com/dashboard. No elimines ni modifiques la base original.
3. En SQL Editor → New query, copia y ejecuta todo `supabase/01_schema.sql`. Crea el esquema privado `gms`. Los datos de cada módulo se almacenan en una partición con ID, posición y contenido JSONB para conservar la semántica de Sheets. La interfaz no tiene acceso directo a las tablas. No agregues `gms` a los esquemas expuestos de la Data API.
4. En el panel de Supabase, selecciona Connect y copia la cadena PostgreSQL del pooler (Transaction pooler 6543, o Session pooler 5432). Sustituye `[YOUR-PASSWORD]` con la contraseña de base de datos, codificada como URL cuando incluya caracteres especiales. Referencia: https://supabase.com/docs/guides/database/connecting-to-postgres
5. En la terminal de VS Code (PowerShell), ejecuta:

```powershell
Copy-Item .env.example .env
npm install
```

Abre `.env` y configura `DATABASE_URL`. En caso de error de certificado, descarga el certificado CA desde la configuración de base de datos de Supabase e incluye su PEM en `DATABASE_CA` (saltos de línea como `\n`). No desactives la validación TLS. `APP_URL=http://localhost:3000` durante el desarrollo. Deja `GMS_AUTH_SECRET` vacío si no tienes el secreto original de Apps Script. No compartas `.env`.

## 3. Importar el Excel real (solo una vez)

Conserva una copia del Excel original fuera del repositorio público. Colócalo dentro de una carpeta local llamada `private` (ignorada por Git). Usa el nombre real del archivo, incluida su extensión.

```powershell
New-Item -ItemType Directory -Force private
# Copia el Excel a esa carpeta manualmente y renómbralo database.xlsx
python scripts/convert_excel.py private/database.xlsx
npm run import -- private/datos.json
```

En Windows, si `python` no está disponible pero sí el lanzador, reemplázalo por `py`. El conversor identifica las hojas por sus encabezados y claves, valida duplicados, conserva los valores, interpreta las fechas del Excel en la zona de Colombia y convierte los horarios a texto HH:mm:ss. El informe no imprime datos de clientes. El importador utiliza una transacción y se niega a sobrescribir una base que ya contiene datos. La secuencia de los identificadores se inicia con los máximos existentes. Con el archivo recibido: **73 tablas, 6.573 filas con datos y sin diferencias de encabezados**; la hoja adicional `Hoja 1` está vacía. El ZIP no contiene el Excel ni el JSON privado.

### Acceso de los usuarios existentes

Las contraseñas antiguas dependen de una propiedad del proyecto original `GMS_AUTH_SECRET`. Si dispones de ella, cópiala a `.env` y luego a Vercel sin publicarla; el sistema conserva compatibilidad con los hashes antiguos. Si no, restablece cada cuenta con la herramienta siguiente (sustituye `admin` por el nombre de usuario real de tu Excel):

```powershell
npm run reset-password -- admin
```

La herramienta muestra una contraseña temporal aleatoria en la consola y obliga al cambio de contraseña en la aplicación. Los nuevos hashes usan scrypt. El sistema conserva sus IDs, perfiles y permisos originales. No se incluye una contraseña universal.

## 4. Ejecutar y comprobar localmente

```powershell
npm test
npm run build
npm run dev
```

Abre http://localhost:3000. Reserva pública: http://localhost:3000/?view=booking. Verifica un usuario administrador y uno de permisos restringidos, consulta clientes y motos, crea una reserva ficticia, prueba el flujo de orden, inventario, venta, pago, caja y postventa antes de utilizar datos reales en producción. Compara los totales e IDs con el Excel. Si pruebas escritura sobre la base real de migración, respalda y elimina las pruebas según las reglas del negocio.

## 5. GitHub y Vercel

1. Crea un repositorio **privado** y vacío en https://github.com/new. No selecciones la creación automática de README.
2. En la carpeta raíz del proyecto:

```powershell
git init
git add .
git status
git commit -m "Migración GMS CONTROL a Supabase"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPOSITORIO.git
git push -u origin main
```

Revisa `git status` antes de hacer commit: no deben aparecer `.env`, Excel, JSON de datos, credenciales ni archivos de clientes. Si `git` no está instalado, instala Git for Windows desde https://git-scm.com/download/win.

3. En https://vercel.com/new importa el repositorio. Framework preset: Other. Root Directory: raíz del proyecto. Build Command: `npm run build`. Output Directory: `public`. Node.js: 22.x o una versión compatible.
4. En Settings → Environment Variables añade `DATABASE_URL`, `DATABASE_CA` (si hace falta), `APP_URL` (URL definitiva HTTPS), `GMS_AUTH_SECRET` solo si conservas las contraseñas y `CRON_SECRET` si usarás programación. No uses prefijos públicos para estas variables.
5. Deploy. Si todavía no conoces la URL definitiva, edita `APP_URL` después del primer despliegue y vuelve a desplegar. Verifica el inicio de sesión y los enlaces nuevos de reserva. Los enlaces anteriores que apuntan a script.google.com no cambian de dominio automáticamente.

## 6. Archivos, respaldos y automatizaciones

- Los nuevos adjuntos y copias JSON se guardan como `bytea` privado en `gms.files`. El límite de subida se redujo a 2,5 MB para admitir el transporte base64 en Vercel. Las filas históricas de respaldo se conservan, pero sus archivos físicos de Drive no están en el Excel. En el archivo recibido ADJUNTOS tiene 0 registros; BACKUPS tiene 28. Un respaldo JSON nuevo incluye tablas, no los binarios; configura además copias de PostgreSQL y descarga segura de adjuntos para recuperación completa.
- Los disparadores de Apps Script se reemplazan por el endpoint GET `/api/index`, protegido con `Authorization: Bearer <CRON_SECRET>`. Puedes programar una llamada por hora desde un programador compatible o Vercel Cron según tu plan. No se instala un cron automáticamente para evitar cargos o restricciones. La ejecución comprueba tareas diarias de las 02:00 y 08:00 y la hora de postventa en Colombia; si la llamada llega más tarde, las ejecuta una vez ese día. Configurar la variable sola no instala la tarea. Después de programar y comprobar las llamadas, define `CRON_CONFIGURED=true` para que Salud del sistema indique que se configuró.
- WhatsApp Cloud API se adaptó a `fetch` asíncrono, conservando reglas de consentimiento y plantillas. Se debe configurar de nuevo en Postventa con credenciales de Meta y plantillas aprobadas. El envío por lote se limita a 4 mensajes por solicitud para controlar duración; comprueba los reintentos y estados antes de habilitar envíos automáticos. Un fallo después de la respuesta de Meta y antes de confirmar PostgreSQL podría causar una repetición; requiere revisión antes de activar el envío masivo.
- No se migran propiedades privadas de Apps Script (secretos, configuración de disparadores, tokens Meta) porque no vienen en el RAR/Excel. El inicio de generación de postventa debe revisarse para evitar duplicados históricos. No subas credenciales de Meta al código fuente.

## 7. Alcance y validación

Se reutilizan todos los archivos de lógica `.gs` (renombrados `.js`), el HTML y los scripts originales. Los archivos de instalación/migración históricos permanecen como referencia y no se exponen por HTTP. En su lugar, se usa `01_schema.sql` y los scripts de importación. El backend emula internamente las operaciones de hoja sobre una instantánea de PostgreSQL para minimizar cambios en el negocio; cada solicitud obtiene un bloqueo transaccional y guarda las diferencias. Esta arquitectura favorece compatibilidad, no una optimización SQL definitiva; medir latencia y concurrencia si crece el volumen.

**Comprobado:** extracción del RAR, conversión del Excel completo, 73 tablas, 6573 filas, coincidencia de encabezados y claves sin duplicados, comprobación de sintaxis de JavaScript, 3 pruebas automatizadas en memoria (incluyen inicio de sesión, persistencia de sesión, alta y duplicado de cliente, permiso y reserva pública). Pruebas adicionales en memoria con los datos suministrados: login con contraseña de prueba temporal, bootstrap, dashboard, clientes, motos, servicios, agenda, órdenes, cuentas financieras, analítica, postventa, inventario, salud, reserva pública y lectura agrupada. Ninguna prueba modificó los datos reales.

**Pendiente:** instalación de dependencias en una red que permita npm (el entorno de elaboración no pudo resolver registry.npmjs.org), ejecución SQL y prueba integral de conexión con Supabase, despliegue real Vercel, revisión visual en navegador autenticado, flujos completos de escritura, concurrencia, recuperación de respaldo, automatización horaria y envío real de Meta. No se afirma paridad funcional completa hasta completar estas validaciones. El test histórico `Tests.js` contiene expectativas de versiones antiguas (por ejemplo 66 tablas); las pruebas nuevas usan 73. No cortes la operación en Apps Script hasta validar la nueva versión.
