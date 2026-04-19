import { Client, Room } from "colyseus.js";
import {
  CHUNK_SIZE,
  CastWeaponSpecialRequest,
  ClientInputMessage,
  type ChunkData,
  DropItemRequest,
  ItemSlotType,
  MESSAGE_CAST_SPECIAL,
  MESSAGE_CHUNK_DATA,
  MESSAGE_CHUNK_INVALIDATE,
  MESSAGE_CHUNK_RELEASE,
  MESSAGE_CHUNK_REQUEST,
  MESSAGE_DROP_ITEM,
  MESSAGE_EQUIP_ITEM,
  MESSAGE_INPUT,
  MESSAGE_REQUEST_PROFILE,
  MESSAGE_SET_LOADOUT,
  MESSAGE_UNEQUIP_ITEM,
  ROOM_NAME,
  SaveProfile,
} from "@motherseed/shared";
import { InputSnapshot } from "../player/controller";
import { RoomStateView } from "../types";

type RawCollection<T> = {
  forEach?: (cb: (value: T, key: string) => void) => void;
  length?: number;
  [index: number]: T;
};

function mapValues<T>(collection: RawCollection<T> | undefined): T[] {
  const entries: T[] = [];
  collection?.forEach?.((value) => {
    entries.push(value);
  });
  return entries;
}

function listValues<T>(collection: RawCollection<T> | undefined): T[] {
  if (!collection) {
    return [];
  }
  if (typeof collection.length === "number") {
    const entries: T[] = [];
    for (let index = 0; index < collection.length; index += 1) {
      const value = collection[index];
      if (value) {
        entries.push(value);
      }
    }
    return entries;
  }
  return mapValues(collection);
}

function mapReactionTags(collection: RawCollection<string> | undefined): RoomStateView["enemies"][number]["reactionTags"] {
  return listValues(collection).map((tag) => ({ tag }));
}

function mapEvents(collection: RawCollection<string> | undefined): RoomStateView["events"] {
  return listValues(collection).map((text) => ({ text }));
}

const MAX_CACHED_CHUNKS = 50;

export class ClientSession {
  private readonly client: Client;
  private room: Room | null = null;
  private seq = 0;
  private latestProfile: SaveProfile | null = null;
  private readonly chunks = new Map<string, ChunkData>();
  private readonly subscribedChunkIds = new Set<string>();
  private readonly chunkAccessOrder = new Map<string, number>();
  private chunkAccessTick = 0;

  public constructor(serverUrl: string) {
    this.client = new Client(serverUrl);
  }

  public get sessionId(): string | null {
    return this.room?.sessionId ?? null;
  }

  public get profile(): SaveProfile | null {
    return this.latestProfile;
  }

  public async connect(profileId: string, displayName: string, onProfile: (profile: SaveProfile) => void): Promise<void> {
    this.room = await this.client.joinOrCreate(ROOM_NAME, { profileId, displayName });
    this.room.onMessage("profile", (profile: SaveProfile) => {
      this.latestProfile = profile;
      onProfile(profile);
    });
    this.room.onMessage(MESSAGE_CHUNK_DATA, (message: { cx: number; cz: number; payload: Omit<ChunkData, "heightGrid" | "biomeGrid"> & { heightGrid: number[]; biomeGrid: number[] } }) => {
      const chunkId = `${message.cx}:${message.cz}`;
      if (!this.subscribedChunkIds.has(chunkId)) {
        return;
      }

      this.chunks.set(chunkId, {
        ...message.payload,
        heightGrid: Float32Array.from(message.payload.heightGrid),
        biomeGrid: Uint8Array.from(message.payload.biomeGrid),
      });
      this.touchChunk(chunkId);
      this.evictCachedChunks();
    });
    this.room.onMessage(MESSAGE_CHUNK_INVALIDATE, (message: { cx: number; cz: number }) => {
      const chunkId = `${message.cx}:${message.cz}`;
      this.dropChunk(chunkId);
      if (this.subscribedChunkIds.has(chunkId)) {
        this.room?.send(MESSAGE_CHUNK_REQUEST, { cx: message.cx, cz: message.cz });
      }
    });
    this.room.send(MESSAGE_REQUEST_PROFILE, {});
  }

  public snapshot(): RoomStateView | null {
    if (!this.room?.state) {
      return null;
    }
    const state = this.room.state as Record<string, unknown>;
    return {
      mapLabel: String(state.mapLabel ?? "MotherSeed Overworld"),
      roomIndex: Number(state.roomIndex ?? 0),
      roomLabel: String(state.roomLabel ?? ""),
      objective: String(state.objective ?? ""),
      areaName: String(state.areaName ?? ""),
      threatBand: String(state.threatBand ?? ""),
      encounterIntensity: Number(state.encounterIntensity ?? 0),
      bossPhase: Number(state.bossPhase ?? 1),
      completed: Boolean(state.completed),
      players: mapValues(state.players as RawCollection<RoomStateView["players"][number]>),
      enemies: mapValues(state.enemies as RawCollection<Record<string, unknown>>).map((enemy) => ({
        ...(enemy as RoomStateView["enemies"][number]),
        reactionTags: mapReactionTags(enemy.reactionTags as RawCollection<string>),
      })),
      loot: mapValues(state.loot as RawCollection<RoomStateView["loot"][number]>),
      events: mapEvents(state.events as RawCollection<string>),
    };
  }

  public chunkSnapshot(): ChunkData[] {
    for (const chunkId of this.subscribedChunkIds) {
      this.touchChunk(chunkId);
    }
    return [...this.chunks.values()];
  }

  public syncChunksAround(x: number, z: number, radius = 2): void {
    if (!this.room) {
      return;
    }

    const centerCx = Math.floor(x / CHUNK_SIZE);
    const centerCz = Math.floor(z / CHUNK_SIZE);
    const nextChunkIds = new Set<string>();

    for (let offsetZ = -radius; offsetZ <= radius; offsetZ += 1) {
      for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
        const cx = centerCx + offsetX;
        const cz = centerCz + offsetZ;
        const chunkId = `${cx}:${cz}`;
        nextChunkIds.add(chunkId);
        this.touchChunk(chunkId);
        if (!this.subscribedChunkIds.has(chunkId)) {
          this.subscribedChunkIds.add(chunkId);
          this.room.send(MESSAGE_CHUNK_REQUEST, { cx, cz });
        }
      }
    }

    for (const chunkId of [...this.subscribedChunkIds]) {
      if (nextChunkIds.has(chunkId)) {
        continue;
      }
      this.subscribedChunkIds.delete(chunkId);
      this.dropChunk(chunkId);
      this.sendChunkRelease(chunkId);
    }

    this.evictCachedChunks();
  }

  public sendInput(input: InputSnapshot, aim: { x: number; z: number }, targetEnemyId?: string | null): void {
    if (!this.room) {
      return;
    }
    const message: ClientInputMessage = {
      seq: this.seq++,
      moveX: input.moveX,
      moveZ: input.moveZ,
      aimX: aim.x,
      aimZ: aim.z,
      dodge: input.dodge,
      jump: input.jump,
      interact: input.interact,
    };
    if (targetEnemyId) {
      message.targetEnemyId = targetEnemyId;
    }
    this.room.send(MESSAGE_INPUT, message);
  }

  public castSpecial(aim: { x: number; z: number }, targetEnemyId?: string | null): void {
    if (!this.room) {
      return;
    }
    const request: CastWeaponSpecialRequest = {
      aimX: aim.x,
      aimZ: aim.z,
    };
    if (targetEnemyId) {
      request.targetEnemyId = targetEnemyId;
    }
    this.room.send(MESSAGE_CAST_SPECIAL, request);
  }

  public equipItem(itemId: string, targetSlot: ItemSlotType): void {
    if (!this.room) {
      return;
    }
    if (targetSlot === ItemSlotType.Weapon) {
      this.room.send(MESSAGE_SET_LOADOUT, { weaponId: itemId });
      return;
    }
    this.room.send(MESSAGE_EQUIP_ITEM, { itemId, targetSlot });
  }

  public unequipSlot(slot: ItemSlotType): void {
    this.room?.send(MESSAGE_UNEQUIP_ITEM, { slot });
  }

  public dropItem(itemId: string): void {
    if (!this.room) {
      return;
    }
    const request: DropItemRequest = { itemId };
    this.room.send(MESSAGE_DROP_ITEM, request);
  }

  public async leave(): Promise<void> {
    const room = this.room;
    this.room = null;
    for (const chunkId of this.subscribedChunkIds) {
      this.sendChunkRelease(chunkId, room);
    }
    this.chunks.clear();
    this.subscribedChunkIds.clear();
    this.chunkAccessOrder.clear();
    if (!room) {
      return;
    }
    try {
      await room.leave();
    } catch {
      room.connection?.close?.();
    }
  }

  private touchChunk(chunkId: string): void {
    this.chunkAccessTick += 1;
    this.chunkAccessOrder.set(chunkId, this.chunkAccessTick);
  }

  private dropChunk(chunkId: string): void {
    this.chunks.delete(chunkId);
    this.chunkAccessOrder.delete(chunkId);
  }

  private evictCachedChunks(): void {
    if (this.chunks.size <= MAX_CACHED_CHUNKS) {
      return;
    }

    const evictionCandidates = [...this.chunkAccessOrder.entries()]
      .filter(([chunkId]) => !this.subscribedChunkIds.has(chunkId))
      .sort((left, right) => left[1] - right[1]);

    for (const [chunkId] of evictionCandidates) {
      if (this.chunks.size <= MAX_CACHED_CHUNKS) {
        break;
      }
      this.dropChunk(chunkId);
    }
  }

  private sendChunkRelease(chunkId: string, room: Room | null = this.room): void {
    if (!room) {
      return;
    }
    const [cxText, czText] = chunkId.split(":");
    room.send(MESSAGE_CHUNK_RELEASE, { cx: Number(cxText), cz: Number(czText) });
  }
}
