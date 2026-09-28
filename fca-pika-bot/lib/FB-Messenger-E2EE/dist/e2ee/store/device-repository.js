import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseDeviceJSON } from "./device-json.js";
export function readDeviceJSONFile(path) {
    if (!existsSync(path))
        return null;
    return parseDeviceJSON(readFileSync(path, "utf8"));
}
export function writeDeviceJSONFile(path, data) {
    writeFileSync(path, data, { mode: 0o600 });
}
//# sourceMappingURL=device-repository.js.map