/**
 * GMS CONTROL v1.2.6-R18
 * Catálogo comercial: servicios + productos de venta conectados al inventario.
 *
 * Principios R18:
 * - El stock físico total sigue siendo uno solo y nunca se duplica.
 * - "Destinar a venta" es una reserva lógica dentro del stock total; no crea movimientos.
 * - Stock para procedimientos = stock total - stock destinado a venta.
 * - Una venta real sí descuenta del Kardex y también reduce la porción destinada a venta.
 * - El costo se conserva para contabilidad, pero la interfaz comercial no obliga a mostrar margen.
 */

function commercialProductRow_(row) {
  var total = Math.max(0, asNumber_(row.stock_actual_cache, 0));
  var allocated = Math.max(0, asNumber_(row.stock_venta_asignado, 0));
  if (allocated > total) allocated = total;
  var price = Math.max(0, money_(row.precio_venta || 0));
  return Object.assign({}, row, {
    stock_total: total,
    stock_venta_asignado: allocated,
    stock_uso_interno: Math.max(0, total - allocated),
    precio_venta: price,
    cantidad_base_por_unidad_venta: Math.max(0.000001, asNumber_(row.cantidad_base_por_unidad_venta, 1)),
    venta_publico: asBool_(row.venta_publico) && price > 0 && allocated > 0
  });
}

function listRetailCatalog_(p, ctx) {
  var search = normalizeSearch_((p && p.search) || '');
  var rows = dbReadAll_('PRODUCTOS').filter(function(row) {
    if (String(row.estado || '').toUpperCase() !== 'ACTIVO') return false;
    var commercial = asBool_(row.venta_publico) ||
      asNumber_(row.stock_venta_asignado, 0) > 0 ||
      money_(row.precio_venta || 0) > 0 ||
      ['VENTA', 'AMBOS'].indexOf(String(row.tipo || '').toUpperCase()) >= 0;
    if (!commercial) return false;
    if (!search) return true;
    return normalizeSearch_([
      row.nombre || '', row.sku || '', row.categoria || '', row.marca_referencia || ''
    ].join(' ')).indexOf(search) >= 0;
  }).map(commercialProductRow_);

  rows.sort(function(a, b) {
    return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
  });

  return {
    items: rows,
    total: rows.length,
    page: 1,
    pageSize: rows.length || 1
  };
}

function saveRetailProductConfig_(p, ctx) {
  requireFields_(p, ['producto_id']);
  var before = dbFindById_('PRODUCTOS', p.producto_id);
  if (!before) throw appError_('NOT_FOUND', 'PRODUCT_NOT_FOUND', 'Producto no encontrado.');

  var totalStock = Math.max(0, asNumber_(before.stock_actual_cache, 0));
  var allocated = p.stock_venta_asignado !== undefined
    ? Math.max(0, asNumber_(p.stock_venta_asignado, 0))
    : Math.max(0, asNumber_(before.stock_venta_asignado, 0));

  if (allocated > totalStock + 0.000001) {
    throw appError_(
      'VALIDATION',
      'RETAIL_ALLOCATION_EXCEEDS_STOCK',
      'No puedes destinar a venta más de lo que existe. Stock total: ' + totalStock + ' ' + (before.unidad_base || '') + '.'
    );
  }

  var price = p.precio_venta !== undefined
    ? Math.max(0, money_(p.precio_venta || 0))
    : Math.max(0, money_(before.precio_venta || 0));
  var basePerSaleUnit = p.cantidad_base_por_unidad_venta !== undefined
    ? Math.max(0.000001, asNumber_(p.cantidad_base_por_unidad_venta, 1))
    : Math.max(0.000001, asNumber_(before.cantidad_base_por_unidad_venta, 1));
  var enabled = p.venta_publico !== undefined ? asBool_(p.venta_publico) : asBool_(before.venta_publico);

  if (enabled && price <= 0) {
    throw appError_('VALIDATION', 'RETAIL_PRICE_REQUIRED', 'Para habilitar la venta debes indicar un precio mayor a cero.');
  }
  if (enabled && allocated <= 0) {
    throw appError_('VALIDATION', 'RETAIL_ALLOCATION_REQUIRED', 'Destina una cantidad del stock a venta o desactiva la venta temporalmente.');
  }

  var type = String(before.tipo || '').toUpperCase();
  if (enabled || allocated > 0 || price > 0) {
    if (type === 'INSUMO_SERVICIO') type = 'AMBOS';
    else if (type === 'SOLO_EXISTENCIA' || !type) type = 'VENTA';
  }

  var updated = dbUpdateById_('PRODUCTOS', before.producto_id, {
    tipo: type || before.tipo,
    precio_venta: price,
    stock_venta_asignado: allocated,
    cantidad_base_por_unidad_venta: basePerSaleUnit,
    venta_publico: enabled && price > 0 && allocated > 0
  }, ctx, p.version !== undefined ? p.version : before.version);

  audit_('INVENTORY', 'RETAIL_CONFIG', 'PRODUCTO', before.producto_id,
    'Distribución comercial del producto actualizada sin mover el stock físico.', before, updated, ctx);
  ['inventory', 'products', 'catalog', 'analytics'].forEach(function(ns) { cacheBump_(ns); });
  return commercialProductRow_(updated);
}

function commercialSaleNumber_(saleId) {
  var stamp = Utilities.formatDate(now_(), GMS.TZ || 'America/Bogota', 'yyyyMMdd-HHmmss');
  var suffix = String(saleId || '').replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase();
  return 'VP-' + stamp + (suffix ? '-' + suffix : '');
}

function reduceRetailAllocationAfterSaleR18_(productId, qty, ctx) {
  var current = dbFindById_('PRODUCTOS', productId);
  if (!current) return;
  var next = Math.max(0, asNumber_(current.stock_venta_asignado, 0) - asNumber_(qty, 0));
  dbUpdateById_('PRODUCTOS', productId, { stock_venta_asignado: next }, ctx, current.version);
}

function restoreRetailAllocationAfterVoidR18_(productId, qty, ctx) {
  var current = dbFindById_('PRODUCTOS', productId);
  if (!current) return;
  var total = Math.max(0, asNumber_(current.stock_actual_cache, 0));
  var next = Math.min(total, Math.max(0, asNumber_(current.stock_venta_asignado, 0) + asNumber_(qty, 0)));
  dbUpdateById_('PRODUCTOS', productId, { stock_venta_asignado: next }, ctx, current.version);
}

function createRetailSale_(p, ctx) {
  if (!p || !Array.isArray(p.items) || !p.items.length) {
    throw appError_('VALIDATION', 'RETAIL_ITEMS_REQUIRED', 'Agrega al menos un producto a la venta.');
  }

  if (ctx.requestId) {
    var existing = dbFindOne_('VENTAS', function(row) {
      return row.request_id === ctx.requestId && row.tipo_venta === 'PRODUCTO';
    });
    if (existing) return existing;
  }

  return withScriptLock_(function() {
    var lines = [];
    var subtotal = 0;
    var costTotal = 0;

    p.items.forEach(function(item) {
      var product = dbFindById_('PRODUCTOS', item.producto_id);
      if (!product || String(product.estado || '').toUpperCase() !== 'ACTIVO') {
        throw appError_('NOT_FOUND', 'RETAIL_PRODUCT_NOT_FOUND', 'Uno de los productos ya no está disponible.');
      }
      if (!asBool_(product.venta_publico)) {
        throw appError_('BUSINESS_RULE', 'PRODUCT_SALE_DISABLED', product.nombre + ' no está habilitado para venta.');
      }

      var qty = asNumber_(item.cantidad, 0);
      if (!(qty > 0)) throw appError_('VALIDATION', 'RETAIL_QTY_INVALID', 'La cantidad a vender debe ser mayor a cero.');

      var basePerSaleUnit = Math.max(0.000001, asNumber_(product.cantidad_base_por_unidad_venta, 1));
      var baseQty = qty * basePerSaleUnit;
      var totalStock = Math.max(0, asNumber_(product.stock_actual_cache, 0));
      var saleStock = Math.max(0, Math.min(totalStock, asNumber_(product.stock_venta_asignado, 0)));
      if (saleStock + 0.000001 < baseQty) {
        throw appError_('BUSINESS_RULE', 'RETAIL_ALLOCATED_STOCK_INSUFFICIENT',
          'Cantidad destinada a venta insuficiente para ' + product.nombre + '. Disponible para venta: ' + saleStock + ' ' + (product.unidad_base || '') + '.');
      }
      if (totalStock + 0.000001 < baseQty) {
        throw appError_('BUSINESS_RULE', 'RETAIL_STOCK_INSUFFICIENT',
          'Stock físico insuficiente de ' + product.nombre + '. Disponible: ' + totalStock + ' ' + (product.unidad_base || '') + '.');
      }

      var price = Math.max(0, money_(product.precio_venta || 0));
      if (price <= 0) throw appError_('BUSINESS_RULE', 'RETAIL_PRICE_MISSING', 'Configura el precio de venta de ' + product.nombre + '.');
      var unitCostBase = Math.max(0, money_(product.costo_promedio_cache || 0));
      var unitCostSale = money_(basePerSaleUnit * unitCostBase);
      var total = money_(qty * price);
      var lineCost = money_(qty * unitCostSale);
      subtotal += total;
      costTotal += lineCost;
      lines.push({ product: product, qty: qty, baseQty: baseQty, basePerSaleUnit: basePerSaleUnit, price: price, unitCost: unitCostSale, unitCostBase: unitCostBase, total: total, lineCost: lineCost });
    });

    subtotal = money_(subtotal);
    costTotal = money_(costTotal);
    var saleId = uuid_('VEN');
    var sale = dbInsert_('VENTAS', {
      venta_id: saleId,
      numero_venta: commercialSaleNumber_(saleId),
      sede_id: ctx.sedeId || GMS.DEFAULT_SEDE_ID,
      orden_id: '',
      cliente_id: p.cliente_id || '',
      tipo_venta: 'PRODUCTO',
      fecha_venta: now_(),
      subtotal: subtotal,
      descuento_total: 0,
      impuesto_total: 0,
      total: subtotal,
      costo_estimado: costTotal,
      monto_pagado_cache: 0,
      saldo_cache: subtotal,
      estado_pago: 'PENDIENTE',
      estado_venta: 'ACTIVA',
      anulada_at: '',
      anulada_por: '',
      anulacion_motivo: '',
      request_id: ctx.requestId || ''
    }, ctx);

    var detailRows = [];
    lines.forEach(function(line) {
      var detail = dbInsert_('VENTA_DETALLE', {
        venta_detalle_id: uuid_('VDE'),
        venta_id: sale.venta_id,
        referencia_tipo: 'PRODUCTO',
        referencia_id: line.product.producto_id,
        descripcion_snapshot: line.product.nombre + (line.product.marca_referencia ? ' · ' + line.product.marca_referencia : ''),
        cantidad: line.qty,
        precio_unitario: line.price,
        descuento_monto: 0,
        impuesto_monto: 0,
        total_linea: line.total,
        costo_unitario_estimado: line.unitCost,
        costo_total_estimado: line.lineCost,
        estado: 'ACTIVO'
      }, ctx);

      var movement = inventoryMove_({
        producto_id: line.product.producto_id,
        tipo_mov: 'VENTA_PRODUCTO',
        referencia_tipo: 'VENTA_PRODUCTO',
        referencia_id: sale.venta_id,
        cantidad_entrada: 0,
        cantidad_salida: line.baseQty,
        costo_unitario: line.unitCostBase,
        motivo: 'Venta de producto ' + sale.numero_venta
      }, ctx);
      reduceRetailAllocationAfterSaleR18_(line.product.producto_id, line.baseQty, ctx);

      detailRows.push(Object.assign({}, detail, { inventario_mov_id: movement.inventario_mov_id }));
    });

    if (sale.cliente_id && subtotal > 0) {
      dbInsert_('CUENTAS_COBRAR', {
        cxc_id: uuid_('CXC'),
        venta_id: sale.venta_id,
        cliente_id: sale.cliente_id,
        fecha_origen: now_(),
        fecha_vencimiento: new Date(Date.now() + 30 * 86400000),
        monto_original: subtotal,
        monto_pagado_cache: 0,
        saldo_cache: subtotal,
        dias_mora_cache: 0,
        estado: 'PENDIENTE',
        observaciones: 'Venta de producto'
      }, ctx);
    }

    audit_('SALES', 'CREATE_RETAIL', 'VENTA', sale.venta_id,
      'Venta de producto creada; Kardex y stock destinado a venta actualizados.', null, {
        venta: sale,
        productos: detailRows.length,
        costo_estimado: costTotal
      }, ctx);

    ['inventory', 'products', 'sales', 'dashboard', 'analytics', 'clients'].forEach(function(ns) { cacheBump_(ns); });
    try { dispatchDomainEvent_('SALE_CREATED', sale, ctx); } catch (ignore) {}
    return Object.assign({}, sale, { detalle: detailRows });
  }, 30000);
}

function voidRetailSale_(p, ctx) {
  requireFields_(p, ['venta_id', 'motivo']);
  var sale = dbFindById_('VENTAS', p.venta_id);
  if (!sale || sale.tipo_venta !== 'PRODUCTO') {
    throw appError_('NOT_FOUND', 'RETAIL_SALE_NOT_FOUND', 'Venta de producto no encontrada.');
  }
  if (sale.estado_venta === 'ANULADA') return sale;

  var netPaid = dbFilter_('PAGOS', function(row) {
    return row.venta_id === sale.venta_id && row.estado === 'CONFIRMADO';
  }).reduce(function(sum, row) {
    return sum + (row.tipo === 'DEVOLUCION' ? -1 : 1) * money_(row.monto || 0);
  }, 0);
  if (netPaid > 0) {
    throw appError_('BUSINESS_RULE', 'RETAIL_SALE_HAS_PAYMENTS',
      'Esta venta ya tiene dinero recibido. Registra primero la devolución del pago para conservar la trazabilidad financiera.');
  }

  return withScriptLock_(function() {
    var movements = dbFilter_('INVENTARIO_MOV', function(row) {
      return row.referencia_id === sale.venta_id && row.tipo_mov === 'VENTA_PRODUCTO' && row.estado === 'CONFIRMADO';
    });

    movements.forEach(function(mov) {
      var qty = asNumber_(mov.cantidad_salida, 0);
      inventoryMove_({
        producto_id: mov.producto_id,
        tipo_mov: 'REVERSA_VENTA_PRODUCTO',
        referencia_tipo: 'VENTA_PRODUCTO',
        referencia_id: sale.venta_id,
        cantidad_entrada: qty,
        cantidad_salida: 0,
        costo_unitario: asNumber_(mov.costo_unitario, 0),
        motivo: 'Anulación venta de producto ' + (sale.numero_venta || sale.venta_id),
        reversa_mov_id: mov.inventario_mov_id
      }, ctx);
      restoreRetailAllocationAfterVoidR18_(mov.producto_id, qty, ctx);
    });

    dbFilter_('VENTA_DETALLE', function(row) {
      return row.venta_id === sale.venta_id && row.estado === 'ACTIVO';
    }).forEach(function(row) {
      dbUpdateById_('VENTA_DETALLE', row.venta_detalle_id, { estado: 'ANULADO' }, ctx);
    });

    var cxc = dbFindOne_('CUENTAS_COBRAR', function(row) {
      return row.venta_id === sale.venta_id && row.estado !== 'ANULADA';
    });
    if (cxc) {
      dbUpdateById_('CUENTAS_COBRAR', cxc.cxc_id, {
        saldo_cache: 0,
        estado: 'ANULADA',
        observaciones: [cxc.observaciones || '', 'ANULACIÓN: ' + cleanText_(p.motivo)].filter(Boolean).join(' | ')
      }, ctx, cxc.version);
    }

    var current = dbFindById_('VENTAS', sale.venta_id);
    var updated = dbUpdateById_('VENTAS', sale.venta_id, {
      saldo_cache: 0,
      estado_pago: 'ANULADA',
      estado_venta: 'ANULADA',
      anulada_at: now_(),
      anulada_por: ctx.usuarioId,
      anulacion_motivo: cleanText_(p.motivo)
    }, ctx, current.version);

    audit_('SALES', 'VOID_RETAIL', 'VENTA', sale.venta_id,
      'Venta de producto anulada; stock físico y asignación de venta restaurados.', sale, updated, ctx, 'WARN');
    ['inventory', 'products', 'sales', 'dashboard', 'analytics', 'clients'].forEach(function(ns) { cacheBump_(ns); });
    return updated;
  }, 30000);
}

function serviceHasHistoryR17_(serviceId) {
  var refs = {
    reservas: dbFilter_('AGENDA', function(row) { return row.servicio_principal_id === serviceId; }).length,
    adicionales_reserva: dbFilter_('AGENDA_ADICIONALES', function(row) { return row.servicio_id === serviceId; }).length,
    ordenes: dbFilter_('ORDEN_DETALLE', function(row) { return row.servicio_id === serviceId; }).length,
    consumos_membresia: dbFilter_('MEMBRESIA_CONSUMOS', function(row) { return row.servicio_id === serviceId; }).length,
    recomendaciones: dbFilter_('RECOMENDACIONES_MOTO', function(row) { return row.servicio_id === serviceId; }).length,
    beneficios_plan: dbFilter_('PLAN_MEMBRESIA_BENEFICIOS', function(row) { return row.servicio_id === serviceId; }).length,
    beneficios_alianza: dbFilter_('ALIANZA_BENEFICIOS', function(row) { return row.servicio_id === serviceId; }).length,
    componentes: dbFilter_('SERVICIO_COMPONENTES', function(row) {
      return row.paquete_servicio_id === serviceId || row.componente_servicio_id === serviceId;
    }).length
  };
  refs.hasHistory = Object.keys(refs).some(function(key) { return key !== 'hasHistory' && refs[key] > 0; });
  return refs;
}

function deleteServiceError_(p, ctx) {
  requireFields_(p, ['servicio_id']);
  requireAdminPermanentDeletion_(ctx);

  var service = dbFindById_('SERVICIOS', p.servicio_id);
  if (!service) return { deleted: true, servicio_id: p.servicio_id, alreadyMissing: true };
  var serviceId = service.servicio_id;
  var refs = serviceHasHistoryR17_(serviceId);

  if (refs.hasHistory) {
    return withScriptLock_(function() {
      var current = dbFindById_('SERVICIOS', serviceId);
      if (!current) return { archived: true, servicio_id: serviceId, alreadyMissing: true };
      var archived = dbUpdateById_('SERVICIOS', serviceId, {
        estado: 'INACTIVO',
        visible_publico: false
      }, ctx, current.version);

      dbFilter_('SERVICIO_PRECIOS', function(row) { return row.servicio_id === serviceId && asBool_(row.activo); })
        .forEach(function(row) { dbUpdateById_('SERVICIO_PRECIOS', row.servicio_precio_id, { activo: false }, ctx, row.version); });
      dbFilter_('SERVICIO_INSUMOS', function(row) { return row.servicio_id === serviceId && asBool_(row.activo); })
        .forEach(function(row) { dbUpdateById_('SERVICIO_INSUMOS', row.servicio_insumo_id, { activo: false }, ctx, row.version); });
      dbFilter_('SERVICIO_ETAPAS', function(row) { return row.servicio_id === serviceId && asBool_(row.activo); })
        .forEach(function(row) { dbUpdateById_('SERVICIO_ETAPAS', row.servicio_etapa_id, { activo: false }, ctx); });
      dbFilter_('SERVICIO_COMPONENTES', function(row) {
        return (row.paquete_servicio_id === serviceId || row.componente_servicio_id === serviceId) && asBool_(row.activo);
      }).forEach(function(row) { dbUpdateById_('SERVICIO_COMPONENTES', row.servicio_componente_id, { activo: false }, ctx); });

      audit_('ADMIN', 'ARCHIVE_SERVICE_HISTORY', 'SERVICIO', serviceId,
        'Servicio retirado conservando su historial.', service, archived, ctx, 'WARN');
      ['services', 'catalog', 'dashboard', 'analytics', 'inventory'].forEach(function(ns) { cacheBump_(ns); });
      return { deleted: false, archived: true, servicio_id: serviceId, nombre: service.nombre, referencias: refs };
    }, 30000);
  }

  return withScriptLock_(function() {
    var backup = createBackup_({ tipo: 'PRE_ADMIN_PURGE_SERVICE_NO_HISTORY' }, ctx);
    dbDeleteWhere_('SERVICIO_PRECIOS', function(row) { return row.servicio_id === serviceId; });
    dbDeleteWhere_('SERVICIO_ETAPAS', function(row) { return row.servicio_id === serviceId; });
    dbDeleteWhere_('SERVICIO_INSUMOS', function(row) { return row.servicio_id === serviceId; });
    dbDeleteWhere_('SERVICIO_COMPONENTES', function(row) {
      return row.paquete_servicio_id === serviceId || row.componente_servicio_id === serviceId;
    });
    dbDeleteWhere_('ADJUNTOS', function(row) { return row.entidad_tipo === 'SERVICIO' && row.entidad_id === serviceId; });
    dbDeleteWhere_('NOTIFICACIONES', function(row) { return row.entidad_tipo === 'SERVICIO' && row.entidad_id === serviceId; });
    dbDeleteWhere_('BUSQUEDA_INDEX', function(row) { return row.entidad_tipo === 'SERVICIO' && row.entidad_id === serviceId; });
    dbDeleteById_('SERVICIOS', serviceId);

    audit_('ADMIN', 'PURGE_SERVICE_NO_HISTORY', 'SERVICIO', serviceId,
      'Servicio sin historial eliminado definitivamente. Backup: ' + ((backup && backup.backup_id) || ''),
      service, null, ctx, 'WARN');
    ['services', 'catalog', 'dashboard', 'analytics', 'inventory'].forEach(function(ns) { cacheBump_(ns); });
    return {
      deleted: true,
      archived: false,
      servicio_id: serviceId,
      nombre: service.nombre,
      backupId: (backup && backup.backup_id) || ''
    };
  }, 30000);
}
