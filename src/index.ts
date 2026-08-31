import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import { parseRoutes } from "./tools/router.tools";
import { loadReviewConfig } from "./config/reviewConfig";
import cors from "cors";
import routerRoutes from "./router/routes";
import { db } from "./db/connection";
import { log } from "./tools/log";

const app = express();

let routesReady = false;

const routesReadyPromise = (async () => {
    await loadReviewConfig(db);
    await parseRoutes("src/router/");
    app.use(await routerRoutes(db));
    routesReady = true;
})();

app.set("trust proxy", true);
app.use(express.json({ limit: "10mb" }));
app.use(cors());

app.use((_, __, next) => {
    if (routesReady) {
        return next();
    }
    void routesReadyPromise.then(() => next(), next);
});


// HTTP server start 
const PORT = process.env.PORT ?? 8082;
if (!process.env.TEST) {
    app.listen(PORT, () => {
        log("INFO", `Server started on port ${PORT}`);
    })
}

app.get("/", async (req: Request, res: Response) => {
    
    // proof of concept

    try {
        const result = await db.execute("SELECT 1 + 1 AS solution");
        log("INFO", `default route getted`, res, req, 200);
        return res
            .status(200)
            .send(
                `Hello world. The database is connected, 1+1 on postgres is ${result.rows[0]?.solution} and the server is running on port ${PORT}.`,
            ) 
    } catch (error) {
        log("INFO", "default route getted", res, req, 500);
        res.status(500).send("Error on serveur.");
    }
});

export { db, app }