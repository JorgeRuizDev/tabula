# Third-party notices

Tabula ships these works, or parts of them, with the app. Each one keeps its own license.

## In the app

| Work | What Tabula takes from it | License |
| --- | --- | --- |
| [alphaTab](https://github.com/CoderLine/alphaTab), © Daniel Kuschny and contributors | Reading, drawing and playing the scores, its workers and its worklet | [MPL-2.0](https://www.mozilla.org/MPL/2.0/) |
| [Bravura](https://github.com/steinbergmedia/bravura), © Steinberg Media Technologies | The music font of the scores (`public/font`) | [SIL OFL 1.1](public/font/Bravura-OFL.txt) |
| [Sonivox EAS](https://android.googlesource.com/platform/external/sonivox/), © Sonic Network Inc., through the bank published at [musical-artifacts.com/artifacts/1517](https://musical-artifacts.com/artifacts/1517) | The General MIDI soundfont (`public/soundfont`) | [Apache-2.0](public/soundfont/LICENSE) |
| [Archivo](https://github.com/Omnibus-Type/Archivo), © Omnibus-Type, through Fontsource | The type of the pages | SIL OFL 1.1 |
| [Bootstrap](https://getbootstrap.com), © The Bootstrap Authors | The base of the styles | MIT |
| [Font Awesome Free](https://fontawesome.com), © Fonticons, Inc. | The icons | Icons CC BY 4.0, code MIT |
| [Vue](https://vuejs.org) and [Vue Router](https://router.vuejs.org), © Evan You and contributors | The pages | MIT |
| [Zod](https://zod.dev), © Colin McDonnell | Checking what is saved and imported | MIT |
| [zip.js](https://github.com/gildas-lormeau/zip.js), © Gildas Lormeau | Reading and writing .gp and .gpc archives | BSD-3-Clause |
| [wasm-media-encoders](https://github.com/arseneyr/wasm-media-encoders), © Arseney Rudnev | Turning FLAC into Ogg on import | MIT (the encoders inside: LAME LGPL-2.0, libvorbis BSD-3-Clause) |
| [Foley](https://github.com/foleyjs/foley) | Short interface sounds | MIT |
| [vue3-notification](https://github.com/kyvg/vue3-notification), © kyvg | Notices | MIT |
| [vue3-dropzone](https://github.com/jaxtheprime/vue3-dropzone) | Dropping files on the page | MIT |
| [Supabase JS](https://github.com/supabase/supabase-js), © Supabase | The optional sync, loaded only when it is set up | MIT |

## Sounds made for Tabula from free recordings

| File | From | License |
| --- | --- | --- |
| `src/audio/drum-kit.mp3` | [MuldjordKit](https://drumgizmo.org), © Lars Muldjord, mixed and shortened | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `src/audio/piano.mp3` | [Salamander Grand Piano](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html), © Alexander Holm, some notes shortened | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `src/audio/strings.mp3` | [VSCO 2 Community Edition](https://vis.versilstudios.com/vsco-community.html), Versilian Studios | CC0 |

## Downloaded only when asked for

The spoken cues download, on demand, a voice of [Piper](https://github.com/rhasspy/piper) (MIT) from
[Hugging Face](https://huggingface.co/rhasspy/piper-voices), with [ONNX Runtime Web](https://onnxruntime.ai) (MIT,
© Microsoft) and [@piper-plus/g2p](https://www.npmjs.com/package/@piper-plus/g2p) (MIT). Each voice has its own
license in its model card; the app only offers voices that allow any use.
