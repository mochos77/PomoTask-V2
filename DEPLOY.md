# Despliegue de PomoTask V2

## Destino

Usá un servicio web Node.js 24 con HTTPS, directorio raíz del repositorio, variables separadas para compilación y ejecución y puerto asignado por el proveedor. Express entrega la web y las rutas /api/ai en el mismo origen. Publicar solo dist deja las API fuera del sitio. El archivo firebase.json configura emuladores y reglas, sin hosting.

Confirmá proveedor, proyecto Firebase, ID exacto de la base y dominio antes de publicar. No deduzcas la base a partir de su posición en la consola. Este procedimiento no migra datos ni publica reglas. No ejecutes un despliegue general de Firebase.

## Preparación

1. Cloná la rama principal y registrá la revisión.
   ```sh
   git clone --branch main https://github.com/mochos77/PomoTask-V2.git
   cd PomoTask-V2
   git rev-parse HEAD
   bun install --frozen-lockfile
   npm run check
   ```
   Usá Bun 1.5.0 e instalá también dependencias de desarrollo al compilar. Para las pruebas locales se necesita Linux, Bash, Java 21, curl y sha256sum. El chequeo termina generando la demo.
2. En Firebase verificá el registro web, Auth con los métodos de acceso utilizados, el dominio autorizado, Firestore y sus reglas activas en la base elegida. Si es un proyecto nuevo, validá y publicá las reglas por separado con autorización antes de habilitar usuarios. Probá primero con dos cuentas de prueba.
3. Cargá los valores de la configuración web de Firebase en el proveedor. Usá .env.live.local solo para compilar localmente. Node lee .env o el entorno del proceso al arrancar.

| Variable | Compilación live | Servidor |
|---|---|---|
| POMO_PROJECT_ID | projectId | Mismo valor |
| POMO_DATABASE_ID | ID real, incluido (default) si corresponde | Mismo valor |
| POMO_AUTH_DOMAIN | authDomain | — |
| POMO_APP_ID | appId | — |
| POMO_WEB_API_KEY | apiKey pública de la app web | — |
| GEMINI_API_KEY | Nunca | Opcional, secreto |

Los cinco valores web quedan visibles en el cliente. No uses claves privadas ni cuentas de servicio ahí. Las direcciones example.invalid dejan sin usuarios reales los permisos de IA y administrador inicial. Si se requieren, acordá y revisá la política en server.ts, src/lib/firebase.ts y firestore.rules antes de habilitarlos. No publiques listas privadas en GitHub. Calendar y Gmail requieren revisar APIs, consentimiento y dominios OAuth en Google.

## Servicio web

- Compilación del proveedor con Bun 1.5.0 disponible y dependencias de desarrollo incluidas
  ```sh
  NODE_ENV=development bun install --frozen-lockfile && npm run build:live
  ```
- Ejecución desde la raíz con Node 24, dist, server.ts, package.json y dependencias instaladas
  ```sh
  NODE_ENV=production npm start
  ```
- El puerto es PORT o 3000. Usá GET / para comprobar disponibilidad. Compará /target.json con el destino aprobado. Al arrancar se comprueban proyecto y base. También comprobá el ID antes de promover una versión, ya que sin variables y con una compilación demo el servidor permite la prueba local.

## Validación y reversión

Comprobá que la portada cargue y que una petición POST sin sesión a /api/ai/workflow devuelva 401. Con cuentas de prueba verificá acceso, creación, reasignación, recarga y aislamiento de datos. Revisá temas y navegación móvil. Probá las integraciones habilitadas. Si algo falla, restaurá la revisión anterior del servicio junto con sus variables y comprobá /target.json. No reviertas datos ni reglas como parte de ese cambio.

## Cloud Run con Cloud Build

El archivo cloudbuild.yaml supone que Firebase y Cloud Run comparten proyecto. Antes de ejecutar verificá el destino y la facturación. Habilitá Cloud Build, Cloud Run y Artifact Registry. Creá el repositorio Docker pomotask-v2 en us-west1 y la identidad de ejecución pomotask-web sin permisos de administración. Usá una identidad de compilación con escritura en ese repositorio, escritura de logs, despliegue en Cloud Run y capacidad de actuar como pomotask-web.

Conectá el repositorio en Cloud Build y seleccioná cloudbuild.yaml. Usá las sustituciones _DATABASE_ID, _AUTH_DOMAIN, _WEB_API_KEY y _APP_ID de la app web del proyecto. PROJECT_ID lo aporta Cloud Build. No uses secretos como argumentos de Docker. El límite de dos instancias por revisión no garantiza un tope de gasto.

Ejecutá primero manualmente sobre main. El despliegue conserva la política de acceso del servicio. Revisá la URL, autorizá el dominio en Firebase Auth y verificá reglas y acceso antes de permitir tráfico público. Para automatizar actualizaciones posteriores usá exclusivamente pushes a ^main$ con revisión protegida. No habilites despliegues desde pull requests externos.
