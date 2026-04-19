import { Client, Room } from "colyseus.js";
import {
  CastWeaponSpecialRequest,
  ClientInputMessage,
  DropItemRequest,
  ItemSlotType,
  MESSAGE_CAST_SPECIAL,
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

export class ClientSession {
  private readonly client: Client;
  private room: Room | null = null;
  private seq = 0;
  private latestProfile: SaveProfile | null = null;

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
    if (!room) {
      return;
    }
    try {
      await room.leave();
    } catch {
      room.connection?.close?.();
    }
  }
}
