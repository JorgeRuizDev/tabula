# 06 bis · Histórico de archivos de Guitar Pro

[Requisito R71](03-requisitos.md) · [Flujo F17](02-flujos.md) · [Datos](04-datos.md#histórico-del-archivo-r71) · [Prueba CA-R71](05-criterios-aceptacion.md) · [Fase 6 bis del plan](09-plan-fases.md#fase-6-bis)

**Estado** · Propuesta del 26 de diciembre de 2026, pendiente de implementar. Aplazada el 27 de diciembre de 2026 para hacer antes la fase 7. Se hace antes del editor (fase 9). El [plan de aplicación](planes/fase-6-bis.md) está preparado.

**Objetivo** · Que ningún cambio de un archivo de Guitar Pro sea irreversible, ni en el navegador ni en la nube, y que se pueda saber qué cambió, cuándo y desde dónde.

## 1. Situación de partida

| Lugar | Qué pasa hoy al cambiar el archivo |
|---|---|
| Navegador | [replaceScore](../frontend/src/import-tab.ts) borra el archivo anterior de IndexedDB. |
| Nube | `upload`, en [cloud.ts](../frontend/src/library/cloud.ts), retira de Storage los archivos que el manifiesto nuevo ya no cita. |
| Otro dispositivo | `applyRemote`, en [store.ts](../frontend/src/library/store.ts), sustituye los archivos locales por los descargados. Solo crea una copia «(conflict)» si había cambios locales sin subir. |
| Papelera | Retirar un arreglo conserva sus archivos en el navegador, pero los borra de la nube. |
| Servidor heredado | Guarda el archivo anterior con marca de tiempo, sin forma de consultarlo. |

## 2. Alcance

**Incluye** el archivo de partitura de cada arreglo en todos los formatos admitidos, y los datos que dependen de sus compases y pistas.

**No incluye:**

- Deshacer cada acción del editor (R35) ni el borrador (R36). El editor añade una entrada al guardar.
- Comparar dos estados por compás (R38, fase 11).
- El histórico dentro del .gpc. Hasta la fase 11 (R59), el .gpc lleva solo el estado actual y la exportación lo indica.
- Una pantalla de historial para el servidor heredado, que se retira en la fase 5 bis.

## 3. Reglas

1. **Automático.** Cada cambio confirmado del contenido del archivo añade una entrada. No hace falta que el músico guarde nada.
2. **Solo se añade.** Una entrada no se edita ni se reordena. Las únicas excepciones son su nota y la marca de archivo retirado por una limpieza.
3. **Restaurar es avanzar.** Restaurar un estado crea una entrada nueva. Las posteriores siguen disponibles.
4. **Todo o nada.** El archivo, la entrada y el arreglo se guardan juntos. Un fallo deja el estado anterior.
5. **Sincronizar no borra.** Ninguna sincronización elimina entradas ni archivos citados por una entrada.
6. **Sin entradas vacías.** Si el contenido es idéntico al actual, no se crea una entrada.
7. **Un solo borrado.** El histórico solo desaparece al eliminar el arreglo definitivamente o con una limpieza explícita.

### Qué crea una entrada

| Acción | Entrada | Origen |
|---|---|---|
| Importar o crear un arreglo | Sí, la primera | Alta |
| Duplicar un arreglo | Sí, la primera de la copia. El original no cambia. | Alta |
| Sustituir el archivo | Sí | Sustitución |
| Guardar en el editor (fase 9) | Sí | Edición |
| Restaurar un estado | Sí, con referencia al estado restaurado | Restauración |
| Recibir un cambio de otro dispositivo | No se crea otra. Llega la entrada original. | El de la entrada |
| Encontrar un archivo actual sin entrada | Sí | Migración |
| Cambiar título, favorito, mezcla, cues, patrones o audio | No | — |
| Exportar un .gp con cues | No. Es una copia y no cambia el arreglo. | — |

## 4. Datos

### Entrada

| Campo | Contenido |
|---|---|
| `id` | UUID creado en el dispositivo. Identifica la entrada también en la nube y evita duplicarla al reintentar. |
| `song` | Arreglo. |
| `parent` | Entrada de la que parte. Vacío en la primera. |
| `origin` | `created`, `replaced`, `edited`, `restored` o `migrated`. |
| `restoredFrom` | Entrada recuperada, solo si el origen es `restored`. |
| `createdAt` | Fecha del cambio según el dispositivo. El orden se obtiene de `parent`, no de la fecha, porque los relojes pueden no coincidir. |
| `device` | Navegador y sistema en texto corto, por ejemplo «Chrome · Windows». Sin identificador del equipo. |
| `score` | Clave, nombre, tamaño y SHA-256 del archivo. |
| `previousContext` | Contexto con el que se quedó la entrada `parent` justo antes de este cambio. |
| `note` | Texto opcional de hasta 512 caracteres. |
| `purgedAt` | Fecha en la que una limpieza retiró el archivo. Vacío mientras se conserva. |

**Contexto.** Pistas con su nivel, estructura de compases, cues y sus grabaciones, patrones de rasgueo, bucle y marcas de sincronía de audio y vídeo.

**Por qué se guarda al salir.** Los cues y los patrones se añaden después de importar el archivo. Si el contexto se guardara al crear la entrada, restaurarla devolvería un arreglo sin ellos. Al registrarlo cuando el estado deja de ser el actual, se recupera tal como quedó sin modificar entradas antiguas. Si una entrada tiene varias siguientes por un conflicto, se usa el contexto de la más reciente.

**Archivos compartidos.** Una entrada nueva reutiliza la clave de un archivo del mismo arreglo si coinciden el SHA-256 y el tamaño. Restaurar no duplica el archivo.

### Navegador

- IndexedDB pasa a la versión 3, con dos almacenes: `history` para las entradas y `historyFiles` para sus archivos, por propietario, arreglo y clave. Así, guardar un cue no reescribe todo el histórico.
- El arreglo guarda la entrada actual. `editSong` y `applyRemote` son los únicos puntos que la cambian, dentro de la transacción que ya usan.
- El SHA-256 se calcula antes de abrir la transacción, porque IndexedDB la cierra al esperar otra operación. Dentro se comprueba que el arreglo no haya cambiado entretanto.
- Mover un arreglo a la papelera, recuperarlo o pasarlo de invitado a la cuenta traslada también su histórico.

### Nube

- Table `song_history` in [0002_song_history.sql](../supabase/migrations/0002_song_history.sql), keyed by owner, song and entry. The owner can read and add. It can only change the note and `purged_at` (never on the first entry nor on the current one), and the `context` and `cites` of a conflict branch, once. The column `songs.entry` points to the current entry: it is kept out of the manifest, so the manifest stays what the user edits.
- Los archivos siguen en el contenedor privado `song-files`. La política de borrado de Storage rechaza un archivo citado por una entrada sin `purgedAt`. Esto protege también frente a una versión antigua de la aplicación abierta en otro dispositivo.
- La eliminación definitiva se hace con una función de base de datos que comprueba el propietario y borra las entradas del arreglo. Después se retiran sus archivos.
- Se entrega un script de actualización para proyectos de Supabase ya creados. Mientras no se ejecute, la aplicación conserva el histórico local, avisa de que falta actualizar la nube y no retira archivos de ella.

## 5. Sincronización

1. Subir los archivos que falten.
2. Añadir las entradas pendientes, de la más antigua a la más reciente. Repetir una ya subida no tiene efecto.
3. Actualizar el arreglo, con la comprobación de revisión actual.
4. Descargar las entradas nuevas. Los archivos antiguos se descargan al escucharlos, exportarlos o restaurarlos.

Una interrupción entre pasos puede dejar un archivo o una entrada subidos antes que el arreglo, pero nunca un arreglo que cite algo que falta. El siguiente intento continúa.

**Sin conexión.** Todos los cambios intermedios quedan pendientes y se suben al volver la red. Una entrada cuyo archivo no está en el dispositivo se muestra como «Solo en la nube» y no se puede abrir hasta recuperar la conexión.

**Conflicto.** Si dos dispositivos cambian el archivo a partir de la misma entrada:

- El histórico conserva las dos ramas, con la misma entrada `parent`.
- El estado actual es el que ya estaba en la nube.
- La copia «(conflict)» se sigue creando como hoy y empieza su propio histórico.

**Versión antigua de la aplicación.** Puede cambiar el archivo sin añadir una entrada. Al detectarlo, la versión nueva añade una con origen `migrated`. El archivo anterior sigue en la nube gracias a la política de borrado.

## 6. Interfaz

**Access.** A **History** button in the song header, next to Score and Details, as [02-flujos](02-flujos.md) asks, and a **File history** section in Tab file. Not in the rehearsal bar, which is already full.

**Lista.** De la más reciente a la más antigua, con fecha y hora, origen, nombre del archivo, tamaño, dispositivo, nota y estado: actual, pendiente de subir o solo en la nube. Las ramas de un conflicto se señalan.

| Acción | Comportamiento |
|---|---|
| Escuchar | Abre ese estado en modo de solo lectura, con un aviso visible y un botón para volver al actual. No cambia el arreglo ni sus ajustes. |
| Descargar | Guarda el archivo original, idéntico byte a byte. |
| Restaurar | Muestra el archivo, las pistas y el número de cues y patrones que se recuperan. Tras confirmar, añade la entrada. |
| Añadir nota | Escribe o cambia la nota. |

**Al sustituir un archivo**, la confirmación indica que el anterior queda en el historial. Al terminar se ofrece **Deshacer**, que restaura el estado previo.

**Si falta un audio** al que se refería la sincronía, se restaura lo demás y se indica qué grabación falta.

**Eliminar definitivamente** un arreglo de la papelera avisa de cuántos estados se perderán, también en la nube. Sin conexión, la eliminación de la nube queda pendiente.

La lista y sus acciones se manejan con teclado y tienen nombres accesibles (N04).

## 7. Conservación y espacio

**Decidido** ([Q44](06-preguntas-abiertas.md#decisiones-que-abre-el-fork)): conservarlo todo, sin purga automática.

- El historial muestra el espacio que ocupa.
- La limpieza es manual, se elige entrada a entrada y no permite retirar la primera ni la actual. Una entrada retirada conserva su fila, sin archivo, para no romper la traza.
- Si no hay espacio en el navegador o en la nube, el cambio se rechaza con una explicación y el estado anterior queda intacto. Nunca se borra histórico para hacer sitio.

### Almacenamiento en Ajustes

Ajustes tiene un apartado **Local Storage** (R72) con el tamaño de cada parte y un botón, siempre con confirmación, para liberar lo prescindible.

| Parte | Limpieza | Estado |
|---|---|---|
| Biblioteca | Ninguna. Solo informa. | Hecho |
| Papelera | Vaciarla. No se puede deshacer. | Hecho |
| Voces de los cues | Quitar cada una. Se pueden volver a descargar. | Hecho |
| Avisos hablados | Borrar las copias. La voz las genera de nuevo si sigue descargada. Las grabaciones propias se conservan. | Hecho |
| Histórico de archivos | Mostrar lo que ocupa por arreglo y elegir qué estados anteriores retirar, con las reglas de este apartado. | Con esta fase |

Al vaciar la papelera se pierde también el histórico de sus arreglos. La confirmación lo indicará cuando exista. Si un archivo del histórico ya está en la nube, se podrá liberar solo la copia de este navegador. La entrada queda como «Solo en la nube» y no se pierde nada.

## 8. Migración

| Origen | Tratamiento |
|---|---|
| Arreglos del navegador | El archivo actual pasa a ser la primera entrada, con origen `migrated`, antes del primer cambio o al abrir el historial. La actualización de IndexedDB no recorre toda la biblioteca. |
| Arreglos de la nube | Igual, en el primer dispositivo actualizado que los sincronice. Si dos lo hacen a la vez, se conserva una sola primera entrada. |
| Servidor heredado | La importación de la [fase 5 bis](09-plan-fases.md#fase-5-bis) convierte cada `tab.<ext>.<marca de tiempo>` en una entrada con su fecha, seguida del archivo actual. |

Los archivos sustituidos antes de esta fase en la biblioteca del navegador ya no existen y no se pueden recuperar.

## 9. Orden de implementación

Cada paso se puede integrar por separado.

1. **Detener la pérdida.** Almacenes locales, entrada al sustituir y recepción de cambios remotos sin borrar. La sincronización deja de retirar partituras de la nube.
2. **Consultar y restaurar.** Panel de historial, escucha, descarga, restauración y **Deshacer** tras sustituir.
3. **Nube.** Tabla, políticas, script de actualización, subida de entradas y ramas de conflicto.
4. **Conservación.** Espacio ocupado, limpieza manual y eliminación definitiva.

## 10. Pruebas

[CA-R71](05-criterios-aceptacion.md) es la prueba integrada que cierra la fase. Estas comprobaciones la desglosan.

| Caso | Prueba | Resultado esperado |
|---|---|---|
| CA-R71.1 | Sustituir G1 por G2 y pulsar **Deshacer**. | G1 vuelve con el mismo SHA-256. Hay tres entradas y dos archivos guardados. |
| CA-R71.2 | Importar G1, añadir después un cue y un patrón, sustituir por G2 y restaurar G1. | Vuelven el cue y el patrón en su compás. |
| CA-R71.3 | Sustituir un archivo por otro idéntico y cambiar título, mezcla y cues. | No aparece ninguna entrada nueva. |
| CA-R71.4 | Interrumpir la sustitución antes de confirmar la transacción y simular falta de espacio. | El arreglo y el historial quedan como estaban. |
| CA-R71.5 | Sustituir dos veces sin conexión, reconectar y cortar la red entre cada paso de la sincronización. | Las dos entradas llegan una sola vez y en orden. Ningún arreglo cita un archivo ausente. |
| CA-R71.6 | Sustituir en dos navegadores desde la misma entrada y sincronizar. | Se ven las dos ramas y se pueden restaurar ambas. |
| CA-R71.7 | Sincronizar una sustitución hecha con la versión anterior de la aplicación. | El archivo previo sigue en la nube y aparece una entrada `migrated`. |
| CA-R71.8 | Intentar leer, añadir, modificar y borrar el histórico de otra cuenta, y modificar una entrada propia salvo su nota y `purgedAt`. | Supabase rechaza todas las operaciones. |
| CA-R71.9 | Mover a la papelera, recuperar y eliminar definitivamente un arreglo sincronizado. | Recuperarlo conserva el histórico. Eliminarlo retira entradas y archivos del navegador y de la nube, tras el aviso. |
| CA-R71.10 | Abrir una biblioteca de la versión 2 de IndexedDB con arreglos, listas y papelera. | Nada se pierde y cada arreglo obtiene su primera entrada al necesitarla. |

Las reglas de encadenado, contexto y ramas se prueban en `test/` sin navegador (N17). Las políticas de Supabase se prueban en un proyecto desechable.
