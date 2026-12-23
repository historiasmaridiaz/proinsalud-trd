# PROINSALUD TRD V5.9.6 — Vercel

1. Sincronizar el aplicativo local y respaldar los cambios.
2. Crear un repositorio privado de GitHub y subir el contenido de esta carpeta (public/, vercel.json, README.md y .gitignore).
3. En Vercel, importar el repositorio. Root Directory: raíz del repositorio; Framework: Other; Build e Install Command: vacíos; Output Directory: public. vercel.json ya configura estos valores y las cabeceras.
4. Deploy. Usar un plan autorizado para el uso institucional; Hobby es personal/no comercial.
5. En Supabase Authentication > URL Configuration configurar el dominio real y las rutas de redirección necesarias.
6. Probar sesión, permisos de usuarios, sincronización, auditoría, exportaciones, audio y Gemini con texto ficticio.

No ejecutar migraciones SQL ni cambiar claves Gemini. public/config.js debe contener solo la URL y la clave publicable de Supabase. No subir respaldos, SQL, audios ni claves privadas. Los logos y organigramas estáticos pueden ser públicos: obtener autorización institucional o proteger el alojamiento antes de desplegar. Un repositorio privado no protege por sí mismo el sitio.

El archivo vercel.json traslada las cabeceras de Cloudflare al alojamiento Vercel. La configuración no ha sido probada en un despliegue real.


## V5.9.6 — Eliminación de grabaciones
Ejecutar primero `permiso_eliminar_audios_v5_9_6.sql` (archivo entregado por separado para el paquete web) en Supabase. No repetir migraciones anteriores. Ver guía de eliminación.
