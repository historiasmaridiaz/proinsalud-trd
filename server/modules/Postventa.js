/**
 * GMS CONTROL v1.2.6-R20
 * Postventa y reactivación por WhatsApp.
 *
 * Este módulo es deliberadamente aislado:
 * - lee CLIENTES / MOTOS / ORDENES / ORDEN_DETALLE / MEMBRESIAS / ALIANZAS;
 * - escribe únicamente POSTVENTA y POSTVENTA_REGLAS, además de propiedades propias;
 * - NO modifica inventario, órdenes, membresías, alianzas, pagos ni gastos.
 */

var POSTVENTA_R20_PROPS_ = Object.freeze({
  START_AT: 'GMS_POSTVENTA_R20_START_AT',
  AUTO_SEND: 'GMS_POSTVENTA_AUTO_SEND',
  DAILY_HOUR: 'GMS_POSTVENTA_DAILY_HOUR',
  WA_PHONE_NUMBER_ID: 'GMS_WA_PHONE_NUMBER_ID',
  WA_ACCESS_TOKEN: 'GMS_WA_ACCESS_TOKEN',
  WA_GRAPH_VERSION: 'GMS_WA_GRAPH_VERSION'
});

function postventaSystemContext_() {
  return {
    isSystem: true,
    usuarioId: 'SYSTEM',
    sedeId: GMS.DEFAULT_SEDE_ID,
    requestId: 'POSTVENTA-' + Utilities.getUuid(),
    permissions: { '*:*': true }
  };
}

function postventaDate_(value) {
  if (!value) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  var d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function postventaIsoDate_(value) {
  var d = postventaDate_(value);
  return d ? Utilities.formatDate(d, GMS.TZ, 'yyyy-MM-dd') : '';
}

function postventaNormalizePhone_(value) {
  var digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.indexOf('00') === 0) digits = digits.slice(2);
  if (digits.length === 10 && digits.charAt(0) === '3') digits = '57' + digits;
  if (digits.length === 12 && digits.indexOf('57') === 0) return digits;
  if (digits.length >= 10 && digits.length <= 15) return digits;
  return '';
}

function postventaFirstName_(name) {
  var clean = String(name || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'Hola';
  var first = clean.split(' ')[0];
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

function postventaSafeText_(value, fallback) {
  var text = String(value == null ? '' : value).trim();
  return text || (fallback || '');
}

function postventaScheduleAt_(baseDate, daysAfter, hour) {
  var base = postventaDate_(baseDate) || now_();
  var ymd = Utilities.formatDate(base, GMS.TZ, 'yyyy-MM-dd');
  var noon = new Date(ymd + 'T12:00:00-05:00');
  var moved = new Date(noon.getTime() + Math.max(0, Number(daysAfter || 0)) * 86400000);
  var targetYmd = Utilities.formatDate(moved, GMS.TZ, 'yyyy-MM-dd');
  var hh = String(Math.max(0, Math.min(23, Number(hour || 10)))).padStart(2, '0');
  return new Date(targetYmd + 'T' + hh + ':00:00-05:00');
}

function postventaReplaceVars_(template, vars) {
  var text = String(template || '');
  Object.keys(vars || {}).forEach(function(key) {
    var rx = new RegExp('\\{' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\}', 'g');
    text = text.replace(rx, String(vars[key] == null ? '' : vars[key]));
  });
  return text.replace(/\s{2,}/g, ' ').trim();
}

function postventaManualUrl_(phone, message) {
  var normalized = postventaNormalizePhone_(phone);
  if (!normalized) return '';
  return 'https://wa.me/' + normalized + '?text=' + encodeURIComponent(String(message || ''));
}

function postventaRuleRows_() {
  return dbReadAll_('POSTVENTA_REGLAS').filter(function(row) {
    return asBool_(row.activo) !== false;
  }).sort(function(a, b) {
    return Number(a.orden || 0) - Number(b.orden || 0) || Number(a.dias_despues || 0) - Number(b.dias_despues || 0);
  });
}

function postventaContextMaps_() {
  var clients = {}, motos = {}, plans = {}, alliances = {}, membershipsByClient = {}, allianceLinksByClient = {};

  dbReadAll_('CLIENTES').forEach(function(row) { clients[row.cliente_id] = row; });
  dbReadAll_('MOTOS').forEach(function(row) { motos[row.moto_id] = row; });
  dbReadAll_('PLANES_MEMBRESIA').forEach(function(row) { plans[row.plan_id] = row; });
  dbReadAll_('ALIANZAS').forEach(function(row) { alliances[row.alianza_id] = row; });

  dbReadAll_('MEMBRESIAS').forEach(function(row) {
    if (!row.cliente_id) return;
    if (!membershipsByClient[row.cliente_id]) membershipsByClient[row.cliente_id] = [];
    membershipsByClient[row.cliente_id].push(row);
  });

  dbReadAll_('CLIENTE_ALIANZAS').forEach(function(row) {
    if (!row.cliente_id) return;
    if (!allianceLinksByClient[row.cliente_id]) allianceLinksByClient[row.cliente_id] = [];
    allianceLinksByClient[row.cliente_id].push(row);
  });

  return {
    clients: clients,
    motos: motos,
    plans: plans,
    alliances: alliances,
    membershipsByClient: membershipsByClient,
    allianceLinksByClient: allianceLinksByClient
  };
}

function postventaActiveMembership_(clientId, maps, atDate) {
  var nowDate = postventaDate_(atDate) || now_();
  var rows = (maps.membershipsByClient[clientId] || []).filter(function(m) {
    if (['CANCELADA', 'VENCIDA'].indexOf(String(m.estado || '').toUpperCase()) >= 0) return false;
    var end = postventaDate_(m.fecha_vencimiento);
    return !end || end.getTime() >= nowDate.getTime();
  }).sort(function(a, b) {
    return Number(b.servicios_disponibles_cache || 0) - Number(a.servicios_disponibles_cache || 0);
  });
  return rows[0] || null;
}

function postventaActiveAlliance_(clientId, maps, atDate) {
  var nowDate = postventaDate_(atDate) || now_();
  var rows = (maps.allianceLinksByClient[clientId] || []).filter(function(link) {
    if (String(link.estado || '').toUpperCase() !== 'ACTIVO') return false;
    var end = postventaDate_(link.fecha_fin);
    if (end && end.getTime() < nowDate.getTime()) return false;
    var alliance = maps.alliances[link.alianza_id];
    return alliance && String(alliance.estado || '').toUpperCase() === 'ACTIVO';
  });
  if (!rows.length) return null;
  return maps.alliances[rows[0].alianza_id] || null;
}

function postventaOrderServiceSummary_(orderId, detailByOrder) {
  var items = (detailByOrder[orderId] || []).filter(function(row) {
    return String(row.estado || '').toUpperCase() !== 'ANULADO';
  }).map(function(row) {
    return postventaSafeText_(row.descripcion_snapshot, 'Servicio');
  });
  return items.length ? items.slice(0, 3).join(' + ') : 'tu servicio';
}

function postventaMotoLabel_(moto) {
  if (!moto) return 'moto';
  var label = [moto.marca, moto.linea_modelo].filter(Boolean).join(' ').trim();
  return label || moto.placa || 'moto';
}

function postventaBuildContext_(order, rule, maps, detailByOrder) {
  var client = maps.clients[order.cliente_id] || {};
  var moto = maps.motos[order.moto_id] || {};
  var baseDate = postventaDate_(order.completed_at) || postventaDate_(order.delivered_at) || postventaDate_(order.fecha_orden) || now_();
  var membership = postventaActiveMembership_(order.cliente_id, maps, baseDate);
  var alliance = membership ? null : postventaActiveAlliance_(order.cliente_id, maps, baseDate);
  var plan = membership ? (maps.plans[membership.plan_id] || {}) : {};

  var type = membership ? 'MEMBRESIA' : (alliance ? 'ALIANZA' : 'SERVICIO');
  var service = postventaOrderServiceSummary_(order.orden_id, detailByOrder);
  var parsedUses = Number(membership ? membership.servicios_disponibles_cache : 0);
  var uses = Number.isFinite(parsedUses) ? Math.max(0, parsedUses) : '';

  var vars = {
    nombre: postventaFirstName_(client.nombre_completo),
    servicio: service,
    moto: postventaMotoLabel_(moto),
    plan: postventaSafeText_(plan.nombre, 'tu membresía'),
    usos: uses === '' ? 'por confirmar' : String(uses),
    alianza: postventaSafeText_(alliance && alliance.nombre, 'tu alianza'),
    dias: String(Math.max(0, Number(rule.dias_despues || 0)))
  };

  var source = rule.mensaje_base || '';
  if (type === 'MEMBRESIA' && rule.mensaje_membresia) source = rule.mensaje_membresia;
  if (type === 'ALIANZA' && rule.mensaje_alianza) source = rule.mensaje_alianza;

  return {
    client: client,
    moto: moto,
    membership: membership,
    alliance: alliance,
    plan: plan,
    type: type,
    baseDate: baseDate,
    service: service,
    uses: uses,
    vars: vars,
    message: postventaReplaceVars_(source, vars),
    phone: postventaNormalizePhone_(client.whatsapp || client.celular)
  };
}

function postventaExistingKeyMap_() {
  var map = {};
  dbReadAll_('POSTVENTA').forEach(function(row) {
    map[String(row.orden_id || '') + '|' + String(row.regla_id || '')] = row;
  });
  return map;
}

function postventaHasNewerCompletedOrder_(clientId, baseDate, orders) {
  if (!clientId || !baseDate) return false;
  var baseMs = baseDate.getTime();
  return (orders || []).some(function(order) {
    if (order.cliente_id !== clientId || String(order.estado_orden || '').toUpperCase() === 'CANCELADA') return false;
    var d = postventaDate_(order.completed_at) || postventaDate_(order.delivered_at);
    return d && d.getTime() > baseMs;
  });
}

function generatePostSales_(p, ctx) {
  p = p || {};
  var rules = postventaRuleRows_();
  if (!rules.length) return { created: 0, reviewed: 0, skipped: 0, message: 'No hay reglas de postventa activas.' };

  var props = PropertiesService.getScriptProperties();
  var startAt = postventaDate_(props.getProperty(POSTVENTA_R20_PROPS_.START_AT));
  var includeBeforeStart = asBool_(p.includeBeforeStart);
  var hour = Math.max(0, Math.min(23, Number(props.getProperty(POSTVENTA_R20_PROPS_.DAILY_HOUR) || 10)));
  var maxDays = rules.reduce(function(max, row) { return Math.max(max, Number(row.dias_despues || 0)); }, 0);
  var daysBack = Math.max(maxDays + 7, Number(p.daysBack || 0), 30);
  var cutoff = new Date(now_().getTime() - daysBack * 86400000);

  var orders = dbReadAll_('ORDENES').filter(function(order) {
    if (order.sede_id && order.sede_id !== ctx.sedeId) return false;
    if (String(order.estado_orden || '').toUpperCase() === 'CANCELADA') return false;
    var base = postventaDate_(order.completed_at) || postventaDate_(order.delivered_at);
    if (!base || base.getTime() < cutoff.getTime()) return false;
    if (!includeBeforeStart && startAt && base.getTime() < startAt.getTime()) return false;
    return !!order.cliente_id;
  });

  var detailByOrder = {};
  dbReadAll_('ORDEN_DETALLE').forEach(function(row) {
    if (!detailByOrder[row.orden_id]) detailByOrder[row.orden_id] = [];
    detailByOrder[row.orden_id].push(row);
  });

  var saleByOrder = {};
  dbReadAll_('VENTAS').forEach(function(row) {
    if (row.orden_id && String(row.estado_venta || '').toUpperCase() !== 'ANULADA') saleByOrder[row.orden_id] = row;
  });

  var maps = postventaContextMaps_();
  var existing = postventaExistingKeyMap_();
  var created = 0, reviewed = 0, skipped = 0;

  orders.forEach(function(order) {
    rules.forEach(function(rule) {
      reviewed += 1;
      var key = order.orden_id + '|' + rule.postventa_regla_id;
      if (existing[key]) { skipped += 1; return; }

      var context = postventaBuildContext_(order, rule, maps, detailByOrder);
      if (!context.client || String(context.client.estado || '').toUpperCase() !== 'ACTIVO') { skipped += 1; return; }
      if (!context.phone) { skipped += 1; return; }

      var sale = saleByOrder[order.orden_id] || {};
      var schedule = postventaScheduleAt_(context.baseDate, rule.dias_despues, hour);
      var state = schedule.getTime() <= now_().getTime() ? 'LISTO' : 'PENDIENTE';

      var row = dbInsert_('POSTVENTA', {
        postventa_id: uuid_('PST'),
        sede_id: ctx.sedeId,
        cliente_id: order.cliente_id,
        orden_id: order.orden_id,
        venta_id: sale.venta_id || '',
        moto_id: order.moto_id || '',
        regla_id: rule.postventa_regla_id,
        tipo_contexto: context.type,
        servicio_resumen: context.service,
        cliente_nombre_snapshot: context.client.nombre_completo || '',
        whatsapp_snapshot: context.phone,
        moto_snapshot: postventaMotoLabel_(context.moto),
        alianza_snapshot: context.alliance ? (context.alliance.nombre || '') : '',
        membresia_snapshot: context.plan ? (context.plan.nombre || '') : '',
        usos_disponibles_snapshot: context.uses,
        fecha_base: context.baseDate,
        programada_at: schedule,
        mensaje: context.message,
        estado: state,
        canal: 'WHATSAPP',
        intento_count: 0,
        ultimo_intento_at: '',
        enviado_at: '',
        meta_message_id: '',
        error_ultimo: '',
        respondido_at: '',
        respuesta_nota: '',
        omitido_at: '',
        omitido_motivo: '',
        cancelado_at: '',
        cancelacion_motivo: ''
      }, ctx);
      existing[key] = row;
      created += 1;
    });
  });

  cacheBump_('postventa');
  return { created: created, reviewed: reviewed, skipped: skipped, ordersReviewed: orders.length };
}

function refreshPostSalesStates_(ctx) {
  var now = now_();
  var orders = dbReadAll_('ORDENES');
  var orderMap = {}, lastCompleted = {};
  orders.forEach(function(row) { orderMap[row.orden_id] = row; if(String(row.estado_orden||'').toUpperCase()!=='CANCELADA'){var d=postventaDate_(row.completed_at)||postventaDate_(row.delivered_at);if(d)lastCompleted[row.cliente_id]=Math.max(lastCompleted[row.cliente_id]||0,d.getTime());} });
  var clientMap = {};
  dbReadAll_('CLIENTES').forEach(function(row) { clientMap[row.cliente_id] = row; });
  var changed = 0;

  dbReadAll_('POSTVENTA').forEach(function(row) {
    var state = String(row.estado || '').toUpperCase();
    if (['ENVIADO', 'RESPONDIDO', 'OMITIDO', 'CANCELADO'].indexOf(state) >= 0) return;

    var order = orderMap[row.orden_id];
    var client = clientMap[row.cliente_id];
    var patch = null;

    if (!order || String(order.estado_orden || '').toUpperCase() === 'CANCELADA') {
      patch = { estado: 'CANCELADO', cancelado_at: now, cancelacion_motivo: 'Orden eliminada o cancelada.' };
    } else if (!client || String(client.estado || '').toUpperCase() !== 'ACTIVO') {
      patch = { estado: 'CANCELADO', cancelado_at: now, cancelacion_motivo: 'Cliente inactivo o no disponible.' };
    } else {
      var base = postventaDate_(row.fecha_base);
      if (base && (lastCompleted[row.cliente_id]||0)>base.getTime()) {
        patch = { estado: 'CANCELADO', cancelado_at: now, cancelacion_motivo: 'El cliente regresó antes de este seguimiento.' };
      } else {
        var scheduled = postventaDate_(row.programada_at);
        if (scheduled && scheduled.getTime() <= now.getTime() && state === 'PENDIENTE') patch = { estado: 'LISTO' };
      }
    }

    if (patch) {
      try {
        dbUpdateById_('POSTVENTA', row.postventa_id, patch, ctx, row.version);
        changed += 1;
      } catch (ignore) {}
    }
  });

  if (changed) cacheBump_('postventa');
  return changed;
}

function postventaMetaConfig_() {
  var p = PropertiesService.getScriptProperties();
  return {
    autoSend: GMS_WEB_WA_SEND_ENABLED && p.getProperty(POSTVENTA_R20_PROPS_.AUTO_SEND) === 'true',
    sendEnabled: GMS_WEB_WA_SEND_ENABLED,
    dailyHour: Math.max(0, Math.min(23, Number(p.getProperty(POSTVENTA_R20_PROPS_.DAILY_HOUR) || 10))),
    phoneNumberId: GMS_WEB_WA_CONFIG.provider==='ycloud' ? (GMS_WEB_WA_CONFIG.phoneNumberId||'') : (GMS_WEB_WA_CONFIG.phoneNumberId || p.getProperty(POSTVENTA_R20_PROPS_.WA_PHONE_NUMBER_ID) || ''),
    token: GMS_WEB_WA_CONFIG.provider==='ycloud' ? (GMS_WEB_WA_CONFIG.token||'') : (GMS_WEB_WA_CONFIG.token || p.getProperty(POSTVENTA_R20_PROPS_.WA_ACCESS_TOKEN) || ''),
    graphVersion: GMS_WEB_WA_CONFIG.graphVersion || p.getProperty(POSTVENTA_R20_PROPS_.WA_GRAPH_VERSION) || 'v26.0'
  };
}

function getPostventaConfig_(p, ctx) {
  var c = postventaMetaConfig_();
  return {
    autoSend: PropertiesService.getScriptProperties().getProperty(POSTVENTA_R20_PROPS_.AUTO_SEND)==='true',
    envConfigured: !!GMS_WEB_WA_CONFIG.token,
    sendEnabled: c.sendEnabled,
    dailyHour: c.dailyHour,
    provider: GMS_WEB_WA_CONFIG.provider || 'meta',
    phoneNumberId: c.phoneNumberId,
    graphVersion: c.graphVersion,
    tokenConfigured: !!c.token,
    apiReady: !!(c.phoneNumberId && c.token),
    triggerInstalled: ScriptApp.getProjectTriggers().some(function(t) { return t.getHandlerFunction() === 'gmsPostventaDailyTrigger_'; })
  };
}

function ensurePostventaTrigger_(hour) {
  hour = Math.max(0, Math.min(23, Number(hour || 10)));
  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    if (trigger.getHandlerFunction() === 'gmsPostventaDailyTrigger_') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('gmsPostventaDailyTrigger_').timeBased().everyDays(1).atHour(hour).create();
  return true;
}

function savePostventaConfig_(p, ctx) {
  requireAdminPermanentDeletion_(ctx);
  p = p || {};
  var props = PropertiesService.getScriptProperties();
  var graphVersion = postventaSafeText_(p.graphVersion, 'v26.0');
  if (graphVersion.charAt(0).toLowerCase() !== 'v') graphVersion = 'v' + graphVersion;
  var dailyHour = Math.max(0, Math.min(23, Number(p.dailyHour == null ? 10 : p.dailyHour)));

  var updates = {};
  updates[POSTVENTA_R20_PROPS_.AUTO_SEND] = asBool_(p.autoSend) ? 'true' : 'false';
  updates[POSTVENTA_R20_PROPS_.DAILY_HOUR] = String(dailyHour);
  if (GMS_WEB_WA_CONFIG.provider!=='ycloud') {
  updates[POSTVENTA_R20_PROPS_.WA_PHONE_NUMBER_ID] = String(p.phoneNumberId || '').replace(/\D/g, '');
  updates[POSTVENTA_R20_PROPS_.WA_GRAPH_VERSION] = graphVersion;
  if (p.accessToken) updates[POSTVENTA_R20_PROPS_.WA_ACCESS_TOKEN] = String(p.accessToken).trim();
  if (asBool_(p.clearToken)) props.deleteProperty(POSTVENTA_R20_PROPS_.WA_ACCESS_TOKEN);
  }
  props.setProperties(updates);
  ensurePostventaTrigger_(dailyHour);

  audit_('NOTIFICATIONS', 'POSTVENTA_CONFIG', 'POSTVENTA', 'CONFIG', 'Configuración de Postventa actualizada', null, {
    autoSend: updates[POSTVENTA_R20_PROPS_.AUTO_SEND],
    dailyHour: dailyHour,
    phoneNumberIdConfigured: !!updates[POSTVENTA_R20_PROPS_.WA_PHONE_NUMBER_ID],
    graphVersion: graphVersion,
    tokenChanged: !!p.accessToken || asBool_(p.clearToken)
  }, ctx, 'WARN');

  return getPostventaConfig_({}, ctx);
}

async function testPostventaConnection_(p, ctx) {
  requireAdminPermanentDeletion_(ctx);
  var c = postventaMetaConfig_();
  if (!c.phoneNumberId || !c.token) throw appError_('VALIDATION', 'POSTVENTA_WA_CONFIG', 'Configura Phone Number ID y Access Token antes de probar la conexión.');
  var url = 'https://graph.facebook.com/' + encodeURIComponent(c.graphVersion) + '/' + encodeURIComponent(c.phoneNumberId) + '?fields=display_phone_number,verified_name';
  var response = await UrlFetchApp.fetch(url, {
    method: 'get',
    headers: { Authorization: 'Bearer ' + c.token },
    muteHttpExceptions: true
  });
  var code = response.getResponseCode();
  var bodyText = response.getContentText();
  var body = {};
  try { body = JSON.parse(bodyText || '{}'); } catch (ignore) { body = { raw: bodyText }; }
  if (code < 200 || code >= 300) throw appError_('EXTERNAL', 'POSTVENTA_WA_CONNECTION', 'Meta no aceptó la conexión. Revisa token, Phone Number ID y versión de Graph API.');
  return {
    success: true,
    displayPhoneNumber: body.display_phone_number || '',
    verifiedName: body.verified_name || '',
    graphVersion: c.graphVersion
  };
}

function listPostventaRules_(p, ctx) {
  var rows = dbReadAll_('POSTVENTA_REGLAS').sort(function(a, b) { return Number(a.orden || 0) - Number(b.orden || 0); });
  return { items: rows, total: rows.length };
}

function savePostventaRule_(p, ctx) {
  requireFields_(p, ['nombre', 'dias_despues', 'mensaje_base']);
  var id = p.postventa_regla_id || '';
  var patch = {
    codigo: postventaSafeText_(p.codigo, id ? '' : 'POST_' + String(Number(p.dias_despues || 0))),
    nombre: cleanText_(p.nombre),
    dias_despues: Math.max(0, Number(p.dias_despues || 0)),
    objetivo: postventaSafeText_(p.objetivo, 'SEGUIMIENTO').toUpperCase(),
    mensaje_base: String(p.mensaje_base || '').trim(),
    mensaje_membresia: String(p.mensaje_membresia || '').trim(),
    mensaje_alianza: String(p.mensaje_alianza || '').trim(),
    meta_template_base: String(p.meta_template_base || '').trim(),
    meta_template_membresia: String(p.meta_template_membresia || '').trim(),
    meta_template_alianza: String(p.meta_template_alianza || '').trim(),
    idioma_meta: postventaSafeText_(p.idioma_meta, 'es_CO'),
    auto_envio: asBool_(p.auto_envio),
    orden: Math.max(1, Number(p.orden || 90)),
    activo: p.activo === undefined ? true : asBool_(p.activo)
  };

  var result;
  if (id) {
    var current = dbFindById_('POSTVENTA_REGLAS', id);
    if (!current) throw appError_('NOT_FOUND', 'POSTVENTA_RULE_NOT_FOUND', 'Regla de postventa no encontrada.');
    result = dbUpdateById_('POSTVENTA_REGLAS', id, patch, ctx, p.version || current.version);
  } else {
    patch.postventa_regla_id = uuid_('PVR');
    result = dbInsert_('POSTVENTA_REGLAS', patch, ctx);
  }
  cacheBump_('postventa');
  return result;
}

function postventaRuleMap_() {
  var map = {};
  dbReadAll_('POSTVENTA_REGLAS').forEach(function(row) { map[row.postventa_regla_id] = row; });
  return map;
}

function postventaClientMap_() {
  var map = {};
  dbReadAll_('CLIENTES').forEach(function(row) { map[row.cliente_id] = row; });
  return map;
}

function postventaCanAutoSend_(row, rule, client, config) {
  if (!row || !rule || !client || !config) return false;
  if (!config.autoSend || !config.phoneNumberId || !config.token) return false;
  if (String(row.estado||'').toUpperCase()!=='LISTO') return false;
  if (!asBool_(rule.auto_envio) || !asBool_(rule.activo) || row.error_ultimo || PropertiesService.getScriptProperties().getProperty('WA_ATTEMPT:'+row.postventa_id)) return false;
  if (!asBool_(client.marketing_opt_in)) return false;
  if (PropertiesService.getScriptProperties().getProperty('WA_OPTOUT:'+postventaNormalizePhone_(row.whatsapp_snapshot||client.whatsapp||client.celular))) return false;
  if (!GMS_WEB_WA_ALLOWED_PHONE(postventaNormalizePhone_(row.whatsapp_snapshot || client.whatsapp || client.celular))) return false;
  return !!postventaTemplateForCase_(row, rule);
}

function postventaTemplateForCase_(row, rule) {
  var type = String(row.tipo_contexto || 'SERVICIO').toUpperCase();
  if (type === 'MEMBRESIA') return String(rule.meta_template_membresia || '').trim();
  if (type === 'ALIANZA') return String(rule.meta_template_alianza || '').trim();
  return String(rule.meta_template_base || '').trim();
}

function postventaMetaParameters_(row) {
  var type = String(row.tipo_contexto || 'SERVICIO').toUpperCase();
  if (type === 'MEMBRESIA') {
    var uses = Number(row.usos_disponibles_snapshot);
    if (!Number.isFinite(uses) || uses < 0 || row.usos_disponibles_snapshot === '') throw appError_('VALIDATION','POSTVENTA_USES','Revisa los servicios disponibles de la membresía antes de enviar.');
    return [postventaFirstName_(row.cliente_nombre_snapshot), row.membresia_snapshot || 'tu membresía', String(uses)];
  }
  if (type === 'ALIANZA') {
    return [postventaFirstName_(row.cliente_nombre_snapshot), row.alianza_snapshot || 'tu alianza', row.servicio_resumen || 'tu servicio'];
  }
  return [postventaFirstName_(row.cliente_nombre_snapshot), row.servicio_resumen || 'tu servicio', row.moto_snapshot || 'moto'];
}

async function sendPostventaMeta_(row, rule, config) {
  if (!config.sendEnabled) throw appError_('BUSINESS_RULE','POSTVENTA_TEST_MODE','Envíos reales deshabilitados en el servidor.');
  var template = postventaTemplateForCase_(row, rule);
  if (!template) throw appError_('BUSINESS_RULE', 'POSTVENTA_TEMPLATE_MISSING', 'Esta regla todavía no tiene plantilla de Meta aprobada para este tipo de cliente.');
  var phone = postventaNormalizePhone_(row.whatsapp_snapshot);
  if (!phone) throw appError_('VALIDATION', 'POSTVENTA_PHONE', 'El cliente no tiene un WhatsApp válido.');

  var params = postventaMetaParameters_(row).map(function(value) {
    return { type: 'text', text: String(value == null ? '' : value) };
  });
  var payload = {
    messaging_product: 'whatsapp',
    to: phone,
    type: 'template',
    template: {
      name: template,
      language: { code: rule.idioma_meta || 'es_CO' },
      components: [{ type: 'body', parameters: params }]
    }
  };

  var url = 'https://graph.facebook.com/' + encodeURIComponent(config.graphVersion) + '/' + encodeURIComponent(config.phoneNumberId) + '/messages';
  var response = await UrlFetchApp.fetch(url, {
    method: 'post',
    gmsCaseId: row.postventa_id,
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + config.token },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  var code = response.getResponseCode();
  var text = response.getContentText();
  var body = {};
  try { body = JSON.parse(text || '{}'); } catch (ignore) { body = { raw: text }; }
  if (code < 200 || code >= 300) {
    var message = body && body.error && body.error.message ? body.error.message : ('HTTP ' + code);
    throw appError_('EXTERNAL', 'POSTVENTA_META_SEND', 'WhatsApp no aceptó el mensaje: ' + message);
  }
  if (!(body && body.messages && body.messages[0] && body.messages[0].id)) throw appError_('EXTERNAL','POSTVENTA_META_UNCERTAIN','Meta no devolvió ID. Verifica el resultado antes de repetir.');
  return {
    messageId: body && body.messages && body.messages[0] && body.messages[0].id || '',
    response: body
  };
}

async function sendPostSaleCase_(p, ctx) {
  requireFields_(p, ['postventa_id']);
  var row = dbFindById_('POSTVENTA', p.postventa_id);
  if (!row) throw appError_('NOT_FOUND', 'POSTVENTA_NOT_FOUND', 'Seguimiento no encontrado.');
  if (['ENVIADO', 'RESPONDIDO', 'OMITIDO', 'CANCELADO'].indexOf(String(row.estado || '').toUpperCase()) >= 0) {
    throw appError_('BUSINESS_RULE', 'POSTVENTA_CLOSED', 'Este seguimiento ya está cerrado.');
  }
  var rule = dbFindById_('POSTVENTA_REGLAS', row.regla_id);
  var client = dbFindById_('CLIENTES', row.cliente_id);
  var config = postventaMetaConfig_();
  if (!config.sendEnabled) throw appError_('BUSINESS_RULE','POSTVENTA_TEST_MODE','Envíos reales deshabilitados en el servidor.');
  if (String(row.estado||'').toUpperCase() !== 'LISTO' || !postventaDate_(row.programada_at) || postventaDate_(row.programada_at).getTime()>Date.now()) throw appError_('BUSINESS_RULE','POSTVENTA_NOT_DUE','El seguimiento todavía no está programado para envío.');
  if (!ctx.isSystem && row.sede_id && row.sede_id !== ctx.sedeId) throw appError_('PERMISSION','POSTVENTA_SCOPE','Seguimiento fuera de la sede.');
  if (!rule) throw appError_('VALIDATION','POSTVENTA_RULE','Regla no encontrada.');
  if (!client || !asBool_(client.marketing_opt_in) || PropertiesService.getScriptProperties().getProperty('WA_OPTOUT:'+postventaNormalizePhone_(row.whatsapp_snapshot))) {
    throw appError_('BUSINESS_RULE', 'POSTVENTA_OPT_IN', 'El cliente no tiene autorización para comunicaciones automáticas. Puedes usar el botón de WhatsApp para contacto manual cuando corresponda.');
  }
  if (!GMS_WEB_WA_ALLOWED_PHONE(postventaNormalizePhone_(row.whatsapp_snapshot))) throw appError_('BUSINESS_RULE','POSTVENTA_TEST_RECIPIENT','Destinatario no autorizado en este entorno.');
  if (!config.phoneNumberId || !config.token) throw appError_('VALIDATION', 'POSTVENTA_WA_CONFIG', 'WhatsApp Cloud API todavía no está configurado.');

  var attempts = Number(row.intento_count || 0) + 1;
  try {
    var result = await sendPostventaMeta_(row, rule, config);
    var updated = dbUpdateById_('POSTVENTA', row.postventa_id, {
      estado: 'ENVIADO',
      canal: 'WHATSAPP_API',
      intento_count: attempts,
      ultimo_intento_at: now_(),
      enviado_at: now_(),
      meta_message_id: result.messageId || '',
      error_ultimo: ''
    }, ctx, row.version);
    audit_('NOTIFICATIONS', 'POSTVENTA_SEND', 'POSTVENTA', row.postventa_id, 'Mensaje de postventa enviado por WhatsApp API', row, updated, ctx);
    cacheBump_('postventa');
    return updated;
  } catch (error) {
    try {
      dbUpdateById_('POSTVENTA', row.postventa_id, {
        intento_count: attempts,
        ultimo_intento_at: now_(),
        error_ultimo: String(error && error.message || error).slice(0, 500)
      }, ctx, row.version);
    } catch (ignore) {}
    throw error;
  }
}

async function sendDuePostSales_(p, ctx) {
  p = p || {};
  refreshPostSalesStates_(ctx);
  var config = postventaMetaConfig_();
  if (!config.autoSend || !config.phoneNumberId || !config.token) return { sent: 0, skipped: 0, disabled: true };

  var rules = postventaRuleMap_();
  var clients = postventaClientMap_();
  var limit = Math.max(1, Math.min(4, Number(p.limit || 4)));
  var rows = dbReadAll_('POSTVENTA').filter(function(row) {
    return String(row.estado || '').toUpperCase() === 'LISTO' && !row.error_ultimo && !PropertiesService.getScriptProperties().getProperty('WA_ATTEMPT:'+row.postventa_id) && postventaDate_(row.programada_at) && postventaDate_(row.programada_at).getTime() >= Date.now()-7*86400000 && postventaCanAutoSend_(row,rules[row.regla_id],clients[row.cliente_id],config);
  }).sort(function(a, b) {
    return (postventaDate_(a.programada_at) || new Date(0)).getTime() - (postventaDate_(b.programada_at) || new Date(0)).getTime();
  }).slice(0, limit);

  var sent = 0, skipped = 0, errors = 0;
  for (const row of rows) {
    var rule = rules[row.regla_id];
    var client = clients[row.cliente_id];
    if (!postventaCanAutoSend_(row, rule, client, config)) { skipped += 1; continue; }
    try {
      await sendPostSaleCase_({ postventa_id: row.postventa_id }, ctx);
      sent += 1;
    } catch (error) {
      errors += 1;
      logError_(error, ctx, 'POSTVENTA', 'autoSend', { postventa_id: row.postventa_id });
    }
  }
  return { sent: sent, skipped: skipped, errors: errors, disabled: false };
}

function savePostSaleMessage_(p, ctx) {
  requireFields_(p, ['postventa_id', 'mensaje']);
  var row = dbFindById_('POSTVENTA', p.postventa_id);
  if (!row) throw appError_('NOT_FOUND', 'POSTVENTA_NOT_FOUND', 'Seguimiento no encontrado.');
  if (['ENVIADO', 'RESPONDIDO', 'CANCELADO'].indexOf(String(row.estado || '').toUpperCase()) >= 0) {
    throw appError_('BUSINESS_RULE', 'POSTVENTA_CLOSED', 'No puedes editar un seguimiento cerrado.');
  }
  var updated = dbUpdateById_('POSTVENTA', row.postventa_id, { mensaje: String(p.mensaje || '').trim() }, ctx, p.version || row.version);
  cacheBump_('postventa');
  return updated;
}

function markPostSaleCase_(p, ctx) {
  requireFields_(p, ['postventa_id', 'estado']);
  var row = dbFindById_('POSTVENTA', p.postventa_id);
  if (!row) throw appError_('NOT_FOUND', 'POSTVENTA_NOT_FOUND', 'Seguimiento no encontrado.');
  var state = String(p.estado || '').toUpperCase();
  var allowed = ['ENVIADO', 'RESPONDIDO', 'OMITIDO', 'CANCELADO', 'LISTO'];
  if (allowed.indexOf(state) < 0) throw appError_('VALIDATION', 'POSTVENTA_STATE', 'Estado de postventa no válido.');
  var patch = { estado: state };
  if (state === 'ENVIADO') {
    patch.enviado_at = row.enviado_at || now_();
    patch.canal = p.canal || 'WHATSAPP_MANUAL';
    patch.error_ultimo = '';
  }
  if (state === 'RESPONDIDO') {
    patch.respondido_at = now_();
    patch.respuesta_nota = cleanText_(p.nota || 'Respuesta registrada manualmente.');
  }
  if (state === 'OMITIDO') {
    patch.omitido_at = now_();
    patch.omitido_motivo = cleanText_(p.nota || 'Omitido manualmente.');
  }
  if (state === 'CANCELADO') {
    patch.cancelado_at = now_();
    patch.cancelacion_motivo = cleanText_(p.nota || 'Cancelado manualmente.');
  }
  var updated = dbUpdateById_('POSTVENTA', row.postventa_id, patch, ctx, p.version || row.version);
  audit_('NOTIFICATIONS', 'POSTVENTA_MARK_' + state, 'POSTVENTA', row.postventa_id, 'Seguimiento actualizado a ' + state, row, updated, ctx);
  cacheBump_('postventa');
  return updated;
}

function postventaWorkspace_(p, ctx) {
  p = p || {};
  refreshPostSalesStates_(ctx);

  var ruleMap = postventaRuleMap_();
  var clients = postventaClientMap_();
  var config = postventaMetaConfig_();
  var rows = dbReadAll_('POSTVENTA').filter(function(row) {
    if (row.sede_id && row.sede_id !== ctx.sedeId) return false;
    if (p.estado && String(row.estado || '').toUpperCase() !== String(p.estado).toUpperCase()) return false;
    if (p.search) {
      var q = String(p.search).toLowerCase();
      var blob = [row.cliente_nombre_snapshot, row.whatsapp_snapshot, row.servicio_resumen, row.moto_snapshot, row.alianza_snapshot, row.membresia_snapshot].join(' ').toLowerCase();
      if (blob.indexOf(q) < 0) return false;
    }
    return true;
  });

  rows.sort(function(a, b) {
    var aOpen = ['PENDIENTE', 'LISTO'].indexOf(String(a.estado || '').toUpperCase()) >= 0 ? 0 : 1;
    var bOpen = ['PENDIENTE', 'LISTO'].indexOf(String(b.estado || '').toUpperCase()) >= 0 ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return (postventaDate_(a.programada_at) || new Date(0)).getTime() - (postventaDate_(b.programada_at) || new Date(0)).getTime();
  });

  var total = rows.length;
  var page = Math.max(1, Number(p.page || 1));
  var pageSize = Math.max(1, Math.min(100, Number(p.pageSize || 50)));
  var start = (page - 1) * pageSize;
  var pageRows = rows.slice(start, start + pageSize).map(function(row) {
    var rule = ruleMap[row.regla_id] || {};
    var client = clients[row.cliente_id] || {};
    var autoEligible = postventaCanAutoSend_(row, rule, client, config);
    return Object.assign({}, row, {
      regla_nombre: rule.nombre || '',
      dias_despues: Number(rule.dias_despues || 0),
      manual_url: postventaManualUrl_(row.whatsapp_snapshot, row.mensaje),
      auto_eligible: autoEligible,
      marketing_opt_in: asBool_(client.marketing_opt_in),
      template_configured: !!postventaTemplateForCase_(row, rule)
    });
  });

  var all = dbReadAll_('POSTVENTA');
  var stats = { pendientes: 0, listos: 0, enviados: 0, respondidos: 0, omitidos: 0, cancelados: 0 };
  all.forEach(function(row) {
    if(row.sede_id && row.sede_id!==ctx.sedeId)return;
    var s = String(row.estado || '').toUpperCase();
    if (s === 'PENDIENTE') stats.pendientes += 1;
    else if (s === 'LISTO') stats.listos += 1;
    else if (s === 'ENVIADO') stats.enviados += 1;
    else if (s === 'RESPONDIDO') stats.respondidos += 1;
    else if (s === 'OMITIDO') stats.omitidos += 1;
    else if (s === 'CANCELADO') stats.cancelados += 1;
  });

  return {
    items: pageRows,
    total: total,
    page: page,
    pageSize: pageSize,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    stats: stats,
    config: {
      autoSend: config.autoSend,
      apiReady: !!(config.phoneNumberId && config.token),
      phoneNumberId: config.phoneNumberId,
      graphVersion: config.graphVersion
    }
  };
}

async function gmsPostventaDailyTrigger_() {
  var ctx = postventaSystemContext_();
  try {
    var generated = generatePostSales_({}, ctx);
    var sent = await sendDuePostSales_({ limit: 30 }, ctx);
    console.log('GMS_POSTVENTA_DAILY=' + JSON.stringify({ generated: generated, sent: sent }));
  } catch (error) {
    try { logError_(error, ctx, 'POSTVENTA', 'dailyTrigger', {}); } catch (ignore) {}
    console.error('GMS_POSTVENTA_DAILY_ERROR=' + (error && error.stack ? error.stack : error));
  }
}

async function autorizarWhatsAppR20() {
  var respuesta = await UrlFetchApp.fetch('https://graph.facebook.com', {
    method: 'get',
    muteHttpExceptions: true
  });

  console.log(
    'GMS_WHATSAPP_AUTH_OK=' + respuesta.getResponseCode()
  );

  return true;
}