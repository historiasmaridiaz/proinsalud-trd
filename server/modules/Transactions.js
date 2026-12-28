function withScriptLock_(fn, timeoutMs) {
  var lock = LockService.getScriptLock(), owned = false;
  if (!lock.hasLock()) {
    lock.waitLock(timeoutMs || 15000);
    owned = true;
  }
  try {
    return fn();
  } finally {
    if (owned) {
      SpreadsheetApp.flush();
      lock.releaseLock();
    }
  }
}

function beginTx_(type, module, ctx, entityType, entityId, metadata) {
  var tx = dbInsert_('TRANSACCIONES', {
    tx_id: uuid_('TX'),
    request_id: (ctx && ctx.requestId) || '',
    tipo: type || 'WRITE',
    modulo: module || '',
    usuario_id: (ctx && ctx.usuarioId) || '',
    entidad_tipo: entityType || '',
    entidad_id: entityId || '',
    estado: 'IN_PROGRESS',
    started_at: now_(),
    metadata_json: JSON.stringify(jsonSafe_(metadata || {
    }))
  }, ctx || {
  });
  if (ctx) ctx.txId = tx.tx_id;
  return tx;
}

function completeTx_(tx, ctx) {
  return dbUpdateById_('TRANSACCIONES', tx.tx_id, {
    estado: 'COMPLETED',
    completed_at: now_()
  }, ctx);
}

function failTx_(tx, e, ctx) {
  try {
    return dbUpdateById_('TRANSACCIONES', tx.tx_id, {
      estado: 'FAILED',
      completed_at: now_(),
      error_code: (e && e.gmsCode) || 'SYSTEM_ERROR',
      error_message: (e && e.message) || String(e)
    }, ctx);
  } catch (ignore) {
  }
}

function previousRequest_(requestId, module) {
  if (!requestId) return null;
  return dbFindOne_('TRANSACCIONES', function(r) {
    return r.request_id === requestId && r.modulo === module && r.estado === 'COMPLETED';
  });
}

function transactional_(type, module, ctx, entityType, entityId, fn) {
  if (ctx && ctx.requestId) {
    var prev = previousRequest_(ctx.requestId, module);
    if (prev) throw appError_('CONFLICT', 'DUPLICATE_REQUEST', 'La operación ya fue procesada.', {
      txId: prev.tx_id
    });
  }
  var tx = beginTx_(type, module, ctx, entityType, entityId);
  try {
    var result = withScriptLock_(fn, 20000);
    completeTx_(tx, ctx);
    return result;
  } catch (e) {
    failTx_(tx, e, ctx);
    throw e;
  }
}
