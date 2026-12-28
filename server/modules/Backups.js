function createBackup_(payload, ctx) {
  requirePermission_(ctx, 'ADMIN', 'BACKUP');
  var ss = dbSpreadsheet_(), folder = storageFolder_('BACKUPS'), start = now_(), name = 'GMS_CONTROL_BACKUP_' + Utilities.formatDate(start, GMS.TZ, 'yyyyMMdd_HHmmss');
  var copy = DriveApp.getFileById(ss.getId()).makeCopy(name, folder);
  var row = dbInsert_('BACKUPS', {
    backup_id: uuid_('BKP'),
    tipo: (payload && payload.tipo) || 'MANUAL',
    spreadsheet_file_id: ss.getId(),
    backup_file_id: copy.getId(),
    backup_name: name,
    carpeta_drive_id: folder.getId(),
    iniciado_at: start,
    finalizado_at: now_(),
    usuario_id: ctx.usuarioId,
    estado: 'COMPLETADO',
    tamano_bytes: copy.getSize(),
    retencion_hasta: new Date(start.getTime() + 30 * 86400000)
  }, ctx);
  audit_('BACKUPS', 'CREATE', 'BACKUP', row.backup_id, 'Respaldo generado', null, row, ctx);
  return row;
}

function scheduledBackup_() {
  var ctx = {
    isSystem: true,
    usuarioId: 'SYSTEM',
    sedeId: GMS.DEFAULT_SEDE_ID
  };
  var days = asNumber_(getConfig_('BACKUP', 'frecuencia_dias', null, 1), 1), last = dbList_('BACKUPS', {
    page: 1,
    pageSize: 1,
    sortBy: 'finalizado_at',
    sortDir: 'desc'
  }).items[0];
  if (!last || new Date(last.finalizado_at).getTime() < Date.now() - days * 86400000) {
    return createBackup_({
      tipo: 'AUTOMATICO'
    }, Object.assign(ctx, {
      permissions: {
        '*:*': true
      }
    }));
  }
}

function cleanupExpiredBackups_() {
  var now = Date.now(), rows = dbReadAll_('BACKUPS').filter(function(x) {
    return x.estado === 'COMPLETADO' && x.retencion_hasta && new Date(x.retencion_hasta).getTime() < now;
  });
  rows.forEach(function(x) {
    try {
      DriveApp.getFileById(x.backup_file_id).setTrashed(true);
      dbUpdateById_('BACKUPS', x.backup_id, {
        estado: 'EXPIRADO'
      }, {
        isSystem: true,
        usuarioId: 'SYSTEM',
        sedeId: GMS.DEFAULT_SEDE_ID
      });
    } catch (e) {
      logError_(e, {
        isSystem: true,
        usuarioId: 'SYSTEM'
      }, 'BACKUPS', 'cleanup', {
        backup_id: x.backup_id
      });
    }
  });
  return rows.length;
}

