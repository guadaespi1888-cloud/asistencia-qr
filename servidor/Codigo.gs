/**
 * Backend de "Asistencia con QR" — versión 2.
 * Recibe los escaneos de la página web y los anota en la planilla de Google.
 *
 * ANTES DE IMPLEMENTAR: poné tu PIN en la línea de abajo (el mismo de antes o uno nuevo).
 * NUNCA subas este archivo a GitHub con el PIN puesto: el repositorio es público.
 */
const PIN = 'CAMBIAR';          // PIN de administración: puede hacer todo.
const PIN_DOCENTE = '';         // Opcional: PIN que solo toma asistencia y consulta. Vacío = no se usa.
const SS_ID = '14IF8p7FD8cjV7iMemjL0zQr7b9tYatDNXD5m2gdoa1E';

const VERSION = 2;
const ESTADOS = ['Presente', 'Tarde', 'Justificado', 'Ausente'];
const CAB = {
  Alumnos: ['ID', 'Colegio', 'Grado', 'Alumno', 'Desde'],
  // Registros = quién VINO (Presente o Tarde). Las pestañas "Hoy" y "Mes" se calculan con esta hoja.
  Registros: ['Fecha', 'Hora', 'ID', 'Colegio', 'Grado', 'Alumno', 'Estado', 'Observaciones', 'Actualizado'],
  // Novedades = quién NO vino (Ausente o Justificado).
  Novedades: ['Fecha', 'Hora', 'ID', 'Colegio', 'Grado', 'Alumno', 'Estado', 'Observaciones', 'Actualizado'],
  Cierres: ['Fecha', 'Colegio', 'Grado', 'Hora de cierre'],
  Cursos: ['Colegio', 'Grado'],
  Bajas: ['ID', 'Colegio', 'Grado', 'Alumno', 'Desde', 'Fecha de baja']
};

/* ================= entrada, PIN y permisos ================= */

function doGet() {
  return json_({ ok: true, data: 'El servicio de asistencia está activo.' });
}
function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents) || {}; } catch (err) {}
  return responder_(p);
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function responder_(p) {
  try {
    const rol = rol_(p.pin);
    const docente = { info, datos, historial, guardar, cerrar, alumnos, registros, marcar, desmarcar };
    const admin = { agregar, editarAlumno, borrarAlumno, restaurarAlumno, guardarCurso, renombrarCurso, borrarCurso, respaldo, restaurar };
    const tiene = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    if (tiene(docente, p.action)) return json_({ ok: true, data: docente[p.action](p, rol) });
    if (tiene(admin, p.action)) {
      if (rol !== 'admin') throw new Error('Tu PIN no tiene permiso para esta acción');
      return json_({ ok: true, data: admin[p.action](p, rol) });
    }
    throw new Error('Acción desconocida');
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

/** Controla el PIN. Después de 30 intentos fallidos bloquea el acceso 10 minutos. */
function rol_(pin) {
  if (PIN === 'CAMBIAR' || !PIN) throw new Error('Falta poner el PIN en el script (línea 8)');
  const cache = CacheService.getScriptCache();
  const fallos = Number(cache.get('fallos') || 0);
  if (fallos >= 30) throw new Error('Demasiados intentos con PIN incorrecto. Esperá 10 minutos');
  const s = String(pin == null ? '' : pin);
  if (s === String(PIN)) return 'admin';
  if (PIN_DOCENTE && s === String(PIN_DOCENTE)) return 'docente';
  cache.put('fallos', String(fallos + 1), 600);
  throw new Error('PIN incorrecto');
}

/* ================= utilidades ================= */

let ss_ = null;
function libro_() { return ss_ || (ss_ = SpreadsheetApp.openById(SS_ID)); }
function tz_() { return libro_().getSpreadsheetTimeZone(); }
function hoy_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function hora_() { return Utilities.formatDate(new Date(), tz_(), 'HH:mm'); }
function nuevoId_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10); }

/** Devuelve la hoja. Si falta la hoja, o alguna columna nueva, la crea sin tocar lo que ya hay. */
const hojas_ = {};
function hoja_(nombre) {
  if (hojas_[nombre]) return hojas_[nombre];
  const cab = CAB[nombre];
  let sh = libro_().getSheetByName(nombre);
  if (!sh) { sh = libro_().insertSheet(nombre, libro_().getSheets().length); sh.setFrozenRows(1); }
  if (sh.getMaxColumns() < cab.length) sh.insertColumnsAfter(sh.getMaxColumns(), cab.length - sh.getMaxColumns());
  const r = sh.getRange(1, 1, 1, cab.length), act = r.getValues()[0];
  if (act.some((v, i) => !v && cab[i])) r.setValues([act.map((v, i) => v || cab[i])]).setFontWeight('bold');
  return hojas_[nombre] = sh;
}

/** Las fechas y horas se guardan como texto; si la planilla las convirtió, acá se normalizan. */
function txt_(v, formato) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, tz_(), formato || 'yyyy-MM-dd');
  return String(v == null ? '' : v);
}
function filas_(sh, cols) {
  const n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 1, n, cols).getValues() : [];
}
function escribir_(sh, fila, valores) {
  if (!valores.length) return;
  const falta = fila + valores.length - 1 - sh.getMaxRows();
  if (falta > 0) sh.insertRowsAfter(sh.getMaxRows(), falta);
  sh.getRange(fila, 1, valores.length, valores[0].length).setNumberFormat('@').setValues(valores);
}
function agregarFilas_(sh, valores) { escribir_(sh, sh.getLastRow() + 1, valores); }

/** Limpia texto ingresado: sin caracteres de control ni fórmulas, y con largo máximo. */
function limpio_(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f|]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s=+]+/, '').trim().slice(0, max || 80);
}
function esFecha_(f) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f || ''))) return false;
  const d = new Date(f + 'T12:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}
function fecha_(f) { return esFecha_(f) ? f : hoy_(); }

let bloqueado_ = false;
function conBloqueo_(fn) {
  if (bloqueado_) return fn(); // ya estamos dentro de una operación protegida
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  bloqueado_ = true;
  try {
    const r = fn();
    SpreadsheetApp.flush();
    return r;
  } finally { bloqueado_ = false; lock.releaseLock(); }
}

/* ================= lectura ================= */

function info(p, rol) { return { version: VERSION, rol: rol }; }

/** Lista de alumnos. Si alguien cargó alumnos a mano sin ID, se lo genera. */
function alumnos() {
  const sh = hoja_('Alumnos');
  const leer = () => filas_(sh, 5);
  let rows = leer();
  if (rows.some(r => !r[0] && r[3])) {
    conBloqueo_(() => {
      rows = leer();
      rows.forEach((r, i) => {
        if (!r[0] && r[3]) {
          r[0] = nuevoId_(); r[4] = r[4] || hoy_();
          escribir_(sh, i + 2, [r.map(v => txt_(v))]);
        }
      });
    });
  }
  return rows.filter(r => r[0] && r[3]).map(r => ({ id: txt_(r[0]), colegio: txt_(r[1]), grado: txt_(r[2]), nombre: txt_(r[3]), desde: txt_(r[4]) }));
}
function bajas_() {
  return filas_(hoja_('Bajas'), 6).filter(r => r[0]).map(r => ({ id: txt_(r[0]), colegio: txt_(r[1]), grado: txt_(r[2]), nombre: txt_(r[3]), desde: txt_(r[4]), baja: txt_(r[5]) }));
}
function cursos_() {
  return filas_(hoja_('Cursos'), 2).filter(r => r[0] && r[1]).map(r => ({ colegio: txt_(r[0]), grado: txt_(r[1]) }));
}
function cierres_() {
  return filas_(hoja_('Cierres'), 4).filter(r => r[0]).map(r => ({ fecha: txt_(r[0]), colegio: txt_(r[1]), grado: txt_(r[2]), hora: txt_(r[3], 'HH:mm') }));
}
function aReg_(r, defecto) {
  return {
    fecha: txt_(r[0]), hora: txt_(r[1], 'HH:mm'), id: txt_(r[2]), colegio: txt_(r[3]), grado: txt_(r[4]), nombre: txt_(r[5]),
    estado: ESTADOS.indexOf(String(r[6])) >= 0 ? String(r[6]) : defecto, obs: txt_(r[7]), ts: Number(r[8]) || 0
  };
}
/** Todos los registros con su hoja y número de fila: { 'fecha|id': {hoja, fila, r} } */
function indice_() {
  const idx = {};
  [['Novedades', 'Ausente'], ['Registros', 'Presente']].forEach(par => {
    filas_(hoja_(par[0]), 9).forEach((f, i) => {
      if (!f[0] || !f[2]) return;
      const r = aReg_(f, par[1]);
      idx[r.fecha + '|' + r.id] = { hoja: par[0], fila: i + 2, r: r };
    });
  });
  return idx;
}
function todos_() { const i = indice_(); return Object.keys(i).map(k => i[k].r); }

/** Lo que necesita la página al abrir: alumnos, cursos y registros de un mes. */
function datos(p, rol) {
  const mes = /^\d{4}-\d{2}$/.test(p.mes || '') ? p.mes : hoy_().slice(0, 7);
  return {
    version: VERSION, rol: rol, mes: mes, alumnos: alumnos(), bajas: rol === 'admin' ? bajas_() : [], cursos: cursos_(),
    registros: todos_().filter(r => r.fecha.slice(0, 7) === mes),
    cierres: cierres_().filter(c => c.fecha.slice(0, 7) === mes)
  };
}

/** Registros de un año de un curso (más los que sus alumnos actuales tengan en otros cursos). */
function historial(p) {
  const anio = /^\d{4}$/.test(String(p.anio || '')) ? String(p.anio) : hoy_().slice(0, 4);
  const ids = {};
  alumnos().forEach(a => { if (a.colegio === p.colegio && a.grado === p.grado) ids[a.id] = 1; });
  return {
    registros: todos_().filter(r => r.fecha.slice(0, 4) === anio && (ids[r.id] || (r.colegio === p.colegio && r.grado === p.grado))),
    cierres: cierres_().filter(c => c.fecha.slice(0, 4) === anio && c.colegio === p.colegio && c.grado === p.grado)
  };
}

/* ================= asistencia ================= */

/**
 * Guarda cambios de asistencia. Repetir el mismo envío no duplica nada.
 * p.cambios = [{id, fecha, estado, hora, obs, ts, auto}]
 *   ts   = momento de la edición: si dos dispositivos cambian lo mismo, queda la edición más reciente.
 *   auto = vino de un escaneo: no pisa un Presente/Tarde que ya estaba.
 */
function guardar(p) {
  return conBloqueo_(() => guardar_([].concat(p.cambios || []), false));
}
function guardar_(cambios, soloFaltantes) {
  const alu = {};
  bajas_().concat(alumnos()).forEach(a => alu[a.id] = a);
  const idx = indice_(), tocados = {}, desconocidos = [], rechazados = [];
  const ahora = Date.now(), hoy = hoy_(), limite = Utilities.formatDate(new Date(ahora + 864e5), tz_(), 'yyyy-MM-dd');
  cambios.forEach(c => {
    const id = String((c && c.id) || ''), k = (c && c.fecha) + '|' + id;
    if (!c || !esFecha_(c.fecha) || c.fecha > limite || ESTADOS.indexOf(c.estado) < 0) { rechazados.push(k); return; }
    const a = alu[id] || (soloFaltantes && c.nombre ? c : null);
    if (!a) { desconocidos.push(k); return; }
    const vino = c.estado === 'Presente' || c.estado === 'Tarde';
    const ts = Math.min(Number(c.ts) || 0, ahora);
    const act = idx[k];
    if (act) {
      if (soloFaltantes) return;
      tocados[k] = tocados[k] || false;
      if (c.auto) {
        if (act.r.estado === 'Presente' || act.r.estado === 'Tarde') return;
      }
      if (ts < act.r.ts) return;
    }
    let hora = /^\d{2}:\d{2}$/.test(c.hora || '') ? c.hora : '';
    if (vino && !hora && c.fecha === hoy) hora = hora_();
    idx[k] = {
      hoja: act ? act.hoja : null, fila: act ? act.fila : null,
      // El curso queda como era el día del registro, aunque después el alumno cambie de división.
      r: {
        fecha: c.fecha, hora: vino ? hora : '', id: id,
        colegio: act ? act.r.colegio : limpio_(soloFaltantes && c.colegio || a.colegio), grado: act ? act.r.grado : limpio_(soloFaltantes && c.grado || a.grado),
        nombre: limpio_(soloFaltantes && c.nombre || a.nombre), estado: c.estado, obs: limpio_(c.obs, 200), ts: ts
      }
    };
    tocados[k] = true;
  });
  // Primero se agrega y al final se borra: si algo falla a mitad de camino no se pierde ningún registro.
  const nuevas = { Registros: [], Novedades: [] }, borrar = { Registros: [], Novedades: [] };
  Object.keys(tocados).forEach(k => {
    if (!tocados[k]) return;
    const x = idx[k], r = x.r, destino = (r.estado === 'Presente' || r.estado === 'Tarde') ? 'Registros' : 'Novedades';
    const fila = [r.fecha, r.hora, r.id, r.colegio, r.grado, r.nombre, r.estado, r.obs, String(r.ts)];
    if (x.hoja === destino) escribir_(hoja_(destino), x.fila, [fila]);
    else { nuevas[destino].push(fila); if (x.hoja) borrar[x.hoja].push(x.fila); }
  });
  ['Registros', 'Novedades'].forEach(h => agregarFilas_(hoja_(h), nuevas[h]));
  ['Registros', 'Novedades'].forEach(h => borrarFilas_(hoja_(h), borrar[h]));
  return { registros: Object.keys(tocados).map(k => idx[k].r), desconocidos: desconocidos, rechazados: rechazados };
}
function borrarFilas_(sh, filas) {
  filas.sort((a, b) => b - a).forEach(f => {
    if (sh.getMaxRows() <= sh.getFrozenRows() + 1) sh.insertRowsAfter(sh.getMaxRows(), 1); // no se puede borrar la última fila libre
    sh.deleteRow(f);
  });
}

/** Cierra el día de un curso y deja anotados los ausentes. Con p.reabrir lo vuelve a abrir. */
function cerrar(p) {
  return conBloqueo_(() => {
    if (!esFecha_(p.fecha)) throw new Error('Fecha inválida');
    const colegio = String(p.colegio || ''), grado = String(p.grado || '');
    const sh = hoja_('Cierres'), igual = c => c.fecha === p.fecha && c.colegio === colegio && c.grado === grado;
    const filas = filas_(sh, 4).map((r, i) => ({ fila: i + 2, fecha: txt_(r[0]), colegio: txt_(r[1]), grado: txt_(r[2]), hora: txt_(r[3], 'HH:mm') })).filter(igual);
    const idx = indice_();
    if (p.reabrir) {
      const quitar = [], ids = [];
      Object.keys(idx).forEach(k => {
        const x = idx[k];
        if (x.hoja === 'Novedades' && x.r.ts === 0 && x.r.estado === 'Ausente' && !x.r.obs && igual(x.r)) { quitar.push(x.fila); ids.push(x.r.id); }
      });
      borrarFilas_(hoja_('Novedades'), quitar);
      borrarFilas_(sh, filas.map(f => f.fila));
      return { cierre: null, registros: [], quitados: ids };
    }
    const lista = alumnos().filter(a => a.colegio === colegio && a.grado === grado);
    if (!lista.length) throw new Error('El curso no tiene alumnos');
    const faltan = lista.filter(a => !idx[p.fecha + '|' + a.id] && !(a.desde && a.desde > p.fecha))
      .map(a => ({ fecha: p.fecha, hora: '', id: a.id, colegio: colegio, grado: grado, nombre: a.nombre, estado: 'Ausente', obs: '', ts: 0 }));
    agregarFilas_(hoja_('Novedades'), faltan.map(r => [r.fecha, '', r.id, r.colegio, r.grado, r.nombre, r.estado, '', '0']));
    const hora = filas.length ? filas[0].hora : hora_();
    if (!filas.length) agregarFilas_(sh, [[p.fecha, colegio, grado, hora]]);
    return { cierre: { fecha: p.fecha, colegio: colegio, grado: grado, hora: hora }, registros: faltan, quitados: [] };
  });
}

/* ================= alumnos y cursos ================= */

function filaDe_(sh, id) {
  const i = filas_(sh, 1).findIndex(r => String(r[0]) === String(id));
  if (i < 0) throw new Error('No se encontró el alumno');
  return i + 2;
}

/** Agrega alumnos: p.colegio, p.grado, p.nombres = ['Pérez, Juana', ...] */
function agregar(p) {
  return conBloqueo_(() => {
    const colegio = limpio_(p.colegio), grado = limpio_(p.grado, 30);
    const nombres = [].concat(p.nombres || []).map(s => limpio_(s)).filter(Boolean);
    if (!colegio || !grado || !nombres.length) throw new Error('Faltan colegio, grado o nombres');
    const nuevas = nombres.map(n => [nuevoId_(), colegio, grado, n, hoy_()]);
    agregarFilas_(hoja_('Alumnos'), nuevas);
    return nuevas.map(r => ({ id: r[0], colegio: colegio, grado: grado, nombre: r[3], desde: r[4] }));
  });
}
/** Cambia nombre o curso. El ID (y por lo tanto el QR) no cambia. */
function editarAlumno(p) {
  return conBloqueo_(() => {
    const sh = hoja_('Alumnos'), fila = filaDe_(sh, p.id), v = sh.getRange(fila, 1, 1, 5).getValues()[0].map(x => txt_(x));
    const a = { id: v[0], colegio: limpio_(p.colegio) || v[1], grado: limpio_(p.grado, 30) || v[2], nombre: limpio_(p.nombre) || v[3], desde: v[4] };
    if (a.colegio !== v[1] || a.grado !== v[2]) a.desde = hoy_();
    escribir_(sh, fila, [[a.id, a.colegio, a.grado, a.nombre, a.desde]]);
    return a;
  });
}
/** Quita al alumno del curso y lo pasa a "Bajas": su historial se conserva y se puede recuperar. */
function borrarAlumno(p) {
  return conBloqueo_(() => {
    const sh = hoja_('Alumnos'), fila = filaDe_(sh, p.id), v = sh.getRange(fila, 1, 1, 5).getValues()[0].map(x => txt_(x));
    agregarFilas_(hoja_('Bajas'), [v.concat(hoy_())]);
    borrarFilas_(sh, [fila]);
    return { id: v[0], colegio: v[1], grado: v[2], nombre: v[3], desde: v[4], baja: hoy_() };
  });
}
function restaurarAlumno(p) {
  return conBloqueo_(() => {
    const sh = hoja_('Bajas'), fila = filaDe_(sh, p.id), v = sh.getRange(fila, 1, 1, 5).getValues()[0].map(x => txt_(x));
    agregarFilas_(hoja_('Alumnos'), [v]);
    borrarFilas_(sh, [fila]);
    return { id: v[0], colegio: v[1], grado: v[2], nombre: v[3], desde: v[4] };
  });
}

function guardarCurso(p) {
  return conBloqueo_(() => {
    const c = { colegio: limpio_(p.colegio), grado: limpio_(p.grado, 30) };
    if (!c.colegio || !c.grado) throw new Error('Faltan colegio o curso');
    if (cursos_().concat(alumnos()).some(x => x.colegio === c.colegio && x.grado === c.grado)) throw new Error('Ese curso ya existe');
    agregarFilas_(hoja_('Cursos'), [[c.colegio, c.grado]]);
    return c;
  });
}
/** Cambia el nombre de un curso en todas las hojas, historial incluido. */
function renombrarCurso(p) {
  return conBloqueo_(() => {
    const c = { colegio: limpio_(p.nuevoColegio), grado: limpio_(p.nuevoGrado, 30) };
    if (!c.colegio || !c.grado) throw new Error('Faltan colegio o curso');
    if (c.colegio === p.colegio && c.grado === p.grado) return c;
    if (cursos_().concat(alumnos()).some(x => x.colegio === c.colegio && x.grado === c.grado)) throw new Error('Ya existe un curso con ese nombre');
    [['Cursos', 1], ['Alumnos', 2], ['Bajas', 2], ['Cierres', 2], ['Registros', 4], ['Novedades', 4]].forEach(par => {
      const sh = hoja_(par[0]), n = sh.getLastRow() - 1;
      if (n < 1) return;
      const r = sh.getRange(2, par[1], n, 2);
      let cambio = false;
      const v = r.getValues().map(x => {
        if (String(x[0]) !== p.colegio || String(x[1]) !== p.grado) return x;
        cambio = true;
        return [c.colegio, c.grado];
      });
      if (cambio) r.setNumberFormat('@').setValues(v);
    });
    return c;
  });
}
function borrarCurso(p) {
  return conBloqueo_(() => {
    if (alumnos().some(a => a.colegio === p.colegio && a.grado === p.grado)) throw new Error('El curso tiene alumnos: primero pasalos a otro curso o quitalos');
    const sh = hoja_('Cursos');
    const filas = filas_(sh, 2).map((r, i) => (String(r[0]) === p.colegio && String(r[1]) === p.grado) ? i + 2 : 0).filter(Boolean);
    borrarFilas_(sh, filas);
    return { colegio: p.colegio, grado: p.grado };
  });
}

/* ================= copias de seguridad ================= */

function respaldo() {
  return { tipo: 'asistencia-qr', version: VERSION, creado: hoy_() + ' ' + hora_(), alumnos: alumnos(), bajas: bajas_(), cursos: cursos_(), registros: todos_(), cierres: cierres_() };
}
/** Recupera desde una copia: agrega solamente lo que falta. Nunca borra ni pisa datos actuales. */
function restaurar(p) {
  return conBloqueo_(() => {
    const lista = k => [].concat(p[k] || []).filter(x => x && typeof x === 'object');
    const f = v => esFecha_(v) ? v : '';
    const hay = {};
    alumnos().concat(bajas_()).forEach(a => hay[a.id] = 1);
    const nuevo = a => a.id && a.nombre && a.colegio && a.grado && !hay[a.id] && (hay[a.id] = 1);
    const al = lista('alumnos').filter(nuevo), ba = lista('bajas').filter(nuevo);
    const base = a => [limpio_(a.id, 40), limpio_(a.colegio), limpio_(a.grado, 30), limpio_(a.nombre), f(a.desde)];
    agregarFilas_(hoja_('Alumnos'), al.map(base));
    agregarFilas_(hoja_('Bajas'), ba.map(a => base(a).concat(f(a.baja))));
    const c = {}; cursos_().forEach(x => c[x.colegio + '|' + x.grado] = 1);
    const cu = lista('cursos').filter(x => x.colegio && x.grado && !c[x.colegio + '|' + x.grado] && (c[x.colegio + '|' + x.grado] = 1));
    agregarFilas_(hoja_('Cursos'), cu.map(x => [limpio_(x.colegio), limpio_(x.grado, 30)]));
    const z = {}; const kz = x => x.fecha + '|' + x.colegio + '|' + x.grado; cierres_().forEach(x => z[kz(x)] = 1);
    const ci = lista('cierres').filter(x => esFecha_(x.fecha) && x.colegio && x.grado && !z[kz(x)] && (z[kz(x)] = 1));
    agregarFilas_(hoja_('Cierres'), ci.map(x => [x.fecha, limpio_(x.colegio), limpio_(x.grado, 30), /^\d{2}:\d{2}$/.test(x.hora) ? x.hora : '']));
    const g = guardar_(lista('registros'), true);
    return { alumnos: al.length + ba.length, cursos: cu.length, cierres: ci.length, registros: g.registros.length };
  });
}

/* ================= acciones de la versión anterior (se mantienen) ================= */

/** Marca presentes. p.ids = lista de IDs escaneados, p.fecha = 'yyyy-MM-dd' (opcional). */
function marcar(p) {
  return conBloqueo_(() => {
    const fecha = fecha_(p.fecha), ids = [].concat(p.ids || []).map(String), hora = hora_();
    const idx = indice_(), vino = id => { const x = idx[fecha + '|' + id]; return !!x && x.hoja === 'Registros'; };
    const ts = Date.now(), r = guardar_(ids.map(id => ({ id: id, fecha: fecha, estado: 'Presente', hora: hora, ts: ts, auto: true })), false);
    const desconocidos = r.desconocidos.map(k => k.split('|')[1]);
    return { fecha: fecha, hora: hora, nuevos: ids.filter(id => !vino(id) && desconocidos.indexOf(id) < 0), repetidos: ids.filter(vino), desconocidos: desconocidos };
  });
}
/** Quita el presente de un alumno en una fecha (corrección manual). */
function desmarcar(p) {
  return conBloqueo_(() => {
    const fecha = fecha_(p.fecha), id = String(p.id), x = indice_()[fecha + '|' + id];
    if (x && x.hoja === 'Registros') borrarFilas_(hoja_('Registros'), [x.fila]);
    return { fecha: fecha, id: id };
  });
}
/** Registros de un mes: p.mes = 'yyyy-MM' */
function registros(p) {
  const mes = /^\d{4}-\d{2}$/.test(p.mes || '') ? p.mes : hoy_().slice(0, 7);
  return filas_(hoja_('Registros'), 3).map(r => ({ fecha: txt_(r[0]), hora: txt_(r[1], 'HH:mm'), id: txt_(r[2]) })).filter(r => r.fecha.slice(0, 7) === mes);
}

/** Ejecutá esta función una vez desde el editor: autoriza el acceso y crea las hojas nuevas. */
function autorizar() {
  Object.keys(CAB).forEach(hoja_);
  Logger.log(alumnos().length + ' alumnos. Todo listo.');
}
