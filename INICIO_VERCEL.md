# GMS CONTROL V5.5 — edición de despliegue

Corrección de EUSAGE (npm ci sin lockfile visible), 28 de diciembre de 2026.

## Subir al repositorio privado existente

El ZIP tiene todos los archivos en la raíz; extráelo en una carpeta nueva. No subas el ZIP como archivo ni una carpeta que lo contenga. Si usas Git, clona primero el repositorio existente y copia los archivos extraídos dentro del clon, conservando su carpeta .git. No copies .env ni node_modules. Comprueba `git status`, `git add .`, `git diff --cached --name-only`, `git commit -m "Corregir despliegue V5.5"` y `git push origin main`. No fuerces el push. Si ya subiste archivos en una carpeta anidada, verifica que no quede una copia innecesaria y que el código de la raíz sea el actualizado.

En la pestaña Code del repositorio, rama main, deben verse `package.json`, `package-lock.json`, `vercel.json`, `api/`, `server/`, `public/`, `scripts/`, `supabase/` y `tests/` directamente. Los archivos ocultos `.gitignore` y `.vercelignore` también deben estar presentes. `.env.example` es una plantilla sin secretos.

## Vercel > proyecto moto-spa > Settings > Build and Deployment

| Campo | Valor |
|---|---|
| Framework Preset | Other |
| Root Directory | raíz (`./` o vacío) |
| Node.js Version | 22.x |
| Install Command | npm install --no-audit --no-fund |
| Build Command | npm run build |
| Output Directory | public |

Guarda los cambios. Vercel puede tomar los valores de vercel.json. Desactiva o cambia cualquier override anterior de `npm ci` y verifica que el siguiente despliegue corresponda al nuevo commit de main, no al despliegue inicial fallido. Si utilizas Redeploy, elige el nuevo commit y desactiva la caché de build para la primera prueba.

No borres ni vuelvas a crear el proyecto Vercel existente. Conserva sus variables de entorno. Si aún no las configuraste, utiliza los valores vigentes de tu .env local privado en Settings > Environment Variables. No copies .env al repositorio, aunque sea privado. No modifiques la base de datos ni vuelvas a migrar si ya aplicaste la migración V5. Mantén los envíos generales desactivados durante las pruebas. Sigue GUIA_WHATSAPP_V55.md para el webhook y Cron una vez que el sitio esté disponible.

## Alcance y comprobaciones

El código funcional de Postventa y los demás módulos no se cambió. Se conservó el lockfile original, se fijó Node.js 22.x en los metadatos y se añadió el comando de instalación a vercel.json. La instalación con npm se validó en modo dry-run offline (14 paquetes), las 43 pruebas automatizadas pasaron y se verificó la sintaxis. No fue posible descargar los paquetes reales del registro npm desde el entorno de preparación, ni ejecutar un despliegue real en Vercel. El build normal sigue exigiendo la dependencia pg; no se ocultó ni desactivó esa validación. El resultado final debe verificarse en los logs del nuevo despliegue. No se hicieron consultas ni cambios en Supabase/YCloud.

Vercel Hobby es para uso personal/no comercial; para operar el negocio en producción usa un plan que permita el uso comercial.
