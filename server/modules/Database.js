var GMS_DB_EXEC_SPREADSHEET_ = null;
var GMS_DB_EXEC_SHEETS_ = {};
var GMS_DB_EXEC_ROWS_ = {};
var GMS_DB_EXEC_TABLE_ROWS_ = {};
var GMS_DB_EXEC_COLUMN_VALUES_ = {};

function dbSpreadsheet_() {
  if (GMS_DB_EXEC_SPREADSHEET_) return GMS_DB_EXEC_SPREADSHEET_;
  var id = PropertiesService.getScriptProperties().getProperty('GMS_SPREADSHEET_ID');
  if (id) {
    GMS_DB_EXEC_SPREADSHEET_ = SpreadsheetApp.openById(id);
    return GMS_DB_EXEC_SPREADSHEET_;
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    GMS_DB_EXEC_SPREADSHEET_ = active;
    return GMS_DB_EXEC_SPREADSHEET_;
  }
  throw appError_('SYSTEM', 'DB_NOT_CONFIGURED', 'No se encontró el Spreadsheet de GMS CONTROL.');
}

function dbSheet_(table) {
  if (GMS_DB_EXEC_SHEETS_[table]) return GMS_DB_EXEC_SHEETS_[table];
  var s = dbSpreadsheet_().getSheetByName(schemaTable_(table).name);
  if (!s) throw appError_('SYSTEM', 'SHEET_NOT_FOUND', 'Hoja faltante: ' + table);
  GMS_DB_EXEC_SHEETS_[table] = s;
  return s;
}

function dbRowCacheGet_(table, id) {
  var bucket = GMS_DB_EXEC_ROWS_[table];
  if (!bucket || !bucket[String(id)]) return null;
  return Object.assign({}, bucket[String(id)]);
}

function dbRowCachePut_(table, id, obj) {
  if (!id || !obj) return;
  if (!GMS_DB_EXEC_ROWS_[table]) GMS_DB_EXEC_ROWS_[table] = {};
  GMS_DB_EXEC_ROWS_[table][String(id)] = Object.assign({}, obj);
}

function dbRowCacheClear_(table) {
  if (table) delete GMS_DB_EXEC_ROWS_[table];
  else GMS_DB_EXEC_ROWS_ = {};
}

function dbTableCacheClear_(table) {
  if (table) {
    delete GMS_DB_EXEC_TABLE_ROWS_[table];
    Object.keys(GMS_DB_EXEC_COLUMN_VALUES_).forEach(function(key) {
      if (key.indexOf(table + ':') === 0) delete GMS_DB_EXEC_COLUMN_VALUES_[key];
    });
  } else {
    GMS_DB_EXEC_TABLE_ROWS_ = {};
    GMS_DB_EXEC_COLUMN_VALUES_ = {};
  }
}

function dbHeaderMap_(table) {
  var key = cacheVKey_('schema', 'h:' + table), c = cacheGet_('schema', key);
  if (c) return c;
  var sh = dbSheet_(table), last = Math.max(sh.getLastColumn(), 1), vals = sh.getRange(1, 1, 1, last).getValues()[0], map = {
  };
  vals.forEach(function(h, i) {
    if (h) map[String(h)] = i;
  });
  cachePut_('schema', key, map, 1800);
  return map;
}

function dbRowToObject_(table, row, headers) {
  var h = headers || schemaTable_(table).headers, o = {
  };
  h.forEach(function(k, i) {
    o[k] = row[i] === undefined ? null : row[i];
  });
  return o;
}

function dbObjectToRow_(table, obj) {
  return schemaTable_(table).headers.map(function(h) {
    return obj[h] === undefined ? null : obj[h];
  });
}

function dbReadAll_(table) {
  if (GMS_DB_EXEC_TABLE_ROWS_[table]) {
    return GMS_DB_EXEC_TABLE_ROWS_[table].map(function(row) {
      return Object.assign({}, row);
    });
  }
  var sh = dbSheet_(table), n = sh.getLastRow();
  if (n < 2) {
    GMS_DB_EXEC_TABLE_ROWS_[table] = [];
    return [];
  }
  var cols = schemaTable_(table).headers.length;
  var rows = sh.getRange(2, 1, n - 1, cols).getValues().map(function(r) {
    return dbRowToObject_(table, r);
  });
  GMS_DB_EXEC_TABLE_ROWS_[table] = rows;
  return rows.map(function(row) {
    return Object.assign({}, row);
  });
}

function dbFindById_(table, id) {
  if (!id) return null;
  var cached = dbRowCacheGet_(table, id);
  if (cached) return cached;
  var t = schemaTable_(table), sh = dbSheet_(table), n = sh.getLastRow();
  if (n < 2) return null;
  var map = dbHeaderMap_(table), idx = map[t.pk];
  if (idx === undefined) throw appError_('SYSTEM', 'PK_MISSING', 'PK faltante en ' + table);
  var finder = sh.getRange(2, idx + 1, n - 1, 1).createTextFinder(String(id)).matchEntireCell(true).findNext();
  if (!finder) return null;
  var rowNum = finder.getRow(), row = sh.getRange(rowNum, 1, 1, t.headers.length).getValues()[0];
  var obj = dbRowToObject_(table, row);
  obj.__row = rowNum;
  dbRowCachePut_(table, id, obj);
  return Object.assign({}, obj);
}

function dbFindOne_(table, predicate) {
  var rows = dbReadAll_(table);
  for (var i = 0;
  i < rows.length;
  i++)if (predicate(rows[i])) return rows[i];
  return null;
}

function dbFilter_(table, predicate) {
  return dbReadAll_(table).filter(predicate);
}

function dbInsert_(table, obj, ctx) {
  var t = schemaTable_(table), now = now_(), pk = t.pk;
  obj = Object.assign({
  }, obj);
  if (!obj[pk]) obj[pk] = uuid_(pk.replace(/_id$/, '').toUpperCase());
  if (t.headers.indexOf('created_at') >= 0 && !obj.created_at) obj.created_at = now;
  if (t.headers.indexOf('created_by') >= 0 && !obj.created_by) obj.created_by = (ctx && ctx.usuarioId) || 'SYSTEM';
  if (t.versioned && !obj.version) obj.version = 1;
  var sh = dbSheet_(table), row = sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, t.headers.length).setValues([dbObjectToRow_(table, obj)]);
  dbTableCacheClear_(table);
  var cached = Object.assign({}, obj, { __row: row });
  dbRowCachePut_(table, obj[pk], cached);
  return obj;
}

function dbInsertMany_(table, items, ctx) {
  if (!items || !items.length) return [];
  var t = schemaTable_(table), now = now_(), out = items.map(function(x) {
    var o = Object.assign({
    }, x);
    if (!o[t.pk]) o[t.pk] = uuid_(t.pk.replace(/_id$/, '').toUpperCase());
    if (t.headers.indexOf('created_at') >= 0 && !o.created_at) o.created_at = now;
    if (t.headers.indexOf('created_by') >= 0 && !o.created_by) o.created_by = (ctx && ctx.usuarioId) || 'SYSTEM';
    if (t.versioned && !o.version) o.version = 1;
    return o;
  });
  var sh = dbSheet_(table), start = sh.getLastRow() + 1;
  sh.getRange(start, 1, out.length, t.headers.length).setValues(out.map(function(o) {
    return dbObjectToRow_(table, o);
  }));
  dbTableCacheClear_(table);
  out.forEach(function(o, i) {
    dbRowCachePut_(table, o[t.pk], Object.assign({}, o, { __row: start + i }));
  });
  return out;
}

function dbUpdateById_(table, id, patch, ctx, expectedVersion) {
  var t = schemaTable_(table), current = dbFindById_(table, id);
  if (!current) throw appError_('NOT_FOUND', 'RECORD_NOT_FOUND', 'Registro no encontrado.');
  if (t.versioned) assertRecordVersion_(current, expectedVersion);
  var next = Object.assign({
  }, current, patch);
  delete next.__row;
  if (t.headers.indexOf('updated_at') >= 0) next.updated_at = now_();
  if (t.headers.indexOf('updated_by') >= 0) next.updated_by = (ctx && ctx.usuarioId) || 'SYSTEM';
  if (t.versioned) next.version = asNumber_(current.version, 1) + 1;
  dbSheet_(table).getRange(current.__row, 1, 1, t.headers.length).setValues([dbObjectToRow_(table, next)]);
  dbTableCacheClear_(table);
  dbRowCachePut_(table, id, Object.assign({}, next, { __row: current.__row }));
  return next;
}

function dbUpsertByFields_(table, matchFields, obj, ctx) {
  var found = dbFindOne_(table, function(r) {
    return matchFields.every(function(f) {
      return String(r[f] || '') === String(obj[f] || '');
    });
  });
  return found ? dbUpdateById_(table, found[schemaTable_(table).pk], obj, ctx, found.version) : dbInsert_(table, obj, ctx);
}

function dbList_(table, opts) {
  opts = opts || {
  };
  var filters = opts.filters || {
  }, activeFilterKeys = Object.keys(filters).filter(function(k) {
    var f = filters[k];
    return !(f === undefined || f === null || f === '' || (Array.isArray(f) && !f.length));
  });
  var page = Math.max(1, asNumber_(opts.page, 1)), size = Math.min(100, Math.max(1, asNumber_(opts.pageSize, 25))), sh = dbSheet_(table),
  totalRows = Math.max(0, sh.getLastRow() - 1), t = schemaTable_(table);
  // Fast path: no filtering/search. Read only the requested window instead of the whole table.
  if (!opts.search && activeFilterKeys.length === 0 && (!opts.sortBy || opts.sortDir === 'desc')) {
    var total = totalRows, offset = (page - 1) * size;
    if (offset >= total) return {
      items: [],
      total: total,
      page: page,
      pageSize: size,
      totalPages: Math.ceil(total / size)
    };
    var count = Math.min(size, total - offset), startRow = Math.max(2, 2 + total - count - offset), values = sh.getRange(startRow, 1, count, t.headers.length).getValues();
    values.reverse();
    return {
      items: values.map(function(r) {
        return dbRowToObject_(table, r);
      }),
      total: total,
      page: page,
      pageSize: size,
      totalPages: Math.ceil(total / size)
    };
  }
  var rows = dbReadAll_(table);
  rows = rows.filter(function(r) {
    return activeFilterKeys.every(function(k) {
      var f = filters[k];
      if (Array.isArray(f)) return f.indexOf(r[k]) >= 0;
      return String(r[k]) === String(f);
    });
  });
  if (opts.search) {
    var q = normalizeSearch_(opts.search);
    rows = rows.filter(function(r) {
      return normalizeSearch_(Object.keys(r).map(function(k) {
        return r[k];
      }).join(' ')).indexOf(q) >= 0;
    });
  }
  if (opts.sortBy) {
    var k = opts.sortBy, dir = opts.sortDir === 'asc' ? 1 : -1;
    rows.sort(function(a, b) {
      if (a[k] === b[k]) return 0;
      return a[k] > b[k] ? dir : -dir;
    });
  }
  var total = rows.length, start = (page - 1) * size;
  return {
    items: rows.slice(start, start + size),
    total: total,
    page: page,
    pageSize: size,
    totalPages: Math.ceil(total / size)
  };
}

function dbDeleteLogical_(table, id, ctx, expectedVersion) {
  return dbUpdateById_(table, id, {
    estado: 'INACTIVO'
  }, ctx, expectedVersion);
}



function dbDeleteById_(table, id) {
  if (!id) return false;
  var current = dbFindById_(table, id);
  if (!current) return false;
  dbSheet_(table).deleteRow(current.__row);
  // Al eliminar físicamente una fila cambian los números de las filas siguientes.
  dbRowCacheClear_();
  dbTableCacheClear_();
  return true;
}

function dbDeleteWhere_(table, predicate) {
  var sh = dbSheet_(table), n = sh.getLastRow() - 1;
  if (n <= 0) return 0;
  var t = schemaTable_(table);
  var values = sh.getRange(2, 1, n, t.headers.length).getValues();
  var rows = [];
  values.forEach(function(raw, index) {
    if (predicate(dbRowToObject_(table, raw))) rows.push(index + 2);
  });
  if (!rows.length) return 0;

  rows.sort(function(a, b) { return a - b; });
  var groups = [];
  var start = rows[0], prev = start;
  for (var i = 1; i < rows.length; i++) {
    if (rows[i] === prev + 1) {
      prev = rows[i];
    } else {
      groups.push([start, prev]);
      start = prev = rows[i];
    }
  }
  groups.push([start, prev]);
  groups.reverse().forEach(function(group) {
    sh.deleteRows(group[0], group[1] - group[0] + 1);
  });
  dbRowCacheClear_();
  dbTableCacheClear_();
  return rows.length;
}

function dbColumnValues_(table, field) {
  var key = table + ':' + field;
  if (GMS_DB_EXEC_COLUMN_VALUES_[key]) return GMS_DB_EXEC_COLUMN_VALUES_[key];
  var sh = dbSheet_(table), n = sh.getLastRow() - 1;
  if (n <= 0) {
    GMS_DB_EXEC_COLUMN_VALUES_[key] = [];
    return [];
  }
  var idx = dbHeaderMap_(table)[field];
  if (idx === undefined) throw appError_('SYSTEM', 'FIELD_NOT_FOUND', 'Campo no encontrado: ' + field);
  var values = sh.getRange(2, idx + 1, n, 1).getValues();
  GMS_DB_EXEC_COLUMN_VALUES_[key] = values;
  return values;
}

function dbRowsByFieldValues_(table, field, values) {
  var sh = dbSheet_(table), n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  var map = dbHeaderMap_(table), idx = map[field];
  if (idx === undefined) throw appError_('SYSTEM', 'FIELD_NOT_FOUND', 'Campo no encontrado: ' + field);
  var allowed = {
  };
  (Array.isArray(values) ? values : [values]).forEach(function(v) {
    allowed[String(v)] = true;
  });
  var col = dbColumnValues_(table, field), rows = [];
  for (var i = 0;
  i < col.length;
  i++)if (allowed[String(col[i][0])]) rows.push(i + 2);
  return dbReadRowsByNumbers_(table, rows);
}

function dbReadRowsByNumbers_(table, rowNumbers) {
  if (!rowNumbers.length) return [];
  rowNumbers = rowNumbers.slice().sort(function(a, b) {
    return a - b;
  });
  var groups = [], start = rowNumbers[0], prev = start;
  for (var i = 1;
  i < rowNumbers.length;
  i++) {
    if (rowNumbers[i] === prev + 1) {
      prev = rowNumbers[i];
      continue;
    }
    groups.push([start, prev]);
    start = prev = rowNumbers[i];
  }
  groups.push([start, prev]);
  var sh = dbSheet_(table), cols = schemaTable_(table).headers.length, out = [];
  groups.forEach(function(g) {
    sh.getRange(g[0], 1, g[1] - g[0] + 1, cols).getValues().forEach(function(r) {
      out.push(dbRowToObject_(table, r));
    });
  });
  return out;
}

function dbDateRange_(table, dateField, start, end) {
  var sh = dbSheet_(table), n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  var map = dbHeaderMap_(table), idx = map[dateField];
  if (idx === undefined) throw appError_('SYSTEM', 'FIELD_NOT_FOUND', 'Campo de fecha no encontrado: ' + dateField);
  var a = new Date(start), b = new Date(end), col = dbColumnValues_(table, dateField), rows = [];
  for (var i = 0;
  i < col.length;
  i++) {
    var v = col[i][0];
    if (!v) continue;
    var d = v instanceof Date ? v : new Date(v);
    if (!isNaN(d.getTime()) && d >= a && d <= b) rows.push(i + 2);
  }
  return dbReadRowsByNumbers_(table, rows);
}

function dbFindManyByIds_(table, ids) {
  if (!ids || !ids.length) return [];
  var t = schemaTable_(table), wanted = {
  };
  ids.forEach(function(id) {
    wanted[String(id)] = true;
  });
  var sh = dbSheet_(table), n = sh.getLastRow() - 1;
  if (n <= 0) return [];
  var idx = dbHeaderMap_(table)[t.pk], col = dbColumnValues_(table, t.pk), rows = [];
  for (var i = 0;
  i < col.length;
  i++)if (wanted[String(col[i][0])]) rows.push(i + 2);
  return dbReadRowsByNumbers_(table, rows);
}
