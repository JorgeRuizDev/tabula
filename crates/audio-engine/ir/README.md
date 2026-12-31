# Respuestas a impulsos de pantallas

Las dos capturas de **Bastian Karschewski (Jester Dyne Productions)** están dedicadas al dominio público bajo [CC0](https://creativecommons.org/publicdomain/zero/1.0/). En los dos paquetes v1.0, la
página 3 del manual indica la licencia de 2022, la 5 identifica la toma y la 6 describe el equipo. Las marcas identifican el material medido.

| ID | Fuente y toma                                                                                    | Pantalla y micrófono                                               | Archivo         | Energía conservada |
| -- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | --------------- | ------------------ |
| 2  | [Brutal IR Pack](https://www.jester-dyne-productions.com/brutal-ir-pack/), 1 · Cookie Monster    | Behringer BG412S modificada, Celestion Vintage 30, Shure SM57      | `vintage30.pcm` | 99,755 %           |
| 3  | [Emerald IR Pack](https://www.jester-dyne-productions.com/emerald-ir-pack/), 1 · Nacho Guacamole | Marshall 1960AX 4×12, Celestion Greenback G12M de 25 W, Shure SM57 | `greenback.pcm` | 99,986 %           |

Cada archivo ocupa 6144 bytes en PCM de 24 bits con signo, little-endian, mono a 48 kHz. Se conservan las primeras 2048 muestras (42,67 ms), con una caída de coseno en las últimas 256. El porcentaje
compara la suma de cuadrados del PCM recortado y fundido con el WAV completo, antes del ajuste de ganancia. Al acortar la cola se pierde parte del ambiente de la sala. El [módulo Rust](../src/ir.rs)
integra los datos al compilar. El navegador no descarga los paquetes.

## Reproducir la conversión

1. Descargar [Brutal 1.0](https://www.jester-dyne-productions.com/content/files/2023/04/JestersBrutalPack_1.0.zip) y
   [Emerald 1.0](https://www.jester-dyne-productions.com/content/files/2023/04/Emerald-Pack-1.0.zip). Comprobar los SHA-256 de la tabla.
2. De la carpeta `Impulses/48kHz` de cada paquete extraer los dos WAV indicados a `audio-engine/target/ir-source/`.
3. Desde la raíz del proyecto ejecutar `python audio-engine/ir/convert.py audio-engine/target/ir-source` y comprobar los PCM. Para incorporar cambios,
   [recompilar el módulo y el laboratorio](../README.md).

| Archivo                   | SHA-256                                                            |
| ------------------------- | ------------------------------------------------------------------ |
| JestersBrutalPack_1.0.zip | `299dc053f01ebd1e980459adc48f9c6b8a8c7af91917b4f946512eefdbb311ea` |
| 1_Cookie_Monster.wav      | `48b4e8dc8bde8595f8b8153128e99debd981c30b2b7a427e8bf8f3db0a84f49f` |
| vintage30.pcm             | `360c9539ed626901a8375890075148eb777d8d92b0dec47052b0d25743e4dc21` |
| Emerald-Pack-1.0.zip      | `a5b3eeea4816bf94d85182341877b42876dfa0cd6c2c570cf6761933b0c79d70` |
| 1_Nacho_Guacamole_48.wav  | `c1d0a337732ae6407b30055305e3ae579a9231b0a515b27795fb206946ef19fb` |
| greenback.pcm             | `a23806cf80946ed4dc023d5c236dccfe03fc33134984612dee8b8aa07db27816` |
