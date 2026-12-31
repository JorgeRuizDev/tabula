/**
 * Actions of the score editor and their keys (02 bis, N04). The key handler, the command
 * search, the contextual bar and the help read this one table, so they always agree.
 */

export type Scope = "note" | "beat" | "selection" | "bar" | "track" | "edit" | "view";

export interface Action {
    id: string;
    label: string;
    /** As `keyOf` writes them. The first one is shown. */
    keys: string[];
    scope: Scope;
    /** Also offered in the contextual bar */
    context?: boolean;
}

const action = (id: string, label: string, scope: Scope, keys: string[] = [], context = false): Action => ({ id, label, keys, scope, context });

export const ACTIONS: Action[] = [
    // Cursor and selection
    action("previousBeat", "Previous beat", "view", ["ArrowLeft"]),
    action("nextBeat", "Next beat. At the end of the track, add a bar", "view", ["ArrowRight", "Enter"]),
    action("stringUp", "String above", "view", ["ArrowUp"]),
    action("stringDown", "String below", "view", ["ArrowDown"]),
    action("previousBar", "Previous bar", "view", ["Ctrl+ArrowLeft"]),
    action("nextBar", "Next bar", "view", ["Ctrl+ArrowRight"]),
    action("firstBeat", "First beat of the bar", "view", ["Home"]),
    action("lastBeat", "Last beat of the bar", "view", ["End"]),
    action("selectLeft", "Select one beat less or more, to the left", "selection", ["Shift+ArrowLeft", "Shift+ArrowUp"]),
    action("selectRight", "Select one beat more or less, to the right", "selection", ["Shift+ArrowRight", "Shift+ArrowDown"]),
    action("selectBarLeft", "Select by bars, to the left", "selection", ["Ctrl+Shift+ArrowLeft"]),
    action("selectBarRight", "Select by bars, to the right", "selection", ["Ctrl+Shift+ArrowRight"]),
    action("selectAll", "Select the whole voice", "selection", ["Ctrl+A"]),
    action("undo", "Undo", "edit", ["Ctrl+Z"]),
    action("redo", "Redo", "edit", ["Ctrl+Y", "Ctrl+Shift+Z"]),

    // Notes
    action("fret", "Write a fret: 0 for an open string, two digits in a row for 10 or more", "note", ["0–9"]),
    action("deleteNote", "Delete the note or the selection. An empty beat stays as a rest", "note", ["Backspace", "Delete"], true),
    action("deleteNoteBack", "Delete the note and go back", "note", ["Alt+Backspace", "Alt+Delete"]),
    action("noteLeft", "Move the note to the previous beat", "note", ["Alt+ArrowLeft"], true),
    action("noteRight", "Move the note to the next beat", "note", ["Alt+ArrowRight"], true),
    action("noteUpPitch", "String above, same pitch", "note", ["Alt+ArrowUp"], true),
    action("noteDownPitch", "String below, same pitch", "note", ["Alt+ArrowDown"], true),
    action("noteUpFret", "String above, same fret", "note", ["Ctrl+Alt+ArrowUp"]),
    action("noteDownFret", "String below, same fret", "note", ["Ctrl+Alt+ArrowDown"]),
    action("fretUp", "One fret up", "note", ["Alt+Shift+ArrowUp"], true),
    action("fretDown", "One fret down", "note", ["Alt+Shift+ArrowDown"], true),
    action("octaveUp", "One octave up", "note", ["Ctrl+Alt+Shift+ArrowUp"]),
    action("octaveDown", "One octave down", "note", ["Ctrl+Alt+Shift+ArrowDown"]),
    action("transpose", "Transpose the selection…", "selection", ["Shift+K"]),

    // Rhythm
    action("shorter", "Shorter figure", "selection", ["+"], true),
    action("longer", "Longer figure", "selection", ["-"], true),
    ...[1, 2, 4, 8, 16, 32, 64].map((duration) => action(`duration${duration}`, `Figure 1/${duration}`, "selection")),
    action("dot", "Dot", "selection", [".", "*"], true),
    action("doubleDot", "Double dot", "selection", ["Ctrl+.", "Ctrl+*"]),
    action("rest", "Turn into a rest", "selection", ["R"], true),
    action("triplet", "Triplet: three in the time of this beat", "beat", ["/"], true),
    ...[2, 3, 4, 5, 6, 7, 8, 9].map((count) => action(`tuplet${count}`, `Group of ${count}`, "beat", [`Ctrl+Alt+Shift+${count}`])),
    action("tie", "Tie to the same note in the next beat", "note", ["L"], true),
    action("tieBeat", "Tie the whole beat or chord", "beat", ["Shift+L"]),
    action("fermata", "Fermata", "beat", ["F"]),
    action("graceBefore", "Grace note before the beat", "selection", ["G"]),
    action("graceOn", "Grace note on the beat", "selection", ["Ctrl+Alt+G"]),
    ...[1, 2, 3, 4].map((voice) => action(`voice${voice}`, `Voice ${voice}`, "view", [`Ctrl+Alt+${voice}`])),
    action("dynamics", "Dynamics, ppp to fff…", "selection", ["Alt+Shift+D"]),
    ...["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff"].map((value) => action(`dynamic-${value}`, `Dynamics ${value}`, "selection")),
    action("tenuto", "Tenuto", "note"),
    action("ottava8va", "8va: an octave higher than written", "selection"),
    action("ottava8vb", "8vb: an octave lower than written", "selection"),
    action("ottava15ma", "15ma: two octaves higher than written", "selection"),
    action("ottava15mb", "15mb: two octaves lower than written", "selection"),
    action("leftFinger", "Finger of the fretting hand…", "note"),
    action("rightFinger", "Finger of the picking hand…", "note"),
    action("stringNumber", "String number over the note", "note"),
    action("stemsUp", "Stems up", "selection"),
    action("stemsDown", "Stems down", "selection"),
    action("stemsAuto", "Stems as the score lays them out", "selection"),
    action("clef", "Clef from this bar…", "bar"),
    action("keySignature", "Key signature from this bar…", "bar"),
    action("tripletFeel", "Triplet feel (swing) from this bar…", "bar"),
    action("simile", "Repeat the bar before (%)", "bar"),
    action("simileDouble", "Repeat the two bars before (%%)", "bar"),
    action("direction", "Segno, coda, fine or a jump (D.C., D.S.)…", "bar"),
    action("tuplet", "Group of 2 to 9…", "beat"),
    action("crescendo", "Crescendo", "selection"),
    action("decrescendo", "Diminuendo", "selection"),

    // Beats and bars
    action("insertBefore", "Insert a beat before", "beat", ["Insert", "Alt+E"], true),
    action("insertAfter", "Insert a beat after", "beat", ["Alt+R"], true),
    action("deleteBeat", "Delete the whole beat, with every string", "selection", ["Shift+Backspace", "Shift+Delete"], true),
    action("cut", "Cut the selected beats of this track (they stay as rests)", "selection", ["Ctrl+X"]),
    action("copy", "Copy the selected beats of this track", "selection", ["Ctrl+C"]),
    action("paste", "Paste from the cursor, over as many beats or bars", "beat", ["Ctrl+V"]),
    action("pasteInsert", "Paste making room", "beat", ["Ctrl+Shift+V"]),
    action("pasteRhythm", "Paste only the rhythm, keeping the notes", "beat", ["Ctrl+Alt+V"]),
    action("cutBars", "Cut the selected bars of every track", "bar", ["Ctrl+Shift+X"]),
    action("copyBars", "Copy the selected bars of every track", "bar", ["Ctrl+Shift+C"]),
    action("clone", "Repeat the selected beats until the end of the bar", "selection", ["C"], true),
    action("duplicateBar", "Copy the bar over the next one, in this track", "bar", ["Alt+C"]),
    action("duplicateBars", "Duplicate the bars in every track", "bar", ["Alt+Shift+C"]),
    action("insertBarBefore", "Insert a bar before, in every track", "bar", ["Ctrl+Insert", "Alt+Shift+E"]),
    action("insertBarAfter", "Insert a bar after, in every track", "bar", ["Alt+Shift+R"]),
    action("deleteBar", "Delete the bar in every track", "bar", ["Ctrl+Delete", "Ctrl+Backspace"]),
    action("appendBar", "Add a bar at the end, in every track", "bar"),
    action("fillRests", "Complete the bar with rests", "bar", [], true),
    action("fixBar", "Fix the length of the bar", "bar", ["Shift+B"]),
    action("timeSignature", "Time signature from this bar…", "bar", ["Shift+T"]),
    action("tempo", "Tempo from this bar…", "bar", ["Shift+M"]),
    action("anacrusis", "Pickup: the first bar may be shorter", "bar", ["Alt+Shift+A"]),
    action("doubleBar", "Double bar line", "bar", ["\\"]),
    action("repeatStart", "Start of repeat", "bar", ["["]),
    action("repeatEnd", "End of repeat…", "bar", ["]"]),
    action("endings", "Alternate endings…", "bar"),
    action("section", "Section, such as Verse…", "bar", ["Shift+Insert", "Ctrl+Alt++"]),

    // Techniques on a note
    action("dead", "Dead note", "note", ["X"], true),
    action("ghost", "Ghost note", "note", ["O"], true),
    action("palmMute", "Palm mute", "note", ["P"], true),
    action("letRing", "Let ring", "note", ["I"], true),
    action("accent", "Accent", "note", [";"]),
    action("heavyAccent", "Heavy accent", "note", [":"]),
    action("staccato", "Staccato", "note", ["!"]),
    action("hammer", "Hammer-on or pull-off", "note", ["H"], true),
    action("slide", "Legato slide", "note", ["S"], true),
    action("slideShift", "Slide with a new attack", "note", ["Alt+S"]),
    action("slideInBelow", "Slide in from below", "note", ["Alt+B"]),
    action("slideInAbove", "Slide in from above", "note", ["Alt+N"]),
    action("slideOutDown", "Slide out downwards", "note", ["Alt+O"]),
    action("slideOutUp", "Slide out upwards", "note", ["Alt+U"]),
    action("bend", "Bend…", "note", ["B"], true),
    action("trill", "Trill", "note", ["Alt+T"]),
    action("harmonic", "Natural harmonic", "note", ["Y"]),
    action("artificialHarmonic", "Artificial harmonic", "note", ["Alt+Y", "Ctrl+Alt+Y"]),
    action("vibrato", "Slight vibrato", "note", ["Shift+V"], true),
    action("wideVibrato", "Wide vibrato", "note", ["Alt+V"]),

    // Techniques on the beat
    action("whammy", "Whammy bar dive", "selection", ["Shift+W"]),
    action("barVibrato", "Vibrato with the bar", "selection", ["W"]),
    action("wideBarVibrato", "Wide vibrato with the bar", "selection", ["Alt+W"]),
    action("tremolo8", "Tremolo picking in eighths", "selection", ["Shift+F"]),
    action("tremolo16", "Tremolo picking in sixteenths", "selection", ["Shift+G"]),
    action("tremolo32", "Tremolo picking in thirty-seconds", "selection", ["Shift+H"]),
    action("wahOpen", "Wah open", "selection", ["Alt+P"]),
    action("wahClosed", "Wah closed", "selection", ["Alt+L"]),
    action("pickDown", "Downstroke", "selection", ["Shift+D"]),
    action("pickUp", "Upstroke", "selection", ["Shift+U"]),
    action("brushDown", "Strum down", "selection", ["Ctrl+D"]),
    action("brushUp", "Strum up", "selection", ["Ctrl+U"]),
    action("arpeggioDown", "Arpeggio down", "selection", ["Ctrl+Shift+D"]),
    action("arpeggioUp", "Arpeggio up", "selection", ["Ctrl+Shift+U"]),
    action("rasgueado", "Rasgueado", "selection", ["Shift+R"]),
    action("tap", "Tapping", "selection", [")"]),
    action("slap", "Slap", "selection", ["$"]),
    action("pop", "Pop", "selection", ["&"]),
    action("deadSlap", "Dead slap", "selection", ["Shift+X"]),
    action("golpeFinger", "Golpe with a finger", "selection", ["Alt+Shift+F"]),
    action("golpeThumb", "Golpe with the thumb", "selection", ["Alt+Shift+G"]),

    // Chords and texts
    action("chord", "Add or edit a chord…", "beat", ["A"], true),
    action("detectChord", "Name the chord of the selected notes", "selection", ["Shift+A"], true),
    action("fingering", "Next way of playing the chord", "beat", ["Alt+F"], true),
    action("previousFingering", "Previous way of playing the chord", "beat"),
    action("fingerings", "Choose how to play the chord…", "beat", [], true),
    action("scale", "Scale diagram…", "beat", ["Shift+S"]),
    action("text", "Annotation over the beat…", "beat", ["T"], true),
    action("lyrics", "Lyrics of the track…", "track", ["Alt+Shift+L"]),
    action("lyric", "Lyrics of this beat…", "beat"),

    // Tracks
    action("addTrack", "Add a track…", "track"),
    action("trackSettings", "Name, sound, strings and capo of the track…", "track"),
    action("duplicateTrack", "Duplicate the track", "track"),
    action("deleteTrack", "Delete the track…", "track"),

    // Around the editor
    action("play", "Listen to the draft or pause", "view", ["Space"]),
    action("hearNotes", "Hear the notes while writing", "view"),
    action("rehearse", "Back to rehearsal, keeping the draft", "view", ["E"]),
    action("mode", "Switch between writing and listening: listening, the score is clicked and looped as in rehearsal", "view", ["M"]),
    action("commands", "Search actions", "view", ["Ctrl+K"]),
    action("contextBar", "Actions for the cursor", "view", ["Shift+Enter"]),
    action("escape", "Clear the selection or close", "view", ["Escape"]),
    action("download", "Download the draft as .gp", "view"),
    action("apply", "Use the draft as the score of this song", "view"),
    action("applyCopy", "Save the draft as a new arrangement", "view"),
    action("discard", "Discard the draft", "view"),
];

export const actionById = new Map(ACTIONS.map((item) => [item.id, item]));

const byKey = new Map<string, Action>();
for (const item of ACTIONS) {
    for (const key of item.keys) byKey.set(key, item);
}

export interface KeyEventLike {
    key: string;
    code: string;
    ctrlKey: boolean;
    metaKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
}

/**
 * One name for a key press: "Ctrl+Shift+ArrowRight", "Alt+E", "+", "5"… Letters and digits with
 * modifiers come from the physical key, so Alt on a Mac still gives the letter. Symbols come from
 * the character: Shift is part of how it is typed, and AltGr is not taken for Ctrl+Alt.
 */
export function keyOf(e: KeyEventLike): string {
    let ctrl = e.ctrlKey || e.metaKey;
    let alt = e.altKey;
    let shift = e.shiftKey;
    let key: string;
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
    const letter = /^Key([A-Z])$/.exec(e.code)?.[1];
    if (digit && (ctrl || alt)) {
        key = digit;
    } else if (letter) {
        key = letter;
    } else if (e.key === " ") {
        key = "Space";
    } else if (e.key.length === 1) {
        key = e.key;
        if (!/\d/.test(key)) shift = false;
        if (ctrl && alt) ctrl = alt = false;
    } else {
        key = e.key;
    }
    return [ctrl && "Ctrl", alt && "Alt", shift && "Shift", key].filter(Boolean).join("+");
}

export function actionForKey(key: string, invertDuration: boolean): Action | undefined {
    if (/^\d$/.test(key)) return actionById.get("fret");
    const found = byKey.get(key);
    if (invertDuration) return found;
    // Without the inversion + makes the figure longer and − shorter
    if (found?.id === "shorter") return actionById.get("longer");
    if (found?.id === "longer") return actionById.get("shorter");
    return found;
}

/** The keys of an action as they apply now */
export function keysOf(item: Action, invertDuration: boolean): string[] {
    if (!invertDuration && item.id === "shorter") return actionById.get("longer")!.keys;
    if (!invertDuration && item.id === "longer") return actionById.get("shorter")!.keys;
    return item.keys;
}

const KEY_NAMES: Record<string, string> = {
    ArrowLeft: "←",
    ArrowRight: "→",
    ArrowUp: "↑",
    ArrowDown: "↓",
    Backspace: "Backspace",
    Delete: "Del",
    Insert: "Ins",
    Escape: "Esc",
    "-": "−",
};

export function keyLabel(key: string, mac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "")): string {
    return key.split("+").filter((part, i, parts) => part || i === parts.length - 1).map((part) => KEY_NAMES[part] ?? (mac && part === "Ctrl" ? "⌘" : mac && part === "Alt" ? "⌥" : part || "+"))
        .join(" + ");
}
