import { createApp } from "vue";
import type { Inspection } from "../import-tab.ts";
import ImportReview from "./ImportReview.vue";

export interface ReviewRequest {
    file: File;
    inspection: Inspection;
    title: string;
    artist: string;
    replacing: boolean;
}

export type ReviewedScore = Inspection & { file: File };

/** A single-use modal, loaded only for a user-initiated import. */
export function reviewImport(request: ReviewRequest): Promise<ReviewedScore | null> {
    return new Promise((resolve, reject) => {
        const host = document.createElement("div");
        document.body.append(host);
        let finished = false;
        function finish(result: ReviewedScore | null, error?: unknown) {
            if (finished) return;
            finished = true;
            // Unmount after Vue has finished dispatching the event.
            queueMicrotask(() => {
                app.unmount();
                host.remove();
                if (error) reject(error);
                else resolve(result);
            });
        }
        const app = createApp(ImportReview, { request, onFinish: finish });
        app.config.errorHandler = (error) => finish(null, error);
        try {
            app.mount(host);
        } catch (error) {
            finish(null, error);
        }
    });
}
