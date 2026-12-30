# Guía para trabajar en PomoTask V2

Partí de `main` de mochos77/PomoTask-V2. Las ramas preview conservan etapas anteriores. Para publicar, leé [DEPLOY.md](DEPLOY.md) y registrá el commit elegido, el destino y el resultado. No publiques la demo ni uses credenciales de otro proyecto.

## Mapa
- React y TypeScript en `src/App.tsx`. Las vistas están en `src/components`. El historial en `src/hooks/useBackNavigation.ts` incluye las cuatro pestañas del Planificador.
- Aurora, Editorial y Submarino comparten datos y acciones. Revisá escritorio y móvil, contraste, navegación, preferencia de movimiento reducido y ajustes locales. Probá `/?tema=submarino&vista=planner&plan=table` con sesión iniciada.
- Firebase cliente en `src/lib/firebase.ts`. La configuración pública se inyecta en `vite.config.ts`. Express sirve la web y valida sesiones para la IA en `server.ts`. Guardá los secretos solo en el servidor.
- Las reglas están en `firestore.rules`. Los emuladores y permisos se describen en README.md. No flexibilices reglas para resolver errores de interfaz. Conservá el aislamiento entre usuarios y probá asignaciones válidas e inválidas.

## Verificación
Usá Bun 1.5.0 con el lockfile congelado y Node 24 para los scripts. Corré `npm run check` antes de la compilación final. Si cambia package.json actualizá bun.lock. El chequeo genera una demo en dist. Para producción reconstruí según DEPLOY.md. Informá qué integraciones reales quedaron sin probar y evitá exponer datos de usuarios en logs.
