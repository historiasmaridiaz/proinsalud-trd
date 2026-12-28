/**
 * GMS CONTROL v1.2.6-R9
 * BeneficiosCRM.gs
 * Membresías por usos, fidelización manual y alianzas comerciales.
 */

function benefitTodayBogota_() {
  return Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd');
}

function benefitDateOnly_(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, 'America/Bogota', 'yyyy-MM-dd');
  }
  var s = String(value);
  var m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : s;
}

function benefitIsMembershipActive_(m) {
  if (!m || m.estado !== 'ACTIVA') return false;
  var today = benefitTodayBogota_();
  var start = benefitDateOnly_(m.fecha_inicio);
  var end = benefitDateOnly_(m.fecha_vencimiento);
  return (!start || start <= today) && (!end || end >= today);
}

function membershipUsageRows_(membershipId) {
  return dbReadAll_('MEMBRESIA_CONSUMOS').filter(function(r) {
    return r.membresia_id === membershipId && r.estado === 'ACTIVO';
  });
}

function membershipBenefitSummary_(membership, plan, benefit) {
  var consumed = membershipUsageRows_(membership.membresia_id).filter(function(r) {
    return r.plan_beneficio_id === benefit.plan_beneficio_id;
  }).reduce(function(a, r) { return a + Number(r.cantidad || 0); }, 0);
  var included = Number(benefit.cantidad_incluida || 0);
  return {
    membresia_id: membership.membresia_id,
    cliente_id: membership.cliente_id,
    plan_id: membership.plan_id,
    plan_nombre: plan ? plan.nombre : membership.plan_id,
    plan_precio: plan ? Number(plan.precio || 0) : Number(membership.precio_contratado || 0),
    fecha_inicio: membership.fecha_inicio,
    fecha_vencimiento: membership.fecha_vencimiento,
    estado: benefitIsMembershipActive_(membership) ? (Math.max(0, included - consumed) > 0 ? 'ACTIVA' : 'AGOTADA') : membership.estado,
    plan_beneficio_id: benefit.plan_beneficio_id,
    servicio_id: benefit.servicio_id,
    cantidad_incluida: included,
    cantidad_usada: consumed,
    cantidad_disponible: Math.max(0, included - consumed),
    descripcion: benefit.descripcion || ''
  };
}

function clientBenefitContext_(p, ctx) {
  requireFields_(p, ['cliente_id']);
  var client = dbFindById_('CLIENTES', p.cliente_id);
  if (!client) throw appError_('NOT_FOUND', 'CLIENT_NOT_FOUND', 'Cliente no encontrado.');

  var plans = dbReadAll_('PLANES_MEMBRESIA');
  var planMap = {};
  plans.forEach(function(x) { planMap[x.plan_id] = x; });
  var benefits = dbReadAll_('PLAN_MEMBRESIA_BENEFICIOS').filter(function(x) { return asBool_(x.activo); });
  var memberships = dbReadAll_('MEMBRESIAS').filter(function(x) {
    return x.cliente_id === p.cliente_id && ['ACTIVA', 'PAUSADA'].indexOf(x.estado) >= 0;
  });
  var membershipRows = [];
  memberships.forEach(function(m) {
    benefits.filter(function(b) {
      return b.plan_id === m.plan_id && String(b.tipo_beneficio || '').toUpperCase() === 'SERVICIO_INCLUIDO';
    }).forEach(function(b) {
      membershipRows.push(membershipBenefitSummary_(m, planMap[m.plan_id], b));
    });
  });

  var alliances = listClientAlliances_({ cliente_id: p.cliente_id }, ctx).items;
  var loyalty = dbReadAll_('FIDELIZACION_REGLAS').filter(function(r) {
    return asBool_(r.activo) && Number(r.descuento_pct || 0) > 0;
  }).map(function(r) {
    return {
      regla_id: r.regla_id,
      nombre: r.nombre,
      descuento_pct: Number(r.descuento_pct || 0),
      servicio_id: r.servicio_id || '',
      descripcion: r.recompensa_descripcion || ''
    };
  });

  return {
    cliente_id: p.cliente_id,
    membresias: membershipRows,
    alianzas: alliances,
    descuentos_fidelizacion: loyalty
  };
}

function saveMembershipUsageBenefit_(p, ctx) {
  requireFields_(p, ['plan_id', 'servicio_id', 'cantidad_incluida']);
  var plan = dbFindById_('PLANES_MEMBRESIA', p.plan_id);
  if (!plan) throw appError_('NOT_FOUND', 'PLAN_NOT_FOUND', 'Plan no encontrado.');
  var service = dbFindById_('SERVICIOS', p.servicio_id);
  if (!service) throw appError_('NOT_FOUND', 'SERVICE_NOT_FOUND', 'Servicio no encontrado.');
  var qty = Number(p.cantidad_incluida || 0);
  if (!(qty > 0)) throw appError_('VALIDATION', 'MEMBERSHIP_QTY_INVALID', 'La cantidad incluida debe ser mayor a cero.');

  var existing = dbReadAll_('PLAN_MEMBRESIA_BENEFICIOS').filter(function(r) {
    return r.plan_id === p.plan_id && String(r.tipo_beneficio || '').toUpperCase() === 'SERVICIO_INCLUIDO' && r.servicio_id === p.servicio_id;
  })[0];

  if (existing) {
    return dbUpdateById_('PLAN_MEMBRESIA_BENEFICIOS', existing.plan_beneficio_id, {
      cantidad_incluida: qty,
      descripcion: p.descripcion || ('Incluye ' + qty + ' uso(s) de ' + (service.nombre || p.servicio_id)),
      activo: true
    }, ctx);
  }

  return dbInsert_('PLAN_MEMBRESIA_BENEFICIOS', {
    plan_beneficio_id: uuid_('PMB'),
    plan_id: p.plan_id,
    tipo_beneficio: 'SERVICIO_INCLUIDO',
    servicio_id: p.servicio_id,
    cantidad_incluida: qty,
    descuento_pct: 100,
    vigencia_por_periodo: true,
    descripcion: p.descripcion || ('Incluye ' + qty + ' uso(s) de ' + (service.nombre || p.servicio_id)),
    orden: Number(p.orden || 1),
    activo: true
  }, ctx);
}

function disableMembershipUsageBenefits_(p, ctx) {
  requireFields_(p, ['plan_id']);
  var rows = dbReadAll_('PLAN_MEMBRESIA_BENEFICIOS').filter(function(r) {
    return r.plan_id === p.plan_id && String(r.tipo_beneficio || '').toUpperCase() === 'SERVICIO_INCLUIDO' && asBool_(r.activo);
  });
  rows.forEach(function(r) {
    dbUpdateById_('PLAN_MEMBRESIA_BENEFICIOS', r.plan_beneficio_id, { activo: false }, ctx);
  });
  return { success: true, disabled: rows.length };
}

function recomputeOrderTotalsBenefits_(orderId, ctx) {
  var order = dbFindById_('ORDENES', orderId);
  if (!order) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  var lines = dbReadAll_('ORDEN_DETALLE').filter(function(r) {
    return r.orden_id === orderId && r.estado !== 'ANULADO';
  });
  var subtotal = 0, discount = 0, tax = 0, total = 0;
  lines.forEach(function(r) {
    var qty = Number(r.cantidad || 0);
    var price = Number(r.precio_unitario || 0);
    subtotal += qty * price;
    discount += Number(r.descuento_monto || 0);
    tax += Number(r.impuesto_monto || 0);
    total += Number(r.total_linea || 0);
  });
  return dbUpdateById_('ORDENES', orderId, {
    subtotal: money_(subtotal),
    descuento_total: money_(discount),
    impuesto_total: money_(tax),
    total: money_(total),
    saldo_cache: money_(total)
  }, ctx, order.version);
}

function applyMembershipToOrder_(p, ctx) {
  requireFields_(p, ['orden_id', 'membresia_id']);
  return transactional_('MEMBERSHIP_USE', 'MEMBERSHIPS', ctx, 'ORDEN', p.orden_id, function() {
    var order = dbFindById_('ORDENES', p.orden_id);
    if (!order || order.sede_id !== ctx.sedeId) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
    var existingSale = dbReadAll_('VENTAS').filter(function(v) {
      return v.orden_id === order.orden_id && v.estado_venta === 'ACTIVA';
    })[0];
    if (existingSale) throw appError_('BUSINESS_RULE', 'BENEFIT_AFTER_SALE', 'Aplica la membresía antes de generar el cobro.');

    var membership = dbFindById_('MEMBRESIAS', p.membresia_id);
    if (!membership || membership.cliente_id !== order.cliente_id || !benefitIsMembershipActive_(membership)) {
      throw appError_('BUSINESS_RULE', 'MEMBERSHIP_NOT_ACTIVE', 'La membresía no está activa para este cliente.');
    }

    var planBenefits = dbReadAll_('PLAN_MEMBRESIA_BENEFICIOS').filter(function(b) {
      return b.plan_id === membership.plan_id && asBool_(b.activo) && String(b.tipo_beneficio || '').toUpperCase() === 'SERVICIO_INCLUIDO';
    });
    var lines = dbReadAll_('ORDEN_DETALLE').filter(function(r) {
      return r.orden_id === order.orden_id && r.estado !== 'ANULADO';
    });

    var chosenLine = null, chosenBenefit = null;
    for (var i = 0; i < lines.length && !chosenLine; i++) {
      var line = lines[i];
      if (line.membresia_id) continue;
      var benefit = planBenefits.filter(function(b) { return b.servicio_id === line.servicio_id; })[0];
      if (!benefit) continue;
      var summary = membershipBenefitSummary_(membership, dbFindById_('PLANES_MEMBRESIA', membership.plan_id), benefit);
      if (summary.cantidad_disponible > 0) {
        chosenLine = line;
        chosenBenefit = benefit;
      }
    }
    if (!chosenLine || !chosenBenefit) throw appError_('BUSINESS_RULE', 'MEMBERSHIP_NO_AVAILABLE_SERVICE', 'La membresía no tiene usos disponibles para los servicios de esta orden.');

    var originalLine = Number(chosenLine.cantidad || 0) * Number(chosenLine.precio_unitario || 0);
    var discount = money_(originalLine);
    var updatedLine = dbUpdateById_('ORDEN_DETALLE', chosenLine.orden_detalle_id, {
      descuento_tipo: 'MEMBRESIA',
      descuento_valor: 100,
      descuento_monto: discount,
      impuesto_monto: 0,
      total_linea: 0,
      membresia_id: membership.membresia_id
    }, ctx, chosenLine.version);

    var consumption = dbInsert_('MEMBRESIA_CONSUMOS', {
      consumo_id: uuid_('MCO'),
      membresia_id: membership.membresia_id,
      plan_beneficio_id: chosenBenefit.plan_beneficio_id,
      orden_id: order.orden_id,
      orden_detalle_id: chosenLine.orden_detalle_id,
      servicio_id: chosenLine.servicio_id,
      cantidad: 1,
      valor_beneficio: discount,
      consumido_at: new Date(),
      usuario_id: ctx.usuarioId,
      estado: 'ACTIVO',
      reversado_por_consumo_id: ''
    }, ctx);

    var updatedOrder = recomputeOrderTotalsBenefits_(order.orden_id, ctx);
    cacheBump_('dashboard');
    cacheBump_('analytics');
    return {
      orden: updatedOrder,
      linea: updatedLine,
      consumo: consumption,
      membresia: clientBenefitContext_({ cliente_id: order.cliente_id }, ctx)
    };
  });
}

function applyManualDiscountToOrder_(p, ctx) {
  requireFields_(p, ['orden_id', 'origen']);
  var mode = String(p.descuento_tipo || (Number(p.descuento_monto || 0) > 0 ? 'MONTO' : 'PORCENTAJE')).toUpperCase();
  var pct = Number(p.descuento_pct || 0);
  var fixed = Number(p.descuento_monto || 0);
  if (mode === 'PORCENTAJE') {
    if (!(pct > 0 && pct <= 100)) throw appError_('VALIDATION', 'DISCOUNT_INVALID', 'El descuento porcentual debe estar entre 0 y 100%.');
  } else if (mode === 'MONTO') {
    if (!(fixed > 0)) throw appError_('VALIDATION', 'DISCOUNT_INVALID', 'El descuento en pesos debe ser mayor que cero.');
  } else {
    throw appError_('VALIDATION', 'DISCOUNT_TYPE_INVALID', 'Selecciona descuento en porcentaje o en pesos.');
  }

  return transactional_('BENEFIT_DISCOUNT', 'LOYALTY', ctx, 'ORDEN', p.orden_id, function() {
    var order = dbFindById_('ORDENES', p.orden_id);
    if (!order || order.sede_id !== ctx.sedeId) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
    var sale = dbReadAll_('VENTAS').filter(function(v) { return v.orden_id === order.orden_id && v.estado_venta === 'ACTIVA'; })[0];
    if (sale) throw appError_('BUSINESS_RULE', 'BENEFIT_AFTER_SALE', 'Aplica el beneficio antes de generar el cobro.');

    var lines = dbReadAll_('ORDEN_DETALLE').filter(function(r) { return r.orden_id === order.orden_id && r.estado !== 'ANULADO'; });
    if (!lines.length) throw appError_('BUSINESS_RULE', 'ORDER_EMPTY', 'La orden no tiene servicios.');
    var eligible = lines.filter(function(line) { return !line.membresia_id; });
    if (!eligible.length) throw appError_('BUSINESS_RULE', 'DISCOUNT_NO_ELIGIBLE_LINES', 'No hay servicios pendientes de cobro para aplicar el descuento.');

    var grossTotal = eligible.reduce(function(sum, line) {
      return sum + Number(line.cantidad || 0) * Number(line.precio_unitario || 0);
    }, 0);
    if (mode === 'MONTO' && fixed > grossTotal) {
      throw appError_('VALIDATION', 'DISCOUNT_EXCEEDS_TOTAL', 'El descuento en pesos no puede superar el valor de los servicios pendientes de cobro.');
    }

    var targetDiscount = mode === 'PORCENTAJE' ? money_(grossTotal * pct / 100) : money_(fixed);
    var assigned = 0;
    eligible.forEach(function(line, idx) {
      var gross = Number(line.cantidad || 0) * Number(line.precio_unitario || 0);
      var d;
      if (idx === eligible.length - 1) {
        d = money_(Math.max(0, targetDiscount - assigned));
      } else {
        d = grossTotal > 0 ? money_(targetDiscount * gross / grossTotal) : 0;
        assigned = money_(assigned + d);
      }
      d = Math.min(gross, d);
      dbUpdateById_('ORDEN_DETALLE', line.orden_detalle_id, {
        descuento_tipo: String(p.origen || 'BENEFICIO').toUpperCase() + (mode === 'MONTO' ? '_MONTO' : '_PORCENTAJE'),
        descuento_valor: mode === 'PORCENTAJE' ? pct : fixed,
        descuento_monto: d,
        total_linea: money_(Math.max(0, gross - d + Number(line.impuesto_monto || 0)))
      }, ctx, line.version);
    });

    var movement = null;
    if (String(p.origen || 'FIDELIZACION').toUpperCase() === 'FIDELIZACION') {
      movement = dbInsert_('FIDELIZACION_MOV', {
        fidelizacion_mov_id: uuid_('FIM'),
        cliente_id: order.cliente_id,
        regla_id: p.regla_id || '',
        orden_id: order.orden_id,
        tipo_mov: 'BENEFICIO_APLICADO',
        puntos_delta: 0,
        visitas_delta: 0,
        recompensa_descripcion: mode === 'PORCENTAJE'
          ? (p.nombre || 'Beneficio') + ' ' + pct + '%'
          : (p.nombre || 'Beneficio') + ' $' + fixed,
        vence_at: '',
        saldo_puntos_resultante: 0,
        saldo_visitas_resultante: 0,
        usuario_id: ctx.usuarioId,
        motivo: 'FIDELIZACION',
        estado: 'ACTIVO'
      }, ctx);
    }

    var updated = recomputeOrderTotalsBenefits_(order.orden_id, ctx);
    cacheBump_('dashboard'); cacheBump_('analytics');
    return {
      orden: updated,
      movimiento: movement,
      descuento_tipo: mode,
      descuento_valor: mode === 'PORCENTAJE' ? pct : fixed,
      descuento_monto: targetDiscount
    };
  });
}

function listAlliances_(p, ctx) {
  var rows = dbReadAll_('ALIANZAS').filter(function(r) {
    return r.sede_id === ctx.sedeId;
  });
  rows.sort(function(a, b) {
    return String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
  });
  return { items: rows };
}

function saveAlliance_(p, ctx) {
  requireFields_(p, ['nombre', 'tipo']);
  var payload = {
    sede_id: ctx.sedeId,
    nombre: String(p.nombre).trim(),
    tipo: String(p.tipo).toUpperCase(),
    contacto: p.contacto || '',
    telefono: p.telefono || '',
    descripcion: p.descripcion || '',
    fecha_inicio: p.fecha_inicio || '',
    fecha_fin: p.fecha_fin || '',
    estado: p.estado || 'ACTIVA',
    meta_servicios_mes: Number(p.meta_servicios_mes || 0),
    alerta_meses_baja: Number(p.alerta_meses_baja || 2)
  };
  if (p.alianza_id) {
    var current = dbFindById_('ALIANZAS', p.alianza_id);
    if (!current) throw appError_('NOT_FOUND', 'ALLIANCE_NOT_FOUND', 'Alianza no encontrada.');
    return dbUpdateById_('ALIANZAS', p.alianza_id, payload, ctx, p.version || current.version);
  }
  return dbInsert_('ALIANZAS', Object.assign({ alianza_id: uuid_('ALI') }, payload), ctx);
}

function saveAllianceBenefit_(p, ctx) {
  requireFields_(p, ['alianza_id', 'nombre', 'tipo_beneficio']);
  var a = dbFindById_('ALIANZAS', p.alianza_id);
  if (!a) throw appError_('NOT_FOUND', 'ALLIANCE_NOT_FOUND', 'Alianza no encontrada.');
  var payload = {
    alianza_id: p.alianza_id,
    nombre: p.nombre,
    tipo_beneficio: String(p.tipo_beneficio).toUpperCase(),
    servicio_id: p.servicio_id || '',
    descuento_pct: Number(p.descuento_pct || 0),
    precio_especial: Number(p.precio_especial || 0),
    usos_max_cliente: Number(p.usos_max_cliente || 0),
    descripcion: p.descripcion || '',
    activo: p.activo === undefined ? true : asBool_(p.activo),
    valor_bono: Number(p.valor_bono || 0),
    aplica_a: String(p.aplica_a || 'TODO').toUpperCase()
  };
  if (p.alianza_beneficio_id) return dbUpdateById_('ALIANZA_BENEFICIOS', p.alianza_beneficio_id, payload, ctx);
  return dbInsert_('ALIANZA_BENEFICIOS', Object.assign({ alianza_beneficio_id: uuid_('ALB') }, payload), ctx);
}

function assignClientAlliance_(p, ctx) {
  requireFields_(p, ['cliente_id', 'alianza_id']);
  if (!dbFindById_('CLIENTES', p.cliente_id)) throw appError_('NOT_FOUND', 'CLIENT_NOT_FOUND', 'Cliente no encontrado.');
  if (!dbFindById_('ALIANZAS', p.alianza_id)) throw appError_('NOT_FOUND', 'ALLIANCE_NOT_FOUND', 'Alianza no encontrada.');
  var existing = dbReadAll_('CLIENTE_ALIANZAS').filter(function(r) {
    return r.cliente_id === p.cliente_id && r.alianza_id === p.alianza_id && r.estado === 'ACTIVA';
  })[0];
  if (existing) return existing;
  return dbInsert_('CLIENTE_ALIANZAS', {
    cliente_alianza_id: uuid_('CLA'),
    cliente_id: p.cliente_id,
    alianza_id: p.alianza_id,
    fecha_inicio: p.fecha_inicio || benefitTodayBogota_(),
    fecha_fin: p.fecha_fin || '',
    identificacion_afiliado: p.identificacion_afiliado || '',
    estado: 'ACTIVA'
  }, ctx);
}

function listClientAlliances_(p, ctx) {
  requireFields_(p, ['cliente_id']);
  var memberships = dbReadAll_('CLIENTE_ALIANZAS').filter(function(r) {
    return r.cliente_id === p.cliente_id && r.estado === 'ACTIVA';
  });
  var allianceMap = {};
  dbReadAll_('ALIANZAS').forEach(function(a) { allianceMap[a.alianza_id] = a; });
  var benefitRows = dbReadAll_('ALIANZA_BENEFICIOS').filter(function(b) { return asBool_(b.activo); });
  var applications = dbReadAll_('BENEFICIO_APLICACIONES').filter(function(x) {
    return x.cliente_id === p.cliente_id && x.estado === 'APLICADO';
  });
  var out = memberships.map(function(link) {
    var a = allianceMap[link.alianza_id] || {};
    var benefits = benefitRows.filter(function(b) { return b.alianza_id === link.alianza_id; }).map(function(b) {
      var used = applications.filter(function(x) { return x.alianza_beneficio_id === b.alianza_beneficio_id; }).length;
      var max = Number(b.usos_max_cliente || 0);
      return Object.assign({}, b, { usos_realizados: used, disponible: max <= 0 || used < max });
    });
    return {
      cliente_alianza_id: link.cliente_alianza_id,
      alianza_id: link.alianza_id,
      nombre: a.nombre || link.alianza_id,
      tipo: a.tipo || '',
      fecha_inicio: link.fecha_inicio,
      fecha_fin: link.fecha_fin,
      beneficios: benefits
    };
  });
  return { items: out };
}

function applyAllianceBenefitToOrder_(p, ctx) {
  requireFields_(p, ['orden_id', 'alianza_beneficio_id']);
  var order = dbFindById_('ORDENES', p.orden_id);
  if (!order) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  var benefit = dbFindById_('ALIANZA_BENEFICIOS', p.alianza_beneficio_id);
  if (!benefit || !asBool_(benefit.activo)) throw appError_('BUSINESS_RULE', 'ALLIANCE_BENEFIT_INVALID', 'Beneficio de alianza no disponible.');
  var allowed = listClientAlliances_({ cliente_id: order.cliente_id }, ctx).items.some(function(a) {
    return a.alianza_id === benefit.alianza_id && a.beneficios.some(function(b) { return b.alianza_beneficio_id === benefit.alianza_beneficio_id && b.disponible; });
  });
  if (!allowed) throw appError_('BUSINESS_RULE', 'ALLIANCE_NOT_AVAILABLE', 'El cliente no tiene disponible este beneficio.');

  var result;
  var benefitValue = 0;
  var beforeTotal = Number(order.total || 0);
  if (Number(benefit.descuento_pct || 0) > 0) {
    result = applyManualDiscountToOrder_({ orden_id: order.orden_id, descuento_pct: benefit.descuento_pct, origen: 'ALIANZA', nombre: benefit.nombre }, ctx);
  } else if (Number(benefit.valor_bono || 0) > 0) {
    var eligible = dbReadAll_('ORDEN_DETALLE').filter(function(r) {
      if (r.orden_id !== order.orden_id || r.estado === 'ANULADO' || r.membresia_id) return false;
      if (benefit.servicio_id && r.servicio_id !== benefit.servicio_id) return false;
      var scope = String(benefit.aplica_a || 'TODO').toUpperCase();
      if (scope === 'ADICIONAL' && String(r.tipo_item || '').toUpperCase() !== 'ADICIONAL') return false;
      if (scope === 'SERVICIO' && String(r.tipo_item || '').toUpperCase() === 'ADICIONAL') return false;
      return true;
    });
    if (!eligible.length) throw appError_('BUSINESS_RULE', 'ALLIANCE_SERVICE_NOT_FOUND', 'La orden no contiene un ítem al que aplique este bono.');
    var bonusLine = eligible[0];
    var bonusGross = Number(bonusLine.cantidad || 0) * Number(bonusLine.precio_unitario || 0);
    var bonus = money_(Math.min(Number(benefit.valor_bono || 0), bonusGross));
    dbUpdateById_('ORDEN_DETALLE', bonusLine.orden_detalle_id, {
      descuento_tipo: 'ALIANZA_BONO', descuento_valor: bonus, descuento_monto: bonus,
      total_linea: money_(Math.max(0, bonusGross - bonus + Number(bonusLine.impuesto_monto || 0)))
    }, ctx, bonusLine.version);
    result = { orden: recomputeOrderTotalsBenefits_(order.orden_id, ctx) };
  } else if (Number(benefit.precio_especial || 0) > 0) {
    var lines = dbReadAll_('ORDEN_DETALLE').filter(function(r) {
      return r.orden_id === order.orden_id && r.estado !== 'ANULADO' && (!benefit.servicio_id || r.servicio_id === benefit.servicio_id);
    });
    if (!lines.length) throw appError_('BUSINESS_RULE', 'ALLIANCE_SERVICE_NOT_FOUND', 'La orden no contiene el servicio cubierto por este beneficio.');
    var line = lines[0];
    var gross = Number(line.cantidad || 0) * Number(line.precio_unitario || 0);
    var target = Number(benefit.precio_especial || 0);
    var d = money_(Math.max(0, gross - target));
    dbUpdateById_('ORDEN_DETALLE', line.orden_detalle_id, {
      descuento_tipo: 'ALIANZA', descuento_valor: d, descuento_monto: d, total_linea: money_(target)
    }, ctx, line.version);
    result = { orden: recomputeOrderTotalsBenefits_(order.orden_id, ctx) };
  } else {
    throw appError_('VALIDATION', 'ALLIANCE_BENEFIT_NO_VALUE', 'Configura un descuento o precio especial para este beneficio.');
  }

  benefitValue = money_(Math.max(0, beforeTotal - Number((result.orden || {}).total || beforeTotal)));

  dbInsert_('BENEFICIO_APLICACIONES', {
    beneficio_aplicacion_id: uuid_('BAP'),
    cliente_id: order.cliente_id,
    alianza_id: benefit.alianza_id,
    alianza_beneficio_id: benefit.alianza_beneficio_id,
    membresia_id: '',
    reserva_id: order.reserva_id || '',
    orden_id: order.orden_id,
    tipo: 'ALIANZA',
    valor_beneficio: benefitValue,
    aplicado_at: new Date(),
    estado: 'APLICADO',
    observaciones: benefit.nombre || ''
  }, ctx);
  return result;
}

function saveBookingBenefitSelection_(p, ctx) {
  requireFields_(p, ['reserva_id', 'cliente_id']);
  var old = dbReadAll_('BENEFICIO_APLICACIONES').filter(function(x) {
    return x.reserva_id === p.reserva_id && ['MEMBRESIA_SELECCION', 'DESCUENTO_SELECCION', 'ALIANZA_SELECCION'].indexOf(x.tipo) >= 0 && x.estado === 'PENDIENTE';
  });
  old.forEach(function(x) { dbUpdateById_('BENEFICIO_APLICACIONES', x.beneficio_aplicacion_id, { estado: 'REEMPLAZADO' }, ctx); });

  if (p.membresia_id) {
    return dbInsert_('BENEFICIO_APLICACIONES', {
      beneficio_aplicacion_id: uuid_('BAP'), cliente_id: p.cliente_id,
      alianza_id: '', alianza_beneficio_id: '', membresia_id: p.membresia_id,
      reserva_id: p.reserva_id, orden_id: '', tipo: 'MEMBRESIA_SELECCION', valor_beneficio: 0,
      aplicado_at: new Date(), estado: 'PENDIENTE', observaciones: 'Aplicar membresía al atender la reserva'
    }, ctx);
  }

  var discountMode = String(p.descuento_tipo || (Number(p.descuento_monto || 0) > 0 ? 'MONTO' : 'PORCENTAJE')).toUpperCase();
  var pct = Number(p.descuento_pct || 0);
  var fixed = Number(p.descuento_monto || 0);
  var discountValue = discountMode === 'MONTO' ? fixed : pct;
  if (discountValue > 0) {
    if (discountMode === 'PORCENTAJE' && pct > 100) throw appError_('VALIDATION', 'DISCOUNT_INVALID', 'El descuento debe estar entre 0 y 100%.');
    if (['PORCENTAJE','MONTO'].indexOf(discountMode) < 0) throw appError_('VALIDATION', 'DISCOUNT_TYPE_INVALID', 'Selecciona descuento en porcentaje o en pesos.');
    return dbInsert_('BENEFICIO_APLICACIONES', {
      beneficio_aplicacion_id: uuid_('BAP'), cliente_id: p.cliente_id,
      alianza_id: '', alianza_beneficio_id: '', membresia_id: '',
      reserva_id: p.reserva_id, orden_id: '', tipo: 'DESCUENTO_SELECCION', valor_beneficio: discountValue,
      aplicado_at: new Date(), estado: 'PENDIENTE',
      observaciones: (p.descuento_origen || 'MANUAL') + '|' + (p.descuento_nombre || 'Descuento agendado') + '|' + discountMode
    }, ctx);
  }

  if (p.alianza_beneficio_id) {
    var b = dbFindById_('ALIANZA_BENEFICIOS', p.alianza_beneficio_id);
    if (!b) throw appError_('NOT_FOUND', 'ALLIANCE_BENEFIT_INVALID', 'Beneficio de alianza no encontrado.');
    return dbInsert_('BENEFICIO_APLICACIONES', {
      beneficio_aplicacion_id: uuid_('BAP'), cliente_id: p.cliente_id,
      alianza_id: b.alianza_id, alianza_beneficio_id: b.alianza_beneficio_id, membresia_id: '',
      reserva_id: p.reserva_id, orden_id: '', tipo: 'ALIANZA_SELECCION', valor_beneficio: 0,
      aplicado_at: new Date(), estado: 'PENDIENTE', observaciones: b.nombre || 'Beneficio de alianza'
    }, ctx);
  }

  return { success: true, selected: false };
}

function quickReceiveBookingWithBenefits_(p, ctx) {
  var result = quickReceiveBooking_(p, ctx);
  var order = result && result.orden;
  if (!order) return result;

  var pending = dbReadAll_('BENEFICIO_APLICACIONES').filter(function(x) {
    return x.reserva_id === p.reserva_id && ['MEMBRESIA_SELECCION', 'DESCUENTO_SELECCION', 'ALIANZA_SELECCION'].indexOf(x.tipo) >= 0 && x.estado === 'PENDIENTE';
  })[0];
  if (!pending) return result;

  try {
    if (pending.tipo === 'MEMBRESIA_SELECCION' && pending.membresia_id) {
      applyMembershipToOrder_({ orden_id: order.orden_id, membresia_id: pending.membresia_id }, ctx);
    } else if (pending.tipo === 'DESCUENTO_SELECCION') {
      var parts = String(pending.observaciones || 'MANUAL|Descuento agendado|PORCENTAJE').split('|');
      var pendingMode = String(parts[parts.length - 1] || 'PORCENTAJE').toUpperCase();
      var pendingName = parts.slice(1, parts.length - 1).join('|') || 'Descuento agendado';
      var discountPayload = {
        orden_id: order.orden_id,
        descuento_tipo: pendingMode,
        origen: parts[0] || 'MANUAL',
        nombre: pendingName
      };
      if (pendingMode === 'MONTO') discountPayload.descuento_monto = Number(pending.valor_beneficio || 0);
      else discountPayload.descuento_pct = Number(pending.valor_beneficio || 0);
      applyManualDiscountToOrder_(discountPayload, ctx);
    } else if (pending.tipo === 'ALIANZA_SELECCION' && pending.alianza_beneficio_id) {
      applyAllianceBenefitToOrder_({ orden_id: order.orden_id, alianza_beneficio_id: pending.alianza_beneficio_id }, ctx);
    }
    dbUpdateById_('BENEFICIO_APLICACIONES', pending.beneficio_aplicacion_id, { orden_id: order.orden_id, estado: 'APLICADO' }, ctx);
    result.orden = dbFindById_('ORDENES', order.orden_id);
    result.beneficio_aplicado = true;
  } catch (e) {
    result.beneficio_aplicado = false;
    result.beneficio_error = e.message;
  }
  return result;
}

function reverseOrderBenefits_(orderId, ctx) {
  var membershipConsumptions = dbReadAll_('MEMBRESIA_CONSUMOS').filter(function(row) {
    return row.orden_id === orderId && row.estado === 'ACTIVO';
  });
  membershipConsumptions.forEach(function(row) {
    dbUpdateById_('MEMBRESIA_CONSUMOS', row.consumo_id, {
      estado: 'REVERSADO'
    }, ctx);
  });

  var benefitApplications = dbReadAll_('BENEFICIO_APLICACIONES').filter(function(row) {
    return row.orden_id === orderId && row.estado === 'APLICADO';
  });
  benefitApplications.forEach(function(row) {
    dbUpdateById_('BENEFICIO_APLICACIONES', row.beneficio_aplicacion_id, {
      estado: 'REVERSADO'
    }, ctx);
  });

  var loyaltyRows = dbReadAll_('FIDELIZACION_MOV').filter(function(row) {
    return row.orden_id === orderId && row.tipo_mov === 'BENEFICIO_APLICADO' && row.estado === 'ACTIVO';
  });
  loyaltyRows.forEach(function(row) {
    dbUpdateById_('FIDELIZACION_MOV', row.fidelizacion_mov_id, {
      estado: 'REVERSADO'
    }, ctx);
  });

  return {
    membresias_restituidas: membershipConsumptions.length,
    alianzas_restituidas: benefitApplications.length,
    fidelizacion_reversada: loyaltyRows.length
  };
}

function cancelOrderWithBenefits_(p, ctx) {
  var result = cancelOrder_(p, ctx);
  var reversal = reverseOrderBenefits_(p.orden_id, ctx);
  cacheBump_('dashboard');
  cacheBump_('analytics');
  return { orden: result && result.orden ? result.orden : result, beneficios: reversal };
}

function adminPurgeOrderWithBenefits_(p, ctx) {
  var result = adminPurgeOrder_(p, ctx);
  var reversal = reverseOrderBenefits_(p.orden_id, ctx);
  cacheBump_('dashboard');
  cacheBump_('analytics');
  return { resultado: result, beneficios: reversal };
}

function allianceMonthBounds_(monthText) {
  var key = String(monthText || Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM')).slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(key)) throw appError_('VALIDATION', 'MONTH_INVALID', 'Mes inválido. Usa AAAA-MM.');
  var y = Number(key.slice(0,4)), m = Number(key.slice(5,7));
  var start = Utilities.parseDate(key + '-01 00:00:00', 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');
  var nextY = m === 12 ? y + 1 : y, nextM = m === 12 ? 1 : m + 1;
  var nextKey = nextY + '-' + String(nextM).padStart(2, '0') + '-01 00:00:00';
  var endExclusive = Utilities.parseDate(nextKey, 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');
  return { key: key, start: start, endExclusive: endExclusive };
}

function allianceMonthlyMetrics_(p, ctx) {
  var bounds = allianceMonthBounds_(p && p.mes);
  var alliances = dbReadAll_('ALIANZAS').filter(function(a) { return a.sede_id === ctx.sedeId; });
  if (p && p.alianza_id) alliances = alliances.filter(function(a) { return a.alianza_id === p.alianza_id; });
  var links = dbReadAll_('CLIENTE_ALIANZAS');
  var orders = dbReadAll_('ORDENES').filter(function(o) {
    if (o.sede_id !== ctx.sedeId || o.estado_orden === 'CANCELADA') return false;
    var d = o.fecha_orden instanceof Date ? o.fecha_orden : new Date(o.fecha_orden);
    return d >= bounds.start && d < bounds.endExclusive;
  });
  var details = dbReadAll_('ORDEN_DETALLE').filter(function(d) { return d.estado !== 'ANULADO'; });
  var services = {}; dbReadAll_('SERVICIOS').forEach(function(x){ services[x.servicio_id] = x.nombre || x.servicio_id; });
  var benefitApps = dbReadAll_('BENEFICIO_APLICACIONES').filter(function(x){
    if (x.estado !== 'APLICADO') return false;
    var d = x.aplicado_at instanceof Date ? x.aplicado_at : new Date(x.aplicado_at);
    return d >= bounds.start && d < bounds.endExclusive;
  });

  var items = alliances.map(function(a) {
    var memberLinks = links.filter(function(l){ return l.alianza_id === a.alianza_id && l.estado === 'ACTIVA'; });
    var memberIds = {}; memberLinks.forEach(function(l){ memberIds[l.cliente_id] = true; });
    var allianceOrders = orders.filter(function(o){ return !!memberIds[o.cliente_id]; });
    var served = {}; allianceOrders.forEach(function(o){ served[o.cliente_id] = true; });
    var orderIds = {}; allianceOrders.forEach(function(o){ orderIds[o.orden_id] = true; });
    var lineRows = details.filter(function(d){ return !!orderIds[d.orden_id]; });
    var breakdown = {};
    lineRows.forEach(function(d){
      var n = services[d.servicio_id] || d.servicio_id || 'Servicio';
      breakdown[n] = (breakdown[n] || 0) + Number(d.cantidad || 1);
    });
    var sales = allianceOrders.reduce(function(sum,o){ return sum + Number(o.total || 0); },0);
    var benefitCount = benefitApps.filter(function(x){ return x.alianza_id === a.alianza_id; }).length;
    var serviceCount = lineRows.reduce(function(sum,d){ return sum + Number(d.cantidad || 1); },0);
    var meta = Number(a.meta_servicios_mes || 0);
    var status = serviceCount === 0 ? 'SIN_ACTIVIDAD' : (meta > 0 && serviceCount < meta ? 'BAJA_ACTIVIDAD' : 'ACTIVA');
    return {
      alianza_id: a.alianza_id, nombre: a.nombre, tipo: a.tipo, estado: a.estado,
      mes: bounds.key, miembros_vinculados: memberLinks.length,
      miembros_atendidos: Object.keys(served).length,
      ordenes_mes: allianceOrders.length,
      servicios_mes: serviceCount,
      ventas_mes: money_(sales), beneficios_aplicados: benefitCount,
      meta_servicios_mes: meta, cumplimiento_pct: meta > 0 ? Math.round((serviceCount / meta) * 1000) / 10 : 0,
      actividad: status,
      desglose_servicios: Object.keys(breakdown).sort().map(function(k){ return { servicio: k, cantidad: breakdown[k] }; })
    };
  });
  return { mes: bounds.key, items: items };
}

function getMembershipUsageBenefits_(p, ctx) {
  requireFields_(p, ['plan_id']);
  return { items: dbReadAll_('PLAN_MEMBRESIA_BENEFICIOS').filter(function(r) {
    return r.plan_id === p.plan_id && asBool_(r.activo) && String(r.tipo_beneficio || '').toUpperCase() === 'SERVICIO_INCLUIDO';
  }) };
}


/* =========================================================
 * R11 — ELIMINACIÓN ADMINISTRATIVA DE MEMBRESÍAS DE ERROR
 * ======================================================= */
function deleteMembershipError_(p, ctx) {
  requireFields_(p, ['membresia_id']);
  requireAdminPermanentDeletion_(ctx);

  var membership = dbFindById_('MEMBRESIAS', p.membresia_id);
  if (!membership) return { deleted: true, membresia_id: p.membresia_id };

  var consumptions = dbReadAll_('MEMBRESIA_CONSUMOS').filter(function(row) {
    return row.membresia_id === membership.membresia_id && row.estado !== 'REVERSADO';
  });

  var blocking = consumptions.filter(function(row) {
    if (!row.orden_id) return false;
    var order = dbFindById_('ORDENES', row.orden_id);
    return order && order.estado_orden !== 'CANCELADA';
  });

  if (blocking.length) {
    throw appError_(
      'BUSINESS_RULE',
      'MEMBERSHIP_HAS_ACTIVE_USES',
      'Esta membresía ya fue usada en una orden activa. Si esos registros también fueron pruebas, elimina primero las órdenes de prueba relacionadas y luego elimina la membresía.'
    );
  }

  var backup = null;
  try { backup = createBackup_({ tipo: 'PRE_DELETE_MEMBERSHIP_ERROR_R11' }, ctx); } catch (ignore) {}

  return transactional_('MEMBERSHIP_DELETE_ERROR', 'MEMBERSHIPS', ctx, 'MEMBRESIA', membership.membresia_id, function() {
    var saleId = membership.venta_origen_id || '';
    var payments = saleId ? dbReadAll_('PAGOS').filter(function(row) { return row.venta_id === saleId; }) : [];
    var paymentIds = {};
    payments.forEach(function(row) { paymentIds[row.pago_id] = true; });

    if (saleId) {
      dbDeleteWhere_('MOVIMIENTOS_CAJA', function(row) {
        return (row.origen_tipo === 'PAGO' && !!paymentIds[row.origen_id]) ||
               (row.origen_tipo === 'VENTA' && row.origen_id === saleId);
      });
      dbDeleteWhere_('CUENTAS_COBRAR', function(row) { return row.venta_id === saleId; });
      dbDeleteWhere_('PAGOS', function(row) { return row.venta_id === saleId; });
      dbDeleteWhere_('VENTA_DETALLE', function(row) { return row.venta_id === saleId; });
      dbDeleteById_('VENTAS', saleId);
    }

    dbDeleteWhere_('BENEFICIO_APLICACIONES', function(row) { return row.membresia_id === membership.membresia_id; });
    dbDeleteWhere_('MEMBRESIA_CONSUMOS', function(row) { return row.membresia_id === membership.membresia_id; });
    dbDeleteById_('MEMBRESIAS', membership.membresia_id);

    audit_('MEMBERSHIPS', 'DELETE_ERROR', 'MEMBRESIA', membership.membresia_id,
      'Membresía creada por error eliminada definitivamente con sus registros financieros vinculados',
      membership, null, ctx, 'WARN');

    cacheBump_('dashboard');
    cacheBump_('analytics');
    cacheBump_('clients');

    return {
      deleted: true,
      membresia_id: membership.membresia_id,
      venta_eliminada_id: saleId,
      pagos_eliminados: payments.length,
      backupId: backup && (backup.backup_id || backup.backupId || backup.id) || ''
    };
  });
}
