# Motor híbrido · Cuerdas, pedalera e instrumentos polifónicos

## Usarlo en Tabula

1. Pulsa **Audio** en la barra inferior y elige **Synth · Rust**. Es la única elección de motor: **Synth** es el reproductor original y **Synth · Rust** usa los modelos de Rust para todo lo que cubren
   (guitarras, bajos y los instrumentos de la [matriz](../specs/10b-matriz-instrumentos.md)) y SoundFont para lo demás. La preferencia se guarda en el dispositivo. Mientras se carga el módulo se usa
   SoundFont.
2. En **Tracks and mix**, cada pista indica la ruta de su último ataque: **Rust**, **Rust · ensemble** o **SoundFont**, y la cabecera muestra el estado del motor.
3. Abre **Rust tone** en la pista de guitarra o bajo. **Auto** aplica el preset del programa de la partitura. Elige uno de los 14 presets para fijar su sonido o ajusta los controles para crear una
   configuración **Custom**. **Reset tone** vuelve a Auto.
4. Si el cálculo supera el tiempo de audio durante tres ventanas consecutivas de unos 100 ms, el sintetizador vuelve a las muestras. También hay respaldo ante fallo de descarga, compilación,
   inicialización o procesado del módulo. Elegir otra vez **Synth · Rust** reintenta la activación. Con **Synth**, los ataques nuevos vuelven al reproductor original. El transporte y la mezcla son
   compartidos.

**Realismo** · Los acordes se rasguean sin cortarse y cada cuerda sigue sonando mientras el dedo pueda quedarse en su sitio. El [estudio de la cuerda](ESTUDIO-CUERDA.md) recoge las medidas sobre una
guitarra real. Cada nota varía de forma reproducible la fuerza (±7 %) y la posición de la púa (±11 %). Un ataque fuerte empieza unos cents alto y se asienta en 70 ms. Los ocho primeros parciales
vibran en dos planos con batido lento y caída en dos fases. El previo encadena una etapa en limpio, dos en crunch y tres en alta ganancia, con filtros entre etapas y recorte asimétrico. Las guitarras
con amplificador Crunch o High gain suenan dobladas: una toma a cada lado, la segunda con un retardo variable de 11 a 17 ms y algo más oscura.

## Cómo probar el sonido

- **Presets**. En una pista G030, **Auto · Distortion Guitar** selecciona la humbucker del puente, **High gain**, **Vintage 30**, drive al 60 % y overdrive al 24 %. Prueba un mi grave con y sin palm
  mute. Al elegir otro preset cambian los controles de la cadena y se conserva la interpretación de la partitura.
- **Resonance** depende del preset. Prueba un la en el quinto traste de la sexta cuerda y deja libre la quinta. Compara 0 y 100 % con el amplificador en Direct y sin eco ni chorus.
- **Cabinet** en Auto elige Greenback con Clean y Vintage 30 con Crunch o High gain. Direct y Bass pasan sin pantalla eléctrica y Acoustic usa resonadores de caja. Puedes seleccionar cualquiera de las
  [dos capturas 4×12](ir/README.md) o la respuesta paramétrica.
- **Load IR (WAV)** admite hasta 1 MiB. El navegador mezcla a mono a 48 kHz, descarta el silencio inicial y envía hasta 8192 muestras a Rust. El motor conserva hasta 4096 coeficientes a la frecuencia
  de reproducción (85,3 ms a 48 kHz). Una reverberación larga quedará truncada. El archivo solo vive en memoria. Al recargar se recupera Auto si estaba seleccionada la IR local.
- **Pedalera**. Arrastra los pedales o usa las flechas. Pulsa **On** para omitir un efecto y **Bypassed** para recuperarlo. Prueba a mover el eco antes del amplificador en Crunch para escuchar cómo
  las repeticiones afectan a la saturación. El cambio de orden pasa por la señal directa con una rampa de 4 ms en cada sentido. La conmutación entre IR usa un fundido de 8 ms. El orden, el bypass y
  los parámetros se guardan por pista. Se conservan las preferencias anteriores de seis módulos. La migración coloca la puerta antes del compresor, el overdrive antes del amplificador, el flanger
  antes del chorus y la reverberación al final.

## Batería grabada

Bombo, caja, toms, charles y platos son 61 golpes de un kit real, en 1,4 MB que solo se descargan con **Synth · Rust** y una pista de batería. El resto de la percusión, los kits electrónicos,
orquestal y de escobillas, y el laboratorio usan los modelos de Rust, igual que todo el kit mientras se carga o si falla la descarga.

- [`pack-drums.ts`](pack-drums.ts) mezcla los micrófonos de cada golpe, iguala su energía y redondea los picos. [`drums.ts`](../../src/audio/wasm/drums.ts) elige la intensidad según la fuerza de la
  nota, alterna las tomas y cierra el charles abierto.
- El equilibrio entre bombo, caja, platos y guitarra se ajustó con las pistas separadas de _Californication_.
- **Crédito**: [MuldjordKit](https://github.com/sfzinstruments/DrumGizmo.MuldjordKit) de Lars Muldjord, con licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Los golpes están
  mezclados, ecualizados y recortados. La misma cita va dentro del MP3.

## Piano, cuerdas, voz y órgano

- **Piano** (programas 0–2) y **sección de cuerdas** (48 y 49) son 32 notas grabadas cada uno, con dos intensidades. Ocupan 2,5 y 1,7 MB, y cada archivo solo se descarga con **Synth · Rust** y una
  pista que lo use. Mientras cargan, o si falla la descarga, suenan los modelos de Rust. [`pack-notes.ts`](pack-notes.ts) los prepara y [`notes.ts`](../../src/audio/wasm/notes.ts) los toca: sube o
  baja la nota más cercana, repite la parte sostenida de las cuerdas y apaga la nota al soltarla.
- **Melodía de voz**: las partituras la escriben con saxos, metales, maderas o coro. En esos modelos los armónicos agudos entran después de los graves, el vibrato espera a que la nota se asiente, y
  dos notas seguidas de una pista comparten el aire en vez de atacar de nuevo.
- **Órgano** (16–18): todas las teclas pasan por un mismo altavoz giratorio, [`rotor.ts`](../../src/audio/wasm/rotor.ts), que se acelera en los acordes largos.
- Ninguno se ha comparado todavía con una grabación original: el volumen sigue el reparto de la partitura.
- **Créditos**: [Salamander Grand Piano](https://github.com/sfzinstruments/SalamanderGrandPiano) de Alexander Holm, con licencia [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), con las
  notas recortadas e igualadas; [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) de Versilian Studios, CC0. Las citas van dentro de los MP3.

## Laboratorio independiente

Abre `laboratorio.html` desde el disco con Chromium. El archivo generado incluye WASM y AudioWorklet. Para regenerarlo desde la raíz del worktree, incluso sin Rust:

```powershell
deno run --no-config --allow-read=crates/audio-engine,src/audio/wasm/tabula_audio.wasm,src/audio/ir.js,specs/10b-matriz-instrumentos.md --allow-write=crates/audio-engine/laboratorio.html crates/audio-engine/pack.ts
```

- En **Interpretación** puedes probar G024–G037 o la señal directa. En **Otros instrumentos** selecciona el programa y la nota MIDI o el kit y el golpe. **Tocar** dispara una voz sin atravesar la
  cadena de guitarra. El laboratorio permite hasta ocho voces adicionales simultáneas.
- Elige una afinación o escribe una lista de alturas MIDI en el orden de las filas y pulsa **Aplicar**. Cada valor añade una cuerda física. Se admiten alturas repetidas y afinaciones reentrantes. Los
  presets de bajo y ukelele del laboratorio cambian la afinación. Selecciona también la cadena de sonido que quieras comparar.
- Pulsa una celda o usa las teclas 1–9 para las primeras nueve cuerdas. Escape apaga el sonido y limpia los efectos. En afinación estándar, compara la primera cuerda al aire con el quinto traste de la
  segunda.
- Prueba Ligado o Slide sobre dos trastes de la misma cuerda en menos de tres segundos. Los controles de púa, pastilla y palma se aplican al nuevo ataque. **Pulsar** repite el ataque.
- Para comparar con una nota propia, cárgala sin silencio inicial. A vuelve a sintetizar la nota con los controles actuales y B reproduce la referencia local. Se usan hasta tres segundos del primer
  canal y se iguala el RMS del primer segundo con margen de pico.

## Desarrollo

El [adaptador de alphaTab](../../src/audio/wasm/articulations.ts) asigna un índice a cada cuerda del pentagrama compatible según pista, pentagrama y número. Conserva canal, tick, altura, traste y
técnica. La afinación real incluye la cejilla y la transposición. El [worker](../../src/audio/wasm/synth-worker.ts) prepara un [banco de cuerdas](../../src/audio/wasm/hybrid.ts) y una cadena de
efectos por pista. La identidad de la cuerda es independiente de la altura MIDI. Los unísonos que comparten canal y posición se asignan por orden de generación.

El [acoplamiento](src/resonance.rs) es pasivo. Hasta diez modos por cuerda libre responden a la suma de las cuerdas pulsadas en su pentagrama antes de los pedales. Al pisar una cuerda se amortigua su
vibración al aire. Las notas con apagado fuerte no excitan a las demás. Se admiten hasta 1024 muestras de entrada por cuerda antes de procesar la pista. Los bloques habituales son de 64 en el
reproductor y 128 en el laboratorio.

La [convolución](src/convolver.rs) aplica directamente los 128 primeros coeficientes y calcula el resto en particiones mediante FFT de 256 puntos. Así evita añadir un bloque de espera. Ajusta la
ganancia con la respuesta RMS entre 1 y 3 kHz y limita el máximo espectral a 2. Al agotarse la cola en silencio se suspende la convolución.

El [núcleo Rust](src/lib.rs) preasigna N cuerdas. Cada una mantiene amplitud y fase de hasta 64 parciales con dispersión y pérdidas. El banco WASM admite hasta 8192 posiciones por instancia como
límite defensivo y 64 pistas de efectos, de acuerdo con el límite de pistas del importador. La [cadena](src/rack.rs) recibe la suma mono de las cuerdas de una pista antes del volumen, panorama y
efectos comunes. Los controles se suavizan por muestra. G024–G037 necesitan digitación suficiente. Si falta, suena la muestra. La rama original conserva sus modelos TypeScript.

### Modelos de sonido

| Programas        | Síntesis                                                                                                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G024, G025, G032 | Ataque de dedo o púa, rigidez y pérdidas según registro. Seis resonadores de caja con parámetros propios para nailon, acero y bajo acústico.                                                                            |
| G026–G031        | Posición, apertura y separación de bobinas, mezcla de pastillas, armónicos y contacto de la palma. El [amplificador](src/fx.rs) sobremuestrea 4× el previo asimétrico y la etapa de potencia con caída de alimentación. |
| G033–G037        | Dedo, púa, entrada deslizante del bajo sin trastes y golpes de pulgar o tirón de la cuerda.                                                                                                                             |
| G000–G023        | [Teclados](src/ensemble/keys.rs) con cuerdas de piano inarmónicas, unísonos, martillos y apagadores, pianos eléctricos, láminas afinadas, registros de órgano con modulación y lengüetas.                               |
| G038–G119        | [Voces melódicas](src/ensemble/voices.rs) con espectros, envolventes, ruido de ataque, vibrato y formantes por familia. Incluyen bajos sintéticos, cuerdas, coro, vientos, sintetizadores e instrumentos tradicionales. |
| P027–P087        | [Percusión](src/ensemble/percussion.rs) mediante modos inarmónicos, barridos de frecuencia y ruido filtrado. El cierre de charles y el apagado de triángulo se resuelven por pista.                                     |
| G120–G127        | Efectos de sonido reproducidos con el banco SoundFont.                                                                                                                                                                  |

El [banco polifónico](src/ensemble.rs) reserva 512 voces en el reproductor. Usa hasta 32 parciales y tres bandas de ruido por voz. Cada nota recibe una semilla reproducible. Una nota con varias capas
en el banco dispara una sola voz modelada. El secuenciador alphaTab, la mezcla estéreo, la ecualización común de batería, la sala compartida y el limitador siguen en el frontend. Se mantiene la carga
de Sonivox para disponer de los presets, gestionar las voces y permitir el respaldo.

Desde `crates/audio-engine/`, con el destino Rust `wasm32-unknown-unknown` instalado:

```powershell
cargo test --offline
cargo clippy --target wasm32-unknown-unknown --offline -- -D warnings
cargo build --release --target wasm32-unknown-unknown --offline
Copy-Item -LiteralPath target/wasm32-unknown-unknown/release/tabula_audio.wasm -Destination ../../src/audio/wasm/tabula_audio.wasm
```

Desde la raíz, para comprobar el binario, generar la demo o preparar el reproductor:

```powershell
deno test -A crates/audio-engine/guitar_test.ts tests/unit/track-bus_test.ts tests/unit/string-model_test.ts
deno run --allow-read=src/audio/wasm/tabula_audio.wasm crates/audio-engine/guitar_test.ts
$env:HYBRID="1"
$env:ENSEMBLE="1"
deno run -A tools/render-synth.ts tools/samples/synth-showcase.tex crates/audio-engine/target/hibrido.wav 20
$env:SOLO="0,2"
$env:DRY="1"
$env:AMP="3"
$env:CABINET="2"
deno run -A tools/render-synth.ts tools/samples/synth-showcase.tex crates/audio-engine/target/vintage30.wav 20
$env:CABINET="3"
deno run -A tools/render-synth.ts tools/samples/synth-showcase.tex crates/audio-engine/target/greenback.wav 20
Remove-Item Env:HYBRID,Env:SOLO,Env:DRY,Env:AMP,Env:CABINET,Env:ENSEMBLE
$env:NODE_ENV="production"
deno task build
```

El WASM se guarda con el frontend para que la aplicación pueda compilarse sin Rust. Tras cambiarlo hay que volver a generar el laboratorio y la compilación web.

## Evidencia y límites

- 25 pruebas nativas y Clippy. Incluyen comparación con convolución directa de 4096 coeficientes, reinicio tras silencio, cambios de pantalla y orden en marcha, aislamiento de la resonancia, bypass,
  eco, polifonía y percusión.
- [Pruebas del WASM](guitar_test.ts) y [del reproductor](../tests/unit/track-bus_test.ts) con alphaTab 1.8.4 y Sonivox SF2. Afinación a 44,1 y 48 kHz, configuraciones de 1, 4, 5, 6, 8 y 13 cuerdas,
  unísono, ligados, apagado, 120 programas simulados, 244 combinaciones de kit y tecla, retorno al banco, fallo de inicialización y umbral de sobrecarga.
- 42 pruebas de Deno entre los dos archivos anteriores y [string-model_test.ts](../tests/unit/string-model_test.ts). La prueba de resonancia compara una cuerda libre afinada en la con otra un semitono
  más alta y verifica el aislamiento entre pistas y pentagramas.
- Cuatro [pruebas en Chromium](../../tests/e2e/mixer.spec.ts) con archivo GP7 generado por alphaTab. Cubren carga bajo demanda, selección de Rust, excepción por pista, piano y batería sin guitarra,
  restauración de la pedalera, archivo inválido, IR con 100 ms de silencio inicial y recuperación ante un WASM roto. También se probó el laboratorio desde disco con nueve cuerdas, IR real local,
  arrastre, flechas, bypass, apagado y comparación A/B.
- Los modelos son aproximaciones paramétricas. No reproducen cada variante comercial RSE ni conservan la identidad de todos los gestos de percusión cuando alphaTab los reduce a una misma tecla. La
  cuerda eléctrica se ha [calibrado con una DI real](ESTUDIO-CUERDA.md). Falta la comparación auditiva controlada por instrumento.
- El respaldo no reconstruye con exactitud la fase de una nota sostenida. Una transición puede recortar la cola o reiniciar el ataque de una muestra. Tampoco se recupera aquí la caída del worker
  completo. Quedan pendientes N03, N16, pruebas de dispositivos móviles, ensayos de otras versiones nativas de Guitar Pro y aprobación musical por instrumento.

### Cobertura de la matriz

Con ambos interruptores activos se midieron 372 casos por banco en Sonivox SF2 y SF3, a 44,1 kHz y bloques de 64 muestras. Para los 128 programas melódicos se usó do central, con digitación de
tablatura para G024–G037. Para los cuatro kits se enviaron las 61 teclas MIDI directas con el programa correspondiente. Se comprobó señal estéreo durante unos 190 ms por caso con la sala desactivada.

En cada banco se obtuvieron 14 rutas de cuerdas, 106 programas polifónicos, 244 combinaciones de percusión y ocho efectos de sonido en SF. Al forzar SF por pista, la salida de los 372 casos coincidió
muestra a muestra con la reproducción de referencia de ese banco. Se verificaron también las 95 correspondencias de articulaciones en el código de alphaTab 1.8.4. Sigue pendiente comprobar cada gesto
con archivos nativos.

### Rendimiento

El WASM con las dos IR y los modelos ocupa 174 464 bytes sin comprimir y necesita SIMD de WebAssembly. Un navegador sin él usa SoundFont. Las cuerdas pasaron de unos 60 a 23 ms por segundo de audio
con seis cuerdas. La tabla siguiente es anterior a ese cambio. En un i5-8600K con Deno 2.9.10 a 44,1 kHz, se midió el tiempo de encolar los eventos y sintetizar cada bloque de 64 muestras. El plazo
equivalente es de 1,451 ms. En esta pasada se activaron ambos interruptores, sin compilar a la vez.

| Prueba offline                                                                              | Duración | Tiempo de cálculo | p95 por bloque | p99 por bloque | Bloques por encima del plazo |
| ------------------------------------------------------------------------------------------- | -------: | ----------------: | -------------: | -------------: | ---------------------------: |
| [Demo del proyecto](../tools/samples/synth-showcase.tex), cuatro pistas de cuerda y batería |     20 s |           2,982 s |       0,321 ms |       0,538 ms |                  9 de 13 782 |
| Misma demo con piano y órgano en las dos primeras pistas                                    |     20 s |           2,102 s |       0,235 ms |       0,363 ms |                  2 de 13 782 |
| Prueba de carga de 16 pistas, hasta 129 voces activas en alphaTab                           |     10 s |           6,388 s |       1,244 ms |       1,551 ms |                  110 de 6891 |

La prueba de carga superpone a las cinco pistas las notas de la primera en G000, G011, G045 y G068, las de la segunda en G019, G048, G052 y G061 y las del bajo en G038, G043 y G070. Se usa solo para
medir carga. El limitador actúa más de 1 dB en el 94,9 % de sus bloques. En las tres pruebas el pico fue 0,840 y no hubo muestras saturadas. La demo original dio −15,0 dBFS RMS.

La prueba de 16 pistas excede la meta de coste p99. Se mantuvo en Rust en esta pasada y se activó el respaldo por sobrecarga en otras con trabajo concurrente. Un bloque tardío en una prueba offline no
demuestra por sí solo un corte audible en el navegador. Faltan medir la cola de reproducción y el comportamiento sostenido en dispositivos móviles.
