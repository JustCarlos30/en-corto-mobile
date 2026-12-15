# Push real: pasos del dueño

Lo que ya está en el repo: `eas.json` (perfiles `development`, `preview`, `production`), `app.config.ts`, `android.package` / `ios.bundleIdentifier` = `mx.encorto.app`, plugin de `expo-notifications` (icono, color `#c8f135`, canal `pagos`), `expo-dev-client`, y en Ajustes el estado «Avisos en este teléfono». Falta lo que necesita tus cuentas.

**No funciona en Expo Go**: desde SDK 53 Expo Go no recibe push remotos en Android. Hace falta una build propia (`preview` o `development`). Tampoco sirve la web ni un emulador sin Google Play.

## Android (camino corto, sin cuenta de pago)

1. Cuenta en expo.dev y entra desde la terminal (dentro de `mobile/`):
   `npx eas-cli@latest login`
2. Crea el proyecto de EAS: `npx eas-cli init`. Escribe `extra.eas.projectId` en `app.json`; haz commit de ese cambio. (Alternativa: variable `EAS_PROJECT_ID`.) Sin projectId, Ajustes dice «no disponible en esta instalación».
3. Firebase (console.firebase.google.com): crea un proyecto, agrega una app Android con paquete `mx.encorto.app`, descarga `google-services.json`.
4. Súbelo a EAS como variable de archivo (el repo es público y lo ignora):
   `npx eas-cli env:set --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment preview --visibility sensitive`
   Repite con `--environment production` y `development` si los vas a usar. Si el CLI no acepta la ruta en `--value`, súbelo en expo.dev > proyecto > Project settings > Environment variables (tipo archivo, nombre `GOOGLE_SERVICES_JSON`).
5. Clave FCM v1: en Firebase, Configuración > Cuentas de servicio > Generar nueva clave privada (JSON; no lo subas al repo). Luego `npx eas-cli credentials` > Android > production > Google Service Account > Manage your Google Service Account Key for Push Notifications (FCM V1) > Set up > Upload a new service account key. (También en expo.dev > proyecto > Credentials.) Si la subes a un perfil, comprueba que el paquete sea `mx.encorto.app`.
6. Apunta la build al API de producción (la URL real, con https):
   `npx eas-cli env:set --name EXPO_PUBLIC_API_URL --value https://TU-API --environment preview --visibility plaintext`
   (y lo mismo para `production`). `eas.json` ya fuerza `EXPO_PUBLIC_API_MOCK=0`: sin esa URL la build no entra al modo demo, falla al conectar.
7. Build instalable: `npx eas-cli build -p android --profile preview`. Abre el enlace del APK en el teléfono, acepta instalar de origen desconocido.
8. Abre la app, inicia sesión, acepta el permiso de notificaciones. En Ajustes debe decir «Avisos en este teléfono: activados».

## iOS (más tarde)

Exige cuenta de Apple Developer de pago (99 USD/año): certificados, perfil de aprovisionamiento y llave APNs, que EAS genera al correr `npx eas-cli build -p ios --profile preview` (hay que registrar antes el iPhone con `eas device:create`). Por eso Android es el camino corto para la demo.

## Probar

1. Con la herramienta de Expo: expo.dev/notifications. Pega el token del teléfono (`ExponentPushToken[...]`; está en la colección `devices` de Mongo o se imprime desde una build `development`) y manda un mensaje. Prueba con la app cerrada y abierta.
2. Real: con el servidor configurado (abajo), registra un pago de prueba de un paciente; el worker manda «¡Ya cayó!» y el teléfono debe sonar con la app cerrada. Tocarlo en frío abre el cobro.

## Qué debe estar encendido en el servidor

El push sale del **worker**, no del api. Todo esto en el worker:

- `API_V1=on` (también en el api; sin él no hay `/v1/devices` ni push).
- `TEMPLATE_TEST_MODE=live`. En `preview` (el valor por omisión) el worker solo escribe «Push (preview)» en el log y no llama a Expo.
- Un consultorio configurado (`business`): el outbox de eventos solo se abre con él.
- `EXPO_ACCESS_TOKEN`: opcional, pero obligatorio si en expo.dev > Project settings activaste «Enhanced security for push notifications». Se crea en expo.dev > Account settings > Access tokens.
- `APP_PUSH_POLL_MS` (opcional, 2000 por omisión).
- Las preferencias de aviso de la operadora (Ajustes) deben estar encendidas.

Si cambias de proyecto de EAS, los tokens guardados dejan de servir: la app registra uno nuevo al abrir.
