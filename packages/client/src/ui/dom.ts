import { BACKPACK_CAPACITY, GeneratedItemInstance, ItemSlotType, materializeLoadout, overworldRegions, Rarity, SaveProfile, StatType, WeaponFamily } from "@motherseed/shared";
import { InventoryContextMenuState, InventoryFilter, InventorySelection, InventorySort, RoomStateView, UiState } from "../types";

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
  inventoryStatsPanel: HTMLDivElement;
  equipmentPanel: HTMLDivElement;
  backpackPanel: HTMLDivElement;
  backpackGrid: HTMLDivElement;
  backpackCount: HTMLSpanElement;
  backpackFilter: HTMLSelectElement;
  backpackSort: HTMLSelectElement;
  inspectPanel: HTMLDivElement;
  inspectTitle: HTMLHeadingElement;
  inspectSubtitle: HTMLSpanElement;
  inspectActions: HTMLDivElement;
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

export type InventoryHandlers = {
  /** Fired on click/right-click — may trigger a full re-render with selection highlight. */
  onSelect: (selection: InventorySelection | null) => void;
  /** Fired on mouseover — must NOT trigger a grid re-render; only updates the inspect panel. */
  onHover: (selection: InventorySelection | null) => void;
  onEquipItem: (item: GeneratedItemInstance) => void;
  onUnequipSlot: (slot: ItemSlotType) => void;
  onDropItem: (item: GeneratedItemInstance) => void;
  onOpenContextMenu: (selection: InventorySelection, position: { x: number; y: number }) => void;
  onCloseContextMenu: () => void;
  onChangeFilter: (filter: InventoryFilter) => void;
  onChangeSort: (sort: InventorySort) => void;
  onClose: () => void;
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
  element.inert = !visible;
  element.setAttribute("aria-hidden", visible ? "false" : "true");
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
          <p><strong>Space</strong> jump</p>
          <p><strong>Ctrl</strong> dodge enemy telegraphs</p>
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
          <header class="inventory-window__header">
            <div>
              <p class="inventory-window__kicker">Loadout</p>
              <h2>Inventory &amp; Equipment</h2>
              <p class="inventory-window__hint">
                <span><strong>Click</strong> equip</span>
                <span><strong>Right-click</strong> options</span>
                <span><strong>Del</strong> drop selected</span>
                <span><strong>Esc</strong> or <strong>I</strong> close</span>
              </p>
            </div>
            <button type="button" class="menu-button inventory-close">Close</button>
          </header>
          <div class="inventory-window__body">
            <section class="panel equipment-panel">
              <div class="panel-heading">
                <h3>Equipment</h3>
                <span class="panel-subtitle">Right-click a worn slot to unequip.</span>
              </div>
              <div class="paperdoll"></div>
              <div class="build-summary inventory-stats-panel"></div>
            </section>
            <section class="panel backpack-panel">
              <div class="panel-heading backpack-toolbar">
                <div>
                  <h3>Backpack <span class="backpack-count">0 / ${BACKPACK_CAPACITY}</span></h3>
                  <span class="panel-subtitle">Click to equip. Right-click for more.</span>
                </div>
                <div class="backpack-controls">
                  <label class="select-field">
                    <span>Filter</span>
                    <select class="backpack-filter">
                      <option value="all">All</option>
                      <option value="weapon">Weapons</option>
                      <option value="armor">Armor</option>
                      <option value="jewelry">Jewelry</option>
                    </select>
                  </label>
                  <label class="select-field">
                    <span>Sort</span>
                    <select class="backpack-sort">
                      <option value="recent">Recent</option>
                      <option value="rarity">Rarity</option>
                      <option value="slot">Slot</option>
                      <option value="name">Name</option>
                    </select>
                  </label>
                </div>
              </div>
              <div class="backpack-grid" role="grid" aria-label="Backpack"></div>
            </section>
            <section class="panel tooltip-panel inspect-panel">
              <div class="panel-heading">
                <h3 class="inspect-title">Inspect</h3>
                <span class="panel-subtitle inspect-subtitle">Select an item to see its rolls.</span>
              </div>
              <pre class="tooltip">Click a worn slot or a backpack item to inspect its rolls and synergies.</pre>
              <div class="inspect-actions"></div>
            </section>
          </div>
        </div>
        <div class="inventory-context-menu screen-hidden" role="menu"></div>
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
    inventoryStatsPanel: root.querySelector<HTMLDivElement>(".inventory-stats-panel")!,
    equipmentPanel: root.querySelector<HTMLDivElement>(".equipment-panel")!,
    backpackPanel: root.querySelector<HTMLDivElement>(".backpack-panel")!,
    backpackGrid: root.querySelector<HTMLDivElement>(".backpack-grid")!,
    backpackCount: root.querySelector<HTMLSpanElement>(".backpack-count")!,
    backpackFilter: root.querySelector<HTMLSelectElement>(".backpack-filter")!,
    backpackSort: root.querySelector<HTMLSelectElement>(".backpack-sort")!,
    inspectPanel: root.querySelector<HTMLDivElement>(".inspect-panel")!,
    inspectTitle: root.querySelector<HTMLHeadingElement>(".inspect-title")!,
    inspectSubtitle: root.querySelector<HTMLSpanElement>(".inspect-subtitle")!,
    inspectActions: root.querySelector<HTMLDivElement>(".inspect-actions")!,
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

type InventoryRenderState = {
  profile: SaveProfile | null;
  inventoryById: Map<string, GeneratedItemInstance>;
  backpackOrder: GeneratedItemInstance[];
};

const inventoryRenderState: InventoryRenderState = {
  profile: null,
  inventoryById: new Map(),
  backpackOrder: [],
};

const paperdollLayout: Array<{ slot: ItemSlotType; label: string; cell: string }> = [
  { slot: ItemSlotType.Helm, label: "Helm", cell: "helm" },
  { slot: ItemSlotType.Amulet, label: "Amulet", cell: "amulet" },
  { slot: ItemSlotType.Weapon, label: "Weapon", cell: "weapon" },
  { slot: ItemSlotType.Chest, label: "Chest", cell: "chest" },
  { slot: ItemSlotType.RingA, label: "Ring I", cell: "ring-a" },
  { slot: ItemSlotType.RingB, label: "Ring II", cell: "ring-b" },
  { slot: ItemSlotType.Boots, label: "Boots", cell: "boots" },
];

const slotFamily: Record<string, "weapon" | "armor" | "jewelry"> = {
  [ItemSlotType.Weapon]: "weapon",
  [ItemSlotType.Helm]: "armor",
  [ItemSlotType.Chest]: "armor",
  [ItemSlotType.Boots]: "armor",
  [ItemSlotType.RingA]: "jewelry",
  [ItemSlotType.RingB]: "jewelry",
  [ItemSlotType.Amulet]: "jewelry",
};

const rarityWeight: Record<string, number> = {
  [Rarity.Epic]: 4,
  [Rarity.Rare]: 3,
  [Rarity.Magic]: 2,
  [Rarity.Common]: 1,
};

function slotFamilyOf(slot: ItemSlotType): "weapon" | "armor" | "jewelry" {
  return slotFamily[slot] ?? "armor";
}

function isInteractiveInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || target.isContentEditable;
}

function sortBackpack(items: GeneratedItemInstance[], sort: InventorySort): GeneratedItemInstance[] {
  const ordered = [...items];
  switch (sort) {
    case "rarity":
      ordered.sort((left, right) => {
        const weightDelta = (rarityWeight[right.rarity] ?? 0) - (rarityWeight[left.rarity] ?? 0);
        if (weightDelta !== 0) return weightDelta;
        return left.name.localeCompare(right.name);
      });
      break;
    case "slot":
      ordered.sort((left, right) => {
        if (left.slot !== right.slot) return left.slot.localeCompare(right.slot);
        return (rarityWeight[right.rarity] ?? 0) - (rarityWeight[left.rarity] ?? 0);
      });
      break;
    case "name":
      ordered.sort((left, right) => left.name.localeCompare(right.name));
      break;
    case "recent":
    default:
      // Preserve insertion order from profile.inventory
      break;
  }
  return ordered;
}

function filterBackpack(items: GeneratedItemInstance[], filter: InventoryFilter): GeneratedItemInstance[] {
  if (filter === "all") return items;
  return items.filter((item) => slotFamilyOf(item.slot) === filter);
}

function resolveSelectionItem(selection: InventorySelection | null): GeneratedItemInstance | null {
  if (!selection) return null;
  const profile = inventoryRenderState.profile;
  if (!profile) return null;
  if (selection.kind === "backpack") {
    return inventoryRenderState.inventoryById.get(selection.itemId) ?? null;
  }
  const equippedId = profile.equipped[selection.slot];
  return equippedId ? inventoryRenderState.inventoryById.get(equippedId) ?? null : null;
}

function clampMenuPosition(x: number, y: number): { x: number; y: number } {
  const menuWidth = 168;
  const menuHeight = 168;
  return {
    x: Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8)),
    y: Math.max(8, Math.min(y, window.innerHeight - menuHeight - 8)),
  };
}

export function attachInventoryHandlers(refs: DomRefs, handlers: InventoryHandlers): void {
  const resolveSelectionFromElement = (element: HTMLElement | null): InventorySelection | null => {
    if (!element) return null;
    const backpackButton = element.closest<HTMLElement>("[data-backpack-item-id]");
    if (backpackButton) {
      return { kind: "backpack", itemId: backpackButton.dataset.backpackItemId! };
    }
    const slotButton = element.closest<HTMLElement>("[data-equipment-slot]");
    if (slotButton) {
      return { kind: "equipment", slot: slotButton.dataset.equipmentSlot as ItemSlotType };
    }
    return null;
  };

  // Click on backpack item → equip, on equipment slot → unequip.
  refs.inventoryOverlay.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    // Context menu actions
    const actionButton = target.closest<HTMLElement>("[data-context-action]");
    if (actionButton) {
      event.preventDefault();
      event.stopPropagation();
      const action = actionButton.dataset.contextAction;
      const selectionEl = actionButton.closest<HTMLElement>("[data-selection-kind]");
      const kind = selectionEl?.dataset.selectionKind;
      const payload = selectionEl?.dataset.selectionPayload;
      if (!action || !kind || !payload) return;
      let selection: InventorySelection | null = null;
      if (kind === "backpack") {
        selection = { kind: "backpack", itemId: payload };
      } else if (kind === "equipment") {
        selection = { kind: "equipment", slot: payload as ItemSlotType };
      }
      if (!selection) return;
      const resolved = resolveSelectionItem(selection);
      if (action === "equip" && resolved) {
        handlers.onEquipItem(resolved);
      } else if (action === "drop" && resolved) {
        handlers.onDropItem(resolved);
      } else if (action === "unequip" && selection.kind === "equipment") {
        handlers.onUnequipSlot(selection.slot);
      }
      handlers.onCloseContextMenu();
      return;
    }

    // Inspect panel action buttons
    const inspectAction = target.closest<HTMLElement>("[data-inspect-action]");
    if (inspectAction) {
      event.preventDefault();
      event.stopPropagation();
      const action = inspectAction.dataset.inspectAction;
      const kind = inspectAction.dataset.selectionKind;
      const payload = inspectAction.dataset.selectionPayload;
      if (!action || !kind || !payload) return;
      if (kind === "backpack") {
        const item = inventoryRenderState.inventoryById.get(payload);
        if (!item) return;
        if (action === "equip") handlers.onEquipItem(item);
        else if (action === "drop") handlers.onDropItem(item);
      } else if (kind === "equipment" && action === "unequip") {
        handlers.onUnequipSlot(payload as ItemSlotType);
      }
      return;
    }

    // Close button
    if (target.closest(".inventory-close")) {
      event.preventDefault();
      handlers.onClose();
      return;
    }

    // Backpack / equipment slots
    const selection = resolveSelectionFromElement(target);
    if (selection) {
      event.preventDefault();
      event.stopPropagation();
      handlers.onSelect(selection);
      if (selection.kind === "backpack") {
        const item = resolveSelectionItem(selection);
        if (item) handlers.onEquipItem(item);
      } else {
        handlers.onUnequipSlot(selection.slot);
      }
      return;
    }

    // Click on empty overlay area → close context menu but keep window open.
    if (!target.closest(".inventory-context-menu")) {
      handlers.onCloseContextMenu();
    }
  });

  refs.inventoryOverlay.addEventListener("contextmenu", (event) => {
    const target = event.target as HTMLElement | null;
    event.preventDefault();
    if (!target) return;
    const selection = resolveSelectionFromElement(target);
    if (!selection) {
      handlers.onCloseContextMenu();
      return;
    }
    handlers.onSelect(selection);
    handlers.onOpenContextMenu(selection, { x: event.clientX, y: event.clientY });
  });

  // Hover — only updates the inspect/tooltip panel; must NOT call onSelect because
  // that triggers handleSelectInventory → renderUi → backpackGrid.innerHTML reset,
  // which destroys the DOM node between mousedown and mouseup and prevents click.
  refs.inventoryOverlay.addEventListener("mouseover", (event) => {
    const target = event.target as HTMLElement | null;
    handlers.onHover(resolveSelectionFromElement(target));
  });
  refs.inventoryOverlay.addEventListener("mouseleave", () => {
    handlers.onHover(null);
  });

  refs.backpackFilter.addEventListener("change", () => {
    handlers.onChangeFilter(refs.backpackFilter.value as InventoryFilter);
  });
  refs.backpackSort.addEventListener("change", () => {
    handlers.onChangeSort(refs.backpackSort.value as InventorySort);
  });

  // Keyboard shortcuts within the inventory window.
  refs.inventoryOverlay.addEventListener("keydown", (event) => {
    if (isInteractiveInput(event.target)) return;
    const key = event.key;
    if (key === "Escape") {
      // stopPropagation prevents the window-level InputController from also
      // seeing this keydown. Without it: DOM handler closes the inventory first
      // (inventoryOpen → false), then the InputController sees pauseToggled=true,
      // handlePauseToggle finds inventoryOpen=false, and opens the pause menu.
      event.preventDefault();
      event.stopPropagation();
      handlers.onCloseContextMenu();
      handlers.onClose();
    } else if (key === "Delete" || key === "Backspace") {
      event.preventDefault();
      event.stopPropagation();
      const selection = resolveSelectionFromElement(document.activeElement as HTMLElement | null);
      const active = selection ?? null;
      if (active?.kind === "backpack") {
        const item = resolveSelectionItem(active);
        if (item) handlers.onDropItem(item);
      }
    } else if (key === "Enter" || key === " ") {
      const selection = resolveSelectionFromElement(document.activeElement as HTMLElement | null);
      if (!selection) return;
      event.preventDefault();
      event.stopPropagation();
      if (selection.kind === "backpack") {
        const item = resolveSelectionItem(selection);
        if (item) handlers.onEquipItem(item);
      } else {
        handlers.onUnequipSlot(selection.slot);
      }
    }
  });
}

function paperdollMarkup(profile: SaveProfile, selection: InventorySelection | null): string {
  return paperdollLayout
    .map(({ slot, label, cell }) => {
      const equippedId = profile.equipped[slot];
      const item = equippedId ? inventoryRenderState.inventoryById.get(equippedId) : null;
      const selected =
        selection?.kind === "equipment" && selection.slot === slot ? " paperdoll__slot--selected" : "";
      if (!item) {
        return `
          <button
            type="button"
            class="paperdoll__slot paperdoll__slot--${cell} paperdoll__slot--empty${selected}"
            data-equipment-slot="${slot}"
            tabindex="0"
            title="${label} slot (empty)"
            aria-label="${label} slot, empty"
          >
            <span class="paperdoll__label">${label}</span>
            <span class="item-icon item-icon--large item-icon--empty">${renderInventoryIcon(slot)}</span>
            <span class="paperdoll__item-name">Empty</span>
          </button>
        `;
      }
      return `
        <button
          type="button"
          class="paperdoll__slot paperdoll__slot--${cell} ${rarityClass(item.rarity)}${selected}"
          data-equipment-slot="${slot}"
          tabindex="0"
          title="${label}: ${item.name}"
          aria-label="${label}: ${item.name}. Click to unequip."
        >
          <span class="paperdoll__label">${label}</span>
          <span class="item-icon item-icon--large">${renderInventoryIcon(slot, item.family)}</span>
          <span class="paperdoll__item-name">${item.name}</span>
        </button>
      `;
    })
    .join("");
}

function backpackMarkup(items: GeneratedItemInstance[], selection: InventorySelection | null): string {
  const visibleSlots = Math.max(BACKPACK_CAPACITY, items.length);
  return Array.from({ length: visibleSlots }, (_, index) => {
    const item = items[index];
    if (!item) {
      return `<div class="backpack-slot backpack-slot--icon-only backpack-slot--empty" aria-hidden="true"></div>`;
    }
    const selected = selection?.kind === "backpack" && selection.itemId === item.id ? " backpack-slot--selected" : "";
    return `
      <button
        type="button"
        class="backpack-slot backpack-slot--icon-only ${rarityClass(item.rarity)}${selected}"
        data-backpack-item-id="${item.id}"
        tabindex="0"
        title="${item.name}"
        aria-label="${item.name}. Click to equip, right-click for options."
      >
        <span class="item-icon item-icon--large">${renderInventoryIcon(item.slot, item.family)}</span>
        <span class="backpack-slot__rarity" aria-hidden="true"></span>
      </button>
    `;
  }).join("");
}

function statsMarkup(profile: SaveProfile): string {
  const loadout = materializeLoadout(profile);
  const primary = loadout.combatStats.primary;
  return `
    <div class="stats-row stats-row--identity">
      <div>
        <p class="stats-name">${loadout.equipment.weapon.name}</p>
        <p class="stats-sub">${loadout.equipment.weapon.family ?? "—"} · ${loadout.equipment.weapon.special?.name ?? "no special"}</p>
      </div>
      <div class="stats-level">
        <span>Lvl</span>
        <strong>${profile.level}</strong>
        <small>${profile.xp} xp</small>
      </div>
    </div>
    <dl class="stats-grid">
      <div><dt>Health</dt><dd>${Math.round(loadout.combatStats.maxHealth)}</dd></div>
      <div><dt>Armor</dt><dd>${Math.round(loadout.combatStats.armor)}</dd></div>
      <div><dt>Attack Rate</dt><dd>${loadout.combatStats.attackRate.toFixed(2)}/s</dd></div>
      <div><dt>Crit</dt><dd>${Math.round(loadout.combatStats.critChance * 100)}%</dd></div>
      <div><dt>Status</dt><dd>${Math.round(loadout.combatStats.statusChance * 100)}%</dd></div>
      <div><dt>Move</dt><dd>${loadout.combatStats.moveSpeed.toFixed(2)}</dd></div>
      <div><dt>STR</dt><dd>${primary[StatType.Strength].toFixed(1)}</dd></div>
      <div><dt>INT</dt><dd>${primary[StatType.Intelligence].toFixed(1)}</dd></div>
      <div><dt>DEX</dt><dd>${primary[StatType.Dexterity].toFixed(1)}</dd></div>
    </dl>
  `;
}

function renderContextMenu(refs: DomRefs, state: InventoryContextMenuState | null): void {
  if (!state) {
    setScreenVisibility(refs.inventoryContextMenu, false);
    refs.inventoryContextMenu.innerHTML = "";
    return;
  }
  const item = resolveSelectionItem(state.selection);
  const kind = state.selection.kind;
  let payload = "";
  let title = "Item";
  let sub = "";
  let actions = "";
  if (kind === "backpack") {
    if (!item) {
      setScreenVisibility(refs.inventoryContextMenu, false);
      return;
    }
    payload = state.selection.itemId;
    title = item.name;
    sub = `${item.slot.replace("_", " ")} · ${item.rarity}`;
    actions = `
      <button type="button" class="inventory-context-menu__action" data-context-action="equip">Equip</button>
      <button type="button" class="inventory-context-menu__action inventory-context-menu__action--danger" data-context-action="drop">Drop</button>
    `;
  } else {
    payload = state.selection.slot;
    title = item ? item.name : `${state.selection.slot.replace("_", " ")} slot`;
    sub = item ? `equipped · ${item.rarity}` : "empty";
    actions = item
      ? `<button type="button" class="inventory-context-menu__action" data-context-action="unequip">Unequip</button>`
      : `<p class="inventory-context-menu__empty">Nothing equipped.</p>`;
  }
  refs.inventoryContextMenu.innerHTML = `
    <div class="inventory-context-menu__card" data-selection-kind="${kind}" data-selection-payload="${payload}">
      <header class="inventory-context-menu__header">
        <strong>${title}</strong>
        <span>${sub}</span>
      </header>
      ${actions}
    </div>
  `;
  const clamped = clampMenuPosition(state.x, state.y);
  refs.inventoryContextMenu.style.left = `${clamped.x}px`;
  refs.inventoryContextMenu.style.top = `${clamped.y}px`;
  setScreenVisibility(refs.inventoryContextMenu, true);
}

function renderInspectPanel(refs: DomRefs, item: GeneratedItemInstance | null, profile: SaveProfile | null, selection: InventorySelection | null): void {
  if (!item) {
    refs.inspectTitle.textContent = "Inspect";
    refs.inspectSubtitle.textContent = profile ? "Select an item to see its rolls." : "Connect to load your profile.";
    refs.tooltip.textContent = profile
      ? "Click a worn slot or a backpack item to inspect its rolls and synergies."
      : "Hover an item to inspect its rolls.";
    refs.inspectActions.innerHTML = "";
    return;
  }
  refs.inspectTitle.textContent = item.name;
  refs.inspectSubtitle.textContent = `${item.slot.replace("_", " ")} · ${item.rarity}${item.family ? ` · ${item.family}` : ""}`;

  const compareItem = profile && selection?.kind === "backpack"
    ? profile.inventory.find((entry) => entry.id === profile.equipped[item.slot])
    : null;
  const compareLines =
    compareItem && compareItem.id !== item.id
      ? ["", `Compare to equipped · ${compareItem.name}`, ...compareItem.tooltip]
      : [];
  refs.tooltip.textContent = [...item.tooltip, ...compareLines].join("\n");

  if (selection?.kind === "backpack") {
    refs.inspectActions.innerHTML = `
      <button type="button" class="inspect-action" data-inspect-action="equip" data-selection-kind="backpack" data-selection-payload="${item.id}">Equip</button>
      <button type="button" class="inspect-action inspect-action--danger" data-inspect-action="drop" data-selection-kind="backpack" data-selection-payload="${item.id}">Drop</button>
    `;
  } else if (selection?.kind === "equipment") {
    refs.inspectActions.innerHTML = `
      <button type="button" class="inspect-action" data-inspect-action="unequip" data-selection-kind="equipment" data-selection-payload="${selection.slot}">Unequip</button>
    `;
  } else {
    refs.inspectActions.innerHTML = "";
  }
}

export function renderInventory(
  refs: DomRefs,
  profile: SaveProfile | null,
  open: boolean,
  selection: InventorySelection | null,
  contextMenu: InventoryContextMenuState | null,
  filter: InventoryFilter,
  sort: InventorySort,
): void {
  setScreenVisibility(refs.inventoryOverlay, open);
  if (!open) {
    setScreenVisibility(refs.inventoryContextMenu, false);
    refs.inventoryContextMenu.innerHTML = "";
  }

  inventoryRenderState.profile = profile;
  inventoryRenderState.inventoryById = new Map();
  inventoryRenderState.backpackOrder = [];

  const paperdollRoot = refs.equipmentPanel.querySelector<HTMLDivElement>(".paperdoll");
  if (!profile) {
    if (paperdollRoot) paperdollRoot.innerHTML = `<p class="panel-subtitle">Connect to load your profile.</p>`;
    refs.inventoryStatsPanel.innerHTML = "";
    refs.backpackGrid.innerHTML = `<p class="panel-subtitle">No items available.</p>`;
    refs.backpackCount.textContent = `0 / ${BACKPACK_CAPACITY}`;
    renderInspectPanel(refs, null, profile, null);
    renderContextMenu(refs, null);
    return;
  }

  inventoryRenderState.inventoryById = new Map(profile.inventory.map((entry) => [entry.id, entry]));
  const equippedIds = new Set(Object.values(profile.equipped));
  const rawBackpack = profile.inventory.filter((entry) => !equippedIds.has(entry.id));
  const filtered = filterBackpack(rawBackpack, filter);
  const sorted = sortBackpack(filtered, sort);
  inventoryRenderState.backpackOrder = sorted;

  if (paperdollRoot) {
    paperdollRoot.innerHTML = paperdollMarkup(profile, selection);
  }
  refs.inventoryStatsPanel.innerHTML = statsMarkup(profile);
  refs.backpackGrid.innerHTML = backpackMarkup(sorted, selection);
  refs.backpackCount.textContent = `${rawBackpack.length} / ${BACKPACK_CAPACITY}`;

  if (refs.backpackFilter.value !== filter) refs.backpackFilter.value = filter;
  if (refs.backpackSort.value !== sort) refs.backpackSort.value = sort;

  renderInspectPanel(refs, resolveSelectionItem(selection), profile, selection);
  if (open) {
    renderContextMenu(refs, contextMenu);
  }
}

export function renderTooltip(refs: DomRefs, selection: InventorySelection | null, profile: SaveProfile | null): void {
  inventoryRenderState.profile = profile;
  if (profile && inventoryRenderState.inventoryById.size === 0) {
    inventoryRenderState.inventoryById = new Map(profile.inventory.map((entry) => [entry.id, entry]));
  }
  renderInspectPanel(refs, resolveSelectionItem(selection), profile, selection);
}

/**
 * Update only the inspect/tooltip panel for the hovered selection.
 * Does NOT touch the backpack grid or equipment panel — safe to call from mouseover
 * without risking a grid rebuild that would break in-progress click events.
 */
export function renderHoverInspect(refs: DomRefs, hoverSelection: InventorySelection | null, profile: SaveProfile | null): void {
  if (profile) {
    inventoryRenderState.profile = profile;
    if (inventoryRenderState.inventoryById.size === 0) {
      inventoryRenderState.inventoryById = new Map(profile.inventory.map((entry) => [entry.id, entry]));
    }
  }
  renderInspectPanel(refs, resolveSelectionItem(hoverSelection), profile, hoverSelection);
}
