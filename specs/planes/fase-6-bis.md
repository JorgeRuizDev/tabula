# Plan aplazado · Fase 6 bis · Histórico de archivos

[Especificación](../06b-historico-archivos.md) · [Plan por fases](../09-plan-fases.md#fase-6-bis) · [Estado del fork](../08-seguimiento.md)

**Status** · Applied on 31 December 2026 in the branch `phase-6-bis-file-history`, not closed. Differences from this plan: the paths are those of the current tree (`src/data`, `src/features`, `supabase/migrations/0002_song_history.sql`, `tests/`); the current entry is the column `songs.entry`, out of the manifest; the history of a song in the trash stays under its account; recordings are not part of the history, only their sync marks. What is left is in [08-seguimiento](../08-seguimiento.md) (R71).

## Context

Hoy, sustituir el archivo de una canción borra el anterior del navegador (`replaceScore`) y también de Supabase (`upload` en `cloud.ts`). No se puede deshacer. La fase 6 bis lo arregla y debe ir antes del editor (fase 9), que cambiará archivos continuamente.

**Por qué esta fase.** Es la primera pendiente que no espera nada de ti:

- 5 bis necesita resolver Q41 (enlaces públicos y control remoto) y el destino de la separación por IA.
- 6 ter necesita un archivo tuyo y comprobar el resultado en Guitar Pro 8.
- 4 y 6 quater solo tienen pendientes mediciones y aceptación.

**Resultado.** Cada cambio del archivo queda registrado. Se puede escuchar, descargar o restaurar cualquier estado con sus cues, patrones y sincronía, también entre dispositivos. La especificación es `specs/06b-historico-archivos.md`; este plan solo recoge cómo aplicarla y lo que concreta.

## Paso 0 · Base

- Esta rama sale de `master` y no tiene ni los specs ni las fases 0–6. Avanzarla con `git merge --ff-only develop` (es descendiente directo).
- `deno task install-deps` y `deno task verify` para tener la referencia. Fallo ya conocido: CA-R70 en `strum.spec.ts` espera el diálogo antiguo. No es de esta fase.
- Un commit por paso en esta rama. Sin push ni integración en `develop`.

## Paso 1 · Detener la pérdida

**Nuevo `frontend/src/library/history.ts`**, sin DOM ni IndexedDB, para probarlo en `test/`:

- Esquema zod de la entrada (campos de 06b §4), orden por `parent`, detección de ramas y archivos citados por entradas no retiradas.
- `contextOf(data)` y `applyContext(data, context)`: pistas, cues, clips, patrones, bucle, pista predeterminada y visibles, y sincronía. Devuelve qué grabaciones faltan. Los vídeos de YouTube que falten se vuelven a añadir, porque no llevan archivo.

**`library/store.ts`**

- IndexedDB v3 con `history` y `historyFiles`. `write()` abre los cinco almacenes.
- Una sola regla para los archivos: `historyFiles` guarda **lo que cita el histórico y la canción ya no tiene**. Si una edición quita un archivo citado, se mueve ahí en la misma transacción; al restaurar, vuelve. Cubre partituras y clips sin duplicarlos.
- Nueva `changeScore()`, única vía para cambiar la partitura. Recibe el SHA-256 ya calculado, comprueba que la canción no haya cambiado y guarda archivo, entrada y arreglo juntos. `editSong` rechaza un cambio de partitura.
- `addSong` y `duplicateSong` crean la primera entrada. `deleteSong`, `restoreSong`, `moveGuests` y `purgeSongs` trasladan o borran el histórico. `applyRemote` ya no destruye nada citado.

**`library/gpc.ts`**: campo opcional `entry` en el manifiesto con la entrada actual. No viaja en el .gpc. Una versión antigua de la app lo descarta, y eso permite detectar sus cambios.

**Migración perezosa**: la entrada `migrated` usa como `id` la clave del archivo. Dos dispositivos que migren a la vez generan la misma y no se duplica.

**`import-tab.ts`**: `replaceScore` usa `changeScore`; con contenido idéntico no hace nada y lo dice.

**`cloud.ts`**: deja de retirar partituras y clips de Storage.

## Paso 2 · Consultar y restaurar

- **Nuevo `components/FileHistory.vue`**, diálogo con lista, estado, ramas, nota, Listen, Download y Restore con confirmación. Se carga aparte (N15), con el patrón de `ExportDialog`.
- **Acceso** junto al título en `Tab.vue` (`song-actions`) y en «Tab file» de `TabConfig.vue`. `02-flujos.md` lo pide junto al título y 06b en la barra de ensayo: sigo 02, porque la barra ya está llena, y corrijo 06b. Se llama «File history», para no confundirlo con «Saved versions» del editor, que solo dura la sesión.
- **Escuchar**: ruta `/tab/:id/history/:entry` con `Tab.vue` en solo lectura. `openLocal` acepta la entrada. Se cortan todas las escrituras (`savePractice`, favorito, último acceso, última práctica y sincronía) y se ocultan las acciones de edición. Aviso visible con botón para volver.
- **Deshacer** tras sustituir, y texto de `ImportReview.vue` indicando que el anterior queda en el historial.
- `ExportDialog.vue` indica que el .gpc lleva solo el estado actual.

## Paso 3 · Nube

- **`backend/supabase.sql`** y nuevo **`backend/supabase-history.sql`** para proyectos existentes, que se puede ejecutar más de una vez:
  - Tabla `song_history`, con lectura y alta para el propietario, y permiso de modificación solo sobre `note` y `purged_at`.
  - Trigger que impide retirar la primera entrada o la actual.
  - Política de Storage que impide borrar archivos citados.
  - Función de eliminación definitiva, que comprueba propietario y que la canción esté borrada.
- **`cloud.ts`**: orden archivos → entradas → arreglo. Las entradas pendientes se reintentan sin duplicar. El histórico se descarga al cambiar una canción y al abrir el panel; los archivos antiguos, solo al usarlos.
- **Conflicto**: la entrada local queda como rama. Como ninguna entrada posterior guarda su contexto, se le añade antes de subirla (campo `context`, que incorporo a 06b).
- **Eliminación sin conexión**: marca pendiente en el registro borrado; se completa al volver la red. Los demás dispositivos retiran su copia al ver que la nube no tiene entradas.
- **Script sin ejecutar**: la app conserva el histórico local, avisa y no retira partituras ni clips de la nube.

## Paso 4 · Conservación

- `StorageSettings.vue`: fila del histórico con tamaño por arreglo, retirada de estados anteriores y «liberar solo la copia de este navegador» para lo ya subido.
- Las confirmaciones de vaciar papelera y eliminar definitivamente (`Library.vue`) dicen cuántos estados se pierden.
- Falta de espacio: mensaje claro, estado anterior intacto.

## Verificación

- **`test/history_test.ts`**: encadenado, ramas, contexto, archivos citados y migración.
- **`test/supabase_test.ts`**: los dos SQL sobre PGlite (Postgres en WASM, dependencia solo de pruebas), con `auth` y `storage` simulados. Cubre CA-R71.8, el trigger, la política de borrado y repetir el script.
- **`frontend/e2e/history.spec.ts`**: CA-R71.1 a .7, .9 y .10 en Chromium, con una nube simulada compartida por dos navegadores y cortes de red entre pasos. Compara SHA-256 y bytes.
- Ampliar `storage.spec.ts` (CA-R72) y adaptar `library.spec.ts`, cuya nube simulada no conoce la tabla nueva.
- Recorrido manual en el navegador: importar, añadir cue y patrón, sustituir, deshacer, escuchar, restaurar.
- `deno task verify` y `deno task check` completos, comparados con la referencia del paso 0.
- Actualizar `specs/` 03, 04, 06b, 08 y 09, y el apartado de Supabase del `README.md`.

**Quedará sin verificar:** un proyecto real de Supabase, Firefox y WebKit. R71 no se marcará como cerrado en la nube hasta que ejecutes el script en un proyecto desechable.

## Riesgos

- `develop` ha recibido hoy trabajo de varias sesiones en `Tab.vue`. Ahí solo entran la ruta de solo lectura y el botón; el resto va en módulos nuevos.
- La v3 de IndexedDB no tiene vuelta atrás en ese navegador: una versión anterior de la app no podrá abrir la biblioteca. Conviene exportar a .gpc lo importante antes de probar con tu biblioteca real. Las pruebas usan perfiles vacíos.
