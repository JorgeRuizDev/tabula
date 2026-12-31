# 03 · Requisitos priorizados

[Alcance y fuentes](01-alcance.md) · [Flujos](02-flujos.md) · [Modelo](04-datos.md) · [Criterios](05-criterios-aceptacion.md) · [Estado de implementación](08-seguimiento.md)

**P en todo el documento.** Cada fila propone un comportamiento verificable del producto local. Las columnas de origen señalan la referencia o una necesidad propia. Las cifras de rendimiento son objetivos provisionales. La prueba se identifica anteponiendo CA al código, por ejemplo R01 → CA-R01.

- **Imprescindible** para completar un ciclo autónomo de creación, ensayo, edición y recuperación.
- **Deseable** para ampliar la utilidad musical o el intercambio una vez estable el ciclo básico.
- **Futuro** para funciones que requieren motores, formatos o decisiones adicionales.

La columna **Fork** compara cada requisito con el código de partida (It's MyTabs 1.8.0). El detalle de lo que hay y lo que falta está en [08](08-seguimiento.md).

- ✅ **Hecho.** El código cubre el requisito. Falta pasar su caso CA.
- 🟡 **Parcial.** Hay una parte utilizable.
- ❌ **Falta.** No hay nada utilizable para el usuario.
- ⚪ **Sin medir.** Es una meta de rendimiento sin medición.

## Biblioteca y lectura

| ID | Prioridad | Fork | Requisito | Origen |
|---|---|---|---|---|
| R01 | Imprescindible | ✅ Hecho | Buscar localmente por título o artista, tolerar mayúsculas y acentos y distinguir arreglos homónimos mediante nombre, instrumentos y tipo. | F01 · O01–O02 |
| R02 | Imprescindible | ✅ Hecho | Combinar texto, instrumento, afinación y nivel en una misma parte compatible. Distinguir nivel desconocido. Limpiar filtros, mostrar vacío, ofrecer creación y recuperar contexto al volver. | F01 · O02–O03 |
| R03 | Deseable | ✅ Hecho | Navegar por artista, editar afinaciones personalizadas de búsqueda y abrir directamente una de varias pistas coincidentes. | F01 · O02, D07 |
| R04 | Imprescindible | ✅ Hecho | Marcar favoritos por arreglo y consultar favoritos y creaciones propias con búsqueda y orden por título, artista, incorporación o apertura. | F02 · O04, O06 |
| R05 | Imprescindible | ✅ Hecho | Crear, renombrar, ordenar y borrar listas. Añadir, reordenar y retirar referencias sin duplicar documentos. Revertir una operación fallida. | F02 · O04, D04 |
| R06 | Imprescindible | ✅ Hecho | Crear un arreglo en blanco, actualizar sus datos, duplicarlo independientemente, abrirlo de nuevo y confirmar antes de retirar una obra de la biblioteca. | F03 · O05, O15, necesidad local |
| R07 | Imprescindible | ✅ Hecho | Dibujar tablatura de guitarra y bajo con orden de cuerdas, afinación, cejilla, trastes, figuras y barras rítmicas, silencios, ligaduras, acordes simultáneos, secciones, compases y cambios de tempo y métrica. Representar por sistemas de compases con alineación musical y técnicas legibles. | F04 · O06, D02 y captura aportada |
| R08 | Deseable | 🟡 Parcial | Alternar tablatura y pentagrama compatibles, conservar posición y ofrecer percusión con leyenda y teclado con uno o dos pentagramas. | F04 · O06, O14, D01 |
| R09 | Deseable | 🟡 Parcial | Mostrar cifrado y letra propios, crear hoja de solo acordes con diagramas, desplazamiento regulable, transporte y simplificación reversibles. | F05 · O01, O14, D07 |
| R10 | Futuro | ❌ Falta | Con la detección activa, inferir automáticamente acordes candidatos a partir de las notas de la pista donde falte cifrado. Distinguir las propuestas de los acordes escritos y permitir aceptar o descartar cada una. | F05 · O06, D01 |

## Transporte y ensayo

| ID | Prioridad | Fork | Requisito | Origen |
|---|---|---|---|---|
| R11 | Imprescindible | ✅ Hecho | Situar el cursor por pulso, compás y sección. Iniciar desde la selección, pausar, reanudar, volver al comienzo pertinente y detenerse al final. Abrir cada canción donde se dejó el cursor. | F06 · O08, D01 |
| R12 | Imprescindible | ✅ Hecho | Seguir el pulso visible y permitir desplazamiento manual sin interrumpir la reproducción. Volver a centrar a petición. | F04, F06 · D01 |
| R13 | Imprescindible | ✅ Hecho | Activar un bucle entre dos notas cualesquiera, crearlo sobre la partitura, ajustar ambos extremos nota a nota con puntero o teclado, repetir, pausar y salir sin modificar la escritura. No necesita panel propio. | F07 · O09, D01 |
| R14 | Imprescindible | ✅ Hecho | Configurar entre 0 y 8 compases de entrada con los pulsos, el sonido y el volumen del metrónomo. Contar otra vez al volver al inicio durante la reproducción. Elegir si cada vuelta repite la cuenta o no. Mostrar compás, total, pulso y duración, adaptar métrica y velocidad al destino y admitir cancelación. | F08, F25 · O08–O09 y ampliación propia |
| R15 | Imprescindible | ✅ Hecho | Dar un clic continuo opcional y acentuar el primer pulso. Respetar tempo y métrica y explicar incompatibilidades de fuente. | F08 · O08 |
| R16 | Imprescindible | ✅ Hecho | Modificar la velocidad de práctica escribiendo el BPM o el porcentaje en la barra, con pasos de un BPM y restablecimiento. Conservar altura sintetizada, mapa de tempo y partitura. | F09 · O07, D06 |
| R17 | Deseable | 🟡 Parcial | Transponer escucha o presentación por semitonos. Comprobar digitaciones y permitir volver al original. | F09 · O11, D06 |
| R18 | Imprescindible | ✅ Hecho | Elegir pista sin saltar de posición, ajustar volumen general e individual por pista instrumental, silencio general, solo y silencio por pista, y restaurar la mezcla. Atenuar las pistas no seleccionadas, con opción de quitarlo, y mostrar cuáles suenan en cada momento. | F10 · O10 y petición propia |
| R19 | Deseable | 🟡 Parcial | Leer varias pistas alineadas con una sola posición de transporte. Mostrar por separado foco, visibilidad y audibilidad. | F10 · O10 |
| R20 | Futuro | ❌ Falta | Ofrecer cambio automático de foco entre pistas escogidas al entrar en descansos y anulación manual inmediata. | F10 · O10, D01 |
| R21 | Deseable | ❌ Falta | Registrar progreso por pista y compás, ir al siguiente pendiente y señalar qué marcas revisar tras una edición. | F11 · O09 |
| R22 | Deseable | 🟡 Parcial | Ajustar tema, densidad, silencios agrupados, dinámica, panel y compensación de latencia por dispositivo, sin cambiar el documento. | F11 · O11 |
| R23 | Futuro | ❌ Falta | Ofrecer afinador opcional con referencia elegible por cuerda y cierre explícito de la entrada de audio. | F11 · O06, necesidad local |

## Escritura, forma y versiones

**Teclado y foco · N04.** Aplicar el [modo de escritura de 02 bis](02b-editor-y-atajos.md#escritura) al entregar cada operación de R24–R38. La barra contextual, el buscador de comandos y la ayuda deben reflejar las mismas teclas y el mismo alcance que la acción ejecutada. Mantener las prioridades y estados de esta tabla.

| ID | Prioridad | Fork | Requisito | Origen |
|---|---|---|---|---|
| R24 | Imprescindible | ❌ Falta | Añadir, nombrar, preescuchar, modificar, duplicar y retirar pistas. Validar alturas abiertas, trastes y cejilla total de guitarra y bajo contra notas existentes. | F12 · O14 |
| R25 | Deseable | ❌ Falta | Permitir cejilla parcial, cuerdas dobles sin duplicar líneas, cambios de instrumento por posición y configuración específica de kit y teclado. | F12 · O14, D03 |
| R26 | Imprescindible | ❌ Falta | Introducir traste de una o dos cifras, cambiar cuerda o posición con criterio explícito de conservación, desplazar por traste u octava y borrar notas individuales. | F13 · O13, D03 |
| R27 | Imprescindible | ❌ Falta | Insertar, cortar, copiar, pegar, clonar y eliminar pulsos. Editar figura de 1/1 a 1/64, puntillos, silencios, tresillos y ligaduras de prolongación. | F13–F14 · O13 |
| R28 | Imprescindible | ❌ Falta | Validar duración por voz. Conservar borradores incompletos, localizar exceso o déficit y ofrecer completar silencios. Distinguir anacrusa deliberada. | F14, F16 · O13, O15, D02 |
| R29 | Deseable | 🟡 Parcial | Soportar cuatro voces, grupos irregulares de 2 a 9 con razón explícita, calderón y apoyaturas con posición antes o sobre el pulso. | F14–F15 · O13, D02 |
| R30 | Imprescindible | 🟡 Parcial | Escribir y reconocer notas muertas y fantasma, ligados de técnica, deslizamientos, estiramiento, vibrato, apagado y resonancia. Mostrar qué efectos tienen sonido aproximado o solo notación. | F15 · O13, O15 |
| R31 | Deseable | 🟡 Parcial | Incorporar las demás técnicas de F15, dinámicas, arpegios, rasgueos, cambios de timbre, diagramas, letra, acordes escritos y anotaciones por posición. | F05, F15 · O13–O14, D02 |
| R32 | Imprescindible | ❌ Falta | Insertar, copiar, duplicar, mover y eliminar compases de todas las pistas coordinadamente. Gestionar secciones, métrica y tempo por posición. | F16 · O13, O15 |
| R33 | Imprescindible | 🟡 Parcial | Interpretar repeticiones escritas y casillas de final. Mostrar su recorrido, detectar rutas sin salida y diferenciarlas de la repetición de ensayo. | F16 · O13, D02 |
| R34 | Deseable | ❌ Falta | Incorporar swing, variación progresiva de tempo y redistribución rítmica con previsualización y confirmación. | F16 · O13, O15, D02 |
| R35 | Imprescindible | ❌ Falta | Deshacer y rehacer operaciones completas, preescuchar el borrador y descartar cambios solo con una confirmación específica. | F17 · O12, O15, D03 |
| R36 | Imprescindible | ❌ Falta | Autoguardar el borrador, distinguir pendiente, guardado y fallo, reintentar o guardar copia, detectar base distinta y recuperar al reabrir. | F17 · O12, D03 |
| R37 | Imprescindible | ❌ Falta | Crear versiones locales, revisar su fecha y descripción, escuchar cada una y recuperar una anterior conservando la posterior. | F17 · D03, necesidad local |
| R38 | Deseable | ❌ Falta | Comparar dos versiones por pista y compás, localizar las diferencias y alternar escucha en una posición común. | F17 · D03 |
| R71 | Imprescindible | ❌ Falta | Registrar automáticamente cada cambio confirmado del archivo de Guitar Pro, en el navegador y en la nube, con fecha, origen y estado anterior. Consultar, escuchar y descargar cualquier estado y restaurarlo como uno nuevo. Sincronizar, resolver un conflicto o sustituir el archivo nunca borra un estado anterior. | F17, F19, [06 bis](06b-historico-archivos.md) · petición propia |
| R72 | Deseable | 🟡 Parcial | Mostrar en Ajustes lo que ocupa MyTabs en el navegador, desglosado, y permitir liberar cada parte prescindible con confirmación. La limpieza no toca los arreglos de la biblioteca. | [06 bis](06b-historico-archivos.md#almacenamiento-en-ajustes) · petición propia |

## Grabaciones e intercambio

| ID | Prioridad | Fork | Requisito | Origen |
|---|---|---|---|---|
| R39 | Imprescindible | ✅ Hecho | Vincular audio propio, alinear pulsos y grabación, cambiar de fuente, invalidar alineación afectada por cambios estructurales y recuperar síntesis si falta el archivo. | F09, F18 · O08, O15 |
| R40 | Futuro | ❌ Falta | Generar localmente una propuesta de transcripción con parámetros rítmicos e instrumentales, cancelable y separada del original. | F18 · O05, O15, D05 |
| R41 | Imprescindible | 🟡 Parcial | Importar obras multipista completas en las versiones de Guitar Pro verificadas, con sus instrumentos, notas, ritmos, forma, afinaciones, tempos, métricas y textos representables, y abrirlas para ensayo. Inspeccionar resultados y pérdidas antes de crear o sustituir con respaldo. Incorporar MusicXML después de validar Guitar Pro. | F19 · O15 y prioridad actual |
| R42 | Deseable | ❌ Falta | Exportar MusicXML y MIDI e imprimir pistas y páginas elegidas con previsualización. Avisar de elementos que el destino no representa. | F19 · O06, D06 |
| R43 | Futuro | ❌ Falta | Exportar una mezcla a WAV o MP3. La salida de partitura para Guitar Pro se especifica en R61. | F19 · D06 |

## Práctica guiada y sincronización

Las prioridades de esta sección corresponden a la ampliación solicitada. El soporte de vídeo conectado es imprescindible como opción del producto. El resto del ensayo funciona sin activarlo. R39 pasa a imprescindible para vincular grabaciones reales a la tablatura.

| ID | Prioridad | Fork | Requisito | Origen |
|---|---|---|---|---|
| R44 | Imprescindible | 🟡 Parcial | Seleccionar micrófono o entrada, canal y pista objetivo, medir señal, calibrar el retardo del equipo y activar o detener la escucha de manera explícita. La entrada y el canal son los mismos que los del afinador: cambiarlos en uno los cambia en el otro. | F20 · T01 |
| R45 | Imprescindible | ✅ Hecho | Construir objetivos temporales y de altura desde afinación, cejilla, transposición sonora, voces, técnicas, tempo, pasadas y posición actuales. No evaluar la cuenta de entrada. | F20, F22 · F12–F16 |
| R46 | Imprescindible | ❌ Falta | Analizar una grabación local con ayuda de la tablatura. Proponer una correspondencia de ataques y armonía, permitir corregir anclajes y distinguir mezcla completa de parte aislada. | F21 · T02–T03 |
| R47 | Imprescindible | 🟡 Parcial | Contrastar el micrófono con la partitura y, cuando corresponda, con la grabación alineada. Elegir la guía para valorar y mostrar las dos desviaciones si existen. Identificar tramos sin referencia fiable. | F21–F22 |
| R48 | Imprescindible | 🟡 Parcial | Mostrar por evento ataque temprano o tardío en ms y afinación en cents para notas aisladas. Distinguir acierto, desviación, omisión, ataque adicional, pendiente y no evaluable. Separar ritmo de altura. El margen de tiempo se limita a un porcentaje del intervalo con la nota más cercana. En notas sueltas, decir al acabar de sonar si duraron lo escrito, si el bend llegó a su altura a su tiempo, se mantuvo y se soltó cuando toca, y si hubo vibrato. Al pasar sobre la marca, mostrar el ataque en su margen, la altura y la curva tocada sobre la escrita. | F22 · T02 |
| R49 | Imprescindible | ✅ Hecho | Respetar ligaduras, silencios y ataques de conjunto. No penalizar alturas de percusión, acordes no resueltos ni técnicas sin soporte. Suprimir falsos aciertos por clic o acompañamiento cuando la señal sea ambigua. | F20, F22 |
| R50 | Deseable | 🟡 Parcial | Resumir cada vuelta por compás con cobertura, mediana de desfase y afinación, omisiones y enlaces al pasaje. Comparar vueltas del mismo ámbito y guía. | F22 |
| R51 | Imprescindible | ✅ Hecho | Crear, editar, mover, duplicar, preescuchar, silenciar y borrar un cue global o de pista. Usar una pista de guía oculta al ensayar, desplegable al editar y con volumen y silencio independientes de la visibilidad y de la mezcla instrumental. Permitir indicadores sobre la tablatura. | F23 · T04 |
| R52 | Imprescindible | ✅ Hecho | Programar avisos por pulsos, compases o segundos, con volumen, pasadas y repetición configurables. Recalcular tras cambios de tempo, búsqueda, pausa y vuelta. Proteger los destinos eliminados. | F08, F23, F25 |
| R53 | Deseable | 🟡 Parcial | Ofrecer conversión selectiva de textos y secciones recuperables de Guitar Pro, conservando el original y detectando duplicados. | F19, F23 · T04 |
| R54 | Imprescindible | 🟡 Parcial | Asociar un vídeo de YouTube mediante reproductor oficial visible. Crear, validar, ajustar y guardar por versión el mapa de pulsos a tiempo de vídeo, con tramos de tempo variable. | F24 · T05–T06 |
| R55 | Imprescindible | 🟡 Parcial | Mantener el clic independiente alineado a tiempo y velocidad de vídeo confirmados. Gestionar pausa, carga, saltos, velocidad rechazada, pérdida de sincronía, bloqueo de inicio y vídeo no insertable. | F24 · T05 |
| R56 | Imprescindible | 🟡 Parcial | Coordinar cuenta inicial y entre vueltas, A–B, avisos y feedback del micrófono con vídeo o fuente local. Invalidar eventos antiguos y evitar valoración en esperas y saltos. | F25 |

## Mezcla por instrumento y portabilidad web

| ID | Prioridad | Fork | Requisito | Origen |
|---|---|---|---|---|
| R57 | Imprescindible | ✅ Hecho | Ajustar cada pista independiente de 0 a 100 % sin saltos audibles. Conservar su nivel al pausar, cambiar de pista, silenciar, usar solo o reabrir el arreglo. Restaurar una fila o toda la mezcla. | F10 · petición propia |
| R58 | Imprescindible | ✅ Hecho | Distinguir niveles de instrumento, volumen general de instrumentos, mezcla local, metrónomo, cues y maestro local. Una fuente indivisible no admite volumen por instrumento. La captura del músico no pasa por los controles de reproducción. | F10, F20, F24 |
| R59 | Imprescindible | 🟡 Parcial | Exportar e importar un proyecto portable .gpc versionado, incluidos niveles y cues. Verificar compatibilidad, detectar recursos ausentes y conservar el documento abierto ante error. | F26 · petición de portabilidad |
| R60 | Imprescindible | ✅ Hecho | Guardar todos los cues en el .gpc, con sus destinos, mensajes, modos, antelación, activación y filtros. Reabrirlos fielmente sin depender de un segundo fichero. | F23, F26, F27 · petición propia |
| R61 | Imprescindible | 🟡 Parcial | Exportar una partitura .gp independiente con cues legibles en su posición, asociados a su pista o a una pista de avisos sin sonido. Mantener intactos música, textos y secciones. Comprobar la salida en Guitar Pro. | F19, F27 · T04, T07–T08 |
| R62 | Imprescindible | 🟡 Parcial | Previsualizar pérdidas y detectar conflictos antes de guardar. Recuperar los textos de aviso identificables desde .gp sin duplicaciones. Distinguir la copia .gp del proyecto .gpc que la contiene. | F23, F27 |
| R73 | Imprescindible | ❌ Falta | Al exportar un .gp de Guitar Pro 7 u 8 con cues, conservar todo lo que contenía el original, también lo que la aplicación no interpreta: sonidos, mezcla, efectos, estilos y vistas. En los demás formatos, indicar antes de guardar qué se pierde. | F19, F27 · prueba con un archivo real |
| R63 | Imprescindible | 🟡 Parcial | Convertir texto en voz local antes de tocar, elegir idioma y voz, preescuchar y programar la frase con el reloj de audio. Admitir un clip propio importado. Resolver locuciones largas, simultáneas o no disponibles sin interrumpir el ensayo. | F23, F25 · petición propia |
| R64 | Imprescindible | ✅ Hecho | Panear cada pista instrumental independiente en tiempo real de −100 (izquierda) a +100 (derecha), con 0 como centro inicial. Aplicar transiciones suaves, ofrecer control por teclado y permitir centrar sin tocar el volumen. | F10 · T10, propuesta propia |
| R65 | Imprescindible | ✅ Hecho | Conservar el panorama por arreglo y pista al pausar, cambiar el foco, silenciar, aplicar solo, recargar y trasladar la mezcla. Admitir perfiles anteriores sin panorama. | F10, F26 · extensión de R57 y R59 |

## Calidad de lectura e instrumentos

| ID | Prioridad | Fork | Requisito | Origen |
|---|---|---|---|---|
| R66 | Imprescindible | 🟡 Parcial | Reproducir notas y percusión con instrumentos muestreados de un banco SoundFont (SF2 como formato inicial previsto) autorizado, con polifonía, duración, dinámica y programación mediante el reloj de audio. Preparar el banco para ensayo sin red, indicar carga o ausencia y ofrecer un timbre de reserva explícito. Mantener mezcla y panorama independientes por pista, con clic y bucle en el transporte común. | F10, F12 · petición propia |
| R67 | Imprescindible | 🟡 Parcial | Ofrecer un catálogo navegable y buscable de instrumentos con preescucha, al menos guitarras acústica, eléctrica limpia y eléctrica distorsionada, bajo, batería y piano. Asignar y recuperar el instrumento por pista, incluidos los programas importados de Guitar Pro. Mostrar el timbre solicitado y cualquier sustitución cuando falte un recurso. | F12, F19 · petición propia |
| R68 | Imprescindible | 🟡 Parcial | Usar todo el ancho visible para la tablatura en ensayo y edición, incluidas las vistas multipista. Adaptar los sistemas a la ventana y mantener legibles cursor, selección, cifrado, secciones y técnicas. Reunir arriba los accesos a la biblioteca y los ajustes generales, y abajo pista, transporte y herramientas a un clic, en una barra baja que se puede reducir. Abrir los ajustes de cada control en un pop-up sobre su botón, con clic derecho o la flecha ▲ que lleva encima, sin reducir el ancho ni perder la posición. Limitar el vídeo y la guía de rasgueo a una esquina. | [F04 · Barra de ensayo](02-flujos.md#barra-de-ensayo), F06, F10 · decisión del usuario |
| R69 | Deseable | ✅ Hecho | Mostrar en una guía de púa compacta, en una esquina, el patrón de la pista y el compás actuales, con dirección por golpe, seguimiento del pulso y acceso a la digitación del acorde actual. Priorizar la asignación personalizada, después las indicaciones de Guitar Pro y completar por alternancia desde ↓ al inicio de cada compás. | [F28](02-flujos.md#f28--practicar-el-rasgueo-por-compás) · petición propia |
| R70 | Deseable | ✅ Hecho | Crear patrones reutilizables a mano, desde los pulsos o desde Guitar Pro. Editar, asignar y retirar por pista y compás. Conservar en el .gpc los patrones, incluso sin asignar, y sus asociaciones. | F26, F28 · petición propia |
| R74 | Imprescindible | 🟡 Parcial | Señalar la posición con un cursor animado que avanza de forma continua: una barra rectangular que cubre la nota en la tablatura y una línea vertical en la guía de rasgueo. Mantener legible lo que cubre. | F04, F28 · petición propia |
| R75 | Deseable | ✅ Hecho | Consultar la digitación de un acorde al pasar el ratón por él o pulsarlo sobre la tablatura, sin detener ni mover la reproducción. | F05 · petición propia |
| R76 | Deseable | ✅ Hecho | Proponer las marcas de una grabación al escucharla. Oír solo las partes necesarias, y más si se tocó sin claqueta. Señalar los compases dudosos y dejar revisar y corregir. | F24 · petición propia |
| R77 | Deseable | ✅ Hecho | Medir altura, duración, solapes, bends, vibrato y trémolo por fragmento o pista completa. Guardar las medidas en el .gpc y mostrar la interpretación junto a la tablatura, con los tramos estimados identificados. | F24, F28 · petición propia |
| R78 | Deseable | 🟡 Parcial | Ofrecer un modo Beginner, pensado para el móvil, que sustituye la tablatura por un diapasón recto y fijo con una línea de golpeo. Los acordes llegan de derecha a izquierda con su nombre, la dirección de cada golpe y la digitación del actual y el siguiente; las notas sueltas llegan en su cuerda con el traste, la duración y la técnica (H, P, slide). Mantener loop, count-in, velocidad, metrónomo, pistas, sonido y Listen de la barra de ensayo, y colorear con Listen cada golpe o nota según lo oído. Mostrar la letra como un karaoke, con un borde suave en lo cantado porque la sincronía del archivo no siempre es exacta. | F04, F28 · petición propia |

## Requisitos no funcionales

| ID | Prioridad | Fork | Condición verificable propuesta | Motivo |
|---|---|---|---|---|
| N01 | Imprescindible | 🟡 Parcial | Completar el recorrido básico sin conexión y sin transferir archivos ni consultas fuera del dispositivo. | Alcance local · F01–F17 |
| N02 | Imprescindible | ✅ Hecho | Tras una interrupción de escritura conservar una copia íntegra confirmada. Una apertura fallida nunca reemplaza el último documento válido. | F03, F17, F19 |
| N03 | Imprescindible | ⚪ Sin medir | En síntesis y reproducción local estable, compartir una única referencia de tiempo. Objetivo de desfase absoluto entre cursor y ataque sonoro ≤ 50 ms en el percentil 95 y deriva acumulada ≤ 20 ms en 100 vueltas tras calibrar. | F06–F10 · meta local |
| N04 | Imprescindible | 🟡 Parcial | Operar el recorrido básico por teclado, indicar foco y estados sin depender del color, ofrecer nombres accesibles y reservar las teclas de texto al campo activo. Al pasar el ratón o enfocar un control, mostrar su ayuda y las teclas de acción y configuración del modo activo. Permitir abrir ajustes por teclado y mediante ▲. | F01–F17 · [Barra de ensayo](02-flujos.md#barra-de-ensayo) |
| N05 | Deseable | ✅ Hecho | Con 10 000 arreglos locales, actualizar la búsqueda en ≤ 200 ms en el percentil 95 tras introducir el último carácter, con índice preparado. | F01 · meta local |
| N06 | Imprescindible | 🟡 Parcial | Mantener el tiempo musical exacto al guardar y abrir, incluso con tresillos y cambios de métrica. Separar configuración de práctica y música escrita. | F07–F17 |
| N07 | Imprescindible | 🟡 Parcial | Abrir solo formatos reconocidos, acotar recursos de lectura, rechazar archivos dañados o incompatibles de forma segura e informar sin perder trabajo. | F03, F19 |
| N08 | Deseable | 🟡 Parcial | Mantener la tablatura a ancho completo y los controles esenciales utilizables con zoom del 200 % y ventana de escritorio estrecha. Ajustar los paneles a la ventana y reunir en Todos los controles los que no quepan. Recordar ajustes locales de presentación. | F04, F11 · O11 |
| N09 | Imprescindible | 🟡 Parcial | Usar Web Audio y AudioWorklet en equipos compatibles. Metas de percentil 95 desde ataque físico hasta indicador visible de ritmo ≤ 80 ms y altura estable ≤ 150 ms en notas aisladas de 82–440 Hz sostenidas al menos 250 ms. Medir aparte el registro grave. | F20, F22 · T01–T02 |
| N10 | Imprescindible | 🟡 Parcial | Mantener captura y análisis locales. No guardar audio de micrófono ni enviarlo por red. Liberar entrada al detener, cerrar o desconectar. Separar explícitamente la conexión de vídeo y la escucha. | F20, F24 |
| N11 | Imprescindible | 🟡 Parcial | Medir calidad aparte de rapidez. Meta sobre el conjunto controlado de CA-N11 de al menos 95 % de emparejamientos correctos y como máximo 2 % de falsos aciertos en controles negativos. Publicar cobertura. | F21–F22 · meta local |
| N12 | Imprescindible | 🟡 Parcial | En tramos estables de vídeo con mapa validado, objetivo de desfase absoluto clic–pulso ≤ 60 ms en percentil 95. Identificar pérdida de sincronía y suspender eventos si el error estimado supera 100 ms. | F24–F25 · meta por validar |
| N13 | Imprescindible | ✅ Hecho | No descargar, separar ni modificar la señal de YouTube. Analizarla solo cuando el músico lo pide y comparte la pestaña (R76, R77): por partes, a velocidad normal y sin enviar el sonido. Lo oído queda en una caché de este navegador para no tener que reproducir el vídeo otra vez: nunca se reproduce desde ella, solo se analiza, y se puede borrar (petición propia del 27-12-2026). Mantener el reproductor visible y sin elementos encima; mientras se escucha no admite clics. El vídeo solo aporta estado temporal al motor de ensayo. | F24 · T05–T06 |
| N14 | Imprescindible | 🟡 Parcial | Admitir uso web sin instalación, preparación sin conexión y gestión de falta de espacio. Validar en los motores Chromium, Firefox y WebKit, y confirmar el audio en equipos reales. | F26 · plan web |
| N15 | Imprescindible | ✅ Hecho | Cargar biblioteca y buscador sin el editor, banco de sonidos, vídeo ni análisis pesado. Meta inicial ≤ 200 KiB de JS y CSS comprimidos en la ruta de biblioteca. | F01, F26 |
| N16 | Imprescindible | ⚪ Sin medir | Con 16 pistas y 500 compases, objetivo de respuesta visual del mezclador ≤ 50 ms en percentil 95 y sin cortes detectados en el ensayo de CA-N16. | F10 · meta local |
| N17 | Imprescindible | 🟡 Parcial | Organizar el proyecto para que cada cambio tenga contrato, pruebas y documentación localizables por requisito. El ciclo dirigido de comprobación no debe necesitar navegador, red ni un modelo cuando se pruebe una regla pura. | Plan web · mantenimiento con LLM |
| N18 | Deseable | ❌ Falta | Ofrecer una vista estructurada y acotada del fragmento musical para asistentes. Respetar límites de contexto y excluir audio, rutas y datos ajenos a la petición. | Plan web · integración opcional |
| N19 | Imprescindible | ✅ Hecho | Lo que oye Listen solo se muestra: no cambia por sí mismo la velocidad, la dificultad, las notas o frases que se piden, ni el desplazamiento de la tablatura o del diapasón. Tampoco genera ejercicios a partir de los fallos, ni arranca la reproducción o el acompañamiento al detectar que se toca, ni elige secciones por el audio. Cualquier cambio en esta línea necesita antes un análisis de patentes. Los colores de las cuerdas son propios de Tabula, no los de otro producto. | Patentes revisadas el 31-12-2026: Ubisoft US8986090B2, US9120016B2, US10207192B2 y US11027204B2; Yousician US12046221B2, US9218748B2 y ES3076627T3; Simply US11670188B2 y US20230245636A1 · petición propia |

Las metas N09, N11, N12, N15 y N16 se deben medir con un prototipo y equipo declarado. Una marca temporal corregida permite valorar el ataque con precisión, pero no reduce por sí misma el tiempo hasta que el músico ve la respuesta.

## Orden de entrega propuesto

El reparto de requisitos en fases está en el [plan de implementación](09-plan-fases.md), que sustituye a la lista anterior de este apartado. El primer hito musical utilizable es su fase 3.
