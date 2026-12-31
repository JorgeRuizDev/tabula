// Names of the songs and files that fixtures/make.ts writes. The ids are fixed, so a spec can open a song by its address.

export const FIXTURES = {
    demo: "00000000-0000-4000-8000-000000000001",
    patio: "00000000-0000-4000-8000-000000000002",
    recorded: "00000000-0000-4000-8000-000000000003",
    longer: "00000000-0000-4000-8000-000000000004",
    study: "00000000-0000-4000-8000-000000000005",
    backing: "00000000-0000-4000-8000-000000000006",
} as const;

export const FIXTURE_TITLES: Record<string, string> = {
    "Hare no Hi ni (Bass Only)": FIXTURES.demo,
    "Patio de sal": FIXTURES.patio,
    "Patio grabado": FIXTURES.recorded,
    "Patio con un compás más": FIXTURES.longer,
    "Estudio multipista": FIXTURES.study,
    "Backing Track Test": FIXTURES.backing,
};

export const AUDIO_FILENAME = "e2e-silence.ogg";
/** Second recording, with a plain offset */
export const AUDIO_FILENAME2 = "e2e-silence-2.ogg";
/** Named like a separated track */
export const STEM_EXAMPLE_FILENAME = "e2e-stem-example_guitar.ogg";
/** Video of "Patio grabado", for the simulated player */
export const SIMULATED_VIDEO = "simulatedV1";
