// The Spanish phonemizer of Piper ships JavaScript without types: what Tabula uses of it, for vue-tsc.
// Deno reads the types of its JavaScript instead.
declare module "@piper-plus/g2p/es" {
    export class SpanishG2P {
        phonemize(text: string, options: { language: string }): { tokens: string[] };
    }
}
