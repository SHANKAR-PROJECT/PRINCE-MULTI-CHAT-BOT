import type { SessionData, SessionRepository } from "../models/client.js";
export declare class FileSessionRepository implements SessionRepository {
    read(path: string): Promise<SessionData | null>;
    write(path: string, session: SessionData): Promise<void>;
}
//# sourceMappingURL=session.repository.d.ts.map