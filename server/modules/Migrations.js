function migrationSystemContext_() {
  return {
    isSystem: true,
    usuarioId: 'SYSTEM-MIGRATION',
    sedeId: GMS.DEFAULT_SEDE_ID,
    permissions: {
      '*:*': true
    }
  };
}


function migrationApplied_(migrationId) {
  var row = dbFindById_(
    'MIGRACIONES',
    migrationId
  );

  return !!row && row.estado === 'APLICADA';
}


function registerMigration_(migrationId, version, description, detail, ctx) {
  var existing = dbFindById_(
    'MIGRACIONES',
    migrationId
  );

  var payload = {
    schema_version: version,
    descripcion: description,
    applied_at: now_(),
    applied_by: (ctx && ctx.usuarioId) || 'SYSTEM',
    checksum: sha256Hex_(
      migrationId + ':' + version + ':' + description
    ),
    estado: 'APLICADA',
    detalle: detail || ''
  };

  if (existing) {
    return dbUpdateById_(
      'MIGRACIONES',
      migrationId,
      payload,
      ctx,
      existing.version
    );
  }

  return dbInsert_(
    'MIGRACIONES',
    Object.assign(
      {
        migration_id: migrationId
      },
      payload
    ),
    ctx
  );
}


function runMigrations_(ctx) {
  ctx = ctx || migrationSystemContext_();

  var migrations = [
    {
      id: '001_INITIAL_SCHEMA',
      version: '1.0.0',
      description: 'Esquema inicial de GMS CONTROL.',
      run: function() {
        return {
          ok: true
        };
      }
    },
    {
      id: '002_SERVICE_CYLINDER_PRICING',
      version: '1.0.0',
      description: 'Convierte los adicionales iniciales a precio por cilindrada.',
      run: function() {
        return applyServiceCylinderPricingMigration_(ctx);
      }
    },
    {
      id: '003_OPERATIONAL_EFFICIENCY_110',
      version: '1.1.0',
      description: 'Optimiza operación diaria e inventario por conteo físico y consumo promedio.',
      run: function() {
        return applyOperationalEfficiencyMigration_(ctx);
      }
    },
    {
      id: '004_DECISION_CENTER_120',
      version: '1.2.0',
      description: 'Simplifica la interfaz operativa y activa el centro de análisis gerencial por fechas.',
      run: function() {
        return {
          appVersion: '1.2.0',
          schemaVersion: GMS.SCHEMA_VERSION,
          ok: true
        };
      }
    }
  ];

  var results = [];

  migrations.forEach(function(migration) {
    if (migrationApplied_(migration.id)) {
      results.push({
        migrationId: migration.id,
        applied: false,
        alreadyApplied: true
      });
      return;
    }

    var result = migration.run();

    registerMigration_(
      migration.id,
      migration.version,
      migration.description,
      JSON.stringify(jsonSafe_(result || {})),
      ctx
    );

    results.push({
      migrationId: migration.id,
      applied: true,
      alreadyApplied: false,
      result: result
    });
  });

  PropertiesService
    .getScriptProperties()
    .setProperty(
      'GMS_SCHEMA_VERSION',
      GMS.SCHEMA_VERSION
    );

  return results;
}


function migrateGMSServicePricingV101() {
  var props = PropertiesService.getScriptProperties();

  if (props.getProperty('GMS_INSTALLED') !== 'true') {
    throw appError_(
      'SYSTEM',
      'GMS_NOT_INSTALLED',
      'GMS CONTROL todavía no está instalado.'
    );
  }

  var ctx = migrationSystemContext_();

  var result = withScriptLock_(function() {
    if (migrationApplied_('002_SERVICE_CYLINDER_PRICING')) {
      return {
        success: true,
        alreadyApplied: true,
        message: 'La migración de precios por cilindrada ya fue aplicada.'
      };
    }

    var detail = applyServiceCylinderPricingMigration_(ctx);

    registerMigration_(
      '002_SERVICE_CYLINDER_PRICING',
      '1.0.0',
      'Convierte los adicionales iniciales a precio por cilindrada.',
      JSON.stringify(jsonSafe_(detail)),
      ctx
    );

    return {
      success: true,
      alreadyApplied: false,
      detail: detail,
      message: 'Los adicionales iniciales ya manejan precios Baja, Media y Alta.'
    };
  }, 30000);

  console.log(
    'GMS_MIGRATION_SERVICE_PRICING=' +
    JSON.stringify(jsonSafe_(result))
  );

  return result;
}


function applyServiceCylinderPricingMigration_(ctx) {
  var categories = dbReadAll_('CATEGORIAS_CILINDRADA')
    .filter(function(category) {
      return asBool_(category.activo);
    })
    .sort(function(a, b) {
      return asNumber_(a.orden) - asNumber_(b.orden);
    });

  if (!categories.length) {
    throw appError_(
      'SYSTEM',
      'CYLINDER_CATEGORIES_MISSING',
      'No existen categorías de cilindrada activas.'
    );
  }

  var targetServices = [
    {
      code: 'CADENA',
      fallbackPrice: 9900
    },
    {
      code: 'KIT_ARRASTRE',
      fallbackPrice: 9900
    },
    {
      code: 'POL_TANQUE',
      fallbackPrice: 19900
    },
    {
      code: 'POL_COMPLETO',
      fallbackPrice: 29900
    }
  ];

  var migrationAt = now_();
  var report = [];

  targetServices.forEach(function(spec) {
    var service = dbFindOne_(
      'SERVICIOS',
      function(row) {
        return row.codigo === spec.code;
      }
    );

    if (!service) {
      report.push({
        codigo: spec.code,
        status: 'SERVICE_NOT_FOUND'
      });
      return;
    }

    if (!asBool_(service.permite_precio_cilindrada)) {
      service = dbUpdateById_(
        'SERVICIOS',
        service.servicio_id,
        {
          permite_precio_cilindrada: true,
          precio_base: 0
        },
        ctx,
        service.version
      );
    }

    var allPrices = dbFilter_(
      'SERVICIO_PRECIOS',
      function(row) {
        return row.servicio_id === service.servicio_id;
      }
    );

    var activeGeneral = allPrices.filter(function(row) {
      return !row.categoria_cilindrada_id &&
        asBool_(row.activo) &&
        !row.fecha_hasta;
    }).sort(function(a, b) {
      return new Date(b.fecha_desde || 0) -
        new Date(a.fecha_desde || 0);
    });

    var activeCategoryPrices = allPrices.filter(function(row) {
      return !!row.categoria_cilindrada_id &&
        asBool_(row.activo) &&
        !row.fecha_hasta;
    });

    var referencePrice = 0;

    if (activeGeneral.length) {
      referencePrice = money_(activeGeneral[0].precio);
    } else if (activeCategoryPrices.length) {
      referencePrice = money_(activeCategoryPrices[0].precio);
    } else if (money_(service.precio_base) > 0) {
      referencePrice = money_(service.precio_base);
    } else {
      referencePrice = spec.fallbackPrice;
    }

    var created = [];

    categories.forEach(function(category) {
      var existing = activeCategoryPrices.find(function(row) {
        return String(row.categoria_cilindrada_id) ===
          String(category.categoria_cilindrada_id);
      });

      if (existing) {
        return;
      }

      var newPrice = dbInsert_(
        'SERVICIO_PRECIOS',
        {
          servicio_precio_id: uuid_('SPR'),
          servicio_id: service.servicio_id,
          categoria_cilindrada_id:
            category.categoria_cilindrada_id,
          precio: referencePrice,
          fecha_desde: migrationAt,
          fecha_hasta: '',
          activo: true
        },
        ctx
      );

      created.push({
        categoria: category.codigo,
        precio: referencePrice,
        servicio_precio_id:
          newPrice.servicio_precio_id
      });
    });

    activeGeneral.forEach(function(row) {
      dbUpdateById_(
        'SERVICIO_PRECIOS',
        row.servicio_precio_id,
        {
          fecha_hasta:
            new Date(migrationAt.getTime() - 1000),
          activo: false
        },
        ctx,
        row.version
      );
    });

    var after = dbFindById_(
      'SERVICIOS',
      service.servicio_id
    );

    audit_(
      'SERVICES',
      'PRICE_MIGRATION',
      'SERVICIO',
      service.servicio_id,
      'Servicio convertido a precio por cilindrada',
      null,
      {
        codigo: service.codigo,
        precio_referencia: referencePrice,
        categorias_creadas: created
      },
      ctx,
      'WARN'
    );

    report.push({
      servicio_id: service.servicio_id,
      codigo: service.codigo,
      nombre: service.nombre,
      precio_referencia: referencePrice,
      categorias_creadas: created.length,
      general_cerrado: activeGeneral.length,
      permite_precio_cilindrada:
        asBool_(after.permite_precio_cilindrada),
      status: 'OK'
    });
  });

  cacheBump_('services');
  cacheBump_('agenda');

  return {
    migratedAt: toIso_(migrationAt),
    categories: categories.map(function(category) {
      return {
        id: category.categoria_cilindrada_id,
        codigo: category.codigo,
        nombre: category.nombre
      };
    }),
    services: report
  };
}

/**
 * Migración estructural v1.1.0.
 * - Activa el modo operativo rápido.
 * - Cambia inventario a conteo físico + consumo promedio.
 * - Añade columnas de eficiencia a PRODUCTOS.
 * - Crea INVENTARIO_CONTEOS.
 */
function migrateGMSOperationalEfficiencyV110() {
  var props = PropertiesService.getScriptProperties();

  if (props.getProperty('GMS_INSTALLED') !== 'true') {
    throw appError_(
      'SYSTEM',
      'GMS_NOT_INSTALLED',
      'GMS CONTROL todavía no está instalado.'
    );
  }

  var ctx = migrationSystemContext_();

  var result = withScriptLock_(function() {
    if (migrationApplied_('003_OPERATIONAL_EFFICIENCY_110')) {
      return {
        success: true,
        alreadyApplied: true,
        message: 'La optimización operacional v1.1.0 ya fue aplicada.'
      };
    }

    var backup = null;
    try {
      backup = createBackup_({ tipo: 'PRE_MIGRATION_1_1_0' }, ctx);
    } catch (backupError) {
      logError_(
        backupError,
        ctx,
        'MIGRATIONS',
        'backupBefore110',
        {}
      );
    }

    var detail = applyOperationalEfficiencyMigration_(ctx);

    registerMigration_(
      '003_OPERATIONAL_EFFICIENCY_110',
      '1.1.0',
      'Optimiza operación diaria e inventario por conteo físico y consumo promedio.',
      JSON.stringify(jsonSafe_(detail)),
      ctx
    );

    props.setProperties({
      GMS_APP_VERSION: '1.1.0',
      GMS_SCHEMA_VERSION: '1.1.0'
    });

    return {
      success: true,
      alreadyApplied: false,
      backupId: backup ? backup.backup_id : '',
      detail: detail,
      message: 'GMS CONTROL quedó optimizado para operación rápida e inventario por conteos.'
    };
  }, 30000);

  console.log(
    'GMS_MIGRATION_OPERATIONAL_EFFICIENCY=' +
    JSON.stringify(jsonSafe_(result))
  );

  return result;
}

function ensureMigrationSheetSchema_(tableName) {
  var ss = dbSpreadsheet_();
  var table = schemaTable_(tableName);
  var sheet = ss.getSheetByName(tableName);

  if (!sheet) {
    sheet = ss.insertSheet(tableName);
    sheet.getRange(1, 1, 1, table.headers.length).setValues([table.headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, table.headers.length).setFontWeight('bold');
    return {
      created: true,
      columnsAdded: table.headers.length
    };
  }

  var currentCount = Math.max(1, sheet.getLastColumn());
  var currentHeaders = sheet.getRange(1, 1, 1, currentCount).getValues()[0];
  var nonEmptyCount = currentHeaders.reduce(function(last, value, index) {
    return value ? index + 1 : last;
  }, 0);

  for (var i = 0; i < Math.min(nonEmptyCount, table.headers.length); i++) {
    if (String(currentHeaders[i] || '') !== String(table.headers[i])) {
      throw appError_(
        'SYSTEM',
        'SCHEMA_HEADER_MISMATCH',
        'No se puede migrar ' + tableName + ': el encabezado ' +
          (i + 1) + ' fue modificado.'
      );
    }
  }

  if (nonEmptyCount < table.headers.length) {
    var missing = table.headers.slice(nonEmptyCount);
    sheet.getRange(1, nonEmptyCount + 1, 1, missing.length).setValues([missing]);
    sheet.getRange(1, nonEmptyCount + 1, 1, missing.length).setFontWeight('bold');

    return {
      created: false,
      columnsAdded: missing.length
    };
  }

  return {
    created: false,
    columnsAdded: 0
  };
}

function applyOperationalEfficiencyMigration_(ctx) {
  var productSchema = ensureMigrationSheetSchema_('PRODUCTOS');
  var countSchema = ensureMigrationSheetSchema_('INVENTARIO_CONTEOS');

  try {
    dbSpreadsheet_().getSheetByName('INVENTARIO_CONTEOS').hideSheet();
  } catch (ignore) {}

  cacheBump_('schema');

  var config = dbFindOne_('CONFIG', function(row) {
    return row.grupo === 'INVENTARIO' &&
      row.clave === 'modo_consumo' &&
      row.estado !== 'INACTIVO';
  });

  if (config) {
    dbUpdateById_(
      'CONFIG',
      config.config_id,
      {
        valor: 'CONTEO_PROMEDIO',
        tipo_dato: 'STRING',
        descripcion: 'Inventario por compras, conteos físicos y promedio real; sin descuento por cada orden.'
      },
      ctx,
      config.version
    );
  } else {
    dbInsert_(
      'CONFIG',
      {
        config_id: uuid_('CFG'),
        scope: 'GLOBAL',
        sede_id: '',
        grupo: 'INVENTARIO',
        clave: 'modo_consumo',
        valor: 'CONTEO_PROMEDIO',
        tipo_dato: 'STRING',
        descripcion: 'Inventario por compras, conteos físicos y promedio real; sin descuento por cada orden.',
        editable_ui: false,
        sensible: false,
        estado: 'ACTIVO'
      },
      ctx
    );
  }

  var products = dbReadAll_('PRODUCTOS');
  var updatedProducts = 0;

  products.forEach(function(product) {
    if (!product.producto_id) {
      return;
    }

    var patch = {};

    if (!product.base_consumo_tipo) {
      patch.base_consumo_tipo = 'TODAS_MOTOS';
    }
    if (product.promedio_consumo_cache === '' || product.promedio_consumo_cache == null) {
      patch.promedio_consumo_cache = 0;
    }
    if (product.rendimiento_estimado_cache === '' || product.rendimiento_estimado_cache == null) {
      patch.rendimiento_estimado_cache = 0;
    }
    if (product.costo_consumo_promedio_cache === '' || product.costo_consumo_promedio_cache == null) {
      patch.costo_consumo_promedio_cache = 0;
    }

    if (Object.keys(patch).length) {
      dbUpdateById_(
        'PRODUCTOS',
        product.producto_id,
        patch,
        ctx,
        product.version
      );
      updatedProducts++;
    }
  });

  cacheBump_('config');
  cacheBump_('dashboard');

  return {
    migratedAt: toIso_(now_()),
    productoSchema: productSchema,
    inventarioConteosSchema: countSchema,
    modoConsumo: 'CONTEO_PROMEDIO',
    productosActualizados: updatedProducts,
    totalHojas: schemaNames_().length
  };
}


/**
 * Activa GMS CONTROL v1.2.0.
 * - Simplifica la operación diaria.
 * - Activa Analítica por fechas.
 * - Relaciona inventario con uno o varios servicios.
 * - Valora consumo real por conteos físicos y lo cruza con facturación.
 */
function activateGMSDecisionCenterV120() {
  var props = PropertiesService.getScriptProperties();

  if (props.getProperty('GMS_INSTALLED') !== 'true') {
    throw appError_(
      'SYSTEM',
      'GMS_NOT_INSTALLED',
      'GMS CONTROL todavía no está instalado.'
    );
  }

  var ctx = migrationSystemContext_();
  var result = withScriptLock_(function() {
    var already = migrationApplied_('004_DECISION_CENTER_120');
    var backup = null;

    if (!already) {
      try {
        backup = createBackup_({ tipo: 'PRE_MIGRATION_1_2_0' }, ctx);
      } catch (backupError) {
        logError_(
          backupError,
          ctx,
          'MIGRATIONS',
          'backupBefore120',
          {}
        );
      }
    }

    var serviceInputSchema = ensureMigrationSheetSchema_('SERVICIO_INSUMOS');
    var inventoryCountSchema = ensureMigrationSheetSchema_('INVENTARIO_CONTEOS');

    var mappingsUpdated = 0;
    dbReadAll_('SERVICIO_INSUMOS').forEach(function(row) {
      if (!asBool_(row.activo)) return;

      var patch = {};
      if (!asNumber_(row.peso_consumo, 0)) {
        patch.peso_consumo = 1;
      }
      if (asBool_(row.descontar_automatico)) {
        patch.descontar_automatico = false;
      }

      if (Object.keys(patch).length) {
        dbUpdateById_(
          'SERVICIO_INSUMOS',
          row.servicio_insumo_id,
          patch,
          ctx,
          row.version
        );
        mappingsUpdated++;
      }
    });

    var legacyProductsUpdated = 0;
    dbReadAll_('PRODUCTOS').forEach(function(product) {
      var type = String(product.base_consumo_tipo || '').toUpperCase();
      if (type !== 'SERVICIO' || !product.base_consumo_servicio_id) return;

      var existing = dbFindOne_('SERVICIO_INSUMOS', function(row) {
        return row.producto_id === product.producto_id &&
          row.servicio_id === product.base_consumo_servicio_id &&
          asBool_(row.activo);
      });

      if (!existing) {
        dbInsert_('SERVICIO_INSUMOS', {
          servicio_insumo_id: uuid_('SIN'),
          servicio_id: product.base_consumo_servicio_id,
          producto_id: product.producto_id,
          categoria_cilindrada_id: '',
          cantidad_estandar: 0,
          unidad: product.unidad_base || '',
          factor_merma_pct: 0,
          descontar_automatico: false,
          activo: true,
          peso_consumo: 1
        }, ctx);
      }

      dbUpdateById_(
        'PRODUCTOS',
        product.producto_id,
        {
          base_consumo_tipo: 'SERVICIOS_VINCULADOS',
          base_consumo_servicio_id: ''
        },
        ctx,
        product.version
      );
      legacyProductsUpdated++;
    });

    if (!already) {
      registerMigration_(
        '004_DECISION_CENTER_120',
        '1.2.0',
        'Simplifica la operación, activa analítica por fechas y cruza consumo de inventario con servicios.',
        JSON.stringify({
          appVersion: GMS.APP_VERSION,
          schemaVersion: GMS.SCHEMA_VERSION,
          serviceInputSchema: serviceInputSchema,
          inventoryCountSchema: inventoryCountSchema,
          mappingsUpdated: mappingsUpdated,
          legacyProductsUpdated: legacyProductsUpdated,
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    props.setProperty('GMS_APP_VERSION', GMS.APP_VERSION);
    props.setProperty('GMS_SCHEMA_VERSION', GMS.SCHEMA_VERSION);
    cacheBump_('dashboard');
    cacheBump_('analytics');
    cacheBump_('agenda');
    cacheBump_('services');

    var metricsRebuild = rebuildClientMetrics_(ctx);

    return {
      success: true,
      alreadyApplied: already,
      backupId: backup ? backup.backup_id : '',
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      serviceInputSchema: serviceInputSchema,
      inventoryCountSchema: inventoryCountSchema,
      mappingsUpdated: mappingsUpdated,
      legacyProductsUpdated: legacyProductsUpdated,
      metricasClientes: metricsRebuild,
      message: 'GMS CONTROL v1.2.0 simplificado, analítico y con costos por servicio activado.'
    };
  }, 30000);

  console.log(
    'GMS_ACTIVATE_DECISION_CENTER=' + JSON.stringify(jsonSafe_(result))
  );

  return result;
}

/** Alias corto para la migración v1.2.0. */
function migrateGMSV120() {
  return activateGMSDecisionCenterV120();
}


/**
 * Migración v1.2.1: optimización de rendimiento sin cambios de esquema.
 * Actualiza únicamente la versión de aplicación y renueva caches operativas.
 */
function migrateGMSV121() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var props = PropertiesService.getScriptProperties();
    var previousAppVersion = props.getProperty('GMS_APP_VERSION') || '';
    var previousSchemaVersion = props.getProperty('GMS_SCHEMA_VERSION') || '';
    var already = migrationApplied_('005_PERFORMANCE_121');

    // v1.2.1 no altera tablas ni encabezados. Mantiene el esquema 1.2.0.
    props.setProperty('GMS_APP_VERSION', GMS.APP_VERSION);
    props.setProperty('GMS_SCHEMA_VERSION', GMS.SCHEMA_VERSION);

    cacheBump_('dashboard');
    cacheBump_('analytics');
    cacheBump_('agenda');
    cacheBump_('orders');
    cacheBump_('services');
    cacheBump_('clients');
    cacheBump_('inventory');

    if (!already) {
      registerMigration_(
        '005_PERFORMANCE_121',
        GMS.SCHEMA_VERSION,
        'Optimiza acceso a Sheets, autenticación, dashboard, agenda y flujo de cobro simplificado.',
        JSON.stringify({
          previousAppVersion: previousAppVersion,
          previousSchemaVersion: previousSchemaVersion,
          appVersion: GMS.APP_VERSION,
          schemaVersion: GMS.SCHEMA_VERSION,
          schemaChanged: false,
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanged: false,
      message: 'GMS CONTROL v1.2.1 optimizado para rendimiento y flujo simple.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_V121=' + JSON.stringify(jsonSafe_(result)));
  return result;
}

/**
 * Migración v1.2.2: rendimiento profundo sin cambios de esquema.
 * Renueva versiones y caches. No modifica hojas ni encabezados.
 */
function migrateGMSV122() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var props = PropertiesService.getScriptProperties();
    var previousAppVersion = props.getProperty('GMS_APP_VERSION') || '';
    var already = migrationApplied_('006_DEEP_PERFORMANCE_122');

    props.setProperty('GMS_APP_VERSION', GMS.APP_VERSION);
    props.setProperty('GMS_SCHEMA_VERSION', GMS.SCHEMA_VERSION);

    ['dashboard','analytics','agenda','orders','services','clients','inventory','config'].forEach(function(ns) {
      cacheBump_(ns);
    });

    if (!already) {
      registerMigration_(
        '006_DEEP_PERFORMANCE_122',
        GMS.SCHEMA_VERSION,
        'Optimización profunda: menos lecturas repetidas, paginación temprana de órdenes y cache de lectura en frontend.',
        JSON.stringify({
          previousAppVersion: previousAppVersion,
          appVersion: GMS.APP_VERSION,
          schemaVersion: GMS.SCHEMA_VERSION,
          schemaChanged: false,
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanged: false,
      message: 'GMS CONTROL v1.2.2: optimización profunda de rendimiento activada.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_V122=' + JSON.stringify(jsonSafe_(result)));
  return result;
}


/**
 * Migración v1.2.3: eliminación segura y Agenda operativa limpia.
 * No modifica el esquema ni elimina datos automáticamente.
 */
function migrateGMSV123() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var props = PropertiesService.getScriptProperties();
    var previousAppVersion = props.getProperty('GMS_APP_VERSION') || '';
    var already = migrationApplied_('007_SAFE_DELETE_AGENDA_123');

    props.setProperty('GMS_APP_VERSION', GMS.APP_VERSION);
    props.setProperty('GMS_SCHEMA_VERSION', GMS.SCHEMA_VERSION);
    ['agenda', 'dashboard', 'orders'].forEach(function(ns) { cacheBump_(ns); });

    if (!already) {
      registerMigration_(
        '007_SAFE_DELETE_AGENDA_123',
        GMS.SCHEMA_VERSION,
        'Eliminación definitiva protegida para pruebas/duplicados y Agenda operativa sin canceladas/no-asistencias.',
        JSON.stringify({
          previousAppVersion: previousAppVersion,
          appVersion: GMS.APP_VERSION,
          schemaVersion: GMS.SCHEMA_VERSION,
          schemaChanged: false,
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanged: false,
      message: 'GMS CONTROL v1.2.3: eliminación definitiva protegida y Agenda operativa limpia.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_V123=' + JSON.stringify(jsonSafe_(result)));
  return result;
}

/**
 * Limpieza opcional para datos de prueba históricos. Solo borra órdenes y
 * reservas CANCELADAS sin pagos. Genera respaldo antes de eliminar.
 */
function cleanupGMSCancelledUnpaidErrorsV123() {
  return cleanupGMSCancelledUnpaidErrorsV121();
}


/** v1.2.4: accesos individuales, cronómetro simple y purga administrativa. */
function migrateGMSV124() {
  var result=withScriptLock_(function(){
    var ctx=migrationSystemContext_(), props=PropertiesService.getScriptProperties();
    var already=migrationApplied_('008_ACCESS_TIMING_PURGE_124');
    var accessSchema=ensureMigrationSheetSchema_('USUARIO_PERMISOS');
    props.setProperty('GMS_APP_VERSION',GMS.APP_VERSION); props.setProperty('GMS_SCHEMA_VERSION',GMS.SCHEMA_VERSION);
    ['roles','orders','dashboard','analytics','config'].forEach(function(ns){cacheBump_(ns);});
    if(!already) registerMigration_('008_ACCESS_TIMING_PURGE_124',GMS.SCHEMA_VERSION,'Accesos individuales por empleado, tiempo total por orden y eliminación administrativa integral.',JSON.stringify({accessSchema:accessSchema,appVersion:GMS.APP_VERSION,schemaVersion:GMS.SCHEMA_VERSION,appliedAt:toIso_(now_())}),ctx);
    return {success:true,alreadyApplied:already,appVersion:GMS.APP_VERSION,schemaVersion:GMS.SCHEMA_VERSION,schemaChanged:true,usuarioPermisos:accessSchema,message:'GMS CONTROL v1.2.4: Personal y accesos, tiempo simple y purga administrativa activados.'};
  },30000);
  console.log('GMS_MIGRATE_V124='+JSON.stringify(jsonSafe_(result))); return result;
}

/**
 * Migración v1.2.5: cuentas de dinero, compras funcionales y analítica financiera mensual.
 * Crea dos hojas, amplía cuatro tablas financieras y vincula el histórico existente
 * con Efectivo / Nequi / Daviplata / Banco / Otros sin ejecutar setupGMS().
 */
function migrateGMSV125() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var props = PropertiesService.getScriptProperties();
    var already = migrationApplied_('009_FINANCIAL_MONTHLY_125');

    var schemaChanges = {};
    ['CUENTAS_DINERO', 'TRANSFERENCIAS_DINERO', 'PAGOS', 'MOVIMIENTOS_CAJA', 'GASTOS', 'COMPRAS'].forEach(function(tableName) {
      schemaChanges[tableName] = ensureMigrationSheetSchema_(tableName);
    });

    var paymentCatalogs = [
      { codigo: 'EFECTIVO', nombre: 'Efectivo', orden: 10 },
      { codigo: 'NEQUI', nombre: 'Nequi', orden: 20 },
      { codigo: 'DAVIPLATA', nombre: 'Daviplata', orden: 30 },
      { codigo: 'TRANSFERENCIA', nombre: 'Transferencia / Banco', orden: 40 },
      { codigo: 'OTRO', nombre: 'Otro', orden: 90 }
    ];
    var catalogsCreated = 0;
    paymentCatalogs.forEach(function(item) {
      var exists = dbFindOne_('CATALOGOS', function(row) {
        return row.grupo === 'METODO_PAGO' && financeMethodCode_(row.codigo) === item.codigo;
      });
      if (!exists) {
        dbInsert_('CATALOGOS', {
          catalogo_item_id: uuid_('CAT'),
          grupo: 'METODO_PAGO',
          codigo: item.codigo,
          nombre: item.nombre,
          descripcion: '',
          valor_extra: '',
          orden: item.orden,
          es_default: item.codigo === 'EFECTIVO',
          activo: true
        }, ctx);
        catalogsCreated += 1;
      }
    });

    var sedeIds = {};
    dbReadAll_('SEDES').forEach(function(row) {
      if (row.sede_id) sedeIds[row.sede_id] = true;
    });
    ['PAGOS', 'GASTOS', 'COMPRAS', 'MOVIMIENTOS_CAJA'].forEach(function(tableName) {
      dbReadAll_(tableName).forEach(function(row) {
        if (row.sede_id) sedeIds[row.sede_id] = true;
      });
    });
    sedeIds[GMS.DEFAULT_SEDE_ID] = true;

    var accountsCreated = 0;
    var accountMap = {};
    Object.keys(sedeIds).forEach(function(sedeId) {
      financeDefaultAccounts_().forEach(function(item) {
        var existing = dbFindOne_('CUENTAS_DINERO', function(row) {
          return row.sede_id === sedeId && financeMethodCode_(row.codigo) === item.codigo;
        });
        if (!existing) {
          existing = dbInsert_('CUENTAS_DINERO', {
            cuenta_dinero_id: uuid_('CDI'),
            sede_id: sedeId,
            codigo: item.codigo,
            nombre: item.nombre,
            tipo: item.tipo,
            metodo_pago_codigo: item.metodo_pago_codigo,
            saldo_inicial: 0,
            fecha_saldo_inicial: new Date(2000, 0, 1),
            orden: item.orden,
            activo: true,
            observaciones: 'Cuenta creada automáticamente por migración v1.2.5. Configura el saldo base real cuando concilies tus cuentas.'
          }, ctx);
          accountsCreated += 1;
        }
        accountMap[sedeId + '|' + item.codigo] = existing.cuenta_dinero_id;
      });
    });

    var backfilled = { PAGOS: 0, GASTOS: 0, COMPRAS: 0, MOVIMIENTOS_CAJA: 0 };
    ['PAGOS', 'GASTOS', 'COMPRAS', 'MOVIMIENTOS_CAJA'].forEach(function(tableName) {
      var table = schemaTable_(tableName);
      dbReadAll_(tableName).forEach(function(row) {
        if (row.cuenta_dinero_id) return;
        var sedeId = row.sede_id || GMS.DEFAULT_SEDE_ID;
        var accountCode = financeDefaultAccountCodeForMethod_(row.metodo_pago_codigo);
        var accountId = accountMap[sedeId + '|' + accountCode] || accountMap[sedeId + '|OTRO'];
        if (!accountId) return;
        var patch = { cuenta_dinero_id: accountId };
        dbUpdateById_(tableName, row[table.pk], patch, ctx, table.versioned ? row.version : undefined);
        backfilled[tableName] += 1;
      });
    });

    props.setProperty('GMS_APP_VERSION', GMS.APP_VERSION);
    props.setProperty('GMS_SCHEMA_VERSION', GMS.SCHEMA_VERSION);
    ['dashboard', 'analytics', 'inventory', 'config', 'catalog'].forEach(function(ns) { cacheBump_(ns); });

    if (!already) {
      registerMigration_(
        '009_FINANCIAL_MONTHLY_125',
        GMS.SCHEMA_VERSION,
        'Cuentas de dinero, compras operativas, corrección de gastos y analítica financiera mensual completa.',
        JSON.stringify({
          appVersion: GMS.APP_VERSION,
          schemaVersion: GMS.SCHEMA_VERSION,
          schemaChanges: schemaChanges,
          catalogsCreated: catalogsCreated,
          accountsCreated: accountsCreated,
          backfilled: backfilled,
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanged: true,
      schemaChanges: schemaChanges,
      catalogsCreated: catalogsCreated,
      accountsCreated: accountsCreated,
      backfilled: backfilled,
      message: 'GMS CONTROL v1.2.5: finanzas por cuenta, compras e analítica mensual activadas.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_V125=' + JSON.stringify(jsonSafe_(result)));
  return result;
}
/**
 * Migración v1.2.6
 * Inventario optimizado: presentación comercial, descripción y costos de referencia.
 * IMPORTANTE: los nuevos campos de PRODUCTOS se agregan al final para conservar
 * intacto el orden histórico de columnas y todos los datos existentes.
 * No recrea datos ni ejecuta setupGMS().
 */
function migrateGMSV126() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var props = PropertiesService.getScriptProperties();
    var already = migrationApplied_('010_INVENTORY_OPTIMIZED_126');

    var schemaChanges = {};
    ['PRODUCTOS', 'INVENTARIO_CONTEOS', 'SERVICIO_INSUMOS'].forEach(function(tableName) {
      schemaChanges[tableName] = ensureMigrationSheetSchema_(tableName);
    });

    // No se fuerzan valores históricos. Los productos existentes conservan
    // exactamente sus datos actuales y pueden completar la nueva presentación
    // desde la interfaz cuando se editen.
    var productsReviewed = dbReadAll_('PRODUCTOS').length;

    props.setProperty('GMS_APP_VERSION', GMS.APP_VERSION);
    props.setProperty('GMS_SCHEMA_VERSION', GMS.SCHEMA_VERSION);

    ['inventory', 'dashboard', 'analytics', 'catalog', 'config'].forEach(function(ns) {
      cacheBump_(ns);
    });

    if (!already) {
      registerMigration_(
        '010_INVENTORY_OPTIMIZED_126',
        GMS.SCHEMA_VERSION,
        'Inventario optimizado con presentación comercial, descripción, costo por unidad base, conteos y rendimiento estimado.',
        JSON.stringify({
          appVersion: GMS.APP_VERSION,
          schemaVersion: GMS.SCHEMA_VERSION,
          schemaChanges: schemaChanges,
          productsReviewed: productsReviewed,
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanged: true,
      schemaChanges: schemaChanges,
      productsReviewed: productsReviewed,
      message: 'GMS CONTROL v1.2.6: inventario optimizado activado.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_V126=' + JSON.stringify(jsonSafe_(result)));
  return result;
}

/**
 * Ajuste funcional de Inventario/Compras sobre v1.2.6.
 * Agrega únicamente columnas al final de PRODUCTOS, COMPRAS y COMPRA_DETALLE.
 * No modifica ni elimina registros existentes.
 */
function migrateGMSInventoryPurchasesUsable() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var migrationId = '011_INVENTORY_PURCHASES_USABLE_126R1';
    var already = migrationApplied_(migrationId);

    var backup = null;
    if (!already) {
      try {
        backup = createBackup_({ tipo: 'PRE_INVENTORY_PURCHASES_126R1' }, ctx);
      } catch (backupError) {
        logError_(backupError, ctx, 'MIGRATIONS', 'backupInventoryPurchases126R1', {});
      }
    }

    var schemaChanges = {};
    ['PRODUCTOS', 'COMPRAS', 'COMPRA_DETALLE'].forEach(function(tableName) {
      schemaChanges[tableName] = ensureMigrationSheetSchema_(tableName);
    });

    ['inventory', 'dashboard', 'analytics', 'catalog', 'config'].forEach(function(ns) {
      cacheBump_(ns);
    });

    if (!already) {
      registerMigration_(
        migrationId,
        GMS.SCHEMA_VERSION,
        'Inventario utilizable: unidad de control por producto y presentaciones/costos variables en cada compra.',
        JSON.stringify({
          schemaChanges: schemaChanges,
          backupId: backup ? backup.backup_id : '',
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      schemaChanged: true,
      schemaChanges: schemaChanges,
      backupId: backup ? backup.backup_id : '',
      message: 'Inventario y compras quedaron preparados para unidades de control, presentaciones variables, envío, impuestos y costo real.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_INVENTORY_PURCHASES_126R1=' + JSON.stringify(jsonSafe_(result)));
  return result;
}


/**
 * GMS CONTROL v1.2.6-R9
 * Prepara el control operativo de membresías por usos y alianzas comerciales.
 * Conserva las tablas históricas de membresías/fidelización y agrega únicamente
 * la estructura necesaria para alianzas y aplicaciones de beneficios.
 */
function migrateGMSBenefitsR9() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var migrationId = '012_BENEFITS_CRM_126R9';
    var already = migrationApplied_(migrationId);
    var backup = null;

    if (!already) {
      try {
        backup = createBackup_({ tipo: 'PRE_BENEFITS_CRM_126R9' }, ctx);
      } catch (backupError) {
        logError_(backupError, ctx, 'MIGRATIONS', 'backupBenefitsCRM126R9', {});
      }
    }

    var schemaChanges = {};
    ['ALIANZAS', 'ALIANZA_BENEFICIOS', 'CLIENTE_ALIANZAS', 'BENEFICIO_APLICACIONES'].forEach(function(tableName) {
      schemaChanges[tableName] = ensureMigrationSheetSchema_(tableName);
    });

    PropertiesService.getScriptProperties().setProperties({
      'GMS_APP_VERSION': GMS.APP_VERSION,
      'GMS_SCHEMA_VERSION': GMS.SCHEMA_VERSION,
      'GMS_BENEFITS_R9': 'true'
    });

    ['dashboard', 'analytics', 'catalog', 'config'].forEach(function(ns) {
      cacheBump_(ns);
    });

    if (!already) {
      registerMigration_(
        migrationId,
        GMS.SCHEMA_VERSION,
        'Membresías por usos conectadas a agenda/órdenes, fidelización manual y alianzas comerciales.',
        JSON.stringify({
          schemaChanges: schemaChanges,
          backupId: backup ? backup.backup_id : '',
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanges: schemaChanges,
      backupId: backup ? backup.backup_id : '',
      message: 'Membresías por usos, fidelización manual y alianzas quedaron preparadas.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_BENEFITS_R9=' + JSON.stringify(jsonSafe_(result)));
  return result;
}

/**
 * GMS CONTROL v1.2.6-R10
 * Seguimiento mensual de alianzas y descuentos porcentuales en Agenda/Órdenes.
 * Agrega columnas al final sin alterar datos existentes.
 */
function migrateGMSBenefitsR10() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var migrationId = '013_BENEFITS_ALLIANCE_TRACKING_126R10';
    var already = migrationApplied_(migrationId);
    var backup = null;

    if (!already) {
      try {
        backup = createBackup_({ tipo: 'PRE_BENEFITS_R10' }, ctx);
      } catch (backupError) {
        logError_(backupError, ctx, 'MIGRATIONS', 'backupBenefitsR10', {});
      }
    }

    var schemaChanges = {};
    ['ALIANZAS', 'ALIANZA_BENEFICIOS'].forEach(function(tableName) {
      schemaChanges[tableName] = ensureMigrationSheetSchema_(tableName);
    });

    PropertiesService.getScriptProperties().setProperties({
      'GMS_APP_VERSION': GMS.APP_VERSION,
      'GMS_SCHEMA_VERSION': GMS.SCHEMA_VERSION,
      'GMS_BENEFITS_R10': 'true'
    });

    ['dashboard', 'analytics', 'catalog', 'config'].forEach(function(ns) {
      cacheBump_(ns);
    });

    if (!already) {
      registerMigration_(
        migrationId,
        GMS.SCHEMA_VERSION,
        'Alianzas configurables con meta mensual, seguimiento comercial, bonos por monto y descuentos porcentuales en agenda y órdenes.',
        JSON.stringify({
          schemaChanges: schemaChanges,
          backupId: backup ? backup.backup_id : '',
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanges: schemaChanges,
      backupId: backup ? backup.backup_id : '',
      message: 'Alianzas con seguimiento mensual y descuentos porcentuales quedaron preparados.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_BENEFITS_R10=' + JSON.stringify(jsonSafe_(result)));
  return result;
}

/**
 * GMS CONTROL v1.2.6-R17
 * Catálogo comercial + productos de venta conectados al inventario.
 * Agrega únicamente precio de venta y disponibilidad comercial a PRODUCTOS.
 * No modifica existencias ni históricos.
 */
function migrateGMSCommercialCatalogR17() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var migrationId = '014_COMMERCIAL_CATALOG_RETAIL_126R17';
    var already = migrationApplied_(migrationId);
    var backup = null;

    if (!already) {
      try {
        backup = createBackup_({ tipo: 'PRE_COMMERCIAL_CATALOG_126R17' }, ctx);
      } catch (backupError) {
        logError_(backupError, ctx, 'MIGRATIONS', 'backupCommercialCatalog126R17', {});
      }
    }

    var schemaChanges = {
      PRODUCTOS: ensureMigrationSheetSchema_('PRODUCTOS')
    };

    var reviewed = 0;
    dbReadAll_('PRODUCTOS').forEach(function(row) {
      var type = String(row.tipo || '').toUpperCase();
      if (type !== 'VENTA' && type !== 'AMBOS') return;
      reviewed += 1;
      var price = Math.max(0, asNumber_(row.precio_venta, 0));
      if (price > 0 && !asBool_(row.venta_publico)) {
        try {
          dbUpdateById_('PRODUCTOS', row.producto_id, {
            venta_publico: true
          }, ctx, row.version);
        } catch (ignore) {}
      }
    });

    PropertiesService.getScriptProperties().setProperties({
      'GMS_APP_VERSION': GMS.APP_VERSION,
      'GMS_SCHEMA_VERSION': GMS.SCHEMA_VERSION,
      'GMS_COMMERCIAL_R17': 'true'
    });

    ['inventory', 'products', 'services', 'catalog', 'dashboard', 'analytics'].forEach(function(ns) {
      cacheBump_(ns);
    });

    if (!already) {
      registerMigration_(
        migrationId,
        GMS.SCHEMA_VERSION,
        'Catálogo comercial con productos de venta, precio de venta, margen y descarga de inventario.',
        JSON.stringify({
          schemaChanges: schemaChanges,
          productsReviewed: reviewed,
          backupId: backup ? backup.backup_id : '',
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanges: schemaChanges,
      productsReviewed: reviewed,
      backupId: backup ? backup.backup_id : '',
      message: 'Catálogo comercial y productos de venta quedaron preparados.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_COMMERCIAL_R17=' + JSON.stringify(jsonSafe_(result)));
  return result;
}


/**
 * GMS CONTROL v1.2.6-R18
 * Corrige R17 sin tocar el historial:
 * - agrega stock_venta_asignado como distribución lógica;
 * - reconcilia stock/costo desde Kardex cuando existen movimientos;
 * - nunca convierte una asignación de venta en una salida física.
 */
function migrateGMSCommercialAllocationR18() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var migrationId = '015_COMMERCIAL_STOCK_ALLOCATION_126R18';
    var already = migrationApplied_(migrationId);
    var backup = null;

    if (!already) {
      try {
        backup = createBackup_({ tipo: 'PRE_COMMERCIAL_STOCK_ALLOCATION_126R18' }, ctx);
      } catch (backupError) {
        logError_(backupError, ctx, 'MIGRATIONS', 'backupCommercialAllocation126R18', {});
      }
    }

    var schemaChanges = {
      PRODUCTOS: ensureMigrationSheetSchema_('PRODUCTOS')
    };

    var reconciled = 0;
    var allocationsClamped = 0;
    var productsReviewed = 0;

    dbReadAll_('PRODUCTOS').forEach(function(product) {
      productsReviewed += 1;
      var movements = dbFilter_('INVENTARIO_MOV', function(m) {
        return m.producto_id === product.producto_id && m.estado === 'CONFIRMADO';
      });

      var patch = {};
      var totalStock = Math.max(0, asNumber_(product.stock_actual_cache, 0));

      // INVENTARIO_MOV es la fuente de verdad. Solo reconstruimos cuando sí existe historial.
      if (movements.length) {
        var stockFromKardex = movements.reduce(function(sum, m) {
          return sum + asNumber_(m.cantidad_entrada, 0) - asNumber_(m.cantidad_salida, 0);
        }, 0);
        if (Math.abs(stockFromKardex - asNumber_(product.stock_actual_cache, 0)) > 0.000001) {
          patch.stock_actual_cache = stockFromKardex;
          totalStock = Math.max(0, stockFromKardex);
        }

        var avgCost = Math.max(0, asNumber_(product.costo_promedio_cache, 0));
        var lastCost = Math.max(0, asNumber_(product.ultimo_costo, 0));
        movements.forEach(function(m) {
          var movementAvg = Math.max(0, asNumber_(m.costo_promedio_resultante, 0));
          var movementCost = Math.max(0, asNumber_(m.costo_unitario, 0));
          if (movementAvg > 0) avgCost = movementAvg;
          if (movementCost > 0) lastCost = movementCost;
        });
        if (avgCost > 0 && Math.abs(avgCost - asNumber_(product.costo_promedio_cache, 0)) > 0.000001) {
          patch.costo_promedio_cache = avgCost;
        }
        if (lastCost > 0 && Math.abs(lastCost - asNumber_(product.ultimo_costo, 0)) > 0.000001) {
          patch.ultimo_costo = lastCost;
        }
      }

      var allocation = Math.max(0, asNumber_(product.stock_venta_asignado, 0));
      if (allocation > totalStock) {
        allocation = totalStock;
        allocationsClamped += 1;
      }
      if (Math.abs(allocation - asNumber_(product.stock_venta_asignado, 0)) > 0.000001 || product.stock_venta_asignado === '') {
        patch.stock_venta_asignado = allocation;
      }

      var saleBasePerUnit = Math.max(0.000001, asNumber_(product.cantidad_base_por_unidad_venta, 1));
      if (!(asNumber_(product.cantidad_base_por_unidad_venta, 0) > 0)) {
        patch.cantidad_base_por_unidad_venta = saleBasePerUnit;
      }

      if (Object.keys(patch).length) {
        try {
          var current = dbFindById_('PRODUCTOS', product.producto_id);
          dbUpdateById_('PRODUCTOS', product.producto_id, patch, ctx, current.version);
          reconciled += 1;
        } catch (updateError) {
          logError_(updateError, ctx, 'MIGRATIONS', 'reconcileCommercialAllocation126R18', {
            producto_id: product.producto_id
          });
        }
      }
    });

    PropertiesService.getScriptProperties().setProperties({
      'GMS_APP_VERSION': GMS.APP_VERSION,
      'GMS_SCHEMA_VERSION': GMS.SCHEMA_VERSION,
      'GMS_COMMERCIAL_R18': 'true'
    });

    ['inventory', 'products', 'services', 'catalog', 'sales', 'dashboard', 'analytics'].forEach(function(ns) {
      cacheBump_(ns);
    });

    if (!already) {
      registerMigration_(
        migrationId,
        GMS.SCHEMA_VERSION,
        'Distribución lógica de stock entre venta y uso interno, con reparación desde Kardex.',
        JSON.stringify({
          schemaChanges: schemaChanges,
          productsReviewed: productsReviewed,
          productsReconciled: reconciled,
          allocationsClamped: allocationsClamped,
          backupId: backup ? backup.backup_id : '',
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanges: schemaChanges,
      productsReviewed: productsReviewed,
      productsReconciled: reconciled,
      allocationsClamped: allocationsClamped,
      backupId: backup ? backup.backup_id : '',
      message: 'Inventario reparado desde Kardex y distribución Venta / Procedimientos preparada sin mover stock físico.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_COMMERCIAL_R18=' + JSON.stringify(jsonSafe_(result)));
  return result;
}

/**
 * GMS CONTROL v1.2.6-R19
 * Administración CRM + gastos con proveedor libre.
 * Único cambio de esquema: agrega proveedor_otro al final de GASTOS.
 */
function migrateGMSAdminCleanupR19() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var migrationId = '016_ADMIN_CRM_EXPENSE_PROVIDER_126R19';
    var already = migrationApplied_(migrationId);
    var backup = null;

    if (!already) {
      try {
        backup = createBackup_({ tipo: 'PRE_ADMIN_CRM_EXPENSE_126R19' }, ctx);
      } catch (backupError) {
        logError_(backupError, ctx, 'MIGRATIONS', 'backupAdminCleanup126R19', {});
      }
    }

    var schemaChanges = {
      GASTOS: ensureMigrationSheetSchema_('GASTOS')
    };

    PropertiesService.getScriptProperties().setProperties({
      'GMS_APP_VERSION': GMS.APP_VERSION,
      'GMS_SCHEMA_VERSION': GMS.SCHEMA_VERSION,
      'GMS_ADMIN_CRM_R19': 'true'
    });

    ['clients', 'memberships', 'alliances', 'expenses', 'receivables', 'dashboard', 'analytics'].forEach(function(ns) {
      cacheBump_(ns);
    });

    if (!already) {
      registerMigration_(
        migrationId,
        GMS.SCHEMA_VERSION,
        'Eliminación administrativa CRM, cuentas por cobrar pendientes y proveedor libre en gastos.',
        JSON.stringify({
          schemaChanges: schemaChanges,
          backupId: backup ? backup.backup_id : '',
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanges: schemaChanges,
      backupId: backup ? backup.backup_id : '',
      message: 'Planes y alianzas reparados; limpieza administrativa y gastos flexibles preparados.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_ADMIN_CRM_R19=' + JSON.stringify(jsonSafe_(result)));
  return result;
}


/**
 * GMS CONTROL v1.2.6-R20
 * Postventa personalizada + WhatsApp manual/Cloud API.
 * Aislado: crea únicamente POSTVENTA_REGLAS y POSTVENTA.
 */
function migrateGMSPostventaR20() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var migrationId = '017_POSTVENTA_WHATSAPP_126R20';
    var already = migrationApplied_(migrationId);
    var backup = null;

    if (!already) {
      try { backup = createBackup_({ tipo: 'PRE_POSTVENTA_126R20' }, ctx); }
      catch (e) { logError_(e, ctx, 'MIGRATIONS', 'backupPostventa126R20', {}); }
    }

    var schemaChanges = {
      POSTVENTA_REGLAS: ensureMigrationSheetSchema_('POSTVENTA_REGLAS'),
      POSTVENTA: ensureMigrationSheetSchema_('POSTVENTA')
    };

    function seedRule_(obj) {
      var found = dbFindOne_('POSTVENTA_REGLAS', function(r) { return String(r.codigo || '') === String(obj.codigo); });
      if (found) return found;
      return dbInsert_('POSTVENTA_REGLAS', obj, ctx);
    }

    seedRule_({
      postventa_regla_id: 'PVR-8D',
      codigo: 'SEGUIMIENTO_8D',
      nombre: 'Seguimiento de satisfacción · 8 días',
      dias_despues: 8,
      objetivo: 'SEGUIMIENTO',
      mensaje_base: 'Hola {nombre} 👋 ¿Cómo te ha ido con tu {moto} después del servicio {servicio} que realizamos en GARAJE MOTO SPA? Queremos saber cómo te fue con el servicio.',
      mensaje_membresia: 'Hola {nombre} 👋 ¿Cómo te ha ido después de tu último servicio en GARAJE MOTO SPA? Además, actualmente tienes {usos} servicio(s) disponible(s) en {plan}. Queremos saber cómo te fue.',
      mensaje_alianza: 'Hola {nombre} 👋 ¿Cómo te ha ido después de {servicio} en GARAJE MOTO SPA? Como parte de {alianza}, queremos saber cómo te fue con el servicio.',
      meta_template_base: '',
      meta_template_membresia: '',
      meta_template_alianza: '',
      idioma_meta: 'es_CO',
      auto_envio: false,
      orden: 10,
      activo: true
    });

    seedRule_({
      postventa_regla_id: 'PVR-15D',
      codigo: 'REACTIVACION_15D',
      nombre: 'Reactivación · 15 días',
      dias_despues: 15,
      objetivo: 'REACTIVACION',
      mensaje_base: 'Hola {nombre} 👋 Ya han pasado unos días desde {servicio}. Si tu {moto} ya necesita nuevamente cuidado, puedes agendar con GARAJE MOTO SPA. Tu moto a otro nivel 🏍️✨',
      mensaje_membresia: 'Hola {nombre} 👋 Te quedan {usos} servicio(s) disponibles de {plan}. Cuando quieras utilizar el siguiente, puedes agendar con GARAJE MOTO SPA.',
      mensaje_alianza: 'Hola {nombre} 👋 Como parte de {alianza}, tienes tus beneficios vigentes en GARAJE MOTO SPA. Si tu moto ya necesita nuevamente cuidado, puedes agendar con nosotros.',
      meta_template_base: '',
      meta_template_membresia: '',
      meta_template_alianza: '',
      idioma_meta: 'es_CO',
      auto_envio: false,
      orden: 20,
      activo: true
    });

    var props = PropertiesService.getScriptProperties();
    if (!props.getProperty('GMS_POSTVENTA_R20_START_AT')) {
      props.setProperty('GMS_POSTVENTA_R20_START_AT', toIso_(now_()));
    }
    if (!props.getProperty('GMS_POSTVENTA_DAILY_HOUR')) props.setProperty('GMS_POSTVENTA_DAILY_HOUR', '10');
    if (!props.getProperty('GMS_POSTVENTA_AUTO_SEND')) props.setProperty('GMS_POSTVENTA_AUTO_SEND', 'false');
    if (!props.getProperty('GMS_WA_GRAPH_VERSION')) props.setProperty('GMS_WA_GRAPH_VERSION', 'v26.0');

    try { ensurePostventaTrigger_(10); } catch (triggerError) {
      logError_(triggerError, ctx, 'MIGRATIONS', 'postventaTrigger126R20', {});
    }

    props.setProperties({
      'GMS_APP_VERSION': GMS.APP_VERSION,
      'GMS_SCHEMA_VERSION': GMS.SCHEMA_VERSION,
      'GMS_POSTVENTA_R20': 'true'
    });
    cacheBump_('postventa');

    if (!already) {
      registerMigration_(migrationId, GMS.SCHEMA_VERSION,
        'Postventa personalizada con seguimiento, reactivación y WhatsApp manual/Cloud API.',
        JSON.stringify({schemaChanges:schemaChanges, backupId:backup ? backup.backup_id : '', appliedAt:toIso_(now_())}), ctx);
    }

    return {
      success:true,
      alreadyApplied:already,
      appVersion:GMS.APP_VERSION,
      schemaVersion:GMS.SCHEMA_VERSION,
      schemaChanges:schemaChanges,
      backupId:backup ? backup.backup_id : '',
      rulesSeeded:2,
      message:'Postventa preparada sin modificar órdenes, inventario, membresías, alianzas, pagos ni gastos.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_POSTVENTA_R20=' + JSON.stringify(jsonSafe_(result)));
  return result;
}


/**
 * GMS CONTROL v1.2.6-R22
 * Invitaciones privadas de reserva: token temporal, un uso y agenda confirmada.
 * Aislado: crea únicamente RESERVA_LINKS.
 */
function migrateGMSReservaPrivadaR22() {
  var result = withScriptLock_(function() {
    var ctx = migrationSystemContext_();
    var migrationId = '018_RESERVA_PRIVADA_LINK_126R22';
    var already = migrationApplied_(migrationId);
    var backup = null;

    if (!already) {
      try { backup = createBackup_({ tipo: 'PRE_RESERVA_PRIVADA_126R22' }, ctx); }
      catch (e) { logError_(e, ctx, 'MIGRATIONS', 'backupReservaPrivada126R22', {}); }
    }

    var schemaChanges = {
      RESERVA_LINKS: ensureMigrationSheetSchema_('RESERVA_LINKS')
    };

    try {
      var linkSheet = dbSpreadsheet_().getSheetByName('RESERVA_LINKS');
      if (linkSheet && !linkSheet.isSheetHidden()) linkSheet.hideSheet();
    } catch (_) {}

    PropertiesService.getScriptProperties().setProperties({
      'GMS_APP_VERSION': GMS.APP_VERSION,
      'GMS_SCHEMA_VERSION': GMS.SCHEMA_VERSION,
      'GMS_RESERVA_PRIVADA_R22': 'true'
    });

    ['agenda', 'dashboard', 'schema'].forEach(function(ns) { cacheBump_(ns); });

    if (!already) {
      registerMigration_(
        migrationId,
        GMS.SCHEMA_VERSION,
        'Invitaciones privadas de reserva con enlace temporal, de un solo uso y confirmación automática.',
        JSON.stringify({
          schemaChanges: schemaChanges,
          backupId: backup ? backup.backup_id : '',
          appliedAt: toIso_(now_())
        }),
        ctx
      );
    }

    return {
      success: true,
      alreadyApplied: already,
      appVersion: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      schemaChanges: schemaChanges,
      backupId: backup ? backup.backup_id : '',
      message: 'Reserva privada R22 preparada sin modificar pagos, inventario, membresías, alianzas, órdenes ni postventa.'
    };
  }, 30000);

  console.log('GMS_MIGRATE_RESERVA_PRIVADA_R22=' + JSON.stringify(jsonSafe_(result)));
  return result;
}
