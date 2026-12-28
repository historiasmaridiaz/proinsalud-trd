function activeChecklist_(type) {
  return dbFilter_('CHECKLIST_ITEMS', function(x) {
    return x.tipo === type && asBool_(x.activo);
  }).sort(function(a, b) {
    return asNumber_(a.orden) - asNumber_(b.orden);
  });
}

function getInspection_(p) {
  requireFields_(p, ['orden_id']);
  var i = dbFindOne_('INSPECCIONES', function(x) {
    return x.orden_id === p.orden_id && x.estado !== 'ANULADA';
  });
  return {
    inspeccion: i,
    items: i ? dbFilter_('INSPECCION_ITEMS', function(x) {
      return x.inspeccion_id === i.inspeccion_id;
    }) : [],
    checklist: activeChecklist_('INSPECCION')
  };
}

function saveInspection_(p, ctx) {
  requireFields_(p, ['orden_id']);
  var o = dbFindById_('ORDENES', p.orden_id);
  if (!o) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  var i = dbFindOne_('INSPECCIONES', function(x) {
    return x.orden_id === o.orden_id && x.estado !== 'ANULADA';
  });
  if (!i) i = dbInsert_('INSPECCIONES', {
    inspeccion_id: uuid_('INSP'),
    orden_id: o.orden_id,
    cliente_id: o.cliente_id,
    moto_id: o.moto_id,
    checklist_version: '1',
    estado_general: p.estado_general || '',
    kilometraje: p.kilometraje || o.kilometraje_recepcion,
    nivel_combustible: p.nivel_combustible || '',
    observaciones: p.observaciones || '',
    aceptacion_requerida: p.aceptacion_requerida !== false,
    aceptado_cliente: false,
    inspector_usuario_id: ctx.usuarioId,
    iniciada_at: now_(),
    estado: 'EN_PROCESO'
  }, ctx);
  else i = dbUpdateById_('INSPECCIONES', i.inspeccion_id, {
    estado_general: p.estado_general,
    observaciones: p.observaciones,
    nivel_combustible: p.nivel_combustible
  }, ctx, p.version || i.version);
  if (p.items) {
    var existing = dbFilter_('INSPECCION_ITEMS', function(x) {
      return x.inspeccion_id === i.inspeccion_id;
    });
    p.items.forEach(function(r) {
      var ex = existing.find(function(x) {
        return x.checklist_item_id === r.checklist_item_id;
      });
      var obj = {
        inspeccion_id: i.inspeccion_id,
        checklist_item_id: r.checklist_item_id,
        respuesta: r.respuesta,
        valor_texto: r.valor_texto || '',
        severidad: r.severidad || '',
        observacion: r.observacion || '',
        adjunto_id: r.adjunto_id || ''
      };
      if (ex) dbUpdateById_('INSPECCION_ITEMS', ex.inspeccion_item_resp_id, obj, ctx);
      else dbInsert_('INSPECCION_ITEMS', Object.assign({
        inspeccion_item_resp_id: uuid_('IRI')
      }, obj), ctx);
    });
  }
  return getInspection_({
    orden_id: o.orden_id
  });
}

function completeInspection_(p, ctx) {
  var saved = saveInspection_(p, ctx), i = saved.inspeccion, required = activeChecklist_('INSPECCION').filter(function(x) {
    return asBool_(x.obligatorio);
  }), answers = dbFilter_('INSPECCION_ITEMS', function(x) {
    return x.inspeccion_id === i.inspeccion_id;
  });
  required.forEach(function(q) {
    if (!answers.some(function(a) {
      return a.checklist_item_id === q.checklist_item_id && a.respuesta !== '';
    })) throw appError_('VALIDATION', 'INSPECTION_INCOMPLETE', 'Completa todos los elementos obligatorios de la inspección.');
  });
  if (asBool_(i.aceptacion_requerida) && !asBool_(p.aceptado_cliente)) throw appError_('VALIDATION', 'INSPECTION_ACCEPTANCE_REQUIRED', 'Se requiere aceptación del cliente.');
  i = dbUpdateById_('INSPECCIONES', i.inspeccion_id, {
    aceptado_cliente: asBool_(p.aceptado_cliente),
    aceptante_nombre: p.aceptante_nombre || '',
    aceptante_documento: p.aceptante_documento || '',
    aceptado_at: asBool_(p.aceptado_cliente) ? now_() : '',
    finalizada_at: now_(),
    estado: 'COMPLETADA'
  }, ctx, i.version);
  var o = dbFindById_('ORDENES', p.orden_id);
  dbUpdateById_('ORDENES', o.orden_id, {
    etapa_actual: 'INSPECCION'
  }, ctx, o.version);
  return i;
}
