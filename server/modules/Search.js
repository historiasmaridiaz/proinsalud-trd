function upsertSearchIndex_(type, id, sid, primary, secondary, blob, priority, ctx) {
  var ex = dbFindOne_('BUSQUEDA_INDEX', function(x) {
    return x.entidad_tipo === type && x.entidad_id === id;
  }), obj = {
    entidad_tipo: type,
    entidad_id: id,
    sede_id: sid || GMS.DEFAULT_SEDE_ID,
    texto_principal: primary || '',
    texto_secundario: secondary || '',
    search_blob_norm: normalizeSearch_(blob || ''),
    prioridad: priority || 5,
    updated_at: now_(),
    estado: 'ACTIVO'
  };
  return ex ? dbUpdateById_('BUSQUEDA_INDEX', ex.index_id, obj, ctx) : dbInsert_('BUSQUEDA_INDEX', Object.assign({
    index_id: uuid_('IDX')
  }, obj), ctx);
}

function upsertSearchIndexForClient_(id, ctx) {
  var c = dbFindById_('CLIENTES', id);
  if (!c) return;
  return upsertSearchIndex_('CLIENTE', id, c.sede_origen_id, c.nombre_completo, c.celular, [c.cliente_id, c.nombre_completo, c.numero_documento, c.celular, c.whatsapp, c.correo].join(' '), 10, ctx);
}

function upsertSearchIndexForMoto_(id, ctx) {
  var m = dbFindById_('MOTOS', id);
  if (!m) return;
  var c = dbFindById_('CLIENTES', m.cliente_id);
  return upsertSearchIndex_('MOTO', id, (c && c.sede_origen_id) || GMS.DEFAULT_SEDE_ID, m.placa, (m.marca || '') + ' ' + (m.linea_modelo || ''), [m.moto_id, m.placa, m.marca, m.linea_modelo, c && c.nombre_completo].join(' '), 9, ctx);
}

function upsertSearchIndexForOrder_(id, ctx) {
  var o = dbFindById_('ORDENES', id);
  if (!o) return;
  var c = dbFindById_('CLIENTES', o.cliente_id), m = dbFindById_('MOTOS', o.moto_id);
  return upsertSearchIndex_('ORDEN', id, o.sede_id, o.numero_orden, m && m.placa, [o.numero_orden, m && m.placa, c && c.nombre_completo, m && m.marca, m && m.linea_modelo].join(' '), 10, ctx);
}

function globalSearch_(p, ctx) {
  var q = normalizeSearch_(p.q);
  if (q.length < 2) return [];
  var rows = dbFilter_('BUSQUEDA_INDEX', function(x) {
    return x.sede_id === ctx.sedeId && x.estado === 'ACTIVO' && x.search_blob_norm.indexOf(q) >= 0;
  });
  rows.sort(function(a, b) {
    return asNumber_(b.prioridad) - asNumber_(a.prioridad);
  });
  return rows.slice(0, 20);
}

function rebuildSearchIndex_(ctx) {
  dbReadAll_('CLIENTES').forEach(function(x) {
    if (x.estado !== 'INACTIVO') upsertSearchIndexForClient_(x.cliente_id, ctx);
  });
  dbReadAll_('MOTOS').forEach(function(x) {
    if (x.estado !== 'INACTIVO') upsertSearchIndexForMoto_(x.moto_id, ctx);
  });
  dbReadAll_('ORDENES').forEach(function(x) {
    upsertSearchIndexForOrder_(x.orden_id, ctx);
  });
  return true;
}
