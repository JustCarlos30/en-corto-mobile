# AGENTS.md · en-corto-mobile

Guía para agentes de código y para quien se suma al repo. El producto, los diagramas de arquitectura y el estado general están en el repo padre: [JustCarlos30/en-corto](https://github.com/JustCarlos30/en-corto) (`README`, `AGENTS.md`, `docs/`). Aquí solo está lo que pasa dentro de este repo.

## Qué es este repo

La app de la profesional (Expo SDK 58, React Native, expo-router, TypeScript). Es un cliente de la API v1 de [en-corto-backend](https://github.com/JustCarlos30/en-corto-backend): **no contiene lógica de negocio**, solo muestra lo que el backend decide. Trae un simulador del contrato (`src/api/mock/`) que es el modo demo.

**En Corto** es una nueva forma de cobrar con CoDi: le cobra a toda la agenda de una profesional independiente en México (terapeutas, dentistas, nutriólogas…), cita por cita, y el pago aparta la cita. Ella pide y aprueba desde la app o la web; un equipo de agentes arma cada cobro y nada que toque a un paciente o a un cobro se ejecuta sin su «sí». Sus pacientes no instalan nada: reciben su cita por WhatsApp y pagan con CoDi desde la app de su banco; el dinero va directo a la cuenta de ella. Solo cuando el banco confirma el pago, a ella le llega «¡Ya cayó!».

## Regla de oro

El modelo o un formulario **propone** → la profesional **aprueba** → el worker **ejecuta** → el servidor **verifica**. Un pago solo cuenta con el webhook firmado del proveedor (pey) **y** una consulta al proveedor que diga `PAID` con id, monto y tipo iguales. El api nunca escribe cobros. La app es la parte de «propone» y «aprueba»: nunca ejecuta ni verifica.

## Invariantes de este repo (y qué los hace cumplir)

| Invariante | Dónde vive y qué la comprueba |
| --- | --- |
| «¡Ya cayó!» solo sale de un pago confirmado (evento `payment.verified` o el toque de su push), una vez por cobro aunque lleguen evento y push. | `src/lib/paid-moment.ts`; `src/lib/paid-moment.test.ts` («el mismo cobro no se muestra dos veces»). |
| Aprobar es explícito: sin selección no hay nada que aprobar; «todos» manda aprobar todo y algunos mandan solo sus números. | `src/lib/plans.ts`; `src/lib/plans.test.ts`. |
| Las reglas de los pasos `Mover` y `Mensaje` dan los mismos motivos que el servidor (D17); el servidor decide. | `src/api/mock/rules.ts`; `src/api/mock/rules.test.ts`. |
| La sesión: access token en memoria, refresh en `expo-secure-store`, rota en cada uso, un solo refresh a la vez y un reintento tras 401. | `src/api/session.ts`; `src/api/session.test.ts`. |
| Un aviso push abre su pantalla (`payment.verified` → cobro, `plan.created` → «Por aprobar», `chat.message` → chat, `patient.alert` → avisos); con la app abierta no repite el banner de un chat a la vista. | `src/lib/notifications.ts`, `src/lib/push-controller.ts`; sus pruebas. |
| La CLABE se valida con su dígito verificador antes de mandarla. | `src/lib/clabe.ts`; `src/lib/clabe.test.ts`. |
| El anticipo (alta y perfil) es ninguno, porcentaje (1–90) o fijo (> 0 y menor que el precio); nunca viajan `depositMinor` y `depositPercent` los dos > 0, y `depositPercent` solo se manda si se usa (o para apagarlo). El ejemplo usa la regla del servidor (al peso, medio sube, mínimo $1, menor que el total). | `src/lib/deposit.ts`; `src/lib/deposit.test.ts`, `signup-steps.test.ts`, `profile.test.ts`. |
| Cada destino de la navegación existe como ruta; el equipo y sus nombres son los mismos que en la web. El orden del chat compara el instante real y en empate va primero lo de ella (`src/lib/chat-order.test.ts`). | `src/lib/navigation.test.ts`, `src/lib/agents.test.ts`, `src/lib/team.test.ts`. |
| Las sugerencias del chat y «Primeros pasos» salen solo de datos del servidor; cargando o con error no dicen «no tienes clientes» ni palomean nada. En el teléfono solo se guarda si la tarjeta está cerrada o plegada. | `src/lib/chat-shortcuts.ts`, `src/lib/first-steps.ts`, `src/lib/account-signals.ts`; sus pruebas. |
| «Cita sin confirmar» (D30): el aviso `appointment_unconfirmed` cuenta como por atender y sus atajos («Recuérdale», «Liberar el espacio», «Dejarla así») solo dejan en el chat el borrador `recuérdale` / `libera el espacio` / `déjala así` (frases que el servidor entiende tal cual; nunca se mandan solos); el ajuste `unconfirmedAlertHours` (0–3, ausente = 0) es optimista con vuelta atrás y muestra el 422 del servidor. | `src/lib/alerts.ts`, `src/lib/unconfirmed.ts`; sus pruebas y `src/api/mock/cita-sin-confirmar.test.ts`. |
| «Cancelar cobro» solo se ofrece en `draft/offered/pending/unknown/rejected/expired`; con CoDi ya enviado avisa que no se retira del banco; un aviso de tipo nuevo se pinta neutral. | `src/lib/cancel-charge.ts`, `src/lib/alerts.ts`; sus pruebas y `src/api/mock/cancelar.test.ts`. |
| Un flujo SSE mudo no deja el chat colgado: sin ningún byte en 2.5 pings (62.5 s) se corta y reconecta con Last-Event-ID; al volver al frente reconecta ya; mientras ella espera respuesta, el chat vuelve a pedir el historial cada 4 s (hasta la paciencia de 90 s) y junta por id, sin duplicados. | `src/api/sse.ts`, `src/api/live-events.ts`, `src/lib/reply-poll.ts`; sus pruebas. |
| El simulador respeta el contrato (SSE, refresh, 202 al cancelar con worker lento). | `src/api/mock/server.test.ts`, `contrato-nuevo.test.ts`. |

## Dónde mirar primero

| Si la tarea es… | Empieza en |
| --- | --- |
| Una pantalla | `src/app/<ruta>.tsx` (rutas de expo-router; las pestañas, en `src/app/(tabs)/`). |
| La barra de abajo (tres íconos) y el menú de la izquierda | `src/lib/navigation.ts`; el menú es `src/ui/AppDrawer.tsx`. |
| El chat: orden, reintentar, reacciones, sugerencias, dictado | `src/app/(tabs)/chat.tsx`; lógica en `src/lib/chat-order.ts`, `reactions.ts`, `chat-shortcuts.ts`, `dictation.ts`. |
| «Primeros pasos» y dónde va la cuenta (lo que alimenta las sugerencias) | `src/lib/account-signals.ts`, `src/lib/first-steps.ts` (lógica pura con pruebas); datos en `src/hooks/useAccountSignals.ts`; tarjeta en `src/ui/FirstStepsCard.tsx`. |
| Quién actúa arriba del chat y «Actividad del equipo» | `src/lib/active-agent.ts`, `src/lib/activity.ts`; personajes animados en `src/ui/LiveAgent.tsx`. |
| Cómo se arma el Feed, Finanzas o «lo que ha hecho tu equipo» | `src/lib/feed.ts`, `finance.ts`, `team.ts` (lógica pura con pruebas). |
| Hablar con la API, la sesión o los eventos | `src/api/client.ts`, `session.ts`, `sse.ts`; estado en `src/state/`. |
| Entrar con Google o el alta | `src/app/login.tsx`, `src/lib/google-login.ts`, `src/app/alta.tsx`, `src/lib/signup-steps.ts`, `src/app/bienvenida.tsx`, `src/lib/welcome.ts`. |
| Push | `src/push.ts`, `src/lib/notifications.ts`, `src/lib/push-controller.ts` y `docs/push.md`. |
| Modo demo | `src/api/mock/` (`server.ts`, `data.ts`). |
| Colores y estilos | `src/theme/tokens.ts`; estilos con `themed(() => StyleSheet.create(...))`. |
| Cambió el contrato del backend | `openapi/openapi.yaml` → `pnpm api:types`. |

## Comandos

```sh
pnpm install --frozen-lockfile   # dentro del checkout del repo padre: añade --ignore-workspace
pnpm setup:tools                 # gitleaks en .tools/bin; sin él el hook pre-commit falla
pnpm start                       # Expo; sin EXPO_PUBLIC_API_URL arranca en modo demo
EXPO_PUBLIC_API_MOCK=1 pnpm start   # demo aunque haya URL
pnpm check                       # lint + typecheck + pruebas + export web (lo que corre pr.yml)
pnpm lint | pnpm typecheck | pnpm test | pnpm build
pnpm api:types                   # regenera src/api/schema.d.ts
```

## Cómo se trabaja

- Nunca se commitea a `main`. Todo entra por PR desde una rama `feature|fix|chore|docs|refactor|test|ci|perf|build|hotfix/…` (`promotion.yml` rechaza cualquier otro prefijo).
- Commits convencionales en español con el asunto en minúsculas. commitlint **rechaza** cualquier trailer `Co-Authored-By` (hook local y CI); no lo agregues.
- Repo público: sin secretos, teléfonos, correos ni datos reales, tampoco en el modo demo ni en pruebas. `google-services.json` está ignorado por git: nunca lo subas.
- Las dependencias se fijan exactas. Agrega paquetes con `npx expo install <paquete>` y luego fija la versión en `package.json`.

## Vocabulario

Dilo como lo ve la profesional: «Por aprobar» (no «Planes»; la ruta sigue siendo `planes` por el contrato), «equipo» (no «asistente»), «¡Ya cayó!», «Van X de N», «Sin cobros todavía». El equipo: En Corto (la nube), La Agenda, El Recordatorio, Memoria, Quién es quién y El Banco (no es IA: solo cuenta lo que el banco confirma). Superficies: Chat, Feed, Finanzas, Conectores, Apariencia, «Actividad del equipo» y «Creación de contenido (próximamente)». Paciente, consulta y consultorio solo si eligió «Consultorio» como giro (`src/lib/business.ts`, se guarda en `specialty`); sin giro, palabras neutras: clientes, citas, tu negocio.

## Lo retirado: no se reintroduce

- El código por WhatsApp y la entrada por teléfono: solo se entra con Google.
- El flujo de la profesional por WhatsApp (WhatsApp es solo para el paciente) y el panel viejo.
- Las sesiones por cookie.

## Trampas conocidas

- **No hay release automático.** Un merge a `main` no despliega nada: la APK se compila a mano (prebuild + Gradle, o EAS) y se publica como release de GitHub (`app-X.Y.Z`, archivo `en-corto.apk`; pasos en el README). No esperes que un merge llegue a un teléfono.
- **Nunca se ha corrido en un teléfono físico.** Lo que esté verde en pruebas, web o simulador no garantiza que funcione en un dispositivo; no lo afirmes en un PR sin haberlo probado.
- **El push no funciona en Expo Go** ni en web: pide una build propia, `extra.eas.projectId` y las cuentas de Expo y Firebase del dueño (`docs/push.md`).
- **`openapi/openapi.yaml` es una copia** del contrato del backend; no la edites a mano. `src/api/schema.d.ts` es generado.
- **`node-linker=hoisted`** en `.npmrc` es obligatorio para Expo con pnpm; no lo quites.
- **Las pruebas no dependen del reloj.** La lógica pura recibe `today` (los días son de México, UTC-6); sigue ese patrón en código nuevo.
- **Docs viejas.** `src/api/README.md` todavía describe el acceso por teléfono y código `123456` del modo demo; ya no aplica (se entra con Google). Corrígela si tocas esa carpeta.
