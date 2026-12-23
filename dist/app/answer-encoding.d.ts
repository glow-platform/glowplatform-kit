import { DEFAULT_THRESHOLD_BYTES } from "../compress/index.js";
export type AnswerEncoding = "br" | "gzip";
/** The encoding to answer in for this Accept-Encoding, or null to answer uncompressed. */
export declare function pickEncoding(acceptEncoding: string | string[] | undefined): AnswerEncoding | null;
/** Compress `body` in `encoding`: brotli at quality 4 in text mode, gzip at its default level. */
export declare function compressAnswer(body: Buffer, encoding: AnswerEncoding): Promise<Buffer>;
export interface Precompressed {
    body: string;
    br?: Buffer;
    gzip?: Buffer;
}
/** A fixed body with its br and gzip made once (best quality: it is done at start), or none below the threshold. */
export declare function precompressed(body: string, thresholdBytes?: number): Precompressed;
/** Add `value` to a Vary header value, keeping what is there. */
export declare function withVary(current: unknown, value: string): string;
export { DEFAULT_THRESHOLD_BYTES };
