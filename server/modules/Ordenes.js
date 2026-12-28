function orderTotalsFromLines_(lines) {
  var sub = 0, disc = 0, tax = 0, total = 0;
  lines.forEach(function(l) {
    sub += money_(l.precio_unitario) * asNumber_(l.cantidad, 1);
    disc += money_(l.descuento_monto);
    tax += money_(l.impuesto_monto);
    total += money_(l.total_linea);
  });
  return {
    subtotal: sub,
    descuento_total: disc,
    impuesto_total: tax,
    total: total
  };
}

function buildOrderLine_(serviceId, catId, p, ctx) {
  var s = dbFindById_('SERVICIOS', serviceId);
  if (!s || s.estado !== 'ACTIVO') throw appError_('NOT_FOUND', 'SERVICE_NOT_FOUND', 'Servicio no encontrado.');
  if (asBool_(s.permite_precio_cilindrada) && !catId) throw appError_('BUSINESS_RULE', 'CYLINDER_CATEGORY_REQUIRED', 'La motocicleta requiere categoría de cilindrada para calcular el precio.');
  var qty = asNumber_(p.cantidad, 1), unit = servicePrice_(serviceId, catId, now_()), discount = money_(p.descuento_monto || 0);
  if (discount > 0 && ['MEMBRESIA', 'FIDELIZACION'].indexOf(p.origen) < 0) {
    requirePermission_(ctx, 'SERVICES', 'DISCOUNT');
    var maxPct = asNumber_(getConfig_('FINANZAS', 'descuento_max_pct', ctx.sedeId, 20), 20);
    if (discount > unit * qty * maxPct / 100) throw appError_('BUSINESS_RULE', 'DISCOUNT_LIMIT', 'El descuento supera el máximo autorizado.');
  }
  var taxPct = asNumber_(getConfig_('FINANZAS', 'impuesto_pct', ctx.sedeId, 0), 0), taxEnabled = asBool_(getConfig_('FINANZAS', 'impuestos_habilitados', ctx.sedeId, false)),
  base = unit * qty - discount, tax = taxEnabled ? Math.round(base * taxPct / 100) : 0;
  return {
    orden_detalle_id: uuid_('ODT'),
    servicio_id: serviceId,
    tipo_item: s.tipo || 'SERVICIO',
    descripcion_snapshot: s.nombre,
    categoria_cilindrada_id: catId,
    cantidad: qty,
    precio_unitario: unit,
    descuento_tipo: p.descuento_tipo || '',
    descuento_valor: asNumber_(p.descuento_valor, 0),
    descuento_monto: discount,
    impuesto_pct: taxEnabled ? taxPct : 0,
    impuesto_monto: tax,
    total_linea: base + tax,
    duracion_estimada_min: asNumber_(s.duracion_total_min, 0),
    operario_id: p.operario_id || '',
    autorizado_cliente: p.autorizado_cliente !== false,
    autorizado_at: p.autorizado_cliente !== false ? now_() : '',
    origen: p.origen || 'ORDEN',
    estado: 'ACTIVO'
  };
}

function generateOrderInputs_(orderId, lines, ctx) {
  if (!lines || !lines.length) return [];

  var serviceIds = unique_(lines.map(function(line) {
    return line.servicio_id;
  }).filter(Boolean));
  var mappings = serviceIds.length
    ? dbRowsByFieldValues_('SERVICIO_INSUMOS', 'servicio_id', serviceIds).filter(function(x) {
        return asBool_(x.activo) && asBool_(x.descontar_automatico);
      })
    : [];

  // En el modo de inventario por conteo normalmente no existen descuentos
  // automáticos. Salimos aquí y evitamos lecturas de PRODUCTOS innecesarias.
  if (!mappings.length) return [];

  var productMap = {};
  dbFindManyByIds_('PRODUCTOS', unique_(mappings.map(function(x) {
    return x.producto_id;
  }).filter(Boolean))).forEach(function(prod) {
    productMap[prod.producto_id] = prod;
  });

  var mappingsByService = {};
  mappings.forEach(function(x) {
    if (!mappingsByService[x.servicio_id]) mappingsByService[x.servicio_id] = [];
    mappingsByService[x.servicio_id].push(x);
  });

  var rows = [];
  lines.forEach(function(line) {
    (mappingsByService[line.servicio_id] || []).forEach(function(x) {
      if (x.categoria_cilindrada_id && x.categoria_cilindrada_id !== line.categoria_cilindrada_id) return;
      var prod = productMap[x.producto_id] || null;
      var qty = asNumber_(x.cantidad_estandar, 0) * (1 + asNumber_(x.factor_merma_pct, 0) / 100);
      rows.push({
        orden_insumo_id: uuid_('OIN'),
        orden_id: orderId,
        orden_detalle_id: line.orden_detalle_id,
        producto_id: x.producto_id,
        cantidad_estandar: qty,
        cantidad_real: '',
        unidad: x.unidad,
        costo_unitario: prod ? asNumber_(prod.costo_promedio_cache, 0) : 0,
        costo_total: (prod ? asNumber_(prod.costo_promedio_cache, 0) : 0) * qty,
        origen_calculo: 'ESTANDAR',
        estado: 'PENDIENTE'
      });
    });
  });
  return dbInsertMany_('ORDEN_INSUMOS', rows, ctx);
}

function orderDateValue_(value, endOfDay) {
  if (!value) return null;
  if (value instanceof Date) {
    return endOfDay ? endOfDay_(value) : startOfDay_(value);
  }

  var text = String(value).trim();
  var match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  var d;

  if (match) {
    d = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 999 : 0
    );
  } else {
    d = new Date(value);
    if (isNaN(d.getTime())) {
      throw appError_('VALIDATION', 'DATE_INVALID', 'La fecha indicada no es válida.');
    }
    d = endOfDay ? endOfDay_(d) : startOfDay_(d);
  }

  return d;
}

function enrichOrdersForList_(rows) {
  if (!rows || !rows.length) return [];

  var orderIds = rows.map(function(row) { return row.orden_id; });
  var clientIds = unique_(rows.map(function(row) { return row.cliente_id; }).filter(Boolean));
  var motoIds = unique_(rows.map(function(row) { return row.moto_id; }).filter(Boolean));

  var clientMap = {};
  dbFindManyByIds_('CLIENTES', clientIds).forEach(function(row) { clientMap[row.cliente_id] = row; });

  var motoMap = {};
  dbFindManyByIds_('MOTOS', motoIds).forEach(function(row) { motoMap[row.moto_id] = row; });

  var saleMap = {};
  dbRowsByFieldValues_('VENTAS', 'orden_id', orderIds).forEach(function(row) {
    if (row.estado_venta === 'ACTIVA') saleMap[row.orden_id] = row;
  });

  var detailMap = {};
  dbRowsByFieldValues_('ORDEN_DETALLE', 'orden_id', orderIds).filter(function(row) {
    return row.estado === 'ACTIVO';
  }).forEach(function(row) {
    if (!detailMap[row.orden_id]) detailMap[row.orden_id] = [];
    detailMap[row.orden_id].push(row);
  });

  return rows.map(function(order) {
    var client = clientMap[order.cliente_id] || {};
    var moto = motoMap[order.moto_id] || {};
    var sale = saleMap[order.orden_id] || null;
    var details = detailMap[order.orden_id] || [];
    var balance = sale ? money_(sale.saldo_cache || 0) : money_(order.total || 0);
    var paid = sale ? money_(sale.monto_pagado_cache || 0) : 0;
    var payState = 'PENDIENTE';

    if (order.estado_orden === 'CANCELADA') payState = 'ANULADA';
    else if (sale) payState = balance <= 0 ? 'PAGADA' : (paid > 0 ? 'PARCIAL' : 'PENDIENTE');

    return Object.assign({}, order, {
      cliente_nombre: client.nombre_completo || '',
      cliente_celular: client.celular || '',
      moto_placa: moto.placa || '',
      moto_nombre: [moto.marca || '', moto.linea_modelo || ''].filter(Boolean).join(' '),
      venta_id: sale ? sale.venta_id : '',
      numero_venta: sale ? sale.numero_venta : '',
      estado_pago_ui: payState,
      monto_pagado_ui: paid,
      saldo_pago_ui: balance,
      servicios_resumen: details.map(function(line) { return line.descripcion_snapshot || line.servicio_id; }).join(' + '),
      servicio_ids: details.map(function(line) { return line.servicio_id; })
    });
  });
}

function listOrders_(p, ctx) {
  p = p || {};
  var today = now_();
  var defaultStart = new Date(today.getFullYear(), today.getMonth(), 1);
  var desde = orderDateValue_(p.desde, false) || startOfDay_(defaultStart);
  var hasta = orderDateValue_(p.hasta, true) || endOfDay_(today);
  var page = Math.max(1, asNumber_(p.page, 1));
  var pageSize = Math.min(100, Math.max(10, asNumber_(p.pageSize, 25)));
  var search = normalizeSearch_(p.search || '');
  var paymentStatus = String(p.estado_pago || '').toUpperCase();
  var orderStatus = String(p.estado_orden || (p.filters || {}).estado_orden || '').toUpperCase();
  var serviceId = String(p.servicio_id || '');

  var rows = dbDateRange_('ORDENES', 'fecha_orden', desde, hasta).filter(function(row) {
    if (row.sede_id !== ctx.sedeId) return false;
    if (orderStatus && String(row.estado_orden || '').toUpperCase() !== orderStatus) return false;
    if (!orderStatus && !asBool_(p.incluir_canceladas) && row.estado_orden === 'CANCELADA') return false;
    return true;
  });

  rows.sort(function(a, b) { return new Date(b.fecha_orden) - new Date(a.fecha_orden); });

  var needsDeepFilter = !!(search || paymentStatus || serviceId);
  var total;
  var items;

  if (!needsDeepFilter) {
    // Ruta normal: paginar primero y enriquecer solo las 25 órdenes visibles.
    total = rows.length;
    var start = (page - 1) * pageSize;
    items = enrichOrdersForList_(rows.slice(start, start + pageSize));
  } else {
    // Los filtros avanzados necesitan información de cliente/servicio/pago.
    rows = enrichOrdersForList_(rows);

    if (serviceId) {
      rows = rows.filter(function(row) { return (row.servicio_ids || []).indexOf(serviceId) >= 0; });
    }
    if (paymentStatus) {
      rows = rows.filter(function(row) { return row.estado_pago_ui === paymentStatus; });
    }
    if (search) {
      rows = rows.filter(function(row) {
        var blob = normalizeSearch_([
          row.numero_orden,
          row.cliente_nombre,
          row.cliente_celular,
          row.moto_placa,
          row.moto_nombre,
          row.servicios_resumen
        ].join(' '));
        return blob.indexOf(search) >= 0;
      });
    }

    total = rows.length;
    var filteredStart = (page - 1) * pageSize;
    items = rows.slice(filteredStart, filteredStart + pageSize);
  }

  return {
    items: items,
    total: total,
    page: page,
    pageSize: pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    desde: toIso_(desde),
    hasta: toIso_(hasta)
  };
}

function createOrder_(p, ctx) {
  requireFields_(p, ['cliente_id', 'moto_id', 'servicio_principal_id']);
  var client = dbFindById_('CLIENTES', p.cliente_id), moto = dbFindById_('MOTOS', p.moto_id);
  if (!client || !moto || moto.cliente_id !== client.cliente_id) throw appError_('BUSINESS_RULE', 'ORDER_INVALID_RELATION', 'Cliente o motocicleta inválidos.');
  return transactional_('ORDER_CREATE', 'ORDERS', ctx, 'ORDEN', '', function() {
    var oid = nextVisibleId_('GMS'), line = buildOrderLine_(p.servicio_principal_id, moto.categoria_cilindrada_id, p, ctx), adds = (p.adicionales || []).map(function(x) {
      var id = typeof x === 'string' ? x : x.servicio_id;
      return buildOrderLine_(id, moto.categoria_cilindrada_id, typeof x === 'string' ? {
      } : x, ctx);
    }), lines = [line].concat(adds), tot = orderTotalsFromLines_(lines), order = dbInsert_('ORDENES', {
      orden_id: oid,
      numero_orden: oid,
      sede_id: ctx.sedeId,
      reserva_id: p.reserva_id || '',
      cliente_id: client.cliente_id,
      moto_id: moto.moto_id,
      fuente: p.fuente || 'DIRECTA',
      fecha_orden: now_(),
      recepcion_at: p.recepcion_at || now_(),
      kilometraje_recepcion: p.kilometraje_recepcion || moto.kilometraje_actual || '',
      operario_principal_id: p.operario_principal_id || '',
      estado_orden: 'ABIERTA',
      etapa_actual: 'RECIBIDA',
      prioridad: p.prioridad || 'NORMAL',
      subtotal: tot.subtotal,
      descuento_total: tot.descuento_total,
      impuesto_total: tot.impuesto_total,
      total: tot.total,
      costo_insumos_estimado_cache: 0,
      saldo_cache: tot.total,
      tracking_enabled: false,
      observaciones_cliente: p.observaciones_cliente || '',
      observaciones_internas: p.observaciones_internas || ''
    }, ctx);
    lines.forEach(function(l) {
      l.orden_id = oid;
    });
    dbInsertMany_('ORDEN_DETALLE', lines, ctx);
    var inputs = generateOrderInputs_(oid, lines, ctx), cost = inputs.reduce(function(a, x) {
      return a + asNumber_(x.costo_total, 0);
    }, 0);
    order = dbUpdateById_('ORDENES', oid, {
      costo_insumos_estimado_cache: cost
    }, ctx, order.version);
    dispatchDomainEvent_('ORDER_CREATED', order, ctx);
    audit_('ORDERS', 'CREATE', 'ORDEN', oid, 'Orden creada', null, order, ctx);
    return getOrderCheckout_({
      orden_id: oid
    }, Object.assign({}, ctx, { isSystem: true }));
  });
}

function createOrderFromBooking_(p, ctx) {
  requireFields_(p, ['reserva_id']);
  var r = dbFindById_('AGENDA', p.reserva_id);
  if (!r) throw appError_('NOT_FOUND', 'BOOKING_NOT_FOUND', 'Reserva no encontrada.');
  if (r.orden_id) return getOrderCheckout_({
    orden_id: r.orden_id
  }, Object.assign({}, ctx, { isSystem: true }));
  var recovered = dbFindOne_('ORDENES', function(x) {
    return x.reserva_id === r.reserva_id && x.estado_orden !== 'CANCELADA';
  });
  if (recovered) {
    dbUpdateById_('AGENDA', r.reserva_id, {
      orden_id: recovered.orden_id,
      estado: 'EN_SERVICIO'
    }, ctx, r.version);
    return getOrderCheckout_({
      orden_id: recovered.orden_id
    }, Object.assign({}, ctx, { isSystem: true }));
  }
  var clientId = p.cliente_id || r.cliente_id, motoId = p.moto_id || r.moto_id;
  if (!clientId) {
    var c = createClient_({
      nombre_completo: r.nombre_contacto,
      celular: r.telefono_contacto,
      whatsapp: r.telefono_contacto,
      correo: r.email_contacto,
      fuente_captacion: r.canal_origen
    }, Object.assign({
    }, ctx, {
      isSystem: true
    }));
    clientId = c.cliente_id;
  }
  if (!motoId) {
    var cc = p.cilindraje_cc || r.cilindraje_contacto;
    if (!cc) throw appError_('VALIDATION', 'MOTO_CYLINDER_REQUIRED', 'Registra el cilindraje de la motocicleta antes de crear la orden.');
    var m = createMoto_({
      cliente_id: clientId,
      placa: r.placa_contacto,
      marca: r.marca_contacto || p.marca || 'POR DEFINIR',
      linea_modelo: r.modelo_contacto || p.linea_modelo || 'POR DEFINIR',
      cilindraje_cc: cc
    }, Object.assign({
    }, ctx, {
      isSystem: true
    }));
    motoId = m.moto_id;
  }
  var adds = dbRowsByFieldValues_('AGENDA_ADICIONALES', 'reserva_id', r.reserva_id).filter(function(x) {
    return x.estado === 'ACTIVO';
  }).map(function(x) {
    return x.servicio_id;
  });
  var out = createOrder_({
    cliente_id: clientId,
    moto_id: motoId,
    servicio_principal_id: r.servicio_principal_id,
    adicionales: adds,
    reserva_id: r.reserva_id,
    fuente: 'RESERVA',
    kilometraje_recepcion: p.kilometraje_recepcion,
    operario_principal_id: p.operario_principal_id
  }, ctx);
  dbUpdateById_('AGENDA', r.reserva_id, {
    orden_id: out.orden.orden_id,
    cliente_id: clientId,
    moto_id: motoId,
    estado: 'EN_SERVICIO'
  }, ctx, r.version);
  return out;
}

function getOrderWorkspace_(p) {
  requireFields_(p, ['orden_id']);
  var o = dbFindById_('ORDENES', p.orden_id);
  if (!o) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  return {
    orden: o,
    cliente: dbFindById_('CLIENTES', o.cliente_id),
    moto: dbFindById_('MOTOS', o.moto_id),
    detalle: dbFilter_('ORDEN_DETALLE', function(x) {
      return x.orden_id === o.orden_id && x.estado === 'ACTIVO';
    }),
    insumos: dbFilter_('ORDEN_INSUMOS', function(x) {
      return x.orden_id === o.orden_id && x.estado !== 'ANULADO';
    }),
    inspeccion: dbFindOne_('INSPECCIONES', function(x) {
      return x.orden_id === o.orden_id && x.estado !== 'ANULADA';
    }),
    proceso: dbFilter_('PROCESO', function(x) {
      return x.orden_id === o.orden_id;
    }),
    calidad: dbFilter_('CALIDAD', function(x) {
      return x.orden_id === o.orden_id;
    }),
    venta: dbFindOne_('VENTAS', function(x) {
      return x.orden_id === o.orden_id && x.estado_venta === 'ACTIVA';
    }),
    adjuntos: listAttachments_('ORDEN', o.orden_id)
  };
}


/**
 * Workspace liviano para la operación simplificada.
 * Evita cargar inspecciones, proceso, calidad, insumos y adjuntos cuando la
 * pantalla solo necesita cliente, moto, servicios y cobro.
 */
function getOrderCheckout_(p, ctx) {
  requireFields_(p, ['orden_id']);
  var order = dbFindById_('ORDENES', p.orden_id);
  if (!order) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');

  var details = dbRowsByFieldValues_('ORDEN_DETALLE', 'orden_id', order.orden_id).filter(function(row) {
    return row.estado === 'ACTIVO';
  });
  var saleRows = dbRowsByFieldValues_('VENTAS', 'orden_id', order.orden_id).filter(function(row) {
    return row.estado_venta === 'ACTIVA';
  });
  saleRows.sort(function(a, b) {
    return new Date(b.fecha_venta || 0) - new Date(a.fecha_venta || 0);
  });

  return {
    orden: order,
    cliente: dbFindById_('CLIENTES', order.cliente_id),
    moto: dbFindById_('MOTOS', order.moto_id),
    detalle: details,
    venta: saleRows.length ? saleRows[0] : null
  };
}

/**
 * Cobro consolidado: crea la venta solo cuando el usuario confirma el pago
 * (o decide dejarla pendiente). De esta forma cerrar el modal de cobro no
 * deja una venta vacía ni bloquea la edición de la orden.
 */
function checkoutOrder_(p, ctx) {
  requireFields_(p, ['orden_id']);
  requirePermission_(ctx, 'SALES', 'CREATE');

  var order = dbFindById_('ORDENES', p.orden_id);
  if (!order) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  if (order.estado_orden === 'CANCELADA') {
    throw appError_('BUSINESS_RULE', 'ORDER_CANCELLED', 'La orden está anulada.');
  }

  var sales = dbRowsByFieldValues_('VENTAS', 'orden_id', order.orden_id).filter(function(row) {
    return row.estado_venta === 'ACTIVA';
  });
  var sale = sales.length ? sales[0] : createSaleForOrder_({ orden_id: order.orden_id }, ctx);
  var payments = Array.isArray(p.pagos) ? p.pagos.filter(function(row) {
    return asNumber_(row.monto, 0) > 0;
  }) : [];

  if (payments.length) {
    requirePermission_(ctx, 'PAYMENTS', 'CHARGE');
    createPayments_({
      venta_id: sale.venta_id,
      pagos: payments
    }, ctx);
  } else if (asBool_(p.dejar_pendiente)) {
    sale = recalcSalePayment_(sale.venta_id, ctx);
    cacheBump_('dashboard');
  } else {
    throw appError_('VALIDATION', 'PAYMENT_OR_PENDING_REQUIRED', 'Registra un pago o deja la venta pendiente.');
  }

  return getOrderCheckout_({ orden_id: order.orden_id }, ctx);
}

function requireAdminPermanentDeletion_(ctx) {
  if (ctx && ctx.isSystem) return true;
  var role = ctx && ctx.rolId ? dbFindById_('ROLES', ctx.rolId) : null;
  if (!role || String(role.codigo || '').toUpperCase() !== 'ADMINISTRADOR') {
    throw appError_('PERMISSION', 'ADMIN_REQUIRED', 'Solo el Administrador puede eliminar una orden definitivamente.');
  }
  return true;
}

/**
 * Elimina físicamente una orden creada por error únicamente si nunca tuvo
 * dinero asociado. Los pagos reales jamás se borran por esta vía.
 */
function deleteOrderError_(p, ctx) {
  requireFields_(p, ['orden_id']);
  requirePermission_(ctx, 'ORDERS', 'CANCEL');
  requireAdminPermanentDeletion_(ctx);
  var order = dbFindById_('ORDENES', p.orden_id);
  if (!order) return { deleted: true };

  var sales = dbRowsByFieldValues_('VENTAS', 'orden_id', order.orden_id);
  var saleIds = sales.map(function(row) { return row.venta_id; });
  var paidRows = saleIds.length ? dbRowsByFieldValues_('PAGOS', 'venta_id', saleIds) : [];
  if (paidRows.length || sales.some(function(row) { return money_(row.monto_pagado_cache) > 0; })) {
    throw appError_('BUSINESS_RULE', 'ORDER_HAS_PAYMENTS', 'La orden tiene pagos y no puede eliminarse. Debe anularse con reversión financiera.');
  }

  return withScriptLock_(function() {
    // Eliminar primero dependencias de las ventas sin pago.
    if (saleIds.length) {
      dbDeleteWhere_('VENTA_DETALLE', function(row) { return saleIds.indexOf(row.venta_id) >= 0; });
      dbDeleteWhere_('CUENTAS_COBRAR', function(row) { return saleIds.indexOf(row.venta_id) >= 0; });
      dbDeleteWhere_('VENTAS', function(row) { return saleIds.indexOf(row.venta_id) >= 0; });
    }

    dbDeleteWhere_('ORDEN_INSUMOS', function(row) { return row.orden_id === order.orden_id; });
    dbDeleteWhere_('PROCESO', function(row) { return row.orden_id === order.orden_id; });
    dbDeleteWhere_('CALIDAD', function(row) { return row.orden_id === order.orden_id; });
    dbDeleteWhere_('INSPECCIONES', function(row) { return row.orden_id === order.orden_id; });
    dbDeleteWhere_('ORDEN_DETALLE', function(row) { return row.orden_id === order.orden_id; });

    if (order.reserva_id) {
      var booking = dbFindById_('AGENDA', order.reserva_id);
      if (booking && booking.estado !== 'COMPLETADA') {
        dbDeleteWhere_('AGENDA_ADICIONALES', function(row) { return row.reserva_id === booking.reserva_id; });
        dbDeleteById_('AGENDA', booking.reserva_id);
      }
    }

    dbDeleteById_('ORDENES', order.orden_id);
    cacheBump_('agenda');
    cacheBump_('dashboard');
    audit_('ORDERS', 'DELETE_ERROR', 'ORDEN', order.orden_id, 'Orden creada por error eliminada sin pagos.', order, null, ctx, 'WARN');
    return { deleted: true, orden_id: order.orden_id };
  }, 20000);
}

function addOrderService_(p, ctx) {
  requireFields_(p, ['orden_id', 'servicio_id']);
  var o = dbFindById_('ORDENES', p.orden_id);
  if (!o || ['ENTREGADA', 'CANCELADA'].indexOf(o.estado_orden) >= 0) throw appError_('BUSINESS_RULE', 'ORDER_NOT_EDITABLE', 'La orden no puede modificarse.');
  var m = dbFindById_('MOTOS', o.moto_id), line = buildOrderLine_(p.servicio_id, m.categoria_cilindrada_id, Object.assign({
    origen: 'ADICIONAL'
  }, p), ctx);
  line.orden_id = o.orden_id;
  dbInsert_('ORDEN_DETALLE', line, ctx);
  generateOrderInputs_(o.orden_id, [line], ctx);
  recalculateOrderTotals_(o.orden_id, ctx);
  audit_('ORDERS', 'ADD_SERVICE', 'ORDEN', o.orden_id, 'Servicio adicional agregado', null, line, ctx);
  return getOrderCheckout_({
    orden_id: o.orden_id
  }, ctx);
}

function recalculateOrderTotals_(orderId, ctx) {
  var lines = dbFilter_('ORDEN_DETALLE', function(x) {
    return x.orden_id === orderId && x.estado === 'ACTIVO';
  }), tot = orderTotalsFromLines_(lines), o = dbFindById_('ORDENES', orderId);
  return dbUpdateById_('ORDENES', orderId, {
    subtotal: tot.subtotal,
    descuento_total: tot.descuento_total,
    impuesto_total: tot.impuesto_total,
    total: tot.total,
    saldo_cache: Math.max(0, tot.total - (o.total - asNumber_(o.saldo_cache, o.total)))
  }, ctx, o.version);
}

function startOrder_(p, ctx) {
  requireFields_(p, ['orden_id']);
  var o = dbFindById_('ORDENES', p.orden_id);
  if (!o) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  if (o.estado_orden !== 'ABIERTA') return o;
  return dbUpdateById_('ORDENES', o.orden_id, {
    estado_orden: 'EN_PROCESO',
    started_at: now_()
  }, ctx, p.version);
}


function finishOrder_(p, ctx) {
  requireFields_(p, ['orden_id']);
  var o=dbFindById_('ORDENES',p.orden_id);
  if(!o) throw appError_('NOT_FOUND','ORDER_NOT_FOUND','Orden no encontrada.');
  if(!o.started_at) throw appError_('BUSINESS_RULE','ORDER_NOT_STARTED','Primero debes iniciar el servicio.');
  if(o.completed_at) return Object.assign({},o,{tiempo_real_min:Math.max(0,Math.round((new Date(o.completed_at)-new Date(o.started_at))/60000))});
  var end=now_();
  var n=dbUpdateById_('ORDENES',o.orden_id,{estado_orden:'TERMINADA',completed_at:end},ctx,p.version||o.version);
  n.tiempo_real_min=Math.max(0,Math.round((end-new Date(o.started_at))/60000));
  audit_('ORDERS','FINISH','ORDEN',o.orden_id,'Servicio terminado',o,n,ctx);
  cacheBump_('orders'); cacheBump_('dashboard'); cacheBump_('analytics');
  return n;
}

function adminPurgeOrder_(p, ctx) {
  requireFields_(p,['orden_id']);
  var role=dbFindById_('ROLES',ctx.rolId);
  if(!role || role.codigo!=='ADMINISTRADOR') throw appError_('PERMISSION','ADMIN_ONLY','Solo el Administrador puede eliminar definitivamente una operación con impacto financiero.');
  var order=dbFindById_('ORDENES',p.orden_id);
  if(!order) throw appError_('NOT_FOUND','ORDER_NOT_FOUND','Orden no encontrada.');
  return withScriptLock_(function(){
    var backup=createBackup_({tipo:'PRE_ADMIN_PURGE_ORDER'},ctx);
    var sales=dbFilter_('VENTAS',function(v){return v.orden_id===order.orden_id;});
    var saleIds=sales.map(function(v){return v.venta_id;});
    var payments=dbFilter_('PAGOS',function(x){return saleIds.indexOf(x.venta_id)>=0;});
    var paymentIds=payments.map(function(x){return x.pago_id;});
    var cxcs=dbFilter_('CUENTAS_COBRAR',function(x){return saleIds.indexOf(x.venta_id)>=0;});
    var cxcIds=cxcs.map(function(x){return x.cxc_id;});
    dbDeleteWhere_('MOVIMIENTOS_CAJA',function(x){return paymentIds.indexOf(x.origen_id)>=0 || saleIds.indexOf(x.origen_id)>=0 || cxcIds.indexOf(x.origen_id)>=0;});
    dbDeleteWhere_('PAGOS',function(x){return saleIds.indexOf(x.venta_id)>=0 || cxcIds.indexOf(x.cuenta_cobrar_id)>=0;});
    dbDeleteWhere_('CUENTAS_COBRAR',function(x){return saleIds.indexOf(x.venta_id)>=0;});
    dbDeleteWhere_('VENTA_DETALLE',function(x){return saleIds.indexOf(x.venta_id)>=0;});
    dbDeleteWhere_('COMISIONES',function(x){return x.orden_id===order.orden_id || saleIds.indexOf(x.venta_id)>=0;});
    dbDeleteWhere_('ENTREGAS',function(x){return x.orden_id===order.orden_id || saleIds.indexOf(x.venta_id)>=0;});
    dbDeleteWhere_('FIDELIZACION_MOV',function(x){return x.orden_id===order.orden_id;});
    dbDeleteWhere_('MEMBRESIAS',function(x){return saleIds.indexOf(x.venta_origen_id)>=0;});
    dbDeleteWhere_('VENTAS',function(x){return x.orden_id===order.orden_id;});
    ['ORDEN_INSUMOS','PROCESO','CALIDAD','INSPECCIONES','ORDEN_DETALLE'].forEach(function(t){dbDeleteWhere_(t,function(x){return x.orden_id===order.orden_id;});});
    dbDeleteWhere_('ADJUNTOS',function(x){return x.entidad_tipo==='ORDEN' && x.entidad_id===order.orden_id;});
    if(order.reserva_id){var b=dbFindById_('AGENDA',order.reserva_id); if(b){dbDeleteWhere_('AGENDA_ADICIONALES',function(x){return x.reserva_id===b.reserva_id;}); dbDeleteById_('AGENDA',b.reserva_id);}}
    dbDeleteById_('ORDENES',order.orden_id);

    // La purga debe dejar al cliente exactamente como si la operación nunca hubiera existido.
    // CLIENTE_METRICAS es una tabla materializada, por eso debe reconstruirse después
    // de eliminar VENTAS/DETALLES/FIDELIZACION vinculados a la orden.
    if(order.cliente_id) recalculateClientMetric_(order.cliente_id,ctx);

    // El índice de búsqueda también es materializado. Una orden purgada no debe
    // reaparecer en búsquedas globales.
    dbDeleteWhere_('BUSQUEDA_INDEX',function(x){
      return x.entidad_tipo==='ORDEN' && x.entidad_id===order.orden_id;
    });

    ['agenda','dashboard','orders','analytics','clients','search'].forEach(function(ns){cacheBump_(ns);});
    audit_('ADMIN','PURGE_ORDER','ORDEN',order.orden_id,'Operación eliminada definitivamente por Administrador. Backup: '+(backup&&backup.backup_id||''),order,null,ctx,'WARN');
    return {deleted:true,orden_id:order.orden_id,ventas_eliminadas:saleIds.length,pagos_eliminados:paymentIds.length,backupId:backup&&backup.backup_id||''};
  },30000);
}


/**
 * Reparación única para instalaciones v1.2.4 que ya purgaron órdenes antes
 * de incorporar el recálculo automático de CLIENTE_METRICAS.
 *
 * Es segura: NO modifica ventas, pagos, órdenes ni clientes. Únicamente
 * reconstruye las métricas materializadas de todos los clientes activos a
 * partir de las operaciones que realmente siguen existiendo y limpia índices
 * de búsqueda de órdenes inexistentes.
 */
function repairGMSClientMetricsAfterPurgeV124() {
  var ctx={isSystem:true,usuarioId:'SYSTEM',sedeId:GMS.DEFAULT_SEDE_ID};
  var clients=dbReadAll_('CLIENTES').filter(function(c){return c.estado==='ACTIVO';});
  var recalculated=0;
  clients.forEach(function(c){
    recalculateClientMetric_(c.cliente_id,ctx);
    recalculated++;
  });

  var existingOrders={};
  dbReadAll_('ORDENES').forEach(function(o){existingOrders[o.orden_id]=true;});
  var removedIndexes=dbDeleteWhere_('BUSQUEDA_INDEX',function(x){
    return x.entidad_tipo==='ORDEN' && !existingOrders[x.entidad_id];
  });

  ['dashboard','analytics','clients','orders','search'].forEach(function(ns){cacheBump_(ns);});
  return {
    success:true,
    clientes_recalculados:recalculated,
    indices_orden_huerfanos_eliminados:asNumber_(removedIndexes,0),
    message:'Métricas de clientes reconstruidas y búsqueda limpiada correctamente.'
  };
}

function updateOrder_(p, ctx) {
  requireFields_(p, ['orden_id']);
  var o = dbFindById_('ORDENES', p.orden_id);
  if (!o) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  if (['ENTREGADA', 'CANCELADA'].indexOf(o.estado_orden) >= 0) throw appError_('BUSINESS_RULE', 'ORDER_NOT_EDITABLE', 'La orden no puede editarse.');
  var patch = {
  };
  ['operario_principal_id', 'prioridad', 'observaciones_cliente', 'observaciones_internas', 'kilometraje_recepcion'].forEach(function(k) {
    if (p[k] !== undefined) patch[k] = p[k];
  });
  var n = dbUpdateById_('ORDENES', o.orden_id, patch, ctx, p.version);
  audit_('ORDERS', 'UPDATE', 'ORDEN', o.orden_id, 'Orden actualizada', o, n, ctx);
  return n;
}

function removeOrderService_(p, ctx) {
  requireFields_(p, ['orden_detalle_id']);
  var line = dbFindById_('ORDEN_DETALLE', p.orden_detalle_id);
  if (!line || line.estado !== 'ACTIVO') throw appError_('NOT_FOUND', 'ORDER_LINE_NOT_FOUND', 'Servicio de orden no encontrado.');
  var o = dbFindById_('ORDENES', line.orden_id);
  if (!o || o.estado_orden !== 'ABIERTA') throw appError_('BUSINESS_RULE', 'ORDER_SERVICE_STARTED', 'No puedes retirar un servicio después de iniciar la orden.');
  var active = dbFilter_('ORDEN_DETALLE', function(x) {
    return x.orden_id === o.orden_id && x.estado === 'ACTIVO';
  });
  if (active.length <= 1) throw appError_('BUSINESS_RULE', 'ORDER_REQUIRES_SERVICE', 'La orden debe conservar al menos un servicio.');
  dbUpdateById_('ORDEN_DETALLE', line.orden_detalle_id, {
    estado: 'ANULADO'
  }, ctx, p.version || line.version);
  dbFilter_('ORDEN_INSUMOS', function(x) {
    return x.orden_detalle_id === line.orden_detalle_id && x.estado === 'PENDIENTE';
  }).forEach(function(x) {
    dbUpdateById_('ORDEN_INSUMOS', x.orden_insumo_id, {
      estado: 'ANULADO'
    }, ctx);
  });
  recalculateOrderTotals_(o.orden_id, ctx);
  audit_('ORDERS', 'REMOVE_SERVICE', 'ORDEN', o.orden_id, 'Servicio retirado de la orden', line, null, ctx, 'WARN');
  return getOrderCheckout_({
    orden_id: o.orden_id
  }, ctx);
}

function cancelOrder_(p, ctx) {
  requireFields_(p, ['orden_id', 'motivo']);
  var o = dbFindById_('ORDENES', p.orden_id);
  if (!o) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  if (o.estado_orden === 'ENTREGADA') throw appError_('BUSINESS_RULE', 'ORDER_ALREADY_DELIVERED', 'Una orden entregada no puede cancelarse.');
  var sale = dbFindOne_('VENTAS', function(v) {
    return v.orden_id === o.orden_id && v.estado_venta === 'ACTIVA';
  });
  if (sale && asNumber_(sale.monto_pagado_cache, 0) > 0) throw appError_('BUSINESS_RULE', 'ORDER_HAS_PAYMENTS', 'La orden tiene pagos. Devuelve los pagos antes de cancelar.');
  if (sale) voidSale_({
    venta_id: sale.venta_id,
    motivo: 'Cancelación orden: ' + p.motivo
  }, ctx);
  var n = dbUpdateById_('ORDENES', o.orden_id, {
    estado_orden: 'CANCELADA',
    observaciones_internas: (o.observaciones_internas || '') + ' | CANCELADA: ' + p.motivo
  }, ctx, p.version || o.version);
  if (o.reserva_id) {
    var r = dbFindById_('AGENDA', o.reserva_id);
    if (r && r.estado !== 'COMPLETADA') dbUpdateById_('AGENDA', r.reserva_id, {
      estado: 'CANCELADA',
      cancelada_at: now_(),
      cancelacion_motivo: p.motivo
    }, ctx, r.version);
  }
  audit_('ORDERS', 'CANCEL', 'ORDEN', o.orden_id, 'Orden cancelada', o, n, ctx, 'WARN');
  return n;
}

/**
 * Limpieza única opcional v1.2.1.
 * Elimina reservas/órdenes CANCELADAS sin pagos. Nunca borra registros que
 * hayan tenido dinero confirmado.
 */
function cleanupGMSCancelledUnpaidErrorsV121() {
  var ctx = {
    isSystem: true,
    usuarioId: 'SYSTEM',
    sedeId: GMS.DEFAULT_SEDE_ID,
    requestId: 'CLEANUP-V121-' + Date.now()
  };
  var result = {
    backupId: '',
    ordersDeleted: 0,
    bookingsDeleted: 0,
    skippedWithMoney: 0,
    errors: []
  };

  var cancelledOrders = dbReadAll_('ORDENES').filter(function(row) {
    return row.estado_orden === 'CANCELADA';
  });
  var cancelledBookings = dbReadAll_('AGENDA').filter(function(row) {
    return row.estado === 'CANCELADA';
  });

  // La limpieza es permanente en la base activa. Antes de tocar registros se
  // genera un respaldo técnico; ese respaldo no vuelve a mostrarlos en GMS.
  if (cancelledOrders.length || cancelledBookings.length) {
    try {
      var backup = createBackup_({ tipo: 'PRE_CLEANUP_V121' }, ctx);
      result.backupId = backup ? backup.backup_id : '';
    } catch (backupError) {
      result.errors.push({ tipo: 'BACKUP', id: '', error: backupError.message || String(backupError) });
      console.log('GMS_CLEANUP_V121=' + JSON.stringify(result));
      return result;
    }
  }

  cancelledOrders.forEach(function(row) {
    try {
      var out = deleteOrderError_({ orden_id: row.orden_id }, ctx);
      if (out && out.deleted) result.ordersDeleted++;
    } catch (e) {
      if (e && e.gmsCode === 'ORDER_HAS_PAYMENTS') result.skippedWithMoney++;
      else result.errors.push({ tipo: 'ORDEN', id: row.orden_id, error: e.message || String(e) });
    }
  });

  cancelledBookings.forEach(function(row) {
    try {
      // Puede haber sido eliminada junto con su orden; en ese caso no cuenta dos veces.
      if (!dbFindById_('AGENDA', row.reserva_id)) return;
      var out = deleteBookingError_({ reserva_id: row.reserva_id }, ctx);
      if (out && out.deleted) result.bookingsDeleted++;
    } catch (e) {
      if (e && (e.gmsCode === 'BOOKING_HAS_PAYMENTS' || e.gmsCode === 'ORDER_HAS_PAYMENTS')) result.skippedWithMoney++;
      else result.errors.push({ tipo: 'RESERVA', id: row.reserva_id, error: e.message || String(e) });
    }
  });

  console.log('GMS_CLEANUP_V121=' + JSON.stringify(result));
  return result;
}
