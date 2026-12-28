function deliverOrder_(p, ctx) {
  requireFields_(p, ['orden_id', 'entregado_a']);
  var o = dbFindById_('ORDENES', p.orden_id);
  if (!o) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  if (o.estado_orden === 'ENTREGADA') throw appError_('CONFLICT', 'ORDER_ALREADY_DELIVERED', 'La motocicleta ya fue entregada.');
  var qc = dbFilter_('CALIDAD', function(x) {
    return x.orden_id === o.orden_id && x.resultado === 'APROBADO' && x.estado === 'COMPLETADA';
  });
  if (!qc.length) throw appError_('BUSINESS_RULE', 'QC_REQUIRED', 'La orden requiere control de calidad aprobado.');
  var sale = dbFindOne_('VENTAS', function(v) {
    return v.orden_id === o.orden_id && v.estado_venta === 'ACTIVA';
  });
  if (!sale) sale = createSaleForOrder_({
    orden_id: o.orden_id
  }, ctx);
  if (asNumber_(sale.saldo_cache, 0) > 0) {
    var cxc = dbFindOne_('CUENTAS_COBRAR', function(c) {
      return c.venta_id === sale.venta_id && ['PENDIENTE', 'PARCIAL', 'VENCIDA'].indexOf(c.estado) >= 0;
    });
    if (!cxc || !p.autorizar_credito) throw appError_('BUSINESS_RULE', 'ORDER_BALANCE_PENDING', 'La venta tiene saldo pendiente.');
    requirePermission_(ctx, 'PAYMENTS', 'CREDIT_OVERRIDE');
  }
  return transactional_('DELIVERY_CREATE', 'DELIVERY', ctx, 'ORDEN', o.orden_id, function() {
    var d = dbInsert_('ENTREGAS', {
      entrega_id: uuid_('ENT'),
      orden_id: o.orden_id,
      venta_id: sale.venta_id,
      cliente_id: o.cliente_id,
      moto_id: o.moto_id,
      total: sale.total,
      pagado: sale.monto_pagado_cache,
      saldo: sale.saldo_cache,
      entregado_a: p.entregado_a,
      documento_entrega: normalizeDocument_(p.documento_entrega),
      observaciones: p.observaciones || '',
      recibido_conforme: asBool_(p.recibido_conforme),
      firma_adjunto_id: p.firma_adjunto_id || '',
      entregada_at: now_(),
      usuario_id: ctx.usuarioId,
      estado: 'COMPLETADA'
    }, ctx);
    o = dbFindById_('ORDENES', o.orden_id);
    dbUpdateById_('ORDENES', o.orden_id, {
      estado_orden: 'ENTREGADA',
      etapa_actual: 'ENTREGADA',
      delivered_at: now_()
    }, ctx, o.version);
    if (o.reserva_id) {
      var r = dbFindById_('AGENDA', o.reserva_id);
      if (r) dbUpdateById_('AGENDA', r.reserva_id, {
        estado: 'COMPLETADA'
      }, ctx, r.version);
    }
    try {
      consumeOrderInventory_(o.orden_id, ctx);
    } catch (e) {
      logError_(e, ctx, 'DELIVERY', 'inventory', {
        orden_id: o.orden_id
      });
      throw e;
    }
    try {
      generateCommissionsForOrder_(o.orden_id, sale.venta_id, ctx);
    } catch (e2) {
      logError_(e2, ctx, 'DELIVERY', 'commission', {
        orden_id: o.orden_id
      });
    }
    dispatchDomainEvent_('VEHICLE_DELIVERED', {
      orden_id: o.orden_id
    }, ctx);
    audit_('DELIVERY', 'CREATE', 'ORDEN', o.orden_id, 'Motocicleta entregada', null, d, ctx);
    return d;
  });
}
