# 10 · Motor de audio alternativo en Rust

[Requisitos](03-requisitos.md) · [Matriz de instrumentos de Guitar Pro](10b-matriz-instrumentos.md) · [Pruebas del reproductor](05-criterios-aceptacion.md) · [Seguimiento](08-seguimiento.md)

**Estado** · Implementación experimental en el worktree `synth-sound-75e4b2`, base `ff22f77`. El [motor Rust y su laboratorio](../audio-engine/README.md) usan síntesis modal con N cuerdas en lugar de la guía de ondas prevista inicialmente. La opción **Synth · Rust** del panel Audio cubre G024–G037 con datos de cuerda y otros 106 programas y 61 teclas de percusión. G120–G127 se reproducen con SoundFont. El modo inicial sigue siendo el original. Quedan abiertas la aprobación auditiva y la aceptación completa de MA01–MA08.

**Cuerda** · El ataque, la mezcla y el final de las notas siguen las medidas del [estudio de la cuerda](../audio-engine/ESTUDIO-CUERDA.md) sobre una DI real. Queda pendiente la aprobación auditiva.

**Sonido por pista** · En la ruta Rust, las cuerdas del mismo pentagrama pueden excitar a las demás según su afinación, incluidas las que no tienen notas escritas. La resonancia precede a la pedalera. El músico puede reordenar y desactivar puerta de ruido, compresor, overdrive, amplificador, tono con ecualizador, pantalla, flanger, chorus, eco y reverberación. La pantalla admite [dos capturas reales](../audio-engine/ir/README.md), una IR WAV local y la respuesta paramétrica. Los controles se guardan por pista y tablatura. El audio importado se mantiene en memoria durante la sesión.

**Presets por programa** · El mezclador y el worker comparten los [14 presets de G024–G037](../frontend/src/practice/hybrid.ts). En **Auto**, cada cambio de programa selecciona la cadena correspondiente antes del primer ataque. Elegir un preset manual o modificar un control fija la configuración de la pista aunque cambie el programa. **Reset tone** elimina ese ajuste y recupera Auto. Al cargar preferencias antiguas, los valores neutros del restablecimiento anterior se interpretan como Auto. Se conservan las personalizaciones. Los ajustes manuales y las pistas forzadas a SoundFont viajan en la práctica local y en los archivos GPC. Las IR cargadas por el usuario son solo de sesión y no se guardan.

**Diferencias respecto al diseño objetivo** · El reproductor usa el worker y el transporte de alphaTab. El laboratorio ejecuta directamente el WASM en un AudioWorklet. La implementación actual mide el coste de generación durante tres ventanas consecutivas de unos 100 ms. La detección por profundidad de la cola, la recuperación de la caída del worker completo y la reconstrucción exacta de notas sostenidas siguen pendientes.

## Decisión de producto

El músico podrá ensayar la misma tablatura con el reproductor actual o con un motor híbrido local. **El reproductor actual seguirá disponible y será la opción inicial.** Elegir el modo híbrido permite simular las pistas compatibles en Rust y reproducir **todas las demás con SoundFonts**. Una máquina lenta podrá prescindir por completo del módulo y sus recursos.

En una obra con guitarra, bajo, piano y batería, **Synth · Rust** simula guitarra y bajo si hay digitación suficiente, y también piano y batería. Es la única elección de motor: no hay interruptores por pista ni un segundo interruptor de conjunto. Un fallo del módulo deja las cuatro pistas en SoundFont.

### Modos y alcance

| Elección | Comportamiento |
|---|---|
| Actual | Misma ruta y sonido que antes de integrar Rust. Sin descarga, instanciación ni trabajo de Rust en segundo plano. |
| Híbrido | Resuelve las cuerdas al inicio de cada nota. Solo prepara Rust cuando hay pistas de cuerda candidatas sin forzar a SF. |
| Conjunto Rust | Siempre activo con **Synth · Rust**. Reserva hasta 512 voces reutilizables. Funciona incluso en partituras sin guitarras. |
| Forzar SoundFont en una pista | Dentro del híbrido, permite comparar, ahorrar CPU o excluir una simulación. Al quitarlo se vuelve a evaluar su compatibilidad. |

En esta rama el [mezclador](../frontend/src/practice/track-bus.ts) ya intercepta programas 24–37 con modelos TypeScript. **Conservar el modo actual** incluye ese comportamiento mientras sea la base de integración. En híbrido, el respaldo debe saltarse esa interceptación y llegar a las muestras del banco. El parámetro global `samples` del renderizador de pruebas es una referencia. La decisión final se toma por pista y tramo.

La preferencia del dispositivo empieza en Actual. El mezclador muestra el motor solicitado, el efectivo y, si difieren, la causa. No se altera el archivo Guitar Pro ni se cambia la fuente seleccionada de audio, vídeo o YouTube. Al cambiar de modo se conserva posición musical, tempo, bucle y mezcla. Si hay que reconstruir la salida, se hace una pausa breve y explícita y se reanuda en el mismo punto.

## Requisitos y trazabilidad

| ID | Conducta verificable | Relación | Prueba |
|---|---|---|---|
| MA01 | La opción Actual funciona con el WASM bloqueado, ausente o incompatible. | R41 | CA-MA01 |
| MA02 | Cada evento se entrega a un único generador. El motor híbrido usa el SoundFont para todo sonido sin modelo habilitado. | R25, R41, matriz completa | CA-MA02 |
| MA03 | Se conserva la interpretación por cuerda, también en unísonos, ligados y cambios de técnica. | R25, filas G024–G037 | CA-MA03 |
| MA04 | Los efectos son módulos intercambiables por pista con parámetros automatizables, orden, bypass y compensación de latencia. | R57, R58 | CA-MA04 |
| MA05 | Un reloj gobierna notas, cursor, mezcla, entrada, clic y avisos. | N03, R57, R58, R64, R65 | CA-MA05 |
| MA06 | La falta de recursos o un error de Rust activa la ruta SoundFont sin recargar la obra. | N16 | CA-MA06 |
| MA07 | Se resuelven banco, programa, kit, teclas y articulaciones con diagnósticos de las aproximaciones. | R41, matriz completa | CA-MA07 |
| MA08 | Se mide coste y calidad antes de habilitar cada modelo. | N03, N16 | CA-MA08 |

## Diseño del motor

1. **Partitura y tiempo.** Vue y alphaTab conservan la importación, notación, recorrido de repeticiones y controles. Un adaptador traduce el recorrido a eventos ordenados. Se conservan identificadores de pista, pentagrama, voz, nota, vuelta y cuerda, traste, afinación, cejilla, banco, programa, dinámica, articulación y curvas de altura. Registrar si un dato se ha inferido o falta. Dos cuerdas al unísono deben mantener eventos independientes.
2. **Asignación.** Resolver percusión antes que programa melódico. Usar el instrumento explícito si está disponible y el banco y programa efectivos en esa posición. Nunca deducirlo solo del nombre de la pista. Consultar el registro de modelos por instrumento, configuración, técnicas disponibles y versión. Si faltan datos esenciales o un modelo no cubre el pasaje, elegir SoundFont para el tramo completo. Conservar los cambios de timbre al buscar, repetir o variar la velocidad.
3. **Síntesis.** Un núcleo Rust común sirve para pruebas nativas, renderizado offline y WASM. El [worker actual](../frontend/src/practice/synth-worker.ts) puede mantener alphaTab y la generación SoundFont. Un único planificador entrega los bloques de ambas rutas con posición absoluta en muestras y desplazamientos dentro del bloque. Se genera solo la ruta elegida para cada nota. Su final y sus controladores se dirigen a la voz que comenzó esa nota, incluso tras un cambio de programa.
4. **Salida.** Sumar las dos rutas una vez por pista antes del volumen y panorama comunes. Compensar la latencia de procesamiento para alinear los ataques. Conservar auxiliares, metrónomo seco, cues, silencios, solo, maestro y protección de picos. No aplicar dos veces los efectos del bus. La captura del músico se mantiene separada.
5. **Tiempo real.** Preparar módulos y memoria antes del primer bloque. Procesar por bloques con búferes reutilizables, sin E/S, bloqueos ni asignaciones en la función de audio. Aprovechar la partitura conocida para calcular por adelantado en un worker y alimentar una salida AudioWorklet. Medir el coste de la cola en la respuesta de los controles. Invalidar bloques obsoletos con un identificador de transporte al saltar, parar, cambiar velocidad o repetir. Evitar notas colgadas y colas de efectos de otra posición.

La [tabla de técnicas actual](../frontend/src/practice/articulations.ts) indexa por pista, tick y altura. La nueva ruta necesita la identidad de la nota y su cuerda antes de simplificar a MIDI. Aislar el acceso a detalles internos de alphaTab y probar el adaptador al actualizar la dependencia.

### Instrumentos y efectos

La primera entrega experimental persigue una **señal directa de guitarra eléctrica (DI)** convincente. Comparar primero en seco. Incorporar después las etapas de coloración.

| Componente | Diseño propuesto | Qué debe poder oírse o medirse |
|---|---|---|
| Cuerda | Guía de ondas digital por cuerda persistente, retardo fraccional, pérdidas por frecuencia, rigidez y acoplamiento regulable. | Distinto timbre a igual altura en dos cuerdas, afinación y caída estables. |
| Pulsación | Posición, dirección, intensidad y dureza de púa o dedo. Comparar excitación paramétrica con ataques breves derivados de grabaciones propias o autorizadas. | Ataques variados y repetibles con la misma semilla de prueba. |
| Mano izquierda y apagados | Conservar la energía en ligados y slides, modular tensión en bends y vibrato, modelar armónicos, notas muertas, resonancia y contacto de la palma. | Un ligado no reinicia la pulsación. El apagado cambia el espectro y la duración. |
| Pastillas | Posición, apertura, respuesta de bobina simple o doble, mezcla, tono y volumen. | DI evaluable sin pedales ni amplificador. |
| Cadena eléctrica | Sumar las cuerdas antes de la distorsión. Puerta, compresor, pedales, previo, etapa, pantalla y micrófono mediante respuesta a impulsos (IR). | El acorde excita un amplificador común. Controlar aliasing, nivel y latencia. |
| Acústica y bajo | Caja acústica mediante modos o IR, parámetros propios de nailon, acero y bajo, dedo, púa, slap y fretless. | Activación independiente por fila de la matriz. |
| Efectos y mezcla | EQ, chorus, flanger, delay, reverb, envíos y limitador. Procesamiento neutro por defecto en el respaldo SoundFont. | Al desactivar un módulo se mantiene la sincronía y se evitan clics. |

Cada módulo declara entradas, salidas, parámetros, valores iniciales, latencia y cola. Debe admitir preparación, procesado de bloques con eventos, bypass, reinicio y guardado de presets versionados. El objetivo es una cadena de instrumentos y efectos propia en el navegador. Cargar binarios VST3 del sistema queda fuera del alcance. Se puede evaluar [Web Audio Modules](https://www.webaudiomodules.com/) como interfaz futura.

Organización propuesta en `audio-engine/` con núcleo, secuenciador, DSP, instrumentos, efectos, mezclador, interfaz WASM, recursos, pruebas y benchmarks. Mantener la integración web en `frontend/src/practice/`. Registrar origen, licencia, versión y tamaño de cada recurso. El modo Actual no dependerá del sistema de compilación de Rust para arrancar.

## Rendimiento y recuperación

**Referencia disponible.** En el i5-8600K con Deno 2.9.10, tres ejecuciones del bucle de [render offline](../extra/render-synth.ts) sobre los primeros 20 s de [la demo de cinco pistas](../extra/synth-showcase.tex) a 44,1 kHz tardaron 2,128, 1,745 y 2,532 s. Es el motor TypeScript de esta rama. El 10,7 % medio del tiempo disponible excluye la salida del navegador y no mide picos ni el futuro WASM.

| Indicador | Meta inicial para validar |
|---|---|
| Paquete de guitarra | Aspirar a ≤ 2 MB transferidos adicionales para WASM, parámetros, ataques e IR básicos. Medir por separado descarga en frío, memoria y CPU. |
| Plazo de audio | Calcularlo con los frames y frecuencia reales. Para 128 a 48 kHz son 2,67 ms. Objetivo de coste p99 de generación ≤ 70 % del tiempo equivalente por bloque, con cola estable y cero vaciados durante reproducción normal. |
| Transporte | N03, desfase absoluto p95 ≤ 50 ms entre cursor y ataque y deriva ≤ 20 ms en 100 vueltas tras calibrar. |
| Carga y respuesta | N16, 16 pistas y 500 compases, p95 de respuesta visual del mezclador ≤ 50 ms y cero cortes. Probar escritorio y móvil, 44,1 y 48 kHz cuando estén disponibles. |

**Recuperación propuesta.** Preparar el banco de respaldo antes del primer ataque. Si falla la carga, falta memoria, se interrumpe el worker de Rust o un bloque contiene valores no finitos, aislar la salida afectada y pasar a SoundFont. Mantener el transporte y la ruta SoundFont independientes del fallo. Si comparten worker, el supervisor debe poder reiniciarlo desde el último punto reproducido.

Medir ocupación de la cola y tiempo de generación. Como umbral de partida, si quedan menos de dos bloques de reserva y el productor tarda más que el audio generado durante tres bloques consecutivos, pasar las pistas Rust a SoundFont. Un vaciado real activa la recuperación inmediata. Ajustar el umbral con los ensayos. Aplicar una rampa corta, reconstruir programa, controladores y notas sostenidas en el punto de relevo, descartar mensajes tardíos y evitar ataques duplicados. Mostrar el motivo y mantener el respaldo hasta un reintento explícito. No ejecutar dos sintetizadores completos en paralelo como seguro permanente.

Si falta el preset solicitado, probar el mismo programa en banco 0 o el kit estándar en banco 128. Si falta el banco entero, informar del fallo y permitir reintentar o volver a Actual. No presentar una pista muda como correctamente reproducida.

## Entregas y aceptación

1. **Laboratorio** con una cuerda, controles, espectro y comparación a igual sonoridad. Probar DI completa, configuraciones de N cuerdas y técnicas antes de añadir efectos.
2. **Integración mínima** con guitarra limpia G027, una pista SoundFont simultánea y retorno al modo Actual. Validar velocidad y recuperación antes de ampliar cobertura.
3. **Cadena eléctrica, acústicas y bajos** disponibles en modo experimental. La aceptación auditiva de cada programa sigue pendiente.
4. **Ampliación opcional** con síntesis de piano, órgano, batería, percusión, instrumentos orquestales, coros, sintetizadores e instrumentos tradicionales. La [matriz](10b-matriz-instrumentos.md) distingue modelos, cobertura técnica y aceptación auditiva.

| Prueba | Ejecución y resultado exigido |
|---|---|
| CA-MA01 | Abrir obra antigua con WASM bloqueado. Verificar cero peticiones de Rust en Actual y comparar con la salida anterior. Alternar modos sin perder ajustes. |
| CA-MA02 | Ejecutar cada fila G, K, P, A y X de la matriz. En híbrido sin modelos, verificar una única ruta SoundFont por evento, incluso para 24–37. Habilitar solo G027, mezclar con bajo, piano y kit y cambiar 27 → 0 → 27 en la misma pista. Comprobar destinos y ausencia de duplicados. |
| CA-MA03 | Tocar dos notas simultáneas de la misma altura en cuerdas distintas, ligar solo una, deslizar, estirar y apagar. Verificar continuidad de energía, ataques y afinación de cada cuerda. Repetir con cejilla y afinación alternativa. |
| CA-MA04 | Cambiar orden, parámetros y bypass durante un acorde. Guardar y restaurar el preset. Medir latencia, continuidad, picos y valores finitos. |
| CA-MA05 | Ejecutar CA-N03, CA-N16, CA-R57, CA-R58, CA-R64 y CA-R65 con ambos modos y mezcla híbrida. Incluir pausa, salto, solo, clic, avisos, entrada y cambio de tempo. |
| CA-MA06 | Inyectar error de carga, demora sostenida, vaciado, fallo del worker y valores no finitos. Verificar transición, posición, causa visible, recuperación estable y reintento manual. Medir el hueco y los picos del relevo. |
| CA-MA07 | Contrastar importación con ficheros nativos por versión y con las filas de la matriz. Probar banco ausente, kit desconocido, cambio de instrumento, articulación personalizada y pista con metadatos contradictorios. Comprobar el aviso y el destino efectivo. |
| CA-MA08 | Comparar a ciegas Actual, SoundFont, Rust y referencia propia con sonoridad igualada. Incluir DI, acordes, palm mute rápido y notas largas. Documentar preferencias y defectos. Adjuntar mediciones de descarga, memoria, p95/p99, cortes y dispositivo por modelo. |

La aprobación de una fila exige evidencia de importación, salida audible, destino correcto, retorno a SoundFont y, para Rust, calidad y rendimiento aceptados. Guardar junto al ID la versión de archivo y de alphaTab, banco, entorno, fecha, resultado y enlace a prueba o informe. La presencia de un preset por sí sola no acredita la aceptación.

**Referencias de diseño.** La simulación se apoya en trabajos de [síntesis paramétrica de guitarra eléctrica de Aalto](https://research.spa.aalto.fi/publications/papers/cmj-electric-guitar-synthesis/) y [modelado en tiempo real de DAFx](https://www.dafx.de/paper-archive/2024/papers/DAFx24_paper_50.pdf). El uso de bloques y colas sigue los [patrones de AudioWorklet y WASM](https://developer.chrome.com/blog/audio-worklet-design-pattern).
