# En Corto · móvil

La app de la profesional: donde chatea con su equipo, aprueba lo que propone y recibe «¡Ya cayó!». Es uno de los cinco repos de En Corto (Expo SDK 58 + React Native + expo-router + TypeScript); el producto completo, los diagramas de arquitectura y el estado del proyecto están en el repo padre: [JustCarlos30/en-corto](https://github.com/JustCarlos30/en-corto) (`README`, `AGENTS.md` y `docs/`).

## Qué es En Corto

Una nueva forma de cobrar con CoDi: En Corto le cobra a toda la agenda de una profesional independiente (terapeutas, dentistas, nutriólogas…), cita por cita, y el pago aparta la cita. Ella pide y aprueba desde la app o la web; un equipo de agentes arma cada cobro y nada que toque a un paciente o a un cobro se ejecuta sin su «sí». Sus pacientes no instalan nada: reciben su cita por WhatsApp y pagan con CoDi desde la app de su banco; el dinero va directo a la cuenta de ella. Solo cuando el banco confirma el pago, a ella le llega «¡Ya cayó!».

## Qué hace este repo

Es la app de la profesional (la web es [en-corto-dashboard](https://github.com/JustCarlos30/en-corto-dashboard)); WhatsApp es solo para sus clientes. La primera vez ve una presentación corta («¿Qué es En Corto?»), entra con su cuenta de Google y, si es nueva, da de alta su negocio (consultorio, estudio o taller, clases, servicios a domicilio u otro: las palabras de la app siguen ese giro). Abajo hay solo tres íconos:

- **Chat**: la casa. Escribe (o dicta) a su equipo; arriba al centro se ve el agente que está actuando; aprueba o rechaza lo propuesto dentro del chat; puede reaccionar a los mensajes (las reacciones viven solo en el teléfono hasta que la API las guarde).
- **Feed**: lo que cae: pagos («¡Ya cayó!»), cobros, recordatorios, pedidos y avisos de clientes.
- **Finanzas**: lo confirmado hoy, en 7 días y en el mes, pagados contra por caer.
- **Menú de la izquierda** (botón ☰ del chat o deslizar desde el borde): **Por aprobar**, agenda, clientes, cobros, avisos, **Actividad del equipo** (lo que corre ahora y lo que ha hecho), «Quién es quién», memoria, el alma del equipo, «Creación de contenido (próximamente)», **Conectores** (banco CoDi y Google Calendar con su estado real), **Apariencia**, perfil, ajustes y cerrar sesión.
- Cuando el banco confirma un pago, una pantalla completa dice «¡Ya cayó!», y también le llega un aviso push.

La app no contiene lógica de negocio: las reglas («solo el banco confirma un pago», «nada se envía sin el sí de la profesional») viven en el [backend](https://github.com/JustCarlos30/en-corto-backend) y aquí solo se respetan al mostrar.

```mermaid
flowchart LR
  pro(["La profesional"]) --> app
  subgraph este["este repo"]
    app["en-corto-mobile<br/>app Expo"]
  end
  app -->|"API v1 + eventos en vivo"| backend["en-corto-backend<br/>api y worker"]
  backend --> pey["pey<br/>cobros CoDi"]
  backend --> kapso["Kapso<br/>WhatsApp del paciente"]
  backend -->|"avisos push"| expo["Expo Push<br/>y Firebase"]
  expo -->|"¡Ya cayó!"| app
  app -->|"entrar con Google"| google["Google"]
  web["en-corto-dashboard<br/>web"] -->|"misma API v1"| backend
```

## Descargar la app (Android)

La versión publicada está en [Releases](https://github.com/JustCarlos30/en-corto-mobile/releases/latest): **[en-corto.apk](https://github.com/JustCarlos30/en-corto-mobile/releases/latest/download/en-corto.apk)** (hoy la 1.0.0, tag `app-1.0.0`). Se conecta a `https://api.en-corto.com` y se entra con Google. Ábrela en el teléfono; Android pide permitir instalar apps de esa fuente. No hay versión para iOS ni está en Play Store.

## Para correrlo

Requiere Node 22 y pnpm 9.

```sh
pnpm install --frozen-lockfile
pnpm setup:tools       # gitleaks en .tools/bin (lo usa el hook pre-commit)
cp .env.example .env   # EXPO_PUBLIC_API_URL apunta al backend; sin ella, modo demo
pnpm start             # Expo: abre con Expo Go, o pulsa a / i / w
pnpm check             # lint + typecheck + pruebas + export web
```

Dentro de un checkout del repo padre (donde este repo es un submódulo) usa `pnpm install --ignore-workspace --frozen-lockfile`, para que pnpm no tome el workspace del padre.

| Comando | Qué hace |
| --- | --- |
| `pnpm android` · `pnpm ios` · `pnpm web` | `expo start` directo a esa plataforma. |
| `pnpm test` | Vitest: sesión y refresh, SSE, CLABE, por aprobar, push y simulador. |
| `pnpm lint` · `pnpm typecheck` · `pnpm build` | Biome, TypeScript y `expo export --platform web` (a `dist/`). |
| `pnpm api:types` | Regenera `src/api/schema.d.ts` desde `openapi/openapi.yaml`. |

**Modo demo.** Sin `EXPO_PUBLIC_API_URL` (o con `EXPO_PUBLIC_API_MOCK=1`) la app usa una API simulada dentro de la app, con datos de ejemplo (12 citas de $550, el banco confirmó 11 y falta Luis) y un aviso «Modo demo». En esa pantalla «Entrar con Google» entra a la cuenta de demo, y hay una opción para recorrer el alta como cuenta nueva. Ver [`src/api/README.md`](src/api/README.md).

Con pnpm, Expo necesita `node_modules` plano: `.npmrc` define `node-linker=hoisted`. Para agregar dependencias usa `npx expo install <paquete>` (elige versiones compatibles con el SDK) y luego fija la versión exacta en `package.json`.

## Mapa de carpetas

| Ruta | Qué hay |
| --- | --- |
| `src/app/` | Pantallas (expo-router): `login`, `alta`, `bienvenida`, `intro`, `(tabs)/` con Chat, Feed y Finanzas (y `mas`, que ya no es pestaña), y el resto (`planes`, `agenda`, `cobros`, `pacientes`, `conectores`, `apariencia`, `ajustes`, `alma`, `historial`, `equipo`, `avisos`, `accion`, `conexion`). `planes` conserva su ruta por el contrato, pero se llama «Por aprobar». |
| `src/lib/` | Lógica pura y probada: navegación (`navigation.ts`), equipo (`agents.ts`, `team.ts`, `active-agent.ts`, `activity.ts`), chat (`chat-order.ts`, `chat-shortcuts.ts`, `reactions.ts`, `dictation.ts`), giro del negocio (`business.ts`), feed, finanzas, pasos del alta (`signup-steps.ts`) y bienvenida (`welcome.ts`), push (`notifications.ts`, `push-controller.ts`), CLABE. |
| `src/api/` | Cliente de la API v1, sesión (`session.ts`), eventos en vivo (`sse.ts`), tipos generados (`schema.d.ts`) y el simulador (`mock/`). |
| `src/state/` · `src/hooks/` · `src/ui/` · `src/theme/` | Estado (sesión, eventos, tema), hooks, componentes y paletas (`theme/tokens.ts`). |
| `assets/` | Marca e íconos SVG; `scripts/brand.sh` genera los PNG (requiere `rsvg-convert` e ImageMagick). |
| `openapi/openapi.yaml` | Copia del contrato del backend. |
| `docs/push.md` | Pasos del dueño para el push real. |
| `app.json` · `app.config.ts` · `eas.json` | Configuración de Expo y de las builds de EAS. |

## Configuración

Solo lo que empieza con `EXPO_PUBLIC_` llega a la app; nada de esto es secreto. Los demás se leen al construir.

| Variable | Qué hace |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Origen del backend. Sin ella, modo demo. En un teléfono físico usa la IP de tu máquina en la red local, no `localhost`. |
| `EXPO_PUBLIC_API_MOCK` | `1` = modo demo aunque haya URL; `0` = nunca modo demo (`eas.json` lo fija en `0` en `preview` y `production`). |
| `EAS_PROJECT_ID` | Opcional: proyecto de EAS, si `eas init` no lo escribió en `app.json`. Hace falta para el push. |
| `GOOGLE_SERVICES_JSON` | Ruta al archivo de Firebase (variable de tipo archivo en EAS; ignorado por git). Sin él la app compila, pero sin push en Android. |

## Qué pasa al mergear a `main`

**Nada se despliega.** Este repo no tiene workflow de release: solo `pr.yml` (lint, typecheck, pruebas, build web, commitlint, gitleaks) y `promotion.yml` (prefijo de rama). La APK se compila y se publica a mano.

## Publicar una versión nueva de la APK

La 1.0.0 se compiló en local (prebuild + Gradle), sin EAS. Para la siguiente:

1. Sube la versión en `app.json` (`expo.version` y `expo.android.versionCode`, que siempre crece: 2, 3…) y la misma `version` en `package.json`. Entra por PR, como todo.
2. Desde `main` actualizado, compila apuntando a producción:

   ```sh
   pnpm install --frozen-lockfile
   export EXPO_PUBLIC_API_URL=https://api.en-corto.com EXPO_PUBLIC_API_MOCK=0
   npx expo prebuild -p android --clean
   (cd android && ./gradlew assembleRelease)
   ```

   Las `EXPO_PUBLIC_*` se fijan cuando Gradle empaqueta el JavaScript: sin la URL la APK abre en modo demo. `android/` e `ios/` los genera prebuild y git los ignora.
3. Publica el release con el archivo renombrado a `en-corto.apk`, para que el enlace de descarga (`releases/latest/download/en-corto.apk`, que usa la landing) siga sirviendo:

   ```sh
   cp android/app/build/outputs/apk/release/app-release.apk en-corto.apk
   gh release create app-X.Y.Z en-corto.apk --title "En Corto X.Y.Z" --notes "Qué cambia"
   ```

**Firma.** Prebuild deja la release firmada con la llave de depuración de la plantilla de Expo. Android solo instala una versión encima de otra si las firma la misma llave; una llave propia (o EAS) es pendiente. Para el push en la APK hacen falta además `extra.eas.projectId` y Firebase ([`docs/push.md`](docs/push.md)); EAS sigue siendo opción (`npx eas-cli build -p android --profile preview`).

## Estado y documentación

- Para agentes de código y quien se suma al repo: [`AGENTS.md`](AGENTS.md).
- La APK 1.0.0 está publicada (arriba). Las pruebas automáticas corren en Vitest, web y simulador; en un teléfono se prueba a mano.
- **El push necesita cuentas del dueño** (Expo/EAS y Firebase) y una build propia: no funciona en Expo Go. Pasos en [`docs/push.md`](docs/push.md). iOS exige además una cuenta de Apple Developer de pago.
- Todavía no se ha verificado un pago real con pey de punta a punta.
- Detalles de la API y del simulador: [`src/api/README.md`](src/api/README.md); decisiones de la API: `docs/api/DECISIONS.md` en el backend.
