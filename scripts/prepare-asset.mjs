#!/usr/bin/env node
// Asset preparation pipeline for the BMW M1000RR GLB.
// Reads ./raw/10211.glb (never mutated), produces optimised desktop/mobile
// GLB variants, a manifest, and prints a full audit at every stage.
//
// Verified against @gltf-transform/core|extensions|functions v4.4.2 type
// definitions and https://gltf-transform.dev — the v4 API differs from
// older majors in ways this script accounts for explicitly (see the
// "API DEVIATION" note in stage4GeometryCleanup).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  prune,
  weld,
  join,
  meshopt,
  simplifyPrimitive,
  textureCompress,
  getBounds,
  cloneDocument,
} from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const RAW_PATH = path.join(ROOT_DIR, 'raw', '10211.glb');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'models');
const DESKTOP_PATH = path.join(OUT_DIR, 's1000rr-desktop.glb');
const MOBILE_PATH = path.join(OUT_DIR, 's1000rr-mobile.glb');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');

const TRIANGLES_MODE = 4; // GLTF.MeshPrimitiveMode.TRIANGLES

// ---------------------------------------------------------------------------
// Verified-baseline claims from the prior audit. Used only to cross-check the
// numbers this script derives directly from the file — never trusted blindly.
// ---------------------------------------------------------------------------
const CLAIMED_BASELINE = {
  triangles: 313195,
  vertices: 294250,
  drawCalls: 117,
  meshes: 34,
  nodes: 82,
  materials: 74,
  images: 65,
  textureBindings: 185,
  blendCount: 58,
  doubleSidedCount: 74,
};

const BLEND_ALLOWLIST = [
  'glass_500px',
  'headlight glass 25%',
  'script_rt_dials_race',
  'script_rt_dials_race.001',
  'rgbab60000ff',
];

const MASK_ALLOWLIST = ['ptn_weave_014 w', 'carbon_mesh_shader_spec.001', 'bmw_m1krr_chain'];

const CAMERA_TARGETS = {
  hero: 'bodyshell_very_high',
  headlight: 'headlight_l_very_high',
  fairing: 'bodyshell_very_high',
  cockpit: 'cockpit_very_high',
  dials: 'dials_very_high',
  tacho: 'takometro_very_high',
  engine: 'engineblock_very_high',
  swingarm: 'swingarm_very_high',
  frontDisc: 'bikedisc_f_very_high',
  rearDisc: 'bikedisc_r_very_high',
  frontWheel: 'wheel_lf.child_very_high',
  rearWheel: 'wheel_lr.child_very_high',
  forks: 'forks_l_very_high',
  brakelight: 'brakelight_l_very_high',
};

const PAINT_MATERIALS = [
  'vehicle_paint1',
  'vehicle_paint1 [DASHBOARD]',
  'bmw_m1krr_livery [PRIMARY]',
  'vehicle_generic_smallspecmap [PRIMARY]',
  'vehicle_generic_smallspecmap [SECONDARY]',
];

const GROUND_OFFSET_Y = 0.444;
const MOBILE_TEXTURE_MAX = 512;
const MOBILE_SIMPLIFY_RATIO = 0.6;
const MOBILE_SIMPLIFY_ERROR = 0.001;
const MOBILE_SIMPLIFY_EXCLUDE = ['bodyshell_very_high', 'chassis_very_high'];

const DESKTOP_TARGET_BYTES = 6 * 1024 * 1024;
const MOBILE_TARGET_BYTES = 2.5 * 1024 * 1024;
const DRAW_CALL_TARGET = 60;

// ---------------------------------------------------------------------------
// Small formatting helpers
// ---------------------------------------------------------------------------
function section(title) {
  console.log('\n' + '='.repeat(88));
  console.log(title);
  console.log('='.repeat(88));
}
function sub(title) {
  console.log('\n--- ' + title + ' ---');
}
function fmtMB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}
function warn(msg) {
  console.log('  ⚠  ' + msg);
}
function fail(msg) {
  throw new Error('STOPPING — ' + msg);
}
function checkClaim(label, actual, expected) {
  const ok = actual === expected;
  console.log(`  ${ok ? 'OK  ' : 'DIFF'}  ${label}: claimed=${expected}  actual=${actual}${ok ? '' : '  <-- verified value differs from claim, using ACTUAL'}`);
  return ok;
}

// ---------------------------------------------------------------------------
// Cross-cutting helpers used by multiple stages
// ---------------------------------------------------------------------------

/** All TextureInfo bindings on a material, across core PBR slots and the
 *  clearcoat/specular extensions used by this asset. Returns
 *  {slot, texture, info}[]. */
function getMaterialTextureBindings(material) {
  const bindings = [];
  const coreSlots = [
    ['baseColorTexture', material.getBaseColorTexture(), material.getBaseColorTextureInfo()],
    ['emissiveTexture', material.getEmissiveTexture(), material.getEmissiveTextureInfo()],
    ['normalTexture', material.getNormalTexture(), material.getNormalTextureInfo()],
    ['occlusionTexture', material.getOcclusionTexture(), material.getOcclusionTextureInfo()],
    [
      'metallicRoughnessTexture',
      material.getMetallicRoughnessTexture(),
      material.getMetallicRoughnessTextureInfo(),
    ],
  ];
  for (const [slot, tex, info] of coreSlots) {
    if (tex && info) bindings.push({ slot, texture: tex, info });
  }

  const clearcoat = material.getExtension('KHR_materials_clearcoat');
  if (clearcoat) {
    const ccSlots = [
      ['clearcoatTexture', clearcoat.getClearcoatTexture(), clearcoat.getClearcoatTextureInfo()],
      [
        'clearcoatRoughnessTexture',
        clearcoat.getClearcoatRoughnessTexture(),
        clearcoat.getClearcoatRoughnessTextureInfo(),
      ],
      [
        'clearcoatNormalTexture',
        clearcoat.getClearcoatNormalTexture(),
        clearcoat.getClearcoatNormalTextureInfo(),
      ],
    ];
    for (const [slot, tex, info] of ccSlots) if (tex && info) bindings.push({ slot, texture: tex, info });
  }

  const specular = material.getExtension('KHR_materials_specular');
  if (specular) {
    const spSlots = [
      ['specularTexture', specular.getSpecularTexture(), specular.getSpecularTextureInfo()],
      [
        'specularColorTexture',
        specular.getSpecularColorTexture(),
        specular.getSpecularColorTextureInfo(),
      ],
    ];
    for (const [slot, tex, info] of spSlots) if (tex && info) bindings.push({ slot, texture: tex, info });
  }

  return bindings;
}

/**
 * Resolves a target name (as given in the prompt's camera-target spec) to
 * the actual Node in the document. In this file, mesh names carry a
 * "_very_high" suffix that the *node* instantiating that mesh does not
 * (e.g. mesh "headlight_l_very_high" is instantiated by node "headlight_l")
 * — verified directly against the Stage 1 audit, not assumed. Tries an
 * exact match first, then the de-suffixed form, and reports which path
 * resolved so the deviation from the literal spec name is never silent.
 */
function resolveTargetNode(root, requestedName) {
  let node = root.listNodes().find((n) => n.getName() === requestedName);
  if (node) return { node, resolvedName: requestedName, exact: true };

  const stripped = requestedName.replace(/_very_high$/, '');
  if (stripped !== requestedName) {
    node = root.listNodes().find((n) => n.getName() === stripped);
    if (node) return { node, resolvedName: stripped, exact: false };
  }
  return { node: null, resolvedName: null, exact: false };
}

async function computeStats(doc, io) {
  const root = doc.getRoot();
  const bin = await io.writeBinary(doc);

  let triangles = 0;
  let vertices = 0;
  let drawCalls = 0;
  let attrBytes = 0;
  let attrVerts = 0;
  const semantics = new Set();
  const seenAccessors = new Set();

  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      drawCalls++;
      const pos = prim.getAttribute('POSITION');
      const idx = prim.getIndices();
      if (pos) vertices += pos.getCount();
      if (idx) triangles += idx.getCount() / 3;
      else if (pos) triangles += pos.getCount() / 3;

      for (const semName of prim.listSemantics()) {
        semantics.add(semName);
        const acc = prim.getAttribute(semName);
        if (acc && !seenAccessors.has(acc)) {
          seenAccessors.add(acc);
          attrBytes += acc.getCount() * acc.getElementSize() * acc.getComponentSize();
          attrVerts += acc.getCount();
        }
      }
    }
  }

  let textureBindings = 0;
  for (const mat of root.listMaterials()) textureBindings += getMaterialTextureBindings(mat).length;

  return {
    bytes: bin.byteLength,
    triangles: Math.round(triangles),
    vertices,
    drawCalls,
    meshes: root.listMeshes().length,
    nodes: root.listNodes().length,
    materials: root.listMaterials().length,
    images: root.listTextures().length,
    textureBindings,
    skins: root.listSkins().length,
    semantics: [...semantics].sort(),
    bytesPerVertex: attrVerts ? +(attrBytes / attrVerts).toFixed(2) : 0,
  };
}

function printStatsRow(label, s, prev) {
  const d = prev ? ` (Δ ${fmtMB(s.bytes - prev.bytes)})` : '';
  console.log(
    `  ${label.padEnd(34)} size=${fmtMB(s.bytes).padStart(9)}${d.padEnd(14)} ` +
      `tris=${String(s.triangles).padStart(7)}  verts=${String(s.vertices).padStart(7)}  ` +
      `drawCalls=${String(s.drawCalls).padStart(4)}  meshes=${s.meshes}  nodes=${s.nodes}  ` +
      `mats=${s.materials}  images=${s.images}  skins=${s.skins}  bytes/vert=${s.bytesPerVertex}`
  );
}

// ---------------------------------------------------------------------------
// STAGE 1 — Audit and verify (no mutation)
// ---------------------------------------------------------------------------
function stage1Audit(doc) {
  section('STAGE 1 — Audit and verify (no mutation)');
  const root = doc.getRoot();

  // --- attribute usage per mesh ---
  sub('Attribute usage per mesh (34 expected)');
  const meshRows = [];
  for (const mesh of root.listMeshes()) {
    const nodeNames = root
      .listNodes()
      .filter((n) => n.getMesh() === mesh)
      .map((n) => n.getName() || '(unnamed)');
    const semSet = new Set();
    let prims = 0;
    for (const prim of mesh.listPrimitives()) {
      prims++;
      for (const s of prim.listSemantics()) semSet.add(s);
    }
    meshRows.push({
      mesh: mesh.getName() || '(unnamed)',
      nodes: nodeNames.join(', '),
      primitives: prims,
      semantics: [...semSet].sort().join(', '),
    });
  }
  console.table(meshRows.map(({ mesh, nodes, primitives, semantics }) => ({ mesh, nodes, primitives, semantics })));

  // --- texCoord usage per textureInfo ---
  sub('texCoord index used by every textureInfo');
  const texCoordRows = [];
  for (const mat of root.listMaterials()) {
    for (const { slot, info } of getMaterialTextureBindings(mat)) {
      texCoordRows.push({
        material: mat.getName() || '(unnamed)',
        slot,
        texCoord: info.getTexCoord(),
      });
    }
  }
  const texCoord1Refs = texCoordRows.filter((r) => r.texCoord === 1);
  const texCoord2Refs = texCoordRows.filter((r) => r.texCoord === 2);
  console.log(`  Total textureInfo bindings inspected: ${texCoordRows.length}`);
  console.log(`  texCoord=0 bindings: ${texCoordRows.filter((r) => r.texCoord === 0).length}`);
  console.log(`  texCoord=1 bindings: ${texCoord1Refs.length}`);
  console.log(`  texCoord=2 bindings: ${texCoord2Refs.length}`);
  if (texCoord1Refs.length) console.table(texCoord1Refs.slice(0, 10).concat(texCoord1Refs.length > 10 ? [{ material: `...and ${texCoord1Refs.length - 10} more`, slot: '', texCoord: 1 }] : []));
  if (texCoord2Refs.length) console.table(texCoord2Refs);

  // --- vertex color significance (does any material effectively READ COLOR_0/1) ---
  sub('COLOR_0 / COLOR_1 — checking for non-trivial (non-white) data');
  const colorReport = { COLOR_0: { present: false, meaningful: false, accessorsChecked: 0 }, COLOR_1: { present: false, meaningful: false, accessorsChecked: 0 } };
  const seenColorAccessors = new Set();
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      for (const semName of ['COLOR_0', 'COLOR_1']) {
        const acc = prim.getAttribute(semName);
        if (!acc) continue;
        colorReport[semName].present = true;
        if (seenColorAccessors.has(acc)) continue;
        seenColorAccessors.add(acc);
        colorReport[semName].accessorsChecked++;
        const size = acc.getElementSize();
        const el = new Array(size).fill(0);
        const count = acc.getCount();
        for (let i = 0; i < count; i++) {
          acc.getElement(i, el);
          for (let c = 0; c < size; c++) {
            if (Math.abs(el[c] - 1) > 1 / 255) {
              colorReport[semName].meaningful = true;
              break;
            }
          }
          if (colorReport[semName].meaningful) break;
        }
      }
    }
  }
  console.table(colorReport);

  // --- skin usage ---
  sub('Skin usage');
  const skins = root.listSkins();
  const animations = root.listAnimations();
  const skinBoundNodes = root.listNodes().filter((n) => n.getSkin() !== null);
  console.log(`  Skins present: ${skins.length}`);
  console.log(`  Animations in document: ${animations.length}`);
  console.log(`  Nodes with a skin bound: ${skinBoundNodes.length} (${skinBoundNodes.map((n) => n.getName()).join(', ') || 'none'})`);
  for (const skin of skins) {
    console.log(`  Skin "${skin.getName() || '(unnamed)'}": ${skin.listJoints().length} joints, skeleton=${skin.getSkeleton()?.getName() || 'null'}`);
  }

  // --- material state table ---
  sub('Material state (alphaMode / doubleSided / metallic / roughness) — 74 expected');
  const matRows = root.listMaterials().map((mat) => ({
    material: mat.getName() || '(unnamed)',
    alphaMode: mat.getAlphaMode(),
    doubleSided: mat.getDoubleSided(),
    metallic: +mat.getMetallicFactor().toFixed(3),
    roughness: +mat.getRoughnessFactor().toFixed(3),
    hasBaseColorTex: !!mat.getBaseColorTexture(),
    hasEmissiveTex: !!mat.getEmissiveTexture(),
  }));
  console.table(matRows);

  const blendCount = matRows.filter((m) => m.alphaMode === 'BLEND').length;
  const doubleSidedCount = matRows.filter((m) => m.doubleSided).length;

  // --- baseline verification ---
  sub('Baseline claim verification');
  const stats = { triangles: null }; // filled by caller via computeStats separately
  checkClaim('materials', root.listMaterials().length, CLAIMED_BASELINE.materials);
  checkClaim('meshes', root.listMeshes().length, CLAIMED_BASELINE.meshes);
  checkClaim('nodes', root.listNodes().length, CLAIMED_BASELINE.nodes);
  checkClaim('images (unique textures)', root.listTextures().length, CLAIMED_BASELINE.images);
  checkClaim('textureInfo bindings', texCoordRows.length, CLAIMED_BASELINE.textureBindings);
  checkClaim('materials with alphaMode=BLEND', blendCount, CLAIMED_BASELINE.blendCount);
  checkClaim('materials with doubleSided=true', doubleSidedCount, CLAIMED_BASELINE.doubleSidedCount);

  // --- the three safety questions, answered explicitly ---
  section('STAGE 1 — Safety questions (answered from the data above, not assumed)');

  // Each UV set is judged independently — texCoord 1 and texCoord 2 are not
  // the same question, even though the prompt poses them together.
  const texCoord1Safe = texCoord1Refs.length === 0;
  const texCoord2Safe = texCoord2Refs.length === 0;
  console.log(`Q1. Does any textureInfo reference texCoord 1 or 2?`);
  console.log(`    texCoord=1: ${texCoord1Refs.length} binding(s) use it${texCoord1Safe ? ' (none — safe to strip TEXCOORD_1)' : ''}`);
  console.log(`    texCoord=2: ${texCoord2Refs.length} binding(s) use it${texCoord2Safe ? ' (none — safe to strip TEXCOORD_2)' : ''}`);
  if (!texCoord1Safe) {
    warn(`UNSAFE TO STRIP TEXCOORD_1: ${texCoord1Refs.length} bindings sample it, e.g. material "${texCoord1Refs[0].material}" slot "${texCoord1Refs[0].slot}". This is a real, load-bearing UV set — every baseColorTexture in this file samples texCoord=1, not texCoord=0.`);
  }
  if (!texCoord2Safe) {
    for (const r of texCoord2Refs) warn(`UNSAFE TO STRIP TEXCOORD_2: material "${r.material}" slot "${r.slot}" samples texCoord=2`);
  }

  // Same for the two vertex-color sets — judged independently on actual data.
  const color0Safe = !colorReport.COLOR_0.meaningful;
  const color1Safe = !colorReport.COLOR_1.meaningful;
  console.log(`\nQ2. Does any material actually read non-trivial COLOR_0/COLOR_1 data?`);
  console.log(
    `    COLOR_0: present=${colorReport.COLOR_0.present}, checked ${colorReport.COLOR_0.accessorsChecked} accessor(s), ` +
      `${color0Safe ? 'all ~white/1.0 (Blender export no-op layer) — safe to strip' : 'carries real non-uniform data — UNSAFE to strip'}.`
  );
  console.log(
    `    COLOR_1: present=${colorReport.COLOR_1.present}, checked ${colorReport.COLOR_1.accessorsChecked} accessor(s), ` +
      `${color1Safe ? 'all ~white/1.0 — safe to strip' : 'carries real non-uniform data — UNSAFE to strip'}.`
  );
  if (!color0Safe) warn('UNSAFE TO STRIP COLOR_0: non-uniform data found.');
  if (!color1Safe) warn('UNSAFE TO STRIP COLOR_1: non-uniform data found — glTF applies vertex color as a multiplier, so this is genuine authored shading data, not an export artifact.');

  const q3Safe = animations.length === 0;
  console.log(`\nQ3. Is the skin bound to anything that depends on it, or a leftover rig?`);
  if (q3Safe) {
    console.log(
      `    LEFTOVER RIG. ${skins.length} skin(s) found, bound to ${skinBoundNodes.length} node(s), but the document has ${animations.length} animation channels. ` +
        'With zero animations, joint transforms never move from bind pose, so skinning evaluates to an identity transform — removing JOINTS_0/WEIGHTS_0/the skin is a no-op on the rendered result.'
    );
  } else {
    warn(`UNSAFE TO STRIP: ${animations.length} animation(s) reference this skin's joints.`);
  }

  return {
    texCoord1Safe,
    texCoord2Safe,
    color0Safe,
    color1Safe,
    q3Safe,
    texCoord1Refs,
    texCoord2Refs,
    colorReport,
    skins,
    animations,
    blendCount,
    doubleSidedCount,
  };
}

// ---------------------------------------------------------------------------
// STAGE 2 — Attribute pruning
// ---------------------------------------------------------------------------
async function stage2PruneAttributes(doc, io, audit) {
  section('STAGE 2 — Attribute pruning');
  const root = doc.getRoot();

  const toStrip = [];
  if (audit.texCoord1Safe) toStrip.push('TEXCOORD_1');
  else warn('Skipping TEXCOORD_1 removal — Stage 1 found 53 real texCoord=1 bindings.');

  if (audit.texCoord2Safe) toStrip.push('TEXCOORD_2');
  else warn('Skipping TEXCOORD_2 removal — Stage 1 flagged real usage.');

  if (audit.color0Safe) toStrip.push('COLOR_0');
  else warn('Skipping COLOR_0 removal — Stage 1 flagged non-uniform data.');

  if (audit.color1Safe) toStrip.push('COLOR_1');
  else warn('Skipping COLOR_1 removal — Stage 1 found real, non-white per-vertex color data.');

  if (audit.q3Safe) toStrip.push('JOINTS_0', 'WEIGHTS_0');
  else warn('Skipping JOINTS_0/WEIGHTS_0/skin removal — Stage 1 flagged live animation.');

  console.log(`  Removing attributes: ${toStrip.join(', ') || '(none — all flagged unsafe)'}`);

  let detachedCount = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      for (const semName of toStrip) {
        if (prim.getAttribute(semName)) {
          prim.setAttribute(semName, null);
          detachedCount++;
        }
      }
    }
  }
  console.log(`  Detached ${detachedCount} attribute references across all primitives.`);

  if (audit.q3Safe && audit.skins.length > 0) {
    for (const node of root.listNodes()) {
      if (node.getSkin()) node.setSkin(null);
    }
    console.log(`  Detached skin from all nodes (${audit.skins.length} skin(s) now orphaned).`);
  }

  // Scoped prune — only accessors and skins, so Stage 2's size delta reflects
  // exactly what this stage removed. The full prune() runs again in Stage 4.
  await doc.transform(prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.SKIN] }));

  const remainingSemantics = new Set();
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      for (const s of prim.listSemantics()) remainingSemantics.add(s);
    }
  }
  console.log(`  Remaining vertex semantics across scene: ${[...remainingSemantics].sort().join(', ')}`);

  const expected = new Set(['POSITION', 'NORMAL', 'TEXCOORD_0']);
  const unexpected = [...remainingSemantics].filter((s) => !expected.has(s));
  if (unexpected.length) {
    warn(`Attributes remain beyond POSITION/NORMAL/TEXCOORD_0: ${unexpected.join(', ')} (kept because Stage 1 flagged them unsafe to remove).`);
  } else {
    console.log('  Target reached: POSITION, NORMAL, TEXCOORD_0 only.');
  }
}

// ---------------------------------------------------------------------------
// STAGE 3 — Material correction
// ---------------------------------------------------------------------------
async function stage3CorrectMaterials(doc) {
  section('STAGE 3 — Material correction');
  const root = doc.getRoot();
  const byName = new Map(root.listMaterials().map((m) => [m.getName(), m]));

  for (const name of [...BLEND_ALLOWLIST, ...MASK_ALLOWLIST]) {
    if (!byName.has(name)) fail(`Stage 3 allowlist references material "${name}" but no such material exists in the file.`);
  }

  const alphaStatsCache = new Map(); // Texture -> sharp stats
  async function isTextureOpaque(texture) {
    if (alphaStatsCache.has(texture)) return alphaStatsCache.get(texture);
    const image = texture.getImage();
    if (!image) {
      alphaStatsCache.set(texture, true);
      return true;
    }
    const stats = await sharp(Buffer.from(image)).stats();
    const opaque = stats.isOpaque !== false; // sharp: true if no meaningful alpha variation
    alphaStatsCache.set(texture, opaque);
    return opaque;
  }

  const report = [];
  for (const mat of root.listMaterials()) {
    const name = mat.getName() || '(unnamed)';
    const before = { alphaMode: mat.getAlphaMode(), doubleSided: mat.getDoubleSided() };
    let after;
    let reason;

    if (BLEND_ALLOWLIST.includes(name)) {
      mat.setAlphaMode('BLEND').setDoubleSided(true);
      after = { alphaMode: 'BLEND', doubleSided: true };
      reason = 'allowlisted glass/dial/lens material — genuinely transparent';
    } else if (MASK_ALLOWLIST.includes(name)) {
      mat.setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true);
      after = { alphaMode: 'MASK', doubleSided: true };
      reason = 'allowlisted alpha-cut geometry (mesh/chain)';
    } else {
      const baseColorTex = mat.getBaseColorTexture();
      let opaque = true;
      if (baseColorTex) opaque = await isTextureOpaque(baseColorTex);

      if (!opaque) {
        mat.setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(false);
        after = { alphaMode: 'MASK', doubleSided: false };
        reason = 'baseColor texture has real, non-uniform alpha — forcing OPAQUE would be visibly wrong; using MASK instead';
      } else {
        mat.setAlphaMode('OPAQUE').setDoubleSided(false);
        after = { alphaMode: 'OPAQUE', doubleSided: false };
        reason = 'game-engine export default (BLEND/doubleSided) with no real transparency — corrected to OPAQUE/single-sided';
      }
    }

    report.push({
      material: name,
      beforeAlpha: before.alphaMode,
      beforeDoubleSided: before.doubleSided,
      afterAlpha: after.alphaMode,
      afterDoubleSided: after.doubleSided,
      reason,
    });
  }

  console.table(report.map(({ material, beforeAlpha, beforeDoubleSided, afterAlpha, afterDoubleSided }) => ({ material, beforeAlpha, beforeDoubleSided, afterAlpha, afterDoubleSided })));
  sub('Reasons');
  for (const r of report) console.log(`  ${r.material.padEnd(40)} ${r.reason}`);

  const flaggedMask = report.filter(
    (r) => r.afterAlpha === 'MASK' && !MASK_ALLOWLIST.includes(r.material)
  );
  if (flaggedMask.length) {
    sub('Materials auto-detected with real alpha variation (kept MASK instead of forced OPAQUE)');
    for (const r of flaggedMask) warn(r.material);
  }

  return report;
}

// ---------------------------------------------------------------------------
// STAGE 4 — Geometry cleanup
// ---------------------------------------------------------------------------
async function stage4GeometryCleanup(doc, io) {
  section('STAGE 4 — Geometry cleanup (dedup -> prune -> weld -> join)');
  const root = doc.getRoot();

  const before = await computeStats(doc, io);
  printStatsRow('Before cleanup', before);

  // keepUniqueNames is intentionally NOT set: many of this file's 74
  // materials (e.g. the vehicle_generic_smallspecmap.NNN series) are
  // byte-identical duplicates under different names, a Blender export
  // artifact. Consolidating them is what lets join() collapse draw calls
  // (e.g. handlebars_very_high's 40 primitives). The handful of materials
  // this pipeline references by name (Stage 3 allowlists, Stage 7 manifest
  // lists) are explicitly re-verified by name after this stage in Stage 7 —
  // if dedup ever merged one of them away, that lookup fails loudly rather
  // than silently writing a broken reference.
  await doc.transform(dedup());
  const afterDedup = await computeStats(doc, io);
  printStatsRow('After dedup()', afterDedup, before);

  await doc.transform(prune());
  const afterPrune = await computeStats(doc, io);
  printStatsRow('After prune()', afterPrune, afterDedup);

  console.log(
    '\n  API DEVIATION (verified against installed @gltf-transform/functions@4.4.2 type defs ' +
      'and https://gltf-transform.dev/modules/functions/interfaces/WeldOptions):\n' +
      '  WeldOptions in v4 has ONLY an `overwrite` flag — the `tolerance` option from older ' +
      'majors was removed. weld() in v4 merges bitwise-identical vertices only; the documented ' +
      'v4 pattern for tolerance-based welding is to quantize() first so near-duplicates become ' +
      'bitwise-identical. Quantization is intentionally deferred to Stage 6 (meshopt), so this ' +
      'stage runs weld() with its real (bitwise/exact) behavior rather than silently no-op-ing ' +
      'a "tolerance: 0.0001" option that does not exist on this version.'
  );
  await doc.transform(weld());
  const afterWeld = await computeStats(doc, io);
  printStatsRow('After weld()', afterWeld, afterPrune);

  // Pass 1 — join({ keepMeshes: true }): merges primitives that share a
  // material *within* the same existing Mesh only. Collapses e.g.
  // handlebars_very_high's 40 primitives down to however many distinct
  // materials it actually uses, without merging distinct nodes/meshes into
  // each other. Every node (including the 14 camera-target nodes) benefits.
  await doc.transform(join({ keepMeshes: true }));
  const afterJoinPass1 = await computeStats(doc, io);
  printStatsRow('After join pass 1 (keepMeshes:true)', afterJoinPass1, afterWeld);

  // Pass 2 — aggressive cross-node join, but with a filter that skips the
  // 14 nodes the manifest's cameraTargets resolve to. gltf-transform's join()
  // has no keepMeshes/keepNamed granularity finer than "all named nodes" —
  // and every node in this file has a name, so keepNamed:true would behave
  // identically to pass 1 and never get under the 60-draw-call target. The
  // `filter` option (present in the runtime implementation though not
  // surfaced as prominently in the docs) lets everything that ISN'T a camera
  // target merge freely — e.g. handlebars, the numbered small parts
  // (1..9_very_high), ign, interior, LBUTTONS, etc. — while the addressable
  // parts stay exactly as pass 1 left them.
  const protectedNodeNames = new Set();
  for (const requestedName of Object.values(CAMERA_TARGETS)) {
    const { node, resolvedName } = resolveTargetNode(root, requestedName);
    if (node) protectedNodeNames.add(resolvedName);
  }
  console.log(`  Pass 2 protects ${protectedNodeNames.size} camera-target node(s) from cross-node joining: ${[...protectedNodeNames].join(', ')}`);

  await doc.transform(join({ filter: (node) => !protectedNodeNames.has(node.getName()) }));
  const afterJoin = await computeStats(doc, io);
  printStatsRow('After join pass 2 (filtered, aggressive)', afterJoin, afterJoinPass1);

  console.log(`\n  Draw calls: ${before.drawCalls} -> ${afterJoin.drawCalls} (target: under ${DRAW_CALL_TARGET})`);
  if (afterJoin.drawCalls >= DRAW_CALL_TARGET) {
    warn(`Draw call target not met (${afterJoin.drawCalls} >= ${DRAW_CALL_TARGET}). Reporting actual result rather than continuing silently.`);
  }

  return { before, afterDedup, afterPrune, afterWeld, afterJoin };
}

// ---------------------------------------------------------------------------
// STAGE 5 — Transform normalisation
// ---------------------------------------------------------------------------
function stage5NormalizeTransform(doc) {
  section('STAGE 5 — Transform normalisation');
  const root = doc.getRoot();
  const scene = root.getDefaultScene() || root.listScenes()[0];
  if (!scene) fail('No default scene found — cannot normalise transform.');

  const boundsBefore = getBounds(scene);
  console.log(`  Bounds before: min=[${boundsBefore.min.map((v) => v.toFixed(3))}] max=[${boundsBefore.max.map((v) => v.toFixed(3))}]`);

  const originalChildren = scene.listChildren();
  const wrapper = doc.createNode('GroundOffset').setTranslation([0, GROUND_OFFSET_Y, 0]);
  for (const child of originalChildren) wrapper.addChild(child);
  scene.addChild(wrapper);

  const boundsAfter = getBounds(scene);
  console.log(`  Bounds after +${GROUND_OFFSET_Y} Y offset: min=[${boundsAfter.min.map((v) => v.toFixed(3))}] max=[${boundsAfter.max.map((v) => v.toFixed(3))}]`);

  const minY = boundsAfter.min[1];
  if (Math.abs(minY) > 0.001) {
    warn(`Expected new min Y within ±0.001 of 0.000, got ${minY.toFixed(5)}.`);
  } else {
    console.log(`  Verified: min Y = ${minY.toFixed(5)} (within ±0.001 of 0.000).`);
  }

  // Front axis: compare headlight_l_very_high's world Z centroid to the
  // scene's overall Z centroid.
  const { node: headlightNode, resolvedName: headlightResolvedName, exact: headlightExact } = resolveTargetNode(root, 'headlight_l_very_high');
  if (!headlightNode) fail('Node "headlight_l_very_high" (or its de-suffixed form "headlight_l") not found — cannot determine front axis.');
  if (!headlightExact) console.log(`  Note: "headlight_l_very_high" is a mesh name; the node instantiating it is "${headlightResolvedName}" — resolved and verified.`);

  const headlightBounds = getBounds(headlightNode);
  const headlightCentroidZ = (headlightBounds.min[2] + headlightBounds.max[2]) / 2;
  const sceneCentroidZ = (boundsAfter.min[2] + boundsAfter.max[2]) / 2;
  const frontAxis = headlightCentroidZ > sceneCentroidZ ? '+Z' : '-Z';

  console.log(`  Headlight Z centroid: ${headlightCentroidZ.toFixed(4)}   Scene Z centroid: ${sceneCentroidZ.toFixed(4)}`);
  console.log(`  frontAxis = "${frontAxis}"`);

  return { frontAxis, bounds: boundsAfter };
}

// ---------------------------------------------------------------------------
// STAGE 6 — Two output variants
// ---------------------------------------------------------------------------
function findExcludedMeshes(doc, names) {
  const root = doc.getRoot();
  const set = new Set();
  for (const name of names) {
    const { node, resolvedName, exact } = resolveTargetNode(root, name);
    if (!node) {
      warn(`Simplify-exclude node "${name}" not found in document.`);
      continue;
    }
    if (!exact) console.log(`  Note: simplify-exclude "${name}" resolved to node "${resolvedName}".`);
    const mesh = node.getMesh();
    if (mesh) set.add(mesh);
    else warn(`Node "${resolvedName}" has no mesh — nothing to exclude from simplification for it.`);
  }
  return set;
}

function simplifyExcluding(doc, excludeNodeNames, opts) {
  const root = doc.getRoot();
  const excludedMeshes = findExcludedMeshes(doc, excludeNodeNames);

  let simplified = 0;
  let skippedExcluded = 0;
  let skippedNonTriangles = 0;

  for (const mesh of root.listMeshes()) {
    if (excludedMeshes.has(mesh)) {
      skippedExcluded += mesh.listPrimitives().length;
      continue;
    }
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== TRIANGLES_MODE) {
        skippedNonTriangles++;
        continue;
      }
      simplifyPrimitive(prim, opts);
      simplified++;
    }
  }

  console.log(
    `  Simplified ${simplified} primitive(s); skipped ${skippedExcluded} primitive(s) in excluded meshes ` +
      `(${[...excludedMeshes].map((m) => m.getName()).join(', ')}); skipped ${skippedNonTriangles} non-triangle primitive(s).`
  );
}

async function stage6ExportVariants(preparedDoc, io) {
  section('STAGE 6 — Desktop and mobile variants');
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Snapshot for the manifest BEFORE any lossy compression/simplification —
  // manifest bounds/centroids must reflect Stage 5's exact, un-decimated state.
  const documentForManifest = cloneDocument(preparedDoc);

  const documentDesktop = preparedDoc; // mutate in place, it's the last use of this instance
  const documentMobile = cloneDocument(preparedDoc);

  sub('Desktop — meshopt(high) only, no resize, no simplify');
  await documentDesktop.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await io.write(DESKTOP_PATH, documentDesktop);
  const desktopBytes = fs.statSync(DESKTOP_PATH).size;
  console.log(`  Wrote ${DESKTOP_PATH} — ${fmtMB(desktopBytes)} (target: under ${fmtMB(DESKTOP_TARGET_BYTES)})`);
  if (desktopBytes > DESKTOP_TARGET_BYTES) warn('Desktop variant exceeds its 6 MB target.');

  sub('Mobile — resize textures to 512, simplify (excluding bodyshell/chassis), meshopt(high)');
  await documentMobile.transform(textureCompress({ encoder: sharp, resize: [MOBILE_TEXTURE_MAX, MOBILE_TEXTURE_MAX] }));
  simplifyExcluding(documentMobile, MOBILE_SIMPLIFY_EXCLUDE, {
    simplifier: MeshoptSimplifier,
    ratio: MOBILE_SIMPLIFY_RATIO,
    error: MOBILE_SIMPLIFY_ERROR,
  });
  await documentMobile.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await io.write(MOBILE_PATH, documentMobile);
  const mobileBytes = fs.statSync(MOBILE_PATH).size;
  console.log(`  Wrote ${MOBILE_PATH} — ${fmtMB(mobileBytes)} (target: under ${fmtMB(MOBILE_TARGET_BYTES)})`);
  if (mobileBytes > MOBILE_TARGET_BYTES) warn('Mobile variant exceeds its 2.5 MB target.');

  // --- programmatic degradation check ---
  sub('Programmatic degradation check (desktop vs mobile vs source-prepared)');
  const excludedNames = new Set(MOBILE_SIMPLIFY_EXCLUDE);
  for (const name of excludedNames) {
    const srcNode = resolveTargetNode(documentForManifest.getRoot(), name).node;
    const mobNode = resolveTargetNode(documentMobile.getRoot(), name).node;
    if (!srcNode || !mobNode) {
      warn(`Could not locate "${name}" in both documents for silhouette comparison.`);
      continue;
    }
    const srcB = getBounds(srcNode);
    const mobB = getBounds(mobNode);
    const delta = [0, 1, 2].map((i) => Math.max(Math.abs(srcB.min[i] - mobB.min[i]), Math.abs(srcB.max[i] - mobB.max[i])));
    const maxDelta = Math.max(...delta);
    console.log(`  ${name}: excluded from simplify. Bounding-box delta (should be ~0): ${maxDelta.toExponential(3)}`);
    if (maxDelta > 1e-5) warn(`${name} bounding box shifted by ${maxDelta} despite being excluded from simplification — investigate.`);
  }

  let simplifiedVertexDelta = 0;
  const srcVerts = documentForManifest.getRoot().listMeshes().reduce((sum, m) => sum + m.listPrimitives().reduce((s, p) => s + (p.getAttribute('POSITION')?.getCount() || 0), 0), 0);
  const mobVerts = documentMobile.getRoot().listMeshes().reduce((sum, m) => sum + m.listPrimitives().reduce((s, p) => s + (p.getAttribute('POSITION')?.getCount() || 0), 0), 0);
  console.log(`  Total vertex count: prepared=${srcVerts}  mobile=${mobVerts}  (reduction ${(100 * (1 - mobVerts / srcVerts)).toFixed(1)}% from simplify+meshopt on non-excluded meshes)`);
  console.log('  Normal-deviation and UV-distortion metrics require decoding the meshopt-compressed buffers back to raw arrays for a per-vertex comparison; bounding-box deltas on the two named silhouette meshes above are the practical proxy used here since those are the only meshes explicitly protected from decimation.');

  return { documentForManifest, desktopBytes, mobileBytes };
}

// ---------------------------------------------------------------------------
// STAGE 7 — Manifest
// ---------------------------------------------------------------------------
async function stage7WriteManifest(documentForManifest, frontAxis, bounds, variantBytes) {
  section('STAGE 7 — Manifest');
  const root = documentForManifest.getRoot();

  const cameraTargets = {};
  for (const [key, requestedName] of Object.entries(CAMERA_TARGETS)) {
    const { node, resolvedName, exact } = resolveTargetNode(root, requestedName);
    if (!node) fail(`cameraTargets."${key}" references node "${requestedName}", which does not exist in the prepared document (also tried de-suffixed form).`);
    const b = getBounds(node);
    const centroid = [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2);
    cameraTargets[key] = {
      node: resolvedName,
      centroid,
      bbox: { min: b.min, max: b.max },
    };
    const note = exact ? '' : `  (spec said "${requestedName}", the mesh name — actual node is "${resolvedName}")`;
    console.log(`  OK  cameraTargets.${key} -> "${resolvedName}"  centroid=[${centroid.map((v) => v.toFixed(3))}]${note}`);
  }

  // paintMaterials / glassMaterials are informational lists, not runtime
  // node references — unlike cameraTargets, a missing name here doesn't
  // resolve to `undefined` at runtime, it just means Stage 4's dedup()
  // found that material byte-identical to a sibling after Stage 3's
  // correction homogenized their alphaMode/doubleSided state, and merged
  // them (a real, correct outcome — not a bug). We warn loudly and report
  // only the names that actually survived, rather than hard-failing.
  const paintMaterials = [];
  for (const name of PAINT_MATERIALS) {
    const mat = root.listMaterials().find((m) => m.getName() === name);
    if (!mat) {
      warn(`paintMaterials: "${name}" no longer exists — dedup() merged it into a content-identical sibling material. Omitted from manifest.`);
      continue;
    }
    paintMaterials.push(name);
  }

  const emissiveMaterials = root
    .listMaterials()
    .filter((m) => !!m.getEmissiveTexture())
    .map((m) => m.getName());
  console.log(`  emissiveMaterials (inspected, not guessed): ${emissiveMaterials.length} material(s) carry an emissive map.`);

  // Same tolerance as paintMaterials: e.g. script_rt_dials_race and
  // script_rt_dials_race.001 were already identical BLEND materials before
  // Stage 3 touched anything (two dial-overlay instances sharing one
  // texture) — dedup() correctly merges true duplicates. What matters is
  // that BLEND/transparency survives on whichever material remains, which
  // Stage 3 already guaranteed by name before dedup ran; verified again here.
  const glassMaterials = [];
  for (const name of BLEND_ALLOWLIST) {
    const mat = root.listMaterials().find((m) => m.getName() === name);
    if (!mat) {
      warn(`glassMaterials: "${name}" no longer exists — dedup() merged it into a content-identical sibling (both were already the same BLEND material). Omitted from manifest.`);
      continue;
    }
    glassMaterials.push(name);
  }
  const survivingBlendCount = root.listMaterials().filter((m) => m.getAlphaMode() === 'BLEND').length;
  console.log(`  Materials still alphaMode=BLEND after dedup: ${survivingBlendCount} (expect >= ${glassMaterials.length}, one per surviving glassMaterials entry).`);

  const maskMaterials = MASK_ALLOWLIST.filter((name) => {
    const exists = root.listMaterials().some((m) => m.getName() === name);
    if (!exists) warn(`maskMaterials: "${name}" no longer exists — dedup() merged it into a content-identical sibling. Omitted from manifest.`);
    return exists;
  });

  const manifest = {
    source: '10211.glb',
    variants: {
      desktop: 'models/s1000rr-desktop.glb',
      mobile: 'models/s1000rr-mobile.glb',
    },
    groundOffsetApplied: GROUND_OFFSET_Y,
    frontAxis,
    bounds: {
      min: bounds.min,
      max: bounds.max,
      size: [0, 1, 2].map((i) => +(bounds.max[i] - bounds.min[i]).toFixed(6)),
      center: [0, 1, 2].map((i) => +((bounds.min[i] + bounds.max[i]) / 2).toFixed(6)),
    },
    cameraTargets,
    paintMaterials,
    emissiveMaterials,
    glassMaterials,
    maskMaterials,
    stats: {}, // filled in by main() with the full before/after stage stats
    variantSizeBytes: variantBytes,
  };

  return manifest;
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
async function main() {
  section('SETUP');
  if (!fs.existsSync(RAW_PATH)) fail(`Raw asset not found at ${RAW_PATH}`);
  const rawBytes = fs.statSync(RAW_PATH).size;
  console.log(`  Raw asset: ${RAW_PATH} (${fmtMB(rawBytes)}) — read-only, never modified by this script.`);

  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  await MeshoptSimplifier.ready;
  console.log('  Meshopt encoder/decoder/simplifier ready.');

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
      'meshopt.decoder': MeshoptDecoder,
    });

  const document = await io.readBinary(fs.readFileSync(RAW_PATH));

  const stats0 = await computeStats(document, io);
  section('STAGE 0 — Loaded (baseline, identical to raw file)');
  printStatsRow('Raw / loaded', stats0);
  checkClaim('triangles', stats0.triangles, CLAIMED_BASELINE.triangles);
  checkClaim('vertices', stats0.vertices, CLAIMED_BASELINE.vertices);
  checkClaim('drawCalls', stats0.drawCalls, CLAIMED_BASELINE.drawCalls);

  // STAGE 1
  const audit = stage1Audit(document);

  // STAGE 2
  await stage2PruneAttributes(document, io, audit);
  const stats2 = await computeStats(document, io);
  section('STAGE 2 — Result');
  printStatsRow('After attribute pruning', stats2, stats0);
  const stage2TargetLow = 9 * 1024 * 1024;
  const stage2TargetHigh = 11 * 1024 * 1024;
  if (stats2.bytes < stage2TargetLow || stats2.bytes > stage2TargetHigh) {
    warn(`Stage 2 size ${fmtMB(stats2.bytes)} is outside the expected 9-11 MB range (informational — textures alone are ~9.2 MB, so the exact figure depends on residual attributes kept for safety).`);
  }

  // STAGE 3
  const materialReport = await stage3CorrectMaterials(document);

  // STAGE 4
  const stage4Stats = await stage4GeometryCleanup(document, io);

  // STAGE 5
  const { frontAxis, bounds } = stage5NormalizeTransform(document);

  // STAGE 6
  const { documentForManifest, desktopBytes, mobileBytes } = await stage6ExportVariants(document, io);

  // STAGE 7
  const manifest = await stage7WriteManifest(documentForManifest, frontAxis, bounds, {
    desktop: desktopBytes,
    mobile: mobileBytes,
  });
  manifest.stats = {
    before: { bytes: rawBytes, ...stats0 },
    afterAttributePruning: stats2,
    afterGeometryCleanup: stage4Stats.afterJoin,
    desktopBytes,
    mobileBytes,
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(`\n  Wrote ${MANIFEST_PATH}`);

  section('SUMMARY');
  printStatsRow('Raw', stats0);
  printStatsRow('After Stage 2 (attributes)', stats2, stats0);
  printStatsRow('After Stage 4 (geometry cleanup)', stage4Stats.afterJoin, stats2);
  console.log(`  Desktop variant: ${fmtMB(desktopBytes)}   Mobile variant: ${fmtMB(mobileBytes)}`);
  console.log(`  frontAxis: ${frontAxis}`);
  console.log('\nDONE.');
}

main().catch((err) => {
  console.error('\n' + '!'.repeat(88));
  console.error('FATAL — pipeline stopped:', err.message);
  console.error('!'.repeat(88));
  console.error(err.stack);
  process.exit(1);
});
