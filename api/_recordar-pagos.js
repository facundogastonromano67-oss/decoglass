// Qué decirle a Sergio para que anote lo que pagó (Facundo, 29/12/2026). Cuentas
// puras, sin red: las usa api/recordar-pagos.js y se prueban solas.
//   · Si ese día ya anotó algo, no se le manda nada.
//   · Si ese día vencía una cuota o un resumen sin marcar, se lo nombra.
//   · Nunca lleva montos: el aviso se ve con el teléfono bloqueado.

const esSergio = (nombre) => /sergio/i.test(String(nombre || ""));
export function suscripcionesDeSergio(subs) {
  return (subs || []).filter((s) => s && s.rol === "admin" && esSergio(s.usuario_nombre));
}

// El día de Argentina (UTC-3, sin horario de verano) de un momento cualquiera.
export function diaArgentino(momento) {
  const t = new Date(momento).getTime();
  return Number.isNaN(t) ? "" : new Date(t - 3 * 3600000).toISOString().slice(0, 10);
}

export function anotoAlgoHoy({ avisos, compras, hoy }) {
  return (avisos || []).some((a) => a && esSergio(a.quien) && diaArgentino(a.cuando) === hoy)
    || (compras || []).some((c) => c && esSergio(c.cargadoPor) && c.fecha === hoy);
}

// La fecha del próximo pago de una deuda: la misma cuenta que pagosProgramados en
// la app, solo para el primero que falta.
export function proximoPago(d) {
  const tipo = d?.tipo || "unico";
  if (!d || tipo === "flexible") return "";
  if (tipo === "unico") return d.estado !== "pagada" ? d.fecha || "" : "";
  if (d.estado === "terminada" || !d.proximoVencimiento) return "";
  const nro = Number(d.cuotaProxima) || 1;
  if (tipo === "cuotas" && nro > (Number(d.cuotasTotal) || 0)) return "";
  const [y, m, dia] = d.proximoVencimiento.split("-").map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const fecha = `${d.proximoVencimiento.slice(0, 7)}-${String(Math.min(Number(d.dia) || dia, ultimo)).padStart(2, "0")}`;
  if (tipo === "tarjeta" && d.hasta && fecha > `${d.hasta}-31`) return "";
  return d.ajustes?.[`${d.id}:${tipo === "cuotas" ? nro : fecha}`]?.fecha || fecha;
}
export function vencenEseDia(deudas, hoy) {
  return (deudas || []).filter((d) => proximoPago(d) === hoy).map((d) => String(d.motivo || "").trim()).filter(Boolean);
}

function enLista(nombres) {
  const van = nombres.slice(0, 2), mas = nombres.length - van.length;
  return mas > 0 ? `${van.join(", ")} y ${mas} más` : van.join(" y ");
}
export function recordatorioDePagos({ deudas, avisos, compras, hoy }) {
  if (anotoAlgoHoy({ avisos, compras, hoy })) return null;
  const vencen = vencenEseDia(deudas, hoy);
  return {
    title: "¿Pagaste algo hoy?",
    body: vencen.length ? `Hoy vencía ${enLista(vencen)}. Si ya lo pagaste, anotalo: foto y monto.` : "Anotalo ahora: foto y monto.",
    url: "/?pague=1",
    tag: `pagos-${hoy}`,
  };
}
