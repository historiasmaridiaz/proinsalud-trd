# Cambios V4

Base: proyecto completo GMS_CONTROL_V3_LISTO.

## Interfaz
- Spinner amarillo/blanco según color del botón, sin cambiar texto; `aria-busy`, protección de clic repetido y envío repetido por teclado; restauración en éxito/error. Integrado en manejadores de clic/submit e inline, y en ambos portales de reservas.
- Se mantiene el contenido disponible al actualizar y se indica «Actualizando…»; primera carga muestra «Cargando módulo…». Error de recarga de la misma vista ya no deja indefinidamente el esqueleto.
- Cancelación de lecturas obsoletas al cambiar de ruta, sin cancelar escrituras. Se mantiene la cola de renderizado para evitar mezclar resultados de módulos heredados.
- No se realizan precargas especulativas al pasar el cursor sobre el menú o una fila. Un lote fallido no se multiplica en solicitudes individuales.
- Tiempo máximo de espera HTTP de 55 s y aviso de comprobar un guardado incierto antes de repetirlo.
- Disponibilidad de reservas: las respuestas antiguas al cambiar de fecha no sobrescriben la fecha seleccionada. Contador de carga concurrente en portal público.
- Protección de caché del directorio y datos auxiliares contra respuestas obsoletas tras cambios de sesión/escritura; botón genérico de formulario se rehabilita aunque la validación no cierre el modal.

## Servidor
- Lecturas explícitamente revisadas de Agenda, Servicios, Órdenes, Clientes, Inventario, Dashboard, Analítica, Gastos, CxC, Proveedores, Planes y otros catálogos pueden usar un snapshot SQL en una sola consulta sin bloqueo global de escritura. Si la operación modifica propiedades, tablas o archivos, se descarta ese resultado y se usa la ruta transaccional original. Se mantiene autenticación y permisos.
- Pool de tres conexiones reutilizables; la seguridad TLS permanece activa. No se modifican reglas de negocio ni esquemas V3. Las operaciones que pueden cambiar estados (por ejemplo Postventa) mantienen bloqueo transaccional.
- `perf-check` mide la lectura del snapshot sin adquirir bloqueo de escritura.
- No hay migración SQL V4 adicional.

## Pruebas
16/16 pruebas automatizadas superadas en Node 22: autenticación, permisos, escrituras, caché, WhatsApp, spinner, duplicados, consulta rápida y cancelación de lectura. La revisión de sintaxis y carga de módulos también pasó. No se instaló pg en el entorno de prueba (caché de npm incompleta); las pruebas de base son simuladas o en memoria. Chromium no pudo acceder a la URL local de prueba por restricciones del entorno. No se comprobó el rendimiento real ni la totalidad de formularios contra Supabase.
