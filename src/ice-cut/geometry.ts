export interface Point { x: number; y: number }

const EPSILON = 1e-8;

const subtract = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const clampUnit = (value: number) => Math.max(0, Math.min(1, value));

export const samePoint = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) <= EPSILON;
export const along = (a: Point, b: Point, amount: number) => ({
  x: a.x + (b.x - a.x) * amount,
  y: a.y + (b.y - a.y) * amount,
});

function projectionFraction(point: Point, from: Point, to: Point) {
  const segmentVector = subtract(to, from);
  const squaredLength = dot(segmentVector, segmentVector);
  return squaredLength === 0 ? 0 : dot(subtract(point, from), segmentVector) / squaredLength;
}

function distanceToSegment(point: Point, from: Point, to: Point) {
  const closest = along(from, to, clampUnit(projectionFraction(point, from, to)));
  return Math.hypot(point.x - closest.x, point.y - closest.y);
}

// Return the positions of the contacts along from → to, including collinear overlap.
function segmentContacts(from: Point, to: Point, a: Point, b: Point) {
  const travel = subtract(to, from);
  const edge = subtract(b, a);
  const separation = subtract(a, from);
  const determinant = cross(travel, edge);
  if (Math.abs(determinant) > EPSILON) {
    const t = cross(separation, edge) / determinant;
    const u = cross(separation, travel) / determinant;
    return t >= -EPSILON && t <= 1 + EPSILON && u >= -EPSILON && u <= 1 + EPSILON
      ? [clampUnit(t)] : [];
  }

  if (samePoint(from, to)) return distanceToSegment(from, a, b) <= EPSILON ? [0] : [];
  if (Math.abs(cross(separation, travel)) > EPSILON) return [];
  const first = projectionFraction(a, from, to);
  const last = projectionFraction(b, from, to);
  const start = Math.max(0, Math.min(first, last));
  const end = Math.min(1, Math.max(first, last));
  return start <= end ? [start, end] : [];
}

export function segmentsWithin(from: Point, to: Point, a: Point, b: Point, radius: number) {
  return segmentContacts(from, to, a, b).length > 0 || Math.min(
    distanceToSegment(from, a, b), distanceToSegment(to, a, b),
    distanceToSegment(a, from, to), distanceToSegment(b, from, to),
  ) <= radius;
}

// A swimming circle can touch a straight bank or the round tip of a corner before its
// centre reaches the shoreline. Find the first such contact in this direction of travel.
function bankContact(ice: Point[], start: Point, direction: Point, distance: number, radius: number) {
  let normal: Point | undefined;
  for (let index = 0; index < ice.length; index++) {
    const a = ice[index];
    const b = ice[(index + 1) % ice.length];
    const reach = distance + radius;
    if (start.x < Math.min(a.x, b.x) - reach || start.x > Math.max(a.x, b.x) + reach ||
        start.y < Math.min(a.y, b.y) - reach || start.y > Math.max(a.y, b.y) + reach) continue;

    const offset = subtract(start, a);
    const edge = subtract(b, a);
    const length = Math.hypot(edge.x, edge.y);
    if (length < EPSILON) continue;
    const perpendicular = { x: -edge.y / length, y: edge.x / length };
    const gap = dot(offset, perpendicular);
    const approach = dot(direction, perpendicular);
    if (gap * approach < -EPSILON) {
      const travel = Math.max(0, (Math.abs(gap) - radius) / Math.abs(approach));
      const alongEdge = (dot(offset, edge) + travel * dot(direction, edge)) / length;
      if (travel <= distance && alongEdge >= 0 && alongEdge <= length) {
        distance = travel;
        normal = perpendicular;
      }
    }

    // The closest point on a bank can also be an endpoint, e.g. at a notch in the ice.
    const toward = -dot(offset, direction);
    const side = cross(offset, direction);
    if (toward <= 0 || Math.abs(side) >= radius) continue;
    const travel = Math.max(0, toward - Math.sqrt(radius ** 2 - side ** 2));
    if (travel > distance) continue;
    const x = offset.x + travel * direction.x;
    const y = offset.y + travel * direction.y;
    const separation = Math.hypot(x, y);
    if (separation < EPSILON) continue;
    distance = travel;
    normal = { x: x / separation, y: y / separation };
  }
  return { distance, normal };
}

/** Trace every segment, including both legs of a bank turn within one simulation tick. */
export function bankPath(ice: Point[], start: Point, heading: number, distance: number, radius: number) {
  let direction = { x: Math.cos(heading), y: Math.sin(heading) };
  const path = [{ x: start.x, y: start.y }];
  // Limit repeated zero-distance contacts in tight corners.
  for (let turn = 0; turn < 6 && distance > EPSILON; turn++) {
    const from = path.at(-1)!;
    const hit = bankContact(ice, from, direction, distance, radius);
    path.push({ x: from.x + direction.x * hit.distance, y: from.y + direction.y * hit.distance });
    if (!hit.normal) break;
    distance -= hit.distance;
    const bounce = 2 * dot(direction, hit.normal);
    direction = { x: direction.x - bounce * hit.normal.x, y: direction.y - bounce * hit.normal.y };
  }
  return { path, heading: Math.atan2(direction.y, direction.x) };
}

export function insideIce(ice: Point[], point: Point) {
  let inside = false;
  for (let index = 0; index < ice.length; index += 1) {
    const a = ice[index];
    const b = ice[(index + 1) % ice.length];
    if (distanceToSegment(point, a, b) <= EPSILON) return false;
    if ((a.y > point.y) !== (b.y > point.y) &&
        point.x < a.x + (point.y - a.y) * (b.x - a.x) / (b.y - a.y)) {
      inside = !inside;
    }
  }
  return inside;
}

export function iceSpans(ice: Point[], from: Point, to: Point) {
  const contacts = [0, 1];
  for (let index = 0; index < ice.length; index += 1) {
    contacts.push(...segmentContacts(from, to, ice[index], ice[(index + 1) % ice.length]));
  }
  contacts.sort((a, b) => a - b);
  const spans: [number, number][] = [];
  for (let index = 1; index < contacts.length; index += 1) {
    const start = contacts[index - 1];
    const end = contacts[index];
    if (end - start > EPSILON && insideIce(ice, along(from, to, (start + end) / 2))) {
      spans.push([start, end]);
    }
  }
  return spans;
}

export function crossesCrack(points: Point[], next: Point) {
  const tip = points.at(-1)!;
  for (let index = 1; index < points.length - 1; index += 1) {
    if (segmentContacts(tip, next, points[index - 1], points[index]).length > 0) return true;
  }
  if (points.length < 2) return false;
  const previous = subtract(points.at(-2)!, tip);
  const travel = subtract(next, tip);
  return Math.abs(cross(previous, travel)) <= EPSILON && dot(previous, travel) > 0;
}

export function iceArea(ice: Point[]) {
  let twiceArea = 0;
  for (let index = 0; index < ice.length; index += 1) {
    twiceArea += cross(ice[index], ice[(index + 1) % ice.length]);
  }
  return Math.abs(twiceArea) / 2;
}

function boundaryPosition(ice: Point[], point: Point) {
  const vertex = ice.findIndex((candidate) => samePoint(candidate, point));
  if (vertex >= 0) return vertex;
  const edge = ice.findIndex((a, index) => distanceToSegment(point, a, ice[(index + 1) % ice.length]) <= EPSILON);
  return edge < 0 ? null : edge + projectionFraction(point, ice[edge], ice[(edge + 1) % ice.length]);
}

function boundaryBetween(ice: Point[], start: number, end: number) {
  const corners = [];
  const stop = end < start ? end + ice.length : end;
  for (let index = Math.floor(start) + 1; index < stop; index += 1) {
    corners.push(ice[index % ice.length]);
  }
  return corners;
}

export function remainingIceAfterCut(ice: Point[], crack: Point[]) {
  const start = boundaryPosition(ice, crack[0]);
  const end = boundaryPosition(ice, crack.at(-1)!);
  if (start === null || end === null || samePoint(crack[0], crack.at(-1)!)) return null;

  const forward = [...crack, ...boundaryBetween(ice, end, start)];
  const backward = [...crack.slice().reverse(), ...boundaryBetween(ice, start, end)];
  const forwardArea = iceArea(forward);
  const backwardArea = iceArea(backward);
  if (Math.min(forwardArea, backwardArea) <= EPSILON) return null;
  return forwardArea < backwardArea ? backward : forward;
}
