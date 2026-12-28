function servicePrice_(serviceId, catId, at) {
  var d = at ? new Date(at) : now_(), rows = dbFilter_('SERVICIO_PRECIOS', function(r) {
    return r.servicio_id === serviceId && asBool_(r.activo) && (!r.categoria_cilindrada_id || r.categoria_cilindrada_id === catId) && (!r.fecha_desde || new Date(r.fecha_desde) <= d) && (!r.fecha_hasta || new Date(r.fecha_hasta) >= d);
  });
  rows.sort(function(a, b) {
    return new Date(b.fecha_desde || 0) - new Date(a.fecha_desde || 0);
  });
  if (rows.length) return money_(rows[0].precio);
  var s = dbFindById_('SERVICIOS', serviceId);
  return s ? money_(s.precio_base) : 0;
}

function listServices_(p) {
  var out = dbList_('SERVICIOS', {
    page: p.page || 1,
    pageSize: p.pageSize || 50,
    search: p.search,
    filters: {
      estado: p.publicOnly ? 'ACTIVO' : (p.estado || '')
    }
  });
  if (p.publicOnly) out.items = out.items.filter(function(s) {
    return asBool_(s.visible_publico);
  });
  out.items = out.items.map(function(s) {
    s.precios = dbFilter_('SERVICIO_PRECIOS', function(x) {
      return x.servicio_id === s.servicio_id && asBool_(x.activo);
    });
    return s;
  });
  return out;
}

function getService_(p) {
  requireFields_(p, ['servicio_id']);
  var s = dbFindById_('SERVICIOS', p.servicio_id);
  if (!s) throw appError_('NOT_FOUND', 'SERVICE_NOT_FOUND', 'Servicio no encontrado.');
  var inputs = dbFilter_('SERVICIO_INSUMOS', function(x) {
    return x.servicio_id === s.servicio_id && asBool_(x.activo);
  });
  var productMap = {};
  dbFindManyByIds_('PRODUCTOS', inputs.map(function(row) {
    return row.producto_id;
  })).forEach(function(row) {
    productMap[row.producto_id] = row;
  });

  return {
    servicio: s,
    precios: dbFilter_('SERVICIO_PRECIOS', function(x) {
      return x.servicio_id === s.servicio_id;
    }),
    etapas: dbFilter_('SERVICIO_ETAPAS', function(x) {
      return x.servicio_id === s.servicio_id && asBool_(x.activo);
    }),
    insumos: inputs.map(function(row) {
      var product = productMap[row.producto_id] || {};
      return Object.assign({}, row, {
        producto_nombre: product.nombre || row.producto_id,
        producto_unidad: product.unidad_base || row.unidad || '',
        producto_costo_promedio: asNumber_(product.costo_promedio_cache, 0)
      });
    }),
    componentes: dbFilter_('SERVICIO_COMPONENTES', function(x) {
      return x.paquete_servicio_id === s.servicio_id && asBool_(x.activo);
    })
  };
}

function createService_(p, ctx) {
  requireFields_(p, ['codigo', 'nombre', 'tipo']);
  if (dbFindOne_('SERVICIOS', function(s) {
    return s.codigo === p.codigo;
  })) throw appError_('CONFLICT', 'SERVICE_DUPLICATE_CODE', 'Ya existe un servicio con ese código.');
  var s = dbInsert_('SERVICIOS', Object.assign({
    servicio_id: uuid_('SRV'),
    estado: 'ACTIVO',
    visible_publico: true,
    requiere_inspeccion: false,
    requiere_calidad: false,
    orden_visual: 99
  }, p), ctx);
  cacheBump_('services');
  audit_('SERVICES', 'CREATE', 'SERVICIO', s.servicio_id, 'Servicio creado', null, s, ctx);
  return s;
}

function updateService_(p, ctx) {
  requireFields_(p, ['servicio_id']);
  var b = dbFindById_('SERVICIOS', p.servicio_id);
  if (!b) throw appError_('NOT_FOUND', 'SERVICE_NOT_FOUND', 'Servicio no encontrado.');
  var patch = Object.assign({
  }, p);
  delete patch.servicio_id;
  var s = dbUpdateById_('SERVICIOS', p.servicio_id, patch, ctx, p.version);
  cacheBump_('services');
  audit_('SERVICES', 'UPDATE', 'SERVICIO', s.servicio_id, 'Servicio actualizado', b, s, ctx);
  return s;
}

function changeServicePrice_(p, ctx) {
  requireFields_(p, ['servicio_id', 'precio']);
  var price = assertPositive_(p.precio, 'precio', true), now = now_(), startDate = p.fecha_desde ? assertDate_(p.fecha_desde) : now,
  active = dbFilter_('SERVICIO_PRECIOS', function(r) {
    return r.servicio_id === p.servicio_id && String(r.categoria_cilindrada_id || '') === String(p.categoria_cilindrada_id || '') && asBool_(r.activo) && !r.fecha_hasta;
  });
  active.forEach(function(r) {
    dbUpdateById_('SERVICIO_PRECIOS', r.servicio_precio_id, {
      fecha_hasta: new Date(startDate.getTime() - 1000),
      activo: false
    }, ctx, r.version);
  });
  var n = dbInsert_('SERVICIO_PRECIOS', {
    servicio_precio_id: uuid_('SPR'),
    servicio_id: p.servicio_id,
    categoria_cilindrada_id: p.categoria_cilindrada_id || '',
    precio: price,
    fecha_desde: startDate,
    fecha_hasta: '',
    activo: true
  }, ctx);
  cacheBump_('services');
  audit_('SERVICES', 'PRICE_CHANGE', 'SERVICIO', p.servicio_id, 'Precio actualizado', active, n, ctx, 'WARN');
  return n;
}

function setServiceStages_(p, ctx) {
  requireFields_(p, ['servicio_id', 'etapas']);
  dbFilter_('SERVICIO_ETAPAS', function(x) {
    return x.servicio_id === p.servicio_id && asBool_(x.activo);
  }).forEach(function(x) {
    dbUpdateById_('SERVICIO_ETAPAS', x.servicio_etapa_id, {
      activo: false
    }, ctx);
  });
  var rows = (p.etapas || []).map(function(x, i) {
    return {
      servicio_etapa_id: uuid_('SET'),
      servicio_id: p.servicio_id,
      etapa_codigo: x.etapa_codigo,
      zona_id: x.zona_id || '',
      duracion_min: asNumber_(x.duracion_min, 0),
      orden: i + 1,
      obligatoria: x.obligatoria !== false,
      activo: true
    };
  });
  dbInsertMany_('SERVICIO_ETAPAS', rows, ctx);
  cacheBump_('services');
  return rows;
}

function setServiceInputs_(p, ctx) {
  requireFields_(p, ['servicio_id', 'insumos']);
  dbFilter_('SERVICIO_INSUMOS', function(x) {
    return x.servicio_id === p.servicio_id && asBool_(x.activo);
  }).forEach(function(x) {
    dbUpdateById_('SERVICIO_INSUMOS', x.servicio_insumo_id, {
      activo: false
    }, ctx, x.version);
  });
  var rows = (p.insumos || []).map(function(x) {
    return Object.assign({
      servicio_insumo_id: uuid_('SIN'),
      servicio_id: p.servicio_id,
      activo: true,
      descontar_automatico: false,
      factor_merma_pct: 0,
      peso_consumo: asNumber_(x.peso_consumo, 1) || 1
    }, x);
  });
  dbInsertMany_('SERVICIO_INSUMOS', rows, ctx);
  return rows;
}
