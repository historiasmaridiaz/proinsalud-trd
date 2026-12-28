function listEntityAttachments_(p) {
  requireFields_(p, ['entidad_tipo', 'entidad_id']);
  return listAttachments_(p.entidad_tipo, p.entidad_id);
}

function uploadEntityAttachment_(p, ctx) {
  requireFields_(p, ['entidad_tipo', 'entidad_id', 'categoria', 'base64', 'mimeType', 'fileName']);
  return saveAttachment_(p, p.entidad_tipo, p.entidad_id, p.categoria, ctx);
}

function getAttachmentContent_(p) {
  requireFields_(p, ['adjunto_id']);
  var a = dbFindById_('ADJUNTOS', p.adjunto_id);
  if (!a || a.estado !== 'ACTIVO') throw appError_('NOT_FOUND', 'ATTACHMENT_NOT_FOUND', 'Archivo no encontrado.');
  var blob = DriveApp.getFileById(a.file_id).getBlob();
  return {
    adjunto_id: a.adjunto_id,
    mime_type: a.mime_type,
    file_name: a.file_name,
    base64: Utilities.base64Encode(blob.getBytes())
  };
}

function getRolePermissionMatrix_(p) {
  requireFields_(p, ['rol_id']);
  var role = dbFindById_('ROLES', p.rol_id);
  if (!role) throw appError_('NOT_FOUND', 'ROLE_NOT_FOUND', 'Rol no encontrado.');
  return {
    rol: role,
    permisos: dbFilter_('ROL_PERMISOS', function(x) {
      return x.rol_id === role.rol_id;
    })
  };
}

function setRolePermission_(p, ctx) {
  requireFields_(p, ['rol_id', 'modulo', 'accion']);
  var role = dbFindById_('ROLES', p.rol_id);
  if (!role) throw appError_('NOT_FOUND', 'ROLE_NOT_FOUND', 'Rol no encontrado.');
  if (role.codigo === 'ADMINISTRADOR' && p.permitido === false) throw appError_('BUSINESS_RULE', 'ADMIN_PERMISSION_LOCKED', 'Los permisos maestros del administrador no pueden desactivarse.');
  var id = 'RP-' + p.rol_id + '-' + p.modulo + '-' + p.accion, ex = dbFindById_('ROL_PERMISOS', id), obj = {
    rol_permiso_id: id,
    rol_id: p.rol_id,
    modulo: p.modulo,
    accion: p.accion,
    permitido: p.permitido !== false
  };
  var n = ex ? dbUpdateById_('ROL_PERMISOS', id, obj, ctx) : dbInsert_('ROL_PERMISOS', obj, ctx);
  cacheBump_('roles');
  audit_('USERS', 'ROLE_PERMISSION', 'ROL', p.rol_id, 'Permiso de rol actualizado', ex, n, ctx, 'WARN');
  return n;
}

function setServiceComponents_(p, ctx) {
  requireFields_(p, ['servicio_id', 'componentes']);
  dbFilter_('SERVICIO_COMPONENTES', function(x) {
    return x.paquete_servicio_id === p.servicio_id && asBool_(x.activo);
  }).forEach(function(x) {
    dbUpdateById_('SERVICIO_COMPONENTES', x.servicio_componente_id, {
      activo: false
    }, ctx);
  });
  var rows = p.componentes.map(function(x, i) {
    return {
      servicio_componente_id: uuid_('SCO'),
      paquete_servicio_id: p.servicio_id,
      componente_servicio_id: x.servicio_id,
      cantidad: asNumber_(x.cantidad, 1),
      incluido: x.incluido !== false,
      orden: i + 1,
      activo: true
    };
  });
  return dbInsertMany_('SERVICIO_COMPONENTES', rows, ctx);
}

function listMotoRecommendations_(p) {
  requireFields_(p, ['moto_id']);
  return dbFilter_('RECOMENDACIONES_MOTO', function(x) {
    return x.moto_id === p.moto_id && x.estado !== 'CANCELADA';
  });
}

function saveMotoRecommendation_(p, ctx) {
  requireFields_(p, ['moto_id', 'descripcion']);
  var ex = p.recomendacion_id && dbFindById_('RECOMENDACIONES_MOTO', p.recomendacion_id), obj = {
    moto_id: p.moto_id,
    orden_id_origen: p.orden_id_origen || '',
    servicio_id: p.servicio_id || '',
    fecha_recomendada: p.fecha_recomendada || '',
    kilometraje_recomendado: p.kilometraje_recomendado || '',
    descripcion: p.descripcion,
    prioridad: p.prioridad || 'MEDIA',
    estado: p.estado || 'PENDIENTE',
    completada_orden_id: p.completada_orden_id || ''
  };
  return ex ? dbUpdateById_('RECOMENDACIONES_MOTO', ex.recomendacion_id, obj, ctx) : dbInsert_('RECOMENDACIONES_MOTO', Object.assign({
    recomendacion_id: uuid_('REC')
  }, obj), ctx);
}
