function now_() {
  return new Date();
}

function toIso_(value) {
  if (value === null || value === undefined || value === '') return null;
  var d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return String(value);
  return Utilities.formatDate(d, GMS.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function dateKey_(value) {
  var d = value instanceof Date ? value : new Date(value);
  return Utilities.formatDate(d, GMS.TZ, 'yyyy-MM-dd');
}


function timeHHmm_(value, fallback) {
  if (value === null || value === undefined || value === '') {
    return fallback === undefined ? '' : fallback;
  }

  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, GMS.TZ, 'HH:mm');
  }

  var text = String(value).trim();
  var direct = text.match(/^([01]\d|2[0-3]):([0-5]\d)(?::\d{2})?$/);
  if (direct) {
    return direct[1] + ':' + direct[2];
  }

  var parsed = new Date(text);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, GMS.TZ, 'HH:mm');
  }

  return fallback === undefined ? '' : fallback;
}

function timeMinutes_(value) {
  var hhmm = timeHHmm_(value, '');
  if (!hhmm) return NaN;
  var parts = hhmm.split(':');
  return Number(parts[0]) * 60 + Number(parts[1]);
}

function dateAtTime_(dateValue, timeValue) {
  var day = dateKey_(dateValue);
  var hhmm = timeHHmm_(timeValue, '');

  if (!hhmm) {
    throw appError_(
      'VALIDATION',
      'TIME_INVALID',
      'La hora configurada no es válida.'
    );
  }

  var offsetProbe = new Date(day + 'T12:00:00Z');
  var offset = Utilities.formatDate(offsetProbe, GMS.TZ, 'XXX');
  var result = new Date(day + 'T' + hhmm + ':00' + offset);

  if (isNaN(result.getTime())) {
    throw appError_(
      'VALIDATION',
      'DATETIME_INVALID',
      'No fue posible interpretar la fecha y hora configuradas.'
    );
  }

  return result;
}

function startOfDay_(value) {
  var s = Utilities.formatDate(value instanceof Date ? value : new Date(value), GMS.TZ, 'yyyy-MM-dd');
  return new Date(s + 'T00:00:00-05:00');
}

function endOfDay_(value) {
  var s = Utilities.formatDate(value instanceof Date ? value : new Date(value), GMS.TZ, 'yyyy-MM-dd');
  return new Date(s + 'T23:59:59-05:00');
}

function asNumber_(v, def) {
  var n = Number(v);
  return isFinite(n) ? n : (def === undefined ? 0 : def);
}

function asBool_(v) {
  return v === true || String(v).toLowerCase() === 'true' || v === 1 || v === '1';
}

function cleanText_(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

function normalizeSearch_(v) {
  return cleanText_(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9@._ -]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizePlate_(v) {
  return normalizeSearch_(v).replace(/\s+/g, '');
}

function normalizePhone_(v) {
  return cleanText_(v).replace(/\D/g, '');
}

function normalizeEmail_(v) {
  return cleanText_(v).toLowerCase();
}

function normalizeDocument_(v) {
  return cleanText_(v).replace(/[.\s-]/g, '');
}

function uuid_(prefix) {
  return (prefix ? prefix + '-' : '') + Utilities.getUuid();
}

function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  return bytes.map(function(b) {
    var x = (b < 0 ? b + 256 : b).toString(16);
    return x.length === 1 ? '0' + x : x;
  }).join('');
}

function hmacHex_(text, key) {
  var bytes = Utilities.computeHmacSha256Signature(String(text), String(key), Utilities.Charset.UTF_8);
  return bytes.map(function(b) {
    var x = (b < 0 ? b + 256 : b).toString(16);
    return x.length === 1 ? '0' + x : x;
  }).join('');
}

function randomToken_(bytes) {
  var parts = [];
  for (var i = 0;
  i < (bytes || 32);
  i += 16) parts.push(Utilities.getUuid().replace(/-/g, ''));
  return parts.join('').slice(0, (bytes || 32) * 2);
}

function jsonSafe_(value) {
  if (value instanceof Date) return toIso_(value);
  if (Array.isArray(value)) return value.map(jsonSafe_);
  if (value && typeof value === 'object') {
    var o = {
    };
    Object.keys(value).forEach(function(k) {
      o[k] = jsonSafe_(value[k]);
    });
    return o;
  }
  return value === undefined ? null : value;
}

function parseJson_(text, fallback) {
  try {
    return text ? JSON.parse(text) : fallback;
  } catch (e) {
    return fallback;
  }
}

function money_(v) {
  return Math.round(asNumber_(v, 0));
}

function pad6_(n) {
  return String(n).padStart(6, '0');
}

function overlaps_(a1, a2, b1, b2) {
  return new Date(a1) < new Date(b2) && new Date(a2) > new Date(b1);
}

function unique_(arr) {
  var m = {
  };
  return arr.filter(function(x) {
    var k = String(x);
    if (m[k]) return false;
    m[k] = true;
    return true;
  });
}

function clone_(o) {
  return JSON.parse(JSON.stringify(jsonSafe_(o)));
}
