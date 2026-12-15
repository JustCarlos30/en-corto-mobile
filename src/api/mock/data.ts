// Datos de la demo, los mismos de la landing: hoy hay 12 citas de $550, el
// banco ya confirmó 11 y falta Luis («Van 11 de 12: $6,050 confirmados»).
// Hay dos Luis, como en la landing, para que se vea que el asistente pregunta.
import { mxDay } from "../../lib/format";
import type {
  Charge,
  ChatMessage,
  Connection,
  MemoryFact,
  NotificationPreferences,
  Patient,
  Plan,
} from "../types";

export const DEMO_CODE = "123456";
export const PRICE = 55_000;
export const DEPOSIT = 20_000;

export interface DemoProfile {
  name: string;
  clinic: string;
  specialty?: string;
  priceMinor: number;
  depositMinor: number;
  clabe: string;
  holder: string;
}

export const demoProfile: DemoProfile = {
  name: "Sofía Ramírez",
  clinic: "Consultorio Ramírez",
  specialty: "Nutrición",
  priceMinor: PRICE,
  depositMinor: DEPOSIT,
  // CLABE ficticia con dígito de control válido.
  clabe: "002180700012345670",
  holder: "Sofía Ramírez Ortega",
};

const NAMES = [
  "Ana López",
  "Jorge Castillo",
  "María Fernández",
  "Luis Ramírez",
  "Carmen Ruiz",
  "Luis Hernández",
  "Pedro Sánchez",
  "Lucía Morales",
  "Diego Navarro",
  "Valeria Vega",
  "Raúl Ortiz",
  "Elena Torres",
];

/** Id opaco de paciente como el `publicId` del backend (24 hex, D9). */
export const patientId = (n: number): string =>
  `665f1c2a9b3e4d0000${n.toString(16).padStart(6, "0")}`;

export const LUIS_PENDIENTE = patientId(6);

export interface Seed {
  patients: Patient[];
  charges: Charge[];
  plans: Plan[];
  chat: ChatMessage[];
  memory: MemoryFact[];
  connections: Connection[];
  prefs: Required<NotificationPreferences>;
  /** Hace cuánto (ms) le escribió cada paciente al consultorio; sin entrada, nunca. */
  inbound: Record<string, number>;
}

const iso = (ms: number) => new Date(ms).toISOString();

export function seed(now: number): Seed {
  const today = mxDay(new Date(now));
  const at = (day: string, hhmm: string) =>
    new Date(`${day}T${hhmm}:00-06:00`).getTime();

  const patients: Patient[] = [
    ...NAMES.map((alias, i) => ({
      id: patientId(i + 1),
      alias,
      phone: `55500001${String(i + 1).padStart(2, "0")}`,
      consent: true,
      reminders: true,
    })),
    {
      id: patientId(13),
      alias: "Rosa Jiménez",
      phone: "5550000113",
      consent: true,
      reminders: false,
    },
    {
      id: patientId(14),
      alias: "Tomás Aguilar",
      phone: "5550000114",
      consent: false,
      reminders: false,
    },
  ];

  const charges: Charge[] = [];
  // Hoy: 12 citas de $550, de 08:00 a 19:00. Todas pagadas menos Luis Hernández.
  NAMES.forEach((_, i) => {
    const patient = patients[i] as Patient;
    const hh = String(8 + i).padStart(2, "0");
    const appointment = at(today, `${hh}:00`);
    const created = at(today, "09:00") - 60 * 60_000;
    const pending = patient.id === LUIS_PENDIENTE;
    charges.push({
      id: `c-hoy-${i + 1}`,
      patient: {
        id: patient.id,
        alias: patient.alias,
        phoneLast4: patient.phone.slice(-4),
      },
      amountMinor: PRICE,
      totalMinor: PRICE,
      concept: "Consulta",
      appointmentAt: iso(appointment),
      status: pending ? "pending" : "verified",
      attendance: "scheduled",
      payMethod: "push",
      createdAt: iso(created),
      approvedAt: iso(created + 60_000),
      expiresAt: iso(created + 24 * 60 * 60_000),
      ...(pending
        ? {}
        : { verifiedAt: iso(Math.min(now, created + (i + 1) * 9 * 60_000)) }),
    });
  });

  // Historial: dos citas pagadas por día en la última semana y una que Luis no pagó.
  for (let d = 1; d <= 6; d++) {
    const day = mxDay(new Date(now), -d);
    for (const [k, idx] of [
      [0, (d * 2) % 12],
      [1, (d * 2 + 5) % 12],
    ] as const) {
      const patient = patients[idx] as Patient;
      if (patient.id === LUIS_PENDIENTE && d === 3) continue;
      const appointment = at(day, k === 0 ? "10:00" : "16:00");
      charges.push({
        id: `c-${day}-${k}`,
        patient: {
          id: patient.id,
          alias: patient.alias,
          phoneLast4: patient.phone.slice(-4),
        },
        amountMinor: PRICE,
        totalMinor: PRICE,
        concept: "Consulta",
        appointmentAt: iso(appointment),
        status: "verified",
        attendance: "attended",
        payMethod: "push",
        createdAt: iso(appointment - 3 * 60 * 60_000),
        verifiedAt: iso(appointment - 2 * 60 * 60_000),
      });
    }
  }
  const luis = patients[5] as Patient;
  const missedDay = mxDay(new Date(now), -3);
  charges.push({
    id: "c-luis-vencido",
    patient: {
      id: luis.id,
      alias: luis.alias,
      phoneLast4: luis.phone.slice(-4),
    },
    amountMinor: PRICE,
    totalMinor: PRICE,
    concept: "Consulta",
    appointmentAt: iso(at(missedDay, "12:00")),
    status: "expired",
    attendance: "missed",
    payMethod: "push",
    createdAt: iso(at(missedDay, "08:00")),
    expiresAt: iso(at(missedDay, "23:59")),
  });

  const plans: Plan[] = [
    {
      id: "plan-luis",
      status: "pending",
      source: "assistant",
      createdAt: iso(now - 2 * 60_000),
      expiresAt: iso(now + 28 * 60_000),
      steps: [
        {
          n: 1,
          kind: "remind",
          summary:
            "Recordarle a Luis Hernández (•••• 0106) su cobro de $550 de hoy",
          state: "pending",
        },
        {
          n: 2,
          kind: "attendance",
          summary: "Marcar que Luis Hernández asistió a su cita de las 13:00",
          state: "pending",
        },
      ],
      missing: [
        {
          query: "Luis",
          reason:
            "Tienes dos Luis. Elegí a Luis Hernández porque es el único con cobro pendiente.",
        },
      ],
    },
    {
      id: "plan-manana",
      status: "done",
      source: "assistant",
      createdAt: iso(at(today, "09:00")),
      expiresAt: iso(at(today, "09:30")),
      steps: [
        {
          n: 1,
          kind: "charge",
          summary: "Mandar 12 cobros CoDi de $550 a los pacientes de hoy",
          state: "done",
          result: "12 cobros enviados",
        },
      ],
    },
  ];

  const chat: ChatMessage[] = [
    ["operadora", "whatsapp", "Cobra a mis pacientes de hoy", "09:00"],
    [
      "asistente",
      "whatsapp",
      "Hoy tienes 12 citas: 12 cobros CoDi de $550. ¿Los mando?",
      "09:00",
    ],
    ["operadora", "whatsapp", "Sí", "09:01"],
    [
      "asistente",
      "whatsapp",
      "¡Ya cayó! Ana López pagó $550 y su cita quedó apartada.",
      "09:20",
    ],
    ["operadora", "whatsapp", "Luis dice que ya pagó", "13:40"],
    [
      "asistente",
      "whatsapp",
      "Lo revisé con el banco: el pago de Luis todavía no llega. Sigue pendiente.",
      "13:40",
    ],
    [
      "asistente",
      "app",
      "Van 11 de 12: $6,050 confirmados. Falta Luis. ¿Le recuerdo?",
      "18:30",
    ],
  ]
    .map(([role, channel, text, hhmm], i) => ({
      id: `m${i + 1}`,
      role: role as ChatMessage["role"],
      channel: channel as ChatMessage["channel"],
      text: text as string,
      at: iso(Math.min(now - (7 - i) * 1000, at(today, hhmm as string))),
      ...(i === 6 ? { planId: "plan-luis" } : {}),
    }))
    .reverse();

  const memory: MemoryFact[] = [
    {
      id: "f1",
      subject: "Luis Hernández",
      fact: "Prefiere que le recuerden por la tarde.",
      approvedAt: iso(now - 5 * 86_400_000),
    },
    {
      id: "f2",
      subject: "Consultorio",
      fact: "Los sábados no hay consulta.",
      approvedAt: iso(now - 12 * 86_400_000),
    },
  ];

  const connections: Connection[] = [
    {
      provider: "google-calendar",
      name: "Google Calendar",
      state: "disconnected",
    },
  ];

  return {
    patients,
    charges,
    plans,
    chat,
    memory,
    connections,
    prefs: {
      paymentVerified: true,
      planCreated: true,
      chatMessage: true,
      chargeUpdated: false,
      patientAlert: true,
    },
    inbound: {
      // Luis mandó su captura a la 1:40 pm; Valeria escribió hace un rato.
      [LUIS_PENDIENTE]: 2 * 3_600_000,
      [patientId(10)]: 40 * 60_000,
    },
  };
}
