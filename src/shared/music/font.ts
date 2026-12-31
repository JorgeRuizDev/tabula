// The music font of the scores. Only woff2: every browser that runs Tabula reads it, and alphaTab would
// otherwise list woff and otf too.
import { FontFileFormat } from "@coderline/alphatab";

export const MUSIC_FONT_SOURCES = new Map([[FontFileFormat.Woff2, "/font/Bravura.woff2"]]);
