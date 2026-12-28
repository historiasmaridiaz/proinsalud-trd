function recalculateServiceDailyMetrics_(date, ctx) {
  var key = dateKey_(date), sid = ctx.sedeId || GMS.DEFAULT_SEDE_ID, a = startOfDay_(date), b = endOfDay_(date), sales = dateRangeRows_('VENTAS', 'fecha_venta', a, b).filter(function(v) {
    return v.sede_id === sid && v.estado_venta === 'ACTIVA';
  }), map = {
  }, saleIds = {
  };
  sales.forEach(function(v) {
    saleIds[v.venta_id] = true;
  });
  dbReadAll_('VENTA_DETALLE').filter(function(d) {
    return saleIds[d.venta_id] && d.estado === 'ACTIVO' && d.referencia_tipo === 'ORDEN_DETALLE';
  }).forEach(function(d) {
    var od = dbFindById_('ORDEN_DETALLE', d.referencia_id);
    if (!od) return;
    var k = od.servicio_id;
    if (!map[k]) map[k] = {
      cantidad: 0,
      ventas: 0,
      costo: 0
    };
    map[k].cantidad += asNumber_(d.cantidad, 1);
    map[k].ventas += money_(d.total_linea);
    map[k].costo += money_(d.costo_total_estimado);
  });
  Object.keys(map).forEach(function(serviceId) {
    var x = map[serviceId], obj = {
      metrica_servicio_id: 'MS-' + sid + '-' + key + '-' + serviceId,
      sede_id: sid,
      fecha: a,
      servicio_id: serviceId,
      cantidad: x.cantidad,
      ventas_netas: x.ventas,
      costo_estimado: x.costo,
      margen_estimado: x.ventas - x.costo,
      ticket_promedio: x.cantidad ? Math.round(x.ventas / x.cantidad) : 0,
      calculated_at: now_()
    };
    dbUpsertByFields_('METRICAS_SERVICIO_DIARIAS', ['sede_id', 'fecha', 'servicio_id'], obj, ctx);
  });
  return map;
}

function dateRangeRows_(table, dateField, start, end) {
  return dbDateRange_(table, dateField, startOfDay_(start), endOfDay_(end));
}

function recalculateDailyMetrics_(date, ctx) {
  var key = dateKey_(date), sid = ctx.sedeId || GMS.DEFAULT_SEDE_ID, a = startOfDay_(date), b = endOfDay_(date), book = dateRangeRows_('AGENDA', 'fecha_inicio', a, b).filter(function(x) {
    return x.sede_id === sid;
  }), orders = dateRangeRows_('ORDENES', 'fecha_orden', a, b).filter(function(x) {
    return x.sede_id === sid;
  }), sales = dateRangeRows_('VENTAS', 'fecha_venta', a, b).filter(function(x) {
    return x.sede_id === sid && x.estado_venta === 'ACTIVA';
  }), expenses = dateRangeRows_('GASTOS', 'fecha_gasto', a, b).filter(function(x) {
    return x.sede_id === sid && x.estado === 'ACTIVO';
  }), pays = dateRangeRows_('PAGOS', 'fecha_pago', a, b).filter(function(x) {
    return x.sede_id === sid && x.estado === 'CONFIRMADO' && x.tipo === 'PAGO';
  }), details = [], saleSet = {
  };
  sales.forEach(function(v) {
    saleSet[v.venta_id] = true;
  });
  dbReadAll_('VENTA_DETALLE').forEach(function(x) {
    if (saleSet[x.venta_id] && x.estado === 'ACTIVO') details.push(x);
  });
  var net = sales.reduce(function(z, v) {
    return z + money_(v.total);
  }, 0), disc = sales.reduce(function(z, v) {
    return z + money_(v.descuento_total);
  }, 0), cost = sales.reduce(function(z, v) {
    return z + money_(v.costo_estimado);
  }, 0), g = expenses.reduce(function(z, x) {
    return z + money_(x.valor);
  }, 0), saleClientIds = unique_(sales.map(function(x) {
    return x.cliente_id;
  }).filter(Boolean)), newC = saleClientIds.filter(function(cid) {
    var prior = dbFindOne_('VENTAS', function(v) {
      return v.cliente_id === cid &&
        v.estado_venta === 'ACTIVA' &&
        v.fecha_venta &&
        new Date(v.fecha_venta) < a;
    });
    return !prior;
  }).length, attendedOrderIds = unique_(sales.map(function(x) {
    return x.orden_id;
  }).filter(Boolean)), row = {
    metrica_dia_id: 'MD-' + sid + '-' + key,
    sede_id: sid,
    fecha: a,
    reservas: book.length,
    recibidas: orders.filter(function(x) {
      return x.recepcion_at;
    }).length,
    ordenes_iniciadas: orders.length,
    ordenes_entregadas: attendedOrderIds.length,
    servicios_realizados: details.length,
    lavado_pro_count: details.filter(function(x) {
      var od = dbFindById_('ORDEN_DETALLE', x.referencia_id), s = od && dbFindById_('SERVICIOS', od.servicio_id);
      return s && s.codigo === 'LAV_PRO';
    }).length,
    full_detail_count: details.filter(function(x) {
      var od = dbFindById_('ORDEN_DETALLE', x.referencia_id), s = od && dbFindById_('SERVICIOS', od.servicio_id);
      return s && s.codigo === 'FULL_DETAIL';
    }).length,
    clientes_nuevos: newC,
    clientes_recurrentes: Math.max(0, saleClientIds.length - newC),
    ventas_brutas: net + disc,
    descuentos: disc,
    ventas_netas: net,
    costo_insumos: cost,
    gastos: g,
    margen_estimado: net - cost - g,
    tickets_count: sales.length,
    ticket_promedio: sales.length ? Math.round(net / sales.length) : 0,
    cxc_generada: 0,
    pagos_efectivo: pays.filter(function(x) {
      return x.metodo_pago_codigo === 'EFECTIVO';
    }).reduce(function(a, x) {
      return a + money_(x.monto);
    }, 0),
    pagos_electronicos: pays.filter(function(x) {
      return x.metodo_pago_codigo !== 'EFECTIVO';
    }).reduce(function(a, x) {
      return a + money_(x.monto);
    }, 0),
    calculated_at: now_(),
    source_checksum: sha256Hex_([book.length, orders.length, sales.length, expenses.length].join('|'))
  };
  var saved = dbUpsertByFields_('METRICAS_DIARIAS', ['sede_id', 'fecha'], row, ctx);
  recalculateServiceDailyMetrics_(date, ctx);
  return saved;
}

function recalculateClientMetric_(cid, ctx) {
  var sales = dbRowsByFieldValues_('VENTAS', 'cliente_id', cid).filter(function(x) {
    return x.estado_venta === 'ACTIVA';
  }).sort(function(a, b) {
    return new Date(a.fecha_venta) - new Date(b.fecha_venta);
  });

  var total = sales.reduce(function(a, x) {
    return a + money_(x.total);
  }, 0);
  var visits = sales.length;
  var last = sales.length ? sales[sales.length - 1].fecha_venta : null;
  var rec = last ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000) : 9999;
  var seg = visits <= 1 ? 'NUEVO' : rec > 90 ? 'INACTIVO' : visits >= 6 ? 'FRECUENTE' : 'RECURRENTE';
  var loy = loyaltyStatus_({ cliente_id: cid });
  var avgFrequency = 0;

  if (sales.length > 1) {
    avgFrequency = Math.round(
      (new Date(sales[sales.length - 1].fecha_venta) - new Date(sales[0].fecha_venta)) /
      86400000 /
      (sales.length - 1)
    );
  }

  var favoriteCounts = {};
  var orderIds = unique_(sales.map(function(x) { return x.orden_id; }).filter(Boolean));
  if (orderIds.length) {
    dbRowsByFieldValues_('ORDEN_DETALLE', 'orden_id', orderIds).filter(function(row) {
      return row.estado === 'ACTIVO';
    }).forEach(function(row) {
      favoriteCounts[row.servicio_id] = (favoriteCounts[row.servicio_id] || 0) + asNumber_(row.cantidad, 1);
    });
  }
  var favoriteService = Object.keys(favoriteCounts).sort(function(a, b) {
    return favoriteCounts[b] - favoriteCounts[a];
  })[0] || '';

  var futureBookings = dbRowsByFieldValues_('AGENDA', 'cliente_id', cid).filter(function(row) {
    return ['PENDIENTE', 'CONFIRMADA', 'EN_ESPERA'].indexOf(row.estado) >= 0 && new Date(row.fecha_inicio) >= now_();
  }).sort(function(a, b) {
    return new Date(a.fecha_inicio) - new Date(b.fecha_inicio);
  });

  var obj = {
    cliente_metrica_id: 'CM-' + cid,
    cliente_id: cid,
    visitas_total: visits,
    ultima_visita_at: last || '',
    proxima_reserva_at: futureBookings.length ? futureBookings[0].fecha_inicio : '',
    total_gastado: total,
    ticket_promedio: sales.length ? Math.round(total / sales.length) : 0,
    servicio_favorito_id: favoriteService,
    frecuencia_promedio_dias: avgFrequency,
    recencia_dias: rec,
    puntos_saldo: loy.puntos,
    visitas_fidelizacion_saldo: loy.visitas,
    r_score: rec <= 30 ? 5 : rec <= 60 ? 4 : rec <= 90 ? 3 : rec <= 180 ? 2 : 1,
    f_score: Math.min(5, Math.max(1, visits)),
    m_score: total >= 500000 ? 5 : total >= 300000 ? 4 : total >= 150000 ? 3 : total >= 50000 ? 2 : 1,
    rfm_score: '',
    segmento: seg,
    fecha_primera_compra: sales.length ? sales[0].fecha_venta : '',
    fecha_ultima_compra: sales.length ? sales[sales.length - 1].fecha_venta : '',
    calculated_at: now_(),
    source_version: GMS.APP_VERSION,
    estado: 'ACTIVO'
  };

  obj.rfm_score = '' + obj.r_score + obj.f_score + obj.m_score;
  return dbUpsertByFields_('CLIENTE_METRICAS', ['cliente_id'], obj, ctx);
}

function refreshClientRecency_(ctx) {
  var sh = dbSheet_('CLIENTE_METRICAS'), n = sh.getLastRow() - 1;
  if (n <= 0) return 0;
  var t = schemaTable_('CLIENTE_METRICAS'), rows = sh.getRange(2, 1, n, t.headers.length).getValues(), map = {
  };
  t.headers.forEach(function(h, i) {
    map[h] = i;
  });
  var now = Date.now();
  rows.forEach(function(r) {
    if (r[map.estado] !== 'ACTIVO' || !r[map.ultima_visita_at]) return;
    var rec = Math.max(0, Math.floor((now - new Date(r[map.ultima_visita_at]).getTime()) / 86400000));
    r[map.recencia_dias] = rec;
    r[map.r_score] = rec <= 30 ? 5 : rec <= 60 ? 4 : rec <= 90 ? 3 : rec <= 180 ? 2 : 1;
    var visits = asNumber_(r[map.visitas_total], 0);
    r[map.segmento] = visits <= 1 ? 'NUEVO' : rec > 90 ? 'INACTIVO' : visits >= 6 ? 'FRECUENTE' : 'RECURRENTE';
    r[map.rfm_score] = '' + r[map.r_score] + r[map.f_score] + r[map.m_score];
    r[map.calculated_at] = now_();
  });
  sh.getRange(2, 1, n, t.headers.length).setValues(rows);
  return n;
}

function rebuildClientMetrics_(ctx) {
  var props = PropertiesService.getScriptProperties(), clients = dbReadAll_('CLIENTES').filter(function(c) {
    return c.estado === 'ACTIVO';
  }), start = asNumber_(props.getProperty('GMS_METRICS_REBUILD_CURSOR'), 0), limit = 100, end = Math.min(clients.length, start + limit);
  for (var i = start;
  i < end;
  i++)recalculateClientMetric_(clients[i].cliente_id, ctx);
  props.setProperty('GMS_METRICS_REBUILD_CURSOR', String(end >= clients.length ? 0 : end));
  return {
    processed: end - start,
    next: end >= clients.length ? 0 : end,
    total: clients.length
  };
}

function recalculateClientMetricsByOrder_(orderId, ctx) {
  var o = dbFindById_('ORDENES', orderId);
  if (o) return recalculateClientMetric_(o.cliente_id, ctx);
}
