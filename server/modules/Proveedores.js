function listSuppliers_(p) {
  return dbList_('PROVEEDORES', {
    page: p.page,
    pageSize: p.pageSize,
    search: p.search,
    filters: p.filters || {
    },
    sortBy: 'nombre',
    sortDir: 'asc'
  });
}

function createSupplier_(p, ctx) {
  requireFields_(p, ['nombre']);
  if (p.numero_documento) {
    var d = normalizeDocument_(p.numero_documento);
    if (dbFindOne_('PROVEEDORES', function(x) {
      return x.numero_documento === d && x.estado !== 'INACTIVO';
    })) throw appError_('CONFLICT', 'SUPPLIER_DUPLICATE_DOCUMENT', 'Ya existe un proveedor con ese documento.');
    p.numero_documento = d;
  }
  p.telefono = normalizePhone_(p.telefono);
  p.correo = p.correo ? assertEmail_(p.correo) : '';
  var s = dbInsert_('PROVEEDORES', Object.assign({
    proveedor_id: nextVisibleId_('PRO'),
    estado: 'ACTIVO'
  }, p), ctx);
  audit_('SUPPLIERS', 'CREATE', 'PROVEEDOR', s.proveedor_id, 'Proveedor creado', null, s, ctx);
  return s;
}

function updateSupplier_(p, ctx) {
  requireFields_(p, ['proveedor_id']);
  var b = dbFindById_('PROVEEDORES', p.proveedor_id);
  if (!b) throw appError_('NOT_FOUND', 'SUPPLIER_NOT_FOUND', 'Proveedor no encontrado.');
  var patch = Object.assign({
  }, p);
  delete patch.proveedor_id;
  if (p.telefono !== undefined) patch.telefono = normalizePhone_(p.telefono);
  if (p.correo !== undefined) patch.correo = p.correo ? assertEmail_(p.correo) : '';
  var s = dbUpdateById_('PROVEEDORES', b.proveedor_id, patch, ctx, p.version);
  audit_('SUPPLIERS', 'UPDATE', 'PROVEEDOR', s.proveedor_id, 'Proveedor actualizado', b, s, ctx);
  return s;
}
