# V5.2 — Estabilidad PostgreSQL

- Control de errores de conexiones activas e inactivas del pool.
- Procesador de pruebas sin bloqueo global de negocio; conserva bloqueo por fila y registro de intento antes de enviar.
- Ciclo local cada 15 segundos, espera progresiva ante fallos.
- Respuesta HTTP 503 ante bloqueo/desconexión y 400 para validaciones V5.
- Sin cambios SQL adicionales a V5.1. No repetir importación.
- 25 pruebas automatizadas y comprobación de sintaxis superadas con Node 22. Dependencia pg no instalada en entorno de pruebas: simulaciones, no validación contra Supabase real.
- Detener servidores anteriores antes de ejecutar. Si hay bloqueo persistente, consultar pg_stat_activity sin cancelar sesiones indiscriminadamente.
- Verificar historial de pruebas antes de repetir envíos; ATTEMPTED puede indicar un envío incierto.
