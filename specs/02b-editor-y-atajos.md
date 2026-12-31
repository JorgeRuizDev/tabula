# 02 bis · Editor de tablatura y atajos

[Flujos F12–F17](02-flujos.md#escritura) · [Requisitos R24–R38 y N04](03-requisitos.md) · [Pruebas](05-criterios-aceptacion.md) · [Fase 9](09-plan-fases.md#fase-9) · [Fase 10](09-plan-fases.md#fase-10)

[Comportamiento local](#escritura) · [Atajos del editor](#editor) · [Controles generales](#general) · [Reproductor](#reproductor) · [Otras vistas](#otras-vistas) · [Fuentes y límites](#fuentes)

<a id="escritura"></a>

## Escritura en Learn MyTabs · P

**Objetivo.** Corregir un pasaje y volver a ensayarlo sin perder la pista, el punto de escucha ni el borrador. Estas reglas desarrollan F12–F17. El catálogo de Songsterr que sigue permite consultar las teclas de referencia. El estado de implementación se mantiene en [08](08-seguimiento.md).

### De la escucha al borrador

1. **Entrar.** Pulsar `E` o el lápiz en la tablatura. Conservar la pista, el compás, la fracción y la pasada. Distinguir el cursor de escritura, el de reproducción y el bucle A–B. Identificar versión base, voz activa y estado de guardado.
2. **Apuntar.** Un clic sitúa el cursor en una cuerda y una posición de la voz. Las flechas horizontales recorren eventos, las verticales cambian de cuerda. Cada columna puede contener una nota, un acorde o un silencio. Su figura determina cuánto tiempo ocupa. El número de compás selecciona el compás entero.
3. **Escribir.** Introducir `0` para una cuerda al aire o una o dos cifras para el traste. En la misma columna, cambiar de cuerda y escribir otra cifra forma un acorde. Confirmar la entrada antes de mover el cursor. Un destino imposible conserva el dato previo y explica el límite. La temporización para distinguir dos cifras sigue abierta en [Q10](06-preguntas-abiertas.md).
4. **Dar ritmo.** Elegir figura, puntillos, silencio o grupo. Comprobar cada voz por separado. Por ejemplo, dos negras, dos corcheas y un silencio de negra completan 4/4 aunque una de las negras sea un acorde de tres cuerdas. Una ligadura de prolongación suma tiempo sin otro ataque. `H` expresa una técnica distinta.
5. **Oír y volver.** Preescuchar el borrador con Espacio. Deshacer y rehacer restauran la selección y el cambio completo. `E` vuelve al ensayo conservando el borrador y los ajustes de práctica. Si una edición de forma invalida el bucle o las marcas de audio, señalar el tramo que requiere revisión según F07 y F18. Aplicar [F17 y el histórico local](06b-historico-archivos.md) al guardar o recuperar.

### Barra contextual y ayuda

Con el cursor en la tablatura, hacer clic en la celda activa o pulsar `Mayús+Intro` abre la barra contextual. Permitir fijarla abajo sin reducir el ancho de la partitura. Reservar el inspector para parámetros de la acción elegida. Mostrar el objetivo de cada operación, su tecla efectiva y el motivo si está deshabilitada. En la barra, las flechas navegan, Intro o Espacio activan y Escape cierra un nivel y devuelve el foco al origen.

`Ctrl+K` o `⌘+K` permite buscar acciones por nombre o tecla en el modo activo. La lista, la ayuda al enfocar y la ejecución usan las mismas asignaciones. Una acción disponible sin combinación muestra «Sin atajo». Ofrecer el mismo acceso por puntero y tacto, también si el navegador intercepta una tecla.

### Qué recibe cada pulsación

Primero recibe la entrada el campo o control con foco, después el menú o diálogo, después el modo activo. Una tecla consumida ejecuta una sola acción. Una orden de escritura deshabilitada no pasa al reproductor. El editor de sincronización de F24 conserva sus propios gestos.

| Tecla | [Ensayo local](02-flujos.md#barra-de-ensayo) | Escritura local sobre la tablatura |
|---|---|---|
| `E` | Entrar en escritura | Volver al ensayo |
| `←` / `→` | Compás anterior o siguiente | Pulso anterior o siguiente |
| `↑` / `↓` | ↑ reproduce la selección | Cambiar de cuerda |
| `Mayús+←/→` | Ajustar fin del bucle | Extender o reducir la selección por pulsos |
| `Ctrl+Mayús+←/→` | Ajustar inicio del bucle | Extender o reducir la selección por compases |
| `+` / `−` | Variar la velocidad de práctica | Cambiar la figura del pulso según la preferencia local |
| `Retroceso` | Volver al inicio | Borrar la nota. Al vaciar el pulso queda un silencio de igual duración |
| `L` / `S` | Bucle / reproducir desde las primeras notas | Ligadura / deslizamiento ligado |
| `C` / `F` | Cuenta de entrada / seguir cursor | Clonar hasta fin de compás / calderón |
| `Espacio` | Reproducir o pausar | Preescuchar o pausar el borrador |

Mantener en Ensayo `V` para velocidad, `Mayús+C` para configurar la entrada y `Mayús+N` para configurar el metrónomo. Las asignaciones actuales se pueden consultar en [shortcuts.ts](../frontend/src/practice/shortcuts.ts). En Escritura, reservar las combinaciones de las funciones aún pendientes para evitar acciones inesperadas.

**Duración.** Ofrecer «Invertir atajo +/−» en los ajustes del editor. Con la opción activa, `+` acorta y `−` alarga como en la sesión estudiada. Desactivada, `+` alarga y `−` acorta. Guardar la preferencia por dispositivo y actualizar la ayuda de inmediato. Cambiarla no altera la partitura, el tempo ni el historial.

### Alcance de la entrega

| Fase | Aplicación del catálogo al producto local |
|---|---|
| 9 · R26–R28, R35–R36 | Adoptar las teclas de navegación, selección, entrada, movimiento, edición de pulsos, duración, tresillo, ligadura, deshacer y rehacer para las operaciones de estos requisitos. Diferenciar borrar nota de eliminar pulso. Incorporar la ayuda contextual y comprobar los conflictos con Ensayo. |
| 10 · R24, R30, R32 | Completar las técnicas básicas y las operaciones estructurales. Distinguir la copia de pulsos de una pista de la copia de compases en todas las pistas. Mostrar el alcance antes de aplicar y deshacer el conjunto en un solo paso. |
| 11–13 | Aplicar los atajos correspondientes al incorporar comparación local, accesibilidad, voces adicionales, notación avanzada y otras ampliaciones según [el plan](09-plan-fases.md). |

Las funciones de plataforma, publicación, moderación y experimentos de Songsterr quedan como referencia. Las variantes de pegado, propagación a compases similares y demás operaciones sin requisito local se documentan para consulta. Por sí solas no amplían el alcance de las fases.

---

<a id="editor"></a>

## Catálogo de Songsterr · Editor

**Referencia de escritorio del 29 de diciembre de 2026.** Las tablas agrupan 146 acciones públicas de edición. Una fila puede reunir varias acciones o varias teclas para una misma acción. Las teclas dependen de la selección, del instrumento y de la vista. Los signos pueden variar según la distribución de teclado.

- **Windows.** Mayús equivale a Shift, Ins a Insertar y Supr a Delete. Las alternativas se separan con «/». Los intervalos de cifras incluyen ambos extremos.
- **Mac.** En las combinaciones habituales usar ⌘ por Ctrl y Opción por Alt. Para insertar, usar las opciones con Alt en lugar de Ins. Las excepciones se indican en las tablas. Los finales alternativos usan Control en Mac.
- **Menú sin tecla directa.** Para elegir una figura concreta de redonda a semifusa se puede usar la barra. También se vieron crescendo, diminuendo, raspado de púa, rasgueo automático, pedal de resonancia, swing y notación slash sin combinación pública propia en el catálogo revisado.

### Cursor y selección

| Atajo | Acción |
|---|---|
| `Mayús+Intro` | Abre el menú contextual en el cursor. Dentro del menú, navega con las flechas y elige con Intro o Espacio. |
| `←` / `→` | Pulso anterior o siguiente. Al avanzar con → desde el final de la pista puedes crear un compás. |
| `Intro` | Avanza al siguiente pulso durante la edición. |
| `↑` / `↓` | Cambia de cuerda en la misma posición rítmica. |
| `Ctrl+←` / `Ctrl+→` | Salta al compás anterior o siguiente. |
| `Inicio` / `Fin` | Primer o último pulso del compás actual. |
| `Mayús+←` / `Mayús+→` | Ajusta la selección por pulsos hacia la izquierda o derecha. |
| `Mayús+↑` / `Mayús+↓` | Otra forma de seleccionar por pulsos hacia atrás o adelante. |
| `Ctrl+Mayús+←` / `Ctrl+Mayús+→` | Ajusta la selección por compases. |
| `Ctrl+A` | Selecciona todo en el editor. |
| `Ctrl+Z` | Deshace la última operación. |
| `Ctrl+Y` / `Ctrl+Mayús+Z` | Rehace una operación. En Mac, ⌘+Mayús+Z. |

### Notas y desplazamiento

| Atajo | Acción |
|---|---|
| `0–9` | Escribe el traste. 0 es cuerda al aire. Pulsa dos cifras seguidas en la misma celda para un traste de dos dígitos. Se comprueba el máximo de la pista. |
| `Retroceso` / `Supr` / `Alt+Retroceso` / `Alt+Supr` | Elimina la nota o la selección. Si seleccionaste compases vacíos, puede quitar esos compases. Con Alt, borra y retrocede. |
| `Alt+←` / `Alt+→` | Mueve la nota a la izquierda o derecha. También puedes arrastrarla horizontalmente con Alt. |
| `Alt+↑` / `Alt+↓` | Cambia de cuerda ajustando el traste para conservar la altura, si es posible. También con Alt y arrastre vertical. |
| `Ctrl+Alt+↑` / `Ctrl+Alt+↓` | Cambia de cuerda conservando el número de traste. También con Alt+Mayús y arrastre vertical. En Mac usa Control y Opción. |
| `Alt+Mayús+↑` / `Alt+Mayús+↓` | Sube o baja un traste en la misma cuerda. |
| `Ctrl+Alt+Mayús+↑` / `Ctrl+Alt+Mayús+↓` | Sube o baja una octava. |
| `Mayús+K` | Abre la transposición de las notas seleccionadas. |
| `Alt+Mayús+I` | Activa o desactiva la sustitución de alturas sobre el ritmo existente. Función experimental, su disponibilidad depende de la cuenta y de la vista. |

### Ritmo, silencios y voces

| Atajo | Acción |
|---|---|
| `+` | Con la inversión activa, acorta un paso, por ejemplo de negra a corchea. Con «Invertir atajo +/−» desactivado se usa −. |
| `−` | Con la inversión activa, alarga un paso, por ejemplo de corchea a negra. Con «Invertir atajo +/−» desactivado se usa +. |
| `.` / `*` | Puntillo. Añade la mitad de la duración original. |
| `Ctrl+.` / `Ctrl+*` | Doble puntillo. Añade la mitad y un cuarto de la duración original. |
| `R` | Convierte el pulso en silencio. |
| `L` | Ligadura de prolongación de una nota. Sobre una nota se dirige al pulso siguiente. En un silencio puede tomar la nota anterior. |
| `Mayús+L` | Ligadura de todo el pulso o acorde. La dirección también depende de si partes de un silencio. |
| `F` | Calderón. |
| `Ctrl+Alt+Mayús+2–9` | Grupo irregular de 2 a 9 figuras. Para tresillo también sirve `/`. |
| `Ctrl+Alt+1–4` | Cambia a la voz 1, 2, 3 o 4 dentro de la pista actual. |
| `Alt+Mayús+D` | Abre las dinámicas, de ppp a fff. |

### Pulsos, compases y estructura

| Atajo | Acción |
|---|---|
| `Ins` / `Alt+E` | Inserta un pulso antes del actual. |
| `Alt+R` | Inserta un pulso después. |
| `Mayús+Retroceso` / `Mayús+Supr` | Elimina el pulso completo, incluidas las cuerdas que coinciden en él. |
| `Ctrl+Ins` / `Alt+Mayús+E` | Inserta un compás antes del actual. |
| `Alt+Mayús+R` | Inserta un compás después. |
| `Ctrl+Supr` | Elimina el compás. En Mac, ⌘+Retroceso. |
| `Mayús+B` | Corrige la duración del compás si procede. |
| `Mayús+T` | Cambia la indicación de compás, por ejemplo de 4/4 a 3/4. |
| `Mayús+M` | Edita el tempo escrito en la tablatura. |
| `Alt+Mayús+A` | Marca o desmarca la anacrusa, un compás inicial incompleto. |
| `Barra inversa (\)` | Doble barra de compás. |
| `[` / `]` | Coloca o quita el inicio o el final de repetición. |
| `Control+1–8` · solo Mac | Activa el final alternativo correspondiente. En Windows usa el submenú de finales. En Mac es Control, no ⌘. |
| `Mayús+Ins` / `Ctrl + Alt + (+)` | Añade o edita una sección, por ejemplo «Estrofa». En Mac, ⌘ y Opción junto con la tecla de suma. |
| `Mayús+I` | Cambia el instrumento o sonido a partir de la posición indicada. |
| `Mayús+C` | Autocompleta compases con IA a partir de lo editado y del audio original, cuando está disponible. |

### Copiar, pegar y propagar

| Atajo | Acción |
|---|---|
| `Ctrl+X` / `Ctrl+C` | Corta o copia los pulsos seleccionados en la pista actual. |
| `Ctrl+Mayús+X` / `Ctrl+Mayús+C` | Corta o copia los compases seleccionados en todas las pistas. |
| `Ctrl+V` | Pega desde el cursor. |
| `Ctrl+Mayús+V` | Pega insertando espacio y creando compases según haga falta. |
| `Ctrl+Alt+V` / `Ctrl+Alt+Mayús+V` | Pega solo el ritmo conservando las alturas. Con Mayús también solicita crear espacio. |
| `C` | Repite los pulsos seleccionados hasta llenar el compás. |
| `Alt+C` | Duplica el compás en el siguiente, en la pista actual. |
| `Alt+Mayús+C` | Duplica el compás en todas las pistas. |
| `Ctrl+E` | Aplica las ediciones a todos los compases coincidentes, incluidos los anteriores. |
| `Ctrl+Mayús+E` | Aplica las ediciones solo a coincidencias posteriores al compás actual. |

### Articulación y técnicas

| Atajo | Acción |
|---|---|
| `X` | Nota muerta o apagada. |
| `O` | Nota fantasma, entre paréntesis. Usa la letra O. |
| `P` | Palm mute, apagado con la palma. |
| `I` | Let ring. Deja sonar la nota. Se usa la letra i. |
| `;` / `:` | Acento normal o fuerte. |
| `!` | Staccato, articulación corta. |
| `H` | Hammer-on o pull-off según el sentido de las alturas en la cuerda. |
| `S` / `Alt+S` | Slide ligado o slide con nuevo ataque. |
| `Alt+B` / `Alt+N` | Slide de entrada desde abajo o desde arriba. |
| `Alt+O` / `Alt+U` | Slide de salida hacia abajo o hacia arriba. |
| `B` | Edita el estiramiento de la cuerda, o bend. |
| `Alt+T` | Trino. |
| `Y` | Armónico natural. |
| `Ctrl+Alt+Y` / `Alt+Y` | Armónico artificial. El catálogo admite ambas combinaciones. |
| `G` / `Ctrl+Alt+G` | Nota de gracia antes del pulso o sobre él. En Mac, G u Opción+G. |
| `Mayús+V` / `Alt+V` | Vibrato de mano izquierda leve o amplio. |
| `Mayús+W` | Edita la palanca de trémolo. |
| `W` / `Alt+W` | Vibrato con palanca leve o amplio. |
| `Mayús+F` / `Mayús+G` / `Mayús+H` | Trémolo de púa en corcheas, semicorcheas o fusas. |
| `Alt+P` / `Alt+L` | Wah abierto o cerrado. |

### Púa, rasgueo y percusión

| Atajo | Acción |
|---|---|
| `Mayús+D` / `Mayús+U` | Marca dirección de púa descendente o ascendente. |
| `Ctrl+D` / `Ctrl+U` | Rasgueo suave descendente o ascendente. |
| `Ctrl+Mayús+D` / `Ctrl+Mayús+U` | Arpegio descendente o ascendente. |
| `Mayús+R` | Rasgueado. |
| `)` | Tapping. |
| `$` / `&` | Slap o pop. |
| `Mayús+X` | Dead slap, golpe apagado. |
| `Alt+Mayús+F` / `Alt+Mayús+G` | Golpe con dedo o con pulgar. |

### Acordes, texto y otras vistas

| Atajo | Acción |
|---|---|
| `A` | Inserta o edita un acorde. |
| `Mayús+A` | Detecta y coloca un acorde a partir de las notas seleccionadas. |
| `Alt+F` | Recorre las digitaciones del acorde. |
| `Mayús+S` | Diagrama de escala. |
| `T` | Escribe una anotación. |
| `Alt+Mayús+L` | Abre el editor de letra. |
| `0–9` · batería | Introduce un golpe según el mapa de batería y el modo de entrada por línea, pista o kit. No hay una equivalencia única para cada número. |
| `1` / `0` · partitura | Añade o quita la nota con 1. Alterna el becuadro con 0. |
| `2` / `3` · partitura | Alterna bemol o sostenido. |
| `4` / `5` · partitura | Alterna doble bemol o doble sostenido. |

<a id="general"></a>

## Catálogo de Songsterr · General

### Ayuda y controles comunes

| Atajo | Acción |
|---|---|
| `Ctrl+K` | Abre o cierra la búsqueda de comandos. Escribe el nombre de la acción para encontrarla. |
| `Esc` | Cierra el panel o menú activo. Puede cancelar la selección según el contexto. |
| `Alt+Mayús+H` | Activa o desactiva las indicaciones visuales del teclado si están disponibles. |
| `Ctrl+P` | Imprime la canción desde el editor. |
| `/` | Busca canciones fuera del editor. Al editar, / aplica tresillo. |
| `Alt+Mayús+Q` | Abre el panel de grabación cuando está disponible. |

<a id="reproductor"></a>

## Catálogo de Songsterr · Reproductor

### Escucha y mezcla

| Atajo | Acción |
|---|---|
| `E` | Entra al editor o vuelve al reproductor. |
| `Espacio` | Reproduce o pausa. Doble clic sobre un pulso para arrancar ahí en el reproductor. |
| `Mayús+Espacio` | Reproduce desde el principio. |
| `Ctrl+Mayús+Espacio` | Vuelve a reproducir desde el último punto de arranque. |
| `V` | Alterna entre síntesis y audio o vídeo original. |
| `T` | Abre pistas y mezclador. |
| `Ctrl+Mayús+↑` / `Ctrl+Mayús+↓` | Pista anterior o siguiente. En Mac también se especifica Control. |
| `Alt+Mayús+0–9` | Cambia por número de pista desde 1. Para una pista de dos cifras, escribe ambas seguidas. |
| `M` / `Alt+M` | Silencia la pista o la escucha en solo, según la fuente disponible. |
| `C` / `N` | Activa la cuenta de entrada o el metrónomo. En la sesión observada el metrónomo requiere cambiar a síntesis. |
| `S` | Abre el panel de velocidad de práctica. |
| `Alt+A` / `Alt+D` | Disminuye o aumenta la velocidad en 1 BPM. |
| `Alt+1–8` / `Alt+9` | 1 pide el mínimo de la fuente. De 2 a 8 se solicitan 25, 50, 75, 100, 125, 150 y 175 %. Alt+9 solicita 200 % solo con permiso de sincronización de vídeo. No se probó. |
| `R` / `K` | R cambia el tono del audio. K abre la transposición de la notación. |

### Cursor, bucle y vistas

| Atajo | Acción |
|---|---|
| `P` | Imprime la canción. También disponible con Ctrl+P. |
| `Retroceso` | Vuelve al inicio del bucle activo o de la canción. |
| `←` / `→` | Retrocede o avanza el cursor. |
| `↑` / `↓` | Sube o baja una línea de la tablatura. |
| `L` | Activa o desactiva el bucle. |
| `Mayús+←` / `Mayús+→` / `Mayús+↑` / `Mayús+↓` | Acorta o alarga el bucle moviendo su extremo derecho. Mayús+↑ y Mayús+↓ son alternativas respectivas. |
| `Mayús+N` | Alterna tablatura y partitura en las pistas compatibles. |
| `Alt+Mayús+M` | Agrupa o despliega los silencios de varios compases. |
| `J` | Muestra u oculta el diapasón. |
| `Alt+L` | Abre la leyenda de batería. |
| `D` | Abre el historial de revisiones cuando está disponible. |

<a id="otras-vistas"></a>

## Catálogo de Songsterr · Otras vistas

### Comparación de revisiones

| Atajo | Acción |
|---|---|
| `0` / `Inicio` | Lleva el cursor de reproducción al principio. |
| `E` / `D` | Edita el compás elegido o alterna la visibilidad de los cambios. |
| `R` / `Mayús+R` | Revierte el compás o el compás y sus propiedades. Puede modificar el borrador. |
| `Alt+Mayús+R` | Revierte compases coincidentes cuando se permite. |
| `B` / `Alt+V` | B alterna entre síntesis y audio separado. Alt+V alterna vídeo y audio separado para moderación. |
| `Ctrl+Z` / `Ctrl+Y` | Deshace o rehace en la comparación. En Mac, ⌘+Z o ⌘+Mayús+Z. |
| `Espacio` / `Mayús+Espacio` | Reproduce o pausa. Con Mayús empieza desde la selección o el inicio del área mostrada. También se comparten la repetición rápida, la mezcla, la velocidad y el cambio de pista. |

### Hoja de acordes

| Atajo | Acción |
|---|---|
| `Espacio` / `S` | Activa el desplazamiento automático o abre su velocidad. |
| `Alt+A` / `Alt+D` | Reduce o aumenta la velocidad de desplazamiento. |
| `Alt+S` | Simplifica o restaura los nombres de acordes. También están disponibles K para transponer y P para imprimir. |

<a id="fuentes"></a>

## Fuentes y límites del catálogo

| Evidencia | Alcance |
|---|---|
| Observación en Brave | En el [editor de la captura](https://www.songsterr.com/a/wsa/deftones-be-quiet-and-drive-far-away-tab-s13996t1/r9833907?open=editor) se inspeccionaron la barra de notas, los ajustes y la velocidad. Se comprobó que `Ctrl+K` abría el buscador, `Mayús+Intro` la barra y `Esc` los cerraba. «Invertir atajo +/−» estaba activo. Es un ajuste de esa sesión. |
| Lectura estática del cliente cargado | `pkg-core-BazyBuSY72jfeaZi.js` contiene 154 entradas del editor. Se excluyen siete figuras sin tecla individual y una acción de depuración. Las 146 restantes incluyen ocho finales exclusivos de Mac. Se contaron además 33 acciones de reproductor. Escape se gestiona aparte en el editor. |
| Contraste de comportamientos | `EditorActions-Mtc5C2LlQwLHwnJN.js`, `common-DDXyygwlDLyrGW2b.js`, `appClient-Djfs_5PWaoGvznqk.js` y `getTieActions-BVARWSFeqbUGRlca.js` permiten distinguir el modo, la prioridad del teclado, la entrada de cifras y la dirección de las ligaduras. Una asignación en el código no demuestra que el navegador la entregue ni que esté disponible para todas las cuentas. |
| Documentación D01–D03 | [Reproductor](https://www.songsterr.com/help#shortcuts), [notación](https://www.songsterr.com/howtoreadtab) y [edición y borradores](https://www.songsterr.com/help#how-to-use-tab-editor). La referencia guarda un borrador privado y permite enviar una revisión pública. En Learn MyTabs la recuperación se rige por F17. |

Esta ampliación complementa [O12–O15 del estudio inicial](01-alcance.md). La inspección dejó intactos la tablatura y los ajustes. Las pruebas de aceptación locales se realizan con material original de [05](05-criterios-aceptacion.md).
