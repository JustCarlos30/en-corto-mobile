# En Corto · móvil

App móvil (Expo + React Native + TypeScript) de En Corto: cobra tus consultas con CoDi y te avisa «¡Ya cayó!» cuando el banco confirma.

Parte del monorepo [en-corto](https://github.com/JustCarlos30/en-corto) (submodule `mobile/`). Es el único lugar donde la profesional trabaja (con la web); WhatsApp es solo el canal de sus pacientes y por donde le llega su código de acceso. Es un cliente de la API v1 de [en-corto-backend](https://github.com/JustCarlos30/en-corto-backend): no contiene lógica de negocio. Las reglas («solo el banco confirma un pago», «nada se envía sin el sí de la operadora») viven en el backend.

```sh
pnpm install
pnpm setup:tools       # gitleaks en .tools/bin (lo usa el hook pre-commit)
cp .env.example .env   # EXPO_PUBLIC_API_URL apunta al backend; sin ella, modo demo
pnpm start             # Expo: abre con Expo Go, o pulsa a / i / w
pnpm android | pnpm ios | pnpm web
pnpm test              # vitest: sesión/refresh, SSE, CLABE, por aprobar, push, mock
pnpm check             # lint + typecheck + pruebas + export web (dist/)
pnpm api:types         # regenera src/api/schema.d.ts desde openapi/openapi.yaml
```

**Modo demo.** Sin `EXPO_PUBLIC_API_URL` (o con `EXPO_PUBLIC_API_MOCK=1`) la app usa una API simulada dentro de la app con los datos de la landing: 12 citas de $550, el banco confirmó 11 y falta Luis. Entra con cualquier número y el código `123456`; un número que termina en `0000` abre el alta. Ver [`src/api/README.md`](src/api/README.md).

## Pantallas (`src/app`, expo-router)

La casa es el **chat con tu equipo**. Abajo hay cuatro lugares (Chat · Feed · Finanzas · Más); lo que antes eran pestañas se pide en el chat (atajos arriba del cuadro de texto) o vive en «Más». El mapa está en `src/lib/navigation.ts` (las pruebas revisan que cada destino exista).

| Ruta | Qué hace |
| --- | --- |
| `login` | «Entrar con Google» → sesión (siempre en oscuro). |
| `alta` | Sesión `signup`, un paso por pantalla: nombre, consultorio, precio, CLABE (dígito de control) y titular → «Revisa y activa». El avance se guarda en el teléfono sin la CLABE completa. Lógica en `src/lib/signup-steps.ts`. |
| `bienvenida` | Una vez por cuenta tras el alta, en dos fases: «Conecta tus herramientas» (opcional: Google Calendar; Outlook «Pronto») y «Listo» (estado de la CLABE, cobrar la primera consulta, ir al chat). La vuelta de Google regresa a la fase donde iba. |
| `(tabs)/chat` | Casa. El equipo arriba al centro (quién está trabajando); tocarlo abre `historial`. Aprobaciones dentro del chat; respuestas por eventos. |
| `(tabs)/feed` | Lo que cae: pagos («¡Ya cayó!»), cobros enviados/vencidos/rechazados, recordatorios, pedidos y avisos de pacientes (`src/lib/feed.ts`). |
| `(tabs)/finanzas` | Confirmado hoy / 7 días / este mes, pagados vs. por caer, barras de 7 días y pagos (`src/lib/finance.ts`). |
| `(tabs)/mas` | Menú: por aprobar, agenda, pacientes, cobros, avisos, historial, equipo, alma, conectores, apariencia, perfil, ajustes, salir. |
| `historial` | Lo que ha hecho tu equipo: planes con sus pasos (cada uno con su agente) y pagos confirmados (`src/lib/team.ts`). |
| `conectores` | Banco (CoDi/pey) y Google Calendar con su estado real; WhatsApp (informativo); Gmail y Drive «Próximamente». |
| `apariencia` | Tema oscuro, claro o el del sistema; se guarda en el teléfono (`src/state/theme.tsx`). |
| `agenda` | La antigua «Hoy»: «Van X de Y · $ confirmado», citas por día, en vivo por SSE. |
| `planes` | «Por aprobar» (la ruta sigue siendo `/planes`, la del contrato). |
| `cobros` | Cobros y pagos por periodo; detalle en `cobro/[id]`. |
| `pacientes` | Búsqueda, detalle (`paciente/[id]`) y alta (`paciente/nuevo`). |
| `ajustes` | Perfil, cuenta bancaria, calendario, notificaciones, sesiones, memoria, salir. |
| `avisos` | Lo que pasa con tus pacientes y lo por aprobar. |
| `accion` | Formularios: cobrar/nueva cita, reagendar, mensaje, asistencia. |
| `conexion` | Vuelta de Google (`encorto://conexion`); redirige a Conectores. |
| Superposición | «¡Ya cayó!» a pantalla completa cuando el banco confirma un pago. |

**Tema.** Las paletas viven en `src/theme/tokens.ts` (oscura de la landing y su espejo claro; el lima es el mismo, y `accentText` es el acento cuando va como texto). Los estilos se arman con `themed(() => StyleSheet.create(...))` para que cambien con el tema.

**Íconos.** Fuentes SVG en `assets/brand/mark.svg` (marca: la nube de En Corto como globo de chat con su equipo) y `assets/icons/*.svg` (íconos de la interfaz). `scripts/brand.sh` (rsvg-convert + ImageMagick) genera `icon.png`, el ícono adaptativo, el monocromo, el de notificación, el splash, el favicon y los PNG de los íconos.

Push (`PushData` del contrato, DECISIONS D5): al entrar se registra el token de Expo (`POST /v1/devices`). Tocar un aviso abre su pantalla —`payment.verified` → `cobro/[id]`, `plan.created` → `planes?plan=<id>` (aprobación), `chat.message` → `chat`, `patient.alert` → `avisos`/`cobro/[id]`—, también si el aviso abrió la app en frío (la ruta espera a que haya sesión). Con la app abierta se muestra un banner propio en vez del del sistema (no se muestra el de un mensaje de chat si el chat está a la vista). En Ajustes, cada tipo tiene su preferencia (`paymentVerified`, `planCreated`, `chatMessage`). La lógica está en `src/lib/notifications.ts` y `src/lib/push-controller.ts` (probadas en Node). Requiere `extra.eas.projectId` (lo escribe `eas init`) y una build nativa, no Expo Go; Ajustes muestra el estado del registro. Pasos del dueño: [`docs/push.md`](docs/push.md).

Trabajo en cola del worker: cancelar un cobro puede responder **202**; la pantalla muestra «Cancelando…» y espera `charge.updated` (con sondeo de respaldo). Un plan aprobado que sigue `pending` se muestra «ejecutando» hasta `plan.updated`.

Con pnpm, Expo necesita `node_modules` plano: `.npmrc` define `node-linker=hoisted`. Para agregar dependencias usa `npx expo install <paquete>` (elige versiones compatibles con el SDK) y luego fija la versión exacta en `package.json`.
