// Mapa de la app. La casa es el chat con tu equipo; abajo solo hay tres
// íconos (Chat, Feed y Finanzas) y todo lo demás vive en el menú de la
// izquierda, con su nombre escrito (y se puede pedir en el chat). Lo de aquí es
// datos puros: las pruebas revisan que cada destino exista como ruta.
import type { Vocab } from "./business";

/** Nombre de ícono (assets/icons/<nombre>.svg). */
type IconKey =
  | "chat"
  | "feed"
  | "finanzas"
  | "mas"
  | "agenda"
  | "pacientes"
  | "aprobar"
  | "conectores"
  | "apariencia"
  | "ajustes"
  | "equipo"
  | "avisos"
  | "alma"
  | "historial"
  | "cobros"
  | "perfil"
  | "memoria"
  | "contenido"
  | "salir";

export const TABS = [
  { name: "chat", title: "Chat", icon: "chat" },
  { name: "feed", title: "Feed", icon: "feed" },
  { name: "finanzas", title: "Finanzas", icon: "finanzas" },
] as const satisfies readonly { name: string; title: string; icon: IconKey }[];

export type TabName = (typeof TABS)[number]["name"];

export interface MenuItem {
  /** Ruta de expo-router; sin ruta = «Próximamente». */
  href?: string;
  label: string;
  help: string;
  icon: IconKey;
}

export interface MenuSection {
  title: string;
  items: MenuItem[];
}

/** El menú de la izquierda. «Pacientes» cambia según el giro del negocio. */
export function drawerMenu(
  v: Pick<Vocab, "Clients" | "clients">,
): MenuSection[] {
  return [
    {
      title: "Tu día",
      items: [
        {
          href: "/feed",
          label: "Feed",
          help: "Lo que cae: pagos, cobros, recordatorios y avisos.",
          icon: "feed",
        },
        {
          href: "/finanzas",
          label: "Finanzas",
          help: "Lo confirmado hoy, en 7 días y en el mes.",
          icon: "finanzas",
        },
        {
          href: "/planes",
          label: "Por aprobar",
          help: "Lo que tu equipo propone y espera tu sí.",
          icon: "aprobar",
        },
        {
          href: "/agenda",
          label: "Agenda",
          help: "Tus citas día por día, con su cobro.",
          icon: "agenda",
        },
        {
          href: "/pacientes",
          label: v.Clients,
          help: `Busca a tus ${v.clients}, revisa su historial o agrega uno.`,
          icon: "pacientes",
        },
        {
          href: "/cobros",
          label: "Cobros y pagos",
          help: "Cada cobro con su estado, por periodo.",
          icon: "cobros",
        },
        {
          href: "/avisos",
          label: "Avisos",
          help: `Lo que tus ${v.clients} hacen en WhatsApp.`,
          icon: "avisos",
        },
      ],
    },
    {
      title: "Tu equipo",
      items: [
        {
          href: "/historial",
          label: "Actividad del equipo",
          help: "Lo que está haciendo ahora y todo lo que ha hecho.",
          icon: "historial",
        },
        {
          href: "/equipo",
          label: "Quién es quién",
          help: "Qué hace cada uno y qué nunca hace sin ti.",
          icon: "equipo",
        },
        {
          href: "/ajustes?ver=memoria",
          label: "Memoria",
          help: "Lo que tu equipo recuerda; olvida lo que quieras.",
          icon: "memoria",
        },
        {
          href: "/alma",
          label: "Alma",
          help: "Voz, trato y reglas con las que te habla.",
          icon: "alma",
        },
        {
          label: "Creación de contenido",
          help: "Próximamente.",
          icon: "contenido",
        },
      ],
    },
    {
      title: "Tu cuenta",
      items: [
        {
          href: "/conectores",
          label: "Conectores",
          help: "Banco (CoDi), Google Calendar, WhatsApp y lo que viene.",
          icon: "conectores",
        },
        {
          href: "/apariencia",
          label: "Apariencia",
          help: "Tema oscuro, claro o el del sistema.",
          icon: "apariencia",
        },
        {
          href: "/perfil",
          label: "Tu perfil",
          help: "Nombre, negocio, precio y anticipo.",
          icon: "perfil",
        },
        {
          href: "/ajustes",
          label: "Ajustes",
          help: "Notificaciones, sesiones y tu cuenta.",
          icon: "ajustes",
        },
      ],
    },
  ];
}
