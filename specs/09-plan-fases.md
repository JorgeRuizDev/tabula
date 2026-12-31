# 09 · Plan de implementación por fases

[Requisitos](03-requisitos.md) · [Estado del fork](08-seguimiento.md) · [Pruebas](05-criterios-aceptacion.md) · [Decisiones pendientes](06-preguntas-abiertas.md)

**Estado** · Propuesta del 25 de diciembre de 2026. Fases 0 a 5 implementadas el 26 de diciembre de 2026 y pendientes de integrar en `master`. La fase 4 sigue abierta: R54, R55 y N12 esperan medirse con el vídeo V. La fase 6 deja R61 y R62 abiertos, que se cierran en la nueva [fase 6 ter](#fase-6-ter). Sustituye al orden de entrega de [03](03-requisitos.md).

## Reglas del plan

- Cada fase termina en algo que se puede usar y se integra en `master` antes de empezar la siguiente.
- **Completa** significa que el requisito queda cerrado, con su caso CA ejecutado. **Avanza** significa que se entrega solo la parte indicada.
- Las fases con riesgo alto empiezan con una prueba técnica corta. Si falla, se revisa el plan antes de seguir.
- Algunos casos CA de las fases 1–8 piden editar la música. Hasta la fase 9 se prueban con archivos preparados o sustituyendo el archivo, y se repiten con el editor en la fase 10.
- Al cerrar una fase se actualiza [08](08-seguimiento.md).

## Vista general

| Fase | Resultado para el músico | Completa | Avanza | Depende de |
|---|---|---|---|---|
| [0 · Base fiable](#fase-0) | Los controles actuales hacen lo que dicen y hay una red de seguridad para cambiarlos. | 1 | 4 | — |
| [1 · Ensayo preciso](#fase-1) | Preparar un pasaje a la velocidad deseada, con la entrada que se necesite. | 5 | 4 | 0 |
| [2 · Mezcla por instrumento](#fase-2) | Cada pista conserva su volumen y su sitio en el estéreo. | 3 | 2 | 0 |
| [3 · Obra completa de Guitar Pro](#fase-3) | Importar una obra de cinco pistas, leerla, oírla y ensayarla sin sorpresas. | 7 | 5 | 1 y 2 |
| [4 · Grabaciones y vídeo](#fase-4) | Ensayar sobre la grabación real con el clic en su sitio. | 6 | 1 | 1 |
| [5 · Biblioteca](#fase-5) | Encontrar y ordenar el repertorio. | 8 | 0 | 0 |
| [5 bis · Retirada del backend Deno](#fase-5-bis) | Abrir la biblioteca en una web estática, ensayar sin cuenta y sincronizar canciones elegidas con Supabase. | — | 4 | 3, 4 y 5 |
| [6 · Cues y proyecto portable](#fase-6) | Avisos hablados y guía de rasgueo por compás que viajan con el proyecto. | 8 | 5 | 1, 2, 4 y 5 bis |
| [6 bis · Histórico de archivos](#fase-6-bis) | Deshacer cualquier cambio de un archivo de Guitar Pro, en el navegador y en la nube. | 2 | 2 | 6 |
| [6 ter · Exportación fiel a Guitar Pro](#fase-6-ter) | Llevar los avisos a Guitar Pro sin perder sonidos, mezcla ni estilo. | 3 | 0 | 6 |
| [6 quater · Barra de ensayo y cursor](#fase-6-quater) | Ensayar con todo a un clic, la tablatura despejada y un cursor que se sigue bien. | 2 | 6 | 6 |
| [7 · Escucha con micrófono](#fase-7) | Tocar y ver si la nota llegó a tiempo y afinada. | 7 | 3 | 1 y 2 |
| [8 · Grabación como referencia](#fase-8) | Compararse con la interpretación original y no solo con la partitura. | 4 | 0 | 4, 6 y 7 |
| [9 · Editor de notas](#fase-9) | Corregir una nota o un ritmo sin salir de la aplicación. | 6 | 1 | 3 |
| [10 · Editor de pistas y forma](#fase-10) | Preparar un arreglo propio completo. | 4 | 0 | 9 |
| [11 · Versiones](#fase-11) | Probar cambios sin miedo a perder el original. | 3 | 0 | 5, 6, 6 bis, 9 y 10 |
| [12 · Sin conexión y cierre](#fase-12) | Ensayar sin red y dar por cerrado lo imprescindible. | 7 | 0 | Todas las anteriores |
| [13 · Mejoras](#fase-13) | Se eligen una a una al terminar. No es un bloque. | 17 | 0 | Según la mejora |

**Hitos**

1. **Fase 3.** Ensayar una obra completa de Guitar Pro.
2. **Fase 8.** Práctica guiada con cues, micrófono y grabación de referencia.
3. **Fase 11.** Escribir, corregir y versionar arreglos propios.
4. **Fase 12.** Todos los requisitos imprescindibles cerrados.

**Cambio de orden pendiente de confirmar.** [03](03-requisitos.md) ponía el editor antes de la práctica guiada. Aquí va después: el fork ya permite corregir el archivo en un programa externo y sustituirlo, mientras que nada suple los cues ni la escucha. Los bloques 6–8 y 9–11 se pueden intercambiar, con un ajuste: el .gpc completo (R59) pasaría a cerrarse en la fase 6.

## Fases

<a id="fase-0"></a>

### Fase 0 · Base fiable

Los controles actuales hacen lo que dicen y hay una red de seguridad para cambiarlos.

- **Completa:** N02 guardado íntegro.
- **Avanza:** R14, corregir B1 y B2; R57, corregir B3; N04, corregir B4; N17, sacar de `Tab.vue` el transporte y la mezcla a módulos con pruebas propias.
- **Se cierra con:** Las pruebas del fork pasan. Una prueba nueva por cada defecto B1–B4. Interrumpir un guardado no daña `config.json` (CA-N02).
- **Riesgo:** Bajo. Hay que instalar Deno en el equipo.

<a id="fase-1"></a>

### Fase 1 · Ensayo preciso

Preparar un pasaje a la velocidad deseada, con la entrada que se necesite.

- **Completa:** R11 transporte, R12 seguimiento, R13 bucle, R14 entrada, R16 velocidad.
- **Avanza:** R15, explicar por qué no está disponible con audio o vídeo; R22, compensación de latencia y compases por línea; R17, transponer solo la escucha; N04, atajos y foco de los controles de ensayo.
- **Se cierra con:** CA-R11 a CA-R14 y CA-R16.
- **Riesgo:** Medio. La entrada nativa de alphaTab dura un compás. Habrá que usar el clic propio también con síntesis.

<a id="fase-2"></a>

### Fase 2 · Mezcla por instrumento

Cada pista conserva su volumen y su sitio en el estéreo.

- **Completa:** R18 pistas, solo y silencio, R57 volumen por pista, R64 panorama.
- **Avanza:** R58, niveles de metrónomo y maestro; R65, guardar por arreglo y restaurar.
- **Se cierra con:** CA-R18, CA-R57 y CA-R64.
- **Riesgo:** **Alto en R64.** alphaTab no ofrece cambiar el panorama en vivo: solo lee el del archivo al generar el sonido. Empezar con una prueba técnica corta. Si obliga a cortar el sonido, R64 queda parcial y se replantea el motor. **Resuelto** el 26-12-2026 sin cortar el sonido ni cambiar de motor. Ver [08](08-seguimiento.md#mezcla-dentro-del-sintetizador).

<a id="fase-3"></a>

### Fase 3 · Obra completa de Guitar Pro

Importar una obra de cinco pistas, leerla, oírla y ensayarla sin sorpresas.

- **Completa:** R07 tablatura, R08 partitura y batería, R33 repeticiones, R41 importación, R68 vista de ensayo, N07 archivos seguros, N08 zoom y ventana estrecha.
- **Avanza:** R66, valorar el banco y avisar si falta; R67, mostrar el instrumento pedido y el que suena; R30, tabla de técnicas que suenan o solo se ven; N03, primera medición; N16, primera medición.
- **Se cierra con:** CA-R07, CA-R08, CA-R33, CA-R41, CA-R68, CA-N07 y CA-N08. Prueba integrada del primer hito de [05](05-criterios-aceptacion.md), salvo el tramo sin red, que pasa a la fase 12.
- **Riesgo:** Medio. Necesita la obra M en formatos reales de Guitar Pro.

<a id="fase-4"></a>

### Fase 4 · Grabaciones y vídeo

Ensayar sobre la grabación real con el clic en su sitio.

- **Completa:** R15 metrónomo, R39 audio propio, R54 mapa de YouTube, R55 clic con vídeo, N12 sincronía con vídeo, N13 uso correcto de YouTube.
- **Avanza:** R56, entrada, vueltas y A–B con vídeo o audio.
- **Se cierra con:** CA-R15, CA-R39, CA-R54, CA-R55, CA-N12 y CA-N13 con el vídeo V.
- **Riesgo:** Medio. YouTube no garantiza arranques exactos.
- **Queda:** un vídeo V con pulsos conocidos para CA-R54, CA-R55 y CA-N12. Lo demás está en [08](08-seguimiento.md#fase-4--implementación-y-validación).

<a id="fase-5"></a>

### Fase 5 · Biblioteca

Encontrar y ordenar el repertorio.

- **Completa:** R01 búsqueda, R02 filtros, R03 artista y afinaciones, R04 favoritos y orden, R05 listas, R06 alta, copia y retirada, N05 búsqueda rápida, N15 carga ligera.
- **Se cierra con:** CA-R01 a CA-R06, CA-N05 y CA-N15.
- **Riesgo:** Bajo. Hay que extraer instrumentos y afinaciones de cada archivo. Se puede adelantar o intercalar.

<a id="fase-5-bis"></a>

### Fase 5 bis · Retirada del backend Deno

**Pendiente.** Publicar MyTabs como web estática. La biblioteca local ya funciona en el navegador. Queda retirar el servidor heredado y comprobar la transición de las bibliotecas existentes.

- **Avanza:** N02, guardado íntegro en IndexedDB, N07, validación de archivos en el navegador, N14, uso sin instalación, y N17, eliminación de las dependencias del servidor. La fase 12 mantiene las pruebas de ensayo sin red con los recursos preparados.
- **Migración:** ofrecer una importación de la biblioteca antigua antes de retirar el servidor. Conservar los originales, el audio, las referencias de YouTube, la sincronía, los favoritos y los ajustes de ensayo disponibles. Comprobar la copia antes de dar por terminada la migración.
- **Despliegue:** retirar las rutas de la API, el acceso con contraseña, la persistencia en disco y la dependencia de Socket.IO. Adaptar la distribución, las pruebas y la documentación al alojamiento estático. Deno puede seguir ejecutando tareas de desarrollo.
- **Sincronización opcional:** usar Supabase Auth con Google y Microsoft, Postgres para los metadatos y Storage privado para los archivos. El músico elige qué canciones locales subir. Cada cuenta mantiene su propia biblioteca.
- **Riesgo alto:** comprobar primero una migración de prueba y resolver [Q41](06-preguntas-abiertas.md#decisiones-que-abre-el-fork) para los enlaces públicos y el control remoto. Acordar también el destino de la separación de pistas y la apertura de archivos con programas externos.
- **Se cierra con:** CA-D01 a CA-D03 de [05](05-criterios-aceptacion.md#retirada-del-backend-deno) y una compilación que se pueda servir sin arrancar Deno.

<a id="fase-6"></a>

### Fase 6 · Cues y proyecto portable

Avisos hablados y guía de rasgueo por compás que viajan con el proyecto.

- **Completa:** R51 crear cues, R52 programar cues, R58 niveles separados, R60 cues en .gpc, R63 voz, R65 panorama guardado, R69 guía de púa y acceso a la digitación disponible, R70 patrones de rasgueo en .gpc.
- **Avanza:** R53, recuperar los avisos con prefijo `[cue]`; R56, cues en la entrada y en las vueltas; R59, .gpc sin versiones ni borrador; R61, cues en .gp con pérdidas; R62, recuento de avisos y recuperación sin duplicados.
- **Se cierra con:** CA-R51, CA-R52, CA-R58, CA-R60, CA-R63, CA-R65, CA-R69 y CA-R70.
- **Riesgo:** Medio. alphaTab puede escribir .gp, pero hay que comprobar en Guitar Pro 8 que no se pierde música.
- **Queda:** la exportación a .gp pierde sonidos, mezcla y estilo, y no lo avisa. Pasa a la [fase 6 ter](#fase-6-ter). La voz elegida, las mediciones y lo demás están en [08](08-seguimiento.md#fase-6--implementación-y-validación).

<a id="fase-6-bis"></a>

### Fase 6 bis · Histórico de archivos

**Applied on 31-12-2026, not closed**, in the branch `phase-6-bis-file-history`. What is left to close it is in [08-seguimiento](08-seguimiento.md) (R71). Aplazada el 27-12-2026, con su [plan de aplicación](planes/fase-6-bis.md) preparado. Deshacer cualquier cambio de un archivo de Guitar Pro. Va antes del editor porque hoy sustituir un archivo borra el anterior, también en la nube. Las reglas, los datos, la sincronización y el orden de trabajo están en [06 bis](06b-historico-archivos.md).

- **Completa:** R71 histórico del archivo, R72 almacenamiento en Ajustes, del que solo falta la limpieza del histórico.
- **Avanza:** R37, consultar, escuchar y recuperar estados anteriores; R41, sustitución con respaldo en el navegador.
- **Datos:** añadir el [histórico](06b-historico-archivos.md#4-datos) a IndexedDB y a Supabase. El archivo actual de cada arreglo existente pasa a ser su primera entrada. La migración de la fase 5 bis incorpora las copias con marca de tiempo del servidor.
- **Se cierra con:** CA-R71, con su [desglose](06b-historico-archivos.md#10-pruebas), y CA-R72.
- **Riesgo:** Medio. Cambia el esquema local y el de la nube. Comprobar que una versión antigua de la aplicación abierta en otro dispositivo no borra archivos del histórico.

<a id="fase-6-ter"></a>

### Fase 6 ter · Exportación fiel a Guitar Pro

**Pendiente y necesaria.** Llevar los avisos a Guitar Pro sin perder nada del archivo. Hoy alphaTab genera un .gp nuevo y descarta lo que no entiende. Una prueba con un archivo real guardado con Guitar Pro 8.1.3 lo mostró. Las pérdidas están en [08](08-seguimiento.md#fase-6--implementación-y-validación).

- **Completa:** R73 exportación sin pérdidas, R61 cues en .gp, R62 pérdidas y duplicados.
- **Enfoque:** en los .gp de Guitar Pro 7 y 8, añadir los avisos dentro de una copia del archivo original y dejar igual todo lo demás. Las reglas están en [04](04-datos.md).
- **Otros formatos:** gpx, gp3, gp4, gp5, musicxml y capx siguen pasando por alphaTab. Antes de guardar se indica qué se pierde.
- **Se cierra con:** CA-R61, CA-R62 y CA-R73.
- **Riesgo:** Medio. El formato no está documentado y Guitar Pro puede rechazar un archivo mal formado. Empezar con una prueba corta: añadir un aviso y la pista de guía, abrir en Guitar Pro 8, guardar y reabrir.
- **Hasta entonces:** no sustituir el original por el .gp exportado. La descarga del original no cambia.

<a id="fase-6-quater"></a>

### Fase 6 quater · Barra de ensayo y cursor

**Aplicada el 26-12-2026, sin cerrar.** Cambios que pidió el músico al revisar el prototipo. Falta medir la precisión del cursor (CA-R74), y CA-R68 con dos pistas y en edición. Es independiente de las fases 6 bis y 6 ter.

- **Completa:** R74 cursor animado, R75 consulta de acordes.
- **Revisa:** R13 bucle solo por notas, R14 entrada con los pulsos del metrónomo, R16 velocidad editable en la barra, R58 volumen general de instrumentos, R68 barra, paneles, esquina y Ajustes, R69 guía en una esquina.
- **Datos:** leer sin pérdida las canciones y los .gpc con la entrada y la mezcla anteriores, según [04](04-datos.md).
- **Se cierra con:** CA-R13, CA-R14, CA-R16, CA-R58, CA-R68, CA-R69, CA-R74, CA-R75 y CA-N13.
- **Riesgo:** Medio. alphaTab mueve su propio cursor. Empezar comprobando si basta con darle estilo o si hay que dibujar la barra aparte con las posiciones que publica.

<a id="fase-7"></a>

### Fase 7 · Escucha con micrófono

**Implementada el 27-12-2026, sin cerrar.** Tocar y ver si la nota llegó a tiempo y afinada. Falta probarla con instrumentos y equipo reales: R44, R48, N09, N10 y N11 siguen abiertos. El detalle está en [08](08-seguimiento.md#fase-7--implementación-y-validación).

- **Completa:** R44 micrófono y calibración, R45 objetivos de interpretación, R48 ritmo y afinación, R49 casos musicales, N09 latencia de escucha, N10 micrófono privado, N11 calidad de detección.
- **Avanza:** R47, comparar con la partitura; R50, resumen por vuelta; R56, valoración coordinada con entrada y avisos.
- **Se cierra con:** CA-R44, CA-R45, CA-R48, CA-R49 y CA-N09 a CA-N11.
- **Riesgo:** **Alto.** Latencia y falsos aciertos dependen del equipo. Empezar con una prueba técnica de detección con guitarra y bajo.

<a id="fase-8"></a>

### Fase 8 · Grabación como referencia

Compararse con la interpretación original y no solo con la partitura.

- **Completa:** R46 análisis de grabación, R47 doble referencia, R50 resumen por vuelta, R56 ensayo coordinado.
- **Se cierra con:** CA-R46, CA-R47, CA-R50, CA-R56 y prueba integrada de la ampliación.
- **Riesgo:** **Alto.** La separación por IA del fork ayuda, pero no garantiza notas fiables.

<a id="fase-9"></a>

### Fase 9 · Editor de notas

Corregir una nota o un ritmo sin salir de la aplicación.

Incorporar el [modo de escritura y su barra contextual](02b-editor-y-atajos.md#escritura). Incluir en CA-R26 y CA-R27 los [casos de foco, selección y duración](05-criterios-aceptacion.md#teclado-editor). Mantener los atajos de ensayo al salir.

- **Completa:** R26 notas, R27 pulsos y figuras, R28 validación de duración, R35 deshacer, R36 autoguardado, N06 tiempo exacto.
- **Avanza:** R30, escribir las técnicas básicas.
- **Se cierra con:** CA-R26 a CA-R28, CA-R35, CA-R36 y CA-N06.
- **Riesgo:** **Alto.** Empezar con la prueba técnica de Q40: abrir M, cambiar una nota, exportar a .gp y comparar. La comparación incluye sonidos, mezcla y estilos, que alphaTab pierde al exportar (R73).

<a id="fase-10"></a>

### Fase 10 · Editor de pistas y forma

Preparar un arreglo propio completo.

Completar los atajos de técnicas y compases con los [casos de conflictos y alcance multipista](05-criterios-aceptacion.md#teclado-editor) de CA-R30 y CA-R32. El catálogo externo de 02 bis conserva como referencia las funciones sin requisito local.

- **Completa:** R24 pistas, R30 técnicas básicas, R32 compases, R67 catálogo de instrumentos.
- **Se cierra con:** CA-R24, CA-R30, CA-R32 y CA-R67.
- **Riesgo:** Medio.

<a id="fase-11"></a>

### Fase 11 · Versiones

Probar cambios sin miedo a perder el original.

- **Completa:** R37 versiones, R38 comparar versiones, R59 proyecto .gpc.
- **Se cierra con:** CA-R37, CA-R38, CA-R59 y prueba integrada del primer alcance, salvo el tramo sin red.
- **Riesgo:** Medio.

<a id="fase-12"></a>

### Fase 12 · Sin conexión y cierre

Ensayar sin red y dar por cerrado lo imprescindible.

- **Completa:** N01 sin red, N03 precisión de tiempo, N04 teclado y accesibilidad, N14 preparación sin conexión, N16 obras grandes, N17 mantenibilidad, R66 SoundFont.
- **Se cierra con:** CA-N01, CA-N03, CA-N04, CA-N14, CA-N16, CA-N17 y CA-R66. Repetir todas las pruebas integradas sin red.
- **Riesgo:** Medio. Verificar que la aplicación, la biblioteca local y el banco de sonidos preparado se pueden reabrir sin red.

<a id="fase-13"></a>

### Fase 13 · Mejoras

Se eligen una a una al terminar. No es un bloque.

- **Completa:** R09 acordes y letra, R10 detección de acordes, R17 transposición, R19 varias pistas a la vez, R20 cambio automático de pista, R21 progreso, R22 ajustes de vista y latencia, R23 afinador, R25 cejilla parcial, kit y teclado, R29 voces y grupos, R31 otras técnicas, R34 swing y redistribución, R40 transcripción, R42 MusicXML, MIDI e impresión, R43 WAV y MP3, R53 cues desde Guitar Pro, N18 vista para asistentes.
- **Se cierra con:** El caso CA de cada mejora elegida.
- **Riesgo:** R19 y R21 son buenas candidatas a adelantarse. alphaTab ya trae exportación de audio y MIDI e impresión, útiles para R42 y R43.

## Qué hace falta de tu parte

| Antes de | Necesidad |
|---|---|
| Fase 0 | Permiso para instalar Deno en el equipo. |
| Fase 3 | Archivos de Guitar Pro propios o autorizados, a ser posible en varias versiones. La obra M se puede generar, pero no sustituye a un archivo guardado por el programa real. |
| Fase 4 | Un vídeo propio en YouTube que se pueda insertar, con pulsos visibles. |
| Fase 6 | Abrir los .gp exportados en Guitar Pro 8 y confirmar el resultado. |
| Fase 6 ter | Un archivo propio de prueba guardado con Guitar Pro 8, con sonidos, mezcla y estilo cambiados. Abrir allí el resultado, compararlo con el original y anotar la versión exacta. |
| Cerrar la fase 7 | Probar con tu guitarra o bajo, tu micrófono o interfaz y auriculares. Unas grabaciones cortas de notas sueltas ayudan a medir la detección. |
| Fase 9 | Resolver Q40 con el resultado de la prueba técnica. |

## Reparto por requisito

| ID | Requisito | Prioridad | Hoy | Avanza en | Se completa en |
|---|---|---|---|---|---|
| R01 | Búsqueda | Imprescindible | Parcial | — | 5 |
| R02 | Filtros | Imprescindible | Parcial | — | 5 |
| R03 | Artista y afinaciones | Deseable | Falta | — | 5 |
| R04 | Favoritos y orden | Imprescindible | Parcial | — | 5 |
| R05 | Listas | Imprescindible | Falta | — | 5 |
| R06 | Alta, copia y retirada | Imprescindible | Parcial | — | 5 |
| R07 | Tablatura | Imprescindible | Hecho | — | 3 |
| R08 | Partitura y batería | Deseable | Parcial | — | 3 |
| R09 | Acordes y letra | Deseable | Parcial | — | 13 |
| R10 | Detección de acordes | Futuro | Falta | — | 13 |
| R11 | Transporte | Imprescindible | Parcial | — | 1 |
| R12 | Seguimiento | Imprescindible | Parcial | — | 1 |
| R13 | Bucle | Imprescindible | Hecho | — | 1, revisión en 6 quater |
| R14 | Entrada | Imprescindible | Hecho | 0 | 1, revisión en 6 quater |
| R15 | Metrónomo | Imprescindible | Hecho | 1 | 4 |
| R16 | Velocidad | Imprescindible | Hecho | — | 1, revisión en 6 quater |
| R17 | Transposición | Deseable | Falta | 1 | 13 |
| R18 | Pistas, solo y silencio | Imprescindible | Parcial | — | 2 |
| R19 | Varias pistas a la vez | Deseable | Parcial | — | 13 |
| R20 | Cambio automático de pista | Futuro | Falta | — | 13 |
| R21 | Progreso | Deseable | Falta | — | 13 |
| R22 | Ajustes de vista y latencia | Deseable | Parcial | 1 | 13 |
| R23 | Afinador | Futuro | Falta | — | 13 |
| R24 | Pistas | Imprescindible | Falta | — | 10 |
| R25 | Cejilla parcial, kit y teclado | Deseable | Falta | — | 13 |
| R26 | Notas | Imprescindible | Falta | — | 9 |
| R27 | Pulsos y figuras | Imprescindible | Falta | — | 9 |
| R28 | Validación de duración | Imprescindible | Falta | — | 9 |
| R29 | Voces y grupos | Deseable | Parcial | — | 13 |
| R30 | Técnicas básicas | Imprescindible | Parcial | 3, 9 | 10 |
| R31 | Otras técnicas | Deseable | Parcial | — | 13 |
| R32 | Compases | Imprescindible | Falta | — | 10 |
| R33 | Repeticiones | Imprescindible | Parcial | — | 3 |
| R34 | Swing y redistribución | Deseable | Falta | — | 13 |
| R35 | Deshacer | Imprescindible | Falta | — | 9 |
| R36 | Autoguardado | Imprescindible | Falta | — | 9 |
| R37 | Versiones | Imprescindible | Falta | 6 bis | 11 |
| R38 | Comparar versiones | Deseable | Falta | — | 11 |
| R39 | Audio propio | Imprescindible | Hecho | — | 4 |
| R40 | Transcripción | Futuro | Falta | — | 13 |
| R41 | Importación | Imprescindible | Parcial | — | 3 |
| R42 | MusicXML, MIDI e impresión | Deseable | Falta | — | 13 |
| R43 | WAV y MP3 | Futuro | Falta | — | 13 |
| R44 | Micrófono y calibración | Imprescindible | Parcial | — | 7 |
| R45 | Objetivos de interpretación | Imprescindible | Hecho | — | 7 |
| R46 | Análisis de grabación | Imprescindible | Falta | — | 8 |
| R47 | Doble referencia | Imprescindible | Parcial | 7 | 8 |
| R48 | Ritmo y afinación | Imprescindible | Parcial | — | 7 |
| R49 | Casos musicales | Imprescindible | Hecho | — | 7 |
| R50 | Resumen por vuelta | Deseable | Parcial | 7 | 8 |
| R51 | Crear cues | Imprescindible | Hecho | — | 6 |
| R52 | Programar cues | Imprescindible | Hecho | — | 6 |
| R53 | Cues desde Guitar Pro | Deseable | Parcial | 6 | 13 |
| R54 | Mapa de YouTube | Imprescindible | Parcial | — | 4 |
| R55 | Clic con vídeo | Imprescindible | Parcial | — | 4 |
| R56 | Ensayo coordinado | Imprescindible | Parcial | 4, 6, 7 | 8 |
| R57 | Volumen por pista | Imprescindible | Parcial | 0 | 2 |
| R58 | Niveles separados | Imprescindible | Hecho | 2 | 6, revisión en 6 quater |
| R59 | Proyecto .gpc | Imprescindible | Parcial | 6 | 11 |
| R60 | Cues en .gpc | Imprescindible | Hecho | — | 6 |
| R61 | Cues en .gp | Imprescindible | Parcial | 6 | 6 ter |
| R62 | Pérdidas y duplicados | Imprescindible | Parcial | 6 | 6 ter |
| R63 | Voz | Imprescindible | Parcial | — | 6 |
| R64 | Panorama | Imprescindible | Falta | — | 2 |
| R65 | Panorama guardado | Imprescindible | Hecho | 2 | 6 |
| R66 | SoundFont | Imprescindible | Parcial | 3 | 12 |
| R67 | Catálogo de instrumentos | Imprescindible | Parcial | 3 | 10 |
| R68 | Vista de ensayo | Imprescindible | Parcial | — | 3, revisión en 6 quater |
| R69 | Guía de púa por compás | Deseable | Hecho | — | 6, revisión en 6 quater |
| R70 | Patrones de rasgueo en .gpc | Deseable | Hecho | — | 6 |
| R71 | Histórico del archivo | Imprescindible | Partial | — | 6 bis |
| R72 | Almacenamiento en Ajustes | Deseable | Partial | — | 6 bis |
| R73 | Exportación .gp sin pérdidas | Imprescindible | Falta | — | 6 ter |
| R74 | Cursor animado | Imprescindible | Parcial | — | 6 quater |
| R75 | Consulta rápida de acordes | Deseable | Hecho | — | 6 quater |
| R76 | Marcas propuestas al escuchar | Deseable | Hecho | — | 6 quater |
| R77 | Bends medidos y línea de altura | Deseable | Hecho | — | 6 quater |
| N01 | Sin red | Imprescindible | Parcial | — | 12 |
| N02 | Guardado íntegro | Imprescindible | Falta | — | 0 |
| N03 | Precisión de tiempo | Imprescindible | Sin medir | 3 | 12 |
| N04 | Teclado y accesibilidad | Imprescindible | Parcial | 0, 1 | 12 |
| N05 | Búsqueda rápida | Deseable | Sin medir | — | 5 |
| N06 | Tiempo exacto | Imprescindible | Parcial | — | 9 |
| N07 | Archivos seguros | Imprescindible | Parcial | — | 3 |
| N08 | Zoom y ventana estrecha | Deseable | Parcial | — | 3 |
| N09 | Latencia de escucha | Imprescindible | Parcial | — | 7 |
| N10 | Micrófono privado | Imprescindible | Parcial | — | 7 |
| N11 | Calidad de detección | Imprescindible | Parcial | — | 7 |
| N12 | Sincronía con vídeo | Imprescindible | Parcial | — | 4 |
| N13 | Uso correcto de YouTube | Imprescindible | Hecho | — | 4 |
| N14 | Preparación sin conexión | Imprescindible | Parcial | — | 12 |
| N15 | Carga ligera | Imprescindible | Falta | — | 5 |
| N16 | Obras grandes | Imprescindible | Sin medir | 3 | 12 |
| N17 | Mantenibilidad | Imprescindible | Parcial | 0 | 12 |
| N18 | Vista para asistentes | Deseable | Falta | — | 13 |
