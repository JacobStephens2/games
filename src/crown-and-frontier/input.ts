import { type OrderAudioKind } from "./audio";
import {
  resetCamera,
  screenToWorld,
  type ViewportCamera,
  type ViewportTransform,
  zoomCameraAt,
} from "./camera";
import { type MarqueeBox, type RenderOverlay } from "./render-overlay";
import {
  BUILDING_STATS,
  type BuildableKind,
  type Building,
  canRally,
  distanceBetween,
  findBuilding,
  MAX_QUEUE_LENGTH,
  type ResourceNode,
  type SkirmishState,
  type Unit,
  type UnitKind,
  UNIT_STATS,
  type Vec2,
} from "./rules";
import { applyCommand } from "./simulation";

const DRAG_THRESHOLD_PX = 6;
const UNIT_HIT_PADDING = 8;

const UNIT_HOTKEY_CODES = new Map<string, UnitKind>(
  Object.values(UNIT_STATS).map(stats => [`Key${stats.hotkey}`, stats.kind]),
);

const BUILD_HOTKEY_CODES = new Map<string, BuildableKind>(
  Object.values(BUILDING_STATS)
    .filter((stats): stats is typeof stats & { kind: BuildableKind; hotkey: "B" | "N" } => stats.hotkey !== undefined)
    .map(stats => [`Key${stats.hotkey}`, stats.kind]),
);

export type CursorMode = "normal" | "attackMove" | "move";

export interface InputController {
  readonly overlay: RenderOverlay;
  getStatusMessage(): string;
  getCursorMode(): CursorMode;
  setCursorMode(mode: CursorMode): void;
  triggerBuild(kind: BuildableKind): boolean;
  resetRally(): void;
  triggerQueue(kind: UnitKind): boolean;
  recallGroup(index: number): void;
  assignGroup(index: number): void;
  resetForNewRun(): void;
  pruneDeadUnits(): void;
  destroy(): void;
}

export function mountInput(
  canvas: HTMLCanvasElement,
  getState: () => SkirmishState | null,
  getViewport: () => ViewportTransform,
  camera: ViewportCamera,
  onUiChange: () => void,
  onOrder?: (kind: OrderAudioKind) => void,
): InputController {
  let selectedBuilding: Building | null = null;
  const selectedUnitIds = new Set<number>();
  const controlGroups: [Set<number>, Set<number>, Set<number>] = [new Set(), new Set(), new Set()];
  let marquee: MarqueeBox | null = null;
  let activePointerId: number | null = null;
  let dragOrigin: Vec2 | null = null;
  let hoverWorld: Vec2 | null = null;
  let cursorMode: CursorMode = "normal";
  let chaining = false;
  let statusMessage = "Click a building to set its rally point.";

  const overlay: RenderOverlay = {
    selectedUnitIds,
    get selectedBuilding() { return selectedBuilding; },
    controlGroups,
    get marquee() {
      return marquee;
    },
    get hoverWorld() {
      return hoverWorld;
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
    chaining = false;
    cursorMode = mode;
    canvas.dataset.cursorMode = mode;
    if (mode === "attackMove") setStatus("Attack-move · Shift-click to queue points.");
    else if (mode === "move") setStatus("Move · Shift-click to queue points.");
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

  function livingPlayerIdSet(state: SkirmishState): Set<number> {
    const living = new Set<number>();
    for (const unit of state.units) {
      if (unit.side === "player") living.add(unit.id);
    }
    return living;
  }

  function pruneSet(ids: Set<number>, living: ReadonlySet<number>): boolean {
    let changed = false;
    for (const id of ids) {
      if (!living.has(id)) {
        ids.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  function livingSelectedIds(state: SkirmishState): number[] {
    if (selectedUnitIds.size === 0) return [];
    pruneSet(selectedUnitIds, livingPlayerIdSet(state));
    return [...selectedUnitIds];
  }

  function assignVillagersOrRally(state: SkirmishState, ids: readonly number[], node: ResourceNode, append = false): boolean {
    const villagerIds = ids.filter(id => state.units.some(u => u.id === id && u.kind === "villager"));
    if (villagerIds.length > 0) {
      if (applyCommand(state, { type: "gather", side: "player", append, unitIds: villagerIds, nodeId: node.id })) {
        onOrder?.("gather");
        setStatus(`${append ? "Queued" : "Assigned"} ${villagerIds.length} ${villagerIds.length === 1 ? "Villager" : "Villagers"} to ${node.kind}.`);
        return true;
      }
    } else if (ids.length === 0 && applyCommand(state, { type: "setRallyNode", side: "player", nodeId: node.id })) {
      onOrder?.("gather");
      setStatus(`Keep rallied to ${node.kind} node.`);
      return true;
    }
    return false;
  }

  function selectBuilding(building: Building) {
    selectedUnitIds.clear();
    selectedBuilding = building;
    setCursorMode("normal");
    setStatus(building.kind === "keep" ? "Right-click land, food or gold to rally." : "Right-click to set the rally point.");
  }

  function rally(target: Vec2 | null) {
    const state = getState();
    if (!state || !selectedBuilding) return;
    const { id, kind } = selectedBuilding;
    const node = kind === "keep" && target ? pickNode(state, target) : undefined;
    const ok = node
      ? applyCommand(state, { type: "setRallyNode", side: "player", nodeId: node.id })
      : applyCommand(state, { type: "setRallyPoint", side: "player", buildingId: id, target });
    if (!ok) return;
    onOrder?.("rally");
    if (!target) setStatus("Rally reset. Right-click to move it.");
    else if (node) setStatus(`New Villagers will gather ${node.kind}.`);
    else setStatus("New units will move to the flag.");
  }

  function issueSmartOrder(world: Vec2, mode: "smart" | "attackMove" | "move", append = false) {
    const state = getState();
    if (!state) return;
    const ids = livingSelectedIds(state);

    const verb = append ? "queued" : "ordered";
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
        if (applyCommand(state, { type: "attackTarget", side: "player", append, unitIds: ids, targetId })) {
          onOrder?.("attack");
          setStatus(`Attack-move focus-fire ${verb} for ${ids.length} ${ids.length === 1 ? "unit" : "units"}.`);
        }
      } else if (applyCommand(state, { type: "attackMove", side: "player", append, unitIds: ids, target: world })) {
        onOrder?.("attack");
        setStatus(`Attack-move ${verb} for ${ids.length} ${ids.length === 1 ? "unit" : "units"}.`);
      }
      return;
    }

    if (mode === "smart" && (enemyUnit || enemyBuilding) && ids.length > 0) {
      const targetId = (enemyUnit ?? enemyBuilding)!.id;
      if (applyCommand(state, { type: "attackTarget", side: "player", append, unitIds: ids, targetId })) {
        onOrder?.("attack");
        setStatus(`Focus-fire ${verb} for ${ids.length} ${ids.length === 1 ? "unit" : "units"}.`);
      }
      return;
    }

    if (mode === "smart" && node) {
      const kindById = new Map(state.units.map(unit => [unit.id, unit.kind]));
      const villagerIds = ids.filter(id => kindById.get(id) === "villager");
      const combatIds = ids.filter(id => {
        const kind = kindById.get(id);
        return kind !== undefined && kind !== "villager";
      });
      if (villagerIds.length > 0 && combatIds.length > 0) {
        const gathered = applyCommand(state, { type: "gather", side: "player", append, unitIds: villagerIds, nodeId: node.id });
        const moved = applyCommand(state, { type: "move", side: "player", append, unitIds: combatIds, target: world });
        if (gathered && moved) {
          onOrder?.("gather");
          setStatus(`${append ? "Queued" : "Assigned"} ${villagerIds.length} ${villagerIds.length === 1 ? "Villager" : "Villagers"} to ${node.kind}. Move ${verb} for ${combatIds.length} ${combatIds.length === 1 ? "unit" : "units"}.`);
          return;
        }
        if (gathered) {
          onOrder?.("gather");
          setStatus(`${append ? "Queued" : "Assigned"} ${villagerIds.length} ${villagerIds.length === 1 ? "Villager" : "Villagers"} to ${node.kind}.`);
          return;
        }
        if (moved) {
          onOrder?.("move");
          setStatus(`Move ${verb} for ${combatIds.length} ${combatIds.length === 1 ? "unit" : "units"}.`);
          return;
        }
      } else if (assignVillagersOrRally(state, ids, node, append)) {
        return;
      }
    }

    if (ids.length > 0 && applyCommand(state, { type: "move", side: "player", append, unitIds: ids, target: world })) {
      onOrder?.("move");
      setStatus(`Move ${verb} for ${ids.length} ${ids.length === 1 ? "unit" : "units"}.`);
    }
  }

  function triggerBuild(kind: BuildableKind): boolean {
    const state = getState();
    if (!state) return false;
    const label = BUILDING_STATS[kind].label;
    const existing = findBuilding(state.buildings, "player", kind);
    if (existing && canRally(existing)) {
      selectBuilding(existing);
      return true;
    }
    const ok = applyCommand(state, { type: "build", side: "player", kind });
    if (ok) {
      onOrder?.("build");
      setStatus(`Constructing ${label}...`);
    } else {
      onOrder?.("error");
      setStatus(`Need more resources to build ${label}.`);
    }
    return ok;
  }

  function triggerQueue(kind: UnitKind): boolean {
    const state = getState();
    if (!state) return false;
    const stats = UNIT_STATS[kind];
    const ok = applyCommand(state, { type: "queue", side: "player", kind });
    if (ok) {
      onOrder?.("queue");
      setStatus(`Queued ${stats.label}.`);
    } else {
      onOrder?.("error");
      const building = findBuilding(state.buildings, "player", stats.trainedAt);
      if (!building || building.status !== "built") {
        const neededStats = BUILDING_STATS[stats.trainedAt];
        const hotkeyHint = neededStats.hotkey ? ` [${neededStats.hotkey}]` : "";
        setStatus(`Build ${neededStats.label}${hotkeyHint} first to train ${stats.label}.`);
      } else if (building.queue.length >= MAX_QUEUE_LENGTH) {
        setStatus(`${stats.label} queue is full.`);
      } else {
        setStatus(`Not enough resources for ${stats.label}.`);
      }
    }
    return ok;
  }

  function assignGroup(index: number) {
    const state = getState();
    if (!state) return;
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
    if (!state) return;
    const group = controlGroups[index];
    if (group.size > 0) pruneSet(group, livingPlayerIdSet(state));
    if (group.size === 0) {
      setStatus(`Group ${index + 1} is empty.`);
      return;
    }
    selectedBuilding = null;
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
    if (!state || state.result) return;
    const screen = localScreenPoint(event);
    const world = screenToWorld(getViewport(), screen);
    hoverWorld = world;

    if (event.button === 2 && selectedBuilding) {
      event.preventDefault();
      rally(world);
      return;
    }

    if (event.button === 2 || (event.button === 0 && cursorMode !== "normal")) {
      event.preventDefault();
      const mode = event.button === 2 && !event.shiftKey ? "normal" : cursorMode;
      if (event.shiftKey && mode !== "normal") chaining = true;
      else if (cursorMode !== "normal") setCursorMode("normal");
      issueSmartOrder(world, mode === "normal" ? "smart" : mode, event.shiftKey);
      return;
    }

    if (event.button !== 0) return;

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
    if (!state) return;
    const view = getViewport();
    if (box) {
      selectedBuilding = null;
      const endScreen = localScreenPoint(event);
      const a = screenToWorld(view, { x: box.startX, y: box.startY });
      const b = screenToWorld(view, endScreen);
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

    // Let a click near the building's center select it even when a worker is crossing it.
    const world = screenToWorld(view, localScreenPoint(event));
    const unit = pickUnit(state, world, "player");
    const building = pickBuilding(state, world, "player");
    if (!event.shiftKey && building && canRally(building)
      && (!unit || distanceBetween(building, world) <= building.radius * 0.7)) {
      selectBuilding(building);
      return;
    }
    if (unit) {
      selectedBuilding = null;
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

    // After a plain A-click, Shift-clicking ground continues the squad's attack-move.
    // Shift-click on a friendly unit and Shift-drag still edit the selection.
    if (event.shiftKey && selectedUnitIds.size > 0) {
      const attacking = state.units.some(u => selectedUnitIds.has(u.id)
        && (u.queuedOrders.at(-1) ?? u.order).type === "attackMove");
      issueSmartOrder(world, attacking ? "attackMove" : "smart", true);
      return;
    }

    const footprint = pickBuilding(state, world, "player", "footprint");
    if (footprint && BUILDING_STATS[footprint.kind].hotkey) {
      if (triggerBuild(footprint.kind as BuildableKind)) selectBuilding(footprint);
      return;
    }

    const node = pickNode(state, world);
    if (node && selectedBuilding) {
      rally(world);
      return;
    }
    if (node && assignVillagersOrRally(state, livingSelectedIds(state), node)) {
      return;
    }

    if (!event.shiftKey) {
      selectedBuilding = null;
      selectedUnitIds.clear();
      setStatus("Selection cleared.");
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
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    zoomCameraAt(camera, getViewport(), localScreenPoint(event), factor);
  }

  function onKeyDown(event: KeyboardEvent) {
    const state = getState();
    if (!state || state.result) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    // Never intercept macOS Command shortcuts (Cmd+1..9, Cmd+W, Cmd+R, Cmd+Q).
    if (event.metaKey) return;

    // Control groups 1-3: Shift+1..3 or Alt+1..3 assign; plain 1..3 recall. Ctrl+1..9 is left
    // to the browser, where it switches tabs on Windows and Linux.
    const groupIdx = event.code === "Digit1" ? 0 : event.code === "Digit2" ? 1 : event.code === "Digit3" ? 2 : -1;
    if (groupIdx !== -1 && !event.ctrlKey) {
      event.preventDefault();
      if (event.shiftKey || event.altKey) {
        assignGroup(groupIdx);
      } else {
        recallGroup(groupIdx);
      }
      return;
    }

    // Never intercept Ctrl+W, Ctrl+R, Alt+... browser shortcuts.
    if (event.ctrlKey || event.altKey) return;

    const unitKind = UNIT_HOTKEY_CODES.get(event.code);
    if (unitKind) {
      event.preventDefault();
      triggerQueue(unitKind);
      return;
    }

    const buildKind = BUILD_HOTKEY_CODES.get(event.code);
    if (buildKind) {
      event.preventDefault();
      triggerBuild(buildKind);
      return;
    }

    switch (event.code) {
      case "KeyA":
        event.preventDefault();
        setCursorMode(cursorMode === "attackMove" ? "normal" : "attackMove");
        break;
      case "KeyM":
        event.preventDefault();
        setCursorMode(cursorMode === "move" ? "normal" : "move");
        break;
      case "Digit0": {
        const view = getViewport();
        resetCamera(camera, view.width, view.height);
        break;
      }
      case "Escape":
        if (cursorMode !== "normal") setCursorMode("normal");
        else {
          selectedBuilding = null;
          selectedUnitIds.clear();
          setStatus("Selection cleared.");
        }
        break;
    }
  }

  function finishChain(event: Event) {
    if (chaining && (!(event instanceof KeyboardEvent) || event.key === "Shift")) setCursorMode("normal");
  }

  window.addEventListener("keyup", finishChain);
  window.addEventListener("blur", finishChain);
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
    getCursorMode: () => cursorMode,
    setCursorMode,
    triggerBuild,
    resetRally: () => rally(null),
    triggerQueue,
    recallGroup,
    assignGroup,
    resetForNewRun() {
      selectedBuilding = null;
      selectedUnitIds.clear();
      for (const group of controlGroups) group.clear();
      marquee = null;
      activePointerId = null;
      dragOrigin = null;
      cursorMode = "normal";
      chaining = false;
      canvas.dataset.cursorMode = "normal";
      statusMessage = "Click a building to set its rally point.";
    },
    pruneDeadUnits() {
      const state = getState();
      if (!state) return;
      if (selectedBuilding && !canRally(selectedBuilding)) {
        selectedBuilding = null;
        setStatus("Building lost.");
      }
      if (selectedUnitIds.size === 0 && controlGroups.every(group => group.size === 0)) return;
      const living = livingPlayerIdSet(state);
      let changed = pruneSet(selectedUnitIds, living);
      for (const group of controlGroups) {
        if (pruneSet(group, living)) changed = true;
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
      window.removeEventListener("keyup", finishChain);
      window.removeEventListener("blur", finishChain);
    },
  };
}
