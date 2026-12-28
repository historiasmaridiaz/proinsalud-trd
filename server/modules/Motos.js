function classifyCylinder_(cc) {
  var n = asNumber_(cc, 0), cats = dbFilter_('CATEGORIAS_CILINDRADA', function(c) {
    return asBool_(c.activo);
  }).sort(function(a, b) {
    return asNumber_(a.orden) - asNumber_(b.orden);
  });
  for (var i = 0;
  i < cats.length;
  i++) {
    var min = asNumber_(cats[i].cc_min, 0), max = cats[i].cc_max === '' || cats[i].cc_max === null ? Infinity : asNumber_(cats[i].cc_max, Infinity);
    if (n >= min && n <= max) return cats[i].categoria_cilindrada_id;
  }
  return '';
}

function listMotos_(p) {
  return dbList_('MOTOS', {
    page: p.page,
    pageSize: p.pageSize,
    search: p.search,
    filters: p.filters || {
    },
    sortBy: p.sortBy || 'created_at',
    sortDir: p.sortDir || 'desc'
  });
}

function getMoto_(p) {
  requireFields_(p, ['moto_id']);
  var m = dbFindById_('MOTOS', p.moto_id);
  if (!m) throw appError_('NOT_FOUND', 'MOTO_NOT_FOUND', 'Motocicleta no encontrada.');
  return m;
}

function createMoto_(p, ctx) {
  requireFields_(p, ['cliente_id', 'marca', 'linea_modelo', 'cilindraje_cc']);
  p.cilindraje_cc = assertPositive_(p.cilindraje_cc, 'cilindraje_cc');
  if (!dbFindById_('CLIENTES', p.cliente_id)) throw appError_('NOT_FOUND', 'CLIENT_NOT_FOUND', 'Cliente no encontrado.');
  var plate = normalizePlate_(p.placa);
  if (plate && dbFindOne_('MOTOS', function(m) {
    return normalizePlate_(m.placa) === plate && m.estado !== 'INACTIVO';
  })) throw appError_('CONFLICT', 'MOTO_DUPLICATE_PLATE', 'Ya existe una motocicleta con esa placa.');
  var m = dbInsert_('MOTOS', Object.assign({
    moto_id: nextVisibleId_('MOT'),
    fecha_registro: now_(),
    estado: 'ACTIVO'
  }, p, {
    placa: plate,
    categoria_cilindrada_id: classifyCylinder_(p.cilindraje_cc)
  }), ctx);
  dispatchDomainEvent_('MOTO_CREATED', m, ctx);
  audit_('MOTOS', 'CREATE', 'MOTO', m.moto_id, 'Motocicleta creada', null, m, ctx);
  return m;
}

function updateMoto_(p, ctx) {
  requireFields_(p, ['moto_id']);
  var b = getMoto_(p);
  if (p.cliente_id !== undefined && p.cliente_id !== b.cliente_id) throw appError_('BUSINESS_RULE', 'MOTO_OWNER_CHANGE_REQUIRED', 'Usa la operación de cambio de propietario.');
  var patch = Object.assign({
  }, p);
  delete patch.moto_id;
  delete patch.categoria_cilindrada_id;
  if (p.placa !== undefined) patch.placa = normalizePlate_(p.placa);
  if (p.cilindraje_cc !== undefined) patch.categoria_cilindrada_id = classifyCylinder_(p.cilindraje_cc);
  var m = dbUpdateById_('MOTOS', p.moto_id, patch, ctx, p.version);
  dispatchDomainEvent_('MOTO_UPDATED', m, ctx);
  audit_('MOTOS', 'UPDATE', 'MOTO', m.moto_id, 'Motocicleta actualizada', b, m, ctx);
  return m;
}

function changeMotoOwner_(p, ctx) {
  requireFields_(p, ['moto_id', 'cliente_id', 'motivo']);
  var m = dbFindById_('MOTOS', p.moto_id), c = dbFindById_('CLIENTES', p.cliente_id);
  if (!m || !c) throw appError_('NOT_FOUND', 'MOTO_OR_CLIENT_NOT_FOUND', 'Motocicleta o cliente no encontrado.');
  var n = dbUpdateById_('MOTOS', m.moto_id, {
    cliente_id: c.cliente_id,
    observaciones: (m.observaciones || '') + ' | Cambio propietario: ' + p.motivo
  }, ctx, p.version || m.version);
  audit_('MOTOS', 'OWNER_CHANGE', 'MOTO', m.moto_id, 'Cambio de propietario de ' + m.cliente_id + ' a ' + c.cliente_id, m, n, ctx, 'WARN');
  dispatchDomainEvent_('MOTO_UPDATED', n, ctx);
  return n;
}
