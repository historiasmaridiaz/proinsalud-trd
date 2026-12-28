function listSales_(p, ctx) {
  return dbList_('VENTAS', {
    page: p.page,
    pageSize: p.pageSize,
    search: p.search,
    filters: Object.assign({
      sede_id: ctx.sedeId
    }, p.filters || {
    }),
    sortBy: 'fecha_venta',
    sortDir: 'desc'
  });
}

function createSaleForOrder_(p, ctx) {
  requireFields_(p, ['orden_id']);
  var o = dbFindById_('ORDENES', p.orden_id);
  if (!o) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  var existing = dbFindOne_('VENTAS', function(v) {
    return v.orden_id === o.orden_id && v.estado_venta === 'ACTIVA';
  });
  if (existing) return existing;
  return transactional_('SALE_CREATE', 'SALES', ctx, 'ORDEN', o.orden_id, function() {
    var lines = dbFilter_('ORDEN_DETALLE', function(x) {
      return x.orden_id === o.orden_id && x.estado === 'ACTIVO';
    }), sale = dbInsert_('VENTAS', {
      venta_id: nextVisibleId_('VEN'),
      numero_venta: '',
      sede_id: o.sede_id,
      orden_id: o.orden_id,
      cliente_id: o.cliente_id,
      tipo_venta: 'SERVICIO',
      fecha_venta: now_(),
      subtotal: o.subtotal,
      descuento_total: o.descuento_total,
      impuesto_total: o.impuesto_total,
      total: o.total,
      costo_estimado: o.costo_insumos_estimado_cache,
      monto_pagado_cache: 0,
      saldo_cache: o.total,
      estado_pago: 'PENDIENTE',
      estado_venta: 'ACTIVA',
      request_id: ctx.requestId || ''
    }, ctx);
    sale.numero_venta = sale.venta_id;
    sale = dbUpdateById_('VENTAS', sale.venta_id, {
      numero_venta: sale.venta_id
    }, ctx, sale.version);
    var vlines = lines.map(function(l) {
      return {
        venta_detalle_id: uuid_('VDT'),
        venta_id: sale.venta_id,
        referencia_tipo: 'ORDEN_DETALLE',
        referencia_id: l.orden_detalle_id,
        descripcion_snapshot: l.descripcion_snapshot,
        cantidad: l.cantidad,
        precio_unitario: l.precio_unitario,
        descuento_monto: l.descuento_monto,
        impuesto_monto: l.impuesto_monto,
        total_linea: l.total_linea,
        costo_unitario_estimado: 0,
        costo_total_estimado: 0,
        estado: 'ACTIVO'
      };
    });
    dbInsertMany_('VENTA_DETALLE', vlines, ctx);
    dispatchDomainEvent_('SALE_CREATED', sale, ctx);
    audit_('SALES', 'CREATE', 'VENTA', sale.venta_id, 'Venta creada', null, sale, ctx);
    return sale;
  });
}

function voidSale_(p, ctx) {
  requireFields_(p, ['venta_id', 'motivo']);
  var v = dbFindById_('VENTAS', p.venta_id);
  if (!v) throw appError_('NOT_FOUND', 'SALE_NOT_FOUND', 'Venta no encontrada.');
  if (v.estado_venta === 'ANULADA') return v;
  var paid = asNumber_(v.monto_pagado_cache, 0);
  if (paid > 0) throw appError_('BUSINESS_RULE', 'SALE_HAS_PAYMENTS', 'La venta tiene pagos. Realiza las devoluciones antes de anular.');
  var n = dbUpdateById_('VENTAS', v.venta_id, {
    estado_venta: 'ANULADA',
    anulada_at: now_(),
    anulada_por: ctx.usuarioId,
    anulacion_motivo: p.motivo
  }, ctx, p.version || v.version);
  audit_('SALES', 'VOID', 'VENTA', v.venta_id, 'Venta anulada', v, n, ctx, 'WARN');
  dispatchDomainEvent_('SALE_VOIDED', n, ctx);
  cacheBump_('dashboard');
  return n;
}
