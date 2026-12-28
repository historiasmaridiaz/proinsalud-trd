/** GMS CONTROL v1.2.5 - Gastos con cuenta de dinero y corrección de errores. */

function expenseAccountMap_(rows) {
  var ids = unique_((rows || []).map(function(r) { return r.cuenta_dinero_id; }).filter(Boolean));
  var map = {};
  if (ids.length) dbFindManyByIds_('CUENTAS_DINERO', ids).forEach(function(row) { map[row.cuenta_dinero_id] = row; });
  return map;
}

function expenseSupplierMap_(rows) {
  var ids = unique_((rows || []).map(function(r) { return r.proveedor_id; }).filter(Boolean));
  var map = {};
  if (ids.length) dbFindManyByIds_('PROVEEDORES', ids).forEach(function(row) { map[row.proveedor_id] = row; });
  return map;
}

function listExpenses_(p, ctx) {
  var data = dbList_('GASTOS', {
    page: p.page,
    pageSize: p.pageSize,
    search: p.search,
    filters: Object.assign({ sede_id: ctx.sedeId }, p.filters || {}),
    sortBy: 'fecha_gasto',
    sortDir: 'desc'
  });
  var accounts = expenseAccountMap_(data.items || []);
  var suppliers = expenseSupplierMap_(data.items || []);
  data.items = (data.items || []).map(function(row) {
    return Object.assign({}, row, {
      cuenta_dinero_nombre: (accounts[row.cuenta_dinero_id] || {}).nombre || row.metodo_pago_codigo || '—',
      proveedor_nombre: (suppliers[row.proveedor_id] || {}).nombre || row.proveedor_otro || 'Sin proveedor'
    });
  });
  return data;
}

function createExpense_(p, ctx) {
  requireFields_(p, ['categoria_codigo', 'descripcion', 'valor']);
  var account = resolveMoneyAccount_(p.cuenta_dinero_id, p.metodo_pago_codigo, ctx);
  var cash = currentCash_({}, ctx);
  var method = financeMethodCode_(account.metodo_pago_codigo || p.metodo_pago_codigo);

  return transactional_('EXPENSE_CREATE', 'EXPENSES', ctx, 'GASTO', '', function() {
    var g = dbInsert_('GASTOS', {
      gasto_id: uuid_('GAS'),
      sede_id: ctx.sedeId,
      fecha_gasto: p.fecha_gasto ? assertDate_(p.fecha_gasto) : now_(),
      categoria_codigo: p.categoria_codigo,
      descripcion: cleanText_(p.descripcion),
      proveedor_id: p.proveedor_id || '',
      proveedor_otro: cleanText_(p.proveedor_otro || ''),
      valor: assertPositive_(p.valor, 'valor'),
      metodo_pago_codigo: method,
      cuenta_dinero_id: account.cuenta_dinero_id,
      responsable_id: p.responsable_id || ctx.usuarioId,
      caja_id: cash && method === 'EFECTIVO' ? cash.caja_id : '',
      comprobante_adjunto_id: p.comprobante_adjunto_id || '',
      observaciones: p.observaciones || '',
      estado: 'ACTIVO',
      request_id: ctx.requestId || ''
    }, ctx);

    if (cash && method === 'EFECTIVO') createCashMovement_({
      caja_id: cash.caja_id,
      tipo_movimiento: 'GASTO',
      naturaleza: 'EGRESO',
      origen_tipo: 'GASTO',
      origen_id: g.gasto_id,
      metodo_pago_codigo: method,
      cuenta_dinero_id: account.cuenta_dinero_id,
      monto: g.valor,
      concepto: g.descripcion,
      referencia: g.gasto_id
    }, ctx);

    audit_('EXPENSES', 'CREATE', 'GASTO', g.gasto_id, 'Gasto registrado', null, g, ctx);
    cacheBump_('dashboard');
    cacheBump_('analytics');
    return g;
  });
}

function updateExpense_(p, ctx) {
  requireFields_(p, ['gasto_id', 'categoria_codigo', 'descripcion', 'valor']);
  var g = dbFindById_('GASTOS', p.gasto_id);
  if (!g || g.sede_id !== ctx.sedeId) throw appError_('NOT_FOUND', 'EXPENSE_NOT_FOUND', 'Gasto no encontrado.');
  if (g.estado !== 'ACTIVO') throw appError_('BUSINESS_RULE', 'EXPENSE_NOT_ACTIVE', 'Solo puedes editar un gasto activo.');
  var account = resolveMoneyAccount_(p.cuenta_dinero_id, p.metodo_pago_codigo, ctx);
  var method = financeMethodCode_(account.metodo_pago_codigo || p.metodo_pago_codigo);

  return transactional_('EXPENSE_UPDATE', 'EXPENSES', ctx, 'GASTO', g.gasto_id, function() {
    var updated = dbUpdateById_('GASTOS', g.gasto_id, {
      fecha_gasto: p.fecha_gasto ? assertDate_(p.fecha_gasto) : g.fecha_gasto,
      categoria_codigo: p.categoria_codigo,
      descripcion: cleanText_(p.descripcion),
      proveedor_id: p.proveedor_id || '',
      proveedor_otro: cleanText_(p.proveedor_otro || ''),
      valor: assertPositive_(p.valor, 'valor'),
      metodo_pago_codigo: method,
      cuenta_dinero_id: account.cuenta_dinero_id,
      observaciones: p.observaciones || ''
    }, ctx, p.version || g.version);

    // Caja es secundaria. Si el gasto se creó mientras había caja abierta,
    // se actualiza su movimiento; si ya no corresponde a efectivo se elimina.
    var cashMoves = dbFilter_('MOVIMIENTOS_CAJA', function(row) {
      return row.origen_tipo === 'GASTO' && row.origen_id === g.gasto_id && row.estado === 'CONFIRMADO';
    });
    if (method !== 'EFECTIVO') {
      dbDeleteWhere_('MOVIMIENTOS_CAJA', function(row) { return row.origen_tipo === 'GASTO' && row.origen_id === g.gasto_id; });
    } else if (cashMoves.length) {
      cashMoves.forEach(function(row) {
        dbUpdateById_('MOVIMIENTOS_CAJA', row.mov_caja_id, {
          metodo_pago_codigo: method,
          cuenta_dinero_id: account.cuenta_dinero_id,
          monto: updated.valor,
          concepto: updated.descripcion,
          fecha_mov: updated.fecha_gasto
        }, ctx);
      });
    } else {
      var cash = currentCash_({}, ctx);
      if (cash) createCashMovement_({
        caja_id: cash.caja_id,
        tipo_movimiento: 'GASTO',
        naturaleza: 'EGRESO',
        origen_tipo: 'GASTO',
        origen_id: updated.gasto_id,
        metodo_pago_codigo: method,
        cuenta_dinero_id: account.cuenta_dinero_id,
        monto: updated.valor,
        concepto: updated.descripcion,
        referencia: updated.gasto_id
      }, ctx);
    }

    audit_('EXPENSES', 'UPDATE', 'GASTO', g.gasto_id, 'Gasto corregido', g, updated, ctx, 'WARN');
    cacheBump_('dashboard');
    cacheBump_('analytics');
    return updated;
  });
}

function voidExpense_(p, ctx) {
  requireFields_(p, ['gasto_id', 'motivo']);
  var g = dbFindById_('GASTOS', p.gasto_id);
  if (!g || g.estado !== 'ACTIVO') throw appError_('NOT_FOUND', 'EXPENSE_NOT_FOUND', 'Gasto no disponible.');
  return transactional_('EXPENSE_VOID', 'EXPENSES', ctx, 'GASTO', g.gasto_id, function() {
    var n = dbUpdateById_('GASTOS', g.gasto_id, {
      estado: 'ANULADO',
      anulada_at: now_(),
      anulada_por: ctx.usuarioId,
      anulacion_motivo: p.motivo
    }, ctx, p.version || g.version);

    var openCash = currentCash_({}, ctx);
    if (openCash && g.metodo_pago_codigo === 'EFECTIVO') createCashMovement_({
      caja_id: openCash.caja_id,
      tipo_movimiento: 'REVERSA_GASTO',
      naturaleza: 'INGRESO',
      origen_tipo: 'GASTO',
      origen_id: g.gasto_id,
      metodo_pago_codigo: 'EFECTIVO',
      cuenta_dinero_id: g.cuenta_dinero_id || '',
      monto: g.valor,
      concepto: 'Reversa gasto ' + g.gasto_id,
      referencia: g.gasto_id
    }, ctx);

    audit_('EXPENSES', 'VOID', 'GASTO', g.gasto_id, 'Gasto anulado: ' + p.motivo, g, n, ctx, 'WARN');
    cacheBump_('dashboard');
    cacheBump_('analytics');
    return n;
  });
}

function deleteExpenseError_(p, ctx) {
  requireFields_(p, ['gasto_id']);
  requireAdminPermanentDeletion_(ctx);
  var g = dbFindById_('GASTOS', p.gasto_id);
  if (!g) return { deleted: true };
  var backup = null;
  try { backup = createBackup_({ tipo: 'PRE_DELETE_EXPENSE_R19' }, ctx); } catch (ignore) {}
  dbDeleteWhere_('MOVIMIENTOS_CAJA', function(row) { return row.origen_tipo === 'GASTO' && row.origen_id === g.gasto_id; });
  dbDeleteById_('GASTOS', g.gasto_id);
  audit_('EXPENSES', 'DELETE_ERROR', 'GASTO', g.gasto_id, 'Gasto creado por error eliminado definitivamente', g, null, ctx, 'WARN');
  cacheBump_('dashboard');
  cacheBump_('analytics');
  return { deleted: true, gasto_id: g.gasto_id, backupId: backup && (backup.backup_id || backup.backupId || backup.id) || '' };
}
