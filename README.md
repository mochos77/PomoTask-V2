# PomoTask V2

Aplicación de tareas, colaboración y Pomodoro con Aurora, Editorial y Submarino. La rama de entrega es `main`. Incluye configuración local de demostración sin datos de usuarios.

**Para desplegar**, seguí [DEPLOY.md](DEPLOY.md). La compilación ordinaria usa emuladores. Producción requiere `npm run build:live` y el servidor Node. Para trabajar con otra IA consultá [AGENTS.md](AGENTS.md).

## Desarrollo local

Usá Node.js 24, Bun 1.5, Java 21 y Firebase CLI. Instalá las dependencias con `bun install --frozen-lockfile`. Con las variables POMO_ sin configurar, en una terminal iniciá los emuladores y en otra ejecutá `npm run dev`.

```sh
firebase emulators:start --only auth,firestore --project demo-pomo
```

Abrí http://localhost:3000 en la misma máquina. Auth usa el puerto 9099 y Firestore el 8901. Creá una cuenta ficticia y usá el enlace de verificación que imprime el emulador de Auth. El proyecto demo no tiene acceso a los servicios reales de Google Workspace ni a Gemini. Para una instalación real se necesita configurar otro proyecto Firebase, reemplazar las cuentas de muestra del dominio example.invalid en el servidor, el cliente y las reglas y configurar las credenciales del servidor fuera de Git. No publiques las reglas en el proyecto original desde esta copia.

## Verificación

En Linux, con Bash, curl y sha256sum, ejecutá `npm run check`. La primera vez se descarga el emulador de Firestore 1.19.8 y se comprueba su suma SHA-256. Podés indicar la ruta de esa versión mediante FIRESTORE_JAR.

- `npm run lint` comprueba los tipos de TypeScript.
- `npm test` prueba horarios, recurrencias, mensajes de autenticación y persistencia del temporizador.
- `npm run test:rules` inicia una instancia temporal en 127.0.0.1:8912. Las denegaciones esperadas aparecen en el log del SDK. La prueba de asignación crea un colaborador y tareas personales con etiquetas, con y sin repetición semanal. Comprueba la lectura tras guardar y el rechazo de un colaborador inexistente y de un cambio de creador.
- `npm run build` genera dist. Para probar el servidor compilado usá `NODE_ENV=production npm start`.

## Organización y límites de la revisión

Las vistas se cargan a demanda desde src/views.ts. Los hooks de src/hooks gestionan navegación y calendario. El calendario descarta respuestas atrasadas al cambiar de período o reiniciar la sesión. src/lib/timerStorage.ts y src/lib/authErrors.ts separan persistencia y mensajes de la interfaz. App.tsx todavía coordina suscripciones, formularios y acciones de tareas.

Se conservan las validaciones de campos y permisos para tareas personales. La regla de actualización reutiliza los mapas del documento para reducir las expresiones evaluadas. Algunas denegaciones del emulador aún registran el límite de expresiones. Los 12 escenarios heredados comprueban el resultado de las operaciones, no siempre la causa exacta. DD-05 carece de una configuración completa de miembros y permisos de grupo. Antes de modificar esa política hay que definir qué miembros pueden delegar.

La publicación inicial parte de una instantánea sin el historial privado ni las cuentas reales de administración. Se verificó la pantalla de acceso en Chromium y la respuesta 401 de la API de IA sin sesión. Quedan pendientes la prueba integral con varias cuentas, los permisos reales de Calendar y Gmail, Gemini y la validación en dispositivos móviles. El paquete inicial todavía supera el umbral de advertencia de Vite.
