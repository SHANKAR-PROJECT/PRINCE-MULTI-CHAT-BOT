import type { DeviceStore } from "../e2ee/store/device-store.js";
export interface ICDCFetchResponse {
    device_identities: string[];
    icdc_seq: number;
    status: number;
}
export interface ICDCRegisterResponse {
    icdc_success?: boolean;
    product?: string;
    status: number;
    type?: string;
    wa_device_id: number;
}
export declare class ICDCService {
    private readonly userAgent;
    private readonly baseUrl;
    private readonly origin;
    private readonly referer;
    private cookies;
    constructor(userAgent: string, initialCookies?: string);
    setCookies(cookies: string): void;
    register(fbid: string, fbCat: string, appId: string, deviceStore: DeviceStore): Promise<number>;
    private fetchICDC;
    private post;
    private calculateIdentitiesHash;
}
//# sourceMappingURL=icdc.service.d.ts.map