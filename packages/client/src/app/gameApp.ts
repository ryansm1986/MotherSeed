import { GeneratedItemInstance, ItemSlotType } from "@motherseed/shared";
import RAPIER from "@dimforge/rapier3d-compat";
import { ClientSession } from "../net/clientSession";
import { InputController } from "../player/controller";
import { WorldView } from "../scene/world";
import {
  AppScreen,
  ClientSettings,
  InventoryContextMenuState,
  InventoryFilter,
  InventorySelection,
  InventorySort,
  PauseTab,
  RoomStateView,
  UiState,
} from "../types";
import { attachInventoryHandlers, createShell, renderGameCursor, renderHud, renderHoverInspect, renderInventory, renderShellState, renderTooltip } from "../ui/dom";

export class GameApp {
  private readonly refs = createShell();
  private readonly input = new InputController();
  private world: WorldView | null = null;
  private session: ClientSession | null = null;
  private roomSnapshot: RoomStateView | null = null;
  private uiState: UiState = {
    screen: "title",
    profile: null,
    hoveredItem: null,
    connectionLabel: "Disconnected",
    titleStatus: "Press Enter World to begin.",
    pauseMessage: "The world continues while paused.",
    pauseTab: "menu",
    settings: this.loadSettings(),
    inventoryOpen: false,
    inventorySelection: null,
    inventoryContextMenu: null,
    inventoryFilter: "all",
    inventorySort: "recent",
  };
  private lastInputSentAt = 0;
  private rafId = 0;
  private rapierReady = false;
  private currentTargetEnemyId: string | null = null;
  private readonly profileId = window.localStorage.getItem("motherseed-profile-id") ?? crypto.randomUUID();

  public async boot(): Promise<void> {
    window.localStorage.setItem("motherseed-profile-id", this.profileId);
    this.refs.root.addEventListener("contextmenu", (event) => {
      event.preventDefault();
    });
    this.refs.titleEnterButton.addEventListener("click", () => {
      void this.enterWorld();
    });
    this.refs.pauseResumeButton.addEventListener("click", () => {
      this.resumeGame();
    });
    this.refs.pauseMenuTabButton.addEventListener("click", () => {
      this.setPauseTab("menu");
    });
    this.refs.pauseControlsTabButton.addEventListener("click", () => {
      this.setPauseTab("controls");
    });
    this.refs.pauseQuitButton.addEventListener("click", () => {
      void this.quitToTitle();
    });
    this.refs.invertCameraXToggle.addEventListener("change", () => {
      this.updateSettings({ invertCameraX: this.refs.invertCameraXToggle.checked });
    });
    this.refs.invertCameraYToggle.addEventListener("change", () => {
      this.updateSettings({ invertCameraY: this.refs.invertCameraYToggle.checked });
    });
    this.refs.inventoryCloseButton.addEventListener("click", () => {
      this.toggleInventory(false);
    });
    attachInventoryHandlers(this.refs, {
      onSelect: (selection) => this.handleSelectInventory(selection),
      onHover: (selection) => this.handleHoverInventory(selection),
      onEquipItem: (item) => this.handleEquipItem(item),
      onUnequipSlot: (slot) => this.handleUnequipSlot(slot),
      onDropItem: (item) => this.handleDropItem(item),
      onOpenContextMenu: (selection, position) => this.openInventoryContextMenu(selection, position),
      onCloseContextMenu: () => this.closeInventoryContextMenu(),
      onChangeFilter: (filter) => this.setInventoryFilter(filter),
      onChangeSort: (sort) => this.setInventorySort(sort),
      onClose: () => this.toggleInventory(false),
    });
    // Close any open context menu on window scroll/resize so it doesn't float away.
    window.addEventListener("resize", () => this.closeInventoryContextMenu());
    window.addEventListener("scroll", () => this.closeInventoryContextMenu(), true);
    this.renderUi();
    this.loop();
  }

  private loop = (): void => {
    this.rafId = window.requestAnimationFrame(this.loop);
    this.world?.setCameraInputEnabled(this.uiState.screen === "playing" && !this.uiState.inventoryOpen);
    this.world?.setCameraSettings(this.uiState.settings);
    this.world?.setSelectedTargetEnemyId(this.currentTargetEnemyId);
    renderGameCursor(this.refs, this.world?.getCursorState() ?? { x: 0, y: 0, visible: false, dragging: false });

    if (this.input.consumePauseToggle()) {
      this.handlePauseToggle();
    }

    if (this.input.consumeTargetCycle() && this.uiState.screen === "playing" && this.roomSnapshot) {
      this.currentTargetEnemyId = this.selectNextTarget(this.roomSnapshot, this.currentTargetEnemyId);
    }

    if (this.input.consumeInventoryToggle() && this.uiState.screen === "playing") {
      this.uiState.inventoryOpen = !this.uiState.inventoryOpen;
      if (!this.uiState.inventoryOpen) {
        this.uiState.inventoryContextMenu = null;
        this.uiState.inventorySelection = null;
      }
      this.renderUi();
    }

    if (this.uiState.screen === "connecting") {
      renderShellState(this.refs, this.uiState);
      return;
    }

    if (this.uiState.screen === "title") {
      renderShellState(this.refs, this.uiState);
      return;
    }

    this.roomSnapshot = this.session?.snapshot() ?? this.roomSnapshot;
    if (this.roomSnapshot) {
      const localPlayer = this.roomSnapshot.players.find((player) => player.id === this.session?.sessionId) ?? this.roomSnapshot.players[0];
      if (localPlayer) {
        this.session?.syncChunksAround(localPlayer.x, localPlayer.z);
      }
    }
    if (this.world && this.roomSnapshot) {
      this.world.update(this.roomSnapshot, this.session?.chunkSnapshot() ?? []);
      const clickedTarget = this.world.consumeTargetSelection();
      if (clickedTarget !== undefined) {
        this.currentTargetEnemyId = clickedTarget;
      }
    }
    if (this.roomSnapshot && this.currentTargetEnemyId && !this.roomSnapshot.enemies.some((enemy) => enemy.id === this.currentTargetEnemyId && enemy.hp > 0)) {
      this.currentTargetEnemyId = null;
    }

    if (this.uiState.screen === "playing") {
      this.flushInput(this.roomSnapshot);
    }

    this.renderHudOnly();
  };

  private async ensureWorldReady(): Promise<void> {
    if (!this.rapierReady) {
      await RAPIER.init();
      this.rapierReady = true;
    }
    if (!this.world) {
      this.world = new WorldView(this.refs.viewport);
    }
  }

  private async enterWorld(): Promise<void> {
    if (this.uiState.screen === "connecting" || this.session) {
      return;
    }
    this.uiState.screen = "connecting";
    this.uiState.titleStatus = "Forging a path into the wilds...";
    this.uiState.connectionLabel = "Connecting...";
    this.renderUi();
    try {
      await this.ensureWorldReady();
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      const serverUrl = `${protocol}://${window.location.hostname}:2567`;
      this.session = new ClientSession(serverUrl);
      await this.session.connect(this.profileId, `Seeker-${this.profileId.slice(0, 4)}`, (profile) => {
        this.uiState.profile = profile;
        this.renderUi();
      });
      this.uiState.connectionLabel = `Connected as ${this.profileId.slice(0, 8)}`;
      this.uiState.titleStatus = "Press Enter World to begin.";
      this.uiState.screen = "playing";
      if (this.session.sessionId) {
        this.world?.setLocalPlayerId(this.session.sessionId);
      }
    } catch (error) {
      console.error(error);
      this.session = null;
      this.uiState.connectionLabel = "Disconnected";
      this.uiState.titleStatus = "Connection failed. Is the server running?";
      this.uiState.screen = "title";
      this.currentTargetEnemyId = null;
      this.disposeWorld();
    }
    this.renderUi();
  }

  private handlePauseToggle(): void {
    if (this.uiState.screen === "title" || this.uiState.screen === "connecting") {
      return;
    }
    if (this.uiState.inventoryOpen) {
      this.uiState.inventoryOpen = false;
      this.uiState.inventoryContextMenu = null;
      this.uiState.inventorySelection = null;
      this.renderUi();
      return;
    }
    if (this.uiState.screen === "playing") {
      this.uiState.pauseTab = "menu";
      this.uiState.screen = "paused";
      this.renderUi();
      return;
    }
    if (this.uiState.screen === "paused") {
      this.resumeGame();
    }
  }

  private resumeGame(): void {
    if (this.uiState.screen !== "paused") {
      return;
    }
    this.uiState.pauseTab = "menu";
    this.uiState.screen = "playing";
    this.renderUi();
  }

  private async quitToTitle(): Promise<void> {
    this.uiState.screen = "title";
    this.uiState.inventoryOpen = false;
    this.uiState.inventoryContextMenu = null;
    this.uiState.inventorySelection = null;
    this.uiState.pauseTab = "menu";
    this.uiState.hoveredItem = null;
    this.currentTargetEnemyId = null;
    this.uiState.profile = null;
    this.uiState.connectionLabel = "Disconnected";
    this.uiState.titleStatus = "Press Enter World to begin.";
    this.roomSnapshot = null;
    const session = this.session;
    this.session = null;
    try {
      await session?.leave();
    } catch (error) {
      console.error(error);
    }
    this.disposeWorld();
    this.renderUi();
  }

  private disposeWorld(): void {
    this.world?.dispose();
    this.world = null;
    this.refs.viewport.innerHTML = "";
  }

  private flushInput(room: RoomStateView | null): void {
    if (!this.session?.sessionId) {
      return;
    }
    const now = performance.now();
    if (now - this.lastInputSentAt < 50) {
      return;
    }
    const rawSnapshot = this.input.sample(this.uiState.screen === "playing" && !this.uiState.inventoryOpen);
    const movement = this.world?.getMovementVector(rawSnapshot) ?? { x: rawSnapshot.moveX, z: rawSnapshot.moveZ };
    const snapshot = {
      ...rawSnapshot,
      moveX: movement.x,
      moveZ: movement.z,
    };
    const aim = room ? this.world?.getAimVector(room) ?? { x: 0, z: -1 } : { x: 0, z: -1 };
    this.session.sendInput(snapshot, aim, this.currentTargetEnemyId);
    if (snapshot.castSpecial) {
      this.session.castSpecial(aim, this.currentTargetEnemyId);
    }
    this.lastInputSentAt = now;
  }

  private renderUi(): void {
    renderHud(this.refs, this.roomSnapshot, this.uiState, this.session?.sessionId ?? null, this.currentTargetEnemyId);
    renderInventory(
      this.refs,
      this.uiState.profile,
      this.uiState.screen === "playing" && this.uiState.inventoryOpen,
      this.uiState.inventorySelection,
      this.uiState.inventoryContextMenu,
      this.uiState.inventoryFilter,
      this.uiState.inventorySort,
    );
    renderTooltip(this.refs, this.uiState.inventorySelection, this.uiState.profile);
  }

  private renderHudOnly(): void {
    renderHud(this.refs, this.roomSnapshot, this.uiState, this.session?.sessionId ?? null, this.currentTargetEnemyId);
  }

  private handleEquipItem(item: GeneratedItemInstance): void {
    if (this.uiState.screen !== "playing") {
      return;
    }
    this.session?.equipItem(item.id, item.slot as ItemSlotType);
    this.uiState.inventoryContextMenu = null;
    this.renderUi();
  }

  private handleUnequipSlot(slot: ItemSlotType): void {
    if (this.uiState.screen !== "playing") {
      return;
    }
    this.session?.unequipSlot(slot);
    this.uiState.inventoryContextMenu = null;
    this.renderUi();
  }

  private handleDropItem(item: GeneratedItemInstance): void {
    if (this.uiState.screen !== "playing") {
      return;
    }
    this.session?.dropItem(item.id);
    this.uiState.inventoryContextMenu = null;
    // Clear selection if we just dropped the selected item.
    if (this.uiState.inventorySelection?.kind === "backpack" && this.uiState.inventorySelection.itemId === item.id) {
      this.uiState.inventorySelection = null;
    }
    this.renderUi();
  }

  private handleSelectInventory(selection: InventorySelection | null): void {
    const previous = this.uiState.inventorySelection;
    if (this.selectionsEqual(previous, selection)) {
      return;
    }
    this.uiState.inventorySelection = selection;
    // Keep the context menu in sync with the current selection; close if selection changes away.
    if (this.uiState.inventoryContextMenu) {
      this.uiState.inventoryContextMenu = null;
    }
    this.renderUi();
  }

  /**
   * Hover handler — updates only the inspect/tooltip panel.
   * Must NOT call renderUi / touch the backpack grid innerHTML, because that would
   * destroy the DOM node between mousedown and mouseup and prevent click events.
   */
  private handleHoverInventory(selection: InventorySelection | null): void {
    renderHoverInspect(this.refs, selection, this.uiState.profile);
  }

  private selectionsEqual(a: InventorySelection | null, b: InventorySelection | null): boolean {
    if (!a && !b) return true;
    if (!a || !b) return false;
    if (a.kind !== b.kind) return false;
    if (a.kind === "backpack" && b.kind === "backpack") return a.itemId === b.itemId;
    if (a.kind === "equipment" && b.kind === "equipment") return a.slot === b.slot;
    return false;
  }

  private openInventoryContextMenu(selection: InventorySelection, position: { x: number; y: number }): void {
    this.uiState.inventorySelection = selection;
    this.uiState.inventoryContextMenu = {
      selection,
      x: position.x,
      y: position.y,
    };
    this.renderUi();
  }

  private closeInventoryContextMenu(): void {
    if (!this.uiState.inventoryContextMenu) {
      return;
    }
    this.uiState.inventoryContextMenu = null;
    this.renderUi();
  }

  private setInventoryFilter(filter: InventoryFilter): void {
    if (this.uiState.inventoryFilter === filter) return;
    this.uiState.inventoryFilter = filter;
    this.renderUi();
  }

  private setInventorySort(sort: InventorySort): void {
    if (this.uiState.inventorySort === sort) return;
    this.uiState.inventorySort = sort;
    this.renderUi();
  }

  private setPauseTab(tab: PauseTab): void {
    if (this.uiState.pauseTab === tab) {
      return;
    }
    this.uiState.pauseTab = tab;
    this.renderUi();
  }

  private updateSettings(next: Partial<ClientSettings>): void {
    this.uiState.settings = {
      ...this.uiState.settings,
      ...next,
    };
    window.localStorage.setItem("motherseed-client-settings", JSON.stringify(this.uiState.settings));
    this.world?.setCameraSettings(this.uiState.settings);
    this.renderUi();
  }

  private toggleInventory(open: boolean): void {
    if (this.uiState.screen !== "playing" || this.uiState.inventoryOpen === open) {
      return;
    }
    this.uiState.inventoryOpen = open;
    if (!open) {
      this.uiState.inventoryContextMenu = null;
      this.uiState.inventorySelection = null;
    }
    this.renderUi();
  }

  public dispose(): void {
    window.cancelAnimationFrame(this.rafId);
    void this.session?.leave();
    this.session = null;
    this.disposeWorld();
  }

  private loadSettings(): ClientSettings {
    const raw = window.localStorage.getItem("motherseed-client-settings");
    if (!raw) {
      return {
        invertCameraX: false,
        invertCameraY: false,
      };
    }
    try {
      const parsed = JSON.parse(raw) as Partial<ClientSettings>;
      return {
        invertCameraX: parsed.invertCameraX === true,
        invertCameraY: parsed.invertCameraY === true,
      };
    } catch {
      return {
        invertCameraX: false,
        invertCameraY: false,
      };
    }
  }

  private selectNextTarget(room: RoomStateView, currentTargetEnemyId: string | null): string | null {
    const localPlayer = room.players.find((player) => player.id === this.session?.sessionId) ?? room.players[0];
    if (!localPlayer) {
      return null;
    }
    const enemies = room.enemies
      .filter((enemy) => enemy.hp > 0)
      .sort((left, right) => {
        const leftDistance = Math.hypot(left.x - localPlayer.x, left.z - localPlayer.z);
        const rightDistance = Math.hypot(right.x - localPlayer.x, right.z - localPlayer.z);
        return leftDistance - rightDistance;
      });
    if (enemies.length === 0) {
      return null;
    }
    const currentIndex = enemies.findIndex((enemy) => enemy.id === currentTargetEnemyId);
    const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % enemies.length : 0;
    return enemies[nextIndex]?.id ?? null;
  }
}
