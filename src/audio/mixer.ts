/**
 * Track levels, pan, mute and solo (R18, R57, R64) and the metronome and guide levels (R58).
 * Holds the state that the mixer shows and works out what the synthesizer gets.
 * `track-bus.ts` turns that into sound.
 */
export const FULL_VOLUME = 100;
/**
 * The instruments can go up to twice their level in the score, so that one can be
 * raised without lowering the others. The musician sees it from 0 to 100, with the
 * score at 50. What is saved keeps 100 for the score, as the mixes made before.
 */
export const MAX_INSTRUMENT = 200;
export const MAX_PAN = 100;
/** What is left of the tracks that are not selected, some 8 dB less */
export const LOWERED = 0.4;

/** What tells a track from the others. The file has no identifiers that survive replacing it. */
export interface MixerTrack {
    index: number;
    name: string;
    program: number;
    isPercussion: boolean;
    tuning: number[];
}

/** What a track sends to the output. Mute and solo are already in the level. */
export interface TrackMix {
    /** Amplitude. 1 is the one of the score */
    level: number;
    /** -1 is left, 0 center and 1 right */
    pan: number;
}

/** Kept for each arrangement. Mute and solo belong to the session. */
export interface SavedMix {
    metronome: number;
    /** All the tracks together. Missing in older ones. */
    instruments?: number;
    /** Guide of cues */
    cues: number;
    tracks: (MixerTrack & { volume: number; pan: number })[];
}

/** An empty or invalid value keeps the current one. */
function toWhole(value: unknown, min: number, max: number, current: number): number {
    const number = typeof value === "number" || (typeof value === "string" && value.trim() !== "") ? Number(value) : NaN;
    // `|| 0` because Math.round(-0.4) is -0
    return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) || 0 : current;
}

export function clampVolume(value: unknown, current = FULL_VOLUME, max = FULL_VOLUME): number {
    return toWhole(value, 0, max, current);
}

/** Of an instrument, as the musician sees it: 50 is the level of the score */
export function shownVolume(volume: number): number {
    return Math.round(volume / 2);
}

export function fromShownVolume(value: string | number): number {
    return Number(value) * 2;
}

export function clampPan(value: unknown, current = 0): number {
    return toWhole(value, -MAX_PAN, MAX_PAN, current);
}

export function panLabel(pan: number): string {
    return pan === 0 ? "Center" : `${pan < 0 ? "Left" : "Right"} ${Math.abs(pan)}`;
}

export class Mixer {
    /** Also the level of the lead-in clicks */
    metronome = FULL_VOLUME;
    /** Voices and tones of the cues. Muting tracks does not change it. */
    cues = FULL_VOLUME;
    isGuideMuted = false;
    /** Level of all the tracks together. It keeps the proportion between them. */
    instruments = FULL_VOLUME;
    areInstrumentsMuted = false;
    private volumes: Record<number, number> = {};
    private pans: Record<number, number> = {};
    private muted: Record<number, boolean> = {};
    private solos: Record<number, boolean> = {};

    constructor(private tracks: MixerTrack[] = [], saved?: unknown) {
        this.restore(saved);
    }

    volumeOf(track: number): number {
        return this.volumes[track] ?? FULL_VOLUME;
    }

    setVolume(track: number, value: unknown): void {
        this.volumes[track] = clampVolume(value, this.volumeOf(track), MAX_INSTRUMENT);
    }

    panOf(track: number): number {
        return this.pans[track] ?? 0;
    }

    setPan(track: number, value: unknown): void {
        this.pans[track] = clampPan(value, this.panOf(track));
    }

    setMetronome(value: unknown): void {
        this.metronome = clampVolume(value, this.metronome);
    }

    setInstruments(value: unknown): void {
        this.instruments = clampVolume(value, this.instruments, MAX_INSTRUMENT);
    }

    toggleInstrumentsMute(): void {
        this.areInstrumentsMuted = !this.areInstrumentsMuted;
    }

    setCues(value: unknown): void {
        this.cues = clampVolume(value, this.cues);
    }

    toggleGuideMute(): void {
        this.isGuideMuted = !this.isGuideMuted;
    }

    /** Amplitude of the guide, 0 to 1 */
    get guideLevel(): number {
        return this.isGuideMuted ? 0 : this.cues / FULL_VOLUME;
    }

    isMuted(track: number): boolean {
        return !!this.muted[track];
    }

    isSolo(track: number): boolean {
        return !!this.solos[track];
    }

    /** A track is never muted and solo at once. */
    toggleMute(track: number): void {
        this.muted[track] = !this.muted[track];
        this.solos[track] = false;
    }

    /** Several tracks can be solo. */
    toggleSolo(track: number): void {
        this.solos[track] = !this.solos[track];
        this.muted[track] = false;
    }

    /** Why a track is not heard, empty when it is. */
    silentReason(track: number): string {
        if (this.isMuted(track)) {
            return "Muted";
        }
        if (this.areInstrumentsMuted) {
            return "All instruments are muted";
        }
        if (!this.isSolo(track) && Object.values(this.solos).some(Boolean)) {
            return "Another track is solo";
        }
        if (this.instruments === 0) {
            return "The volume of all instruments is 0";
        }
        return this.volumeOf(track) === 0 ? "Volume is 0" : "";
    }

    /** Whether a track steps back for the selected ones. One that is solo was asked for, so it does not. */
    isLowered(track: number, selected: number[] | null): boolean {
        return !!selected && !selected.includes(track) && !this.isSolo(track);
    }

    /**
     * By track index.
     * @param selected Tracks that stand out from the others, null when all are alike. The saved volumes do not change.
     */
    output(selected: number[] | null = null): TrackMix[] {
        const all = this.instruments / FULL_VOLUME;
        return this.tracks.map(({ index }) => ({
            level: this.silentReason(index) ? 0 : (this.volumeOf(index) / FULL_VOLUME) * all * (this.isLowered(index, selected) ? LOWERED : 1),
            pan: this.panOf(index) / MAX_PAN,
        }));
    }

    /** The master volume belongs to the device and is not part of the mix. */
    reset(): void {
        this.metronome = FULL_VOLUME;
        this.cues = FULL_VOLUME;
        this.isGuideMuted = false;
        this.instruments = FULL_VOLUME;
        this.areInstrumentsMuted = false;
        this.volumes = {};
        this.pans = {};
        this.muted = {};
        this.solos = {};
    }

    save(): SavedMix {
        return {
            metronome: this.metronome,
            instruments: this.instruments,
            cues: this.cues,
            tracks: this.tracks.map((track) => ({ ...track, volume: this.volumeOf(track.index), pan: this.panOf(track.index) })),
        };
    }

    private restore(saved: unknown): void {
        const mix = saved as Partial<SavedMix> | null | undefined;
        this.setMetronome(mix?.metronome);
        this.setCues(mix?.cues);
        this.setInstruments(mix?.instruments);
        const rows = Array.isArray(mix?.tracks) ? mix.tracks.filter((row) => row && typeof row === "object") : [];
        for (const [track, row] of matchTracks(this.tracks, rows)) {
            this.setVolume(track.index, row.volume);
            this.setPan(track.index, row.pan);
        }
    }
}

/**
 * Find the saved row of each track. The file may have been replaced since, with
 * the tracks in another order or renamed. A track without a match is a new one.
 */
export function matchTracks<T extends MixerTrack>(tracks: MixerTrack[], rows: T[]): Map<MixerTrack, T> {
    const matches = new Map<MixerTrack, T>();
    const free = [...rows];
    const take = (track: MixerTrack, isSame: (row: T) => boolean) => {
        const i = matches.has(track) ? -1 : free.findIndex(isSame);
        if (i >= 0) {
            matches.set(track, free.splice(i, 1)[0]);
        }
    };
    const signature = (track: MixerTrack) => JSON.stringify([track.name, track.program, track.isPercussion, track.tuning]);

    // Identical tracks are told apart by their order
    tracks.forEach((track) => take(track, (row) => signature(row) === signature(track)));
    // Renamed or retuned in place
    tracks.forEach((track) => take(track, (row) => row.index === track.index && row.program === track.program && row.isPercussion === track.isPercussion));
    return matches;
}

/** Names of the tracks in a mix file. Those with the same one are numbered in order. */
function trackKeys(tracks: MixerTrack[]): string[] {
    const seen = new Map<string, number>();
    return tracks.map((track) => {
        const name = `${track.name} · ${track.isPercussion ? "drums" : track.program} · ${track.tuning.join(",")}`;
        const count = (seen.get(name) ?? 0) + 1;
        seen.set(name, count);
        return count > 1 ? `${name} · ${count}` : name;
    });
}

/** What a mix file says it is. Files saved before the app was Tabula say the other one. */
export const MIX_FORMAT = "tabula-mix";
const MIX_FORMATS = [MIX_FORMAT, "mytabs-mix"];

/** Mix of an arrangement as a file (R65). Neither the master volume nor mute and solo are in it. */
export function exportMix(mix: SavedMix): string {
    const keys = trackKeys(mix.tracks);
    const byTrack = (value: (track: SavedMix["tracks"][number]) => number) => Object.fromEntries(mix.tracks.map((track, i) => [keys[i], value(track)]));
    return JSON.stringify(
        {
            format: MIX_FORMAT,
            version: 3,
            metronome: mix.metronome,
            instruments: mix.instruments,
            cues: mix.cues,
            levels: byTrack(({ volume }) => volume),
            pan: byTrack(({ pan }) => pan),
        },
        null,
        4,
    );
}

/**
 * Reads a mix file for the tracks of a mixer. Version 1 has no pan and opens centered.
 * Before version 3 there was no level for all the instruments, which is then 100 %.
 * @throws If anything in it is wrong, so that nothing of it is applied
 */
export function importMix(text: string, current: SavedMix): SavedMix {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error("This is not a mix file");
    }
    if (!MIX_FORMATS.includes(data?.format) || ![1, 2, 3].includes(data.version)) {
        throw new Error("This is not a mix file, or it was made with a newer version");
    }
    const check = (value: unknown, name: string, min = 0, max = FULL_VOLUME) => {
        if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
            throw new Error(`The mix has a value out of range: ${name}. Nothing was changed.`);
        }
        return value;
    };
    const isMap = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
    const pan = data.version === 1 && data.pan === undefined && isMap(data.levels) ? Object.fromEntries(Object.keys(data.levels).map((key) => [key, 0])) : data.pan;
    if (!isMap(data.levels) || !isMap(pan) || Object.keys(data.levels).sort().join("\n") !== Object.keys(pan).sort().join("\n")) {
        throw new Error("The levels and the pans of the mix are not for the same tracks. Nothing was changed.");
    }
    for (const key of Object.keys(pan)) {
        check(data.levels[key], key, 0, MAX_INSTRUMENT);
        check(pan[key], key, -MAX_PAN);
    }
    const keys = trackKeys(current.tracks);
    if (!keys.some((key) => key in pan)) {
        throw new Error("The mix is for other tracks. Nothing was changed.");
    }
    return {
        metronome: check(data.metronome, "metronome"),
        instruments: data.version < 3 ? FULL_VOLUME : check(data.instruments, "instruments", 0, MAX_INSTRUMENT),
        cues: data.cues === undefined ? current.cues : check(data.cues, "cues"),
        tracks: current.tracks.map((track, i) => keys[i] in pan ? { ...track, volume: data.levels[keys[i]] as number, pan: pan[keys[i]] as number } : track),
    };
}

const LOWER_KEY = "mixer:lowerOthers";

/** Whether the tracks that are not selected are lowered, on this device. */
export function getLowerOthers(): boolean {
    return localStorage.getItem(LOWER_KEY) !== "false";
}

export function setLowerOthers(value: boolean): void {
    localStorage.setItem(LOWER_KEY, String(value));
}

const MASTER_KEY = "masterVolume";

/** Of this device, for every arrangement. It is kept out of the user settings, which can go to the server. */
export function getMasterVolume(): number {
    return clampVolume(localStorage.getItem(MASTER_KEY));
}

export function setMasterVolume(value: unknown): number {
    const volume = clampVolume(value, getMasterVolume());
    localStorage.setItem(MASTER_KEY, String(volume));
    return volume;
}
