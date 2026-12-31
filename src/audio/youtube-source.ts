/**
 * YouTube through its official player (R54, R55, N13). It only gives position,
 * state and speed: no sound or image is ever read from it.
 */
import { clamp } from "@/shared/math.ts";
import type { MediaReading } from "./media-click.ts";
import type { MediaEvents, MediaHandler, MediaSource } from "./media-source.ts";

const API_URL = "https://www.youtube.com/player_api";
const LOAD_TIMEOUT_MS = 20_000;
const START_TIMEOUT_MS = 5000;
/** Time for the player to apply a speed before looking at the result */
const RATE_CHECK_MS = 700;
const TIME_UPDATE_MS = 50;
const CUE_CHECK_MS = 50;
/** A start that was cancelled can still arrive for this long */
const LATE_START_MS = 3000;
/** YouTube asks for at least 200 pixels on each side */
export const PLAYER_WIDTH = 356;
export const PLAYER_HEIGHT = 200;

const UNSTARTED = -1;
const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const BUFFERING = 3;
const CUED = 5;

/** The part of YouTube's player used here */
interface Player {
    getCurrentTime(): number;
    getDuration(): number;
    getPlayerState(): number;
    getVideoUrl(): string;
    getPlaybackRate(): number;
    getAvailablePlaybackRates?(): number[];
    setPlaybackRate(rate: number): void;
    getVolume(): number;
    mute(): void;
    unMute(): void;
    playVideo(): void;
    pauseVideo(): void;
    stopVideo(): void;
    seekTo(seconds: number, allowSeekAhead: boolean): void;
    cueVideoById(id: string): void;
}

interface PlayerApi {
    Player: new (element: HTMLElement, options: Record<string, unknown>) => Player;
}

declare global {
    interface Window {
        YT?: PlayerApi;
        onYouTubePlayerAPIReady?: () => void;
    }
}

function problemText(code: number): string {
    switch (code) {
        case 2:
            return "This is not a valid YouTube video.";
        case 100:
            return "This video was removed or is private.";
        case 101:
        case 150:
            return "The owner of this video does not allow playing it here.";
        case 153:
            return "YouTube does not accept this address. Open the app through localhost or a host name.";
        default:
            return "YouTube cannot play this video.";
    }
}

/** Accepts the usual addresses of a video. Null if it is not one. */
export function videoIdOf(address: string): string | null {
    let url: URL;
    try {
        url = new URL(address.trim());
    } catch {
        return null;
    }
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    const [first, second] = url.pathname.split("/").filter(Boolean);
    let id: string | null | undefined;
    if (host === "youtu.be") {
        id = first;
    } else if (host === "youtube.com") {
        id = ["shorts", "embed", "live"].includes(first) ? second : url.searchParams.get("v");
    }
    return id && /^[\w-]+$/.test(id) ? id : null;
}

let apiLoading: Promise<PlayerApi> | null = null;

function loadApi(): Promise<PlayerApi> {
    if (window.YT?.Player) {
        return Promise.resolve(window.YT);
    }
    apiLoading ??= new Promise<PlayerApi>((resolve, reject) => {
        const script = document.createElement("script");
        const fail = () => {
            script.remove();
            apiLoading = null;
            reject(new Error("YouTube cannot be reached. Check the connection."));
        };
        const timeout = setTimeout(fail, LOAD_TIMEOUT_MS);
        window.onYouTubePlayerAPIReady = () => {
            clearTimeout(timeout);
            resolve(window.YT!);
        };
        script.onerror = () => {
            clearTimeout(timeout);
            fail();
        };
        script.src = API_URL;
        document.head.append(script);
    });
    return apiLoading;
}

export class YoutubeSource implements MediaSource {
    readonly isExact = false;
    readonly handler: MediaHandler;
    private isActive = false;
    /** Seconds. While the video has not started, a seek would start it. */
    private pendingSeek: number | null = null;
    private followingVideo = false;
    target = 0;
    private wantedRate = 1;
    private isSilenced = false;
    /** It is being heard by parts, and nothing else moves it */
    private isLocked = false;
    private isStarting = false;
    private videoID = "";
    private isCued = false;
    private cueTimer: ReturnType<typeof setTimeout> | undefined;
    private cancelledAt = -Infinity;
    private timer: ReturnType<typeof setInterval> | undefined;
    private startTimer: ReturnType<typeof setTimeout> | undefined;
    private rateTimer: ReturnType<typeof setTimeout> | undefined;

    /** @throws If YouTube cannot be loaded */
    static async create(container: HTMLElement, events: MediaEvents): Promise<YoutubeSource> {
        const api = await loadApi();
        const element = document.createElement("div");
        container.replaceChildren(element);
        return await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error("The YouTube player does not answer. Check the connection.")), LOAD_TIMEOUT_MS);
            let source: YoutubeSource | undefined;
            const player: Player = new api.Player(element, {
                width: String(PLAYER_WIDTH),
                height: String(PLAYER_HEIGHT),
                playerVars: { autoplay: 0, playsinline: 1 },
                events: {
                    onReady: () => {
                        clearTimeout(timeout);
                        source = new YoutubeSource(player, events);
                        resolve(source);
                    },
                    onStateChange: ({ data }: { data: number }) => source?.stateChanged(data),
                    onPlaybackRateChange: () => source?.checkRate(),
                    onError: ({ data }: { data: number }) => source?.failed(data),
                    onAutoplayBlocked: () => source?.blocked(),
                },
            });
        });
    }

    private constructor(private player: Player, private events: MediaEvents) {
        // deno-lint-ignore no-this-alias
        const source = this;
        this.handler = {
            get backingTrackDuration() {
                return player.getDuration() * 1000;
            },
            get playbackRate() {
                return player.getPlaybackRate();
            },
            set playbackRate(value) {
                if (source.isLocked) return;
                source.wantedRate = value;
                player.setPlaybackRate(value);
                source.checkRate();
            },
            get masterVolume() {
                return player.getVolume() / 100;
            },
            // The volume is set in YouTube's own player. Ours only silences it.
            set masterVolume(value) {
                if (source.isLocked) return;
                if ((value === 0) !== source.isSilenced) {
                    source.isSilenced = value === 0;
                    source.isSilenced ? player.mute() : player.unMute();
                }
            },
            seekTo: (ms) => {
                if (!this.isLocked) this.seek(ms);
            },
            play: () => {
                if (!this.followingVideo && !this.isLocked) this.play();
            },
            pause: () => {
                if (!this.isLocked) this.halt();
            },
        };
    }

    /**
     * While it is heard by parts, only the one who listens moves it: the score, its controls and the shortcuts
     * do nothing to it. It plays at normal speed and with sound.
     */
    lock(): { playFrom(ms: number): void; pause(): void } {
        this.isLocked = true;
        this.wantedRate = 1;
        this.player.setPlaybackRate(1);
        this.isSilenced = false;
        this.player.unMute();
        return {
            playFrom: (ms) => {
                this.seek(ms);
                this.play();
            },
            pause: () => this.halt(),
        };
    }

    unlock(): void {
        this.isLocked = false;
    }

    private halt(): void {
        clearTimeout(this.startTimer);
        clearTimeout(this.cueTimer);
        if (this.isStarting) {
            this.isStarting = false;
            this.cancelledAt = performance.now();
        }
        if (this.isLoaded) {
            this.player.pauseVideo();
        }
    }

    open(videoID: string, rate: number): void {
        this.isActive = true;
        this.wantedRate = rate;
        this.videoID = videoID;
        this.isCued = false;
        this.player.cueVideoById(videoID);
        this.player.setPlaybackRate(this.wantedRate);
    }

    availableRates(): number[] {
        return this.player.getAvailablePlaybackRates?.() ?? [];
    }

    /** Updating the score from the video must not send playback commands back to it. */
    followVideo(update: () => void): void {
        this.followingVideo = true;
        try {
            update();
        } finally {
            this.followingVideo = false;
        }
    }

    /** Manual navigation also works before the first play, unlike transport seeks. */
    moveBy(ms: number): void {
        const duration = this.player.getDuration() * 1000;
        const position = this.player.getCurrentTime() * 1000 + ms;
        this.target = clamp(position, 0, duration || Infinity);
        this.pendingSeek = null;
        const state = this.player.getPlayerState();
        this.player.seekTo(this.target / 1000, true);
        if (state !== PLAYING && state !== BUFFERING) this.player.pauseVideo();
        this.events.onTime(this.target);
    }

    read(): MediaReading {
        const state = this.player.getPlayerState();
        return {
            ms: this.player.getCurrentTime() * 1000,
            rate: this.player.getPlaybackRate(),
            state: state === PLAYING ? "playing" : state === BUFFERING ? "waiting" : "stopped",
        };
    }

    /**
     * The player says "cued" even before it has any video, and an order given
     * then fails with "invalid video".
     */
    private get isLoaded(): boolean {
        return this.isCued && this.player.getVideoUrl().includes(this.videoID);
    }

    isSettled(): boolean {
        if (!this.isLoaded) {
            return false;
        }
        const state = this.player.getPlayerState();
        return state === CUED || (state === PAUSED && Math.abs(this.player.getCurrentTime() * 1000 - this.target) < 500);
    }

    leave(): void {
        this.isActive = false;
        this.clearTimers();
        this.pendingSeek = null;
        this.player.stopVideo();
    }

    private seek(ms: number): void {
        if (this.followingVideo) return;
        this.target = Math.max(0, ms);
        if (this.isLoaded && [PLAYING, PAUSED, BUFFERING].includes(this.player.getPlayerState())) {
            this.player.seekTo(this.target / 1000, true);
        } else {
            this.pendingSeek = this.target / 1000;
        }
    }

    private play(): void {
        this.isStarting = true;
        this.cancelledAt = -Infinity;
        this.playWhenLoaded();
        clearTimeout(this.startTimer);
        this.startTimer = setTimeout(() => {
            if ([UNSTARTED, CUED].includes(this.player.getPlayerState())) {
                this.blocked();
            }
        }, START_TIMEOUT_MS);
    }

    private playWhenLoaded(): void {
        clearTimeout(this.cueTimer);
        if (!this.isLoaded) {
            this.cueTimer = setTimeout(() => this.playWhenLoaded(), CUE_CHECK_MS);
            return;
        }
        if (this.pendingSeek !== null) {
            this.player.seekTo(this.pendingSeek, true);
            this.pendingSeek = null;
        }
        this.player.playVideo();
    }

    private blocked(): void {
        clearTimeout(this.cueTimer);
        clearTimeout(this.startTimer);
        // From here on a start is the musician's, in the video itself
        this.isStarting = false;
        if (this.isActive) {
            this.events.onProblem({ text: "The video has not started. Press play in the video itself.", isFatal: false });
        }
    }

    private failed(code: number): void {
        this.clearTimers();
        if (this.isActive) {
            this.events.onProblem({ text: problemText(code), isFatal: true });
        }
    }

    private stateChanged(state: number): void {
        clearInterval(this.timer);
        if (!this.isActive) {
            return;
        }
        if (state === CUED || state === PLAYING) {
            this.isCued = true;
        }
        if (state === CUED) this.events.onCued?.();
        if (state === PLAYING && performance.now() - this.cancelledAt < LATE_START_MS) {
            this.cancelledAt = -Infinity;
            this.player.pauseVideo();
        } else if (state === PLAYING) {
            this.isStarting = false;
            clearTimeout(this.startTimer);
            this.timer = setInterval(() => this.events.onTime(this.player.getCurrentTime() * 1000), TIME_UPDATE_MS);
            // A speed asked for before the video was loaded may have been lost
            if (this.player.getPlaybackRate() !== this.wantedRate) {
                this.player.setPlaybackRate(this.wantedRate);
                this.checkRate();
            }
            this.events.onPlaying();
        } else if (state === PAUSED) {
            this.events.onPaused();
        } else if (state === ENDED) {
            this.events.onEnded();
        }
    }

    /** The player may round or refuse a speed. What counts is the one it has. */
    private checkRate(): void {
        clearTimeout(this.rateTimer);
        this.rateTimer = setTimeout(() => {
            if (this.isActive && [PLAYING, PAUSED, BUFFERING].includes(this.player.getPlayerState())) {
                this.wantedRate = this.player.getPlaybackRate();
                this.events.onRate(this.wantedRate);
            }
        }, RATE_CHECK_MS);
    }

    private clearTimers(): void {
        clearInterval(this.timer);
        clearTimeout(this.startTimer);
        clearTimeout(this.cueTimer);
        clearTimeout(this.rateTimer);
    }
}
