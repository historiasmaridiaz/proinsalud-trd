function currentCash_(p, ctx) {
  return dbFindOne_('CAJA', function(c) {
    return c.sede_id === ctx.sedeId && c.estado === 'ABIERTA' && (!p.usuario_id || c.usuario_apertura_id === p.usuario_id);
  });
}

function openCash_(p, ctx) {
  var existing = currentCash_({
  }, ctx);
  if (existing) throw appError_('CONFLICT', 'CASH_ALREADY_OPEN', 'Ya existe una caja abierta en esta sede.');
  return transactional_('CASH_OPEN', 'CASH', ctx, 'CAJA', '', function() {
    var c = dbInsert_('CAJA', {
      caja_id: nextVisibleId_('CAJ'),
      sede_id: ctx.sedeId,
      usuario_apertura_id: ctx.usuarioId,
      abierta_at: now_(),
      base_inicial: money_(p.base_inicial || 0),
      efectivo_esperado: money_(p.base_inicial || 0),
      efectivo_contado: '',
      diferencia: '',
      ventas_efectivo: 0,
      ventas_electronicas: 0,
      gastos_efectivo: 0,
      retiros: 0,
      ajustes: 0,
      total_movimientos: 0,
      observaciones_apertura: p.observaciones || '',
      estado: 'ABIERTA',
      request_id_apertura: ctx.requestId || ''
    }, ctx);
    audit_('CASH', 'OPEN', 'CAJA', c.caja_id, 'Caja abierta', null, c, ctx);
    return c;
  });
}

function createCashMovement_(data, ctx) {
  var c = dbFindById_('CAJA', data.caja_id);
  if (!c || c.estado !== 'ABIERTA') throw appError_('BUSINESS_RULE', 'CASH_NOT_OPEN', 'No existe una caja abierta para registrar el movimiento.');
  var m = dbInsert_('MOVIMIENTOS_CAJA', Object.assign({
    mov_caja_id: uuid_('MCA'),
    sede_id: c.sede_id,
    usuario_id: ctx.usuarioId,
    fecha_mov: now_(),
    request_id: ctx.requestId || '',
    estado: 'CONFIRMADO'
  }, data), ctx);
  return m;
}

function cashSummary_(cashId) {
  var c = dbFindById_('CAJA', cashId);
  if (!c) return null;
  var mov = dbFilter_('MOVIMIENTOS_CAJA', function(m) {
    return m.caja_id === cashId && m.estado === 'CONFIRMADO';
  }), cashIn = 0, cashOut = 0, electronic = 0, expenses = 0, withdrawals = 0, adjust = 0;
  mov.forEach(function(m) {
    var amt = money_(m.monto), cash = m.metodo_pago_codigo === 'EFECTIVO';
    if (m.origen_tipo === 'PAGO') {
      if (cash) {
        if (m.naturaleza === 'INGRESO') cashIn += amt;
        else cashOut += amt;
      } else if (m.naturaleza === 'INGRESO') electronic += amt;
    }
    if (m.origen_tipo === 'GASTO' && cash) expenses += amt;
    if (m.tipo_movimiento === 'RETIRO') withdrawals += amt;
    if (m.tipo_movimiento === 'AJUSTE') adjust += m.naturaleza === 'INGRESO' ? amt : -amt;
  });
  var expected = money_(c.base_inicial) + cashIn - cashOut - expenses - withdrawals + adjust;
  return {
    efectivo_esperado: expected,
    ventas_efectivo: cashIn - cashOut,
    ventas_electronicas: electronic,
    gastos_efectivo: expenses,
    retiros: withdrawals,
    ajustes: adjust,
    total_movimientos: mov.length
  };
}

function closeCash_(p, ctx) {
  var c = currentCash_({
  }, ctx);
  if (!c) throw appError_('BUSINESS_RULE', 'CASH_NOT_OPEN', 'No hay una caja abierta.');
  return transactional_('CASH_CLOSE', 'CASH', ctx, 'CAJA', c.caja_id, function() {
    c = dbFindById_('CAJA', c.caja_id);
    if (c.estado !== 'ABIERTA') throw appError_('CONFLICT', 'CASH_ALREADY_CLOSED', 'La caja ya fue cerrada.');
    var s = cashSummary_(c.caja_id), counted = money_(p.efectivo_contado), diff = counted - s.efectivo_esperado, n = dbUpdateById_('CAJA', c.caja_id, Object.assign({
    }, s, {
      usuario_cierre_id: ctx.usuarioId,
      cerrada_at: now_(),
      efectivo_contado: counted,
      diferencia: diff,
      observaciones_cierre: p.observaciones || '',
      estado: 'CERRADA',
      request_id_cierre: ctx.requestId || ''
    }), ctx);
    audit_('CASH', 'CLOSE', 'CAJA', c.caja_id, 'Caja cerrada con diferencia ' + diff, c, n, ctx, diff !== 0 ? 'WARN' : 'INFO');
    if (diff !== 0) createNotificationUnique_({
      sede_id: ctx.sedeId,
      tipo: 'DIFERENCIA_CAJA',
      prioridad: 'ALTA',
      titulo: 'Diferencia de caja',
      mensaje: 'Diferencia de ' + diff,
      entidad_tipo: 'CAJA',
      entidad_id: c.caja_id,
      canal: 'IN_APP'
    }, ctx);
    return n;
  });
}

function listCashMovements_(p, ctx) {
  var c = p.caja_id ? dbFindById_('CAJA', p.caja_id) : currentCash_({
  }, ctx);
  if (!c) return {
    items: [],
    total: 0
  };
  return dbList_('MOVIMIENTOS_CAJA', {
    page: p.page,
    pageSize: p.pageSize,
    filters: {
      caja_id: c.caja_id
    },
    sortBy: 'fecha_mov',
    sortDir: 'desc'
  });
}

function adjustCash_(p, ctx) {
  requireFields_(p, ['monto', 'naturaleza', 'concepto']);
  var c = currentCash_({
  }, ctx);
  if (!c) throw appError_('BUSINESS_RULE', 'CASH_NOT_OPEN', 'No hay caja abierta.');
  assertEnum_(p.naturaleza, ['INGRESO', 'EGRESO'], 'naturaleza');
  return createCashMovement_({
    caja_id: c.caja_id,
    tipo_movimiento: 'AJUSTE',
    naturaleza: p.naturaleza,
    origen_tipo: 'AJUSTE',
    origen_id: '',
    metodo_pago_codigo: 'EFECTIVO',
    monto: assertPositive_(p.monto, 'monto'),
    concepto: p.concepto,
    referencia: p.referencia || ''
  }, ctx);
}
