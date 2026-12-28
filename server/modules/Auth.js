function authSecret_() {
  var p = PropertiesService.getScriptProperties(), s = p.getProperty('GMS_AUTH_SECRET');
  if (!s) {
    s = randomToken_(48);
    p.setProperty('GMS_AUTH_SECRET', s);
  }
  return s;
}

function passwordHash_(password, salt) {
  var rounds = 1200, key = authSecret_(), x = String(password) + '|' + salt;
  for (var i = 0;
  i < rounds;
  i++)x = hmacHex_(x + '|' + i, key);
  return x;
}

function createPassword_(password) {
  if (!password || String(password).length < 8) throw appError_('VALIDATION', 'PASSWORD_WEAK', 'La contraseña debe tener al menos 8 caracteres.');
  var salt = randomToken_(16);
  return {
    salt: salt,
    hash: passwordHash_(password, salt)
  };
}

function authLogin_(payload) {
  requireFields_(payload, ['username', 'password']);
  var username = normalizeSearch_(payload.username).replace(/\s/g, ''), u = dbFindOne_('USUARIOS', function(r) {
    return normalizeSearch_(r.username).replace(/\s/g, '') === username;
  });
  if (!u || u.estado !== 'ACTIVO') throw appError_('AUTH', 'AUTH_INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos.');
  if (u.locked_until && new Date(u.locked_until) > now_()) throw appError_('AUTH', 'AUTH_LOCKED', 'Usuario temporalmente bloqueado.');
  var hash = passwordHash_(payload.password, u.password_salt);
  if (hash !== u.password_hash) {
    var attempts = asNumber_(u.failed_attempts, 0) + 1, patch = {
      failed_attempts: attempts
    };
    if (attempts >= asNumber_(getConfig_('SEGURIDAD', 'login_intentos_max', null, 5), 5)) patch.locked_until = new Date(now_().getTime() + asNumber_(getConfig_('SEGURIDAD', 'login_bloqueo_min', null, 15), 15) * 60000);
    dbUpdateById_('USUARIOS', u.usuario_id, patch, {
      usuarioId: u.usuario_id
    }, u.version);
    audit_('AUTH', 'LOGIN_FAILURE', 'USUARIO', u.usuario_id, 'Intento de inicio de sesión fallido', null, null, {
      usuarioId: u.usuario_id,
      sedeId: GMS.DEFAULT_SEDE_ID
    }, 'WARN');
    throw appError_('AUTH', 'AUTH_INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos.');
  }
  var token = randomToken_(48), expires = new Date(now_().getTime() + 8 * 60 * 60 * 1000), session = {
    usuarioId: u.usuario_id,
    rolId: u.rol_id,
    sedeId: GMS.DEFAULT_SEDE_ID,
    sessionVersion: asNumber_(u.session_version, 1),
    expiresAt: expires.getTime()
  };
  var sk = 'sess:' + sha256Hex_(token), raw = JSON.stringify(session);
  CacheService.getScriptCache().put(sk, raw, 21600);
  PropertiesService.getScriptProperties().setProperty('SESS_' + sha256Hex_(token), raw);
  dbUpdateById_('USUARIOS', u.usuario_id, {
    failed_attempts: 0,
    locked_until: '',
    last_login_at: now_()
  }, {
    usuarioId: u.usuario_id
  }, u.version);
  return {
    token: token,
    expiresAt: toIso_(expires),
    user: userDto_(u),
    passwordChangeRequired: asBool_(u.password_change_required)
  };
}


function authUserCached_(usuarioId) {
  var key = 'auth-user:' + String(usuarioId || '');
  var cache = CacheService.getScriptCache();
  var raw = cache.get(key);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch (_) {
    }
  }
  var user = dbFindById_('USUARIOS', usuarioId);
  if (user) {
    var safe = Object.assign({}, user);
    delete safe.__row;
    cache.put(key, JSON.stringify(jsonSafe_(safe)), 90);
    return safe;
  }
  return null;
}

function authUserCacheBump_(usuarioId) {
  if (usuarioId) CacheService.getScriptCache().remove('auth-user:' + String(usuarioId));
}

function authContext_(token, requestId) {
  if (!token) throw appError_('AUTH', 'AUTH_SESSION_REQUIRED', 'Debes iniciar sesión.');
  var sid = sha256Hex_(token), sk = 'sess:' + sid, raw = PropertiesService.getScriptProperties().getProperty('SESS_' + sid);
  // La propiedad es la fuente de verdad: no refrescar caché ni aceptar una sesión eliminada.
  if (!raw) throw appError_('AUTH', 'AUTH_SESSION_EXPIRED', 'La sesión expiró. Inicia sesión nuevamente.');
  var s = JSON.parse(raw);
  if (s.expiresAt < Date.now()) throw appError_('AUTH', 'AUTH_SESSION_EXPIRED', 'La sesión expiró.');
  var u = dbFindById_('USUARIOS',s.usuarioId);
  if (!u || u.estado !== 'ACTIVO' || asNumber_(u.session_version, 1) !== asNumber_(s.sessionVersion, 1)) throw appError_('AUTH', 'AUTH_SESSION_EXPIRED', 'La sesión ya no es válida.');
  return {
    requestId: requestId || '',
    usuarioId: u.usuario_id,
    rolId: u.rol_id,
    sedeId: s.sedeId || GMS.DEFAULT_SEDE_ID,
    permissions: getUserPermissions_(u.usuario_id, u.rol_id),
    user: u
  };
}

function authLogout_(token) {
  if (token) {
    var sid = sha256Hex_(token);
    CacheService.getScriptCache().remove('sess:' + sid);
    PropertiesService.getScriptProperties().deleteProperty('SESS_' + sid);
  }
  return true;
}

function cleanupExpiredSessions_() {
  var p = PropertiesService.getScriptProperties(), all = p.getProperties(), now = Date.now();
  Object.keys(all).filter(function(k) {
    return k.indexOf('SESS_') === 0;
  }).forEach(function(k) {
    var s = parseJson_(all[k], null);
    if (!s || asNumber_(s.expiresAt, 0) < now) p.deleteProperty(k);
  });
}

function userDto_(u) {
  return {
    usuario_id: u.usuario_id,
    username: u.username,
    email: u.email,
    nombre_mostrar: u.nombre_mostrar,
    rol_id: u.rol_id,
    personal_id: u.personal_id || '',
    estado: u.estado
  };
}

function changeOwnPassword_(payload, ctx) {
  requireFields_(payload, ['newPassword']);
  var p = createPassword_(payload.newPassword), u = dbFindById_('USUARIOS', ctx.usuarioId);
  var updated = dbUpdateById_('USUARIOS', u.usuario_id, {
    password_hash: p.hash,
    password_salt: p.salt,
    password_change_required: false,
    session_version: asNumber_(u.session_version, 1) + 1
  }, ctx, u.version);
  authUserCacheBump_(u.usuario_id);
  return updated;
}
