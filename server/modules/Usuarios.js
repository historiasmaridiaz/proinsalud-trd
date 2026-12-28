function listUsers_(p) {
  var out = dbList_('USUARIOS', {
    page: p.page,
    pageSize: p.pageSize,
    search: p.search,
    filters: p.filters || {
    },
    sortBy: 'nombre_mostrar',
    sortDir: 'asc'
  });
  out.items = out.items.map(function(u) {
    return userDto_(u);
  });
  return out;
}

function createUser_(p, ctx) {
  requireFields_(p, ['username', 'nombre_mostrar', 'rol_id', 'password']);
  var uname = normalizeSearch_(p.username).replace(/\s/g, '');
  if (dbFindOne_('USUARIOS', function(u) {
    return normalizeSearch_(u.username).replace(/\s/g, '') === uname;
  })) throw appError_('CONFLICT', 'USER_DUPLICATE', 'El nombre de usuario ya existe.');
  if (!dbFindById_('ROLES', p.rol_id)) throw appError_('NOT_FOUND', 'ROLE_NOT_FOUND', 'Rol no encontrado.');
  var ph = createPassword_(p.password), u = dbInsert_('USUARIOS', {
    usuario_id: uuid_('USR'),
    personal_id: p.personal_id || '',
    username: p.username,
    email: p.email ? assertEmail_(p.email) : '',
    nombre_mostrar: p.nombre_mostrar,
    auth_mode: 'LOCAL',
    password_hash: ph.hash,
    password_salt: ph.salt,
    rol_id: p.rol_id,
    failed_attempts: 0,
    locked_until: '',
    password_change_required: true,
    last_login_at: '',
    session_version: 1,
    estado: 'ACTIVO'
  }, ctx);
  audit_('USERS', 'CREATE', 'USUARIO', u.usuario_id, 'Usuario creado', null, userDto_(u), ctx, 'WARN');
  return userDto_(u);
}

function updateUser_(p, ctx) {
  requireFields_(p, ['usuario_id']);
  var b = dbFindById_('USUARIOS', p.usuario_id);
  if (!b) throw appError_('NOT_FOUND', 'USER_NOT_FOUND', 'Usuario no encontrado.');
  var patch = {
  };
  ['nombre_mostrar', 'email', 'rol_id', 'personal_id', 'estado'].forEach(function(k) {
    if (p[k] !== undefined) patch[k] = p[k];
  });
  if (p.email !== undefined) patch.email = p.email ? assertEmail_(p.email) : '';
  if (p.rol_id !== undefined && !dbFindById_('ROLES', p.rol_id)) throw appError_('NOT_FOUND', 'ROLE_NOT_FOUND', 'Rol no encontrado.');
  if (p.estado === 'INACTIVO' || p.estado === 'BLOQUEADO' || p.rol_id !== undefined) patch.session_version = asNumber_(b.session_version, 1) + 1;
  var n = dbUpdateById_('USUARIOS', b.usuario_id, patch, ctx, p.version);
  cacheBump_('roles');
  audit_('USERS', 'UPDATE', 'USUARIO', b.usuario_id, 'Usuario actualizado', userDto_(b), userDto_(n), ctx, 'WARN');
  return userDto_(n);
}

function resetUserPassword_(p, ctx) {
  requireFields_(p, ['usuario_id', 'newPassword']);
  var u = dbFindById_('USUARIOS', p.usuario_id);
  if (!u) throw appError_('NOT_FOUND', 'USER_NOT_FOUND', 'Usuario no encontrado.');
  var ph = createPassword_(p.newPassword), n = dbUpdateById_('USUARIOS', u.usuario_id, {
    password_hash: ph.hash,
    password_salt: ph.salt,
    password_change_required: true,
    session_version: asNumber_(u.session_version, 1) + 1,
    failed_attempts: 0,
    locked_until: ''
  }, ctx, p.version || u.version);
  audit_('USERS', 'RESET_PASSWORD', 'USUARIO', u.usuario_id, 'Contraseña restablecida', null, null, ctx, 'WARN');
  return userDto_(n);
}

function listRoles_() {
  return dbReadAll_('ROLES').filter(function(r) {
    return asBool_(r.activo);
  });
}


function userAccessCatalog_() {
  return [
    ['DASHBOARD','VIEW','Dashboard'],
    ['BOOKINGS','VIEW','Ver agenda'], ['BOOKINGS','CREATE','Crear reservas'], ['BOOKINGS','EDIT','Editar / atender reservas'], ['BOOKINGS','CANCEL','Cancelar reservas'],
    ['ORDERS','VIEW','Ver órdenes'], ['ORDERS','CREATE','Crear órdenes'], ['ORDERS','EDIT','Editar / iniciar / terminar órdenes'], ['ORDERS','CANCEL','Anular órdenes'],
    ['SALES','CREATE','Generar venta'], ['PAYMENTS','VIEW','Ver pagos'], ['PAYMENTS','CHARGE','Registrar cobros'],
    ['CLIENTS','VIEW','Ver clientes'], ['CLIENTS','CREATE','Crear clientes'], ['CLIENTS','EDIT','Editar clientes'],
    ['SERVICES','VIEW','Ver servicios'], ['SERVICES','EDIT','Editar servicios'], ['SERVICES','PRICE_CHANGE','Cambiar precios'],
    ['MEMBERSHIPS','VIEW','Ver planes / beneficios'], ['MEMBERSHIPS','CREATE','Asignar planes / beneficios'], ['MEMBERSHIPS','EDIT','Editar beneficios'],
    ['EXPENSES','VIEW','Ver gastos'], ['EXPENSES','CREATE','Registrar gastos'], ['EXPENSES','VOID','Anular gastos'],
    ['INVENTORY','VIEW','Ver inventario'], ['INVENTORY','EDIT','Editar productos'], ['INVENTORY','ADJUST','Registrar conteos / ajustes'],
    ['PURCHASES','VIEW','Ver compras'], ['PURCHASES','CREATE','Registrar compras'], ['PURCHASES','EDIT','Editar compras'],
    ['SUPPLIERS','VIEW','Ver proveedores'], ['SUPPLIERS','CREATE','Crear proveedores'], ['SUPPLIERS','EDIT','Editar proveedores'],
    ['REPORTS','VIEW','Ver analítica'], ['CONFIG','VIEW','Ver configuración'], ['CONFIG','EDIT','Editar configuración']
  ].map(function(x){ return {modulo:x[0], accion:x[1], nombre:x[2]}; });
}

function getUserAccess_(p) {
  requireFields_(p, ['usuario_id']);
  var u = dbFindById_('USUARIOS', p.usuario_id);
  if (!u) throw appError_('NOT_FOUND','USER_NOT_FOUND','Usuario no encontrado.');
  var role = dbFindById_('ROLES', u.rol_id);
  var rolePerms = getRolePermissions_(u.rol_id);
  var overrides = {};
  dbFilter_('USUARIO_PERMISOS', function(r){ return r.usuario_id === u.usuario_id; }).forEach(function(r){ overrides[r.modulo+':'+r.accion] = asBool_(r.permitido); });
  return {
    usuario: userDto_(u), rol: role,
    items: userAccessCatalog_().map(function(item){
      var key=item.modulo+':'+item.accion;
      var base=!!(rolePerms['*:*'] || rolePerms[item.modulo+':*'] || rolePerms[key]);
      var hasOverride=Object.prototype.hasOwnProperty.call(overrides,key);
      return Object.assign({},item,{base:base, override:hasOverride?overrides[key]:null, efectivo:hasOverride?overrides[key]:base});
    })
  };
}

function setUserAccess_(p, ctx) {
  requireFields_(p, ['usuario_id','modulo','accion']);
  var u=dbFindById_('USUARIOS',p.usuario_id);
  if(!u) throw appError_('NOT_FOUND','USER_NOT_FOUND','Usuario no encontrado.');
  var role=dbFindById_('ROLES',u.rol_id);
  if(role && role.codigo==='ADMINISTRADOR') throw appError_('BUSINESS_RULE','ADMIN_ACCESS_LOCKED','El Administrador conserva acceso completo.');
  var id='UP-'+u.usuario_id+'-'+p.modulo+'-'+p.accion;
  var ex=dbFindById_('USUARIO_PERMISOS',id);
  if(p.heredar===true){ if(ex) dbDeleteById_('USUARIO_PERMISOS',id); }
  else {
    var obj={usuario_permiso_id:id,usuario_id:u.usuario_id,modulo:p.modulo,accion:p.accion,permitido:p.permitido!==false};
    if(ex) dbUpdateById_('USUARIO_PERMISOS',id,obj,ctx); else dbInsert_('USUARIO_PERMISOS',obj,ctx);
  }
  dbUpdateById_('USUARIOS',u.usuario_id,{session_version:asNumber_(u.session_version,1)+1},ctx,u.version);
  authUserCacheBump_(u.usuario_id); cacheBump_('roles');
  audit_('USERS','USER_PERMISSION','USUARIO',u.usuario_id,'Acceso individual actualizado',ex||null,p,ctx,'WARN');
  return getUserAccess_({usuario_id:u.usuario_id});
}


function setUserAccessAll_(p, ctx) {
  requireFields_(p,['usuario_id','items']);
  var u=dbFindById_('USUARIOS',p.usuario_id);
  if(!u) throw appError_('NOT_FOUND','USER_NOT_FOUND','Usuario no encontrado.');
  var role=dbFindById_('ROLES',u.rol_id);
  if(role && role.codigo==='ADMINISTRADOR') throw appError_('BUSINESS_RULE','ADMIN_ACCESS_LOCKED','El Administrador conserva acceso completo.');
  var allowed={}; userAccessCatalog_().forEach(function(x){allowed[x.modulo+':'+x.accion]=true;});
  dbDeleteWhere_('USUARIO_PERMISOS',function(r){return r.usuario_id===u.usuario_id;});
  var base=getRolePermissions_(u.rol_id), rows=[];
  (p.items||[]).forEach(function(x){
    var key=x.modulo+':'+x.accion; if(!allowed[key]) return;
    var baseValue=!!(base['*:*']||base[x.modulo+':*']||base[key]);
    var desired=x.permitido!==false;
    if(desired===baseValue) return;
    rows.push({usuario_permiso_id:'UP-'+u.usuario_id+'-'+x.modulo+'-'+x.accion,usuario_id:u.usuario_id,modulo:x.modulo,accion:x.accion,permitido:desired});
  });
  if(rows.length) dbInsertMany_('USUARIO_PERMISOS',rows,ctx);
  dbUpdateById_('USUARIOS',u.usuario_id,{session_version:asNumber_(u.session_version,1)+1},ctx,u.version);
  authUserCacheBump_(u.usuario_id); cacheBump_('roles');
  audit_('USERS','USER_PERMISSIONS_BULK','USUARIO',u.usuario_id,'Accesos individuales actualizados',null,{count:rows.length},ctx,'WARN');
  return getUserAccess_({usuario_id:u.usuario_id});
}
