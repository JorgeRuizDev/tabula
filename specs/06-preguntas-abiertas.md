# 06 · Preguntas abiertas, límites y decisiones

[Inicio y registro de evidencia](01-alcance.md) · [Flujos](02-flujos.md) · [Requisitos](03-requisitos.md) · [Datos](04-datos.md) · [Pruebas](05-criterios-aceptacion.md) · [Estado del fork](08-seguimiento.md)

**Estado del estudio** · La interfaz permitió observar navegación, controles y algunos cambios de estado. Los resultados musicales y las operaciones de escritura tienen cobertura parcial. El estudio termina antes de desarrollar la aplicación. Las decisiones provisionales de este documento permiten entender y revisar las pruebas propuestas.

## Cobertura de la investigación

| Pregunta de partida | Estado | Evidencia y límite |
|---|---|---|
| ¿Cómo localizar canciones, versiones e instrumentos y volver a la obra? | Respondida para la muestra | O01–O03, O06, D07. Se probaron texto, bajo, consulta sin resultados y retorno. No se conoce la ordenación interna. |
| ¿Qué se puede organizar? | Parcial | O04, O06, D04. Controles de favoritos, creaciones y listas visibles. Altas, bajas, duplicados y persistencia sin ejecutar. |
| ¿Cómo se inicia una tablatura? | Parcial | O05, O15, D05. Se observaron opciones, sin crear un documento ni enviar un archivo. |
| ¿Qué contiene el lector? | Parcial | O06, O11, D01–D02, D07. Tablatura y selector inspeccionados. No se ensayó cada modo de lectura. |
| ¿Cómo iniciar, pausar y modificar la velocidad? | Respondida en pantalla | O07–O08, D01. Se comprobaron los estados visuales y un cambio de porcentaje. No se midió la salida acústica. |
| ¿Cómo interactúan el bucle, la entrada y el metrónomo? | Parcial | O08–O09. Opciones y dependencia entre cuentas confirmadas en interfaz. Falta cronometrar el comportamiento y localizar los extremos exactos. |
| ¿Cómo se gestionan pistas y acompañamiento? | Parcial | O10, O14, D01. Se probó solo seguido de silencio sobre una parte. No se midió separación de fuentes ni mezcla simultánea de varios solos. |
| ¿Qué permite editar la barra? | Respondida para los menús examinados | O13–O15, D02–D03. Se desplegaron opciones y el alta de pista se canceló. No se aplicaron comandos sobre música ajena. |
| ¿Qué ocurre si cambia la revisión de base? | Parcial | O12, D03. Se observó el aviso real. Se conservó el borrador anterior y se salió sin desechar cambios. |
| ¿Cómo funcionan importación, impresión, transcripción y recuperación efectiva? | Sin verificación de extremo a extremo | O05, O06, O15, D03, D05–D06. La interfaz y las fuentes describen estas operaciones. No se descargó, subió, imprimió ni publicó material. |
| ¿Puede REA observar el reproductor en la sesión temporal? | Resuelta para esa sesión | La inspección devolvió una denegación de acceso. Se cerró la instancia y se registraron los identificadores en [01](01-alcance.md). La observación interactiva se distingue de esa captura. |

## Decisiones que más afectan al primer alcance

Todas las respuestas provisionales son **P**. Las preguntas sobre el comportamiento de referencia permanecen marcadas como desconocidas incluso cuando se recomienda una regla local.

| ID | Pregunta y origen | Propuesta provisional | Cómo resolver y qué afecta |
|---|---|---|---|
| Q01 | ¿Cómo llevar el trabajo entre equipos? | Decidido el destino web con alojamiento estático y sincronización opcional (Q39). Uso en pestaña, instalación opcional cuando esté disponible y exportación portable por proyecto. | Probar traslado entre navegadores y funcionamiento tras preparar recursos sin conexión. R59, N14. |
| Q02 | ¿Debe el primer lanzamiento abrir archivos existentes? O15, D06. | Sí. Guitar Pro es imprescindible para el primer hito musical utilizable (R41). El alta manual y formato propio ya disponibles sirven de base; MusicXML se incorpora después. | Preparar muestras autorizadas por versión y verificar lectura y ensayo de la obra completa. **Fork:** ya abre Guitar Pro y MusicXML. Queda verificar por versión. |
| Q03 | ¿Nivel por canción o por pista y quién lo asigna? O02. | Nivel manual opcional por pista. Combinar filtros sobre la misma parte. | Probar con dos partes de dificultad distinta. Revisar R02 y el índice si se prefiere nivel de arreglo. |
| Q04 | ¿Qué pasa con favoritos y listas al quitar una estrella o borrar un arreglo? O04, D04. | Listas independientes, sin repeticiones dentro de una lista. Confirmar retirada del documento, enumerar referencias y ofrecer recuperación. | Validar si un repertorio necesita repetir una pieza en distintas posiciones. Ajustar R04–R06. |
| Q05 | ¿Bucle por compás, por pulso o por nota? ¿Qué sucede con una nota sostenida al cruzar el final? O09, D01. | **Decidido:** por nota, con un mínimo de una nota. Sin campos de compás ni panel. Al activarlo sin rango propone las notas del compás actual. Cortar el sonido al final y evitar ataques dobles. | Escuchar una frase con ligadura entre extremos. Afecta R13 y N03. |
| Q06 | ¿El bucle sigue los saltos escritos y las casillas? O09, O13, D02. | Mientras el bucle está activo recorrer el intervalo lineal. Al salir, usar la primera aparición compatible. | Probar una primera casilla que regresa y una segunda que sale. Si se necesita ensayar una pasada concreta, incorporar la pasada a los extremos. R13, R33. |
| Q07 | ¿Cuántos clics corresponden a una entrada en 6/8, anacrusa, reanudación o salto? O08–O09. | Entre 0 y 8 compases de la métrica del destino, con la misma cuenta en las vueltas o sin ella. **Decidido:** la entrada usa los pulsos del metrónomo y no tiene clics propios. En 6/8 proponer dos pulsos de negra con puntillo. Si se ofrece subdivisión en corcheas, es un ajuste del metrónomo y vale para los dos. En anacrusa reproducir la preparación elegida y comenzar en el primer ataque escrito sin rellenar el compás. Reanudar una pausa no repite cuenta. | Ensayar 3/4, 6/8 y una entrada incompleta. Confirmar la convención musical antes de fijar R14–R15 para esos casos. |
| Q08 | ¿Qué conserva la posición al cambiar tempo, fuente o pista en marcha? O07–O10. | Conservar compás, fracción y pasada. Aplicar cambios de velocidad sin redondear el reloj. Pausar ante una fuente sin alineación. | Medir un cambio durante una nota larga y en el límite del bucle. R11, R16, R18, R39. |
| Q09 | ¿Qué ocurre con varios solos, silencios previos y audio agrupado? O10, O14. | Permitir varios solos en síntesis. Una pista no puede estar a la vez en solo y silencio. No ofrecer separación individual si solo existe mezcla estéreo. | Usar tres timbres diferenciables y verificar cada combinación con audio propio. R18–R20. |
| Q10 | ¿Cómo introducir trastes de dos cifras sin retrasar la escritura? O13, D03. | Mostrar valor pendiente y confirmar al avanzar o pulsar Intro. Traste inválido conserva selección y dato previo. | Comparar entrada rápida de 1 seguido de 2 frente a 12 y el uso de teclado numérico. R26, N04. |
| Q11 | ¿Puede escucharse un borrador incompleto? ¿Qué ocurre con exceso de duración? O15, D02. | Conservarlo siempre. Completar temporalmente el déficit con silencio al escuchar. Ante exceso, localizar el conflicto y pedir resolución antes de continuar por ese compás. | Comprobar anacrusa, compás incompleto y dos voces simultáneas. R28, R35–R36. |
| Q12 | ¿Qué distingue un borrador, una versión y una copia? O12, D03. | Un borrador activo por arreglo local, basado en una versión identificable. Recuperar creando otra versión. Copia independiente ante conflicto. | Simular cierre inesperado y cambio de base. Acordar conservación de historial y papelera antes de permitir purgas. R35–R38, N02. |
| Q13 | ¿Qué nivel de fidelidad sonora exige el primer alcance? O13, O15, D02. | Banco SoundFont autorizado con instrumentos muestreados, catálogo con preescucha y asignación por pista (R66–R67). Clasificar técnica por técnica como reproducida, aproximada o solo escrita. | Elegir banco y motor según licencia, timbres, percusión, tamaño y latencia. Escuchar pruebas aisladas de ligados, estiramientos y apagados. Acordar qué aproximaciones impiden aceptar R30. **Fork:** usa alphaTab con el banco SONiVOX. Queda valorar si su calidad basta. |
| Q14 | ¿Qué equipo debe cumplir los tiempos propuestos? O11, necesidad local. | Medir primero en el escritorio de destino con salida cableada, registrar frecuencia de audio y repetir en otra salida. | Acordar equipo y método común de medición. N03 y N05 son objetivos provisionales, sin medición de referencia. |

## Ampliaciones pendientes

| ID | Incertidumbre | Criterio propuesto para decidir |
|---|---|---|
| Q15 | O06, O14, D01, D07 · Relación entre hoja de acordes, letra y detección. | Mantener hoja independiente cuando falte tiempo musical. No transformar sugerencias en autoría del músico sin aceptación. Revisar R09–R10, R31. |
| Q16 | O09 · Alcance y persistencia de aprendido. | Empezar por pista y compás. Si se requiere progreso acumulado por canción, derivarlo de los compases elegidos. R21. |
| Q17 | O11 · Efecto de transposición y cejilla parcial sobre digitaciones. | Separar cambio de escucha, nueva notación y redigitación. Ensayar acorde abierto, bajo de cinco cuerdas y cejilla en parte de las cuerdas. R17, R25. |
| Q18 | O05, O15, D05 · ¿Es necesaria la transcripción automática? | Priorizar audio local con anclajes manuales. Valorar después la calidad, coste local y tiempo de generar pistas separadas. R39–R40. |
| Q19 | O15, D06 · ¿Qué versiones de archivos y qué efectos se conservarán? | Construir una matriz por formato y versión con voces, cejillas, percusión, tempo y técnicas. No anunciar compatibilidad sin prueba de ida y vuelta donde proceda. R41–R43. |
| Q20 | O06 · Afinador, referencia de altura y entrada de sonido. | Mantenerlo opcional, con activación expresa y señal de prueba. Verificar dispositivos y accesibilidad antes de incorporarlo. R23. |

## Decisiones sobre la ampliación de ensayo

**Confirmado por la petición.** Escucha de baja latencia con micrófono, comparación basada en música escrita y audio real, avisos de ensayo, clic junto al vídeo y número de compases de entrada configurable. Las respuestas siguientes son propuestas. No se han realizado mediciones ni se han utilizado el micrófono o archivos del usuario.

| ID | Pregunta | Resolución provisional y validación pendiente |
|---|---|---|
| Q21 | ¿Qué significa audio real en cada sesión? | Distinguir interpretación captada y grabación de referencia aportada por el músico. Analizar ambas si existen. Con solo YouTube usar referencias temporales manuales y micrófono. Confirmar con qué grabaciones propias y partes aisladas se practicará. F21–F22. |
| Q22 | ¿Qué API y dispositivo permiten una respuesta útil? | Usar getUserMedia, Web Audio y AudioWorklet. Comparar micrófono integrado, interfaz USB y auriculares en Chrome, Firefox y Safari reales. Medir el tiempo total de N09 y distinguir qué aporta el navegador de lo que se estima mediante calibración. |
| Q23 | ¿Qué puede juzgarse con fiabilidad? | Priorizar ataques y afinación de notas aisladas de guitarra y bajo. Probar por separado graves, distorsión, acordes y bends. Dar resultados parciales por dimensión. No atribuir una digitación solo por su altura. R48–R49. |
| Q24 | ¿Qué guía manda si el original adelanta una nota o difiere de la edición? | Mostrar ambas desviaciones. Valorar respecto a la guía elegida. Una incompatibilidad de forma requiere corregir el mapa. No convertir una discrepancia entre referencias en fallo del alumno. R46–R47. |
| Q25 | ¿Qué margen y confianza utilizar? | Probar ±40 ms y ±25 cents en notas estables. Ajustar por instrumento y objetivo pedagógico después de medir falsos aciertos, falsos errores y cobertura. Los umbrales de valoración no son metas de latencia. |
| Q26 | ¿Pista de cues o anotaciones en Guitar Pro? | Pista de guía oculta al ensayar con voz independiente. Al exportar .gp, preferir una pista auxiliar de texto que se pueda ocultar. Validar la conservación de su visibilidad al reabrir. R51–R53, R61, R63. |
| Q27 | ¿Qué hacer cuando no cabe la locución? | Preescuchar y advertir si supera la antelación, priorizar el aviso visual y evitar locuciones tardías o simultáneas. Admitir también clips de voz propios importados. Medir el tiempo de preparación y tamaño de los recursos de voz local en móvil. |
| Q28 | ¿Qué precisión admite el vídeo insertado? | Medir arranque, búsqueda y vueltas en condiciones reales. La API comunica posición y estado, sin garantía de inicio exacto en un pulso. Identificar cuándo se pierde la sincronía. Revisar los requisitos de integración del reproductor antes de distribuir el modo conectado. R54–R56, N12–N13. |
| Q29 | ¿Qué valores de entrada convienen? | Rango inicial de 0 a 8, predeterminado 1. Cada vuelta repite esa cuenta o no cuenta. Validar que el músico puede cambiarlo con rapidez y si necesita más de ocho. F08. |
| Q30 | ¿Guardar el historial de rendimiento? | Resumen en memoria durante la sesión. No guardar audio de micrófono. Si se desea progreso entre sesiones, definir primero qué métricas conservar y cómo borrarlas. N10, R50. |

## Decisiones para la web y el trabajo con LLM

| ID | Decisión de partida | Qué queda por comprobar |
|---|---|---|
| Q31 | Volumen por pista independiente, con niveles de 0 a 100 % y persistencia por arreglo. | Hecho con rampas de 10 ms (26-12-2026). Falta validar de oído la curva de amplitud, rampas de transición, margen de salida y uso táctil del mezclador con varias pistas del mismo instrumento. R57–R58. |
| Q32 | Stack web. La propuesta inicial era TypeScript, Svelte, Vite y APIs del navegador. | Medir sobre hardware de escritorio y móvil. Verificar capacidad sin instalar, cuotas, reinicio, interrupciones de audio, exportación y reapertura entre navegadores. **Fork:** usa Vue 3, Vite y Deno. **Decidido:** se mantienen Vue 3 y Vite. Deno puede seguir como herramienta de desarrollo. La fase 5 bis retira el backend. |
| Q33 | Priorizar la evaluación e integración de alphaTab como adaptador de lectura de archivos y representación musical en el siguiente incremento. | Verificar fidelidad con M, selección de notas, coste al editar, cursor y licencia de cada recurso. Mantener un documento musical coherente y un reloj de reproducción. **Fork:** alphaTab 1.8.4 ya está integrado para leer y reproducir. Queda evaluar su modelo para editar (Q40). |
| Q34 | Priorizar que los LLM puedan mantener el proyecto con contexto pequeño. Dejar opcional el intercambio musical con un modelo. | Medir coste de contexto en tareas reales y confirmar si se desea asistencia integrada. No se ha elegido proveedor ni se envía contenido automáticamente. |
| Q35 | Presupuestos provisionales de rendimiento en [03](03-requisitos.md). | Acordar equipo de referencia y datos de prueba antes de publicar cifras de rendimiento. Separar primera carga, reapertura, primera nota y fluidez sostenida. |
| Q36 | Se interpreta «Qs» como cues y «VitalPro» como Guitar Pro por el contexto. Al no verificarse un formato externo .gpc para ese producto, se usa como extensión del proyecto propio. El archivo para Guitar Pro será .gp. | Si VitalPro designa otro programa, falta contrastar su especificación o un archivo de muestra. No declarar compatibilidad externa del .gpc. T07, R60–R62. |
| Q37 | El .gp llevará mensajes legibles junto a la música o en una pista de avisos sin sonido. | Comprobar qué textos, caracteres, posiciones y silencios sobreviven al abrir y volver a guardar en Guitar Pro. La primera prueba propuesta es con Guitar Pro 8 y un archivo de formato GP7. La reproducción de mensajes hablados queda en la aplicación propia. |
| Q38 | Panorama estéreo manual por instrumento. Se propone un valor fijo por pista, centrado de inicio, con el clic y los avisos de voz al centro. | Hecho (26-12-2026). El valor propio sustituye al panorama escrito en el archivo. Falta validar con auriculares, altavoces y salida mono. La automatización de cambios por compás queda fuera de esta primera definición. R64–R65. |

## Decisiones que abre el fork

**Decisiones de plataforma:** se mantiene Vue (Q32) y se retira el servidor del fork en la [fase 5 bis](09-plan-fases.md#fase-5-bis) (Q39). También se conserva todo el histórico de archivos (Q44). Las demás propuestas siguen pendientes de confirmar.

| ID | Pregunta | Propuesta provisional | Qué afecta |
|---|---|---|---|
| Q39 | ¿Se mantiene el servidor o se pasa a una web sin servidor? | **Decidido:** web estática con IndexedDB y Supabase opcional para acceso y sincronización. La fase 5 bis retira el servidor y la fase 12 valida la preparación sin conexión. | N01, N14, R59, R66 |
| Q40 | ¿Qué documento usa el editor? | Probar primero a editar el modelo de alphaTab y exportar a .gp. Crear un modelo propio solo si no conserva lo necesario. Ya se sabe que exportar con alphaTab pierde sonidos, mezcla y estilos ([fase 6 ter](09-plan-fases.md#fase-6-ter)). Valorar si el editor puede escribir también sobre el archivo original. | R24–R38, N06, R61, R73 |
| Q41 | ¿Se conservan los enlaces públicos y el control remoto? | Resolver antes de retirar el backend qué alternativa ofrecer para los enlaces públicos y el control remoto por Socket.IO. | Alcance de 01 |
| Q42 | ¿Interfaz en español, inglés o ambas? | Ambas, con el vue-i18n que ya incluye el fork. | Todas las pantallas |
| Q43 | ¿Se seguirán incorporando cambios del proyecto original? | Sí mientras sea barato. Añadir funciones en módulos nuevos y tocar poco `Tab.vue`. | N17 |
| Q44 | ¿Cuánto histórico del archivo se conserva? | **Decidido:** todo, sin purga automática ([06 bis](06b-historico-archivos.md#7-conservación-y-espacio)). Mostrar el espacio que ocupa y permitir solo una limpieza explícita que nunca retire el original ni el estado actual. Los .gp suelen pesar poco, pero las grabaciones de los cues pueden llegar a 10 MiB cada una. | R71, R37, N14, cuota de Supabase |
| Q45 | ¿Dónde se abren los ajustes de la barra? | **Decidido:** en un pop-up sobre cada botón, con los ajustes en vertical. Se descartó mostrarlos en una fila dentro de la barra. | R68, N04 |
| Q46 | ¿Qué controles quedan a la vista en el móvil? | Pista, transporte, velocidad, bucle y entrada. El metrónomo pasa a Todos los controles. Confirmar tocando con el móvil. | R68, N08 |

## Próxima verificación útil

1. Preparar la obra M de [05](05-criterios-aceptacion.md) y validar con ella el alphaTab ya integrado: sistemas, figuras rítmicas, técnicas, posiciones y selección.
2. Comparar el banco SONiVOX del fork con otros autorizados por calidad de instrumentos, percusión, polifonía, mezcla y preparación local, utilizando las verificaciones CA-R66–CA-R67.
3. Contrastar las versiones de Guitar Pro con el material propio y ejecutar la prueba integrada de lectura, sonido e importación.
4. Después del primer hito musical, completar editor y biblioteca, y preparar las señales E y el vídeo V. Contrastar latencia, exactitud musical y sincronía con medidas reales en cada recorrido.

No se necesita conocer el servidor, las claves internas ni la estructura de almacenamiento de la referencia para resolver estas decisiones.
