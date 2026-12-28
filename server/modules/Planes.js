function listMembershipPlans_(p) {
  return dbList_('PLANES_MEMBRESIA', {
    page: p.page || 1,
    pageSize: p.pageSize || 50,
    search: p.search,
    filters: p.filters || {
    },
    sortBy: 'orden',
    sortDir: 'asc'
  });
}

function saveMembershipPlan_(p, ctx) {
  requireFields_(p, ['codigo', 'nombre', 'precio', 'duracion_dias']);
  var ex = p.plan_id && dbFindById_('PLANES_MEMBRESIA', p.plan_id), obj = {
    codigo: p.codigo,
    nombre: p.nombre,
    descripcion: p.descripcion || '',
    precio: money_(p.precio),
    periodicidad: p.periodicidad || 'MENSUAL',
    duracion_dias: assertPositive_(p.duracion_dias, 'duracion'),
    renovacion_automatica_disponible: asBool_(p.renovacion_automatica_disponible),
    descuento_general_pct: asNumber_(p.descuento_general_pct, 0),
    visible_publico: p.visible_publico !== false,
    orden: asNumber_(p.orden, 99),
    estado: p.estado || 'ACTIVO'
  };
  var n = ex ? dbUpdateById_('PLANES_MEMBRESIA', ex.plan_id, obj, ctx, p.version) : dbInsert_('PLANES_MEMBRESIA', Object.assign({
    plan_id: uuid_('PLN')
  }, obj), ctx);
  return n;
}

function setMembershipPlanBenefits_(p, ctx) {
  requireFields_(p, ['plan_id', 'beneficios']);
  dbFilter_('PLAN_MEMBRESIA_BENEFICIOS', function(x) {
    return x.plan_id === p.plan_id && asBool_(x.activo);
  }).forEach(function(x) {
    dbUpdateById_('PLAN_MEMBRESIA_BENEFICIOS', x.plan_beneficio_id, {
      activo: false
    }, ctx);
  });
  var rows = p.beneficios.map(function(x, i) {
    return Object.assign({
      plan_beneficio_id: uuid_('PBE'),
      plan_id: p.plan_id,
      orden: i + 1,
      activo: true
    }, x);
  });
  return dbInsertMany_('PLAN_MEMBRESIA_BENEFICIOS', rows, ctx);
}

function listLoyaltyRules_(p) {
  return dbList_('FIDELIZACION_REGLAS', {
    page: p.page || 1,
    pageSize: p.pageSize || 50,
    filters: p.filters || {
    },
    sortBy: 'orden',
    sortDir: 'asc'
  });
}

function saveLoyaltyRule_(p, ctx) {
  requireFields_(p, ['nombre', 'tipo', 'evento_acumulacion']);
  var ex = p.regla_id && dbFindById_('FIDELIZACION_REGLAS', p.regla_id), obj = {
    nombre: p.nombre,
    tipo: p.tipo,
    evento_acumulacion: p.evento_acumulacion,
    umbral: asNumber_(p.umbral, 0),
    recompensa_tipo: p.recompensa_tipo || '',
    servicio_id: p.servicio_id || '',
    descuento_pct: asNumber_(p.descuento_pct, 0),
    puntos_otorga: asNumber_(p.puntos_otorga, 0),
    visitas_otorga: asNumber_(p.visitas_otorga, 0),
    vigencia_dias: asNumber_(p.vigencia_dias, 0),
    acumulable: p.acumulable !== false,
    orden: asNumber_(p.orden, 99),
    activo: p.activo !== false,
    fecha_desde: p.fecha_desde || now_(),
    fecha_hasta: p.fecha_hasta || ''
  };
  return ex ? dbUpdateById_('FIDELIZACION_REGLAS', ex.regla_id, obj, ctx, p.version) : dbInsert_('FIDELIZACION_REGLAS', Object.assign({
    regla_id: uuid_('FLR')
  }, obj), ctx);
}
