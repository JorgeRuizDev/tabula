# 04 · Datos observables y modelo local propuesto

[Fuentes y método](01-alcance.md) · [Flujos](02-flujos.md) · [Reglas por comprobar](05-criterios-aceptacion.md)

Una etiqueta, un estado accesible o un parámetro de navegación acredita únicamente lo que se mostró. **Todos los identificadores locales, relaciones, tipos, unidades internas y reglas de persistencia que se proponen son hipótesis de diseño.** No se conoce el esquema de almacenamiento ni la representación interna de la web.

## 0. Bibliotecas durante la transición

**Biblioteca del navegador.** IndexedDB almacena los archivos y los metadatos de cada canción, incluidos el nombre del arreglo, sus pistas con el nivel de cada una, el rango del bucle, la entrada y los cues. Las listas ordenadas y la papelera también se guardan ahí, sin sincronizarse. Supabase sincroniza las canciones elegidas con la cuenta del músico. El formato GPC v1 conserva el original, el audio y un manifiesto con las referencias de YouTube. La [fase 5 bis](09-plan-fases.md#fase-5-bis) retira el backend Deno.

### Escucha (R44, N10)

Dos claves de `localStorage`, que no se sincronizan ni viajan en el .gpc. `listen-equipment` guarda por pareja de entrada y salida el retardo en ms y si la entrada oye a la app. `listen-settings` guarda la entrada, el canal y los márgenes. El sonido y los resultados viven en memoria y se pierden al salir.

### Histórico del archivo (R71)

Pendiente de implementar. Cada cambio confirmado del archivo añade una entrada inmutable, salvo su nota, con fecha, origen, entrada anterior, archivo y huella SHA-256. También guarda los cues, patrones y demás datos que dependían de los compases. Se conserva en IndexedDB y en Supabase, y sincronizar no lo borra. No hay purga automática. El modelo completo está en [06 bis](06b-historico-archivos.md#4-datos).

### Biblioteca heredada del servidor

El modelo de los apartados 2 a 6 es el objetivo. El fork no tiene documento musical propio: conserva el archivo importado y unos metadatos.

| Dato | Dónde | Contenido |
|---|---|---|
| Tablatura | `tabs/<id>/tab.<ext>` en la carpeta de datos | Archivo original. Al sustituirlo, el anterior se renombra con marca de tiempo. |
| Metadatos | `tabs/<id>/config.json` | Título, artista, archivo, alta, última apertura, favorito y público. Audios y vídeos con su sincronía. Esquema en [zod.ts](../backend/zod.ts). |
| Audio | `tabs/<id>/` | Archivos subidos y pistas separadas por IA. FLAC se convierte a OGG. |
| Ensayo | `localStorage`, por tablatura | Pista, fuente, velocidad, bucle activado, entrada y metrónomo. La mezcla incluye volumen y panorama por pista y nivel del metrónomo. No guarda la selección, los solos ni los silencios. El volumen maestro es del dispositivo. |
| Preferencias | `localStorage`, copia opcional en el servidor | Aspecto, cursor, desplazamiento e instrumento preferido. |
| Usuario | Base de datos del servidor | Una sola cuenta, solo con `MYTABS_LOGIN=true`. El registro se cierra tras crearla. |

**Equivalencia.** Una tablatura del fork corresponde a un **arreglo**. En la biblioteca del servidor no existen canción, lista, versión, borrador, progreso, cue ni perfil de mezcla trasladable. El archivo no trae identidad de pista: la mezcla la reconoce por nombre, instrumento y afinación, y si cambia el nombre, por posición e instrumento.

## 1. Diccionario de lo visible

| Objeto de la interfaz | Campos, valores o estados que se ven | Evidencia y límite |
|---|---|---|
| Búsqueda | Texto, instrumento, afinación y nivel. En navegación se vieron los términos de consulta `pattern` e `inst`. | O01–O03. No se conoce la ponderación de resultados. |
| Resultado | Título, artista, aclaraciones de arreglo, destino, indicación de solo acordes en algunos casos. | O01–O02. Dos filas con el mismo título y artista pueden apuntar a documentos distintos. |
| Artista | Nombre y enlace a su índice. | O06, D07. No determina una clave interna. |
| Colección | Tipo de sección, nombre de lista, búsqueda contextual, criterio de orden, selección y controles de pertenencia. | O04, D04. No se comprobó si admite repetidos. |
| Canción abierta | Título, artista, vista, descripción de la parte, instrumento, fecha de revisión, marca de edición y acción de favorito. | O06, O12. Se vio una fecha distinta para el borrador anterior. |
| Pista del mezclador | Instrumento, nombre de función musical, estado de reproducción, solo, silencio y acceso por pista. Volumen y silencio generales aparte. | O10, O14. No se verificó control de ganancia individual ni panorámica. |
| Alta de guitarra | Grupo, instrumento, nombre opcional, número de cuerdas, afinación predefinida o personalizada, altura por cuerda, trastes, cejilla completa, cejilla parcial y selección de cuerdas, sonido doble. | O14. Se vio una configuración de seis cuerdas y 24 trastes. No son máximos deducidos. |
| Otras familias | Kit de batería, búsqueda de sonidos, teclado y elección de pentagramas. | O14. No se deduce el mapa de percusión de los campos de afinación. |
| Compás y forma | Número visible, sección, indicación de tempo, numerador y denominador, anacrusa, repetición, final alternativo y opción de marcar aprendizaje. | O06, O09, O13, D02. Los ocho finales vistos son opciones de la barra. |
| Pulso y voz | Selección, figura, puntillos, silencio, ligadura, grupo irregular y selector de voces 1–4. | O13. No se verificó un límite universal de voces. |
| Nota y expresión | Cuerda, traste, acciones de cambio de altura, ataque, intensidad, efecto, dirección y enlace a otra nota. | O06, O13, D02–D03. La disponibilidad depende de la selección. |
| Material textual | Sección, anotación, nombre de acorde, diagrama, acción de editar letra, sugerencia armónica. | O06, O13–O14, D01. Se desconoce la unidad de alineación de la letra. |
| Sesión de práctica | Estado de inicio/pausa, fuente, velocidad relativa, BPM mostrado, semitonos, bucle, entrada, metrónomo, pista actual y mezcla. | O07–O11. Sin evidencia de qué valores persisten al cerrar. |
| Presentación | Tema, idioma, densidad de línea, dinámica, silencios múltiples, orden y fijación del panel, compensación en ms, cuenta entre vueltas. | O09, O11. El rango de compensación observado es −100 a 1000 ms. |
| Historial | Fecha de la revisión elegida, aviso sobre base anterior, disponibilidad de deshacer y rehacer, opciones de copia y reversión. | O12, O15, D03. No se observó el formato de los cambios. |
| Fuente de audio | Tipo original o sintetizado, mezcla seleccionada, incorporación de audio y estado de sincronización. | O08, O10, O15. No se conocen códecs, separación ni algoritmos. |
| Intercambio | Nombres de formatos y operación de sustitución. | O15, D06. No se verificaron versiones o fidelidad. |

### Qué se puede inferir de la navegación

- **O02, O06, O12.** El destino de un resultado cambió con el instrumento. La demo enlazada distingue una parte y una revisión en su dirección. Al abrir el editor cambió el contexto de la dirección y al salir volvió al de la revisión.
- **H.** Es útil distinguir la identidad del arreglo, la pista enfocada, la versión y el modo de presentación. Un enlace diferente puede abrir otro estado del mismo documento. Los segmentos visibles no demuestran cardinalidades ni claves de base de datos.
- **H.** Timbre y papel musical pueden ser independientes. El mezclador asociaba un sonido instrumental a una parte vocal. Conviene conservar ambas descripciones al importar o editar.
- **H.** Un borrador puede necesitar referencia a la versión que se tomó como punto de partida. O12 justifica prevenir sustituciones accidentales. No revela cómo se resuelven conflictos en la web.

## 2. Modelo conceptual de la aplicación · H/P

Se propone separar cuatro grupos de datos. Una identidad local estable permite conservar las referencias cuando se cambia un título o se inserta un compás. El número presentado al músico se recalcula a partir del orden actual.

### Biblioteca

| Entidad propuesta | Campos mínimos propuestos | Relaciones y reglas locales |
|---|---|---|
| Artista | Identidad, nombre visible, nombres alternativos opcionales | Puede quedar sin asignar en ejercicios propios. |
| Canción | Identidad, título, artistas, notas de catálogo | Agrupa arreglos del mismo tema solo por decisión explícita. |
| Arreglo | Identidad, canción, nombre distintivo, tipo de contenido, origen autorizado, fecha de alta, última apertura, versión actual | Admite música temporizada o una hoja de acordes. Nunca fusionar por coincidencia de texto. |
| Favorito | Arreglo, fecha de marcado | Una marca por arreglo. No implica pertenencia a lista. |
| Lista y entrada | Identidad de lista, nombre, posición de lista. Por entrada, referencia a arreglo y orden | Un arreglo puede pertenecer a varias listas. En principio una sola entrada por combinación. Borrar la lista conserva los arreglos. |
| Índice derivado | Texto normalizado, artista, instrumentos, afinaciones y dificultad por pista | Reconstruible a partir de los documentos. Un valor desconocido no equivale a principiante. |

### Música escrita

| Entidad propuesta | Campos mínimos propuestos | Relaciones y reglas locales |
|---|---|---|
| Versión musical | Identidad, arreglo, versión de origen opcional, fecha, comentario y contenido musical | Estado confirmado e inmutable. El borrador puede cambiar sin tocarlo. |
| Pista | Identidad, nombre, orden, función, familia, instrumento sonoro solicitado, tipo de lectura, dificultad opcional | Una o más para música temporizada. Puede no haber pistas en una hoja de cifrado. La identidad de la pista es independiente del timbre. |
| Instrumento sonoro | Identificador de catálogo, familia, nombre, referencia al banco y programa o kit de percusión, identificación de origen cuando se importa | Persistir la elección musical y cualquier cambio escrito de instrumento. Si falta el banco, conservar la referencia y mostrar la alternativa efectiva. |
| Configuración de instrumento | Posición de inicio, alturas ordenadas de cuerdas, trastes, cejilla por cuerda, duplicación sonora, kit o pentagramas | Se guarda según familia. Una configuración nueva cambia desde su posición. Los trastes se expresan respecto de la cejilla activa. |
| Compás | Identidad, orden, métrica, duración efectiva, condición de anacrusa, tipo de barra | Referencia común para todas las pistas. Su identidad sobrevive a un cambio de numeración. |
| Sección y tempo | Posición, nombre de sección o BPM con figura de referencia y, si procede, destino y duración de transición | El último valor aplicable continúa hasta el siguiente cambio. |
| Repetición y casilla | Inicio, fin, número de pasadas, intervalos de finales y pasadas aplicables | Separar escritura de sus apariciones sucesivas en la reproducción. |
| Voz | Pista, compás y número de voz | Línea rítmica independiente. Las voces se superponen en el tiempo. |
| Evento rítmico | Identidad, voz, inicio relativo, figura base, puntillos, grupo opcional, tipo de nota o silencio | Varias notas del mismo evento comparten comienzo y duración. Un silencio no contiene notas. |
| Grupo irregular | Eventos ordenados, cantidad escrita, cantidad equivalente | Tres en el espacio de dos es una relación 3 a 2. No deducir todas las razones del nombre de un botón. |
| Nota | Identidad, evento, cuerda y traste, o altura escrita, o pieza de percusión | Representación principal según instrumento. La altura sonora se deriva de la configuración cuando hay digitación. |
| Técnica y enlace | Tipo, objetivo, parámetros como dirección o intensidad, nota de destino opcional, grado de soporte audible | Una ligadura de prolongación une la misma altura. Un ligado de técnica puede cambiarla. Conservar la diferencia. |
| Patrón de rasgueo | Identidad, nombre, métrica, unidad de subdivisión y secuencia ordenada de posiciones con dirección abajo, arriba o sin golpe | Reutilizable en varios compases compatibles. Cada posición se expresa como fracción exacta desde el inicio del compás. |
| Asignación de rasgueo | Identidad de pista, identidad de compás y referencia al patrón | Una por pareja de pista y compás. La asignación sustituye la guía automática en todo el compás, incluidos los huecos. |
| Texto musical | Tipo, posición o tramo, pista opcional, contenido propio, procedencia escrita o propuesta | Acorde, letra, indicación y diagrama se pueden ocultar sin suprimir notas. |
| Hoja de acordes | Bloques ordenados de texto propio, símbolos anclados al texto, diagramas, cejilla y afinación opcionales | Puede existir sin un reloj de pulsos. El desplazamiento visual no crea duraciones musicales. |

### Práctica y sonido

| Entidad propuesta | Campos mínimos propuestos | Duración de vida propuesta |
|---|---|---|
| Transporte | Estado, versión o borrador, pista enfocada, compás, fracción, pasada, fuente, multiplicador de velocidad y semitonos | En memoria mientras se ensaya. Al reabrir nunca iniciar sonido espontáneo. |
| Bucle | Primera y última nota incluidas, cada una como identidad de compás y fracción, activo, posición de vuelta | El rango se guarda con la canción. La posición de vuelta es de sesión. Su límite interno final es el instante posterior al último incluido. |
| Preparación | Compases iniciales 0–8, último valor positivo, vueltas con o sin cuenta, clic continuo, acento, destino, compás y pulso pendientes | Preferencias separadas del contador efímero. |
| Mezcla | Por arreglo e identidad de pista, nivel de reproducción de 0 a 200, donde 100 es el de la partitura y se muestra como 50 %, y panorama de −100 a +100. Volumen general de instrumentos con la misma escala. Niveles propios del clic, cues y fuente local. Maestro local por dispositivo. | Persistir niveles y panoramas de pista, volumen general de instrumentos y niveles de auxiliares. Solo, silencios, visibilidad y cambio de foco son estados de sesión. |
| Progreso | Arreglo, versión de referencia, pista, compás, marca y fecha | Local y duradero. Si se altera la música marcada, indicar que requiere revisión. |
| Grabación y anclaje | Referencia a archivo autorizado, duración, posición musical con pasada y instante de audio en ms | Opcional. Los anclajes deben avanzar en el orden de escucha. Marcar los afectados por cambios de estructura. |
| Preferencias | Tema, presentación, tamaño de la barra, lado de los elementos de esquina, compensación por salida de audio e inversión de +/− en escritura | Locales por dispositivo y ajenas al contenido musical. La inversión solo cambia los atajos de duración y su ayuda. |
| [Sesión de escritura](02b-editor-y-atajos.md#escritura) | Pista, voz, compás, fracción, cuerda, cifra pendiente y selección con alcance | Estado transitorio. Separar la selección del bucle de ensayo. Un cambio de celda no combina su cifra con la anterior. Guardar en el borrador las operaciones confirmadas. |
| Banco de sonidos | Identidad y versión, formato, licencia, inventario de programas y kits, estado de preparación local y disponibilidad | Recurso de síntesis reutilizable entre arreglos. Conservar su referencia en el documento y preparar las muestras antes de reproducir. El proyecto informa si falta un banco o programa solicitado. |

### Recuperación e intercambio

| Entidad propuesta | Campos mínimos propuestos | Comportamiento |
|---|---|---|
| Borrador | Arreglo, versión base, instante de última escritura confirmada, contenido pendiente y estado de guardado | Si la versión vigente difiere de la base, abrir por separado. |
| Acción reversible | Descripción, selección inicial y final, cambio y operación inversa | Una operación multipista se revierte completa. No se presupone que sobreviva al reinicio. |
| Operación de intercambio | Origen o destino, formato y versión detectada, resultado, advertencias, elementos omitidos y confirmación de sustitución | Validar antes de afectar al documento. Una cancelación no puede dejar media importación. |

## 3. Reglas de cálculo y estados · P

**Tiempo musical.** Representar las posiciones como fracciones exactas de redonda. Un 4/4 ocupa una redonda y un 3/4 ocupa tres cuartas partes. Una negra con puntillo dura 3/8 y una corchea de tresillo 1/12. Se suman eventos de cada voz por separado. Las notas simultáneas cuentan una sola vez. Una anacrusa usa su duración efectiva declarada.

**Ejemplo de ensayo creado para estas especificaciones.** Con negra a 120 BPM, cuatro negras duran 2 s. Al 75 % se escuchan a 90 BPM y duran 8/3 s. El documento sigue indicando 120. Usar precisión completa en el reloj, aunque la presentación redondee. Un compás de entrada en 3/4 a negra de 90 ocupa 2 s. La convención de pulsos compuestos se decide en [06](06-preguntas-abiertas.md).

**Recorrido.** Primero validar repeticiones y finales. Sin bucle, cada aparición de un compás tiene número de pasada. Para el primer alcance, un bucle manual recorre linealmente los compases elegidos y vuelve a A, sin saltos escritos dentro del rango. Al desactivarlo continuar con la primera aparición compatible y presentar la transición. Esta elección se debe validar con músicos.

| Estado | Evento | Siguiente estado y efecto |
|---|---|---|
| Preparado | Inicio | Contando si está solicitada la entrada. En otro caso, reproduciendo desde el destino. |
| Contando | Último intervalo completado | Reproduciendo. Emitir el primer ataque una sola vez. |
| Contando | Pausa o cancelar | Preparado en el destino. Cancelar clics programados. |
| Reproduciendo | Pausa | Pausado. Conservar posición y cortar voces activas. |
| Pausado | Reanudar | Reproduciendo desde la posición conservada, sin otra preparación. |
| Reproduciendo | Final del intervalo con bucle | Volver a A. Repetir la cuenta solo si la entrada y la cuenta en las vueltas están activas, según F08. |
| Reproduciendo | Fin sin bucle | Finalizado. El siguiente inicio usa el comienzo. |
| Cualquiera | Volver al inicio | Preparado en A o en el comienzo. Invalidar eventos futuros. |
| Cualquiera | Fuente perdida | Pausado. Mantener posición y permitir cambiar de fuente. |

**Audibilidad.** El silencio maestro local tiene prioridad sobre los sonidos de la aplicación. La señal de YouTube queda en su reproductor. Una pista silenciada no suena. Si hay pistas en solo, únicamente esas pistas musicales se oyen, con sus niveles guardados. El clic y los cues siguen disponibles. En una misma pista, la última acción entre solo y silencio desmarca la otra. Una pista oculta puede sonar. Estas reglas amplían el caso observado O10 y se prueban localmente.

**Validez.** Una alteración estructural actualiza todas las pistas juntas. Si desaparece un extremo de bucle o un destino de enlace, se suspende la referencia y se pide corregirla. Nunca se reasigna en silencio al compás que heredó el mismo número.

## 4. Escucha, avisos y vídeo · H/P

Los siguientes datos corresponden a funciones nuevas. No son campos deducidos del reproductor de referencia. Los fundamentos técnicos se enumeran en [01](01-alcance.md).

| Entidad propuesta | Campos relevantes | Vigencia y reglas |
|---|---|---|
| Perfil de audio | Dispositivos de captura y salida, canal, frecuencia de muestreo, periodo real, corrección temporal en ms, fecha y calidad de calibración | Revalidar al cambiar dispositivo, formato o ruta. Separar compensación de reproducción y de captura para no descontar dos veces el mismo retardo. |
| Bloque captado | Posición de la primera muestra, tiempo monotónico de captura, número de muestras, estado de discontinuidad o marca inválida | Memoria circular acotada. Consumir y sobrescribir. Ninguna grabación persistente del micrófono. |
| Objetivo de interpretación | Versión, pista, voz, evento, pasada, vuelta, posición, altura o conjunto esperado, ataque exigible, duración y técnica | Derivado de la escritura con cejilla y transporte de escucha aplicados una sola vez. Cada repetición crea otra aparición. |
| Perfil de referencia | Identidad local y versión de la grabación, mezcla o instrumento aislado, versión de partitura, recorrido y anclajes aceptados | Actualizar si varían fuente, arreglo o estructura. Una corrección manual prevalece sobre la propuesta automática. |
| Correspondencia acústica | Aparición, tiempo en archivo, altura o curva si es distinguible, duración, intensidad relativa, confianza por atributo y origen de la marca | Fuera de una coincidencia fiable, el dato queda ausente. Conservar separado el tiempo teórico. |
| Observación del músico | Instante de ataque calibrado, frecuencia estimada, energía, estabilidad, duración, calidad y posibles interferencias | Efímera. Se admite que haya ataque sin altura fiable. |
| Comparación | Objetivo opcional, observación opcional, referencia activa, errores de tiempo y altura separados, estado por dimensión, motivo de exclusión | Distinguir muestra ausente, ataque extra y objetivo omitido. Cero significa coincidencia exacta. La falta de dato nunca se codifica como cero. |
| Resumen | Pista, tramo, pasada, vuelta, guía, velocidad, eventos esperados, evaluables, aciertos, desviaciones, omisiones, extras y medianas | En memoria por defecto. Comparar solo ámbitos compatibles. El audio bruto no forma parte del resumen. |
| Pista de guía | Identidad por arreglo, volumen de guía y preferencia de indicadores. Visibilidad de la banda y silencio como controles separados. | Única para todo el arreglo, sin notas ni timbre instrumental. Oculta al iniciar el ensayo. Los enlaces a instrumentos indican el destino del aviso, sin heredar su silencio. |
| Cue | Identidad, destino por compás y fracción o evento, pista opcional, mensaje, modos visual, tono y voz, antelación y unidad, volumen, activo, filtro de pasadas y vueltas | Pertenece al arreglo y se versiona. Sin pista se considera general. Una voz puede prepararse en memoria. Si el destino se elimina, suspender hasta reasignar. |
| Locución de cue | Texto hablado, idioma, voz preferida o referencia a clip propio, duración medida, estado de preparación y alternativa | La frase puede diferir del rótulo. El audio generado es una caché local regenerable. El volumen del aviso se multiplica por el de guía y el maestro local. |
| Procedencia de cue | Origen manual, sección o texto, identificación de documento importado, localización y texto original | Evitar duplicados al reimportar. Si cambió el original, proponer comparación sin sobrescribir una edición propia. |
| Mapa de vídeo | Identificador público del vídeo, versión del arreglo, recorrido, pares de posición musical y segundos de vídeo, tramos aprobados y corrección global | Solo referencias temporales. Exigir puntos crecientes en el recorrido desplegado. Sin almacenamiento audiovisual del vídeo. |
| Sincronía activa | Fuente, generación de transporte, última posición confirmada, instante monotónico correspondiente, velocidad efectiva, deriva estimada y estado | Estados sin mapa, preparando, estable, en espera, realineando y perdido. Un salto de tiempo invalida la programación anterior. |

### Relojes y análisis de referencia

1. **Partitura.** Desplegar las repeticiones y convertir las posiciones a tiempo por tempo y figura de referencia. Seleccionar por separado las notas de la parte objetivo y los rasgos armónicos de todo el arreglo.
2. **Grabación local.** Extraer ataques y energía por clase de altura. Comparar con el patrón previsto de la parte aislada o del conjunto según la fuente. Como candidato, usar alineación temporal dinámica entre anclajes confirmados, con camino monótono y búsqueda limitada. Marcar secciones ausentes, repetidas o con baja confianza para revisión. Este cálculo se hace al preparar la pieza, fuera de la captura en vivo.
3. **Reloj de práctica.** Convertir el punto escrito y el de referencia al mismo origen y velocidad de la sesión. Si el usuario sigue la grabación, el mapa aceptado gobierna el instante objetivo. La rejilla escrita se conserva para comparar. Al saltar de posición hay que volver a fijar el origen.
4. **Micrófono.** Fechar el ataque por la muestra donde ocurre, no por el momento de terminar el análisis. Corregir únicamente el desfase residual previamente medido. El tiempo de dibujar el resultado se conserva aparte para medir respuesta. Usar ventanas breves para el ataque y acumular suficientes ciclos para estimar la altura. Investigar YIN u otro estimador monofónico con confianza, sin forzarlo a devolver la nota prevista.
5. **Emparejamiento.** Buscar objetivos próximos en el orden de escucha. Dar prioridad al tiempo, sin exigir altura correcta para emparejar. Un ataque no cubre dos notas consecutivas. Un acorde se trata como grupo mientras no se distingan sus componentes. Una ventana sin captura fiable no produce omisiones. Después de un salto, descartar resultados de la generación anterior.

### Cálculos y umbrales de partida

- **Tiempo** en ms = 1000 × (instante captado corregido − instante objetivo), ambos en segundos del mismo reloj. Positivo indica retraso. Calcular para rejilla y grabación por separado.
- **Afinación** en cents = 1200 × log₂(frecuencia detectada / frecuencia esperada). Positivo indica altura superior. Comparar solo frecuencias positivas y estables. Una octava superior da +1200 cents, aunque el nombre de nota coincida.
- **Valoración provisional.** En notas aisladas usar margen inclusivo de ±40 ms y ±25 cents, editable por el músico. Asociar candidatos dentro de ±150 ms como máximo, recortando en el punto medio con los ataques vecinos. Un ataque a +80 ms puede así asociarse y calificarse tarde. Definir los empates por el objetivo anterior. Las notas no evaluables se excluyen por dimensión y se informa cuántas quedaron fuera.
- **Cobertura.** Objetivos con valoración válida, incluidas omisiones confirmadas, divididos por los objetivos aplicables. Calcular por separado para ritmo y afinación. Si el denominador es cero, indicar que faltan datos. Contabilizar los eventos adicionales por separado.
- **Entrada.** Para N compases completos, P pulsos por compás y B pulsos por minuto efectivos del destino, duración = N × P × 60 / B. En 3/4 a negra de 90, dos compases dan seis pulsos y 4 s. El clic inicial ocurre en el instante cero. El ataque musical llega después del intervalo del último clic.
- **Cues.** Para anticipación musical, restar la distancia sobre el recorrido y convertir después al tiempo de práctica. Para segundos, restarlos tras la conversión. Registrar por aviso, pasada y vuelta si ya se emitió. Recalcular los pendientes al variar velocidad sin repetir los consumidos. Dar prioridad al visual si dos mensajes de voz se solapan.
- **Vídeo.** Interpolar entre anclajes consecutivos de posición musical y tiempo de vídeo, creando tramos adicionales en cambios relevantes. Proyectar el tiempo de vídeo desde la última lectura usando la velocidad confirmada. Por ejemplo, con el reproductor en 10 s y velocidad 0,75, un pulso situado en 11,5 s llega dentro de 2 s reales si el avance sigue estable. No aplicar el factor dos veces. El reloj local programa los clics entre lecturas. Una espera cancela la proyección.

### Contrato interno de baja latencia · P

La captura entrega bloques fechados a una cola acotada sin esperar a la interfaz. El analizador entrega resultados parciales de ataque y después altura y duración, identificados por aparición y generación. La vista actualiza el indicador existente. Si se satura la cola se descarta material atrasado, se marca el intervalo perdido y se retoma con una marca fiable. El planificador sonoro recibe clics y avisos anticipadamente y cancela los pendientes de un recorrido invalidado. El vídeo se consulta fuera del hilo de audio. No se envían muestras al reproductor ni a un servicio remoto.

### Cues, voces y rasgueo en el navegador

Implementado en la fase 6. Todo va en el mismo registro de la canción y en el manifiesto GPC v1, con campos opcionales. Un proyecto anterior se abre igual, y sus cues pasan a ser avisos solo visuales, sin antelación.

| Dato | Dónde | Contenido |
|---|---|---|
| Cue | `cues` | Compás, posición como fracción de redonda, pista opcional, rótulo, texto hablado, voz, clip, modos, antelación con unidad, clics previos, volumen, activación, pasadas, vueltas, estado y procedencia. |
| Clip propio | `clips` y `files/` | Audio de hasta 10 MiB. Se guardan solo los que usa algún cue. |
| Patrones | `practice.strum` | Patrones con métrica, subdivisión y golpes, y asignaciones por pista y compás. |
| Nivel de guía | `practice.mix.cues` | De 0 a 100, 100 por defecto. |
| Notas medidas | `practice.expression` | Por pista: grabación de origen y, por nota, compás, posición, cuerda, retraso, curva cada 20 ms en cents, bend, bajada, vibrato, trémolo, confianza y diferencias con lo escrito. La V2 añade campos opcionales para la pasada, duración en ms, incertidumbre del inicio y final y tramos estimados por índices de la curva. Las notas estables pueden guardarse sin muestras intermedias. Al sustituir la partitura se quitan los de los compases que cambian. |
| Copia para Guitar Pro | `exchange/score.gp` | Opcional. No se lee al abrir el proyecto. |
| Modelo de voz | Caché del navegador | 63 MB por voz. Se descarga al pedirla y no viaja en el GPC. |

El volumen maestro se guarda solo en el dispositivo.

## 5. Mezclador y documento portable · P

**Cadena de audio.** Una pista independiente agrupa todas sus voces. Tras la dinámica escrita, aplicar nivel de pista, compuerta de solo o silencio y panorama. Sumar las pistas, aplicar el volumen general de instrumentos y pasar al maestro local. Una pista a cero permanece en cero al activar solo. El metrónomo, la cuenta de entrada y los avisos usan canales auxiliares. El clic de preparación comparte el nivel de metrónomo. La captura para análisis tiene su propia ruta. Mantener el audio del vídeo en el reproductor oficial.

**Escala de partida.** Para un nivel p entre 0 y 100, usar un factor de amplitud p/100 antes de sumar canales. A 100 % se mantiene la amplitud de la fuente y a 0 % queda inaudible. Una pista al 50 % y un maestro al 80 % producen un factor 0,40 antes del reparto estéreo y de la protección de salida. El porcentaje representa amplitud, no sonoridad percibida. Aplicar rampas cortas también al silenciar. Empezar con 10 ms y medir. Reservar margen para la suma de voces.

**Persistencia.** Identificar cada fila por arreglo e identidad estable de pista, nunca por nombre, timbre o índice visual. Una pista nueva empieza al 100 % y centrada. Una pista duplicada hereda nivel y panorama y recibe otra identidad. Reordenar conserva ambos valores. Deshacer una eliminación recupera la fila. El botón de porcentaje restablece solo el volumen y el de centrar solo el panorama. Restablecer la mezcla devuelve los niveles de pistas, instrumentos y auxiliares al 100 %, centra las pistas y limpia solo y silencios de pista. Conserva el maestro del dispositivo. Los ajustes de ensayo no modifican la partitura ni crean revisiones musicales.

**Perfil de mezcla propuesto, versión 2.** Conservar en el archivo .mezcla.json los niveles por pista y el nivel del clic de la versión 1. Añadir un mapa `pan` por identidad de pista con valores enteros de −100 a +100. Al importar la versión 1, centrar todas las pistas. Para la versión 2 exigir exactamente las mismas identidades en el mapa de niveles y en el de panorama. Rechazar valores ausentes, no numéricos o fuera de rango antes de aplicar cambios. Conservar el maestro y los estados de sesión locales. La versión 3 añade el volumen general de instrumentos. Al importar las versiones 1 y 2, usar 100 %. La versión del perfil de mezcla es independiente de la del proyecto .gpc.

| Sección del paquete portable | Contenido | Comprobación al abrir |
|---|---|---|
| Manifiesto | Versión del formato, identidad de origen, revisión actual, lista de entradas, tamaño y comprobación de integridad | Rechazar versiones futuras desconocidas, contenido incoherente o demasiado grande antes de reemplazar nada. |
| Música | Canción, arreglo, pistas, versiones, borrador con su base, cues y anclajes | Validar referencias y aplicar migraciones sobre una copia. |
| Práctica | Niveles y panoramas por pista, volumen general de instrumentos, niveles de clic y cues, cuenta de entrada, patrones de rasgueo, asignaciones y preferencias del arreglo | Reasignar identidades de la copia de forma consistente. No importar el maestro, micrófono, dispositivos ni calibración. |
| Recursos | Grabaciones autorizadas incluidas a elección y referencias a recursos externos | Distinguir recurso opcional ausente de música dañada. Excluir señal de micrófono, cachés y contenido de YouTube. |

El archivo portable es la vía de traslado elegida. La persistencia privada del navegador queda vinculada al origen. Guardar localmente y preparar una copia exportable son acciones distintas.

## 6. Formatos de guardado de cues · P

**Proyecto .gpc, versión 1.** Extensión propuesta para el paquete portable del apartado 5. El contenedor ZIP se reconoce por el manifiesto propio, su versión y sus entradas válidas. La extensión sola no identifica el contenido. Un archivo llamado .gpc con otra estructura se rechaza sin modificarlo.

| Entrada propuesta | Contenido y función |
|---|---|
| manifest.json | Identificador del formato propio, versión, arreglo, revisión o borrador seleccionado, recuento de avisos, inventario de recursos y disponibilidad de la copia .gp. |
| project.json | Música, pistas, historial, configuración de ensayo y referencias a los conjuntos de cues de cada estado musical. |
| cues.json | Colecciones por revisión y borrador. Una identidad estable por aviso dentro de cada estado, alcance, destino exacto, texto, modos, antelación, volumen, voz o tono, filtros, activación, estado y procedencia. Es la fuente de los cues al abrir el paquete. |
| media/ | Recursos propios autorizados y seleccionados. Una voz sintetizada conserva idioma, preferencia de voz y texto. Incluir clips propios vinculados a cues para recuperarlos sin archivos auxiliares. Si la voz no existe en destino, conservar la preferencia y permitir otra voz o aviso visual. |
| exchange/score.gp | Copia opcional de la versión elegida. Se puede extraer para Guitar Pro. No se importa automáticamente sobre los datos del proyecto. |

**Entrada y mezcla de proyectos anteriores.** Un .gpc o una canción guardada con clics por compás propios conserva sus compases de entrada y pasa a usar los pulsos del metrónomo. Si tenía otra cantidad para las vueltas, se convierte en contar otra vez. Si falta el volumen general de instrumentos, usar 100 %.

**Rasgueo en GPC v1.** Añadir a la configuración de ensayo un bloque opcional con las definiciones y sus asignaciones. En el manifiesto actual se guarda en practice y en el proyecto portable ampliado en la configuración de ensayo de project.json. En el formato actual, identificar la pista y el compás por índice desde cero en la partitura original, antes de desplegar repeticiones. En el proyecto con editor usar identidades estables. Al cambiar la partitura, revisar las asignaciones cuyo destino ya no se pueda identificar. Validar referencias, compatibilidad de duración y posiciones antes de aplicar la importación. Un proyecto antiguo sin bloque usa la guía automática. Las indicaciones importadas se leen del original y la inferencia se recalcula al cambiar la música. Solo se conserva una copia editable cuando el músico guarda un patrón.


**Anclaje.** Guardar identidad estable del compás y posición como fracción exacta desde su inicio. Añadir identidad de evento cuando el aviso siga una nota y de pista cuando sea local. Registrar por separado antelación, unidad, pasadas escritas y vueltas de práctica. Si desaparece el evento, conservar el aviso pendiente en su última ubicación conocida, sin reasignarlo por número de compás.

**Proyección .gp.** Usar una anotación legible con prefijo propio [cue], mensaje y, cuando quepan, indicaciones de antelación y vuelta. Preservar el texto ordinario existente. En una pista de avisos separada, indicar también la parte destinataria. La lectura del .gp recupera como mínimo el texto y su ubicación representable. Las propiedades que no se puedan reconstruir se marcan para revisión. El archivo completo conserva los valores originales aunque la exportación de intercambio sea parcial. El .gp representa la guía mediante texto y silencios. El .gpc conserva la configuración de locución y los clips propios asociados.

**Conservar el original al exportar (R73, fase 6 ter).** Un .gp de Guitar Pro 7 u 8 es un ZIP con la partitura en `Content/score.gpif`, en XML, y archivos aparte para estilos y vistas.

- Partir de los bytes del original y modificar solo `score.gpif`. Copiar los demás archivos sin cambios, salvo que haya que declarar en ellos la pista de guía.
- Los compases, voces y pulsos iguales se comparten por identificador. Duplicar el pulso, su voz y su compás antes de añadir un aviso, para que no aparezca en otros sitios.
- La pista de guía necesita un compás propio en cada compás de la obra.
- Al exportar de nuevo, retirar solo los avisos y la guía creados por MyTabs.
- Comparar el XML con el original, además de la música que lee alphaTab. Cualquier otro cambio se muestra antes de guardar.

**Ejemplo de comprobación.** En 4/4 a 120 BPM, un aviso del bajo en el inicio del compás 5 con dos negras de antelación se escribe en el 5 y se dispara al comenzar el tercer pulso del 4. Al 75 % conserva el destino y la antelación musical, que pasa de 1 s a unos 1,333 s.
