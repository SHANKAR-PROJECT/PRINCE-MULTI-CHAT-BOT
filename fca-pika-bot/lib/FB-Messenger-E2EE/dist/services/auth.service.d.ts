interface CookieData {
    key: string;
    value: string;
    domain?: string;
    path?: string;
    expires?: number;
}
import type { AuthConfig } from "../models/config.js";
import type { SessionData, SessionRepository } from "../models/client.js";
export declare class AuthService {
    private readonly sessionRepository;
    constructor(sessionRepository: SessionRepository);
    readAppState(config: AuthConfig): Promise<CookieData[]>;
    saveSession(path: string, session: SessionData): Promise<void>;
    loadSession(path: string): Promise<SessionData | null>;
}
export {};
//# sourceMappingURL=auth.service.d.ts.map