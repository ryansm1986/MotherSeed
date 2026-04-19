export type InputSnapshot = {
  moveX: number;
  moveZ: number;
  dodge: boolean;
  jump: boolean;
  interact: boolean;
  castSpecial: boolean;
};

export class InputController {
  private readonly pressed = new Set<string>();
  private dodgePressed = false;
  private jumpPressed = false;
  private interactPressed = false;
  private castPressed = false;
  private inventoryTogglePressed = false;
  private pauseTogglePressed = false;
  private targetCyclePressed = false;

  public constructor() {
    window.addEventListener("keydown", (event) => {
      this.pressed.add(event.code);
      if (event.code === "Space") {
        this.jumpPressed = true;
        event.preventDefault();
      }
      if (event.code === "ControlLeft" || event.code === "ControlRight") {
        this.dodgePressed = true;
        event.preventDefault();
      }
      if (event.code === "KeyE") {
        this.interactPressed = true;
      }
      if (event.code === "KeyF") {
        this.castPressed = true;
      }
      if (event.code === "KeyI") {
        this.inventoryTogglePressed = true;
        event.preventDefault();
      }
      if (event.code === "Escape") {
        this.pauseTogglePressed = true;
        event.preventDefault();
      }
      if (event.code === "Tab") {
        this.targetCyclePressed = true;
        event.preventDefault();
      }
    });
    window.addEventListener("keyup", (event) => {
      this.pressed.delete(event.code);
    });
  }

  public consumeInventoryToggle(): boolean {
    const value = this.inventoryTogglePressed;
    this.inventoryTogglePressed = false;
    return value;
  }

  public consumePauseToggle(): boolean {
    const value = this.pauseTogglePressed;
    this.pauseTogglePressed = false;
    return value;
  }

  public consumeTargetCycle(): boolean {
    const value = this.targetCyclePressed;
    this.targetCyclePressed = false;
    return value;
  }

  public sample(gameplayEnabled: boolean): InputSnapshot {
    if (!gameplayEnabled) {
      this.dodgePressed = false;
      this.jumpPressed = false;
      this.interactPressed = false;
      this.castPressed = false;
      return {
        moveX: 0,
        moveZ: 0,
        dodge: false,
        jump: false,
        interact: false,
        castSpecial: false,
      };
    }
    const moveX = (this.pressed.has("KeyD") ? 1 : 0) - (this.pressed.has("KeyA") ? 1 : 0);
    const moveZ = (this.pressed.has("KeyS") ? 1 : 0) - (this.pressed.has("KeyW") ? 1 : 0);
    const snapshot: InputSnapshot = {
      moveX,
      moveZ,
      dodge: this.dodgePressed,
      jump: this.jumpPressed,
      interact: this.interactPressed,
      castSpecial: this.castPressed,
    };
    this.dodgePressed = false;
    this.jumpPressed = false;
    this.interactPressed = false;
    this.castPressed = false;
    return snapshot;
  }
}
