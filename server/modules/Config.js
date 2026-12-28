function getConfig_(grupo, clave, sedeId, defaultValue) {
  var sid = sedeId || GMS.DEFAULT_SEDE_ID, key = cacheVKey_('config', (sid || 'GLOBAL') + ':' + grupo + ':' + clave), c = cacheGet_('config', key);
  if (c !== null) return c;
  var rows = dbFilter_('CONFIG', function(r) {
    return r.estado !== 'INACTIVO' && r.grupo === grupo && r.clave === clave && (r.scope === 'GLOBAL' || r.sede_id === sid);
  });
  rows.sort(function(a, b) {
    return a.scope === 'SEDE' ? -1 : 1;
  });
  var val = rows.length ? parseConfigValue_(rows[0].valor, rows[0].tipo_dato) : defaultValue;
  cachePut_('config', key, val, 600);
  return val;
}

function parseConfigValue_(v, t) {
  if (t === 'BOOLEAN') return asBool_(v);
  if (t === 'INTEGER' || t === 'NUMBER' || t === 'MONEY') return asNumber_(v, 0);
  if (t === 'JSON') return parseJson_(v, {
  });
  return v;
}

function setConfig_(grupo, clave, valor, tipo, scope, sedeId, ctx) {
  var row = dbFindOne_('CONFIG', function(r) {
    return r.grupo === grupo && r.clave === clave && r.scope === (scope || 'GLOBAL') && String(r.sede_id || '') === String(sedeId || '');
  });
  var payload = {
    scope: scope || 'GLOBAL',
    sede_id: sedeId || '',
    grupo: grupo,
    clave: clave,
    valor: typeof valor === 'object' ? JSON.stringify(valor) : String(valor),
    tipo_dato: tipo || 'STRING',
    descripcion: '',
    editable_ui: true,
    sensible: false,
    estado: 'ACTIVO'
  };
  var out = row ? dbUpdateById_('CONFIG', row.config_id, payload, ctx, row.version) : dbInsert_('CONFIG', Object.assign({
    config_id: uuid_('CFG')
  }, payload), ctx);
  cacheBump_('config');
  audit_('CONFIG', 'UPDATE', 'CONFIG', out.config_id, 'Configuración actualizada', row, out, ctx);
  return out;
}

function listConfig_(ctx) {
  requirePermission_(ctx, 'CONFIG', 'VIEW');
  return dbList_('CONFIG', {
    page: 1,
    pageSize: 100
  });
}

function updateConfigAction_(payload, ctx) {
  requirePermission_(ctx, 'CONFIG', 'EDIT');
  requireFields_(payload, ['grupo', 'clave', 'valor']);
  return setConfig_(payload.grupo, payload.clave, payload.valor, payload.tipo_dato, payload.scope, payload.sede_id, ctx);
}
