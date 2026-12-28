function listReceivables_(p) {
  var out = dbList_('CUENTAS_COBRAR', {
    page: p.page,
    pageSize: p.pageSize,
    filters: p.filters || {
    },
    sortBy: 'fecha_origen',
    sortDir: 'desc'
  });
  out.items = out.items.map(function(c) {
    var client = dbFindById_('CLIENTES', c.cliente_id), sale = dbFindById_('VENTAS', c.venta_id);
    return Object.assign({
    }, c, {
      cliente_nombre: client && client.nombre_completo,
      numero_venta: sale && sale.numero_venta
    });
  });
  return out;
}

function getReceivable_(p) {
  requireFields_(p, ['cxc_id']);
  var c = dbFindById_('CUENTAS_COBRAR', p.cxc_id);
  if (!c) throw appError_('NOT_FOUND', 'CXC_NOT_FOUND', 'Cuenta por cobrar no encontrada.');
  return {
    cuenta: c,
    cliente: dbFindById_('CLIENTES', c.cliente_id),
    venta: dbFindById_('VENTAS', c.venta_id),
    pagos: dbFilter_('PAGOS', function(x) {
      return x.venta_id === c.venta_id && x.estado === 'CONFIRMADO';
    })
  };
}

function refreshReceivables_(ctx) {
  var today = startOfDay_(now_());
  dbReadAll_('CUENTAS_COBRAR').filter(function(c) {
    return ['PENDIENTE', 'PARCIAL', 'VENCIDA'].indexOf(c.estado) >= 0;
  }).forEach(function(c) {
    var due = c.fecha_vencimiento ? startOfDay_(c.fecha_vencimiento) : today, days = Math.max(0, Math.floor((today - due) / 86400000)), state = asNumber_(c.saldo_cache, 0) <= 0 ? 'PAGADA' : days > 0 ? 'VENCIDA' : asNumber_(c.monto_pagado_cache, 0) > 0 ? 'PARCIAL' : 'PENDIENTE';
    dbUpdateById_('CUENTAS_COBRAR', c.cxc_id, {
      dias_mora_cache: days,
      estado: state
    }, ctx, c.version);
    if (state === 'VENCIDA') createNotificationUnique_({
      cliente_id: c.cliente_id,
      tipo: 'CXC_VENCIDA',
      prioridad: 'ALTA',
      titulo: 'Cuenta vencida',
      mensaje: 'Cuenta por cobrar con saldo $' + c.saldo_cache,
      entidad_tipo: 'CXC',
      entidad_id: c.cxc_id,
      canal: 'IN_APP'
    }, ctx);
  });
}
