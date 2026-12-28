/**
 * GMS CONTROL v1.2.5
 * Centro de decisiones por fechas.
 *
 * El dashboard operativo continúa enfocado en "hoy". Este módulo agrega
 * análisis histórico/comparativo para apoyar decisiones gerenciales sin
 * cargar históricos completos en el navegador.
 */

function analyticsStartOfWeek_(value) {
  var d = startOfDay_(value instanceof Date ? value : new Date(value));
  var day = d.getDay();
  var diff = (day + 6) % 7; // lunes = 0
  d.setDate(d.getDate() - diff);
  return d;
}

function analyticsEndOfWeek_(value) {
  var d = analyticsStartOfWeek_(value);
  d.setDate(d.getDate() + 6);
  return endOfDay_(d);
}

function analyticsDaysInclusive_(start, end) {
  return Math.max(
    1,
    Math.floor((endOfDay_(end).getTime() - startOfDay_(start).getTime()) / 86400000) + 1
  );
}

function analyticsPeriod_(p) {
  p = p || {};
  var preset = String(p.preset || 'THIS_MONTH').toUpperCase();
  var now = now_();
  var today = startOfDay_(now);
  var start;
  var end;
  var compareStart;
  var compareEnd;
  var label;
  var comparisonLabel = 'Período anterior equivalente';

  if (preset === 'TODAY') {
    start = today;
    end = endOfDay_(today);
    compareStart = new Date(today.getTime() - 86400000);
    compareEnd = endOfDay_(compareStart);
    label = 'Hoy';
    comparisonLabel = 'Ayer';
  } else if (preset === 'YESTERDAY') {
    start = new Date(today.getTime() - 86400000);
    end = endOfDay_(start);
    compareStart = new Date(start.getTime() - 86400000);
    compareEnd = endOfDay_(compareStart);
    label = 'Ayer';
    comparisonLabel = 'Día anterior';
  } else if (preset === 'THIS_WEEK') {
    start = analyticsStartOfWeek_(today);
    end = endOfDay_(today);
    var elapsedWeekDays = analyticsDaysInclusive_(start, end);
    compareStart = new Date(start.getTime() - 7 * 86400000);
    compareEnd = endOfDay_(new Date(compareStart.getTime() + (elapsedWeekDays - 1) * 86400000));
    label = 'Esta semana';
    comparisonLabel = 'Semana anterior equivalente';
  } else if (preset === 'LAST_WEEK') {
    var currentWeekStart = analyticsStartOfWeek_(today);
    start = new Date(currentWeekStart.getTime() - 7 * 86400000);
    end = endOfDay_(new Date(start.getTime() + 6 * 86400000));
    compareStart = new Date(start.getTime() - 7 * 86400000);
    compareEnd = endOfDay_(new Date(compareStart.getTime() + 6 * 86400000));
    label = 'Semana anterior';
    comparisonLabel = 'Semana previa';
  } else if (preset === 'MONTH') {
    var monthValue = String(p.month || Utilities.formatDate(today, GMS.TZ, 'yyyy-MM'));
    if (!/^\d{4}-\d{2}$/.test(monthValue)) {
      throw appError_('VALIDATION', 'ANALYTICS_MONTH_INVALID', 'Selecciona un mes válido.');
    }
    var monthParts = monthValue.split('-');
    var monthYear = asNumber_(monthParts[0]);
    var monthIndex = asNumber_(monthParts[1]) - 1;
    if (monthIndex < 0 || monthIndex > 11) throw appError_('VALIDATION', 'ANALYTICS_MONTH_INVALID', 'Selecciona un mes válido.');
    start = new Date(monthYear, monthIndex, 1);
    var isCurrentMonth = monthYear === today.getFullYear() && monthIndex === today.getMonth();
    end = isCurrentMonth ? endOfDay_(today) : endOfDay_(new Date(monthYear, monthIndex + 1, 0));
    compareStart = new Date(monthYear, monthIndex - 1, 1);
    var selectedDays = analyticsDaysInclusive_(start, end);
    var compareMonthDays = new Date(compareStart.getFullYear(), compareStart.getMonth() + 1, 0).getDate();
    compareEnd = endOfDay_(new Date(compareStart.getFullYear(), compareStart.getMonth(), Math.min(selectedDays, compareMonthDays)));
    label = 'Mes ' + monthValue;
    comparisonLabel = 'Mes anterior equivalente';
  } else if (preset === 'LAST_MONTH') {
    start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    end = endOfDay_(new Date(today.getFullYear(), today.getMonth(), 0));
    compareStart = new Date(today.getFullYear(), today.getMonth() - 2, 1);
    compareEnd = endOfDay_(new Date(today.getFullYear(), today.getMonth() - 1, 0));
    label = 'Mes anterior';
    comparisonLabel = 'Mes previo';
  } else if (preset === 'THIS_YEAR') {
    start = new Date(today.getFullYear(), 0, 1);
    end = endOfDay_(today);
    compareStart = new Date(today.getFullYear() - 1, 0, 1);
    var elapsedYearDays = analyticsDaysInclusive_(start, end);
    compareEnd = endOfDay_(new Date(compareStart.getTime() + (elapsedYearDays - 1) * 86400000));
    label = 'Año actual';
    comparisonLabel = 'Año anterior equivalente';
  } else if (preset === 'CUSTOM') {
    requireFields_(p, ['desde', 'hasta']);
    start = startOfDay_(assertDate_(p.desde));
    end = endOfDay_(assertDate_(p.hasta));
    if (end < start) {
      throw appError_('VALIDATION', 'ANALYTICS_INVALID_RANGE', 'La fecha final no puede ser anterior a la inicial.');
    }
    var customDays = analyticsDaysInclusive_(start, end);
    compareEnd = endOfDay_(new Date(start.getTime() - 86400000));
    compareStart = startOfDay_(new Date(compareEnd.getTime() - (customDays - 1) * 86400000));
    label = 'Rango personalizado';
  } else {
    // THIS_MONTH por defecto.
    preset = 'THIS_MONTH';
    start = new Date(today.getFullYear(), today.getMonth(), 1);
    end = endOfDay_(today);
    var elapsedMonthDays = analyticsDaysInclusive_(start, end);
    compareStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    var prevMonthLastDay = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
    var comparableDays = Math.min(elapsedMonthDays, prevMonthLastDay);
    compareEnd = endOfDay_(new Date(compareStart.getFullYear(), compareStart.getMonth(), comparableDays));
    label = 'Mes actual';
    comparisonLabel = 'Mes anterior equivalente';
  }

  return {
    preset: preset,
    start: start,
    end: end,
    compareStart: compareStart,
    compareEnd: compareEnd,
    label: label,
    comparisonLabel: comparisonLabel,
    days: analyticsDaysInclusive_(start, end)
  };
}

function analyticsBucketType_(start, end) {
  var days = analyticsDaysInclusive_(start, end);
  if (days <= 45) return 'DAY';
  if (days <= 180) return 'WEEK';
  return 'MONTH';
}

function analyticsBucketKey_(dateValue, type) {
  var d = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (type === 'MONTH') {
    return Utilities.formatDate(d, GMS.TZ, 'yyyy-MM');
  }
  if (type === 'WEEK') {
    return dateKey_(analyticsStartOfWeek_(d));
  }
  return dateKey_(d);
}

function analyticsProductConsumption_(start, end, ctx, productMap) {
  var counts = dbDateRange_(
    'INVENTARIO_CONTEOS',
    'periodo_hasta',
    start,
    end
  ).filter(function(row) {
    return row.sede_id === ctx.sedeId;
  });

  var agg = {};

  counts.forEach(function(row) {
    var product = productMap[row.producto_id] || {};
    var key = row.producto_id;
    if (!agg[key]) {
      agg[key] = {
        producto_id: key,
        producto: product.nombre || key,
        unidad: product.unidad_base || '',
        consumo: 0,
        costo_consumo: 0,
        ventas_asociadas: 0,
        margen_contribucion_estimado: 0,
        base_unidades: 0,
        conteos: 0,
        promedio_consumo: asNumber_(product.promedio_consumo_cache, 0),
        rendimiento_actual: asNumber_(product.rendimiento_estimado_cache, 0),
        stock_actual: asNumber_(product.stock_actual_cache, 0),
        servicios: []
      };
    }

    var consumed = Math.max(0, asNumber_(row.consumo_periodo, 0));
    var unitCost = Math.max(0, asNumber_(row.costo_unitario_promedio, 0));
    var consumedCost = row.costo_consumo_periodo !== '' && row.costo_consumo_periodo != null
      ? Math.max(0, money_(row.costo_consumo_periodo))
      : consumed * unitCost;
    var relatedSales = Math.max(0, money_(row.ventas_servicios_asociados || 0));

    agg[key].consumo += consumed;
    agg[key].costo_consumo += consumedCost;
    agg[key].ventas_asociadas += relatedSales;
    agg[key].margen_contribucion_estimado += row.margen_contribucion_estimado !== '' && row.margen_contribucion_estimado != null
      ? money_(row.margen_contribucion_estimado)
      : relatedSales - consumedCost;
    agg[key].base_unidades += Math.max(0, asNumber_(row.base_unidades, 0));
    agg[key].conteos += 1;

    var detail = [];
    try {
      detail = row.servicios_resumen_json
        ? JSON.parse(String(row.servicios_resumen_json))
        : [];
    } catch (_) {
      detail = [];
    }

    detail.forEach(function(serviceRow) {
      var existing = agg[key].servicios.filter(function(item) {
        return item.servicio_id === serviceRow.servicio_id;
      })[0];

      if (!existing) {
        existing = {
          servicio_id: serviceRow.servicio_id,
          servicio: serviceRow.servicio || serviceRow.servicio_id,
          cantidad: 0,
          consumo_asignado: 0,
          costo_asignado: 0,
          ventas: 0
        };
        agg[key].servicios.push(existing);
      }

      existing.cantidad += Math.max(0, asNumber_(serviceRow.cantidad, 0));
      existing.consumo_asignado += Math.max(0, asNumber_(serviceRow.consumo_asignado, 0));
      existing.costo_asignado += Math.max(0, money_(serviceRow.costo_asignado || 0));
      existing.ventas += Math.max(0, money_(serviceRow.ventas || 0));
    });
  });

  return Object.keys(agg).map(function(key) {
    var item = agg[key];
    item.consumo_promedio_periodo = item.base_unidades > 0
      ? item.consumo / item.base_unidades
      : 0;
    item.margen_pct = item.ventas_asociadas > 0
      ? Math.round((item.margen_contribucion_estimado / item.ventas_asociadas) * 1000) / 10
      : 0;
    item.servicios.sort(function(a, b) {
      return b.costo_asignado - a.costo_asignado;
    });
    return item;
  }).sort(function(a, b) {
    return b.costo_consumo - a.costo_consumo || b.consumo - a.consumo;
  });
}

function analyticsWindow_(start, end, ctx, refs, includeBreakdowns) {
  refs = refs || {};
  var serviceMap = refs.serviceMap || {};
  var productMap = refs.productMap || {};
  var clientMap = refs.clientMap || {};
  var metricMap = refs.metricMap || {};

  var sales = dbDateRange_('VENTAS', 'fecha_venta', start, end).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado_venta === 'ACTIVA';
  });
  var expenses = dbDateRange_('GASTOS', 'fecha_gasto', start, end).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado === 'ACTIVO';
  });
  var purchases = dbDateRange_('COMPRAS', 'fecha_compra', start, end).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado === 'CONFIRMADA';
  });
  var deliveries = dbDateRange_('ENTREGAS', 'entregada_at', start, end).filter(function(row) {
    return row.estado === 'COMPLETADA';
  });
  var deliveredOrderIds = unique_(deliveries.map(function(row) {
    return row.orden_id;
  }));
  var deliveredOrders = dbFindManyByIds_('ORDENES', deliveredOrderIds).filter(function(order) {
    return order.sede_id === ctx.sedeId;
  });
  var deliveredOrderSet = {};
  deliveredOrders.forEach(function(order) {
    deliveredOrderSet[order.orden_id] = true;
  });
  deliveries = deliveries.filter(function(row) {
    return deliveredOrderSet[row.orden_id];
  });

  var bookings = dbDateRange_('AGENDA', 'fecha_inicio', start, end).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado !== 'CANCELADA';
  });
  var payments = dbDateRange_('PAGOS', 'fecha_pago', start, end).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado === 'CONFIRMADO';
  });
  var receivables = dbDateRange_('CUENTAS_COBRAR', 'fecha_origen', start, end).filter(function(row) {
    return row.estado !== 'ANULADA';
  });

  var saleIds = sales.map(function(row) {
    return row.venta_id;
  });
  var saleDetails = saleIds.length
    ? dbRowsByFieldValues_('VENTA_DETALLE', 'venta_id', saleIds).filter(function(row) {
        return row.estado === 'ACTIVO';
      })
    : [];
  var orderDetailIds = unique_(saleDetails.filter(function(row) {
    return row.referencia_tipo === 'ORDEN_DETALLE';
  }).map(function(row) {
    return row.referencia_id;
  }));
  var orderDetailMap = {};
  dbFindManyByIds_('ORDEN_DETALLE', orderDetailIds).forEach(function(row) {
    orderDetailMap[row.orden_detalle_id] = row;
  });

  var productUsage = analyticsProductConsumption_(start, end, ctx, productMap);
  var inventoryCost = productUsage.reduce(function(total, item) {
    return total + money_(item.costo_consumo);
  }, 0);

  var productCostByService = {};
  productUsage.forEach(function(product) {
    (product.servicios || []).forEach(function(row) {
      productCostByService[row.servicio_id] =
        (productCostByService[row.servicio_id] || 0) +
        money_(row.costo_asignado || 0);
    });
  });

  var netSales = sales.reduce(function(total, row) {
    return total + money_(row.total);
  }, 0);
  var discounts = sales.reduce(function(total, row) {
    return total + money_(row.descuento_total);
  }, 0);
  var grossSales = netSales + discounts;
  var expensesTotal = expenses.reduce(function(total, row) {
    return total + money_(row.valor);
  }, 0);
  var purchasesTotal = purchases.reduce(function(total, row) {
    return total + money_(row.total);
  }, 0);
  var customerIds = unique_(sales.map(function(row) {
    return row.cliente_id;
  }).filter(Boolean));
  var newCustomers = customerIds.filter(function(id) {
    var metric = metricMap[id];
    if (metric && metric.fecha_primera_compra) {
      var first = new Date(metric.fecha_primera_compra);
      return first >= start && first <= end;
    }
    var client = clientMap[id];
    if (client && client.fecha_registro) {
      var registered = new Date(client.fecha_registro);
      return registered >= start && registered <= end;
    }
    return false;
  }).length;
  var recurrentCustomers = Math.max(0, customerIds.length - newCustomers);
  var collectionsTotal = payments.reduce(function(total, row) {
    var sign = row.tipo === 'DEVOLUCION' ? -1 : 1;
    return total + sign * money_(row.monto);
  }, 0);
  var cashCollections = payments.filter(function(row) {
    return row.metodo_pago_codigo === 'EFECTIVO';
  }).reduce(function(total, row) {
    var sign = row.tipo === 'DEVOLUCION' ? -1 : 1;
    return total + sign * money_(row.monto);
  }, 0);

  var summary = {
    ventas_brutas: grossSales,
    descuentos: discounts,
    ventas_netas: netSales,
    cobros_recibidos: collectionsTotal,
    cobros_efectivo: cashCollections,
    cobros_electronicos: collectionsTotal - cashCollections,
    tickets: sales.length,
    ticket_promedio: sales.length ? Math.round(netSales / sales.length) : 0,
    gastos: expensesTotal,
    compras: purchasesTotal,
    egresos_caja_estimados: expensesTotal + purchasesTotal,
    costo_productos_consumidos: inventoryCost,
    margen_bruto_estimado: netSales - inventoryCost,
    resultado_operacional_estimado: netSales - expensesTotal - inventoryCost,
    flujo_caja_real: collectionsTotal - expensesTotal - purchasesTotal,
    flujo_caja_estimado: collectionsTotal - expensesTotal - purchasesTotal,
    motos_atendidas: unique_(sales.map(function(row) { return row.orden_id; }).filter(Boolean)).length,
    motos_entregadas: unique_(sales.map(function(row) { return row.orden_id; }).filter(Boolean)).length,
    servicios_realizados: saleDetails.filter(function(row) {
      return row.referencia_tipo === 'ORDEN_DETALLE';
    }).reduce(function(total, row) {
      return total + Math.max(1, asNumber_(row.cantidad, 1));
    }, 0),
    clientes_unicos: customerIds.length,
    clientes_nuevos: newCustomers,
    clientes_recurrentes: recurrentCustomers,
    tasa_retorno: customerIds.length ? Math.round((recurrentCustomers / customerIds.length) * 1000) / 10 : 0,
    reservas: bookings.length,
    no_asistencias: bookings.filter(function(row) {
      return row.estado === 'NO_ASISTIO';
    }).length,
    cxc_generada: receivables.reduce(function(total, row) {
      return total + money_(row.monto_original);
    }, 0),
    cxc_saldo_periodo: receivables.reduce(function(total, row) {
      return total + money_(row.saldo_cache);
    }, 0)
  };

  if (!includeBreakdowns) {
    return { summary: summary };
  }

  var servicesAgg = {};
  saleDetails.forEach(function(detail) {
    if (detail.referencia_tipo !== 'ORDEN_DETALLE') return;
    var orderDetail = orderDetailMap[detail.referencia_id];
    if (!orderDetail) return;
    var service = serviceMap[orderDetail.servicio_id] || {};
    var key = orderDetail.servicio_id || detail.referencia_id;
    if (!servicesAgg[key]) {
      servicesAgg[key] = {
        servicio_id: key,
        servicio: service.nombre || orderDetail.descripcion_snapshot || detail.descripcion_snapshot || key,
        codigo: service.codigo || '',
        cantidad: 0,
        ventas: 0,
        ticket_promedio: 0,
        costo_productos_estimado: 0,
        margen_contribucion_estimado: 0,
        margen_pct: 0
      };
    }
    servicesAgg[key].cantidad += Math.max(1, asNumber_(detail.cantidad, 1));
    servicesAgg[key].ventas += money_(detail.total_linea);
  });
  var services = Object.keys(servicesAgg).map(function(key) {
    var item = servicesAgg[key];
    item.ticket_promedio = item.cantidad ? Math.round(item.ventas / item.cantidad) : 0;
    item.participacion_pct = netSales > 0 ? Math.round((item.ventas / netSales) * 1000) / 10 : 0;
    item.costo_productos_estimado = money_(productCostByService[item.servicio_id] || 0);
    item.margen_contribucion_estimado = item.ventas - item.costo_productos_estimado;
    item.margen_pct = item.ventas > 0
      ? Math.round((item.margen_contribucion_estimado / item.ventas) * 1000) / 10
      : 0;
    return item;
  }).sort(function(a, b) {
    return b.cantidad - a.cantidad;
  });

  var expenseAgg = {};
  expenses.forEach(function(row) {
    var key = row.categoria_codigo || 'OTROS';
    expenseAgg[key] = (expenseAgg[key] || 0) + money_(row.valor);
  });
  var expenseCategories = Object.keys(expenseAgg).map(function(key) {
    return {
      categoria: key,
      total: expenseAgg[key],
      participacion_pct: expensesTotal > 0 ? Math.round((expenseAgg[key] / expensesTotal) * 1000) / 10 : 0
    };
  }).sort(function(a, b) {
    return b.total - a.total;
  });

  var paymentAgg = {};
  payments.forEach(function(row) {
    var key = row.metodo_pago_codigo || 'OTRO';
    var sign = row.tipo === 'DEVOLUCION' ? -1 : 1;
    paymentAgg[key] = (paymentAgg[key] || 0) + sign * money_(row.monto);
  });
  var paymentMethods = Object.keys(paymentAgg).map(function(key) {
    return {
      metodo: key,
      total: paymentAgg[key]
    };
  }).sort(function(a, b) {
    return b.total - a.total;
  });

  var customerAgg = {};
  sales.forEach(function(row) {
    var key = row.cliente_id || 'SIN_CLIENTE';
    if (!customerAgg[key]) {
      customerAgg[key] = {
        cliente_id: key,
        cliente: (clientMap[key] && clientMap[key].nombre_completo) || 'Cliente',
        ventas: 0,
        tickets: 0
      };
    }
    customerAgg[key].ventas += money_(row.total);
    customerAgg[key].tickets += 1;
  });
  var topCustomers = Object.keys(customerAgg).map(function(key) {
    var item = customerAgg[key];
    item.ticket_promedio = item.tickets ? Math.round(item.ventas / item.tickets) : 0;
    return item;
  }).sort(function(a, b) {
    return b.ventas - a.ventas;
  }).slice(0, 15);

  var weekdayNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  var weekdayAgg = {};
  var hourAgg = {};
  bookings.forEach(function(row) {
    var d = new Date(row.fecha_inicio);
    var weekday = weekdayNames[d.getDay()];
    var hour = Utilities.formatDate(d, GMS.TZ, 'HH:00');
    weekdayAgg[weekday] = (weekdayAgg[weekday] || 0) + 1;
    hourAgg[hour] = (hourAgg[hour] || 0) + 1;
  });
  var demandWeekdays = Object.keys(weekdayAgg).map(function(key) {
    return { dia: key, reservas: weekdayAgg[key] };
  }).sort(function(a, b) {
    return b.reservas - a.reservas;
  });
  var demandHours = Object.keys(hourAgg).sort().map(function(key) {
    return { hora: key, reservas: hourAgg[key] };
  });

  var bucketType = analyticsBucketType_(start, end);
  var trendAgg = {};
  sales.forEach(function(row) {
    var key = analyticsBucketKey_(row.fecha_venta, bucketType);
    if (!trendAgg[key]) {
      trendAgg[key] = { periodo: key, ventas: 0, tickets: 0 };
    }
    trendAgg[key].ventas += money_(row.total);
    trendAgg[key].tickets += 1;
  });
  var salesTrend = Object.keys(trendAgg).sort().map(function(key) {
    var item = trendAgg[key];
    item.ticket_promedio = item.tickets ? Math.round(item.ventas / item.tickets) : 0;
    return item;
  });

  var resultTrend = {};
  sales.forEach(function(row) {
    var key = analyticsBucketKey_(row.fecha_venta, bucketType);
    if (!resultTrend[key]) resultTrend[key] = { periodo: key, ingresos: 0, gastos: 0, consumo: 0 };
    resultTrend[key].ingresos += money_(row.total);
  });
  expenses.forEach(function(row) {
    var key = analyticsBucketKey_(row.fecha_gasto, bucketType);
    if (!resultTrend[key]) resultTrend[key] = { periodo: key, ingresos: 0, gastos: 0, consumo: 0 };
    resultTrend[key].gastos += money_(row.valor);
  });
  dbDateRange_('INVENTARIO_CONTEOS', 'periodo_hasta', start, end).filter(function(row) {
    return row.sede_id === ctx.sedeId;
  }).forEach(function(row) {
    var key = analyticsBucketKey_(row.periodo_hasta, bucketType);
    if (!resultTrend[key]) resultTrend[key] = { periodo: key, ingresos: 0, gastos: 0, consumo: 0 };
    resultTrend[key].consumo += Math.max(0, asNumber_(row.consumo_periodo, 0)) * Math.max(0, asNumber_(row.costo_unitario_promedio, 0));
  });
  var profitabilityTrend = Object.keys(resultTrend).sort().map(function(key) {
    var item = resultTrend[key];
    item.resultado = item.ingresos - item.gastos - item.consumo;
    return item;
  });

  return {
    summary: summary,
    services: services,
    products: productUsage,
    expenses: expenseCategories,
    payments: paymentMethods,
    customers: topCustomers,
    demandWeekdays: demandWeekdays,
    demandHours: demandHours,
    salesTrend: salesTrend,
    profitabilityTrend: profitabilityTrend,
    bucketType: bucketType
  };
}

function analyticsMonthlySales_(ctx) {
  var today = startOfDay_(now_());
  var firstMonth = new Date(today.getFullYear(), today.getMonth() - 11, 1);
  var end = endOfDay_(today);
  var agg = {};
  for (var i = 11; i >= 0; i--) {
    var d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    var key = Utilities.formatDate(d, GMS.TZ, 'yyyy-MM');
    agg[key] = { mes: key, ventas: 0, cobros: 0, gastos: 0, compras: 0, costo_consumido: 0, resultado: 0, flujo: 0, tickets: 0 };
  }

  dbDateRange_('VENTAS', 'fecha_venta', firstMonth, end).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado_venta === 'ACTIVA';
  }).forEach(function(row) {
    var key = Utilities.formatDate(new Date(row.fecha_venta), GMS.TZ, 'yyyy-MM');
    if (!agg[key]) return;
    agg[key].ventas += money_(row.total);
    agg[key].tickets += 1;
  });

  dbDateRange_('PAGOS', 'fecha_pago', firstMonth, end).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado === 'CONFIRMADO';
  }).forEach(function(row) {
    var key = Utilities.formatDate(new Date(row.fecha_pago), GMS.TZ, 'yyyy-MM');
    if (!agg[key]) return;
    agg[key].cobros += (row.tipo === 'DEVOLUCION' ? -1 : 1) * money_(row.monto);
  });

  dbDateRange_('GASTOS', 'fecha_gasto', firstMonth, end).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado === 'ACTIVO';
  }).forEach(function(row) {
    var key = Utilities.formatDate(new Date(row.fecha_gasto), GMS.TZ, 'yyyy-MM');
    if (agg[key]) agg[key].gastos += money_(row.valor);
  });

  dbDateRange_('COMPRAS', 'fecha_compra', firstMonth, end).filter(function(row) {
    return row.sede_id === ctx.sedeId && row.estado === 'CONFIRMADA';
  }).forEach(function(row) {
    var key = Utilities.formatDate(new Date(row.fecha_compra), GMS.TZ, 'yyyy-MM');
    if (agg[key]) agg[key].compras += money_(row.total);
  });

  dbDateRange_('INVENTARIO_CONTEOS', 'periodo_hasta', firstMonth, end).filter(function(row) {
    return row.sede_id === ctx.sedeId;
  }).forEach(function(row) {
    var key = Utilities.formatDate(new Date(row.periodo_hasta), GMS.TZ, 'yyyy-MM');
    if (agg[key]) agg[key].costo_consumido += money_(row.costo_consumo_periodo || 0);
  });

  return Object.keys(agg).sort().map(function(key) {
    var row = agg[key];
    row.resultado = row.ventas - row.gastos - row.costo_consumido;
    row.flujo = row.cobros - row.gastos - row.compras;
    return row;
  });
}

function analyticsProjection_(period, currentSummary) {
  var today = startOfDay_(now_());
  var isCurrentMonth = period.start.getFullYear() === today.getFullYear() &&
    period.start.getMonth() === today.getMonth() &&
    startOfDay_(period.end).getTime() === today.getTime();
  if (!isCurrentMonth) return null;
  var daysElapsed = Math.max(1, today.getDate());
  var daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  var dailyAverage = currentSummary.ventas_netas / daysElapsed;
  return {
    promedio_diario: dailyAverage,
    dias_transcurridos: daysElapsed,
    dias_mes: daysInMonth,
    venta_proyectada_mes: Math.round(dailyAverage * daysInMonth)
  };
}

function analyticsInsights_(current, previous) {
  var insights = [];
  var s = current.summary;
  var ps = previous.summary;

  if (current.services && current.services.length) {
    var topService = current.services[0];
    insights.push({
      tipo: 'SERVICIO',
      titulo: 'Servicio más solicitado',
      mensaje: topService.servicio + ' representa ' + topService.participacion_pct + '% de la facturación del período (' + topService.cantidad + ' servicios).'
    });
  }

  if (current.products && current.products.length) {
    var topProduct = current.products[0];
    insights.push({
      tipo: 'INVENTARIO',
      titulo: 'Producto con mayor consumo valorizado',
      mensaje: topProduct.producto + ': ' + Math.round(topProduct.consumo * 1000) / 1000 + ' ' + (topProduct.unidad || '') + ' consumidos, con costo estimado de $' + Math.round(topProduct.costo_consumo).toLocaleString('es-CO') + ' según conteos físicos.'
    });
  }

  if (current.services && current.services.length) {
    var profitable = current.services.slice().sort(function(a, b) {
      return money_(b.margen_contribucion_estimado) - money_(a.margen_contribucion_estimado);
    })[0];
    if (profitable && money_(profitable.ventas) > 0) {
      insights.push({
        tipo: 'RENTABILIDAD',
        titulo: 'Mayor margen de contribución estimado',
        mensaje: profitable.servicio + ' generó aproximadamente $' + Math.round(profitable.margen_contribucion_estimado).toLocaleString('es-CO') + ' después del costo de productos asignado por conteos físicos.'
      });
    }
  }

  var salesDelta = percentChange_(s.ventas_netas, ps.ventas_netas);
  if (salesDelta !== null) {
    insights.push({
      tipo: 'VENTAS',
      titulo: salesDelta >= 0 ? 'Ventas creciendo' : 'Ventas por debajo del período anterior',
      mensaje: 'Las ventas netas cambiaron ' + Math.abs(salesDelta) + '% frente al período anterior equivalente.'
    });
  }

  if (s.clientes_unicos > 0) {
    insights.push({
      tipo: 'CLIENTES',
      titulo: 'Retorno de clientes',
      mensaje: s.tasa_retorno + '% de los clientes atendidos en el período fueron recurrentes.'
    });
  }

  if (current.demandWeekdays && current.demandWeekdays.length) {
    insights.push({
      tipo: 'DEMANDA',
      titulo: 'Día con mayor demanda',
      mensaje: current.demandWeekdays[0].dia + ' concentra la mayor cantidad de reservas del período (' + current.demandWeekdays[0].reservas + ').'
    });
  }

  return insights.slice(0, 6);
}


function getClientDirectory_(p, ctx) {
  p = p || {};
  var page = Math.max(1, asNumber_(p.page, 1));
  var pageSize = Math.min(100, Math.max(10, asNumber_(p.pageSize, 25)));

  var base = dbList_('CLIENTES', {
    page: page,
    pageSize: pageSize,
    search: p.search || '',
    filters: p.filters || {},
    sortBy: 'fecha_registro',
    sortDir: 'desc'
  });

  var ids = (base.items || []).map(function(row) {
    return row.cliente_id;
  });

  var metricMap = {};
  if (ids.length) {
    dbRowsByFieldValues_('CLIENTE_METRICAS', 'cliente_id', ids).forEach(function(row) {
      metricMap[row.cliente_id] = row;
    });
  }

  var motosByClient = {};
  if (ids.length) {
    dbRowsByFieldValues_('MOTOS', 'cliente_id', ids).filter(function(row) {
      return row.estado !== 'INACTIVO';
    }).forEach(function(row) {
      if (!motosByClient[row.cliente_id]) motosByClient[row.cliente_id] = [];
      motosByClient[row.cliente_id].push(row);
    });
  }

  base.items = (base.items || []).map(function(client) {
    var metrics = metricMap[client.cliente_id] || {};
    var motos = motosByClient[client.cliente_id] || [];
    return Object.assign({}, client, {
      visitas_total: asNumber_(metrics.visitas_total, 0),
      total_gastado: money_(metrics.total_gastado || 0),
      ticket_promedio: money_(metrics.ticket_promedio || 0),
      ultima_visita_at: metrics.ultima_visita_at || '',
      frecuencia_promedio_dias: asNumber_(metrics.frecuencia_promedio_dias, 0),
      segmento: metrics.segmento || 'NUEVO',
      motos_count: motos.length,
      motos_resumen: motos.slice(0, 3).map(function(moto) {
        return [moto.placa || 'SIN PLACA', moto.marca || '', moto.linea_modelo || ''].filter(Boolean).join(' · ');
      }).join(' | ')
    });
  });

  var topMetrics = dbReadAll_('CLIENTE_METRICAS').filter(function(row) {
    return row.estado !== 'INACTIVO' && money_(row.total_gastado || 0) > 0;
  }).sort(function(a, b) {
    return money_(b.total_gastado) - money_(a.total_gastado);
  }).slice(0, 5);

  var topClientIds = topMetrics.map(function(row) {
    return row.cliente_id;
  });
  var topClientMap = {};
  dbFindManyByIds_('CLIENTES', topClientIds).forEach(function(row) {
    topClientMap[row.cliente_id] = row;
  });

  base.top = topMetrics.map(function(metric) {
    var client = topClientMap[metric.cliente_id] || {};
    return {
      cliente_id: metric.cliente_id,
      nombre: client.nombre_completo || metric.cliente_id,
      total_gastado: money_(metric.total_gastado || 0),
      visitas_total: asNumber_(metric.visitas_total, 0),
      ticket_promedio: money_(metric.ticket_promedio || 0),
      segmento: metric.segmento || ''
    };
  });

  return base;
}

function getAnalyticsData_(p, ctx) {
  var period = analyticsPeriod_(p || {});
  var cacheKey = cacheVKey_(
    'analytics',
    [ctx.sedeId, period.preset, dateKey_(period.start), dateKey_(period.end)].join(':')
  );
  var cached = cacheGet_('analytics', cacheKey);
  if (cached) return cached;

  var services = dbReadAll_('SERVICIOS');
  var products = dbReadAll_('PRODUCTOS');
  var clients = dbReadAll_('CLIENTES');
  var metrics = dbReadAll_('CLIENTE_METRICAS');
  var refs = {
    serviceMap: {},
    productMap: {},
    clientMap: {},
    metricMap: {}
  };
  services.forEach(function(row) { refs.serviceMap[row.servicio_id] = row; });
  products.forEach(function(row) { refs.productMap[row.producto_id] = row; });
  clients.forEach(function(row) { refs.clientMap[row.cliente_id] = row; });
  metrics.forEach(function(row) { refs.metricMap[row.cliente_id] = row; });

  var current = analyticsWindow_(period.start, period.end, ctx, refs, true);
  var previous = analyticsWindow_(period.compareStart, period.compareEnd, ctx, refs, false);
  var s = current.summary;
  var ps = previous.summary;
  var moneySummary = moneyAccountsSummary_({ desde: dateKey_(period.start), hasta: dateKey_(period.end) }, ctx);
  s.saldo_inicio_periodo = money_(moneySummary.total.saldo_inicio_periodo);
  s.ingresos_cuentas_periodo = money_(moneySummary.total.ingresos_periodo);
  s.egresos_cuentas_periodo = money_(moneySummary.total.egresos_periodo);
  s.movimiento_neto_cuentas = money_(moneySummary.total.movimiento_neto_periodo);
  s.saldo_final_periodo = money_(moneySummary.total.saldo_final_periodo);

  var comparisons = {
    ventas_pct: percentChange_(s.ventas_netas, ps.ventas_netas),
    cobros_pct: percentChange_(s.cobros_recibidos, ps.cobros_recibidos),
    compras_pct: percentChange_(s.compras, ps.compras),
    ticket_pct: percentChange_(s.ticket_promedio, ps.ticket_promedio),
    motos_pct: percentChange_(s.motos_atendidas, ps.motos_atendidas),
    servicios_pct: percentChange_(s.servicios_realizados, ps.servicios_realizados),
    clientes_pct: percentChange_(s.clientes_unicos, ps.clientes_unicos),
    gastos_pct: percentChange_(s.gastos, ps.gastos),
    resultado_pct: percentChange_(s.resultado_operacional_estimado, ps.resultado_operacional_estimado)
  };

  var lowStock = products.filter(function(row) {
    return row.estado === 'ACTIVO' &&
      asBool_(row.controla_stock) &&
      asNumber_(row.stock_actual_cache, 0) <= asNumber_(row.stock_min, 0);
  }).map(function(row) {
    return {
      producto_id: row.producto_id,
      producto: row.nombre,
      stock: asNumber_(row.stock_actual_cache, 0),
      minimo: asNumber_(row.stock_min, 0),
      unidad: row.unidad_base || ''
    };
  });

  var outstandingReceivables = dbFilter_('CUENTAS_COBRAR', function(row) {
    return ['PENDIENTE', 'PARCIAL', 'VENCIDA'].indexOf(row.estado) >= 0 &&
      asNumber_(row.saldo_cache, 0) > 0;
  }).reduce(function(total, row) {
    return total + money_(row.saldo_cache);
  }, 0);

  s.cxc_pendiente_actual = outstandingReceivables;

  var data = {
    period: {
      preset: period.preset,
      label: period.label,
      desde: toIso_(period.start),
      hasta: toIso_(period.end),
      dias: period.days
    },
    comparisonPeriod: {
      label: period.comparisonLabel,
      desde: toIso_(period.compareStart),
      hasta: toIso_(period.compareEnd)
    },
    summary: s,
    previousSummary: ps,
    comparisons: comparisons,
    charts: {
      ventas: current.salesTrend,
      rentabilidad: current.profitabilityTrend,
      servicios: current.services.slice(0, 12),
      productos: current.products.slice(0, 12),
      gastos: current.expenses.slice(0, 12),
      pagos: current.payments,
      cuentas: moneySummary.items,
      demanda_dias: current.demandWeekdays,
      demanda_horas: current.demandHours,
      meses_12: analyticsMonthlySales_(ctx)
    },
    topCustomers: current.customers,
    stockBajo: lowStock,
    projection: analyticsProjection_(period, s),
    insights: analyticsInsights_(current, previous),
    notes: {
      inventario: 'El consumo se calcula con conteos físicos y se distribuye entre los servicios relacionados según las atenciones registradas desde el conteo anterior. Es una estimación gerencial, no una medición exacta por moto.',
      resultado: 'Resultado operacional estimado = ventas netas - gastos registrados - costo estimado de productos consumidos según conteos. Las compras de inventario afectan el flujo de caja, pero no se restan otra vez del resultado para evitar duplicar costos.',
      saldos: 'Saldo por cuenta = saldo base configurado + cobros - devoluciones - gastos - compras + transferencias netas. Para que represente tu dinero real, configura una sola vez el saldo base de cada cuenta.'
    }
  };

  cachePut_('analytics', cacheKey, data, 120);
  return data;
}
