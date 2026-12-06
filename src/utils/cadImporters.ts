import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { PLYLoader } from "three/examples/jsm/loaders/PLYLoader.js";
import { ThreeMFLoader } from "three/examples/jsm/loaders/3MFLoader.js";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import {
  Arc as DxfArc,
  BlockRecord as DxfBlockRecord,
  Circle as DxfCircle,
  DwgReader,
  DxfReader,
  Ellipse as DxfEllipse,
  Entity as AcadEntity,
  Face3D as DxfFace3D,
  Insert as DxfInsert,
  Line as DxfLine,
  LwPolyline as DxfLwPolyline,
  Mesh as DxfMesh,
  Polyline2D as DxfPolyline2D,
  Polyline3D as DxfPolyline3D,
  Solid as DxfSolidEntity,
  Spline as DxfSpline,
  UnitsType,
} from "@node-projects/acad-ts";
import { buildInstancedScene } from "openskp";
import {
  CadBRepFace,
  CadComponentAxes,
  CadComponentDef,
  CadComponentInstance,
  CadMaterialId,
  CadProjectDoc,
  CadSketchArc,
  CadSketchCircle,
  CadSketchFace,
  CadSketchLine,
  CadSolid,
  CadSolidBRep,
  CadVec3,
  IDENTITY_COMPONENT_AXES,
  cadOrthonormalBasis,
  normalizeComponentAxes,
} from "./cadModel";
import {
  boxToBRep,
  computePolygonNormal,
  crossCadVec,
  detectClosedLoopsAndBuildFaces,
  dotCadVec,
  normalizeCadVec,
  subCadVec,
} from "./cadGeometryOps";
import { parseStepFileContent } from "./stepParser";

export type ImportUnitChoice = "auto" | "mm" | "cm" | "m" | "inch";
export type CadImportUnit = ImportUnitChoice;

export const CAD_IMPORT_ACCEPT =
  ".stp,.step,.dxf,.dwg,.skp,.stl,.obj,.gltf,.glb,.ply,.3mf,.svg,.json,.cad.json";

export interface CadImportResult {
  formatLabel: string;
  fileName: string;
  solids: CadSolid[];
  sketchLines: CadSketchLine[];
  sketchCircles: CadSketchCircle[];
  sketchArcs: CadSketchArc[];
  sketchFaces: CadSketchFace[];
  componentDefs: CadComponentDef[];
  componentInstances: CadComponentInstance[];
  replaceDoc?: CadProjectDoc;
  summary: string;
  warnings: string[];
}

let importUid = 0;
function nextImpId(prefix: string): string {
  importUid += 1;
  return `${prefix}-${Date.now().toString(36)}-${importUid}`;
}

function unitScaleFromChoice(choice: ImportUnitChoice, defaultScale = 1): number {
  switch (choice) {
    case "mm":
      return 1;
    case "cm":
      return 10;
    case "m":
      return 1000;
    case "inch":
      return 25.4;
    default:
      return defaultScale;
  }
}

function stripExt(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, "").trim() || "Import";
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

/**
 * Converts a triangle soup (array of 3D vertex triplets) into a compact, welded CadSolidBRep.
 * When triangle count is <= 2400, merges adjacent coplanar triangles without interior holes into
 * clean planar n-gon faces so imported CAD solids remain easily editable (Push/Pull, Bevel, Split).
 */
export function buildBRepFromTriangleSoup(
  id: string,
  name: string,
  triangles: Array<[CadVec3, CadVec3, CadVec3]>,
  materialId: CadMaterialId = "buche",
  componentDefId?: string
): CadSolidBRep | null {
  if (triangles.length === 0) return null;

  const vertices: CadVec3[] = [];
  const vertHash = new Map<string, number>();
  const getVertIdx = (p: CadVec3): number => {
    const k = `${Math.round(p.x * 500)}_${Math.round(p.y * 500)}_${Math.round(p.z * 500)}`;
    const ex = vertHash.get(k);
    if (ex !== undefined) return ex;
    const idx = vertices.length;
    vertices.push({ x: p.x, y: p.y, z: p.z });
    vertHash.set(k, idx);
    return idx;
  };

  interface TriItem {
    v: [number, number, number];
    n: CadVec3;
  }
  const triItems: TriItem[] = [];
  let signedVol = 0;

  for (const [pa, pb, pc] of triangles) {
    if (
      !Number.isFinite(pa.x) ||
      !Number.isFinite(pa.y) ||
      !Number.isFinite(pa.z) ||
      !Number.isFinite(pb.x) ||
      !Number.isFinite(pb.y) ||
      !Number.isFinite(pb.z) ||
      !Number.isFinite(pc.x) ||
      !Number.isFinite(pc.y) ||
      !Number.isFinite(pc.z)
    ) {
      continue;
    }
    const ia = getVertIdx(pa);
    const ib = getVertIdx(pb);
    const ic = getVertIdx(pc);
    if (ia === ib || ib === ic || ic === ia) continue;
    const u = subCadVec(vertices[ib], vertices[ia]);
    const w = subCadVec(vertices[ic], vertices[ia]);
    const cr = crossCadVec(u, w);
    const crLen = Math.hypot(cr.x, cr.y, cr.z);
    if (crLen < 1e-6) continue;
    const n = { x: cr.x / crLen, y: cr.y / crLen, z: cr.z / crLen };
    triItems.push({ v: [ia, ib, ic], n });
    const v0 = vertices[ia];
    const v1 = vertices[ib];
    const v2 = vertices[ic];
    signedVol +=
      (v0.x * (v1.y * v2.z - v1.z * v2.y) -
        v0.y * (v1.x * v2.z - v1.z * v2.x) +
        v0.z * (v1.x * v2.y - v1.y * v2.x)) /
      6;
  }

  if (triItems.length === 0) return null;

  // Flip inward-wound closed meshes
  if (signedVol < -1e-2) {
    for (const t of triItems) {
      t.v = [t.v[0], t.v[2], t.v[1]];
      t.n = { x: -t.n.x, y: -t.n.y, z: -t.n.z };
    }
  }

  const faces: CadBRepFace[] = [];

  if (triItems.length <= 2400) {
    // Group coplanar connected triangles across shared undirected edges into clean planar polygons
    const edgeToTris = new Map<string, number[]>();
    triItems.forEach((t, idx) => {
      for (let i = 0; i < 3; i++) {
        const ek = edgeKey(t.v[i], t.v[(i + 1) % 3]);
        const list = edgeToTris.get(ek) ?? [];
        list.push(idx);
        edgeToTris.set(ek, list);
      }
    });

    const visited = new Uint8Array(triItems.length);
    for (let startIdx = 0; startIdx < triItems.length; startIdx++) {
      if (visited[startIdx]) continue;
      visited[startIdx] = 1;
      const seed = triItems[startIdx];
      const seedOrigin = vertices[seed.v[0]];
      const group = [startIdx];
      const queue = [startIdx];

      while (queue.length > 0) {
        const cur = queue.pop()!;
        const ct = triItems[cur];
        for (let i = 0; i < 3; i++) {
          const ek = edgeKey(ct.v[i], ct.v[(i + 1) % 3]);
          const nbrs = edgeToTris.get(ek) ?? [];
          for (const nb of nbrs) {
            if (visited[nb]) continue;
            const nt = triItems[nb];
            if (dotCadVec(seed.n, nt.n) < 0.9992) continue;
            // Check coplanarity distance
            const rel = subCadVec(vertices[nt.v[0]], seedOrigin);
            if (Math.abs(dotCadVec(rel, seed.n)) > 0.03) continue;
            visited[nb] = 1;
            group.push(nb);
            queue.push(nb);
          }
        }
      }

      if (group.length === 1) {
        faces.push({
          id: `${id}-f-${faces.length}`,
          vertexIndices: [...seed.v],
          normal: seed.n,
        });
        continue;
      }

      // Extract directed boundary half-edges where opposite directed edge does not exist in group
      const dirSet = new Set<string>();
      for (const ti of group) {
        const tv = triItems[ti].v;
        for (let i = 0; i < 3; i++) {
          dirSet.add(`${tv[i]}_${tv[(i + 1) % 3]}`);
        }
      }
      const nextMap = new Map<number, number[]>();
      let boundaryCount = 0;
      for (const ti of group) {
        const tv = triItems[ti].v;
        for (let i = 0; i < 3; i++) {
          const a = tv[i];
          const b = tv[(i + 1) % 3];
          if (!dirSet.has(`${b}_${a}`)) {
            const arr = nextMap.get(a) ?? [];
            arr.push(b);
            nextMap.set(a, arr);
            boundaryCount++;
          }
        }
      }

      // Trace boundary loop; only collapse to single polygon if it has 1 simple loop (no holes / pinch)
      let mergedOk = false;
      if (boundaryCount >= 3) {
        const startV = nextMap.keys().next().value as number;
        const loop: number[] = [];
        let curV: number | undefined = startV;
        let simple = true;
        for (let step = 0; step <= boundaryCount + 2 && curV !== undefined; step++) {
          const nxts = nextMap.get(curV);
          if (!nxts || nxts.length !== 1) {
            simple = false;
            break;
          }
          loop.push(curV);
          const nxt = nxts[0];
          if (nxt === startV) {
            curV = nxt;
            break;
          }
          curV = nxt;
        }
        if (simple && curV === startV && loop.length === boundaryCount && loop.length >= 3) {
          // Prune strictly collinear vertices on straight borders
          const pruned: number[] = [];
          for (let i = 0; i < loop.length; i++) {
            const pPrev = vertices[loop[(i - 1 + loop.length) % loop.length]];
            const pCur = vertices[loop[i]];
            const pNext = vertices[loop[(i + 1) % loop.length]];
            const d1 = normalizeCadVec(subCadVec(pCur, pPrev));
            const d2 = normalizeCadVec(subCadVec(pNext, pCur));
            if (dotCadVec(d1, d2) < 0.99995) {
              pruned.push(loop[i]);
            }
          }
          if (pruned.length >= 3) {
            const nPoly = computePolygonNormal(pruned.map((idx) => vertices[idx]));
            const oriented = dotCadVec(nPoly, seed.n) >= 0 ? pruned : [...pruned].reverse();
            faces.push({
              id: `${id}-f-${faces.length}`,
              vertexIndices: oriented,
              normal: computePolygonNormal(oriented.map((idx) => vertices[idx])),
            });
            mergedOk = true;
          }
        }
      }

      if (!mergedOk) {
        for (const ti of group) {
          const t = triItems[ti];
          faces.push({
            id: `${id}-f-${faces.length}`,
            vertexIndices: [...t.v],
            normal: t.n,
          });
        }
      }
    }
  } else {
    for (const t of triItems) {
      faces.push({
        id: `${id}-f-${faces.length}`,
        vertexIndices: [...t.v],
        normal: t.n,
      });
    }
  }

  if (faces.length === 0) return null;

  return {
    id,
    name,
    kind: "brep",
    camKind: "kontur",
    materialId,
    surfaceFinish: "gehobelt_4s",
    componentDefId,
    vertices,
    faces,
  };
}

function bufferGeometryToBRep(
  geomRaw: THREE.BufferGeometry,
  id: string,
  name: string,
  transformPoint: (x: number, y: number, z: number) => CadVec3,
  materialId: CadMaterialId = "buche",
  componentDefId?: string
): CadSolidBRep | null {
  const posAttr = geomRaw.getAttribute("position");
  if (!posAttr || posAttr.count < 3) return null;
  const idxAttr = geomRaw.getIndex();
  const tris: Array<[CadVec3, CadVec3, CadVec3]> = [];

  if (idxAttr) {
    const count = idxAttr.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const i0 = idxAttr.getX(i);
      const i1 = idxAttr.getX(i + 1);
      const i2 = idxAttr.getX(i + 2);
      tris.push([
        transformPoint(posAttr.getX(i0), posAttr.getY(i0), posAttr.getZ(i0)),
        transformPoint(posAttr.getX(i1), posAttr.getY(i1), posAttr.getZ(i1)),
        transformPoint(posAttr.getX(i2), posAttr.getY(i2), posAttr.getZ(i2)),
      ]);
    }
  } else {
    const count = posAttr.count;
    for (let i = 0; i + 2 < count; i += 3) {
      tris.push([
        transformPoint(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)),
        transformPoint(posAttr.getX(i + 1), posAttr.getY(i + 1), posAttr.getZ(i + 1)),
        transformPoint(posAttr.getX(i + 2), posAttr.getY(i + 2), posAttr.getZ(i + 2)),
      ]);
    }
  }

  return buildBRepFromTriangleSoup(id, name, tris, materialId, componentDefId);
}

function threeMeshGroupToSolids(
  root: THREE.Object3D,
  baseName: string,
  transformPoint: (p: THREE.Vector3) => CadVec3,
  materialId: CadMaterialId = "buche"
): CadSolidBRep[] {
  root.updateMatrixWorld(true);
  const solids: CadSolidBRep[] = [];
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  let partIdx = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute("position");
    if (!pos || pos.count < 3) return;
    const mat = mesh.matrixWorld;
    const idx = mesh.geometry.getIndex();
    const tris: Array<[CadVec3, CadVec3, CadVec3]> = [];

    if (idx) {
      for (let i = 0; i + 2 < idx.count; i += 3) {
        const a = idx.getX(i);
        const b = idx.getX(i + 1);
        const c = idx.getX(i + 2);
        tmpA.set(pos.getX(a), pos.getY(a), pos.getZ(a)).applyMatrix4(mat);
        tmpB.set(pos.getX(b), pos.getY(b), pos.getZ(b)).applyMatrix4(mat);
        tmpC.set(pos.getX(c), pos.getY(c), pos.getZ(c)).applyMatrix4(mat);
        tris.push([transformPoint(tmpA), transformPoint(tmpB), transformPoint(tmpC)]);
      }
    } else {
      for (let i = 0; i + 2 < pos.count; i += 3) {
        tmpA.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mat);
        tmpB.set(pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1)).applyMatrix4(mat);
        tmpC.set(pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2)).applyMatrix4(mat);
        tris.push([transformPoint(tmpA), transformPoint(tmpB), transformPoint(tmpC)]);
      }
    }

    partIdx += 1;
    const meshName = mesh.name?.trim() ? mesh.name.trim() : `${baseName}_${partIdx}`;
    const brep = buildBRepFromTriangleSoup(
      nextImpId("imp-solid"),
      meshName,
      tris,
      materialId
    );
    if (brep) solids.push(brep);
  });

  return solids;
}

/**
 * Triangulates a planar STEP face (outer loop + optional inner loops/holes) into triangles
 * so holes are faithfully cut out while keeping outward orientation.
 */
function triangulatePlanarFaceToSoup(
  outerPts: CadVec3[],
  innerLoops: CadVec3[][],
  normalHint: CadVec3
): Array<[CadVec3, CadVec3, CadVec3]> {
  if (outerPts.length < 3) return [];
  const { n, u, v } = cadOrthonormalBasis(normalHint);
  const origin = outerPts[0];
  const to2D = (pts: CadVec3[]): THREE.Vector2[] =>
    pts.map((p) => {
      const rel = subCadVec(p, origin);
      return new THREE.Vector2(dotCadVec(rel, u), dotCadVec(rel, v));
    });
  const contour2D = to2D(outerPts);
  const holes2D = innerLoops.filter((h) => h.length >= 3).map(to2D);
  const allPts: CadVec3[] = [...outerPts, ...innerLoops.filter((h) => h.length >= 3).flat()];
  const trisIdx = THREE.ShapeUtils.triangulateShape(contour2D, holes2D);
  const out: Array<[CadVec3, CadVec3, CadVec3]> = [];
  for (const [ia, ib, ic] of trisIdx) {
    const a = allPts[ia];
    const b = allPts[ib];
    const c = allPts[ic];
    if (!a || !b || !c) continue;
    const triN = computePolygonNormal([a, b, c]);
    if (dotCadVec(triN, n) >= 0) {
      out.push([a, b, c]);
    } else {
      out.push([a, c, b]);
    }
  }
  return out;
}

function parseStepToCadElements(
  stepText: string,
  fileName: string,
  unitOverride: ImportUnitChoice
): CadImportResult {
  const parsed = parseStepFileContent(stepText, fileName, stepText.length);
  const ratio =
    unitOverride === "auto"
      ? 1
      : unitScaleFromChoice(unitOverride, parsed.unitFactorToMm) / (parsed.unitFactorToMm || 1);
  const scaleVec = (p: CadVec3): CadVec3 => ({
    x: p.x * ratio,
    y: p.y * ratio,
    z: p.z * ratio,
  });

  const tris: Array<[CadVec3, CadVec3, CadVec3]> = [];
  const sketchLines: CadSketchLine[] = [];
  const sketchCircles: CadSketchCircle[] = [];
  const warnings: string[] = [];

  for (const rf of parsed.rawFaces) {
    if (rf.loops.length === 0) continue;
    if (rf.surfaceType === "PLANE" && rf.axisOrNormal) {
      const rawNormal = normalizeCadVec(rf.axisOrNormal);
      const nOut = rf.sameSense
        ? rawNormal
        : { x: -rawNormal.x, y: -rawNormal.y, z: -rawNormal.z };
      const outerLoop = rf.loops.find((l) => l.isOuterExplicit) ?? rf.loops[0];
      const outerPts = outerLoop.points.map(scaleVec);
      const innerLoops = rf.loops
        .filter((l) => l !== outerLoop && l.points.length >= 3)
        .map((l) => l.points.map(scaleVec));
      if (outerPts.length >= 3) {
        tris.push(...triangulatePlanarFaceToSoup(outerPts, innerLoops, nOut));
      } else if (outerLoop.circles.length > 0 && outerLoop.circles[0].isFullCircle) {
        // Circular disk face (e.g. cylinder cap represented solely by a full circle edge)
        const c = outerLoop.circles[0];
        const cc = scaleVec(c.center);
        const r = c.radiusMm * ratio;
        const { u, v } = cadOrthonormalBasis(nOut);
        const segs = 24;
        const ring: CadVec3[] = [];
        for (let i = 0; i < segs; i++) {
          const ang = (Math.PI * 2 * i) / segs;
          ring.push({
            x: cc.x + (u.x * Math.cos(ang) + v.x * Math.sin(ang)) * r,
            y: cc.y + (u.y * Math.cos(ang) + v.y * Math.sin(ang)) * r,
            z: cc.z + (u.z * Math.cos(ang) + v.z * Math.sin(ang)) * r,
          });
        }
        tris.push(...triangulatePlanarFaceToSoup(ring, [], nOut));
      }
    } else if (rf.surfaceType === "CYLINDER" && rf.axisOrNormal && rf.origin && rf.radiusMm > 0) {
      // Triangulate cylindrical arc patch between bottom & top rings sampled from boundary points
      const pts = rf.allPoints.map(scaleVec);
      if (pts.length >= 4) {
        const ax = normalizeCadVec(rf.axisOrNormal);
        const orig = scaleVec(rf.origin);
        const { u, v } = cadOrthonormalBasis(ax);
        let minH = Infinity;
        let maxH = -Infinity;
        for (const p of pts) {
          const h = dotCadVec(subCadVec(p, orig), ax);
          if (h < minH) minH = h;
          if (h > maxH) maxH = h;
        }
        const height = maxH - minH;
        if (height > 0.05) {
          const hasFullCircle = rf.circles.some((c) => c.isFullCircle);
          const r = rf.radiusMm * ratio;
          const nSign = rf.sameSense ? 1 : -1;
          if (hasFullCircle) {
            const segs = 24;
            for (let i = 0; i < segs; i++) {
              const a0 = (Math.PI * 2 * i) / segs;
              const a1 = (Math.PI * 2 * (i + 1)) / segs;
              const p00: CadVec3 = {
                x: orig.x + ax.x * minH + (u.x * Math.cos(a0) + v.x * Math.sin(a0)) * r,
                y: orig.y + ax.y * minH + (u.y * Math.cos(a0) + v.y * Math.sin(a0)) * r,
                z: orig.z + ax.z * minH + (u.z * Math.cos(a0) + v.z * Math.sin(a0)) * r,
              };
              const p10: CadVec3 = {
                x: orig.x + ax.x * minH + (u.x * Math.cos(a1) + v.x * Math.sin(a1)) * r,
                y: orig.y + ax.y * minH + (u.y * Math.cos(a1) + v.y * Math.sin(a1)) * r,
                z: orig.z + ax.z * minH + (u.z * Math.cos(a1) + v.z * Math.sin(a1)) * r,
              };
              const p01: CadVec3 = {
                x: p00.x + ax.x * height,
                y: p00.y + ax.y * height,
                z: p00.z + ax.z * height,
              };
              const p11: CadVec3 = {
                x: p10.x + ax.x * height,
                y: p10.y + ax.y * height,
                z: p10.z + ax.z * height,
              };
              if (nSign > 0) {
                tris.push([p00, p10, p11], [p00, p11, p01]);
              } else {
                tris.push([p00, p11, p10], [p00, p01, p11]);
              }
            }
          } else {
            // Partial cylindrical patch (e.g. fillet)
            const angles = pts.map((p) => {
              const rel = subCadVec(p, orig);
              return Math.atan2(dotCadVec(rel, v), dotCadVec(rel, u));
            });
            angles.sort((a, b) => a - b);
            const angMin = angles[0];
            const angMax = angles[angles.length - 1];
            let span = angMax - angMin;
            let startAng = angMin;
            if (span > Math.PI * 1.1) {
              // Wrapped across -PI/+PI
              let maxGap = -1;
              let gapIdx = 0;
              for (let i = 0; i < angles.length; i++) {
                const aNext = i + 1 < angles.length ? angles[i + 1] : angles[0] + Math.PI * 2;
                const g = aNext - angles[i];
                if (g > maxGap) {
                  maxGap = g;
                  gapIdx = i;
                }
              }
              startAng = angles[(gapIdx + 1) % angles.length];
              span = Math.PI * 2 - maxGap;
            }
            if (span > 0.02) {
              const segs = Math.max(4, Math.min(16, Math.round((span / Math.PI) * 16)));
              for (let i = 0; i < segs; i++) {
                const a0 = startAng + (span * i) / segs;
                const a1 = startAng + (span * (i + 1)) / segs;
                const p00: CadVec3 = {
                  x: orig.x + ax.x * minH + (u.x * Math.cos(a0) + v.x * Math.sin(a0)) * r,
                  y: orig.y + ax.y * minH + (u.y * Math.cos(a0) + v.y * Math.sin(a0)) * r,
                  z: orig.z + ax.z * minH + (u.z * Math.cos(a0) + v.z * Math.sin(a0)) * r,
                };
                const p10: CadVec3 = {
                  x: orig.x + ax.x * minH + (u.x * Math.cos(a1) + v.x * Math.sin(a1)) * r,
                  y: orig.y + ax.y * minH + (u.y * Math.cos(a1) + v.y * Math.sin(a1)) * r,
                  z: orig.z + ax.z * minH + (u.z * Math.cos(a1) + v.z * Math.sin(a1)) * r,
                };
                const p01: CadVec3 = {
                  x: p00.x + ax.x * height,
                  y: p00.y + ax.y * height,
                  z: p00.z + ax.z * height,
                };
                const p11: CadVec3 = {
                  x: p10.x + ax.x * height,
                  y: p10.y + ax.y * height,
                  z: p10.z + ax.z * height,
                };
                if (nSign > 0) {
                  tris.push([p00, p10, p11], [p00, p11, p01]);
                } else {
                  tris.push([p00, p11, p10], [p00, p01, p11]);
                }
              }
            }
          }
        }
      }
    } else if (rf.loops[0] && rf.loops[0].points.length >= 3) {
      const pts = rf.loops[0].points.map(scaleVec);
      const nEst = computePolygonNormal(pts);
      tris.push(...triangulatePlanarFaceToSoup(pts, [], nEst));
    }
  }

  const baseName = stripExt(fileName);
  const solids: CadSolid[] = [];
  const mainBrep = buildBRepFromTriangleSoup(nextImpId("step-solid"), baseName, tris, "buche");

  if (mainBrep) {
    solids.push(mainBrep);
  } else if (parsed.totalPoints > 0 && parsed.rawBounds.sizeX > 0.1) {
    // Fallback to clean bounding solid from STEP bounds when no closed face loops exist
    const b = parsed.rawBounds;
    solids.push(
      boxToBRep({
        id: nextImpId("step-box"),
        name: baseName,
        kind: "box",
        camKind: "kontur",
        materialId: "buche",
        surfaceFinish: "gehobelt_4s",
        origin: scaleVec({ x: b.minX, y: b.minY, z: b.minZ }),
        sizeX: Math.max(1, b.sizeX * ratio),
        sizeY: Math.max(1, b.sizeY * ratio),
        sizeZ: Math.max(1, b.sizeZ * ratio),
      })
    );
    warnings.push("STEP enthielt keine geschlossenen Flächen-Loops — Hüllkörper erstellt.");
  }

  if (solids.length === 0 && parsed.rawCircles.length > 0) {
    for (const c of parsed.rawCircles.slice(0, 120)) {
      if (c.radiusMm <= 0.1) continue;
      sketchCircles.push({
        id: nextImpId("step-circ"),
        kind: "circle",
        name: `STEP-Kreis Ø${(c.radiusMm * 2 * ratio).toFixed(1)}`,
        camKind: "bohrung",
        center: scaleVec(c.center),
        radiusMm: c.radiusMm * ratio,
        normal: normalizeCadVec(c.axis),
      });
    }
  }

  return {
    formatLabel: "STEP",
    fileName,
    solids,
    sketchLines,
    sketchCircles,
    sketchArcs: [],
    sketchFaces: [],
    componentDefs: [],
    componentInstances: [],
    summary: `STEP „${fileName}“ importiert (${solids.length} Körper, ${parsed.rawFaces.length} STEP-Flächen).`,
    warnings,
  };
}

function acadUnitScale(units: UnitsType | undefined, override: ImportUnitChoice): number {
  if (override !== "auto") return unitScaleFromChoice(override, 1);
  switch (units) {
    case UnitsType.Inches:
      return 25.4;
    case UnitsType.Feet:
      return 304.8;
    case UnitsType.Centimeters:
      return 10;
    case UnitsType.Meters:
      return 1000;
    case UnitsType.Decimeters:
      return 100;
    case UnitsType.Kilometers:
      return 1000000;
    case UnitsType.Millimeters:
    case UnitsType.Unitless:
    default:
      return 1;
  }
}

function evalBSplinePoint(
  t: number,
  degree: number,
  controlPoints: CadVec3[],
  knots: number[],
  weights?: number[]
): CadVec3 {
  const n = controlPoints.length - 1;
  if (n < 0) return { x: 0, y: 0, z: 0 };
  if (n === 0) return controlPoints[0];

  // Safe knot vector if missing or invalid
  let kVec = knots;
  const expectedKnots = n + degree + 2;
  if (!kVec || kVec.length < expectedKnots) {
    kVec = [];
    for (let i = 0; i < expectedKnots; i++) {
      if (i <= degree) kVec.push(0);
      else if (i >= n + 1) kVec.push(1);
      else kVec.push((i - degree) / (n + 1 - degree));
    }
  }

  const uMin = kVec[degree];
  const uMax = kVec[n + 1];
  const u = uMin + Math.max(0, Math.min(0.999999, t)) * (uMax - uMin);

  let span = degree;
  for (let i = degree; i <= n; i++) {
    if (u >= kVec[i] && u < kVec[i + 1]) {
      span = i;
      break;
    }
  }

  const d: Array<{ x: number; y: number; z: number; w: number }> = [];
  for (let j = 0; j <= degree; j++) {
    const idx = Math.max(0, Math.min(n, span - degree + j));
    const cp = controlPoints[idx];
    const w = weights?.[idx] ?? 1;
    d.push({ x: cp.x * w, y: cp.y * w, z: cp.z * w, w });
  }

  for (let r = 1; r <= degree; r++) {
    for (let j = degree; j >= r; j--) {
      const i = span - degree + j;
      const denom = kVec[i + 1 + degree - r] - kVec[i];
      const alpha = Math.abs(denom) > 1e-9 ? (u - kVec[i]) / denom : 0;
      d[j] = {
        x: (1 - alpha) * d[j - 1].x + alpha * d[j].x,
        y: (1 - alpha) * d[j - 1].y + alpha * d[j].y,
        z: (1 - alpha) * d[j - 1].z + alpha * d[j].z,
        w: (1 - alpha) * d[j - 1].w + alpha * d[j].w,
      };
    }
  }

  const out = d[degree];
  const w = Math.abs(out.w) > 1e-9 ? out.w : 1;
  return { x: out.x / w, y: out.y / w, z: out.z / w };
}

function parseAcadToCadElements(
  bytes: Uint8Array,
  isDwg: boolean,
  fileName: string,
  unitOverride: ImportUnitChoice
): CadImportResult {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const acadDoc = isDwg
    ? new DwgReader(ab).read()
    : new DxfReader(bytes).read();

  const scale = acadUnitScale(acadDoc.header?.insUnits, unitOverride);
  const sketchLines: CadSketchLine[] = [];
  const sketchCircles: CadSketchCircle[] = [];
  const sketchArcs: CadSketchArc[] = [];
  const meshTris: Array<[CadVec3, CadVec3, CadVec3]> = [];
  const warnings: string[] = [];

  const applyMat = (p: { x: number; y: number; z?: number }, m: THREE.Matrix4): CadVec3 => {
    const v = new THREE.Vector3(p.x * scale, p.y * scale, (p.z ?? 0) * scale).applyMatrix4(m);
    return { x: v.x, y: v.y, z: v.z };
  };

  const pushPolylineSegs = (
    pts: Array<{ x: number; y: number; z?: number; bulge?: number }>,
    closed: boolean,
    mat: THREE.Matrix4
  ) => {
    const count = pts.length;
    if (count < 2) return;
    const edgeCount = closed ? count : count - 1;
    for (let i = 0; i < edgeCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % count];
      const pa = applyMat(a, mat);
      const pb = applyMat(b, mat);
      const dist = Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z);
      if (dist < 0.05) continue;

      const bulge = a.bulge ?? 0;
      if (Math.abs(bulge) > 1e-4) {
        // Exact DXF bulge arc to CadSketchArc
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const chord = Math.hypot(dx, dy);
        if (chord > 0.1) {
          const theta = 4 * Math.atan(bulge);
          const radiusMm = Math.abs(chord / (2 * Math.sin(theta * 0.5)));
          const sagitta = (chord * 0.5) * Math.tan(theta * 0.25);
          const dirX = dx / chord;
          const dirY = dy / chord;
          const perpX = -dirY;
          const perpY = dirX;
          const midX = (pa.x + pb.x) * 0.5;
          const midY = (pa.y + pb.y) * 0.5;
          // Center offset from midpoint: (chord/2) / tan(theta/2) to the left if bulge > 0
          const centerOffset = (chord * 0.5) / Math.tan(theta * 0.5);
          const center: CadVec3 = {
            x: midX + perpX * centerOffset,
            y: midY + perpY * centerOffset,
            z: (pa.z + pb.z) * 0.5,
          };
          const startAng = Math.atan2(pa.y - center.y, pa.x - center.x);
          const endAng = startAng + theta;
          const midPt: CadVec3 = {
            x: midX + perpX * (-sagitta),
            y: midY + perpY * (-sagitta),
            z: center.z,
          };
          if (Number.isFinite(radiusMm) && radiusMm < 100000) {
            sketchArcs.push({
              id: nextImpId("dxf-arc"),
              kind: "arc",
              name: `Bogen R${radiusMm.toFixed(1)}`,
              camKind: "bogen",
              center,
              radiusMm,
              normal: { x: 0, y: 0, z: 1 },
              startAngleRad: startAng,
              endAngleRad: endAng,
              p1: pa,
              p2: pb,
              midPoint: midPt,
            });
            continue;
          }
        }
      }

      sketchLines.push({
        id: nextImpId("dxf-line"),
        kind: "line",
        name: `Linie ${dist.toFixed(1)}mm`,
        camKind: "kontur",
        p1: pa,
        p2: pb,
      });
    }
  };

  const visitEntity = (ent: AcadEntity, mat: THREE.Matrix4, depth = 0) => {
    if (!ent || depth > 8) return;

    if (ent instanceof DxfLine) {
      const p1 = applyMat(ent.startPoint, mat);
      const p2 = applyMat(ent.endPoint, mat);
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z);
      if (len >= 0.05) {
        sketchLines.push({
          id: nextImpId("dxf-line"),
          kind: "line",
          name: `Linie ${len.toFixed(1)}mm`,
          camKind: "kontur",
          p1,
          p2,
        });
      }
      return;
    }

    if (ent instanceof DxfLwPolyline) {
      const verts = ent.vertices.map((v) => ({
        x: v.location.x,
        y: v.location.y,
        z: ent.elevation ?? 0,
        bulge: v.bulge ?? 0,
      }));
      pushPolylineSegs(verts, Boolean(ent.isClosed), mat);
      return;
    }

    if (ent instanceof DxfPolyline2D || ent instanceof DxfPolyline3D) {
      const verts = ent.vertices.map((v) => {
        const vx = v as unknown as { location?: { x: number; y: number; z?: number }; bulge?: number };
        const loc = vx.location ?? { x: 0, y: 0, z: 0 };
        return {
          x: loc.x,
          y: loc.y,
          z: loc.z ?? 0,
          bulge: vx.bulge ?? 0,
        };
      });
      pushPolylineSegs(verts, Boolean(ent.isClosed), mat);
      return;
    }

    if (ent instanceof DxfCircle) {
      const center = applyMat(ent.center, mat);
      const sx = new THREE.Vector3(1, 0, 0).applyMatrix4(mat).sub(new THREE.Vector3(0, 0, 0).applyMatrix4(mat)).length() || 1;
      const radiusMm = ent.radius * scale * sx;
      if (radiusMm > 0.05) {
        const nVec = ent.normal
          ? new THREE.Vector3(ent.normal.x, ent.normal.y, ent.normal.z)
              .transformDirection(mat)
              .normalize()
          : new THREE.Vector3(0, 0, 1);
        sketchCircles.push({
          id: nextImpId("dxf-circ"),
          kind: "circle",
          name: `Kreis Ø${(radiusMm * 2).toFixed(1)}mm`,
          camKind: "bohrung",
          center,
          radiusMm,
          normal: { x: nVec.x, y: nVec.y, z: nVec.z },
        });
      }
      return;
    }

    if (ent instanceof DxfArc) {
      const center = applyMat(ent.center, mat);
      const sx = new THREE.Vector3(1, 0, 0).applyMatrix4(mat).sub(new THREE.Vector3(0, 0, 0).applyMatrix4(mat)).length() || 1;
      const radiusMm = ent.radius * scale * sx;
      if (radiusMm > 0.05) {
        const nVec = ent.normal
          ? new THREE.Vector3(ent.normal.x, ent.normal.y, ent.normal.z)
              .transformDirection(mat)
              .normalize()
          : new THREE.Vector3(0, 0, 1);
        const norm: CadVec3 = { x: nVec.x, y: nVec.y, z: nVec.z };
        const { u, v } = cadOrthonormalBasis(norm);
        const startA = ent.startAngle;
        let endA = ent.endAngle;
        if (endA <= startA) endA += Math.PI * 2;
        const evalPt = (ang: number): CadVec3 => {
          const lx = Math.cos(ang) * ent.radius * scale;
          const ly = Math.sin(ang) * ent.radius * scale;
          const pLocal = {
            x: ent.center.x * scale + u.x * lx + v.x * ly,
            y: ent.center.y * scale + u.y * lx + v.y * ly,
            z: (ent.center.z ?? 0) * scale + u.z * lx + v.z * ly,
          };
          const pv = new THREE.Vector3(pLocal.x, pLocal.y, pLocal.z).applyMatrix4(mat);
          return { x: pv.x, y: pv.y, z: pv.z };
        };
        const p1 = evalPt(startA);
        const p2 = evalPt(endA);
        const midPt = evalPt((startA + endA) * 0.5);
        sketchArcs.push({
          id: nextImpId("dxf-arc"),
          kind: "arc",
          name: `Bogen R${radiusMm.toFixed(1)}`,
          camKind: "bogen",
          center,
          radiusMm,
          normal: norm,
          startAngleRad: startA,
          endAngleRad: endA,
          p1,
          p2,
          midPoint: midPt,
        });
      }
      return;
    }

    if (ent instanceof DxfEllipse) {
      const steps = 32;
      const startP = ent.startParameter ?? 0;
      const endP = ent.endParameter ?? Math.PI * 2;
      const closed = Math.abs(endP - startP - Math.PI * 2) < 1e-3;
      const c = ent.center;
      const maj = ent.majorAxisEndPoint; // major axis vector relative to center
      const majLen = Math.hypot(maj.x, maj.y, maj.z ?? 0) || 1;
      const nVec = ent.normal ?? { x: 0, y: 0, z: 1 };
      const minDir = normalizeCadVec(crossCadVec(normalizeCadVec({ x: nVec.x, y: nVec.y, z: nVec.z ?? 1 }), { x: maj.x, y: maj.y, z: maj.z ?? 0 }));
      const minLen = majLen * (ent.radiusRatio || 1);
      const pts: CadVec3[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = startP + ((endP - startP) * i) / steps;
        const ct = Math.cos(t);
        const st = Math.sin(t);
        pts.push(
          applyMat(
            {
              x: c.x + maj.x * ct + minDir.x * minLen * st,
              y: c.y + maj.y * ct + minDir.y * minLen * st,
              z: (c.z ?? 0) + (maj.z ?? 0) * ct + minDir.z * minLen * st,
            },
            mat
          )
        );
      }
      for (let i = 0; i < (closed ? steps : steps); i++) {
        const pa = pts[i];
        const pb = pts[(i + 1) % pts.length];
        const len = Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z);
        if (len >= 0.05) {
          sketchLines.push({
            id: nextImpId("dxf-ell"),
            kind: "line",
            name: `Ellipse-Seg ${len.toFixed(1)}mm`,
            camKind: "kontur",
            p1: pa,
            p2: pb,
          });
        }
      }
      return;
    }

    if (ent instanceof DxfSpline) {
      const ctrl = ent.controlPoints.map((p) => applyMat(p, mat));
      const fit = ent.fitPoints.map((p) => applyMat(p, mat));
      const pts: CadVec3[] = [];
      if (ctrl.length >= 2) {
        const deg = Math.max(1, Math.min(ent.degree || 3, ctrl.length - 1));
        const steps = Math.max(16, Math.min(64, ctrl.length * 6));
        for (let i = 0; i <= steps; i++) {
          pts.push(evalBSplinePoint(i / steps, deg, ctrl, ent.knots ?? [], ent.weights));
        }
      } else if (fit.length >= 2) {
        pts.push(...fit);
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const pa = pts[i];
        const pb = pts[i + 1];
        const len = Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z);
        if (len >= 0.05) {
          sketchLines.push({
            id: nextImpId("dxf-spl"),
            kind: "line",
            name: `Spline-Seg`,
            camKind: "kontur",
            p1: pa,
            p2: pb,
          });
        }
      }
      return;
    }

    if (ent instanceof DxfFace3D || ent instanceof DxfSolidEntity) {
      const p1 = applyMat(ent.firstCorner, mat);
      const p2 = applyMat(ent.secondCorner, mat);
      const p3 = applyMat(ent.thirdCorner, mat);
      const p4 = applyMat(ent.fourthCorner, mat);
      meshTris.push([p1, p2, p3]);
      const d34 = Math.hypot(p4.x - p3.x, p4.y - p3.y, p4.z - p3.z);
      if (d34 > 0.05) {
        meshTris.push([p1, p3, p4]);
      }
      return;
    }

    if (ent instanceof DxfMesh) {
      const verts = ent.vertices.map((v) => applyMat(v, mat));
      for (const f of ent.faces) {
        if (f.length >= 3) {
          for (let i = 1; i + 1 < f.length; i++) {
            const a = verts[f[0]];
            const b = verts[f[i]];
            const c = verts[f[i + 1]];
            if (a && b && c) meshTris.push([a, b, c]);
          }
        }
      }
      return;
    }

    if (ent instanceof DxfInsert && ent.block) {
      const br: DxfBlockRecord = ent.block;
      const insPt = ent.insertPoint ?? { x: 0, y: 0, z: 0 };
      const localM = new THREE.Matrix4()
        .makeTranslation(insPt.x * scale, insPt.y * scale, (insPt.z ?? 0) * scale)
        .multiply(new THREE.Matrix4().makeRotationZ(ent.rotation ?? 0))
        .multiply(new THREE.Matrix4().makeScale(ent.xScale || 1, ent.yScale || 1, ent.zScale || 1));
      const nextM = mat.clone().multiply(localM);
      for (const child of br.entities) {
        visitEntity(child, nextM, depth + 1);
      }
    }
  };

  const ident = new THREE.Matrix4();
  for (const ent of acadDoc.entities ?? []) {
    visitEntity(ent, ident, 0);
  }

  const solids: CadSolid[] = [];
  if (meshTris.length > 0) {
    const meshBrep = buildBRepFromTriangleSoup(
      nextImpId("acad-solid"),
      stripExt(fileName),
      meshTris,
      "buche"
    );
    if (meshBrep) solids.push(meshBrep);
  }

  // Detect closed planar sketch faces from imported DXF/DWG lines & arcs
  let sketchFaces: CadSketchFace[] = [];
  if (sketchLines.length > 0 || sketchArcs.length > 0) {
    sketchFaces = detectClosedLoopsAndBuildFaces(
      sketchLines,
      sketchArcs,
      [],
      "",
      undefined,
      "buche",
      "gehobelt_4s"
    );
  }

  const totalCount =
    solids.length +
    sketchLines.length +
    sketchCircles.length +
    sketchArcs.length +
    sketchFaces.length;
  if (totalCount === 0) {
    warnings.push("Keine unterstützten Linien-, Bogen-, Kreis- oder 3D-Elemente in dieser Datei gefunden.");
  }

  return {
    formatLabel: isDwg ? "DWG" : "DXF",
    fileName,
    solids,
    sketchLines,
    sketchCircles,
    sketchArcs,
    sketchFaces,
    componentDefs: [],
    componentInstances: [],
    summary: `${isDwg ? "DWG" : "DXF"} „${fileName}“ importiert (${sketchLines.length} Linien, ${sketchCircles.length} Kreise, ${sketchArcs.length} Bögen, ${sketchFaces.length} Flächen, ${solids.length} 3D-Körper).`,
    warnings,
  };
}

function glMatrixToCadPlacement(mGl: THREE.Matrix4): {
  offset: CadVec3;
  axes: CadComponentAxes;
  scaleVec: CadVec3;
} {
  // Coordinate map between glTF Y-up (m) and CAD Z-up (mm):
  //   P_cad = T * P_gl   where  x_cad = 1000 * x_gl,  y_cad = -1000 * z_gl,  z_cad = 1000 * y_gl
  const basisMap = new THREE.Matrix4().set(
    1, 0, 0, 0,
    0, 0, -1, 0,
    0, 1, 0, 0,
    0, 0, 0, 1
  );
  const basisInv = new THREE.Matrix4().set(
    1, 0, 0, 0,
    0, 0, 1, 0,
    0, -1, 0, 0,
    0, 0, 0, 1
  );
  const mCad = new THREE.Matrix4().multiplyMatrices(basisMap, mGl).multiply(basisInv);
  const e = mCad.elements; // column-major
  const colX = { x: e[0], y: e[1], z: e[2] };
  const colY = { x: e[4], y: e[5], z: e[6] };
  const colZ = { x: e[8], y: e[9], z: e[10] };
  const sx = Math.hypot(colX.x, colX.y, colX.z) || 1;
  const sy = Math.hypot(colY.x, colY.y, colY.z) || 1;
  const sz = Math.hypot(colZ.x, colZ.y, colZ.z) || 1;
  const xAxis = { x: colX.x / sx, y: colX.y / sx, z: colX.z / sx };
  const yAxis = { x: colY.x / sy, y: colY.y / sy, z: colY.z / sy };
  const zAxis = { x: colZ.x / sz, y: colZ.y / sz, z: colZ.z / sz };
  const det = dotCadVec(xAxis, crossCadVec(yAxis, zAxis));
  const axes = normalizeComponentAxes({
    xAxis: det < 0 ? { x: -xAxis.x, y: -xAxis.y, z: -xAxis.z } : xAxis,
    yAxis,
    zAxis,
  });
  return {
    offset: { x: e[12] * 1000, y: e[13] * 1000, z: e[14] * 1000 },
    axes: det < 0 ? { ...axes, xAxis: { x: -axes.xAxis.x, y: -axes.xAxis.y, z: -axes.xAxis.z } } : axes,
    scaleVec: { x: det < 0 ? -sx : sx, y: sy, z: sz },
  };
}

function parseSkpToCadElements(
  bytes: Uint8Array,
  fileName: string,
  unitOverride: ImportUnitChoice
): CadImportResult {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const skpScene = buildInstancedScene(ab, { frontSideOnly: true });
  const extraScale = unitOverride === "auto" ? 1 : unitScaleFromChoice(unitOverride, 1);

  const resourceMap = new Map<string, typeof skpScene.meshResources[number]>();
  for (const r of skpScene.meshResources) {
    resourceMap.set(r.id, r);
  }

  const componentDefs: CadComponentDef[] = [];
  const componentInstances: CadComponentInstance[] = [];
  const solids: CadSolid[] = [];
  const warnings: string[] = [];

  // Map meshResourceId + scale key -> ComponentDefId so shared SketchUp components remain linked!
  const defByResKey = new Map<string, string>();
  const ensureDefForResource = (
    resId: string,
    nodeName: string,
    scaleVec: CadVec3
  ): string | null => {
    const res = resourceMap.get(resId);
    if (!res || res.primitives.length === 0) return null;
    const sk = `${resId}_${scaleVec.x.toFixed(3)}_${scaleVec.y.toFixed(3)}_${scaleVec.z.toFixed(3)}`;
    const existing = defByResKey.get(sk);
    if (existing) return existing;

    const tris: Array<[CadVec3, CadVec3, CadVec3]> = [];
    const glToCad = (gx: number, gy: number, gz: number): CadVec3 => ({
      x: gx * 1000 * scaleVec.x * extraScale,
      y: -gz * 1000 * scaleVec.y * extraScale,
      z: gy * 1000 * scaleVec.z * extraScale,
    });
    for (const prim of res.primitives) {
      const pos = prim.positions;
      const idx = prim.indices;
      for (let i = 0; i + 2 < idx.length; i += 3) {
        const a = idx[i] * 3;
        const b = idx[i + 1] * 3;
        const c = idx[i + 2] * 3;
        tris.push([
          glToCad(pos[a], pos[a + 1], pos[a + 2]),
          glToCad(pos[b], pos[b + 1], pos[b + 2]),
          glToCad(pos[c], pos[c + 1], pos[c + 2]),
        ]);
      }
    }

    const defId = nextImpId("skp-def");
    const defLabel = res.definitionName && res.definitionName !== "ROOT"
      ? res.definitionName
      : nodeName || stripExt(fileName);
    const brep = buildBRepFromTriangleSoup(
      nextImpId("skp-solid"),
      defLabel,
      tris,
      "buche",
      defId
    );
    if (!brep) return null;

    componentDefs.push({
      id: defId,
      definitionName: defLabel,
      description: `Importiert aus SketchUp (${fileName})`,
      isGroup: false,
      materialId: "buche",
      surfaceFinish: "gehobelt_4s",
      grainAxis: "Y",
      oversizeLengthMm: 0,
      oversizeWidthMm: 0,
      oversizeThicknessMm: 0,
    });
    solids.push(brep);
    defByResKey.set(sk, defId);
    return defId;
  };

  const walkNode = (node: typeof skpScene.sceneHierarchy, parentMat: THREE.Matrix4) => {
    const localM = new THREE.Matrix4().fromArray(node.matrix);
    const worldM = new THREE.Matrix4().multiplyMatrices(parentMat, localM);

    if (node.meshResourceId) {
      const { offset, axes, scaleVec } = glMatrixToCadPlacement(worldM);
      if (node.definitionName === "ROOT" && node.children.length === 0 && node.name === "ROOT") {
        // Top-level loose SketchUp geometry -> loose solid
        const res = resourceMap.get(node.meshResourceId);
        if (res) {
          const tris: Array<[CadVec3, CadVec3, CadVec3]> = [];
          for (const prim of res.primitives) {
            const pos = prim.positions;
            const idx = prim.indices;
            for (let i = 0; i + 2 < idx.length; i += 3) {
              const a = idx[i] * 3;
              const b = idx[i + 1] * 3;
              const c = idx[i + 2] * 3;
              const pa = new THREE.Vector3(pos[a], pos[a + 1], pos[a + 2]).applyMatrix4(worldM);
              const pb = new THREE.Vector3(pos[b], pos[b + 1], pos[b + 2]).applyMatrix4(worldM);
              const pc = new THREE.Vector3(pos[c], pos[c + 1], pos[c + 2]).applyMatrix4(worldM);
              tris.push([
                { x: pa.x * 1000 * extraScale, y: -pa.z * 1000 * extraScale, z: pa.y * 1000 * extraScale },
                { x: pb.x * 1000 * extraScale, y: -pb.z * 1000 * extraScale, z: pb.y * 1000 * extraScale },
                { x: pc.x * 1000 * extraScale, y: -pc.z * 1000 * extraScale, z: pc.y * 1000 * extraScale },
              ]);
            }
          }
          const loose = buildBRepFromTriangleSoup(
            nextImpId("skp-loose"),
            stripExt(fileName),
            tris,
            "buche"
          );
          if (loose) solids.push(loose);
        }
      } else {
        const defId = ensureDefForResource(
          node.meshResourceId,
          node.name || node.definitionName || stripExt(fileName),
          { x: Math.abs(scaleVec.x), y: Math.abs(scaleVec.y), z: Math.abs(scaleVec.z) }
        );
        if (defId) {
          componentInstances.push({
            id: nextImpId("skp-inst"),
            definitionId: defId,
            instanceName: node.name || node.definitionName || `Komponente ${componentInstances.length + 1}`,
            offset: {
              x: offset.x * extraScale,
              y: offset.y * extraScale,
              z: offset.z * extraScale,
            },
            axes,
          });
        }
      }
    }

    for (const ch of node.children) {
      walkNode(ch, worldM);
    }
  };

  walkNode(skpScene.sceneHierarchy, new THREE.Matrix4());

  return {
    formatLabel: "SKP",
    fileName,
    solids,
    sketchLines: [],
    sketchCircles: [],
    sketchArcs: [],
    sketchFaces: [],
    componentDefs,
    componentInstances,
    summary: `SketchUp (.skp) „${fileName}“ importiert (${componentDefs.length} Komponententypen, ${componentInstances.length} Instanzen, ${solids.length} B-Rep Körper).`,
    warnings,
  };
}

function parseSvgToCadElements(
  svgText: string,
  fileName: string,
  unitOverride: ImportUnitChoice
): CadImportResult {
  const loader = new SVGLoader();
  const parsed = loader.parse(svgText);
  const scale = unitOverride === "auto" ? 1 : unitScaleFromChoice(unitOverride, 1);
  const sketchLines: CadSketchLine[] = [];
  const warnings: string[] = [];

  for (const sp of parsed.paths) {
    for (const sub of sp.subPaths) {
      const pts = sub.getPoints(16);
      if (pts.length < 2) continue;
      for (let i = 0; i < pts.length - 1; i++) {
        const pa: CadVec3 = { x: pts[i].x * scale, y: -pts[i].y * scale, z: 0 };
        const pb: CadVec3 = { x: pts[i + 1].x * scale, y: -pts[i + 1].y * scale, z: 0 };
        const len = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        if (len >= 0.05) {
          sketchLines.push({
            id: nextImpId("svg-line"),
            kind: "line",
            name: `SVG-Linie ${len.toFixed(1)}mm`,
            camKind: "kontur",
            p1: pa,
            p2: pb,
          });
        }
      }
    }
  }

  const sketchFaces =
    sketchLines.length >= 3
      ? detectClosedLoopsAndBuildFaces(
          sketchLines,
          [],
          [],
          "",
          undefined,
          "buche",
          "gehobelt_4s"
        )
      : [];

  return {
    formatLabel: "SVG",
    fileName,
    solids: [],
    sketchLines,
    sketchCircles: [],
    sketchArcs: [],
    sketchFaces,
    componentDefs: [],
    componentInstances: [],
    summary: `SVG „${fileName}“ importiert (${sketchLines.length} Linien, ${sketchFaces.length} geschlossene Flächen).`,
    warnings,
  };
}

export async function importCadFileToElements(
  file: File,
  unitOverride: ImportUnitChoice = "auto"
): Promise<CadImportResult> {
  const fileName = file.name;
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".json") || lower.endsWith(".cad.json")) {
    const text = await file.text();
    const raw = JSON.parse(text) as Partial<CadProjectDoc> & { name?: string };
    if (!Array.isArray(raw.solids) || !Array.isArray(raw.componentInstances)) {
      throw new Error("Ungültiges CAD-JSON-Projektformat.");
    }
    const replaceDoc: CadProjectDoc = {
      projectName: raw.projectName || raw.name || stripExt(fileName),
      solids: raw.solids,
      sketchLines: Array.isArray(raw.sketchLines) ? raw.sketchLines : [],
      sketchCircles: Array.isArray(raw.sketchCircles) ? raw.sketchCircles : [],
      sketchArcs: Array.isArray(raw.sketchArcs) ? raw.sketchArcs : [],
      sketchRects: Array.isArray(raw.sketchRects) ? raw.sketchRects : [],
      sketchFaces: Array.isArray(raw.sketchFaces) ? raw.sketchFaces : [],
      dimensions: Array.isArray(raw.dimensions) ? raw.dimensions : [],
      componentDefs: Array.isArray(raw.componentDefs) ? raw.componentDefs : [],
      componentInstances: raw.componentInstances,
    };
    return {
      formatLabel: "CAD-JSON",
      fileName,
      solids: [],
      sketchLines: [],
      sketchCircles: [],
      sketchArcs: [],
      sketchFaces: [],
      componentDefs: [],
      componentInstances: [],
      replaceDoc,
      summary: `CAD-Projekt „${fileName}“ geöffnet.`,
      warnings: [],
    };
  }

  if (lower.endsWith(".stp") || lower.endsWith(".step")) {
    const text = await file.text();
    return parseStepToCadElements(text, fileName, unitOverride);
  }

  if (lower.endsWith(".dxf") || lower.endsWith(".dwg")) {
    const buf = await file.arrayBuffer();
    return parseAcadToCadElements(
      new Uint8Array(buf),
      lower.endsWith(".dwg"),
      fileName,
      unitOverride
    );
  }

  if (lower.endsWith(".skp")) {
    const buf = await file.arrayBuffer();
    return parseSkpToCadElements(new Uint8Array(buf), fileName, unitOverride);
  }

  if (lower.endsWith(".svg")) {
    const text = await file.text();
    return parseSvgToCadElements(text, fileName, unitOverride);
  }

  if (lower.endsWith(".stl")) {
    const buf = await file.arrayBuffer();
    const geom = new STLLoader().parse(buf);
    const scale = unitScaleFromChoice(unitOverride, 1);
    const brep = bufferGeometryToBRep(
      geom,
      nextImpId("stl-solid"),
      stripExt(fileName),
      (x, y, z) => ({ x: x * scale, y: y * scale, z: z * scale }),
      "buche"
    );
    geom.dispose();
    return {
      formatLabel: "STL",
      fileName,
      solids: brep ? [brep] : [],
      sketchLines: [],
      sketchCircles: [],
      sketchArcs: [],
      sketchFaces: [],
      componentDefs: [],
      componentInstances: [],
      summary: `STL „${fileName}“ importiert (${brep ? `${brep.faces.length} Flächen` : "leer"}).`,
      warnings: brep ? [] : ["Keine gültigen Dreiecke in der STL-Datei gefunden."],
    };
  }

  if (lower.endsWith(".ply")) {
    const buf = await file.arrayBuffer();
    const geom = new PLYLoader().parse(buf);
    const scale = unitScaleFromChoice(unitOverride, 1);
    const brep = bufferGeometryToBRep(
      geom,
      nextImpId("ply-solid"),
      stripExt(fileName),
      (x, y, z) => ({ x: x * scale, y: y * scale, z: z * scale }),
      "buche"
    );
    geom.dispose();
    return {
      formatLabel: "PLY",
      fileName,
      solids: brep ? [brep] : [],
      sketchLines: [],
      sketchCircles: [],
      sketchArcs: [],
      sketchFaces: [],
      componentDefs: [],
      componentInstances: [],
      summary: `PLY „${fileName}“ importiert (${brep ? `${brep.faces.length} Flächen` : "leer"}).`,
      warnings: brep ? [] : ["Keine gültige Geometrie in der PLY-Datei gefunden."],
    };
  }

  if (lower.endsWith(".obj")) {
    const text = await file.text();
    const group = new OBJLoader().parse(text);
    const scale = unitScaleFromChoice(unitOverride, 1);
    const solids = threeMeshGroupToSolids(
      group,
      stripExt(fileName),
      (v) => ({ x: v.x * scale, y: v.y * scale, z: v.z * scale }),
      "buche"
    );
    return {
      formatLabel: "OBJ",
      fileName,
      solids,
      sketchLines: [],
      sketchCircles: [],
      sketchArcs: [],
      sketchFaces: [],
      componentDefs: [],
      componentInstances: [],
      summary: `OBJ „${fileName}“ importiert (${solids.length} Körper).`,
      warnings: solids.length === 0 ? ["Keine Netzgeometrie in der OBJ-Datei gefunden."] : [],
    };
  }

  if (lower.endsWith(".3mf")) {
    const buf = await file.arrayBuffer();
    const group = new ThreeMFLoader().parse(buf);
    const scale = unitScaleFromChoice(unitOverride, 1);
    const solids = threeMeshGroupToSolids(
      group,
      stripExt(fileName),
      (v) => ({ x: v.x * scale, y: v.y * scale, z: v.z * scale }),
      "buche"
    );
    return {
      formatLabel: "3MF",
      fileName,
      solids,
      sketchLines: [],
      sketchCircles: [],
      sketchArcs: [],
      sketchFaces: [],
      componentDefs: [],
      componentInstances: [],
      summary: `3MF „${fileName}“ importiert (${solids.length} Körper).`,
      warnings: solids.length === 0 ? ["Keine Netzgeometrie in der 3MF-Datei gefunden."] : [],
    };
  }

  if (lower.endsWith(".glb") || lower.endsWith(".gltf")) {
    const buf = await file.arrayBuffer();
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buf, "", resolve, reject);
    });
    // glTF spec is metres & Y-up -> convert to CAD mm & Z-up
    const scale = unitOverride === "auto" ? 1000 : unitScaleFromChoice(unitOverride, 1000);
    const solids = threeMeshGroupToSolids(
      gltf.scene,
      stripExt(fileName),
      (v) => ({ x: v.x * scale, y: -v.z * scale, z: v.y * scale }),
      "buche"
    );
    return {
      formatLabel: lower.endsWith(".glb") ? "GLB" : "glTF",
      fileName,
      solids,
      sketchLines: [],
      sketchCircles: [],
      sketchArcs: [],
      sketchFaces: [],
      componentDefs: [],
      componentInstances: [],
      summary: `${lower.endsWith(".glb") ? "GLB" : "glTF"} „${fileName}“ importiert (${solids.length} Körper).`,
      warnings: solids.length === 0 ? ["Keine Netzgeometrie in der glTF/GLB-Datei gefunden."] : [],
    };
  }

  throw new Error(
    `Dateiformat von „${fileName}“ wird nicht unterstützt. Unterstützt: .stp/.step, .dxf, .dwg, .skp, .stl, .obj, .glb/.gltf, .ply, .3mf, .svg, .json`
  );
}
