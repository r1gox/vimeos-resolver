var __LAST_ORIGIN__ = "";
// ============================================================
// PROXY HLS FUERA DE CLOUDFLARE (Render / Railway / VPS)
// Pon aquí tu URL sin barra final. Ejemplo:
//   https://vimeos-proxy-xxxx.onrender.com
// Si dejas vacío, se usa env.PROXY_BASE del dashboard (si existe).
// ============================================================
//var PROXY_BASE_HARDCODE = "https://kinox-proxy.onrender.com";
var __PROXY_BASE__ = "";
// src/index.js — MovieZone Worker (Lamovie + Hackstore + PelisPlusHD)
// Module worker (Wrangler moderno). El patrón addEventListener('fetch', ...)
// clásico se retiró: event.env no existe en ese modelo y es código muerto
// junto al export default de abajo.
export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(request, env || {});
    } catch (eTop) {
      // Red de seguridad: nunca dejar que una excepción no controlada
      // devuelva la página de error genérica de Cloudflare (1101) en vez de JSON.
      return json({ success: false, error: (eTop && eTop.message) || 'Error interno' }, 500);
    }
  }
};

var HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
};

var LAMOVIE_API = 'https://lamovie.org/wp-api/v1';
var LAMOVIE_BASE = 'https://lamovie.org';
var HACKSTORE_BASE = 'https://hackstore.is'; //https://hackstore.is/
var HACKSTORE_API = 'https://tmdb.hackstore.is';
var HACKSTORE_TMDB_IMG = 'https://image.tmdb.org/t/p/';
var PELISPLUS_BASE = 'https://www.pelisplushd.la';
var PELISPLUS_BZ_BASE = 'https://pelisplushd.bz';
var PELISPLUSTV_BASE = 'https://pelisplustv.lat';
var PELISPLUSTV_PLAYER = 'https://player.pelisplustv.lat';
// Cuevana (blog) → catálogo/embeds en mubiplex.lat
var CUEVANA_BASE = 'https://cuevana4prohd.blogspot.com';
var MUBIPLEX_API = 'https://mubiplex.lat/api.php';
var MUBIPLEX_EMBED = 'https://mubiplex.lat/embed.php';
var CUEVANA_TMDB_KEY = 'cc5b94165972aa509a349161d13d4fc9';
// NO mezclar dominios PelisPlus: .la (fuente 3), .bz (fuente 9) y .to son catálogos distintos.
var PELISPLUS_TO_BASE = 'https://pelisplushd.la'; // referencia; NO usar como espejo de .bz

/**
 * Switch PelisPlus en búsqueda UNIVERSAL (/?q=  y  /search?q=)
 *   'to'  → pelisplushd.to  (fuente 3)
 *   'bz'  → pelisplushd.bz  (fuente 9)  ← recomendado (sin Cloudflare challenge)
 * Rutas fijas /3/... y /9/... NO se ven afectadas; solo el buscador global.
 * Cambia solo esta línea para probar:
 */
var PELISPLUS_UNIVERSAL = 'bz'; // 'to' | 'bz'
var ANIMEAV1_BASE = 'https://animeav1.com';
var DORAMASFLIX_BASE = 'https://doramasflix.io';
var DORAMASFLIX_GQL = 'https://user-api.fluxcedene.net/graphql';
var FUTBOLLIBRE_BASE = 'https://futbollibrefullhd.org';
var FUTBOLLIBRE_AGENDA_API = 'https://api.wqxag.com/diaries.json';
var FUTBOLLIBRE_IMG_CDN = 'https://img.wqxag.com';
// Metadatos TMDB vía worker público (no cambia el flujo de embeds/fuentes)
var TMDB_META_API = ''; // desactivado: meta solo de la página fuente (+ TMDB key si hay)
var FUTBOLLIBRE_IMG_BASE = FUTBOLLIBRE_BASE;
var FUTBOLLIBRE_IMG_DEFAULT = FUTBOLLIBRE_BASE + '/img/logo-futbol-libre.png';
var STREAMXHD_BASE = 'https://streamxhd.com';
var JKANIME_BASE = 'https://jkanime.net';

/** Headers para fetch a jkanime.net (Referer/Origin + extras CSRF/AJAX). */
function jkanimeHeaders(extra) {
  // No enviar Origin en GET de documento (dispara WAF/403 en varios sitios).
  var h = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    Accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    'Upgrade-Insecure-Requests': '1',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-Fetch-User': '?1',
    Referer: JKANIME_BASE + '/'
  };
  if (extra && typeof extra === 'object') {
    for (var k in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, k) && extra[k] != null) {
        h[k] = extra[k];
      }
    }
  }
  return h;
}

/** Cookies de una Response (Workers modernos: getSetCookie). */
function jkanimePickCookies(res) {
  try {
    if (res && res.headers && typeof res.headers.getSetCookie === 'function') {
      var arr = res.headers.getSetCookie() || [];
      return arr
        .map(function (c) {
          return String(c).split(';')[0].trim();
        })
        .filter(Boolean)
        .join('; ');
    }
    var one = res && res.headers ? res.headers.get('set-cookie') : null;
    if (one) return String(one).split(',').map(function (c) { return c.split(';')[0].trim(); }).filter(Boolean).join('; ');
  } catch (e) {}
  return '';
}

var __jkCookieWarm = { at: 0, cookie: '' };

/**
 * Fetch a jkanime con calentamiento de cookies.
 * Mitiga 403 por WAF (Origin, sin cookie, UA pobre).
 * Si la IP del Worker sigue bloqueada, el 403 persistirá (fallback en MovieZone server).
 */
async function jkanimeFetch(url, opts) {
  opts = opts || {};
  var u = String(url || '');
  if (u.indexOf('http') !== 0) {
    u = JKANIME_BASE + (u.charAt(0) === '/' ? u : '/' + u);
  }
  var now = Date.now();
  // Calentar cookie cada 4 min
  if (!__jkCookieWarm.cookie || now - __jkCookieWarm.at > 240000) {
    try {
      var homeRes = await fetch(JKANIME_BASE + '/', {
        headers: jkanimeHeaders({ 'Sec-Fetch-Site': 'none', Referer: JKANIME_BASE + '/' }),
        redirect: 'follow'
      });
      var ck = jkanimePickCookies(homeRes);
      if (ck) {
        __jkCookieWarm.cookie = ck;
        __jkCookieWarm.at = now;
      } else {
        __jkCookieWarm.at = now;
      }
      // consumir body para no dejar socket colgado
      try { await homeRes.text(); } catch (e0) {}
    } catch (eWarm) {}
  }
  var hdrs = jkanimeHeaders(opts.headers || {});
  if (__jkCookieWarm.cookie) hdrs['Cookie'] = __jkCookieWarm.cookie;
  // AJAX
  if (opts.ajax) {
    hdrs['Accept'] = 'application/json, text/javascript, */*; q=0.01';
    hdrs['X-Requested-With'] = 'XMLHttpRequest';
    hdrs['Sec-Fetch-Dest'] = 'empty';
    hdrs['Sec-Fetch-Mode'] = 'cors';
    hdrs['Sec-Fetch-Site'] = 'same-origin';
  }
  var res = await fetch(u, {
    method: opts.method || 'GET',
    headers: hdrs,
    redirect: 'follow',
    body: opts.body || undefined
  });
  // Actualizar cookies si vienen nuevas
  try {
    var ck2 = jkanimePickCookies(res);
    if (ck2) {
      __jkCookieWarm.cookie = __jkCookieWarm.cookie
        ? __jkCookieWarm.cookie + '; ' + ck2
        : ck2;
      __jkCookieWarm.at = Date.now();
    }
  } catch (eC) {}
  return res;
}





// ============================================================
// Meta IMDb vía Cinemeta; imágenes oficiales vía TMDB (imdb_id = ttXXXX)
// ============================================================
var CINEMETA_BASE = 'https://v3-cinemeta.strem.io';
var METAHUB_BASE = 'https://images.metahub.space';


function metahubEpisodeStill(imdbId, season, episode) {
  if (!imdbId || !episode) return null;
  var tt = String(imdbId);
  if (tt.indexOf('tt') !== 0) tt = 'tt' + tt.replace(/^tt/i, '');
  var s = parseInt(season, 10) || 1;
  var e = parseInt(episode, 10) || 0;
  if (!e) return null;
  return 'https://episodes.metahub.space/' + tt + '/' + s + '/' + e + '/w780.jpg';
}

function esPortadaMetahub(u) {
  return /images\.metahub\.space|metahub\.space\/poster/i.test(String(u || ''));
}

function metahubPoster(imdbId, size) {
  size = size || 'medium';
  return METAHUB_BASE + '/poster/' + size + '/' + imdbId + '/img';
}
function metahubLogo(imdbId, size) {
  size = size || 'medium';
  return METAHUB_BASE + '/logo/' + size + '/' + imdbId + '/img';
}
function metahubBackground(imdbId, size) {
  size = size || 'medium';
  return METAHUB_BASE + '/background/' + size + '/' + imdbId + '/img';
}

async function fetchCinemetaByImdbId(imdbId, typeHint) {
  if (!imdbId) return null;
  imdbId = String(imdbId).trim();
  if (!/^tt\d+$/i.test(imdbId)) return null;

  var t = String(typeHint || '').toLowerCase();
  var kinds = /series|serie|anime|tv|show/.test(t)
    ? ['series', 'movie']
    : /movie|pelicula|film/.test(t)
      ? ['movie', 'series']
      : ['series', 'movie'];

  for (var i = 0; i < kinds.length; i++) {
    try {
      var res = await fetch(
        CINEMETA_BASE + '/meta/' + kinds[i] + '/' + imdbId + '.json',
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'MovieZoneMeta/1.0',
          },
        }
      );
      if (!res.ok) continue;
      var data = await res.json();
      if (data && data.meta && (data.meta.imdb_id || data.meta.id)) {
        return normalizarCinemetaMeta(data.meta, kinds[i]);
      }
    } catch (e) {}
  }
  return null;
}

function normalizarCinemetaMeta(meta, kind) {
  var imdbId = meta.imdb_id || meta.id || null;
  if (!imdbId) return null;

  var year = null;
  if (meta.year) {
    var ym = String(meta.year).match(/(19|20)\d{2}/);
    if (ym) year = ym[0];
  }
  if (!year && meta.released) year = String(meta.released).slice(0, 4);

  var rating = meta.imdbRating != null ? parseFloat(meta.imdbRating) : null;
  if (rating != null && isNaN(rating)) rating = null;

  var generos = Array.isArray(meta.genres)
    ? meta.genres
    : Array.isArray(meta.genre)
      ? meta.genre
      : [];

  return {
    imdb_id: imdbId,
    descripcion: meta.description || null,
    year: year,
    fecha_estreno: meta.released ? String(meta.released).slice(0, 10) : null,
    rating: rating,
    calificacion: rating,
    rating_source: rating != null ? 'imdb' : null,
    generos: generos,
    genero: generos.length ? generos.join(', ') : null,
    duracion_texto: meta.runtime || null,
    estado: meta.status || null,
    // Cinemeta aporta metadatos, pero las imágenes se obtienen exclusivamente de TMDB.
    imdb: {
      id: imdbId,
      rating: rating,
      generos: generos,
      duracion_texto: meta.runtime || null,
    },
  };
}

/** Usa solo imdb_id. Sin id → no hace nada (rápido). */
async function enriquecerSoloCinemeta(detalle, typeHint) {
  if (!detalle || detalle.success === false) return detalle;

  var imdbId =
    detalle.imdb_id ||
    (detalle.imdb && detalle.imdb.id) ||
    null;
  if (!imdbId || !/^tt\d+$/i.test(String(imdbId))) return detalle;

  var meta = await fetchCinemetaByImdbId(imdbId, typeHint || detalle.tipo);
  if (!meta) return detalle;

  // Si el year de la fuente no cuadra con Cinemeta → ese imdb_id NO es de esta obra
  var yFuente = detalle.year ? String(detalle.year).match(/(19|20)\d{2}/) : null;
  var yMeta = null;
  if (meta.year) {
    var ym1 = String(meta.year).match(/(19|20)\d{2}/);
    if (ym1) yMeta = ym1[0];
  }
  if (!yMeta && meta.fecha_estreno) {
    var ym2 = String(meta.fecha_estreno).match(/(19|20)\d{2}/);
    if (ym2) yMeta = ym2[0];
  }
  if (yFuente && yMeta && yFuente[0] !== yMeta) {
    // Descartar meta (logo/backdrop/rating_imdb de otra obra)
    detalle.fecha_estreno = detalle.fecha_estreno || null;
    // no aplicar imdb de otra serie/peli
    if (detalle.imdb_id && String(detalle.imdb_id) === String(imdbId)) {
      // dejar imdb_id solo si vino de fuente confiable; si solo era match débil, quitar
      // Conservamos imdb_id pero NO pintamos meta de Cinemeta
    }
    return detalle;
  }

  if (meta.rating != null) {
    var esAv1 = String(detalle.fuente || '') === 'animeav1' || String(detalle.source_id || '') === '4';
    var esJk = String(detalle.fuente || '') === 'jkanime' || String(detalle.source_id || '') === '5' ||
      /jkanime|^jk$/i.test(String(detalle.fuente || ''));
    if (esAv1 || esJk) {
      // Guardar IMDb aparte; el rating principal sigue siendo de la página
      detalle.rating_imdb = meta.rating;
      if (detalle.imdb && typeof detalle.imdb === 'object') detalle.imdb.rating = meta.rating;
      else detalle.imdb = Object.assign({}, detalle.imdb || {}, { id: meta.imdb_id || detalle.imdb_id, rating: meta.rating });
      if (detalle.rating_fuente != null) {
        detalle.rating = detalle.rating_fuente;
        detalle.calificacion = detalle.rating_fuente;
      } else if (detalle.calificacion != null) {
        detalle.rating = detalle.calificacion;
      }
      detalle.rating_source = 'fuente';
    } else {
      detalle.rating = meta.rating;
      detalle.calificacion = meta.rating;
      detalle.rating_source = 'imdb';
    }
  }
  // Year/fecha: la FUENTE manda. Cinemeta solo si falta year (nunca pisar 2026 con 2024 de otra obra)
  var esFuenteJkAv1 =
    String(detalle.fuente || '') === 'jkanime' ||
    String(detalle.fuente || '') === 'animeav1' ||
    String(detalle.source_id || '') === '5' ||
    String(detalle.source_id || '') === '4';
  if (meta.year && !detalle.year) {
    detalle.year = meta.year;
  }
  if (meta.fecha_estreno && !detalle.fecha_estreno) {
    var alC = alinearFechaConYear(detalle.year || meta.year, meta.fecha_estreno);
    if (alC.fecha_estreno && detalle.year) {
      var yDet = String(detalle.year).match(/(19|20)\d{2}/);
      var yFe = String(alC.fecha_estreno).match(/(19|20)\d{2}/);
      if (yDet && yFe && yDet[0] === yFe[0]) {
        detalle.fecha_estreno = alC.fecha_estreno;
      }
    } else if (alC.fecha_estreno && !detalle.year && !esFuenteJkAv1) {
      // Solo rellenar year+fecha desde Cinemeta si NO es JK/AV1 (evita serie padre)
      detalle.fecha_estreno = alC.fecha_estreno;
      if (alC.year) detalle.year = alC.year;
    }
  }
  // Si year y fecha chocan → fecha no es de esta obra
  if (detalle.year && detalle.fecha_estreno) {
    var alD = alinearFechaConYear(detalle.year, detalle.fecha_estreno);
    detalle.year = alD.year || detalle.year;
    if (alD.meta_invalida) detalle.fecha_estreno = null;
    else detalle.fecha_estreno = alD.fecha_estreno;
  }
  if (meta.generos && meta.generos.length) {
    if (!detalle.generos || !detalle.generos.length) detalle.generos = meta.generos;
    if (!detalle.genero) detalle.genero = meta.genero;
  }
  if (meta.duracion_texto && !detalle.duracion_texto) {
    detalle.duracion_texto = meta.duracion_texto;
  }
  if (meta.estado && !detalle.estado) detalle.estado = meta.estado;

  // Conservar la portada original de la fuente, pero nunca generar URLs MetaHub.
  var portadaFuente =
    detalle.portada_fuente_raw ||
    (detalle.portada && !esPortadaMetahub(detalle.portada) ? detalle.portada : null) ||
    null;
  if (portadaFuente) detalle.portada_fuente_raw = portadaFuente;

  detalle.imdb_id = meta.imdb_id;
  if (esPortadaMetahub(detalle.portada_imdb)) delete detalle.portada_imdb;
  if (esPortadaMetahub(detalle.logo_imdb)) delete detalle.logo_imdb;
  if (esPortadaMetahub(detalle.logo)) delete detalle.logo;
  if (esPortadaMetahub(detalle.backdrop)) delete detalle.backdrop;
  if (esPortadaMetahub(detalle.portada)) delete detalle.portada;
  if (!detalle.portada && portadaFuente) detalle.portada = portadaFuente;
  detalle.imdb = meta.imdb;

  // Descripción: siempre fuente; meta solo si no hay ninguna
  var descSrc = String(detalle.descripcion_fuente || detalle.descripcion || '').trim();
  if (descSrc) {
    detalle.descripcion = descSrc;
    if (!detalle.descripcion_fuente) detalle.descripcion_fuente = descSrc;
  } else if (meta.descripcion) {
    detalle.descripcion = meta.descripcion;
  }

  return detalle;
}


/** Nombre → tt… (Cinemeta search, estilo Stremio) */
async function resolverImdbIdPorTitulo(titulo, tipoHint, yearHint) {
  var q = String(titulo || '').trim();
  if (!q || q.length < 2) return null;

  var t = String(tipoHint || '').toLowerCase();
  var kind = /anime|serie|series|tv|dorama|show/.test(t) ? 'series' : 'movie';
  // si falla series, se prueba movie (y al revés)
  var kinds = kind === 'series' ? ['series', 'movie'] : ['movie', 'series'];

  var year = yearHint ? String(yearHint).match(/(19|20)\d{2}/) : null;
  year = year ? year[0] : null;

  for (var k = 0; k < kinds.length; k++) {
    try {
      var url =
        'https://v3-cinemeta.strem.io/catalog/' + kinds[k] +
        '/top/search=' + encodeURIComponent(q) + '.json';
      var res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' }
      });
      if (!res.ok) continue;
      var data = await res.json();
      var metas = (data && data.metas) || [];
      var best = null;
      for (var i = 0; i < metas.length; i++) {
        var m = metas[i];
        if (!m) continue;
        var id = m.imdb_id || m.id;
        if (!id || !/^tt\d+$/i.test(String(id))) continue;
        var name = String(m.name || m.title || '').toLowerCase();
        var qn = q.toLowerCase();
        var score = 0;
        if (name === qn) score += 100;
        else if (name.indexOf(qn) !== -1 || qn.indexOf(name) !== -1) score += 50;
        if (year && m.releaseInfo && String(m.releaseInfo).indexOf(year) !== -1) score += 40;
        if (year && m.year && String(m.year).indexOf(year) !== -1) score += 40;
        if (!best || score > best.score) best = { id: String(id), score: score };
      }
      // Umbral más bajo: animes con nombre distinto al de IMDb (Dogulwang → Tomb Raider King)
      if (best && best.score >= 40) return best.id;
      if (best && metas.length === 1) return best.id;
      if (best && !year) return best.id; // sin año, primer match razonable
      if (best && best.score >= 20) return best.id;
    } catch (e) {}
  }
  return null;
}

/** Fallback OMDb si Cinemeta search no da id */
async function resolverImdbIdOmdb(titulo, tipoHint) {
  var q = String(titulo || '').trim();
  if (!q) return null;
  var t = String(tipoHint || '').toLowerCase();
  var type = /anime|serie|series|tv|dorama/.test(t) ? 'series' : 'movie';
  try {
    var url =
      'https://www.omdbapi.com/?t=' + encodeURIComponent(q) +
      '&type=' + type +
      '&apikey=' + encodeURIComponent(__OMDB_KEY__ || 'trilogy');
    var res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    var d = await res.json();
    if ((!d || d.Response === 'False') && type === 'series') {
      url =
        'https://www.omdbapi.com/?t=' + encodeURIComponent(q) +
        '&apikey=' + encodeURIComponent(__OMDB_KEY__ || 'trilogy');
      res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (res.ok) d = await res.json();
    }
    if (d && d.Response !== 'False' && d.imdbID) return String(d.imdbID);
  } catch (e) {}
  return null;
}



function fechaAgendaEnEspanol(isoDate) {
  // isoDate: "2026-09-08"
  var m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  var meses = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
  ];
  var dia = parseInt(m[3], 10);
  var mes = meses[parseInt(m[2], 10) - 1] || m[2];
  var anio = m[1];
  return dia + ' de ' + mes + ' de ' + anio;
}

function portadaDesdeAgendaItem(attr) {
  try {
    var img =
      attr &&
      attr.country &&
      attr.country.data &&
      attr.country.data.attributes &&
      attr.country.data.attributes.image &&
      attr.country.data.attributes.image.data &&
      attr.country.data.attributes.image.data.attributes;
    if (!img) return FUTBOLLIBRE_IMG_DEFAULT;
    var path =
      (img.formats && img.formats.thumbnail && img.formats.thumbnail.url) ||
      (img.formats && img.formats.small && img.formats.small.url) ||
      img.url ||
      null;
    if (!path) return FUTBOLLIBRE_IMG_DEFAULT;
    if (path.indexOf('http') === 0) return path;
    return FUTBOLLIBRE_IMG_BASE + (path.charAt(0) === '/' ? path : '/' + path);
  } catch (e) {
    return FUTBOLLIBRE_IMG_DEFAULT;
  }
}



/** PelisPlus: el .jpg full suele ser placeholder; el -thumb es el real */
function portadaPelisplusThumb(url, slug) {
  var u = String(url || '').trim();
  if (!u && slug) {
    return PELISPLUS_BASE + '/poster/' + slug + '-thumb.jpg';
  }
  if (!u) return u;
  // ya es thumb
  if (/-thumb\.(jpg|jpeg|png|webp)(\?|$)/i.test(u)) return u;
  // full → thumb
  if (/\/poster\/[^\/\?]+\.(jpg|jpeg|png|webp)/i.test(u)) {
    return u.replace(/\.(jpg|jpeg|png|webp)(\?.*)?$/i, '-thumb.$1$2');
  }
  return u;
}
/*
var REPRODUCTORES_PERMITIDOS = [
  'vimeos.net', 'player.vimeos',
  'goodstream', 'streamwish', 'filemoon', 'voe.',
  'doodstream', 'dood.', 'ds2play', 'doods.pro', 'dsvplay',
  'streamtape', 'mixdrop', 'upstream',
  'vidmoly', 'mp4upload', 'uqload',
  'vidhide', 'vidguard', 'lulustream', 'filelions',
  'yourupload', 'supervideo', 'krakenfiles', 'ok.ru',
  'videoapp.zip', 'videoapp', 'waaw.', 'hqq.', 'netu.'
];
*/
var REPRODUCTORES_PERMITIDOS = [
  // Prioridad doramas / resolve HLS
  'streamtape',
  'streamwish', 'flaswish', 'strwish', 'ahvsh', 'streamhg',
  'voe.',
  'vidhide', 'streamhide', 'filelions', 'earnvids', 'smoothpre',

  // Resolve extra que ya tienes
  'vimeos.net', 'player.vimeos',
  'goodstream',
  'yourupload',
  'mp4upload',
  'ryderjet',

  // Opcional estable (embed / a veces útil)
  'filemoon',

  // PelisPlus .bz
  'embed69', 'embed69.org',

  // Byse (AnimeAV1) — mirrors rotan: byselapuix, n1mwq.org, byse.sx, etc.
  'byse.', 'byse.sx', 'bysefujedu', 'bysezejataos', 'byselapuix', 'byse',
  'n1mwq.org', 'n1mwq'
];
var REPRODUCTORES_BLOQUEADOS = [
  'lamovie.org', 'lamovie', 'youtube.com', 'youtu.be',
  'youtube-nocookie', 'example.com',
  'sblongvu', 'sbfull', 'fembed', '4shared',
  'oembed', 'wp-json', 'hackstore.fo', 'hackstore.is', 'hackstore'
];

var PALABRAS_BLOQUEADAS_BUSQUEDA = ['estrenos', 'populares', 'genero', 'categoria', 'pagina'];

// ======================================================
// ROUTER
// ======================================================
async function handleRequest(request, env) {
  // API key TMDB opcional (Cloudflare Worker secret / var)
  try {
    if (env && env.PROXY_BASE) {
      __PROXY_BASE__ = String(env.PROXY_BASE).replace(/\/$/, '');
    } else if (typeof PROXY_BASE_HARDCODE === 'string' && PROXY_BASE_HARDCODE &&
               PROXY_BASE_HARDCODE.indexOf('CAMBIA-ESTO') === -1) {
      __PROXY_BASE__ = String(PROXY_BASE_HARDCODE).replace(/\/$/, '');
    } else {
      __PROXY_BASE__ = '';
    }
    if (env && env.TMDB_API_KEY) __TMDB_KEY__ = env.TMDB_API_KEY;
    if (env && env.OMDB_API_KEY) __OMDB_KEY__ = env.OMDB_API_KEY;
  } catch (eEnv) { /* ok */ }

  var url = new URL(request.url);
  var path = url.pathname.replace(/\/+$/, '') || '/';
  var parts = path.split('/').filter(Boolean);

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders()
    });
  }

  // Debug: ver si PROXY_BASE llega al Worker
  if (parts[0] === 'debug' && parts[1] === 'env') {
    var keys = [];
    try {
      if (env && typeof env === 'object') keys = Object.keys(env);
    } catch (eK) {}
    return json({
      ok: true,
      proxy_base_set: !!__PROXY_BASE__,
      proxy_base: __PROXY_BASE__ || null,
      env_keys: keys,
      hint: !__PROXY_BASE__
        ? 'PROXY_BASE no está. En Cloudflare → Worker → Settings → Variables and secrets → Add → Name: PROXY_BASE → Value: https://tu-app.onrender.com → Save → Deploy'
        : 'PROXY_BASE OK'
    });
  }

  var origin = url.origin;
  try { __LAST_ORIGIN__ = origin; } catch (eO) {}
  var seasonQ = url.searchParams.get('season');
  var episodeQ = url.searchParams.get('episode');
  var playersQ = url.searchParams.get('players') === '1';
  var maxCapsQ = parseInt(url.searchParams.get('maxCaps') || '5', 10);
  var sourceParam = normalizarSourceId(url.searchParams.get('source') || '');

  var commonOpts = {
    epFrom: url.searchParams.get('ep_from') || url.searchParams.get('epFrom') || null,
    epTo: url.searchParams.get('ep_to') || url.searchParams.get('epTo') || null,
    season: seasonQ ? parseInt(seasonQ, 10) : null,
    episode: episodeQ ? parseInt(episodeQ, 10) : null,
    players: playersQ,
    maxCaps: maxCapsQ,
    requestUrl: request.url
  };


  // ---------- PROXY HLS (reproduce m3u8 / segmentos con CORS) ----------
  // Solo /proxy?...  (NO confundir con &proxy=1 del endpoint /resolve)
  if (parts[0] === 'proxy') {
    // searchParams.get ya decodifica UNA vez; no volver a decodeURIComponent (rompe firmas con %)
    var proxyTarget = url.searchParams.get('url') || '';
    if (!proxyTarget) {
      // Fallback: parseo manual por si hay & dentro de url mal codificada
      var rawQ = (request.url.split('?')[1] || '');
      var mUrl = rawQ.match(/(?:^|&)url=([^&]+)/);
      if (mUrl) {
        try { proxyTarget = decodeURIComponent(mUrl[1]); } catch (eM) { proxyTarget = mUrl[1]; }
      }
    }
    if (!proxyTarget) {
      return json({ success: false, error: 'Falta url. Uso: /proxy?url={m3u8_o_segmento}&ref={referer}' }, 400);
    }
    if (!/^https?:\/\//i.test(proxyTarget)) {
      return json({ success: false, error: 'url debe ser http(s)', got: String(proxyTarget).slice(0, 80) }, 400);
    }
    try {
      return await handleProxy(request, proxyTarget);
    } catch (errP) {
      return json({ success: false, error: errP.message || 'Error en proxy' }, 502);
    }
  }

  // ---------- RESOLVE embed → m3u8 (vimeos / streamwish) ----------
  // /resolve?url=...  |  /resolve/vimeos?url=...  |  /resolve/streamwish?url=...
  // &proxy=1 añade proxy_url listo para el player
  if (parts[0] === 'resolve' || url.searchParams.has('resolve')) {
    var resolveUrl = url.searchParams.get('url') || url.searchParams.get('resolve') || '';
    var provider = (parts[1] || url.searchParams.get('provider') || '').toLowerCase();
    var wantProxy = url.searchParams.get('proxy') === '1' || url.searchParams.get('proxy') === 'true';
    if (!resolveUrl) {
      return json({
        success: false,
        error: 'Falta url del embed',
        uso: {
          auto: origin + '/resolve?url={embed}&proxy=1',
          vimeos: origin + '/resolve/vimeos?url={embed}&proxy=1',
          streamwish: origin + '/resolve/streamwish?url={embed}&proxy=1'
        }
      }, 400);
    }
    try {
      resolveUrl = decodeURIComponent(resolveUrl);
    } catch (eR) {}
    if (!provider) provider = detectarProviderEmbed(resolveUrl) || 'vimeos';
    try {
      var resolved;
      // Soporta vimeos, streamwish, vidhide, voe, goodstream (auto-detect)
      var supported = ['vimeos', 'streamwish', 'vidhide', 'morencius', 'voe', 'goodstream', 'streamtape', 'yourupload', 'mp4upload', 'ryderjet', 'uqload'];
      if (!provider || supported.indexOf(provider) === -1) {
        provider = detectarProviderEmbedFull(resolveUrl) || detectarProviderEmbed(resolveUrl) || 'vimeos';
      }
      if (provider === 'morencius' || provider === 'moricios' || provider === 'vidhigh') provider = 'vidhide';
      if (supported.indexOf(provider) === -1 && provider !== 'vidhide') {
        return json({ success: false, error: 'Provider no soportado: ' + provider + ' (usa vimeos|streamwish|vidhide|morencius|voe|goodstream)' }, 400);
      }
      resolved = await resolveByProvider(resolveUrl, provider, wantProxy ? origin : null);
      // Si pidieron proxy=1 y aún no hay proxy_url
      if (wantProxy && resolved && resolved.url && !resolved.proxy_url) {
        resolved.proxy_url = origin + '/proxy?url=' + encodeURIComponent(resolved.url);
        if (resolved.master) {
          resolved.proxy_master = origin + '/proxy?url=' + encodeURIComponent(resolved.master);
        }
      }
      return json(resolved);
    } catch (errR) {
      return json({ success: false, provider: provider || null, error: errR.message || 'Error resolviendo embed' }, 500);
    }
  }



  // ---------- Streamwish streamurl (JSON rico: hls, status, qualities + proxy) ----------
  // /wish/streamurl?url=https://streamwish.to/e/xxx
  // /streamurl?url=... (alias)
  // /wish/streamurl | /vidhide/streamurl | /voe/streamurl | /goodstream/streamurl | /streamurl?url=
  if (
    (parts[0] === 'wish' && parts[1] === 'streamurl') ||
    (parts[0] === 'vidhide' && parts[1] === 'streamurl') ||
    (parts[0] === 'morencius' && parts[1] === 'streamurl') ||
    (parts[0] === 'moricios' && parts[1] === 'streamurl') ||
    (parts[0] === 'vidhigh' && parts[1] === 'streamurl') ||
    (parts[0] === 'voe' && parts[1] === 'streamurl') ||
    (parts[0] === 'goodstream' && parts[1] === 'streamurl') ||
    (parts[0] === 'streamtape' && parts[1] === 'streamurl') ||
    (parts[0] === 'yourupload' && parts[1] === 'streamurl') ||
    (parts[0] === 'mp4upload' && parts[1] === 'streamurl') ||
    (parts[0] === 'ryderjet' && parts[1] === 'streamurl') ||
    (parts[0] === 'uqload' && parts[1] === 'streamurl') ||
    parts[0] === 'streamurl'
  ) {
    var swUrl = url.searchParams.get('url') || '';
    if (!swUrl) {
      return json({
        success: false,
        error: 'Falta url del embed',
        uso: {
          streamwish: origin + '/wish/streamurl?url=https://streamwish.to/e/XXXX',
          vidhide: origin + '/vidhide/streamurl?url=https://vidhidepro.com/v/XXXX',
          voe: origin + '/voe/streamurl?url=https://voe.sx/e/XXXX',
          goodstream: origin + '/goodstream/streamurl?url=https://goodstream.one/embed-XXXX.html',
          streamtape: origin + '/streamtape/streamurl?url=https://streamtape.com/e/XXXX',
          yourupload: origin + '/yourupload/streamurl?url=https://www.yourupload.com/embed/XXXX',
          mp4upload: origin + '/mp4upload/streamurl?url=https://www.mp4upload.com/embed-XXXX.html',
          ryderjet: origin + '/ryderjet/streamurl?url=https://ryderjet.com/embed/XXXX',
          uqload: origin + '/uqload/streamurl?url=https://embed69.org/uqlink.php?id=XXXX',
          auto: origin + '/streamurl?url={embed}'
        }
      }, 400);
    }
    try { swUrl = decodeURIComponent(swUrl); } catch (eSw) {}
    var forceProv = '';
    if (parts[0] === 'wish') forceProv = 'streamwish';
    else if (parts[0] === 'vidhide') forceProv = 'vidhide';
    else if (parts[0] === 'morencius' || parts[0] === 'moricios' || parts[0] === 'vidhigh') forceProv = 'vidhide';
    else if (parts[0] === 'voe') forceProv = 'voe';
    else if (parts[0] === 'goodstream') forceProv = 'goodstream';
    else if (parts[0] === 'streamtape') forceProv = 'streamtape';
    else if (parts[0] === 'yourupload') forceProv = 'yourupload';
    else if (parts[0] === 'mp4upload') forceProv = 'mp4upload';
    else if (parts[0] === 'ryderjet') forceProv = 'ryderjet';
    else if (parts[0] === 'uqload') forceProv = 'uqload';
    try {
      var rich = await buildProviderRichResponse(swUrl, origin, forceProv);
      return json(rich);
    } catch (errSw) {
      return json({ success: false, error: errSw.message || 'Error streamurl' }, 500);
    }
  }

  // ---------- Health ----------
  if (path === '/' && !url.searchParams.has('url') && !url.searchParams.has('q') && !url.searchParams.has('episodePostId')) {
    return json({
      status: 'ok',
      service: 'MovieZone Worker',
      sources: {
        '1': 'lamovie',
        '2': 'hackstore',
        '3': 'pelisplushd',
        '4': 'animeav1',
        '5': 'jkanime',
        '6': 'doramasflix',
        '7': 'futbollibre',
        '9': 'pelisplushd_bz',
        '10': 'pelisplustv'
      },
      endpoints: {
        search: origin + '/search?q={texto}',
        serie: origin + '/{id}/serie/{slug}',
        serie_episodio: origin + '/{id}/serie/{slug}/{temporada}/{episodio}',
        pelicula: origin + '/{id}/pelicula/{slug}',
        anime: origin + '/{id}/anime/{slug}',
        anime_basico: origin + '/{id}/anime/b/{slug}',
        estrenos_peliculas: origin + '/3/peliculas/estrenos',
        estrenos_series: origin + '/3/series/estrenos',
        estrenos_animes: origin + '/3/animes/estrenos',
        doramas_3: origin + '/3/doramas?page=1',
        doramas_9: origin + '/9/doramas?page=1',
        estrenos_animeav1: origin + '/4/animes/estrenos',
        recientes_animeav1: origin + '/4/animes/recientes',
        agregados_animeav1: origin + '/4/animes/agregados',
        home_animeav1: origin + '/4/home',
        emision_animeav1: origin + '/4/animes/emision',
        proximamente_animeav1: origin + '/4/animes/proximamente',
        populares_peliculas: origin + '/3/peliculas/populares',
        por_url: origin + '/?url={url_completa}',
        resolve_vimeos: origin + '/resolve/vimeos?url={embed}&proxy=1',
        resolve_streamwish: origin + '/resolve/streamwish?url={embed}&proxy=1',
        resolve_vidhide: origin + '/resolve/vidhide?url={embed}&proxy=1',
        resolve_voe: origin + '/resolve/voe?url={embed}&proxy=1',
        resolve_goodstream: origin + '/resolve/goodstream?url={embed}&proxy=1',
        resolve_auto: origin + '/resolve?url={embed}&proxy=1',
        proxy_hls: origin + '/proxy?url={m3u8}',
        streamwish_streamurl: origin + '/wish/streamurl?url={embed_streamwish}',
        vidhide_streamurl: origin + '/vidhide/streamurl?url={embed}',
        voe_streamurl: origin + '/voe/streamurl?url={embed}',
        goodstream_streamurl: origin + '/goodstream/streamurl?url={embed}',
        futbollibre_canales: origin + '/7/canales',
        futbollibre_agenda: origin + '/7/agenda',
        futbollibre_canal: origin + '/7/canal/{slug}',
        streamxhd_agenda: origin + '/8/agenda',
        streamxhd_canales: origin + '/8/canales'
      },
      ejemplos: {
        buscar: origin + '/search?q=acaramelados',
        lamovie_serie: origin + '/1/serie/acaramelados-2026',
        lamovie_cap: origin + '/1/serie/acaramelados-2026/1/1',
        hackstore_serie: origin + '/2/serie/asi-aprenderas-2026',
        hackstore_cap: origin + '/2/serie/asi-aprenderas-2026/1/1',
        pelisplus_serie: origin + '/3/serie/acaramelados',
        pelisplus_cap: origin + '/3/serie/acaramelados/1/1',
        estrenos: origin + '/3/peliculas/estrenos',
        bz_peliculas: origin + '/9/peliculas?page=1',
        bz_series: origin + '/9/series?page=1',
        bz_animes: origin + '/9/animes?page=1',
        bz_doramas: origin + '/9/doramas?page=1',
        bz_search: origin + '/9/search?q=the+office',
        search_3: origin + '/3/search?q=matrix'
      },
      nota: 'IDs de fuente: 1=lamovie, 2=hackstore, 3=pelisplushd, 4=animeav1, 9=pelisplushd_bz, 10=pelisplustv, 11=cuevana. Van en la ruta: /{id}/anime/{slug}',
      meta: 'Búsqueda y detalle se enriquecen con TMDB (géneros, sinopsis, rating, poster, backdrop, temporadas)'
    });
  }


  // ---------- /search?q= ----------

  
  // ---------- episodePostId (compat) ----------
  var episodePostId = url.searchParams.get('episodePostId');
  if (episodePostId) {
    try {
      var pd = await getPlayerLamovie(episodePostId);
      return json({
        success: true,
        fuente: 'lamovie',
        source_id: '1',
        tipo: 'Capitulo',
    titulo_episodio: (typeof tituloEpisodio !== 'undefined' ? tituloEpisodio : null),
    nombre: (typeof tituloEpisodio !== 'undefined' ? tituloEpisodio : null),
        postId: Number(episodePostId) || episodePostId,
        titulo: null,
        total: pd.embeds.length,
        embeds: pd.embeds.map(function (e) { return e.url; }),
        reproductores: pd.embeds,
        descargas: pd.downloads
      });
    } catch (err) {
      return json({ success: false, error: err.message }, 500);
    }
  }

  // ---------- Catálogos PelisPlus: /3/peliculas/estrenos, /3/series/estrenos, etc. ----------
  // parts: [3, peliculas, estrenos] o [pelisplushd, peliculas, estrenos]
  var catSource = normalizarSourceId(parts[0] || '');
  var catTipoIdx = catSource ? 1 : 0;
  var catSeccion = (parts[catTipoIdx] || '').toLowerCase(); // peliculas|series|animes|doramas|dorama|doramas
  var catFiltro = (parts[catTipoIdx + 1] || '').toLowerCase(); // estrenos|populares|''

  // /5/home lo maneja JKanime (no catálogo PelisPlus/AV1)
  var esFuenteJkCat = String(parts[0]) === '5' || parts[0] === 'jkanime' || parts[0] === 'jk';
  if (!esFuenteJkCat && (catSeccion === 'peliculas' || catSeccion === 'series' || catSeccion === 'animes' || catSeccion === 'doramas' || catSeccion === 'dorama' || catSeccion === 'episodios' || catSeccion === 'home') &&
      (catFiltro === 'estrenos' || catFiltro === 'populares' || catFiltro === 'emision' || catFiltro === 'proximo' || catFiltro === 'proximamente' || catFiltro === 'recientes' || catFiltro === 'agregados' || catFiltro === 'recien' || catFiltro === 'recien-agregados' || catFiltro === 'nuevos' || catFiltro === '' || catFiltro === 'page' || catSeccion === 'home' || catSeccion === 'episodios')) {
    var pageNum = parseInt(url.searchParams.get('page') || '1', 10);
    if (catFiltro === 'page' && parts[catTipoIdx + 2]) {
      pageNum = parseInt(parts[catTipoIdx + 2], 10) || 1;
      catFiltro = '';
    }
    var srcCat = catSource || sourceParam || '';
    // AnimeAV1: /4/animes/estrenos o /4/animes/emision → catálogo en emisión
    var esAnimeAv1Cat =
      String(parts[0]) === '4' ||
      parts[0] === 'animeav1' ||
      parts[0] === 'av1' ||
      srcCat === 'animeav1' ||
      srcCat === '4' ||
      srcCat === 'av1';

    try {
      var catalogo = null;
      // Cuevana (11): /11/peliculas?page=1 — catálogo mubiplex
      var esCuevanaCat =
        String(parts[0]) === '11' || parts[0] === 'cuevana' || parts[0] === 'cuevana3' || parts[0] === 'mubiplex' ||
        srcCat === 'cuevana' || srcCat === '11' || srcCat === 'mubiplex';
      if (esCuevanaCat) {
        if (catSeccion === 'peliculas' || catSeccion === 'movies' || catSeccion === 'home' || catSeccion === '') {
          var limitCvCat = parseInt(url.searchParams.get('limit') || '24', 10) || 24;
          return json(await listarCuevanaPeliculas(pageNum, limitCvCat, origin));
        }
        return json({
          success: false,
          fuente: 'cuevana',
          source_id: '11',
          error: 'Cuevana solo soporta peliculas. Usa /11/peliculas?page=1'
        }, 400);
      }
      if (esAnimeAv1Cat && (catSeccion === 'animes' || catSeccion === 'episodios' || catSeccion === 'home')) {
        // Home: recientes (eps) / agregados (animes nuevos)
        if (
          catSeccion === 'home' ||
          catFiltro === 'recientes' ||
          catFiltro === 'agregados' ||
          catFiltro === 'recien' ||
          catFiltro === 'recien-agregados' ||
          catFiltro === 'nuevos' ||
          catSeccion === 'episodios'
        ) {
          var secHome = 'recientes';
          if (catSeccion === 'home') secHome = 'home';
          else if (catFiltro === 'agregados' || catFiltro === 'recien' || catFiltro === 'recien-agregados' || catFiltro === 'nuevos')
            secHome = 'agregados';
          else if (catSeccion === 'episodios' || catFiltro === 'recientes') secHome = 'recientes';
          catalogo = await listarAnimeAv1Home(secHome, origin);
        } else {
          var filtroAv1 = 'emision';
          if (catFiltro === 'populares') filtroAv1 = 'populares';
          else if (catFiltro === 'proximo' || catFiltro === 'proximamente') filtroAv1 = 'proximo';
          else if (catFiltro === 'estrenos' || catFiltro === 'emision' || !catFiltro) filtroAv1 = 'emision';
          catalogo = await listarAnimeAv1Catalogo(filtroAv1, pageNum, origin);
        }
      } else {
        // Hackstore (2) / Lamovie (1) / PelisPlus (3|9)
        var esHsCat =
          String(parts[0]) === '2' || parts[0] === 'hackstore' || parts[0] === 'hs' ||
          srcCat === 'hackstore' || srcCat === '2';
        var esLmCat =
          String(parts[0]) === '1' || parts[0] === 'lamovie' || parts[0] === 'lm' ||
          srcCat === 'lamovie' || srcCat === '1';

        if (esHsCat) {
          catalogo = await listarHackstoreCatalogo(catSeccion, catFiltro || null, pageNum, origin);
        } else if (esLmCat) {
          catalogo = await listarLamovieCatalogo(catSeccion, catFiltro || null, pageNum, origin);
        } else {
          // PelisPlus (flujo original)
          if (srcCat !== 'pelisplushd' && srcCat !== '3' && srcCat !== 'pelisplushd_bz' && srcCat !== '9' && srcCat !== 'ppbz') {
            if (String(parts[0]) !== '3' && parts[0] !== 'pelisplushd' && parts[0] !== 'pp' && String(parts[0]) !== '9' && parts[0] !== 'pelisplushd_bz' && parts[0] !== 'ppbz') {
              return json({
                success: false,
                error: 'Catalogos: /1|2|3|9/11/peliculas|series|animes?page=  o AnimeAV1 /4/...',
                ejemplos: {
                  lamovie: origin + '/1/peliculas?page=1',
                  hackstore: origin + '/2/peliculas?page=1',
                  pelisplus: origin + '/3/peliculas/estrenos',
                  bz: origin + '/9/peliculas?page=1',
                  animeav1: origin + '/4/animes/estrenos',
                  cuevana: origin + '/11/peliculas?page=1'
                }
              }, 400);
            }
          }
          var catBase = PELISPLUS_BASE;
          if (srcCat === 'pelisplushd_bz' || srcCat === '9' || srcCat === 'ppbz' || srcCat === 'bz' ||
              String(parts[0]) === '9' || parts[0] === 'pelisplushd_bz' || parts[0] === 'ppbz') {
            catBase = PELISPLUS_BZ_BASE;
          }
          catalogo = await listarPelisplusCatalogo(catSeccion, catFiltro || null, pageNum, origin, catBase);
        }
      }
      // Home AV1: recientes + agregados (estructura propia)
      if (catalogo && catalogo.success && (catalogo.recientes || catalogo.agregados || catalogo.seccion === 'recientes' || catalogo.seccion === 'agregados')) {
        return json(catalogo);
      }
      if (catalogo && catalogo.resultados && catalogo.resultados.length) {
        try {
          if (catalogo && Array.isArray(catalogo.resultados)) {
            for (var ci = 0; ci < catalogo.resultados.length; ci++) {
              catalogo.resultados[ci] = slimResultadoLista(catalogo.resultados[ci], origin);
            }
            catalogo.total = catalogo.resultados.length;
          }
        } catch (eCat) { /* ok */ }
      }
      // Home 1/2: estructura con peliculas/series/animes
      if (catalogo && catalogo.seccion === 'home' && (catalogo.peliculas || catalogo.series || catalogo.animes)) {
        return json(catalogo);
      }
      var catLista = (catalogo && catalogo.resultados) ? catalogo.resultados : [];
      var fuenteCat = 'pelisplushd';
      if (esAnimeAv1Cat) fuenteCat = 'animeav1';
      else if (String(parts[0]) === '9' || parts[0] === 'pelisplushd_bz' || parts[0] === 'ppbz') fuenteCat = 'pelisplushd_bz';
      else if (String(parts[0]) === '2' || parts[0] === 'hackstore' || parts[0] === 'hs') fuenteCat = 'hackstore';
      else if (String(parts[0]) === '1' || parts[0] === 'lamovie' || parts[0] === 'lm') fuenteCat = 'lamovie';
      else if (catalogo && catalogo.fuente) fuenteCat = catalogo.fuente;
      return json({
        success: true,
        page: pageNum || 1,
        count: catLista.length,
        results: catLista,
        resultados: catLista,
        fuente: fuenteCat,
        source_id: catalogo && catalogo.source_id ? catalogo.source_id : null,
        seccion: catalogo && catalogo.seccion ? catalogo.seccion : catSeccion,
        filtro: catalogo && catalogo.filtro ? catalogo.filtro : (catFiltro || 'todas')
      });
    } catch (err) {
      return json({ success: false, error: err.message }, 500);
    }
  }


    // ---------- JKANIME (5) ----------
  if (parts[0] === '5' || parts[0] === 'jkanime' || parts[0] === 'jk') {
    try {
      var qJkRoot = url.searchParams.get('q') || url.searchParams.get('query');
      if (qJkRoot && (!parts[1] || parts[1] === 'buscar' || parts[1] === 'search')) {
        return json(await buscarJkanime(decodeURIComponent(qJkRoot)));
      }

      // Home JK: Programación → solo tab Animes (recientes) + Animes recientes (agregados)
      // /5/home | /5/recientes | /5/agregados | /5/animes/recientes | /5/animes/agregados
      if (
        parts[1] === 'home' ||
        parts[1] === 'recientes' ||
        parts[1] === 'agregados' ||
        (parts[1] === 'animes' && (parts[2] === 'recientes' || parts[2] === 'agregados' || parts[2] === 'home'))
      ) {
        var homeJk = await scrapearJkanimeHome();
        if (parts[1] === 'recientes' || (parts[1] === 'animes' && parts[2] === 'recientes')) {
          return json({
            success: true,
            fuente: 'jkanime',
            source_id: '5',
            recientes: homeJk.recientes || [],
            total_recientes: (homeJk.recientes || []).length
          });
        }
        if (parts[1] === 'agregados' || (parts[1] === 'animes' && parts[2] === 'agregados')) {
          return json({
            success: true,
            fuente: 'jkanime',
            source_id: '5',
            agregados: homeJk.agregados || [],
            total_agregados: (homeJk.agregados || []).length
          });
        }
        return json(homeJk);
      }

      if ((parts[1] === 'anime' || parts[1] === 'pelicula') && parts[2]) {
        var basicJk = false;
        var slugJk = parts[2];
        // /5/anime/b/{slug} → detalle básico (rápido)
        if (parts[2] === 'b' && parts[3]) {
          basicJk = true;
          slugJk = parts[3];
        }
        var epJk = null;
        if (!basicJk) {
          if (parts[4]) epJk = parseInt(parts[4], 10);
          else if (parts[3]) epJk = parseInt(parts[3], 10);
        }

        var detJk = await scrapearJkanime(JKANIME_BASE + '/' + slugJk + '/', {
          episode: epJk || null
        });

        if (basicJk && detJk) {
          try { normalizarCamposResultado(detJk); } catch (eNb) {}
          var kpB = /pel[ií]cula|movie|film/i.test(String(detJk.tipo || parts[1] || '')) ? 'pelicula' : 'anime';
          detJk.fuente = 'jkanime';
          detJk.source_id = '5';
          if (detJk.portada_fuente_raw) detJk.portada = detJk.portada_fuente_raw;
          return json(formatearDetalleBasico(detJk, origin, '5', kpB, slugJk));
        }

        if (epJk || (detJk && (detJk.tipo === 'Capitulo' || detJk.tipo === 'Capítulo'))) {
          return json(slimCapituloJkanime(detJk, {
            slug: slugJk,
            episodio: epJk || detJk.episodio || detJk.episode
          }));
        }

        var tituloPagina = detJk.titulo;
        var tituloBusqueda = tituloPagina;
        if (detJk.titulos_alternativos) {
          var ing = detJk.titulos_alternativos.ingles || detJk.titulos_alternativos.sinonimos;
          if (ing) {
            tituloBusqueda = String(ing)
              .replace(/&#039;/g, "'")
              .replace(/&quot;/g, '"')
              .replace(/&amp;/g, '&')
              .trim();
          }
        }
        if (detJk.fecha_estreno_texto) {
          var ymJkTxt = String(detJk.fecha_estreno_texto).match(/(19|20)\d{2}/);
          if (ymJkTxt && !detJk.year) detJk.year = ymJkTxt[0];
          // Fecha ISO desde texto ES si aún no hay
          if (!detJk.fecha_estreno) {
            var mesesTxt = {enero:'01',febrero:'02',marzo:'03',abril:'04',mayo:'05',junio:'06',julio:'07',agosto:'08',septiembre:'09',setiembre:'09',octubre:'10',noviembre:'11',diciembre:'12'};
            var dmTxt = String(detJk.fecha_estreno_texto).match(/(\d{1,2})\s+de\s+([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s+de\s+((?:19|20)\d{2})/i);
            if (dmTxt) {
              var mesT = mesesTxt[String(dmTxt[2]).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
              if (mesT) {
                detJk.fecha_estreno = dmTxt[3] + '-' + mesT + '-' + String(dmTxt[1]).padStart(2, '0');
                detJk.year = dmTxt[3];
              }
            }
          }
        }

        // Guardar puntuación de JKanime (8.73) por si IMDb falla
        var ratingFuenteJk =
          detJk.calificacion != null ? detJk.calificacion :
          (detJk.rating != null ? detJk.rating : null);

        var tituloPagina = detJk.titulo;
        var tituloBusqueda = tituloPagina;
        if (detJk.titulos_alternativos) {
          var ing = detJk.titulos_alternativos.ingles || detJk.titulos_alternativos.sinonimos;
          if (ing) {
            tituloBusqueda = String(ing)
              .replace(/&#039;/g, "'")
              .replace(/&quot;/g, '"')
              .replace(/&amp;/g, '&')
              .trim();
          }
        }
        if (detJk.fecha_estreno_texto) {
          var ymJkTxt = String(detJk.fecha_estreno_texto).match(/(19|20)\d{2}/);
          if (ymJkTxt && !detJk.year) detJk.year = ymJkTxt[0];
          // Fecha ISO desde texto ES si aún no hay
          if (!detJk.fecha_estreno) {
            var mesesTxt = {enero:'01',febrero:'02',marzo:'03',abril:'04',mayo:'05',junio:'06',julio:'07',agosto:'08',septiembre:'09',setiembre:'09',octubre:'10',noviembre:'11',diciembre:'12'};
            var dmTxt = String(detJk.fecha_estreno_texto).match(/(\d{1,2})\s+de\s+([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s+de\s+((?:19|20)\d{2})/i);
            if (dmTxt) {
              var mesT = mesesTxt[String(dmTxt[2]).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
              if (mesT) {
                detJk.fecha_estreno = dmTxt[3] + '-' + mesT + '-' + String(dmTxt[1]).padStart(2, '0');
                detJk.year = dmTxt[3];
              }
            }
          }
        }

        // Mismo pipeline que AnimeAV1 (ruta /4/...): enriquecer → normalizar → formatear
        detJk.titulo = tituloBusqueda;
        detJk.titulo_original = detJk.titulo_original ||
          (detJk.titulos_alternativos && (detJk.titulos_alternativos.japones || detJk.titulos_alternativos.ingles)) ||
          null;
        detJk.slug = detJk.slug || slugJk;
        detJk.portada_fuente_raw = detJk.portada_fuente_raw || detJk.portada || null;
        detJk.tipo = detJk.tipo || 'Anime';
        if (ratingFuenteJk != null) {
          detJk.calificacion = detJk.calificacion != null ? detJk.calificacion : ratingFuenteJk;
          detJk.rating = detJk.rating != null ? detJk.rating : ratingFuenteJk;
        }

        // IMDb JK: Jikan+ani.zip (no enriquecerDetalleConTmdb — evita pelis random)
        try {
          var descJkKeep = detJk.descripcion;
          var generosJkKeep = detJk.generos;
          var ratingJkKeep = detJk.rating != null ? detJk.rating : detJk.calificacion;
          var estadoJkKeep = detJk.estado;
          var imdbJk = await resolverImdbJkanime(detJk, slugJk);
          if (imdbJk.mal_id) detJk.mal_id = imdbJk.mal_id;
          if (imdbJk.imdb_season != null) detJk.imdb_season = imdbJk.imdb_season;
          if (imdbJk.imdb_id) {
            detJk.imdb_id = imdbJk.imdb_id;
            detJk = await enriquecerSoloCinemeta(detJk, detJk.tipo || 'Anime');
            var tJkC = String(detJk.tipo || '').toLowerCase();
            if (/\b(ona|ova|especial|special)\b/.test(tJkC)) {
              // Preferir siempre portada JK; logo de serie padre confunde
              if (detJk.portada_fuente_raw) detJk.portada = detJk.portada_fuente_raw;
              // Si no hubo match fuerte, mal_id puede ser de la serie padre → no logo Cinemeta
              if (!imdbJk.mal_id || !imdbJk.imdb_id) {
                detJk.logo = null;
                detJk.portada_imdb = null;
              }
            }
          }
          // Restaurar texto/rating de la fuente JK (no la sinopsis de otra peli)
          if (descJkKeep) detJk.descripcion = descJkKeep;
          if (generosJkKeep && generosJkKeep.length) detJk.generos = generosJkKeep;
          // Siempre rating de JKanime, no de Cinemeta
          if (ratingFuenteJk != null) {
            detJk.rating = ratingFuenteJk;
            detJk.calificacion = ratingFuenteJk;
            detJk.rating_source = 'fuente';
            detJk.rating_fuente = ratingFuenteJk;
          } else if (ratingJkKeep != null) {
            detJk.rating = ratingJkKeep;
            detJk.calificacion = ratingJkKeep;
            detJk.rating_source = 'fuente';
          }
          if (estadoJkKeep) detJk.estado = estadoJkKeep;
          if (detJk.portada_fuente_raw) {
            detJk.portada = detJk.portada_fuente_raw;
            detJk.poster_source = 'jkanime';
          }
        } catch (eDetJk) { /* silencioso */ }

        if (detJk && detJk.imdb_id && /^tt\d+$/i.test(String(detJk.imdb_id))) {
          var ttJk = String(detJk.imdb_id);
          // portada = JK; portada_imdb + logo + backdrop = Metahub
          detJk.portada_fuente_raw = detJk.portada_fuente_raw || (detJk.portada && !esPortadaMetahub(detJk.portada) ? detJk.portada : null);
          if (detJk.portada_fuente_raw) {
            detJk.portada = detJk.portada_fuente_raw;
            detJk.poster_source = 'jkanime';
          }
          detJk.portada_imdb = (typeof metahubPoster === 'function') ? metahubPoster(ttJk, 'medium') : detJk.portada_imdb;
          detJk.logo = (typeof metahubLogo === 'function') ? metahubLogo(ttJk, 'medium') : (detJk.logo || detJk.logo_imdb);
          detJk.backdrop = detJk.backdrop || ((typeof metahubBackground === 'function') ? metahubBackground(ttJk, 'medium') : null);
          delete detJk.logo_imdb;
          // back_img faltantes en episodios (One Piece 17+) → still Metahub
          try {
            if (detJk.temporadas && detJk.temporadas.length && typeof metahubEpisodeStill === 'function') {
              detJk.temporadas.forEach(function (t) {
                var lista = t.lista || t.episodios || [];
                lista.forEach(function (ep) {
                  if (!ep || ep.back_img || !ep.episodio) return;
                  var still = metahubEpisodeStill(ttJk, t.temporada || 1, ep.episodio);
                  if (still) {
                    ep.back_img = still;
                    ep.still = still;
                    if (!ep.image) ep.image = still;
                  }
                });
              });
            }
          } catch (eStill) {}
        }

        if (detJk) {
          try { normalizarCamposResultado(detJk); } catch (eN) {}
        }

        detJk.titulo = tituloPagina;
        // JK: rating SIEMPRE de la página (fuente), nunca IMDb/Cinemeta
        if (ratingFuenteJk != null) {
          detJk.rating = ratingFuenteJk;
          detJk.calificacion = ratingFuenteJk;
          detJk.rating_source = 'fuente';
          detJk.rating_fuente = ratingFuenteJk;
        } else if (detJk.rating != null || detJk.calificacion != null) {
          detJk.rating_source = 'fuente';
        }
        // tipo ya viene de scrapearJkanime (Pelicula/OVA/ONA/Especial/Anime)
        if (!detJk.tipo) detJk.tipo = 'Anime';


        try {
          detJk = formatearDetalleRespuesta(detJk, origin);
        } catch (eFmt) {}

        // NO usar limpiarDetalleJkanime aquí: igual que AV1, solo formatearDetalleRespuesta
        if (!detJk.url_extract && slugJk) {
          var kpJk = /pel[ií]cula|movie|film/i.test(String(detJk.tipo || '')) ? 'pelicula' : 'anime';
          detJk.url_extract = origin + '/5/' + kpJk + '/' + slugJk;
        }
        detJk.fuente = 'jkanime';
        detJk.source_id = '5';
        // tipo solo en detalle (Pelicula|OVA|ONA|Especial|Anime) — sin "type"
        if (!detJk.tipo) detJk.tipo = 'Anime';
        try { delete detJk.type; } catch (eT) {}
        // rating SIEMPRE fuente JK (después de formatear/Cinemeta)
        if (ratingFuenteJk != null) {
          detJk.rating = ratingFuenteJk;
          detJk.calificacion = ratingFuenteJk;
          detJk.rating_fuente = ratingFuenteJk;
          detJk.rating_source = 'fuente';
        } else {
          detJk.rating_source = 'fuente';
        }
        // portada JK; portada_imdb + logo + backdrop Metahub (sin logo_imdb)
        if (detJk.portada_fuente_raw) {
          detJk.portada = detJk.portada_fuente_raw;
          detJk.poster_source = 'jkanime';
        }
        if (detJk.logo_imdb && !detJk.logo) detJk.logo = detJk.logo_imdb;
        delete detJk.logo_imdb;
        return json(detJk);
      }

      return json({
        success: false,
        error: 'Uso: /5/home | /5/buscar?q=... | /5/anime/{slug} | /5/anime/b/{slug} | /5/anime/{slug}/{episodio}',
        ejemplos: [
          origin + '/5/home',
          origin + '/5/recientes',
          origin + '/5/agregados',
          origin + '/5/buscar?q=one+piece',
          origin + '/5/anime/one-piece',
          origin + '/5/anime/one-piece/1'
        ]
      }, 400);
    } catch (errJk) {
      return json({
        success: false,
        fuente: 'jkanime',
        source_id: '5',
        error: errJk.message || String(errJk)
      }, 502);
    }
  }
    if (parts[0] === 'search' || parts[1] === 'search' || parts[1] === 'buscar' || url.searchParams.has('q')) {
    var query = url.searchParams.get('q') || '';
    if (!query && parts[0] === 'search') query = decodeURIComponent(parts[1] || '');
    if (!query && (parts[1] === 'search' || parts[1] === 'buscar')) query = decodeURIComponent(parts[2] || '');
    if (!query || query === 'search' || query === 'buscar') {
      return json({ error: 'Falta q. Usa /search?q=texto o /9/search?q=texto' }, 400);
    }
    try {
      // /5/?q=... o /4/?q=... → fuerza esa fuente
      var sourceFilter = sourceParam || 'all';
      var pathSrc = normalizarSourceId(parts[0] || '');
      if (
        !sourceParam &&
        pathSrc &&
        pathSrc !== 'search' &&
        ['lamovie', 'hackstore', 'pelisplushd', 'pelisplushd_bz', 'pelisplustv', 'cuevana', 'animeav1', 'jkanime', 'doramasflix'].indexOf(pathSrc) !== -1
      ) {
        sourceFilter = pathSrc;
      }
      
      var limit = parseInt(url.searchParams.get('limit') || '40', 10);
      if (!isFinite(limit) || limit < 1) limit = 40;
      if (limit > 80) limit = 80;
      // Si la ruta es /9/search o /3/buscar, forzar esa fuente (no mezclar)
    if (!sourceFilter || sourceFilter === 'all') {
      if (parts[0] === '9' || parts[0] === 'pelisplushd_bz' || parts[0] === 'ppbz') sourceFilter = 'pelisplushd_bz';
      else if (parts[0] === '3' || parts[0] === 'pelisplushd' || parts[0] === 'pp') sourceFilter = 'pelisplushd';
      else if (parts[0] === '4' || parts[0] === 'animeav1') sourceFilter = 'animeav1';
      else if (parts[0] === '1' || parts[0] === 'lamovie') sourceFilter = 'lamovie';
      else if (parts[0] === '2' || parts[0] === 'hackstore') sourceFilter = 'hackstore';
      else if (parts[0] === '6' || parts[0] === 'doramasflix') sourceFilter = 'doramasflix';
      else if (parts[0] === '5' || parts[0] === 'jkanime') sourceFilter = 'jkanime';
      else if (parts[0] === '10' || parts[0] === 'pelisplustv' || parts[0] === 'pptv') sourceFilter = 'pelisplustv';
      else if (parts[0] === '11' || parts[0] === 'cuevana' || parts[0] === 'cuevana3' || parts[0] === 'mubiplex') sourceFilter = 'cuevana';
    }
    var resultados = await buscarUniversal(query, sourceFilter, limit);
      if (resultados.resultados) {
        for (var ri = 0; ri < resultados.resultados.length; ri++) {
          var r = resultados.resultados[ri];
          var tipoPath = tipoPathDesdeTipo(r.tipo);
          var sid = sourceIdFromName(r.fuente);
          r.titulo = limpiarTitulo(r.titulo || '');
          // Título basura de la fuente (encoding / slug numérico)
          if (tituloPareceRoto(r.titulo)) {
            var fromSlug = tituloDesdeSlug(r.slug);
            if (fromSlug) r.titulo = fromSlug;
          }
          if (r.slug) {
            r.url_extract = origin + '/' + sid + '/' + tipoPath + '/' + r.slug;
            r.source_id = sid;
          }
          delete r.link;
          delete r.url;
        }
        // LISTADO/BÚSQUEDA: solo campos esenciales (meta completa va en detalle)
        try {
          for (var cj = 0; cj < resultados.resultados.length; cj++) {
            resultados.resultados[cj] = slimResultadoLista(resultados.resultados[cj], origin);
          }
          resultados.total = resultados.resultados.length;
        } catch (eSlim) { /* silencioso */ }
      }
      var pageNum = parseInt(url.searchParams.get('page') || '1', 10) || 1;
      var lista = (resultados && resultados.resultados) ? resultados.resultados : [];
      return json({
        query: query,
        page: pageNum,
        count: lista.length,
        results: lista
      });
    } catch (err) {
      return json({ success: false, error: err.message }, 500);
    }
  }
  
  // ---------- LIVE: futbollibretvhd (7) — canales + agenda ----------
  if (parts[0] === '7' || parts[0] === 'futbollibre' || parts[0] === 'futbol' || parts[0] === 'fltv') {
    try {
      if (!parts[1] || parts[1] === 'canales') {
        var itemsFl = await listarFutbollibreCanales();
        return json({
          success: true,
          fuente: 'futbollibre',
          source_id: '7',
          tipo: 'Canales',
          items: itemsFl,
          total: itemsFl.length
        });
      }
      if (parts[1] === 'agenda') {
        return json(await listarFutbollibreAgenda());
      }
      if (parts[1] === 'canal' && parts[2]) {
        return json(await scrapearFutbollibreCanal(parts[2]));
      }
      return json({
        success: false,
        error: 'Uso: /7/canales | /7/agenda | /7/canal/{slug}',
        ejemplos: [
          origin + '/7/canales',
          origin + '/7/agenda',
          origin + '/7/canal/espn-1'
        ]
      }, 400);
    } catch (errFl) {
      return json({
        success: false,
        fuente: 'futbollibre',
        source_id: '7',
        error: errFl.message || String(errFl)
      }, 502);
    }
  }


    // ---------- LIVE: streamxhd (8) ----------
  if (parts[0] === '8' || parts[0] === 'streamxhd' || parts[0] === 'sxhd') {
    try {
      if (!parts[1] || parts[1] === 'agenda' || parts[1] === 'eventos') {
        return json(await listarStreamxhdAgenda());
      }
      if (parts[1] === 'canales') {
        var ch = await listarStreamxhdCanales();
        return json({
          success: true,
          fuente: 'streamxhd',
          source_id: '8',
          tipo: 'Canales',
          items: ch,
          total: ch.length
        });
      }
      return json({
        error: 'Usa /8/agenda o /8/canales',
        fuente: 'streamxhd'
      }, 400);
    } catch (errSx) {
      return json({
        success: false,
        error: errSx.message || 'Error streamxhd',
        fuente: 'streamxhd'
      }, 500);
    }
  }
  // ---------- Rutas con ID: /{id}/serie|pelicula|anime/{slug}[/{s}/{e}] ----------
  // parts[0] puede ser 1|2|3|lamovie|hackstore|pelisplushd
  
  // ---------- HACKSTORE (2) API lists ----------
  if (parts[0] === '2' || parts[0] === 'hackstore') {
    try {
      var originHs = url.origin;
      var qHs = url.searchParams.get('q') || url.searchParams.get('query');
      if (qHs && (!parts[1] || parts[1] === 'buscar' || parts[1] === 'search')) {
        var limHs = parseInt(url.searchParams.get('limit') || '30', 10) || 30;
        var hits = await buscarHackstore(decodeURIComponent(qHs), limHs);
        var mapped = hits.map(function (it) {
          var x = mapHackstoreListItem({
            title: it.titulo || it.title,
            original_title: it.titulo_original,
            slug: it.slug,
            poster_path: null,
            year: it.year,
            kind: it.tipo === 'Serie' ? 'tvshow' : it.tipo === 'Anime' ? 'anime' : 'movie',
            tmdb_id: it.tmdb_id,
            vote_average: it.rating,
            quality: it.quality,
            playable: it.playable,
            downloadable: it.downloadable
          }, originHs);
          // prefer already mapped fields
          return Object.assign({}, it, {
            url: (it.url && it.url.indexOf('http') === 0) ? it.url : (originHs + '/2/' + (it.tipo === 'Serie' ? 'serie' : it.tipo === 'Anime' ? 'anime' : 'pelicula') + '/' + it.slug),
            source: 'hackstore',
            source_id: '2',
            type: it.tipo || it.type
          });
        });
        return json({ query: qHs, page: 1, count: mapped.length, results: mapped, fuente: 'hackstore', source_id: '2' });
      }
      var pageHs = parseInt(url.searchParams.get('page') || '1', 10) || 1;
      var limitHs = parseInt(url.searchParams.get('limit') || '24', 10) || 24;
      if (parts[1] === 'peliculas' || parts[1] === 'movies') {
        var lm = await listarHackstore('movie', pageHs, limitHs);
        lm.results = (lm.results || []).map(function (it) {
          return mapHackstoreListItem(it.kind ? it : it, originHs);
        });
        // listar already maps if results are raw - fix:
        var rawM = await hackstoreApiGet('/v1/items', { kind: 'movie', page: pageHs, limit: limitHs });
        var itemsM = (rawM && rawM.items) || [];
        var pagM = (rawM && rawM.pagination) || {};
        return json({
          success: true, fuente: 'hackstore', source_id: '2', kind: 'movie',
          page: pagM.page || pageHs, limit: pagM.limit || limitHs,
          total: pagM.total, total_pages: pagM.total_pages,
          results: itemsM.map(function (it) { return mapHackstoreListItem(it, originHs); })
        });
      }
      if (parts[1] === 'series' || parts[1] === 'tv') {
        var rawS = await hackstoreApiGet('/v1/items', { kind: 'tvshow', page: pageHs, limit: limitHs });
        var itemsS = (rawS && rawS.items) || [];
        var pagS = (rawS && rawS.pagination) || {};
        return json({
          success: true, fuente: 'hackstore', source_id: '2', kind: 'tvshow',
          page: pagS.page || pageHs, limit: pagS.limit || limitHs,
          total: pagS.total, total_pages: pagS.total_pages,
          results: itemsS.map(function (it) { return mapHackstoreListItem(it, originHs); })
        });
      }
      if (parts[1] === 'animes' || parts[1] === 'anime') {
        if (parts[2] && parts[2] !== 'page') {
          // detail path handled below by general scraper
        } else if (!parts[2] || /^\d+$/.test(parts[2] || '')) {
          var rawA = await hackstoreApiGet('/v1/items', { kind: 'anime', page: pageHs, limit: limitHs });
          var itemsA = (rawA && rawA.items) || [];
          var pagA = (rawA && rawA.pagination) || {};
          return json({
            success: true, fuente: 'hackstore', source_id: '2', kind: 'anime',
            page: pagA.page || pageHs, limit: pagA.limit || limitHs,
            total: pagA.total, total_pages: pagA.total_pages,
            results: itemsA.map(function (it) { return mapHackstoreListItem(it, originHs); })
          });
        }
      }
      if (parts[1] === 'now' || parts[1] === 'estrenos' || parts[1] === 'recien') {
        var rawN = await hackstoreApiGet('/v1/now');
        var itemsN = (rawN && rawN.items) || [];
        return json({
          success: true, fuente: 'hackstore', source_id: '2', section: 'now',
          results: itemsN.map(function (it) { return mapHackstoreListItem(it, originHs); })
        });
      }
      if (parts[1] === 'top') {
        var kindTop = url.searchParams.get('kind') || 'movie';
        var rawT = await hackstoreApiGet('/v1/top', { kind: kindTop });
        var itemsT = (rawT && rawT.items) || [];
        return json({
          success: true, fuente: 'hackstore', source_id: '2', section: 'top', kind: kindTop,
          results: itemsT.map(function (it) { return mapHackstoreListItem(it, originHs); })
        });
      }
      // fall through to detail /2/pelicula|serie|anime/slug
    } catch (errHs) {
      return json({ success: false, fuente: 'hackstore', source_id: '2', error: errHs.message || String(errHs) }, 502);
    }
  }



  // ---- Cuevana / mubiplex (source_id 11) ----
  if (parts[0] === '11' || parts[0] === 'cuevana' || parts[0] === 'cuevana3' || parts[0] === 'mubiplex') {
    try {
      var originCv = origin || '';
      var pageCv = parseInt(url.searchParams.get('page') || '1', 10) || 1;
      var limitCv = parseInt(url.searchParams.get('limit') || '24', 10) || 24;
      var qCv = (url.searchParams.get('q') || url.searchParams.get('query') || '').trim();
      if (qCv || parts[1] === 'search') {
        var hitsCv = await buscarCuevana(qCv || (parts[2] || ''), limitCv);
        return json({ query: qCv, page: 1, count: hitsCv.length, results: hitsCv, fuente: 'cuevana', source_id: '11' });
      }
      if (!parts[1] || parts[1] === 'peliculas' || parts[1] === 'movies' || parts[1] === 'home') {
        var listCv = await listarCuevanaPeliculas(pageCv, limitCv, originCv);
        return json(listCv);
      }
      // detalle /11/pelicula/{tmdb_id} → path general abajo
    } catch (errCv) {
      return json({ success: false, fuente: 'cuevana', source_id: '11', error: errCv.message || String(errCv) }, 502);
    }
  }

  var pathSource = normalizarSourceId(parts[0] || '');
  var tipoIdx = pathSource ? 1 : 0;
  var tipoRuta = parts[tipoIdx];

  if (tipoRuta === 'pelicula' || tipoRuta === 'serie' || tipoRuta === 'anime') {
    var basicMode = false;
    var slug = parts[tipoIdx + 1];
    // /{id}/anime/b/{slug} → básico
    if (slug === 'b' && parts[tipoIdx + 2]) {
      basicMode = true;
      slug = parts[tipoIdx + 2];
    }
    if (!slug) {
      return json({ error: 'Falta el slug. Ej: /2/serie/nombre-titulo o /5/anime/b/slug' }, 400);
    }
    // /2/serie/slug/1/2 (no aplica en modo b)
    if (!basicMode && parts[tipoIdx + 2] && parts[tipoIdx + 3]) {
      commonOpts.season = parseInt(parts[tipoIdx + 2], 10);
      commonOpts.episode = parseInt(parts[tipoIdx + 3], 10);
    }

    var forcedSource = pathSource || sourceParam || '';

    try {
      var resultadoPath = await scrapearPorSlug(tipoRuta, slug, forcedSource, commonOpts, origin);
      var esReqCapitulo = !!(commonOpts.season && commonOpts.episode);

      // Capítulo: solo reproductores (la meta está en el detalle de la serie)
      if (esReqCapitulo || (resultadoPath && (resultadoPath.tipo === 'Capitulo' || resultadoPath.tipo === 'Capítulo'))) {
        resultadoPath = formatearCapituloRespuesta(resultadoPath, origin, {
          slug: slug,
          source_id: forcedSource || (resultadoPath && resultadoPath.source_id),
          season: commonOpts.season,
          episode: commonOpts.episode,
          tipoRuta: tipoRuta
        });
        return json(resultadoPath);
      }

      // Detalle BÁSICO: streams + lista de caps (titulo/back_img si hay)
      if (basicMode && resultadoPath) {
        try { normalizarCamposResultado(resultadoPath); } catch (eNb2) {}
        var sidB = sourceIdFromName(resultadoPath.fuente) || (forcedSource ? sourceIdFromName(forcedSource) : '') || String(parts[0] || '');
        if (forcedSource && !/^\d+$/.test(String(sidB))) {
          sidB = sourceIdFromName(forcedSource) || sidB;
        }
        if (pathSource) {
          var sidFromPath = sourceIdFromName(pathSource);
          if (sidFromPath) sidB = sidFromPath;
        }
        if (/^\d+$/.test(String(parts[0] || ''))) sidB = String(parts[0]);
        // .bz no trae stills en HTML: resolver imdb rápido y aplicar Metahub
        try {
          resultadoPath = await ensureImdbIdForBacks(resultadoPath, tipoRuta);
        } catch (eImdbB) {}
        try {
          resultadoPath = await attachTmdbEpisodeBackImgs(resultadoPath);
        } catch (eBackB) {}
        // Imágenes oficiales TMDB solo para películas/series; no tocar AnimeAV1 ni JKanime.
        if (String(sidB) !== '4' && String(sidB) !== '5' && !/anime/i.test(String(tipoRuta || resultadoPath.tipo || ''))) {
          try { resultadoPath = await completarImagenesDetalleConTmdb(resultadoPath, tipoRuta); } catch (eImgTmdb) {}
        }
        return json(formatearDetalleBasico(resultadoPath, origin, sidB, tipoRuta, slug));
      }

      // Serie / película / anime (ficha completa)
      try {
        resultadoPath = await enriquecerDetalleConTmdb(resultadoPath, tipoRuta);
      } catch (eDet) { /* silencioso */ }
      try {
        if (resultadoPath && Array.isArray(resultadoPath.temporadas) && resultadoPath.temporadas.length) {
          resultadoPath = await attachTmdbEpisodeBackImgs(resultadoPath);
        }
      } catch (eBack2) { /* ok */ }
      if (resultadoPath) {
        await aplicarPortadaPreferirFuente(resultadoPath);
      }
      if (resultadoPath) {
        normalizarCamposResultado(resultadoPath);
        resultadoPath = formatearDetalleRespuesta(resultadoPath, origin);
      }
      // En la ficha completa, reemplazar portada/logo/backdrop heredados por imágenes oficiales TMDB.
      // AnimeAV1 y JKanime quedan fuera de este cambio.
      if (resultadoPath && String(resultadoPath.source_id || '') !== '4' && String(resultadoPath.source_id || '') !== '5' && !/anime/i.test(String(tipoRuta || resultadoPath.tipo || ''))) {
        try { resultadoPath = await completarImagenesDetalleConTmdb(resultadoPath, tipoRuta); } catch (eFullTmdb) {}
      }
      // Garantizar que los campos de imágenes queden junto al título, antes de descripción.
      resultadoPath = reordenarCamposImagenDetalle(resultadoPath);
      return json(resultadoPath);
    } catch (err) {
      return json({
        success: false,
        error: err.message || 'No se encontro el titulo',
        slug: slug,
        tipo: tipoRuta,
        source_id: forcedSource || null
      }, 404);
    }
  }

  // ---------- ?url= (compat completo) ----------
  var targetUrl = url.searchParams.get('url');
  if (!targetUrl) {
    return json({
      error: 'Usa rutas con id de fuente',
      ejemplos: {
        serie: origin + '/1/serie/acaramelados-2026',
        capitulo: origin + '/1/serie/acaramelados-2026/1/1',
        hackstore: origin + '/2/serie/asi-aprenderas-2026/1/1',
        search: origin + '/search?q=matrix'
      },
      sources: { '1': 'lamovie', '2': 'hackstore', '3': 'pelisplushd', '4': 'animeav1',
        '6': 'doramasflix', '9': 'pelisplushd_bz', '10': 'pelisplustv', '11': 'cuevana' }
    }, 400);
  }

  targetUrl = normalizarUrlEntrada(targetUrl);
  var source = sourceParam || detectarFuente(targetUrl);

  try {
    var resultado;
    if (source === 'pelisplushd' || source === 'pelisplushd_bz') {
      resultado = await scrapearPelisplus(targetUrl, commonOpts);
    } else if (source === 'pelisplustv') {
      resultado = await scrapearPelisplustv(targetUrl, commonOpts);
    } else if (source === 'cuevana') {
      resultado = await scrapearCuevana(targetUrl, commonOpts);
    } else if (source === 'hackstore') {
      resultado = await scrapearHackstore(targetUrl, commonOpts);
    } else if (source === 'jkanime') {
      resultado = await scrapearJkanime(targetUrl, commonOpts);
    } else if (source === 'animeav1') {
      resultado = await scrapearAnimeAv1(targetUrl, commonOpts);
    } else if (source === 'doramasflix') {
      resultado = await scrapearDoramasflix(targetUrl, commonOpts);
    } else {
      resultado = await scrapearLamovie(targetUrl, commonOpts);
    }
    resultado = reescribirLinksCortos(resultado, origin, null, null, source);
    // Preservar backdrop de fuente (animeav1 backdrops) antes de TMDB/Cinemeta
    var backdropFunKeep = null;
    try {
      if (resultado) {
        backdropFunKeep = resultado.backdrop_fun || resultado.backdrop_fuente || null;
      }
    } catch (eBf0) {}
    try {
      resultado = await enriquecerDetalleConTmdb(resultado, resultado.tipo || '');
    } catch (eUrl) { /* ok */ }
    try {
      if (resultado && backdropFunKeep) {
        resultado.backdrop_fun = backdropFunKeep;
        resultado.backdrop_fuente = backdropFunKeep;
        // Si no hay backdrop externo, usar el de la fuente
        if (!resultado.backdrop) resultado.backdrop = backdropFunKeep;
      }
    } catch (eBf1) {}
    try {
      if (resultado && Array.isArray(resultado.temporadas) && resultado.temporadas.length) {
        resultado = await attachTmdbEpisodeBackImgs(resultado);
      }
    } catch (eBack) { /* ok */ }

    if (resultado) {
      await aplicarPortadaPreferirFuente(resultado);
      normalizarCamposResultado(resultado);
      resultado = formatearDetalleRespuesta(resultado, origin);
    }
    return json(resultado);
  } catch (err) {
    return json({ success: false, error: err.message || 'Error' }, 500);
  }
}
/** 1=lamovie, 2=hackstore, 3=pelisplushd, 4=animeav1, 6=doramasflix */
function normalizarSourceId(s) {
  s = String(s || '').toLowerCase().trim();
  if (s === '1' || s === 'lamovie' || s === 'lm') return 'lamovie';
  if (s === '2' || s === 'hackstore' || s === 'hs') return 'hackstore';
  if (s === '3' || s === 'pelisplushd' || s === 'pelisplus' || s === 'pp') return 'pelisplushd';
  if (s === '4' || s === 'animeav1' || s === 'av1' || s === 'aa1') return 'animeav1';
  if (s === '6' || s === 'doramasflix' || s === 'doramas' || s === 'dfx') return 'doramasflix';
  if (s === '5' || s === 'jkanime' || s === 'jk') return 'jkanime';
  if (s === '9' || s === 'pelisplushd_bz' || s === 'ppbz' || s === 'pelisplushd.bz' || s === 'bz') return 'pelisplushd_bz';
  if (s === '10' || s === 'pelisplustv' || s === 'pptv' || s === 'pelisplustv.lat') return 'pelisplustv';
  if (s === '11' || s === 'cuevana' || s === 'cuevana3' || s === 'mubiplex' || s === 'cuevana4prohd') return 'cuevana';
  return '';
}

function sourceIdFromName(name) {
  name = String(name || '').toLowerCase();
  if (name === 'hackstore') return '2';
  if (name === 'pelisplushd') return '3';
  if (name === 'animeav1') return '4';
  if (name === 'jkanime') return '5';
  if (name === 'doramasflix') return '6';
  if (name === 'futbollibre' || name === 'futbol') return '7';
  if (name === 'lamovie') return '1';
  if (name === 'pelisplushd_bz') return '9';
  if (name === 'pelisplustv') return '10';
  if (name === 'cuevana' || name === 'cuevana3' || name === 'mubiplex') return '11';
  return '1';
}

function sourceNameFromId(id) {
  id = String(id || '').toLowerCase();
  if (id === '2' || id === 'hackstore' || id === 'hs') return 'hackstore';
  if (id === '3' || id === 'pelisplushd' || id === 'pp') return 'pelisplushd';
  if (id === '4' || id === 'animeav1' || id === 'av1') return 'animeav1';
  if (id === '6' || id === 'doramasflix' || id === 'dfx') return 'doramasflix';
  if (id === '9' || id === 'pelisplushd_bz' || id === 'ppbz') return 'pelisplushd_bz';
  if (id === '1' || id === 'lamovie' || id === 'lm') return 'lamovie';
  if (id === '5' || id === 'jkanime' || id === 'jk') return 'jkanime';
  if (id === '10' || id === 'pelisplustv' || id === 'pptv') return 'pelisplustv';
  if (id === '11' || id === 'cuevana' || id === 'mubiplex') return 'cuevana';
  return id || '';
}

/** Construye URLs candidatas por fuente y scrapea la primera que funcione */
async function scrapearPorSlug(tipoRuta, slug, sourceParam, opts, origin) {
  opts = opts || {};
  slug = decodeURIComponent(slug).replace(/\/$/, '');
  sourceParam = normalizarSourceId(sourceParam) || sourceParam;
  var seasonOnly = opts.season ? parseInt(opts.season, 10) : null;
  var episodeOnly = opts.episode ? parseInt(opts.episode, 10) : null;
  var esCapitulo = !!(seasonOnly && episodeOnly);
  var esPelicula = tipoRuta === 'pelicula';
  var esSerieListado = !esCapitulo && !esPelicula;

  var candidatos = [];
  var seenCand = Object.create(null);

  function add(src, fullUrl) {
    if (!fullUrl) return;
    var key = src + '|' + fullUrl;
    if (seenCand[key]) return;
    seenCand[key] = true;
    candidatos.push({
      fuente: src,
      url: fullUrl,
      preferred: !!(sourceParam && sourceParam === src)
    });
  }

  var slugBase = slug.replace(/-\d{4}$/, '');
  var slugsTry = [slug];
  if (slugBase !== slug) slugsTry.push(slugBase);

  for (var si = 0; si < slugsTry.length; si++) {
    var s = slugsTry[si];
    if (tipoRuta === 'pelicula') {
      // PELÍCULA: NUNCA animeav1 (contaminan con "Anime" el mismo slug)
      // Orden: pelisplus → lamovie → hackstore → doramasflix (cine)
      add('pelisplushd_bz', PELISPLUS_BZ_BASE + '/pelicula/' + s);
      add('pelisplushd', PELISPLUS_BASE + '/pelicula/' + s + '/');
      add('lamovie', LAMOVIE_BASE + '/peliculas/' + s + '/');
      add('hackstore', HACKSTORE_BASE + '/peliculas/' + s + '/');
      add('doramasflix', DORAMASFLIX_BASE + '/peliculas/' + s);
      // pelisplustv.lat (solo si se fuerza /10/…; no altera cascada normal)
      add('pelisplustv', PELISPLUSTV_BASE + '/api/rest/v1/content/movie/' + s);
      // cuevana / mubiplex (solo si se fuerza /11/…)
      add('cuevana', MUBIPLEX_EMBED + '?id=' + s);
    } else if (tipoRuta === 'anime') {
      // ANIME: fuentes de anime primero
      add('jkanime', JKANIME_BASE + '/' + s + '/');
      add('animeav1', ANIMEAV1_BASE + '/media/' + s);
      add('pelisplustv', PELISPLUSTV_BASE + '/api/rest/v1/content/tv/' + s);
      add('pelisplustv', PELISPLUSTV_BASE + '/api/rest/v1/content/anime/' + s);
      add('pelisplushd_bz', PELISPLUS_BZ_BASE + '/anime/' + s);
      add('pelisplushd', PELISPLUS_BASE + '/anime/' + s + '/');
      add('lamovie', LAMOVIE_BASE + '/animes/' + s + '/');
      add('hackstore', HACKSTORE_BASE + '/animes/' + s + '/');
      // serie como último recurso (algunos animes solo en /serie/)
      add('pelisplushd_bz', PELISPLUS_BZ_BASE + '/serie/' + s);
      add('pelisplushd', PELISPLUS_BASE + '/serie/' + s + '/');
      add('hackstore', HACKSTORE_BASE + '/series/' + s + '/');
    } else {
      // SERIE / dorama: NO poner animeav1 primero (mete películas live-action como Anime)
      add('doramasflix', DORAMASFLIX_BASE + '/doramas/' + s);
      add('pelisplustv', PELISPLUSTV_BASE + '/api/rest/v1/content/tv/' + s);
      add('pelisplushd_bz', PELISPLUS_BZ_BASE + '/serie/' + s);
      add('pelisplushd', PELISPLUS_BASE + '/serie/' + s + '/');
      add('lamovie', LAMOVIE_BASE + '/series/' + s + '/');
      add('hackstore', HACKSTORE_BASE + '/series/' + s + '/');
      // anime solo al final y solo si no hay fuente forzada de serie
      add('pelisplushd', PELISPLUS_BASE + '/anime/' + s + '/');
      add('animeav1', ANIMEAV1_BASE + '/media/' + s);
      add('hackstore', HACKSTORE_BASE + '/animes/' + s + '/');
    }
  }

  /**
   * ¿El resultado scrapeado corresponde al slug pedido?
   * Evita unir one-piece-heroines con one-piece (obras distintas).
   * Solo acepta: slug exacto, variante season/part del MISMO slug, o título normalizado idéntico.
   */
  function resultadoCoincideSlug(requestedSlug, resultSlug, resultTitle) {
    function stripBzNoise(s) {
      // pelisplushd.bz: the-office-yyRNk2 / gracias-equipo-pZ1Guz
      return String(s || '')
        .replace(/-[a-zA-Z0-9]{4,10}$/g, '')
        .replace(/-\d{4}$/g, '');
    }
    var req = normalizarSlugKey(requestedSlug || '');
    var got = normalizarSlugKey(resultSlug || '');
    if (req && got && req === got) return true;
    var reqB = normalizarSlugKey(stripBzNoise(requestedSlug || ''));
    var gotB = normalizarSlugKey(stripBzNoise(resultSlug || ''));
    if (reqB && gotB && reqB === gotB) return true;
    // Un slug es prefijo del otro (hash .bz solo en uno)
    if (reqB && gotB && (reqB.indexOf(gotB) === 0 || gotB.indexOf(reqB) === 0)) {
      var longer = reqB.length >= gotB.length ? reqB : gotB;
      var shorter = reqB.length >= gotB.length ? gotB : reqB;
      var rest = longer.slice(shorter.length);
      if (!rest || rest.length <= 10) return true;
    }
    // Variante de temporada del mismo slug: one-piece-season-2
    if (req && got && got.indexOf(req) === 0) {
      var rest2 = got.slice(req.length);
      if (!rest2 || /^(season|part|temporada|s)?\d{0,2}$/i.test(rest2)) return true;
    }
    // Título normalizado idéntico (no prefijo: "one piece" ≠ "one piece heroines")
    var titleReq = normalizarTituloKey(String(requestedSlug || '').replace(/-/g, ' '));
    var titleGot = normalizarTituloKey(resultTitle || String(resultSlug || '').replace(/-/g, ' '));
    if (titleReq && titleGot && titleReq === titleGot) return true;
    // Título vs slug sin hash: "the eminence in shadow" ≈ h1
    var titleReq2 = normalizarTituloKey(stripBzNoise(requestedSlug || '').replace(/-/g, ' '));
    if (titleReq2 && titleGot && (titleReq2 === titleGot || titleGot.indexOf(titleReq2) === 0 || titleReq2.indexOf(titleGot) === 0)) {
      return true;
    }
    return false;
  }

  // Resolver slug real de AnimeAV1 SOLO si pedimos anime (nunca en pelicula/serie live-action)
  var animeAv1Slugs = [];
  if (tipoRuta === 'anime') {
    try {
      var qAv1 = slug.replace(/-/g, ' ');
      var hitsAv1 = await buscarAnimeAv1(qAv1, 12);
      for (var ha = 0; ha < (hitsAv1 || []).length; ha++) {
        var hitAv = hitsAv1[ha];
        var hs = hitAv && hitAv.slug;
        if (!hs) continue;
        if (/-(?:season|temporada|part|parte)-\d+$/i.test(hs) ||
            /-\d+(?:st|nd|rd|th)-season$/i.test(hs)) continue;
        if (!resultadoCoincideSlug(slug, hs, hitAv.titulo || hitAv.title)) continue;
        if (animeAv1Slugs.indexOf(hs) === -1) animeAv1Slugs.push(hs);
        add('animeav1', ANIMEAV1_BASE + '/media/' + hs);
      }
    } catch (eAv1) { /* ok */ }
  }

  // Si es capítulo, URLs de episodio concretas por fuente
  if (esCapitulo) {
    for (var sc = 0; sc < slugsTry.length; sc++) {
      var ss = slugsTry[sc];
      add('pelisplushd_bz', PELISPLUS_BZ_BASE + '/serie/' + ss + '/temporada/' + seasonOnly + '/capitulo/' + episodeOnly);
      add('pelisplushd_bz', PELISPLUS_BZ_BASE + '/anime/' + ss + '/temporada/' + seasonOnly + '/capitulo/' + episodeOnly);
      add('pelisplushd', PELISPLUS_BASE + '/serie/' + ss + '/temporada/' + seasonOnly + '/capitulo/' + episodeOnly + '/');
      add('pelisplushd', PELISPLUS_BASE + '/anime/' + ss + '/temporada/' + seasonOnly + '/capitulo/' + episodeOnly + '/');
    }
    for (var as = 0; as < animeAv1Slugs.length; as++) {
      var avs = animeAv1Slugs[as];
      // AnimeAV1: T1 en slug base, T2+ en slug-season-N (episodio suele ser el número dentro de la temporada)
      if (seasonOnly <= 1) {
        add('animeav1', ANIMEAV1_BASE + '/media/' + avs + '/' + episodeOnly);
      } else {
        add('animeav1', ANIMEAV1_BASE + '/media/' + avs + '-season-' + seasonOnly + '/' + episodeOnly);
        add('animeav1', ANIMEAV1_BASE + '/media/' + avs + '/' + episodeOnly);
      }
    }
  }

  candidatos.sort(function (a, b) {
    // preferred (source forzado en ruta /1/ /3/ etc.) SIEMPRE primero
    var p = (b.preferred ? 1 : 0) - (a.preferred ? 1 : 0);
    if (p !== 0) return p;
    // Orden según tipo pedido (no mezclar anime en películas)
    var order;
    if (tipoRuta === 'pelicula') {
      order = { pelisplushd_bz: 0, pelisplushd: 1, lamovie: 2, hackstore: 3, doramasflix: 4 };
    } else if (tipoRuta === 'anime') {
      order = { animeav1: 0, pelisplushd_bz: 1, pelisplushd: 2, lamovie: 3, hackstore: 4, doramasflix: 5 };
    } else {
      // serie
      order = { doramasflix: 0, pelisplushd_bz: 1, pelisplushd: 2, lamovie: 3, hackstore: 4, animeav1: 8 };
    }
    return (order[a.fuente] != null ? order[a.fuente] : 9) - (order[b.fuente] != null ? order[b.fuente] : 9);
  });

  // Fuente forzada (/1/...) va primero (preferred), pero NO eliminamos el resto:
  // si lamovie falla, se prueba pelisplus/hackstore del MISMO tipo.
  // animeav1 ya no está en candidatos de pelicula.

  if (sourceParam) {
    var soloForced = [];
    for (var fi = 0; fi < candidatos.length; fi++) {
      if (candidatos[fi].fuente === sourceParam) soloForced.push(candidatos[fi]);
    }
    if (soloForced.length) candidatos = soloForced;
  }
  
  // Cascada: primera fuente que responda bien gana. Sin fusión entre fuentes.
  var lastErr = null;

  async function scrapeOne(c) {
    try {
      var r;
      var o2 = Object.assign({}, opts);
      if (c.fuente === 'pelisplushd' || c.fuente === 'pelisplushd_bz') r = await scrapearPelisplus(c.url, o2);
      else if (c.fuente === 'pelisplustv') r = await scrapearPelisplustv(c.url, o2);
      else if (c.fuente === 'cuevana') r = await scrapearCuevana(c.url, o2);
      else if (c.fuente === 'animeav1') r = await scrapearAnimeAv1(c.url, o2);
      else if (c.fuente === 'doramasflix') r = await scrapearDoramasflix(c.url, o2);
      else if (c.fuente === 'hackstore') r = await scrapearHackstore(c.url, o2);
      else r = await scrapearLamovie(c.url, o2);
      if (r && r.success !== false) {
        if (c && c.fuente) {
          r.fuente = c.fuente;
          r.source_id = sourceIdFromName(c.fuente);
        }
        if (esCapitulo && r.tipo === 'Capitulo' && (!r.reproductores || !r.reproductores.length)) {
          return null;
        }
        // No aceptar Anime cuando se pidió película (animeav1 contamina slugs live-action)
        var tipoRes = String(r.tipo || '').toLowerCase();
        if (tipoRuta === 'pelicula' && (tipoRes.indexOf('anime') !== -1 || c.fuente === 'animeav1' )) {
          return null;
        }
        // No aceptar Anime cuando se pidió serie con fuente forzada distinta de animeav1
        // (evita que la cascada "filtre" a animeav1 cuando pelisplushd falla en un slug)
        if (tipoRuta === 'serie' && (tipoRes.indexOf('anime') !== -1 || c.fuente === 'animeav1') &&
            sourceParam && sourceParam !== 'animeav1') {
          return null;
        }
        // No aceptar Película cuando se pidió anime (salvo que la fuente sea anime)
        if (tipoRuta === 'anime' && (tipoRes === 'pelicula' || tipoRes === 'película') && c.fuente !== 'animeav1' ) {
          // permitir: algunos animes vienen etiquetados raro
        }
        // Debe coincidir con el slug pedido (flexible con sufijos .bz tipo -RK2W83)
        if (!resultadoCoincideSlug(slug, r.slug, r.titulo || r.titulo_serie || r.nombre)) {
          var sameForced = sourceParam && (c.fuente === sourceParam);
          var slugOk = normalizarSlugKey(r.slug) === normalizarSlugKey(slug);
          if (!slugOk && !sameForced) return null;
          // Fuente forzada 9: aceptar si el scrape respondió de esa URL .bz
          if (!slugOk && sameForced) {
            if (!r.slug) r.slug = slug;
          } else if (!slugOk) {
            return null;
          }
        }
        r.source_id = sourceIdFromName(c.fuente);
        r.fuente = c.fuente;
        r._fuente_scrape = c.fuente;
        r._slug_scrape = slug;
        // Respetar tipo de la RUTA para películas (no dejar que scrape diga Anime)
        if (tipoRuta === 'pelicula' && !esCapitulo) {
          r.tipo = 'Pelicula';
        }
        if (tipoRuta === 'serie' && !esCapitulo && tipoRes.indexOf('anime') === -1) {
          r.tipo = r.tipo || 'Serie';
        }
        return r;
      }
    } catch (e) {
      lastErr = e;
    }
    return null;
  }

  var resultadoFinal = null;
  for (var i = 0; i < candidatos.length; i++) {
    var one = await scrapeOne(candidatos[i]);
    if (one) {
      resultadoFinal = one;
      break;
    }
  }

  if (resultadoFinal) {
    resultadoFinal.slug = slug;
    if (esCapitulo) {
      resultadoFinal.tipo = 'Capitulo';
      resultadoFinal.temporada = seasonOnly;
      resultadoFinal.episodio = episodeOnly;
    }
    delete resultadoFinal._fuente_scrape;
    delete resultadoFinal._slug_scrape;
    return reescribirLinksCortos(resultadoFinal, origin, slug, tipoRuta, resultadoFinal.fuente);
  }

  // Fallback búsqueda universal — solo hits de la MISMA obra (slug/título exacto)
  var q = slug.replace(/-/g, ' ');
  var busqueda = await buscarUniversal(q, sourceParam || 'all', 12);
  var hits = (busqueda && busqueda.resultados) || [];
  for (var h = 0; h < hits.length; h++) {
    var hit = hits[h];
    // Debe coincidir con el slug/obra pedido (no hermanos de franquicia)
    if (!resultadoCoincideSlug(slug, hit.slug, hit.titulo)) continue;
    // También validar alternativas del hit
    var tipoOk =
      (tipoRuta === 'pelicula' && hit.tipo === 'Pelicula') ||
      (tipoRuta === 'serie' && (hit.tipo === 'Serie' || hit.tipo === 'Anime')) ||
      (tipoRuta === 'anime' && (hit.tipo === 'Anime' || hit.tipo === 'Serie' || hit.tipo === 'Pelicula')) ||
      normalizarSlugKey(hit.slug) === normalizarSlugKey(slug);
    if (!tipoOk) continue;

    // Sin alternativas: solo el hit de la fuente que ganó la cascada
    if (!hit.link || !resultadoCoincideSlug(slug, hit.slug, hit.titulo)) continue;

    try {
      var hf = hit.fuente;
      var hl = hit.link;
      var o3 = Object.assign({}, opts);
      if (esCapitulo && hf === 'pelisplushd' && hl && !/\/temporada\//i.test(hl)) {
        var mslug = hit.slug || slug;
        hl = PELISPLUS_BASE + (/anime/i.test(tipoRuta) ? '/anime/' : '/serie/') + mslug +
          '/temporada/' + seasonOnly + '/capitulo/' + episodeOnly + '/';
      }
      if (esCapitulo && hf === 'animeav1' && hit.slug) {
        var avslug = hit.slug;
        if (seasonOnly > 1) {
          hl = ANIMEAV1_BASE + '/media/' + avslug + '-season-' + seasonOnly + '/' + episodeOnly;
        } else {
          hl = ANIMEAV1_BASE + '/media/' + avslug + '/' + episodeOnly;
        }
      }
      var r2;
      if (hf === 'pelisplushd' || hf === 'pelisplushd_bz') r2 = await scrapearPelisplus(hl, o3);
      else if (hf === 'hackstore') r2 = await scrapearHackstore(hl, o3);
      else if (hf === 'animeav1') r2 = await scrapearAnimeAv1(hl, o3);
      else if (hf === 'doramasflix') r2 = await scrapearDoramasflix(hl, o3);
      else r2 = await scrapearLamovie(hl, o3);
      if (r2 && r2.success !== false) {
        if (!resultadoCoincideSlug(slug, r2.slug, r2.titulo || r2.titulo_serie)) continue;
        if (esCapitulo && (!r2.reproductores || !r2.reproductores.length)) continue;
        r2.fuente = hf;
        r2.source_id = sourceIdFromName(hf);
        r2.slug = slug;
        if (esCapitulo) {
          r2.tipo = 'Capitulo';
          r2.temporada = seasonOnly;
          r2.episodio = episodeOnly;
        }
        return reescribirLinksCortos(r2, origin, slug, tipoRuta, hf);
      }
    } catch (e2) {
      lastErr = e2;
    }
  }

  throw new Error(
  (sourceParam
    ? ('No se encontro "' + slug + '" en ' + sourceParam)
    : ('No se encontro "' + slug + '" en ninguna fuente')) +
  (lastErr && lastErr.message ? (': ' + lastErr.message) : '')
  );
}

function slimCapituloJkanime(item, opts) {
  opts = opts || {};
  var reps = (item && item.reproductores) || [];
  var ep = opts.episodio != null ? opts.episodio : (item && (item.episodio || item.episode));
  var slug = opts.slug || (item && item.slug) || null;
  
  var reps = (item && item.reproductores) || [];
  var dls = (item && item.descargas) || [];

  var rawTit = (item && item.titulo) || null;
  if (rawTit && typeof limpiarTitulo === 'function') rawTit = limpiarTitulo(rawTit);
  if (rawTit) {
    rawTit = String(rawTit)
      .replace(/\s*Online(\s+Gratis)?(\s+HD)?/ig, '')
      .replace(/\s*Gratis(\s+HD)?/ig, '')
      .replace(/\s*Sub\s*Español/ig, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  var out = {
    success: true,
    tipo: 'Capitulo',
    fuente: 'jkanime',
    source_id: '5',
    slug: slug,
    titulo: rawTit || null,
    temporada: 1,
    episodio: ep != null ? Number(ep) : null,
    total: reps.length,
    reproductores: reps,
    descargas: dls
  };
  if (!out.descargas || !out.descargas.length) delete out.descargas;
  
  Object.keys(out).forEach(function (k) {
    if (out[k] == null || out[k] === '') delete out[k];
  });
  return out;
}

/** Normaliza URL de embed para deduplicar entre fuentes (misma URL = mismo player) */
function normalizarUrlEmbed(url) {
  if (!url) return '';
  var u = String(url).trim();
  try {
    u = u.replace(/^http:\/\//i, 'https://');
    u = u.replace(/\/+$/, '');
    // quitar tracking común
    u = u.replace(/([?&])(utm_[^=]+|ref|referrer)=[^&]*/gi, '');
    u = u.replace(/[?&]$/, '');
  } catch (e) { /* ok */ }
  return u.toLowerCase();
}

/**
 * Prioridad de un reproductor individual:
 * 1) fuente animeav1
 * 2) servidores preferidos (vimeos, streamwish, …)
 * 3) resto de fuentes
 */
function scoreReproductor(rep) {
  if (!rep) return 0;
  var s = 0;
  var f = String(rep.fuente || '').toLowerCase();
  if (f === 'animeav1') s += 100;
  else if (f === 'pelisplushd') s += 40;
  else if (f === 'lamovie') s += 30;
  else if (f === 'hackstore') s += 20;
  var srv = String(rep.servidor || '').toLowerCase();
  var url = String(rep.url || '').toLowerCase();
  if (srv.indexOf('vimeos') !== -1 || url.indexOf('vimeos') !== -1) s += 50;
  else if (srv.indexOf('streamwish') !== -1 || url.indexOf('streamwish') !== -1) s += 40;
  else if (srv.indexOf('vidhide') !== -1 || url.indexOf('vidhide') !== -1) s += 35;
  else if (srv.indexOf('voe') !== -1 || url.indexOf('voe') !== -1) s += 30;
  else if (srv.indexOf('goodstream') !== -1 || url.indexOf('goodstream') !== -1) s += 28;
  else if (srv.indexOf('filemoon') !== -1 || url.indexOf('filemoon') !== -1) s += 25;
  else if (srv.indexOf('dood') !== -1 || url.indexOf('dood') !== -1) s += 15;
  return s;
}

/**
 * Une reproductores de VARIAS FUENTES distintas (capítulo o película).
 * REGLA: dentro de una misma fuente no se “deduplican obras”; aquí solo se
 * eliminan la misma URL de embed si aparece en más de una fuente.
 * Prioridad de fuente base y orden de players: animeav1 → pelisplushd → lamovie → hackstore.
 */
function fusionarReproductoresFuentes(resultadosOk) {
  if (!resultadosOk || !resultadosOk.length) return {};

  // Ordenar resultados: animeav1 primero como base de metadatos
  var ordered = resultadosOk.slice().sort(function (a, b) {
    var fa = String(a._fuente_scrape || a.fuente || '');
    var fb = String(b._fuente_scrape || b.fuente || '');
    var pa = typeof prioridadFuente === 'function' ? prioridadFuente(fa) : 9;
    var pb = typeof prioridadFuente === 'function' ? prioridadFuente(fb) : 9;
    if (pa !== pb) return pa - pb;
    return (b.reproductores || []).length - (a.reproductores || []).length;
  });

  var base = {};
  var src0 = ordered[0];
  for (var k in src0) {
    if (Object.prototype.hasOwnProperty.call(src0, k)) base[k] = src0[k];
  }

  // Deduplicar por URL normalizada (misma URL entre fuentes = mismo player)
  var seenUrls = Object.create(null);
  var allReps = [];
  var allDesc = [];
  var fuentesUsadas = [];
  var seenFuente = Object.create(null);

  for (var ri = 0; ri < ordered.length; ri++) {
    var rr = ordered[ri];
    var fName = rr._fuente_scrape || rr.fuente || '';
    if (fName && !seenFuente[fName]) {
      seenFuente[fName] = true;
      fuentesUsadas.push(fName);
    }

    // Metadatos: rellenar huecos desde otras fuentes (portada, etc.)
    if (typeof mejorPortada === 'function') {
      base.portada = mejorPortada(base.portada, rr.portada);
    } else if ((!base.portada || /placeholder/i.test(String(base.portada))) && rr.portada) {
      base.portada = rr.portada;
    }
    if ((!base.descripcion || String(base.descripcion).length < 40) && rr.descripcion) base.descripcion = rr.descripcion;
    if (!base.titulo && rr.titulo) base.titulo = rr.titulo;
    if (!base.year && rr.year) base.year = rr.year;
    if (!base.calificacion && rr.calificacion) base.calificacion = rr.calificacion;

    var reps = rr.reproductores || [];
    // Dentro de la misma fuente: solo saltar URL exacta repetida (error de scrape)
    var seenInSource = Object.create(null);
    for (var pi = 0; pi < reps.length; pi++) {
      var pu = reps[pi] && reps[pi].url ? String(reps[pi].url) : '';
      if (!pu) continue;
      var key = normalizarUrlEmbed(pu);
      // Entre fuentes: misma URL = duplicado → no añadir de nuevo
      if (seenUrls[key]) continue;
      // Dentro de la misma fuente: URL idéntica repetida = ruido de scrape
      if (seenInSource[key]) continue;
      seenInSource[key] = true;
      seenUrls[key] = true;

      var repCopy = {};
      for (var pk in reps[pi]) {
        if (Object.prototype.hasOwnProperty.call(reps[pi], pk)) repCopy[pk] = reps[pi][pk];
      }
      if (!repCopy.fuente) repCopy.fuente = fName;
      if (!repCopy.servidor) repCopy.servidor = extraerServidor(pu);
      allReps.push(repCopy);
    }

    var dls = rr.descargas || [];
    for (var di = 0; di < dls.length; di++) {
      var du = dls[di] && dls[di].url ? String(dls[di].url) : '';
      if (!du) continue;
      var dkey = 'dl:' + normalizarUrlEmbed(du);
      if (seenUrls[dkey]) continue;
      seenUrls[dkey] = true;
      var dlCopy = {};
      for (var dk in dls[di]) {
        if (Object.prototype.hasOwnProperty.call(dls[di], dk)) dlCopy[dk] = dls[di][dk];
      }
      if (!dlCopy.fuente) dlCopy.fuente = fName;
      allDesc.push(dlCopy);
    }
  }

  // Ordenar players: animeav1 + mejores servidores primero
  allReps.sort(function (a, b) {
    return scoreReproductor(b) - scoreReproductor(a);
  });

  base.reproductores = allReps;
  base.embeds = allReps.map(function (r) { return r.url; });
  base.total = allReps.length;
  if (allDesc.length) base.descargas = allDesc;

  // Fuentes ordenadas por prioridad
  if (typeof ordenarFuentesLista === 'function') {
    base.fuentes = ordenarFuentesLista(fuentesUsadas);
  } else {
    base.fuentes = fuentesUsadas;
  }
  // Fuente principal: animeav1 si aportó players o está en la lista
  var fuentePref = base.fuentes[0] || base.fuente;
  if (base.fuentes.indexOf('animeav1') !== -1) fuentePref = 'animeav1';
  base.fuente = fuentePref;
  base.source_id = sourceIdFromName(fuentePref || '');

  if (base.fuentes.length > 1) {
    base.nota_fusion = 'Reproductores unidos de: ' + base.fuentes.join(', ') +
      ' (prioridad animeav1 → pelisplushd → lamovie → hackstore; sin duplicar misma URL)';
  }
  delete base._fuente_scrape;
  delete base._slug_scrape;
  return base;
}

/**
 * Fusiona listados de serie/anime:
 * - Temporadas de TODAS las fuentes (si AnimeAV1 tiene T2 y otras solo T1 → quedan T1+T2)
 * - Episodios por T+E
 * - Reproductores sumados por episodio
 */
function fusionarDetalleSerie(resultadosOk, tipoRuta) {
  // Preferir la fuente con MÁS episodios y temporadas (animeav1 suele ganar a hackstore)
  var scored = resultadosOk.slice().sort(function (a, b) {
    var ea = a.total_episodios || countEpsInResult(a);
    var eb = b.total_episodios || countEpsInResult(b);
    if (eb !== ea) return eb - ea;
    var ta = a.total_temporadas || (a.temporadas && a.temporadas.length) || 0;
    var tb = b.total_temporadas || (b.temporadas && b.temporadas.length) || 0;
    if (tb !== ta) return tb - ta;
    // Anime: animeav1 primero
    var fa = String(a._fuente_scrape || a.fuente || '');
    var fb = String(b._fuente_scrape || b.fuente || '');
    if (tipoRuta === 'anime') {
      if (fa === 'animeav1' && fb !== 'animeav1') return -1;
      if (fb === 'animeav1' && fa !== 'animeav1') return 1;
    }
    return scoreItemBusqueda(b) - scoreItemBusqueda(a);
  });

  var base = {};
  var s0 = scored[0];
  for (var k in s0) {
    if (Object.prototype.hasOwnProperty.call(s0, k)) base[k] = s0[k];
  }

  var fuentesUsadas = [];
  var maxTotalDeclarado = 0;
  var bestRangos = null;
  var bySeason = Object.create(null);

  function ensureSeason(n) {
    if (!bySeason[n]) bySeason[n] = Object.create(null);
    return bySeason[n];
  }

  function mergeEp(target, src, fName) {
    if (!target.titulo && src.titulo) target.titulo = src.titulo;
    if (!target.overview && src.overview) target.overview = src.overview;
    if (!target.still && src.still) target.still = src.still;
    if (!target.url_video && src.url_video) target.url_video = src.url_video;
    if (!target.link && src.link) target.link = src.link;
    if (!target.slug_media && src.slug_media) target.slug_media = src.slug_media;

    // Deduplicar players entre fuentes por URL normalizada (misma URL = mismo embed)
    var seen = Object.create(null);
    var reps = (target.reproductores || []).slice();
    for (var i = 0; i < reps.length; i++) {
      if (reps[i] && reps[i].url) seen[normalizarUrlEmbed(reps[i].url)] = true;
    }
    var add = src.reproductores || [];
    var seenInSrc = Object.create(null);
    for (var j = 0; j < add.length; j++) {
      var u = add[j] && add[j].url ? String(add[j].url) : '';
      if (!u) continue;
      var key = normalizarUrlEmbed(u);
      // Entre fuentes: misma URL → skip
      if (seen[key]) continue;
      // Dentro de la misma fuente: URL repetida → ruido de scrape
      if (seenInSrc[key]) continue;
      seenInSrc[key] = true;
      seen[key] = true;
      var copy = {};
      for (var pk in add[j]) {
        if (Object.prototype.hasOwnProperty.call(add[j], pk)) copy[pk] = add[j][pk];
      }
      if (!copy.fuente) copy.fuente = fName;
      if (!copy.servidor) copy.servidor = extraerServidor(u);
      reps.push(copy);
    }
    // Orden: animeav1 + mejores servidores primero
    reps.sort(function (a, b) { return scoreReproductor(b) - scoreReproductor(a); });
    target.reproductores = reps;
    target.embeds = reps.map(function (x) { return x.url; });
    if (reps[0]) target.reproductor = reps[0].url;
  }

  for (var ri = 0; ri < scored.length; ri++) {
    var rr = scored[ri];
    var fName = rr._fuente_scrape || rr.fuente || '';
    if (fName && fuentesUsadas.indexOf(fName) === -1) fuentesUsadas.push(fName);

    var decl = parseInt(rr.total_episodios, 10) || 0;
    if (decl > maxTotalDeclarado) maxTotalDeclarado = decl;
    // Conservar rangos del que declare más episodios (One Piece 1175+)
    if (Array.isArray(rr.rangos_episodios) && rr.rangos_episodios.length) {
      if (!bestRangos || decl >= (parseInt(base.total_episodios, 10) || 0)) {
        bestRangos = rr.rangos_episodios;
      }
    }

    if ((!base.portada || /placeholder/i.test(String(base.portada))) && rr.portada) base.portada = rr.portada;
    if ((!base.descripcion || String(base.descripcion).length < 40) && rr.descripcion) base.descripcion = rr.descripcion;
    if (!base.year && rr.year) base.year = rr.year;
    if (!base.calificacion && rr.calificacion) base.calificacion = rr.calificacion;

    var temps = rr.temporadas || [];
    for (var ti = 0; ti < temps.length; ti++) {
      var t = temps[ti];
      var sn = parseInt(t.temporada || t.season || (ti + 1), 10) || 1;
      var eps = t.episodios || t.capitulos || [];
      var seasonMap = ensureSeason(sn);
      if (t.slug_media && !seasonMap._slug_media) seasonMap._slug_media = t.slug_media;
      if (t.titulo && !seasonMap._titulo) seasonMap._titulo = t.titulo;

      for (var ei = 0; ei < eps.length; ei++) {
        var ep = eps[ei];
        var en = parseInt(ep.episodio || ep.episode || (ei + 1), 10) || (ei + 1);
        if (!seasonMap[en]) {
          seasonMap[en] = {
            temporada: sn,
            episodio: en,
            titulo: ep.titulo || ('Episodio ' + en),
            overview: ep.overview || '',
            still: ep.still || null,
            link: ep.link || ep.url_video || null,
            url_video: ep.url_video || ep.link || null,
            slug_media: ep.slug_media || t.slug_media || null,
            reproductores: [],
            embeds: [],
            reproductor: null
          };
        }
        mergeEp(seasonMap[en], ep, fName);
      }
    }

    if ((!temps || !temps.length) && Array.isArray(rr.episodios)) {
      var seasonMap1 = ensureSeason(1);
      for (var e2 = 0; e2 < rr.episodios.length; e2++) {
        var ep2 = rr.episodios[e2];
        var en2 = parseInt(ep2.episodio || (e2 + 1), 10) || (e2 + 1);
        if (!seasonMap1[en2]) {
          seasonMap1[en2] = {
            temporada: 1,
            episodio: en2,
            titulo: ep2.titulo || ('Episodio ' + en2),
            overview: ep2.overview || '',
            still: ep2.still || null,
            link: ep2.link || null,
            url_video: ep2.url_video || null,
            reproductores: [],
            embeds: [],
            reproductor: null
          };
        }
        mergeEp(seasonMap1[en2], ep2, fName);
      }
    }
  }

  var seasonNums = Object.keys(bySeason).map(Number).filter(function (n) { return !isNaN(n); }).sort(function (a, b) { return a - b; });
  var temporadasOut = [];
  var totalEps = 0;
  for (var six = 0; six < seasonNums.length; six++) {
    var sn2 = seasonNums[six];
    var sm = bySeason[sn2];
    var epNums = Object.keys(sm).filter(function (k) { return k.charAt(0) !== '_'; }).map(Number).sort(function (a, b) { return a - b; });
    var epsOut = [];
    for (var ej = 0; ej < epNums.length; ej++) {
      epsOut.push(sm[epNums[ej]]);
      totalEps++;
    }
    var tObj = {
      temporada: sn2,
      total_episodios: epsOut.length,
      episodios: epsOut
    };
    if (sm._slug_media) tObj.slug_media = sm._slug_media;
    if (sm._titulo) tObj.titulo = sm._titulo;
    temporadasOut.push(tObj);
  }

  base.temporadas = temporadasOut;
  base.total_temporadas = Math.max(temporadasOut.length, parseInt(base.total_temporadas, 10) || 0);
  // total = max(listados fusionados, totales declarados por cualquier fuente)
  // Evita bajar de 1175 a 1125 o de 24 a 10
  base.total_episodios = Math.max(
    totalEps,
    parseInt(base.total_episodios, 10) || 0,
    maxTotalDeclarado
  );
  if (bestRangos && bestRangos.length) base.rangos_episodios = bestRangos;
  // Fuentes ordenadas por prioridad; animeav1 siempre primero si está
  if (typeof ordenarFuentesLista === 'function') {
    base.fuentes = ordenarFuentesLista(fuentesUsadas);
  } else {
    base.fuentes = fuentesUsadas;
  }
  var fuentePref = base.fuentes[0] || base.fuente;
  if (base.fuentes.indexOf('animeav1') !== -1) {
    fuentePref = 'animeav1';
  }
  base.fuente = fuentePref;
  base.source_id = sourceIdFromName(fuentePref || '');
  if (tipoRuta === 'anime') base.tipo = 'Anime';
  else if (base.tipo !== 'Anime') base.tipo = base.tipo || 'Serie';
  base.nota_fusion = 'Unido de: ' + base.fuentes.join(', ') +
    ' | Temporadas: ' + base.total_temporadas + ' | Episodios: ' + base.total_episodios +
    ' | Players: prioridad animeav1, sin duplicar misma URL entre fuentes';
  delete base._fuente_scrape;
  delete base._slug_scrape;
  delete base.episodios;
  return base;
}

function countEpsInResult(r) {
  if (!r) return 0;
  if (r.total_episodios) return parseInt(r.total_episodios, 10) || 0;
  var n = 0;
  var temps = r.temporadas || [];
  for (var i = 0; i < temps.length; i++) {
    var eps = temps[i].episodios || temps[i].capitulos || [];
    n += eps.length;
  }
  return n;
}


/** Links de episodios con ID de fuente: /{id}/serie/slug/T/E */
function reescribirLinksCortos(resultado, origin, slugHint, tipoHint, fuenteHint) {
  if (!resultado || !origin) return resultado;

  var slug = slugHint || '';
  if (!slug && resultado.link) {
    var m = String(resultado.link).match(/\/(?:series|serie|animes|anime|peliculas|pelicula)\/([^\/\?]+)/i);
    if (m) slug = m[1];
  }

  var tipoPath = tipoHint || 'serie';
  if (resultado.tipo === 'Anime' || /\/animes?\//i.test(resultado.link || '')) tipoPath = 'anime';
  if (resultado.tipo === 'Pelicula') tipoPath = 'pelicula';

  var fuente = fuenteHint || resultado.fuente || 'lamovie';
  var sid = sourceIdFromName(fuente);
  resultado.source_id = sid;

  if (resultado.temporadas && Array.isArray(resultado.temporadas)) {
    for (var t = 0; t < resultado.temporadas.length; t++) {
      var eps = resultado.temporadas[t].episodios || [];
      for (var e = 0; e < eps.length; e++) {
        var ep = eps[e];
        var s = ep.temporada || resultado.temporadas[t].temporada || 1;
        var n = ep.episodio || (e + 1);
        if (slug) {
          var uv = origin + '/' + sid + '/' + tipoPath + '/' + slug + '/' + s + '/' + n;
          ep.url_video = uv;
          ep.link = uv;
          ep.source_id = sid;
          delete ep.url;
          delete ep.source_link;
        }
      }
    }
  }

  if (resultado.tipo === 'Capitulo' && slug && resultado.temporada && resultado.episodio) {
    resultado.url_video = origin + '/' + sid + '/' + tipoPath + '/' + slug + '/' + resultado.temporada + '/' + resultado.episodio;
    delete resultado.url;
  }

  if (resultado.titulo) resultado.titulo = limpiarTitulo(resultado.titulo);

  return resultado;
}

function normalizarUrlEntrada(u) {
  u = String(u || '').trim();
  if (/^https?:\/\/\/+(series|animes|peliculas)\//i.test(u)) {
    u = u.replace(/^https?:\/\/\/+/i, LAMOVIE_BASE + '/');
  }
  if (/^\/(series|animes|peliculas)\//i.test(u)) {
    u = LAMOVIE_BASE + u;
  }
  return u;
}

function detectarFuente(u) {
  u = (u || '').toLowerCase();
  if (u.indexOf('animeav1') !== -1) return 'animeav1';
  if (u.indexOf('doramasflix') !== -1) return 'doramasflix';
  if (u.indexOf('pelisplushd.bz') !== -1 || u.indexOf('pelisplushd_bz') !== -1) return 'pelisplushd_bz';
  if (u.indexOf('pelisplushd') !== -1) return 'pelisplushd';
  if (u.indexOf('hackstore') !== -1) return 'hackstore';
  if (u.indexOf('lamovie') !== -1) return 'lamovie';
  if (/\/(pelicula|serie|anime)\//i.test(u)) return 'pelisplushd';
  if (/\/media\//i.test(u)) return 'animeav1';
  if (/\/doramas\//i.test(u) || /\/capitulos\//i.test(u)) return 'doramasflix';
  return 'lamovie';
}


// ======================================================
// ======================================================
// RESOLVERS HLS (Vimeos + Streamwish + Vidhide + VOE + Goodstream) + PROXY
// Mejorado: timeouts, respuesta uniforme, todas las calidades, proxy robusto, cache
// ======================================================

var STREAMWISH_MIRRORS = [
  'streamwish.to', 'flaswish.com', 'strwish.com', 'streamwish.top',
  'ahvsh.com', 'streamwish.site', 'streamhg.com'
];

var VIDHIDE_MIRRORS = [
  'morencius.com', 'moricios.com', 'dramiyos.com',
  'vidhigh-player.com', 'vidhigh-embed.com', 'vidhigh-stream.com',
  'vidhidepro.com', 'vidhide.com', 'vidhidepre.com', 'earnvids.com',
  'callistanise.com', 'smoothpre.com', 'filelions.com', 'vidhideplus.com'
];

var VOE_MIRRORS = [
  'voe.sx', 'jilliandescribecompany.com', 'voe-unblock.com',
  'donaldlineelse.com', 'kathleenmemberhistory.com'
];

// Cache simple en memoria (por invocación del Worker)
var __RESOLVE_CACHE__ = Object.create(null);
var CACHE_TTL_MS = 30 * 60 * 1000; // 30 min (capítulo/resolve más rápido en caliente)

function cacheGet(key) {
  var e = __RESOLVE_CACHE__[key];
  if (!e) return null;
  if (Date.now() - e.ts > CACHE_TTL_MS) {
    delete __RESOLVE_CACHE__[key];
    return null;
  }
  return e.data;
}
function cacheSet(key, data) {
  __RESOLVE_CACHE__[key] = { ts: Date.now(), data: data };
}

/** Fetch con timeout (ms) */
async function fetchWithTimeout(url, opts, timeoutMs) {
  timeoutMs = timeoutMs || 12000;
  var ctrl = new AbortController();
  var timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs);
  try {
    var res = await fetch(url, Object.assign({}, opts || {}, { signal: ctrl.signal }));
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, headers, timeoutMs) {
  var res = await fetchWithTimeout(url, { headers: headers || HEADERS, redirect: 'follow' }, timeoutMs || 12000);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' en ' + url);
  return await res.text();
}

function toBaseN(n, base) {
  if (n === 0) return '0';
  var digits = '0123456789abcdefghijklmnopqrstuvwxyz';
  var s = '';
  while (n > 0) {
    s = digits[n % base] + s;
    n = Math.floor(n / base);
  }
  return s || '0';
}

/** Desofusca packer tipo Dean Edwards */
function unpackPacker(html) {
  var start = html.indexOf('eval(function(p,a,c,k,e,d)');
  if (start < 0) throw new Error('Packer no encontrado');
  var end = html.indexOf('</script>', start);
  var packer = end > start ? html.slice(start, end) : html.slice(start);
  var idx = packer.lastIndexOf('}(');
  if (idx < 0) throw new Error('No se encontraron argumentos del Packer');
  var args = packer.slice(idx + 2);

  var m = args.match(/^'(.*)',\s*(\d+)\s*,\s*(\d+)\s*,\s*'(.*)'\.split\('\|'\)/s);
  if (!m) m = args.match(/^"(.*)",\s*(\d+)\s*,\s*(\d+)\s*,\s*"(.*)"\.split\("\|"\)/s);
  if (!m) m = args.match(/^'(.*)',\s*(\d+)\s*,\s*(\d+)\s*,\s*'(.*)'\.split\("\|"\)/s);
  if (!m) {
    m = args.match(/(['"])([\s\S]*?)\1\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"])([\s\S]*?)\5\.split\(['"]\|['"]\)/);
    if (m) return unpackWithWords(m[2], parseInt(m[3], 10), m[6].split('|'));
    throw new Error('No se encontró la estructura interna del Packer');
  }
  var code = m[1];
  var radix = parseInt(m[2], 10);
  var count = parseInt(m[3], 10);
  var words = m[4].split('|');
  var p = code;
  for (var i = count - 1; i >= 0; i--) {
    if (i < words.length && words[i]) {
      var token = toBaseN(i, radix);
      p = p.replace(new RegExp('\\b' + token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g'), words[i]);
    }
  }
  return p;
}

function unpackWithWords(code, radix, words) {
  return code.replace(/\b[0-9a-z]+\b/g, function (token) {
    try {
      var n = parseInt(token, radix || 36);
      if (!isNaN(n) && n < words.length && words[n]) return words[n];
    } catch (e) {}
    return token;
  });
}

function findStreamUrlsInDecoded(decoded) {
  var urls = [];
  var re1 = /"(hls\d+|file|src)"\s*:\s*"(https?:\/\/[^"]+)"/gi;
  var mm;
  while ((mm = re1.exec(decoded))) urls.push(mm[2]);
  var re2 = /file\s*:\s*["'](https?:\/\/[^"']+)["']/gi;
  while ((mm = re2.exec(decoded))) urls.push(mm[1]);
  var re3 = /https?:\/\/[^"'\s<>\\]+(?:\.m3u8|master\.txt)(?:\?[^"'\s<>\\]*)?/gi;
  while ((mm = re3.exec(decoded))) urls.push(mm[0]);
  var out = [];
  for (var i = 0; i < urls.length; i++) {
    var u = String(urls[i]).replace(/\\\//g, '/').trim().replace(/\\+$/g, '');
    if (u.indexOf('http') === 0 && out.indexOf(u) === -1) out.push(u);
  }
  return out;
}

function pickMasterUrl(urls) {
  if (!urls || !urls.length) return null;

  function score(u) {
    var s = 0;
    var su = String(u || '');
    if (/\.m3u8(\?|$)/i.test(su)) s += 100;
    if (/master\.m3u8/i.test(su)) s += 30;

    // Preferir el stream del propio player (morencius/streamwish host):
    // re-firma según la IP del que pide → reproduce fuera del Worker.
    // Los acek-cdn con t=/s=/e= quedan ligados a la IP de Cloudflare y fallan en el cliente.
    if (/morencius\.com\/stream\//i.test(su)) s += 80;
    if (/\/stream\/[A-Za-z0-9_-]+\//i.test(su) && !/acek-cdn/i.test(su)) s += 60;
    if (/freshflowerdelivery|premilkyway/i.test(su)) s += 25;

    // acek-cdn firmado: útil solo vía /proxy del Worker
    if (/acek-cdn|hls2\//i.test(su)) s += 15;
    if (/[?&]t=/.test(su) && /acek-cdn/i.test(su)) s -= 10;

    if (/master\.txt|\.txt(\?|$)/i.test(su)) s -= 80;
    if (/premilkyway/i.test(su) && !/\.m3u8/i.test(su)) s -= 20;
    return s;
  }

  var best = urls[0];
  var bestScore = score(best);
  for (var i = 1; i < urls.length; i++) {
    var sc = score(urls[i]);
    if (sc > bestScore) {
      best = urls[i];
      bestScore = sc;
    }
  }
  return best;
}

function parseHlsVariants(playlist, masterUrl) {
  var lines = playlist.split(/\r?\n/);
  var variants = [];
  for (var i = 0; i < lines.length; i++) {
    if (lines[i].indexOf('#EXT-X-STREAM-INF:') === -1) continue;
    if (i + 1 >= lines.length) continue;
    var stream = lines[i + 1].trim();
    if (!stream || stream.charAt(0) === '#') continue;
    if (stream.indexOf('http') !== 0) {
      try { stream = new URL(stream, masterUrl).toString(); } catch (e) { continue; }
    }
    var resolution = lines[i].match(/RESOLUTION=(\d+)x(\d+)/);
    var bandwidth = lines[i].match(/BANDWIDTH=(\d+)/);
    variants.push({
      width: resolution ? parseInt(resolution[1], 10) : 0,
      height: resolution ? parseInt(resolution[2], 10) : 0,
      bandwidth: bandwidth ? parseInt(bandwidth[1], 10) : 0,
      url: stream
    });
  }
  return variants;
}

function selectVariant(variants, preferHeight) {
  preferHeight = preferHeight || 720;
  if (!variants || !variants.length) return null;
  var sel = null;
  for (var i = 0; i < variants.length; i++) {
    if (variants[i].height === preferHeight) { sel = variants[i]; break; }
  }
  if (!sel) {
    sel = variants.slice().sort(function (a, b) {
      return (b.height - a.height) || (b.bandwidth - a.bandwidth);
    })[0];
  }
  return sel;
}

/** Proxy URL helper */
// Base externa para HLS (Render/Railway/Vercel). Evita 403 de Vimeos a IPs Cloudflare.
function proxyUrlFor(origin, target, ref) {
  var base = (__PROXY_BASE__ || origin || '').replace(/\/$/, '');
  var path = '/proxy';
  if (__PROXY_BASE__) {
    base = String(__PROXY_BASE__).replace(/\/$/, '');
    if (/\/api\/proxy$/i.test(base)) {
      path = '/api/proxy';
      base = base.replace(/\/api\/proxy$/i, '');
    } else if (/vercel\.app/i.test(base)) {
      path = '/api/proxy';
    } else {
      path = '/proxy'; // Render, Railway, Fly, VPS
    }
  }
  var u = base + path + '?url=' + encodeURIComponent(target);
  if (ref) u += '&ref=' + encodeURIComponent(ref);
  return u;
}

/** Reescribe playlist m3u8 de forma robusta (master + variantes + segmentos + URI=) */
function rewriteM3u8(body, baseUrl, proxyBase) {
  var lines = body.split(/\r?\n/);
  var out = [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var trim = line.trim();
    if (!trim) { out.push(line); continue; }

    if (trim.charAt(0) === '#') {
      // Reescribir URI="..." en EXT-X-KEY, EXT-X-MAP, EXT-X-MEDIA, etc.
      out.push(line.replace(/URI="([^"]+)"/gi, function (_, uri) {
        try {
          var abs = new URL(uri, baseUrl).toString();
          return 'URI="' + proxyBase + encodeURIComponent(abs) + '"';
        } catch (e) {
          return 'URI="' + uri + '"';
        }
      }));
      continue;
    }

    // Línea de URL (segmento o variante)
    try {
      var abs2 = new URL(trim, baseUrl).toString();
      out.push(proxyBase + encodeURIComponent(abs2));
    } catch (e2) {
      out.push(line);
    }
  }
  return out.join('\n');
}

async function handleProxy(request, targetUrl) {
  var reqUrl = new URL(request.url);
  var refParam = reqUrl.searchParams.get('ref') || '';
  var xvsParam = reqUrl.searchParams.get('xvs') || reqUrl.searchParams.get('xvsp') ||
    request.headers.get('X-XVS-Playback') || request.headers.get('x-xvs-playback') || '';
  var host = '';
  try { host = new URL(targetUrl).hostname || ''; } catch (eH) {}

  // Esta rama especial solo se aplica al CDN de MP4Upload.
  var isMp4Upload = /(^|\.)mp4upload\.com$/i.test(host);

  var referers = [];
  var hAll = (host + ' ' + targetUrl).toLowerCase();
  var isVimeos = /vimeos\.(net|zip)|player\.vimeos/i.test(hAll);
  var isVidhide = /vidhide|morencius|dramiyos|acek-cdn|filelions|smoothpre|earnvids|spacecolony/i.test(hAll);
  var isStreamwish = /streamwish|hglink|flaswish|strwish|premilkyway|individualbranding/i.test(hAll);

  // 1) ref de la query (el más importante si el player lo manda)
  if (refParam) referers.push(refParam);

  if (isVimeos) {
    // Solo Vimeos (fuentes 1 y 2 / resolve vimeos)
    referers.push('https://vimeos.net/');
    referers.push('https://www.vimeos.net/');
    referers.push('https://vimeos.zip/');
  } else if (isVidhide) {
    referers.push('https://morencius.com/');
    referers.push('https://vidhidepro.com/');
    referers.push('https://vidhidepre.com/');
  } else if (isStreamwish) {
    referers.push('https://hglink.to/');
    referers.push('https://streamwish.to/');
    referers.push('https://flaswish.com/');
    referers.push('https://strwish.com/');
  } else if (isMp4Upload) {
    referers.push('https://www.mp4upload.com/');
  } else {
    // genérico HLS
    if (/hls2|urlset|master\.m3u8/i.test(hAll)) {
      referers.push('https://morencius.com/');
      referers.push('https://hglink.to/');
      referers.push('https://streamwish.to/');
    }
    if (host) referers.push('https://' + host + '/');
  }

  var seenR = Object.create(null);
  var refs = [];
  for (var ri = 0; ri < referers.length; ri++) {
    var rr = String(referers[ri] || '').trim();
    if (!rr || seenR[rr]) continue;
    seenR[rr] = 1;
    refs.push(rr);
  }
  // Nunca caer en vimeos si no es vimeos
  if (!refs.length) {
    if (isVidhide) refs.push('https://morencius.com/');
    else if (isStreamwish) refs.push('https://hglink.to/');
    else if (isMp4Upload) refs.push('https://www.mp4upload.com/');
    else if (isVimeos) refs.push('https://vimeos.net/');
    else if (host) refs.push('https://' + host + '/');
    else refs.push('https://morencius.com/');
  }

  var upstream = null;
  var usedRef = refs[0];

  for (var ti = 0; ti < refs.length; ti++) {
    usedRef = refs[ti];
    var headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      'Accept': '*/*',
      'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      'Referer': usedRef,
      'Origin': (function () {
        try { return new URL(usedRef).origin; }
        catch (e) {
          if (isMp4Upload) return 'https://www.mp4upload.com';
          if (typeof isVidhide !== 'undefined' && isVidhide) return 'https://morencius.com';
          if (typeof isStreamwish !== 'undefined' && isStreamwish) return 'https://hglink.to';
          if (typeof isVimeos !== 'undefined' && isVimeos) return 'https://vimeos.net';
          return 'https://morencius.com';
        }
      })(),
      'Sec-Fetch-Dest': 'empty',
      'Sec-Fetch-Mode': 'cors',
      'Sec-Fetch-Site': 'cross-site'
    };
    // Vimeos CDN: sin este header → 403 (pg_credential del challenge)
    if (xvsParam) headers['X-XVS-Playback'] = xvsParam;
    else if (isVimeos && request.headers.get('X-XVS-Playback')) {
      headers['X-XVS-Playback'] = request.headers.get('X-XVS-Playback');
    }

    // El Roku puede pedir el archivo por fragmentos. Reenviar esos rangos
    // exactamente como llegan, sin convertirlos en una descarga completa.
    var range = request.headers.get('Range');
    var ifRange = request.headers.get('If-Range');
    var ifModifiedSince = request.headers.get('If-Modified-Since');
    var ifNoneMatch = request.headers.get('If-None-Match');
    if (range) headers['Range'] = range;
    if (ifRange) headers['If-Range'] = ifRange;
    if (ifModifiedSince) headers['If-Modified-Since'] = ifModifiedSince;
    if (ifNoneMatch) headers['If-None-Match'] = ifNoneMatch;

    try {
      upstream = await fetchWithTimeout(targetUrl, {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: headers,
        redirect: 'follow'
      }, 18000);

      if (upstream && upstream.status < 400) break;
      if (upstream && (upstream.status === 403 || upstream.status === 401)) continue;
      if (upstream && upstream.status >= 400) continue;
      break;
    } catch (eF) {
      upstream = null;
    }
  }

  if (!upstream) {
    return json({
      success: false,
      error: 'Proxy: sin respuesta del CDN',
      target: String(targetUrl).slice(0, 120)
    }, 502);
  }

  // MP4Upload: respuesta en streaming. No usar arrayBuffer() aquí:
  // hacerlo obliga al Worker a descargar todo el video antes de responder.
  if (isMp4Upload) {
    var hMp4 = Object.assign({}, corsHeaders(), {
      'Content-Type': upstream.headers.get('content-type') || 'video/mp4',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Range, If-Range, If-Modified-Since, If-None-Match, Content-Type',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified'
    });

    var copyHeaders = [
      'content-length',
      'content-range',
      'accept-ranges',
      'etag',
      'last-modified',
      'content-disposition'
    ];
    for (var ci = 0; ci < copyHeaders.length; ci++) {
      var headerName = copyHeaders[ci];
      var headerValue = upstream.headers.get(headerName);
      if (headerValue) {
        hMp4[headerName.split('-').map(function (part) {
          return part.charAt(0).toUpperCase() + part.slice(1);
        }).join('-')] = headerValue;
      }
    }

    return new Response(
      request.method === 'HEAD' ? null : upstream.body,
      {
        status: upstream.status,
        headers: hMp4
      }
    );
  }

  // Flujo original para los demás proveedores (HLS/Vimeos/etc.).
  var ct = (upstream.headers.get('content-type') || '').toLowerCase();
  var buf = await upstream.arrayBuffer();
  var isM3u8 = ct.indexOf('mpegurl') !== -1 || ct.indexOf('m3u8') !== -1 ||
    /\.m3u8(\?|$)/i.test(targetUrl) || /\.txt(\?|$)/i.test(targetUrl) ||
    (buf && buf.byteLength < 500000 && new TextDecoder().decode(buf.slice(0, 8)).indexOf('#EXT') === 0);

  var origin = new URL(request.url).origin;
  var proxyBase = origin + '/proxy?ref=' + encodeURIComponent(usedRef) +
    (xvsParam ? '&xvs=' + encodeURIComponent(xvsParam) : '') + '&url=';

  if (isM3u8) {
    var text = new TextDecoder().decode(buf);
    if (text.indexOf('#EXT') !== -1) {
      text = rewriteM3u8(text, targetUrl, proxyBase);
      return new Response(text, {
        status: 200,
        headers: Object.assign({}, corsHeaders(), {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'no-cache',
          'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges'
        })
      });
    }
  }

  if (upstream.status >= 400) {
    var snip = '';
    try { snip = new TextDecoder().decode(buf).slice(0, 120); } catch (eS) {}
    return json({
      success: false,
      error: 'CDN HTTP ' + upstream.status,
      code: upstream.status === 403 ? 'CDN_BLOCKED' : 'CDN_ERROR',
      target: String(targetUrl).slice(0, 200),
      referer: usedRef,
      direct_url: targetUrl,
      headers: (function () {
        var o = usedRef;
        try { o = new URL(usedRef).origin; } catch (eH) {}
        return { Referer: usedRef, Origin: o };
      })(),
      hint: 'El CDN bloqueó la solicitud. Comprueba el Referer o usa la URL directa si el reproductor permite enviar headers.',
      body: snip
    }, 502);
  }

  var h = Object.assign({}, corsHeaders(), {
    'Content-Type': ct || 'application/octet-stream',
    'Cache-Control': 'public, max-age=60',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges'
  });
  if (upstream.headers.get('accept-ranges')) h['Accept-Ranges'] = upstream.headers.get('accept-ranges');
  if (upstream.headers.get('content-range')) h['Content-Range'] = upstream.headers.get('content-range');
  return new Response(buf, { status: upstream.status, headers: h });
}


/** HEAD/GET ligero para estado HLS (evita descargar cuerpos enormes) */
async function checkHlsStatus(streamUrl, referer) {
  var headers = {
    'User-Agent': HEADERS['User-Agent'],
    'Accept': '*/*'
  };
  if (referer) {
    headers['Referer'] = referer;
    try { headers['Origin'] = new URL(referer).origin; } catch (e) {}
  }
  try {
    // Primero HEAD
    var res = await fetchWithTimeout(streamUrl, { method: 'HEAD', headers: headers, redirect: 'follow' }, 8000);
    var status = res.status;
    if (status === 403) return { url: streamUrl, status: 'bloqueado 403' };
    if (status >= 400) return { url: streamUrl, status: 'error ' + status };

    // Si parece playlist, hacemos GET corto
    var ct = (res.headers.get('content-type') || '').toLowerCase();
    var isPlaylist = ct.indexOf('mpegurl') !== -1 || ct.indexOf('m3u8') !== -1 ||
      /\.m3u8(\?|$)/i.test(streamUrl) || /\.txt(\?|$)/i.test(streamUrl);

    if (isPlaylist || status === 200) {
      var getRes = await fetchWithTimeout(streamUrl, {
        method: 'GET',
        headers: Object.assign({}, headers, { 'Range': 'bytes=0-4095' }),
        redirect: 'follow'
      }, 10000);
      var body = '';
      try { body = await getRes.text(); } catch (e2) {}
      if (body && body.indexOf('#EXT') !== -1) {
        return { url: streamUrl, status: 'activo', body: body };
      }
      if (getRes.status >= 200 && getRes.status < 300) {
        return { url: streamUrl, status: 'activo', body: body };
      }
    }
    return { url: streamUrl, status: 'activo' };
  } catch (e) {
    return { url: streamUrl, status: 'error: ' + (e.message || e) };
  }
}

function extractIdGeneric(url, patterns) {
  for (var i = 0; i < patterns.length; i++) {
    var m = String(url).match(patterns[i]);
    if (m) return m[1];
  }
  return String(url).replace(/\/$/, '').split('/').pop().split('?')[0].replace(/^embed-/, '').replace(/\.html$/, '');
}

async function fetchEmbedHtmlCandidates(url, hosts, pathTemplates, refererBase) {
  var id = extractIdGeneric(url, [
    /\/(?:e|v|f)\/([a-zA-Z0-9]+)/,
    /embed-([a-zA-Z0-9]+)/,
    /\/([a-zA-Z0-9]{10,})(?:\.html)?(?:\?|$)/
  ]);
  var candidates = [url];
  for (var h = 0; h < hosts.length; h++) {
    for (var t = 0; t < pathTemplates.length; t++) {
      var u = 'https://' + hosts[h] + pathTemplates[t].replace('{id}', id);
      if (candidates.indexOf(u) === -1) candidates.push(u);
    }
  }
  var lastErr = null;
  for (var i = 0; i < candidates.length; i++) {
    var u2 = candidates[i];
    var host = 'localhost';
    try { host = new URL(u2).hostname; } catch (e) {}
    var headers = {
      'User-Agent': HEADERS['User-Agent'],
      'Accept': HEADERS['Accept'],
      'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
      'Referer': refererBase || ('https://' + host + '/'),
      'Origin': 'https://' + host
    };
    try {
      var res = await fetchWithTimeout(u2, { headers: headers, redirect: 'follow' }, 12000);
      var html = await res.text();
      if (res.ok && html.length > 500 && (
        html.indexOf('eval(function(p,a,c,k,e,d)') !== -1 ||
        html.indexOf('jwplayer') !== -1 ||
        html.indexOf('sources') !== -1 ||
        /\.m3u8/.test(html)
      )) {
        return { html: html, used: u2, host: host };
      }
      lastErr = 'HTTP ' + res.status + ' ' + u2 + ' len=' + html.length;
    } catch (e2) {
      lastErr = u2 + ': ' + (e2.message || e2);
    }
  }
  throw new Error(lastErr || 'No se pudo descargar el embed');
}

function extractLinksFromDecoded(decoded) {
  var urls = findStreamUrlsInDecoded(decoded);
  var reHls = /"(hls\d*|file|src)"\s*:\s*"(https?:\/\/[^"]+)"/gi;
  var mm;
  while ((mm = reHls.exec(decoded))) {
    if (urls.indexOf(mm[2]) === -1) urls.push(mm[2]);
  }
  var reM = /https?:\/\/[^"'\s<>\\]+\.m3u8(?:\?[^"'\s<>\\]*)?/gi;
  while ((mm = reM.exec(decoded))) {
    var u = mm[0].replace(/\\+$/g, '');
    if (urls.indexOf(u) === -1) urls.push(u);
  }
  return urls;
}

function extractDirectFromHtml(html) {
  var urls = [];
  var re = /https?:\/\/[^"'\s<>\\]+\.m3u8(?:\?[^"'\s<>\\]*)?/gi;
  var m;
  while ((m = re.exec(html))) {
    var u = m[0].replace(/\\\//g, '/');
    if (urls.indexOf(u) === -1) urls.push(u);
  }
  var re2 = /file\s*:\s*["'](https?:\/\/[^"']+)["']/gi;
  while ((m = re2.exec(html))) {
    if (urls.indexOf(m[1]) === -1) urls.push(m[1]);
  }
  return urls;
}

/** Resolver Vimeos → respuesta uniforme */
async function resolveVimeosEmbed(embedUrl, origin) {
  // v3: X-XVS-Playback + qualities/audios del master
  var cacheKey = 'vimeos:v3:' + embedUrl;
  var cached = cacheGet(cacheKey);
  // No devolver cache incompleto (sin qualities cuando el master existe)
  if (cached && cached.master && !(cached.qualities && cached.qualities.length) && !(cached.audios && cached.audios.length)) {
    cached = null;
  }
  if (cached) {
    cached = Object.assign({}, cached);
    var refC = 'https://vimeos.net/';
    var uC = cached.url || cached.master;
    var mC = cached.master || cached.url;
    if (origin && uC) {
      var xvsC = cached.xvs_playback || (cached.headers && cached.headers['X-XVS-Playback']) || '';
      var extraC = xvsC ? ('&xvs=' + encodeURIComponent(xvsC)) : '';
      cached.proxy_url = proxyUrlFor(origin, uC, refC) + extraC;
      if (mC) cached.proxy_master = proxyUrlFor(origin, mC, refC) + extraC;
      if (__PROXY_BASE__) {
        cached.play_url = cached.proxy_url;
        cached.proxy_may_fail = false;
        cached.proxy_host = 'external';
        cached.note = 'Proxy HLS vía PROXY_BASE (cache).';
      } else {
        cached.play_url = uC;
        cached.play_url_proxy = cached.proxy_url;
        cached.proxy_may_fail = true;
        cached.note = 'Sin PROXY_BASE (cache). Define PROXY_BASE en el Worker.';
      }
    }
    cached.from_cache = true;
    cached.proxy_base_set = !!__PROXY_BASE__;
    cached.proxy_base_value = __PROXY_BASE__ ? String(__PROXY_BASE__).slice(0, 80) : null;
    return cached;
  }

  // Referers: embeds con ?cf= (pelisplustv / videoapi) exigen origen permitido.
  // Sin cf, el referer clásico de vimeos suele bastar.
  var referers = [];
  try {
    var eu = new URL(embedUrl);
    if (eu.searchParams.get('cf')) {
      referers.push('https://player.pelisplustv.lat/');
      referers.push('https://pelisplustv.lat/');
      referers.push('https://www.pelisplustv.lat/');
      // Intentar orígenes del JWT (ao / pm)
      try {
        var cf = eu.searchParams.get('cf') || '';
        var body = cf.split('.')[1] || '';
        body = body.replace(/-/g, '+').replace(/_/g, '/');
        while (body.length % 4) body += '=';
        var jsonStr = null;
        try {
          if (typeof atob === 'function') jsonStr = atob(body);
        } catch (e0) {}
        if (!jsonStr) {
          // Workers: Buffer no siempre; fallback manual
          var b64 = body;
          var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
          var str = '';
          for (var bi = 0; bi < b64.length; bi += 4) {
            var e1 = chars.indexOf(b64.charAt(bi));
            var e2 = chars.indexOf(b64.charAt(bi + 1));
            var e3 = chars.indexOf(b64.charAt(bi + 2));
            var e4 = chars.indexOf(b64.charAt(bi + 3));
            var n1 = (e1 << 2) | (e2 >> 4);
            var n2 = ((e2 & 15) << 4) | (e3 >> 2);
            var n3 = ((e3 & 3) << 6) | e4;
            str += String.fromCharCode(n1);
            if (e3 !== 64 && b64.charAt(bi + 2) !== '=') str += String.fromCharCode(n2);
            if (e4 !== 64 && b64.charAt(bi + 3) !== '=') str += String.fromCharCode(n3);
          }
          jsonStr = str;
        }
        var payload = JSON.parse(jsonStr);
        var aos = [].concat(payload.ao || [], payload.pm || []);
        for (var ai = 0; ai < aos.length; ai++) {
          var a = String(aos[ai] || '');
          if (a.indexOf('http') === 0) referers.push(a.replace(/\/?$/, '/') );
        }
        if (payload.origin && String(payload.origin).indexOf('http') === 0) {
          referers.push(String(payload.origin).replace(/\/?$/, '/'));
        }
      } catch (eCf) {}
    }
  } catch (eU) {}
  referers.push('https://vimeos.net/');
  // dedupe
  var seenRef = Object.create(null);
  var refs = [];
  for (var ri = 0; ri < referers.length; ri++) {
    var rf = referers[ri];
    if (!rf || seenRef[rf]) continue;
    seenRef[rf] = true;
    refs.push(rf);
  }

  var html = '';
  var usedReferer = refs[0] || 'https://vimeos.net/';
  for (var rj = 0; rj < refs.length; rj++) {
    var headersTry = {
      'User-Agent': HEADERS['User-Agent'],
      'Referer': refs[rj],
      'Origin': refs[rj].replace(/\/$/, ''),
      'Accept': HEADERS['Accept'] || 'text/html,application/xhtml+xml'
    };
    try {
      var htmlTry = await fetchText(embedUrl, headersTry, 12000);
      if (htmlTry && (
        htmlTry.indexOf('m3u8') !== -1 ||
        htmlTry.indexOf('VIDAPI_CF_STREAM_RESPONSE') !== -1 ||
        htmlTry.indexOf('eval(function(p,a,c,k,e,d)') !== -1 ||
        htmlTry.length > 5000
      )) {
        html = htmlTry;
        usedReferer = refs[rj];
        break;
      }
      if (!html || htmlTry.length > html.length) {
        html = htmlTry || html;
        usedReferer = refs[rj];
      }
    } catch (eFetch) {}
  }
  if (!html) throw new Error('No se pudo cargar el embed vimeos');

  // Vimeos nuevo (2026): challenge POST (pg_challenge / pg_credential) antes del player
  // El CDN exige header X-XVS-Playback = pg_credential (sin él → 403)
  var xvsPlayback = '';
  if (html && /pg_challenge|pg_credential|name=["']op["']\s+value=["']embed["']/i.test(html)) {
    try {
      var formData = {};
      var reIn = /<input[^>]*>/gi;
      var im;
      while ((im = reIn.exec(html)) !== null) {
        var tag = im[0];
        var nm = tag.match(/name=["']([^"']+)["']/i);
        var vl = tag.match(/value=["']([^"']*)["']/i);
        if (nm) formData[nm[1]] = vl ? vl[1] : '';
      }
      if (formData.pg_credential) xvsPlayback = String(formData.pg_credential);
      if (formData.pg_challenge || formData.file_code || formData.pg_credential) {
        var actionUrl = embedUrl;
        var mAct = html.match(/<form[^>]*\baction=["']([^"']+)["']/i);
        if (mAct) {
          try { actionUrl = new URL(mAct[1], embedUrl).toString(); } catch (eA) {}
        }
        var bodyParts = [];
        for (var fk in formData) {
          if (Object.prototype.hasOwnProperty.call(formData, fk)) {
            bodyParts.push(encodeURIComponent(fk) + '=' + encodeURIComponent(String(formData[fk])));
          }
        }
        var postRes = await fetch(actionUrl, {
          method: 'POST',
          headers: {
            'User-Agent': (typeof HEADERS !== 'undefined' && HEADERS['User-Agent'])
              ? HEADERS['User-Agent']
              : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Referer': embedUrl,
            'Origin': 'https://vimeos.net',
            'Content-Type': 'application/x-www-form-urlencoded',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
          },
          body: bodyParts.join('&'),
          redirect: 'follow'
        });
        if (postRes && postRes.ok) {
          var htmlPost = await postRes.text();
          if (htmlPost && (htmlPost.indexOf('m3u8') !== -1 || htmlPost.length > 3000 || /jwplayer|eval\s*\(|p,a,c,k,e,d/i.test(htmlPost))) {
            html = htmlPost;
          }
        }
      }
    } catch (eCh) {
      /* si el challenge falla, seguir con el HTML del GET por si acaso */
    }
  }

  var urls = [];
  // Formato videoapi / pelisplustv: window.VIDAPI_CF_STREAM_RESPONSE
  var mCf = html.match(/VIDAPI_CF_STREAM_RESPONSE\s*=\s*(\{[\s\S]*?\});/);
  if (mCf) {
    try {
      var cfObj = JSON.parse(mCf[1]);
      var streams = (cfObj && cfObj.data && cfObj.data.stream_urls) || [];
      for (var si = 0; si < streams.length; si++) {
        if (streams[si]) urls.push(String(streams[si]));
      }
    } catch (eJson) {}
  }
  // m3u8 directo en HTML
  if (!urls.length) {
    var m3direct = html.match(/https?:\/\/[^"'\s<>]+\.m3u8(?:\?[^"'\s<>]*)?/gi) || [];
    urls = m3direct.filter(function (u, i, a) { return a.indexOf(u) === i; });
  }
  // Packer clásico (embeds vimeos viejos)
  if (!urls.length) {
    try {
      var decoded = unpackPacker(html);
      urls = findStreamUrlsInDecoded(decoded);
      if (!urls.length) {
        var m3 = decoded.match(/https?:\/\/[^"'\s<>]+\.m3u8(?:\?[^"'\s<>]*)?/gi) || [];
        urls = m3.filter(function (u, i, a) { return a.indexOf(u) === i; });
      }
    } catch (ePk) {}
  }
  if (!urls.length) throw new Error('No se encontró ninguna fuente HLS (vimeos)');

  var headers = {
    'User-Agent': HEADERS['User-Agent'],
    'Referer': usedReferer,
    'Accept': HEADERS['Accept']
  };
  var master = pickMasterUrl(urls);
  var playlist = '';
  var variants = [];
  // Intentar leer el master con varios referers (el CDN a veces 403 a IPs de CF)
  var tryRefs = [usedReferer, 'https://vimeos.net/', 'https://www.vimeos.net/', 'https://vimeos.zip/'];
  for (var tr = 0; tr < tryRefs.length && !variants.length; tr++) {
    try {
      var hTry = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': '*/*',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        'Referer': tryRefs[tr],
        'Origin': (function () { try { return new URL(tryRefs[tr]).origin; } catch (e) { return 'https://vimeos.net'; } })()
      };
      // Obligatorio: sin X-XVS-Playback el CDN responde 403
      if (xvsPlayback) hTry['X-XVS-Playback'] = xvsPlayback;
      playlist = await fetchText(master, hTry, 12000);
      if (playlist && playlist.indexOf('#EXTM3U') !== -1) {
        variants = parseHlsVariants(playlist, master);
        if (variants.length || playlist.indexOf('#EXT-X-MEDIA') !== -1) usedReferer = tryRefs[tr];
        if (variants.length) break;
      }
    } catch (ePl) { playlist = ''; }
  }

  // Si CF bloquea el CDN aunque haya X-XVS-Playback, intentar vía PROXY_BASE
  if ((!playlist || playlist.indexOf('#EXTM3U') === -1) && master && xvsPlayback && __PROXY_BASE__) {
    try {
      var viaProxy = proxyUrlFor(String(__PROXY_BASE__).replace(/\/$/, '') || origin, master, 'https://vimeos.net/') +
        '&xvs=' + encodeURIComponent(xvsPlayback);
      // proxyUrlFor ya antepone base; si base es PROXY_BASE ok
      viaProxy = String(__PROXY_BASE__).replace(/\/$/, '') + '/proxy?url=' + encodeURIComponent(master) +
        '&ref=' + encodeURIComponent('https://vimeos.net/') +
        '&xvs=' + encodeURIComponent(xvsPlayback);
      playlist = await fetchText(viaProxy, {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': '*/*'
      }, 20000);
      if (playlist && playlist.indexOf('#EXTM3U') !== -1) {
        variants = parseHlsVariants(playlist, master);
      }
    } catch (ePx) { /* ignore */ }
  }

  // Audios / idiomas del master (EXT-X-MEDIA)
  var audios = [];
  if (playlist && playlist.indexOf('#EXT-X-MEDIA') !== -1) {
    var reAud = /#EXT-X-MEDIA:([^\n]+)/gi;
    var ma;
    while ((ma = reAud.exec(playlist)) !== null) {
      var line = ma[1] || '';
      if (!/TYPE=AUDIO/i.test(line)) continue;
      var nameA = (line.match(/NAME="([^"]+)"/i) || [])[1] || '';
      var langA = (line.match(/LANGUAGE="([^"]+)"/i) || [])[1] || '';
      var uriA = (line.match(/URI="([^"]+)"/i) || [])[1] || '';
      if (uriA && uriA.indexOf('http') !== 0) {
        try { uriA = new URL(uriA, master).toString(); } catch (eU) {}
      }
      audios.push({ name: nameA, language: langA, url: uriA || null });
    }
  }

  var selected = selectVariant(variants, 720);
  // Mantener el MASTER: dentro van calidades + idiomas (no partir a una sola variante)
  var finalUrl = master;
  var quality = selected && selected.height ? selected.height + 'p' : (variants.length ? 'auto' : null);
  var resolution = selected && selected.height ? (selected.width + 'x' + selected.height) : null;
  var qualities = [];
  for (var qi = 0; qi < variants.length; qi++) {
    var vv = variants[qi];
    qualities.push({
      quality: vv.height ? (vv.height + 'p') : 'auto',
      resolution: vv.height ? (vv.width + 'x' + vv.height) : null,
      bandwidth: vv.bandwidth || null,
      url: vv.url
    });
  }

  var out = {
    success: true,
    provider: 'vimeos',
    source: embedUrl,
    type: 'hls',
    quality: quality,
    resolution: resolution,
    url: finalUrl,
    master: master,
    all_sources: urls,
    variants: variants,
    qualities: qualities,
    audios: audios,
    referer: usedReferer
  };
  // Headers obligatorios para el cliente nativo / ffmpeg / proxy
  out.headers = {
    'Referer': 'https://vimeos.net/',
    'Origin': 'https://vimeos.net'
  };
  if (xvsPlayback) {
    out.headers['X-XVS-Playback'] = xvsPlayback;
    out.xvs_playback = xvsPlayback;
  }
  out.referer = 'https://vimeos.net/';
  if (origin) {
    var ref = 'https://vimeos.net/';
    // Incluir xvs en la query del proxy para que handleProxy lo reenvíe
    var proxyExtra = xvsPlayback ? ('&xvs=' + encodeURIComponent(xvsPlayback)) : '';
    out.proxy_url = proxyUrlFor(origin, finalUrl, ref) + proxyExtra;
    out.proxy_master = proxyUrlFor(origin, master, ref) + proxyExtra;
    // Con PROXY_BASE (Vercel) el proxy suele funcionar; sin él CF → 403
    out.proxy_base_set = !!__PROXY_BASE__;
    out.proxy_base_value = __PROXY_BASE__ ? String(__PROXY_BASE__).slice(0, 120) : null;
    if (__PROXY_BASE__) {
      out.play_url = out.proxy_url;
      out.proxy_host = 'external';
      out.proxy_may_fail = false;
      out.note = 'Proxy HLS vía PROXY_BASE.';
    } else {
      out.play_url = finalUrl;
      out.play_url_proxy = out.proxy_url;
      out.proxy_may_fail = true;
      out.note = 'Sin PROXY_BASE: añade Variable PROXY_BASE=https://tu-app.onrender.com en Settings del Worker y vuelve a desplegar.';
    }
  }
  cacheSet(cacheKey, out);
  return out;
}

function extractStreamwishId(url) {
  var m = String(url).match(/\/(?:e|f)\/([a-zA-Z0-9]+)/);
  if (m) return m[1];
  return String(url).replace(/\/$/, '').split('/').pop().split('?')[0];
}

function streamwishCandidateUrls(original) {
  var vid = extractStreamwishId(original);
  var out = [original];
  for (var i = 0; i < STREAMWISH_MIRRORS.length; i++) {
    var h = STREAMWISH_MIRRORS[i];
    var a = 'https://' + h + '/e/' + vid;
    var b = 'https://' + h + '/' + vid;
    if (out.indexOf(a) === -1) out.push(a);
    if (out.indexOf(b) === -1) out.push(b);
  }
  return out;
}

async function fetchStreamwishHtml(url) {
  var candidates = streamwishCandidateUrls(url);
  var lastErr = null;
  for (var i = 0; i < candidates.length; i++) {
    var u = candidates[i];
    var host = 'streamwish.to';
    try { host = new URL(u).hostname || host; } catch (e) {}
    var headers = {
      'User-Agent': HEADERS['User-Agent'],
      'Accept': HEADERS['Accept'],
      'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
      'Referer': 'https://' + host + '/',
      'Origin': 'https://' + host
    };
    try {
      var res = await fetchWithTimeout(u, { headers: headers, redirect: 'follow' }, 12000);
      var text = await res.text();
      if (res.ok && text.length > 800 && text.indexOf('eval(function(p,a,c,k,e,d)') !== -1) {
        return { html: text, used: u, host: host };
      }
      lastErr = 'HTTP ' + res.status + ' en ' + u + ' (len=' + text.length + ')';
    } catch (e) {
      lastErr = u + ': ' + (e.message || e);
    }
  }
  throw new Error(lastErr || 'No se pudo descargar el embed Streamwish');
}

async function resolveStreamwishEmbed(embedUrl, origin) {
  var cacheKey = 'sw:' + embedUrl;
  var cached = cacheGet(cacheKey);
  if (cached) {
    if (origin && cached.url) {
      cached = Object.assign({}, cached);
      var refC = 'https://hglink.to/';
      try {
        if (embedUrl) refC = new URL(embedUrl).origin + '/';
      } catch (eC) {}
      cached.proxy_url = (typeof proxyUrlFor === 'function')
        ? proxyUrlFor(origin, cached.url, refC)
        : (origin + '/proxy?url=' + encodeURIComponent(cached.url) + '&ref=' + encodeURIComponent(refC));
      if (cached.master) {
        cached.proxy_master = (typeof proxyUrlFor === 'function')
          ? proxyUrlFor(origin, cached.master, refC)
          : cached.proxy_url;
      }
      cached.play_url = cached.proxy_url;
      cached.headers = { Referer: refC, Origin: refC.replace(/\/$/, '') };;
    }
    return cached;
  }

  var got = await fetchStreamwishHtml(embedUrl);
  var decoded = unpackPacker(got.html);
  var urls = findStreamUrlsInDecoded(decoded);
  if (!urls.length) throw new Error('No se encontró ninguna fuente HLS en el packer (streamwish)');
  var master = pickMasterUrl(urls);
  var headers = {
    'User-Agent': HEADERS['User-Agent'],
    'Referer': 'https://' + got.host + '/',
    'Origin': 'https://' + got.host,
    'Accept': '*/*'
  };
  var variants = [];
  var finalUrl = master;
  var quality = null;
  var resolution = null;
  try {
    var playlist = await fetchText(master, headers, 10000);
    if (playlist.indexOf('#EXTM3U') !== -1) {
      variants = parseHlsVariants(playlist, master);
      var selected = selectVariant(variants, 720);
      if (selected) {
        finalUrl = selected.url;
        quality = selected.height ? selected.height + 'p' : null;
        resolution = selected.height ? (selected.width + 'x' + selected.height) : null;
      }
    }
  } catch (e) {}

  var out = {
    success: true,
    provider: 'streamwish',
    source: embedUrl,
    resolved_embed: got.used,
    type: 'hls',
    quality: quality,
    resolution: resolution,
    // Preferir siempre el master.m3u8 firmado del CDN (como el extractor Python)
    url: master,
    master: master,
    play_url: finalUrl,
    all_sources: urls,
    variants: variants
  };
  if (origin) {
    var refSw = 'https://' + (got.host || 'hglink.to') + '/';
    try {
      if (embedUrl) refSw = new URL(embedUrl).origin + '/';
    } catch (eR) {}
    out.proxy_url = (typeof proxyUrlFor === 'function')
      ? proxyUrlFor(origin, master, refSw)
      : (origin + '/proxy?url=' + encodeURIComponent(master) + '&ref=' + encodeURIComponent(refSw));
    out.proxy_master = out.proxy_url;
    out.play_url = out.proxy_url;
    out.headers = { Referer: refSw, Origin: refSw.replace(/\/$/, '') };;
  }
  cacheSet(cacheKey, out);
  return out;
}

/** AES helpers for VidHigh / Morencius tracking API (same crypto as player JS). */
function vidhighHexFromCodePoints(chars) {
  var e = '';
  for (var i = 0; i < chars.length; i++) {
    e += chars[i].codePointAt(0).toString(16);
  }
  return e;
}
function vidhighGenerateKey() {
  var keyChars = ['𝕊', '𝔼', '𝕮', '𝚁', '𝔼', '𝚃', '𝓚', '𝓔', '𝓨', '𝟙', '𝟚', '𝟛'];
  var e = vidhighHexFromCodePoints(keyChars);
  var day = Math.floor(Date.now() / 864e5);
  e += day.toString(16);
  return e.slice(0, 32).padEnd(32, '0');
}
function vidhighGenerateIV(host) {
  var saltChars = ['🔐', '🗝️', '🔑', '🚪', '🛡️', '⚡'];
  var n = vidhighHexFromCodePoints(saltChars);
  if (host) {
    var bytes = new TextEncoder().encode(String(host));
    for (var i = 0; i < bytes.length; i++) {
      n += bytes[i].toString(16).padStart(2, '0');
    }
  }
  return n.length > 32 ? n.slice(0, 32) : n.padEnd(32, '0');
}
function vidhighHexToBytes(hex) {
  var out = new Uint8Array(hex.length / 2);
  for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
function vidhighBytesToHex(buf) {
  var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  var s = '';
  for (var i = 0; i < u8.length; i++) s += u8[i].toString(16).padStart(2, '0');
  return s;
}
async function vidhighAesEncrypt(text, host) {
  var keyHex = vidhighGenerateKey();
  var ivHex = vidhighGenerateIV(host);
  var key = await crypto.subtle.importKey('raw', vidhighHexToBytes(keyHex), { name: 'AES-CBC' }, false, ['encrypt']);
  var ct = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: vidhighHexToBytes(ivHex) }, key, new TextEncoder().encode(text));
  return vidhighBytesToHex(ct);
}
async function vidhighAesDecrypt(hexCt, host) {
  var keyHex = vidhighGenerateKey();
  var ivHex = vidhighGenerateIV(host);
  var key = await crypto.subtle.importKey('raw', vidhighHexToBytes(keyHex), { name: 'AES-CBC' }, false, ['decrypt']);
  var pt = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: vidhighHexToBytes(ivHex) }, key, vidhighHexToBytes(hexCt));
  return new TextDecoder().decode(pt);
}

/**
 * Morencius / VidHigh: embed → redirect a vidhigh-player.com/{slug}
 * → AES encrypt slug → GET /api/stream/tracking?c=... → header x-tracking (HLS).
 */
async function resolveMorenciusVidhigh(embedUrl, origin) {
  var headersNav = {
    'User-Agent': HEADERS['User-Agent'],
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8',
    Referer: 'https://morencius.com/',
    'Upgrade-Insecure-Requests': '1'
  };
  var res = await fetchWithTimeout(embedUrl, { headers: headersNav, redirect: 'follow' }, 15000);
  var finalUrl = res.url || embedUrl;
  var html = await res.text();

  var host = 'vidhigh-player.com';
  var slug = '';
  try {
    var uFinal = new URL(finalUrl);
    host = uFinal.hostname || host;
    slug = uFinal.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
  } catch (e0) {}
  if (!slug || /embed/i.test(slug)) {
    var mSlug = String(html || '').match(/vidhigh-(?:player|embed|stream)\.com\/([A-Za-z0-9_-]{6,})/i);
    if (mSlug) {
      slug = mSlug[1];
      host = (String(html).match(/(vidhigh-(?:player|embed|stream)\.com)/i) || [])[1] || host;
    }
  }
  if (!slug) {
    slug = extractIdGeneric(embedUrl, [
      /\/embed\/([A-Za-z0-9_-]+)/i,
      /\/(?:e|v|f)\/([A-Za-z0-9_-]+)/i,
      /\/([A-Za-z0-9_-]{8,})(?:\.html)?(?:\?|$)/
    ]);
  }
  if (!slug) throw new Error('Morencius/VidHigh: no se obtuvo slug del player');

  var hostsTry = [host, 'vidhigh-player.com', 'vidhigh-embed.com', 'vidhigh-stream.com'];
  var mAh = String(html || '').match(/__PRV_AH\s*=\s*(\{[\s\S]*?\})\s*;/);
  if (mAh) {
    try {
      var ah = JSON.parse(mAh[1].replace(/(\w+):/g, '"$1":').replace(/'/g, '"'));
      if (ah && Array.isArray(ah.h)) {
        for (var hi = 0; hi < ah.h.length; hi++) {
          if (hostsTry.indexOf(ah.h[hi]) === -1) hostsTry.unshift(ah.h[hi]);
        }
      }
    } catch (eAh) {}
  }
  var seenH = Object.create(null);
  hostsTry = hostsTry.filter(function (h) {
    if (!h || seenH[h]) return false;
    seenH[h] = 1;
    return true;
  });

  var streamObj = null;
  var usedHost = host;
  var lastErr = null;
  for (var hi2 = 0; hi2 < hostsTry.length; hi2++) {
    usedHost = hostsTry[hi2];
    try {
      try {
        await fetchWithTimeout('https://' + usedHost + '/' + slug, {
          headers: Object.assign({}, headersNav, {
            Referer: embedUrl,
            Origin: 'https://' + usedHost
          }),
          redirect: 'follow'
        }, 12000).then(function (r) { return r.text(); }).catch(function () {});
      } catch (eWarm) {}

      var token = await vidhighAesEncrypt(slug, usedHost);
      var trackUrl =
        'https://' + usedHost + '/api/stream/tracking?c=' + encodeURIComponent(token) + '&transport=body';
      var tr = await fetchWithTimeout(trackUrl, {
        headers: {
          'User-Agent': HEADERS['User-Agent'],
          Accept: 'application/json, text/plain, */*',
          Referer: 'https://' + usedHost + '/' + slug,
          Origin: 'https://' + usedHost
        },
        redirect: 'follow'
      }, 15000);
      var xTrack = tr.headers.get('x-tracking') || tr.headers.get('X-Tracking');
      if (!xTrack && tr.ok) {
        try {
          var j = await tr.json();
          if (j && j.tracking) xTrack = j.tracking;
        } catch (eJ) {}
      }
      if (!xTrack) {
        lastErr = 'sin x-tracking (HTTP ' + tr.status + ') en ' + usedHost;
        continue;
      }
      var plain = await vidhighAesDecrypt(String(xTrack).trim(), usedHost);
      var parsed = JSON.parse(plain);
      streamObj = (parsed && parsed.stream) ? parsed.stream : parsed;
      if (streamObj && (streamObj.hls || streamObj.tiktok || streamObj.tiktok_alt || streamObj.direct)) break;
      lastErr = 'tracking sin fuentes HLS en ' + usedHost;
      streamObj = null;
    } catch (eTry) {
      lastErr = eTry.message || String(eTry);
    }
  }
  if (!streamObj) throw new Error('Morencius/VidHigh: ' + (lastErr || 'no stream'));

  var urls = [];
  ['hls', 'tiktok', 'tiktok_alt', 'direct'].forEach(function (k) {
    if (streamObj[k] && urls.indexOf(streamObj[k]) === -1) urls.push(streamObj[k]);
  });
  if (!urls.length) throw new Error('Morencius/VidHigh: tracking OK pero sin URLs');

  function scoreMh(u) {
    var s = 0;
    var su = String(u);
    if (/\.m3u8(\?|$)/i.test(su) || /master\.txt/i.test(su)) s += 100;
    if (/\/play\//i.test(su) && !/play-tt/i.test(su)) s += 40;
    if (/westlight|s3\./i.test(su)) s += 30;
    if (/tiktok|play-tt/i.test(su)) s += 10;
    if (/agithethe|ads?/i.test(su)) s -= 100;
    return s;
  }
  urls.sort(function (a, b) { return scoreMh(b) - scoreMh(a); });
  var master = urls[0];
  var refVh = 'https://' + usedHost + '/';
  var out = {
    success: true,
    provider: 'morencius',
    source: embedUrl,
    resolved_embed: 'https://' + usedHost + '/' + slug,
    type: 'hls',
    url: master,
    master: master,
    all_sources: urls,
    headers: {
      Referer: refVh,
      Origin: 'https://' + usedHost,
      'User-Agent': HEADERS['User-Agent']
    }
  };
  if (origin && master) {
    out.proxy_url = (typeof proxyUrlFor === 'function')
      ? proxyUrlFor(origin, master, refVh)
      : (origin + '/proxy?url=' + encodeURIComponent(master) + '&ref=' + encodeURIComponent(refVh));
    out.proxy_master = out.proxy_url;
    out.play_url = out.proxy_url;
  }
  return out;
}

async function resolveVidhideEmbed(embedUrl, origin) {
  // Morencius / VidHigh: API tracking cifrada (no packer en HTML)
  if (/morencius|moricios|dramiyos|vidhigh-(?:player|embed|stream)/i.test(String(embedUrl || ''))) {
    return await resolveMorenciusVidhigh(embedUrl, origin);
  }

  // Vidhide clásico (packer) — sin mirrors morencius (fallan 530)
  var mirrorsClassic = VIDHIDE_MIRRORS.filter(function (h) {
    return !/morencius|moricios|dramiyos|vidhigh/i.test(h);
  });
  var got;
  try {
    got = await fetchEmbedHtmlCandidates(
      embedUrl,
      mirrorsClassic,
      ['/v/{id}', '/f/{id}', '/e/{id}', '/embed/{id}', '/embed-{id}.html'],
      'https://vidhidepro.com/'
    );
  } catch (eFetch) {
    try {
      var res0 = await fetchWithTimeout(embedUrl, {
        headers: {
          'User-Agent': HEADERS['User-Agent'],
          Accept: HEADERS['Accept'],
          Referer: 'https://vidhidepro.com/'
        },
        redirect: 'follow'
      }, 12000);
      var html0 = await res0.text();
      if (res0.ok && html0 && html0.length > 400) {
        got = { html: html0, used: res0.url || embedUrl, host: (new URL(res0.url || embedUrl)).hostname };
      } else {
        throw eFetch;
      }
    } catch (e0) {
      throw eFetch;
    }
  }
  var urls = [];
  try {
    var decoded = unpackPacker(got.html);
    urls = extractLinksFromDecoded(decoded);
  } catch (e) {
    urls = extractDirectFromHtml(got.html);
  }
  if (!urls.length) urls = extractDirectFromHtml(got.html);
  for (var i = 0; i < urls.length; i++) {
    if (urls[i].indexOf('http') !== 0) {
      try { urls[i] = new URL(urls[i], got.used).toString(); } catch (e2) {}
    }
  }
  urls = urls.filter(function (u) { return /\.m3u8|master\.txt|\.mp4/i.test(u); });
  if (!urls.length) throw new Error('Vidhide: no se encontró HLS');
  var master = pickMasterUrl(urls);
  var out = {
    success: true,
    provider: 'vidhide',
    source: embedUrl,
    resolved_embed: got.used,
    type: 'hls',
    url: master,
    master: master,
    all_sources: urls
  };
  var refVh = 'https://vidhidepro.com/';
  try {
    if (got.used) refVh = new URL(got.used).origin + '/';
    else if (embedUrl) refVh = new URL(embedUrl).origin + '/';
  } catch (eV) {}
  out.headers = { Referer: refVh, Origin: refVh.replace(/\/$/, ''), 'User-Agent': HEADERS['User-Agent'] };
  if (origin && master) {
    out.proxy_url = (typeof proxyUrlFor === 'function')
      ? proxyUrlFor(origin, master, refVh)
      : (origin + '/proxy?url=' + encodeURIComponent(master) + '&ref=' + encodeURIComponent(refVh));
    out.proxy_master = out.proxy_url;
    out.play_url = out.proxy_url;
  }
  return out;
}

async function resolveGoodstreamEmbed(embedUrl, origin) {
  var headers = {
    'User-Agent': HEADERS['User-Agent'],
    'Referer': 'https://goodstream.one/',
    'Accept': HEADERS['Accept']
  };
  var id = extractIdGeneric(embedUrl, [/embed-([a-zA-Z0-9]+)/, /\/([a-zA-Z0-9]{8,})(?:\.html)?(?:\?|$)/]);
  var candidates = [embedUrl];
  if (id) {
    candidates.push('https://goodstream.one/embed-' + id + '.html');
    candidates.push('https://goodstream.one/' + id);
  }
  var html = null, used = embedUrl;
  var lastErr = null;
  for (var i = 0; i < candidates.length; i++) {
    try {
      var res = await fetchWithTimeout(candidates[i], { headers: headers, redirect: 'follow' }, 12000);
      var t = await res.text();
      if (res.ok && t.length > 400) {
        html = t; used = candidates[i];
        if (/\.m3u8|sources|jwplayer/.test(t)) break;
      }
      lastErr = 'HTTP ' + res.status;
    } catch (e) { lastErr = e.message || e; }
  }
  if (!html) throw new Error('Goodstream: ' + (lastErr || 'sin HTML'));
  var urls = extractDirectFromHtml(html);
  try {
    if (html.indexOf('eval(function(p,a,c,k,e,d)') !== -1) {
      var decoded = unpackPacker(html);
      var more = extractLinksFromDecoded(decoded);
      for (var j = 0; j < more.length; j++) if (urls.indexOf(more[j]) === -1) urls.push(more[j]);
    }
  } catch (e2) {}
  urls = urls.filter(function (u) { return /\.m3u8|\.mp4/i.test(u); });
  if (!urls.length) throw new Error('Goodstream: no se encontró stream');
  var master = pickMasterUrl(urls);
  var out = {
    success: true,
    provider: 'goodstream',
    source: embedUrl,
    resolved_embed: used,
    type: 'hls',
    url: master,
    master: master,
    all_sources: urls
  };
  if (origin) {
    out.proxy_url = origin + '/proxy?url=' + encodeURIComponent(master) + '&ref=' + encodeURIComponent(used);
  }
  return out;
}

async function resolveVoeEmbed(embedUrl, origin) {
  var got;
  try {
    got = await fetchEmbedHtmlCandidates(
      embedUrl,
      VOE_MIRRORS,
      ['/e/{id}', '/{id}'],
      'https://voe.sx/'
    );
  } catch (e) {
    throw new Error('Voe: bloqueado o no accesible desde el worker (' + (e.message || e) + '). Prueba otro mirror o más tarde.');
  }
  var urls = extractDirectFromHtml(got.html);
  try {
    if (got.html.indexOf('eval(function(p,a,c,k,e,d)') !== -1) {
      var decoded = unpackPacker(got.html);
      var more = extractLinksFromDecoded(decoded);
      for (var i = 0; i < more.length; i++) if (urls.indexOf(more[i]) === -1) urls.push(more[i]);
    }
  } catch (e2) {}
  var b64 = got.html.match(/var\s+sources\s*=\s*JSON\.parse\(atob\(["']([A-Za-z0-9+/=]+)["']\)\)/);
  if (b64) {
    try {
      var jsonStr = atob(b64[1]);
      var obj = JSON.parse(jsonStr);
      var walk = function (o) {
        if (!o) return;
        if (typeof o === 'string' && /^https?:/.test(o)) {
          if (urls.indexOf(o) === -1) urls.push(o);
        } else if (Array.isArray(o)) o.forEach(walk);
        else if (typeof o === 'object') Object.keys(o).forEach(function (k) { walk(o[k]); });
      };
      walk(obj);
    } catch (e3) {}
  }
  urls = urls.filter(function (u) { return /\.m3u8|\.mp4|hls/i.test(u); });
  if (!urls.length) throw new Error('Voe: HTML obtenido pero sin fuentes HLS (posible challenge JS)');
  var master = pickMasterUrl(urls);
  var out = {
    success: true,
    provider: 'voe',
    source: embedUrl,
    resolved_embed: got.used,
    type: 'hls',
    url: master,
    master: master,
    all_sources: urls
  };
  if (origin) {
    out.proxy_url = origin + '/proxy?url=' + encodeURIComponent(master) + '&ref=' + encodeURIComponent(got.used);
  }
  return out;
}

/**
 * Streamtape: NO usa .m3u8, el link final es un mp4 directo armado en dos
 * pedazos para dificultar el scraping: un <div id="...link" style="display:
 * none"> con la URL parcial (//tapecontent.net/get_video?...) y una línea
 * JS que hace getElementById('...link').innerHTML = "&token=XXXX...".
 */
async function resolveStreamtapeEmbed(embedUrl, origin) {
  var pageUrl = String(embedUrl || '').replace('/e/', '/v/');
  var res;
  try {
    res = await fetchWithTimeout(pageUrl, { headers: HEADERS, redirect: 'follow' }, 12000);
  } catch (e) {
    throw new Error('Streamtape: bloqueado o no accesible desde el worker (' + (e.message || e) + ').');
  }
  if (!res.ok) throw new Error('Streamtape: HTTP ' + res.status);
  var html = await res.text();

  var mToken = html.match(/document\.getElementById\(['"]([a-z0-9_]*link)['"]\)\.innerHTML\s*=\s*(.+?);/i);
  if (!mToken) throw new Error('Streamtape: no se encontró el bloque del token (posible cambio de HTML)');
  var tokenPart = mToken[2];
  var mTokenVal = tokenPart.match(/token=([^&'"]+)/i);
  if (!mTokenVal) throw new Error('Streamtape: token no encontrado dentro del bloque');
  var token = mTokenVal[1];

  var idBase = mToken[1];
  var mBase =
    html.match(/id\s*=\s*["']ideoooolink["'][^>]*>([^<]+)/i) ||
    html.match(new RegExp('id\\s*=\\s*["\']' + idBase.replace('norobot', 'ideooo') + '["\'][^>]*>([^<]+)', 'i')) ||
    html.match(/get_video\?[^"'<]+/i);
  if (!mBase) throw new Error('Streamtape: no se encontró la URL base del video');
  var basePart = (mBase[1] || mBase[0]).trim();
  if (basePart.charAt(0) !== '/') basePart = '/' + basePart.replace(/^\/+/, '');

  var direct = 'https:' + basePart + (basePart.indexOf('?') === -1 ? '?' : '&') + 'token=' + token;

  var out = {
    success: true,
    provider: 'streamtape',
    source: embedUrl,
    resolved_embed: pageUrl,
    type: 'mp4',
    url: direct,
    master: direct,
    all_sources: [direct]
  };
  if (origin) out.proxy_url = origin + '/proxy?url=' + encodeURIComponent(direct) + '&ref=' + encodeURIComponent(pageUrl);
  return out;
}

/** YourUpload: mp4 directo en el HTML del embed */
async function resolveYourUploadEmbed(embedUrl, origin) {
  var res;
  try {
    res = await fetchWithTimeout(embedUrl, {
      headers: Object.assign({}, HEADERS, { Referer: 'https://www.yourupload.com/' })
    }, 12000);
  } catch (e) {
    throw new Error('YourUpload: bloqueado o no accesible desde el worker (' + (e.message || e) + ').');
  }
  if (!res.ok) throw new Error('YourUpload: HTTP ' + res.status);
  var html = await res.text();
  var m =
    html.match(/file\s*:\s*["'](https?:\/\/[^"']+\.mp4[^"']*)["']/i) ||
    html.match(/(https?:\/\/vidcache\.net[^"'\s]+\.mp4)/i) ||
    html.match(/(https?:\/\/[^"'\s]+\/video\.mp4)/i);
  if (!m) throw new Error('YourUpload: no se encontró el MP4 (posible cambio de HTML)');
  var mp4 = m[1];
  var out = {
    success: true,
    provider: 'yourupload',
    source: embedUrl,
    resolved_embed: embedUrl,
    type: 'mp4',
    url: mp4,
    master: mp4,
    all_sources: [mp4]
  };
  if (origin) out.proxy_url = origin + '/proxy?url=' + encodeURIComponent(mp4) + '&ref=' + encodeURIComponent(embedUrl);
  return out;
}

/** MP4Upload: mp4 directo en el HTML del embed */
async function resolveMp4UploadEmbed(embedUrl, origin) {
  var res;
  try {
    res = await fetchWithTimeout(embedUrl, {
      headers: Object.assign({}, HEADERS, { Referer: 'https://www.mp4upload.com/' })
    }, 12000);
  } catch (e) {
    throw new Error('MP4Upload: bloqueado o no accesible desde el worker (' + (e.message || e) + ').');
  }
  if (!res.ok) throw new Error('MP4Upload: HTTP ' + res.status);
  var html = await res.text();
  var m =
    html.match(/player\.src\s*\(\s*\{[^}]*src\s*:\s*["'](https?:\/\/[^"']+)["']/i) ||
    html.match(/src\s*:\s*["'](https?:\/\/[^"']+video\.mp4[^"']*)["']/i) ||
    html.match(/(https?:\/\/[^"'\s]*mp4upload\.com[^"'\s]*\/video\.mp4)/i);
  if (!m) throw new Error('MP4Upload: no se encontró el MP4 (posible cambio de HTML)');
  var mp4 = m[1];
  var out = {
    success: true,
    provider: 'mp4upload',
    source: embedUrl,
    resolved_embed: embedUrl,
    type: 'mp4',
    url: mp4,
    master: mp4,
    all_sources: [mp4]
  };
  if (origin) out.proxy_url = origin + '/proxy?url=' + encodeURIComponent(mp4) + '&ref=' + encodeURIComponent(embedUrl);
  return out;
}

/** Ryderjet: HLS ofuscado con Packer (mismo patrón que Streamwish) */
async function resolveRyderjetEmbed(embedUrl, origin) {
  var res;
  try {
    res = await fetchWithTimeout(embedUrl, {
      headers: Object.assign({}, HEADERS, { Referer: 'https://ryderjet.com/' })
    }, 12000);
  } catch (e) {
    throw new Error('Ryderjet: bloqueado o no accesible desde el worker (' + (e.message || e) + ').');
  }
  if (!res.ok) throw new Error('Ryderjet: HTTP ' + res.status);
  var html = await res.text();
  var decoded;
  try {
    decoded = unpackPacker(html);
  } catch (e2) {
    throw new Error('Ryderjet: ' + (e2.message || 'no se pudo desempacar el Packer'));
  }
  var urls = findStreamUrlsInDecoded(decoded);
  urls = urls.filter(function (u) { return /\.m3u8|\.mp4|hls/i.test(u); });
  if (!urls.length) throw new Error('Ryderjet: HTML obtenido pero sin fuentes HLS');
  var master = pickMasterUrl(urls);
  var out = {
    success: true,
    provider: 'ryderjet',
    source: embedUrl,
    resolved_embed: embedUrl,
    type: 'hls',
    url: master,
    master: master,
    all_sources: urls
  };
  if (origin) out.proxy_url = origin + '/proxy?url=' + encodeURIComponent(master) + '&ref=' + encodeURIComponent(embedUrl);
  return out;
}

/**
 * Resuelve uqload / uqlink.php → m3u8 real + poster + duración
 * (misma lógica que el extractor Python: sin Referer en el embed final + unpack packer)
 */
async function resolveUqloadEmbed(embedUrl, origin) {
  var result = {
    success: false,
    provider: 'uqload',
    source: embedUrl,
    resolved_embed: null,
    type: 'hls',
    url: null,
    master: null,
    all_sources: [],
    poster: null,
    duration: null,
    blocked: false
  };

  try {
    var headersConRef = Object.assign({}, HEADERS, {
      'Referer': 'https://embed69.org/',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8'
    });
    var headersSinRef = Object.assign({}, HEADERS, {
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8'
    });
    // Importante: no mandar Referer al embed final de uqload
    try { delete headersSinRef['Referer']; } catch (eDel) {}

    // 1) Primer salto (uqlink.php o ya uqload)
    var r1 = await fetch(embedUrl, { headers: headersConRef, redirect: 'follow' });
    if (!r1.ok) throw new Error('HTTP ' + r1.status + ' en primer salto');
    var urlUqload = r1.url;
    var html1 = await r1.text();

    if (!/uqload\./i.test(urlUqload)) {
      var extraida = extraerDestinoUqload(html1, r1.url);
      if (extraida) urlUqload = extraida;
    }
    result.resolved_embed = urlUqload;

    // 2) Embed real de Uqload SIN Referer
    var r2 = await fetch(urlUqload, { headers: headersSinRef, redirect: 'follow' });
    if (!r2.ok) throw new Error('HTTP ' + r2.status + ' en embed uqload');
    var html = await r2.text();
    result.resolved_embed = r2.url;

    if (/Video embed restricted for this domain/i.test(html)) {
      result.blocked = true;
      throw new Error('Uqload bloqueado por Referer/dominio');
    }

    // 3) Desempaquetar packer si existe
    var candidato = html;
    try {
      var desemp = unpackPacker(html);
      if (desemp && desemp.length > 50) candidato = desemp;
    } catch (ePack) { /* sin packer → HTML crudo */ }
    candidato = candidato.replace(/\\\//g, '/');

    // 4) Extraer streams
    var streams = extraerStreamsUqload(candidato, r2.url);
    if (streams.master) {
      result.master = streams.master;
      result.url = streams.master;
    }
    if (streams.all && streams.all.length) {
      result.all_sources = streams.all;
      if (!result.url) result.url = streams.all[0];
    }

    // Poster
    var mImg = candidato.match(/image\s*:\s*["']([^"']+)["']/i);
    if (mImg) {
      try { result.poster = new URL(mImg[1], r2.url).href; }
      catch (e) { result.poster = mImg[1]; }
    }

    // Duración
    var mDur = candidato.match(/duration\s*:\s*["']?(\d+(?:\.\d+)?)["']?/i);
    if (mDur) result.duration = parseFloat(mDur[1]);

    if (!result.url) throw new Error('No se encontraron streams m3u8/mp4 en uqload');

    result.success = true;
    if (origin && result.url) {
      result.proxy_url = origin + '/proxy?url=' + encodeURIComponent(result.url);
    }
  } catch (err) {
    result.error = err.message || String(err);
  }
  return result;
}

function extraerDestinoUqload(texto, baseUrl) {
  var limpio = String(texto || '').replace(/\\\//g, '/');
  var patrones = [
    /https?:\/\/[^\s"'<>\\]*uqload\.[a-z]+\/embed-[^\s"'<>\\]+/i,
    /https?:\/\/[^\s"'<>\\]*uqload\.[a-z]+\/[^\s"'<>\\]+/i,
    /(?:window\.location(?:\.href)?|location\.href|location\.replace|location\.assign)\s*=\s*["']([^"']+)["']/i,
    /href=["'](https?:\/\/[^"']+)["']/i
  ];
  for (var i = 0; i < patrones.length; i++) {
    var m = limpio.match(patrones[i]);
    if (m) {
      var candidato = m[1] || m[0];
      try { return new URL(candidato.trim(), baseUrl).href; }
      catch (e) { return candidato.trim(); }
    }
  }
  return '';
}

function extraerStreamsUqload(textoJs, baseUrl) {
  var limpio = String(textoJs || '').replace(/\\\//g, '/');
  var all = [];

  // links = { hls4: "...", hls3: "...", ... }
  var mLinks = limpio.match(/links\s*=\s*(\{[\s\S]*?\})\s*[;,]/);
  if (mLinks) {
    var bloque = mLinks[1];
    ['hls4', 'hls3', 'hls2', 'hls1'].forEach(function (clave) {
      var re = new RegExp('["\']?' + clave + '["\']?\\s*:\\s*["\']([^"\']+)["\']', 'i');
      var mv = bloque.match(re);
      if (mv) {
        try {
          var abs = new URL(mv[1], baseUrl).href;
          if (all.indexOf(abs) === -1) all.push(abs);
        } catch (e) {}
      }
    });
  }

  // Cualquier .m3u8
  var reM3u8 = /https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/gi;
  var m;
  while ((m = reM3u8.exec(limpio)) !== null) {
    if (all.indexOf(m[0]) === -1) all.push(m[0]);
  }
  // Cualquier .mp4
  var reMp4 = /https?:\/\/[^\s"'<>\\]+\.mp4[^\s"'<>\\]*/gi;
  while ((m = reMp4.exec(limpio)) !== null) {
    if (all.indexOf(m[0]) === -1) all.push(m[0]);
  }

  // Preferir master.m3u8 limpio
  var master = null;
  for (var i = 0; i < all.length; i++) {
    if (/master\.m3u8/i.test(all[i]) && all[i].indexOf('urlset') === -1) {
      master = all[i];
      break;
    }
  }
  if (!master && all.length) master = all[0];

  return { master: master, all: all };
}

function detectarProviderEmbed(u) {
  u = String(u || '').toLowerCase();
  if (u.indexOf('vimeos') !== -1) return 'vimeos';
  if (u.indexOf('streamwish') !== -1 || u.indexOf('flaswish') !== -1 ||
      u.indexOf('strwish') !== -1 || u.indexOf('ahvsh') !== -1 ||
      u.indexOf('streamhg') !== -1 || u.indexOf('swhoi') !== -1 ||
      u.indexOf('streamwish.') !== -1) return 'streamwish';
  return '';
}

/** Providers con resolve HLS nativo (player sin iframe/ads): vimeos, streamwish, vidhide, voe, goodstream */
function detectarProviderEmbedFull(u) {
  u = String(u || '').toLowerCase();
  if (u.indexOf('vimeos') !== -1 || u.indexOf('player.vimeos') !== -1) return 'vimeos';
  // Streamwish mirrors
  if (u.indexOf('streamwish') !== -1 || u.indexOf('flaswish') !== -1 ||
      u.indexOf('strwish') !== -1 || u.indexOf('ahvsh') !== -1 || u.indexOf('streamhg') !== -1 ||
      u.indexOf('swhoi') !== -1 || u.indexOf('obeywish') !== -1 || u.indexOf('streamwish.') !== -1) {
    return 'streamwish';
  }
  // Vidhide / Filelions / Morencius / VidHigh mirrors
  if (u.indexOf('vidhide') !== -1 || u.indexOf('earnvids') !== -1 ||
      u.indexOf('callistanise') !== -1 || u.indexOf('smoothpre') !== -1 ||
      u.indexOf('filelions') !== -1 || u.indexOf('vidhidepre') !== -1 ||
      u.indexOf('vidhidepro') !== -1 || u.indexOf('vidhideplus') !== -1 ||
      u.indexOf('lulustream') !== -1 || u.indexOf('luluvdo') !== -1 ||
      u.indexOf('morencius') !== -1 || u.indexOf('moricios') !== -1 ||
      u.indexOf('dramiyos') !== -1 || u.indexOf('vidhigh') !== -1) {
    return 'vidhide';
  }
  // VOE mirrors
  if (u.indexOf('voe') !== -1 || u.indexOf('jilliandescribe') !== -1 ||
      u.indexOf('voe.sx') !== -1 || u.indexOf('voe-unblock') !== -1) {
    return 'voe';
  }
  if (u.indexOf('goodstream') !== -1) return 'goodstream';
  if (u.indexOf('streamtape') !== -1 || u.indexOf('stape.') !== -1 || u.indexOf('streamta.pe') !== -1) return 'streamtape';
  if (u.indexOf('yourupload.com') !== -1) return 'yourupload';
  if (u.indexOf('mp4upload.com') !== -1) return 'mp4upload';
  if (u.indexOf('ryderjet.com') !== -1) return 'ryderjet';
  // Uqload / uqlink (embed69)
  if (u.indexOf('uqload') !== -1 || u.indexOf('uqlink.php') !== -1) return 'uqload';
  return '';
}

function detectarProviderPorServidor(servidor) {
  var s = String(servidor || '').toLowerCase();
  if (!s) return '';
  if (s.indexOf('vimeos') !== -1) return 'vimeos';
  if (s.indexOf('streamwish') !== -1 || s.indexOf('wish') !== -1) return 'streamwish';
  if (s.indexOf('vidhide') !== -1 || s.indexOf('filelions') !== -1 ||
      s.indexOf('callistanise') !== -1 || s.indexOf('lulu') !== -1) return 'vidhide';
  if (s.indexOf('voe') !== -1) return 'voe';
  if (s.indexOf('goodstream') !== -1) return 'goodstream';
  if (s.indexOf('uqload') !== -1) return 'uqload';
  return '';
}

async function resolveByProvider(embedUrl, provider, origin) {
  provider = provider || detectarProviderEmbedFull(embedUrl);
  var cacheKey = 'rp:' + (provider || 'x') + ':' + String(embedUrl || '').slice(0, 300);
  var hit = cacheGet(cacheKey);
  if (hit) {
    hit = Object.assign({}, hit, { from_cache: true });
    if (origin && hit.url && !hit.proxy_url) {
      hit.proxy_url = origin + '/proxy?url=' + encodeURIComponent(hit.url);
    }
    return hit;
  }
  var resolved;
  if (provider === 'streamwish') resolved = await resolveStreamwishEmbed(embedUrl, origin);
  else if (provider === 'vidhide' || provider === 'morencius' || provider === 'moricios' || provider === 'vidhigh') resolved = await resolveVidhideEmbed(embedUrl, origin);
  else if (provider === 'goodstream') resolved = await resolveGoodstreamEmbed(embedUrl, origin);
  else if (provider === 'voe') resolved = await resolveVoeEmbed(embedUrl, origin);
  else if (provider === 'vimeos') resolved = await resolveVimeosEmbed(embedUrl, origin);
  else if (provider === 'streamtape') resolved = await resolveStreamtapeEmbed(embedUrl, origin);
  else if (provider === 'yourupload') resolved = await resolveYourUploadEmbed(embedUrl, origin);
  else if (provider === 'mp4upload') resolved = await resolveMp4UploadEmbed(embedUrl, origin);
  else if (provider === 'ryderjet') resolved = await resolveRyderjetEmbed(embedUrl, origin);
  else if (provider === 'uqload') resolved = await resolveUqloadEmbed(embedUrl, origin);
  else throw new Error('Provider no soportado: ' + (provider || 'desconocido'));
  if (resolved && (resolved.url || resolved.master)) {
    try { cacheSet(cacheKey, resolved); } catch (eC) {}
  }
  return resolved;
}

/** Respuesta rica unificada para /streamurl y /wish/streamurl etc. */
async function buildProviderRichResponse(embedUrl, origin, forceProvider) {
  var provider = forceProvider || detectarProviderEmbedFull(embedUrl) || 'streamwish';
  var base;
  try {
    base = await resolveByProvider(embedUrl, provider, null);
  } catch (err) {
    return {
      success: false,
      provider: provider,
      source: embedUrl,
      error: err.message || 'Error resolviendo'
    };
  }

  var referer = base.resolved_embed || embedUrl;
  var hlsList = (base.all_sources || []).slice();
  if (base.master && hlsList.indexOf(base.master) === -1) hlsList.unshift(base.master);
  if (base.url && hlsList.indexOf(base.url) === -1) hlsList.unshift(base.url);

  // Preferir .m3u8 firmado; master.txt suele abortar/403
  hlsList.sort(function (a, b) {
    function score(u) {
      var s = 0;
      var su = String(u);
      if (/\.m3u8(\?|$)/i.test(su)) s += 100;
      if (/master\.txt|\.txt(\?|$)/i.test(su)) s -= 50;
      if (/premilkyway/i.test(su)) s -= 20;
      if (/urlset/i.test(su) && su.indexOf(',') !== -1) s -= 10;
      return s;
    }
    return score(b) - score(a);
  });

  // Comprobar status en paralelo (máx 4)
  var hlsStatus = [];
  var activePlaylist = null;
  var activeMaster = null;
  var toCheck = hlsList.slice(0, 4);
  if (toCheck.length) {
    var checks = await Promise.all(toCheck.map(function (u) {
      return checkHlsStatus(u, referer).catch(function () {
        return { url: u, status: 'error', body: null };
      });
    }));
    // Si CF bloquea todo, probar mejor .m3u8 vía PROXY_BASE (Render)
    var anyActive = false;
    for (var cj = 0; cj < checks.length; cj++) {
      if (checks[cj].status === 'activo') anyActive = true;
    }
    if (!anyActive && typeof __PROXY_BASE__ === 'string' && __PROXY_BASE__) {
      for (var ri = 0; ri < checks.length; ri++) {
        var ru = checks[ri].url;
        if (!/\.m3u8(\?|$)/i.test(String(ru))) continue;
        try {
          var pUrl = proxyUrlFor(origin, ru, referer);
          var pr = await fetchWithTimeout(pUrl, {
            method: 'GET',
            headers: { 'User-Agent': HEADERS['User-Agent'], 'Accept': '*/*' },
            redirect: 'follow'
          }, 15000);
          var pb = '';
          try { pb = await pr.text(); } catch (eP) {}
          if (pr.ok && pb && pb.indexOf('#EXT') !== -1) {
            checks[ri] = { url: ru, status: 'activo (proxy)', body: pb };
            anyActive = true;
            break;
          }
          checks[ri].status = 'proxy ' + (pr.status || 'fail');
        } catch (eR) {
          checks[ri].status = 'proxy error: ' + (eR.message || eR);
        }
      }
    }
    for (var j = 0; j < checks.length; j++) {
      var st = checks[j];
      hlsStatus.push({ url: st.url, status: st.status });
      if (!activePlaylist && (st.status === 'activo' || st.status === 'activo (proxy)') && st.body && String(st.body).indexOf('#EXT') !== -1) {
        activePlaylist = st.body;
        activeMaster = st.url;
      }
    }
  }
  // Fallback: mejor .m3u8 (play irá por Render aunque CF dé 403)
  if (!activeMaster) {
    for (var fi = 0; fi < hlsList.length; fi++) {
      if (/\.m3u8(\?|$)/i.test(String(hlsList[fi]))) {
        activeMaster = hlsList[fi];
        break;
      }
    }
    if (!activeMaster) {
      for (var fj = 0; fj < hlsList.length; fj++) {
        if (!/master\.txt|\.txt(\?|$)/i.test(String(hlsList[fj]))) {
          activeMaster = hlsList[fj];
          break;
        }
      }
    }
    if (!activeMaster) activeMaster = base.master || base.url || (hlsList[0] || null);
  }

  var qualities = [];
  if (activePlaylist && activeMaster) {
    var variants = parseHlsVariants(activePlaylist, activeMaster);
    if (!variants.length) {
      qualities.push({
        quality: 'auto',
        resolution: null,
        bandwidth: null,
        url: activeMaster,
        proxy_url: proxyUrlFor(origin, activeMaster, referer)
      });
    } else {
      variants.sort(function (a, b) { return (a.height || 0) - (b.height || 0); });
      for (var k = 0; k < variants.length; k++) {
        var v = variants[k];
        qualities.push({
          quality: v.height ? (v.height + 'p (' + v.width + 'x' + v.height + ')') : 'auto',
          resolution: v.height ? (v.width + 'x' + v.height) : null,
          bandwidth: v.bandwidth || null,
          url: v.url,
          proxy_url: proxyUrlFor(origin, v.url, referer)
        });
      }
    }
  }

    // El embed vidhigh-embed ofrece variantes sin audio y master con audio.
  // Aplicar etiquetas y orden especial SOLO a ese host; no alterar otros providers.
  // Caso puntual: Morencius redirige internamente a Vidhigh; el host real está en resolved_embed.
  // No aplicar esta presentación a otros providers ni a otros embeds de Morencius.
  var isVidhighEmbed = /^(morencius|moricios)$/i.test(String(base.provider || provider || '')) &&
    /https?:\/\/(?:www\.)?vidhigh-embed\.com(?:[/:?#]|$)/i.test(String(base.resolved_embed || ''));

  // Mantener el comportamiento previo de master con audio para los mirrors compatibles.
  var isMorencius = /^(morencius|moricios|vidhigh|vidhide)$/i.test(
    String(base.provider || provider || '')
  );

  if (isMorencius) {
    var audioMaster = base.master || null;

    if (!audioMaster) {
      for (var am = 0; am < hlsList.length; am++) {
        if (/master\.txt(\?|$)/i.test(String(hlsList[am]))) {
          audioMaster = hlsList[am];
          break;
        }
      }
    }

    if (audioMaster && /master\.txt(\?|$)/i.test(String(audioMaster))) {
      // En este host las variantes individuales son las pistas sin audio.
      if (isVidhighEmbed) {
        for (var vi = 0; vi < qualities.length; vi++) {
          if (qualities[vi].url !== audioMaster && !/sin audio/i.test(String(qualities[vi].quality || ''))) {
            qualities[vi].quality = String(qualities[vi].quality || 'Calidad') + ' — Sin audio';
          }
        }
      }

      var alreadyAdded = qualities.some(function (item) {
        return item.url === audioMaster;
      });

      if (!alreadyAdded) {
        var audioOption = {
          quality: 'Auto (con audio)',
          resolution: null,
          bandwidth: null,
          url: audioMaster,
          proxy_url: proxyUrlFor(origin, audioMaster, referer)
        };
        // Solo vidhigh-embed: Auto primero. Los demás conservan el orden original.
        if (isVidhighEmbed) qualities.unshift(audioOption);
        else qualities.push(audioOption);
      } else if (isVidhighEmbed) {
        // Si ya existía, mover Auto al primer lugar sin duplicarlo.
        for (var ai = 0; ai < qualities.length; ai++) {
          if (qualities[ai].url === audioMaster) {
            var existingAudio = qualities.splice(ai, 1)[0];
            existingAudio.quality = 'Auto (con audio)';
            qualities.unshift(existingAudio);
            break;
          }
        }
      }
    }
  }
  
  var best = qualities.length ? qualities[qualities.length - 1] : null;
  for (var q = 0; q < qualities.length; q++) {
    if (String(qualities[q].quality).indexOf('720') !== -1) { best = qualities[q]; break; }
  }

//  var playTarget = best ? best.url : activeMaster;
 // var playProxy = best ? best.proxy_url : (activeMaster ? proxyUrlFor(origin, activeMaster, referer) : null);
  var isMorencius = /^(morencius|moricios)$/i.test(
  String(base.provider || provider || '')
  );
  var playTarget = isMorencius
    ? activeMaster
    : (best ? best.url : activeMaster);
  var playProxy = isMorencius
    ? (activeMaster ? proxyUrlFor(origin, activeMaster, referer) : null)
    : (best ? best.proxy_url : (activeMaster ? proxyUrlFor(origin, activeMaster, referer) : null));
  
  return {
    success: true,
    provider: base.provider || provider,
    source: embedUrl,
    resolved_embed: referer,
    type: 'hls',
    videos: { hls: hlsList, hls_status: hlsStatus },
    qualities: qualities,
    play_url: playProxy || playTarget,
    play_direct: playTarget,
    proxy_url: playProxy,
    url: playTarget,
    master: activeMaster || base.master,
    note: (activePlaylist ? 'HLS ok' : 'CDN bloquea desde CF; play_url usa proxy externo si PROXY_BASE está activo')
  };
}

async function buildStreamwishRichResponse(embedUrl, origin) {
  return buildProviderRichResponse(embedUrl, origin, 'streamwish');
}

function attachStreamUrl(origin, rep) {
  if (!rep || !rep.url) return rep;
  var s = String(rep.servidor || '').toLowerCase();
  var u = String(rep.url);
  // JKPlayer (jkanime): iframe directo, no resolve HLS
  if (rep.tipo === 'jkplayer' || /jkanime\.net\/jkplayer\//i.test(u) || s.indexOf('jkplayer') !== -1) {
    rep.provider = 'jkplayer';
    rep.tipo = 'jkplayer';
    rep.iframe = true;
    rep.no_ads = true;
    rep.link = u;
    // sin stream_url de resolve (el cliente debe usar iframe con url)
    delete rep.stream_url;
    delete rep.hls_resolve;
    return rep;
  }
  // Byse (AnimeAV1): SPA + token; solo iframe /e/{code}, sin resolve
  if (
    s.indexOf('byse') !== -1 ||
    /byse|n1mwq/i.test(u) ||
    rep.provider === 'byse'
  ) {
    try { u = normalizarUrlByse(u); rep.url = u; } catch (eB) {}
    rep.provider = 'byse';
    rep.servidor = 'byse';
    rep.server = 'byse';
    rep.name = 'Byse';
    rep.iframe = true;
    rep.tipo = 'reproductor';
    rep.link = u;
    delete rep.stream_url;
    delete rep.hls_resolve;
    return rep;
  }
  // Ya es HLS directo (m3u8 resuelto, p.ej. desde embed69)
  if (/\.m3u8(\?|$)/i.test(u) || /master\.txt(\?|$)/i.test(u)) {
    rep.tipo = rep.tipo || 'hls';
    delete rep.hls;
    delete rep.hls_resolve;
    delete rep.link;
    // Proxy con Referer del embed de origen: los m3u8 firmados (acek-cdn)
    // suelen estar ligados a IP; el proxy del Worker los puede servir.
    // Si la URL es del player (morencius.com/stream/...) el cliente puede usar `url` directo.
    var ref = rep.source_embed || rep.resolved_embed || '';
    var needsProxy = /acek-cdn|dramiyos|premilkyway|urlset|hls2\//i.test(u) || /[?&]t=/.test(u);
    if (needsProxy && origin) {
      // Como Hackstore/Vimeos: PROXY_BASE externo si existe (CF → 403 en acek-cdn)
      if (typeof proxyUrlFor === 'function') {
        var refAuto = ref;
        if (!refAuto) {
          if (/dramiyos|morencius|vidhide|acek/i.test(u)) refAuto = 'https://morencius.com/';
          else if (/premilkyway|hglink|streamwish|flaswish/i.test(u)) refAuto = 'https://hglink.to/';
          else if (/vimeos/i.test(u)) refAuto = 'https://vimeos.net/';
          else refAuto = 'https://morencius.com/';
        }
        rep.stream_url = proxyUrlFor(origin, u, refAuto);
      } else {
        rep.stream_url =
          origin +
          '/proxy?url=' +
          encodeURIComponent(u) +
          (ref ? '&ref=' + encodeURIComponent(ref) : '');
      }
    } else {
      delete rep.stream_url;
    }
    
    return rep;
  }
  var prov = null;
  try { prov = detectarProviderEmbedFull(u); } catch (e) {}
  if (!prov) {
    try { prov = detectarProviderEmbed(u); } catch (e2) {}
  }
  if (!prov) {
    try { prov = detectarProviderPorServidor(s); } catch (e3) {}
  }
  // Solo estos tienen resolve HLS (sin ads)
  if (prov === 'streamwish') {
    rep.provider = 'streamwish';
    rep.stream_url = origin + '/wish/streamurl?url=' + encodeURIComponent(u);
    rep.hls_resolve = rep.stream_url;
  } else if (prov === 'vidhide') {
    rep.provider = 'vidhide';
    rep.stream_url = origin + '/vidhide/streamurl?url=' + encodeURIComponent(u);
    rep.hls_resolve = rep.stream_url;
  } else if (prov === 'goodstream') {
    rep.provider = 'goodstream';
    rep.stream_url = origin + '/goodstream/streamurl?url=' + encodeURIComponent(u);
    rep.hls_resolve = rep.stream_url;
  } else if (prov === 'voe') {
    rep.provider = 'voe';
    rep.stream_url = origin + '/voe/streamurl?url=' + encodeURIComponent(u);
    rep.hls_resolve = rep.stream_url;
  } else if (prov === 'vimeos') {
    rep.provider = 'vimeos';
    rep.stream_url = origin + '/resolve/vimeos?url=' + encodeURIComponent(u) + '&proxy=1';
  } else if (prov === 'streamtape') {
    rep.provider = 'streamtape';
    rep.stream_url = origin + '/streamtape/streamurl?url=' + encodeURIComponent(u);
    rep.hls_resolve = rep.stream_url;
  } else if (prov === 'yourupload') {
    rep.provider = 'yourupload';
    rep.stream_url = origin + '/yourupload/streamurl?url=' + encodeURIComponent(u);
    rep.hls_resolve = rep.stream_url;
  } else if (prov === 'mp4upload') {
    rep.provider = 'mp4upload';
    rep.stream_url = origin + '/mp4upload/streamurl?url=' + encodeURIComponent(u);
    rep.hls_resolve = rep.stream_url;
  } else if (prov === 'ryderjet') {
    rep.provider = 'ryderjet';
    rep.stream_url = origin + '/ryderjet/streamurl?url=' + encodeURIComponent(u);
    rep.hls_resolve = rep.stream_url;
  } else if (prov === 'uqload') {
    rep.provider = 'uqload';
    rep.stream_url = origin + '/uqload/streamurl?url=' + encodeURIComponent(u);
    rep.hls_resolve = rep.stream_url;
  }
  // Fallback genérico (rápido, resolución bajo demanda)
  if (!rep.stream_url) {
    rep.stream_url = origin + '/streamurl?url=' + encodeURIComponent(u);
    rep.hls_resolve = rep.stream_url;
  }
  return rep;
}

function attachStreamUrlList(origin, list) {
  if (!Array.isArray(list)) return list;
  // Orden preferido, pero stream_url en TODOS (solo URL, sin resolver → rápido)
  var ordenados = ordenarReproductoresConEmbed69(list);
  for (var oi = 0; oi < ordenados.length; oi++) list[oi] = ordenados[oi];
  for (var i = 0; i < list.length; i++) {
    var rep = list[i];
    if (!rep || !rep.url) continue;
    attachStreamUrl(origin, rep);
    // Si el provider no mapeó, genérico /streamurl (excepto iframe-only: jkplayer, byse)
    if (!rep.stream_url) {
      var u = String(rep.url);
      var srv = String(rep.servidor || rep.provider || '').toLowerCase();
      if (rep.iframe || srv === 'byse' || srv === 'jkplayer' || /byse|n1mwq|jkplayer/i.test(u)) {
        // no inventar stream_url (rompe con token / SPA)
        delete rep.stream_url;
        delete rep.hls_resolve;
      } else if (/\.m3u8(\?|$)/i.test(u) || /master\.txt(\?|$)/i.test(u)) {
        // HLS ya resuelto: attachStreamUrl decide si hace falta proxy
        delete rep.hls_resolve;
        delete rep.hls;
        delete rep.link;
      } else {
        rep.stream_url = origin + '/streamurl?url=' + encodeURIComponent(u);
        rep.hls_resolve = rep.stream_url;
      }
    }
    // No forzar link si ya es m3u8 directo
    if (!rep.link && !/\.m3u8(\?|$)/i.test(String(rep.url || ''))) rep.link = rep.url;
    if (!rep.server && rep.servidor) rep.server = String(rep.servidor).toLowerCase();
    if (!rep.name && (rep.servidor || rep.server)) {
      var nm = String(rep.servidor || rep.server);
      rep.name = nm.charAt(0).toUpperCase() + nm.slice(1);
    }
    var idi = String(rep.idioma || rep.language || '').toLowerCase();
    if (!rep.language) {
      if (/lat|latino/i.test(idi)) rep.language = 'LATINO';
      else if (/sub/i.test(idi)) rep.language = 'SUBTITULADO';
      else if (/cast/i.test(idi)) rep.language = 'CASTELLANO';
      else if (/eng|ingl/i.test(idi)) rep.language = 'ENGLISH';
      else if (rep.idioma) rep.language = String(rep.idioma).toUpperCase();
    }
    if (!rep.lang_code && rep.language) {
      if (rep.language === 'LATINO') rep.lang_code = 'LAT';
      else if (rep.language === 'SUBTITULADO') rep.lang_code = 'SUB';
      else if (rep.language === 'CASTELLANO') rep.lang_code = 'CAST';
      else if (rep.language === 'ENGLISH') rep.lang_code = 'ENG';
    }
  }
  return list;
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  };
}

function json(data, status) {
  status = status || 200;
  try {
    if (data && typeof data === 'object' && __LAST_ORIGIN__) {
      if (Array.isArray(data.reproductores)) attachStreamUrlList(__LAST_ORIGIN__, data.reproductores);
      if (Array.isArray(data.embeds) && data.embeds[0] && data.embeds[0].url) {
        attachStreamUrlList(__LAST_ORIGIN__, data.embeds);
      }
      // episodios con reproductores
      if (Array.isArray(data.temporadas)) {
        for (var t = 0; t < data.temporadas.length; t++) {
          var caps = data.temporadas[t] && data.temporadas[t].capitulos;
          if (!Array.isArray(caps)) caps = data.temporadas[t] && data.temporadas[t].episodios;
          if (Array.isArray(caps)) {
            for (var c = 0; c < caps.length; c++) {
              if (caps[c] && Array.isArray(caps[c].reproductores)) {
                attachStreamUrlList(__LAST_ORIGIN__, caps[c].reproductores);
              }
            }
          }
        }
      }
      if (Array.isArray(data.episodios)) {
        for (var e = 0; e < data.episodios.length; e++) {
          if (data.episodios[e] && Array.isArray(data.episodios[e].reproductores)) {
            attachStreamUrlList(__LAST_ORIGIN__, data.episodios[e].reproductores);
          }
        }
      }
    }
  } catch (eAttach) {}
  var h = Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, corsHeaders());
  return new Response(JSON.stringify(data, null, 2), { status: status, headers: h });
}

function limpiarTexto(txt) {
  if (!txt) return '';
  var s = String(txt);
  // Corregir mojibake UTF-8 leído como Latin-1: "CÃ³digo" → "Código"
  // BUG previo: if (fixed && !/Ã.| /.test(fixed)) — el espacio hacía que
  // NUNCA se aplicara el fix a títulos con espacios ("CÃ³digo: Venganza").
  var badCount = function (t) {
    return (String(t).match(/Ã.|Â.|â.|ð.|\uFFFD/g) || []).length;
  };
  if (badCount(s) > 0) {
    try {
      for (var pass = 0; pass < 2; pass++) {
        if (badCount(s) === 0) break;
        var bytes = [];
        for (var i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i) & 0xff);
        var fixed = new TextDecoder('utf-8').decode(new Uint8Array(bytes));
        if (fixed && badCount(fixed) < badCount(s) && fixed.indexOf('\uFFFD') === -1) {
          s = fixed;
        } else {
          break;
        }
      }
    } catch (e) { /* keep s */ }
  }
  // Fallback manual si aún quedan secuencias típicas
  if (/Ã.|Â./.test(s)) {
    s = s
      .replace(/Ã¡/g, 'á').replace(/Ã©/g, 'é').replace(/Ã­/g, 'í')
      .replace(/Ã³/g, 'ó').replace(/Ãº/g, 'ú').replace(/Ã±/g, 'ñ')
      .replace(/Ã/g, 'Á').replace(/Ã‰/g, 'É').replace(/Ã/g, 'Í')
      .replace(/Ã“/g, 'Ó').replace(/Ãš/g, 'Ú').replace(/Ã‘/g, 'Ñ')
      .replace(/Ã¼/g, 'ü').replace(/Ãœ/g, 'Ü')
      .replace(/Â¿/g, '¿').replace(/Â¡/g, '¡').replace(/Â/g, '');
  }
    // Segunda pasada: mojibake “à®…” (tamil/otros) o restos UTF-8
  if (tituloPareceRoto(s) || /à®|à¯/.test(s)) {
    try {
      var bytes2 = [];
      for (var j = 0; j < s.length; j++) bytes2.push(s.charCodeAt(j) & 0xff);
      var fixed2 = new TextDecoder('utf-8').decode(new Uint8Array(bytes2));
      if (fixed2 && !tituloPareceRoto(fixed2) && fixed2.indexOf('\uFFFD') === -1) {
        s = fixed2;
      }
    } catch (e2) { /* keep s */ }
  }
  return s.replace(/\s+/g, ' ').trim();
}

/** Quita basura de títulos: "Descargar serie", " - Hackstore Oficial...", etc. */
function limpiarTitulo(txt) {
  if (!txt) return '';
  var t = limpiarTexto(String(txt));
  t = t.replace(/\(\s*\)/g, '').replace(/\[\s*\]/g, '').replace(/\s{2,}/g, ' ').trim();
  // Mojibake ya lo corrige limpiarTexto(); no mapear Ã suelto → Í (rompía textos)
  t = t.replace(/\s*[-|–—]\s*Hackstore\.(?:fo|is)\s+Oficial.*$/i, '');
  t = t.replace(/\s*[-|–—]\s*Hackstore\s+Oficial.*$/i, '');
  t = t.replace(/\s*[-|–—]\s*Peliculas,?\s*Series y animes.*$/i, '');
  t = t.replace(/\s*[-|–—]\s*Pelisplus.*$/i, '');
  // Prefijos SEO: "VER Acaramelados Online Gratis HD"
  t = t.replace(/^(ver|watch)\s+/i, '');
  t = t.replace(/^(descargar|download)\s+(serie|pel[ií]cula|anime|movie)?\s*/i, '');
  t = t.replace(/^Ver\s+Serie:\s*/i, '');
  t = t.replace(/^Ver\s+Pel[ií]cula:\s*/i, '');
  t = t.replace(/^Serie\s+/i, '');
  t = t.replace(/^Pel[ií]cula\s+/i, '');
  t = t.replace(/\s*Online(\s+Gratis)?(\s+HD)?.*$/i, '');
  t = t.replace(/\s*Gratis(\s+HD)?\s*$/i, '');
  t = t.replace(/\s*Sub\s*Español\s*Online.*/i, '');
  t = t.replace(/\s*Online\s+gratis.*/i, '');
  t = t.replace(/\s+online\s+gratis.*/i, '');
  t = t.replace(/\s*Online Latino HD.*$/i, '');
  t = t.replace(/\s+HD\s*$/i, '');
  t = t.replace(/\s*:?\s*\d+x\d+(\s*[-–].*)?$/i, '');
  return limpiarTexto(t);
}

/**
 * Portadas Hackstore: wp-content/uploads/.../HASH.jpg suelen ser copias rotas de TMDB.
 * → https://image.tmdb.org/t/p/w500/HASH.jpg
 */
function normalizarPortadaUrl(url) {
  if (!url) return null;
  var u = String(url).trim();
  if (!u || u.indexOf('data:') === 0) return null;
  if (/image\.tmdb\.org/i.test(u)) {
    return u.replace(/\/w\d+\//, '/w500/');
  }
  var m = u.match(/\/(?:uploads\/\d{4}\/\d{2}\/|t\/p\/w\d+\/)([a-zA-Z0-9]{20,}\.(?:jpg|jpeg|png|webp))/i);
  if (m) {
    return 'https://image.tmdb.org/t/p/w500/' + m[1];
  }
  m = u.match(/\/([a-zA-Z0-9]{27,}\.(?:jpg|jpeg|png|webp))(?:\?|$)/i);
  if (m && /hackstore|wp-content/i.test(u)) {
    return 'https://image.tmdb.org/t/p/w500/' + m[1];
  }
  if (/media-amazon|amazon\.com/i.test(u)) return null;
  return u;
}

/** Portada Hackstore: preferir TMDB data-src del lazyload */
function extraerPortadaHackstore(html) {
  html = html || '';
  var m;
  m = html.match(/data-src=["'](https?:\/\/image\.tmdb\.org\/[^"']+)["']/i)
    || html.match(/data-lazy-src=["'](https?:\/\/image\.tmdb\.org\/[^"']+)["']/i)
    || html.match(/src=["'](https?:\/\/image\.tmdb\.org\/[^"']+)["']/i);
  if (m) return normalizarPortadaUrl(m[1]);
  m = html.match(/property=["']og:image["']\s+content=["']([^"']+)["']/i)
    || html.match(/content=["']([^"']+)["']\s+property=["']og:image["']/i);
  if (m) {
    var p = normalizarPortadaUrl(m[1]);
    if (p) return p;
  }
  m = html.match(/src=["'](https?:\/\/[^"']*hackstore[^"']*\/uploads\/[^"']+\.(?:jpg|png|webp))["']/i)
    || html.match(/src=["'](https?:\/\/[^"']*\/wp-content\/uploads\/[^"']+\.(?:jpg|png|webp))["']/i);
  if (m) return normalizarPortadaUrl(m[1]);
  return null;
}

/** Extrae titulo, descripcion completa, portada, géneros y año del HTML de la fuente */
function extraerMetas(html) {
  html = html || '';
  var titulo = '';
  var m;

  m = html.match(/property=["']og:title["']\s+content=["']([^"']+)["']/i)
    || html.match(/content=["']([^"']+)["']\s+property=["']og:title["']/i);
  if (m) titulo = m[1];
  if (!titulo) {
    m = html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
    if (m) titulo = m[1];
  }
  if (!titulo) {
    m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (m) titulo = m[1];
  }
  titulo = limpiarTitulo(titulo);

  // Año: título (2026), "Fecha de estreno: 2026", /year/2026
  var year = null;
  var ym = titulo.match(/\(((?:19|20)\d{2})\)/);
  if (ym) year = ym[1];
  if (!year) {
    ym = html.match(/Fecha\s+de\s+estreno\s*:?\s*<\/[^>]+>\s*((?:19|20)\d{2})/i)
      || html.match(/Fecha\s+de\s+estreno\s*:?\s*((?:19|20)\d{2})/i);
    if (ym) year = ym[1];
  }
  if (!year) {
    ym = html.match(/Ver\s+[^<(]+\(((?:19|20)\d{2})\)/i)
      || html.match(/<title[^>]*>[^<]*\(((?:19|20)\d{2})\)/i);
    if (ym) year = ym[1];
  }
  if (!year) {
    ym = html.match(/(?:Año|Year|Estreno|Released?)[:\s]*((?:19|20)\d{2})/i)
      || html.match(/href=["']\/year\/((?:19|20)\d{2})["']/i)
      || html.match(/itemprop=["']datePublished["'][^>]*content=["']((?:19|20)\d{2})/i);
    if (ym) year = ym[1];
  }
  if (!year) {
    ym = html.match(/class=["'][^"']*text-semibold[^"']*["'][^>]*>\s*((?:19|20)\d{2})\s*<\/span>\s*<small[^>]*>\s*Año/i)
      || html.match(/<span[^>]*class=["'][^"']*year[^"']*["'][^>]*>\s*((?:19|20)\d{2})/i);
    if (ym) year = ym[1];
  }

  // Rating de la página (ej. 8.7/10)
  var calificacionPagina = null;
  var rm = html.match(/ion-md-star[^>]*>\s*(\d+[.,]\d+)\s*\/\s*10/i)
    || html.match(/(\d+[.,]\d+)\s*\/\s*10\s*<\/span>\s*<small[^>]*>\s*Rating/i)
    || html.match(/(\d+[.,]\d+)\s*\/\s*10/i);
  if (rm) {
    calificacionPagina = normalizarCalificacion(String(rm[1]).replace(',', '.'));
  }

  // Sinopsis COMPLETA de la página (div.text-large tras "Sinopsis")
  var descripcion = '';
  m = html.match(/Sinopsis\s*:?\s*<\/(?:b|strong|span|p)[^>]*>\s*(?:<\/p>\s*)?<div[^>]*class=["'][^"']*text-large[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)
    || html.match(/Sinopsis[\s\S]{0,80}?class=["'][^"']*text-large[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)
    || html.match(/class=["'][^"']*text-large[^"']*["'][^>]*>\s*([\s\S]{40,}?)\s*<\/div>/i);
  if (m) {
    descripcion = limpiarTexto(m[1].replace(/<[^>]+>/g, ' '));
  }
  if (!descripcion || descripcion.length < 40) {
    m = html.match(/property=["']og:description["']\s+content=["']([^"']+)["']/i)
      || html.match(/content=["']([^"']+)["']\s+property=["']og:description["']/i)
      || html.match(/name=["']description["']\s+content=["']([^"']+)["']/i)
      || html.match(/content=["']([^"']+)["']\s+name=["']description["']/i);
    if (m) descripcion = limpiarTexto(m[1]);
  }
  descripcion = descripcion
    .replace(/^(Pel[ií]cula|Serie|Anime|Movie)\s*[^:]{0,80}:\s*/i, '')
    .replace(/\.\.\.\s*$/, '')
    .trim();
  descripcion = limpiarTexto(descripcion);
  // Mojibake típico (policÃ­as → policías)
  if (/Ã.|Â./.test(descripcion)) {
    descripcion = descripcion
      .replace(/Ã¡/g, 'á').replace(/Ã©/g, 'é').replace(/Ã­/g, 'í')
      .replace(/Ã³/g, 'ó').replace(/Ãº/g, 'ú').replace(/Ã±/g, 'ñ')
      .replace(/Ã/g, 'Á').replace(/Ã‰/g, 'É').replace(/Ã/g, 'Í')
      .replace(/Ã“/g, 'Ó').replace(/Ãš/g, 'Ú').replace(/Ã‘/g, 'Ñ')
      .replace(/Â¿/g, '¿').replace(/Â¡/g, '¡');
  }

  // Portada: preferir poster del sitio o TMDB, NUNCA amazon media-amazon rotas
  var portada = '';
  m = html.match(/src=["'](https?:\/\/[^"']*\/poster\/[^"']+)["']/i)
    || html.match(/src=["'](\/?poster\/[^"']+)["']/i);
  if (m) {
    portada = m[1].indexOf('http') === 0 ? m[1] : PELISPLUS_BASE + (m[1].charAt(0) === '/' ? m[1] : '/' + m[1]);
  }
  if (!portada) {
    m = html.match(/property=["']og:image["']\s+content=["']([^"']+)["']/i)
      || html.match(/content=["']([^"']+)["']\s+property=["']og:image["']/i);
    if (m && !/media-amazon|amazon\.com/i.test(m[1])) portada = m[1];
  }
  if (!portada) {
    m = html.match(/data-src=["'](https?:\/\/image\.tmdb\.org\/[^"']+)["']/i)
      || html.match(/src=["'](https?:\/\/image\.tmdb\.org\/t\/p\/w(?:300|500|780)\/[^"']+)["']/i);
    if (m) portada = m[1];
  }
  if (portada) portada = normalizarPortadaUrl(portada) || portada;
  if (portada && /image\.tmdb\.org\/t\/p\/w300\//i.test(portada)) {
    portada = portada.replace('/w300/', '/w500/');
  }

  // Géneros: links /generos/ cerca de la ficha (tras Sinopsis / sectionDetail), no el menú lateral
  var generos = [];
  var genSeen = {};
  var zone = '';
  var zi = html.search(/Sinopsis/i);
  if (zi >= 0) zone = html.slice(zi, zi + 4000);
  else zone = html;
  var gre = /href=["']\/generos\/([^"'\/]+)["'][^>]*>([^<]+)</gi;
  var gm;
  while ((gm = gre.exec(zone)) !== null) {
    var gSlug = gm[1].toLowerCase();
    var gName = limpiarTexto(gm[2]);
    if (!gName || genSeen[gSlug]) continue;
    // filtrar entradas del menú genérico si aparecen
    if (gSlug === 'dorama' && generos.length === 0) continue;
    genSeen[gSlug] = true;
    generos.push(gName);
  }
  // fallback: keywords meta
  if (!generos.length) {
    m = html.match(/name=["']keywords["']\s+content=["']([^"']+)["']/i);
    // no suele traer géneros útiles
  }

  // Actores (opcional)
  var actores = [];
  var are = /href=["']\/actor\/[^"']+["'][^>]*>([^<]+)</gi;
  var am;
  var actorZone = zi >= 0 ? html.slice(zi, zi + 5000) : html;
  while ((am = are.exec(actorZone)) !== null && actores.length < 12) {
    var an = limpiarTexto(am[1]);
    if (an && actores.indexOf(an) === -1) actores.push(an);
  }

  return {
    titulo: titulo,
    descripcion: descripcion,
    portada: portada,
    year: year,
    calificacion: calificacionPagina,
    generos: generos,
    genero: generos.length ? generos.join(', ') : null,
    actores: actores
  };
}

/**
 * Para búsqueda: si PelisPlus no trajo año/sinopsis, leer la ficha (rápido)
 * ANTES de consultar IMDb, para no cruzar con otra película del mismo título.
 */
async function enriquecerDesdeFichaPelisplus(item) {
  if (!item || !item.slug) return item;
  var yaOk = item.year && item.descripcion && String(item.descripcion).length >= 40;
  if (yaOk) return item;
  var tipoPath = 'pelicula';
  if (item.tipo === 'Serie') tipoPath = 'serie';
  if (item.tipo === 'Anime') tipoPath = 'anime';
  var url = PELISPLUS_BASE + '/' + tipoPath + '/' + item.slug + '/';
  try {
    var res = await fetch(url, {
      headers: Object.assign({}, HEADERS, {
        Referer: PELISPLUS_BASE + '/',
        'Accept-Language': 'es-ES,es;q=0.9'
      })
    });
    if (!res.ok) return item;
    var html = await res.text();
    if (!html || html.length < 500) return item;
    var meta = extraerMetas(html);
    if (meta.year && !item.year) item.year = meta.year;
    if (meta.descripcion && (!item.descripcion || !String(item.descripcion).trim())) {
      item.descripcion = meta.descripcion;
    }
    if (meta.calificacion != null && (item.calificacion == null || item.calificacion === '')) {
      item.calificacion = meta.calificacion;
    }
    if (meta.generos && meta.generos.length && (!item.generos || !item.generos.length)) {
      item.generos = meta.generos;
      item.genero = meta.genero;
    }
    if (meta.titulo && meta.titulo.length > 2) {
      // No pisar título si ya está limpio
      if (!item.titulo || item.titulo.length < 3) item.titulo = meta.titulo;
    }
  } catch (e) { /* ok */ }
  return item;
}

/** Extrae links de descarga (mega, mediafire, etc.) del HTML */
function extraerDescargas(html) {
  var out = [];
  var vistos = {};

  function add(u) {
    if (!u || vistos[u]) return;
    var low = String(u).toLowerCase();
    if (low.indexOf('favicon') !== -1 || low.indexOf('google.com/s2') !== -1) return;
    if (!esDescargaValida(u)) return;
    vistos[u] = true;
    out.push({
      url: u,
      servidor: extraerServidor(u),
      tipo: 'descarga'
    });
  }

  var reDom = /domain_url=(https?%3A%2F%2F[^&"'>\s]+|https?:\/\/[^&"'>\s]+)/gi;
  var m;
  while ((m = reDom.exec(html)) !== null) {
    var u = m[1];
    try { u = decodeURIComponent(u); } catch (e) { /* ignore */ }
    add(u);
  }

  var reHref = /href=["'](https?:\/\/[^"']+)["']/gi;
  while ((m = reHref.exec(html)) !== null) add(m[1]);

  var rePlain = /https?:\/\/(?:www\.)?(?:mega\.nz|mediafire\.com|1fichier\.com|megaup\.net|gofile\.io)[^\s"'<>]*/gi;
  while ((m = rePlain.exec(html)) !== null) add(m[0]);

  return out;
}

/** Byse: mirrors rotan; el embed real es /e/{code}. Paths tipo /r7psn/code no cargan sin token. */
function normalizarUrlByse(url) {
  try {
    var u = String(url || '').trim();
    if (!u) return u;
    var low = u.toLowerCase();
    var isByseHost =
      low.indexOf('byse') !== -1 ||
      low.indexOf('n1mwq') !== -1 ||
      /https?:\/\/[a-z0-9.-]+\/[a-z0-9]{4,}\/[a-z0-9]{8,}/i.test(u) && /byse/i.test(low);
    // solo tocar hosts byse / n1mwq
    var hostOk = /byse|n1mwq/i.test(low);
    if (!hostOk) return u;
    var parsed = new URL(u);
    var parts = parsed.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    // /e/CODE → ok
    if (parts.length >= 2 && parts[0].toLowerCase() === 'e') {
      return parsed.origin + '/e/' + parts[1];
    }
    // /xxxx/CODE → usar último segmento como code en /e/
    if (parts.length >= 1) {
      var code = parts[parts.length - 1];
      if (code && /^[a-z0-9]+$/i.test(code) && code.length >= 6) {
        return parsed.origin + '/e/' + code;
      }
    }
    return u;
  } catch (e) {
    return url;
  }
}

function extraerServidor(url) {

  try {
    var host = new URL(url).hostname.replace('www.', '').toLowerCase();
    if (host.indexOf('streamwish') !== -1) return 'streamwish';
    if (host.indexOf('voe') !== -1) return 'voe';
    if (host.indexOf('vidhide') !== -1) return 'vidhide';
    if (host.indexOf('filemoon') !== -1) return 'filemoon';
    if (host.indexOf('dood') !== -1 || host.indexOf('dsvplay') !== -1) return 'dood';
    if (host.indexOf('mixdrop') !== -1) return 'mixdrop';
    if (host.indexOf('uqload') !== -1) return 'uqload';
    if (host.indexOf('streamtape') !== -1) return 'streamtape';
    if (host.indexOf('vimeos') !== -1) return 'vimeos';
    if (host.indexOf('goodstream') !== -1) return 'goodstream';
    if (host.indexOf('vidmoly') !== -1) return 'vidmoly';
    if (host.indexOf('vidguard') !== -1) return 'vidguard';
    if (host.indexOf('lulustream') !== -1) return 'lulustream';
    if (host.indexOf('videoapp') !== -1) return 'videoapp';
    // Byse (AnimeAV1) — dominios rotan: byselapuix.com, n1mwq.org/r7psn/..., byse.sx
    if (
      host.indexOf('byse') !== -1 ||
      host.indexOf('n1mwq') !== -1 ||
      host.indexOf('bysefujedu') !== -1
    ) return 'byse';
    if (host.indexOf('mega.nz') !== -1 || host.indexOf('mega.co') !== -1) return 'mega';
    if (host.indexOf('mediafire') !== -1) return 'mediafire';
    if (host.indexOf('1fichier') !== -1) return '1fichier';
    if (host.indexOf('megaup') !== -1) return 'megaup';
    return host.split('.')[0];
  } catch (e) {
    return 'desconocido';
  }
}

function esReproductorValido(url) {
  if (!url) return false;
  var u = String(url).toLowerCase().trim();
  if (!/^https?:\/\//i.test(u)) return false;
  if (/\.(jpg|jpeg|png|webp|gif|svg|ico|css|woff2?)(\?|$)/i.test(u)) return false;
  if (u.indexOf('image.tmdb.org') !== -1 || u.indexOf('themoviedb.org') !== -1) return false;
  for (var i = 0; i < REPRODUCTORES_BLOQUEADOS.length; i++) {
    if (u.indexOf(REPRODUCTORES_BLOQUEADOS[i]) !== -1) return false;
  }
  for (var j = 0; j < REPRODUCTORES_PERMITIDOS.length; j++) {
    if (u.indexOf(REPRODUCTORES_PERMITIDOS[j]) !== -1) return true;
  }
  return false;
}

function esDescargaValida(url) {
  if (!url) return false;
  var u = String(url).toLowerCase();
  if (u.indexOf('google.com/s2/favicons') !== -1) return false;
  if (u.indexOf('acortalink') !== -1) return false;
  if (u.indexOf('favicon') !== -1) return false;
  var hosts = [
    'mega.nz', 'mega.co.nz', 'mediafire.com', '1fichier.com',
    'gofile.io', 'uptobox.com', 'pixeldrain.com', 'megaup.net'
  ];
  for (var i = 0; i < hosts.length; i++) {
    if (u.indexOf(hosts[i]) !== -1) return true;
  }
  return false;
}

// ======================================================
// BUSCADOR UNIVERSAL
// ======================================================
// ======================================================
// TMDB META (vía tvymas worker) — no altera embeds ni fuentes
// ======================================================
/**
 * FIX DUPLICACIÓN: antes solo quitaba el año "(2026)". Ahora también quita
 * notación de episodio/temporada, para que "Acaramelados S01E01",
 * "Acaramelados 1x01", "Acaramelados Capítulo 1" y "Acaramelados Episodio 1"
 * normalicen todos a "acaramelados" y se fusionen en un solo resultado en
 * vez de aparecer como obras distintas en /search.
 */
function normalizarTituloKey(t) {
  var s = String(t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(\d{4}\)/g, ''); // año entre paréntesis

  // Notación de episodio/temporada (en cualquier orden de aparición)
  s = s.replace(/\bs\d{1,2}\s*e\d{1,3}\b/g, '');                    // S01E01, s1e1
  s = s.replace(/\b\d{1,2}\s*x\s*\d{1,3}\b/g, '');                   // 1x01
  s = s.replace(/\b(cap(?:i?tulo)?|chapter)\.?\s*\d{1,4}\b/g, '');   // Cap 1, Capitulo 1
  s = s.replace(/\b(episodio|episode|ep)\.?\s*\d{1,4}\b/g, '');      // Episodio 1, Ep 1
  s = s.replace(/\b(temporada|season)\.?\s*\d{1,2}\b/g, '');         // Temporada 1

  return s
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Slug normalizado para deduplicar (quita año y variantes de temporada) */
function normalizarSlugKey(slug) {
  var s = String(slug || '').toLowerCase().trim();
  s = s.replace(/-\d{4}$/, '');
  s = s.replace(/-(?:season|temporada|part|parte)-\d+$/i, '');
  s = s.replace(/-\d+(?:st|nd|rd|th)-season$/i, '');
  s = s.replace(/-s\d+$/i, '');
  s = s.replace(/[^a-z0-9]+/g, '');
  return s;
}

function normalizarTipoKey(tipo) {
  var t = String(tipo || '').toLowerCase().trim();
  if (t === 'anime' || t === 'animes') return 'anime';
  if (t === 'serie' || t === 'series' || t === 'tv' || t === 'tvshows') return 'serie';
  if (t === 'pelicula' || t === 'película' || t === 'movie' || t === 'películas' || t === 'peliculas') return 'pelicula';
  if (t === 'capitulo' || t === 'capítulo' || t === 'episode') return 'capitulo';
  return t || 'otro';
}

/**
 * Tipos compatibles al deduplicar entre fuentes.
 * - Anime ↔ Serie: misma obra (catálogo distinto)
 * - Anime ↔ Pelicula: solo se permite en esMismaObra si el título es idéntico
 *   (algunas fuentes marcan especiales/OVA/films como Pelicula y otras como Anime)
 */
function tiposCompatibles(a, b) {
  var ta = normalizarTipoKey(a);
  var tb = normalizarTipoKey(b);
  if (ta === tb) return true;
  if ((ta === 'anime' && tb === 'serie') || (ta === 'serie' && tb === 'anime')) return true;
  // Anime/Serie vs Pelicula: se valida título exacto en esMismaObra
  if ((ta === 'anime' || ta === 'serie') && tb === 'pelicula') return true;
  if ((tb === 'anime' || tb === 'serie') && ta === 'pelicula') return true;
  return false;
}

/** Preferir tipo Anime si alguna fuente lo marca así */
/**
 * Elige tipo final del grupo de hits de la misma obra.
 * items (opcional): hits con .fuente y .tipo — evita que animeav1
 * convierta películas live-action en Anime.
 */
function preferirTipo(tipos, items) {
  var list = tipos || [];
  var cine = { pelisplushd: 1, pelisplus: 1, lamovie: 1, hackstore: 1 };
  var animeSrc = { animeav1: 1 };
  var doramaSrc = { doramasflix: 1 };

  var hasPeliculaCine = false;
  var hasSerieDorama = false;
  var hasAnime = false;
  var hasSerie = false;

  if (items && items.length) {
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it) continue;
      var f = String(it.fuente || '').toLowerCase();
      var t = normalizarTipoKey(it.tipo);
      if (t === 'pelicula' && cine[f]) hasPeliculaCine = true;
      if (t === 'serie' && doramaSrc[f]) hasSerieDorama = true;
      if (t === 'anime' && animeSrc[f]) hasAnime = true;
      if (t === 'serie') hasSerie = true;
      if (t === 'anime') hasAnime = true;
      if (t === 'pelicula') hasPeliculaCine = hasPeliculaCine || !!cine[f];
    }
  } else {
    for (var j = 0; j < list.length; j++) {
      var tk = normalizarTipoKey(list[j]);
      if (tk === 'anime') hasAnime = true;
      if (tk === 'serie') hasSerie = true;
      if (tk === 'pelicula') hasPeliculaCine = true;
    }
  }

  // Anime real (animeav1) antes que serie genérica / live-action
  if (hasAnime && !hasPeliculaCine) return 'Anime';
  // Película de cine gana sobre "Anime" basura del mismo slug en animeav1
  if (hasPeliculaCine && !hasSerieDorama && !hasAnime) return 'Pelicula';
  // Dorama/serie de doramasflix
  if (hasSerieDorama && !hasPeliculaCine) return 'Serie';
  if (hasAnime) return 'Anime';
  if (hasSerie) return 'Serie';
  if (hasPeliculaCine) return 'Pelicula';

  for (var a = 0; a < list.length; a++) {
    if (normalizarTipoKey(list[a]) === 'anime') return 'Anime';
  }
  for (var b = 0; b < list.length; b++) {
    if (normalizarTipoKey(list[b]) === 'serie') return 'Serie';
  }
  for (var c = 0; c < list.length; c++) {
    if (normalizarTipoKey(list[c]) === 'pelicula') return 'Pelicula';
  }
  return list[0] || 'Serie';
}

function elegirFuentePrincipal(items, tipoFinal) {
  if (!items || !items.length) return null;
  var t = normalizarTipoKey(tipoFinal);
  var order;
  if (t === 'pelicula') {
    // .bz (9) antes que .to (3)
    order = ['pelisplushd_bz', 'doramasflix'];
    //order = ['pelisplushd_bz', 'pelisplushd', 'lamovie', 'hackstore', 'doramasflix'];
  } else if (t === 'anime') {
    // Fuente 4 siempre gana en animes
    order = ['animeav1', 'pelisplushd_bz', 'pelisplushd', 'lamovie', 'hackstore', 'doramasflix'];
  } else {
    // serie / dorama
    order = ['doramasflix', 'pelisplushd_bz', 'animeav1'];
 //   order = ['doramasflix', 'pelisplushd_bz', 'pelisplushd', 'lamovie', 'hackstore', 'animeav1'];
  }
  for (var i = 0; i < order.length; i++) {
    for (var j = 0; j < items.length; j++) {
      if (String(items[j].fuente || '').toLowerCase() === order[i]) return order[i];
    }
  }
  return String(items[0].fuente || '').toLowerCase() || null;
}

  
/** Extrae año de título, slug o campo year */
function extraerYearItem(item) {
  if (item && item.year) {
    var y = String(item.year).match(/(\d{4})/);
    if (y) return y[1];
  }
  var t = String((item && item.titulo) || '');
  var m = t.match(/\((\d{4})\)/) || t.match(/\b(19\d{2}|20\d{2})\b/);
  if (m) return m[1];
  var slug = String((item && item.slug) || '');
  m = slug.match(/-(\d{4})$/);
  if (m) return m[1];
  return null;
}

/**
 * Clave de deduplicación:
 * 1) TMDB ID si existe
 * 2) título normalizado + tipo
 * (el año se valida al fusionar para no mezclar remakes)
 */
function claveDeduplicacion(item) {
  if (!item) return null;
  var f = String(item.fuente || '').toLowerCase();
  var sid = String(item.source_id != null ? item.source_id : '');
  // animeav1 (4): NUNCA fusionar entre sí — cada slug es una obra
  // (dos "One Piece" distintos: serie, película, OVA, especial…)
  if (f === 'animeav1' || sid === '4') {
    var slugAv = normalizarSlugKey(item.slug || '');
    if (slugAv) return 'av1:' + slugAv;
    var titAv = normalizarTituloKey(item.titulo || '');
    var yrAv = extraerYearItem(item) || '';
    if (titAv) return 'av1:' + titAv + '|' + yrAv + '|' + normalizarTipoKey(item.tipo);
    return null;
  }
  if (item.tmdb_id) {
    var tk = normalizarTipoKey(item.tipo);
    var tb = tk || 'other';
    return 'tmdb:' + String(item.tmdb_id) + '|' + tb;
  }
  var tipo = normalizarTipoKey(item.tipo);
  // Anime separado de serie (live-action)
  var bucket = tipo || 'other';
  var titulo = normalizarTituloKey(item.titulo || '');
  if (titulo && titulo.length >= 2) return 'tt:' + titulo + '|' + bucket;
  var slug = normalizarSlugKey(item.slug || '');
  if (slug) return 'sl:' + slug + '|' + bucket;
  return null;
}

/**
 * Prioridad de fuentes para búsqueda/fusión:
 * 1) animeav1 (4)  2) pelisplushd (3)  3) lamovie (1)  4) hackstore (2)
 * Si animeav1 tiene la obra, es la fuente principal; el resto va a alternativas.
 */
/**
 * Orden de fuentes (búsqueda / fusión / detalle):
 * 1 animeav1 → 2 doramasflix → 4 pelisplushd → 5 lamovie → 6 hackstore
 */
/*
function prioridadFuente(nombre) {
  var f = String(nombre || '').toLowerCase();
  if (f === 'animeav1' || f === '4') return 0;
  if (f === 'doramasflix' || f === '6') return 2;
  if (f === 'pelisplushd' || f === 'pelisplus' || f === '3') return 3;
  if (f === 'lamovie' || f === '1') return 4;
  if (f === 'hackstore' || f === '2') return 5;
  return 9;
}*/

function prioridadFuente(nombre) {
  var f = String(nombre || '').toLowerCase();
  if (f === 'animeav1' || f === '4') return 0;
  if (f === 'doramasflix' || f === '6') return 2;
  // 9 / .bz antes que 3 / .to
  if (f === 'pelisplushd_bz' || f === '9' || f === 'ppbz' || f === 'bz') return 3;
  if (f === 'pelisplushd' || f === 'pelisplus' || f === '3') return 4;
  if (f === 'lamovie' || f === '1') return 5;
  if (f === 'hackstore' || f === '2') return 6;
  return 9;
}

function ordenarFuentesLista(fuentes) {
  if (!fuentes || !fuentes.length) return [];
  return fuentes.slice().sort(function (a, b) {
    return prioridadFuente(a) - prioridadFuente(b);
  });
}

/** Puntuación para elegir el mejor resultado base al fusionar */
function scoreItemBusqueda(item) {
  if (!item) return 0;
  var s = 0;
  var f = String(item.fuente || '').toLowerCase();
  var t = normalizarTipoKey(item.tipo);

  /*
  // Score por fuente SEGÚN tipo (no animeav1 siempre arriba)
  if (t === 'pelicula') {
    if (f === 'pelisplushd') s += 200; // estrenos cine más actualizados
    else if (f === 'lamovie') s += 160;
    else if (f === 'hackstore') s += 140;
    else if (f === 'doramasflix') s += 80;
    else if (f === 'animeav1') s += 5; // casi basura para cine
  } else if (t === 'anime') {
    if (f === 'animeav1') s += 200; // emisión / estrenos anime
    else if (f === 'pelisplushd') s += 60;
    else if (f === 'lamovie') s += 40;
    else if (f === 'hackstore') s += 30;
  } else {
    // serie / dorama
    if (f === 'doramasflix') s += 200;
    if (f === 'pelisplushd') s += 140;
    if (f === 'lamovie') s += 100;
    if (f === 'hackstore') s += 80;
    if (f === 'animeav1') s += 50;
  }*/

    
  if (t === 'pelicula') {
    if (f === 'pelisplushd_bz') s += 220; // .bz primero
    else if (f === 'pelisplushd') s += 180; // .to después
    else if (f === 'lamovie') s += 160;
    else if (f === 'hackstore') s += 140;
    else if (f === 'doramasflix') s += 80;
    else if (f === 'animeav1') s += 5;
  } else if (t === 'anime') {
    if (f === 'animeav1') s += 280; // animes: fuente 4 siempre arriba
    else if (f === 'pelisplushd_bz') s += 70;
    else if (f === 'pelisplushd') s += 55;
    else if (f === 'lamovie') s += 40;
    else if (f === 'hackstore') s += 30;
  } else {
    // serie / dorama
    if (f === 'doramasflix') s += 200;
    if (f === 'pelisplushd_bz') s += 160;
    if (f === 'pelisplushd') s += 130;
    if (f === 'lamovie') s += 100;
    if (f === 'hackstore') s += 80;
    if (f === 'animeav1') s += 50;
  }
  if (item.portada && !esPortadaSospechosa(item.portada)) s += 25;
  if (item.portada_imdb && esPortadaImdb(item.portada_imdb)) s += 12;
  if (item.portada_tmdb && !esPortadaSospechosa(item.portada_tmdb)) s += 8;
  if (item.descripcion && String(item.descripcion).length > 40) s += 15;
  if (item.tmdb_id) s += 25;
  if (item.calificacion) s += 10;
  if (item.year) s += 5;
  if (item.slug) s += 5;
  if (item.backdrop) s += 5;
  // Más episodios / temps = mejor (Wistoria animeav1 vs lamovie corto)
  var nEps = Number(item.total_episodios) || (Array.isArray(item.episodios) ? item.episodios.length : 0) || 0;
  var nTemp = Number(item.total_temporadas) || 0;
  if (nEps > 0) s += Math.min(40, nEps);
  if (nTemp > 1) s += nTemp * 8;
  return s;
}

/**
 * Fusiona resultados de varias fuentes en un solo ítem por obra.
 * - Une la misma película/serie aunque el slug sea distinto (acaramelados vs acaramelados-2026)
 * - Conserva alternativas por fuente
 * - No mezcla títulos con años distintos (ej. remakes)
 */

/**
 * ¿Misma obra o solo misma franquicia?
 * - Mismo título normalizado → sí
 * - Mismo slug base → sí
 * - Un título contenido en otro SOLO si el extra es año/season/part (no film/movie/heroines…)
 * - Película vs Serie/Anime: solo si título exacto
 * - Token JP/EN: palabra >= 7 chars compartida + slug la contiene (wistoria, acaramelados…)
 */
/**
 * ¿Misma obra entre DOS FUENTES DISTINTAS?
 * REGLA CLAVE: dentro de la misma fuente NUNCA son duplicados
 * (una página no lista la misma obra 4 veces; son entradas distintas).
 * Solo se fusionan cuando fuentes diferentes apuntan a la misma obra.
 *
 * Matching estricto:
 * 1) título normalizado idéntico
 * 2) slug normalizado idéntico
 * 3) slug prefijo solo si el resto es año/season (no "film-red", "heroines", "episode-of-…")
 */
function esMismaObra(a, b) {
  if (!a || !b) return false;

  // Misma fuente → NUNCA duplicado
  var fa = String(a.fuente || '').toLowerCase();
  var fb = String(b.fuente || '').toLowerCase();
  if (fa && fb && fa === fb) return false;

  if (!tiposCompatibles(a.tipo, b.tipo)) return false;

  var ta = normalizarTipoKey(a.tipo);
  var tb = normalizarTipoKey(b.tipo);
  var aIsMovie = ta === 'pelicula';
  var bIsMovie = tb === 'pelicula';

  var titleA = normalizarTituloKey(a.titulo || '');
  var titleB = normalizarTituloKey(b.titulo || '');
  var slugA = normalizarSlugKey(a.slug || '');
  var slugB = normalizarSlugKey(b.slug || '');

  // Anime/Serie vs Película: solo título exacto
  if (aIsMovie !== bIsMovie) {
    if (!titleA || !titleB || titleA !== titleB) return false;
    return true;
  }

  // Título idéntico
  if (titleA && titleB && titleA === titleB) return true;

  // Slug idéntico (sin año)
  if (slugA && slugB && slugA === slugB) return true;

  // Slug prefijo SOLO si el resto es season/part residual (no palabras de obra distinta)
  if (slugA && slugB && slugA.length >= 6 && slugB.length >= 6) {
    var longer = slugA.length >= slugB.length ? slugA : slugB;
    var shorter = slugA.length >= slugB.length ? slugB : slugA;
    if (longer.indexOf(shorter) === 0) {
      var rest = longer.slice(shorter.length);
      if (!rest || /^(season|part|temporada|s)?\d{0,2}$/i.test(rest)) return true;
    }
  }

  // Contención de título: SOLO año residual (nada de film/heroines/episode/…)
  if (titleA && titleB && titleA !== titleB) {
    var shortT = titleA.length <= titleB.length ? titleA : titleB;
    var longT = titleA.length <= titleB.length ? titleB : titleA;
    if (shortT.length >= 5 && longT.indexOf(shortT) === 0) {
      var extra = longT.slice(shortT.length).trim();
      // Solo permitir vacío o un año de 4 dígitos
      if (!extra || /^\d{4}$/.test(extra)) return true;
    }
  }

  // NO token matching suelto: provocaba unir "Episode of Sorajima" con
  // "Episode of East Blue" por la palabra compartida "episode".
  return false;
}

/** Deduplica alternativas por fuente+slug; conserva la que tenga portada */
function dedupeAlternativas(alts) {
  if (!alts || !alts.length) return [];
  var seen = Object.create(null);
  var out = [];
  for (var i = 0; i < alts.length; i++) {
    var a = alts[i];
    if (!a) continue;
    var k = String(a.fuente || '').toLowerCase() + '|' + String(a.slug || '').toLowerCase();
    if (seen[k] !== undefined) {
      var prev = out[seen[k]];
      if (prev && (!prev.portada || prev.portada === null) && a.portada) {
        prev.portada = a.portada;
      }
      continue;
    }
    seen[k] = out.length;
    out.push({
      fuente: a.fuente || null,
      source_id: a.source_id || null,
      slug: a.slug || null,
      link: a.link || null,
      portada: a.portada || null
    });
  }
  return out;
}

/** Elige la mejor portada entre actual y candidata (prioridad: IMDb > no-sospechosa) */
function mejorPortada(actual, candidata) {
  if (!candidata) return actual || null;
  if (!actual) return candidata;
  try {
    // IMDb siempre gana
    if (typeof esPortadaImdb === 'function') {
      if (esPortadaImdb(candidata) && !esPortadaImdb(actual)) return candidata;
      if (esPortadaImdb(actual)) return actual;
    }
    if (typeof esPortadaSospechosa === 'function') {
      if (esPortadaSospechosa(actual) && !esPortadaSospechosa(candidata)) return candidata;
      if (!esPortadaSospechosa(actual) && esPortadaSospechosa(candidata)) return actual;
    }
  } catch (e) { /* ok */ }
  if (/placeholder/i.test(String(actual)) && candidata) return candidata;
  return actual;
}

function fusionarResultadosBusqueda(items) {
  if (!items || !items.length) return [];

  var grupos = Object.create(null);
  var orden = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!it) continue;
    // Limpiar campos basura de fuentes (ej. success filtrado de animeav1)
    delete it.success;
    var key = claveDeduplicacion(it);
    if (!key) key = 'uniq:' + i + ':' + String(it.titulo || it.slug || Math.random());
    if (!grupos[key]) {
      grupos[key] = [];
      orden.push(key);
    }
    grupos[key].push(it);
  }

  var out = [];
  for (var oi = 0; oi < orden.length; oi++) {
    var group = grupos[orden[oi]];
    if (!group || !group.length) continue;

    // Separar por año si hay conflicto (remakes)
    var byYear = Object.create(null);
    var sinYear = [];
    for (var g = 0; g < group.length; g++) {
      var yr = extraerYearItem(group[g]);
      if (yr) {
        if (!byYear[yr]) byYear[yr] = [];
        byYear[yr].push(group[g]);
      } else {
        sinYear.push(group[g]);
      }
    }
    var years = Object.keys(byYear);
    var subgrupos = [];
    if (years.length === 0) {
      subgrupos.push(group);
    } else if (years.length === 1 && !sinYear.length) {
      subgrupos.push(group);
    } else {
      // Remakes / anime 1999 sin año vs live-action 2023: NO fusionar
      for (var yj = 0; yj < years.length; yj++) {
        subgrupos.push(byYear[years[yj]].slice());
      }
      if (sinYear.length) subgrupos.push(sinYear.slice());
    }

    for (var si = 0; si < subgrupos.length; si++) {
      var sg = subgrupos[si];
      if (!sg || !sg.length) continue;
      // Preferir animeav1 como base
      sg.sort(function (a, b) { return scoreItemBusqueda(b) - scoreItemBusqueda(a); });

      // Solo 1 entrada por fuente: misma fuente = obras distintas (no duplicados)
      // Agrupar por fuente y quedarnos con el mejor de cada una
      var porFuente = Object.create(null);
      var ordenF = [];
      for (var j0 = 0; j0 < sg.length; j0++) {
        var it0 = sg[j0];
        var f0 = String(it0.fuente || 'unknown').toLowerCase();
        if (!porFuente[f0]) {
          porFuente[f0] = it0;
          ordenF.push(f0);
        } else {
          // Misma fuente: NO fusionar (p. ej. dos animeav1 con nombre parecido)
          var extra = {};
          for (var ek in it0) {
            if (Object.prototype.hasOwnProperty.call(it0, ek)) extra[ek] = it0[ek];
          }
          extra.fuentes = [f0];
          extra.alternativas = [];
          if (f0 === 'animeav1') {
            extra.fuente = 'animeav1';
            extra.source_id = '4';
          }
          delete extra.success;
          out.push(extra);
        }
      }

      // Reconstruir sg con 1 por fuente
      sg = [];
      for (var of = 0; of < ordenF.length; of++) sg.push(porFuente[ordenF[of]]);
      if (!sg.length) continue;

      sg.sort(function (a, b) { return scoreItemBusqueda(b) - scoreItemBusqueda(a); });
      var best = {};
      var src0 = sg[0];
      for (var k in src0) {
        if (Object.prototype.hasOwnProperty.call(src0, k)) best[k] = src0[k];
      }

      var fuentes = [];
      var seenF = Object.create(null);
      var alternativas = [];
      for (var j = 0; j < sg.length; j++) {
        var cur = sg[j];
        var f = String(cur.fuente || '').toLowerCase();
        if (f && !seenF[f]) {
          seenF[f] = true;
          fuentes.push(f);
        }
        // Solo fusionar datos de OTRAS fuentes (nunca de la misma)
        if (j === 0) continue;
        best.portada = mejorPortada(best.portada, cur.portada);
        if ((!best.descripcion || String(best.descripcion).length < 40) && cur.descripcion && String(cur.descripcion).length >= 40) {
          best.descripcion = cur.descripcion;
        }
        // No pegar año de otra fuente a animeav1 (evita One Piece → 2023 live-action)
        if (!best.year && cur.year) {
          var bf = String(best.fuente || '').toLowerCase();
          var cf = String(cur.fuente || '').toLowerCase();
          if (bf === 'animeav1' && cf !== 'animeav1') {
            /* skip */
          } else {
            best.year = cur.year;
          }
        }
        if (!best.calificacion && cur.calificacion) best.calificacion = cur.calificacion;
        if (!best.tmdb_id && cur.tmdb_id) best.tmdb_id = cur.tmdb_id;
        if (!best.imdb_id && cur.imdb_id) best.imdb_id = cur.imdb_id;
        if (!best.portada_imdb && cur.portada_imdb) best.portada_imdb = cur.portada_imdb;
        if (!best.portada_tmdb && cur.portada_tmdb) best.portada_tmdb = cur.portada_tmdb;
        if (!best.poster_source && cur.poster_source) best.poster_source = cur.poster_source;
        if (!best.backdrop && cur.backdrop) best.backdrop = cur.backdrop;
        if (!best.genero && cur.genero) best.genero = cur.genero;
        if ((!best.generos || !best.generos.length) && cur.generos && cur.generos.length) best.generos = cur.generos;
        // Alternativa solo si fuente distinta
        if (f && f !== String(best.fuente || '').toLowerCase()) {
          alternativas.push({
            fuente: cur.fuente,
            source_id: cur.source_id || (typeof sourceIdFromName === 'function' ? sourceIdFromName(cur.fuente) : null),
            slug: cur.slug || null,
            link: cur.link || null,
            portada: cur.portada || null
          });
        }
      }
      var tiposFirst = [];
      for (var tf = 0; tf < sg.length; tf++) {
        if (sg[tf].tipo) tiposFirst.push(sg[tf].tipo);
      }
      best.tipo = preferirTipo(tiposFirst, sg);
      // Fuente principal según tipo (pelicula→pelisplus, anime→animeav1, serie→doramas)
      var fPrinc = elegirFuentePrincipal(sg, best.tipo);
      if (fPrinc) {
        best.fuente = fPrinc;
        for (var jp = 0; jp < sg.length; jp++) {
          if (String(sg[jp].fuente || '').toLowerCase() === fPrinc) {
            if (sg[jp].slug) best.slug = sg[jp].slug;
            if (sg[jp].descripcion && (!best.descripcion || String(best.descripcion).length < 40)) {
              best.descripcion = sg[jp].descripcion;
            }
            best.portada = mejorPortada(best.portada, sg[jp].portada);
            break;
          }
        }
        if (typeof sourceIdFromName === 'function') best.source_id = sourceIdFromName(fPrinc);
      }
      best.fuentes = ordenarFuentesLista(fuentes);
      if (!best.fuente && best.fuentes.length) best.fuente = best.fuentes[0];
      // Si es ANIME y animeav1 está en el grupo, preferir su slug/meta (más caps)
      if (normalizarTipoKey(best.tipo) === 'anime') {
        for (var ja = 0; ja < sg.length; ja++) {
          if (String(sg[ja].fuente || '').toLowerCase() === 'animeav1') {
            best.fuente = 'animeav1';
            best.source_id = '4';
            if (sg[ja].slug) best.slug = sg[ja].slug;
            if (sg[ja].titulo) best.titulo = sg[ja].titulo;
            // Año SOLO el de animeav1 (no el del live-action 2023)
            best.year = sg[ja].year || null;
            if (sg[ja].descripcion && (!best.descripcion || String(best.descripcion).length < 40)) {
              best.descripcion = sg[ja].descripcion;
            }
            // Portada preferir la de la fuente 4
            if (sg[ja].portada) best.portada = sg[ja].portada;
            else best.portada = mejorPortada(best.portada, sg[ja].portada);
            if (typeof sourceIdFromName === 'function') best.source_id = sourceIdFromName('animeav1');
            best.source_id = '4';
            break;
          }
        }
      }
      // Alternativas: solo otras fuentes (nunca la misma)
      if (alternativas.length) {
        best.alternativas = dedupeAlternativas(alternativas).filter(function (alt) {
          return String(alt.fuente || '').toLowerCase() !== String(best.fuente || '').toLowerCase();
        });
      }
      delete best.success;
      if (!best.year) {
        var ey = extraerYearItem(best);
        if (ey) best.year = ey;
      }
      out.push(best);
    }
  }

  // Segunda pasada: unir por slug base o título contenido (cubre ruido residual)
  if (out.length > 1) {
    var merged = [];
    var used = Object.create(null);
    for (var a = 0; a < out.length; a++) {
      if (used[a]) continue;
      var base = out[a];
      var baseTitle = normalizarTituloKey(base.titulo || '');
      var baseSlug = normalizarSlugKey(base.slug || '');
      var baseTipo = normalizarTipoKey(base.tipo);
      var baseYear = extraerYearItem(base);
      var group2 = [base];
      used[a] = true;
      for (var b = a + 1; b < out.length; b++) {
        if (used[b]) continue;
        var other = out[b];
        if (!tiposCompatibles(other.tipo, base.tipo)) continue;
        // NO cruzar animeav1 con otras fuentes (evita One Piece año 2023)
        var baseAv1 = String(base.fuente || '').toLowerCase() === 'animeav1' || String(base.source_id || '') === '4';
        var otherAv1 = String(other.fuente || '').toLowerCase() === 'animeav1' || String(other.source_id || '') === '4';
        if (baseAv1 !== otherAv1) continue;
        var oYear = extraerYearItem(other);
        if (baseYear && oYear && baseYear !== oYear) continue;
        // Sin año vs con año → no fusionar (live-action vs anime clásico)
        if (!baseYear && oYear) continue;
        if (baseYear && !oYear) continue;
        var oTitle = normalizarTituloKey(other.titulo || '');
        var oSlug = normalizarSlugKey(other.slug || '');
        // Matching estricto: evita unir "One Piece" con "One Piece Film Red" / Heroines / especiales
        if (esMismaObra(base, other)) {
          group2.push(other);
          used[b] = true;
        }
      }
      if (group2.length === 1) {
        merged.push(base);
      } else {
        // Re-fusionar el subgrupo
        group2.sort(function (x, y) { return scoreItemBusqueda(y) - scoreItemBusqueda(x); });
        var best2 = {};
        var s0 = group2[0];
        for (var kk in s0) {
          if (Object.prototype.hasOwnProperty.call(s0, kk)) best2[kk] = s0[kk];
        }
        var fuentes2 = [];
        var seenF2 = Object.create(null);
        var alts2 = [];
        for (var g2 = 0; g2 < group2.length; g2++) {
          var cur2 = group2[g2];
          var f2 = String(cur2.fuente || '').toLowerCase();
          if (f2 && !seenF2[f2]) { seenF2[f2] = true; fuentes2.push(f2); }
          if (esFuentePelisplus(best2) && cur2.portada_imdb && esPortadaImdb(cur2.portada_imdb)) { best2.portada = cur2.portada_imdb; best2.poster_source = 'imdb'; }
          best2.portada = mejorPortada(best2.portada, cur2.portada);
          if ((!best2.descripcion || String(best2.descripcion).length < 40) && cur2.descripcion) best2.descripcion = cur2.descripcion;
          if (!best2.year && cur2.year) {
            var bf2 = String(best2.fuente || '').toLowerCase();
            var cf2 = String(cur2.fuente || '').toLowerCase();
            if (bf2 === 'animeav1' && cf2 !== 'animeav1') { /* skip */ }
            else best2.year = cur2.year;
          }
          if (!best2.calificacion && cur2.calificacion) best2.calificacion = cur2.calificacion;
          if (!best2.tmdb_id && cur2.tmdb_id) best2.tmdb_id = cur2.tmdb_id;
          if (!best2.imdb_id && cur2.imdb_id) best2.imdb_id = cur2.imdb_id;
          if (!best2.portada_imdb && cur2.portada_imdb) best2.portada_imdb = cur2.portada_imdb;
          if (!best2.portada_tmdb && cur2.portada_tmdb) best2.portada_tmdb = cur2.portada_tmdb;
          if (!best2.poster_source && cur2.poster_source) best2.poster_source = cur2.poster_source;
          if (!best2.slug && cur2.slug) best2.slug = cur2.slug;
          // alternativas SOLO de fuentes distintas (nunca la misma fuente)
          if (g2 > 0) {
            var fBest2 = String(best2.fuente || '').toLowerCase();
            if (f2 && f2 !== fBest2) {
              alts2.push({
                fuente: cur2.fuente,
                source_id: cur2.source_id || (typeof sourceIdFromName === 'function' ? sourceIdFromName(cur2.fuente) : null),
                slug: cur2.slug || null,
                link: cur2.link || null,
                portada: cur2.portada || null
              });
            }
          }
          if (Array.isArray(cur2.alternativas)) {
            for (var ax = 0; ax < cur2.alternativas.length; ax++) {
              var altX = cur2.alternativas[ax];
              if (!altX) continue;
              if (String(altX.fuente || '').toLowerCase() === String(best2.fuente || '').toLowerCase()) continue;
              alts2.push(altX);
            }
          }
        }
        // Preferir tipo Anime si alguna fuente lo dice
        var tiposG = [];
        for (var tg = 0; tg < group2.length; tg++) {
          if (group2[tg].tipo) tiposG.push(group2[tg].tipo);
        }
        best2.tipo = preferirTipo(tiposG, group2);
        best2.fuentes = ordenarFuentesLista(fuentes2);
        if (best2.fuentes.length) best2.fuente = best2.fuentes[0];
        for (var ja2 = 0; ja2 < group2.length; ja2++) {
          if (String(group2[ja2].fuente || '').toLowerCase() === 'animeav1') {
            best2.fuente = 'animeav1';
            best2.source_id = '4';
            if (group2[ja2].slug) best2.slug = group2[ja2].slug;
            if (group2[ja2].titulo) best2.titulo = group2[ja2].titulo;
            // Año SOLO de animeav1 (no 2023 de live-action)
            best2.year = group2[ja2].year || null;
            if (group2[ja2].descripcion && (!best2.descripcion || String(best2.descripcion).length < 40)) {
              best2.descripcion = group2[ja2].descripcion;
            }
            if (group2[ja2].portada) best2.portada = group2[ja2].portada;
            else best2.portada = mejorPortada(best2.portada, group2[ja2].portada);
            if (typeof sourceIdFromName === 'function') best2.source_id = sourceIdFromName('animeav1');
            best2.source_id = '4';
            break;
          }
        }
        if (alts2.length) {
          var fMain = String(best2.fuente || '').toLowerCase();
          best2.alternativas = dedupeAlternativas(alts2).filter(function (alt) {
            return String(alt.fuente || '').toLowerCase() !== fMain;
          });
        }
        delete best2.success;
        if (!best2.year) {
          var ey2 = extraerYearItem(best2);
          if (ey2) best2.year = ey2;
        }
        merged.push(best2);
      }
    }
    out = merged;
  }

  return out;
}

function imgTmdb(path, size) {
  if (!path) return null;
  if (String(path).indexOf('http') === 0) return path;
  return 'https://image.tmdb.org/t/p/' + (size || 'w500') + path;
}

// Reordena las propiedades de imágenes al lugar original de la ficha.
// Se ejecuta después de completar TMDB porque las propiedades añadidas
// en esa etapa pueden quedar al final del JSON.
function reordenarCamposImagenDetalle(detalle) {
  if (!detalle || typeof detalle !== 'object' || Array.isArray(detalle)) return detalle;
  var camposImagen = ['portada', 'portada_tmdb', 'portada_imdb', 'logo', 'logo_imdb', 'backdrop_fun', 'backdrop', 'portada_fuente_raw', 'logo_tmdb', 'backdrop_tmdb'];
  var claves = Object.keys(detalle);
  var imagenes = camposImagen.filter(function (k) { return Object.prototype.hasOwnProperty.call(detalle, k); });
  if (!imagenes.length) return detalle;
  var salida = {};
  var insertadas = false;
  claves.forEach(function (k) {
    if (camposImagen.indexOf(k) !== -1) return;
    salida[k] = detalle[k];
    if (!insertadas && (k === 'titulo_original' || k === 'titulo')) {
      imagenes.forEach(function (img) { salida[img] = detalle[img]; });
      insertadas = true;
    }
  });
  if (!insertadas) {
    var primero = {};
    imagenes.forEach(function (img) { primero[img] = detalle[img]; });
    Object.keys(salida).forEach(function (k) { primero[k] = salida[k]; });
    return primero;
  }
  return salida;
}

// Imágenes oficiales de TMDB para el detalle básico (sin MetaHub).
// Acepta tanto TMDB API Key v3 como Read Access Token v4.
async function completarImagenesDetalleConTmdb(detalle, tipoHint) {
  if (!detalle || typeof detalle !== 'object') return detalle;
  // Limpiar enlaces MetaHub sin borrar las claves: así se conserva su posición
  // original dentro del JSON que consume MovieZone.
  ['portada', 'portada_imdb', 'logo', 'logo_imdb', 'backdrop', 'portada_tmdb', 'logo_tmdb', 'backdrop_tmdb', 'portada_fuente_raw'].forEach(function (field) {
    if (esPortadaMetahub(detalle[field])) detalle[field] = null;
  });
  var key = String(__TMDB_KEY__ || '').trim();
  if (!key) return detalle;

  var mediaType = /serie|series|tv|anime|dorama/i.test(String(tipoHint || detalle.tipo || '')) ? 'tv' : 'movie';
  var tmdbId = detalle.tmdb_id || detalle.tmdbId || (detalle.tmdb && detalle.tmdb.id) || null;
  var imdbId = detalle.imdb_id || (detalle.imdb && (detalle.imdb.id || detalle.imdb.imdb_id)) || null;
  var isBearer = /^eyJ[A-Za-z0-9_-]+\./.test(key);

  function tmdbImage(path, size) {
    if (!path) return null;
    var value = String(path).trim();
    // No aceptar URLs ajenas ni formatos WebP/AVIF.
    if (/^https?:\/\//i.test(value)) {
      if (!/^https?:\/\/image\.tmdb\.org\/t\/p\//i.test(value) || !/\.(?:jpe?g|png)(?:[?#].*)?$/i.test(value)) return null;
      return value;
    }
    if (!/^\/[A-Za-z0-9_./-]+\.(?:jpe?g|png)$/i.test(value)) return null;
    return 'https://image.tmdb.org/t/p/' + (size || 'w500') + value;
  }

  async function tmdbJson(path, params) {
    var query = params || '';
    var url = 'https://api.themoviedb.org/3/' + path + (query ? '?' + query : '');
    var headers = { Accept: 'application/json' };
    if (isBearer) headers.Authorization = 'Bearer ' + key;
    else url += (query ? '&' : '?') + 'api_key=' + encodeURIComponent(key);
    var response = await fetchWithTimeout(url, { headers: headers }, 10000);
    if (!response || !response.ok) return null;
    return await response.json();
  }

  try {
    // Si la fuente solo entrega IMDb, convertirlo al ID TMDB.
    if (!tmdbId && imdbId && /^tt\d+$/i.test(String(imdbId))) {
      var found = await tmdbJson('find/' + encodeURIComponent(String(imdbId)), 'external_source=imdb_id');
      if (found) {
        var hits = mediaType === 'tv' ? (found.tv_results || []) : (found.movie_results || []);
        if (!hits.length) {
          hits = mediaType === 'tv' ? (found.movie_results || []) : (found.tv_results || []);
          if (hits.length) mediaType = mediaType === 'tv' ? 'movie' : 'tv';
        }
        if (hits.length && hits[0].id) tmdbId = hits[0].id;
      }
    }
    // Si IMDb no resolvió el ID de TMDB, buscar por título y año.
    if (!tmdbId) {
      var tituloBusqueda = String(
        detalle.titulo ||
        detalle.titulo_original ||
        detalle.titulo_tmdb ||
        detalle.name ||
        ''
      ).trim();

      // Extraer el año del título: "Zona cero (2026)".
      var matchYear = tituloBusqueda.match(/\b(19|20)\d{2}\b/);
      var yearBusqueda = String(
        detalle.year ||
        detalle.fecha_estreno ||
        (matchYear ? matchYear[0] : '')
      ).match(/\b(19|20)\d{2}\b/);

      yearBusqueda = yearBusqueda ? yearBusqueda[0] : null;

      // Quitar el año del título para buscarlo en TMDB.
      tituloBusqueda = tituloBusqueda
        .replace(/\s*[\(\[]?(19|20)\d{2}[\)\]]?\s*/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      var tituloNormalizado = normalizarTituloKey(tituloBusqueda);

      if (tituloBusqueda && tituloNormalizado) {
        var tiposBusqueda = [mediaType, mediaType === 'tv' ? 'movie' : 'tv'];

        for (var ti = 0; ti < tiposBusqueda.length && !tmdbId; ti++) {
          var tipoBuscar = tiposBusqueda[ti];
          var rutaBuscar = tipoBuscar === 'tv' ? 'search/tv' : 'search/movie';

          var parametrosBuscar =
            'language=es-ES&query=' + encodeURIComponent(tituloBusqueda);

          if (yearBusqueda) {
            parametrosBuscar += tipoBuscar === 'tv'
              ? '&first_air_date_year=' + encodeURIComponent(yearBusqueda)
              : '&year=' + encodeURIComponent(yearBusqueda);
          }

          var resultadoBuscar = await tmdbJson(
            rutaBuscar,
            parametrosBuscar
          );

          var resultadosBuscar = resultadoBuscar &&
            Array.isArray(resultadoBuscar.results)
            ? resultadoBuscar.results
            : [];

          var mejorResultado = null;
          var mejorPuntaje = -999;

          for (var ri = 0; ri < resultadosBuscar.length; ri++) {
            var candidato = resultadosBuscar[ri] || {};
            var tituloCandidato = normalizarTituloKey(
              candidato.title || candidato.name || ''
            );

            if (!tituloCandidato) continue;

            var fechaCandidato =
              candidato.release_date ||
              candidato.first_air_date ||
              '';

            var yearCandidato = fechaCandidato
              ? String(fechaCandidato).slice(0, 4)
              : null;

            var puntaje = 0;

            // Coincidencia exacta del título.
            if (tituloCandidato === tituloNormalizado) {
              puntaje += 100;
            } else if (
              tituloCandidato.indexOf(tituloNormalizado) === 0 ||
              tituloNormalizado.indexOf(tituloCandidato) === 0
            ) {
              puntaje += 50;
            } else if (
              tituloCandidato.indexOf(tituloNormalizado) !== -1 ||
              tituloNormalizado.indexOf(tituloCandidato) !== -1
            ) {
              puntaje += 25; // parcial débil
            } else {
              continue;
            }

            // Dar prioridad al año correcto.
            if (yearBusqueda && yearCandidato) {
              if (yearBusqueda === yearCandidato) {
                puntaje += 100;
              } else {
                puntaje -= 120;
              }
            }

            if (/world premiere|special look|mesa redonda|cast roundtable/i.test(String(candidato.title || candidato.name || ''))) {
              puntaje -= 150;
            }
            var vc = Number(candidato.vote_count || 0);
            if (vc >= 100) puntaje += 15;
            else if (vc >= 20) puntaje += 8;
            else if (vc > 0 && vc < 10) puntaje -= 10;

            if (candidato.poster_path) puntaje += 5;
            if (candidato.overview) puntaje += 2;

            if (puntaje > mejorPuntaje) {
              mejorPuntaje = puntaje;
              mejorResultado = candidato;
            }
          }

          // Solo match fuerte: exacto+año o muy alta similitud
          if (mejorResultado && mejorPuntaje >= 120) {
            tmdbId = mejorResultado.id;
            mediaType = tipoBuscar;
          }
        }
      }
    }

    // Si IMDb y la búsqueda por título no encontraron nada, salir.
    if (!tmdbId) return detalle;

    var data = await tmdbJson(mediaType + '/' + encodeURIComponent(String(tmdbId)), 'language=es-ES');
    // Si el ID venía de la fuente pero el tipo no coincide, probar el tipo contrario.
    if (!data || (!data.poster_path && !data.backdrop_path && !data.title && !data.name)) {
      var alternateType = mediaType === 'tv' ? 'movie' : 'tv';
      var alternate = await tmdbJson(alternateType + '/' + encodeURIComponent(String(tmdbId)), 'language=es-ES');
      if (alternate && (alternate.poster_path || alternate.backdrop_path || alternate.title || alternate.name)) {
        data = alternate;
        mediaType = alternateType;
      }
    }
    if (!data) return detalle;

    // Validar que el ID TMDB corresponde al título/año del detalle (evita portada ajena)
    try {
      var tituloDet = normalizarTituloKey(
        String(detalle.titulo || detalle.title || '')
          .replace(/\(\d{4}\)/g, '')
          .replace(/\s+/g, ' ')
          .trim()
      );
      var tituloTmdb = normalizarTituloKey(data.title || data.name || '');
      var origTmdb = normalizarTituloKey(data.original_title || data.original_name || '');
      var yearDet = detalle.year ? String(detalle.year).match(/(19|20)\d{2}/) : null;
      yearDet = yearDet ? yearDet[0] : null;
      var yearTmdb = String(data.release_date || data.first_air_date || '').slice(0, 4);
      var okTitle =
        !tituloDet ||
        tituloDet === tituloTmdb ||
        tituloDet === origTmdb ||
        (tituloTmdb && (tituloDet.indexOf(tituloTmdb) === 0 || tituloTmdb.indexOf(tituloDet) === 0)) ||
        (origTmdb && (tituloDet.indexOf(origTmdb) === 0 || origTmdb.indexOf(tituloDet) === 0));
      // tokens compartidos (mín. 2 palabras significativas)
      if (!okTitle && tituloDet && (tituloTmdb || origTmdb)) {
        var tokA = tituloDet.split(' ').filter(function (w) { return w.length > 2; });
        var tokB = (tituloTmdb + ' ' + origTmdb).split(' ').filter(function (w) { return w.length > 2; });
        var shared = 0;
        for (var si = 0; si < tokA.length; si++) if (tokB.indexOf(tokA[si]) !== -1) shared++;
        okTitle = shared >= Math.min(2, tokA.length) && shared >= Math.ceil(tokA.length * 0.6);
      }
      var okYear = !yearDet || !yearTmdb || yearDet === yearTmdb;
      if (!okTitle || !okYear) {
        // ID de fuente incorrecto → no pintar imágenes de otra obra
        tmdbId = null;
        data = null;
      }
    } catch (eVal) {}

    // Si el ID era inválido, reintentar búsqueda por título limpio
    if (!data || !tmdbId) {
      var tituloBusqueda2 = String(detalle.titulo || detalle.title || '')
        .replace(/\(\d{4}\)/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      var tituloOrig2 = String(detalle.titulo_original || '').replace(/\(\d{4}\)/g, '').trim();
      var yearB2 = yearDet || (detalle.year ? String(detalle.year).match(/(19|20)\d{2}/) : null);
      yearB2 = yearB2 ? (Array.isArray(yearB2) ? yearB2[0] : yearB2) : null;
      var queries2 = [];
      if (tituloBusqueda2) queries2.push(tituloBusqueda2);
      if (tituloOrig2 && queries2.indexOf(tituloOrig2) === -1) queries2.push(tituloOrig2);
      // Preferir inglés si el título ES es "Vengadores: ..."
      if (/vengadores/i.test(tituloBusqueda2)) {
        queries2.unshift(tituloBusqueda2.replace(/vengadores/ig, 'Avengers'));
      }
      for (var q2i = 0; q2i < queries2.length && !tmdbId; q2i++) {
        var q2 = queries2[q2i];
        var params2 = 'language=es-ES&query=' + encodeURIComponent(q2);
        if (yearB2) params2 += '&year=' + encodeURIComponent(yearB2);
        var res2 = await tmdbJson(mediaType === 'tv' ? 'search/tv' : 'search/movie', params2);
        var lista2 = (res2 && res2.results) || [];
        var best2 = null;
        var sc2 = -999;
        var qn2 = normalizarTituloKey(q2);
        for (var r2i = 0; r2i < lista2.length; r2i++) {
          var c2 = lista2[r2i] || {};
          var ct2 = normalizarTituloKey(c2.title || c2.name || '');
          var co2 = normalizarTituloKey(c2.original_title || c2.original_name || '');
          var cy2 = String(c2.release_date || c2.first_air_date || '').slice(0, 4);
          var s2 = 0;
          if (ct2 === qn2 || co2 === qn2) s2 += 200;
          else if (ct2.indexOf(qn2) !== -1 || qn2.indexOf(ct2) !== -1) s2 += 40;
          else continue;
          if (yearB2 && cy2) s2 += (yearB2 === cy2 ? 100 : -120);
          if (/world premiere|special look|mesa redonda/i.test(String(c2.title || c2.name || ''))) s2 -= 150;
          s2 += Math.min(20, Math.floor(Number(c2.vote_count || 0) / 50));
          if (s2 > sc2) { sc2 = s2; best2 = c2; }
        }
        if (best2 && sc2 >= 150) {
          tmdbId = best2.id;
          data = await tmdbJson(mediaType + '/' + encodeURIComponent(String(tmdbId)), 'language=es-ES');
        }
      }
      if (!data || !tmdbId) return detalle;
    }

    detalle.tmdb_id = tmdbId;

    var poster = tmdbImage(data && data.poster_path, 'w500');
    var backdrop = tmdbImage(data && data.backdrop_path, 'w1280');
    var images = null;
    // Siempre pedir imágenes para logo ES/EN correcto
    images = await tmdbJson(
      mediaType + '/' + encodeURIComponent(String(tmdbId)) + '/images',
      'include_image_language=es,null,en'
    );
    if (images) {
      if (!poster && Array.isArray(images.posters)) {
        for (var pi = 0; pi < images.posters.length; pi++) {
          poster = tmdbImage(images.posters[pi] && images.posters[pi].file_path, 'w500');
          if (poster) break;
        }
      }
      if (!backdrop && Array.isArray(images.backdrops)) {
        for (var bi = 0; bi < images.backdrops.length; bi++) {
          backdrop = tmdbImage(images.backdrops[bi] && images.backdrops[bi].file_path, 'w1280');
          if (backdrop) break;
        }
      }
      // Logo: preferir español, luego en, luego null
      if (Array.isArray(images.logos) && images.logos.length) {
        var logoPick = null;
        var orderLang = ['es', 'en', null];
        for (var oli = 0; oli < orderLang.length && !logoPick; oli++) {
          var wantLang = orderLang[oli];
          for (var li = 0; li < images.logos.length; li++) {
            var lg = images.logos[li];
            if (!lg || !lg.file_path) continue;
            var lang = lg.iso_639_1 == null ? null : lg.iso_639_1;
            if (wantLang === null ? (lang == null || lang === '') : lang === wantLang) {
              logoPick = tmdbImage(lg.file_path, 'w500');
              if (logoPick) break;
            }
          }
        }
        if (!logoPick) {
          logoPick = tmdbImage(images.logos[0].file_path, 'w500');
        }
        if (logoPick) detalle.logo = logoPick;
      }
    }
    // Imágenes oficiales TMDB: siempre sobreescribir si el match es válido
    if (poster) {
      detalle.portada_tmdb = poster;
      detalle.portada = poster;
      detalle.poster_source = 'tmdb';
      // NO meter TMDB en portada_imdb
      if (detalle.portada_imdb && /image\.tmdb\.org/i.test(String(detalle.portada_imdb))) {
        delete detalle.portada_imdb;
      }
    }
    if (backdrop) {
      detalle.backdrop = backdrop;
      detalle.backdrop_tmdb = backdrop;
    }
    // Rellenar overview/fecha solo si faltan o son basura
    if (data.overview && (!detalle.descripcion || String(detalle.descripcion).length < 40)) {
      detalle.descripcion = data.overview;
    }
    if (data.release_date || data.first_air_date) {
      var rel = data.release_date || data.first_air_date;
      if (!detalle.fecha_estreno) detalle.fecha_estreno = rel;
      if (!detalle.year) detalle.year = String(rel).slice(0, 4);
    }
    if (data.vote_average != null && (detalle.rating == null || detalle.rating_source === 'fuente')) {
      // no pisar IMDb real; solo si no hay rating
      if (detalle.rating == null && detalle.calificacion == null) {
        detalle.rating = data.vote_average;
        detalle.calificacion = data.vote_average;
        detalle.rating_source = 'tmdb';
      }
    }
    if (data.original_title || data.original_name) {
      detalle.titulo_original = data.original_title || data.original_name;
    }
  } catch (e) {
    // Si TMDB falla, no sustituir las imágenes por MetaHub ni por WebP.
  }
  return detalle;
}

/** tvymas desactivado — meta sale del scrape de cada página */
async function buscarMetaTmdb(query) {
  return [];
}

/** tvymas desactivado */
async function fetchDetalleTmdbMeta(slugOrTitle, tipoHint) {
  return null;
}

/** Completa tmdb_id / status / descripción / votos usando IMDb ID (find + detail). */
async function completarDesdeTmdbPorImdbId(imdbId, tipoHint) {
  var key = __TMDB_KEY__ || null;
  if (!key || !imdbId || String(imdbId).indexOf('tt') !== 0) return null;
  try {
    var findUrl = 'https://api.themoviedb.org/3/find/' + encodeURIComponent(imdbId)
      + '?api_key=' + encodeURIComponent(key)
      + '&external_source=imdb_id&language=es-ES';
    var res = await fetchWithTimeout(findUrl, { headers: { Accept: 'application/json' } }, 9000);
    if (!res || !res.ok) return null;
    var data = await res.json();
    var isTv = normalizarTipoKey(tipoHint) === 'serie' || normalizarTipoKey(tipoHint) === 'anime';
    var hit = null;
    var mediaType = null;
    if (isTv) {
      if (data.tv_results && data.tv_results.length) { hit = data.tv_results[0]; mediaType = 'tv'; }
      else if (data.movie_results && data.movie_results.length) { hit = data.movie_results[0]; mediaType = 'movie'; }
    } else {
      if (data.movie_results && data.movie_results.length) { hit = data.movie_results[0]; mediaType = 'movie'; }
      else if (data.tv_results && data.tv_results.length) { hit = data.tv_results[0]; mediaType = 'tv'; }
    }
    if (!hit || !hit.id) return null;

    var detUrl = 'https://api.themoviedb.org/3/' + mediaType + '/' + hit.id
      + '?api_key=' + encodeURIComponent(key) + '&language=es-ES';
    var res2 = await fetchWithTimeout(detUrl, { headers: { Accept: 'application/json' } }, 9000);
    if (!res2 || !res2.ok) {
      return {
        tmdb_id: hit.id,
        descripcion: hit.overview || null,
        votos: hit.vote_count || null,
        calificacion: hit.vote_average != null ? Number(hit.vote_average) : null,
        status: null,
        fecha_estreno: hit.release_date || hit.first_air_date || null,
        year: (hit.release_date || hit.first_air_date || '').slice(0, 4) || null
      };
    }
    var d = await res2.json();
    var release = d.release_date || d.first_air_date || null;
    return {
      tmdb_id: d.id || hit.id,
      descripcion: d.overview || hit.overview || null,
      votos: d.vote_count != null ? d.vote_count : (hit.vote_count || null),
      calificacion: d.vote_average != null ? Number(d.vote_average) : null,
      status: d.status || null,
      fecha_estreno: release,
      year: release ? String(release).slice(0, 4) : null,
      backdrop: d.backdrop_path ? ('https://image.tmdb.org/t/p/w780' + d.backdrop_path) : null,
      titulo_original: d.original_title || d.original_name || null
    };
  } catch (e) {
    return null;
  }
}

/** Extrae meta limpia desde un ítem de búsqueda tvymas (sin campos duplicados) */
function mapMetaFromSearchItem(it) {
  if (!it) return null;
  var poster = it.tmdb_poster || it.image || it.poster_tmdb || null;
  var overview = it.tmdb_overview || it.overview || it.description || null;
  var genres = it.tmdb_genres || it.genres || it.genres_tmdb || null;
  var rating = it.tmdb_rating || it.rating || null;
  var release = it.tmdb_release_date || it.release_date || null;
  return {
    tmdb_id: it.tmdb_id || null,
    titulo_tmdb: it.title || it.titulo || null,
    portada_tmdb: poster,
    backdrop: it.backdrop || null,
    calificacion: rating != null ? Number(rating) : null,
    descripcion: overview,
    generos: Array.isArray(genres) ? genres : (genres ? [genres] : []),
    fecha_estreno: release,
    year: release ? String(release).slice(0, 4) : null,
    titulo_original: it.original_title || null,
    votos: it.votes || null,
    duracion: it.runtime || null,
    status: it.status || null,
    tagline: it.tagline || null,
    imdb_id: it.imdb_id || null,
    slug_tmdb: it.slug || null
  };
}

/**
 * Aplica metadata al resultado.
 * Para PelisPlus, IMDb es la fuente preferida de portada; TMDB queda como
 * respaldo. Para las demás fuentes solo reemplaza portadas ausentes/sospechosas.
 */
/**
 * ¿La meta de IMDb/OMDb corresponde al ítem?
 * Evita poner el poster de "One Piece" en "One Piece Film: Red" / Heroines / 3D2Y.
 */
function metaCoincideConItem(item, meta) {
  if (!item || !meta) return false;
  var tItem = normalizarTituloKey(
    (item.titulo || '') + ' ' + (item.titulo_original || '') + ' ' + String(item.slug || '').replace(/-/g, ' ')
  );
  var tMeta = normalizarTituloKey(
    (meta.titulo_tmdb || '') + ' ' + (meta.titulo_original || '')
  );
  if (!tItem || !tMeta) return false;  
  if (tItem === tMeta) return true;

  // Títulos muy cortos (1–2 tokens): comparar enteros, no extras
  var tokensItem = tItem.split(/\s+/).filter(Boolean);
  var tokensMeta = tMeta.split(/\s+/).filter(Boolean);
  if (tokensItem.length <= 2 && tokensMeta.length <= 2) {
    if (tItem === tMeta) return true;
    if (tMeta.indexOf(tItem) !== -1 || tItem.indexOf(tMeta) !== -1) return true;
  }

  var yItem = extraerYearItem(item);
  var yMetaRaw = meta.year || (meta.fecha_estreno ? String(meta.fecha_estreno) : null);
  var yMeta = yMetaRaw ? (String(yMetaRaw).match(/(19|20)\d{2}/) || [])[0] : null;

  // Año: solo 4 dígitos (1999– → 1999)
  if (yItem && yMeta && String(yItem) !== String(yMeta)) return false;

  if (tItem === tMeta) {
    // Título idéntico + año OK (o sin año en ítem) → coincide
    return true;
  }

 /* var STOP = {
    one:1, piece:1, the:1, and:1, film:1, movie:1, special:1, episode:1,
    anime:1, series:1, season:1, part:1
  };*/
    
  var STOP = {
    // NO poner one / piece (rompe "One Piece")
    the: 1, and: 1, film: 1, movie: 1, special: 1, episode: 1,
    anime: 1, series: 1, season: 1, part: 1,
    // artículos ES
    una: 1, uno: 1, los: 1, las: 1, del: 1, de: 1, la: 1, el: 1
  };
  function extras(t) {
    return t.split(/\s+/).filter(function (w) { return w.length >= 3 && !STOP[w]; });
  }
  var eItem = extras(tItem);
  var eMeta = extras(tMeta);

  if (!eItem.length) return false;

  var shared = 0;
  for (var i = 0; i < eItem.length; i++) {
    if (tMeta.indexOf(eItem[i]) !== -1) shared++;
  }
  if (shared === 0) return false;

  // 1–2 palabras clave: deben coincidir TODAS (no solo "maldicion")
  if (eItem.length <= 2) {
    if (shared < eItem.length) return false;
  } else {
    if (shared < Math.ceil(eItem.length * 0.7)) return false;
  }

  // Si el meta trae muchas palabras de otra obra → rechazar
  var extraMeta = 0;
  for (var j = 0; j < eMeta.length; j++) {
    if ((tItem || '').indexOf(eMeta[j]) === -1 &&
        (typeof tSlug !== 'undefined' ? (tSlug || '') : '').indexOf(eMeta[j]) === -1) {
      extraMeta++;
    }
  }
  if (extraMeta >= 2 && shared < eItem.length) return false;

  return true;
}

function aplicarMetaAResultadoBusqueda(item, meta) {
  if (!item || !meta) return item;

  
  var coincide = metaCoincideConItem(item, meta);
  // Mismo año + imdb → aceptar (La captura / Facing El Chapo, Vértigo 2 / Fall 2)
 // var yIt0 = extraerYearItem(item);
  //var yMt0 = meta.year || (meta.fecha_estreno ? String(meta.fecha_estreno).slice(0, 4) : null);
//  if (!coincide && meta.imdb_id && yIt0 && yMt0 && String(yIt0) === String(yMt0)) {
 //   coincide = true;
 // }
//  var sinPortada = !item.portada || (typeof esPortadaSospechosa === 'function' && esPortadaSospechosa(item.portada));

  // Mismo año + imdb: traducciones OK; otra obra con palabras distintas → NO
  // Mismo año + imdb: SOLO si hay solape de título, actores o sinopsis
  // (evita The Brink of War → The Dog Stars solo por año 2026)
  var yIt0 = extraerYearItem(item);
  var yMt0 = meta.year || (meta.fecha_estreno ? String(meta.fecha_estreno).slice(0, 4) : null);
  if (!coincide && meta.imdb_id && yIt0 && yMt0 && String(yIt0) === String(yMt0)) {
    function extrasX(t) {
      return normalizarTituloKey(t || '')
        .split(/\s+/)
        .filter(function (w) {
          return w.length >= 3 &&
            !/^(the|and|film|movie|una|uno|los|las|del|de|la|el|por|para|with)$/i.test(w);
        });
    }
    var tLoc =
      (item.titulo || '') + ' ' +
      (item.titulo_original || '') + ' ' +
      String(item.slug || '').replace(/-/g, ' ');
    var tMeta = (meta.titulo_original || '') + ' ' + (meta.titulo_tmdb || '');
    var eLoc = extrasX(tLoc);
    var eMeta = extrasX(tMeta);
    var tMetaN = normalizarTituloKey(tMeta);
    var tLocN = normalizarTituloKey(tLoc);

    var sharedX = 0;
    var missingX = 0;
    for (var xi = 0; xi < eLoc.length; xi++) {
      if (tMetaN.indexOf(eLoc[xi]) !== -1) sharedX++;
      else missingX++;
    }
    var extraX = 0;
    for (var xj = 0; xj < eMeta.length; xj++) {
      if (tLocN.indexOf(eMeta[xj]) === -1) extraX++;
    }

    // Actores de la fuente en la descripción/meta
    var actHits = 0;
    if (Array.isArray(item.actores) && (meta.descripcion || meta.titulo_original)) {
      var dL = String(meta.descripcion || '').toLowerCase() + ' ' + String(meta.titulo_original || '').toLowerCase();
      for (var ai = 0; ai < Math.min(item.actores.length, 8); ai++) {
        var ap = String(item.actores[ai] || '').split(/\s+/);
        var last = ap[ap.length - 1] || '';
        if (last.length >= 4 && dL.indexOf(last.toLowerCase()) !== -1) actHits++;
      }
    }

    var simDesc = 0;
    if (item.descripcion && meta.descripcion &&
      String(item.descripcion).length > 40 && String(meta.descripcion).length > 40) {
      simDesc = similitudDescripcion(item.descripcion, meta.descripcion);
    }

    // REGLA ESTRICTA:
    // - 0 palabras en común → solo actores (>=2) o sinopsis parecida
    // - algunas en común → OK si no hay conflicto fuerte
    if (sharedX === 0) {
      if (actHits >= 2 || simDesc >= 0.18) coincide = true;
      // si no: se queda false (Dog Stars no pasa)
    } else {
      var conflictoTitulo = missingX >= 1 && extraX >= 2 && sharedX < Math.ceil(eLoc.length / 2);
      if (!conflictoTitulo) {
        coincide = true;
      } else if (actHits >= 1 || simDesc >= 0.12) {
        coincide = true;
      }
    }
  }
  var sinPortada = !item.portada || (typeof esPortadaSospechosa === 'function' && esPortadaSospechosa(item.portada));


  
  // Soft poster: solo si NO hay conflicto de año (evita portada 2012 en película 2026)
  if (!coincide) {
    // Anime: mismo título normalizado → aceptar rating/imdb aunque el año venga "1999–"
    var tA0 = normalizarTituloKey(item.titulo || '');
    var tB0 = normalizarTituloKey(meta.titulo_tmdb || meta.titulo_original || '');
    var esAnimeItem = /anime/i.test(String(item.tipo || item.fuente || ''));
    if (esAnimeItem && tA0 && tB0 && tA0 === tB0) {
      if (meta.calificacion != null && item.calificacion == null) {
        item.calificacion = meta.calificacion;
        item.rating = meta.calificacion;
        item.rating_source = meta.rating_source || 'imdb';
      }
      if (meta.imdb_id && !item.imdb_id) item.imdb_id = meta.imdb_id;
      if (meta.votos && !item.votos) item.votos = meta.votos;
      if (meta.portada_imdb) {
        item.portada_imdb = meta.portada_imdb;
        if (!item.portada_fuente_raw && item.portada && !esPortadaMetahub(item.portada)) {
          item.portada_fuente_raw = item.portada;
        }
        if ((!item.portada || esPortadaSospechosa(item.portada) || esPortadaMetahub(item.portada)) && !item.portada_fuente_raw) {
          item.portada = meta.portada_imdb;
          item.poster_source = 'imdb';
        } else if (item.portada_fuente_raw) {
          item.portada = item.portada_fuente_raw;
          item.poster_source = String(item.fuente || 'fuente');
        }
      }
      return item;
    }

    // Soft poster: solo si NO hay conflicto de año
    var yItemSoft = extraerYearItem(item);
    var yMetaSoft = meta.year || (meta.fecha_estreno ? String(meta.fecha_estreno).slice(0, 4) : null);
    var ySoft = yMetaSoft ? (String(yMetaSoft).match(/(19|20)\d{2}/) || [])[0] : null;
    var yearSoftOk = !yItemSoft || !ySoft || String(yItemSoft) === String(ySoft);
    var sinPortada = !item.portada || (typeof esPortadaSospechosa === 'function' && esPortadaSospechosa(item.portada));
    if (sinPortada && yearSoftOk) {
      var tA = normalizarTituloKey(item.titulo || '');
      var tB = normalizarTituloKey(meta.titulo_tmdb || meta.titulo_original || '');
      if (tA && tB && (tA === tB || tA.indexOf(tB) === 0 || tB.indexOf(tA) === 0)) {
        if (meta.portada_imdb && esPortadaUrlValida(meta.portada_imdb)) {
          item.portada_imdb = meta.portada_imdb;
          if (!item.portada_fuente_raw && item.portada && !esPortadaMetahub(item.portada)) {
            item.portada_fuente_raw = item.portada;
          }
          if (!item.portada || esPortadaMetahub(item.portada) || esPortadaSospechosa(item.portada)) {
            // sin portada de fuente → metahub
            if (!item.portada_fuente_raw) {
              item.portada = meta.portada_imdb;
              item.poster_source = 'imdb';
            }
          }
        } else if (meta.portada_tmdb && esPortadaUrlValida(meta.portada_tmdb)) {
          item.portada_tmdb = meta.portada_tmdb;
          if (!item.portada || esPortadaMetahub(item.portada)) {
            if (!item.portada_fuente_raw) {
              item.portada = meta.portada_tmdb;
              item.poster_source = 'tmdb';
            }
          }
        }
      }
    }
    return item;
  }

  // Evitar cruzar metadata de obras con años distintos (remakes)
  var itemYear = extraerYearItem(item);
  var metaYearRaw = meta.year || meta.fecha_estreno || null;
  var metaYear = metaYearRaw ? (String(metaYearRaw).match(/(19|20)\d{2}/) || [])[0] : null;
  var yearConflict = itemYear && metaYear && String(itemYear) !== String(metaYear);
  if (yearConflict) {
    var tSame =
      normalizarTituloKey(item.titulo || '') ===
      normalizarTituloKey(meta.titulo_tmdb || meta.titulo_original || '');
    // Mismo título → no anular rating/imdb (solo años raros tipo 1999–)
    if (!tSame) {
      meta = {
        descripcion: meta.descripcion,
        generos: meta.generos,
        calificacion: null,
        votos: null,
        year: null,
        fecha_estreno: null,
        tmdb_id: null,
        imdb_id: null,
        portada_imdb: null,
        portada_tmdb: null,
        backdrop: null,
        titulo_tmdb: meta.titulo_tmdb,
        titulo_original: meta.titulo_original
      };
    }
  }

  if (meta.tmdb_id) item.tmdb_id = meta.tmdb_id;
  if (meta.imdb_id) item.imdb_id = meta.imdb_id;
  if (meta.estado && !item.estado) item.estado = meta.estado;
  if (meta.en_emision != null && item.en_emision == null) item.en_emision = meta.en_emision;
  if (meta.finalizado != null && item.finalizado == null) item.finalizado = meta.finalizado;
  if (meta.status && !item.estado) {
    var stAp = normalizarEstadoEmision(meta.status);
    if (stAp.estado) {
      item.estado = stAp.estado;
      if (item.en_emision == null) item.en_emision = stAp.en_emision;
      if (item.finalizado == null) item.finalizado = stAp.finalizado;
    }
  }
  if (meta.titulo_tmdb) item.titulo_tmdb = meta.titulo_tmdb;
  if (coincide && meta.titulo_original) {
    // Solo aceptar titulo_original de meta si coincide con slug o título local
    if (meta.titulo_original) {
      var okOrig = tituloOriginalEsCoherente(
        meta.titulo_original,
        item.slug,
        item.titulo || item.nombre
      );
      if (okOrig) {
        if (!item.titulo_original || !tituloOriginalEsCoherente(item.titulo_original, item.slug, item.titulo)) {
          item.titulo_original = meta.titulo_original;
        } 
      }
  // si !okOrig → no tocar item.titulo_original
    }
  }

  // Portada: preferir IMDb cuando el match es válido (año OK)
  var yItemP = extraerYearItem(item);
  var yMetaP = meta.year || (meta.fecha_estreno ? String(meta.fecha_estreno).slice(0, 4) : null);
  var yearOkPoster = !yItemP || !yMetaP || String(yItemP) === String(yMetaP);
  if (coincide && yearOkPoster) {
    if (meta.portada_imdb && esPortadaUrlValida(meta.portada_imdb)) {
      item.portada_imdb = meta.portada_imdb;
      // IMDb portada prioritaria
      item.portada = meta.portada_imdb;
      item.poster_source = 'imdb';
    }
    if (meta.portada_tmdb && esPortadaUrlValida(meta.portada_tmdb) && !esPortadaSospechosa(meta.portada_tmdb)) {
      item.portada_tmdb = meta.portada_tmdb;
      if (!item.portada || esPortadaSospechosa(item.portada)) {
        item.portada = meta.portada_tmdb;
        item.poster_source = 'tmdb';
      }
    }
    if (!item.portada || esPortadaSospechosa(item.portada)) {
      var portadaPreferida = elegirPortadaPreferida(item, meta);
      if (portadaPreferida) {
        item.portada = portadaPreferida;
        item.poster_source = esPortadaImdb(portadaPreferida) ? 'imdb' :
          (/image\.tmdb\.org/i.test(portadaPreferida) ? 'tmdb' : String(item.fuente || 'fuente'));
      }
    }
  }

  if (meta.backdrop && esPortadaUrlValida(meta.backdrop) && !/media-amazon|amazon\.com/i.test(meta.backdrop)) {
    item.backdrop = meta.backdrop;
  }

  // Match OK → datos IMDb tienen prioridad (rating, votos, id)
  var yItemA = extraerYearItem(item);
  var yMetaA = meta.year || (meta.fecha_estreno ? String(meta.fecha_estreno).slice(0, 4) : null);
  var yearOkMeta = !yItemA || !yMetaA || String(yItemA) === String(yMetaA);
  var simOk = true;
  if (item.descripcion && meta.descripcion && String(item.descripcion).length > 50 && String(meta.descripcion).length > 50) {
    var simD = similitudDescripcion(item.descripcion, meta.descripcion);
    // Si hay año coincidente, ser más permisivo (título IMDb puede diferir)
    if (yearOkMeta && yItemA) simOk = simD >= 0.05 || !meta.descripcion;
    else if (simD < 0.12) simOk = false;
  }
  if (yearOkMeta && simOk) {
    // Calificación IMDb: preferir siempre la de IMDb cuando hay match
    if (meta.calificacion != null && !isNaN(Number(meta.calificacion))) {
      item.calificacion = normalizarCalificacion(meta.calificacion);
    }
    if (meta.votos) item.votos = meta.votos;
    if (meta.imdb_id) item.imdb_id = meta.imdb_id;
  }

  // Descripción: siempre la de la fuente; meta solo si no hay
  var descFuente = String(item.descripcion_fuente || item.descripcion || '').trim();
  if (descFuente) {
    item.descripcion = descFuente;
  } else if (meta.descripcion) {
    item.descripcion = meta.descripcion;
  }


  // Géneros: preferir IMDb (ya en español) si el match es bueno
  if (yearOkMeta && simOk && meta.generos && meta.generos.length) {
    item.generos = meta.generos;
    item.genero = meta.generos.join(', ');
  } else if (meta.generos && meta.generos.length && (!item.generos || !item.generos.length) && !item.genero) {
    item.generos = meta.generos;
    item.genero = meta.generos.join(', ');
  }

  // Año: la FUENTE manda. Meta solo si falta.
  if (!item.year) {
    if (meta.fecha_estreno) {
      item.fecha_estreno = meta.fecha_estreno;
      item.year = String(meta.fecha_estreno).slice(0, 4);
    } else if (meta.year) {
      item.year = String(meta.year).slice(0, 4);
    } else {
      var yFlex = extraerYearFlexible(item.titulo, item.slug, null);
      if (yFlex) item.year = yFlex;
    }
  } else if (!item.fecha_estreno && meta.fecha_estreno) {
    // Conservar year fuente; opcionalmente fecha si el año coincide
    var my = String(meta.fecha_estreno).slice(0, 4);
    if (String(item.year) === my) item.fecha_estreno = meta.fecha_estreno;
  }

  if (meta.duracion && !item.duracion) item.duracion = meta.duracion;
  if (meta.duracion_texto && !item.duracion_texto) item.duracion_texto = meta.duracion_texto;
  if (meta.certificacion && !item.certificacion) item.certificacion = meta.certificacion;
  if (meta.status) item.status = meta.status;
  if (meta.tagline) item.tagline = meta.tagline;

  return item;
}



/** ¿El original de meta/fuente encaja con el slug? (evita "The Dog Stars" en the-brink-of-war) */
function tituloOriginalEsCoherente(tituloOrig, slug, tituloLocal) {
  if (!tituloOrig) return false;
  var o = normalizarTituloKey(tituloOrig);
  var s = normalizarTituloKey(String(slug || '').replace(/-/g, ' '));
  var t = normalizarTituloKey(tituloLocal || '');
  if (!o) return false;
  // Coincide con slug
  if (s && (o === s || o.indexOf(s) !== -1 || s.indexOf(o) !== -1)) return true;
  // Tokens del slug en el original
  if (s) {
    var toks = s.split(/\s+/).filter(function (w) { return w.length >= 3; });
    var hit = 0;
    for (var i = 0; i < toks.length; i++) {
      if (o.indexOf(toks[i]) !== -1) hit++;
    }
    //if (toks.length && hit >= Math.ceil(toks.length * 0.6)) return true;
    if (toks.length) {
  // Títulos cortos: todos los tokens importantes deben coincidir.
      if (toks.length <= 3) {
        if (hit === toks.length) return true;
      } else {
    // Títulos largos: permitir pequeñas diferencias.
        if (hit >= Math.ceil(toks.length * 0.8)) return true;
      }
    }
  }
  // Muy parecido al título local (misma obra en otro idioma)
  if (t && (o === t || t.indexOf(o) !== -1 || o.indexOf(t) !== -1)) return true;
  return false;
}
/**
 * Variantes de query para maximizar hits en IMDb/OMDb.
 * Títulos JP largos: "One Piece 3D2Y: Ace no Shi wo Koete!..."
 * → "One Piece 3D2Y", "3D2Y", primeras palabras latinas, etc.
 */
function variantesTitulo(titulo) {
  var base = String(titulo || '')
    .replace(/\(\d{4}\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return [];
  var out = [];
  function add(v) {
    v = String(v || '').replace(/\s+/g, ' ').trim();
    if (!v || v.length < 2) return;
    if (out.indexOf(v) === -1) out.push(v);
  }
  add(base);
  add(base.replace(/[！!？?¡¿]/g, ' '));
  add(base.replace(/\./g, ''));
  add(base.replace(/\bvs\.?\b/gi, ' '));
  add(base.split(/[:：]/)[0].trim());
  add(base.replace(/^(el|la|los|las|the|a|an)\s+/i, ''));

  // Códigos / subtítulos conocidos de franquicia
  var codeM = base.match(/\b(3[Dd]2[Yy]|Film\s*:?\s*Red|Film\s*:?\s*Gold|Film\s*:?\s*Z|Stampede|Strong World|Heart of Gold|Episode of [A-Za-z]+|Fan Letter|Heroines|Estampida)\b/i);
  if (codeM) {
    add('One Piece ' + codeM[1]);
    add(codeM[1]);
    if (/3[Dd]2[Yy]/i.test(codeM[1])) {
      add('One Piece 3D2Y');
      add('One Piece: 3D2Y');
    }
  }

  var words = base.split(/\s+/).filter(Boolean);
  var latinWords = words.filter(function (w) {
    return /[A-Za-z0-9]/.test(w) && !/^(no|wo|to|ni|ga|wa|de|o|e|na|mo)$/i.test(w);
  });
  if (latinWords.length >= 2) {
    add(latinWords.slice(0, 4).join(' '));
    add(latinWords.slice(0, 6).join(' '));
  }
  if (words.length > 3) {
    add(words.slice(0, 3).join(' '));
    add(words.slice(0, 5).join(' '));
  }
  var ascii = base.replace(/[^\x00-\x7F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (ascii && ascii !== base) add(ascii);

  return out;
}

function elegirMejorMeta(metas, titulo) {
  if (!metas || !metas.length) return null;
  var key = normalizarTituloKey(titulo);
  var best = null;
  var bestScore = -1;
  for (var i = 0; i < metas.length; i++) {
    var k = normalizarTituloKey(metas[i].title || metas[i].titulo || metas[i].Title || '');
    var score = 0;
    if (k === key) score = 100;
    else if (k.indexOf(key) !== -1 || key.indexOf(k) !== -1) score = 50;
    else {
      var a = key.split(' ');
      var b = k.split(' ');
      var common = 0;
      for (var ti = 0; ti < a.length; ti++) {
        if (a[ti].length > 2 && b.indexOf(a[ti]) !== -1) common++;
      }
      score = common * 10;
    }
    if (score > bestScore) {
      bestScore = score;
      best = metas[i];
    }
  }
  if (!best || bestScore < 10) return null;
  return best;
}

/** OMDb (fallback gratuito). Posters de Amazon se tratan como portada_imdb. */
async function buscarMetaOmdb(titulo) {
  var q = String(titulo || '').replace(/\(\d{4}\)/g, '').trim();
  if (!q) return null;
  try {
    var url = 'https://www.omdbapi.com/?t=' + encodeURIComponent(q) +
      '&type=series&apikey=' + encodeURIComponent(__OMDB_KEY__) + '&plot=full';
    var res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    var d = await res.json();

    if (!d || d.Response === 'False') {
      url = 'https://www.omdbapi.com/?t=' + encodeURIComponent(q) +
        '&apikey=' + encodeURIComponent(__OMDB_KEY__) + '&plot=full';
      res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      d = await res.json();
    }
    if (!d || d.Response === 'False') return null;

    
    var genres = d.Genre ? d.Genre.split(',').map(function (g) { return g.trim(); }) : [];
    var year = d.Year ? String(d.Year).slice(0, 4) : null;
    var released = d.Released && d.Released !== 'N/A' ? d.Released : null;
    var fecha = null;
    if (released) {
      var dt = new Date(released);
      if (!isNaN(dt.getTime())) fecha = dt.toISOString().slice(0, 10);
    }
    var posterRaw = d.Poster && d.Poster !== 'N/A' ? d.Poster : null;
    var posterNorm = posterRaw ? (typeof normalizarPosterImdb === 'function' ? normalizarPosterImdb(posterRaw) : posterRaw) : null;
    var esAmazon = posterNorm && /media-amazon|amazon\.com/i.test(posterNorm);
    return {
      tmdb_id: null,
      imdb_id: d.imdbID || null,
      titulo_tmdb: d.Title || q,
      // Amazon poster = calidad IMDb
      portada_tmdb: esAmazon ? null : posterNorm,
      portada_imdb: esAmazon ? posterNorm : null,
      backdrop: null,
      calificacion: d.imdbRating && d.imdbRating !== 'N/A' ? Number(d.imdbRating) : null,
      descripcion: d.Plot && d.Plot !== 'N/A' ? d.Plot : null,
      generos: genres,
      fecha_estreno: fecha,
      year: year,
      titulo_original: d.Title || null,
      votos: d.imdbVotes && d.imdbVotes !== 'N/A' ? d.imdbVotes : null,
      duracion: d.Runtime && d.Runtime !== 'N/A' ? parseInt(d.Runtime, 10) || null : null,
      status: null,
      tagline: null,
      slug_tmdb: null
    };
  } catch (e) {
    return null;
  }
}

/**
 * Mejora URL de poster IMDb/Amazon a tamaño usable (~500px de alto).
 */
function normalizarPosterImdb(url) {
  if (!url || typeof url !== 'string') return null;
  var u = url.trim();
  if (!/^https?:\/\//i.test(u)) return null;
  // Quitar parámetros de tamaño rotos y forzar versión limpia
  u = u.replace(/\._V1_.*?(?=\.jpg|\.png|\.webp|$)/i, '._V1_');
  if (/\._V1_\.(jpg|png|webp)/i.test(u)) {
    u = u.replace(/\._V1_\.(jpg|png|webp)/i, '._V1_UX380_CR0,0,380,562_.$1');
  } else if (!/\._V1_/i.test(u) && /media-amazon\.com\/images/i.test(u)) {
    u = u.replace(/\.(jpg|png|webp)(\?|$)/i, '._V1_UX380_CR0,0,380,562_.$1');
  }
  return u;
}

/** Similitud simple entre sinopsis (0–1) para cruzar la obra correcta en IMDb */
function similitudDescripcion(a, b) {
  var sa = normalizarTituloKey(String(a || '').replace(/[^\wáéíóúñü\s]/gi, ' '));
  var sb = normalizarTituloKey(String(b || '').replace(/[^\wáéíóúñü\s]/gi, ' '));
  if (!sa || !sb) return 0;
  if (sa === sb) return 1;
  var wa = sa.split(/\s+/).filter(function (w) { return w.length >= 4; });
  var wb = sb.split(/\s+/).filter(function (w) { return w.length >= 4; });
  if (!wa.length || !wb.length) return 0;
  var setB = {};
  for (var i = 0; i < wb.length; i++) setB[wb[i]] = true;
  var shared = 0;
  for (var j = 0; j < wa.length; j++) if (setB[wa[j]]) shared++;
  return shared / Math.max(wa.length, wb.length);
}

/** Traduce géneros IMDb/OMDb al español */
function generosAEspanol(lista) {
  if (!Array.isArray(lista)) return [];
  var map = {
    action: 'Acción', adventure: 'Aventura', animation: 'Animación',
    biography: 'Biografía', comedy: 'Comedia', crime: 'Crimen',
    documentary: 'Documental', drama: 'Drama', family: 'Familia',
    fantasy: 'Fantasía', 'film-noir': 'Cine negro', history: 'Historia',
    horror: 'Terror', music: 'Música', musical: 'Musical',
    mystery: 'Misterio', romance: 'Romance', 'sci-fi': 'Ciencia ficción',
    sport: 'Deporte', thriller: 'Suspenso', war: 'Bélica', western: 'Western',
    'short': 'Cortometraje', news: 'Noticias', reality: 'Reality',
    'talk-show': 'Talk show', 'game-show': 'Concurso'
  };
  return lista.map(function (g) {
    var k = String(g || '').toLowerCase().trim();
    return map[k] || (g && String(g).charAt(0).toUpperCase() + String(g).slice(1)) || null;
  }).filter(Boolean);
}

/**
 * Ficha IMDb en español: https://www.imdb.com/es/title/ttXXXX/
 * Extrae: calificación, votos, duración (1h 31min), certificado (B15), géneros, sinopsis ES
 */
async function scrapeFichaImdbEs(imdbId) {
  if (!imdbId || String(imdbId).indexOf('tt') !== 0) return null;
  var urls = [
    'https://www.imdb.com/es/title/' + imdbId + '/',
    'https://www.imdb.com/title/' + imdbId + '/?languages=es-ES'
  ];
  var headersImdb = {
    'User-Agent': HEADERS['User-Agent'],
    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.5',
    'Accept': 'text/html,application/xhtml+xml',
    'Referer': 'https://www.imdb.com/es/'
  };
  for (var u = 0; u < urls.length; u++) {
    try {
      var res = await fetchWithTimeout(urls[u], { headers: headersImdb, redirect: 'follow' }, 10000);
      if (!res || !res.ok) continue;
      var html = await res.text();
      if (!html || html.length < 800) continue;

      var out = {
        imdb_id: imdbId,
        calificacion: null,
        votos: null,
        duracion: null,
        duracion_texto: null,
        certificacion: null,
        generos: [],
        descripcion: null,
        year: null,
        titulo_original: null,
        status: null
      };

      // JSON-LD
      var ldMatch = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
      if (ldMatch) {
        try {
          var ld = JSON.parse(ldMatch[1]);
          if (Array.isArray(ld)) {
            for (var li = 0; li < ld.length; li++) {
              if (ld[li] && (ld[li]['@type'] === 'Movie' || ld[li]['@type'] === 'TVSeries' || ld[li].aggregateRating)) {
                ld = ld[li];
                break;
              }
            }
          }
          if (ld) {
            if (ld.aggregateRating) {
              if (ld.aggregateRating.ratingValue != null) {
                out.calificacion = normalizarCalificacion(ld.aggregateRating.ratingValue);
              }
              if (ld.aggregateRating.ratingCount != null) {
                out.votos = String(ld.aggregateRating.ratingCount);
              }
            }
            if (ld.duration) {
              // PT1H31M → minutos
              var dm = String(ld.duration).match(/PT(?:(\d+)H)?(?:(\d+)M)?/i);
              if (dm) {
                var mins = (parseInt(dm[1] || 0, 10) * 60) + parseInt(dm[2] || 0, 10);
                if (mins > 0) {
                  out.duracion = mins;
                  var h = Math.floor(mins / 60);
                  var m = mins % 60;
                  out.duracion_texto = h > 0 ? (h + 'h ' + m + 'min') : (m + 'min');
                }
              }
            }
            if (ld.contentRating) out.certificacion = String(ld.contentRating).trim();
            if (ld.genre) {
              var gens = Array.isArray(ld.genre) ? ld.genre : [ld.genre];
              out.generos = generosAEspanol(gens);
            }
            if (ld.description) out.descripcion = limpiarTexto(ld.description);
            if (ld.datePublished) {
              var yld = String(ld.datePublished).match(/(19|20)\d{2}/);
              if (yld) out.year = yld[0];
            }
            if (ld.alternateName) out.titulo_original = ld.alternateName;
            else if (ld.name) out.titulo_original = ld.name;
          }
        } catch (eLd) { /* ok */ }
      }

      // Rating visible: data-testid / hero-rating
      if (out.calificacion == null) {
        var rm = html.match(/hero-rating-bar__aggregate-rating__score[^>]*>[\s\S]*?<span[^>]*>\s*(\d+[.,]\d+)\s*</i)
          || html.match(/"ratingValue"\s*:\s*"?(\d+\.?\d*)"?/i)
          || html.match(/aggregateRating[\s\S]{0,120}"ratingValue"\s*:\s*"?(\d+\.?\d*)"?/i);
        if (rm) out.calificacion = normalizarCalificacion(rm[1]);
      }
      if (!out.votos) {
        var vm = html.match(/"ratingCount"\s*:\s*"?(\d+)"?/i)
          || html.match(/([\d\.,]+)\s*(?:votos|votes)/i);
        if (vm) out.votos = String(vm[1]).replace(/[^\d]/g, '');
      }

      // Certificación: B15, PG-13, R, TV-MA…
      if (!out.certificacion) {
        var cm = html.match(/data-testid=["']storyline-certificate["'][^>]*>[\s\S]*?<a[^>]*>\s*([^<]+)/i)
          || html.match(/["']certificate["']\s*:\s*\{\s*["']rating["']\s*:\s*["']([^"']+)["']/i)
          || html.match(/class=["'][^"']*ipc-metadata-list-item__list-content-item[^"']*["'][^>]*>\s*((?:B\d+|AA|A|C|D|PG-?13?|R|NC-?17|TV-[\w-]+|G|NR))\s*</i);
        if (cm) out.certificacion = limpiarTexto(cm[1]);
      }

      // Duración texto: 1h 31min
      if (!out.duracion_texto) {
        var tm = html.match(/data-testid=["']title-techspec_runtime["'][\s\S]{0,200}?(\d+\s*h(?:oras?)?\s*\d+\s*min)/i)
          || html.match(/>(\d+\s*h\s*\d+\s*min)</i)
          || html.match(/"duration"\s*:\s*"PT(\d+)H(\d+)M"/i);
        if (tm) {
          if (tm[2] != null && tm[0].indexOf('PT') !== -1) {
            out.duracion = parseInt(tm[1], 10) * 60 + parseInt(tm[2], 10);
            out.duracion_texto = tm[1] + 'h ' + tm[2] + 'min';
          } else {
            out.duracion_texto = limpiarTexto(tm[1] || tm[0]);
            var pm = out.duracion_texto.match(/(\d+)\s*h.*?(\d+)\s*min/i);
            if (pm) out.duracion = parseInt(pm[1], 10) * 60 + parseInt(pm[2], 10);
          }
        }
      }

      // Géneros desde chips
      if (!out.generos.length) {
        var gre = /href=["']\/search\/title\/\?genres=([^"'&]+)[^"']*["'][^>]*>([^<]+)</gi;
        var gm;
        var seenG = {};
        while ((gm = gre.exec(html)) !== null && out.generos.length < 8) {
          var gn = limpiarTexto(gm[2]);
          var gk = gn.toLowerCase();
          if (!gn || seenG[gk]) continue;
          seenG[gk] = true;
          out.generos.push(gn);
        }
        if (out.generos.length) out.generos = generosAEspanol(out.generos);
      }

      // Plot / sinopsis en español
      if (!out.descripcion || pareceIngles(out.descripcion)) {
        var pm2 = html.match(/data-testid=["']plot-l["'][^>]*>([\s\S]*?)<\//i)
          || html.match(/data-testid=["']plot-xl["'][^>]*>([\s\S]*?)<\//i)
          || html.match(/class=["'][^"']*ipc-html-content-inner-div[^"']*["'][^>]*>([\s\S]{40,600}?)<\//i);
        if (pm2) {
          var plot = limpiarTexto(pm2[1].replace(/<[^>]+>/g, ' '));
          if (plot.length >= 40) out.descripcion = plot;
        }
      }


      // Estado serie (IMDb): "TV Series (2023– )" = en emisión; "(2023–2024)" = finalizado
      if (!out.status) {
        var stm = html.match(/TV Series\s*\(\s*((?:19|20)\d{2})\s*[–—\-]\s*((?:19|20)\d{2})?\s*\)/i)
          || html.match(/Serie de TV\s*\(\s*((?:19|20)\d{2})\s*[–—\-]\s*((?:19|20)\d{2})?\s*\)/i)
          || html.match(/Mini[\- ]?Serie(?:s)?\s*\(\s*((?:19|20)\d{2})\s*[–—\-]\s*((?:19|20)\d{2})?\s*\)/i);
        if (stm) {
          out.status = stm[2] ? 'Ended' : 'Returning Series';
        }
      }

      if (out.calificacion != null || out.descripcion || out.duracion || out.certificacion) {
        return out;
      }
    } catch (eSc) { /* next url */ }
  }
  return null;
}

/**
 * IMDb vía API de sugerencias (JSON público) + ficha ES + OMDb.
 * opts.descripcionHint: sinopsis de la fuente para elegir el tt correcto (homónimos).
 * Prioridad de portadas: imageUrl de suggestion → OMDb → ficha.
 */
/**
 * MyAnimeList vía Jikan (gratis, sin key). Solo se usa para tipo Anime,
 * como primer intento antes de IMDb, porque MAL indexa el título
 * romanizado japonés que usan las fuentes (animeav1/lamovie), mientras
 * que IMDb/TMDB suelen tener solo el título oficial en inglés.
 */
async function buscarMetaMal(titulo, yearHint) {
  var q = String(titulo || '').replace(/\(\d{4}\)/g, '').trim();
  if (!q) return null;
  try {
    var url = 'https://api.jikan.moe/v4/anime?q=' + encodeURIComponent(q) + '&limit=5';
    var res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 9000);
    if (!res.ok) return null;
    var data = await res.json();
    var results = Array.isArray(data.data) ? data.data : [];
    if (!results.length) return null;

    var wantedTitle = normalizarTituloKey(q);
    var wantedYearMatch = yearHint ? String(yearHint).match(/(19|20)\d{2}/) : null;
    var wantedYear = wantedYearMatch ? wantedYearMatch[0] : null;

    var best = null, bestScore = -999;
    for (var i = 0; i < results.length; i++) {
      var r = results[i];
      var candidatos = [r.title, r.title_english, r.title_japanese].filter(Boolean);
      var score = -999;
      for (var c = 0; c < candidatos.length; c++) {
        var ct = normalizarTituloKey(candidatos[c]);
        var s = 0;
        if (ct === wantedTitle) s = 100;
        else if (ct && (ct.indexOf(wantedTitle) !== -1 || wantedTitle.indexOf(ct) !== -1)) s = 50;
        if (s > score) score = s;
      }
      var ry = r.aired && r.aired.from ? String(r.aired.from).slice(0, 4) : (r.year ? String(r.year) : null);
      if (wantedYear && ry && wantedYear !== ry) score -= 60;
      if (score > bestScore) { bestScore = score; best = r; }
    }
    if (!best || bestScore < 40) return null;

    var genres = (best.genres || []).map(function (g) { return g.name; }).filter(Boolean);
    var poster = best.images && best.images.jpg ? (best.images.jpg.large_image_url || best.images.jpg.image_url) : null;
    var fecha = best.aired && best.aired.from ? String(best.aired.from).slice(0, 10) : null;
    var year = fecha ? fecha.slice(0, 4) : (best.year ? String(best.year) : null);

    return {
      mal_id: best.mal_id || null,
      tmdb_id: null,
      imdb_id: null,
      titulo_tmdb: best.title || q,
      portada_tmdb: null,
      portada_imdb: poster,
      backdrop: null,
      calificacion: best.score != null ? Number(best.score) : null,
      descripcion: best.synopsis || null,
      generos: genres,
      fecha_estreno: fecha,
      year: year,
      titulo_original: best.title_japanese || best.title || null,
      votos: best.scored_by != null ? String(best.scored_by).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : null,
      duracion: null,
      duracion_texto: best.duration || null,
      certificacion: best.rating || null,
      status: best.status || null,
      tagline: null,
      slug_tmdb: null
    };
  } catch (e) {
    return null;
  }
}

async function buscarMetaImdb(titulo, tipoHint, yearHint, opts) {
  opts = opts || {};
  var descHint = opts.descripcionHint || opts.descripcion || null;
  var lightImdb = !!opts.light;
  var q = String(titulo || '').trim();
  if (!q) return null;

  var wantedTitle = normalizarTituloKey(q);
  var wantedYearMatch = yearHint ? String(yearHint).match(/(19|20)\d{2}/) : q.match(/\b(19|20)\d{2}\b/);
  var wantedYear = wantedYearMatch ? wantedYearMatch[0] : null;
  var wantedType = normalizarTipoKey(tipoHint);
  var wantedIsTv = wantedType === 'serie' || wantedType === 'anime';

  // Tokens de franquicia genéricos: NO bastan para asignar portada
  var FRANQUICIA_STOP = {
    one:1, piece:1, the:1, and:1, film:1, movie:1, special:1, episode:1,
    anime:1, series:1, season:1, part:1, vol:1, volume:1
  };

  function tokensDistintivos(t) {
    return String(t || '').split(/\s+/).filter(function (w) {
      return w.length >= 3 && !FRANQUICIA_STOP[w];
    });
  }

  function scoreSug(item) {
    if (!item || !item.id || String(item.id).indexOf('tt') !== 0) return -999;
    var ct = normalizarTituloKey(item.l || item.titulo || '');
    if (!ct) return -999;
    var score = 0;
    var y = item.y ? String(item.y) : null;

    // Título exacto
    if (ct === wantedTitle) {
      score += 200;
      // Sin año pedido: preferir estrenos recientes (evita remakes viejos tipo "La captura" 2012 vs 2026)
      if (!wantedYear && y) {
        var yNum = parseInt(y, 10);
        if (yNum >= 2020) score += 40;
        else if (yNum >= 2010) score += 10;
        else score -= 30;
      }
    } else {
      var wantExtra = tokensDistintivos(wantedTitle);
      var candExtra = tokensDistintivos(ct);

      // Si el pedido tiene palabras distintivas (red, heroines, 3d2y, stampede…)
      // el candidato DEBE compartirlas; si no → rechazo fuerte
      if (wantExtra.length) {
        var shared = 0;
        for (var wi = 0; wi < wantExtra.length; wi++) {
          if (ct.indexOf(wantExtra[wi]) !== -1) shared++;
        }
        if (shared === 0) {
          // Ej: pedido "one piece film red" vs candidato "one piece" → NO
          return -500;
        }
        score += shared * 50;
        // Penalizar si el candidato tiene extras que el pedido no tiene
        for (var ci = 0; ci < candExtra.length; ci++) {
          if (wantedTitle.indexOf(candExtra[ci]) === -1) score -= 25;
        }
      } else {
        // Pedido genérico "one piece": preferir candidato SIN extras de obra
        if (candExtra.length === 0 && ct === wantedTitle) score += 200;
        else if (candExtra.length === 0 || ct === wantedTitle) score += 120;
        else {
          // Candidato es un special/film → no usar para el título base
          score -= 80;
        }
      }

      // Prefijo solo si es casi el mismo título (diferencia mínima)
      if (ct.indexOf(wantedTitle) === 0 || wantedTitle.indexOf(ct) === 0) {
        var longer = ct.length >= wantedTitle.length ? ct : wantedTitle;
        var shorter = ct.length >= wantedTitle.length ? wantedTitle : ct;
        var rest = longer.slice(shorter.length).trim();
        if (!rest || /^\d{4}$/.test(rest)) score += 40;
        else score -= 30; // "one piece" vs "one piece film red"
      }
    }

    if (wantedYear && y) {
      var yCand = String(y).match(/(19|20)\d{2}/);
      yCand = yCand ? yCand[0] : String(y).slice(0, 4);
      if (wantedYear === yCand) {
        score += 120;
      } else if (wantedIsTv && ct === wantedTitle) {
        // Anime/serie: mismo título exacto, año no idéntico (1999 vs 1999–)
        score += 50;
      } else if (wantedIsTv && Math.abs(parseInt(wantedYear, 10) - parseInt(yCand, 10)) <= 1) {
        score += 40;
      } else if (ct === wantedTitle) {
        score += 20; // título exacto, no matar el candidato
      } else {
        return -999;
      }
    }
    
    var qid = String(item.qid || item.q || '').toLowerCase();
    var isTv = /tvseries|tvminiseries|tvspecial|tvmovie/.test(qid);
    var isMovie = /movie|feature|video|short/.test(qid);
    if (wantedIsTv && isTv) score += 30;
    if (wantedIsTv && isMovie) score -= 60;
    if (wantedType === 'pelicula' && isMovie) score += 30;
    if (wantedType === 'pelicula' && isTv) score -= 60;
    if (item.rank && item.rank < 5000) score += 10;
    return score;
  }

  // --- 1) API de sugerencias IMDb (rápida y fiable) ---
  try {
    var letter = (q.replace(/[^a-zA-Z0-9]/g, '') || 'x').charAt(0).toLowerCase();
    // Slug: minúsculas, espacios → _, solo alfanuméricos (formato oficial del typeahead)
    var slugSug = q.toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '') || 'x';
    var sugUrl = 'https://v3.sg.media-imdb.com/suggestion/' + letter + '/' + slugSug + '.json';
    var resSug = await fetch(sugUrl, {
      headers: {
        'User-Agent': HEADERS['User-Agent'],
        'Accept': 'application/json',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (resSug.ok) {
      var sugData = await resSug.json();
      var list = (sugData && Array.isArray(sugData.d)) ? sugData.d : [];
      var scored = [];
      for (var si = 0; si < list.length; si++) {
        var it = list[si];
        if (!it || !it.id || String(it.id).indexOf('tt') !== 0) continue;
        var sc = scoreSug(it);
        var sameYear = wantedYear && it.y && String(it.y) === String(wantedYear);
        // Título débil pero mismo año: incluir (ej. "La captura" → "Facing El Chapo" 2026)
        if (sc < 70 && !sameYear) continue;
        if (sc < -500 && !sameYear) continue;
        scored.push({ item: it, score: sameYear && sc < 70 ? Math.max(sc, 40) : sc, sameYear: !!sameYear });
      }
      scored.sort(function (a, b) { return b.score - a.score; });

      if (scored.length) {
        // Top por score + todos los del mismo año (homónimos / título distinto en IMDb)
        var topN = scored.slice(0, Math.min(6, scored.length));
        for (var sy = 0; sy < scored.length; sy++) {
          if (scored[sy].sameYear) {
            var already = false;
            for (var ak = 0; ak < topN.length; ak++) {
              if (topN[ak].item.id === scored[sy].item.id) { already = true; break; }
            }
            if (!already) topN.push(scored[sy]);
          }
        }
        var bestPick = null;
        var bestSim = 0;

        for (var ti = 0; ti < topN.length; ti++) {
          var cand = topN[ti];
          var cy = cand.item.y ? String(cand.item.y) : null;
          var adj = cand.score;
          if (wantedYear && cy && wantedYear !== cy) {
            cand._skip = true;
            continue;
          }
          var plotCand = null;
          var omdbCand = null;
          try {
            var oUrl = 'https://www.omdbapi.com/?i=' + encodeURIComponent(cand.item.id) + '&apikey=' + encodeURIComponent(__OMDB_KEY__) + '&plot=full';
            var oRes = await fetch(oUrl, { headers: { Accept: 'application/json' } });
            if (oRes.ok) {
              omdbCand = await oRes.json();
              if (omdbCand && omdbCand.Response !== 'False') {
                plotCand = omdbCand.Plot && omdbCand.Plot !== 'N/A' ? omdbCand.Plot : null;
              }
            }
          } catch (eOc) { /* ok */ }
          // Si OMDb falla, usar ficha ES para plot (omitir en modo light)
          if (!plotCand && !lightImdb) {
            try {
              var fTmp = await scrapeFichaImdbEs(cand.item.id);
              if (fTmp) {
                cand._ficha = fTmp;
                plotCand = fTmp.descripcion || null;
              }
            } catch (eFt) { /* ok */ }
          }
          cand._omdb = omdbCand;
          cand._plot = plotCand;

          if (descHint && plotCand) {
            var sim = similitudDescripcion(descHint, plotCand);
            cand._sim = sim;
            if (sim >= 0.25) adj += 100 + Math.round(sim * 50);
            else if (sim >= 0.12) adj += 40;
            else if (descHint.length > 50 && sim < 0.08) adj -= 40;
          }
          // Mismo año que la fuente: bonus (título local ≠ título IMDb)
          if (cand.sameYear) adj += 60;
          if (!wantedYear && cy && descHint) {
            var yn = parseInt(cy, 10);
            if (yn >= 2023) adj += 25;
            else if (yn < 2015) adj -= 20;
          }
          cand._adj = adj;
          if (!bestPick || adj > (bestPick._adj || -9999)) {
            bestPick = cand;
            bestSim = cand._sim || 0;
          }
        }

        if (bestPick && !bestPick._skip) {
          var best = bestPick.item;
          var extra = bestPick._omdb || null;
          var poster = null;
          if (best.i && best.i.imageUrl) poster = normalizarPosterImdb(best.i.imageUrl);
          if ((!poster || /N\/A/i.test(poster)) && extra && extra.Poster && extra.Poster !== 'N/A') {
            poster = normalizarPosterImdb(extra.Poster);
          }
          var y = best.y ? String(best.y) : (extra && extra.Year ? String(extra.Year).slice(0, 4) : null);

          // Ficha IMDb ES: rating oficial, B15, 1h 31min, géneros, plot español
          // En modo light (listados) se omite para no saturar el Worker
          var ficha = null;
          if (!lightImdb) {
            try {
              ficha = await scrapeFichaImdbEs(best.id);
            } catch (eF) { ficha = null; }
          }

          var generos = [];
          if (ficha && ficha.generos && ficha.generos.length) generos = ficha.generos;
          else if (extra && extra.Genre) {
            generos = generosAEspanol(extra.Genre.split(',').map(function (g) { return g.trim(); }));
          }

          var calif = null;
          if (ficha && ficha.calificacion != null) calif = ficha.calificacion;
          else if (extra && extra.imdbRating && extra.imdbRating !== 'N/A') calif = normalizarCalificacion(extra.imdbRating);

          var descOut = null;
          if (ficha && ficha.descripcion && pareceEspanol(ficha.descripcion)) descOut = ficha.descripcion;
          else if (ficha && ficha.descripcion) descOut = ficha.descripcion;
          else if (extra && extra.Plot && extra.Plot !== 'N/A') descOut = extra.Plot;

          // Si la fuente ya tiene sinopsis y no se parece al plot IMDb → no pisar datos de otra obra
          if (descHint && descOut && similitudDescripcion(descHint, descOut) < 0.12 && descHint.length > 60) {
            // Mantener rating/cert solo si year coincide; si yearHint no hay, desconfiar
            if (wantedYear && y && wantedYear === y) {
              /* ok mismo año */
            } else if (!wantedYear && bestSim < 0.12) {
              // Homónimo dudoso: devolver solo portada si hay, sin rating/year equivocado
              return {
                tmdb_id: null,
                imdb_id: best.id,
                titulo_tmdb: best.l || q,
                portada_tmdb: null,
                portada_imdb: poster,
                backdrop: null,
                calificacion: null,
                descripcion: null,
                generos: [],
                fecha_estreno: null,
                year: null,
                titulo_original: best.l || q,
                votos: null,
                duracion: null,
                duracion_texto: null,
                certificacion: null,
                status: null,
                tagline: null,
                slug_tmdb: null
              };
            }
          }

          return {
            tmdb_id: null,
            imdb_id: best.id,
            titulo_tmdb: best.l || q,
            portada_tmdb: null,
            portada_imdb: poster,
            backdrop: null,
            calificacion: calif,
            descripcion: descOut,
            generos: generos,
            fecha_estreno: (extra && extra.Released && extra.Released !== 'N/A')
              ? (function () {
                  var dt = new Date(extra.Released);
                  return !isNaN(dt.getTime()) ? dt.toISOString().slice(0, 10) : (y ? y + '-01-01' : null);
                })()
              : (y ? y + '-01-01' : null),
            year: (ficha && ficha.year) || y,
            titulo_original: (ficha && ficha.titulo_original) || best.l || q,
            votos: (ficha && ficha.votos) || (extra && extra.imdbVotes && extra.imdbVotes !== 'N/A' ? extra.imdbVotes : null),
            duracion: (ficha && ficha.duracion) || (extra && extra.Runtime && extra.Runtime !== 'N/A' ? parseInt(extra.Runtime, 10) || null : null),
            duracion_texto: (ficha && ficha.duracion_texto) || null,
            certificacion: (ficha && ficha.certificacion) || (extra && extra.Rated && extra.Rated !== 'N/A' ? extra.Rated : null),
            status: (ficha && ficha.status) || null,
            tagline: null,
            slug_tmdb: null
          };
        }
      }
    }
  } catch (eSug) { /* fallback HTML abajo */ }

  // --- 1b) OMDb por título + año (cubre "La captura" 2026 indexada con otro nombre) ---
  if (wantedYear) {
    try {
      var omdbByYear = 'https://www.omdbapi.com/?t=' + encodeURIComponent(q) +
        '&y=' + encodeURIComponent(wantedYear) + '&apikey=' + encodeURIComponent(__OMDB_KEY__) + '&plot=full';
      var oY = await fetch(omdbByYear, { headers: { Accept: 'application/json' } });
      if (oY.ok) {
        var odY = await oY.json();
        if (odY && odY.Response !== 'False' && odY.imdbID) {
          var yOd = odY.Year ? String(odY.Year).slice(0, 4) : null;
          if (!yOd || yOd === wantedYear) {
            var fichaY = null;
            try { fichaY = await scrapeFichaImdbEs(odY.imdbID); } catch (eFy) { fichaY = null; }
            var posterY = odY.Poster && odY.Poster !== 'N/A' ? normalizarPosterImdb(odY.Poster) : null;
            return {
              tmdb_id: null,
              imdb_id: odY.imdbID,
              titulo_tmdb: odY.Title || q,
              portada_tmdb: null,
              portada_imdb: posterY,
              backdrop: null,
              calificacion: (fichaY && fichaY.calificacion != null)
                ? fichaY.calificacion
                : (odY.imdbRating && odY.imdbRating !== 'N/A' ? normalizarCalificacion(odY.imdbRating) : null),
              descripcion: (fichaY && fichaY.descripcion) || (odY.Plot && odY.Plot !== 'N/A' ? odY.Plot : null),
              generos: (fichaY && fichaY.generos && fichaY.generos.length)
                ? fichaY.generos
                : generosAEspanol(odY.Genre ? odY.Genre.split(',').map(function (g) { return g.trim(); }) : []),
              fecha_estreno: null,
              year: yOd || wantedYear,
              titulo_original: odY.Title || null,
              votos: (fichaY && fichaY.votos) || (odY.imdbVotes && odY.imdbVotes !== 'N/A' ? odY.imdbVotes : null),
              duracion: (fichaY && fichaY.duracion) || (odY.Runtime && odY.Runtime !== 'N/A' ? parseInt(odY.Runtime, 10) || null : null),
              duracion_texto: (fichaY && fichaY.duracion_texto) || null,
              certificacion: (fichaY && fichaY.certificacion) || (odY.Rated && odY.Rated !== 'N/A' ? odY.Rated : null),
              status: null,
              tagline: null,
              slug_tmdb: null
            };
          }
        }
      }
      // Búsqueda listado OMDb filtrada por año
      var omdbSearch = 'https://www.omdbapi.com/?s=' + encodeURIComponent(q) + '&type=movie&apikey=' + encodeURIComponent(__OMDB_KEY__) + '';
      var oS = await fetch(omdbSearch, { headers: { Accept: 'application/json' } });
      if (oS.ok) {
        var odS = await oS.json();
        var listS = (odS && Array.isArray(odS.Search)) ? odS.Search : [];
        for (var si2 = 0; si2 < listS.length; si2++) {
          var row = listS[si2];
          if (!row || !row.imdbID) continue;
          var yr = row.Year ? String(row.Year).slice(0, 4) : null;
          if (yr && yr !== wantedYear) continue;
          var omdbUrl3 = 'https://www.omdbapi.com/?i=' + encodeURIComponent(row.imdbID) + '&apikey=' + encodeURIComponent(__OMDB_KEY__) + '&plot=full';
          var oR3 = await fetch(omdbUrl3, { headers: { Accept: 'application/json' } });
          if (!oR3.ok) continue;
          var od3 = await oR3.json();
          if (!od3 || od3.Response === 'False') continue;
          var ficha3 = null;
          try { ficha3 = await scrapeFichaImdbEs(row.imdbID); } catch (e3) { ficha3 = null; }
          var poster3 = od3.Poster && od3.Poster !== 'N/A' ? normalizarPosterImdb(od3.Poster) : null;
          return {
            tmdb_id: null,
            imdb_id: row.imdbID,
            titulo_tmdb: od3.Title || row.Title || q,
            portada_tmdb: null,
            portada_imdb: poster3,
            backdrop: null,
            calificacion: (ficha3 && ficha3.calificacion != null)
              ? ficha3.calificacion
              : (od3.imdbRating && od3.imdbRating !== 'N/A' ? normalizarCalificacion(od3.imdbRating) : null),
            descripcion: (ficha3 && ficha3.descripcion) || (od3.Plot && od3.Plot !== 'N/A' ? od3.Plot : null),
            generos: (ficha3 && ficha3.generos && ficha3.generos.length)
              ? ficha3.generos
              : generosAEspanol(od3.Genre ? od3.Genre.split(',').map(function (g) { return g.trim(); }) : []),
            fecha_estreno: null,
            year: yr || wantedYear,
            titulo_original: od3.Title || null,
            votos: (ficha3 && ficha3.votos) || (od3.imdbVotes && od3.imdbVotes !== 'N/A' ? od3.imdbVotes : null),
            duracion: (ficha3 && ficha3.duracion) || (od3.Runtime && od3.Runtime !== 'N/A' ? parseInt(od3.Runtime, 10) || null : null),
            duracion_texto: (ficha3 && ficha3.duracion_texto) || null,
            certificacion: (ficha3 && ficha3.certificacion) || (od3.Rated && od3.Rated !== 'N/A' ? od3.Rated : null),
            status: null,
            tagline: null,
            slug_tmdb: null
          };
        }
      }
    } catch (eOy) { /* ok */ }
  }

  // --- 2) Fallback HTML (puede fallar en Workers por bloqueo IMDb) ---
  var headersImdb = {
    'User-Agent': HEADERS['User-Agent'],
    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.5',
    'Accept': 'text/html,application/xhtml+xml'
  };

  function limpiarHtmlTexto(s) {
    return String(s || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/&#x27;/gi, "'").replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  try {
    var findUrl = 'https://www.imdb.com/find/?q=' + encodeURIComponent(q) + '&s=tt';
    var resFind = await fetchWithTimeout(findUrl, { headers: headersImdb, redirect: 'follow' }, 8000);
    if (!resFind || !resFind.ok) return null;
    var htmlFind = await resFind.text();
    if (!htmlFind || htmlFind.length < 200) return null;

    var candidates = [];
    var seenIds = Object.create(null);
    var re = /\/title\/(tt\d+)\//gi;
    var m;
    while ((m = re.exec(htmlFind)) !== null && candidates.length < 15) {
      if (seenIds[m[1]]) continue;
      seenIds[m[1]] = true;
      candidates.push({ imdbId: m[1], titulo: q, year: null, isTv: null });
    }
    if (!candidates.length) return null;

    var cand = candidates[0];
    // Usar OMDb con el primer tt encontrado
    try {
      var omdbUrl2 = 'https://www.omdbapi.com/?i=' + encodeURIComponent(cand.imdbId) + '&apikey=' + encodeURIComponent(__OMDB_KEY__) + '&plot=full';
      var omdbRes2 = await fetch(omdbUrl2, { headers: { Accept: 'application/json' } });
      if (omdbRes2.ok) {
        var od2 = await omdbRes2.json();
        if (od2 && od2.Response !== 'False') {
          var poster2 = od2.Poster && od2.Poster !== 'N/A' ? normalizarPosterImdb(od2.Poster) : null;
          var y2 = od2.Year ? String(od2.Year).slice(0, 4) : null;
          if (wantedYear && y2 && wantedYear !== y2) return null;
          return {
            tmdb_id: null,
            imdb_id: od2.imdbID || cand.imdbId,
            titulo_tmdb: od2.Title || q,
            portada_tmdb: null,
            portada_imdb: poster2,
            backdrop: null,
            calificacion: od2.imdbRating && od2.imdbRating !== 'N/A' ? Number(od2.imdbRating) : null,
            descripcion: od2.Plot && od2.Plot !== 'N/A' ? od2.Plot : null,
            generos: od2.Genre ? od2.Genre.split(',').map(function (g) { return g.trim(); }) : [],
            fecha_estreno: null,
            year: y2,
            titulo_original: od2.Title || null,
            votos: od2.imdbVotes && od2.imdbVotes !== 'N/A' ? od2.imdbVotes : null,
            duracion: od2.Runtime && od2.Runtime !== 'N/A' ? parseInt(od2.Runtime, 10) || null : null,
            status: null,
            tagline: null,
            slug_tmdb: null
          };
        }
      }
    } catch (e2) { /* ok */ }
    return null;
  } catch (e) {
    return null;
  }
}


/** Limpia títulos de anime (estilo Kinox) para mejorar match TMDB */
function cleanAnimeTitle(title) {
  return String(title || '')
    .replace(/\s*[\[\(].*?[\]\)]\s*/g, ' ')
    .replace(/\s*(TV|OVA|ONA|Special|Season\s*\d+|\d+(st|nd|rd|th)\s*Season|Temporada\s*\d+)\s*/gi, ' ')
    .replace(/\s+\b(II|III|IV|2|3|4)\b\s*$/i, '')
    .replace(/\s*[：:]\s*.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Variantes de título para búsqueda meta (Kinox-style) */
function variantesTituloMejoradas(titulo, original, english) {
  var out = [];
  var seen = Object.create(null);
  function add(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    if (!t || t.length < 2) return;
    var k = t.toLowerCase();
    if (seen[k]) return;
    seen[k] = 1;
    out.push(t);
  }
  var t0 = String(titulo || '').trim();
  var t1 = cleanAnimeTitle(t0);
  add(t0);
  if (t1 && t1 !== t0) add(t1);
  if (original) add(original);
  if (english) add(english);
  add(t0.replace(/\(\s*\d{4}\s*\)/g, '').trim());
  if (t1) add(t1.replace(/\(\s*\d{4}\s*\)/g, '').trim());
  function maybePrefix(s) {
    s = String(s || '');
    var idx = s.indexOf(':');
    if (idx < 1) return;
    var left = s.slice(0, idx).trim();
    if (left.split(/\s+/).filter(Boolean).length >= 3 || left.length >= 18) add(left);
  }
  maybePrefix(t0);
  maybePrefix(original);
  // También reutilizar variantesTitulo si existe
  try {
    if (typeof variantesTitulo === 'function') {
      var extra = variantesTitulo(t0) || [];
      for (var i = 0; i < extra.length; i++) add(extra[i]);
    }
  } catch (eV) {}
  return out;
}

/** TMDB oficial si hay TMDB_API_KEY en el Worker */
async function buscarMetaTmdbApi(titulo, tipoHint, yearHint, opts) {
  opts = opts || {};
  var key = __TMDB_KEY__ || null;
  if (!key) return null;

  var queries = [];
  try {
    queries = variantesTituloMejoradas(
      titulo,
      opts.original || opts.titulo_original || null,
      opts.english || opts.titulo_ingles || null
    );
  } catch (eQ) {
    queries = [String(titulo || '').replace(/\(\d{4}\)/g, '').trim()].filter(Boolean);
  }
  if (!queries.length) {
    var q0 = String(titulo || '').replace(/\(\d{4}\)/g, '').trim();
    if (q0) queries = [q0];
  }
  if (!queries.length) return null;

  var isTvPrefer = /serie|anime|tv|dorama/i.test(String(tipoHint || ''));
  var yWanted = yearHint ? String(yearHint).match(/(19|20)\d{2}/) : null;
  yWanted = yWanted ? yWanted[0] : null;

  var best = null;
  var bestScore = -999;
  var bestIsTv = isTvPrefer;

  for (var qi = 0; qi < queries.length; qi++) {
    var q = queries[qi];
    if (!q) continue;
    // Probar tipo preferido y, si no hay hits, el otro
    var tryTvOrder = isTvPrefer ? [true, false] : [false, true];
    for (var ti = 0; ti < tryTvOrder.length; ti++) {
      var isTv = tryTvOrder[ti];
      try {
        var path = isTv ? 'search/tv' : 'search/movie';
        var url =
          'https://api.themoviedb.org/3/' + path +
          '?api_key=' + encodeURIComponent(key) +
          '&language=es-MX&query=' + encodeURIComponent(q);
        if (yWanted) {
          url += isTv
            ? '&first_air_date_year=' + encodeURIComponent(yWanted)
            : '&year=' + encodeURIComponent(yWanted);
        }
        var res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 9000);
        if (!res || !res.ok) continue;
        var data = await res.json();
        var results = Array.isArray(data.results) ? data.results : [];
        if (!results.length) continue;

        var qn = (typeof normalizarTituloKey === 'function')
          ? normalizarTituloKey(q)
          : String(q).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

        for (var ri = 0; ri < results.length; ri++) {
          var r = results[ri] || {};
          var candidateTitle = (typeof normalizarTituloKey === 'function')
            ? normalizarTituloKey(r.title || r.name || '')
            : String(r.title || r.name || '').toLowerCase();
          var candidateOrig = (typeof normalizarTituloKey === 'function')
            ? normalizarTituloKey(r.original_title || r.original_name || '')
            : String(r.original_title || r.original_name || '').toLowerCase();
          var release = r.release_date || r.first_air_date || '';
          var candidateYear = release ? String(release).slice(0, 4) : null;
          var score = 0;

          // Coincidencia exacta (prioridad Kinox)
          if (candidateTitle === qn || candidateOrig === qn) score += 200;
          else if (
            candidateTitle && qn &&
            (candidateTitle.indexOf(qn) !== -1 || qn.indexOf(candidateTitle) !== -1)
          ) {
            score += 60;
          } else {
            var wa = qn.split(' ').filter(function (x) { return x.length > 2; });
            var wb = candidateTitle.split(' ');
            var common = 0;
            for (var wi = 0; wi < wa.length; wi++) {
              if (wb.indexOf(wa[wi]) !== -1) common++;
            }
            score += common * 15;
          }

          if (yWanted && candidateYear) {
            if (yWanted === candidateYear) score += 80;
            else score -= 120; // año distinto → casi seguro otra obra
          } else if (!yWanted && candidateYear) {
            score += 3;
          }

          if (isTv && r.name) score += 8;
          if (!isTv && r.title) score += 8;
          if (r.poster_path) score += 5;
          if (r.overview) score += 3;
          // Popularidad: evita fan-films / "World Premiere" / mesa redonda
          var votes = Number(r.vote_count || 0);
          var pop = Number(r.popularity || 0);
          if (votes >= 500) score += 25;
          else if (votes >= 100) score += 15;
          else if (votes >= 20) score += 8;
          else if (votes > 0 && votes < 10) score -= 15;
          if (pop >= 50) score += 10;
          else if (pop >= 15) score += 5;
          // Títulos basura de material promocional
          var rawTitle = String(r.title || r.name || '');
          if (/world premiere|special look|mesa redonda|cast roundtable|behind the scenes/i.test(rawTitle)) {
            score -= 150;
          }

          if (score > bestScore) {
            bestScore = score;
            best = r;
            bestIsTv = isTv;
          }
        }
        // Match fuerte → salir
        if (bestScore >= 180) break;
      } catch (eTry) { /* next */ }
    }
    if (bestScore >= 180) break;
  }

  // Exigir match real (exacto o casi) para no pintar imágenes de otra película
  if (!best || bestScore < 100) return null;

  var title = best.title || best.name || String(titulo || '');
  var overview = best.overview || null;
  var poster = best.poster_path
    ? (typeof imgTmdb === 'function' ? imgTmdb(best.poster_path, 'w500') : ('https://image.tmdb.org/t/p/w500' + best.poster_path))
    : null;
  var backdrop = best.backdrop_path
    ? (typeof imgTmdb === 'function' ? imgTmdb(best.backdrop_path, 'original') : ('https://image.tmdb.org/t/p/original' + best.backdrop_path))
    : null;
  var release = best.release_date || best.first_air_date || null;

  var GENRE_MAP = {
    28: 'Acción', 12: 'Aventura', 16: 'Animación', 35: 'Comedia', 80: 'Crimen',
    99: 'Documental', 18: 'Drama', 10751: 'Familia', 14: 'Fantasía', 36: 'Historia',
    27: 'Terror', 10402: 'Música', 9648: 'Misterio', 10749: 'Romance', 878: 'Ciencia ficción',
    10770: 'Película de TV', 53: 'Suspenso', 10752: 'Bélica', 37: 'Western',
    10759: 'Action & Adventure', 10765: 'Sci-Fi & Fantasy'
  };
  var gens = (best.genre_ids || []).map(function (id) { return GENRE_MAP[id] || null; }).filter(Boolean);

  return {
    tmdb_id: best.id || null,
    imdb_id: null,
    titulo_tmdb: title,
    portada_tmdb: poster,
    backdrop: backdrop,
    calificacion: best.vote_average != null ? Number(best.vote_average) : null,
    descripcion: overview,
    generos: gens,
    fecha_estreno: release,
    year: release ? String(release).slice(0, 4) : null,
    titulo_original: best.original_title || best.original_name || null,
    votos: best.vote_count || null,
    duracion: null,
    status: null,
    tagline: null,
    slug_tmdb: null,
    _match_score: bestScore,
    _is_tv: bestIsTv
  };
}

var __TMDB_KEY__ = null; // se asigna en handleRequest desde env
var __OMDB_KEY__ = 'trilogy'; // se sobreescribe en handleRequest desde env.OMDB_API_KEY si existe

// ======================================================
// METADATA / PORTADAS ROBUSTAS
// ======================================================
// IMDb no requiere API key: se usa el HTML público como fuente de
// respaldo/prioridad de portada, especialmente para PelisPlus.
var __META_CACHE__ = Object.create(null);
var __META_CACHE_TTL__ = 15 * 60 * 1000;

function esPortadaUrlValida(url) {
  if (!url || typeof url !== 'string') return false;
  var u = url.trim();
  if (!/^https?:\/\//i.test(u)) return false;
  if (/data:image|svg\+xml|favicon|placeholder/i.test(u)) return false;
  return true;
}


/**
 * Si la portada de la fuente responde → usarla.
 * Si no → IMDb → TMDB.
 */
async function aplicarPortadaPreferirFuente(item) {
  if (!item || typeof item !== 'object') return item;

  var candidatas = [];

  function add(u) {
    if (!u || typeof u !== 'string') return;
    u = String(u).trim();
    if (!esPortadaUrlValida(u)) return;
    if (candidatas.indexOf(u) !== -1) return;
    candidatas.push(u);
  }

  var raw = item.portada_fuente_raw || null;
  var esAnimePoster =
    /anime/i.test(String(item.tipo || '')) ||
    /animeav1|jkanime/i.test(String(item.fuente || '')) ||
    String(item.source_id || '') === '4' || String(item.source_id || '') === '5';
  var portadaWebp = !esAnimePoster && (esPortadaWebp(raw) || esPortadaWebp(item.portada));

  // 1) RAW / thumb primero, excepto WebP en series/películas no-anime.
  if (raw && (!portadaWebp || !esPortadaWebp(raw))) add(raw);

  // 2) Versión “full” (sin -thumb)
  if (raw && (!portadaWebp || !esPortadaWebp(raw))) {
    add(raw.replace(/-thumb\.(jpg|jpeg|png|webp)(\?.*)?$/i, '.$1$2'));
  }

  // 3) portada actual si es de la fuente (no IMDb/TMDB/WebP)
  if (item.portada && (!portadaWebp || !esPortadaWebp(item.portada)) && !esPortadaImdb(item.portada) && !/image\.tmdb\.org/i.test(String(item.portada))) {
    add(item.portada);
    if (!/-thumb\./i.test(String(item.portada))) {
      add(String(item.portada).replace(/\.(jpg|jpeg|png)(\?.*)?$/i, '-thumb.$1$2'));
    }
  }

  for (var i = 0; i < candidatas.length; i++) {
    try {
      if (await portadaRespondeOk(candidatas[i], 2500)) {
        item.portada = candidatas[i];
        item.poster_source = 'fuente';
        return item;
      }
    } catch (e) { /* siguiente */ }
  }

  if (portadaWebp && item.portada_tmdb && esPortadaUrlValida(item.portada_tmdb)) {
    item.portada = item.portada_tmdb;
    item.poster_source = 'tmdb';
  } else if (portadaWebp && item.portada_imdb && esPortadaUrlValida(item.portada_imdb)) {
    item.portada = item.portada_imdb;
    item.poster_source = 'imdb';
  } else if (item.portada_imdb && esPortadaUrlValida(item.portada_imdb)) {
    item.portada = item.portada_imdb;
    item.poster_source = 'imdb';
  } else if (item.portada_tmdb && esPortadaUrlValida(item.portada_tmdb)) {
    item.portada = item.portada_tmdb;
    item.poster_source = 'tmdb';
  }
  return item;
}

/**
 * Comprueba si la imagen de portada responde (200/3xx + content-type imagen).
 * Timeout corto para no alargar el Worker.
 */
async function portadaRespondeOk(url, timeoutMs) {
  if (!esPortadaUrlValida(url)) return false;
  var ms = timeoutMs != null ? timeoutMs : 2500;
  var MIN_BYTES = 2000; // JPEGs vacíos de PelisPlus ~16 bytes
  var headers = {
    'User-Agent': (typeof HEADERS !== 'undefined' && HEADERS['User-Agent'])
      ? HEADERS['User-Agent']
      : 'Mozilla/5.0',
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  };

  try {
    // GET: hace falta tamaño real (HEAD a veces no trae content-length fiable)
    var res = await fetchWithTimeout(
      url,
      { method: 'GET', headers: headers, redirect: 'follow' },
      ms
    );
    if (!res || !(res.status === 200 || res.status === 206)) return false;

    var ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct && ct.indexOf('image') === -1 && ct.indexOf('octet-stream') === -1) {
      return false;
    }

    var cl = parseInt(res.headers.get('content-length') || '0', 10);
    if (cl > 0 && cl < MIN_BYTES) return false;

    try {
      var buf = await res.arrayBuffer();
      if (!buf || buf.byteLength < MIN_BYTES) return false;
    } catch (e2) {
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}


/** Título legible desde slug: codigo-venganza → Codigo Venganza */
function tituloDesdeSlug(slug) {
  if (!slug) return null;
  var s = String(slug).replace(/^\/+|\/+$/g, '');

  // Slugs basura tipo 2-1509599 → no inventar título
  if (/^\d+(-\d+)?$/.test(s)) return null;

  // Quitar año al final: nombre-2024
  s = s.replace(/-\d{4}$/, '');
  s = s.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length < 2) return null;

  // Capitalizar
  s = s.replace(/\b([a-záéíóúñü])/gi, function (c) {
    return c.toUpperCase();
  });

  return typeof limpiarTitulo === 'function' ? limpiarTitulo(s) : s;
}

/** Título ilegible (mojibake / solo números de slug) */
function tituloPareceRoto(t) {
  if (!t || typeof t !== 'string') return true;
  var s = t.trim();
  if (s.length < 2) return true;
  if (/^[\d\s\-_.]+$/.test(s)) return true;
  // Tamil/otros UTF-8 leídos como Latin-1: à® à¯ …
  var bad = (s.match(/à®|à¯|Ã.|Â.|â€|\uFFFD/g) || []).length;
  if (bad >= 2) return true;
  // Muchos caracteres de control / rareza
  var weird = (s.match(/[^\w\sÀ-ÿ\-:'!?.()]/gi) || []).length;
  if (s.length > 4 && weird / s.length > 0.45) return true;
  return false;
}



function esPortadaImdb(url) {
  if (!esPortadaUrlValida(url)) return false;
  // m.media-amazon.com, images-na.ssl-images-amazon.com, ia.media-imdb.com, etc.
  return /m\.media-amazon\.com|images-na\.ssl-images-amazon\.com|ia\.media-imdb\.com|media-amazon\.com\/images/i.test(url);
}

function esFuentePelisplus(item) {
  if (!item) return false;
  var fuentes = Array.isArray(item.fuentes) ? item.fuentes : [];
  var f = String(item.fuente || '').toLowerCase();
  if (f === 'pelisplushd' || f === 'pelisplus' || f === '3') return true;
  for (var i = 0; i < fuentes.length; i++) {
    var x = String(fuentes[i] || '').toLowerCase();
    if (x === 'pelisplushd' || x === 'pelisplus' || x === '3') return true;
  }
  return false;
}

function esPortadaSospechosa(url) {
  if (!esPortadaUrlValida(url)) return true;
  var u = String(url).toLowerCase();
  if (esPortadaImdb(url)) return false;
  // PelisPlus / mirrors: portadas suelen venir rotas o genéricas
  if (/pelisplushd|pelisplus|image\.tmdb\.org\/t\/p\/w300/i.test(u)) return true;
  if (/media-amazon|amazon\.com/.test(u)) return true;
  if (/placeholder|no[-_ ]?poster|default[-_ ]?poster|poster[-_ ]?not[-_ ]?found/.test(u)) return true;
  return false;
}

/**
 * ¿El resultado de una fuente realmente corresponde a la búsqueda?
 * Evita que animeav1 “gane” con títulos irrelevantes cuando el query es un dorama/serie.
 * - Título normalizado idéntico → sí
 * - Todos los tokens del query (len>=3) aparecen en el título/slug → sí
 * - Prefijo del título con resto vacío o año → sí
 */
function resultadoRelevanteBusqueda(query, item) {
  if (!item) return false;
  var qKey = normalizarTituloKey(query || '');
  var tKey = normalizarTituloKey(item.titulo || '');
  var sKey = normalizarTituloKey(String(item.slug || '').replace(/-/g, ' '));
  if (!qKey) return false;
  if (tKey && tKey === qKey) return true;
  if (sKey && sKey === qKey) return true;

 // var qTokens = qKey.split(/\s+/).filter(function (w) { return w.length >= 3; });  
  var qTokens = qKey.split(/\s+/).filter(function (w) {
    // ignorar artículos muy genéricos; NO quitar "one" (One Piece)
    if (w.length < 3) return false;
    if (/^(man|the|and|vs|del|los|las|una|el|la|de|a)$/i.test(w)) return false;
    return true;
  });
  if (!qTokens.length) {
    // query muy corto: exigir contención
    return (tKey && tKey.indexOf(qKey) !== -1) || (sKey && sKey.indexOf(qKey) !== -1);
  }
  function contieneTodos(txt) {
    if (!txt) return false;
    for (var i = 0; i < qTokens.length; i++) {
      if (txt.indexOf(qTokens[i]) === -1) return false;
    }
    return true;
  }
  if (contieneTodos(tKey) || contieneTodos(sKey)) return true;

  // Slug compacto: hoteltransilvania contiene hotel + transilvania
  var sCompact = String(item.slug || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  var qCompact = qKey.replace(/\s+/g, '');
  if (sCompact && qCompact && sCompact.indexOf(qCompact) !== -1) return true;
  if (sCompact && qTokens.length) {
    var okC = true;
    for (var qi = 0; qi < qTokens.length; qi++) {
      if (sCompact.indexOf(qTokens[qi]) === -1) { okC = false; break; }
    }
    if (okC) return true;
  }

  // Prefijo casi exacto (solo año residual)
  if (tKey && (tKey.indexOf(qKey) === 0 || qKey.indexOf(tKey) === 0)) {
    var longer = tKey.length >= qKey.length ? tKey : qKey;
    var shorter = tKey.length >= qKey.length ? qKey : tKey;
    var rest = longer.slice(shorter.length).trim();
    if (!rest || /^\d{4}$/.test(rest)) return true;
  }
  return false;
}

/** Deduplica resultados de UNA sola fuente por slug normalizado */
function dedupePorSlugFuente(items) {
  if (!items || !items.length) return [];
  var seen = Object.create(null);
  var out = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!it) continue;
    var k = normalizarSlugKey(it.slug || '') || normalizarTituloKey(it.titulo || '');
    if (!k) { out.push(it); continue; }
    if (seen[k] !== undefined) {
      // Conservar el que tenga portada
      var prev = out[seen[k]];
      if (prev && (!prev.portada || esPortadaSospechosa(prev.portada)) && it.portada && !esPortadaSospechosa(it.portada)) {
        out[seen[k]] = it;
      }
      continue;
    }
    seen[k] = out.length;
    out.push(it);
  }
  return out;
}

/**
 * Prioridad de portadas (todas las fuentes):
 * 1) IMDb — la más fiable
 * 2) animeav1 / lamovie / doramasflix (poster bueno de la fuente)
 * 3) TMDB (image.tmdb.org w500+)
 * NUNCA usar portadas de PelisPlus (vienen rotas).
 */
function elegirPortadaPreferida(item, meta) {
  if (!meta && !item) return null;
  var imdb = (meta && meta.portada_imdb) || (item && item.portada_imdb) || null;
  var tmdb = (meta && meta.portada_tmdb) || (item && item.portada_tmdb) || null;
  var actual = item && item.portada ? item.portada : null;
  var fuente = String((item && item.fuente) || '').toLowerCase();

  // PelisPlus: ignorar su portada de origen
  if (fuente === 'pelisplushd' || fuente === 'pelisplus' || esFuentePelisplus(item)) {
    actual = null;
  }

  // 1) IMDb siempre gana si es válida
  if (esPortadaImdb(imdb)) return imdb;

  // 2) Poster de fuentes fiables
  if ((fuente === 'animeav1' || fuente === 'lamovie'  || fuente === 'doramasflix') &&
      actual && !esPortadaSospechosa(actual)) {
    return actual;
  }

  // 3) TMDB (preferir w500+)
  if (esPortadaUrlValida(tmdb) && !esPortadaSospechosa(tmdb)) return tmdb;

  // 4) Poster actual si no es sospechoso ni de pelisplus
  if (actual && !esPortadaSospechosa(actual)) return actual;

  // 5) Último recurso
  if (esPortadaUrlValida(imdb)) return imdb;
  if (esPortadaUrlValida(tmdb)) return tmdb;
  return null;
}

function metaCacheKey(titulo, tipoHint, yearHint) {
  return normalizarTituloKey(titulo) + '|' + normalizarTipoKey(tipoHint) + '|' + String(yearHint || '');
}

function metaCacheGet(key) {
  var e = __META_CACHE__[key];
  if (!e) return null;
  if (Date.now() - e.ts > __META_CACHE_TTL__) {
    delete __META_CACHE__[key];
    return null;
  }
  return e.value || null;
}

function metaCacheSet(key, value) {
  __META_CACHE__[key] = { ts: Date.now(), value: value || null };
}

/**
 * Metadata combinada.
 * Orden:
 *   0. MyAnimeList (Jikan) primero SOLO si tipoHint es Anime
 *   1. IMDb scrape sin key (poster fiable + ID + rating + año + géneros)
 *   2. TMDB oficial si existe TMDB_API_KEY (backdrop + respaldo)
 *   3. OMDb solo si todavía faltan datos
 */
async function metaTmdbParaTitulo(titulo, tipoHint, yearHint) {
  var variantes = variantesTitulo(titulo);
  if (!variantes.length) return null;

  // 4º arg = descripcionHint string | object; 5º = { light: true }
  var arg4 = arguments.length >= 4 ? arguments[3] : null;
  var arg5 = arguments.length >= 5 ? arguments[4] : null;
  var lightMeta = false;
  if (arg4 && typeof arg4 === 'object' && !Array.isArray(arg4) && (arg4.light || arg4.descripcionHint || arg4.descripcion)) {
    if (arg4.light) lightMeta = true;
    if (!arg4.descripcion && !arg4.descripcionHint && arg5) { /* keep */ }
  }
  if (arg5 && typeof arg5 === 'object' && arg5.light) lightMeta = true;

  var cacheKey = metaCacheKey(titulo, tipoHint, yearHint) + (lightMeta ? ':L' : '');
  var cached = metaCacheGet(cacheKey);
  if (cached) return cached;

  var meta = null;

  function completar(destino, origenMeta) {
    if (!origenMeta) return destino;
    if (!destino) {
      var nuevo = {};
      for (var nk in origenMeta) if (Object.prototype.hasOwnProperty.call(origenMeta, nk)) nuevo[nk] = origenMeta[nk];
      return nuevo;
    }
    if (!destino.portada_imdb && origenMeta.portada_imdb) destino.portada_imdb = origenMeta.portada_imdb;
    if (!destino.portada_tmdb && origenMeta.portada_tmdb) destino.portada_tmdb = origenMeta.portada_tmdb;
    if (!destino.descripcion && origenMeta.descripcion) destino.descripcion = origenMeta.descripcion;
    if (destino.calificacion == null && origenMeta.calificacion != null) destino.calificacion = origenMeta.calificacion;
    if (!destino.imdb_id && origenMeta.imdb_id) destino.imdb_id = origenMeta.imdb_id;
    if (!destino.tmdb_id && origenMeta.tmdb_id) destino.tmdb_id = origenMeta.tmdb_id;
    if (!destino.mal_id && origenMeta.mal_id) destino.mal_id = origenMeta.mal_id;
    if ((!destino.generos || !destino.generos.length) && origenMeta.generos && origenMeta.generos.length) destino.generos = origenMeta.generos;
    if (!destino.year && origenMeta.year) destino.year = origenMeta.year;
    if (!destino.fecha_estreno && origenMeta.fecha_estreno) destino.fecha_estreno = origenMeta.fecha_estreno;
    if (!destino.votos && origenMeta.votos) destino.votos = origenMeta.votos;
    if (!destino.backdrop && origenMeta.backdrop) destino.backdrop = origenMeta.backdrop;
    if (!destino.duracion && origenMeta.duracion) destino.duracion = origenMeta.duracion;
    if (!destino.duracion_texto && origenMeta.duracion_texto) destino.duracion_texto = origenMeta.duracion_texto;
    if (!destino.certificacion && origenMeta.certificacion) destino.certificacion = origenMeta.certificacion;
    if (!destino.status && origenMeta.status) destino.status = origenMeta.status;
    return destino;
  }

  // 0) MyAnimeList primero SOLO para Anime (título romanizado JP; IMDb/TMDB
  //    casi nunca coinciden con ese formato para anime nuevo/poco licenciado)
  var esAnimeHint = normalizarTipoKey(tipoHint) === 'anime';
  if (esAnimeHint) {
    var maxVarMal = lightMeta ? 1 : 3;
    for (var mi = 0; mi < Math.min(variantes.length, maxVarMal); mi++) {
      try {
        var mMal = await buscarMetaMal(variantes[mi], yearHint);
        if (mMal) {
          meta = completar(meta, mMal);
          if (meta.mal_id && meta.descripcion && meta.calificacion != null) break;
        }
      } catch (eMal) { /* siguiente variante */ }
    }
  }

  // 1) IMDb primero (suggestion + ficha ES + cruce por sinopsis)
  // 4º arg opcional: string descripción o { descripcion }
  var descHintMeta = arg4;
  if (descHintMeta && typeof descHintMeta === 'object') {
    descHintMeta = descHintMeta.descripcion || descHintMeta.descripcionHint || null;
  }
  if (typeof descHintMeta !== 'string') descHintMeta = null;
  var maxVarImdb = lightMeta ? 2 : 7;
  for (var i = 0; i < Math.min(variantes.length, maxVarImdb); i++) {
    try {
      var mImdb = await buscarMetaImdb(variantes[i], tipoHint, yearHint, {
        descripcionHint: lightMeta ? null : descHintMeta,
        light: lightMeta
      });
      if (mImdb) {
        if (yearHint && mImdb.year && String(yearHint).slice(0, 4) !== String(mImdb.year).slice(0, 4)) {
          continue;
        }
        meta = completar(meta, mImdb);
        if (meta.portada_imdb || meta.imdb_id || meta.calificacion != null) break;
      }
    } catch (eImdb) { /* siguiente variante */ }
  }

  // 2) TMDB para completar (en light solo 1 variante)
  var maxVarTmdb = lightMeta ? 1 : 3;
  for (var t = 0; t < Math.min(variantes.length, maxVarTmdb); t++) {
    try {
      var mTmdb = await buscarMetaTmdbApi(variantes[t], tipoHint, yearHint, {});
      if (mTmdb) {
        meta = completar(meta, mTmdb);
        if (meta.tmdb_id && meta.descripcion && meta.portada_tmdb) break;
      }
    } catch (eTmdb) { /* siguiente */ }
  }

  // 3) OMDb como último recurso
  if (!meta || !meta.portada_imdb || !meta.descripcion || !meta.calificacion) {
    var maxVarOmdb = lightMeta ? 1 : 5;
    for (var oi = 0; oi < Math.min(variantes.length, maxVarOmdb); oi++) {
      try {
        var mOmdb = await buscarMetaOmdb(variantes[oi]);
        if (mOmdb) {
          meta = completar(meta, mOmdb);
          if (meta.portada_imdb || meta.portada_tmdb) break;
        }
      } catch (eOmdb) { /* siguiente */ }
    }
  }

  if (meta) metaCacheSet(cacheKey, meta);
  return meta;
}

/**
 * Enriquece CADA ítem de la lista (no solo los que coinciden con una query).
 * Concurrencia limitada para no saturar el worker de meta.
 */
/** Normaliza rating a número 0–10 con 1 decimal (string o number) */

/**
 * year de la fuente manda. Si fecha_estreno es de otro año (Cinemeta mal),
 * se descarta o se ajusta a YYYY-01-01 del year correcto.
 */

/** Quita sufijos tipo "(Fuente: Sitio oficial)" de sinopsis */
function limpiarDescripcionFuente(texto) {
  if (!texto || typeof texto !== 'string') return texto || null;
  var t = texto.trim();
  t = t.replace(/\s*\n*\s*\(Fuente:\s*[^)]*\)\s*$/gi, '');
  t = t.replace(/\s*\n*\s*\[Fuente:\s*[^\]]*\]\s*$/gi, '');
  t = t.replace(/\s*\n*\s*Fuente:\s*Sitio oficial\s*$/gi, '');
  t = t.replace(/\s*\n*\s*\(Source:\s*[^)]*\)\s*$/gi, '');
  t = t.replace(/\s*\n*\s*Source:\s*Official site\s*$/gi, '');
  return t.trim() || null;
}

function alinearFechaConYear(year, fechaEstreno) {
  var y = null;
  if (year != null && year !== "") {
    var ym = String(year).match(/(19|20)\d{2}/);
    if (ym) y = ym[0];
  }
  if (!fechaEstreno) {
    return { year: y || null, fecha_estreno: null, meta_invalida: false };
  }
  var fe = String(fechaEstreno).trim();
  var fy = fe.match(/(19|20)\d{2}/);
  fy = fy ? fy[0] : null;
  if (y && fy && y !== fy) {
    // Año distinto → meta incorrecta (mal imdb_id); no usar esa fecha
    return { year: y, fecha_estreno: null, meta_invalida: true };
  }
  if (!y && fy) {
    return { year: fy, fecha_estreno: fe.length >= 10 ? fe.slice(0, 10) : (fy + "-01-01") };
  }
  return {
    year: y || fy || null,
    fecha_estreno: fe.length >= 10 ? fe.slice(0, 10) : (fe || null),
    meta_invalida: false
  };
}

function normalizarCalificacion(val) {
  if (val == null || val === '' || val === 'N/A') return null;
  var n = Number(String(val).replace(',', '.').replace(/[^\d.]/g, ''));
  if (isNaN(n) || n < 0) return null;
  // 0 = sin calificación aún (anime nuevo) — se conserva
  if (n === 0) return 0;
  if (n <= 0) return null;
  // Si viene 0–100 (raro), escalar
  if (n > 10 && n <= 100) n = n / 10;
  if (n > 10) n = 10;
  return Math.round(n * 10) / 10;
}

/**
 * Garantiza el mismo esquema de campos en búsqueda y detalle.
 * No inventa datos: solo asegura claves presentes (null si faltan).
 */

/** Listado/búsqueda: solo lo esencial (meta completa en el detalle) */

function esDescripcionBasura(texto) {
  if (!texto || typeof texto !== 'string') return true;
  var t = texto.trim();
  if (t.length < 40) return true;
  if (/ver\s+.+\s+online\s+gratis/i.test(t)) return true;
  if (/cuevana|pelisplus|repelis|seriesyonkis/i.test(t) && t.length < 120) return true;
  if (/temporada\s+\d+\s+episodio\s+\d+/i.test(t) && /latino|subtitulad/i.test(t)) return true;
  if (/^ver\s+/i.test(t) && /gratis|hd\b|online/i.test(t)) return true;
  return false;
}

/**
 * Listado compacto:
 * title, slug, url, image, year, source, type
 * + episodes (solo serie/anime si se conoce)
 */

/**
 * Detalle BÁSICO (/b/slug): título, portada, tipo — sin Cinemeta, sin lista enorme de caps.
 * Para MovieZone: abrir ficha rápida; streams siguen en url (detalle completo) o capítulo.
 */
function formatearDetalleBasico(det, origin, sid, tipoPath, slug) {
  if (!det || typeof det !== 'object') {
    return { success: false, error: 'Sin datos' };
  }
  // MODO STREAMS: meta mínima (MovieZone usa data-api para ficha). Aquí: players + episodios.
  var sidN = sid != null && sid !== '' ? String(sid) : sourceIdFromName(det.fuente);
  var tp = tipoPath || tipoPathDesdeTipo(det.tipo || det.formato || 'Anime');
  var sl = slug || det.slug || null;
  var reps = Array.isArray(det.reproductores) ? det.reproductores : [];
  // Mantener intacta la salida de AnimeAV1/JKAnime; las mejoras de títulos
  // genéricos se aplican únicamente a series que no son anime.
  var esAnimeBasico = /anime/i.test(String(det.tipo || det.formato || '')) ||
    /animeav1|jkanime/i.test(String(det.fuente || '')) ||
    String(sidN) === '4' || String(sidN) === '5';
  var embeds = Array.isArray(det.embeds)
    ? det.embeds
    : reps.map(function (r) {
        return typeof r === 'string' ? r : (r && (r.url || r.link)) || null;
      }).filter(Boolean);

  // Episodios / temporadas: links + titulo + back_img cuando la fuente los trae
  var temporadas = [];
  var rawTemps = det.temporadas || det.temporadas_raw || [];
  if (Array.isArray(rawTemps) && rawTemps.length) {
    for (var ti = 0; ti < rawTemps.length; ti++) {
      var t = rawTemps[ti];
      if (!t) continue;
      var sn = t.temporada != null ? t.temporada : (t.season != null ? t.season : ti + 1);
      if (Number(sn) === 0) continue; // especiales: opcional
      var listaIn = t.lista || t.episodios || [];
      var listaOut = [];
      if (Array.isArray(listaIn)) {
        for (var ei = 0; ei < listaIn.length; ei++) {
          var ep = listaIn[ei];
          if (ep == null) continue;
          if (typeof ep === 'number') {
            listaOut.push({
              temporada: Number(sn),
              episodio: ep,
              link: origin + '/' + sidN + '/' + tp + '/' + sl + '/' + sn + '/' + ep
            });
            continue;
          }
          if (typeof ep !== 'object') continue;
          var en = ep.episodio != null ? ep.episodio : (ep.episode != null ? ep.episode : null);
          if (en == null) continue;
          var epSn = ep.temporada != null ? ep.temporada : sn;
          var link =
            ep.link ||
            ep.url ||
            (origin + '/' + sidN + '/' + tp + '/' + sl + '/' + epSn + '/' + en);
          var epTit =
            ep.titulo || ep.nombre || ep.title || ep.name || ep.titulo_episodio || null;
          if (!esAnimeBasico && epTit && esTituloEpisodioGenerico(epTit, epSn, en)) epTit = null;
          var epBack =
            ep.back_img || ep.still || ep.screenshot || ep.imagen || ep.image || null;
          var epOverview = ep.overview || ep.descripcion || ep.sinopsis || ep.sipnosis || ep.description || null;
          if (epOverview) epOverview = String(epOverview).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
          var rowEp = {
            temporada: Number(epSn),
            episodio: Number(en),
            link: link
          };
          if (epTit) rowEp.titulo = epTit;
          if (epOverview) rowEp.overview = epOverview;
          if (epBack) rowEp.back_img = epBack;
          listaOut.push(rowEp);
        }
      }
      // Si no hay lista pero sí conteo, generar links 1..N (tope 50 por temp para no explotar)
      var count = listaOut.length || Number(t.episodios || t.episode_count || 0) || 0;
      if (!listaOut.length && count > 0 && count <= 80) {
        for (var n = 1; n <= count; n++) {
          listaOut.push({
            temporada: Number(sn),
            episodio: n,
            link: origin + '/' + sidN + '/' + tp + '/' + sl + '/' + sn + '/' + n
          });
        }
      }
      if (listaOut.length) {
        temporadas.push({
          temporada: Number(sn),
          episodios: listaOut.length,
          lista: listaOut
        });
      }
    }
  }

  // Lista plana episodios (JK a veces trae episodios[])
  if (!temporadas.length && Array.isArray(det.episodios) && det.episodios.length) {
    var listaFlat = [];
    for (var fj = 0; fj < det.episodios.length; fj++) {
      var e2 = det.episodios[fj];
      if (!e2 || typeof e2 !== 'object') continue;
      var en2 = e2.episodio != null ? e2.episodio : (e2.episode != null ? e2.episode : null);
      if (en2 == null) continue;
      var sn2 = e2.temporada != null ? e2.temporada : 1;
      var t2 = e2.titulo || e2.nombre || e2.title || e2.name || e2.titulo_episodio || null;
      if (!esAnimeBasico && t2 && esTituloEpisodioGenerico(t2, sn2, en2)) t2 = null;
      var b2 = e2.back_img || e2.still || e2.screenshot || e2.imagen || e2.image || null;
      var ov2 = e2.overview || e2.descripcion || e2.sinopsis || e2.sipnosis || e2.description || null;
      if (ov2) ov2 = String(ov2).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      var rowF = {
        temporada: Number(sn2),
        episodio: Number(en2),
        link: e2.link || e2.url || (origin + '/' + sidN + '/' + tp + '/' + sl + '/' + sn2 + '/' + en2)
      };
      if (t2) rowF.titulo = t2;
      if (ov2) rowF.overview = ov2;
      if (b2) rowF.back_img = b2;
      listaFlat.push(rowF);
    }
    if (listaFlat.length) {
      temporadas.push({
        temporada: 1,
        episodios: listaFlat.length,
        lista: listaFlat
      });
    }
  }

  var totalEps = 0;
  for (var tk = 0; tk < temporadas.length; tk++) totalEps += temporadas[tk].episodios || 0;

  // Imágenes del detalle básico: priorizar TMDB y conservar los campos de la fuente.
  // No generar ni modificar metadatos de AnimeAV1/JKAnime.
  var imdbIdBasico = det.imdb_id || (det.imdb && det.imdb.id) || null;
  if (imdbIdBasico != null) imdbIdBasico = String(imdbIdBasico).trim();
  var imdbValidoBasico = !!(imdbIdBasico && /^tt\d+$/i.test(imdbIdBasico));
  if (esAnimeBasico) imdbValidoBasico = false;
  function soloImagenTmdbBasico(value) {
    var u = String(value || '').trim();
    if (!/^https?:\/\/image\.tmdb\.org\/t\/p\//i.test(u)) return null;
    if (!/\.(?:jpe?g|png)(?:\?.*)?$/i.test(u)) return null;
    return u;
  }
  var portadaImdbBasico = esAnimeBasico
    ? (det.portada_imdb || null)
    : (soloImagenTmdbBasico(det.portada_tmdb) || soloImagenTmdbBasico(det.portada_imdb) || soloImagenTmdbBasico(det.portada) || soloImagenTmdbBasico(det.portada_fuente_raw));
  var logoBasico = esAnimeBasico
    ? (det.logo || det.logo_imdb || null)
    : (soloImagenTmdbBasico(det.logo_tmdb) || soloImagenTmdbBasico(det.logo) || soloImagenTmdbBasico(det.logo_imdb));
  var backdropBasico = esAnimeBasico
    ? (det.backdrop || null)
    : (soloImagenTmdbBasico(det.backdrop_tmdb) || soloImagenTmdbBasico(det.backdrop));
  var portadaBasica = esAnimeBasico
    ? (det.portada || det.portada_fuente_raw || portadaImdbBasico || null)
    : (portadaImdbBasico || null);

  var out = {
    success: true,
    basic: true,
    modo: 'streams',
    fuente: det.fuente || null,
    source_id: String(sidN),
    tipo: det.tipo || det.formato || 'Anime',
    slug: sl,
    // meta mínima solo para identificar (la ficha rica va en data-api)
    titulo: det.titulo || det.nombre || null,
    portada: portadaBasica,
    imdb_id: imdbValidoBasico ? imdbIdBasico : (det.imdb_id || null),
    portada_imdb: portadaImdbBasico,
    logo: logoBasico,
    backdrop: backdropBasico,
    url_extract: (sl && sidN) ? (origin + '/' + sidN + '/' + tp + '/' + sl) : (det.url_extract || null),
    url_vid: (sl && sidN) ? (origin + '/' + sidN + '/' + tp + '/b/' + sl) : null,
    // PLAYERS (película / OVA / página con embeds)
    total: reps.length || embeds.length || 0,
    reproductores: reps,
    embeds: embeds,
    // EPISODIOS (serie/anime) — solo links a vimeos
    temporadas: temporadas,
    total_temporadas: temporadas.length || det.total_temporadas || null,
    total_episodios: totalEps || det.total_episodios || null
  };
  Object.keys(out).forEach(function (k) {
    if (out[k] == null) delete out[k];
  });
  return out;
}

function slimResultadoLista(item, origin) {
  if (!item || typeof item !== 'object') return item;
  var fuente = item.fuente || (Array.isArray(item.fuentes) && item.fuentes[0]) || null;
  var sid = item.source_id != null ? String(item.source_id) : sourceIdFromName(fuente);
  var slug = item.slug || null;
  var tipo = item.tipo || item.type || 'Pelicula';
  var tipoPath = tipoPathDesdeTipo(tipo);
  var url = item.url_extract || item.url || item.link || null;
  if (!url && slug && sid) {
    url = (origin || '') + '/' + sid + '/' + tipoPath + '/' + slug;
  }
  var image = item.portada || item.image || item.portada_fuente_raw || null;

  // Año: campo year, fecha, o del título "(2026)"
  var year = item.year;
  if (year != null) {
    var ym = String(year).match(/(19|20)\d{2}/);
    year = ym ? ym[0] : String(year);
  }
  if (!year) {
    var titleForYear = item.titulo || item.nombre || item.title || slug || '';
    var ym2 = String(titleForYear).match(/\(((?:19|20)\d{2})\)/);
    if (ym2) year = ym2[1];
    else {
      var ym3 = String(titleForYear).match(/\b((?:19|20)\d{2})\b/);
      if (ym3) year = ym3[1];
    }
  }
  if (!year && item.fecha_estreno) {
    var ym4 = String(item.fecha_estreno).match(/(19|20)\d{2}/);
    if (ym4) year = ym4[1];
  }

  // date: fecha completa si hay; si no, el año
  var date =
    item.date ||
    item.fecha ||
    item.fecha_estreno ||
    item.release_date ||
    null;
  if (date != null) date = String(date).trim() || null;
  if (!date && year) date = String(year);

  var lang =
    item.lang ||
    item.idioma ||
    item.language ||
    null;
  if (!lang && (sid === '2' || fuente === 'hackstore')) lang = 'Latino';

  var titleOut = (function () {
    var t = limpiarTitulo(item.titulo || item.nombre || item.title || '') || '';
    if (tituloPareceRoto(t)) {
      var fs = tituloDesdeSlug(item.slug);
      if (fs) t = fs;
    }
    return t || null;
  })();

  var out = {
    title: titleOut,
    slug: slug,
    url: url,
    portada: image,
    source: fuente,
    type: tipo,
    lang: lang || null,
    year: year || null
  };
  if (sid) out.source_id = sid;
  if (slug && sid) {
    out.url_vid = (origin || '') + '/' + sid + '/' + tipoPath + '/b/' + slug;
  }
  Object.keys(out).forEach(function (k) {
    if (out[k] == null) delete out[k];
  });
  return out;
}

/** Minutos → "1h 31min" */
function minutosATexto(mins) {
  var n = parseInt(mins, 10);
  if (!n || n <= 0 || !isFinite(n)) return null;
  var h = Math.floor(n / 60);
  var m = n % 60;
  if (h > 0 && m > 0) return h + 'h ' + m + 'min';
  if (h > 0) return h + 'h';
  return m + 'min';
}

/**
 * Detalle: respuesta ordenada con meta IMDb/TMDB y atribución de fuente.
 * Descripción: prioridad página fuente; si no hay, IMDb/TMDB.
 */
/** Episodio en listado de serie: mínimo para navegar/reproducir */
function slimEpisodio(ep) {
  if (!ep || typeof ep !== 'object') return ep;
  var temporada = ep.temporada != null ? ep.temporada : (ep.season != null ? ep.season : null);
  var episodio = ep.episodio != null ? ep.episodio : (ep.episode != null ? ep.episode : null);

  var titulo = ep.titulo || ep.name || ep.nombre || ep.title || null;
  if (titulo) {
    titulo = String(titulo).trim();
    titulo = titulo
      .replace(/^.*?\b\d+\s*[x×]\s*\d+\s*[-–:|]?\s*/i, '')
      .replace(/^.*?\bT\s*\d+\s*E\s*\d+\s*[-–:|]?\s*/i, '')
      .replace(/^.*?\bTemporada\s*\d+\s*(Episodio|Cap[ií]tulo)?\s*\d+\s*[-–:|]?\s*/i, '')
      .replace(/^(Episodio|Cap[ií]tulo|Episode|Chapter)\s*\d+\s*[-–:|]?\s*/i, '')
      .trim();
    if (!titulo || /^\d+$/.test(titulo)) titulo = null;
  }

  // Solo overview (no duplicar descripcion/sinopsis)
  var overview =
    ep.overview || ep.descripcion || ep.sinopsis || ep.sipnosis || ep.description || null;
  if (overview) {
    overview = String(overview).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!overview) overview = null;
  }

  var out = {};
  if (temporada != null) out.temporada = temporada;
  if (episodio != null) out.episodio = episodio;
  if (titulo) out.titulo = titulo;
  if (overview) out.overview = overview;
  if (ep.slug) out.slug = ep.slug;
  if (ep.link) out.link = ep.link;
  if (ep.episode_id != null) out.episode_id = ep.episode_id;
  if (ep.postId != null) out.postId = ep.postId;
  function normBackImg(u) {
    if (!u) return null;
    u = String(u).trim();
    if (!u) return null;
    if (/^https?:\/\//i.test(u)) return u;
    if (u.charAt(0) === '/') return 'https://image.tmdb.org/t/p/w342' + u;
    return u;
  }
  // Preferir back_img original de la fuente; no pisar
  if (ep.back_img) out.back_img = normBackImg(ep.back_img);
  else if (ep.screenshot) out.back_img = normBackImg(ep.screenshot);
  else if (ep.still || ep.still_path) out.back_img = normBackImg(ep.still || ep.still_path);

  var reps = ep.reproductores || [];
  var embeds = ep.embeds || [];
  var descargas = ep.descargas || ep.downloads || [];
  if (reps.length) out.reproductores = reps;
  if (embeds.length) out.embeds = embeds;
  if (descargas.length) out.descargas = descargas;

  return out;
}

function slimTemporada(t) {
  if (!t || typeof t !== 'object') return t;
  var epsRaw = t.lista || t.episodios || t.capitulos || [];
  if (typeof epsRaw === 'number') {
    var outNum = {
      temporada: t.temporada != null ? t.temporada : (t.season_number != null ? t.season_number : null),
      episodios: epsRaw
    };
    if (Array.isArray(t.lista) && t.lista.length) {
      outNum.lista = t.lista.map(slimEpisodio);
      outNum.episodios = outNum.lista.length;
    }
    if (outNum.temporada == null) delete outNum.temporada;
    return outNum;
  }
  var lista = Array.isArray(epsRaw) ? epsRaw.map(slimEpisodio) : [];
  var declared = parseInt(t.total_episodios != null ? t.total_episodios : (t.episodios_count || 0), 10) || 0;
  var count = lista.length
    ? ((declared > lista.length * 2 && lista.length <= 24) ? lista.length : Math.max(declared, lista.length))
    : declared;
  var out = {
    temporada: t.temporada != null ? t.temporada : (t.season_number != null ? t.season_number : null),
    episodios: count
  };
  if (lista.length) out.lista = lista;
  if (out.temporada == null) delete out.temporada;
  return out;
}

/**
 * Detalle limpio:
 * - rating + rating_source (imdb | tmdb | fuente)
 * - imdb/tmdb solo id + rating + votos (sin duplicar géneros/duración/portada)
 * - sin titulo_tmdb
 * - sin campos null innecesarios
 */


/**
 * Solo 1 reproductor HLS "sin ads" para no ralentizar.
 * Orden: vimeos → streamwish → vidhide → goodstream → m3u8 directo → voe (último)
 * El resto de embeds (streamtape, ok.ru, etc.) se dejan como fallback iframe.
 */
function rankingReproductorHls(rep) {
  if (!rep || !rep.url) return 999;
  var u = String(rep.url).toLowerCase();
  var s = String(rep.servidor || rep.provider || '').toLowerCase();
  var prov = '';
  try {
    if (typeof detectarProviderEmbedFull === 'function') prov = detectarProviderEmbedFull(u) || '';
  } catch (e) {}
  if (!prov && typeof detectarProviderPorServidor === 'function') {
    prov = detectarProviderPorServidor(s) || '';
  }
  if (!prov) {
    if (s.indexOf('jkplayer') !== -1 || u.indexOf('jkplayer') !== -1) prov = 'jkplayer';
    else if (s.indexOf('vimeos') !== -1 || u.indexOf('vimeos') !== -1) prov = 'vimeos';
    else if (s.indexOf('streamwish') !== -1 || u.indexOf('streamwish') !== -1) prov = 'streamwish';
    else if (s.indexOf('vidhide') !== -1 || u.indexOf('vidhide') !== -1 || u.indexOf('callistanise') !== -1) prov = 'vidhide';
    else if (s.indexOf('goodstream') !== -1 || u.indexOf('goodstream') !== -1) prov = 'goodstream';
    else if (s.indexOf('voe') !== -1 || u.indexOf('voe') !== -1) prov = 'voe';
  }
  if (prov === 'jkplayer' || /jkanime\.net\/jkplayer/i.test(u)) return 0; // iframe JK, primero
  if (/\.m3u8(\?|$)/i.test(u) || /master\.txt(\?|$)/i.test(u)) return 5; // m3u8 directo
  if (prov === 'vimeos') return 1;
  if (prov === 'streamwish') return 2;
  if (prov === 'vidhide') return 3;
  if (prov === 'goodstream') return 4;
  if (prov === 'voe') return 6; // último entre HLS
  return 999; // no es HLS resoluble
}

/**
 * Orden interno de los enlaces extraídos de Embed69:
 * 1) contenedor original /f/
 * 2) Vidhide
 * 3) Embed69 /uqlink.php
 * 4) los demás servidores
 *
 * Solo reordena entre sí los elementos marcados via='embed69';
 * conserva intacto el orden relativo de todos los demás reproductores.
 */
function prioridadPlayerEmbed69(rep) {
  var u = String((rep && rep.url) || '').toLowerCase();
  var p = String((rep && rep.provider) || '').toLowerCase();
  var s = String((rep && rep.servidor) || '').toLowerCase();

  if (/embed69\.org\/f\//i.test(u)) return 0;
  if (p === 'vidhide' || /vidhide|morencius|filelions|earnvids|smoothpre/i.test(u + ' ' + s)) return 1;
  if (/embed69\.org\/uqlink\.php/i.test(u)) return 2;
  return 3;
}

function ordenarReproductoresConEmbed69(list) {
  if (!Array.isArray(list) || !list.length) return list || [];

  var ordenados = list.slice().sort(function (a, b) {
    return rankingReproductorHls(a) - rankingReproductorHls(b);
  });

  var posiciones = [];
  var embed69 = [];
  for (var i = 0; i < ordenados.length; i++) {
    if (ordenados[i] && String(ordenados[i].via || '').toLowerCase() === 'embed69') {
      posiciones.push(i);
      embed69.push(ordenados[i]);
    }
  }

  embed69.sort(function (a, b) {
    return prioridadPlayerEmbed69(a) - prioridadPlayerEmbed69(b);
  });

  for (var j = 0; j < posiciones.length; j++) {
    ordenados[posiciones[j]] = embed69[j];
  }
  return ordenados;
}

function esReproductorHlsResoluble(rep) {
  return rankingReproductorHls(rep) < 900;
}

/** Ordena todos los reproductores (vimeos primero, voe último). NO elimina ninguno. */
function elegirReproductoresRapidos(list) {
  if (!Array.isArray(list) || !list.length) return list || [];
  return ordenarReproductoresConEmbed69(list);
}

/** Capítulo: solo lo necesario para reproducir (meta en detalle de la serie) */
function formatearCapituloRespuesta(item, origin, ctx) {
  ctx = ctx || {};
  item = item || {};
  var sid = ctx.source_id || item.source_id || sourceIdFromName(item.fuente) || null;
  var slug = ctx.slug || item.slug || null;
  var temporada = ctx.season != null ? ctx.season : (item.temporada != null ? item.temporada : null);
  var episodio = ctx.episode != null ? ctx.episode : (item.episodio != null ? item.episodio : null);
  var tipoRuta = ctx.tipoRuta || 'serie';
  if (tipoRuta === 'anime') tipoRuta = 'anime';
  else if (tipoRuta === 'pelicula') tipoRuta = 'pelicula';
  else tipoRuta = 'serie';

  var reproductores = item.reproductores || [];
  var embeds = item.embeds || [];
  // Si embeds son strings, normalizar
  if (embeds.length && typeof embeds[0] === 'string') {
    embeds = embeds.map(function (u) { return { url: u }; });
  }
  // Unificar: preferir reproductores; si vacío usar embeds
  if (!reproductores.length && embeds.length) {
    reproductores = embeds.slice();
  }
  // Dedupe por url
  var seenU = Object.create(null);
  var repsClean = [];
  for (var ri = 0; ri < reproductores.length; ri++) {
    var rp = reproductores[ri];
    if (!rp || !rp.url) continue;
    var uk = String(rp.url);
    if (seenU[uk]) continue;
    seenU[uk] = true;
    repsClean.push(rp);
  }
  reproductores = repsClean;

  // Orden: vimeos > streamwish > vidhide > goodstream > otros > voe último
  reproductores = ordenarReproductoresConEmbed69(reproductores);

  // stream_url en TODOS (solo arma URL, no resuelve HLS aquí → respuesta rápida)
  for (var ri2 = 0; ri2 < reproductores.length; ri2++) {
    var rp2 = reproductores[ri2];
    if (!rp2 || !rp2.url) continue;
    var u2 = String(rp2.url);
    if (/\.m3u8(\?|$)/i.test(u2) || /master\.txt(\?|$)/i.test(u2)) {
      rp2.hls = u2;
      // Fuente 9 / HLS: igual que Hackstore → PROXY_BASE si está configurado
      rp2.stream_url =
        typeof proxyUrlFor === 'function'
          ? proxyUrlFor(origin, u2, 'https://embed69.org/')
          : origin + '/proxy?url=' + encodeURIComponent(u2);
      rp2.hls_resolve = rp2.stream_url;
      rp2.tipo = 'hls';
      continue;
    }
    var prov2 = null;
    try { prov2 = detectarProviderEmbedFull(u2); } catch (e3) {}
    if (!prov2) {
      try { prov2 = detectarProviderPorServidor(rp2.servidor); } catch (e4) {}
    }
    if (prov2) rp2.provider = prov2;
    if (prov2 === 'streamwish') {
      rp2.stream_url = origin + '/wish/streamurl?url=' + encodeURIComponent(u2);
    } else if (prov2 === 'vidhide') {
      rp2.stream_url = origin + '/vidhide/streamurl?url=' + encodeURIComponent(u2);
    } else if (prov2 === 'voe') {
      rp2.stream_url = origin + '/voe/streamurl?url=' + encodeURIComponent(u2);
    } else if (prov2 === 'goodstream') {
      rp2.stream_url = origin + '/goodstream/streamurl?url=' + encodeURIComponent(u2);
    } else if (prov2 === 'vimeos') {
      rp2.stream_url = origin + '/resolve/vimeos?url=' + encodeURIComponent(u2) + '&proxy=1';
    } else if (prov2 === 'streamtape') {
      rp2.stream_url = origin + '/streamtape/streamurl?url=' + encodeURIComponent(u2);
    } else {
      // genérico: mismo estilo tvymas, resolución bajo demanda
      rp2.stream_url = origin + '/streamurl?url=' + encodeURIComponent(u2);
    }
    rp2.hls_resolve = rp2.stream_url;
    rp2.tipo = rp2.tipo || 'reproductor';
    // Campos estilo API rápida
    if (!rp2.link) rp2.link = u2;
    if (!rp2.server && rp2.servidor) rp2.server = String(rp2.servidor).toLowerCase();
    if (!rp2.name && rp2.servidor) {
      rp2.name = String(rp2.servidor).charAt(0).toUpperCase() + String(rp2.servidor).slice(1);
    }
    var idi = String(rp2.idioma || rp2.language || '').toLowerCase();
    if (!rp2.language) {
      if (/lat|latino|espa[nñ]ol\s*latino/i.test(idi)) rp2.language = 'LATINO';
      else if (/sub/i.test(idi)) rp2.language = 'SUBTITULADO';
      else if (/cast|espa[nñ]ol/i.test(idi)) rp2.language = 'CASTELLANO';
      else if (/eng|ingl/i.test(idi)) rp2.language = 'ENGLISH';
      else if (rp2.idioma) rp2.language = String(rp2.idioma).toUpperCase();
    }
    if (!rp2.lang_code) {
      if (rp2.language === 'LATINO') rp2.lang_code = 'LAT';
      else if (rp2.language === 'SUBTITULADO') rp2.lang_code = 'SUB';
      else if (rp2.language === 'CASTELLANO') rp2.lang_code = 'CAST';
      else if (rp2.language === 'ENGLISH') rp2.lang_code = 'ENG';
    }
  }
  var descargas = item.descargas || item.downloads || [];

  var urlExtract = null;
  if (slug && sid && origin && temporada != null && episodio != null) {
    urlExtract = origin + '/' + sid + '/' + tipoRuta + '/' + slug + '/' + temporada + '/' + episodio;
  }

  // Meta del episodio primero; reproductores al final
  var epDesc =
    item.descripcion ||
    item.overview ||
    item.sinopsis ||
    item.synopsis ||
    null;
  if (epDesc) epDesc = String(epDesc).trim() || null;

  var out = {
    success: item.success !== false,
    tipo: 'Capitulo',
    fuente: item.fuente || null,
    source_id: sid != null ? String(sid) : null,
    slug: slug,
    titulo: item.titulo_serie || item.titulo || null,
    titulo_serie: item.titulo_serie || item.titulo || null,
    titulo_episodio: item.titulo_episodio || item.nombre || null,
    temporada: temporada,
    episodio: episodio,
    descripcion: epDesc,
    overview: epDesc,
    portada: item.portada || null,
    back_img: item.back_img || item.still || null,
    duracion: item.duracion != null ? item.duracion : (item.runtime != null ? item.runtime : null),
    total: reproductores.length,
    reproductores: reproductores,
    descargas: descargas
  };
  if (urlExtract) out.url_extract = urlExtract;
  if (item.link) out.link = item.link;
  if (item.postId != null) out.postId = item.postId;
  if (item.nombre && !out.titulo_episodio) out.titulo_episodio = item.nombre;

  Object.keys(out).forEach(function (k) {
    if (out[k] == null) delete out[k];
  });
  return out;
}

/**
 * Detalle organizado, sin duplicados:
 * rating + rating_source en raíz; imdb/tmdb solo ids (y rating si difiere)
 * generos (array) sin "genero" string; estado sin triplicar en_emision/finalizado
 * series: sin embeds/reproductores vacíos (van por capítulo)
 */
function formatearDetalleRespuesta(item, origin) {
  if (!item || typeof item !== 'object') return item;

  // Descripción: siempre la de la fuente si existe (aunque sea corta).
  // Meta solo si no hay texto de fuente. esDescripcionBasura no aplica a la fuente.
  var descFuente = String(item.descripcion_fuente || item.descripcion || '').trim();
  var desc = null;
  if (descFuente) {
    desc = typeof limpiarDescripcionFuente === 'function' ? limpiarDescripcionFuente(descFuente) : descFuente;
  } else {
    desc = (item.imdb && item.imdb.descripcion) || item.descripcion_imdb || item.descripcion_tmdb || null;
    if (desc && typeof esDescripcionBasura === 'function' && esDescripcionBasura(desc)) {
      desc = null;
    }
    if (desc && typeof limpiarDescripcionFuente === 'function') desc = limpiarDescripcionFuente(desc);
  }

  var ratingImdb = null;
  var ratingTmdb = null;
  if (item.imdb && item.imdb.rating != null) ratingImdb = normalizarCalificacion(item.imdb.rating);
  if (ratingImdb == null && item.rating_imdb != null) ratingImdb = normalizarCalificacion(item.rating_imdb);
  if (item.tmdb && item.tmdb.rating != null) ratingTmdb = normalizarCalificacion(item.tmdb.rating);
  if (ratingTmdb == null && item.rating_tmdb != null) ratingTmdb = normalizarCalificacion(item.rating_tmdb);

  // Preferir rating_fuente (media.score AV1) sobre rating que Cinemeta pudo haber tocado
  var ratingFuente = item.rating_fuente != null ? normalizarCalificacion(item.rating_fuente) : null;
  if (ratingFuente == null && item.calificacion != null) ratingFuente = normalizarCalificacion(item.calificacion);
  if (ratingFuente == null && item.rating != null) ratingFuente = normalizarCalificacion(item.rating);

  var rating = null;
  var rating_source = null;
  var esAnimeAv1Fmt =
    String(item.fuente || '') === 'animeav1' ||
    String(item.source_id || '') === '4';
  var esJkFmt =
    String(item.fuente || '') === 'jkanime' ||
    String(item.source_id || '') === '5' ||
    /jkanime|^jk$/i.test(String(item.fuente || item.source_id || ''));
  // AnimeAV1 (4) y JK (5): rating SIEMPRE de la página (fuente); IMDb solo en rating_imdb
  if (esAnimeAv1Fmt || esJkFmt) {
    if (ratingFuente != null) {
      rating = ratingFuente; // puede ser 0
      rating_source = 'fuente';
    } else {
      rating = esJkFmt ? null : 0;
      rating_source = 'fuente';
    }
    if (ratingImdb == null && item.rating_imdb != null) {
      ratingImdb = normalizarCalificacion(item.rating_imdb);
    }
  } else if (ratingImdb != null) {
    rating = ratingImdb;
    rating_source = 'imdb';
  } else if (item.mal_id && ratingFuente != null) {
    rating = ratingFuente;
    rating_source = 'mal';
  } else if (item.imdb_id && ratingFuente != null) {
    rating = ratingFuente;
    rating_source = 'imdb';
  } else if (ratingTmdb != null) {
    rating = ratingTmdb;
    rating_source = 'tmdb';
  } else if (item.tmdb_id && ratingFuente != null) {
    rating = ratingFuente;
    rating_source = 'tmdb';
  } else if (ratingFuente != null) {
    rating = ratingFuente;
    rating_source = 'fuente';
  }

  var votos = null;
  if (item.imdb && item.imdb.votos != null) votos = item.imdb.votos;
  else if (item.votos != null) votos = item.votos;
  else if (item.votos_imdb != null) votos = item.votos_imdb;

  var duracion = item.duracion != null ? item.duracion : (item.imdb && item.imdb.duracion != null ? item.imdb.duracion : null);
  var duracionTexto = item.duracion_texto || minutosATexto(duracion) || (item.imdb && item.imdb.duracion_texto) || null;
  var certificacion = item.certificacion || (item.imdb && item.imdb.certificacion) || item.clasificacion || null;

  var generos = Array.isArray(item.generos) && item.generos.length
    ? item.generos
    : (item.imdb && Array.isArray(item.imdb.generos) ? item.imdb.generos : null);
  if ((!generos || !generos.length) && item.genero) {
    generos = String(item.genero).split(',').map(function (g) { return g.trim(); }).filter(Boolean);
  }
  if (generos && !generos.length) generos = null;

  var imdbId = item.imdb_id || (item.imdb && item.imdb.id) || null;
  var tmdbId = item.tmdb_id || (item.tmdb && item.tmdb.id) || null;

  // IDs solo en raíz (imdb_id / tmdb_id); sin objetos {id} duplicados
  var imdbObj = null;
  var tmdbObj = null;

  var tipo = item.tipo || 'Pelicula';
  var sid = item.source_id != null ? String(item.source_id) : sourceIdFromName(item.fuente);
  var slug = item.slug || null;
  var tipoPath = tipoPathDesdeTipo(tipo);
  var urlExtract = item.url_extract || null;
  if (!urlExtract && slug && sid && origin) {
    urlExtract = origin + '/' + sid + '/' + tipoPath + '/' + slug;
  }

  // Preferir portada de la fuente; metahub solo en portada_imdb
  var portadaFuenteRaw =
    item.portada_fuente_raw ||
    (item.portada && !esPortadaMetahub(item.portada) ? item.portada : null) ||
    null;
  var esAnimePosterFmt =
    /anime/i.test(String(tipo || '')) ||
    /animeav1|jkanime/i.test(String(item.fuente || '')) ||
    String(sid || '') === '4' || String(sid || '') === '5';
  var portadaFuente = (!esAnimePosterFmt && esPortadaWebp(portadaFuenteRaw)) ? null : portadaFuenteRaw;
  var portada =
    portadaFuente ||
    (item.portada && (esAnimePosterFmt || !esPortadaWebp(item.portada)) && !esPortadaMetahub(item.portada) ? item.portada : null) ||
    item.portada_tmdb ||
    item.portada_imdb ||
    item.portada ||
    null;
  if (portadaFuente && esPortadaMetahub(portada) && portadaFuente) {
    portada = portadaFuente;
  }
  var titulo = limpiarTitulo(item.titulo || '') || null;
  var tituloOrig = item.titulo_original || null;
  var tituloOrig = item.titulo_original || null;
  if (!tituloOrig && item.titulo_tmdb && String(item.titulo_tmdb).toLowerCase() !== String(titulo || '').toLowerCase()) {
    tituloOrig = item.titulo_tmdb;
  }
  // NO borrar si es igual al título (PelisPlus: @ Amor es amor)

  // Estado unificado (series)
  var estado = item.estado || null;
  if (!estado && item.status) {
    var stFmt = normalizarEstadoEmision(item.status);
    estado = stFmt.estado;
    if (item.en_emision == null) item.en_emision = stFmt.en_emision;
    if (item.finalizado == null) item.finalizado = stFmt.finalizado;
  }
  if (!estado) {
    if (item.finalizado === true) estado = 'Finalizado';
    else if (item.en_emision === true) estado = 'En emisión';
  }

  var esSerieAnime = esTipoConEpisodios(tipo);
  var reps = item.reproductores || [];
  var embeds = item.embeds || [];
  var descargas = item.descargas || item.downloads || [];
  // En ficha de serie no tiene sentido lista vacía de players (van por capítulo)
  var incluirPlayers = !esSerieAnime || reps.length > 0 || embeds.length > 0;

  // Orden lógico: portada → portada_imdb → logo → backdrop → portada_fuente_raw (como JK)
  var out = {
    success: item.success !== false,
    fuente: item.fuente || null,
    source_id: sid,
    tipo: tipo,
    link: item.link || null,
    slug: slug,
    titulo: titulo,
    titulo_original: tituloOrig,
    portada: portada,
    portada_tmdb: item.portada_tmdb || null,
    portada_imdb: item.portada_imdb || null,
    logo: item.logo || item.logo_imdb || null,
    backdrop_fun: item.backdrop_fun || item.backdrop_fuente || null,
    backdrop: item.backdrop || item.backdrop_fun || item.backdrop_fuente || null,
    portada_fuente_raw: portadaFuenteRaw || null,
    descripcion: desc,
    year: (function () {
      var al = alinearFechaConYear(item.year, item.fecha_estreno);
      return al.year || item.year || null;
    })(),
    fecha_estreno: (function () {
      var al = alinearFechaConYear(item.year, item.fecha_estreno);
      return al.fecha_estreno;
    })(),
    rating: rating,
    rating_source: rating_source,
    rating_imdb: (typeof ratingImdb !== 'undefined' && ratingImdb != null) ? ratingImdb : (item.rating_imdb != null ? normalizarCalificacion(item.rating_imdb) : null),
    votos: votos,
    generos: generos,
    duracion: duracion,
    duracion_texto: duracionTexto,
    certificacion: certificacion,
    actores: Array.isArray(item.actores) && item.actores.length ? item.actores : null,
    estado: esSerieAnime ? estado : null,
    imdb_id: imdbId,
    tmdb_id: tmdbId,
    imdb: imdbObj,
    tmdb: tmdbObj,
    poster_source: (portadaFuente ? String(item.fuente || item.poster_source || 'fuente') : (item.poster_source || (!esAnimePosterFmt && portadaFuenteRaw && esPortadaWebp(portadaFuenteRaw) ? (item.portada_tmdb ? 'tmdb' : (item.portada_imdb ? 'imdb' : null)) : null))),
    url_extract: urlExtract
  };

  if (item.logo_imdb && !out.logo) out.logo = item.logo_imdb;

  // Campos extra anime/JK (no tocar el resto de fuentes si vienen vacíos)
  if (item.studios) out.studios = item.studios;
  if (item.temporada_anime || item.temporada) {
    out.temporada_anime = item.temporada_anime || item.temporada || null;
    out.temporada = item.temporada || item.temporada_anime || null;
  }
  if (item.demografia) out.demografia = item.demografia;
  if (item.idiomas) out.idiomas = item.idiomas;
  if (item.titulos_alternativos) out.titulos_alternativos = item.titulos_alternativos;
  if (item.ultimo_episodio) out.ultimo_episodio = item.ultimo_episodio;
  if (item.titulo_latino) {
    out.titulo_latino = (typeof limpiarTituloHackstore === 'function')
      ? (limpiarTituloHackstore(item.titulo_latino) || item.titulo_latino)
      : item.titulo_latino;
  }
  if (item.titulo_original) out.titulo_original = item.titulo_original;

  if (item.director) out.director = item.director;
  if (item.elenco && item.elenco.length) out.elenco = item.elenco;
  if (item.pais) out.pais = item.pais;
  if (item.paises && item.paises.length) out.paises = item.paises;
  if (item.ultimo_episodio_url) out.ultimo_episodio_url = item.ultimo_episodio_url;
  if (item.proximo_episodio) out.proximo_episodio = item.proximo_episodio;
  if (item.fecha_estreno_texto) out.fecha_estreno_texto = item.fecha_estreno_texto;
  if (item.calidad) out.calidad = item.calidad;

  // Fuente 5: orden portada → portada_imdb → logo → backdrop (sin logo_imdb)
  if (String(sid) === '5' || String(item.fuente || '').toLowerCase() === 'jkanime') {
    if (out.portada_fuente_raw) {
      out.portada = out.portada_fuente_raw;
      out.poster_source = 'jkanime';
    }
    var logoJk = item.logo || item.logo_imdb || out.logo || null;
    var backdropJk = item.backdrop || out.backdrop || null;
    var portadaImdbJk = item.portada_imdb || out.portada_imdb || null;
    // Reordenar claves: portada, portada_imdb, logo, backdrop
    var ordered = {};
    var keys = Object.keys(out);
    var inserted = false;
    for (var ki = 0; ki < keys.length; ki++) {
      var k = keys[ki];
      if (k === 'portada_imdb' || k === 'logo' || k === 'logo_imdb' || k === 'backdrop' || k === 'portada_tmdb') continue;
      ordered[k] = out[k];
      if (k === 'portada') {
        if (portadaImdbJk) ordered.portada_imdb = portadaImdbJk;
        if (logoJk) ordered.logo = logoJk;
        if (backdropJk) ordered.backdrop = backdropJk;
        inserted = true;
      }
    }
    if (!inserted) {
      if (portadaImdbJk) ordered.portada_imdb = portadaImdbJk;
      if (logoJk) ordered.logo = logoJk;
      if (backdropJk) ordered.backdrop = backdropJk;
    }
    out = ordered;
  }

  // Episodios / temporadas (AV1 + JK)
  // OVA/ONA/Especial con ≤1 ep + concluido (o players en raíz) → como película: sin lista de caps
  var totalEps = item.total_episodios != null ? parseInt(item.total_episodios, 10) : null;
  var totalTemps = item.total_temporadas != null ? parseInt(item.total_temporadas, 10) : null;
  var tipoLowFmt = String(tipo || '').toLowerCase();
  var esCortoFmt = /^(ova|ona|especial)$/i.test(tipoLowFmt);
  var repsRoot = (item.reproductores && item.reproductores.length) || (item.embeds && item.embeds.length) || item.reproductor;
  var finalizadoFmt = item.finalizado === true || /conclu|finaliz|ended|finished|complete/i.test(String(item.estado || ''));
  var enEmisionFmt = item.en_emision === true || /emisi|airing|ongoing/i.test(String(item.estado || ''));
  // Contar eps reales en temps si total no viene
  if ((!totalEps || !isFinite(totalEps)) && Array.isArray(item.temporadas) && item.temporadas.length) {
    totalEps = 0;
    for (var ti0 = 0; ti0 < item.temporadas.length; ti0++) {
      var te0 = item.temporadas[ti0];
      if (!te0) continue;
      if (typeof te0.episodios === 'number') totalEps += te0.episodios;
      else if (Array.isArray(te0.lista)) totalEps += te0.lista.length;
      else if (Array.isArray(te0.episodios)) totalEps += te0.episodios.length;
    }
  }
  if ((!totalEps || !isFinite(totalEps)) && Array.isArray(item.episodios)) {
    totalEps = item.episodios.length;
  }
  var tratarCortoComoPeli =
    esCortoFmt &&
    (totalEps == null || totalEps <= 1) &&
    !enEmisionFmt &&
    (finalizadoFmt || !!repsRoot || totalEps === 1);

  if (tratarCortoComoPeli) {
    // Igual que fuente 4: players en raíz, sin temporadas/episodios
    out.temporadas = [];
    out.episodios = [];
    out.total_episodios = totalEps && totalEps > 0 ? totalEps : 1;
    out.total_temporadas = 0;
  } else if (esSerieAnime || esCortoFmt) {
    if (Array.isArray(item.temporadas) && item.temporadas.length) {
      out.temporadas = item.temporadas.map(slimTemporada);
      if (!totalTemps) totalTemps = out.temporadas.length;
      if (!totalEps || !isFinite(totalEps)) {
        totalEps = 0;
        for (var ti = 0; ti < out.temporadas.length; ti++) {
          var te = out.temporadas[ti];
          if (!te) continue;
          if (typeof te.episodios === 'number') totalEps += te.episodios;
          else if (Array.isArray(te.lista)) totalEps += te.lista.length;
          else if (Array.isArray(te.episodios)) totalEps += te.episodios.length;
        }
      }
    } else if (Array.isArray(item.episodios) && item.episodios.length) {
      out.episodios = item.episodios.map(slimEpisodio);
      if (!totalEps) totalEps = out.episodios.length;
    }
    if (totalTemps && isFinite(totalTemps)) out.total_temporadas = totalTemps;
    if (totalEps && isFinite(totalEps) && totalEps > 0) out.total_episodios = totalEps;
  }

  if (incluirPlayers) {
    // Película: mostrar TODOS los links; solo 1 con stream_url/hls (orden prioridad)
    var repsAll = reps.length ? reps : embeds;
    // Normalizar embeds string → objetos
    if (repsAll.length && typeof repsAll[0] === 'string') {
      repsAll = repsAll.map(function (u) { return { url: u, tipo: 'reproductor' }; });
    }
    // Dedupe
    var seenP = Object.create(null);
    var repsDedup = [];
    for (var pi = 0; pi < repsAll.length; pi++) {
      var pr = repsAll[pi];
      if (!pr || !pr.url) continue;
      var pk = String(pr.url);
      if (seenP[pk]) continue;
      seenP[pk] = true;
      repsDedup.push(pr);
    }
    repsAll = repsDedup;
    if (typeof elegirReproductoresRapidos === 'function') {
      repsAll = elegirReproductoresRapidos(repsAll);
    }
    // attachStreamUrlList: solo el primero resoluble recibe stream_url
    if (origin && typeof attachStreamUrlList === 'function') {
      repsAll = attachStreamUrlList(origin, repsAll);
    }
    out.total = repsAll.length || (item.total != null ? item.total : 0);
    out.reproductores = repsAll;
    if (descargas && descargas.length) out.descargas = descargas;
  }

  if (tipo === 'Capitulo' || (item.temporada != null && item.episodio != null && !esSerieAnime)) {
    if (item.temporada != null) out.temporada = item.temporada;
    if (item.episodio != null) out.episodio = item.episodio;
    if (item.titulo_serie) out.titulo_serie = item.titulo_serie;
  }

  if (item.postId != null) out.postId = item.postId;
  if (item.formato) out.formato = item.formato;

  // Limpiar nulls / vacíos
  Object.keys(out).forEach(function (k) {
    if (out[k] == null) delete out[k];
    if (Array.isArray(out[k]) && !out[k].length) delete out[k];
  });

  return out;
}

function normalizarCamposResultado(item) {
  if (!item || typeof item !== 'object') return item;
  var campos = [
    'titulo', 'titulo_original', 'tipo', 'formato', 'fuente', 'source_id', 'slug',
    'portada', 'backdrop', 'descripcion', 'rating', 'calificacion', 'votos', 'year', 'fecha_estreno',
    'generos', 'genero', 'duracion', 'estado', 'en_emision', 'finalizado',
    'imdb_id', 'tmdb_id', 'url_extract'
  ];
  for (var i = 0; i < campos.length; i++) {
    if (item[campos[i]] === undefined) item[campos[i]] = null;
  }
  if (item.calificacion != null) item.calificacion = normalizarCalificacion(item.calificacion);
  if (item.rating != null) item.rating = normalizarCalificacion(item.rating);
  else if (item.calificacion != null) item.rating = item.calificacion;
  if (item.year != null) {
    var y = String(item.year).match(/(19|20)\d{2}/);
    item.year = y ? y[0] : null;
  }
  if (Array.isArray(item.generos) && !item.genero) {
    item.genero = item.generos.join(', ');
  }
  return item;
}

async function enriquecerListaConTmdb(lista, query, opts) {
  if (!lista || !lista.length) return lista;
  opts = opts || {};
  var light = !!opts.light;
  var maxItems = opts.maxItems > 0 ? opts.maxItems : lista.length;
  var CONCURRENCY = opts.concurrency > 0 ? opts.concurrency : (light ? 2 : 3);
  var i = 0;
  var limit = Math.min(lista.length, maxItems);

  async function worker() {
    while (i < limit) {
      var idx = i++;
      var item = lista[idx];
      if (!item || !item.titulo) continue;
      var sinPortada = !item.portada || (typeof esPortadaSospechosa === 'function' && esPortadaSospechosa(item.portada));
      var sinInfo = !item.descripcion || !item.genero;
      var sinRating = item.calificacion == null || item.calificacion === '' || item.calificacion === 0 || item.calificacion === '0';
      // Siempre enriquecer si falta portada, info o rating
      if (!sinPortada && !sinInfo && !sinRating && item.tmdb_id && !esFuentePelisplus(item)) continue;
      try {
        // Modo light (catálogos): NO scrapea ficha PelisPlus ni IMDb ES (muy pesado → 503/1102)
        if (!light) {
          if (esFuentePelisplus(item) || String(item.fuente || '').toLowerCase() === 'pelisplushd') {
            await enriquecerDesdeFichaPelisplus(item);
          }
        }
        var meta = await metaTmdbParaTitulo(
          item.titulo,
          item.tipo,
          extraerYearItem(item),
          light ? null : item.descripcion,
          light ? { light: true } : null
        );
        if (meta) aplicarMetaAResultadoBusqueda(item, meta);
        // Forzar rating si sigue vacío
        if ((item.calificacion == null || item.calificacion === '') && meta && meta.calificacion != null) {
          item.calificacion = normalizarCalificacion(meta.calificacion);
        }
        // Último recurso portada: solo meta del mismo año / sin conflicto
        var yIt = extraerYearItem(item);
        var yMt = meta && (meta.year || (meta.fecha_estreno ? String(meta.fecha_estreno).slice(0, 4) : null));
        var metaYearOk = !yIt || !yMt || String(yIt) === String(yMt);
        // Si portada_imdb quedó de otra obra, limpiarla
        if (!metaYearOk && item.portada_imdb) {
          item.portada_imdb = null;
          if (item.poster_source === 'imdb') item.poster_source = null;
        }
        if ((!item.portada || esPortadaSospechosa(item.portada))) {
          if (metaYearOk && item.portada_imdb && esPortadaUrlValida(item.portada_imdb)) {
            item.portada = item.portada_imdb;
            item.poster_source = 'imdb';
          } else if (item.portada_tmdb && esPortadaUrlValida(item.portada_tmdb)) {
            item.portada = item.portada_tmdb;
            item.poster_source = 'tmdb';
          } else if (metaYearOk && meta && meta.portada_tmdb && esPortadaUrlValida(meta.portada_tmdb)) {
            item.portada = meta.portada_tmdb;
            item.portada_tmdb = meta.portada_tmdb;
            item.poster_source = 'tmdb';
          } else if (metaYearOk && meta && meta.portada_imdb && esPortadaUrlValida(meta.portada_imdb)) {
            item.portada = meta.portada_imdb;
            item.portada_imdb = meta.portada_imdb;
            item.poster_source = 'imdb';
          } else if (item.portada_fuente_raw && esPortadaUrlValida(item.portada_fuente_raw)) {
            item.portada = item.portada_fuente_raw;
            item.poster_source = String(item.fuente || 'fuente');
          }
        }
        // Normalizar formato final
        if (item.calificacion != null) item.calificacion = normalizarCalificacion(item.calificacion);
      } catch (e) { /* siguiente */ }
    }
  }

  var jobs = [];
  for (var c = 0; c < Math.min(CONCURRENCY, lista.length); c++) {
    jobs.push(worker());
  }
  await Promise.all(jobs);
  return lista;
}

async function enriquecerDetalleConTmdb(detalle, tipoRuta) {
  if (!detalle || detalle.success === false) return detalle;
  try {
    var tipo = tipoRuta || detalle.tipo || '';
    var imdbId =
      detalle.imdb_id ||
      (detalle.imdb && detalle.imdb.id) ||
      null;

    function normTitleKey(s) {
      return String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    // Solo resolver id si falta
    if (!imdbId || !/^tt\d+$/i.test(String(imdbId))) {
      var alts = detalle.titulos_alternativos || {};
      var candidatosTitulo = [];
      function pushTit(t) {
        t = String(t || '').replace(/&#039;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
        if (!t || t.length < 2) return;
        if (candidatosTitulo.indexOf(t) === -1) candidatosTitulo.push(t);
      }
      pushTit(alts.ingles);
      pushTit(alts.sinonimos);
      pushTit(detalle.titulo_original);
      pushTit(detalle.titulo);
      pushTit(detalle.title);
      pushTit(detalle.nombre);
      // slug legible: one-piece → One Piece
      if (detalle.slug) {
        pushTit(String(detalle.slug).replace(/-[a-zA-Z0-9]{4,10}$/, '').replace(/-/g, ' '));
      }
      // quitar sufijos de temporada del título de búsqueda
      for (var ci = candidatosTitulo.length - 1; ci >= 0; ci--) {
        var cleaned = candidatosTitulo[ci]
          .replace(/\s*\(\d{4}\)\s*$/, '')
          .replace(/\s+(season|temporada|part|parte)\s*\d+$/i, '')
          .trim();
        pushTit(cleaned);
      }

      // Variantes anime romaji → inglés (kaijuu 8-gou movie → Kaiju No. 8)
      try {
        var extraTit = [];
        candidatosTitulo.forEach(function (t) {
          var x = String(t || '');
          var y = x
            .replace(/\bkaijuu\b/ig, 'Kaiju')
            .replace(/\b(\d+)\s*-?\s*gou\b/ig, 'No. $1')
            .replace(/\bmovie\b/ig, '')
            .replace(/\s+/g, ' ')
            .trim();
          if (y && y !== x) extraTit.push(y);
          var z = y.replace(/\bno\.?\s*/ig, '').replace(/\s+/g, ' ').trim();
          if (z && z.length > 3) extraTit.push(z);
        });
        extraTit.forEach(function (t) { pushTit(t); });
      } catch (_) {}

      var year = detalle.year || null;
      var t = String(tipo).toLowerCase();
      var kinds = /anime|serie|series|tv|dorama/.test(t)
        ? ['series', 'movie']
        : /movie|pelicula|film/.test(t)
          ? ['movie', 'series']
          : ['series', 'movie'];

      async function cinemetaSearch(kind, q) {
        var url =
          'https://v3-cinemeta.strem.io/catalog/' + kind +
          '/top/search=' + encodeURIComponent(String(q).trim()) + '.json';
        var res = await fetch(url, {
          headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' }
        });
        if (!res.ok) return [];
        var data = await res.json();
        return (data && data.metas) || [];
      }

      function scoreMeta(meta, qNorm, yearPref) {
        if (!meta) return -1;
        var id = meta.imdb_id || meta.id;
        if (!id || !/^tt\d+$/i.test(String(id))) return -1;
        // q vacío o muy corto → no matchear (evita 8½ / "8" / Movie genérico)
        if (!qNorm || String(qNorm).trim().length < 4) return -1;
        var nameN = normTitleKey(meta.name || meta.title || '');
        if (!nameN || nameN.length < 2) return -1;
        var sc = 0;
        if (nameN === qNorm) sc += 100;
        else if (nameN.indexOf(qNorm) === 0 || qNorm.indexOf(nameN) === 0) {
          // Prefijo solo si el nombre meta no es demasiado corto (evita "8" ⊂ "kaijuu 8 gou")
          if (Math.min(nameN.length, qNorm.length) < 5 && nameN !== qNorm) return -1;
          sc += 70;
        } else if (nameN.indexOf(qNorm) !== -1 || qNorm.indexOf(nameN) !== -1) {
          if (Math.min(nameN.length, qNorm.length) < 5) return -1;
          sc += 40;
        } else {
          // Tokens en común (ignorar números sueltos y palabras basura)
          var stop = { movie: 1, the: 1, and: 1, part: 1, season: 1, vol: 1, no: 1, gou: 1 };
          var tq = qNorm.split(' ').filter(function (t) {
            return t.length > 2 && !stop[t] && !/^\d+$/.test(t);
          });
          var tn = nameN.split(' ').filter(function (t) {
            return t.length > 2 && !stop[t] && !/^\d+$/.test(t);
          });
          if (!tq.length || !tn.length) return -1;
          var hit = 0;
          for (var i = 0; i < tq.length; i++) {
            if (tn.indexOf(tq[i]) !== -1) hit++;
          }
          if (hit === 0) return -1;
          sc += 25 + hit * 15;
        }
        // Año: bonus si coincide; penalización fuerte si difiere mucho (2025 vs 1963)
        if (yearPref) {
          var ri = String(meta.releaseInfo || meta.year || '');
          var ym = ri.match(/(19|20)\d{2}/);
          if (ri.indexOf(String(yearPref)) !== -1) sc += 30;
          else if (ym) {
            var dy = Math.abs(parseInt(ym[0], 10) - parseInt(String(yearPref), 10));
            if (dy > 8) return -1;
            if (dy > 3) sc -= 20;
          }
        }
        if (meta.type === 'series') sc += 5;
        return sc;
      }

      // Limitar candidatos (evita timeout en Workers): máx 3 títulos × kinds prioritarios
      if (candidatosTitulo.length > 4) candidatosTitulo = candidatosTitulo.slice(0, 4);
      var bestId = null;
      var bestScore = -1;
      for (var ki = 0; ki < kinds.length && bestScore < 100; ki++) {
        for (var ti = 0; ti < candidatosTitulo.length && bestScore < 100; ti++) {
          try {
            var metas = await cinemetaSearch(kinds[ki], candidatosTitulo[ti]);
            var qn = normTitleKey(candidatosTitulo[ti]);
            for (var mi = 0; mi < metas.length; mi++) {
              var sc = scoreMeta(metas[mi], qn, year);
              if (sc > bestScore) {
                bestScore = sc;
                bestId = String(metas[mi].imdb_id || metas[mi].id);
              }
              if (bestScore >= 100) break;
            }
          } catch (eSearch) { /* next */ }
        }
      }
      if (bestId && bestScore >= 50) imdbId = bestId;

      // 2) OMDb si Cinemeta no dio id
      if (!imdbId) {
        for (var oi = 0; oi < Math.min(3, candidatosTitulo.length); oi++) {
          try {
            var ou =
              'https://www.omdbapi.com/?t=' + encodeURIComponent(candidatosTitulo[oi]) +
              '&type=' + (kinds[0] === 'movie' ? 'movie' : 'series') +
              '&apikey=' + encodeURIComponent(__OMDB_KEY__ || 'trilogy');
            if (year) ou += '&y=' + encodeURIComponent(String(year));
            var oRes = await fetch(ou, { headers: { Accept: 'application/json' } });
            if (oRes.ok) {
              var od = await oRes.json();
              if (od && od.Response !== 'False' && od.imdbID) {
                imdbId = String(od.imdbID);
                break;
              }
            }
          } catch (e2) {}
        }
      }

      if (imdbId) detalle.imdb_id = imdbId;
    }

    // Con id → Cinemeta para metadatos; imágenes se completan después con TMDB.
    if (detalle.imdb_id) {
      detalle = await enriquecerSoloCinemeta(detalle, tipo);
    }

    // ============================================================
    // Kinox-style: SIEMPRE intentar TMDB para rellenar huecos
    // (aunque no haya imdb_id). Nunca pisa datos buenos de la fuente.
    // ============================================================
    try {
      var descActual = String(detalle.descripcion || detalle.descripcion_fuente || '').trim();
      var descBasura = false;
      try {
        descBasura = typeof esDescripcionBasura === 'function' && esDescripcionBasura(descActual);
      } catch (eB) {
        descBasura = !descActual || descActual.length < 40;
      }
      var faltaAlgo =
        !descActual ||
        descBasura ||
        !detalle.backdrop ||
        !detalle.portada ||
        (detalle.calificacion == null && detalle.rating == null) ||
        !detalle.generos ||
        !detalle.generos.length ||
        !detalle.year;

      if (faltaAlgo && (__TMDB_KEY__ || null)) {
        var alts = detalle.titulos_alternativos || {};
        var metaT = await buscarMetaTmdbApi(
          detalle.titulo || detalle.title || detalle.nombre || '',
          tipo,
          detalle.year || null,
          {
            original: detalle.titulo_original || null,
            english: alts.ingles || alts.english || null,
            titulo_original: detalle.titulo_original || null,
            titulo_ingles: alts.ingles || null
          }
        );
        if (metaT) {
          if ((!descActual || descBasura) && metaT.descripcion) {
            detalle.descripcion = metaT.descripcion;
          }
          if (!detalle.backdrop && metaT.backdrop) {
            detalle.backdrop = metaT.backdrop;
          }
          if (metaT.portada_tmdb) {
            detalle.portada_tmdb = metaT.portada_tmdb;
            if (!detalle.portada) {
              detalle.portada = metaT.portada_tmdb;
              detalle.poster_source = detalle.poster_source || 'tmdb';
            }
          }
          if (detalle.calificacion == null && detalle.rating == null && metaT.calificacion != null) {
            detalle.calificacion = metaT.calificacion;
            detalle.rating = metaT.calificacion;
            if (!detalle.rating_source) detalle.rating_source = 'tmdb';
          }
          if ((!detalle.generos || !detalle.generos.length) && metaT.generos && metaT.generos.length) {
            detalle.generos = metaT.generos;
            detalle.genero = metaT.generos.join(', ');
          }
          if (!detalle.year && metaT.year) detalle.year = metaT.year;
          if (!detalle.fecha_estreno && metaT.fecha_estreno) {
            detalle.fecha_estreno = metaT.fecha_estreno;
          }
          if (!detalle.tmdb_id && metaT.tmdb_id) detalle.tmdb_id = metaT.tmdb_id;
          if (!detalle.titulo_original && metaT.titulo_original) {
            detalle.titulo_original = metaT.titulo_original;
          }
        }
      }
    } catch (eTmdbFill) { /* no bloquear detalle */ }

    return detalle;
  } catch (e) {
    return detalle;
  }
}

async function buscarUniversal(query, sourceFilter, limit) {
  sourceFilter = (sourceFilter || 'all').toLowerCase();
  limit = limit || 15;
  var q = String(query || '').trim();
  if (!q) throw new Error('Falta el termino de busqueda');

  // Universal: AV1 + pelis + doramas + bz (sin JKanime).
  // JK solo: /5?q= o /5/buscar (router aparte).
  // 2) Fuentes en paralelo
  /*
  var cadena = [
    { id: 'animeav1', aliases: ['animeav1', '4', 'av1'], fn: function () { return buscarAnimeAv1(q, limit); } },
    { id: 'doramasflix', aliases: ['doramasflix', '6', 'doramas', 'dfx'], fn: function () { return buscarDoramasflix(q, limit); } },
    { id: 'pelisplushd', aliases: ['pelisplushd', 'pelisplus', '3', 'pp'], fn: function () { return buscarPelisplus(q, limit); } },
    { id: 'pelisplushd_bz', aliases: ['pelisplushd_bz', '9', 'ppbz', 'bz'], fn: function () { return buscarPelisplusBz(q, limit); } },
    { id: 'lamovie', aliases: ['lamovie', '1', 'lm'], fn: function () { return buscarLamovie(q, limit); } },
    { id: 'hackstore', aliases: ['hackstore', '2', 'hs'], fn: function () { return buscarHackstore(q, limit); } }
  ];*/
    
  var cadena = [
    { id: 'animeav1', aliases: ['animeav1', '4', 'av1'], fn: function () { return buscarAnimeAv1(q, limit); } },
    { id: 'doramasflix', aliases: ['doramasflix', '6', 'doramas', 'dfx'], fn: function () { return buscarDoramasflix(q, limit); } },
    { id: 'pelisplushd_bz', aliases: ['pelisplushd_bz', '9', 'ppbz', 'bz'], fn: function () { return buscarPelisplusBz(q, limit); } },
    { id: 'pelisplushd', aliases: ['pelisplushd', 'pelisplus', '3', 'pp'], fn: function () { return buscarPelisplus(q, limit); } },
    { id: 'pelisplustv', aliases: ['pelisplustv', '10', 'pptv'], fn: function () { return buscarPelisplustv(q, limit); } },
    { id: 'cuevana', aliases: ['cuevana', '11', 'cuevana3', 'mubiplex'], fn: function () { return buscarCuevana(q, limit); } },
    { id: 'lamovie', aliases: ['lamovie', '1', 'lm'], fn: function () { return buscarLamovie(q, limit); } },
    { id: 'hackstore', aliases: ['hackstore', '2', 'hs'], fn: function () { return buscarHackstore(q, limit); } }
  ];

  
  function withTimeout(promise, ms) {
    return Promise.race([
      Promise.resolve(promise).catch(function () { return []; }),
      new Promise(function (resolve) { setTimeout(function () { resolve([]); }, ms); })
    ]);
  }

  var jobs = [];
/*  for (var i = 0; i < cadena.length; i++) {
    var c = cadena[i];
    if (sourceFilter !== 'all' && c.aliases.indexOf(sourceFilter) === -1) continue;
    // animeav1 pagina varias veces: más tiempo
    var tms = (c.id === 'animeav1') ? 12000 : 5000;
    jobs.push({ id: c.id, p: withTimeout(c.fn(), tms) });
  }
*/
   
  // Universal en paralelo: animeav1 + doramas + 9 (bz).
  // 3 / lamovie / hackstore solo en cascada si el 9 no da hits.
  for (var i = 0; i < cadena.length; i++) {
    var c = cadena[i];
    if (sourceFilter !== 'all' && c.aliases.indexOf(sourceFilter) === -1) continue;
    if (sourceFilter === 'all') {
      // 10 (pelisplustv) aislado: solo /10/... o source=pelisplustv
      if (c.id === 'pelisplushd' || c.id === 'lamovie' || c.id === 'hackstore' || c.id === 'pelisplustv' || c.id === 'cuevana') continue;
    }
    var tms = (c.id === 'animeav1') ? 12000
      : ((c.id === 'pelisplushd' || c.id === 'pelisplushd_bz') ? 15000 : 8000);
    jobs.push({ id: c.id, p: withTimeout(c.fn(), tms) });
  }
  var settled = await Promise.all(jobs.map(function (j) { return j.p; }));
  var todos = [];

  for (var ji = 0; ji < jobs.length; ji++) {
    var hits = settled[ji];
    var fid = jobs[ji].id;
    if (!Array.isArray(hits) || !hits.length) continue;

    for (var ti = 0; ti < hits.length; ti++) {
      if (!hits[ti]) continue;
      if (hits[ti].titulo) hits[ti].titulo = limpiarTitulo(hits[ti].titulo);
      delete hits[ti].alternativas;
      hits[ti].fuente = fid;
      hits[ti].fuentes = [fid];
      if (typeof sourceIdFromName === 'function') {
        hits[ti].source_id = sourceIdFromName(fid);
      }
      if (fid === 'pelisplushd' && hits[ti].portada) {
        hits[ti].portada_fuente_raw = hits[ti].portada;
        hits[ti].portada = null;
      }
    }

    var relevantes = [];
    for (var ri = 0; ri < hits.length; ri++) {
      if (resultadoRelevanteBusqueda(q, hits[ri])) {
        relevantes.push(hits[ri]);
      } else if (fid === 'pelisplushd_bz' || fid === 'pelisplushd' || fid === 'doramasflix' || fid === 'hackstore') {
        // Películas/series: aceptar si el slug contiene el query compacto
        var sk = String(hits[ri].slug || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        var qk = String(q || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
        if (sk && qk && sk.indexOf(qk) !== -1) relevantes.push(hits[ri]);
      }
    }
    relevantes = dedupePorSlugFuente(relevantes);
    for (var rj = 0; rj < relevantes.length; rj++) todos.push(relevantes[rj]);
  }
  // JKanime (5) NO entra aquí: solo /5?q= o /5/buscar.
  // Cascada pelis: solo si el 9 (bz) no trajo nada → 3 → lamovie → hackstore.
  // Si 9 sí trajo resultados, no se solicita 3 / lamovie / hackstore.
  if (sourceFilter === 'all') {
    function pushCascadeHits(hits, fid, sid) {
      if (!Array.isArray(hits) || !hits.length) return 0;
      var n = 0;
      for (var i = 0; i < hits.length; i++) {
        if (!hits[i]) continue;
        if (hits[i].titulo) hits[i].titulo = limpiarTitulo(hits[i].titulo);
        delete hits[i].alternativas;
        hits[i].fuente = fid;
        hits[i].fuentes = [fid];
        hits[i].source_id = sid;
        if (fid === 'pelisplushd' && hits[i].portada) {
          hits[i].portada_fuente_raw = hits[i].portada;
          hits[i].portada = null;
        }
        // filtro relevancia básico
        if (typeof resultadoRelevanteBusqueda === 'function' && !resultadoRelevanteBusqueda(q, hits[i])) {
          var sk = String(hits[i].slug || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          var qk = String(q || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
          if (!(sk && qk && sk.indexOf(qk) !== -1)) continue;
        }
        todos.push(hits[i]);
        n++;
      }
      return n;
    }
    var has9 = false;
    for (var z = 0; z < todos.length; z++) {
      if (String(todos[z].fuente || '') === 'pelisplushd_bz' || String(todos[z].source_id || '') === '9') {
        has9 = true;
        break;
      }
    }
    if (!has9) {
      try {
        var h3 = await withTimeout(buscarPelisplus(q, limit), 15000);
        if (pushCascadeHits(h3, 'pelisplushd', '3') === 0) {
          try {
            var hLm = await withTimeout(buscarLamovie(q, limit), 8000);
            if (pushCascadeHits(hLm, 'lamovie', '1') === 0) {
              try {
                var hHs = await withTimeout(buscarHackstore(q, limit), 8000);
                pushCascadeHits(hHs, 'hackstore', '2');
              } catch (eHs) { /* ignore */ }
            }
          } catch (eLm) { /* ignore */ }
        }
      } catch (e3) { /* ignore */ }
    }
  }

  // Fusionar misma obra entre fuentes (sin duplicados)
  var resultados = typeof fusionarResultadosBusqueda === 'function'
    ? fusionarResultadosBusqueda(todos)
    : dedupePorSlugFuente(todos);

  // Ordenar por score + coincidencia exacta de título con la query
  var qNormSort = normalizarTituloKey(q);
  resultados.sort(function (a, b) {
    function exactBoost(it) {
      if (!it || !qNormSort) return 0;
      var t = normalizarTituloKey(it.titulo || '');
      var s = normalizarTituloKey(String(it.slug || '').replace(/-/g, ' '));
      var b = 0;
      if (t === qNormSort || s === qNormSort) b += 500;
      // Anime fuente 4 con match fuerte
      if ((it.fuente === 'animeav1' || it.source_id === '4') &&
          (t === qNormSort || s === qNormSort || (t && t.indexOf(qNormSort) === 0))) {
        b += 200;
      }
      return b;
    }
    return (scoreItemBusqueda(b) + exactBoost(b)) - (scoreItemBusqueda(a) + exactBoost(a));
  });

  for (var sy = 0; sy < resultados.length; sy++) {
    var itS = resultados[sy];
    if (!itS) continue;
    if (String(itS.fuente || '').toLowerCase() !== 'animeav1' && String(itS.source_id || '') !== '4') continue;
    // Año solo si aparece en título o slug de AV1; si no, null
    var y = itS.year != null ? String(itS.year).match(/(19|20)\d{2}/) : null;
    y = y ? y[0] : null;
    if (y) {
      var blob = String(itS.titulo || '') + ' ' + String(itS.slug || '');
      if (blob.indexOf(y) === -1) itS.year = null;
    }
  }

  var fuenteUsada = null;
  if (resultados.length) {
    fuenteUsada = resultados[0].fuente || null;
  }

  return {
    success: true,
    query: q,
    fuente: fuenteUsada,
    total: resultados.length,
    resultados: resultados.slice(0, limit)
  };
}

async function buscarLamovie(query, limit) {
  var url = LAMOVIE_API + '/search?postType=any&q=' + encodeURIComponent(query) + '&postsPerPage=' + (limit || 15);
  var res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      'Accept': 'application/json'
    }
  });
  if (!res.ok) return [];
  var data = await res.json();
  var posts = (data && data.data && data.data.posts) ? data.data.posts : [];
  if (!Array.isArray(posts)) return [];

  var out = [];
  for (var i = 0; i < posts.length; i++) {
    var p = posts[i];
    var tipo = 'Pelicula';
    var path = 'peliculas';
    if (p.type === 'tvshows') { tipo = 'Serie'; path = 'series'; }
    if (p.type === 'animes') { tipo = 'Anime'; path = 'animes'; }

    var portada = '';
    if (p.images && p.images.poster) {
      portada = p.images.poster.indexOf('http') === 0
        ? p.images.poster
        : 'https://lamovie.org/wp-content/uploads' + p.images.poster;
    }

    out.push({
      titulo: p.title || '',
      tipo: tipo,
      fuente: 'lamovie',
      postId: p._id,
      slug: p.slug || '',
      link: LAMOVIE_BASE + '/' + path + '/' + (p.slug || '') + '/',
      portada: portada,
      year: p.release_date ? String(p.release_date).slice(0, 4) : null,
      calificacion: p.rating || p.imdb_rating || null
    });
  }
  return out;
}

/** Query limpia para buscadores: sin acentos raros, sin ":", sin mojibake */
/**
 * Convierte texto UTF-8 correcto a la forma mojibake que usa a veces pelisplushd.
 * "Código: Venganza" → "CÃ³digo: Venganza"
 * Así el buscador de la página fuente sí encuentra el título mal indexado.
 */
function aMojibakeLatin1(txt) {
  try {
    var bytes = new TextEncoder().encode(String(txt || ''));
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return out;
  } catch (e) {
    return String(txt || '');
  }
}

function normalizarQueryBusqueda(q) {
  var s = limpiarTexto(String(q || ''));
  // Quitar mojibake residual y normalizar Unicode
  try {
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  } catch (e) { /* ok */ }
  // "CÃ³digo" → "Codigo" si aún queda
  s = s.replace(/CAdigo|CÃ³digo|CÃ\x93digo/gi, 'Codigo');
  s = s.replace(/[:;|/\\]+/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}




// ========== HACKSTORE API (tmdb.hackstore.is) ==========
function hackstoreHeaders() {
  return Object.assign({}, HEADERS, {
    Accept: 'application/json',
    Origin: HACKSTORE_BASE,
    Referer: HACKSTORE_BASE + '/'
  });
}
async function hackstoreApiGet(path, params) {
  var qs = new URLSearchParams();
  if (params) {
    Object.keys(params).forEach(function (k) {
      if (params[k] != null && params[k] !== '') qs.set(k, String(params[k]));
    });
  }
  var url = HACKSTORE_API + path + (qs.toString() ? '?' + qs.toString() : '');
  var res = await fetch(url, { headers: hackstoreHeaders() });
  if (!res.ok) throw new Error('Hackstore API HTTP ' + res.status + ' ' + path);
  return res.json();
}
function hackstoreImg(path, size) {
  if (!path) return null;
  var p = String(path);
  if (/^https?:\/\//i.test(p)) return p;
  return HACKSTORE_TMDB_IMG + (size || 'w500') + (p.charAt(0) === '/' ? p : '/' + p);
}
function hackstoreKindToTipo(kind) {
  var k = String(kind || '').toLowerCase();
  if (k === 'tvshow' || k === 'tv' || k === 'series') return 'Serie';
  if (k === 'anime') return 'Anime';
  return 'Pelicula';
}

/** Limpia basura típica de títulos Hackstore/WordPress */
function limpiarTituloHackstore(tt) {
  tt = String(tt || '').trim();
  if (!tt) return '';
  tt = tt
    .replace(/^Descargar\s+(serie|pel[ií]cula|anime|ova|ona)?\s*/i, '')
    .replace(/^Ver\s+(serie|pel[ií]cula|online)?\s*/i, '')
    .replace(/\s*Descargar\s+Espa[nñ]ol\s+Latino.*/i, '')
    .replace(/\s*Online\s+Gratis.*/i, '')
    .replace(/\s*Ver\s+Online.*/i, '')
    .replace(/\s*[-|–]\s*HACKSTORE.*$/i, '')
    .replace(/\s*[-|–]\s*Hackstore.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return tt;
}

function mapHackstoreListItem(it, origin) {
  if (!it) return null;
  var kind = String(it.kind || 'movie').toLowerCase();
  var tipo = hackstoreKindToTipo(kind);
  var slug = it.slug || String(it.tmdb_id || '');
  var kindPath = tipo === 'Serie' ? 'serie' : tipo === 'Anime' ? 'anime' : 'pelicula';
  var url = (origin || '') + '/2/' + kindPath + '/' + encodeURIComponent(slug);
  if (it.tmdb_id) url += '?tmdb_id=' + encodeURIComponent(it.tmdb_id);
  function cleanHsTitle(tt) {
    tt = limpiarTituloHackstore(tt);
    return tt || slug;
  }
  var titleHs = cleanHsTitle(it.title || it.original_title || slug);
  return {
    title: titleHs,
    titulo: titleHs,
    slug: slug,
    url: url,
    link: HACKSTORE_BASE + '/' + (kind === 'tvshow' ? 'series' : kind === 'anime' ? 'animes' : 'peliculas') + '/' + slug,
    portada: hackstoreImg(it.poster_path, 'w500'),
    year: it.year ? String(it.year) : null,
    source: 'hackstore',
    type: tipo,
    lang: 'Latino',
    tipo: tipo,
    source_id: '2',
    url_vid: (origin || '') + '/2/' + kindPath + '/b/' + encodeURIComponent(slug),
    tmdb_id: it.tmdb_id || null,
    rating: it.vote_average != null ? Number(it.vote_average) : null,
    calificacion: it.vote_average != null ? Number(it.vote_average) : null,
    quality: it.quality || null,
    playable: !!it.playable,
    downloadable: !!it.downloadable
  };
}
function mapHackstoreDetalle(it, origin, extras) {
  extras = extras || {};
  if (!it) return null;
  var kind = String(it.kind || 'movie').toLowerCase();
  var tipo = hackstoreKindToTipo(kind);
  var slug = it.slug || String(it.tmdb_id || '');
  var kindPath = tipo === 'Serie' ? 'serie' : tipo === 'Anime' ? 'anime' : 'pelicula';
  var generos = (it.genres || []).map(function (g) { return g.title || g.name || g.slug; }).filter(Boolean);
  var studios = (it.studios || []).map(function (g) { return g.title || g.name; }).filter(Boolean);
  var networks = (it.networks || []).map(function (g) { return g.title || g.name; }).filter(Boolean);
  var countries = (it.countries || []).map(function (g) { return g.title || g.name; }).filter(Boolean);
  var out = {
    success: true,
    fuente: 'hackstore',
    source_id: '2',
    tipo: tipo,
    link: HACKSTORE_BASE + '/' + (kind === 'tvshow' ? 'series' : kind === 'anime' ? 'animes' : 'peliculas') + '/' + slug,
    slug: slug,
    titulo: (function () {
      var tt = limpiarTituloHackstore(it.title || it.original_title || slug || '');
      return tt || slug;
    })(),
    titulo_original: it.original_title || null,
    portada: hackstoreImg(it.poster_path, 'w500'),
    portada_fuente_raw: hackstoreImg(it.poster_path, 'original'),
    backdrop: hackstoreImg(it.backdrop_path, 'w1280'),
    logo: hackstoreImg(it.logo_path, 'w500'),
    descripcion: it.overview || null,
    tagline: it.tagline || null,
    year: it.year ? String(it.year) : null,
    fecha_estreno: it.release_date || it.first_air_date || null,
    fecha_fin: it.last_air_date || null,
    rating: it.vote_average != null ? Number(it.vote_average) : null,
    calificacion: it.vote_average != null ? Number(it.vote_average) : null,
    rating_source: 'fuente',
    popularity: it.popularity != null ? Number(it.popularity) : null,
    generos: generos,
    genero: generos.join(', '),
    duracion: it.runtime || null,
    duracion_texto: it.runtime ? (Math.floor(it.runtime / 60) + 'h ' + (it.runtime % 60) + 'min') : null,
    certificacion: it.certification || null,
    calidad: it.quality || null,
    estado: it.status || null,
    idioma_original: it.original_language || null,
    imdb_id: it.imdb_id || null,
    tmdb_id: it.tmdb_id || null,
    trailer: it.trailer_youtube_key ? ('https://www.youtube.com/watch?v=' + it.trailer_youtube_key) : null,
    studios: studios,
    networks: networks,
    paises: countries,
    pais: countries && countries.length ? countries[0] : null,
    director: it.director || (it.credits && it.credits.director) || null,
    elenco: (function () {
      if (Array.isArray(it.cast) && it.cast.length) {
        return it.cast.map(function (c) { return c.name || c.title || c; }).filter(Boolean);
      }
      if (Array.isArray(it.actors) && it.actors.length) return it.actors;
      if (typeof it.cast === 'string') return it.cast.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      return [];
    })(),
    titulo_latino: limpiarTituloHackstore(it.title_latino || it.titulo_latino || it.title || '') || null,
    playable: !!it.playable,
    downloadable: !!it.downloadable,
    number_of_seasons: it.number_of_seasons || it.available_seasons || null,
    number_of_episodes: it.number_of_episodes || it.available_episodes || null,
    available_seasons: it.available_seasons || null,
    available_episodes: it.available_episodes || null,
    latest_episode: it.latest_episode || null,
    poster_source: 'hackstore',
    url_extract: (origin || '') + '/2/' + kindPath + '/' + encodeURIComponent(slug),
    total: 0,
    reproductores: [],
    embeds: [],
    descargas: [],
    temporadas: []
  };
  if (extras.reproductores) {
    out.reproductores = extras.reproductores;
    out.embeds = extras.reproductores.map(function (r) { return r.url; });
    out.total = extras.reproductores.length;
  }
  if (extras.descargas) out.descargas = extras.descargas;
  if (extras.temporadas) {
    out.temporadas = extras.temporadas;
    out.total_temporadas = extras.temporadas.length;
    var te = 0;
    extras.temporadas.forEach(function (t) {
      te += (t.episodios && t.episodios.length) || t.total_episodios || 0;
    });
    out.total_episodios = te;
  }
  return out;
}
function mapHackstoreEmbed(e) {
  if (!e || !e.url) return null;
  // provider real desde host/url (API suele mandar server:"Online")
  var provider = null;
  try {
    if (typeof extraerServidor === "function") provider = extraerServidor(e.url);
  } catch (_) {}
  if (!provider || /^(online|server|servidor|unknown|desconocido)$/i.test(String(provider))) {
    var host = String(e.host || "").toLowerCase().replace(/^www\./, "");
    if (!host) {
      try {
        host = new URL(e.url).hostname.toLowerCase().replace(/^www\./, "");
      } catch (_) {}
    }
    if (host) {
      var base = host.split(".")[0];
      if (base === "voe" || host.indexOf("voe") !== -1) provider = "voe";
      else if (
        host.indexOf("streamwish") !== -1 ||
        host.indexOf("flaswish") !== -1 ||
        host.indexOf("strwish") !== -1
      )
        provider = "streamwish";
      else if (
        host.indexOf("vidhide") !== -1 ||
        host.indexOf("filelions") !== -1 ||
        host.indexOf("smoothpre") !== -1
      )
        provider = "vidhide";
      else if (host.indexOf("streamtape") !== -1 || host.indexOf("strtape") !== -1)
        provider = "streamtape";
      else if (host.indexOf("vimeos") !== -1) provider = "vimeos";
      else if (base) provider = base;
    }
  }
  if (!provider) provider = e.server || "online";
  provider = String(provider).toLowerCase().trim();

  // Idioma: API/HTML pueden traer lang | language | idioma | label | video_language
  var rawLang =
    e.lang ||
    e.language ||
    e.idioma ||
    e.label ||
    e.video_language ||
    e.lang_code ||
    "";
  if (!rawLang && e.subtitle) rawLang = "Subtitulado";
  // Si la fuente no manda idioma, en hackstore casi todo es latino
  if (!rawLang) rawLang = "Latino";

  var idioma =
    typeof normalizarIdiomaLabel === "function"
      ? normalizarIdiomaLabel(rawLang)
      : String(rawLang);
  if (!idioma || /desconocido|unknown|^null$/i.test(idioma)) idioma = "Latino";

  var language = String(idioma).toUpperCase();
  if (/lat/i.test(idioma)) language = "LATINO";
  else if (/sub/i.test(idioma)) language = "SUBTITULADO";
  else if (/cast/i.test(idioma)) language = "CASTELLANO";
  else if (/eng|ingl/i.test(idioma)) language = "ENGLISH";
  else if (/dual/i.test(idioma)) language = "DUAL";

  var lang_code = null;
  if (typeof langCodeLamovie === "function") lang_code = langCodeLamovie(idioma);
  if (!lang_code) {
    if (language === "LATINO") lang_code = "LAT";
    else if (language === "SUBTITULADO") lang_code = "SUB";
    else if (language === "CASTELLANO") lang_code = "CAST";
    else if (language === "ENGLISH") lang_code = "ENG";
    else if (language === "DUAL") lang_code = "DUAL";
  }

  // Calidad desde API/HTML (ej. "hd 720p", "1080p")
  var calidad = e.quality || e.calidad || null;
  if (!calidad && e.label) {
    var pl0 = typeof parseHackstorePlayerLabel === 'function' ? parseHackstorePlayerLabel(e.label) : null;
    if (pl0 && pl0.quality) calidad = pl0.quality;
  }
  // Si el "label" era tipo "vimeoshd 720p", no usarlo como idioma
  if (e.label && /\d{3,4}p|web-?dl|dual|hd\b/i.test(String(e.label)) && !e.lang && !e.language && !e.idioma) {
    // idioma ya default Latino; ok
  }
  // Nombre visible: provider + calidad
  var displayName = provider;
  if (e.server && !/^(online|server|servidor)$/i.test(String(e.server))) {
    displayName = String(e.server).trim();
  }
  if (e.label) {
    var lab = String(e.label).replace(/\s+/g, ' ').trim();
    if (lab && lab.length < 40) displayName = lab;
  } else if (calidad) {
    displayName = provider + ' ' + calidad;
  }

  return {
    url: e.url,
    provider: provider,
    servidor: provider,
    server: provider,
    name: displayName,
    idioma: idioma,
    lang: idioma,
    language: language,
    lang_code: lang_code,
    calidad: calidad,
    quality: calidad,
    host: e.host || null,
    subtitle: !!e.subtitle || /sub/i.test(String(idioma)),
    tipo: "reproductor",
    fuente: "hackstore"
  };
}
function mapHackstoreDownload(d) {
  if (!d || !d.url) return null;
  var raw =
    d.lang || d.language || d.idioma || d.label || "";
  var idioma =
    typeof normalizarIdiomaLabel === "function"
      ? normalizarIdiomaLabel(raw || "Latino")
      : raw || "Latino";
  return {
    url: d.url,
    servidor: d.server || "Download",
    idioma: idioma,
    language: String(idioma).toUpperCase(),
    lang_code:
      typeof langCodeLamovie === "function" ? langCodeLamovie(idioma) : null,
    calidad: d.quality || d.calidad || null,
    size: d.size || null,
    subtitle: !!d.subtitle,
    tipo: "descarga",
    fuente: "hackstore"
  };
}
async function hackstoreFetchCard(kind, tmdbId) {
  var key = String(kind) + ':' + String(tmdbId);
  var data = await hackstoreApiGet('/v1/cards', { items: key });
  var items = (data && data.items) || [];
  return items[0] || null;
}
async function hackstoreResolveBySlug(slug, preferKind) {
  slug = String(slug || '').replace(/\/+$/, '');
  if (!slug) return null;
  // tmdb_id numérico
  if (/^\d+$/.test(slug)) {
    var kinds = preferKind ? [preferKind, 'movie', 'tvshow', 'anime'] : ['movie', 'tvshow', 'anime'];
    for (var i = 0; i < kinds.length; i++) {
      try {
        var card = await hackstoreFetchCard(kinds[i], slug);
        if (card) return card;
      } catch (_) {}
    }
  }

  function normSlug(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/^(the|el|la)/, '');
  }
  function pickHit(items, wantSlug) {
    if (!items || !items.length) return null;
    var want = String(wantSlug || '').toLowerCase();
    var wantN = normSlug(wantSlug);
    var exact = null;
    var normExact = null;
    // Solo match exacto (o normalizado). NUNCA items[0] ni parcial flojo (revuelve titulos).
    for (var j = 0; j < items.length; j++) {
      var is = String(items[j].slug || '').toLowerCase();
      var isN = normSlug(items[j].slug);
      if (is === want) { exact = items[j]; break; }
      // reacher === reacher-2022 solo si la base sin año coincide y el query no trae año distinto
      if (!normExact && wantN && isN === wantN) normExact = items[j];
      if (!normExact && wantN && isN.indexOf(wantN) === 0 && isN.length - wantN.length <= 4) {
        // permitir sufijo año 4 digitos: reacher → reacher2022
        var suf = isN.slice(wantN.length);
        if (/^(19|20)\d{2}$/.test(suf)) normExact = items[j];
      }
    }
    return exact || normExact || null;
  }

  async function searchOnce(q) {
    q = String(q || '').trim();
    if (!q || q.length < 2) return [];
    try {
      var data = await hackstoreApiGet('/v1/search', { q: q, limit: 25 });
      return (data && data.items) || [];
    } catch (_) {
      return [];
    }
  }

  // La API de Hackstore falla con frases muy largas (0 resultados).
  // Probar varias consultas: completa → acortadas → palabras clave.
  var words = slug.replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  var queries = [];
  var full = words.join(' ');
  if (full) queries.push(full);
  // Ir quitando palabras del final
  for (var n = words.length - 1; n >= 2; n--) {
    queries.push(words.slice(0, n).join(' '));
  }
  // Sin artículos / preposiciones comunes
  var stop = { el:1, la:1, los:1, las:1, un:1, una:1, de:1, del:1, al:1, en:1, y:1, a:1, the:1, of:1, to:1 };
  var keyWords = words.filter(function (w) { return !stop[w.toLowerCase()] && w.length > 1; });
  if (keyWords.length) {
    queries.push(keyWords.join(' '));
    if (keyWords.length > 2) queries.push(keyWords.slice(0, 3).join(' '));
    if (keyWords.length > 1) queries.push(keyWords.slice(0, 2).join(' '));
  }
  // Últimas 2–3 palabras (a menudo el subtítulo: "regreso al infierno")
  if (words.length >= 3) queries.push(words.slice(-3).join(' '));
  if (words.length >= 2) queries.push(words.slice(-2).join(' '));

  // dedupe queries
  var seenQ = Object.create(null);
  var uniq = [];
  for (var qi = 0; qi < queries.length; qi++) {
    var qq = queries[qi].toLowerCase();
    if (seenQ[qq]) continue;
    seenQ[qq] = 1;
    uniq.push(queries[qi]);
  }

  var hit = null;
  for (var qi2 = 0; qi2 < uniq.length && !hit; qi2++) {
    var items = await searchOnce(uniq[qi2]);
    hit = pickHit(items, slug);
    if (hit) break; // pickHit ya exige match exacto/normalizado
  }

  if (!hit || !hit.tmdb_id) return hit || null;
  try {
    return (await hackstoreFetchCard(hit.kind || preferKind || 'movie', hit.tmdb_id)) || hit;
  } catch (_) {
    return hit;
  }
}

async function hackstorePlayback(kind, tmdbId, season, episode) {
  var params = {};
  if (season) params.season = season;
  if (episode) params.episode = episode;
  try {
    var data = await hackstoreApiGet('/v1/playback/' + encodeURIComponent(kind) + '/' + encodeURIComponent(tmdbId), params);
    return ((data && data.embeds) || []).map(mapHackstoreEmbed).filter(Boolean);
  } catch (_) {
    return [];
  }
}
async function hackstoreDownloads(kind, tmdbId, season, episode) {
  var params = {};
  if (season) params.season = season;
  if (episode) params.episode = episode;
  try {
    var data = await hackstoreApiGet('/v1/downloads/' + encodeURIComponent(kind) + '/' + encodeURIComponent(tmdbId), params);
    return ((data && data.downloads) || []).map(mapHackstoreDownload).filter(Boolean);
  } catch (_) {
    return [];
  }
}
async function hackstoreBuildTemporadas(kind, tmdbId, slug, origin) {
  var temporadas = [];
  try {
    var data = await hackstoreApiGet('/v1/items/' + encodeURIComponent(kind) + '/' + encodeURIComponent(tmdbId) + '/seasons');
    var seasons = (data && data.seasons) || [];
    for (var i = 0; i < seasons.length; i++) {
      var sn = seasons[i].season || (i + 1);
      var eps = [];
      try {
        var sd = await hackstoreApiGet(
          '/v1/items/' + encodeURIComponent(kind) + '/' + encodeURIComponent(tmdbId) + '/seasons/' + sn
        );
        var list = (sd && sd.season && sd.season.episodes) || [];
        for (var j = 0; j < list.length; j++) {
          var ep = list[j];
          var epN = ep.episode || (j + 1);
          eps.push({
            temporada: sn,
            episodio: epN,
            titulo: ep.title || ('Episodio ' + epN),
            descripcion: ep.overview || null,
            fecha: ep.air_date || null,
            duracion: ep.runtime || null,
            back_img: hackstoreImg(ep.still_path, 'w500'),
            playable: !!ep.playable,
            downloadable: !!ep.downloadable,
            link: (origin || '') + '/2/serie/' + encodeURIComponent(slug) + '/' + sn + '/' + epN,
            tmdb_id: ep.tmdb_id || null
          });
        }
      } catch (_) {
        var first = seasons[i].first_episode || 1;
        var last = seasons[i].last_episode || seasons[i].available_count || 0;
        for (var e = first; e <= last; e++) {
          eps.push({
            temporada: sn,
            episodio: e,
            titulo: 'Episodio ' + e,
            link: (origin || '') + '/2/serie/' + encodeURIComponent(slug) + '/' + sn + '/' + e
          });
        }
      }
      temporadas.push({
        temporada: sn,
        nombre: seasons[i].name || ('Temporada ' + sn),
        total_episodios: eps.length,
        episodios: eps,
        lista: eps
      });
    }
  } catch (_) {}
  return temporadas;
}
async function listarHackstore(kind, page, limit) {
  page = page || 1;
  limit = limit || 24;
  var data = await hackstoreApiGet('/v1/items', { kind: kind, page: page, limit: limit });
  var items = (data && data.items) || [];
  var pag = (data && data.pagination) || {};
  return {
    success: true,
    fuente: 'hackstore',
    source_id: '2',
    kind: kind,
    page: pag.page || page,
    limit: pag.limit || limit,
    total: pag.total || items.length,
    total_pages: pag.total_pages || 1,
    results: items.map(function (it) { return mapHackstoreListItem(it, ''); }),
    items: items
  };
}
async function buscarHackstore(query, limit) {
  var q = String(query || '').trim();
  if (!q) return [];
  limit = limit || 30;
  // 1) API (si vuelve a estar viva)
  try {
    var data = await hackstoreApiGet('/v1/search', { q: q, limit: limit });
    var mapped = ((data && data.items) || []).map(function (it) {
      return mapHackstoreListItem(it, '');
    }).filter(Boolean);
    if (mapped.length) return mapped;
  } catch (eApi) { /* API caída → HTML */ }
  // 2) Fallback HTML (sitio WordPress)
  try {
    return await buscarHackstoreHtml(q, limit);
  } catch (eHtml) {
    return [];
  }
}

async function buscarHackstoreHtml(query, limit) {
  limit = limit || 30;
  var q = String(query || '').trim();
  if (!q) return [];
  var url = HACKSTORE_BASE + '/?s=' + encodeURIComponent(q);
  var html = await fetchText(url, Object.assign({}, HEADERS, {
    Referer: HACKSTORE_BASE + '/',
    Accept: 'text/html'
  }), 15000);
  var out = [];
  var seen = Object.create(null);
  var re = /href=["']((?:https?:\/\/(?:www\.)?hackstore\.(?:fo|is))?\/(peliculas|series|animes)\/([^"'\/?#]+)\/?)["']/gi;
  var m;
  while ((m = re.exec(html)) !== null && out.length < limit) {
    var kindPath = m[2].toLowerCase();
    var slug = decodeURIComponent(m[3]);
    if (!slug || seen[slug]) continue;
    seen[slug] = true;
    var tipo = kindPath === 'series' ? 'Serie' : kindPath === 'animes' ? 'Anime' : 'Pelicula';
    var tipoRuta = kindPath === 'series' ? 'serie' : kindPath === 'animes' ? 'anime' : 'pelicula';
    var full = HACKSTORE_BASE + '/' + kindPath + '/' + slug + '/';
    // portada cercana (opcional)
    var portada = null;
    var slice = html.slice(Math.max(0, m.index - 400), m.index + 400);
    var im = slice.match(/https:\/\/image\.tmdb\.org\/t\/p\/[^"'\s<>]+/i) ||
             slice.match(/https:\/\/www\.hackstore\.(?:fo|is)\/wp-content\/uploads\/[^"'\s<>]+/i);
    if (im) portada = im[0];
    out.push({
      title: slug.replace(/-/g, ' '),
      titulo: slug.replace(/-/g, ' '),
      slug: slug,
      url: 'https://moviezone.tvjz.workers.dev/2/' + tipoRuta + '/' + encodeURIComponent(slug),
      link: full,
      portada: portada,
      year: (slug.match(/-(19|20)\d{2}$/) || [])[0] ? slug.slice(-4) : null,
      source: 'hackstore',
      type: tipo,
      tipo: tipo,
      source_id: '2'
    });
  }
  // Mejorar títulos desde texto visible cerca del link
  return out;
}

async function hackstoreFollowPlayPhp(playPath, referer) {
  if (!playPath) return null;
  var url = playPath.indexOf('http') === 0 ? playPath : (HACKSTORE_BASE + playPath);
  url = url.replace(/&amp;/g, '&');
  try {
    var html = await fetchText(url, Object.assign({}, HEADERS, {
      Referer: referer || HACKSTORE_BASE + '/',
      Accept: 'text/html'
    }), 12000);
    var m = html.match(/location\.href\s*=\s*['"]([^'"]+)['"]/i);
    if (m) return m[1];
    m = html.match(/src=["'](https?:\/\/[^"']+)["']/i);
    if (m && /vimeos|streamwish|voe|vidhide|streamtape/i.test(m[1])) return m[1];
  } catch (e) {}
  return null;
}

function parseHackstorePlayerLabel(raw) {
  raw = String(raw || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!raw) return { server: null, quality: null, label: null, idioma: null };
  var label = raw;
  var quality = null;
  var mQ = raw.match(/\b((?:web-?dl|bluray|bdrip|dvdrip|hdrip|hdtv|cam|ts|hd|sd)?\s*(?:4k|2160p|1080p|720p|480p|360p))\b/i);
  if (mQ) quality = mQ[1].replace(/\s+/g, ' ').trim();
  else {
    var mQ2 = raw.match(/\b(4k|2160p|1080p|720p|480p|360p)\b/i);
    if (mQ2) quality = mQ2[1];
  }
  var server = raw
    .replace(/\b((?:web-?dl|bluray|bdrip|dvdrip|hdrip|hdtv|cam|ts)?\s*(?:4k|2160p|1080p|720p|480p|360p))\b/ig, ' ')
    .replace(/\b(hd|sd|fullhd)\b/ig, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!server) server = raw.split(/\s+/)[0] || 'online';
  var idioma = null;
  if (/dual/i.test(raw)) idioma = 'Dual';
  else if (/sub/i.test(raw)) idioma = 'Subtitulado';
  else if (/cast|espa[nñ]ol\s*spain/i.test(raw)) idioma = 'Castellano';
  else if (/lat/i.test(raw)) idioma = 'Latino';
  return { server: server, quality: quality, label: label, idioma: idioma };
}

function parseHackstoreHtmlMeta(html) {
  var out = {
    titulo_latino: null,
    titulo_original: null,
    generos: [],
    pais: null,
    paises: [],
    duracion_texto: null,
    year: null,
    director: null,
    elenco: [],
    calidad: null
  };
  if (!html) return out;
  function stripTags(s) {
    return String(s || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
      .replace(/\s+/g, ' ')
      .trim();
  }
  var block = html.match(/T[ií]tulo\s+Latino\s*:[\s\S]{0,2500}?(?:Servidores\s+(?:Online|Descarga)|<\/p>)/i);
  var blob = block ? block[0] : html;
  var mTl = blob.match(/T[ií]tulo\s+Latino\s*:\s*(?:<strong>)?([^<\n]+)/i);
  if (mTl) out.titulo_latino = limpiarTituloHackstore(stripTags(mTl[1]).replace(/,\s*$/, ''));
  var mOrig = blob.match(/T[ií]tulo\s+original\s*:\s*([^<\n]+)/i);
  if (mOrig) out.titulo_original = stripTags(mOrig[1]).replace(/,\s*$/, '').trim();
  var mGen = blob.match(/G[eé]nero\s*:\s*([\s\S]*?)(?:<br|Pa[ií]s\s*:|Duraci[oó]n\s*:|A[nñ]o\s*:)/i);
  if (mGen) {
    var gHtml = mGen[1];
    var tags = gHtml.match(/rel=["']tag["'][^>]*>([^<]+)/gi) || [];
    if (tags.length) {
      out.generos = tags.map(function (t) {
        var mm = t.match(/>([^<]+)$/);
        return mm ? stripTags(mm[1]) : null;
      }).filter(Boolean);
    } else {
      out.generos = stripTags(gHtml).split(/[,|/]/).map(function (x) { return x.trim(); }).filter(Boolean);
    }
  }
  var mPais = blob.match(/Pa[ií]s\s*:\s*([^<\n]+)/i);
  if (mPais) {
    out.pais = stripTags(mPais[1]).replace(/,\s*$/, '').trim();
    if (out.pais) out.paises = [out.pais];
  }
  var mDur = blob.match(/Duraci[oó]n\s*:\s*([^<\n]+)/i);
  if (mDur) out.duracion_texto = stripTags(mDur[1]).replace(/,\s*$/, '').trim();
  var mYear = blob.match(/A[nñ]o\s*:\s*(\d{4})/i);
  if (mYear) out.year = mYear[1];
  var mDir = blob.match(/Director\s*:\s*([^<\n]+)/i);
  if (mDir) out.director = stripTags(mDir[1]).replace(/,\s*$/, '').trim();
  var mEl = blob.match(/Elenco\s*:\s*([^<\n]+)/i);
  if (mEl) {
    out.elenco = stripTags(mEl[1]).split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  }
  var mCal = html.match(/Calidad\s*:\s*(?:<strong>)?([^<\n]+)/i);
  if (mCal) out.calidad = stripTags(mCal[1]);
  return out;
}

async function hackstoreExtractEmbedsFromHtml(html, pageUrl) {
  var embeds = [];
  var seen = Object.create(null);
  function add(u, meta) {
    if (!u || seen[u]) return;
    seen[u] = true;
    meta = meta || {};
    embeds.push({
      url: u,
      label: meta.label || null,
      server: meta.server || null,
      quality: meta.quality || null,
      calidad: meta.quality || null,
      idioma: meta.idioma || null
    });
  }

  // Tabs del player: <a class="playr" data-player-src="/play.php?...">vimeos<span class="source-quality">hd 720p</span></a>
  var rePlayr = /<a\b[^>]*class=["'][^"']*playr[^"']*["'][^>]*data-player-src=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  var m;
  var foundPlayr = false;
  while ((m = rePlayr.exec(html)) !== null) {
    foundPlayr = true;
    var src = String(m[1] || '').replace(/&amp;/g, '&').trim();
    if (!src) continue;
    if (src.indexOf('http') !== 0) {
      if (src.charAt(0) !== '/') src = '/' + src;
      src = HACKSTORE_BASE + src;
    }
    var info = parseHackstorePlayerLabel(m[2]);
    var emb = await hackstoreFollowPlayPhp(src, pageUrl);
    if (emb) add(emb, info);
  }

  // Fallback: play.php sueltos
  if (!foundPlayr || !embeds.length) {
    var plays = html.match(/\/play\.php\?[^"'\s<>]+/gi) || [];
    for (var i = 0; i < plays.length; i++) {
      var emb2 = await hackstoreFollowPlayPhp(plays[i].replace(/&amp;/g, '&'), pageUrl);
      if (emb2) add(emb2, { label: 'Online', server: 'online' });
    }
  }

  // enlaces directos a hosts conocidos
  var direct = html.match(/https?:\/\/(?:www\.)?(?:streamwish|voe|vidhide|streamtape|filemoon|mixdrop|dood|vimeos)[^"'\s<>]+/gi) || [];
  for (var d = 0; d < direct.length; d++) add(direct[d], null);
  return embeds;
}


async function scrapearHackstoreHtml(pageUrl, opts) {
  opts = opts || {};
  pageUrl = normalizarUrlHackstore(pageUrl);
  var seasonOnly = opts.season ? parseInt(opts.season, 10) : null;
  var episodeOnly = opts.episode ? parseInt(opts.episode, 10) : null;
  var u = String(pageUrl || '').replace(/\/$/, '');
  var slug = null;
  var kindPath = 'peliculas';
  var m = u.match(/\/(peliculas|series|animes)\/([^\/?#]+)/i);
  if (m) {
    kindPath = m[1].toLowerCase();
    slug = decodeURIComponent(m[2]);
  }
  var me = u.match(/\/episodio\/([^\/?#]+)/i);
  if (me) {
    // página de episodio directa
    var epSlug = decodeURIComponent(me[1]);
    var epUrl = HACKSTORE_BASE + '/episodio/' + epSlug + '/';
    var epHtml = await fetchText(epUrl, Object.assign({}, HEADERS, { Referer: HACKSTORE_BASE + '/' }), 15000);
    var embedsEp = await hackstoreExtractEmbedsFromHtml(epHtml, epUrl);
    var repsEp = embedsEp.map(function (e) {
      return mapHackstoreEmbed({ url: e.url, language: e.label || 'Latino', server: e.label || 'Online' });
    }).filter(Boolean);
    var sx = epSlug.match(/(\d+)x(\d+)$/i);
    return {
      success: true,
      tipo: 'Capitulo',
      fuente: 'hackstore',
      source_id: '2',
      slug: epSlug,
      titulo: epSlug.replace(/-/g, ' '),
      temporada: sx ? parseInt(sx[1], 10) : seasonOnly,
      episodio: sx ? parseInt(sx[2], 10) : episodeOnly,
      total: repsEp.length,
      reproductores: repsEp,
      link: epUrl
    };
  }
  if (!slug) throw new Error('Hackstore HTML: slug no reconocido');

  // Capítulo: series/animes + season/episode
  if (seasonOnly && episodeOnly && (kindPath === 'series' || kindPath === 'animes')) {
    var base = slug.replace(/-(19|20)\d{2}$/, '');
    var candidates = [
      HACKSTORE_BASE + '/episodio/' + base + '-' + seasonOnly + 'x' + episodeOnly + '/',
      HACKSTORE_BASE + '/episodio/' + slug + '-' + seasonOnly + 'x' + episodeOnly + '/',
      HACKSTORE_BASE + '/episodio/' + base + '-' + seasonOnly + 'x' + String(episodeOnly).padStart(2, '0') + '/'
    ];
    var lastErr = null;
    for (var ci = 0; ci < candidates.length; ci++) {
      try {
        return await scrapearHackstoreHtml(candidates[ci], {});
      } catch (eC) { lastErr = eC; }
    }
    // listar desde página de serie
    var serieUrl = HACKSTORE_BASE + '/' + kindPath + '/' + slug + '/';
    var serieHtml = await fetchText(serieUrl, Object.assign({}, HEADERS, { Referer: HACKSTORE_BASE + '/' }), 15000);
    var want = new RegExp(seasonOnly + 'x' + episodeOnly + '(?:/|"|$)', 'i');
    var epLinks = serieHtml.match(/https?:\/\/(?:www\.)?hackstore\.(?:fo|is)\/episodio\/[^"'\s<>]+/gi) || [];
    for (var ei = 0; ei < epLinks.length; ei++) {
      if (want.test(epLinks[ei])) {
        return await scrapearHackstoreHtml(epLinks[ei], {});
      }
    }
    throw lastErr || new Error('Hackstore: episodio T' + seasonOnly + 'E' + episodeOnly + ' no encontrado');
  }

  var page = HACKSTORE_BASE + '/' + kindPath + '/' + slug + '/';
  var html = await fetchText(page, Object.assign({}, HEADERS, { Referer: HACKSTORE_BASE + '/' }), 15000);
  if (!html || html.length < 500) throw new Error('Hackstore: no se pudo cargar ' + slug);

  var title = null;
  var mt = html.match(/property=["']og:title["']\s+content=["']([^"']+)["']/i) ||
           html.match(/<title>([^<]+)/i);
  if (mt) title = limpiarTituloHackstore(mt[1].replace(/\s*[\|-].*$/, '').replace(/Pelicula\s+/i, '').replace(/Serie\s+/i, ''));
  var desc = null;
  var md = html.match(/property=["']og:description["']\s+content=["']([^"']+)["']/i);
  if (md) desc = md[1];
  var poster = null;
  var mi = html.match(/property=["']og:image["']\s+content=["']([^"']+)["']/i);
  if (mi) poster = mi[1];

  var hsMeta = parseHackstoreHtmlMeta(html);
  if (hsMeta.titulo_latino) title = limpiarTituloHackstore(hsMeta.titulo_latino);
  else if (title) title = limpiarTituloHackstore(title);

  var tipo = kindPath === 'series' ? 'Serie' : kindPath === 'animes' ? 'Anime' : 'Pelicula';
  var tipoRuta = kindPath === 'series' ? 'serie' : kindPath === 'animes' ? 'anime' : 'pelicula';

  var embeds = await hackstoreExtractEmbedsFromHtml(html, page);
  var reproductores = embeds.map(function (e) {
    return mapHackstoreEmbed({
      url: e.url,
      language: e.idioma || 'Latino',
      idioma: e.idioma || 'Latino',
      server: e.server || e.label || 'Online',
      quality: e.quality || e.calidad || null,
      calidad: e.quality || e.calidad || null,
      label: e.label || null
    });
  }).filter(Boolean);

  var temporadas = [];
  if (tipo !== 'Pelicula') {
    var epLinks2 = html.match(/https?:\/\/(?:www\.)?hackstore\.(?:fo|is)\/episodio\/([^"'\/\s<>]+)/gi) || [];
    var bySeason = Object.create(null);
    for (var j = 0; j < epLinks2.length; j++) {
      var fullEp = epLinks2[j];
      var sm = fullEp.match(/\/episodio\/([^\/?#]+)/i);
      if (!sm) continue;
      var es = decodeURIComponent(sm[1]);
      var sxm = es.match(/(\d+)x(\d+)$/i);
      if (!sxm) continue;
      var sn = parseInt(sxm[1], 10);
      var en = parseInt(sxm[2], 10);
      if (!bySeason[sn]) bySeason[sn] = Object.create(null);
      bySeason[sn][en] = {
        temporada: sn,
        episodio: en,
        titulo: 'T' + sn + ' · E' + en,
        link: 'https://moviezone.tvjz.workers.dev/2/' + tipoRuta + '/' + slug + '/' + sn + '/' + en,
        slug: es
      };
    }
    Object.keys(bySeason).map(Number).sort(function (a, b) { return a - b; }).forEach(function (sn) {
      var lista = Object.keys(bySeason[sn]).map(Number).sort(function (a, b) { return a - b; }).map(function (en) {
        return bySeason[sn][en];
      });
      temporadas.push({ temporada: sn, episodios: lista.length, lista: lista });
    });
  }

  var detalle = {
    success: true,
    fuente: 'hackstore',
    source_id: '2',
    tipo: tipo,
    link: page,
    slug: slug,
    titulo: title || slug.replace(/-/g, ' '),
    titulo_latino: limpiarTituloHackstore(hsMeta.titulo_latino || title || '') || null,
    titulo_original: hsMeta.titulo_original || null,
    portada: poster,
    portada_fuente_raw: poster,
    descripcion: desc || '',
    generos: (hsMeta.generos && hsMeta.generos.length) ? hsMeta.generos : [],
    genero: (hsMeta.generos && hsMeta.generos.length) ? hsMeta.generos.join(', ') : null,
    pais: hsMeta.pais || null,
    paises: hsMeta.paises || [],
    duracion_texto: hsMeta.duracion_texto || null,
    year: hsMeta.year || null,
    director: hsMeta.director || null,
    elenco: hsMeta.elenco || [],
    calidad: hsMeta.calidad || null,
    poster_source: 'hackstore',
    url_extract: 'https://moviezone.tvjz.workers.dev/2/' + tipoRuta + '/' + slug,
    url_vid: 'https://moviezone.tvjz.workers.dev/2/' + tipoRuta + '/b/' + slug,
    total: reproductores.length,
    reproductores: reproductores,
    embeds: reproductores.map(function (r) { return r.url; })
  };
  if (temporadas.length) {
    detalle.temporadas = temporadas;
    detalle.total_temporadas = temporadas.length;
    var te = 0;
    temporadas.forEach(function (t) { te += t.episodios || 0; });
    detalle.total_episodios = te;
  }
  return detalle;
}
async function scrapearHackstoreEpisodio(pageUrl) {
  pageUrl = normalizarUrlHackstore(pageUrl);
  var slug = null;
  var m = String(pageUrl || '').match(/\/(?:episodio|series|animes|peliculas)\/([^\/\?#]+)/i);
  if (m) slug = decodeURIComponent(m[1]);
  var card = await hackstoreResolveBySlug(slug);
  if (!card) throw new Error('Hackstore: episodio no encontrado');
  var kind = card.kind || 'tvshow';
  var reps = await hackstorePlayback(kind, card.tmdb_id);
  var dls = await hackstoreDownloads(kind, card.tmdb_id);
  return {
    success: true,
    fuente: 'hackstore',
    source_id: '2',
    tipo: 'Capitulo',
    link: pageUrl,
    titulo: card.title,
    portada: hackstoreImg(card.poster_path, 'w500'),
    total: reps.length,
    embeds: reps.map(function (r) { return r.url; }),
    reproductores: reps,
    descargas: dls
  };
}

/** Normaliza host viejo hackstore.fo → .is */
function normalizarUrlHackstore(url) {
  if (!url) return url;
  return String(url)
    .replace(/https?:\/\/(?:www\.)?hackstore\.fo/gi, HACKSTORE_BASE)
    .replace(/https?:\/\/tmdb\.hackstore\.fo/gi, HACKSTORE_API);
}

async function scrapearHackstore(pageUrl, opts) {
  opts = opts || {};
  pageUrl = normalizarUrlHackstore(pageUrl);
  // API puede fallar (tmdb.hackstore.is): intentar API y si falla, HTML
  try {
    return await scrapearHackstoreApi(pageUrl, opts);
  } catch (eApi) {
    try {
      return await scrapearHackstoreHtml(pageUrl, opts);
    } catch (eHtml) {
      throw new Error('No se encontro en hackstore: ' + ((eHtml && eHtml.message) || (eApi && eApi.message) || 'error'));
    }
  }
}

async function scrapearHackstoreApi(pageUrl, opts) {
  opts = opts || {};
  var seasonOnly = opts.season ? parseInt(opts.season, 10) : null;
  var episodeOnly = opts.episode ? parseInt(opts.episode, 10) : null;
  var workerOrigin = '';
  try {
    if (opts.requestUrl) workerOrigin = new URL(opts.requestUrl).origin;
  } catch (e) {}

  if (/\/episodio\//i.test(pageUrl)) {
    return scrapearHackstoreEpisodio(pageUrl);
  }

  var slug = null;
  var preferKind = null;
  var u = String(pageUrl || '');
  var m1 = u.match(/\/(?:peliculas|pelicula)\/([^\/\?#]+)/i);
  var m2 = u.match(/\/(?:series|serie)\/([^\/\?#]+)/i);
  var m3 = u.match(/\/(?:animes|anime)\/([^\/\?#]+)/i);
  if (m1) { slug = decodeURIComponent(m1[1]); preferKind = 'movie'; }
  else if (m2) { slug = decodeURIComponent(m2[1]); preferKind = 'tvshow'; }
  else if (m3) { slug = decodeURIComponent(m3[1]); preferKind = 'anime'; }
  else {
    var m4 = u.match(/\/(?:2|hackstore)\/(?:pelicula|serie|anime)\/([^\/\?#]+)/i);
    if (m4) slug = decodeURIComponent(m4[1]);
  }
  if (!slug) {
    var parts = u.replace(/\/+$/, '').split('/');
    slug = parts[parts.length - 1] || '';
    try { slug = decodeURIComponent(slug); } catch (_) {}
  }

  var tmdbQ = opts.tmdb_id || null;
  try {
    if (!tmdbQ && u.indexOf('tmdb_id=') !== -1) {
      var um = u.match(/tmdb_id=(\d+)/);
      if (um) tmdbQ = um[1];
    }
  } catch (_) {}

  var card = null;
  if (tmdbQ) {
    var tryKinds = preferKind ? [preferKind, 'movie', 'tvshow', 'anime'] : ['movie', 'tvshow', 'anime'];
    for (var tk = 0; tk < tryKinds.length && !card; tk++) {
      try { card = await hackstoreFetchCard(tryKinds[tk], tmdbQ); } catch (_) {}
    }
  }
  if (!card) card = await hackstoreResolveBySlug(slug, preferKind);
  if (!card) throw new Error('Hackstore: no encontrado ' + slug);
  // No mezclar: si el slug de la card no cuadra con el pedido, rechazar
  if (card.slug && slug) {
    var a = String(card.slug).toLowerCase().replace(/[^a-z0-9]/g, '');
    var b = String(slug).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (a && b && a !== b && a.indexOf(b) !== 0 && b.indexOf(a) !== 0) {
      throw new Error('Hackstore: slug no coincide (pedido=' + slug + ', api=' + card.slug + ')');
    }
  }

  var kind = String(card.kind || preferKind || 'movie').toLowerCase();

  if (seasonOnly && episodeOnly && (kind === 'tvshow' || kind === 'anime')) {
    var repsEp = await hackstorePlayback(kind, card.tmdb_id, seasonOnly, episodeOnly);
    var dlsEp = await hackstoreDownloads(kind, card.tmdb_id, seasonOnly, episodeOnly);
    // Sinopsis del episodio (cada ep tiene overview propio en la API)
    var epMeta = null;
    try {
      var sdEp = await hackstoreApiGet(
        '/v1/items/' + encodeURIComponent(kind) + '/' + encodeURIComponent(card.tmdb_id) + '/seasons/' + seasonOnly
      );
      var epList = (sdEp && sdEp.season && sdEp.season.episodes) || [];
      for (var ei = 0; ei < epList.length; ei++) {
        if (Number(epList[ei].episode) === Number(episodeOnly)) {
          epMeta = epList[ei];
          break;
        }
      }
    } catch (_) {}
    var epDesc = (epMeta && epMeta.overview) ? String(epMeta.overview).trim() : null;
    var epTitulo = (epMeta && epMeta.title) ? String(epMeta.title).trim() : null;
    return {
      success: true,
      fuente: 'hackstore',
      source_id: '2',
      tipo: 'Capitulo',
      link: pageUrl,
      slug: card.slug || slug,
      titulo: epTitulo || ((card.title || slug) + ' — T' + seasonOnly + 'E' + episodeOnly),
      titulo_serie: card.title || slug,
      titulo_episodio: epTitulo || null,
      portada: hackstoreImg(card.poster_path, 'w500'),
      back_img: epMeta && epMeta.still_path ? hackstoreImg(epMeta.still_path, 'w500') : null,
      descripcion: epDesc || card.overview || null,
      overview: epDesc || card.overview || null,
      duracion: (epMeta && epMeta.runtime) ? epMeta.runtime : null,
      temporada: seasonOnly,
      episodio: episodeOnly,
      tmdb_id: card.tmdb_id,
      total: repsEp.length,
      embeds: repsEp.map(function (r) { return r.url; }),
      reproductores: repsEp,
      descargas: dlsEp
    };
  }

  var extras = {};
  if (kind === 'movie') {
    extras.reproductores = await hackstorePlayback(kind, card.tmdb_id);
    extras.descargas = await hackstoreDownloads(kind, card.tmdb_id);
  } else {
    extras.temporadas = await hackstoreBuildTemporadas(kind, card.tmdb_id, card.slug || slug, workerOrigin);
    if ((!extras.temporadas || !extras.temporadas.length) && (card.playable || card.downloadable)) {
      extras.reproductores = await hackstorePlayback(kind, card.tmdb_id);
      extras.descargas = await hackstoreDownloads(kind, card.tmdb_id);
    }
  }
  return mapHackstoreDetalle(card, workerOrigin, extras);
}

async function buscarPelisplus(query, limit) {
  // Pelisplus a veces indexa el título EN MOJIBAKE en su buscador:
  //   página: "CÃ³digo: Venganza"
  //   usuario busca: "Codigo Venganza" / "Código: Venganza" → sin esa variante no sale
  var variantes = [];
  function addVar(v) {
    v = String(v || '').replace(/\s+/g, ' ').trim();
    if (v && variantes.indexOf(v) === -1) variantes.push(v);
  }
  var qRaw = String(query || '').trim();
  var q0 = limpiarTexto(qRaw);
  var q1 = normalizarQueryBusqueda(query);
  addVar(qRaw);
  addVar(q0);
  addVar(q1);
  addVar(q1.replace(/[^\w\s\-]/g, ' ').replace(/\s+/g, ' ').trim());

  // Poner acentos típicos (codigo→Código) para poder generar el mojibake real
  function conAcentos(t) {
    return String(t || '')
      .replace(/\bcodigo\b/gi, function (m) { return m[0] === 'C' ? 'Código' : 'código'; })
      .replace(/\bpelicula\b/gi, function (m) { return m[0] === 'P' ? 'Película' : 'película'; })
      .replace(/\banos\b/gi, function (m) { return m[0] === 'A' ? 'Años' : 'años'; })
      .replace(/\bnumero\b/gi, function (m) { return m[0] === 'N' ? 'Número' : 'número'; })
      .replace(/\baction\b/gi, function (m) { return m; });
  }
  var qAccent = conAcentos(q0 || q1);
  addVar(qAccent);

  // "Código Venganza" → "Código: Venganza" (formato frecuente en la web)
  var parts = qAccent.split(/\s+/).filter(Boolean);
  var qColon = parts.length >= 2 ? (parts[0] + ': ' + parts.slice(1).join(' ')) : qAccent;
  addVar(qColon);

  // ★ Variantes mojibake (como está indexado en pelisplushd)
  addVar(aMojibakeLatin1(qAccent));
  addVar(aMojibakeLatin1(qColon));
  var qCap = parts.map(function (w) {
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
  addVar(aMojibakeLatin1(qCap));
  if (parts.length >= 2) {
    addVar(aMojibakeLatin1(parts[0].charAt(0).toUpperCase() + parts[0].slice(1) + ': ' + parts.slice(1).join(' ')));
  }

  if (variantes.length === 0) return [];

  var out = [];
  var vistos = {};
  var limitN = limit || 15;

  for (var vi = 0; vi < variantes.length && out.length < limitN; vi++) {
    var q = variantes[vi];
    if (!q) continue;
    try {
      var url = PELISPLUS_BASE + '/search?s=' + encodeURIComponent(q);
      var res = await fetch(url, {
        headers: Object.assign({}, HEADERS, {
          'Referer': PELISPLUS_BASE + '/',
          'Accept-Language': 'es-ES,es;q=0.9'
        })
      });
      if (!res.ok) continue;
      var html = await res.text();

      // Links pelicula/serie/anime
      var regex = /href=["']((?:https?:\/\/[^"']+)?\/(?:pelicula|serie|anime)\/([^"'\/\?]+))\/?["']/gi;
      var m;
      while ((m = regex.exec(html)) !== null && out.length < limitN) {
        var path = m[1];
        var slug = decodeURIComponent(m[2] || '');
        // Arreglar slugs rotos tipo c-digo-traje-rojo → codigo-...
        slug = slug.replace(/\bc-digo\b/gi, 'codigo').replace(/\bc-\s*digo\b/gi, 'codigo');
        var full = path.indexOf('http') === 0 ? path : PELISPLUS_BASE + path;
        full = full.replace(/\/$/, '') + '/';
        if (vistos[full]) continue;
        if (PALABRAS_BLOQUEADAS_BUSQUEDA.some(function (w) { return slug.indexOf(w) !== -1; })) continue;
        vistos[full] = true;
        var tipo = 'Pelicula';
        if (/\/serie\//i.test(full)) tipo = 'Serie';
        if (/\/anime\//i.test(full)) tipo = 'Anime';

        // Portada desde /poster/slug-thumb.jpg cerca del link
        var portada = null;
        var chunk = html.slice(Math.max(0, m.index - 200), m.index + 500);
        var pm = chunk.match(/(?:src|data-src)=["'](\/?poster\/[^"']+)["']/i)
          || chunk.match(/(?:src|data-src)=["'](https?:\/\/[^"']*\/poster\/[^"']+)["']/i);
        if (pm) {
          portada = pm[1].indexOf('http') === 0 ? pm[1] : PELISPLUS_BASE + (pm[1].charAt(0) === '/' ? pm[1] : '/' + pm[1]);
          // Preferir poster completo sin -thumb si existe patrón
         // portada = portada.replace(/-thumb\.(jpg|png|webp)/i, '.$1');
        }
        if (!portada) {
        //  portada = PELISPLUS_BASE + '/poster/' + slug + '.jpg';
          portada = PELISPLUS_BASE + '/poster/' + slug + '-thumb.jpg';
        }

        var titulo = tituloDesdeSlug(slug);
        // Título visible en el HTML (alt o texto)
        var tm = chunk.match(/alt=["']([^"']{3,80})["']/i)
          || chunk.match(/title=["']([^"']{3,80})["']/i);
        if (tm) titulo = limpiarTitulo(limpiarTexto(tm[1]));

        // Año desde HTML cercano o slug (la-captura-2026)
        var yearPp = null;
        var ymChunk = chunk.match(/\b((?:19|20)\d{2})\b/);
        if (ymChunk) yearPp = ymChunk[1];
        if (!yearPp) {
          var ymSlug = String(slug).match(/(?:^|-)((?:19|20)\d{2})$/);
          if (ymSlug) yearPp = ymSlug[1];
        }
        // Título tipo "La captura (2026)"
        var ymTit = String(titulo).match(/\(((?:19|20)\d{2})\)/);
        if (ymTit) yearPp = ymTit[1];

        out.push({
          titulo: titulo,
          tipo: tipo,
          fuente: 'pelisplushd',
          link: full,
          slug: slug,
          portada: portada,
          year: yearPp
        });
      }
    } catch (e) { /* next variante */ }
  }

  // Fallback: si la web indexó el título con mojibake y el search no devuelve nada,
  // probar URL directa por slug (codigo-venganza, etc.)
  if (out.length === 0 && variantes.length) {
    var slugTry = String(variantes[variantes.length - 1] || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s\-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (slugTry && slugTry.length > 2) {
      var kinds = ['pelicula', 'serie', 'anime'];
      for (var ki = 0; ki < kinds.length; ki++) {
        try {
          var direct = PELISPLUS_BASE + '/' + kinds[ki] + '/' + slugTry + '/';
          var dr = await fetch(direct, {
            headers: Object.assign({}, HEADERS, { 'Referer': PELISPLUS_BASE + '/' }),
            redirect: 'follow'
          });
          if (!dr.ok) continue;
          var dhtml = await dr.text();
          // Página real de ficha (no 404 genérico)
          if (!/\/(pelicula|serie|anime)\//i.test(dr.url || direct) && dhtml.length < 500) continue;
          if (/no encontrada|not found|404/i.test(dhtml.slice(0, 2000))) continue;
          var tipoD = kinds[ki] === 'serie' ? 'Serie' : kinds[ki] === 'anime' ? 'Anime' : 'Pelicula';
          var tituloD = tituloDesdeSlug(slugTry);
          var tmD = dhtml.match(/<title>([^<]{3,120})<\/title>/i);
          if (tmD) tituloD = limpiarTitulo(tmD[1].split('|')[0].split('-')[0]);
          out.push({
            titulo: tituloD,
            tipo: tipoD,
            fuente: 'pelisplushd',
            link: direct,
            slug: slugTry,
            portada: PELISPLUS_BASE + '/poster/' + slugTry + '.jpg'
          });
          break;
        } catch (eDir) { /* next kind */ }
      }
    }
  }
  return out;
}

// ======================================================
// LAMOVIE
// ======================================================
function extraerSlugLamovie(pageUrl) {
  var m = pageUrl.match(/\/(?:peliculas|series|animes|doramas|dorama|pelicula|serie|anime)\/([^\/\?]+)/i);
  return m ? m[1].replace(/\/$/, '') : null;
}

function slugAQuery(slug) {
  return String(slug || '').replace(/-\d{4}$/, '').replace(/-/g, ' ').trim();
}


/** Búsqueda SOLO en pelisplushd.bz (fuente 9). No usar .la ni .to. */
async function buscarPelisplusBz(query, limit) {
  limit = limit || 15;
  var q = String(query || '').trim();
  if (!q) return [];
  var BASE = PELISPLUS_BZ_BASE;
  var resultados = [];
  var vistos = {};

  function pushHit(slug, full, tipo, portada, titulo) {
    if (!slug || vistos[slug]) return;
    if (PALABRAS_BLOQUEADAS_BUSQUEDA.some(function (w) { return String(slug).indexOf(w) !== -1; })) return;
    vistos[slug] = true;
    if (!titulo) titulo = limpiarTitulo(String(slug).replace(/-/g, ' '));
    if (!full) {
      var kind = (tipo === 'Serie') ? 'serie' : (tipo === 'Anime' ? 'anime' : 'pelicula');
      full = BASE + '/' + kind + '/' + slug;
    }
    full = String(full).replace(/https?:\/\/(?:www\.)?pelisplushd\.(?:la|to)/i, BASE);
    resultados.push({
      titulo: titulo,
      slug: slug,
      tipo: tipo || 'Pelicula',
      fuente: 'pelisplushd_bz',
      source_id: '9',
      portada: portada || null,
      link: full
    });
  }

  try {
    var url = BASE + '/search?s=' + encodeURIComponent(q);
    var res = await fetch(url, {
      headers: Object.assign({}, HEADERS, {
        'Referer': BASE + '/',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8'
      }),
      redirect: 'follow'
    });
    if (res.ok) {
      var html = await res.text();

      // Varias formas de href en .bz
      var patterns = [
        /href=["']((?:https?:\/\/[^"']+)?\/(?:pelicula|serie|anime)\/([^"'\/\?]+)\/?)["']/gi,
        /href=["']((?:https?:\/\/[^"']+)?\/(?:pelicula|serie|anime)\/([^"'\/\?]+))["']/gi
      ];
      for (var pi = 0; pi < patterns.length; pi++) {
        var re = patterns[pi];
        var m;
        while ((m = re.exec(html)) !== null) {
          if (resultados.length >= limit) break;
          var path = m[1];
          var slug = decodeURIComponent(m[2] || '');
          if (!slug || vistos[slug]) continue;
          var full = path.indexOf('http') === 0 ? path : (BASE + (path.charAt(0) === '/' ? path : '/' + path));
          full = full.replace(/https?:\/\/(?:www\.)?pelisplushd\.(?:la|to)/i, BASE);
          var tipo = 'Pelicula';
          if (/\/serie\//i.test(full)) tipo = 'Serie';
          if (/\/anime\//i.test(full)) tipo = 'Anime';

          var portada = null;
          var from = Math.max(0, m.index - 150);
          var to = Math.min(html.length, m.index + 3500);
          var slice = html.slice(from, to);
          var pm =
            slice.match(/(https?:\/\/image\.tmdb\.org\/t\/p\/[a-z0-9_]+\/[A-Za-z0-9]+\.(?:jpg|webp|png))/i) ||
            slice.match(/(?:src|data-src)\s*=\s*["'](https?:\/\/image\.tmdb\.org\/[^"'\s>]+)["']/i) ||
            slice.match(/(?:src|data-src)\s*=\s*["']([^"']*\/poster\/[^"'\s>]+)["']/i);
          if (pm) {
            portada = pm[1];
            if (portada.indexOf('http') !== 0) {
              portada = BASE + (portada.charAt(0) === '/' ? portada : '/' + portada);
            }
          }

          var titulo = limpiarTitulo(slug.replace(/-/g, ' '));
          var tm =
            slice.match(/data-title=["']([^"']+)["']/i) ||
            slice.match(/alt=["']([^"']{3,120})["']/i) ||
            slice.match(/<p[^>]*class=["'][^"']*title[^"']*["'][^>]*>([^<]+)/i);
          if (tm) {
            titulo = limpiarTitulo(String(tm[1]).replace(/^VER\s+/i, '').replace(/\s+Online.*$/i, '').replace(/\(\d{4}\).*$/i, '').trim());
          }
          pushHit(slug, full, tipo, portada, titulo);
        }
        if (resultados.length) break;
      }
    }
  } catch (eBz) { /* ignore */ }

  // Fallback: URL directa por slug (cuando search HTML no parsea o Cloudflare)
  if (resultados.length === 0) {
    var slugBase = String(q || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
    var slugCands = [];
    if (slugBase) {
      slugCands.push(slugBase);
      if (slugBase.indexOf('transilvania') !== -1) {
        slugCands.push(slugBase.replace(/transilvania/g, 'transylvania'));
      }
      if (slugBase.indexOf('transylvania') !== -1) {
        slugCands.push(slugBase.replace(/transylvania/g, 'transilvania'));
      }
      // secuelas frecuentes 1..4 y transformania
      slugCands.push(slugBase + '-2');
      slugCands.push(slugBase + '-3');
      slugCands.push(slugBase + '-4');
      if (slugBase.indexOf('hotel-transilvan') !== -1 || slugBase.indexOf('hotel-transylvan') !== -1) {
        slugCands.push('hotel-transilvania-transformania');
        slugCands.push('hotel-transylvania-transformania');
      }
    }
    var kinds = ['pelicula', 'serie', 'anime'];
    for (var sc = 0; sc < slugCands.length && resultados.length < limit; sc++) {
      for (var kk = 0; kk < kinds.length && resultados.length < limit; kk++) {
        try {
          var du = BASE + '/' + kinds[kk] + '/' + slugCands[sc];
          var dr = await fetch(du, {
            headers: Object.assign({}, HEADERS, { 'Referer': BASE + '/' }),
            redirect: 'follow'
          });
          if (!dr.ok) continue;
          var dhtml = await dr.text();
          if (/no encontrada|not found|404/i.test(dhtml.slice(0, 2500))) continue;
          if (dhtml.length < 800) continue;
          // confirmar que la URL final sigue siendo ficha
          var finalUrl = String(dr.url || du);
          if (!/\/(pelicula|serie|anime)\//i.test(finalUrl) && !/\/(pelicula|serie|anime)\//i.test(du)) continue;
          var tipoD = kinds[kk] === 'serie' ? 'Serie' : (kinds[kk] === 'anime' ? 'Anime' : 'Pelicula');
          var titD = limpiarTitulo(slugCands[sc].replace(/-/g, ' '));
          var tmD = dhtml.match(/<title>([^<]{3,120})<\/title>/i);
          if (tmD) titD = limpiarTitulo(tmD[1].split('|')[0].split('-')[0]);
          var portD = null;
          var pmD = dhtml.match(/(https?:\/\/image\.tmdb\.org\/t\/p\/[a-z0-9_]+\/[A-Za-z0-9]+\.(?:jpg|webp))/i);
          if (pmD) portD = pmD[1];
          pushHit(slugCands[sc], du, tipoD, portD, titD);
          break;
        } catch (eD) { /* next */ }
      }
    }
  }
  return resultados;
}


function normalizarIdiomaLamovie(lang) {
  var s = String(lang || '').trim();
  if (!s) return 'Desconocido';
  var low = s.toLowerCase();
  // Dual: "Latino - Inglés", "Lat-Eng", etc.
  if (/dual|latino\s*[-–\/]\s*ingl|lat\s*[-+\/]\s*eng|multi/i.test(low)) return 'Dual';
  if (/(^|[\s\-])lat(ino)?\b/.test(low) && !/sub/.test(low)) return 'Latino';
  if (/sub|subt/.test(low)) return 'Subtitulado';
  if (/cast|espa[nñ]ol(?!\s*latino)/.test(low)) return 'Castellano';
  if (/ingl|english|\beng\b/.test(low) && !/lat/.test(low)) return 'Inglés';
  return s;
}

function langCodeLamovie(idioma) {
  var s = String(idioma || '').toLowerCase();
  if (s.indexOf('dual') !== -1) return 'DUAL';
  if (s.indexOf('latino') !== -1 || s === 'lat') return 'LAT';
  if (s.indexOf('sub') !== -1) return 'SUB';
  if (s.indexOf('cast') !== -1) return 'CAST';
  if (s.indexOf('ingl') !== -1 || s.indexOf('english') !== -1) return 'ENG';
  return null;
}

/** Extrae postId del HTML de la ficha (fallback si /search no devuelve hits). */
async function buscarPostIdDesdeHtml(slug) {
  slug = String(slug || '').replace(/^\/+|\/+$/g, '');
  if (!slug) return null;
  var paths = [
    LAMOVIE_BASE + '/peliculas/' + slug + '/',
    LAMOVIE_BASE + '/movies/' + slug + '/',
    LAMOVIE_BASE + '/series/' + slug + '/',
    LAMOVIE_BASE + '/tvshows/' + slug + '/',
    LAMOVIE_BASE + '/animes/' + slug + '/',
    LAMOVIE_BASE + '/anime/' + slug + '/'
  ];
  for (var i = 0; i < paths.length; i++) {
    try {
      var res = await fetch(paths[i], {
        headers: Object.assign({}, HEADERS, {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
          'Accept': 'text/html',
          'Referer': LAMOVIE_BASE + '/'
        }),
        redirect: 'follow'
      });
      if (!res.ok) continue;
      var html = await res.text();
      if (!html || html.length < 400) continue;
      if (/no encontrad|not found|404/i.test(html.slice(0, 2000))) continue;
      var m =
        html.match(/post_type=(?:movies|tvshows|animes)&p=(\d+)/i) ||
        html.match(/[?&]p=(\d{3,})/i) ||
        html.match(/["']_id["']\s*:\s*(\d+)/i) ||
        html.match(/postId["']?\s*[:=]\s*["']?(\d+)/i) ||
        html.match(/data-post[_-]?id=["']?(\d+)/i);
      if (m && m[1]) {
        return { postId: Number(m[1]) || m[1], post: { _id: Number(m[1]) || m[1], slug: slug }, from: 'html' };
      }
    } catch (eH) { /* next path */ }
  }
  return null;
}

async function buscarPostIdPorSlug(slug) {
  slug = String(slug || '').replace(/^\/+|\/+$/g, '');
  if (!slug) return null;

  var queries = [];
  function addQ(q) {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    if (q && queries.indexOf(q) === -1) queries.push(q);
  }
  var q1 = slugAQuery(slug) || slug;
  addQ(q1);
  addQ(String(q1).replace(/\s+(19|20)\d{2}\s*$/, ''));
  addQ(slug);
  addQ(String(slug).replace(/-\d{4}$/, ''));
  // Queries progresivas: la API a veces no encuentra frases largas
  // ("spider man un nuevo dia" → 0) pero sí "spider-man" / "spider"
  var words = String(q1).split(/\s+/).filter(Boolean);
  for (var n = words.length - 1; n >= 1; n--) {
    addQ(words.slice(0, n).join(' '));
  }
  if (words.length) addQ(words[0]);

  var postTypes = ['any', 'movies', 'tvshows', 'animes'];
  var slugNoYear = String(slug).replace(/-\d{4}$/, '');

  for (var qi = 0; qi < queries.length; qi++) {
    var query = queries[qi];
    for (var pti = 0; pti < postTypes.length; pti++) {
      try {
        var url = LAMOVIE_API + '/search?postType=' + encodeURIComponent(postTypes[pti]) +
          '&q=' + encodeURIComponent(query) + '&postsPerPage=20';
        var res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
            'Accept': 'application/json',
            'Referer': LAMOVIE_BASE + '/'
          }
        });
        if (!res.ok) continue;
        var data = await res.json();
        var posts = [];
        if (data && data.data && data.data.posts) posts = data.data.posts;
        else if (data && data.data && Array.isArray(data.data)) posts = data.data;
        if (!Array.isArray(posts) || posts.length === 0) continue;

        for (var i = 0; i < posts.length; i++) {
          if (posts[i].slug === slug) return { postId: posts[i]._id, post: posts[i] };
        }
        for (var i2 = 0; i2 < posts.length; i2++) {
          if (posts[i2].slug === slugNoYear) return { postId: posts[i2]._id, post: posts[i2] };
        }
        for (var j = 0; j < posts.length; j++) {
          var ps = String(posts[j].slug || '');
          if (ps && (ps === slug || ps.indexOf(slugNoYear) === 0)) {
            return { postId: posts[j]._id, post: posts[j] };
          }
        }
      } catch (eQ) { /* next */ }
    }
  }

  // Fallback HTML: en la ficha viene p=90147 aunque /search falle
  try {
    var htmlHit = await buscarPostIdDesdeHtml(slug);
    if (htmlHit && htmlHit.postId) return htmlHit;
  } catch (eHtml) { /* ok */ }

  return null;
}

async function getPlayerLamovie(postId) {
  var url = LAMOVIE_API + '/player?postId=' + postId + '&demo=0';
  var res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      'Accept': 'application/json',
      'Referer': LAMOVIE_BASE + '/'
    }
  });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' en /player');

  var data = await res.json();
  var embedsRaw = (data && data.data && data.data.embeds) ? data.data.embeds : [];
  var downloadsRaw = (data && data.data && data.data.downloads) ? data.data.downloads : [];

  if ((!embedsRaw || embedsRaw.length === 0) && data && data.data) {
    var d = data.data;
    embedsRaw = [].concat(d.players || [], d.servers || [], d.sources || [], d.links || []);
  }

  var embeds = [];
  var downloads = [];
  var vistos = {};

  for (var i = 0; i < embedsRaw.length; i++) {
    var e = embedsRaw[i];
    var u = typeof e === 'string' ? e : (e.url || e.link || e.src || null);
    if (!u || vistos[u]) continue;
    if (!esReproductorValido(u)) continue;
    vistos[u] = true;
    var idiRaw = (e && (e.lang || e.language || e.idioma)) || '';
    var idiNorm = (typeof normalizarIdiomaLamovie === 'function')
      ? normalizarIdiomaLamovie(idiRaw)
      : (idiRaw || 'Desconocido');
    var srv = (e && e.server) || extraerServidor(u);
    // Si server es genérico "LaMovie", usar host real
    if (!srv || /^lamovie$/i.test(String(srv))) {
      try { srv = extraerServidor(u) || srv; } catch (_) {}
    }
    embeds.push({
      url: u,
      idioma: idiNorm,
      language: idiNorm,
      lang: idiNorm,
      lang_code: (typeof langCodeLamovie === 'function') ? langCodeLamovie(idiNorm) : null,
      servidor: srv,
      server: srv,
      name: srv,
      calidad: (e && (e.quality || e.calidad)) || null,
      tipo: 'reproductor'
    });
  }

  for (var j = 0; j < downloadsRaw.length; j++) {
    var dl = downloadsRaw[j];
    var du = typeof dl === 'string' ? dl : (dl.url || dl.link || dl.href || null);
    if (!du || vistos[du]) continue;
    if (!esDescargaValida(du)) continue;
    vistos[du] = true;
    var dlIdi = (dl && (dl.lang || dl.language || dl.idioma)) || '';
    var dlIdiN = (typeof normalizarIdiomaLamovie === 'function')
      ? normalizarIdiomaLamovie(dlIdi)
      : (dlIdi || null);
    downloads.push({
      url: du,
      servidor: (dl && dl.server) || extraerServidor(du),
      idioma: dlIdiN,
      language: dlIdiN,
      lang_code: (typeof langCodeLamovie === 'function') ? langCodeLamovie(dlIdiN) : null,
      calidad: (dl && (dl.quality || dl.calidad)) || null,
      size: (dl && dl.size) || null,
      tipo: 'descarga'
    });
  }

  embeds.sort(function (a, b) {
    var aV = a.url.toLowerCase().indexOf('vimeos') !== -1 ? 1 : 0;
    var bV = b.url.toLowerCase().indexOf('vimeos') !== -1 ? 1 : 0;
    return bV - aV;
  });

  return { embeds: embeds, downloads: downloads };
}

async function getEpisodesLamovie(serieId, season) {
  season = season || 1;
  var url = LAMOVIE_API + '/single/episodes/list?_id=' + encodeURIComponent(serieId) +
    '&season=' + season + '&page=1&postsPerPage=50';
  var res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      'Accept': 'application/json',
      'Referer': LAMOVIE_BASE + '/'
    }
  });
  if (!res.ok) return { posts: [], seasons: [] };
  var data = await res.json();
  var d = (data && data.data) ? data.data : {};
  var posts = Array.isArray(d.posts) ? d.posts : [];
  var seasons = Array.isArray(d.seasons)
    ? d.seasons.map(function (s) { return parseInt(s, 10); }).filter(function (n) { return !isNaN(n); })
    : [];
  return { posts: posts, seasons: seasons };
}

async function scrapearLamovie(pageUrl, opts) {
  opts = opts || {};
  var incluirPlayers = !!opts.players;
  var maxCaps = opts.maxCaps || 5;
  var seasonOnly = opts.season ? parseInt(opts.season, 10) : null;
  var episodeOnly = opts.episode ? parseInt(opts.episode, 10) : null;

  var slug = extraerSlugLamovie(pageUrl);
  if (!slug) throw new Error('No se pudo extraer el slug de la URL de Lamovie');

  var encontrado = await buscarPostIdPorSlug(slug);
  // Reintento: query sin año (diario-de-una-pasion-2004 → diario de una pasion)
  if (!encontrado || !encontrado.postId) {
    var slugSinAnio = String(slug).replace(/-\d{4}$/, '');
    if (slugSinAnio && slugSinAnio !== slug) {
      encontrado = await buscarPostIdPorSlug(slugSinAnio);
    }
  }
  if (!encontrado || !encontrado.postId) {
    throw new Error('No se encontro postId para el slug: ' + slug);
  }

  var postId = encontrado.postId;
  var post = encontrado.post || {};

  var tipo = 'Pelicula';
  if (post.type === 'tvshows' || /\/series\//i.test(pageUrl)) tipo = 'Serie';
  if (post.type === 'animes' || /\/animes\//i.test(pageUrl)) tipo = 'Anime';

  var titulo = post.title || 'Sin titulo';
  var portada = '';
  if (post.images && post.images.poster) {
    portada = post.images.poster.indexOf('http') === 0
      ? post.images.poster
      : 'https://lamovie.org/wp-content/uploads' + post.images.poster;
  }
  var descripcion = post.overview || '';
  var year = post.release_date ? String(post.release_date).slice(0, 4) : null;
  var calificacion = post.rating || post.imdb_rating || null;

  var workerOrigin = '';
  try {
    if (opts.requestUrl) workerOrigin = new URL(opts.requestUrl).origin;
  } catch (e) { /* ignore */ }

  // PELÍCULA
  if (tipo === 'Pelicula') {
    var playerData = { embeds: [], downloads: [] };
    try {
      playerData = await getPlayerLamovie(postId);
    } catch (ePl) {
      // Meta sí; players opcionales (no tumbar el detalle entero)
      playerData = { embeds: [], downloads: [] };
    }
    return {
      success: true,
      fuente: 'lamovie',
      source_id: '1',
      tipo: tipo,
      link: pageUrl,
      postId: postId,
      slug: slug,
      titulo: titulo,
      portada: portada,
      descripcion: descripcion,
      year: year,
      calificacion: calificacion,
      total: (playerData.embeds && playerData.embeds.length) || 0,
      embeds: (playerData.embeds || []).map(function (e) { return e.url; }),
      reproductores: playerData.embeds || [],
      descargas: playerData.downloads || [],
      temporadas: []
    };
  }

  // EPISODIO CONCRETO: ?url=SERIE&season=1&episode=1
  if (seasonOnly && episodeOnly) {
    var epList = await getEpisodesLamovie(postId, seasonOnly);
    var postsEps = epList.posts || [];
    var targetEp = null;
    for (var i = 0; i < postsEps.length; i++) {
      var n = postsEps[i].episode_number || (i + 1);
      if (parseInt(n, 10) === episodeOnly) {
        targetEp = postsEps[i];
        break;
      }
    }
    if (!targetEp) {
      throw new Error('No se encontro el episodio ' + seasonOnly + 'x' + episodeOnly);
    }
    var epId = targetEp._id || targetEp.id;
    var pd = await getPlayerLamovie(epId);
    var epTitulo = targetEp.title || (titulo + ': Temporada ' + seasonOnly + ' Episodio ' + episodeOnly);
    return {
      success: true,
      fuente: 'lamovie',
      tipo: 'Capitulo',
      link: pageUrl,
      postId: epId,
      serie_postId: postId,
      serie_titulo: titulo,
      titulo: epTitulo,
      portada: portada,
      temporada: seasonOnly,
      episodio: episodeOnly,
      overview: targetEp.overview || '',
      still: targetEp.still_path
        ? (String(targetEp.still_path).indexOf('http') === 0
            ? targetEp.still_path
            : 'https://image.tmdb.org/t/p/w300' + targetEp.still_path)
        : null,
      total: pd.embeds.length,
      embeds: pd.embeds.map(function (e) { return e.url; }),
      reproductores: pd.embeds,
      descargas: pd.downloads
    };
  }

  // SERIE / ANIME (listado)
  var first = await getEpisodesLamovie(postId, 1);
  var seasonNums = first.seasons && first.seasons.length ? first.seasons.slice() : [1];
  if (seasonOnly) seasonNums = [seasonOnly];

  var temporadas = [];
  var totalEps = 0;
  var resolvedPlayers = 0;

  for (var si = 0; si < seasonNums.length; si++) {
    var seasonNum = seasonNums[si];
    var epData = (seasonNum === 1 && !seasonOnly) ? first : await getEpisodesLamovie(postId, seasonNum);
    var postsList = epData.posts || [];

    if (epData.seasons && epData.seasons.length && !seasonOnly) {
      for (var sx = 0; sx < epData.seasons.length; sx++) {
        var sn = parseInt(epData.seasons[sx], 10);
        if (!isNaN(sn) && seasonNums.indexOf(sn) === -1) seasonNums.push(sn);
      }
    }

    var episodios = [];
    for (var ei = 0; ei < postsList.length; ei++) {
      var ep = postsList[ei];
      var epId2 = ep._id || ep.id;
      var epNum = ep.episode_number || (ei + 1);
      var epSeason = ep.season_number || seasonNum;

      var epLink = pageUrl.replace(/\/$/, '') + '/';
      if (workerOrigin) {
        epLink = workerOrigin + '/?url=' + encodeURIComponent(pageUrl) +
          '&season=' + epSeason + '&episode=' + epNum;
      }

      var epObj = {
        postId: epId2,
        temporada: epSeason,
        episodio: epNum,
        titulo: ep.title || ('Episodio ' + epNum),
        slug: ep.slug || null,
        overview: ep.overview || '',
        runtime: ep.runtime || null,
        still: ep.still_path
          ? (String(ep.still_path).indexOf('http') === 0
              ? ep.still_path
              : 'https://image.tmdb.org/t/p/w300' + ep.still_path)
          : null,
        link: epLink,
        url: epLink,
        episodePostId: epId2,
        reproductor: null,
        embeds: [],
        reproductores: [],
        descargas: []
      };

      if (incluirPlayers && epId2 && resolvedPlayers < maxCaps) {
        try {
          var pd2 = await getPlayerLamovie(epId2);
          epObj.reproductores = pd2.embeds || [];
          epObj.embeds = (pd2.embeds || []).map(function (e) { return e.url; });
          epObj.reproductor = epObj.embeds[0] || null;
          epObj.descargas = pd2.downloads || [];
          resolvedPlayers++;
        } catch (e) { /* ignore */ }
      }

      episodios.push(epObj);
      totalEps++;
    }

    temporadas.push({
      temporada: seasonNum,
      total_episodios: episodios.length,
      episodios: episodios
    });
  }

  return {
    success: true,
    fuente: 'lamovie',
    tipo: tipo,
    link: pageUrl,
    postId: postId,
    titulo: titulo,
    portada: portada,
    descripcion: descripcion,
    year: year,
    calificacion: calificacion,
    total_temporadas: temporadas.length,
    total_episodios: totalEps,
    total: resolvedPlayers,
    embeds: [],
    reproductores: [],
    descargas: [],
    temporadas: temporadas,
    nota: incluirPlayers
      ? 'Players solo en los primeros ' + maxCaps + ' caps. Usa ?url=SERIE&season=N&episode=M o ?episodePostId=XXX para un capítulo.'
      : 'Usa ?url=SERIE&season=N&episode=M o el link de cada episodio para obtener los players.'
  };
}

// ======================================================
// PELISPLUSHD
// ======================================================

/** Embed69: PoW + AES-CBC → URLs reales (streamwish/voe/vidhide) */


async function resolveEmbed69ToPlayers(embedUrl) {
  var out = [];

  // Conservar siempre el contenedor original Embed69 (/f/...) como primer reproductor.
  // No se sustituye por los enlaces internos que se extraen después.
  if (/embed69\.org\/f\//i.test(String(embedUrl || ''))) {
    out.push({
      url: String(embedUrl),
      idioma: 'Desconocido',
      servidor: 'Embed69',
      tipo: 'reproductor',
      via: 'embed69',
      provider: 'embed69',
      source_embed: String(embedUrl),
      link: String(embedUrl),
      iframe: true
    });
  }

  try {
    var res = await fetch(embedUrl, {
      headers: Object.assign({}, HEADERS, {
        'Referer': 'https://pelisplushd.bz/',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8'
      })
    });
    if (!res.ok) return out;
    var html = await res.text();

    // Helpers comunes
    function toHex(buf) {
      var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
      var h = '';
      for (var i = 0; i < u8.length; i++) h += u8[i].toString(16).padStart(2, '0');
      return h;
    }
    async function sha256Bytes(str) {
      var data = new TextEncoder().encode(str);
      return new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    }
    async function sha256Hex(str) {
      return toHex(await sha256Bytes(str));
    }
    async function decryptAES(b64, keyBytes) {
      try {
        var raw = Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); });
        if (raw.length < 17) return null;
        var iv = raw.slice(0, 16);
        var ciphertext = raw.slice(16);
        var key = await crypto.subtle.importKey(
          'raw',
          keyBytes.slice(0, 32),
          { name: 'AES-CBC' },
          false,
          ['decrypt']
        );
        var decrypted = await crypto.subtle.decrypt(
          { name: 'AES-CBC', iv: iv },
          key,
          ciphertext
        );
        var texto = new TextDecoder().decode(decrypted);
        // Limpieza igual que el script Python
        return texto.replace(/`/g, '').trim();
      } catch (e) {
        return null;
      }
    }

    var aesKey = null;

    // ============================================================
    // MÉTODO NUEVO (prioridad) — LINK_CHALLENGE + LINK_SALT
    // Igual que tu extractor_unificado.py
    // ============================================================
    var linkChal = html.match(/const\s+LINK_CHALLENGE\s*=\s*['"]([^'"]+)['"]/);
    var linkSalt = html.match(/const\s+LINK_SALT\s*=\s*['"]([^'"]+)['"]/);

    if (linkChal && linkSalt) {
      aesKey = await sha256Bytes(linkChal[1] + linkSalt[1]);
    }

    // ============================================================
    // MÉTODO ANTIGUO (fallback) — POW_CHALLENGE + nonce + POW_SALT
    // ============================================================
    if (!aesKey) {
      var chM = html.match(/POW_CHALLENGE\s*=\s*['"]([^'"]+)['"]/);
      var dM = html.match(/POW_DIFFICULTY\s*=\s*(\d+)/);
      var sM = html.match(/POW_SALT\s*=\s*['"]([^'"]+)['"]/);
      if (!chM || !dM || !sM) return out;

      var challenge = chM[1];
      var difficulty = parseInt(dM[1], 10) || 3;
      var salt = sM[1];
      var prefix = '';
      for (var pi = 0; pi < difficulty; pi++) prefix += '0';

      var nonce = 0;
      var maxNonce = 2000000;
      while (nonce < maxNonce) {
        var hx = await sha256Hex(challenge + String(nonce));
        if (hx.indexOf(prefix) === 0) break;
        nonce++;
      }
      if (nonce >= maxNonce) return out;
      aesKey = await sha256Bytes(challenge + String(nonce) + salt);
    }

    if (!aesKey) return out;

    // ============================================================
    // Extraer y descifrar dataLink
    // ============================================================
    var dataM = html.match(/let\s+dataLink\s*=\s*(\[[\s\S]*?\]);/);
    if (!dataM) dataM = html.match(/dataLink\s*=\s*(\[[\s\S]*?\]);/);
    if (!dataM) return out;

    var dataLink;
    try {
      dataLink = JSON.parse(dataM[1]);
    } catch (eJson) {
      return out;
    }

    var seen = {};
    if (out.length && out[0].url) seen[out[0].url] = true;
    for (var fi = 0; fi < dataLink.length; fi++) {
      var block = dataLink[fi] || {};
      var lang = block.video_language || block.language || 'Desconocido';

      // Normalización de idiomas (igual que el original)
      if (lang === 'LAT' || lang === 'LA') lang = 'Latino';
      if (lang === 'SUB' || lang === 'ESP') lang = 'Subtitulado';
      if (lang === 'CAST' || lang === 'ES') lang = 'Castellano';
      if (lang === 'ENG' || lang === 'EN') lang = 'English';

      var embeds = [].concat(block.sortedEmbeds || [], block.downloadEmbeds || []);
      for (var ei = 0; ei < embeds.length; ei++) {
        var emb = embeds[ei];
        if (!emb || emb.type === 'download') continue;

        var link = emb.link;
        if (typeof link !== 'string') continue;

        var url = link;
        // Si no empieza por http → está cifrado
        if (link.indexOf('http') !== 0) {
          var dec = await decryptAES(link, aesKey);
          if (!dec) continue;
          url = dec;
        }

        if (!url || seen[url]) continue;
        var serv = emb.servername || (typeof extraerServidor === 'function' ? extraerServidor(url) : null) || 'Server';
        var prov = '';
        try { prov = detectarProviderEmbedFull(url) || ''; } catch (eP) {}
        if (!prov) {
          var sl = String(serv || '').toLowerCase();
          if (/streamwish|wish/i.test(sl) || /hglink|streamwish|flaswish/i.test(url)) prov = 'streamwish';
          else if (/vidhide|filelions|earnvids|smoothpre|morencius/i.test(sl + url)) prov = 'vidhide';
          else if (/voe/i.test(sl + url)) prov = 'voe';
          else if (/uqload|uqlink/i.test(sl + url)) prov = 'uqload';
        }

        // Como Uqload: devolver el embed; attachStreamUrl arma /vidhide|wish|voe/streamurl
        if (!url || !/^https?:\/\//i.test(url)) continue;
        if (seen[url]) continue;
        seen[url] = true;

        var servName = serv || prov || 'Server';
        if (prov === 'streamwish') servName = 'Streamwish';
        else if (prov === 'vidhide') servName = 'Vidhide';
        else if (prov === 'voe') servName = 'Voe';
        else if (prov === 'uqload') servName = 'Uqload';
        else if (prov === 'goodstream') servName = 'Goodstream';

        out.push({
          url: url,
          idioma: lang,
          servidor: servName,
          tipo: 'reproductor',
          via: 'embed69',
          provider: prov || null,
          source_embed: url,
          link: url
        });
      }
    }
  } catch (e69) {
    /* ignore */
  }
  return out;
}


async function expandEmbed69InReproductores(reproductores) {
  if (!reproductores || !reproductores.length) return reproductores || [];
  var finalList = [];
  var seen = {};
  for (var i = 0; i < reproductores.length; i++) {
    var r = reproductores[i];
    var u = r && r.url ? String(r.url) : '';
    if (/embed69\.org/i.test(u)) {
      var resolved = await resolveEmbed69ToPlayers(u);
      if (resolved && resolved.length) {
        for (var j = 0; j < resolved.length; j++) {
          var x = resolved[j];
          if (x.url && !seen[x.url]) {
            seen[x.url] = true;
            finalList.push(x);
          }
        }
        continue;
      }
    }
    if (u && !seen[u]) {
      seen[u] = true;
      finalList.push(r);
    }
  }
  return finalList;
}


function extraerPlayurlsPelisplus(html) {
  var reproductores = [];
  var vistos = {};

  function add(u, idioma, servidor) {
    if (!u || vistos[u]) return;
    u = String(u).trim();
    if (u.indexOf('//') === 0) u = 'https:' + u;
    var ok = esReproductorValido(u) ||
      /streamwish|vidhide|voe\.|filemoon|dood|waaw|hqq|netu|uqload|mixdrop|embed69/i.test(u);
    if (!ok) return;
    vistos[u] = true;
    var serv = servidor || extraerServidor(u);
    if (/embed69/i.test(u)) serv = 'Embed69';
    reproductores.push({
      url: u,
      idioma: idioma || 'Desconocido',
      servidor: serv,
      tipo: 'reproductor'
    });
  }

  // Formato .bz: video[1] = 'https://embed69.org/...'
  var rVid = /video\s*\[\s*(\d+)\s*\]\s*=\s*['"](https?:\/\/[^'"]+)['"]/gi;
  var m;
  while ((m = rVid.exec(html)) !== null) {
    add(m[2], 'Desconocido', /embed69/i.test(m[2]) ? 'Embed69' : null);
  }

  // iframe directos
  var rIframe = /<iframe[^>]+src=["'](https?:\/\/[^"']+)["']/gi;
  while ((m = rIframe.exec(html)) !== null) add(m[1], 'Desconocido');

  var r1 = /data-url=["']([^"']+)["'][^>]*data-name=["']([^"']*)["']/gi;
  while ((m = r1.exec(html)) !== null) add(m[1], m[2]);

  var r2 = /data-name=["']([^"']*)["'][^>]*data-url=["']([^"']+)["']/gi;
  while ((m = r2.exec(html)) !== null) add(m[2], m[1]);

  var r3 = /<span[^>]+lid=["']?\d+["']?[^>]+url=["']([^"']+)["'][^>]*>/gi;
  while ((m = r3.exec(html)) !== null) add(m[1], 'Desconocido');

  var r4 = /<span[^>]+url=["']([^"']+)["'][^>]+lid=["']?\d+["']?[^>]*>/gi;
  while ((m = r4.exec(html)) !== null) add(m[1], 'Desconocido');

  var r5 = /\burl=["'](https?:\/\/[^"']+)["']/gi;
  while ((m = r5.exec(html)) !== null) add(m[1], 'Desconocido');

  return reproductores;
}



/* ========== Catálogos Hackstore (2) y Lamovie (1) — como /9/peliculas?page= ========== */
async function listarHackstoreCatalogo(seccion, filtro, page, origin) {
  seccion = (seccion || 'peliculas').toLowerCase();
  filtro = (filtro || '').toLowerCase();
  page = page || 1;
  origin = origin || '';

  if (seccion === 'home') {
    var pel = await listarHackstoreCatalogo('peliculas', '', 1, origin);
    var ser = await listarHackstoreCatalogo('series', '', 1, origin);
    var ani = await listarHackstoreCatalogo('animes', '', 1, origin);
    return {
      success: true,
      fuente: 'hackstore',
      source_id: '2',
      seccion: 'home',
      page: 1,
      peliculas: (pel && pel.resultados) || [],
      series: (ser && ser.resultados) || [],
      animes: (ani && ani.resultados) || [],
      total: ((pel && pel.total) || 0) + ((ser && ser.total) || 0) + ((ani && ani.total) || 0)
    };
  }

  var pathCat = '/peliculas';
  var tipoItem = 'Pelicula';
  var tipoPath = 'pelicula';
  if (seccion === 'series' || seccion === 'serie') {
    pathCat = '/series'; tipoItem = 'Serie'; tipoPath = 'serie'; seccion = 'series';
  } else if (seccion === 'animes' || seccion === 'anime') {
    pathCat = '/animes'; tipoItem = 'Anime'; tipoPath = 'anime'; seccion = 'animes';
  } else {
    pathCat = '/peliculas'; seccion = 'peliculas';
  }

  try {
    var kindApi = seccion === 'series' ? 'tvshow' : seccion === 'animes' ? 'anime' : 'movie';
    if (filtro === 'estrenos' || filtro === 'now' || filtro === 'recien') {
      var rawN = await hackstoreApiGet('/v1/now');
      var itemsN = ((rawN && rawN.items) || []).map(function (it) {
        return mapHackstoreListItem(it, origin);
      }).filter(Boolean);
      if (itemsN.length) {
        return {
          success: true, fuente: 'hackstore', source_id: '2',
          seccion: seccion, filtro: filtro || 'estrenos', page: 1,
          total: itemsN.length, resultados: itemsN
        };
      }
    } else {
      var raw = await hackstoreApiGet('/v1/items', { kind: kindApi, page: page, limit: 24 });
      var itemsA = ((raw && raw.items) || []).map(function (it) {
        return mapHackstoreListItem(it, origin);
      }).filter(Boolean);
      if (itemsA.length) {
        var pag = (raw && raw.pagination) || {};
        return {
          success: true, fuente: 'hackstore', source_id: '2',
          seccion: seccion, filtro: filtro || 'todas', page: page,
          total: pag.total || itemsA.length, total_pages: pag.total_pages || null,
          resultados: itemsA
        };
      }
    }
  } catch (eApi) { /* HTML */ }

  var listUrl = HACKSTORE_BASE + pathCat + '/';
  if (page > 1) listUrl = HACKSTORE_BASE + pathCat + '/page/' + page + '/';
  var html = await fetchText(listUrl, Object.assign({}, HEADERS, {
    Referer: HACKSTORE_BASE + '/',
    Accept: 'text/html'
  }), 18000);
  if (!html || html.length < 500) throw new Error('Hackstore catalogo vacio ' + pathCat);

  var items = [];
  var seen = Object.create(null);
  var re = /href=["']((?:https?:\/\/(?:www\.)?hackstore\.(?:fo|is))?(\/?(?:peliculas|series|animes)\/([^"'\/?#]+))\/?)["']/gi;
  var m;
  while ((m = re.exec(html)) !== null) {
    var kindPath = (m[2].match(/peliculas|series|animes/i) || [''])[0].toLowerCase();
    var slug = decodeURIComponent(m[3] || '');
    if (!slug || seen[slug]) continue;
    if (/^(feed|page|random|login|register|search|tag|category|author|wp-admin)$/i.test(slug)) continue;
    if (kindPath === 'peliculas' && seccion !== 'peliculas') continue;
    if (kindPath === 'series' && seccion !== 'series') continue;
    if (kindPath === 'animes' && seccion !== 'animes') continue;
    seen[slug] = true;
    // DESPUES del href: el title/alt de atras pertenece a la tarjeta ANTERIOR (slugs cruzados)
    var sliceAfter = html.slice(m.index, Math.min(html.length, m.index + 1200));
    var anchorEnd = sliceAfter.indexOf('>');
    var anchorTag = anchorEnd > 0 ? sliceAfter.slice(0, anchorEnd + 1) : '';
    var portada = null;
    var im = sliceAfter.match(/https:\/\/image\.tmdb\.org\/t\/p\/[^"'\s<>]+/i) ||
             sliceAfter.match(/https:\/\/(?:www\.)?hackstore\.(?:fo|is)\/wp-content\/uploads\/[^"'\s<>]+/i);
    if (im) portada = im[0];
    var titulo = '';
    var tmA = anchorTag.match(/title=["']([^"']+)["']/i);
    if (tmA && tmA[1]) titulo = tmA[1].trim();
    if (!titulo || titulo.length < 2) {
      var tmImg = sliceAfter.match(/<img[^>]+alt=["']([^"']+)["']/i);
      if (tmImg && tmImg[1]) titulo = tmImg[1].trim();
    }
    if (!titulo || titulo.length < 2) {
      var tmH = sliceAfter.match(/<h[123][^>]*>\s*(?:<a[^>]*>)?\s*([^<]{3,120})/i);
      if (tmH && tmH[1]) titulo = tmH[1].trim();
    }
    if (!titulo || titulo.length < 2) titulo = slug.replace(/-/g, ' ');
    titulo = titulo.replace(/\s*[-–|]\s*Hackstore.*$/i, '').trim();
    titulo = titulo.replace(/\s*Descargar\s+Espa\S*ol.*/i, '').trim();
    if (/hackstore\.(?:fo|is)/i.test(titulo) || /^oficial$/i.test(titulo)) {
      titulo = slug.replace(/-/g, ' ');
    }
    items.push({
      titulo: titulo,
      title: titulo,
      tipo: tipoItem,
      type: tipoItem,
      lang: 'Latino',
      fuente: 'hackstore',
      source: 'hackstore',
      source_id: '2',
      slug: slug,
      portada: portada,
      url: origin + '/2/' + tipoPath + '/' + encodeURIComponent(slug),
      url_extract: origin + '/2/' + tipoPath + '/' + encodeURIComponent(slug),
      url_vid: origin + '/2/' + tipoPath + '/b/' + encodeURIComponent(slug),
      link: HACKSTORE_BASE + '/' + kindPath + '/' + slug + '/'
    });
  }

  return {
    success: true,
    fuente: 'hackstore',
    source_id: '2',
    seccion: seccion,
    filtro: filtro || 'todas',
    page: page,
    total: items.length,
    resultados: items
  };
}

async function listarLamovieCatalogo(seccion, filtro, page, origin) {
  seccion = (seccion || 'peliculas').toLowerCase();
  filtro = (filtro || '').toLowerCase();
  page = page || 1;
  origin = origin || '';

  var postType = 'movies';
  var tipoItem = 'Pelicula';
  var tipoPath = 'pelicula';
  var pathWeb = 'peliculas';
  if (seccion === 'series' || seccion === 'serie') {
    postType = 'tvshows'; tipoItem = 'Serie'; tipoPath = 'serie'; pathWeb = 'series'; seccion = 'series';
  } else if (seccion === 'animes' || seccion === 'anime') {
    postType = 'animes'; tipoItem = 'Anime'; tipoPath = 'anime'; pathWeb = 'animes'; seccion = 'animes';
  } else if (seccion === 'home') {
    var p1 = await listarLamovieCatalogo('peliculas', '', 1, origin);
    var p2 = await listarLamovieCatalogo('series', '', 1, origin);
    var p3 = await listarLamovieCatalogo('animes', '', 1, origin);
    return {
      success: true, fuente: 'lamovie', source_id: '1', seccion: 'home', page: 1,
      peliculas: (p1 && p1.resultados) || [],
      series: (p2 && p2.resultados) || [],
      animes: (p3 && p3.resultados) || [],
      total: ((p1 && p1.total) || 0) + ((p2 && p2.total) || 0) + ((p3 && p3.total) || 0)
    };
  } else {
    seccion = 'peliculas';
  }

  var seeds = ['the', 'love', 'man', 'star', 'night', 'day', 'life', 'world', 'girl', 'war'];
  var seed = seeds[(Math.max(page, 1) - 1) % seeds.length];
  var apiPage = Math.floor((Math.max(page, 1) - 1) / seeds.length) + 1;
  var url = LAMOVIE_API + '/search?postType=' + encodeURIComponent(postType) +
    '&q=' + encodeURIComponent(seed) + '&postsPerPage=24&page=' + apiPage;
  var res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      'Accept': 'application/json',
      'Referer': LAMOVIE_BASE + '/'
    }
  });
  if (!res.ok) throw new Error('Lamovie catalogo HTTP ' + res.status);
  var data = await res.json();
  var posts = (data && data.data && data.data.posts) ? data.data.posts : [];
  var items = [];
  var seen = Object.create(null);
  for (var i = 0; i < posts.length; i++) {
    var post = posts[i];
    if (!post || !post.slug || seen[post.slug]) continue;
    if (post.type && postType === 'movies' && post.type !== 'movies' && post.type !== 'movie') continue;
    if (post.type && postType === 'tvshows' && post.type !== 'tvshows') continue;
    if (post.type && postType === 'animes' && post.type !== 'animes') continue;
    seen[post.slug] = true;
    var portada = '';
    if (post.images && post.images.poster) {
      portada = post.images.poster.indexOf('http') === 0
        ? post.images.poster
        : 'https://lamovie.org/wp-content/uploads' + post.images.poster;
    }
    items.push({
      titulo: post.title || post.slug,
      title: post.title || post.slug,
      tipo: tipoItem,
      type: tipoItem,
      fuente: 'lamovie',
      source: 'lamovie',
      source_id: '1',
      slug: post.slug,
      portada: portada,
      year: post.release_date ? String(post.release_date).slice(0, 4) : null,
      url: origin + '/1/' + tipoPath + '/' + encodeURIComponent(post.slug),
      url_extract: origin + '/1/' + tipoPath + '/' + encodeURIComponent(post.slug),
      link: LAMOVIE_BASE + '/' + pathWeb + '/' + post.slug + '/',
      postId: post._id || null
    });
  }

  return {
    success: true,
    fuente: 'lamovie',
    source_id: '1',
    seccion: seccion,
    filtro: filtro || 'todas',
    page: page,
    total: items.length,
    resultados: items
  };
}


async function listarPelisplusCatalogo(seccion, filtro, page, origin, baseOpt) {
  seccion = (seccion || 'peliculas').toLowerCase();
  filtro = (filtro || '').toLowerCase();
  page = page || 1;
  var BASE = baseOpt || PELISPLUS_BASE;

  var pathCat = '/' + seccion;
  var tipoItem = 'Pelicula';
  var tipoPath = 'pelicula';
  if (seccion === 'series') { tipoItem = 'Serie'; tipoPath = 'serie'; }
  if (seccion === 'animes' || seccion === 'anime') { tipoItem = 'Anime'; tipoPath = 'anime'; seccion = 'animes'; pathCat = '/animes'; }
  if (seccion === 'doramas' || seccion === 'dorama') {
    pathCat = '/generos/dorama';
    tipoItem = 'Dorama';
    tipoPath = 'serie'; // en la web viven bajo /serie/
  } else {
    pathCat = '/' + seccion;
    if (filtro === 'estrenos' || filtro === 'populares') {
      pathCat += '/' + filtro;
    }
  }
  var listUrls = [BASE + pathCat + (page > 1 ? '?page=' + page : '')];
  if (seccion === 'doramas' || seccion === 'dorama') {
    listUrls = [
      BASE + '/generos/dorama' + (page > 1 ? '?page=' + page : ''),
      BASE + '/generos/doramas' + (page > 1 ? '?page=' + page : ''),
      BASE + '/doramas' + (page > 1 ? '?page=' + page : ''),
      BASE + '/series' + (page > 1 ? '?page=' + page : '') // fallback listado series si el género no responde
    ];
  }

  var res = null;
  var html = '';
  var lastStatus = 0;
  for (var lu = 0; lu < listUrls.length; lu++) {
    try {
      var resTry = await fetch(listUrls[lu], {
        headers: Object.assign({}, HEADERS, { 'Referer': BASE + '/' })
      });
      lastStatus = resTry.status;
      if (!resTry.ok) continue;
      var htmlTry = await resTry.text();
      if (!htmlTry || htmlTry.length < 500) continue;
      if (/Just a moment/i.test(htmlTry) && htmlTry.length < 8000) continue;
      res = resTry;
      html = htmlTry;
      break;
    } catch (eLu) { /* next */ }
  }
  if (!html) throw new Error('HTTP ' + (lastStatus || 404) + ' en catalogo PelisPlus (' + BASE + ' ' + seccion + ')');

  var items = [];
  var vistos = {};
  var m;

  // Tarjeta completa: <a href="/pelicula/slug" ...Posters-link...>...<img src="/poster/slug.jpg"...></a>
  var reCard = /<a\b[^>]*href=["'](?:https?:\/\/[^"']+)?\/(?:pelicula|serie|anime)\/([^"'\/\?]+)\/?["'][^>]*>[\s\S]*?<\/a>/gi;
  while ((m = reCard.exec(html)) !== null) {
    var slug = m[1];
    if (!slug || vistos[slug]) continue;
    if (PALABRAS_BLOQUEADAS_BUSQUEDA.some(function (w) { return slug.indexOf(w) !== -1; })) continue;
    if (!/Posters-link|\/poster\/|image\.tmdb\.org|\/t\/p\//i.test(m[0])) continue;
    vistos[slug] = true;

    var tag = m[0];
    var titulo = '';
    var tm = tag.match(/data-title=["']([^"']+)["']/i) || tag.match(/alt=["']([^"']+)["']/i);
    if (tm) titulo = limpiarTitulo(tm[1].replace(/^VER\s+/i, '').replace(/\s+Online.*$/i, ''));
    if (!titulo) titulo = limpiarTitulo(slug.replace(/-/g, ' '));

    var portada = '';
    // Buscar src de poster DENTRO de esta tarjeta
    var imgM =
      tag.match(/(?:src|data-src)=["'](https?:\/\/image\.tmdb\.org\/[^"'\s>]+)["']/i) ||
      tag.match(/(?:src|data-src)=["'](https?:\/\/[^"']*\/t\/p\/[^"'\s>]+)["']/i) ||
      tag.match(/(?:src|data-src)=["']([^"']*\/poster\/[^"'\s>]+)["']/i);
  //    || tag.match(/srcset=["']([^"'\s,>]*\/poster\/[^"'\s,>]+)/i);
    if (imgM) {
      portada = imgM[1];
      if (portada.indexOf('http') !== 0) {
        portada = BASE + (portada.charAt(0) === '/' ? portada : '/' + portada);
      }
    }
    // Si el src no coincide con el slug, preferir convención /poster/{slug}.jpg
    var portada = '';
    var imgM =
      tag.match(/(?:src|data-src)=["'](https?:\/\/image\.tmdb\.org\/[^"'\s>]+)["']/i) ||
      tag.match(/(?:src|data-src)=["'](https?:\/\/[^"']*\/t\/p\/[^"'\s>]+)["']/i) ||
      tag.match(/(?:src|data-src)=["']([^"']*\/poster\/[^"'\s>]+)["']/i);
    if (imgM) {
      portada = imgM[1];
      if (portada.indexOf('http') !== 0) {
        portada = BASE + (portada.charAt(0) === '/' ? portada : '/' + portada);
      }
    }

    // Solo en .to: forzar convención /poster/{slug}
    // En .bz las portadas son TMDB: no pisarlas
    var esBz = (BASE === PELISPLUS_BZ_BASE);
    if (!esBz) {
      if (!portada || portada.indexOf('/poster/' + slug + '.') === -1) {
        var bySlug = BASE + '/poster/' + slug + '.jpg';
        if (!portada) portada = bySlug;
        else if (portada.indexOf('/poster/' + slug + '.') === -1) portada = bySlug;
      }
      portada = portadaPelisplusThumb(portada, slug);
    } else {
      // .bz: si no hubo img, último recurso (no preferir sobre TMDB)
      if (!portada) {
        portada = BASE + '/poster/' + slug + '-thumb.jpg';
      }
    }

    items.push({
      titulo: titulo,
      tipo: tipoItem,
      fuente: (BASE === PELISPLUS_BZ_BASE ? 'pelisplushd_bz' : 'pelisplushd'),
      source_id: (BASE === PELISPLUS_BZ_BASE ? '9' : '3'),
      slug: slug,
      portada: portada,
      url_extract: origin + '/' + (BASE === PELISPLUS_BZ_BASE ? '9' : '3') + '/' + tipoPath + '/' + slug
    });
  }

  return {
    success: true,
    fuente: (BASE === PELISPLUS_BZ_BASE ? 'pelisplushd_bz' : 'pelisplushd'),
    source_id: (BASE === PELISPLUS_BZ_BASE ? '9' : '3'),
    seccion: seccion,
    filtro: filtro || 'todas',
    page: page,
    total: items.length,
    resultados: items
  };
}


/**
 * Rellena back_img de episodios (series/anime pelisplus).
 * 1) Cinemeta por imdb_id (thumbnail por episodio)
 * 2) Fallback Metahub: episodes.metahub.space/{imdb}/{s}/{e}/w780.jpg
 * No requiere TMDB_API_KEY.
 */

/**
 * Resuelve imdb_id rápido (solo para stills de episodios en /b/).
 * 1) ya viene en detalle
 * 2) Cinemeta catalog search por título
 */
async function ensureImdbIdForBacks(detalle, tipoRuta) {
  if (!detalle || typeof detalle !== 'object') return detalle;
  var cur =
    detalle.imdb_id ||
    (detalle.imdb && (detalle.imdb.id || detalle.imdb.imdb_id)) ||
    null;
  if (cur && /^tt\d+$/i.test(String(cur))) {
    detalle.imdb_id = String(cur);
    return detalle;
  }
  var title = String(detalle.titulo || detalle.nombre || detalle.title || '').trim();
  if (!title || title.length < 2) return detalle;
  var kind = 'series';
  var tip = String(tipoRuta || detalle.tipo || detalle.formato || '').toLowerCase();
  if (/pelicul|movie|film/.test(tip)) kind = 'movie';
  try {
    var q = title.replace(/\s+/g, ' ').slice(0, 80);
    var url =
      'https://v3-cinemeta.strem.io/catalog/' +
      kind +
      '/top/search=' +
      encodeURIComponent(q) +
      '.json';
    var ctrl = new AbortController();
    var t = setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 6000);
    var res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' },
      signal: ctrl.signal
    });
    clearTimeout(t);
    if (!res.ok) return detalle;
    var data = await res.json();
    var metas = (data && data.metas) || [];
    if (!metas.length) return detalle;
    // Match por año si existe
    var year = String(detalle.year || '').match(/(19|20)\d{2}/);
    year = year ? year[0] : null;
    var pick = null;
    for (var i = 0; i < metas.length; i++) {
      var m = metas[i];
      if (!m) continue;
      var id = m.imdb_id || m.id || null;
      if (!id || !/^tt\d+$/i.test(String(id))) continue;
      if (year && m.releaseInfo && String(m.releaseInfo).indexOf(year) === -1) continue;
      pick = String(id);
      break;
    }
    if (!pick && metas[0]) {
      var id0 = metas[0].imdb_id || metas[0].id;
      if (id0 && /^tt\d+$/i.test(String(id0))) pick = String(id0);
    }
    if (pick) detalle.imdb_id = pick;
  } catch (_) {}
  return detalle;
}

function esTituloEpisodioGenerico(titulo, temporada, episodio) {
  var t = String(titulo || '').trim();
  if (!t) return true;
  if (/^(episodio|episode|capitulo|capítulo|chapter)\s*\d+$/i.test(t)) return true;
  if (/^\d+$/.test(t)) return true;
  // Placeholders commonly emitted by catalogs: "T1 · E1", "S01E01", "1x1".
  if (/^(?:t|s)\s*\d+\s*[·.\-_: ]*\s*e\s*\d+$/i.test(t)) return true;
  if (/^\d+\s*[x×]\s*\d+$/i.test(t)) return true;
  if (/^(?:temporada|season)\s*\d+\s*(?:episodio|episode|capitulo|capítulo)\s*\d+$/i.test(t)) return true;
  var s = Number(temporada) || 0;
  var e = Number(episodio) || 0;
  if (s && e) {
    var compact = t.replace(/\s+/g, '').toLowerCase();
    if (compact === ('t' + s + '·e' + e) || compact === ('t' + s + 'e' + e) ||
        compact === ('s' + s + 'e' + e) || compact === (s + 'x' + e)) return true;
  }
  return false;
}

function esPortadaWebp(url) {
  return /\.webp(?:[?#]|$)/i.test(String(url || '').trim());
}

async function attachTmdbEpisodeBackImgs(detalle) {
  try {
    if (!detalle || detalle.success === false) return detalle;
    var temps = detalle.temporadas;
    if (!Array.isArray(temps) || !temps.length) return detalle;

    var esAnimeMeta =
      /anime/i.test(String(detalle.tipo || '')) ||
      /animeav1|jkanime/i.test(String(detalle.fuente || '')) ||
      String(detalle.source_id || '') === '4' || String(detalle.source_id || '') === '5';
    var corregirMetaEpisodios = !esAnimeMeta;
    var imdb =
      detalle.imdb_id ||
      (detalle.imdb && (detalle.imdb.id || detalle.imdb.imdb_id)) ||
      null;
    if (imdb) imdb = String(imdb).trim();
    // Hackstore ya proporciona tmdb_id. No exigir IMDb para consultar TMDB:
    // ese era el motivo por el que se abandonaba el enriquecimiento antes de usar la API key.
    var tmdbIdDirecto = detalle.tmdb_id || (detalle.tmdb && detalle.tmdb.id) || null;
    if (imdb && !/^tt\d+$/i.test(imdb)) imdb = null;
    // Series y animes: si no hay imdb/tmdb, probar varios nombres (AnimeAV1 sin imdb_id)
    if (!imdb && !tmdbIdDirecto) {
      try {
        var candidatos = [];
        function pushCand(t) {
          t = String(t || '').replace(/\(\d{4}\)/g, '').replace(/\s+/g, ' ').trim();
          if (!t || t.length < 2) return;
          if (candidatos.indexOf(t) === -1) candidatos.push(t);
        }
        if (detalle.aka && typeof detalle.aka === 'object') {
          pushCand(detalle.aka['en-us'] || detalle.aka.en || detalle.aka['en-US']);
          pushCand(detalle.aka['ja-jp'] || detalle.aka.ja);
          Object.keys(detalle.aka).forEach(function (k) { pushCand(detalle.aka[k]); });
        }
        pushCand(detalle.titulo || detalle.title || detalle.nombre);
        pushCand(detalle.titulo_original);
        if (detalle.slug) pushCand(String(detalle.slug).replace(/-\d{4}$/, '').replace(/-/g, ' '));

        var tipoHintRes = detalle.tipo || (esAnimeMeta ? 'anime' : 'serie');
        var yearHintRes = detalle.year || null;
        for (var ci = 0; ci < candidatos.length && !imdb; ci++) {
          var imdbResuelto = await resolverImdbIdPorTitulo(candidatos[ci], tipoHintRes, yearHintRes);
          if (imdbResuelto && /^tt\d+$/i.test(String(imdbResuelto))) {
            imdb = String(imdbResuelto);
            detalle.imdb_id = imdb;
            break;
          }
          // sin filtro de año
          if (yearHintRes) {
            imdbResuelto = await resolverImdbIdPorTitulo(candidatos[ci], tipoHintRes, null);
            if (imdbResuelto && /^tt\d+$/i.test(String(imdbResuelto))) {
              imdb = String(imdbResuelto);
              detalle.imdb_id = imdb;
              break;
            }
          }
        }
        // TVMaze por nombre si Cinemeta no matchea
        if (!imdb) {
          for (var ti = 0; ti < candidatos.length && !imdb; ti++) {
            try {
              var mzR = await fetch(
                'https://api.tvmaze.com/singlesearch/shows?q=' + encodeURIComponent(candidatos[ti]),
                { headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' } }
              );
              if (!mzR.ok) continue;
              var mzShow = await mzR.json();
              var mzImdb = mzShow && mzShow.externals && mzShow.externals.imdb;
              if (mzImdb && /^tt\d+$/i.test(String(mzImdb))) {
                imdb = String(mzImdb);
                detalle.imdb_id = imdb;
                if (mzShow.id) detalle._tvmaze_id = mzShow.id;
                break;
              }
            } catch (_) {}
          }
        }
      } catch (_) {}
    }
    // Aunque no exista IMDb/TMDB, TVMaze puede resolver la serie por título.
    // No salir aquí: ese return anticipado dejaba episodios sin título/overview
    // cuando una fuente no proporcionaba identificadores externos.

    // AnimeAV1: consultar el JSON propio de cada episodio cuando sus stubs
    // no incluyen metadatos. El endpoint /media/{slug}/{ep}/__data.json
    // contiene episode.title y episode.overview en los capítulos disponibles.
    var esAnimeAv1Meta = /animeav1/i.test(String(detalle.fuente || '')) ||
      String(detalle.source_id || '') === '4';
    if (esAnimeAv1Meta && detalle.slug && Array.isArray(temps) && temps.length) {
      var tareasAnime = [];
      for (var at = 0; at < temps.length; at++) {
        var tempAnime = temps[at];
        if (!tempAnime) continue;
        var slugAnime = tempAnime.slug_media || detalle.slug;
        var numTempAnime = Number(tempAnime.temporada || tempAnime.season || 1) || 1;
        var listaAnime = Array.isArray(tempAnime.lista) ? tempAnime.lista :
          (Array.isArray(tempAnime.episodios) ? tempAnime.episodios :
          (Array.isArray(tempAnime.capitulos) ? tempAnime.capitulos : []));
        for (var ae = 0; ae < listaAnime.length; ae++) {
          var epAnime = listaAnime[ae];
          if (!epAnime || typeof epAnime !== 'object') continue;
          var numEpAnime = Number(epAnime.episodio || epAnime.episode || epAnime.number || epAnime.episode_number) || 0;
          if (!numEpAnime) continue;
          var tituloAnimeActual = epAnime.titulo || epAnime.title || epAnime.nombre || epAnime.name || '';
          var overviewAnimeActual = epAnime.overview || epAnime.descripcion || epAnime.sinopsis || epAnime.description || '';
          var tituloAnimeGenerico = !tituloAnimeActual || esTituloEpisodioGenerico(tituloAnimeActual, numTempAnime, numEpAnime) ||
            /^episodio\s*\d+$/i.test(String(tituloAnimeActual).trim()) || /^episode\s*\d+$/i.test(String(tituloAnimeActual).trim());
          if (tituloAnimeGenerico || !String(overviewAnimeActual).trim()) {
            tareasAnime.push({ ep: epAnime, slug: slugAnime, numero: numEpAnime, temporada: numTempAnime });
          }
        }
      }
      // Limitar concurrencia para no saturar AnimeAV1 ni al Worker.
      for (var ab = 0; ab < tareasAnime.length; ab += 8) {
        var loteAnime = tareasAnime.slice(ab, ab + 8);
        await Promise.all(loteAnime.map(async function (tarea) {
          try {
            var rawAnimeEp = await fetchAnimeAv1Data('/media/' + encodeURIComponent(tarea.slug) + '/' + tarea.numero + '/__data.json');
            var dataAnimeEp = decodeSvelteKitData(rawAnimeEp);
            var metaAnimeEp = (dataAnimeEp && dataAnimeEp.episode) || {};
            var tituloAnimeEp = metaAnimeEp.title || metaAnimeEp.name || metaAnimeEp.titleEnglish ||
              metaAnimeEp.title_english || metaAnimeEp.englishTitle || metaAnimeEp.titleJapanese || null;
            var overviewAnimeEp = metaAnimeEp.overview || metaAnimeEp.synopsis || metaAnimeEp.description || metaAnimeEp.summary || null;
            if (tituloAnimeEp && esTituloEpisodioGenerico(tituloAnimeEp, tarea.temporada, tarea.numero)) tituloAnimeEp = null;
            if (tituloAnimeEp) {
              tarea.ep.titulo = String(tituloAnimeEp).trim();
              tarea.ep.title = tarea.ep.titulo;
            }
            if (overviewAnimeEp) {
              tarea.ep.overview = String(overviewAnimeEp).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            }
          } catch (_) {}
        }));
      }
    }

    // map["sxe"] = { title, overview, still }
    var map = Object.create(null);

    function putEp(s, e, title, overview, still, preferText) {
      if (!s || !e) return;
      var key = s + 'x' + e;
      var cur = map[key] || (map[key] = {});
      if (title) {
        title = String(title).trim();
        // Nunca guardar "Episodio 1" / "Episode 1" / "T1 E1": slimEpisodio los borra
        // y TMDB es-MX suele mandar eso pisando el nombre real de Cinemeta/TVMaze.
        var generico = esTituloEpisodioGenerico(title, s, e);
        if (title && !generico) {
          if (
            preferText ||
            !cur.title ||
            esTituloEpisodioGenerico(cur.title, s, e)
          ) {
            // preferText solo pisa si el nuevo título también es real
            cur.title = title;
          }
        }
      }
      if (overview) {
        overview = String(overview).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (overview) {
          if (preferText || !cur.overview) cur.overview = overview;
        }
      }
      if (still && !cur.still) cur.still = still;
    }

    // 1) TVMaze (sin API key) — títulos y sinopsis por T/E
    try {
      var show = null;
      try {
        var mzShow = await fetch(
          'https://api.tvmaze.com/lookup/shows?imdb=' + encodeURIComponent(imdb),
          { headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' } }
        );
        if (mzShow.ok) {
          var rawShow = await mzShow.json();
          if (rawShow && rawShow.id) show = rawShow;
        }
      } catch (_) {}
      // lookup por imdb a veces devuelve null / imdb_id incorrecto de la fuente.
      // Buscar por nombre limpio (sin "2nd Season") — clave para anime por temporadas.
      function mzCleanQuery(t) {
        t = String(t || '').replace(/\(\d{4}\)/g, '').replace(/\s+/g, ' ').trim();
        try {
          if (typeof cleanAnimeTitle === 'function') t = cleanAnimeTitle(t) || t;
        } catch (_) {}
        t = t
          .replace(/\s*(2nd|3rd|4th|5th)\s*season.*$/i, '')
          .replace(/\s*season\s*\d+.*$/i, '')
          .replace(/\s*temporada\s*\d+.*$/i, '')
          .replace(/\s+\b(II|III|IV)\b\s*$/i, '')
          .replace(/\s+/g, ' ')
          .trim();
        return t;
      }
      function mzNorm(t) {
        return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
      }
      var qMzCandidates = [];
      function pushMzQ(t) {
        t = mzCleanQuery(t);
        if (!t || t.length < 2) return;
        if (qMzCandidates.indexOf(t) === -1) qMzCandidates.push(t);
      }
      pushMzQ(detalle.titulo || detalle.title || detalle.nombre || '');
      pushMzQ(detalle.titulo_original || '');
      pushMzQ(detalle.titulo_tmdb || '');
      if (detalle.slug) pushMzQ(String(detalle.slug).replace(/-/g, ' '));
      // Si el imdb de la fuente no resolvió, no bloquear por mismatch de imdb
      var imdbLookupFailed = !show;

      for (var qzi = 0; qzi < qMzCandidates.length && !show; qzi++) {
        var qMz = qMzCandidates[qzi];
        try {
          var mzSearch = await fetch(
            'https://api.tvmaze.com/singlesearch/shows?q=' + encodeURIComponent(qMz),
            { headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' } }
          );
          if (mzSearch.ok) {
            var rawSearch = await mzSearch.json();
            if (rawSearch && rawSearch.id) {
              var extImdb = rawSearch.externals && rawSearch.externals.imdb;
              var nombreBuscado = mzNorm(qMz);
              var nombreEncontrado = mzNorm(rawSearch.name || '');
              var nameOk =
                nombreEncontrado === nombreBuscado ||
                (nombreEncontrado && nombreBuscado &&
                  (nombreEncontrado.indexOf(nombreBuscado) === 0 ||
                   nombreBuscado.indexOf(nombreEncontrado) === 0));
              // Si el lookup por imdb falló, aceptar match de nombre aunque el imdb difiera
              // (fuentes a veces traen imdb_id de otra obra / temporada).
              var imdbOk =
                !imdb ||
                !extImdb ||
                String(extImdb) === String(imdb) ||
                imdbLookupFailed;
              if (nameOk && imdbOk) show = rawSearch;
            }
          }
        } catch (_) {}
      }
      // Último fallback: /search/shows
      if (!show && qMzCandidates.length) {
        try {
          var qMz = qMzCandidates[0];
          var mzSearchList = await fetch(
            'https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(qMz),
            { headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' } }
          );
          if (mzSearchList.ok) {
            var rawList = await mzSearchList.json();
            if (Array.isArray(rawList)) {
              var yearHintMz = String(detalle.year || '').match(/(19|20)\d{2}/);
              yearHintMz = yearHintMz ? yearHintMz[0] : null;
              var qNormMz = mzNorm(qMz);
              var bestMz = null;
              var bestMzScore = -1;
              for (var mzI = 0; mzI < rawList.length; mzI++) {
                var candidate = rawList[mzI] && rawList[mzI].show;
                if (!candidate || !candidate.id) continue;
                var candidateName = mzNorm(candidate.name || '');
                var candidateImdb = candidate.externals && candidate.externals.imdb;
                var candidateYear = String(candidate.premiered || '').slice(0, 4);
                var sc = 0;
                if (candidateName === qNormMz) sc += 100;
                else if (candidateName.indexOf(qNormMz) === 0 || qNormMz.indexOf(candidateName) === 0) sc += 70;
                else {
                  var tq = qNormMz.split(' ').filter(function (w) { return w.length > 2; });
                  var hit = 0;
                  for (var ti = 0; ti < tq.length; ti++) if (candidateName.indexOf(tq[ti]) !== -1) hit++;
                  if (hit) sc += hit * 20;
                }
                if (imdb && candidateImdb && String(candidateImdb) === String(imdb)) sc += 50;
                // No penalizar imdb distinto si el lookup por imdb falló
                if (imdb && candidateImdb && String(candidateImdb) !== String(imdb) && !imdbLookupFailed) sc -= 30;
                if (yearHintMz && candidateYear && candidateYear === yearHintMz) sc += 15;
                if (sc > bestMzScore) {
                  bestMzScore = sc;
                  bestMz = candidate;
                }
              }
              if (bestMz && bestMzScore >= 60) show = bestMz;
            }
          }
        } catch (_) {}
      }
      if (show && show.id) {
        var mzEps = await fetch(
          'https://api.tvmaze.com/shows/' + show.id + '/episodes',
          { headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' } }
        );
        if (mzEps.ok) {
          var epsList = await mzEps.json();
          if (Array.isArray(epsList)) {
            for (var mi = 0; mi < epsList.length; mi++) {
              var me = epsList[mi];
              if (!me) continue;
              var ms = Number(me.season) || 0;
              var mn = Number(me.number) || 0;
              var mStill =
                (me.image && (me.image.medium || me.image.original)) || null;
              putEp(ms, mn, me.name, me.summary, mStill, false);
            }
          }
        }
      }
    } catch (_) {}

    // 2) Cinemeta videos (requiere IMDb; si solo hay TMDB ID, se omite)
    if (imdb && /^tt\d+$/i.test(imdb)) try {
      var url =
        'https://v3-cinemeta.strem.io/meta/series/' + encodeURIComponent(imdb) + '.json';
      var res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' }
      });
      if (res.ok) {
        var data = await res.json();
        var meta = (data && data.meta) || data || {};
        var videos = meta.videos || [];
        for (var i = 0; i < videos.length; i++) {
          var v = videos[i];
          if (!v) continue;
          var s = Number(v.season) || 0;
          var e = Number(v.episode != null ? v.episode : v.number) || 0;
          var th = v.thumbnail || v.thumb || null;
          var tit = v.title || v.name || null;
          var ov = v.overview || v.description || null;
          if (tit && /^s\d+e\d+/i.test(String(tit))) {
            var mTit = String(tit).match(/^s\d+e\d+\s*[-–:]\s*(.+)$/i);
            if (mTit) tit = mTit[1].trim();
          }
          putEp(s, e, tit, ov, th, false);
        }
      }
    } catch (_) {}

    // 3) TMDB es-MX si hay key (prioridad de texto)
    try {
      var tmdbKey =
        typeof __TMDB_KEY__ !== 'undefined' && __TMDB_KEY__ ? __TMDB_KEY__ : null;
      var tmdbId = tmdbIdDirecto;
      if (tmdbKey) {
        if (!tmdbId && imdb) {
          var findUrl =
            'https://api.themoviedb.org/3/find/' +
            encodeURIComponent(imdb) +
            '?api_key=' +
            encodeURIComponent(tmdbKey) +
            '&external_source=imdb_id';
          var fRes = await fetch(findUrl, { headers: { Accept: 'application/json' } });
          if (fRes.ok) {
            var fData = await fRes.json();
            var tvHits = (fData && fData.tv_results) || [];
            if (tvHits.length) tmdbId = tvHits[0].id;
          }
        }
        // Si no hay IMDb ni tmdb_id, buscar la serie directamente por título.
        // Exigir coincidencia normalizada del nombre para evitar episodios de otra serie.
        if (!tmdbId) {
          var tituloTmdbBuscar = String(detalle.titulo || detalle.title || detalle.nombre || '').replace(/\(\d{4}\)/g, '').replace(/\s+/g, ' ').trim();
          // Quitar "2nd Season" / Temporada N del query (estilo Kinox) para encontrar la serie base
          try {
            if (typeof cleanAnimeTitle === 'function') {
              var tClean = cleanAnimeTitle(tituloTmdbBuscar);
              if (tClean && tClean.length >= 2) tituloTmdbBuscar = tClean;
            } else {
              tituloTmdbBuscar = tituloTmdbBuscar
                .replace(/\s*(2nd|3rd|4th|5th)\s*season.*$/i, '')
                .replace(/\s*season\s*\d+.*$/i, '')
                .replace(/\s*temporada\s*\d+.*$/i, '')
                .replace(/\s+\b(II|III|IV)\b\s*$/i, '')
                .trim();
            }
          } catch (eClean) {}
          // También probar slug legible: black-clover-2nd-season → black clover
          if (detalle.slug) {
            try {
              var slugAsTitle = String(detalle.slug).replace(/-/g, ' ')
                .replace(/\s*(2nd|3rd|4th)\s*season.*$/i, '')
                .replace(/\s*season\s*\d+.*$/i, '')
                .trim();
              if (slugAsTitle && slugAsTitle.length > tituloTmdbBuscar.length) {
                /* keep shorter cleaned title */
              }
            } catch (eSl) {}
          }
          if (tituloTmdbBuscar) {
            try {
              var searchTvUrl = 'https://api.themoviedb.org/3/search/tv?api_key=' +
                encodeURIComponent(tmdbKey) + '&language=es-MX&query=' + encodeURIComponent(tituloTmdbBuscar);
              var searchTvRes = await fetch(searchTvUrl, { headers: { Accept: 'application/json' } });
              if (searchTvRes.ok) {
                var searchTvData = await searchTvRes.json();
                var searchTvResults = (searchTvData && searchTvData.results) || [];
                function normTituloTmdb(v) {
                  return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
                }
                var tituloNormTmdb = normTituloTmdb(tituloTmdbBuscar);
                var yearTmdbBuscar = String(detalle.year || '').match(/(19|20)\d{2}/);
                yearTmdbBuscar = yearTmdbBuscar ? yearTmdbBuscar[0] : null;
                for (var st = 0; st < searchTvResults.length; st++) {
                  var tvCandidate = searchTvResults[st];
                  if (!tvCandidate || !tvCandidate.id) continue;
                  var namesCandidate = [tvCandidate.name, tvCandidate.original_name];
                  var nameOk = namesCandidate.some(function (n) { return normTituloTmdb(n) === tituloNormTmdb; });
                  // Match parcial: "black clover 2nd season" → "black clover"
                  if (!nameOk) {
                    nameOk = namesCandidate.some(function (n) {
                      var nn = normTituloTmdb(n);
                      return nn && tituloNormTmdb && (nn.indexOf(tituloNormTmdb) === 0 || tituloNormTmdb.indexOf(nn) === 0);
                    });
                  }
                  var yearCandidate = String(tvCandidate.first_air_date || '').slice(0, 4);
                  var yearOk = !yearTmdbBuscar || !yearCandidate || yearCandidate === yearTmdbBuscar;
                  if (nameOk && yearOk) { tmdbId = tvCandidate.id; break; }
                }
                // Si no hubo match exacto/parcial+año, tomar el primer resultado con tokens en común
                if (!tmdbId && searchTvResults.length) {
                  var tokensQ = tituloNormTmdb.split(' ').filter(function (w) { return w.length > 2; });
                  for (var st2 = 0; st2 < searchTvResults.length; st2++) {
                    var c2 = searchTvResults[st2];
                    if (!c2 || !c2.id) continue;
                    var n2 = normTituloTmdb(c2.name || c2.original_name || '');
                    var hit = 0;
                    for (var tq = 0; tq < tokensQ.length; tq++) {
                      if (n2.indexOf(tokensQ[tq]) !== -1) hit++;
                    }
                    if (tokensQ.length && hit >= Math.min(2, tokensQ.length)) {
                      tmdbId = c2.id;
                      break;
                    }
                  }
                }
              }
            } catch (_) {}
          }
        }
        if (tmdbId) {
          detalle.tmdb_id = tmdbId;
          var seasonNums = [];
          for (var ti = 0; ti < temps.length; ti++) {
            var sn0 = Number(temps[ti].temporada || temps[ti].season || 1) || 1;
            if (seasonNums.indexOf(sn0) === -1) seasonNums.push(sn0);
          }
          if (seasonNums.length > 30) seasonNums = seasonNums.slice(0, 30);
          await Promise.all(
            seasonNums.map(function (sn) {
              var su =
                'https://api.themoviedb.org/3/tv/' +
                encodeURIComponent(tmdbId) +
                '/season/' +
                encodeURIComponent(sn) +
                '?api_key=' +
                encodeURIComponent(tmdbKey) +
                '&language=es-MX';
              // es-MX primero (overview/títulos ES); en-US como respaldo de título real
              // cuando TMDB ES solo trae "Episodio N".
              var suEs = su;
              var suEn =
                'https://api.themoviedb.org/3/tv/' +
                encodeURIComponent(tmdbId) +
                '/season/' +
                encodeURIComponent(sn) +
                '?api_key=' +
                encodeURIComponent(tmdbKey) +
                '&language=en-US';
              return Promise.all([
                fetch(suEs, { headers: { Accept: 'application/json' } })
                  .then(function (r) { return r.ok ? r.json() : null; })
                  .catch(function () { return null; }),
                fetch(suEn, { headers: { Accept: 'application/json' } })
                  .then(function (r) { return r.ok ? r.json() : null; })
                  .catch(function () { return null; })
              ]).then(function (pair) {
                var sj = pair[0];
                var sjEn = pair[1];
                var byNumEn = Object.create(null);
                if (sjEn && Array.isArray(sjEn.episodes)) {
                  for (var eei = 0; eei < sjEn.episodes.length; eei++) {
                    var tee = sjEn.episodes[eei];
                    if (!tee) continue;
                    byNumEn[Number(tee.episode_number) || 0] = tee;
                  }
                }
                if (!sj || !Array.isArray(sj.episodes)) {
                  // Solo EN disponible
                  if (sjEn && Array.isArray(sjEn.episodes)) {
                    for (var ei2 = 0; ei2 < sjEn.episodes.length; ei2++) {
                      var te2 = sjEn.episodes[ei2];
                      if (!te2) continue;
                      var en2 = Number(te2.episode_number) || 0;
                      var still2 = te2.still_path
                        ? 'https://image.tmdb.org/t/p/w300' + te2.still_path
                        : null;
                      putEp(sn, en2, te2.name, te2.overview, still2, true);
                    }
                  }
                  return;
                }
                for (var ei = 0; ei < sj.episodes.length; ei++) {
                  var te = sj.episodes[ei];
                  if (!te) continue;
                  var en = Number(te.episode_number) || 0;
                  var still = te.still_path
                    ? 'https://image.tmdb.org/t/p/w300' + te.still_path
                    : null;
                  var nameEs = te.name || null;
                  var nameEn = (byNumEn[en] && byNumEn[en].name) || null;
                  // Preferir título ES real; si es genérico usar EN
                  var nameFinal = nameEs;
                  if (!nameFinal || esTituloEpisodioGenerico(nameFinal, sn, en)) {
                    if (nameEn && !esTituloEpisodioGenerico(nameEn, sn, en)) nameFinal = nameEn;
                  }
                  var ovFinal = te.overview || (byNumEn[en] && byNumEn[en].overview) || null;
                  putEp(sn, en, nameFinal, ovFinal, still, true);
                }
              })
                .catch(function () {});
            })
          );
        }
      }
    } catch (_) {}

    // 4) Aplicar (titulo + overview; no tocar back_img si ya existe)
    for (var t = 0; t < temps.length; t++) {
      // Hackstore entrega `episodios` como un NÚMERO (cantidad) y `lista`
      // como el arreglo real. No usar `episodios || lista`: el número 8 es
      // truthy y provoca que se salten todos los capítulos de esa temporada.
      var lista = Array.isArray(temps[t].lista)
        ? temps[t].lista
        : Array.isArray(temps[t].episodios)
          ? temps[t].episodios
          : Array.isArray(temps[t].capitulos)
            ? temps[t].capitulos
            : [];
      if (!lista.length) continue;
      var sn = Number(temps[t].temporada || temps[t].season || 1) || 1;
      for (var j = 0; j < lista.length; j++) {
        var ep = lista[j];
        if (!ep) continue;
        var en =
          Number(ep.episodio || ep.episode || ep.episode_number || ep.number) ||
          0;
        var info = map[sn + 'x' + en] || null;
        if (!info) continue;

        var curTit = ep.titulo || ep.name || ep.nombre || ep.title || '';
        // Falta título real: vacío o genérico ("Episodio 1", "T1 E1", …)
        var needsTitle =
          !curTit ||
          esTituloEpisodioGenerico(curTit, sn, en) ||
          /^episodio\s*\d+$/i.test(String(curTit).trim()) ||
          /^episode\s*\d+$/i.test(String(curTit).trim()) ||
          /^\d+$/.test(String(curTit).trim());
        if (needsTitle && info.title && !esTituloEpisodioGenerico(info.title, sn, en)) {
          ep.titulo = info.title;
          ep.nombre = info.title;
          ep.title = info.title;
          ep.name = info.title;
        } else if (needsTitle) {
          // Sin título real de meta: no inventar "Episodio N" (Kinox/MovieZone lo ocultan).
          delete ep.titulo;
          delete ep.nombre;
          delete ep.title;
          delete ep.name;
          delete ep.titulo_episodio;
        }

        // Priorizar la sinopsis obtenida de TMDB/TVMaze; si no hay,
        // conservar la que ya entregó Hackstore en descripcion/sinopsis.
        var overviewFuente = ep.overview || ep.descripcion || ep.sinopsis || ep.sipnosis || ep.description || null;
        if (info.overview) ep.overview = info.overview;
        else if ((!ep.overview || !String(ep.overview).trim()) && overviewFuente) ep.overview = overviewFuente;
        if (ep.overview) ep.overview = String(ep.overview).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        // El formateador final ya expone solo overview; retirar alias duplicados.
        if (ep.descripcion) delete ep.descripcion;
        if (ep.sinopsis) delete ep.sinopsis;
        if (ep.sipnosis) delete ep.sipnosis;
        if (ep.description) delete ep.description;

        // back_img: solo si falta
        if (!ep.back_img) {
          if (info.still) {
            ep.back_img = info.still;
          } else if (en && imdb) {
            ep.back_img =
              'https://episodes.metahub.space/' +
              imdb +
              '/' +
              sn +
              '/' +
              en +
              '/w780.jpg';
          }
        }
      }
    }

    return detalle;
  } catch (e) {
    return detalle;
  }
}


async function scrapearPelisplus(pageUrl, opts) {
  opts = opts || {};
  var siteBase = (String(pageUrl).match(/^(https?:\/\/[^\/]+)/) || [null, PELISPLUS_BASE])[1] || PELISPLUS_BASE;
  var maxCaps = opts.maxCaps || 5;
  var incluirPlayers = !!opts.players;
  var seasonOnly = opts.season ? parseInt(opts.season, 10) : null;
  var episodeOnly = opts.episode ? parseInt(opts.episode, 10) : null;

  var workerOrigin = '';
  try {
    if (opts.requestUrl) workerOrigin = new URL(opts.requestUrl).origin;
  } catch (e) { /* ignore */ }

  // Si piden season+episode sobre URL de serie, construir URL del capítulo
  var esSerieRoot = (/\/serie\//i.test(pageUrl) || /\/anime\//i.test(pageUrl)) &&
    !/\/temporada\/\d+\/capitulo\/\d+/i.test(pageUrl) &&
    !/\/episodio\/\d+\/\d+/i.test(pageUrl);
  if (esSerieRoot && seasonOnly && episodeOnly) {
    var slugM = pageUrl.match(/\/(?:serie|anime)\/([^\/\?]+)/i);
    var tipoPath = /\/anime\//i.test(pageUrl) ? 'anime' : 'serie';
    if (slugM) {
      // .bz usa /episodio/S/E (JSON); .la/.to usan /temporada/S/capitulo/E
      if (/pelisplushd\.bz/i.test(siteBase) || /pelisplushd\.bz/i.test(pageUrl)) {
        pageUrl = siteBase + '/' + tipoPath + '/' + slugM[1] +
          '/episodio/' + seasonOnly + '/' + episodeOnly;
      } else {
        pageUrl = siteBase + '/' + tipoPath + '/' + slugM[1] +
          '/temporada/' + seasonOnly + '/capitulo/' + episodeOnly + '/';
      }
    }
  }

  siteBase = (pageUrl.match(/^(https?:\/\/[^\/]+)/) || [null, PELISPLUS_BASE])[1] || PELISPLUS_BASE;

  function pageLooksBad(status, body) {
    if (!status || status >= 400) return true;
    if (!body || body.length < 400) return true;
    if (/404\s*Not\s*found/i.test(body) || /<title>[^<]*404/i.test(body)) return true;
    if (/Just a moment/i.test(body) && body.length < 8000) return true;
    return false;
  }

  async function fetchPelisHtml(url) {
    var base = (String(url).match(/^(https?:\/\/[^\/]+)/) || [null, siteBase])[1] || siteBase;
    var r = await fetch(url, {
      headers: Object.assign({}, HEADERS, {
        'Referer': base + '/',
        'User-Agent': HEADERS['User-Agent'] || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }),
      redirect: 'follow'
    });
    var body = '';
    try { body = await r.text(); } catch (eT) { body = ''; }
    return { res: r, html: body, url: url, base: base };
  }

  // Probar URL pedida + variantes (slash, anime↔serie, .la→.bz)
  var tryUrls = [];
  function pushUrl(u) {
    if (!u) return;
    u = String(u).trim();
    if (tryUrls.indexOf(u) === -1) tryUrls.push(u);
  }
  pushUrl(pageUrl);
  pushUrl(pageUrl.replace(/\/$/, ''));
  pushUrl(pageUrl.replace(/\/?$/, '/'));
  if (/\/anime\//i.test(pageUrl)) {
    pushUrl(pageUrl.replace(/\/anime\//i, '/serie/'));
    pushUrl(pageUrl.replace(/\/anime\//i, '/serie/').replace(/\/?$/, ''));
  } else if (/\/serie\//i.test(pageUrl) && !/\/temporada\//i.test(pageUrl)) {
    pushUrl(pageUrl.replace(/\/serie\//i, '/anime/'));
    pushUrl(pageUrl.replace(/\/serie\//i, '/anime/').replace(/\/?$/, ''));
  }
  // Si no es .bz, añadir espejo .bz
  if (String(siteBase).indexOf('pelisplushd.bz') === -1) {
    for (var ti = 0, n0 = tryUrls.length; ti < n0; ti++) {
      pushUrl(tryUrls[ti].replace(/^https?:\/\/[^\/]+/i, PELISPLUS_BZ_BASE));
    }
  }

  var res = null;
  var html = '';
  var lastStatus = 0;
  for (var ui = 0; ui < tryUrls.length; ui++) {
    try {
      var got = await fetchPelisHtml(tryUrls[ui]);
      lastStatus = got.res && got.res.status ? got.res.status : 0;
      if (!pageLooksBad(lastStatus, got.html)) {
        pageUrl = got.url;
        siteBase = got.base;
        html = got.html;
        res = got.res;
        break;
      }
    } catch (eFetch) {
      lastStatus = 0;
    }
  }
  if (!html) throw new Error('HTTP ' + (lastStatus || (res && res.status) || 404));

  var esSerie = /\/serie\//i.test(pageUrl) || /\/anime\//i.test(pageUrl);
  var esCapitulo = /\/temporada\/\d+\/capitulo\/\d+/i.test(pageUrl) ||
    /\/episodio\/\d+\/\d+/i.test(pageUrl);

  var metas = extraerMetas(html);
  var titulo = metas.titulo;
  // Título original: "@ The Brink of War" / "@ Amor es amor"
  var tituloOriginal = null;
  var htmlSinCss = html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '');

  // Debajo del h1: "@ Mutiny" / "@ Amor es amor" (puede haber saltos de línea)
  var originalMatch =
    htmlSinCss.match(/<h1[^>]*>[\s\S]*?<\/h1>\s*@\s*([\s\S]*?)(?=\s*Ver\s+Pel[ií]cula|\s*Ver\s+Serie|\s*Ver\s+Anime|<)/i) ||
    htmlSinCss.match(/(?:^|>|\s)@\s*([A-Za-zÁÉÍÓÚáéíóúÜüñÑ0-9][^<\r\n]{0,120})/i);

  if (originalMatch) {
    var candidato = originalMatch[1]
      .replace(/\s+/g, ' ')
      .replace(/\s*Ver\s+.*$/i, '')
      .trim();
    if (
      candidato.length >= 2 &&
      !/^media\b/i.test(candidato) &&
      !/^font-face\b/i.test(candidato) &&
      !/^keyframes\b/i.test(candidato)
    ) {
      tituloOriginal = limpiarTitulo(candidato);
    }
  }

  titulo = limpiarTitulo(titulo || '');
  if (tituloOriginal) tituloOriginal = limpiarTitulo(tituloOriginal);
  if (!tituloOriginal && titulo) {
    tituloOriginal = titulo;
  }
  var portada = metas.portada;
  var descripcion = metas.descripcion;
  var yearMeta = metas.year || null;
  var generosMeta = metas.generos || [];
  var generoMeta = metas.genero || null;
  var actoresMeta = metas.actores || [];

  // Serie raíz → listar capítulos (nombres por episodio en .bz)
  if (esSerie && !esCapitulo) {
    var caps = [];
    var reCap = /href=["']((?:https?:\/\/[^"']+)?\/(?:serie|anime)\/[^"']+\/temporada\/(\d+)\/capitulo\/(\d+)\/?)["'][^>]*>([\s\S]*?)(?=<\/a>)/gi;
    var cm;
    var seen = {};
    while ((cm = reCap.exec(html)) !== null) {
      var href = cm[1];
      if (href.indexOf('http') !== 0) href = siteBase + (href.charAt(0) === '/' ? href : '/' + href);
      // No redirigir .bz → .la/.to
      if (/pelisplushd\.bz/i.test(siteBase)) {
        href = href.replace(/https?:\/\/(?:www\.)?pelisplushd\.(?:la|to)/i, PELISPLUS_BZ_BASE);
      }
      href = href.replace(/\/$/, '') + '/';
      var key = cm[2] + 'x' + cm[3];
      if (seen[key]) continue;
      seen[key] = true;

      var epSeason = parseInt(cm[2], 10);
      var epNum = parseInt(cm[3], 10);
      var epLink = href;
      if (workerOrigin) {
        var sidEp = /pelisplushd\.bz/i.test(siteBase) ? '9' : '3';
        var tipoPathEp = /\/anime\//i.test(pageUrl) ? 'anime' : 'serie';
        var slugEp = (pageUrl.match(/\/(?:serie|anime)\/([^\/\?]+)/i) || [])[1] || '';
        if (slugEp) {
          epLink = workerOrigin + '/' + sidEp + '/' + tipoPathEp + '/' + slugEp + '/' + epSeason + '/' + epNum;
        } else {
          epLink = workerOrigin + '/?url=' + encodeURIComponent(pageUrl) +
            '&season=' + epSeason + '&episode=' + epNum;
        }
      }

      // Nombre del episodio: "T1 - E1: Título" o texto del enlace
      var inner = cm[4] || '';
      var epNombre = null;
      var nm = inner.match(/T\s*\d+\s*-\s*E\s*\d+\s*:\s*([^<\n]+)/i)
        || inner.match(/E(?:pisodio)?\s*\d+\s*[:\-]\s*([^<\n]+)/i)
        || inner.match(/>([^<]{3,120})</);
      if (nm) {
        epNombre = limpiarTitulo(String(nm[1] || '').replace(/\s+/g, ' ').trim());
        if (epNombre && /^T\d+\s*-\s*E\d+/i.test(epNombre)) {
          var nm2 = epNombre.match(/T\s*\d+\s*-\s*E\s*\d+\s*:\s*(.+)/i);
          if (nm2) epNombre = limpiarTitulo(nm2[1]);
        }
      }
      if (!epNombre) {
        var around = html.slice(cm.index, Math.min(html.length, cm.index + 280));
        var nm3 = around.match(/T\s*\d+\s*-\s*E\s*\d+\s*:\s*([^<\n]+)/i);
        if (nm3) epNombre = limpiarTitulo(nm3[1].replace(/\s+/g, ' ').trim());
      }

      // Imagen del episodio (TMDB w342 en .bz, o cualquier img del enlace)
      var epBack = null;
      var imgM =
        inner.match(/src=["'](https?:\/\/image\.tmdb\.org[^"']+)["']/i) ||
        inner.match(/data-src=["'](https?:\/\/image\.tmdb\.org[^"']+)["']/i) ||
        inner.match(/src=["'](https?:\/\/[^"']+\/(?:w\d+|original)\/[^"']+\.(?:jpg|jpeg|webp|png)[^"']*)["']/i) ||
        inner.match(/src=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|webp|png)[^"']*)["']/i);
      if (imgM) epBack = imgM[1];
      if (!epBack) {
        var around = html.slice(Math.max(0, cm.index - 80), Math.min(html.length, cm.index + 400));
        var imgM2 =
          around.match(/src=["'](https?:\/\/image\.tmdb\.org[^"']+)["']/i) ||
          around.match(/data-src=["'](https?:\/\/image\.tmdb\.org[^"']+)["']/i);
        if (imgM2) epBack = imgM2[1];
      }
      // Preferir w342 si viene otra talla TMDB
      if (epBack && /image\.tmdb\.org\/t\/p\//i.test(epBack)) {
        epBack = epBack.replace(/\/t\/p\/w\d+\//i, '/t/p/w342/');
      }

      caps.push({
        temporada: epSeason,
        episodio: epNum,
        nombre: epNombre || null,
        titulo: epNombre || null,
        link: epLink,
        url: epLink,
        source_link: href,
        back_img: epBack || null,
        still: epBack || null,
        reproductor: null,
        embeds: [],
        reproductores: []
      });
    }

    // pelisplushd.bz: data-season / data-episode (sin href /temporada/X/capitulo/Y)
    if (!caps.length) {
      var reBzEp = /data-season=["'](\d+)["'][^>]*data-episode=["'](\d+)["'][^>]*>([\s\S]*?)(?=<\/a>)/gi;
      var bm;
      while ((bm = reBzEp.exec(html)) !== null) {
        var bzS = parseInt(bm[1], 10);
        var bzE = parseInt(bm[2], 10);
        var bzKey = bzS + 'x' + bzE;
        if (seen[bzKey]) continue;
        seen[bzKey] = true;
        var bzInner = bm[3] || '';
        var bzNombre = null;
        var bzNm = bzInner.match(/T\s*\d+\s*-\s*E\s*\d+\s*:\s*([^<\n]+)/i)
          || bzInner.match(/E(?:pisodio)?\s*\d+\s*[:\-]\s*([^<\n]+)/i);
        if (bzNm) bzNombre = limpiarTitulo(String(bzNm[1] || '').replace(/\s+/g, ' ').trim());
        var sidBz = /pelisplushd\.bz/i.test(siteBase) ? '9' : '3';
        var tipoBz = /\/anime\//i.test(pageUrl) ? 'anime' : 'serie';
        var slugBz = (pageUrl.match(/\/(?:serie|anime)\/([^\/\?]+)/i) || [])[1] || '';
        var srcBz = siteBase + '/' + tipoBz + '/' + slugBz + '/episodio/' + bzS + '/' + bzE;
        var linkBz = workerOrigin && slugBz
          ? (workerOrigin + '/' + sidBz + '/' + tipoBz + '/' + slugBz + '/' + bzS + '/' + bzE)
          : srcBz;
        caps.push({
          temporada: bzS,
          episodio: bzE,
          nombre: bzNombre || ('Episodio ' + bzE),
          titulo: bzNombre || ('Episodio ' + bzE),
          link: linkBz,
          url: linkBz,
          source_link: srcBz,
          back_img: null,
          still: null,
          reproductor: null,
          embeds: [],
          reproductores: []
        });
      }
      if (!caps.length) {
        var reBzEp2 = /data-episode=["'](\d+)["'][^>]*data-season=["'](\d+)["']/gi;
        while ((bm = reBzEp2.exec(html)) !== null) {
          var bzE2 = parseInt(bm[1], 10);
          var bzS2 = parseInt(bm[2], 10);
          var bzKey2 = bzS2 + 'x' + bzE2;
          if (seen[bzKey2]) continue;
          seen[bzKey2] = true;
          var sidBz2 = /pelisplushd\.bz/i.test(siteBase) ? '9' : '3';
          var tipoBz2 = /\/anime\//i.test(pageUrl) ? 'anime' : 'serie';
          var slugBz2 = (pageUrl.match(/\/(?:serie|anime)\/([^\/\?]+)/i) || [])[1] || '';
          var srcBz2 = siteBase + '/' + tipoBz2 + '/' + slugBz2 + '/episodio/' + bzS2 + '/' + bzE2;
          var linkBz2 = workerOrigin && slugBz2
            ? (workerOrigin + '/' + sidBz2 + '/' + tipoBz2 + '/' + slugBz2 + '/' + bzS2 + '/' + bzE2)
            : srcBz2;
          caps.push({
            temporada: bzS2,
            episodio: bzE2,
            nombre: 'Episodio ' + bzE2,
            titulo: 'Episodio ' + bzE2,
            link: linkBz2,
            url: linkBz2,
            source_link: srcBz2,
            back_img: null,
            still: null,
            reproductor: null,
            embeds: [],
            reproductores: []
          });
        }
      }
    }

    // Filtrar por temporada si pidieron solo una
    if (seasonOnly) {
      caps = caps.filter(function (c) { return c.temporada === seasonOnly; });
    }

    var bySeason = {};
    for (var i = 0; i < caps.length; i++) {
      var s = caps[i].temporada;
      if (!bySeason[s]) bySeason[s] = [];
      bySeason[s].push(caps[i]);
    }

    var resolved = 0;
    if (incluirPlayers) {
      for (var j = 0; j < caps.length && resolved < maxCaps; j++) {
        try {
          var srcLink = caps[j].source_link || caps[j].link;
          var r2 = await fetch(srcLink, {
            headers: Object.assign({}, HEADERS, {
              'Referer': siteBase + '/',
              'Accept': 'application/json, text/html, */*'
            })
          });
          if (!r2.ok) continue;
          var h2 = await r2.text();
          var reps = [];
          if (/^\s*\{/.test(h2) && /"servers"\s*:/.test(h2)) {
            try {
              var j2 = JSON.parse(h2);
              var srv = (j2 && j2.data && j2.data.servers) ? j2.data.servers : [];
              for (var si = 0; si < srv.length; si++) {
                var su = srv[si] && (srv[si].url || srv[si].link || srv[si].src);
                if (!su) continue;
                reps.push({
                  url: su,
                  idioma: 'Desconocido',
                  servidor: (srv[si].name || extraerServidor(su)),
                  tipo: 'reproductor'
                });
              }
              if (!reps.length && j2 && j2.data && j2.data.html) {
                reps = extraerPlayurlsPelisplus(String(j2.data.html));
              }
            } catch (eJ) { /* ignore */ }
          }
          if (!reps.length) reps = extraerPlayurlsPelisplus(h2);
          if (typeof expandEmbed69InReproductores === 'function') {
            reps = await expandEmbed69InReproductores(reps);
          }
          caps[j].reproductores = reps;
          caps[j].embeds = reps.map(function (x) { return x.url; });
          caps[j].reproductor = reps[0] ? reps[0].url : null;
          resolved++;
        } catch (e) { /* ignore */ }
      }
    }

    var temporadas = Object.keys(bySeason).map(Number).sort(function (a, b) { return a - b; }).map(function (num) {
      return {
        temporada: num,
        total_episodios: bySeason[num].length,
        episodios: bySeason[num]
      };
    });

    return {
      success: true,
      fuente: /pelisplushd\.bz/i.test(siteBase) ? 'pelisplushd_bz' : 'pelisplushd',
      tipo: /\/anime\//i.test(pageUrl) ? 'Anime' : 'Serie',
      link: pageUrl,
      titulo: titulo,
      titulo_original: tituloOriginal,
      portada: portada,
      descripcion: descripcion,
      year: yearMeta,
      genero: generoMeta,
      generos: generosMeta,
      actores: actoresMeta,
      calificacion: metas.calificacion != null ? metas.calificacion : null,
      total_temporadas: temporadas.length,
      total_episodios: caps.length,
      total: resolved,
      embeds: [],
      reproductores: [],
      descargas: [],
      temporadas: temporadas,
      nota: incluirPlayers
        ? 'Players solo en los primeros ' + maxCaps + ' caps. Usa /3/serie/slug/T/E para un capítulo.'
        : 'Usa /3/serie/slug/T/E o url_video de cada episodio para obtener los players.'
    };
  }

  // Película o capítulo
  var reproductores = [];
  var jsonEpBz = null;
  if (/^\s*\{/.test(html) && /"success"\s*:/.test(html)) {
    try {
      jsonEpBz = JSON.parse(html);
      var srvBz = (jsonEpBz && jsonEpBz.data && jsonEpBz.data.servers) ? jsonEpBz.data.servers : [];
      for (var sbi = 0; sbi < srvBz.length; sbi++) {
        var sbu = srvBz[sbi] && (srvBz[sbi].url || srvBz[sbi].link || srvBz[sbi].src);
        if (!sbu) continue;
        reproductores.push({
          url: sbu,
          idioma: 'Desconocido',
          servidor: (srvBz[sbi].name || extraerServidor(sbu)),
          tipo: 'reproductor'
        });
      }
      if (!reproductores.length && jsonEpBz && jsonEpBz.data && jsonEpBz.data.html) {
        reproductores = extraerPlayurlsPelisplus(String(jsonEpBz.data.html));
      }
      if (jsonEpBz && jsonEpBz.data && jsonEpBz.data.serie) {
        var serJ = jsonEpBz.data.serie;
        if (!titulo && serJ.title) titulo = limpiarTitulo(serJ.title);
        if (!tituloOriginal && serJ.title_original) tituloOriginal = limpiarTitulo(serJ.title_original);
        if (!portada && serJ.image) portada = serJ.image;
      }
    } catch (eJsonBz) { /* ignore */ }
  }
  if (!reproductores.length) {
    reproductores = extraerPlayurlsPelisplus(html);
  }
  reproductores = await expandEmbed69InReproductores(reproductores);
  var descargas = extraerDescargas(html);

  // Nombre y sinopsis propios del episodio (.bz y .la)
  var tituloEpisodio = null;
  var h1Ep = htmlSinCss.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Ep) {
    var h1t = limpiarTitulo(h1Ep[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    var hm = h1t.match(/Episodio\s*\d+\s*[,:]\s*(.+)$/i)
      || h1t.match(/E\d+\s*[:\-]\s*(.+)$/i)
      || h1t.match(/Temporada\s*\d+\s*,\s*Episodio\s*\d+\s*[:\-]?\s*(.*)$/i);
    if (hm && hm[1] && hm[1].trim().length > 1) tituloEpisodio = limpiarTitulo(hm[1]);
    else if (/Episodio/i.test(h1t)) tituloEpisodio = h1t;
  }
  var sinopsisEp = metas.descripcion || null;
  if (sinopsisEp && /online gratis/i.test(sinopsisEp)) {
    // limpiar prefijo SEO
    sinopsisEp = sinopsisEp.replace(/^Ver\s+(?:el\s+)?(?:anime|serie|pel[ií]cula)\s+.+?online gratis\.\s*/i, '').trim();
  }
  if (jsonEpBz && jsonEpBz.data && jsonEpBz.data.episode) {
    var _epj = jsonEpBz.data.episode;
    if (_epj.title) tituloEpisodio = limpiarTitulo(_epj.title);
    if (_epj.description) sinopsisEp = _epj.description;
  }
  var capMatch = pageUrl.match(/\/temporada\/(\d+)\/capitulo\/(\d+)/i)
    || pageUrl.match(/\/episodio\/(\d+)\/(\d+)/i);
  if (!capMatch && jsonEpBz && jsonEpBz.data && jsonEpBz.data.episode) {
    var _epj2 = jsonEpBz.data.episode;
    if (_epj2.season != null && _epj2.episode != null) {
      capMatch = [null, String(_epj2.season), String(_epj2.episode)];
    }
  }
  
  var slugFromUrl = null;
  var sm = pageUrl.match(/\/(?:pelicula|serie|anime)\/([^\/\?#]+)/i);
  if (sm) slugFromUrl = decodeURIComponent(sm[1]).replace(/\/$/, '');
  
  // Imagen de episodio si aparece en la ficha del cap
  var backImgCap = null;
  try {
    var imgCap =
      html.match(/property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
      html.match(/src=["'](https?:\/\/image\.tmdb\.org[^"']+)["']/i);
    if (imgCap) {
      backImgCap = imgCap[1];
      if (/image\.tmdb\.org\/t\/p\//i.test(backImgCap)) {
        backImgCap = backImgCap.replace(/\/t\/p\/w\d+\//i, '/t/p/w342/');
      }
    }
  } catch (_) {}

  return {
    success: true,
    fuente: (/pelisplushd\.bz/i.test(siteBase) || /pelisplushd\.bz/i.test(pageUrl)) ? 'pelisplushd_bz' : 'pelisplushd',
    tipo: esCapitulo ? 'Capitulo' : (/\/anime\//i.test(pageUrl) ? 'Anime' : 'Pelicula'),
    link: pageUrl,
    slug: slugFromUrl,
    titulo: esCapitulo && tituloEpisodio ? tituloEpisodio : titulo,
    titulo_episodio: tituloEpisodio || null,
    titulo_serie: esCapitulo ? titulo : null,
    titulo_original: tituloOriginal,
    portada: portada,
    back_img: esCapitulo ? (backImgCap || null) : null,
    descripcion: (esCapitulo && sinopsisEp) ? sinopsisEp : descripcion,
    year: yearMeta,
    genero: generoMeta,
    generos: generosMeta,
    actores: actoresMeta,
    calificacion: metas.calificacion != null ? metas.calificacion : null,
    temporada: capMatch ? parseInt(capMatch[1], 10) : null,
    episodio: capMatch ? parseInt(capMatch[2], 10) : null,
    total: reproductores.length,
    embeds: reproductores.map(function (r) { return r.url; }),
    reproductores: reproductores,
    descargas: descargas
  };
}

// ======================================================
// HACKSTORE
// ======================================================
async function resolverPlayPhp(playUrl, referer) {
  if (playUrl.indexOf('http') !== 0) {
    playUrl = HACKSTORE_BASE + (playUrl.indexOf('/') === 0 ? playUrl : '/' + playUrl);
  }
  playUrl = playUrl.replace(/&amp;/g, '&');
  var pr = await fetch(playUrl, {
    headers: Object.assign({}, HEADERS, { 'Referer': referer || HACKSTORE_BASE + '/' }),
    redirect: 'follow'
  });
  var phtml = await pr.text();
  var ifr = phtml.match(/<(?:iframe|embed)[^>]+src=["']([^"']+)["']/i);
  if (ifr && ifr[1] && esReproductorValido(ifr[1])) return ifr[1];
  var urls = phtml.match(/https?:\/\/[^\s"'<>]+/gi) || [];
  for (var u = 0; u < urls.length; u++) {
    if (esReproductorValido(urls[u])) return urls[u];
  }
  return null;
}




// ======================================================
// ANIMEAV1 (https://animeav1.com) — SvelteKit __data.json
// source_id = 4
// ======================================================

async function fetchAnimeAv1Data(pathAndQuery) {
  var p = String(pathAndQuery || '');
  if (p.charAt(0) !== '/') p = '/' + p;
  var url = ANIMEAV1_BASE + p;
  if (url.indexOf('__data.json') === -1) {
    // /catalogo/__data.json?search=x  vs  /media/slug/1/__data.json
    if (url.indexOf('?') !== -1) {
      url = url.replace('?', '/__data.json?');
      url = url.replace('/__data.json/__data.json', '/__data.json');
    } else {
      if (url.charAt(url.length - 1) === '/') url = url.slice(0, -1);
      url += '/__data.json';
    }
  }
  var res = await fetch(url, {
    headers: {
      'User-Agent': HEADERS['User-Agent'],
      'Accept': 'application/json',
      'Referer': ANIMEAV1_BASE + '/'
    },
    redirect: 'follow'
  });
  if (!res.ok) throw new Error('AnimeAV1 HTTP ' + res.status + ' en ' + url);
  return await res.json();
}

/** Decodifica el formato SvelteKit nodes[].data (referencias por índice) */
function decodeSvelteKitData(payload) {
  var nodes = (payload && payload.nodes) || [];
  var arr = null;
  for (var i = 0; i < nodes.length; i++) {
    var n = nodes[i];
    if (n && n.data && Array.isArray(n.data) && n.data.length > 2) {
      arr = n.data;
      break;
    }
  }
  if (!arr) return null;
  var memo = {};
  function resolve(idx, stack) {
    stack = stack || {};
    if (typeof idx !== 'number') return idx;
    if (stack[idx]) return null;
    if (memo[idx] !== undefined) return memo[idx];
    if (idx < 0 || idx >= arr.length) return null;
    stack[idx] = true;
    var val = arr[idx];
    if (val === null || typeof val === 'boolean' || typeof val === 'string' || typeof val === 'number') {
      memo[idx] = val;
      delete stack[idx];
      return val;
    }
    if (Array.isArray(val)) {
      var outA = [];
      for (var j = 0; j < val.length; j++) {
        outA.push(typeof val[j] === 'number' ? resolve(val[j], stack) : val[j]);
      }
      memo[idx] = outA;
      delete stack[idx];
      return outA;
    }
    if (typeof val === 'object') {
      var outO = {};
      var keys = Object.keys(val);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        var v = val[key];
        outO[key] = typeof v === 'number' ? resolve(v, stack) : v;
      }
      memo[idx] = outO;
      delete stack[idx];
      return outO;
    }
    memo[idx] = val;
    delete stack[idx];
    return val;
  }
  var root = arr[0];
  if (!root || typeof root !== 'object') return null;
  var result = {};
  var rkeys = Object.keys(root);
  for (var r = 0; r < rkeys.length; r++) {
    var rk = rkeys[r];
    var rv = root[rk];
    result[rk] = typeof rv === 'number' ? resolve(rv) : rv;
  }
  return result;
}

/** Poster desde Jikan/MAL por malId (animeav1 a menudo no trae poster en JSON) */
async function fetchPosterMal(malId) {
  if (!malId) return null;
  try {
    var url = 'https://api.jikan.moe/v4/anime/' + encodeURIComponent(String(malId));
    var res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': HEADERS['User-Agent'] }
    });
    if (!res.ok) return null;
    var data = await res.json();
    var img = data && data.data && data.data.images;
    if (!img) return null;
    var jpg = img.jpg || {};
    var webp = img.webp || {};
    return jpg.large_image_url || jpg.image_url || webp.large_image_url || webp.image_url || null;
  } catch (e) {
    return null;
  }
}

function animeAv1Poster(slug, malId) {
  // Path MAL directo no es fiable (necesita folder id); usar fetchPosterMal async
  return null;
}

function normalizarIdiomaLabel(lang) {
  var L = String(lang || '').toUpperCase().trim();
  if (!L) return 'Desconocido';
  if (L === 'SUB' || L === 'SOFTSUB' || L === 'SUBS' || /SUBTIT/.test(L)) return 'Subtitulado';
  if (L === 'LAT' || L === 'LATINO' || L === 'DUB' || L === 'DUBLADO' || L === 'ESP' || L === 'ES' ||
      L === 'AUDIO LATINO' || L === 'CAST' || L === 'CASTELLANO' || /LATIN/.test(L) || /ESPA/.test(L)) {
    return 'Latino';
  }
  if (L === 'ENG' || L === 'EN' || L === 'VOSE') return 'Inglés';
  return lang;
}

/**
 * Número de temporada desde título o slug.
 * "One Punch Man 3" → 3
 * "One Punch Man 2nd Season Specials" → 2
 * slug one-punch-man-season-2 / -2nd-season / -s2 → 2
 * Si no se detecta → 1
 */
function extraerNumeroTemporada(titulo, slug) {
  var t = String(titulo || '');
  var s = String(slug || '').toLowerCase();

  // Slug: -season-N, -temporada-N, -Nth-season, -sN, -part-N
  var ms = s.match(/(?:^|-)(?:season|temporada|part|parte)-(\d+)(?:-|$)/i)
    || s.match(/(?:^|-)(\d+)(?:st|nd|rd|th)-season(?:-|$)/i)
    || s.match(/(?:^|-)s(\d+)(?:-|$)/i);
  if (ms) {
    var nS = parseInt(ms[1], 10);
    if (nS >= 1 && nS <= 50) return nS;
  }
  // Slug termina en -N (one-punch-man-3) — solo si N es 2–20 y no parece año
  var me = s.match(/-(\d{1,2})$/);
  if (me) {
    var nE = parseInt(me[1], 10);
    if (nE >= 2 && nE <= 20) return nE;
  }

  // Título: "2nd Season", "Season 2", "Temporada 2", "2ª temporada"
  var mt = t.match(/(\d+)(?:st|nd|rd|th)\s*season/i)
    || t.match(/(?:season|temporada|parte?)\s*(\d+)/i)
    || t.match(/(\d+)\s*ª\s*temporada/i);
  if (mt) {
    var nT = parseInt(mt[1], 10);
    if (nT >= 1 && nT <= 50) return nT;
  }
  // Título: "One Punch Man 3" / "One Punch Man III" al final (no año 4 dígitos)
  var mt2 = t.match(/\s+(\d{1,2})\s*(?:$|[:\-–—]|special|ova|ona|movie|film|especial)/i);
  if (mt2) {
    var n2 = parseInt(mt2[1], 10);
    if (n2 >= 2 && n2 <= 20) return n2;
  }

  return 1;
}

/**
 * Formato anime: TV / OVA / ONA / Especial / Pelicula
 */
function detectarFormatoAnime(titulo, category, slug) {
  var blob = [titulo, category, slug].map(function (x) { return String(x || ''); }).join(' ');
  // OVA / ONA primero (más específicos)
  if (/\bovas?\b|\bova\b/i.test(blob)) return 'OVA';
  if (/\bonas?\b|\bona\b/i.test(blob)) return 'ONA';
  // Especiales: special, especial, episode 0, ep 0
  if (/specials?|especiales?|tv\s*special/i.test(blob)) return 'Especial';
  if (/episode[\s_-]*0\b|episodio[\s_-]*0\b|\bep[\s_-]*0\b/i.test(blob)) return 'Especial';
  // Película / film
  if (/movie|pel[ií]cula|\bfilm\b/i.test(blob)) return 'Pelicula';
  return 'TV';
}

/** tipo API: Pelicula | Anime | OVA | ONA | Especial (no dejar OVA como "Anime") */
function tipoDesdeFormatoAnime(formato) {
  var f = String(formato || 'TV').trim();
  if (/^pel[ií]cula$/i.test(f) || /^movie$/i.test(f) || /^film$/i.test(f)) return 'Pelicula';
  if (/^ova$/i.test(f)) return 'OVA';
  if (/^ona$/i.test(f)) return 'ONA';
  if (/especial|special/i.test(f)) return 'Especial';
  if (/^tv$/i.test(f) || /^anime$/i.test(f)) return 'Anime';
  return 'Anime';
}

/** Serie/Anime/OVA/ONA/Especial → listado de caps; solo Pelicula es cine */
function esTipoConEpisodios(tipo) {
  var t = String(tipo || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return (
    t === 'serie' ||
    t === 'anime' ||
    t === 'ova' ||
    t === 'ona' ||
    t === 'especial' ||
    t === 'tv'
  );
}

/** Path URL: pelicula | serie | anime */
function tipoPathDesdeTipo(tipo) {
  var t = String(tipo || '');
  if (/pel[ií]cula|movie|film/i.test(t)) return 'pelicula';
  if (/^serie$/i.test(t) || /^dorama$/i.test(t)) return 'serie';
  return 'anime'; // Anime, OVA, ONA, Especial
}



/** ¿Texto parece español? */
function pareceEspanol(txt) {
  var s = String(txt || '');
  if (!s || s.length < 20) return false;
  if (/[áéíóúñü¿¡]/i.test(s)) return true;
  var esWords = (s.match(/\b(el|la|los|las|de|del|que|en|un|una|por|con|para|como|más|también|después|cuando|sobre|entre|hasta|desde|sin|este|esta|estos|sus|su|se|es|son|fue|ser|está|están)\b/gi) || []).length;
  var enWords = (s.match(/\b(the|and|with|from|after|when|his|her|their|this|that|was|were|are|is|for|into|about|which|who|whom)\b/gi) || []).length;
  return esWords >= 3 && esWords > enWords;
}

/** ¿Texto parece inglés? */
function pareceIngles(txt) {
  var s = String(txt || '');
  if (!s || s.length < 20) return false;
  if (/[áéíóúñü¿¡]/i.test(s)) return false;
  var enWords = (s.match(/\b(the|and|with|from|after|when|his|her|their|this|that|was|were|are|is|for|into|about|which)\b/gi) || []).length;
  return enWords >= 3;
}

/** Extrae año 19xx/20xx de título, slug o fecha */
function extraerYearFlexible(titulo, slug, fecha) {
  if (fecha) {
    var yf = String(fecha).match(/(19|20)\d{2}/);
    if (yf) return yf[0];
  }
  var t = String(titulo || '');
  var yt = t.match(/\b((?:19|20)\d{2})\b/);
  if (yt) return yt[1];
  var s = String(slug || '');
  var ys = s.match(/(?:^|-)((?:19|20)\d{2})(?:-|$)/);
  if (ys) return ys[1];
  return null;
}

function esIdiomaLatino(label) {
  return /latino|castellano|español|dub/i.test(String(label || ''));
}

function mapAnimeAv1Embeds(embedsObj) {
  var reproductores = [];
  var descargas = [];
  if (!embedsObj || typeof embedsObj !== 'object') return { reproductores: reproductores, descargas: descargas };
  var langs = Object.keys(embedsObj);
  // Orden preferido de claves: LAT/DUB antes que SUB
  langs.sort(function (a, b) {
    var ra = esIdiomaLatino(normalizarIdiomaLabel(a)) ? 0 : 1;
    var rb = esIdiomaLatino(normalizarIdiomaLabel(b)) ? 0 : 1;
    return ra - rb;
  });
  for (var i = 0; i < langs.length; i++) {
    var lang = langs[i];
    var list = embedsObj[lang];
    if (!Array.isArray(list)) continue;
    var idioma = normalizarIdiomaLabel(lang);
    for (var j = 0; j < list.length; j++) {
      var e = list[j];
      if (!e || !e.url) continue;
      var url = e.url;
      var server = e.server || extraerServidor(url);
      var isDl = /mega\.nz\/file|1fichier|mediafire|download/i.test(url) && !/embed/i.test(url);
      var row = {
        url: url,
        idioma: idioma,
        lang: lang,
        servidor: server,
        tipo: isDl ? 'descarga' : 'reproductor'
      };
      if (isDl) descargas.push(row);
      else if (
        esReproductorValido(url) ||
        /zilla-networks|uns\.bio|mp4upload|mega\.nz\/embed|yourupload|streamtape|vidhide|ryderjet|byse|n1mwq/i.test(url) ||
        /byse/i.test(String(e.server || e.name || e.provider || ''))
      ) {
        // Byse: server name "Byse" o URL tipo https://n1mwq.org/r7psn/... / byselapuix.com/e/...
        var isByse =
          /byse/i.test(String(e.server || e.name || e.provider || server || '')) ||
          /byse|n1mwq/i.test(url);
        if (isByse) {
          row.url = normalizarUrlByse(url);
          row.servidor = 'byse';
          row.server = 'byse';
          row.provider = 'byse';
          row.name = 'Byse';
          row.iframe = true;
          row.tipo = 'reproductor';
          // Sin stream_url: Byse es SPA con token; solo iframe embed /e/{code}
          delete row.stream_url;
          delete row.hls_resolve;
        }
        reproductores.push(row);
      }
    }
  }
  // Latino primero en la lista final
  reproductores.sort(function (a, b) {
    var la = esIdiomaLatino(a.idioma) ? 0 : 1;
    var lb = esIdiomaLatino(b.idioma) ? 0 : 1;
    return la - lb;
  });
  descargas.sort(function (a, b) {
    var la = esIdiomaLatino(a.idioma) ? 0 : 1;
    var lb = esIdiomaLatino(b.idioma) ? 0 : 1;
    return la - lb;
  });
  return { reproductores: reproductores, descargas: descargas };
}


/**
 * Catálogo AnimeAV1 (estrenos / en emisión)
 * https://animeav1.com/catalogo?status=emision
 * Ruta: /4/animes/estrenos  o  /4/animes/emision
 */
async function listarAnimeAv1Catalogo(filtro, page, origin) {
  page = page || 1;
  filtro = (filtro || 'emision').toLowerCase();
  // AnimeAV1: emision | proximo (status=1) | populares (sin filtro)
  var statusParam = 'emision';
  if (filtro === 'populares') statusParam = '';
  else if (filtro === 'proximo' || filtro === 'proximamente' || filtro === 'upcoming') statusParam = '1';
  else if (filtro === 'estrenos' || filtro === 'emision') statusParam = 'emision';
  var path = '/catalogo/__data.json?page=' + page;
  if (statusParam) path += '&status=' + encodeURIComponent(statusParam);

  var raw = await fetchAnimeAv1Data(path);
  var data = decodeSvelteKitData(raw);
  var results = (data && Array.isArray(data.results)) ? data.results : [];
  var out = [];
  for (var i = 0; i < results.length; i++) {
    var it = results[i];
    if (!it || !it.slug) continue;
    var catName = (it.category && it.category.name) || '';
    var tit = it.title || it.slug;
    var formato = detectarFormatoAnime(tit, catName, it.slug);
    var tipo = tipoDesdeFormatoAnime(formato);
    var portada = it.poster || it.image || it.cover || it.thumbnail || null;
    if (!portada && it.id != null && String(it.id).match(/^\d+$/)) {
      portada = 'https://cdn.animeav1.com/covers/' + it.id + '.jpg';
    }
    if (portada && typeof portada === 'string' && portada.indexOf('http') !== 0) {
      portada = 'https://cdn.animeav1.com/covers/' + String(portada).replace(/^.*\//, '');
    }
    var yearAv = extraerYearFlexible(tit, it.slug, it.startDate || it.year);
    out.push({
      fuente: 'animeav1',
      source_id: '4',
      tipo: tipo,
      formato: formato,
      titulo: tit,
      slug: it.slug,
      portada: portada,
      year: yearAv,
      link: ANIMEAV1_BASE + '/media/' + it.slug,
      url_extract: (origin || '') + '/4/anime/' + it.slug,
      estado: statusParam === 'emision' ? 'En emisión' : (statusParam === '1' ? 'Próximamente' : null),
      en_emision: statusParam === 'emision' ? true : false,
      finalizado: false
    });
  }
  return {
    success: true,
    fuente: 'animeav1',
    seccion: 'animes',
    filtro: filtro,
    page: page,
    total: out.length,
    resultados: out
  };
}


/**
 * Home AnimeAV1: episodios recién actualizados + animes recién agregados
 * Rutas: /4/animes/recientes | /4/animes/agregados | /4/home
 */
async function listarAnimeAv1Home(seccion, origin) {
  seccion = String(seccion || 'recientes').toLowerCase();
  origin = origin || '';
  var raw = await fetchAnimeAv1Data('/__data.json');
  var data = decodeSvelteKitData(raw);
  if (!data || typeof data !== 'object') {
    return { success: false, error: 'AnimeAV1 home vacío', resultados: [] };
  }
  var latestEpisodes = data.latestEpisodes || [];
  var latestMedia = data.latestMedia || [];

  function mapEp(ep) {
    if (!ep || typeof ep !== 'object') return null;
    var media = ep.media || {};
    var slug = media.slug || null;
    if (!slug) return null;
    var num = ep.number != null ? Number(ep.number) : null;
    var mid = media.id != null ? media.id : null;
    var portada = null;
    if (mid != null && String(mid).match(/^\d+$/)) {
      portada = 'https://cdn.animeav1.com/covers/' + mid + '.jpg';
    }
    var back = null;
    if (mid != null && num != null) {
      back = 'https://cdn.animeav1.com/screenshots/' + mid + '/' + num + '.jpg';
    }
  // backdrop = thumbnail del anime (no del episodio)
    var backdrop = null;
    if (mid != null && String(mid).match(/^\d+$/)) {
      backdrop = 'https://cdn.animeav1.com/thumbnails/' + mid + '.jpg';
    }
    var tituloMedia = media.title || slug;
    var titulo = num != null ? (tituloMedia + ' — Episodio ' + num) : tituloMedia;
    var formato = detectarFormatoAnime(tituloMedia, (media.category && media.category.name) || '', slug);
    var tipo = tipoDesdeFormatoAnime(formato);
    return {
      title: titulo,
      titulo: titulo,
      titulo_anime: tituloMedia,
      slug: slug,
      episodio: num,
      number: num,
      url: origin + '/4/anime/' + slug + (num != null ? '/' + num : ''),
      link: ANIMEAV1_BASE + '/media/' + slug + (num != null ? '/' + num : ''),
      portada: portada,
      back_img: back,
      backdrop: backdrop,   // ← NUEVO
      still: back,
      publishedAt: ep.publishedAt || ep.createdAt || null,
      commentsCount: ep.commentsCount != null ? ep.commentsCount : null,
      media_id: mid,
      source: 'animeav1',
      type: tipo,
      tipo: tipo,
      formato: formato,
      source_id: '4'
    };
  }

  function mapMedia(it) {
    if (!it || !it.slug) return null;
    var catName = (it.category && it.category.name) || '';
    var tit = it.title || it.slug;
    var formato = detectarFormatoAnime(tit, catName, it.slug);
    var tipo = tipoDesdeFormatoAnime(formato);
    var portada = it.poster || null;
    if (!portada && it.id != null && String(it.id).match(/^\d+$/)) {
      portada = 'https://cdn.animeav1.com/covers/' + it.id + '.jpg';
    }
    if (portada && String(portada).indexOf('http') !== 0) {
      portada = 'https://cdn.animeav1.com/covers/' + String(portada).replace(/^.*\//, '');
    }
    return {
      title: tit,
      titulo: tit,
      slug: it.slug,
      url: origin + '/4/anime/' + it.slug,
      link: ANIMEAV1_BASE + '/media/' + it.slug,
      portada: portada,
      descripcion: it.synopsis ? String(it.synopsis).slice(0, 400) : null,
      createdAt: it.createdAt || null,
      category: catName || null,
      source: 'animeav1',
      type: tipo,
      tipo: tipo,
      formato: formato,
      source_id: '4'
    };
  }

  var eps = [];
  for (var e = 0; e < latestEpisodes.length; e++) {
    var me = mapEp(latestEpisodes[e]);
    if (me) eps.push(me);
  }
  var medias = [];
  for (var m = 0; m < latestMedia.length; m++) {
    var mm = mapMedia(latestMedia[m]);
    if (mm) medias.push(mm);
  }

  if (seccion === 'home' || seccion === 'inicio' || seccion === 'all') {
    return {
      success: true,
      fuente: 'animeav1',
      source_id: '4',
      recientes: eps,
      agregados: medias,
      total_recientes: eps.length,
      total_agregados: medias.length
    };
  }
  if (seccion === 'agregados' || seccion === 'recien' || seccion === 'recien-agregados' || seccion === 'nuevos') {
    return {
      success: true,
      fuente: 'animeav1',
      source_id: '4',
      seccion: 'agregados',
      titulo: 'Animes recientemente agregados',
      total: medias.length,
      resultados: medias
    };
  }
  // recientes / episodios (default)
  return {
    success: true,
    fuente: 'animeav1',
    source_id: '4',
    seccion: 'recientes',
    titulo: 'Episodios recientemente actualizados',
    total: eps.length,
    resultados: eps
  };
}

async function buscarAnimeAv1(query, limit) {
  limit = limit || 30;
  var out = [];
  var seen = Object.create(null);
  var totalApi = null;
  // Paginar: animeav1 suele devolver ~20 por página
  var maxPages = Math.min(6, Math.max(2, Math.ceil(limit / 15) + 1));
  for (var page = 1; page <= maxPages && out.length < limit * 2; page++) {
    var path = '/catalogo/__data.json?search=' + encodeURIComponent(query) + '&page=' + page;
    var raw;
    try {
      raw = await fetchAnimeAv1Data(path);
    } catch (ePage) {
      break;
    }
    var data = decodeSvelteKitData(raw);
    if (!data || !Array.isArray(data.results) || !data.results.length) break;
    if (totalApi == null && data.total != null) totalApi = Number(data.total) || null;
    var added = 0;
    for (var i = 0; i < data.results.length; i++) {
      var it = data.results[i];
      if (!it || !it.slug || seen[it.slug]) continue;
      seen[it.slug] = true;
      var catName = (it.category && it.category.name) || '';
      var titAv1 = it.title || it.slug;
      var formatoAv1 = detectarFormatoAnime(titAv1, catName, it.slug);
      var tipo = tipoDesdeFormatoAnime(formatoAv1);
      var portadaAv1 = it.poster || it.image || it.cover || it.thumbnail || it.coverImage || null;
      if (!portadaAv1 && it.id != null && String(it.id).match(/^\d+$/)) {
        portadaAv1 = 'https://cdn.animeav1.com/covers/' + it.id + '.jpg';
      }
      if (portadaAv1 && typeof portadaAv1 === 'string' && portadaAv1.indexOf('http') !== 0) {
        if (/^\/?covers\//i.test(portadaAv1) || /^\d+\.jpe?g$/i.test(portadaAv1)) {
          portadaAv1 = 'https://cdn.animeav1.com/covers/' + String(portadaAv1).replace(/^.*\//, '');
        } else {
          portadaAv1 = ANIMEAV1_BASE + (portadaAv1.charAt(0) === '/' ? portadaAv1 : '/' + portadaAv1);
        }
      }
      var yearAv = extraerYearFlexible(titAv1, it.slug, it.startDate || it.year);
      out.push({
        fuente: 'animeav1',
        tipo: tipo,
        formato: formatoAv1,
        titulo: titAv1,
        slug: it.slug,
        portada: portadaAv1 || null,
        link: ANIMEAV1_BASE + '/media/' + it.slug,
        year: yearAv,
        temporada: extraerNumeroTemporada(titAv1, it.slug)
      });
      added++;
    }
    if (added === 0) break;
    if (totalApi != null && out.length >= totalApi) break;
    if (data.results.length < 15) break;
  }

  // Ocultar temporadas sueltas si ya existe el título base
  // Patrones: -season-2, -2nd-season, -temporada-2, -part-2, -s2
  var slugs = {};
  for (var j = 0; j < out.length; j++) slugs[out[j].slug] = out[j];
  out = out.filter(function (item) {
    var slug = String(item.slug || '');
    var m = slug.match(/^(.*?)-(?:season|temporada|part|parte)-(\d+)$/i)
      || slug.match(/^(.*?)-(\d+)(?:st|nd|rd|th)-season$/i)
      || slug.match(/^(.*?)-s(\d+)$/i);
    if (!m) return true;
    var base = m[1];
    if (slugs[base]) {
      if (!item.portada && slugs[base].portada) item.portada = slugs[base].portada;
      return false; // ocultar season suelto (el detalle del base une T1+T2)
    }
    return true;
  });
  // Portada: si un season quedó y no tiene portada, intentar base
  for (var k = 0; k < out.length; k++) {
    if (out[k].portada) continue;
    var slug2 = String(out[k].slug || '');
    var mm = slug2.match(/^(.*?)-(?:season|temporada|part|parte)-\d+$/i)
      || slug2.match(/^(.*?)-\d+(?:st|nd|rd|th)-season$/i)
      || slug2.match(/^(.*?)-s\d+$/i);
    if (mm && slugs[mm[1]] && slugs[mm[1]].portada) {
      out[k].portada = slugs[mm[1]].portada;
    }
  }
  return out.slice(0, limit);
}


/**
 * Estado unificado anime/series.
 * AnimeAV1 usa status numérico: 0=Finalizado, 1=Próximamente, 2=En emisión
 * También acepta booleanos y textos TMDB/IMDb.
 */
function normalizarEstadoEmision(raw) {
  if (raw == null || raw === '') return { estado: null, en_emision: null, finalizado: null };
  // Códigos numéricos AnimeAV1
  if (typeof raw === 'number' || (typeof raw === 'string' && /^\d+$/.test(String(raw).trim()))) {
    var code = parseInt(raw, 10);
    if (code === 0) return { estado: 'Finalizado', en_emision: false, finalizado: true };
    if (code === 1) return { estado: 'Próximamente', en_emision: false, finalizado: false };
    if (code === 2) return { estado: 'En emisión', en_emision: true, finalizado: false };
    if (code === 3) return { estado: 'Pausado', en_emision: false, finalizado: false };
  }
  if (typeof raw === 'boolean') {
    return raw
      ? { estado: 'En emisión', en_emision: true, finalizado: false }
      : { estado: 'Finalizado', en_emision: false, finalizado: true };
  }
  var t = String(raw).trim().toLowerCase();
  if (!t) return { estado: null, en_emision: null, finalizado: null };
  if (/final|ended|complet|finish|finished|concluded|terminad/.test(t)) {
    return { estado: 'Finalizado', en_emision: false, finalizado: true };
  }
  if (/emisi[oó]n|airing|ongoing|returning|current|releasing|en\s*curso|transmission/.test(t)) {
    return { estado: 'En emisión', en_emision: true, finalizado: false };
  }
  if (/paus|hiatus|on\s*hold/.test(t)) {
    return { estado: 'Pausado', en_emision: false, finalizado: false };
  }
  if (/pr[oó]xim|upcoming|not yet|soon|announced|tba/.test(t)) {
    return { estado: 'Próximamente', en_emision: false, finalizado: false };
  }
  if (/cancel/.test(t)) {
    return { estado: 'Cancelado', en_emision: false, finalizado: true };
  }
  return { estado: String(raw).trim(), en_emision: null, finalizado: null };
}

/** Estado desde objeto media de AnimeAV1 (status + endDate) */
function estadoDesdeAnimeAv1Media(media) {
  if (!media) return { estado: null, en_emision: null, finalizado: null };
  // Preferir código status
  if (media.status != null && media.status !== '') {
    var st = normalizarEstadoEmision(media.status);
    if (st.estado) return st;
  }
  // Heurística: endDate presente → finalizado; si no y hay startDate → en emisión
  if (media.endDate) return { estado: 'Finalizado', en_emision: false, finalizado: true };
  if (media.nextDate || media.waitDays != null) {
    return { estado: 'En emisión', en_emision: true, finalizado: false };
  }
  if (media.startDate && !media.endDate) {
    return { estado: 'En emisión', en_emision: true, finalizado: false };
  }
  return { estado: null, en_emision: null, finalizado: null };
}



/** Screenshot por episodio AnimeAV1: https://cdn.animeav1.com/screenshots/{mediaId}/{ep}.jpg */
function animeAv1BackImg(mediaId, epNum) {
  var id = mediaId != null ? String(mediaId).trim() : '';
  var ep = parseInt(epNum, 10);
  if (!id || !/^\d+$/.test(id) || !(ep > 0)) return null;
  return 'https://cdn.animeav1.com/screenshots/' + id + '/' + ep + '.jpg';
}

async function scrapearAnimeAv1(pageUrl, opts) {
  opts = opts || {};
  var u = String(pageUrl || '');
  // extraer slug y episodio
  var m = u.match(/\/media\/([^\/\?#]+)(?:\/(\d+))?/i);
  if (!m) {
    // permitir solo slug
    m = u.match(/animeav1\.com\/(?:media\/)?([^\/\?#]+)/i);
  }
  if (!m) throw new Error('AnimeAV1: no se pudo extraer slug de ' + pageUrl);
  var slug = decodeURIComponent(m[1]);
  var epNum = m[2] ? parseInt(m[2], 10) : null;
  if (opts.episode && !epNum) epNum = parseInt(opts.episode, 10);
  // season ignored (animeav1 usa número de episodio global)
  if (opts.season && opts.episode && !m[2]) {
    epNum = parseInt(opts.episode, 10);
  }

  // Datos del media
  var mediaRaw = await fetchAnimeAv1Data('/media/' + encodeURIComponent(slug) + '/__data.json');
  var mediaData = decodeSvelteKitData(mediaRaw);
  var media = (mediaData && mediaData.media) || {};
  var titulo = media.title || slug;
  // Título original / alternativo (aka, english, native…)
  var tituloOriginalAv1 = null;
  if (media.aka) {
    if (typeof media.aka === 'string') tituloOriginalAv1 = media.aka;
    else if (Array.isArray(media.aka) && media.aka.length) tituloOriginalAv1 = media.aka[0];
    else if (typeof media.aka === 'object') {
      tituloOriginalAv1 = media.aka.english || media.aka.romaji || media.aka.native ||
        media.aka.japanese || media.aka['ja-jp'] || media.aka['en-us'] || media.aka['en'] || null;
      if (!tituloOriginalAv1) {
        var akaKeys = Object.keys(media.aka);
        for (var ak = 0; ak < akaKeys.length; ak++) {
          var av = media.aka[akaKeys[ak]];
          if (av && typeof av === 'string' && av.trim()) { tituloOriginalAv1 = av.trim(); break; }
        }
      }
    }
  }
  if (!tituloOriginalAv1) {
    tituloOriginalAv1 = media.titleEnglish || media.title_english || media.englishTitle ||
      media.english || media.native || media.titleJapanese || media.title_japanese || null;
  }
  if (tituloOriginalAv1) tituloOriginalAv1 = String(tituloOriginalAv1).trim();
  if (tituloOriginalAv1 && titulo && String(tituloOriginalAv1).toLowerCase() === String(titulo).toLowerCase()) {
    // igual al título mostrado: si hay otro aka, usarlo
    if (Array.isArray(media.aka) && media.aka.length > 1) tituloOriginalAv1 = media.aka[1];
  }
  var sinopsis = media.synopsis ? limpiarDescripcionFuente(String(media.synopsis)) : null;
  var epsCount = media.episodesCount || 0;
  // 0 es válido (anime nuevo sin score aún)
  var score = (media.score != null && media.score !== '') ? Number(media.score) : null;
  if (score != null && isNaN(score)) score = null;
  if (score != null && score > 0) score = Math.round(score * 10) / 10;
  // score === 0 se conserva tal cual
  var malId = media.malId || null;

  // —— Géneros / votos MAL / trailer / temporada anime (de __data.json) ——
  var generosAv1 = [];
  if (Array.isArray(media.genres)) {
    for (var gi = 0; gi < media.genres.length; gi++) {
      var gItem = media.genres[gi];
      if (!gItem) continue;
      if (typeof gItem === 'string' && gItem.trim()) generosAv1.push(gItem.trim());
      else if (gItem.name) generosAv1.push(String(gItem.name).trim());
    }
  }
  var generoAv1 = generosAv1.length ? generosAv1.join(', ') : null;
  var votosMal = media.votes != null ? media.votes : (media.scored_by != null ? media.scored_by : (media.scoredBy != null ? media.scoredBy : null));
  if (votosMal != null && votosMal !== '') {
    try { votosMal = String(votosMal); } catch (eV) { votosMal = null; }
  } else votosMal = null;
  var trailerAv1 = null;
  var trRaw = media.trailer;
  if (trRaw) {
    if (typeof trRaw === 'string') {
      var trs = trRaw.trim();
      if (/^https?:\/\//i.test(trs)) trailerAv1 = trs;
      else if (/^[\w-]{6,20}$/.test(trs)) trailerAv1 = 'https://www.youtube.com/watch?v=' + trs;
    } else if (typeof trRaw === 'object') {
      trailerAv1 = trRaw.url || trRaw.youtube || trRaw.youtube_id || trRaw.id || null;
      if (trailerAv1 && !/^https?:\/\//i.test(String(trailerAv1))) {
        trailerAv1 = 'https://www.youtube.com/watch?v=' + String(trailerAv1).replace(/^.*v=/, '').split('&')[0];
      }
    }
  }
  var temporadaAnime = null;
  if (media.seasonName) temporadaAnime = String(media.seasonName).trim();
  else if (media.season && typeof media.season === 'string' && /[a-zA-Záéíóú]/i.test(media.season)) {
    temporadaAnime = /temporada/i.test(media.season) ? media.season : ('Temporada ' + media.season);
  } else {
    var sdAv1 = media.startDate || media.airedFrom || media.premiereDate || '';
    var mmAv1 = String(sdAv1).match(/-(\d{2})-/);
    if (mmAv1) {
      var miAv1 = parseInt(mmAv1[1], 10);
      var nomAv1 = miAv1 <= 3 ? 'Invierno' : miAv1 <= 6 ? 'Primavera' : miAv1 <= 9 ? 'Verano' : 'Otoño';
      temporadaAnime = 'Temporada ' + nomAv1;
    }
  }

    var portada = media.poster || media.cover || media.image || null;
  if (!portada && media.id != null && String(media.id).match(/^\d+$/)) {
    portada = 'https://cdn.animeav1.com/covers/' + media.id + '.jpg';
  }
  // Backdrop de la fuente (cdn.animeav1.com/backdrops/{id}.jpg)
  var backdropFuenteAv1 = media.backdrop || media.backdropUrl || media.background || null;
  if (!backdropFuenteAv1 && media.id != null && String(media.id).match(/^\d+$/)) {
    backdropFuenteAv1 = 'https://cdn.animeav1.com/backdrops/' + media.id + '.jpg';
  }
  if (backdropFuenteAv1 && typeof backdropFuenteAv1 === 'string' && backdropFuenteAv1.indexOf('http') !== 0) {
    if (/^\/?backdrops\//i.test(backdropFuenteAv1) || /^\d+\.jpe?g$/i.test(backdropFuenteAv1)) {
      backdropFuenteAv1 = 'https://cdn.animeav1.com/backdrops/' + String(backdropFuenteAv1).replace(/^.*\//, '');
    } else if (media.id != null) {
      backdropFuenteAv1 = 'https://cdn.animeav1.com/backdrops/' + media.id + '.jpg';
    } else {
      backdropFuenteAv1 = ANIMEAV1_BASE + (backdropFuenteAv1.charAt(0) === '/' ? backdropFuenteAv1 : '/' + backdropFuenteAv1);
    }
  }
  // Si el JSON trae null en backdrop (habitual), usar siempre CDN por id
  if ((!backdropFuenteAv1 || backdropFuenteAv1 === 'null') && media.id != null && String(media.id).match(/^\d+$/)) {
    backdropFuenteAv1 = 'https://cdn.animeav1.com/backdrops/' + media.id + '.jpg';
  }
  if (portada && typeof portada === 'string' && portada.indexOf('http') !== 0) {
    if (/^\/?covers\//i.test(portada) || /^\d+\.jpe?g$/i.test(portada)) {
      portada = 'https://cdn.animeav1.com/covers/' + String(portada).replace(/^.*\//, '');
    } else {
      portada = ANIMEAV1_BASE + (portada.charAt(0) === '/' ? portada : '/' + portada);
    }
  }
  // Si sigue sin portada → Jikan/MAL
  if (!portada && malId) {
    try {
      portada = await fetchPosterMal(malId);
    } catch (eMal) { portada = null; }
  }
  var catName = (media.category && media.category.name) || 'TV Anime';
  var formato = detectarFormatoAnime(titulo, catName, slug);
  var tipo = tipoDesdeFormatoAnime(formato);
  var categoriaAv1 = catName || formato || null;
  // Año: startDate → título/slug
  var yearAv1 = extraerYearFlexible(titulo, slug, media.startDate || media.year);
  // Temporada real del título/slug (One Punch Man 3 → 3, 2nd Season → 2)
  var temporadaDetectada = extraerNumeroTemporada(titulo, slug);
  var temporadaBase = temporadaDetectada;
  if (opts.season) {
    var os = parseInt(opts.season, 10);
    // Si el media YA es T2/T3 por título, no degradar a T1 por la ruta /1/N
    if (temporadaDetectada > 1 && os === 1) temporadaBase = temporadaDetectada;
    else if (os >= 1) temporadaBase = os;
  }

  // Si piden episodio concreto → embeds (T2+ puede vivir en slug-season-N)
  if (epNum && epNum > 0) {
    var seasonNum = parseInt(opts.season || temporadaBase || 1, 10) || temporadaBase || 1;
    var mediaSlug = slug;
    if (seasonNum > 1) {
      var seasonCandidates = [
        slug + '-season-' + seasonNum,
        slug + '-' + seasonNum + 'nd-season',
        slug + '-' + seasonNum + 'rd-season',
        slug + '-' + seasonNum + 'th-season',
        slug + '-part-' + seasonNum
      ];
      for (var sc = 0; sc < seasonCandidates.length; sc++) {
        try {
          var testRaw = await fetchAnimeAv1Data('/media/' + encodeURIComponent(seasonCandidates[sc]) + '/__data.json');
          var testData = decodeSvelteKitData(testRaw);
          if (testData && testData.media) {
            mediaSlug = seasonCandidates[sc];
            break;
          }
        } catch (eS) { /* next */ }
      }
    }
    var epRaw = await fetchAnimeAv1Data('/media/' + encodeURIComponent(mediaSlug) + '/' + epNum + '/__data.json');
    var epData = decodeSvelteKitData(epRaw);
    var mapped = mapAnimeAv1Embeds(epData && epData.embeds);
    var dlMapped = mapAnimeAv1Embeds(epData && epData.downloads);
    // downloads object is separate
    var descargas = [];
    if (epData && epData.downloads && typeof epData.downloads === 'object') {
      var dlangs = Object.keys(epData.downloads);
      for (var di = 0; di < dlangs.length; di++) {
        var dlist = epData.downloads[dlangs[di]];
        if (!Array.isArray(dlist)) continue;
        for (var dj = 0; dj < dlist.length; dj++) {
          if (dlist[dj] && dlist[dj].url) {
            descargas.push({
              url: dlist[dj].url,
              idioma: dlangs[di] === 'SUB' ? 'Subtitulado' : dlangs[di],
              servidor: dlist[dj].server || extraerServidor(dlist[dj].url),
              tipo: 'descarga'
            });
          }
        }
      }
    }
    var epMeta = (epData && epData.episode) || {};
    return {
      success: true,
      fuente: 'animeav1',
      source_id: '4',
      tipo: 'Capitulo',
      formato: formato,
      link: ANIMEAV1_BASE + '/media/' + slug + '/' + epNum,
      slug: slug,
      titulo: (epMeta.title || epMeta.name || epMeta.titleEnglish || epMeta.title_english || epMeta.englishTitle)
        ? String(epMeta.title || epMeta.name || epMeta.titleEnglish || epMeta.title_english || epMeta.englishTitle).trim()
        : (titulo + ' — Episodio ' + epNum),
      overview: epMeta.overview || epMeta.synopsis || epMeta.description || epMeta.summary || null,
      titulo_serie: titulo,
      titulo_original: (typeof tituloOriginalAv1 !== 'undefined' && tituloOriginalAv1) ? tituloOriginalAv1 : null,
      temporada: seasonNum || epMeta.season || temporadaBase || 1,
      episodio: epNum,
      slug_media: mediaSlug,
      back_img: animeAv1BackImg((epData && epData.media && epData.media.id) || media.id, epNum),
      portada: portada,
      descripcion: sinopsis,
      calificacion: score,
      year: yearAv1,
      total: mapped.reproductores.length,
      embeds: mapped.reproductores.map(function (r) { return r.url; }),
      reproductores: mapped.reproductores,
      descargas: descargas
    };
  }

  // Regla OVA/ONA/Especial/Película:
  // - 1 episodio y concluido → como Película (reproductores en la raíz)
  // - más de 1 episodio, o en emisión con >2 eps → listado de episodios
  var totalEpsEarly = parseInt(epsCount, 10) || 0;
  try {
    var epsListEarly = (media && media.episodes) || [];
    if (epsListEarly.length > totalEpsEarly) totalEpsEarly = epsListEarly.length;
  } catch (_) {}
  var stEarly = typeof estadoDesdeAnimeAv1Media === 'function' ? estadoDesdeAnimeAv1Media(media) : {};
  var enEmisionEarly = !!(stEarly && stEarly.en_emision);
  var finalizadoEarly = !!(stEarly && stEarly.finalizado);
  if (!finalizadoEarly && !enEmisionEarly) {
    // status texto
    var stTxt = String((media && media.status) || '').toLowerCase();
    if (/final|conclu|ended|finished|complete/i.test(stTxt)) finalizadoEarly = true;
    if (/emisi|airing|ongoing|current/i.test(stTxt)) enEmisionEarly = true;
  }
  var esFormatoCorto =
    tipo === 'Pelicula' ||
    formato === 'Pelicula' ||
    formato === 'Movie' ||
    tipo === 'OVA' ||
    tipo === 'ONA' ||
    tipo === 'Especial' ||
    formato === 'OVA' ||
    formato === 'ONA' ||
    formato === 'Especial';
  // Película siempre; OVA/ONA/Especial solo si 1 ep y NO en emisión (concluido)
  var tratarComoPelicula =
    !epNum &&
    (
      tipo === 'Pelicula' ||
      formato === 'Pelicula' ||
      formato === 'Movie' ||
      (esFormatoCorto && totalEpsEarly <= 1 && !enEmisionEarly)
    );
  // Si en emisión y solo 1-2 eps, aún listar episodios (no forzar película)
  if (enEmisionEarly && totalEpsEarly >= 1 && totalEpsEarly <= 2 && tipo !== 'Pelicula' && formato !== 'Pelicula') {
    tratarComoPelicula = false;
  }
  // Más de 1 ep → nunca película
  if (totalEpsEarly > 1) tratarComoPelicula = false;
  if (tratarComoPelicula && (tipo === 'OVA' || tipo === 'ONA' || tipo === 'Especial')) {
    // mantener formato real; tipo de respuesta como Pelicula solo para path/players
    // (formato sigue OVA/ONA/Especial)
  }
  if (tratarComoPelicula) {
    try {
      var epNumsTry = [];
      try {
        var epsListM = (media && media.episodes) || [];
        for (var ex = 0; ex < epsListM.length; ex++) {
          var nEp = parseInt(epsListM[ex] && epsListM[ex].number, 10);
          if (!isNaN(nEp) && nEp >= 0 && epNumsTry.indexOf(nEp) === -1) epNumsTry.push(nEp);
        }
      } catch (_) {}
      if (!epNumsTry.length) epNumsTry = [1];
      else if (epNumsTry.indexOf(1) === -1) epNumsTry.push(1);

      var repsMovie = [];
      var descargasMovie = [];
      var edMovie = null;
      for (var eti = 0; eti < epNumsTry.length && !repsMovie.length; eti++) {
        try {
          var erMovie = await fetchAnimeAv1Data('/media/' + encodeURIComponent(slug) + '/' + epNumsTry[eti] + '/__data.json');
          edMovie = decodeSvelteKitData(erMovie);
          var mpMovie = mapAnimeAv1Embeds(edMovie && edMovie.embeds);
          repsMovie = (mpMovie && mpMovie.reproductores) ? mpMovie.reproductores : [];
        } catch (eTryEp) {
          repsMovie = [];
          edMovie = null;
        }
      }
      if (edMovie && edMovie.downloads && typeof edMovie.downloads === 'object') {
        var dlangsM = Object.keys(edMovie.downloads);
        for (var dmi = 0; dmi < dlangsM.length; dmi++) {
          var dlistM = edMovie.downloads[dlangsM[dmi]];
          if (!Array.isArray(dlistM)) continue;
          for (var dmj = 0; dmj < dlistM.length; dmj++) {
            if (dlistM[dmj] && dlistM[dmj].url) {
              descargasMovie.push({
                url: dlistM[dmj].url,
                idioma: dlangsM[dmi] === 'SUB' ? 'Subtitulado' : dlangsM[dmi],
                servidor: dlistM[dmj].server || extraerServidor(dlistM[dmj].url),
                tipo: 'descarga'
              });
            }
          }
        }
      }
      return {
        success: true,
        fuente: 'animeav1',
        source_id: '4',
        tipo: (tipo === 'OVA' || tipo === 'ONA' || tipo === 'Especial') ? tipo : 'Pelicula',
        formato: formato || ((tipo === 'OVA' || tipo === 'ONA' || tipo === 'Especial') ? tipo : 'Pelicula'),
        link: ANIMEAV1_BASE + '/media/' + slug,
        slug: slug,
        titulo: titulo,
        titulo_original: (typeof tituloOriginalAv1 !== 'undefined' && tituloOriginalAv1) ? tituloOriginalAv1 : null,
        portada: portada,
        backdrop_fun: (typeof backdropFuenteAv1 !== 'undefined' ? backdropFuenteAv1 : null),
        backdrop_fuente: (typeof backdropFuenteAv1 !== 'undefined' ? backdropFuenteAv1 : null),
        backdrop: (typeof backdropFuenteAv1 !== 'undefined' && backdropFuenteAv1) ? backdropFuenteAv1 : null,
        descripcion: sinopsis,
        generos: generosAv1.length ? generosAv1 : null,
        genero: generoAv1,
        calificacion: score,
        rating: score,
        rating_mal: score,
        rating_source: (score != null ? 'mal' : 'fuente'),
        votos: votosMal,
        votos_mal: votosMal,
        trailer: trailerAv1,
        trailer_url: trailerAv1,
        categoria: categoriaAv1 || null,
        temporada_anime: temporadaAnime || null,
        year: yearAv1,
        estado: (stEarly && stEarly.estado) || null,
        en_emision: enEmisionEarly ? true : false,
        finalizado: finalizadoEarly ? true : (totalEpsEarly <= 1),
        total: repsMovie.length,
        embeds: repsMovie.map(function (r) { return r.url; }),
        reproductores: repsMovie,
        descargas: descargasMovie,
        total_temporadas: 0,
        total_episodios: 1,
        temporadas: []
      };
    } catch (eMovie) {
      // si falla, seguir con listado stubs
    }
  }

  // Listado de episodios (stubs ligeros; players al pedir /4/anime/slug/{temp}/{ep})
  // temporadaBase: si el título/slug es "Season 2" o "OPM 3", NO empieza en T1
  var totalEps = parseInt(epsCount, 10) || 0;
  if (totalEps < 1) totalEps = 1;
  if (totalEps > 5000) totalEps = 5000;

  var epFrom = parseInt(opts.epFrom || opts.ep_from || 1, 10) || 1;
  var epTo = parseInt(opts.epTo || opts.ep_to || 0, 10) || 0;
  var RANGO_DEFAULT = 50;
  if (!epTo || epTo < epFrom) {
    if (totalEps > 200) {
      epFrom = 1;
      epTo = Math.min(totalEps, RANGO_DEFAULT);
    } else {
      epFrom = 1;
      epTo = totalEps;
    }
  }
  if (epFrom < 1) epFrom = 1;
  if (epTo > totalEps) epTo = totalEps;
  if (epTo - epFrom > 300) epTo = epFrom + 299;

  var tempPrincipal = temporadaBase || 1;
  var episodiosRango = [];
  var numsFromMedia = [];
  try {
    var epsMedia = (media && media.episodes) || [];
    for (var emi = 0; emi < epsMedia.length; emi++) {
      var nM = parseInt(epsMedia[emi] && epsMedia[emi].number, 10);
      if (!isNaN(nM) && nM >= 0) numsFromMedia.push(nM);
    }
    numsFromMedia.sort(function (a, b) { return a - b; });
  } catch (_) {}
  if (numsFromMedia.length && totalEps <= 200) {
    for (var ei = 0; ei < numsFromMedia.length; ei++) {
      var eNum = numsFromMedia[ei];
      if (eNum < epFrom || eNum > epTo) continue;
      episodiosRango.push({
        temporada: tempPrincipal,
        episodio: eNum,
        titulo: 'Episodio ' + eNum,
        url_video: null,
        back_img: animeAv1BackImg(media.id, eNum)
      });
    }
  }
  if (!episodiosRango.length) {
    for (var e = epFrom; e <= epTo; e++) {
      episodiosRango.push({
        temporada: tempPrincipal,
        episodio: e,
        titulo: 'Episodio ' + e,
        url_video: null,
        back_img: animeAv1BackImg(media.id, e)
      });
    }
  }

  var rangos = [];
  var step = RANGO_DEFAULT;
  for (var r = 1; r <= totalEps; r += step) {
    var r2 = Math.min(r + step - 1, totalEps);
    rangos.push({ desde: r, hasta: r2, label: r + '–' + r2 });
  }

  var temporadas = [{
    temporada: tempPrincipal,
    titulo: formato !== 'TV' ? (formato + (tempPrincipal > 1 ? ' T' + tempPrincipal : '')) : ('Temporada ' + tempPrincipal),
    formato: formato,
    episodios: episodiosRango
  }];

  // Si pidieron players=1 y maxCaps, cargar algunos del rango
  if (opts.players && episodiosRango.length > 0) {
    var maxCaps = opts.maxCaps || 5;
    for (var p = 0; p < Math.min(maxCaps, episodiosRango.length); p++) {
      var epN = episodiosRango[p].episodio;
      try {
        var er = await fetchAnimeAv1Data('/media/' + encodeURIComponent(slug) + '/' + epN + '/__data.json');
        var ed = decodeSvelteKitData(er);
        var mp = mapAnimeAv1Embeds(ed && ed.embeds);
        temporadas[0].episodios[p].reproductores = mp.reproductores;
        temporadas[0].episodios[p].embeds = mp.reproductores.map(function (r) { return r.url; });
      } catch (eCap) { /* skip */ }
    }
  }

  // Solo descubrir temporadas extra si ESTE media es la temporada 1 base
  // (si ya es "One Punch Man 3" / season-2, no inventar T1 ni re-etiquetar)
  if (tempPrincipal === 1 && formato === 'TV') {
    for (var sn = 2; sn <= 5; sn++) {
      var altSlugs = [
        slug + '-season-' + sn,
        slug + '-' + sn + 'nd-season',
        slug + '-' + sn + 'rd-season',
        slug + '-' + sn + 'th-season'
      ];
      var found = null;
      var foundSlug = null;
      for (var ai = 0; ai < altSlugs.length; ai++) {
        try {
          var altRaw = await fetchAnimeAv1Data('/media/' + encodeURIComponent(altSlugs[ai]) + '/__data.json');
          var altData = decodeSvelteKitData(altRaw);
          if (altData && altData.media && (altData.media.episodesCount || altData.media.title)) {
            found = altData.media;
            foundSlug = altSlugs[ai];
            break;
          }
        } catch (eAlt) { /* next */ }
      }
      if (!found) break;
      var altCount = parseInt(found.episodesCount, 10) || 0;
      if (altCount < 1) altCount = 12;
      if (altCount > 500) altCount = 500;
      var altEps = [];
      for (var ae = 1; ae <= altCount; ae++) {
        altEps.push({
          temporada: sn,
          episodio: ae,
          titulo: 'Episodio ' + ae,
          url_video: null,
          slug_media: foundSlug,
          back_img: animeAv1BackImg(found.id, ae)
        });
      }
      temporadas.push({
        temporada: sn,
        slug_media: foundSlug,
        titulo: found.title || ('Temporada ' + sn),
        formato: detectarFormatoAnime(found.title, null, foundSlug),
        episodios: altEps
      });
      totalEps += altCount;
    }
  }

  // Estado AnimeAV1: status numérico (0 finalizado, 2 en emisión) + endDate/nextDate
  var estadoInfo = estadoDesdeAnimeAv1Media(media);

  var metaLineAv1 = [categoriaAv1 || null, yearAv1 || null, temporadaAnime || null, (estadoInfo && estadoInfo.estado) || null]
    .filter(function (x) { return x != null && String(x).trim() !== ''; })
    .join(' • ');

  return {
    success: true,
    fuente: 'animeav1',
    source_id: '4',
    tipo: tipo,
    formato: formato,
    categoria: categoriaAv1 || null,
    temporada_anime: temporadaAnime || null,
    meta_line: metaLineAv1 || null,
    link: ANIMEAV1_BASE + '/media/' + slug,
    slug: slug,
    titulo: titulo,
    titulo_original: (typeof tituloOriginalAv1 !== 'undefined' && tituloOriginalAv1) ? tituloOriginalAv1 : null,
    portada: portada,
    portada_fuente_raw: portada,
    backdrop_fun: (typeof backdropFuenteAv1 !== 'undefined' ? backdropFuenteAv1 : null),
    backdrop_fuente: (typeof backdropFuenteAv1 !== 'undefined' ? backdropFuenteAv1 : null),
    backdrop: (typeof backdropFuenteAv1 !== 'undefined' && backdropFuenteAv1) ? backdropFuenteAv1 : null,
    descripcion: sinopsis,
    generos: generosAv1.length ? generosAv1 : null,
    genero: generoAv1,
    calificacion: score,
    rating: score,
    rating_fuente: score,
    rating_mal: score,
    rating_source: (score != null ? 'mal' : 'fuente'),
    votos: votosMal,
    votos_mal: votosMal,
    trailer: trailerAv1,
    trailer_url: trailerAv1,
    mal_id: malId || null,
    year: yearAv1,
    fecha_estreno: media.startDate || media.airedFrom || media.premiereDate || null,
    estado: estadoInfo.estado,
    en_emision: estadoInfo.en_emision,
    finalizado: estadoInfo.finalizado,
    total_episodios: totalEps,
    total_temporadas: temporadas.length,
    temporada_principal: tempPrincipal,
    episodio_desde: epFrom,
    episodio_hasta: epTo,
    rangos_episodios: rangos,
    total: 0,
    embeds: [],
    reproductores: [],
    descargas: [],
    temporadas: temporadas,
    nota: 'Temporada principal=' + tempPrincipal + (formato !== 'TV' ? ' (' + formato + ')' : '') +
      '. Players: /4/anime/' + slug + '/' + tempPrincipal + '/{ep}'
  };
}
// ======================================================
// DORAMASFLIX (GraphQL fluxcedene + HTML) — source_id 6
// ======================================================
async function doramasflixGql(query, variables) {
  var res = await fetch(DORAMASFLIX_GQL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'User-Agent': HEADERS['User-Agent'],
      'Origin': DORAMASFLIX_BASE,
      'Referer': DORAMASFLIX_BASE + '/'
    },
    body: JSON.stringify({ query: query, variables: variables || {} })
  });
  if (!res.ok) throw new Error('Doramasflix GQL HTTP ' + res.status);
  var data = await res.json();
  if (data.errors && data.errors.length) {
    throw new Error(data.errors[0].message || 'GQL error');
  }
  return data.data;
}

function posterTmdbPath(path) {
  if (!path) return null;
  if (String(path).indexOf('http') === 0) return path;
  return 'https://image.tmdb.org/t/p/w500' + (path.charAt(0) === '/' ? path : '/' + path);
}

function estadoDesdeDoramasflix(item) {
  if (!item) return { estado: null, en_emision: null, finalizado: null };
  if (item.isFinish) return { estado: 'Finalizado', en_emision: false, finalizado: true };
  var seasons = item.seasons || [];
  for (var i = 0; i < seasons.length; i++) {
    if (seasons[i].emision || seasons[i].uploading) {
      return { estado: 'En emisión', en_emision: true, finalizado: false };
    }
    if (seasons[i].pause) return { estado: 'Pausado', en_emision: false, finalizado: false };
  }
  if (item.premiere || item.commingSoon) return { estado: 'Próximamente', en_emision: false, finalizado: false };
  return { estado: item.isFinish === false ? 'En emisión' : null, en_emision: item.isFinish === false, finalizado: !!item.isFinish };
}

async function buscarDoramasflix(query, limit) {
  limit = limit || 15;
  var q = String(query || '').trim();
  if (!q) return [];
  var out = [];
  try {
    var data = await doramasflixGql(
      'query SearchFullDoramas($input: String!, $page: Int, $perPage: Int, $fuzzy: Boolean) { searchFullDoramas(input: $input, page: $page, perPage: $perPage, fuzzy: $fuzzy) { count items { _id slug name name_es original_name poster_path first_air_date isTVShow isFinish premiere rating seasons { emision uploading pause status } } } }',
      { input: q, page: 1, perPage: limit, fuzzy: true }
    );
    var items = (data && data.searchFullDoramas && data.searchFullDoramas.items) || [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || !it.slug) continue;
      var st = estadoDesdeDoramasflix(it);
      out.push({
        titulo: it.name_es || it.name || it.slug,
        titulo_original: it.original_name || null,
        tipo: 'Serie',
        fuente: 'doramasflix',
        slug: it.slug,
        link: DORAMASFLIX_BASE + '/doramas/' + it.slug,
        portada: posterTmdbPath(it.poster_path),
        year: it.first_air_date ? String(it.first_air_date).slice(0, 4) : null,
        calificacion: it.rating != null ? Number(Number(it.rating).toFixed(1)) : null,
        estado: st.estado,
        en_emision: st.en_emision,
        finalizado: st.finalizado,
        doramasflix_id: it._id
      });
    }
  } catch (eD) { /* ok */ }

  try {
    var dataM = await doramasflixGql(
      'query SearchFullMovies($input: String!, $page: Int, $perPage: Int, $fuzzy: Boolean) { searchFullMovies(input: $input, page: $page, perPage: $perPage, fuzzy: $fuzzy) { count items { _id slug name name_es original_name poster_path release_date status } } }',
      { input: q, page: 1, perPage: Math.min(limit, 10), fuzzy: true }
    );
    var movies = (dataM && dataM.searchFullMovies && dataM.searchFullMovies.items) || [];
    for (var j = 0; j < movies.length && out.length < limit * 2; j++) {
      var mv = movies[j];
      if (!mv || !mv.slug) continue;
      out.push({
        titulo: mv.name_es || mv.name || mv.slug,
        titulo_original: mv.original_name || null,
        tipo: 'Pelicula',
        fuente: 'doramasflix',
        slug: mv.slug,
        link: DORAMASFLIX_BASE + '/peliculas/' + mv.slug,
        portada: posterTmdbPath(mv.poster_path),
        year: mv.release_date ? String(mv.release_date).slice(0, 4) : null,
        estado: mv.status || null,
        doramasflix_id: mv._id
      });
    }
  } catch (eM) { /* ok */ }

  return out.slice(0, limit);
}

/** Decodifica JWT de embedshortener.co → URL real del player */
function decodificarEmbedShortener(url) {
  if (!url) return null;
  var m = String(url).match(/embedshortener\.co\/e\/([A-Za-z0-9_\-\.]+)/i);
  if (!m) return url;
  try {
    var parts = m[1].split('.');
    if (parts.length < 2) return url;
    var payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (payload.length % 4) payload += '=';
    var jsonStr = null;
    try {
      if (typeof atob === 'function') jsonStr = atob(payload);
      else if (typeof Buffer !== 'undefined') jsonStr = Buffer.from(payload, 'base64').toString('utf8');
    } catch (e1) { return url; }
    var data = JSON.parse(jsonStr);
    if (!data || !data.link) return url;
    var inner = data.link;
    try {
      var real = null;
      if (typeof atob === 'function') real = atob(inner);
      else if (typeof Buffer !== 'undefined') real = Buffer.from(inner, 'base64').toString('utf8');
      if (real && /^https?:\/\//i.test(real)) return real;
    } catch (e2) { /* ok */ }
    return url;
  } catch (e) {
    return url;
  }
}

/** Trae TODOS los episodios de un dorama vía GraphQL (paginación completa) */
async function doramasflixListarEpisodios(serieId, seasonNumber) {
  var all = [];
  var page = 1;
  var maxPages = 40;
  var conTemporada = seasonNumber != null && !isNaN(seasonNumber);
  while (page <= maxPages) {
    var data;
    if (conTemporada) {
      data = await doramasflixGql(
        'query($serie_id:ID!,$page:Int,$limit:Int,$season_number:Int){paginationEpisode(page:$page,limit:$limit,filter:{serie_id:$serie_id,season_number:$season_number}){count items{_id slug name name_es episode_number season_number air_date overview still_path} pageInfo{currentPage pageCount hasNextPage itemCount}}}',
        { serie_id: serieId, page: page, limit: 50, season_number: Number(seasonNumber) }
      );
    } else {
      data = await doramasflixGql(
        'query($serie_id:ID!,$page:Int,$limit:Int){paginationEpisode(page:$page,limit:$limit,filter:{serie_id:$serie_id}){count items{_id slug name name_es episode_number season_number air_date overview still_path} pageInfo{currentPage pageCount hasNextPage itemCount}}}',
        { serie_id: serieId, page: page, limit: 50 }
      );
    }
    var block = data && data.paginationEpisode;
    if (!block) break;
    var items = block.items || [];
    for (var i = 0; i < items.length; i++) all.push(items[i]);
    if (!block.pageInfo || !block.pageInfo.hasNextPage) break;
    page++;
  }
  return all;
}

/** Links de un episodio concreto */
// ======================================================
// Prioridad: VOE → VidHide → Streamtape (Doramasflix)
// ======================================================
// ======================================================
// Prioridad HLS: vimeos → streamwish → vidhide → goodstream → voe
// Streamtape al final (sin resolve HLS)
// ======================================================
function detectarServidorImportante(url) {
  var u = String(url || "").toLowerCase();
  if (!u) return null;

  // Vimeos
  if (u.indexOf("vimeos") !== -1 || u.indexOf("player.vimeos") !== -1) {
    return "vimeos";
  }

  // Streamwish + mirrors
  if (
    u.indexOf("streamwish") !== -1 ||
    u.indexOf("flaswish") !== -1 ||
    u.indexOf("strwish") !== -1 ||
    u.indexOf("ahvsh") !== -1 ||
    u.indexOf("streamhg") !== -1 ||
    u.indexOf("swhoi") !== -1 ||
    u.indexOf("obeywish") !== -1
  ) {
    return "streamwish";
  }

  // VidHide / Filelions + mirrors
  if (
    u.indexOf("vidhide") !== -1 ||
    u.indexOf("streamhide") !== -1 ||
    u.indexOf("vidhidepro") !== -1 ||
    u.indexOf("vidhidepre") !== -1 ||
    u.indexOf("vidhideplus") !== -1 ||
    u.indexOf("filelions") !== -1 ||
    u.indexOf("smoothpre") !== -1 ||
    u.indexOf("callistanise") !== -1 ||
    u.indexOf("earnvids") !== -1 ||
    u.indexOf("lulustream") !== -1 ||
    u.indexOf("luluvdo") !== -1
  ) {
    return "vidhide";
  }

  // Goodstream
  if (u.indexOf("goodstream") !== -1) {
    return "goodstream";
  }

  // VOE + mirrors
  if (
    u.indexOf("voe.sx") !== -1 ||
    u.indexOf("voe-network") !== -1 ||
    u.indexOf("jilliandescribe") !== -1 ||
    u.indexOf("timbercoolingblaze") !== -1 ||
    u.indexOf("reputationsheriffkenneth") !== -1 ||
    u.indexOf("voe.") !== -1 ||
    u.indexOf("voe-unblock") !== -1
  ) {
    return "voe";
  }

  // Streamtape (sin HLS en el worker)
  if (
    u.indexOf("streamtape.com") !== -1 ||
    u.indexOf("streamtape.to") !== -1 ||
    u.indexOf("strtape") !== -1 ||
    u.indexOf("streamtapeadblock") !== -1
  ) {
    return "streamtape";
  }

  // Ya es HLS directo
  if (/\.m3u8(\?|$)/i.test(u) || /master\.txt(\?|$)/i.test(u)) {
    return "m3u8";
  }

  return null;
}

function scoreServidorImportante(url) {
  var s = detectarServidorImportante(url);
  if (s === "vimeos") return 100;
  if (s === "streamwish") return 90;
  if (s === "vidhide") return 80;
  if (s === "goodstream") return 70;
  if (s === "streamtape") return 65; // último, sin HLS
  if (s === "m3u8") return 60;
  if (s === "voe") return 50;
  return 0;
}

/**
 * importantes primero; si soloImportantes=true y hay alguno, descarta el resto
 */
function filtrarReproductoresImportantes(reproductores, soloImportantes) {
  var list = Array.isArray(reproductores) ? reproductores.slice() : [];
  var top = [];
  var rest = [];
  for (var i = 0; i < list.length; i++) {
    var r = list[i];
    if (!r || !r.url) continue;
    if (scoreServidorImportante(r.url) > 0) top.push(r);
    else rest.push(r);
  }
  top.sort(function (a, b) {
    return scoreServidorImportante(b.url) - scoreServidorImportante(a.url);
  });
  if (soloImportantes && top.length) return top;
  return top.concat(rest);
}

function normalizarLinkDoramasflix(L) {
  if (!L || !L.link) return null;
  var real = null;
  try {
    real =
      typeof decodificarEmbedShortener === "function"
        ? decodificarEmbedShortener(L.link) || L.link
        : L.link;
  } catch (e) {
    real = L.link;
  }
  if (!real || String(real).indexOf("http") !== 0) return null;
  var lang = String(L.lang || "");
  var idioma =
    lang === "38" || /lat|es.?lat|latino/i.test(lang)
      ? "Latino"
      : lang === "13109" || /sub/i.test(lang)
        ? "Subtitulado"
        : "Otro";
  var srv =
    detectarServidorImportante(real) ||
    (typeof extraerServidor === "function" ? extraerServidor(real) : null) ||
    ("server-" + (L.server || ""));
  return {
    url: real,
    servidor: srv,
    idioma: idioma,
    lang: lang,
    tipo: "reproductor",
    fuente: "doramasflix",
    is_recommended: !!L.is_recommended,
  };
}

/**
 * android + web, prioriza HLS, fusiona sin duplicar
 * soloImportantes=true → solo los de la lista si hay alguno
 */
async function doramasflixEpisodeLinks(episodeId, soloImportantes) {
  if (!episodeId) return [];
  if (soloImportantes == null) soloImportantes = false;

  async function fetchApp(app) {
    try {
      var data = await doramasflixGql(
        'query($episode_id:ID!){getEpisodeLinks(id:$episode_id,app:"' +
          app +
          '"){links_online{server lang link _id is_recommended}}}',
        { episode_id: episodeId }
      );
      return (
        (data && data.getEpisodeLinks && data.getEpisodeLinks.links_online) ||
        []
      );
    } catch (e) {
      return [];
    }
  }

  var raw = [].concat(await fetchApp("android"), await fetchApp("web"));
  var seen = Object.create(null);
  var out = [];
  for (var i = 0; i < raw.length; i++) {
    var item = normalizarLinkDoramasflix(raw[i]);
    if (!item || !item.url) continue;
    var key = String(item.url).split("?")[0].toLowerCase();
    if (seen[key]) continue;
    seen[key] = 1;
    out.push(item);
  }

  out.sort(function (a, b) {
    var ds = scoreServidorImportante(b.url) - scoreServidorImportante(a.url);
    if (ds !== 0) return ds;
    return (b.is_recommended ? 1 : 0) - (a.is_recommended ? 1 : 0);
  });

  return filtrarReproductoresImportantes(out, soloImportantes);
}

async function scrapearDoramasflix(pageUrl, opts) {
  opts = opts || {};
  var u = String(pageUrl || '');
  var isMovie = /\/peliculas?\//i.test(u);
  var isCap = /\/capitulos?\//i.test(u);
  var slug = null;
  var m = u.match(/\/(?:doramas|peliculas|pelicula)\/([^\/\?#]+)/i);
  if (m) slug = decodeURIComponent(m[1]);
  var capM = u.match(/\/capitulos\/([^\/\?#]+)/i);
  var season = opts.season ? parseInt(opts.season, 10) : null;
  var episode = opts.episode ? parseInt(opts.episode, 10) : null;
  if (capM) {
    var cm = capM[1].match(/^(.*)-(\d+)x(\d+)$/i);
    if (cm) {
      slug = cm[1];
      season = parseInt(cm[2], 10);
      episode = parseInt(cm[3], 10);
      isCap = true;
    }
  }
  if (!slug) throw new Error('Doramasflix: no se pudo extraer slug de ' + pageUrl);

  var detailUrl = isMovie
    ? (DORAMASFLIX_BASE + '/peliculas/' + slug)
    : (DORAMASFLIX_BASE + '/doramas/' + slug);

  // Detalle completo vía GraphQL (rating, temporadas, episodios, overview…)
  var detail = null;
  try {
    var dData = await doramasflixGql(
      'query($slug:String!){detailDorama(filter:{slug:$slug}){_id name slug name_es original_name overview rating rating_count number_of_episodes number_of_seasons poster_path backdrop_path first_air_date last_air_date isFinish tmdb_id genres{name} labels{name}}}',
      { slug: slug }
    );
    detail = dData && dData.detailDorama;
  } catch (eDet) { /* ok */ }

  // Fallback película
  if (!detail && isMovie) {
    try {
      var mData = await doramasflixGql(
        'query($slug:String!){detailMovie(filter:{slug:$slug}){_id name slug name_es original_name overview rating rating_count poster_path backdrop_path release_date tmdb_id genres{name}}}',
        { slug: slug }
      );
      detail = mData && mData.detailMovie;
      if (detail) isMovie = true;
    } catch (eMov) { /* ok */ }
  }

  if (!detail) {
    // Último recurso: búsqueda
    try {
      var hits = await buscarDoramasflix(slug.replace(/-/g, ' '), 8);
      for (var h = 0; h < (hits || []).length; h++) {
        if (hits[h].slug === slug) {
          detail = {
            _id: hits[h].doramasflix_id,
            name: hits[h].titulo,
            slug: hits[h].slug,
            poster_path: hits[h].portada,
            first_air_date: hits[h].year,
            isFinish: hits[h].finalizado
          };
          break;
        }
      }
    } catch (eH) { /* ok */ }
  }

  if (!detail) throw new Error('Doramasflix: no se encontró "' + slug + '"');

  var titulo = detail.name_es || detail.name || slug;
  var tituloOrig = detail.original_name || null;
  var descripcion = detail.overview || null;
  var portada = posterTmdbPath(detail.poster_path || detail.poster);
  var backdrop = posterTmdbPath(detail.backdrop_path || detail.backdrop);
  var year = detail.first_air_date
    ? String(detail.first_air_date).slice(0, 4)
    : (detail.release_date ? String(detail.release_date).slice(0, 4) : null);
  var calificacion = detail.rating != null ? Number(Number(detail.rating).toFixed(1)) : null;
  var generos = [];
  if (Array.isArray(detail.genres)) {
    for (var gi = 0; gi < detail.genres.length; gi++) {
      if (detail.genres[gi] && detail.genres[gi].name) generos.push(detail.genres[gi].name);
    }
  }
  var totalSeasons = detail.number_of_seasons || 1;
  var totalEpsMeta = detail.number_of_episodes || 0;
  var estadoInfo = estadoDesdeDoramasflix(detail);
  var serieId = detail._id;

  // ——— Capítulo concreto ———
  if (isCap || (season && episode)) {
    var sN = season || 1;
    var eN = episode || 1;
    var epId = null;
    var epSlug = slug + '-' + sN + 'x' + eN;
    // Buscar episode_id en la página de episodios de esa temporada
    try {
      var epsSeason = await doramasflixListarEpisodios(serieId, sN);
      for (var ei = 0; ei < epsSeason.length; ei++) {
        if (Number(epsSeason[ei].episode_number) === eN) {
          epId = epsSeason[ei]._id;
          epSlug = epsSeason[ei].slug || epSlug;
          break;
        }
      }
    } catch (eEp) { /* ok */ }

  //  var reproductores = epId ? await doramasflixEpisodeLinks(epId) : [];
    var reproductores = epId ? await doramasflixEpisodeLinks(epId, false) : [];
    // RÁPIDO: no resolver HLS de todos aquí (usa /resolve al elegir server). NO toca filtro ads.
    for (var ri = 0; ri < reproductores.length; ri++) {
      var rp = reproductores[ri];
      if (!rp || !rp.url) continue;
      if (/\.m3u8(\?|$)/i.test(rp.url)) {
        rp.hls = rp.url;
        rp.stream_url = rp.url;
        rp.tipo = 'hls';
        continue;
      }
      var provFast = null;
      if (typeof detectarProviderEmbedFull === 'function') provFast = detectarProviderEmbedFull(rp.url);
      if (!provFast && typeof detectarProviderEmbed === 'function') provFast = detectarProviderEmbed(rp.url);
      if (provFast) rp.provider = provFast;
      // hls_resolve se completa en formatearCapituloRespuesta con origin
      rp.tipo = rp.tipo || 'reproductor';
      
    }

    return {
      success: true,
      fuente: 'doramasflix',
      source_id: '6',
      tipo: 'Capitulo',
      link: DORAMASFLIX_BASE + '/capitulos/' + epSlug,
      slug: slug,
      titulo: titulo + ' — ' + sN + 'x' + eN,
      titulo_serie: titulo,
      portada: portada,
      backdrop: backdrop,
      descripcion: descripcion,
      year: year,
      calificacion: calificacion,
      estado: estadoInfo.estado,
      temporada: sN,
      episodio: eN,
      reproductores: reproductores,
      embeds: reproductores.map(function (r) { return r.url; }),
      total: reproductores.length
    };
  }

  // ——— Serie / listado: todos los episodios de todas las temporadas ———
  var caps = [];
  if (serieId && !isMovie) {
    try {
      // Traer por temporada para cubrir todas (evita límites del API)
      var seasonsToFetch = [];
      for (var sn = 1; sn <= Math.max(totalSeasons, 1); sn++) seasonsToFetch.push(sn);
      // Si no sabemos cuántas, también pedir sin filtro de temporada
      if (!totalSeasons || totalSeasons < 1) seasonsToFetch = [null];

      var seenEp = Object.create(null);
      for (var si = 0; si < seasonsToFetch.length; si++) {
        var list = await doramasflixListarEpisodios(serieId, seasonsToFetch[si]);
        for (var li = 0; li < list.length; li++) {
          var ep = list[li];
          if (!ep) continue;
          var key = (ep.season_number || 1) + 'x' + (ep.episode_number || 0);
          if (seenEp[key]) continue;
          seenEp[key] = true;
          caps.push({
            temporada: Number(ep.season_number) || 1,
            episodio: Number(ep.episode_number) || 0,
            slug: ep.slug || (slug + '-' + key),
            link: DORAMASFLIX_BASE + '/capitulos/' + (ep.slug || (slug + '-' + key)),
            titulo: ep.name_es || ep.name || ('T' + (ep.season_number || 1) + 'E' + (ep.episode_number || 0)),
            episode_id: ep._id,
            air_date: ep.air_date || null,
            still: posterTmdbPath(ep.still_path),
            reproductores: [],
            embeds: []
          });
        }
      }
      // Si por temporada no trajo nada, intentar sin filtro
      if (!caps.length) {
        var allEps = await doramasflixListarEpisodios(serieId, null);
        for (var ai = 0; ai < allEps.length; ai++) {
          var ep2 = allEps[ai];
          if (!ep2) continue;
          caps.push({
            temporada: Number(ep2.season_number) || 1,
            episodio: Number(ep2.episode_number) || 0,
            slug: ep2.slug,
            link: DORAMASFLIX_BASE + '/capitulos/' + ep2.slug,
            titulo: ep2.name_es || ep2.name || '',
            episode_id: ep2._id,
            still: posterTmdbPath(ep2.still_path),
            reproductores: [],
            embeds: []
          });
        }
      }
    } catch (eList) { /* ok */ }
  }

  caps.sort(function (a, b) {
    if (a.temporada !== b.temporada) return a.temporada - b.temporada;
    return a.episodio - b.episodio;
  });

  var byT = Object.create(null);
  for (var k = 0; k < caps.length; k++) {
    var t = caps[k].temporada;
    if (!byT[t]) byT[t] = [];
    byT[t].push(caps[k]);
  }
  var temps = Object.keys(byT).map(Number).sort(function (a, b) { return a - b; }).map(function (tn) {
    return { temporada: tn, total_episodios: byT[tn].length, episodios: byT[tn] };
  });

  return {
    success: true,
    fuente: 'doramasflix',
    source_id: '6',
    tipo: isMovie ? 'Pelicula' : 'Serie',
    link: detailUrl,
    slug: slug,
    titulo: titulo,
    titulo_original: tituloOrig,
    portada: portada,
    backdrop: backdrop,
    descripcion: descripcion,
    year: year,
    calificacion: calificacion,
    votos: detail.rating_count || null,
    tmdb_id: detail.tmdb_id || null,
    estado: estadoInfo.estado,
    en_emision: estadoInfo.en_emision,
    finalizado: estadoInfo.finalizado,
    generos: generos,
    genero: generos.length ? generos.join(', ') : null,
    total_episodios: totalEpsMeta || caps.length,
    total_temporadas: Math.max(totalSeasons, temps.length || 1),
    temporadas: temps.length ? temps : [{ temporada: 1, total_episodios: 0, episodios: [] }],
    total: 0,
    embeds: [],
    reproductores: [],
    descargas: []
  };
}




function streamxhdHeaders() {
  return {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'es-ES,es;q=0.9',
    Referer: STREAMXHD_BASE + '/'
  };
}

/** Normaliza hora "2026-09-09 08:00" → "08:00" + fecha */
function streamxhdParseTime(timeStr) {
  var s = String(timeStr || '').trim();
  var m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2})/);
  if (m) return { fecha: m[1], hora: m[2].length === 4 ? '0' + m[2] : m[2] };
  var h = s.match(/(\d{1,2}:\d{2})/);
  return { fecha: null, hora: h ? h[1] : null };
}


function streamxhdEventStartMs(timeStr, tz) {
  var s = String(timeStr || '').trim();
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/);
  if (!m) return null;
  var offsetH = -5; // America/Lima por defecto
  var t = String(tz || '').toLowerCase();
  if (/mexico|mexico_city/.test(t)) offsetH = -6;
  if (/argentina|buenos_aires/.test(t)) offsetH = -3;
  if (/madrid|europe\/madrid/.test(t)) offsetH = 1;
  if (/lima|bogota|quito/.test(t)) offsetH = -5;
  var y = +m[1], mo = +m[2] - 1, d = +m[3], h = +m[4], mi = +m[5];
  return Date.UTC(y, mo, d, h - offsetH, mi, 0);
}

function streamxhdEstadoEvento(ev) {
  var startMs = streamxhdEventStartMs(ev.time, ev.timezone);
  if (startMs == null) return 'desconocido';
  var now = Date.now();
  var durMin = parseInt(ev.duration, 10);
  if (!isFinite(durMin) || durMin <= 0) durMin = 130;
  var extra = parseInt(ev.extraTime, 10) || 0;
  var endMs = startMs + (durMin + extra) * 60 * 1000;
  var prontoMs = 6 * 60 * 60 * 1000;

  if (now > endMs) return 'finalizado';
  if (now >= startMs && now <= endMs) return 'en_vivo';
  if (now < startMs && startMs - now <= prontoMs) return 'pronto';
  if (now < startMs) return 'proximamente';
  return 'finalizado';
}
/**
 * GET /8/agenda — todos los eventos de streamxhd (fútbol y más deportes)
 * Misma forma que /7/agenda para el front.
 */
async function listarStreamxhdAgenda() {
  var res = await fetch(STREAMXHD_BASE + '/eventos.json', {
    headers: streamxhdHeaders()
  });
  if (!res.ok) throw new Error('StreamXHD eventos HTTP ' + res.status);
  var data = await res.json();
  var sports = (data && data.sports) || [];
  var out = [];
  var updated = (data && data.updated) || null;

  for (var si = 0; si < sports.length; si++) {
    var sport = sports[si] || {};
    var leagues = sport.leagues || [];
    for (var li = 0; li < leagues.length; li++) {
      var league = leagues[li] || {};
      var events = league.events || [];
      for (var ei = 0; ei < events.length; ei++) {
        var ev = events[ei] || {};      
        var estadoEv = streamxhdEstadoEvento(ev);
        if (estadoEv !== 'en_vivo' && estadoEv !== 'pronto') continue;
        var th = streamxhdParseTime(ev.time);
        var servers = Array.isArray(ev.servers) ? ev.servers : [];
        var reproductores = [];
        var seen = Object.create(null);

        for (var ri = 0; ri < servers.length; ri++) {
          var srv = servers[ri] || {};
          if (srv.active === false) continue;
          var url = String(srv.url || '').trim();
          if (!url || seen[url]) continue;
          seen[url] = 1;
          if (url.indexOf('http') !== 0) {
            url = STREAMXHD_BASE + (url.charAt(0) === '/' ? url : '/' + url);
          }
          reproductores.push({
            servidor: srv.name || 'Server',
            calidad: srv.quality || null,
            url: url,
            tipo: srv.type || 'iframe',
            logo: srv.channelLogo || null,
            fuente: 'streamxhd'
          });
        }

        // Portada: imagen del evento > logos equipos > logo liga
        var portada =
          ev.image ||
          league.image ||
          league.logo ||
          ev.logo ||
          null;
        // Si no hay, el front puede usar homeLogo/awayLogo

        out.push({
          id: null,
          titulo: ev.title || (ev.homeTeam && ev.awayTeam ? ev.homeTeam + ' vs ' + ev.awayTeam : 'Evento'),
          liga: ev.code || league.name || sport.name || null,
          liga_nombre: ev.league || league.name || null,
          deporte: sport.name || sport.id || null,
          deporte_icono: sport.icon || null,
          fecha: th.fecha,
          hora: th.hora,
          hora_fuente: th.hora,
          status: estadoEv,   // "en_vivo" | "pronto"
          fecha_hora: ev.time || null,
          timezone: ev.timezone || 'America/Lima',
          pais: null,
          portada: portada,
          home_team: ev.homeTeam || null,
          away_team: ev.awayTeam || null,
          home_logo: ev.homeLogo || null,
          away_logo: ev.awayLogo || null,
          duration: ev.duration != null ? ev.duration : null,
          tipo: 'Evento',
          fuente: 'streamxhd',
          source_id: '8',
          reproductores: reproductores,
          embeds: reproductores.map(function (r) { return r.url; }),
          total: reproductores.length,
          link: STREAMXHD_BASE + '/',
          agenda_order: ev.agendaOrder != null ? ev.agendaOrder : null
        });
      }
    }
  }

  // Orden por fecha+hora
  out.sort(function (a, b) {
    var ka = String(a.fecha_hora || a.fecha || '') + ' ' + String(a.hora || '');
    var kb = String(b.fecha_hora || b.fecha || '') + ' ' + String(b.hora || '');
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });

  return {
    success: true,
    fuente: 'streamxhd',
    source_id: '8',
    tipo: 'Agenda',
    fecha: null,
    fecha_texto: updated ? ('Actualizado: ' + updated) : null,
    updated: updated,
    link: STREAMXHD_BASE + '/',
    actualizado: true,
    items: out,
    total: out.length
  };
}

/** GET /8/canales — canales 24/7 */
async function listarStreamxhdCanales() {
  var res = await fetch(STREAMXHD_BASE + '/canales/canales.json', {
    headers: streamxhdHeaders()
  });
  if (!res.ok) throw new Error('StreamXHD canales HTTP ' + res.status);
  var data = await res.json();
  var list = Array.isArray(data) ? data : (data.canales || data.channels || data.items || []);
  var out = [];

  for (var i = 0; i < list.length; i++) {
    var c = list[i] || {};
    var nombre = c.name || c.nombre || c.title || c.canal || null;
    var slug = c.slug || c.id || (nombre ? String(nombre).toLowerCase().replace(/\s+/g, '-') : null);
    var portada = c.logo || c.image || c.portada || c.icon || null;
    var url =
      c.url ||
      c.stream ||
      c.embed ||
      (c.servers && c.servers[0] && (c.servers[0].url || c.servers[0])) ||
      null;
    if (url && String(url).indexOf('http') !== 0) {
      url = STREAMXHD_BASE + (String(url).charAt(0) === '/' ? url : '/' + url);
    }

    if (!nombre && !url) continue;
    out.push({
      titulo: nombre,
      slug: slug,
      link: STREAMXHD_BASE + '/canales/',
      portada: portada,
      stream_url: url,
      url: url,
      tipo: 'Canal',
      fuente: 'streamxhd',
      source_id: '8'
    });
  }
  return out;
}

// ======================================================
// FUTBOL LIBRE TV HD (7)
// Canales en vivo + agenda
// https://futbollibres.st/
// ======================================================
function futbolLibreHeaders() {
  return {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
    'Referer': FUTBOLLIBRE_BASE + '/'
  };
}

function b64DecodeUtf8(str) {
  try {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    if (typeof atob === 'function') {
      var bin = atob(s);
      try {
        return decodeURIComponent(escape(bin));
      } catch (e1) {
        return bin;
      }
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(s, 'base64').toString('utf8');
    }
  } catch (e) {}
  return null;
}

function decodeFutbollibreEmbedIframe(iframePath) {
  if (!iframePath) return null;
  var m = String(iframePath).match(/[?&]r=([^&]+)/);
  if (!m) {
    if (String(iframePath).indexOf('http') === 0) return iframePath;
    return FUTBOLLIBRE_BASE + (iframePath.charAt(0) === '/' ? iframePath : '/' + iframePath);
  }
  return b64DecodeUtf8(decodeURIComponent(m[1]));
}

/** GET /7/canales — todos los canales deportivos en vivo */
/** GET /7/canales — lista desde home /en-vivo/* (futbollibrefullhd.org) */
async function listarFutbollibreCanales() {
  var res = await fetch(FUTBOLLIBRE_BASE + '/', {
    headers: Object.assign({}, futbolLibreHeaders(), {
      Accept: 'text/html',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/122.0.0.0 Safari/537.36'
    })
  });
  if (!res.ok) throw new Error('FutbolLibre canales HTTP ' + res.status);
  var html = await res.text();

  var out = [];
  var seen = Object.create(null);
  var re = /href=["'](\/en-vivo\/([^"'\/?#]+))["']/gi;
  var m;
  while ((m = re.exec(html)) !== null) {
    var path = m[1];
    var slug = String(m[2] || '').toLowerCase().trim();
    if (!slug || seen[slug]) continue;
    seen[slug] = 1;

    var portada = FUTBOLLIBRE_IMG_DEFAULT;
    var around = html.slice(Math.max(0, m.index - 500), m.index + 500);
    var im = around.match(/(?:src|data-src)=["']([^"']+\.(?:webp|png|jpg|jpeg|svg))["']/i);
    if (im) {
      portada = im[1];
      if (portada.indexOf('http') !== 0) {
        portada = FUTBOLLIBRE_BASE + (portada.charAt(0) === '/' ? portada : '/' + portada);
      }
    }

    var titulo = slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, function (c) {
      return c.toUpperCase();
    });
    var alt = around.match(/alt=["']([^"']+)["']/i);
    if (alt && alt[1] && alt[1].length > 2) titulo = alt[1].replace(/\s+/g, ' ').trim();

    out.push({
      titulo: titulo,
      slug: slug,
      link: FUTBOLLIBRE_BASE + '/en-vivo/' + slug,
      portada: portada,
      stream_url: null,
      url: null,
      tipo: 'Canal',
      fuente: 'futbollibre',
      source_id: '7'
    });
  }
  return out;
}

/** GET /7/agenda — API diaries.json (futbollibrefullhd.org → api.wqxag.com) */
async function listarFutbollibreAgenda() {
  function decodeB64Url(b64) {
    try {
      var s = String(b64 || '').replace(/-/g, '+').replace(/_/g, '/');
      while (s.length % 4) s += '=';
      var bin = atob(s);
      try { return decodeURIComponent(escape(bin)); } catch (e1) { return bin; }
    } catch (e) { return null; }
  }

  function absPlay(u) {
    u = String(u || '').trim();
    if (!u || u === '#') return null;
    if (u.indexOf('http') === 0) return u;
    if (u.charAt(0) === '/') return FUTBOLLIBRE_BASE + u;
    return FUTBOLLIBRE_BASE + '/' + u;
  }

  function attrs(item) {
    if (!item) return {};
    return item.attributes || item;
  }

  var apiUrl = (typeof FUTBOLLIBRE_AGENDA_API !== 'undefined' && FUTBOLLIBRE_AGENDA_API)
    ? FUTBOLLIBRE_AGENDA_API
    : 'https://api.wqxag.com/diaries.json';

  var res = await fetch(apiUrl, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/122.0.0.0 Safari/537.36'
    }
  });
  if (!res.ok) throw new Error('FutbolLibre agenda API HTTP ' + res.status);
  var payload = await res.json();
  var rows = Array.isArray(payload) ? payload
    : (Array.isArray(payload.data) ? payload.data : []);

  var hoy = new Date();
  var yyyy = hoy.getUTCFullYear();
  var mm = String(hoy.getUTCMonth() + 1).padStart(2, '0');
  var dd = String(hoy.getUTCDate()).padStart(2, '0');
  // Usar fecha local America/Mexico_City aproximada UTC-6
  try {
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(hoy);
    var map = {};
    parts.forEach(function (p) { map[p.type] = p.value; });
    yyyy = map.year; mm = map.month; dd = map.day;
  } catch (eTz) {}
  var hoyStr = yyyy + '-' + mm + '-' + dd;

  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var a = attrs(rows[i]);
    var fecha = String(a.date_diary || a.date || '').slice(0, 10);
    // Preferir partidos de hoy; si no hay fecha, incluir
    if (fecha && fecha !== hoyStr) {
      // incluir ±1 día por huso
      var t0 = Date.parse(hoyStr + 'T12:00:00Z');
      var t1 = Date.parse(fecha + 'T12:00:00Z');
      if (isFinite(t0) && isFinite(t1) && Math.abs(t0 - t1) > 36 * 3600 * 1000) continue;
    }

    var titulo = String(a.diary_description || a.title || a.name || '').replace(/\s+/g, ' ').trim();
    if (!titulo) continue;

    var horaRaw = String(a.diary_hour || a.hour || '').trim();
    var hora = null;
    var hm = horaRaw.match(/(\d{1,2}):(\d{2})/);
    if (hm) hora = (hm[1].length < 2 ? '0' : '') + parseInt(hm[1], 10) + ':' + hm[2];

    var ligaNombre = null;
    var ligaCode = 'GEN';
    try {
      var country = a.country && (a.country.data ? attrs(a.country.data) : a.country);
      if (country && country.name) {
        ligaNombre = country.name;
        ligaCode = String(country.name).slice(0, 3).toUpperCase();
      }
    } catch (eC) {}
    // Prefijo tipo "Torneo: equipos"
    var tm = titulo.match(/^([^:]+):\s*(.+)$/);
    if (tm) {
      ligaNombre = ligaNombre || tm[1].trim();
      // keep full title
    }

    var home_team = null, away_team = null;
    var vs = titulo.match(/(.+?)\s+vs\.?\s+(.+)/i);
    if (vs) {
      home_team = vs[1].replace(/^[^:]+:\s*/, '').trim();
      away_team = vs[2].trim();
    }

    var reproductores = [];
    var seen = Object.create(null);
    var embeds = [];
    if (a.embeds && Array.isArray(a.embeds.data)) embeds = a.embeds.data;
    else if (Array.isArray(a.embeds)) embeds = a.embeds;

    for (var j = 0; j < embeds.length; j++) {
      var ea = attrs(embeds[j]);
      var nombre = String(ea.embed_name || ea.name || 'Server').trim();
      var iframePath = String(ea.embed_iframe || ea.iframe || ea.url || '').trim();
      var playUrl = null;
      var rm = iframePath.match(/[?&]r=([^&]+)/i);
      if (rm) {
        try {
          playUrl = decodeB64Url(decodeURIComponent(rm[1]));
        } catch (eD) {
          playUrl = decodeB64Url(rm[1]);
        }
      }
      if (!playUrl) playUrl = absPlay(iframePath);
      if (!playUrl || seen[playUrl]) continue;
      seen[playUrl] = 1;
      reproductores.push({
        servidor: nombre,
        calidad: null,
        url: playUrl,
        embed: playUrl
      });
    }

    // Portada país / logo
    var portada = FUTBOLLIBRE_IMG_DEFAULT;
    try {
      var imgCdn = (typeof FUTBOLLIBRE_IMG_CDN !== 'undefined' && FUTBOLLIBRE_IMG_CDN) ? FUTBOLLIBRE_IMG_CDN : 'https://img.wqxag.com';
      var country = a.country && (a.country.data ? attrs(a.country.data) : a.country);
      var img = country && country.image && (country.image.data ? attrs(country.image.data) : country.image);
      if (img && img.url) {
        portada = img.url.indexOf('http') === 0 ? img.url : imgCdn + img.url;
      }
    } catch (eImg) {}

    out.push({
      titulo: titulo,
      hora: hora,
      hora_fuente: horaRaw || null,
      fecha: fecha || hoyStr,
      liga: ligaCode,
      liga_nombre: ligaNombre,
      home_team: home_team,
      away_team: away_team,
      portada: portada,
      logo_home: null,
      logo_away: null,
      reproductores: reproductores,
      embeds: reproductores,
      status: 'programado',
      fuente: 'futbollibre',
      source_id: '7',
      link: FUTBOLLIBRE_BASE + '/agenda'
    });
  }

  // Orden por hora
  out.sort(function (a, b) {
    var ha = String(a.hora || '99:99');
    var hb = String(b.hora || '99:99');
    return ha < hb ? -1 : ha > hb ? 1 : 0;
  });

  var fechaTexto = 'Agenda · ' + hoyStr;
  return {
    success: true,
    fuente: 'futbollibre',
    source_id: '7',
    tipo: 'Agenda',
    fecha: hoyStr,
    fecha_texto: fechaTexto,
    items: out,
    total: out.length,
    link: FUTBOLLIBRE_BASE + '/agenda',
    actualizado: true
  };
}


async function scrapearFutbollibreCanal(slugOrUrl) {
  var slug = String(slugOrUrl || '').trim();
  if (slug.indexOf('http') === 0) {
    var mm =
      slug.match(/\/en-vivo\/([^\/\?#]+)/i) ||
      slug.match(/\/canales-vivo\/([^\/\?#]+?)(?:\.html)?(?:[?#]|$)/i);
    slug = mm ? decodeURIComponent(mm[1]).replace(/\.html$/i, '') : slug;
  }
  slug = slug.replace(/\.html$/i, '');
  if (!slug) throw new Error('FutbolLibre: falta slug del canal');

  var detailUrl = FUTBOLLIBRE_BASE + '/en-vivo/' + encodeURIComponent(slug);
  var res = await fetch(detailUrl, {
    headers: Object.assign({}, futbolLibreHeaders(), {
      Accept: 'text/html',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/122.0.0.0 Safari/537.36'
    })
  });
  // fallback legado
  if (!res.ok) {
    detailUrl = FUTBOLLIBRE_BASE + '/canales-vivo/' + encodeURIComponent(slug) + '.html';
    res = await fetch(detailUrl, { headers: futbolLibreHeaders() });
  }
  if (!res.ok) throw new Error('FutbolLibre canal HTTP ' + res.status);
  var html = await res.text();

  var titulo =
    (html.match(/<h1[^>]*>([^<]+)/i) || [])[1] ||
    (html.match(/<title>([^<]+)/i) || [])[1] ||
    slug.replace(/-/g, ' ');
  titulo = String(titulo)
    .replace(/\s*\|\s*F[uú]tbol Libre.*$/i, '')
    .replace(/\s*-\s*F[uú]tbol Libre.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  var reproductores = [];
  var seen = Object.create(null);
  var reIframe = /<iframe[^>]+src=["']([^"']+)["']/gi;
  var im;
  while ((im = reIframe.exec(html)) !== null) {
    var src = String(im[1] || '').trim();
    if (!src || seen[src]) continue;
    seen[src] = 1;
    reproductores.push({
      servidor: 'Stream',
      calidad: null,
      url: src,
      embed: src
    });
  }

  return {
    success: true,
    fuente: 'futbollibre',
    source_id: '7',
    tipo: 'Canal',
    titulo: titulo,
    slug: slug,
    link: FUTBOLLIBRE_BASE + '/en-vivo/' + slug,
    portada: FUTBOLLIBRE_IMG_DEFAULT,
    reproductores: reproductores,
    embeds: reproductores
  };
}


async function buscarJkanime(query) {
  var q = String(query || '').trim();
  if (!q) throw new Error('Jkanime: falta query');

  var url = JKANIME_BASE + '/buscar/' + encodeURIComponent(q);
  var res = await jkanimeFetch(url);
  if (!res.ok) throw new Error('Jkanime buscar HTTP ' + res.status);
  var html = await res.text();

  var out = [];
  var seen = Object.create(null);

  // Resultados: bloques class="anime__item"
  var partes = html.split('class="anime__item"');
  for (var pi = 1; pi < partes.length; pi++) {
    var block = partes[pi].slice(0, 2000);

    var hrefM = block.match(/href="(https:\/\/jkanime\.net\/([a-z0-9\-]+)\/)"/i);
    if (!hrefM) continue;

    var slug = hrefM[2];
    if (!slug || seen[slug]) continue;
    if (/^(buscar|genero|studio|temporada|idioma|dash|usuario|img|salir|directorio)$/i.test(slug)) continue;
    seen[slug] = true;

    var titleM = block.match(/class="title"[^>]*>([^<]+)/i) ||
      block.match(/<h5[^>]*>([^<]+)/i) ||
      block.match(/title="([^"]+)"/i);
    var titulo = titleM ? String(titleM[1]).replace(/\s+/g, ' ').trim() : slug.replace(/-/g, ' ');

    var imgM = block.match(/data-setbg="([^"]+)"/i) ||
      block.match(/src="(https:\/\/cdn\.jk[^"]+)"/i) ||
      block.match(/src="([^"]*animes\/image[^"]+)"/i);
    var portada = imgM ? imgM[1] : null;
    if (portada && portada.indexOf('http') !== 0) {
      portada = 'https://cdn.jkdesa.com/' + portada.replace(/^\/+/, '');
    }

    // HTML real: <ul><li>Concluido</li><li class="anime">Pelicula</li></ul>
    // El 1.er <li> es estado; el 2.º (o li.anime) es el tipo
    var tipoRaw = '';
    var typeM =
      block.match(/<li\s+class=["'][^"']*anime[^"']*["'][^>]*>\s*([^<]+)/i) ||
      block.match(/anime__item__text[\s\S]*?<ul>[\s\S]*?<li>[^<]*<\/li>\s*<li[^>]*>\s*([^<]+)/i) ||
      block.match(/<ul>\s*<li>[^<]*<\/li>\s*<li[^>]*>\s*([^<]+)/i);
    if (typeM) tipoRaw = String(typeM[1]).replace(/\s+/g, ' ').trim();
    // Si solo hay un li y es tipo conocido
    if (!tipoRaw) {
      var allLi = block.match(/<li[^>]*>\s*([^<]+)/gi) || [];
      for (var li = 0; li < allLi.length; li++) {
        var txt = String(allLi[li]).replace(/<[^>]+>/g, '').trim();
        if (/^(Serie|Pel[ií]cula|OVA|ONA|Especial|Movie|TV)$/i.test(txt)) {
          tipoRaw = txt;
          break;
        }
      }
    }
    var formatoJk = detectarFormatoAnime(titulo, tipoRaw, slug);
    var tipo = tipoDesdeFormatoAnime(formatoJk);
    if (/^ova$/i.test(tipoRaw)) tipo = 'OVA';
    else if (/^ona$/i.test(tipoRaw)) tipo = 'ONA';
    else if (/especial|special/i.test(tipoRaw)) tipo = 'Especial';
    else if (/pel[ií]cula|movie|film/i.test(tipoRaw)) tipo = 'Pelicula';
    else if (/serie|tv/i.test(tipoRaw)) tipo = 'Anime';
    else if (/\bfilm\b|movie|pelicula/i.test(slug) || /\bfilm\b|movie/i.test(titulo)) tipo = 'Pelicula';

    var kindPath = tipo === 'Pelicula' ? 'pelicula' : 'anime';

    out.push({
      title: titulo,
      titulo: titulo,
      slug: slug,
      url: 'https://moviezone.tvjz.workers.dev/5/' + kindPath + '/' + slug,
      link: JKANIME_BASE + '/' + slug + '/',
      portada: portada,
      source: 'jkanime',
      type: tipo,
      source_id: '5'
    });
  }

  // Tipo ya viene del 2.º <li> (Serie/OVA/Pelicula…). Solo completar si quedó vacío.
  var needTipo = false;
  for (var ni = 0; ni < out.length; ni++) {
    if (!out[ni].type || out[ni].type === 'Anime') { /* puede ser serie real; no forzar ficha */ }
  }
  // No hacer N requests extra: el listado ya trae el tipo
  return out;
}

/** Lee Tipo: de cada ficha JK (paralelo, máx 12) para type correcto en search */
async function enriquecerTiposBusquedaJkanime(lista) {
  if (!lista || !lista.length) return lista || [];
  var max = Math.min(lista.length, 12);
  var jobs = [];
  for (var i = 0; i < max; i++) {
    (function (item) {
      jobs.push((async function () {
        try {
          var res = await jkanimeFetch(JKANIME_BASE + '/' + encodeURIComponent(item.slug) + '/');
          if (!res.ok) return;
          var html = await res.text();
          var m =
            html.match(/<li\s+rel=["']tipo["'][^>]*>\s*<span>\s*Tipo:\s*<\/span>\s*([^<]+)/i) ||
            html.match(/<li\s+rel=["']tipo["'][^>]*>[\s\S]*?<span>\s*Tipo:\s*<\/span>\s*([^<]+)/i) ||
            html.match(/Tipo:<\/span>\s*([^<]+)/i);
          if (!m) return;
          var raw = String(m[1]).replace(/\s+/g, ' ').trim();
          var fmt = detectarFormatoAnime(item.title || item.titulo, raw, item.slug);
          var t = tipoDesdeFormatoAnime(fmt);
          if (/^ova$/i.test(raw)) t = 'OVA';
          else if (/^ona$/i.test(raw)) t = 'ONA';
          else if (/especial|special/i.test(raw)) t = 'Especial';
          else if (/pel[ií]cula|movie|film/i.test(raw)) t = 'Pelicula';
          else if (/serie|tv/i.test(raw)) t = 'Anime';
          item.type = t;
          // URL path: película → /pelicula/
          if (t === 'Pelicula') {
            item.url = 'https://moviezone.tvjz.workers.dev/5/pelicula/' + item.slug;
          }
        } catch (e) { /* ignore */ }
      })());
    })(lista[i]);
  }
  try { await Promise.all(jobs); } catch (eAll) {}
  return lista;
}

async function fetchJkanimeEpisodes(animeId, refererUrl, opts) {
  // Como AV1: total real + rango visible (ep_from/ep_to). Default 1–50 si total > 200.
  opts = opts || {};
  var RANGO_DEFAULT = 50;
  var epFrom = parseInt(opts.epFrom || opts.ep_from || 0, 10) || 0;
  var epTo = parseInt(opts.epTo || opts.ep_to || 0, 10) || 0;

  var pageRes = await jkanimeFetch(refererUrl || (JKANIME_BASE + '/'));
  var pageHtml = await pageRes.text();
  var csrf = (pageHtml.match(/name="csrf-token"\s+content="([^"]+)"/i) || [])[1] || '';
  var cookie = pageRes.headers.get('set-cookie') || '';
  var cookieHdr = '';
  try {
    if (typeof pageRes.headers.getSetCookie === 'function') {
      cookieHdr = pageRes.headers.getSetCookie().map(function (c) { return c.split(';')[0]; }).join('; ');
    } else if (cookie) {
      cookieHdr = cookie.split(/,(?=[^;]+?=)/).map(function (c) { return c.split(';')[0].trim(); }).join('; ');
    }
  } catch (eC) {}

  function thumbFrom(row) {
    if (!row || !row.image) return null;
    var img = String(row.image);
    if (/^https?:\/\//i.test(img)) return img;
    return 'https://cdn.jkdesa.com/assets/images/animes/video/image_thumb/' + img.replace(/^\/+/, '');
  }

  function parsePage(data) {
    if (!data) return { rows: [], lastPage: 1, total: 0, perPage: 16 };
    var rowsIn = Array.isArray(data) ? data : (Array.isArray(data.data) ? data.data : []);
    var list = [];
    for (var i = 0; i < rowsIn.length; i++) {
      var row = rowsIn[i] || {};
      var num = parseInt(row.number != null ? row.number : (row.episodio || row.episode), 10);
      if (!num) continue;
      var thumb = thumbFrom(row);
      list.push({
        episodio: num,
        episode: num,
        titulo: row.title || ('Episodio ' + num),
        id: row.id,
        image: thumb,
        back_img: thumb
      });
    }
    return {
      rows: list,
      lastPage: parseInt(data.last_page || data.lastPage || 1, 10) || 1,
      total: parseInt(data.total || 0, 10) || 0,
      perPage: parseInt(data.per_page || data.perPage || (list.length || 16), 10) || 16
    };
  }

  async function fetchPag(pagnum) {
    var url = JKANIME_BASE + '/ajax/episodes/' + animeId + '/' + pagnum;
    try {
      var epRes = await fetch(url, {
        method: 'POST',
        headers: jkanimeHeaders({
          'X-Requested-With': 'XMLHttpRequest',
          'X-CSRF-TOKEN': csrf,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Accept': 'application/json, text/javascript, */*; q=0.01',
          'Referer': refererUrl || (JKANIME_BASE + '/'),
          'Cookie': cookieHdr
        }),
        body: ''
      });
      if (!epRes.ok) return null;
      var raw = await epRes.text();
      try { return JSON.parse(raw); } catch (eJ) { return null; }
    } catch (e1) {
      return null;
    }
  }

  var all = [];
  var seenNums = {};
  function addRows(rows) {
    for (var ri = 0; ri < rows.length; ri++) {
      var num = rows[ri].episodio;
      if (!num || seenNums[num]) continue;
      seenNums[num] = true;
      all.push(rows[ri]);
    }
  }

  // Página 1 siempre: total real
  var data1 = await fetchPag(1);
  var parsed1 = parsePage(data1);
  var apiTotal = parsed1.total || 0;
  var perPage = parsed1.perPage || 16;
  if (apiTotal < 1) apiTotal = parsed1.rows.length || 0;

  // Rango pedido (MovieZone manda ep_from/ep_to al cambiar 51–100)
  if (!epFrom || epFrom < 1) epFrom = 1;
  if (!epTo || epTo < epFrom) {
    if (apiTotal > 200) {
      epTo = Math.min(apiTotal, RANGO_DEFAULT);
    } else {
      epTo = apiTotal || RANGO_DEFAULT;
    }
  }
  if (epTo > apiTotal && apiTotal > 0) epTo = apiTotal;
  if (epTo - epFrom > 99) epTo = epFrom + 99; // máx 100 por request

  // Páginas que cubren el rango (16 caps/página)
  var pageStart = Math.floor((epFrom - 1) / perPage) + 1;
  var pageEnd = Math.floor((epTo - 1) / perPage) + 1;
  if (pageStart < 1) pageStart = 1;
  if (pageEnd < pageStart) pageEnd = pageStart;
  if (pageEnd - pageStart > 10) pageEnd = pageStart + 10; // límite subrequests

  // Si el rango incluye la pág 1, usar data ya cargada
  if (pageStart === 1) {
    addRows(parsed1.rows);
    pageStart = 2;
  }

  for (var pag = pageStart; pag <= pageEnd; pag++) {
    var dataP = await fetchPag(pag);
    if (!dataP) continue;
    var pr = parsePage(dataP);
    if (pr.total > apiTotal) apiTotal = pr.total;
    addRows(pr.rows);
  }

  // Filtrar al rango pedido
  all = all.filter(function (ep) {
    var n = ep.episodio || 0;
    return n >= epFrom && n <= epTo;
  });
  all.sort(function (a, b) { return (a.episodio || 0) - (b.episodio || 0); });

  // Completar huecos solo si total API es coherente (no inventar 50 caps en ONA)
  var realCount = all.length;
  var fillHuecos = apiTotal > 0 && realCount > 0 && apiTotal <= realCount + 5;
  if (fillHuecos && (epTo - epFrom) <= 30) {
    var byNum = {};
    all.forEach(function (ep) { byNum[ep.episodio] = ep; });
    for (var fill = epFrom; fill <= epTo; fill++) {
      if (byNum[fill]) continue;
      byNum[fill] = {
        episodio: fill,
        episode: fill,
        titulo: 'Episodio ' + fill,
        id: null,
        image: null,
        back_img: null
      };
    }
    all = Object.keys(byNum).map(Number).sort(function (a, b) { return a - b; }).map(function (n) { return byNum[n]; });
  }
  if (apiTotal > realCount * 2 && realCount > 0 && realCount <= 24) {
    apiTotal = realCount;
  }
  all._jkTotal = apiTotal || realCount;
  all._jkEpFrom = epFrom;
  all._jkEpTo = epTo;
  return all;
}


function esDescargaJk(servidor, url) {
  var s = String(servidor || '').toLowerCase();
  var u = String(url || '').toLowerCase();
  if (/mediafire|mega\.nz|mega\.|google.?drive|drive\.google|zippyshare|1fichier|pixeldrain/i.test(s)) return true;
  if (/mediafire\.com|mega\.nz|drive\.google\.com|1fichier\.com|pixeldrain\.com/i.test(u)) return true;
  return false;
}

/**
 * Lee un campo del bloque meta de detalle JKanime:
 *   <li><span>Tipo:</span> Serie</li>
 *   <li><span>Generos:</span> <a>Accion</a>, ...</li>
 * Devuelve string, array de strings, o null.
 */
function parseMetaListaJk(html, label) {
  if (!html || !label) return null;
  var lab = String(label)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/[oó]/gi, '[oó]')
    .replace(/[eé]/gi, '[eé]')
    .replace(/[ií]/gi, '[ií]')
    .replace(/[uú]/gi, '[uú]')
    .replace(/[aá]/gi, '[aá]');
  var re = new RegExp(
    '<span[^>]*>\\s*' + lab + '\\s*:?\\s*</span>\\s*([\\s\\S]*?)</li>',
    'i'
  );
  var m = String(html).match(re);
  if (!m) return null;
  var chunk = m[1];
  var links = [];
  var reA = /<a[^>]*>([^<]+)<\/a>/gi;
  var am;
  while ((am = reA.exec(chunk))) {
    var t = String(am[1]).replace(/\s+/g, ' ').trim();
    if (t) links.push(t);
  }
  if (links.length) return links;
  var text = String(chunk)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  if (text.indexOf(',') !== -1) {
    return text.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  }
  return text;
}

/**
 * Base64 usado en servers[].remote de JKanime (URL del embed).
 * Soporta padding y URL-safe (-_).
 */
function b64DecodeJk(str) {
  try {
    var s = String(str || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!s) return '';
    while (s.length % 4) s += '=';
    if (typeof atob === 'function') {
      var bin = atob(s);
      try {
        return decodeURIComponent(escape(bin));
      } catch (e1) {
        return bin;
      }
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(s, 'base64').toString('utf8');
    }
  } catch (e) {}
  return '';
}

function parseJkanimeServers(html) {
  var reproductores = [];
  var descargas = [];
  var seen = {};

  function addRep(item) {
    if (!item || !item.url) return;
    var u = String(item.url).trim();
    if (!u || seen[u]) return;
    seen[u] = true;
    item.url = u;
    item.fuente = item.fuente || 'jkanime';
    reproductores.push(item);
  }

  // 1) JKPlayer oficial (como KoiFlix): iframe um / umv — poco o nada de ads del host
  // video[0] = '<iframe ... src="https://jkanime.net/jkplayer/um?e=...&t=...&op=..." ...'
  var reJkPlayer = /https?:\/\/jkanime\.net\/jkplayer\/(umv?|c\d+)\?[^"'\s<>]+/gi;
  var jm;
  var jkIdx = 0;
  while ((jm = reJkPlayer.exec(html)) !== null) {
    var jkUrl = jm[0].replace(/&amp;/g, '&');
    // cortar basura si el match se comió atributos
    jkUrl = jkUrl.replace(/["'\s].*$/, '');
    var kind = (jm[1] || 'um').toLowerCase();
    var label = kind === 'umv' ? 'JKPlayer (UMV)' : (kind.indexOf('c') === 0 ? 'JKPlayer (' + kind + ')' : 'JKPlayer');
    addRep({
      servidor: label,
      server: 'jkplayer',
      name: label,
      url: jkUrl,
      link: jkUrl,
      tipo: 'jkplayer',
      idioma: 'Español',
      language: 'ESPAÑOL',
      lang_code: 'ES',
      no_ads: true,
      preferente: jkIdx === 0
    });
    jkIdx++;
  }
  // src relativo /jkplayer/um?...
  var reJkRel = /(?:src=["']|jkplayer\/)((?:https?:\/\/jkanime\.net)?\/jkplayer\/(umv?|c\d+)\?[^"'\s<>]+)/gi;
  while ((jm = reJkRel.exec(html)) !== null) {
    var path = jm[1];
    if (path.indexOf('http') !== 0) path = JKANIME_BASE + (path.charAt(0) === '/' ? path : '/' + path);
    path = path.replace(/&amp;/g, '&').replace(/["'\s].*$/, '');
    if (!/jkplayer\/(umv?|c\d+)\?/i.test(path)) continue;
    addRep({
      servidor: 'JKPlayer',
      server: 'jkplayer',
      name: 'JKPlayer',
      url: path,
      link: path,
      tipo: 'jkplayer',
      idioma: 'Español',
      language: 'ESPAÑOL',
      lang_code: 'ES',
      no_ads: true
    });
  }

  // 2) servers[] clásico (Streamwish, Voe, Vidhide, etc.) — se mantienen igual
  var m = html.match(/var\s+servers\s*=\s*(\[[\s\S]*?\])\s*;/);
  if (m) {
    var arr;
    try { arr = JSON.parse(m[1]); } catch (e) { arr = null; }
    if (arr && arr.length) {
      for (var i = 0; i < arr.length; i++) {
        var s = arr[i] || {};
        var remote = b64DecodeJk(s.remote || '');
        if (remote) remote = String(remote).replace(/\s+/g, '').trim();
        if (!remote) continue;

        var item = {
          servidor: s.server || 'Server',
          server: String(s.server || 'server').toLowerCase(),
          name: s.server || 'Server',
          url: remote,
          link: remote,
          tipo: 'embed',
          fuente: 'jkanime'
        };
        if (s.size) item.size = s.size;

        if (esDescargaJk(item.servidor, item.url)) {
          item.tipo = 'download';
          if (!seen[item.url]) {
            seen[item.url] = true;
            descargas.push(item);
          }
        } else {
          addRep(item);
        }
      }
    }
  }

  return { reproductores: reproductores, descargas: descargas };
}



/** Detalle anime o capítulo */

/** IMDb para JKanime: Jikan→ani.zip; Cinemeta solo match estricto (evita pelis random) */
async function resolverImdbJkanime(det, slug) {
  if (!det) return {};
  var out = { imdb_id: null, mal_id: null, imdb_season: null };
  var queries = [];
  function addq(t) {
    t = String(t || '').replace(/\(\d{4}\)/g, '').trim();
    if (t.length >= 2 && queries.indexOf(t) === -1) queries.push(t);
  }
  addq(det.titulo);
  var alts = det.titulos_alternativos || {};
  addq(alts.ingles);
  addq(alts.sinonimos);
  addq(String(slug || '').replace(/-/g, ' '));

  var blob = (queries.join(' ') + ' ' + String(slug || '') + ' ' + String(det.tipo || '')).toLowerCase();
  // ¿Película / film / movie? (no serie TV)
  var esPeli =
    /pel[ií]cula|movie|film|pelicula/.test(String(det.tipo || '')) ||
    /(?:^|[\s\-])(movie|film|pelicula)(?:$|[\s\-])/.test(blob) ||
    /film[- ]z\b|movie\b/.test(blob);

  // ONA / OVA / Especial: no coger la serie TV padre
  var esCorto =
    /\b(ona|ova|especial|special)\b/i.test(String(det.tipo || '')) ||
    /\b(ona|ova|especial|special)\b/i.test(blob);

  // Temporadas conocidas de la misma serie IMDb (solo series, no pelis)
  if (!esPeli && /jujutsu|kaisen/.test(blob)) {
    out.imdb_id = 'tt12343534';
    if (/shimetsu|kaiyuu|culling|zenpen|3rd|season.?3|tercer/.test(blob)) out.imdb_season = 3;
    else if (/2nd|shibuya|kaigyoku|gyokusetsu|season.?2|segunda/.test(blob)) out.imdb_season = 2;
    else out.imdb_season = 1;
    return out;
  }

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // 1) Jikan → mal_id (películas: type=movie)
  var malId = null;
  for (var qi = 0; qi < Math.min(4, queries.length) && !malId; qi++) {
    try {
      var jurl =
        'https://api.jikan.moe/v4/anime?q=' + encodeURIComponent(queries[qi]) +
        '&limit=10' + (esPeli ? '&type=movie' : '');
      var jr = await fetch(jurl, { headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' } });
      if (!jr.ok) continue;
      var jd = await jr.json();
      var list = (jd && jd.data) || [];
      var qn = norm(queries[qi]);
      var best = null;
      var bestSc = -1;
      for (var i = 0; i < list.length; i++) {
        var a = list[i];
        if (!a) continue;
        var aType = String(a.type || '').toLowerCase();
        // Si buscamos peli, descartar TV; si serie, preferir TV
        if (esPeli && aType === 'tv') continue;
        if (!esPeli && (aType === 'movie' || aType === 'ova') && !/movie|film|ova/.test(qn)) {
          /* permitir ova si el query no es serie pura */
        }
        var names = [a.title, a.title_english, a.title_japanese].filter(Boolean).map(norm);
        var sc = 0;
        for (var j = 0; j < names.length; j++) {
          if (names[j] === qn) sc = Math.max(sc, 100);
          else if (names[j].indexOf(qn) !== -1 || qn.indexOf(names[j]) !== -1) sc = Math.max(sc, 60);
        }
        if (esPeli && (aType === 'movie' || aType === 'special')) sc += 25;
        if (typeof esCorto !== 'undefined' && esCorto) {
          if (aType === 'ona' || aType === 'ova' || aType === 'special') sc += 40;
          if (aType === 'tv') sc -= 50;
          var shortest = names.slice().sort(function (x, y) { return x.length - y.length; })[0] || '';
          if (qn.length >= shortest.length + 8 && aType === 'tv') sc -= 40;
        } else if (!esPeli && aType === 'tv') {
          sc += 15;
        }
        if (sc > bestSc) { bestSc = sc; best = a; }
      }
      var minScJk = (typeof esCorto !== 'undefined' && esCorto) ? 80 : 55;
      if (best && bestSc >= minScJk) malId = best.mal_id;
    } catch (eJ) {}
  }
  // Si peli y no hubo mal_id con type=movie, reintentar sin filtro (por si Jikan no marca movie)
  if (esPeli && !malId) {
    for (var qi2 = 0; qi2 < Math.min(3, queries.length) && !malId; qi2++) {
      try {
        var jurl2 = 'https://api.jikan.moe/v4/anime?q=' + encodeURIComponent(queries[qi2]) + '&limit=10';
        var jr2 = await fetch(jurl2, { headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' } });
        if (!jr2.ok) continue;
        var jd2 = await jr2.json();
        var list2 = (jd2 && jd2.data) || [];
        var qn2b = norm(queries[qi2]);
        var best2 = null, bestSc2b = -1;
        for (var i2 = 0; i2 < list2.length; i2++) {
          var a2 = list2[i2];
          if (!a2) continue;
          var t2 = String(a2.type || '').toLowerCase();
          if (t2 === 'tv') continue;
          var names2 = [a2.title, a2.title_english, a2.title_japanese].filter(Boolean).map(norm);
          var scb = 0;
          for (var j2 = 0; j2 < names2.length; j2++) {
            if (names2[j2] === qn2b) scb = Math.max(scb, 100);
            else if (names2[j2].indexOf(qn2b) !== -1 || qn2b.indexOf(names2[j2]) !== -1) scb = Math.max(scb, 60);
          }
          if (t2 === 'movie') scb += 30;
          if (scb > bestSc2b) { bestSc2b = scb; best2 = a2; }
        }
        if (best2 && bestSc2b >= 55) malId = best2.mal_id;
      } catch (eJ2) {}
    }
  }
  out.mal_id = malId || null;

  // 2) ani.zip
  if (malId) {
    try {
      var az = await fetch('https://api.ani.zip/mappings?mal_id=' + encodeURIComponent(malId), {
        headers: { Accept: 'application/json' }
      });
      if (az.ok) {
        var azd = await az.json();
        var m = (azd && azd.mappings) ? azd.mappings : azd;
        if (m && m.imdb_id && /^tt\d+$/i.test(String(m.imdb_id))) {
          out.imdb_id = String(m.imdb_id);
          var eps = azd.episodes;
          if (eps && typeof eps === 'object') {
            for (var ek in eps) {
              if (eps[ek] && eps[ek].seasonNumber != null) {
                out.imdb_season = Number(eps[ek].seasonNumber);
                break;
              }
            }
          }
          return out;
        }
      }
    } catch (eAz) {}
  }

  // 3) Cinemeta: películas → catalog/movie; series → catalog/series
  var cKinds = esPeli ? ['movie', 'series'] : ['series', 'movie'];
  for (var ck = 0; ck < cKinds.length; ck++) {
    var kind = cKinds[ck];
    for (var ci = 0; ci < Math.min(3, queries.length); ci++) {
      try {
        var curl =
          'https://v3-cinemeta.strem.io/catalog/' + kind + '/top/search=' +
          encodeURIComponent(queries[ci]) + '.json';
        var cr = await fetch(curl, { headers: { Accept: 'application/json', 'User-Agent': 'MovieZoneMeta/1.0' } });
        if (!cr.ok) continue;
        var cd = await cr.json();
        var metas = (cd && cd.metas) || [];
        var qn2 = norm(queries[ci]);
        var bestId = null;
        var bestSc2 = -1;
        for (var mi = 0; mi < metas.length; mi++) {
          var meta = metas[mi];
          if (!meta) continue;
          // En búsqueda de peli, no coger series
          if (esPeli && meta.type === 'series') continue;
          if (!esPeli && meta.type === 'movie') continue;
          var id = meta.imdb_id || meta.id;
          if (!id || !/^tt\d+$/i.test(String(id))) continue;
          var nm = norm(meta.name || meta.title || '');
          var sc2 = 0;
          if (nm === qn2) sc2 = 100;
          else if (nm.indexOf(qn2) === 0 || qn2.indexOf(nm) === 0) sc2 = 70;
          else if (nm.indexOf(qn2) !== -1 || qn2.indexOf(nm) !== -1) sc2 = 50;
          else continue;
          if (yearHintMatch(det.year, meta.releaseInfo)) sc2 += 25;
          if (sc2 > bestSc2) { bestSc2 = sc2; bestId = String(id); }
        }
        if (bestId && bestSc2 >= 70) {
          out.imdb_id = bestId;
          return out;
        }
      } catch (eC) {}
    }
  }
  return out;

  function yearHintMatch(y, releaseInfo) {
    if (!y || !releaseInfo) return false;
    return String(releaseInfo).indexOf(String(y).slice(0, 4)) !== -1;
  }
}


/**
 * Home JKanime — solo pestaña Animes de Programación + "Animes recientes"
 * recientes = episodios nuevos (Programación > Animes) — back_img still
 * agregados = títulos recién listados en "Animes recientes" — portada
 */
async function scrapearJkanimeHome() {
  var res = await jkanimeFetch(JKANIME_BASE + '/');
  if (!res.ok) throw new Error('Jkanime home HTTP ' + res.status);
  var html = await res.text();
  if (!html || html.length < 2000) throw new Error('Jkanime home vacío o bloqueado');

  // —— Programación → tab #animes (NO donghuas / ovas) ——
  var animesBlock = '';
  var mTab = html.match(/id="animes"[^>]*>([\s\S]*?)(?:id="donghuas"|id="ovas")/i);
  if (mTab) animesBlock = mTab[1];
  else {
    // fallback: primer bloque trending
    var mTr = html.match(/trending__anime[\s\S]*?id="animes"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<div class="tab-pane/i);
    if (mTr) animesBlock = mTr[1];
  }

  var recientes = [];
  var seenEp = Object.create(null);

  // Fecha relativa JK → ISO + etiqueta (America/Mexico_City)
  function jkNowParts() {
    try {
      var fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Mexico_City',
        year: 'numeric', month: '2-digit', day: '2-digit',
        weekday: 'short'
      });
      var parts = fmt.formatToParts(new Date());
      var get = function (t) {
        for (var i = 0; i < parts.length; i++) if (parts[i].type === t) return parts[i].value;
        return '';
      };
      return {
        iso: get('year') + '-' + get('month') + '-' + get('day'),
        y: parseInt(get('year'), 10),
        m: parseInt(get('month'), 10),
        d: parseInt(get('day'), 10)
      };
    } catch (e) {
      var n = new Date();
      var iso = n.toISOString().slice(0, 10);
      return { iso: iso, y: parseInt(iso.slice(0, 4), 10), m: parseInt(iso.slice(5, 7), 10), d: parseInt(iso.slice(8, 10), 10) };
    }
  }
  function jkAddDaysIso(iso, delta) {
    var p = String(iso).split('-');
    var dt = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10) + delta));
    var y = dt.getUTCFullYear();
    var m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    var d = String(dt.getUTCDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }
  function jkLabelFromIso(iso, todayIso) {
    if (!iso) return null;
    if (iso === todayIso) return 'Hoy';
    if (iso === jkAddDaysIso(todayIso, -1)) return 'Ayer';
    try {
      var p = iso.split('-');
      var dt = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10)));
      var lab = new Intl.DateTimeFormat('es-MX', {
        timeZone: 'UTC',
        weekday: 'long',
        day: 'numeric'
      }).format(dt);
      // "sábado, 19" → "Sábado 19"
      lab = lab.replace(',', '');
      return lab.charAt(0).toUpperCase() + lab.slice(1);
    } catch (e2) {
      return iso;
    }
  }
  function jkParseFechaRelativa(raw, today) {
    var t = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!t) return { fecha_iso: null, fecha_relativa: null };
    var low = t.toLowerCase();
    if (low === 'hoy') return { fecha_iso: today.iso, fecha_relativa: 'Hoy' };
    if (low === 'ayer') return { fecha_iso: jkAddDaysIso(today.iso, -1), fecha_relativa: 'Ayer' };
    // "Sábado 19" / "Viernes 18"
    var dm = t.match(/(\d{1,2})\s*$/);
    var dayNum = dm ? parseInt(dm[1], 10) : 0;
    if (dayNum >= 1 && dayNum <= 31) {
      var y = today.y;
      var m = today.m;
      // si el día es mayor que hoy, probablemente mes anterior
      if (dayNum > today.d) {
        m -= 1;
        if (m < 1) { m = 12; y -= 1; }
      }
      var iso = y + '-' + String(m).padStart(2, '0') + '-' + String(dayNum).padStart(2, '0');
      return { fecha_iso: iso, fecha_relativa: jkLabelFromIso(iso, today.iso) || t };
    }
    return { fecha_iso: null, fecha_relativa: t };
  }

  var todayMx = jkNowParts();

  // Parsear tarjeta por tarjeta (evita cruzar fechas entre items)
  var cardChunks = animesBlock.split(/class="[^"]*dir1[^"]*"/i);
  for (var ci = 0; ci < cardChunks.length; ci++) {
    var chunk = cardChunks[ci];
    var hm = chunk.match(/href="https:\/\/jkanime\.net\/([a-z0-9\-]+)\/(\d+)\/?"/i);
    if (!hm) continue;
    var slug = hm[1];
    var epNum = parseInt(hm[2], 10) || 0;
    var key = slug + '/' + epNum;
    if (seenEp[key]) continue;
    seenEp[key] = true;

    var backM = chunk.match(/src="(https:\/\/cdn\.jkdesa\.com\/assets\/images\/animes\/video\/[^"]+)"/i);
    var portM = chunk.match(/data-animepic="([^"]*)"/i);
    var altM = chunk.match(/alt="([^"]*)"/i);
    var epBM = chunk.match(/badge-primary">([^<]*)/i);
    // Solo el badge de fecha DENTRO de esta tarjeta
    var fecM = chunk.match(/badge-secondary">([\s\S]*?)<\/span>/i);
    var back = backM ? backM[1] : null;
    var portada = portM ? portM[1] : null;
    var alt = altM ? String(altM[1]).replace(/\s*-\s*\d+\s*$/, '').trim() : slug;
    var epBadge = epBM ? String(epBM[1]).replace(/\s+/g, ' ').trim() : (epNum ? ('Ep ' + epNum) : null);
    // Quitar <i class="ti ti-clock-hour-5"></i> y dejar solo Hoy / Ayer / Sábado 19
    var fechaRaw = '';
    if (fecM) {
      fechaRaw = String(fecM[1] || '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<[^>]+>/g, ' ')           // quita <i ...></i>
        .replace(/&nbsp;/gi, ' ')
        .replace(/&#\d+;/g, ' ')
        .replace(/\bti\b/gi, ' ')
        .replace(/clock-hour-\d+/gi, ' ')
        .replace(/tabler-icons[^\s]*/gi, ' ')
        .replace(/[^0-9A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    var parsed = jkParseFechaRelativa(fechaRaw, todayMx);
    // JK marca a veces "Ayer" cuando en LATAM ya es el día del capítulo → Ayer → Hoy
    var fechaIsoAdj = parsed.fecha_iso || null;
    var lowJk = String(fechaRaw || '').toLowerCase().trim();
    if (lowJk === 'ayer') {
      fechaIsoAdj = todayMx.iso; // forzar hoy (México)
    }
    var fechaLabel = fechaIsoAdj
      ? (jkLabelFromIso(fechaIsoAdj, todayMx.iso) || parsed.fecha_relativa)
      : (parsed.fecha_relativa || fechaRaw || null);
    if (lowJk === 'ayer') fechaLabel = 'Hoy';
    parsed.fecha_iso = fechaIsoAdj;
    var tituloAnime = alt || slug;

    recientes.push({
      title: tituloAnime + (epNum ? (' — Episodio ' + epNum) : ''),
      titulo: tituloAnime + (epNum ? (' — Episodio ' + epNum) : ''),
      titulo_anime: tituloAnime,
      slug: slug,
      episodio: epNum || null,
      number: epNum || null,
      url: 'https://moviezone.tvjz.workers.dev/5/anime/' + slug + (epNum ? ('/' + epNum) : ''),
      link: 'https://jkanime.net/' + slug + (epNum ? ('/' + epNum) : '') + '/',
      portada: portada,
      back_img: back,
      still: back,
      source: 'jkanime',
      type: 'Anime',
      tipo: 'Anime',
      source_id: '5',
      ep_badge: epBadge || (epNum ? ('Ep ' + epNum) : null),
      fecha: fechaLabel,
      fecha_relativa: fechaLabel,
      published_label: fechaLabel,
      fecha_iso: parsed.fecha_iso || null,
      fecha_jk: fechaRaw || null
    });
  }

  // —— Animes recientes (títulos agregados al catálogo) ——
  var agregados = [];
  var seenSlug = Object.create(null);
  var idxRec = html.search(/Animes\s+recientes/i);
  var chunkRec = idxRec >= 0 ? html.slice(idxRec, idxRec + 40000) : '';
  // cortar antes de siguiente bloque grande si existe
  var cut = chunkRec.search(/<\/section>|<footer|Programaci[oó]n|trending__/i);
  if (cut > 500) chunkRec = chunkRec.slice(0, cut);

  var itemRe = /custom_thumb_home"><a href="https:\/\/jkanime\.net\/([a-z0-9\-]+)\/?"><img src="([^"]+)"[^>]*alt="([^"]*)"[\s\S]*?badge[^>]*>([^<]*)<\/p>\s*<p class="badge[^>]*>([^<]*)<\/p>/gi;
  var im;
  while ((im = itemRe.exec(chunkRec)) !== null) {
    var slugA = im[1];
    if (seenSlug[slugA]) continue;
    seenSlug[slugA] = true;
    var portA = im[2];
    var tituloA = String(im[3] || slugA).trim();
    var estadoA = String(im[4] || '').replace(/\s+/g, ' ').trim();
    var formatoA = String(im[5] || '').replace(/\s+/g, ' ').trim();
    var tipoA = 'Anime';
    var fLow = formatoA.toLowerCase();
    if (/ova/i.test(fLow)) tipoA = 'OVA';
    else if (/ona/i.test(fLow)) tipoA = 'ONA';
    else if (/especial|special/i.test(fLow)) tipoA = 'Especial';
    else if (/pel[ií]cula|movie|film/i.test(fLow)) tipoA = 'Pelicula';
    var enEm = /emisi|airing|ongoing/i.test(estadoA);
    var fin = /conclu|finaliz|ended|finished/i.test(estadoA);
    agregados.push({
      title: tituloA,
      titulo: tituloA,
      slug: slugA,
      url: 'https://moviezone.tvjz.workers.dev/5/anime/' + slugA,
      link: 'https://jkanime.net/' + slugA + '/',
      portada: portA,
      estado: estadoA || null,
      en_emision: enEm,
      finalizado: fin,
      formato: formatoA || null,
      type: tipoA,
      tipo: tipoA,
      source: 'jkanime',
      source_id: '5'
    });
  }

  // Fallback agregados si regex falló
  if (!agregados.length && chunkRec) {
    var simpleRe = /custom_thumb_home"><a href="https:\/\/jkanime\.net\/([a-z0-9\-]+)\/?"><img src="([^"]+)"[^>]*alt="([^"]*)"/gi;
    var sm;
    while ((sm = simpleRe.exec(chunkRec)) !== null) {
      if (seenSlug[sm[1]]) continue;
      seenSlug[sm[1]] = true;
      agregados.push({
        title: String(sm[3] || sm[1]).trim(),
        titulo: String(sm[3] || sm[1]).trim(),
        slug: sm[1],
        url: 'https://moviezone.tvjz.workers.dev/5/anime/' + sm[1],
        link: 'https://jkanime.net/' + sm[1] + '/',
        portada: sm[2],
        type: 'Anime',
        tipo: 'Anime',
        source: 'jkanime',
        source_id: '5'
      });
    }
  }

  return {
    success: true,
    fuente: 'jkanime',
    source_id: '5',
    recientes: recientes,
    agregados: agregados,
    total_recientes: recientes.length,
    total_agregados: agregados.length
  };
}

async function scrapearJkanime(pageUrlOrSlug, opts) {
  opts = opts || {};
  var slug = String(pageUrlOrSlug || '').trim();
  if (slug.indexOf('http') === 0) {
    var mm = slug.match(/jkanime\.net\/([^\/\?#]+)/i);
    slug = mm ? decodeURIComponent(mm[1]) : slug;
  }
  slug = slug.replace(/\/$/, '');
  if (!slug) throw new Error('Jkanime: falta slug');

  var detailUrl = JKANIME_BASE + '/' + slug + '/';
  var epNum = opts.episode ? parseInt(opts.episode, 10) : null;

  // --- CAPÍTULO ---
  if (epNum && epNum > 0) {
    var epUrl = JKANIME_BASE + '/' + slug + '/' + epNum + '/';
    var epRes = await jkanimeFetch(epUrl);
    if (!epRes.ok) throw new Error('Jkanime episodio HTTP ' + epRes.status);
    var epHtml = await epRes.text();
    var tituloEp =
      (epHtml.match(/<title>([^<]+)/i) || [])[1] ||
      (slug + ' ' + epNum);
    tituloEp = String(tituloEp).split('—')[0].split('-')[0].trim();

    var parsed = parseJkanimeServers(epHtml);
    var reps = parsed.reproductores || [];
    // JKPlayer primero si existe
    reps.sort(function (a, b) {
      var aj = (a.tipo === 'jkplayer' || /jkplayer/i.test(a.url || '')) ? 0 : 1;
      var bj = (b.tipo === 'jkplayer' || /jkplayer/i.test(b.url || '')) ? 0 : 1;
      return aj - bj;
    });
    // Thumb del episodio si aparece en la página
    var backEp = null;
    var thM =
      epHtml.match(/cdn\.jkdes[ua]\.com\/assets\/images\/animes\/video\/image_thumb\/(jkvideo_[a-f0-9]+\.(?:jpg|jpeg|png|webp))/i) ||
      epHtml.match(/cdn\.jkdes[ua]\.com\/assets\/images\/animes\/video\/image_thumb\/([^"'\s>]+)/i);
    if (thM) {
      backEp = 'https://cdn.jkdesa.com/assets/images/animes/video/image_thumb/' + thM[1];
    }
    var outCap = {
      success: true,
      fuente: 'jkanime',
      source_id: '5',
      tipo: 'Capitulo',
      link: epUrl,
      slug: slug,
      titulo: tituloEp,
      temporada: 1,
      episodio: epNum,
      total: reps.length,
      embeds: reps.map(function (r) { return r.url; }),
      reproductores: reps,
      descargas: parsed.descargas || [],
      url_extract: (opts.requestUrl ? (function () { try { return new URL(opts.requestUrl).origin; } catch (e) { return ''; } })() : '') + '/5/anime/' + slug + '/' + epNum
    };
    if (backEp) {
      outCap.back_img = backEp;
      outCap.still = backEp;
    }
    return outCap;/*
    return {
      success: true,
      fuente: 'jkanime',
      source_id: '5',
      tipo: 'Capitulo',
      link: epUrl,
      slug: slug,
      titulo: tituloEp,
      episodio: epNum,
      episode: epNum,
      temporada: 1,
      season: 1,
      reproductores: reps,
      embeds: reps.map(function (r) { return r.url; }),
      total: reps.length,
      url_extract: 'https://moviezone.tvjz.workers.dev/5/anime/' + slug + '/' + epNum
    };*/
  }

  // --- DETALLE ANIME ---
  var res = await jkanimeFetch(detailUrl);
  if (!res.ok) throw new Error('Jkanime detalle HTTP ' + res.status);
  var html = await res.text();

  var titulo =
    (html.match(/property="og:title"\s+content="([^"]+)"/i) || [])[1] ||
    (html.match(/<title>([^<]+)/i) || [])[1] ||
    slug;
  titulo = String(titulo)
    .replace(/\s*[-–—|]\s*anime.*$/i, '')
    .replace(/\s*online.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  var portada =
    (html.match(/property="og:image"\s+content="([^"]+)"/i) || [])[1] ||
    null;

  var descripcion =
    (html.match(/<p\s+class=["']scroll["'][^>]*>([\s\S]*?)<\/p>/i) || [])[1] ||
    (html.match(/name="description"\s+content="([^"]+)"/i) || [])[1] ||
    '';
  descripcion = String(descripcion)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

  var tipo = parseMetaListaJk(html, 'Tipo');
  if (Array.isArray(tipo)) tipo = tipo[0];
  tipo = tipo || 'Anime';

  var generos = parseMetaListaJk(html, 'Generos') || parseMetaListaJk(html, 'Géneros') || [];
  if (typeof generos === 'string') generos = generos.split(',').map(function (g) { return g.trim(); }).filter(Boolean);

  var studios = parseMetaListaJk(html, 'Studios') || parseMetaListaJk(html, 'Studio');
  var temporada = parseMetaListaJk(html, 'Temporada');
  if (Array.isArray(temporada)) temporada = temporada[0];
  var demografia = parseMetaListaJk(html, 'Demografia') || parseMetaListaJk(html, 'Demografía');
  if (Array.isArray(demografia)) demografia = demografia[0];
  var idiomas = parseMetaListaJk(html, 'Idiomas') || parseMetaListaJk(html, 'Idioma');
  if (typeof idiomas === 'string') idiomas = [idiomas];

  var episodiosMeta = parseMetaListaJk(html, 'Episodios');
  if (Array.isArray(episodiosMeta)) episodiosMeta = episodiosMeta[0];
  var duracion = parseMetaListaJk(html, 'Duracion') || parseMetaListaJk(html, 'Duración');
  if (Array.isArray(duracion)) duracion = duracion[0];
  var emitido = parseMetaListaJk(html, 'Emitido');
  if (Array.isArray(emitido)) emitido = emitido[0];

  var estado = null;
  var estM = html.match(/Estado:<\/span>\s*<div[^>]*>([^<]+)/i) ||
    html.match(/Estado:<\/span>\s*([^<]+)/i);
  if (estM) estado = estM[1].replace(/\s+/g, ' ').trim();

  var calidad = parseMetaListaJk(html, 'Calidad');
  if (Array.isArray(calidad)) calidad = calidad[0];

    // Puntuación: 8.73 (fuente JKanime)
  var calificacionFuente = null;
  var puntM =
    html.match(/Puntuaci[oó]n:<\/span>\s*([0-9]+(?:\.[0-9]+)?)/i) ||
    html.match(/Puntuaci[oó]n:<\/span>\s*([^<]+)/i) ||
    html.match(/Puntuaci[oó]n:\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (puntM) {
    var nP = parseFloat(String(puntM[1]).replace(',', '.').trim());
    if (!isNaN(nP) && nP >= 0 && nP <= 10) calificacionFuente = Math.round(nP * 100) / 100;
  }

  // títulos alternativos
  var titulos_alt = {};
  var altBlock = (html.match(/Titulos Alternativos[\s\S]{0,800}?related_div">([\s\S]*?)<\/div>/i) || [])[1] || '';
  var sinon = altBlock.match(/Sinonimos<\/b>\s*([^<]+)/i);
  var ingles = altBlock.match(/Ingles<\/b>\s*([^<]+)/i);
  var japones = altBlock.match(/Japones<\/b>\s*([^<]+)/i);
  if (sinon) titulos_alt.sinonimos = sinon[1].trim();
  if (ingles) titulos_alt.ingles = ingles[1].trim();
  if (japones) titulos_alt.japones = japones[1].trim();

  var animeId = (html.match(/ajax\/episodes\/(\d+)/) || html.match(/ajax\/search_episode\/(\d+)/) || [])[1] || null;

  var episodios = [];
  if (animeId) {
    try {
      episodios = await fetchJkanimeEpisodes(animeId, detailUrl, opts);
    } catch (eEp) {
      episodios = [];
    }
  }
  // fallback: si no hay lista, al menos último cap visible
  if (!episodios.length) {
    var lastEp = html.match(new RegExp(slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/(\\d+)/'));
    // mejor: todos los /slug/N/
    var reEp = new RegExp(slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/(\\d+)/', 'g');
    var nums = {};
    var em;
    while ((em = reEp.exec(html))) nums[em[1]] = 1;
    Object.keys(nums).map(Number).filter(Boolean).sort(function (a, b) { return a - b; }).forEach(function (n) {
      episodios.push({
        episodio: n,
        episode: n,
        titulo: 'Episodio ' + n,
        link: JKANIME_BASE + '/' + slug + '/' + n + '/',
        url: 'https://moviezone.tvjz.workers.dev/5/anime/' + slug + '/' + n
      });
    });
  } else {
        var jkTotal = parseInt(episodios._jkTotal, 10) || 0;
    var jkFrom = parseInt(episodios._jkEpFrom, 10) || 1;
    var jkTo = parseInt(episodios._jkEpTo, 10) || 0;
    episodios = episodios.map(function (ep) {
      var back = ep.back_img || ep.image || null;
      if (back && String(back).indexOf('http') !== 0) {
        back = 'https://cdn.jkdesa.com/assets/images/animes/video/image_thumb/' + String(back).replace(/^\/+/, '');
      }
      return Object.assign({}, ep, {
        link: JKANIME_BASE + '/' + slug + '/' + ep.episodio + '/',
        url: 'https://moviezone.tvjz.workers.dev/5/anime/' + slug + '/' + ep.episodio,
        back_img: back || ep.back_img || null,
        still: back || ep.still || null,
        image: back || ep.image || null
      });
    });
    // Solo el rango visible; total real en _jkTotal
    // ONA/OVA: no aceptar total inflado de la serie padre
    try {
      var tipoHintMap = String(tipoMetaJk || tipo || '').toLowerCase();
      if (/\b(ona|ova|especial|special)\b/.test(tipoHintMap) && episodios.length > 0 && episodios.length <= 24) {
        if (!jkTotal || jkTotal > episodios.length * 2) jkTotal = episodios.length;
      }
    } catch (_) {}
    episodios._jkTotal = jkTotal || episodios.length;
    episodios._jkEpFrom = jkFrom;
    episodios._jkEpTo = jkTo || episodios.length;
  }



  var enEmision = /emisi[oó]n|airing|ongoing/i.test(String(estado || ''));
  var finalizado = /final|conclu|ended|finished/i.test(String(estado || ''));

  // Último / próximo episodio (ficha en emisión)
  var ultimo_episodio = null;
  var ultimo_episodio_url = null;
  var proximo_episodio = null;
  var uepM = html.match(/Último episodio<\/b>\s*:\s*<a\s+href="([^"]+)"[^>]*id="uep"[^>]*>([\s\S]*?)<\/a>/i)
    || html.match(/Último episodio<\/b>\s*:\s*<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    || html.match(/Último episodio[\s\S]{0,40}?href="([^"]+)"[^>]*id="uep"[^>]*>([\s\S]*?)<\/a>/i);
  if (uepM) {
    ultimo_episodio_url = uepM[1].trim();
    ultimo_episodio = String(uepM[2]).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  var pxM = html.match(/Próximo episodio:\s*<\/b>\s*([^<]+)/i)
    || html.match(/Próximo episodio:<\/b>\s*([^<]+)/i)
    || html.match(/id="proxep"[^>]*>[\s\S]*?Próximo episodio:\s*<\/b>\s*([^<]+)/i);
  if (pxM) {
    proximo_episodio = String(pxM[1]).replace(/\s+/g, ' ').trim();
  }

  // Tipo: Pelicula | OVA | ONA | Especial | Anime (meta Tipo + slug/título)
  var tipoMetaJk = parseMetaListaJk(html, 'Tipo') || parseMetaListaJk(html, 'Type') || null;
  if (Array.isArray(tipoMetaJk)) tipoMetaJk = tipoMetaJk[0];
  var blobTipoJk = [tipoMetaJk, tipo, slug, titulo].map(function (x) { return String(x || ''); }).join(' ');
  var formatoJk = detectarFormatoAnime(titulo, tipoMetaJk || '', slug);
  // Si meta dice TV / Serie → Anime; si OVA/ONA/Pelicula → eso
  if (/ova\b/i.test(blobTipoJk) || formatoJk === 'OVA') tipo = 'OVA';
  else if (/\bona\b/i.test(blobTipoJk) || formatoJk === 'ONA') tipo = 'ONA';
  else if (/especial|special/i.test(blobTipoJk) || formatoJk === 'Especial') tipo = 'Especial';
  else if (
    /pel[ií]cula|movie|film/i.test(blobTipoJk) ||
    formatoJk === 'Pelicula' ||
    /\bfilm\b|movie|pelicula/i.test(String(slug || '')) ||
    /\bfilm\b|\bmovie\b/i.test(String(titulo || ''))
  ) tipo = 'Pelicula';
  else tipo = 'Anime';
  var esPeliculaJk = (tipo === 'Pelicula');
  // OVA/ONA/Especial: 1 ep + concluido → players en /1/; si varios eps o en emisión → lista
  var totalEpsJk = 0;
  try {
    totalEpsJk = parseInt(episodios && (episodios._jkTotal || episodios.length), 10) || (episodios ? episodios.length : 0) || 0;
  } catch (_) { totalEpsJk = 0; }
  var esUnicoCapJk =
    tipo === 'Pelicula' ||
    (
      (tipo === 'OVA' || tipo === 'ONA' || tipo === 'Especial' ||
        (formatoJk && /ova|ona|especial|pelicula|movie/i.test(String(formatoJk)))) &&
      totalEpsJk <= 1 &&
      !enEmision
    );
  // Más de 1 episodio → siempre lista
  if (totalEpsJk > 1) esUnicoCapJk = false;

  // Año / fecha desde "Emitido: Sabado, 05 de Septiembre de 2026"
  // En JK a veces el texto va DESPUÉS del </span>, no dentro
  var yearJk = null;
  var fechaEstrenoJk = null;
  if (!emitido || !/(19|20)\d{2}/.test(String(emitido))) {
    var emFull =
      html.match(/Emitido\s*:?\s*<\/span>\s*([^<]+)/i) ||
      html.match(/Emitido\s*:?\s*<\/b>\s*([^<]+)/i) ||
      html.match(/Emitido\s*:\s*([^<\n]{5,80})/i);
    if (emFull) {
      emitido = String(emFull[1]).replace(/\s+/g, ' ').trim();
    }
  }
  if (emitido) {
    var ymJk = String(emitido).match(/(19|20)\d{2}/);
    if (ymJk) yearJk = ymJk[0];
    // "05 de Septiembre de 2026" → 2026-09-05
    var mesesJk = {
      enero: '01', febrero: '02', marzo: '03', abril: '04', mayo: '05', junio: '06',
      julio: '07', agosto: '08', septiembre: '09', setiembre: '09', octubre: '10',
      noviembre: '11', diciembre: '12'
    };
    var dm = String(emitido).match(/(\d{1,2})\s+de\s+([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s+de\s+((?:19|20)\d{2})/i);
    if (dm) {
      var mesN = mesesJk[String(dm[2]).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
      if (mesN) {
        fechaEstrenoJk = dm[3] + '-' + mesN + '-' + String(dm[1]).padStart(2, '0');
        yearJk = dm[3];
      }
    }
  }

  // Película / OVA / ONA / Especial: players en /slug/1/
  var reproductoresJk = [];
  var embedsJk = [];
  var descargasJk = [];
  if (esUnicoCapJk) {
    try {
      var ep1Url = JKANIME_BASE + '/' + slug + '/1/';
      var ep1Res = await fetch(ep1Url, { headers: jkanimeHeaders() });
      if (ep1Res.ok) {
        var ep1Html = await ep1Res.text();
        var parsedJk = parseJkanimeServers(ep1Html);
        reproductoresJk = parsedJk.reproductores || [];
        descargasJk = parsedJk.descargas || [];
        embedsJk = reproductoresJk.map(function (r) { return r.url; });
        reproductoresJk.sort(function (a, b) {
          var aj = (a.tipo === 'jkplayer' || /jkplayer/i.test(a.url || '')) ? 0 : 1;
          var bj = (b.tipo === 'jkplayer' || /jkplayer/i.test(b.url || '')) ? 0 : 1;
          return aj - bj;
        });
      }
    } catch (eJkPlay) {}
  }

  var kindPathDet = esPeliculaJk ? 'pelicula' : 'anime';

  return {
    success: true,
    fuente: 'jkanime',
    source_id: '5',
    tipo: tipo || 'Anime',
    link: detailUrl,
    slug: slug,
    titulo: titulo,
    titulo_original: (titulos_alt.japones || titulos_alt.ingles || null),
    titulos_alternativos: titulos_alt,
    calificacion: calificacionFuente,
    rating: calificacionFuente,
    rating_fuente: calificacionFuente,
    rating_source: 'fuente',
    formato: formatoJk || (tipo === 'Pelicula' ? 'Pelicula' : (tipo === 'OVA' ? 'OVA' : (tipo === 'ONA' ? 'ONA' : (tipo === 'Especial' ? 'Especial' : 'TV')))),
    year: yearJk,
    fecha_estreno: fechaEstrenoJk,
    portada: portada,
    descripcion: descripcion,
    total: reproductoresJk.length,
    embeds: embedsJk,
    reproductores: reproductoresJk,
    descargas: descargasJk,
    generos: generos,
    genero: Array.isArray(generos) ? generos.join(', ') : generos,
    studios: Array.isArray(studios) ? studios : (studios ? [studios] : []),
    temporada: temporada || null,
    temporada_anime: temporada || null,
    demografia: demografia || null,
    idiomas: Array.isArray(idiomas) ? idiomas : (idiomas ? [idiomas] : []),
    duracion_texto: duracion || null,
    fecha_estreno_texto: emitido || null,
    estado: estado || null,
    en_emision: enEmision,
    finalizado: finalizado,
    calidad: calidad || null,
    ultimo_episodio: ultimo_episodio,
    ultimo_episodio_url: ultimo_episodio_url,
    proximo_episodio: proximo_episodio,
    portada_fuente_raw: portada || null,
    anime_id: animeId,
    total_episodios: (episodios._jkTotal || episodios.length || (esUnicoCapJk ? 1 : 0)),
    total_temporadas: 1,
    episodio_desde: episodios._jkEpFrom || 1,
    episodio_hasta: episodios._jkEpTo || episodios.length,
    rangos_episodios: (function () {
      var total = parseInt(episodios._jkTotal, 10) || episodios.length;
      var step = 50;
      var rangos = [];
      if (total <= 200) return [];
      for (var r = 1; r <= total; r += step) {
        var r2 = Math.min(r + step - 1, total);
        rangos.push({ desde: r, hasta: r2, label: r + '–' + r2 });
      }
      return rangos;
    })(),
    // 1 ep + concluido (esUnicoCapJk) o Película → SIN temporadas, solo reproductores
    temporadas: (esUnicoCapJk || esPeliculaJk) ? [] : [{
      temporada: 1,
      episodios: (function () {
        var listaEps = (episodios && episodios.length) ? episodios.slice() : [];
        return listaEps.map(function (ep) {
          var back = ep.back_img || ep.image || null;
          if (back && String(back).indexOf('http') !== 0) {
            back = 'https://cdn.jkdesa.com/assets/images/animes/video/image_thumb/' + String(back).replace(/^\/+/, '');
          }
          var epN = ep.episodio || ep.episode || 1;
          var row = {
            temporada: 1,
            episodio: epN,
            titulo: ep.titulo || ('Episodio ' + epN),
            link: 'https://moviezone.tvjz.workers.dev/5/anime/' + slug + '/' + epN,
            slug: slug + '-' + epN
          };
          if (back) {
            row.back_img = back;
            row.still = back;
            row.image = back;
          }
          return row;
        });
      })()
    }],
    url_extract: 'https://moviezone.tvjz.workers.dev/5/' + kindPathDet + '/' + slug
  };
}


/* ========== pelisplustv.lat (source_id 10) — solo agregado ========== */
function pptvHeaders() {
  return {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/html, */*',
    'Referer': PELISPLUSTV_BASE + '/',
    'Origin': PELISPLUSTV_BASE
  };
}

async function pptvGetJson(pathOrUrl) {
  var u = String(pathOrUrl || '');
  if (u.indexOf('http') !== 0) u = PELISPLUSTV_BASE + (u.charAt(0) === '/' ? u : '/' + u);
  var res = await fetch(u, { headers: pptvHeaders() });
  if (!res.ok) throw new Error('pelisplustv HTTP ' + res.status + ' ' + u);
  return res.json();
}

function pptvPoster(path) {
  if (!path) return '';
  if (String(path).indexOf('http') === 0) return path;
  return 'https://image.tmdb.org/t/p/w500' + (path.charAt(0) === '/' ? path : '/' + path);
}

function pptvBackdrop(path) {
  if (!path) return '';
  if (String(path).indexOf('http') === 0) return path;
  return 'https://image.tmdb.org/t/p/w1280' + (path.charAt(0) === '/' ? path : '/' + path);
}

function pptvKindToTipo(kind) {
  kind = String(kind || '').toLowerCase();
  if (kind === 'movie' || kind === 'pelicula' || kind === 'película') return 'Pelicula';
  if (kind === 'anime') return 'Anime';
  return 'Serie';
}

function pptvKindToPath(kind) {
  kind = String(kind || '').toLowerCase();
  if (kind === 'movie' || kind === 'pelicula' || kind === 'película') return 'pelicula';
  if (kind === 'anime') return 'anime';
  return 'serie';
}

function pptvContentKind(kind) {
  kind = String(kind || '').toLowerCase();
  if (kind === 'movie' || kind === 'pelicula' || kind === 'película') return 'movie';
  if (kind === 'anime') return 'anime';
  return 'tv';
}

async function extraerEmbedPelisplustvPlayer(playerUrl) {
  if (!playerUrl) return null;
  var res = await fetch(playerUrl, {
    headers: Object.assign({}, pptvHeaders(), { Accept: 'text/html,application/xhtml+xml' })
  });
  if (!res.ok) return null;
  var html = await res.text();
  var m = html.match(/src=["'](https?:\/\/(?:www\.)?vimeos\.net\/[^"']+)["']/i);
  if (m) return m[1].replace(/&amp;/g, '&');
  m = html.match(/https?:\/\/(?:www\.)?vimeos\.net\/embed-[a-z0-9]+\.html[^"'\\\s]*/i);
  if (m) return m[0].replace(/&amp;/g, '&');
  return null;
}

async function buscarPelisplustv(query, limit) {
  limit = limit || 15;
  var q = String(query || '').trim();
  if (!q) return [];
  var data = await pptvGetJson('/api/rest/v1/search?q=' + encodeURIComponent(q) + '&_cv=1');
  var items = (data && data.items) || [];
  var out = [];
  var seen = Object.create(null);
  for (var i = 0; i < items.length && out.length < limit; i++) {
    var it = items[i] || {};
    var slug = String(it.slug || '').trim();
    if (!slug || seen[slug]) continue;
    seen[slug] = true;
    var kind = it.kind || 'movie';
    var tipo = pptvKindToTipo(kind);
    var tipoPath = pptvKindToPath(kind);
    var poster = pptvPoster(it.poster_path);
    out.push({
      title: it.title || slug,
      titulo: it.title || slug,
      slug: slug,
      url: 'https://moviezone.tvjz.workers.dev/10/' + tipoPath + '/' + slug,
      link: PELISPLUSTV_BASE + (it.url || ('/' + tipoPath + '/' + slug)),
      portada: poster,
      year: it.year ? String(it.year) : '',
      source: 'pelisplustv',
      type: tipo,
      source_id: '10',
      tmdb_id: it.tmdb_id || null
    });
  }
  return out;
}

async function scrapearPelisplustv(pageUrl, opts) {
  opts = opts || {};
  var seasonOnly = opts.season ? parseInt(opts.season, 10) : null;
  var episodeOnly = opts.episode ? parseInt(opts.episode, 10) : null;
  var u = String(pageUrl || '');
  var kind = 'movie';
  var slug = '';

  var mApi = u.match(/\/api\/rest\/v1\/content\/(movie|tv|anime|serie)\/([^\/\?\#]+)/i);
  var mPage = u.match(/pelisplustv\.lat\/(pelicula|serie|anime)\/([^\/\?\#]+)/i);
  if (mApi) {
    kind = mApi[1].toLowerCase() === 'serie' ? 'tv' : mApi[1].toLowerCase();
    slug = decodeURIComponent(mApi[2]);
  } else if (mPage) {
    var kp = mPage[1].toLowerCase();
    kind = kp === 'pelicula' ? 'movie' : (kp === 'anime' ? 'anime' : 'tv');
    slug = decodeURIComponent(mPage[2]);
  } else if (u && u.indexOf('http') !== 0 && u.indexOf('/') === -1) {
    slug = u;
    kind = opts.tipoRuta === 'serie' || opts.tipoRuta === 'anime' ? 'tv' : 'movie';
    if (opts.tipoRuta === 'anime') kind = 'anime';
  } else {
    throw new Error('pelisplustv: URL/slug no reconocido');
  }

  // Probar content kinds
  var contentKinds = kind === 'movie' ? ['movie'] : (kind === 'anime' ? ['anime', 'tv'] : ['tv', 'anime']);
  var data = null;
  var usedKind = kind;
  var lastErr = null;
  for (var ci = 0; ci < contentKinds.length; ci++) {
    try {
      data = await pptvGetJson('/api/rest/v1/content/' + contentKinds[ci] + '/' + encodeURIComponent(slug) + '?_cv=1');
      usedKind = contentKinds[ci];
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!data || !data.item) {
    throw new Error((lastErr && lastErr.message) || ('No se encontro "' + slug + '" en pelisplustv'));
  }

  var item = data.item;
  var tipo = pptvKindToTipo(item.kind || usedKind);
  var tipoPath = pptvKindToPath(item.kind || usedKind);
  var tmdbId = item.tmdb_id || null;
  var itemId = item.catalog_item_id || null;
  var poster = pptvPoster(item.poster_path);
  var backdrop = pptvBackdrop(item.backdrop_path);
  var logo = item.logo_path ? pptvPoster(item.logo_path).replace('/w500', '/original') : null;
  if (item.logo_path && String(item.logo_path).indexOf('http') !== 0) {
    logo = 'https://image.tmdb.org/t/p/original' + (item.logo_path.charAt(0) === '/' ? item.logo_path : '/' + item.logo_path);
  }

  // Capítulo
  if (seasonOnly && episodeOnly) {
    if (!itemId) throw new Error('pelisplustv: sin item_id para episodios');
    var epData = await pptvGetJson(
      '/api/rest/v1/episodes?item_id=' + encodeURIComponent(itemId) +
      '&season=' + seasonOnly + '&page=1&limit=50&_cv=1'
    );
    var eps = (epData && epData.episodes) || [];
    var ep = null;
    for (var ei = 0; ei < eps.length; ei++) {
      if (Number(eps[ei].episode) === Number(episodeOnly) && Number(eps[ei].season || seasonOnly) === Number(seasonOnly)) {
        ep = eps[ei];
        break;
      }
    }
    // más páginas
    if (!ep && epData && epData.total_pages > 1) {
      for (var pg = 2; pg <= Math.min(epData.total_pages, 6) && !ep; pg++) {
        var epData2 = await pptvGetJson(
          '/api/rest/v1/episodes?item_id=' + encodeURIComponent(itemId) +
          '&season=' + seasonOnly + '&page=' + pg + '&limit=50&_cv=1'
        );
        var eps2 = (epData2 && epData2.episodes) || [];
        for (var e2 = 0; e2 < eps2.length; e2++) {
          if (Number(eps2[e2].episode) === Number(episodeOnly)) { ep = eps2[e2]; break; }
        }
      }
    }
    if (!ep) throw new Error('pelisplustv: episodio T' + seasonOnly + 'E' + episodeOnly + ' no encontrado');
    var playerUrl = ep.player_url || (tmdbId ? (PELISPLUSTV_PLAYER + '/e/tv/' + tmdbId + '/' + seasonOnly + '/' + episodeOnly) : '');
    var embed = await extraerEmbedPelisplustvPlayer(playerUrl);
    var reproductores = [];
    if (embed) {
      reproductores.push({
        url: embed,
        link: embed,
        idioma: 'Latino',
        language: 'LATINO',
        lang_code: 'LAT',
        servidor: 'Vimeos',
        server: 'vimeos',
        name: 'Vimeos',
        tipo: 'reproductor',
        provider: 'vimeos',
        fuente: 'pelisplustv'
      });
    }
    if (playerUrl) {
      reproductores.push({
        url: playerUrl,
        link: playerUrl,
        idioma: 'Latino',
        language: 'LATINO',
        lang_code: 'LAT',
        servidor: 'PelisplusTV',
        server: 'pelisplustv',
        name: 'PelisplusTV',
        tipo: 'reproductor',
        iframe: true,
        provider: 'pelisplustv',
        fuente: 'pelisplustv'
      });
    }
    return {
      success: true,
      tipo: 'Capitulo',
      fuente: 'pelisplustv',
      source_id: '10',
      slug: slug,
      titulo: ep.title || (item.title + ' T' + seasonOnly + 'E' + episodeOnly),
      temporada: seasonOnly,
      episodio: episodeOnly,
      descripcion: ep.overview || '',
      back_img: ep.still_path ? pptvBackdrop(ep.still_path).replace('/w1280', '/w780') : null,
      total: reproductores.length,
      reproductores: reproductores,
      link: PELISPLUSTV_BASE + (ep.url || ''),
      player_url: playerUrl
    };
  }

  // Detalle película / serie
  var reproductoresDet = [];
  var playerUrlDet = item.player_url || '';
  if (!playerUrlDet && tmdbId && (item.kind === 'movie' || usedKind === 'movie')) {
    playerUrlDet = PELISPLUSTV_PLAYER + '/e/movie/' + tmdbId;
  }
  if (playerUrlDet && (item.kind === 'movie' || usedKind === 'movie' || tipo === 'Pelicula')) {
    var embedDet = await extraerEmbedPelisplustvPlayer(playerUrlDet);
    if (embedDet) {
      reproductoresDet.push({
        url: embedDet,
        link: embedDet,
        idioma: 'Latino',
        language: 'LATINO',
        lang_code: 'LAT',
        servidor: 'Vimeos',
        server: 'vimeos',
        name: 'Vimeos',
        tipo: 'reproductor',
        provider: 'vimeos',
        fuente: 'pelisplustv'
      });
    }
    reproductoresDet.push({
      url: playerUrlDet,
      link: playerUrlDet,
      idioma: 'Latino',
      language: 'LATINO',
      lang_code: 'LAT',
      servidor: 'PelisplusTV',
      server: 'pelisplustv',
      name: 'PelisplusTV',
      tipo: 'reproductor',
      iframe: true,
      provider: 'pelisplustv',
      fuente: 'pelisplustv'
    });
  }

  var temporadas = [];
  var seasonsMeta = data.episode_seasons || [];
  if ((!seasonsMeta || !seasonsMeta.length) && itemId) {
    try {
      var sm = await pptvGetJson('/api/rest/v1/episode-seasons?item_id=' + encodeURIComponent(itemId) + '&_cv=1');
      seasonsMeta = (sm && sm.seasons) || [];
    } catch (eS) {}
  }
  for (var si = 0; si < seasonsMeta.length; si++) {
    var sn = Number(seasonsMeta[si].season || (si + 1));
    var lista = [];
    var count = Number(seasonsMeta[si].count || seasonsMeta[si].playable_count || 0);
    // cargar episodios de la temporada (páginas)
    try {
      var page = 1;
      var totalPages = 1;
      do {
        var epPage = await pptvGetJson(
          '/api/rest/v1/episodes?item_id=' + encodeURIComponent(itemId) +
          '&season=' + sn + '&page=' + page + '&limit=50&_cv=1'
        );
        totalPages = Number(epPage.total_pages || 1);
        var batch = epPage.episodes || [];
        for (var bi = 0; bi < batch.length; bi++) {
          var epr = batch[bi];
          var epN = Number(epr.episode);
          lista.push({
            temporada: sn,
            episodio: epN,
            titulo: epr.title || ('Episodio ' + epN),
            link: 'https://moviezone.tvjz.workers.dev/10/' + tipoPath + '/' + slug + '/' + sn + '/' + epN,
            back_img: epr.still_path ? ('https://image.tmdb.org/t/p/w780' + epr.still_path) : null,
            descripcion: epr.overview || ''
          });
        }
        page++;
      } while (page <= totalPages && page <= 20);
    } catch (eEp) {
      for (var fi = 1; fi <= count; fi++) {
        lista.push({
          temporada: sn,
          episodio: fi,
          link: 'https://moviezone.tvjz.workers.dev/10/' + tipoPath + '/' + slug + '/' + sn + '/' + fi
        });
      }
    }
    temporadas.push({
      temporada: sn,
      episodios: lista.length,
      lista: lista
    });
  }

  var detalle = {
    success: true,
    fuente: 'pelisplustv',
    source_id: '10',
    tipo: tipo,
    link: PELISPLUSTV_BASE + (item.url || ('/' + tipoPath + '/' + slug)),
    slug: slug,
    titulo: item.title || slug,
    titulo_original: item.original_title || null,
    portada: poster,
    portada_fuente_raw: poster,
    logo: logo,
    backdrop: backdrop,
    descripcion: item.overview || data.overview || '',
    year: item.year ? String(item.year) : '',
    fecha_estreno: item.release_date || item.first_air_date || null,
    rating: item.vote_average != null ? item.vote_average : null,
    rating_source: item.vote_average != null ? 'tmdb' : null,
    generos: (item.genres || []).map(function (g) { return g.title || g.name || g; }),
    duracion_texto: item.runtime ? (item.runtime + ' min') : null,
    imdb_id: item.imdb_id || (item.external_ids && item.external_ids.imdb_id) || null,
    tmdb_id: tmdbId,
    poster_source: 'pelisplustv',
    url_extract: 'https://moviezone.tvjz.workers.dev/10/' + tipoPath + '/' + slug,
    url_vid: 'https://moviezone.tvjz.workers.dev/10/' + tipoPath + '/b/' + slug,
    total: reproductoresDet.length,
    reproductores: reproductoresDet
  };
  if (temporadas.length) {
    detalle.temporadas = temporadas;
    detalle.total_temporadas = temporadas.length;
    var te = 0;
    for (var ti = 0; ti < temporadas.length; ti++) te += temporadas[ti].episodios || 0;
    detalle.total_episodios = te;
  }
  return detalle;
}



/* ========== cuevana4prohd.blogspot.com / mubiplex.lat (source_id 11) ========== */
var __CUEVANA_CATALOG__ = { at: 0, items: null };

async function cuevanaFetchCatalog() {
  var now = Date.now();
  if (__CUEVANA_CATALOG__.items && now - __CUEVANA_CATALOG__.at < 30 * 60 * 1000) {
    return __CUEVANA_CATALOG__.items;
  }
  var res = await fetch(MUBIPLEX_API, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Referer: CUEVANA_BASE + '/'
    }
  });
  if (!res.ok) throw new Error('cuevana catalog HTTP ' + res.status);
  var data = await res.json();
  var items = (data && data.resultados) || [];
  __CUEVANA_CATALOG__ = { at: now, items: items };
  return items;
}

function cuevanaTmdbKey() {
  return (typeof __TMDB_KEY__ !== 'undefined' && __TMDB_KEY__) ? __TMDB_KEY__ : CUEVANA_TMDB_KEY;
}

async function cuevanaTmdbMovie(tmdbId) {
  var key = cuevanaTmdbKey();
  if (!key || !tmdbId) return null;
  try {
    var url =
      'https://api.themoviedb.org/3/movie/' + encodeURIComponent(tmdbId) +
      '?api_key=' + encodeURIComponent(key) +
      '&language=es-MX';
    var res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

async function cuevanaTmdbSearch(query, limit) {
  var key = cuevanaTmdbKey();
  if (!key || !query) return [];
  try {
    var url =
      'https://api.themoviedb.org/3/search/movie?api_key=' + encodeURIComponent(key) +
      '&language=es-MX&query=' + encodeURIComponent(query);
    var res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    var data = await res.json();
    return ((data && data.results) || []).slice(0, limit || 20);
  } catch (_) {
    return [];
  }
}

function cuevanaDecodeStreamToken(fileUrl) {
  try {
    var u = String(fileUrl || '');
    var m = u.match(/[?&]token=([^&]+)/i);
    if (!m) return null;
    var b64 = decodeURIComponent(m[1]);
    var bin = atob(b64);
    if (/^https?:\/\//i.test(bin)) return bin;
  } catch (_) {}
  return null;
}

async function cuevanaExtractStream(tmdbId) {
  var embedUrl = MUBIPLEX_EMBED + '?id=' + encodeURIComponent(tmdbId);
  var res = await fetch(embedUrl, {
    headers: {
      Accept: 'text/html',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Referer: CUEVANA_BASE + '/'
    }
  });
  if (!res.ok) return [];
  var html = await res.text();
  var reps = [];
  var seen = Object.create(null);
  function add(file, type) {
    if (!file || seen[file]) return;
    seen[file] = true;
    var direct = cuevanaDecodeStreamToken(file) || null;
    var row = {
      url: file,
      link: file,
      stream_url: direct || file,
      play_url: direct || file,
      idioma: 'Latino',
      language: 'LATINO',
      lang: 'Latino',
      lang_code: 'LAT',
      servidor: 'Cuevana',
      server: 'cuevana',
      name: 'Cuevana',
      provider: 'cuevana',
      tipo: type || 'mp4',
      fuente: 'cuevana',
      embed: embedUrl
    };
    if (direct && direct !== file) row.url_direct = direct;
    reps.push(row);
  }
  var reFile = /file\s*:\s*["']([^"']+)["']/gi;
  var m;
  while ((m = reFile.exec(html)) !== null) {
    add(m[1], /m3u8/i.test(m[1]) ? 'hls' : 'mp4');
  }
  var reSrc = /["'](https?:\/\/[^"']*(?:workers\.dev|cdn\.|\.mp4|m3u8)[^"']*)["']/gi;
  while ((m = reSrc.exec(html)) !== null) {
    if (/vast|adexchange|select\.php/i.test(m[1])) continue;
    add(m[1], /m3u8/i.test(m[1]) ? 'hls' : 'mp4');
  }
  if (!reps.length) {
    reps.push({
      url: embedUrl,
      link: embedUrl,
      idioma: 'Latino',
      language: 'LATINO',
      lang_code: 'LAT',
      servidor: 'CuevanaEmbed',
      server: 'cuevana',
      name: 'Cuevana Embed',
      provider: 'cuevana',
      tipo: 'iframe',
      iframe: true,
      fuente: 'cuevana'
    });
  }
  return reps;
}

function mapCuevanaListItem(it, origin, meta) {
  meta = meta || {};
  var tid = String((it && it.tmdb_id) || meta.id || '').trim();
  if (!tid) return null;
  var title = meta.title || meta.original_title || ('TMDB ' + tid);
  var year = meta.release_date ? String(meta.release_date).slice(0, 4) : null;
  var poster = meta.poster_path ? ('https://image.tmdb.org/t/p/w500' + meta.poster_path) : null;
  return {
    title: title,
    titulo: title,
    slug: tid,
    url: (origin || '') + '/11/pelicula/' + tid,
    link: CUEVANA_BASE + '/?id=' + tid,
    portada: poster,
    year: year,
    source: 'cuevana',
    type: 'Pelicula',
    tipo: 'Pelicula',
    source_id: '11',
    tmdb_id: tid,
    url_vid: (origin || '') + '/11/pelicula/b/' + tid,
    rating: meta.vote_average != null ? Number(meta.vote_average) : null,
    short_link: (it && it.short_link) || (MUBIPLEX_EMBED + '?id=' + tid)
  };
}

async function listarCuevanaPeliculas(page, limit, origin) {
  page = page || 1;
  limit = limit || 24;
  var items = await cuevanaFetchCatalog();
  var total = items.length;
  var totalPages = Math.max(1, Math.ceil(total / limit));
  var start = (page - 1) * limit;
  var slice = items.slice(start, start + limit);
  var results = new Array(slice.length);
  var CONC = 6;
  var i = 0;
  async function worker() {
    while (i < slice.length) {
      var idx = i++;
      var it = slice[idx];
      var meta = await cuevanaTmdbMovie(it.tmdb_id);
      results[idx] = mapCuevanaListItem(it, origin, meta || { id: it.tmdb_id });
    }
  }
  var jobs = [];
  for (var c = 0; c < Math.min(CONC, slice.length); c++) jobs.push(worker());
  await Promise.all(jobs);
  return {
    success: true,
    fuente: 'cuevana',
    source_id: '11',
    kind: 'movie',
    page: page,
    limit: limit,
    total: total,
    total_pages: totalPages,
    results: results.filter(Boolean)
  };
}

async function buscarCuevana(query, limit) {
  limit = limit || 20;
  var q = String(query || '').trim();
  if (!q) return [];
  var items = await cuevanaFetchCatalog();
  var byId = Object.create(null);
  for (var i = 0; i < items.length; i++) {
    if (items[i] && items[i].tmdb_id) byId[String(items[i].tmdb_id)] = items[i];
  }
  if (/^\d+$/.test(q) && byId[q]) {
    var meta0 = await cuevanaTmdbMovie(q);
    var m0 = mapCuevanaListItem(byId[q], 'https://moviezone.tvjz.workers.dev', meta0 || { id: q });
    return m0 ? [m0] : [];
  }
  var tmdbHits = await cuevanaTmdbSearch(q, 40);
  var out = [];
  for (var t = 0; t < tmdbHits.length && out.length < limit; t++) {
    var th = tmdbHits[t];
    var tid = String(th.id);
    if (!byId[tid]) continue;
    var mapped = mapCuevanaListItem(byId[tid], 'https://moviezone.tvjz.workers.dev', th);
    if (mapped) out.push(mapped);
  }
  return out;
}

async function scrapearCuevana(pageUrl, opts) {
  opts = opts || {};
  var u = String(pageUrl || '');
  var tmdbId = null;
  var m1 = u.match(/[?&]id=(\d+)/i);
  var m2 = u.match(/\/(?:pelicula|movie)\/(?:b\/)?(\d+)/i);
  var m3 = u.match(/^(\d+)$/);
  if (m1) tmdbId = m1[1];
  else if (m2) tmdbId = m2[1];
  else if (m3) tmdbId = m3[1];
  else {
    var slug = u.replace(/^https?:\/\/[^\/]+/, '').replace(/^\/+/, '');
    slug = slug.split('/').filter(Boolean).pop() || slug;
    slug = decodeURIComponent(String(slug || '').replace(/-/g, ' '));
    var hits = await buscarCuevana(slug, 5);
    if (hits.length) tmdbId = String(hits[0].tmdb_id);
  }
  if (!tmdbId) throw new Error('cuevana: no se pudo resolver tmdb_id');

  var catalog = await cuevanaFetchCatalog();
  var found = null;
  for (var i = 0; i < catalog.length; i++) {
    if (String(catalog[i].tmdb_id) === String(tmdbId)) {
      found = catalog[i];
      break;
    }
  }
  if (!found) throw new Error('cuevana: tmdb_id ' + tmdbId + ' no está en el catálogo');

  var meta = await cuevanaTmdbMovie(tmdbId);
  var title = (meta && (meta.title || meta.original_title)) || ('TMDB ' + tmdbId);
  var year = meta && meta.release_date ? String(meta.release_date).slice(0, 4) : null;
  var poster = meta && meta.poster_path ? ('https://image.tmdb.org/t/p/w500' + meta.poster_path) : null;
  var backdrop = meta && meta.backdrop_path ? ('https://image.tmdb.org/t/p/w1280' + meta.backdrop_path) : null;
  var generos = (meta && meta.genres) ? meta.genres.map(function (g) { return g.name; }) : [];
  var reps = await cuevanaExtractStream(tmdbId);

  return {
    success: true,
    fuente: 'cuevana',
    source_id: '11',
    tipo: 'Pelicula',
    link: CUEVANA_BASE + '/',
    slug: String(tmdbId),
    titulo: title,
    titulo_original: (meta && meta.original_title) || null,
    portada: poster,
    portada_fuente_raw: poster,
    backdrop: backdrop,
    descripcion: (meta && meta.overview) || '',
    year: year,
    fecha_estreno: (meta && meta.release_date) || null,
    rating: meta && meta.vote_average != null ? Number(meta.vote_average) : null,
    rating_source: 'tmdb',
    generos: generos,
    genero: generos.join(', '),
    duracion: (meta && meta.runtime) || null,
    duracion_texto: meta && meta.runtime ? (meta.runtime + ' min') : null,
    tmdb_id: Number(tmdbId) || tmdbId,
    imdb_id: (meta && meta.imdb_id) || null,
    poster_source: 'tmdb',
    url_extract: 'https://moviezone.tvjz.workers.dev/11/pelicula/' + tmdbId,
    url_vid: 'https://moviezone.tvjz.workers.dev/11/pelicula/b/' + tmdbId,
    total: reps.length,
    reproductores: reps,
    embeds: reps.map(function (r) { return r.url; })
  };
}
