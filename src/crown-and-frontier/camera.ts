import { type Vec2, WORLD_HEIGHT, WORLD_WIDTH } from "./rules";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 1.8;

export interface ViewportCamera {
  zoom: number;
  centerX: number;
  centerY: number;
}

export interface ViewportTransform {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function createCamera(): ViewportCamera {
  return {
    zoom: MIN_ZOOM,
    centerX: WORLD_WIDTH / 2,
    centerY: WORLD_HEIGHT / 2,
  };
}

function baseScaleFor(width: number, height: number): number {
  return Math.min(width / WORLD_WIDTH, height / WORLD_HEIGHT);
}

export function clampCamera(camera: ViewportCamera, width: number, height: number): ViewportCamera {
  camera.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, camera.zoom));
  const scale = baseScaleFor(width, height) * camera.zoom;
  const visibleW = width / scale;
  const visibleH = height / scale;

  camera.centerX = visibleW >= WORLD_WIDTH
    ? WORLD_WIDTH / 2
    : Math.max(visibleW / 2, Math.min(WORLD_WIDTH - visibleW / 2, camera.centerX));
  camera.centerY = visibleH >= WORLD_HEIGHT
    ? WORLD_HEIGHT / 2
    : Math.max(visibleH / 2, Math.min(WORLD_HEIGHT - visibleH / 2, camera.centerY));
  return camera;
}

export function resetCamera(camera: ViewportCamera, width: number, height: number): ViewportCamera {
  camera.zoom = MIN_ZOOM;
  camera.centerX = WORLD_WIDTH / 2;
  camera.centerY = WORLD_HEIGHT / 2;
  return clampCamera(camera, width, height);
}

export function zoomCameraAt(
  camera: ViewportCamera,
  view: ViewportTransform,
  screen: Vec2,
  factor: number,
): void {
  const before = screenToWorld(view, screen);
  const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, camera.zoom * factor));
  if (Math.abs(nextZoom - camera.zoom) < 1e-4) return;
  camera.zoom = nextZoom;
  const nextScale = baseScaleFor(view.width, view.height) * camera.zoom;
  camera.centerX = before.x - (screen.x - view.width / 2) / nextScale;
  camera.centerY = before.y - (screen.y - view.height / 2) / nextScale;
  clampCamera(camera, view.width, view.height);
}

export function computeViewport(width: number, height: number, camera: ViewportCamera): ViewportTransform {
  clampCamera(camera, width, height);
  const scale = baseScaleFor(width, height) * camera.zoom;
  return {
    width,
    height,
    scale,
    offsetX: width / 2 - camera.centerX * scale,
    offsetY: height / 2 - camera.centerY * scale,
  };
}

export function screenToWorld(view: ViewportTransform, screen: Vec2): Vec2 {
  return {
    x: (screen.x - view.offsetX) / view.scale,
    y: (screen.y - view.offsetY) / view.scale,
  };
}
