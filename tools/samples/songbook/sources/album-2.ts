import type { Groove, Song } from "./arrangement.ts";
const end: Groove = ["End", "D-------", "R-------", "C-------"];
const jig: Groove = ["Gallop", "D-uDdu", "R--F-O", "KhhShh!"];
const harp: Groove = ["Harp", "r32123", "R--F--", "k--r--"];
const folk: Song = {
    id: "07-heath",
    title: "The Heath Map",
    genre: "Celtic folk",
    key: "D major",
    meter: "6/8",
    tempo: 106,
    programs: [25, 24, 32],
    check: "Bars 1–4 have two big beats per bar. In bar 5 the guitar moves from arpeggio to strumming, and in bar 17 it breaks the chords up again. Check the slurs in the melody.",
    sections: [
        ["Hill", "D G D A", "D2 E F#2 A | G2 F# E D b | a D F# A2 G | E3 r a b", harp],
        ["Path", "D G Bm A", "@3.2!h E F# A F# E | D G b D2 b | b D F# B A F# | E2 C# a b C#", jig],
        ["Crossing", "Bm F#m G D", "B3 A F# D | C#2 E F# A G | G3 F# E D | a D E F#2 A", ["Two lands", "D-dU-u", "R-OF-T", "ChhShk!"]],
        ["Path back", "D G Bm A", "@3.2!h E F# A F# E | D G b D2 b | B A F# D E F# | E3 C#2 a", jig],
        ["Hearth", "G A", "b2 D G2 F# | E2 D C#2 E", harp, 90],
        ["End", "D", "D6!v", ["End", "D-----", "R-----", "C-----"]],
    ],
};
const skank: Groove = ["Offbeats", ".u.u.u.u", "R--.FO-.", "hhhhbhhh"];
const sea: Groove = ["Double bounce", ".u.u.xDu", "R-T.F-O.", "khrhbhho!"];
const reggae: Song = {
    id: "08-pier",
    title: "Mango Pier",
    genre: "Reggae",
    key: "A major",
    tempo: 78,
    programs: [27, 26, 33],
    check: "The first four chords fall on the four “&”s. Check that the A position shows from the opening rest, and that muted strokes appear in bar 7.",
    sections: [
        ["High tide", "A D", "r4 E C# b a | F#3 E D2 r2", skank],
        ["Island", "A E F#m D", "r C# E2 r C# b a | b3 g# e2 r2 | r C# F#2 r E C# a | D3 F# E D2 b", skank],
        ["Channel", "A E D D", "C#2 r E A2 G# E | b2 r E G#2 F# E | D2 F# A r2 F# E | D C# b2 a2 r2", sea],
        ["Low tide", "F#m E D E", "a3 C# F#2 E C# | b2 r b E2 D b | a3 b D2 F# D | E2 G#2 r4", ["Gap", ".u...u.u", "R---R-OF", "....bh.h"]],
        ["Island at night", "A E F#m D", "r C# E2 r C# b a | b3 g# e2 r2 | r C# F#2 r E C# a | D F# E D C#2 b2", sea],
        ["End", "A", "a8!v", end],
    ],
};
const seven: Groove = ["Two two three", "D-d-Ddu", "R-O-F-R", "KhShKhs"];
const prog: Song = {
    id: "09-prism",
    title: "Odd Prism",
    genre: "Progressive rock",
    key: "E minor",
    tempo: 132,
    programs: [29, 27, 34],
    meter: "7/8",
    check: "Follow the 2+2+3 accents. In bar 9 the middle section groups 3+2+2 and eases the tempo. In bar 13 the opening motif returns and the last stroke leaves three eighths of rest.",
    sections: [
        ["Faces", "Em C G B7", "E2 b2 E F# G | E2 C2 G E D | b2 D2 G A B | F#2 D#2 b a f#", seven],
        ["Reflection", "Em C Am B7", "E2 b2 E F# G | E2 C2 G E D | C2 E2 A G E | F#2 D#2 b2 r", seven],
        ["Refraction", "C D Bm Em", "G3 E2 C2 | A3 F#2 D2 | F#3 D2 b2 | E3 G2 B2", ["Three two two", "D-uD-U-", "R--F-O-", "KhhShKh"], 106],
        ["Edge", "Em C Am B7", "E2 b2 E F# G | E2 C2 G E D | a2 C2 E G A | B2 A2 F# D# b", seven, 132],
        ["End", "Em", "E4!v r3", ["End", "D---...", "R---...", "C---..."]],
    ],
};
const rumbaA: Groove = ["Clapping", "D-ux-uDu", "R--FR-F-", "khrrkhsh!"];
const rumbaB: Groove = ["Fan", "DuduDuxu", "R-FOF-OR", "KhrhShro!"];
const rumba: Song = {
    id: "10-lime",
    title: "Lime and Pomegranate",
    genre: "Rumba",
    key: "E Phrygian dominant",
    tempo: 118,
    programs: [24, 24, 32],
    check: "In bars 4 and 8 look for the G sharp leading to E. Contrast the mutes in bar 1 with the fan strum of the chorus, and follow the braking in bar 17.",
    sections: [
        ["Courtyard", "Am G F E", "a C E2 A2 G E | D2 b D G2 F D | C2 a C F E D C | b a g# a b2 E2", rumbaA],
        ["Verse", "Am G F E", "r E A2 G E C a | b2 D G F D b g | a C F2 E C a f | g# a b D E3 r", rumbaA],
        ["Claps", "F G Am Am G F E E", "A3 G F E D C | b2 D G B A G D | E3 C a C E G | A2!v G E C2 a2 | G3 F D b g b | F3 E C a f a | @6.4!h a b C b a g# f | e4 r2 E D", rumbaB],
        ["Brake", "Am G F", "C E A2 G E C a | b D G2 F D b g | a C F2 E D C b", ["Three claps", "D-x-D-u-", "R---F---", "k-r-s-r-"], 104],
        ["End", "E", "g#2 b2 E4!v", end, 84],
    ],
};
const rail: Groove = ["Train", "r-du3-du", "R---F---", "KhShKhSh!"];
const country: Song = {
    id: "11-gravel",
    title: "Gravel Mile",
    genre: "Country",
    key: "G major",
    tempo: 142,
    programs: [25, 27, 34],
    check: "In bars 1–2 listen to the call with a slide. In bars 3–10 bass note and chord alternate. Follow the half-step bend in bar 14 and the stop in bar 19.",
    sections: [
        ["Whistle", "G D7", "@4.3!s @7.3 E2 @3.1!s A G E | D3 C a2 r2", ["Whistle", "D---duD-", "R-F-R-F-", "C-h-Shss"]],
        ["Wagon", "G G C G", "g b D2 b D E G | B2 A G D2 b g | @7.4!h @9.4 C E G E C a | b2 D b g2 r2", rail],
        ["Sleepers", "G Em A7 D7", "g b D2 b D E G | B2 G E b2 g e | a C# E2 G E C# a | D2 F# A C2 a2", rail],
        ["Bridge", "C C G G", "E2 G A G E C D | E2 G A B2 G E | D2 b g b2 D E | F#2!q G A G2 D b", ["Turn", "D-uD-uDu", "R-TOF-OF", "KhShKkSo!"]],
        ["Last wagon", "Em C D7 G", "b E G2 E D b g | @7.4!h @9.4 C E G E C a | F# E D C a F# D C | b2 D2 G2 r2", rail],
        ["Stop", "D7", "a2 r2 D F# A C", ["Stop", "D-..D-u-", "R-..F---", "C-..s-st"]],
        ["End", "G", "b2 D2 G4!v", end],
    ],
};
const mist: Groove = ["Crystals", "r4321234", "R-------", "k---h---"];
const tide: Groove = ["Tide", "D---u-d-", "R---F---", "C-h-r-h-"];
const ambient: Song = {
    id: "12-eclipse",
    title: "Paper Eclipse",
    genre: "Ambient post-rock",
    key: "E minor",
    tempo: 72,
    programs: [27, 26, 33],
    check: "Solo Melody. There are natural harmonics in bars 1–4, artificial and tapped ones in bars 9–10 and tremolo in bar 12. Compare the opening harmonics with their return in bar 17.",
    sections: [
        ["Crystal", "Em7 G Cmaj7 Em", "@12.14!n @12.24!n | @12.34!n @7.32!n @12.22!n | @12.14!n G2 E2 | @12.28!n", mist],
        ["Shadows", "Cmaj7 Am7 G D", "G4 E2 D C | E3 C a3 b | D2 G2 B3 A | F#4 E2 D2", tide],
        ["Ring", "Em Cmaj7 G D", "@5.24!k @8.24!k | @5.24!m @8.24!m | B3 A G2 D2 | F#4!t D2 E2", ["Orbit", "r321D-u-", "R---F-O-", "K-h-Shho!"], 88],
        ["Crown", "Am7 Cmaj7 Em7 D", "A3 G E2 C2 | G3 A B2 E2 | E4!v b2 D E | F#4 A2 r2", tide],
        ["Penumbra", "Cmaj7 Em7 G", "@12.14!n @12.24!n | @12.34!n @7.32!n @12.22!n | @12.34!n D2 b2", mist, 64],
        ["End", "Em", "@12.18!n", ["End", "D-------", "R-------", "........"]],
    ],
};
export const second = [folk, reggae, prog, rumba, country, ambient];
