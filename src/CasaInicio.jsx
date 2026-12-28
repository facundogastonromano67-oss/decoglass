import { useMemo, useState } from "react";
import { ChevronRight, Lock } from "lucide-react";

/* ===========================================================================
   LA CASA DEL INICIO (24/12/2026)
   Facundo pidió ver la empresa como una casa sin techo, vista desde arriba.
   Está todo dibujado acá con formas (SVG), sin ninguna imagen: pesa poco, no
   baja nada de Supabase y cambia sola con el modo claro y el oscuro (de noche
   se ven prendidos los espejos).

   Las medidas son "baldosas": x va hacia abajo a la derecha, y hacia abajo a
   la izquierda, z hacia arriba. Lo que se dibuja después tapa a lo anterior,
   así que en cada ambiente las cosas van de atrás para adelante.
   =========================================================================== */
const U = 46, CX = 0.8, CY = 0.53, CZ = 0.74;
const px = (x, y) => (x - y) * CX * U;
const py = (x, y, z = 0) => ((x + y) * CY - z * CZ) * U;
const pt = (x, y, z) => `${px(x, y).toFixed(1)},${py(x, y, z).toFixed(1)}`;
const pts = (lista) => lista.map((p) => pt(p[0], p[1], p[2] || 0)).join(" ");

const Plano = ({ p, c, o, borde }) => <polygon points={pts(p)} fill={c} opacity={o} stroke={borde} strokeWidth={borde ? 1 : 0} strokeLinejoin="round" />;
// Una caja: la tapa con su color y los dos costados que se ven, más oscuros.
function Caja({ x, y, z = 0, w, d, h, c, tapa }) {
  const X = x + w, Y = y + d, Z = z + h;
  const izq = [[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]];
  const der = [[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]];
  return (
    <g>
      <Plano p={izq} c={c} /><Plano p={izq} c="#141026" o={0.14} />
      <Plano p={der} c={c} /><Plano p={der} c="#141026" o={0.3} />
      <Plano p={[[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]]} c={tapa || c} />
    </g>
  );
}
const Sombra = ({ x, y, w, d }) => <Plano p={[[x, y, 0], [x + w, y, 0], [x + w, y + d, 0], [x, y + d, 0]]} c="#141026" o={0.16} />;
function Mesa({ x, y, w, d, h = 0.62, c = "var(--c-madera)" }) {
  const pata = (a, b) => <Caja x={a} y={b} w={0.1} d={0.1} h={h} c="var(--c-metal)" />;
  return <g><Sombra x={x} y={y} w={w} d={d} />{pata(x + 0.05, y + d - 0.15)}{pata(x + w - 0.15, y + 0.05)}{pata(x + w - 0.15, y + d - 0.15)}<Caja x={x} y={y} z={h} w={w} d={d} h={0.09} c={c} /></g>;
}
// Espejo LED colgado: "x" en la pared del fondo izquierda (mira a la derecha),
// "y" en la del fondo derecha.
function EspejoPared({ pared, en, desde, ancho, z = 0.55, alto = 1.1, redondo }) {
  const a3 = (s, v) => (pared === "x" ? [en + 0.03, desde + s, z + v] : [desde + s, en + 0.03, z + v]);
  const forma = (m) => (redondo
    ? Array.from({ length: 28 }, (_, i) => { const t = (i / 28) * Math.PI * 2; return a3(ancho / 2 + Math.cos(t) * (ancho / 2 + m), alto / 2 + Math.sin(t) * (alto / 2 + m)); })
    : [a3(-m, -m), a3(ancho + m, -m), a3(ancho + m, alto + m), a3(-m, alto + m)]);
  return (
    <g>
      <Plano p={forma(0.26)} c="var(--c-luz)" o="var(--c-halo)" />
      <Plano p={forma(0.13)} c="var(--c-luz)" o="var(--c-halo)" />
      <Plano p={forma(0.05)} c="var(--c-luz)" />
      <Plano p={forma(-0.03)} c="var(--c-espejo)" />
      {!redondo && <Plano p={[a3(ancho * 0.15, alto * 0.95), a3(ancho * 0.45, alto * 0.95), a3(ancho * 0.2, alto * 0.1), a3(0.02, alto * 0.1)]} c="#FFFFFF" o={0.35} />}
    </g>
  );
}
function EspejoAcostado({ x, y, z, w, d }) {
  const r = (m) => [[x + m, y + m, z], [x + w - m, y + m, z], [x + w - m, y + d - m, z], [x + m, y + d - m, z]];
  return <g><Plano p={r(-0.07)} c="var(--c-luz)" o="var(--c-halo)" /><Plano p={r(0)} c="var(--c-luz)" /><Plano p={r(0.07)} c="var(--c-espejo)" /></g>;
}
function Planta({ x, y, s = 1 }) {
  const X = px(x + 0.2, y + 0.2), Y = py(x + 0.2, y + 0.2, 0.42 * s);
  return (
    <g>
      <Sombra x={x} y={y} w={0.4 * s} d={0.4 * s} />
      <Caja x={x} y={y} w={0.4 * s} d={0.4 * s} h={0.36 * s} c="var(--c-maceta)" />
      {[[-11, -9, 8], [10, -8, 8], [0, -20, 10], [-7, -22, 7], [8, -20, 7]].map(([a, b, r], i) => <circle key={i} cx={X + a * s} cy={Y + b * s} r={r * s} fill={i % 2 ? "var(--c-hoja2)" : "var(--c-hoja)"} />)}
    </g>
  );
}
function Arbol({ x, y, s = 1 }) {
  const X = px(x, y), Y = py(x, y);
  return (
    <g>
      <ellipse cx={X} cy={Y} rx={26 * s} ry={13 * s} fill="#141026" opacity=".16" />
      <rect x={X - 4 * s} y={Y - 34 * s} width={8 * s} height={35 * s} rx={3} fill="var(--c-tronco)" />
      <circle cx={X - 14 * s} cy={Y - 46 * s} r={20 * s} fill="var(--c-hoja2)" />
      <circle cx={X + 14 * s} cy={Y - 44 * s} r={19 * s} fill="var(--c-hoja2)" />
      <circle cx={X} cy={Y - 62 * s} r={24 * s} fill="var(--c-hoja)" />
    </g>
  );
}
function Compu({ x, y, z = 0.71, mira = "x" }) {
  const p = mira === "x"
    ? [[x + 0.09, y + 0.05, z + 0.17], [x + 0.09, y + 0.67, z + 0.17], [x + 0.09, y + 0.67, z + 0.55], [x + 0.09, y + 0.05, z + 0.55]]
    : [[x + 0.05, y + 0.09, z + 0.17], [x + 0.67, y + 0.09, z + 0.17], [x + 0.67, y + 0.09, z + 0.55], [x + 0.05, y + 0.09, z + 0.55]];
  return (
    <g>
      {mira === "x"
        ? <><Caja x={x - 0.05} y={y + 0.24} z={z} w={0.2} d={0.24} h={0.12} c="var(--c-metal)" /><Caja x={x} y={y} z={z + 0.12} w={0.08} d={0.72} h={0.48} c="var(--c-oscuro)" /></>
        : <><Caja x={x + 0.24} y={y - 0.05} z={z} w={0.24} d={0.2} h={0.12} c="var(--c-metal)" /><Caja x={x} y={y} z={z + 0.12} w={0.72} d={0.08} h={0.48} c="var(--c-oscuro)" /></>}
      <Plano p={p} c="var(--c-pantalla)" />
    </g>
  );
}
function Silla({ x, y, c = "var(--c-indigo)" }) {
  return <g><Sombra x={x} y={y} w={0.55} d={0.55} /><Caja x={x} y={y} w={0.1} d={0.55} h={0.85} c={c} /><Caja x={x + 0.1} y={y} z={0.12} w={0.45} d={0.55} h={0.28} c={c} /></g>;
}
const Bulto = ({ x, y, z = 0, w = 0.6, d = 0.6, h = 0.5 }) => (
  <g><Caja x={x} y={y} z={z} w={w} d={d} h={h} c="var(--c-carton)" /><Plano p={[[x + w * 0.4, y, z + h], [x + w * 0.6, y, z + h], [x + w * 0.6, y + d, z + h], [x + w * 0.4, y + d, z + h]]} c="var(--c-cinta)" /></g>
);
// Quien tiene el turno abierto aparece parado en su ambiente.
const ROPA = ["#1F6FA8", "#C0563B", "#2F8A6C", "#8A5FC0", "#D29A2E"];
const PELO = ["#3A2A22", "#6B4630", "#1E1A1C", "#8A5E34", "#4A3A34"];
const RULOS = [[-8.2, -35.6], [8.2, -35.6], [-9.6, -40], [9.6, -40], [-9.2, -44.8], [9.2, -44.8], [-7.2, -49], [7.2, -49], [-3.8, -51.8], [3.8, -51.8], [0, -52.6], [-4.6, -47.4], [4.6, -47.4], [0, -48.4]];
function Persona({ x, y, n = 0, con }) {
  const X = px(x, y), Y = py(x, y);
  return (
    <g>
      <ellipse cx={X} cy={Y} rx="12" ry="6" fill="#141026" opacity=".22" />
      <path d={`M${X - 6} ${Y - 1} v-14 h12 v14 h-5 v-9 h-2 v9 z`} fill="#2B2650" />
      <rect x={X - 9} y={Y - 36} width="18" height="23" rx="7" fill={ROPA[n % ROPA.length]} />
      <circle cx={X} cy={Y - 43} r="8" fill="#E8B892" />
      {con === "rulos"
        ? RULOS.map(([a, b]) => <circle key={`${a}${b}`} cx={X + a} cy={Y + b} r="3.5" fill="#6B4024" stroke="#472814" strokeWidth=".9" />)
        : <path d={`M${X - 8.4} ${Y - 43} a8.4 8.4 0 0 1 16.8 0 q-4 -4 -8.4 -3.4 q-5 .4 -8.4 3.4z`} fill={PELO[n % PELO.length]} />}
      {con === "corona" && (
        <g fill="#F6C445" stroke="#A86F10" strokeWidth="1" strokeLinejoin="round">
          <path d={`M${X - 8} ${Y - 49.4} l-1.6 -11 l5.2 4.6 l4.4 -7.4 l4.4 7.4 l5.2 -4.6 l-1.6 11 q-8 2.6 -16 0z`} />
          {[[-9.6, -61], [0, -64], [9.6, -61]].map(([a, b]) => <circle key={a} cx={X + a} cy={Y + b} r="1.9" />)}
          <circle cx={X} cy={Y - 52} r="1.7" fill="#D6455D" stroke="none" />
        </g>
      )}
    </g>
  );
}

const G = 0.16, ALTA = 1.95, BAJA = 0.72;
// Paredes: las dos del fondo son altas; las de adentro van bajas para ver todo.
const ParedX = ({ x, y1, y2, h }) => <Caja x={x - G / 2} y={y1} w={G} d={y2 - y1} h={h} c="var(--c-pared)" tapa="var(--c-tapa)" />;
const ParedY = ({ y, x1, x2, h }) => <Caja x={x1} y={y - G / 2} w={x2 - x1} d={G} h={h} c="var(--c-pared)" tapa="var(--c-tapa)" />;

function Piso({ r, c, tipo }) {
  const [x1, y1, x2, y2] = r;
  const rayas = [];
  if (tipo === "tablas") for (let y = y1 + 0.5; y < y2; y += 0.5) rayas.push([[x1, y], [x2, y]]);
  if (tipo === "baldosas") { for (let y = y1 + 1; y < y2; y += 1) rayas.push([[x1, y], [x2, y]]); for (let x = x1 + 1; x < x2; x += 1) rayas.push([[x, y1], [x, y2]]); }
  return (
    <g>
      <Plano p={[[x1, y1], [x2, y1], [x2, y2], [x1, y2]]} c={c} />
      {rayas.map((l, i) => <polyline key={i} points={pts(l)} stroke="#141026" strokeOpacity=".1" strokeWidth="1.2" fill="none" />)}
    </g>
  );
}

// r = [x1, y1, x2, y2] · etiqueta = dónde va el cartel (en baldosas)
const AMBIENTES = [
  {
    id: "fabrica", r: [0, 0, 8, 6], etiqueta: [4.6, 4.7], cel: [4.2, 3], gente: [[1.7, 3.8], [7.1, 3.9], [2.2, 5.2]],
    dibujo: () => (
      <>
        <Piso r={[0, 0, 8, 6]} c="var(--c-piso-fabrica)" tipo="baldosas" />
        <ParedY y={0} x1={0} x2={8} h={ALTA} /><ParedX x={0} y1={0} y2={6} h={ALTA} />
        <EspejoPared pared="y" en={0.08} desde={3.1} ancho={0.95} alto={0.95} z={0.75} redondo />
        <EspejoPared pared="y" en={0.08} desde={4.7} ancho={1.5} alto={0.85} z={0.8} />
        <EspejoPared pared="x" en={0.08} desde={4.3} ancho={1.1} alto={1.15} z={0.5} />
        {/* grabadora */}
        <Sombra x={0.5} y={0.4} w={1.9} d={1.1} /><Caja x={0.5} y={0.4} w={1.8} d={1} h={0.75} c="var(--c-metal)" /><Caja x={0.6} y={0.5} z={0.75} w={1.6} d={0.35} h={0.45} c="var(--c-oscuro)" />
        <EspejoAcostado x={0.8} y={0.95} z={0.76} w={1.2} d={0.38} />
        {/* vidrios parados */}
        <Sombra x={0.35} y={1.9} w={1} d={1.9} />
        {[0, 1, 2, 3].map((i) => <g key={i} opacity=".88"><Caja x={0.4 + i * 0.2} y={2 + i * 0.05} w={0.06} d={1.7} h={1.25 - i * 0.12} c="var(--c-vidrio)" /></g>)}
        {/* mesa de corte */}
        <Mesa x={2.7} y={1.6} w={2.5} d={1.5} c="var(--c-tela)" /><Caja x={2.95} y={1.8} z={0.72} w={1.9} d={1.05} h={0.05} c="var(--c-vidrio)" />
        <polyline points={pts([[3.7, 1.8, 0.78], [3.7, 2.85, 0.78]])} stroke="#fff" strokeWidth="2" />
        {/* banco de armado */}
        <Mesa x={6.1} y={0.9} w={1.3} d={3} /><EspejoAcostado x={6.25} y={1.1} z={0.72} w={1} d={1.05} /><EspejoAcostado x={6.25} y={2.5} z={0.72} w={1} d={1.05} />
      </>
    ),
  },
  {
    id: "logistica", r: [8, 0, 14, 6], etiqueta: [11.2, 4.4], cel: [11.9, 3.2], gente: [[9.6, 3.4], [12.4, 3.6]],
    dibujo: () => (
      <>
        <Piso r={[8, 0, 14, 6]} c="var(--c-piso-logistica)" tipo="baldosas" />
        <ParedY y={0} x1={8} x2={14} h={ALTA} /><ParedX x={8} y1={0} y2={3.6} h={BAJA} /><ParedX x={8} y1={5} y2={6} h={BAJA} />
        {/* estantería */}
        <Sombra x={8.6} y={0.2} w={3.2} d={0.8} />
        {[0.12, 0.85].map((z) => <g key={z}><Caja x={8.6} y={0.2} z={z} w={3.1} d={0.7} h={0.07} c="var(--c-metal)" />{[0, 1, 2, 3].map((i) => <Bulto key={i} x={8.7 + i * 0.75} y={0.28} z={z + 0.07} w={0.58} d={0.52} h={0.42 + (i % 2) * 0.12} />)}</g>)}
        {/* espejos embalados, parados */}
        {[0, 1, 2].map((i) => <Caja key={i} x={12.3 + i * 0.32} y={0.25} w={0.16} d={1.5} h={1.3 - i * 0.12} c="var(--c-carton)" />)}
        {/* pallet */}
        <Sombra x={9} y={2.1} w={1.5} d={1.4} /><Caja x={9} y={2.1} w={1.5} d={1.4} h={0.14} c="var(--c-madera)" /><Bulto x={9.1} y={2.2} z={0.14} w={0.65} d={1.1} h={0.6} /><Bulto x={9.8} y={2.2} z={0.14} w={0.6} d={0.6} h={0.45} />
        {/* rampa de salida */}
        <Plano p={[[13.2, 1.9], [14.9, 1.9], [14.9, 3.9], [13.2, 3.9]]} c="var(--c-camino)" />
      </>
    ),
  },
  {
    id: "ventas", r: [0, 6, 5, 11], etiqueta: [2.9, 9.7], cel: [1.3, 8.7], gente: [[3.6, 8.1], [2.4, 9.8]],
    dibujo: () => (
      <>
        <Piso r={[0, 6, 5, 11]} c="var(--c-piso-ventas)" tipo="tablas" />
        <ParedX x={0} y1={6} y2={11} h={ALTA} /><ParedY y={6} x1={0} x2={2.6} h={BAJA} /><ParedY y={6} x1={3.8} x2={5} h={BAJA} />
        <EspejoPared pared="x" en={0.08} desde={6.5} ancho={0.75} alto={1.4} z={0.3} />
        <EspejoPared pared="x" en={0.08} desde={7.85} ancho={1.05} alto={1.05} z={0.6} redondo />
        <EspejoPared pared="x" en={0.08} desde={9.5} ancho={1.1} alto={0.85} z={0.7} />
        <Plano p={[[0.9, 7.7], [3, 7.7], [3, 9.9], [0.9, 9.9]]} c="var(--c-alfombra)" />
        {/* sillón */}
        <Sombra x={1.1} y={6.5} w={1.6} d={0.8} /><Caja x={1.1} y={6.4} w={1.6} d={0.22} h={0.72} c="var(--c-indigo)" /><Caja x={1.1} y={6.62} w={1.6} d={0.55} h={0.34} c="var(--c-indigo)" />
        <Mesa x={1.4} y={8.3} w={0.9} d={0.9} h={0.28} />
        {/* mostrador */}
        <Sombra x={3.9} y={7.2} w={0.75} d={1.9} /><Caja x={3.9} y={7.2} w={0.7} d={1.8} h={0.72} c="var(--c-madera)" /><Compu x={4.1} y={7.6} z={0.72} />
        <Planta x={0.35} y={10.3} s={1.1} />
      </>
    ),
  },
  {
    id: "postventa", r: [5, 6, 9.5, 11], etiqueta: [7.4, 9.7], cel: [6.9, 9.3], gente: [[6.2, 8.4], [8.7, 8.6]],
    dibujo: () => (
      <>
        <Piso r={[5, 6, 9.5, 11]} c="var(--c-piso-postventa)" tipo="tablas" />
        <ParedY y={6} x1={5} x2={6.8} h={BAJA} /><ParedY y={6} x1={8} x2={9.5} h={BAJA} /><ParedX x={5} y1={6} y2={8.6} h={BAJA} /><ParedX x={5} y1={9.8} y2={11} h={BAJA} />
        <Mesa x={5.4} y={6.5} w={0.85} d={1.9} /><Compu x={5.55} y={6.95} /><Silla x={6.5} y={7.1} c="var(--c-ladrillo)" />
        {/* cajas que vuelven y un espejo para revisar */}
        <Sombra x={8.2} y={6.4} w={1} d={1} /><Bulto x={8.3} y={6.4} w={0.8} d={0.8} h={0.55} /><Bulto x={8.4} y={6.5} z={0.55} w={0.55} d={0.55} h={0.36} />
        <Mesa x={7.6} y={7.7} w={1.4} d={0.85} h={0.5} /><EspejoAcostado x={7.8} y={7.82} z={0.6} w={1} d={0.6} />
        <Planta x={5.35} y={10.3} />
      </>
    ),
  },
  {
    id: "administracion", r: [9.5, 6, 14, 11], etiqueta: [12, 9.7], cel: [12.9, 10.4], gente: [[11.3, 8.8], [12.5, 7.3]],
    // Acá no hay turnos: están siempre Facundo, con la corona, y la de rulos (28/12/2026).
    siempre: ["corona", "rulos"],
    dibujo: () => (
      <>
        <Piso r={[9.5, 6, 14, 11]} c="var(--c-piso-admin)" />
        <Plano p={[[10.3, 7.4], [13.2, 7.4], [13.2, 10], [10.3, 10]]} c="var(--c-alfombra2)" />
        <ParedY y={6} x1={9.5} x2={11.4} h={BAJA} /><ParedY y={6} x1={12.6} x2={14} h={BAJA} /><ParedX x={9.5} y1={6} y2={8.6} h={BAJA} /><ParedX x={9.5} y1={9.8} y2={11} h={BAJA} />
        {[0, 1].map((i) => <g key={i}><Caja x={12.75 + i * 0.6} y={6.25} w={0.55} d={0.6} h={0.95} c="var(--c-metal)" /><polyline points={pts([[12.85 + i * 0.6, 6.85, 0.62], [13.2 + i * 0.6, 6.85, 0.62]])} stroke="#fff" strokeOpacity=".7" strokeWidth="2" /></g>)}
        <Mesa x={9.9} y={6.5} w={0.9} d={2.2} c="var(--c-oscuro)" /><Compu x={10.05} y={6.65} /><Compu x={10.05} y={7.6} /><Silla x={11} y={7.3} />
        <Mesa x={12} y={7.9} w={1.3} d={0.9} h={0.55} /><Caja x={12.3} y={8.1} z={0.64} w={0.4} d={0.5} h={0.08} c="#FFFFFF" />
        <Planta x={13.3} y={10.3} s={1.1} />
      </>
    ),
  },
];

function Camioneta() {
  return (
    <g>
      <Plano p={[[14.6, 1.5], [18.4, 1.5], [18.4, 4.1], [14.6, 4.1]]} c="var(--c-camino)" />
      <Sombra x={15} y={1.9} w={3} d={1.7} />
      <Caja x={15} y={2} z={0.22} w={1.95} d={1.4} h={1.25} c="var(--c-camion)" />
      <Caja x={16.95} y={2.05} z={0.22} w={0.85} d={1.3} h={0.85} c="var(--c-indigo)" />
      <Plano p={[[17.8, 2.2, 0.65], [17.8, 3.2, 0.65], [17.8, 3.2, 1], [17.8, 2.2, 1]]} c="var(--c-vidrio)" />
      {[15.5, 17.2].map((x) => <circle key={x} cx={px(x, 3.4)} cy={py(x, 3.4, 0.2)} r="9" fill="#1B1830" stroke="#8D8AA3" strokeWidth="3" />)}
    </g>
  );
}

// ---- El barrio: lo que rodea a la casa para que no quede flotando en el
// vacío. Va en tonos cercanos al fondo y se esfuma hacia los bordes, así lo que
// se mira primero sigue siendo la casa. No se toca ni se abre nada.
function Casita({ x, y, w = 3, d = 2.6, h = 1.3, techo = "var(--b-techo)" }) {
  const X = x + w, Y = y + d, m = y + d / 2, r = h + 0.95, a = 0.18;
  const ventana = (p, i) => <Plano key={i} p={p} c="var(--b-ventana)" />;
  return (
    <g>
      <Plano p={[[x, y], [X + 0.5, y + 0.2], [X + 0.5, Y + 0.3], [x + 0.2, Y + 0.3]]} c="var(--b-sombra)" />
      <Caja x={x} y={y} w={w} d={d} h={h} c="var(--b-pared)" />
      <Plano p={[[X, y, h], [X, Y, h], [X, m, r]]} c="var(--b-pared)" /><Plano p={[[X, y, h], [X, Y, h], [X, m, r]]} c="#141026" o={0.22} />
      {[0.4, w - 1].map((s, i) => ventana([[x + s, Y, 0.45], [x + s + 0.6, Y, 0.45], [x + s + 0.6, Y, 0.95], [x + s, Y, 0.95]], i))}
      {ventana([[X, m - 0.3, 0.45], [X, m + 0.3, 0.45], [X, m + 0.3, 0.95], [X, m - 0.3, 0.95]], 2)}
      <Plano p={[[x - a, y - a, h - 0.1], [X + a, y - a, h - 0.1], [X + a, m, r], [x - a, m, r]]} c={techo} />
      <Plano p={[[x - a, Y + a, h - 0.1], [X + a, Y + a, h - 0.1], [X + a, m, r], [x - a, m, r]]} c={techo} /><Plano p={[[x - a, Y + a, h - 0.1], [X + a, Y + a, h - 0.1], [X + a, m, r], [x - a, m, r]]} c="#141026" o={0.12} />
    </g>
  );
}
const ArbolBarrio = ({ x, y, s = 0.8 }) => {
  const X = px(x, y), Y = py(x, y);
  return <g><ellipse cx={X} cy={Y} rx={20 * s} ry={10 * s} fill="var(--b-sombra)" /><rect x={X - 3 * s} y={Y - 26 * s} width={6 * s} height={27 * s} fill="var(--b-tronco)" /><circle cx={X} cy={Y - 42 * s} r={23 * s} fill="var(--b-hoja)" /></g>;
};
const Farol = ({ x, y }) => {
  const X = px(x, y), Y = py(x, y);
  return <g><circle cx={X} cy={Y - 62} r="30" fill="var(--c-luz)" opacity="var(--b-farol)" /><rect x={X - 1.5} y={Y - 58} width="3" height="58" fill="var(--b-poste)" /><circle cx={X} cy={Y - 62} r="6" fill="var(--b-foco)" /></g>;
};
const Auto = ({ x, y, largo = "x", c = "var(--b-auto)" }) => (largo === "x"
  ? <g><Caja x={x} y={y} z={0.12} w={1.8} d={0.85} h={0.36} c={c} /><Caja x={x + 0.4} y={y + 0.08} z={0.48} w={0.95} d={0.69} h={0.3} c="var(--b-ventana)" tapa={c} /></g>
  : <g><Caja x={x} y={y} z={0.12} w={0.85} d={1.8} h={0.36} c={c} /><Caja x={x + 0.08} y={y + 0.4} z={0.48} w={0.69} d={0.95} h={0.3} c="var(--b-ventana)" tapa={c} /></g>);

function Barrio() {
  const LEJOS = 46;
  const columnas = [[-LEJOS, -3.8], [-1.3, 19.5], [22, LEJOS + 14]], filas = [[-LEJOS, -3.8], [-1.3, 13.1], [15.6, LEJOS + 14]];
  const raya = (a, b) => <polyline points={pts([a, b])} stroke="var(--b-raya)" strokeWidth="2.5" strokeDasharray="16 18" fill="none" />;
  const rojo = "var(--b-techo)", azul = "var(--b-techo2)";
  // De atrás para adelante.
  const cosas = [
    [2, -8, <Casita x={2} y={-8} techo={azul} />], [7, -8.2, <Casita x={7} y={-8.2} w={3.6} />], [12.6, -7.8, <Casita x={12.6} y={-7.8} techo={azul} />], [17, -8, <Casita x={16.6} y={-8} w={2.6} />],
    [24, -8, <Casita x={23.6} y={-8} w={3.4} techo={azul} />], [29, -7.6, <Casita x={29} y={-7.6} />], [24, -13, <Casita x={24} y={-13.5} />],
    [-8, 1.4, <Casita x={-8} y={1} w={3.2} />], [-8, 5, <Casita x={-8} y={5} techo={azul} />], [-8, 9.4, <Casita x={-8} y={9.4} />],
    [-8.4, 17.2, <Casita x={-8.4} y={17.2} techo={azul} />], [-13.5, 17, <Casita x={-13.5} y={17} />],
    [-0.4, 17.2, <Casita x={-0.4} y={17.2} w={3.4} />], [5, 17.4, <Casita x={5} y={17.4} techo={azul} />], [10.4, 17.2, <Casita x={10.4} y={17.2} />],
    [24, -0.6, <Casita x={24} y={-0.6} />], [24, 4, <Casita x={24} y={4} techo={azul} />], [24, 8.6, <Casita x={24} y={8.6} />],
    ...[[-4.6, 0], [-4.5, 4.4], [-4.6, 8.6], [-4.5, 12.4], [5.8, -4.6], [11.6, -4.6], [16, -4.5], [20, -9], [22.8, -4.6], [27.8, -4.5], [-4.6, 16.4], [-9.6, 16.4], [3.9, 16.4], [9.2, 16.5], [14.4, 16.4], [22.9, 2.9], [22.9, 7.6], [28, -9.5], [-10, 21], [3, 21.5]].map(([x, y], i) => [x, y, <ArbolBarrio x={x} y={y} s={0.75 + (i % 3) * 0.14} />]),
    ...[[-1.0, 13.0], [9, 13.0], [19.3, 13.0], [19.3, 5.6], [19.3, -1.1], [-1.0, 5], [9, -1.1]].map(([x, y]) => [x, y, <Farol x={x} y={y} />]),
    [4, 14.5, <Auto x={4} y={14.5} />], [20.9, -1, <Auto x={20.9} y={-1.4} largo="y" c="var(--b-auto2)" />], [-3.5, 9, <Auto x={-3.5} y={10} largo="y" c="var(--b-auto2)" />], [15, -3.5, <Auto x={14} y={-3.5} />],
  ].sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  const cx = px(8.6, 5.9), cy = py(8.6, 5.9);
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="dg-barrio-luz" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1000" gradientTransform={`translate(${cx} ${cy}) scale(1 .47)`}>
          <stop offset=".5" stopColor="#fff" /><stop offset=".78" stopColor="#fff" stopOpacity=".45" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id="dg-barrio-borde" maskUnits="userSpaceOnUse" x={cx - 1000} y={cy - 470} width="2000" height="940"><rect x={cx - 1000} y={cy - 470} width="2000" height="940" fill="url(#dg-barrio-luz)" /></mask>
      </defs>
      <g mask="url(#dg-barrio-borde)">
        <rect x={cx - 1000} y={cy - 470} width="2000" height="940" fill="var(--b-calle)" />
        {columnas.map((a) => filas.map((b) => <Plano key={`${a[0]}|${b[0]}`} p={[[a[0], b[0]], [a[1], b[0]], [a[1], b[1]], [a[0], b[1]]]} c="var(--b-manzana)" />))}
        {[-2.55, 20.75].map((x) => <g key={x}>{raya([x, -30], [x, -4])}{raya([x, -1], [x, 13])}{raya([x, 16], [x, 40])}</g>)}
        {[-2.55, 14.35].map((y) => <g key={y}>{raya([-30, y], [-4, y])}{raya([-1, y], [19.4, y])}{raya([22.2, y], [44, y])}</g>)}
        <Plano p={[[18.3, 1.5], [19.5, 1.5], [19.5, 4.1], [18.3, 4.1]]} c="var(--b-calle)" /><Plano p={[[2.1, 12.2], [3.1, 12.2], [3.1, 13.1], [2.1, 13.1]]} c="var(--b-calle)" />
        {cosas.map((c, i) => <g key={i}>{c[2]}</g>)}
      </g>
    </g>
  );
}

const VISTA = { x: px(-0.6, 13.1), y: py(0, 0, 2.5), w: px(18.9, -0.6) - px(-0.6, 13.1), h: py(14.6, 12.7) - py(0, 0, 2.5) };

// Dónde va cada cartel. En el teléfono la casa es chica y van más separados.
const lugarDelCartel = (e, cual = "") => ({ [`--x${cual}`]: `${((px(...e) - VISTA.x) / VISTA.w) * 100}%`, [`--y${cual}`]: `${((py(...e) - VISTA.y) / VISTA.h) * 100}%` });

export default function CasaInicio({ sectores, onAbrir, bloqueado, detalle, gente }) {
  const [sobre, setSobre] = useState("");
  // El dibujo no cambia al pasar el mouse: se arma una vez sola.
  const dibujos = useMemo(() => Object.fromEntries(AMBIENTES.map((a) => [a.id, a.dibujo()])), []);
  const barrio = useMemo(() => <Barrio />, []);
  const visibles = AMBIENTES.filter((a) => sectores.some((s) => s.id === a.id));
  // Un sector agregado a mano no tiene ambiente dibujado: va como botón abajo.
  const sueltos = sectores.filter((s) => !AMBIENTES.some((a) => a.id === s.id));
  return (
    <div className="dg-casa">
      <div className="dg-casa-escena" style={{ aspectRatio: `${VISTA.w} / ${VISTA.h}` }}>
        <svg viewBox={`${VISTA.x} ${VISTA.y} ${VISTA.w} ${VISTA.h}`} aria-hidden="true" focusable="false">
          {barrio}
          <Plano p={[[-0.5, -0.5], [18.7, -0.5], [18.7, 12.3], [-0.5, 12.3]]} c="var(--c-cesped2)" />
          <g transform="translate(0 -7)"><Plano p={[[-0.5, -0.5], [18.7, -0.5], [18.7, 12.3], [-0.5, 12.3]]} c="var(--c-cesped)" /></g>
          <Arbol x={15.6} y={0.1} s={0.85} />
          <Caja x={-0.15} y={-0.15} z={-0.02} w={14.3} d={11.3} h={0.05} c="var(--c-vereda)" />
          {visibles.map((a) => {
            const quienes = (gente && gente[a.id]) || [];
            return (
              <g key={a.id} className={`dg-casa-amb${sobre === a.id ? " dg-casa-amb-on" : ""}${bloqueado(a.id) ? " dg-casa-amb-no" : ""}`}
                onClick={() => onAbrir(a.id)} onMouseEnter={() => setSobre(a.id)} onMouseLeave={() => setSobre("")}>
                {dibujos[a.id]}
                {(a.siempre || quienes).slice(0, a.gente.length).map((q, i) => <Persona key={q} x={a.gente[i][0]} y={a.gente[i][1]} n={i} con={a.siempre && q} />)}
                <polygon className="dg-casa-marco" points={pts([[a.r[0], a.r[1]], [a.r[2], a.r[1]], [a.r[2], a.r[3]], [a.r[0], a.r[3]]])} />
              </g>
            );
          })}
          {visibles.some((a) => a.id === "logistica") && <g className="dg-casa-amb" onClick={() => onAbrir("logistica")} onMouseEnter={() => setSobre("logistica")} onMouseLeave={() => setSobre("")}><Camioneta /></g>}
          {/* el bordecito de adelante */}
          <g pointerEvents="none">
            <ParedY y={11} x1={0} x2={2} h={0.2} /><ParedY y={11} x1={3.2} x2={14} h={0.2} />
            <ParedX x={14} y1={0} y2={1.9} h={0.2} /><ParedX x={14} y1={3.9} y2={11} h={0.2} />
            <Plano p={[[2.1, 11.1], [3.1, 11.1], [3.1, 12.3], [2.1, 12.3]]} c="var(--c-camino)" />
            <Arbol x={16.9} y={6.4} s={1.05} /><Arbol x={16} y={10.6} s={0.8} />
          </g>
        </svg>
        {visibles.map((a) => {
          const s = sectores.find((v) => v.id === a.id);
          const no = bloqueado(a.id);
          const d = no ? "Sin permiso" : detalle(a.id);
          const quienes = (gente && gente[a.id]) || [];
          return (
            <button type="button" key={a.id} className={`dg-casa-cartel${sobre === a.id ? " dg-casa-cartel-on" : ""}${no ? " dg-room-sin-permiso" : ""}`}
              style={{ ...lugarDelCartel(a.etiqueta), ...lugarDelCartel(a.cel, "-cel"), "--sc": `var(--dg-sec-${a.id})` }}
              onClick={() => onAbrir(a.id)} onMouseEnter={() => setSobre(a.id)} onMouseLeave={() => setSobre("")} onFocus={() => setSobre(a.id)} onBlur={() => setSobre("")}
              title={quienes.length ? `Con el turno abierto: ${quienes.join(", ")}` : undefined}
              aria-label={`Abrir ${s.name}${d ? `. ${d}` : ""}`}>
              <strong>{no && <Lock size={11} />} {s.name.replace(" y Distribución", "")}</strong>
              {d && <small>{d}</small>}
            </button>
          );
        })}
      </div>
      {/* En el teléfono la casa queda chica: abajo va la lista, cómoda para el
          dedo y con lo que tiene pendiente cada uno. En la compu no se ve. */}
      <div className="dg-casa-lista">
        {sectores.filter((s) => AMBIENTES.some((a) => a.id === s.id)).map((s) => {
          const no = bloqueado(s.id);
          return (
            <button type="button" key={s.id} className={no ? "dg-room-sin-permiso" : ""} style={{ "--sc": `var(--dg-sec-${s.id})` }} onClick={() => onAbrir(s.id)}>
              <i /><span><strong>{s.name.replace(" y Distribución", "")}</strong><small>{no ? "Sin permiso" : detalle(s.id)}</small></span><ChevronRight size={16} />
            </button>
          );
        })}
      </div>
      {sueltos.length > 0 && (
        <div className="dg-casa-sueltos">{sueltos.map((s) => <button type="button" className="dg-btn-ghost" key={s.id} onClick={() => onAbrir(s.id)}>{s.name}</button>)}</div>
      )}
    </div>
  );
}
