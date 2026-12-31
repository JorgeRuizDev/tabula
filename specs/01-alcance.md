# 01 · Alcance de la aplicación local de tablaturas

**Objetivo** · Encontrar un arreglo propio, entender qué toca cada instrumento, ensayar un fragmento a otra velocidad y corregirlo sin perder la versión de partida. La unidad que el músico abre para trabajar es un arreglo de una canción. El mismo tema puede tener una adaptación fácil, otra para bajo y una hoja de acordes.

**Estudio de escritorio del 21 de diciembre de 2026** · Interfaz en español de [Songsterr](https://www.songsterr.com/) y [demostración facilitada](https://www.songsterr.com/a/wsa/led-zeppelin-stairway-to-heaven-tab-s27t1/r11101011?demo=enabled). La demostración corresponde a una revisión concreta. No representa todas las canciones ni todas las combinaciones de instrumentos.

[Flujos](02-flujos.md) · [Requisitos](03-requisitos.md) · [Datos](04-datos.md) · [Pruebas](05-criterios-aceptacion.md) · [Decisiones pendientes](06-preguntas-abiertas.md) · [Plan técnico web y LLM](07-stack-web.md) · [Estado del fork](08-seguimiento.md) · [Plan por fases](09-plan-fases.md)

**Ampliación del 29 de diciembre de 2026** · [Editor de tablatura y atajos](02b-editor-y-atajos.md). Desarrolla F12–F17 y distingue el teclado propuesto para Learn MyTabs del catálogo de Songsterr. El [registro de fuentes](02b-editor-y-atajos.md#fuentes) separa los controles probados en Brave de las asignaciones leídas en el cliente web.

## Punto de partida · fork de It's MyTabs

El desarrollo parte de un fork de [It's MyTabs](https://github.com/louislam/its-mytabs) 1.8.0. Las specs describen el **producto objetivo**, no lo que ya existe.

| Área | En el fork | Por implementar |
|---|---|---|
| Biblioteca | Búsqueda simple, favoritos y recientes | Filtros, listas, arreglos y duplicado |
| Lectura | Tablatura y partitura con alphaTab | Varias pistas a la vez, secciones y hoja de acordes |
| Ensayo | Velocidad, bucle, entrada de un compás y metrónomo con síntesis | Entrada configurable, BPM visible, transposición y progreso |
| Sonido | SoundFont, volumen, solo y silencio por pista | Panorama, mezcla guardada y catálogo de instrumentos |
| Audio y vídeo | Archivos propios y YouTube con sincronía manual | Editor de anclajes y clic sobre audio o vídeo |
| Escritura y versiones | Nada. El archivo se edita fuera y se sustituye | Todo |
| Micrófono, cues y .gpc | Nada | Todo |

El estado por requisito, los defectos detectados y las diferencias de planteamiento están en [08](08-seguimiento.md).

## Cómo leer el estudio

| Marca | Significado y confianza |
|---|---|
| O | Observación de pantalla. Se vio un control o se ejecutó el paso indicado. Alta para ese estado visual. La presencia de un botón no acredita su resultado. |
| D | Descripción de la web o de su documentación oficial. Confirma la descripción publicada, sin prueba de ejecución. |
| H | Hipótesis funcional para explicar lo observado. No permite deducir la estructura interna. |
| P | Propuesta original para la aplicación local. Las prioridades, reglas y pruebas se refieren a esta propuesta. |
| ? | Dato sin verificar o decisión pendiente. Se registra con su impacto en el documento 06. |

Las claves O y D de abajo son referencias de este estudio y se reutilizan en los otros cinco documentos. Las únicas identificaciones de evidencia emitidas por REA son las indicadas al final. Cuando se cita una clave en una propuesta, indica su motivo, sin atribuir a la web la solución propuesta.

## Usuarios y resultados previstos · P

- **Intérprete que practica solo.** Quiere llegar a un pasaje sin recorrer toda la canción, oír la referencia, quitar su parte, preparar la entrada y repetir hasta dominarla.
- **Músico de conjunto.** Necesita elegir su pista, leer otras simultáneamente, distinguir arreglos y guardar una lista de ensayo.
- **Transcriptor o arreglista.** Necesita introducir ritmo y altura por separado, escuchar el borrador, detectar descuadres y recuperar versiones anteriores.

El primer recorrido completo debe funcionar sin red con material original o autorizado. Abarca crear o abrir, buscar, elegir pista, leer, reproducir, pausar, seleccionar un bucle, configurar entrada y metrónomo, editar notas y compases, guardar y reabrir. Se incluyen biblioteca, favoritos, listas y recuperación de errores. Las extensiones de notación, sincronización, intercambio y asistencia se priorizan en [03](03-requisitos.md).

## Primera experiencia musical utilizable · P

La referencia de lectura muestra sistemas de varios compases, figuras rítmicas, secciones, acordes, letra y técnicas de cuerda. La referencia de controles aportada por el usuario sitúa el instrumento, el transporte y las herramientas en una barra inferior. La tablatura ocupa todo el ancho de la pantalla. Una barra superior reúne los accesos a la biblioteca y los ajustes generales. La [distribución y los gestos de ensayo](02-flujos.md#barra-de-ensayo) son requisitos de producto.

La prioridad inmediata es poder abrir una obra multipista de Guitar Pro, leerla con notación musical de calidad y escuchar cada parte con su instrumento correspondiente mediante un banco SoundFont autorizado. Debe ser posible elegir pista, seleccionar un pasaje y practicar con el bucle, la velocidad, la cuenta, el metrónomo y la mezcla que ya aporta el fork. La primera entrega de este recorrido debe funcionar con una obra original o autorizada de varias secciones, guitarras, bajo, batería y teclado.

El trabajo de editor completo, las versiones musicales, la práctica guiada, los avisos y el vídeo conserva su alcance y se incorpora después de estabilizar ese recorrido. El [seguimiento](08-seguimiento.md) recoge el estado actual y el [plan](09-plan-fases.md) el orden de entrega.

## Ampliación de ensayo solicitada · P

El objetivo adicional es que el intérprete sepa **qué tocó, cuándo lo tocó y qué esperaba la canción**. Estos comportamientos son requisitos propios añadidos después del estudio. O08 documenta una limitación de la demo, no una limitación impuesta a este producto.

| Necesidad | Decisión propuesta | Flujo |
|---|---|---|
| Escuchar al músico mientras toca | Activación explícita de micrófono o entrada de instrumento. Comparar ataques y altura con la parte seleccionada. Indicar incertidumbre en vez de atribuir un fallo sin evidencia. | [F20 y F22](02-flujos.md) |
| Basar el análisis en la interpretación real | Analizar además una grabación local de referencia cuando exista. La partitura guía la búsqueda de pulsos y notas. La grabación aporta el tiempo interpretado y la expresión que pueda medirse con confianza. | F21–F22 |
| Anticipar una entrada o cambio | Un cue es un aviso de ensayo con destino musical, antelación y alcance propio. Los avisos viven en una pista de guía que se oculta al ensayar y puede hablar, mostrar texto o emitir un tono. | F23 |
| Practicar con vídeo | Reproductor oficial visible y metrónomo local independiente alineado a marcas temporales. La conexión es opcional y solo se usa al elegir vídeo. | F24 |
| Elegir la preparación | Seleccionar el número de compases iniciales y si se repiten al volver al comienzo del bucle. | F08 y F25 |

**Ejemplo de uso.** Un bajista selecciona un fragmento, silencia la parte sintetizada que va a tocar y prepara dos compases de entrada. Un aviso anticipa el cambio de sección. Al tocar recibe primero información de ritmo y, cuando se estabiliza la señal, de afinación. Al finalizar la vuelta puede distinguir un ataque tardío respecto al acompañamiento de una desviación expresiva que la propia grabación contiene.

## Plataforma y mezcla solicitadas · P

> **Decidido.** La interfaz usa Vue y la biblioteca se guarda en el navegador. La sincronización con Supabase es opcional. La [fase 5 bis](09-plan-fases.md#fase-5-bis) retira el backend Deno y la fase 12 valida el ensayo sin conexión. Ver Q32 y Q39 de [06](06-preguntas-abiertas.md#decisiones-que-abre-el-fork).

La aplicación será una **web instalable y adaptable a escritorio, tableta y móvil**. La biblioteca y el ensayo local funcionarán sin conexión una vez preparados los recursos. Se podrá llevar el proyecto a otro navegador mediante un archivo portable. El vídeo seguirá siendo opcional y conectado.

Cada parte instrumental independiente tendrá volumen y **panorama estéreo** propios, incluso cuando dos guitarras compartan timbre. El músico podrá situar una guitarra a la izquierda y la otra a la derecha, mantener el bajo centrado y ajustar aparte el clic y los cues. Es un requisito nuevo. O10 solo acredita volumen general y controles de solo y silencio.

El [plan técnico](07-stack-web.md) plantea dos usos para los LLM. El primero es mantener el proyecto con cambios pequeños, contratos y pruebas localizadas. El segundo es facilitar una futura consulta del arreglo por fragmentos, opcional y sin transferencia automática de datos.

## Guardar y compartir cues · P

Se interpreta «Qs» como los avisos de ensayo y «VitalPro» como Guitar Pro por el contexto. No se ha identificado una especificación externa de «VitalPro GPC» en las fuentes consultadas. Se proponen dos opciones explícitas en [F27](02-flujos.md).

- **Guardar proyecto con cues (.gpc)** conserva el arreglo, sus patrones de rasgueo y sus avisos completos en un único archivo portable propio. Incluye una copia de intercambio en formato .gp cuando se pueda generar de forma válida.
- **Exportar para Guitar Pro (.gp)** genera una partitura que se pueda abrir directamente en Guitar Pro, con avisos escritos en sus posiciones. La compatibilidad se comprobará por versión. No se atribuye a Guitar Pro la reproducción automática de la voz ni de las reglas propias.

## Registro de observaciones en Chrome

| Clave | Página e interacción | Resultado observado y límite |
|---|---|---|
| O01 | [Catálogo](https://www.songsterr.com/) → [consulta por título](https://www.songsterr.com/?pattern=wonderwall) | La portada presenta títulos, artistas y enlaces. Al escribir cambia la consulta. Aparecieron versiones con calificadores, versiones de otros artistas y un resultado identificado como solo acordes. |
| O02 | [Misma consulta con bajo](https://www.songsterr.com/?pattern=wonderwall&inst=bass) → abrir los tres filtros | Hay instrumento general, guitarra, bajo y batería. Al elegir bajo se mantuvo el texto y cambió el enlace principal a la parte de bajo. Aparecieron dos resultados de igual título y artista con destinos distintos. El menú ofrecía afinaciones populares y personalizadas, incluidas variantes de cuatro y cinco cuerdas, y tres niveles de dificultad además de la opción sin filtro. No se verificó el cálculo del nivel. |
| O03 | Catálogo → consulta artificial sin coincidencias con bajo activo → acción de creación → limpiar → Escape | El estado vacío conserva la consulta y enlaza a creación. Tras volver a búsqueda, quitar filtro, limpiar y salir se recuperó la demo pausada. |
| O04 | [Favoritos](https://www.songsterr.com/favorites?sorting=addedAt) y [listas](https://www.songsterr.com/playlists) → abrir ordenación y cambiar de sección | Buscador contextual, accesos a favoritos, aportaciones y listas. En favoritos se ofrece ordenar por artista, título, incorporación o última visita, y filtrar. En listas se ven creación, edición, selección, orden de listas y canciones y gestión de pertenencia. No se modificaron colecciones. |
| O05 | [Creación](https://www.songsterr.com/new) desde el estado vacío | Se ofrece iniciar en blanco o transcribir mediante enlace de vídeo o archivo de audio. No se inició ningún trabajo. |
| O06 | [Demo](https://www.songsterr.com/a/wsa/led-zeppelin-stairway-to-heaven-tab-s27t1/r11101011?demo=enabled) → cabecera, primer sistema y selector de vista | Título, artista enlazado, instrumento, nombre de parte, afinación, números de compás, sección, métrica, tempo, símbolos de acorde e indicaciones. Desde tablatura se ofrecen partitura y acordes. Hay acceso a favoritos, afinador, detección armónica, revisión, impresión y descarga. |
| O07 | Demo → abrir velocidad → elegir 75 % → restaurar 100 % | Ocho accesos entre 15 y 175 %, deslizador, ajuste fino y cambios de un BPM. El panel pasó de 71 a 53 BPM mientras la indicación escrita seguía en 71. Es un ejemplo, no una regla de redondeo demostrada. |
| O08 | Demo → cambiar fuente → activar cuenta y metrónomo → reproducir → pausar | Con audio original el metrónomo estaba inactivo y se explicaba la incompatibilidad. Con síntesis ambos controles admitieron estado activo. El transporte pasó a pausa durante la reproducción y volvió a ofrecer inicio al detener el avance. Se verificaron estados visuales, no la señal de audio. |
| O09 | Demo → conmutar bucle → menú del compás → ajustes y ayuda de entrada | El bucle cambia de estado. El menú ofrece editar el compás, marcarlo aprendido y gestionar cambios de pista. La opción de contar en las vueltas estaba marcada. Su ayuda indica que, si se activa la entrada, se repite al reiniciar el bucle. No se midieron vueltas. |
| O10 | Demo → mezclador → solo y después silencio sobre la misma pista sintetizada | Se vieron once entradas, nombre y timbre separados, volumen general 0–100, silencio general, solo y silencio por parte, vista múltiple y cambio automático configurable. Tras silenciar, solo quedó desmarcado. Al abrir el mezclador del editor con audio original se avisaba de agrupación de partes similares. |
| O11 | Demo → transposición y preferencias | Se ofrece variar la notación en semitonos y volver a cero. Hay opciones de cuatro compases por línea, agrupación de silencios, dinámica, tema, posición de controles y compensación de latencia de −100 a 1000 ms. No se calibró el dispositivo. |
| O12 | Demo → activar editor → salir sin editar | Se mostró un borrador de una revisión anterior y una alternativa para descartarlo frente a la revisión más reciente. Al cerrar se recuperó la URL inicial. No se descartó, revirtió ni publicó nada. |
| O13 | Editor → abrir barra contextual y desplegar voces, grupos y finales | Duraciones desde redonda hasta semifusa, voces 1–4, grupos de 2–9 y finales 1–8. Herramientas de notación, técnicas, desplazamiento, estructura y portapapeles. Varias opciones estaban inactivas para la selección. Inventario en F13–F16. |
| O14 | Editor → mezclador → añadir pista → cambiar familia → cancelar | Se ofrecen edición, letra, duplicado y retirada por pista. En alta aparecen guitarra, percusión y otros instrumentos, búsqueda y preescucha. La guitarra muestra cuerdas, alturas, sonido doble, trastes y cejillas. La batería ofrece kit y el piano permite elegir pentagramas. No se creó pista. |
| O15 | Editor → inspeccionar barra general | Deshacer disponible, rehacer inactivo, reversión, copia, sustitución mediante Guitar Pro o MusicXML, redistribución, corrección de compases, audio, vídeo sincronizado y asistencia de transcripción. La ayuda de sincronización indica que depende de cambios de cantidad, orden o duración de compases. La preescucha del borrador advierte de efectos limitados. |

## Fuentes complementarias

| Clave | Fuente y apartado | Alcance documental |
|---|---|---|
| D01 | [Ayuda del reproductor y atajos](https://www.songsterr.com/help) | Inicio desde pulso, navegación, seguimiento, delimitación del bucle, mezcla, cambio de parte, batería, acordes y vistas. |
| D02 | [Guía de lectura](https://www.songsterr.com/howtoreadtab) | Significado rítmico y expresivo, técnicas, repeticiones, anacrusa, voces y tempo variable. Un símbolo descrito no implica que se sintetice. |
| D03 | [Ayuda sobre edición, archivo y contribuciones](https://www.songsterr.com/help) | Edición por teclado, cuerdas dobles, borradores, revisión anterior, comparación, recuperación y eliminación. |
| D04 | [Ayuda sobre organización de favoritos](https://www.songsterr.com/help) y [aportaciones](https://www.songsterr.com/mytabs) | Gestión de pertenencia y tratamiento de fallos. |
| D05 | [Creación](https://www.songsterr.com/new) y [ayuda de transcripción](https://www.songsterr.com/help) | Parámetros de origen, selección instrumental y borrador de transcripción. La versión pública documenta más ajustes que la pantalla inicial observada. |
| D06 | [Funciones de práctica e intercambio](https://www.songsterr.com/plus) y [ayuda de descarga](https://www.songsterr.com/help) | Cambio de velocidad y tono, acompañamiento, impresión y formatos anunciados. No se probaron archivos. |
| D07 | [Artista](https://www.songsterr.com/a/wsa/metallica-tabs-a20), [artista con bajo](https://www.songsterr.com/a/wsa/metallica-tabs-a20?inst=bass) y [hoja de acordes](https://www.songsterr.com/a/wsa/oasis-wonderwall-acoustic-chords-s231809) | Páginas públicas consultadas documentalmente. Distinguen índice de artista y hoja con controles de lectura propios. |

## Referencias técnicas de la ampliación

Estas claves T identifican documentación externa. No son observaciones de Songsterr ni mediciones de un prototipo.

| Clave | Documentación | Qué permite fundamentar |
|---|---|---|
| T01 | MDN · [Entrada de micrófono](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet) y [AudioContext](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/AudioContext) | El navegador pide permiso de captura y permite procesamiento de audio en un hilo de audio. La preferencia de baja latencia debe medirse por dispositivo. |
| T02 | aubio · [Detección de ataques](https://aubio.org/doc/latest/onset_8h.html) y [estimación de altura](https://aubio.org/doc/latest/pitch_8h.html) | Ataque, frecuencia y confianza son medidas diferentes. Es una referencia para evaluar algoritmos, sin compromiso de dependencia. |
| T03 | librosa · [Alineación temporal de características musicales](https://librosa.org/doc/main/api/generated/librosa.sequence.path_to_steps.html) | Una correspondencia temporal puede obtenerse comparando rasgos armónicos de dos secuencias. No acredita precisión para este repertorio. |
| T04 | Guitar Pro 8 · [Texto y símbolos](https://www.guitar-pro.com/docs/gp8/score/note/symbols/notation) y [secciones](https://www.guitar-pro.com/docs/gp8/score/sections) | Existen textos libres y secciones globales vinculadas a compases. No se ha verificado un formato nativo de avisos con voz y antelación. |
| T05 | Google · [API del reproductor de YouTube](https://developers.google.com/youtube/iframe_api_reference) | Consulta de tiempo, estados, saltos y velocidades. La velocidad solicitada puede no aplicarse y un salto puede arrancar antes del destino. |
| T06 | Google · [Políticas del reproductor](https://developers.google.com/youtube/terms/developer-policies) y [requisitos de presentación](https://developers.google.com/youtube/terms/required-minimum-functionality) | Mantener el reproductor visible y libre de superposiciones. No separar ni modificar su contenido audiovisual. Verificar la integración final antes de distribuirla. |
| T07 | Guitar Pro · [Formatos de entrada](https://support.guitar-pro.com/hc/en-us/articles/204846962-GP8-Where-can-I-find-Guitar-Pro-tabs) y [conversión entre versiones](https://www.guitar-pro.com/docs/gp8/import-export/import/batch-converter) | Se documentan .gp, .gpx y formatos anteriores. No se encontró .gpc entre los formatos de Guitar Pro enumerados. |
| T08 | alphaTab · [Exportación del modelo musical](https://docs.alphatab.net/docs/guides/exporter) | Se documenta un exportador de Guitar Pro 7. Es un candidato para producir .gp. No acredita por sí solo la conservación de cues. |
| T09 | Guitar Pro 8 · [Visibilidad de pistas](https://www.guitar-pro.com/docs/gp8/display-options/track-visibility) y [pista de audio](https://www.guitar-pro.com/docs/gp8/audio/backing-track) | Su vista multipista permite mostrar u ocultar partes. La pista de audio se reproduce linealmente. Esto no demuestra que un .gp conserve la visibilidad al trasladarlo ni que las anotaciones se lean en voz alta. |
| T10 | MDN · [Control de panorama](https://developer.mozilla.org/en-US/docs/Web/API/StereoPannerNode/pan) y W3C · [Panorama estéreo en Web Audio, apartado 6.3.3](https://www.w3.org/TR/webaudio-1.0/#stereopanner-algorithm) | El parámetro de panorama admite valores entre −1 y +1. El reparto de la señal entre canales depende de si la entrada es mono o estéreo. |

## Diseño y arquitectura propios · P

Una interfaz web adaptable con tres espacios. **Biblioteca** reúne arreglos, listas y búsqueda. **Ensayo** reserva el centro a la música, una regla superior a secciones y límites A/B, y una franja inferior al transporte y al próximo pulso. **Escritura** conserva la posición y abre un inspector lateral según la selección. Un encabezado identifica arreglo, revisión y estado del guardado. Forma y texto diferencian inicio, fin y cursor aunque no se perciba el color.

Se propone un documento musical local versionado, un índice reconstruible de biblioteca y un motor de tiempo compartido por sonido, cursor y clic. El motor calcula el recorrido de compases y programa los eventos. Las vistas leen esa misma posición. Los adaptadores de archivos comprueban pérdidas antes de modificar el documento. El [plan web](07-stack-web.md) precisa las tecnologías propuestas y las decisiones que requieren medición.

**Audio en tiempo real.** La primera plataforma es el navegador. Web Audio programa la salida y la mezcla. El micrófono se abre con permiso mediante getUserMedia. AudioWorklet procesa bloques breves y fechados. El análisis pesado se delega a trabajadores web. La red, los LLM y el acceso a disco quedan fuera de la ruta de audio.

**Separación de fuentes.** La señal del músico es la que se evalúa. Una grabación local autorizada aporta referencias acústicas. El vídeo de YouTube aporta transporte y posición mediante su API pública. Cuando solo existe vídeo, se alinean marcas manuales con la tablatura y se analiza el micrófono, sin obtener muestras del vídeo. El usuario ve siempre qué referencia se está usando.

## Límites de la investigación

REA local 4.0.1 identificó la URL en un Chrome temporal independiente. La inspección pasiva de 500 ms fue parcial y la de 900 ms confirmó una denegación de acceso en esa sesión. Se cerró ese navegador. **REA no verificó los controles musicales.** O01–O15 proceden de Chrome interactivo en la pestaña accesible, con la demo que indicó el usuario. No se atribuyen a REA los clics ni los estados de esa pestaña.

| Operación de REA | Identificador de evidencia |
|---|---|
| Selección del destino | `ev_75fe352aad853bac74fa8e0d2d5de62b284f4e19d7be73487484f6ae8ccf04bf` |
| Inspección breve | `ev_60c7f3d2ac2bbf9a7b34170d28550677339869ff65120be9d1bb5f4c6b4b8f13` |
| Confirmación del límite de acceso | `ev_06b3028a2947f68a7bb98545c589b7666205fc648f7ca9382a5be64c81957ca4` |

Quedan fuera la publicación remota, la réplica de un catálogo ajeno y la extracción de recursos. No se incluyen código, grabaciones, capturas, letras, transcripciones ni identidad visual de la referencia. No se examinaron servicios internos. El estudio es anterior a la elección del fork.
