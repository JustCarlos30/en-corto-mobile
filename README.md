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

| Ruta | Qué hace |
| --- | --- |
| `login` | Teléfono → código por WhatsApp → sesión. |
| `alta` | Sesión `signup`: datos del consultorio (CLABE con dígito de control) → resumen → confirmar. |
| `bienvenida` | Tras el alta: cuenta bancaria y calendario. |
| `(tabs)/index` | Hoy: «Van X de Y · $ confirmado» (sin cobros: «Sin cobros todavía»), citas con su estado, en vivo por SSE. |
| `(tabs)/planes` | Pestaña «Por aprobar» (la ruta sigue siendo `/planes`, la del contrato): aprobar todo, algunos pasos, o rechazar; cuenta regresiva. |
| `(tabs)/chat` | Chat con En Corto y su equipo de agentes (`equipo`); aprobaciones dentro del chat; las respuestas llegan por eventos. |
| `(tabs)/cobros` | Cobros y pagos por periodo; detalle en `cobro/[id]` (cancelar si se puede). |
| `(tabs)/pacientes` | Búsqueda, detalle con historial (`paciente/[id]`) y alta (`paciente/nuevo`). |
| `(tabs)/ajustes` | Perfil (`perfil`), cuenta bancaria, Google Calendar, avisos, sesiones, memoria, salir. |
| `avisos` | Lo que pasa con tus pacientes (pagos, mensajes, cambios de cita) y lo por aprobar. |
| `accion` | Formularios: cobrar/nueva cita, reagendar, mensaje al paciente, marcar asistencia; arman algo por aprobar. |
| `conexion` | Vuelta de Google (`encorto://conexion`); redirige a Ajustes. |
| Superposición | «¡Ya cayó!» a pantalla completa cuando el banco confirma un pago. |

Push (`PushData` del contrato, DECISIONS D5): al entrar se registra el token de Expo (`POST /v1/devices`). Tocar un aviso abre su pantalla —`payment.verified` → `cobro/[id]`, `plan.created` → `planes?plan=<id>` (aprobación), `chat.message` → `chat`, `patient.alert` → `avisos`/`cobro/[id]`—, también si el aviso abrió la app en frío (la ruta espera a que haya sesión). Con la app abierta se muestra un banner propio en vez del del sistema (no se muestra el de un mensaje de chat si el chat está a la vista). En Ajustes, cada tipo tiene su preferencia (`paymentVerified`, `planCreated`, `chatMessage`). La lógica está en `src/lib/notifications.ts` y `src/lib/push-controller.ts` (probadas en Node). Requiere `extra.eas.projectId` (lo escribe `eas init`) y una build nativa, no Expo Go; Ajustes muestra el estado del registro. Pasos del dueño: [`docs/push.md`](docs/push.md).

Trabajo en cola del worker: cancelar un cobro puede responder **202**; la pantalla muestra «Cancelando…» y espera `charge.updated` (con sondeo de respaldo). Un plan aprobado que sigue `pending` se muestra «ejecutando» hasta `plan.updated`.

Con pnpm, Expo necesita `node_modules` plano: `.npmrc` define `node-linker=hoisted`. Para agregar dependencias usa `npx expo install <paquete>` (elige versiones compatibles con el SDK) y luego fija la versión exacta en `package.json`.
