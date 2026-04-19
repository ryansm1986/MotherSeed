import { BACKPACK_CAPACITY, GeneratedItemInstance, ItemSlotType, materializeLoadout, overworldRegions, SaveProfile, StatType, WeaponFamily } from "@motherseed/shared";
import { InventoryContextMenuState, RoomStateView, UiState } from "../types";

export type DomRefs = {
  root: HTMLDivElement;
  viewport: HTMLDivElement;
  gameCursor: HTMLDivElement;
  gameCursorLabel: HTMLSpanElement;
  hud: HTMLDivElement;
  combatHud: HTMLDivElement;
  minimap: HTMLDivElement;
  mapSummary: HTMLDivElement;
  eventFeed: HTMLDivElement;
  inventoryOverlay: HTMLDivElement;
  inventoryContextMenu: HTMLDivElement;
  equipmentPanel: HTMLDivElement;
  backpackPanel: HTMLDivElement;
  tooltip: HTMLPreElement;
  inventoryCloseButton: HTMLButtonElement;
  titleOverlay: HTMLDivElement;
  titleStatus: HTMLParagraphElement;
  titleEnterButton: HTMLButtonElement;
  pauseOverlay: HTMLDivElement;
  pauseMenuTabButton: HTMLButtonElement;
  pauseControlsTabButton: HTMLButtonElement;
  pauseMenuView: HTMLDivElement;
  pauseControlsView: HTMLDivElement;
  pauseResumeButton: HTMLButtonElement;
  pauseQuitButton: HTMLButtonElement;
  invertCameraXToggle: HTMLInputElement;
  invertCameraYToggle: HTMLInputElement;
};

const slotOrder: Array<{ slot: ItemSlotType; label: string }> = [
  { slot: ItemSlotType.Weapon, label: "Weapon" },
  { slot: ItemSlotType.Helm, label: "Helm" },
  { slot: ItemSlotType.Chest, label: "Chest" },
  { slot: ItemSlotType.Boots, label: "Boots" },
  { slot: ItemSlotType.RingA, label: "Ring A" },
  { slot: ItemSlotType.RingB, label: "Ring B" },
  { slot: ItemSlotType.Amulet, label: "Amulet" },
];

function rarityClass(rarity: string): string {
  return `rarity-${rarity}`;
}

function renderInventoryIcon(slot: ItemSlotType, family?: WeaponFamily | string): string {
  const icon = slot === ItemSlotType.Weapon ? family ?? WeaponFamily.Sword : slot;
  const common = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
  switch (icon) {
    case WeaponFamily.Sword:
      return `<svg class="item-icon-svg" ${common}><path d="M14 3l7 7"/><path d="M13 4l7 7"/><path d="M5 19l8-8"/><path d="M4 20l3-1 10-10-2-2L5 17l-1 3z"/><path d="M3 21l2-2"/><path d="M9 21l-2-2"/></svg>`;
    case WeaponFamily.Axe:
      return `<svg class="item-icon-svg" ${common}><path d="M8 4l8 8"/><path d="M7 3l3 3"/><path d="M6 14l-3 7"/><path d="M15 5c2.2-1.2 4.6-.7 6 1.2-1.7 2.3-4.4 3.6-7 3.3"/><path d="M12 8c2.7-.5 5.5.4 7 2.7-1.7 1.5-4.4 2-6.7 1.3"/></svg>`;
    case WeaponFamily.Dagger:
      return `<svg class="item-icon-svg" ${common}><path d="M12 3l3 3-4.5 4.5"/><path d="M10.5 10.5L6 15"/><path d="M5 16l3 3"/><path d="M8 19l8-8"/><path d="M16 11l5-5-3-3-5 5"/><path d="M4 20l1-4"/></svg>`;
    case WeaponFamily.Staff:
      return `<svg class="item-icon-svg" ${common}><circle cx="8" cy="7" r="3.5"/><path d="M10.5 9.5L18 17"/><path d="M18 17l2 4"/><path d="M12.5 11.5L6 18"/><path d="M6 18l-2 3"/></svg>`;
    case WeaponFamily.Wand:
      return `<svg class="item-icon-svg" ${common}><path d="M7 17L17 7"/><path d="M6 18l-2 3"/><path d="M16 4l1 2"/><path d="M19 5l2 1"/><path d="M18 8l2 1"/><path d="M13 3l1 2"/></svg>`;
    case WeaponFamily.Fist:
      return `<svg class="item-icon-svg" ${common}><path d="M7 11V7"/><path d="M10 10V6"/><path d="M13 10V6.5"/><path d="M16 11V8"/><path d="M6 12.5c0-1.1.9-2 2-2h8c1.1 0 2 .9 2 2V15c0 3.3-2.7 6-6 6h-1c-2.8 0-5-2.2-5-5v-3.5z"/></svg>`;
    case ItemSlotType.Helm:
      return `<svg class="item-icon-svg" ${common}><path d="M5 12a7 7 0 0114 0v2H5v-2z"/><path d="M8 14v2"/><path d="M16 14v2"/><path d="M9 18h6"/></svg>`;
    case ItemSlotType.Chest:
      return `<svg class="item-icon-svg" ${common}><path d="M9 4l3 2 3-2 4 3-2 5v8H7v-8L5 7l4-3z"/><path d="M12 6v14"/></svg>`;
    case ItemSlotType.Boots:
      return `<svg class="item-icon-svg" ${common}><path d="M8 4v8l3 3v3H4v-2l2-2V4h2z"/><path d="M16 4v8l3 3v3h-7v-2l2-2V4h2z"/></svg>`;
    case ItemSlotType.RingA:
    case ItemSlotType.RingB:
      return `<svg class="item-icon-svg" ${common}><circle cx="12" cy="13" r="4.5"/><path d="M9 7.5L12 4l3 3.5"/></svg>`;
    case ItemSlotType.Amulet:
      return `<svg class="item-icon-svg" ${common}><path d="M8 7a4 4 0 018 0c0 2.8-2 4.4-4 6-2-1.6-4-3.2-4-6z"/><path d="M12 13v7"/><path d="M9 20h6"/></svg>`;
    default:
      return `<svg class="item-icon-svg" ${common}><circle cx="12" cy="12" r="7"/><path d="M12 8v8"/><path d="M8 12h8"/></svg>`;
  }
}

function setScreenVisibility(element: HTMLElement, visible: boolean): void {
  element.classList.toggle("screen-hidden", !visible);
}

const minimapBounds = (() => {
  const minX = Math.min(...overworldRegions.map((region) => region.minX)) - 6;
  const maxX = Math.max(...overworldRegions.map((region) => region.maxX)) + 6;
  const minZ = Math.min(...overworldRegions.map((region) => region.minZ)) - 6;
  const maxZ = Math.max(...overworldRegions.map((region) => region.maxZ)) + 6;
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    height: maxZ - minZ,
  };
})();

function normalizeMinimapPosition(x: number, z: number): { x: number; y: number } {
  const xRatio = (x - minimapBounds.minX) / minimapBounds.width;
  const zRatio = (z - minimapBounds.minZ) / minimapBounds.height;
  return {
    x: Math.min(100, Math.max(0, xRatio * 100)),
    y: Math.min(100, Math.max(0, (1 - zRatio) * 100)),
  };
}

function buildMinimapMarkup(room: RoomStateView, localPlayerId: string | null, currentTargetEnemyId: string | null): string {
  const localPlayer = room.players.find((entry) => entry.id === localPlayerId) ?? room.players[0] ?? null;
  const regionMarkup = overworldRegions
    .map((region) => {
      const topLeft = normalizeMinimapPosition(region.minX, region.maxZ);
      const bottomRight = normalizeMinimapPosition(region.maxX, region.minZ);
      return `
        <div
          class="minimap__region minimap__region--${region.theme}"
          style="left:${topLeft.x}%; top:${topLeft.y}%; width:${bottomRight.x - topLeft.x}%; height:${bottomRight.y - topLeft.y}%"
          title="${region.name}"
        ></div>
      `;
    })
    .join("");

  const playerMarkup = room.players
    .map((player) => {
      const point = normalizeMinimapPosition(player.x, player.z);
      return `
        <div
          class="minimap__pip minimap__pip--player ${player.id === localPlayerId ? "minimap__pip--local" : ""}"
          style="left:${point.x}%; top:${point.y}%"
          title="${player.name}"
        ></div>
      `;
    })
    .join("");

  const enemyMarkup = room.enemies
    .slice(0, 48)
    .map((enemy) => {
      const point = normalizeMinimapPosition(enemy.x, enemy.z);
      return `
        <div
          class="minimap__pip minimap__pip--enemy ${enemy.id === currentTargetEnemyId ? "minimap__pip--target" : ""}"
          style="left:${point.x}%; top:${point.y}%"
          title="${enemy.name}"
        ></div>
      `;
    })
    .join("");

  const lootMarkup = room.loot
    .slice(0, 24)
    .map((loot) => {
      const point = normalizeMinimapPosition(loot.x, loot.z);
      return `
        <div
          class="minimap__pip minimap__pip--loot minimap__pip--${loot.rarity.toLowerCase()}"
          style="left:${point.x}%; top:${point.y}%"
          title="${loot.itemName}"
        ></div>
      `;
    })
    .join("");

  const focusPoint = localPlayer ? normalizeMinimapPosition(localPlayer.x, localPlayer.z) : null;

  return `
    <div class="minimap__frame">
      <div class="minimap__grid"></div>
      <div class="minimap__regions">${regionMarkup}</div>
      <div class="minimap__pips">${enemyMarkup}${lootMarkup}${playerMarkup}</div>
      ${focusPoint ? `<div class="minimap__scan" style="left:${focusPoint.x}%; top:${focusPoint.y}%"></div>` : ""}
    </div>
  `;
}

export function createShell(): DomRefs {
  const root = document.querySelector<HTMLDivElement>("#app")!;
  root.innerHTML = `
    <div class="layout">
      <div class="viewport"></div>
      <div class="game-cursor screen-hidden">
        <div class="game-cursor__ring"></div>
        <div class="game-cursor__core"></div>
        <span class="game-cursor__label">WORLD</span>
      </div>
      <div class="title-overlay">
        <div class="title-backdrop"></div>
        <div class="title-mist"></div>
        <div class="title-panel">
          <div class="title-panel-ornament" aria-hidden="true">
            <span class="title-panel-ornament__line"></span>
            <span class="title-panel-ornament__seed"></span>
            <span class="title-panel-ornament__line"></span>
          </div>
          <p class="title-kicker">Worldroot Gateway</p>
          <p class="title-subtitle">Continue your run through the MotherSeed wilds.</p>
          <button class="connect-button title-enter">Enter World</button>
          <p class="title-status">Press Enter World to begin.</p>
          <div class="title-menu-meta">
            <span>WASD Move</span>
            <span>I Inventory</span>
            <span>Esc Pause</span>
          </div>
        </div>
      </div>
      <div class="hud">
        <div class="combat-hud"></div>
        <div class="map-hud">
          <div class="minimap"></div>
          <div class="map-summary"></div>
        </div>
        <section class="panel events-panel">
          <h2>Events</h2>
          <div class="event-feed"></div>
        </section>
        <section class="panel controls-panel">
          <h2>Controls</h2>
          <p><strong>Hold LMB + drag</strong> rotate camera</p>
          <p><strong>Click enemy</strong> target enemy</p>
          <p><strong>Tab</strong> cycle target</p>
          <p><strong>WASD</strong> move</p>
          <p><strong>Space</strong> dodge enemy telegraphs</p>
          <p><strong>F</strong> weapon special</p>
          <p><strong>E</strong> pick up loot</p>
          <p><strong>I</strong> inventory and equipment</p>
          <p><strong>Esc</strong> pause and menu</p>
        </section>
      </div>
      <div class="pause-overlay screen-hidden">
        <div class="pause-panel">
          <p class="pause-kicker">Paused</p>
          <h2>World Suspended</h2>
          <p class="pause-copy">The world continues while paused.</p>
          <div class="pause-tabs">
            <button class="menu-button pause-tab pause-tab-menu">Menu</button>
            <button class="menu-button pause-tab pause-tab-controls">Controls</button>
          </div>
          <div class="pause-view pause-view-menu">
            <div class="pause-actions">
              <button class="connect-button pause-resume">Resume</button>
              <button class="menu-button pause-quit">Quit To Title</button>
            </div>
          </div>
          <div class="pause-view pause-view-controls screen-hidden">
            <div class="pause-setting">
              <div>
                <strong>Invert Camera X</strong>
                <p>Reverse horizontal camera drag.</p>
              </div>
              <label class="toggle-switch">
                <input class="toggle-input invert-camera-x" type="checkbox" />
                <span class="toggle-slider"></span>
              </label>
            </div>
            <div class="pause-setting">
              <div>
                <strong>Invert Camera Y</strong>
                <p>Reverse vertical camera drag.</p>
              </div>
              <label class="toggle-switch">
                <input class="toggle-input invert-camera-y" type="checkbox" />
                <span class="toggle-slider"></span>
              </label>
            </div>
          </div>
        </div>
      </div>
      <div class="inventory-overlay screen-hidden">
        <div class="inventory-window">
          <div class="inventory-window__header">
            <div>
              <h2>Inventory and Equipment</h2>
              <p>Equip gear from the backpack. Click equipped slots to swap to another item in that slot.</p>
            </div>
            <button class="menu-button inventory-close">Close</button>
          </div>
          <div class="inventory-window__body">
            <section class="panel equipment-panel"></section>
            <section class="panel backpack-panel"></section>
            <section class="panel tooltip-panel">
              <h2>Inspect</h2>
              <pre class="tooltip">Hover an equipped slot or backpack item to inspect its rolls and synergies.</pre>
            </section>
          </div>
        </div>
        <div class="inventory-context-menu screen-hidden"></div>
      </div>
    </div>
  `;
  return {
    root,
    viewport: root.querySelector<HTMLDivElement>(".viewport")!,
    gameCursor: root.querySelector<HTMLDivElement>(".game-cursor")!,
    gameCursorLabel: root.querySelector<HTMLSpanElement>(".game-cursor__label")!,
    hud: root.querySelector<HTMLDivElement>(".hud")!,
    combatHud: root.querySelector<HTMLDivElement>(".combat-hud")!,
    minimap: root.querySelector<HTMLDivElement>(".minimap")!,
    mapSummary: root.querySelector<HTMLDivElement>(".map-summary")!,
    eventFeed: root.querySelector<HTMLDivElement>(".event-feed")!,
    inventoryOverlay: root.querySelector<HTMLDivElement>(".inventory-overlay")!,
    inventoryContextMenu: root.querySelector<HTMLDivElement>(".inventory-context-menu")!,
    equipmentPanel: root.querySelector<HTMLDivElement>(".equipment-panel")!,
    backpackPanel: root.querySelector<HTMLDivElement>(".backpack-panel")!,
    tooltip: root.querySelector<HTMLPreElement>(".tooltip")!,
    inventoryCloseButton: root.querySelector<HTMLButtonElement>(".inventory-close")!,
    titleOverlay: root.querySelector<HTMLDivElement>(".title-overlay")!,
    titleStatus: root.querySelector<HTMLParagraphElement>(".title-status")!,
    titleEnterButton: root.querySelector<HTMLButtonElement>(".title-enter")!,
    pauseOverlay: root.querySelector<HTMLDivElement>(".pause-overlay")!,
    pauseMenuTabButton: root.querySelector<HTMLButtonElement>(".pause-tab-menu")!,
    pauseControlsTabButton: root.querySelector<HTMLButtonElement>(".pause-tab-controls")!,
    pauseMenuView: root.querySelector<HTMLDivElement>(".pause-view-menu")!,
    pauseControlsView: root.querySelector<HTMLDivElement>(".pause-view-controls")!,
    pauseResumeButton: root.querySelector<HTMLButtonElement>(".pause-resume")!,
    pauseQuitButton: root.querySelector<HTMLButtonElement>(".pause-quit")!,
    invertCameraXToggle: root.querySelector<HTMLInputElement>(".invert-camera-x")!,
    invertCameraYToggle: root.querySelector<HTMLInputElement>(".invert-camera-y")!,
  };
}

export function renderGameCursor(
  refs: DomRefs,
  cursor: { x: number; y: number; visible: boolean; dragging: boolean },
): void {
  refs.gameCursor.style.transform = `translate(${cursor.x}px, ${cursor.y}px)`;
  refs.gameCursor.classList.toggle("screen-hidden", !cursor.visible);
  refs.gameCursor.classList.toggle("game-cursor--dragging", cursor.dragging);
  refs.gameCursorLabel.textContent = cursor.dragging ? "CAM" : "WORLD";
  refs.root.classList.toggle("game-cursor-active", cursor.visible);
}

export function renderShellState(refs: DomRefs, uiState: UiState): void {
  const titleVisible = uiState.screen === "title" || uiState.screen === "connecting";
  const hudVisible = uiState.screen === "playing" || uiState.screen === "paused";
  const pauseVisible = uiState.screen === "paused";
  const inventoryVisible = uiState.screen === "playing" && uiState.inventoryOpen;

  setScreenVisibility(refs.titleOverlay, titleVisible);
  setScreenVisibility(refs.hud, !hudVisible ? false : true);
  setScreenVisibility(refs.pauseOverlay, pauseVisible);
  setScreenVisibility(refs.inventoryOverlay, inventoryVisible);

  refs.hud.classList.toggle("hud--hidden", !hudVisible);
  refs.titleEnterButton.disabled = uiState.screen === "connecting";
  refs.titleEnterButton.textContent = uiState.screen === "connecting" ? "Entering..." : "Enter World";
  refs.titleStatus.textContent = uiState.titleStatus;
  refs.pauseMenuTabButton.classList.toggle("pause-tab--active", uiState.pauseTab === "menu");
  refs.pauseControlsTabButton.classList.toggle("pause-tab--active", uiState.pauseTab === "controls");
  setScreenVisibility(refs.pauseMenuView, uiState.pauseTab === "menu");
  setScreenVisibility(refs.pauseControlsView, uiState.pauseTab === "controls");
  refs.invertCameraXToggle.checked = uiState.settings.invertCameraX;
  refs.invertCameraYToggle.checked = uiState.settings.invertCameraY;
}

export function renderHud(
  refs: DomRefs,
  room: RoomStateView | null,
  uiState: UiState,
  localPlayerId: string | null,
  currentTargetEnemyId: string | null,
): void {
  renderShellState(refs, uiState);
  if (!room) {
    refs.combatHud.innerHTML = `
      <div class="meter-cluster">
        <div class="meter-label-row"><span>Health</span><span>0 / 0</span></div>
        <div class="hud-meter hud-meter--health"><div class="hud-meter__fill" style="width:0%"></div></div>
        <div class="meter-label-row"><span>Special</span><span>0 / 0</span></div>
        <div class="hud-meter hud-meter--special"><div class="hud-meter__fill" style="width:0%"></div></div>
      </div>
    `;
    refs.minimap.innerHTML = `<div class="minimap__frame minimap__frame--empty"><span>No world map</span></div>`;
    refs.mapSummary.innerHTML = "<p>No active overworld session.</p>";
    refs.eventFeed.innerHTML = "<p>Events will appear here.</p>";
    return;
  }

  const localPlayer = room.players.find((entry) => entry.id === localPlayerId) ?? room.players[0];
  const nearbyLoot = localPlayer
    ? room.loot.filter((loot) => Math.hypot(loot.x - localPlayer.x, loot.z - localPlayer.z) <= loot.pickupRadius + 0.5)
    : [];
  const reactiveEnemies = room.enemies
    .filter((enemy) => enemy.reactionTags.length > 0)
    .slice(0, 3)
    .map((enemy) => `${enemy.name}: ${enemy.reactionTags.map((tag) => tag.tag).join(", ")}`);
  const targetEnemy = currentTargetEnemyId ? room.enemies.find((enemy) => enemy.id === currentTargetEnemyId) ?? null : null;
  const specialPips = localPlayer
    ? Array.from({ length: localPlayer.maxCharge }, (_, index) => {
        const filled = index < Math.floor(localPlayer.charge);
        return `<span class="special-pip ${filled ? "special-pip--filled" : ""}"></span>`;
      }).join("")
    : "";

  refs.minimap.innerHTML = buildMinimapMarkup(room, localPlayerId, currentTargetEnemyId);
  refs.mapSummary.innerHTML = `
    <p class="room-line">${room.mapLabel}</p>
    <p class="objective-line"><strong>${room.areaName}</strong> / Threat ${room.threatBand}</p>
    <p>${room.objective}</p>
    <p>${room.enemies.length} goblins active / ${room.loot.length} drops in world</p>
    <p>Intensity <strong>${Math.round(room.encounterIntensity * 100)}%</strong>${room.bossPhase > 1 ? ` / Boss Phase ${room.bossPhase}` : ""}</p>
    ${nearbyLoot.length > 0 ? `<p class="pickup-line">Press <strong>E</strong> for ${nearbyLoot.map((loot) => loot.itemName).join(" or ")}.</p>` : ""}
  `;

  refs.combatHud.innerHTML = localPlayer
    ? `
      <div class="meter-cluster">
        <div class="meter-label-row">
          <span class="meter-name">Health</span>
          <span class="meter-value">${Math.round(localPlayer.hp)} / ${Math.round(localPlayer.maxHp)}</span>
        </div>
        <div class="hud-meter hud-meter--health">
          <div class="hud-meter__fill" style="width:${Math.max(0, Math.min(100, (localPlayer.hp / Math.max(1, localPlayer.maxHp)) * 100))}%"></div>
        </div>
        <div class="meter-label-row meter-label-row--special">
          <span class="meter-name">${localPlayer.specialName || "Special"}</span>
          <span class="meter-value">${localPlayer.charge.toFixed(1)} / ${localPlayer.maxCharge}</span>
        </div>
        <div class="hud-meter hud-meter--special ${localPlayer.charge >= 1 ? "hud-meter--ready" : ""}">
          <div class="hud-meter__fill" style="width:${Math.max(0, Math.min(100, (localPlayer.charge / Math.max(1, localPlayer.maxCharge)) * 100))}%"></div>
        </div>
        <div class="special-meter__pips">${specialPips}</div>
      </div>
      <div class="combat-meta">
        <p><strong>${localPlayer.name}</strong> / lvl ${localPlayer.level} / ${localPlayer.weaponName}</p>
        <p>Shield ${Math.round(localPlayer.shield)} / cooldown ${localPlayer.specialCooldown.toFixed(1)}s</p>
        <p>${targetEnemy ? `Target ${targetEnemy.name} / ${Math.round(targetEnemy.hp)} hp` : "No target selected / Click enemy or press Tab"}</p>
        ${reactiveEnemies.length > 0 ? `<p class="reaction-line">Active reactions: ${reactiveEnemies.join(" | ")}</p>` : "<p class=\"reaction-line\">No reaction tags are currently primed.</p>"}
      </div>
      <div class="party-list">
        ${room.players
          .map(
            (player) => `
              <div class="player-line ${player.id === localPlayerId ? "player-line--local" : ""}">
                <strong>${player.name}</strong>
                <span>${Math.round(player.hp)} / ${Math.round(player.maxHp)} hp</span>
                <span>${player.weaponFamily || "unarmed"} / ${player.specialName || "none"}</span>
              </div>`,
          )
          .join("")}
      </div>
    `
    : `
      <div class="meter-cluster">
        <div class="meter-label-row"><span>Health</span><span>0 / 0</span></div>
        <div class="hud-meter hud-meter--health"><div class="hud-meter__fill" style="width:0%"></div></div>
        <div class="meter-label-row"><span>Special</span><span>0 / 0</span></div>
        <div class="hud-meter hud-meter--special"><div class="hud-meter__fill" style="width:0%"></div></div>
      </div>
      <div class="combat-meta"><p>Waiting for local player state.</p></div>
    `;

  refs.eventFeed.innerHTML =
    room.events.length > 0 ? room.events.map((event) => `<p>${event.text}</p>`).join("") : "<p>No recent events.</p>";
}

export function renderInventory(
  refs: DomRefs,
  profile: SaveProfile | null,
  open: boolean,
  hoveredItem: GeneratedItemInstance | null,
  contextMenu: InventoryContextMenuState | null,
  onEquipItem: (item: GeneratedItemInstance) => void,
  onUnequipSlot: (slot: ItemSlotType) => void,
  onHoverItem: (item: GeneratedItemInstance | null) => void,
  onOpenContextMenu: (item: GeneratedItemInstance, position: { x: number; y: number }) => void,
  onContextAction: (action: "equip" | "drop", item: GeneratedItemInstance) => void,
  onClose: () => void,
): void {
  setScreenVisibility(refs.inventoryOverlay, open);
  setScreenVisibility(refs.inventoryContextMenu, false);
  refs.inventoryContextMenu.innerHTML = "";
  if (!profile) {
    refs.equipmentPanel.innerHTML = "<h2>Equipment</h2><p>Connect to load your profile.</p>";
    refs.backpackPanel.innerHTML = "<h2>Backpack</h2><p>No items available.</p>";
    return;
  }

  const loadout = materializeLoadout(profile);
  const inventoryById = new Map(profile.inventory.map((item) => [item.id, item]));
  const equippedById = new Set(Object.values(profile.equipped));
  const backpackItems = profile.inventory.filter((item) => !equippedById.has(item.id));
  const equipmentMarkup = slotOrder
    .map(({ slot, label }) => {
      const item = inventoryById.get(profile.equipped[slot]);
      if (!item) {
        return `
          <button
            type="button"
            class="equip-slot equip-slot--icon-only equip-slot--empty"
            data-slot="${slot}"
            title="${label} slot"
            aria-label="${label} slot"
          >
            <span class="item-icon item-icon--large item-icon--empty">${renderInventoryIcon(slot)}</span>
          </button>
        `;
      }
      return `
        <button
          type="button"
          class="equip-slot equip-slot--icon-only ${rarityClass(item.rarity)}"
          data-slot="${slot}"
          title="${item.name}"
          aria-label="${label}: ${item.name}"
        >
          <span class="item-icon item-icon--large">${renderInventoryIcon(slot, item.family)}</span>
        </button>
      `;
    })
    .join("");

  const visibleBackpackSlots = Math.max(BACKPACK_CAPACITY, backpackItems.length);
  const backpackMarkup = Array.from({ length: visibleBackpackSlots }, (_, index) => {
    const item = backpackItems[index];
    if (!item) {
      return `<div class="backpack-slot backpack-slot--icon-only backpack-slot--empty" aria-hidden="true"></div>`;
    }
    return `
      <button
        type="button"
        class="backpack-slot backpack-slot--icon-only ${rarityClass(item.rarity)}"
        data-backpack-index="${index}"
        title="${item.name}"
        aria-label="${item.name}"
      >
        <span class="item-icon item-icon--large">${renderInventoryIcon(item.slot, item.family)}</span>
      </button>
    `;
  }).join("");

  refs.equipmentPanel.innerHTML = `
    <h2>Equipment</h2>
    <div class="build-summary">
      <p><strong>Level:</strong> ${profile.level} / ${profile.xp} xp</p>
      <p><strong>Weapon:</strong> ${loadout.equipment.weapon.name}</p>
      <p><strong>Special:</strong> ${loadout.equipment.weapon.special?.name ?? "None"}</p>
      <p><strong>Stats:</strong> STR ${loadout.combatStats.primary[StatType.Strength].toFixed(1)} / INT ${loadout.combatStats.primary[StatType.Intelligence].toFixed(1)} / DEX ${loadout.combatStats.primary[StatType.Dexterity].toFixed(1)}</p>
    </div>
    <div class="equipment-grid">${equipmentMarkup}</div>
  `;

  refs.backpackPanel.innerHTML = `
    <h2>Backpack</h2>
    <p class="backpack-copy">${BACKPACK_CAPACITY} slots / ${backpackItems.length} used. Click an item to equip it.</p>
    <div class="backpack-grid">${backpackMarkup}</div>
  `;
  for (const slotButton of refs.equipmentPanel.querySelectorAll<HTMLButtonElement>(".equip-slot")) {
    slotButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const slot = slotButton.dataset.slot as ItemSlotType | undefined;
      if (slot) {
        onUnequipSlot(slot);
      }
    });
    slotButton.addEventListener("mouseenter", () => {
      const slot = slotButton.dataset.slot as ItemSlotType | undefined;
      onHoverItem(slot ? (inventoryById.get(profile.equipped[slot]) ?? null) : null);
    });
    slotButton.addEventListener("mouseleave", () => onHoverItem(null));
  }

  for (const backpackButton of refs.backpackPanel.querySelectorAll<HTMLButtonElement>(".backpack-slot[data-backpack-index]")) {
    backpackButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const index = Number(backpackButton.dataset.backpackIndex);
      const item = Number.isInteger(index) ? backpackItems[index] : undefined;
      if (item) {
        onEquipItem(item);
      }
    });
    backpackButton.addEventListener("mouseenter", () => {
      const index = Number(backpackButton.dataset.backpackIndex);
      onHoverItem(Number.isInteger(index) ? backpackItems[index] ?? null : null);
    });
    backpackButton.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const index = Number(backpackButton.dataset.backpackIndex);
      const item = Number.isInteger(index) ? backpackItems[index] : undefined;
      if (item) {
        onOpenContextMenu(item, { x: event.clientX, y: event.clientY });
      }
    });
    backpackButton.addEventListener("mouseleave", () => onHoverItem(null));
  }

  const activeContextMenu = contextMenu;
  const selectedItem = activeContextMenu ? inventoryById.get(activeContextMenu.itemId) ?? null : null;
  if (open && selectedItem && activeContextMenu) {
    refs.inventoryContextMenu.innerHTML = `
      <button type="button" class="inventory-context-menu__action" data-action="equip">Equip</button>
      <button type="button" class="inventory-context-menu__action inventory-context-menu__action--danger" data-action="drop">Drop</button>
    `;
    refs.inventoryContextMenu.style.left = `${Math.min(activeContextMenu.x, window.innerWidth - 144)}px`;
    refs.inventoryContextMenu.style.top = `${Math.min(activeContextMenu.y, window.innerHeight - 108)}px`;
    setScreenVisibility(refs.inventoryContextMenu, true);
    for (const actionButton of refs.inventoryContextMenu.querySelectorAll<HTMLButtonElement>(".inventory-context-menu__action")) {
      actionButton.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const action = actionButton.dataset.action;
        if (action === "equip" || action === "drop") {
          onContextAction(action, selectedItem);
        }
      });
    }
  }

  renderTooltip(refs, hoveredItem, profile);
}

export function renderTooltip(refs: DomRefs, item: GeneratedItemInstance | null, profile: SaveProfile | null): void {
  if (!item) {
    refs.tooltip.textContent = profile
      ? "Hover an equipped slot or backpack item to inspect its rolls and synergies."
      : "Hover an item to inspect its rolls.";
    return;
  }
  const compareItem = profile ? profile.inventory.find((entry) => entry.id === profile.equipped[item.slot]) : null;
  const compareLines = compareItem && compareItem.id !== item.id ? ["", `Compare: ${compareItem.name}`, ...compareItem.tooltip] : [];
  refs.tooltip.textContent = [...item.tooltip, ...compareLines].join("\n");
}
