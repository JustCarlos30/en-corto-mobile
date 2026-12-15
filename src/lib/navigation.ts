// Mapa de la app. La casa es el chat con tu equipo; abajo solo hay cuatro
// lugares y lo demás vive en «Más» (y se puede pedir en el chat). Lo de aquí es
// datos puros: las pruebas revisan que cada destino exista como ruta.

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
  | "contenido"
  | "ajustes"
  | "equipo"
  | "avisos"
  | "alma"
  | "historial"
  | "cobros"
  | "perfil";

export const TABS = [
  { name: "chat", title: "Chat", icon: "chat" },
  { name: "feed", title: "Feed", icon: "feed" },
  { name: "finanzas", title: "Finanzas", icon: "finanzas" },
  { name: "mas", title: "Más", icon: "mas" },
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

export const MORE_MENU: readonly MenuSection[] = [
  {
    title: "Tu día",
    items: [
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
        label: "Pacientes",
        help: "Busca, revisa su historial o agrega uno.",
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
        help: "Lo que tus pacientes hacen en WhatsApp.",
        icon: "avisos",
      },
    ],
  },
  {
    title: "Tu equipo",
    items: [
      {
        href: "/historial",
        label: "Lo que ha hecho tu equipo",
        help: "Cada tarea: hecha, rechazada o por aprobar.",
        icon: "historial",
      },
      {
        href: "/equipo",
        label: "Quién es quién",
        help: "Qué hace cada uno y qué nunca hace sin ti.",
        icon: "equipo",
      },
      {
        href: "/alma",
        label: "El alma de tu equipo",
        help: "Voz, trato y reglas con las que te habla.",
        icon: "alma",
      },
      {
        label: "Creación de contenido",
        help: "Próximamente: ideas y textos para tus redes. Todavía no hace nada.",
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
        help: "Nombre, consultorio, precio y anticipo.",
        icon: "perfil",
      },
      {
        href: "/ajustes",
        label: "Ajustes",
        help: "Notificaciones, memoria, sesiones y salir.",
        icon: "ajustes",
      },
    ],
  },
];
