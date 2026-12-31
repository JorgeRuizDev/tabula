# 02 · Pantallas, navegación y flujos

[Índice de evidencias](01-alcance.md) · [Requisitos por flujo](03-requisitos.md) · [Pruebas](05-criterios-aceptacion.md)

En cada flujo, **O** identifica lo visto, **D** lo documentado y **P** los pasos propuestos para la aplicación local. Las rutas, los nombres de pantalla y las respuestas a errores de P son decisiones de diseño propias.

**Estado.** Los flujos describen el objetivo. El fork cubre en parte F01–F11, F18–F20, F22, F24 y F25. No cubre la edición (F12–F17), la grabación de referencia (F21), los cues (F23, F27) ni el proyecto portable (F26). Detalle por requisito en [08](08-seguimiento.md).

## Mapa de navegación · P

| Pantalla | Punto de entrada | Salidas y contexto que se conserva |
|---|---|---|
| Biblioteca | Inicio o volver desde una canción | Resultados, artista, colección o creación. Conservar consulta, filtros, orden y fila seleccionada. |
| Ensayo | Abrir un arreglo o preescuchar una revisión | Mezcla, herramientas de práctica, lectura, historial o escritura. Identificar arreglo y pista en todo momento. |
| Escritura | Desde una posición o un documento nuevo | Inspector de pista, compás, pulso o nota. Preescuchar, guardar versión, comparar o volver al ensayo. |
| Versiones | Desde ensayo o escritura | Comparar dos estados, ensayar uno y volver al historial sin reemplazar el otro. |
| Práctica guiada | Desde Ensayo | Ajustar micrófono, grabación de referencia, vídeo, cues y cuenta. Volver a la misma posición y abrir el resumen de vuelta. |
| Intercambio | Biblioteca o documento abierto | Examinar importación, copia, sustitución o salida. Cancelar vuelve al origen sin cambios. |

### F01 · Encontrar una canción y sus arreglos

**O01–O03, O06.** La consulta por “wonderwall” ofreció arreglos sencillos, de digitación y versiones de otros artistas. Al seleccionar bajo cambió el destino del resultado. En la cabecera de la demo el artista era un enlace. **D07.** Hay índices por artista con filtro instrumental.

**P.** 1. Escribir parte del título o artista. 2. Revisar filas con título, intérprete, nombre de arreglo, instrumentos y tipo de lectura. Pulsar cualquier punto de la fila abre la canción, salvo sus propios enlaces y botones. Los instrumentos ocupan una línea: se nombran los primeros y se cuenta el resto. La franja superior muestra la última canción abierta. Al pasar el ratón por una fila, o al llegar con el teclado, muestra esa canción con lo que se practicaba en ella. 3. Combinar instrumento, afinación y nivel. Ofrecer afinación personalizada con número y orden de cuerdas explícitos. 4. Abrir la parte que coincide o elegir entre varias. 5. Desde la cabecera abrir el índice de ese artista y regresar con el contexto previo. Si no hay resultados, distinguir entre limpiar filtros y crear un arreglo. Si hay homónimos, mostrar sus diferencias antes de abrir.

### F02 · Organizar el repertorio

**O04, O06.** Hay un acceso de favorito desde la canción, búsqueda por colección, ordenación y acciones por lista. **D04.** La ayuda describe crear una lista, incluir una favorita desde el menú y deshacer una modificación que no se pudo guardar.

**P.** 1. Marcar o desmarcar el arreglo. 2. En la biblioteca elegir favoritos, creaciones propias o listas. 3. Buscar y ordenar por título, artista, incorporación o última apertura. 4. Crear una lista, nombrarla y seleccionar arreglos. 5. Reordenar, renombrar o retirar una entrada. 6. Confirmar el borrado de la lista mostrando cuántas referencias se quitarán. Los documentos sobreviven. Ante fallo recuperar el orden anterior e identificar lista y arreglo. Retirar una estrella no elimina una pertenencia.

### F03 · Crear, copiar o incorporar una canción

**O03, O05, O15.** Se vieron inicio en blanco, transcripción, copia y sustitución. Son puertas de entrada distintas. Los campos del alta manual no se verificaron.

**P.** 1. Elegir documento nuevo, copia independiente o importación. 2. Para uno nuevo indicar título, artista opcional, nombre de arreglo, métrica, tempo y primera pista. 3. Mostrar un compás inicial editable, con silencio que cubra su duración. 4. Confirmar la ubicación local. 5. Abrir escritura en el primer pulso. La copia recibe identidad propia. La importación pasa por F19. Cancelar antes de confirmar no crea entradas huérfanas.

**P · Gestión del documento.** Desde la ficha del arreglo, editar los datos de catálogo sin cambiar la identidad. Al retirarlo, mostrar las listas afectadas, ofrecer cancelar y conservar una copia recuperable si se confirma. Diferenciar esta acción de quitar una estrella, retirar una entrada de lista o eliminar una pista.

### F04 · Leer tablatura, pentagrama y batería

**O06, O11.** El selector ofrece vista alternativa y muestra información musical al comienzo. **D01, D02.** En tablatura las líneas representan cuerdas, cero indica cuerda al aire y cifras simultáneas pueden constituir un acorde. La percusión tiene leyenda. El seguimiento vertical depende del espacio y del desplazamiento manual.

**P.** 1. Leer nombre de pista, afinación, cejilla, compás y tempo vigentes. 2. Elegir tablatura, partitura compatible o ambas. En batería abrir la leyenda de piezas y articulaciones. 3. Ir a una sección o número de compás. 4. Cambiar escala visual, agrupación de silencios, dinámica o densidad de línea sin alterar la música. 5. Seguir la reproducción con el cursor animado descrito abajo. 6. Si se desplaza la hoja durante la reproducción, mantener el sonido y ofrecer volver al cursor. Reanudar el seguimiento con una acción explícita o tras pausa e inicio.

**Vista principal de ensayo.** La superficie de tablatura ocupa el 100 % del ancho visible de la ventana, también al mostrar varias pistas, editar o abrir un panel. Cada sistema usa ese ancho para distribuir los compases. Los márgenes de lectura forman parte de la partitura. El último sistema puede quedar incompleto. Mantener la escritura rítmica, ligaduras, resonancia, cifras, cifrado, secciones y textos alineados con sus posiciones. R07, R12, R19 y R68.

**Cursor de reproducción.** Una barra rectangular translúcida, con borde visible, cubre el alto de todas las cuerdas y el ancho de una cifra. Avanza de forma continua entre una nota y la siguiente según el reloj de audio, sin saltar de nota en nota. La cifra se lee a través de ella. Al terminar un sistema llega hasta su borde y sigue en el siguiente. En la vuelta de un bucle reaparece en la primera nota elegida. En pausa queda quieta en su posición. En pentagrama y batería se comporta igual. R74.

**Afinación en la tablatura.** Al inicio de cada sistema, en lugar de «TAB», se lee la nota al aire de cada cuerda, de la más aguda a la más grave.

**Pista por defecto.** En el panel de pistas se puede marcar una como la primera que se abre en esa canción. Se guarda con el arreglo y en el .gpc. Volver a pulsar la quita. Sin ella se abre la última pista vista y, la primera vez, la del instrumento preferido en Ajustes. Un enlace a una pista concreta tiene prioridad.

**Varias pistas a la vez.** El interruptor «Multipista» del panel de pistas permite leer varias juntas. Pulsar una fila añade o quita esa pista, y las visibles tienen otro color de fondo. La primera es la principal: a ella se aplican solo, silencio, rasgueo y bucle. Siempre queda una. Mostrar u ocultar no cambia lo que suena. La elección se guarda con la canción. R19.

<a id="barra-de-ensayo"></a>

#### Barra inferior y controles de la partitura

**Barra superior.** Reúne Biblioteca, Recientes, Favoritos, las listas del músico, la búsqueda, **Ajustes** y Añadir tablatura. En ventanas estrechas los accesos se desplazan en horizontal. Al volver a la biblioteca se recuperan búsqueda, filtros, orden y selección. El título pertenece a la partitura y tiene al lado favorito, listas, edición, exportación, impresión, historial y canción anterior o siguiente.

**Barra inferior.** Es fija y de ancho completo. La zona de lectura permite desplazar el último sistema por encima de ella. Tiene dos partes:

1. Una tira con la posición actual, las secciones, el rango del bucle y el avance. Pulsar una sección lleva a ella. Al pasar el ratón o enfocarla se lee su nombre completo. En pantallas estrechas o táctiles la tira muestra la sección actual y al pulsarla abre la lista de secciones.
2. Los controles, todos a la vista y a un clic: pista con acceso al mezclador, volver al inicio, reproducir, velocidad, bucle, entrada, metrónomo, solo, silencio, volumen, transposición, cues, rasgueo y fuente.

Cada control muestra icono, nombre y valor. Encima de cada control con ajustes hay una franja con su valor y una flecha **▲**, que abre su panel. En los controles de valor la franja lleva también − y +. A 1440 píxeles de ancho la barra mide como máximo 122 píxeles de alto, incluida la tira. Un botón la reduce a 86 o menos y deja solo iconos y valores. El tamaño elegido se recuerda en el dispositivo.

En ventanas estrechas quedan a la vista pista, transporte, velocidad, bucle y entrada. **Todos los controles** despliega el resto de una vez, sin submenús.

| Control | Clic izquierdo | Configuración |
|---|---|---|
| Interruptor con ajustes: Entrada, Metrónomo, Cues, Rasgueo | Activar o desactivar con el último ajuste. | Clic derecho sobre el control o clic izquierdo en **▲**. Ambos abren el mismo panel sin cambiar el estado. |
| Valor: Velocidad, Volumen, Transposición | Escribir el número en el propio control o usar − y +. | Clic derecho o **▲**. Velocidad ofrece un deslizador, − y + y accesos rápidos a porcentajes. Volumen, un nivel por grupo de sonido. Transposición, − y + y volver al tono escrito. |
| Selector: Pista, Fuente | Abrir su panel. | El mismo panel. |
| Interruptor sin ajustes: Bucle, Solo, Silencio | Activar o desactivar. | No tiene. Su franja no lleva flecha: muestra el tramo del bucle o el estado. |
| Acción directa, como Reproducir | Ejecutar la acción. | No tiene. |

**Paneles.** Cada panel es un pop-up situado justo encima de su botón y unido a él con una punta. Ocupa solo lo que necesita su contenido, con los ajustes uno debajo de otro. No se extiende a todo el ancho. Ajustar su posición horizontal para mantenerlo dentro de la ventana y, si no cabe en alto, desplazar su contenido. Abrir otro panel sustituye al anterior. Escape, el botón de cerrar o un clic fuera lo cierran. Los de cues, rasgueo y sincronización siguen abiertos al elegir compases en la partitura. Al cerrar con teclado, devolver el foco al botón de origen. Abrir y cerrar conserva el ancho de los sistemas, la posición musical y el estado de reproducción.

**Elementos de esquina.** El reproductor de YouTube y la guía de rasgueo ocupan solo una esquina inferior, uno junto al otro y con el vídeo en el borde. Donde no caben los dos, a menos de 1020 píxeles de ancho, la guía va encima del vídeo. No cubren todo el ancho ni la mitad de la pantalla. Empiezan a la derecha. Un botón los pasa al otro lado. Los paneles, los avisos y la guía dejan libre el vídeo. El seguimiento coloca el sistema que suena fuera de la zona que ocupan.

**Ajustes generales.** Se abren desde la barra superior y reúnen notación, compases por línea, zoom, letra, marcas de cues, colores, tema, tamaño de la barra, latencia, leyenda de batería, avisos de la partitura y lista de atajos. Compases por línea ofrece «Los que quepan», sin máximo fijo, o un número concreto.

Al pasar el ratón por cualquier control, mostrar **ayuda contextual y atajos** junto al botón. Indicar la acción, el estado y, cuando corresponda, las teclas de activación y configuración por separado. La ayuda debe dejar libres el botón y **▲**. Al recibir foco por teclado, ofrecer la misma ayuda y acceso a los ajustes. **▲** está siempre visible, también en pantallas táctiles, y tiene su propia zona de clic y nombre accesible.

**Atajos propuestos para ensayo.** Conservar los atajos vigentes del reproductor salvo los que se indican. La ayuda se obtiene de las asignaciones del modo activo. Para una acción sin tecla asignada, indicar «Sin atajo».

| Control | Activar o ajustar | Abrir configuración |
|---|---|---|
| Velocidad | + / − para variar la velocidad | V |
| Bucle | L | — |
| Final del bucle | Mayús + ← / →, nota a nota | — |
| Inicio del bucle | Ctrl + Mayús + ← / →, nota a nota | — |
| Entrada | C | Mayús + C |
| Metrónomo | N | Mayús + N |
| Reproducción | Espacio | — |

Se retiran Mayús + L y las variantes con Alt para mover el bucle por notas.

### F05 · Acordes y letra

**O01, O06, O14.** Coexisten resultados de solo acordes, símbolos sobre la tablatura, detección y edición de letra por pista. **D01, D07.** La guía diferencia nombres escritos y sugerencias. La hoja independiente presenta afinación, cejilla, diagramas, simplificación, transporte, desplazamiento e impresión.

**P.** 1. Mostrar cifrado escrito sobre su posición y letra propia alineada. 2. Al activar la detección, inferir automáticamente acordes a partir de las notas de la pista en posiciones sin cifrado. Mostrar las sugerencias con estilo y procedencia distintos. 3. Aceptar una explícitamente para incorporarla al borrador. 4. En una hoja sin detalle instrumental habilitar diagramas, desplazamiento regulable, transporte y simplificación de lectura. Desactivar los controles que requieran notas temporizadas. Conservar siempre el cifrado original.

**Letra en cualquier pista.** Si la pista que se lee no tiene letra, se muestra la de la pista que la lleva. Cada sílaba queda en el momento en que se canta, con espacio entre ella y la siguiente. Con varias pistas a la vez no se repite.

**Consulta rápida de un acorde.** Pasar el ratón por un acorde escrito sobre la tablatura muestra su digitación encima de él, sin mover el cursor ni detener la reproducción. Al salir se oculta. Pulsarlo la deja fija, y es la forma de verla en pantallas táctiles. Volver a pulsarlo, Escape o un clic en la partitura la cierran. Abrir otro acorde la sustituye. El diagrama sigue las reglas de digitación de [F28](#f28--practicar-el-rasgueo-por-compás): escrito, tomado de la tablatura, posición habitual por su nombre o «Digitación no disponible». R75.

### F06 · Iniciar, pausar, reanudar y volver

**O08.** Se comprobó la transición visual de inicio a pausa y de vuelta. **D01.** Doble clic sobre un pulso inicia desde él. Retroceso vuelve al comienzo del bucle o de la canción en modo de lectura.

**P.** 1. Un clic sitúa el cursor y dos inician desde ese pulso. 2. Inicio usa la posición actual o A si está fuera de un bucle activo. 3. Si corresponde, completar F08. 4. Hacer avanzar sonido, cursor y número de compás juntos. 5. Pausa corta los sonidos y conserva la posición. 6. Reanudar continúa allí. Volver al inicio cancela la reproducción y se posiciona en A o en el comienzo. Si estaba sonando con la entrada activada, vuelve a contar y arranca de nuevo. Al final sin bucle se detiene y el siguiente inicio parte del comienzo.

### F07 · Delimitar y ensayar un bucle

**O09.** Activación y desactivación visibles. **D01, D06.** Se describe selección de compases y ajuste del extremo derecho mediante teclado. **?** No se comprobó la granularidad real ni la primera selección automática.

**P.** 1. El bucle va siempre de nota a nota. Se crea arrastrando sobre la partitura, y Mayús + clic lo extiende hasta la nota pulsada. Ambos extremos quedan incluidos, aunque estén a mitad de compás. 2. Al activar el botón, recuperar el último rango si el cursor está dentro. En otro caso, proponer desde la primera hasta la última nota del compás actual. 3. Ajustar cada extremo nota a nota con los tiradores o el teclado y rechazar que el final quede antes del inicio. El mínimo es una nota. 4. El botón muestra los extremos como compás y pulso. No hay panel de bucle ni campos de compás. 5. Al acabar el último, cortar las notas que cruzan el límite, preparar la entrada si corresponde y volver a A. 6. Pausar conserva el rango. Desactivar durante la reproducción continúa desde el punto actual. Una edición estructural obliga a revisar cualquier extremo afectado.

En pantallas táctiles, arrastrar un dedo desplaza la hoja. El bucle se crea con su botón y se ajusta con los tiradores.

### F08 · Preparar la entrada y marcar el pulso

**O08, O09, O11.** Entrada y metrónomo tienen controles distintos. La ayuda emergente de ajustes hace depender la entrada entre vueltas de la activación general de la cuenta. El metrónomo se habilitó con síntesis. **?** No se contó el número de clics reales.

**P · Cuenta configurable.** 1. Elegir de 0 a 8 compases de preparación, con 1 como valor inicial propuesto. Cero equivale a desactivar. 2. Para las vueltas elegir entre no contar o contar otra vez los mismos compases. Si la entrada general vale cero, conservar la preferencia de vueltas inactiva. Mostrar junto al botón si la cuenta se repite en cada vuelta. Los clics son los del metrónomo, con sus mismos pulsos, sonido y volumen. No hay un ajuste de clics propio de la entrada. 3. Previsualizar compases, pulsos, acentos y duración a la velocidad real de práctica. 4. Al iniciar, indicar compás actual y total y pulso actual. Acentuar el primero de cada compás. 5. Tras el último intervalo de clic comenzar en el destino. Cancelar durante la preparación deja allí el cursor y descarta clics pendientes.

| Inicio | Entre vueltas | Pulsos antes de iniciar en 3/4 | Pulsos antes de volver a A en 3/4 |
|---|---|---|---|
| 0 | Cualquier preferencia | 0 | 0 |
| 2 | No contar | 6 | 0 |
| 2 | Contar otra vez | 6 | 6 |

El clic durante la música es independiente. No duplicar el ataque de inicio entre los dos modos. Reanudar desde pausa no repite la entrada. Un cambio de cantidad durante la preparación se aplica en la siguiente entrada y se anuncia. El conmutador rápido recupera el último valor positivo. La métrica y duración de pulso proceden del destino, incluso si el compás previo tenía otra métrica. Para anacrusa se proponen compases preparatorios completos y, después, la anacrusa escrita, sin rellenarla. Si el bucle empieza a mitad de compás, la cuenta dura lo mismo y conduce a esa nota: ante el pulso 3 de un 4/4 se cuenta 3, 4, 1, 2, con el acento en el 1. Ver F25 para vídeo.

### F09 · Cambiar velocidad, altura y fuente

**O07, O08, O11.** La demo distingue porcentaje, BPM de práctica, fuente y transporte de la notación. Los accesos vistos fueron 15, 25, 50, 75, 100, 125, 150 y 175 %. **D06.** Se anuncia variación de velocidad manteniendo la altura y modificación de altura en síntesis.

**P.** 1. Escribir el BPM o el porcentaje en el propio control de la barra, o usar − y + para variar un BPM. Los dos números se actualizan juntos. Mientras se escribe no se corrige el texto. Un valor fuera de rango se descarta al salir del campo. El panel añade un deslizador, que nunca es la única forma de cambiarlo. 2. Mostrar en el panel el tempo escrito y el efectivo, con accesos rápidos a porcentajes. Al cambiar de sección conservar la proporción. 3. En un control separado elegir semitonos y si afecta a escucha o también a presentación. 4. Si una digitación no es viable indicar el conflicto. 5. Restaurar los valores de ensayo sin editar la obra. Al cambiar de fuente, indicar qué funciones siguen disponibles y pausar si falta correspondencia temporal.

### F10 · Elegir pistas y preparar el acompañamiento

**O10, O14.** El mezclador separa el instrumento sonoro de la descripción musical. El audio original puede agrupar partes. **D01.** La selección automática puede pasar a otra parte elegible durante descansos de la actual.

**P.** 1. Abrir el mezclador y elegir foco y partes visibles. 2. Ajustar el volumen de cada instrumento bajo su nombre con deslizador, teclado o valor numérico de 0 a 100 %. El nombre de cada pista se lee entero, en las líneas que necesite, sin depender del puntero. El valor inicial es 50 y equivale al nivel de la partitura, así que se puede subir uno, hasta el doble, sin bajar los demás. Dos interruptores en la parte superior muestran u ocultan los deslizadores de volumen y de panorama de todas las pistas. Ocultarlos conserva sus valores, que se leen junto al instrumento si no son los normales. Ofrecer restablecimiento individual. 3. Probar solo y silencio, que se excluyen entre sí en una fila y conservan su nivel. 4. Ajustar por separado el volumen general de todos los instrumentos, el metrónomo, los avisos y el maestro local. El volumen general de instrumentos conserva la proporción entre pistas y tiene su propio silencio. 5. Mostrar por qué una pista está inaudible, incluso si su volumen es cero. 6. Guardar los niveles por arreglo en este dispositivo y ofrecer restablecer la mezcla.

Dos pistas con el mismo timbre son independientes. Un cambio de instrumento escrito dentro de la pista mantiene el volumen de esa pista. La selección, el cambio de foco automático, la visibilidad y el dispositivo de entrada no modifican la mezcla. Si una grabación local solo contiene una mezcla, ofrecer un control de fuente. El volumen general de instrumentos no actúa sobre grabaciones ni vídeo. En YouTube usar el volumen del reproductor oficial y mantener clic y avisos locales separados.

**P · Panear un instrumento.** En el mezclador, ajustar el control «Panorama» de la pista durante la reproducción o en pausa. Mostrar la posición como «Izquierda 60», «Centro» o «Derecha 60». Permitir arrastrar, ajustar con flechas y volver al centro con un botón accesible. Al centrar, mantener el volumen. El cursor, el tempo y las demás pistas siguen igual.

**Ejemplo de ensayo.** Colocar Guitarra 1 en Izquierda 60, Guitarra 2 en Derecha 60 y Bajo en Centro. Aislar una guitarra y recuperar el conjunto sin perder su posición. Conservar al centro el clic, la cuenta de entrada y la guía de voz. Si la salida es mono, conservar el ajuste y avisar cuando se conozca la limitación. No ofrecer separación por instrumentos sobre un vídeo o una mezcla ya sumada.

### F11 · Registrar un pasaje aprendido y preparar la vista

**O09, O11.** Hay una marca de aprendizaje a nivel de compás y controles de presentación, latencia y barra. **?** No se comprobó si la marca pertenece a una pista concreta.

**P.** 1. Seleccionar uno o más compases de la pista. 2. Marcar o desmarcar como aprendidos. 3. Saltar al siguiente pendiente y mostrar avance por pista. 4. Si la música de un pasaje cambia, pedir revisión de esa marca. Guardar preferencias visuales y compensación por dispositivo aparte de la notación. El afinador es una herramienta opcional y no se inicia al abrir una canción.

<a id="escritura"></a>

### F12 · Entrar en escritura y configurar pistas

**P · Cambio de modo.** Entrar con el lápiz o `E` en la posición de ensayo. Mostrar pista, voz y estado del borrador. El [recorrido y los atajos de escritura](02b-editor-y-atajos.md#escritura) se aplican a F12–F17. Al salir con `E`, recuperar los controles de ensayo y conservar los cambios.

**O12, O14.** El editor pudo abrir un borrador anterior. En el mezclador se abrió el formulario de alta, se alternó entre familias y se canceló. **D03.** El sonido de cuerdas dobles puede conservar el mismo número de líneas.

**P.** 1. Mostrar versión base y borrador, si existe. Ante discrepancia seguir F17. 2. Añadir, editar o duplicar una pista. Elegir familia, instrumento, nombre y preescucha. 3. Para cuerdas, definir orden, alturas, trastes, afinación predefinida o personalizada, cejilla total o parcial y duplicación sonora. En percusión usar kit y mapa. En teclado elegir pentagramas. 4. Validar las notas existentes antes de reducir cuerdas o trastes. 5. Aplicar a la pista o cancelar. Para eliminarla mostrar el impacto, confirmar y permitir deshacer.

**P · Instrumentos y banco de sonidos.** Buscar y elegir un timbre por nombre o familia en el catálogo, preescucharlo y aplicarlo a la pista. Mostrar el estado de preparación del banco local y los timbres no disponibles. Conservar el instrumento solicitado si falta el recurso y ofrecer una alternativa explícita. Al abrir un arreglo importado, mantener la asignación sonora por pista siempre que pueda representarse. R66–R67.

**D03 · Variante de cuerdas dobles.** La ayuda contempla guitarras de cuatro a diez cuerdas. Para aplicar ese timbre desde el principio se configura la pista o la afinación inicial. Para cambiarlo más tarde se elige un pulso y se modifica el instrumento desde allí. Este intervalo documentado solo se refiere a esa función.

### F13 · Introducir y desplazar notas

**P · Acceso al editar.** Abrir la barra contextual con un clic en la celda activa o `Mayús+Intro`. Permitir fijarla abajo. Buscar acciones con `Ctrl+K`. Indicar si se actuará sobre una nota, un pulso, un intervalo o compases de todas las pistas. La selección de escritura es independiente del bucle A–B.

**O13.** La barra contextual se puede fijar y distingue acciones sobre nota, pulso y compás. **D03.** Se documentan selección por clic, flechas, dígitos y borrado. No se teclearon notas en el borrador encontrado.

**P.** 1. Elegir pista, voz, compás, posición y cuerda. 2. Introducir el traste, incluyendo cero o dos cifras. Confirmar el valor antes de avanzar. 3. Añadir otra cuerda en el mismo instante para formar un acorde. 4. Mover en el tiempo, cambiar traste u octava o cambiar de cuerda eligiendo conservar altura o traste. 5. Validar el destino. Un valor imposible deja el original. 6. Borrar una nota no borra las demás. Si se vacía el pulso, queda silencio con la duración previa.

### F14 · Editar ritmo y voces

**P · Duración.** Con «Invertir atajo +/−» activo, `+` pasa de negra a corchea y `−` de negra a blanca. Desactivarlo intercambia ambas teclas. En Ensayo siguen ajustando la velocidad. Consultar [ritmo, silencios y voces](02b-editor-y-atajos.md#ritmo-silencios-y-voces).

**O13, D02.** Hay figuras de 1/1 a 1/64, puntillo y doble puntillo, silencio, ligaduras de nota o pulso, calderón, grupos irregulares y voces. La presencia de un botón deshabilitado no revela toda su regla de habilitación.

**P.** 1. Elegir voz. 2. Insertar un evento antes o después del actual y definir figura. 3. Aplicar modificadores o agrupar eventos indicando cuántos ocupan el tiempo de cuántos. 4. Ligar alturas compatibles, incluso a través de una barra. 5. Comprobar la duración de cada voz por separado. 6. Mostrar cuánto falta o sobra y ofrecer completar silencios o revisar la selección. Guardar un borrador incompleto sin ocultar el conflicto.

### F15 · Articular, anotar y cambiar la interpretación

**O13, D02.** Se observaron familias de acciones. La guía permite distinguir el alcance de cada símbolo. No se verificó la síntesis efecto por efecto.

| Selección propuesta | Opciones vistas en la barra o descritas en la guía |
|---|---|
| Nota o enlace | Nota fantasma o muerta, armónico natural o artificial, ligado ascendente o descendente, deslizamiento, estiramiento y retorno, vibrato, trino, tapping, apoyatura antes o sobre el pulso. |
| Ataque o conjunto | Púa ascendente o descendente, rasgueo, arpegio, trémolo, acento, staccato, resonancia, apagado con palma, palanca y técnicas percusivas. |
| Pasaje o posición | Dinámica, crescendo, diminuendo, pedal, cambio de instrumento, acorde, diagrama de escala, sección, texto y letra. |

**P.** 1. Seleccionar el objetivo. 2. Elegir técnica y parámetros pertinentes. 3. Señalar si necesita otra nota o un intervalo. 4. Separar visualmente efecto escrito de efecto audible. 5. Preescuchar, ajustar o deshacer. Los diagramas informativos no generan sonido.

### F16 · Construir la forma musical

**O13, O15, D02.** La barra ofrece inserción, corte, copia y duplicado de pulsos o compases, tempo, métrica, anacrusa, barra doble, swing, repetición y finales. Algunas operaciones indican expresamente que afectan a todas las pistas.

**P.** 1. Distinguir selección local de pulso y selección estructural de compás completo. 2. Insertar, duplicar, mover o retirar compases de forma coordinada. 3. Introducir cambios de tempo, métrica, sección, anacrusa o interpretación rítmica. 4. Definir inicio, fin y número de repeticiones y asociar las casillas a las pasadas. 5. Revisar el itinerario antes de escuchar. 6. Mostrar una propuesta de redistribución si cambia la métrica y aplicar solo tras confirmar. Advertir sobre bucles, progreso y sincronía afectados.

### F17 · Guardar, comparar y recuperar

**O12, O15.** Había acciones separadas de deshacer, rehacer, revertir y copiar, además de un aviso de base antigua. **D03.** La ayuda describe autoguardado, confirmación, comparación con la revisión anterior y reproducción de cada lado. Recomienda mantener abierta la edición ante fallos de guardado.

**P.** 1. Marcar el cambio como pendiente. 2. Guardar borrador y mostrar éxito solo al confirmar la escritura. 3. Ante fallo conservar el trabajo, ofrecer reintento o copia y advertir al cerrar. 4. Guardar una versión con nota opcional. 5. Comparar por pista y compás y escuchar cada estado. 6. Recuperar creando una versión nueva. Si cambió la base, abrir el borrador aparte, comparar o crear copia. Nunca descartar automáticamente. Distinguir deshacer una acción de desechar todo el borrador.

**D03 · Ruta documentada en la referencia.** Salir del editor, desplegar el panel del reproductor y abrir el historial. Elegir una fecha para contrastarla con su predecesora. Abrir la versión completa del lado deseado para escucharla. Para ensayar un borrador guardado se elige el borrador y luego el estado posterior a los cambios. La ayuda también distingue eliminar una tablatura propia en el editor de retirar la última revisión activa propia desde el historial. Para esta última indica confirmación y un plazo de 24 horas desde su envío. No se probó ninguna eliminación ni se propone ese plazo para el producto local.

**P · Histórico automático del archivo.** Petición propia. Cada cambio confirmado del archivo de Guitar Pro añade una entrada, sin que el músico tenga que guardar una versión. 1. Abrir el historial del arreglo. 2. Ver las entradas de la más reciente a la más antigua, con fecha, origen, archivo y estado de sincronización. 3. Escuchar o descargar cualquiera sin cambiar el archivo actual. 4. Restaurar una. Se añade como entrada nueva y las posteriores siguen disponibles. Una versión de R37 es una entrada con nombre o nota. El detalle está en [06 bis](06b-historico-archivos.md).

### F18 · Practicar con grabación y transcribir

**O05, O15, D05.** La página inicial ofrece enlace o audio. Se documentan ajustes de tempo y métrica iniciales, anacrusa, interpretación rítmica, digitación e instrumentos. El editor presenta herramientas de alineación y asistencia. No se enviaron archivos.

**P.** 1. Elegir un archivo local autorizado. 2. Señalar el primer pulso y puntos de correspondencia posteriores. 3. Comprobar el alineamiento al buscar y repetir. 4. Si cambia la estructura, marcar el tramo afectado y revisar los puntos antes de usarlo. 5. Como ampliación, generar un borrador separado con instrumentos elegidos y permitir corregirlo o descartarlo. Si falta el audio, mantener disponible la síntesis.

**D05 · Alcance instrumental documentado.** Los ajustes de transcripción distinguen detección automática y selección de partes. Se pueden plantear guitarras rítmica y solista por separado, bajo, batería, voz, piano, otros teclados, cuerdas y viento. Los parámetros observados en la documentación para transcribir no establecen los límites del editor manual.

### F19 · Importar, exportar e imprimir

**O06, O15.** Se observó sustitución desde Guitar Pro o MusicXML. **D03, D06.** Se describen salidas MIDI, Guitar Pro y MusicXML. También se anuncian MP3, WAV e impresión por página o completa. La disponibilidad de cada variante queda sin ensayar.

**P.** 1. Elegir archivo y comprobar integridad y compatibilidad. 2. Mostrar pistas, duración y elementos que se perderían. 3. Importar como nuevo documento por defecto. Sustituir solo con confirmación y copia recuperable. 4. Para salida elegir revisión, pistas, alcance y formato. 5. Previsualizar las páginas o la mezcla, informar de pérdidas y confirmar destino. Un error conserva el original.

**P · Primera importación para ensayo.** Elegir un archivo Guitar Pro autorizado, confirmar la lectura de la obra completa y pasar directamente a Ensayo con sus pistas, timbres y posiciones musicales. Seleccionar otra pista y escucharla en solo, reducir la velocidad y repetir un pasaje con entrada. Mostrar las limitaciones de las técnicas, sonidos o elementos importados. R41, R66–R68.

## Práctica guiada · P

Las siguientes pantallas son propuestas propias. Las referencias T se detallan en [01](01-alcance.md). La aplicación permite activar cada herramienta de forma independiente.

### F20 · Preparar la escucha

**T01–T02.** 1. En Ensayo elegir la pista que se va a tocar y la entrada de micrófono o instrumento. Mostrar qué parte se escucha como acompañamiento y cuál se evalúa. 2. Pedir acceso al iniciar la escucha. Seleccionar canal si el navegador lo expone, comprobar nivel de ruido en silencio y tocar notas de prueba. Indicar saturación, señal insuficiente o cortes. 3. Calibrar por combinación de entrada y salida, con ajuste manual y reinicio si se cambia de dispositivo. Separar el retardo del equipo de una ejecución adelantada o tardía. 4. Recomendar auriculares y ofrecer silenciar la parte objetivo de la síntesis. La monitorización de retorno queda apagada inicialmente. 5. Activar evaluación con indicador visible. Al detener la escucha liberar la entrada y descartar el audio temporal.

Si se deniega acceso, se desconecta el dispositivo o se pierde la marca temporal, continuar la práctica sin calificar el tramo afectado. Ofrecer reconectar y recalibrar. No reabrir el micrófono al cargar una canción.

### F21 · Preparar una grabación de referencia

**T02–T03, F18.** 1. Asociar una grabación local elegida por el músico e identificar si contiene una pista aislada o la mezcla completa. 2. Generar desde la tablatura el recorrido de notas, silencios, acordes y repeticiones. 3. Anotar puntos conocidos de coincidencia. Estimar ataques y contenido armónico de la grabación. Buscar la correspondencia con el recorrido escrito entre puntos fijados. 4. Presentar pasajes con retardos expresivos, omisiones, distinta estructura o coincidencia dudosa. Escuchar un fragmento, desplazar marcas y confirmar el mapa. 5. Elegir entre practicar contra el pulso escrito y seguir la interpretación grabada.

Una parte aislada puede aportar curva de afinación, momento de ataque y duración. En una mezcla usar los indicios fiables de pulso y armonía. Evitar atribuir al bajo una nota que podría ser de guitarra. Si un tramo no coincide, pedir revisión y mostrar explícitamente cuándo se usa solo la partitura. Una grabación distinta de la versión del vídeo requiere su propio mapa. No combinar tiempos de versiones incompatibles.

### F22 · Recibir feedback durante la interpretación

**T01–T03.** 1. Al iniciar, preparar los objetivos de la pista para la pasada y velocidad actuales. 2. Durante la cuenta mostrar la próxima entrada sin calificar. 3. Asociar el ataque captado a un objetivo cercano en el orden de interpretación. Mostrar pronto el adelanto o retraso. Actualizar la altura únicamente al disponer de muestras suficientes. 4. Sobre la tablatura presentar un indicador de ritmo y otro de altura con texto, por ejemplo «32 ms tarde» y «14 cents alto». Usar estados pendientes y no evaluables. 5. Cerrar el resultado al expirar la ventana del objetivo. Para duración, esperar al final de la nota si es discernible. 6. Al finalizar una vuelta resumir por compás, separar ritmo y afinación y ofrecer repetir la zona con dificultades.

**Ejemplo de doble referencia.** Una nota figura a 2,000 s en la rejilla, el intérprete de referencia ataca a 2,060 s y el músico a 2,080 s ya corregidos. Presentar +80 ms respecto a la rejilla y +20 ms respecto a la grabación. Solo la guía elegida determina la valoración. No mover la guía siguiendo los errores del músico.

**Casos musicales.** Una ligadura de prolongación no exige repicar. En un bend admitir una trayectoria en lugar de exigir inmediatamente el tono final. En notas muertas evaluar ritmo. En acordes y rasgueos evaluar al menos el ataque de conjunto y declarar cuándo no se distingue cada nota. No deducir cuerda, traste ni digitación exactos de una altura que pueda producirse en varias posiciones. Si se cuela el acompañamiento, el clic o la voz del aviso, marcar incertidumbre y proponer auriculares.

### F23 · Crear y reproducir cues

**P · Pista de guía.** Los cues tienen su propia línea de tiempo, alineada con los compases y separada de las pistas instrumentales. Al ensayar se oculta de forma predeterminada. El mezclador siempre conserva una fila «Guía» con visibilidad, silencio y volumen. El editor de cues despliega la línea y, al cerrarlo, recupera la vista anterior. Los indicadores breves sobre la tablatura se pueden activar aparte.

| Acción | Resultado |
|---|---|
| Ocultar la guía | Desaparece la línea de avisos. Los mensajes de voz siguen activos. |
| Silenciar la guía | Se detienen voces y tonos. Los avisos visuales habilitados siguen visibles. |
| Silenciar el bajo o poner la guitarra en solo | Se mantiene la guía, incluso si el aviso está asociado al bajo. |
| Desactivar un cue | Ese aviso deja de mostrarse y sonar durante el ensayo. Se conserva atenuado en el editor. |

**T04.** 1. Seleccionar sección, compás, pulso o nota. Elegir un aviso general o para una pista. 2. Escribir un mensaje propio, por ejemplo «Entrar con bajo». Elegir presentación visual, tono breve o voz local y preescucharlo. 3. Anticipar en pulsos, compases o segundos. Elegir primera pasada, todas o pasadas concretas. 4. Revisar dónde sonará al tempo actual. 5. Mostrarlo sobre la parte interesada y en una banda de avisos opcional. Editar en cualquiera de las vistas actualiza el mismo aviso. Permitir mover, duplicar, silenciar, cambiar volumen y eliminar con deshacer.

**Mensaje hablado.** Escribir el texto que se quiere oír, por ejemplo «Entra el bajo», elegir voz e idioma y pulsar preescucha. Como alternativa se puede adjuntar un clip de voz propio ya grabado. El nombre visual puede ser más corto que la frase hablada. Mostrar duración y margen antes del destino. Si la voz no cabe, proponer adelantarla o abreviar el mensaje. Si se ensaya sin resolverlo, usar el tono breve si cabe y está habilitado o mostrar un aviso visual. No solapar frases ni iniciarlas después de su destino.

**Ejemplo.** A 120 BPM, dos negras de antelación dan 1 s. Una frase de 0,7 s empieza en el tercer pulso del compás anterior de 4/4 y deja 0,3 s libres. A 75 % de velocidad el margen crece. La voz mantiene su duración y tono naturales. El metrónomo puede seguir marcando el pulso durante la locución.

**Importación.** En el asistente de Guitar Pro, previsualizar las secciones y textos que el lector recupere con posición. Una sección puede sugerir un aviso general. Un texto de pista puede sugerir uno local. Permitir seleccionar textos o reconocer el prefijo opcional propio «[cue]». No leer en voz alta cualquier anotación ordinaria. Si faltan posición o pista mostrar el candidato pendiente y no activarlo. Conservar el texto original y evitar duplicar avisos al reimportar. Guardar sonido, voz, antelación y reglas de vuelta en el documento local. Informar de pérdidas al exportar.

**Disparo.** Calcular el aviso recorriendo hacia atrás los pulsos reales desde el destino. Una anticipación en segundos se mantiene al variar la velocidad. Los avisos en pulsos o compases siguen la música. Si caen en la cuenta se permiten durante ella. Si se empieza demasiado tarde, mostrar el aviso visualmente sin una locución fuera de tiempo. No acumular voces al saltar de posición. Una pausa no rearma avisos ya emitidos. Una nueva vuelta rearma solo los que correspondan.

### F24 · Sincronizar el metrónomo con YouTube

**T05–T06.** 1. Activar voluntariamente el modo conectado e introducir la dirección del vídeo. Mantener el reproductor oficial visible en una [esquina](#barra-de-ensayo), a 356 × 200 píxeles en escritorio y nunca por debajo de 200 × 200. 2. Asociar el primer pulso y al menos otro punto de referencia a tiempos visibles del vídeo. Añadir marcas donde cambien tempo, sección o estructura. Para repeticiones indicar la pasada. 3. Preescuchar al principio, en el centro y al final del tramo. Ajustar desplazamiento y corregir el mapa si deriva. 4. Activar el clic independiente cuando el intervalo esté cubierto por un mapa validado y el reproductor avance de manera estable. 5. Consultar posición y velocidad efectivas, programar los próximos clics con el reloj de audio y corregir la proyección periódicamente.

**Escuchar la grabación (R76, R77).** «Listen» coloca las marcas y mide los bends de la pista elegida. Con un archivo de audio lee sus datos. Con YouTube el navegador pide compartir la pestaña con su sonido, solo en Chrome y Edge de escritorio. Se oyen dos partes de 20 segundos, cerca del principio y del final. Si el tempo no es constante se añaden partes de 10 segundos donde hay más duda. Después se pueden medir los pasajes sugeridos, la selección de la tablatura o la pista completa. Se incluyen las notas normales y las distintas pasadas de un compás. El audio se procesa por bloques con contexto a ambos lados. Las marcas se revisan y corrigen como las puestas a mano.

El panel enseña los pasos (buscar los tiempos, elegir qué medir, escuchar las partes elegidas y medir), cuál está en marcha y cuál viene después, con una barra y un reloj que siguen al vídeo. Mientras suena, el vídeo no admite clics ni atajos y debajo se dice que se está escuchando, con un botón para parar. Antes de medir se eligen las partes de hasta cuatro compases seguidos. Vienen marcadas las que tienen técnicas pendientes de medir, salvo las que solo tienen vibratos demasiado cortos para oírse, y se ve cuánto tiempo hay que escuchar. Son de la pista que se está viendo. Las partes se marcan sobre la tablatura: rellenas las elegidas, a trazos las demás, y resaltada la que se señala en la lista o la que se está escuchando. Lo medido se borra por partes o entero desde la misma lista, y se puede volver a medir. Lo oído de un vídeo queda en el navegador: escuchar otra vez no vuelve a reproducirlo ni a pedir la pestaña, y se libera en Ajustes › Almacenamiento local. Cada compás se busca hasta 0,84 s antes o después de lo escrito, porque un solo libre se adelanta o se retrasa.

**Tap sync.** En el editor, la forma principal de crear las marcas es tapear de oído. 1. Elegir qué se tapea: el pulso, la caja, el bombo o las notas de una pista. 2. Situar el vídeo unos segundos antes de la canción y tapear unas 8 veces la primera sección. Se pueden saltar pulsos o notas. 3. Al parar, el resultado suena solo con el clic. Corregir si se empezó en otro pulso o si el clic va algo antes o después. Esa corrección se aplica a las tomas siguientes. 4. Tapear la última sección, a la que el vídeo salta por sí mismo. El resto se calcula con los tempos y las repeticiones de la partitura. 5. Tapear otra sección solo si suena desviada o si la aplicación avisa de que el vídeo va ahí a otro tempo. Con tempo libre se guarda cada compás tal como se tapeó. Las marcas a mano quedan en el ajuste fino.

**Al cambiar el estado.** Pausar, esperar por carga, saltar o cambiar de velocidad invalida los pulsos programados que dependan del tiempo anterior. Esperar confirmación del reproductor y volver a alinear desde su posición real. Si no se recupera una referencia estable, silenciar el clic y suspender la valoración temporal con aviso visible. No bloquear la lectura. Si el vídeo no se puede insertar o no hay conexión, ofrecer síntesis o grabación local. No asignar una velocidad que el reproductor no haya aceptado.

### F25 · Combinar vídeo, cuenta, cues y micrófono

1. Elegir el intervalo A–B del vídeo y verificar que ambas marcas pertenecen al recorrido correcto. Situar el reproductor en pausa cerca de A. Si no está listo, mostrar espera antes de contar.
2. Ejecutar la preparación local de F08 y los avisos que correspondan. No reproducir la música de la aplicación ni puntuar al músico durante esa preparación.
3. Solicitar reproducción al terminar. Verificar posición y avance reales. Si el inicio queda desfasado, avisar, inhibir la valoración del comienzo y ofrecer repetir la entrada o engancharse en el siguiente pulso fiable. Si hace falta un gesto de reproducción, solicitarlo antes de intentarlo de nuevo. No prometer que el vídeo arranque exactamente con el último intervalo del clic.
4. Mientras se reproduce, vídeo, tablatura, cues y evaluación comparten el mapa validado. La vuelta termina en B. Suspender clic y evaluación, volver a A y verificar la nueva posición antes de aplicar la cuenta de vuelta. Etiquetar como no evaluables los intervalos de espera.
5. Para una repetición que exija continuidad exacta, ofrecer la fuente local alineada o síntesis. Cambiar de fuente es una decisión explícita del músico.

### F26 · Llevar el proyecto a otro navegador y ensayar sin conexión

**P.** 1. Abrir vía HTTPS o en un servidor local de desarrollo. Comprobar si están disponibles los recursos esenciales y el banco de sonidos. 2. Cuando estén verificados, indicar que se puede ensayar sin conexión. La instalación como aplicación es opcional. 3. En Biblioteca exportar un paquete .gpc con el arreglo, versiones, borrador, niveles, patrones de rasgueo y cues. Mostrar las referencias externas y seleccionar qué grabaciones propias incluir. 4. En otro navegador importar el archivo y validar versión, integridad y espacio antes de confirmar. 5. Abrir una copia independiente, conservar los volúmenes y panoramas y recalibrar el audio del dispositivo nuevo. Si faltan recursos, informar cuáles y mantener el documento intacto.

### F27 · Guardar los cues en un fichero o llevarlos a Guitar Pro

**P · T04, T07–T09.** Desde el editor o la banda de avisos, elegir la versión o el borrador y revisar el número de cues generales, de pista, silenciados y pendientes. El valor inicial es guardar todos los avisos de la versión elegida.

1. **Guardar proyecto con cues.** Proponer un nombre como «Patio de sal.gpc». Aplicar F26 y guardar los avisos completos, incluso los desactivados, en un solo archivo. Si se puede escribir una copia .gp, incorporarla e indicar cómo extraerla. Si falla solo esa conversión, permitir conservar el proyecto íntegro e indicar claramente que falta la copia de intercambio.
2. **Exportar para Guitar Pro.** Proponer «Patio de sal.gp» como archivo independiente. Colocar cada aviso en el destino musical al que se refiere, no en el instante anticipado en que se escucha. Un ejemplo de texto visible es «[cue] Entra el bajo · 2 pulsos antes · vuelta 2». El archivo debe abrirse sin necesitar el .gpc.
3. **Elegir presentación.** Proponer por defecto una pista de guía con silencios y anotaciones, sin notas sonoras, que se pueda ocultar en la vista multipista de Guitar Pro. Como alternativa, situar los textos junto a la parte correspondiente. No presuponer que el programa externo la abrirá oculta ni que reproducirá la voz. Conservar secciones y textos musicales existentes. Si dos mensajes coinciden, mostrar ambos en orden estable. Nunca sustituir una indicación previa.
4. **Revisar el resultado.** Mostrar cuántos avisos se representan exactamente, cuáles se aproximan y cuáles quedarían fuera. Un destino no representable debe poder corregirse o excluirse de forma explícita. Ante una pérdida, ofrecer guardar también el proyecto completo. Cancelar deja intactos los originales.
5. **Reabrir.** Para .gpc, recuperar directamente el proyecto y sus avisos sin interpretar otra vez los de la copia .gp incluida. Para .gp, ofrecer los textos identificados en el asistente de F23. Si una posición o identidad es ambigua, solicitar revisión y evitar duplicados. Un cambio de tempo recalcula los disparos por posición musical.

### F28 · Practicar el rasgueo por compás

**P · Guía de púa.** En Ensayo, abrir para la pista enfocada una vista compacta en una [esquina](#barra-de-ensayo), independiente de la tablatura. Mostrar el compás actual, la procedencia del patrón y la secuencia completa de golpes con ↓ para abajo y ↑ para arriba. Distinguir las posiciones sin golpe. Resaltar el pulso actual y avanzar con el transporte al cambiar de velocidad, saltar, repetir o volver al inicio del bucle. En pausa, mostrar la posición seleccionada. Cambiar de pista actualiza la guía.

![Guía de rasgueo en 4/4 con ocho posiciones, flechas de dirección y cursor sobre el segundo pulso](guia-rasgueo.png)

**Lectura del compás.** Mostrar una fila de casillas sobre fondo oscuro. En 4/4 con corcheas, rotular la cuenta «1 & 2 & 3 & 4 &» y marcar los pulsos principales bajo la fila. Usar ↓ sobre casilla rellena para bajar, ↑ sobre casilla con contorno para subir y un punto tenue para las posiciones sin golpe. La dirección no depende solo del color. El cursor es una línea vertical fina que cruza el centro de cada casilla cuando suena su golpe. Se desliza de forma continua con el transporte. Tras el último golpe sale por la derecha y entra por la izquierda en el compás siguiente, sin detenerse. Deja visible el símbolo. La guía se ensancha hasta 640 píxeles en compases con muchos golpes. Si no caben, la fila sigue en otra línea. La imagen conserva la disposición de la fila, con los colores y el cursor anteriores. Adaptar la cuenta a la métrica y subdivisión elegidas.

**Digitación.** Junto al nombre del acorde actual, situar un botón con un icono de diapasón y el nombre accesible «Ver digitación». Al pulsarlo, abrir un diagrama compacto sobre la guía, manteniendo visible la fila de golpes. Mostrar cuerdas, trastes, cuerdas al aire y apagadas, y números de dedos cuando estén indicados. Usar el diagrama escrito o las posiciones de la tablatura. Si solo se conoce el nombre del acorde, o la tablatura solo tiene una o dos de sus notas, mostrar la posición habitual e identificarla como tal. Hay archivos que repiten el mismo diagrama en todos los acordes: ese diagrama se ignora si no corresponde al nombre. Otros escriben parte de los acordes como texto suelto: en una pista que ya tiene acordes, se muestran y se consultan como los demás. Si faltan posiciones, indicar «Digitación no disponible». Con el diagrama abierto, actualizarlo al cambiar de acorde, incluso dentro del mismo compás. Cerrar con el mismo botón o Escape sin interrumpir el ensayo.

**Resolución por compás.** Usar primero el patrón personalizado asignado a esa pista y compás. Si falta, leer las indicaciones de dirección de púa y rasgueo de Guitar Pro en sus posiciones originales. Si son parciales, completar los ataques restantes por inferencia y mostrar ambas procedencias. Sin indicaciones, inferir todo el patrón. Mantener la fase de la alternancia aunque una indicación escrita cambie un golpe.

**Inferencia.** Empezar cada compás con ↓ y alternar ↓ ↑ por posición de la rejilla, incluidos silencios y prolongaciones. Tomar como unidad inicial la del denominador de la métrica y subdividirla hasta representar los ataques del compás. Permitir elegir negra, corchea, semicorchea u otra subdivisión compatible. Contar un ataque simultáneo de varias cuerdas como un golpe. Una blanca sobre una rejilla de negras ocupa ↓ ↑, con un único ataque en ↓. La siguiente negra vuelve a caer en ↓. Para subdivisiones irregulares, conservar las posiciones exactas y permitir ajustar la guía.

**Línea de altura (R77).** Comparte la esquina con la guía de rasgueo y tiene su propio botón. La línea avanza con la música y muestra la altura sobre el traste, en tonos. Lo medido va en color y lo escrito, a trazos. Los huecos breves estimados aparecen con puntos. Las barras bajo la curva muestran las duraciones escritas y medidas. Las notas simultáneas ocupan filas distintas. El cursor sigue los intervalos medidos y la guía indica el tiempo de solape o la incertidumbre de sus extremos. Debajo se leen la altura y la velocidad del bend y de la bajada, la frecuencia y la amplitud del vibrato, el trémolo y lo que no coincide con la tablatura. Sin medidas muestra solo lo escrito.

**Personalización.** Definir y nombrar un patrón antes de asignarlo. Empezar desde cero, generar una secuencia alternada a partir de los pulsos o copiar las indicaciones importadas con sus huecos completados. Cambiar direcciones, añadir golpes o dejar huecos para simplificar el ejercicio. Previsualizar y asignar el patrón a uno o varios compases compatibles. Editar el patrón común para todas sus asignaciones o duplicarlo para variar un solo compás. Retirar una asignación recupera la guía automática de ese compás. La guía afecta solo a la práctica visual. Guardar definiciones y asignaciones en el .gpc.


## Atajos de referencia y conflictos

Consultar el [catálogo completo por contexto](02b-editor-y-atajos.md#editor). En Learn MyTabs prevalecen la [barra de ensayo](#barra-de-ensayo) y la [tabla de conflictos de escritura](02b-editor-y-atajos.md#escritura).

**D01, D03, O06–O15.** En el lector se indican Espacio para transporte, Retroceso para volver, flechas para navegar, T para pistas, S para velocidad, L para bucle, Mayús con flechas horizontales para el extremo derecho, C para entrada, N para metrónomo, M para silencio y Alt+M para solo. La demo muestra V para fuente y K para transporte tonal. La ayuda describe E para editar, Mayús+N para vista compatible, Alt+L para leyenda de batería y P para imprimir.

**P.** Aplicar una jerarquía de foco. Un campo de texto recibe primero las teclas de escritura. Después manda el diálogo abierto y después el modo activo. En escritura, Retroceso afecta a la nota, L puede ligar y S puede indicar deslizamiento. Ofrecer equivalentes visibles y una lista de teclas contextual. Escape cierra una capa sin descartar música.
