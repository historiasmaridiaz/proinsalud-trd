function listPayments_(p) {
  return dbList_('PAGOS', {
    page: p.page,
    pageSize: p.pageSize,
    filters: p.filters || {
    },
    sortBy: 'fecha_pago',
    sortDir: 'desc'
  });
}

function recalcSalePayment_(saleId, ctx) {
  var v = dbFindById_('VENTAS', saleId), pays = dbFilter_('PAGOS', function(p) {
    return p.venta_id === saleId && p.estado === 'CONFIRMADO';
  }), paid = pays.reduce(function(a, p) {
    return a + (p.tipo === 'DEVOLUCION' ? -1 : 1) * money_(p.monto);
  }, 0), saldo = Math.max(0, money_(v.total) - paid), state = paid <= 0 ? 'PENDIENTE' : saldo > 0 ? 'PARCIAL' : 'PAGADO';
  v = dbUpdateById_('VENTAS', v.venta_id, {
    monto_pagado_cache: paid,
    saldo_cache: saldo,
    estado_pago: state
  }, ctx, v.version);
  var cxc = dbFindOne_('CUENTAS_COBRAR', function(c) {
    return c.venta_id === saleId && c.estado !== 'ANULADA';
  });
  if (saldo > 0) {
    if (cxc) dbUpdateById_('CUENTAS_COBRAR', cxc.cxc_id, {
      monto_pagado_cache: paid,
      saldo_cache: saldo,
      estado: paid > 0 ? 'PARCIAL' : 'PENDIENTE'
    }, ctx, cxc.version);
    else dbInsert_('CUENTAS_COBRAR', {
      cxc_id: uuid_('CXC'),
      venta_id: saleId,
      cliente_id: v.cliente_id,
      fecha_origen: now_(),
      fecha_vencimiento: new Date(Date.now() + 30 * 86400000),
      monto_original: v.total,
      monto_pagado_cache: paid,
      saldo_cache: saldo,
      dias_mora_cache: 0,
      estado: paid > 0 ? 'PARCIAL' : 'PENDIENTE',
      observaciones: ''
    }, ctx);
  } else if (cxc) dbUpdateById_('CUENTAS_COBRAR', cxc.cxc_id, {
    monto_pagado_cache: paid,
    saldo_cache: 0,
    estado: 'PAGADA'
  }, ctx, cxc.version);
  if (v.orden_id) {
    var o = dbFindById_('ORDENES', v.orden_id);
    if (o) dbUpdateById_('ORDENES', o.orden_id, {
      saldo_cache: saldo
    }, ctx, o.version);
  }
  return v;
}

function createPayments_(p, ctx) {
  requireFields_(p, ['venta_id', 'pagos']);
  if (!Array.isArray(p.pagos) || !p.pagos.length) throw appError_('VALIDATION', 'PAYMENT_REQUIRED', 'Debes indicar al menos un pago.');
  var sale = dbFindById_('VENTAS', p.venta_id);
  if (!sale || sale.estado_venta !== 'ACTIVA') throw appError_('NOT_FOUND', 'SALE_NOT_FOUND', 'Venta no disponible.');
  return transactional_('PAYMENT_CREATE', 'PAYMENTS', ctx, 'VENTA', sale.venta_id, function() {
    sale = dbFindById_('VENTAS', sale.venta_id);
    var amount = p.pagos.reduce(function(a, x) {
      return a + assertPositive_(x.monto, 'monto');
    }, 0);
    if (amount > money_(sale.saldo_cache)) throw appError_('BUSINESS_RULE', 'PAYMENT_EXCEEDS_BALANCE', 'El pago supera el saldo pendiente.');
    var cash = currentCash_({
    }, ctx), rows = [];
    p.pagos.forEach(function(x) {
      var account = resolveMoneyAccount_(x.cuenta_dinero_id, x.metodo_pago_codigo, ctx);
      var method = financeMethodCode_(account.metodo_pago_codigo || x.metodo_pago_codigo);
      if (!method) throw appError_('VALIDATION', 'PAYMENT_METHOD_REQUIRED', 'Selecciona una cuenta para recibir el pago.');
      var row = dbInsert_('PAGOS', {
        pago_id: uuid_('PAG'),
        venta_id: sale.venta_id,
        cuenta_cobrar_id: '',
        caja_id: cash ? cash.caja_id : '',
        sede_id: sale.sede_id,
        tipo: 'PAGO',
        metodo_pago_codigo: method,
        monto: money_(x.monto),
        referencia_externa: x.referencia_externa || '',
        observacion: x.observacion || '',
        pago_referencia_id: '',
        fecha_pago: now_(),
        usuario_id: ctx.usuarioId,
        request_id: ctx.requestId || '',
        estado: 'CONFIRMADO',
        cuenta_dinero_id: account.cuenta_dinero_id
      }, ctx);
      rows.push(row);
      if (cash) createCashMovement_({
        caja_id: cash.caja_id,
        tipo_movimiento: 'VENTA',
        naturaleza: 'INGRESO',
        origen_tipo: 'PAGO',
        origen_id: row.pago_id,
        metodo_pago_codigo: method,
        monto: row.monto,
        concepto: 'Pago venta ' + sale.numero_venta,
        referencia: x.referencia_externa || '',
        cuenta_dinero_id: account.cuenta_dinero_id
      }, ctx);
    });
    var updated = recalcSalePayment_(sale.venta_id, ctx);
    rows.forEach(function(r) {
      audit_('PAYMENTS', 'CHARGE', 'PAGO', r.pago_id, 'Pago registrado', null, r, ctx);
    });
    dispatchDomainEvent_('PAYMENT_CREATED', updated, ctx);
    cacheBump_('dashboard');
    cacheBump_('analytics');
    cacheBump_('clients');
    return {
      venta: updated,
      pagos: rows
    };
  });
}

function refundPayment_(p, ctx) {
  requireFields_(p, ['pago_id', 'monto', 'motivo']);
  var original = dbFindById_('PAGOS', p.pago_id);
  if (!original || original.tipo !== 'PAGO' || original.estado !== 'CONFIRMADO') throw appError_('NOT_FOUND', 'PAYMENT_NOT_FOUND', 'Pago no disponible para devolución.');
  var prior = dbFilter_('PAGOS', function(x) {
    return x.pago_referencia_id === original.pago_id && x.tipo === 'DEVOLUCION' && x.estado === 'CONFIRMADO';
  }).reduce(function(a, x) {
    return a + money_(x.monto);
  }, 0), amt = money_(p.monto);
  if (amt <= 0 || prior + amt > money_(original.monto)) throw appError_('BUSINESS_RULE', 'REFUND_EXCEEDS_PAYMENT', 'La devolución supera el pago original.');
  return transactional_('PAYMENT_REFUND', 'PAYMENTS', ctx, 'PAGO', original.pago_id, function() {
    var cash = currentCash_({
    }, ctx), r = dbInsert_('PAGOS', {
      pago_id: uuid_('PAG'),
      venta_id: original.venta_id,
      caja_id: cash ? cash.caja_id : '',
      sede_id: original.sede_id,
      tipo: 'DEVOLUCION',
      metodo_pago_codigo: original.metodo_pago_codigo,
      monto: amt,
      referencia_externa: '',
      observacion: p.motivo,
      pago_referencia_id: original.pago_id,
      fecha_pago: now_(),
      usuario_id: ctx.usuarioId,
      request_id: ctx.requestId || '',
      estado: 'CONFIRMADO',
      cuenta_dinero_id: original.cuenta_dinero_id || resolveMoneyAccount_('', original.metodo_pago_codigo, ctx).cuenta_dinero_id
    }, ctx);
    if (cash) createCashMovement_({
      caja_id: cash.caja_id,
      tipo_movimiento: 'DEVOLUCION',
      naturaleza: 'EGRESO',
      origen_tipo: 'PAGO',
      origen_id: r.pago_id,
      metodo_pago_codigo: r.metodo_pago_codigo,
      monto: amt,
      concepto: 'Devolución pago',
      referencia: original.pago_id,
      cuenta_dinero_id: r.cuenta_dinero_id
    }, ctx);
    var sale = recalcSalePayment_(original.venta_id, ctx);
    audit_('PAYMENTS', 'REFUND', 'PAGO', r.pago_id, 'Devolución registrada', original, r, ctx, 'WARN');
    cacheBump_('dashboard');
    cacheBump_('analytics');
    cacheBump_('clients');
    return {
      venta: sale,
      devolucion: r
    };
  });
}
