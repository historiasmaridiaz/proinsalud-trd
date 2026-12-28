function listStaff_(p, ctx) {
  return dbList_('PERSONAL', {
    page: p.page,
    pageSize: p.pageSize,
    search: p.search,
    filters: Object.assign({
      sede_id: ctx.sedeId
    }, p.filters || {
    }),
    sortBy: 'nombre',
    sortDir: 'asc'
  });
}

function createStaff_(p, ctx) {
  requireFields_(p, ['nombre', 'cargo']);
  var row = dbInsert_('PERSONAL', Object.assign({
    personal_id: nextVisibleId_('PER'),
    sede_id: ctx.sedeId,
    fecha_ingreso: p.fecha_ingreso ? assertDate_(p.fecha_ingreso) : now_(),
    estado: 'ACTIVO',
    comision_habilitada: false
  }, p, {
    celular: normalizePhone_(p.celular),
    correo: p.correo ? assertEmail_(p.correo) : ''
  }), ctx);
  audit_('STAFF', 'CREATE', 'PERSONAL', row.personal_id, 'Personal creado', null, row, ctx);
  return row;
}

function updateStaff_(p, ctx) {
  requireFields_(p, ['personal_id']);
  var b = dbFindById_('PERSONAL', p.personal_id);
  if (!b) throw appError_('NOT_FOUND', 'STAFF_NOT_FOUND', 'Persona no encontrada.');
  var patch = Object.assign({
  }, p);
  delete patch.personal_id;
  if (p.celular !== undefined) patch.celular = normalizePhone_(p.celular);
  if (p.correo !== undefined) patch.correo = p.correo ? assertEmail_(p.correo) : '';
  var n = dbUpdateById_('PERSONAL', b.personal_id, patch, ctx, p.version);
  audit_('STAFF', 'UPDATE', 'PERSONAL', b.personal_id, 'Personal actualizado', b, n, ctx);
  return n;
}
