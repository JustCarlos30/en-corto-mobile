// La presentación antes de entrar: qué es En Corto en cuatro pantallas. Se
// muestra la primera vez (la marca se guarda en el teléfono) y se puede volver
// a ver desde el login («¿Qué es En Corto?»).
import type { AgentId } from "./agents";

export const INTRO_KEY = "en-corto.intro";

export interface IntroSlide {
  id: string;
  title: string;
  text: string;
  /** Quiénes aparecen (el primero al frente). */
  cast: AgentId[];
}

export const INTRO_SLIDES: readonly IntroSlide[] = [
  {
    id: "equipo",
    title: "Un equipo que lleva tu agenda y tus cobros",
    text: "En Corto es un equipo de agentes. Tú les escribes como a una persona y ellos se encargan del resto.",
    cast: ["en-corto", "agenda", "recordatorio"],
  },
  {
    id: "aprobar",
    title: "Ellos proponen, tú apruebas",
    text: "Arman citas, recordatorios y cobros. Nada que toque a un cliente o a tu dinero pasa sin tu «sí».",
    cast: ["agenda", "memoria", "quien"],
  },
  {
    id: "codi",
    title: "Tus clientes pagan con CoDi, desde WhatsApp",
    text: "No instalan nada: reciben su cita por WhatsApp y pagan desde la app de su banco. El dinero va directo a tu cuenta.",
    cast: ["recordatorio", "en-corto"],
  },
  {
    id: "yacayo",
    title: "¡Ya cayó!",
    text: "Solo cuando el banco confirma el pago, te avisamos. Sin capturas ni «ya te pagué».",
    cast: ["banco"],
  },
];

/** A dónde va «Siguiente»: la próxima, o null si ya es la última. */
export function nextSlide(i: number): number | null {
  return i + 1 < INTRO_SLIDES.length ? i + 1 : null;
}

/** ¿Hay que mostrar la presentación? Solo si nunca la vio. */
export function shouldShowIntro(saved: string | null): boolean {
  return saved !== "1";
}
