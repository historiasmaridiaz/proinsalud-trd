var GMS = Object.freeze({
  APP_NAME: 'GMS CONTROL',
  APP_VERSION: '1.2.6',
  SCHEMA_VERSION: '1.3.0',
  TZ: 'America/Bogota',
  DEFAULT_SEDE_ID: 'SED-001',
  TABLES: {
    CONFIG: {
      name: 'CONFIG',
      pk: 'config_id',
      headers: ["config_id", "scope", "sede_id", "grupo", "clave", "valor", "tipo_dato", "descripcion", "editable_ui", "sensible", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    SEDES: {
      name: 'SEDES',
      pk: 'sede_id',
      headers: ["sede_id", "codigo", "nombre", "telefono", "whatsapp", "email", "direccion", "ciudad", "departamento", "pais", "timezone", "moneda", "logo_file_id", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    CATALOGOS: {
      name: 'CATALOGOS',
      pk: 'catalogo_item_id',
      headers: ["catalogo_item_id", "grupo", "codigo", "nombre", "descripcion", "valor_extra", "orden", "es_default", "activo", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    CATEGORIAS_CILINDRADA: {
      name: 'CATEGORIAS_CILINDRADA',
      pk: 'categoria_cilindrada_id',
      headers: ["categoria_cilindrada_id", "codigo", "nombre", "cc_min", "cc_max", "orden", "activo", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    HORARIOS: {
      name: 'HORARIOS',
      pk: 'horario_id',
      headers: ["horario_id", "sede_id", "dia_semana_num", "dia_semana_nombre", "habilitado", "hora_apertura", "hora_cierre", "max_motos_simultaneas", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    ZONAS_TRABAJO: {
      name: 'ZONAS_TRABAJO',
      pk: 'zona_id',
      headers: ["zona_id", "sede_id", "codigo", "nombre", "descripcion", "capacidad_simultanea", "orden", "activo", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    USUARIOS: {
      name: 'USUARIOS',
      pk: 'usuario_id',
      headers: ["usuario_id", "personal_id", "username", "email", "nombre_mostrar", "auth_mode", "password_hash", "password_salt", "rol_id", "failed_attempts", "locked_until", "password_change_required", "last_login_at", "session_version", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    ROLES: {
      name: 'ROLES',
      pk: 'rol_id',
      headers: ["rol_id", "codigo", "nombre", "descripcion", "nivel", "sistema", "activo", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    ROL_PERMISOS: {
      name: 'ROL_PERMISOS',
      pk: 'rol_permiso_id',
      headers: ["rol_permiso_id", "rol_id", "modulo", "accion", "permitido", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    USUARIO_PERMISOS: {
      name: 'USUARIO_PERMISOS',
      pk: 'usuario_permiso_id',
      headers: ["usuario_permiso_id", "usuario_id", "modulo", "accion", "permitido", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    TRANSACCIONES: {
      name: 'TRANSACCIONES',
      pk: 'tx_id',
      headers: ["tx_id", "request_id", "tipo", "modulo", "usuario_id", "entidad_tipo", "entidad_id", "estado", "started_at", "completed_at", "error_code", "error_message", "metadata_json"],
      versioned: false
    },
    MIGRACIONES: {
      name: 'MIGRACIONES',
      pk: 'migration_id',
      headers: ["migration_id", "schema_version", "descripcion", "applied_at", "applied_by", "checksum", "estado", "detalle"],
      versioned: false
    },
    CLIENTES: {
      name: 'CLIENTES',
      pk: 'cliente_id',
      headers: ["cliente_id", "sede_origen_id", "tipo_documento", "numero_documento", "nombre_completo", "celular", "whatsapp", "correo", "fecha_nacimiento", "direccion", "ciudad", "fuente_captacion", "fecha_registro", "privacy_consent", "privacy_consent_at", "marketing_opt_in", "preferencias", "observaciones", "alertas", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    CLIENTE_METRICAS: {
      name: 'CLIENTE_METRICAS',
      pk: 'cliente_metrica_id',
      headers: ["cliente_metrica_id", "cliente_id", "visitas_total", "ultima_visita_at", "proxima_reserva_at", "total_gastado", "ticket_promedio", "servicio_favorito_id", "frecuencia_promedio_dias", "recencia_dias", "puntos_saldo", "visitas_fidelizacion_saldo", "r_score", "f_score", "m_score", "rfm_score", "segmento", "fecha_primera_compra", "fecha_ultima_compra", "calculated_at", "source_version", "estado"],
      versioned: false
    },
    MOTOS: {
      name: 'MOTOS',
      pk: 'moto_id',
      headers: ["moto_id", "cliente_id", "placa", "marca", "linea_modelo", "cilindraje_cc", "categoria_cilindrada_id", "anio", "color", "tipo", "kilometraje_actual", "observaciones", "fecha_registro", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    RECOMENDACIONES_MOTO: {
      name: 'RECOMENDACIONES_MOTO',
      pk: 'recomendacion_id',
      headers: ["recomendacion_id", "moto_id", "orden_id_origen", "servicio_id", "fecha_recomendada", "kilometraje_recomendado", "descripcion", "prioridad", "estado", "completada_orden_id", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    SERVICIOS: {
      name: 'SERVICIOS',
      pk: 'servicio_id',
      headers: ["servicio_id", "codigo", "nombre", "tipo", "categoria", "descripcion", "duracion_total_min", "zona_principal_id", "imagen_file_id", "permite_precio_cilindrada", "precio_base", "costo_estimado_cache", "comision_habilitada", "requiere_inspeccion", "requiere_calidad", "visible_publico", "orden_visual", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    SERVICIO_PRECIOS: {
      name: 'SERVICIO_PRECIOS',
      pk: 'servicio_precio_id',
      headers: ["servicio_precio_id", "servicio_id", "categoria_cilindrada_id", "precio", "fecha_desde", "fecha_hasta", "activo", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    SERVICIO_COMPONENTES: {
      name: 'SERVICIO_COMPONENTES',
      pk: 'servicio_componente_id',
      headers: ["servicio_componente_id", "paquete_servicio_id", "componente_servicio_id", "cantidad", "incluido", "orden", "activo", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    SERVICIO_ETAPAS: {
      name: 'SERVICIO_ETAPAS',
      pk: 'servicio_etapa_id',
      headers: ["servicio_etapa_id", "servicio_id", "etapa_codigo", "zona_id", "duracion_min", "orden", "obligatoria", "activo", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    SERVICIO_INSUMOS: {
      name: 'SERVICIO_INSUMOS',
      pk: 'servicio_insumo_id',
      headers: ["servicio_insumo_id", "servicio_id", "producto_id", "categoria_cilindrada_id", "cantidad_estandar", "unidad", "factor_merma_pct", "descontar_automatico", "activo", "created_at", "created_by", "updated_at", "updated_by", "version", "peso_consumo"],
      versioned: true
    },
    AGENDA: {
      name: 'AGENDA',
      pk: 'reserva_id',
      headers: ["reserva_id", "sede_id", "canal_origen", "cliente_id", "moto_id", "nombre_contacto", "telefono_contacto", "email_contacto", "placa_contacto", "marca_contacto", "modelo_contacto", "cilindraje_contacto", "categoria_cilindrada_id", "servicio_principal_id", "fecha_inicio", "fecha_fin_estimada", "duracion_min", "operario_id", "estado", "confirmada_at", "llegada_at", "cancelada_at", "cancelacion_motivo", "no_show_at", "orden_id", "codigo_consulta", "token_consulta_hash", "notas_cliente", "observaciones_internas", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    AGENDA_ADICIONALES: {
      name: 'AGENDA_ADICIONALES',
      pk: 'reserva_detalle_id',
      headers: ["reserva_detalle_id", "reserva_id", "servicio_id", "tipo_item", "cantidad", "precio_estimado", "duracion_adicional_min", "estado", "created_at", "created_by"],
      versioned: false
    },
    RESERVA_LINKS: {
      name: 'RESERVA_LINKS',
      pk: 'reserva_link_id',
      headers: ["reserva_link_id", "sede_id", "token_hash", "cliente_id", "moto_id", "servicio_principal_id", "adicionales_json", "estado", "expira_at", "usado_at", "reserva_id", "ultimo_acceso_at", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    BLOQUEOS_AGENDA: {
      name: 'BLOQUEOS_AGENDA',
      pk: 'bloqueo_id',
      headers: ["bloqueo_id", "sede_id", "zona_id", "operario_id", "fecha_inicio", "fecha_fin", "tipo", "motivo", "bloquea_reservas", "estado", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    ORDENES: {
      name: 'ORDENES',
      pk: 'orden_id',
      headers: ["orden_id", "numero_orden", "sede_id", "reserva_id", "cliente_id", "moto_id", "fuente", "fecha_orden", "recepcion_at", "kilometraje_recepcion", "operario_principal_id", "estado_orden", "etapa_actual", "prioridad", "subtotal", "descuento_total", "impuesto_total", "total", "costo_insumos_estimado_cache", "saldo_cache", "tracking_enabled", "tracking_token_hash", "observaciones_cliente", "observaciones_internas", "started_at", "completed_at", "delivered_at", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    ORDEN_DETALLE: {
      name: 'ORDEN_DETALLE',
      pk: 'orden_detalle_id',
      headers: ["orden_detalle_id", "orden_id", "servicio_id", "tipo_item", "descripcion_snapshot", "categoria_cilindrada_id", "cantidad", "precio_unitario", "descuento_tipo", "descuento_valor", "descuento_monto", "impuesto_pct", "impuesto_monto", "total_linea", "duracion_estimada_min", "operario_id", "autorizado_cliente", "autorizado_at", "origen", "membresia_id", "fidelizacion_mov_id", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    ORDEN_INSUMOS: {
      name: 'ORDEN_INSUMOS',
      pk: 'orden_insumo_id',
      headers: ["orden_insumo_id", "orden_id", "orden_detalle_id", "producto_id", "cantidad_estandar", "cantidad_real", "unidad", "costo_unitario", "costo_total", "origen_calculo", "confirmado_por", "confirmado_at", "inventario_mov_id", "estado", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    CHECKLIST_ITEMS: {
      name: 'CHECKLIST_ITEMS',
      pk: 'checklist_item_id',
      headers: ["checklist_item_id", "tipo", "categoria", "codigo", "nombre", "descripcion", "tipo_respuesta", "opciones", "requiere_foto_si_no_ok", "obligatorio", "orden", "version_schema", "activo", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    INSPECCIONES: {
      name: 'INSPECCIONES',
      pk: 'inspeccion_id',
      headers: ["inspeccion_id", "orden_id", "cliente_id", "moto_id", "checklist_version", "estado_general", "kilometraje", "nivel_combustible", "observaciones", "aceptacion_requerida", "aceptado_cliente", "aceptante_nombre", "aceptante_documento", "aceptado_at", "firma_adjunto_id", "inspector_usuario_id", "iniciada_at", "finalizada_at", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    INSPECCION_ITEMS: {
      name: 'INSPECCION_ITEMS',
      pk: 'inspeccion_item_resp_id',
      headers: ["inspeccion_item_resp_id", "inspeccion_id", "checklist_item_id", "respuesta", "valor_texto", "severidad", "observacion", "adjunto_id", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    PROCESO: {
      name: 'PROCESO',
      pk: 'proceso_id',
      headers: ["proceso_id", "orden_id", "secuencia", "etapa_codigo", "zona_id", "operario_id", "inicio_at", "fin_at", "duracion_bruta_min", "pausa_min", "duracion_productiva_min", "motivo", "iniciado_por", "finalizado_por", "estado", "created_at", "updated_at"],
      versioned: false
    },
    CALIDAD: {
      name: 'CALIDAD',
      pk: 'calidad_id',
      headers: ["calidad_id", "orden_id", "checklist_version", "inspector_usuario_id", "resultado", "motivo_correccion", "ronda_numero", "iniciada_at", "finalizada_at", "estado", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    CALIDAD_ITEMS: {
      name: 'CALIDAD_ITEMS',
      pk: 'calidad_item_resp_id',
      headers: ["calidad_item_resp_id", "calidad_id", "checklist_item_id", "respuesta", "observacion", "adjunto_id", "created_at", "created_by"],
      versioned: false
    },
    ENTREGAS: {
      name: 'ENTREGAS',
      pk: 'entrega_id',
      headers: ["entrega_id", "orden_id", "venta_id", "cliente_id", "moto_id", "total", "pagado", "saldo", "entregado_a", "documento_entrega", "observaciones", "recibido_conforme", "firma_adjunto_id", "entregada_at", "usuario_id", "estado", "created_at", "created_by"],
      versioned: false
    },
    PLANES_MEMBRESIA: {
      name: 'PLANES_MEMBRESIA',
      pk: 'plan_id',
      headers: ["plan_id", "codigo", "nombre", "descripcion", "precio", "periodicidad", "duracion_dias", "renovacion_automatica_disponible", "descuento_general_pct", "visible_publico", "orden", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    PLAN_MEMBRESIA_BENEFICIOS: {
      name: 'PLAN_MEMBRESIA_BENEFICIOS',
      pk: 'plan_beneficio_id',
      headers: ["plan_beneficio_id", "plan_id", "tipo_beneficio", "servicio_id", "cantidad_incluida", "descuento_pct", "vigencia_por_periodo", "descripcion", "orden", "activo", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    MEMBRESIAS: {
      name: 'MEMBRESIAS',
      pk: 'membresia_id',
      headers: ["membresia_id", "cliente_id", "plan_id", "sede_id", "fecha_inicio", "fecha_vencimiento", "periodicidad", "precio_contratado", "renovacion_automatica", "proxima_renovacion_at", "servicios_disponibles_cache", "estado", "venta_origen_id", "cancelada_at", "cancelacion_motivo", "pausada_desde", "pausada_hasta", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    MEMBRESIA_CONSUMOS: {
      name: 'MEMBRESIA_CONSUMOS',
      pk: 'consumo_id',
      headers: ["consumo_id", "membresia_id", "plan_beneficio_id", "orden_id", "orden_detalle_id", "servicio_id", "cantidad", "valor_beneficio", "consumido_at", "usuario_id", "estado", "reversado_por_consumo_id", "created_at", "created_by"],
      versioned: false
    },
    FIDELIZACION_REGLAS: {
      name: 'FIDELIZACION_REGLAS',
      pk: 'regla_id',
      headers: ["regla_id", "nombre", "tipo", "evento_acumulacion", "umbral", "recompensa_tipo", "servicio_id", "descuento_pct", "puntos_otorga", "visitas_otorga", "vigencia_dias", "acumulable", "orden", "activo", "fecha_desde", "fecha_hasta", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    FIDELIZACION_MOV: {
      name: 'FIDELIZACION_MOV',
      pk: 'fidelizacion_mov_id',
      headers: ["fidelizacion_mov_id", "cliente_id", "regla_id", "orden_id", "tipo_mov", "puntos_delta", "visitas_delta", "recompensa_descripcion", "vence_at", "saldo_puntos_resultante", "saldo_visitas_resultante", "usuario_id", "motivo", "estado", "created_at"],
      versioned: false
    },
    ALIANZAS: {
      name: 'ALIANZAS',
      pk: 'alianza_id',
      headers: ["alianza_id", "sede_id", "nombre", "tipo", "contacto", "telefono", "descripcion", "fecha_inicio", "fecha_fin", "estado", "created_at", "created_by", "updated_at", "updated_by", "version", "meta_servicios_mes", "alerta_meses_baja"],
      versioned: true
    },
    ALIANZA_BENEFICIOS: {
      name: 'ALIANZA_BENEFICIOS',
      pk: 'alianza_beneficio_id',
      headers: ["alianza_beneficio_id", "alianza_id", "nombre", "tipo_beneficio", "servicio_id", "descuento_pct", "precio_especial", "usos_max_cliente", "descripcion", "activo", "created_at", "created_by", "updated_at", "updated_by", "valor_bono", "aplica_a"],
      versioned: false
    },
    CLIENTE_ALIANZAS: {
      name: 'CLIENTE_ALIANZAS',
      pk: 'cliente_alianza_id',
      headers: ["cliente_alianza_id", "cliente_id", "alianza_id", "fecha_inicio", "fecha_fin", "identificacion_afiliado", "estado", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    BENEFICIO_APLICACIONES: {
      name: 'BENEFICIO_APLICACIONES',
      pk: 'beneficio_aplicacion_id',
      headers: ["beneficio_aplicacion_id", "cliente_id", "alianza_id", "alianza_beneficio_id", "membresia_id", "reserva_id", "orden_id", "tipo", "valor_beneficio", "aplicado_at", "estado", "observaciones", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    VENTAS: {
      name: 'VENTAS',
      pk: 'venta_id',
      headers: ["venta_id", "numero_venta", "sede_id", "orden_id", "cliente_id", "tipo_venta", "fecha_venta", "subtotal", "descuento_total", "impuesto_total", "total", "costo_estimado", "monto_pagado_cache", "saldo_cache", "estado_pago", "estado_venta", "anulada_at", "anulada_por", "anulacion_motivo", "request_id", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    VENTA_DETALLE: {
      name: 'VENTA_DETALLE',
      pk: 'venta_detalle_id',
      headers: ["venta_detalle_id", "venta_id", "referencia_tipo", "referencia_id", "descripcion_snapshot", "cantidad", "precio_unitario", "descuento_monto", "impuesto_monto", "total_linea", "costo_unitario_estimado", "costo_total_estimado", "estado", "created_at", "created_by"],
      versioned: false
    },
    PAGOS: {
      name: 'PAGOS',
      pk: 'pago_id',
      headers: ["pago_id", "venta_id", "cuenta_cobrar_id", "caja_id", "sede_id", "tipo", "metodo_pago_codigo", "monto", "referencia_externa", "observacion", "pago_referencia_id", "fecha_pago", "usuario_id", "request_id", "estado", "created_at", "created_by", "cuenta_dinero_id"],
      versioned: false
    },
    CUENTAS_COBRAR: {
      name: 'CUENTAS_COBRAR',
      pk: 'cxc_id',
      headers: ["cxc_id", "venta_id", "cliente_id", "fecha_origen", "fecha_vencimiento", "monto_original", "monto_pagado_cache", "saldo_cache", "dias_mora_cache", "estado", "observaciones", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    CAJA: {
      name: 'CAJA',
      pk: 'caja_id',
      headers: ["caja_id", "sede_id", "usuario_apertura_id", "abierta_at", "base_inicial", "usuario_cierre_id", "cerrada_at", "efectivo_esperado", "efectivo_contado", "diferencia", "ventas_efectivo", "ventas_electronicas", "gastos_efectivo", "retiros", "ajustes", "total_movimientos", "observaciones_apertura", "observaciones_cierre", "estado", "request_id_apertura", "request_id_cierre", "created_at"],
      versioned: false
    },
    MOVIMIENTOS_CAJA: {
      name: 'MOVIMIENTOS_CAJA',
      pk: 'mov_caja_id',
      headers: ["mov_caja_id", "caja_id", "sede_id", "tipo_movimiento", "naturaleza", "origen_tipo", "origen_id", "metodo_pago_codigo", "monto", "concepto", "referencia", "usuario_id", "fecha_mov", "request_id", "estado", "reversa_mov_id", "created_at", "cuenta_dinero_id"],
      versioned: false
    },
    CUENTAS_DINERO: {
      name: 'CUENTAS_DINERO',
      pk: 'cuenta_dinero_id',
      headers: ["cuenta_dinero_id", "sede_id", "codigo", "nombre", "tipo", "metodo_pago_codigo", "saldo_inicial", "fecha_saldo_inicial", "orden", "activo", "observaciones", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    TRANSFERENCIAS_DINERO: {
      name: 'TRANSFERENCIAS_DINERO',
      pk: 'transferencia_id',
      headers: ["transferencia_id", "sede_id", "fecha_transferencia", "cuenta_origen_id", "cuenta_destino_id", "monto", "descripcion", "estado", "anulada_at", "anulada_por", "anulacion_motivo", "request_id", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    GASTOS: {
      name: 'GASTOS',
      pk: 'gasto_id',
      headers: ["gasto_id", "sede_id", "fecha_gasto", "categoria_codigo", "descripcion", "proveedor_id", "valor", "metodo_pago_codigo", "responsable_id", "caja_id", "comprobante_adjunto_id", "observaciones", "estado", "anulada_at", "anulada_por", "anulacion_motivo", "request_id", "created_at", "created_by", "updated_at", "updated_by", "version", "cuenta_dinero_id", "proveedor_otro"],
      versioned: true
    },
    PROVEEDORES: {
      name: 'PROVEEDORES',
      pk: 'proveedor_id',
      headers: ["proveedor_id", "tipo_documento", "numero_documento", "nombre", "contacto", "telefono", "correo", "direccion", "ciudad", "productos_observados", "observaciones", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    PRODUCTOS: {
      name: 'PRODUCTOS',
      pk: 'producto_id',
      headers: ["producto_id", "sku", "nombre", "categoria", "tipo", "unidad_base", "unidad_compra", "factor_conversion", "stock_actual_cache", "stock_min", "stock_max", "costo_promedio_cache", "ultimo_costo", "proveedor_principal_id", "ubicacion", "controla_stock", "permite_consumo_servicio", "estado", "created_at", "created_by", "updated_at", "updated_by", "version", "base_consumo_tipo", "base_consumo_servicio_id", "promedio_consumo_cache", "rendimiento_estimado_cache", "costo_consumo_promedio_cache", "ultimo_conteo_at", "descripcion", "presentacion_cantidad", "presentacion_unidad", "costo_presentacion_referencia", "marca_referencia", "precio_venta", "venta_publico", "stock_venta_asignado", "cantidad_base_por_unidad_venta"],
      versioned: true
    },
    INVENTARIO_MOV: {
      name: 'INVENTARIO_MOV',
      pk: 'inventario_mov_id',
      headers: ["inventario_mov_id", "sede_id", "producto_id", "tipo_mov", "referencia_tipo", "referencia_id", "cantidad_entrada", "cantidad_salida", "costo_unitario", "valor_mov", "stock_resultante", "costo_promedio_resultante", "motivo", "usuario_id", "fecha_mov", "request_id", "reversa_mov_id", "estado", "created_at"],
      versioned: false
    },
    INVENTARIO_CONTEOS: {
      name: 'INVENTARIO_CONTEOS',
      pk: 'conteo_id',
      headers: ["conteo_id", "sede_id", "producto_id", "periodo_desde", "periodo_hasta", "stock_sistema_antes", "conteo_real", "diferencia", "consumo_periodo", "base_consumo_tipo", "base_consumo_servicio_id", "base_unidades", "consumo_promedio_periodo", "consumo_promedio_ponderado", "rendimiento_estimado", "costo_unitario_promedio", "costo_por_base", "observaciones", "usuario_id", "inventario_mov_id", "created_at", "costo_consumo_periodo", "ventas_servicios_asociados", "margen_contribucion_estimado", "servicios_resumen_json"],
      versioned: false
    },
    COMPRAS: {
      name: 'COMPRAS',
      pk: 'compra_id',
      headers: ["compra_id", "numero_compra", "sede_id", "proveedor_id", "fecha_compra", "subtotal", "impuesto_total", "total", "metodo_pago_codigo", "estado", "comprobante_adjunto_id", "observaciones", "confirmada_at", "confirmada_por", "anulada_at", "anulada_por", "request_id", "created_at", "created_by", "updated_at", "updated_by", "version", "cuenta_dinero_id", "envio_total", "otros_costos_total", "numero_comprobante"],
      versioned: true
    },
    COMPRA_DETALLE: {
      name: 'COMPRA_DETALLE',
      pk: 'compra_detalle_id',
      headers: ["compra_detalle_id", "compra_id", "producto_id", "cantidad_compra", "unidad_compra", "factor_conversion", "cantidad_base", "costo_unitario_compra", "costo_unitario_base", "subtotal", "impuesto", "total", "inventario_mov_id", "estado", "created_at", "created_by", "presentacion_nombre", "contenido_por_envase", "contenido_unidad", "envio_asignado", "otros_costos_asignados"],
      versioned: false
    },
    PERSONAL: {
      name: 'PERSONAL',
      pk: 'personal_id',
      headers: ["personal_id", "sede_id", "nombre", "tipo_documento", "numero_documento", "celular", "correo", "cargo", "fecha_ingreso", "fecha_retiro", "comision_habilitada", "observaciones", "estado", "created_at", "created_by", "updated_at", "updated_by", "version"],
      versioned: true
    },
    COMISION_REGLAS: {
      name: 'COMISION_REGLAS',
      pk: 'comision_regla_id',
      headers: ["comision_regla_id", "servicio_id", "cargo", "personal_id", "tipo", "base", "valor", "fecha_desde", "fecha_hasta", "prioridad", "activo", "created_at", "created_by", "updated_at", "updated_by"],
      versioned: false
    },
    COMISIONES: {
      name: 'COMISIONES',
      pk: 'comision_id',
      headers: ["comision_id", "personal_id", "orden_id", "orden_detalle_id", "venta_id", "comision_regla_id", "base_calculo", "valor_comision", "generado_at", "aprobado_at", "aprobado_por", "pagado_at", "referencia_pago", "estado", "observaciones", "created_at"],
      versioned: false
    },
    ADJUNTOS: {
      name: 'ADJUNTOS',
      pk: 'adjunto_id',
      headers: ["adjunto_id", "sede_id", "entidad_tipo", "entidad_id", "categoria", "file_id", "file_name", "mime_type", "size_bytes", "drive_url", "thumbnail_file_id", "checksum", "uploaded_at", "uploaded_by", "estado"],
      versioned: false
    },

    POSTVENTA_REGLAS: {
      name: 'POSTVENTA_REGLAS',
      pk: 'postventa_regla_id',
      headers: ["postventa_regla_id","codigo","nombre","dias_despues","objetivo","mensaje_base","mensaje_membresia","mensaje_alianza","meta_template_base","meta_template_membresia","meta_template_alianza","idioma_meta","auto_envio","orden","activo","created_at","created_by","updated_at","updated_by","version"],
      versioned: true
    },
    POSTVENTA: {
      name: 'POSTVENTA',
      pk: 'postventa_id',
      headers: ["postventa_id","sede_id","cliente_id","orden_id","venta_id","moto_id","regla_id","tipo_contexto","servicio_resumen","cliente_nombre_snapshot","whatsapp_snapshot","moto_snapshot","alianza_snapshot","membresia_snapshot","usos_disponibles_snapshot","fecha_base","programada_at","mensaje","estado","canal","intento_count","ultimo_intento_at","enviado_at","meta_message_id","error_ultimo","respondido_at","respuesta_nota","omitido_at","omitido_motivo","cancelado_at","cancelacion_motivo","created_at","created_by","updated_at","updated_by","version"],
      versioned: true
    },
    NOTIFICACIONES: {
      name: 'NOTIFICACIONES',
      pk: 'notificacion_id',
      headers: ["notificacion_id", "usuario_id", "rol_id", "cliente_id", "sede_id", "tipo", "prioridad", "titulo", "mensaje", "entidad_tipo", "entidad_id", "canal", "programada_at", "generada_at", "leida_at", "resuelta_at", "estado", "created_at"],
      versioned: false
    },
    AUDITORIA: {
      name: 'AUDITORIA',
      pk: 'auditoria_id',
      headers: ["auditoria_id", "tx_id", "usuario_id", "sede_id", "modulo", "accion", "entidad_tipo", "entidad_id", "resumen", "antes_json", "despues_json", "fecha_hora", "request_id", "severidad"],
      versioned: false
    },
    ERRORES: {
      name: 'ERRORES',
      pk: 'error_id',
      headers: ["error_id", "tx_id", "usuario_id", "modulo", "accion", "error_code", "mensaje_usuario", "mensaje_tecnico", "stack_trace", "payload_resumido", "fecha_hora", "resuelto", "resuelto_at", "resuelto_por"],
      versioned: false
    },
    BACKUPS: {
      name: 'BACKUPS',
      pk: 'backup_id',
      headers: ["backup_id", "tipo", "spreadsheet_file_id", "backup_file_id", "backup_name", "carpeta_drive_id", "iniciado_at", "finalizado_at", "usuario_id", "estado", "error_message", "tamano_bytes", "retencion_hasta"],
      versioned: false
    },
    BUSQUEDA_INDEX: {
      name: 'BUSQUEDA_INDEX',
      pk: 'index_id',
      headers: ["index_id", "entidad_tipo", "entidad_id", "sede_id", "texto_principal", "texto_secundario", "search_blob_norm", "prioridad", "updated_at", "estado"],
      versioned: false
    },
    METRICAS_DIARIAS: {
      name: 'METRICAS_DIARIAS',
      pk: 'metrica_dia_id',
      headers: ["metrica_dia_id", "sede_id", "fecha", "reservas", "recibidas", "ordenes_iniciadas", "ordenes_entregadas", "servicios_realizados", "lavado_pro_count", "full_detail_count", "clientes_nuevos", "clientes_recurrentes", "ventas_brutas", "descuentos", "ventas_netas", "costo_insumos", "gastos", "margen_estimado", "tickets_count", "ticket_promedio", "cxc_generada", "pagos_efectivo", "pagos_electronicos", "calculated_at", "source_checksum"],
      versioned: false
    },
    METRICAS_SERVICIO_DIARIAS: {
      name: 'METRICAS_SERVICIO_DIARIAS',
      pk: 'metrica_servicio_id',
      headers: ["metrica_servicio_id", "sede_id", "fecha", "servicio_id", "cantidad", "ventas_netas", "costo_estimado", "margen_estimado", "ticket_promedio", "calculated_at"],
      versioned: false
    }
  }
});
function schemaTable_(name) {
  var t = GMS.TABLES[name];
  if (!t) throw appError_('SYSTEM', 'SCHEMA_TABLE_UNKNOWN', 'Tabla no definida: ' + name);
  return t;
}

function schemaNames_() {
  return Object.keys(GMS.TABLES);
}
