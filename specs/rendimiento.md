# Rendimiento: tamaño y apertura

Medido con `deno run -A tools/bundle-report.ts dist`, que sigue los imports estáticos de cada página y da los tamaños en gzip, como los serviría un CDN.

## Línea base (30-12-2026, antes de retirar el backend)

`dist/`: 33,6 MB sin los `.gz`.

| Página | JS gz KB | CSS gz KB |
|---|---:|---:|
| Entrada (primera pintura) | 142,0 | 37,6 |
| Library | 11,2 | 1,8 |
| Tab (reproductor) | 496,5 | 14,2 |
| TabConfig | 15,8 | 0,3 |
| Tuner | 12,9 | 2,2 |
| Settings | 6,8 | 0,3 |

Lo que más pesa:

| Archivo | KB | Nota |
|---|---:|---|
| `ort-wasm-simd-threaded.wasm` | 14 501 | Solo para la voz (Piper) |
| `piano.mp3` | 2 468 | Muestras del motor de audio |
| `strings.mp3` | 1 679 | |
| `drum-kit.mp3` | 1 372 | |
| `inspect-worker.js` | 1 204 | alphaTab entero, otra vez |
| `alphaTab.js` | 1 192 | |
| `synth-worker.js` | 1 183 | alphaTab entero, otra vez |
| `alphaTab.worklet.js` | 1 131 | |
| `alphaTab.worker.js` | 1 131 | |
| `Tab.js` | 579 | Página del reproductor |
| `font/Bravura.*` | ~3 600 | Cinco formatos de la misma fuente |

Además, la entrada espera la conexión a Supabase (`await connect()` en `main.ts`) antes de montar la app.

Tests: 386 unitarios en verde.

## Presupuesto

- Biblioteca (entrada + página): ≤ 120 KB gz de JS y ≤ 40 KB gz de CSS. `tools/bundle-report.ts --budget` falla si se pasa.
- Reproductor: una sola copia de alphaTab en la caché.
- Nada de red ni de `await` antes de la primera pintura.
