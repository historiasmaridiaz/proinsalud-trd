function seedIfMissing_(table, matchFields, obj, ctx) {
  var found = dbFindOne_(table, function(r) {
    return matchFields.every(function(f) {
      return String(r[f] || '') === String(obj[f] || '');
    });
  });
  return found || dbInsert_(table, obj, ctx);
}

var INTERNAL_SHEETS_ = ['TRANSACCIONES', 'MIGRACIONES', 'ROL_PERMISOS', 'INVENTARIO_MOV', 'INVENTARIO_CONTEOS', 'PROCESO', 'AUDITORIA', 'ERRORES',
'BUSQUEDA_INDEX', 'METRICAS_DIARIAS', 'METRICAS_SERVICIO_DIARIAS'];
function setupGMS() {
  var props = PropertiesService.getScriptProperties();

  // La instalación inicial se ejecuta una sola vez.
  // No usamos Session.getActiveUser().getEmail() como requisito porque
  // Apps Script puede devolver una cadena vacía aun en ejecuciones legítimas
  // dependiendo del contexto de autorización y del tipo de cuenta.
  if (props.getProperty('GMS_INSTALLED') === 'true') {
    var existingSpreadsheetId = props.getProperty('GMS_SPREADSHEET_ID') || '';
    var existingSpreadsheetUrl = '';

    if (existingSpreadsheetId) {
      try {
        existingSpreadsheetUrl = SpreadsheetApp.openById(existingSpreadsheetId).getUrl();
      } catch (ignore) {
        existingSpreadsheetUrl = '';
      }
    }

    var alreadyInstalledResult = {
      success: true,
      installed: true,
      alreadyInstalled: true,
      spreadsheetId: existingSpreadsheetId,
      spreadsheetUrl: existingSpreadsheetUrl,
      rootFolderId: props.getProperty('GMS_ROOT_FOLDER_ID') || '',
      message: 'GMS CONTROL ya está instalado. setupGMS() no realizará cambios adicionales.'
    };

    console.log('GMS_SETUP_RESULT=' + JSON.stringify(alreadyInstalledResult));
    return alreadyInstalledResult;
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();

  if (!ss) {
    ss = SpreadsheetApp.create('GMS CONTROL — DATABASE');
  }

  props.setProperty('GMS_SPREADSHEET_ID', ss.getId());

  var ctx = {
    isSystem: true,
    usuarioId: 'SYSTEM',
    sedeId: GMS.DEFAULT_SEDE_ID,
    permissions: {
      '*:*': true
    }
  };

  try {
    schemaNames_().forEach(function(name) {
      setupSheet_(ss, name);
    });

    setupDrive_();
    seedCore_(ctx);
    runMigrations_(ctx);
    installTriggers_();

    var adminInfo = ensureInitialAdmin_(ctx);

    seedSequences_();

    props.setProperties({
      'GMS_INSTALLED': 'true',
      'GMS_APP_VERSION': GMS.APP_VERSION,
      'GMS_SCHEMA_VERSION': GMS.SCHEMA_VERSION
    });

    var health = runSystemHealthCheck_(ctx);

    var result = {
      success: health.ok,
      installed: true,
      alreadyInstalled: false,
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      rootFolderId: props.getProperty('GMS_ROOT_FOLDER_ID'),
      admin: adminInfo,
      health: health,
      message: adminInfo.created
        ? 'Instalación completada. Guarda la contraseña temporal del administrador y cámbiala en el primer ingreso.'
        : 'Instalación completada; el administrador existente no fue modificado.'
    };

    // En la primera instalación este registro contiene la contraseña temporal
    // del usuario admin. No se vuelve a generar después de quedar instalado.
    console.log('GMS_SETUP_RESULT=' + JSON.stringify(result));

    return result;
  } catch (error) {
    // Si la instalación falla antes de completarse, dejamos GMS_INSTALLED en
    // false/ausente para permitir corregir la causa y volver a ejecutar setupGMS().
    props.deleteProperty('GMS_INSTALLED');

    console.error('GMS_SETUP_ERROR=' + (error && error.stack ? error.stack : error));
    throw error;
  }
}

function setupSheet_(ss, name) {
  var t = schemaTable_(name), sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  var headers = t.headers, last = Math.max(sh.getLastColumn(), headers.length);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else {
    var existing = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), headers.length)).getValues()[0].slice(0, headers.length);
    var blank = existing.every(function(x) {
      return !x;
    });
    if (blank) sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    else if (existing.join('|') !== headers.join('|')) throw appError_('SYSTEM', 'SCHEMA_HEADER_MISMATCH', 'Los encabezados de ' + name + ' no coinciden con el esquema. Corrige antes de ejecutar setupGMS nuevamente.');
  }
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  if (INTERNAL_SHEETS_.indexOf(name) >= 0) sh.hideSheet();
}

function setupDrive_() {
  var p = PropertiesService.getScriptProperties(), rootId = p.getProperty('GMS_ROOT_FOLDER_ID'), root;
  if (rootId) {
    try {
      root = DriveApp.getFolderById(rootId);
    } catch (e) {
      root = null;
    }
  }
  if (!root) {
    root = DriveApp.createFolder('GMS_CONTROL_FILES');
    p.setProperty('GMS_ROOT_FOLDER_ID', root.getId());
  }
  ['INSPECCIONES', 'CALIDAD', 'ENTREGAS', 'COMPROBANTES', 'FIRMAS', 'BRANDING', 'BACKUPS', 'TEMP'].forEach(function(n) {
    var k = 'GMS_FOLDER_' + n, id = p.getProperty(k), f = null;
    if (id) {
      try {
        f = DriveApp.getFolderById(id);
      } catch (e) {
        f = null;
      }
    }
    if (!f) {
      var it = root.getFoldersByName(n);
      f = it.hasNext() ? it.next() : root.createFolder(n);
      p.setProperty(k, f.getId());
    }
  });
}

function seedCore_(ctx) {
  seedSede_(ctx);
  seedCatalogs_(ctx);
  seedCylinder_(ctx);
  seedHours_(ctx);
  seedZones_(ctx);
  seedRoles_(ctx);
  seedConfig_(ctx);
  seedServices_(ctx);
  seedChecklist_(ctx);
}

function seedSede_(ctx) {
  seedIfMissing_('SEDES', ['sede_id'], {
    sede_id: 'SED-001',
    codigo: 'PASTO-01',
    nombre: 'GARAJE MOTO SPA',
    telefono: '',
    whatsapp: '',
    email: '',
    direccion: '',
    ciudad: 'Pasto',
    departamento: 'Nariño',
    pais: 'Colombia',
    timezone: 'America/Bogota',
    moneda: 'COP',
    logo_file_id: '',
    estado: 'ACTIVO'
  }, ctx);
}

function seedCatalogs_(ctx) {
  var groups = {
    TIPO_DOCUMENTO: [['CC', 'Cédula de ciudadanía'], ['CE', 'Cédula de extranjería'], ['NIT', 'NIT'], ['PAS', 'Pasaporte']],
    FUENTE_CAPTACION: [['REFERIDO', 'Referido'], ['INSTAGRAM', 'Instagram'], ['FACEBOOK', 'Facebook'], ['GOOGLE', 'Google'],
    ['PASO', 'Paso por el local'], ['OTRO', 'Otro']],
    METODO_PAGO: [['EFECTIVO', 'Efectivo'], ['NEQUI', 'Nequi'], ['DAVIPLATA', 'Daviplata'], ['BANCOLOMBIA', 'Bancolombia'],
    ['TRANSFERENCIA', 'Transferencia'], ['TARJETA', 'Tarjeta'], ['OTRO', 'Otro']],
    CATEGORIA_GASTO: [['ARRIENDO', 'Arriendo'], ['AGUA', 'Agua'], ['ENERGIA', 'Energía'], ['INTERNET', 'Internet'], ['PRODUCTOS',
    'Productos'], ['EQUIPOS', 'Equipos'], ['MANTENIMIENTO', 'Mantenimiento'], ['NOMINA', 'Nómina'], ['PUBLICIDAD', 'Publicidad'],
    ['TRANSPORTE', 'Transporte'], ['OTROS', 'Otros']],
    CANAL_RESERVA: [['WEB', 'Web'], ['WHATSAPP', 'WhatsApp'], ['TELEFONO', 'Teléfono'], ['RECEPCION', 'Recepción'], ['REDES',
    'Redes sociales']]
  };
  Object.keys(groups).forEach(function(g) {
    groups[g].forEach(function(x, i) {
      seedIfMissing_('CATALOGOS', ['grupo', 'codigo'], {
        catalogo_item_id: 'CAT-' + g + '-' + x[0],
        grupo: g,
        codigo: x[0],
        nombre: x[1],
        descripcion: '',
        valor_extra: '',
        orden: i + 1,
        es_default: i === 0,
        activo: true
      }, ctx);
    });
  });
}

function seedCylinder_(ctx) {
  [['CIL-BAJA', 'BAJA', 'Baja', 0, 250, 1], ['CIL-MEDIA', 'MEDIA', 'Media', 251, 500, 2], ['CIL-ALTA', 'ALTA', 'Alta',
  501, 99999, 3]].forEach(function(x) {
    seedIfMissing_('CATEGORIAS_CILINDRADA', ['categoria_cilindrada_id'], {
      categoria_cilindrada_id: x[0],
      codigo: x[1],
      nombre: x[2],
      cc_min: x[3],
      cc_max: x[4],
      orden: x[5],
      activo: true
    }, ctx);
  });
}

function seedHours_(ctx) {
  var names = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  for (var d = 1;
  d <= 7;
  d++) {
    seedIfMissing_('HORARIOS', ['sede_id', 'dia_semana_num'], {
      horario_id: 'HOR-' + d,
      sede_id: 'SED-001',
      dia_semana_num: d,
      dia_semana_nombre: names[d],
      habilitado: true,
      hora_apertura: '08:00',
      hora_cierre: d === 7 ? '13:00' : '18:00',
      max_motos_simultaneas: 1,
      estado: 'ACTIVO'
    }, ctx);
  }
}

function seedZones_(ctx) {
  [['ZON-REC', 'RECEPCION', 'Recepción', 1, 1], ['ZON-LAV', 'LAVADO', 'Lavado', 1, 2], ['ZON-DET', 'DETAILING', 'Detailing',
  1, 3], ['ZON-ACA', 'ACABADOS', 'Acabados', 1, 4], ['ZON-QC', 'CONTROL_CALIDAD', 'Control de calidad', 1, 5], ['ZON-ENT',
  'ENTREGA', 'Entrega', 1, 6]].forEach(function(x) {
    seedIfMissing_('ZONAS_TRABAJO', ['zona_id'], {
      zona_id: x[0],
      sede_id: 'SED-001',
      codigo: x[1],
      nombre: x[2],
      descripcion: '',
      capacidad_simultanea: x[3],
      orden: x[4],
      activo: true
    }, ctx);
  });
}

function seedConfig_(ctx) {
  var rows = [['GLOBAL', '', 'NEGOCIO', 'nombre', 'GARAJE MOTO SPA', 'STRING'], ['GLOBAL', '', 'NEGOCIO', 'moneda', 'COP',
  'STRING'], ['GLOBAL', '', 'SISTEMA', 'timezone', 'America/Bogota', 'STRING'], ['GLOBAL', '', 'SEGURIDAD', 'login_intentos_max',
  '5', 'INTEGER'], ['GLOBAL', '', 'SEGURIDAD', 'login_bloqueo_min', '15', 'INTEGER'], ['GLOBAL', '', 'AGENDA', 'intervalo_min',
  '30', 'INTEGER'], ['GLOBAL', '', 'INVENTARIO', 'permitir_stock_negativo', 'false', 'BOOLEAN'], ['GLOBAL', '', 'INVENTARIO', 'modo_consumo', 'CONTEO_PROMEDIO', 'STRING'], ['GLOBAL', '', 'FINANZAS',
  'impuestos_habilitados', 'false', 'BOOLEAN'], ['GLOBAL', '', 'FINANZAS', 'impuesto_pct', '0', 'NUMBER'], ['GLOBAL', '',
  'FINANZAS', 'descuento_max_pct', '20', 'NUMBER'], ['GLOBAL', '', 'MEMBRESIAS', 'dias_alerta_vencimiento', '7', 'INTEGER'],
  ['GLOBAL', '', 'BACKUP', 'frecuencia_dias', '1', 'INTEGER'], ['GLOBAL', '', 'ARCHIVOS', 'max_bytes', '6000000', 'INTEGER']];
  rows.forEach(function(x) {
    seedIfMissing_('CONFIG', ['scope', 'sede_id', 'grupo', 'clave'], {
      config_id: 'CFG-' + x[2] + '-' + x[3],
      scope: x[0],
      sede_id: x[1],
      grupo: x[2],
      clave: x[3],
      valor: x[4],
      tipo_dato: x[5],
      descripcion: '',
      editable_ui: true,
      sensible: false,
      estado: 'ACTIVO'
    }, ctx);
  });
}

function seedRoles_(ctx) {
  var roles = [['ROL-ADMIN', 'ADMINISTRADOR', 'Administrador', 100], ['ROL-GER', 'GERENTE', 'Gerente', 80], ['ROL-REC',
  'RECEPCION', 'Recepción', 50], ['ROL-OPE', 'OPERARIO', 'Operario', 40], ['ROL-CAJ', 'CAJA', 'Caja', 50], ['ROL-CON',
  'CONSULTA', 'Consulta', 10]];
  roles.forEach(function(x) {
    seedIfMissing_('ROLES', ['rol_id'], {
      rol_id: x[0],
      codigo: x[1],
      nombre: x[2],
      descripcion: '',
      nivel: x[3],
      sistema: true,
      activo: true
    }, ctx);
  });
  var perms = {
    'ROL-ADMIN': ['*:*'],
    'ROL-GER': ['FILES:*', 'CLIENTS:*', 'MOTOS:*', 'SERVICES:*', 'BOOKINGS:*', 'ORDERS:*', 'INSPECTION:*', 'PROCESS:*',
    'QUALITY:*', 'SALES:*', 'PAYMENTS:*', 'CASH:*', 'EXPENSES:*', 'INVENTORY:*', 'PURCHASES:*', 'SUPPLIERS:*', 'MEMBERSHIPS:*',
    'LOYALTY:*', 'STAFF:*', 'COMMISSIONS:*', 'DELIVERY:*', 'SEARCH:*', 'DASHBOARD:*', 'REPORTS:*', 'NOTIFICATIONS:*', 'CONFIG:VIEW'],
    'ROL-REC': ['FILES:*', 'CLIENTS:VIEW', 'CLIENTS:CREATE', 'CLIENTS:EDIT', 'CLIENTS:DEACTIVATE', 'MOTOS:VIEW', 'MOTOS:CREATE',
    'MOTOS:EDIT', 'SERVICES:VIEW', 'BOOKINGS:*', 'ORDERS:VIEW', 'ORDERS:CREATE', 'ORDERS:EDIT', 'ORDERS:CANCEL', 'INSPECTION:*',
    'PROCESS:VIEW', 'QUALITY:VIEW', 'SALES:VIEW', 'PAYMENTS:VIEW', 'MEMBERSHIPS:VIEW', 'LOYALTY:VIEW', 'DELIVERY:VIEW',
    'SEARCH:*', 'DASHBOARD:VIEW', 'NOTIFICATIONS:*'],
    'ROL-OPE': ['FILES:*', 'ORDERS:VIEW', 'INSPECTION:*', 'PROCESS:*', 'QUALITY:*', 'INVENTORY:VIEW', 'SEARCH:VIEW', 'DASHBOARD:VIEW',
    'NOTIFICATIONS:*'],
    'ROL-CAJ': ['FILES:VIEW', 'CLIENTS:VIEW', 'MOTOS:VIEW', 'ORDERS:VIEW', 'SALES:VIEW', 'SALES:CREATE', 'PAYMENTS:VIEW',
    'PAYMENTS:CHARGE', 'CASH:*', 'EXPENSES:CREATE', 'EXPENSES:VIEW', 'DELIVERY:CREATE', 'SEARCH:VIEW', 'DASHBOARD:VIEW',
    'NOTIFICATIONS:*'],
    'ROL-CON': ['CLIENTS:VIEW', 'MOTOS:VIEW', 'SERVICES:VIEW', 'BOOKINGS:VIEW', 'ORDERS:VIEW', 'SALES:VIEW', 'INVENTORY:VIEW',
    'SEARCH:VIEW', 'DASHBOARD:VIEW', 'REPORTS:VIEW', 'NOTIFICATIONS:VIEW']
  };
  Object.keys(perms).forEach(function(rid) {
    perms[rid].forEach(function(spec) {
      var parts = spec.split(':'), id = 'RP-' + rid + '-' + parts.join('-');
      seedIfMissing_('ROL_PERMISOS', ['rol_permiso_id'], {
        rol_permiso_id: id,
        rol_id: rid,
        modulo: parts[0],
        accion: parts[1],
        permitido: true
      }, ctx);
    });
  });
  cacheBump_('roles');
}

function seedServices_(ctx) {
  var services = [['SRV-LAV-PRO', 'LAV_PRO', 'Lavado Pro Esencial', 'SERVICIO', 'LAVADO', 45, 'ZON-LAV', true], ['SRV-FULL',
  'FULL_DETAIL', 'Full Detail', 'SERVICIO', 'DETAILING', 90, 'ZON-DET', true], ['SRV-CAD', 'CADENA', 'Limpieza + engrase de cadena',
  'ADICIONAL', 'CADENA', 15, 'ZON-LAV', true], ['SRV-KIT', 'KIT_ARRASTRE', 'Kit de arrastre', 'ADICIONAL', 'CADENA', 15,
  'ZON-LAV', true], ['SRV-PT', 'POL_TANQUE', 'Polichado de tanque', 'ADICIONAL', 'POLICHADO', 30, 'ZON-DET', true], ['SRV-PC',
  'POL_COMPLETO', 'Polichado completo', 'ADICIONAL', 'POLICHADO', 60, 'ZON-DET', true]];
  services.forEach(function(x, i) {
    seedIfMissing_('SERVICIOS', ['servicio_id'], {
      servicio_id: x[0],
      codigo: x[1],
      nombre: x[2],
      tipo: x[3],
      categoria: x[4],
      descripcion: '',
      duracion_total_min: x[5],
      zona_principal_id: x[6],
      imagen_file_id: '',
      permite_precio_cilindrada: x[7],
      precio_base: 0,
      costo_estimado_cache: 0,
      comision_habilitada: false,
      requiere_inspeccion: true,
      requiere_calidad: true,
      visible_publico: true,
      orden_visual: i + 1,
      estado: 'ACTIVO'
    }, ctx);
  });
  var prices = [['SPR-LP-B', 'SRV-LAV-PRO', 'CIL-BAJA', 24900], ['SPR-LP-M', 'SRV-LAV-PRO', 'CIL-MEDIA', 29900], ['SPR-LP-A',
  'SRV-LAV-PRO', 'CIL-ALTA', 34900], ['SPR-FD-B', 'SRV-FULL', 'CIL-BAJA', 49900], ['SPR-FD-M', 'SRV-FULL', 'CIL-MEDIA',
  59900], ['SPR-FD-A', 'SRV-FULL', 'CIL-ALTA', 69900], ['SPR-CAD', 'SRV-CAD', '', 9900], ['SPR-KIT', 'SRV-KIT', '', 9900],
  ['SPR-PT', 'SRV-PT', '', 19900], ['SPR-PC', 'SRV-PC', '', 29900]];
  prices.forEach(function(x) {
    seedIfMissing_('SERVICIO_PRECIOS', ['servicio_precio_id'], {
      servicio_precio_id: x[0],
      servicio_id: x[1],
      categoria_cilindrada_id: x[2],
      precio: x[3],
      fecha_desde: new Date('2026-01-01T00:00:00-05:00'),
      fecha_hasta: '',
      activo: true
    }, ctx);
  });
  var baseStages = ['PRELAVADO', 'LAVADO', 'DETAILING', 'ACABADOS'];
  [['SRV-LAV-PRO', ['PRELAVADO', 'LAVADO', 'ACABADOS']], ['SRV-FULL', baseStages], ['SRV-CAD', ['LAVADO', 'ACABADOS']],
  ['SRV-KIT', ['LAVADO', 'ACABADOS']], ['SRV-PT', ['DETAILING', 'ACABADOS']], ['SRV-PC', ['DETAILING', 'ACABADOS']]].forEach(function(pair) {
    pair[1].forEach(function(stage, i) {
      seedIfMissing_('SERVICIO_ETAPAS', ['servicio_id', 'etapa_codigo'], {
        servicio_etapa_id: 'SET-' + pair[0] + '-' + stage,
        servicio_id: pair[0],
        etapa_codigo: stage,
        zona_id: stage === 'LAVADO' || stage === 'PRELAVADO' ? 'ZON-LAV' : stage === 'DETAILING' ? 'ZON-DET' : 'ZON-ACA',
        duracion_min: 0,
        orden: i + 1,
        obligatoria: true,
        activo: true
      }, ctx);
    });
  });
}

function seedChecklist_(ctx) {
  var insp = ['Estado general', 'Rayones', 'Golpes', 'Partes rotas', 'Espejos', 'Direccionales', 'Luces', 'Placa', 'Asiento',
  'Tanque', 'Llantas', 'Rines', 'Cadena', 'Kit de arrastre', 'Carenajes', 'Accesorios'];
  insp.forEach(function(n, i) {
    seedIfMissing_('CHECKLIST_ITEMS', ['checklist_item_id'], {
      checklist_item_id: 'CHK-INSP-' + (i + 1),
      tipo: 'INSPECCION',
      categoria: 'GENERAL',
      codigo: 'INSP_' + (i + 1),
      nombre: n,
      descripcion: '',
      tipo_respuesta: 'ESTADO',
      opciones: 'OK|OBSERVACION|NO_APLICA',
      requiere_foto_si_no_ok: true,
      obligatorio: true,
      orden: i + 1,
      version_schema: '1',
      activo: true
    }, ctx);
  });
  var qc = ['Carrocería limpia', 'Rines limpios', 'Motor terminado', 'Cadena terminada cuando corresponde', 'Secado completo',
  'Sin residuos de producto', 'Acabados aplicados', 'Elementos correctamente instalados', 'Fotografías finales'];
  qc.forEach(function(n, i) {
    seedIfMissing_('CHECKLIST_ITEMS', ['checklist_item_id'], {
      checklist_item_id: 'CHK-QC-' + (i + 1),
      tipo: 'CALIDAD',
      categoria: 'FINAL',
      codigo: 'QC_' + (i + 1),
      nombre: n,
      descripcion: '',
      tipo_respuesta: 'BOOLEAN',
      opciones: 'SI|NO|NO_APLICA',
      requiere_foto_si_no_ok: true,
      obligatorio: true,
      orden: i + 1,
      version_schema: '1',
      activo: true
    }, ctx);
  });
}

function ensureInitialAdmin_(ctx) {
  var ex = dbFindOne_('USUARIOS', function(u) {
    return u.rol_id === 'ROL-ADMIN' && u.estado === 'ACTIVO';
  });
  if (ex) return {
    created: false,
    username: ex.username,
    usuario_id: ex.usuario_id
  };
  var password = 'Gms!' + randomToken_(8).slice(0, 10), ph = createPassword_(password), u = dbInsert_('USUARIOS', {
    usuario_id: 'USR-ADMIN',
    personal_id: '',
    username: 'admin',
    email: '',
    nombre_mostrar: 'Administrador GMS',
    auth_mode: 'LOCAL',
    password_hash: ph.hash,
    password_salt: ph.salt,
    rol_id: 'ROL-ADMIN',
    failed_attempts: 0,
    locked_until: '',
    password_change_required: true,
    last_login_at: '',
    session_version: 1,
    estado: 'ACTIVO'
  }, ctx);
  return {
    created: true,
    username: 'admin',
    temporaryPassword: password,
    usuario_id: u.usuario_id
  };
}

function seedSequences_() {
  ['CLI', 'MOT', 'RES', 'GMS', 'VEN', 'COM', 'MEM', 'CAJ', 'PRO', 'PER'].forEach(function(x) {
    seedSequence_(x, 0);
  });
}

function runSystemHealthCheck_(ctx) {
  var ss = dbSpreadsheet_(), issues = [];
  schemaNames_().forEach(function(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) {
      issues.push('Falta hoja ' + name);
      return;
    }
    var got = sh.getRange(1, 1, 1, schemaTable_(name).headers.length).getValues()[0];
    if (got.join('|') !== schemaTable_(name).headers.join('|')) issues.push('Encabezados alterados en ' + name);
  });
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('GMS_ROOT_FOLDER_ID')) issues.push('Carpeta Drive no configurada');
  var handlers = ScriptApp.getProjectTriggers().map(function(t) {
    return t.getHandlerFunction();
  });
  ['gmsHourlyTrigger_', 'gmsDailyTrigger_', 'gmsNightlyTrigger_'].forEach(function(h) {
    if (handlers.indexOf(h) < 0) issues.push('Trigger faltante: ' + h);
  });
  return {
    ok: issues.length === 0,
    issues: issues,
    schemaVersion: GMS.SCHEMA_VERSION,
    appVersion: GMS.APP_VERSION,
    sheets: schemaNames_().length
  };
}
