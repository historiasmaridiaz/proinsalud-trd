/**
 * GMS CONTROL v1.2.6-R3
 * Cuentas de dinero y flujo financiero.
 *
 * Principio: no se mantiene un saldo duplicado que pueda desincronizarse.
 * El saldo se reconstruye desde pagos, gastos, compras y transferencias,
 * partiendo del saldo base configurado para cada cuenta.
 */

function financeMethodCode_(value) {
  return String(value || '').trim().toUpperCase();
}

function financeDefaultAccountCodeForMethod_(method) {
  var m = financeMethodCode_(method);
  if (m.indexOf('EFECT') >= 0) return 'EFECTIVO';
  if (m.indexOf('NEQUI') >= 0) return 'NEQUI';
  if (m.indexOf('DAVI') >= 0) return 'DAVIPLATA';
  if (m.indexOf('TRANS') >= 0 || m.indexOf('BANCO') >= 0 || m.indexOf('BANC') >= 0) return 'BANCO';
  return 'OTRO';
}

function financeDefaultAccounts_() {
  return [
    { codigo: 'EFECTIVO', nombre: 'Efectivo', tipo: 'EFECTIVO', metodo_pago_codigo: 'EFECTIVO', orden: 10 },
    { codigo: 'NEQUI', nombre: 'Nequi', tipo: 'BILLETERA', metodo_pago_codigo: 'NEQUI', orden: 20 },
    { codigo: 'DAVIPLATA', nombre: 'Daviplata', tipo: 'BILLETERA', metodo_pago_codigo: 'DAVIPLATA', orden: 30 },
    { codigo: 'BANCO', nombre: 'Banco / Transferencias', tipo: 'BANCO', metodo_pago_codigo: 'TRANSFERENCIA', orden: 40 },
    { codigo: 'OTRO', nombre: 'Otros medios', tipo: 'OTRO', metodo_pago_codigo: 'OTRO', orden: 90 }
  ];
}

function financeAccountByCode_(code, sedeId) {
  var c = String(code || '').toUpperCase();
  return dbFindOne_('CUENTAS_DINERO', function(row) {
    return row.sede_id === sedeId && String(row.codigo || '').toUpperCase() === c && asBool_(row.activo);
  });
}

function resolveMoneyAccount_(accountId, methodCode, ctx) {
  if (accountId) {
    var account = dbFindById_('CUENTAS_DINERO', accountId);
    if (!account || account.sede_id !== ctx.sedeId || !asBool_(account.activo)) {
      throw appError_('VALIDATION', 'MONEY_ACCOUNT_INVALID', 'La cuenta de dinero seleccionada no está disponible.');
    }
    return account;
  }

  var method = financeMethodCode_(methodCode);
  if (method) {
    var exact = dbFindOne_('CUENTAS_DINERO', function(row) {
      return row.sede_id === ctx.sedeId && asBool_(row.activo) && financeMethodCode_(row.metodo_pago_codigo) === method;
    });
    if (exact) return exact;
  }

  var fallbackCode = financeDefaultAccountCodeForMethod_(method);
  var fallback = financeAccountByCode_(fallbackCode, ctx.sedeId) || financeAccountByCode_('OTRO', ctx.sedeId);
  if (!fallback) {
    throw appError_('SYSTEM', 'MONEY_ACCOUNTS_NOT_CONFIGURED', 'No existen cuentas de dinero configuradas. Ejecuta la migración v1.2.5.');
  }
  return fallback;
}

function listMoneyAccounts_(p, ctx) {
  p = p || {};
  var includeInactive = asBool_(p.includeInactive);
  var rows = dbFilter_('CUENTAS_DINERO', function(row) {
    return row.sede_id === ctx.sedeId && (includeInactive || asBool_(row.activo));
  }).sort(function(a, b) {
    return asNumber_(a.orden, 99) - asNumber_(b.orden, 99) || String(a.nombre || '').localeCompare(String(b.nombre || ''));
  });

  return rows;
}

function saveMoneyAccount_(p, ctx) {
  requireFields_(p, ['codigo', 'nombre', 'tipo']);
  var existing = p.cuenta_dinero_id ? dbFindById_('CUENTAS_DINERO', p.cuenta_dinero_id) : null;
  var code = String(p.codigo || '').trim().toUpperCase();
  if (!code) throw appError_('VALIDATION', 'MONEY_ACCOUNT_CODE_REQUIRED', 'Indica un código para la cuenta.');

  var duplicate = dbFindOne_('CUENTAS_DINERO', function(row) {
    return row.sede_id === ctx.sedeId && String(row.codigo || '').toUpperCase() === code && (!existing || row.cuenta_dinero_id !== existing.cuenta_dinero_id);
  });
  if (duplicate) throw appError_('CONFLICT', 'MONEY_ACCOUNT_CODE_EXISTS', 'Ya existe una cuenta con ese código.');

  var payload = {
    sede_id: ctx.sedeId,
    codigo: code,
    nombre: cleanText_(p.nombre),
    tipo: String(p.tipo || 'OTRO').toUpperCase(),
    metodo_pago_codigo: financeMethodCode_(p.metodo_pago_codigo || code),
    saldo_inicial: money_(p.saldo_inicial || 0),
    fecha_saldo_inicial: p.fecha_saldo_inicial ? startOfDay_(assertDate_(p.fecha_saldo_inicial)) : startOfDay_(now_()),
    orden: asNumber_(p.orden, 99),
    activo: p.activo === undefined ? true : asBool_(p.activo),
    observaciones: p.observaciones || ''
  };

  var saved = existing
    ? dbUpdateById_('CUENTAS_DINERO', existing.cuenta_dinero_id, payload, ctx, p.version || existing.version)
    : dbInsert_('CUENTAS_DINERO', Object.assign({ cuenta_dinero_id: uuid_('CDI') }, payload), ctx);

  audit_('FINANCE', existing ? 'ACCOUNT_UPDATE' : 'ACCOUNT_CREATE', 'CUENTA_DINERO', saved.cuenta_dinero_id, 'Cuenta de dinero actualizada', existing, saved, ctx);
  cacheBump_('analytics');
  cacheBump_('dashboard');
  cacheBump_('config');
  return saved;
}

function financeMovementRows_(ctx, end) {
  var rows = [];
  var limit = end ? endOfDay_(end) : endOfDay_(now_());

  dbReadAll_('PAGOS').forEach(function(row) {
    if (row.sede_id !== ctx.sedeId || row.estado !== 'CONFIRMADO' || !row.cuenta_dinero_id || !row.fecha_pago) return;
    var d = financeStoredDate_(row.fecha_pago);
    if (d > limit) return;
    rows.push({
      cuenta_dinero_id: row.cuenta_dinero_id,
      fecha: d,
      naturaleza: row.tipo === 'DEVOLUCION' ? 'EGRESO' : 'INGRESO',
      monto: money_(row.monto),
      tipo: row.tipo === 'DEVOLUCION' ? 'DEVOLUCION' : 'COBRO',
      referencia_id: row.pago_id
    });
  });

  dbReadAll_('GASTOS').forEach(function(row) {
    if (row.sede_id !== ctx.sedeId || row.estado !== 'ACTIVO' || !row.cuenta_dinero_id || !row.fecha_gasto) return;
    var d = financeStoredDate_(row.fecha_gasto);
    if (d > limit) return;
    rows.push({ cuenta_dinero_id: row.cuenta_dinero_id, fecha: d, naturaleza: 'EGRESO', monto: money_(row.valor), tipo: 'GASTO', referencia_id: row.gasto_id });
  });

  dbReadAll_('COMPRAS').forEach(function(row) {
    if (row.sede_id !== ctx.sedeId || row.estado !== 'CONFIRMADA' || !row.fecha_compra) return;

    // Compatibilidad con compras históricas creadas antes de que COMPRAS
    // guardara obligatoriamente cuenta_dinero_id. Una compra confirmada y
    // pagada no puede desaparecer del flujo de caja solo por faltar ese ID.
    var accountId = row.cuenta_dinero_id || '';
    var linkedAccount = accountId ? dbFindById_('CUENTAS_DINERO', accountId) : null;
    var linkedAccountValid = linkedAccount && linkedAccount.sede_id === ctx.sedeId;

    // No basta con que exista un ID: compras históricas pueden conservar un
    // ID de cuenta eliminado/recreado. En ese caso la salida quedaba huérfana
    // y no aparecía en los saldos por cuenta. Re-resolvemos por medio de pago.
    if (!linkedAccountValid) {
      try {
        var resolvedAccount = resolveMoneyAccount_('', row.metodo_pago_codigo, ctx);
        accountId = resolvedAccount ? resolvedAccount.cuenta_dinero_id : '';
      } catch (ignorePurchaseAccountResolution) {
        accountId = '';
      }
    }
    if (!accountId) return;

    var d = financeStoredDate_(row.fecha_compra);
    if (d > limit) return;
    rows.push({ cuenta_dinero_id: accountId, fecha: d, naturaleza: 'EGRESO', monto: money_(row.total), tipo: 'COMPRA', referencia_id: row.compra_id });
  });

  dbReadAll_('TRANSFERENCIAS_DINERO').forEach(function(row) {
    if (row.sede_id !== ctx.sedeId || row.estado !== 'CONFIRMADA' || !row.fecha_transferencia) return;
    var d = financeStoredDate_(row.fecha_transferencia);
    if (d > limit) return;
    var amount = money_(row.monto);
    rows.push({ cuenta_dinero_id: row.cuenta_origen_id, fecha: d, naturaleza: 'EGRESO', monto: amount, tipo: 'TRANSFERENCIA', referencia_id: row.transferencia_id });
    rows.push({ cuenta_dinero_id: row.cuenta_destino_id, fecha: d, naturaleza: 'INGRESO', monto: amount, tipo: 'TRANSFERENCIA', referencia_id: row.transferencia_id });
  });

  return rows;
}

function financeBalanceAt_(account, date, movements) {
  var asOf = endOfDay_(date);
  var baseDate = account.fecha_saldo_inicial ? financeStartOfDateKey_(account.fecha_saldo_inicial) : Utilities.parseDate('2000-01-01 00:00:00', GMS.TZ, 'yyyy-MM-dd HH:mm:ss');
  if (asOf < baseDate) return 0;
  var balance = money_(account.saldo_inicial || 0);
  movements.forEach(function(m) {
    if (m.cuenta_dinero_id !== account.cuenta_dinero_id) return;
    if (m.fecha < baseDate || m.fecha > asOf) return;
    balance += m.naturaleza === 'INGRESO' ? money_(m.monto) : -money_(m.monto);
  });
  return balance;
}

/**
 * Convierte claves YYYY-MM-DD como fecha LOCAL, no UTC.
 * new Date('2026-09-13') se interpreta como UTC y en Colombia puede caer
 * en el día anterior. Para rangos financieros eso excluía movimientos del día.
 */
function financeDateKey_(value) {
  if (value instanceof Date) return Utilities.formatDate(value, GMS.TZ, 'yyyy-MM-dd');
  var text = String(value || '').trim();
  var match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (match) return match[1];
  return Utilities.formatDate(assertDate_(value), GMS.TZ, 'yyyy-MM-dd');
}

function financeStartOfDateKey_(value) {
  var key = financeDateKey_(value);
  return Utilities.parseDate(key + ' 00:00:00', GMS.TZ, 'yyyy-MM-dd HH:mm:ss');
}

function financeEndOfDateKey_(value) {
  var key = financeDateKey_(value);
  return Utilities.parseDate(key + ' 23:59:59', GMS.TZ, 'yyyy-MM-dd HH:mm:ss');
}

function financeStoredDate_(value) {
  if (value instanceof Date) return new Date(value.getTime());
  var text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return Utilities.parseDate(text + ' 12:00:00', GMS.TZ, 'yyyy-MM-dd HH:mm:ss');
  }
  var parsed = new Date(value);
  if (!isNaN(parsed.getTime())) return parsed;
  return assertDate_(value);
}

function moneyAccountsSummary_(p, ctx) {
  p = p || {};
  var todayKey = Utilities.formatDate(now_(), GMS.TZ, 'yyyy-MM-dd');
  var end = financeEndOfDateKey_(p.hasta || todayKey);
  var endMonthKey = Utilities.formatDate(end, GMS.TZ, 'yyyy-MM');
  var start = financeStartOfDateKey_(p.desde || (endMonthKey + '-01'));
  if (end < start) throw appError_('VALIDATION', 'FINANCE_INVALID_RANGE', 'La fecha final no puede ser anterior a la inicial.');

  var accounts = listMoneyAccounts_({ includeInactive: true }, ctx);
  var movements = financeMovementRows_(ctx, end);
  var beforeStart = new Date(start.getTime() - 1);

  var items = accounts.map(function(account) {
    var opening = financeBalanceAt_(account, beforeStart, movements);
    var incoming = 0;
    var outgoing = 0;
    movements.forEach(function(m) {
      if (m.cuenta_dinero_id !== account.cuenta_dinero_id || m.fecha < start || m.fecha > end) return;
      if (m.naturaleza === 'INGRESO') incoming += money_(m.monto);
      else outgoing += money_(m.monto);
    });
    return {
      cuenta_dinero_id: account.cuenta_dinero_id,
      codigo: account.codigo,
      nombre: account.nombre,
      tipo: account.tipo,
      metodo_pago_codigo: account.metodo_pago_codigo,
      activo: asBool_(account.activo),
      saldo_inicio_periodo: opening,
      ingresos_periodo: incoming,
      egresos_periodo: outgoing,
      movimiento_neto_periodo: incoming - outgoing,
      saldo_final_periodo: opening + incoming - outgoing
    };
  }).filter(function(row) {
    return row.activo || row.ingresos_periodo || row.egresos_periodo || row.saldo_final_periodo;
  });

  var total = items.reduce(function(acc, row) {
    acc.saldo_inicio_periodo += money_(row.saldo_inicio_periodo);
    acc.ingresos_periodo += money_(row.ingresos_periodo);
    acc.egresos_periodo += money_(row.egresos_periodo);
    acc.movimiento_neto_periodo += money_(row.movimiento_neto_periodo);
    acc.saldo_final_periodo += money_(row.saldo_final_periodo);
    return acc;
  }, { saldo_inicio_periodo: 0, ingresos_periodo: 0, egresos_periodo: 0, movimiento_neto_periodo: 0, saldo_final_periodo: 0 });

  return { desde: toIso_(start), hasta: toIso_(end), items: items, total: total };
}

function listMoneyTransfers_(p, ctx) {
  var accounts = listMoneyAccounts_({ includeInactive: true }, ctx);
  var map = {};
  accounts.forEach(function(a) { map[a.cuenta_dinero_id] = a; });
  var data = dbList_('TRANSFERENCIAS_DINERO', {
    page: p.page,
    pageSize: p.pageSize,
    filters: Object.assign({ sede_id: ctx.sedeId }, p.filters || {}),
    sortBy: 'fecha_transferencia',
    sortDir: 'desc'
  });
  data.items = (data.items || []).map(function(row) {
    return Object.assign({}, row, {
      cuenta_origen_nombre: (map[row.cuenta_origen_id] || {}).nombre || row.cuenta_origen_id,
      cuenta_destino_nombre: (map[row.cuenta_destino_id] || {}).nombre || row.cuenta_destino_id
    });
  });
  return data;
}

function createMoneyTransfer_(p, ctx) {
  requireFields_(p, ['cuenta_origen_id', 'cuenta_destino_id', 'monto']);
  if (p.cuenta_origen_id === p.cuenta_destino_id) throw appError_('VALIDATION', 'TRANSFER_SAME_ACCOUNT', 'La cuenta de origen y destino deben ser diferentes.');
  var origin = resolveMoneyAccount_(p.cuenta_origen_id, '', ctx);
  var destination = resolveMoneyAccount_(p.cuenta_destino_id, '', ctx);
  var amount = assertPositive_(p.monto, 'monto');

  var row = dbInsert_('TRANSFERENCIAS_DINERO', {
    transferencia_id: uuid_('TRF'),
    sede_id: ctx.sedeId,
    fecha_transferencia: p.fecha_transferencia ? assertDate_(p.fecha_transferencia) : now_(),
    cuenta_origen_id: origin.cuenta_dinero_id,
    cuenta_destino_id: destination.cuenta_dinero_id,
    monto: amount,
    descripcion: p.descripcion || 'Transferencia entre cuentas',
    estado: 'CONFIRMADA',
    request_id: ctx.requestId || ''
  }, ctx);

  audit_('FINANCE', 'TRANSFER', 'TRANSFERENCIA_DINERO', row.transferencia_id, 'Transferencia entre cuentas', null, row, ctx);
  cacheBump_('analytics');
  cacheBump_('dashboard');
  return row;
}

function voidMoneyTransfer_(p, ctx) {
  requireFields_(p, ['transferencia_id', 'motivo']);
  var row = dbFindById_('TRANSFERENCIAS_DINERO', p.transferencia_id);
  if (!row || row.sede_id !== ctx.sedeId || row.estado !== 'CONFIRMADA') throw appError_('NOT_FOUND', 'TRANSFER_NOT_FOUND', 'Transferencia no disponible.');
  var updated = dbUpdateById_('TRANSFERENCIAS_DINERO', row.transferencia_id, {
    estado: 'ANULADA',
    anulada_at: now_(),
    anulada_por: ctx.usuarioId,
    anulacion_motivo: p.motivo
  }, ctx, p.version || row.version);
  audit_('FINANCE', 'TRANSFER_VOID', 'TRANSFERENCIA_DINERO', row.transferencia_id, 'Transferencia anulada', row, updated, ctx, 'WARN');
  cacheBump_('analytics');
  cacheBump_('dashboard');
  return updated;
}


/**
 * Reparación v1.2.6-R3.
 * Completa cuenta_dinero_id en compras CONFIRMADAS históricas que solo
 * conservaron metodo_pago_codigo. No altera importes, inventario ni Kardex.
 * Ejecutar manualmente una sola vez después de reemplazar Finanzas.gs.
 */
function repairGMSConfirmedPurchaseMoneyAccounts126R3() {
  var ctx = {
    isSystem: true,
    usuarioId: 'SYSTEM',
    sedeId: GMS.DEFAULT_SEDE_ID,
    permissions: { '*:*': true }
  };

  var scanned = 0;
  var repaired = 0;
  var alreadyLinked = 0;
  var unresolved = [];

  dbReadAll_('COMPRAS').forEach(function(row) {
    if (row.sede_id !== ctx.sedeId || row.estado !== 'CONFIRMADA') return;
    scanned++;

    if (row.cuenta_dinero_id) {
      alreadyLinked++;
      return;
    }

    try {
      var account = resolveMoneyAccount_('', row.metodo_pago_codigo, ctx);
      if (!account || !account.cuenta_dinero_id) {
        unresolved.push({ compra_id: row.compra_id, numero_compra: row.numero_compra || '', metodo: row.metodo_pago_codigo || '' });
        return;
      }

      dbUpdateById_('COMPRAS', row.compra_id, {
        cuenta_dinero_id: account.cuenta_dinero_id,
        metodo_pago_codigo: account.metodo_pago_codigo || financeMethodCode_(row.metodo_pago_codigo)
      }, ctx, row.version);
      repaired++;
    } catch (error) {
      unresolved.push({
        compra_id: row.compra_id,
        numero_compra: row.numero_compra || '',
        metodo: row.metodo_pago_codigo || '',
        error: String(error && error.message || error)
      });
    }
  });

  cacheBump_('analytics');
  cacheBump_('dashboard');
  cacheBump_('finance');

  var result = {
    success: unresolved.length === 0,
    scanned: scanned,
    repaired: repaired,
    alreadyLinked: alreadyLinked,
    unresolved: unresolved,
    message: unresolved.length
      ? 'Se repararon las compras resolubles; revisa las compras indicadas en unresolved.'
      : 'Todas las compras confirmadas quedaron vinculadas a una cuenta de dinero.'
  };
  console.log('GMS_REPAIR_PURCHASE_MONEY_ACCOUNTS_126R3=' + JSON.stringify(result));
  return result;
}


/**
 * Diagnóstico y reparación v1.2.6-R4.
 * Valida que cada compra CONFIRMADA apunte a una cuenta de dinero existente
 * de la misma sede. Además compara compras vs movimientos financieros del mes.
 */
function diagnoseAndRepairGMSPurchaseCash126R4() {
  var ctx = {
    isSystem: true,
    usuarioId: 'SYSTEM',
    sedeId: GMS.DEFAULT_SEDE_ID,
    permissions: { '*:*': true }
  };

  var now = now_();
  var start = new Date(now.getFullYear(), now.getMonth(), 1);
  var end = endOfDay_(now);
  var accounts = dbFilter_('CUENTAS_DINERO', function(a) { return a.sede_id === ctx.sedeId; });
  var accountMap = {};
  accounts.forEach(function(a) { accountMap[a.cuenta_dinero_id] = a; });

  var scanned = 0;
  var repaired = 0;
  var invalidLinks = [];
  var purchasesTotal = 0;
  var purchaseRows = [];

  dbDateRange_('COMPRAS', 'fecha_compra', start, end).forEach(function(row) {
    if (row.sede_id !== ctx.sedeId || row.estado !== 'CONFIRMADA') return;
    scanned++;
    purchasesTotal += money_(row.total);

    var linked = row.cuenta_dinero_id ? accountMap[row.cuenta_dinero_id] : null;
    if (!linked) {
      var beforeId = row.cuenta_dinero_id || '';
      try {
        var resolved = resolveMoneyAccount_('', row.metodo_pago_codigo, ctx);
        if (resolved && resolved.cuenta_dinero_id) {
          dbUpdateById_('COMPRAS', row.compra_id, {
            cuenta_dinero_id: resolved.cuenta_dinero_id,
            metodo_pago_codigo: resolved.metodo_pago_codigo || financeMethodCode_(row.metodo_pago_codigo)
          }, ctx, row.version);
          repaired++;
          linked = resolved;
          accountMap[resolved.cuenta_dinero_id] = resolved;
        }
      } catch (e) {
        invalidLinks.push({
          compra_id: row.compra_id,
          numero_compra: row.numero_compra || '',
          total: money_(row.total),
          cuenta_anterior: beforeId,
          metodo: row.metodo_pago_codigo || '',
          error: String(e && e.message || e)
        });
      }
    }

    purchaseRows.push({
      compra_id: row.compra_id,
      numero_compra: row.numero_compra || '',
      fecha: row.fecha_compra,
      total: money_(row.total),
      metodo: row.metodo_pago_codigo || '',
      cuenta_dinero_id: linked ? linked.cuenta_dinero_id : (row.cuenta_dinero_id || ''),
      cuenta_nombre: linked ? linked.nombre : 'NO RESUELTA'
    });
  });

  // Releer después de cualquier reparación.
  var movements = financeMovementRows_(ctx, end);
  var financePurchaseTotal = 0;
  var financePurchaseRows = [];
  movements.forEach(function(m) {
    if (m.tipo !== 'COMPRA' || m.fecha < start || m.fecha > end) return;
    financePurchaseTotal += money_(m.monto);
    financePurchaseRows.push({ referencia_id: m.referencia_id, cuenta_dinero_id: m.cuenta_dinero_id, monto: money_(m.monto) });
  });

  var summary = moneyAccountsSummary_({ desde: dateKey_(start), hasta: dateKey_(end) }, ctx);
  cacheBump_('analytics');
  cacheBump_('dashboard');
  cacheBump_('finance');

  var result = {
    success: invalidLinks.length === 0,
    periodo: { desde: dateKey_(start), hasta: dateKey_(end) },
    scanned: scanned,
    repaired: repaired,
    invalidLinks: invalidLinks,
    compras_confirmadas_total: money_(purchasesTotal),
    compras_en_flujo_financiero_total: money_(financePurchaseTotal),
    diferencia_compras_vs_flujo: money_(purchasesTotal - financePurchaseTotal),
    salidas_totales_cuentas: money_((summary.total || {}).egresos_periodo || 0),
    saldo_final_cuentas: money_((summary.total || {}).saldo_final_periodo || 0),
    compras: purchaseRows,
    movimientos_compra: financePurchaseRows,
    message: 'Diagnóstico R4 terminado. Si diferencia_compras_vs_flujo es 0, todas las compras confirmadas del mes están entrando al flujo financiero.'
  };
  console.log('GMS_DIAG_REPAIR_PURCHASE_CASH_126R4=' + JSON.stringify(result));
  return result;
}
