import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
export class FileSessionRepository {
    async read(path) {
        try {
            const content = await readFile(path, "utf-8");
            return JSON.parse(content);
        }
        catch {
            return null;
        }
    }
    async write(path, session) {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, JSON.stringify(session, null, 2), "utf-8");
    }
}
//# sourceMappingURL=session.repository.js.map