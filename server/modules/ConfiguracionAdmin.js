function listCatalog_(p) {
  requireFields_(p, ['grupo']);
  return dbFilter_('CATALOGOS', function(x) {
    return x.grupo === p.grupo && asBool_(x.activo);
  }).sort(function(a, b) {
    return asNumber_(a.orden) - asNumber_(b.orden);
  });
}

function saveCatalogItem_(p, ctx) {
  requireFields_(p, ['grupo', 'codigo', 'nombre']);
  var ex = p.catalogo_item_id && dbFindById_('CATALOGOS', p.catalogo_item_id), obj = {
    grupo: p.grupo,
    codigo: p.codigo,
    nombre: p.nombre,
    descripcion: p.descripcion || '',
    valor_extra: p.valor_extra || '',
    orden: asNumber_(p.orden, 99),
    es_default: asBool_(p.es_default),
    activo: p.activo === undefined ? true : asBool_(p.activo)
  };
  var n = ex ? dbUpdateById_('CATALOGOS', ex.catalogo_item_id, obj, ctx, p.version) : dbInsert_('CATALOGOS', Object.assign({
    catalogo_item_id: uuid_('CAT')
  }, obj), ctx);
  cacheBump_('catalog');
  audit_('CONFIG', 'CATALOG_SAVE', 'CATALOGO', n.catalogo_item_id, 'Catálogo actualizado', ex, n, ctx);
  return n;
}

function listCylinderCategories_() {
  return dbReadAll_('CATEGORIAS_CILINDRADA').filter(function(x) {
    return asBool_(x.activo);
  }).sort(function(a, b) {
    return asNumber_(a.orden) - asNumber_(b.orden);
  });
}

function saveCylinderCategory_(p, ctx) {
  requireFields_(p, ['codigo', 'nombre', 'cc_min']);
  var ex = p.categoria_cilindrada_id && dbFindById_('CATEGORIAS_CILINDRADA', p.categoria_cilindrada_id), obj = {
    codigo: p.codigo,
    nombre: p.nombre,
    cc_min: asNumber_(p.cc_min),
    cc_max: p.cc_max === '' ? '' : asNumber_(p.cc_max),
    orden: asNumber_(p.orden, 99),
    activo: p.activo === undefined ? true : asBool_(p.activo)
  };
  if (obj.cc_max !== '' && obj.cc_max < obj.cc_min) throw appError_('VALIDATION', 'CYLINDER_RANGE_INVALID', 'El máximo no puede ser menor al mínimo.');
  var n = ex ? dbUpdateById_('CATEGORIAS_CILINDRADA', ex.categoria_cilindrada_id, obj, ctx, p.version) : dbInsert_('CATEGORIAS_CILINDRADA', Object.assign({
    categoria_cilindrada_id: uuid_('CCAT')
  }, obj), ctx);
  cacheBump_('catalog');
  return n;
}

function listSchedules_(p, ctx) {
  return dbFilter_('HORARIOS', function(x) {
    return x.sede_id === (p.sede_id || ctx.sedeId) &&
      x.estado !== 'INACTIVO';
  }).sort(function(a, b) {
    return asNumber_(a.dia_semana_num) -
      asNumber_(b.dia_semana_num);
  }).map(function(row) {
    var normalized = Object.assign({}, row);

    normalized.hora_apertura = timeHHmm_(
      row.hora_apertura,
      ''
    );

    normalized.hora_cierre = timeHHmm_(
      row.hora_cierre,
      ''
    );

    return normalized;
  });
}

function saveSchedule_(p, ctx) {
  requireFields_(
    p,
    [
      'dia_semana_num',
      'hora_apertura',
      'hora_cierre'
    ]
  );

  var sid = p.sede_id || ctx.sedeId;

  var ex = p.horario_id
    ? dbFindById_('HORARIOS', p.horario_id)
    : dbFindOne_('HORARIOS', function(x) {
        return x.sede_id === sid &&
          asNumber_(x.dia_semana_num) ===
            asNumber_(p.dia_semana_num) &&
          x.estado !== 'INACTIVO';
      });

  var names = [
    '',
    'Lunes',
    'Martes',
    'Miércoles',
    'Jueves',
    'Viernes',
    'Sábado',
    'Domingo'
  ];

  var open = timeHHmm_(p.hora_apertura, '');
  var close = timeHHmm_(p.hora_cierre, '');

  if (!open || !close) {
    throw appError_(
      'VALIDATION',
      'SCHEDULE_TIME_INVALID',
      'La hora de apertura o cierre no es válida.'
    );
  }

  if (timeMinutes_(open) >= timeMinutes_(close)) {
    throw appError_(
      'VALIDATION',
      'SCHEDULE_RANGE_INVALID',
      'La hora de cierre debe ser posterior a la hora de apertura.'
    );
  }

  var capacity = asNumber_(
    p.max_motos_simultaneas,
    1
  );

  if (capacity < 1) {
    throw appError_(
      'VALIDATION',
      'SCHEDULE_CAPACITY_INVALID',
      'La capacidad debe ser como mínimo 1 motocicleta.'
    );
  }

  var obj = {
    sede_id: sid,
    dia_semana_num: asNumber_(p.dia_semana_num),
    dia_semana_nombre:
      names[asNumber_(p.dia_semana_num)] || '',
    habilitado:
      p.habilitado === undefined
        ? true
        : asBool_(p.habilitado),
    hora_apertura: open,
    hora_cierre: close,
    max_motos_simultaneas: capacity,
    estado: 'ACTIVO'
  };

  var n = ex
    ? dbUpdateById_(
        'HORARIOS',
        ex.horario_id,
        obj,
        ctx,
        p.version || ex.version
      )
    : dbInsert_(
        'HORARIOS',
        Object.assign(
          {
            horario_id: uuid_('HOR')
          },
          obj
        ),
        ctx
      );

  cacheBump_('agenda');

  return Object.assign({}, n, {
    hora_apertura: timeHHmm_(n.hora_apertura, open),
    hora_cierre: timeHHmm_(n.hora_cierre, close)
  });
}

function listZones_(p, ctx) {
  return dbFilter_('ZONAS_TRABAJO', function(x) {
    return x.sede_id === (p.sede_id || ctx.sedeId) && asBool_(x.activo);
  }).sort(function(a, b) {
    return asNumber_(a.orden) - asNumber_(b.orden);
  });
}

function saveZone_(p, ctx) {
  requireFields_(p, ['codigo', 'nombre', 'capacidad_simultanea']);
  var sid = p.sede_id || ctx.sedeId, ex = p.zona_id && dbFindById_('ZONAS_TRABAJO', p.zona_id), obj = {
    sede_id: sid,
    codigo: p.codigo,
    nombre: p.nombre,
    descripcion: p.descripcion || '',
    capacidad_simultanea: assertPositive_(p.capacidad_simultanea, 'capacidad'),
    orden: asNumber_(p.orden, 99),
    activo: p.activo === undefined ? true : asBool_(p.activo)
  };
  var n = ex ? dbUpdateById_('ZONAS_TRABAJO', ex.zona_id, obj, ctx, p.version) : dbInsert_('ZONAS_TRABAJO', Object.assign({
    zona_id: uuid_('ZON')
  }, obj), ctx);
  cacheBump_('agenda');
  return n;
}

function listAgendaBlocks_(p, ctx) {
  return dbList_('BLOQUEOS_AGENDA', {
    page: p.page || 1,
    pageSize: p.pageSize || 50,
    filters: {
      sede_id: p.sede_id || ctx.sedeId
    },
    sortBy: 'fecha_inicio',
    sortDir: 'desc'
  });
}

function saveAgendaBlock_(p, ctx) {
  requireFields_(p, ['fecha_inicio', 'fecha_fin', 'motivo']);
  var obj = {
    sede_id: p.sede_id || ctx.sedeId,
    zona_id: p.zona_id || '',
    operario_id: p.operario_id || '',
    fecha_inicio: assertDate_(p.fecha_inicio),
    fecha_fin: assertDate_(p.fecha_fin),
    tipo: p.tipo || 'BLOQUEO',
    motivo: p.motivo,
    bloquea_reservas: p.bloquea_reservas !== false,
    estado: p.estado || 'ACTIVO'
  };
  if (obj.fecha_fin <= obj.fecha_inicio) throw appError_('VALIDATION', 'BLOCK_RANGE_INVALID', 'La fecha final debe ser posterior a la inicial.');
  var ex = p.bloqueo_id && dbFindById_('BLOQUEOS_AGENDA', p.bloqueo_id), n = ex ? dbUpdateById_('BLOQUEOS_AGENDA', ex.bloqueo_id, obj, ctx, p.version) : dbInsert_('BLOQUEOS_AGENDA', Object.assign({
    bloqueo_id: uuid_('BLQ')
  }, obj), ctx);
  cacheBump_('agenda');
  return n;
}
