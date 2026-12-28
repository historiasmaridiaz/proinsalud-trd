function storageRoot_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('GMS_ROOT_FOLDER_ID');
  if (!id) throw appError_('SYSTEM', 'STORAGE_NOT_CONFIGURED', 'Carpeta de archivos no configurada.');
  return DriveApp.getFolderById(id);
}

function storageFolder_(category) {
  var key = 'GMS_FOLDER_' + category.toUpperCase(), p = PropertiesService.getScriptProperties(), id = p.getProperty(key);
  if (id) return DriveApp.getFolderById(id);
  var root = storageRoot_(), it = root.getFoldersByName(category);
  var f = it.hasNext() ? it.next() : root.createFolder(category);
  p.setProperty(key, f.getId());
  return f;
}

function saveAttachment_(payload, entityType, entityId, category, ctx) {
  requireFields_(payload, ['base64', 'mimeType', 'fileName']);
  var raw = String(payload.base64).replace(/^data:[^;]+;base64,/, '');
  var bytes = Utilities.base64Decode(raw);
  var max = asNumber_(getConfig_('ARCHIVOS', 'max_bytes', ctx && ctx.sedeId, 2500000), 2500000);
  max = Math.min(max, 2500000);
  if (bytes.length > max) throw appError_('VALIDATION', 'FILE_TOO_LARGE', 'El archivo supera el tamaño permitido.');
  var allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  if (allowed.indexOf(payload.mimeType) < 0) throw appError_('VALIDATION', 'FILE_TYPE_DENIED', 'Tipo de archivo no permitido.');
  var safe = (entityId || 'GENERAL') + '_' + category + '_' + Utilities.formatDate(now_(), GMS.TZ, 'yyyyMMdd_HHmmss') + '_' + uuid_('').slice(0, 8) + (payload.mimeType === 'application/pdf' ? '.pdf' : '.jpg');
  var blob = Utilities.newBlob(bytes, payload.mimeType, safe);
  var file = storageFolder_(category).createFile(blob);
  var adj = dbInsert_('ADJUNTOS', {
    adjunto_id: uuid_('ADJ'),
    sede_id: (ctx && ctx.sedeId) || GMS.DEFAULT_SEDE_ID,
    entidad_tipo: entityType,
    entidad_id: entityId,
    categoria: category,
    file_id: file.getId(),
    file_name: safe,
    mime_type: payload.mimeType,
    size_bytes: bytes.length,
    drive_url: file.getUrl(),
    checksum: sha256Hex_(raw),
    uploaded_at: now_(),
    uploaded_by: (ctx && ctx.usuarioId) || 'SYSTEM',
    estado: 'ACTIVO'
  }, ctx || {
  });
  return adj;
}

function listAttachments_(entityType, entityId) {
  return dbFilter_('ADJUNTOS', function(a) {
    return a.entidad_tipo === entityType && a.entidad_id === entityId && a.estado === 'ACTIVO';
  });
}
