export function pondCutLine({ x, y, width, height }, percent) {
  // The snow bank spans six units on each side of the 100-unit Pond.
  const left = x + 8;
  return { left, halfway: left + width / 2, right: x + width - 8, y: y + (percent + 6) * height / 112 };
}

export function beltTileCenter(x, y) {
  // At 1280×800 the 24×16 grid boots centred at 40 px a tile, with tile (0, 0) at (160, 80).
  return [180 + x * 40, 100 + y * 40];
}

export async function selectStartingVanguard(page, { x, y, width, height }) {
  await page.mouse.move(x + width * 0.22, y + height * 0.44);
  await page.mouse.down();
  await page.mouse.move(x + width * 0.40, y + height * 0.78, { steps: 10 });
  await page.mouse.up();
}
