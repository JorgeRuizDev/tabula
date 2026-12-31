/**
 * The rows of the writing bar, grouped as in the reference editor (02 bis): each one can be
 * shown or hidden, and all the shown ones stay in view. Each button names an action of the
 * catalog, so its label, key and availability come from there.
 * Glyphs are SMuFL code points, drawn with Bravura, the music font of the score.
 */

export interface ToolButton {
    action: string;
    /** Short text under or beside the glyph */
    text: string;
    /** Music glyph (Bravura) */
    glyph?: string;
    /** Plain text drawn as the icon, when there is no music glyph for it */
    icon?: string;
    /** Font Awesome icon */
    fa?: string;
}

export interface ToolRow {
    id: string;
    label: string;
    buttons: ToolButton[];
}

const g = (code: number, ...more: number[]) => String.fromCodePoint(code, ...more);
// Letters of the dynamics in the music font
const P = 0xE520, M = 0xE521, F = 0xE522;
const dynamic = (name: string): ToolButton => ({
    action: `dynamic-${name}`,
    text: "",
    glyph: [...name].map((letter) => String.fromCodePoint({ p: P, m: M, f: F }[letter as "p"]!)).join(""),
});

export const TOOL_ROWS: ToolRow[] = [
    {
        id: "rhythm",
        label: "Rhythm",
        buttons: [
            { action: "duration1", text: "1/1", glyph: g(0xE1D2) },
            { action: "duration2", text: "1/2", glyph: g(0xE1D3) },
            { action: "duration4", text: "1/4", glyph: g(0xE1D5) },
            { action: "duration8", text: "1/8", glyph: g(0xE1D7) },
            { action: "duration16", text: "1/16", glyph: g(0xE1D9) },
            { action: "duration32", text: "1/32", glyph: g(0xE1DB) },
            { action: "duration64", text: "1/64", glyph: g(0xE1DD) },
            { action: "dot", text: "Dot", icon: "♩." },
            { action: "doubleDot", text: "Double dot", icon: "♩.." },
            { action: "triplet", text: "Triplet", glyph: g(0xE883) },
            { action: "tuplet", text: "Tuplet", icon: "⌐n¬" },
            { action: "rest", text: "Rest", glyph: g(0xE4E5) },
            { action: "tie", text: "Tie", icon: "‿" },
            { action: "tieBeat", text: "Tie beat", icon: "‿‿" },
        ],
    },
    {
        id: "bars",
        label: "Bars",
        buttons: [
            { action: "insertBarBefore", text: "Before", icon: "+|" },
            { action: "insertBarAfter", text: "After", icon: "|+" },
            { action: "deleteBar", text: "Delete", fa: "trash-can" },
            { action: "duplicateBars", text: "Duplicate", fa: "clone" },
            { action: "clef", text: "Clef", glyph: g(0xE050) },
            { action: "timeSignature", text: "Meter", icon: "𝄴" },
            { action: "keySignature", text: "Key", icon: "♯♯" },
            { action: "tempo", text: "Tempo", icon: "♩=" },
            { action: "tripletFeel", text: "Swing", glyph: g(0xE1D7, 0xE883) },
            { action: "doubleBar", text: "Double bar", icon: "‖" },
            { action: "anacrusis", text: "Pickup", icon: "⌐♪" },
            { action: "fillRests", text: "Fill", glyph: g(0xE4E5) },
            { action: "fixBar", text: "Fix length", fa: "ruler-horizontal" },
        ],
    },
    {
        id: "notes",
        label: "Notes",
        buttons: [
            { action: "insertBefore", text: "Before", icon: "+♩" },
            { action: "insertAfter", text: "After", icon: "♩+" },
            { action: "transpose", text: "Transpose", icon: "♭♯" },
            { action: "staccato", text: "Staccato", glyph: g(0xE4A2) },
            { action: "accent", text: "Accent", glyph: g(0xE4A0) },
            { action: "heavyAccent", text: "Marcato", glyph: g(0xE4AC) },
            { action: "tenuto", text: "Tenuto", glyph: g(0xE4A4) },
            { action: "ghost", text: "Ghost", icon: "( )" },
            { action: "dead", text: "Dead", glyph: g(0xE0A9) },
            { action: "ottava8va", text: "Octave up", icon: "8va" },
            { action: "ottava8vb", text: "Octave down", icon: "8vb" },
            { action: "fermata", text: "Fermata", glyph: g(0xE4C0) },
            { action: "tremolo16", text: "Tremolo", glyph: g(0xE222) },
            { action: "trill", text: "Trill", glyph: g(0xE566) },
            { action: "graceBefore", text: "Grace", glyph: g(0xE560) },
            { action: "graceOn", text: "On beat", glyph: g(0xE562) },
        ],
    },
    {
        id: "repeats",
        label: "Repeats",
        buttons: [
            { action: "repeatStart", text: "Start", glyph: g(0xE040) },
            { action: "repeatEnd", text: "End", glyph: g(0xE041) },
            { action: "endings", text: "Endings", icon: "1┐" },
            { action: "direction", text: "Segno, coda", glyph: g(0xE048) },
            { action: "simile", text: "Bar", glyph: g(0xE500) },
            { action: "simileDouble", text: "2 bars", glyph: g(0xE501) },
        ],
    },
    {
        id: "tab",
        label: "Tab",
        buttons: [
            { action: "bend", text: "Bend", icon: "⤴" },
            { action: "hammer", text: "Hammer", icon: "⌒" },
            { action: "slide", text: "Slide", icon: "╱" },
            { action: "slideShift", text: "Shift slide", icon: "╱•" },
            { action: "slideInBelow", text: "From below", icon: "↗3" },
            { action: "slideInAbove", text: "From above", icon: "↘3" },
            { action: "slideOutDown", text: "Out down", icon: "3↘" },
            { action: "slideOutUp", text: "Out up", icon: "3↗" },
            { action: "letRing", text: "Let ring", icon: "l.r." },
            { action: "palmMute", text: "Palm mute", icon: "P.M." },
            { action: "vibrato", text: "Vibrato", icon: "∿" },
            { action: "wideVibrato", text: "Wide", icon: "≋" },
            { action: "tap", text: "Tap", icon: "T" },
            { action: "slap", text: "Slap", icon: "S" },
            { action: "pop", text: "Pop", icon: "P" },
            { action: "deadSlap", text: "Dead slap", icon: "✕" },
            { action: "arpeggioUp", text: "Arp. up", glyph: g(0xE634) },
            { action: "arpeggioDown", text: "Arp. down", glyph: g(0xE635) },
            { action: "harmonic", text: "Harmonic", icon: "N.H." },
            { action: "artificialHarmonic", text: "Artificial", icon: "A.H." },
            { action: "whammy", text: "Whammy", icon: "w/bar" },
            { action: "barVibrato", text: "Bar vib.", icon: "∿∿" },
            { action: "wahOpen", text: "Wah open", icon: "o" },
            { action: "wahClosed", text: "Wah closed", icon: "+" },
        ],
    },
    {
        id: "dynamics",
        label: "Dynamics",
        buttons: [
            { action: "crescendo", text: "Cresc.", glyph: g(0xE53E) },
            { action: "decrescendo", text: "Dim.", glyph: g(0xE53F) },
            // fp, sf, sfz and the like are not kept by the Guitar Pro file
            ...["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff"].map(dynamic),
        ],
    },
    {
        id: "performance",
        label: "Performance",
        buttons: [
            { action: "leftFinger", text: "Left hand", fa: "hand" },
            { action: "rightFinger", text: "Right hand", fa: "hand-point-up" },
            { action: "stringNumber", text: "String", icon: "①" },
            { action: "pickDown", text: "Down", glyph: g(0xE610) },
            { action: "pickUp", text: "Up", glyph: g(0xE612) },
            { action: "brushDown", text: "Strum down", icon: "↓" },
            { action: "brushUp", text: "Strum up", icon: "↑" },
            { action: "rasgueado", text: "Rasgueado", icon: "rasg." },
            { action: "golpeFinger", text: "Golpe", icon: "g" },
            { action: "golpeThumb", text: "Golpe p", icon: "gp" },
        ],
    },
    {
        id: "text",
        label: "Text",
        buttons: [
            { action: "text", text: "Text", icon: "TXT" },
            { action: "section", text: "Section", icon: "Sect." },
            { action: "chord", text: "Chord", icon: "G7" },
            { action: "detectChord", text: "Detect", fa: "wand-magic-sparkles" },
            { action: "fingerings", text: "Fingerings", fa: "table-cells" },
            { action: "fingering", text: "Next", fa: "rotate" },
            { action: "scale", text: "Scale", fa: "grip" },
            { action: "lyrics", text: "Lyrics", icon: "LYR" },
            { action: "lyric", text: "Syllable", icon: "la-" },
        ],
    },
    {
        id: "format",
        label: "Format",
        buttons: [
            { action: "stemsUp", text: "Stems up", glyph: g(0xE1D5) },
            { action: "stemsDown", text: "Stems down", glyph: g(0xE1D6) },
            { action: "stemsAuto", text: "Auto", icon: "↕" },
        ],
    },
];

/** Shown the first time: what is used most */
export const DEFAULT_ROWS = ["rhythm", "notes", "tab"];

/** In the side bar the first time, so the chords are found without opening the Text row */
export const DEFAULT_FAVORITES = ["chord", "detectChord", "text", "palmMute", "hammer", "slide"];

export function toolButton(action: string): ToolButton | undefined {
    for (const row of TOOL_ROWS) {
        const button = row.buttons.find((item) => item.action === action);
        if (button) return button;
    }
}
