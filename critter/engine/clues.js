import * as THREE from '../vendor/three.module.js';

export const TURN = Math.PI / 4;
export const ANGLES = 8;
export const NIGHT_START = 22 * 60;
export const NIGHT_END = 30 * 60;
const ELEVATION = .56;

export function cameraBasis(yaw) {
  const out = new THREE.Vector3(
    Math.sin(yaw) * Math.cos(ELEVATION),
    Math.sin(ELEVATION),
    Math.cos(yaw) * Math.cos(ELEVATION),
  );
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  return { out, right, up: new THREE.Vector3().crossVectors(out, right) };
}

export function during(minutes, window) {
  return !window || (minutes >= window[0] && minutes < window[1]);
}

export function itemVisible(item, direction, minutes) {
  const turn = item.turn ?? 0;
  return during(minutes, item.time) && (!item.cutaway ||
    direction.x * Math.sin(turn) + direction.z * Math.cos(turn) >= -.067);
}

export function eligible(clue, angle, minutes) {
  return during(minutes, clue.time) && (!clue.angles || clue.angles.includes(angle)) &&
    (!clue.alignment || clue.alignment.angle === angle);
}

const needsReplay = clue => clue.replayStops?.some(minute => minute !== NIGHT_END);

export const isExplore = clue =>
  !eligible(clue, 0, NIGHT_END) || Boolean(clue.occludedBy?.length || clue.alignment || needsReplay(clue));

export function hiddennessFor(clue) {
  const blocked = Boolean(clue.occludedBy?.length);
  const offFront = Boolean((clue.angles && !clue.angles.includes(0)) || (clue.alignment && clue.alignment.angle !== 0));
  return Math.min(5, Number(blocked) + Number(offFront) + Number(Boolean(clue.time || needsReplay(clue))) +
    (clue.alignment ? 2 : 0) + Number(Boolean(clue.tiny)));
}

// Orthographic camera rays are parallel. Each stroke can sit at its own depth
// while retaining the specified right/up coordinates from the authored angle.
export function forcedPerspective({
  angle, origin, strokes, thickness = .032, color = 0xd1ad79,
}) {
  const { out, right, up } = cameraBasis(angle * TURN);
  const center = new THREE.Vector3(...origin);
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({
    color, flatShading: true, emissive: 0xffbb62, emissiveIntensity: 0,
  });
  group.userData.shimmer = material;
  const bulb = new THREE.IcosahedronGeometry(thickness, 1);
  for (const { points, depth } of strokes) {
    const vertices = points.map(([x, y]) => center.clone()
      .addScaledVector(right, x).addScaledVector(up, y).addScaledVector(out, depth));
    for (const [i, position] of vertices.entries()) {
      const joint = new THREE.Mesh(bulb, material);
      joint.position.copy(position);
      group.add(joint);
      if (i === 0) continue;
      const previous = vertices[i - 1];
      const difference = position.clone().sub(previous);
      if (!difference.lengthSq()) continue;
      const geometry = new THREE.CylinderGeometry(thickness, thickness, difference.length(), 6);
      const segment = new THREE.Mesh(geometry, material);
      segment.position.copy(position).lerp(previous, .5);
      segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), difference.normalize());
      group.add(segment);
    }
  }
  return group;
}
