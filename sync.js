/* Torre de Control · conexión con la base de datos (Supabase)
   Inicio de sesión, permisos por rol, guardado y cambios en vivo. */
(function () {
  'use strict';
  const SB = window.supabase.createClient('https://cadjsnettdpujtxewgrx.supabase.co', 'sb_publishable_1-2scpGCzktXQJeEpgM8vQ_KPcouRTu', {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  window.SB = SB;
  const $ = id => document.getElementById(id);
  const pad = n => String(n).padStart(2, '0');
  const hoy = () => { const t = new Date(); return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()); };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const ROLES = { admin: 'Administrador', encargada: 'Encargada', vendedora: 'Vendedora', tecnico: 'Técnico', delivery: 'Delivery', pendiente: 'Pendiente' };
  const PRIV_ROLES = ['admin', 'encargada'];
  // Qué puede ver cada rol en el menú
  const NAV = {
    admin: null, encargada: null,
    vendedora: ['inicio', 'pendientes', 'vender', 'clientes', 'stock', 'repuestos', 'delivery', 'ordenes', 'ventas', 'servicio', 'cuenta'],
    tecnico: ['inicio', 'servicio', 'repuestos', 'stock', 'ordenes', 'nueva', 'cuenta'],
    delivery: ['delivery', 'cuenta']
  };
  // Mismas reglas que la base de datos, para no intentar guardar lo que no se puede
  const EDIT = {
    vendedora: ['eq', 'ven', 'ord', 'acc', 'rs', 'rsal', 'sto', 'caja', 'cmov', 'cierres'],
    tecnico: ['eq', 'ord', 'rs', 'rsal', 'sto', 'cmov'],
    delivery: ['eq', 'cmov']
  };
  let ME = null, LAST = {}, timer = null, saving = false, again = false;
  const POOL = {};

  /* ---------- pantalla de acceso ---------- */
  function gate(mode, title, sub) {
    $('gate').classList.add('on');
    $('gT').textContent = title || 'Torre de Control';
    $('gS').textContent = sub || '';
    $('gLogin').style.display = mode === 'login' ? '' : 'none';
    $('gNew').style.display = mode === 'new' ? '' : 'none';
    $('gWait').style.display = mode === 'wait' ? '' : 'none';
    $('gCode').style.display = mode === 'code' ? '' : 'none';
    $('gErr').textContent = '';
    if (mode === 'login') setTimeout(() => $('gEmail').focus(), 50);
    if (mode === 'new') setTimeout(() => $('gP1').focus(), 50);
    if (mode === 'code') setTimeout(() => ($('gCEmail').value ? $('gCod') : $('gCEmail')).focus(), 50);
  }
  const err = m => { $('gErr').textContent = m; };
  const traducir = m => /Invalid login/i.test(m) ? 'Correo o contraseña incorrectos.' : /Email not confirmed/i.test(m) ? 'Todavía no confirmaste tu correo: revisá tu bandeja.' : /rate limit|too many/i.test(m) ? 'Demasiados intentos. Esperá unos minutos.' : /weak|at least/i.test(m) ? 'La contraseña es muy débil: usá al menos 8 caracteres con letras y números.' : m;

  $('gLogin').addEventListener('submit', async ev => {
    ev.preventDefault(); err('');
    const b = ev.target.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Entrando…';
    const { data, error } = await SB.auth.signInWithPassword({ email: $('gEmail').value.trim(), password: $('gPass').value });
    b.disabled = false; b.textContent = 'Entrar';
    if (error) return err(traducir(error.message));
    $('gPass').value = '';
    iniciar(data.session);
  });
  $('gOlv').addEventListener('click', async () => {
    const email = $('gEmail').value.trim();
    if (!email) return err('Escribí tu correo arriba y tocá de nuevo "Olvidé mi contraseña".');
    const { error } = await SB.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) return err(traducir(error.message));
    $('gS').textContent = 'Te mandamos un correo para crear tu contraseña. Tocá el link UNA sola vez y creá la contraseña en la pantalla que se abre, sin cerrarla.';
  });
  $('gTengo').addEventListener('click', () => { $('gCEmail').value = $('gEmail').value.trim(); gate('code', 'Entrar con código', 'Escribí tu correo y el código de 6 números que te llegó (invitación o recuperar contraseña).'); });
  $('gVolver').addEventListener('click', () => gate('login', 'Torre de Control', 'Entrá con tu correo y contraseña.'));
  $('gCode').addEventListener('submit', async ev => {
    ev.preventDefault(); err('');
    const email = $('gCEmail').value.trim(), token = $('gCod').value.replace(/\D/g, '');
    if (token.length < 6) return err('El código tiene 6 números.');
    const b = ev.target.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Verificando…';
    let ok = null, last = null;
    for (const type of ['recovery', 'invite', 'email', 'magiclink']) {
      const { data, error } = await SB.auth.verifyOtp({ email, token, type });
      if (!error && data.session) { ok = data.session; break; }
      last = error;
    }
    b.disabled = false; b.textContent = 'Entrar con el código';
    if (!ok) return err(last && /expired|invalid/i.test(last.message) ? 'Código incorrecto o vencido. Pedí uno nuevo con "Olvidé mi contraseña".' : traducir((last && last.message) || 'No se pudo verificar.'));
    $('gCod').value = '';
    gate('new', 'Creá tu contraseña', 'Último paso: elegí tu contraseña para entrar siempre con correo y contraseña.');
  });
  $('gNew').addEventListener('submit', async ev => {
    ev.preventDefault(); err('');
    const p1 = $('gP1').value, p2 = $('gP2').value;
    if (p1.length < 8) return err('Usá al menos 8 caracteres.');
    if (p1 !== p2) return err('Las dos contraseñas no coinciden.');
    const { error } = await SB.auth.updateUser({ password: p1 });
    if (error) return err(traducir(error.message));
    $('gP1').value = $('gP2').value = '';
    const { data } = await SB.auth.getSession();
    iniciar(data.session);
  });
  const salir = async () => { await SB.auth.signOut(); location.hash = ''; location.reload(); };
  $('gSalir2').addEventListener('click', salir);
  $('btnSalir').addEventListener('click', salir);

  /* ---------- de documentos a la estructura de la app y viceversa ---------- */
  const PRIVF = { eq: ['costo', 'costoGs', 'prov', 'repc'], ven: ['costo', 'costoGs'], acc: ['cos', 'cosGs', 'prov'], rs: ['cos', 'cosGs'] };
  const keyOf = { eq: o => o.imei, ven: o => String(o.id), ord: o => String(o.id), com: o => String(o.id), acc: o => String(o.id), rs: o => String(o.id), rsal: o => String(o.id), sto: o => String(o.id), fun: o => String(o.id) };
  const sinPriv = (col, o) => { const f = PRIVF[col]; if (!f) return o; const c = Object.assign({}, o); f.forEach(k => delete c[k]); return c; };
  const soloPriv = (col, o) => { const r = {}; (PRIVF[col] || []).forEach(k => { if (o[k] !== undefined) r[k] = o[k]; }); return r; };

  function desdeDocs(rows) {
    const f = hoy(), priv = {};
    const S = { tc: 6500, cont: [], eq: [], ven: [], ord: [], com: [], acc: [], rs: [], rsal: [], sto: [], fun: [], tkt: null, caja: { f, ini: null, h: '', cerr: null, movs: [] }, cierres: [] };
    rows.filter(r => r.col === 'priv').forEach(r => { priv[r.id] = r.data; });
    for (const r of rows) {
      const d = r.data;
      if (keyOf[r.col]) S[r.col].push(Object.assign({}, d, priv[r.col + ':' + r.id] || {}));
      else if (r.col === 'caja' && r.id === f) S.caja = Object.assign({ movs: [] }, d, { movs: [] });
      else if (r.col === 'cierres') S.cierres.push(d);
      else if (r.col === 'cfg' && r.id === 'main' && d.tc) S.tc = d.tc;
      else if (r.col === 'cfg' && r.id === 'contactos') S.cont = d.list || [];
      else if (r.col === 'cfg' && r.id === 'tickets') S.tkt = d;
    }
    S.caja.movs = rows.filter(r => r.col === 'cmov' && r.data.f === f).map(r => r.data).sort((a, b) => (a.h || '') < (b.h || '') ? -1 : 1);
    const num = x => +x || 0;
    ['ven', 'ord', 'com', 'acc', 'rs', 'rsal', 'sto'].forEach(c => S[c].sort((a, b) => num(a.id) - num(b.id)));
    S.cierres.sort((a, b) => a.f < b.f ? 1 : -1);
    return S;
  }

  function aDocs(S) {
    const out = {}, put = (col, id, data) => { out[col + ':' + id] = { col, id: String(id), data }; };
    const puedePriv = PRIV_ROLES.includes(ME.rol);
    for (const col of Object.keys(keyOf)) for (const o of S[col] || []) {
      const id = keyOf[col](o); if (!id) continue;
      put(col, id, sinPriv(col, o));
      if (puedePriv && PRIVF[col]) { const p = soloPriv(col, o); if (Object.keys(p).length) put('priv', col + ':' + id, p); }
    }
    if (S.caja && (S.caja.ini != null || S.caja.cerr)) put('caja', S.caja.f, { f: S.caja.f, ini: S.caja.ini, h: S.caja.h, por: S.caja.por || null, cerr: S.caja.cerr, aj: S.caja.aj || [] });
    for (const m of (S.caja && S.caja.movs) || []) { if (!m.id) m.id = uid(); put('cmov', m.id, Object.assign({}, m, { f: S.caja.f })); }
    for (const c of S.cierres || []) put('cierres', c.f, c);
    if (puedePriv) put('cfg', 'main', { tc: S.tc });
    if (puedePriv && S.cont && S.cont.length) put('cfg', 'contactos', { list: S.cont });
    if (puedePriv && S.tkt) put('cfg', 'tickets', S.tkt);
    return out;
  }

  function puede(col, data) {
    if (PRIV_ROLES.includes(ME.rol)) return true;
    if (ME.rol === 'delivery' && col === 'ord') return data.resp === ME.nombre;
    return (EDIT[ME.rol] || []).includes(col);
  }

  /* ---------- guardado (solo lo que cambió) ---------- */
  function estado(t, mal) { const e = $('syncSt'); if (e) { e.textContent = t; e.style.color = mal ? '#ff8a7a' : ''; } }
  window.SYNC = function () { clearTimeout(timer); timer = setTimeout(guardar, 250); };
  async function guardar() {
    if (saving) { again = true; return; }
    saving = true; estado('Guardando…');
    try {
      const docs = aDocs(window.APP.S), cambios = [];
      for (const k in docs) { const js = JSON.stringify(docs[k].data); if (LAST[k] !== js && puede(docs[k].col, docs[k].data)) cambios.push([k, js, docs[k]]); }
      // La caja del día es un solo registro compartido: antes de guardarlo se mezcla con lo que hay en la base,
      // así un equipo con datos viejos no pisa la apertura, el cierre ni las correcciones de otro.
      for (const c of cambios) if (c[2].col === 'caja') {
        const { data: row, error: er } = await SB.from('docs').select('data').eq('col', 'caja').eq('id', c[2].id).maybeSingle();
        if (er) throw er;
        const db = row && row.data, loc = c[2].data, Sc = window.APP.S.caja;
        if (db && db.ini != null) {
          if (!Sc._ed) loc.ini = db.ini;
          loc.h = db.h || loc.h; loc.por = db.por || loc.por || null;
          if (db.cerr && !loc.cerr) loc.cerr = db.cerr;
          const aj = (db.aj || []).slice();
          (loc.aj || []).forEach(a => { if (!aj.some(b => b.h === a.h && b.a === a.a && b.por === a.por)) aj.push(a); });
          loc.aj = aj;
          if (Sc.f === c[2].id) Object.assign(Sc, { ini: loc.ini, h: loc.h, por: loc.por, cerr: loc.cerr, aj: loc.aj });
          c[1] = JSON.stringify(loc);
        }
      }
      for (let i = 0; i < cambios.length; i += 200) {
        const lote = cambios.slice(i, i + 200);
        const { error } = await SB.from('docs').upsert(lote.map(x => x[2]), { onConflict: 'col,id' });
        if (error) throw error;
        lote.forEach(([k, js]) => { LAST[k] = js; });
      }
      if (window.APP.S.caja) delete window.APP.S.caja._ed;
      estado('Guardado ' + new Date().toTimeString().slice(0, 5));
    } catch (e) {
      estado('Sin guardar: revisá la conexión', true);
      window.APP.toast('No se pudo guardar: ' + (e.message || e) + '. Se reintenta solo.');
      setTimeout(window.SYNC, 5000);
    } finally {
      saving = false;
      if (again) { again = false; window.SYNC(); }
    }
  }
  window.addEventListener('beforeunload', e => { if (saving || timer && document.getElementById('syncSt').textContent === 'Guardando…') { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- numeración sin repetidos ---------- */
  async function reservar(nombre, n) {
    const r = await Promise.all(Array.from({ length: n }, () => SB.rpc('siguiente', { nom: nombre })));
    POOL[nombre] = (POOL[nombre] || []).concat(r.filter(x => !x.error).map(x => x.data)).sort((a, b) => a - b);
  }
  window.NEXT = function (nombre) {
    const p = POOL[nombre] || (POOL[nombre] = []);
    const v = p.shift();
    if (p.length < 2) reservar(nombre, 3);
    if (v != null) return v;
    return +(String(Date.now()).slice(-7)); // respaldo si no hay conexión
  };

  /* ---------- cambios en vivo de otros usuarios ---------- */
  function aplicar(r) {
    const S = window.APP.S, d = r.data, k = r.col + ':' + r.id;
    LAST[k] = JSON.stringify(d);
    if (keyOf[r.col]) {
      const arr = S[r.col], i = arr.findIndex(o => keyOf[r.col](o) === r.id);
      const viejo = i >= 0 ? arr[i] : {}, nuevo = Object.assign({}, d, soloPriv(r.col, viejo));
      if (i >= 0) arr[i] = nuevo; else arr.push(nuevo);
    } else if (r.col === 'priv') {
      const [col, id] = r.id.split(/:(.*)/s);
      const o = (S[col] || []).find(x => keyOf[col] && keyOf[col](x) === id); if (o) Object.assign(o, d);
    } else if (r.col === 'caja' && r.id === S.caja.f) Object.assign(S.caja, { ini: d.ini, h: d.h, por: d.por, cerr: d.cerr, aj: d.aj || [] });
    else if (r.col === 'cmov' && d.f === S.caja.f && !S.caja.movs.some(m => m.id === d.id)) S.caja.movs.push(d);
    else if (r.col === 'cierres') { const i = S.cierres.findIndex(c => c.f === d.f); if (i >= 0) S.cierres[i] = d; else S.cierres.unshift(d); }
    else if (r.col === 'cfg' && r.id === 'main' && d.tc) S.tc = d.tc;
    else if (r.col === 'cfg' && r.id === 'contactos') S.cont = d.list || [];
    else if (r.col === 'cfg' && r.id === 'tickets') S.tkt = d;
    clearTimeout(aplicar.t); aplicar.t = setTimeout(() => window.APP.all(), 120);
  }

  window.MAPS_LL = async (url) => {
    try { const { data } = await SB.functions.invoke('maps', { body: { url } }); return (data && data.ll) || null; } catch (e) { return null; }
  };

  /* ---------- usuarios (administración) ---------- */
  async function renderUsuarios() {
    const tb = $('tusr'); if (!tb || ME.rol !== 'admin') return;
    const { data, error } = await SB.from('perfiles').select('id,nombre,email,rol,activo').order('creado');
    if (error) { tb.innerHTML = '<tr><td colspan="5">No se pudo cargar.</td></tr>'; return; }
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    tb.innerHTML = data.map(p => `<tr data-pid="${esc(p.id)}"><td><input data-uf="nombre" value="${esc(p.nombre)}" style="min-height:36px"></td><td>${esc(p.email || '')}</td>
      <td><select data-uf="rol" style="min-height:36px">${Object.keys(ROLES).map(r => `<option value="${r}" ${r === p.rol ? 'selected' : ''}>${ROLES[r]}</option>`).join('')}</select></td>
      <td><label class="chk"><input type="checkbox" data-uf="activo" ${p.activo ? 'checked' : ''} ${p.id === ME.id ? 'disabled' : ''}> Activo</label></td>
      <td><button class="sm pri" data-usave="1">Guardar</button></td></tr>`).join('');
  }
  document.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-usave]'); if (!b) return;
    const tr = b.closest('tr'), id = tr.dataset.pid;
    const upd = { nombre: tr.querySelector('[data-uf=nombre]').value.trim(), rol: tr.querySelector('[data-uf=rol]').value, activo: tr.querySelector('[data-uf=activo]').checked };
    if (id === ME.id && upd.rol !== 'admin') return window.APP.toast('No podés sacarte el rol de administrador a vos mismo');
    const { error } = await SB.from('perfiles').update(upd).eq('id', id);
    window.APP.toast(error ? 'No se pudo guardar: ' + error.message : 'Usuario actualizado');
  });

  /* ---------- arranque ---------- */
  async function cargarTodo() {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await SB.from('docs').select('col,id,data').neq('col', 'gps').range(from, from + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    return rows;
  }

  async function iniciar(session) {
    if (!session) return gate('login', 'Torre de Control', 'Entrá con tu correo y contraseña.');
    gate('', 'Torre de Control', 'Cargando datos…');
    const u = session.user;
    let { data: p } = await SB.from('perfiles').select('*').eq('id', u.id).maybeSingle();
    if (!p || !p.activo || p.rol === 'pendiente') {
      return gate('wait', 'Falta habilitarte', 'Tu usuario (' + u.email + ') está creado. Pedile al administrador que te asigne un rol y volvé a entrar.');
    }
    ME = window.ME = { id: u.id, email: u.email, nombre: p.nombre, rol: p.rol, meta: Object.assign({}, u.user_metadata || {}) };
    try { const t = ME.meta.tema; if (t && localStorage.getItem('tema') == null) { localStorage.setItem('tema', t); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } } catch (e) {}
    window.CUENTA = {
      meta: async obj => { const { data, error } = await SB.auth.updateUser({ data: obj }); if (error) throw error; Object.assign(ME.meta, (data.user && data.user.user_metadata) || obj); return true; },
      pass: async pw => { const { error } = await SB.auth.updateUser({ password: pw }); if (error) throw error; return true; },
      check: async pw => { const { error } = await SB.auth.signInWithPassword({ email: ME.email, password: pw }); return !error; },
      gps: null,
      movs: async f => { const { data, error } = await SB.from('docs').select('data').eq('col', 'cmov').eq('data->>f', f); if (error) throw error; return data.map(r => r.data).sort((a, b) => (a.h || '') < (b.h || '') ? -1 : 1); }
    };
    let rows;
    try { rows = await cargarTodo(); } catch (e) { return gate('wait', 'No se pudo conectar', 'Revisá tu conexión a internet y volvé a intentar. (' + (e.message || e) + ')'); }
    rows.forEach(r => { LAST[r.col + ':' + r.id] = JSON.stringify(r.data); });
    await Promise.all(['venta', 'orden', 'compra', 'repuesto_salida', 'accesorio', 'repuesto', 'servicio'].map(n => reservar(n, 2)));
    window.S0 = desdeDocs(rows);

    // permisos visuales
    document.body.classList.toggle('admin', PRIV_ROLES.includes(ME.rol));
    const nav = NAV[ME.rol];
    document.querySelectorAll('#nav a').forEach(a => {
      const v = a.dataset.v, ok = (!nav || nav.includes(v)) && (v !== 'usuarios' || ME.rol === 'admin');
      a.style.display = ok ? '' : 'none';
    });
    if (['delivery', 'tecnico'].includes(ME.rol)) { $('kpis').style.display = 'none'; document.querySelector('.bar .acts').style.display = 'none'; }
    $('meNom').textContent = ME.nombre; $('meRol').textContent = ROLES[ME.rol] || ME.rol;
    const inicio = nav ? nav[0] : 'inicio', actual = (location.hash || '').slice(1);
    if (/access_token|type=/.test(location.hash) || (nav && !nav.includes(actual))) history.replaceState(null, '', location.pathname + '#' + inicio);
    window.addEventListener('hashchange', () => {
      const v = location.hash.slice(1);
      if (nav && !nav.includes(v)) location.hash = inicio;
      if (v === 'usuarios') renderUsuarios();
    });

    window.GPS = {
      save: async (id, data) => { const { error } = await SB.from('docs').upsert({ col: 'gps', id, data }); if (error) throw error; },
      get: async id => { const { data, error } = await SB.from('docs').select('data').eq('col', 'gps').eq('id', id).maybeSingle(); if (error) throw error; return data && data.data; }
    };
    window.BOOT();
    setTimeout(() => window.dispatchEvent(new Event('torre:listo')), 300);
    if (location.hash === '#usuarios') renderUsuarios();
    $('gate').classList.remove('on');

    SB.channel('docs-vivo').on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, p => { if (p.new && p.new.col) aplicar(p.new); }).subscribe();
    // si la app quedó abierta de un día para el otro, recargar para abrir la caja del día nuevo
    setInterval(() => { if (window.APP.S.caja.f !== hoy() && !saving) location.reload(); }, 60000);
  }

  (async () => {
    const tipo = (location.hash.match(/type=([a-z]+)/) || [])[1];
    const { data } = await SB.auth.getSession();
    if (data.session && (tipo === 'invite' || tipo === 'recovery')) {
      history.replaceState(null, '', location.pathname);
      return gate('new', tipo === 'invite' ? 'Bienvenida/o a Tío Iphonero' : 'Nueva contraseña', 'Creá tu contraseña para entrar a la Torre de Control.');
    }
    if (/error_description=/.test(location.hash)) {
      const m = decodeURIComponent((location.hash.match(/error_description=([^&]+)/) || [])[1] || '').replace(/\+/g, ' ');
      history.replaceState(null, '', location.pathname);
      gate('login', 'Torre de Control', 'Entrá con tu correo y contraseña.');
      return err(/expired|invalid/i.test(m) ? 'El link ya venció o se usó. Pedile al administrador que te reenvíe la invitación, o usá "Olvidé mi contraseña".' : m);
    }
    SB.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') gate('new', 'Nueva contraseña', 'Creá tu contraseña nueva.'); });
    iniciar(data.session);
  })();
})();
