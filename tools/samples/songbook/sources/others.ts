import { diagrams } from "./arrangement.ts";
const guitar = '\\track "Guitar" {instrument 25} \\staff{tabs score} \\tuning (e4 b3 g3 d3 a2 e2)';
const lead = '\\track "Lead" {instrument 29} \\staff{tabs score} \\tuning (e4 b3 g3 d3 a2 e2)';
const triad = "(2.3 1.2 0.1)";
const sixteenth = (notes: string, division: number) => notes.split(" ").map((n) => n + ".2." + division).join(" ");
const triples = (notes: string) => notes.split(" ").map((n) => n + ".2.8{tu 3}").join(" ");
export const others = [
    {
        id: "13-thread",
        title: "Silk Thread",
        genre: "Two-voice fingerstyle",
        check: "One guitar with a capo at II shows two voices. The thumb plays the half notes and the upper voice follows the eighths. Check the crossing stems and the return in bar 9.",
        tex: guitar + String.raw` \capo 2
        \voice \ts 4 4 \tempo 84 \section "Thread" 0.3.8 1.2.8 0.1.4 3.1.8 0.1.8 1.2.4 | 2.3.8 1.2.8 0.1.4 5.1.8 3.1.8 0.1.4 |
        2.3.8 3.2.8 1.1.4 0.1.8 1.1.8 3.2.4 | 0.2.8 3.2.8 3.1.4 3.2.2 |
        \section "Knot" 5.1.4 3.1.8 1.1.8 0.1.4 1.2.4 | 3.1.4 0.1.8 1.2.8 0.3.2 |
        2.3.4 1.1.4 3.2.8 1.2.8 2.3.4 | 0.2.4 3.2.4 1.1.4 3.1.4 |
        \section "Thread again" 0.3.8 1.2.8 0.1.4 3.1.8 0.1.8 1.2.4 | 2.3.8 1.2.8 0.1.4 5.1.8 3.1.8 0.1.4 |
        1.1.4 3.2.4 0.2.4 3.2.4 | \tempo 68 (0.3 1.2 0.1).1
        \voice 3.5.2 2.4.2 | 0.5.2 2.4.2 | 0.4.2 0.5.2 | 3.6.2 0.4.2 |
        1.6.2 3.4.2 | 3.5.2 2.4.2 | 0.4.2 0.5.2 | 3.6.2 0.4.2 |
        3.5.2 2.4.2 | 0.5.2 2.4.2 | 0.4.2 3.6.2 | 3.5.1`,
    },
    {
        id: "14-ink",
        title: "January Ink",
        genre: "Song for voice and piano",
        check:
            "Standard notation without tablature. Check how the syllables fall in the first track and the treble and bass clefs of the second. The voice is instrumental and the lyrics are read on screen.",
        tex: String
            .raw`\track "Voice" {instrument 53} \staff{score} \lyrics "Eve- ning falls a- cross my pa- per page be- hind the glass the rain comes back a- gain I keep the ink and I keep your voice to- night the eve- ning falls for the both of us"
        \ts 3 4 \tempo 96 \section ("Letter") e4.4 g4.4 a4.4 | g4.2 e4.4 | f4.4 a4.4 c5.4 | b4.2 g4.4 |
        e4.4 g4.4 a4.4 | c5.2 a4.4 | f4.4 e4.4 d4.4 | g4.2 r.4 |
        \section ("Ink") a4.4 a4.4 c5.4 | e5.2 c5.4 | d5.4 c5.4 a4.4 | b4.2 g4.4 |
        \section ("Envelope") e4.4 g4.4 a4.4 | g4.4 e4.4 c4.4 | d4.4 f4.4 b3.4 | \tempo 76 c4.2{d}
        \track "Piano" {instrument 0} \staff{score} \clef G2
        r.4 (c4 e4).4 (e4 g4).4 | r.4 (b3 e4).4 (b3 g4).4 | r.4 (a3 c4).4 (c4 f4).4 | r.4 (b3 d4).4 (d4 g4).4 |
        r.4 (c4 e4).4 (e4 g4).4 | r.4 (c4 e4).4 (e4 a4).4 | r.4 (a3 d4).4 (d4 f4).4 | (b3 d4 g4).2 r.4 |
        (c4 f4 a4).2 e4.4 | (c4 e4 g4).2 e4.4 | (a3 d4 f4).2 d4.4 | (b3 d4 g4).2 d4.4 |
        r.4 (c4 e4).4 (e4 g4).4 | r.4 (c4 e4).4 (e4 a4).4 | (b3 d4 f4).2 g4.4 | (c4 e4 g4).2{d}
        \staff{score} \clef F4
        c3.2 g3.4 | e3.2 b2.4 | f2.2 c3.4 | g2.2 d3.4 | c3.2 g3.4 | a2.2 e3.4 | d3.2 a2.4 | g2.2 r.4 |
        f2.2 c3.4 | e2.2 c3.4 | d2.2 a2.4 | g2.2 d3.4 | c3.2 g3.4 | a2.2 e3.4 | g2.2 d3.4 | (c2 c3).2{d}`,
    },
    {
        id: "15-hourglass",
        title: "The Hourglass",
        genre: "Dance with two endings",
        check: "The route must be 1–2–3–1–2–4–5–6–7–8–9–10–11–12. It moves from 4/4 to 3/4, then to 5/4, and back to 4/4. Try jumping between the endings and repeating the bridge.",
        tex: guitar + String.raw` \ts 4 4 \tempo 116 \ro \section "Wheel"
        (0.5 2.3 1.2).4 0.1.8 3.1.8 5.1.4 0.1.4 | (3.4 2.3 1.2).4 1.1.8 0.1.8 3.2.4 1.2.4 |
        \ae 1 \rc 2 (0.6 1.3 0.2).4 0.1.4 3.2.4 0.2.4 | \ae 2 (0.5 2.3 1.2 0.1).2 r.2 |
        \ts 3 4 \tempo 96 \section "Pendulum" 3.5.4 0.3.4 0.1.4 | 3.6.4 0.2.4 3.2.4 | 0.5.4 1.2.4 0.1.4 | 0.6.4 1.3.4 0.2.4 |
        \ts 5 4 \section "Bridge" 0.4.4 2.3.4 1.1.4 0.1.4 3.2.4 | 0.6.4 1.3.4 0.2.4 0.1.2 |
        \ts 4 4 \tempo 116 \section "Final wheel" (0.5 2.3 1.2).4 0.1.8 3.1.8 5.1.4 0.1.4 | (0.5 2.4 2.3 1.2 0.1).1`,
    },
];

export const labs = [
    {
        id: "L09-thumb",
        title: "Thumb and Pop",
        check: "On the five-string bass, compare slap and pop in bars 1–2. In bar 3 mutes alternate with octaves, and bar 4 holds the low B.",
        tex: String.raw`\track "Slap bass" {instrument 36} \staff{tabs score} \tuning (g2 d2 a1 e1 b0)
        \ts 4 4 \tempo 100 0.4.8{s} x.4.8 2.2.4{p} 3.4.8{s} 5.2.8{p} 0.4.4{s} |
        0.3.8{s} x.3.8 2.1.4{p} 3.3.8{s} 5.1.8{p} 0.3.4{s} |
        0.5.8 x.5.8 2.3.8 x.3.8 0.4.8 x.4.8 2.2.8 x.2.8 | 0.5.1`,
    },
    {
        id: "L10-fingers",
        title: "Both Hands in Focus",
        check: "Bar 1 has left-hand fingers and bar 2 right-hand fingers. Look for the tapping in bar 3, the whammy bar in bar 4 and the volume swells in bars 5–6.",
        tex: guitar + String.raw` \ts 4 4 \tempo 88 (3.5{lf 4} 2.4{lf 3} 0.3 1.2{lf 2} 0.1).2 (0.5 2.4{lf 3} 2.3{lf 4} 1.2{lf 2} 0.1).2 |
        0.5{rf 1}.4 2.3{rf 2}.4 1.2{rf 3}.4 0.1{rf 4}.4 | 5.1{h}.8 8.1.8 12.1.8{tt} 8.1{h}.8 5.1.2 |
        5.1.1{tb (0 -4 0)} | (0.5 2.3 1.2 0.1).1{f} | (0.5 2.3 1.2 0.1).1{fo}`,
    },
    {
        id: "L01-harmonics",
        title: "Six Reflections",
        check:
            "Bar 1 has naturals at 12, 7 and 5. Bar 2 alternates artificial, pinch, tapped and semi-harmonics. Bar 3 has feedback and bar 4 three simultaneous naturals. Compare the symbols and the attack.",
        tex: lead + String.raw` \ts 4 4 \tempo 72 12.6{nh}.4 7.5{nh}.4 5.4{nh}.4 12.3{nh}.4 |
        5.3{ah 12}.4 7.3{ph 7}.4 5.2{th 12}.4 7.2{sh 12}.4 | 5.3{fh 12}.2 7.3{v}.2 | (12.4{nh} 12.3{nh} 12.2{nh}).1`,
    },
    {
        id: "L02-expression",
        title: "Tension and Release",
        check:
            "Bars 1–2 have a half-step bend, a whole-step bend, a bend and release, and a prebend. In bars 3–4 compare vibrato and trill with tremolo picking. In bars 5–6 tell apart the legato slide, the shift slide, and the slides in and out.",
        tex: lead + String.raw` \ts 4 4 \tempo 80 7.3{b (0 2)}.2 7.3{b (0 4)}.2 | 7.3{b (0 4 0)}.2 7.3{b (4 0)}.2 |
        5.2{v}.2 7.2{vw}.2 | 5.2{tr 7 16}.2 7.2.2{tp 16} | 5.3{sl}.4 9.3.4 9.3{ss}.4 5.3.4 | 7.3{sib}.4 9.3{sou}.4 7.2{sia}.4 5.2{sod}.4`,
    },
    {
        id: "L03-hands",
        title: "Pulse and Touch",
        check:
            "In bar 1 compare hammer-on, pull-off and ghost note. Bar 2 has palm mute, dead notes, staccato and a heavy accent. In bar 3 the dynamics change. In bars 4–5 the tie crosses the barline with no new attack.",
        tex: guitar + String.raw` \ts 4 4 \tempo 94 5.2{h}.8 8.2{h}.8 5.2.4 5.2{g}.4 5.2.4 | 0.6{pm}.8 0.6{pm}.8 x.6.4 2.5{st}.4 2.5{hac}.4 |
        0.5.4{dy pp} 2.4.4{dy mp} 2.3.4{dy f} 1.2.4{dy ff} | 0.1.1 | -.1.2 1.2.4 2.3.4`,
    },
    {
        id: "L04-fingering",
        title: "Four Fingering Sources",
        check:
            "Open View fingering. In bar 1 it goes from the Am diagram to unnamed G notes halfway through the bar. In bar 2 Bm7 is inferred. In bar 3 the made-up name has no position. In bar 4 C is a chord symbol and Soft stays text.",
        tex: guitar + " " + diagrams(["Am"]) + String.raw` \ts 4 4 \tempo 76 (0.5 2.4 2.3 1.2 0.1).2{ch "Am"} (3.6 2.5 0.4 0.3 0.2 3.1).2 |
        r.2{ch "Bm7"} 2.5.2 | r.1{ch "Cloud"} | 3.5.4{txt "C"} 2.4.4 0.3.4{txt "Soft"} 1.2.4`,
    },
    {
        id: "L05-guide",
        title: "The Hand Follows",
        check:
            "In bar 1 the text marks give U D U D. In bar 2 the first upstroke is written and the rest alternate. In bar 3 compare brush, arpeggio and pick stroke. In bar 4 check the mute and the rests.",
        tex: guitar + " " + diagrams(["Am"]) + ' \\ts 4 4 \\tempo 92 2.3.4{txt "↑"} 2.3.4{txt "↓"} 2.3.4{txt "V"} 2.3.4{txt "⊓"} | ' +
            triad + '.4{ch "Am" su} ' + triad + ".4 " + triad + ".4 " + triad + ".4 | " + ["bd", "au", "ad", "su"].map((e) => triad + ".4{" + e + "}").join(" ") + " | (x.4 x.3 x.2).4 r.4 " + triad +
            ".4 r.4",
    },
    {
        id: "L06-grid",
        title: "In Threes",
        check: "Bar 1 has twelve triplet attacks. Bars 2–4 go from 16 to 32 and 64 per bar. Force Quarters and go back to automatic. Bar 5 has dotted notes and bar 6 a whole rest.",
        tex: guitar + " \\ts 4 4 \\tempo 60 " + triples("5 7 8 7 5 3 5 7 8 10 8 7") + " | " + [16, 32, 64].map((n) => sixteenth("5 7 8 7 5 3 5 3 ".repeat(n / 8).trim(), n)).join(" | ") +
            " | 5.2.4{d} 7.2.8 8.2.4{d} 7.2.8 | r.1",
    },
    {
        id: "L07-chords",
        title: "Sheet Without Notes",
        check: "The library must classify it as chords. There are two chords per bar until the last one, with no played notes. Practise with the metronome and check the fingering over rests.",
        tex: guitar + " " + diagrams(["Am", "G", "F", "E"]) + String.raw` \ts 4 4 \tempo 104 r.2{ch "Am"} r.2{ch "G"} | r.2{ch "F"} r.2{ch "E"} | r.2{ch "Am"} r.2{ch "E"} | r.1{ch "Am"}`,
    },
    {
        id: "L08-seven",
        title: "The Basement",
        check: "Tests the seventh string tuned to B, the first string at fret 24 and reading across three octaves. Switch between tablature and staff and check the two-digit numbers.",
        tex: String.raw`\track "Seven" {instrument 30} \staff{tabs score} \tuning (e4 b3 g3 d3 a2 e2 b1) \ts 4 4 \tempo 110
        0.7.4 2.6.4 2.5.4 4.4.4 | 4.3.4 7.2.4 7.1.4 14.1.4 | 19.1.4 24.1.4 19.1.2 | (0.7 2.6 2.5).1`,
    },
];
