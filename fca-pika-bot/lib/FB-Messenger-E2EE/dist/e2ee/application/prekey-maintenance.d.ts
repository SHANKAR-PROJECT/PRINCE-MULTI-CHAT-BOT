export interface PreKeyMaintenanceOptions {
    getSocket: () => unknown | null;
    getStore: () => unknown | null;
    getServerPreKeyCount: () => Promise<number>;
    uploadPreKeys: (count: number) => Promise<void>;
}
/** Periodically tops up one-time prekeys without rotating the registered device. */
export declare class PreKeyMaintenance {
    private readonly opts;
    private interval?;
    constructor(opts: PreKeyMaintenanceOptions);
    start(): void;
    stop(): void;
    sync(reason: string): Promise<void>;
}
//# sourceMappingURL=prekey-maintenance.d.ts.map