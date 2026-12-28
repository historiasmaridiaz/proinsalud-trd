function getQuality_(p) {
  requireFields_(p, ['orden_id']);
  var rounds = dbFilter_('CALIDAD', function(x) {
    return x.orden_id === p.orden_id;
  }).sort(function(a, b) {
    return asNumber_(a.ronda_numero) - asNumber_(b.ronda_numero);
  });
  var current = rounds.length ? rounds[rounds.length - 1] : null;
  return {
    rondas: rounds,
    actual: current,
    items: current ? dbFilter_('CALIDAD_ITEMS', function(x) {
      return x.calidad_id === current.calidad_id;
    }) : [],
    checklist: activeChecklist_('CALIDAD')
  };
}

function saveQuality_(p, ctx) {
  requireFields_(p, ['orden_id']);
  var q = getQuality_({
    orden_id: p.orden_id
  }), cur = q.actual;
  if (!cur || cur.estado === 'COMPLETADA') {
    cur = dbInsert_('CALIDAD', {
      calidad_id: uuid_('CAL'),
      orden_id: p.orden_id,
      checklist_version: '1',
      inspector_usuario_id: ctx.usuarioId,
      resultado: 'PENDIENTE',
      motivo_correccion: '',
      ronda_numero: q.rondas.length + 1,
      iniciada_at: now_(),
      estado: 'EN_PROCESO'
    }, ctx);
  }
  if (p.items) {
    var existing = dbFilter_('CALIDAD_ITEMS', function(x) {
      return x.calidad_id === cur.calidad_id;
    });
    p.items.forEach(function(r) {
      var ex = existing.find(function(x) {
        return x.checklist_item_id === r.checklist_item_id;
      }), obj = {
        calidad_id: cur.calidad_id,
        checklist_item_id: r.checklist_item_id,
        respuesta: r.respuesta,
        observacion: r.observacion || '',
        adjunto_id: r.adjunto_id || ''
      };
      if (ex) dbUpdateById_('CALIDAD_ITEMS', ex.calidad_item_resp_id, obj, ctx);
      else dbInsert_('CALIDAD_ITEMS', Object.assign({
        calidad_item_resp_id: uuid_('CRI')
      }, obj), ctx);
    });
  }
  return getQuality_({
    orden_id: p.orden_id
  });
}

function completeQuality_(p, ctx) {
  var q = saveQuality_(p, ctx), cur = q.actual || q.rondas[q.rondas.length - 1];
  assertEnum_(p.resultado, ['APROBADO', 'REQUIERE_CORRECCION'], 'resultado');
  if (p.resultado === 'REQUIERE_CORRECCION' && !p.motivo_correccion) throw appError_('VALIDATION', 'QC_REASON_REQUIRED', 'Indica el motivo de la corrección.');
  cur = dbUpdateById_('CALIDAD', cur.calidad_id, {
    resultado: p.resultado,
    motivo_correccion: p.motivo_correccion || '',
    finalizada_at: now_(),
    estado: 'COMPLETADA'
  }, ctx);
  var o = dbFindById_('ORDENES', p.orden_id);
  if (p.resultado === 'APROBADO') {
    var activeProc = dbFindOne_('PROCESO', function(x) {
      return x.orden_id === o.orden_id && x.estado === 'ACTIVA';
    });
    if (activeProc) dbUpdateById_('PROCESO', activeProc.proceso_id, {
      fin_at: now_(),
      duracion_bruta_min: Math.round((Date.now() - new Date(activeProc.inicio_at).getTime()) / 60000),
      duracion_productiva_min: Math.max(0, Math.round((Date.now() - new Date(activeProc.inicio_at).getTime()) / 60000) - asNumber_(activeProc.pausa_min, 0)),
      finalizado_por: ctx.usuarioId,
      estado: 'COMPLETADA'
    }, ctx);
    consumeOrderInventory_(o.orden_id, ctx);
    o = dbFindById_('ORDENES', o.orden_id);
    dbUpdateById_('ORDENES', o.orden_id, {
      etapa_actual: 'LISTA_ENTREGA',
      estado_orden: 'LISTA_ENTREGA',
      completed_at: now_()
    }, ctx, o.version);
  } else if (p.etapa_retorno) changeOrderStage_({
    orden_id: o.orden_id,
    etapa: p.etapa_retorno,
    correction: true
  }, ctx);
  audit_('QUALITY', p.resultado === 'APROBADO' ? 'APPROVE' : 'REJECT', 'ORDEN', o.orden_id, 'Control de calidad ' + p.resultado, null, cur, ctx);
  return cur;
}
