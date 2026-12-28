function runReport_(p, ctx) {
  requireFields_(p, ['tipo']);
  var start = p.desde ? assertDate_(p.desde) : new Date(Date.now() - 30 * 86400000), end = p.hasta ? assertDate_(p.hasta) : now_(),
  rows = [];
  switch (p.tipo) {
    case 'VENTAS': rows = dateRangeRows_('VENTAS', 'fecha_venta', start, end).filter(function(x) {
      return x.sede_id === ctx.sedeId;
    });
    break;
    case 'ORDENES': rows = dateRangeRows_('ORDENES', 'fecha_orden', start, end).filter(function(x) {
      return x.sede_id === ctx.sedeId;
    });
    break;
    case 'GASTOS': rows = dateRangeRows_('GASTOS', 'fecha_gasto', start, end).filter(function(x) {
      return x.sede_id === ctx.sedeId;
    });
    break;
    case 'COMPRAS': rows = dateRangeRows_('COMPRAS', 'fecha_compra', start, end).filter(function(x) {
      return x.sede_id === ctx.sedeId;
    });
    break;
    case 'CAJA': rows = dateRangeRows_('CAJA', 'abierta_at', start, end).filter(function(x) {
      return x.sede_id === ctx.sedeId;
    });
    break;
    case 'MEMBRESIAS': rows = dateRangeRows_('MEMBRESIAS', 'fecha_inicio', start, end).filter(function(x) {
      return x.sede_id === ctx.sedeId;
    });
    break;
    case 'INVENTARIO': rows = dateRangeRows_('INVENTARIO_MOV', 'fecha_mov', start, end).filter(function(x) {
      return x.sede_id === ctx.sedeId;
    });
    break;
    case 'CLIENTES': rows = dateRangeRows_('CLIENTES', 'fecha_registro', start, end);
    break;
    case 'MOTOS': rows = dbReadAll_('MOTOS');
    break;
    case 'SERVICIOS': rows = dbReadAll_('SERVICIOS');
    break;
    case 'PERSONAL': rows = dbReadAll_('PERSONAL');
    break;
    case 'PRODUCTIVIDAD': var people = dbReadAll_('PERSONAL');
    rows = people.map(function(per) {
      var stages = dateRangeRows_('PROCESO', 'inicio_at', start, end).filter(function(x) {
        return x.operario_id === per.personal_id && x.estado === 'COMPLETADA';
      });
      return {
        personal_id: per.personal_id,
        nombre: per.nombre,
        cargo: per.cargo,
        etapas_completadas: stages.length,
        minutos_productivos: stages.reduce(function(a, x) {
          return a + asNumber_(x.duracion_productiva_min, 0);
        }, 0),
        tiempo_promedio_min: stages.length ? Math.round(stages.reduce(function(a, x) {
          return a + asNumber_(x.duracion_productiva_min, 0);
        }, 0) / stages.length) : 0
      };
    });
    break;
    case 'RENTABILIDAD': rows = dateRangeRows_('METRICAS_DIARIAS', 'fecha', start, end).filter(function(x) {
      return x.sede_id === ctx.sedeId;
    });
    break;
    default: throw appError_('VALIDATION', 'REPORT_TYPE_UNKNOWN', 'Tipo de reporte no reconocido.');
  }
  var total = rows.length, page = Math.max(1, asNumber_(p.page, 1)), size = Math.min(200, Math.max(1, asNumber_(p.pageSize, 50)));
  return {
    tipo: p.tipo,
    desde: toIso_(start),
    hasta: toIso_(end),
    items: rows.slice((page - 1) * size, page * size),
    total: total,
    page: page,
    pageSize: size,
    totalPages: Math.ceil(total / size)
  };
}
