# Estudio de la cuerda · Cómo empieza, se mezcla y se apaga una nota

Medido el 30 de diciembre de 2026 sobre tomas DI propias (guitarra eléctrica, mono, 24 bits, 48 kHz, sin amplificador). Las grabaciones no se incluyen en el proyecto. Se detectaron los ataques, y en
las notas sueltas de al menos 0,3 s se siguió el nivel de cada parcial.

## Qué hace una guitarra real

| Aspecto                                        | Medida                                                                                             | Motor anterior                                                     | Motor actual                                                |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------- |
| Antes de un acorde rasgueado                   | Cae 5,2–5,6 dB (mediana de 478 golpes en tres tomas)                                               | Un primer intento frenaba todas las cuerdas a la vez y caía 9,6 dB | 5,6 dB                                                      |
| Antes de una nota suelta en la misma línea     | La nota anterior cae 12–15 dB en unos 25 ms                                                        | Sin caída                                                          | La púa se apoya 7 ms y el resto se funde bajo la nota nueva |
| Ataque                                         | Todas las bandas suben juntas en menos de 8 ms y se mantienen. No hay un clic que se apague aparte | Ruido superpuesto a la cuerda                                      | La irregularidad está en los propios parciales              |
| Caída entre 370 y 600 Hz, parciales 1, 5 y 10  | 15, 50 y 81 dB/s                                                                                   | 14, 85 y 118                                                       | 15, 62 y 64                                                 |
| Caída entre 600 y 1100 Hz, parciales 1, 5 y 10 | 25, 75 y 109 dB/s                                                                                  | 17, 115 y 167                                                      | 23, 83 y 85                                                 |
| Regularidad                                    | Parciales vecinos difieren mucho en caída y nivel                                                  | Curva perfecta                                                     | Variación fija por cuerda, traste y parcial                 |
| Final tapado con la mano                       | Unos 25 dB en 40 ms, algo más lento en graves                                                      | Fundido igual en todo el espectro                                  | Pérdidas por parcial según quién toca la cuerda             |
| Energía entre 2,5 y 6 kHz de la señal directa  | −26,3 dB                                                                                           | −28,5 dB                                                           | −25,9 dB                                                    |

La última fila compara música distinta: una toma real y un riff sintético. Las filas de caída usan medianas de 80 y 56 notas reales.

## Qué se ha implementado

1. **La cuerda suena hasta que la púa la toca.** Cada ataque llega 12 ms después del evento. La púa solo frena la cuerda en los últimos 2 ms de un rasgueo, 3 ms al repetir una nota y 7 ms en una línea
   de notas sueltas. Al cambiar de traste, lo que sonaba se funde bajo la nota nueva en unos 30 ms.
2. **El dedo se queda mientras puede.** Al acabar una nota, la cuerda sigue sonando si la nota siguiente está en otra cuerda y a tres trastes o menos, o si una de las dos es al aire. Se detiene cuando
   se vuelve a tocar esa cuerda, la mano cambia de posición o llega un silencio. Vale también con distorsión y en el bajo. El palm mute y las notas muertas se tapan. _Let ring_ solo se detiene al
   tocar otra nota en la misma cuerda.
3. **La púa va hacia abajo o hacia arriba.** La [dirección](../../src/audio/wasm/strokes.ts) sale de las mismas funciones que la guía de rasgueo: primero el patrón asignado al compás, después lo
   anotado en la partitura y, si no hay nada, alternancia sobre la subdivisión del compás. Vale para acordes y notas sueltas, y el trémolo alterna dentro de su figura. Hacia abajo la púa cruza desde
   la grave. Hacia arriba cruza desde la aguda, con menos fuerza, algo más cerca del puente y casi sin llegar a las graves. Las diferencias de fuerza y posición son estimadas, no medidas.
4. **Afinación humana.** Desviaciones fijas de pocos cents por cuerda y por traste, más otra menor por nota.
5. **Pastilla no lineal.** La cuerda se oye más fuerte al acercarse al imán, lo que mezcla sus parciales. Después actúa la resonancia de la bobina con el cable.
6. **Palm mute junto al puente.** Frena mucho más los agudos que los graves.
7. **Ligados.** El martilleo y el tirón aportan energía propia, más suave que la púa.
8. **Armónicos por contacto.** La cuerda vibra entera y un dedo la toca un instante en un nodo: se apaga todo lo que se mueve ahí y quedan los parciales múltiplos de la división. El tipo decide la
   fuerza y duración del contacto y dónde ataca la púa. En los naturales el dedo apenas deja fundamental. En el _pinch_ y el semiarmónico el pulgar roza menos de 2 ms, así que la nota base sigue
   debajo. Con distorsión se midió entre 21 y 46 dB por debajo del armónico. La afinación es la de la serie armónica, no la temperada.
9. **Slides medidos.** En una toma de solo se siguieron varios slides de 3 y 4 trastes. La altura avanza a escalones, con unos 34 ms de un traste al siguiente. Cada traste golpea la cuerda: la zona de
   1,5 a 3 kHz sube entre 15 y 30 dB y se queda sonando, mientras el cuerpo pierde de 1 a 3 dB. El brillo empieza unos 40 ms antes de que cambie la altura. alphaTab reparte el cambio por igual durante
   media nota, así que el motor solo toma de él cuándo y dónde acaba, espera y cruza los trastes a esa velocidad para llegar a tiempo. Con la misma frase, la cuerda simulada queda a 4 dB o menos de
   las tomas en casi todas las bandas. Al llegar queda libre para un vibrato. En el bajo sin trastes el paso es continuo. Si la nota también tiene bend o palanca, alphaTab ignora el slide.
10. **Roce de la mano.** En cuerdas entorchadas el ruido tiene un tono que sube con la velocidad, a razón de una vuelta de entorchado por diente. Se oye en los slides y en algunos cambios de posición,
    más a menudo en acústica. En cuerdas lisas es más débil y sin tono.
11. **Acople.** Con los amplificadores de overdrive y alta ganancia, la cuerda recupera parte de lo que pierde a partir de unos 0,35 s, y uno de sus armónicos (la octava, la quinta de arriba o dos
    octavas) crece hasta un tope. En un acorde actúa mucho menos. La mano y el palm mute lo cortan.

## Amplificador, bajo y volúmenes

Comparado con pistas separadas de grabaciones comerciales. Una guitarra real por línea también sonaba apagada al pasar por el amplificador simulado, así que el fallo estaba ahí y no en la cuerda.

| Aspecto                                                           | Grabación        | Antes             | Ahora            |
| ----------------------------------------------------------------- | ---------------- | ----------------- | ---------------- |
| Distorsión: 1,25–2,5, 2,5–3,5 y 3,5–5 kHz respecto al total       | −7, −12 y −14 dB | −11, −18 y −19 dB | −7, −13 y −12 dB |
| Caída de los armónicos del bajo a 1 kHz, aproximada               | 20–25 dB/s       | menos de 13 dB/s  | unos 25 dB/s     |
| Diferencia de volumen entre el programa más flojo y el más fuerte | guitarra ≈ bajo  | 23 LU             | 7 LU             |

- **Control de tonos.** Los amplificadores de guitarra hunden los medios y levantan los agudos, como un previo real con los mandos a la mitad. La curva es aproximada, no la de un modelo concreto.
- **Bajo.** Pierde antes los agudos, la pastilla deforma menos, el dedo roza más y hay armónicos suficientes para pasar de 4 kHz. Por encima de 3 kHz sigue por debajo de la grabación.
- **Volúmenes.** Cada programa tiene una compensación después del amplificador, que no cambia cuánto distorsiona.

## Comparación con tres discos

Se midieron los primeros compases de _Blackbird_, _Come Together_ y _Money_ mientras sonaban, sin guardar el audio, y el bajo separado de _Californication_.

- **Acústica.** Cada nota cae desde el principio: unos 10 dB en 0,35 s, y los parciales altos bastante más. Antes casi no se movía. Ahora la caja quita energía a las cuerdas y queda una cola más
  lenta.
- **Yema del dedo.** Una púa no puede tocar a la vez dos cuerdas y saltarse las de en medio. Si una pista de acústica lo pide a menudo, se toca con los dedos: menos parciales agudos y un golpe sordo
  de piel y uña.
- **Slides en acústica.** El golpe de traste medido en eléctrica sonaba a cremallera en un slide de nueve trastes con dos cuerdas. En acústica se reduce al 12 % y, en cualquier guitarra, se aligera a
  partir de 4 trastes. Son valores estimados.
- **Bajo.** La pastilla está al 18 % de la cuerda, porque en _Money_ falta el quinto parcial. Las notas caen más, y el amplificador recorta los medios. En _Californication_ queda a 5 dB o menos de la
  pista original en casi todas las bandas entre 60 y 4500 Hz.
- **Guitarra jazz.** Mezcla más pastilla del puente. Con la del mástil, hacia el traste 10, el segundo parcial casi desaparecía y quedaba un tono puro.

Un mismo programa MIDI sirve para discos con sonidos distintos. El bajo de _Come Together_ es más oscuro que el de _Money_, y los dos son el programa 34, así que el ajuste queda entre ambos.

## Bends y vibrato

alphaTab sube un bend en línea recta durante toda la nota, y su vibrato es el mismo seno desde el primer instante. Eso suena a máquina. Con las cuerdas simuladas, `finger-pitch.ts` cambia la curva:

- El bend de un tono llega en unos 0,25 s y se queda arriba.
- El vibrato espera unos 0,1 s, crece, no es regular y solo empuja la cuerda hacia arriba. En lo alto de un bend, cae.
- Una curva con varios puntos seguidos en la misma dirección, o un bend escrito como gradual, se respeta.

El SoundFont sigue la línea de alphaTab. Los tiempos son estimados, no medidos en una grabación.

## Qué hace que suene a grupo

- **Tiempo.** Cada pista se mueve despacio alrededor del pulso y falla un poco en cada golpe: unos 2 a 3 ms de desviación típica y siempre menos de 7. La batería se mueve menos. El mismo punto de la
  partitura suena siempre igual, también al repetir un bucle.
- **Acentos.** Los golpes a tiempo pesan algo más que los intermedios, con una variación pequeña. La cuenta parte del inicio de la canción, así que tras compases impares como 7/8 puede caer a
  contratiempo.
- **Todo a la vez.** Las cuerdas llegan 12 ms tarde por el recorrido de la púa. Batería y teclados esperan ahora lo mismo.
- **Compresión de conjunto.** Relación 2:1 con un máximo de 4 dB. Los graves pesan menos para que el bombo no hunda las guitarras.

Son valores estimados, no medidos en grabaciones.

## Fuentes

- J. O. Smith, [Complexities of Real Plucks](https://ccrma.stanford.edu/realsimple/phys_mod_overview/Complexities_Real_Plucks.html) y
  [Digital Waveguide Models](https://ccrma.stanford.edu/~jos/pasp/Digital_Waveguide_Models.html). Dos planos de vibración, batidos y variación entre ataques.
- A. Novak y otros, [DAFx 2018](https://www.dafx.de/paper-archive/2018/papers/DAFx2018_paper_39.pdf), y
  [Experimental Study of Guitar Pickup Nonlinearity](https://dafx.de/paper-archive/details/JCqRtbANQpElhfD0MhcwmA). No linealidad estática de la pastilla seguida de derivada.

Se consultaron los resúmenes de búsqueda, no los artículos completos. Los coeficientes salen del ajuste a las tomas y de la escucha pendiente, no de esos trabajos.

## Límites

- Calibrado con las tomas de un solo guitarrista. Nailon y acústica conservan proporciones estimadas. El bajo se ajustó a una sola grabación ya mezclada y comprimida.
- La regla del dedo no comprueba si hacen falta más dedos de los que hay. Con mucha distorsión, dos notas vecinas que se solapan pueden ensuciarse.
- El nivel del roce y el contacto de cada armónico son estimados. En los slides hacia abajo, de más de 4 trastes, de entrada y de salida, la velocidad y el golpe son una extrapolación.
- El _pick slide_ no se simula. Al encadenar más de dos slides ligados, del tercero en adelante la altura cambia sin pasos de traste.
