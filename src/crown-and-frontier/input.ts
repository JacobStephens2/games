import {
  clampCamera,
  type MarqueeBox,
  MAX_ZOOM,
  MIN_ZOOM,
  type RenderOverlay,
  screenToWorld,
  type ViewportCamera,
  type ViewportTransform,
} from "./renderer";
import {
  type BuildableKind,
  type Building,
  distanceBetween,
  type ResourceNode,
  type SkirmishState,
  type Unit,
  type UnitKind,
  UNIT_STATS,
  type Vec2,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "./rules";
import { applyCommand } from "./simulation";

const DRAG_THRESHOLD_PX = 6;
const UNIT_HIT_PADDING = 8;

export type CursorMode = "normal" | "attackMove" | "move";

export interface InputController {
  readonly overlay: RenderOverlay;
  getStatusMessage(): string;
  setCursorMode(mode: CursorMode): void;
  triggerBuild(kind: BuildableKind): boolean;
  triggerQueue(kind: UnitKind): boolean;
  recallGroup(index: number): void;
  assignGroup(index: number): void;
  resetForNewRun(): void;
  pruneDeadUnits(): void;
  destroy(): void;
}

export function mountInput(
  canvas: HTMLCanvasElement,
  getState: () => SkirmishState,
  getViewport: () => ViewportTransform,
  camera: ViewportCamera,
  onUiChange: () => void,
): InputController {
  const selectedUnitIds = new Set<number>();
  const controlGroups: [Set<number>, Set<number>, Set<number>] = [new Set(), new Set(), new Set()];
  let marquee: MarqueeBox | null = null;
  let activePointerId: number | null = null;
  let dragOrigin: Vec2 | null = null;
  let hoverWorld: Vec2 | null = null;
  let cursorMode: CursorMode = "normal";
  let statusMessage = "Drag to box-select, right-click to move, B/N to build, Q/W/E/R to train.";

  const overlay: RenderOverlay = {
    selectedUnitIds,
    controlGroups,
    get marquee() {
      return marquee;
    },
    get hoverWorld() {
      return hoverWorld;
    },
    get cursorMode() {
      return cursorMode;
    },
  };

  function setStatus(message: string) {
    statusMessage = message;
    onUiChange();
  }

  function setCursorMode(mode: CursorMode) {
    if (mode !== "normal" && selectedUnitIds.size === 0) {
      setStatus("Select units first.");
      return;
    }
    cursorMode = mode;
    canvas.dataset.cursorMode = mode;
    if (mode === "attackMove") setStatus("Attack-move: left-click target location.");
    else if (mode === "move") setStatus("Move: left-click destination.");
    else onUiChange();
  }

  function localScreenPoint(event: MouseEvent | PointerEvent | WheelEvent): Vec2 {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function pickUnit(state: SkirmishState, world: Vec2, side: "player" | "rival"): Unit | undefined {
    let best: Unit | undefined;
    let bestDist = Infinity;
    for (const unit of state.units) {
      if (unit.side !== side) continue;
      const dist = distanceBetween(unit, world);
      if (dist <= unit.radius + UNIT_HIT_PADDING && dist < bestDist) {
        bestDist = dist;
        best = unit;
      }
    }
    return best;
  }

  function pickBuilding(
    state: SkirmishState,
    world: Vec2,
    side: "player" | "rival",
    status?: Building["status"],
  ): Building | undefined {
    for (const building of state.buildings) {
      if (building.side !== side) continue;
      if (status && building.status !== status) continue;
      if (!status && building.status === "footprint") continue;
      if (distanceBetween(building, world) <= building.radius + 6) return building;
    }
    return undefined;
  }

  function pickNode(state: SkirmishState, world: Vec2): ResourceNode | undefined {
    for (const node of state.nodes) {
      if (node.amount <= 0) continue;
      if (distanceBetween(node, world) <= node.radius + 8) return node;
    }
    return undefined;
  }

  function livingSelectedIds(state: SkirmishState): number[] {
    const living = new Set(state.units.filter(u => u.side === "player").map(u => u.id));
    for (const id of [...selectedUnitIds]) {
      if (!living.has(id)) selectedUnitIds.delete(id);
    }
    return [...selectedUnitIds];
  }

  function issueSmartOrder(world: Vec2, mode: "smart" | "attackMove" | "move") {
    const state = getState();
    const ids = livingSelectedIds(state);

    const enemyUnit = pickUnit(state, world, "rival");
    const enemyBuilding = pickBuilding(state, world, "rival");
    const node = pickNode(state, world);

    if (mode === "attackMove") {
      if (ids.length === 0) {
        setStatus("Select units first to attack-move.");
        return;
      }
      if (enemyUnit || enemyBuilding) {
        const targetId = (enemyUnit ?? enemyBuilding)!.id;
        if (applyCommand(state, { type: "attackTarget", side: "player", unitIds: ids, targetId })) {
          setStatus(`Attack-move focus-fire ordered for ${ids.length} ${ids.length === 1 ? "unit" : "units"}.`);
        }
      } else if (applyCommand(state, { type: "attackMove", side: "player", unitIds: ids, target: world })) {
        setStatus(`Attack-move ordered for ${ids.length} ${ids.length === 1 ? "unit" : "units"}.`);
      }
      return;
    }

    if (mode === "smart" && (enemyUnit || enemyBuilding) && ids.length > 0) {
      const targetId = (enemyUnit ?? enemyBuilding)!.id;
      if (applyCommand(state, { type: "attackTarget", side: "player", unitIds: ids, targetId })) {
        setStatus(`Focus-fire ordered for ${ids.length} ${ids.length === 1 ? "unit" : "units"}.`);
      }
      return;
    }

    if (node) {
      const villagerIds = ids.filter(id => state.units.some(u => u.id === id && u.kind === "villager"));
      if (villagerIds.length > 0 && applyCommand(state, { type: "gather", side: "player", unitIds: villagerIds, nodeId: node.id })) {
        setStatus(`Assigned ${villagerIds.length} ${villagerIds.length === 1 ? "Villager" : "Villagers"} to ${node.kind}.`);
        return;
      }
      if (ids.length === 0 && applyCommand(state, { type: "setRallyNode", side: "player", nodeId: node.id })) {
        setStatus(`Keep rallied to ${node.kind} node.`);
        return;
      }
    }

    if (ids.length > 0 && applyCommand(state, { type: "move", side: "player", unitIds: ids, target: world })) {
      setStatus(`Move ordered for ${ids.length} ${ids.length === 1 ? "unit" : "units"}.`);
    }
  }

  function triggerBuild(kind: BuildableKind): boolean {
    const state = getState();
    const label = kind === "barracks" ? "Barracks" : "Range-Stable";
    const ok = applyCommand(state, { type: "build", side: "player", kind });
    if (ok) {
      setStatus(`Constructing ${label}...`);
    } else {
      const b = state.buildings.find(entry => entry.side === "player" && entry.kind === kind);
      if (b?.status === "built") setStatus(`${label} already stands.`);
      else if (b?.status === "building") setStatus(`${label} is already under construction.`);
      else setStatus(`Need more resources to build ${label}.`);
    }
    return ok;
  }

  function triggerQueue(kind: UnitKind): boolean {
    const state = getState();
    const stats = UNIT_STATS[kind];
    const ok = applyCommand(state, { type: "queue", side: "player", kind });
    if (ok) {
      setStatus(`Queued ${stats.label}.`);
    } else {
      const building = state.buildings.find(b => b.side === "player" && b.kind === stats.trainedAt);
      if (!building || building.status !== "built") {
        const needed = stats.trainedAt === "barracks" ? "Barracks [B]" : "Range-Stable [N]";
        setStatus(`Build ${needed} first to train ${stats.label}.`);
      } else if (building.queue.length >= 5) {
        setStatus(`${stats.label} queue is full.`);
      } else {
        setStatus(`Not enough resources for ${stats.label}.`);
      }
    }
    return ok;
  }

  function assignGroup(index: number) {
    const state = getState();
    const ids = livingSelectedIds(state);
    if (ids.length === 0) {
      setStatus(`Select units to assign Group ${index + 1}.`);
      return;
    }
    controlGroups[index] = new Set(ids);
    setStatus(`Group ${index + 1} assigned (${ids.length} ${ids.length === 1 ? "unit" : "units"}).`);
  }

  function recallGroup(index: number) {
    const state = getState();
    const living = new Set(state.units.filter(u => u.side === "player").map(u => u.id));
    const group = controlGroups[index];
    for (const id of [...group]) {
      if (!living.has(id)) group.delete(id);
    }
    if (group.size === 0) {
      setStatus(`Group ${index + 1} is empty.`);
      return;
    }
    selectedUnitIds.clear();
    for (const id of group) selectedUnitIds.add(id);
    setCursorMode("normal");
    setStatus(`Recalled Group ${index + 1} (${group.size} ${group.size === 1 ? "unit" : "units"}).`);
  }

  function onContextMenu(event: MouseEvent) {
    event.preventDefault();
  }

  function onPointerDown(event: PointerEvent) {
    const state = getState();
    if (state.result) return;
    const screen = localScreenPoint(event);
    const world = screenToWorld(getViewport(), screen);
    hoverWorld = world;

    // Right-click smart order (never requires Shift+Right-Click; contextmenu suppressed).
    if (event.button === 2) {
      event.preventDefault();
      if (cursorMode !== "normal") setCursorMode("normal");
      issueSmartOrder(world, "smart");
      return;
    }

    if (event.button !== 0) return;

    if (cursorMode === "attackMove") {
      setCursorMode("normal");
      issueSmartOrder(world, "attackMove");
      return;
    }

    if (cursorMode === "move") {
      setCursorMode("normal");
      issueSmartOrder(world, "move");
      return;
    }

    // Left-drag marquee box selection using setPointerCapture so dragging past the canvas edge never drops selection.
    activePointerId = event.pointerId;
    dragOrigin = screen;
    marquee = null;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events without an active browser pointer ID skip capture safely.
    }
  }

  function onPointerMove(event: PointerEvent) {
    const screen = localScreenPoint(event);
    hoverWorld = screenToWorld(getViewport(), screen);

    if (activePointerId !== event.pointerId || !dragOrigin) return;
    const dist = Math.hypot(screen.x - dragOrigin.x, screen.y - dragOrigin.y);
    if (marquee || dist >= DRAG_THRESHOLD_PX) {
      marquee = {
        startX: dragOrigin.x,
        startY: dragOrigin.y,
        endX: screen.x,
        endY: screen.y,
      };
    }
  }

  function finishPointerDrag(event: PointerEvent, cancelled: boolean) {
    if (activePointerId !== event.pointerId) return;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    const box = marquee;
    const origin = dragOrigin;
    activePointerId = null;
    dragOrigin = null;
    marquee = null;

    if (cancelled || !origin) return;

    const state = getState();
    const view = getViewport();
    if (box) {
      const a = screenToWorld(view, { x: box.startX, y: box.startY });
      const b = screenToWorld(view, { x: box.endX, y: box.endY });
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      const minY = Math.min(a.y, b.y);
      const maxY = Math.max(a.y, b.y);

      const caught = state.units.filter(
        u => u.side === "player" && u.x >= minX && u.x <= maxX && u.y >= minY && u.y <= maxY,
      );
      const combatCaught = caught.filter(u => u.kind !== "villager");
      const chosen = !event.shiftKey && combatCaught.length > 0 ? combatCaught : caught;

      if (!event.shiftKey) selectedUnitIds.clear();
      for (const unit of chosen) selectedUnitIds.add(unit.id);
      setStatus(selectedUnitIds.size > 0
        ? `Selected ${selectedUnitIds.size} ${selectedUnitIds.size === 1 ? "unit" : "units"}.`
        : "Selection cleared.");
      return;
    }

    // Plain left-click: unit select, footprint construct, or resource node click-assign.
    const world = screenToWorld(view, localScreenPoint(event));
    const unit = pickUnit(state, world, "player");
    if (unit) {
      if (event.shiftKey) {
        if (selectedUnitIds.has(unit.id)) selectedUnitIds.delete(unit.id);
        else selectedUnitIds.add(unit.id);
      } else {
        selectedUnitIds.clear();
        selectedUnitIds.add(unit.id);
      }
      setStatus(`Selected ${selectedUnitIds.size} ${selectedUnitIds.size === 1 ? "unit" : "units"}.`);
      return;
    }

    const footprint = pickBuilding(state, world, "player", "footprint");
    if (footprint && (footprint.kind === "barracks" || footprint.kind === "rangeStable")) {
      triggerBuild(footprint.kind);
      return;
    }

    const node = pickNode(state, world);
    if (node) {
      const villagerIds = livingSelectedIds(state).filter(
        id => state.units.some(u => u.id === id && u.kind === "villager"),
      );
      if (villagerIds.length > 0) {
        if (applyCommand(state, { type: "gather", side: "player", unitIds: villagerIds, nodeId: node.id })) {
          setStatus(`Reassigned ${villagerIds.length} ${villagerIds.length === 1 ? "Villager" : "Villagers"} to ${node.kind}.`);
        }
      } else if (applyCommand(state, { type: "setRallyNode", side: "player", nodeId: node.id })) {
        setStatus(`Keep auto-rallied to ${node.kind} node.`);
      }
      return;
    }

    if (!event.shiftKey) {
      selectedUnitIds.clear();
      onUiChange();
    }
  }

  function onPointerUp(event: PointerEvent) {
    finishPointerDrag(event, false);
  }

  function onPointerCancel(event: PointerEvent) {
    finishPointerDrag(event, true);
  }

  function onWheel(event: WheelEvent) {
    event.preventDefault();
    const view = getViewport();
    const screen = localScreenPoint(event);
    const before = screenToWorld(view, screen);

    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, camera.zoom * factor));
    if (Math.abs(nextZoom - camera.zoom) < 1e-4) return;
    camera.zoom = nextZoom;

    const baseScale = Math.min(view.width / WORLD_WIDTH, view.height / WORLD_HEIGHT);
    const nextScale = baseScale * camera.zoom;
    camera.centerX = before.x - (screen.x - view.width / 2) / nextScale;
    camera.centerY = before.y - (screen.y - view.height / 2) / nextScale;
    clampCamera(camera, view.width, view.height);
  }

  function onKeyDown(event: KeyboardEvent) {
    const state = getState();
    if (state.result) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    // Never intercept macOS Command shortcuts (Cmd+1..9, Cmd+W, Cmd+R, Cmd+Q).
    if (event.metaKey) return;

    // Control groups 1-3: Shift+1..3, Alt+1..3, or Ctrl+1..3 assign; plain 1..3 recall.
    const groupIdx = event.code === "Digit1" ? 0 : event.code === "Digit2" ? 1 : event.code === "Digit3" ? 2 : -1;
    if (groupIdx !== -1) {
      event.preventDefault();
      if (event.shiftKey || event.altKey || event.ctrlKey) {
        assignGroup(groupIdx);
      } else {
        recallGroup(groupIdx);
      }
      return;
    }

    // Never intercept Ctrl+W, Ctrl+R, Alt+... browser shortcuts.
    if (event.ctrlKey || event.altKey) return;

    switch (event.code) {
      case "KeyQ":
        event.preventDefault();
        triggerQueue("villager");
        break;
      case "KeyW":
        event.preventDefault();
        triggerQueue("spearman");
        break;
      case "KeyE":
        event.preventDefault();
        triggerQueue("archer");
        break;
      case "KeyR":
        event.preventDefault();
        triggerQueue("rider");
        break;
      case "KeyB":
        event.preventDefault();
        triggerBuild("barracks");
        break;
      case "KeyN":
        event.preventDefault();
        triggerBuild("rangeStable");
        break;
      case "KeyA":
        event.preventDefault();
        setCursorMode(cursorMode === "attackMove" ? "normal" : "attackMove");
        break;
      case "KeyM":
        event.preventDefault();
        setCursorMode(cursorMode === "move" ? "normal" : "move");
        break;
      case "Digit0":
        camera.zoom = MIN_ZOOM;
        clampCamera(camera, getViewport().width, getViewport().height);
        break;
      case "Escape":
        if (cursorMode !== "normal") setCursorMode("normal");
        else {
          selectedUnitIds.clear();
          onUiChange();
        }
        break;
    }
  }

  canvas.addEventListener("contextmenu", onContextMenu);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKeyDown);

  return {
    overlay,
    getStatusMessage: () => statusMessage,
    setCursorMode,
    triggerBuild,
    triggerQueue,
    recallGroup,
    assignGroup,
    resetForNewRun() {
      selectedUnitIds.clear();
      for (const group of controlGroups) group.clear();
      marquee = null;
      activePointerId = null;
      dragOrigin = null;
      cursorMode = "normal";
      canvas.dataset.cursorMode = "normal";
      statusMessage = "Drag to box-select, right-click to move, B/N to build, Q/W/E/R to train.";
    },
    pruneDeadUnits() {
      const state = getState();
      const living = new Set(state.units.filter(u => u.side === "player").map(u => u.id));
      let changed = false;
      for (const id of [...selectedUnitIds]) {
        if (!living.has(id)) {
          selectedUnitIds.delete(id);
          changed = true;
        }
      }
      for (const group of controlGroups) {
        for (const id of [...group]) {
          if (!living.has(id)) {
            group.delete(id);
            changed = true;
          }
        }
      }
      if (changed) onUiChange();
    },
    destroy() {
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
    },
  };
}
