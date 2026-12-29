// Función serverless (Vercel Cron, de lunes a sábado entre las 19 y las 20 de
// Argentina): le recuerda a Sergio que anote lo que pagó. Al tocar el aviso se
// abre «Pagué algo». Usa las mismas variables de entorno que check-alerts.

import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { diaArgentino, recordatorioDePagos, suscripcionesDeSergio } from "./_recordar-pagos.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  if (process.env.CRON_SECRET && req.headers["authorization"] !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: "No autorizado" });
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return res.status(500).json({ error: "Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY." });
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return res.status(500).json({ error: "Faltan las claves VAPID." });

  try {
    const supabase = createClient(process.env.SUPABASE_URL.trim(), process.env.SUPABASE_SERVICE_ROLE_KEY.trim());
    const { data: todas, error } = await supabase.from("push_subscriptions").select("*").eq("rol", "admin");
    if (error) throw error;
    const subs = suscripcionesDeSergio(todas);
    if (!subs.length) return res.status(200).json({ ok: true, enviadas: 0, motivo: "sin avisos activados" });

    const { data: filas, error: errorKv } = await supabase.from("kv_store").select("key,value").in("key", ["pagos-por-completar", "payments", "deudas-v2"]);
    if (errorKv) throw errorKv;
    const leer = (clave) => {
      try { const v = JSON.parse((filas || []).find((f) => f.key === clave)?.value || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; }
    };
    const aviso = recordatorioDePagos({ deudas: leer("deudas-v2"), avisos: leer("pagos-por-completar"), compras: leer("payments"), hoy: diaArgentino(Date.now()) });
    if (!aviso) return res.status(200).json({ ok: true, enviadas: 0, motivo: "ya anotó algo hoy" });

    webpush.setVapidDetails((process.env.VAPID_SUBJECT || "mailto:contacto@decoglass.com").trim(), process.env.VAPID_PUBLIC_KEY.trim(), process.env.VAPID_PRIVATE_KEY.trim());
    let enviadas = 0;
    const bajas = [], errores = [];
    for (const sub of subs) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(aviso));
        enviadas++;
      } catch (err) {
        errores.push(err?.statusCode || err?.message || "error");
        if (err && (err.statusCode === 404 || err.statusCode === 410)) bajas.push(sub.id);
      }
    }
    if (bajas.length) await supabase.from("push_subscriptions").delete().in("id", bajas);
    return res.status(200).json({ ok: true, enviadas, bajas: bajas.length, errores });
  } catch (e) {
    console.error("recordar-pagos falló:", e?.message || e);
    return res.status(500).json({ error: "No se pudo mandar el recordatorio." });
  }
}
