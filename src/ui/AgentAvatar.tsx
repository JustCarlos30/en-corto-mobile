// Los personajes del equipo, tomados de la landing (src/scripts/nube.js):
// misma caja de 120 × 104, mismas formas, paletas y cara de dos pastillas.
// La landing los dibuja con SVG; aquí se arman con vistas (círculos, rectángulos
// redondeados y giros) para no sumar una dependencia gráfica. Las siluetas con
// curvas (campana, comprobante, etiqueta) quedan aproximadas; el color plano,
// la proporción y la cara son los mismos.
import { type ReactNode, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { type AgentId, agentById } from "../lib/agents";
import { colors, currentScheme, themed } from "../theme/tokens";
import { Text } from "./Text";

const INK = "#11140a";

interface Palette {
  base: string;
  lo: string;
  eye: string;
}

// Paletas de la landing (`base`, `lo`, `eye`; el `hi` solo sirve al degradado).
const PALETTES = {
  lima: { base: "#c6ef33", lo: "#b3e126", eye: INK },
  nublado: { base: "#b3bb91", lo: "#a3ab81", eye: INK },
  sol: { base: "#d0fa40", lo: "#bfee2f", eye: INK },
  crema: { base: "#e6e5dc", lo: "#d8d7cd", eye: INK },
  gris: { base: "#93968a", lo: "#86897d", eye: INK },
  humo: { base: "#474b41", lo: "#3e4138", eye: "#dfe2d3" },
  pagado: { base: "#d5ef7c", lo: "#c7e56a", eye: INK },
} as const satisfies Record<string, Palette>;

export type PaletteName = keyof typeof PALETTES;

interface Face {
  ang: number;
  h: number;
  look: [number, number];
  tilt?: [number, number];
  thin?: number;
  happy?: boolean;
}

// Gestos de la landing (FACES).
const FACES = {
  escucha: { ang: 18, h: 1, look: [2, 0] },
  lee: { ang: -8, h: 0.9, look: [-5, -3] },
  propone: { ang: 0, h: 1.12, look: [0, -1] },
  manda: { ang: 28, h: 0.95, look: [5, 0] },
  desconfia: {
    ang: 76,
    h: 0.82,
    look: [-4, 2],
    tilt: [-6, 8],
    thin: 0.62,
  },
  yacayo: { ang: 0, h: 1, look: [0, -1], happy: true },
} as const satisfies Record<string, Face>;

export type FaceName = keyof typeof FACES;

type Fill = "base" | "lo" | "eye" | "cut";
/** c = círculo (cx, cy, r) · r = rectángulo (x, y, w, h, rx, giro) · t = solo esquinas de arriba. */
type Part =
  | { t: "c"; cx: number; cy: number; r: number; fill?: Fill }
  | {
      t: "r";
      x: number;
      y: number;
      w: number;
      h: number;
      rx: number;
      rot?: number;
      fill?: Fill;
      top?: boolean;
    };

const c = (cx: number, cy: number, r: number, fill?: Fill): Part => ({
  t: "c",
  cx,
  cy,
  r,
  fill,
});
const r = (
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
  fill?: Fill,
  rot?: number,
  top?: boolean,
): Part => ({ t: "r", x, y, w, h, rx, fill, rot, top });

interface Look {
  parts: Part[];
  face: [number, number];
  palette: PaletteName;
  mood: FaceName;
}

// La caja de cada personaje (nube.js, KINDS) y a quién representa (CREW).
const LOOKS: Record<AgentId, Look> = {
  "en-corto": {
    // Lóbulo grande arriba, dos chicos a los lados, panza plana.
    parts: [c(34, 60, 17), c(57, 47, 22), c(82, 52, 19), r(13, 58, 94, 32, 16)],
    face: [61, 67],
    palette: "lima",
    mood: "escucha",
  },
  agenda: {
    // Hoja con encabezado y dos argollas.
    parts: [
      r(31, 30, 58, 58, 15),
      r(31, 30, 58, 15, 15, "lo", 0, true),
      r(44, 22, 7, 15, 3.5, "eye"),
      r(69, 22, 7, 15, 3.5, "eye"),
    ],
    face: [60, 67],
    palette: "crema",
    mood: "lee",
  },
  quien: {
    // Etiqueta de nombre con su ojillo.
    parts: [
      r(40, 32, 54, 56, 6),
      r(30, 50, 20, 20, 3, undefined, 45),
      c(41, 60, 3.6, "eye"),
    ],
    face: [68, 60],
    palette: "gris",
    mood: "propone",
  },
  memoria: {
    // Carpeta con pestaña.
    parts: [
      r(28, 32, 30, 18, 7),
      r(28, 38, 64, 50, 15),
      r(28, 50, 64, 4, 0, "lo"),
    ],
    face: [60, 68],
    palette: "gris",
    mood: "escucha",
  },
  banco: {
    // Comprobante con dientes abajo y dos renglones.
    parts: [
      r(34, 28, 52, 58, 6),
      ...Array.from({ length: 8 }, (_, i) =>
        r(34 + 3.25 + i * 6.5 - 2.5, 86 - 2.5, 5, 5, 0, "cut", 45),
      ),
      r(44, 68, 32, 4, 2, "lo"),
      r(44, 75, 20, 4, 2, "lo"),
    ],
    face: [60, 50],
    palette: "crema",
    mood: "desconfia",
  },
  recordatorio: {
    // Campana con badajo.
    parts: [
      c(60, 26, 5),
      c(60, 52, 23),
      r(37, 52, 46, 27, 0),
      r(31, 76, 58, 7, 3),
      c(60, 88, 6, "lo"),
    ],
    face: [60, 59],
    palette: "humo",
    mood: "manda",
  },
};

const EYE = { w: 7.6, h: 16, gap: 17 };

export interface AgentAvatarProps {
  id: AgentId;
  /** Ancho en puntos; el alto es 104/120 de eso. */
  size?: number;
  /** Para «¡Ya cayó!»: la cara de la landing para cuando cae un pago. */
  mood?: FaceName;
  palette?: PaletteName;
  /** Color de lo que hay detrás (los dientes del comprobante lo usan). */
  background?: string;
}

export function AgentAvatar({
  id,
  size = 28,
  mood,
  palette,
  background = colors.surface,
}: AgentAvatarProps) {
  const look = LOOKS[id];
  const pal = PALETTES[palette ?? look.palette];
  const face: Face = FACES[mood ?? look.mood];
  const k = size / 120;
  const fills = useMemo(
    () => ({ base: pal.base, lo: pal.lo, eye: pal.eye, cut: background }),
    [pal, background],
  );
  const [fx, fy] = look.face;
  const [lx, ly] = face.look;
  const gap = EYE.gap - Math.abs(lx) * 0.25;
  const w = EYE.w * (face.thin ?? 1);
  const h = Math.max(w, EYE.h * face.h);

  const parts: ReactNode[] = look.parts.map((p, i) => {
    const color = fills[p.fill ?? "base"];
    if (p.t === "c")
      return (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: lista fija por personaje.
          key={i}
          style={{
            position: "absolute",
            left: (p.cx - p.r) * k,
            top: (p.cy - p.r) * k,
            width: p.r * 2 * k,
            height: p.r * 2 * k,
            borderRadius: p.r * k,
            backgroundColor: color,
          }}
        />
      );
    const rad = p.rx * k;
    return (
      <View
        // biome-ignore lint/suspicious/noArrayIndexKey: lista fija por personaje.
        key={i}
        style={{
          position: "absolute",
          left: p.x * k,
          top: p.y * k,
          width: p.w * k,
          height: p.h * k,
          backgroundColor: color,
          ...(p.top
            ? { borderTopLeftRadius: rad, borderTopRightRadius: rad }
            : { borderRadius: rad }),
          ...(p.rot ? { transform: [{ rotate: `${p.rot}deg` }] } : {}),
        }}
      />
    );
  });

  const eyes = [-1, 1].map((side, i) => {
    const cx = fx + (side * gap) / 2 + lx;
    const cy = fy + ly;
    if (face.happy)
      // Ojos contentos: un arco (∩) en lugar de la pastilla.
      return (
        <View
          key={side}
          style={{
            position: "absolute",
            left: (cx - 4.6) * k,
            top: (cy - 4.8) * k,
            width: 9.2 * k,
            height: 9.2 * k,
            borderRadius: 4.6 * k,
            borderWidth: 4.2 * k,
            borderColor: "transparent",
            borderTopColor: pal.eye,
          }}
        />
      );
    return (
      <View
        key={side}
        style={{
          position: "absolute",
          left: (cx - w / 2) * k,
          top: (cy - h / 2) * k,
          width: w * k,
          height: h * k,
          borderRadius: (w / 2) * k,
          backgroundColor: pal.eye,
          transform: [{ rotate: `${face.ang + (face.tilt?.[i] ?? 0)}deg` }],
        }}
      />
    );
  });

  const figure = (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size * (104 / 120) }}
    >
      {parts}
      {eyes}
    </View>
  );
  // Los personajes de paleta oscura (el humo de El Recordatorio) se pierden
  // sobre el fondo oscuro de la app, y los crema (La Agenda, El Banco) sobre el
  // claro: van sobre una baldosa que los separa del fondo.
  const name = palette ?? look.palette;
  const scheme = currentScheme();
  const tile =
    name === "humo" && scheme === "dark"
      ? s.tile
      : name === "crema" && scheme === "light"
        ? s.tileDark
        : null;
  if (!tile) return figure;
  return <View style={[tile, { padding: size * 0.1 }]}>{figure}</View>;
}

/** Avatar y nombre en una línea chica (para decir quién propone cada paso). */
export function AgentTag({
  id,
  background,
}: {
  id: AgentId;
  background?: string;
}) {
  const agent = agentById(id);
  return (
    <View
      style={s.tag}
      accessible
      accessibilityLabel={`Lo propone ${agent.name}`}
    >
      <AgentAvatar id={id} size={24} background={background} />
      <Text style={s.tagName}>{agent.name}</Text>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    tile: {
      backgroundColor: "#d8d7cd",
      borderRadius: 10,
      alignSelf: "flex-start",
    },
    tileDark: {
      backgroundColor: "#45483c",
      borderRadius: 10,
      alignSelf: "flex-start",
    },
    tag: { flexDirection: "row", alignItems: "center", gap: 6 },
    tagName: { color: colors.ink2, fontSize: 12, fontWeight: "600" },
  }),
);
