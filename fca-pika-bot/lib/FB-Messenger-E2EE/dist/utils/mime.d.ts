export type FileMediaKind = "image" | "video" | "audio" | "file";
/**
 * Infer a MIME type from a filename/path extension.
 *
 * This intentionally avoids async/content sniffing so public send APIs can make
 * mimeType optional without adding filesystem reads or external dependencies.
 */
export declare function inferMimeTypeFromFileName(fileName: string, fallback?: string): string;
export declare function inferFileMediaKindFromMimeType(mimeType: string): FileMediaKind;
//# sourceMappingURL=mime.d.ts.map