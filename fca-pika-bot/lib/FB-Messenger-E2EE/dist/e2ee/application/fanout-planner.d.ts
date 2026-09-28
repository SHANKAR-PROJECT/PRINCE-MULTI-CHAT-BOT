export interface ParsedMessengerJid {
    user: string;
    device: number;
    server: string;
}
export declare function parseMessengerJid(jid: string): ParsedMessengerJid;
export declare function toBareMessengerJid(jid: string): string;
export declare function normalizeDMThreadToJid(threadId: string): string;
export declare function sameMessengerUser(a: string, b: string): boolean;
export declare function sameMessengerDevice(a: string, b: string): boolean;
export declare function uniqueJids(jids: string[]): string[];
export declare function toADString(jid: string): string;
export declare function buildParticipantListHash(participants: string[]): string;
//# sourceMappingURL=fanout-planner.d.ts.map