/** Same calls and states as YouTube's player, with a clock of its own that is told in steps. */
export function simulatedApi() {
    const video =
        (window.video = { state: -1, rate: 1, ms: 0, startDelay: 0, cueDelay: 200, isBlocked: false, error: 0, stops: 0, move: (_ms: number) => {}, buffer: (_ms: number) => {}, now: () => 0 });
    window.YT = {
        Player: class {
            constructor(element: HTMLElement, options: Record<string, unknown>) {
                const { events, width, height } = options as unknown as YouTubeOptions;
                const frame = document.createElement("iframe");
                frame.width = String(width);
                frame.height = String(height);
                element.replaceWith(frame);
                let since = performance.now();
                const settle = () => {
                    const now = performance.now();
                    if (video.state === 1) video.ms += (now - since) * video.rate;
                    since = now;
                };
                const set = (state: number) => {
                    settle();
                    if (video.state !== state) {
                        video.state = state;
                        setTimeout(() => events.onStateChange({ data: state }), 0);
                    }
                };
                let starting: ReturnType<typeof setTimeout> | undefined;
                let url = "https://www.youtube.com/watch";
                // Like the real one, it says "cued" without a video and refuses orders until it has one
                video.state = 5;
                const refuse = () => url.includes("v=") ? false : (setTimeout(() => events.onError({ data: 2 }), 0), true);
                video.move = (ms) => (settle(), video.ms += ms);
                // Where it really is, without steps
                video.now = () => (settle(), video.ms);
                video.buffer = (ms) => (set(3), setTimeout(() => set(1), ms));
                Object.assign(this, {
                    getCurrentTime: () => (settle(), Math.floor(video.ms / 100) / 10),
                    getDuration: () => 60,
                    getPlayerState: () => video.state,
                    getVideoUrl: () => url,
                    getPlaybackRate: () => video.rate,
                    setPlaybackRate(rate: number) {
                        // Only some speeds, like the real one
                        const offered = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
                        if (offered.includes(rate) && rate !== video.rate) {
                            settle();
                            video.rate = rate;
                            setTimeout(() => events.onPlaybackRateChange({ data: rate }), 0);
                        }
                    },
                    getVolume: () => 100,
                    mute() {},
                    unMute() {},
                    playVideo() {
                        clearTimeout(starting);
                        if (refuse()) return;
                        if (video.isBlocked || video.error) return;
                        starting = setTimeout(() => set(1), video.startDelay);
                    },
                    pauseVideo() {
                        clearTimeout(starting);
                        if (video.state === 1 || video.state === 3) set(2);
                    },
                    stopVideo() {
                        clearTimeout(starting);
                        video.stops++;
                        set(5);
                    },
                    seekTo: (seconds: number) => refuse() || (settle(), video.ms = seconds * 1000),
                    cueVideoById(id: string) {
                        video.ms = 0;
                        setTimeout(() => {
                            url += `?v=${id}`;
                            video.state = 5;
                            events.onStateChange({ data: 5 });
                        }, video.cueDelay);
                        if (video.error) setTimeout(() => events.onError({ data: video.error }), 0);
                    },
                });
                setTimeout(() => events.onReady({}), 0);
            }
        } as unknown as YouTubePlayer,
    };
    window.onYouTubePlayerAPIReady!();
}
