import * as THREE from '../vendor/three.module.js';

const boxGeometry = new THREE.BoxGeometry();
const cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 12);
const roundGeometry = new THREE.SphereGeometry(1, 12, 8);
const stoneGeometry = new THREE.IcosahedronGeometry(1);
const shardGeometry = new THREE.DodecahedronGeometry(1);
const materials = new Map();

function mesh(parent, geometry, color, position, size, rotation = [0, 0, 0]) {
  if (!materials.has(color)) {
    materials.set(color, new THREE.MeshLambertMaterial({ color, flatShading: true }));
  }
  const object = new THREE.Mesh(geometry, materials.get(color));
  object.position.set(...position);
  object.scale.set(...size);
  object.rotation.set(...rotation);
  parent.add(object);
  return object;
}

const box = (g, c, p, s, r) => mesh(g, boxGeometry, c, p, s, r);
const ball = (g, c, p, s, r) => mesh(g, roundGeometry, c, p, s, r);
const disk = (g, c, p, s, r) => mesh(g, cylinderGeometry, c, p, s, r);
const shard = (g, c, p, s, r) => mesh(g, shardGeometry, c, p, s, r);

const teak = 0x8b4f36;
const oak = 0xbe7e50;
const brass = 0xe6ac62;
const cream = 0xf6deb0;
const slate = 0x332328;
const glaze = 0x328077;
const trim = 0x386a69;
export const floorSize = { width: 8.8, depth: 7.1 };

const bakedMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

// Bake each moveable kit part to one draw call. Its root still owns transforms,
// visibility and raycasting. The shared primitive buffers stay in local space.
export function bake(group) {
  group.updateMatrixWorld(true);
  const positions = [];
  const colors = [];
  const point = new THREE.Vector3();
  group.traverse(object => {
    if (!object.isMesh) return;
    const geometry = object.geometry;
    const vertices = geometry.attributes.position;
    const index = geometry.index;
    const color = object.material.color;
    for (let i = 0; i < (index?.count ?? vertices.count); i++) {
      point.fromBufferAttribute(vertices, index ? index.getX(i) : i).applyMatrix4(object.matrixWorld);
      positions.push(point.x, point.y, point.z);
      colors.push(color.r, color.g, color.b);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, bakedMaterial);
}

function shadow(group, x, z, rx, rz, y = 0.018) {
  disk(group, 0x674638, [x, y, z], [rx, .01, rz]);
}

function floor(g, { width = floorSize.width, depth = floorSize.depth } = {}) {
  const rows = 12;
  const board = depth / rows;
  const woods = [0xa96849, 0xb77853, 0xba7d57, 0xa97153, 0xb88460];
  box(g, 0x543534, [0, -.44, 0], [width + .08, .7, depth + .08]);
  box(g, 0x865640, [0, -.32, 0], [width + .18, .15, depth + .18]);
  box(g, 0x422e30, [0, -.82, 0], [width - .26, .12, depth - .26]);
  for (let row = 0; row < rows; row++) {
    const z = -depth / 2 + board * (row + .5);
    const middle = (row % 3 - 1) * .92;
    for (const [column, [a, b]] of [[-width / 2, middle], [middle, width / 2]].entries()) {
      box(g, woods[(row * 3 + column * 2) % woods.length], [(a + b) / 2, -.06, z], [b - a - .025, .12, board - .022]);
      for (const x of [a + .14, b - .14]) {
        disk(g, 0x79533c, [x, .002, z + .13], [.022, .005, .022]);
      }
    }
  }
}

function wall(g, { width = 8.8, height = 3, window = false, color = 0x507c79 } = {}) {
  const panel = (x, y, w, h) => box(g, color, [x, y, 0], [w, h, .22]);
  if (window) {
    const left = -1.33;
    const right = 1.33;
    panel((left - width / 2) / 2, height / 2, left + width / 2, height);
    panel((right + width / 2) / 2, height / 2, width / 2 - right, height);
    panel(0, .75, right - left, 1.5);
    panel(0, (2.66 + height) / 2, right - left, height - 2.66);
    for (const side of [-1, 1]) {
      box(g, teak, [side * 1.30, 2.08, .15], [.16, 1.35, .21]);
    }
    box(g, oak, [0, 1.49, .18], [2.87, .13, .39]);
    box(g, teak, [0, 2.68, .15], [2.74, .12, .23]);
    box(g, 0x273849, [0, 2.08, -.10], [2.58, 1.15, .08]);
    disk(g, 0xf6d391, [.7, 2.25, -.048], [.23, .015, .23], [Math.PI / 2, 0, 0]);
    for (const [x, y] of [[-.94, 2.38], [-.73, 1.94], [-.3, 2.46], [.1, 1.95], [.96, 1.8]]) {
      box(g, 0xbad6cd, [x, y, -.051], [.035, .035, .02], [0, 0, Math.PI / 4]);
    }
  } else {
    panel(0, height / 2, width, height);
  }
  box(g, trim, [0, .15, .14], [width, .16, .085]);
  box(g, trim, [0, .88, .13], [width, .095, .072]);
  box(g, 0x85a092, [0, height, .005], [width + .05, .11, .27]);
  for (let x = -width / 2 + .4; x < width / 2; x += .55) {
    box(g, 0x476b68, [x, .51, .113], [.027, .59, .016]);
  }
}

function windowSash(g, { open = false } = {}, hinges) {
  for (const side of [-1, 1]) {
    const sash = hinge(g, hinges, [-side * 1.22, 2.08, .085], [0, 0, 0], side * -1.17, 'y');
    for (const x of [0, side * .59, side * 1.18]) {
      box(sash, oak, [x, 0, 0], [.065, 1.13, .07]);
    }
    for (const y of [-.53, 0, .53]) {
      box(sash, oak, [side * .59, y, 0], [1.22, .064, .07]);
    }
    box(sash, 0x74959a, [side * .39, .29, .049], [.045, .23, .02], [0, 0, -.56]);
    box(sash, brass, [side * 1.07, -.055, .054], [.1, .065, .055]);
    sash.rotation.y = open ? side * -1.17 : 0;
  }
}

function hinge(parent, hinges, origin, offset, rotation = 0, axis = 'x') {
  const pivot = new THREE.Group();
  pivot.position.set(...origin);
  parent.add(pivot);
  hinges?.push({ pivot, origin, offset, rotation, axis });
  return pivot;
}

function jar(g, { color = 0x91a787 } = {}, hinges) {
  disk(g, color, [0, .21, 0], [.18, .38, .18]);
  disk(g, slate, [0, .406, 0], [.142, .019, .142]);
  const lid = hinge(g, hinges, [0, .45, 0], [.19, .24, -.17], -.32);
  disk(lid, cream, [0, 0, 0], [.158, .085, .158]);
  disk(lid, oak, [0, .06, 0], [.085, .045, .085]);
  box(g, cream, [0, .24, .168], [.19, .15, .035]);
  box(g, teak, [0, .24, .188], [.09, .021, .012]);
}

function jug(g, { color = 0x60958a } = {}) {
  ball(g, color, [0, .25, 0], [.29, .29, .26]);
  disk(g, color, [0, .49, 0], [.13, .2, .12]);
  disk(g, cream, [0, .59, 0], [.158, .045, .145]);
  disk(g, slate, [0, .614, 0], [.10, .009, .097]);
  const handle = new THREE.TorusGeometry(.15, .033, 5, 10, Math.PI * 1.6);
  mesh(g, handle, color, [.24, .34, 0], [1, 1.13, 1], [0, 0, -.95]);
  box(g, cream, [-.103, .56, .01], [.19, .045, .18]);
}

function plant(g, { color = 0xc87353 } = {}, hinges) {
  const pot = new THREE.CylinderGeometry(.25, .18, .28, 10);
  mesh(g, pot, color, [0, .14, 0], [1, 1, 1]);
  disk(g, color, [0, .285, 0], [.27, .075, .27]);
  disk(g, 0x502f26, [0, .327, 0], [.215, .015, .215]);
  const roots = hinge(g, hinges, [0, .33, 0], [.28, .32, -.23], -.26);
  disk(roots, 0x46312b, [0, .008, 0], [.20, .08, .20]);
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.39;
    const reach = .145 + .046 * (i % 3);
    const x = Math.sin(angle) * reach;
    const z = Math.cos(angle) * reach;
    const height = .11 + .078 * (i % 4);
    shard(roots, [0x638856, 0x8ba967, 0x456c55][i % 3], [x, height, z], [.102, .22, .057], [-z * 3, angle, -x * 3]);
  }
}

function shelf(g) {
  shadow(g, 0, 0, 1.22, .48);
  for (const x of [-1.04, 1.04]) {
    box(g, teak, [x, 1.18, 0], [.14, 2.36, .76]);
  }
  box(g, 0x704438, [0, 1.26, -.36], [2, 2.14, .08]);
  for (const y of [.36, 1.11, 1.82, 2.36]) {
    box(g, oak, [0, y, 0], [2.23, .13, .82]);
    box(g, teak, [0, y - .03, .43], [2.29, .16, .07]);
  }
  place(g, jar, [-.74, 1.88, .07], { color: 0xc67753 });
  place(g, jar, [-.21, 1.88, .04]);
  place(g, jug, [.56, 1.88, .07]);
  place(g, plant, [.76, 2.43, .04], { color: 0xd0a46a });
  for (const y of [1.21, 1.3, 1.39]) disk(g, cream, [-.61, y, .04], [.27, .047, .23]);
  place(g, jar, [.32, 1.18, .04], { color: 0xdb9a65 });
  place(g, crate, [.14, .425, .02], { scale: .63 });
}

function place(group, make, position, options = {}) {
  const child = new THREE.Group();
  make(child, options);
  child.position.set(...position);
  child.scale.setScalar(options.scale ?? 1);
  group.add(child);
  return child;
}

function counter(g, { color = glaze, withBoard = true } = {}, hinges) {
  shadow(g, 0, 0, 1.47, .65);
  box(g, color, [0, .52, -.39], [2.58, .96, .27]);
  for (const x of [-1.23, 0, 1.23]) box(g, color, [x, .56, .07], [.12, .87, .91]);
  box(g, oak, [0, 1.05, .005], [2.73, .14, 1.18]);
  box(g, teak, [0, .16, .04], [2.62, .16, 1.05]);
  for (const x of [-.64, .64]) {
    const drawer = hinge(g, hinges, [x, .48, .536], [0, 0, .67]);
    box(drawer, 0x65a195, [0, 0, 0], [1.16, .61, .046]);
    box(drawer, color, [0, 0, .029], [1, .44, .036]);
    box(drawer, brass, [0, .18, .068], [.24, .041, .07]);
    box(drawer, oak, [0, -.27, -.33], [1.08, .07, .7]);
    for (const side of [-.51, .51]) box(drawer, teak, [side, -.12, -.33], [.065, .26, .7]);
    box(drawer, oak, [0, -.12, -.68], [1.08, .26, .065]);
    box(drawer, cream, [.11, -.21, -.22], [.39, .05, .32], [0, .24, 0]);
  }
  place(g, jug, [-.73, 1.12, -.19], { color: 0xcc784e });
  place(g, jar, [-.11, 1.12, -.17], { color: cream });
  if (withBoard) {
    box(g, 0xa86640, [.62, 1.16, .05], [.77, .06, .47], [0, -.12, 0]);
    for (const [x, z] of [[.43, -.03], [.75, -.05], [.69, .16]]) ball(g, 0xb64e38, [x, 1.24, z], [.1, .09, .1]);
  }
}

function crate(g, { flour = false } = {}, hinges) {
  box(g, 0x754c37, [0, .062, 0], [.83, .08, .64]);
  for (const x of [-.38, .38]) box(g, teak, [x, .28, 0], [.075, .46, .64]);
  for (const z of [-.29, .29]) box(g, 0x754c37, [0, .28, z], [.83, .46, .075]);
  for (const y of [.12, .3, .48]) box(g, oak, [0, y, .33], [.89, .142, .065]);
  for (const x of [-.34, .34]) box(g, teak, [x, .28, .38], [.14, .52, .065]);
  if (flour) ball(g, cream, [0, .21, 0], [.33, .15, .22]);
  const lid = hinge(g, hinges, [0, .535, -.34], [0, 0, 0], -1.68);
  box(lid, 0x9e6a43, [0, 0, .34], [.88, .075, .71]);
}

function ladder(g) {
  for (const x of [-.28, .28]) {
    box(g, teak, [x, .99, 0], [.1, 2.03, .12], [-.14, 0, 0]);
  }
  for (let y = .26; y < 1.9; y += .32) {
    box(g, oak, [0, y, -(y - 1) * .14], [.53, .095, .13]);
  }
}

function breadBin(g, options, hinges) {
  shadow(g, 0, 0, .85, .49);
  for (const x of [-.58, .58]) {
    for (const z of [-.33, .33]) box(g, teak, [x, .21, z], [.13, .42, .14]);
  }
  box(g, 0x923d34, [0, .38, 0], [1.52, .14, .92]);
  for (const x of [-.71, .71]) box(g, 0x923d34, [x, .68, 0], [.10, .6, .92]);
  box(g, 0x923d34, [0, .68, -.41], [1.52, .6, .1]);
  box(g, 0xd08a58, [0, 1.04, -.26], [1.46, .15, .39]);
  const lid = hinge(g, hinges, [0, 0, 0], [0, .53, -.50], -.68);
  box(lid, 0xbb6444, [0, .98, .18], [1.54, .15, .50]);
  box(lid, 0x733b33, [0, .69, .45], [1.32, .52, .06]);
  for (const y of [.49, .59, .69, .79, .89]) box(lid, 0xb65d40, [0, y, .496], [1.28, .075, .052]);
  box(lid, brass, [0, .64, .552], [.32, .049, .07]);
}

function rug(g) {
  disk(g, 0x563a43, [0, .014, 0], [2.18, .024, 1.37]);
  disk(g, 0xc78b67, [0, .028, 0], [2.1, .016, 1.31]);
  disk(g, 0x925054, [0, .041, 0], [1.95, .013, 1.2]);
  disk(g, 0xd0a278, [0, .05, 0], [1.68, .01, 1.02]);
  disk(g, 0x436e6a, [0, .058, 0], [1.55, .012, .94]);
  for (const x of [-1.1, 1.1]) {
    box(g, 0xbfa77f, [x, .07, 0], [.2, .009, .22], [0, Math.PI / 4, 0]);
  }
}

function table(g) {
  for (const x of [-.96, .96]) {
    for (const z of [-.63, .63]) {
      shadow(g, x, z, .2, .16, .073);
      box(g, teak, [x, .61, z], [.18, 1.18, .18]);
    }
  }
  box(g, teak, [0, 1.13, 0], [2.28, .24, 1.53]);
  for (let row = -2; row <= 2; row++) {
    box(g, [0xca915e, 0xd09b68, 0xc58653][(row + 2) % 3], [0, 1.28, row * .324], [2.52, .16, .32]);
  }
  box(g, 0xe1ae77, [0, 1.296, .821], [2.48, .09, .035]);
  for (const x of [-.91, .91]) box(g, brass, [x, 1.12, .775], [.047, .047, .03]);
  disk(g, 0x688b80, [0, 1.376, .04], [.57, .039, .53]);
  disk(g, cream, [0, 1.405, .04], [.505, .026, .465]);
  disk(g, 0xd4a578, [0, 1.422, .04], [.36, .009, .33]);
  box(g, cream, [.74, 1.374, -.22], [.32, .027, .42], [0, -.27, 0]);
  box(g, 0xab6250, [.74, 1.39, -.22], [.046, .009, .37], [0, -.27, 0]);
}

function stove(g) {
  shadow(g, 0, 0, .82, .64);
  box(g, 0x7b4640, [0, .52, 0], [1.42, .91, 1.02]);
  box(g, slate, [0, .99, 0], [1.53, .12, 1.11]);
  box(g, slate, [0, .53, .526], [1.02, .64, .11]);
  box(g, 0x5a382e, [0, .54, .587], [.76, .42, .035]);
  box(g, 0xdd7e45, [0, .46, .614], [.46, .13, .025]);
  for (const x of [-.13, .11]) shard(g, 0xffb962, [x, .52, .622], [.087, .14, .024]);
  box(g, brass, [.39, .67, .64], [.17, .055, .055]);
  disk(g, 0x4a3436, [-.29, 1.058, .11], [.25, .025, .25]);
  disk(g, 0x4a3436, [.3, 1.058, -.09], [.21, .025, .21]);
  disk(g, slate, [0, 1.78, -.37], [.14, 1.47, .14]);
  disk(g, 0x67494a, [0, 2.5, -.37], [.195, .09, .195]);
}

function mouseHole(g) {
  const arch = (color, w, h, z) => {
    const s = new THREE.Shape();
    s.moveTo(-w, 0);
    s.lineTo(w, 0);
    s.lineTo(w, h * .45);
    for (let i = 1; i <= 8; i++) {
      const angle = i * Math.PI / 8;
      s.lineTo(Math.cos(angle) * w, h * (.45 + .55 * Math.sin(angle)));
    }
    s.closePath();
    mesh(g, new THREE.ShapeGeometry(s), color, [0, .015, z], [1, 1, 1]);
  };
  arch(0xd1a072, .34, .48, .085);
  arch(0x231b24, .27, .39, .093);
  box(g, teak, [0, .031, .054], [.69, .061, .18]);
  for (const x of [-.31, .31]) disk(g, brass, [x, .14, .099], [.022, .021, .022], [Math.PI / 2, 0, 0]);
}

function crumbs(g, { pieces }) {
  for (const [i, [x, y, z, size = .065]] of pieces.entries()) {
    shard(g, [0xe6a44f, 0xf2c36f, 0xc17a3f][i % 3], [x, y + size * .3, z], [size, size * .58, size * .77], [0, i * 1.9, i * .76]);
  }
}

function jamPrints(g) {
  const jam = 0x7c266f;
  for (const x of [-.56, -.19, .19, .56]) {
    disk(g, jam, [x - .05, 0, 0], [.064, .012, .082]);
    for (const [toe, z] of [[.057, -.087], [.088, -.033], [.088, .033], [.057, .087]]) {
      disk(g, jam, [x + toe, 0, z], [.038, .012, .026]);
    }
  }
}

function seedBag(g) {
  ball(g, 0xe8c795, [0, .19, 0], [.32, .23, .24]);
  disk(g, 0xcdb588, [.20, .28, .10], [.09, .08, .08], [0, 0, -.7]);
  disk(g, 0xa47651, [.22, .29, .10], [.081, .021, .079], [0, 0, -.7]);
}

function buriedBag(g) {
  disk(g, 0x4a2921, [0, 0, 0], [.45, .021, .32]);
  place(g, seedBag, [0, -.055, 0], { scale: .64 });
  for (const [x, z] of [[-.34, -.27], [.31, -.25], [.42, .08], [-.29, .26]]) {
    shard(g, 0x674133, [x, .035, z], [.14, .06, .09]);
  }
}

function whisker(g) {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-.085, .037, 0),
    new THREE.Vector3(.045, .13, .046),
    new THREE.Vector3(.17, .038, .081),
  );
  mesh(g, new THREE.TubeGeometry(curve, 10, .012, 5, false), cream, [0, 0, 0], [1, 1, 1]);
}

function tornWeb(g) {
  for (const [angle, length] of [[-.9, .26], [-.55, .37], [.05, .29], [.45, .33], [.96, .25]]) {
    box(g, 0xd3d1bf, [Math.sin(angle) * .41, Math.cos(angle) * .41, 0], [.016, length, .015], [0, 0, -angle]);
  }
  for (const side of [-1, 1]) {
    box(g, 0xd3d1bf, [side * .28, .35, 0], [.23, .017, .016], [0, 0, -.7 * side]);
  }
}

function greenhouseWall(g, { width = 7 } = {}) {
  for (const x of [-width / 2, 0, width / 2]) box(g, oak, [x, 1.5, 0], [.12, 3, .14]);
  for (const y of [.12, 1.5, 3]) box(g, oak, [0, y, 0], [width, .12, .14]);
  for (const x of [-width / 4, width / 4]) box(g, 0x94b9b0, [x, 1.5, 0], [width / 2 - .15, 2.8, .035]);
}
function berry(g) {
  ball(g, 0xc92e3e, [0, 0, 0], [.23, .27, .2]);
  for (const x of [-.1, 0, .1]) shard(g, 0x52814a, [x, .22, 0], [.12, .08, .12]);
}
function berryStem(g) {
  box(g, 0x577a46, [.36, -.065, -.17], [.74, .042, .055], [0, .46, -.22]);
}
function pickedStem(g) {
  box(g, 0x577a46, [.025, 0, 0], [.055, .105, .06], [0, 0, -.2]);
  shard(g, 0xa1b271, [.015, -.048, 0], [.05, .038, .05]);
}
function gripMarks(g) {
  for (const [y, z] of [[-.18, -.04], [.13, .05], [.44, -.03], [.73, .04]]) {
    const color = 0x758f8e;
    ball(g, color, [0, y, z], [.018, .048, .04]);
    for (const [offset, length] of [[-.052, .05], [-.02, .075], [.024, .067], [.055, .041]]) {
      ball(g, color, [.006, y + .065, z + offset], [.016, length, .014]);
    }
  }
}
function potPieces(g) {
  for (const [x, z, r] of [[-.23,0,.4],[.15,.12,-.4],[.35,-.1,.7]]) shard(g, 0xb96b4d, [x,.08,z], [.22,.09,.16], [0,r,r]);
}
function mist(g) {
  for (const y of [.9, 1.5, 2.1]) box(g, 0xd1dfd4, [0,y,0], [.035,.22,2.2]);
}
function pipe(g) { box(g, 0x83978c, [0,0,0], [7,.09,.09]); }

function atticBeam(g) {
  box(g, 0x80563b, [0,3,0], [7,.28,.3]);
  for (const x of [-2, 0, 2]) box(g, 0xc6b39a, [x,3.2,0], [.035,.18,.035]);
}
function frayedString(g) {
  box(g, 0xb89565, [0, 0, 0], [.035, .32, .035]);
  for (const tilt of [-.35, .25]) box(g, 0xc5a476, [tilt * .1, -.17, 0], [.017, .10, .017], [0, 0, tilt]);
}
function appleString(g, { onFloor = false } = {}) {
  box(g, 0xb89565, [0, 0, 0], [.035, .8, .035], [0, 0, onFloor ? Math.PI / 2 : 0]);
  for (const y of [-.28,-.08,.12,.32]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.16,.055,6,12), new THREE.MeshLambertMaterial({color: 0xd9a65e}));
    if (onFloor) {
      ring.position.set(y, 0, y * .4);
      ring.rotation.x = Math.PI / 2;
    } else {
      ring.position.set(0, y, 0);
    }
    g.add(ring);
  }
}
function rolledRug(g) {
  disk(g, 0x9c594e, [0,.42,0], [.42,2.2,.42], [Math.PI/2,0,0]);
  disk(g, 0x503e3b, [0,.42,-1.11], [.31,.025,.31], [Math.PI/2,0,0]);
}
function atticRoof(g) {
  for (const x of [-1,1]) box(g, 0x91715e, [x*2,3.55,0], [4.5,.12,6.8], [0,0,-x*.3]);
  box(g, 0xbee0dc, [0,4.14,-.5], [1.5,.08,1.4]);
  for (const x of [-.8,.8]) box(g, 0x72523e, [x,4.2,-.5], [.1,.12,1.6]);
}
function sheetChair(g) {
  box(g, 0xc8c4b0, [0,.7,0], [1.2,1.3,1]);
  box(g, 0xe1dfd0, [0,1.42,-.28], [1.2,.4,.5], [.2,0,0]);
}
function snow(g) { disk(g, 0xe0eef1, [0,.04,0], [1.1,.035,.72]); }
function snowTracks(g) {
  for (const x of [-.6,-.3,0,.3,.6]) {
    ball(g, 0x8da9aa, [x,.08,.05], [.065,.025,.08]);
    box(g, 0x91a8a8, [x,.08,-.2], [.12,.02,.025], [0,.4,0]);
  }
  box(g, 0xa6b9b8, [0,.08,.27], [1.3,.02,.03]);
}
export const parts = {
  floor, wall, windowSash, shelf, counter, crate, jar, jug, ladder, breadBin,
  plant, rug, table, stove, mouseHole, crumbs, whisker, greenhouseWall, berry, potPieces, mist, pipe,
  jamPrints, seedBag, buriedBag, tornWeb, berryStem, pickedStem, gripMarks,
  atticBeam, frayedString, appleString, rolledRug, atticRoof, sheetChair, snow, snowTracks,
};

const openables = {
  breadBin: { anchor: [0, .8, .45], openText: 'The bread bin is empty. Tap it again to close the lid.' },
  counter: { anchor: [0, .58, .56], name: 'Counter drawers', text: 'The drawers slide out when tapped.', openText: 'There’s folded linen inside.' },
  crate: { anchor: [0, .35, .32], name: 'Wooden box', text: 'The lid lifts on a hinge.', openText: 'The lid is up. Tap the box again to close it.' },
  jar: { anchor: [0, .34, .15], name: 'Lidded pot', text: 'Tap the pot to lift the lid.', openText: 'The lid is lifted. Tap the pot again to close it.' },
  plant: { anchor: [0, .35, 0], name: 'Flowerpot', text: 'The plant can lift out of its pot.', openText: 'There’s nothing tucked under the roots.' },
  windowSash: { anchor: [0, 2.08, .1], name: 'Window', text: 'The window swings open when tapped.', openText: 'The window is ajar. Tap the frame again to close it.' },
};

export function poseOpenPart({ mesh, origin, offset, rotation, axis }, amount) {
  mesh.position.set(...origin).addScaledVector(offset, amount);
  mesh.rotation[axis] = rotation * amount;
}

export function buildPart(item) {
  const { part, at = [0, 0, 0], turn = 0, scale = 1, options, species } = item;
  const raw = new THREE.Group();
  const hinges = [];
  const opening = (item.openable ?? part !== 'windowSash') && openables[part];
  if (part === 'animal') animal(raw, species);
  else parts[part](raw, options, opening ? hinges : undefined);

  const panels = hinges.map(({ pivot, origin, offset, rotation, axis }) => {
    pivot.removeFromParent();
    pivot.position.set(0, 0, 0);
    pivot.rotation.set(0, 0, 0);
    return { mesh: bake(pivot), origin, offset: new THREE.Vector3(...offset), rotation, axis };
  });
  const object = bake(raw);
  object.position.set(...at);
  object.rotation.y = turn;
  object.scale.setScalar(scale);
  object.updateMatrixWorld();
  for (const panel of panels) {
    poseOpenPart(panel, item.initiallyOpen ? 1 : 0);
    object.add(panel.mesh);
  }
  const inspect = opening ? {
    ...opening,
    anchors: [object.localToWorld(new THREE.Vector3(...opening.anchor)).toArray()],
    ...item.inspect,
  } : item.inspect;
  return { object, panels, inspect };
}

export const species = {
  badger: {
    name: 'Badger', fur: 0x555362, light: 0xc7bcac,
    body: 'Big and heavy. Digs big holes. Can’t climb or jump high. Low, broad body, short tail and little round ears. Coarse fur with black-and-white stripes on the face.',
  },
  squirrel: {
    name: 'Squirrel', fur: 0xbf643b, light: 0xf0bd86,
    body: 'Small and light. Climbs wood, bark and frames. Doesn’t dig. Long bushy tail and red-brown fur. Big back feet, small front feet and long toes.',
  },
  hedgehog: {
    name: 'Hedgehog', fur: 0xc68860, light: 0xf2c495,
    body: 'Small and light. Can’t climb, dig or jump high. Tiny tail and spines that brush the ground. Tiny round prints.',
  },
  fox: {
    name: 'Fox', fur: 0xd47742, light: 0xf9d5a0,
    body: 'Medium-sized. Jumps high. Doesn’t climb or dig. Orange fur and a long tail with a white tip. All four paws are the same size, with four toes apiece.',
  },
  rabbit: {
    name: 'Rabbit', fur: 0xc0a79c, light: 0xf6dfc4,
    body: 'Small and light. Jumps onto chairs or low shelves. Digs burrows. Short fluffy white tail, soft grey-brown fur and long ears. Big back feet and small front feet.',
  },
  mouse: {
    name: 'Mouse', fur: 0x9c929e, light: 0xe2c1ac,
    body: 'Tiny and very light. Climbs and fits through small gaps. Doesn’t dig. Grey fur, a long thin bare tail and tiny prints.',
  },
};

export function animal(g, id, { portrait = false } = {}) {
  const { fur, light } = species[id];
  const hedgehog = id === 'hedgehog';
  const rabbit = id === 'rabbit';
  const mouse = id === 'mouse';
  const fox = id === 'fox';
  const squirrel = id === 'squirrel';
  const badger = id === 'badger';
  const head = hedgehog ? .77 : 1;
  if (!portrait) shadow(g, 0, 0, .54, .43);
  if (hedgehog) {
    mesh(g, stoneGeometry, 0x6c4844, [0, .62, -.19], [.52, .55, .51]);
    for (let i = 0; i < 16; i++) {
      const angle = i * 2.39;
      const x = Math.sin(angle) * (.32 + .08 * (i % 3));
      const y = .67 + Math.cos(angle) * .37;
      const z = -.39 + .11 * (i % 3);
      shard(g, i % 2 ? 0x9c654c : 0x805440, [x, y, z], [.135, .22, .17], [.45, 0, -.6 * x]);
    }
  }
  ball(g, fur, [0, .47, 0], [.36, .42, .30]);
  ball(g, light, [0, .47, .18], [.25, .3, .15]);
  for (const side of [-1, 1]) {
    ball(g, fur, [side * .22, .13, .17], [.17, .115, .22]);
    ball(g, fur, [side * .31, .43, .12], [.105, .21, .12], [0, 0, -side * .2]);
  }
  if (mouse) {
    const tail = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, .25, -.23), new THREE.Vector3(.54, .04, -.56), new THREE.Vector3(.68, .32, -.51),
    );
    mesh(g, new THREE.TubeGeometry(tail, 12, .035, 5, false), 0xb17e82, [0, 0, 0], [1, 1, 1]);
  }
  if (squirrel || fox || rabbit || badger) {
    const size = squirrel ? [.32, .61, .31] : fox ? [.5, .2, .2] : [.16, .18, .16];
    ball(g, rabbit ? light : fur, [.34, squirrel ? .65 : .27, -.36], size, [0, 0, -.49]);
    if (fox) ball(g, light, [.64, .15, -.34], [.23, .15, .155], [0, 0, -.49]);
  }
  ball(g, hedgehog ? light : fur, [0, head, .09], [hedgehog ? .36 : .39, .325, .33]);
  for (const side of [-1, 1]) {
    const earX = side * (mouse ? .29 : .235);
    const earY = head + (rabbit ? .494 : mouse ? .24 : .25);
    const earHeight = rabbit ? .375 : mouse ? .213 : fox ? .23 : .125;
    const earWidth = mouse ? .207 : rabbit ? .119 : .13;
    const earTilt = -side * (mouse ? .36 : .21);
    const outer = fox || squirrel ? stoneGeometry : roundGeometry;
    mesh(g, outer, fur, [earX, earY, .084], [earWidth, earHeight, .104], [0, 0, earTilt]);
    ball(g, 0xc38b85, [earX, earY, .158], [earWidth * .67, earHeight * .75, .04], [0, 0, earTilt]);
    if (badger) {
      ball(g, light, [side * .18, head + .05, .338], [.12, .25, .066], [0, 0, -side * .34]);
    }
    ball(g, light, [side * .116, head - .09, .335], [.169, .135, .117]);
    ball(g, slate, [side * .161, head + .076, .372], [.047, .058, .036]);
    ball(g, 0xfff0d7, [side * .151, head + .094, .398], [.015, .016, .012]);
  }
  ball(g, slate, [0, head - .065, hedgehog ? .511 : .442], [.072, .049, .046]);
  if (mouse || rabbit) {
    for (const side of [-1, 1]) {
      for (const rise of [-.04, .033]) {
        box(g, light, [side * .28, head - .096 + rise / 2, .4], [.18, .011, .016], [0, side * -.22, side * rise * 4]);
      }
    }
  }
}
