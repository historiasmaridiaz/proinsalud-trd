/**
 * GMS CONTROL R22.5 — rendimiento conservador.
 * - Agrupa lecturas autenticando una sola vez por lote.
 * - Prepara un directorio compacto cliente/moto para búsquedas locales instantáneas.
 * - No modifica reglas de negocio, datos, pagos, inventario, agenda ni estados.
 */
async function gmsBatchRead(requests, token, appVersion) {
  var list = Array.isArray(requests) ? requests.slice(0, 8) : [];
  var ctx;
  try {
    ctx = authContext_(token, 'R225-BATCH-' + Date.now());
    if(asBool_(ctx.user.password_change_required))throw appError_('AUTH','PASSWORD_CHANGE_REQUIRED','Cambia tu contraseña primero.');
    if (appVersion && appVersion !== GMS.APP_VERSION) {
      throw appError_('CONFLICT', 'CLIENT_VERSION_OUTDATED', 'La aplicación fue actualizada. Recarga la página.');
    }
  } catch (authError) {
    return list.map(function(req, index) {
      return { response: fail_(userMessageForError_(authError), authError.gmsCode || 'SYSTEM_ERROR', String((req && req.requestId) || ('R225-BATCH-' + index))) };
    });
  }

  const output = [];
  for (let index=0; index<list.length; index++) {
    const req=list[index];
    output.push(await (async function() {
    var action = String((req && req.action) || '');
    var requestId = String((req && req.requestId) || ('R225-BATCH-' + Date.now() + '-' + index));
    if (!gmsR225IsReadAction_(action)) {
      return { response: { success:false, errorCode:'R225_BATCH_READ_ONLY', message:'La lectura agrupada no permite acciones de escritura.', requestId:requestId } };
    }
    try {
      var itemCtx = Object.assign({}, ctx, { requestId: requestId });
      if (action !== 'app.bootstrap') {
        var perm = permissionForAction_(action);
        requirePermission_(itemCtx, perm[0], perm[1]);
      }
      var handler = API_HANDLERS[action] || extraApiHandler_(action);
      if (!handler) throw appError_('VALIDATION','API_ACTION_UNKNOWN','Acción no reconocida.');
      var data = await handler((req && req.payload) || {}, itemCtx);
      return { response: ok_(data, 'Operación completada.', requestId, { serverTime:toIso_(now_()), version:GMS.APP_VERSION }) };
    } catch (error) {
      try { logError_(error, ctx, 'R225_BATCH', action, (req && req.payload) || {}); } catch (_) {}
      return { response: fail_(userMessageForError_(error), error.gmsCode || 'SYSTEM_ERROR', requestId) };
    }
    })());
  }
  return output;
}

function gmsR225IsReadAction_(action) {
  var a = String(action || '');
  if (/\.(list|get|search|directory|profile|recommendations|counts|movements)$/.test(a)) return true;
  return [
    'app.bootstrap','dashboard.get','analytics.get','admin.health','reports.run','roles.permissions',
    'operations.quickBoard','operations.searchArrival','bookings.searchContact',
    'orders.getWorkspace','orders.getCheckout','process.board','cash.current','loyalty.status',
    'alliances.metrics','benefits.clientContext','postventa.workspace','postventa.config.test',
    'finance.accounts.summary','reservationLinks.bookingMessage'
  ].indexOf(a) >= 0;
}

function gmsFastContactDirectory(token, appVersion) {
  var ctx = authContext_(token, 'R225-CONTACT-' + Date.now());
  if(asBool_(ctx.user.password_change_required))throw appError_('AUTH','PASSWORD_CHANGE_REQUIRED','Cambia tu contraseña primero.');
  if (appVersion && appVersion !== GMS.APP_VERSION) {
    throw appError_('CONFLICT', 'CLIENT_VERSION_OUTDATED', 'La aplicación fue actualizada. Recarga la página.');
  }
  // Es información que ya usa Agenda/Recepción; respetamos permisos internos.
  try {
    requirePermission_(ctx, 'BOOKINGS', 'CREATE');
  } catch (_) {
    requirePermission_(ctx, 'CLIENTS', 'VIEW');
  }

  var clients = dbReadAll_('CLIENTES').filter(function(c) {
    return String(c.estado || 'ACTIVO').toUpperCase() !== 'INACTIVO';
  });
  var clientMap = {};
  var items = [];

  clients.forEach(function(c) {
    clientMap[c.cliente_id] = c;
    var phone = c.whatsapp || c.celular || '';
    items.push({
      tipo:'CLIENTE', cliente_id:c.cliente_id, cliente:c.nombre_completo || '', telefono:phone,
      label:c.nombre_completo || 'Cliente',
      secondary:[phone, c.numero_documento || ''].filter(Boolean).join(' · ')
    });
  });

  dbReadAll_('MOTOS').forEach(function(m) {
    if (String(m.estado || 'ACTIVO').toUpperCase() === 'INACTIVO') return;
    var c = clientMap[m.cliente_id];
    if (!c) return;
    var phone = c.whatsapp || c.celular || '';
    var motoName = [m.marca || '', m.linea_modelo || ''].filter(Boolean).join(' ').trim();
    var label = [m.placa || 'SIN PLACA', motoName].filter(Boolean).join(' · ');
    items.push({
      tipo:'MOTO', cliente_id:c.cliente_id, moto_id:m.moto_id,
      cliente:c.nombre_completo || '', telefono:phone,
      placa:m.placa || '', marca:m.marca || '', linea_modelo:m.linea_modelo || '',
      cilindraje_cc:m.cilindraje_cc || '', categoria_cilindrada_id:m.categoria_cilindrada_id || '',
      label:label,
      secondary:[c.nombre_completo || '', phone, m.cilindraje_cc ? (m.cilindraje_cc + ' cc') : ''].filter(Boolean).join(' · ')
    });
  });

  return jsonSafe_({ success:true, items:items.slice(0, 3000), total:items.length });
}
