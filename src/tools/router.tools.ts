import { readdirSync, lstatSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { db } from "../db/connection"
import { routesTable } from "../db/schema/routes"

async function parseRoutes(startPath: string) {
    const files = readdirSync(startPath);
    for (const file of files) {
        const fullPath = join(startPath, file);
        if (lstatSync(fullPath).isDirectory()) {
            await parseRoutes(fullPath + "/");
        } else {
            await parseRouteInFile(fullPath);
        }
    }
}

async function parseRouteInFile(filePath: string) {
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
    
    await db
        .insert(routesTable)
        .values({
            name,
            method,
            routes: route,
            path: filePath.replace(/^src\//, ""),
        })
        .onConflictDoUpdate({
            target: routesTable.name,
            set: { method, routes: route, path: filePath.replace(/^src\//, "").replace(/\.ts$/, "") },
        });
}

function normalizeStoredRoute(route: string) {
    const normalized = route.startsWith("/") ? route : `/${route}`;
    return normalized;
}


export { parseRoutes }