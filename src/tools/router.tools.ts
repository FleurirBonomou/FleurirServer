import { readdirSync, lstatSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { db } from "../db/connection"
import { routesTable } from "../db/schema/routes"
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

async function parseRoutes(startPath: string) {
    // La table est un miroir de l'état courant du code source : on la vide
    // puis réinsère dans une transaction atomique, pour ne pas laisser de
    // routes obsolètes et éviter les race conditions entre workers vitest.
    await db.transaction(async (tx) => {
        await tx.delete(routesTable);
        await scanRoutes(startPath, tx);
    });
}

async function scanRoutes(startPath: string, tx: Tx) {
    const files = readdirSync(startPath);
    for (const file of files) {
        const fullPath = join(startPath, file);
        if (lstatSync(fullPath).isDirectory()) {
            await scanRoutes(fullPath + "/", tx);
        } else {
            await parseRouteInFile(fullPath, tx);
        }
    }
}

async function parseRouteInFile(filePath: string, tx: Tx) {
    const data = readFileSync(filePath, "utf-8");
    if (!data.includes("/** START ROUTER HEADER")) return;
    const start = data.indexOf("/** START ROUTER HEADER");
    const end = data.indexOf("*/", start);
    if (end < start) throw "Invalid router header in file: " + filePath;
    const header = data.slice(start, end).split("\n");
    let name;
    let method;
    let route;

    header.forEach((line) => {
        if (line.startsWith(" * @name: ")) name = line.replace(" * @name: ", "").trim();
        if (line.startsWith(" * @method: ")) method = line.replace(" * @method: ", "").trim();
        if (line.startsWith(" * @route: ")) route = line.replace(" * @route: ", "").trim();
    });

    if (!name || !method || !route) throw "Invalid router header in file: " + filePath + " (missing name or method or route)";

    if (
        method != "GET" &&
        method != "HEAD" &&
        method != "OPTIONS" &&
        method != "TRACE" &&
        method != "PUT" &&
        method != "DELETE" &&
        method != "POST" &&
        method != "PATCH" &&
        method != "CONNECT"
    )
        throw "header must be one of: GET, HEAD, OPTIONS, TRACE, PUT, DELETE, POST, PATCH, CONNECT";

    route = normalizeStoredRoute(route);

    // Chemin sans extension : tsx résout le .ts en dev, Node le .js en prod
    // (le chargement dynamique dans routes.ts fait `import(\`../${r.path}\`)`).
    const storedPath = filePath.replace(/^src\//, "").replace(/\.ts$/, "");

    await tx
        .insert(routesTable)
        .values({
            name,
            method,
            routes: route,
            path: storedPath,
        })
        .onConflictDoNothing();
}

function normalizeStoredRoute(route: string) {
    const normalized = route.startsWith("/") ? route : `/${route}`;
    return normalized;
}


export { parseRoutes }
