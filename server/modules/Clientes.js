function normalizeClient_(p) {
  var o = Object.assign({
  }, p);
  if (o.numero_documento !== undefined) o.numero_documento = normalizeDocument_(o.numero_documento);
  if (o.celular !== undefined) o.celular = normalizePhone_(o.celular);
  if (o.whatsapp !== undefined) o.whatsapp = normalizePhone_(o.whatsapp);
  if (o.correo !== undefined) o.correo = assertEmail_(o.correo);
  if (o.nombre_completo !== undefined) o.nombre_completo = cleanText_(o.nombre_completo);
  return o;
}

function listClients_(p, ctx) {
  return dbList_('CLIENTES', {
    page: p.page,
    pageSize: p.pageSize,
    search: p.search,
    filters: p.filters || {
      estado: p.estado || ''
    },
    sortBy: p.sortBy || 'created_at',
    sortDir: p.sortDir || 'desc'
  });
}

function getClient_(p) {
  requireFields_(p, ['cliente_id']);
  var c = dbFindById_('CLIENTES', p.cliente_id);
  if (!c) throw appError_('NOT_FOUND', 'CLIENT_NOT_FOUND', 'Cliente no encontrado.');
  return c;
}

function createClient_(p, ctx) {
  p = normalizeClient_(p);
  requireFields_(p, ['nombre_completo', 'celular']);
  if (p.numero_documento && dbFindOne_('CLIENTES', function(x) {
    return x.numero_documento === p.numero_documento && x.estado !== 'INACTIVO';
  })) throw appError_('CONFLICT', 'CLIENT_DUPLICATE_DOCUMENT', 'Ya existe un cliente con ese documento.');
  var dup = dbFindOne_('CLIENTES', function(x) {
    return x.celular === p.celular && x.estado !== 'INACTIVO';
  });
  if (dup) throw appError_('CONFLICT', 'CLIENT_DUPLICATE_PHONE', 'Ya existe un cliente con ese celular.');
  var c = dbInsert_('CLIENTES', Object.assign({
    cliente_id: nextVisibleId_('CLI'),
    sede_origen_id: ctx.sedeId,
    fecha_registro: now_(),
    estado: 'ACTIVO',
    privacy_consent: false,
    marketing_opt_in: false
  }, p), ctx);
  dispatchDomainEvent_('CLIENT_CREATED', c, ctx);
  audit_('CLIENTS', 'CREATE', 'CLIENTE', c.cliente_id, 'Cliente creado', null, c, ctx);
  return c;
}

function updateClient_(p, ctx) {
  requireFields_(p, ['cliente_id']);
  var before = dbFindById_('CLIENTES', p.cliente_id);
  if (!before) throw appError_('NOT_FOUND', 'CLIENT_NOT_FOUND', 'Cliente no encontrado.');
  var patch = normalizeClient_(Object.assign({
  }, p));
  delete patch.cliente_id;
  var c = dbUpdateById_('CLIENTES', p.cliente_id, patch, ctx, p.version);
  dispatchDomainEvent_('CLIENT_UPDATED', c, ctx);
  audit_('CLIENTS', 'UPDATE', 'CLIENTE', c.cliente_id, 'Cliente actualizado', before, c, ctx);
  return c;
}

function deactivateClient_(p, ctx) {
  requireFields_(p, ['cliente_id']);
  var b = dbFindById_('CLIENTES', p.cliente_id), c = dbUpdateById_('CLIENTES', p.cliente_id, {
    estado: 'INACTIVO'
  }, ctx, p.version);
  audit_('CLIENTS', 'DEACTIVATE', 'CLIENTE', p.cliente_id, 'Cliente desactivado', b, c, ctx);
  return c;
}

function getClientProfile_(p, ctx) {
  var c = getClient_(p), motos = dbFilter_('MOTOS', function(m) {
    return m.cliente_id === c.cliente_id && m.estado !== 'INACTIVO';
  }), metric = dbFindOne_('CLIENTE_METRICAS', function(m) {
    return m.cliente_id === c.cliente_id;
  });
  var orderRows = dbRowsByFieldValues_('ORDENES', 'cliente_id', c.cliente_id).sort(function(a, b) {
    return new Date(b.fecha_orden) - new Date(a.fecha_orden);
  }), orders = {
    items: orderRows.slice(0, 20)
  };
  var memberships = dbFilter_('MEMBRESIAS', function(m) {
    return m.cliente_id === c.cliente_id && m.estado !== 'CANCELADA';
  });
  return {
    cliente: c,
    motos: motos,
    metricas: metric || {
    },
    ordenes: orders.items,
    membresias: memberships,
    loyalty: loyaltyStatus_({
      cliente_id: c.cliente_id
    }, Object.assign({
    }, ctx, {
      isSystem: true
    }))
  };
}

function mergeClients_(p, ctx) {
  requireFields_(p, ['master_cliente_id', 'duplicate_cliente_id']);
  if (p.master_cliente_id === p.duplicate_cliente_id) throw appError_('VALIDATION', 'CLIENT_MERGE_SAME', 'Los clientes deben ser diferentes.');
  var master = dbFindById_('CLIENTES', p.master_cliente_id), dup = dbFindById_('CLIENTES', p.duplicate_cliente_id);
  if (!master || !dup) throw appError_('NOT_FOUND', 'CLIENT_NOT_FOUND', 'Cliente no encontrado.');
  return transactional_('CLIENT_MERGE', 'CLIENTS', ctx, 'CLIENTE', master.cliente_id, function() {
    [['MOTOS', 'cliente_id'], ['AGENDA', 'cliente_id'], ['ORDENES', 'cliente_id'], ['VENTAS', 'cliente_id'], ['CUENTAS_COBRAR', 'cliente_id'], ['MEMBRESIAS', 'cliente_id'], ['FIDELIZACION_MOV', 'cliente_id'], ['ENTREGAS', 'cliente_id'], ['NOTIFICACIONES', 'cliente_id']].forEach(function(pair) {
      dbFilter_(pair[0], function(r) {
        return r[pair[1]] === dup.cliente_id;
      }).forEach(function(r) {
        var patch = {
        };
        patch[pair[1]] = master.cliente_id;
        dbUpdateById_(pair[0], r[schemaTable_(pair[0]).pk], patch, ctx, r.version);
      });
    });
    var n = dbUpdateById_('CLIENTES', dup.cliente_id, {
      estado: 'INACTIVO',
      observaciones: (dup.observaciones || '') + ' | FUSIONADO CON ' + master.cliente_id
    }, ctx, dup.version);
    var metric = dbFindOne_('CLIENTE_METRICAS', function(x) {
      return x.cliente_id === dup.cliente_id;
    });
    if (metric) dbUpdateById_('CLIENTE_METRICAS', metric.cliente_metrica_id, {
      estado: 'INACTIVO'
    }, ctx);
    recalculateClientMetric_(master.cliente_id, ctx);
    dispatchDomainEvent_('CLIENT_UPDATED', master, ctx);
    audit_('CLIENTS', 'MERGE', 'CLIENTE', master.cliente_id, 'Cliente ' + dup.cliente_id + ' fusionado en ' + master.cliente_id, dup, n, ctx, 'WARN');
    return getClientProfile_({
      cliente_id: master.cliente_id
    }, Object.assign({
    }, ctx, {
      isSystem: true
    }));
  });
}
