import type { Groove, Song } from "./arrangement.ts";

const end: Groove = ["End", "D-------", "R-------", "C-------"];
const breeze: Groove = ["Breeze", "D-du-uDu", "R--RF-O-", "KhShKkSh!", ">D->DU-UD>U"];
const panes: Groove = ["Windows", "r3212321", "R---F---", "k-h-r-h-"];
const pop: Song = {
    id: "01-windows",
    title: "South Windows",
    genre: "Indie pop",
    key: "G major",
    tempo: 112,
    programs: [25, 27, 33],
    check: "In bar 3 compare the eight steps of Rhythm. In bar 7 the motif moves up in register. In bar 15 only arpeggios remain and the tempo drops.",
    sections: [
        ["Intro", "G Cadd9", "r4 b D E D | G3 E D2 r2", panes],
        ["Verse", "G D/F# Em7 Cadd9", "b2 D E D2 b a | a3 b D2 F#2 | G2 E D b2 a g | a b D2 E3 D", breeze],
        ["Chorus", "G D Em Cadd9", "G3 A B2 D2 | F# E D2 A2 F#2 | G3 E b D E G | E2 D b C2 r2", ["Open", "DudUduDu", "R-ROF-OF", "KhShKhSo!"]],
        ["Return", "G D/F# Em7 Cadd9", "b2 D E D2 b a | a3 b D2 F#2 | G2 A G E2 D b | C3 b a2 g2", breeze],
        ["Farewell", "Cmaj7 Dsus4", "r2 E G b2 C2 | D3 E G2 A2", panes, 100],
        ["End", "G", "G8!v", end],
    ],
};

const bluesA: Groove = ["Drag", "D-uD-ud-uD-u", "R--T--F--S--", "KhhShhKhhShh!"];
const bluesB: Groove = ["Answer", "r-pD--r-pU--", "R-OT--F-SF--", "K-hShhK-hSho!"];
const blues: Song = {
    id: "02-kettle",
    title: "Copper Kettle",
    genre: "Electric blues",
    key: "A Mixolydian",
    tempo: 126,
    meter: "12/8",
    programs: [27, 29, 33],
    check: "In bars 1–12 follow the twelve-bar wheel. Contrast the bends in bars 1 and 5 with the short notes of the answer. The tag slows down in bar 13.",
    sections: [
        ["Call", "A7 D7 A7 A7", "r3 E G!b A E4 D C | D3 C a F# D3 r3 | r3 C!q C# E G3 E D C | a6 r3 a C C#", bluesA],
        ["Answer", "D7 D7 A7 A7", "D3 F!q F# A C3 A F# E | D3 a C D F#3 E D C | a3 E G A G!w E D C3 | C!h C# E A3 r3 a b C", bluesB],
        ["Blues turnaround", "E7 D7 A7 E7", "b3 D E G# B3 A G# E | A3 F# D C a3 C D F# | E3 C!q C# E G3 A G E | D3 b g# e3 a b C C#", bluesA],
        ["Brake", "D7 E7", "D3 C a F# D6 | E3 G# A B E3 D C# b", ["Stops", "D--...U--...", "R--...F--...", "C--...s--..."], 108],
        ["End", "A7", "a12!v", ["End", "D-----------", "R-----------", "C-----------"]],
    ],
};

const waltzA: Groove = ["Bass and two", "r-d-u-", "R---F-", "k-r-h-"];
const waltzB: Groove = ["Strand", "r32123", "R-F-O-", "k-h-r-"];
const waltz: Song = {
    id: "03-breath",
    title: "Breath on the Glass",
    genre: "Chamber waltz",
    key: "D minor",
    meter: "3/4",
    tempo: 92,
    programs: [24, 24, 32],
    check: "Listen to the difference between the bass with two chords in bar 1 and the six broken notes in bar 9. In bar 20 the ending rests on D.",
    sections: [
        ["First turn", "Dm A7 Dm C", "a2 D3 E | F2 E C# a2 | D3 a F E | D C g2 r2", waltzA],
        ["Second turn", "Bb F Gm A7", "f2 a3 C | F2 E C a2 | g a Bb2 D2 | E3 D C#2", waltzA],
        ["Trio", "F C Gm Dm Bb F A7 A7", "A3 G F E | G2 E2 C2 | Bb3 A G F | A2 F2 D2 | D F Bb2 A G | F2 E F C2 | E D C#2 b a | C#4 r2", waltzB],
        ["Last turn", "Dm Gm A7", "a2 D3 E | F2 D Bb g2 | a C# E G F E", waltzA, 82],
        ["End", "Dm", "D6!v", ["End", "D-----", "R-----", "k-----"]],
    ],
};

const iron: Groove = ["Engine", "D-ppp-p-D-ppD-p-", "R-RR.-R-R-RRO-R-", "KkShKkSo!", ">D-DUD-D->D-DU>D-U-"];
const march: Groove = ["Half time", "D--uD-x-", "R--RF-O-", "C-hkS-hk!"];
const metal: Song = {
    id: "04-rust",
    title: "Orbital Rust",
    genre: "Drop D metal",
    key: "D minor",
    tempo: 154,
    programs: [30, 30, 34],
    drop: true,
    five: true,
    check: "The sixth string of Rhythm is tuned to D and the bass has five strings. Look for the pinch harmonic in bar 4 and the three stops in bar 11. In bar 15 the sixteenth-note engine returns.",
    sections: [
        ["Ignition", "D5 D5", "r4 D F E D | a2 C D F2 E2", ["Ignition", "p-ppp-ppp-ppD---", "R---R---", "k-h-kkss"]],
        ["Engine", "D5 F5 G5 Bb5", "D!p D!p a D F2 E D | F2!j C F A2 G F | G2 D G Bb A G D | F3 D Bb2 A G", iron],
        ["Open sky", "D5 C5 Bb5 A5", "A4!v F2 E D | G3 E C2 D E | F4 D2 Bb A | E2!b C#2 E2 a2", march],
        ["Break", "G5 F5 D5 A5", "G2 r G2 r G2 | F2 r F2 r F2 | D2 r D2 r D2 | a C# E A r4", ["Three stops", "D-.D-.D-", "R-.R-.O-", "C-.k-.S-"], 130],
        ["Re-entry", "D5 F5 G5 Bb5", "D!p D!p a D F2 E D | F2!j C F A2 G F | G2 A Bb G2 D C | Bb A F D E F E C", iron, 154],
        ["Coda", "A5", "C#2 E2 A2 r2", march],
        ["End", "D5", "D8!v", end],
    ],
};

const bossaA: Groove = ["Shore", "r-du-r-u", "R--RF--F", "khrhkh.r"];
const bossaB: Groove = ["Shade", "r--uD-ru", "R--RF--O", "khrhkhro!"];
const bossa: Song = {
    id: "05-tile",
    title: "Blue Tile",
    genre: "Bossa nova",
    key: "C major",
    tempo: 126,
    programs: [24, 26, 32],
    check: "Check the sevenths in the diagrams. In bar 9 the high line of the B part comes in, and in bar 17 the syncopation of the first phrase returns.",
    sections: [
        ["Terrace", "Cmaj7 Am7 Dm7 G7", "r E G2 b C2 D | E3 C a2 g a | F2 E D a C2 D | b3 a g2 r2", bossaA],
        ["Shade", "Em7 A7 Dm7 G7", "r G B2 G E2 D | C#3 E G2 E C# | D2 F A C2 a F | E D b2 g3 a", bossaB],
        ["Sea", "Fmaj7 Fmaj7 Em7 Am7", "A3 G E2 F G | A C F2 E D2 C | B3 A G2 E D | C E G2 A3 G", bossaA],
        ["Salt", "Dm7 G7 Cmaj7 A7", "F A C2 D2 E F | G3 F D2 b a | g2 b D E3 G | E2 C# E G2 A G", bossaB],
        ["Terrace at night", "Dm7 G7 Cmaj7", "r F A2 C D2 E | F3 D b2 a g | b C E2 G2 E D", bossaA],
        ["End", "Cmaj7", "C8", end, 108],
    ],
};

const funkA: Groove = ["Rubber", "D.xu.xDu.x-uD.xu", "R.xO..F.R.RO..F.", "KhShhKSo!"];
const funkB: Groove = ["Reply", ".u.xD..u.xDu.xD.", "R-.O..R-F.xO.R..", "KhsKhhSh!"];
const funk: Song = {
    id: "06-magnet",
    title: "Pocket Magnet",
    genre: "Funk",
    key: "E Dorian",
    tempo: 104,
    programs: [28, 27, 36],
    check: "Bar 1 has 16 steps with real gaps, mutes and accents. In bar 5 the guitar leaves the first step free. Solo the slap bass and look for the octaves.",
    sections: [
        ["Magnet", "Em7 A7 Em7 A7", "r E G A r2 B G | A2 r G E C# r E | r E G A B2 G E | C# D E2 r2 E D", funkA],
        ["Mirror", "Em7 A7 Gmaj7 F#m7", "b E r E2 G A G | E2 r C# E2 r G | B A G2 r D E F# | A2 F# E C#2 r2", funkB],
        ["Escape", "Bm7 Am7 Gmaj7 B7", "B2 F# D B A F# D | A2 E C A G E C | G2 D b G F# E D | D# E F#2 B2 r2", ["Unison", "D..uD.xuD..uD.xu", "R..FR.xOR..FR.xO", "ChShKhSo!"]],
        ["Double magnet", "Em7 A7 Em7 A7", "r E G A r2 B G | A2 r G E C# r E | B A G E r2 b D | E C# a2 r2 G A", funkA],
        ["End", "Em7", "E2!a r6", ["End", "D-......", "R-......", "C-......"]],
    ],
};
export const first = [pop, blues, waltz, metal, bossa, funk];
