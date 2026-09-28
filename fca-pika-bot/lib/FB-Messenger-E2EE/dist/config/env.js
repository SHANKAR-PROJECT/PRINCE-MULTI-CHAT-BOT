import { resolve } from "node:path";
export function loadEnv() {
    const appStatePath = process.env.FB_APPSTATE_PATH ?? "./data/appstate.json";
    const sessionStorePath = process.env.FB_SESSION_STORE_PATH ?? "./data/session.json";
    const platform = (process.env.FB_PLATFORM ?? "facebook");
    return {
        appStatePath: resolve(appStatePath),
        sessionStorePath: resolve(sessionStorePath),
        platform,
    };
}
//# sourceMappingURL=env.js.map