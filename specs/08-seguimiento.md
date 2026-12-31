# 08 · Estado del fork y seguimiento

[Alcance](01-alcance.md) · [Requisitos](03-requisitos.md) · [Datos](04-datos.md) · [Pruebas](05-criterios-aceptacion.md) · [Decisiones pendientes](06-preguntas-abiertas.md) · [Plan por fases](09-plan-fases.md)

**Audio alternativo experimental** · [Especificación](10-motor-audio.md), [matriz de instrumentos](10b-matriz-instrumentos.md) e [informe de pruebas](../audio-engine/README.md). El mezclador ofrece Rust para G024–G037 con N cuerdas, resonancia entre cuerdas, diez efectos reordenables, [IR de pantallas](../audio-engine/ir/README.md) y respaldo SoundFont. La opción Rust ensemble añade 106 programas y 61 golpes en cuatro kits. El reproductor original sigue seleccionado de inicio. MA01–MA08 cuentan con comprobaciones parciales. Quedan pendientes aceptación musical, ensayos de estabilidad y recuperación completa.

**Base comparada** · Fork de [It's MyTabs](https://github.com/louislam/its-mytabs) 1.8.0, commit `2e2e4b9`, revisado el 25 de diciembre de 2026.

**Método** · Lectura del código para lo que no lleva fecha. Lo atribuido a alphaTab está por validar con la obra M.

**Actualizado el 26 de diciembre de 2026** · Fases 0 a 3 implementadas en la rama `fase-1-ensayo-preciso` y fase 4 en `fase-4-grabaciones-y-video`. Fase 5 implementada sobre `develop` y fase 6 en `fase-6-cues-y-proyecto-portable`. Fase 7 implementada el 27 de diciembre de 2026, pendiente de probar con instrumentos reales. Los casos con fecha se ejecutaron en Chromium con la obra A, en el sintetizador de alphaTab salvo que se diga otra cosa. Faltan Firefox y WebKit.

## Fase 3 · Implementación y validación

La vista de ensayo permite cambiar la notación, el zoom y los compases por línea, consultar la leyenda de percusión y ver el recorrido de las repeticiones. La selección de uno o dos pentagramas requiere una pista con dos pentagramas originales. El sintetizador genera una ruta lineal para el bucle de ensayo y conserva la escritura. La vista consulta los nombres del banco Sonivox.

La importación y la sustitución muestran pistas, afinaciones, programas, estructura y advertencias antes de confirmar. El navegador y el servidor validan la partitura en procesos de trabajo con un plazo de 15 segundos. Los límites son 16 MiB de archivo, 64 MiB declarados al descomprimir, 64 pistas, 10 000 compases y 500 000 notas o pulsos. El servidor comprueba también el directorio y los CRC del ZIP de los .gp. Se detectan repeticiones abiertas y saltos sin destino. La vista incluye una tabla de técnicas y la advertencia de efectos que el importador podría omitir.

**Obra M** · `frontend/e2e/study.ts` genera un .gp con el exportador GP7 de alphaTab 1.8.4. La relación independiente de `test/score-view_test.ts` comprueba programas 27, 30, 33, batería y piano 0, y 88, 48, 88, 88 y 88 + 48 notas por pentagrama. Secciones en 1, 9 y 17. Diez compases reproducidos a 120 BPM, ocho a 100 y ocho de 3/4 a 90. Duración prevista de 55,2 s. El recorrido empieza 1, 2, 3, 1, 2, 4 y continúa hasta 24.

**Pruebas** · Compilación de producción y 66 pruebas Deno de `test`, `backend/no_login_test.ts` y `backend/tab_test.ts`. Chromium verificó la cancelación y confirmación de alta y sustitución, el cambio de notación sin perder el pulso, la leyenda, los dos pentagramas, el zoom persistente y el recorrido lineal. La prueba de ensayo del puente comprobó solo de bajo, vuelta a la mezcla, bucle 9–10 al 75 %, entrada, metrónomo, cambio de pista durante la reproducción y recuperación de la pista al reabrir. La selección temporal se mantiene al cambiar de pista.

**Primeras mediciones** · Intel Core i5-8600K, Sonivox SF2, síntesis sin dispositivo de salida a 44,1 kHz. Las cinco pistas de M dieron señal por separado al 100 % y al 50 %. N03 registró 8 819 200 muestras por canal en 100 vueltas de un compás de 4/4 a 120 BPM, 199,982 s y 18,14 ms de adelanto. N16 generó diez minutos de 16 pistas y 500 compases en 9,14 s, sin bloques silenciosos de 64 muestras. El percentil 95 de 200 cambios internos de mezcla fue 0,04 ms. La suma de las 16 pistas alcanzó 3,03 en una muestra de los picos, con riesgo de saturación.

**Pendiente de aceptación** · Contrastar archivos guardados por Guitar Pro en cada versión, verificar las pérdidas de efectos desconocidos y comprobar la lectura visual completa. Las mediciones de síntesis requieren todavía la comparación de cursor y ataque con salida real y la latencia visible del control. El tramo sin red corresponde a la fase 12.

## Fase 4 · Implementación y validación

El metrónomo y la entrada funcionan sobre audio y vídeo. Una grabación se alinea con marcas: compás, vuelta, pulso y segundo. Entre dos marcas el clic sigue el tempo escrito, y fuera de ellas no suena.

| Archivo | Función |
|---|---|
| [sync-map.ts](../backend/sync-map.ts) | Lectura y validación de marcas y comparación del recorrido, iguales en servidor y navegador. |
| [media-click.ts](../frontend/src/practice/media-click.ts) | Clic que proyecta la posición de la grabación y se suspende si deja de ser fiable. |
| [media-source.ts](../frontend/src/practice/media-source.ts) y [youtube-source.ts](../frontend/src/practice/youtube-source.ts) | Audio, pista incluida en el archivo y YouTube. |
| [SyncEditor.vue](../frontend/src/components/SyncEditor.vue) | Marcar, corregir, escuchar y confirmar. |
| [tap-sync.ts](../frontend/src/practice/tap-sync.ts), [tap-source.ts](../frontend/src/practice/tap-source.ts) y [TapSync.vue](../frontend/src/components/TapSync.vue) | Marcas a partir de pulsos, batería o notas tapeados en algunas secciones. |

**Decisiones** · El clic exige dos marcas o más. La sincronía simple mueve el cursor, pero no da clic. Las marcas avanzadas guardadas antes de esta fase se conservan y hay que confirmarlas una vez.

**Con el reproductor real** · Vídeo público `M7lc1UVf-VE`, que no tiene pulsos con los que comparar. Reproduce, cambia de velocidad, pausa, salta y se detiene al salir. La posición proyectada varió entre 9 y 16 ms en 4 s mientras el vídeo avanzaba. Es estabilidad, no el desfase que pide N12.

**Con un reproductor simulado** · CA-R54, CA-R55, la parte de CA-R56 sin avisos ni micrófono, y CA-N13. Los tiempos del vídeo son conocidos, así que comprueba la lógica y no la precisión de YouTube.

**Defectos corregidos** · Las marcas dentro de un compás perdían su posición. El vídeo seguía sonando al cambiar de fuente. Una velocidad rechazada se mostraba como aceptada. El fin del vídeo ignoraba el bucle. Sin conexión con YouTube la página esperaba sin fin. Al pulsar Play muy pronto, la carga del banco de sonidos pausaba la grabación y YouTube respondía con un error de vídeo no válido.

**Pendiente de aceptación** · CA-R54, CA-R55 y CA-N12 con un vídeo V propio y una referencia externa. Firefox y WebKit.

## Fase 5 · Implementación y validación

La fase se aplica a la biblioteca del navegador. La del servidor, que se retira en la fase 5 bis, conserva su pantalla y solo gana la búsqueda sin acentos.

| Archivo | Función |
|---|---|
| [catalog.ts](../frontend/src/library/catalog.ts) | Búsqueda, filtros, afinaciones y orden, sin dependencias. Pruebas en [catalog_test.ts](../test/catalog_test.ts). |
| [store.ts](../frontend/src/library/store.ts) | IndexedDB versión 2, con listas y papelera. Cada cambio se guarda entero o no se guarda. |
| [Library.vue](../frontend/src/pages/Library.vue) | Vistas de la biblioteca, artista, listas y papelera. |
| [shell.ts](../frontend/src/library/shell.ts) y [sw.js](../frontend/public/sw.js) | Reapertura de la biblioteca sin red. |

**Decisiones** · El nivel es manual y por pista (Q03). Un arreglo está una sola vez en cada lista, y quitar la estrella no lo saca de ellas (Q04). Al restaurar un arreglo de la papelera vuelve a su sitio en las listas. Pistas, niveles y nombre de arreglo viajan en el GPC y con la cuenta. Las listas y la papelera se quedan en el navegador.

**Canciones anteriores** · No tienen pistas indexadas. La biblioteca lo avisa y las lee al pulsar un botón, para no cargar el motor musical al abrirse.

**Pruebas** · [catalog.spec.ts](../frontend/e2e/catalog.spec.ts) ejecuta CA-R01 a CA-R06, CA-N05 y CA-N15 en Chromium. [library.spec.ts](../frontend/e2e/library.spec.ts) comprueba listas y papelera con una cuenta simulada.

**Pendiente** · Firefox y WebKit. Supabase real. El alta abre el reproductor hasta que exista el editor.

## Fase 6 · Implementación y validación

Avisos con texto, tono y voz, exportación a Guitar Pro y guía de rasgueo. Solo en la biblioteca del navegador.

| Archivo | Función |
|---|---|
| [cues.ts](../frontend/src/practice/cues.ts) y [cue-plan.ts](../frontend/src/practice/cue-plan.ts) | Modelo del aviso y cálculo de cuándo suena. |
| [cue-player.ts](../frontend/src/practice/cue-player.ts) y [cue-guide.ts](../frontend/src/practice/cue-guide.ts) | Programación con el reloj de audio, también con grabaciones y vídeo. |
| [voice.ts](../frontend/src/practice/voice.ts) y [voice-worker.ts](../frontend/src/practice/voice-worker.ts) | Voz Piper en un proceso aparte. |
| [cue-score.ts](../frontend/src/practice/cue-score.ts) | Escritura, lectura y comparación del .gp. |
| [strum.ts](../frontend/src/practice/strum.ts) y [strum-score.ts](../frontend/src/practice/strum-score.ts) | Golpes, patrones y digitación. |

**Voz elegida** · Piper con `onnxruntime-web` y `@piper-plus/g2p`, ambos con licencia MIT. Voces `es_ES-davefx-medium` (datos CC0) y `es_MX-ald-medium` (Unlicense), de 63 MB cada una. No se usa eSpeak NG, que es GPL.

**Con la voz real en Chromium** · 7,5 s hasta tener las dos primeras frases, con la descarga incluida. Una frase nueva tardó 0,35 s. Sin red, ambas sonaron 1 s antes de su destino. Los navegadores de las pruebas automáticas usan una voz simulada.

**Medido con reloj real** · Un clip de 0,7 s dos negras antes del compás 5 empieza 1000 ms antes al 100 % y 1333 ms antes al 75 %.

**Decisiones** · En grabaciones y vídeo, la voz y el tono exigen marcas confirmadas, como el metrónomo. Sin ellas el aviso solo se ve. En el primer inicio sin margen, un aviso con antelación también se ve sin sonar. La digitación que sale solo del nombre se identifica como posición habitual.

**Clics antes del cambio** · Cada aviso puede contar los pulsos anteriores a su destino. Uno nuevo cuenta un compás, hasta cuatro pulsos, y dice la frase dos pulsos antes. El último clic es más agudo y largo. Usan el volumen de la guía y no se suman a la cuenta de entrada. Los avisos hablados que ya existían reciben cuatro clics.

**Panel de cues** · A la vista quedan el texto, el compás, los clics y la voz. Lo demás está en «More options». Los avisos se ven sobre la tablatura desde el principio.

**Defecto corregido** · El volumen maestro viajaba dentro del GPC. Ahora se queda en el dispositivo.

**Pruebas** · [cues.spec.ts](../frontend/e2e/cues.spec.ts) y [strum.spec.ts](../frontend/e2e/strum.spec.ts) en Chromium, y `cue-player_test.ts`, `cue-score_test.ts`, `gpc_test.ts`, `strum_test.ts` y `voice-text_test.ts` en `test`. CA-N15 sigue en unos 144 KiB.

**Guitar Pro** · El músico confirmó el 26 de diciembre de 2026 que los .gp exportados de la obra A se ven bien.

**Pérdidas al exportar a .gp** · Se probó un archivo real de 82 compases y cinco pistas, guardado con Guitar Pro 8.1.3. Se conservan las notas, el tempo, los compases, las secciones, la letra y los nueve avisos. Los sonidos de Guitar Pro pasan a MIDI genérico, la mezcla vuelve a valores estándar y desaparecen los estilos y las vistas. El informe no lo avisa, porque compara solo lo que lee alphaTab. Se corrige en la [fase 6 ter](09-plan-fases.md#fase-6-ter).

**Pendiente de aceptación** · CA-R61, CA-R62 y CA-R73, en la fase 6 ter. CA-R58 con cues sonando. Firefox y WebKit.

## Fase 7 · Implementación y validación

La app escucha el instrumento y dice, nota a nota, si llegó a tiempo y afinada. Solo en la biblioteca del navegador.

| Archivo | Función |
|---|---|
| [listen-detect.ts](../frontend/src/practice/listen-detect.ts) y [listen-flux.ts](../frontend/src/practice/listen-flux.ts) | Ataque y altura, sin saber qué nota se espera. |
| [listen-capture.ts](../frontend/src/practice/listen-capture.ts) y [listen-delay.ts](../frontend/src/practice/listen-delay.ts) | Entrada en el reloj de audio común y retardo del equipo. |
| [music-clock.ts](../frontend/src/practice/music-clock.ts) | Posición, saltos y vueltas, compartidos con los cues. |
| [listen-targets.ts](../frontend/src/practice/listen-targets.ts) y [listen-match.ts](../frontend/src/practice/listen-match.ts) | Lo que pide la partitura y su comparación con lo tocado. |
| [listen-guide.ts](../frontend/src/practice/listen-guide.ts) y [listen-marks.ts](../frontend/src/practice/listen-marks.ts) | Unión de todo y marcas sobre la tablatura. |

**Decisiones** · Sin medir el retardo no se evalúa nada. Una guitarra por cable puede no oír los clics: se mide tocando 12 notas tras 4 clics de cuenta, con la mediana. Incluye la costumbre del músico de adelantarse o retrasarse, así que es menos exacta. Con notas simuladas de 15 ms de dispersión, el error es de 12 ms como máximo en el percentil 95. Si se oyen los clics, faltan notas o son muy desiguales, no da ningún valor y dice por qué. Con grabación o vídeo hacen falta marcas de sincronía confirmadas. Un hueco en la captura deja sus notas sin evaluar. Si la música arranca más tarde de lo previsto, cada ataque se compara con la hora prevista o la real, la que le favorezca. El resumen se borra al salir (Q30).

**Reloj** · La posición proyectada y el sonido del sintetizador difieren 6,2 ms en el percentil 95, en 82 notas. El límite era 15 ms. En el arranque la música puede sonar hasta unos 130 ms después de lo previsto, y se corrige con la primera lectura.

**Pruebas** · Deno para detección, objetivos, comparación y retardo. [playing.spec.ts](../frontend/e2e/playing.spec.ts) usa en Chromium un micrófono simulado cuyos ataques son conocidos: permiso denegado, desconexión, cambio de equipo, entrada, vueltas, pausa, altavoces y un vídeo simulado que arranca tarde y se detiene a mitad.

**Defectos corregidos** · Tras 30 s sin clics, Chromium paraba el reloj de audio y los avisos y clics siguientes salían desplazados. Afectaba a las fases 4 y 6. La posición de reposo del reproductor contaba como su arranque y desviaba la proyección del primer segundo.

**Pendiente de aceptación** · Guitarra y bajo reales, micrófono o interfaz y auriculares. CA-N09 con referencia externa. Firefox y WebKit.

## Cambios de ensayo pedidos el 26 de diciembre de 2026

El músico revisó un prototipo de la interfaz y cambió varias reglas de ensayo. Afectan a código que ya estaba aceptado: R13, R14, R16, R58 y R69. El mismo día se aplicaron en la [fase 6 quater](09-plan-fases.md#fase-6-quater) y se repitieron sus casos en Chromium. Quedan parciales R68, que depende de la vista multipista y del editor, y R74, a falta de medir la precisión del cursor. Firefox y WebKit no se han probado.

## Resumen

| Prioridad | ✅ Hecho | 🟡 Parcial | ❌ Falta | ⚪ Sin medir |
|---|---|---|---|---|
| Imprescindible | 24 | 21 | 19 | 2 |
| Deseable | 5 | 10 | 7 | 0 |
| Futuro | 0 | 0 | 5 | 0 |
| **Total** | 29 | 31 | 31 | 2 |

El fork es un **reproductor** de tablaturas: importa, dibuja, suena, sincroniza con audio o YouTube y avisa durante el ensayo. Faltan por completo el **editor**, las versiones y la **práctica con micrófono**.

## Defectos corregidos de la base

Corregidos en la fase 0, cada uno con su prueba.

| ID | Defecto | Prueba | Requisito |
|---|---|---|---|
| B1 | Con audio o vídeo, la cuenta usaba 120 BPM si el compás de inicio no contenía un cambio de tempo. En 6/8 contaba seis negras. | [count-in_test.ts](../test/count-in_test.ts), [practice_test.ts](../test/practice_test.ts) | R14 |
| B2 | Reanudar una pausa repetía la cuenta. | [practice_test.ts](../test/practice_test.ts), [practice.spec.ts](../frontend/e2e/practice.spec.ts) | R14 |
| B3 | El volumen de pista volvía a mostrar 100 al reabrir la lista. | [practice.spec.ts](../frontend/e2e/practice.spec.ts) | R57 |
| B4 | Los atajos actuaban mientras se escribía en un campo del reproductor. | [practice_test.ts](../test/practice_test.ts), [practice.spec.ts](../frontend/e2e/practice.spec.ts) | N04 |

## Diferencias de planteamiento

La biblioteca local y la sincronización opcional ya están implementadas. El servidor heredado sigue disponible. Su retirada está pendiente en la [fase 5 bis](09-plan-fases.md#fase-5-bis). Las demás decisiones se recogen en [06](06-preguntas-abiertas.md#decisiones-que-abre-el-fork).

| Tema | Specs | Fork | Decisión |
|---|---|---|---|
| Plataforma | Web sin servidor, datos en el navegador | Servidor Deno con datos en disco y cuenta de usuario opcional, desactivada por defecto | Q39 · Web estática, IndexedDB y Supabase opcional |
| Tecnología | Svelte, Vite y TypeScript | Vue 3, Vite y Deno, con parte del código en JavaScript | Q32 · Vue 3 y Vite. Deno para desarrollo |
| Documento | Modelo musical propio y versionado | Archivo original más `config.json` | Q40 |
| Compartir | Sin publicación remota | Enlace público opcional por tablatura | Q41 |
| Idioma | Sin definir (specs en español) | Inglés, con vue-i18n apenas usado | Q42 |

## Mezcla dentro del sintetizador

alphaTab solo cambia en vivo el volumen y el silencio, de golpe y por canal MIDI, que comparten todas las pistas de batería. El panorama no lo ofrece. Por eso alphaTab arranca desde un worker propio.

| Archivo | Función |
|---|---|
| [mixer.ts](../frontend/src/practice/mixer.ts) | Reglas de la mezcla y guardado. Pruebas en [practice_test.ts](../test/practice_test.ts). |
| [track-bus.ts](../frontend/src/practice/track-bus.ts) | Ganancia y panorama por pista, con rampas. Pruebas en [track-bus_test.ts](../test/track-bus_test.ts) contra el sintetizador real, sin navegador. |
| [synth-worker.ts](../frontend/src/practice/synth-worker.ts) y [synth.ts](../frontend/src/practice/synth.ts) | Worker y mensajes desde la página. |

**Al actualizar alphaTab** hay que pasar `track-bus_test.ts`: usa partes internas de la versión 1.8.4.

## Funciones del fork que las specs no recogían

- Separación de bajo, batería y guitarra por IA en el servidor, y mezcla sin uno de ellos.
- Pista de acompañamiento incluida en el archivo de Guitar Pro.
- Enlaces públicos, con pista y audio elegidos en la dirección.
- Control remoto de reproducción por Socket.IO, con adaptador para MPC-HC.
- Colores por cuerda, cuatro tipos de cursor, vista horizontal, tonalidad e instrumento preferido.
- Bloqueo de suspensión de pantalla durante la reproducción.
- Distribución como imagen Docker y ejecutable de Windows. Modo demostración.

## Detalle por requisito

### Biblioteca y lectura

| ID | Estado | Lo que hay en el fork | Lo que falta |
|---|---|---|---|
| R01 | ✅ Hecho | Búsqueda por título, artista, arreglo y carpeta sin distinguir mayúsculas ni acentos. Cada fila muestra arreglo, tipo e instrumentos en una línea, y se abre al pulsarla. CA-R01 aprobado el 26-12-2026. | — |
| R02 | ✅ Hecho | Instrumento, afinación y nivel sobre la misma pista, con el nivel desconocido aparte. Limpiar filtros, vacío con alta y recuperación de consulta y posición al volver. El nivel se asigna por pista en la ficha. CA-R02 aprobado el 26-12-2026. | — |
| R03 | ✅ Hecho | Página de artista, afinación personalizada de 4 a 8 cuerdas con el orden indicado y acceso directo a cada pista que coincide. CA-R03 aprobado el 26-12-2026. | — |
| R04 | ✅ Hecho | Vistas de recientes, favoritos y creaciones propias, con búsqueda y orden por carpeta, título, artista, incorporación o apertura. CA-R04 aprobado el 26-12-2026. | — |
| R05 | ✅ Hecho | Crear, renombrar, ordenar y borrar listas. Añadir, mover y retirar referencias sin repetirlas. Un fallo no cambia nada y nombra lista y arreglo. CA-R05 aprobado el 26-12-2026. | Las listas no se sincronizan entre equipos ni viajan en el GPC. |
| R06 | ✅ Hecho | Alta con título, artista, arreglo, métrica, tempo y primera pista. Copia independiente. Papelera con recuperación, que avisa de las listas afectadas. CA-R06 aprobado el 26-12-2026. | Abrir en escritura cuando exista el editor (fase 9). |
| R07 | ✅ Hecho | alphaTab dibuja la tablatura del archivo con ritmo, técnicas, secciones y cambios de compás. Cada sistema empieza con la nota de cada cuerda. [string-names.ts](../frontend/src/practice/string-names.ts). | Validar con la obra M, en especial cejilla y legibilidad. |
| R08 | 🟡 Parcial | Tablatura, partitura, ambas u horizontal, desde Ajustes. Batería en partitura. | Cambio desde el reproductor sin perder la posición. Leyenda de batería. |
| R09 | 🟡 Parcial | Cifrado y letra incluidos en el archivo. La letra de la voz se ve también al leer otra pista. [lyrics.ts](../frontend/src/practice/lyrics.ts). | Hoja de solo acordes, diagramas propios y simplificación. |
| R10 | ❌ Falta | — | Inferir acordes en posiciones sin cifrado y gestionar las propuestas. |

### Transporte y ensayo

| ID | Estado | Lo que hay en el fork | Lo que falta |
|---|---|---|---|
| R11 | ✅ Hecho | Clic sitúa, doble clic inicia. Salto por compás y sección, reanudar, volver al comienzo y parada al final. Al abrir una canción, el cursor y la página van a la última posición, que se guarda en este navegador. CA-R11 aprobado el 26-12-2026. | — |
| R12 | ✅ Hecho | El desplazamiento manual detiene el seguimiento sin cortar el sonido y un botón vuelve al pulso actual. CA-R12 aprobado el 26-12-2026. | — |
| R13 | ✅ Hecho | Selección entre dos notas con arrastre, tiradores, Mayús + flechas y Mayús + clic. El botón muestra ambos extremos y recupera el último bucle si el cursor está dentro. Se guarda con la canción. Salir del bucle no salta de posición. CA-R13 aprobado el 26-12-2026 con las reglas nuevas. | Las repeticiones escritas dentro del bucle suenan como están escritas (R33). |
| R14 | ✅ Hecho | 0–8 compases, contar o no en cada vuelta, contador visible y cancelación, con todas las fuentes. Usa el sonido y el volumen del metrónomo. Retroceso mientras suena vuelve a contar. Las opciones anteriores de clics por compás se ignoran al abrir. CA-R14 y el caso de 75 % con cuenta por vuelta aprobados el 26-12-2026 con las reglas nuevas. También con audio y con un reproductor de vídeo simulado. | Confirmar la cuenta de 6/8, 9/8 y 12/8, en negras con puntillo (Q07). El metrónomo de la síntesis da corcheas en esos compases. |
| R15 | ✅ Hecho | Metrónomo con síntesis, audio y vídeo, con acento en el primer pulso. Con grabación necesita al menos dos marcas confirmadas y, si no, dice qué falta. CA-R15 aprobado el 26-12-2026 con audio: cuatro clics a 500 ms en 4 y tres a 667 ms en 5. | Medir los clics con el sintetizador. |
| R16 | ✅ Hecho | BPM y porcentaje escritos en la barra, pasos de un BPM, saltos de 50 a 100 % y restablecer, guardado por tablatura. Un valor fuera de rango no se aplica. CA-R16 aprobado el 26-12-2026 con las reglas nuevas. | La altura la conserva el sintetizador de alphaTab. No se ha medido el sonido. |
| R17 | 🟡 Parcial | Transpone la escucha hasta 12 semitonos, sin cambiar la escritura ni la batería. Solo con síntesis. | Transponer la presentación y comprobar digitaciones. |
| R18 | ✅ Hecho | Cambio de pista en marcha sin recargar, también con batería. Volumen, varios solos y silencio por pista, volumen y silencio generales y restablecer mezcla. Cada fila dice por qué no se oye y si tiene notas en ese momento. Las pistas no seleccionadas suenan al 40 % de su nivel, sin cambiar el volumen guardado; se quita con «Lower the others». CA-R18 aprobado el 26-12-2026. | — |
| R19 | 🟡 Parcial | Interruptor «Multipista» en el panel de pistas. Varias pistas alineadas con un solo cursor, con la mezcla aparte. | Ejecutar CA-R19 completo con la obra M. |
| R20 | ❌ Falta | — | Todo. |
| R21 | ❌ Falta | — | Todo. |
| R22 | 🟡 Parcial | Tema de partitura, escala, cursor, desplazamiento, barra autoocultable, compases por línea y compensación de latencia. Copia opcional en el servidor, salvo la latencia, que es de cada navegador. | Silencios agrupados y dinámica. Distinguir la latencia por salida de audio. |
| R23 | ❌ Falta | — | Todo. |

### Escritura, forma y versiones

| ID | Estado | Lo que hay en el fork | Lo que falta |
|---|---|---|---|
| R24 | 🟡 Parcial | Añadir pista de cuerdas con plantillas (guitarra, drop D, 7 cuerdas, bajo de 4 y 5, ukelele), cambiar nombre, sonido MIDI, afinación y cejilla, duplicar y borrar con deshacer; se rechaza quitar cuerdas con notas ([score-form.ts](../frontend/src/writing/score-form.ts)). | Preescuchar la pista, pistas de batería y teclado. |
| R25 | ❌ Falta | — | Todo. |
| R26 | 🟡 Parcial | Escritura en `/tab/:id/write`, modo de la vista de ensayo con su barra inferior, acordes, mezclador y sintetizador; aparte del editor .gpc. Traste de una o dos cifras, acordes, cuerda conservando altura o traste, traste y octava, mover en el tiempo, borrar y transponer; cada nota suena al escribirla ([ScoreWriter.vue](../frontend/src/components/ScoreWriter.vue)). | Arrastrar notas con Alt. |
| R27 | 🟡 Parcial | Insertar, borrar, cortar, copiar, pegar, pegar abriendo hueco, pegar solo ritmo y clonar pulsos; figuras de 1/1 a 1/64, puntillos, silencio, grupos de 2 a 9 y ligadura de nota o de pulso. | Pegar abriendo hueco crea compases nuevos cuando no caben. |
| R28 | 🟡 Parcial | Déficit y exceso por voz y compás, completar con silencios y anacrusa. El borrador incompleto se guarda. | Revisar la selección desde el aviso. |
| R29 | 🟡 Parcial | Cuatro voces por pista, grupos de 2 a 9, calderón y apoyaturas antes o sobre el pulso. | Mover notas entre voces. |
| R30 | 🟡 Parcial | Escritura de nota muerta y fantasma, H/P, deslizamientos (ligado, con ataque, de entrada y salida), bend con forma y amplitud, vibrato leve y amplio, P.M., let ring, acentos, staccato y armónicos ([score-effects.ts](../frontend/src/writing/score-effects.ts)). | Tabla de qué técnicas suenan. |
| R31 | 🟡 Parcial | Trino, trémolo de púa, palanca, wah, púa arriba o abajo, rasgueos, arpegios, rasgueado, tapping, slap, pop, golpes, dinámicas y crescendo. Acordes con nombre, detección desde las notas, digitaciones alternativas con diagrama; diagramas de escala como texto del pulso; letra de la pista y anotaciones ([chords.ts](../frontend/src/writing/chords.ts)). | Cambios de instrumento por posición, partitura y batería. |
| R32 | 🟡 Parcial | Insertar, borrar, cortar, copiar, pegar y duplicar compases en todas las pistas; duplicar en la pista actual; métrica hasta el siguiente cambio, tempo, secciones, doble barra, repeticiones y finales alternativos; corregir la duración del compás. | Mover compases y aplicar a compases coincidentes (Ctrl+E). |
| R33 | 🟡 Parcial | alphaTab interpreta repeticiones y casillas del archivo. | Mostrar el recorrido y detectar rutas sin salida. |
| R34 | ❌ Falta | — | Todo. |
| R35 | 🟡 Parcial | Deshacer y rehacer operaciones completas con su selección ([history.ts](../frontend/src/writing/history.ts)), preescucha con Espacio y descarte con confirmación. | El historial no sobrevive a recargar la página. |
| R36 | 🟡 Parcial | Autoguardado del borrador en el navegador por archivo base, estados pendiente, guardado y fallo, reintento y copia .gp, borradores de otra base abiertos aparte ([drafts.ts](../frontend/src/writing/drafts.ts)). | Borrador en la nube. Usarlo como partitura reescribe el .gp con alphaTab (R73). |
| R37 | 🟡 Partial | The file history of R71 (31-12-2026): earlier states of the score are listed, noted, listened to and restored, in the browser and in the cloud. | Versions of a song (phase 11). |
| R38 | ❌ Falta | — | Todo. |
| R71 | 🟡 Partial | Phase 6 bis applied on 31-12-2026 (branch `phase-6-bis-file-history`). Every change of the score adds an entry to an append-only history, with the cues, patterns and mix that depended on it ([history.ts](../src/data/history.ts), [score-history.ts](../src/features/library/score-history.ts)). IndexedDB v3 keeps it in `history` and `historyFiles`, and a library of v2 gets its first entry the first time it needs one. The **File history** dialog, opened from the song header and from Tab file, lists the states with Listen (read-only route `/tab/:id/history/:entry`), Download, Restore, notes and Remove file. After replacing a score the player offers **Undo**. The cloud has `song_history` and `songs.entry` ([0002_song_history.sql](../supabase/migrations/0002_song_history.sql)); the sync never removes a file that the history cites. Tested: rules in [history_test.ts](../tests/unit/history_test.ts); the SQL on PGlite, CA-R71.8, in [supabase-history_test.ts](../tests/unit/supabase-history_test.ts); CA-R71.1, CA-R71.3 (same file) and part of CA-R71.5 (one change without network) in Chromium, with a simulated cloud shared by two profiles, in [history.spec.ts](../tests/e2e/history.spec.ts). | Browser tests of CA-R71.2 (cue and pattern back after a restore), CA-R71.4 (no space), CA-R71.6 (two branches), CA-R71.7, CA-R71.9 and CA-R71.10. A real, disposable Supabase project: until migration 0002 runs there, R71 is not closed in the cloud. Firefox and WebKit. |
| R72 | 🟡 Parcial | Apartado **Local Storage** en Ajustes, solo en la biblioteca del navegador: tamaño de la biblioteca, y vaciado de papelera, voces descargadas y avisos hablados. [StorageSettings.vue](../frontend/src/components/StorageSettings.vue). CA-R72 probado en Chromium el 26-12-2026, sin la parte del histórico. On 31-12-2026 it gained a **File history** row per song, with its size and a link to review it, and emptying the trash says how many states are lost, also in the cloud. | A browser test of the history rows. |

### Grabaciones e intercambio

| ID | Estado | Lo que hay en el fork | Lo que falta |
|---|---|---|---|
| R39 | ✅ Hecho | Audio propio (mp3, ogg, flac, m4a) con editor de marcas, escucha previa y confirmación. Si cambia la estructura, señala el compás y detiene el clic. Sin el archivo conserva la partitura y ofrece síntesis. CA-R39 aprobado el 26-12-2026. | — |
| R40 | ❌ Falta | — | Todo. |
| R41 | 🟡 Parcial | Importa gp, gpx, gp3, gp4, gp5, musicxml y capx, varios a la vez. Sustituye conservando el archivo previo. | Vista previa de pistas y pérdidas, confirmación al sustituir y matriz de versiones verificadas. |
| R42 | ❌ Falta | — | Todo. |
| R43 | ❌ Falta | — | Todo. |

### Práctica guiada y sincronización

| ID | Estado | Lo que hay en el fork | Lo que falta |
|---|---|---|---|
| R44 | 🟡 Parcial | Entrada, canal, nivel, silencio y saturación, con activación explícita. La app mide el retardo oyendo sus propios clics o, si la entrada no los oye, con el músico tocando una cuerda con cada uno. Lo guarda por pareja de entrada y salida, en este dispositivo. [PlayingPanel.vue](../frontend/src/components/PlayingPanel.vue). CA-R44 aprobado el 27-12-2026 con un micrófono simulado. | Repetirlo con un micrófono o interfaz reales. |
| R45 | ✅ Hecho | Objetivos de cada pasada y vuelta con afinación, cejilla, transposición y swing, contrastados con el MIDI que genera alphaTab. La entrada no se evalúa. [listen-targets.ts](../frontend/src/practice/listen-targets.ts). CA-R45 aprobado el 27-12-2026. | — |
| R46 | ❌ Falta | La separación de pistas por IA puede aportar partes aisladas. | Todo el análisis y la correspondencia. |
| R47 | 🟡 Parcial | Compara con la partitura. | La grabación como guía, fase 8. |
| R48 | 🟡 Parcial | Marca bajo cada nota, con ritmo y altura por separado y en palabras. Márgenes editables, de ±40 ms y ±25 cents al empezar. [listen-match.ts](../frontend/src/practice/listen-match.ts). CA-R48 aprobado el 27-12-2026 con sonido sintético. Bends y vibratos: la entrada guarda sus últimos 12 s y, al acabar la nota, el analizador de las grabaciones dice si duró lo escrito, si el bend llegó a su altura y a su tiempo y si hubo vibrato ([listen-technique.ts](../frontend/src/practice/listen-technique.ts)). Se analiza entre ataques para no retrasar las marcas (N09 p95 42 ms). Margen de tiempo limitado al 25 % del intervalo. Ficha al pasar sobre cada marca ([listen-card.ts](../frontend/src/practice/listen-card.ts)). | Probar con guitarra y bajo reales. |
| R49 | ✅ Hecho | Acordes, notas muertas y percusión: solo ritmo. Bends, slides, armónicos y notas que suenan sobre otras: solo ritmo. Ligados y notas de adorno: sin evaluar. Con altavoces, lo que coincide con lo que toca la app queda sin evaluar. CA-R49 aprobado el 27-12-2026. | Con una grabación por los altavoces no se evalúa nada, porque puede sonar cualquier nota. Hacen falta auriculares. |
| R50 | 🟡 Parcial | Resumen por vuelta con cobertura, medianas, omisiones y extras. Lo de cada compás se ve sobre la tab, sin repetirlo en una lista (29-12-2026). En memoria. [LapSummary.vue](../frontend/src/components/LapSummary.vue). Cuentas de CA-R50 comprobadas el 27-12-2026. | Comparar vueltas con el mismo ámbito y guía, fase 8. |
| R51 | ✅ Hecho | Panel de cues con edición, duplicado, escucha previa y deshacer. Marcas sobre la tablatura y banda opcional. [CuePanel.vue](../frontend/src/components/CuePanel.vue). | — |
| R52 | ✅ Hecho | Antelación en pulsos, compases o segundos, pasadas y vueltas. Pausar, saltar o cambiar de velocidad cancela lo pendiente. Si los compases cambian al sustituir el archivo, el aviso queda pendiente. [cue-player.ts](../frontend/src/practice/cue-player.ts). | — |
| R53 | 🟡 Parcial | Lee los textos con `[cue]` de la partitura abierta o de otro archivo, a elegir y sin duplicar. | Convertir secciones y textos ordinarios, fase 13. |
| R54 | 🟡 Parcial | Varios vídeos por tablatura, reproductor oficial, marcas sobre la marcha, tramos de tempo variable y rechazo de tiempos no crecientes. Las marcas valen solo para el recorrido con el que se confirmaron. CA-R54 pasa con un reproductor simulado. En el editor, dos tomas tapeadas alinean la canción entera. | Tap sync con un vídeo real y tapeado por una persona. CA-R54 con el vídeo V real. Guardar por versión, cuando existan. |
| R55 | 🟡 Parcial | Clic propio alineado con la posición y la velocidad reales. Se detiene en pausas, esperas y saltos y vuelve al alinearse. Muestra la velocidad que tiene el vídeo y explica bloqueo de inicio, vídeo no insertable y falta de conexión. CA-R55 pasa con un reproductor simulado. | CA-R55 con el vídeo V real. |
| R56 | 🟡 Parcial | Entrada, vueltas y A–B con audio o vídeo. Antes de contar comprueba que la grabación está en su sitio, y avisa si arranca tarde. La escucha descarta lo pendiente al pausar, saltar o esperar al vídeo, y no evalúa la entrada. Un aviso previo a A suena durante la cuenta o al final de la vuelta anterior. | CA-R56 completo con cues y micrófono a la vez, fase 8. |

### Mezcla y portabilidad

| ID | Estado | Lo que hay en el fork | Lo que falta |
|---|---|---|---|
| R57 | ✅ Hecho | De 0 a 100 % con deslizador, teclado o número. Rampas de 10 ms. Se guarda por arreglo y se restablece por fila o entero. CA-R57 aprobado el 26-12-2026: nivel, orden y reapertura en el navegador, y chasquidos medidos en la salida del sintetizador. | Escucha con auriculares (Q31). |
| R58 | ✅ Hecho | Niveles de pista, volumen general de instrumentos, guía de cues, metrónomo y cuenta por arreglo, y maestro por dispositivo. Silenciar una pista o aplicar solo no afecta a la guía. Con audio solo actúan el maestro y los auxiliares. YouTube conserva el volumen de su reproductor y solo se silencia. Los instrumentos empiezan en 50, que es el nivel de la partitura, y suben hasta el doble. Los picos se suavizan si alguno pasa de 50. Medido 0,40 con pista a la mitad y maestro al 80 %. | Medir la salida con cues sonando. |
| R59 | 🟡 Parcial | GPC v1 con partitura, audio, ajustes, mezcla, cues, clips y patrones. | Versiones, borrador y excluir grabaciones, fase 11. |
| R60 | ✅ Hecho | Todos los atributos y clips viajan en el GPC. Comprobado en otro navegador. | — |
| R61 | 🟡 Parcial | Exporta los avisos en una pista de guía sin sonido o junto a su parte. Relee la salida y la compara con el original. [cue-score.ts](../frontend/src/practice/cue-score.ts). | Conservar sonidos, mezcla y estilos (R73) y anotar la versión exacta de Guitar Pro, fase 6 ter. |
| R62 | 🟡 Parcial | Antes de guardar cuenta los avisos exactos, aproximados y excluidos, y las diferencias musicales. [ExportDialog.vue](../frontend/src/components/ExportDialog.vue). | Avisar de las pérdidas que alphaTab no ve, fase 6 ter. |
| R73 | ❌ Falta | La exportación genera un .gp nuevo con alphaTab. | Escribir los avisos dentro de una copia del original, fase 6 ter. |
| R63 | 🟡 Parcial | Piper en el navegador, dos voces en español y clips propios. Si la voz no cabe o falta, suena el tono si está activado, o solo se ve el texto. | Voces en otros idiomas. |
| R64 | ✅ Hecho | De −100 a +100 en marcha, con rampa, teclado y botón de centrar. Sustituye al panorama escrito en el archivo. CA-R64 aprobado el 26-12-2026: 1/0, 0,707/0,707 y 0/1 medidos en la salida del sintetizador, sin cortar notas ni el bucle. | Escucha con auriculares, altavoces y salida mono (Q38). |
| R65 | ✅ Hecho | Se guarda por arreglo y pista, y se restaura aunque el archivo se sustituya con otro orden de pistas. Se exporta e importa como `.mezcla.json` y viaja en el GPC. La versión 1 abre centrada. | — |

### Calidad de lectura e instrumentos

| ID | Estado | Lo que hay en el fork | Lo que falta |
|---|---|---|---|
| R66 | 🟡 Parcial | Síntesis de alphaTab con el banco SONiVOX incluido (`sonivox.sf2`). Sus guitarras y bajos son bucles de unos pocos milisegundos a 11–22 kHz, así que los programas 24–37 los toca un modelo de cuerda pulsada ([string-model.ts](../frontend/src/practice/string-model.ts)) que sigue la altura, los estiramientos, los ligados y la duración que da alphaTab, con apagado de palma, notas muertas, armónicos y ligados de la partitura ([articulations.ts](../frontend/src/practice/articulations.ts)). Cada pista pasa por su caja, amplificador y altavoz o línea directa ([string-rig.ts](../frontend/src/practice/string-rig.ts)), y todas por una sala, un compresor suave y un limitador sin retardo ([room.ts](../frontend/src/practice/room.ts)); el metrónomo queda fuera. Afinación medida a menos de 1,5 cents. Cinco pistas cuestan un 3 % del tiempo real en un i5-8600K, frente al 0,5 % de antes. `extra/render-synth.ts` lo escribe en WAV. | Preparación sin red, aviso de ausencia y panorama. El piano, los órganos y la batería siguen con SONiVOX. |
| R67 | 🟡 Parcial | Usa los programas del archivo y muestra el instrumento si la pista no tiene nombre. | Catálogo, preescucha, asignación y sustituciones. |
| R68 | 🟡 Parcial | Partitura a lo ancho. Barra de 121 píxeles, o 85 reducida, con todos los controles, la flecha ▲ de los ajustes encima de cada uno, valores que se escriben, tira de posición y secciones, y paneles sobre su botón. Esquina común para vídeo y rasgueo, barra superior y Ajustes. En pantallas estrechas, el resto de controles se abre con un botón. [RehearsalBar.vue](../frontend/src/ui/rehearsal/RehearsalBar.vue). Velocidad, Interruptores, Esquina y Ajustes comprobados el 26-12-2026 en Chromium. | CA-R68 con dos pistas a la vez (R19) y en edición, que aún no existen. |
| R69 | ✅ Hecho | Guía compacta en una esquina, que se puede cambiar de lado, con golpes por pista y compás, cursor, procedencia y digitación escrita o de la tablatura. [StrumGuide.vue](../frontend/src/components/StrumGuide.vue). CA-R69 aprobado el 26-12-2026. | Propone posiciones por el nombre solo en guitarras de seis cuerdas con los intervalos normales. [chord-shapes.ts](../frontend/src/practice/chord-shapes.ts). En los arpegios muestra cada nota como un golpe. |
| R70 | ✅ Hecho | Patrones vacíos, desde los pulsos o desde Guitar Pro, asignables a varios compases. Viajan en el GPC. [StrumEditor.vue](../frontend/src/components/StrumEditor.vue). | — |
| R74 | 🟡 Parcial | Barra translúcida con borde que cubre la nota y avanza sin saltos, siempre animada, en la tablatura. En la guía de rasgueo es una línea vertical que pasa de un compás a otro sin pararse. Comprobado a 50 % con un bucle a mitad de compás y en pausa. [beat-cursor.ts](../frontend/src/practice/beat-cursor.ts). | Medir la coincidencia con cada ataque dentro del margen de N03. |
| R75 | ✅ Hecho | Pasar el ratón por el nombre de un acorde muestra su digitación al lado, y pulsarlo la deja fija, con la procedencia, sin mover ni detener el sonido. También con teclado. CA-R75 aprobado el 26-12-2026. [chord-marks.ts](../frontend/src/practice/chord-marks.ts). | Usa posiciones internas de alphaTab, que pueden cambiar al actualizarlo. |
| R76 | ✅ Hecho | Compara la armonía del sonido con la de la partitura, sin modelos ni servidor. Rust en WASM, 31 KB. [auto-sync.ts](../frontend/src/practice/auto-sync.ts), [listener.ts](../frontend/src/practice/listener.ts), [sync.rs](../pitch-analyzer/src/sync.rs). CA-R76 aprobado el 27-12-2026 con un reproductor simulado y captura real de la pestaña. Con «Echoes» desde archivo, sin claqueta: mediana de 18 ms y máximo de 200 ms frente a escucharla entera. El 27-12-2026: pasos con barra y reloj que sigue al vídeo, vídeo bloqueado mientras suena y lo oído guardado en el navegador ([heard-cache.ts](../frontend/src/practice/heard-cache.ts)); la segunda escucha no reproduce nada. | Probar con YouTube real. Solo en la biblioteca del navegador se guardan también las medidas de R77. |
| R77 | ✅ Hecho | V2. Seguimiento por frases, selección de toda la pista o un fragmento, duraciones, solapes y pasadas en el GPC. [Comparación con cinco grabaciones](pitch-v2.md). Tras revisar la sincronización y los unísonos, 296 de las 322 notas originales tienen una curva aceptada (antes 234). En el nuevo mapa, 314 de 342 aceptadas, 9 inciertas y 19 sin medida. En Whole Lotta Love, 85 de las 108 aceptadas son compartidas. Pruebas de navegador con captura simulada y archivo, incluidos los dos bends de CA-R77. V1, commit `36f529d`. Medidas en el GPC y línea de altura en la esquina. [expression.ts](../frontend/src/practice/expression.ts), [PitchGuide.vue](../frontend/src/components/PitchGuide.vue). CA-R77 aprobado el 27-12-2026 con un reproductor simulado. Con «Comfortably Numb» salían 28 notas «distintas de la tablatura» y solo 38 de 116 medidas: un solo libre va por delante o por detrás del pulso más de lo que el analizador busca (0,12 s), y medía la nota de al lado. Ahora cada compás se busca hasta 0,84 s alrededor ([realign.ts](../frontend/src/practice/realign.ts)): en un solo sintético hasta 0,6 s tarde, de 28 a 9 notas mal señaladas. Se eligen las partes antes de medir, se usa el afinado de la sincronización si faltan notas lisas, no se cuentan como diferencias los saltos de legato ni el vibrato ausente en notas de menos de 0,35 s. La altura ya no la sigue el analizador en Rust (12 ms de autocorrelación, que perdía la nota si sonaba otra cosa), sino [pitch-track.ts](../frontend/src/practice/pitch-track.ts) y [pitch-measure.ts](../frontend/src/practice/pitch-measure.ts): 46 ms de espectro, suma de armónicos cerca de la nota escrita y la línea más probable por toda la nota. Con cinco canciones reales (mezcla completa, notas con técnica medidas, antes → ahora): «Comfortably Numb» 37 → 96 de 116, «Echoes» 16 → 21 de 21, «Whole Lotta Love» 62 → 92 de 113, «Californication» 3 → 8 de 8, «Heart-Shaped Box» 2 → 67 de 81. La línea tiembla entre un tercio y la mitad que antes, y cada punto es la mediana de 20 ms. La sincronización sigue en Rust. | Validar las medidas con anotaciones independientes. Comprobar por cuerda los unísonos de «Whole Lotta Love» y los tramos sin anclas. Repetir con «Comfortably Numb» en YouTube. Muchas notas salen «distintas de la tablatura» (57 de 96 en «Comfortably Numb»): en las que se han mirado es cierto (pre-bends, releases antes de tiempo), pero falta oírlas una a una. Un bend de tono y medio en menos de unos 50 ms no se ve. Si otras guitarras o el órgano tapan la nota, separar la pista (Demucs) antes de medir. Una nota cada vez: en acordes, o con otra guitarra igual de fuerte, puede seguir la que no es. |
| R78 | 🟡 Parcial | Modo Beginner del 31-12-2026: botón de la cabecera y tecla B, fondo Silk en oscuro y claro según el color de la partitura, letra en karaoke ([beginner-lyrics.ts](../src/features/beginner/beginner-lyrics.ts)), diapasón en canvas, acordes con patrón o de tres cuerdas o más, digitación con [ChordDiagram.vue](../src/features/player/components/ChordDiagram.vue) y marcas de Listen por la clave de cada ataque. [beginner-lane.ts](../src/features/beginner/beginner-lane.ts), [beginner-draw.ts](../src/features/beginner/beginner-draw.ts), [BeginnerView.vue](../src/features/beginner/components/BeginnerView.vue). Pruebas unitarias de lo que llega. | Probar en un móvil real. Reconocer acordes sin nombre en la partitura. Ajustar el zoom a mano. |

### No funcionales

| ID | Estado | Lo que hay en el fork | Lo que falta |
|---|---|---|---|
| N01 | 🟡 Parcial | Funciona con servidor en el propio equipo, sin internet salvo YouTube y la descarga del modelo de IA. | Reabrir la web estática y ensayar sin red con recursos preparados. Ver Q39. |
| N02 | ✅ Hecho | Escribe aparte y sustituye al terminar. Un `config.json` ilegible no se sobrescribe. CA-N02 aprobado el 26-12-2026 cortando el proceso, con error de disco y con archivo incompleto. | — |
| N03 | ⚪ Sin medir | Referencia de la cuenta: entre el primer clic y el inicio pasan 4,01 s de 4 previstos (tres medidas, 26-12-2026). Con cuenta en cada vuelta, cada vuelta de 8 s se alarga unos 0,1 s. | Medir cursor y ataque, y la deriva del bucle. |
| N04 | 🟡 Parcial | Atajos de transporte, bucle, cuenta, metrónomo y velocidad, con lista en Opciones. Los campos y los controles con foco reciben antes sus teclas. Solo y silencio enfocables. | Añadir ayuda por control, atajos de configuración y acceso a ▲. Verificar el recorrido por teclado, incluida la partitura. |
| N05 | ✅ Hecho | Índice preparado al abrir y 50 filas por tanda. CA-N05 aprobado el 26-12-2026 con 10 000 arreglos y 100 búsquedas en Chromium: percentil 95 de 82 ms en un Intel Core i5-8600K. | Acordar el equipo de referencia (Q14). |
| N06 | 🟡 Parcial | El archivo musical no se altera al ensayar. Los ajustes van aparte. | Aplicarlo al guardar ediciones, cuando existan. |
| N07 | 🟡 Parcial | Lista de extensiones y lectura previa en el navegador. | Verificar en el navegador los límites y la integridad de los archivos antes de retirar el servidor. |
| N08 | 🟡 Parcial | Estilos para móvil y escala de partitura. | Comprobar zoom del 200 % y ventana estrecha. |
| N09 | 🟡 Parcial | Dentro del navegador, percentil 95 de 42 ms hasta la marca del ataque y de entre 130 y 142 ms hasta la altura, en varias pasadas de 60 notas (Chromium, 27-12-2026). Con otra prueba a la vez, el ataque llegó a 81 ms: con el equipo cargado puede pasar de la meta. | Sumar el retardo real de la entrada y medir 200 ataques con una referencia externa (CA-N09). Registro grave en pantalla. |
| N10 | 🟡 Parcial | El sonido no sale de la página: ni red ni disco. Solo se guardan el retardo y los ajustes. La entrada se libera al detener, salir o desconectar. Comprobado el 27-12-2026 en Chromium. | Empezar sin red y mirar el indicador de uso con un micrófono real. |
| N11 | 🟡 Parcial | 200 ataques del sintetizador entre 82 y 440 Hz: 199 emparejados. Guitarra y bajo sintéticos: 100 de 100 cada uno, sin ataques de más. 100 negativos: ningún falso acierto (27-12-2026). | Instrumentos reales. La prueba admite grabaciones etiquetadas en `data/listen/`. |
| N12 | 🟡 Parcial | Suspende el clic si el error estimado supera 100 ms y registra cada tramo y su recuperación. En simulación, percentil 95 de 10 ms en 200 pulsos y recuperación tras un salto de 250 ms en menos de 1 s. | Medir con el vídeo V y una referencia externa. |
| N13 | ✅ Hecho | El sonido solo se analiza al pedirlo (R76, R77), y lo oído se guarda solo en el navegador desde el 27-12-2026. Reproductor oficial de 356 × 200, sin nada encima a 1280, 600 y 390 píxeles de ancho. Se detiene al cambiar de fuente. Sin conexión, el resto del ensayo sigue. La separación por IA solo admite archivos subidos. Comprobado el 26-12-2026. | Repetir CA-N13 con cues y micrófono. |
| N14 | 🟡 Parcial | Uso en pestaña. La biblioteca se reabre sin red. Pruebas configuradas para Chromium, Firefox y WebKit. | Preparar el ensayo sin conexión, instalación y gestión de cuota. |
| N15 | ✅ Hecho | Cada página se carga aparte. CA-N15 aprobado el 26-12-2026: 139,6 KiB de JS y CSS con Brotli, sin motor musical, vídeo ni banco de sonidos, y reapertura sin red desde alojamiento estático. | Con Supabase configurado se añade su cliente, sin medir. |
| N16 | ⚪ Sin medir | — | Medir con 16 pistas y 500 compases. |
| N17 | 🟡 Parcial | Transporte, mapa de compases, velocidad, mezcla, atajos, clic y fuentes de audio y vídeo en `frontend/src/practice`, con pruebas sin navegador que citan su requisito. | Extender la relación entre pruebas y requisitos. `Tab.vue` sigue siendo grande. |
| N18 | ❌ Falta | — | Todo. |
| N19 | ✅ Hecho | Revisado el 31-12-2026: ningún código usa lo que oye Listen para cambiar velocidad, dificultad, partitura, desplazamiento o secciones, ni para arrancar. Colores de cuerda propios en [beginner-draw.ts](../src/features/beginner/beginner-draw.ts). | Prueba automática de CA-N19. Análisis de libertad de operación por un abogado antes de publicar. |

## Cómo mantener este documento

Al terminar un cambio, actualizar aquí la fila del requisito y la columna Fork de [03](03-requisitos.md). ✅ indica que el código cubre el requisito. Cuando se ejecute su caso CA, anotar en la fila la fecha y el resultado.

**Documento ausente.** Varias specs enlazan un plan técnico `07-stack-web.md` que no está en el repositorio. Si se recupera, adaptarlo a la base decidida en Q32 y Q39. La base elegida es Vue 3 con alojamiento estático y sincronización opcional.
