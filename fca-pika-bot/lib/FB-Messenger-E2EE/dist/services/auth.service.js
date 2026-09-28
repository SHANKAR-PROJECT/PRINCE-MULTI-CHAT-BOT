import { readFile } from "node:fs/promises";
export class AuthService {
    sessionRepository;
    constructor(sessionRepository) {
        this.sessionRepository = sessionRepository;
    }
    async readAppState(config) {
        let parsed;
        if (config.appState) {
            if (typeof config.appState === "string") {
                parsed = JSON.parse(config.appState);
            }
            else {
                parsed = config.appState;
            }
        }
        else if (config.appStatePath) {
            const raw = await readFile(config.appStatePath, "utf-8");
            parsed = JSON.parse(raw);
        }
        else {
            throw new Error("Either appState or appStatePath must be provided");
        }
        if (!Array.isArray(parsed)) {
            throw new Error("Invalid appState format: expected an array");
        }
        return parsed.map(item => {
            const cookie = item;
            return {
                key: String(cookie.key ?? cookie.name ?? ""),
                value: String(cookie.value ?? ""),
                domain: typeof cookie.domain === "string" ? cookie.domain : ".facebook.com",
                path: typeof cookie.path === "string" ? cookie.path : "/",
                expires: typeof cookie.expires === "number" && Number.isFinite(cookie.expires)
                    ? cookie.expires
                    : typeof cookie.expirationDate === "number" && Number.isFinite(cookie.expirationDate)
                        ? cookie.expirationDate
                        : Date.now() + 1000 * 60 * 60 * 24 * 365,
            };
        });
    }
    async saveSession(path, session) {
        await this.sessionRepository.write(path, session);
    }
    async loadSession(path) {
        return this.sessionRepository.read(path);
    }
}
//# sourceMappingURL=auth.service.js.map