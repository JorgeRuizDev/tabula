// What the browser tests put on window to watch the page, and read back in page.evaluate
import type { MediaClick } from "../../src/audio/media-click.ts";

/** The YouTube player the tests put in place of the real one (simulated-youtube.ts) */
interface SimulatedVideo {
    state: number;
    rate: number;
    ms: number;
    startDelay: number;
    cueDelay: number;
    isBlocked: boolean;
    error: number;
    stops: number;
    move(ms: number): void;
    buffer(ms: number): void;
    now(): number;
}

declare global {
    /** What the app gives YouTube's player, as the fake players of the tests read it */
    interface YouTubeOptions {
        width: number;
        height: number;
        events: Record<"onReady" | "onStateChange" | "onError" | "onPlaybackRateChange", (event: { data?: number }) => void>;
    }
    /** The constructor the app expects in window.YT */
    type YouTubePlayer = NonNullable<Window["YT"]>["Player"];

    /** The output of the player while it follows a recording or a video */
    interface ExternalOutput {
        handler: { play(): unknown; playbackRate: number };
    }

    interface Window {
        /** The player before the page changed, to compare with the one after */
        firstApi?: unknown;
        /** What the media output did when told to play before it was ready */
        early?: unknown;
        video: SimulatedVideo;
        /** Sum of squares of each channel, and the samples counted */
        heard: number[];
        /** Samples counted at most, from the start */
        heardLimit?: number;
        /** States and ends of the player, as they came */
        events: { at: number; state?: number; stopped?: boolean; finished?: boolean }[];
        /** Clicks of the metronome or the count-in, as they were scheduled */
        clicks: { at: number; accent: boolean; cancelled: boolean }[];
        states: number[];
        mediaClick: MediaClick;
        /** Ticks the player reported */
        ticks: number[];
        /** Tracks and notes asked for, each time */
        pitches: [number, number][];
    }
}

export {};
