function percentChange_(current, previous) {
  current = asNumber_(current, 0);
  previous = asNumber_(previous, 0);
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/**
 * Dashboard liviano v1.2.1.
 *
 * Solo consulta la información que realmente se dibuja en la pantalla.
 * Los análisis históricos profundos viven en Analytics.gs para evitar que
 * cada entrada al Dashboard recorra tablas que el usuario ni siquiera ve.
 */
function getDashboardData_(p, ctx) {
  var now = now_();
  var today = startOfDay_(now);
  var todayEnd = endOfDay_(now);
  var key = cacheVKey_('dashboard', ctx.sedeId + ':' + dateKey_(today));
  var cached = cacheGet_('dashboard', key);
  if (cached) return cached;

  var monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  var yesterdayStart = new Date(today.getTime() - 86400000);
  var yesterdayEnd = endOfDay_(yesterdayStart);
  var lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  var lastMonthEnd = endOfDay_(new Date(today.getFullYear(), today.getMonth(), 0));
  var last30Start = startOfDay_(new Date(today.getTime() - 29 * 86400000));

  // Una sola lectura por tabla principal. En v1.2.1 VENTAS se recorría cuatro veces.
  var agendaToday = dbDateRange_('AGENDA', 'fecha_inicio', today, todayEnd).filter(function(row) {
    return row.sede_id === ctx.sedeId && ['CANCELADA', 'NO_ASISTIO'].indexOf(row.estado) < 0;
  });

  var salesWindow = dbDateRange_('VENTAS', 'fecha_venta', lastMonthStart, todayEnd).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado_venta === 'ACTIVA';
  });
  var salesToday = [];
  var salesMonth = [];
  var salesYesterday = [];
  var salesLastMonth = [];
  salesWindow.forEach(function(row) {
    var d = new Date(row.fecha_venta);
    if (d >= today && d <= todayEnd) salesToday.push(row);
    if (d >= monthStart && d <= todayEnd) salesMonth.push(row);
    if (d >= yesterdayStart && d <= yesterdayEnd) salesYesterday.push(row);
    if (d >= lastMonthStart && d <= lastMonthEnd) salesLastMonth.push(row);
  });

  var expensesMonth = dbDateRange_('GASTOS', 'fecha_gasto', monthStart, todayEnd).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado === 'ACTIVO';
  });

  var inventoryCountsMonth = dbDateRange_('INVENTARIO_CONTEOS', 'periodo_hasta', monthStart, todayEnd).filter(function(row) {
    return row.sede_id === ctx.sedeId;
  });

  var receivables = dbReadAll_('CUENTAS_COBRAR').filter(function(row) {
    return row.sede_id === ctx.sedeId &&
      ['PENDIENTE', 'PARCIAL', 'VENCIDA'].indexOf(row.estado) >= 0 &&
      asNumber_(row.saldo_cache, 0) > 0;
  });

  var products = dbReadAll_('PRODUCTOS');
  var lowStock = products.filter(function(row) {
    return row.estado === 'ACTIVO' &&
      asBool_(row.controla_stock) &&
      asNumber_(row.stock_actual_cache, 0) <= asNumber_(row.stock_min, 0);
  }).slice(0, 10);

  var dayNet = salesToday.reduce(function(sum, row) { return sum + money_(row.total); }, 0);
  var monthNet = salesMonth.reduce(function(sum, row) { return sum + money_(row.total); }, 0);
  var yesterdayNet = salesYesterday.reduce(function(sum, row) { return sum + money_(row.total); }, 0);
  var lastMonthNet = salesLastMonth.reduce(function(sum, row) { return sum + money_(row.total); }, 0);
  var monthExpenses = expensesMonth.reduce(function(sum, row) { return sum + money_(row.valor); }, 0);
  var monthConsumptionCost = inventoryCountsMonth.reduce(function(sum, row) {
    if (row.costo_consumo_periodo !== '' && row.costo_consumo_periodo != null) {
      return sum + Math.max(0, money_(row.costo_consumo_periodo));
    }
    return sum + Math.max(0, asNumber_(row.consumo_periodo, 0)) * Math.max(0, asNumber_(row.costo_unitario_promedio, 0));
  }, 0);
  var monthClientIds = unique_(salesMonth.map(function(row) { return row.cliente_id; }).filter(Boolean));

  var metrics30 = dbDateRange_('METRICAS_DIARIAS', 'fecha', last30Start, todayEnd).filter(function(row) {
    return row.sede_id === ctx.sedeId;
  }).sort(function(a, b) { return new Date(a.fecha) - new Date(b.fecha); });
  var metricByDay = {};
  metrics30.forEach(function(row) {
    metricByDay[dateKey_(row.fecha)] = { fecha: row.fecha, ventas: money_(row.ventas_netas) };
  });
  metricByDay[dateKey_(today)] = { fecha: today, ventas: dayNet };
  var salesChart = Object.keys(metricByDay).sort().map(function(dayKey) { return metricByDay[dayKey]; });

  var serviceMetrics = dbDateRange_('METRICAS_SERVICIO_DIARIAS', 'fecha', last30Start, todayEnd).filter(function(row) {
    return row.sede_id === ctx.sedeId;
  });
  var serviceIds = unique_(serviceMetrics.map(function(row) { return row.servicio_id; }).filter(Boolean));
  var serviceNameMap = {};
  dbFindManyByIds_('SERVICIOS', serviceIds).forEach(function(row) {
    serviceNameMap[row.servicio_id] = row.nombre || row.servicio_id;
  });
  var serviceAgg = {};
  serviceMetrics.forEach(function(row) {
    var serviceId = row.servicio_id;
    if (!serviceAgg[serviceId]) {
      serviceAgg[serviceId] = { servicio: serviceNameMap[serviceId] || serviceId, cantidad: 0, ventas: 0, margen: 0 };
    }
    serviceAgg[serviceId].cantidad += asNumber_(row.cantidad, 0);
    serviceAgg[serviceId].ventas += money_(row.ventas_netas);
    serviceAgg[serviceId].margen += money_(row.margen_estimado);
  });

  // Alertas no críticas para la pantalla: se cachean junto con el dashboard.
  var alerts = listNotifications_({ page: 1, pageSize: 8, estado: 'NUEVA' }, ctx).items;

  var data = {
    kpis: {
      motos_programadas_hoy: agendaToday.length,
      reservas_pendientes: agendaToday.filter(function(row) { return row.estado === 'PENDIENTE'; }).length,
      ventas_dia: dayNet,
      ventas_mes: monthNet,
      gastos_mes: monthExpenses,
      costo_productos_mes: monthConsumptionCost,
      resultado_mes_estimado: monthNet - monthExpenses - monthConsumptionCost,
      clientes_mes: monthClientIds.length,
      ticket_promedio_mes: salesMonth.length ? Math.round(monthNet / salesMonth.length) : 0,
      cuentas_por_cobrar: receivables.reduce(function(sum, row) { return sum + money_(row.saldo_cache); }, 0),
      stock_bajo_count: lowStock.length
    },
    comparativos: {
      ventas_vs_ayer_pct: percentChange_(dayNet, yesterdayNet),
      ventas_mes_vs_mes_anterior_pct: percentChange_(monthNet, lastMonthNet)
    },
    agenda_hoy: agendaToday.slice(0, 20),
    alertas: alerts,
    stock_bajo: lowStock.map(function(row) {
      return { producto_id: row.producto_id, nombre: row.nombre, stock: row.stock_actual_cache, minimo: row.stock_min, unidad: row.unidad_base };
    }),
    charts: {
      ventas_diarias: salesChart,
      servicios: Object.keys(serviceAgg).map(function(serviceId) { return serviceAgg[serviceId]; })
        .sort(function(a, b) { return b.ventas - a.ventas; }).slice(0, 10)
    }
  };

  cachePut_('dashboard', key, data, 90);
  return data;
}
