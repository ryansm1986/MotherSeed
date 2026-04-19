import http from "node:http";
import path from "node:path";
import express, { Request, Response } from "express";
import cors from "cors";
import { Server } from "@colyseus/core";
import { Encoder } from "@colyseus/schema";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME } from "@motherseed/shared";
import { RunRoom } from "./RunRoom.js";
import { ProfileRepository } from "./profileRepository.js";
import { getServerStatus, markServerStarted } from "./serverStatus.js";
import { CURRENT_GEN_VERSION } from "./worldgen/index.js";
import { WorldPersistence } from "./worldgen/persistence.js";

Encoder.BUFFER_SIZE = Math.max(Encoder.BUFFER_SIZE, 64 * 1024);

const port = Number(process.env.PORT ?? 2567);
const app = express();
app.use(cors());
app.use(express.json());

const repository = new ProfileRepository(path.resolve(process.cwd(), "data", "profiles"));
await repository.ensureReady();

const worldPersistence = new WorldPersistence(path.resolve(process.cwd(), "data", "worlds"));
await worldPersistence.ensureReady();

const isDev = process.env.NODE_ENV !== "production";
let world = (await worldPersistence.loadWorld("shard-1")) ?? (await worldPersistence.createWorld("shard-1", { scenario: "legacy" }));
if (world.genVersion !== CURRENT_GEN_VERSION) {
  if (!isDev) {
    throw new Error(
      `World genVersion mismatch for ${world.worldId}: found ${world.genVersion}, expected ${CURRENT_GEN_VERSION}. Manual migration required.`,
    );
  }
  await worldPersistence.clearChunks(world.worldId);
  world = world.withMetadata({ genVersion: CURRENT_GEN_VERSION });
  await worldPersistence.saveWorld(world);
}

app.get("/health", (_request: Request, response: Response) => {
  response.status(getServerStatus().ok ? 200 : 503).json({ room: ROOM_NAME, ...getServerStatus() });
});

app.get("/health/live", (_request: Request, response: Response) => {
  response.status(getServerStatus().ok ? 200 : 503).json({ room: ROOM_NAME, ...getServerStatus() });
});

const server = http.createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({
    server,
  }),
});

gameServer.define(ROOM_NAME, RunRoom, { profileRepository: repository, world, worldPersistence });
server.listen(port, () => {
  markServerStarted(port);
  console.log(`MotherSeed server listening on http://localhost:${port}`);
});
