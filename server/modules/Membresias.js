function listMemberships_(p, ctx) {
  return dbList_('MEMBRESIAS', {
    page: p.page,
    pageSize: p.pageSize,
    filters: Object.assign({
      sede_id: ctx.sedeId
    }, p.filters || {
    }),
    sortBy: 'fecha_inicio',
    sortDir: 'desc'
  });
}

function createMembership_(p, ctx) {
  requireFields_(p, ['cliente_id', 'plan_id']);
  var client = dbFindById_('CLIENTES', p.cliente_id), plan = dbFindById_('PLANES_MEMBRESIA', p.plan_id);
  if (!client || !plan || plan.estado !== 'ACTIVO') throw appError_('NOT_FOUND', 'MEMBERSHIP_PLAN_NOT_FOUND', 'Cliente o plan no disponible.');
  return transactional_('MEMBERSHIP_CREATE', 'MEMBERSHIPS', ctx, 'CLIENTE', client.cliente_id, function() {
    var start = p.fecha_inicio ? assertDate_(p.fecha_inicio) : now_(), end = p.fecha_vencimiento ? assertDate_(p.fecha_vencimiento) : new Date(start.getTime() + asNumber_(plan.duracion_dias, 30) * 86400000), price = money_(plan.precio), sale = dbInsert_('VENTAS', {
      venta_id: nextVisibleId_('VEN'),
      numero_venta: '',
      sede_id: ctx.sedeId,
      orden_id: '',
      cliente_id: client.cliente_id,
      tipo_venta: 'MEMBRESIA',
      fecha_venta: now_(),
      subtotal: price,
      descuento_total: 0,
      impuesto_total: 0,
      total: price,
      costo_estimado: 0,
      monto_pagado_cache: 0,
      saldo_cache: price,
      estado_pago: 'PENDIENTE',
      estado_venta: 'ACTIVA',
      request_id: ctx.requestId || ''
    }, ctx);
    sale = dbUpdateById_('VENTAS', sale.venta_id, {
      numero_venta: sale.venta_id
    }, ctx, sale.version);
    dbInsert_('VENTA_DETALLE', {
      venta_detalle_id: uuid_('VDT'),
      venta_id: sale.venta_id,
      referencia_tipo: 'PLAN_MEMBRESIA',
      referencia_id: plan.plan_id,
      descripcion_snapshot: 'Membresía ' + plan.nombre,
      cantidad: 1,
      precio_unitario: price,
      descuento_monto: 0,
      impuesto_monto: 0,
      total_linea: price,
      costo_unitario_estimado: 0,
      costo_total_estimado: 0,
      estado: 'ACTIVO'
    }, ctx);
    var benefits = dbFilter_('PLAN_MEMBRESIA_BENEFICIOS', function(b) {
      return b.plan_id === plan.plan_id && asBool_(b.activo);
    }), available = {
    };
    benefits.forEach(function(b) {
      available[b.plan_beneficio_id] = asNumber_(b.cantidad_incluida, 0);
    });
    var mem = dbInsert_('MEMBRESIAS', {
      membresia_id: nextVisibleId_('MEM'),
      cliente_id: client.cliente_id,
      plan_id: plan.plan_id,
      sede_id: ctx.sedeId,
      fecha_inicio: start,
      fecha_vencimiento: end,
      periodicidad: plan.periodicidad,
      precio_contratado: price,
      renovacion_automatica: asBool_(p.renovacion_automatica),
      proxima_renovacion_at: end,
      servicios_disponibles_cache: JSON.stringify(available),
      estado: 'ACTIVA',
      venta_origen_id: sale.venta_id
    }, ctx);
    audit_('MEMBERSHIPS', 'CREATE', 'MEMBRESIA', mem.membresia_id, 'Membresía creada', null, mem, ctx);
    return {
      membresia: mem,
      venta: sale
    };
  });
}

function membershipAvailable_(membershipId, benefitId) {
  var b = dbFindById_('PLAN_MEMBRESIA_BENEFICIOS', benefitId), used = dbFilter_('MEMBRESIA_CONSUMOS', function(x) {
    return x.membresia_id === membershipId && x.plan_beneficio_id === benefitId && x.estado === 'CONFIRMADO';
  }).reduce(function(a, x) {
    return a + asNumber_(x.cantidad, 0);
  }, 0);
  return b ? Math.max(0, asNumber_(b.cantidad_incluida, 0) - used) : 0;
}

function consumeMembership_(p, ctx) {
  requireFields_(p, ['membresia_id', 'plan_beneficio_id', 'orden_id']);
  var m = dbFindById_('MEMBRESIAS', p.membresia_id);
  if (!m || m.estado !== 'ACTIVA' || new Date(m.fecha_vencimiento) < now_()) throw appError_('BUSINESS_RULE', 'MEMBERSHIP_EXPIRED', 'La membresía no está activa.');
  return transactional_('MEMBERSHIP_CONSUME', 'MEMBERSHIPS', ctx, 'MEMBRESIA', m.membresia_id, function() {
    var qty = asNumber_(p.cantidad, 1), avail = membershipAvailable_(m.membresia_id, p.plan_beneficio_id);
    if (avail < qty) throw appError_('BUSINESS_RULE', 'MEMBERSHIP_NO_BALANCE', 'No hay beneficios disponibles suficientes.');
    var b = dbFindById_('PLAN_MEMBRESIA_BENEFICIOS', p.plan_beneficio_id), row = dbInsert_('MEMBRESIA_CONSUMOS', {
      consumo_id: uuid_('MCO'),
      membresia_id: m.membresia_id,
      plan_beneficio_id: b.plan_beneficio_id,
      orden_id: p.orden_id,
      orden_detalle_id: p.orden_detalle_id || '',
      servicio_id: b.servicio_id || '',
      cantidad: qty,
      valor_beneficio: p.valor_beneficio || 0,
      consumido_at: now_(),
      usuario_id: ctx.usuarioId,
      estado: 'CONFIRMADO'
    }, ctx);
    audit_('MEMBERSHIPS', 'CONSUME', 'MEMBRESIA', m.membresia_id, 'Beneficio consumido', null, row, ctx);
    return row;
  });
}

function renewMembership_(p, ctx) {
  requireFields_(p, ['membresia_id']);
  var m = dbFindById_('MEMBRESIAS', p.membresia_id), plan = m && dbFindById_('PLANES_MEMBRESIA', m.plan_id);
  if (!m || !plan) throw appError_('NOT_FOUND', 'MEMBERSHIP_NOT_FOUND', 'Membresía no encontrada.');
  return transactional_('MEMBERSHIP_RENEW', 'MEMBERSHIPS', ctx, 'MEMBRESIA', m.membresia_id, function() {
    m = dbFindById_('MEMBRESIAS', m.membresia_id);
    var base = new Date(m.fecha_vencimiento) > now_() ? new Date(m.fecha_vencimiento) : now_(), end = new Date(base.getTime() + asNumber_(plan.duracion_dias, 30) * 86400000), price = money_(plan.precio), sale = dbInsert_('VENTAS', {
      venta_id: nextVisibleId_('VEN'),
      numero_venta: '',
      sede_id: ctx.sedeId,
      orden_id: '',
      cliente_id: m.cliente_id,
      tipo_venta: 'RENOVACION_MEMBRESIA',
      fecha_venta: now_(),
      subtotal: price,
      descuento_total: 0,
      impuesto_total: 0,
      total: price,
      costo_estimado: 0,
      monto_pagado_cache: 0,
      saldo_cache: price,
      estado_pago: 'PENDIENTE',
      estado_venta: 'ACTIVA',
      request_id: ctx.requestId || ''
    }, ctx);
    sale = dbUpdateById_('VENTAS', sale.venta_id, {
      numero_venta: sale.venta_id
    }, ctx, sale.version);
    dbInsert_('VENTA_DETALLE', {
      venta_detalle_id: uuid_('VDT'),
      venta_id: sale.venta_id,
      referencia_tipo: 'MEMBRESIA',
      referencia_id: m.membresia_id,
      descripcion_snapshot: 'Renovación ' + plan.nombre,
      cantidad: 1,
      precio_unitario: price,
      descuento_monto: 0,
      impuesto_monto: 0,
      total_linea: price,
      costo_unitario_estimado: 0,
      costo_total_estimado: 0,
      estado: 'ACTIVO'
    }, ctx);
    var n = dbUpdateById_('MEMBRESIAS', m.membresia_id, {
      fecha_vencimiento: end,
      proxima_renovacion_at: end,
      estado: 'ACTIVA'
    }, ctx, p.version || m.version);
    audit_('MEMBERSHIPS', 'RENEW', 'MEMBRESIA', m.membresia_id, 'Membresía renovada', m, n, ctx);
    return {
      membresia: n,
      venta: sale
    };
  });
}

function cancelMembership_(p, ctx) {
  requireFields_(p, ['membresia_id', 'motivo']);
  var m = dbFindById_('MEMBRESIAS', p.membresia_id);
  if (!m) throw appError_('NOT_FOUND', 'MEMBERSHIP_NOT_FOUND', 'Membresía no encontrada.');
  return dbUpdateById_('MEMBRESIAS', m.membresia_id, {
    estado: 'CANCELADA',
    cancelada_at: now_(),
    cancelacion_motivo: p.motivo
  }, ctx, p.version || m.version);
}

function refreshMembershipStates_(ctx) {
  var days = asNumber_(getConfig_('MEMBRESIAS', 'dias_alerta_vencimiento', null, 7), 7), soon = new Date(Date.now() + days * 86400000);
  dbReadAll_('MEMBRESIAS').filter(function(m) {
    return ['ACTIVA', 'PROXIMA_VENCER'].indexOf(m.estado) >= 0;
  }).forEach(function(m) {
    var exp = new Date(m.fecha_vencimiento), state = exp < now_() ? 'VENCIDA' : exp <= soon ? 'PROXIMA_VENCER' : 'ACTIVA';
    if (state !== m.estado) dbUpdateById_('MEMBRESIAS', m.membresia_id, {
      estado: state
    }, ctx, m.version);
  });
}
