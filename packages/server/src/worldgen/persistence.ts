import { promises as fs } from "node:fs";
import path from "node:path";
import type { ChunkData, GeneratedWorld, WorldParams } from "@motherseed/shared";
import { bakeChunk } from "./chunk.js";
import { CURRENT_GEN_VERSION, World } from "./index.js";

type SerializedChunkData = Omit<ChunkData, "heightGrid" | "biomeGrid"> & {
  heightGrid: number[];
  biomeGrid: number[];
};

const DEFAULT_STATE = {
  version: 1,
  campsCleared: [],
  chunkInvalidations: [],
};

const MAX_HOT_CHUNKS = 200;

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const directory = path.dirname(filePath);
  const tempPath = path.join(directory, `${path.basename(filePath)}.tmp`);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tempPath, filePath);
}

function serializeChunk(data: ChunkData): SerializedChunkData {
  return {
    ...data,
    heightGrid: Array.from(data.heightGrid),
    biomeGrid: Array.from(data.biomeGrid),
  };
}

function deserializeChunk(data: SerializedChunkData): ChunkData {
  return {
    ...data,
    heightGrid: Float32Array.from(data.heightGrid),
    biomeGrid: Uint8Array.from(data.biomeGrid),
  };
}

export class WorldPersistence {
  private readonly hotChunks = new Map<string, ChunkData>();
  private readonly pendingChunkLoads = new Map<string, Promise<ChunkData>>();

  public constructor(private readonly baseDir: string) {}

  public async ensureReady(): Promise<void> {
    await fs.mkdir(this.baseDir, { recursive: true });
  }

  public async loadWorld(worldId: string): Promise<World | null> {
    const worldPath = this.resolveWorldPath(worldId);
    try {
      const raw = await fs.readFile(worldPath, "utf8");
      const data = JSON.parse(raw) as GeneratedWorld;
      await this.ensureWorldDirectories(worldId);
      await this.ensureStateFile(worldId);
      return World.fromGeneratedWorld(data);
    } catch {
      return null;
    }
  }

  public async createWorld(worldId: string, params: WorldParams): Promise<World> {
    const legacyWorld = World.fromLegacyScenario();
    const createdWorld = legacyWorld.withMetadata({
      worldId,
      createdAt: new Date().toISOString(),
      genVersion: CURRENT_GEN_VERSION,
      params,
    });
    await this.saveWorld(createdWorld);
    return createdWorld;
  }

  public async saveWorld(world: World): Promise<void> {
    await this.ensureWorldDirectories(world.worldId);
    await atomicWriteJson(this.resolveWorldPath(world.worldId), world.toGeneratedWorld());
    await this.ensureStateFile(world.worldId);
  }

  public async loadChunk(worldId: string, cx: number, cz: number): Promise<ChunkData | null> {
    try {
      const raw = await fs.readFile(this.resolveChunkPath(worldId, cx, cz), "utf8");
      return deserializeChunk(JSON.parse(raw) as SerializedChunkData);
    } catch {
      return null;
    }
  }

  public async saveChunk(worldId: string, cx: number, cz: number, data: ChunkData): Promise<void> {
    await atomicWriteJson(this.resolveChunkPath(worldId, cx, cz), serializeChunk(data));
    this.rememberChunk(`${worldId}:${cx}:${cz}`, data);
  }

  public async ensureChunk(world: World, cx: number, cz: number): Promise<ChunkData> {
    const chunkId = `${world.worldId}:${cx}:${cz}`;
    const cached = this.getCachedChunk(chunkId);
    if (cached) {
      return cached;
    }
    const pending = this.pendingChunkLoads.get(chunkId);
    if (pending) {
      return pending;
    }

    const task = (async () => {
      const existing = await this.loadChunk(world.worldId, cx, cz);
      if (existing) {
        this.rememberChunk(chunkId, existing);
        return existing;
      }
      const baked = bakeChunk(world, cx, cz);
      await this.saveChunk(world.worldId, cx, cz, baked);
      this.rememberChunk(chunkId, baked);
      return baked;
    })();

    this.pendingChunkLoads.set(chunkId, task);
    try {
      return await task;
    } finally {
      this.pendingChunkLoads.delete(chunkId);
    }
  }

  public async clearChunks(worldId: string): Promise<void> {
    const chunksDir = this.resolveChunksDir(worldId);
    await fs.rm(chunksDir, { recursive: true, force: true });
    await fs.mkdir(chunksDir, { recursive: true });
    for (const chunkId of [...this.hotChunks.keys()]) {
      if (chunkId.startsWith(`${worldId}:`)) {
        this.hotChunks.delete(chunkId);
      }
    }
  }

  private getCachedChunk(chunkId: string): ChunkData | null {
    const cached = this.hotChunks.get(chunkId);
    if (!cached) {
      return null;
    }
    this.hotChunks.delete(chunkId);
    this.hotChunks.set(chunkId, cached);
    return cached;
  }

  private rememberChunk(chunkId: string, data: ChunkData): void {
    if (this.hotChunks.has(chunkId)) {
      this.hotChunks.delete(chunkId);
    }
    this.hotChunks.set(chunkId, data);
    if (this.hotChunks.size <= MAX_HOT_CHUNKS) {
      return;
    }

    const oldestChunkId = this.hotChunks.keys().next().value;
    if (oldestChunkId) {
      this.hotChunks.delete(oldestChunkId);
    }
  }

  private async ensureWorldDirectories(worldId: string): Promise<void> {
    await fs.mkdir(this.resolveChunksDir(worldId), { recursive: true });
  }

  private async ensureStateFile(worldId: string): Promise<void> {
    const statePath = this.resolveStatePath(worldId);
    try {
      await fs.access(statePath);
    } catch {
      await atomicWriteJson(statePath, DEFAULT_STATE);
    }
  }

  private resolveWorldDir(worldId: string): string {
    return path.join(this.baseDir, worldId);
  }

  private resolveWorldPath(worldId: string): string {
    return path.join(this.resolveWorldDir(worldId), "world.json");
  }

  private resolveChunksDir(worldId: string): string {
    return path.join(this.resolveWorldDir(worldId), "chunks");
  }

  private resolveChunkPath(worldId: string, cx: number, cz: number): string {
    return path.join(this.resolveChunksDir(worldId), `${cx}_${cz}.json`);
  }

  private resolveStatePath(worldId: string): string {
    return path.join(this.resolveWorldDir(worldId), "state.json");
  }
}
