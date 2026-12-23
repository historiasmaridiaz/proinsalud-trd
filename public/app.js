'use strict';

const $ = s => document.querySelector(s),
  dialog = $('dialog'),
  esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'),
  norm = v => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(),
  has = (v, q) => norm(v).includes(norm(q)),
  uid = () => crypto.randomUUID(),
  clone = structuredClone,
  now = () => new Date().toLocaleString('es-CO'),
  cmp = (a, b) => String(a).localeCompare(String(b), 'es', {
    numeric: true
  });
const icons = ['M3 4h18v16H3z M3 10h18M3 15h18M9 10v10', 'M14 5l5 5M4 20l5-1L21 7l-5-5L4 14z', 'M12 5v14M5 12h14M3 3h18v18H3z', 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8', 'M9 2h6v5H9zM12 7v5M5 17v-5h14v5M2 17h6v5H2zM16 17h6v5h-6z', 'M2 5h8l2 3h10v12H2z M2 11h20', 'M3 12a9 9 0 1 1 3 7M3 6v6h6M12 7v6l4 2', 'M4 4h14l3 3v14H3V4zM8 4v6h8V4M7 21v-7h10v7', 'M4 5h16M4 12h16M4 19h16', 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5'];
const ico = i => '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="' + icons[i] + '"/></svg>';
const pages = ['Consulta TRD', 'Actualización TRD', 'Creación TRD', 'Entrevistas', 'Organigrama', 'Clasificación CCD', 'Historial', 'Datos y respaldo', 'Ajustes', 'IA archivística'],
  routes = ['trd_manager', 'actualizacion_trd', 'creacion_trd', 'entrevistas_trd', 'organigrama_trd', 'ccd', 'historial', 'respaldo', 'ajustes', 'ia_archivistica'];
let db,
  base,
  area = '1003',
  page = Math.max(0, routes.indexOf(location.pathname.split('/').pop().split('.')[0])),
  actions = [],
  timer,
  token,
  rev,
  key = 'proinsalud.v1',
  dirty = false,
  busy = false,
  authSession = null;
let cloudBase=null, cloudConflict=false, cloudStatus="", authExpired=false, refreshFlight=null;
let lastSync58=null,lastError58="",lastDelta58=null,graphDragging58=false;
let portfolio=null, period=null, viewDrafts=false, dashboardMode=true; // V5.6: tras autenticación, inicio en el dashboard de periodos.
const locked=()=>!!portfolio && (portfolio.periods[period].closed || period==='2024-2025');
const orgLocked=()=>locked() || !!(portfolio && db.organigramApproval);
const writable=()=>!locked() || (notify('Periodo cerrado: solo consulta.'),false);
const orgWritable=()=>!orgLocked() || (notify('Organigrama cerrado o aprobado. Reabre antes de modificar.'),false);
const payload=()=>portfolio||db;
const periodKeys=()=>Object.keys(portfolio.periods).sort((a,b)=>Number(a.slice(0,4))-Number(b.slice(0,4)));
const latestPeriod=()=>periodKeys().at(-1);
const consultation=()=>viewDrafts&&!locked()?{...db.trd_data,...db.drafts}:db.trd_data;
const updateAreas=()=>areas().filter(([a])=>Object.hasOwn(db.trd_data,a)||Object.hasOwn(db.drafts,a));
const updatePicker=(v,fn)=>select('Dependencia',updateAreas(),v,fn);

const btn = (label, fn, cls = '', icon) => (locked() && /^(Crear TRD|Ir a actualización|Editar|Trasladar|Nueva dependencia|Nuevo registro|\+ Subserie|Retirar|Encabezado|Restaurar$)/i.test(label) ? '' : '<button type="button" class="' + cls + '" data-action="' + (actions.push(fn) - 1) + '">' + (icon == null ? '' : ico(icon)) + label + '</button>'),
  tag = (t, c = t) => '<span class="tag ' + esc(c.replace('/', '')) + '">' + esc(t) + '</span>',
  row = s => '<div class="row">' + s + '</div>',
  bar = s => '<div class="bar">' + s + '</div>',
  card = s => '<div class="card">' + s + '</div>',
  info = s => '<div class="info">' + s + '</div>',
  grid = s => '<div class="grid">' + s + '</div>',
  field = (t, n, v = '', attrs = '') => '<label>' + t + '<input name="' + n + '" value="' + esc(v) + '" ' + attrs + '></label>',
  ta = (t, n, v = '', rows = 4, attrs = '') => '<label>' + t + '<textarea name="' + n + '" rows="' + rows + '" ' + attrs + '>' + esc(v) + '</textarea></label>',
  check = (t, n, v, on) => '<label><input type="checkbox" name="' + n + '" value="' + esc(v) + '" ' + (on ? 'checked' : '') + '> ' + esc(t) + '</label>',
  opts = (list, v) => list.map(([id, t]) => '<option value="' + esc(id) + '" ' + (id === v ? 'selected' : '') + '>' + esc(t) + '</option>').join(''),
  select = (n, list, v, fn) => '<select aria-label="' + esc(n) + '" name="' + n + '" ' + (fn ? 'data-change="' + (actions.push(fn) - 1) + '"' : '') + '>' + opts(list, v) + '</select>',
  search = (label, v, fn) => '<input class="grow" type="search" placeholder="' + label + '" aria-label="' + label + '" value="' + esc(v) + '" data-input="' + (actions.push(fn) - 1) + '">';
document.onclick = e => {
  let b = e.target.closest('[data-action]');
  if(b && inlineEdit && !b.closest('#inline-edit') && !dialog.open){if(!confirm('¿Descartar la edición tabular sin guardar?'))return;inlineEdit=null;$('#inline-edit')?.remove?.();}
  if (b && editingTime && !b.closest('#fast tr.editing') && !dialog.open) {
    if (!confirm('¿Descartar la edición de plazos actual?')) return;
    const fn = actions[b.dataset.action];
    editingTime = null;
    render();
    fn(b);
    return;
  }
  if (b) actions[b.dataset.action](b);else if (!e.target.closest('aside')) $('aside')?.classList.remove('show');
};
document.onchange = e => {
  if(inlineEdit && e.target.dataset.change && !e.target.closest('#inline-edit') && !dialog.open){if(!confirm('¿Descartar la edición tabular sin guardar?')){let opt=[...e.target.options].find(o=>o.defaultSelected);e.target.value=opt?.value||'';return;}inlineEdit=null;$('#inline-edit')?.remove?.();}
  if (editingTime && e.target.dataset.change && !dialog.open) {
    if (!confirm('¿Descartar la edición de plazos actual?')) {
      e.target.value = page === 2 ? creation : area;
      return;
    }
    editingTime = null;
  }
  if (e.target.dataset.change) actions[e.target.dataset.change](e.target.value);
};
document.oninput = e => {
  if(inlineEdit && e.target.dataset.input && !e.target.closest('#inline-edit') && !dialog.open){if(!confirm('¿Descartar la edición tabular sin guardar?')){e.target.value=e.target.defaultValue;return;}inlineEdit=null;$('#inline-edit')?.remove?.();}
  if (e.target.dataset.input) actions[e.target.dataset.input](e.target.value);
};
function notify(t) {
  clearTimeout(timer);
  $('#notice').textContent = t;
  timer = setTimeout(() => $('#notice').textContent = '', 5000);
}
function modal(t, s, submit, label = 'Guardar') {
  dialog.className = submit ? 'formdialog' : '';
  let modified = false;
  const discard = () => !modified || confirm('¿Descartar los cambios sin guardar?');
  dialog.oncancel = e => {
    if (!discard()) e.preventDefault();
  };
  dialog.oninput = () => {
    modified = !!submit;
  };
  dialog.onclick = e => {
    if (e.target.closest('#types button, .add-type button')) modified = true;
  };
  dialog.innerHTML = bar('<h2>' + esc(t) + '</h2>' + btn('Cerrar ×', () => {
    if (discard()) dialog.close();
  }, 'plain')) + '<form>' + s + (submit ? '<div class="row end">' + btn('Cancelar', () => {
    if (discard()) dialog.close();
  }) + '<button type="submit" class="primary">' + label + '</button></div>' : '') + '</form>';
  dialog.querySelector('form').onsubmit = e => {
    e.preventDefault();
    if (submit) {
      const f = new FormData(e.target);
      if (submit(Object.fromEntries(f), f) !== false) dialog.close();
    }
  };
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
const org = () => db.organigrama,
  node = a => org().find(o => o.id === a),
  label = a => [node(a)?.code, node(a)?.name].filter(Boolean).join(' ') || 'Sin superior',
  areas = () => org().filter(o => o.code).sort((a, b) => cmp(a.code, b.code)).map(o => [o.id, label(o.id)]),
  publishedAreas = () => areas().filter(([a]) => Object.hasOwn(consultation(),a)),
  publishedPicker = (v, fn, all = false) => select('Dependencia', [...(all ? [['', viewDrafts&&!locked()?'Todas las TRD de trabajo':'Todas las TRD publicadas']] : []), ...publishedAreas()], v, fn),
  picker = (v, fn, all = false) => select('Dependencia', [...(all ? [['', 'Todas las dependencias']] : []), ...areas()], v, fn),
  code = (a, r) => [node(a).code, r.s, r.u].filter(Boolean).join('.'),
  meta = a => ({
    entity: 'PROINSALUD',
    ...db.meta[a],
    unit: db.meta[a]?.unit || (a === '1003' && node(a)?.parent === '1000' && label('1000') === '1000 Gerente General' ? '1000 GESTIÓN DOCUMENTAL Y CALIDAD' : label(node(a)?.parent))
  }),
  heading = a => '<small>Entidad productora</small><b>' + esc(meta(a).entity) + '</b><small>Unidad administrativa · ' + esc(meta(a).unit) + '</small><h2>Oficina productora · ' + esc(label(a)) + '</h2>',
  legend = '<small>P · Papel &nbsp; EL · Electrónico &nbsp; D · Digitalizado &nbsp; CT · Conservación total &nbsp; E · Eliminación &nbsp; M/D · Microfilmación o digitalización &nbsp; S · Selección</small>';
function save() {
  dirty=true; updateCloudStatus('Cambios pendientes'); scheduleCloud();
  return cache();
}

function log(a, what, why = '', data = {}) {
  db.trd_changelog.unshift({
    id:uid(),a,
    what,
    why,
    time: now(),
    ...data
  });
  save();
}
function go(i, a) {
  if(audioDeleting)return notify('Espera a que termine la eliminación de audio.');
  dashboardMode=false;
  if(locked() && [1,2,3,9].includes(i)) {notify("Periodo histórico: solo consulta");return;}
  if(capture||openingMic||closingMic){notify('Pausa o finaliza la grabación antes de cambiar de módulo.');return;}
  speechStop();if(dialog.open)dialog.close();
  page = i;
  if (a) area = a;
  if (i === 0) {
    clearFilters();
    filterArea = a || '';
  }
  if (i === 2) creation = a || '';
  if (i === 3) {interview = null;voiceStatus='';speechStatus='';}
  if (i === 5) {
    ccdArea = a || '';
    ccdSection = '';
    cq = '';resetCCDColumns();
  }
  quickMode = false;
  editingTime = null;
  inlineEdit = null;
  if(i===1 && !updateAreas().some(([id])=>id===area)) area=updateAreas()[0]?.[0] || '';
  dialog.close();
  history.replaceState(null, '', './' + routes[i] + '.html');
  render();
  scrollTo(0, 0);
}
function render() {
  if(dashboardMode){actions=[];$('#shell').innerHTML=dashboardView();return;}
  if(locked()&&[1,2,3,9].includes(page))page=0;
  const scrolls = [...(document.querySelectorAll?.('main .scroll') || [])].map(el => [el.scrollTop, el.scrollLeft]);
  const samePage = $('main')?.dataset?.page === String(page);
  actions = [];
  $('#shell').innerHTML = '<aside>' + bar('<div class="brand"><div class="icon">' + ico(5) + '</div><div>PROINSALUD<span>Gestión documental</span></div></div>' + btn('×', () => $('aside').classList.remove('show'), 'mobile')) + btn('Periodos',showDashboard,'home-nav',5) + periodNav() + [0,1,2,3,9,4,5,6,7,8].map(i => {const p=pages[i];return (locked() && [1,2,3,9].includes(i) ? '' : (i === 0 ? '<small>Tablas de retención</small>' : i === 3 ? '<small>Institución</small>' : i === 6 ? '<small>Administración</small>' : i === 8 ? '<small>Configuración</small>' : '') + btn(p, () => go(i), page === i ? 'current' : '', i))}).join('') + '</aside><main><header>' + row(btn('', () => $('aside').classList.toggle('show'), 'mobile', 8) + '<span class="desktop">'+esc(period||'Gestión documental')+' &nbsp; / &nbsp;</span><b>' + pages[page] + '</b>') + row('<span id="cloud-revision">'+tag(token ? 'Supabase · v' + rev : authExpired?'Sesión vencida':'Modo local', token?'good':'warn')+'</span>' + (token ? btn('<span id="cloud">' + esc(cloudStatus || (dirty ? 'Sincronizar •' : 'Sincronizado ✓')) + '</span>', sync, 'plain') + btn('Salir', logout, 'plain') : authExpired?btn('Volver a ingresar', reconnect, 'plain'):'') ) + '</header><section>' + periodBanner() + [consult, () => editor(false), () => editor(true), voice, chart, classification, historyView, backup, ajustesView, analysisView59][page]() + '</section></main>';
  if ($('main')?.dataset) $('main').dataset.page = String(page);
  if (samePage) document.querySelectorAll?.('main .scroll').forEach((el, i) => {
    if (scrolls[i]) {
      el.scrollTop = scrolls[i][0];
      el.scrollLeft = scrolls[i][1];
    }
  });
  if (page === 3 && !locked()) bindVoice();
  if (page === 9 && !locked()) bindAnalysis59();
  bindInline();
  if(page===4&&visual&&period==='2026')bindGraph();
}
function download(name, body, type = 'text/plain') {
  let a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], {
    type
  }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function csv(name, rows) {
  download(name + '.csv', '\ufeff' + rows.map(r => r.map(x => '"' + String(x ?? '').replace(/^([\s]*[=+@-])/, "'$1").replaceAll('"', '""') + '"').join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}
function table(h, rows) {
  return '<table><thead><tr>' + h.map(t => '<th>' + esc(t) + '</th>').join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(t => '<td>' + t + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
}
const scrollBox = s => '<div class="scroll">' + s + '</div>',
  title = (t, sub = '', buttons = '') => bar('<div><h1>' + t + '</h1><p class="muted">' + sub + '</p></div>' + row(buttons)),
  docs = r => r.docs.map(d => d.name + ' (' + [d.p ? 'P' : '', d.el ? 'EL ' + d.el : '', d.d ? 'D' : ''].filter(Boolean).join(', ') + ')').join('\n'),
  supports = ['P', 'EL', 'D'],
  finals = ['CT', 'E', 'M/D', 'S'],
  cols = ['Código', 'Dependencia / Serie / Subserie', ...supports, 'Gestión', 'Central', ...finals, 'Procedimiento', 'Novedad'];
const values = (a, r) => [code(a, r), [label(a), r.title, r.name].filter(Boolean).join(' / '), ...supports.map(v => r.sup.includes(v) ? 'X' : ''), r.g, r.c, ...finals.map(v => r.f.includes(v) ? v : ''), r.proc, r.status],
  records = () => Object.entries(consultation()).flatMap(([a, list]) => list.map(r => ({
    a,
    r,
    v: values(a, r)
  }))),
  exportRows = list => csv('TRD', [[...cols, 'Tipos documentales'], ...list.map(({
    a,
    r
  }) => [...values(a, r), docs(r)])]);
let institutionalView=true, filterArea = '',
  q = '',
  filters = {},
  sortBy = -1,
  dir = 1,
  limit = 50,
  issues = false;
function clearFilters() {
  institutionalView=true;
  filterArea = q = '';
  filters = {};
  sortBy = -1;
  dir = 1;
  limit = 50;
  issues = false;
}
const issue = (a, r) => !r.sup.length || !r.proc || !r.f.length || r.g === '' || r.c === '' || !db.ccd.some(x => x.area === a && x.s === r.s && x.u === r.u);
function filtered(skip = -1) {
  let list = records().filter(({
    a,
    r,
    v
  }) => (!filterArea || a === filterArea) && (!issues || issue(a, r)) && (!q || has(v.join(' ') + docs(r), q)) && Object.entries(filters).every(([i, f]) => +i === skip || f.includes(v[i])));
  if (sortBy >= 0) list.sort((x, y) => dir * cmp(x.v[sortBy], y.v[sortBy]));
  return list;
}
function filter(i) {
  let all = [...new Set(filtered(i).map(x => x.v[i]))].sort(cmp),
    set = new Set(filters[i] || all),
    visible = all;
  function draw() {
    $('#choices').innerHTML = visible.map(v => check(v || '(Vacío)', 'val', v, set.has(v))).join('');
    $('#all').checked = visible.every(v => set.has(v));
  }
  modal(cols[i], row([1, -1].map(d => btn(d === 1 ? '↑ Ascendente' : '↓ Descendente', () => {
    sortBy = i;
    dir = d;
    dialog.close();
    render();
  })).join('') + btn('Quitar filtro', () => {
    delete filters[i];
    dialog.close();
    render();
  })) + row(search('Buscar valores', '', x => {
    visible = all.filter(t => has(t, x));
    draw();
  })) + '<label><input type="checkbox" id="all"> Seleccionar todo</label><div style="max-height:40vh;overflow:auto" class="wrap" id="choices"></div>', () => {
    if (all.every(v => set.has(v))) delete filters[i];else filters[i] = [...set];
    limit = 50;
    render();
  }, 'Aplicar filtro');
  draw();
  $('#choices').onchange = e => {
    let v = e.target.value;
    e.target.checked ? set.add(v) : set.delete(v);
    $('#all').checked = visible.every(v => set.has(v));
  };
  $('#all').onchange = e => {
    visible.forEach(v => e.target.checked ? set.add(v) : set.delete(v));
    draw();
  };
}
function quality(a, r) {
  return [(!r.g || !r.c) && 'Plazo pendiente', !r.f.length && 'Falta disposición', !r.sup.length && 'Falta soporte', !r.proc && 'Falta procedimiento', !db.ccd.some(t => t.area === a && keyOf(t) === keyOf(r)) && 'Sin código equivalente en CCD'].filter(Boolean).join(' · ');
}
function detail(a, r) {
  modal('Ficha técnica · ' + code(a, r), heading(a) + (issue(a, r) ? '<div class="info warn">' + quality(a, r) + '</div>' : '') + info('<b>' + esc(r.title) + ' · ' + esc(r.name) + '</b><p>Gestión / Central en años · ' + esc(r.g || 'Pendiente') + ' / ' + esc(r.c || 'Pendiente') + '</p>' + esc(r.sup.join(' · ')) + ' ' + r.f.map(v => tag(v)).join(' ')) + legend + '<h3>Procedimiento y referencia normativa del registro</h3><p class="wrap">' + esc(r.proc || 'Pendiente') + '</p><h3>Tipos documentales</h3><p class="wrap">' + esc(docs(r)) + '</p><small>Origen · ' + esc(r.source || 'Aplicativo') + '</small>' + btn('Ir a actualización', () => go(1, a), 'primary'));
}
function matrix() {
  const list = filtered(),
    head = (i, span = false) => '<th ' + (span ? 'rowspan="2"' : '') + '>' + btn(cols[i] + (sortBy === i ? dir === 1 ? ' ↑' : ' ↓' : ' ▾'), () => filter(i), filters[i] || sortBy === i ? 'active' : '') + '</th>';
  if(institutionalView && filterArea && consultation()[filterArea]) return bar('<b>'+list.length+' registros · '+esc(label(filterArea))+'</b>'+row(btn('Ver documentos del área',()=>documentsView(filterArea,list.map(x=>x.r)), 'primary')+btn('Vista imprimible',()=>sheetPreview('TRD · '+label(filterArea),trdSheet(filterArea,list.map(x=>x.r),false)))))+scrollBox('<div class="sheet">'+trdSheet(filterArea,list.map(x=>x.r),false,true)+'</div>');
  return bar('<b>' + list.length + ' registros</b>' + legend) + scrollBox('<table class="matrix"><thead><tr>' + head(0, true) + head(1, true) + '<th colspan="3">Soporte</th><th colspan="2">Retención · años</th><th colspan="4">Disposición final</th>' + head(11, true) + head(12, true) + '</tr><tr>' + cols.slice(2, 11).map((_, i) => head(i + 2)).join('') + '</tr></thead><tbody>' + list.slice(0, limit).map(({
    a,
    r,
    v
  }) => '<tr>' + v.map((x, i) => '<td>' + (i === 0 ? btn(esc(x), () => detail(a, r), 'plain') : i === 1 ? '<small>' + esc(label(a)) + '</small><b>' + esc(r.title) + '</b><br>' + esc(r.name) + '<div class="doc-action">' + btn('Ver documentos ('+r.docs.length+')', () => documentsView(a,[r]), 'plain') + '</div>' + (issues ? '<small class="warn">' + quality(a, r) + '</small>' : '') : i === 11 ? '<div class="procedure-full">' + esc(x || 'Sin procedimiento registrado') + '</div>' : i >= 7 && x ? tag(x) : esc(x || '–')) + '</td>').join('') + '</tr>').join('') + '</tbody></table>') + (list.length > limit ? btn('Mostrar más registros', () => {
    limit += 100;
    refreshMatrix();
  }, 'plain') : '');
}
function refreshMatrix() {
  $('#matrix').innerHTML = matrix();
}
function consult() {
  const list = records();
  return title('Tablas de retención documental', viewDrafts&&!locked()?'Vista de trabajo: borradores y tablas publicadas; no equivale a aprobación.':'Consulta de TRD publicadas en el formato institucional.', (filterArea && consultation()[filterArea] ? btn(viewDrafts&&!locked()?'Matriz de trabajo':'Matriz oficial', () => sheetPreview('TRD · ' + label(filterArea), trdSheet(filterArea, consultation()[filterArea], false))) : '') + btn('Excel institucional completo', exportFull59, '', 9) + btn('Excel filtrado', () => {const list=filtered();if(!list.length)return notify('No hay registros para exportar.');return excelExport(list,filterArea||undefined);}) + btn('Ver documentos', () => documentsView(filterArea,filtered().map(x=>x.r),filtered())) + btn('Crear TRD', () => go(2), 'primary', 2) + (portfolio&&!locked()?btn(viewDrafts?'Ver solo publicadas':'Ver borradores',()=>{viewDrafts=!viewDrafts;clearFilters();render()},'active'):'')) + '<div class="stats">' + [[Object.keys(consultation()).length, viewDrafts&&!locked()?'TRD de trabajo':'TRD publicadas', 5], [list.length, 'Registros', 0], [list.reduce((n, x) => n + x.r.docs.length, 0), 'Tipos registrados', 7], [db.entrevistas.length, 'Entrevistas', 3]].map(([v, t, i]) => card('<div class="metric"><div class="icon">' + ico(i) + '</div><div><strong>' + v + '</strong><small>' + t + '</small></div></div>')).join('') + '</div>' + card(row(search('Buscar código, serie o tipo documental', q, x => {
    q = x;
    limit = 50;
    refreshMatrix();
  }) + publishedPicker(filterArea, x => {
    filterArea = x;
    institutionalView=true;
    limit = 50;
    render();
  }, true) + (filterArea?btn(institutionalView?'Vista general / filtros':'Formato institucional',()=>{institutionalView=!institutionalView;render()},'plain'):'') + btn('Por revisar', () => {
    issues = !issues;
    render();
  }, issues ? 'active' : '') + btn('Limpiar filtros', () => {
    clearFilters();
    render();
  }, 'plain')) + '<div id="matrix" class="line">' + matrix() + '</div>');
}

// Una fila sin subserie representa una serie simple. Las compuestas agrupan por s.
let creation = '',
  closed = new Set();
const work = a => db.drafts[a] || db.trd_data[a] || [],
  keyOf = r => r.s + '.' + r.u,
  groups = rows => Map.groupBy ? Map.groupBy(rows, r => r.s) : rows.reduce((m, r) => m.set(r.s, [...(m.get(r.s) || []), r]), new Map());
function change(a, next, what, why) {
  if(!writable())return;
  let prev = work(a),
    before = prev.filter(r => !next.some(n => n.id === r.id && JSON.stringify(n) === JSON.stringify(r))),
    after = next.filter(r => !prev.some(n => n.id === r.id && JSON.stringify(n) === JSON.stringify(r)));
  db.drafts[a] = next;
  log(a, what, why, {
    before,
    after
  });
  render();
}
function revert(l) {
  if(!writable())return;
  let cur = work(l.a),
    changed = l.after.some(n => !cur.some(r => JSON.stringify(r) === JSON.stringify(n)));
  let next = cur.filter(r => !l.after.some(n => n.id === r.id)).concat(l.before).sort((a, b) => cmp(keyOf(a), keyOf(b)));
  if (changed || next.some(r => next.some(t => t.id !== r.id && t.s === r.s && (t.u === r.u || t.title !== r.title)))) return alert('Hay cambios posteriores incompatibles. Restaura primero los cambios más recientes.');
  if (confirm('¿Restaurar en el borrador del área?')) {
    change(l.a, next, 'Restauración', l.what);
    go(db.trd_data[l.a]||referenceData(l.a).length ? 1 : 2, l.a);
  }
}
const choices = (ar, n, vals) => row(ar.map(v => check(v, n, v, vals.includes(v))).join(''));
function annul(a, list) {
  modal('Anular o reactivar', info(esc(list[0].title)) + '<label><input id="cascade" type="checkbox"> Serie completa</label>' + list.map(r => check(code(a, r) + ' · ' + (r.name || r.title) + ' · ' + r.status, 'ids', r.id, false)).join('') + select('state', [['Anulada', 'Anular'], ['Vigente', 'Reactivar'], ['Por Anular', 'Marcar por anular']], 'Anulada') + ta('Justificación', 'why', '', 2, 'required'), (v, f) => {
    const ids = f.getAll('ids');
    if (!ids.length || !v.why.trim()) {
      alert('Selecciona registros y justifica la acción.');
      return false;
    }
    change(a, work(a).map(r => ids.includes(r.id) ? {
      ...r,
      status: v.state
    } : r), 'Estado · ' + v.state, v.why);
  }, 'Aplicar');
  $('#cascade').onchange = e => dialog.querySelectorAll('[name=ids]').forEach(c => c.checked = e.target.checked);
}
const summary = r => r ? [r.s, r.title, r.u, r.name, 'Gestión / Central ' + (r.g || '—') + ' / ' + (r.c || '—'), r.sup.join(' '), r.f.join(' '), r.proc, docs(r), r.status].join(' · ') : '—';
function compare(a) {
  let old = referenceData(a),
    next = work(a),
    rows = [];
  let entries = db.trd_changelog.filter(l => l.a === a);
  let last = entries.findIndex(l => l.what === 'Publicación');
  if (last >= 0) entries = entries.slice(0, last);
  for (let id of new Set([...old, ...next].map(r => r.id))) {
    let x = old.find(r => r.id === id),
      y = next.find(r => r.id === id);
    const priorCode=portfolio?portfolio.periods[portfolio.periods[period].source]?.data.organigrama.find(n=>n.id===a)?.code:node(a).code;
    const beforeCode=x?[priorCode||node(a).code,x.s,x.u].filter(Boolean).join('.'):'—';const afterCode=y?code(a,y):'—';
    if (JSON.stringify(x) !== JSON.stringify(y)||beforeCode!==afterCode) rows.push([esc(beforeCode+' → '+afterCode), esc(summary(x)), esc(summary(y))]);
  }
  return '<h2>Cuadro comparativo</h2>' + table(['Código', 'Anterior', 'Propuesto'], rows) + '<h2>Justificaciones</h2>' + entries.filter(l => l.before).map(l => '<p>' + esc(l.time + ' · ' + l.what + ' · ' + l.why) + '</p>').join('');
}
function preview(t, a, body, sign = ['Presidencia del Comité Interno de Archivo', 'Secretaría técnica']) {
  let html = '<h2>' + esc(t) + '</h2>' + heading(a) + '<small>' + now() + '</small>' + body + '<div class="grid sign">' + sign.map(v => '<p>_____________________________<br>' + esc(v) + '</p>').join('') + '</div>';
  $('article').innerHTML = html;
  modal(t, row(btn('Imprimir / PDF', () => {
    dialog.close();
    window.print();
  }, 'primary') + btn('Word .doc', () => download('Acta.doc', '\ufeff<html><meta charset="utf-8"><body>' + html + '</body></html>', 'application/msword'))) + scrollBox(html));
}
// Matrices institucionales. Cada documento tiene sus propios soportes.
const groupBox = (title, html) => '<fieldset><legend>' + esc(title) + '</legend>' + html + '</fieldset>';
const cell = (text, span = 1, css = '') => '<td rowspan="' + span + '" class="' + css + '">' + esc(text) + '</td>';
function institute(a) {
  const ccd = !a,
    m = ccd ? db.ccdHeader || {} : meta(a);
  return '<div class="institution"><img src="./logo.jpeg" alt="Proinsalud"><strong>' + (ccd ? 'CUADRO DE CLASIFICACIÓN DOCUMENTAL · CCD' : 'TABLA DE RETENCIÓN DOCUMENTAL · TRD') + '</strong><div class="stamp"><div>Código <b>' + esc(m.docCode || '—') + '</b></div><div>Última revisión <b>' + esc(m.review || '—') + '</b></div><div>Versión <b>' + esc(m.version || '—') + '</b></div><div>' + esc(ccd ? 'CCD' : node(a).code) + '</div></div><div class="producer">Entidad productora <b>' + esc(m.entity || 'PROINSALUD') + '</b></div>' + (ccd ? '' : '<div class="producer">Dependencia productora <b>' + esc(node(a).name.toUpperCase()) + '</b> Código <b>' + esc(node(a).code) + '</b></div>') + '</div>';
}
function documentForm(a) {
  if(!writable())return;
  const m = a ? db.meta[a] || {} : db.ccdHeader || {};
  modal('Encabezado institucional', groupBox('Control del documento', grid(field('Código del formato', 'docCode', m.docCode) + field('Versión', 'version', m.version) + field('Fecha de última revisión', 'review', m.review, 'type="date"') + field('Entidad productora', 'entity', m.entity || 'PROINSALUD', 'required'))), v => {
    if (a) db.meta[a] = {
      ...m,
      ...v
    };else db.ccdHeader = v;
    log(a || area, 'Encabezado ' + (a ? 'TRD' : 'CCD'), JSON.stringify(v));
    render();
  });
}
function trdSheet(a, rows, editing, consulting=false) {
  const total = editing || consulting ? 12 : 11;
  const head = '<thead><tr><th rowspan="2">Código</th><th rowspan="2">Serie, subserie<br>y tipos documentales</th><th colspan="2">Soporte</th><th colspan="2">Retención</th><th colspan="4">Disposición final</th><th rowspan="2">Procedimiento</th>' + (editing || consulting ? '<th rowspan="2">Documentos / acción</th>' : '') + '</tr><tr><th>Papel</th><th>Electrónico<br>o digitalizado</th><th>Gestión</th><th>Central</th><th>C</th><th>S</th><th>E</th><th>D</th></tr></thead>';
  let html = '<table class="paper trdsheet">' + head;
  for (let [s, list] of groups(rows)) {
    const hidden = editing && closed.has(s);
    if (editing) html += '<tbody><tr><td class="band" colspan="' + total + '">' + bar(btn((hidden ? '▸ ' : '▾ ') + esc(node(a).code + '.' + s + ' · ' + list[0].title) + ' (' + list.length + ')', () => {
      hidden ? closed.delete(s) : closed.add(s);
      render();
    }, 'plain') + row(btn('+ Subserie', () => editRow(a, null, list[0])) + btn('Anular / Reactivar', () => annul(a, list), 'danger'))) + '</td></tr></tbody>';
    if (hidden) continue;
    for (const [index, r] of list.entries()) {
      let names = [...(!index ? [r.title] : []), ...(r.name ? [r.name] : [])];
      if (!names.length) names = [r.title];
      let parts = [...names.map(name => ({
          name,
          head: true
        })), ...r.docs],
        n = parts.length;
      html += '<tbody class="record">';
      parts.forEach((d, i) => {
        const top = i === 0;
        let line = top ? editing ? '<td class="mono" rowspan="' + n + '">' + btn(esc(code(a, r)), () => editRow(a, r), 'plain') + '</td>' : cell(code(a, r), n, 'mono') : '';
        line += '<td class="left ' + (d.head ? 'strong' : '') + '">' + esc(d.name) + (top && !editing && r.status !== 'Vigente' ? ' · ' + esc(r.status) : '') + '</td>';
        line += cell(d.head ? top && !r.docs.some(x => x.p) && r.sup.includes('P') ? 'X' : '' : d.p ? 'X' : '');
        line += cell(d.head ? top ? [r.sup.includes('EL') && !r.docs.some(x => x.el) ? 'EL' : '', r.sup.includes('D') && !r.docs.some(x => x.d) ? 'D' : ''].filter(Boolean).join(' / ') : '' : [d.el, d.d ? 'D' : ''].filter(Boolean).join(' / '));
        if (top) {
          line += cell(r.g, n) + cell(r.c, n) + ['CT', 'S', 'E', 'M/D'].map(f => cell(r.f.includes(f) ? 'X' : '', n)).join('') + cell(r.proc, n, 'left procedure');
          if (consulting) line += '<td rowspan="'+n+'">'+btn('Ver documentos ('+r.docs.length+')',()=>documentsView(a,[r]),'plain')+'</td>';
          if (editing) line += '<td rowspan="' + n + '"><div class="stack">' + tag(r.status) + btn('Modificar', () => editRow(a, r), 'active') + btn('Ficha', () => detail(a, r), 'plain') + '</div></td>';
        }
        html += '<tr>' + line + '</tr>';
      });
      html += '</tbody>';
    }
  }
  return (portfolio?'<div class="period-stamp">Periodo '+esc(period)+(locked()?' · Archivo histórico':(editing||rows===db.drafts[a]||viewDrafts&&db.drafts[a]?' · BORRADOR / NO APROBADO':' · Publicado'))+'</div>':'') + institute(a) + html + '</table><small class="sheetnote">Retención en años · C = CT, conservación total · S = selección · E = eliminación · D en disposición = M/D, microfilmación o digitalización. D en soporte = digitalizado.</small>';
}
function sheetPreview(title, content) {
  let html = content + '<div class="grid sign"><p>____________________________<br>Gerencia General</p><p>____________________________<br>Coordinación de Gestión Documental</p></div>';
  $('article').innerHTML = html;
  modal(title, row(btn('Imprimir / PDF', () => {
    dialog.close();
    window.print();
  }, 'primary')) + scrollBox('<div class="sheet">' + html + '</div>'));
  dialog.classList?.add('paperdialog');
}
function official(a) {
  sheetPreview((db.drafts[a]?'BORRADOR · ':'')+'TRD · ' + label(a), trdSheet(a, work(a), false));
}
const ccdHead = ['Código', 'Sección', 'Código', 'Subsección', 'Código', 'Series', 'Código', 'Subseries'];
const ccdLabels=['Código sección','Sección','Código subsección','Subsección','Código serie','Serie','Código subserie','Subserie'];
const ccdValues=new Map();
let ccdSort=null;
const ccdValue=v=>String(v??'');
function resetCCDColumns(){ccdValues.clear();ccdSort=null;}
function ccdColumnFilter(i){
 const list=ccdList(true,i), current=ccdValues.get(i);
 const values=[...new Set([...list.map(x=>ccdValue(x.v[i])),...(current||[])])].sort(cmp);
 const selected=v=>!current||current.has(v);
 const sort=(direction)=>{ccdSort={i,direction};dialog.close();render();};
 const buttons=row(btn('↑ Ascendente',()=>sort(1))+btn('↓ Descendente',()=>sort(-1))+btn('Quitar orden',()=>{ccdSort=null;dialog.close();render();},'plain'));
 const choices=values.map((v,j)=>'<label class="ccd-value" data-filter-value="'+esc(v)+'"><input type="checkbox" name="ccd-value" value="'+j+'" '+(selected(v)?'checked':'')+'> <span>'+esc(v||'(Vacío)')+'</span></label>').join('');
 modal('Filtrar · '+ccdLabels[i],buttons+'<input id="ccd-value-search" type="search" placeholder="Buscar valores" aria-label="Buscar valores">'+row(btn('Seleccionar visibles',()=>dialog.querySelectorAll('.ccd-value:not([hidden]) input').forEach(e=>e.checked=true))+btn('Desmarcar visibles',()=>dialog.querySelectorAll('.ccd-value:not([hidden]) input').forEach(e=>e.checked=false))+btn('Quitar filtro',()=>{ccdValues.delete(i);dialog.close();render();},'plain'))+'<div class="ccd-value-list">'+choices+'</div>',(_,f)=>{
   const chosen=new Set(f.getAll('ccd-value').map(j=>values[Number(j)]));
   if(chosen.size===values.length)ccdValues.delete(i);else ccdValues.set(i,chosen);
   render();return true;
 },'Aplicar filtro');
 const searchBox=dialog.querySelector('#ccd-value-search');
 if(searchBox)searchBox.oninput=()=>dialog.querySelectorAll('.ccd-value').forEach(e=>{e.hidden=!has(e.dataset.filterValue||'(Vacío)',searchBox.value);});
}
function ccdHeader(i){const active=ccdValues.has(i), sorted=ccdSort?.i===i;return '<span>'+esc(ccdHead[i])+'</span>'+btn('<span aria-hidden="true">'+(sorted?(ccdSort.direction===1?'↑':'↓'):'▾')+(active?' ●':'')+'</span><span class="ccd-sr">Filtrar y ordenar '+esc(ccdLabels[i])+'</span>',()=>ccdColumnFilter(i),'ccd-column-button'+(active||sorted?' selected':''));}

function ccdList(filtered = true, exceptColumn = -1) {
  let list = db.ccd.map(r => {
    const office = node(r.area);
    const simple = r.area === '1000' && r.sec === '1000' && office.code === '1000' && office.name === 'Gerente General';
    return {
      r,
      v: [r.sec, r.section, simple ? '' : office.code, simple ? '' : office.name, r.s, r.title, r.u, r.name]
    };
  }).filter(({
    r,
    v
  }) => !filtered || ((!ccdArea || ccdArea === r.area) && (!ccdSection || r.sec === ccdSection) && has(v.join(' ') + ' ' + code(r.area, r), cq) && [...ccdValues].every(([i,values])=>i===exceptColumn||values.has(ccdValue(v[i])))));
  return list.sort((x, y) => (filtered&&ccdSort ? ccdSort.direction*cmp(ccdValue(x.v[ccdSort.i]),ccdValue(y.v[ccdSort.i])) : 0) || cmp(x.r.sec, y.r.sec) || cmp(x.r.section, y.r.section) || cmp(node(x.r.area).code, node(y.r.area).code) || cmp(x.r.s, y.r.s) || cmp(x.r.title, y.r.title) || cmp(x.r.u, y.r.u));
}
function removeCCD(r) {
  if(!writable())return;
  modal('Retirar clasificación', info(esc(code(r.area, r) + ' · ' + r.title + ' ' + r.name)) + ta('Justificación del retiro', 'why', '', 3, 'required'), v => {
    if (!v.why.trim()) {
      alert('Escribe una justificación.');
      return false;
    }
    db.ccd = db.ccd.filter(x => x !== r);
    log(r.area, 'Retiro CCD', v.why + ' · ' + JSON.stringify(r));
    render();
  }, 'Confirmar retiro');
}
function ccdSheet(list, editing, interactive=false) {
  let html = (portfolio?'<div class="period-stamp">Periodo '+esc(period)+(locked()?' · Archivo histórico':' · Clasificación de trabajo')+'</div>':'') + institute(null) + '<table class="paper ccdsheet"><thead><tr>' + [...ccdHead, ...(editing ? ['Acción'] : [])].map((t,i) => '<th>' + (interactive&&i<8?ccdHeader(i):esc(t)) + '</th>').join('') + '</tr></thead><tbody>';
  let endArea = 0,
    endSeries = 0;
  list.forEach(({
    r,
    v
  }, i) => {
    let cells = '';
    if (i === endArea) {
      while (endArea < list.length && list[endArea].r.area === r.area && list[endArea].r.sec === r.sec && list[endArea].r.section === r.section) endArea++;
      cells += v.slice(0, 4).map(t => cell(t, endArea - i, 'unit')).join('');
    }
    if (i === endSeries) {
      while (endSeries < endArea && list[endSeries].r.s === r.s && list[endSeries].r.title === r.title) endSeries++;
      cells += cell(r.s, endSeries - i) + cell(r.title, endSeries - i, 'left strong');
    }
    cells += cell(r.u) + cell(r.name, 1, 'left');
    if (editing) cells += '<td>' + row(btn('Editar',()=>editCCD(r),'active')+btn('+ Subserie',()=>editCCD(null,r),'plain')+btn('Retirar',()=>removeCCD(r),'danger')) + '</td>';
    html += '<tr>' + cells + '</tr>';
  });
  return html + '</tbody></table>';
}
let ccdSection = '';
function ccdTable() {
  const list = ccdList();
  return (ccdValues.size||ccdSort?info('Filtros de columna: '+ccdValues.size+(ccdSort?' · Orden: '+esc(ccdLabels[ccdSort.i])+(ccdSort.direction===1?' ↑':' ↓'):'')+' '+btn('Quitar filtros de columnas y orden',()=>{resetCCDColumns();render();},'plain')):'')+bar('<b>' + list.length + ' registros</b><small>' + new Set(list.map(x => x.r.area)).size + ' oficinas · ' + new Set(list.map(x => x.r.s)).size + ' códigos de serie</small>') + scrollBox('<div class="sheet interactive">' + ccdSheet(list, !locked(), true) + '</div>');
}
async function exportCCD(filtered = false) {
  try {
    const list=ccdList(filtered);
    if(!list.length)return notify('No hay registros CCD para exportar.');
    const currentPeriod=period||'CCD';
    const bytes=await excelXML.makeCCD(list,{period:currentPeriod,historical:currentPeriod==='2024-2025',closed:locked(),filtered,entity:db.ccdHeader?.entity,docCode:db.ccdHeader?.docCode,review:db.ccdHeader?.review,version:db.ccdHeader?.version});
    download('CCD-PROINSALUD-'+currentPeriod+(filtered?'-FILTRADO':'-COMPLETO')+'.xlsx',bytes,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    notify('Excel CCD generado: '+list.length+' registros.');
  } catch(e){alert('No se pudo exportar el CCD: '+e.message);}
}
function classification() {
  const sections = [...new Map(db.ccd.map(r => [r.sec, r.sec + ' · ' + r.section]))];
  return title('Cuadro de clasificación documental', 'Clasificación por sección, subsección, serie y subserie.', btn('Encabezado', () => documentForm(null)) + btn('Excel completo', () => exportCCD(false), 'primary') + btn('Excel filtrado', () => exportCCD(true)) + btn('Imprimir / PDF', () => sheetPreview('CCD', ccdSheet(ccdList(), false))) + btn('CSV', () => csv('CCD', [ccdHead, ...ccdList().map(x => x.v)])) + btn('Nuevo registro', () => editCCD(), 'primary', 2)) + card(row(search('Buscar en el CCD', cq, x => {
    cq = x;
    $('#ccd').innerHTML = ccdTable();
  }) + select('Sección', [['', 'Todas las secciones'], ...sections], ccdSection, x => {
    ccdSection = x;
    ccdArea = '';
    render();
  }) + select('Oficina', [['', 'Todas las oficinas'], ...areas().filter(([a]) => !ccdSection || db.ccd.some(t => t.area === a && t.sec === ccdSection))], ccdArea, x => {
    ccdArea = x;
    render();
  }) + btn('Limpiar', () => {
    ccdSection = ccdArea = cq = '';
    resetCCDColumns();render();
  }, 'plain')) + inlinePanel('ccd') + '<div class="line" id="ccd">' + ccdTable() + '</div>');
}
// Solo la tabla corta de plazos admite edición en fila.
let quickMode = false,
  editingTime = null;
function fitsInline(el) {
  return !!el && window.matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)').matches && el.clientWidth >= 780 && el.scrollWidth <= el.clientWidth + 1;
}
function shortTable(a, rows) {
  const body = rows.map(r => {
    const selected = editingTime === r.id;
    const edit = () => startTime(a, r);
    const cells = selected ? ['g', 'c'].map(k => '<td><input aria-label="' + (k === 'g' ? 'Gestión' : 'Central') + '" name="' + k + '" type="number" required min="0" step="1" value="' + esc(r[k]) + '"></td>').join('') + '<td><input name="why" required aria-label="Justificación" placeholder="Motivo técnico"></td><td>' + row(btn('Guardar', () => $('#fast').requestSubmit(), 'primary') + btn('Cancelar', () => {
      editingTime = null;
      render();
    })) + '</td>' : cell(r.g || '—') + cell(r.c || '—') + cell(r.status) + '<td>' + btn('Editar plazos', edit, 'plain') + '</td>';
    return '<tr class="' + (selected ? 'editing' : '') + '"><td>' + btn(esc(code(a, r)), () => detail(a, r), 'plain') + '</td>' + cells + '</tr>';
  }).join('');
  return '<p class="info">Retención en años · Selecciona un código para consultar el expediente. Cada cambio requiere una justificación.</p><form id="fast"><table><thead><tr><th>Código</th><th>Gestión</th><th>Central</th><th>' + (editingTime ? 'Justificación' : 'Estado') + '</th><th>Acción</th></tr></thead><tbody>' + body + '</tbody></table></form>';
}
function updateTime(a, r, v) {
  if (!v.why.trim() || ![v.g, v.c].every(x => /^\d+$/.test(x))) {
    alert('Indica años enteros y una justificación.');
    return false;
  }
  editingTime = null;
  if (v.g === r.g && v.c === r.c) {
    render();
    return;
  }
  const next = work(a).map(t => t === r ? {
    ...t,
    g: v.g,
    c: v.c,
    status: t.status === 'Vigente' ? 'Modificada' : t.status
  } : t);
  change(a, next, 'Plazos · ' + code(a, r), v.why.trim());
}
function timeModal(a, r, v = r) {
  editingTime = null;
  modal('Editar plazos', info(esc(code(a, r) + ' · ' + (r.name || r.title))) + groupBox('Retención en años', grid(field('Archivo de gestión', 'g', v.g, 'required type="number" min="0" step="1"') + field('Archivo central', 'c', v.c, 'required type="number" min="0" step="1"'))) + ta('Justificación técnica o normativa', 'why', v.why || '', 3, 'required'), x => updateTime(a, r, x));
}
function startTime(a, r) {
  if (!fitsInline($('#fast'))) return timeModal(a, r);
  editingTime = r.id;
  render();
  const form = $('#fast');
  if (!fitsInline(form)) {
    editingTime = null;
    render();
    return timeModal(a, r);
  }
  form.onsubmit = e => {
    e.preventDefault();
    updateTime(a, r, Object.fromEntries(new FormData(form)));
  };
  form.elements.g.focus();
}
window.addEventListener('resize', () => {
  const form = $('#fast');
  if (!editingTime || !form || fitsInline(form) || dialog.open) return;
  let a = page === 2 ? creation : area,
    r = work(a).find(t => t.id === editingTime),
    v = Object.fromEntries(new FormData(form));
  editingTime = null;
  render();
  if (r) {
    timeModal(a, r, v);
    dialog.oninput();
  }
});
function editorBody(a, rows, sets) {
  return inlinePanel('trd') + row(btn('Matriz TRD', () => {
    quickMode = false;
    editingTime = null;
    render();
  }, !quickMode ? 'active' : '') + btn('Plazos rápidos', () => {
    quickMode = true;
    render();
  }, quickMode ? 'active' : '') + btn('Datos del formato', () => documentForm(a), 'plain')) + (!rows.length ? info('Matriz vacía. Usa Crear serie para agregar el primer registro.') : quickMode ? shortTable(a, rows) : scrollBox('<div class="sheet interactive">' + trdSheet(a, rows, true) + '</div>'));
}
function approve(a) {
  if(!writable())return;
  if(portfolio&&!db.organigramApproval)return alert("Primero registra la aprobación del organigrama del periodo.");
  if (work(a).some(r => r.status === 'Por Anular')) return alert('Resuelve las anulaciones pendientes antes de publicar.');
  if (work(a).some(r => r.status !== 'Anulada' && (!r.g || !r.c || !r.f.length || !r.proc || !r.sup.length) && (!db.trd_data[a] || !r.source))) return alert('Completa los plazos, soportes, disposición y procedimiento de los registros nuevos antes de publicar.');
  if(portfolio && work(a).some(r=>r.status!=="Anulada"&&issue(a,r)))return alert("Resuelve las inconsistencias del CCD y los campos pendientes antes de publicar.");
  if (!work(a).length || !db.drafts[a]) return alert('Se requiere un borrador con registros.');
  modal('Publicar en consulta', info('Registros que requieren revisión de datos o correspondencia con CCD: ' + work(a).filter(r => issue(a, r)).length + '. Registra el soporte de aprobación del comité. Esta operación actualiza la consulta interna. El CCD se revisa por separado.') + field('Acta, fecha y responsable', 'ref', '', 'required'), v => {
    if (!v.ref.trim()) return false;
    db.trd_data[a] = db.drafts[a];
    if(portfolio)db.approvals={...db.approvals,[a]:{ref:v.ref,date:new Date().toISOString()}};
    delete db.drafts[a];
    log(a, 'Publicación', v.ref);
    go(0, a);
  }, 'Confirmar publicación');
}
function editor(create) {
  let a = create ? creation : (updateAreas().some(([id])=>id===area) ? area : (area=updateAreas()[0]?.[0] || '')),
    rows = a ? work(a) : [],
    sets = groups(rows);
  let top = title(create ? 'Crear una TRD' : 'Actualizar TRD', 'Los cambios se guardan como borrador hasta su publicación.', btn('Nueva dependencia', () => areaForm(null, false, true), '', 2)) + card(row((create ? select('Dependencia', [['', 'Seleccionar dependencia…'], ...areas().filter(([id])=>!db.trd_data[id]&&!referenceData(id).length)], a, x => {
    creation = x;
    inlineEdit = null;
    closed.clear();
    render();
  }) : updatePicker(a, x => {
    area = x;
    inlineEdit = null;
    closed.clear();
    render();
  })) + (a ? btn('Editar encabezado', () => areaForm(node(a), false, true), 'plain') : '')) + (a ? info(heading(a)) : '') + legend);
  if (!a) return top + card('<h2>Nueva matriz</h2><p>Selecciona una dependencia sin TRD o crea una nueva. Puedes descargar una plantilla Excel vacía.</p>' + btn('Plantilla para nueva tabla', () => chooseTemplate(), 'primary'));
  if (create && (db.trd_data[a]||referenceData(a).length)) return top + card('Ya existe una TRD para esta oficina. ' + btn('Actualizar TRD', () => go(1, a), 'primary'));
  if (!create && !db.trd_data[a]&&!db.drafts[a]) return top + card(btn('Crear TRD para esta oficina', () => go(2, a), 'primary'));
  return top + card(bar('<h2>' + sets.size + ' series · ' + rows.length + ' registros</h2>' + row(btn('Expandir todas', () => {
    closed.clear();
    render();
  }, 'plain') + btn('Contraer todas', () => {
    closed = new Set(sets.keys());
    render();
  }, 'plain') + btn('Crear serie', () => editRow(a), 'primary', 2))) + row((create ? btn('Plantilla para nueva tabla', () => template(a)) + btn('Limpiar tabla', () => {
    if (confirm('¿Vaciar este borrador?')) change(a, [], 'Limpieza', '');
  }) : btn('Acta y comparativo', () => preview('Acta de actualización', a, compare(a)))) + btn('Vista oficial / PDF', () => official(a)) + btn('Exportar Excel', () => excelExport(rows.map(r=>({a,r})),a)) + btn('Importar Excel', () => importExcel(a)) + btn('Bitácora', () => {
    historyArea = a;
    go(6);
  }) + btn(create ? 'Finalizar creación' : 'Aprobar acta', () => approve(a), 'primary') + (!create ? btn('Restablecer base', () => {
    if (confirm('¿Recuperar la base en el borrador?')) change(a, clone(referenceData(a)), 'Restablecer', 'Datos base');
  }, 'plain') : '')) + editorBody(a, rows, sets));
}
function template(a) {
  excelExport([],a);
  if(!work(a).length) editRow(a);
}
function chooseTemplate(){
  const list=areas().filter(([a])=>!db.trd_data[a]&&!db.drafts[a]);
  modal('Plantilla para nueva tabla', '<label>Dependencia'+select('a',list,list[0]?.[0])+'</label>'+info('La plantilla contiene el encabezado y las columnas institucionales, sin datos de ejemplo.'),v=>{if(!v.a)return false;go(2,v.a);template(v.a)},'Usar plantilla');
}
const roles = {
    GERENTE: ['Gerente', '#d4e6ff'],
    SUBGERENTE: ['Subgerente', '#ffdadc'],
    DIRECTIVO: ['Directivo', '#ffe9a2'],
    COORD_ASIST: ['Coord. asistencial', '#caf5dc'],
    COORD_ADMON: ['Coord. administrativa', '#e7dbff'],
    LIDER_ASIST: ['Líder asistencial', '#fff'],
    LIDER_ADMON: ['Líder administrativo', '#e5e9f0'],
    ASISTENTE_ADMON: ['Asistente administrativo', '#ffdebc']
  },
  roleList = Object.entries(roles).map(([k, v]) => [k, v[0]]);
let tree = true,
  collapsed = new Set(),
  role = '',
  oq = '',
  level = '';
function below(id, parent) {
  while (parent) {
    if (id === parent) return true;
    parent = node(parent)?.parent;
  }
  return false;
}
function areaForm(old, move = false, head = false, sample = false, parentId='1000') {
  if(!orgWritable())return;
  let o = old || {
      id: uid(),
      code: '',
      name: '',
      parent: parentId,
      role: 'COORD_ADMON',
      owner: '',
      position: ''
    },
    a = o.id;
  modal(move ? 'Trasladar dependencia' : old ? 'Editar dependencia' : 'Nueva dependencia', info(move ? 'Origen · ' + esc(label(o.parent)) + ' · Conserva el código o escribe uno nuevo.' : 'Los datos de oficina se comparten en todos los módulos.') + grid(field('Código de área', 'code', o.code, 'pattern="[0-9]+([.][0-9]+)*" ' + (old && !old.code ? '' : 'required')) + field('Nombre de oficina', 'name', o.name, 'required') + '<label>Jefatura superior' + select('parent', [['', 'Sin superior'], ...org().filter(n => !below(a, n.id)).map(n => [n.id, label(n.id)])], o.parent) + '</label><label>Rol' + select('role', roleList, o.role) + '</label>' + field('Cargo / denominación del puesto', 'position', o.position || '') + field('Responsable', 'owner', o.owner) + field('Entidad productora', 'entity', meta(a).entity, 'required') + field('Unidad administrativa (vacío = jefatura)', 'unit', db.meta[a]?.unit || '')) + '<div id="duplicate"></div>', v => {
    if (!v.name.trim()) return false;
    if(v.code && org().some(n=>n.id!==a&&n.code===v.code))return alert("Código duplicado"),false;
    if(v.parent && (!node(v.parent)||below(a,v.parent)))return alert("Jerarquía inválida"),false;
    const oldCode=o.code, oldName=o.name;
    let origin = label(o.parent),
      prev = label(a),
      {
        entity,
        unit,
        ...fields
      } = v;
    if (old && old.parent !== fields.parent && unit === db.meta[a]?.unit) unit = '';
    if (old) Object.assign(o, fields);else org().push({
      ...fields,
      id: a
    });
    if(old&&portfolio&&oldCode&&oldCode!==o.code){db.ccd=db.ccd.map(r=>r.sec===oldCode&&norm(r.section)===norm(oldName)?{...r,sec:o.code,section:o.name}:r);}
    db.meta[a] = {
      ...db.meta[a],
      unit: undefined,
      entity,
      ...(unit ? {
        unit
      } : {})
    };
    log(a, old ? origin !== label(v.parent) ? 'Traslado' : 'Edición de dependencia' : 'Alta de dependencia', (old ? prev + ' → ' : '') + label(a) + ' · ' + origin + ' → ' + label(v.parent));
    if (head) {
      if (!old || page === 2) {
        creation = a;
        page = 2;
        history.replaceState(null, '', './creacion_trd.html');
      } else area = a;
    }
    render();
  });
  let input = dialog.querySelector('[name=code]');
  input.oninput = () => {
    let dup = input.value && org().some(n => n.id !== a && n.code === input.value);
    input.setCustomValidity(dup ? 'Código duplicado' : '');
    $('#duplicate').textContent = dup ? 'Código ya asignado. Elige otro número.' : '';
  };
}
let visual = true,
  showPositions = false,
  scale = 1;
function diagram(list) {
  const visible = n => list.some(x => below(n.id, x.id));
  const children = id => org().filter(n => !n.legacy && n.parent === id && visible(n));
  const folded = n => collapsed.has(n.id) && !oq && !role && !level;
  function nodeCard(n) {
    const kids = children(n.id),
      paint = roles[n.role][1];
    const nodeLabel=(n.code?'<b>'+esc(n.code)+'</b> · ':'')+esc(n.name)+(showPositions&&n.position?'<small class="org-position">'+esc(n.position)+'</small>':'')+(n.legacy?'<small class="org-legacy">Pendiente de homologación</small>':'');
    return '<div class="orgBox" style="background:' + paint + '">' + btn(nodeLabel, () => modal(label(n.id), info(esc(roles[n.role][0] + ' · ' + (n.owner || 'Responsable pendiente'))) + (n.position?'<p><b>Cargo:</b> '+esc(n.position)+'</p>':'') + '<p>Superior · ' + esc(label(n.parent)) + '</p>' + row(btn('Editar', () => areaForm(n), 'primary') + btn('Trasladar', () => areaForm(n, true)) + (!orgLocked()?btn('+ Subsección',()=>areaForm(null,false,false,false,n.id)):'') + orgActions(n)))) + (kids.length ? btn(folded(n) ? '+' : '−', () => {
      if (oq || role || level) {
        notify('Limpia los filtros para contraer ramas');
        return;
      }
      folded(n) ? collapsed.delete(n.id) : collapsed.add(n.id);
      render();
    }, 'fold') : '') + '</div>';
  }
  function twig(n) {
    let sub = folded(n) ? [] : children(n.id);
    return '<div class="twig">' + nodeCard(n) + (sub.length ? '<div class="twigs">' + sub.map(twig).join('') + '</div>' : '') + '</div>';
  }
  function root(n) {
    const kids = folded(n) ? [] : children(n.id);
    if (!kids.length) return '<div class="orgRoot">' + nodeCard(n) + '</div>';
    if (n.id === '1000') {
      const staff = kids.filter(x => !['2000', '3000'].includes(x.id)),
        divisions = kids.filter(x => !staff.includes(x));
      return '<div class="orgRoot">' + nodeCard(n) + '<div class="staff">' + staff.map(twig).join('') + '</div><div class="orgRow">' + divisions.map(x => '<div class="division">' + nodeCard(x) + (!folded(x) ? '<div class="twigs">' + children(x.id).map(twig).join('') + '</div>' : '') + '</div>').join('') + '</div></div>';
    }
    const main = kids.find(k => k.id === 'JUNTA' || k.id === '1000');
    if (!main) return '<div class="orgRoot">' + twig(n) + '</div>';
    return '<div class="orgRoot">' + nodeCard(n) + '<div class="orgRow">' + kids.filter(k => k !== main).map(twig).join('') + '</div>' + root(main) + '</div>';
  }
  function zoom(d) {
    scale = d ? Math.max(.45, Math.min(1.5, scale + d)) : 1;
    $('#map').style.zoom = scale;
    $('#percent').textContent = Math.round(100 * scale) + '%';
  }
  return bar(row(btn('−', () => zoom(-.1)) + '<b id="percent">' + Math.round(scale * 100) + '%</b>' + btn('+', () => zoom(.1)) + btn('Restablecer zoom', () => zoom(0), 'plain')) + '<small>Selecciona una dependencia para consultar su TRD o conocer si no se realizó.</small>') + '<div class="row rolekey">' + roleList.map(([k, t]) => '<span style="background:' + roles[k][1] + '">' + esc(t) + '</span>').join('') + '</div><div class="scroll map"><div id="map" style="zoom:' + scale + '">' + (children('').map(root).join('') || 'Sin coincidencias') + '</div></div>';
}
// Lienzo libre: las coordenadas son independientes de la jerarquía documental.
let orgMode='move',orgSelected='',orgConnect='',orgZoom=.65;
const chartDefaults=()=>typeof sourceLayout2026==='undefined'?{}:sourceLayout2026;
function graphLayout(n,i=0){
 const raw=db.orgLayout?.[n.id]||chartDefaults()[n.id]||{x:40+(i%8)*245,y:1280+Math.floor(i/8)*110,w:220,h:65,r:0};
 return {x:Math.max(0,Math.min(10000,Number(raw.x)||0)),y:Math.max(0,Math.min(10000,Number(raw.y)||0)),w:Math.max(110,Math.min(650,Number(raw.w)||200)),h:Math.max(38,Math.min(300,Number(raw.h)||65)),r:Math.max(-180,Math.min(180,Number(raw.r)||0))};
}
function graphSave(id, patch){if(!orgWritable())return false;const n=node(id);if(!n||n.legacy)return false;db.orgLayout??={};db.orgLayout[id]={...graphLayout(n,org().indexOf(n)),...patch};save();scheduleCloud();return true;}
function graphLink(child,parent,dashed=false){
 if(!orgWritable())return false;const n=node(child),p=node(parent);if(!n||n.legacy||!p||p.legacy||below(child,parent)||child==='ASAMBLEA')throw Error('La conexión crearía un ciclo o no es válida.');
 const old=n.parent;n.parent=parent;try{validateDb(db)}catch(e){n.parent=old;throw e;}
 db.orgEdges??={};db.orgEdges[child]=dashed?'dashed':'solid';if(old!==parent&&db.meta[child])delete db.meta[child].unit;
 log(child,'Conexión del organigrama',label(old)+' → '+label(parent));scheduleCloud();return true;
}
const dashedSource=new Set(['REV_FISCAL','COM_DIRECTIVO','1001','1003','1002','1004','2003']);
function graphEdgeType(n){return db.orgEdges?.[n.id]|| (dashedSource.has(n.id)?'dashed':'solid');}
function graphDetails(n){modal(label(n.id),info(esc(roles[n.role][0]+' · '+(n.owner||'Responsable pendiente')))+'<p>Superior: '+esc(label(n.parent))+'</p>'+(n.position?'<p>Cargo: '+esc(n.position)+'</p>':'')+row(btn('Editar',()=>areaForm(n),'primary')+btn('Trasladar',()=>areaForm(n,true))+(!orgLocked()?btn('+ Subsección',()=>areaForm(null,false,false,false,n.id)):'')+orgActions(n)+(!locked()?btn('Entrevistas de esta TRD',()=>go(3,n.id)) :'')));}
function graphNodes(list){return org().filter(n=>!n.legacy&&list.some(t=>below(n.id,t.id))&&(![...collapsed].some(id=>id!==n.id&&below(id,n.id))||oq||role||level));}
function graphPath(p,c,n){
 // Source-style bus routing; after moving a box connectors follow its new coordinates.
 const pc={x:p.x+p.w/2,y:p.y+p.h/2},cc={x:c.x+c.w/2,y:c.y+c.h/2};
 const point=(b,side)=>{const a=(b.r||0)*Math.PI/180,dx=side==='l'?-b.w/2:side==='r'?b.w/2:0,dy=side==='t'?-b.h/2:side==='b'?b.h/2:0;return [b.x+b.w/2+dx*Math.cos(a)-dy*Math.sin(a),b.y+b.h/2+dx*Math.sin(a)+dy*Math.cos(a)];};
 let start,end,way;
 const side=cc.x<pc.x?'r':'l';
 if(graphEdgeType(n)==='dashed'){
  if(Math.abs(cc.y-pc.y)<80){start=point(p,cc.x<pc.x?'l':'r');end=point(c,side);return `M${start} H${end[0]} V${end[1]}`;}
  start=point(p,'b');end=point(c,side);return `M${start} V${end[1]} H${end[0]}`;
 }
 const rightBus=['3007','3008','ORG26_CUENTAS_MEDICAS','3011','3009','3006','3010','3001'].includes(n.id)&&n.parent==='3000'&&cc.x>pc.x;
 const sideChildren=['2002','2007','3002','ORG26_HOSPITALIZACION'].includes(n.parent)&&cc.y>pc.y;
 if(rightBus){start=point(p,'b');end=point(c,'r');way=Math.max(c.x+c.w+30,p.x+p.w+45);return `M${start} V${start[1]+28} H${way} V${end[1]} H${end[0]}`;}
 if(sideChildren&&n.parent==='2002'){start=point(p,'r');end=point(c,'r');way=Math.max(start[0],end[0])+28;return `M${start} H${way} V${end[1]} H${end[0]}`;}
 if(sideChildren){start=point(p,'b');end=point(c,'l');way=Math.min(p.x,c.x)-20;return `M${start} V${start[1]+8} H${way} V${end[1]} H${end[0]}`;}
 if(['2000','3000'].includes(n.parent)&&cc.y>pc.y+20&&Math.abs(cc.x-pc.x)>75){start=point(p,'b');end=point(c,'l');way=c.x-24;return `M${start} V${start[1]+22} H${way} V${end[1]} H${end[0]}`;}
 if(Math.abs(cc.y-pc.y)<65&&Math.abs(cc.x-pc.x)>80){start=point(p,cc.x<pc.x?'l':'r');end=point(c,side);way=(start[0]+end[0])/2;return `M${start} H${way} V${end[1]} H${end[0]}`;}
 start=point(p,cc.y>=pc.y?'b':'t');end=point(c,cc.y>=pc.y?'t':'b');way=(start[1]+end[1])/2;return `M${start} V${way} H${end[0]} V${end[1]}`;
}
function graphEdges(nodes,override={}){let map=new Map(nodes.map(n=>[n.id,override[n.id]||graphLayout(n,org().indexOf(n))]));return nodes.filter(n=>map.has(n.parent)).map(n=>'<path d="'+graphPath(map.get(n.parent),map.get(n.id),n)+'" '+(graphEdgeType(n)==='dashed'?'stroke-dasharray="7 5"':'')+'/>').join('');}
function graphSelect(id){orgSelected=id;orgConnect='';render();}
function graphChangeMode(mode){orgMode=mode;orgConnect='';render();}
function graphRotate(d){const n=node(orgSelected);if(!n)return notify('Selecciona un cuadro.');const r=graphLayout(n,org().indexOf(n)).r;if(graphSave(n.id,{r:d===0?0:Math.max(-180,Math.min(180,r+d))}))render();}
function graphClick(n){
 if(orgMode==='connect'&&!orgLocked()){
  if(!orgConnect){orgConnect=n.id;orgSelected=n.id;render();return;}
  const p=orgConnect;orgConnect='';if(p===n.id)return render();
  if(confirm('¿Cambiar el superior de '+label(n.id)+' a '+label(p)+'? Se conserva su código y su TRD.'))try{graphLink(n.id,p,graphEdgeType(n)==='dashed');orgSelected=n.id;}catch(e){notify(e.message);}render();return;
 }
 graphSelect(n.id);
}
function freeDiagram(list){
 const ns=graphNodes(list), pos=ns.map(n=>graphLayout(n,org().indexOf(n))), w=Math.max(2200,...pos.map(p=>p.x+p.w+120)),h=Math.max(1260,...pos.map(p=>p.y+p.h+120));
 const selected=node(orgSelected),editable=!orgLocked();
 return '<div class="graph-tools">'+row(btn('−',()=>{orgZoom=Math.max(.25,orgZoom-.1);render()})+'<b>'+Math.round(orgZoom*100)+'%</b>'+btn('+',()=>{orgZoom=Math.min(1.7,orgZoom+.1);render()})+btn('Ajustar a pantalla',()=>{const el=$('#free-viewport');orgZoom=Math.max(.25,Math.min(1,(el.clientWidth-20)/w));render()})+btn('100%',()=>{orgZoom=1;render()})+(editable?btn('Mover cuadros',()=>graphChangeMode('move'),orgMode==='move'?'active':'')+btn('Unir / trasladar',()=>graphChangeMode('connect'),orgMode==='connect'?'active':'')+btn('Mover lienzo',()=>graphChangeMode('pan'),orgMode==='pan'?'active':'')+btn('Girar −15°',()=>graphRotate(-15))+btn('Girar +15°',()=>graphRotate(15))+btn('Enderezar',()=>graphRotate(0))+btn('Restaurar diseño de fuente',()=>{if(confirm('¿Restaurar posiciones y giros? No se cambia la jerarquía ni las TRD.')){db.orgLayout={};save();scheduleCloud();render();}},'plain'):''))+'<small>'+esc(orgMode==='connect'&&editable?(orgConnect?'Selecciona el cuadro subordinado al superior '+label(orgConnect):'Selecciona primero el superior y después el subordinado.'):orgMode==='pan'?'Arrastra el fondo para recorrer el lienzo.':'Arrastra un cuadro para moverlo. Selecciona para editar o consultar. Las líneas acompañan los movimientos.')+'</small>'+ (selected&&!selected.legacy?row('<b>'+esc(label(selected.id))+'</b>'+btn('Detalle / TRD',()=>graphDetails(selected),'primary')+(editable?btn('Editar',()=>areaForm(selected))+btn('Trasladar',()=>areaForm(selected,true))+btn('Línea '+(graphEdgeType(selected)==='dashed'?'continua':'discontinua'),()=>{if(selected.parent){db.orgEdges??={};db.orgEdges[selected.id]=graphEdgeType(selected)==='dashed'?'solid':'dashed';save();scheduleCloud();render()}}):'')):'')+'</div><div id="free-viewport" class="scroll free-viewport"><div class="free-size" style="width:'+w*orgZoom+'px;height:'+h*orgZoom+'px"><div id="free-canvas" class="free-canvas" style="width:'+w+'px;height:'+h+'px;transform:scale('+orgZoom+')"><svg id="free-lines" viewBox="0 0 '+w+' '+h+'" aria-hidden="true">'+graphEdges(ns)+'</svg>'+ns.map((n,i)=>{const p=pos[i],st=Object.hasOwn(db.trd_data,n.id)?'Publicada':Object.hasOwn(db.drafts,n.id)?'Borrador':'Sin TRD';return '<button type="button" class="free-node '+(orgSelected===n.id?'selected ':'')+(orgConnect===n.id?'connect-source ':'')+'" data-graph-id="'+esc(n.id)+'" style="left:'+p.x+'px;top:'+p.y+'px;width:'+p.w+'px;height:'+p.h+'px;transform:rotate('+p.r+'deg)" title="'+esc(label(n.id)+' · '+st+(n.position?' · '+n.position:''))+'"><span>'+esc(n.name)+'</span>'+(showPositions&&n.position?'<small>'+esc(n.position)+'</small>':'')+'<i class="graph-state '+(st==='Sin TRD'?'none':st==='Borrador'?'draft':'published')+'"></i></button>'}).join('')+'</div></div></div><small>Estado TRD: ● verde publicada · ● ámbar borrador · ● gris sin TRD. Línea discontinua: asesoría / control según referencia; no crea códigos.</small>';
}
function bindGraph(){const canvas=$('#free-canvas');if(!canvas?.addEventListener)return;let drag=null,skip=false,pan=null;const view=$('#free-viewport');
 canvas.classList.toggle('pan-mode',orgMode==='pan');
 canvas.addEventListener('pointerdown',e=>{if(orgMode!=='pan'||e.button!==0)return;e.preventDefault();pan={x:e.clientX,y:e.clientY,l:view.scrollLeft,t:view.scrollTop};canvas.setPointerCapture(e.pointerId);});
 canvas.addEventListener('pointermove',e=>{if(pan){view.scrollLeft=pan.l+pan.x-e.clientX;view.scrollTop=pan.t+pan.y-e.clientY;}});
 canvas.addEventListener('pointerup',()=>{pan=null});canvas.addEventListener('pointercancel',()=>{pan=null});
 canvas.addEventListener('pointerdown',e=>{const el=e.target.closest('[data-graph-id]');if(!el||orgLocked()||orgMode!=='move'||e.button!==0)return;const n=node(el.dataset.graphId);graphDragging58=true;drag={el,n,p:graphLayout(n,org().indexOf(n)),x:e.clientX,y:e.clientY,moved:false};el.setPointerCapture(e.pointerId);});
 canvas.addEventListener('pointermove',e=>{if(!drag)return;const dx=(e.clientX-drag.x)/orgZoom,dy=(e.clientY-drag.y)/orgZoom;if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;if(!drag.moved)return;const p={...drag.p,x:Math.round(Math.max(0,Math.min(10000,drag.p.x+dx))),y:Math.round(Math.max(0,Math.min(10000,drag.p.y+dy)))};drag.next=p;drag.el.style.left=p.x+'px';drag.el.style.top=p.y+'px';$('#free-lines').innerHTML=graphEdges(graphNodes(chartFilterNodes()),{[drag.n.id]:p});});
 function finish(e){if(!drag)return;const d=drag;drag=null;graphDragging58=false;if(d.moved&&d.next){skip=true;graphSave(d.n.id,d.next);orgSelected=d.n.id;setTimeout(()=>{skip=false;render()},0);}}
 canvas.addEventListener('pointerup',finish);canvas.addEventListener('pointercancel',finish);
 canvas.addEventListener('click',e=>{const el=e.target.closest('[data-graph-id]');if(el&&!skip&&orgMode!=='pan')graphClick(node(el.dataset.graphId));});
 canvas.addEventListener('keydown',e=>{const el=e.target.closest('[data-graph-id]');if(!el||orgLocked()||orgMode!=='move'||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const n=node(el.dataset.graphId),p=graphLayout(n,org().indexOf(n)),step=e.shiftKey?25:5,dx=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,dy=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0;graphSave(n.id,{x:Math.max(0,Math.min(10000,p.x+dx)),y:Math.max(0,Math.min(10000,p.y+dy))});orgSelected=n.id;render();document.querySelector('[data-graph-id="'+n.id+'"]')?.focus();});
 canvas.addEventListener('dblclick',e=>{const el=e.target.closest('[data-graph-id]');if(el&&orgMode==='move')graphDetails(node(el.dataset.graphId));});
}
function chartFilterNodes(){return org().filter(n=>!n.legacy&&(!role||role===n.role)&&(!level||(level==='1'?(n.id==='1000'||n.parent==='1000'):level==='2'?below(n.id,'2000'):level==='3'?below(n.id,'3000'):true))&&has(label(n.id)+' '+(n.position||'')+' '+n.owner,oq));}

function chartList() {
  let list = org().filter(n => !n.legacy && (!role || role === n.role) && (!level || (level==='1'?(n.id==='1000'||n.parent==='1000'):level==='2'?below(n.id,'2000'):level==='3'?below(n.id,'3000'):true)) && has(label(n.id) + ' ' + (n.position||'') + ' ' + n.owner, oq)),
    buttons = n => row(btn('Editar', () => areaForm(n)) + btn('Trasladar', () => areaForm(n, true)) + (!orgLocked()?btn('+ Subsección',()=>areaForm(null,false,false,false,n.id)):'') + orgActions(n)),
    badge = n => '<span class="tag" style="color:#22304a;background:' + roles[n.role][1] + '">' + roles[n.role][0] + '</span>';
  function branch(parent) {
    return org().filter(n => n.parent === parent && list.some(t => below(n.id, t.id))).map(n => {
      let sub = org().some(t => !t.legacy && t.parent === n.id),
        hide = collapsed.has(n.id) && !oq && !role && !level;
      return '<div class="node" style="border-left:5px solid ' + roles[n.role][1] + '">' + bar(row((sub ? btn(hide ? '▸' : '▾', () => {
        hide ? collapsed.delete(n.id) : collapsed.add(n.id);
        render();
      }) : '') + '<div><b>' + esc(label(n.id)) + '</b><small>' + esc(n.owner) + '</small></div>' + badge(n)) + buttons(n)) + '</div>' + (hide ? '' : '<div class="tree">' + branch(n.id) + '</div>');
    }).join('');
  }
  if (visual) return period==='2026' ? freeDiagram(list) : diagram(list);
  return tree ? branch('') : scrollBox(table(['Dependencia', 'Cargo / denominación', 'Superior', 'Rol', 'Responsable', 'Acciones'], list.map(n => [esc(label(n.id)), esc(n.position||'—'), esc(label(n.parent)), badge(n), esc(n.owner), buttons(n)])));
}
function chart() {
  const formalCount=org().filter(n=>!n.legacy).length;
  return title('Organigrama', period==='2024-2025'?'Referencia institucional 2024–2025 · solo lectura':'Estructura institucional '+esc(period||'')+' · '+formalCount+' dependencias '+(orgLocked()?'de consulta':'editables'), organigramControls() + (period==='2026'?orgExportButtons59(orgSVG59,'Organigrama-2026-diseño',true)+orgExportButtons59(orgTreeSVG591,'Arbol-codificado-2026',true,'Árbol codificado · '):'') + btn('CSV', () => csv('Organigrama', [['Código', 'Nombre', 'Cargo / denominación', 'Superior', 'Rol', 'Responsable', 'Homologación'], ...org().map(n => [n.code, n.name, n.position||'', label(n.parent), roles[n.role][0], n.owner, n.legacy?'Pendiente':'Estructura 2026'])])) + btn('Nueva dependencia', () => areaForm(), 'primary', 2)) +
    card(row(search('Buscar área, cargo o responsable', oq, x => { oq = x; $('#chart').innerHTML = chartList(); bindGraph(); }) +
      select('Rol', [['', 'Todos los roles'], ...roleList], role, x => { role = x; render(); }) +
      select('Nivel', [['', 'Todos los niveles'], ['1', 'Gerencia y asesorías'], ['2', 'Subgerencia de Salud'], ['3', 'Subgerencia Administrativa']], level, x => { level = x; render(); }) +
      btn(showPositions?'Ocultar cargos':'Mostrar cargos',()=>{showPositions=!showPositions;render()},showPositions?'active':'') +
      btn('Diagrama', () => { visual = true; render(); }, visual ? 'active' : '') +
      btn('Árbol', () => { tree = true; visual = false; render(); }, !visual && tree ? 'active' : '') +
      btn('Matriz', () => { tree = false; visual = false; render(); }, !visual && !tree ? 'active' : '') +
      btn('Expandir', () => { collapsed.clear(); render(); }, 'plain') +
      btn('Contraer', () => { collapsed = new Set(org().filter(n=>!n.legacy).map(n => n.id)); render(); }, 'plain')) +
      (period==='2024-2025'?historicalImage()+'<h3>Árbol de referencias codificadas de las TRD</h3><p class="muted">Descarga el árbol completo con códigos, colores y conexiones, incluso si hay filtros o ramas contraídas.</p>'+orgExportButtons59(orgTreeSVG591,'Arbol-codificado-2024-2025',true):period==='2026'?currentOrganigramImage()+'<h3>Estructura jerárquica editable · 2026</h3>':'') +
      '<div class="line" id="chart">' + chartList() + '</div>') +
      (period==='2026'?legacyAreasSection():'');
}
function legacyAreasSection(){
 const pending=org().filter(n=>n.legacy&&n.code);
 if(!pending.length)return '';
 return card('<div class="legacy-area-head"><div><small>CONSERVACIÓN DE LA BASE ANTERIOR</small><h2>TRD anteriores pendientes de homologación</h2><p>Estas dependencias pertenecen a la estructura previa. Se conservan para que puedas revisar sus borradores y decidir su correspondencia con el organigrama 2026. No forman parte del árbol institucional 2026.</p></div>'+tag(pending.length+' áreas por revisar','warn')+'</div>'+scrollBox(table(['Código anterior','Dependencia anterior','TRD base','Acciones'],pending.map(n=>[esc(n.code),esc(n.name),String((db.drafts[n.id]||db.trd_data[n.id]||[]).length),row(orgActions(n))]))));
}
let ccdArea = '',
  cq = '',
  historyArea = '';
function historyView() {
  return title('Bitácora histórica', 'Las restauraciones se aplican en un borrador.', picker(historyArea, x => {
    historyArea = x;
    render();
  }, true)) + card(db.trd_changelog.filter(l => !historyArea || historyArea === l.a).map(l => '<div class="line">' + bar('<div><small>' + esc(l.time + ' · ' + label(l.a)) + '</small><b>' + esc(l.what) + '</b></div>' + (l.before ? row(btn('Comparar', () => modal('Cambios', scrollBox(table(['Anterior', 'Nuevo'], Array.from({
    length: Math.max(l.before.length, l.after.length)
  }, (_, i) => [esc(summary(l.before[i])), esc(summary(l.after[i]))]))))) + btn('Restaurar', () => revert(l))) : '')) + '<p class="wrap">' + esc(l.why) + '</p></div>').join('') || 'Sin movimientos registrados.');
}
let interview=null, iq='', ia='', rec=null, clock, seconds=0, started=0, capture=null, openingMic=false, closingMic=false, voiceStatus='', speechStatus='', audioBusy=false, audioDeleting=false, cloudTimer, audioDB, speechRetry, voiceURL,lastListedInterview;
const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
const questions=['¿Qué funciones realiza la dependencia?','¿Qué series y tipos documentales produce?','¿Qué soportes y formatos utiliza?','¿En qué momento se cierra el expediente?','¿Qué plazos y disposiciones propone y con qué fundamento?','¿Qué series se deben crear, modificar o anular?'];
const audioOwner=()=>key;
const interviewAreas=()=>org().filter(n=>!n.legacy||n.code).map(n=>[n.id,label(n.id)]).sort((a,b)=>cmp(a[1],b[1]));
const audioBucket='trd-entrevistas';
function audioOpen(){if(!audioDB)audioDB=new Promise((resolve,reject)=>{if(!window.indexedDB)return reject(Error('IndexedDB no disponible'));const r=window.indexedDB.open('proinsalud-audio-v1',1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('segments',{keyPath:'id'}).createIndex('owner','owner');d.createObjectStore('chunks',{keyPath:'id'}).createIndex('segment','segment');};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}).catch(e=>{audioDB=null;throw e});return audioDB;}
async function audioWrite(store,record){const d=await audioOpen();return new Promise((resolve,reject)=>{const t=d.transaction(store,'readwrite');t.objectStore(store).put(record);t.oncomplete=()=>resolve();t.onerror=t.onabort=()=>reject(t.error||Error('No se pudo guardar audio local'));});}
async function audioRead(store,index,value){const d=await audioOpen();return new Promise((resolve,reject)=>{const r=d.transaction(store,'readonly').objectStore(store).index(index).getAll(value);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function audioRemove(segment){const d=await audioOpen(),parts=await audioRead('chunks','segment',segment);return new Promise((resolve,reject)=>{const t=d.transaction(['segments','chunks'],'readwrite');t.objectStore('segments').delete(segment);for(const p of parts)t.objectStore('chunks').delete(p.id);t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(t.error);});}
async function audioBlob(seg){const parts=await audioRead('chunks','segment',seg.id);return new Blob(parts.sort((a,b)=>a.seq-b.seq).map(p=>p.blob),{type:seg.mime||'audio/webm'});}
function audioPath(seg){return [seg.period,seg.area,seg.interview,seg.id].map(v=>encodeURIComponent(String(v))).join('/')+'.'+(seg.mime?.includes('mp4')?'m4a':seg.mime?.includes('ogg')?'ogg':'webm');}
function audioTarget(seg){return (portfolio?.periods?.[seg.period]?.data||(!portfolio&&seg.period==='local'?db:null))?.entrevistas.find(t=>t.id===seg.interview&&t.area===seg.area);}
function audioMeta(seg,patch){const t=audioTarget(seg);if(!t)return null;t.audio??=[];let m=t.audio.find(x=>x.id===seg.id);if(!m){m={id:seg.id,mime:seg.mime,path:audioPath(seg),created:seg.created,consentAt:seg.consentAt};t.audio.push(m);}Object.assign(m,patch);return m;}
function voiceNotice(t){voiceStatus=t;const el=$('#voice-status');if(el)el.textContent=t;}
function speechNotice(t){speechStatus=t;const el=$('#mic');if(el)el.textContent=t;}
function voiceButtons(){if(!$('#talk'))return;const live=!!capture||openingMic||closingMic||audioDeleting;for(const sel of ['#voice-start','#voice-area','#voice-consent']){const e=$(sel);if(e)e.disabled=live||(sel==='#voice-area'&&!!interview?.audio?.length);}for(const sel of ['#voice-stop','#voice-pause']){const e=$(sel);if(e)e.disabled=!capture||closingMic;}const el=$('#clock');if(el)el.className=capture?'live':'';}
function voiceList(){return db.entrevistas.filter(t=>(!ia||ia===t.area)&&has([label(t.area),t.leader,t.text,t.obs,t.date].join(' '),iq)).sort((a,b)=>String(b.date).localeCompare(String(a.date))||cmp(label(a.area),label(b.area))).map(t=>btn('<div>'+esc(label(t.area))+'<small>'+esc((t.leader||'Sin entrevistado')+' · '+t.date+' · '+(t.audio?.length||0)+' audio(s)')+'</small></div>',()=>{if(audioDeleting||openingMic||closingMic||capture)return notify('Finaliza la grabación o eliminación antes de cambiar de entrevista.');interview=t;area=t.area;voiceStatus='';speechStatus='';render();},'wide '+(t===interview?'active':''))).join('')||info('Sin entrevistas para mostrar.');}
function newInterview(){if(audioDeleting)return notify('Espera a que termine la eliminación de audio.');if(openingMic||closingMic||capture)return notify('Pausa o finaliza la grabación primero.');interview=null;voiceStatus='';speechStatus='';render();}
function voice(){if(!interview)interview={id:uid(),area:node(area)?area:interviewAreas()[0]?.[0],date:new Date().toLocaleDateString('sv-SE'),leader:'',author:'',text:'',obs:'',seconds:0,audio:[],consent:false};const t=interview;
 return title('Entrevistas archivísticas','Grabación de audio, transcripción en español y guardado por dependencia/TRD.',btn('Nueva entrevista',newInterview,'',2)+btn('Analizar entrevista con IA',()=>analysisGo59(t),'primary')+btn('Guardar y sincronizar',async()=>{if(audioDeleting||capture||openingMic||closingMic)return notify('Finaliza primero la grabación o eliminación.');storeVoice();await flushAudio();if(token&&dirty)await sync(true);notify((dirty||interview?.audio?.some(a=>a.state!=='uploaded'))?'Entrevista guardada localmente · quedan elementos pendientes de sincronizar':'Entrevista guardada');},'primary',7))+'<div class="split"><div>'+card('<div id="talk"><label>Dependencia / TRD<select id="voice-area" name="voiceArea" '+(t.audio?.length?'disabled':'')+'>'+opts(interviewAreas(),t.area)+'</select></label>'+grid(field('Líder entrevistado','leader',t.leader)+field('Entrevistador','author',t.author))+field('Fecha','date',t.date,'type="date"')+info('Solicita autorización expresa. La voz puede enviarse al servicio de reconocimiento del navegador. No grabes datos clínicos ni información sensible innecesaria. El texto se guarda automáticamente; el audio se conserva en este dispositivo durante la grabación y se sube al finalizar cada segmento.')+'<label><input type="checkbox" id="voice-consent" '+(t.consent?'checked':'')+'> Confirmo autorización de grabación y transcripción</label>'+row('<button type="button" id="voice-start" class="primary" data-action="'+(actions.push(listen)-1)+'">'+ico(3)+' Grabar / Reanudar</button><button type="button" id="voice-pause" data-action="'+(actions.push(()=>pause(false))-1)+'">Pausar</button><button type="button" id="voice-stop" data-action="'+(actions.push(()=>pause(true))-1)+'">Finalizar grabación</button><span id="clock"></span>')+'<small id="mic">'+esc(speechStatus||(Speech?'Dictado disponible según el navegador':'Dictado automático no disponible; el audio y texto manual siguen disponibles.'))+'</small><div class="voice-status" id="voice-status">'+esc(voiceStatus||'Listo. Selecciona la dependencia y confirma la autorización.')+'</div><small id="voice-sync">'+(token?(dirty?'Texto: sincronización pendiente':'Texto: sin cambios pendientes'):'Texto: guardado en este dispositivo')+'</small>'+row(['[Entrevistador]','[Entrevistado]'].map(v=>btn(v,()=>insert('\n'+v+' '),'plain')).join(''))+'<details><summary>Preguntas guía</summary>'+questions.map(v=>btn(esc(v),()=>insert('\n[Entrevistador] '+v+'\n'),'plain wide')).join('')+'</details>'+ta('Transcripción (editable)','text',t.text,9)+'<div id="interim" class="muted"></div>'+ta('Observaciones técnicas · series, soportes y plazos','obs',t.obs,5)+'</div><h3>Grabaciones de esta entrevista</h3><div id="voice-audio">'+audioList(t)+'</div><div id="voice-player"></div>'+row(btn('Reintentar envío de audio',async()=>{await flushAudio(true);refreshVoiceAudio();})+btn('Acta · PDF / Word',()=>{if(capture||closingMic||openingMic)return notify('Finaliza la grabación antes de generar el acta.');storeVoice();preview('Acta de entrevista archivística',t.area,info(esc(t.date+' · '+t.author+' / '+t.leader))+'<h2>Transcripción</h2><div class="wrap">'+esc(t.text)+'</div><h2>Observaciones técnicas</h2><div class="wrap">'+esc(t.obs)+'</div>',['Entrevistador · '+t.author,'Entrevistado · '+t.leader]);})+btn('Crear TRD',()=>{if(!node(t.area)?.code)return notify('Asigna primero un código documental a la dependencia.');storeVoice();go(2,t.area);})+btn('Actualizar TRD',()=>{if(!updateAreas().some(([a])=>a===t.area))return notify('Esta dependencia aún no tiene TRD. Usa Crear TRD.');storeVoice();go(1,t.area);})))+'</div><div>'+card('<h2>Entrevistas guardadas</h2>'+row(search('Buscar entrevista',iq,x=>{iq=x;$('#saved').innerHTML=voiceList();})+select('Dependencia',[['','Todas las dependencias'],...interviewAreas()],ia,x=>{ia=x;$('#saved').innerHTML=voiceList();}))+'<div class="scroll" id="saved">'+voiceList()+'</div>')+'</div></div>';}
function audioList(t){
 const items=t.audio||[], bytes=items.reduce((sum,a)=>sum+(Number(a.bytes)||0),0);
 return (items.length?'<p class="muted">'+items.length+' grabación(es) · '+(bytes/1048576).toFixed(2)+' MiB registrados. Descarga y verifica tu copia antes de eliminar, según la política de conservación institucional.</p>':'')+ (items.map((a,i)=>'<div class="audio-row"><div><b>Grabación '+(i+1)+'</b><small>'+esc(a.state==='deleting'?'Eliminación pendiente · reintentar':a.state==='uploaded'?(a.partial?'En Supabase · recuperación parcial':'En Supabase'):a.state==='recording'?'En grabación / recuperación local':a.state==='error'?'Audio pendiente · revisar dispositivo':a.state==='partial'?'Recuperación parcial · verificar audio':'Guardada localmente · pendiente de envío')+' · '+Math.round((a.bytes||0)/1024)+' KiB</small></div>'+row(btn('Reproducir',()=>playAudio(t,a,false))+btn('Descargar',()=>playAudio(t,a,true))+(!locked()&&a.state!=='recording'?btn(a.state==='deleting'?'Reintentar eliminación':'Eliminar audio',()=>deleteInterviewAudio(t,a),'danger') :''))+'</div>').join('')||'<p class="muted">Todavía no hay archivos de audio.</p>');
}
// Eliminar solo el binario seleccionado; confirmar la intención en la nube antes de Storage.
async function audioObjectExists(path){
 const parts=path.split('/'), name=parts.pop(), prefix=parts.join('/');
 const r=await storageFetch('object/list/'+audioBucket,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefix,search:name,limit:100,offset:0})});
 const files=await r.json();if(!Array.isArray(files)||files.length>=100)throw Error('No se pudo comprobar el archivo en Storage.');
 return files.some(f=>f.name===name);
}
async function deleteInterviewAudio(t,a){
 if(!writable()||!token)return notify('Inicia sesión y selecciona un periodo abierto para eliminar el audio.');
 if(audioBusy||busy||capture||openingMic||closingMic)return notify('Finaliza la grabación y espera la sincronización antes de eliminar.');
 if(interview!==t||!db.entrevistas.includes(t)||!(t.audio||[]).includes(a))return notify('Selecciona de nuevo la entrevista.');
 const p=period, owner=audioOwner(), path=a.path, id=a.id;
 if(!p||!path||path!==audioPath({period:p,area:t.area,interview:t.id,id,mime:a.mime}))return notify('Ruta de audio no válida. No se eliminó nada.');
 if(!confirm('¿Eliminar definitivamente esta grabación de Supabase y de este dispositivo? Conserva primero una copia autorizada y verifica los plazos de conservación. No se borrarán la transcripción, la entrevista ni las propuestas IA.'))return;
 audioBusy=audioDeleting=true;voiceButtons();
 const sameSession=()=>audioOwner()===owner&&period===p&&interview===t&&token;
 try{
  // No eliminar si IndexedDB no puede comprobarse: podría quedar un segmento pendiente de reenvío.
  const segments=await audioRead('segments','owner',owner);
  if(!sameSession())throw Error('Cambió la sesión.');
  a.state='deleting';a.deleteRequestedAt??=new Date().toISOString();
  t.updated=new Date().toISOString();if(!save())throw Error('No se pudo guardar la intención de eliminación localmente.');
  await sync(true);
  if(!sameSession()||dirty||cloudConflict)throw Error('Primero confirma la sincronización de la entrevista. No se solicitó borrar el archivo.');
  const remoteAudio=cloudBase?.periods?.[p]?.data?.entrevistas?.find(i=>i.id===t.id)?.audio?.find(x=>x.id===id);
  if(remoteAudio?.state!=='deleting'||remoteAudio.path!==path)throw Error('La nube aún no confirmó la solicitud de eliminación.');
  // API de Storage, no DELETE SQL. Si el intento anterior ya borró el objeto, reanudar es seguro.
  const storageName=path.split('/').map(decodeURIComponent).join('/');
  if(await audioObjectExists(storageName)){
   await storageFetch('object/'+audioBucket,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:[storageName]})});
   if(await audioObjectExists(storageName))throw Error('Storage conserva el archivo: verifica el permiso DELETE y que seas quien lo subió.');
  }
  if(!sameSession())throw Error('Cambió la sesión; la solicitud queda pendiente para reintentar.');
  if(segments.some(s=>s.id===id&&s.interview===t.id))await audioRemove(id);
  if(voiceURL){URL.revokeObjectURL(voiceURL);voiceURL=null;const player=$('#voice-player');if(player)player.innerHTML='';}
  // Conservar una marca sin binario para evitar reenvíos desde copias locales ya conciliadas.
  t.audioDeleted??={};t.audioDeleted[id]={path,at:new Date().toISOString(),bytes:Number(a.bytes)||0};
  t.audio=t.audio.filter(x=>x.id!==id);t.updated=new Date().toISOString();
  log(t.area,'Eliminación de audio de entrevista','Grabación retirada de Storage; transcripción y entrevista conservadas.',{interviewId:t.id,audioId:id,bytes:Number(a.bytes)||0});
  await sync(true);
  voiceNotice(dirty?'Archivo eliminado de Storage · referencia e historial pendientes de sincronizar.':'Audio eliminado de Storage. Entrevista y transcripción conservadas.');
 }catch(e){voiceNotice('Eliminación no finalizada: '+e.message+' · revisa el estado y reintenta.');notify(e.message);}
 finally{audioBusy=audioDeleting=false;refreshVoiceAudio();if($('#saved')&&page===3)$('#saved').innerHTML=voiceList();}
}
function refreshVoiceAudio(){if(page===3&&!dashboardMode&&interview&&$('#voice-audio')){$('#voice-audio').innerHTML=audioList(interview);voiceButtons();}}
function tick(){const s=seconds+(capture&&!closingMic?Math.floor((Date.now()-started)/1000):0);const el=$('#clock');if(el)el.textContent=(capture?'● Grabando · ':'')+Math.floor(s/60)+':'+String(s%60).padStart(2,'0');return s;}
function bindVoice(){if(!capture)seconds=interview.seconds||0;tick();voiceButtons();const el=$('#talk');if(!el)return;el.oninput=e=>{const n=e.target.name;if(['leader','author','date','text','obs'].includes(n)){interview[n]=e.target.value;storeVoice();}};const a=$('#voice-area');if(a)a.onchange=()=>{if(capture||openingMic||closingMic||interview.audio?.length)return;interview.area=area=a.value;storeVoice();};const c=$('#voice-consent');if(c)c.onchange=()=>{interview.consent=c.checked;storeVoice();};}
function storeVoice(){if(!interview||!writable()||!node(interview.area))return false;if(!db.entrevistas.includes(interview))db.entrevistas.unshift(interview);interview.seconds=tick();interview.updated=new Date().toISOString();const ok=save();if($('#saved')&&page===3&&(lastListedInterview!==interview.id||!capture)){lastListedInterview=interview.id;$('#saved').innerHTML=voiceList();}scheduleCloud();return ok;}
function insert(s){if(!interview)return;const el=$('[name=text]');interview.text=(interview.text||'')+s;if(el){el.value=interview.text;el.scrollTop=el.scrollHeight;}storeVoice();}
function speechStop(){clearTimeout(speechRetry);const r=rec;rec=null;if(r){r.onend=null;try{r.abort();}catch{}}const el=$('#interim');if(el)el.textContent='';}
function speechStart(session){if(!Speech){speechNotice('Audio activo · dictado no disponible en este navegador.');return;}if(capture!==session||closingMic)return;const r=rec=new Speech();r.lang='es-CO';r.continuous=true;r.interimResults=true;let finals=new Set(),fatal=false;
 r.onresult=e=>{if(rec!==r||capture!==session||closingMic)return;let interim='',text='';for(let i=e.resultIndex;i<e.results.length;i++){const v=e.results[i];if(v.isFinal&&!finals.has(i)){finals.add(i);text+=v[0].transcript+' ';}else if(!v.isFinal)interim+=v[0].transcript;}if(text)insert(text);const el=$('#interim');if(el)el.textContent=interim;};
 r.onstart=()=>speechNotice('Transcribiendo en vivo (es-CO)');r.onerror=e=>{fatal=['not-allowed','service-not-allowed','audio-capture','network','language-not-supported'].includes(e.error);speechNotice('Dictado: '+e.error+' · el audio continúa. '+(fatal?'Pausa y reanuda para intentar nuevamente.':'Reconectando…'));};r.onend=()=>{if(rec!==r)return;rec=null;if(capture===session&&!closingMic&&!fatal)speechRetry=setTimeout(()=>speechStart(session),600);};try{r.start();}catch(e){rec=null;speechNotice('No se pudo iniciar el dictado. El audio continúa.');}}
async function listen(){if(audioDeleting)return notify('Espera a que termine la eliminación de audio.');if(!writable()||capture||openingMic||closingMic)return;if(!interview?.consent)return notify('Confirma la autorización de grabación.');if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return notify('La grabación requiere Chrome/Edge compatible, HTTPS o localhost y permiso de micrófono.');openingMic=true;voiceButtons();let stream,seg;const t=interview,owner=audioOwner(),p=period||'local';
 try{await audioOpen();stream=await navigator.mediaDevices.getUserMedia({audio:true});if(interview!==t||audioOwner()!==owner||page!==3||dashboardMode||locked())throw Error('Cambió la entrevista; vuelve a iniciar.');const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(m=>MediaRecorder.isTypeSupported(m));const m=new MediaRecorder(stream,mime?{mimeType:mime,audioBitsPerSecond:48000}:{});seg={id:uid(),owner,period:p,area:t.area,interview:t.id,created:new Date().toISOString(),mime:m.mimeType||mime||'audio/webm',state:'recording',consentAt:new Date().toISOString()};if(!storeVoice())throw Error('No hay espacio para guardar la entrevista.');await audioWrite('segments',seg);audioMeta(seg,{state:'recording',bytes:0});if(!storeVoice())throw Error('No se pudo guardar el vínculo con la TRD.');const session={m,stream,seg,t,seq:0,bytes:0,chain:Promise.resolve(),failed:false};capture=session;seconds=t.seconds||0;started=Date.now();
 m.ondataavailable=e=>{if(!e.data?.size)return;const seq=session.seq++;session.bytes+=e.data.size;session.chain=session.chain.then(()=>audioWrite('chunks',{id:seg.id+':'+seq,segment:seg.id,seq,blob:e.data})).catch(err=>{session.failed=true;voiceNotice('Error de almacenamiento local del audio: '+err.message);if(capture===session&&!closingMic)pause(true);});if(session.bytes>=20*1024*1024&&capture===session&&!closingMic){voiceNotice('Límite del segmento alcanzado; finalizando.');pause(false);}};
 m.onerror=e=>{session.failed=true;voiceNotice('Error de grabación: '+(e.error?.message||'dispositivo'));if(capture===session&&!closingMic)pause(true);};m.onstop=()=>finishAudio(session);m.start(1000);clock=setInterval(()=>{tick();if(Date.now()-started>=30*60*1000&&!closingMic)pause(false);},1000);speechStart(session);voiceNotice('Grabando audio · guardado local cada segundo.');refreshVoiceAudio();
 }catch(e){stream?.getTracks().forEach(t=>t.stop());capture=null;voiceNotice('No se pudo iniciar el micrófono: '+e.message);if(seg){await audioRemove(seg.id).catch(()=>{});const target=audioTarget(seg);if(target)target.audio=(target.audio||[]).filter(a=>a.id!==seg.id);save();}}finally{openingMic=false;voiceButtons();}}
function pause(final=false){if(openingMic)return false;if(!capture){speechStop();return !closingMic;}if(closingMic)return false;const s=capture;seconds=tick();closingMic=true;s.t.seconds=seconds;speechStop();clearInterval(clock);voiceNotice(final?'Finalizando y guardando audio…':'Guardando segmento en pausa…');voiceButtons();try{if(s.m.state!=='inactive')s.m.stop();else finishAudio(s);}catch{finishAudio(s);}return false;}
async function finishAudio(s){if(s.finishing)return;s.finishing=true;closingMic=true;try{await s.chain;const seg=s.seg;seg.state=s.failed?'partial':'ready';seg.bytes=s.bytes;seg.duration=Math.max(0,Math.round((Date.now()-started)/1000));await audioWrite('segments',seg);audioMeta(seg,{state:s.failed?'partial':'local',bytes:s.bytes,duration:seg.duration});save();voiceNotice(s.failed?'Audio parcial guardado localmente; verifica el archivo.':'Segmento guardado localmente. Sincronizando…');}catch(e){audioMeta(s.seg,{state:'error',bytes:s.bytes});save();voiceNotice('No se pudo terminar el archivo: '+e.message);}finally{s.stream.getTracks().forEach(t=>t.stop());if(capture===s)capture=null;closingMic=false;clearInterval(clock);if(interview===s.t){seconds=s.t.seconds||seconds;tick();}speechNotice('En pausa · puedes reanudar o iniciar otro segmento.');refreshVoiceAudio();scheduleCloud();}await flushAudio();}
async function storageFetch(path,opts={},retry=false){if(!token)throw Error('Inicia sesión para usar Supabase Storage.');const r=await fetch(config.url+'/storage/v1/'+path,{...opts,headers:{apikey:config.key,Authorization:'Bearer '+token,...opts.headers}});if(r.status===401&&!retry&&authSession?.refresh_token){await refreshAuthSession();return storageFetch(path,opts,true);}if(!r.ok)throw Error('Storage HTTP '+r.status+' · revisa el bucket privado y sus políticas.');return r;}
async function flushAudio(recover=false){if(!window.indexedDB||audioBusy||capture||openingMic||closingMic)return;audioBusy=true;const owner=audioOwner();let failed=0,uploaded=0;try{const segments=await audioRead('segments','owner',owner);for(const s of segments){if(audioOwner()!==owner)break;const target=audioTarget(s);if(!target)continue;if(target.audioDeleted?.[s.id]){if(!dirty)await audioRemove(s.id).catch(()=>{});continue;}if(target.audio?.some(a=>a.id===s.id&&a.state==='deleting'))continue;const pd=portfolio?.periods?.[s.period];if(pd?.closed)continue;if(s.state==='recording'){if(!recover)continue;if(!confirm('Se encontró un segmento sin finalizar. ¿Intentar recuperar el audio parcial?'))continue;s.state='partial';await audioWrite('segments',s);}if(target.audio?.some(a=>a.id===s.id&&a.state==='uploaded')){if(!dirty)await audioRemove(s.id).catch(()=>{});continue;}const blob=await audioBlob(s);if(!blob.size){audioMeta(s,{state:'error',bytes:0});save();failed++;continue;}if(!token){audioMeta(s,{state:s.state==='partial'?'partial':'local',bytes:blob.size});save();continue;}try{await storageFetch('object/'+audioBucket+'/'+audioPath(s),{method:'POST',headers:{'Content-Type':(s.mime||'audio/webm').split(';')[0],'x-upsert':'true'},body:blob});if(audioOwner()!==owner)break;audioMeta(s,{state:'uploaded',bytes:blob.size,partial:s.state==='partial',uploadedAt:new Date().toISOString()});save();uploaded++;/* Keep local data until JSON revision confirmed. */}catch(e){failed++;audioMeta(s,{state:s.state==='partial'?'partial':'local',bytes:blob.size});save();voiceNotice('Audio pendiente: '+e.message+' · copia local conservada.');}}
 if(token&&dirty&&!capture&&!busy)await sync(true);if(token&&dirty)scheduleCloud();if(token&&!dirty&&audioOwner()===owner){for(const s of segments)if(audioTarget(s)?.audio?.some(a=>a.id===s.id&&a.state==='uploaded'))await audioRemove(s.id).catch(()=>{});}
 if(uploaded&&!failed)voiceNotice(dirty?'Audio subido · referencia JSON pendiente de sincronizar.':'Audio y referencia sincronizados en Supabase.');else if(!token&&!failed)voiceNotice('Audio conservado en este dispositivo.');else if(!uploaded&&!failed&&recover)voiceNotice('No hay segmentos de audio pendientes.');
 }catch(e){voiceNotice('Audio local pendiente: '+e.message);}finally{audioBusy=false;refreshVoiceAudio();}}
async function playAudio(t,a,dl){try{if(a.state==='recording'&&capture)return notify('Finaliza el segmento antes de reproducirlo.');let blob;const local=(await audioRead('segments','owner',audioOwner()).catch(()=>[])).find(x=>x.id===a.id&&x.interview===t.id);if(local)blob=await audioBlob(local);if(!blob?.size&&['uploaded','deleting'].includes(a.state)&&a.path){const r=await storageFetch('object/authenticated/'+audioBucket+'/'+a.path);blob=await r.blob();}if(!blob?.size)throw Error('No hay audio disponible en este dispositivo.');if(dl){download('Entrevista-'+t.area+'-'+a.id+'.'+(a.mime?.includes('mp4')?'m4a':a.mime?.includes('ogg')?'ogg':'webm'),blob,blob.type);return;}if(voiceURL)URL.revokeObjectURL(voiceURL);voiceURL=URL.createObjectURL(blob);const player=$('#voice-player');if(player&&interview===t){player.innerHTML='<audio controls preload="metadata" src="'+esc(voiceURL)+'"></audio>';}}catch(e){notify(e.message);}}
function scheduleCloud(delay=5000){if(!token||cloudTimer||cloudConflict)return;cloudTimer=setTimeout(()=>{cloudTimer=null;if(token&&dirty){if(busy)scheduleCloud(delay);else sync(true);}},delay);}
window.addEventListener('online',()=>{if(token&&db){scheduleCloud();flushAudio();}});
window.addEventListener('beforeunload',e=>{if(capture||openingMic||closingMic||dirty){e.preventDefault();e.returnValue='';}});

function validateDb(x) {
  if (x.version !== 1 || ![x.organigrama, x.ccd, x.trd_changelog, x.entrevistas].every(Array.isArray) || !x.meta || !x.drafts || !x.trd_data) throw Error('Estructura de respaldo inválida');
  const ids = new Set(x.organigrama.map(o => o.id)),
    codes = x.organigrama.map(o => o.code).filter(Boolean);
  if (!codes.length || ids.size !== x.organigrama.length || new Set(codes).size !== codes.length) throw Error('Áreas inválidas');
  for (let o of x.organigrama) {
    if (!Object.hasOwn(roles, o.role) || !/^[-\w.]+$/.test(o.id) || Object.hasOwn(Object.prototype, o.id)) throw Error('Nodo inválido');
    let n = o,
      i = 0;
    while (n.parent) {
      n = x.organigrama.find(z => z.id === n.parent);
      if (!n || ++i > ids.size) throw Error('Jerarquía inválida');
    }
  }
  for (let map of [x.drafts, x.trd_data]) for (let [a, list] of Object.entries(map)) {
    if (!ids.has(a) || !Array.isArray(list) || new Set(list.map(keyOf)).size !== list.length || list.some(r => ![r.f, r.sup, r.docs].every(Array.isArray) || !r.s || !r.title || typeof r.status !== 'string')) throw Error('Revisa los registros de ' + a);
  }
  if ([...x.ccd, ...x.entrevistas].some(t => !ids.has(t.area))) throw Error('Referencia de área inválida');
  return x;
}
function exportBackup() {
  download('Respaldo-TRD-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(payload()), 'application/json');
}
function backup() {
  return title('Datos y respaldo', 'Conserva las copias en una ubicación institucional protegida.') + card('<h2>Estado de los datos</h2>' + info((token ? 'Supabase · revisión ' + rev + (dirty ? ' · cambios locales pendientes' : ' · última versión cargada') : 'Modo local · solo este navegador') + ' · ' + Math.round(JSON.stringify(payload()).length / 1024) + ' KiB aproximados') + row(btn('Exportar JSON', exportBackup, 'primary', 9) + btn('Importar JSON', () => {
    let f = document.createElement('input');
    f.type = 'file';
    f.accept = '.json';
    f.onchange = async () => {
      try {
        let x = validatePortfolio(JSON.parse(await f.files[0].text()));
        if (confirm('¿Sustituir todo el estado local? Se descargará una copia previa.')) {
          exportBackup();
          installPortfolio(x);
          resetView();
        }
      } catch (e) {
        alert(e.message);
      }
    };
    f.click();
  }) + (token ? btn('Sincronizar / revisar diferencias', sync) + btn('Monitor Supabase', verifyCloud) + btn('Recargar nube', reloadCloud) : ''))) + card('<h2>Control de calidad de las fuentes</h2><p>Se preservan los campos vacíos. Las actas de PQRSF aparecen como 2000.2.16 en TRD y 2000.2.2.16 en CCD. Las secciones de Jurídica y Talento Humano figuran como 1001 Gerencia General en el CCD. Revisa antes de aprobar.</p>' + btn('Revisar campos incompletos o códigos sin pareja CCD', () => {
    clearFilters();
    issues = true;
    page = 0;
    render();
  }, 'plain')) + (portfolio ? '' : card('<h2>Restablecer datos iniciales</h2><p>Incluye las tablas, el CCD y el organigrama. Se reemplazan los cambios y las entrevistas locales.</p>' + btn('Restablecer todo', () => {
    if (prompt('Para reemplazar todo el estado escribe RESTABLECER') === 'RESTABLECER') {
      exportBackup();
      db = clone(base);
      resetView();
    }
  }, 'danger')));
}
function resetView() {
  area = areas()[0][0];
  interview = null;
  historyArea = ia = ccdArea = creation = '';
  save();
  go(0);
}
const authStorageKey = () => 'proinsalud.auth:' + (config.url || 'sin-proyecto');
function persistAuthSession(auth) {
  authSession = { access_token: auth.access_token, refresh_token: auth.refresh_token,
    expires_at: auth.expires_at || Math.floor(Date.now() / 1000) + (auth.expires_in || 3600), user: auth.user };
  token = authSession.access_token; authExpired=false;
  localStorage.setItem(authStorageKey(), JSON.stringify(authSession));
}
function clearAuthSession() {
  token = null; authSession = null;
  try { localStorage.removeItem(authStorageKey()); } catch {}
}
async function refreshAuthSession() {
  if(refreshFlight)return refreshFlight;
  const work=async()=>{
    const saved=JSON.parse(localStorage.getItem(authStorageKey())||'null');
    if(saved?.user?.id===authSession?.user?.id && saved?.refresh_token && saved.refresh_token!==authSession.refresh_token){persistAuthSession(saved);return;}
    if(!authSession?.refresh_token)throw Error('La sesión terminó. Ingresa nuevamente.');
    const res=await fetch(config.url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:authSession.refresh_token})});
    if(!res.ok){if(res.status===400||res.status===401){clearAuthSession();authExpired=true;updateCloudStatus('Sesión vencida · vuelve a ingresar');}throw Error('No fue posible renovar la sesión ('+res.status+'). Los cambios locales se conservan.');}
    persistAuthSession(await res.json());
  };
  refreshFlight=(typeof navigator!=='undefined'&&navigator.locks?.request)?navigator.locks.request(authStorageKey(),work):work();
  try{await refreshFlight;}finally{refreshFlight=null;}
}
function reconnect(){if(capture||openingMic||closingMic||audioBusy||busy)return notify('Finaliza la grabación o sincronización primero.');if(dirty&&!cache())return;authLoginView('Ingresa de nuevo con el mismo usuario para recuperar tus cambios.');}
async function restoreAuthSession() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(authStorageKey()) || 'null'); } catch { saved = null; }
  if (!saved?.refresh_token || !saved?.user?.id) return false;
  authSession = saved; token = saved.access_token || null;
  if (!saved.expires_at || saved.expires_at <= Math.floor(Date.now() / 1000) + 60) await refreshAuthSession();
  return !!token;
}
async function api(path, body, method = body ? 'POST' : 'GET', retried = false) {
  let res = await fetch(config.url + path, {
    method,
    headers: { apikey: config.key, ...(token ? { Authorization: 'Bearer ' + token } : {}),
      'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (res.status === 401 && authSession?.refresh_token && !retried && !path.includes('grant_type=refresh_token')) {
    await refreshAuthSession(); return api(path, body, method, true);
  }
  if (!res.ok) { let detail='';try{const j=await res.json();detail=String(j.message||'').slice(0,220);}catch{};if(res.status===404&&path.includes('/rpc/trd_v58_'))throw Error('Error 404: falta aplicar migracion_v5_8.sql o recargar el esquema API. Los cambios locales se conservan.');throw Error('Error '+res.status+(detail?' · '+detail:'. Revisa permisos o sesión.')+' Los cambios locales se conservan.'); }
  return res.status === 204 ? null : res.json();
}
function authSetupView(message = '') {
  $('#shell').innerHTML = '<div class="auth-screen"><section class="auth-card"><div class="auth-brand"><img src="./logo.jpeg" alt="PROINSALUD"><div><b>PROINSALUD</b><small>Gestión documental institucional</small></div></div><div class="auth-icon">' + ico(8) + '</div><small class="auth-eyebrow">CONFIGURACIÓN INICIAL</small><h1>Conecta tu espacio de trabajo</h1><p>El inicio de sesión institucional requiere configurar el proyecto Supabase antes de permitir el acceso.</p>' + (message ? '<div class="auth-error">' + esc(message) + '</div>' : '') + '<ol class="auth-steps"><li>Ejecuta <b>npm run preparar</b> con la URL, la clave publicable y el correo del administrador.</li><li>Ejecuta una sola vez el archivo <b>carga.sql</b> en Supabase SQL Editor.</li><li>Reinicia el servidor. Aparecerá el formulario de usuario y contraseña.</li></ol><div class="auth-help">No uses la clave <b>sb_secret</b> ni la clave service_role en el navegador. Utiliza la clave publicable y las políticas RLS.</div></section></div>';
}
function authLoginView(message = '') {
  const configured = !!(config.url && config.key);
  const remembered = (() => { try { return localStorage.getItem('proinsalud.last-user:' + (config.url || '')) || ''; } catch { return ''; } })();
  const connectionNotice = configured ? '' : '<div class="auth-setup-notice"><b>Conexión pendiente.</b> Configura Supabase para habilitar el acceso. El formulario se activa al generar public/config.js con npm run preparar.</div><button id="show-auth-setup" type="button" class="plain auth-setup-link">Ver instrucciones de conexión</button>';
  $('#shell').innerHTML = '<div class="auth-screen"><section class="auth-card"><div class="auth-brand"><img src="./logo.jpeg" alt="PROINSALUD"><div><b>PROINSALUD</b><small>Gestión documental institucional</small></div></div><div class="auth-icon">' + ico(5) + '</div><small class="auth-eyebrow">ACCESO INSTITUCIONAL</small><h1>Iniciar sesión</h1><p>Ingresa con las credenciales autorizadas para consultar y administrar los instrumentos archivísticos.</p><form id="login-form" autocomplete="on"><label>Usuario institucional<input name="email" type="email" value="' + esc(remembered) + '" placeholder="usuario@proinsalud.com" autocomplete="username" required></label><label>Contraseña<div class="password-wrap"><input id="login-password" name="password" type="password" placeholder="Escribe tu contraseña" autocomplete="current-password" required><button id="toggle-password" type="button" class="plain">Mostrar</button></div></label><button id="login-submit" class="primary auth-submit" type="submit" ' + (configured ? '' : 'disabled') + '>Ingresar al sistema</button><p class="auth-footnote">El usuario es el correo institucional registrado en Supabase Authentication. No compartas tu contraseña.</p><p class="auth-error" id="login-error" role="alert">' + esc(message) + '</p></form>' + connectionNotice + '<div class="auth-security">' + ico(7) + '<span>Conexión protegida · Acceso sujeto a autorización institucional</span></div></section></div>';
  const form = $('#login-form');
  $('#toggle-password').onclick = () => { const input = $('#login-password'); const show = input.type === 'password'; input.type = show ? 'text' : 'password'; $('#toggle-password').textContent = show ? 'Ocultar' : 'Mostrar'; };
  $('#show-auth-setup')?.addEventListener?.('click', () => authSetupView());
  form.onsubmit = async e => {
    e.preventDefault(); if (!configured) return; const submit = $('#login-submit'), error = $('#login-error');
    const values = Object.fromEntries(new FormData(form)); values.email = String(values.email || '').trim().toLowerCase();
    submit.disabled = true; submit.textContent = 'Verificando acceso…'; error.textContent = '';
    try {
      clearAuthSession();
      const auth = await api('/auth/v1/token?grant_type=password', { email: values.email, password: values.password });
      persistAuthSession(auth); key = 'trd:' + config.url + ':' + auth.user.id;
      localStorage.setItem('proinsalud.last-user:' + config.url, values.email);
      const x = await remote(), [seed] = await api('/rest/v1/trd_original?id=eq.1&select=data');
      if (!seed) throw Error('No se encontró la copia original. Verifica que ejecutaste carga.sql en Supabase.');
      base = validateDb(seed.data); const local = JSON.parse(localStorage.getItem(key));
      cloudBase=local?.dirty?(local.cloudBase??(local.rev===x.revision?clone(x.data):null)):clone(x.data); cloudConflict=false; cloudStatus=""; dirty=false;
      if (local?.dirty) { installPortfolio(local.db); rev = local.rev; dirty = true; notify('Se recuperaron cambios locales pendientes.'); }
      else { installPortfolio(x.data); rev = x.revision; cache(); }
      dashboardMode = true; history.replaceState(null, '', './'); render(); if(dirty)scheduleCloud(); if(token&&window.indexedDB)flushAudio();
    } catch (err) {
      clearAuthSession();
      error.textContent = err.message.includes('Error 400') || err.message.includes('Error 401') ? 'Usuario o contraseña incorrectos. Verifica tus credenciales.' : err.message.includes('Error 403') || err.message.includes('Error 406') ? 'El usuario existe, pero todavía no está autorizado. Solicita al administrador que lo habilite en trd_users y vuelve a intentar.' : err.message;
      submit.disabled = false; submit.textContent = 'Ingresar al sistema';
    }
  };
}
async function remote() {
  let [x] = await api('/rest/v1/trd_store?id=eq.1&select=data,revision');
  if (!x) throw Error('Cuenta sin acceso. Verifica la lista de usuarios y la carga SQL.');
  return x;
}
// Three-way merge: only use a known common ancestor. Older caches require explicit review.
const sameCloud=(a,b)=>{if(a===b)return true;if(a==null||b==null||typeof a!==typeof b)return false;if(typeof a!=='object')return false;if(Array.isArray(a)!==Array.isArray(b))return false;const ak=Object.keys(a),bk=Object.keys(b);return ak.length===bk.length&&ak.every(k=>Object.hasOwn(b,k)&&sameCloud(a[k],b[k]));};
function cloudArrayKey(path,lists){
 const name=path.at(-1), parent=path.at(-2);
 const fn=['organigrama','entrevistas','audio'].includes(name)?x=>x.id:name==='ccd'?x=>JSON.stringify([x.area,x.s,x.u]):parent==='drafts'||parent==='trd_data'?x=>JSON.stringify([x.s,x.u]):null;
 if(!fn)return null;
 return lists.every(a=>Array.isArray(a)&&a.every(x=>x&&typeof x==='object'&&fn(x)!==undefined)&&new Set(a.map(fn)).size===a.length)?fn:null;
}
function mergeCloud(base,local,remote,choices={},legacy=false){
 const conflicts=[];
 function walk(b,l,r,path){
  if(sameCloud(l,r))return l;
  if(!legacy){if(sameCloud(l,b))return r;if(sameCloud(r,b))return l;}
  const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  // For legacy, absence is ambiguous: require a choice rather than resurrect a deletion.
  if(obj(l)&&obj(r)&&(obj(b)||legacy)){
   const out={};for(const k of new Set([...Object.keys(r),...Object.keys(l),...Object.keys(b||{})])){const v=walk(b?.[k],l[k],r[k],[...path,k]);if(v!==undefined)Object.defineProperty(out,k,{value:v,enumerable:true,writable:true,configurable:true});}return out;
  }
  if(Array.isArray(l)&&Array.isArray(r)&&(Array.isArray(b)||legacy)){
   const old=Array.isArray(b)?b:[], fn=cloudArrayKey(path,[old,l,r]);
   if(fn){const bm=new Map(old.map(x=>[fn(x),x])),lm=new Map(l.map(x=>[fn(x),x])),rm=new Map(r.map(x=>[fn(x),x]));return [...new Set([...rm.keys(),...lm.keys(),...bm.keys()])].map(k=>walk(bm.get(k),lm.get(k),rm.get(k),[...path,k])).filter(v=>v!==undefined);}
   // Historial append-only: only combine when both retain the entire known baseline.
   if(!legacy&&path.at(-1)==='trd_changelog'&&l.length>=old.length&&r.length>=old.length&&sameCloud(l.slice(l.length-old.length),old)&&sameCloud(r.slice(r.length-old.length),old)){
    const la=l.slice(0,l.length-old.length),ra=r.slice(0,r.length-old.length);return [...la,...ra.filter(x=>!la.some(y=>sameCloud(x,y))),...old];
   }
  }
  const id=JSON.stringify(path);if(choices[id]==='local')return l;if(choices[id]==='remote')return r;
  conflicts.push({id,path,local:l,remote:r});return r;
 }
 return {data:walk(base,local,remote,[]),conflicts};
}
function updateCloudStatus(status){cloudStatus=status;const el=$('#cloud');if(el)el.textContent=status;const r=$('#cloud-revision');if(r)r.innerHTML=tag(token?'Supabase · v'+rev:authExpired?'Sesión vencida':'Modo local',token?'good':'warn');const v=$('#voice-sync');if(v)v.textContent='Texto: '+status;}
function cache(){
 try{localStorage.setItem(key,JSON.stringify({db:payload(),rev,dirty,cloudBase:dirty?cloudBase:null}));return true;}
 catch{try{localStorage.setItem(key,JSON.stringify({db:payload(),rev,dirty,cloudBase:null}));notify('Copia local guardada sin versión base por falta de espacio; una futura conciliación requerirá revisión.');return true;}catch{notify('No se pudo guardar la copia local. Exporta JSON antes de salir.');return false;}}
}
function syncSafe(){return !(capture||openingMic||closingMic||audioBusy||inlineEdit||editingTime||dialog.open||graphDragging58);}
function applyCloudMerge(data,x){
 validatePortfolio(data);const iid=interview?.id;const preferred=period;dirty=true;cloudBase=clone(x.data);rev=x.revision;cloudConflict=false;installPortfolio(clone(data),preferred);interview=iid?db.entrevistas.find(t=>t.id===iid)||null:null;cache();render();
}
function reviewCloud(x,local,result){
 const short=v=>v===undefined?'(no existe)':JSON.stringify(v,null,2);
 modal('Revisar diferencias de sincronización',info('No se sobrescribirá nada sin tu decisión. Revisa cada diferencia. Descarga ambas copias antes de aplicar.')+row(btn('Copia local',()=>download('TRD-local.json',JSON.stringify(local),'application/json'))+btn('Copia nube',()=>download('TRD-nube-v'+x.revision+'.json',JSON.stringify(x.data),'application/json')))+result.conflicts.map((c,i)=>card('<b>'+esc(c.path.join(' / ')||'Documento completo')+'</b><details><summary>Comparar valores</summary><div class="grid"><div><b>Local</b><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto">'+esc(short(c.local))+'</pre></div><div><b>Nube</b><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto">'+esc(short(c.remote))+'</pre></div></div></details><label>Conservar<select name="c'+i+'" required><option value="">Seleccionar…</option><option value="local">Local</option><option value="remote">Nube</option></select></label>')).join(''),(v)=>{
  try{if(!sameCloud(payload(),local))throw Error('Hubo cambios locales durante la revisión. Vuelve a sincronizar.');const choices=Object.fromEntries(result.conflicts.map((c,i)=>[c.id,v['c'+i]]));const m=mergeCloud(cloudBase,local,x.data,choices,!cloudBase);if(m.conflicts.length)throw Error('Selecciona todas las diferencias.');applyCloudMerge(m.data,x);scheduleCloud();notify('Conciliación aplicada localmente. Se verificará la revisión antes de enviar.');return true;}catch(e){notify(e.message);return false;}
 },'Aplicar selección');
}
async function writeCloudRecords(sent){
 if(!cloudBase){const current=await remote();if(current.revision!==rev)return null;cloudBase=clone(current.data);cache();}
 const changes=recordDelta58(cloudBase,sent);lastDelta58=changes.length;
 const result=await api('/rest/v1/rpc/trd_v58_apply',{expected_revision:rev,changes});
 if(result?.ok===false)return null;
 if(result?.ok!==true||!Number.isInteger(result.revision))throw Error('Respuesta de sincronización no reconocida. Los cambios locales se conservan.');
 return result;
}
async function verifyCloud(){
 let status=null,error='',localAudio=null;
 try{if(!token)throw Error('Inicia sesión para consultar Supabase.');status=await api('/rest/v1/rpc/trd_v58_status',{});if(status?.mode!=='records')throw Error('Respuesta del diagnóstico inválida.');}catch(e){error=e.message;}
 try{if(window.indexedDB)localAudio=(await audioRead('segments','owner',audioOwner())).length;}catch{}
 const lines=[['Sesión',token?'Activa (token presente)':authExpired?'Vencida':'Sin sesión'],['Revisión local',rev??'—'],['Revisión remota',status?.revision??'No verificada'],['Cambios locales',dirty?'Pendientes':'Sin pendientes'],['Último envío confirmado',lastSync58||'No registrado en esta sesión'],['Registros enviados último intento',lastDelta58??'—'],['Último error de sincronización',lastError58||'Ninguno registrado'],['Segmentos locales IndexedDB',localAudio??'No verificado']];
 if(status){lines.push(['Datos y copia de compatibilidad',status.consistent?'Coinciden':'NO COINCIDEN'],['TRD de trabajo (registros)',status.trd_records],['CCD',status.ccd],['Entrevistas',status.interviews],['Dependencias formales',status.official],['Dependencias de homologación',status.legacy],['Historial',status.history],['Operaciones de auditoría V5.8',status.audit],['Bucket privado',status.bucket_private?'Sí':'No / ausente'],['Archivos en Storage',status.files],['Referencias de audio confirmadas',status.linked],['Referencias subidas sin archivo',status.missing],['Referencias pendientes',status.pending],['Archivos sin referencia',status.unlinked]);}
 modal('Monitor de conexión y base de datos',info(esc(error||'Diagnóstico remoto consultado. La reproducción real del audio y permisos efectivos se prueban desde Entrevistas.'))+card(lines.map(([a,b])=>'<div class="settings-meta"><span>'+esc(a)+'</span><b>'+esc(b)+'</b></div>').join(''))+(status?card('<h3>Almacenamiento independiente · 2026</h3>'+Object.entries(status.modules||{}).map(([a,b])=>'<div class="settings-meta"><span>'+esc(a)+'</span><b>'+esc(b)+'</b></div>').join('')+'<small>Incluye registros y descriptores de colecciones.</small>'):'')+row(btn('Actualizar diagnóstico',verifyCloud,'primary')+btn('Cerrar',()=>dialog.close(),'plain')));
}

async function sync(automatic=false){
 automatic=automatic===true;if(busy)return;if(!token){if(authExpired&&!automatic)reconnect();return;}if(automatic&&cloudConflict)return;
 if(!dirty){if(!automatic)await verifyCloud();return;}
 busy=true;updateCloudStatus('Sincronizando…');let retry=false;
 try{
  const sent=clone(payload());
  const x=await writeCloudRecords(sent);
  if(x){lastSync58=new Date().toLocaleString('es-CO');lastError58='';rev=x.revision;cloudBase=sent;dirty=!sameCloud(payload(),sent);cloudConflict=false;cache();updateCloudStatus(dirty?'Cambios pendientes':'Sincronizado ✓');retry=dirty;return;}
  const latest=await remote();
  if(!syncSafe()){updateCloudStatus('Pendiente · termina la edición');retry=true;return;}
  const local=clone(payload());const m=mergeCloud(cloudBase,local,latest.data,{},!cloudBase);
  if(m.conflicts.length){cloudConflict=true;updateCloudStatus('Revisar diferencias');if(!automatic)reviewCloud(latest,local,m);else notify('Cambios conservados. Pulsa Revisar diferencias para conciliarlos.');return;}
  applyCloudMerge(m.data,latest);updateCloudStatus('Conciliado · pendiente de envío');retry=true;
 }catch(e){lastError58=e.message;updateCloudStatus(authExpired?'Sesión vencida · vuelve a ingresar':'Pendiente · reintentar');notify(e.message);if(authExpired&&syncSafe())render();if(token&&!cloudConflict&&(e instanceof TypeError||/Error 5\d\d|Error 429/.test(e.message)))scheduleCloud(15000);}
 finally{busy=false;if(retry)scheduleCloud();}
}
async function reloadCloud(silent = false) {
  if(capture||openingMic||closingMic||audioBusy)return notify('Finaliza la grabación y la sincronización de audio primero.');
  if(busy)return notify('Espera a que termine la sincronización actual.');
  if (!token || !silent && !confirm('¿Descartar los cambios locales y cargar la nube? Exporta JSON y descarga los audios pendientes primero.')) return;
  try {
    let snapshot = JSON.stringify(payload()),
      x = await remote();
    if (snapshot !== JSON.stringify(payload())) throw Error('Hay cambios nuevos. Intenta de nuevo.');
    dirty=false; cloudBase=clone(x.data); cloudConflict=false; installPortfolio(x.data,period);
    rev = x.revision;
    dirty = dirty || x.data.format!=='proinsalud-periodos-v1';
    cache(); updateCloudStatus(dirty?'Cambios pendientes':'Sincronizado ✓');if(dirty)scheduleCloud();
    interview = null;
    area = node(area) ? area : areas()[0][0];
    go(0);
    notify('Datos actualizados');
  } catch (e) {
    alert(e.message);
  }
}
async function logout() {
  if (busy||audioBusy||capture||openingMic||closingMic) return notify('Finaliza la grabación o sincronización antes de salir.'); speechStop();
  if (dirty && !confirm('Hay cambios pendientes. Quedarán en este navegador hasta volver a entrar. ¿Salir?')) return;
  if (!dirty) localStorage.removeItem(key);
  try { await api('/auth/v1/logout', {}, 'POST'); } catch {}
  clearAuthSession(); location.reload();
}
async function start() {
  try {
    if (config.local === true) {
      base = validateDb(await (await fetch('./base.json')).json());
      installPortfolio(JSON.parse(localStorage.getItem(key))?.db || clone(base));
      cache(); dashboardMode = true; history.replaceState(null, '', './'); render(); if(dirty)scheduleCloud(); if(token&&window.indexedDB)flushAudio(); return;
    }
    if (!config.url || !config.key) { authLoginView('Configura primero la conexión Supabase para habilitar el ingreso.'); return; }
    let restored = false;
    try { restored = await restoreAuthSession(); } catch { clearAuthSession(); }
    if (!restored) { authLoginView(); return; }
    key = 'trd:' + config.url + ':' + authSession.user.id;
    const x = await remote(), [seed] = await api('/rest/v1/trd_original?id=eq.1&select=data');
    if (!seed) throw Error('No se encontró la copia original de TRD en Supabase.');
    base = validateDb(seed.data); const local = JSON.parse(localStorage.getItem(key));
    cloudBase=local?.dirty?(local.cloudBase??(local.rev===x.revision?clone(x.data):null)):clone(x.data); cloudConflict=false; cloudStatus=""; dirty=false;
      if (local?.dirty) { installPortfolio(local.db); rev = local.rev; dirty = true; }
    else { installPortfolio(x.data); rev = x.revision; cache(); }
    dashboardMode = true; history.replaceState(null, '', './'); render(); if(dirty)scheduleCloud(); if(token&&window.indexedDB)flushAudio();
  } catch (e) {
    clearAuthSession(); authLoginView(e.message.includes('Error 401') || e.message.includes('Error 403') ? 'No fue posible validar el acceso o el usuario no tiene autorización institucional. Consulta al administrador.' : e.message);
  }
}
window.addEventListener('storage', e => {
  if(e.key===key&&db)notify('Otra pestaña actualizó la copia local. Usa una sola pestaña para editar y verifica la nube.');
});
// Edición tabular adaptable: los mismos controles pasan a formulario en móvil.
let inlineEdit=null;
function editRow(a,old=null,parent=null){if(!writable())return;inlineEdit={kind:'trd',a,old,parent,r:clone(old||{s:parent?.s||'',title:parent?.title||'',u:'',name:'',g:'',c:'',sup:[],f:[],docs:[],proc:''})};render();$('#inline-edit')?.scrollIntoView?.({block:'start'});}
function editCCD(old=null,parent=null){if(!writable())return;inlineEdit={kind:'ccd',old,parent,r:clone(old|| (parent?{...parent,u:'',name:''}:{area:ccdArea||area,sec:'',section:'',s:'',title:'',u:'',name:''}))};render();$('#inline-edit')?.scrollIntoView?.({block:'start'});}
function editGrid(labels,cells){return '<div class="edit-scroll"><table class="edit-grid"><thead><tr>'+labels.map(l=>'<th>'+esc(l)+'</th>').join('')+'</tr></thead><tbody><tr>'+cells.map((c,i)=>'<td data-label="'+esc(labels[i])+'">'+c+'</td>').join('')+'</tr></tbody></table></div>'}
const ein=(name,v,attrs='')=>'<input name="'+name+'" aria-label="'+name+'" value="'+esc(v)+'" '+attrs+'>';
function docInputs(d={name:'',p:false,el:'',d:false}){return '<tr><td data-label="Tipo documental">'+ein('docname',d.name,'required')+'</td><td data-label="Papel"><input type="checkbox" aria-label="Papel" '+(d.p?'checked':'')+'></td><td data-label="Electrónico">'+ein('docel',d.el)+'</td><td data-label="Digitalizado"><input type="checkbox" aria-label="Digitalizado" '+(d.d?'checked':'')+'></td><td><button type="button" class="danger remove-doc">Quitar</button></td></tr>'}
function inlinePanel(kind){let e=inlineEdit;if(!e||e.kind!==kind)return '';let r=e.r, fixed=e.parent?'readonly':'';let main=kind==='trd'?editGrid(['Código serie','Serie','Código subserie','Subserie','Gestión','Central'],[ein('s',r.s,'required pattern="[0-9]+" '+fixed),ein('title',r.title,'required '+fixed),ein('u',r.u,'pattern="[0-9]*"'),ein('name',r.name),ein('g',r.g,'type="number" min="0" step="1"'),ein('c',r.c,'type="number" min="0" step="1"')])+editGrid(['Soporte','Disposición final','Procedimiento'],[choices(supports,'sup',r.sup),choices(finals,'f',r.f),'<textarea name="proc" rows="7" aria-label="Procedimiento">'+esc(r.proc)+'</textarea>'])+'<h3>Tipos documentales</h3><div class="edit-scroll"><table class="edit-grid docs-grid"><thead><tr><th>Tipo documental</th><th>Papel</th><th>Electrónico (extensión)</th><th>Digitalizado</th><th>Acción</th></tr></thead><tbody id="inline-docs">'+r.docs.map(docInputs).join('')+'</tbody></table></div><button type="button" id="add-doc">+ Agregar documento</button>':editGrid(['Oficina','Código sección','Sección','Código serie','Serie','Código subserie','Subserie'],[picker(r.area),ein('sec',r.sec,'required'),ein('section',r.section,'required'),ein('s',r.s,'required pattern="[0-9]+" '+fixed),ein('title',r.title,'required '+fixed),ein('u',r.u,'pattern="[0-9]*"'),ein('name',r.name)]);
return '<div class="inline-editor" id="inline-edit"><h2>'+(e.old?'Editar registro':'Nuevo registro')+' · '+(kind==='trd'?esc(label(e.a)):'CCD')+'</h2><p class="muted">Edición tabular · en pantallas móviles se adapta a formulario.</p><form id="inline-form">'+main+ta('Justificación del cambio','why','',2,'required')+'<p id="inline-error" class="danger" role="alert"></p><div class="row end"><button type="button" id="cancel-inline">Cancelar</button><button class="primary" type="submit">Guardar '+(kind==='trd'?'borrador':'clasificación')+'</button></div></form></div>';}
function bindInline(){let form=$('#inline-form');if(!inlineEdit||!form||!form.querySelector)return;let e=inlineEdit;
 const cancel=form.querySelector('#cancel-inline');if(cancel)cancel.onclick=()=>{if(confirm('¿Descartar la edición?')){inlineEdit=null;render()}};
 const add=form.querySelector('#add-doc');if(e.kind==='trd'&&add)add.onclick=()=>form.querySelector('#inline-docs').insertAdjacentHTML('beforeend',docInputs());
 form.onclick=ev=>{if(ev.target.classList.contains('remove-doc'))ev.target.closest('tr').remove()};
 form.onsubmit=ev=>{ev.preventDefault();const f=new FormData(form),v=Object.fromEntries(f),error=t=>form.querySelector('#inline-error').textContent=t;let r=e.r,old=e.old;
 if(!v.why.trim()||!v.title.trim()||!!v.u!==!!v.name.trim()||e.parent&&!v.u)return error('Completa la serie, la pareja código/subserie y la justificación.');
 if(e.kind==='ccd'){let n={id:old?.id||uid(),area:v.Dependencia,sec:v.sec,section:v.section,s:v.s,title:v.title.trim(),u:v.u,name:v.name.trim()};if(db.ccd.some(t=>t.area===n.area&&t.id!==n.id&&keyOf(t)===keyOf(n)))return error('Código duplicado.');db.ccd=old?db.ccd.map(t=>t.id===n.id?n:t):[...db.ccd,n];inlineEdit=null;log(n.area,'Cambio CCD',v.why+' · '+JSON.stringify(n));render();return;}
 let lines=[...form.querySelectorAll('#inline-docs tr')].map(tr=>{let [n,p,el,d]=tr.querySelectorAll('input');return {name:n.value.trim(),p:p.checked,el:el.value.trim(),d:d.checked}}), sup=[...new Set([...f.getAll('sup'),...lines.flatMap(d=>[d.p?'P':'',d.el?'EL':'',d.d?'D':''].filter(Boolean))])],fin=f.getAll('f'),rs=work(e.a);
 if(rs.some(t=>t.id!==old?.id&&t.s===v.s&&(t.u===v.u||(!old&& !e.parent)||old&&t.s!==old.s)))return error('Código duplicado. Usa Agregar subserie para una serie existente.');
 if(!v.proc.trim()||!sup.length||!fin.length||![v.g,v.c].every(x=>/^\d+$/.test(x))||lines.some(d=>!d.name))return error('Completa plazos enteros, soporte, disposición, procedimiento y documentos.');
 let n={...r,id:old?.id||uid(),s:v.s,title:v.title.trim(),u:v.u,name:v.name.trim(),g:v.g,c:v.c,sup,f:fin,proc:v.proc,docs:lines,status:old?(old.status==='Anulada'?'Anulada':'Modificada'):'Nueva'};
 let next=old?rs.map(t=>t.id===old.id?n:t.s===old.s?{...t,s:n.s,title:n.title,status:t.s===n.s&&t.title===n.title?t.status:t.status==='Anulada'?'Anulada':'Modificada'}:t):[...rs,n];if(new Set(next.map(keyOf)).size!==next.length)return error('La edición generaría códigos duplicados.');inlineEdit=null;change(e.a,next,'Edición tabular · '+code(e.a,n),v.why);};}
function documentsView(a,rs,entries){const items=entries||rs.map(r=>({a,r}));const by=new Map();for(const t of items){if(!by.has(t.a))by.set(t.a,[]);by.get(t.a).push(t.r)}
 const body=[...by].map(([id,records])=>'<section class="docs-area"><h2>'+esc(label(id))+'</h2>'+[...groups(records)].map(([s,list])=>'<h3>'+esc(s+' · '+list[0].title)+'</h3>'+list.map(r=>'<div class="docs-block"><b>'+esc(code(id,r)+' · '+(r.name||r.title))+'</b><small>'+r.docs.length+' tipos documentales</small>'+ (r.docs.length?'<ol class="docs-list">'+r.docs.map(d=>'<li><b>'+esc(d.name)+'</b><small>'+esc([d.p?'Papel':'',d.el?'Electrónico · '+d.el:'',d.d?'Digitalizado':''].filter(Boolean).join(' / ')||'Soporte sin registrar')+'</small></li>').join('')+'</ol>':'<p>Sin tipos documentales registrados.</p>')+'</div>').join('')).join('')+'</section>').join('');modal('Ver documentos'+(a?' · '+label(a):''),info('Inventario de tipos documentales por dependencia, serie y subserie. No son archivos adjuntos.')+'<input type="search" id="doc-search" placeholder="Buscar documento o código" aria-label="Buscar documentos"><div id="doc-list">'+(body||'Sin registros')+'</div>');const search=$('#doc-search');if(search)search.oninput=()=>{document.querySelectorAll('.docs-block').forEach(el=>el.hidden=!has(el.textContent,search.value))};}
async function excelExport(list,a){try{let map=new Map();for(const {a,r} of list){if(!map.has(a))map.set(a,[]);map.get(a).push(r)}if(a&&!map.has(a))map.set(a,[]);if(!map.size)return notify('No hay registros para exportar.');let bytes=await excelXML.make([...map],Object.fromEntries([...map].map(([id,rs])=>[id,`${period||'TRD'} · ${locked()?'HISTÓRICO':db.drafts[id]&&(page!==0||viewDrafts)?'BORRADOR':'PUBLICADA'}`])));download((a?'TRD-'+node(a).code:'TRD-PROINSALUD')+(period?'-'+period+(!locked()&&(page===0?viewDrafts:!!(a&&db.drafts[a]))?' - BORRADOR':''):'')+'.xlsx',bytes,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');notify('Excel generado.');}catch(e){alert('No se pudo exportar: '+e.message)}}
function parseTRDSheet(a,sheet){const val=(r,c)=>sheet.grid.get(r+','+c)||'',bold=(r,c)=>sheet.bold.has(r+','+c), prefix=node(a).code+'.',old=work(a), rows=[], names=new Map(old.map(r=>[r.s,r.title]));let start=0;for(let r=1;r<=30;r++)if(has(val(r,10),'procedimiento')&&has(val(r,0),'codigo')){start=r+2;break}if(!start)throw Error('No se encontró el encabezado institucional (A–K).');const max=Math.max(start,...[...sheet.grid.keys()].map(k=>+k.split(',')[0]));let boundaries=[];for(let i=start;i<=max;i++){let c=val(i,0);if(c){if(!c.startsWith(prefix)||!/^\d+(\.\d+)?$/.test(c.slice(prefix.length)))throw Error('Código de otra dependencia o inválido: '+c+' (fila '+i+')');boundaries.push(i)}}if(!boundaries.length)throw Error('La hoja no contiene registros para '+node(a).code);const marker=v=>/^(x|1|si|sí|true|c|s|e|d|ct|m\/d)$/i.test(v);for(let [j,r] of boundaries.entries()){let [s,u='']=val(r,0).slice(prefix.length).split('.'), end=(boundaries[j+1]||max+1)-1, merge=sheet.merges.find(m=>m.length===2&&m[0][0]===r&&m[0][1]===0&&m[1][1]===0);if(merge)end=Math.min(end,merge[1][0]);let lines=[];for(let k=r;k<=end;k++)if(val(k,1))lines.push({i:k,name:val(k,1),p:marker(val(k,2)),el:val(k,3),head:bold(k,1)});if(!lines.length)throw Error('Falta serie/subserie en fila '+r);let title=names.get(s),name='',first=lines[0],next=lines[1];if(!u){title=lines.shift().name}else if(next&&(first.name===title||(first.head&&next.head)||(!title&&first.name===first.name.toUpperCase()))){title=lines.shift().name;name=lines.shift().name}else{name=lines.shift().name;if(!title)throw Error('No se pudo identificar la serie '+s+'; incluye el nombre de serie antes de la subserie (fila '+r+').')}names.set(s,title);const headRows=[];for(let k=r;k<(lines[0]?.i||end+1);k++)headRows.push(k);let docs=lines.map(d=>{let digital=/(^|\s\/\s)D$/i.test(d.el);return {name:d.name,p:d.p,el:digital?d.el.replace(/(?:\s\/\s)?D$/i,'').trim():d.el,d:digital}}),sup=[...new Set([...docs.flatMap(d=>[d.p?'P':'',d.el?'EL':'',d.d?'D':''].filter(Boolean)),...headRows.flatMap(k=>[marker(val(k,2))?'P':'',val(k,3)&&val(k,3)!=='D'?'EL':'',/(^|\s\/\s)D$/i.test(val(k,3))?'D':''].filter(Boolean))])],g=val(r,4),c=val(r,5),f=['CT','S','E','M/D'].filter((_,i)=>marker(val(r,i+6))),proc=val(r,10),prior=old.find(t=>t.s===s&&t.u===u);if(![g,c].every(v=>!v||/^\d+$/.test(v)))throw Error('Plazo inválido en fila '+r);let n={...(prior||{}),id:prior?.id||uid(),s,title,u,name,g,c,f,proc,docs,sup:supports.filter(v=>sup.includes(v)),status:prior?.status||'Nueva'};if(prior&&['title','name','g','c','f','proc','docs','sup'].some(k=>JSON.stringify(prior[k])!==JSON.stringify(n[k])))n.status=prior.status==='Anulada'?'Anulada':'Modificada';rows.push(n)}if(new Set(rows.map(keyOf)).size!==rows.length)throw Error('Hay códigos duplicados en el Excel.');return rows;}
function importExcel(a){const input=document.createElement('input');input.type='file';input.accept='.xlsx';input.onchange=async()=>{try{let file=input.files[0];if(!file)return;let sheets=await excelXML.read(file),selected=sheets.find(s=>s.name===node(a).code);if(!selected){const matches=sheets.filter(s=>[...s.grid].some(([k,v])=>k.endsWith(',0')&&v.startsWith(node(a).code+'.')&&/^\d+(\.\d+)?$/.test(v.slice(node(a).code.length+1))));if(matches.length!==1)throw Error('Selecciona un Excel con una única hoja de esta dependencia o con la pestaña '+node(a).code+'.');selected=matches[0]}let rs=parseTRDSheet(a,selected), current=work(a),removed=current.filter(r=>!rs.some(n=>keyOf(n)===keyOf(r)));modal('Revisar importación Excel',info('Dependencia: '+esc(label(a))+' · '+rs.length+' registros · '+rs.reduce((n,r)=>n+r.docs.length,0)+' documentos. '+removed.length+' registros actuales no están en el archivo. Solo se reemplazará el borrador; la publicación no cambia.')+scrollBox(table(['Código','Serie / subserie','Documentos'],rs.map(r=>[esc(code(a,r)),esc(r.title+' / '+r.name),r.docs.length])))+ta('Justificación de importación','why','',2,'required')+(removed.length?check('Confirmo retirar del borrador los registros ausentes','remove','yes',false):''),v=>{if(!v.why.trim()||removed.length&&!v.remove)return false;change(a,rs,'Importación Excel',v.why+' · '+file.name)},'Importar al borrador')}catch(e){alert('No se importó: '+e.message)}};input.click()}

// Periodos: el contenedor se guarda como una sola revisión, las bases no se comparten.
function newWorkspace(source){
 const d=clone(source);d.drafts=clone({...source.trd_data,...source.drafts});d.trd_data={};d.entrevistas=[];d.trd_changelog=[];d.approvals={};d.organigramApproval=null;return d;
}
function validatePortfolio(x){
 if(x?.format!=='proinsalud-periodos-v1')return validateDb(x);
 if(!x.periods?.['2024-2025']?.closed||!x.periods?.['2026'])throw Error('Faltan periodos obligatorios');
 for(const [k,p] of Object.entries(x.periods)){if(!/^(2024-2025|20\d\d)$/.test(k)||typeof p.closed!=='boolean')throw Error('Periodo inválido');validateDb(p.data);if(p.source&&!Object.hasOwn(x.periods,p.source))throw Error('Referencia de periodo inválida');}
 return x;
}
function buildOrganigram2026(previous){
 const old=new Map(previous.map(n=>[n.id,clone(n)])), used=new Set(), out=[];
 const put=(id,name,parent,role,position='')=>{
   let n=old.get(id);
   if(!n)n={id,code:'',owner:'',role};
   used.add(id); n.name=name; n.parent=parent; n.role=role||n.role||'LIDER_ADMON'; n.position=position||''; delete n.legacy; out.push(n); return n;
 };
 // Los IDs de nodos que ya tenían TRD se conservan. Sus códigos no se inventan ni se
 // reasignan: quedan como códigos de referencia hasta la homologación del periodo 2026.
 // Gobierno y dependencias asesoras (láminas 1 y 2 del PPTX del 11/03/2026).
 put('ASAMBLEA','Asamblea General de Accionistas','', 'DIRECTIVO');
 put('JUNTA','Junta Directiva','ASAMBLEA','DIRECTIVO');
 put('REV_FISCAL','Revisor Fiscal','ASAMBLEA','DIRECTIVO');
 put('1000','Gerencia','JUNTA','GERENTE','Gerencia');
 put('COM_DIRECTIVO','Comités','1000','DIRECTIVO');
 put('1003','Oficina Asesora de Planeación y Calidad','1000','DIRECTIVO','Asesor de Planeación y Calidad');
 put('1002','Control Interno','1000','DIRECTIVO','Profesional Control Interno');
 put('1004','Oficina Asesora Jurídica','1000','DIRECTIVO','Asesor Jurídico');
 put('2003','Oficina Asesora en Auditoría Médica','2000','DIRECTIVO','Asesor Auditoría Médica');
 put('1001','Oficial de Cumplimiento','1000','DIRECTIVO','Oficial de Cumplimiento');

 // Subgerencia de Salud.
 put('2000','Subgerencia de Salud','1000','SUBGERENTE','Subgerencia de Salud');
 put('ORG26_EPIDEMIOLOGIA','Epidemiología','2000','LIDER_ASIST','Prof. Epidemiología');
 put('2000.1','Seguridad del Paciente','2000','LIDER_ASIST','Prof. Seguridad del Paciente');
 put('2000.2','SIAU','2000','LIDER_ASIST','Prof. SIAU');
 put('2006','Referencia y Contrarreferencia','2000','COORD_ASIST','Prof. Referencia y Contrarreferencia');
 put('2001.5','Quimioterapia','2000','COORD_ASIST','Coord. Quimioterapia');
 put('2001.9','Urgencias','2000','COORD_ASIST','Coord. Urgencias');
 put('2001.6','Quirófano','2000','COORD_ASIST','Coord. Quirófano');
 put('ORG26_HOSPITALIZACION','Internación','2000','COORD_ASIST','Coord. Internación');
 put('2001.4','Hospitalización','ORG26_HOSPITALIZACION','LIDER_ASIST');
 put('2001.7','Unidad de Cuidado Intensivo Adulto','ORG26_HOSPITALIZACION','LIDER_ASIST');
 put('ORG26_GINECOLOGIA','Ginecología y Obstetricia','ORG26_HOSPITALIZACION','LIDER_ASIST');
 put('2001.8','Unidad de Cuidado Intensivo Neonatal','ORG26_HOSPITALIZACION','LIDER_ASIST');
 put('2001.2','Imagenología','2000','COORD_ASIST','Coord. Imagenología');
 put('2001.1','Laboratorio Clínico','2000','COORD_ASIST','Coord. Laboratorio Clínico');
 put('2002','Servicios Ambulatorios','2000','COORD_ASIST','Coord. Servicios Ambulatorios');
 put('ORG26_MED_GENERAL','Medicina General y Especializada','2002','LIDER_ASIST');
 put('ORG26_ODONTOLOGIA','Odontología','2002','LIDER_ASIST');
 put('2005','Sedes','2002','COORD_ASIST','Coord. Sedes');
 put('2004','P y M','2002','COORD_ASIST','Coord. P y M');
 put('ORG26_MEDICINA_LABORAL','Medicina Laboral','2002','LIDER_ASIST','Prof. Medicina Laboral');
 put('ORG26_APOYO_TERAPEUTICO','Apoyo Terapéutico','2002','LIDER_ASIST');
 put('2007','Servicio Farmacéutico','2000','DIRECTIVO','Administrador · Dirección Técnica de Servicio Farmacéutico');
 put('2007.1','Central de Mezclas','2007','LIDER_ASIST');
 put('ORG26_FARMACIAS_SEDES','Farmacias Sedes','2007','LIDER_ASIST');
 put('ORG26_GASES_MEDICINALES','Gases Medicinales','2007','LIDER_ASIST');

 // Subgerencia Administrativa y Financiera.
 put('3000','Subgerencia Administrativa y Financiera','1000','SUBGERENTE','Subgerencia Administrativa y Financiera');
 put('3002','Sistemas de Información','3000','COORD_ADMON','Coord. Sistemas de Información y Comunicaciones');
 put('3002.1','Estadística','3002','LIDER_ADMON');
 put('3002.2','Gestión Documental','3002','ASISTENTE_ADMON');
 put('ORG26_COMUNICACIONES','Comunicaciones','3002','ASISTENTE_ADMON');
 put('3005','Mantenimiento e Infraestructura','3000','COORD_ADMON','Coord. Mantenimiento e Infraestructura');
 put('3003','Apoyo Logístico y Gestión Ambiental','3000','COORD_ADMON','Coord. Apoyo Logístico y Gestión Ambiental');
 put('1006','Talento Humano','3000','COORD_ADMON','Coord. Talento Humano');
 put('1006.1','Seguridad y Salud en el Trabajo','1006','LIDER_ADMON','Prof. Seguridad y Salud en el Trabajo');
 put('3011','Contratación','3000','COORD_ADMON','Coord. Contratación, Facturación y Cuentas Médicas');
 put('3007','Facturación','3000','LIDER_ADMON');
 put('3008','Cartera','3000','LIDER_ADMON','Prof. Cartera');
 put('ORG26_CUENTAS_MEDICAS','Cuentas Médicas','3000','LIDER_ADMON');
 put('3009','Pagaduría','3000','LIDER_ADMON','Prof. Pagaduría');
 put('3006','Contabilidad','3000','LIDER_ADMON','Contador');
 put('3010','Costos y Presupuesto','3000','LIDER_ADMON','Prof. Costos y Presupuesto');
 put('3001','Adquisiciones de Bienes y Servicios','3000','LIDER_ADMON','Prof. Adquisiciones de Bienes y Servicios');
 put('3001.1','Almacén y Activos Fijos','3001','LIDER_ADMON','Prof. Suministros y Activos Fijos');

 // Se mantienen aparte las áreas antiguas sin equivalencia expresa en el PPTX.
 // Así no se pierden TRD/CCD previos ni se presentan como dependencias oficiales 2026.
 const pendingRoot={id:'ORG26_PENDIENTES',code:'',name:'TRD anteriores pendientes de homologación',parent:'',role:'DIRECTIVO',owner:'',position:'Área auxiliar · no pertenece al organigrama 2026',legacy:true};
 const pending=[];
 for(const n0 of previous){
   if(n0.id==='ORG26_PENDIENTES'||used.has(n0.id))continue;
   const n=clone(n0);n.parent='ORG26_PENDIENTES';n.legacy=true;pending.push(n);used.add(n.id);
 }
 if(pending.length){out.push(pendingRoot,...pending);}
 return out;
}
function installPortfolio(x,preferred){
 x=validatePortfolio(x);
 if(x.format==='proinsalud-periodos-v1')portfolio=x;
 else{
   dirty=true;
   const hist=clone(base||x), d=newWorkspace(x);hist.drafts={};hist.entrevistas=[];
   // No perder trabajo anterior guardado en V3, aunque no esté aprobado en 2026.
   d.entrevistas=clone(x.entrevistas);d.trd_changelog=clone(x.trd_changelog);
   portfolio={format:'proinsalud-periodos-v1',periods:{'2024-2025':{closed:true,source:null,organigramDate:'2024-01-15',data:hist},'2026':{closed:false,source:'2024-2025',data:d}}};
 }
 const p2026=portfolio.periods['2026'];
 if(p2026.organigramVersion!=='pptx-2026-03-11-structured-v2'){
   p2026.data.organigrama=buildOrganigram2026(p2026.data.organigrama);
   p2026.data.organigramApproval=null;
   p2026.organigramVersion='pptx-2026-03-11-structured-v2';
   p2026.organigramDate='2026-03-11';
   p2026.organigramSource='ORGANIGRAMA PROINSALUD DEFINITIVO 11 03 2026.pptx';
   dirty=true;
 }
 // Correcciones verificadas en las conexiones del PPTX, sin sobrescribir decisiones institucionales.
 if(!p2026.data.sourceRelationsReviewed&&!p2026.closed&&!p2026.data.organigramApproval){
   const fixes=[['2003','1000','2000'],['3007','3011','3000'],['3008','3011','3000'],['ORG26_CUENTAS_MEDICAS','3011','3000']];
   for(const [id,old,parent] of fixes){const n=p2026.data.organigrama.find(t=>t.id===id);const changed=p2026.data.trd_changelog.some(l=>l.a===id&&/traslado|edición de dependencia|conexión|recodificación/i.test(l.what)||l.mapping?.some(m=>m.id===id));if(n?.parent===old&&!changed&&p2026.data.organigrama.some(t=>t.id===parent)){n.parent=parent;if(p2026.data.meta[id])delete p2026.data.meta[id].unit; p2026.data.trd_changelog.unshift({a:id,what:'Ajuste de relación según PPTX 2026',why:old+' → '+parent,time:now()});}}
   p2026.data.sourceRelationsReviewed=true;dirty=true;
 }
 period=preferred&&portfolio.periods[preferred]?preferred:latestPeriod();db=portfolio.periods[period].data;viewDrafts=!locked();
 if(!node(area))area=areas()[0]?.[0]||'';
}
function referenceData(a){if(!portfolio)return base?.trd_data[a]||db.trd_data[a]||[];const ref=portfolio.periods[portfolio.periods[period].source];return ref?.data.trd_data[a]||db.trd_data[a]||[];}
function switchPeriod(k){if(!portfolio||!portfolio.periods[k])return;openPeriod(k,0);}
function openPeriod(k,i=0,a=''){
 if(audioDeleting)return notify('Espera a que termine la eliminación de audio.');
 if(!portfolio||!portfolio.periods[k])return;
 if(capture||openingMic||closingMic)return notify('Pausa o finaliza la grabación primero.');speechStop();if(dialog.open)dialog.close();period=k;db=portfolio.periods[k].data;viewDrafts=!locked();dashboardMode=false;page=locked()&&[1,2,3,9].includes(i)?0:i;
 area=a||areas()[0]?.[0]||'';interview=null;voiceStatus='';speechStatus='';orgSelected=orgConnect='';orgMode='move';creation=ia=ccdArea=ccdSection=historyArea=cq=oq=role=level='';resetCCDColumns();collapsed.clear();closed.clear();inlineEdit=null;editingTime=null;
 if(page===0){clearFilters();filterArea=a||'';}if(page===2)creation=a||'';if(page===5)ccdArea=a||'';
 history.replaceState(null,'','./'+routes[page]+'.html');render();scrollTo(0,0);
}
function showDashboard(){if(audioDeleting)return notify('Espera a que termine la eliminación de audio.');if(capture||openingMic||closingMic)return notify('Pausa o finaliza la grabación primero.');speechStop();if(dialog.open)dialog.close();dashboardMode=true;history.replaceState(null,'','./');render();scrollTo(0,0);}
function periodStats(p,preferDrafts=false){const data=preferDrafts?{...p.data.trd_data,...p.data.drafts}:p.data.trd_data;const rows=Object.values(data||{}).flat();return {trds:Object.keys(data||{}).length,records:rows.length,types:rows.reduce((n,r)=>n+(r.docs||[]).length,0)};}
function dashboardView(){
 const hist=portfolio?.periods?.['2024-2025'],active=portfolio?.periods?.['2026'];
 if(!hist||!active)return '<div class="dashboard-screen"><h1>Gestión documental</h1><p>No se encontraron los periodos configurados. Importa un respaldo válido.</p></div>';
 const hs=periodStats(hist),ws=periodStats(active,true),mods=[['Gestión de TRD',[0,1,2]],['Instrumentos archivísticos',[4,5,3]],['Administración y trazabilidad',[6,7]]];
 const moduleTiles=mods.map(([heading,ids])=>'<div class="module-group"><h3>'+heading+'</h3><div class="module-grid">'+ids.map(i=>btn(pages[i],()=>openPeriod('2026',i),'module-tile',i)).join('')+'</div></div>').join('');
 return '<div class="dashboard-screen"><header class="dashboard-top"><div class="brand"><div class="icon">'+ico(5)+'</div><div>PROINSALUD<span>Gestión documental institucional</span></div></div><div class="dashboard-top-meta">'+tag('Versión 5.9.6','good')+'<span id="cloud-revision">'+tag(token?'Supabase · v'+rev:authExpired?'Sesión vencida':'Modo local',token?'good':'warn')+'</span>'+(token?btn('<span id="cloud">'+esc(cloudStatus||(dirty?'Cambios pendientes':'Sincronizado ✓'))+'</span>',sync,'plain')+btn('Salir',logout,'plain'):authExpired?btn('Volver a ingresar',reconnect,'plain'):'')+'</div></header><div class="dashboard-content"><div class="dashboard-intro"><div><small>PLATAFORMA DE GESTIÓN DOCUMENTAL</small><h1>Selecciona un periodo</h1><p>Consulta el archivo histórico o ingresa al espacio de actualización de instrumentos archivísticos.</p></div><div class="dashboard-seal">'+ico(8)+'<span>TRD · CCD · ORGANIGRAMA</span></div></div><div class="period-grid"><article class="period-card period-history"><div class="period-card-head"><div><small>ARCHIVO HISTÓRICO</small><h2>2024–2025</h2></div>'+tag('Fijo · solo consulta','good')+'</div><p>Conserva las tablas actuales y el organigrama con fecha 15/01/2024. Este periodo no se modifica durante la actualización 2026.</p><div class="period-metrics"><div><b>'+hs.trds+'</b><small>TRD publicadas</small></div><div><b>'+hs.records+'</b><small>Registros</small></div><div><b>'+hs.types.toLocaleString('es-CO')+'</b><small>Tipos documentales</small></div></div><div class="period-card-foot"><span>Organigrama · 15/01/2024</span>'+btn('Consultar histórico',()=>openPeriod('2024-2025',0),'plain')+'</div></article><article class="period-card period-current"><div class="period-card-head"><div><small>ESPACIO DE ACTUALIZACIÓN</small><h2>2026</h2></div>'+tag(active.closed?'Cerrado':'En construcción',active.closed?'good':'warn')+'</div><p>Nuevo periodo de trabajo. Parte de las TRD anteriores como borradores independientes para modificar, agregar, anular y aprobar.</p><div class="period-metrics"><div><b>'+ws.trds+'</b><small>TRD base</small></div><div><b>'+ws.records+'</b><small>Registros de referencia</small></div><div><b>'+ws.types.toLocaleString('es-CO')+'</b><small>Tipos documentales</small></div></div><div class="period-card-foot"><span>Organigrama de trabajo · '+active.data.organigrama.filter(n=>!n.legacy).length+' dependencias formales · '+active.data.organigrama.filter(n=>n.legacy).length+' registros de homologación</span>'+btn('Ingresar a 2026',()=>openPeriod('2026',0),'primary',2)+'</div></article></div><section class="settings-shortcut"><div class="settings-shortcut-main"><div class="settings-shortcut-icon">'+ico(8)+'</div><div><small>CONFIGURACIÓN DEL APLICATIVO</small><h2>Ajustes del sistema</h2><p>Consulta el almacenamiento, el estado del periodo, las dependencias y las herramientas administrativas.</p></div></div>'+btn('Abrir Ajustes',()=>openPeriod('2026',8),'primary',8)+'</section><section class="dashboard-modules"><div class="module-heading"><div><small>ACCESO DIRECTO</small><h2>Módulos de trabajo 2026</h2><p>También puedes entrar primero al periodo y navegar desde el menú lateral.</p></div>'+btn('Abrir organigrama 2026',()=>openPeriod('2026',4),'plain',4)+'</div>'+moduleTiles+'</section><div class="dashboard-footnote"><b>Separación de periodos:</b> los cambios realizados en 2026 se guardan únicamente en ese espacio. Las 40 TRD históricas, sus 555 registros y sus 2.367 tipos documentales permanecen intactos en 2024–2025.</div></div></div>';
}
function ajustesView(){
 const p=portfolio?.periods?.[period], stats={period:period||'Sin seleccionar',mode:token?'Conexión Supabase':'Almacenamiento local',status:dirty?'Cambios pendientes de sincronizar':'Sin cambios pendientes',trds:Object.keys(db.trd_data||{}).length,drafts:Object.keys(db.drafts||{}).length,areas:(db.organigrama||[]).length};
 return '<div class="page-intro"><div><small>ADMINISTRACIÓN DEL SISTEMA</small><h1>Ajustes</h1><p>Consulta la configuración general, el estado del almacenamiento y las herramientas administrativas del periodo activo.</p></div>'+tag('Configuración','good')+'</div>'+
 '<div class="settings-grid">'+card('<div class="settings-icon">'+ico(5)+'</div><small>ENTIDAD</small><h2>PROINSALUD</h2><p>Plataforma institucional de gestión documental para administrar TRD, CCD, organigrama y trazabilidad.</p><div class="settings-meta"><span>Periodo activo</span><b>'+esc(stats.period)+'</b></div><div class="settings-meta"><span>Estado del periodo</span><b>'+(p?.closed?'Cerrado · consulta': 'En actualización')+'</b></div><div class="settings-meta"><span>Versión del aplicativo</span><b>5.9.6</b></div>')+
 card('<div class="settings-icon">'+ico(7)+'</div><small>ALMACENAMIENTO</small><h2>'+esc(stats.mode)+'</h2><p>'+esc(stats.status)+'</p><div class="settings-meta"><span>TRD publicadas</span><b>'+stats.trds+'</b></div><div class="settings-meta"><span>TRD en borrador</span><b>'+stats.drafts+'</b></div><div class="settings-meta"><span>Dependencias</span><b>'+stats.areas+'</b></div>'+row(btn('Ir a datos y respaldo',()=>go(7),'primary',7)+btn('Monitor Supabase',verifyCloud,'plain')))+
 card('<div class="settings-icon">'+ico(6)+'</div><small>CONTROL Y TRAZABILIDAD</small><h2>Historial de cambios</h2><p>Consulta las operaciones registradas, modificaciones y movimientos documentales del periodo.</p>'+btn('Abrir historial',()=>go(6),'plain',6))+
 card('<div class="settings-icon">'+ico(8)+'</div><small>PERIODOS</small><h2>Administración de periodos</h2><p>Los periodos históricos permanecen protegidos. Los ajustes de trabajo se aplican únicamente al periodo seleccionado.</p>'+btn('Volver al dashboard',showDashboard,'plain',5))+'</div>'+
 '<div class="settings-note"><b>Protección de información.</b> Los Ajustes no modifican las TRD ni el organigrama por sí solos. Para editar instrumentos archivísticos utiliza los módulos correspondientes. Antes de cambios importantes, genera un respaldo desde Datos y respaldo.</div>';
}
function periodNav(){if(!portfolio)return '';return '<small>Periodos documentales</small><div class="period-nav">'+periodKeys().map(k=>[k,portfolio.periods[k]]).map(([k,p])=>btn('<span><b>'+esc(k)+'</b><small>'+(p.closed?'Archivo histórico':'En actualización')+'</small></span>',()=>switchPeriod(k),k===period?'period-selected':'')).join('')+'</div>';}
function periodBanner(){if(!portfolio)return '';let p=portfolio.periods[period],pending=Object.keys(db.drafts).length,approved=Object.keys(db.trd_data).length;return '<div class="period-banner"><div><b>Periodo '+esc(period)+'</b> '+tag(locked()?'Cerrado · solo lectura':'En actualización',locked()?'good':'warn')+'<small>'+(locked()?(p.organigramDate?'Organigrama de referencia: 15/01/2024 · ':'')+'Consulta histórica.':pending+' TRD en borrador · '+approved+' publicadas · '+(db.organigramApproval?'Organigrama aprobado · '+esc(db.organigramApproval.date):'Organigrama de trabajo pendiente de aprobación'))+'</small></div>'+row(btn('Volver a periodos',showDashboard,'plain',5)+(!locked()?btn('Cerrar periodo',closePeriod,'plain'):latestPeriod()===period?btn('Abrir nuevo periodo',nextPeriod,'primary'):''))+'</div>';}
function closePeriod(){if(capture||openingMic||closingMic||audioBusy)return notify('Finaliza las grabaciones antes del cierre.');if(db.entrevistas.some(t=>t.audio?.some(a=>a.state!=='uploaded'))&&token)return alert('Sincroniza todos los audios antes de cerrar el periodo.');if(!writable())return;if(!db.organigramApproval||Object.keys(db.drafts).length||!Object.keys(db.trd_data).length)return alert('Antes de cerrar: aprueba el organigrama y resuelve todos los borradores TRD.');modal('Cerrar periodo '+period,info('Se congelarán el organigrama, el CCD, las TRD y las entrevistas de este periodo. Un periodo nuevo usará esta versión como referencia.')+ta('Acta o referencia del cierre','ref','',2,'required'),v=>{if(!v.ref.trim())return false;const p=portfolio.periods[period];p.closed=true;p.closure={ref:v.ref,date:new Date().toISOString()};viewDrafts=false;log(area,'Cierre del periodo',v.ref);go(0);},'Cerrar periodo');}
function nextPeriod(){let last=latestPeriod();if(!portfolio.periods[last].closed)return;modal('Abrir nuevo periodo',field('Año','year',String(Number(last.slice(-4))+1),'required pattern="20[0-9]{2}"')+info('Se copiarán las TRD publicadas y el CCD como base de trabajo. Las entrevistas nuevas quedan independientes.'),v=>{if(!/^20\d\d$/.test(v.year)||Number(v.year)<=Number(last.slice(-4))||portfolio.periods[v.year])return alert('Selecciona un año posterior no existente.'),false;portfolio.periods[v.year]={closed:false,source:last,data:newWorkspace(portfolio.periods[last].data)};switchPeriod(v.year);save();},'Crear periodo');}
function orgActions(n){let hasPub=Object.hasOwn(db.trd_data,n.id),hasDraft=Object.hasOwn(db.drafts,n.id);return (hasPub||(!locked()&&hasDraft)?(hasPub?btn('Ver TRD publicada',()=>{viewDrafts=false;go(0,n.id)},'primary'):'')+(!locked()&&hasDraft?btn('Ver borrador TRD',()=>{viewDrafts=true;go(0,n.id)},'primary'):''):'<span class="tag warn">No se realizó</span>')+(!locked()&&n.code?(hasPub||hasDraft?btn('Actualizar TRD',()=>go(1,n.id)):btn('Crear TRD',()=>go(2,n.id)))+btn('Ver CCD',()=>go(5,n.id)):'');}
function organigramControls(){if(!portfolio||locked())return '';return (!orgLocked()?btn('Códigos masivos',bulkCodes,'primary')+btn('Registrar aprobación',approveOrganigram):btn('Reabrir organigrama',reopenOrganigram,'plain'))+btn('Referencia 2024',()=>modal('Organigrama · 15/01/2024',historicalImage(true)),'plain');}
function approveOrganigram(){if(!orgWritable())return;modal('Registrar aprobación del organigrama',info('Registra el documento oficial de 2026 después de verificar la estructura, las secciones, las subsecciones y los códigos. No se presume que el borrador inicial sea el organigrama aprobado.')+field('Fecha de aprobación','date','','type="date" required')+ta('Acta, resolución o referencia de aprobación','ref','',3,'required')+check('He contrastado la estructura y los códigos con el organigrama oficial','verified','yes',false),v=>{if(!v.date||!v.ref.trim()||!v.verified)return alert('Confirma la revisión y completa la referencia.'),false;db.organigramApproval={date:v.date,ref:v.ref};log(area,'Organigrama aprobado',v.date+' · '+v.ref);render();},'Registrar aprobación');}
function reopenOrganigram(){if(!writable()||!db.organigramApproval)return;modal('Reabrir organigrama',info('Para no cambiar códigos de tablas ya publicadas, las TRD publicadas de este periodo regresarán a revisión. Se conservarán sus versiones previas en la bitácora.')+ta('Justificación','why','',3,'required'),v=>{if(!v.why.trim())return false;let prior=clone(db.trd_data);db.drafts={...prior,...db.drafts};db.trd_data={};db.approvals={};let previous=db.organigramApproval;db.organigramApproval=null;viewDrafts=true;log(area,'Reapertura del organigrama',v.why,{previous,previousPublished:prior});render();},'Reabrir y revisar TRD');}
function applyBulkCodes(changes,why,sectionChoices=null){if(!orgWritable())return false;if(!why.trim())throw Error('Justificación obligatoria.');const next=clone(org());const by=new Map(changes.map(c=>[c.id,c]));if(by.size!==changes.length||changes.some(c=>!node(c.id)))throw Error('Dependencia inválida.');let diff=[];for(const n of next){const c=by.get(n.id);if(!c)continue;const code=c.code.trim(),name=c.name.trim(),parent=c.parent,position=(c.position||'').trim();if(!name||code&&!/^\d+(\.\d+)*$/.test(code)||!code&&(db.trd_data[n.id]||db.drafts[n.id]||db.ccd.some(r=>r.area===n.id)))throw Error('Nombre o código inválido: '+n.name);if(n.code!==code||n.name!==name||n.parent!==parent||(n.position||'')!==position)diff.push({id:n.id,oldCode:n.code,newCode:code,oldName:n.name,newName:name,oldParent:n.parent,newParent:parent,oldPosition:n.position||'',newPosition:position});Object.assign(n,{code,name,parent,position});}
 if(!diff.length&&!sectionChoices)throw Error('No hay cambios.');const newCodes=next.map(n=>n.code).filter(Boolean);if(new Set(newCodes).size!==newCodes.length)throw Error('Hay códigos duplicados; no se aplicó ningún cambio.');validateDb({...db,organigrama:next});
 const sectionMap=new Map(diff.filter(c=>c.oldCode&&c.newCode).map(c=>[c.oldCode,c]));const newCCD=db.ccd.map(r=>{const target=sectionChoices?.[r.sec+'|'+r.section];if(target){const n=next.find(n=>n.id===target);if(!n?.code)throw Error('La sección CCD requiere código: '+r.section);return r.sec===n.code&&r.section===n.name?r:{...r,sec:n.code,section:n.name};}let c=sectionChoices?null:sectionMap.get(r.sec);return c&&norm(r.section)===norm(c.oldName)?{...r,sec:c.newCode,section:c.newName}:r;});
 if(!diff.length&&newCCD.every((r,i)=>r===db.ccd[i]))throw Error('No hay cambios.');
 let count=diff.reduce((n,c)=>n+work(c.id).length,0);if(!confirm('Aplicar '+diff.length+' cambios de estructura/código, con '+count+' registros TRD vinculados y '+newCCD.filter((r,i)=>r!==db.ccd[i]).length+' filas de sección CCD afectadas?'))return false;
 db.organigrama=next;db.ccd=newCCD;log(area,'Recodificación masiva',why,{mapping:diff,sectionChoices});render();return true;
}
function bulkCodes(){if(!orgWritable())return;const nodes=org().filter(n=>n.id!=='ORG26_PENDIENTES').slice().sort((a,b)=>cmp(a.code,b.code));const secs=[...new Map(db.ccd.map(r=>[r.sec+'|'+r.section,r])).values()];modal('Edición masiva del organigrama y códigos',info('Los identificadores internos no cambian. Los nuevos códigos se reflejan en las TRD y el CCD; asigna cada sección CCD a la dependencia correspondiente en la segunda matriz. Las secciones sin asignación se conservan. Puedes intercambiar códigos sin duplicarlos. Selecciona superior para trasladar una dependencia.')+scrollBox(table(['Actual','Código nuevo','Nombre','Cargo / denominación','Superior','TRD / CCD'],nodes.map((n,i)=>[esc(label(n.id)),ein('code'+i,n.code),ein('name'+i,n.name,'required'),ein('position'+i,n.position||''),select('parent'+i,[['','Sin superior'],...nodes.filter(x=>x.id!==n.id).map(x=>[x.id,label(x.id)])],n.parent),work(n.id).length+' / '+db.ccd.filter(r=>r.area===n.id).length])))+'<h3>Correspondencia de secciones CCD</h3>'+info('Comprueba cada sección antes de aplicar; no se presume equivalencia por códigos ambiguos (por ejemplo 1001).')+scrollBox(table(['Código actual','Sección actual','Vincular al nuevo código de'],secs.map((r,i)=>[esc(r.sec),esc(r.section),select('sec'+i,[['','Conservar sección original'],...nodes.filter(n=>n.code).map(n=>[n.id,label(n.id)])],r.sec==='1001'?'':nodes.find(n=>n.code===r.sec)?.id||'')])))+ta('Justificación de los cambios','why','',3,'required'),v=>{try{return applyBulkCodes(nodes.map((n,i)=>({id:n.id,code:v['code'+i],name:v['name'+i],position:v['position'+i],parent:v['parent'+i]})),v.why,Object.fromEntries(secs.map((r,i)=>[r.sec+'|'+r.section,v['sec'+i]])))}catch(e){alert(e.message);return false;}},'Validar y aplicar');}
function orgAsset591(name){return {svg:'./'+name+'.svg',png:'./'+name+'.png',pdf:'./'+name+'.pdf'};}
function historicalImage(force=false){if(!portfolio||(!force&&period!=='2024-2025'))return '';return card('<h2>Organigrama institucional · 15/01/2024</h2><p>Referencia histórica 2024–2025 · reconstrucción vectorial de la disposición vertical suministrada.</p>'+orgExportButtons59(orgAsset591('organigrama-2024'),'Organigrama-2024',true)+row(btn('Ver ampliado',()=>modal('Organigrama 2024 · alta resolución',orgExportButtons59(orgAsset591('organigrama-2024'),'Organigrama-2024',true)+'<div class="scroll"><img class="reference-org org-full591" src="./organigrama-2024.svg" alt="Organigrama de referencia 2024"></div>'))+btn('PDF fuente PowerPoint original',()=>exportOrg59({pdf:'./organigrama-2024-fuente.pdf'},'Organigrama-2024-fuente','pdf'),'plain'))+'<div class="scroll"><img class="reference-org org-vector591" src="./organigrama-2024.svg" alt="Organigrama PROINSALUD de 15 de enero de 2024"></div>');}
function currentOrganigramImage(){return card('<div class="org-reference-head"><div><small>DOCUMENTO FUENTE</small><h2>Organigrama institucional · 11/03/2026</h2><p>La lámina 1 se convirtió en el árbol jerárquico editable de dependencias. La lámina 2 se incorporó como denominación de cargos y coordinaciones que puedes mostrar u ocultar.</p><p class="muted">Los códigos anteriores se conservan como referencia; no se inventan códigos nuevos. Las áreas sin equivalencia explícita permanecen en la lista separada de homologación.</p></div>'+tag(db.organigramApproval?'Aprobado':'Estructura importada · pendiente de aprobación','warn')+'</div>'+row([1,2].map(i=>btn('Ver lámina '+i+' · '+(i===1?'estructura':'cargos'),()=>{const asset=orgAsset591('organigrama-2026-lamina-'+i);modal('Documento fuente · Lámina '+i,orgExportButtons59(asset,'Organigrama-2026-lamina-'+i,true)+'<img class="org-source-slide org-source-vector591" src="'+asset.svg+'" alt="Organigrama PROINSALUD 11 de marzo de 2026, lámina '+i+'">')})).join('')));}

// V5.9: exportaciones y análisis archivístico asistido.
function orgExportButtons59(source,name,svg=false,prefix=''){return row(btn(prefix+'Descargar PNG',()=>exportOrg59(source,name,'png'))+btn(prefix+'Descargar PDF',()=>exportOrg59(source,name,'pdf'))+(svg?btn(prefix+'Descargar SVG',()=>exportOrg59(source,name,'svg')):''));}
async function exportOrg59(source,name,format){try{await exports59.exportFile(typeof source==='function'?source():source,name,format);notify('Organigrama descargado.');}catch(e){notify('No se pudo exportar: '+e.message);}}
function orgSVG59(){const ns=org().filter(n=>!n.legacy),ps=ns.map(n=>graphLayout(n,org().indexOf(n)));if(!ns.length)throw Error('Sin dependencias');const bounds=ps.map(p=>{const a=p.r*Math.PI/180,dx=(Math.abs(Math.cos(a))*p.w+Math.abs(Math.sin(a))*p.h)/2,dy=(Math.abs(Math.sin(a))*p.w+Math.abs(Math.cos(a))*p.h)/2;return [p.x+p.w/2-dx,p.y+p.h/2-dy,p.x+p.w/2+dx,p.y+p.h/2+dy]});const x=Math.floor(Math.min(...bounds.map(b=>b[0]))-30),y=Math.floor(Math.min(...bounds.map(b=>b[1]))-80),w=Math.ceil(Math.max(...bounds.map(b=>b[2]))-x+30),h=Math.ceil(Math.max(...bounds.map(b=>b[3]))-y+30);const ctx=document.createElement('canvas').getContext('2d');function wrap(text,width,size){ctx.font=size+'px Arial';let out=[],line='';for(const word of text.split(/\s+/)){if(line&&ctx.measureText(line+' '+word).width>width){out.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)out.push(line);return out;}const boxes=ns.map((n,i)=>{const p=ps[i];let sz=15,lines=wrap(n.name.toUpperCase(),p.w-20,sz),extra=showPositions&&n.position?wrap(n.position,p.w-20,10):[];while(sz>5&&(lines.length*sz*1.14+extra.length*11>p.h-8||lines.some(l=>{ctx.font=sz+'px Arial';return ctx.measureText(l).width>p.w-12}))){sz--;lines=wrap(n.name.toUpperCase(),p.w-20,sz);}const total=lines.length*sz*1.14+extra.length*11,top=(p.h-total)/2;return `<g transform="translate(${p.x} ${p.y}) rotate(${p.r} ${p.w/2} ${p.h/2})"><rect width="${p.w}" height="${p.h}" rx="9" fill="white" stroke="#78a953" stroke-width="2"/><g text-anchor="middle" font-family="Arial,sans-serif" fill="#1b2720">${lines.map((l,j)=>`<text x="${p.w/2}" y="${top+(j+1)*sz*1.14-2}" font-size="${sz}">${esc(l)}</text>`).join('')}${extra.map((l,j)=>`<text x="${p.w/2}" y="${top+lines.length*sz*1.14+(j+1)*11}" font-size="10">${esc(l)}</text>`).join('')}</g></g>`}).join('');return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="white"/><text x="${x+20}" y="${y+26}" font-family="Arial" font-size="24" fill="#183b30">PROINSALUD · Organigrama ${esc(period)}</text><text x="${x+20}" y="${y+49}" font-family="Arial" font-size="15" fill="#445">${db.organigramApproval?'Aprobado':'Diseño de trabajo · pendiente de aprobación'} · ${ns.length} dependencias</text><g stroke="#526272" stroke-width="2.2" fill="none">${graphEdges(ns)}</g>${boxes}</svg>`],{type:'image/svg+xml'});}
function orgTreeSVG591(){
 const ns=org().filter(n=>!n.legacy);if(!ns.length)throw Error('Sin dependencias para exportar.');
 const ctx=document.createElement('canvas').getContext('2d'), bw=230, gapX=42, gapY=12, margin=28, header=116;
 const map=new Map(ns.map(n=>[n.id,n])), children=new Map();for(const n of ns){const p=map.has(n.parent)?n.parent:'';if(!children.has(p))children.set(p,[]);children.get(p).push(n);}
 const placed=new Map(),visiting=new Set();let y=header,maxX=0;
 function wrap(t,w,size){ctx.font=size+'px Arial';const out=[];let l='';for(const word of String(t||'').split(/\s+/)){if(!word)continue;if(l&&ctx.measureText(l+' '+word).width>w){out.push(l);l='';}if(ctx.measureText(word).width>w){for(const c of word){if(l&&ctx.measureText(l+c).width>w){out.push(l);l='';}l+=c;}}else l+=(l?' ':'')+word;}if(l)out.push(l);return out;}
 function visit(n,depth){if(visiting.has(n.id)||placed.has(n.id))return;visiting.add(n.id);const x=margin+depth*(bw+gapX),lines=wrap((n.code?n.code+' · ':'')+n.name,bw-22,14),extra=showPositions&&n.position?wrap(n.position,bw-22,11):[],h=Math.max(50,lines.length*17+extra.length*14+16);placed.set(n.id,{x,y,w:bw,h,lines,extra,n});maxX=Math.max(maxX,x+bw);y+=h+gapY;for(const c of children.get(n.id)||[])visit(c,depth+1);visiting.delete(n.id);}
 for(const n of children.get('')||[])visit(n,0);for(const n of ns)if(!placed.has(n.id))visit(n,0);
 const w=Math.max(1000,maxX+margin),h=y+margin;
 const edges=[...placed.values()].filter(p=>placed.has(p.n.parent)).map(p=>{const a=placed.get(p.n.parent),bus=p.x-21;return `<path d="M${a.x+a.w} ${a.y+a.h/2} H${bus} V${p.y+p.h/2} H${p.x}"/>`;}).join('');
 const boxes=[...placed.values()].map(p=>{const role=roles[p.n.role]||['','white'],total=p.lines.length*17+p.extra.length*14,top=p.y+(p.h-total)/2;return `<g data-org-id="${esc(p.n.id)}"><rect x="${p.x}" y="${p.y}" width="${bw}" height="${p.h}" rx="8" fill="${role[1]}" stroke="#6a8ca9" stroke-width="1.4"/>${p.lines.map((l,j)=>`<text x="${p.x+bw/2}" y="${top+14+j*17}" font-size="14" text-anchor="middle">${esc(l)}</text>`).join('')}${p.extra.map((l,j)=>`<text x="${p.x+bw/2}" y="${top+p.lines.length*17+11+j*14}" font-size="11" text-anchor="middle">${esc(l)}</text>`).join('')}</g>`;}).join('');
 const legend=roleList.map(([k,t],i)=>{const x=margin+(i%4)*240,yy=69+Math.floor(i/4)*22;return `<rect x="${x}" y="${yy-11}" width="14" height="14" rx="2" fill="${roles[k][1]}" stroke="#6a8ca9"/><text x="${x+20}" y="${yy}" font-size="12">${esc(t)}</text>`;}).join('');
 return new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="white"/><g font-family="Arial,sans-serif" fill="#172439"><text x="${margin}" y="32" font-size="24" font-weight="bold">PROINSALUD · Árbol codificado ${esc(period)}</text><text x="${margin}" y="52" font-size="13">${ns.length} dependencias · ${period==='2024-2025'?'Referencia histórica · solo lectura':'Estructura de trabajo'} · Exportación completa</text>${legend}<g fill="none" stroke="#6e95b7" stroke-width="1.5">${edges}</g>${boxes}</g></svg>`],{type:'image/svg+xml'});
}
function exportFull59(){const map=consultation(),ids=filterArea?[filterArea]:Object.keys(map);return excelExport(ids.flatMap(a=>(map[a]||[]).map(r=>({a,r}))),filterArea||undefined);}
let selectedAnalysis59='',analysisBusy59=false;
const analysisDraft59=new Map();
function analysisKey59(t){return period+'|'+t.id;}
function bindAnalysis59(){const t=analysisTarget59(),el=$('[name=analysis-text]');if(t&&el)el.oninput=()=>analysisDraft59.set(analysisKey59(t),el.value);}
function analysisCatalog59(t){const entries=[];const add=(data,historical=false)=>{if(!data)return;const areaNames=new Map((data.organigrama||[]).map(n=>[n.id,[n.code,n.name].filter(Boolean).join(' ')]));const addRow=(a,r,source)=>{if(!r.title||r.status==='Anulada')return;const areaCode=(data.organigrama||[]).find(n=>n.id===a)?.code;const ambiguous=source==='CCD'&&r.sec&&r.sec!==areaCode;const scope=historical?'historico':a===t.area&&!ambiguous?'actual':'otra';const name=(areaNames.get(a)||'Dependencia sin homologar')+(ambiguous?' · sección CCD por homologar: '+r.sec+' '+(r.section||''):'');entries.push({scope,area:name,source:historical?'Histórico 2024–2025 · '+source:source,code:[source==='CCD'?r.sec||areaCode:areaCode,r.s,r.u].filter(Boolean).join('.'),s:r.s,u:r.u,title:r.title,name:r.name||'',docs:(r.docs||[]).map(d=>d.name).filter(Boolean)});};for(const [a,rs] of Object.entries({...data.trd_data,...data.drafts}))for(const r of rs)addRow(a,r,historical?'TRD histórica':'TRD de trabajo');for(const r of data.ccd||[])addRow(r.area,r,'CCD');};add(db);add(portfolio?.periods?.['2024-2025']?.data,true);return entries;}
function analysisTarget59(){return db.entrevistas.find(t=>t.id===selectedAnalysis59)||db.entrevistas[0];}
function analysisGo59(t){if(capture||openingMic||closingMic)return notify('Finaliza la grabación primero.');if(!storeVoice())return;selectedAnalysis59=t.id;go(9,t.area);}
function analysisView59(){
 const t=analysisTarget59();if(!t)return title('IA archivística','Análisis y revisión de entrevistas')+card('No hay entrevistas guardadas. '+btn('Ir a entrevistas',()=>go(3),'primary'));
 selectedAnalysis59=t.id;const data=t.analysis59||{rows:[]},rows=analysisBusy59?[]:(data.rows||[]);
 const controls=analysisBusy59?info('Analizando… se ocultan los resultados anteriores hasta recibir una respuesta.'):row(btn('Analizar con Gemini + TRD / CCD',()=>runAnalysis59('gemini'),'primary')+btn('Detectar coincidencias TRD / CCD',()=>runAnalysis59(false))+btn('Agregar propuesta manual',()=>editProposal59(t,null)));
 const first=card('<h2>Entrevista y dependencia</h2>'+select('Entrevista',db.entrevistas.map(i=>[i.id,label(i.area)+' · '+(i.leader||'Sin entrevistado')+' · '+i.date]),t.id,id=>{selectedAnalysis59=id;render()})+'<p><b>'+esc(label(t.area))+'</b></p>'+info('Las propuestas requieren revisión. No se inventan códigos, tiempos de retención ni disposiciones. Gemini aplica criterios archivísticos colombianos (Ley 594 de 2000, Decreto 1080 de 2015, Acuerdo AGN 001 de 2024). El aplicativo contrasta las propuestas con TRD y CCD sin enviar el catálogo a Google. Gemini gratuito solo admite texto de prueba o público/no confidencial autorizado; nunca datos personales, clínicos ni confidenciales.')+ta('Texto para analizar (puedes seleccionar un fragmento o anonimizarlo)','analysis-text',analysisDraft59.get(analysisKey59(t))??t.text??'',8)+controls+(!analysisBusy59&&data.engine?'<small>Último análisis: '+esc(data.engine+' · '+data.date)+'</small>':'')+'<p class="muted">Cada análisis exitoso reemplaza la tabla anterior. El texto del cuadro se conserva. Las propuestas aplicadas a TRD no se revierten. Contrasta la evidencia.</p>');
 const tableRows=rows.map(p=>[esc(p.series),esc(p.subseries||'—'),esc(p.documents.join(' · ')||'—'),'<div class="analysis-evidence">'+esc(p.evidence)+'<small>'+esc(p.note||'')+'</small></div>',row(tag(p.applied?'Aplicada':'Pendiente',p.applied?'good':'warn')+(!p.applied?btn('Revisar / editar',()=>editProposal59(t,p))+btn('Aplicar a borrador',()=>applyProposal59(t,p),'primary')+btn('Retirar propuesta',()=>{if(confirm('¿Retirar esta propuesta?')){t.analysis59.rows=t.analysis59.rows.filter(r=>r.id!==p.id);save();render();}},'plain'):''))]);
 const second=card('<h2>Propuestas de series y subseries · '+rows.length+'</h2><p>Las propuestas se guardan en la entrevista. Aplicar una propuesta crea o actualiza un borrador, nunca publica una TRD.</p>'+(!analysisBusy59?row(btn('Descargar tabla CSV',()=>csv('Propuestas-'+node(t.area)?.code,[['Serie','Subserie','Tipos documentales','Evidencia','Observación','Estado'],...rows.map(p=>[p.series,p.subseries,p.documents.join('; '),p.evidence,p.note,p.applied?'Aplicada':'Pendiente'])]))):'')+scrollBox(table(['Serie propuesta','Subserie propuesta','Tipos documentales','Evidencia y referencia institucional','Estado / acciones'],tableRows))+(rows.length?'':info(analysisBusy59?'Buscando nuevas propuestas…':data.engine?'No hay propuestas en el resultado actual.':'Analiza la transcripción o agrega una propuesta manual.')));
 return title('IA archivística','Extrae propuestas de clasificación y prepara borradores de TRD.',btn('Ir a entrevistas',()=>go(3))+btn('Actualizar TRD manualmente',()=>go(work(t.area).length?1:2,t.area),'primary'))+first+second;
}
async function runAnalysis59(useAI){
 if(!writable()||analysisBusy59)return;const t=analysisTarget59(),el=$('[name=analysis-text]');if(!t||!el)return;const full=el.value||'',text=(el.selectionEnd>el.selectionStart?full.slice(el.selectionStart,el.selectionEnd):full).trim(),pkey=period,prior=t.analysis59;analysisDraft59.set(analysisKey59(t),full);
 if(!text)return notify('Escribe o selecciona texto para analizar.');if(useAI&&text.length>18000)return notify('Divide el texto en fragmentos de hasta 18.000 caracteres.');
 if(useAI){if(!token)return notify('Inicia sesión en Supabase para usar Gemini.');if(!confirm('Gemini gratuito envía únicamente el fragmento a Google, que puede usarlo para mejorar sus productos. ¿Confirmas que es texto de prueba o público/no confidencial autorizado, sin datos personales ni clínicos?'))return;}
 if(prior?.rows?.some(p=>p.applied||p.origin!=='auto')&&!confirm('El nuevo análisis reemplazará todas las propuestas anteriores (incluidas las manuales). Las TRD ya actualizadas no se revierten. ¿Continuar?'))return;
 analysisBusy59=true;render();notify(useAI?'Analizando con Gemini y contrastando catálogo…':'Buscando coincidencias…');
 try{let rows,engine;const cat=analysisCatalog59(t),current=cat.filter(c=>c.scope==='actual');if(useAI){const call=()=>fetch(config.url+'/functions/v1/ia-archivistica',{method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({text,nonConfidential:true})});let r=await call();if(r.status===401&&authSession?.refresh_token){await refreshAuthSession();r=await call();}let result;try{result=await r.json();}catch{throw Error('Respuesta no válida de la función Gemini. Comprueba el despliegue.');}if(!r.ok)throw Error(result.error||result.message||('Error Gemini '+r.status));if(result.rulesVersion!=='CO-2024-v1')throw Error('Actualiza la Edge Function ia-archivistica con el index.ts de V5.9.3 antes de analizar.');rows=analysis59.sanitize(result.rows,text);engine='Gemini · '+(result.model||'Flash-Lite')+' + contraste TRD/CCD · CO-2024-v1';}else{rows=analysis59.match(text,current);engine='Coincidencias literales TRD/CCD';}
 if(period!==pkey||!db.entrevistas.includes(t)||locked()||t.analysis59!==prior)return notify('La entrevista cambió. Ejecuta nuevamente el análisis.');
 const fresh=analysis59.ground(rows,cat).map(p=>({...p,id:uid(),origin:'auto'}));t.analysis59={rows:fresh,engine,date:new Date().toISOString()};t.updated=new Date().toISOString();save();notify(fresh.length+' propuestas del análisis actual. Revisa antes de aplicar.');
 }catch(e){notify((e.message||'No se pudo analizar.')+' · Se conserva el último resultado guardado, si existe.');}finally{analysisBusy59=false;if(page===9&&!dashboardMode)render();}
}
function editProposal59(t,p){if(!writable())return;const source=p||{series:'',subseries:'',documents:[],evidence:'',note:''};modal('Propuesta archivística',field('Serie','series',source.series,'required')+field('Subserie (opcional)','subseries',source.subseries)+ta('Tipos documentales · uno por línea','docs',source.documents.join('\n'))+ta('Evidencia / cita / justificación de revisión manual','evidence',source.evidence,4,'required')+ta('Observaciones','note',source.note||'',2),v=>{if(!v.series.trim()||!v.evidence.trim())return false;if(!db.entrevistas.includes(t)||locked())return false;const next={...source,id:p?.id||uid(),origin:'manual',series:v.series.trim(),subseries:v.subseries.trim(),documents:[...new Set(v.docs.split('\n').map(x=>x.trim()).filter(Boolean))],evidence:v.evidence.trim(),note:v.note.trim()};t.analysis59??={rows:[],engine:'Manual',date:new Date().toISOString()};t.analysis59.rows=p?t.analysis59.rows.map(r=>r.id===p.id?next:r):[...t.analysis59.rows,next];t.updated=new Date().toISOString();save();render();return true;},'Guardar propuesta');}
function applyProposal59(t,p){if(!writable()||!node(t.area)?.code)return notify('Asigna un código documental a la dependencia primero.');const a=t.area,rs=work(a),same=rs.find(r=>analysis59.normalize(r.title)===analysis59.normalize(p.series)&&analysis59.normalize(r.name)===analysis59.normalize(p.subseries)),ccd=db.ccd.filter(r=>r.area===a),suggest=ccd.find(r=>analysis59.normalize(r.title)===analysis59.normalize(p.series)&&analysis59.normalize(r.name)===analysis59.normalize(p.subseries)),s=same?.s||suggest?.s||'',u=same?.u||suggest?.u||'',existing=rs.map(r=>[keyOf(r),r.s+'.'+r.u+' · '+r.title+(r.name?' / '+r.name:'')]);modal('Validar y aplicar al borrador',info('Dependencia: '+esc(label(a))+'. Los códigos y plazos deben validarse manualmente. No se cambia el histórico ni se publica. Si existe la combinación de códigos, se actualiza ese registro conservando sus tipos documentales anteriores.')+ '<label>Registros de referencia</label><details><summary>Ver códigos actuales</summary>'+existing.map(([k,v])=>'<p>'+esc(v)+'</p>').join('')+'</details>'+grid(field('Código serie','s',s,'required pattern="[0-9]+"')+field('Código subserie','u',u,'pattern="[0-9]*"'))+field('Serie','title',same?.title||suggest?.title||p.series,'required')+field('Subserie','name',same?.name||suggest?.name||p.subseries)+grid(field('Años gestión','g',same?.g||'','required pattern="[0-9]+"')+field('Años central','c',same?.c||'','required pattern="[0-9]+"'))+'<label>Soporte</label>'+choices(supports,'sup',same?.sup||[])+'<label>Disposición final</label>'+choices(['CT','S','E','M/D'],'f',same?.f||[])+ta('Tipos documentales a agregar (uno por línea)','docs',p.documents.join('\n'),4)+info('Los nuevos tipos quedan sin soporte individual asignado; puedes completar esos datos en Actualización TRD.')+ta('Procedimiento','proc',same?.proc||'',4,'required')+ta('Justificación','why','',3,'required')+check('Confirmo que validé clasificación, códigos, plazos, disposición y el registro que se modificará','confirm','yes',false), (v,f)=>{try{if(!v.confirm)throw Error('Confirma la revisión archivística.');if(!db.entrevistas.includes(t)||!t.analysis59?.rows.includes(p)||locked())throw Error('La entrevista cambió. Abre nuevamente la propuesta.');const prep=analysis59.prepare(work(a),p,{...v,sup:f.getAll('sup'),f:f.getAll('f')},uid());if(prep.prior&&!confirm('¿Actualizar '+code(a,prep.prior)+' · '+prep.prior.title+' / '+prep.prior.name+'?'))return false;validateDb({...db,drafts:{...db.drafts,[a]:prep.next}});p.applied={date:new Date().toISOString(),record:prep.record.id};t.updated=p.applied.date;change(a,prep.next,'Propuesta de entrevista aplicada al borrador',prep.why+' · Entrevista '+t.id);notify('Borrador guardado. Revisa sincronización y CCD.');return true;}catch(e){notify(e.message);return false;}},'Aplicar al borrador');}

start();
