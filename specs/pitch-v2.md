# Motor de pitch V2 · Comparación con cinco grabaciones

El 28 de diciembre de 2026 se repitió la comparación en `feat/auto-sync-pitch` frente a V1 (`36f529d`). Con las mismas grabaciones y tablaturas, V2 pasó de 234 a **296 curvas aceptadas en los 322 objetivos originales** (72,7 % → 91,9 %). El mapa corregido permite evaluar otros 20 objetivos en Whole Lotta Love. Al incluirlos, V1 guardó 309 de 342 y V2 aceptó 314 de 342 (91,8 %).

## Por qué caía la cobertura en Whole Lotta Love

- **Unísonos.** V2 había guardado 89 de 97 notas. De las 46 inciertas, 45 tenían la confianza limitada a 0,55 y 43 coincidían en ataque y altura con otra cuerda medida. Un mismo contorno acababa asignado a la cuerda lisa y la nota con técnica quedaba penalizada, incluso en empates. Con el cambio, 44 de esas 46 pasan a tener una curva aceptada. Sobre las 97 originales, las aceptadas pasan de 43 a 90, con dos inciertas y cinco sin medida.
- **Marcas contradictorias.** La búsqueda local colocaba el compás 102 después del 117 y duplicaba el 105. Se vuelven a situar los fragmentos en conjunto si hay conflicto y se elige la secuencia con más pulsos compatibles en orden de reproducción. Se respetan las pasadas y el redondeo a milisegundos. La ventana de 220–240 s pasa de −19 311 a +5 ms de error mediano. Las otras ventanas con suficientes pulsos dan −3, −2 y +9 ms. El tramo entre los compases 21 y 68 sigue estimado por falta de pulsos fiables.
- **Finales de nota.** La búsqueda de hasta 500 ms de resonancia podía incluir el ataque siguiente. Ahora se vuelve a medir hasta el nuevo ataque si es la misma cuerda o no se distinguen dos alturas. Al reunir los bloques se revisan las duraciones con el reloj de la grabación. Si un corte invalidaría el gesto, la medida queda incierta. El reajuste conserva juntos los ataques de un acorde y respeta el orden entre compases.

En un unísono sin dos alturas distinguibles, V2 conserva una sola lectura aceptada. Si las dos tienen una confianza similar (diferencia de hasta 0,10), la asocia a la nota con técnica. La guía muestra «Shared pitch» y omite discrepancias por cuerda. El umbral de aceptación sigue en 0,70. **85 de las 108 curvas aceptadas de Whole Lotta Love son compartidas** (69 de las 90 del conjunto original). En 35 de esas 85 hay un bend, una bajada, vibrato o trémolo medido. La cobertura cuenta curvas de altura y no acredita que se ejecutara cada técnica ni permite identificar qué cuerda sonó.

## Cobertura con el mapa corregido

| Grabación | Objetivos | V1 guardadas | V2 aceptadas | V2 inciertas | V2 sin medida | Avisos V1 → V2 | Pares incompatibles V2 anterior → actual |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Comfortably Numb | 115 | 106 | 108 | 2 | 5 | 65 → 59 | 33 → 0 |
| Echoes, Part 1, Pompeii | 21 | 20 | 19 | 0 | 2 | 12 → 13 | 3 → 0 |
| Whole Lotta Love | 117 | 100 | 108 | 3 | 6 | 30 → 11 | 9 → 0 |
| Californication | 8 | 8 | 5 | 2 | 1 | 2 → 1 | 0 → 0 |
| Heart-Shaped Box | 81 | 75 | 74 | 2 | 5 | 61 → 41 | 11 → 0 |
| **Total** | **342** | **309** | **314** | **9** | **19** | **170 → 125** | **56 → 0** |

Los avisos cuentan objetivos con alguna discrepancia. Las medidas tentativas y las compartidas no generan avisos. V1 y V2 usan sus propios criterios de confianza. Los pares incompatibles cuentan dos medidas aceptadas en la misma cuerda con al menos 20 ms de intersección, incluidas las notas lisas de los compases analizados. La comparación usa todas las notas de cada ejecución. La prueba no detecta confusiones entre instrumentos ni todos los falsos solapes entre cuerdas distintas.

La guía distingue los acordes de las resonancias que llegan al siguiente ataque. Para mostrar un solape exige distintas cuerdas y ataques, al menos 20 ms y dos lecturas aceptadas. Si los extremos que delimitan el cruce son dudosos, muestra «Overlap ?».

## Comprobación por pasaje

Se hicieron búsquedas adicionales en ventanas de 20 segundos. Se exigieron al menos seis pulsos con confianza de 0,5 o superior y un error mediano absoluto respecto al mapa de hasta 150 ms. El banco conserva la afinación de la sincronización antes de esta verificación. Antes la última ventana sobrescribía la afinación de toda la canción. Se comprobó el orden de las marcas de las cinco grabaciones, incluida Californication, donde se repetía el compás 121. En Heart-Shaped Box se probaron más posiciones del tramo final y los errores de las ventanas de 160, 240 y 260 s pasaron de −203, −802 y −1255 ms a −48, +75 y −3 ms.

| Canción | Objetivos con anclas | V1 / V2 aceptadas | Aceptadas por ambas | Cambio medio en cents V1 → V2 | Saltos >70 cents V1 → V2 | Muestras con apoyo armónico V1 → V2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Comfortably Numb | 44 | 43 / 41 | 41 | 7,7 → 5,5 | 6 → 7 | 1323/1612 → 1443/1931 |
| Echoes | 17 | 16 / 16 | 15 | 8,9 → 6,5 | 8 → 4 | 675/875 → 652/825 |
| Whole Lotta Love | 50 | 44 / 46 | 42 | 14,1 → 13,3 | 8 → 15 | 353/534 → 462/685 |
| Californication | 8 | 8 / 5 | 5 | 6,2 → 6,2 | 0 → 1 | 250/271 → 205/225 |
| Heart-Shaped Box | 33 | 27 / 26 | 24 | 7,2 → 6,9 | 6 → 9 | 617/967 → 582/1004 |

El cambio medio usa diferencias absolutas entre puntos consecutivos de 20 ms sin atravesar huecos. El apoyo armónico exige picos en al menos tres de los seis primeros armónicos. Ambos indicadores se calculan sobre notas aceptadas por los dos motores, cada uno con sus propios intervalos. En Whole Lotta Love, V2 todavía presenta más saltos de más de 70 cents. Faltan anotaciones independientes para evaluar la precisión por nota.

Las ejecuciones de CPU se solaparon. Los segundos y la memoria quedan en los JSON locales como diagnóstico y no permiten comparar el rendimiento de los motores.

## Optimización para producción

Se comparó una pasada de `measurePhrase` por bloque antes y después de optimizar V2. Se usaron los mismos archivos, mapas, afinaciones y objetivos de `pitch-rechecked`. Coincidieron los informes completos, incluidas las curvas de 5 ms, y los desplazamientos de todas las notas de los compases analizados. Los tiempos incluyen la alineación y la medición de los canales. Se excluyeron la decodificación, la sincronización inicial y la pasada adicional de diagnóstico del banco.

| Grabación | V2 anterior (s) | V2 optimizado (s) |
| --- | ---: | ---: |
| Comfortably Numb | 86,5 | 56,6 |
| Echoes | 20,5 | 13,4 |
| Whole Lotta Love | 122,0 | 89,1 |
| Californication | 9,4 | 4,8 |
| Heart-Shaped Box | 112,5 | 73,2 |
| **Total** | **350,9** | **237,1** |

El tiempo bajó un 32,4 % en una ejecución por versión con otras pruebas activas. La memoria residente del proceso varió entre canciones. El detector conserva hasta 4096 espectros por canal, libera los del canal anterior antes de medir el siguiente y guarda un byte por estado para reconstruir la trayectoria. Los intentos de alineación conservan solo sus puntuaciones.

La caché de vídeo comprime sin pérdida las muestras de 16 bits y admite los bloques PCM anteriores. Con 20 segundos de cada grabación a partir del segundo 120, en estéreo a 44,1 kHz, pasó de 17 640 000 a 12 986 853 bytes. Se comprobó la recuperación de cada muestra. El ahorro del 26,4 % corresponde a esos cinco fragmentos.

## Pruebas con valores conocidos

- La segunda guitarra sostenida al doble de nivel daba una falsa lectura de 302 cents en V1. V2 recupera el bend de 200 cents dentro de 20 cents. Si ambas empiezan juntas y la otra domina, el resultado puede quedar sin medida.
- La prueba de dos notas distingue una pausa de 100 ms, una transición limpia y una resonancia de 100 ms, con tolerancia de 25 ms.
- En la última captura de pestaña simulada se midieron extremos de 203 y 305 cents para objetivos de 200 y 300. Se verificaron los tiempos de subida y bajada y un vibrato cercano a 6 Hz en ambos casos.
- En el solo sintético con retrasos de hasta 0,6 s las discrepancias bajaron de 13 a 2 al ajustar la posición. Se verificaron también la lectura de GPC antiguos, las pasadas repetidas, la exportación y la selección de una pista completa de 186 notas.
- El motor busca la cola hasta 500 ms después del final previsto. Un final que llega al límite de observación se marca como incierto. La guía usa puntos para huecos estimados de hasta tres muestras de 20 ms con extremos compatibles.

## Reproducción local

Ejecutar desde la raíz con Deno, FFmpeg y las dependencias del frontend instaladas. Usar una carpeta de salida propia. El banco guarda huellas SHA-256, marcas, afinación, comprobaciones de pulsos y resultados por compás. Las pistas se seleccionan por índice desde cero. El banco usa los mismos MP3 y GP para ambos motores y carga V1 de Git solo durante la comparación. Los archivos musicales permanecen en la carpeta local.

```powershell
deno run --no-config -A extra/compare-pitch.ts "F:\.Descargas Chrome\test songs" ".claude/pitch-rechecked" prepare
deno run --no-config -A extra/compare-pitch.ts "F:\.Descargas Chrome\test songs" ".claude/pitch-rechecked" v1
deno run --no-config -A extra/compare-pitch.ts "F:\.Descargas Chrome\test songs" ".claude/pitch-rechecked" v2
deno run --no-config -A extra/audit-pitch.ts "F:\.Descargas Chrome\test songs" ".claude/pitch-rechecked" ".claude/pitch-final"
```

El último argumento de la auditoría es opcional. Apunta a la ejecución anterior para emparejar por compás, tick y cuerda, tras comprobar las huellas de MP3 y GP. El banco rechaza mapas inválidos o listas de objetivos diferentes entre V1 y V2. En esta revisión se aplicó la conciliación final entre bloques a las medidas de V2 ya calculadas. El script la ejecuta automáticamente al repetir la comparación.

El análisis de la aplicación usa bloques con margen de contexto y procesa todas las notas seleccionadas. La comparación usa la selección histórica de compases con técnicas para mantener el mismo conjunto de objetivos en ambos motores. Algunos recuentos difieren del seguimiento inicial porque el banco limita el análisis al intervalo cubierto por las marcas y usa su propia decodificación y afinación compartidas.
