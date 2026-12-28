function requireFields_(obj, fields) {
  fields.forEach(function(f) {
    if (obj[f] === undefined || obj[f] === null || obj[f] === '') throw appError_('VALIDATION', 'FIELD_REQUIRED', 'El campo ' + f + ' es obligatorio.');
  });
  return obj;
}

function assertEnum_(v, allowed, field) {
  if (allowed.indexOf(v) < 0) throw appError_('VALIDATION', 'INVALID_ENUM', 'Valor no permitido para ' + (field || 'campo') + '.');
  return v;
}

function assertPositive_(v, field, allowZero) {
  var n = Number(v);
  if (!isFinite(n) || (allowZero ? n < 0 : n <= 0)) throw appError_('VALIDATION', 'INVALID_NUMBER', 'Valor inválido para ' + (field || 'campo') + '.');
  return n;
}

function assertDate_(v, field) {
  var d = v instanceof Date ? v : new Date(v);
  if (isNaN(d.getTime())) throw appError_('VALIDATION', 'INVALID_DATE', 'Fecha inválida para ' + (field || 'campo') + '.');
  return d;
}

function assertEmail_(v) {
  if (!v) return '';
  var s = normalizeEmail_(v);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw appError_('VALIDATION', 'INVALID_EMAIL', 'Correo electrónico inválido.');
  return s;
}

function assertRecordVersion_(record, expected) {
  if (expected === undefined || expected === null) return;
  if (asNumber_(record.version, 1) !== asNumber_(expected, 1)) throw appError_('CONFLICT', 'VERSION_CONFLICT', 'El registro fue modificado por otro usuario. Actualiza la información.');
}
