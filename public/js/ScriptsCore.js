
'use strict';
const GMSUI = {
    appVersion: '1.2.6',
    token: localStorage.getItem('gms_session_token') || '',
    bootstrap: null,
    permissions: new Set(),
    route: 'dashboard',
    loadingCount: 0,
    cache: {},
    routeCache: new Map(),
    dirtyRoutes: new Set(),
    currentRouteKey: '',
    routeParams: {},
    mobileMenuOpen: false,
    requestSeed: 0
};
const GMSViews = {};
const NAV_ITEMS = [
    { group: 'OPERACIÓN', route: 'dashboard', label: 'Dashboard', icon: '◫', perm: ['DASHBOARD', 'VIEW'] },
    { group: 'OPERACIÓN', route: 'agenda', label: 'Agenda', icon: '◷', perm: ['BOOKINGS', 'VIEW'] },
    { group: 'OPERACIÓN', route: 'ordenes', label: 'Órdenes', icon: '▣', perm: ['ORDERS', 'VIEW'] },
    { group: 'OPERACIÓN', route: 'servicios', label: 'Servicios', icon: '◇', perm: ['SERVICES', 'VIEW'] },

    { group: 'CLIENTES', route: 'clientes', label: 'Clientes', icon: '♙', perm: ['CLIENTS', 'VIEW'] },
    { group: 'CLIENTES', route: 'membresias', label: 'Planes y beneficios', icon: '★', perm: ['MEMBERSHIPS', 'VIEW'] },
    { group: 'CLIENTES', route: 'postventa', label: 'Postventa', icon: '✉', perm: ['CLIENTS', 'VIEW'] },

    { group: 'FINANZAS', route: 'cobrar', label: 'Cuentas por cobrar', icon: '◈', perm: ['PAYMENTS', 'VIEW'] },
    { group: 'FINANZAS', route: 'gastos', label: 'Gastos', icon: '↘', perm: ['EXPENSES', 'VIEW'] },

    { group: 'INVENTARIO', route: 'inventario', label: 'Inventario', icon: '▦', perm: ['INVENTORY', 'VIEW'] },
    { group: 'INVENTARIO', route: 'proveedores', label: 'Proveedores', icon: '♜', perm: ['SUPPLIERS', 'VIEW'] },

    { group: 'GESTIÓN', route: 'analytics', label: 'Analítica', icon: '◩', perm: ['REPORTS', 'VIEW'] },
    { group: 'GESTIÓN', route: 'configuracion', label: 'Configuración', icon: '⚙', perm: ['CONFIG', 'VIEW'] }
];
const MOBILE_NAV = [
    { route: 'dashboard', label: 'Inicio', icon: '⌂' },
    { route: 'agenda', label: 'Agenda', icon: '◷' },
    { route: 'ordenes', label: 'Órdenes', icon: '▣' },
    { route: 'clientes', label: 'Clientes', icon: '♙' },
    { route: 'more', label: 'Más', icon: '•••' }
];
function qs(selector, root = document) {
    return root.querySelector(selector);
}
function qsa(selector, root = document) {
    return Array.from(root.querySelectorAll(selector));
}
function escapeHtml(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
function requestId(prefix = 'REQ') {
    GMSUI.requestSeed += 1;
    return `${prefix}-${Date.now()}-${GMSUI.requestSeed}-${Math.random().toString(36).slice(2, 8)}`;
}
const gmsIntlCache=new Map();function gmsIntl_(kind,key,make){const k=kind+':'+key;if(!gmsIntlCache.has(k))gmsIntlCache.set(k,make());return gmsIntlCache.get(k);}
function formatMoney(value) {
    const n = Number(value || 0);
    return gmsIntl_('money', (GMSUI.bootstrap && GMSUI.bootstrap.config && GMSUI.bootstrap.config.currency) || 'COP', () => new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: (GMSUI.bootstrap && GMSUI.bootstrap.config && GMSUI.bootstrap.config.currency) || 'COP',
        maximumFractionDigits: 0
    })).format(n);
}
function formatNumber(value, digits = 0) {
    return gmsIntl_('num',digits,()=>new Intl.NumberFormat('es-CO', { maximumFractionDigits: digits })).format(Number(value || 0));
}
const GMS_DISPLAY_TIMEZONE = 'America/Bogota';
function gmsDateOnlyText(value) {
    if (typeof value !== 'string') return '';
    const text = value.trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}
function parseDateSafe(value) {
    if (!value) return null;
    if (value instanceof Date) {
        const copy = new Date(value.getTime());
        return Number.isNaN(copy.getTime()) ? null : copy;
    }
    const dateOnly = gmsDateOnlyText(value);
    if (dateOnly) {
        const [y, m, d] = dateOnly.split('-').map(Number);
        // Mediodía de Bogotá (UTC-5) evita que una fecha de calendario
        // retroceda o avance al formatearse en otra zona horaria.
        return new Date(Date.UTC(y, m - 1, d, 17, 0, 0));
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}
function formatDate(value, withTime = false) {
    const d = parseDateSafe(value);
    if (!d) return '—';
    return gmsIntl_('date',withTime,()=>new Intl.DateTimeFormat('es-CO', withTime ? {
        timeZone: GMS_DISPLAY_TIMEZONE,
        day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
    } : {
        timeZone: GMS_DISPLAY_TIMEZONE,
        day: '2-digit', month: 'short', year: 'numeric'
    })).format(d);
}
function formatTime(value) {
    const d = parseDateSafe(value);
    if (!d) return '—';
    return new Intl.DateTimeFormat('es-CO', {
        timeZone: GMS_DISPLAY_TIMEZONE,
        hour: 'numeric', minute: '2-digit'
    }).format(d);
}
function gmsDateParts(value, includeTime) {
    const d = parseDateSafe(value) || new Date();
    const opts = {
        timeZone: GMS_DISPLAY_TIMEZONE,
        year: 'numeric', month: '2-digit', day: '2-digit'
    };
    if (includeTime) {
        opts.hour = '2-digit';
        opts.minute = '2-digit';
        opts.hourCycle = 'h23';
    }
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-CA', opts).formatToParts(d)
            .filter(p => p.type !== 'literal')
            .map(p => [p.type, p.value])
    );
    return parts;
}
function toInputDate(value) {
    const dateOnly = gmsDateOnlyText(value);
    if (dateOnly) return dateOnly;
    const p = gmsDateParts(value, false);
    return `${p.year}-${p.month}-${p.day}`;
}
function toInputDateTime(value) {
    const p = gmsDateParts(value, true);
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function debounce(fn, wait = 280) {
    let timer;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), wait);
    };
}
function hasPermission(module, action = 'VIEW') {
    const p = GMSUI.permissions;
    return p.has('*:*') || p.has(`${module}:*`) || p.has(`${module}:${action}`);
}
function isAdministratorUI() {
    const role = GMSUI.bootstrap && GMSUI.bootstrap.role;
    return !!role && String(role.codigo || '').toUpperCase() === 'ADMINISTRADOR';
}
function canRoute(item) {
    return !item.perm || hasPermission(item.perm[0], item.perm[1]);
}
function setLoading(active) {
    GMSUI.loadingCount += active ? 1 : -1;
    GMSUI.loadingCount = Math.max(0, GMSUI.loadingCount);
    const bar = qs('#gms-loading-bar');
    if (!bar)
        return;
    if (GMSUI.loadingCount > 0) {
        bar.classList.remove('is-done');
        bar.classList.add('is-loading');
    }
    else {
        bar.classList.remove('is-loading');
        bar.classList.add('is-done');
        setTimeout(() => bar.classList.remove('is-done'), 300);
    }
}

let gmsCacheEpoch=0, gmsNavSeq=0, gmsActiveRender=0, gmsRenderQueue=Promise.resolve(), gmsRenderController=null;
const GMSReadCache = {
    inflight: new Map(),
    revalidate: new Map()
};
const GMS_PERF = {
    storagePrefix: 'gms_r225_read:',
    routeStoragePrefix: 'gms_r225_route:',
    contactStorageKey: 'gms_r225_contact_directory',
    maxStoredBytes: 260000,
    routeMaxAgeMs: 20 * 60 * 1000,
    domFreshMs: 45000,
    routeLimit: 12,
    warmupStarted: false,
    idleTimer: null,
    contactDirectory: null,
    contactDirectoryAt: 0,
    contactDirectoryPromise: null
};

function normalizeContactSearchUI_(value) {
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}
function hydrateContactDirectory_(payload) {
    const source = payload && Array.isArray(payload.items) ? payload.items : [];
    const items = source.map(item => {
        const copy = Object.assign({}, item);
        copy._gmsSearch = normalizeContactSearchUI_([
            copy.label, copy.secondary, copy.cliente, copy.telefono,
            copy.placa, copy.marca, copy.linea_modelo, copy.cilindraje_cc
        ].filter(Boolean).join(' '));
        copy._gmsPlate = normalizeContactSearchUI_(copy.placa || '').replace(/\s+/g, '');
        copy._gmsPhone = String(copy.telefono || '').replace(/\D/g, '');
        return copy;
    });
    GMS_PERF.contactDirectory = items;
    GMS_PERF.contactDirectoryAt = Date.now();
    return items;
}
function readPersistedContactDirectory_() {
    try {
        const raw = sessionStorage.getItem(GMS_PERF.contactStorageKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.appVersion !== GMSUI.appVersion || !Array.isArray(parsed.items)) return null;
        if (Date.now() - Number(parsed.at || 0) > 15 * 60 * 1000) return null;
        return parsed;
    } catch (_) { return null; }
}
function persistContactDirectory_(payload) {
    try {
        const raw = JSON.stringify({
            appVersion: GMSUI.appVersion,
            at: Date.now(),
            items: (payload && payload.items) || []
        });
        if (raw.length <= 700000) sessionStorage.setItem(GMS_PERF.contactStorageKey, raw);
    } catch (_) {}
}
function invalidateFastContactDirectory_() {
    GMS_PERF.contactDirectory = null;
    GMS_PERF.contactDirectoryAt = 0;
    GMS_PERF.contactDirectoryPromise = null;
    try { sessionStorage.removeItem(GMS_PERF.contactStorageKey); } catch (_) {}
}
function loadFastContactDirectory_(force = false) {
    if (!GMSUI.token) return Promise.resolve([]);
    if (!force && Array.isArray(GMS_PERF.contactDirectory) && GMS_PERF.contactDirectory.length) {
        return Promise.resolve(GMS_PERF.contactDirectory);
    }
    if (!force) {
        const persisted = readPersistedContactDirectory_();
        if (persisted) return Promise.resolve(hydrateContactDirectory_(persisted));
    }
    if (!force && GMS_PERF.contactDirectoryPromise) return GMS_PERF.contactDirectoryPromise;
    const epoch=gmsCacheEpoch,token=GMSUI.token;
    GMS_PERF.contactDirectoryPromise = new Promise((resolve, reject) => {
        google.script.run
            .withSuccessHandler(payload => {
                GMS_PERF.contactDirectoryPromise = null;
                if (!payload || payload.success !== true || !Array.isArray(payload.items)) {
                    reject(new Error((payload && payload.message) || 'No fue posible preparar la búsqueda rápida.'));
                    return;
                }
                if(epoch!==gmsCacheEpoch||token!==GMSUI.token){resolve([]);return;}
                persistContactDirectory_(payload);
                resolve(hydrateContactDirectory_(payload));
            })
            .withFailureHandler(error => {
                GMS_PERF.contactDirectoryPromise = null;
                reject(new Error((error && error.message) || 'No fue posible preparar la búsqueda rápida.'));
            })
            .gmsFastContactDirectory(GMSUI.token, GMSUI.appVersion);
    });
    return GMS_PERF.contactDirectoryPromise;
}
function rankFastContact_(item, qNorm, digits, compact) {
    let score = 100;
    const plate = item._gmsPlate || '';
    const phone = item._gmsPhone || '';
    const label = normalizeContactSearchUI_(item.label || item.cliente || '');
    if (compact && plate === compact) score -= 90;
    else if (compact && plate.startsWith(compact)) score -= 72;
    if (digits && phone === digits) score -= 88;
    else if (digits && phone.endsWith(digits)) score -= 65;
    if (label === qNorm) score -= 75;
    else if (label.startsWith(qNorm)) score -= 55;
    const pos = (item._gmsSearch || '').indexOf(qNorm);
    if (pos >= 0) score += Math.min(pos, 20);
    if (item.tipo === 'MOTO') score -= 3;
    return score;
}
async function fastContactSearch_(query) {
    const raw = String(query || '').trim();
    if (raw.length < 2) return { items: [] };
    const qNorm = normalizeContactSearchUI_(raw);
    const digits = raw.replace(/\D/g, '');
    const compact = qNorm.replace(/\s+/g, '');
    try {
        const items = await loadFastContactDirectory_(false);
        const matches = (items || [])
            .filter(item => (item._gmsSearch || '').includes(qNorm) ||
                (digits.length >= 3 && (item._gmsPhone || '').includes(digits)) ||
                (compact.length >= 2 && (item._gmsPlate || '').includes(compact)))
            .map(item => ({ item, score: rankFastContact_(item, qNorm, digits, compact) }))
            .sort((a, b) => a.score - b.score)
            .slice(0, 20)
            .map(entry => entry.item);
        if (matches.length) return { items: matches, local: true };
    } catch (_) {}
    // Fallback: mantiene compatibilidad y además cubre clientes creados hace segundos.
    return apiRead('bookings.searchContact', { q: raw }, { ttlMs: 60000, silent: true });
}
function stableJson_(value) {
    if (value === null || value === undefined)
        return '';
    if (Array.isArray(value))
        return `[${value.map(stableJson_).join(',')}]`;
    if (typeof value === 'object') {
        return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stableJson_(value[k])}`).join(',')}}`;
    }
    return JSON.stringify(value);
}
function hashText_(text) {
    let h = 2166136261;
    const s = String(text || '');
    for (let i = 0; i < s.length; i += 1) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
}
function apiReadKey_(action, payload) {
    return `api:${action}:${stableJson_(payload || {})}`;
}
function persistedReadKey_(action, payload) {
    return `${GMS_PERF.storagePrefix}${action}:${hashText_(stableJson_(payload || {}))}`;
}
function apiPolicy_(action, requestedTtl) {
    const a = String(action || '');
    let fresh = Number(requestedTtl || 15000);
    let stale = Math.max(fresh * 6, 60000);
    if (/^(bookings\.|orders\.|payments\.|sales\.|receivables\.|expenses\.|inventory\.|purchases\.|postventa\.)/.test(a)) {
        stale = Math.min(Math.max(fresh * 5, 45000), 120000);
    } else if (/^(clients\.|motos\.|memberships\.|alliances\.|benefits\.)/.test(a)) {
        stale = Math.min(Math.max(fresh * 8, 120000), 300000);
    } else if (/^(services\.|commercial\.products\.|catalogs\.|cylinder\.|schedules\.|zones\.|membershipPlans\.|suppliers\.|config\.)/.test(a)) {
        stale = Math.min(Math.max(fresh * 12, 300000), 1800000);
    } else if (a === 'dashboard.get' || a === 'analytics.get') {
        stale = Math.min(Math.max(fresh * 4, 60000), 180000);
    }
    return { fresh, stale };
}
function readPersistedCache_(action, payload) {
    return null; /* V3: datos privados solo en memoria */
    try {
        const raw = sessionStorage.getItem(persistedReadKey_(action, payload));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.appVersion !== GMSUI.appVersion) return null;
        return parsed;
    } catch (_) { return null; }
}
function prunePersistedReads_() {
    try {
        const keys = [];
        for (let i = 0; i < sessionStorage.length; i += 1) {
            const k = sessionStorage.key(i);
            if (k && k.startsWith(GMS_PERF.storagePrefix)) keys.push(k);
        }
        if (keys.length <= 45) return;
        const ranked = keys.map(k => {
            try { return [k, JSON.parse(sessionStorage.getItem(k) || '{}').at || 0]; }
            catch (_) { return [k, 0]; }
        }).sort((a,b) => a[1]-b[1]);
        ranked.slice(0, Math.max(0, ranked.length - 36)).forEach(x => sessionStorage.removeItem(x[0]));
    } catch (_) {}
}
function persistReadCache_(action, payload, entry) {
    return; /* V3: no persistir datos privados */
    try {
        const raw = JSON.stringify({
            appVersion: GMSUI.appVersion,
            action,
            at: entry.at,
            data: entry.data
        });
        if (raw.length > GMS_PERF.maxStoredBytes) return;
        sessionStorage.setItem(persistedReadKey_(action, payload), raw);
        prunePersistedReads_();
    } catch (_) {}
}
function cacheReadData_(action, payload, data) {
    const key = apiReadKey_(action, payload);
    const entry = { at: Date.now(), data, action };
    GMSUI.cache[key] = entry;
    persistReadCache_(action, payload, entry);
    return data;
}
function removePersistedReadByPrefixes_(prefixes) {
    try {
        const keys = [];
        for (let i = 0; i < sessionStorage.length; i += 1) {
            const k = sessionStorage.key(i);
            if (k && k.startsWith(GMS_PERF.storagePrefix)) keys.push(k);
        }
        keys.forEach(k => {
            const action = k.slice(GMS_PERF.storagePrefix.length).split(':')[0];
            if (prefixes.some(prefix => action.startsWith(prefix))) sessionStorage.removeItem(k);
        });
    } catch (_) {}
}
function invalidateReadCache(...prefixes) {
    const list = prefixes.length ? prefixes : [''];
    Object.keys(GMSUI.cache).forEach(key => {
        if (!key.startsWith('api:')) return;
        const action = key.slice(4).split(':')[0];
        if (list.some(prefix => action.startsWith(prefix))) delete GMSUI.cache[key];
    });
    removePersistedReadByPrefixes_(list);
}
function routeKey_(route, params) {
    return `${route}:${hashText_(stableJson_(params || {}))}`;
}
function routeStorageKey_(key) { return `${GMS_PERF.routeStoragePrefix}${key}`; }
function storeRouteHtml_(key, html) {
    return;
    if (!key || !html) return;
    try {
        if (html.length > 180000) return;
        sessionStorage.setItem(routeStorageKey_(key), JSON.stringify({ at: Date.now(), html }));
    } catch (_) {}
}
function readRouteHtml_(key) {
    return null;
    try {
        const raw = sessionStorage.getItem(routeStorageKey_(key));
        if (!raw) return null;
        const x = JSON.parse(raw);
        if (!x || !x.at || Date.now() - x.at > GMS_PERF.routeMaxAgeMs) {
            sessionStorage.removeItem(routeStorageKey_(key));
            return null;
        }
        return x;
    } catch (_) { return null; }
}
function cacheCurrentRouteDom_() {
    const key = GMSUI.currentRouteKey;
    const main = qs('#main-content');
    const currentRoute = String(key || '').split(':')[0];
    if (!key || !main || !main.firstChild || main.querySelector('.skeleton') || GMSUI.dirtyRoutes.has(currentRoute)) return;
    const fragment = document.createDocumentFragment();
    while (main.firstChild) fragment.appendChild(main.firstChild);
    GMSUI.routeCache.delete(key);
    GMSUI.routeCache.set(key, { fragment, at: Date.now(), scrollTop: main.scrollTop || 0 });
    while (GMSUI.routeCache.size > GMS_PERF.routeLimit) {
        const oldest = GMSUI.routeCache.keys().next().value;
        GMSUI.routeCache.delete(oldest);
    }
}
function restoreRouteDom_(key) {
    const main = qs('#main-content');
    const entry = GMSUI.routeCache.get(key);
    if (entry && entry.fragment) {
        GMSUI.routeCache.delete(key);
        main.innerHTML = '';
        main.appendChild(entry.fragment);
        main.scrollTop = entry.scrollTop || 0;
        return { restored: true, age: Date.now() - entry.at, preservedEvents: true };
    }
    const persisted = readRouteHtml_(key);
    if (persisted) {
        main.innerHTML = persisted.html;
        main.scrollTop = 0;
        return { restored: true, age: Date.now() - persisted.at, preservedEvents: false };
    }
    return { restored: false, age: Number.POSITIVE_INFINITY, preservedEvents: false };
}
function invalidateRouteCache_(routes) {
    const list = Array.isArray(routes) ? routes : [routes];
    list.filter(Boolean).forEach(route => GMSUI.dirtyRoutes.add(route));
    Array.from(GMSUI.routeCache.keys()).forEach(key => {
        if (!list.length || list.some(r => key.startsWith(`${r}:`))) GMSUI.routeCache.delete(key);
    });
    try {
        const toDelete = [];
        for (let i = 0; i < sessionStorage.length; i += 1) {
            const k = sessionStorage.key(i);
            if (!k || !k.startsWith(GMS_PERF.routeStoragePrefix)) continue;
            const routeKey = k.slice(GMS_PERF.routeStoragePrefix.length);
            if (!list.length || list.some(r => routeKey.startsWith(`${r}:`))) toDelete.push(k);
        }
        toDelete.forEach(k => sessionStorage.removeItem(k));
    } catch (_) {}
}
function readPrefixesForWrite_(action) {
    const a = String(action || '');
    if (/^(bookings\.|agendaBlocks\.)/.test(a)) return ['bookings.', 'dashboard.', 'analytics.'];
    if (/^(orders\.|operations\.|inspection\.|quality\.|delivery\.)/.test(a)) return ['orders.', 'operations.', 'clients.', 'motos.', 'dashboard.', 'analytics.', 'postventa.', 'receivables.'];
    if (/^(payments\.|sales\.|cash\.)/.test(a)) return ['payments.', 'sales.', 'orders.', 'clients.', 'dashboard.', 'analytics.', 'receivables.', 'finance.'];
    if (/^(expenses\.)/.test(a)) return ['expenses.', 'dashboard.', 'analytics.', 'finance.'];
    if (/^(inventory\.|products\.|purchases\.)/.test(a)) return ['inventory.', 'products.', 'purchases.', 'commercial.products.', 'dashboard.', 'analytics.'];
    if (/^(services\.)/.test(a)) return ['services.', 'bookings.', 'orders.', 'commercial.products.', 'dashboard.', 'analytics.'];
    if (/^(clients\.|motos\.)/.test(a)) return ['clients.', 'motos.', 'bookings.', 'orders.', 'postventa.'];
    if (/^(memberships\.|membershipPlans\.|alliances\.|benefits\.|loyalty)/.test(a)) return ['memberships.', 'membershipPlans.', 'alliances.', 'benefits.', 'clients.', 'orders.', 'bookings.', 'dashboard.', 'analytics.'];
    if (/^(suppliers\.)/.test(a)) return ['suppliers.', 'purchases.'];
    if (/^(config\.|schedules\.|cylinder\.|zones\.|catalogs\.|users\.|roles\.)/.test(a)) return [''];
    if (/^(postventa\.)/.test(a)) return ['postventa.'];
    return [''];
}
function routesForWrite_(action) {
    const a = String(action || '');
    const common = ['dashboard'];
    if (/^(bookings\.|agendaBlocks\.)/.test(a)) return common.concat(['agenda']);
    if (/^(orders\.|operations\.|inspection\.|quality\.|delivery\.)/.test(a)) return common.concat(['ordenes','recepcion','inspecciones','proceso','clientes','cobrar','postventa','analytics']);
    if (/^(payments\.|sales\.|cash\.)/.test(a)) return common.concat(['ordenes','ventas','clientes','cobrar','analytics']);
    if (/^expenses\./.test(a)) return common.concat(['gastos','analytics']);
    if (/^(inventory\.|products\.|purchases\.)/.test(a)) return common.concat(['inventario','compras','servicios','analytics']);
    if (/^services\./.test(a)) return common.concat(['servicios','agenda','ordenes','analytics']);
    if (/^(clients\.|motos\.)/.test(a)) return ['clientes','motos','agenda','ordenes','postventa'];
    if (/^(memberships\.|membershipPlans\.|alliances\.|benefits\.|loyalty)/.test(a)) return common.concat(['membresias','clientes','agenda','ordenes','analytics']);
    if (/^suppliers\./.test(a)) return ['proveedores','compras','inventario'];
    if (/^(config\.|schedules\.|cylinder\.|zones\.|catalogs\.|users\.|roles\.)/.test(a)) return Object.keys(GMSViews);
    if (/^postventa\./.test(a)) return ['postventa'];
    return Object.keys(GMSViews);
}
function invalidateAfterWrite_(action) {
    ++gmsCacheEpoch; GMSReadCache.inflight.clear(); GMSReadCache.revalidate.clear();
    if (/^(clients\.|motos\.|v5\.import\.)/.test(String(action || ''))) invalidateFastContactDirectory_();
    const prefixes = readPrefixesForWrite_(action);
    if (prefixes.length === 1 && prefixes[0] === '') {
        GMSUI.cache = {};
        try {
            const keys=[];
            for(let i=0;i<sessionStorage.length;i++){const k=sessionStorage.key(i);if(k&&k.startsWith(GMS_PERF.storagePrefix))keys.push(k);}
            keys.forEach(k=>sessionStorage.removeItem(k));
        } catch (_) {}
    } else {
        invalidateReadCache(...prefixes);
        const customKeys = ['services','clients','staff','suppliers','commercial-products','inventory'];
        customKeys.forEach(k => {
            if (prefixes.some(p => k.startsWith(p.replace(/\.$/,'')) || p.startsWith(k))) delete GMSUI.cache[k];
        });
    }
    invalidateRouteCache_(routesForWrite_(action));
}
function clearPerformanceCaches_() {
    ++gmsCacheEpoch; ++gmsNavSeq; gmsRenderController?.abort(); GMSUI.cache={}; GMSUI.currentRouteKey=''; clearTimeout(GMSUI._softRefreshTimer);
    invalidateFastContactDirectory_();
    GMSReadCache.inflight.clear();
    GMSReadCache.revalidate.clear();
    GMSUI.routeCache.clear();
    GMSUI.dirtyRoutes.clear();
    GMS_PERF.warmupStarted = false;
    if (GMS_PERF.idleTimer) {
        clearTimeout(GMS_PERF.idleTimer);
        GMS_PERF.idleTimer = null;
    }
    try {
        const keys=[];
        for(let i=0;i<sessionStorage.length;i++){const k=sessionStorage.key(i);if(k&&(k.startsWith(GMS_PERF.storagePrefix)||k.startsWith(GMS_PERF.routeStoragePrefix)))keys.push(k);}
        keys.forEach(k=>sessionStorage.removeItem(k));
    } catch (_) {}
}
function routeUsesAction_(route, action) {
    const map = {
        dashboard: ['dashboard.'], agenda: ['bookings.','services.','cylinder.'], ordenes: ['orders.','services.'],
        servicios: ['services.','commercial.products.'], clientes: ['clients.','motos.'], membresias: ['memberships.','membershipPlans.','alliances.','clients.'],
        cobrar: ['receivables.'], gastos: ['expenses.'], inventario: ['inventory.','products.'], proveedores: ['suppliers.'],
        analytics: ['analytics.'], postventa: ['postventa.'], configuracion: ['config.','schedules.','cylinder.','zones.','catalogs.','membershipPlans.','finance.']
    };
    return (map[route] || []).some(p => String(action || '').startsWith(p));
}
function maybeRefreshCurrentRoute_(action) {
    const route = GMSUI.route;
    if (!routeUsesAction_(route, action) || typeof GMSViews[route] !== 'function') return;
    clearTimeout(GMSUI._softRefreshTimer);
    GMSUI._softRefreshTimer = setTimeout(() => {
        if (GMSUI.route !== route) return;
        if(document.activeElement?.matches?.('input,textarea,select,[contenteditable]')||document.querySelector('.modal:not(.is-hidden)'))return;
        navigate(route,GMSUI.routeParams||{},false).catch(()=>{});
    }, 80);
}
function revalidateRead_(action, payload, options, key) {
    if (GMSReadCache.revalidate.has(key)) return;
    const started = performance.now(), epoch=gmsCacheEpoch;
    const p = apiCall(action, payload, { silent: true, requestId: options.requestId, cacheBypass: true })
        .then(data => {
            if(epoch!==gmsCacheEpoch)return data;
            cacheReadData_(action, payload, data);
            console.debug(`[GMS PERF] ${action} actualizado en ${Math.round(performance.now()-started)} ms`);
            maybeRefreshCurrentRoute_(action);
            return data;
        })
        .catch(() => null)
        .finally(() => {if(GMSReadCache.revalidate.get(key)===p)GMSReadCache.revalidate.delete(key);});
    GMSReadCache.revalidate.set(key, p);
}
function apiRead(action, payload = {}, options = {}) {
    const policy = apiPolicy_(action, options.ttlMs);
    const force = !!options.force;
    const key = apiReadKey_(action, payload);
    let hit = GMSUI.cache[key];
    if (!hit && !force) {
        const persisted = readPersistedCache_(action, payload);
        if (persisted) {
            hit = { at: persisted.at, data: persisted.data, action };
            GMSUI.cache[key] = hit;
        }
    }
    if (!force && hit) {
        const age = Date.now() - hit.at;
        if (age < policy.fresh) return Promise.resolve(hit.data);
        if (age < policy.stale) {
            revalidateRead_(action, payload, options, key);
            return Promise.resolve(hit.data);
        }
    }
    if (!force && GMSReadCache.inflight.has(key)) return GMSReadCache.inflight.get(key);
    const started = performance.now(), epoch=gmsCacheEpoch;
    const promise = apiCall(action, payload, {
        silent: !!options.silent,
        requestId: options.requestId,
        cacheBypass: true
    }).then(data => {
        if(epoch!==gmsCacheEpoch)return data;
        cacheReadData_(action, payload, data);
        console.debug(`[GMS PERF] ${action} ${Math.round(performance.now()-started)} ms`);
        return data;
    }).finally(() => {if(GMSReadCache.inflight.get(key)===promise)GMSReadCache.inflight.delete(key);});
    GMSReadCache.inflight.set(key, promise);
    return promise;
}
function writeAction_(action) {
    const a = String(action || '');
    if (/\.(list|get|search|directory|profile|recommendations|counts|movements)$/.test(a)) return false;
    if ([
        'app.bootstrap','dashboard.get','analytics.get','admin.health','reports.run','roles.permissions',
        'operations.quickBoard','operations.searchArrival','bookings.searchContact',
        'orders.getWorkspace','orders.getCheckout','process.board','cash.current','loyalty.status',
        'alliances.metrics','benefits.clientContext','postventa.workspace','postventa.config.test',
        'finance.accounts.summary','reservationLinks.bookingMessage'
    ].indexOf(a) >= 0) return false;
    return true;
}
function apiCall(action, payload = {}, options = {}) {
    // Muchas pantallas antiguas todavía llaman apiCall() para lecturas.
    // R22.5 las enruta automáticamente por el cache de lectura, sin cambiar sus contratos.
    if (!options.cacheBypass && !options.noReadCache && !writeAction_(action)) {
        return apiRead(action, payload, {
            ttlMs: options.ttlMs,
            silent: !!options.silent,
            requestId: options.requestId,
            force: !!options.force
        });
    }
    const callToken=GMSUI.token;
    const signal=!writeAction_(action)&&gmsActiveRender?gmsRenderController?.signal:null;
    if(signal?.aborted)return Promise.reject(Object.assign(new Error("Vista reemplazada."),{name:"AbortError"}));
    const req = options.requestId || requestId(action.replace(/\W/g, '').slice(0, 8).toUpperCase());
    if (!options.silent) setLoading(true);
    const started = performance.now();
    return new Promise((resolve, reject) => {
        google.script.run.withSignal(signal)
            .withSuccessHandler(response => {
                if (!options.silent) setLoading(false);
                if(action!=='auth.login'&&callToken!==GMSUI.token){reject(new Error('La sesión cambió.'));return;}
                if (!response || response.success !== true) {
                    const err = new Error((response && response.message) || 'No fue posible completar la operación.');
                    err.code = response && response.errorCode;
                    err.response = response;
                    if (err.code === 'AUTH_SESSION_EXPIRED' || err.code === 'AUTH_SESSION_REQUIRED') {
                        clearSession();
                        showLogin('Tu sesión terminó. Ingresa nuevamente.');
                    }
                    reject(err);
                    return;
                }
                if (!options.cacheBypass && writeAction_(action)) invalidateAfterWrite_(action);
                console.debug(`[GMS PERF] API ${action} ${Math.round(performance.now()-started)} ms`);
                resolve(response.data);
            })
            .withFailureHandler(error => {
                if (!options.silent) setLoading(false);
                const e=new Error((error && error.message) || 'Error de comunicación con el servidor.');e.name=error?.name||'Error';reject(e);
            })
            .api(action, payload, GMSUI.token, req, GMSUI.appVersion);
    });
}
function apiBatchRead(requests, options = {}) {
    const list = (requests || []).map((r, i) => ({ action: r.action, payload: r.payload || {}, ttlMs: r.ttlMs, index: i }));
    if (!list.length) return Promise.resolve([]);
    if(list.length>8)return (async()=>{const out=[];for(let i=0;i<list.length;i+=8)out.push(...await apiBatchRead(list.slice(i,i+8),options));return out;})();
    const results = new Array(list.length);
    const misses = [];
    list.forEach(item => {
        const policy = apiPolicy_(item.action, item.ttlMs);
        const key = apiReadKey_(item.action, item.payload);
        let hit = GMSUI.cache[key] || readPersistedCache_(item.action, item.payload);
        if (hit && Date.now() - hit.at < policy.stale) {
            results[item.index] = hit.data;
            if (Date.now() - hit.at >= policy.fresh) revalidateRead_(item.action, item.payload, {}, key);
        } else misses.push(item);
    });
    if (!misses.length) return Promise.resolve(results);
    if (!options.silent) setLoading(true);
    const batchEpoch=gmsCacheEpoch, batchToken=GMSUI.token;
    const signal=gmsActiveRender?gmsRenderController?.signal:null;
    const batchPayload = misses.map(item => ({
        action: item.action,
        payload: item.payload,
        requestId: requestId('BRD')
    }));
    return new Promise((resolve, reject) => {
        google.script.run.withSignal(signal)
            .withSuccessHandler(batch => {
                if (!options.silent) setLoading(false);
                if(batchToken!==GMSUI.token||signal?.aborted){reject(Object.assign(new Error("Vista reemplazada."),{name:"AbortError"}));return;}
                const rows = Array.isArray(batch) ? batch : [];
                try {
                    if(rows.length!==misses.length)throw new Error("Respuesta incompleta del servidor.");
                    rows.forEach((entry, j) => {
                        const item = misses[j];
                        const response = entry && entry.response;
                        if (!response || response.success !== true) {
                            if (response && (response.errorCode === 'AUTH_SESSION_EXPIRED' || response.errorCode === 'AUTH_SESSION_REQUIRED')) {
                                clearSession();
                                showLogin('Tu sesión terminó. Ingresa nuevamente.');
                            }
                            throw new Error((response && response.message) || `No se pudo cargar ${item.action}.`);
                        }
                        results[item.index] = batchEpoch===gmsCacheEpoch?cacheReadData_(item.action, item.payload, response.data):response.data;
                    });
                    resolve(results);
                } catch (e) { reject(e); }
            })
            .withFailureHandler(error => {
                if (!options.silent) setLoading(false);
                // A failed batch must not fan out into several more server requests.
                const e=new Error(error?.message||'No fue posible cargar el módulo.');e.name=error?.name||'Error';reject(e);
            })
            .gmsBatchRead(batchPayload, GMSUI.token, GMSUI.appVersion);
    });
}
function publicApiCall(action, payload = {}, options = {}) {
    const req = options.requestId || requestId('PUB');
    if (!options.silent)
        setLoading(true);
    return new Promise((resolve, reject) => {
        google.script.run
            .withSuccessHandler(response => {
            if (!options.silent)
                setLoading(false);
            if (!response || response.success !== true) {
                const err = new Error((response && response.message) || 'No fue posible completar la operación.');
                err.code = response && response.errorCode;
                reject(err);
                return;
            }
            resolve(response.data);
        })
            .withFailureHandler(error => {
            if (!options.silent)
                setLoading(false);
            reject(new Error((error && error.message) || 'Error de comunicación.'));
        })
            .publicApi(action, payload, req);
    });
}
function clearSession() {
    GMSUI.token = '';
    GMSUI.bootstrap = null;
    GMSUI.permissions = new Set();
    clearPerformanceCaches_();
    localStorage.removeItem('gms_session_token');
}
function showLogin(message = '') {
    qs('#login-view').classList.remove('is-hidden');
    qs('#app-shell').classList.add('is-hidden');
    qs('#login-message').textContent = message;
    setTimeout(() => qs('#login-username') && qs('#login-username').focus(), 80);
}
function showApp() {
    qs('#login-view').classList.add('is-hidden');
    qs('#app-shell').classList.remove('is-hidden');
}
async function login(username, password) {
    const data = await apiCall('auth.login', { username, password }, { requestId: requestId('LOGIN') });
    GMSUI.token = data.token;
    localStorage.setItem('gms_session_token', data.token);
    if (data.passwordChangeRequired) {
        await forcePasswordChange();
        return;
    }
    await bootstrapApp();
}
async function logout() {
    try {
        if (GMSUI.token)
            await apiCall('auth.logout', {}, { silent: true });
    }
    catch (_) { }
    clearSession();
    showLogin('Sesión cerrada correctamente.');
}
function initialRouteWarmupRequests_(route) {
    const today = toInputDate(new Date());
    const monthStart = `${today.slice(0,7)}-01`;
    const from = typeof gmsColombiaDayStartIso === 'function' ? gmsColombiaDayStartIso(today) : new Date(`${today}T00:00:00`).toISOString();
    const to = typeof gmsColombiaDayEndIso === 'function' ? gmsColombiaDayEndIso(today) : new Date(`${today}T23:59:59`).toISOString();
    const map = {
        dashboard:[{action:'dashboard.get',payload:{},ttlMs:45000}],
        agenda:[
            {action:'bookings.list',payload:{desde:from,hasta:to},ttlMs:10000},
            {action:'services.list',payload:{page:1,pageSize:100},ttlMs:300000},
            {action:'cylinder.list',payload:{},ttlMs:300000}
        ],
        ordenes:[
            {action:'orders.list',payload:{page:1,pageSize:25,search:'',desde:monthStart,hasta:today,estado_pago:'',servicio_id:'',incluir_canceladas:false},ttlMs:15000},
            {action:'services.list',payload:{page:1,pageSize:100},ttlMs:300000}
        ],
        clientes:[{action:'clients.directory',payload:{page:1,pageSize:25,search:''},ttlMs:15000}],
        inventario:[{action:'inventory.list',payload:{page:1,pageSize:25,search:''},ttlMs:15000}],
        gastos:[{action:'expenses.list',payload:{page:1,pageSize:25},ttlMs:10000}],
        cobrar:[{action:'receivables.list',payload:{page:1,pageSize:100},ttlMs:10000}],
        postventa:[{action:'postventa.workspace',payload:{page:1,pageSize:50,search:'',estado:''},ttlMs:10000}]
    };
    return map[route] || [];
}
async function bootstrapApp() {
    if (!GMSUI.token) {
        showLogin();
        return;
    }
    try {
        const initialRoute = location.hash.replace('#/', '') || 'dashboard';
        const data = await apiRead('app.bootstrap',{}, {force:true,silent:true,ttlMs:120000});
        GMSUI.bootstrap = data;
        GMSUI.permissions = new Set(data.permissions || []);
        renderShell();
        showApp();
        await navigate(initialRoute, {}, false);
        scheduleOperationalPrefetch_();
    }
    catch (error) {
        if (error.code !== 'AUTH_SESSION_EXPIRED') {
            clearSession();
            showLogin(error.message);
        }
    }
}

function smartWarmupRequests_() {
    const today = toInputDate(new Date());
    const from = typeof gmsColombiaDayStartIso === 'function' ? gmsColombiaDayStartIso(today) : new Date(`${today}T00:00:00`).toISOString();
    const to = typeof gmsColombiaDayEndIso === 'function' ? gmsColombiaDayEndIso(today) : new Date(`${today}T23:59:59`).toISOString();
    const monthStart = `${today.slice(0,7)}-01`;
    const month = today.slice(0,7);
    return [
        { action:'services.list', payload:{page:1,pageSize:100}, ttlMs:300000 },
        { action:'cylinder.list', payload:{}, ttlMs:300000 },
        { action:'bookings.list', payload:{desde:from,hasta:to}, ttlMs:10000 },
        { action:'orders.list', payload:{page:1,pageSize:25,search:'',desde:monthStart,hasta:today,estado_pago:'',servicio_id:'',incluir_canceladas:false}, ttlMs:15000 },
        { action:'clients.directory', payload:{page:1,pageSize:25,search:''}, ttlMs:15000 },
        { action:'commercial.products.list', payload:{}, ttlMs:15000 },
        { action:'inventory.list', payload:{page:1,pageSize:25,search:''}, ttlMs:15000 },
        { action:'expenses.list', payload:{page:1,pageSize:25}, ttlMs:10000 },
        { action:'receivables.list', payload:{page:1,pageSize:100}, ttlMs:10000 },
        { action:'memberships.list', payload:{page:1,pageSize:100}, ttlMs:30000 },
        { action:'membershipPlans.list', payload:{page:1,pageSize:100}, ttlMs:120000 },
        { action:'alliances.list', payload:{}, ttlMs:30000 },
        { action:'alliances.metrics', payload:{mes:month}, ttlMs:30000 },
        { action:'suppliers.list', payload:{page:1,pageSize:100}, ttlMs:120000 },
        { action:'postventa.workspace', payload:{page:1,pageSize:50,search:'',estado:''}, ttlMs:10000 }
    ];
}
function prefetchRouteData_(route) {
    const today = toInputDate(new Date());
    const monthStart = `${today.slice(0,7)}-01`;
    const month = today.slice(0,7);
    const from = typeof gmsColombiaDayStartIso === 'function' ? gmsColombiaDayStartIso(today) : new Date(`${today}T00:00:00`).toISOString();
    const to = typeof gmsColombiaDayEndIso === 'function' ? gmsColombiaDayEndIso(today) : new Date(`${today}T23:59:59`).toISOString();
    const map = {
        dashboard:[{action:'dashboard.get',payload:{},ttlMs:45000}],
        agenda:[{action:'bookings.list',payload:{desde:from,hasta:to},ttlMs:10000},{action:'services.list',payload:{page:1,pageSize:100},ttlMs:300000}],
        ordenes:[{action:'orders.list',payload:{page:1,pageSize:25,search:'',desde:monthStart,hasta:today,estado_pago:'',servicio_id:'',incluir_canceladas:false},ttlMs:15000},{action:'services.list',payload:{page:1,pageSize:100},ttlMs:300000}],
        servicios:[{action:'services.list',payload:{page:1,pageSize:100},ttlMs:120000},{action:'commercial.products.list',payload:{},ttlMs:15000}],
        clientes:[{action:'clients.directory',payload:{page:1,pageSize:25,search:''},ttlMs:15000}],
        membresias:[{action:'memberships.list',payload:{page:1,pageSize:100},ttlMs:30000},{action:'membershipPlans.list',payload:{page:1,pageSize:100},ttlMs:120000},{action:'alliances.list',payload:{},ttlMs:30000},{action:'alliances.metrics',payload:{mes:month},ttlMs:30000}],
        cobrar:[{action:'receivables.list',payload:{page:1,pageSize:100},ttlMs:10000}],
        gastos:[{action:'expenses.list',payload:{page:1,pageSize:25},ttlMs:10000}],
        inventario:[{action:'inventory.list',payload:{page:1,pageSize:25,search:''},ttlMs:15000}],
        proveedores:[{action:'suppliers.list',payload:{page:1,pageSize:100},ttlMs:120000}],
        analytics:[{action:'analytics.get',payload:{preset:'THIS_MONTH'},ttlMs:60000}],
        postventa:[{action:'postventa.workspace',payload:{page:1,pageSize:50,search:'',estado:''},ttlMs:10000}],
        configuracion:[{action:'config.list',payload:{},ttlMs:120000}]
    };
    const reqs = map[route] || [];
    if (!reqs.length) return Promise.resolve();
    return apiBatchRead(reqs, { silent:true }).catch(()=>{});
}
function prefetchOrderWorkspace_(orderId) {
    if (!orderId) return;
    apiRead('orders.getWorkspace', { orden_id: orderId }, { ttlMs: 8000, silent:true })
        .then(w => {
            const clientId = w && w.cliente && w.cliente.cliente_id;
            if (clientId) apiRead('benefits.clientContext', { cliente_id: clientId }, { ttlMs:15000, silent:true }).catch(()=>{});
        }).catch(()=>{});
}
function prefetchClientProfile_(clientId) {
    if (!clientId) return;
    apiBatchRead([
        { action:'clients.profile', payload:{cliente_id:clientId}, ttlMs:15000 },
        { action:'membershipPlans.list', payload:{page:1,pageSize:100}, ttlMs:120000 }
    ], { silent:true }).catch(()=>{});
}
function scheduleOperationalPrefetch_() {
    // No saturar la conexión serializada con solicitudes especulativas al entrar.
    if (GMS_PERF.warmupStarted) return;
    GMS_PERF.warmupStarted = true;
    // El directorio y las vistas se cargan bajo demanda mediante la caché existente.
}

function renderShell() {
    const b = GMSUI.bootstrap;
    const roleName = (b.role && (b.role.nombre || b.role.codigo)) || 'USUARIO';
    const userName = (b.user && (b.user.nombre_mostrar || b.user.username)) || 'Usuario';
    qs('#user-name').textContent = userName;
    qs('#user-role').textContent = roleName;
    qs('#user-avatar').textContent = userName.charAt(0).toUpperCase();
    qs('#sidebar-sede').textContent = (b.sede && b.sede.nombre) || 'Sede principal';
    qs('#notification-badge').textContent = b.unreadNotifications || 0;
    qs('#notification-badge').classList.toggle('is-hidden', !b.unreadNotifications);
    renderSidebar();
    renderMobileNav();
    renderUserMenu();
}
function renderSidebar() {
    const nav = qs('#sidebar-nav');
    let currentGroup = '';
    let html = '';
    NAV_ITEMS.filter(canRoute).forEach(item => {
        if (item.group !== currentGroup) {
            currentGroup = item.group;
            html += `<div class="nav-group-label">${escapeHtml(currentGroup)}</div>`;
        }
        html += `
      <button class="nav-item" data-route="${item.route}" title="${escapeHtml(item.label)}">
        <span class="nav-item-icon">${item.icon}</span>
        <span>${escapeHtml(item.label)}</span>
      </button>`;
    });
    nav.innerHTML = html;
}
function renderMobileNav() {
    const root = qs('#mobile-bottom-nav');
    root.innerHTML = MOBILE_NAV.map(item => `
    <button class="mobile-nav-item" data-mobile-route="${item.route}">
      <span>${item.icon}</span>
      <span>${escapeHtml(item.label)}</span>
    </button>
  `).join('');
}
function renderUserMenu() {
    const menu = qs('#user-menu');
    const user = GMSUI.bootstrap && GMSUI.bootstrap.user;
    menu.innerHTML = `
    <div class="popover-item" style="cursor:default">
      <span class="user-avatar">${escapeHtml((user && (user.nombre_mostrar || user.username) || 'U').charAt(0).toUpperCase())}</span>
      <span><strong>${escapeHtml(user && (user.nombre_mostrar || user.username) || 'Usuario')}</strong><small>${escapeHtml(user && user.email || '')}</small></span>
    </div>
    <button class="popover-item" data-user-action="password"><span>⌁</span><span><strong>Cambiar contraseña</strong><small>Seguridad de la cuenta</small></span></button>
    <button class="popover-item" data-user-action="logout"><span>⇠</span><span><strong>Cerrar sesión</strong><small>Salir de GMS CONTROL</small></span></button>
  `;
}
function updateActiveNavigation() {
    qsa('[data-route]').forEach(el => el.classList.toggle('is-active', el.dataset.route === GMSUI.route));
    qsa('[data-mobile-route]').forEach(el => {
        const route = el.dataset.mobileRoute;
        const active = route === GMSUI.route || (route === 'more' && !['dashboard', 'agenda', 'ordenes', 'clientes'].includes(GMSUI.route));
        el.classList.toggle('is-active', active);
    });
}
function routeTitle(route) {
    const item = NAV_ITEMS.find(x => x.route === route);
    return item ? item.label : 'GMS CONTROL';
}
async function navigate(route, params = {}, pushHash = true) {
    if (route === 'more') { openMoreMenu(); return; }
    const item = NAV_ITEMS.find(x => x.route === route);
    if (item && !canRoute(item)) {
        toast('No tienes permiso para acceder a este módulo.', 'error');
        route = 'dashboard';
    }
    if (typeof GMSViews[route] !== 'function') route = 'dashboard';

    params={...(params||{})};
    gmsRenderController?.abort();
    GMSReadCache.inflight.clear(); GMSReadCache.revalidate.clear();
    const seq=++gmsNavSeq; const sameRoute=GMSUI.route===route;
    if(!sameRoute&&!gmsActiveRender)cacheCurrentRouteDom_();
    GMSUI.route = route;
    GMSUI.routeParams = params || {};
    const nextKey = routeKey_(route, params || {});
    GMSUI.currentRouteKey = nextKey;

    if (pushHash) history.replaceState(null, '', `#/${route}`);
    qs('#page-title').textContent = routeTitle(route);
    qs('#page-kicker').textContent = (GMSUI.bootstrap && GMSUI.bootstrap.config && GMSUI.bootstrap.config.businessName) || 'GARAJE MOTO SPA';
    updateActiveNavigation();
    closeMobileMenu();
    closePopovers();

    const main = qs('#main-content');
    let restored = (sameRoute||route==='postventa'||GMSUI.dirtyRoutes.has(route)) ? { restored:false, age:Number.POSITIVE_INFINITY, preservedEvents:false } : restoreRouteDom_(nextKey);
    if (GMSUI.dirtyRoutes.has(route)) {
        GMSUI.routeCache.delete(nextKey);
        try { sessionStorage.removeItem(routeStorageKey_(nextKey)); } catch (_) {}
    }
    if (!restored.restored && (!sameRoute||!main.firstChild)) {
        main.innerHTML = renderPageSkeleton();
        main.scrollTop = 0;
    }

    main.setAttribute('aria-busy','true');
    main.classList.add('gms-route-pending');
    const render = async () => {
        if(seq!==gmsNavSeq||!GMSUI.token)return;
        gmsActiveRender=seq;
        const controller=new AbortController();gmsRenderController=controller;
        const started = performance.now();
        try {
            await GMSViews[route](params || {});
            if(seq===gmsNavSeq)GMSUI.dirtyRoutes.delete(route);
            console.debug(`[GMS PERF] Ruta ${route} lista en ${Math.round(performance.now()-started)} ms${restored.restored ? ' (vista inmediata restaurada)' : ''}`);
        } catch (error) {
            if(seq!==gmsNavSeq)return;
            if (!restored.restored && (!sameRoute||main.querySelector('.skeleton')||!main.firstChild)) main.innerHTML = errorState(error.message);
            toast(error.message, 'error');
        } finally {gmsActiveRender=0;if(gmsRenderController===controller)gmsRenderController=null;if(seq===gmsNavSeq){main.removeAttribute('aria-busy');main.classList.remove('gms-route-pending');}}
    };

    // Si ya había una vista real, el clic responde de inmediato y la actualización
    // ocurre sin volver a dejar al usuario mirando un esqueleto.
    if (restored.restored) {
        if (restored.age < GMS_PERF.domFreshMs && restored.preservedEvents) {main.removeAttribute('aria-busy');main.classList.remove('gms-route-pending');return;}
        gmsRenderQueue=gmsRenderQueue.then(render,render);
        return;
    }
    gmsRenderQueue=gmsRenderQueue.then(render,render);
    await gmsRenderQueue;
}
function setPageContent(html) {
    if(gmsActiveRender&&gmsActiveRender!==gmsNavSeq)throw Error('Vista reemplazada');
    const main = qs('#main-content');
    main.innerHTML = html;
    if(!document.activeElement?.matches?.('input,textarea,select'))main.focus({ preventScroll: true });
    if (GMSUI.currentRouteKey) storeRouteHtml_(GMSUI.currentRouteKey, html);
}
function renderPageSkeleton() {
    return `
    <div class="grid" style="gap:18px">
      <div class="gms-route-loading" role="status">Cargando módulo…</div>
      <div class="skeleton" style="height:58px"></div>
      <div class="kpi-grid">${Array.from({ length: 4 }, () => '<div class="skeleton" style="height:116px"></div>').join('')}</div>
      <div class="skeleton" style="height:330px"></div>
    </div>`;
}
function errorState(message) {
    return `<div class="card empty-state"><strong>No pudimos cargar este módulo</strong><span>${escapeHtml(message || 'Intenta nuevamente.')}</span><div style="margin-top:16px"><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(navigate(GMSUI.route,GMSUI.routeParams||{},false)))">Reintentar</button></div></div>`;
}
function emptyState(title, text = '') {
    return `<div class="empty-state"><strong>${escapeHtml(title)}</strong>${text ? `<span>${escapeHtml(text)}</span>` : ''}</div>`;
}
function toast(message, type = 'info', title = '') {
    const root = qs('#toast-root');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<strong>${escapeHtml(title || (type === 'error' ? 'Revisa esta acción' : type === 'success' ? 'Listo' : 'GMS CONTROL'))}</strong><span>${escapeHtml(message)}</span>`;
    root.appendChild(el);
    setTimeout(() => el.remove(), 4400);
}
function statusBadge(status) {
    const s = String(status || 'SIN_ESTADO').toUpperCase();
    let cls = 'badge-muted';
    if (['ACTIVO', 'ACTIVA', 'APROBADO', 'PAGADO', 'COMPLETADA', 'COMPLETADO', 'ENTREGADA', 'CONFIRMADA', 'ABIERTA'].includes(s))
        cls = 'badge-green';
    else if (['CANCELADA', 'CANCELADO', 'ANULADA', 'ANULADO', 'VENCIDA', 'BLOQUEADO', 'REQUIERE_CORRECCION'].includes(s))
        cls = 'badge-red';
    else if (['EN_PROCESO', 'LLEGO', 'LISTA_ENTREGA', 'PARCIAL', 'PROXIMA_VENCER', 'CONFIRMADO'].includes(s))
        cls = 'badge-blue';
    else if (['PENDIENTE', 'EN_ESPERA', 'ABIERTA'].includes(s))
        cls = 'badge-yellow';
    return `<span class="badge ${cls}">${escapeHtml(s.replace(/_/g, ' '))}</span>`;
}
function pageHeader(title, description, actions = '') {
    return `
    <div class="page-head">
      <div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description || '')}</p></div>
      <div class="page-actions">${actions}</div>
    </div>`;
}
function pagination(meta, onPageFnName) {
    const page = Number(meta.page || 1);
    const totalPages = Math.max(1, Number(meta.totalPages || 1));
    const total = Number(meta.total || 0);
    return `
    <div class="pagination">
      <span>${formatNumber(total)} registro${total === 1 ? '' : 's'} · Página ${page} de ${totalPages}</span>
      <div class="pagination-actions">
        <button class="btn btn-sm" ${page <= 1 ? 'disabled' : ''} onclick="return GMSBusy.run(this,event,()=>(${onPageFnName}(${page - 1})))">Anterior</button>
        <button class="btn btn-sm" ${page >= totalPages ? 'disabled' : ''} onclick="return GMSBusy.run(this,event,()=>(${onPageFnName}(${page + 1})))">Siguiente</button>
      </div>
    </div>`;
}
function renderTable(columns, rows, options = {}) {
    if (!rows || !rows.length)
        return emptyState(options.emptyTitle || 'No hay registros', options.emptyText || '');
    const head = columns.map(c => `<th>${escapeHtml(c.label)}</th>`).join('');
    const body = rows.map(row => `
    <tr>
      ${columns.map(c => {
        const content = c.render ? c.render(row[c.key], row) : escapeHtml(row[c.key] == null ? '—' : row[c.key]);
        return `<td data-label="${escapeHtml(c.label)}" class="${c.className || ''}">${content}</td>`;
    }).join('')}
    </tr>`).join('');
    return `<div class="table-wrap"><table class="${options.mobileCards === false ? '' : 'mobile-cards'}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function openModal(options) {
    const root = qs('#modal-root');
    const size = options.size ? `modal-${options.size}` : '';
    root.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop>
      <section class="modal ${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-head">
          <div><h3 id="modal-title">${escapeHtml(options.title || 'GMS CONTROL')}</h3>${options.subtitle ? `<p>${escapeHtml(options.subtitle)}</p>` : ''}</div>
          <button class="icon-btn" type="button" data-close-modal aria-label="Cerrar">×</button>
        </div>
        <div class="modal-body">${options.body || ''}</div>
        ${options.footer === false ? '' : `<div class="modal-foot">${options.footer || '<button class="btn" data-close-modal>Cerrar</button>'}</div>`}
      </section>
    </div>`;
    qsa('[data-close-modal]', root).forEach(btn => btn.addEventListener('click', GMSBusy.handler(closeModal)));
    qs('[data-modal-backdrop]', root).addEventListener('click', GMSBusy.handler(event => {
        if (event.target.matches('[data-modal-backdrop]') && options.closeOnBackdrop !== false)
            closeModal();
    }));
    setTimeout(() => {
        const focusable = qs('input,select,textarea,button', root);
        if (focusable)
            focusable.focus();
    }, 50);
}
function closeModal() {
    qs('#modal-root').innerHTML = '';
}
function fieldHtml(field, value = '') {
    const name = field.name;
    const id = `fld-${name}-${Math.random().toString(36).slice(2, 6)}`;
    const required = field.required ? 'required' : '';
    const span = field.span === 2 ? 'span-2' : '';
    const safeValue = value == null ? '' : value;
    if (field.type === 'checkbox') {
        return `<label class="checkbox-field ${span}"><input id="${id}" name="${name}" type="checkbox" ${safeValue ? 'checked' : ''}><span>${escapeHtml(field.label)}</span></label>`;
    }
    let control = '';
    if (field.type === 'select') {
        const options = (field.options || []).map(opt => {
            const val = typeof opt === 'object' ? opt.value : opt;
            const label = typeof opt === 'object' ? opt.label : opt;
            return `<option value="${escapeHtml(val)}" ${String(val) === String(safeValue) ? 'selected' : ''}>${escapeHtml(label)}</option>`;
        }).join('');
        control = `<select id="${id}" name="${name}" ${required}><option value="">${escapeHtml(field.placeholder || 'Seleccionar')}</option>${options}</select>`;
    }
    else if (field.type === 'textarea') {
        control = `<textarea id="${id}" name="${name}" ${required} placeholder="${escapeHtml(field.placeholder || '')}">${escapeHtml(safeValue)}</textarea>`;
    }
    else {
        const type = field.type || 'text';
        const val = type === 'date' ? (safeValue ? toInputDate(safeValue) : '') : type === 'datetime-local' ? (safeValue ? toInputDateTime(safeValue) : '') : safeValue;
        control = `<input id="${id}" name="${name}" type="${type}" value="${escapeHtml(val)}" ${required} ${field.min != null ? `min="${field.min}"` : ''} ${field.max != null ? `max="${field.max}"` : ''} ${field.step != null ? `step="${field.step}"` : ''} placeholder="${escapeHtml(field.placeholder || '')}">`;
    }
    return `<label class="field ${span}"><span>${escapeHtml(field.label)}</span>${control}${field.help ? `<small style="color:var(--muted)">${escapeHtml(field.help)}</small>` : ''}</label>`;
}
const GMS_CO_OFFSET = '-05:00';
function gmsColombiaDateOnlyIso(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text}T12:00:00${GMS_CO_OFFSET}`;
    return text;
}
function gmsColombiaDateTimeIso(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text}T12:00:00${GMS_CO_OFFSET}`;
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return `${text}:00${GMS_CO_OFFSET}`;
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(text)) return `${text}${GMS_CO_OFFSET}`;
    return text;
}
function gmsColombiaDayStartIso(dateText) {
    const text = String(dateText || '').slice(0, 10);
    return `${text}T00:00:00${GMS_CO_OFFSET}`;
}
function gmsColombiaDayEndIso(dateText) {
    const text = String(dateText || '').slice(0, 10);
    return `${text}T23:59:59.999${GMS_CO_OFFSET}`;
}
function gmsShiftDateOnly(dateText, deltaDays) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateText || ''));
    if (!match) return toInputDate(new Date());
    const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + Number(deltaDays || 0), 17, 0, 0));
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: GMS_DISPLAY_TIMEZONE,
        year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(d);
}
function readForm(form) {
    const out = {};
    new FormData(form).forEach((value, key) => { out[key] = value; });
    qsa('input[type="checkbox"]', form).forEach(input => { out[input.name] = input.checked; });
    qsa('input[type="number"]', form).forEach(input => {
        if (input.value !== '')
            out[input.name] = Number(input.value);
    });
    // Las fechas de calendario se envían con zona horaria explícita de Colombia.
    // Evita que 2026-09-13 sea interpretado como 2026-09-13T00:00Z y termine
    // mostrándose/guardándose como 12 de septiembre en America/Bogota.
    qsa('input[type="date"]', form).forEach(input => {
        if (input.name && input.value) out[input.name] = gmsColombiaDateOnlyIso(input.value);
    });
    qsa('input[type="datetime-local"]', form).forEach(input => {
        if (input.name && input.value) out[input.name] = gmsColombiaDateTimeIso(input.value);
    });
    return out;
}
function openFormModal({ title, subtitle, fields, values = {}, submitLabel = 'Guardar', size = '', onSubmit }) {
    const formId = `form-${Date.now()}`;
    openModal({
        title,
        subtitle,
        size,
        body: `<form id="${formId}" class="form-grid">${fields.map(f => fieldHtml(f, values[f.name])).join('')}</form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">${escapeHtml(submitLabel)}</button>`,
        closeOnBackdrop: false
    });
    const form = qs(`#${formId}`);
    form.addEventListener('submit', GMSBusy.handler(async (event) => {
        event.preventDefault();
        const button = qs(`[form="${formId}"]`);
        button.disabled = true;
        try {
            await onSubmit(readForm(form), form);
        }
        catch (error) {
            toast(error.message, 'error');
        } finally {
            button.disabled = false;
        }
    }));
}
function confirmDialog({ title = 'Confirmar acción', message, confirmLabel = 'Confirmar', danger = false }) {
    return new Promise(resolve => {
        openModal({
            title,
            body: `<p style="color:var(--muted);line-height:1.6;margin:0">${escapeHtml(message)}</p>`,
            footer: `<button class="btn" data-confirm-no>Cancelar</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm-yes>${escapeHtml(confirmLabel)}</button>`,
            closeOnBackdrop: false
        });
        qs('[data-confirm-no]').addEventListener('click', GMSBusy.handler(() => { closeModal(); resolve(false); }));
        qs('[data-confirm-yes]').addEventListener('click', GMSBusy.handler(() => { closeModal(); resolve(true); }));
    });
}
function drawLineChart(canvas, data, xKey, yKey, options = {}) {
    if (!canvas)
        return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(320, rect.width * dpr);
    canvas.height = Math.max(220, rect.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;
    const pad = { l: 42, r: 12, t: 18, b: 34 };
    ctx.clearRect(0, 0, width, height);
    const rows = (data || []).slice(-14);
    if (!rows.length) {
        ctx.fillStyle = '#7f888f';
        ctx.font = '12px sans-serif';
        ctx.fillText('Aún no hay datos suficientes', 18, 34);
        return;
    }
    const vals = rows.map(x => Number(x[yKey] || 0));
    const max = Math.max(...vals, 1);
    const min = Math.min(...vals, 0);
    const span = Math.max(1, max - min);
    const xStep = rows.length > 1 ? (width - pad.l - pad.r) / (rows.length - 1) : 0;
    const y = v => pad.t + (height - pad.t - pad.b) * (1 - (v - min) / span);
    ctx.strokeStyle = '#2b3036';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
        const yy = pad.t + i * (height - pad.t - pad.b) / 3;
        ctx.beginPath();
        ctx.moveTo(pad.l, yy);
        ctx.lineTo(width - pad.r, yy);
        ctx.stroke();
    }
    ctx.strokeStyle = '#ffd400';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    rows.forEach((row, i) => {
        const xx = pad.l + i * xStep;
        const yy = y(Number(row[yKey] || 0));
        if (i === 0)
            ctx.moveTo(xx, yy);
        else
            ctx.lineTo(xx, yy);
    });
    ctx.stroke();
    rows.forEach((row, i) => {
        const xx = pad.l + i * xStep;
        const yy = y(Number(row[yKey] || 0));
        ctx.fillStyle = '#ffd400';
        ctx.beginPath();
        ctx.arc(xx, yy, 3, 0, Math.PI * 2);
        ctx.fill();
    });
    ctx.fillStyle = '#7f888f';
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'center';
    const labelRows = rows.length > 7 ? rows.filter((_, i) => i % 2 === 0) : rows;
    labelRows.forEach(row => {
        const i = rows.indexOf(row);
        const d = parseDateSafe(row[xKey]);
        const label = d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}` : String(row[xKey]).slice(0, 5);
        ctx.fillText(label, pad.l + i * xStep, height - 10);
    });
}
function drawBarChart(canvas, data, labelKey, valueKey) {
    if (!canvas)
        return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(320, rect.width * dpr);
    canvas.height = Math.max(220, rect.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;
    ctx.clearRect(0, 0, width, height);
    const rows = (data || []).slice(0, 8);
    if (!rows.length) {
        ctx.fillStyle = '#7f888f';
        ctx.font = '12px sans-serif';
        ctx.fillText('Aún no hay datos suficientes', 18, 34);
        return;
    }
    const max = Math.max(...rows.map(x => Number(x[valueKey] || 0)), 1);
    const left = 110, right = 20, top = 18, rowH = (height - top - 20) / rows.length;
    rows.forEach((row, i) => {
        const yy = top + i * rowH;
        const val = Number(row[valueKey] || 0);
        ctx.fillStyle = '#8e979e';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(String(row[labelKey] || '').slice(0, 16), left - 9, yy + 12);
        ctx.fillStyle = '#24292e';
        ctx.fillRect(left, yy, Math.max(1, width - left - right), 14);
        ctx.fillStyle = '#ffd400';
        ctx.fillRect(left, yy, Math.max(2, (width - left - right) * (val / max)), 14);
    });
}
function fileToCompressedBase64(file, maxDimension = 1600, quality = 0.78) {
    return new Promise((resolve, reject) => {
        if (!file || !file.type || !file.type.startsWith('image/')) {
            reject(new Error('Selecciona una imagen válida.'));
            return;
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('No pudimos leer la fotografía.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('No pudimos procesar la fotografía.'));
            img.onload = () => {
                let width = img.width;
                let height = img.height;
                const scale = Math.min(1, maxDimension / Math.max(width, height));
                width = Math.max(1, Math.round(width * scale));
                height = Math.max(1, Math.round(height * scale));
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                const mimeType = file.type === 'image/png' ? 'image/jpeg' : (file.type === 'image/webp' ? 'image/webp' : 'image/jpeg');
                const dataUrl = canvas.toDataURL(mimeType, quality);
                resolve({
                    base64: dataUrl,
                    mimeType,
                    fileName: (file.name || 'foto').replace(/\.[^.]+$/, '') + (mimeType === 'image/webp' ? '.webp' : '.jpg')
                });
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}
async function uploadOrderPhoto(orderId, category, file) {
    const prepared = await fileToCompressedBase64(file);
    return apiCall('files.upload', {
        entidad_tipo: 'ORDEN',
        entidad_id: orderId,
        categoria: category,
        base64: prepared.base64,
        mimeType: prepared.mimeType,
        fileName: prepared.fileName
    }, { requestId: requestId('FILE') });
}
async function loadOrderPhotoThumbs(orderId, category, rootSelector) {
    const root = qs(rootSelector);
    if (!root)
        return;
    try {
        const rows = await apiRead('files.list', { entidad_tipo: 'ORDEN', entidad_id: orderId }, { silent: true });
        const filtered = (rows || []).filter(x => !category || x.categoria === category);
        if (!filtered.length) {
            root.innerHTML = '<div class="row-secondary">Aún no hay fotografías.</div>';
            return;
        }
        const thumbs = await Promise.all(filtered.slice(-8).map(async (a) => {
            try {
                const data = await apiRead('files.get', { adjunto_id: a.adjunto_id }, { silent: true });
                return `<img alt="Evidencia" src="data:${escapeHtml(data.mime_type)};base64,${data.base64}" style="width:88px;height:72px;object-fit:cover;border-radius:9px;border:1px solid var(--line)">`;
            }
            catch (_) {
                return '';
            }
        }));
        root.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap">${thumbs.join('')}</div>`;
    }
    catch (_) {
        root.innerHTML = '<div class="row-secondary">No fue posible cargar las fotografías.</div>';
    }
}
async function forcePasswordChange() {
    openFormModal({
        title: 'Crea tu nueva contraseña',
        subtitle: 'La contraseña temporal debe cambiarse antes de continuar.',
        fields: [
            { name: 'newPassword', label: 'Nueva contraseña', type: 'password', required: true, span: 2, help: 'Mínimo 8 caracteres.' },
            { name: 'confirmPassword', label: 'Confirmar contraseña', type: 'password', required: true, span: 2 }
        ],
        submitLabel: 'Cambiar contraseña',
        onSubmit: async (data) => {
            if (data.newPassword !== data.confirmPassword)
                throw new Error('Las contraseñas no coinciden.');
            await apiCall('auth.changePassword', { newPassword: data.newPassword });
            closeModal();
            clearSession();
            showLogin('Contraseña actualizada. Ingresa nuevamente con tu nueva contraseña.');
            toast('Contraseña actualizada correctamente.', 'success');
        }
    });
}
function openChangePassword() {
    openFormModal({
        title: 'Cambiar contraseña',
        fields: [
            { name: 'newPassword', label: 'Nueva contraseña', type: 'password', required: true, span: 2 },
            { name: 'confirmPassword', label: 'Confirmar contraseña', type: 'password', required: true, span: 2 }
        ],
        submitLabel: 'Actualizar',
        onSubmit: async (data) => {
            if (data.newPassword !== data.confirmPassword)
                throw new Error('Las contraseñas no coinciden.');
            await apiCall('auth.changePassword', { newPassword: data.newPassword });
            closeModal();
            clearSession();
            showLogin('Contraseña actualizada. Debes iniciar sesión nuevamente.');
        }
    });
}
function closePopovers() {
    qs('#user-menu').classList.add('is-hidden');
    qs('#notification-panel').classList.add('is-hidden');
    qs('#search-results').classList.add('is-hidden');
}
function toggleMobileMenu() {
    qs('#app-shell').classList.toggle('mobile-menu-open');
}
function closeMobileMenu() {
    qs('#app-shell').classList.remove('mobile-menu-open');
}
function openMoreMenu() {
    const items = NAV_ITEMS.filter(canRoute).filter(x => !['dashboard', 'agenda', 'ordenes', 'clientes'].includes(x.route));
    openModal({
        title: 'Más módulos',
        body: `<div class="grid grid-2">${items.map(item => `<button class="quick-action" data-more-route="${item.route}"><strong>${item.icon} ${escapeHtml(item.label)}</strong><small>${escapeHtml(item.group)}</small></button>`).join('')}</div>`,
        footer: false
    });
    qsa('[data-more-route]').forEach(btn => btn.addEventListener('click', GMSBusy.handler(() => { closeModal(); navigate(btn.dataset.moreRoute); })));
}
async function loadNotificationsPanel() {
    try {
        const data = await apiRead('notifications.list', { page: 1, pageSize: 20 }, { ttlMs: 5000, silent: true });
        const panel = qs('#notification-panel');
        panel.innerHTML = (data.items || []).length ? (data.items || []).map(n => `
      <button class="popover-item" data-notification-id="${escapeHtml(n.notificacion_id)}">
        <span>${n.prioridad === 'ALTA' ? '!' : '•'}</span>
        <span><strong>${escapeHtml(n.titulo || n.tipo)}</strong><small>${escapeHtml(n.mensaje || '')}<br>${formatDate(n.generada_at || n.created_at, true)}</small></span>
      </button>`).join('') : `<div class="empty-state"><strong>Sin notificaciones</strong><span>Todo está al día.</span></div>`;
        panel.classList.remove('is-hidden');
        qsa('[data-notification-id]', panel).forEach(btn => btn.addEventListener('click', GMSBusy.handler(async () => {
            await apiCall('notifications.read', { notificacion_id: btn.dataset.notificationId }, { silent: true });
            btn.remove();
        })));
    }
    catch (error) {
        toast(error.message, 'error');
    }
}
const runGlobalSearch = debounce(async (value) => {
    const query = String(value || '').trim();
    const root = qs('#search-results');
    if (query.length < 2) {
        root.classList.add('is-hidden');
        return;
    }
    try {
        const data = await apiRead('search.global', { q: query }, { ttlMs: 2000, silent: true });
        const rows = Array.isArray(data) ? data : (data.items || []);
        if (!rows.length) {
            root.innerHTML = `<div class="empty-state"><strong>Sin coincidencias</strong><span>Prueba con nombre, placa, teléfono o número de orden.</span></div>`;
        }
        else {
            const groups = {};
            rows.forEach(r => { const g = r.entidad_tipo || r.tipo || 'RESULTADOS'; (groups[g] ||= []).push(r); });
            root.innerHTML = Object.keys(groups).map(group => `
        <div class="search-result-group"><div class="search-result-title">${escapeHtml(group)}</div>
          ${groups[group].map(r => `<button class="search-result" data-search-type="${escapeHtml(r.entidad_tipo || r.tipo || '')}" data-search-id="${escapeHtml(r.entidad_id || r.id || '')}"><strong>${escapeHtml(r.texto_principal || r.nombre || r.entidad_id || '')}</strong><small>${escapeHtml(r.texto_secundario || '')}</small></button>`).join('')}
        </div>`).join('');
        }
        root.classList.remove('is-hidden');
    }
    catch (_) {
        root.classList.add('is-hidden');
    }
}, 260);
function bindGlobalEvents() {
    // V4: no speculative requests on hover; load only the selected module.
    qs('#login-form').addEventListener('submit', GMSBusy.handler(async (event) => {
        event.preventDefault();
        const button = event.currentTarget.querySelector('button[type="submit"]');
        const username = qs('#login-username').value;
        const password = qs('#login-password').value;
        button.disabled = true;
        qs('#login-message').textContent = '';
        try {
            await login(username, password);
            qs('#login-password').value = '';
        }
        catch (error) {
            qs('#login-message').textContent = error.message;
        }
        finally {
            button.disabled = false;
        }
    }));
    document.addEventListener('click', event => {
        const routeButton = event.target.closest('[data-route]');
        if (routeButton) {
            navigate(routeButton.dataset.route);
            return;
        }
        const mobileRoute = event.target.closest('[data-mobile-route]');
        if (mobileRoute) {
            navigate(mobileRoute.dataset.mobileRoute);
            return;
        }
        const toggle = event.target.closest('[data-toggle-password]');
        if (toggle) {
            const input = qs(`#${toggle.dataset.togglePassword}`);
            input.type = input.type === 'password' ? 'text' : 'password';
            return;
        }
        const userAction = event.target.closest('[data-user-action]');
        if (userAction) {
            if (userAction.dataset.userAction === 'logout')
                logout();
            if (userAction.dataset.userAction === 'password')
                openChangePassword();
        }
    });
    qs('#sidebar-collapse').addEventListener('click', GMSBusy.handler(() => qs('#app-shell').classList.toggle('sidebar-compact')));
    qs('#mobile-menu-btn').addEventListener('click', GMSBusy.handler(toggleMobileMenu));
    qs('#user-menu-btn').addEventListener('click', GMSBusy.handler(event => {
        event.stopPropagation();
        qs('#notification-panel').classList.add('is-hidden');
        qs('#user-menu').classList.toggle('is-hidden');
    }));
    qs('#notification-btn').addEventListener('click', GMSBusy.handler(event => {
        event.stopPropagation();
        qs('#user-menu').classList.add('is-hidden');
        if (qs('#notification-panel').classList.contains('is-hidden'))
            return loadNotificationsPanel();
        else
            qs('#notification-panel').classList.add('is-hidden');
    }));
    qs('#global-search-input').addEventListener('input', event => runGlobalSearch(event.target.value));
    qs('.global-search-wrap').addEventListener('click', GMSBusy.handler(() => {
        if (window.innerWidth <= 820) {
            const value = prompt('Buscar cliente, placa, documento u orden:');
            if (value) {
                qs('#global-search-input').value = value;
                runGlobalSearch(value);
            }
        }
    }));
    document.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            qs('#global-search-input').focus();
        }
        if (event.key === 'Escape') {
            closePopovers();
            closeModal();
        }
    });
    document.addEventListener('click', event => {
        if (!event.target.closest('.popover') && !event.target.closest('#user-menu-btn') && !event.target.closest('#notification-btn')) {
            qs('#user-menu').classList.add('is-hidden');
            qs('#notification-panel').classList.add('is-hidden');
        }
        if (!event.target.closest('#search-results') && !event.target.closest('.global-search-wrap'))
            qs('#search-results').classList.add('is-hidden');
    });
    window.addEventListener('hashchange', () => {
        const route = location.hash.replace('#/', '') || 'dashboard';
        if (route !== GMSUI.route)
            navigate(route, {}, false);
    });
}

/* =========================================================
 * R22 · RESERVA PRIVADA PARA CLIENTES
 * ======================================================= */
const GMSPublicReservation = {
    token: '',
    data: null,
    selectedSlot: '',
    countdownTimer: null
};

function publicReservationServerCall_(method, args = []) {
    return new Promise((resolve, reject) => {
        const runner = google.script.run
            .withSuccessHandler(value => {
                // Una respuesta null no es válida para ninguna operación del enlace privado.
                // La tratamos como error controlado para no mostrar fallos internos de JavaScript.
                if (value === null || value === undefined) {
                    reject(new Error('No fue posible cargar los datos de esta reserva. Genera un enlace nuevo e inténtalo otra vez.'));
                    return;
                }
                resolve(value);
            })
            .withFailureHandler(error => reject(new Error((error && error.message) || 'No fue posible completar la operación.')));
        if (method === 'load') runner.gmsPublicReservationLoad(args[0]);
        else if (method === 'availability') runner.gmsPublicReservationAvailability(args[0], args[1]);
        else if (method === 'confirm') runner.gmsPublicReservationConfirm(args[0], args[1], args[2] || '');
        else reject(new Error('Operación pública no reconocida.'));
    });
}

function publicReservationMoney_(value) {
    return gmsIntl_('money','COP',()=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0})).format(Number(value||0));
}

function publicReservationEscapeAttr_(value) {
    return escapeHtml(String(value == null ? '' : value));
}

function publicReservationInstallStyles_() {
    if (qs('#gms-public-reservation-styles')) return;
    const style = document.createElement('style');
    style.id = 'gms-public-reservation-styles';
    style.textContent = `
      :root{--gms-yellow:#ffd400;--gms-bg:#0c0d0f;--gms-card:#15171a;--gms-card2:#1b1e22;--gms-line:#2b2f35;--gms-text:#f5f6f7;--gms-muted:#a4a9b0;}
      body.gms-public-booking{margin:0;background:radial-gradient(circle at top,#24272b 0,#0c0d0f 42%,#090a0c 100%);color:var(--gms-text);font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;min-height:100vh;}
      .gms-pub-wrap{max-width:720px;margin:0 auto;padding:24px 16px 52px;box-sizing:border-box;}
      .gms-pub-brand{display:flex;align-items:center;gap:14px;margin:4px 0 22px;}
      .gms-pub-logo{width:54px;height:54px;border-radius:16px;background:var(--gms-yellow);color:#08090a;display:grid;place-items:center;font-size:18px;font-weight:950;letter-spacing:-1px;box-shadow:0 12px 28px rgba(255,212,0,.16);}
      .gms-pub-brand h1{font-size:18px;line-height:1.05;margin:0;font-weight:900;letter-spacing:.04em;}.gms-pub-brand p{margin:5px 0 0;color:var(--gms-muted);font-size:13px;}
      .gms-pub-badge{margin-left:auto;border:1px solid #4b4f55;background:#17191c;border-radius:999px;padding:7px 10px;font-size:11px;font-weight:800;color:#d9dce0;white-space:nowrap;}
      .gms-pub-hero{background:linear-gradient(145deg,#17191c,#101214);border:1px solid var(--gms-line);border-radius:24px;padding:22px;box-shadow:0 22px 60px rgba(0,0,0,.28);}
      .gms-pub-eyebrow{font-size:11px;font-weight:900;letter-spacing:.14em;color:var(--gms-yellow);text-transform:uppercase;margin-bottom:8px;}.gms-pub-hero h2{font-size:26px;line-height:1.08;margin:0 0 8px;}.gms-pub-hero>p{color:var(--gms-muted);margin:0;line-height:1.5;}
      .gms-pub-countdown{margin-top:16px;display:flex;align-items:center;gap:8px;font-size:13px;color:#d7dade;background:#101214;border:1px solid #30343a;border-radius:12px;padding:10px 12px;}.gms-pub-countdown strong{color:var(--gms-yellow);}
      .gms-pub-section{margin-top:16px;background:var(--gms-card);border:1px solid var(--gms-line);border-radius:20px;padding:18px;}.gms-pub-section h3{font-size:15px;margin:0 0 12px;}.gms-pub-service{padding:14px;border:1px solid #30343a;border-radius:15px;background:#111316;margin-top:10px;}.gms-pub-service:first-of-type{margin-top:0;}.gms-pub-service-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;}.gms-pub-service strong{font-size:16px;}.gms-pub-service small{display:block;color:var(--gms-muted);margin-top:5px;line-height:1.4;}.gms-pub-price{font-weight:900;white-space:nowrap;color:var(--gms-yellow);}
      .gms-pub-total{display:flex;justify-content:space-between;gap:12px;border-top:1px solid var(--gms-line);margin-top:14px;padding-top:14px;}.gms-pub-total span{color:var(--gms-muted);}.gms-pub-total strong{font-size:20px;}
      .gms-pub-moto{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:center;}.gms-pub-moto p{margin:4px 0 0;color:var(--gms-muted);font-size:13px;}.gms-pub-moto-icon{width:44px;height:44px;border-radius:13px;background:#22262b;display:grid;place-items:center;font-size:22px;}
      .gms-pub-field{display:grid;gap:7px;margin-top:12px;}.gms-pub-field span{font-size:12px;font-weight:800;color:#d9dce0;}.gms-pub-field input,.gms-pub-field textarea{width:100%;box-sizing:border-box;background:#0f1113;border:1px solid #34383e;color:#fff;border-radius:12px;padding:13px 14px;font:inherit;outline:none;}.gms-pub-field input:focus,.gms-pub-field textarea:focus{border-color:var(--gms-yellow);box-shadow:0 0 0 3px rgba(255,212,0,.09);}.gms-pub-field textarea{min-height:82px;resize:vertical;}
      .gms-pub-slots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin-top:14px;}.gms-pub-slot{border:1px solid #363a40;background:#111316;color:#f6f7f8;border-radius:13px;padding:12px 8px;font-weight:850;cursor:pointer;}.gms-pub-slot small{display:block;color:var(--gms-muted);font-weight:600;margin-top:3px;}.gms-pub-slot:hover{border-color:#6b7078}.gms-pub-slot.is-selected{background:var(--gms-yellow);color:#090a0b;border-color:var(--gms-yellow);}.gms-pub-slot.is-selected small{color:#292500;}
      .gms-pub-empty{color:var(--gms-muted);font-size:13px;padding:16px 4px;text-align:center;line-height:1.5;}.gms-pub-action{width:100%;margin-top:16px;border:0;border-radius:15px;padding:15px 18px;background:var(--gms-yellow);color:#08090a;font-weight:950;font-size:15px;cursor:pointer;}.gms-pub-action:disabled{opacity:.35;cursor:not-allowed;}.gms-pub-secondary{width:100%;margin-top:10px;border:1px solid #3b3f45;border-radius:13px;padding:12px;background:#15171a;color:#fff;font-weight:800;cursor:pointer;}
      .gms-pub-error{max-width:560px;margin:80px auto;padding:28px;background:#17191c;border:1px solid #383c42;border-radius:22px;text-align:center;}.gms-pub-error .mark{width:52px;height:52px;border-radius:16px;background:#2a2020;color:#ff8a8a;display:grid;place-items:center;margin:0 auto 14px;font-size:24px;}.gms-pub-error h2{margin:0 0 8px}.gms-pub-error p{color:var(--gms-muted);line-height:1.55;margin:0;}
      .gms-pub-success{max-width:620px;margin:0 auto;}.gms-ticket{position:relative;overflow:hidden;background:linear-gradient(145deg,#1b1e22,#101214);border:1px solid #34383e;border-radius:26px;padding:24px;box-shadow:0 25px 70px rgba(0,0,0,.35);}.gms-ticket:before{content:"";position:absolute;top:0;left:0;right:0;height:5px;background:var(--gms-yellow);}.gms-ticket-ok{width:52px;height:52px;border-radius:50%;background:var(--gms-yellow);color:#090a0b;display:grid;place-items:center;font-size:28px;font-weight:950;margin-bottom:15px;}.gms-ticket h2{font-size:25px;margin:0 0 4px}.gms-ticket .sub{color:var(--gms-muted);margin:0 0 19px}.gms-ticket-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}.gms-ticket-item{background:#0f1113;border:1px solid #2d3136;border-radius:14px;padding:12px;}.gms-ticket-item span{display:block;color:var(--gms-muted);font-size:11px;text-transform:uppercase;font-weight:800;letter-spacing:.06em}.gms-ticket-item strong{display:block;margin-top:5px;font-size:14px;}.gms-ticket-brand{border-top:1px dashed #3b3f45;margin-top:18px;padding-top:16px;text-align:center;font-weight:900;}.gms-ticket-brand em{font-style:normal;color:var(--gms-yellow);}.gms-pub-foot{text-align:center;color:#777d85;font-size:11px;margin-top:18px;}
      @media(max-width:520px){.gms-pub-wrap{padding:16px 12px 38px}.gms-pub-hero{padding:18px;border-radius:20px}.gms-pub-hero h2{font-size:23px}.gms-pub-slots{grid-template-columns:repeat(2,minmax(0,1fr))}.gms-ticket-grid{grid-template-columns:1fr}.gms-pub-badge{display:none}}
    `;
    document.head.appendChild(style);
}

function publicReservationMount_() {
    publicReservationInstallStyles_();
    document.body.classList.add('gms-public-booking');
    const login = qs('#login-view');
    const app = qs('#app-shell');
    if (login) login.classList.add('is-hidden');
    if (app) app.classList.add('is-hidden');
    let root = qs('#gms-public-reservation');
    if (!root) {
        root = document.createElement('main');
        root.id = 'gms-public-reservation';
        document.body.appendChild(root);
    }
    return root;
}

function publicReservationBrand_() {
    return `<div class="gms-pub-brand">
      <div class="gms-pub-logo">GMS</div>
      <div><h1>GARAJE MOTO SPA</h1><p>Tu moto a otro nivel</p></div>
      <div class="gms-pub-badge">ENLACE PRIVADO</div>
    </div>`;
}

function publicReservationError_(message) {
    const root = publicReservationMount_();
    clearInterval(GMSPublicReservation.countdownTimer);
    root.innerHTML = `<div class="gms-pub-wrap">${publicReservationBrand_()}
      <section class="gms-pub-error"><div class="mark">!</div><h2>Enlace no disponible</h2><p>${escapeHtml(message || 'Solicita un nuevo enlace por WhatsApp.')}</p></section>
      <div class="gms-pub-foot">GARAJE MOTO SPA · Pasto</div></div>`;
}

function publicReservationCountdown_() {
    clearInterval(GMSPublicReservation.countdownTimer);
    const render = () => {
        const el = qs('#gms-pub-countdown-value');
        if (!el || !GMSPublicReservation.data) return;
        const ms = new Date(GMSPublicReservation.data.expires_at).getTime() - Date.now();
        if (ms <= 0) {
            el.textContent = 'expirado';
            clearInterval(GMSPublicReservation.countdownTimer);
            qsa('button,input,textarea', qs('#gms-public-reservation')).forEach(x => x.disabled = true);
            const note = qs('#gms-pub-expiry-note');
            if (note) note.textContent = 'El tiempo del enlace terminó. Solicita uno nuevo por WhatsApp.';
            return;
        }
        const total = Math.ceil(ms / 1000);
        const min = Math.floor(total / 60);
        const sec = String(total % 60).padStart(2, '0');
        el.textContent = `${min}:${sec}`;
    };
    render();
    GMSPublicReservation.countdownTimer = setInterval(render, 1000);
}

function publicReservationServiceHtml_(service, additional) {
    return `<div class="gms-pub-service"><div class="gms-pub-service-head"><div><strong>${escapeHtml(service.nombre || '')}</strong><small>${escapeHtml(service.descripcion || (additional ? 'Servicio adicional incluido en tu invitación.' : 'Servicio seleccionado para tu motocicleta.'))}</small></div><div class="gms-pub-price">${publicReservationMoney_(service.precio)}</div></div></div>`;
}

function publicReservationRender_(data) {
    if (!data || typeof data !== 'object' || !data.reserva_link_id) {
        throw new Error('No fue posible cargar correctamente esta invitación. Genera un enlace nuevo desde GMS CONTROL.');
    }
    GMSPublicReservation.data = data;
    GMSPublicReservation.selectedSlot = '';
    const root = publicReservationMount_();
    const firstName = String(data.cliente_nombre || '').trim().split(/\s+/)[0] || 'Hola';
    const moto = data.moto || {};
    const addons = data.adicionales || [];
    const today = toInputDate(new Date());
    const maxDate = gmsShiftDateOnly(today, Number(data.horizon_days || 30));
    root.innerHTML = `<div class="gms-pub-wrap">
      ${publicReservationBrand_()}
      <section class="gms-pub-hero">
        <div class="gms-pub-eyebrow">TU INVITACIÓN DE RESERVA</div>
        <h2>${escapeHtml(firstName)}, elige el horario que mejor te quede.</h2>
        <p>Los servicios ya fueron preparados por GARAJE MOTO SPA. Solo necesitas escoger una fecha y uno de los horarios realmente disponibles.</p>
        <div class="gms-pub-countdown">⏱️ Este enlace vence en <strong id="gms-pub-countdown-value">--:--</strong></div>
        <p id="gms-pub-expiry-note" style="font-size:12px;margin-top:8px;color:#858b93">El enlace es personal y se desactiva después de confirmar.</p>
      </section>

      <section class="gms-pub-section">
        <div class="gms-pub-moto"><div><h3 style="margin:0">Tu motocicleta</h3><p>${escapeHtml(`${moto.marca || ''} ${moto.linea_modelo || ''}`.trim())}${moto.placa ? ` · ${escapeHtml(moto.placa)}` : ''}${moto.cilindraje_cc ? ` · ${escapeHtml(moto.cilindraje_cc)} cc` : ''}</p></div><div class="gms-pub-moto-icon">🏍️</div></div>
      </section>

      <section class="gms-pub-section">
        <h3>Servicios preparados para ti</h3>
        ${publicReservationServiceHtml_(data.servicio_principal || {}, false)}
        ${addons.map(x => publicReservationServiceHtml_(x, true)).join('')}
        <div class="gms-pub-total"><div><span>Tiempo estimado</span><strong style="display:block;font-size:15px;margin-top:3px">${formatNumber(data.duracion_total_min || 0)} min</strong></div><div style="text-align:right"><span>Valor estimado</span><strong style="display:block">${publicReservationMoney_(data.total_estimado)}</strong></div></div>
        <div style="margin-top:8px;color:#777d85;font-size:11px">El valor es informativo y puede cambiar si aplican membresías, alianzas o descuentos autorizados.</div>
      </section>

      <section class="gms-pub-section">
        <h3>1. Selecciona la fecha</h3>
        <label class="gms-pub-field"><span>Fecha</span><input id="gms-pub-date" type="date" min="${today}" max="${maxDate}" value="${today}"></label>
        <h3 style="margin-top:18px">2. Elige un horario disponible</h3>
        <div id="gms-pub-slots" class="gms-pub-slots"><div class="gms-pub-empty" style="grid-column:1/-1">Consultando horarios…</div></div>
        <label class="gms-pub-field"><span>Nota opcional</span><textarea id="gms-pub-notes" maxlength="300" placeholder="Ej. llegaré con acompañante, tener en cuenta…"></textarea></label>
        <button id="gms-pub-confirm" class="gms-pub-action" type="button" disabled>CONFIRMAR MI RESERVA</button>
      </section>
      <div class="gms-pub-foot">GARAJE MOTO SPA · Calle 13 # 19–30, Las Américas · Pasto</div>
    </div>`;

    qs('#gms-pub-date').addEventListener('change', () => publicReservationLoadSlots_(true));
    qs('#gms-pub-confirm').addEventListener('click', GMSBusy.handler(publicReservationConfirm_));
    publicReservationCountdown_();
    publicReservationLoadSlots_(false);
}

let gmsPublicSlotsSeq=0;
async function publicReservationLoadSlots_(showError) {
    const seq=++gmsPublicSlotsSeq;
    const date = qs('#gms-pub-date');
    const box = qs('#gms-pub-slots');
    const button = qs('#gms-pub-confirm');
    if (!date || !box || !button) return;
    GMSPublicReservation.selectedSlot = '';
    button.disabled = true;
    box.innerHTML = `<div class="gms-pub-empty" style="grid-column:1/-1">Consultando horarios disponibles…</div>`;
    try {
        const result = await publicReservationServerCall_('availability', [GMSPublicReservation.token, date.value]);
        if(seq!==gmsPublicSlotsSeq||!box.isConnected)return;
        if (!result || typeof result !== 'object') throw new Error('No fue posible consultar la disponibilidad.');
        const slots = result.slots || [];
        if (!slots.length) {
            box.innerHTML = `<div class="gms-pub-empty" style="grid-column:1/-1">No hay espacios disponibles para esta fecha. Prueba otro día.</div>`;
            return;
        }
        box.innerHTML = slots.map(slot => `<button type="button" class="gms-pub-slot" data-gms-pub-slot="${publicReservationEscapeAttr_(slot.inicio)}"><span>${escapeHtml(formatTime(slot.inicio))}</span><small>hasta ${escapeHtml(formatTime(slot.fin))}</small></button>`).join('');
        qsa('[data-gms-pub-slot]', box).forEach(slotButton => slotButton.addEventListener('click', GMSBusy.handler(() => {
            qsa('[data-gms-pub-slot]', box).forEach(x => x.classList.remove('is-selected'));
            slotButton.classList.add('is-selected');
            GMSPublicReservation.selectedSlot = slotButton.dataset.gmsPubSlot;
            button.disabled = false;
        })));
    } catch (error) {
        if(seq!==gmsPublicSlotsSeq||!box.isConnected)return;
        box.innerHTML = `<div class="gms-pub-empty" style="grid-column:1/-1">${escapeHtml(error.message)}</div>`;
        if (showError) setTimeout(() => alert(error.message), 50);
    }
}

async function publicReservationConfirm_() {
    if (!GMSPublicReservation.selectedSlot) return;
    const button = qs('#gms-pub-confirm');
    const notes = qs('#gms-pub-notes');
    button.disabled = true;
    const old = button.textContent;
    button.textContent = 'CONFIRMANDO…';
    try {
        const result = await publicReservationServerCall_('confirm', [
            GMSPublicReservation.token,
            GMSPublicReservation.selectedSlot,
            notes ? notes.value.trim() : ''
        ]);
        publicReservationSuccess_(result);
    } catch (error) {
        button.disabled = false;
        button.textContent = old;
        alert(error.message);
        publicReservationLoadSlots_(false);
    }
}

function publicReservationSuccess_(result) {
    clearInterval(GMSPublicReservation.countdownTimer);
    const root = publicReservationMount_();
    const booking = result.reserva || {};
    const firstName = String(result.cliente_nombre || '').trim().split(/\s+/)[0] || 'Cliente';
    root.innerHTML = `<div class="gms-pub-wrap gms-pub-success">
      ${publicReservationBrand_()}
      <section class="gms-ticket">
        <div class="gms-ticket-ok">✓</div>
        <div class="gms-pub-eyebrow">RESERVA CONFIRMADA</div>
        <h2>¡Listo, ${escapeHtml(firstName)}!</h2>
        <p class="sub">Tu espacio ya quedó reservado en GARAJE MOTO SPA.</p>
        <div class="gms-ticket-grid">
          <div class="gms-ticket-item"><span>Servicio</span><strong>${escapeHtml(result.servicio_text || '')}</strong></div>
          <div class="gms-ticket-item"><span>Motocicleta</span><strong>${escapeHtml(result.moto_text || '')}</strong></div>
          <div class="gms-ticket-item"><span>Fecha</span><strong>${escapeHtml(formatDate(booking.fecha_inicio))}</strong></div>
          <div class="gms-ticket-item"><span>Hora</span><strong>${escapeHtml(formatTime(booking.fecha_inicio))}</strong></div>
          <div class="gms-ticket-item"><span>Duración estimada</span><strong>${formatNumber(booking.duracion_min || 0)} min</strong></div>
          <div class="gms-ticket-item"><span>Valor estimado</span><strong>${publicReservationMoney_(result.total_estimado)}</strong></div>
        </div>
        <div class="gms-ticket-brand">Tu moto <em>a otro nivel</em> ✌️</div>
      </section>
      <button class="gms-pub-secondary" id="gms-pub-copy-confirmation" type="button">Copiar confirmación</button>
      <div class="gms-pub-foot">Te esperamos en Calle 13 # 19–30, Las Américas · Pasto</div>
    </div>`;
    const copy = qs('#gms-pub-copy-confirmation');
    if (copy) copy.addEventListener('click', GMSBusy.handler(async () => {
        try {
            await navigator.clipboard.writeText(result.confirmation_message || '');
            copy.textContent = '✓ Confirmación copiada';
        } catch (_) {
            copy.textContent = 'No fue posible copiar';
        }
    }));
    history.replaceState({}, document.title, location.pathname);
}

async function bootPublicReservation_(token) {
    GMSPublicReservation.token = token;
    const root = publicReservationMount_();
    root.innerHTML = `<div class="gms-pub-wrap">${publicReservationBrand_()}<section class="gms-pub-error"><div class="mark" style="color:#ffd400;background:#27230f">…</div><h2>Preparando tu reserva</h2><p>Estamos consultando los horarios disponibles.</p></section></div>`;
    try {
        const data = await publicReservationServerCall_('load', [token]);
        if (!data || typeof data !== 'object') throw new Error('No fue posible cargar los datos de esta invitación.');
        publicReservationRender_(data);
    } catch (error) {
        publicReservationError_(error.message);
    }
}

function gmsGetWebAppLocation_() {
    return new Promise(resolve => {
        let finished = false;
        const done = locationData => {
            if (finished) return;
            finished = true;
            resolve(locationData || { parameter: {}, parameters: {}, hash: '' });
        };
        try {
            if (typeof google !== 'undefined' && google.script && google.script.url && typeof google.script.url.getLocation === 'function') {
                google.script.url.getLocation(done);
                // Respaldo: si por alguna razón la API de ubicación no responde,
                // continuamos sin bloquear el inicio de GMS CONTROL.
                setTimeout(() => done({
                    parameter: Object.fromEntries(new URLSearchParams(location.search).entries()),
                    parameters: {},
                    hash: location.hash || ''
                }), 1800);
                return;
            }
        } catch (_) { }
        done({
            parameter: Object.fromEntries(new URLSearchParams(location.search).entries()),
            parameters: {},
            hash: location.hash || ''
        });
    });
}

async function bootFrontend() {
    // En Google Apps Script el HTML se ejecuta dentro de un iframe. Por eso
    // window.location.search puede NO contener los parámetros de la URL /exec.
    // google.script.url.getLocation() devuelve la URL real que abrió el cliente.
    const appLocation = await gmsGetWebAppLocation_();
    const publicToken = String(
        (appLocation && appLocation.parameter && appLocation.parameter.r) ||
        new URLSearchParams(location.search).get('r') ||
        ''
    ).trim();

    if (publicToken) {
        bootPublicReservation_(publicToken);
        return;
    }

    bindGlobalEvents();
    bootstrapApp();
}
document.addEventListener('DOMContentLoaded', bootFrontend);
