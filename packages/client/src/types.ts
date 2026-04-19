import type { GeneratedItemInstance, ItemSlotType, SaveProfile } from "@motherseed/shared";

export type AppScreen = "title" | "connecting" | "playing" | "paused";
export type PauseTab = "menu" | "controls";

export type ClientSettings = {
  invertCameraX: boolean;
  invertCameraY: boolean;
};

export type InventorySelection =
  | { kind: "backpack"; itemId: string }
  | { kind: "equipment"; slot: ItemSlotType };

export type InventoryContextMenuState = {
  selection: InventorySelection;
  x: number;
  y: number;
};

export type InventoryFilter = "all" | "weapon" | "armor" | "jewelry";
export type InventorySort = "recent" | "rarity" | "slot" | "name";

export type RemotePlayerView = {
  id: string;
  profileId: string;
  name: string;
  color: string;
  x: number;
  z: number;
  y: number;
  hp: number;
  maxHp: number;
  charge: number;
  maxCharge: number;
  weaponName: string;
  weaponFamily: string;
  specialName: string;
  level: number;
  specialCooldown: number;
  dodgeCooldown: number;
  moveSpeed: number;
  shield: number;
  flaskCharges: number;
  animationState: string;
  animationTimer: number;
  alive: boolean;
};

export type RemoteEnemyView = {
  id: string;
  archetypeId: string;
  name: string;
  kind: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  element: string;
  scale: number;
  status: string;
  statusRemaining: number;
  visualKind: string;
  intent: string;
  threat: number;
  animationState: string;
  animationTimer: number;
  attackKind: string;
  attackPhase: string;
  attackTimer: number;
  attackFacing: number;
  attackRange: number;
  attackWidth: number;
  reactionTags: Array<{ tag: string; sourcePlayerId?: string; expiresAt?: number }>;
};

export type RemoteLootView = {
  id: string;
  itemName: string;
  slot: string;
  rarity: string;
  sourceType: string;
  pickupRadius: number;
  x: number;
  z: number;
};

export type RemoteEventView = {
  text: string;
  expiresAt?: number;
};

export type RoomStateView = {
  mapLabel: string;
  roomIndex: number;
  roomLabel: string;
  objective: string;
  areaName: string;
  threatBand: string;
  encounterIntensity: number;
  bossPhase: number;
  completed: boolean;
  players: RemotePlayerView[];
  enemies: RemoteEnemyView[];
  loot: RemoteLootView[];
  events: RemoteEventView[];
};

export type UiState = {
  screen: AppScreen;
  profile: SaveProfile | null;
  hoveredItem: GeneratedItemInstance | null;
  connectionLabel: string;
  titleStatus: string;
  pauseMessage: string;
  pauseTab: PauseTab;
  settings: ClientSettings;
  inventoryOpen: boolean;
  inventorySelection: InventorySelection | null;
  inventoryContextMenu: InventoryContextMenuState | null;
  inventoryFilter: InventoryFilter;
  inventorySort: InventorySort;
};
