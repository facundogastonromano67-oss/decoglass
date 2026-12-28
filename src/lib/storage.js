// Reemplazo de window.storage (el almacenamiento de los artifacts de Claude)
// usando una tabla simple de clave/valor en Supabase (Postgres).
//
// Mantiene la misma firma que usaba la app dentro de Claude:
//   storage.get(key)    -> { key, value } | null
//   storage.set(key, value) -> { key, value } | null
//   storage.delete(key) -> { key, deleted } | null
//   storage.list(prefix) -> { keys } | null
//
// Toda la app trata los datos como "compartidos" (una sola empresa, un solo
// set de datos), así que no hace falta distinguir shared/personal como en
// los artifacts — se ignora ese segundo parámetro si se llega a pasar.

import { supabase } from "./supabaseClient";

const TABLE = "kv_store";

// ¿Hay alguien logueado en este navegador? El portal del cliente entra sin
// login y ya no puede leer las tablas, así que tampoco puede escuchar los
// cambios en vivo: intentarlo sólo genera reintentos y consumo al divino
// botón. El portal se actualiza igual con sus sondeos (cada 12-20 segundos).
let haySesion = false;
supabase.auth.getSession().then(({ data }) => { haySesion = !!data?.session; }).catch(() => {});
supabase.auth.onAuthStateChange((_evento, sesion) => { haySesion = !!sesion; });
const sinEscucha = () => () => {};
function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
const SYNC_TOPIC = "decoglass-shared-data-v1";
const SYNC_EVENT = "kv-change";

const syncListeners = new Set();
const statusListeners = new Set();
let syncChannel = null;
let syncConnected = false;

function notifyStatus(status) {
  statusListeners.forEach((listener) => listener(status));
}

function ensureSyncChannel() {
  if (syncChannel) return syncChannel;

  syncChannel = supabase
    .channel(SYNC_TOPIC, { config: { broadcast: { self: false } } })
    .on("broadcast", { event: SYNC_EVENT }, ({ payload }) => {
      syncListeners.forEach((listener) => listener(payload));
    })
    .subscribe((status) => {
      syncConnected = status === "SUBSCRIBED";
      notifyStatus(status);
    });

  return syncChannel;
}

async function broadcastChange(row) {
  if (!syncConnected || !syncChannel || !row) return;
  try {
    await syncChannel.send({
      type: "broadcast",
      event: SYNC_EVENT,
      payload: row,
    });
  } catch (error) {
    // El dato ya quedó guardado. El sondeo automático recuperará el cambio
    // aunque el aviso en vivo falle momentáneamente.
  }
}

// Huella de una tabla: cuántas filas tiene y cuál es la última que se tocó.
// Son unos pocos bytes, contra los cientos de KB de bajar todo.
async function huellaTabla(tabla, columna = "updated_at") {
  const { data, error, count } = await supabase
    .from(tabla)
    .select(columna, { count: "exact" })
    .order(columna, { ascending: false, nullsFirst: false })
    .limit(1);
  if (error) throw error;
  const ultima = data && data[0] ? data[0][columna] : "";
  return `${count == null ? "?" : count}|${ultima || ""}`;
}

// ===== COPIA EN EL TELÉFONO (18/12/2026) =====================================
// Como WhatsApp: al abrir se muestra al instante lo último que se vio y por
// atrás llegan los datos nuevos. Mientras se muestra la copia, la base queda
// pausada para escribir: así nada guarda encima de datos viejos. La carga
// fresca escribe igual (pasa { forzar: true }).
let escrituraPausada = false;
export const ERROR_COPIA = "dg-esperando-datos";
export function pausarEscrituras(v) { escrituraPausada = !!v; }
export function escriturasPausadas() { return escrituraPausada; }
function revisarPausa(opciones) {
  if (escrituraPausada && !(opciones && opciones.forzar)) {
    const e = new Error("Esperando los datos nuevos");
    e.code = ERROR_COPIA;
    throw e;
  }
}
const COPIA_DB = "decoglass-copia";
const COPIA_TABLA = "copia";
function abrirCopia() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("sin indexedDB")); return; }
    const pedido = indexedDB.open(COPIA_DB, 1);
    pedido.onupgradeneeded = () => { pedido.result.createObjectStore(COPIA_TABLA); };
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}
function operarCopia(modo, hacer) {
  return abrirCopia().then((db) => new Promise((resolve) => {
    try {
      const tx = db.transaction(COPIA_TABLA, modo);
      const req = hacer(tx.objectStore(COPIA_TABLA));
      tx.oncomplete = () => { resolve(req ? req.result : null); db.close(); };
      tx.onerror = () => { resolve(null); db.close(); };
      tx.onabort = () => { resolve(null); db.close(); };
    } catch (e) { resolve(null); try { db.close(); } catch (x) {} }
  })).catch(() => null);
}
export const copiaLocal = {
  leer() { return operarCopia("readonly", (t) => t.get("ultima")); },
  guardar(valor) { return operarCopia("readwrite", (t) => t.put(valor, "ultima")); },
  borrar() { return operarCopia("readwrite", (t) => t.delete("ultima")); },
};

// ===== LO QUE ESTA PANTALLA YA TIENE (28/12/2026) ============================
// Cada cambio en una tabla les avisa a todas las pantallas, también a la que lo
// hizo, y con cada aviso se bajaba la tabla entera. Mirando la versión de la
// fila se sabe si lo que avisan ya está acá, porque lo guardó esta misma
// pantalla o porque vino en la última lectura: eso no se vuelve a bajar.
export function versionDeFila(fecha) {
  // Según por dónde llegue: «…T12:28:16.687Z» o «… 12:28:16.687+00».
  const ms = Date.parse(String(fecha || "").replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  return Number.isNaN(ms) ? 0 : ms;
}
const PROPIAS_GUARDADAS = 400;
export function filasQueTengo() {
  const leidas = new Map(), propias = new Set();
  return {
    version: (id) => leidas.get(id) || 0,
    leyo(filas) { leidas.clear(); (filas || []).forEach((r) => leidas.set(r.id, versionDeFila(r.updated_at))); },
    guardo(filas) {
      filas.forEach((r) => propias.add(`${r.id}|${versionDeFila(r.updated_at)}`));
      for (const k of propias) { if (propias.size <= PROPIAS_GUARDADAS) break; propias.delete(k); }
    },
    borro(ids) { ids.forEach((id) => leidas.delete(id)); },
    // aviso: lo que manda Supabase, { eventType, new: { id, updated_at… }, old: { id } }.
    // tapadas: las que se leyeron, pero en la pantalla quedó otra versión.
    yaEsta(aviso, tapadas) {
      if (aviso?.eventType === "DELETE") return !!aviso.old?.id && !leidas.has(aviso.old.id);
      const id = aviso?.new?.id, version = versionDeFila(aviso?.new?.updated_at);
      return !!id && !!version && (propias.has(`${id}|${version}`) || (leidas.get(id) === version && !tapadas?.has(id)));
    },
  };
}

const pedidosQueTengo = filasQueTengo();
export const pedidosStore = {
  huella() { return huellaTabla("pedidos_rows"); },
  tengo: pedidosQueTengo,

  async getAll() {
    const { data, error } = await supabase.from("pedidos_rows").select("id, data, updated_at");
    if (error) throw error;
    pedidosQueTengo.leyo(data);
    return (data || []).map((r) => r.data);
  },

  // Un solo pedido por id, sin sesión — la usa el portal de seguimiento.
  // Va por la función seguimiento_pedido y no por la tabla: la tabla está
  // cerrada, así que el que tiene el link ve SU pedido y nadie puede bajarse
  // la lista entera. La función además le saca la comisión y el vendedor.
  async getOne(id) {
    if (!id) return null;
    const { data, error } = await supabase.rpc("seguimiento_pedido", { p_id: id });
    if (error) throw error;
    return data || null;
  },

  // Todos los espejos de un mismo pedido agrupado (varios espejos, un solo
  // link de seguimiento). Misma idea que getOne: por función, no por tabla.
  async getByGrupoId(grupoId) {
    if (!grupoId) return [];
    const { data, error } = await supabase.rpc("seguimiento_grupo", { p_grupo: grupoId });
    if (error) throw error;
    return data || [];
  },

  async upsertMany(lista, opciones) {
    if (!lista.length) return;
    revisarPausa(opciones);
    const rows = lista.map((p) => ({ id: p.id, data: p, updated_at: new Date().toISOString() }));
    pedidosQueTengo.guardo(rows); // antes de mandarlas: el aviso puede llegar primero que la respuesta
    const { error } = await supabase.from("pedidos_rows").upsert(rows);
    if (error) throw error;
    rows.forEach((r) => broadcastChange({ key: `pedido:${r.id}`, value: JSON.stringify(r.data), updated_at: r.updated_at }));
  },

  async removeMany(ids, opciones) {
    if (!ids.length) return;
    revisarPausa(opciones);
    pedidosQueTengo.borro(ids);
    const { error } = await supabase.from("pedidos_rows").delete().in("id", ids);
    if (error) throw error;
    ids.forEach((id) => broadcastChange({ key: `pedido-borrado:${id}`, value: id, updated_at: new Date().toISOString() }));
  },

  // Avisa (mejor esfuerzo) que hay cambios en pedidos. Le pasa el aviso a quien
  // escucha, que baja todo solo si no lo tiene (ver filasQueTengo).
  subscribeRealtime(onChange) {
    const channel = supabase
      .channel("pedidos-rows-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "pedidos_rows" }, onChange)
      .subscribe();
    return () => { try { supabase.removeChannel(channel); } catch (e) {} };
  },
};

// Fábrica genérica para colecciones que se guardan fila por fila (igual que
// pedidos): cada ítem es una fila propia en su tabla, así que si dos personas
// editan cosas distintas de la misma colección al mismo tiempo, ninguna pisa
// el cambio de la otra — a diferencia del bloque único (kv_store) de antes.
function createRowStore(tableName) {
  const tengo = filasQueTengo();
  return {
    huella() { return huellaTabla(tableName); },
    tengo,

    async getAll() {
      const { data, error } = await supabase.from(tableName).select("id, data, updated_at");
      if (error) throw error;
      tengo.leyo(data);
      return (data || []).map((r) => r.data);
    },
    async upsertMany(lista, opciones) {
      if (!lista.length) return;
      revisarPausa(opciones);
      const rows = lista.map((item) => ({ id: item.id, data: item, updated_at: new Date().toISOString() }));
      tengo.guardo(rows);
      const { error } = await supabase.from(tableName).upsert(rows);
      if (error) throw error;
      rows.forEach((r) => broadcastChange({ key: `${tableName}:${r.id}`, value: JSON.stringify(r.data), updated_at: r.updated_at }));
    },
    async removeMany(ids, opciones) {
      if (!ids.length) return;
      revisarPausa(opciones);
      tengo.borro(ids);
      const { error } = await supabase.from(tableName).delete().in("id", ids);
      if (error) throw error;
      ids.forEach((id) => broadcastChange({ key: `${tableName}-borrado:${id}`, value: id, updated_at: new Date().toISOString() }));
    },
    subscribeRealtime(onChange) {
      const channel = supabase
        .channel(`${tableName}-live`)
        .on("postgres_changes", { event: "*", schema: "public", table: tableName }, onChange)
        .subscribe();
      return () => { try { supabase.removeChannel(channel); } catch (e) {} };
    },
  };
}

export const stockMaterialesStore = createRowStore("stock_materiales_rows");
export const stockEspejosStore = createRowStore("stock_espejos_rows");
export const reclamosStore = createRowStore("reclamos_rows");

// El seguimiento de un reclamo (20/11/2026). Por función, no por tabla: la
// tabla está cerrada y la función devuelve solo lo que puede ver el cliente
// (supabase/seguimiento-reclamos.sql).
export const seguimientoReclamos = {
  async uno(id) {
    if (!id) return null;
    const { data, error } = await supabase.rpc("seguimiento_reclamo", { p_id: id });
    if (error) throw error;
    return data || null;
  },
  // El cliente inicia un reclamo (20/11/2026): sube las fotos con permiso del
  // servidor (controla los 4 dígitos), crea el reclamo y avisa al equipo.
  // Devuelve { id } o { error } con el motivo para mostrarle.
  async iniciar({ acceso, clave, motivo, detalle, espejoId, archivos }) {
    const base = () => {
      const p = new URLSearchParams();
      if (acceso?.pedido) p.set("pedido", acceso.pedido);
      if (acceso?.grupo) p.set("grupo", acceso.grupo);
      if (clave) p.set("t", clave);
      return p;
    };
    const fotos = [];
    for (const archivo of (archivos || []).slice(0, 4)) {
      const p = base();
      p.set("reclamo", "subir");
      p.set("mime", archivo.type || "image/jpeg");
      let permiso;
      try {
        const r = await fetch(`/api/factura?${p.toString()}`);
        permiso = await r.json().catch(() => ({}));
        if (!r.ok) return { error: permiso?.error || "No se pudo subir la foto. Probá de nuevo." };
      } catch (e) { return { error: "No hay conexión. Probá de nuevo en un momento." }; }
      const { error: errorSubida } = await supabase.storage.from("facturas")
        .uploadToSignedUrl(permiso.path, permiso.token, archivo, { contentType: archivo.type || "image/jpeg" });
      if (errorSubida) return { error: "No se pudo subir la foto. Probá de nuevo." };
      fotos.push(permiso.path);
    }
    const p = base();
    p.set("reclamo", "nuevo");
    try {
      const r = await fetch(`/api/factura?${p.toString()}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo, detalle, espejoId, fotos }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        if (r.status === 403) return { error: "Volvé a entrar al link y poné los últimos 4 números de tu teléfono." };
        return { error: d?.error || "No se pudo mandar el reclamo. Probá de nuevo." };
      }
      try {
        fetch("/api/avisar-reclamo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reclamoId: d.id }), keepalive: true }).catch(() => {});
      } catch (e) { /* el reclamo ya quedó */ }
      return { id: d.id };
    } catch (e) { return { error: "No hay conexión. Probá de nuevo en un momento." }; }
  },
  async dePedidos(ids) {
    const lista = (ids || []).filter(Boolean);
    if (!lista.length) return [];
    const { data, error } = await supabase.rpc("seguimiento_reclamos_de", { p_ids: lista });
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  },
};

// De una URL pública vieja saca la ruta; si ya es una ruta, la deja igual.
// Hace falta porque los pedidos viejos tienen guardada la URL entera.
export function rutaDeArchivo(valor, bucket) {
  const texto = String(valor || "").trim();
  if (!texto) return "";
  const marcador = `/storage/v1/object/public/${bucket}/`;
  const i = texto.indexOf(marcador);
  if (i !== -1) return decodeURIComponent(texto.slice(i + marcador.length));
  // También puede venir firmada de antes.
  const firmado = `/storage/v1/object/sign/${bucket}/`;
  const j = texto.indexOf(firmado);
  if (j !== -1) return decodeURIComponent(texto.slice(j + firmado.length).split("?")[0]);
  return texto.replace(/^\/+/, "");
}

// Link temporal para ver o bajar el archivo. Solo funciona con sesión.
export async function urlFirmada(bucket, valor, segundos = 900) {
  const ruta = rutaDeArchivo(valor, bucket);
  if (!ruta) return "";
  try {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(ruta, segundos);
    if (error || !data?.signedUrl) return "";
    return data.signedUrl;
  } catch (e) { return ""; }
}

export const documentosStore = {
  // Sube el PDF de la factura (emitida en otra app, como EcomApp) y devuelve
  // la URL pública para guardarla en el pedido. Requiere el bucket "facturas"
  // creado en Supabase Storage (público, para que el link funcione en el
  // portal de seguimiento sin pedir login).
  async subirFactura(pedidoId, archivo) {
    // Con uid: ahora se pueden subir varias juntas (el cliente la pidió en
    // partes) y dos en el mismo milisegundo se pisaban.
    const ruta = `${pedidoId}/factura-${Date.now()}-${uid()}.pdf`;
    const { error } = await supabase.storage.from("facturas").upload(ruta, archivo, {
      contentType: archivo.type || "application/pdf",
      upsert: true,
    });
    if (error) throw error;
    return ruta;
  },

  // La foto de la orden en papel de una venta del local (27/10/2026). Va al
  // mismo bucket privado que las facturas, en la carpeta del pedido. Llega ya
  // achicada (comprimirImagen en App.jsx): unos 200 KB por foto.
  // También sirve para el comprobante de un pago (prefijo «comprobante»).
  async subirOrdenPapel(pedidoId, archivo, prefijo = "orden-papel") {
    const ext = String(archivo.type || "").includes("png") ? "png" : "jpg";
    const ruta = `${pedidoId}/${prefijo}-${Date.now()}-${uid()}.${ext}`;
    const { error } = await supabase.storage.from("facturas").upload(ruta, archivo, {
      contentType: archivo.type || "image/jpeg",
      upsert: true,
    });
    if (error) throw error;
    return ruta;
  },

  // Sube la foto/PDF de una factura de COMPRA, organizada por mes (según la
  // fecha de la factura) dentro del bucket "facturas": compras/YYYY-MM/...
  async subirFacturaCompra(archivo, mesISO) {
    const mes = /^\d{4}-\d{2}/.test(String(mesISO || "")) ? String(mesISO).slice(0, 7) : new Date().toISOString().slice(0, 7);
    const ext = ((archivo.name || "").split(".").pop() || "").toLowerCase() || (String(archivo.type || "").includes("pdf") ? "pdf" : "jpg");
    const ruta = `compras/${mes}/${Date.now()}-${uid()}.${ext}`;
    const { error } = await supabase.storage.from("facturas").upload(ruta, archivo, {
      contentType: archivo.type || "application/octet-stream",
      upsert: true,
    });
    if (error) throw error;
    return ruta;
  },

  // Borra el archivo de factura ya subido, por si se cargó por error.
  async borrarFactura(valor) {
    const ruta = rutaDeArchivo(valor, "facturas");
    if (!ruta) return;
    await supabase.storage.from("facturas").remove([ruta]);
  },

  // Sube el remito de envío de Vía Cargo (foto o PDF). Requiere el bucket
  // "remitos" en Supabase Storage (público, mismo motivo que arriba).
  async subirRemito(pedidoId, archivo) {
    const ext = (archivo.type || "").includes("pdf") ? "pdf" : "jpg";
    const ruta = `${pedidoId}/remito-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("remitos").upload(ruta, archivo, {
      contentType: archivo.type || "application/octet-stream",
      upsert: true,
    });
    if (error) throw error;
    return ruta;
  },

  // Borra el remito ya subido, por si se cargó por error.
  async borrarRemito(valor) {
    const ruta = rutaDeArchivo(valor, "remitos");
    if (!ruta) return;
    await supabase.storage.from("remitos").remove([ruta]);
  },

};

export const notificacionesStore = {
  async getUltimoDe(audiencia) {
    const { data, error } = await supabase
      .from("notificaciones_resumen")
      .select("*")
      .eq("audiencia", audiencia)
      .order("fecha", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data || null;
  },
  async getHistorial(limite = 60) {
    const { data, error } = await supabase
      .from("notificaciones_resumen")
      .select("*")
      .order("fecha", { ascending: false })
      .limit(limite);
    if (error) throw error;
    return data || [];
  },
};

export const pushStore = {
  async guardarSuscripcion({ endpoint, keys }, usuario) {
    const row = {
      id: endpoint, // el endpoint ya es único por dispositivo/navegador
      usuario_nombre: usuario?.nombre || "Desconocido",
      rol: usuario?.role === "admin" ? "admin" : (usuario?.tipo || "encargado"),
      sector_id: usuario?.sectorId || null,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
    };
    const { error } = await supabase.from("push_subscriptions").upsert(row);
    if (error) throw error;
  },
  async borrarSuscripcion(endpoint) {
    if (!endpoint) return;
    await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  },
};

// Chat con clientes: el hilo se identifica con el mismo id que va en el link de
// seguimiento (id del pedido, o "grupo:"+grupoId), así el cliente no necesita
// login. El staff logueado ve y responde todos los hilos.
// Los links firmados de las fotos y audios del chat, por un rato.
const linksAdjuntos = new Map();
export const chatStore = {
  hiloId(pedido) {
    if (!pedido) return null;
    return pedido.grupoId ? `grupo:${pedido.grupoId}` : pedido.id;
  },

  async getHilo(id) {
    if (!id) return null;
    const { data, error } = await supabase.from("chat_hilos").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data || null;
  },

  huellaHilos() { return huellaTabla("chat_hilos", "ultimo_mensaje_at"); },
  huellaInterno() { return huellaTabla("chat_interno", "created_at"); },

  async listHilos() {
    const { data, error } = await supabase
      .from("chat_hilos").select("*")
      .order("ultimo_mensaje_at", { ascending: false, nullsFirst: false })
      .limit(500);
    if (error) throw error;
    return data || [];
  },

  // Los mensajes de UN hilo. Por función: así el cliente (sin login) ve los
  // suyos sin que la tabla de conversaciones quede abierta para cualquiera.
  // El staff usa la misma función, le devuelve lo mismo.
  async getMensajes(hiloId) {
    if (!hiloId) return [];
    const { data, error } = await supabase.rpc("seguimiento_mensajes", { p_hilo: hiloId });
    if (error) throw error;
    return data || [];
  },

  // Cliente (sin login): asegura el hilo y agrega un mensaje suyo.
  async enviarComoCliente(hiloId, cuerpo, meta) {
    const texto = String(cuerpo || "").trim();
    if (!hiloId || !texto) return;
    // Una sola llamada: la función arma el hilo si no existía y guarda el
    // mensaje. El cliente ya no escribe directo en las tablas.
    const { error } = await supabase.rpc("seguimiento_escribir", {
      p_hilo: hiloId,
      p_cuerpo: texto,
      p_meta: {
        pedidoId: meta?.pedidoId || null,
        grupoId: meta?.grupoId || null,
        orden: meta?.orden || null,
        clienteNombre: meta?.clienteNombre || null,
        entregadoAt: meta?.entregadoAt || null,
      },
    });
    if (error) throw error;
    // Avisar al equipo por push (mejor esfuerzo; si falla, el mensaje ya quedó).
    try {
      fetch("/api/enviar-push-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hiloId }),
        keepalive: true,
      }).catch(() => {});
    } catch (e) { /* noop */ }
  },

  // ---- Fotos y audios del cliente (06/11/2026) ----
  // acceso = { pedido } o { grupo }, y clave = los últimos 4 del teléfono.
  // 1) El servidor da permiso para subir UN archivo (controla los 4 dígitos,
  //    el máximo por conversación y que no esté cerrada).
  // 2) Se sube directo al lugar de archivos con ese permiso.
  // 3) Se anota el mensaje. 4) Aviso al equipo por push.
  // Devuelve "" si salió bien, o el motivo para mostrarle al cliente.
  async enviarAdjuntoCliente({ hiloId, acceso, clave, tipo, archivo, mime, segundos, meta }) {
    if (!hiloId || !archivo) return "No hay nada para mandar.";
    const params = new URLSearchParams();
    if (acceso?.pedido) params.set("pedido", acceso.pedido);
    if (acceso?.grupo) params.set("grupo", acceso.grupo);
    if (clave) params.set("t", clave);
    params.set("chat", "subir");
    params.set("tipo", tipo);
    params.set("mime", mime || archivo.type || "");
    let permiso;
    try {
      const r = await fetch(`/api/factura?${params.toString()}`);
      permiso = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (r.status === 403 && !permiso?.error?.includes("cerró")) return "Para mandar archivos, volvé a entrar al link y poné los últimos 4 números de tu teléfono.";
        return permiso?.error || "No se pudo mandar. Probá de nuevo.";
      }
    } catch (e) { return "No hay conexión. Probá de nuevo en un momento."; }
    const { error: errorSubida } = await supabase.storage.from("chat-adjuntos")
      .uploadToSignedUrl(permiso.path, permiso.token, archivo, { contentType: mime || archivo.type });
    if (errorSubida) {
      return /size|exceed|large/i.test(String(errorSubida.message || "")) ? "El archivo es muy pesado." : "No se pudo subir el archivo. Probá de nuevo.";
    }
    const { error } = await supabase.rpc("seguimiento_escribir_adjunto", {
      p_hilo: hiloId,
      p_adjunto: { path: permiso.path, tipo, segundos: Math.round(Number(segundos) || 0) },
      p_meta: {
        pedidoId: meta?.pedidoId || null,
        grupoId: meta?.grupoId || null,
        orden: meta?.orden || null,
        clienteNombre: meta?.clienteNombre || null,
        entregadoAt: meta?.entregadoAt || null,
      },
    });
    if (error) return "No se pudo mandar. Probá de nuevo.";
    try {
      fetch("/api/enviar-push-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hiloId }),
        keepalive: true,
      }).catch(() => {});
    } catch (e) { /* noop */ }
    return "";
  },
  // El link para que el CLIENTE vea un archivo del chat (lo firma el servidor).
  linkAdjuntoCliente({ acceso, clave, mensajeId }) {
    const params = new URLSearchParams();
    if (acceso?.pedido) params.set("pedido", acceso.pedido);
    if (acceso?.grupo) params.set("grupo", acceso.grupo);
    if (clave) params.set("t", clave);
    params.set("chat", "ver");
    params.set("m", String(mensajeId));
    return `/api/factura?${params.toString()}`;
  },
  // El link para que el EQUIPO (con login) vea un archivo. Se guarda un rato:
  // el chat se refresca cada 30 s y no hace falta firmarlo de nuevo cada vez.
  async linkAdjuntoStaff(path) {
    if (!path) return "";
    const guardado = linksAdjuntos.get(path);
    if (guardado && guardado.vence > Date.now()) return guardado.url;
    const url = await urlFirmada("chat-adjuntos", path, 3600);
    if (url) linksAdjuntos.set(path, { url, vence: Date.now() + 50 * 60000 });
    return url;
  },

  // Staff (logueado): responde y marca el hilo como leído.
  async enviarComoStaff(hiloId, cuerpo, autorNombre) {
    const texto = String(cuerpo || "").trim();
    if (!hiloId || !texto) return;
    const ahora = new Date().toISOString();
    const { error } = await supabase.from("chat_mensajes").insert({
      hilo_id: hiloId, autor_tipo: "staff", autor_nombre: autorNombre || "Decoglass", cuerpo: texto,
    });
    if (error) throw error;
    await supabase.from("chat_hilos").update({
      ultimo_mensaje: texto.slice(0, 200), ultimo_mensaje_at: ahora,
      ultimo_autor_tipo: "staff", staff_leido_at: ahora,
    }).eq("id", hiloId);
  },

  async marcarLeidoStaff(hiloId) {
    if (!hiloId) return;
    await supabase.from("chat_hilos").update({ staff_leido_at: new Date().toISOString() }).eq("id", hiloId);
  },

  // Sincroniza datos del pedido en el hilo (nombre, entrega, cierre).
  async sincronizarHilo(hiloId, patch) {
    if (!hiloId || !patch) return;
    await supabase.from("chat_hilos").update(patch).eq("id", hiloId);
  },

  subscribeRealtime(onChange) {
    if (!haySesion) return sinEscucha(); // el cliente se entera por el sondeo
    const channel = supabase
      .channel("chat-live-" + Math.random().toString(36).slice(2, 8))
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_mensajes" }, onChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_hilos" }, onChange)
      .subscribe();
    return () => { try { supabase.removeChannel(channel); } catch (e) {} };
  },

  // ---- Chat interno del equipo (canal general, solo usuarios logueados) ----
  async internoListar(limite = 200) {
    const { data, error } = await supabase
      .from("chat_interno").select("*")
      .order("created_at", { ascending: true }).limit(limite);
    if (error) throw error;
    return data || [];
  },
  // `sector` es el canal: "" o null = el general de siempre.
  // OJO: la columna `sector` de chat_interno se agrega con una línea de SQL
  // (ver supabase/chat-por-sector.sql). Hasta que esté, el insert falla con
  // 42703 y se reintenta sin ella: el mensaje se manda igual y cae en el
  // general. Así la app no se rompe entre que sube el código y se corre el SQL.
  async internoEnviar(cuerpo, autor, sector) {
    const texto = String(cuerpo || "").trim();
    if (!texto) return;
    const fila = {
      autor_id: autor?.id || null,
      autor_nombre: autor?.nombre || "Alguien",
      cuerpo: texto,
    };
    const { error } = await supabase.from("chat_interno").insert({ ...fila, sector: sector || null });
    if (!error) return;
    const faltaLaColumna = String(error.code) === "42703"
      || /column .*sector.* does not exist/i.test(String(error.message || ""));
    if (!faltaLaColumna) throw error;
    const reintento = await supabase.from("chat_interno").insert(fila);
    if (reintento.error) throw reintento.error;
  },
  internoSubscribe(onChange) {
    const channel = supabase
      .channel("chat-interno-" + Math.random().toString(36).slice(2, 8))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_interno" }, onChange)
      .subscribe();
    return () => { try { supabase.removeChannel(channel); } catch (e) {} };
  },

  // ---- Presencia: ¿hay alguien del equipo con la app abierta? ----
  async latidoStaff(id, nombre) {
    if (!id) return;
    try {
      await supabase.from("chat_presencia").upsert({ id, nombre: nombre || "Staff", last_seen: new Date().toISOString() });
    } catch (e) { /* noop */ }
  },
  async hayStaffOnline() {
    try {
      const { data, error } = await supabase.rpc("hay_staff_online");
      if (error) return null;
      const n = typeof data === "number" ? data : Number(data);
      return Number.isFinite(n) ? n : null;
    } catch (e) { return null; }
  },
};

// Seguimiento en vivo de envíos (mapa del flete).
// ---- Registro de acciones: quién hizo qué y a qué hora ----
// Una fila por acción (tabla registro_acciones, ver supabase/registro-acciones.sql).
// Antes era un solo bloque en kv_store con las últimas 500: cada acción lo
// reescribía entero y cada celular lo volvía a bajar (unos 75 KB por acción y
// por celular). Con todo lo que se anota ahora eso se comía el egreso del plan.
export const registroStore = {
  async agregar(fila) {
    const { error } = await supabase.from("registro_acciones").insert(fila);
    if (error) throw error;
  },
  // Lo de los últimos días, lo más nuevo primero.
  async desde(desdeIso, limite = 3000) {
    const { data, error } = await supabase
      .from("registro_acciones").select("*")
      .gte("fecha", desdeIso).order("fecha", { ascending: false }).limit(limite);
    if (error) throw error;
    return data || [];
  },
  // Lo de un turno viejo, que ya no está en lo cargado.
  async entre(desdeIso, hastaIso) {
    const { data, error } = await supabase
      .from("registro_acciones").select("*")
      .gte("fecha", desdeIso).lte("fecha", hastaIso).order("fecha", { ascending: true }).limit(2000);
    if (error) throw error;
    return data || [];
  },
  // Lo anotado de UN pedido (#orden), para «¿Quién lo pasó?» en Fábrica.
  async dePedido(orden) {
    if (!orden) return [];
    const { data, error } = await supabase
      .from("registro_acciones").select("fecha, accion, detalle, quien, persona")
      .ilike("detalle", `#${orden} %`)
      .in("accion", ["Cargó un pedido", "Verificó un pedido"])
      .order("fecha", { ascending: true }).limit(20);
    if (error) throw error;
    return data || [];
  },
  subscribe(onInsert) {
    const channel = supabase
      .channel("registro-" + Math.random().toString(36).slice(2, 8))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "registro_acciones" }, (payload) => onInsert(payload.new))
      .subscribe();
    return () => { try { supabase.removeChannel(channel); } catch (e) {} };
  },
};

export const trackingStore = {
  // El estado de UN envío. Por función: el cliente sigue el suyo sin que
  // quede abierta la lista de todos los recorridos.
  async get(id) {
    if (!id) return null;
    const { data, error } = await supabase.rpc("seguimiento_envio", { p_id: id });
    if (error) throw error;
    return data || null;
  },
  async listActivos() {
    const { data } = await supabase.from("envio_tracking").select("*").eq("activo", true);
    return data || [];
  },
  async iniciarVarios(ids, meta) {
    const results = [];
    for (const id of ids) results.push(await this.iniciar(id, meta));
    return results;
  },
  async terminarVarios(ids) {
    if (!ids || !ids.length) return;
    await supabase.from("envio_tracking").update({ activo: false }).in("id", ids);
  },
  async iniciar(id, meta) {
    if (!id) return null;
    const row = {
      id,
      activo: true,
      fletero: meta?.fletero || null,
      cliente_nombre: meta?.clienteNombre || null,
      destino_lat: meta?.destinoLat ?? null,
      destino_lng: meta?.destinoLng ?? null,
      destino_texto: meta?.destinoTexto || null,
      fletero_token: meta?.fleteroToken || null,
      iniciado_at: new Date().toISOString(),
      flete_lat: null, flete_lng: null, flete_at: null, eta_min: null, distancia_km: null,
    };
    const { error } = await supabase.from("envio_tracking").upsert(row, { onConflict: "id" });
    if (error) throw error;
    return row;
  },
  async terminar(id) {
    if (!id) return;
    await supabase.from("envio_tracking").update({ activo: false }).eq("id", id);
  },
  // Manda la posición del navegador al endpoint. El token identifica el
  // dispositivo que inició el recorrido: solo esa ubicación entra al mapa.
  async mandarPosicion(lat, lng, token) {
    try {
      await fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lat, lng, token }),
        keepalive: true,
      });
    } catch (e) { /* mejor esfuerzo */ }
  },
  async geocodificar(direccion) {
    try {
      const r = await fetch("/api/geocodificar?q=" + encodeURIComponent(direccion));
      const j = await r.json();
      return j && j.ok ? { lat: j.lat, lng: j.lng, texto: j.texto } : null;
    } catch (e) { return null; }
  },
  subscribe(id, onChange) {
    if (!haySesion) return sinEscucha(); // el cliente refresca el mapa por sondeo
    const channel = supabase
      .channel("envio-tracking-" + Math.random().toString(36).slice(2, 8))
      .on("postgres_changes", { event: "*", schema: "public", table: "envio_tracking", filter: `id=eq.${id}` }, onChange)
      .subscribe();
    return () => { try { supabase.removeChannel(channel); } catch (e) {} };
  },
};

// Precarga del arranque (18/12/2026): la app abría pidiendo más de 40 claves
// de a una, esperando cada respuesta (unos 0,15 s cada una: 6-7 s en total).
// Ahora se piden todas juntas en una sola consulta y cada get() del arranque
// sale de acá. Se usa una sola vez por clave y dura poco: lo que se lea
// después vuelve a ir a la base, así nunca queda un dato viejo.
const precarga = new Map();
const PRECARGA_VIGENCIA_MS = 60000;
let precargaHasta = 0;
let ultimasFilasPrecargadas = [];
// Lo que trajo la última precarga, tal cual: es lo que se guarda en la copia.
export function ultimaPrecarga() { return ultimasFilasPrecargadas; }
// Arranque desde la copia del teléfono: las mismas lecturas, sin ir a la base.
export function precargarDesdeCopia(kv, claves) {
  precarga.clear();
  (claves || []).forEach((k) => precarga.set(k, null));
  Object.entries(kv || {}).forEach(([k, v]) => precarga.set(k, { key: k, value: v, updated_at: "" }));
  precargaHasta = Date.now() + PRECARGA_VIGENCIA_MS;
}

export const storage = {
  async precargar(keys = []) {
    if (!keys.length) return;
    const { data, error } = await supabase.from(TABLE).select("key, value, updated_at").in("key", keys);
    if (error) throw error;
    precarga.clear();
    keys.forEach((k) => precarga.set(k, null));
    (data || []).forEach((d) => precarga.set(d.key, { key: d.key, value: d.value, updated_at: d.updated_at }));
    ultimasFilasPrecargadas = data || [];
    precargaHasta = Date.now() + PRECARGA_VIGENCIA_MS;
  },

  async get(key) {
    if (precarga.has(key)) {
      const guardado = precarga.get(key);
      precarga.delete(key);
      if (Date.now() <= precargaHasta) return guardado;
    }
    const { data, error } = await supabase
      .from(TABLE)
      .select("key, value, updated_at")
      .eq("key", key)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    return { key: data.key, value: data.value, updated_at: data.updated_at };
  },

  async getMany(keys = []) {
    let query = supabase.from(TABLE).select("key, value, updated_at");
    if (keys.length) query = query.in("key", keys);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  async getVersions(keys = []) {
    let query = supabase.from(TABLE).select("key, updated_at");
    if (keys.length) query = query.in("key", keys);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  async set(key, value, _compartido, opciones) {
    revisarPausa(opciones);
    precarga.delete(key);
    const { data, error } = await supabase
      .from(TABLE)
      .upsert({ key, value, updated_at: new Date().toISOString() })
      .select("key, value, updated_at")
      .maybeSingle();

    if (error) throw error;
    if (data) broadcastChange(data);
    return data ? { key: data.key, value: data.value, updated_at: data.updated_at } : null;
  },

  async delete(key, _compartido, opciones) {
    revisarPausa(opciones);
    precarga.delete(key);
    const { error } = await supabase.from(TABLE).delete().eq("key", key);
    if (error) throw error;
    return { key, deleted: true };
  },

  async list(prefix = "") {
    const query = supabase.from(TABLE).select("key");
    const { data, error } = prefix ? await query.like("key", `${prefix}%`) : await query;
    if (error) throw error;
    return { keys: (data || []).map((r) => r.key) };
  },

  subscribe(onChange, onStatus = () => {}) {
    syncListeners.add(onChange);
    statusListeners.add(onStatus);
    ensureSyncChannel();
    if (syncConnected) onStatus("SUBSCRIBED");

    return () => {
      syncListeners.delete(onChange);
      statusListeners.delete(onStatus);
    };
  },
};
