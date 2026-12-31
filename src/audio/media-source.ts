/**
 * Recordings and videos that alphaTab follows (R39, R55, R56). Each one tells
 * its real position, speed and state, and what went wrong.
 */
import type { MediaReading } from "./media-click.ts";

/** What alphaTab needs to drive external media. Times in milliseconds. */
export interface MediaHandler {
    readonly backingTrackDuration: number;
    playbackRate: number;
    masterVolume: number;
    seekTo(ms: number): void;
    play(): void;
    pause(): void;
}

export interface MediaProblem {
    text: string;
    /** It will not play: another source is needed */
    isFatal: boolean;
}

export interface MediaEvents {
    onCued?(): void;
    onTime(ms: number): void;
    onPlaying(): void;
    onPaused(): void;
    onEnded(): void;
    /** Real speed, 1 is normal. It may not be the requested one. */
    onRate(rate: number): void;
    onProblem(problem: MediaProblem): void;
}

export interface MediaSource {
    /** The position is always up to date, see MediaClick */
    readonly isExact: boolean;
    /** Null when alphaTab plays it by itself */
    readonly handler: MediaHandler | null;
    /** Last requested position */
    readonly target: number;
    read(): MediaReading | null;
    /** Stopped at the last requested position and able to start */
    isSettled(): boolean;
    /** Another source takes over */
    leave(): void;
}

const TIME_UPDATE_MS = 50;

export function readAudio(audio: HTMLAudioElement): MediaReading {
    const state = audio.paused || audio.ended ? "stopped" : audio.seeking || audio.readyState < 3 ? "waiting" : "playing";
    return { ms: audio.currentTime * 1000, rate: audio.playbackRate, state };
}

/** An audio element of the page. Keep one: its listeners stay. */
export class AudioSource implements MediaSource {
    readonly isExact = true;
    readonly handler: MediaHandler;
    private isActive = false;
    target = 0;
    private timer: ReturnType<typeof setInterval> | undefined;

    constructor(private audio: HTMLAudioElement, private events: MediaEvents) {
        const seek = (ms: number) => {
            this.target = ms;
            audio.currentTime = Math.max(0, ms) / 1000;
        };
        this.handler = {
            get backingTrackDuration() {
                return Number.isFinite(audio.duration) ? audio.duration * 1000 : 0;
            },
            get playbackRate() {
                return audio.playbackRate;
            },
            set playbackRate(value) {
                audio.playbackRate = value;
            },
            get masterVolume() {
                return audio.volume;
            },
            set masterVolume(value) {
                audio.volume = value;
            },
            seekTo: seek,
            play: () => this.play(),
            pause: () => audio.pause(),
        };

        const tellTime = () => this.isActive && events.onTime(audio.currentTime * 1000);
        const listen = (name: string, action: () => void) => audio.addEventListener(name, () => this.isActive && action());
        listen("timeupdate", tellTime);
        listen("seeked", tellTime);
        listen("play", () => {
            // Paused again before the event arrived
            if (audio.paused) {
                return;
            }
            clearInterval(this.timer);
            this.timer = setInterval(tellTime, TIME_UPDATE_MS);
            events.onPlaying();
        });
        listen("pause", () => {
            // It also comes before "ended", and late when it is playing again
            if (!audio.ended && audio.paused) {
                clearInterval(this.timer);
                events.onPaused();
            }
        });
        listen("ended", () => {
            clearInterval(this.timer);
            events.onEnded();
        });
        listen("ratechange", () => events.onRate(audio.playbackRate));
        listen("error", () => {
            clearInterval(this.timer);
            events.onProblem({ text: "The recording cannot be opened. The file may be missing or damaged.", isFatal: true });
        });
    }

    open(url: string, rate: number): void {
        this.isActive = true;
        this.audio.src = url;
        this.audio.load();
        this.audio.playbackRate = rate;
    }

    read(): MediaReading {
        return readAudio(this.audio);
    }

    isSettled(): boolean {
        const { audio } = this;
        const target = Math.min(Math.max(0, this.target) / 1000, audio.duration);
        return audio.paused && !audio.seeking && audio.readyState >= 3 && Math.abs(audio.currentTime - target) < 0.15;
    }

    leave(): void {
        this.isActive = false;
        clearInterval(this.timer);
        this.audio.pause();
    }

    private play(): void {
        this.audio.play().catch((error) => {
            if (this.isActive && error?.name === "NotAllowedError") {
                this.events.onProblem({ text: "The browser stopped the recording from starting. Press Play again.", isFatal: false });
            }
        });
    }
}

/** The recording inside a Guitar Pro file, which alphaTab plays itself. */
export class EmbeddedSource implements MediaSource {
    readonly isExact = true;
    readonly handler = null;

    constructor(private audio: () => HTMLAudioElement | undefined) {}

    get target(): number {
        return (this.audio()?.currentTime ?? 0) * 1000;
    }

    read(): MediaReading | null {
        const audio = this.audio();
        return audio ? readAudio(audio) : null;
    }

    isSettled(): boolean {
        const audio = this.audio();
        return !!audio && audio.paused && !audio.seeking && audio.readyState >= 3;
    }

    leave(): void {
        this.audio()?.pause();
    }
}
