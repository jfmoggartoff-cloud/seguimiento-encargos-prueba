/* Maqueta DSI-18. Todo corre en el navegador: no hay servidor de datos, ni IA, ni grabación real.
   Los permisos que se ven aquí son ilustrativos; en el producto los decide el servidor. */
(function () {
  'use strict';
  const DATOS = window.DATOS_EJEMPLO || window.DATOS_FICTICIOS;
  // IA (fase 1): solo con datos ficticios y con el servidor local, que guarda la clave.
  // En la versión publicada para pruebas la IA va siempre activa (IA_URL apunta a la función de Supabase).
  const IA = (!!window.IA_URL || /[?&]ia\b/.test(location.search)) && DATOS.origen === 'ficticio';
  async function llamarIA(pedido) {
    const cabeceras = { 'Content-Type': 'application/json' };
    if (window.IA_URL) {
      let codigo = localStorage.getItem('dsi18-codigo') || (window.prompt('Código de acceso de la prueba') || '').trim();
      localStorage.setItem('dsi18-codigo', codigo);
      cabeceras['x-codigo'] = codigo;
    }
    const r = await fetch(window.IA_URL || '/api/ia', { method: 'POST', headers: cabeceras, body: JSON.stringify(pedido) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) localStorage.removeItem('dsi18-codigo');
    if (r.ok) parado = false;
    if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
    return j.datos;
  }
  const iaTexto = {};                    // lo escrito o dictado, para no perderlo al redibujar
  let ocupada = false, respuestas = [], oido = null;
  const CLAVE = 'dsi18-v3-' + DATOS.origen + (IA ? '-ia' : '');
  const DIA = 864e5;
  const PE = 'pe', VISTA = 'vista';
  const NIVELES = { 2: 'Clave', 1: 'Importante', 0: 'Normal', '-1': 'Baja' };
  const AREAS = ['GG', 'DSI', 'DID', 'DEP', 'DPP', 'OCOIM'];
  const LIMITE = 220;          // caracteres del resumen en la tarjeta
  const UMBRAL = 90;           // píxeles que hay que deslizar para que la acción se aplique
  const TIPOS = { avance: 'Avancé', igual: 'Sigue igual', trabado: 'Estoy trabado', tercero: 'Espero a un tercero' };
  const TIPOS_HISTORIAL = { ...TIPOS, trabado: 'Trabado', tercero: 'Espera a un tercero', cumplido: 'Cumplido' };

  // ---------- Utilidades ----------
  const $ = (s, c) => (c || document).querySelector(s);
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoy = () => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; };
  const enDias = n => new Date(hoy().getTime() + n * DIA);
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const fecha = s => s ? new Date(s + 'T12:00:00') : null;
  const dias = s => Math.round((fecha(s) - hoy()) / DIA);
  const corta = s => s ? fecha(s).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' }) : 'sin fecha';
  const larga = s => fecha(s).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' });
  const nombreMes = m => new Date(2026, m - 1, 15).toLocaleDateString('es-PE', { month: 'long' });
  const relativo = s => { const n = dias(s); return n === 0 ? 'hoy' : n === 1 ? 'mañana' : n === -1 ? 'ayer' : n < 0 ? 'hace ' + -n + ' días' : 'en ' + n + ' días'; };
  const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);

  // ---------- Estado ----------
  const personas = DATOS.personas;

  function nuevoEncargo(campos) {
    return Object.assign({
      resultado: '', hitos: [], avances: [], situacion: 'curso', importancia: 0, reservado: false, vistas: [], comentarios: [],
      acceso: [], ocultarTitulo: true, verificar: true, accesos: [], revisado: false, cumplido: null
    }, campos);
  }

  function inicial() {
    const encargos = DATOS.encargos.map(e => nuevoEncargo({
      ...e,
      plazo: iso(enDias(e.plazo)),
      hitos: (e.hitos || []).map(h => ({ t: h.t, fecha: h.d == null ? '' : iso(enDias(h.d)), hecho: false })),
      avances: (e.avances || []).map(a => ({ fecha: iso(enDias(a.d)), tipo: a.tipo, texto: a.texto, autor: a.autor })),
      vistas: (e.vistas || []).map(d => iso(enDias(-d))),
      cumplido: e.cumplidoD == null ? null : iso(enDias(e.cumplidoD)),
      revisado: !!e.revisado
    }));
    // Historial ficticio, para probar los filtros de año, mes y orden.
    const conArea = personas.filter(p => p.areas && p.areas.length);
    [-24, -52, -95, -210, -385, -430].forEach((d, i) => {
      const p = conArea[i % conArea.length];
      encargos.push(nuevoEncargo({
        id: 'h' + (i + 1), titulo: 'Encargo archivado ficticio ' + (i + 1), area: p.areas[0], resp: p.id, seg: p.id,
        resultado: 'Ejemplo sin contenido real, para probar el historial.', plazo: iso(enDias(d + 3)),
        situacion: 'cumplido', cumplido: iso(enDias(d)), revisado: true
      }));
    });
    // Un comentario del PE de ejemplo.
    const alertas = [];
    const primero = encargos.find(e => e.situacion === 'curso' && !e.reservado);
    if (primero) {
      const texto = 'Ejemplo: quiero ver el cronograma en la próxima reunión.';
      primero.comentarios.push({ autor: PE, fecha: iso(enDias(-1)), texto });
      alertas.push({ para: primero.resp, id: primero.id, texto: 'El PE comentó en «' + primero.titulo + '»: ' + texto });
    }
    return { usuario: PE, encargos, propuestas: [], alertas, puntos: {}, pasos: {}, siguiente: 100 };
  }
  let S;
  try { S = JSON.parse(localStorage.getItem(CLAVE)); } catch (_) { S = null; }
  if (!S) S = inicial();
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(S)); } catch (_) { /* sin almacenamiento */ } };

  const abiertos = new Set();    // reservados ya verificados en esta sesión
  const expandidos = new Set();  // resúmenes abiertos con «Ver más»
  const marcados = new Set();    // responsables elegidos en «Por responsable»
  let aplicado = false;          // «Por responsable»: el selector se pliega al aplicar
  const hist = { anio: '', mes: '', orden: 'fecha' };
  let filtro = '', orden = 'importancia', reporte = null, grabacion = null, dictado = null, deshacer = null, importacion = null, fijo = null, claveFijo = '';
  let recorte = null, reloj = null, claves = 0;
  const cola = [];   // documentos en espera (no se guardan si se recarga)

  const persona = id => id === PE ? 'Presidente Ejecutivo' : id === VISTA ? 'Usuario de vista' : (personas.find(p => p.id === id) || { nombre: 'Por definir' }).nombre;
  const nombreCorto = id => { const n = persona(id).split(' '); return id === PE ? 'PE' : n.length > 3 ? n[0] + ' ' + n[n.length - 2] : n.join(' '); };
  const iniciales = id => nombreCorto(id).split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase();
  const esPE = () => S.usuario === PE;
  const esVista = () => S.usuario === VISTA;
  const esEditor = () => !esPE() && !esVista();
  const encargo = id => S.encargos.find(e => e.id === id);

  // ---------- Reglas ----------
  const puedeVer = (e, u = S.usuario) => !e.reservado || u === PE || u === e.resp || u === e.seg || e.acceso.includes(u);
  const puedeReportar = e => S.usuario === e.resp || S.usuario === e.seg;
  const activo = e => e.situacion !== 'cumplido';
  const hitoPendiente = e => e.hitos.find(h => !h.hecho);
  const ultimoAvance = e => e.avances.length ? e.avances.reduce((a, b) => a.fecha >= b.fecha ? a : b) : null;
  const sinReporte = e => { const a = ultimoAvance(e); return !a || dias(a.fecha) < -7; };

  function senal(e) {
    if (e.situacion === 'cumplido') return e.revisado ? ['gris', 'En historial'] : ['verde', 'Cumplido, por revisar'];
    if (e.decision && !e.decision.respuesta) return ['rojo', esPE() ? 'Espera su decisión' : 'Espera decisión del PE'];
    if (dias(e.plazo) < 0) return ['rojo', 'Vencido ' + relativo(e.plazo)];
    if (e.situacion === 'trabado') return ['rojo', 'Trabado'];
    const h = hitoPendiente(e);
    if (h && h.fecha && dias(h.fecha) < 0) return ['ambar', 'Hito atrasado'];
    if (sinReporte(e)) return ['ambar', 'Sin reporte'];
    if (e.situacion === 'tercero') return ['gris', 'Espera a un tercero'];
    if (dias(e.plazo) <= 7) return ['ambar', 'Vence ' + relativo(e.plazo)];
    return ['verde', 'Al día'];
  }

  // Interés: cada vez que el PE abre un encargo suma 1; pierde la mitad cada 7 días.
  const interes = e => e.vistas.reduce((s, f) => s + Math.pow(0.5, -dias(f) / 7), 0);
  const revisaSeguido = e => e.importancia === 0 && interes(e) >= 2.5;
  const rango = e => e.importancia + (revisaSeguido(e) ? 0.5 : 0);
  const claveFecha = e => { const h = hitoPendiente(e); return (h && h.fecha) || e.plazo; };
  const natural = (a, b) => rango(b) - rango(a) || interes(b) - interes(a) || claveFecha(a).localeCompare(claveFecha(b));
  // Para el PE el orden queda fijo mientras mira la pantalla; si cambia, se le ofrece «Actualizar el orden».
  function ordenar(lista) {
    return lista.slice().sort((a, b) => {
      if (!esPE()) return claveFecha(a).localeCompare(claveFecha(b)) || b.importancia - a.importancia;
      return fijo && fijo.has(a.id) && fijo.has(b.id) ? fijo.get(a.id) - fijo.get(b.id) : natural(a, b);
    });
  }

  // Puntos (reglas fijas, sin IA). Para pasar del nivel n al siguiente: 20 + n puntos.
  function puntuar(n) { S.puntos[S.usuario] = (S.puntos[S.usuario] || 0) + n; }
  function nivel(p) { let n = 1; while (n < 100 && p >= 20 + n) { p -= 20 + n; n++; } return { n, resto: p, meta: 20 + n }; }

  function registrarAvance(e, tipo, texto) {
    const hoyIso = iso(hoy());
    const yaHoy = e.avances.some(a => a.fecha === hoyIso && a.autor === S.usuario);
    e.avances.push({ fecha: hoyIso, tipo, texto, autor: S.usuario });
    if (tipo === 'trabado') e.situacion = 'trabado';
    else if (tipo === 'tercero') e.situacion = 'tercero';
    else if (tipo === 'avance') e.situacion = 'curso';
    if (!yaHoy) puntuar(3);
    hecho('reportar');
  }

  const nombreEnAviso = e => e.reservado && e.ocultarTitulo ? 'un encargo reservado' : '«' + e.titulo + '»';
  const misAlertas = () => S.alertas.filter(a => a.para === S.usuario && !a.leida);

  // ---------- Avisos ----------
  function avisar(texto, conDeshacer) {
    const a = $('#aviso');
    a.innerHTML = '<span>' + esc(texto) + '</span>' + (conDeshacer ? '<button class="btn chico" data-accion="deshacer">Deshacer</button>' : '');
    a.classList.add('ver');
    clearTimeout(avisar.t);
    avisar.t = setTimeout(() => a.classList.remove('ver'), conDeshacer ? 6000 : 3000);
  }
  function recordarPara() { deshacer = JSON.stringify(S); }

  // ---------- Piezas ----------
  const ICONOS = {
    hoy: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>',
    lista: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    reunion: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    mas: '<path d="M12 5v14M5 12h14"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    nivel: '<path d="M4 18a8 8 0 1 1 16 0M12 18l4-5"/>',
    editar: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
    subir: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    bajar: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    campana: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
    candado: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    comentario: '<path d="M4 5h16v11H9l-5 4z"/>',
    pregunta: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01"/>',
    importar: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>'
  };
  const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n]}</svg>`;
  const celebrar = (t, p, accion) => `<div class="celebra"><div class="marca-logro" aria-hidden="true"></div><h3>${t}</h3><p>${p}</p>${accion || ''}</div>`;
  const franja = (href, texto, ok) => `<a class="franja ${ok ? 'ok' : ''}" href="${href}"><span class="punto"></span><span>${texto}</span><span class="ir" aria-hidden="true">→</span></a>`;
  const rapidas = (campo, textos) => `<div class="rapidas" role="group" aria-label="Respuestas rápidas">${textos.map(x => `<button type="button" class="rapida" data-accion="rellenar" data-campo="${campo}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;

  const AYUDA = {
    hoy: 'Lo que necesita de usted, primero. Toque un encargo para ver el detalle.',
    encargos: 'Todo lo encargado. Elija cómo ordenarlo.',
    mis: 'Sus encargos, por la fecha del próximo paso. Reporte desde cada tarjeta.',
    todos: 'Los encargos de todos. Para reportar, use «Mis encargos».',
    historial: 'Lo ya cumplido. Filtre por año y mes.',
    reunion: 'Primero grabe; después confirme los encargos que salgan.',
    cumplidos: 'Lo que dieron por cumplido. Comente, o apruebe para archivarlo.',
    reporte: 'Un toque por encargo.',
    dictado: 'Un solo audio para contar todo lo avanzado.',
    nuevo: 'Elija cómo crearlo.',
    importar: 'Traiga su lista anterior desde Excel o un archivo CSV.',
    nivel: 'Su foto y su avance. No se compara con nadie.'
  };

  // Primeros pasos: se marcan solos al usar la aplicación.
  const PASOS = {
    pe: [['abrir', 'Abra un encargo', '#encargos'], ['priorizar', 'Marque cuál le importa más', '#encargos'], ['reunion', 'Grabe una reunión o un dictado', '#reunion']],
    editor: [['reportar', 'Reporte un avance', '#encargos'], ['dictado', 'Cuente todo en un solo audio', '#dictado'], ['cumplir', 'Marque un hito o un encargo cumplido', '#encargos']]
  };
  function hecho(k) { if (!S.pasos) S.pasos = {}; (S.pasos[S.usuario] = S.pasos[S.usuario] || {})[k] = true; }
  function pasos() {
    const mios = (S.pasos || {})[S.usuario] || {}, l = PASOS[esPE() ? 'pe' : 'editor'];
    const n = l.filter(p => mios[p[0]]).length;
    if (mios.oculto || n === l.length) return '';
    return `<details class="pasos"><summary class="cabeza"><span>Primeros pasos · ${n} de ${l.length}</span></summary>
      <ol>${l.map(([k, texto, href], i) => `<li class="${mios[k] ? 'hecho' : ''}"><a href="${href}"><i>${mios[k] ? '✓' : i + 1}</i><span>${texto}</span></a></li>`).join('')}</ol><button class="btn chico" data-accion="ocultarPasos">Ocultar estos pasos</button></details>`;
  }

  const chip = ([c, t]) => `<span class="chip ${c}">${esc(t)}</span>`;
  const chipImp = e => e.importancia ? `<span class="chip imp${e.importancia}">${e.importancia > 0 ? '★ ' : ''}${NIVELES[e.importancia]}</span>`
    : (esPE() && revisaSeguido(e) ? '<span class="chip imp1">Lo revisa seguido</span>' : '');
  const chips = e => `<span class="chips">${chip(senal(e))}${chipImp(e)}${e.reservado ? '<span class="chip candado">' + ic('candado') + 'Reservado</span>' : ''}</span>`;
  // El papel de quien mira (responsable o soporte) es una función, no un estado: va aparte y arriba.
  const miRol = e => !esEditor() ? '' : e.resp === S.usuario ? 'resp' : e.seg === S.usuario ? 'soporte' : '';
  const banda = r => r ? `<p class="rol rol-${r}">${ic(r === 'resp' ? 'check' : 'comentario')}<span>${r === 'resp' ? '<b>Usted es responsable</b>' : '<b>Usted da soporte</b> · hace el seguimiento'}</span></p>` : '';
  const apoyaA = e => `<span class="apoya">Responsable: <b>${esc(nombreCorto(e.resp))}</b></span>`;
  const oculto = e => e.reservado && e.verificar && !abiertos.has(e.id);
  const titulo = e => oculto(e) ? 'Encargo reservado' : e.titulo;
  // La foto ayuda a reconocer a la persona; si no hay, sus iniciales.
  const avatar = id => (S.fotos || {})[id] ? `<img class="avatar" src="${S.fotos[id]}" alt="">` : `<i aria-hidden="true">${esc(iniciales(id))}</i>`;

  function anillo(hechos, total) {
    const resto = total ? 100 - Math.round(hechos / total * 100) : 0;
    return `<svg class="aro" viewBox="0 0 36 36" role="img" aria-label="${hechos} de ${total}"><circle cx="18" cy="18" r="15.9"/><circle class="lleno" cx="18" cy="18" r="15.9" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${resto}"/><text x="18" y="22">${hechos}/${total}</text></svg>`;
  }
  function semanaAnillo(total, faltan) {
    if (!total) return '';
    const dentro = `${anillo(total - faltan, total)}<span><b>${faltan ? 'Reporte semanal' : 'Semana al día'}</b><br>${faltan ? 'Falta ' + plural(faltan, 'encargo', 'encargos') + ', menos de 2 minutos' : 'Todo lo suyo está reportado'}</span>`;
    return faltan ? `<a class="franja semana" href="#reporte">${dentro}<span class="ir" aria-hidden="true">→</span></a>` : `<div class="franja semana">${dentro}</div>`;
  }

  // Documentos: simulado. Solo se anota el nombre y el tamaño; el archivo no se lee ni se envía.
  const peso = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
  const enCola = c => `<li data-cola="${c.clave}"><span>${esc(c.nombre)}<small>${peso(c.tam)}</small></span><progress max="100" value="${c.pct}" aria-label="Avance de ${esc(c.nombre)}"></progress></li>`;
  function documentos(e) {
    const puede = activo(e) && (puedeReportar(e) || esPE());
    const listos = e.docs || [], pendientes = cola.filter(c => c.id === e.id);
    return `<h3>Documentos</h3>
      <ul class="archivos">${listos.map((d, i) => `<li><span>${esc(d.nombre)}<small>${peso(d.tam)} · ${esc(nombreCorto(d.autor))} · ${esc(corta(d.fecha))}</small></span>${d.autor === S.usuario ? `<button class="enlazado" data-accion="quitarDoc" data-id="${e.id}" data-v="${i}">Quitar</button>` : ''}</li>`).join('')}${pendientes.map(enCola).join('')}${!listos.length && !pendientes.length ? '<li><i>Sin documentos.</i></li>' : ''}</ul>
      ${puede ? `<label class="soltar" data-soltar="doc" data-id="${e.id}">${ic('importar')}<b>Arrastre aquí el entregable</b><span>o toque para elegirlo (simulado: el archivo no sale de su equipo)</span><input type="file" multiple data-cambio="docs" data-id="${e.id}"></label>` : ''}`;
  }
  function encolar(id, archivos) {
    [...archivos].slice(0, 10).forEach(f => cola.push({ clave: ++claves, id, nombre: f.name, tam: f.size, pct: 0, autor: S.usuario }));
    dibujar();
    if (!reloj) reloj = setInterval(avanzarCola, 120);
  }
  function avanzarCola() {
    const c = cola[0];
    if (!c) { clearInterval(reloj); reloj = null; return; }
    c.pct = Math.min(100, c.pct + 20);
    const barra = $(`[data-cola="${c.clave}"] progress`);
    if (barra) barra.value = c.pct;
    if (c.pct < 100) return;
    cola.shift();
    const e = encargo(c.id);
    if (e) { (e.docs = e.docs || []).push({ nombre: c.nombre, tam: c.tam, autor: c.autor, fecha: iso(hoy()) }); avisar('Documento agregado (simulado).'); }
    guardar();
    dibujar();
  }

  // Foto propia: se recorta en el navegador y queda solo en este equipo.
  function abrirRecorte(archivo) {
    if (!archivo.type.startsWith('image/')) { avisar('Elija una imagen.'); return; }
    const img = new Image();
    img.onload = () => {
      recorte = { img, z: 1, x: 0, y: 0 };
      abrirCapa(`<h2>Ajustar mi foto</h2><p class="ayuda">Arrastre para centrar el rostro y acerque si hace falta.</p>
        <canvas id="lienzo" width="240" height="240" tabindex="0" aria-label="Vista previa. Use las flechas para centrar."></canvas>
        <label>Acercar<input type="range" min="1" max="3" step="0.05" value="1" id="zoom"></label>
        <div class="acciones centro"><button class="btn primario" data-accion="guardarFoto">Usar esta foto</button></div>`);
      pintarRecorte();
    };
    img.onerror = () => avisar('No se pudo leer la imagen.');
    img.src = URL.createObjectURL(archivo);
  }
  function pintarRecorte() {
    const lienzo = $('#lienzo');
    if (!lienzo || !recorte) return;
    const { img, z } = recorte, escala = 240 / Math.min(img.width, img.height) * z, an = img.width * escala, al = img.height * escala;
    const tope = (v, d) => Math.max(-(d - 240) / 2, Math.min((d - 240) / 2, v));
    recorte.x = tope(recorte.x, an); recorte.y = tope(recorte.y, al);
    const c = lienzo.getContext('2d');
    c.clearRect(0, 0, 240, 240);
    c.drawImage(img, (240 - an) / 2 + recorte.x, (240 - al) / 2 + recorte.y, an, al);
  }

  // Confeti breve al cerrar algo. No aparece si el equipo pide reducir el movimiento.
  function confeti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const capa = document.createElement('div');
    capa.className = 'confeti'; capa.setAttribute('aria-hidden', 'true');
    const colores = ['#E1261D', '#575756', '#9FA1A2', '#2E7D4F'];
    for (let i = 0; i < 48; i++) {
      const p = document.createElement('i');
      p.style.cssText = `left:${Math.random() * 100}%;background:${colores[i % 4]};animation-delay:${Math.random() * .3}s;--giro:${Math.random() * 720 - 360}deg;--lado:${Math.random() * 80 - 40}px`;
      capa.appendChild(p);
    }
    document.body.appendChild(capa);
    setTimeout(() => capa.remove(), 1900);
  }

  const responsable = e => `<span class="resp">${avatar(e.resp)}<b>${esc(nombreCorto(e.resp))}</b></span>`;

  // La tarjeta siempre muestra un resumen; el texto completo se abre con «Ver más».
  function resumen(e) {
    const h = hitoPendiente(e);
    if (!h) return '<p class="resumen"><i>Sin próximo hito</i></p>';
    const abierto = expandidos.has(e.id), largo = h.t.length > LIMITE + 30;   // no se corta por unas pocas letras
    let texto = h.t;
    if (largo && !abierto) { const corte = h.t.slice(0, LIMITE); texto = corte.slice(0, corte.lastIndexOf(' ')).replace(/[,;:.]$/, '') + '…'; }
    return `<p class="resumen"><b>${h.fecha ? esc(corta(h.fecha)) : 'Hito'}:</b> ${esc(texto)}${largo ? ` <button class="mas" data-accion="vermas" data-id="${e.id}" aria-expanded="${abierto}">${abierto ? 'Ver menos' : 'Ver más'}</button>` : ''}</p>`;
  }

  const botonesReporte = e => `<button class="btn" data-accion="avance" data-id="${e.id}">${ic('editar')}Reportar</button>
    <button class="btn" data-accion="vozUno" data-id="${e.id}">${ic('mic')}Reportar con voz</button>
    <button class="btn listo" data-accion="cumplir" data-id="${e.id}">${ic('check')}Marcar cumplido</button>`;
  // En el celular van en dos filas de dos: importancia arriba; comentar y alertar abajo.
  const botonesPE = e => `<div class="acc-pe"><button class="btn" data-accion="subir" data-id="${e.id}" ${e.importancia >= 2 ? 'disabled' : ''}>${ic('subir')}Más importante</button>
    <button class="btn" data-accion="bajar" data-id="${e.id}" ${e.importancia <= -1 ? 'disabled' : ''}>${ic('bajar')}Menos</button>
    <button class="btn b-comentar" data-accion="nota" data-id="${e.id}">${ic('comentario')}Comentar</button>
    <button class="btn b-alertar" data-accion="alertar" data-id="${e.id}">${ic('campana')}Alertar</button></div>`;

  function tarjeta(e, op = {}) {
    const botones = [];
    if (op.reportar && puedeReportar(e) && activo(e) && !oculto(e)) botones.push(botonesReporte(e));
    if (esPE() && activo(e)) botones.push(botonesPE(e));
    const destino = '#' + ruta()[0] + '/' + e.id;
    const delPE = e.comentarios.filter(c => c.autor === PE).slice(-1)[0];
    // op.de: tarjeta agrupada bajo una persona (su nombre ya está en el título del grupo).
    const rol = op.de ? (e.resp === op.de ? 'resp' : 'soporte') : miRol(e);
    const cabeza = op.de ? (rol === 'resp' ? '' : apoyaA(e)) : rol && ruta()[0] === 'encargos' ? (rol === 'resp' ? '' : apoyaA(e)) : responsable(e);
    return `<article class="tarjeta ${rol ? 'como-' + rol : ''}" data-id="${e.id}" data-abrir="${destino}" ${esPE() && activo(e) ? 'data-deslizar' : ''}>
      ${op.de ? '' : banda(rol)}<a href="${destino}" class="enlace">${cabeza}<h3>${esc(titulo(e))}</h3></a>
      ${chips(e)}
      ${oculto(e) ? '<p class="resumen">Ábralo para verificar su identidad.</p>' : resumen(e)}
      ${delPE && !oculto(e) && puedeReportar(e) ? `<p class="del-pe">${ic('comentario')}<span><b>El PE comentó:</b> ${esc(delPE.texto)}</span></p>` : ''}
      <small>${esc(e.area)} · plazo ${esc(corta(e.plazo))}${(e.docs || []).length ? ' · ' + plural(e.docs.length, 'documento', 'documentos') : ''}</small>
      ${botones.length ? '<div class="acciones">' + botones.join('') + '</div>' : ''}
    </article>`;
  }
  const lista = (es, op, vacio) => es.length ? es.map(e => tarjeta(e, op)).join('') : `<p class="vacio">${esc(vacio || 'Nada por aquí.')}</p>`;
  const visibles = () => S.encargos.filter(e => puedeVer(e));

  function pestanas() {
    const r = ruta()[0];
    const items = esEditor() ? [['encargos', 'Mis encargos'], ['todos', 'Encargos de todos'], ['historial', 'Historial']] : [['encargos', 'Activos'], ['historial', 'Historial']];
    return `<div class="pestanas">${items.map(([k, t]) => `<a href="#${k}" class="${r === k ? 'on' : ''}">${t}</a>`).join('')}</div>`;
  }

  // ---------- Pantallas ----------
  function vistaHoy() {
    const v = visibles().filter(activo);
    const grupos = {
      decision: v.filter(e => e.decision && !e.decision.respuesta),
      vencido: v.filter(e => dias(e.plazo) < 0),
      trabado: v.filter(e => e.situacion === 'trabado'),
      sin: v.filter(sinReporte)
    };
    const porRevisar = visibles().filter(e => e.situacion === 'cumplido' && !e.revisado);
    const cifra = (k, t) => `<button class="cifra ${filtro === k ? 'activa' : ''} ${k !== 'sin' && grupos[k].length ? 'alerta' : ''}" aria-pressed="${filtro === k}" data-accion="filtro" data-v="${k}"><b>${grupos[k].length}</b><span>${t}</span></button>`;
    // Lo que espera decisión ya se muestra arriba, en su bloque: no se repite en la lista.
    const necesita = ordenar([...new Set([...grupos.vencido, ...grupos.trabado, ...grupos.sin])].filter(e => !grupos.decision.includes(e)));
    const decisiones = filtro ? '' : grupos.decision.map(e => `<div class="decision">${responsable(e)}<a class="enlace" href="#hoy/${e.id}"><small>${esc(titulo(e))}</small></a>
        ${oculto(e) ? `<p><a href="#hoy/${e.id}">Abrir para verificar y decidir</a></p>` : `<p>${esc(e.decision.pregunta)}</p><div class="acciones">${e.decision.opciones.map((o, i) => `<button class="btn primario" data-accion="decidir" data-id="${e.id}" data-v="${i}">${esc(o)}</button>`).join('')}</div>`}</div>`).join('');
    return `<h1>Hoy <span>${esc(corta(iso(hoy())))}</span></h1>
      ${pasos()}<div class="cifras">${cifra('decision', 'Esperan su decisión')}${cifra('vencido', 'Vencidos')}${cifra('trabado', 'Trabados')}${cifra('sin', 'Sin reporte')}</div>
      ${S.propuestas.length ? franja('#reunion', plural(S.propuestas.length, 'encargo de la reunión grabada', 'encargos de la reunión grabada') + ' por confirmar') : ''}
      ${porRevisar.length ? franja('#cumplidos', plural(porRevisar.length, 'encargo cumplido', 'encargos cumplidos') + ' por revisar', true) : ''}
      <h2>${filtro ? 'Filtrado <button class="btn chico" data-accion="filtro" data-v="">Quitar filtro</button>' : 'Necesita de usted'}</h2>
      ${decisiones}
      ${filtro ? lista(ordenar(grupos[filtro])) : necesita.length ? lista(necesita) : grupos.decision.length ? '' : celebrar('Todo al día', 'Nada espera su atención hoy.')}
      <h2>En su radar <small>Clave, importantes y lo que más revisa</small></h2>
      ${lista(ordenar(v.filter(e => rango(e) > 0 && !necesita.includes(e) && !grupos.decision.includes(e))), {}, 'Deslice un encargo a la derecha, o toque «Más importante», para traerlo aquí.')}`;
  }

  // Lista completa: PE y vista en «Encargos»; editores en «Encargos de todos».
  function vistaTodos() {
    const v = visibles().filter(activo);
    const control = `<div class="pestanas sub">${[['importancia', esPE() ? 'Por importancia' : 'Por fecha'], ['area', 'Por área'], ['resp', 'Por responsable']].map(([k, t]) => `<button class="${orden === k ? 'on' : ''}" data-accion="orden" data-v="${k}" aria-pressed="${orden === k}">${t}</button>`).join('')}</div>`;
    let cuerpo;
    if (orden === 'area') {
      cuerpo = AREAS.concat([...new Set(v.map(e => e.area))].filter(a => !AREAS.includes(a)))
        .map(a => { const g = v.filter(e => e.area === a); return g.length ? `<h2>${esc(a)}</h2>` + lista(ordenar(g)) : ''; }).join('');
    } else if (orden === 'resp') {
      const cargo = id => v.filter(e => e.resp === id), apoyo = id => v.filter(e => e.seg === id && e.resp !== id);
      if (!aplicado) {
        cuerpo = `<fieldset class="filtro-resp"><legend>Elija una o varias personas y toque «Aplicar»</legend>
          ${personas.map(p => `<label class="persona"><input type="checkbox" data-cambio="marca" data-v="${p.id}" ${marcados.has(p.id) ? 'checked' : ''}><span class="resp">${avatar(p.id)}</span><span><b>${esc(nombreCorto(p.id))}</b><em>${cargo(p.id).length} a cargo · ${apoyo(p.id).length} soporte</em></span></label>`).join('')}
          <div class="aplicar"><button class="btn primario" data-accion="aplicarResp">${marcados.size ? 'Aplicar (' + plural(marcados.size, 'persona', 'personas') + ')' : 'Aplicar (todas)'}</button>${marcados.size ? '<button class="btn" data-accion="ninguno">Quitar selección</button>' : ''}</div></fieldset>`;
      } else {
        const elegidas = personas.filter(p => marcados.size ? marcados.has(p.id) : cargo(p.id).length || apoyo(p.id).length);
        const bloque = (p, l, rol, t) => l.length ? `<h3 class="sub-rol rol-${rol}">${t} <small>${l.length}</small></h3>` + lista(ordenar(l), { de: p.id }) : '';
        cuerpo = `<div class="filtro-puesto"><span>Viendo: <b>${marcados.size ? esc(elegidas.map(p => nombreCorto(p.id)).join(', ')) : 'todas las personas'}</b></span><button class="btn chico" data-accion="cambiarResp">Cambiar</button></div>`
          + elegidas.map(p => `<h2 class="persona-titulo">${avatar(p.id)}<span>${esc(persona(p.id))}</span></h2>` + (bloque(p, cargo(p.id), 'resp', 'Como responsable') + bloque(p, apoyo(p.id), 'soporte', 'De soporte (seguimiento)') || '<p class="vacio">Sin encargos activos.</p>')).join('');
      }
    } else cuerpo = lista(ordenar(v));
    return `<h1>Encargos</h1>${pestanas()}${control}${esPE() ? '<a class="btn primario" href="#nuevo">' + ic('mas') + 'Nuevo encargo</a><p class="ayuda">Deslice a la derecha si le importa más; a la izquierda si le importa menos.</p>' : ''}${cuerpo}`;
  }

  // Inicio del editor: avisos y comentarios del PE, reporte semanal y sus encargos por fecha.
  function vistaMis() {
    const mios = visibles().filter(e => e.resp === S.usuario || e.seg === S.usuario);
    const act = ordenar(mios.filter(activo));
    const alertas = misAlertas();
    const pendientes = paraReporte().length;
    const porFecha = l => {
      const atrasado = l.filter(e => dias(claveFecha(e)) < 0 || dias(e.plazo) < 0);
      const semana = l.filter(e => !atrasado.includes(e) && dias(claveFecha(e)) <= 7);
      const despues = l.filter(e => !atrasado.includes(e) && !semana.includes(e));
      return [['Atrasado', atrasado], ['Esta semana', semana], ['Después', despues]].filter(g => g[1].length).map(g => `<h3 class="cuando-grupo">${g[0]}</h3>${lista(g[1], { reportar: true })}`).join('');
    };
    const aCargo = act.filter(e => e.resp === S.usuario), deSoporte = act.filter(e => e.resp !== S.usuario);
    const cuerpo = !act.length ? celebrar('Está al día', 'No tiene encargos pendientes, ni como responsable ni de soporte.')
      : `<h2 class="seccion-rol">A mi cargo <small>Responsable · ${aCargo.length}</small></h2>${aCargo.length ? porFecha(aCargo) : celebrar('Está al día', 'No tiene encargos pendientes a su cargo.')}`
        + (deSoporte.length ? `<h2 class="seccion-rol">De soporte <small>Hago seguimiento · ${deSoporte.length}</small></h2><p class="ayuda">El responsable es otra persona; usted acompaña y puede reportar.</p>${porFecha(deSoporte)}` : '');
    return `<h1>Mis encargos <span>por fecha</span></h1>${pestanas()}
      ${act.length ? pasos() : ''}${alertas.length ? `<h2>Del Presidente</h2>${alertas.map((a, i) => `<div class="franja alerta"><span class="punto"></span><span>${esc(a.texto)}</span><span class="botones">${a.id && encargo(a.id) ? `<a class="btn chico" href="#encargos/${a.id}">Ver</a>` : ''}<button class="btn chico" data-accion="leida" data-v="${i}">Entendido</button></span></div>`).join('')}` : ''}
      ${semanaAnillo(aCargo.length, pendientes)}
      ${cuerpo}`;
  }

  const vistaEncargos = () => esEditor() ? vistaMis() : vistaTodos();

  function vistaHistorial() {
    const todos = visibles().filter(e => e.situacion === 'cumplido');
    const anios = [...new Set(todos.map(e => e.cumplido.slice(0, 4)))].sort().reverse();
    const meses = [...new Set(todos.filter(e => !hist.anio || e.cumplido.startsWith(hist.anio)).map(e => +e.cumplido.slice(5, 7)))].sort((a, b) => a - b);
    const v = todos.filter(e => (!hist.anio || e.cumplido.startsWith(hist.anio)) && (!hist.mes || +e.cumplido.slice(5, 7) === +hist.mes))
      .sort((a, b) => b.cumplido.localeCompare(a.cumplido));
    const sel = (k, t, ops) => `<label>${t}<select data-cambio="hist" data-v="${k}">${ops.map(([val, txt]) => `<option value="${val}" ${String(hist[k]) === String(val) ? 'selected' : ''}>${esc(txt)}</option>`).join('')}</select></label>`;
    const grupos = hist.orden === 'fecha' ? null
      : [...new Set(v.map(e => hist.orden === 'resp' ? persona(e.resp) : e.area))].sort((a, b) => a.localeCompare(b, 'es'));
    const fila = e => `<p class="cuando">Cumplido el ${esc(larga(e.cumplido))}</p>${tarjeta(e)}`;
    const cuerpo = !v.length ? '<p class="vacio">No hay encargos archivados con ese filtro.</p>'
      : grupos ? grupos.map(g => `<h2>${esc(g)}</h2>${v.filter(e => (hist.orden === 'resp' ? persona(e.resp) : e.area) === g).map(fila).join('')}`).join('')
        : v.map(fila).join('');
    return `<h1>${esEditor() ? 'Historial' : 'Encargos'}</h1>${pestanas()}
      <div class="filtros">${sel('anio', 'Año', [['', 'Todos'], ...anios.map(a => [a, a])])}${sel('mes', 'Mes', [['', 'Todos'], ...meses.map(m => [m, nombreMes(m)])])}${sel('orden', 'Ordenar por', [['fecha', 'Fecha'], ['resp', 'Responsable'], ['area', 'Área']])}</div>
      <p class="ayuda">${plural(v.length, 'encargo', 'encargos')}</p>${cuerpo}`;
  }

  function vistaCumplidos() {
    const v = visibles().filter(e => e.situacion === 'cumplido' && !e.revisado);
    return `<h1>Cumplidos por revisar</h1>
      ${v.map(e => `<div class="revision">${tarjeta(e)}
        ${oculto(e) ? '' : `${comentarios(e)}<div class="acciones"><button class="btn primario" data-accion="aprobarCumplido" data-id="${e.id}">Aprobar y archivar</button><button class="btn" data-accion="reabrir" data-id="${e.id}">Reabrir</button></div>`}</div>`).join('') || celebrar('Revisión al día', 'No hay cumplidos pendientes.')}
      <p><a href="#historial">Ver historial →</a></p>`;
  }

  const comentarios = e => `<div class="comentarios">
      ${e.comentarios.map((c, i) => `<p><b>${esc(nombreCorto(c.autor))}</b> <small>${esc(corta(c.fecha))}</small>${c.autor === S.usuario ? ` <button class="enlazado" data-accion="corregir" data-id="${e.id}" data-v="comentarios:${i}">Corregir</button>` : ''}<br>${esc(c.texto)}${c.audio ? `<br><button type="button" class="btn chico" data-accion="escuchar" data-v="${c.audio}">▶ Escuchar nota de voz</button>` : ''}</p>`).join('')}
      <button type="button" class="btn" data-accion="nota" data-id="${e.id}">${ic('mic')}Comentar con voz</button>
      <form data-form="comentar" data-id="${e.id}"><div class="campo"><input name="texto" placeholder="Escribir un comentario" aria-label="Comentario" required maxlength="500"><button class="btn">Enviar</button></div>
      ${esPE() ? rapidas('texto', ['Conforme.', 'Amplíe el detalle.', 'Lo vemos en la reunión.']) : ''}</form>
    </div>`;

  function ficha(id) {
    const e = encargo(id);
    if (!e || !puedeVer(e)) return '<p class="vacio">No tiene acceso a este encargo.</p>';
    const volver = `<a class="volver" href="#${ruta()[0]}">← Volver</a>`;
    if (oculto(e)) return `${volver}<div class="bloqueo"><div class="candadote">${ic('candado')}</div><h2>Encargo reservado</h2>
      <p>En la versión real se pedirá volver a verificar su identidad institucional. En la maqueta basta un toque.</p>
      <button class="btn primario" data-accion="verificar" data-id="${e.id}">Verificar y abrir (simulado)</button></div>`;
    const act = activo(e);
    const d = e.decision;
    return `${volver}<div class="ficha">
      ${banda(miRol(e))}${responsable(e)}
      <h2>${esc(e.titulo)}</h2>${chips(e)}
      <dl><dt>Área</dt><dd>${esc(e.area)}</dd><dt>Responsable</dt><dd>${esc(persona(e.resp))}</dd><dt>Seguimiento</dt><dd>${esc(persona(e.seg))}</dd>
      <dt>Plazo</dt><dd>${esPE() && act ? `<input type="date" value="${e.plazo}" data-cambio="plazo" data-id="${e.id}" aria-label="Plazo">` : esc(corta(e.plazo))}</dd></dl>
      <div class="acciones">
        ${act && puedeReportar(e) ? `${botonesReporte(e)}<button class="btn" data-accion="pedir" data-id="${e.id}">${ic('pregunta')}Pedir decisión</button>` : ''}
        ${esPE() && act ? botonesPE(e) : ''}
        ${esPE() || S.usuario === e.resp ? `<button class="btn" data-accion="editarDatos" data-id="${e.id}">${ic('editar')}Corregir datos</button>` : ''}
        ${esPE() || S.usuario === e.resp ? `<details class="mas-op"><summary class="btn">Más opciones</summary><button class="btn" data-accion="reserva" data-id="${e.id}">${ic('candado')}${e.reservado ? 'Editar reserva' : 'Reservar'}</button></details>` : ''}
      </div>
      <h3>Resultado esperado</h3><p>${esc(e.resultado) || '<i>Por definir</i>'}</p>
      <h3>Hitos</h3><ul class="hitos">${e.hitos.map((h, i) => `<li class="${h.hecho ? 'hecho' : ''}"><label><input type="checkbox" ${h.hecho ? 'checked' : ''} ${act && puedeReportar(e) ? '' : 'disabled'} data-cambio="hito" data-id="${e.id}" data-v="${i}"> <span><b>${h.fecha ? esc(corta(h.fecha)) : 'Sin fecha'}</b> · ${esc(h.t)}</span></label></li>`).join('') || '<li><i>Sin hitos</i></li>'}</ul>
      ${act && puedeReportar(e) ? `<form data-form="hito" data-id="${e.id}"><input name="texto" placeholder="Nuevo hito" aria-label="Nuevo hito" required maxlength="200"><input type="date" name="fecha" aria-label="Fecha del hito" required><button class="btn">Agregar</button></form>` : ''}
      ${d ? `<h3>Decisión</h3><div class="decision"><p>${esc(d.pregunta)}</p>${d.respuesta ? `<p><b>Respuesta del PE:</b> ${esc(d.respuesta)}</p>` : esPE() ? `<div class="acciones">${d.opciones.map((o, i) => `<button class="btn primario" data-accion="decidir" data-id="${e.id}" data-v="${i}">${esc(o)}</button>`).join('')}</div>` : '<p><i>Esperando respuesta.</i></p>'}</div>` : ''}
      <h3>Avances</h3><ul class="historial">${e.avances.slice().reverse().map(a => `<li><small>${esc(corta(a.fecha))} · ${esc(nombreCorto(a.autor))} · ${TIPOS_HISTORIAL[a.tipo] || ''}</small>${a.autor === S.usuario && a.tipo !== 'cumplido' ? ` <button class="enlazado" data-accion="corregir" data-id="${e.id}" data-v="avances:${e.avances.indexOf(a)}">Corregir</button>` : ''}<p>${esc(a.texto)}</p></li>`).join('') || '<li><i>Sin reportes todavía.</i></li>'}</ul>
      ${documentos(e)}
      <h3>Comentarios</h3>${comentarios(e)}
      ${e.reservado && esPE() ? `<h3>Quién lo abrió</h3><ul class="historial">${e.accesos.slice(-6).reverse().map(a => `<li><small>${esc(a.cuando)} · ${esc(persona(a.quien))}</small></li>`).join('') || '<li><i>Nadie en esta maqueta.</i></li>'}</ul>` : ''}
    </div>`;
  }

  function vistaAntes() {
    const v = ordenar(S.encargos.filter(e => !e.reservado && (activo(e) || !e.revisado)));
    const res = S.encargos.filter(e => e.reservado && activo(e)).length;
    const cuenta = (n, uno, varios) => `<span><b>${n}</b>${n === 1 ? uno : varios}</span>`;
    const fila = (e, i) => {
      const h = hitoPendiente(e);
      return `<tr><td class="num">${i + 1}</td><td><b>${esc(nombreCorto(e.resp))}</b>${e.seg && e.seg !== e.resp ? `<small>Soporte: ${esc(nombreCorto(e.seg))}</small>` : ''}</td><td><b>${esc(e.titulo)}</b>${h ? `<small>${h.fecha ? esc(corta(h.fecha)) + ': ' : ''}${esc(h.t.length > 160 ? h.t.slice(0, h.t.lastIndexOf(' ', 160)) + '…' : h.t)}</small>` : ''}</td><td class="fecha">${esc(corta(e.plazo))}</td><td>${chip(senal(e))}</td></tr>`;
    };
    return `<a class="volver" href="#reunion">← Volver</a><h1>Antes de la reunión</h1>
      <p class="ayuda">Vista previa del documento.${res ? ' ' + (res === 1 ? 'No se lista 1 reservado' : 'No se listan ' + res + ' reservados') + ', porque esta hoja puede proyectarse o imprimirse.' : ''}</p>
      <button class="btn primario" data-accion="imprimir">Imprimir o guardar en PDF</button>
      <div class="informe"><div class="marco" aria-hidden="true"></div>
      <table class="doc"><colgroup><col class="c1"><col class="c2"><col class="c3"><col class="c4"><col class="c5"></colgroup>
      <thead><tr><th colspan="5" class="membrete"><div><img src="assets/logo-proinversion.svg" alt="PROINVERSIÓN"><span><b>Resumen de encargos de la Alta Dirección</b><small>Al ${esc(larga(iso(hoy())))} · Datos de Ejemplo</small></span></div></th></tr>
      <tr class="columnas"><th>N.º</th><th>Responsable</th><th>Encargo y próximo hito</th><th>Plazo</th><th>Estado</th></tr></thead>
      <tbody><tr class="totales"><td colspan="5"><div>${cuenta(v.filter(activo).length, 'activo', 'activos')}${cuenta(v.filter(e => activo(e) && dias(e.plazo) < 0).length, 'vencido', 'vencidos')}${cuenta(v.filter(e => activo(e) && e.decision && !e.decision.respuesta).length, 'espera decisión', 'esperan decisión')}${cuenta(v.filter(e => !activo(e)).length, 'cumplido por revisar', 'cumplidos por revisar')}</div></td></tr>
      ${v.map(fila).join('')}</tbody>
      <tfoot><tr><td colspan="5"><div></div></td></tr></tfoot></table>
      <div class="pie">Uso interno · PROINVERSIÓN${res ? ' · No incluye encargos reservados' : ''}</div></div>`;
  }

  const opcionesPersonas = sel => '<option value="">— Elegir —</option>' + personas.map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('');

  function propuestasEjemplo(modo, seg) {
    const r = i => personas[i % personas.length];
    const reunion = (modo === 'completa' ? 'Reunión completa' : 'Dictado de cierre') + ' · ' + new Date().toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' · audio de ' + seg + ' s (simulado)';
    const p = (t, resp, plazo, frase) => ({ id: nuevoId('n'), titulo: t, resp: resp ? resp.id : '', plazo: plazo == null ? '' : iso(enDias(plazo)), frase, reunion });
    return [
      p('Cronograma de trabajo del encargo', r(0), 7, '«… quiero ese cronograma para la próxima semana …»'),
      p('Propuesta de indicadores de seguimiento', r(2), null, '«… me preparan los indicadores, lo vemos pronto …»'),
      p('Coordinar reunión con la entidad externa', null, 10, '«… que alguien coordine esa reunión antes de fin de quincena …»')
    ];
  }

  function propuestas() {
    if (!S.propuestas.length) return '<p class="vacio">Nada pendiente. Al detener una grabación, aquí aparecerán los encargos que salieron de ella.</p>';
    return [...new Set(S.propuestas.map(p => p.reunion))].map(r => `<h3>${esc(r)}</h3>` + S.propuestas.filter(p => p.reunion === r).map(p => `<form class="tarjeta propuesta" data-form="aprobar" data-id="${p.id}">
        <small>Frase que lo originó</small><blockquote>${esc(p.frase)}</blockquote>
        <div class="dos"><label>Responsable ${p.resp ? '' : '<span class="chip ambar">CONFIRMAR</span>'}<select name="resp" required>${opcionesPersonas(p.resp)}</select></label>
        <label>Plazo ${p.plazo ? '' : '<span class="chip ambar">CONFIRMAR</span>'}<input type="date" name="plazo" value="${p.plazo}" required></label></div>
        <label>Encargo<input name="titulo" value="${esc(p.titulo)}" required maxlength="150"></label>
        <div class="acciones"><button class="btn primario">Crear encargo</button><button type="button" class="btn" data-accion="descartar" data-id="${p.id}">Descartar</button></div>
      </form>`).join('')).join('');
  }

  // ---------- IA ----------
  // Voz. En la versión publicada se graba el audio y lo transcribe el Worker (funciona en celular);
  // en la PC con ?ia se usa el dictado del navegador; sin IA solo se guarda la nota.
  const notas = {};                       // audio grabado y aún no enviado, por cuadro
  let grabando = null;
  const GRABA = !!window.IA_URL;          // transcripción en el servidor
  const rotuloVoz = k => ic('mic') + (grabando && grabando.k === k ? '■ Detener' : oido && oido.k === k ? '■ Detener dictado' : GRABA ? 'Hablar' : 'Dictar');
  const reproductor = k => notas[k] ? `<audio controls src="${notas[k].url}"></audio>` : '';
  const botonVoz = k => IA && !GRABA
    ? `<button type="button" class="btn" data-accion="dictar" data-v="${k}">${rotuloVoz(k)}</button>`
    : `<button type="button" class="btn" data-accion="grabarVoz" data-v="${k}">${rotuloVoz(k)}</button><div data-nota="${k}">${reproductor(k)}</div>`;
  const cuadro = (k, rotulo, filas, opcional) => `<label>${rotulo}<textarea name="texto" data-ia="${k}" rows="${filas}" maxlength="40000" ${opcional ? '' : 'required'}>${esc(iaTexto[k] || '')}</textarea></label>
    ${botonVoz(k)}`;
  const pintarVoz = (k, html) => document.querySelectorAll(`[data-accion$=Voz][data-v="${k}"], [data-accion=dictar][data-v="${k}"]`).forEach(b => { b.innerHTML = html || rotuloVoz(k); });

  function detenerGrabacion() { if (grabando && grabando.rec.state !== 'inactive') grabando.rec.stop(); }
  async function grabarVoz(k) {
    if (grabando) { const mismo = grabando.k === k; detenerGrabacion(); if (mismo) return; }
    let flujo;
    try { flujo = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (err) { capaPermisos(err.name); return; }
    const rec = new MediaRecorder(flujo, { audioBitsPerSecond: 32000 }), trozos = [];
    const tope = setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 5 * 60000);
    rec.ondataavailable = ev => trozos.push(ev.data);
    rec.onstop = () => {
      clearTimeout(tope);
      flujo.getTracks().forEach(t => t.stop());
      grabando = null;
      const blob = new Blob(trozos, { type: rec.mimeType });
      notas[k] = { blob, url: URL.createObjectURL(blob) };
      document.querySelectorAll(`[data-nota="${k}"]`).forEach(d => { d.innerHTML = reproductor(k); });
      pintarVoz(k);
      if (IA && GRABA) transcribir(k, blob);
    };
    grabando = { k, rec };
    rec.start();
    pintarVoz(k);
  }
  const aBase64 = blob => new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(blob); });
  async function transcribir(k, blob) {
    pintarVoz(k, ic('mic') + 'Pasando la voz a texto…');
    try {
      const datos = await llamarIA({ tarea: 'transcribir', audio: await aBase64(blob), texto: personas.map(p => p.nombre).join(', ') });
      iaTexto[k] = ((iaTexto[k] || '') + ' ' + datos.texto).trim();
      const t = $(`[data-ia="${k}"]`);
      if (t) t.value = iaTexto[k];
      await corregirDictado(k);
    } catch (err) {
      avisar('No se pudo pasar a texto; la nota de voz se conserva. ' + (err.message || ''));
    }
    pintarVoz(k);
  }

  // Las notas de voz se guardan en este equipo (IndexedDB).
  const baseVoz = () => new Promise((ok, mal) => { const p = indexedDB.open('dsi18-voz', 1); p.onupgradeneeded = () => p.result.createObjectStore('notas'); p.onsuccess = () => ok(p.result); p.onerror = () => mal(p.error); });
  function guardarNota(k) {
    const nota = notas[k];
    if (!nota) return '';
    delete notas[k];
    const id = nuevoId(k === 'chat' ? 'c' : 'v');
    if (window.IA_URL) aBase64(nota.blob).then(audio => llamarIA({ tarea: 'subirAudio', id, tipo: nota.blob.type, audio }))
      .catch(() => avisar('El audio quedó solo en este equipo.'));
    baseVoz().then(db => db.transaction('notas', 'readwrite').objectStore('notas').put(nota.blob, id)).catch(() => avisar('No se pudo guardar el audio en este equipo.'));
    return id;
  }
  async function escuchar(boton, id) {
    const db = await baseVoz(), p = db.transaction('notas').objectStore('notas').get(id);
    p.onsuccess = async () => {
      let blob = p.result;
      if (!blob && window.IA_URL) {
        try {
          const d = await llamarIA({ tarea: 'audio', id });
          if (d.audio) blob = await (await fetch(`data:${d.tipo};base64,${d.audio}`)).blob();
        } catch (_) { /* se avisa abajo */ }
      }
      if (!blob) { avisar('El audio todavía no está disponible.'); return; }
      const a = document.createElement('audio');
      a.controls = true; a.src = URL.createObjectURL(blob);
      boton.replaceWith(a); a.play().catch(() => {});
    };
  }
  const limpiarVoz = k => { iaTexto[k] = ''; delete notas[k]; };

  // La cuenta, arriba. «Ver como» solo existe en la prueba: en la versión real cada persona entra con su cuenta.
  function capaCuenta() {
    abrirCapa(`<div class="cuenta"><span class="resp">${avatar(S.usuario)}</span><h2>${esc(persona(S.usuario))}</h2></div>
      ${esEditor() ? '<a class="btn primario" href="#nivel">' + ic('nivel') + 'Mi perfil</a>' : ''}
      <label class="solo-prueba">Ver como (solo en la prueba)<select id="usuario"><option value="${PE}">${DATOS.pe ? esc(DATOS.pe) + ' (PE)' : 'Presidente Ejecutivo'}</option><optgroup label="Editores">${personas.map(p => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</optgroup><option value="${VISTA}">Usuario de vista</option></select></label>`);
    $('#usuario').value = S.usuario;
  }

  // El micrófono es el único permiso que hace falta: los documentos se eligen uno por uno y las
  // notas de voz se reproducen al tocarlas. Se pide al entrar, con un toque.
  function capaPermisos(error) {
    const ayuda = !error ? ''
      : error === 'NotFoundError' ? '<p>No se encontró un micrófono en este equipo.</p>'
      : error === 'NotReadableError' ? '<p>Otra aplicación está usando el micrófono. Ciérrela e intente de nuevo.</p>'
      : `<p><b>El micrófono está bloqueado.</b> Para activarlo:</p><ol class="pasos-mic"><li>Toque el icono junto a la dirección de la página → <b>Permisos</b> → <b>Micrófono</b> → Permitir.</li><li>En Android: Ajustes → Aplicaciones → su navegador → Permisos → Micrófono → Permitir.</li><li>Si abrió el enlace desde WhatsApp u otra app, ábralo en Chrome.</li></ol><p class="ayuda">Detalle: ${esc(error)}</p>`;
    abrirCapa(`<h2>${error ? 'No se pudo usar el micrófono' : 'Antes de empezar'}</h2>
      ${ayuda || '<p>Para dictar y dejar notas de voz, permita el micrófono. Solo se graba cuando usted toca «Hablar».</p>'}
      <button class="btn primario" data-accion="permitirMic">${ic('mic')}${error ? 'Intentar de nuevo' : 'Permitir micrófono'}</button>`);
  }
  async function permitirMic() {
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
      flujo.getTracks().forEach(t => t.stop());
      cerrarCapa();
      avisar('Micrófono activado.');
    } catch (err) { capaPermisos(err.name); }
  }
  async function revisarPermisos() {
    if (!IA || !navigator.mediaDevices) return;
    let estado = 'prompt';
    try { estado = (await navigator.permissions.query({ name: 'microphone' })).state; } catch (_) { /* el navegador no lo informa */ }
    if (estado !== 'granted') capaPermisos(estado === 'denied' ? 'NotAllowedError' : '');
  }

  function capaComentario(e) {
    limpiarVoz('com');
    abrirCapa(`<h2>Dejar comentario</h2><p>${esc(titulo(e))}</p><form data-form="notaPE" data-id="${e.id}" class="pila">
      ${cuadro('com', 'Escriba o deje una nota de voz', 3, true)}
      ${esPE() ? rapidas('texto', ['Conforme.', 'Amplíe el detalle.', 'Lo vemos en la reunión.']) : ''}
      <button class="btn primario">Enviar</button></form>`);
  }
  function comentar(e, texto, audio) {
    e.comentarios.push({ autor: S.usuario, fecha: iso(hoy()), texto, audio });
    if (esPE()) [...new Set([e.resp, e.seg])].forEach(para => S.alertas.push({ para, id: e.id, texto: 'El PE comentó en ' + nombreEnAviso(e) + (e.reservado ? '.' : ': ' + texto) }));
  }
  function capaDatos(e, p) {
    const v = p || {};
    abrirCapa(`<h2>${p ? 'Claude propone estos cambios' : 'Corregir datos'}</h2><form data-form="datos" data-id="${e.id}" class="pila">
      ${p ? '<p class="ayuda">Revise y corrija. Nada cambia hasta que guarde.</p>' : cuadro('datos', 'Diga o escriba qué cambiar (opcional)', 2, true).replace('name="texto"', 'name="nota"') + (IA ? '<button type="button" class="btn" data-accion="proponerCambios" data-id="' + e.id + '">Aplicar al formulario con IA</button>' : '')}
      <label>Título<input name="titulo" required maxlength="150" value="${esc(v.titulo || e.titulo)}"></label>
      <label>Resultado esperado<textarea name="resultado" rows="4" maxlength="1000">${esc(v.resultado || e.resultado)}</textarea></label>
      <label>Plazo<input type="date" name="plazo" required value="${v.plazo || e.plazo}"></label>
      <button class="btn primario">Guardar cambios</button></form>`);
  }
  // Claude interpreta lo dicho y propone cambios en título, resultado o plazo.
  async function proponerCambios(e, texto, alNoHaber) {
    try {
      const d = await llamarIA({ tarea: 'cambios', texto, contexto: JSON.stringify({ hoy: iso(hoy()), diaSemana: new Date().toLocaleDateString('es-PE', { weekday: 'long' }), encargo: { titulo: e.titulo, resultado: e.resultado, plazo: e.plazo } }) });
      const p = { titulo: d.titulo.slice(0, 150), resultado: d.resultado.slice(0, 1000), plazo: /^\d{4}-\d{2}-\d{2}$/.test(d.plazo) ? d.plazo : '' };
      if (p.titulo || p.resultado || p.plazo) capaDatos(e, p); else if (alNoHaber) alNoHaber();
    } catch (err) { avisar(err.message || 'No se pudo consultar a Claude.'); }
  }
  const enviarBoton = t => `<button class="btn primario" ${ocupada ? 'disabled' : ''}>${ocupada ? 'Claude está leyendo…' : t}</button>`;
  const notaIA = '<p class="ayuda">Use solo contenido ficticio. El texto se envía a Claude; el dictado, al servicio de voz de su navegador.</p>';

  function contexto(es) {
    return JSON.stringify({
      hoy: iso(hoy()), diaSemana: new Date().toLocaleDateString('es-PE', { weekday: 'long' }),
      personas: personas.map(p => ({ id: p.id, nombre: p.nombre })),
      encargos: es.filter(e => !e.reservado).map(e => {
        const h = hitoPendiente(e), a = e.avances.slice(-1)[0];
        return { id: e.id, titulo: e.titulo, responsable: persona(e.resp), soporte: persona(e.seg), plazo: e.plazo, estado: senal(e)[1], proximoHito: h ? h.t : '', ultimoAvance: a ? a.texto : '' };
      })
    });
  }
  async function preguntar(tarea, texto, ctx, alResponder) {
    ocupada = true; dibujar();
    try {
      const datos = await llamarIA({ tarea, texto, contexto: ctx });
      ocupada = false;
      alResponder(datos);
    } catch (err) {
      ocupada = false;
      avisar(err.message || 'No se pudo consultar a Claude.');
    }
    dibujar();
  }
  // Dictado: sigue escuchando en las pausas hasta que la persona lo detenga; luego Claude corrige el texto.
  const rotuloDictar = () => ic('mic') + (oido ? '■ Detener dictado' : 'Dictar');
  const botonDictar = (k, html) => { const b = $(`[data-accion=dictar][data-v="${k}"]`); if (b) b.innerHTML = html; };
  function detenerDictado(corregir) {
    if (!oido) return;
    const o = oido;
    oido = null;
    o.corregir = corregir;
    o.r.stop();
  }
  async function corregirDictado(k) {
    const original = (iaTexto[k] || '').trim();
    if (!original) return;
    botonDictar(k, ic('mic') + 'Claude está corrigiendo…');
    try {
      const datos = await llamarIA({ tarea: 'dictado', texto: original, contexto: contexto(visibles().filter(activo)) });
      // Si mientras tanto la persona cambió el texto, se respeta lo suyo.
      if ((iaTexto[k] || '').trim() === original) {
        iaTexto[k] = datos.texto;
        const t = $(`[data-ia="${k}"]`);
        if (t) t.value = datos.texto;
        avisar('Dictado corregido por Claude. Revíselo antes de enviar.');
      }
    } catch (err) {
      avisar('No se pudo corregir; queda el texto dictado. ' + (err.message || ''));
    }
    botonDictar(k, rotuloDictar());
  }
  function dictar(k) {
    const Voz = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (oido) { const mismo = oido.k === k; detenerDictado(true); if (mismo) return; }
    if (!Voz) { avisar('Este navegador no permite dictar. Escriba o pegue el texto.'); return; }
    const r = new Voz(), o = { k, r, corregir: true, inicio: (iaTexto[k] || '').trim() };
    r.lang = 'es-PE'; r.continuous = true; r.interimResults = false;
    r.onresult = ev => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) iaTexto[k] = ((iaTexto[k] || '') + ' ' + ev.results[i][0].transcript).trim();
      const t = $(`[data-ia="${k}"]`);
      if (t) t.value = iaTexto[k];
    };
    r.onerror = ev => {
      if (ev.error === 'no-speech' || ev.error === 'aborted') return;
      if (oido === o) oido = null;
      avisar('El dictado no funcionó. Revise el permiso del micrófono o escriba el texto.');
    };
    r.onend = () => {
      if (oido === o) {                                   // se cortó solo en una pausa: se reanuda
        try { r.start(); return; } catch (_) { oido = null; }
      }
      botonDictar(k, rotuloDictar());
      if (o.corregir && (iaTexto[k] || '').trim() !== o.inicio) corregirDictado(k);
    };
    oido = o;
    r.start();
  }

  // ---------- Chat del equipo y datos compartidos ----------
  const CHAT_VIDA = 72 * 3600e3;
  const nuevoId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const mensajes = () => (S.chat = (S.chat || []).filter(m => Date.now() - m.ts < CHAT_VIDA).sort((a, b) => a.ts - b.ts));
  const claveVisto = () => 'dsi18-chat-' + S.usuario;
  const sinLeer = () => mensajes().filter(m => m.ts > +localStorage.getItem(claveVisto()) && m.autor !== S.usuario).length;
  let refs = [];
  // Cada quien ve el título según sus permisos: de un reservado ajeno no se muestra nada.
  const textoChat = m => esc(m.texto).replace(/@\[([\w-]+)\]/g, (_, id) => {
    const e = encargo(id);
    return e && puedeVer(e) ? `<a class="ref" href="#encargos/${e.id}">@${esc(titulo(e))}</a>` : '<span class="ref">@Encargo no disponible</span>';
  });
  const listaChat = () => mensajes().map(m => `<div class="msg ${m.autor === S.usuario ? 'mio' : ''} ${m.autor === PE ? 'del-jefe' : ''}">
    <small><b>${esc(nombreCorto(m.autor))}</b> ${new Date(m.ts).toLocaleString('es-PE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</small>
    ${m.texto ? `<p>${textoChat(m)}</p>` : ''}
    ${m.audio ? `<button type="button" class="btn chico" data-accion="escuchar" data-v="${m.audio}">▶ Escuchar audio</button>` : ''}
    ${esPE() && m.autor === PE && m.texto ? `<button type="button" class="enlazado" data-accion="aEncargo" data-v="${m.id}">Convertir en encargo</button>` : ''}</div>`).join('') || '<p class="vacio">Todavía no hay mensajes.</p>';
  const marcarChat = () => { localStorage.setItem(claveVisto(), Date.now()); window.scrollTo(0, document.body.scrollHeight); };

  function vistaChat() {
    requestAnimationFrame(marcarChat);
    return `<h1>Chat</h1><p class="ayuda">Lo ve todo el equipo. Los mensajes se borran a las 72 horas.${window.IA_URL ? '' : ' En esta PC no se comparte.'}</p>
      ${IA && !esVista() ? '<a class="btn chico" href="#consultar">Preguntar a la IA</a>' : ''}
      <div id="chat-lista">${listaChat()}</div>
      ${esVista() ? '' : `<form data-form="chat" class="redactar"><div id="sugerencias"></div>
        <textarea name="texto" data-ia="chat" rows="2" maxlength="1000" placeholder="Mensaje. Use @ para citar un encargo." aria-label="Mensaje">${esc(iaTexto.chat || '')}</textarea>
        <div data-nota="chat">${reproductor('chat')}</div>
        <div class="fila"><button type="button" class="btn" data-accion="grabarVoz" data-v="chat">${rotuloVoz('chat')}</button><button class="btn primario">Enviar</button></div></form>`}`;
  }
  function sugerir(t) {
    const caja = $('#sugerencias');
    if (!caja) return;
    const m = t.value.slice(0, t.selectionStart).match(/@([^@\n]{0,30})$/);
    caja.innerHTML = m ? visibles().filter(e => titulo(e).toLowerCase().includes(m[1].toLowerCase())).slice(0, 5)
      .map(e => `<button type="button" class="btn chico" data-accion="citar" data-id="${e.id}">@ ${esc(titulo(e))}</button>`).join('') : '';
  }
  function citar(e) {
    const t = $('[data-ia=chat]');
    const nombre = e.reservado ? 'Encargo reservado ' + (refs.length + 1) : e.titulo;
    const antes = t.value.slice(0, t.selectionStart).replace(/@[^@\n]{0,30}$/, '') + '@' + nombre + ' ';
    t.value = antes + t.value.slice(t.selectionStart);
    iaTexto.chat = t.value;
    refs.push({ nombre, id: e.id });
    $('#sugerencias').innerHTML = '';
    t.focus();
    t.setSelectionRange(antes.length, antes.length);
  }

  // Sincronización: se envía lo que cambió aquí y se recibe lo que cambió en otros equipos.
  const COLECCIONES = { e: 'encargos', a: 'alertas', c: 'chat', p: 'propuestas' };
  let copia = new Map(), desde = 0, sincronizando = false, parado = false, primera = true, porDibujar = false;
  const claveDe = (p, x) => p + ':' + (p === 'a' ? (x.k || (x.k = nuevoId('a'))) : x.id);
  const locales = () => { const m = new Map(); Object.entries(COLECCIONES).forEach(([p, c]) => (S[c] || []).forEach(x => m.set(claveDe(p, x), x))); return m; };
  async function sincronizar() {
    if (!window.IA_URL || sincronizando || parado) return;
    sincronizando = true;
    let otra = false;
    try {
      mensajes();
      const cambios = [];
      if (!primera) {
        const l = locales();
        l.forEach((x, k) => { const j = JSON.stringify(x); if (copia.get(k) !== j) cambios.push({ clave: k, json: j }); });
        copia.forEach((_, k) => { if (!l.has(k) && k[0] !== 'c') cambios.push({ clave: k, json: null }); });
      }
      const d = await llamarIA({ tarea: 'sync', desde, cambios });
      cambios.forEach(c => { if (c.json === null) copia.delete(c.clave); else copia.set(c.clave, c.json); });
      // Primera vez: si ya hay datos compartidos, mandan; si no, se suben los de este equipo.
      if (primera) {
        primera = false;
        if (d.filas.some(f => f.clave[0] === 'e')) Object.values(COLECCIONES).forEach(c => { S[c] = []; });
        else otra = true;
      }
      const l = locales();
      let hubo = false;
      d.filas.forEach(f => {
        const col = COLECCIONES[f.clave[0]], actual = l.get(f.clave), mio = actual ? JSON.stringify(actual) : null;
        if (!col || (actual && copia.get(f.clave) !== mio) || (!actual && f.json !== null && copia.has(f.clave))) return;   // cambio propio pendiente
        if (f.json === mio) return;
        S[col] = S[col] || [];
        if (f.json === null) { S[col] = S[col].filter(x => x !== actual); copia.delete(f.clave); }
        else {
          const o = JSON.parse(f.json);
          if (actual) S[col][S[col].indexOf(actual)] = o; else S[col].push(o);
          copia.set(f.clave, f.json);
        }
        hubo = true;
      });
      desde = d.hasta;
      if (hubo) { deshacer = null; guardar(); refrescar(); }
    } catch (err) {
      if (/Código/.test(err.message)) parado = true;
      if (parado || primera) avisar('Sin conexión con el equipo: ' + err.message);
    }
    sincronizando = false;
    if (otra) sincronizar();
  }
  // No se redibuja mientras la persona escribe, graba o tiene una ventana abierta.
  function refrescar() {
    if (ruta()[0] === 'chat') { const c = $('#chat-lista'); if (c) { c.innerHTML = listaChat(); marcarChat(); } return; }
    const a = document.activeElement;
    // Las pantallas con formularios no se redibujan solas: se perdería lo escrito.
    if (['nuevo', 'dictado', 'importar', 'reunion', 'reporte'].includes(ruta()[0])) { porDibujar = false; return; }
    porDibujar = !$('#capa').hidden || !!grabando || !!oido || !!grabacion || !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
    if (!porDibujar) dibujar();
  }

  // Claude saca del dictado el título, el responsable y el plazo; la persona revisa y guarda.
  async function completarNuevo(texto, boton) {
    boton.disabled = true;
    boton.textContent = 'Claude está leyendo…';
    try {
      const r = await llamarIA({ tarea: 'reunion', texto, contexto: contexto(visibles().filter(activo)) });
      const x = r.encargos[0], n = $('form[data-form=nuevo]');
      cerrarCapa();
      if (!n) return;
      n.titulo.value = (x ? x.titulo : texto).slice(0, 150);
      if (x && personas.some(p => p.id === x.responsable)) n.resp.value = x.responsable;
      if (x && /^\d{4}-\d{2}-\d{2}$/.test(x.plazo)) n.plazo.value = x.plazo;
      iaTexto.nuevo = '';
      avisar(r.encargos.length > 1 ? 'Se completó el primer encargo. Dicte los demás uno por uno.' : 'Revise los datos y guarde.');
    } catch (err) {
      boton.disabled = false;
      boton.textContent = 'Completar el formulario';
      avisar(err.message || 'No se pudo consultar a Claude.');
    }
  }

  function vistaConsultar() {
    return `<a class="volver" href="#chat">← Volver al chat</a><h1>Preguntar a la IA</h1><p class="ayuda">Pregunte por los encargos que usted puede ver. Los reservados no se envían.</p>
      <form data-form="iaConsulta" class="pila">${cuadro('consulta', 'Su pregunta', 2)}${enviarBoton('Preguntar')}
      ${rapidas('texto', ['¿Qué está vencido?', '¿Qué espera mi decisión?', '¿Quién no ha reportado?'])}</form>${notaIA}
      ${respuestas.filter(x => x.de === S.usuario).map(x => `<div class="tarjeta"><p><b>${esc(x.pregunta)}</b></p><p>${esc(x.respuesta)}</p>${x.encargos.map(id => encargo(id)).filter(e => e && puedeVer(e)).map(e => `<a class="btn chico" href="#encargos/${e.id}">${esc(titulo(e))}</a> `).join('')}</div>`).join('')}`;
  }

  function vistaReunion() {
    const g = grabacion;
    if (IA) return `<h1>Reunión</h1>
      ${franja('#antes', 'Antes de empezar: ver cómo va lo encargado')}
      <h2>Paso 1 · Lo tratado</h2>
      <form data-form="iaReunion" class="pila">${cuadro('reunion', 'Pegue la transcripción o dicte el cierre', 8)}
      <label>O cargue la transcripción (.txt o .vtt)<input type="file" accept=".txt,.vtt" data-cambio="transcripcion"></label>
      ${enviarBoton('Proponer encargos con IA')}</form>${notaIA}
      <h2>Paso 2 · Confirmar los encargos ${S.propuestas.length ? '(' + S.propuestas.length + ')' : ''}</h2>
      <p class="ayuda">No se crea ninguno hasta que usted lo confirme.</p>
      ${propuestas()}`;
    if (g) return `<h1>${g.modo === 'completa' ? 'Grabando la reunión' : 'Dictado de cierre'}</h1>
      <div class="grabando"><div class="pulso ${g.pausa ? 'quieto' : ''}"></div><div class="reloj" id="reloj">00:00</div>
      <p>Simulación: no se usa el micrófono ni se guarda audio.</p>
      ${g.modo === 'cierre' ? '<p class="guia">Diga: «Encargo a (persona): (qué), para (fecha)».</p>' : ''}
      <div class="acciones centro"><button class="btn" data-accion="pausar">${g.pausa ? 'Continuar' : 'Pausar'}</button><button class="btn primario" data-accion="detener">■ Detener y ver encargos</button><button class="btn" data-accion="cancelar">Descartar</button></div></div>`;
    return `<h1>Reunión</h1>
      ${franja('#antes', 'Antes de empezar: ver cómo va lo encargado')}
      <h2>Paso 1 · Grabar</h2>
      <div class="opciones">
        <button class="opcion" data-accion="grabar" data-v="completa">${ic('reunion')}<b>Reunión completa</b><span>Se graba de principio a fin.</span></button>
        <button class="opcion" data-accion="grabar" data-v="cierre">${ic('mic')}<b>Dictado de cierre</b><span>Unos 2 minutos al terminar. Más preciso.</span></button>
      </div>
      <p class="ayuda">Los asistentes ya fueron informados por memorando. El audio se conserva sin fecha de caducidad.</p>
      <h2>Paso 2 · Confirmar los encargos ${S.propuestas.length ? '(' + S.propuestas.length + ')' : ''}</h2>
      <p class="ayuda">De cada grabación salen encargos propuestos. No se crea ninguno hasta que usted lo confirme.</p>
      ${propuestas()}`;
  }

  const paraReporte = () => ordenar(visibles().filter(e => activo(e) && e.resp === S.usuario && sinReporte(e)));
  function vistaReporte() {
    if (!reporte) reporte = { ids: paraReporte().map(e => e.id), i: 0 };
    const e = encargo(reporte.ids[reporte.i]);
    if (!e) return `<h1>Reporte semanal</h1><div class="bloqueo"><div class="candadote ok">✓</div><h2>Semana al día</h2><p>${reporte.ids.length ? 'Reportó ' + plural(reporte.ids.length, 'encargo', 'encargos') + '.' : 'No había nada pendiente.'}</p><a class="btn primario" href="#encargos">Volver a Mis encargos</a></div>`;
    const h = hitoPendiente(e);
    return `<h1>Reporte semanal <span>${reporte.i + 1} de ${reporte.ids.length}</span></h1>
      <div class="centrado">${anillo(reporte.i, reporte.ids.length)}</div>
      <div class="tarjeta grande"><h2>${esc(titulo(e))}</h2><p>${oculto(e) ? '' : h ? esc(h.t) : 'Sin próximo hito'}</p>
      <input id="nota" placeholder="Nota opcional" aria-label="Nota opcional" maxlength="300">
      <div class="cuatro">${Object.entries(TIPOS).map(([k, t]) => `<button class="btn grande" data-accion="reportar" data-v="${k}">${t}</button>`).join('')}</div></div>
      <button class="btn chico" data-accion="saltar">Saltar</button>`;
  }

  const opcionesTipo = () => Object.entries(TIPOS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('');

  // Un solo audio para todo lo hecho: se propone un reporte por encargo.
  function vistaDictado() {
    const mios = ordenar(visibles().filter(e => activo(e) && puedeReportar(e)));
    const cab = '<h1>Reporte por dictado</h1>';
    if (!mios.length) return cab + '<p class="vacio">No tiene encargos activos.</p>';
    if (IA && !dictado) return `${cab}<form data-form="iaReporte" class="pila">${cuadro('reporte', 'Cuente lo que ha hecho, en un solo mensaje', 6)}${enviarBoton('Proponer reportes con IA')}</form>${notaIA}`;
    if (IA) return `${cab}<p class="ayuda">Esto propone Claude. Desmarque o corrija lo que haga falta.</p>
      ${dictado.sinAsignar ? `<p class="vacio">Sin encargo asignado: ${esc(dictado.sinAsignar)}</p>` : ''}
      <form data-form="dictado" class="pila">${dictado.lista.map(x => `<div class="tarjeta">
        <label class="check"><input type="checkbox" name="incluir" value="${x.id}" checked> <b>${esc(titulo(encargo(x.id)))}</b></label>
        <label>Qué se registra<select name="tipo-${x.id}">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}" ${k === x.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Texto<textarea name="texto-${x.id}" rows="3" required maxlength="500">${esc(x.texto)}</textarea></label></div>`).join('')}
        <div class="acciones">${dictado.lista.length ? '<button class="btn primario">Confirmar reportes</button>' : ''}<button type="button" class="btn" data-accion="cancelarDictado">Descartar</button></div>
      </form>`;
    if (!dictado) return `${cab}<div class="grabando"><button class="micro" data-accion="hablar" aria-label="Empezar a dictar">${ic('mic')}</button><p>Cuente en un solo audio todo lo que ha hecho.<br><small>Para un solo encargo, use «Reportar con voz» en su tarjeta. Simulación: no se usa el micrófono.</small></p></div>`;
    if (dictado.oyendo) return `${cab}<div class="grabando"><div class="pulso"></div><p>Escuchando (simulado)…</p><button class="btn primario" data-accion="finDictado">■ Listo</button></div>`;
    const ejemplos = ['Se terminó el borrador y se envió para revisión.', 'Se coordinó la reunión de trabajo; falta la respuesta.', 'Sin cambios respecto de la semana anterior.'];
    return `${cab}<p class="ayuda">Esto se entendió de su audio (ejemplo). Desmarque o corrija lo que haga falta.</p>
      <form data-form="dictado" class="pila">${mios.slice(0, 3).map((e, i) => `<div class="tarjeta">
        <label class="check"><input type="checkbox" name="incluir" value="${e.id}" checked> <b>${esc(titulo(e))}</b></label>
        <label>Qué se registra<select name="tipo-${e.id}">${opcionesTipo()}</select></label>
        <label>Texto<textarea name="texto-${e.id}" rows="2" required maxlength="500">${ejemplos[i]}</textarea></label></div>`).join('')}
        <div class="acciones"><button class="btn primario">Confirmar reportes</button><button type="button" class="btn" data-accion="cancelarDictado">Descartar</button></div>
      </form>`;
  }

  const PLANTILLAS = [
    ['Diagnóstico ejecutivo', 'Diagnóstico ejecutivo de …', 'Presentar situación actual, brechas y requerimientos', 14],
    ['Propuesta de trabajo', 'Propuesta de trabajo sobre …', 'Presentar alcance, plan y responsables', 21],
    ['Reunión con otra entidad', 'Coordinar reunión con …', 'Confirmar fecha y agenda', 7],
    ['Informe de avance', 'Informe de avance de …', 'Remitir un informe breve', 7]
  ];

  function vistaNuevo() {
    return `<h1>Nuevo encargo</h1>
      <div class="opciones"><div class="opcion on">${ic('editar')}<b>Escribirlo</b><span>Parta de una plantilla o desde cero.</span></div>
      <button class="opcion" data-accion="dictarNuevo">${ic('mic')}<b>Dictarlo</b><span>Diga qué, quién y para cuándo${IA ? '' : ' (simulado)'}.</span></button>
      <a class="opcion" href="#importar">${ic('importar')}<b>Importar de Excel</b><span>Traiga la lista que ya tiene.</span></a></div>
      <form class="tarjeta grande" data-form="nuevo">
      <span class="rotulo">Empiece de una plantilla</span>
      <div class="rapidas">${PLANTILLAS.map((p, i) => `<button type="button" class="rapida" data-accion="plantilla" data-v="${i}">${p[0]}</button>`).join('')}</div>
      <div class="dos"><label>Responsable<select name="resp" required>${opcionesPersonas(esPE() ? '' : S.usuario)}</select></label><label>Plazo<input type="date" name="plazo" required></label></div>
      <label>Título<input name="titulo" required maxlength="150" placeholder="Qué se encarga, en pocas palabras"></label>
      <details><summary>Más datos (opcional)</summary>
        <label>Resultado esperado<textarea name="resultado" rows="3" maxlength="1000" placeholder="Cómo se sabrá que quedó bien hecho"></textarea></label>
        <label>Próximo hito<input name="hito" maxlength="200" placeholder="Lo primero que debe entregarse"></label><label>Fecha del hito<input type="date" name="hitoFecha"></label>
        <label>Seguimiento<select name="seg">${opcionesPersonas('')}</select></label>
      </details>
      <label class="check"><input type="checkbox" name="reservar"> Reservado (elegirá quién lo ve al guardar)</label>
      <button class="btn primario">Guardar encargo</button></form>`;
  }

  // ---------- Importar la lista anterior (Excel pegado o CSV) ----------
  const normal = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function leerTabla(texto) {
    const primera = texto.split('\n')[0];
    const sep = primera.includes('\t') ? '\t' : primera.split(';').length > primera.split(',').length ? ';' : ',';
    const filas = [[]];
    let celda = '', comillas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (comillas) { if (c !== '"') celda += c; else if (texto[i + 1] === '"') { celda += c; i++; } else comillas = false; }
      else if (c === '"' && !celda) comillas = true;
      else if (c === sep) { filas[filas.length - 1].push(celda); celda = ''; }
      else if (c === '\n') { filas[filas.length - 1].push(celda); celda = ''; filas.push([]); }
      else if (c !== '\r') celda += c;
    }
    filas[filas.length - 1].push(celda);
    return filas.filter(f => f.some(x => x.trim()));
  }
  function fechaDe(s) {
    s = String(s || '').trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return /^\d{5}$/.test(s) ? iso(new Date(1899, 11, 30 + +s, 12)) : '';
  }
  function buscarPersona(nombre) {
    const partes = normal(nombre).replace(/\./g, ' ').split(/\s+/).filter(Boolean);
    if (!partes.length) return '';
    const hallados = personas.filter(p => { const n = normal(p.nombre).split(/\s+/); return partes.every(x => n.some(y => y.startsWith(x))); });
    return hallados.length === 1 ? hallados[0].id : '';
  }
  function analizar(texto) {
    const [cab, ...filas] = leerTabla(texto);
    if (!cab) return null;
    const col = nombre => cab.findIndex(c => normal(c) === nombre);
    const c = { titulo: col('titulo'), resp: col('responsable'), seg: col('seguimiento'), resultado: col('resultado esperado'), plazo: col('plazo'), hito: col('proximo hito') };
    if (c.titulo < 0) return null;
    const v = (f, k) => c[k] < 0 ? '' : String(f[c[k]] || '').trim();
    return filas.map(f => ({ titulo: v(f, 'titulo'), resp: buscarPersona(v(f, 'resp')), nombre: v(f, 'resp'), seg: buscarPersona(v(f, 'seg')), resultado: v(f, 'resultado'), plazo: fechaDe(v(f, 'plazo')), hito: v(f, 'hito') })).filter(x => x.titulo);
  }
  const PLANTILLA_EXCEL = 'assets/plantilla-encargos.xlsx';
  const ejemploTabla = () => ['Título\tResponsable\tPlazo\tPróximo Hito',
    `Encargo importado ficticio 1\t${personas[0].nombre}\t${iso(enDias(20))}\tPresentar un primer borrador`,
    'Encargo importado ficticio 2\tPor definir\t\tReunir al equipo'].join('\n');

  function vistaImportar() {
    const volver = '<a class="volver" href="#nuevo">← Volver a Nuevo encargo</a>';
    if (!importacion) return `${volver}<h1>Importar encargos</h1>
      <p><a class="btn" href="${PLANTILLA_EXCEL}" download>${ic('importar')}Descargar plantilla de Excel</a></p>
      <form class="tarjeta grande" data-form="leer">
        <p>En Excel o en la lista anterior, copie las filas <b>con sus encabezados</b> y péguelas aquí. Se reconocen: Título, Responsable, Seguimiento, Resultado Esperado, Plazo y Próximo Hito.</p>
        <label>Filas copiadas<textarea name="texto" rows="6" required></textarea></label>
        <label class="soltar" data-soltar="csv">${ic('importar')}<b>O arrastre aquí un archivo CSV</b><span>o toque para elegirlo</span><input type="file" accept=".csv,.tsv,.txt" data-cambio="archivo"></label>
        <div class="acciones"><button class="btn primario">Revisar antes de importar</button><button type="button" class="btn" data-accion="cargarEjemplo">Probar con un ejemplo</button></div>
      </form>`;
    return `${volver}<h1>Revise antes de importar</h1>
      <form data-form="importar" class="pila">${importacion.map((x, i) => `<div class="tarjeta grande">
        <label class="check"><input type="checkbox" name="incluir" value="${i}" checked> <b>${esc(x.titulo)}</b></label>
        <div class="dos"><label>Responsable ${x.resp ? '' : `<span class="chip ambar">CONFIRMAR${x.nombre ? ': ' + esc(x.nombre) : ''}</span>`}<select name="resp-${i}">${opcionesPersonas(x.resp)}</select></label>
        <label>Plazo ${x.plazo ? '' : '<span class="chip ambar">CONFIRMAR</span>'}<input type="date" name="plazo-${i}" value="${x.plazo}"></label></div></div>`).join('')}
        <div class="acciones"><button class="btn primario">Importar los marcados</button><button type="button" class="btn" data-accion="cancelarImport">Volver</button></div>
      </form>`;
  }

  function vistaNivel() {
    const p = S.puntos[S.usuario] || 0, n = nivel(p), pct = Math.round(n.resto / n.meta * 100);
    return `<h1>Mi perfil</h1>
      <div class="bloqueo perfil"><span class="resp">${avatar(S.usuario)}</span><h3>${esc(persona(S.usuario))}</h3>
      <div class="acciones centro"><label class="btn">${(S.fotos || {})[S.usuario] ? 'Cambiar foto' : 'Poner mi foto'}<input type="file" accept="image/*" data-cambio="foto" class="oculto"></label>${(S.fotos || {})[S.usuario] ? '<button class="btn" data-accion="quitarFoto">Quitar foto</button>' : ''}</div>
      <p class="ayuda">Opcional. Ayuda a que lo reconozcan en los encargos.</p></div>
      <h2>Mi nivel <small>Solo usted lo ve</small></h2>
      <div class="bloqueo"><div class="anillo" style="--p:${pct}"><b>${n.n}</b><span>de 100</span></div>
      <p>${n.resto} de ${n.meta} puntos para el nivel ${Math.min(100, n.n + 1)}.</p>
      <ul class="reglas"><li>Reporte semanal completo: 10</li><li>Avance (uno por encargo al día): 3</li><li>Cumplido a tiempo: 15 · tarde: 5</li></ul>
      <p class="ayuda">Nunca baja y no se usa para evaluar al personal.</p></div>`;
  }

  // ---------- Capas (formularios emergentes) ----------
  function abrirCapa(html) {
    const c = $('#capa');
    c.innerHTML = `<div class="hoja" role="dialog" aria-modal="true">${html}<button type="button" class="btn chico cerrar" data-accion="cerrar">Cerrar</button></div>`;
    c.hidden = false;
    const f = c.querySelector('input:not([type=checkbox]),textarea,button');
    if (f) f.focus();
  }
  const cerrarCapa = () => { if (typeof detenerGrabacion === 'function') detenerGrabacion(); $('#capa').hidden = true; $('#capa').innerHTML = ''; };

  function capaReporte(e, texto) {
    abrirCapa(`<h2>${texto ? 'Confirme lo que se entendió' : 'Reportar'}</h2><p>${esc(titulo(e))}</p><form data-form="avance" data-id="${e.id}">
      <label>Qué se registra<select name="tipo">${opcionesTipo()}</select></label>
      <label>Detalle<textarea name="texto" rows="3" required maxlength="500">${esc(texto || '')}</textarea></label>
      ${rapidas('texto', ['Se concluyó el borrador.', 'Reunión realizada.', 'Pendiente de respuesta de otra área.'])}
      <button class="btn primario">Guardar reporte</button></form>`);
  }

  function capaReserva(e) {
    const fijos = [e.resp, e.seg];
    abrirCapa(`<h2>Reserva del encargo</h2>
      <form data-form="reserva" data-id="${e.id}">
        <label class="check"><input type="checkbox" name="reservado" ${e.reservado ? 'checked' : ''}> Encargo reservado</label>
        <fieldset><legend>Quién puede verlo</legend>
          <p class="ayuda">Siempre: PE, responsable y seguimiento. Marque a quién más.</p>
          <div class="personas">${personas.map(p => `<label class="check"><input type="checkbox" name="acceso" value="${p.id}" ${fijos.includes(p.id) ? 'checked disabled' : e.acceso.includes(p.id) ? 'checked' : ''}> ${esc(p.nombre)}</label>`).join('')}</div>
        </fieldset>
        <label class="check"><input type="checkbox" name="verificar" ${e.verificar ? 'checked' : ''}> Ocultar el contenido hasta verificar identidad</label>
        <label class="check"><input type="checkbox" name="ocultar" ${e.ocultarTitulo ? 'checked' : ''}> No mostrar el título en avisos</label>
        <p class="ayuda">Siempre: sin copia por WhatsApp, fuera de la hoja «Antes de la reunión», y queda registro de quién lo abrió.</p>
        <button class="btn primario">Guardar reserva</button>
      </form>`);
  }

  // ---------- Navegación y dibujo ----------
  const ruta = () => (location.hash.slice(1) || '').split('/');
  function menus() {
    const porRevisar = S.encargos.filter(e => e.situacion === 'cumplido' && !e.revisado).length;
    if (esPE()) return [['hoy', 'hoy', 'Hoy'], ['encargos', 'lista', 'Encargos'], ['reunion', 'reunion', 'Reunión', S.propuestas.length], ['cumplidos', 'check', 'Cumplidos', porRevisar], ['chat', 'comentario', 'Chat', ruta()[0] === 'chat' ? 0 : sinLeer()]];
    if (esVista()) return [['encargos', 'lista', 'Encargos'], ['chat', 'comentario', 'Chat']];
    return [['encargos', 'lista', 'Mis encargos', misAlertas().length], ['dictado', 'mic', 'Dictado'], ['nuevo', 'mas', 'Nuevo'], ['chat', 'comentario', 'Chat', ruta()[0] === 'chat' ? 0 : sinLeer()]];
  }
  const PANTALLAS = { hoy: vistaHoy, encargos: vistaEncargos, todos: vistaTodos, historial: vistaHistorial, cumplidos: vistaCumplidos, antes: vistaAntes, reunion: vistaReunion, reporte: vistaReporte, dictado: vistaDictado, nuevo: vistaNuevo, nivel: vistaNivel, importar: vistaImportar, consultar: vistaConsultar, chat: vistaChat };
  function permitidas() {
    if (IA && ruta()[0] === 'consultar' && !esVista()) return ['consultar'];
    if (ruta()[0] === 'chat') return ['chat'];
    if (esPE()) return ['hoy', 'encargos', 'historial', 'reunion', 'antes', 'cumplidos', 'nuevo', 'importar'];
    if (esVista()) return ['encargos', 'historial'];
    return ['encargos', 'todos', 'historial', 'reporte', 'dictado', 'nuevo', 'nivel', 'importar'];
  }

  function dibujar() {
    const [r, id] = ruta();
    if (!permitidas().includes(r)) { location.replace('#' + menus()[0][0]); return; }
    const seccion = { todos: 'encargos', historial: 'encargos', reporte: 'encargos', antes: 'reunion', importar: 'nuevo', consultar: 'chat' }[r] || r;
    $('#yo').innerHTML = avatar(S.usuario);
    const clave = [r, S.usuario, orden].join('|');
    if (!fijo || clave !== claveFijo) { fijo = null; fijo = new Map(S.encargos.slice().sort(natural).map((e, i) => [e.id, i])); claveFijo = clave; }
    $('#menu').innerHTML = menus().map(([k, i, t, n]) => `<a href="#${k}" class="${k === seccion ? 'on' : ''}" ${k === seccion ? 'aria-current="page"' : ''}>${ic(i)}<span>${t}</span>${n ? `<em>${n}</em>` : ''}</a>`).join('')
      + (esPE() ? '<a href="#nuevo" class="extra">' + ic('mas') + '<span>Nuevo</span></a>' : '');
    const principal = PANTALLAS[r]();
    $('#vista').innerHTML = id ? `<div class="partido con-ficha"><section class="col lista">${principal}</section><section class="col detalle">${ficha(id)}</section></div>` : `<div class="partido"><section class="col lista">${principal}</section></div>`;
    const h1 = $('#vista .lista h1'), ayuda = AYUDA[r === 'encargos' && esEditor() ? 'mis' : r];
    if (h1 && ayuda) h1.insertAdjacentHTML('afterend', `<p class="que-es">${ayuda}</p>`);
    ofrecerOrden(r);
    setTimeout(sincronizar, 50);
    document.body.classList.toggle('en-grabacion', !!grabacion && !grabacion.pausa);
    guardar();
  }

  // Aviso flotante cuando el orden por importancia cambió: la lista no se mueve sola.
  function ofrecerOrden(r) {
    let b = $('#reordenar');
    const activos = S.encargos.filter(activo), ideal = activos.slice().sort(natural);
    const cambio = esPE() && ['hoy', 'encargos'].includes(r) && ordenar(activos).some((e, i) => e !== ideal[i]);
    if (cambio && !b) {
      b = document.createElement('button');
      b.id = 'reordenar'; b.className = 'btn'; b.dataset.accion = 'reordenar';
      b.innerHTML = ic('subir') + 'Actualizar el orden';
      document.body.appendChild(b);
    } else if (!cambio && b) b.remove();
  }

  let anterior = '';
  function alNavegar() {
    const [r, id] = ruta();
    if (r !== 'reporte') reporte = null;
    if (r !== 'dictado') dictado = null;
    if (r !== 'importar') importacion = null;
    cerrarCapa();
    if (id && location.hash !== anterior) abrirEncargo(id);
    anterior = location.hash;
    dibujar();
    if (id && window.innerWidth < 1000) window.scrollTo(0, 0);
  }
  function abrirEncargo(id) {
    const e = encargo(id);
    if (!e || !puedeVer(e)) return;
    if (esPE() && !oculto(e)) { e.vistas.push(iso(hoy())); hecho('abrir'); }
    if (e.reservado && !oculto(e)) e.accesos.push({ quien: S.usuario, cuando: new Date().toLocaleString('es-PE') });
  }

  // ---------- Acciones ----------
  const nivelSiguiente = (e, paso) => Math.max(-1, Math.min(2, e.importancia + paso));
  function cambiarImportancia(e, paso) {
    const antes = e.importancia;
    recordarPara();
    e.importancia = nivelSiguiente(e, paso);
    hecho('priorizar');
    if (paso < 0) e.vistas = [];   // si lo baja, el historial de revisión ya no lo vuelve a subir
    if (e.importancia !== antes) avisar('Importancia: ' + NIVELES[e.importancia], true);
  }

  const ACCIONES = {
    subir: e => cambiarImportancia(e, 1),
    bajar: e => cambiarImportancia(e, -1),
    vermas: e => { if (!expandidos.delete(e.id)) expandidos.add(e.id); },
    cumplir: e => {
      recordarPara();
      const aTiempo = dias(e.plazo) >= 0;
      e.situacion = 'cumplido'; e.cumplido = iso(hoy()); e.revisado = false;
      e.avances.push({ fecha: iso(hoy()), tipo: 'cumplido', texto: 'Marcado como cumplido.', autor: S.usuario });
      puntuar(aTiempo ? 15 : 5);
      hecho('cumplir');
      confeti();
      if (ruta()[1] === e.id) location.hash = ruta()[0];
      avisar('Cumplido. Pasa al historial y el PE recibe el aviso.', true);
    },
    avance: e => capaReporte(e),
    dictar: (_, k) => { dictar(k); if (oido) botonDictar(k, rotuloDictar()); return false; },
    grabarVoz: (_, k) => { grabarVoz(k); return false; },
    nota: e => capaComentario(e),
    cuenta: () => { capaCuenta(); return false; },
    citar: e => { citar(e); return false; },
    aEncargo: (_, v) => {
      const m = mensajes().find(x => x.id === v);
      location.hash = 'nuevo';
      setTimeout(() => { const f = $('form[data-form=nuevo]'); if (f && m) f.titulo.value = m.texto.replace(/@\[[\w-]+\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 150); }, 150);
      return false;
    },
    permitirMic: () => { permitirMic(); return false; },
    escuchar: (_, v, id, b) => { escuchar(b, v); return false; },
    proponerCambios: e => {
      const t = (iaTexto.datos || '').trim();
      if (!t) avisar('Primero diga o escriba qué cambiar.');
      else proponerCambios(e, t, () => avisar('No se identificaron cambios en título, resultado o plazo.'));
      return false;
    },
    vozUno: e => IA ? (limpiarVoz('voz'), abrirCapa(`<h2>Reportar con voz</h2><p>${esc(titulo(e))}</p><form data-form="iaVoz" data-id="${e.id}" class="pila">${cuadro('voz', 'Dicte o escriba su avance', 3)}<button class="btn primario">Revisar y guardar</button></form>`)) : abrirCapa(`<h2>Reportar con voz</h2><p>${esc(titulo(e))}</p><div class="grabando"><div class="pulso"></div><p>Escuchando (simulado)…</p><button class="btn primario" data-accion="finVozUno" data-id="${e.id}">■ Listo</button></div>`),
    finVozUno: e => capaReporte(e, 'Se terminó el borrador y se envió para revisión.'),
    pedir: e => abrirCapa(`<h2>Pedir decisión al PE</h2><form data-form="pedir" data-id="${e.id}"><label>Pregunta<textarea name="pregunta" rows="2" required maxlength="300"></textarea></label><label>Opción 1<input name="a" required maxlength="60" value="Sí"></label><label>Opción 2<input name="b" required maxlength="60" value="No"></label><button class="btn primario">Enviar</button></form>`),
    decidir: (e, v) => { recordarPara(); e.decision.respuesta = e.decision.opciones[+v]; if (e.situacion === 'trabado') e.situacion = 'curso'; S.alertas.push({ para: e.resp, id: e.id, texto: 'El PE decidió sobre ' + nombreEnAviso(e) + ': ' + e.decision.respuesta }); avisar('Decisión enviada.', true); },
    alertar: e => { S.alertas.push({ para: e.resp, id: e.id, texto: 'El PE pide atención a ' + nombreEnAviso(e) + '.' }); avisar('Alerta enviada a ' + nombreCorto(e.resp) + ' (simulado).'); },
    leida: (_, v) => { misAlertas()[+v].leida = true; },
    aprobarCumplido: e => { recordarPara(); e.revisado = true; if (ruta()[1]) location.hash = ruta()[0]; avisar('Aprobado y enviado al historial.', true); },
    reabrir: e => { recordarPara(); e.situacion = 'curso'; e.cumplido = null; S.alertas.push({ para: e.resp, id: e.id, texto: 'El PE reabrió ' + nombreEnAviso(e) + '.' }); avisar('Encargo reabierto.', true); },
    reserva: capaReserva,
    reordenar: () => { fijo = null; },
    quitarDoc: (e, v) => { recordarPara(); e.docs.splice(+v, 1); avisar('Documento quitado.', true); },
    quitarFoto: () => { delete S.fotos[S.usuario]; },
    guardarFoto: () => {
      const salida = document.createElement('canvas');
      salida.width = salida.height = 160;
      salida.getContext('2d').drawImage($('#lienzo'), 0, 0, 160, 160);
      (S.fotos = S.fotos || {})[S.usuario] = salida.toDataURL('image/jpeg', .85);
      recorte = null; cerrarCapa(); avisar('Foto actualizada.');
    },
    ocultarPasos: () => hecho('oculto'),
    rellenar: (_, v, id, b) => { const c = b.closest('form').elements[b.dataset.campo]; c.value = v; c.focus(); return false; },
    plantilla: (_, v, id, b) => {
      const f = b.closest('form'), [, titulo, hito, n] = PLANTILLAS[+v];
      f.titulo.value = titulo; f.hito.value = hito; f.hitoFecha.value = iso(enDias(n)); f.plazo.value = iso(enDias(n));
      f.querySelector('details').open = true;
      f.titulo.focus(); f.titulo.setSelectionRange(titulo.length - 1, titulo.length);
      return false;
    },
    dictarNuevo: () => {
      if (IA) {
        limpiarVoz('nuevo');
        abrirCapa(`<h2>Dictar el encargo</h2><form data-form="dictarNuevo" class="pila">
          ${cuadro('nuevo', 'Diga qué se encarga, a quién y para cuándo', 3)}
          <button class="btn primario">Completar el formulario</button></form>`);
        return false;
      }
      const f = $('form[data-form=nuevo]');
      f.titulo.value = 'Cronograma de trabajo del encargo'; f.plazo.value = iso(enDias(7));
      f.titulo.scrollIntoView({ block: 'center' });
      avisar('Completado con un dictado de ejemplo. Elija responsable y revise.');
      return false;
    },
    cargarEjemplo: () => { $('form[data-form=leer]').elements.texto.value = ejemploTabla(); return false; },
    cancelarImport: () => { importacion = null; },
    corregir: (e, v) => {
      const [campo, i] = v.split(':');
      abrirCapa(`<h2>Corregir</h2><form data-form="corregir" data-id="${e.id}" data-v="${v}"><label>Texto<textarea name="texto" rows="3" required maxlength="500">${esc(e[campo][+i].texto)}</textarea></label><button class="btn primario">Guardar corrección</button></form>`);
    },
    editarDatos: e => { limpiarVoz('datos'); capaDatos(e); },
    verificar: e => { abiertos.add(e.id); abrirEncargo(e.id); },
    filtro: (_, v) => { filtro = filtro === v ? '' : v; },
    orden: (_, v) => { orden = v; },
    ninguno: () => { marcados.clear(); },
    aplicarResp: () => { aplicado = true; requestAnimationFrame(() => { const x = $('.filtro-puesto'); if (x) x.scrollIntoView({ block: 'center' }); }); },
    cambiarResp: () => { aplicado = false; },
    reportar: (_, v) => {
      const e = encargo(reporte.ids[reporte.i]);
      const nota = $('#nota').value.trim();
      registrarAvance(e, v, nota || TIPOS[v] + '.');
      reporte.i++;
      if (reporte.i === reporte.ids.length) { puntuar(10); confeti(); }
    },
    saltar: () => { reporte.i++; },
    grabar: (_, v) => {
      grabacion = { modo: v, seg: 0, pausa: false, reloj: setInterval(() => {
        if (!grabacion.pausa) grabacion.seg++;
        const r = $('#reloj');
        if (r) r.textContent = String(Math.floor(grabacion.seg / 60)).padStart(2, '0') + ':' + String(grabacion.seg % 60).padStart(2, '0');
      }, 1000) };
    },
    pausar: () => { grabacion.pausa = !grabacion.pausa; },
    detener: () => { clearInterval(grabacion.reloj); S.propuestas.push(...propuestasEjemplo(grabacion.modo, grabacion.seg)); grabacion = null; hecho('reunion'); avisar('Grabación guardada. Confirme los encargos en el paso 2.'); },
    cancelar: () => { clearInterval(grabacion.reloj); grabacion = null; },
    descartar: (_, v, id) => { recordarPara(); S.propuestas = S.propuestas.filter(p => p.id !== id); avisar('Propuesta descartada.', true); },
    hablar: () => { dictado = { oyendo: true }; },
    finDictado: () => { dictado = { oyendo: false }; },
    cancelarDictado: () => { dictado = null; },
    imprimir: () => { window.print(); return false; },
    cerrar: () => { cerrarCapa(); return false; },
    deshacer: () => { if (deshacer) { S = JSON.parse(deshacer); deshacer = null; $('#aviso').classList.remove('ver'); } },
    reiniciar: () => { const u = S.usuario; S = inicial(); S.usuario = u; abiertos.clear(); expandidos.clear(); marcados.clear(); aplicado = false; Object.assign(hist, { anio: '', mes: '', orden: 'fecha' }); filtro = ''; reporte = dictado = null; avisar('Datos de ejemplo restaurados.'); }
  };
  const SIN_REDIBUJO = ['avance', 'vozUno', 'finVozUno', 'pedir', 'reserva', 'corregir', 'editarDatos', 'nota'];   // abren o cambian una capa

  document.addEventListener('click', ev => {
    if (ev.target.id === 'capa') { cerrarCapa(); return; }
    const b = ev.target.closest('[data-accion]');
    if (!b) {
      // Tocar cualquier parte libre de la tarjeta abre la ficha.
      const t = ev.target.closest('[data-abrir]');
      if (t && !ev.target.closest('a,button,input,label,form')) location.hash = t.dataset.abrir;
      return;
    }
    const { accion, id, v } = b.dataset;
    if (ACCIONES[accion](id ? encargo(id) : null, v, id, b) === false) return;
    if (!SIN_REDIBUJO.includes(accion)) dibujar();
  });

  document.addEventListener('submit', ev => {
    ev.preventDefault();
    const f = ev.target, tipo = f.dataset.form, datos = new FormData(f), d = Object.fromEntries(datos), e = f.dataset.id ? encargo(f.dataset.id) : null;
    if (tipo.startsWith('ia')) {
      if (ocupada) return;
      detenerDictado(false);
      if (grabando) { avisar('Primero detenga la grabación.'); return; }
      delete notas[{ iaReunion: 'reunion', iaReporte: 'reporte', iaConsulta: 'consulta', iaVoz: 'voz' }[tipo]];
      if (tipo === 'iaVoz') { iaTexto.voz = ''; capaReporte(e, d.texto.slice(0, 500)); return; }
      if (tipo === 'iaConsulta') {
        const de = S.usuario;
        preguntar('consulta', d.texto, contexto(visibles()), r => { respuestas.unshift({ de, pregunta: d.texto, respuesta: r.respuesta, encargos: r.encargos }); iaTexto.consulta = ''; });
      }
      if (tipo === 'iaReporte') {
        const mios = visibles().filter(x => activo(x) && puedeReportar(x) && !x.reservado);
        preguntar('reporte', d.texto, contexto(mios), r => { dictado = { oyendo: false, lista: r.reportes.filter(x => mios.some(m => m.id === x.id)), sinAsignar: r.sin_asignar }; iaTexto.reporte = ''; });
      }
      if (tipo === 'iaReunion') {
        preguntar('reunion', d.texto, contexto(visibles().filter(activo)), r => {
          const reunion = 'Propuesta de Claude · ' + new Date().toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
          S.propuestas.push(...r.encargos.map(x => ({ id: nuevoId('n'), titulo: x.titulo.slice(0, 150), resp: personas.some(p => p.id === x.responsable) ? x.responsable : '', plazo: /^\d{4}-\d{2}-\d{2}$/.test(x.plazo) ? x.plazo : '', frase: '«' + x.frase + '»', reunion })));
          hecho('reunion'); iaTexto.reunion = '';
          avisar(r.encargos.length ? 'Revise y confirme en el paso 2.' : 'No se encontraron encargos claros.');
        });
      }
      return;
    }
    if (tipo === 'dictarNuevo') {
      detenerDictado(false);
      if (grabando) { avisar('Primero detenga la grabación.'); return; }
      completarNuevo(d.texto, f.querySelector('button.primario'));
      return;
    }
    if (tipo === 'chat') {
      detenerDictado(false);
      if (grabando) { avisar('Primero detenga la grabación.'); return; }
      let texto = (d.texto || '').trim();
      if (!texto && !notas.chat) { avisar('Escriba o grabe un mensaje.'); return; }
      refs.slice().sort((a, b) => b.nombre.length - a.nombre.length).forEach(r => { texto = texto.split('@' + r.nombre).join('@[' + r.id + ']'); });
      refs = [];
      mensajes().push({ id: nuevoId('c'), ts: Date.now(), autor: S.usuario, texto: texto.slice(0, 1200), audio: guardarNota('chat') });
      iaTexto.chat = '';
    }
    if (tipo === 'comentar') comentar(e, d.texto);
    if (tipo === 'notaPE') {
      detenerDictado(false);
      if (grabando) { avisar('Primero detenga la grabación.'); return; }
      const texto = (d.texto || '').trim();
      if (!texto && !notas.com) { avisar('Escriba o grabe su comentario.'); return; }
      comentar(e, texto.slice(0, 500) || 'Nota de voz', guardarNota('com'));
      iaTexto.com = '';
      avisar('Comentario enviado.');
      if (IA && texto && (esPE() || S.usuario === e.resp)) proponerCambios(e, texto);
    }
    if (tipo === 'hito') e.hitos.push({ t: d.texto, fecha: d.fecha, hecho: false });
    if (tipo === 'avance') { registrarAvance(e, d.tipo, d.texto); avisar('Reporte registrado.'); }
    if (tipo === 'pedir') { e.decision = { pregunta: d.pregunta, opciones: [d.a, d.b], autor: S.usuario }; avisar('Enviado al PE.'); }
    if (tipo === 'dictado') {
      const ids = datos.getAll('incluir');
      ids.forEach(id => registrarAvance(encargo(id), d['tipo-' + id], d['texto-' + id]));
      dictado = null;
      hecho('dictado');
      avisar(plural(ids.length, 'reporte registrado.', 'reportes registrados.'));
      location.hash = 'encargos';
    }
    if (tipo === 'corregir') { const [campo, i] = f.dataset.v.split(':'); e[campo][+i].texto = d.texto; avisar('Corregido.'); }
    if (tipo === 'datos') {
      if (grabando) { avisar('Primero detenga la grabación.'); return; }
      detenerDictado(false);
      const dicho = (d.nota || '').trim();
      if (dicho || notas.datos) comentar(e, dicho.slice(0, 500) || 'Nota de voz', guardarNota('datos'));
      e.titulo = d.titulo; e.resultado = d.resultado; e.plazo = d.plazo; iaTexto.datos = ''; avisar('Datos corregidos.');
    }
    if (tipo === 'leer') {
      const filas = analizar(d.texto);
      if (!filas || !filas.length) { avisar('No se encontró la columna «Título» con filas debajo.'); return; }
      importacion = filas;
    }
    if (tipo === 'importar') {
      const elegidas = datos.getAll('incluir').map(Number);
      if (!elegidas.length || elegidas.some(i => !d['resp-' + i] || !d['plazo-' + i])) { avisar('Marque al menos uno y complete responsable y plazo.'); return; }
      elegidas.forEach(i => {
        const x = importacion[i], resp = d['resp-' + i];
        S.encargos.push(nuevoEncargo({
          id: nuevoId('e'), titulo: x.titulo, area: (personas.find(p => p.id === resp).areas || [])[0] || 'GG', resp, seg: x.seg || resp,
          resultado: x.resultado, plazo: d['plazo-' + i], hitos: x.hito ? [{ t: x.hito, fecha: '', hecho: false }] : []
        }));
      });
      importacion = null;
      avisar(plural(elegidas.length, 'encargo importado.', 'encargos importados.'));
      location.hash = 'encargos';
    }
    if (tipo === 'reserva') {
      e.reservado = !!d.reservado; e.verificar = !!d.verificar; e.ocultarTitulo = !!d.ocultar;
      e.acceso = datos.getAll('acceso');
      abiertos.add(e.id);
      avisar(e.reservado ? 'Reserva guardada.' : 'Encargo sin reserva.');
    }
    if (tipo === 'nuevo' || tipo === 'aprobar') {
      const nuevo = nuevoEncargo({
        id: nuevoId('e'), titulo: d.titulo, area: (personas.find(p => p.id === d.resp).areas || [])[0] || 'GG', resp: d.resp, seg: d.seg || d.resp,
        resultado: d.resultado || '', plazo: d.plazo, hitos: d.hito ? [{ t: d.hito, fecha: d.hitoFecha || '', hecho: false }] : []
      });
      // Quien crea un encargo para otra persona conserva acceso si lo reserva.
      if (esEditor() && S.usuario !== nuevo.resp) nuevo.acceso.push(S.usuario);
      S.encargos.push(nuevo);
      if (esPE()) [...new Set([nuevo.resp, nuevo.seg])].forEach(para => S.alertas.push({ para, id: nuevo.id, texto: 'El PE ' + (para === nuevo.resp ? 'le encargó ' : 'lo puso de soporte en ') + nombreEnAviso(nuevo) + '.' }));
      if (tipo === 'aprobar') { S.propuestas = S.propuestas.filter(p => p.id !== f.dataset.id); avisar('Encargo creado.'); }
      else {
        avisar('Encargo guardado.');
        location.hash = 'encargos/' + nuevo.id;
        if (d.reservar) { nuevo.reservado = true; abiertos.add(nuevo.id); setTimeout(() => capaReserva(nuevo), 50); }
        return;
      }
    }
    cerrarCapa();
    dibujar();
  });

  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'usuario') { cerrarCapa(); S.usuario = t.value; abiertos.clear(); marcados.clear(); aplicado = false; filtro = ''; location.hash = menus()[0][0]; dibujar(); return; }
    const { cambio, id, v } = t.dataset;
    if (t.dataset.ia) iaTexto[t.dataset.ia] = t.value;
    if (cambio === 'transcripcion' && t.files[0]) t.files[0].text().then(x => { iaTexto.reunion = x.slice(0, 40000); const a = $('[data-ia=reunion]'); if (a) a.value = iaTexto.reunion; });
    if (cambio === 'hito') { encargo(id).hitos[+v].hecho = t.checked; hecho('cumplir'); dibujar(); }
    if (cambio === 'archivo' && t.files[0]) t.files[0].text().then(x => { t.form.elements.texto.value = x; });
    if (cambio === 'docs' && t.files.length) encolar(id, t.files);
    if (cambio === 'foto' && t.files[0]) { abrirRecorte(t.files[0]); t.value = ''; }
    if (cambio === 'plazo' && t.value) { encargo(id).plazo = t.value; dibujar(); avisar('Plazo actualizado.'); }
    if (cambio === 'marca') { if (t.checked) marcados.add(v); else marcados.delete(v); dibujar(); }
    if (cambio === 'hist') { hist[v] = t.value; if (v === 'anio') hist.mes = ''; dibujar(); }
  });

  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') cerrarCapa(); });
  document.addEventListener('input', ev => { const k = ev.target.dataset && ev.target.dataset.ia; if (k) iaTexto[k] = ev.target.value; if (k === 'chat') sugerir(ev.target); });
  setInterval(() => { if (!document.hidden) { sincronizar(); if (porDibujar) refrescar(); } }, 8000);
  if (IA) { const s = document.querySelector('.titulo span'); if (s) s.textContent = 'IA en prueba · datos ficticios'; }

  // Deslizar (PE): mientras se arrastra, la tarjeta dice qué va a pasar y cuándo basta soltar.
  let toque = null;
  document.addEventListener('pointerdown', ev => {
    const t = ev.target.closest('[data-deslizar]');
    if (t && !ev.target.closest('button') && ev.button === 0) toque = { t, x: ev.clientX, y: ev.clientY, dx: 0 };
  });
  document.addEventListener('pointermove', ev => {
    if (!toque) return;
    const dx = ev.clientX - toque.x, dy = ev.clientY - toque.y;
    if (!toque.dx && (Math.abs(dx) < 16 || Math.abs(dx) < Math.abs(dy))) return;
    toque.dx = dx || 0.1;
    const t = toque.t, paso = dx > 0 ? 1 : -1, e = encargo(t.dataset.id);
    const nuevo = nivelSiguiente(e, paso), tope = nuevo === e.importancia, listo = !tope && Math.abs(dx) > UMBRAL;
    let letrero = t.querySelector('.letrero');
    if (!letrero) { letrero = document.createElement('div'); letrero.className = 'letrero'; letrero.setAttribute('role', 'status'); t.appendChild(letrero); }
    const accion = (paso > 0 ? '▲ Subir a ' : '▼ Bajar a ') + NIVELES[nuevo];
    const html = tope ? `<b>Ya está en ${NIVELES[e.importancia]}</b><span>No hay otro nivel</span>`
      : `<b>${accion}</b><span>${listo ? 'Suelte para confirmar' : 'Siga deslizando · soltar aquí no cambia nada'}</span>`;
    if (letrero.innerHTML !== html) letrero.innerHTML = html;
    t.dataset.gesto = paso > 0 ? 'sube' : 'baja';
    t.classList.toggle('listo', listo);
    t.style.transform = `translateX(${Math.max(-60, Math.min(60, dx / 2))}px)`;
  });
  function soltar(ev) {
    if (!toque) return;
    const { t, dx } = toque;
    toque = null;
    if (!dx) return;
    t.style.transform = ''; delete t.dataset.gesto; t.classList.remove('listo');
    const letrero = t.querySelector('.letrero');
    if (letrero) letrero.remove();
    // Evita que el arrastre abra la ficha; se retira enseguida porque en pantalla táctil no llega ningún clic.
    const tragar = c => { c.preventDefault(); c.stopPropagation(); };
    document.addEventListener('click', tragar, true);
    setTimeout(() => document.removeEventListener('click', tragar, true), 50);
    if (ev.type === 'pointerup' && Math.abs(dx) > UMBRAL) { cambiarImportancia(encargo(t.dataset.id), dx > 0 ? 1 : -1); setTimeout(dibujar, 0); }
  }
  document.addEventListener('pointerup', soltar);
  document.addEventListener('pointercancel', soltar);
  document.addEventListener('dragstart', ev => { if (ev.target.closest('[data-deslizar]')) ev.preventDefault(); });

  // Arrastrar y soltar archivos. Fuera de una zona de destino, el navegador no debe abrirlos.
  const conArchivos = ev => ev.dataTransfer && [...ev.dataTransfer.types].includes('Files');
  document.addEventListener('dragover', ev => {
    if (!conArchivos(ev)) return;
    ev.preventDefault();
    const z = ev.target.closest('[data-soltar]');
    ev.dataTransfer.dropEffect = z ? 'copy' : 'none';
    document.querySelectorAll('.soltar.encima').forEach(x => { if (x !== z) x.classList.remove('encima'); });
    if (z) z.classList.add('encima');
  });
  document.addEventListener('dragleave', ev => { const z = ev.target.closest && ev.target.closest('[data-soltar]'); if (z && !z.contains(ev.relatedTarget)) z.classList.remove('encima'); });
  document.addEventListener('drop', ev => {
    if (!conArchivos(ev)) return;
    ev.preventDefault();
    const z = ev.target.closest('[data-soltar]');
    if (!z) return;
    z.classList.remove('encima');
    const archivos = ev.dataTransfer.files;
    if (z.dataset.soltar === 'doc') encolar(z.dataset.id, archivos);
    else if (/\.(csv|tsv|txt)$/i.test(archivos[0].name)) archivos[0].text().then(x => { z.closest('form').elements.texto.value = x; avisar('Archivo leído. Revise antes de importar.'); });
    else avisar('Solo archivos CSV, TSV o de texto.');
  });

  // Recorte de foto: arrastrar, acercar o mover con las flechas.
  let arrastre = null;
  document.addEventListener('pointerdown', ev => { if (ev.target.id === 'lienzo' && recorte) { arrastre = { x: ev.clientX - recorte.x, y: ev.clientY - recorte.y }; ev.target.setPointerCapture && ev.isTrusted && ev.target.setPointerCapture(ev.pointerId); } });
  document.addEventListener('pointermove', ev => { if (arrastre && recorte) { recorte.x = ev.clientX - arrastre.x; recorte.y = ev.clientY - arrastre.y; pintarRecorte(); } });
  document.addEventListener('pointerup', () => { arrastre = null; });
  document.addEventListener('input', ev => { if (ev.target.id === 'zoom' && recorte) { recorte.z = +ev.target.value; pintarRecorte(); } });
  document.addEventListener('keydown', ev => {
    const d = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[ev.key];
    if (d && ev.target.id === 'lienzo' && recorte) { ev.preventDefault(); recorte.x += d[0]; recorte.y += d[1]; pintarRecorte(); }
  });

  window.addEventListener('hashchange', alNavegar);
  alNavegar();
  revisarPermisos();
})();
