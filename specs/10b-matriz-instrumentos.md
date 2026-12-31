# 10b · Matriz de rastreo de instrumentos de Guitar Pro

[Motor alternativo](10-motor-audio.md) · [Seguimiento](08-seguimiento.md)

**Alcance** · Inventario para reproducir pistas de Guitar Pro en MyTabs. El [motor híbrido experimental](../audio-engine/README.md) cubre G024–G037 con información de cuerda. La opción **Rust ensemble** añade G000–G023, G038–G119 y percusión P027–P087. Los efectos de sonido G120–G127 y los eventos sin modelo usan SoundFont. Ningún modelo se considera aprobado por escucha todavía.

| Serie | Cobertura inventariada | Pruebas que se aplican a cada ID |
|---|---|---|
| G | 128 programas General MIDI, 0–127, con los 36 tipos melódicos que escribe el exportador GPIF de alphaTab 1.8.4 | CA-MA02, CA-MA07. Para cada candidato Rust también CA-MA03, CA-MA04, CA-MA06 y CA-MA08 |
| K | 4 kits disponibles en ambos bancos Sonivox del proyecto | CA-MA02, CA-MA07 |
| P | 61 teclas de percusión del mapa de Guitar Pro 8, 27–87, a cruzar con los cuatro kits | CA-MA02, CA-MA07 |
| A | 95 articulaciones predefinidas por alphaTab 1.8.4, con su salida MIDI | CA-MA02, CA-MA07 |
| X | Variantes, ambigüedades y casos sin correspondencia directa | CA-MA02, CA-MA07 |

Guitar Pro distingue [tipo de pista, instrumento y sonido](https://www.guitar-pro.com/docs/gp8/score/project/new-track). Su [modo MIDI](https://www.guitar-pro.com/docs/gp8/audio/midi) usa [General MIDI](https://midi.org/general-midi-level-1). Los [bancos, efectos y presets RSE](https://www.guitar-pro.com/docs/gp8/audio/soundsetup/sound-settings) pueden compartir programa. Esta matriz cubre todo ese espacio MIDI y la percusión documentada. El inventario individual de nombres comerciales y variantes RSE sigue abierto. Se conserva su identidad al importar cuando exista y se resuelve su equivalente MIDI disponible, sin exigir los bancos de Arobas.

## Cómo leer y mantener las filas

- **G027** es el programa 27 desde cero, número 28 en listados desde uno. **P027** es la tecla de percusión 27. **A** identifica una articulación y **K** un preset de batería. No intercambiar estos números.
- **SF** significa SoundFont. Se indica banco/programa de respaldo y nombre real en Sonivox. Respetar primero el banco solicitado si está disponible. Con modelo ausente, desactivado o fallido siempre se toma la ruta SF del [motor híbrido](10-motor-audio.md).
- **Tipo GPIF** registra lo que escribe `GpifSoundMapper` al exportar. No sirve para reconstruir por sí solo el timbre original. Por ejemplo, G106 es un shamisen aunque el exportador escriba `ukulele`. El importador puede perder el tipo melódico y habrá que contrastar el archivo original.
- **Estado** se refiere a la validación de reproducción en híbrido. P = pendiente, T = ruta técnica comprobada con el sintetizador y pendiente de aprobación musical, V = verificada, F = fallo, ≈ = aproximación comprobada. Una fila solo pasa a V con evidencia. Al ejecutarla, enlazar el estado al informe con versión de Guitar Pro, archivo de prueba, motor efectivo, banco, prueba, entorno, fecha y resultado. Ejemplo de ID de ejecución: `CA-MA02/G027`.
- **Comprobación estructural inicial** de [SF2](../frontend/public/soundfont/sonivox.sf2) y [SF3](../frontend/public/soundfont/sonivox.sf3). Se revisaron las cabeceras de presets y las zonas de instrumentos y muestras. Los 128 programas del banco 0 cubren la tecla 60 y los cuatro kits del banco 128 cubren las teclas 27–87. La app selecciona SF2 en [Tab.vue](../frontend/src/pages/Tab.vue). Quedan por validar el audio y la importación real.
- Al cambiar de banco o de versión de alphaTab, volver a comparar `phdr`, rangos de zonas, `GpifSoundMapper` y `PercussionMapper`. Añadir filas para tipos nativos nuevos sin renumerar los existentes. Para los casos personalizados usar el mapa de la pista antes que la tabla estándar.

## G · Programas melódicos

**Simulación experimental** · Con ambos interruptores activos, 120 programas melódicos tienen modelo en Rust y los ocho efectos finales siguen en Sonivox. El [informe de pruebas](../audio-engine/README.md) describe la comprobación técnica con SF2 y SF3, incluidos los 244 cruces de kit y tecla. En G024–G037 se requiere cuerda, traste y afinación. El resto de modelos puede sonar sin tablatura de cuerdas.

### Pianos · 0–7

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G000 | Piano de cola acústico | `acousticPiano` | 0/0 · Piano 1 | Piano de cuerdas rígidas | T |
| G001 | Piano acústico brillante | `acousticPiano` | 0/1 · Piano 2 | Piano brillante | T |
| G002 | Piano de cola eléctrico | `electricPiano` | 0/2 · Piano 3 | Piano electroacústico | T |
| G003 | Piano honky-tonk | `acousticPiano` | 0/3 · Honky-tonk | Piano desafinado | T |
| G004 | Piano eléctrico 1 | `electricPiano` | 0/4 · E.Piano 1 | Piano eléctrico de púas | T |
| G005 | Piano eléctrico 2 | `electricPiano` | 0/5 · E.Piano 2 | Piano eléctrico 2 | T |
| G006 | Clave | `harpsichord` | 0/6 · Harpsichord | Clave pulsado | T |
| G007 | Clavicordio eléctrico | `harpsichord` | 0/7 · Clav. | Clavinet | T |

### Percusión afinada · 8–15

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G008 | Celesta | `celesta` | 0/8 · Celesta | Celesta modal | T |
| G009 | Glockenspiel | `vibraphone` | 0/9 · Glockenspiel | Láminas de metal | T |
| G010 | Caja de música | `vibraphone` | 0/10 · Music Box | Caja de música | T |
| G011 | Vibráfono | `vibraphone` | 0/11 · Vibraphone | Vibráfono con trémolo | T |
| G012 | Marimba | `xylophone` | 0/12 · Marimba | Marimba modal | T |
| G013 | Xilófono | `xylophone` | 0/13 · Xylophone | Xilófono modal | T |
| G014 | Campanas tubulares | `vibraphone` | 0/14 · Tubular-bell | Campanas inarmónicas | T |
| G015 | Dulcémele | `banjo` | 0/15 · Santur | Cuerdas percutidas | T |

### Órganos y lengüetas · 16–23

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G016 | Órgano de tiradores | `electricOrgan` | 0/16 · Organ 1 | Tiradores y rotor | T |
| G017 | Órgano percusivo | `electricOrgan` | 0/17 · Organ 2 | Órgano percusivo | T |
| G018 | Órgano de rock | `electricOrgan` | 0/18 · Organ 3 | Órgano con rotor rápido | T |
| G019 | Órgano de iglesia | `electricOrgan` | 0/19 · Church Organ | Tubos con batimientos | T |
| G020 | Órgano de lengüetas | `electricOrgan` | 0/20 · Reed Organ | Órgano de lengüetas | T |
| G021 | Acordeón | `electricOrgan` | 0/21 · Accordion | Acordeón | T |
| G022 | Armónica | `recorder` | 0/22 · Harmonica | Armónica | T |
| G023 | Acordeón de tango | `electricOrgan` | 0/23 · Bandoneon | Bandoneón | T |

### Guitarras · 24–31

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G024 | Guitarra de nailon | `nylonGuitar` | 0/24 · Nylon-str.Gt | Caja de nailon | T |
| G025 | Guitarra de acero | `steelGuitar` | 0/25 · Steel-str.Gt | Caja de acero | T |
| G026 | Guitarra eléctrica de jazz | `electricGuitar` | 0/26 · Jazz Gt. | Eléctrica jazz | T |
| G027 | Guitarra eléctrica limpia | `electricGuitar` | 0/27 · Clean Gt. | Eléctrica limpia | T |
| G028 | Guitarra eléctrica apagada | `electricGuitar` | 0/28 · Muted Gt. | Eléctrica apagada | T |
| G029 | Guitarra con overdrive | `electricGuitar` | 0/29 · Overdrive Gt | Eléctrica + overdrive | T |
| G030 | Guitarra distorsionada | `electricGuitar` | 0/30 · DistortionGt | Eléctrica + distorsión | T |
| G031 | Armónicos de guitarra | `electricGuitar` | 0/31 · Gt.Harmonics | Eléctrica armónica | T |

### Bajos · 32–39

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G032 | Bajo acústico | `acousticBass` | 0/32 · Acoustic Bs. | Bajo acústico | T |
| G033 | Bajo eléctrico con dedos | `electricBass` | 0/33 · Fingered Bs. | Bajo con dedos | T |
| G034 | Bajo eléctrico con púa | `electricBass` | 0/34 · Picked Bs. | Bajo con púa | T |
| G035 | Bajo sin trastes | `acousticBass` | 0/35 · Fretless Bs. | Bajo fretless | T |
| G036 | Bajo slap 1 | `electricBass` | 0/36 · Slap Bass 1 | Slap con pulgar | T |
| G037 | Bajo slap 2 | `electricBass` | 0/37 · Slap Bass 2 | Pop | T |
| G038 | Bajo sintetizado 1 | `synthBass` | 0/38 · Synth Bass 1 | Bajo sintetizado | T |
| G039 | Bajo sintetizado 2 | `synthBass` | 0/39 · Synth Bass 2 | Bajo sintetizado | T |

### Cuerdas y timbales · 40–47

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G040 | Violín | `violin` | 0/40 · Violin | Cuerda con arco | T |
| G041 | Viola | `viola` | 0/41 · Viola | Cuerda con arco | T |
| G042 | Violonchelo | `cello` | 0/42 · Cello | Cuerda con arco | T |
| G043 | Contrabajo | `contrabass` | 0/43 · Contrabass | Cuerda con arco | T |
| G044 | Cuerdas en trémolo | `violin` | 0/44 · Tremolo Str | Cuerda con arco | T |
| G045 | Cuerdas en pizzicato | `violin` | 0/45 · PizzicatoStr | Cuerda pulsada | T |
| G046 | Arpa orquestal | `harp` | 0/46 · Harp | Cuerda pulsada | T |
| G047 | Timbales orquestales | `timpani` | 0/47 · Timpani | Membrana modal | T |

### Conjuntos y voces · 48–55

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G048 | Conjunto de cuerdas 1 | `violin` | 0/48 · Strings | Sección de cuerdas | T |
| G049 | Conjunto de cuerdas 2 | `violin` | 0/49 · Slow Strings | Sección de cuerdas | T |
| G050 | Cuerdas sintéticas 1 | `violin` | 0/50 · Syn.Strings1 | Sección de cuerdas | T |
| G051 | Cuerdas sintéticas 2 | `violin` | 0/51 · Syn.Strings2 | Sección de cuerdas | T |
| G052 | Coro en «a» | `voice` | 0/52 · Choir Aahs | Formantes vocales | T |
| G053 | Voces en «u» | `voice` | 0/53 · Voice Oohs | Formantes vocales | T |
| G054 | Voz sintética | `voice` | 0/54 · SynVox | Formantes vocales | T |
| G055 | Golpe orquestal | `padSynthesizer` | 0/55 · OrchestraHit | Ataque orquestal | T |

### Metales · 56–63

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G056 | Trompeta | `trumpet` | 0/56 · Trumpet | Metales | T |
| G057 | Trombón | `trombone` | 0/57 · Trombone | Metales | T |
| G058 | Tuba | `tuba` | 0/58 · Tuba | Metales | T |
| G059 | Trompeta con sordina | `trumpet` | 0/59 · MutedTrumpet | Metales | T |
| G060 | Trompa | `frenchHorn` | 0/60 · French Horns | Metales | T |
| G061 | Sección de metales | `trumpet` | 0/61 · Brass | Metales | T |
| G062 | Metales sintéticos 1 | `trumpet` | 0/62 · Synth Brass1 | Metales | T |
| G063 | Metales sintéticos 2 | `trumpet` | 0/63 · Synth Brass2 | Metales | T |

### Viento de lengüeta · 64–71

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G064 | Saxofón soprano | `saxophone` | 0/64 · Soprano Sax | Lengüetas | T |
| G065 | Saxofón alto | `saxophone` | 0/65 · Alto Sax | Lengüetas | T |
| G066 | Saxofón tenor | `saxophone` | 0/66 · Tenor Sax | Lengüetas | T |
| G067 | Saxofón barítono | `saxophone` | 0/67 · Baritone Sax | Lengüetas | T |
| G068 | Oboe | `oboe` | 0/68 · Oboe | Lengüetas | T |
| G069 | Corno inglés | `englishHorn` | 0/69 · English Horn | Lengüetas | T |
| G070 | Fagot | `bassoon` | 0/70 · Bassoon | Lengüetas | T |
| G071 | Clarinete | `clarinet` | 0/71 · Clarinet | Lengüetas | T |

### Flautas y afines · 72–79

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G072 | Flautín | `piccolo` | 0/72 · Piccolo | Viento y soplo | T |
| G073 | Flauta travesera | `flute` | 0/73 · Flute | Viento y soplo | T |
| G074 | Flauta dulce | `recorder` | 0/74 · Recorder | Viento y soplo | T |
| G075 | Flauta de Pan | `flute` | 0/75 · Pan Flute | Viento y soplo | T |
| G076 | Botella soplada | `recorder` | 0/76 · Bottle Blow | Viento y soplo | T |
| G077 | Shakuhachi | `flute` | 0/77 · Shakuhachi | Viento y soplo | T |
| G078 | Silbido | `recorder` | 0/78 · Whistle | Viento y soplo | T |
| G079 | Ocarina | `flute` | 0/79 · Ocarina | Viento y soplo | T |

### Sintetizadores solistas · 80–87

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G080 | Solista de onda cuadrada | `leadSynthesizer` | 0/80 · Square Wave | Solista aditivo | T |
| G081 | Solista de diente de sierra | `leadSynthesizer` | 0/81 · Saw Wave | Solista aditivo | T |
| G082 | Calíope | `leadSynthesizer` | 0/82 · Syn.Calliope | Solista aditivo | T |
| G083 | Solista con soplido | `leadSynthesizer` | 0/83 · Chiffer Lead | Solista aditivo | T |
| G084 | Charang | `leadSynthesizer` | 0/84 · Charang | Solista aditivo | T |
| G085 | Voz solista | `leadSynthesizer` | 0/85 · Solo Vox | Solista aditivo | T |
| G086 | Solista en quintas | `leadSynthesizer` | 0/86 · 5th Saw Wave | Solista aditivo | T |
| G087 | Bajo y solista | `leadSynthesizer` | 0/87 · Bass & Lead | Solista aditivo | T |

### Fondos de sintetizador · 88–95

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G088 | Fantasía | `padSynthesizer` | 0/88 · Fantasia | Fondo modulado | T |
| G089 | Cálido | `padSynthesizer` | 0/89 · Warm Pad | Fondo modulado | T |
| G090 | Polisintetizador | `padSynthesizer` | 0/90 · Polysynth | Fondo modulado | T |
| G091 | Coro espacial | `padSynthesizer` | 0/91 · Space Voice | Fondo modulado | T |
| G092 | Vidrio frotado | `padSynthesizer` | 0/92 · Bowed Glass | Fondo modulado | T |
| G093 | Metálico | `padSynthesizer` | 0/93 · Metal Pad | Fondo modulado | T |
| G094 | Halo | `padSynthesizer` | 0/94 · Halo Pad | Fondo modulado | T |
| G095 | Barrido | `padSynthesizer` | 0/95 · Sweep Pad | Fondo modulado | T |

### Efectos de sintetizador · 96–103

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G096 | Lluvia | `padSynthesizer` | 0/96 · Ice Rain | Síntesis y modulación | T |
| G097 | Banda sonora | `padSynthesizer` | 0/97 · Soundtrack | Síntesis y modulación | T |
| G098 | Cristal | `padSynthesizer` | 0/98 · Crystal | Síntesis y modulación | T |
| G099 | Atmósfera | `padSynthesizer` | 0/99 · Atmosphere | Síntesis y modulación | T |
| G100 | Brillo | `leadSynthesizer` | 0/100 · Brightness | Síntesis y modulación | T |
| G101 | Duendes | `leadSynthesizer` | 0/101 · Goblin | Síntesis y modulación | T |
| G102 | Ecos | `leadSynthesizer` | 0/102 · Echo Drops | Síntesis y modulación | T |
| G103 | Tema estelar | `trumpet` | 0/103 · Star Theme | Síntesis y modulación | T |

### Instrumentos tradicionales · 104–111

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G104 | Sitar | `banjo` | 0/104 · Sitar | Cuerda pulsada | T |
| G105 | Banjo | `banjo` | 0/105 · Banjo | Cuerda pulsada | T |
| G106 | Shamisen | `ukulele` | 0/106 · Shamisen | Cuerda pulsada | T |
| G107 | Koto | `banjo` | 0/107 · Koto | Cuerda pulsada | T |
| G108 | Kalimba | `xylophone` | 0/108 · Kalimba | Lámina pulsada | T |
| G109 | Gaita | `bassoon` | 0/109 · Bagpipe | Armónicos sostenidos | T |
| G110 | Violín tradicional | `violin` | 0/110 · Fiddle | Armónicos sostenidos | T |
| G111 | Shanai | `flute` | 0/111 · Shanai | Armónicos sostenidos | T |

### Percusión melódica · 112–119

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G112 | Campanilla | `xylophone` | 0/112 · Tinkle Bell | Percusión afinada | T |
| G113 | Agogó | `celesta` | 0/113 · Agogo | Percusión afinada | T |
| G114 | Tambor de acero | `vibraphone` | 0/114 · Steel Drums | Percusión afinada | T |
| G115 | Caja china | `xylophone` | 0/115 · Woodblock | Percusión afinada | T |
| G116 | Taiko | `xylophone` | 0/116 · Taiko | Percusión afinada | T |
| G117 | Tom melódico | `xylophone` | 0/117 · Melodic Tom | Percusión afinada | T |
| G118 | Tambor sintético | `xylophone` | 0/118 · Synth Drum | Percusión afinada | T |
| G119 | Plato invertido | `celesta` | 0/119 · Reverse Cym. | Percusión afinada | T |

### Efectos sonoros · 120–127

| ID | Instrumento | Tipo GPIF | SF banco/programa · preset | Modelo Rust | Estado |
|---|---|---|---|---|---|
| G120 | Roce de trastes | `steelGuitar` | 0/120 · Gt.FretNoise | Solo SF | T |
| G121 | Respiración | `recorder` | 0/121 · Breath Noise | Solo SF | T |
| G122 | Oleaje | `recorder` | 0/122 · Seashore | Solo SF | T |
| G123 | Pájaro | `recorder` | 0/123 · Bird | Solo SF | T |
| G124 | Teléfono | `recorder` | 0/124 · Telephone | Solo SF | T |
| G125 | Helicóptero | `recorder` | 0/125 · Helicopter | Solo SF | T |
| G126 | Aplausos | `recorder` | 0/126 · Applause | Solo SF | T |
| G127 | Disparo | `timpani` | 0/127 · Gun Shot | Solo SF | T |

## K · Kits disponibles

La pista de percusión tiene prioridad aunque el programa sea 0. Al activar **Rust ensemble**, el modelo usa el kit efectivo, la tecla MIDI y la intensidad. Los cuatro kits comparten instrumentos auxiliares y modifican afinación, decaimiento o ataque de los cuerpos principales. La columna SF indica el respaldo. Se han probado las 61 teclas directas con cada kit. Ante un kit ausente se debe identificar la aproximación al estándar.

| ID | Kit | SF banco/programa | Estado |
|---|---|---|---|
| K000 | Estándar | 128/0 · Standard | T |
| K008 | Sala | 128/8 · Room | T |
| K032 | Jazz | 128/32 · Jazz | T |
| K040 | Escobillas | 128/40 · Brush | T |

## P · Teclas directas de percusión

Referencia de entrada para [batería y percusión de Guitar Pro 8](https://www.guitar-pro.com/docs/gp8/score/drums). Cuando el dato recibido ya sea una tecla MIDI de salida, reproducirla directamente con el kit. En el caso de una articulación, consultar A antes. Las teclas 33 y 34 escritas en la partitura pertenecen a la pista, con su volumen y panorama propios.

| ID | Tecla MIDI | Elemento | Destino SF en el kit | Estado |
|---|---:|---|---|---|
| P027 | 27 | Efecto High Q | Tecla 27 | T |
| P028 | 28 | Palmada seca | Tecla 28 | T |
| P029 | 29 | Scratch hacia delante | Tecla 29 | T |
| P030 | 30 | Scratch hacia atrás | Tecla 30 | T |
| P031 | 31 | Choque de baquetas | Tecla 31 | T |
| P032 | 32 | Clic cuadrado | Tecla 32 | T |
| P033 | 33 | Clic de metrónomo | Tecla 33 | T |
| P034 | 34 | Campana de metrónomo | Tecla 34 | T |
| P035 | 35 | Bombo 2 | Tecla 35 | T |
| P036 | 36 | Bombo 1 | Tecla 36 | T |
| P037 | 37 | Aro de caja | Tecla 37 | T |
| P038 | 38 | Caja 1 | Tecla 38 | T |
| P039 | 39 | Palmas | Tecla 39 | T |
| P040 | 40 | Caja 2 | Tecla 40 | T |
| P041 | 41 | Tom grave 2 | Tecla 41 | T |
| P042 | 42 | Charles cerrado | Tecla 42 | T |
| P043 | 43 | Tom grave 1 | Tecla 43 | T |
| P044 | 44 | Charles de pedal | Tecla 44 | T |
| P045 | 45 | Tom medio 2 | Tecla 45 | T |
| P046 | 46 | Charles abierto | Tecla 46 | T |
| P047 | 47 | Tom medio 1 | Tecla 47 | T |
| P048 | 48 | Tom agudo 2 | Tecla 48 | T |
| P049 | 49 | Crash 1 | Tecla 49 | T |
| P050 | 50 | Tom agudo 1 | Tecla 50 | T |
| P051 | 51 | Ride 1 | Tecla 51 | T |
| P052 | 52 | Plato chino | Tecla 52 | T |
| P053 | 53 | Campana de ride | Tecla 53 | T |
| P054 | 54 | Pandereta | Tecla 54 | T |
| P055 | 55 | Splash | Tecla 55 | T |
| P056 | 56 | Cencerro | Tecla 56 | T |
| P057 | 57 | Crash 2 | Tecla 57 | T |
| P058 | 58 | Vibraslap | Tecla 58 | T |
| P059 | 59 | Ride 2 | Tecla 59 | T |
| P060 | 60 | Bongó agudo | Tecla 60 | T |
| P061 | 61 | Bongó grave | Tecla 61 | T |
| P062 | 62 | Conga aguda apagada | Tecla 62 | T |
| P063 | 63 | Conga aguda abierta | Tecla 63 | T |
| P064 | 64 | Conga grave | Tecla 64 | T |
| P065 | 65 | Timbal agudo | Tecla 65 | T |
| P066 | 66 | Timbal grave | Tecla 66 | T |
| P067 | 67 | Agogó agudo | Tecla 67 | T |
| P068 | 68 | Agogó grave | Tecla 68 | T |
| P069 | 69 | Cabasa | Tecla 69 | T |
| P070 | 70 | Maracas | Tecla 70 | T |
| P071 | 71 | Silbato corto | Tecla 71 | T |
| P072 | 72 | Silbato largo | Tecla 72 | T |
| P073 | 73 | Güiro corto | Tecla 73 | T |
| P074 | 74 | Güiro largo | Tecla 74 | T |
| P075 | 75 | Claves | Tecla 75 | T |
| P076 | 76 | Caja china aguda | Tecla 76 | T |
| P077 | 77 | Caja china grave | Tecla 77 | T |
| P078 | 78 | Cuíca apagada | Tecla 78 | T |
| P079 | 79 | Cuíca abierta | Tecla 79 | T |
| P080 | 80 | Triángulo apagado | Tecla 80 | T |
| P081 | 81 | Triángulo abierto | Tecla 81 | T |
| P082 | 82 | Shaker | Tecla 82 | T |
| P083 | 83 | Cascabel | Tecla 83 | T |
| P084 | 84 | Árbol de campanas | Tecla 84 | T |
| P085 | 85 | Castañuelas | Tecla 85 | T |
| P086 | 86 | Surdo apagado | Tecla 86 | T |
| P087 | 87 | Surdo abierto | Tecla 87 | T |

## A · Articulaciones de percusión

Correspondencias de `PercussionMapper.instrumentArticulations` de alphaTab 1.8.4. Consultar primero la definición personalizada del archivo. Los nombres de la librería permiten rastrear el gesto exacto. Usar la clave completa, incluido el elemento. Las dos entradas 83 tienen identidades diferentes. La salida puede compartir muestra con otras articulaciones y perder matices. Registrar la pérdida en CA-MA07. Se contrastaron las 95 claves y sus salidas con la versión instalada de alphaTab. Las filas A siguen pendientes de validación individual con archivos nativos. El motor recibe la tecla de salida, por lo que varios gestos pueden sonar iguales.

| ID | Clave de alphaTab | Gesto | Salida MIDI | Estado |
|---|---|---|---|---|
| A029 | `Ride Cymbal 2.29` | Ride (choke) 2 | P059 | P |
| A030 | `Reverse Cymbal.30` | Reverse Cymbal (hit) | P049 | P |
| A031 | `Sticks.31` | Snare (side stick) 2 | P040 | P |
| A033 | `Metronome.33` | Metronome (hit) | P037 | P |
| A034 | `Metronome.34` | Metronome (bell) | P038 | P |
| A035 | `Acoustic Kick Drum.35` | Kick (hit) | P035 | P |
| A036 | `Kick Drum.36` | Kick (hit) 2 | P036 | P |
| A037 | `Snare.37` | Snare (side stick) | P037 | P |
| A038 | `Snare.38` | Snare (hit) | P038 | P |
| A039 | `Hand Clap.39` | Hand Clap (hit) | P039 | P |
| A040 | `Electric Snare.40` | Electric Snare (hit) | P040 | P |
| A041 | `Very Low Floor Tom.41` | Low Floor Tom (hit) | P041 | P |
| A042 | `Charley.42` | Hi-Hat (closed) | P042 | P |
| A043 | `Tom Very Low.43` | Very Low Tom (hit) | P043 | P |
| A044 | `Charley.44` | Pedal Hi-Hat (hit) | P044 | P |
| A045 | `Tom Low.45` | Low Tom (hit) | P045 | P |
| A046 | `Charley.46` | Hi-Hat (open) | P046 | P |
| A047 | `Tom Medium.47` | Mid Tom (hit) | P047 | P |
| A048 | `Tom High.48` | High Tom (hit) | P048 | P |
| A049 | `Crash High.49` | Crash high (hit) | P049 | P |
| A050 | `Tom Very High.50` | High Floor Tom (hit) | P050 | P |
| A051 | `Ride.51` | Ride (middle) | P051 | P |
| A052 | `China.52` | China (hit) | P052 | P |
| A053 | `Ride.53` | Ride (bell) | P053 | P |
| A054 | `Tambourine.54` | Tambourine (hit) | P054 | P |
| A055 | `Splash.55` | Splash (hit) | P055 | P |
| A056 | `Cowbell Medium.56` | Cowbell medium (hit) | P056 | P |
| A057 | `Crash Medium.57` | Crash medium (hit) | P057 | P |
| A058 | `Vibraslap.58` | Vibraslap (hit) | P058 | P |
| A059 | `Ride Cymbal 2.59` | Ride (edge) 2 | P059 | P |
| A060 | `Bongo High.60` | Bongo High (hit) | P060 | P |
| A061 | `Bongo Low.61` | Bongo Low (hit) | P061 | P |
| A062 | `Conga High.62` | Conga high (mute) | P062 | P |
| A063 | `Conga High.63` | Conga high (hit) | P063 | P |
| A064 | `Conga Low.64` | Conga low (hit) | P064 | P |
| A065 | `Timbale High.65` | Timbale high (hit) | P065 | P |
| A066 | `Timbale Low.66` | Timbale low (hit) | P066 | P |
| A067 | `Agogo High.67` | Agogo high (hit) | P067 | P |
| A068 | `Agogo Low.68` | Agogo low (hit) | P068 | P |
| A069 | `Cabasa.69` | Cabasa (hit) | P069 | P |
| A070 | `Left Maraca.70` | Left Maraca (hit) | P070 | P |
| A071 | `Whistle High.71` | Whistle high (hit) | P071 | P |
| A072 | `Whistle Low.72` | Whistle low (hit) | P072 | P |
| A073 | `Guiro.73` | Guiro (hit) | P073 | P |
| A074 | `Guiro.74` | Guiro (scrap-return) | P074 | P |
| A075 | `Claves.75` | Claves (hit) | P075 | P |
| A076 | `Woodblock High.76` | Woodblock high (hit) | P076 | P |
| A077 | `Woodblock Low.77` | Woodblock low (hit) | P077 | P |
| A078 | `Cuica.78` | Cuica (mute) | P078 | P |
| A079 | `Cuica.79` | Cuica (open) | P079 | P |
| A080 | `Triangle.80` | Triangle (mute) | P080 | P |
| A081 | `Triangle.81` | Triangle (hit) | P081 | P |
| A082 | `Shaker.82` | Shaker (hit) | P082 | P |
| A083a | `Jingle Bell.83` | Jingle Bell (hit) | P053 | P |
| A083b | `Tinkle Bell.83` | Tinkle Bell (hit) | P053 | P |
| A084 | `Bell Tree.84` | Bell Tree (hit) | P053 | P |
| A085 | `Castanets.85` | Castanets (hit) | P085 | P |
| A086 | `Surdo.86` | Surdo (hit) | P086 | P |
| A087 | `Surdo.87` | Surdo (mute) | P087 | P |
| A091 | `Snare.91` | Snare (rim shot) | P038 | P |
| A092 | `Charley.92` | Hi-Hat (half) | P046 | P |
| A093 | `Ride.93` | Ride (edge) | P051 | P |
| A094 | `Ride.94` | Ride (choke) | P051 | P |
| A095 | `Splash.95` | Splash (choke) | P055 | P |
| A096 | `China.96` | China (choke) | P052 | P |
| A097 | `Crash High.97` | Crash high (choke) | P049 | P |
| A098 | `Crash Medium.98` | Crash medium (choke) | P057 | P |
| A099 | `Cowbell Low.99` | Cowbell low (hit) | P056 | P |
| A100 | `Cowbell Low.100` | Cowbell low (tip) | P056 | P |
| A101 | `Cowbell Medium.101` | Cowbell medium (tip) | P056 | P |
| A102 | `Cowbell High.102` | Cowbell high (hit) | P056 | P |
| A103 | `Cowbell High.103` | Cowbell high (tip) | P056 | P |
| A104 | `Bongo High.104` | Bongo High (mute) | P060 | P |
| A105 | `Bongo High.105` | Bongo High (slap) | P060 | P |
| A106 | `Bongo Low.106` | Bongo Low (mute) | P061 | P |
| A107 | `Bongo Low.107` | Bongo Low (slap) | P061 | P |
| A108 | `Conga Low.108` | Conga low (slap) | P064 | P |
| A109 | `Conga Low.109` | Conga low (mute) | P064 | P |
| A110 | `Conga High.110` | Conga high (slap) | P063 | P |
| A111 | `Tambourine.111` | Tambourine (return) | P054 | P |
| A112 | `Tambourine.112` | Tambourine (roll) | P054 | P |
| A113 | `Tambourine.113` | Tambourine (hand) | P054 | P |
| A114 | `Grancassa.114` | Grancassa (hit) | P043 | P |
| A115 | `Piatti.115` | Piatti (hit) | P049 | P |
| A116 | `Piatti.116` | Piatti (hand) | P049 | P |
| A117 | `Cabasa.117` | Cabasa (return) | P069 | P |
| A118 | `Left Maraca.118` | Left Maraca (return) | P070 | P |
| A119 | `Right Maraca.119` | Right Maraca (hit) | P070 | P |
| A120 | `Right Maraca.120` | Right Maraca (return) | P070 | P |
| A122 | `Shaker.122` | Shaker (return) | P082 | P |
| A123 | `Bell Tree.123` | Bell Tree (return) | P053 | P |
| A124 | `Golpe.124` | Golpe (thumb) | P062 | P |
| A125 | `Golpe.125` | Golpe (finger) | P062 | P |
| A126 | `Ride Cymbal 2.126` | Ride (middle) 2 | P059 | P |
| A127 | `Ride Cymbal 2.127` | Ride (bell) 2 | P059 | P |

## X · Variantes y casos de importación

Estas filas complementan la cobertura MIDI para instrumentos que comparten programa, sonidos cambiantes y pistas sin correspondencia directa. X001–X005 reproducen combinaciones observadas en los metadatos de [archivos del proyecto](../extra/). Las demás son casos de aceptación propuestos. Los destinos aproximados solo se usan si falta un programa válido y se informa de la sustitución.

| ID | Entrada | Decisión en híbrido | Estado |
|---|---|---|---|
| X001 | `steelGuitar`, D-Steel, 25 | G025. Respetar afinación y calibre si están disponibles. | P |
| X002 | `electricGuitar`, Strat-Guitar, 27 | G027. Conservar la identificación de pastilla si existe. | P |
| X003 | `electricGuitar`, Strat-Guitar, 29 | G029. El mismo identificador de banco RSE admite otros sonidos. | P |
| X004 | `electricBass`, Pre-Bass, 33 | G033. Conservar la técnica de cada ataque. | P |
| X005 | `drumKit` con ruta de piano y programa 0 | K000 y articulaciones del kit. Evitar G000. | P |
| X006 | Ukelele, incluidas afinaciones reentrantes | SF del programa declarado. Si falta, aproximar con G024 en SF. No activar guitarra por coincidencia de programa. | P |
| X007 | Mandolina o instrumento de órdenes dobles | SF declarado o G025 en SF como aproximación. Preservar órdenes y octavas. | P |
| X008 | Banjo de cuatro o cinco cuerdas | G105 opcional si ese es el programa declarado, con respaldo SF. No atribuir el timbre a cualquier tipo GPIF `banjo`. | P |
| X009 | Guitarra de doce cuerdas escrita en seis órdenes | G025 en SF si es acústica de acero o programa real si existe. Simular solo si el modelo cubre los órdenes dobles. | P |
| X010 | Guitarra barítona, extendida o con afinación alternativa | Conservar el programa. SF si el rango, la afinación o el número de cuerdas no son compatibles. | P |
| X011 | Bajo extendido, acústico o sin trastes | Discriminar G032–G037 por programa y datos de pista. G038–G039 usan síntesis opcional o SF. | P |
| X012 | Teclado con dos pentagramas | Compartir la identidad de pista, respetar voces y programas. No duplicar notas. | P |
| X013 | Cambio de sonido o banco a mitad de compás | Recalcular desde el evento efectivo, también al entrar por salto o repetición. | P |
| X014 | Kit personalizado o nota de percusión con índice de pista | Resolver la articulación local y su salida antes de buscar la clave en A. Registrar cualquier tecla sin muestra. | P |
| X015 | Gesto con identificador ambiguo, por ejemplo 83 | Conservar el elemento cuando se conozca. Si solo queda el número, informar de la ambigüedad. Para ambas filas A083 la salida es P053. La tecla MIDI directa P083 se mantiene. | P |
| X016 | Instrumento RSE, de orquesta, tradicional o de usuario sin fila propia | Registrar tipo, ruta de sonido y versión si existen. Aplicar el modelo del programa efectivo o su respaldo SF. Añadir una fila estable si requiere una conversión específica. | P |
| X017 | Banco melódico ausente con programa válido | Usar SF 0 con el programa solicitado. Identificar el banco sustituido. | P |
| X018 | Instrumento melódico sin programa recuperable ni equivalencia | Usar SF G000 provisional con aviso y permitir reasignar. Conservar metadatos originales. | P |
| X019 | Kit desconocido | K000 con aviso. Nunca convertir el número del kit a programa melódico. | P |
| X020 | Banco completo ausente o ilegible | Informar del error y ofrecer recuperación según MA06. No marcar la pista como reproducida. | P |

## Control de cobertura

Al ampliar la matriz comprobar que G contiene exactamente una fila por programa 0–127, P una por tecla 27–87 y K todos los presets del banco 128 instalado. Cada salida A debe referirse a una P existente y cada clave de articulación debe aparecer una sola vez. Ejecutar 244 combinaciones K × P por banco. Contrastar las variantes con proyectos guardados por cada versión de Guitar Pro que se anuncie como admitida, siguiendo [CA-R41](05-criterios-aceptacion.md). Diferenciar en el informe la presencia del preset, la importación correcta, el sonido audible y la fidelidad del timbre.
