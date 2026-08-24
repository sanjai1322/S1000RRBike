#!/usr/bin/env node
/**
 * analyse-rig.mjs — derives every number MachineRig.tsx needs, from the GLB.
 *
 * Read-only. Nothing here is assumed: wheel radii, pivot centres, the fork
 * rake axis and the swingarm pivot are all measured from real vertex data in
 * world space, and the node -> material mapping is enumerated rather than
 * guessed.
 *
 * Run: node scripts/analyse-rig.mjs
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const GLB = path.join(ROOT, 'public', 'models', 's1000rr-desktop.glb');

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const doc = await io.read(GLB);
const root = doc.getRoot();

// --- world matrices ---------------------------------------------------------
const mul = (a, b) => {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
};
const xform = (m, v) => [
  m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
  m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
  m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
];

const world = new Map(); // Node -> matrix
const parentOf = new Map();
const walk = (node, parentMatrix, parent) => {
  const m = mul(parentMatrix, node.getMatrix());
  world.set(node, m);
  parentOf.set(node, parent);
  for (const child of node.listChildren()) walk(child, m, node);
};
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
for (const scene of root.listScenes()) for (const n of scene.listChildren()) walk(n, IDENT, null);

// --- collect world-space vertices per node ----------------------------------
const nodeData = new Map();
for (const [node, m] of world) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const verts = [];
  const prims = [];
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    if (!pos) continue;
    const idx = prim.getIndices();
    const tris = idx ? idx.getCount() / 3 : pos.getCount() / 3;
    prims.push({
      material: prim.getMaterial()?.getName() ?? '(none)',
      tris,
      first: verts.length,
      count: pos.getCount(),
    });
    const v = [0, 0, 0];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, v);
      verts.push(xform(m, v));
    }
  }
  nodeData.set(node.getName(), { verts, prims, matrix: m, node });
}

const bbox = (verts) => {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of verts)
    for (let i = 0; i < 3; i++) {
      if (p[i] < min[i]) min[i] = p[i];
      if (p[i] > max[i]) max[i] = p[i];
    }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
};
const f = (n, d = 4) => Number(n).toFixed(d);
const v3 = (p, d = 4) => '[' + p.map((x) => f(x, d)).join(', ') + ']';

// ============================================================================
console.log('\n=== 1. NODE HIERARCHY (mesh-bearing nodes) ===');
for (const [name, d] of nodeData) {
  const parent = parentOf.get(d.node);
  const m = d.matrix;
  console.log(
    name.padEnd(24) +
      ' parent=' + (parent?.getName() ?? '(scene root)').padEnd(14) +
      ' origin=' + v3([m[12], m[13], m[14]], 3),
  );
}

console.log('\n=== 2. NODE -> MATERIAL MAPPING (rig-relevant materials) ===');
const matToNodes = new Map();
for (const [name, d] of nodeData) {
  for (const p of d.prims) {
    if (!matToNodes.has(p.material)) matToNodes.set(p.material, []);
    matToNodes.get(p.material).push({ node: name, tris: p.tris });
  }
}
for (const target of [
  'bmw_m1krr_engine',
  'bmw_m1krr_brakes',
  'bmw_m1krr_gear',
  'bmw_m1krr_tyres',
  'vehicle_generic_smallspecmap [WHEEL]',
]) {
  const uses = matToNodes.get(target);
  if (!uses) {
    console.log(target + ': (not present)');
    continue;
  }
  const total = uses.reduce((s, u) => s + u.tris, 0);
  console.log(target + ' — ' + total.toLocaleString() + ' tris across ' + uses.length + ' node(s):');
  for (const u of uses) console.log('    ' + u.node.padEnd(22) + ' ' + u.tris.toLocaleString() + ' tris');
}

console.log('\n=== 3. MATERIALS ON DISC / WHEEL / FORK / SWINGARM / CHASSIS NODES ===');
for (const n of [
  'bikedisc_f',
  'bikedisc_r',
  'wheel_lf.child',
  'wheel_lr.child',
  'forks_l',
  'swingarm',
  'handlebars',
  'chassis',
]) {
  const d = nodeData.get(n);
  if (!d) {
    console.log(n + ': NOT FOUND');
    continue;
  }
  const b = bbox(d.verts);
  console.log(n + '  bbox min=' + v3(b.min) + ' max=' + v3(b.max) + ' size=' + v3(b.size));
  for (const p of d.prims) console.log('    ' + p.material.padEnd(34) + ' ' + p.tris.toLocaleString() + ' tris');
}

console.log('\n=== 4. WHEEL RADII (derived from world bbox) ===');
for (const [key, n] of [
  ['front', 'wheel_lf.child'],
  ['rear', 'wheel_lr.child'],
]) {
  const d = nodeData.get(n);
  const b = bbox(d.verts);
  const rY = (b.max[1] - b.min[1]) / 2;
  const rZ = (b.max[2] - b.min[2]) / 2;
  const axleY = (b.max[1] + b.min[1]) / 2;
  const axleZ = (b.max[2] + b.min[2]) / 2;
  console.log(key + ': radiusY=' + f(rY) + ' radiusZ=' + f(rZ) + ' axle(bbox centre)= Y ' + f(axleY) + ' Z ' + f(axleZ));
  console.log(
    '       node origin = Y ' + f(d.matrix[13]) + ' Z ' + f(d.matrix[14]) +
      '  |  origin-vs-axle delta = Y ' + f(d.matrix[13] - axleY) + ' Z ' + f(d.matrix[14] - axleZ),
  );
  console.log('       bottom of tyre Y = ' + f(b.min[1]) + ' (ground plane is Y=0)');
}

console.log('\n=== 5. DISC PIVOTS ===');
for (const [key, n] of [
  ['front', 'bikedisc_f'],
  ['rear', 'bikedisc_r'],
]) {
  const d = nodeData.get(n);
  const b = bbox(d.verts);
  const cY = (b.max[1] + b.min[1]) / 2;
  const cZ = (b.max[2] + b.min[2]) / 2;
  console.log(
    key + ' disc: bbox centre Y ' + f(cY) + ' Z ' + f(cZ) +
      ' | node origin Y ' + f(d.matrix[13]) + ' Z ' + f(d.matrix[14]) +
      ' | delta Y ' + f(d.matrix[13] - cY) + ' Z ' + f(d.matrix[14] - cZ),
  );
  console.log('       outer radius (Y extent/2) = ' + f((b.max[1] - b.min[1]) / 2));
}

console.log('\n=== 6. FORK AXIS — slice-centroid regression on the fork tubes ===');
{
  const d = nodeData.get('forks_l');
  const tube = d.prims.find((p) => p.material === 'bmw_m1krr_engine');
  if (!tube) {
    console.log('  no bmw_m1krr_engine primitive on forks_l');
  } else {
    const verts = d.verts.slice(tube.first, tube.first + tube.count);
    const b = bbox(verts);
    console.log('  fork-tube submesh bbox min=' + v3(b.min) + ' max=' + v3(b.max));
    const SLICES = 24;
    const y0 = b.min[1];
    const y1 = b.max[1];
    const rows = [];
    for (let s = 0; s < SLICES; s++) {
      const lo = y0 + ((y1 - y0) * s) / SLICES;
      const hi = y0 + ((y1 - y0) * (s + 1)) / SLICES;
      let sz = 0;
      let n = 0;
      for (const p of verts)
        if (p[1] >= lo && p[1] < hi) {
          sz += p[2];
          n++;
        }
      if (n > 20) rows.push({ y: (lo + hi) / 2, z: sz / n, n });
    }
    const trimmed = rows.slice(Math.floor(rows.length * 0.2), Math.ceil(rows.length * 0.8));
    const n = trimmed.length;
    const my = trimmed.reduce((s, r) => s + r.y, 0) / n;
    const mz = trimmed.reduce((s, r) => s + r.z, 0) / n;
    let num = 0;
    let den = 0;
    for (const r of trimmed) {
      num += (r.y - my) * (r.z - mz);
      den += (r.y - my) ** 2;
    }
    const slope = num / den;
    const rakeDeg = (Math.atan(slope) * 180) / Math.PI;
    console.log('  slices used: ' + n + ' of ' + rows.length);
    for (const r of trimmed) console.log('     y=' + f(r.y, 3) + ' z=' + f(r.z, 4) + ' (n=' + r.n + ')');
    console.log('  dz/dy = ' + f(slope) + '  =>  rake = ' + f(rakeDeg, 2) + ' deg from vertical (+ve = top leans rearward)');
    const th = Math.atan(slope);
    console.log('  unit axis (up the fork) = ' + v3([0, Math.cos(th), Math.sin(th)]));
  }
}

console.log('\n=== 7. SWINGARM PIVOT ===');
{
  const d = nodeData.get('swingarm');
  const b = bbox(d.verts);
  console.log('  bbox min=' + v3(b.min) + ' max=' + v3(b.max));
  console.log('  node origin=' + v3([d.matrix[12], d.matrix[13], d.matrix[14]]));
  const zCut = b.min[2] + (b.max[2] - b.min[2]) * 0.04;
  let sy = 0;
  let sz = 0;
  let k = 0;
  for (const p of d.verts)
    if (p[2] <= zCut) {
      sy += p[1];
      sz += p[2];
      k++;
    }
  console.log('  leading-edge boss (Z <= ' + f(zCut) + ', ' + k + ' verts): Y ' + f(sy / k) + ' Z ' + f(sz / k));
  const zCutR = b.max[2] - (b.max[2] - b.min[2]) * 0.04;
  let sy2 = 0;
  let k2 = 0;
  for (const p of d.verts)
    if (p[2] >= zCutR) {
      sy2 += p[1];
      k2++;
    }
  console.log('  trailing end (Z >= ' + f(zCutR) + '): Y ' + f(sy2 / k2) + '  => arm Z span ~' + f(b.max[2] - b.min[2]));
}

console.log('\n=== 8. HANDLEBAR / STEERING NODE ===');
{
  const d = nodeData.get('handlebars');
  const b = bbox(d.verts);
  console.log('  bbox min=' + v3(b.min) + ' max=' + v3(b.max));
  console.log('  node origin=' + v3([d.matrix[12], d.matrix[13], d.matrix[14]]));
}

console.log('\n=== 9. LEAN CLEARANCE — rotate about the contact line (X=0, Y=0) ===');
{
  let count = 0;
  for (const [, d] of nodeData) count += d.verts.length;
  console.log('  ' + count.toLocaleString() + ' vertices considered');
  const tyreVerts = [...nodeData.get('wheel_lf.child').verts, ...nodeData.get('wheel_lr.child').verts];
  for (const deg of [0, 20, 35, 45, 50, 53, 55, 58, 60]) {
    const t = (deg * Math.PI) / 180;
    const c = Math.cos(t);
    const s = Math.sin(t);
    let minY = Infinity;
    let who = '';
    for (const [name, d] of nodeData) {
      for (const p of d.verts) {
        const y = p[1] * c - p[0] * s;
        if (y < minY) {
          minY = y;
          who = name;
        }
      }
    }
    let tyreMin = Infinity;
    for (const p of tyreVerts) {
      const y = p[1] * c - p[0] * s;
      if (y < tyreMin) tyreMin = y;
    }
    console.log(
      '  lean ' + String(deg).padStart(2) + ' deg: lowest point Y=' + f(minY) + ' on "' + who +
        '" | lowest tyre point Y=' + f(tyreMin),
    );
  }
}

console.log('\n=== 10. LEAN LIFT CURVE + HARD-PART CLEARANCE ===');
// The tyres are modelled as square-shouldered cylinders (front X span 0.120 m,
// rear 0.229 m) with no crown radius, so rotating about the contact line digs
// the outer shoulder into the ground. A real square-shouldered tyre rides UP
// on its shoulder instead. Derive that lift directly: for each lean angle,
// lift = -min(rotated tyre Y), which makes the tyre exactly kiss Y=0.
{
  const tyreVerts = [];
  for (const n of ['wheel_lf.child', 'wheel_lr.child']) {
    const d = nodeData.get(n);
    const tyrePrims = d.prims.filter((p) => p.material === 'bmw_m1krr_tyres');
    for (const p of tyrePrims) tyreVerts.push(...d.verts.slice(p.first, p.first + p.count));
  }
  console.log('  tyre-only vertices: ' + tyreVerts.length.toLocaleString());
  const nonTyre = [];
  for (const [name, d] of nodeData) {
    for (const p of d.prims) {
      if (p.material === 'bmw_m1krr_tyres') continue;
      for (const v of d.verts.slice(p.first, p.first + p.count)) nonTyre.push([v, name]);
    }
  }
  console.log('  non-tyre vertices:  ' + nonTyre.length.toLocaleString());
  console.log('  lean   lift(m)   hard-part clearance above ground (m)   first to touch');
  for (const deg of [0, 10, 20, 30, 40, 45, 50, 52, 54, 56, 58, 60, 62]) {
    for (const sign of [1, -1]) {
      const t = (sign * deg * Math.PI) / 180;
      const c = Math.cos(t);
      const s = Math.sin(t);
      let tyreMin = Infinity;
      for (const p of tyreVerts) {
        const y = p[1] * c - p[0] * s;
        if (y < tyreMin) tyreMin = y;
      }
      const lift = -tyreMin;
      let hardMin = Infinity;
      let who = '';
      for (const [p, name] of nonTyre) {
        const y = p[1] * c - p[0] * s + lift;
        if (y < hardMin) {
          hardMin = y;
          who = name;
        }
      }
      const dir = sign > 0 ? 'X-down' : 'X-up  ';
      console.log(
        '  ' + String(deg).padStart(2) + ' ' + dir + '  lift=' + f(lift, 4) +
          '   clearance=' + f(hardMin, 4) + '   ' + who,
      );
      if (deg === 0) break;
    }
  }
}

console.log('\n=== 11. LIFT TABLE (paste into src/config/rig.ts) ===');
{
  const tyreVerts = [];
  for (const n of ['wheel_lf.child', 'wheel_lr.child']) {
    const d = nodeData.get(n);
    for (const p of d.prims.filter((q) => q.material === 'bmw_m1krr_tyres'))
      tyreVerts.push(...d.verts.slice(p.first, p.first + p.count));
  }
  const STEP = 3;
  const out = [];
  for (let deg = 0; deg <= 60; deg += STEP) {
    // Worst case of the two lean directions, so one table serves both.
    let worst = 0;
    for (const sign of [1, -1]) {
      const t = (sign * deg * Math.PI) / 180;
      const c = Math.cos(t);
      const s = Math.sin(t);
      let m = Infinity;
      for (const p of tyreVerts) {
        const y = p[1] * c - p[0] * s;
        if (y < m) m = y;
      }
      worst = Math.max(worst, -m);
    }
    out.push(Number(worst.toFixed(5)));
  }
  console.log('  stepDeg: ' + STEP);
  console.log('  lift: [' + out.join(', ') + ']');
  // Residual check: interpolating the table vs the true value at odd angles.
  let maxErr = 0;
  for (let deg = 0; deg <= 60; deg += 1) {
    const i = Math.min(out.length - 2, Math.floor(deg / STEP));
    const u = (deg - i * STEP) / STEP;
    const approx = out[i] + (out[i + 1] - out[i]) * u;
    let worst = 0;
    for (const sign of [1, -1]) {
      const t = (sign * deg * Math.PI) / 180;
      const c = Math.cos(t);
      const s = Math.sin(t);
      let m = Infinity;
      for (const p of tyreVerts) {
        const y = p[1] * c - p[0] * s;
        if (y < m) m = y;
      }
      worst = Math.max(worst, -m);
    }
    maxErr = Math.max(maxErr, Math.abs(approx - worst));
  }
  console.log('  max interpolation error vs true tyre geometry: ' + f(maxErr, 6) + ' m');
}
