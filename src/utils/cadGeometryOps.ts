import {
  CadAnalyticalArcMeta,
  CadBRepArcCurve,
  CadBRepFace,
  CadCamKind,
  CadComponentAxes,
  CadComponentInstance,
  CadTapeDimension,
  CadMaterialId,
  CadPointAnchor,
  CadProfileSegment,
  CadProjectDoc,
  CadSelection,
  CadSketchArc,
  CadSketchCircle,
  CadSketchFace,
  CadSketchLine,
  CadSketchRect,
  CadSketchSpiral,
  CadSolid,
  CadSolidBRep,
  CadSolidBox,
  CadSolidCylinder,
  CadSolidExtrudedShape,
  CadSurfaceFinish,
  CadVec2,
  CadVec3,
  cadOrthonormalBasis,
  compDirToLocal,
  compDirToWorld,
  compLocalToWorld,
  compWorldToLocal,
  computeAnalyticalArcFrom3Points,
  getSolidLocalBounds,
  isComponentAxesMirrored,
  isIdentityComponentAxes,
  mirrorDirAcrossPlane,
  mirrorPointAcrossPlane,
  normalizeComponentAxes,
  realignAxesFromOriginXY,
} from "./cadModel";

export type CadAxisLock = "none" | "x" | "y" | "z";

export interface InferredSketchPlane {
  normal: CadVec3;
  uAxis: CadVec3;
  vAxis: CadVec3;
  axisTag: "x" | "y" | "z" | "face";
  colorHex: string;
  label: string;
}

export function normalizeCadVec(v: CadVec3): CadVec3 {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

export function addCadVec(a: CadVec3, b: CadVec3): CadVec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subCadVec(a: CadVec3, b: CadVec3): CadVec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function dotCadVec(a: CadVec3, b: CadVec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function crossCadVec(a: CadVec3, b: CadVec3): CadVec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/**
 * Infers SketchUp Circle / Rectangle drawing plane automatically from:
 * 1) Explicit arrow-key lock (ArrowRight = Red YZ, ArrowLeft = Green XZ, ArrowUp = Blue XY)
 * 2) Hovered 3D face normal (snaps directly onto oblique/vertical/horizontal faces)
 * 3) Operator camera view direction when in free space (e.g. front/side elevation views!)
 */
export function inferSketchPlaneFromCameraAndHit(
  camDir: CadVec3,
  hitNormal?: CadVec3,
  forcedAxis: CadAxisLock = "none",
  hitOnFace = false
): InferredSketchPlane {
  const makePlane = (
    normalRaw: CadVec3,
    axisTag: InferredSketchPlane["axisTag"]
  ): InferredSketchPlane => {
    const { n, u, v } = cadOrthonormalBasis(normalRaw);
    const absX = Math.abs(n.x);
    const absY = Math.abs(n.y);
    const absZ = Math.abs(n.z);
    if (axisTag === "x" || (absX >= 0.92 && absY < 0.25 && absZ < 0.25)) {
      return {
        normal: n,
        uAxis: u,
        vAxis: v,
        axisTag: "x",
        colorHex: "#dc2626",
        label: "Ebene Rot (Y-Z / X-Normale)",
      };
    }
    if (axisTag === "y" || (absY >= 0.92 && absX < 0.25 && absZ < 0.25)) {
      return {
        normal: n,
        uAxis: u,
        vAxis: v,
        axisTag: "y",
        colorHex: "#16a34a",
        label: "Ebene Grün (X-Z / Y-Normale)",
      };
    }
    if (axisTag === "z" || (absZ >= 0.92 && absX < 0.25 && absY < 0.25)) {
      return {
        normal: n,
        uAxis: u,
        vAxis: v,
        axisTag: "z",
        colorHex: "#2563eb",
        label: "Ebene Blau (X-Y / Z-Normale)",
      };
    }
    return {
      normal: n,
      uAxis: u,
      vAxis: v,
      axisTag: "face",
      colorHex: "#9333ea",
      label: "Auf Schrägfläche",
    };
  };

  if (forcedAxis === "x") return makePlane({ x: 1, y: 0, z: 0 }, "x");
  if (forcedAxis === "y") return makePlane({ x: 0, y: 1, z: 0 }, "y");
  if (forcedAxis === "z") return makePlane({ x: 0, y: 0, z: 1 }, "z");

  if (hitOnFace && hitNormal) {
    return makePlane(hitNormal, "face");
  }

  // Camera view direction heuristic (just like SketchUp when orbiting or looking along cardinal axes!)
  const cd = normalizeCadVec(camDir);
  const ax = Math.abs(cd.x);
  const ay = Math.abs(cd.y);
  const az = Math.abs(cd.z);
  if (ax >= ay && ax >= az * 1.1 && ax >= 0.45) {
    return makePlane({ x: cd.x >= 0 ? -1 : 1, y: 0, z: 0 }, "x");
  }
  if (ay > ax && ay >= az * 1.1 && ay >= 0.45) {
    return makePlane({ x: 0, y: cd.y >= 0 ? -1 : 1, z: 0 }, "y");
  }
  return makePlane({ x: 0, y: 0, z: 1 }, "z");
}

export function computePolygonNormal(pts: CadVec3[]): CadVec3 {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
  }
  return normalizeCadVec({ x: nx, y: ny, z: nz });
}

export function boxToBRep(box: CadSolidBox): CadSolidBRep {
  const x0 = box.origin.x;
  const x1 = box.origin.x + box.sizeX;
  const y0 = box.origin.y;
  const y1 = box.origin.y + box.sizeY;
  const z0 = box.origin.z;
  const z1 = box.origin.z + box.sizeZ;

  const vertices: CadVec3[] = [
    { x: x0, y: y0, z: z0 }, // 0
    { x: x1, y: y0, z: z0 }, // 1
    { x: x1, y: y1, z: z0 }, // 2
    { x: x0, y: y1, z: z0 }, // 3
    { x: x0, y: y0, z: z1 }, // 4
    { x: x1, y: y0, z: z1 }, // 5
    { x: x1, y: y1, z: z1 }, // 6
    { x: x0, y: y1, z: z1 }, // 7
  ];

  // Counter-clockwise vertex indices viewed from outside
  const faces: CadBRepFace[] = [
    { id: "f-bot", vertexIndices: [0, 3, 2, 1], normal: { x: 0, y: 0, z: -1 } },
    { id: "f-top", vertexIndices: [4, 5, 6, 7], normal: { x: 0, y: 0, z: 1 } },
    { id: "f-front", vertexIndices: [0, 1, 5, 4], normal: { x: 0, y: -1, z: 0 } },
    { id: "f-back", vertexIndices: [2, 3, 7, 6], normal: { x: 0, y: 1, z: 0 } },
    { id: "f-left", vertexIndices: [3, 0, 4, 7], normal: { x: -1, y: 0, z: 0 } },
    { id: "f-right", vertexIndices: [1, 2, 6, 5], normal: { x: 1, y: 0, z: 0 } },
  ];

  return {
    id: box.id,
    kind: "brep",
    name: box.name,
    camKind: box.camKind,
    vertices,
    faces,
    isHole: box.isHole,
    includeInCutlist: box.includeInCutlist,
    materialId: box.materialId,
    surfaceFinish: box.surfaceFinish,
    hasCustomMaterial: box.hasCustomMaterial,
    faceMaterials: box.faceMaterials ? { ...box.faceMaterials } : undefined,
    componentDefId: box.componentDefId,
  };
}

const brepEdgesWeakCache = new WeakMap<CadSolidBRep, Array<[number, number]>>();
const solidEdgePairsWeakCache = new WeakMap<
  CadSolid,
  { vertices: CadVec3[]; edges: Array<[number, number]> }
>();

export function getBRepUniqueEdges(brep: CadSolidBRep): Array<[number, number]> {
  const cached = brepEdgesWeakCache.get(brep);
  if (cached) return cached;
  const seen = new Set<string>();
  const edges: Array<[number, number]> = [];
  for (const f of brep.faces) {
    const n = f.vertexIndices.length;
    for (let i = 0; i < n; i++) {
      const a = f.vertexIndices[i];
      const b = f.vertexIndices[(i + 1) % n];
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = `${lo}_${hi}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([a, b]);
      }
    }
  }
  brepEdgesWeakCache.set(brep, edges);
  return edges;
}

export function getSolidEdgePairs(solid: CadSolid): {
  vertices: CadVec3[];
  edges: Array<[number, number]>;
} {
  const cached = solidEdgePairsWeakCache.get(solid);
  if (cached) return cached;
  let result: { vertices: CadVec3[]; edges: Array<[number, number]> };
  if (solid.kind === "box") {
    const brep = boxToBRep(solid);
    result = { vertices: brep.vertices, edges: getBRepUniqueEdges(brep) };
  } else if (solid.kind === "brep") {
    result = { vertices: solid.vertices, edges: getBRepUniqueEdges(solid) };
  } else {
    result = { vertices: [], edges: [] };
  }
  solidEdgePairsWeakCache.set(solid, result);
  return result;
}

function normalizeAndAutofoldFaces(
  vertices: CadVec3[],
  faces: CadBRepFace[]
): CadBRepFace[] {
  const out: CadBRepFace[] = [];
  let splitCounter = 0;

  for (const f of faces) {
    if (f.vertexIndices.length < 3) continue;
    const pts = f.vertexIndices.map((idx) => vertices[idx]);
    const n = computePolygonNormal(pts);

    if (f.vertexIndices.length === 4) {
      // Check quad coplanarity (SketchUp Autofold!)
      const p0 = pts[0];
      let maxDev = 0;
      for (let i = 1; i < 4; i++) {
        const d = Math.abs(dotCadVec(subCadVec(pts[i], p0), n));
        maxDev = Math.max(maxDev, d);
      }
      if (maxDev > 0.15) {
        // Choose shorter diagonal for clean wood bevels/chamfers
        const diag02 = Math.hypot(
          pts[2].x - pts[0].x,
          pts[2].y - pts[0].y,
          pts[2].z - pts[0].z
        );
        const diag13 = Math.hypot(
          pts[3].x - pts[1].x,
          pts[3].y - pts[1].y,
          pts[3].z - pts[1].z
        );
        if (diag02 <= diag13) {
          const tri1 = [f.vertexIndices[0], f.vertexIndices[1], f.vertexIndices[2]];
          const tri2 = [f.vertexIndices[0], f.vertexIndices[2], f.vertexIndices[3]];
          out.push(
            {
              id: `${f.id}_af${++splitCounter}`,
              vertexIndices: tri1,
              normal: computePolygonNormal(tri1.map((k) => vertices[k])),
            },
            {
              id: `${f.id}_af${++splitCounter}`,
              vertexIndices: tri2,
              normal: computePolygonNormal(tri2.map((k) => vertices[k])),
            }
          );
        } else {
          const tri1 = [f.vertexIndices[0], f.vertexIndices[1], f.vertexIndices[3]];
          const tri2 = [f.vertexIndices[1], f.vertexIndices[2], f.vertexIndices[3]];
          out.push(
            {
              id: `${f.id}_af${++splitCounter}`,
              vertexIndices: tri1,
              normal: computePolygonNormal(tri1.map((k) => vertices[k])),
            },
            {
              id: `${f.id}_af${++splitCounter}`,
              vertexIndices: tri2,
              normal: computePolygonNormal(tri2.map((k) => vertices[k])),
            }
          );
        }
        continue;
      }
    } else if (f.vertexIndices.length >= 5) {
      // Check non-planar n-gon (e.g. pentagons created by splitting a face and bending/moving top half!)
      const p0 = pts[0];
      let maxDev = 0;
      for (let i = 1; i < pts.length; i++) {
        const d = Math.abs(dotCadVec(subCadVec(pts[i], p0), n));
        maxDev = Math.max(maxDev, d);
      }
      if (maxDev > 0.15) {
        const { u, v } = cadOrthonormalBasis(n);
        const proj2D = pts.map((p) => {
          const r = subCadVec(p, p0);
          return { x: dotCadVec(r, u), y: dotCadVec(r, v) };
        });
        const rem = f.vertexIndices.map((vi, idx) => ({ vi, p: proj2D[idx] }));
        let area2 = 0;
        for (let i = 0; i < rem.length; i++) {
          const a = rem[i].p;
          const b = rem[(i + 1) % rem.length].p;
          area2 += a.x * b.y - b.x * a.y;
        }
        const ccwSign = area2 >= 0 ? 1 : -1;
        const pointInTri2D = (pt: CadVec2, a: CadVec2, b: CadVec2, c: CadVec2) => {
          const c1 = (b.x - a.x) * (pt.y - a.y) - (b.y - a.y) * (pt.x - a.x);
          const c2 = (c.x - b.x) * (pt.y - b.y) - (c.y - b.y) * (pt.x - b.x);
          const c3 = (a.x - c.x) * (pt.y - c.y) - (a.y - c.y) * (pt.x - c.x);
          return ccwSign >= 0 ? c1 >= -1e-4 && c2 >= -1e-4 && c3 >= -1e-4 : c1 <= 1e-4 && c2 <= 1e-4 && c3 <= 1e-4;
        };
        let guard = 0;
        while (rem.length > 3 && guard < 120) {
          guard++;
          let clipped = false;
          for (let i = 0; i < rem.length; i++) {
            const prev = rem[(i - 1 + rem.length) % rem.length];
            const curr = rem[i];
            const next = rem[(i + 1) % rem.length];
            const cross =
              ((curr.p.x - prev.p.x) * (next.p.y - prev.p.y) -
                (curr.p.y - prev.p.y) * (next.p.x - prev.p.x)) *
              ccwSign;
            if (cross <= 1e-5) continue;
            let containsOther = false;
            for (let j = 0; j < rem.length; j++) {
              if (j === i || j === (i - 1 + rem.length) % rem.length || j === (i + 1) % rem.length) {
                continue;
              }
              if (pointInTri2D(rem[j].p, prev.p, curr.p, next.p)) {
                containsOther = true;
                break;
              }
            }
            if (!containsOther) {
              const tri = [prev.vi, curr.vi, next.vi];
              out.push({
                id: `${f.id}_af${++splitCounter}`,
                vertexIndices: tri,
                normal: computePolygonNormal(tri.map((k) => vertices[k])),
              });
              rem.splice(i, 1);
              clipped = true;
              break;
            }
          }
          if (!clipped) break;
        }
        if (rem.length === 3) {
          const tri = [rem[0].vi, rem[1].vi, rem[2].vi];
          out.push({
            id: `${f.id}_af${++splitCounter}`,
            vertexIndices: tri,
            normal: computePolygonNormal(tri.map((k) => vertices[k])),
          });
        } else if (rem.length > 3) {
          for (let i = 1; i + 1 < rem.length; i++) {
            const tri = [rem[0].vi, rem[i].vi, rem[i + 1].vi];
            out.push({
              id: `${f.id}_af${++splitCounter}`,
              vertexIndices: tri,
              normal: computePolygonNormal(tri.map((k) => vertices[k])),
            });
          }
        }
        continue;
      }
    }

    out.push({
      ...f,
      normal: n,
    });
  }

  return out;
}

/**
 * Translates an arbitrary subset of vertices (e.g. a whole face + bounding edges/arcs)
 * of a box, B-Rep, or extruded_shape solid and adapts all adjacent faces cleanly via autofold.
 */
export function moveSolidVertices(
  solid: CadSolid,
  vertexIndices: Iterable<number>,
  delta: CadVec3
): CadSolid {
  const vSet = new Set<number>();
  for (const vi of vertexIndices) {
    if (Number.isInteger(vi) && vi >= 0) vSet.add(vi);
  }
  if (vSet.size === 0) return solid;

  const baseBrep =
    solid.kind === "box"
      ? boxToBRep(solid)
      : solid.kind === "brep"
      ? solid
      : solid.kind === "extruded_shape"
      ? extrudedShapeToBRepFallback(solid)
      : null;
  if (!baseBrep) return solid;

  let anyValid = false;
  for (const vi of vSet) {
    if (vi < baseBrep.vertices.length) {
      anyValid = true;
      break;
    }
  }
  if (!anyValid) return solid;

  const nextVerts = baseBrep.vertices.map((v, idx) =>
    vSet.has(idx)
      ? { x: v.x + delta.x, y: v.y + delta.y, z: v.z + delta.z }
      : { ...v }
  );

  const nextFaces = normalizeAndAutofoldFaces(nextVerts, baseBrep.faces);
  const nextFaceMats = copyFaceMaterialsToAutofoldChildren(baseBrep.faceMaterials, nextFaces);

  let nextArcCurves = baseBrep.arcCurves;
  if (nextArcCurves && nextArcCurves.length > 0) {
    nextArcCurves = nextArcCurves
      .filter((ac) => {
        const allTouched = ac.vertexIndices.every((vi) => vSet.has(vi));
        const noneTouched = ac.vertexIndices.every((vi) => !vSet.has(vi));
        return allTouched || noneTouched;
      })
      .map((ac) => {
        const allTouched = ac.vertexIndices.every((vi) => vSet.has(vi));
        if (!allTouched) return ac;
        return {
          ...ac,
          center: addCadVec(ac.center, delta),
          p1: addCadVec(ac.p1, delta),
          p2: addCadVec(ac.p2, delta),
        };
      });
  }

  return {
    ...baseBrep,
    vertices: nextVerts,
    faces: nextFaces,
    faceMaterials: nextFaceMats,
    arcCurves: nextArcCurves,
  };
}

/**
 * Translates an edge (two vertex indices) of a box or B-Rep solid and adapts all adjacent faces cleanly.
 * If moving an edge twists a rectangular face out of plane, auto-folds along the shorter diagonal.
 */
export function moveSolidEdge(
  solid: CadSolid,
  vIdxA: number,
  vIdxB: number,
  delta: CadVec3
): CadSolid {
  const maxVerts =
    solid.kind === "box" ? 8 : solid.kind === "brep" ? solid.vertices.length : 0;
  if (vIdxA < 0 || vIdxB < 0 || vIdxA >= maxVerts || vIdxB >= maxVerts) {
    return solid;
  }
  return moveSolidVertices(solid, [vIdxA, vIdxB], delta);
}

export function pushPullBRepFace(
  brep: CadSolidBRep,
  faceId: string,
  signedDist: number
): CadSolidBRep {
  const targetFace = brep.faces.find((f) => f.id === faceId);
  if (!targetFace) return brep;
  const n = normalizeCadVec(targetFace.normal);
  const delta: CadVec3 = {
    x: n.x * signedDist,
    y: n.y * signedDist,
    z: n.z * signedDist,
  };
  const affectedVerts = new Set(targetFace.vertexIndices);
  const nextVerts = brep.vertices.map((v, idx) =>
    affectedVerts.has(idx) ? addCadVec(v, delta) : { ...v }
  );
  const nextFaces = normalizeAndAutofoldFaces(nextVerts, brep.faces);
  const nextFaceMats = brep.faceMaterials ? { ...brep.faceMaterials } : undefined;
  if (nextFaceMats) {
    for (const nf of nextFaces) {
      if (!nextFaceMats[nf.id]) {
        const baseId = nf.id.replace(/_af\d+$/, "");
        if (nextFaceMats[baseId]) nextFaceMats[nf.id] = { ...nextFaceMats[baseId] };
      }
    }
  }
  return {
    ...brep,
    vertices: nextVerts,
    faces: nextFaces,
    faceMaterials: nextFaceMats,
  };
}

function getAdjacentVertInFace(
  verts: number[],
  vertIdx: number,
  excludeOther: number
): number | null {
  const pos = verts.indexOf(vertIdx);
  if (pos === -1) return null;
  const prev = verts[(pos - 1 + verts.length) % verts.length];
  const next = verts[(pos + 1) % verts.length];
  if (prev !== excludeOther) return prev;
  if (next !== excludeOther) return next;
  return null;
}

function faceContainsDirectedOrUndirectedEdge(
  verts: number[],
  a: number,
  b: number
): boolean {
  const n = verts.length;
  for (let i = 0; i < n; i++) {
    const u = verts[i];
    const v = verts[(i + 1) % n];
    if ((u === a && v === b) || (u === b && v === a)) return true;
  }
  return false;
}

function uEdgeKey(a: number, b: number): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

function closestMidpointBetweenLines(
  p1: CadVec3,
  d1: CadVec3,
  p2: CadVec3,
  d2: CadVec3
): CadVec3 {
  const w0 = subCadVec(p1, p2);
  const a = dotCadVec(d1, d1);
  const b = dotCadVec(d1, d2);
  const c = dotCadVec(d2, d2);
  const d = dotCadVec(d1, w0);
  const e = dotCadVec(d2, w0);
  const denom = a * c - b * b;
  const scaleDenom = Math.max(1e-6, a * c);
  if (Math.abs(denom) / scaleDenom < 0.08) {
    return {
      x: (p1.x + p2.x) * 0.5,
      y: (p1.y + p2.y) * 0.5,
      z: (p1.z + p2.z) * 0.5,
    };
  }
  const distBase = Math.hypot(w0.x, w0.y, w0.z);
  const maxStep = Math.max(8, distBase * 4 + 20);
  const s = Math.max(-maxStep, Math.min(maxStep, (b * e - c * d) / denom));
  const t = Math.max(-maxStep, Math.min(maxStep, (a * e - b * d) / denom));
  const q1 = addCadVec(p1, { x: d1.x * s, y: d1.y * s, z: d1.z * s });
  const q2 = addCadVec(p2, { x: d2.x * t, y: d2.y * t, z: d2.z * t });
  return {
    x: (q1.x + q2.x) * 0.5,
    y: (q1.y + q2.y) * 0.5,
    z: (q1.z + q2.z) * 0.5,
  };
}

function fitAnalyticalArcCurveFromVertices(
  id: string,
  vertices: CadVec3[],
  vertIndices: number[]
): CadBRepArcCurve | null {
  if (vertIndices.length < 3) return null;
  const p1 = vertices[vertIndices[0]];
  const pm = vertices[vertIndices[Math.floor(vertIndices.length / 2)]];
  const p2 = vertices[vertIndices[vertIndices.length - 1]];
  if (!p1 || !pm || !p2) return null;
  const vA = subCadVec(pm, p1);
  const vB = subCadVec(p2, p1);
  const cr = crossCadVec(vA, vB);
  const crLen = Math.hypot(cr.x, cr.y, cr.z);
  if (crLen < 1e-4) return null;
  const normal = normalizeCadVec(cr);
  const { u, v } = cadOrthonormalBasis(normal);
  const ax = dotCadVec(vA, u);
  const ay = dotCadVec(vA, v);
  const bx = dotCadVec(vB, u);
  const by = dotCadVec(vB, v);
  const D = 2 * (ax * by - ay * bx);
  if (Math.abs(D) < 1e-5) return null;
  const aSq = ax * ax + ay * ay;
  const bSq = bx * bx + by * by;
  const cx2 = (by * aSq - ay * bSq) / D;
  const cy2 = (ax * bSq - bx * aSq) / D;
  const radiusMm = Math.hypot(cx2, cy2);
  if (!Number.isFinite(radiusMm) || radiusMm < 0.1 || radiusMm > 50000) return null;
  const center: CadVec3 = {
    x: p1.x + u.x * cx2 + v.x * cy2,
    y: p1.y + u.y * cx2 + v.y * cy2,
    z: p1.z + u.z * cx2 + v.z * cy2,
  };
  const r1 = subCadVec(p1, center);
  const rm = subCadVec(pm, center);
  const r2 = subCadVec(p2, center);
  const startAngleRad = Math.atan2(dotCadVec(r1, v), dotCadVec(r1, u));
  const midAngleRaw = Math.atan2(dotCadVec(rm, v), dotCadVec(rm, u));
  const endAngleRaw = Math.atan2(dotCadVec(r2, v), dotCadVec(r2, u));
  const normPos = (ang: number) => {
    let d = ang - startAngleRad;
    while (d < 0) d += Math.PI * 2;
    while (d >= Math.PI * 2) d -= Math.PI * 2;
    return d;
  };
  const dMidPos = normPos(midAngleRaw);
  const dEndPos = normPos(endAngleRaw);
  const endAngleRad =
    dMidPos <= dEndPos + 1e-3
      ? startAngleRad + dEndPos
      : startAngleRad + (dEndPos - Math.PI * 2);
  return {
    id,
    center,
    radiusMm,
    normal,
    startAngleRad,
    endAngleRad,
    p1: { ...p1 },
    p2: { ...p2 },
    vertexIndices: [...vertIndices],
  };
}

/**
 * Simultaneous, corner-aware Chamfer ("chamfer") or Fillet ("fillet") across one or multiple edges
 * of a box or B-Rep solid. Properly computes clean mitered corners where 2 beveled edges meet,
 * and clean triangular chamfer facets or spherical octant patches where 3+ beveled edges meet.
 */
export function bevelMultiEdgesOnBRep(
  solid: CadSolid,
  targetPairs: Array<[number, number]>,
  mode: "chamfer" | "fillet",
  sizeMm: number,
  filletSegments = 6
): CadSolid {
  const baseBrep =
    solid.kind === "box"
      ? boxToBRep(solid)
      : solid.kind === "brep"
      ? {
          ...solid,
          vertices: solid.vertices.map((v) => ({ ...v })),
          faces: solid.faces.map((f) => ({
            ...f,
            vertexIndices: [...f.vertexIndices],
            normal: { ...f.normal },
          })),
          faceMaterials: solid.faceMaterials ? { ...solid.faceMaterials } : undefined,
        }
      : null;
  if (!baseBrep || sizeMm <= 0.1 || targetPairs.length === 0) return solid;

  interface SelectedEdgeInfo {
    key: string;
    a: number;
    b: number;
    faceL: CadBRepFace;
    faceR: CadBRepFace;
    nL: CadVec3;
    nR: CadVec3;
    theta: number;
    setback: number;
    convexSign: 1 | -1;
  }

  const targetSet = new Set<string>(targetPairs.map(([a, b]) => uEdgeKey(a, b)));

  // Pre-index undirected edges -> incident faces in O(F)
  const edgeToFaces = new Map<string, CadBRepFace[]>();
  for (const f of baseBrep.faces) {
    const m = f.vertexIndices.length;
    for (let i = 0; i < m; i++) {
      const a = f.vertexIndices[i];
      const b = f.vertexIndices[(i + 1) % m];
      const ek = uEdgeKey(a, b);
      let arr = edgeToFaces.get(ek);
      if (!arr) {
        arr = [];
        edgeToFaces.set(ek, arr);
      }
      if (!arr.includes(f)) arr.push(f);
    }
  }

  const faceHasExactDirectedEdge = (verts: number[], a: number, b: number): boolean => {
    const m = verts.length;
    for (let i = 0; i < m; i++) {
      if (verts[i] === a && verts[(i + 1) % m] === b) return true;
    }
    return false;
  };

  const edgeInfos = new Map<string, SelectedEdgeInfo>();
  const isLargeBatch = targetPairs.length >= 28;
  const isMultiEdgeBatch = targetPairs.length >= 6;
  for (const [rawA, rawB] of targetPairs) {
    if (
      rawA === rawB ||
      rawA < 0 ||
      rawB < 0 ||
      rawA >= baseBrep.vertices.length ||
      rawB >= baseBrep.vertices.length
    ) {
      continue;
    }
    const k = uEdgeKey(rawA, rawB);
    if (edgeInfos.has(k)) continue;
    const incident = edgeToFaces.get(k) ?? [];
    if (incident.length !== 2) continue;

    const faceL = incident[0];
    const faceR = incident[1];
    const nL = normalizeCadVec(faceL.normal);
    const nR = normalizeCadVec(faceR.normal);
    const dotN = Math.max(-0.999, Math.min(0.999, dotCadVec(nL, nR)));
    // Skip internal seams inside an already-smooth cylindrical/fillet surface group or coplanar face edges
    if (
      faceL.surfaceGroupId &&
      faceR.surfaceGroupId &&
      faceL.surfaceGroupId === faceR.surfaceGroupId
    ) {
      continue;
    }
    const isFilletFace = (f: CadBRepFace) =>
      f.surfaceKind === "fillet_cylindrical" ||
      f.surfaceKind === "fillet_spherical" ||
      f.id.startsWith("f-fillet-") ||
      f.id.startsWith("f-corner-fillet-");
    const faceLIsFillet = isFilletFace(faceL);
    const faceRIsFillet = isFilletFace(faceR);
    if (dotN > (isLargeBatch ? 0.988 : 0.995)) continue;
    // Skip tangent transitions from a fillet strip into its host wall (dotN > 0.92) or seams between two fillet faces
    if ((faceLIsFillet || faceRIsFillet) && dotN > 0.92) continue;
    if (isLargeBatch && faceLIsFillet && faceRIsFillet) continue;

    const pA = baseBrep.vertices[rawA];
    const pB = baseBrep.vertices[rawB];
    const edgeLen = Math.hypot(pB.x - pA.x, pB.y - pA.y, pB.z - pA.z);
    if (edgeLen < 0.02) continue;

    const oAL = getAdjacentVertInFace(faceL.vertexIndices, rawA, rawB);
    const oBL = getAdjacentVertInFace(faceL.vertexIndices, rawB, rawA);
    const oAR = getAdjacentVertInFace(faceR.vertexIndices, rawA, rawB);
    const oBR = getAdjacentVertInFace(faceR.vertexIndices, rawB, rawA);
    if (oAL === null || oBL === null || oAR === null || oBR === null) continue;

    const distVerts = (i: number, j: number) => {
      const pi = baseBrep.vertices[i];
      const pj = baseBrep.vertices[j];
      return Math.hypot(pj.x - pi.x, pj.y - pi.y, pj.z - pi.z);
    };
    const theta = Math.acos(dotN);
    const rawSetback = mode === "fillet" ? sizeMm * Math.tan(theta * 0.5) : sizeMm;
    const edgeDir = normalizeCadVec(subCadVec(pB, pA));
    const adjLimits: number[] = [];
    const checkAdj = (vEnd: number, otherEnd: number, signFromEnd: number) => {
      const lenO = distVerts(vEnd, otherEnd);
      if (lenO < 0.02) return;
      const dO = normalizeCadVec(subCadVec(baseBrep.vertices[otherEnd], baseBrep.vertices[vEnd]));
      const eOut = {
        x: edgeDir.x * signFromEnd,
        y: edgeDir.y * signFromEnd,
        z: edgeDir.z * signFromEnd,
      };
      const colDot = dotCadVec(dO, eOut);
      if (!targetSet.has(uEdgeKey(vEnd, otherEnd))) {
        const cr = crossCadVec(dO, eOut);
        const sinA = Math.max(0.18, Math.hypot(cr.x, cr.y, cr.z));
        adjLimits.push(lenO * 0.44 * sinA);
      } else if (colDot > -0.35) {
        const cr = crossCadVec(dO, eOut);
        const sinA = Math.hypot(cr.x, cr.y, cr.z);
        const miterFactor = colDot > 0.5 ? Math.max(0.15, sinA) : 1;
        adjLimits.push(lenO * 0.44 * miterFactor);
      }
    };
    checkAdj(rawA, oAL, 1);
    checkAdj(rawA, oAR, 1);
    checkAdj(rawB, oBL, -1);
    checkAdj(rawB, oBR, -1);

    // Prevent convex arc edges (e.g. Stirnseite with rounded corners) from inverting if bevel size >= corner radius
    if (baseBrep.arcCurves && baseBrep.arcCurves.length > 0) {
      const hostArc = baseBrep.arcCurves.find((ac) => {
        const idxA = ac.vertexIndices.indexOf(rawA);
        const idxB = ac.vertexIndices.indexOf(rawB);
        if (idxA === -1 || idxB === -1) return false;
        const nAc = ac.vertexIndices.length;
        return Math.abs(idxA - idxB) === 1 || (nAc >= 3 && ((idxA === 0 && idxB === nAc - 1) || (idxB === 0 && idxA === nAc - 1)));
      });
      if (hostArc && hostArc.radiusMm > 0.3) {
        const midPt = {
          x: (pA.x + pB.x) * 0.5,
          y: (pA.y + pB.y) * 0.5,
          z: (pA.z + pB.z) * 0.5,
        };
        const toCenter = normalizeCadVec(subCadVec(hostArc.center, midPt));
        const inL = normalizeCadVec(crossCadVec(nL, faceHasExactDirectedEdge(faceL.vertexIndices, rawA, rawB) ? edgeDir : { x: -edgeDir.x, y: -edgeDir.y, z: -edgeDir.z }));
        const inR = normalizeCadVec(crossCadVec(nR, faceHasExactDirectedEdge(faceR.vertexIndices, rawA, rawB) ? edgeDir : { x: -edgeDir.x, y: -edgeDir.y, z: -edgeDir.z }));
        if (dotCadVec(inL, toCenter) > 0.5 || dotCadVec(inR, toCenter) > 0.5) {
          adjLimits.push(Math.max(0.25, hostArc.radiusMm * 0.92));
        }
      }
    }

    const maxSetback = adjLimits.length > 0 ? Math.min(...adjLimits) : Math.max(edgeLen * 0.44, rawSetback);
    const setback = Math.max(0.15, Math.min(rawSetback, maxSetback));

    const aNorm = Math.min(rawA, rawB);
    const bNorm = Math.max(rawA, rawB);
    const dirInFaceL = faceHasExactDirectedEdge(faceL.vertexIndices, aNorm, bNorm)
      ? normalizeCadVec(subCadVec(baseBrep.vertices[bNorm], baseBrep.vertices[aNorm]))
      : normalizeCadVec(subCadVec(baseBrep.vertices[aNorm], baseBrep.vertices[bNorm]));
    const inwardL = crossCadVec(nL, dirInFaceL);
    const convexSign: 1 | -1 = dotCadVec(inwardL, nR) > 1e-4 ? -1 : 1;

    edgeInfos.set(k, {
      key: k,
      a: aNorm,
      b: bNorm,
      faceL,
      faceR,
      nL,
      nR,
      theta,
      setback,
      convexSign,
    });
  }

  if (edgeInfos.size === 0) return solid;

  // Determine incident faces and selected edge count for every vertex
  const vertIncidentFaces = new Map<number, CadBRepFace[]>();
  const vertSelectedEdges = new Map<number, SelectedEdgeInfo[]>();

  for (const f of baseBrep.faces) {
    for (const vi of f.vertexIndices) {
      let arr = vertIncidentFaces.get(vi);
      if (!arr) {
        arr = [];
        vertIncidentFaces.set(vi, arr);
      }
      arr.push(f);
    }
  }
  for (const ei of edgeInfos.values()) {
    for (const vi of [ei.a, ei.b]) {
      let arr = vertSelectedEdges.get(vi);
      if (!arr) {
        arr = [];
        vertSelectedEdges.set(vi, arr);
      }
      arr.push(ei);
    }
  }

  // Unify setbacks across connected smooth/arc chains (e.g. Line -> Arc -> Line) so adjacent strips align cleanly
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (const [v, selAtV] of vertSelectedEdges.entries()) {
      if (selAtV.length !== 2) continue;
      const e1 = selAtV[0];
      const e2 = selAtV[1];
      const u1 = v === e1.a ? e1.b : e1.a;
      const u2 = v === e2.a ? e2.b : e2.a;
      const d1 = normalizeCadVec(subCadVec(baseBrep.vertices[u1], baseBrep.vertices[v]));
      const d2 = normalizeCadVec(subCadVec(baseBrep.vertices[u2], baseBrep.vertices[v]));
      if (dotCadVec(d1, d2) < -0.35 && Math.abs(e1.setback - e2.setback) > 1e-4) {
        const minS = Math.min(e1.setback, e2.setback);
        e1.setback = minS;
        e2.setback = minS;
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Consistency pass: for any unselected edge leaving vertex v where both adjacent faces slide along it,
  // compute a single shared slide distance so both faces meet seamlessly at the exact same miter point!
  const sharedSlideDist = new Map<string, number>(); // `${v}_${other}` -> t
  const reqSlideDist = (v: number, selNeighbor: number, slideNeighbor: number, eSetback: number) => {
    const pv = baseBrep.vertices[v];
    const pSel = baseBrep.vertices[selNeighbor];
    const pSlide = baseBrep.vertices[slideNeighbor];
    const dSel = normalizeCadVec(subCadVec(pSel, pv));
    const vSlide = subCadVec(pSlide, pv);
    const lenSlide = Math.hypot(vSlide.x, vSlide.y, vSlide.z) || 1;
    const uSlide = { x: vSlide.x / lenSlide, y: vSlide.y / lenSlide, z: vSlide.z / lenSlide };
    const cr = crossCadVec(uSlide, dSel);
    const perpSin = Math.max(0.08, Math.hypot(cr.x, cr.y, cr.z));
    return Math.min(lenSlide * 0.45, eSetback / perpSin);
  };

  for (const f of baseBrep.faces) {
    const m = f.vertexIndices.length;
    for (let i = 0; i < m; i++) {
      const v = f.vertexIndices[i];
      if (!vertSelectedEdges.has(v)) continue;
      const prevV = f.vertexIndices[(i - 1 + m) % m];
      const nextV = f.vertexIndices[(i + 1) % m];
      const ePrev = edgeInfos.get(uEdgeKey(prevV, v));
      const eNext = edgeInfos.get(uEdgeKey(v, nextV));
      if (ePrev && !eNext) {
        const t = reqSlideDist(v, prevV, nextV, ePrev.setback);
        const sk = `${v}_${nextV}`;
        sharedSlideDist.set(sk, Math.min(sharedSlideDist.get(sk) ?? t, t));
      } else if (!ePrev && eNext) {
        const t = reqSlideDist(v, nextV, prevV, eNext.setback);
        const sk = `${v}_${prevV}`;
        sharedSlideDist.set(sk, Math.min(sharedSlideDist.get(sk) ?? t, t));
      }
    }
  }

  // Vertex pool with per-original-vertex spatial welding (1e-3mm) so mitered edges share indices!
  const nextVertices = [...baseBrep.vertices];
  const cornerVertBuckets = new Map<number, number[]>();
  const allocCornerVert = (origV: number, pos: CadVec3): number => {
    let bucket = cornerVertBuckets.get(origV);
    if (!bucket) {
      bucket = [];
      cornerVertBuckets.set(origV, bucket);
    }
    for (const existingIdx of bucket) {
      const ep = nextVertices[existingIdx];
      if (
        Math.abs(ep.x - pos.x) < 1e-3 &&
        Math.abs(ep.y - pos.y) < 1e-3 &&
        Math.abs(ep.z - pos.z) < 1e-3
      ) {
        return existingIdx;
      }
    }
    const ni = nextVertices.length;
    nextVertices.push(pos);
    bucket.push(ni);
    return ni;
  };

  // Compute corner vertex index for every (faceId, origV) touched by selected edges
  const faceCornerVert = new Map<string, number>(); // `${faceId}::${v}` -> vIdx
  for (const f of baseBrep.faces) {
    const m = f.vertexIndices.length;
    const fn = normalizeCadVec(f.normal);
    for (let i = 0; i < m; i++) {
      const v = f.vertexIndices[i];
      if (!vertSelectedEdges.has(v)) continue;
      const prevV = f.vertexIndices[(i - 1 + m) % m];
      const nextV = f.vertexIndices[(i + 1) % m];
      const ePrev = edgeInfos.get(uEdgeKey(prevV, v));
      const eNext = edgeInfos.get(uEdgeKey(v, nextV));
      const pv = baseBrep.vertices[v];

      if (ePrev && eNext) {
        // Exact 2D inward miter intersection without clamping smooth curve chords
        const pPrev = baseBrep.vertices[prevV];
        const pNext = baseBrep.vertices[nextV];
        const lenPrev = Math.hypot(pPrev.x - pv.x, pPrev.y - pv.y, pPrev.z - pv.z) || 1;
        const lenNext = Math.hypot(pNext.x - pv.x, pNext.y - pv.y, pNext.z - pv.z) || 1;
        const uPrevDir = normalizeCadVec(subCadVec(pv, pPrev)); // prevV -> v
        const uNextDir = normalizeCadVec(subCadVec(pNext, pv)); // v -> nextV
        const inPrev = normalizeCadVec(crossCadVec(fn, uPrevDir));
        const inNext = normalizeCadVec(crossCadVec(fn, uNextDir));
        const dotIn = dotCadVec(inPrev, inNext);
        const alongDot = dotCadVec(uPrevDir, inNext);
        let pos: CadVec3;
        if (Math.abs(alongDot) > 1e-4) {
          let b = (eNext.setback - ePrev.setback * dotIn) / alongDot;
          if (dotIn > 0.55) {
            // Smooth curve or tangent transition: never clamp offset by short arc chord lengths!
            const maxSmoothSlide = Math.max(ePrev.setback, eNext.setback) * 3.0;
            b = Math.max(-maxSmoothSlide, Math.min(maxSmoothSlide, b));
          } else {
            const maxSharpSlide = Math.min(lenPrev * 0.88, lenNext * 0.88 + Math.max(ePrev.setback, eNext.setback) * 4);
            b = Math.max(-maxSharpSlide, Math.min(maxSharpSlide, b));
          }
          pos = {
            x: pv.x + inPrev.x * ePrev.setback + uPrevDir.x * b,
            y: pv.y + inPrev.y * ePrev.setback + uPrevDir.y * b,
            z: pv.z + inPrev.z * ePrev.setback + uPrevDir.z * b,
          };
        } else {
          const bisIn = normalizeCadVec(addCadVec(inPrev, inNext));
          const cosHalf = Math.max(0.25, dotCadVec(bisIn, inPrev));
          const avgS = ((ePrev.setback + eNext.setback) * 0.5) / cosHalf;
          pos = addCadVec(pv, { x: bisIn.x * avgS, y: bisIn.y * avgS, z: bisIn.z * avgS });
        }
        faceCornerVert.set(`${f.id}::${v}`, allocCornerVert(v, pos));
      } else if (ePrev && !eNext) {
        const u = normalizeCadVec(subCadVec(baseBrep.vertices[nextV], pv));
        const dist = sharedSlideDist.get(`${v}_${nextV}`) ?? ePrev.setback;
        const pos = addCadVec(pv, { x: u.x * dist, y: u.y * dist, z: u.z * dist });
        faceCornerVert.set(`${f.id}::${v}`, allocCornerVert(v, pos));
      } else if (!ePrev && eNext) {
        const u = normalizeCadVec(subCadVec(baseBrep.vertices[prevV], pv));
        const dist = sharedSlideDist.get(`${v}_${prevV}`) ?? eNext.setback;
        const pos = addCadVec(pv, { x: u.x * dist, y: u.y * dist, z: u.z * dist });
        faceCornerVert.set(`${f.id}::${v}`, allocCornerVert(v, pos));
      }
    }
  }

  const segs =
    mode === "fillet"
      ? Math.max(
          4,
          Math.min(10, edgeInfos.size >= 56 ? Math.min(filletSegments, 4) : filletSegments)
        )
      : 1;
  // Cache profiles per (edgeKey, vertex) -> index list from cL .. cR
  // Also cache shared 2-edge miter curves per (origV, loCornerIdx, hiCornerIdx) -> index list
  const miterCurveCache = new Map<string, number[]>();
  const edgeEndProfile = new Map<string, number[]>(); // `${edge.key}::${v}` -> [idx0=cL .. idxSegs=cR]

  const buildCircularArcVerts = (
    cStart: number,
    cEnd: number,
    nStart: CadVec3,
    nEnd: CadVec3,
    theta: number,
    rEff: number,
    edgeAxisDir?: CadVec3,
    capPlanePt?: CadVec3,
    capPlaneNormal?: CadVec3,
    convexSign: 1 | -1 = 1,
    cornerOrigPt?: CadVec3
  ): number[] => {
    if (segs <= 1) return [cStart, cEnd];
    const pStart = nextVertices[cStart];
    const pEnd = nextVertices[cEnd];

    if (edgeAxisDir) {
      const eDir = normalizeCadVec(edgeAxisDir);
      const hasCap = Boolean(capPlanePt && capPlaneNormal);
      const nCap = hasCap && capPlaneNormal ? normalizeCadVec(capPlaneNormal) : { x: 0, y: 0, z: 1 };
      const denomCap = hasCap ? dotCadVec(eDir, nCap) : 0;
      const useCapProj = hasCap && capPlanePt && Math.abs(denomCap) > 0.08;
      const refOrigin = useCapProj && capPlanePt ? capPlanePt : pStart;

      const projPerp = (pt: CadVec3): CadVec3 => {
        const rel = subCadVec(pt, refOrigin);
        const d = dotCadVec(rel, eDir);
        return {
          x: rel.x - eDir.x * d,
          y: rel.y - eDir.y * d,
          z: rel.z - eDir.z * d,
        };
      };
      const pStartPerp = projPerp(pStart);
      const pEndPerp = projPerp(pEnd);
      const tEndAlong = dotCadVec(subCadVec(pEnd, pStart), eDir);
      const nLPerp = normalizeCadVec(subCadVec(nStart, {
        x: eDir.x * dotCadVec(nStart, eDir),
        y: eDir.y * dotCadVec(nStart, eDir),
        z: eDir.z * dotCadVec(nStart, eDir),
      }));
      const nRPerp = normalizeCadVec(subCadVec(nEnd, {
        x: eDir.x * dotCadVec(nEnd, eDir),
        y: eDir.y * dotCadVec(nEnd, eDir),
        z: eDir.z * dotCadVec(nEnd, eDir),
      }));
      const c1Perp = subCadVec(pStartPerp, {
        x: nLPerp.x * rEff * convexSign,
        y: nLPerp.y * rEff * convexSign,
        z: nLPerp.z * rEff * convexSign,
      });
      const c2Perp = subCadVec(pEndPerp, {
        x: nRPerp.x * rEff * convexSign,
        y: nRPerp.y * rEff * convexSign,
        z: nRPerp.z * rEff * convexSign,
      });
      const axisPerp = {
        x: (c1Perp.x + c2Perp.x) * 0.5,
        y: (c1Perp.y + c2Perp.y) * 0.5,
        z: (c1Perp.z + c2Perp.z) * 0.5,
      };
      const v0 = subCadVec(pStartPerp, axisPerp);
      const v1 = subCadVec(pEndPerp, axisPerp);
      const r0Len = Math.hypot(v0.x, v0.y, v0.z);
      const r1Len = Math.hypot(v1.x, v1.y, v1.z);
      const isAsymmetric =
        cornerOrigPt &&
        (r0Len <= 1e-4 ||
          r1Len <= 1e-4 ||
          Math.abs(r0Len - r1Len) > 0.05 * Math.max(r0Len, r1Len));
      if (isAsymmetric && cornerOrigPt) {
        // Rational quadratic Bezier strictly inside convex hull [pStart, cornerOrigPt, pEnd]
        const wMid = Math.max(0.15, Math.cos(theta * 0.5));
        const resBez = [cStart];
        for (let k = 1; k < segs; k++) {
          const t = k / segs;
          const u = 1 - t;
          const w0 = u * u;
          const w1 = 2 * t * u * wMid;
          const w2 = t * t;
          const wSum = w0 + w1 + w2 || 1;
          let ptOut: CadVec3 = {
            x: (pStart.x * w0 + cornerOrigPt.x * w1 + pEnd.x * w2) / wSum,
            y: (pStart.y * w0 + cornerOrigPt.y * w1 + pEnd.y * w2) / wSum,
            z: (pStart.z * w0 + cornerOrigPt.z * w1 + pEnd.z * w2) / wSum,
          };
          if (useCapProj && capPlanePt) {
            const lambda = dotCadVec(subCadVec(capPlanePt, ptOut), nCap) / denomCap;
            ptOut = addCadVec(ptOut, { x: eDir.x * lambda, y: eDir.y * lambda, z: eDir.z * lambda });
          }
          const nk = nextVertices.length;
          nextVertices.push(ptOut);
          resBez.push(nk);
        }
        resBez.push(cEnd);
        return resBez;
      }
      if (r0Len > 1e-4 && r1Len > 1e-4) {
        const u0p = { x: v0.x / r0Len, y: v0.y / r0Len, z: v0.z / r0Len };
        const u1p = { x: v1.x / r1Len, y: v1.y / r1Len, z: v1.z / r1Len };
        const angP = Math.acos(Math.max(-0.999, Math.min(0.999, dotCadVec(u0p, u1p)))) || theta;
        const sinAngP = Math.sin(angP);
        const resPerp = [cStart];
        for (let k = 1; k < segs; k++) {
          const t = k / segs;
          let dir: CadVec3;
          if (sinAngP > 1e-4) {
            const w0 = Math.sin((1 - t) * angP) / sinAngP;
            const w1 = Math.sin(t * angP) / sinAngP;
            dir = normalizeCadVec({
              x: u0p.x * w0 + u1p.x * w1,
              y: u0p.y * w0 + u1p.y * w1,
              z: u0p.z * w0 + u1p.z * w1,
            });
          } else {
            dir = normalizeCadVec({
              x: u0p.x * (1 - t) + u1p.x * t,
              y: u0p.y * (1 - t) + u1p.y * t,
              z: u0p.z * (1 - t) + u1p.z * t,
            });
          }
          const rAtT = Math.abs(r0Len - r1Len) < 1e-3 ? (r0Len + r1Len) * 0.5 : r0Len * (1 - t) + r1Len * t;
          const qRel = addCadVec(axisPerp, { x: dir.x * rAtT, y: dir.y * rAtT, z: dir.z * rAtT });
          let ptOut: CadVec3;
          if (useCapProj && capPlanePt) {
            const qBase = addCadVec(capPlanePt, qRel);
            const lambda = dotCadVec(subCadVec(capPlanePt, qBase), nCap) / denomCap;
            ptOut = addCadVec(qBase, { x: eDir.x * lambda, y: eDir.y * lambda, z: eDir.z * lambda });
          } else {
            ptOut = addCadVec(
              pStart,
              addCadVec(qRel, {
                x: eDir.x * (t * tEndAlong),
                y: eDir.y * (t * tEndAlong),
                z: eDir.z * (t * tEndAlong),
              })
            );
          }
          const nk = nextVertices.length;
          nextVertices.push(ptOut);
          resPerp.push(nk);
        }
        resPerp.push(cEnd);
        return resPerp;
      }
    }

    const c1 = subCadVec(pStart, {
      x: nStart.x * rEff * convexSign,
      y: nStart.y * rEff * convexSign,
      z: nStart.z * rEff * convexSign,
    });
    const c2 = subCadVec(pEnd, {
      x: nEnd.x * rEff * convexSign,
      y: nEnd.y * rEff * convexSign,
      z: nEnd.z * rEff * convexSign,
    });
    const center = {
      x: (c1.x + c2.x) * 0.5,
      y: (c1.y + c2.y) * 0.5,
      z: (c1.z + c2.z) * 0.5,
    };
    const v0 = subCadVec(pStart, center);
    const v1 = subCadVec(pEnd, center);
    const rAvg = (Math.hypot(v0.x, v0.y, v0.z) + Math.hypot(v1.x, v1.y, v1.z)) * 0.5 || rEff;
    const u0 = normalizeCadVec(v0);
    const u1 = normalizeCadVec(v1);
    const ang = Math.acos(Math.max(-0.999, Math.min(0.999, dotCadVec(u0, u1)))) || theta;
    const sinAng = Math.sin(ang);
    const res = [cStart];
    for (let k = 1; k < segs; k++) {
      const t = k / segs;
      let dir: CadVec3;
      if (sinAng > 1e-4) {
        const w0 = Math.sin((1 - t) * ang) / sinAng;
        const w1 = Math.sin(t * ang) / sinAng;
        dir = normalizeCadVec({
          x: u0.x * w0 + u1.x * w1,
          y: u0.y * w0 + u1.y * w1,
          z: u0.z * w0 + u1.z * w1,
        });
      } else {
        dir = normalizeCadVec({
          x: u0.x * (1 - t) + u1.x * t,
          y: u0.y * (1 - t) + u1.y * t,
          z: u0.z * (1 - t) + u1.z * t,
        });
      }
      const nk = nextVertices.length;
      nextVertices.push({
        x: center.x + dir.x * rAvg,
        y: center.y + dir.y * rAvg,
        z: center.z + dir.z * rAvg,
      });
      res.push(nk);
    }
    res.push(cEnd);
    return res;
  };

  for (const ei of edgeInfos.values()) {
    for (const v of [ei.a, ei.b]) {
      const u = v === ei.a ? ei.b : ei.a;
      const cL = faceCornerVert.get(`${ei.faceL.id}::${v}`)!;
      const cR = faceCornerVert.get(`${ei.faceR.id}::${v}`)!;
      const rEff = ei.setback / Math.max(0.08, Math.tan(ei.theta * 0.5));
      const selAtV = vertSelectedEdges.get(v) ?? [];

      if (segs > 1 && selAtV.length === 2) {
        const otherEi = selAtV[0].key === ei.key ? selAtV[1] : selAtV[0];
        const oL = faceCornerVert.get(`${otherEi.faceL.id}::${v}`)!;
        const oR = faceCornerVert.get(`${otherEi.faceR.id}::${v}`)!;
        const samePair = (cL === oL && cR === oR) || (cL === oR && cR === oL);
        if (samePair) {
          const mk = `${v}::${Math.min(cL, cR)}_${Math.max(cL, cR)}`;
          let cached = miterCurveCache.get(mk);
          if (!cached) {
            const cFirst = Math.min(cL, cR);
            const cSecond = Math.max(cL, cR);
            const forwardMatches = cL === cFirst;
            const nFirst = forwardMatches ? ei.nL : ei.nR;
            const nSecond = forwardMatches ? ei.nR : ei.nL;

            const u2 = v === otherEi.a ? otherEi.b : otherEi.a;
            const dirE1 = normalizeCadVec(subCadVec(baseBrep.vertices[u], baseBrep.vertices[v]));
            const dirE2 = normalizeCadVec(subCadVec(baseBrep.vertices[u2], baseBrep.vertices[v]));

            const r1 = ei.setback / Math.max(0.2, Math.tan(ei.theta * 0.5));
            const r2 = otherEi.setback / Math.max(0.2, Math.tan(otherEi.theta * 0.5));

            const otherFirstMatchesL = oL === cFirst;
            const nOtherFirst = otherFirstMatchesL ? otherEi.nL : otherEi.nR;
            const nOtherSecond = otherFirstMatchesL ? otherEi.nR : otherEi.nL;
            const miterSign: 1 | -1 = ei.convexSign === otherEi.convexSign ? ei.convexSign : 1;

            const isSmoothCurveBend = dotCadVec(dirE1, dirE2) < -0.45;
            if (isSmoothCurveBend) {
              const nAvgFirst = normalizeCadVec(addCadVec(nFirst, nOtherFirst));
              const nAvgSecond = normalizeCadVec(addCadVec(nSecond, nOtherSecond));
              const thetaAvg = (ei.theta + otherEi.theta) * 0.5;
              cached = buildCircularArcVerts(
                cFirst,
                cSecond,
                nAvgFirst,
                nAvgSecond,
                thetaAvg,
                (r1 + r2) * 0.5,
                undefined,
                undefined,
                undefined,
                miterSign
              );
              miterCurveCache.set(mk, cached);
            } else {
              const pvOrig = baseBrep.vertices[v];
              const bis1 = normalizeCadVec(addCadVec(nFirst, nSecond));
              const cylAxisPt1 = subCadVec(pvOrig, {
                x: bis1.x * miterSign * (r1 / Math.max(0.25, Math.cos(ei.theta * 0.5))),
                y: bis1.y * miterSign * (r1 / Math.max(0.25, Math.cos(ei.theta * 0.5))),
                z: bis1.z * miterSign * (r1 / Math.max(0.25, Math.cos(ei.theta * 0.5))),
              });

              const bis2 = normalizeCadVec(addCadVec(nOtherFirst, nOtherSecond));
              const cylAxisPt2 = subCadVec(pvOrig, {
                x: bis2.x * miterSign * (r2 / Math.max(0.25, Math.cos(otherEi.theta * 0.5))),
                y: bis2.y * miterSign * (r2 / Math.max(0.25, Math.cos(otherEi.theta * 0.5))),
                z: bis2.z * miterSign * (r2 / Math.max(0.25, Math.cos(otherEi.theta * 0.5))),
              });

              const sinTh1 = Math.sin(ei.theta) || 1e-4;
              const sinTh2 = Math.sin(otherEi.theta) || 1e-4;

              const miterIds = [cFirst];
              const maxCornerDist = Math.max(r1, r2, ei.setback, otherEi.setback) * 3.5 + 10;
              let miterValid = ei.convexSign === otherEi.convexSign;
              for (let k = 1; k < segs && miterValid; k++) {
                const tau = k / segs;
                const n1Tau = normalizeCadVec({
                  x: (nFirst.x * Math.sin((1 - tau) * ei.theta) + nSecond.x * Math.sin(tau * ei.theta)) / sinTh1,
                  y: (nFirst.y * Math.sin((1 - tau) * ei.theta) + nSecond.y * Math.sin(tau * ei.theta)) / sinTh1,
                  z: (nFirst.z * Math.sin((1 - tau) * ei.theta) + nSecond.z * Math.sin(tau * ei.theta)) / sinTh1,
                });
                const n2Tau = normalizeCadVec({
                  x: (nOtherFirst.x * Math.sin((1 - tau) * otherEi.theta) + nOtherSecond.x * Math.sin(tau * otherEi.theta)) / sinTh2,
                  y: (nOtherFirst.y * Math.sin((1 - tau) * otherEi.theta) + nOtherSecond.y * Math.sin(tau * otherEi.theta)) / sinTh2,
                  z: (nOtherFirst.z * Math.sin((1 - tau) * otherEi.theta) + nOtherSecond.z * Math.sin(tau * otherEi.theta)) / sinTh2,
                });
                const q1 = addCadVec(cylAxisPt1, {
                  x: n1Tau.x * r1 * miterSign,
                  y: n1Tau.y * r1 * miterSign,
                  z: n1Tau.z * r1 * miterSign,
                });
                const q2 = addCadVec(cylAxisPt2, {
                  x: n2Tau.x * r2 * miterSign,
                  y: n2Tau.y * r2 * miterSign,
                  z: n2Tau.z * r2 * miterSign,
                });
                const midPt = closestMidpointBetweenLines(q1, dirE1, q2, dirE2);
                const relV = subCadVec(midPt, pvOrig);
                const dFromV = Math.hypot(relV.x, relV.y, relV.z);
                if (
                  !Number.isFinite(dFromV) ||
                  dFromV > maxCornerDist ||
                  (miterSign === 1 &&
                    (dotCadVec(relV, nFirst) > 0.05 ||
                      dotCadVec(relV, nSecond) > 0.05 ||
                      dotCadVec(relV, nOtherFirst) > 0.05 ||
                      dotCadVec(relV, nOtherSecond) > 0.05))
                ) {
                  miterValid = false;
                  break;
                }
                const ni = nextVertices.length;
                nextVertices.push(midPt);
                miterIds.push(ni);
              }
              if (miterValid) {
                miterIds.push(cSecond);
                cached = miterIds;
              } else {
                const nAvgFirst = normalizeCadVec(addCadVec(nFirst, nOtherFirst));
                const nAvgSecond = normalizeCadVec(addCadVec(nSecond, nOtherSecond));
                cached = buildCircularArcVerts(
                  cFirst,
                  cSecond,
                  nAvgFirst,
                  nAvgSecond,
                  (ei.theta + otherEi.theta) * 0.5,
                  (r1 + r2) * 0.5,
                  undefined,
                  undefined,
                  undefined,
                  miterSign
                );
              }
              miterCurveCache.set(mk, cached);
            }
          }
          edgeEndProfile.set(
            `${ei.key}::${v}`,
            cL < cR ? [...cached] : [...cached].reverse()
          );
          continue;
        }
      }

      let capFaceNormal: CadVec3 | undefined;
      if (selAtV.length === 1) {
        const inc = vertIncidentFaces.get(v) ?? [];
        const endCaps = inc.filter((f) => f !== ei.faceL && f !== ei.faceR);
        if (endCaps.length === 1) {
          capFaceNormal = endCaps[0].normal;
        }
      }
      edgeEndProfile.set(
        `${ei.key}::${v}`,
        buildCircularArcVerts(
          cL,
          cR,
          ei.nL,
          ei.nR,
          ei.theta,
          rEff,
          subCadVec(baseBrep.vertices[u], baseBrep.vertices[v]),
          capFaceNormal ? baseBrep.vertices[v] : undefined,
          capFaceNormal,
          ei.convexSign,
          baseBrep.vertices[v]
        )
      );
    }
  }

  // Build updated original faces (preserving face IDs and faceMaterials!)
  const nextFaces: CadBRepFace[] = [];
  for (const f of baseBrep.faces) {
    const m = f.vertexIndices.length;
    const newLoop: number[] = [];
    for (let i = 0; i < m; i++) {
      const v = f.vertexIndices[i];
      const selAtV = vertSelectedEdges.get(v);
      if (!selAtV || selAtV.length === 0) {
        newLoop.push(v);
        continue;
      }
      const mapped = faceCornerVert.get(`${f.id}::${v}`);
      if (mapped !== undefined) {
        newLoop.push(mapped);
        continue;
      }
      // Face touches v without either adjacent edge in f selected (end cap of beveled edge(s))
      if (selAtV.length === 1) {
        const ei = selAtV[0];
        const prof = edgeEndProfile.get(`${ei.key}::${v}`)!;
        const prevV = f.vertexIndices[(i - 1 + m) % m];
        const nextV = f.vertexIndices[(i + 1) % m];
        const fLHasPrevEdge = faceContainsDirectedOrUndirectedEdge(ei.faceL.vertexIndices, v, prevV);
        const fRHasNextEdge = faceContainsDirectedOrUndirectedEdge(ei.faceR.vertexIndices, v, nextV);
        const fLHasNextEdge = faceContainsDirectedOrUndirectedEdge(ei.faceL.vertexIndices, v, nextV);
        const fRHasPrevEdge = faceContainsDirectedOrUndirectedEdge(ei.faceR.vertexIndices, v, prevV);
        if (fLHasPrevEdge && !fRHasNextEdge && !fLHasNextEdge && !fRHasPrevEdge) {
          // 4+ faces meet at v: f only touches faceL (edge prevV->v), exit via profile midpoint
          newLoop.push(...prof.slice(0, Math.floor(prof.length / 2) + 1));
        } else if (fRHasNextEdge && !fLHasPrevEdge && !fLHasNextEdge && !fRHasPrevEdge) {
          newLoop.push(...prof.slice(Math.floor(prof.length / 2)));
        } else if (fRHasPrevEdge && !fLHasNextEdge && !fLHasPrevEdge && !fRHasNextEdge) {
          newLoop.push(...[...prof].reverse().slice(0, Math.floor(prof.length / 2) + 1));
        } else if (fLHasNextEdge && !fRHasPrevEdge && !fLHasPrevEdge && !fRHasNextEdge) {
          newLoop.push(...[...prof].reverse().slice(Math.floor(prof.length / 2)));
        } else {
          const forward = fLHasPrevEdge || fRHasNextEdge;
          const ordered = forward ? prof : [...prof].reverse();
          newLoop.push(...ordered);
        }
      } else {
        // Check if neighboring faces sharing prevV->v and v->nextV have mapped corner vertices linked by a profile
        const prevV = f.vertexIndices[(i - 1 + m) % m];
        const nextV = f.vertexIndices[(i + 1) % m];
        const incPrev = (edgeToFaces.get(uEdgeKey(prevV, v)) ?? []).filter((nf) => nf !== f);
        const incNext = (edgeToFaces.get(uEdgeKey(v, nextV)) ?? []).filter((nf) => nf !== f);
        const cPrev = incPrev.map((nf) => faceCornerVert.get(`${nf.id}::${v}`)).find((x) => x !== undefined);
        const cNext = incNext.map((nf) => faceCornerVert.get(`${nf.id}::${v}`)).find((x) => x !== undefined);
        if (cPrev !== undefined && cNext !== undefined) {
          if (cPrev === cNext) {
            newLoop.push(cPrev);
          } else {
            let bridged: number[] | null = null;
            for (const ei of selAtV) {
              const prof = edgeEndProfile.get(`${ei.key}::${v}`);
              if (!prof || prof.length < 2) continue;
              if (prof[0] === cPrev && prof[prof.length - 1] === cNext) {
                bridged = prof;
                break;
              }
              if (prof[0] === cNext && prof[prof.length - 1] === cPrev) {
                bridged = [...prof].reverse();
                break;
              }
            }
            if (bridged) {
              newLoop.push(...bridged);
            } else {
              newLoop.push(cPrev, cNext);
            }
          }
        } else {
          newLoop.push(v);
        }
      }
    }

    // Remove consecutive duplicates
    const dedup = newLoop.filter((vi, idx) => vi !== newLoop[(idx + newLoop.length - 1) % newLoop.length]);
    if (dedup.length >= 3) {
      nextFaces.push({
        ...f,
        vertexIndices: dedup,
        normal: computePolygonNormal(dedup.map((k) => nextVertices[k])),
      });
    }
  }

  const stamp = Date.now();
  let stripCounter = 0;

  // Build connected component surfaceGroupIds across converging filleted edges & spherical corners
  const edgeParent = new Map<string, string>();
  for (const ek of edgeInfos.keys()) edgeParent.set(ek, ek);
  const findRoot = (k: string): string => {
    let cur = k;
    while (edgeParent.get(cur) !== cur) {
      cur = edgeParent.get(cur) ?? cur;
    }
    return cur;
  };
  const unionEdges = (k1: string, k2: string) => {
    const r1 = findRoot(k1);
    const r2 = findRoot(k2);
    if (r1 !== r2) edgeParent.set(r2, r1);
  };
  for (const selList of vertSelectedEdges.values()) {
    if (selList.length >= 2) {
      for (let i = 1; i < selList.length; i++) {
        unionEdges(selList[0].key, selList[i].key);
      }
    }
  }
  const rootGroupIds = new Map<string, string>();
  let sgCounter = 0;
  const getEdgeSurfaceGroupId = (edgeKey: string): string | undefined => {
    if (mode !== "fillet") return undefined;
    const root = findRoot(edgeKey);
    let gid = rootGroupIds.get(root);
    if (!gid) {
      gid = `sg-fillet-${stamp}-${++sgCounter}`;
      rootGroupIds.set(root, gid);
    }
    return gid;
  };

  // Emit flat chamfer quads or grouped smooth fillet strips for every selected edge
  for (const ei of edgeInfos.values()) {
    const profA = edgeEndProfile.get(`${ei.key}::${ei.a}`)!;
    const profB = edgeEndProfile.get(`${ei.key}::${ei.b}`)!;
    const sgId = getEdgeSurfaceGroupId(ei.key);
    const fLForward = faceHasExactDirectedEdge(ei.faceL.vertexIndices, ei.a, ei.b);

    for (let k = 0; k < segs; k++) {
      const qRaw = fLForward
        ? [profB[k], profA[k], profA[k + 1], profB[k + 1]]
        : [profA[k], profB[k], profB[k + 1], profA[k + 1]];
      const uniquePts = qRaw.filter((vi, idx) => vi !== qRaw[(idx + 3) % 4]);
      if (uniquePts.length < 3) continue;
      nextFaces.push({
        id: `${mode === "fillet" ? "f-fillet" : "f-chamfer"}-${stamp}-${++stripCounter}`,
        vertexIndices: uniquePts,
        normal: computePolygonNormal(uniquePts.map((idx) => nextVertices[idx])),
        ...(sgId ? { surfaceGroupId: sgId, surfaceKind: "fillet_cylindrical" as const } : {}),
      });
    }
  }

  // Build exact directed half-edge table of nextFaces so corner openings trace EXACT missing opposite half-edges!
  const globalDirSet = new Set<string>();
  const globalDirEdges: Array<[number, number]> = [];
  for (const nf of nextFaces) {
    const m = nf.vertexIndices.length;
    for (let i = 0; i < m; i++) {
      const a = nf.vertexIndices[i];
      const b = nf.vertexIndices[(i + 1) % m];
      if (a === b) continue;
      const dk = `${a}->${b}`;
      if (!globalDirSet.has(dk)) {
        globalDirSet.add(dk);
        globalDirEdges.push([a, b]);
      }
    }
  }
  const missingHalfEdgeAdj = new Map<number, number[]>();
  for (const [a, b] of globalDirEdges) {
    if (!globalDirSet.has(`${b}->${a}`)) {
      const arr = missingHalfEdgeAdj.get(b) ?? [];
      arr.push(a);
      missingHalfEdgeAdj.set(b, arr);
    }
  }

  // Close every corner opening (valence >= 3, or multi-corner vertex) using the exact missing half-edge loops!
  for (const [v, selList] of vertSelectedEdges.entries()) {
    if (selList.length < 2) continue;
    const incFaces = vertIncidentFaces.get(v) ?? [];
    const cornerSgId = getEdgeSurfaceGroupId(selList[0].key);
    const localVerts = new Set<number>();
    for (const f of incFaces) {
      const cid = faceCornerVert.get(`${f.id}::${v}`);
      if (cid !== undefined) localVerts.add(cid);
    }
    for (const ei of selList) {
      const prof = edgeEndProfile.get(`${ei.key}::${v}`);
      if (prof) for (const vi of prof) localVerts.add(vi);
    }
    if (localVerts.size < 3) continue;

    // Collect directed missing half-edges strictly inside localVerts
    const localOut = new Map<number, number[]>();
    const activeNodes = new Set<number>();
    for (const u of localVerts) {
      for (const w of missingHalfEdgeAdj.get(u) ?? []) {
        if (!localVerts.has(w)) continue;
        const arr = localOut.get(u) ?? [];
        arr.push(w);
        localOut.set(u, arr);
        activeNodes.add(u);
        activeNodes.add(w);
      }
    }
    if (activeNodes.size < 3) continue;

    // Trace closed cycle(s) inside localOut and consume each used directed half-edge globally
    const consumeLocalEdge = (a: number, b: number) => {
      const arr = localOut.get(a);
      if (arr) {
        const idx = arr.indexOf(b);
        if (idx >= 0) arr.splice(idx, 1);
      }
      const gArr = missingHalfEdgeAdj.get(a);
      if (gArr) {
        const idx = gArr.indexOf(b);
        if (idx >= 0) gArr.splice(idx, 1);
      }
    };

    const cycles: number[][] = [];
    for (const startCandidate of activeNodes) {
      while ((localOut.get(startCandidate)?.length ?? 0) > 0) {
        const cycle: number[] = [];
        let cur = startCandidate;
        let closedOk = false;
        const maxSteps = activeNodes.size + 4;
        for (let step = 0; step < maxSteps; step++) {
          cycle.push(cur);
          const nxts = localOut.get(cur) ?? [];
          if (nxts.length === 0) break;
          const nxt = nxts.includes(startCandidate) && cycle.length >= 3
            ? startCandidate
            : nxts[0];
          consumeLocalEdge(cur, nxt);
          if (nxt === startCandidate) {
            closedOk = true;
            break;
          }
          cur = nxt;
        }
        if (closedOk && cycle.length >= 3) {
          cycles.push(cycle);
        }
      }
    }

    for (let cycIdx = 0; cycIdx < cycles.length; cycIdx++) {
      const ringVerts = cycles[cycIdx];
      if (segs === 1 || ringVerts.length <= 4) {
        nextFaces.push({
          id: `f-corner-${mode === "fillet" ? "poly" : "chamfer"}-${stamp}-${v}-${cycIdx}`,
          vertexIndices: ringVerts,
          normal: computePolygonNormal(ringVerts.map((idx) => nextVertices[idx])),
          ...(cornerSgId ? { surfaceGroupId: cornerSgId, surfaceKind: "fillet_spherical" as const } : {}),
        });
        continue;
      }

      // If this cycle is a clean 3-corner fillet triangle (3 corners connected by 3 segs-length profiles),
      // build an exact segs x segs spherical (when uniform convexity) or Coons saddle grid!
      let builtTriGrid = false;
      if (selList.length === 3 && incFaces.length === 3 && ringVerts.length === 3 * segs) {
        const cornerIds: number[] = [];
        const cornerNormals: CadVec3[] = [];
        for (const f of incFaces) {
          const cid = faceCornerVert.get(`${f.id}::${v}`);
          if (cid !== undefined && !cornerIds.includes(cid)) {
            cornerIds.push(cid);
            cornerNormals.push(normalizeCadVec(f.normal));
          }
        }
        if (cornerIds.length === 3) {
          const idx0 = ringVerts.indexOf(cornerIds[0]);
          const idx1 = ringVerts.indexOf(cornerIds[1]);
          const idx2 = ringVerts.indexOf(cornerIds[2]);
          if (idx0 >= 0 && idx1 >= 0 && idx2 >= 0) {
            // Re-rotate ringVerts to start at c0 = ringVerts[idx0], followed at +segs by c1, +2*segs by c2
            const rot = [...ringVerts.slice(idx0), ...ringVerts.slice(0, idx0)];
            const c0 = rot[0];
            const c1 = rot[segs];
            const c2 = rot[2 * segs];
            if (cornerIds.includes(c1) && cornerIds.includes(c2) && c1 !== c0 && c2 !== c0 && c1 !== c2) {
              const prof01 = rot.slice(0, segs + 1); // c0 -> c1
              const prof12 = rot.slice(segs, 2 * segs + 1); // c1 -> c2
              const prof20 = [...rot.slice(2 * segs), c0]; // c2 -> c0
              const prof02 = [...prof20].reverse(); // c0 -> c2
              const prof21 = [...prof12].reverse(); // c2 -> c1

              const allSameSign =
                selList[0].convexSign === selList[1].convexSign &&
                selList[1].convexSign === selList[2].convexSign;
              const cornerSign = selList[0].convexSign;

              let useCoons = !allSameSign;
              let sCenter = { x: 0, y: 0, z: 0 };
              let u0 = { x: 1, y: 0, z: 0 };
              let u1 = { x: 0, y: 1, z: 0 };
              let u2 = { x: 0, y: 0, z: 1 };
              let rSph = sizeMm;

              if (!useCoons) {
                const avgR =
                  selList.reduce((acc, ei) => acc + ei.setback / Math.max(0.2, Math.tan(ei.theta * 0.5)), 0) /
                  selList.length;
                const sphCenters: CadVec3[] = [];
                for (let idx = 0; idx < incFaces.length; idx++) {
                  const cid = faceCornerVert.get(`${incFaces[idx].id}::${v}`);
                  if (cid === undefined) continue;
                  const nF = normalizeCadVec(incFaces[idx].normal);
                  const pF = nextVertices[cid];
                  sphCenters.push(
                    subCadVec(pF, {
                      x: nF.x * avgR * cornerSign,
                      y: nF.y * avgR * cornerSign,
                      z: nF.z * avgR * cornerSign,
                    })
                  );
                }
                sCenter = {
                  x: sphCenters.reduce((s, p) => s + p.x, 0) / sphCenters.length,
                  y: sphCenters.reduce((s, p) => s + p.y, 0) / sphCenters.length,
                  z: sphCenters.reduce((s, p) => s + p.z, 0) / sphCenters.length,
                };
                let maxSpread = 0;
                for (const sc of sphCenters) {
                  const d = Math.hypot(sc.x - sCenter.x, sc.y - sCenter.y, sc.z - sCenter.z);
                  if (d > maxSpread) maxSpread = d;
                }
                u0 = normalizeCadVec(subCadVec(nextVertices[c0], sCenter));
                u1 = normalizeCadVec(subCadVec(nextVertices[c1], sCenter));
                u2 = normalizeCadVec(subCadVec(nextVertices[c2], sCenter));
                rSph =
                  (Math.hypot(nextVertices[c0].x - sCenter.x, nextVertices[c0].y - sCenter.y, nextVertices[c0].z - sCenter.z) +
                    Math.hypot(nextVertices[c1].x - sCenter.x, nextVertices[c1].y - sCenter.y, nextVertices[c1].z - sCenter.z) +
                    Math.hypot(nextVertices[c2].x - sCenter.x, nextVertices[c2].y - sCenter.y, nextVertices[c2].z - sCenter.z)) /
                    3 || avgR;
                if (
                  maxSpread > Math.max(0.25, avgR * 0.12) ||
                  dotCadVec(u0, u1) > 0.995 ||
                  dotCadVec(u1, u2) > 0.995 ||
                  dotCadVec(u2, u0) > 0.995
                ) {
                  useCoons = true;
                }
              }

              const evalCurve = (arr: number[], t: number): CadVec3 => {
                const pos = Math.max(0, Math.min(segs, t * segs));
                const i0 = Math.floor(pos);
                const i1 = Math.min(segs, i0 + 1);
                const f = pos - i0;
                const pA = nextVertices[arr[i0]];
                const pB = nextVertices[arr[i1]];
                return {
                  x: pA.x * (1 - f) + pB.x * f,
                  y: pA.y * (1 - f) + pB.y * f,
                  z: pA.z * (1 - f) + pB.z * f,
                };
              };

              const P0 = nextVertices[c0];
              const P1 = nextVertices[c1];
              const P2 = nextVertices[c2];
              const grid: number[][] = [];
              for (let i = 0; i <= segs; i++) {
                const row: number[] = [];
                if (i === 0) {
                  row.push(c0);
                } else if (i === segs) {
                  for (let j = 0; j <= segs; j++) row.push(prof21[j]);
                } else {
                  for (let j = 0; j <= i; j++) {
                    if (j === 0) {
                      row.push(prof02[i]);
                    } else if (j === i) {
                      row.push(prof01[i]);
                    } else {
                      const w0 = (segs - i) / segs;
                      const w1 = j / segs;
                      const w2 = (i - j) / segs;
                      let pt: CadVec3;
                      if (!useCoons) {
                        const dir = normalizeCadVec({
                          x: u0.x * w0 + u1.x * w1 + u2.x * w2,
                          y: u0.y * w0 + u1.y * w1 + u2.y * w2,
                          z: u0.z * w0 + u1.z * w1 + u2.z * w2,
                        });
                        pt = {
                          x: sCenter.x + dir.x * rSph,
                          y: sCenter.y + dir.y * rSph,
                          z: sCenter.z + dir.z * rSph,
                        };
                      } else {
                        // Exact C0 transfinite 3-edge Coons patch across curved convex/concave boundary profiles
                        const L = {
                          x: P0.x * w0 + P1.x * w1 + P2.x * w2,
                          y: P0.y * w0 + P1.y * w1 + P2.y * w2,
                          z: P0.z * w0 + P1.z * w1 + P2.z * w2,
                        };
                        const t01 = w1 / (w0 + w1);
                        const t02 = w2 / (w0 + w2);
                        const t21 = w1 / (w1 + w2);
                        const d01 = subCadVec(evalCurve(prof01, t01), {
                          x: P0.x * (1 - t01) + P1.x * t01,
                          y: P0.y * (1 - t01) + P1.y * t01,
                          z: P0.z * (1 - t01) + P1.z * t01,
                        });
                        const d02 = subCadVec(evalCurve(prof02, t02), {
                          x: P0.x * (1 - t02) + P2.x * t02,
                          y: P0.y * (1 - t02) + P2.y * t02,
                          z: P0.z * (1 - t02) + P2.z * t02,
                        });
                        const d21 = subCadVec(evalCurve(prof21, t21), {
                          x: P2.x * (1 - t21) + P1.x * t21,
                          y: P2.y * (1 - t21) + P1.y * t21,
                          z: P2.z * (1 - t21) + P1.z * t21,
                        });
                        const denom = w0 * w1 + w0 * w2 + w1 * w2 || 1;
                        const a01 = (w0 * w1) / denom;
                        const a02 = (w0 * w2) / denom;
                        const a21 = (w1 * w2) / denom;
                        pt = {
                          x: L.x + d01.x * a01 + d02.x * a02 + d21.x * a21,
                          y: L.y + d01.y * a01 + d02.y * a02 + d21.y * a21,
                          z: L.z + d01.z * a01 + d02.z * a02 + d21.z * a21,
                        };
                      }
                      const nv = nextVertices.length;
                      nextVertices.push(pt);
                      row.push(nv);
                    }
                  }
                }
                grid.push(row);
              }

              // Winding matches exact boundary cycle rot = [c0 -> prof01 -> c1 -> prof12 -> c2 -> prof20 -> c0]!
              for (let i = 0; i < segs; i++) {
                for (let j = 0; j < i + 1; j++) {
                  const fTriA = [grid[i][j], grid[i + 1][j + 1], grid[i + 1][j]];
                  nextFaces.push({
                    id: `f-corner-fillet-${stamp}-${v}-${i}-${j}-a`,
                    vertexIndices: fTriA,
                    normal: computePolygonNormal(fTriA.map((idx) => nextVertices[idx])),
                    ...(cornerSgId ? { surfaceGroupId: cornerSgId, surfaceKind: "fillet_spherical" as const } : {}),
                  });
                  if (j < i) {
                    const fTriB = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1]];
                    nextFaces.push({
                      id: `f-corner-fillet-${stamp}-${v}-${i}-${j}-b`,
                      vertexIndices: fTriB,
                      normal: computePolygonNormal(fTriB.map((idx) => nextVertices[idx])),
                      ...(cornerSgId ? { surfaceGroupId: cornerSgId, surfaceKind: "fillet_spherical" as const } : {}),
                    });
                  }
                }
              }
              builtTriGrid = true;
            }
          }
        }
      }

      if (!builtTriGrid) {
        // Exact topological triangle fan from apex preserving every directed cycle step a -> b!
        const avgPt = ringVerts.reduce(
          (acc, idx) => ({
            x: acc.x + nextVertices[idx].x / ringVerts.length,
            y: acc.y + nextVertices[idx].y / ringVerts.length,
            z: acc.z + nextVertices[idx].z / ringVerts.length,
          }),
          { x: 0, y: 0, z: 0 }
        );
        const outDir = normalizeCadVec(
          incFaces.reduce(
            (acc, f) => addCadVec(acc, normalizeCadVec(f.normal)),
            { x: 0, y: 0, z: 0 }
          )
        );
        const avgDist =
          ringVerts.reduce((acc, idx) => {
            const p = nextVertices[idx];
            return acc + Math.hypot(p.x - avgPt.x, p.y - avgPt.y, p.z - avgPt.z);
          }, 0) / ringVerts.length;
        const avgSign =
          selList.reduce((acc, ei) => acc + ei.convexSign, 0) >= 0 ? 1 : -1;
        const apexPos = addCadVec(avgPt, {
          x: outDir.x * avgSign * Math.min(avgDist * 0.22, sizeMm * 0.18),
          y: outDir.y * avgSign * Math.min(avgDist * 0.22, sizeMm * 0.18),
          z: outDir.z * avgSign * Math.min(avgDist * 0.22, sizeMm * 0.18),
        });
        const apexIdx = nextVertices.length;
        nextVertices.push(apexPos);
        for (let i = 0; i < ringVerts.length; i++) {
          const a = ringVerts[i];
          const b = ringVerts[(i + 1) % ringVerts.length];
          const tri = [a, b, apexIdx];
          nextFaces.push({
            id: `f-corner-fillet-${stamp}-${v}-${cycIdx}-fan-${i}`,
            vertexIndices: tri,
            normal: computePolygonNormal(tri.map((idx) => nextVertices[idx])),
            ...(cornerSgId ? { surfaceGroupId: cornerSgId, surfaceKind: "fillet_spherical" as const } : {}),
          });
        }
      }
    }
  }

  const usedVertSet = new Set<number>();
  for (const nf of nextFaces) {
    for (const vi of nf.vertexIndices) usedVertSet.add(vi);
  }
  const nextArcCurves: CadBRepArcCurve[] = [];
  const seenArcCurveIds = new Set<string>();
  const pushArcCurve = (ac: CadBRepArcCurve | null) => {
    if (!ac || seenArcCurveIds.has(ac.id)) return;
    seenArcCurveIds.add(ac.id);
    nextArcCurves.push(ac);
  };

  // 1. Preserve or cleanly remap existing analytical arc curves onto shifted fillet/chamfer rim vertices
  if (baseBrep.arcCurves && baseBrep.arcCurves.length > 0) {
    for (const ac of baseBrep.arcCurves) {
      if (
        ac.vertexIndices.length >= 2 &&
        ac.vertexIndices.every((vi) => usedVertSet.has(vi))
      ) {
        pushArcCurve({ ...ac, vertexIndices: [...ac.vertexIndices] });
        continue;
      }
      // Try remapping vertices onto shared incident face corner vertices (when an arc perimeter itself was filleted/chamfered)
      if (ac.vertexIndices.length >= 3) {
        const edge0 = edgeToFaces.get(uEdgeKey(ac.vertexIndices[0], ac.vertexIndices[1])) ?? [];
        for (const hostF of edge0) {
          const mapped: number[] = [];
          for (const vi of ac.vertexIndices) {
            const ci = faceCornerVert.get(`${hostF.id}::${vi}`);
            if (ci !== undefined && usedVertSet.has(ci)) {
              if (mapped[mapped.length - 1] !== ci) mapped.push(ci);
            } else if (usedVertSet.has(vi)) {
              if (mapped[mapped.length - 1] !== vi) mapped.push(vi);
            }
          }
          if (mapped.length >= 3) {
            const refit = fitAnalyticalArcCurveFromVertices(
              `${ac.id}-${hostF.id}`,
              nextVertices,
              mapped
            );
            if (refit) pushArcCurve(refit);
          }
        }
      }
    }
  }

  // 2. Emit analytical CadBRepArcCurve entries for exposed open-end cross-section arcs of fillets!
  if (mode === "fillet" && segs >= 2) {
    for (const [v, selAtV] of vertSelectedEdges.entries()) {
      if (selAtV.length !== 1) continue;
      const ei = selAtV[0];
      const prof = edgeEndProfile.get(`${ei.key}::${v}`);
      if (!prof || prof.length < 3 || !prof.every((vi) => usedVertSet.has(vi))) continue;
      const arcCurve = fitAnalyticalArcCurveFromVertices(
        `arc-fillet-end-${stamp}-${v}`,
        nextVertices,
        prof
      );
      pushArcCurve(arcCurve);
    }
  }

  // Ensure every multi-vertex face in nextFaces is strictly planar; triangulate genuinely twisted transition faces via 2D ear clipping
  const planarFaces: CadBRepFace[] = [];
  const nextFaceMaterials = baseBrep.faceMaterials ? { ...baseBrep.faceMaterials } : undefined;
  for (const nf of nextFaces) {
    const loop = nf.vertexIndices;
    if (loop.length <= 3) {
      planarFaces.push(nf);
      continue;
    }
    const v0 = nextVertices[loop[0]];
    const fn = normalizeCadVec(nf.normal);
    let maxD = 0;
    for (let i = 1; i < loop.length; i++) {
      const vi = nextVertices[loop[i]];
      const d = Math.abs((vi.x - v0.x) * fn.x + (vi.y - v0.y) * fn.y + (vi.z - v0.z) * fn.z);
      if (d > maxD) maxD = d;
    }
    if (maxD <= 0.03) {
      planarFaces.push(nf);
      continue;
    }

    // Build orthonormal tangent basis for ear clipping
    const refAxis = Math.abs(fn.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
    const uAxis = normalizeCadVec(crossCadVec(refAxis, fn));
    const vAxis = crossCadVec(fn, uAxis);
    const pts2 = loop.map((idx) => {
      const rel = subCadVec(nextVertices[idx], v0);
      return { idx, x: dotCadVec(rel, uAxis), y: dotCadVec(rel, vAxis) };
    });
    // Ensure CCW in 2D
    let signed2 = 0;
    for (let i = 0; i < pts2.length; i++) {
      const p = pts2[i];
      const q = pts2[(i + 1) % pts2.length];
      signed2 += p.x * q.y - q.x * p.y;
    }
    const orient = signed2 >= 0 ? 1 : -1;
    const rem = [...pts2];
    const tris: Array<[number, number, number]> = [];
    const cross2 = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) =>
      ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) * orient;
    const inTri2 = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) => {
      const c1 = cross2(a, b, p);
      const c2 = cross2(b, c, p);
      const c3 = cross2(c, a, p);
      return c1 >= -1e-6 && c2 >= -1e-6 && c3 >= -1e-6;
    };
    let guard = rem.length * rem.length + 10;
    while (rem.length > 3 && guard-- > 0) {
      let clipped = false;
      for (let i = 0; i < rem.length; i++) {
        const prev = rem[(i - 1 + rem.length) % rem.length];
        const curr = rem[i];
        const next = rem[(i + 1) % rem.length];
        if (cross2(prev, curr, next) <= 1e-6) continue;
        let hasInside = false;
        for (let j = 0; j < rem.length; j++) {
          if (j === (i - 1 + rem.length) % rem.length || j === i || j === (i + 1) % rem.length) continue;
          if (inTri2(rem[j], prev, curr, next)) {
            hasInside = true;
            break;
          }
        }
        if (hasInside) continue;
        const triRaw: [number, number, number] = [prev.idx, curr.idx, next.idx];
        const triN = computePolygonNormal(triRaw.map((k) => nextVertices[k]));
        tris.push(dotCadVec(triN, fn) >= 0 ? triRaw : [prev.idx, next.idx, curr.idx]);
        rem.splice(i, 1);
        clipped = true;
        break;
      }
      if (!clipped) break;
    }
    if (rem.length >= 3) {
      for (let i = 1; i < rem.length - 1; i++) {
        const triRaw: [number, number, number] = [rem[0].idx, rem[i].idx, rem[i + 1].idx];
        const triN = computePolygonNormal(triRaw.map((k) => nextVertices[k]));
        tris.push(dotCadVec(triN, fn) >= 0 ? triRaw : [rem[0].idx, rem[i + 1].idx, rem[i].idx]);
      }
    }
    tris.forEach((tri, ti) => {
      const triId = ti === 0 ? nf.id : `${nf.id}-pl-${ti}`;
      if (nextFaceMaterials && nextFaceMaterials[nf.id] && ti > 0) {
        nextFaceMaterials[triId] = nextFaceMaterials[nf.id];
      }
      planarFaces.push({
        ...nf,
        id: triId,
        vertexIndices: tri,
        normal: computePolygonNormal(tri.map((idx) => nextVertices[idx])),
      });
    });
  }

  return {
    ...baseBrep,
    vertices: nextVertices,
    faces: planarFaces,
    ...(nextFaceMaterials ? { faceMaterials: nextFaceMaterials } : {}),
    arcCurves: nextArcCurves.length > 0 ? nextArcCurves : undefined,
  };
}

/**
 * Chamfers (mode="chamfer") or Rounds/Fillets (mode="fillet") a single sharp edge (vIdxA, vIdxB).
 */
export function bevelSolidEdge(
  solid: CadSolid,
  vIdxA: number,
  vIdxB: number,
  mode: "chamfer" | "fillet",
  sizeMm: number,
  filletSegments = 6
): CadSolid {
  return bevelMultiEdgesOnBRep(solid, [[vIdxA, vIdxB]], mode, sizeMm, filletSegments);
}

function pointToSegDist(p: CadVec3, a: CadVec3, b: CadVec3): number {
  const ab = subCadVec(b, a);
  const lenSq = dotCadVec(ab, ab);
  if (lenSq < 1e-8) return Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
  const t = Math.max(0, Math.min(1, dotCadVec(subCadVec(p, a), ab) / lenSq));
  const proj = { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t };
  return Math.hypot(p.x - proj.x, p.y - proj.y, p.z - proj.z);
}

/**
 * Bevels or rounds a batch of geometric edges on a box or B-Rep solid simultaneously
 * so all converging 2-edge miters and 3-edge corners calculate cleanly together.
 */
export function bevelSolidEdgesByCoord(
  solid: CadSolid,
  targetEdges: Array<{ a: CadVec3; b: CadVec3 }>,
  mode: "chamfer" | "fillet",
  sizeMm: number,
  filletSegments = 6
): CadSolid {
  const brep = solid.kind === "box" ? boxToBRep(solid) : solid;
  if (brep.kind !== "brep") return solid;

  const edges = getBRepUniqueEdges(brep);
  const pairs: Array<[number, number]> = [];
  const seen = new Set<string>();

  for (const target of targetEdges) {
    let bestPair: [number, number] | null = null;
    let bestErr = 1.5;

    for (const [ia, ib] of edges) {
      const pa = brep.vertices[ia];
      const pb = brep.vertices[ib];
      const err = Math.max(
        pointToSegDist(pa, target.a, target.b),
        pointToSegDist(pb, target.a, target.b)
      );
      if (err < bestErr) {
        bestErr = err;
        bestPair = [ia, ib];
      }
    }

    if (bestPair) {
      const k = uEdgeKey(bestPair[0], bestPair[1]);
      if (!seen.has(k)) {
        seen.add(k);
        pairs.push(bestPair);
      }
    }
  }

  if (pairs.length === 0) return solid;
  return bevelMultiEdgesOnBRep(brep, pairs, mode, sizeMm, filletSegments);
}


// ============================================================================
// CLOSED LOOP AUTO-FACE DETECTION (LINES + SEMICIRCLE ARCS -> CAD SKETCH FACE)
// ============================================================================

function ptKey(p: CadVec3): string {
  const rx = Math.round(p.x * 2);
  const ry = Math.round(p.y * 2);
  const rz = Math.round(p.z * 2);
  return `${rx}_${ry}_${rz}`;
}

interface GraphEdge {
  edgeId: string;
  kind: "line" | "arc";
  uKey: string;
  vKey: string;
  p1: CadVec3;
  p2: CadVec3;
  arc?: CadSketchArc;
  hostSolidId?: string;
}

function deduplicatePolyPts(pts: CadVec3[]): CadVec3[] {
  const out: CadVec3[] = [];
  for (const p of pts) {
    if (out.length === 0) {
      out.push(p);
      continue;
    }
    const prev = out[out.length - 1];
    if (Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) >= 0.15) {
      out.push(p);
    }
  }
  if (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z) < 0.15) {
      out.pop();
    }
  }
  return out;
}

export function computeSmoothArcSteps(
  radiusMm: number,
  sweepRad: number,
  minSteps = 64,
  maxSteps = 256
): number {
  const absSweep = Math.max(0.05, Math.abs(sweepRad));
  const arcLen = Math.max(1, Math.abs(radiusMm) * absSweep);
  // Keep chord spacing fine (~1.5mm or <= 1.9 deg) so circles/semicircles/arcs stay truly smooth
  const byAngle = Math.ceil((absSweep / Math.PI) * 96);
  const byLen = Math.ceil(arcLen / 1.5);
  return Math.max(minSteps, Math.min(maxSteps, Math.max(byAngle, byLen)));
}

export function computeSmoothCircleSteps(
  radiusMm: number,
  minSteps = 96,
  maxSteps = 256
): number {
  const circ = Math.max(1, Math.abs(radiusMm) * Math.PI * 2);
  const byLen = Math.ceil(circ / 1.5);
  return Math.max(minSteps, Math.min(maxSteps, Math.max(128, byLen)));
}

export function computeSpiralEndPoint(sp: CadSketchSpiral): CadVec3 {
  const { n, u, v } = cadOrthonormalBasis(sp.normal);
  const rel = subCadVec(sp.startPoint, sp.center);
  const dotN = dotCadVec(rel, n);
  const px = dotCadVec(rel, u);
  const py = dotCadVec(rel, v);
  const rStart = Math.max(1, Math.hypot(px, py));
  const rEnd =
    sp.endRadiusMm !== undefined && Number.isFinite(sp.endRadiusMm)
      ? Math.max(0.5, sp.endRadiusMm)
      : rStart;
  const baseAngle = Math.hypot(px, py) > 1e-3 ? Math.atan2(py, px) : 0;
  const turns = Math.max(0.1, Math.min(40, sp.turns || 1));
  const sign = sp.ccw === false ? -1 : 1;
  const heightMm = Number.isFinite(sp.heightMm) ? sp.heightMm : 0;
  const ang = baseAngle + sign * turns * Math.PI * 2;
  const climb = dotN + heightMm;
  const ca = Math.cos(ang) * rEnd;
  const sa = Math.sin(ang) * rEnd;
  return {
    x: sp.center.x + u.x * ca + v.x * sa + n.x * climb,
    y: sp.center.y + u.y * ca + v.y * sa + n.y * climb,
    z: sp.center.z + u.z * ca + v.z * sa + n.z * climb,
  };
}

function buildCyclePolygonPoints(cycleEdges: GraphEdge[], startNodeKey: string): CadVec3[] {
  const pts: CadVec3[] = [];
  let curKey = startNodeKey;

  for (const ge of cycleEdges) {
    const forward = ge.uKey === curKey;
    const nextKey = forward ? ge.vKey : ge.uKey;
    if (ge.kind === "line") {
      pts.push(forward ? ge.p1 : ge.p2);
    } else if (ge.arc) {
      const a = ge.arc;
      const { u, v } = cadOrthonormalBasis(a.normal);
      const steps = computeSmoothArcSteps(
        a.radiusMm,
        a.endAngleRad - a.startAngleRad
      );
      for (let i = 0; i < steps; i++) {
        const frac = forward ? i / steps : 1 - i / steps;
        const ang = a.startAngleRad + (a.endAngleRad - a.startAngleRad) * frac;
        const lx = a.radiusMm * Math.cos(ang);
        const ly = a.radiusMm * Math.sin(ang);
        pts.push({
          x: a.center.x + u.x * lx + v.x * ly,
          y: a.center.y + u.y * lx + v.y * ly,
          z: a.center.z + u.z * lx + v.z * ly,
        });
      }
    }
    curKey = nextKey;
  }

  return deduplicatePolyPts(pts);
}

function polygonArea2D(pts2D: CadVec2[]): number {
  let area = 0;
  for (let i = 0; i < pts2D.length; i++) {
    const a = pts2D[i];
    const b = pts2D[(i + 1) % pts2D.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) * 0.5;
}

function sampleArcBoundaryPoints(a: CadSketchArc, steps?: number): CadVec3[] {
  const { u, v } = cadOrthonormalBasis(a.normal);
  const segCount =
    steps ??
    computeSmoothArcSteps(a.radiusMm, a.endAngleRad - a.startAngleRad);
  const pts: CadVec3[] = [];
  for (let i = 0; i <= segCount; i++) {
    const frac = i / segCount;
    const ang = a.startAngleRad + (a.endAngleRad - a.startAngleRad) * frac;
    const lx = a.radiusMm * Math.cos(ang);
    const ly = a.radiusMm * Math.sin(ang);
    pts.push({
      x: a.center.x + u.x * lx + v.x * ly,
      y: a.center.y + u.y * lx + v.y * ly,
      z: a.center.z + u.z * lx + v.z * ly,
    });
  }
  return deduplicatePolyPts(pts);
}

function splitSegmentByVertices(
  baseId: string,
  segA: CadVec3,
  segB: CadVec3,
  candidateVerts: CadVec3[],
  tolMm = 1.8,
  hostSolidId?: string
): GraphEdge[] {
  const ab = subCadVec(segB, segA);
  const lenSq = dotCadVec(ab, ab);
  if (lenSq < 1e-4) return [];

  const stops: Array<{ t: number; pt: CadVec3 }> = [
    { t: 0, pt: segA },
    { t: 1, pt: segB },
  ];
  for (const vp of candidateVerts) {
    const t = dotCadVec(subCadVec(vp, segA), ab) / lenSq;
    if (t <= 0.005 || t >= 0.995) continue;
    const proj: CadVec3 = {
      x: segA.x + ab.x * t,
      y: segA.y + ab.y * t,
      z: segA.z + ab.z * t,
    };
    const d = Math.hypot(vp.x - proj.x, vp.y - proj.y, vp.z - proj.z);
    if (d <= tolMm) {
      stops.push({ t, pt: vp });
    }
  }
  stops.sort((x, y) => x.t - y.t);

  const out: GraphEdge[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const p1 = stops[i].pt;
    const p2 = stops[i + 1].pt;
    const uKey = ptKey(p1);
    const vKey = ptKey(p2);
    if (uKey === vKey) continue;
    out.push({
      edgeId: stops.length === 2 ? baseId : `${baseId}#sub${i}`,
      kind: "line",
      uKey,
      vKey,
      p1,
      p2,
      hostSolidId,
    });
  }
  return out;
}

function isPointOnSolidBoundaryOrFace(
  pt: CadVec3,
  brep: CadSolidBRep,
  edges: Array<[number, number]>,
  tolMm = 2.4
): boolean {
  for (const [ia, ib] of edges) {
    const pa = brep.vertices[ia];
    const pb = brep.vertices[ib];
    if (!pa || !pb) continue;
    const ab = subCadVec(pb, pa);
    const lenSq = dotCadVec(ab, ab);
    if (lenSq < 1e-6) continue;
    const t = Math.max(0, Math.min(1, dotCadVec(subCadVec(pt, pa), ab) / lenSq));
    const proj: CadVec3 = {
      x: pa.x + ab.x * t,
      y: pa.y + ab.y * t,
      z: pa.z + ab.z * t,
    };
    if (Math.hypot(pt.x - proj.x, pt.y - proj.y, pt.z - proj.z) <= tolMm) {
      return true;
    }
  }
  for (const f of brep.faces) {
    if (f.vertexIndices.length < 3) continue;
    const fPts = f.vertexIndices.map((idx) => brep.vertices[idx]).filter(Boolean);
    if (fPts.length < 3) continue;
    const fn = normalizeCadVec(f.normal);
    const distPlane = Math.abs(dotCadVec(subCadVec(pt, fPts[0]), fn));
    if (distPlane <= tolMm && isPointInsidePolygon3D(pt, fPts, fn, tolMm)) {
      return true;
    }
  }
  return false;
}

/**
 * Automatically detects newly closed planar loops formed when drawing a line or arc
 * (e.g. a semicircle arc + closing chord, lateral arc resting against a solid face/edge,
 * or closing polygon lines inside a component or at root).
 * Returns newly created CadSketchFace objects containing `triggerEdgeId`.
 */
export function detectClosedLoopsAndBuildFaces(
  lines: CadSketchLine[],
  arcs: CadSketchArc[],
  existingFaces: CadSketchFace[],
  triggerEdgeId: string,
  componentDefId: string | undefined,
  materialId: CadMaterialId,
  surfaceFinish: CadSurfaceFinish,
  solids?: CadSolid[]
): CadSketchFace[] {
  const scopedLines = lines.filter((l) => l.componentDefId === componentDefId);
  const scopedArcs = arcs.filter((a) => a.componentDefId === componentDefId);
  const scopedSolids = (solids ?? []).filter(
    (s): s is CadSolidBox | CadSolidBRep =>
      !s.isHole &&
      s.componentDefId === componentDefId &&
      (s.kind === "box" || s.kind === "brep")
  );

  // Collect all sketch + solid vertices so longer lines & solid edges can bridge intermediate endpoints
  const sketchVertices: CadVec3[] = [];
  for (const l of scopedLines) sketchVertices.push(l.p1, l.p2);
  for (const a of scopedArcs) sketchVertices.push(a.p1, a.p2);
  for (const s of scopedSolids) {
    const brep = s.kind === "box" ? boxToBRep(s) : s;
    for (const v of brep.vertices) sketchVertices.push(v);
  }

  const graphEdges: GraphEdge[] = [];
  const seenUndirected = new Set<string>();
  const isTriggerEdgeId = (id: string) =>
    id === triggerEdgeId || id.startsWith(`${triggerEdgeId}#sub`);
  const pushLineEdge = (ge: GraphEdge) => {
    const pairKey = ge.uKey < ge.vKey ? `${ge.uKey}__${ge.vKey}` : `${ge.vKey}__${ge.uKey}`;
    if (!isTriggerEdgeId(ge.edgeId) && seenUndirected.has(pairKey)) return;
    seenUndirected.add(pairKey);
    graphEdges.push(ge);
  };

  for (const l of scopedLines) {
    const subs = splitSegmentByVertices(l.id, l.p1, l.p2, sketchVertices, 1.8);
    for (const se of subs) pushLineEdge(se);
  }

  for (const s of scopedSolids) {
    const brep = s.kind === "box" ? boxToBRep(s) : s;
    const edges = getBRepUniqueEdges(brep);
    for (let ei = 0; ei < edges.length; ei++) {
      const [ia, ib] = edges[ei];
      const pa = brep.vertices[ia];
      const pb = brep.vertices[ib];
      if (!pa || !pb) continue;
      const subs = splitSegmentByVertices(
        `solid-edge-${s.id}-${ei}`,
        pa,
        pb,
        sketchVertices,
        2.0,
        s.id
      );
      for (const se of subs) pushLineEdge(se);
    }
  }

  for (const a of scopedArcs) {
    const uKey = ptKey(a.p1);
    const vKey = ptKey(a.p2);
    if (uKey !== vKey) {
      graphEdges.push({ edgeId: a.id, kind: "arc", uKey, vKey, p1: a.p1, p2: a.p2, arc: a });
    }
  }

  const triggerEdges = graphEdges.filter((ge) => isTriggerEdgeId(ge.edgeId));
  if (triggerEdges.length === 0) return [];
  const trigger = triggerEdges[0];

  const existingScopedFaces = existingFaces.filter((f) => f.componentDefId === componentDefId);
  const existingEdgeSignatures = new Set(
    existingScopedFaces.map((f) => [...f.edgeIds].sort().join("|"))
  );

  const candidateCycles: Array<{ cycle: GraphEdge[]; startKey: string }> = [];
  const seenSig = new Set<string>();

  for (const trig of triggerEdges) {
    // Build adjacency list excluding this trigger sub-edge to find shortest simple cycles back to trig.uKey
    const adj = new Map<string, GraphEdge[]>();
    for (const ge of graphEdges) {
      if (ge.edgeId === trig.edgeId) continue;
      const listU = adj.get(ge.uKey) ?? [];
      listU.push(ge);
      adj.set(ge.uKey, listU);
      const listV = adj.get(ge.vKey) ?? [];
      listV.push(ge);
      adj.set(ge.vKey, listV);
    }

    const queue: Array<{ node: string; path: GraphEdge[]; visitedNodes: Set<string> }> = [
      {
        node: trig.vKey,
        path: [trig],
        visitedNodes: new Set([trig.uKey, trig.vKey]),
      },
    ];

    let iterations = 0;
    while (queue.length > 0 && iterations < 950) {
      iterations++;
      const cur = queue.shift()!;
      if (cur.path.length > 16) continue;

      const neighbors = adj.get(cur.node) ?? [];
      for (const nextEdge of neighbors) {
        if (cur.path.some((pe) => pe.edgeId === nextEdge.edgeId)) continue;
        const otherNode = nextEdge.uKey === cur.node ? nextEdge.vKey : nextEdge.uKey;

        if (otherNode === trig.uKey) {
          const fullCycle = [...cur.path, nextEdge];
          const sig = fullCycle
            .map((e) => e.edgeId)
            .sort()
            .join("|");
          if (!seenSig.has(sig) && !existingEdgeSignatures.has(sig)) {
            seenSig.add(sig);
            candidateCycles.push({ cycle: fullCycle, startKey: trig.uKey });
          }
          continue;
        }

        if (!cur.visitedNodes.has(otherNode)) {
          const nextVisited = new Set(cur.visitedNodes);
          nextVisited.add(otherNode);
          queue.push({
            node: otherNode,
            path: [...cur.path, nextEdge],
            visitedNodes: nextVisited,
          });
        }
      }
      if (candidateCycles.length >= 16) break;
    }
  }

  const candidateFaces: Array<{ face: CadSketchFace; area: number }> = [];
  for (let idx = 0; idx < candidateCycles.length; idx++) {
    const { cycle, startKey } = candidateCycles[idx];
    const polyPts = buildCyclePolygonPoints(cycle, startKey);
    if (polyPts.length < 3) continue;

    const rawNormal = computePolygonNormal(polyPts);
    const lenN = Math.hypot(rawNormal.x, rawNormal.y, rawNormal.z);
    if (lenN < 1e-4) continue;

    const refPt = polyPts[0];
    let maxPlaneErr = 0;
    for (const p of polyPts) {
      maxPlaneErr = Math.max(
        maxPlaneErr,
        Math.abs(dotCadVec(subCadVec(p, refPt), rawNormal))
      );
    }
    for (const ce of cycle) {
      if (ce.arc) {
        maxPlaneErr = Math.max(
          maxPlaneErr,
          Math.abs(dotCadVec(subCadVec(ce.arc.midPoint, refPt), rawNormal))
        );
      }
    }
    if (maxPlaneErr > 0.8) continue;

    const { u, v } = cadOrthonormalBasis(rawNormal);
    const pts2D: CadVec2[] = polyPts.map((p) => {
      const rel = subCadVec(p, refPt);
      return { x: dotCadVec(rel, u), y: dotCadVec(rel, v) };
    });
    const area = polygonArea2D(pts2D);
    if (area < 4) continue;

    const arcCurves: CadAnalyticalArcMeta[] = cycle
      .filter((e): e is GraphEdge & { arc: CadSketchArc } => e.kind === "arc" && Boolean(e.arc))
      .map((e) => ({
        id: e.arc.id,
        center: { ...e.arc.center },
        normal: { ...e.arc.normal },
        radiusMm: e.arc.radiusMm,
        startAngleRad: e.arc.startAngleRad,
        endAngleRad: e.arc.endAngleRad,
        p1: { ...e.arc.p1 },
        p2: { ...e.arc.p2 },
      }));
    const hasArc = arcCurves.length > 0;
    const camKind: CadCamKind = hasArc ? "bogen" : "kontur";
    const matchedHostSolid = cycle.find((e) => e.hostSolidId)?.hostSolidId;

    candidateFaces.push({
      area,
      face: {
        id: `face-${Date.now()}-${idx}`,
        kind: "face",
        name: hasArc ? "Bogen-Fläche" : "Fläche",
        camKind,
        planeNormal: rawNormal,
        boundaryPoints: polyPts,
        edgeIds: cycle.map((e) => e.edgeId.replace(/#sub\d+$/, "")),
        arcCurves: hasArc ? arcCurves : undefined,
        materialId,
        surfaceFinish,
        componentDefId,
        hostSolidId: matchedHostSolid,
      },
    });
  }

  // Prefer minimal-area loops first so a dividing line builds the two sub-faces, NOT an overlapping outer union loop
  candidateFaces.sort((a, b) => a.area - b.area);

  const sampleFaceInteriors = (pts: CadVec3[], normal: CadVec3): CadVec3[] => {
    const out: CadVec3[] = [];
    if (pts.length < 3) return out;
    const n = normalizeCadVec(normal);
    let cx = 0, cy = 0, cz = 0;
    for (const p of pts) {
      cx += p.x;
      cy += p.y;
      cz += p.z;
    }
    const avg = { x: cx / pts.length, y: cy / pts.length, z: cz / pts.length };
    if (minDistToClosedLoop3D(avg, pts) > 0.8 && isPointInsidePolygon3D(avg, pts, n, -0.05)) {
      out.push(avg);
    }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const edgeDir = subCadVec(b, a);
      const len = Math.hypot(edgeDir.x, edgeDir.y, edgeDir.z);
      if (len < 1.5) continue;
      const mid = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5 };
      const side = normalizeCadVec(crossCadVec(n, edgeDir));
      for (const sgn of [1, -1]) {
        const probe = {
          x: mid.x + side.x * sgn * 1.2,
          y: mid.y + side.y * sgn * 1.2,
          z: mid.z + side.z * sgn * 1.2,
        };
        if (minDistToClosedLoop3D(probe, pts) > 0.6 && isPointInsidePolygon3D(probe, pts, n, -0.05)) {
          out.push(probe);
          break;
        }
      }
    }
    return out;
  };

  const isPointInAnyHole = (pt: CadVec3, face: CadSketchFace, faceNormal: CadVec3): boolean => {
    if (!face.holes || face.holes.length === 0) return false;
    return face.holes.some(
      (hole) => hole.length >= 3 && isPointInsidePolygon3D(pt, hole, faceNormal, 0.05)
    );
  };

  const isCoplanarOverlappingFace = (a: CadSketchFace, b: CadSketchFace): boolean => {
    if (a.boundaryPoints.length < 3 || b.boundaryPoints.length < 3) return false;
    const nA = normalizeCadVec(a.planeNormal);
    const nB = normalizeCadVec(b.planeNormal);
    if (Math.abs(dotCadVec(nA, nB)) < 0.95) return false;
    const dPlane = Math.abs(dotCadVec(subCadVec(a.boundaryPoints[0], b.boundaryPoints[0]), nA));
    if (dPlane > 1.5) return false;
    const probesA = sampleFaceInteriors(a.boundaryPoints, nA);
    const probesB = sampleFaceInteriors(b.boundaryPoints, nB);
    let insideCount = 0;
    for (const pt of probesA) {
      if (
        minDistToClosedLoop3D(pt, b.boundaryPoints) > 0.6 &&
        isPointInsidePolygon3D(pt, b.boundaryPoints, nB, -0.05) &&
        !isPointInAnyHole(pt, b, nB)
      ) {
        insideCount++;
      }
    }
    for (const pt of probesB) {
      if (
        minDistToClosedLoop3D(pt, a.boundaryPoints) > 0.6 &&
        isPointInsidePolygon3D(pt, a.boundaryPoints, nA, -0.05) &&
        !isPointInAnyHole(pt, a, nA)
      ) {
        insideCount++;
      }
    }
    return insideCount > 0;
  };

  const createdFaces: CadSketchFace[] = [];
  for (const cand of candidateFaces) {
    const overlapsCreated = createdFaces.some((cf) => isCoplanarOverlappingFace(cand.face, cf));
    if (overlapsCreated) continue;
    const overlappingExisting = existingScopedFaces.filter((ef) =>
      isCoplanarOverlappingFace(cand.face, ef)
    );
    if (overlappingExisting.length === 1) {
      const ef = overlappingExisting[0];
      const nEf = normalizeCadVec(ef.planeNormal);
      const efArea = computePolygon3DArea(ef.boundaryPoints, nEf);
      const efHasTrigger = (ef.edgeIds ?? []).some((eid) => isTriggerEdgeId(eid));
      const strictlyInsideEf =
        !efHasTrigger &&
        efArea > 4 &&
        cand.area < efArea * 0.96 &&
        cand.face.boundaryPoints.every(
          (bp) =>
            minDistToClosedLoop3D(bp, ef.boundaryPoints) > 0.6 &&
            isPointInsidePolygon3D(bp, ef.boundaryPoints, nEf, -0.15)
        );
      if (strictlyInsideEf) {
        createdFaces.push(cand.face);
        continue;
      }
    }
    if (overlappingExisting.length > 0) continue;
    createdFaces.push(cand.face);
  }

  // Fallback for lateral/coplanar Arc whose BOTH endpoints sit on the same solid face/boundary
  // (e.g. diagonally across or along an adjacent component face without an explicit SketchLine chord)
  if (createdFaces.length === 0 && trigger.kind === "arc" && trigger.arc) {
    const arc = trigger.arc;
    const chordLen = Math.hypot(
      arc.p2.x - arc.p1.x,
      arc.p2.y - arc.p1.y,
      arc.p2.z - arc.p1.z
    );
    if (chordLen >= 1.0) {
      let matchedHostId: string | undefined;
      for (const s of scopedSolids) {
        const brep = s.kind === "box" ? boxToBRep(s) : s;
        const edges = getBRepUniqueEdges(brep);
        if (
          isPointOnSolidBoundaryOrFace(arc.p1, brep, edges, 2.4) &&
          isPointOnSolidBoundaryOrFace(arc.p2, brep, edges, 2.4)
        ) {
          matchedHostId = s.id;
          break;
        }
      }

      if (matchedHostId) {
        const sig = `${arc.id}|solid-chord-${matchedHostId}`;
        if (!existingEdgeSignatures.has(sig)) {
          const polyPts = sampleArcBoundaryPoints(arc);
          if (polyPts.length >= 3) {
            const rawNormal = computePolygonNormal(polyPts);
            const lenN = Math.hypot(rawNormal.x, rawNormal.y, rawNormal.z);
            if (lenN >= 1e-4) {
              const refPt = polyPts[0];
              const { u, v } = cadOrthonormalBasis(rawNormal);
              const pts2D: CadVec2[] = polyPts.map((p) => {
                const rel = subCadVec(p, refPt);
                return { x: dotCadVec(rel, u), y: dotCadVec(rel, v) };
              });
              if (polygonArea2D(pts2D) >= 4) {
                createdFaces.push({
                  id: `face-${Date.now()}-arcsol`,
                  kind: "face",
                  name: "Bogen-Fläche",
                  camKind: "bogen",
                  planeNormal: rawNormal,
                  boundaryPoints: polyPts,
                  edgeIds: [arc.id, `solid-chord-${matchedHostId}`],
                  arcCurves: [
                    {
                      id: arc.id,
                      center: { ...arc.center },
                      normal: { ...arc.normal },
                      radiusMm: arc.radiusMm,
                      startAngleRad: arc.startAngleRad,
                      endAngleRad: arc.endAngleRad,
                      p1: { ...arc.p1 },
                      p2: { ...arc.p2 },
                    },
                  ],
                  materialId,
                  surfaceFinish,
                  componentDefId,
                  hostSolidId: matchedHostId,
                });
              }
            }
          }
        }
      }
    }
  }

  return createdFaces;
}

// ============================================================================
// INTERSECT FACES WITH MODEL ("Mit Modell verschneiden")
// ============================================================================

interface WorldPolyFace {
  solidId: string;
  faceId: string;
  normal: CadVec3;
  points: CadVec3[];
  aabb: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
}

function makeAabb(pts: CadVec3[]) {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

function aabbsOverlap(
  a: WorldPolyFace["aabb"],
  b: WorldPolyFace["aabb"],
  tol = 0.25
): boolean {
  return (
    a.maxX >= b.minX - tol &&
    a.minX <= b.maxX + tol &&
    a.maxY >= b.minY - tol &&
    a.minY <= b.maxY + tol &&
    a.maxZ >= b.minZ - tol &&
    a.minZ <= b.maxZ + tol
  );
}

function extractSolidWorldFaces(
  solid: CadSolid,
  offset: CadVec3,
  axes?: CadComponentAxes
): WorldPolyFace[] {
  const normAxes = axes ? normalizeComponentAxes(axes) : undefined;
  const mirrored = normAxes ? isComponentAxesMirrored(normAxes) : false;
  const toWorld = (p: CadVec3): CadVec3 =>
    normAxes ? compLocalToWorld(p, offset, normAxes) : addCadVec(p, offset);
  const dirToWorld = (n: CadVec3): CadVec3 =>
    normAxes ? normalizeCadVec(compDirToWorld(n, normAxes)) : n;

  if (solid.kind === "box") {
    const brep = boxToBRep(solid);
    return brep.faces.map((f) => {
      const rawPts = f.vertexIndices.map((idx) => toWorld(brep.vertices[idx]));
      const pts = mirrored ? [...rawPts].reverse() : rawPts;
      return {
        solidId: solid.id,
        faceId: f.id,
        normal: dirToWorld(f.normal),
        points: pts,
        aabb: makeAabb(pts),
      };
    });
  }

  if (solid.kind === "brep") {
    return solid.faces.map((f) => {
      const rawPts = f.vertexIndices.map((idx) => toWorld(solid.vertices[idx]));
      const pts = mirrored ? [...rawPts].reverse() : rawPts;
      return {
        solidId: solid.id,
        faceId: f.id,
        normal: dirToWorld(f.normal),
        points: pts,
        aabb: makeAabb(pts),
      };
    });
  }

  if (solid.kind === "cylinder") {
    const { n, u, v } = cadOrthonormalBasis(solid.normal);
    const steps = 24;
    const botRing: CadVec3[] = [];
    const topRing: CadVec3[] = [];
    const cBotLocal = solid.center;
    const cTopLocal: CadVec3 = {
      x: cBotLocal.x + n.x * solid.heightMm,
      y: cBotLocal.y + n.y * solid.heightMm,
      z: cBotLocal.z + n.z * solid.heightMm,
    };
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const cos = Math.cos(a) * solid.radiusMm;
      const sin = Math.sin(a) * solid.radiusMm;
      const radial = {
        x: u.x * cos + v.x * sin,
        y: u.y * cos + v.y * sin,
        z: u.z * cos + v.z * sin,
      };
      botRing.push(toWorld(addCadVec(cBotLocal, radial)));
      topRing.push(toWorld(addCadVec(cTopLocal, radial)));
    }
    const nWorld = dirToWorld(n);
    const out: WorldPolyFace[] = [
      {
        solidId: solid.id,
        faceId: "cyl-top",
        normal: nWorld,
        points: mirrored ? [...topRing].reverse() : topRing,
        aabb: makeAabb(topRing),
      },
      {
        solidId: solid.id,
        faceId: "cyl-bot",
        normal: { x: -nWorld.x, y: -nWorld.y, z: -nWorld.z },
        points: mirrored ? botRing : [...botRing].reverse(),
        aabb: makeAabb(botRing),
      },
    ];
    for (let i = 0; i < steps; i++) {
      const next = (i + 1) % steps;
      const rawQuad = [botRing[i], botRing[next], topRing[next], topRing[i]];
      const quad = mirrored ? [...rawQuad].reverse() : rawQuad;
      out.push({
        solidId: solid.id,
        faceId: `cyl-wall-${i}`,
        normal: computePolygonNormal(quad),
        points: quad,
        aabb: makeAabb(quad),
      });
    }
    return out;
  }

  // extruded_shape
  const ring2D: CadVec2[] = [];
  for (const seg of solid.segments) {
    if (seg.type === "line") {
      ring2D.push(seg.p1);
    } else {
      const steps = computeSmoothArcSteps(seg.radiusMm, seg.endAngleRad - seg.startAngleRad, 48, 160);
      for (let i = 0; i < steps; i++) {
        const a =
          seg.startAngleRad + ((seg.endAngleRad - seg.startAngleRad) * i) / steps;
        ring2D.push({
          x: seg.center.x + seg.radiusMm * Math.cos(a),
          y: seg.center.y + seg.radiusMm * Math.sin(a),
        });
      }
    }
  }
  if (ring2D.length < 3) return [];
  const z0 = solid.zBottom;
  const z1 = z0 + solid.heightMm;
  const botPts = ring2D.map((p) => toWorld({ x: p.x, y: p.y, z: z0 }));
  const topPts = ring2D.map((p) => toWorld({ x: p.x, y: p.y, z: z1 }));
  const nTop = dirToWorld({ x: 0, y: 0, z: 1 });
  const out: WorldPolyFace[] = [
    {
      solidId: solid.id,
      faceId: "ext-top",
      normal: nTop,
      points: mirrored ? [...topPts].reverse() : topPts,
      aabb: makeAabb(topPts),
    },
    {
      solidId: solid.id,
      faceId: "ext-bot",
      normal: { x: -nTop.x, y: -nTop.y, z: -nTop.z },
      points: mirrored ? botPts : [...botPts].reverse(),
      aabb: makeAabb(botPts),
    },
  ];
  for (let i = 0; i < ring2D.length; i++) {
    const next = (i + 1) % ring2D.length;
    const rawQuad = [botPts[i], botPts[next], topPts[next], topPts[i]];
    const quad = mirrored ? [...rawQuad].reverse() : rawQuad;
    out.push({
      solidId: solid.id,
      faceId: `ext-side-${i}`,
      normal: computePolygonNormal(quad),
      points: quad,
      aabb: makeAabb(quad),
    });
  }
  return out;
}

/**
 * Clips 3D line P(t) = lineOrigin + t * lineDir against a planar polygon (supports non-convex too!).
 * Returns sorted disjoint [tStart, tEnd] intervals inside or on the boundary of the polygon.
 */
function clipLineAgainstPlanarPolygon(
  lineOrigin: CadVec3,
  lineDir: CadVec3,
  polyPts: CadVec3[],
  polyNormal: CadVec3
): Array<[number, number]> {
  if (polyPts.length < 3) return [];
  const { u, v } = cadOrthonormalBasis(polyNormal);
  const ref = polyPts[0];

  const to2D = (p: CadVec3): CadVec2 => {
    const r = subCadVec(p, ref);
    return { x: dotCadVec(r, u), y: dotCadVec(r, v) };
  };

  const poly2D = polyPts.map(to2D);
  const o2 = to2D(lineOrigin);
  const d2: CadVec2 = { x: dotCadVec(lineDir, u), y: dotCadVec(lineDir, v) };
  const dLen = Math.hypot(d2.x, d2.y);
  if (dLen < 1e-6) return [];

  // Intersect ray o2 + t * d2 against every polygon edge
  const hits: number[] = [];
  for (let i = 0; i < poly2D.length; i++) {
    const a = poly2D[i];
    const b = poly2D[(i + 1) % poly2D.length];
    const e = { x: b.x - a.x, y: b.y - a.y };
    const denom = d2.x * e.y - d2.y * e.x;
    const diff = { x: a.x - o2.x, y: a.y - o2.y };

    if (Math.abs(denom) < 1e-6) {
      // Edge parallel to line — check if collinear!
      const perp = Math.abs(diff.x * d2.y - diff.y * d2.x) / dLen;
      if (perp < 0.05) {
        const ta = (diff.x * d2.x + diff.y * d2.y) / (dLen * dLen);
        const tb = ((b.x - o2.x) * d2.x + (b.y - o2.y) * d2.y) / (dLen * dLen);
        hits.push(ta, tb);
      }
      continue;
    }

    const t = (diff.x * e.y - diff.y * e.x) / denom;
    const s = (diff.x * d2.y - diff.y * d2.x) / denom;
    if (s >= -1e-4 && s <= 1 + 1e-4) {
      hits.push(t);
    }
  }

  if (hits.length < 2) return [];
  hits.sort((x, y) => x - y);

  // Deduplicate very close hit parameters
  const uniq: number[] = [];
  for (const h of hits) {
    if (uniq.length === 0 || Math.abs(h - uniq[uniq.length - 1]) > 1e-4) {
      uniq.push(h);
    }
  }
  if (uniq.length < 2) return [];

  // Build midpoint-tested intervals so collinear edge grazes & non-convex faces work accurately
  const isInsideOrOnEdge = (pt: CadVec2): boolean => {
    // Edge check first
    for (let i = 0; i < poly2D.length; i++) {
      const a = poly2D[i];
      const b = poly2D[(i + 1) % poly2D.length];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const lenSq = ex * ex + ey * ey;
      if (lenSq < 1e-8) continue;
      const proj = ((pt.x - a.x) * ex + (pt.y - a.y) * ey) / lenSq;
      if (proj >= -1e-3 && proj <= 1 + 1e-3) {
        const px = a.x + proj * ex;
        const py = a.y + proj * ey;
        if (Math.hypot(pt.x - px, pt.y - py) < 0.08) return true;
      }
    }
    // Ray casting even-odd
    let inside = false;
    for (let i = 0, j = poly2D.length - 1; i < poly2D.length; j = i++) {
      const xi = poly2D[i].x,
        yi = poly2D[i].y;
      const xj = poly2D[j].x,
        yj = poly2D[j].y;
      const intersect =
        yi > pt.y !== yj > pt.y &&
        pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  };

  const intervals: Array<[number, number]> = [];
  for (let i = 0; i < uniq.length - 1; i++) {
    const t0 = uniq[i];
    const t1 = uniq[i + 1];
    if (t1 - t0 < 1e-3) continue;
    const tMid = (t0 + t1) * 0.5;
    const pMid = { x: o2.x + d2.x * tMid, y: o2.y + d2.y * tMid };
    if (isInsideOrOnEdge(pMid)) {
      if (
        intervals.length > 0 &&
        Math.abs(intervals[intervals.length - 1][1] - t0) < 1e-3
      ) {
        intervals[intervals.length - 1][1] = t1;
      } else {
        intervals.push([t0, t1]);
      }
    }
  }
  return intervals;
}

function computeFaceIntersectionSegments(
  fa: WorldPolyFace,
  fb: WorldPolyFace
): Array<{ p1: CadVec3; p2: CadVec3 }> {
  if (!aabbsOverlap(fa.aabb, fb.aabb, 0.25)) return [];
  const n1 = normalizeCadVec(fa.normal);
  const n2 = normalizeCadVec(fb.normal);
  const d1 = -dotCadVec(n1, fa.points[0]);
  const d2 = -dotCadVec(n2, fb.points[0]);

  const dirRaw = crossCadVec(n1, n2);
  const dirLen = Math.hypot(dirRaw.x, dirRaw.y, dirRaw.z);

  if (dirLen < 1e-3) {
    // Parallel / Coplanar faces: check distance between planes
    const planeDist = Math.abs(dotCadVec(n1, fb.points[0]) + d1);
    if (planeDist > 0.3) return [];
    // Coplanar! Clip each boundary edge of fb against fa (gives exact cut lines across fa!)
    const segs: Array<{ p1: CadVec3; p2: CadVec3 }> = [];
    for (let i = 0; i < fb.points.length; i++) {
      const a = fb.points[i];
      const b = fb.points[(i + 1) % fb.points.length];
      const edgeVec = subCadVec(b, a);
      const len = Math.hypot(edgeVec.x, edgeVec.y, edgeVec.z);
      if (len < 0.2) continue;
      const edgeDir = { x: edgeVec.x / len, y: edgeVec.y / len, z: edgeVec.z / len };
      const intervals = clipLineAgainstPlanarPolygon(a, edgeDir, fa.points, n1);
      for (const [t0, t1] of intervals) {
        const s = Math.max(0, t0);
        const e = Math.min(len, t1);
        if (e - s > 0.4) {
          segs.push({
            p1: addCadVec(a, { x: edgeDir.x * s, y: edgeDir.y * s, z: edgeDir.z * s }),
            p2: addCadVec(a, { x: edgeDir.x * e, y: edgeDir.y * e, z: edgeDir.z * e }),
          });
        }
      }
    }
    return segs;
  }

  const lineDir = {
    x: dirRaw.x / dirLen,
    y: dirRaw.y / dirLen,
    z: dirRaw.z / dirLen,
  };
  // Point on intersection line: p0 = (cross(d2*n1 - d1*n2, dirRaw)) / dirLen^2
  const n12 = {
    x: d2 * n1.x - d1 * n2.x,
    y: d2 * n1.y - d1 * n2.y,
    z: d2 * n1.z - d1 * n2.z,
  };
  const pCross = crossCadVec(n12, dirRaw);
  const invSq = 1 / (dirLen * dirLen);
  const lineOrigin: CadVec3 = {
    x: pCross.x * invSq,
    y: pCross.y * invSq,
    z: pCross.z * invSq,
  };

  const intA = clipLineAgainstPlanarPolygon(lineOrigin, lineDir, fa.points, n1);
  if (intA.length === 0) return [];
  const intB = clipLineAgainstPlanarPolygon(lineOrigin, lineDir, fb.points, n2);
  if (intB.length === 0) return [];

  const segs: Array<{ p1: CadVec3; p2: CadVec3 }> = [];
  for (const [a0, a1] of intA) {
    for (const [b0, b1] of intB) {
      const s = Math.max(a0, b0);
      const e = Math.min(a1, b1);
      if (e - s > 0.4) {
        segs.push({
          p1: addCadVec(lineOrigin, {
            x: lineDir.x * s,
            y: lineDir.y * s,
            z: lineDir.z * s,
          }),
          p2: addCadVec(lineOrigin, {
            x: lineDir.x * e,
            y: lineDir.y * e,
            z: lineDir.z * e,
          }),
        });
      }
    }
  }
  return segs;
}

/**
 * Intersects the selected solid, component instance, or face with all other overlapping geometry in `doc`.
 * Emits crisp 3D intersection SketchLines, closed cut faces, AND intersects crossing cylindrical bores
 * along exact 3D saddle curves (producing selectable inner sleeve remnants that can be deleted with Del/Erase).
 */
function splitPlanarPolyByPlane3D(
  poly: CadVec3[],
  fNormal: CadVec3,
  planePtLocal: CadVec3,
  planeNormLocal: CadVec3
): {
  posPolys: CadVec3[][];
  negPolys: CadVec3[][];
  cutSegments: Array<{ a: CadVec3; b: CadVec3 }>;
  crossingPts: CadVec3[];
  isCoplanar: boolean;
} {
  const n = normalizeCadVec(planeNormLocal);
  const fn = normalizeCadVec(fNormal);
  const EPS = 0.025;
  const CLEAN_EPS = 0.015;

  const signedDist = (p: CadVec3): number =>
    (p.x - planePtLocal.x) * n.x +
    (p.y - planePtLocal.y) * n.y +
    (p.z - planePtLocal.z) * n.z;

  const cleanPoly = (pts: CadVec3[]): CadVec3[] => {
    const out: CadVec3[] = [];
    for (const p of pts) {
      const prev = out[out.length - 1];
      if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) > CLEAN_EPS) {
        out.push(p);
      }
    }
    if (out.length >= 2) {
      const first = out[0];
      const last = out[out.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z) <= CLEAN_EPS) {
        out.pop();
      }
    }
    return out;
  };

  let minD = Infinity;
  let maxD = -Infinity;
  for (const p of poly) {
    const d = signedDist(p);
    if (d < minD) minD = d;
    if (d > maxD) maxD = d;
  }

  if (maxD <= EPS && minD >= -EPS) {
    // Coplanar with cutting plane: assign once by outward normal, no cap segment emitted
    const assignPos = dotCadVec(fn, n) < 0;
    const cleaned = cleanPoly(poly);
    return {
      posPolys: assignPos && cleaned.length >= 3 ? [cleaned] : [],
      negPolys: !assignPos && cleaned.length >= 3 ? [cleaned] : [],
      cutSegments: [],
      crossingPts: [],
      isCoplanar: true,
    };
  }
  if (minD >= -EPS) {
    const cleaned = cleanPoly(poly);
    return {
      posPolys: cleaned.length >= 3 ? [cleaned] : [],
      negPolys: [],
      cutSegments: [],
      crossingPts: [],
      isCoplanar: false,
    };
  }
  if (maxD <= EPS) {
    const cleaned = cleanPoly(poly);
    return {
      posPolys: [],
      negPolys: cleaned.length >= 3 ? [cleaned] : [],
      cutSegments: [],
      crossingPts: [],
      isCoplanar: false,
    };
  }

  let signCrossings = 0;
  const posPts: CadVec3[] = [];
  const negPts: CadVec3[] = [];
  const planeHitsOnFace: CadVec3[] = [];
  const crossingPts: CadVec3[] = [];

  for (let i = 0; i < poly.length; i++) {
    const A = poly[i];
    const B = poly[(i + 1) % poly.length];
    const dA = signedDist(A);
    const dB = signedDist(B);

    if (dA >= -EPS) posPts.push(A);
    if (dA <= EPS) negPts.push(A);

    if ((dA > EPS && dB < -EPS) || (dA < -EPS && dB > EPS)) {
      signCrossings++;
      const t = dA / (dA - dB);
      const hit: CadVec3 = {
        x: A.x + (B.x - A.x) * t,
        y: A.y + (B.y - A.y) * t,
        z: A.z + (B.z - A.z) * t,
      };
      posPts.push(hit);
      negPts.push(hit);
      planeHitsOnFace.push(hit);
      crossingPts.push(hit);
    } else if (Math.abs(dA) <= EPS) {
      planeHitsOnFace.push(A);
      crossingPts.push(A);
    }
  }

  if (signCrossings <= 2) {
    const cp = cleanPoly(posPts);
    const cn = cleanPoly(negPts);
    const cutSegments: Array<{ a: CadVec3; b: CadVec3 }> = [];
    const uniqueHits = cleanPoly(planeHitsOnFace);
    if (uniqueHits.length >= 2 && cp.length >= 3 && cn.length >= 3) {
      let bestPair: [CadVec3, CadVec3] | null = null;
      let bestDist = 0;
      for (let i = 0; i < uniqueHits.length; i++) {
        for (let j = i + 1; j < uniqueHits.length; j++) {
          const d = Math.hypot(
            uniqueHits[j].x - uniqueHits[i].x,
            uniqueHits[j].y - uniqueHits[i].y,
            uniqueHits[j].z - uniqueHits[i].z
          );
          if (d > bestDist) {
            bestDist = d;
            bestPair = [uniqueHits[i], uniqueHits[j]];
          }
        }
      }
      if (bestPair && bestDist > 0.02) {
        cutSegments.push({ a: bestPair[0], b: bestPair[1] });
      }
    }
    return {
      posPolys: cp.length >= 3 ? [cp] : [],
      negPolys: cn.length >= 3 ? [cn] : [],
      cutSegments,
      crossingPts,
      isCoplanar: false,
    };
  }

  // General concave face path (signCrossings > 2): clip line and stitch + / - arcs via cut bridges
  const dirRaw = crossCadVec(fn, n);
  const dirLen = Math.hypot(dirRaw.x, dirRaw.y, dirRaw.z);
  if (dirLen < 1e-5) {
    return { posPolys: [], negPolys: [], cutSegments: [], crossingPts, isCoplanar: false };
  }
  const lineDir = { x: dirRaw.x / dirLen, y: dirRaw.y / dirLen, z: dirRaw.z / dirLen };
  const lineOrigin = planeHitsOnFace[0] ?? crossingPts[0] ?? poly[0];
  const intervals = clipLineAgainstPlanarPolygon(lineOrigin, lineDir, poly, fn);
  if (intervals.length === 0) {
    const cp = cleanPoly(posPts);
    const cn = cleanPoly(negPts);
    return {
      posPolys: cp.length >= 3 ? [cp] : [],
      negPolys: cn.length >= 3 ? [cn] : [],
      cutSegments: [],
      crossingPts,
      isCoplanar: false,
    };
  }

  type ExpNode = { pt: CadVec3; d: number; onPlane: boolean; partner?: number };
  const rawExp: ExpNode[] = [];
  for (let i = 0; i < poly.length; i++) {
    const A = poly[i];
    const B = poly[(i + 1) % poly.length];
    const dA = signedDist(A);
    const dB = signedDist(B);
    rawExp.push({ pt: A, d: dA, onPlane: Math.abs(dA) <= EPS });
    if ((dA > EPS && dB < -EPS) || (dA < -EPS && dB > EPS)) {
      const t = dA / (dA - dB);
      rawExp.push({
        pt: {
          x: A.x + (B.x - A.x) * t,
          y: A.y + (B.y - A.y) * t,
          z: A.z + (B.z - A.z) * t,
        },
        d: 0,
        onPlane: true,
      });
    }
  }
  const exp: ExpNode[] = [];
  for (const node of rawExp) {
    const prev = exp[exp.length - 1];
    if (prev && Math.hypot(node.pt.x - prev.pt.x, node.pt.y - prev.pt.y, node.pt.z - prev.pt.z) <= CLEAN_EPS) {
      if (node.onPlane) prev.onPlane = true;
      continue;
    }
    exp.push({ ...node });
  }
  if (exp.length >= 2) {
    const first = exp[0];
    const last = exp[exp.length - 1];
    if (Math.hypot(first.pt.x - last.pt.x, first.pt.y - last.pt.y, first.pt.z - last.pt.z) <= CLEAN_EPS) {
      if (last.onPlane) first.onPlane = true;
      exp.pop();
    }
  }

  const cutSegments: Array<{ a: CadVec3; b: CadVec3 }> = [];
  const usedNodes = new Set<number>();
  const findClosestExpNode = (targetPt: CadVec3): number => {
    let bestIdx = -1;
    let bestD = 0.8;
    for (let i = 0; i < exp.length; i++) {
      if (usedNodes.has(i) || !exp[i].onPlane) continue;
      const d = Math.hypot(exp[i].pt.x - targetPt.x, exp[i].pt.y - targetPt.y, exp[i].pt.z - targetPt.z);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) {
      for (let i = 0; i < exp.length; i++) {
        if (usedNodes.has(i)) continue;
        const d = Math.hypot(exp[i].pt.x - targetPt.x, exp[i].pt.y - targetPt.y, exp[i].pt.z - targetPt.z);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
    }
    return bestIdx;
  };

  for (const [t0, t1] of intervals) {
    if (t1 - t0 <= 0.02) continue;
    const pA = addCadVec(lineOrigin, { x: lineDir.x * t0, y: lineDir.y * t0, z: lineDir.z * t0 });
    const pB = addCadVec(lineOrigin, { x: lineDir.x * t1, y: lineDir.y * t1, z: lineDir.z * t1 });
    const iA = findClosestExpNode(pA);
    const iB = findClosestExpNode(pB);
    cutSegments.push({ a: pA, b: pB });
    if (iA >= 0 && iB >= 0 && iA !== iB) {
      usedNodes.add(iA);
      usedNodes.add(iB);
      exp[iA].partner = iB;
      exp[iB].partner = iA;
    }
  }

  const extractSideLoops = (sideSign: 1 | -1): CadVec3[][] => {
    const loops: CadVec3[][] = [];
    const m = exp.length;
    if (m < 3) return loops;
    const edgeOnSide = (idx: number): boolean => {
      const a = exp[idx];
      const b = exp[(idx + 1) % m];
      const midD = (a.d + b.d) * 0.5;
      return midD * sideSign > EPS || (Math.abs(midD) <= EPS && a.d * sideSign >= -EPS && b.d * sideSign >= -EPS);
    };
    const visitedEdge = new Array<boolean>(m).fill(false);

    for (let start = 0; start < m; start++) {
      if (visitedEdge[start] || !edgeOnSide(start)) continue;
      // Prefer starting right after a crossing node if possible
      const pts: CadVec3[] = [];
      let cur = start;
      let guard = 0;
      let closed = false;
      while (guard++ < m + 4) {
        if (visitedEdge[cur]) {
          if (cur === start) closed = true;
          break;
        }
        visitedEdge[cur] = true;
        pts.push(exp[cur].pt);
        const nxt = (cur + 1) % m;
        if (exp[nxt].partner !== undefined && !edgeOnSide(nxt)) {
          pts.push(exp[nxt].pt);
          const jumped = exp[nxt].partner!;
          if (edgeOnSide(jumped)) {
            cur = jumped;
            if (cur === start) {
              closed = true;
              break;
            }
            continue;
          }
          break;
        }
        cur = nxt;
        if (cur === start) {
          closed = true;
          break;
        }
        if (!edgeOnSide(cur)) break;
      }
      if (closed) {
        const cleaned = cleanPoly(pts);
        if (cleaned.length >= 3) loops.push(cleaned);
      }
    }
    return loops;
  };

  return {
    posPolys: extractSideLoops(1),
    negPolys: extractSideLoops(-1),
    cutSegments,
    crossingPts,
    isCoplanar: false,
  };
}

function sliceSolidByPlaneLocal(
  solid: CadSolidBox | CadSolidBRep,
  planePtLocal: CadVec3,
  planeNormLocal: CadVec3,
  offcutId: string
): {
  posBrep: CadSolidBRep;
  negBrep: CadSolidBRep;
  volPos: number;
  volNeg: number;
  centroidPos: CadVec3;
  centroidNeg: CadVec3;
  crossingPtsLocal: CadVec3[];
  offcutId: string;
  origName: string;
} | null {
  const baseBrep = solid.kind === "box" ? boxToBRep(solid) : solid;
  if (baseBrep.vertices.length < 4 || baseBrep.faces.length < 4) return null;

  const n = normalizeCadVec(planeNormLocal);
  const signedDist = (p: CadVec3): number =>
    (p.x - planePtLocal.x) * n.x +
    (p.y - planePtLocal.y) * n.y +
    (p.z - planePtLocal.z) * n.z;

  let minD = Infinity;
  let maxD = -Infinity;
  const crossingPtsLocal: CadVec3[] = [];
  for (const v of baseBrep.vertices) {
    const d = signedDist(v);
    if (d < minD) minD = d;
    if (d > maxD) maxD = d;
  }
  if (maxD <= 0.6 || minD >= -0.6) return null;

  const posFacePolys: Array<{ pts: CadVec3[]; normal: CadVec3; face: CadBRepFace }> = [];
  const negFacePolys: Array<{ pts: CadVec3[]; normal: CadVec3; face: CadBRepFace }> = [];
  const cutSegments: Array<{ a: CadVec3; b: CadVec3 }> = [];

  for (const f of baseBrep.faces) {
    const poly = f.vertexIndices.map((idx) => baseBrep.vertices[idx]).filter(Boolean);
    if (poly.length < 3) continue;

    const fn = normalizeCadVec(f.normal);
    const split = splitPlanarPolyByPlane3D(poly, fn, planePtLocal, n);
    for (const cp of split.posPolys) {
      if (cp.length >= 3) posFacePolys.push({ pts: cp, normal: fn, face: f });
    }
    for (const cn of split.negPolys) {
      if (cn.length >= 3) negFacePolys.push({ pts: cn, normal: fn, face: f });
    }
    for (const seg of split.cutSegments) {
      cutSegments.push(seg);
    }
    for (const cpPt of split.crossingPts) {
      crossingPtsLocal.push(cpPt);
    }
  }

  if (posFacePolys.length < 3 || negFacePolys.length < 3 || cutSegments.length < 3) {
    return null;
  }

  // Chain cutSegments into closed cap loop(s) using nearest-endpoint tolerance (supports micro bevels & multi-island cuts)
  const capLoops: CadVec3[][] = [];
  const usedSeg = new Array(cutSegments.length).fill(false);
  const dist3 = (a: CadVec3, b: CadVec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const cleanCapLoop = (pts: CadVec3[]): CadVec3[] => {
    const out: CadVec3[] = [];
    for (const p of pts) {
      const prev = out[out.length - 1];
      if (!prev || dist3(p, prev) > 0.02) out.push(p);
    }
    if (out.length >= 2 && dist3(out[0], out[out.length - 1]) <= 0.02) {
      out.pop();
    }
    return out;
  };

  for (let i = 0; i < cutSegments.length; i++) {
    if (usedSeg[i]) continue;
    usedSeg[i] = true;
    const loop: CadVec3[] = [cutSegments[i].a, cutSegments[i].b];
    let guard = 0;
    let isClosed = false;
    while (guard++ < cutSegments.length + 2) {
      const tail = loop[loop.length - 1];
      const closeDist = dist3(tail, loop[0]);
      if (loop.length >= 3 && closeDist <= 0.15) {
        loop.pop();
        isClosed = true;
        break;
      }
      let bestIdx = -1;
      let bestDist = 0.85;
      let bestPt: CadVec3 | null = null;
      for (let j = 0; j < cutSegments.length; j++) {
        if (usedSeg[j]) continue;
        const da = dist3(tail, cutSegments[j].a);
        if (da < bestDist) {
          bestDist = da;
          bestIdx = j;
          bestPt = cutSegments[j].b;
        }
        const db = dist3(tail, cutSegments[j].b);
        if (db < bestDist) {
          bestDist = db;
          bestIdx = j;
          bestPt = cutSegments[j].a;
        }
      }
      if (bestIdx < 0 || !bestPt) {
        if (loop.length >= 3 && closeDist <= 0.85) {
          loop.pop();
          isClosed = true;
        }
        break;
      }
      if (loop.length >= 3 && closeDist <= bestDist && closeDist <= 0.85) {
        loop.pop();
        isClosed = true;
        break;
      }
      usedSeg[bestIdx] = true;
      loop.push(bestPt);
    }
    const cleaned = cleanCapLoop(loop);
    if (isClosed && cleaned.length >= 3) {
      capLoops.push(cleaned);
    }
  }

  if (capLoops.length === 0) return null;

  const buildBrepFromFacePolys = (
    polys: Array<{
      pts: CadVec3[];
      normal: CadVec3;
      surfaceGroupId?: string;
      surfaceKind?: CadBRepFace["surfaceKind"];
      faceIdPrefix: string;
      origFaceId?: string;
    }>,
    caps: CadVec3[][],
    capTargetNormal: CadVec3,
    newId: string,
    newName: string
  ): CadSolidBRep => {
    const vertices: CadVec3[] = [];
    const vertMap = new Map<string, number>();
    const addVert = (p: CadVec3): number => {
      const k = `${Math.round(p.x * 50)}_${Math.round(p.y * 50)}_${Math.round(p.z * 50)}`;
      const ex = vertMap.get(k);
      if (ex !== undefined) return ex;
      const idx = vertices.length;
      vertices.push({ x: p.x, y: p.y, z: p.z });
      vertMap.set(k, idx);
      return idx;
    };

    const faces: CadBRepFace[] = [];
    const nextFaceMaterials: Record<string, NonNullable<CadSolidBRep["faceMaterials"]>[string]> | undefined =
      baseBrep.faceMaterials ? {} : undefined;

    let fSeq = 0;
    for (const fp of polys) {
      const idxs: number[] = [];
      for (const p of fp.pts) {
        const vi = addVert(p);
        if (idxs.length === 0 || idxs[idxs.length - 1] !== vi) idxs.push(vi);
      }
      if (idxs.length >= 2 && idxs[0] === idxs[idxs.length - 1]) idxs.pop();
      if (idxs.length < 3) continue;
      const newFid = `${fp.faceIdPrefix}-${fSeq++}`;
      faces.push({
        id: newFid,
        vertexIndices: idxs,
        normal: fp.normal,
        surfaceGroupId: fp.surfaceGroupId,
        ...(fp.surfaceKind ? { surfaceKind: fp.surfaceKind } : {}),
      });
      if (nextFaceMaterials && fp.origFaceId && baseBrep.faceMaterials?.[fp.origFaceId]) {
        nextFaceMaterials[newFid] = { ...baseBrep.faceMaterials[fp.origFaceId] };
      }
    }

    for (const cLoop of caps) {
      const rawN = computePolygonNormal(cLoop);
      const oriented =
        dotCadVec(rawN, capTargetNormal) >= 0 ? cLoop : [...cLoop].reverse();
      const idxs: number[] = [];
      for (const p of oriented) {
        const vi = addVert(p);
        if (idxs.length === 0 || idxs[idxs.length - 1] !== vi) idxs.push(vi);
      }
      if (idxs.length >= 2 && idxs[0] === idxs[idxs.length - 1]) idxs.pop();
      if (idxs.length < 3) continue;
      faces.push({
        id: `cut-cap-${fSeq++}`,
        vertexIndices: idxs,
        normal: normalizeCadVec(capTargetNormal),
      });
    }

    return {
      id: newId,
      kind: "brep",
      name: newName,
      camKind: baseBrep.camKind,
      vertices,
      faces,
      ...(nextFaceMaterials && Object.keys(nextFaceMaterials).length > 0
        ? { faceMaterials: nextFaceMaterials }
        : {}),
      isHole: baseBrep.isHole,
      includeInCutlist: baseBrep.includeInCutlist,
      materialId: baseBrep.materialId,
      surfaceFinish: baseBrep.surfaceFinish,
      hasCustomMaterial: baseBrep.hasCustomMaterial,
      grainAxis: baseBrep.grainAxis,
      componentDefId: baseBrep.componentDefId,
    };
  };

  const bboxVol = (brep: CadSolidBRep): number => {
    const b = getSolidLocalBounds(brep);
    return (b.maxX - b.minX) * (b.maxY - b.minY) * (b.maxZ - b.minZ);
  };

  const posBrep = buildBrepFromFacePolys(
    posFacePolys.map((fp, idx) => ({
      pts: fp.pts,
      normal: fp.normal,
      surfaceGroupId: fp.face.surfaceGroupId,
      surfaceKind: fp.face.surfaceKind,
      faceIdPrefix: fp.face.id || `pos-${idx}`,
      origFaceId: fp.face.id,
    })),
    capLoops,
    { x: -n.x, y: -n.y, z: -n.z },
    solid.id,
    solid.name
  );
  const negBrep = buildBrepFromFacePolys(
    negFacePolys.map((fp, idx) => ({
      pts: fp.pts,
      normal: fp.normal,
      surfaceGroupId: fp.face.surfaceGroupId,
      surfaceKind: fp.face.surfaceKind,
      faceIdPrefix: fp.face.id || `neg-${idx}`,
      origFaceId: fp.face.id,
    })),
    capLoops,
    n,
    solid.id,
    solid.name
  );

  if (posBrep.faces.length < 4 || negBrep.faces.length < 4) return null;
  const volPos = bboxVol(posBrep);
  const volNeg = bboxVol(negBrep);
  if (volPos < 10 || volNeg < 10) return null;

  const avgVert = (pts: CadVec3[]): CadVec3 => {
    if (pts.length === 0) return { x: 0, y: 0, z: 0 };
    let sx = 0, sy = 0, sz = 0;
    for (const p of pts) { sx += p.x; sy += p.y; sz += p.z; }
    return { x: sx / pts.length, y: sy / pts.length, z: sz / pts.length };
  };

  return {
    posBrep,
    negBrep,
    volPos,
    volNeg,
    centroidPos: avgVert(posBrep.vertices),
    centroidNeg: avgVert(negBrep.vertices),
    crossingPtsLocal,
    offcutId,
    origName: solid.name,
  };
}

/**
 * Intersects the selected solid, component instance, or face (or multi-selection of target + cutter face/component)
 * with overlapping geometry in `doc`. Slices/splits solid faces cleanly for angled cuts ("Schrägschnitt") across
 * single or multiple copied component instances, emits crisp 3D SketchLines & closed cut faces, and clips crossing bores.
 */
export function intersectSelectionWithModel(
  selection: CadSelection,
  doc: CadProjectDoc,
  editingCompInfo: { defId: string; offset: CadVec3; axes?: CadComponentAxes } | null,
  multiSelections?: CadSelection[]
): {
  newLines: CadSketchLine[];
  newFaces: CadSketchFace[];
  cutSegmentCount: number;
  boreClips: Array<{ cylinderId: string; clippedByHoleIds: string[] }>;
  remnantSolids: CadSolidBRep[];
  nextSolids?: CadSolid[];
  nextDefs?: CadProjectDoc["componentDefs"];
  nextInstances?: CadProjectDoc["componentInstances"];
  nextLines?: CadSketchLine[];
  nextFaces?: CadSketchFace[];
  nextRects?: CadSketchRect[];
  nextCircles?: CadSketchCircle[];
  nextArcs?: CadSketchArc[];
  nextDimensions?: CadTapeDimension[];
  offcutSolidIds?: string[];
  offcutSelections?: CadSelection[];
  slicedCount?: number;
} {
  if (!selection && (!multiSelections || multiSelections.length === 0)) {
    return {
      newLines: [],
      newFaces: [],
      cutSegmentCount: 0,
      boreClips: [],
      remnantSolids: [],
    };
  }

  const allSelItems = [
    ...(selection ? [selection] : []),
    ...(multiSelections ?? []),
  ].filter((x): x is NonNullable<CadSelection> => Boolean(x));

  let workingDoc = doc;

  // Collect all placed world solids excluding temporary intersection remnants
  const buildWorldSolids = (curDoc: CadProjectDoc) => {
    const out: Array<{
      key: string;
      solid: CadSolid;
      solidIndexInDef: number;
      offset: CadVec3;
      axes?: CadComponentAxes;
      instanceId?: string;
    }> = [];
    const defCounterMap = new Map<string, number>();
    for (const s of curDoc.solids) {
      if (s.kind === "brep" && s.isIntersectionRemnant) continue;
      if (!s.componentDefId) {
        out.push({
          key: `solid:${s.id}`,
          solid: s,
          solidIndexInDef: 0,
          offset: { x: 0, y: 0, z: 0 },
        });
      } else {
        const idxInDef = defCounterMap.get(s.componentDefId) ?? 0;
        defCounterMap.set(s.componentDefId, idxInDef + 1);
        const insts = curDoc.componentInstances.filter(
          (i) => !i.hidden && i.definitionId === s.componentDefId
        );
        if (insts.length === 0) {
          out.push({
            key: `solid:${s.id}`,
            solid: s,
            solidIndexInDef: idxInDef,
            offset: { x: 0, y: 0, z: 0 },
          });
        } else {
          for (const inst of insts) {
            out.push({
              key: `inst:${inst.id}:solid:${s.id}`,
              solid: s,
              solidIndexInDef: idxInDef,
              offset: inst.offset,
              axes: normalizeComponentAxes(inst.axes),
              instanceId: inst.id,
            });
          }
        }
      }
    }
    return out;
  };

  let worldSolids = buildWorldSolids(workingDoc);

  const selectedInstanceIds = new Set<string>(
    allSelItems
      .filter((x): x is Extract<CadSelection, { type: "instance" }> => x.type === "instance")
      .map((x) => x.id)
  );
  const selectedSolidIds = new Set<string>(
    allSelItems
      .filter(
        (x): x is Extract<CadSelection, { type: "solid" | "solid_face" | "solid_edge" }> =>
          x.type === "solid" || x.type === "solid_face" || x.type === "solid_edge"
      )
      .map((x) => (x.type === "solid" ? x.id : x.solidId))
  );
  const selectedSketchFaceIds = new Set<string>(
    allSelItems
      .filter((x): x is Extract<CadSelection, { type: "sketch_face" }> => x.type === "sketch_face")
      .map((x) => x.id)
  );
  const selectedSketchRectIds = new Set<string>(
    allSelItems
      .filter((x): x is Extract<CadSelection, { type: "sketch_rect" }> => x.type === "sketch_rect")
      .map((x) => x.id)
  );
  const selectedSolidFaces = allSelItems.filter(
    (x): x is Extract<CadSelection, { type: "solid_face" }> => x.type === "solid_face"
  );

  const isTargetWorldSolid = (ws: (typeof worldSolids)[number]): boolean => {
    if (ws.instanceId && selectedInstanceIds.has(ws.instanceId)) return true;
    if (selectedSolidIds.has(ws.solid.id)) {
      if (!ws.instanceId || !editingCompInfo || ws.solid.componentDefId === editingCompInfo.defId) {
        return true;
      }
      return true;
    }
    return false;
  };

  // ---- 1. Intersecting Cylindrical Bores (e.g. X bore meeting Y bore) ----
  const boreClipsMap = new Map<string, Set<string>>();
  const ensureClipSet = (cyl: CadSolidCylinder): Set<string> => {
    let set = boreClipsMap.get(cyl.id);
    if (!set) {
      set = new Set(cyl.clippedByHoleIds ?? []);
      boreClipsMap.set(cyl.id, set);
    }
    return set;
  };

  const holeCylWorlds = worldSolids.filter(
    (ws): ws is typeof ws & { solid: CadSolidCylinder } =>
      ws.solid.kind === "cylinder" && ws.solid.isHole
  );

  const selectedWorldSolids = worldSolids.filter(isTargetWorldSolid);
  const selectedHoleIds = new Set<string>();
  for (const tws of selectedWorldSolids) {
    if (tws.solid.kind === "cylinder" && tws.solid.isHole) {
      selectedHoleIds.add(tws.solid.id);
    } else {
      const tb = getSolidLocalBounds(tws.solid);
      for (const hws of holeCylWorlds) {
        if (hws.solid.componentDefId !== tws.solid.componentDefId) continue;
        const hb = getSolidLocalBounds(hws.solid);
        const overlaps =
          hb.maxX >= tb.minX - 2 &&
          hb.minX <= tb.maxX + 2 &&
          hb.maxY >= tb.minY - 2 &&
          hb.minY <= tb.maxY + 2 &&
          hb.maxZ >= tb.minZ - 2 &&
          hb.minZ <= tb.maxZ + 2;
        if (overlaps) selectedHoleIds.add(hws.solid.id);
      }
    }
  }

  let newBoreClipLinks = 0;
  for (let i = 0; i < holeCylWorlds.length; i++) {
    const a = holeCylWorlds[i];
    if (!selectedHoleIds.has(a.solid.id)) continue;
    for (let j = 0; j < holeCylWorlds.length; j++) {
      const b = holeCylWorlds[j];
      if (a.solid.id === b.solid.id) continue;
      if (
        a.solid.componentDefId &&
        b.solid.componentDefId &&
        a.solid.componentDefId === b.solid.componentDefId &&
        a.instanceId !== b.instanceId
      ) {
        continue;
      }
      if (doHoleCylindersIntersect(a.solid, a.offset, b.solid, b.offset)) {
        const setA = ensureClipSet(a.solid);
        const setB = ensureClipSet(b.solid);
        if (!setA.has(b.solid.id)) {
          setA.add(b.solid.id);
          newBoreClipLinks++;
        }
        if (!setB.has(a.solid.id)) {
          setB.add(a.solid.id);
          newBoreClipLinks++;
        }
      }
    }
  }

  const stamp = Date.now();
  const boreClips: Array<{ cylinderId: string; clippedByHoleIds: string[] }> = [];
  const remnantSolids: CadSolidBRep[] = [];
  let boreSeamSegCount = 0;

  const reprCylById = new Map<
    string,
    { solid: CadSolidCylinder; offset: CadVec3 }
  >();
  for (const hws of holeCylWorlds) {
    const existing = reprCylById.get(hws.solid.id);
    if (
      !existing ||
      (editingCompInfo && hws.solid.componentDefId === editingCompInfo.defId)
    ) {
      reprCylById.set(hws.solid.id, { solid: hws.solid, offset: hws.offset });
    }
  }

  let remIdx = 0;
  for (const [cylId, blockerIdSet] of boreClipsMap.entries()) {
    const repr = reprCylById.get(cylId);
    if (!repr) continue;
    const origSet = new Set(repr.solid.clippedByHoleIds ?? []);
    const addedAny = Array.from(blockerIdSet).some((id) => !origSet.has(id));
    const blockerList = Array.from(blockerIdSet);
    if (addedAny) {
      boreClips.push({ cylinderId: cylId, clippedByHoleIds: blockerList });
    }

    const alreadyHasRemnant = workingDoc.solids.some(
      (s) => s.kind === "brep" && s.isIntersectionRemnant && s.sourceCylinderId === cylId
    );
    if (!alreadyHasRemnant) {
      const hostBodies = workingDoc.solids.filter(
        (hs): hs is CadSolidBox | CadSolidBRep =>
          !hs.isHole &&
          hs.componentDefId === repr.solid.componentDefId &&
          (hs.kind === "box" || hs.kind === "brep")
      );
      const blockingHoles: Array<{ hole: CadSolidCylinder; offset: CadVec3 }> = [];
      for (const bid of blockerList) {
        const bRepr = reprCylById.get(bid);
        if (bRepr) {
          blockingHoles.push({ hole: bRepr.solid, offset: bRepr.offset });
        }
      }
      if (blockingHoles.length > 0) {
        const clipRes = clipCylinderAgainstHoleCylinders(
          repr.solid,
          repr.offset,
          hostBodies,
          blockingHoles,
          48,
          28
        );
        boreSeamSegCount += clipRes.seamPositions.length / 6;
        if (clipRes.innerPositions.length >= 9) {
          const remnant = buildRemnantBRepFromWorldTriangles(
            `cut-remnant-${stamp}-${remIdx++}`,
            `Schnitt-Hülle (${repr.solid.name})`,
            clipRes.innerPositions,
            repr.offset,
            repr.solid
          );
          if (remnant) remnantSolids.push(remnant);
        }
      }
    }
  }

  // ---- 2. Identify Target Bodies vs Cutter Faces (handles Single & Multi-Selection, Rects, Rotated Face Components) ----
  const isSliceablePrimary = (s: CadSolid): boolean =>
    !s.isHole &&
    !s.hidden &&
    (s.kind === "box" || s.kind === "brep" || s.kind === "extruded_shape");

  const defHasPrimarySolid = new Set<string>();
  for (const s of workingDoc.solids) {
    if (s.componentDefId && isSliceablePrimary(s)) {
      defHasPrimarySolid.add(s.componentDefId);
    }
  }
  const selectedBodyInstIds = new Set<string>();
  const cutterOnlyInstIds = new Set<string>();
  for (const instId of selectedInstanceIds) {
    const inst = workingDoc.componentInstances.find((i) => !i.hidden && i.id === instId);
    if (!inst) continue;
    if (defHasPrimarySolid.has(inst.definitionId)) {
      selectedBodyInstIds.add(instId);
    } else {
      cutterOnlyInstIds.add(instId);
    }
  }

  const hasSelectedBodies =
    selectedBodyInstIds.size > 0 ||
    allSelItems.some((s) => s.type === "solid" || s.type === "solid_edge");
  const hasExplicitFaceOrRectSelection =
    selectedSketchFaceIds.size > 0 ||
    selectedSketchRectIds.size > 0 ||
    cutterOnlyInstIds.size > 0;
  const hasSelectedCutFaces =
    hasExplicitFaceOrRectSelection || selectedSolidFaces.length > 0;

  // Map a sketch_face to world polygon respecting component instance transform
  const getSketchFaceWorldPolys = (
    sf: CadSketchFace,
    curDoc: CadProjectDoc
  ): Array<{ poly: WorldPolyFace; compInst?: CadComponentInstance }> => {
    if (sf.boundaryPoints.length < 3) return [];
    if (!sf.componentDefId) {
      return [
        {
          poly: {
            solidId: sf.id,
            faceId: sf.id,
            normal: sf.planeNormal,
            points: sf.boundaryPoints,
            aabb: makeAabb(sf.boundaryPoints),
          },
        },
      ];
    }
    const insts = curDoc.componentInstances.filter(
      (i) => !i.hidden && i.definitionId === sf.componentDefId
    );
    if (insts.length === 0) {
      return [
        {
          poly: {
            solidId: sf.id,
            faceId: sf.id,
            normal: sf.planeNormal,
            points: sf.boundaryPoints,
            aabb: makeAabb(sf.boundaryPoints),
          },
        },
      ];
    }
    const picked =
      editingCompInfo && editingCompInfo.defId === sf.componentDefId
        ? insts.filter(
            (i) =>
              Math.abs(i.offset.x - editingCompInfo.offset.x) < 1e-3 &&
              Math.abs(i.offset.y - editingCompInfo.offset.y) < 1e-3 &&
              Math.abs(i.offset.z - editingCompInfo.offset.z) < 1e-3
          )
        : insts;
    const useInsts = picked.length > 0 ? picked : insts;
    return useInsts.map((inst) => {
      const axes = normalizeComponentAxes(inst.axes);
      const pts = sf.boundaryPoints.map((p) => compLocalToWorld(p, inst.offset, axes));
      return {
        poly: {
          solidId: sf.id,
          faceId: sf.id,
          normal: normalizeCadVec(compDirToWorld(sf.planeNormal, axes)),
          points: pts,
          aabb: makeAabb(pts),
        },
        compInst: inst,
      };
    });
  };

  // Map a sketch_rect to world polygon respecting component instance transform
  const getSketchRectWorldPolys = (
    r: CadSketchRect,
    curDoc: CadProjectDoc
  ): Array<{ poly: WorldPolyFace; compInst?: CadComponentInstance }> => {
    const n = normalizeCadVec(r.normal ?? { x: 0, y: 0, z: 1 });
    const { u: defU, v: defV } = cadOrthonormalBasis(n);
    const u = r.uAxis ? normalizeCadVec(r.uAxis) : defU;
    const v = r.vAxis ? normalizeCadVec(r.vAxis) : defV;
    const wU = r.widthU ?? r.widthX;
    const hV = r.heightV ?? r.lengthY;
    const p0 = r.origin;
    const p1 = addCadVec(p0, { x: u.x * wU, y: u.y * wU, z: u.z * wU });
    const p2 = addCadVec(p1, { x: v.x * hV, y: v.y * hV, z: v.z * hV });
    const p3 = addCadVec(p0, { x: v.x * hV, y: v.y * hV, z: v.z * hV });
    const localPts = [p0, p1, p2, p3];

    if (!r.componentDefId) {
      return [
        {
          poly: {
            solidId: r.id,
            faceId: r.id,
            normal: n,
            points: localPts,
            aabb: makeAabb(localPts),
          },
        },
      ];
    }
    const insts = curDoc.componentInstances.filter(
      (i) => !i.hidden && i.definitionId === r.componentDefId
    );
    if (insts.length === 0) {
      return [
        {
          poly: {
            solidId: r.id,
            faceId: r.id,
            normal: n,
            points: localPts,
            aabb: makeAabb(localPts),
          },
        },
      ];
    }
    const useInsts =
      editingCompInfo && editingCompInfo.defId === r.componentDefId
        ? insts.filter(
            (i) =>
              Math.abs(i.offset.x - editingCompInfo.offset.x) < 1e-3 &&
              Math.abs(i.offset.y - editingCompInfo.offset.y) < 1e-3 &&
              Math.abs(i.offset.z - editingCompInfo.offset.z) < 1e-3
          )
        : insts;
    const list = useInsts.length > 0 ? useInsts : insts;
    return list.map((inst) => {
      const axes = normalizeComponentAxes(inst.axes);
      const pts = localPts.map((pt) => compLocalToWorld(pt, inst.offset, axes));
      return {
        poly: {
          solidId: r.id,
          faceId: r.id,
          normal: normalizeCadVec(compDirToWorld(n, axes)),
          points: pts,
          aabb: makeAabb(pts),
        },
        compInst: inst,
      };
    });
  };

  type CutterPolyEntry = {
    poly: WorldPolyFace;
    planeKey: string;
    sourceSolidId?: string;
    sourceInstId?: string;
    sourceWorldAabb?: { min: CadVec3; max: CadVec3 };
    isExplicitCutter?: boolean;
  };

  let candidateCutSolids: typeof worldSolids = [];
  const cutterPolys: CutterPolyEntry[] = [];

  const pushExplicitCutFaces = () => {
    for (const sfId of selectedSketchFaceIds) {
      const sf = workingDoc.sketchFaces.find((f) => f.id === sfId && !f.hidden);
      if (!sf) continue;
      for (const wp of getSketchFaceWorldPolys(sf, workingDoc)) {
        cutterPolys.push({
          poly: wp.poly,
          planeKey: `sf:${sf.id}:${wp.compInst?.id ?? "W"}`,
          sourceInstId: wp.compInst?.id,
          isExplicitCutter: true,
        });
      }
    }
    for (const srId of selectedSketchRectIds) {
      const sr = workingDoc.sketchRects.find((r) => r.id === srId && !r.hidden);
      if (!sr) continue;
      for (const wp of getSketchRectWorldPolys(sr, workingDoc)) {
        cutterPolys.push({
          poly: wp.poly,
          planeKey: `sr:${sr.id}:${wp.compInst?.id ?? "W"}`,
          sourceInstId: wp.compInst?.id,
          isExplicitCutter: true,
        });
      }
    }
    for (const cutInstId of cutterOnlyInstIds) {
      const cutInst = workingDoc.componentInstances.find(
        (i) => !i.hidden && i.id === cutInstId
      );
      if (!cutInst) continue;
      const cutAxes = normalizeComponentAxes(cutInst.axes);
      for (const sf of workingDoc.sketchFaces) {
        if (sf.hidden || sf.componentDefId !== cutInst.definitionId || sf.boundaryPoints.length < 3) {
          continue;
        }
        const pts = sf.boundaryPoints.map((p) => compLocalToWorld(p, cutInst.offset, cutAxes));
        cutterPolys.push({
          poly: {
            solidId: sf.id,
            faceId: sf.id,
            normal: normalizeCadVec(compDirToWorld(sf.planeNormal, cutAxes)),
            points: pts,
            aabb: makeAabb(pts),
          },
          planeKey: `sf:${sf.id}:${cutInst.id}`,
          sourceInstId: cutInst.id,
          isExplicitCutter: true,
        });
      }
      for (const sr of workingDoc.sketchRects) {
        if (sr.hidden || sr.componentDefId !== cutInst.definitionId) continue;
        const n = normalizeCadVec(sr.normal ?? { x: 0, y: 0, z: 1 });
        const { u: defU, v: defV } = cadOrthonormalBasis(n);
        const u = sr.uAxis ? normalizeCadVec(sr.uAxis) : defU;
        const v = sr.vAxis ? normalizeCadVec(sr.vAxis) : defV;
        const wU = sr.widthU ?? sr.widthX;
        const hV = sr.heightV ?? sr.lengthY;
        const p0 = sr.origin;
        const p1 = addCadVec(p0, { x: u.x * wU, y: u.y * wU, z: u.z * wU });
        const p2 = addCadVec(p1, { x: v.x * hV, y: v.y * hV, z: v.z * hV });
        const p3 = addCadVec(p0, { x: v.x * hV, y: v.y * hV, z: v.z * hV });
        const pts = [p0, p1, p2, p3].map((pt) => compLocalToWorld(pt, cutInst.offset, cutAxes));
        cutterPolys.push({
          poly: {
            solidId: sr.id,
            faceId: sr.id,
            normal: normalizeCadVec(compDirToWorld(n, cutAxes)),
            points: pts,
            aabb: makeAabb(pts),
          },
          planeKey: `sr:${sr.id}:${cutInst.id}`,
          sourceInstId: cutInst.id,
          isExplicitCutter: true,
        });
      }
    }
    for (const sSel of selectedSolidFaces) {
      const matchWs = worldSolids.filter((ws) => ws.solid.id === sSel.solidId);
      for (const ws of matchWs) {
        const wFaces = extractSolidWorldFaces(ws.solid, ws.offset, ws.axes);
        const sAabb = wFaces.length > 0
          ? wFaces.reduce(
              (acc, f) => ({
                min: {
                  x: Math.min(acc.min.x, f.aabb.minX),
                  y: Math.min(acc.min.y, f.aabb.minY),
                  z: Math.min(acc.min.z, f.aabb.minZ),
                },
                max: {
                  x: Math.max(acc.max.x, f.aabb.maxX),
                  y: Math.max(acc.max.y, f.aabb.maxY),
                  z: Math.max(acc.max.z, f.aabb.maxZ),
                },
              }),
              {
                min: { x: Infinity, y: Infinity, z: Infinity },
                max: { x: -Infinity, y: -Infinity, z: -Infinity },
              }
            )
          : undefined;
        const f = wFaces.find((x) => x.faceId === sSel.faceId);
        if (f) {
          cutterPolys.push({
            poly: f,
            planeKey: `solidf:${ws.solid.id}:${ws.instanceId ?? "W"}:${f.faceId}`,
            sourceSolidId: ws.solid.id,
            sourceInstId: ws.instanceId,
            sourceWorldAabb: sAabb,
            isExplicitCutter: true,
          });
        }
      }
    }
  };

  if (hasSelectedCutFaces && !hasSelectedBodies) {
    // User selected a cutting sketch_face / face-component / sketch_rect / solid_face -> cut ALL overlapping primary solids/components!
    pushExplicitCutFaces();
    candidateCutSolids = worldSolids.filter(
      (ws) =>
        isSliceablePrimary(ws.solid) &&
        (!ws.instanceId || !cutterOnlyInstIds.has(ws.instanceId)) &&
        !cutterPolys.some(
          (cp) =>
            cp.sourceSolidId === ws.solid.id &&
            cp.sourceInstId === ws.instanceId
        )
    );
  } else if (hasSelectedBodies && hasSelectedCutFaces) {
    // User multi-selected BOTH body/component(s) AND cutting face(s)/face-component(s)!
    candidateCutSolids = worldSolids.filter(
      (ws) =>
        isSliceablePrimary(ws.solid) &&
        (ws.instanceId
          ? selectedBodyInstIds.has(ws.instanceId)
          : selectedSolidIds.has(ws.solid.id))
    );
    pushExplicitCutFaces();
  } else if (hasSelectedBodies) {
    // Single/multi component(s) or solid(s) selected -> cutters are all OTHER solids, sketchFaces, & sketchRects!
    candidateCutSolids = worldSolids.filter(
      (ws) =>
        isSliceablePrimary(ws.solid) &&
        (ws.instanceId
          ? selectedBodyInstIds.has(ws.instanceId)
          : selectedSolidIds.has(ws.solid.id))
    );
    for (const sf of workingDoc.sketchFaces) {
      if (sf.hidden || sf.boundaryPoints.length < 3) continue;
      for (const wp of getSketchFaceWorldPolys(sf, workingDoc)) {
        if (wp.compInst && selectedBodyInstIds.has(wp.compInst.id)) continue;
        cutterPolys.push({
          poly: wp.poly,
          planeKey: `sf:${sf.id}:${wp.compInst?.id ?? "W"}`,
          sourceInstId: wp.compInst?.id,
        });
      }
    }
    for (const sr of workingDoc.sketchRects) {
      if (sr.hidden) continue;
      for (const wp of getSketchRectWorldPolys(sr, workingDoc)) {
        if (wp.compInst && selectedBodyInstIds.has(wp.compInst.id)) continue;
        cutterPolys.push({
          poly: wp.poly,
          planeKey: `sr:${sr.id}:${wp.compInst?.id ?? "W"}`,
          sourceInstId: wp.compInst?.id,
        });
      }
    }
    const selectedMultiCount = selectedBodyInstIds.size + selectedSolidIds.size;
    for (const ws of worldSolids) {
      if (ws.solid.isHole || ws.solid.hidden) continue;
      if (selectedMultiCount <= 1 && isTargetWorldSolid(ws)) continue;
      const faces = extractSolidWorldFaces(ws.solid, ws.offset, ws.axes);
      const sAabb = faces.length > 0
        ? faces.reduce(
            (acc, f) => ({
              min: {
                x: Math.min(acc.min.x, f.aabb.minX),
                y: Math.min(acc.min.y, f.aabb.minY),
                z: Math.min(acc.min.z, f.aabb.minZ),
              },
              max: {
                x: Math.max(acc.max.x, f.aabb.maxX),
                y: Math.max(acc.max.y, f.aabb.maxY),
                z: Math.max(acc.max.z, f.aabb.maxZ),
              },
            }),
            {
              min: { x: Infinity, y: Infinity, z: Infinity },
              max: { x: -Infinity, y: -Infinity, z: -Infinity },
            }
          )
        : undefined;
      for (const f of faces) {
        cutterPolys.push({
          poly: f,
          planeKey: `solidf:${ws.solid.id}:${ws.instanceId ?? "W"}:${f.faceId}`,
          sourceSolidId: ws.solid.id,
          sourceInstId: ws.instanceId,
          sourceWorldAabb: sAabb,
        });
      }
    }
  }

  // ---- 3. Separate Shared Component Instances Before Slicing If Subset or Multiple Differing Cuts Hit ----
  if (candidateCutSolids.length > 0 && cutterPolys.length > 0) {
    const preHitInstIds: string[] = [];
    for (const ws of candidateCutSolids) {
      if (!ws.instanceId || preHitInstIds.includes(ws.instanceId)) continue;
      const wFaces = extractSolidWorldFaces(ws.solid, ws.offset, ws.axes);
      const hitsAny = wFaces.some((wf) =>
        cutterPolys.some(
          (cp) =>
            !(cp.sourceSolidId === ws.solid.id && cp.sourceInstId === ws.instanceId) &&
            computeFaceIntersectionSegments(wf, cp.poly).length > 0
        )
      );
      if (hitsAny) preHitInstIds.push(ws.instanceId);
    }

    for (const instId of preHitInstIds) {
      const inst = workingDoc.componentInstances.find((i) => i.id === instId);
      if (!inst) continue;
      const sameDefCount = workingDoc.componentInstances.filter(
        (i) => !i.hidden && i.definitionId === inst.definitionId
      ).length;
      if (
        (sameDefCount > 1 || isComponentAxesMirrored(inst.axes)) &&
        (!editingCompInfo || editingCompInfo.defId !== inst.definitionId)
      ) {
        workingDoc = makeComponentInstancesUnique(workingDoc, [instId]).doc;
      }
    }
    if (preHitInstIds.length > 0) {
      // Refresh worldSolids & candidateCutSolids 1-to-1 by (instanceId, solidIndexInDef)
      worldSolids = buildWorldSolids(workingDoc);
      candidateCutSolids = candidateCutSolids
        .map((oldWs) => {
          if (oldWs.instanceId) {
            return (
              worldSolids.find(
                (nw) =>
                  nw.instanceId === oldWs.instanceId &&
                  nw.solidIndexInDef === oldWs.solidIndexInDef
              ) ??
              worldSolids.find(
                (nw) =>
                  nw.instanceId === oldWs.instanceId &&
                  nw.solid.name === oldWs.solid.name
              ) ??
              oldWs
            );
          }
          return worldSolids.find((nw) => nw.solid.id === oldWs.solid.id) ?? oldWs;
        })
        .filter(Boolean);
    }
  }

  // ---- 4. Execute Full Plane Slices ("Schrägschnitt") + Partial Face Splits + Sketch Cut Edges ----
  let workingDefs = [...workingDoc.componentDefs];
  let workingInsts = [...workingDoc.componentInstances];
  let workingLines = [...workingDoc.sketchLines];
  let workingFaces = [...workingDoc.sketchFaces];
  let workingRects = [...workingDoc.sketchRects];
  let workingCircles = [...workingDoc.sketchCircles];
  let workingArcs = [...workingDoc.sketchArcs];
  let workingSpirals = [...(workingDoc.sketchSpirals ?? [])];
  let workingDims = [...(workingDoc.dimensions ?? [])];

  let splitCreatedComponents = false;
  let splitUpdatedLines = false;
  let splitUpdatedSketchChildren = false;
  let nextSolids = [...workingDoc.solids];
  const offcutSolidIds: string[] = [];
  const offcutSelections: CadSelection[] = [];
  let slicedCount = 0;

  const usedDefIds = new Set(workingDefs.map((d) => d.id));
  const usedDefNames = new Set(workingDefs.map((d) => d.definitionName));
  const usedInstIds = new Set(workingInsts.map((i) => i.id));
  const allocUnique = (used: Set<string>, base: string, sep = "-"): string => {
    let cand = base;
    let k = 1;
    while (used.has(cand)) {
      k += 1;
      cand = `${base}${sep}${k}`;
    }
    used.add(cand);
    return cand;
  };

  // Enforce consistent kept half-space & unified offcut component def per (origDefId, planeKey)
  const preferredPlaneDirWorld = new Map<string, CadVec3>();
  const splitOriginToOffDefMap = new Map<
    string,
    {
      origDefId: string;
      offDefId: string;
      offInstId: string;
      p0Local: CadVec3;
      nLocal: CadVec3;
      keepPos: boolean;
    }
  >();

  const aabbOverlapVol = (
    a: { min: CadVec3; max: CadVec3 },
    b: { min: CadVec3; max: CadVec3 }
  ): number => {
    const ox = Math.max(0, Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x));
    const oy = Math.max(0, Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y));
    const oz = Math.max(0, Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z));
    return ox * oy * oz;
  };

  const toWorldAabb = (
    brep: CadSolidBRep,
    offset: CadVec3,
    axes?: CadComponentAxes
  ): { min: CadVec3; max: CadVec3; centroid: CadVec3 } => {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let sx = 0, sy = 0, sz = 0;
    for (const v of brep.vertices) {
      const wp = axes ? compLocalToWorld(v, offset, axes) : addCadVec(v, offset);
      if (wp.x < minX) minX = wp.x;
      if (wp.y < minY) minY = wp.y;
      if (wp.z < minZ) minZ = wp.z;
      if (wp.x > maxX) maxX = wp.x;
      if (wp.y > maxY) maxY = wp.y;
      if (wp.z > maxZ) maxZ = wp.z;
      sx += wp.x;
      sy += wp.y;
      sz += wp.z;
    }
    const cnt = Math.max(1, brep.vertices.length);
    return {
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
      centroid: { x: sx / cnt, y: sy / cnt, z: sz / cnt },
    };
  };

  const minDistToPolygonEdges3D = (pt: CadVec3, polyPts: CadVec3[], normal: CadVec3): number => {
    if (polyPts.length < 3) return Infinity;
    const { u, v } = cadOrthonormalBasis(normal);
    const origin = polyPts[0];
    const to2D = (p: CadVec3): CadVec2 => {
      const r = subCadVec(p, origin);
      return { x: dotCadVec(r, u), y: dotCadVec(r, v) };
    };
    const p2 = to2D(pt);
    if (isPointInsidePolygon3D(pt, polyPts, normal, 0.05)) return 0;
    let best = Infinity;
    for (let i = 0; i < polyPts.length; i++) {
      const a = to2D(polyPts[i]);
      const b = to2D(polyPts[(i + 1) % polyPts.length]);
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const lenSq = ex * ex + ey * ey;
      if (lenSq < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((p2.x - a.x) * ex + (p2.y - a.y) * ey) / lenSq));
      const d = Math.hypot(p2.x - (a.x + ex * t), p2.y - (a.y + ey * t));
      if (d < best) best = d;
    }
    return best;
  };

  const rawSegmentsLocal: Array<{
    p1: CadVec3;
    p2: CadVec3;
    componentDefId?: string;
    materialId: CadMaterialId;
    surfaceFinish: CadSurfaceFinish;
    alreadySplitFace?: boolean;
  }> = [];

  let fallbackTargetMat: CadMaterialId = "buche";
  let fallbackTargetFinish: CadSurfaceFinish = "gehobelt_4s";
  let fallbackComponentDefId: string | undefined = editingCompInfo?.defId;

  const processedSolidIds = new Set<string>();
  let offcutSeq = 0;

  for (const ws of candidateCutSolids) {
    if (!isSliceablePrimary(ws.solid)) continue;
    if (processedSolidIds.has(ws.solid.id)) continue;

    const curSolidInDoc = nextSolids.find((s) => s.id === ws.solid.id);
    if (!curSolidInDoc || !isSliceablePrimary(curSolidInDoc)) {
      continue;
    }

    const sliceableSolid: CadSolidBox | CadSolidBRep | null =
      curSolidInDoc.kind === "extruded_shape"
        ? extrudedShapeToBRepFallback(curSolidInDoc)
        : curSolidInDoc.kind === "box" || curSolidInDoc.kind === "brep"
        ? curSolidInDoc
        : null;
    if (!sliceableSolid) continue;

    const solidWorldFaces = extractSolidWorldFaces(sliceableSolid, ws.offset, ws.axes);
    const hitSegmentsOnSolid: Array<{ p1World: CadVec3; p2World: CadVec3 }> = [];

    type SliceCandidate = {
      explicitRank: number;
      score: number;
      cp: CutterPolyEntry;
      res: NonNullable<ReturnType<typeof sliceSolidByPlaneLocal>>;
      keepPos: boolean;
      p0Local: CadVec3;
      nLocal: CadVec3;
    };
    const sliceCandidates: SliceCandidate[] = [];

    for (const cp of cutterPolys) {
      if (cp.sourceSolidId === ws.solid.id && cp.sourceInstId === ws.instanceId) {
        continue;
      }
      const segsForCutter: Array<{ p1: CadVec3; p2: CadVec3 }> = [];
      for (const wf of solidWorldFaces) {
        segsForCutter.push(...computeFaceIntersectionSegments(wf, cp.poly));
      }
      if (segsForCutter.length === 0) continue;

      for (const sg of segsForCutter) {
        hitSegmentsOnSolid.push({ p1World: sg.p1, p2World: sg.p2 });
      }

      if (cp.poly.points.length >= 3) {
        const p0Local = ws.axes
          ? compWorldToLocal(cp.poly.points[0], ws.offset, ws.axes)
          : subCadVec(cp.poly.points[0], ws.offset);
        const nLocal = ws.axes
          ? normalizeCadVec(compDirToLocal(cp.poly.normal, ws.axes))
          : normalizeCadVec(cp.poly.normal);

        const sliceRes = sliceSolidByPlaneLocal(
          sliceableSolid,
          p0Local,
          nLocal,
          `cut-offcut-${stamp}-${++offcutSeq}`
        );

        if (sliceRes) {
          const crossingPtsWorld = sliceRes.crossingPtsLocal.map((ptLoc) =>
            ws.axes ? compLocalToWorld(ptLoc, ws.offset, ws.axes) : addCadVec(ptLoc, ws.offset)
          );
          const strictCoveredCount = crossingPtsWorld.filter((ptW) =>
            isPointInsidePolygon3D(ptW, cp.poly.points, cp.poly.normal, 12.0)
          ).length;
          const allCrossingsCovered =
            crossingPtsWorld.length > 0 && strictCoveredCount === crossingPtsWorld.length;

          // If an explicit cutting face/plane rotated at 15° grazes slightly past the far edge of the outermost board
          // (or already sliced sibling boards cleanly), allow clean split when >= 45% of crossings lie on the cutter or overhang <= 55mm
          let explicitOverhangCovered = false;
          if (!allCrossingsCovered && (cp.isExplicitCutter || preferredPlaneDirWorld.has(cp.planeKey))) {
            const covRatio =
              crossingPtsWorld.length > 0 ? strictCoveredCount / crossingPtsWorld.length : 0;
            const maxOverhang = crossingPtsWorld.reduce(
              (mx, ptW) => Math.max(mx, minDistToPolygonEdges3D(ptW, cp.poly.points, cp.poly.normal)),
              0
            );
            if ((covRatio >= 0.45 && maxOverhang <= 85) || maxOverhang <= 45) {
              explicitOverhangCovered = true;
            }
          }

          if (allCrossingsCovered || explicitOverhangCovered) {
            const posW = toWorldAabb(sliceRes.posBrep, ws.offset, ws.axes);
            const negW = toWorldAabb(sliceRes.negBrep, ws.offset, ws.axes);
            const prefDir = preferredPlaneDirWorld.get(cp.planeKey);

            let keepPos = sliceRes.volPos >= sliceRes.volNeg;
            let score = Math.max(sliceRes.volPos, sliceRes.volNeg);

            if (prefDir) {
              const deltaPos = subCadVec(posW.centroid, negW.centroid);
              keepPos = dotCadVec(deltaPos, prefDir) >= 0;
              score = (keepPos ? sliceRes.volPos : sliceRes.volNeg) * 2.0;
            } else if (cp.sourceWorldAabb) {
              const ovPos = aabbOverlapVol(posW, cp.sourceWorldAabb);
              const ovNeg = aabbOverlapVol(negW, cp.sourceWorldAabb);
              if (Math.abs(ovPos - ovNeg) > 100) {
                keepPos = ovPos < ovNeg;
                const keptOv = keepPos ? ovPos : ovNeg;
                const cutOv = keepPos ? ovNeg : ovPos;
                score = cutOv - keptOv * 4 + (keepPos ? sliceRes.volPos : sliceRes.volNeg) * 0.1;
              }
            }

            sliceCandidates.push({
              explicitRank: cp.isExplicitCutter ? 1 : 0,
              score: allCrossingsCovered ? score + 1000 : score,
              cp,
              res: sliceRes,
              keepPos,
              p0Local,
              nLocal,
            });
          }
        }
      }
    }

    if (sliceCandidates.length > 0) {
      sliceCandidates.sort((a, b) =>
        b.explicitRank !== a.explicitRank
          ? b.explicitRank - a.explicitRank
          : b.score - a.score
      );
      const best = sliceCandidates[0];
      processedSolidIds.add(ws.solid.id);
      slicedCount += 1;

      const mainSolid: CadSolidBRep = {
        ...(best.keepPos ? best.res.posBrep : best.res.negBrep),
        includeInCutlist: curSolidInDoc.includeInCutlist ?? true,
      };
      const offcutRaw = best.keepPos ? best.res.negBrep : best.res.posBrep;

      if (!preferredPlaneDirWorld.has(best.cp.planeKey)) {
        const posW = toWorldAabb(best.res.posBrep, ws.offset, ws.axes);
        const negW = toWorldAabb(best.res.negBrep, ws.offset, ws.axes);
        const dir = best.keepPos
          ? subCadVec(posW.centroid, negW.centroid)
          : subCadVec(negW.centroid, posW.centroid);
        preferredPlaneDirWorld.set(best.cp.planeKey, normalizeCadVec(dir));
      }

      // Replace original solid in doc with main trimmed half
      nextSolids = nextSolids.map((s) =>
        s.id === curSolidInDoc.id ? mainSolid : s
      );

      // Split component into TWO complete closed components (reusing 1 offcut component per origDef + planeKey!)
      const origInst = ws.instanceId
        ? workingInsts.find((i) => i.id === ws.instanceId)
        : undefined;
      const origDef =
        origInst && curSolidInDoc.componentDefId
          ? workingDefs.find((d) => d.id === curSolidInDoc.componentDefId)
          : undefined;

      if (
        origInst &&
        origDef &&
        (!editingCompInfo || editingCompInfo.defId !== origDef.id)
      ) {
        const mapKey = `${origDef.id}::${best.cp.planeKey}`;
        let splitEntry = splitOriginToOffDefMap.get(mapKey);
        if (!splitEntry) {
          const offDefId = allocUnique(usedDefIds, `${origDef.id}-t2-${stamp}`);
          const offDefName = allocUnique(usedDefNames, `${origDef.definitionName}_T2`, "-");
          const offInstId = allocUnique(usedInstIds, `${origInst.id}-t2-${stamp}`);

          workingDefs.push({
            ...origDef,
            id: offDefId,
            definitionName: offDefName,
            includeInCutlist: origDef.includeInCutlist ?? true,
          });
          workingInsts.push({
            ...origInst,
            id: offInstId,
            definitionId: offDefId,
            instanceName: `${origInst.instanceName}_T2`,
            offset: { ...origInst.offset },
            ...(origInst.axes ? { axes: normalizeComponentAxes(origInst.axes) } : {}),
          });
          splitCreatedComponents = true;
          splitEntry = {
            origDefId: origDef.id,
            offDefId,
            offInstId,
            p0Local: best.p0Local,
            nLocal: best.nLocal,
            keepPos: best.keepPos,
          };
          splitOriginToOffDefMap.set(mapKey, splitEntry);
          offcutSelections.push({ type: "instance", id: offInstId });
        }

        const finalOffcutCompSolid: CadSolidBRep = {
          ...offcutRaw,
          id: best.res.offcutId,
          name: best.res.origName,
          componentDefId: splitEntry.offDefId,
          includeInCutlist: curSolidInDoc.includeInCutlist ?? true,
        };
        nextSolids.push(finalOffcutCompSolid);
        offcutSolidIds.push(finalOffcutCompSolid.id);
      } else {
        const finalOffcut: CadSolidBRep = {
          ...offcutRaw,
          id: best.res.offcutId,
          name: `${best.res.origName}_T2`,
          includeInCutlist: curSolidInDoc.includeInCutlist ?? true,
        };
        nextSolids.push(finalOffcut);
        offcutSolidIds.push(finalOffcut.id);
        offcutSelections.push({ type: "solid", id: finalOffcut.id });
      }
    } else if (hitSegmentsOnSolid.length > 0) {
      processedSolidIds.add(ws.solid.id);
      let workingSolid: CadSolid = sliceableSolid;
      for (const sg of hitSegmentsOnSolid) {
        const lp1 = ws.axes
          ? compWorldToLocal(sg.p1World, ws.offset, ws.axes)
          : subCadVec(sg.p1World, ws.offset);
        const lp2 = ws.axes
          ? compWorldToLocal(sg.p2World, ws.offset, ws.axes)
          : subCadVec(sg.p2World, ws.offset);

        const splitRes = trySplitSolidFaceBySegment(workingSolid, lp1, lp2, stamp);
        if (splitRes.didSplit) {
          workingSolid = splitRes.solid;
        }
        rawSegmentsLocal.push({
          p1: lp1,
          p2: lp2,
          componentDefId: curSolidInDoc.componentDefId,
          materialId: curSolidInDoc.materialId,
          surfaceFinish: curSolidInDoc.surfaceFinish,
          alreadySplitFace: splitRes.didSplit,
        });
      }
      if (workingSolid !== sliceableSolid) {
        nextSolids = nextSolids.map((s) =>
          s.id === curSolidInDoc.id ? workingSolid : s
        );
        slicedCount += 1;
      }
    }

    fallbackTargetMat = curSolidInDoc.materialId;
    fallbackTargetFinish = curSolidInDoc.surfaceFinish;
    if (editingCompInfo && curSolidInDoc.componentDefId === editingCompInfo.defId) {
      fallbackComponentDefId = editingCompInfo.defId;
    }
  }

  // ---- 4b. Reassign & Split ALL Remaining Solids, Holes, Lines, SketchFaces, SketchRects, Circles, Arcs & Dimensions of Split Components ----
  let sketchSeq = 0;
  for (const sp of splitOriginToOffDefMap.values()) {
    const isOnOffcutSide = (ptLoc: CadVec3): boolean => {
      const d = dotCadVec(subCadVec(ptLoc, sp.p0Local), sp.nLocal);
      return sp.keepPos ? d < -0.02 : d > 0.02;
    };
    const isOnKeptSide = (ptLoc: CadVec3): boolean => {
      const d = dotCadVec(subCadVec(ptLoc, sp.p0Local), sp.nLocal);
      return sp.keepPos ? d > 0.02 : d < -0.02;
    };

    // Any untouched solid (hole OR secondary block/cleat) of origDefId on Half B -> move to offDefId
    nextSolids = nextSolids.map((hs) => {
      if (hs.componentDefId !== sp.origDefId) return hs;
      if (processedSolidIds.has(hs.id) && !hs.isHole) return hs;
      const hb = getSolidLocalBounds(hs);
      const ctr = {
        x: (hb.minX + hb.maxX) * 0.5,
        y: (hb.minY + hb.maxY) * 0.5,
        z: (hb.minZ + hb.maxZ) * 0.5,
      };
      return isOnOffcutSide(ctr) ? { ...hs, componentDefId: sp.offDefId } : hs;
    });

    // Split or reassign sketchLines of origDefId
    const nextLinesAcc: CadSketchLine[] = [];
    for (const ln of workingLines) {
      if (ln.componentDefId !== sp.origDefId) {
        nextLinesAcc.push(ln);
        continue;
      }
      const d1 = dotCadVec(subCadVec(ln.p1, sp.p0Local), sp.nLocal);
      const d2 = dotCadVec(subCadVec(ln.p2, sp.p0Local), sp.nLocal);
      const k1 = sp.keepPos ? d1 >= -0.025 : d1 <= 0.025;
      const o1 = sp.keepPos ? d1 <= 0.025 : d1 >= -0.025;
      const k2 = sp.keepPos ? d2 >= -0.025 : d2 <= 0.025;
      const o2 = sp.keepPos ? d2 <= 0.025 : d2 >= -0.025;

      if (k1 && k2 && !(o1 && o2)) {
        nextLinesAcc.push(ln);
      } else if (o1 && o2 && !(k1 && k2)) {
        splitUpdatedLines = true;
        nextLinesAcc.push({ ...ln, componentDefId: sp.offDefId });
      } else if ((d1 > 0.025 && d2 < -0.025) || (d1 < -0.025 && d2 > 0.025)) {
        const t = d1 / (d1 - d2);
        const pHit: CadVec3 = {
          x: ln.p1.x + (ln.p2.x - ln.p1.x) * t,
          y: ln.p1.y + (ln.p2.y - ln.p1.y) * t,
          z: ln.p1.z + (ln.p2.z - ln.p1.z) * t,
        };
        const p1Kept = sp.keepPos ? d1 > 0 : d1 < 0;
        splitUpdatedLines = true;
        nextLinesAcc.push({
          ...ln,
          p1: p1Kept ? ln.p1 : pHit,
          p2: p1Kept ? pHit : ln.p2,
        });
        nextLinesAcc.push({
          ...ln,
          id: `${ln.id}-t2-${stamp}-${++sketchSeq}`,
          p1: p1Kept ? pHit : ln.p1,
          p2: p1Kept ? ln.p2 : pHit,
          componentDefId: sp.offDefId,
        });
      } else {
        const mid = {
          x: (ln.p1.x + ln.p2.x) * 0.5,
          y: (ln.p1.y + ln.p2.y) * 0.5,
          z: (ln.p1.z + ln.p2.z) * 0.5,
        };
        if (isOnOffcutSide(mid)) {
          splitUpdatedLines = true;
          nextLinesAcc.push({ ...ln, componentDefId: sp.offDefId });
        } else {
          nextLinesAcc.push(ln);
        }
      }
    }
    workingLines = nextLinesAcc;

    // Split or reassign sketchFaces of origDefId
    const nextFacesAcc: CadSketchFace[] = [];
    for (const sf of workingFaces) {
      if (sf.componentDefId !== sp.origDefId || sf.boundaryPoints.length < 3) {
        nextFacesAcc.push(sf);
        continue;
      }
      const splitRes = splitPlanarPolyByPlane3D(
        sf.boundaryPoints,
        sf.planeNormal,
        sp.p0Local,
        sp.nLocal
      );
      const keptPolys = sp.keepPos ? splitRes.posPolys : splitRes.negPolys;
      const offPolys = sp.keepPos ? splitRes.negPolys : splitRes.posPolys;

      if (keptPolys.length > 0 && offPolys.length === 0) {
        nextFacesAcc.push(sf);
      } else if (offPolys.length > 0 && keptPolys.length === 0) {
        splitUpdatedSketchChildren = true;
        nextFacesAcc.push({ ...sf, componentDefId: sp.offDefId });
      } else {
        splitUpdatedSketchChildren = true;
        keptPolys.forEach((kp, ki) => {
          nextFacesAcc.push({
            ...sf,
            id: ki === 0 ? sf.id : `${sf.id}-sp-${stamp}-${++sketchSeq}`,
            boundaryPoints: kp,
            edgeIds: ki === 0 ? sf.edgeIds : [],
            holes: undefined,
            arcCurves: undefined,
          });
        });
        offPolys.forEach((op) => {
          nextFacesAcc.push({
            ...sf,
            id: `${sf.id}-t2-${stamp}-${++sketchSeq}`,
            boundaryPoints: op,
            edgeIds: [],
            holes: undefined,
            arcCurves: undefined,
            componentDefId: sp.offDefId,
          });
        });
      }
    }
    workingFaces = nextFacesAcc;

    // Split or reassign sketchRects of origDefId
    const nextRectsAcc: CadSketchRect[] = [];
    for (const sr of workingRects) {
      if (sr.componentDefId !== sp.origDefId) {
        nextRectsAcc.push(sr);
        continue;
      }
      const corners = getSketchRectCornersLocal(sr);
      const rn = normalizeCadVec(sr.normal ?? computePolygonNormal(corners));
      const allOff = corners.every((c) => !isOnKeptSide(c)) && corners.some((c) => isOnOffcutSide(c));
      const allKept = corners.every((c) => !isOnOffcutSide(c));
      if (allKept) {
        nextRectsAcc.push(sr);
      } else if (allOff) {
        splitUpdatedSketchChildren = true;
        nextRectsAcc.push({ ...sr, componentDefId: sp.offDefId });
      } else {
        splitUpdatedSketchChildren = true;
        const splitRes = splitPlanarPolyByPlane3D(corners, rn, sp.p0Local, sp.nLocal);
        const keptPolys = sp.keepPos ? splitRes.posPolys : splitRes.negPolys;
        const offPolys = sp.keepPos ? splitRes.negPolys : splitRes.posPolys;
        for (const kp of keptPolys) {
          workingFaces.push({
            id: `face-${sr.id}-k-${stamp}-${++sketchSeq}`,
            kind: "face",
            name: sr.name,
            camKind: sr.camKind,
            planeNormal: rn,
            boundaryPoints: kp,
            edgeIds: [],
            materialId: sr.materialId ?? fallbackTargetMat,
            surfaceFinish: sr.surfaceFinish ?? fallbackTargetFinish,
            hasCustomMaterial: sr.hasCustomMaterial,
            componentDefId: sp.origDefId,
          });
        }
        for (const op of offPolys) {
          workingFaces.push({
            id: `face-${sr.id}-o-${stamp}-${++sketchSeq}`,
            kind: "face",
            name: sr.name,
            camKind: sr.camKind,
            planeNormal: rn,
            boundaryPoints: op,
            edgeIds: [],
            materialId: sr.materialId ?? fallbackTargetMat,
            surfaceFinish: sr.surfaceFinish ?? fallbackTargetFinish,
            hasCustomMaterial: sr.hasCustomMaterial,
            componentDefId: sp.offDefId,
          });
        }
      }
    }
    workingRects = nextRectsAcc;

    // Reassign sketchCircles, sketchArcs & component dimensions on Half B
    workingCircles = workingCircles.map((c) => {
      if (c.componentDefId === sp.origDefId && isOnOffcutSide(c.center)) {
        splitUpdatedSketchChildren = true;
        return { ...c, componentDefId: sp.offDefId };
      }
      return c;
    });
    workingArcs = workingArcs.map((a) => {
      if (a.componentDefId === sp.origDefId && isOnOffcutSide(a.midPoint)) {
        splitUpdatedSketchChildren = true;
        return { ...a, componentDefId: sp.offDefId };
      }
      return a;
    });
    workingSpirals = workingSpirals.map((spr) => {
      if (spr.componentDefId === sp.origDefId && isOnOffcutSide(spr.center)) {
        splitUpdatedSketchChildren = true;
        return { ...spr, componentDefId: sp.offDefId };
      }
      return spr;
    });
    workingDims = workingDims.map((dm) => {
      if (dm.componentDefId === sp.origDefId) {
        const mid = {
          x: (dm.p1.x + dm.p2.x) * 0.5,
          y: (dm.p1.y + dm.p2.y) * 0.5,
          z: (dm.p1.z + dm.p2.z) * 0.5,
        };
        if (isOnOffcutSide(mid)) {
          splitUpdatedSketchChildren = true;
          return { ...dm, componentDefId: sp.offDefId };
        }
      }
      return dm;
    });
  }

  // Deduplicate emitted 3D SketchLines & detect newly closed cut faces (excluding redundant overlays on solid faces)
  const existingKeys = new Set(
    workingLines.map((l) => {
      const k1 = ptKey(l.p1);
      const k2 = ptKey(l.p2);
      return k1 < k2 ? `${l.componentDefId ?? "W"}::${k1}__${k2}` : `${l.componentDefId ?? "W"}::${k2}__${k1}`;
    })
  );
  const seenSeg = new Set<string>();
  const newLines: CadSketchLine[] = [];
  const faceGenTriggerLines: CadSketchLine[] = [];

  for (const seg of rawSegmentsLocal) {
    const k1 = ptKey(seg.p1);
    const k2 = ptKey(seg.p2);
    if (k1 === k2) continue;
    const scopeKey = seg.componentDefId ?? "W";
    const key = k1 < k2 ? `${scopeKey}::${k1}__${k2}` : `${scopeKey}::${k2}__${k1}`;
    if (seenSeg.has(key) || existingKeys.has(key)) continue;
    seenSeg.add(key);
    const createdLine: CadSketchLine = {
      id: `cutline-${stamp}-${newLines.length}`,
      kind: "line",
      name: "Schnittkante (Verschnitt)",
      camKind: "saegeschnitt",
      p1: seg.p1,
      p2: seg.p2,
      componentDefId: seg.componentDefId,
    };
    newLines.push(createdLine);
    if (!seg.alreadySplitFace) {
      faceGenTriggerLines.push(createdLine);
    }
  }

  let accumulatedFaces = [...workingFaces];
  const createdFaces: CadSketchFace[] = [];
  const accumulatedLines = [...workingLines, ...newLines];

  const isCoincidentWithSolidFace = (sf: CadSketchFace): boolean => {
    if (sf.boundaryPoints.length < 3) return false;
    const sfn = normalizeCadVec(sf.planeNormal);
    const ctr = sf.boundaryPoints.reduce(
      (acc, p) => ({
        x: acc.x + p.x / sf.boundaryPoints.length,
        y: acc.y + p.y / sf.boundaryPoints.length,
        z: acc.z + p.z / sf.boundaryPoints.length,
      }),
      { x: 0, y: 0, z: 0 }
    );
    for (const s of nextSolids) {
      if (s.hidden || s.isHole || s.componentDefId !== sf.componentDefId) continue;
      const brep = s.kind === "brep" ? s : s.kind === "box" ? boxToBRep(s) : null;
      if (!brep) continue;
      for (const bf of brep.faces) {
        const bPts = bf.vertexIndices.map((vi) => brep.vertices[vi]).filter(Boolean);
        if (bPts.length < 3) continue;
        const bn = normalizeCadVec(bf.normal);
        if (Math.abs(dotCadVec(bn, sfn)) < 0.96) continue;
        if (Math.abs(dotCadVec(subCadVec(ctr, bPts[0]), bn)) <= 0.6 && isPointInsidePolygon3D(ctr, bPts, bn, 0.5)) {
          return true;
        }
      }
    }
    return false;
  };

  for (const nl of faceGenTriggerLines) {
    const found = detectClosedLoopsAndBuildFaces(
      accumulatedLines,
      workingArcs,
      accumulatedFaces,
      nl.id,
      nl.componentDefId ?? fallbackComponentDefId,
      fallbackTargetMat,
      fallbackTargetFinish,
      nextSolids
    );
    const nonRedundant = found.filter((f) => !isCoincidentWithSolidFace(f));
    if (nonRedundant.length > 0) {
      createdFaces.push(...nonRedundant);
      accumulatedFaces = [...accumulatedFaces, ...nonRedundant];
    }
  }

  const hasWorkingDocUpdates = workingDoc !== doc;
  const hasDefUpdates =
    splitCreatedComponents ||
    hasWorkingDocUpdates ||
    workingDefs !== doc.componentDefs ||
    workingInsts !== doc.componentInstances;

  return {
    newLines,
    newFaces: createdFaces,
    cutSegmentCount:
      newLines.length + newBoreClipLinks + remnantSolids.length + slicedCount,
    boreClips,
    remnantSolids,
    nextSolids,
    nextDefs: hasDefUpdates ? workingDefs : undefined,
    nextInstances: hasDefUpdates ? workingInsts : undefined,
    nextLines: splitUpdatedLines || hasWorkingDocUpdates ? workingLines : undefined,
    nextFaces: splitUpdatedSketchChildren || hasWorkingDocUpdates ? workingFaces : undefined,
    nextRects: splitUpdatedSketchChildren || hasWorkingDocUpdates ? workingRects : undefined,
    nextCircles: splitUpdatedSketchChildren || hasWorkingDocUpdates ? workingCircles : undefined,
    nextArcs: splitUpdatedSketchChildren || hasWorkingDocUpdates ? workingArcs : undefined,
    nextSpirals: splitUpdatedSketchChildren || hasWorkingDocUpdates ? workingSpirals : undefined,
    nextDimensions: splitUpdatedSketchChildren || hasWorkingDocUpdates ? workingDims : undefined,
    offcutSolidIds,
    offcutSelections,
    slicedCount,
  };
}

// ============================================================================
// SPLIT SOLID FACE BY DRAWN LINE (FOR GABLE ROOFS / PITCHED SOLIDS)
// & AUTO-EXTEND BORES TO TRACK DEFORMED HOST FACES
// ============================================================================

export function isPointInsidePolygon3D(
  pt: CadVec3,
  polyPts: CadVec3[],
  normal: CadVec3,
  tol = 0.08
): boolean {
  if (polyPts.length < 3) return false;
  const { u, v } = cadOrthonormalBasis(normal);
  const origin = polyPts[0];
  const to2D = (p: CadVec3): CadVec2 => {
    const rel = subCadVec(p, origin);
    return { x: dotCadVec(rel, u), y: dotCadVec(rel, v) };
  };
  const poly2D = polyPts.map(to2D);
  const p2 = to2D(pt);

  // Boundary check within tolerance
  for (let i = 0; i < poly2D.length; i++) {
    const a = poly2D[i];
    const b = poly2D[(i + 1) % poly2D.length];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const lenSq = ex * ex + ey * ey;
    if (lenSq < 1e-8) continue;
    const t = Math.max(0, Math.min(1, ((p2.x - a.x) * ex + (p2.y - a.y) * ey) / lenSq));
    const px = a.x + ex * t;
    const py = a.y + ey * t;
    if (Math.hypot(p2.x - px, p2.y - py) <= tol) return true;
  }

  let inside = false;
  for (let i = 0, j = poly2D.length - 1; i < poly2D.length; j = i++) {
    const xi = poly2D[i].x,
      yi = poly2D[i].y;
    const xj = poly2D[j].x,
      yj = poly2D[j].y;
    const intersect =
      yi > p2.y !== yj > p2.y &&
      p2.x < ((xj - xi) * (p2.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Splits a planar face of a box or B-Rep solid when a drawn line (p1Local -> p2Local)
 * crosses from one boundary edge/vertex of that face to another boundary edge/vertex.
 * Inserts the split vertices cleanly into adjacent faces as well so there are zero T-junctions
 * when the split edge is moved (e.g. pulled up into a pitched roof ridge!).
 */
let solidSplitFaceCounter = 0;

type SolidBoundaryHit =
  | { kind: "vertex"; vIdx: number; faceVertPos: number; point: CadVec3 }
  | {
      kind: "edge";
      edgePos: number;
      edgeA: number;
      edgeB: number;
      point: CadVec3;
    };

function findSolidFaceBoundaryHit(
  pt: CadVec3,
  face: CadBRepFace,
  verts: CadVec3[],
  tol = 2.6
): SolidBoundaryHit | null {
  const m = face.vertexIndices.length;
  let bestDist = tol;
  let bestHit: SolidBoundaryHit | null = null;

  for (let k = 0; k < m; k++) {
    const vi = face.vertexIndices[k];
    const vp = verts[vi];
    const d = Math.hypot(pt.x - vp.x, pt.y - vp.y, pt.z - vp.z);
    if (d <= bestDist) {
      bestDist = d;
      bestHit = { kind: "vertex", vIdx: vi, faceVertPos: k, point: { ...vp } };
    }
  }
  if (bestHit) return bestHit;

  bestDist = tol;
  for (let k = 0; k < m; k++) {
    const va = face.vertexIndices[k];
    const vb = face.vertexIndices[(k + 1) % m];
    const pa = verts[va];
    const pb = verts[vb];
    const ab = subCadVec(pb, pa);
    const lenSq = dotCadVec(ab, ab);
    if (lenSq < 1e-6) continue;
    const t = Math.max(0, Math.min(1, dotCadVec(subCadVec(pt, pa), ab) / lenSq));
    const proj = {
      x: pa.x + ab.x * t,
      y: pa.y + ab.y * t,
      z: pa.z + ab.z * t,
    };
    const d = Math.hypot(pt.x - proj.x, pt.y - proj.y, pt.z - proj.z);
    if (d < bestDist) {
      bestDist = d;
      bestHit = {
        kind: "edge",
        edgePos: k,
        edgeA: va,
        edgeB: vb,
        point: proj,
      };
    }
  }
  return bestHit;
}

function insertVertIntoEdgeOfNeighborFaces(
  edgeA: number,
  edgeB: number,
  newIdx: number,
  skipFaceId: string,
  facesList: CadBRepFace[]
): void {
  for (const nf of facesList) {
    if (nf.id === skipFaceId) continue;
    const nLen = nf.vertexIndices.length;
    for (let i = 0; i < nLen; i++) {
      const cur = nf.vertexIndices[i];
      const nxt = nf.vertexIndices[(i + 1) % nLen];
      if ((cur === edgeA && nxt === edgeB) || (cur === edgeB && nxt === edgeA)) {
        nf.vertexIndices.splice(i + 1, 0, newIdx);
        break;
      }
    }
  }
}

function trySingleSolidFaceSplit(
  solid: CadSolid,
  p1Local: CadVec3,
  p2Local: CadVec3,
  stamp = Date.now()
): {
  solid: CadSolid;
  didSplit: boolean;
  splitEdge?: [number, number];
  splitFaceIds?: [string, string];
} {
  if (solid.isHole) return { solid, didSplit: false };
  const baseBrep =
    solid.kind === "box"
      ? boxToBRep(solid)
      : solid.kind === "brep"
      ? {
          ...solid,
          vertices: solid.vertices.map((v) => ({ ...v })),
          faces: solid.faces.map((f) => ({
            ...f,
            vertexIndices: [...f.vertexIndices],
            normal: { ...f.normal },
          })),
        }
      : null;
  if (!baseBrep) return { solid, didSplit: false };

  const segLen = Math.hypot(
    p2Local.x - p1Local.x,
    p2Local.y - p1Local.y,
    p2Local.z - p1Local.z
  );
  if (segLen < 2.0) return { solid, didSplit: false };

  const clipSegmentToFaceHits = (
    f: CadBRepFace,
    facePts: CadVec3[],
    fn: CadVec3,
    verts: CadVec3[],
    pA: CadVec3,
    pB: CadVec3
  ): { hit1: SolidBoundaryHit; hit2: SolidBoundaryHit } | null => {
    const v0 = facePts[0];
    const projToPlane = (p: CadVec3): CadVec3 => {
      const dist = dotCadVec(subCadVec(p, v0), fn);
      return { x: p.x - fn.x * dist, y: p.y - fn.y * dist, z: p.z - fn.z * dist };
    };
    const p1P = projToPlane(pA);
    const p2P = projToPlane(pB);
    const uVec = subCadVec(p2P, p1P);
    const aLenSq = dotCadVec(uVec, uVec);
    if (aLenSq < 4.0) return null;

    // 1. Direct endpoint hits first (exact vertex / edge snap)
    const direct1 = findSolidFaceBoundaryHit(p1P, f, verts, 2.6);
    const direct2 = findSolidFaceBoundaryHit(p2P, f, verts, 2.6);
    if (direct1 && direct2) {
      return { hit1: direct1, hit2: direct2 };
    }

    // 2. General 2D/3D segment clipping against all polygon edges/vertices (handles overshoot & sloped end intersections!)
    const { u, v } = cadOrthonormalBasis(fn);
    const to2D = (p: CadVec3): CadVec2 => {
      const r = subCadVec(p, v0);
      return { x: dotCadVec(r, u), y: dotCadVec(r, v) };
    };
    const s1 = to2D(p1P);
    const s2 = to2D(p2P);
    const sx = s2.x - s1.x;
    const sy = s2.y - s1.y;
    const sLenSq = sx * sx + sy * sy;
    if (sLenSq < 4.0) return null;

    type ParamHit = { t: number; hit: SolidBoundaryHit };
    const hits: ParamHit[] = [];
    const m = f.vertexIndices.length;

    if (direct1) {
      hits.push({ t: 0, hit: direct1 });
    }
    if (direct2) {
      hits.push({ t: 1, hit: direct2 });
    }

    // Vertex crossings along segment
    for (let k = 0; k < m; k++) {
      const vi = f.vertexIndices[k];
      const vp = verts[vi];
      const vp2 = to2D(vp);
      const tSeg = ((vp2.x - s1.x) * sx + (vp2.y - s1.y) * sy) / sLenSq;
      if (tSeg < -0.02 || tSeg > 1.02) continue;
      const tC = Math.max(0, Math.min(1, tSeg));
      const cx = s1.x + sx * tC;
      const cy = s1.y + sy * tC;
      if (Math.hypot(vp2.x - cx, vp2.y - cy) <= 2.4) {
        hits.push({
          t: tC,
          hit: { kind: "vertex", vIdx: vi, faceVertPos: k, point: { ...vp } },
        });
      }
    }

    // Edge crossings along segment
    for (let k = 0; k < m; k++) {
      const va = f.vertexIndices[k];
      const vb = f.vertexIndices[(k + 1) % m];
      const pa = verts[va];
      const pb = verts[vb];
      const e1 = to2D(pa);
      const e2 = to2D(pb);
      const ex = e2.x - e1.x;
      const ey = e2.y - e1.y;
      const denom = sx * ey - sy * ex;
      if (Math.abs(denom) < 1e-5) continue;
      const dx = e1.x - s1.x;
      const dy = e1.y - s1.y;
      const tSeg = (dx * ey - dy * ex) / denom;
      const tEdge = (dx * sy - dy * sx) / denom;
      if (tSeg >= -0.02 && tSeg <= 1.02 && tEdge >= -0.02 && tEdge <= 1.02) {
        const tSC = Math.max(0, Math.min(1, tSeg));
        const tEC = Math.max(0, Math.min(1, tEdge));
        const crossPt: CadVec3 = {
          x: pa.x + (pb.x - pa.x) * tEC,
          y: pa.y + (pb.y - pa.y) * tEC,
          z: pa.z + (pb.z - pa.z) * tEC,
        };
        hits.push({
          t: tSC,
          hit: {
            kind: tEC <= 0.01 ? "vertex" : tEC >= 0.99 ? "vertex" : "edge",
            ...(tEC <= 0.01
              ? { vIdx: va, faceVertPos: k, point: { ...pa } }
              : tEC >= 0.99
              ? { vIdx: vb, faceVertPos: (k + 1) % m, point: { ...pb } }
              : { edgePos: k, edgeA: va, edgeB: vb, point: crossPt }),
          } as SolidBoundaryHit,
        });
      }
    }

    hits.sort((a, b) => a.t - b.t);
    const uniq: ParamHit[] = [];
    for (const h of hits) {
      const last = uniq[uniq.length - 1];
      if (
        !last ||
        Math.hypot(
          h.hit.point.x - last.hit.point.x,
          h.hit.point.y - last.hit.point.y,
          h.hit.point.z - last.hit.point.z
        ) > 1.8
      ) {
        uniq.push(h);
      } else if (last.hit.kind === "edge" && h.hit.kind === "vertex") {
        uniq[uniq.length - 1] = h;
      }
    }

    for (let i = 0; i < uniq.length - 1; i++) {
      const a = uniq[i].hit;
      const b = uniq[i + 1].hit;
      const segD = Math.hypot(
        b.point.x - a.point.x,
        b.point.y - a.point.y,
        b.point.z - a.point.z
      );
      if (segD < 3.0) continue;
      const mp: CadVec3 = {
        x: (a.point.x + b.point.x) * 0.5,
        y: (a.point.y + b.point.y) * 0.5,
        z: (a.point.z + b.point.z) * 0.5,
      };
      if (isPointInsidePolygon3D(mp, facePts, fn, 0.05)) {
        return { hit1: a, hit2: b };
      }
    }
    return null;
  };

  for (let pass = 0; pass < 2; pass++) {
    for (let fIdx = 0; fIdx < baseBrep.faces.length; fIdx++) {
      const f = baseBrep.faces[fIdx];
      if (f.vertexIndices.length < 3) continue;
      const facePts = f.vertexIndices.map((vi) => baseBrep.vertices[vi]);
      const fnRaw =
        Math.hypot(f.normal.x, f.normal.y, f.normal.z) > 0.5
          ? normalizeCadVec(f.normal)
          : computePolygonNormal(facePts);
      const fn = fnRaw;
      const v0 = facePts[0];

      const d1 = Math.abs(dotCadVec(subCadVec(p1Local, v0), fn));
      const d2 = Math.abs(dotCadVec(subCadVec(p2Local, v0), fn));
      if (pass === 0) {
        if (d1 > 2.6 || d2 > 2.6) continue;
      } else {
        // Pass 2: one endpoint lies on this face while the far endpoint snapped onto an adjacent sloped face
        const oneOnFace = (d1 <= 2.6) !== (d2 <= 2.6);
        if (!oneOnFace) continue;
      }

      const clipped = clipSegmentToFaceHits(
        f,
        facePts,
        fn,
        baseBrep.vertices,
        p1Local,
        p2Local
      );
      if (!clipped) continue;
      const { hit1, hit2 } = clipped;

      const hitDist = Math.hypot(
        hit2.point.x - hit1.point.x,
        hit2.point.y - hit1.point.y,
        hit2.point.z - hit1.point.z
      );
      if (hitDist < 3.0) continue;
      if (hit1.kind === "vertex" && hit2.kind === "vertex") {
        const m = f.vertexIndices.length;
        const diff = Math.abs(hit1.faceVertPos - hit2.faceVertPos);
        if (diff <= 1 || diff >= m - 1) continue;
      }
      if (
        hit1.kind === "edge" &&
        hit2.kind === "edge" &&
        hit1.edgePos === hit2.edgePos
      ) {
        continue;
      }
      if (
        hit1.kind === "vertex" &&
        hit2.kind === "edge" &&
        (hit1.vIdx === hit2.edgeA || hit1.vIdx === hit2.edgeB)
      ) {
        continue;
      }
      if (
        hit2.kind === "vertex" &&
        hit1.kind === "edge" &&
        (hit2.vIdx === hit1.edgeA || hit2.vIdx === hit1.edgeB)
      ) {
        continue;
      }

      const midPt = {
        x: (hit1.point.x + hit2.point.x) * 0.5,
        y: (hit1.point.y + hit2.point.y) * 0.5,
        z: (hit1.point.z + hit2.point.z) * 0.5,
      };
      if (!isPointInsidePolygon3D(midPt, facePts, fn, 0.05)) continue;

    const verts = [...baseBrep.vertices];
    const nextFaces = baseBrep.faces.map((face) => ({
      ...face,
      vertexIndices: [...face.vertexIndices],
      normal: { ...face.normal },
    }));
    const targetF = nextFaces[fIdx];

    let idxA: number;
    if (hit1.kind === "vertex") {
      idxA = hit1.vIdx;
    } else {
      idxA = verts.length;
      verts.push(hit1.point);
    }

    let idxB: number;
    if (hit2.kind === "vertex") {
      idxB = hit2.vIdx;
    } else {
      idxB = verts.length;
      verts.push(hit2.point);
    }

    const origVerts = [...targetF.vertexIndices];
    const expandedLoop: number[] = [];
    for (let k = 0; k < origVerts.length; k++) {
      const a = origVerts[k];
      const b = origVerts[(k + 1) % origVerts.length];
      expandedLoop.push(a);

      const onThisEdge: Array<{ idx: number; t: number }> = [];
      const ab = subCadVec(verts[b], verts[a]);
      const abLenSq = dotCadVec(ab, ab) || 1;
      if (hit1.kind === "edge" && hit1.edgePos === k) {
        onThisEdge.push({
          idx: idxA,
          t: dotCadVec(subCadVec(verts[idxA], verts[a]), ab) / abLenSq,
        });
      }
      if (hit2.kind === "edge" && hit2.edgePos === k) {
        onThisEdge.push({
          idx: idxB,
          t: dotCadVec(subCadVec(verts[idxB], verts[a]), ab) / abLenSq,
        });
      }
      onThisEdge.sort((x, y) => x.t - y.t);
      for (const item of onThisEdge) expandedLoop.push(item.idx);
    }

    if (hit1.kind === "edge") {
      insertVertIntoEdgeOfNeighborFaces(
        hit1.edgeA,
        hit1.edgeB,
        idxA,
        targetF.id,
        nextFaces
      );
    }
    if (hit2.kind === "edge") {
      insertVertIntoEdgeOfNeighborFaces(
        hit2.edgeA,
        hit2.edgeB,
        idxB,
        targetF.id,
        nextFaces
      );
    }

    const posA = expandedLoop.indexOf(idxA);
    const posB = expandedLoop.indexOf(idxB);
    if (posA === -1 || posB === -1) return { solid, didSplit: false };

    const loop1: number[] = [];
    for (let i = posA; ; i = (i + 1) % expandedLoop.length) {
      loop1.push(expandedLoop[i]);
      if (i === posB) break;
    }

    const loop2: number[] = [];
    for (let i = posB; ; i = (i + 1) % expandedLoop.length) {
      loop2.push(expandedLoop[i]);
      if (i === posA) break;
    }

    if (loop1.length < 3 || loop2.length < 3) return { solid, didSplit: false };

    const newFaceId1 = targetF.id;
    const newFaceId2 = `${targetF.id}_sp_${stamp}_${++solidSplitFaceCounter}`;
    nextFaces.splice(
      fIdx,
      1,
      {
        id: newFaceId1,
        vertexIndices: loop1,
        normal: computePolygonNormal(loop1.map((vi) => verts[vi])),
      },
      {
        id: newFaceId2,
        vertexIndices: loop2,
        normal: computePolygonNormal(loop2.map((vi) => verts[vi])),
      }
    );

    const nextFaceMaterials = baseBrep.faceMaterials ? { ...baseBrep.faceMaterials } : undefined;
    if (nextFaceMaterials) {
      const oldFaceMat = nextFaceMaterials[targetF.id];
      if (oldFaceMat) {
        nextFaceMaterials[newFaceId1] = { ...oldFaceMat };
        nextFaceMaterials[newFaceId2] = { ...oldFaceMat };
      } else if (baseBrep.hasCustomMaterial) {
        nextFaceMaterials[newFaceId1] = {
          materialId: baseBrep.materialId,
          surfaceFinish: baseBrep.surfaceFinish,
        };
        nextFaceMaterials[newFaceId2] = {
          materialId: baseBrep.materialId,
          surfaceFinish: baseBrep.surfaceFinish,
        };
      }
    }

      return {
        solid: {
          ...baseBrep,
          vertices: verts,
          faces: nextFaces,
          faceMaterials: nextFaceMaterials,
        },
        didSplit: true,
        splitEdge: [idxA, idxB],
        splitFaceIds: [newFaceId1, newFaceId2],
      };
    }
  }

  return { solid, didSplit: false };
}

/**
 * Splits planar face(s) of a box or B-Rep solid when a drawn line (p1Local -> p2Local)
 * crosses a single face edge-to-edge OR spans across multiple coplanar sub-faces at once.
 * Inserts split vertices cleanly into adjacent faces as well so boundary edges halve cleanly.
 */
export function trySplitSolidFaceBySegment(
  solid: CadSolid,
  p1Local: CadVec3,
  p2Local: CadVec3,
  stamp = Date.now()
): {
  solid: CadSolid;
  didSplit: boolean;
  splitEdge?: [number, number];
  splitFaceIds?: string[];
} {
  const singleRes = trySingleSolidFaceSplit(solid, p1Local, p2Local, stamp);
  if (singleRes.didSplit) {
    return singleRes;
  }

  if (solid.isHole) return { solid, didSplit: false };
  const baseBrep =
    solid.kind === "box"
      ? boxToBRep(solid)
      : solid.kind === "brep"
      ? solid
      : null;
  if (!baseBrep || baseBrep.faces.length < 2) return { solid, didSplit: false };

  const segLen = Math.hypot(
    p2Local.x - p1Local.x,
    p2Local.y - p1Local.y,
    p2Local.z - p1Local.z
  );
  if (segLen < 3.0) return { solid, didSplit: false };

  // Group coplanar faces matching both p1Local and p2Local
  const coplanarGroups: Array<{ fn: CadVec3; refPt: CadVec3; faces: CadBRepFace[] }> = [];
  for (const f of baseBrep.faces) {
    if (f.vertexIndices.length < 3) continue;
    const fn = normalizeCadVec(f.normal);
    const refPt = baseBrep.vertices[f.vertexIndices[0]];
    if (!refPt) continue;
    const d1 = Math.abs(dotCadVec(subCadVec(p1Local, refPt), fn));
    const d2 = Math.abs(dotCadVec(subCadVec(p2Local, refPt), fn));
    if (d1 > 2.2 || d2 > 2.2) continue;

    let grp = coplanarGroups.find(
      (g) =>
        dotCadVec(g.fn, fn) >= 0.96 &&
        Math.abs(dotCadVec(subCadVec(refPt, g.refPt), g.fn)) <= 2.2
    );
    if (!grp) {
      grp = { fn, refPt, faces: [] };
      coplanarGroups.push(grp);
    }
    grp.faces.push(f);
  }

  for (const grp of coplanarGroups) {
    if (grp.faces.length < 2) continue;
    const projectToPlane = (p: CadVec3): CadVec3 => {
      const dist = dotCadVec(subCadVec(p, grp.refPt), grp.fn);
      return {
        x: p.x - grp.fn.x * dist,
        y: p.y - grp.fn.y * dist,
        z: p.z - grp.fn.z * dist,
      };
    };
    const p1P = projectToPlane(p1Local);
    const p2P = projectToPlane(p2Local);
    const uVec = subCadVec(p2P, p1P);
    const a = dotCadVec(uVec, uVec);
    if (a < 9.0) continue;

    const tHits: number[] = [0, 1];
    for (const f of grp.faces) {
      const m = f.vertexIndices.length;
      for (let k = 0; k < m; k++) {
        const pa = baseBrep.vertices[f.vertexIndices[k]];
        const pb = baseBrep.vertices[f.vertexIndices[(k + 1) % m]];
        if (!pa || !pb) continue;

        // Vertex proximity
        const tVert = Math.max(0, Math.min(1, dotCadVec(subCadVec(pa, p1P), uVec) / a));
        const projVert = {
          x: p1P.x + uVec.x * tVert,
          y: p1P.y + uVec.y * tVert,
          z: p1P.z + uVec.z * tVert,
        };
        if (Math.hypot(pa.x - projVert.x, pa.y - projVert.y, pa.z - projVert.z) <= 2.2) {
          tHits.push(tVert);
        }

        // Edge crossing
        const vVec = subCadVec(pb, pa);
        const c = dotCadVec(vVec, vVec);
        if (c < 1e-4) continue;
        const w0 = subCadVec(p1P, pa);
        const b = dotCadVec(uVec, vVec);
        const d = dotCadVec(uVec, w0);
        const e = dotCadVec(vVec, w0);
        const denom = a * c - b * b;
        if (denom > 1e-3) {
          const sc = (b * e - c * d) / denom;
          const tc = (a * e - b * d) / denom;
          if (sc >= -0.025 && sc <= 1.025 && tc >= -0.025 && tc <= 1.025) {
            const scClamped = Math.max(0, Math.min(1, sc));
            const tcClamped = Math.max(0, Math.min(1, tc));
            const ptOnNew = {
              x: p1P.x + uVec.x * scClamped,
              y: p1P.y + uVec.y * scClamped,
              z: p1P.z + uVec.z * scClamped,
            };
            const ptOnEdge = {
              x: pa.x + vVec.x * tcClamped,
              y: pa.y + vVec.y * tcClamped,
              z: pa.z + vVec.z * tcClamped,
            };
            if (
              Math.hypot(
                ptOnNew.x - ptOnEdge.x,
                ptOnNew.y - ptOnEdge.y,
                ptOnNew.z - ptOnEdge.z
              ) <= 2.4
            ) {
              tHits.push(scClamped);
            }
          }
        }
      }
    }

    tHits.sort((x, y) => x - y);
    const spanPts: CadVec3[] = [];
    for (const t of tHits) {
      const pt = {
        x: p1P.x + uVec.x * t,
        y: p1P.y + uVec.y * t,
        z: p1P.z + uVec.z * t,
      };
      const prev = spanPts[spanPts.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z) > 1.5) {
        spanPts.push(pt);
      }
    }
    if (spanPts.length < 2) continue;

    let curSolid: CadSolid = solid;
    let anySplit = false;
    let lastEdge: [number, number] | undefined;
    const allSplitFaceIds: string[] = [];

    for (let i = 0; i < spanPts.length - 1; i++) {
      const spA = spanPts[i];
      const spB = spanPts[i + 1];
      if (Math.hypot(spB.x - spA.x, spB.y - spA.y, spB.z - spA.z) < 3.0) continue;
      const subRes = trySingleSolidFaceSplit(curSolid, spA, spB, stamp);
      if (subRes.didSplit) {
        curSolid = subRes.solid;
        anySplit = true;
        if (subRes.splitEdge) lastEdge = subRes.splitEdge;
        if (subRes.splitFaceIds) allSplitFaceIds.push(...subRes.splitFaceIds);
      }
    }

    if (anySplit) {
      return {
        solid: curSolid,
        didSplit: true,
        splitEdge: lastEdge,
        splitFaceIds: allSplitFaceIds,
      };
    }
  }

  return { solid, didSplit: false };
}

/**
 * Splits a single planar face of a solid along a multi-segment open sketch chain
 * (e.g. L-cut or U-cut) whose endpoints both land on boundaries of that solid face.
 * Halves any touched solid boundary edges in adjacent faces and returns consumed line IDs.
 */
export function trySplitSolidFaceBySketchChain(
  solid: CadSolid,
  scopedSketchLines: CadSketchLine[],
  triggerLineIds: string[],
  stamp = Date.now()
): {
  solid: CadSolid;
  didSplit: boolean;
  consumedLineIds: string[];
  splitEdge?: [number, number];
  planeNormal?: CadVec3;
  planePoint?: CadVec3;
} {
  if (solid.isHole || triggerLineIds.length === 0) {
    return { solid, didSplit: false, consumedLineIds: [] };
  }
  const baseBrep =
    solid.kind === "box"
      ? boxToBRep(solid)
      : solid.kind === "brep"
      ? {
          ...solid,
          vertices: solid.vertices.map((v) => ({ ...v })),
          faces: solid.faces.map((f) => ({
            ...f,
            vertexIndices: [...f.vertexIndices],
            normal: { ...f.normal },
          })),
        }
      : null;
  if (!baseBrep || scopedSketchLines.length < 2) {
    return { solid, didSplit: false, consumedLineIds: [] };
  }

  const triggerSet = new Set(triggerLineIds);
  const ptClusterKey = (p: CadVec3) =>
    `${Math.round(p.x * 2) / 2}_${Math.round(p.y * 2) / 2}_${Math.round(p.z * 2) / 2}`;

  const adj = new Map<string, Array<{ line: CadSketchLine; otherPt: CadVec3; otherKey: string }>>();
  for (const l of scopedSketchLines) {
    if (l.hidden) continue;
    const len = Math.hypot(l.p2.x - l.p1.x, l.p2.y - l.p1.y, l.p2.z - l.p1.z);
    if (len < 1.5) continue;
    const k1 = ptClusterKey(l.p1);
    const k2 = ptClusterKey(l.p2);
    if (k1 === k2) continue;
    const a1 = adj.get(k1) ?? [];
    a1.push({ line: l, otherPt: l.p2, otherKey: k2 });
    adj.set(k1, a1);
    const a2 = adj.get(k2) ?? [];
    a2.push({ line: l, otherPt: l.p1, otherKey: k1 });
    adj.set(k2, a2);
  }

  for (let fIdx = 0; fIdx < baseBrep.faces.length; fIdx++) {
    const f = baseBrep.faces[fIdx];
    if (f.vertexIndices.length < 3) continue;
    const facePts = f.vertexIndices.map((vi) => baseBrep.vertices[vi]);
    const fn = normalizeCadVec(f.normal);
    const v0 = facePts[0];

    const onPlaneAndInsideOrBoundary = (p: CadVec3) => {
      if (Math.abs(dotCadVec(subCadVec(p, v0), fn)) > 2.2) return false;
      return isPointInsidePolygon3D(p, facePts, fn, 2.6);
    };

    const trigLinesOnFace = scopedSketchLines.filter(
      (l) =>
        !l.hidden &&
        triggerSet.has(l.id) &&
        onPlaneAndInsideOrBoundary(l.p1) &&
        onPlaneAndInsideOrBoundary(l.p2)
    );
    if (trigLinesOnFace.length === 0) continue;

    // Explore simple paths passing through at least one trigger line where both ends hit boundary of face f
    type PathState = {
      pts: CadVec3[];
      keys: string[];
      lines: CadSketchLine[];
    };

    const growPaths = (seed: CadSketchLine): PathState[] => {
      const results: PathState[] = [];
      const queue: PathState[] = [
        {
          pts: [seed.p1, seed.p2],
          keys: [ptClusterKey(seed.p1), ptClusterKey(seed.p2)],
          lines: [seed],
        },
      ];
      let iters = 0;
      while (queue.length > 0 && iters < 200) {
        iters++;
        const cur = queue.shift()!;
        const startPt = cur.pts[0];
        const endPt = cur.pts[cur.pts.length - 1];
        const startHit = findSolidFaceBoundaryHit(startPt, f, baseBrep.vertices, 2.6);
        const endHit = findSolidFaceBoundaryHit(endPt, f, baseBrep.vertices, 2.6);
        if (cur.lines.length >= 2 && startHit && endHit) {
          results.push(cur);
        }
        if (cur.lines.length >= 12) continue;

        // Extend forward from end if not yet terminated on boundary (or allow extending along interior)
        if (!endHit || cur.lines.length === 1) {
          const nexts = adj.get(cur.keys[cur.keys.length - 1]) ?? [];
          for (const nx of nexts) {
            if (cur.lines.some((ln) => ln.id === nx.line.id)) continue;
            if (cur.keys.includes(nx.otherKey)) continue;
            if (!onPlaneAndInsideOrBoundary(nx.otherPt)) continue;
            const segMid = {
              x: (endPt.x + nx.otherPt.x) * 0.5,
              y: (endPt.y + nx.otherPt.y) * 0.5,
              z: (endPt.z + nx.otherPt.z) * 0.5,
            };
            if (!isPointInsidePolygon3D(segMid, facePts, fn, 0.25)) continue;
            queue.push({
              pts: [...cur.pts, nx.otherPt],
              keys: [...cur.keys, nx.otherKey],
              lines: [...cur.lines, nx.line],
            });
          }
        }
        // Extend backward from start if not yet terminated on boundary
        if (!startHit || cur.lines.length === 1) {
          const prevs = adj.get(cur.keys[0]) ?? [];
          for (const pv of prevs) {
            if (cur.lines.some((ln) => ln.id === pv.line.id)) continue;
            if (cur.keys.includes(pv.otherKey)) continue;
            if (!onPlaneAndInsideOrBoundary(pv.otherPt)) continue;
            const segMid = {
              x: (startPt.x + pv.otherPt.x) * 0.5,
              y: (startPt.y + pv.otherPt.y) * 0.5,
              z: (startPt.z + pv.otherPt.z) * 0.5,
            };
            if (!isPointInsidePolygon3D(segMid, facePts, fn, 0.25)) continue;
            queue.push({
              pts: [pv.otherPt, ...cur.pts],
              keys: [pv.otherKey, ...cur.keys],
              lines: [pv.line, ...cur.lines],
            });
          }
        }
      }
      return results;
    };

    for (const seed of trigLinesOnFace) {
      const candidates = growPaths(seed);
      candidates.sort((a, b) => a.lines.length - b.lines.length);
      for (const cand of candidates) {
        const hit1 = findSolidFaceBoundaryHit(cand.pts[0], f, baseBrep.vertices, 2.6);
        const hit2 = findSolidFaceBoundaryHit(
          cand.pts[cand.pts.length - 1],
          f,
          baseBrep.vertices,
          2.6
        );
        if (!hit1 || !hit2) continue;
        if (
          Math.hypot(
            hit2.point.x - hit1.point.x,
            hit2.point.y - hit1.point.y,
            hit2.point.z - hit1.point.z
          ) < 3.0
        ) {
          continue;
        }
        // Interior vertices must strictly lie inside face f (not riding along boundary)
        const interiorPts = cand.pts.slice(1, -1);
        if (interiorPts.length === 0) continue;
        const interiorStrictlyInside = interiorPts.every(
          (ip) =>
            minDistToClosedLoop3D(ip, facePts) > 0.6 &&
            isPointInsidePolygon3D(ip, facePts, fn, 0.05)
        );
        if (!interiorStrictlyInside) continue;

        const verts = [...baseBrep.vertices];
        const nextFaces = baseBrep.faces.map((face) => ({
          ...face,
          vertexIndices: [...face.vertexIndices],
          normal: { ...face.normal },
        }));
        const targetF = nextFaces[fIdx];

        let idxA: number;
        if (hit1.kind === "vertex") {
          idxA = hit1.vIdx;
        } else {
          idxA = verts.length;
          verts.push(hit1.point);
        }

        let idxB: number;
        if (hit2.kind === "vertex") {
          idxB = hit2.vIdx;
        } else {
          idxB = verts.length;
          verts.push(hit2.point);
        }

        const midVertIndices: number[] = [];
        for (const ip of interiorPts) {
          const mIdx = verts.length;
          verts.push({ ...ip });
          midVertIndices.push(mIdx);
        }

        const origVerts = [...targetF.vertexIndices];
        const expandedLoop: number[] = [];
        for (let k = 0; k < origVerts.length; k++) {
          const a = origVerts[k];
          const b = origVerts[(k + 1) % origVerts.length];
          expandedLoop.push(a);

          const onThisEdge: Array<{ idx: number; t: number }> = [];
          const ab = subCadVec(verts[b], verts[a]);
          const abLenSq = dotCadVec(ab, ab) || 1;
          if (hit1.kind === "edge" && hit1.edgePos === k) {
            onThisEdge.push({
              idx: idxA,
              t: dotCadVec(subCadVec(verts[idxA], verts[a]), ab) / abLenSq,
            });
          }
          if (hit2.kind === "edge" && hit2.edgePos === k) {
            onThisEdge.push({
              idx: idxB,
              t: dotCadVec(subCadVec(verts[idxB], verts[a]), ab) / abLenSq,
            });
          }
          onThisEdge.sort((x, y) => x.t - y.t);
          for (const item of onThisEdge) expandedLoop.push(item.idx);
        }

        if (hit1.kind === "edge") {
          insertVertIntoEdgeOfNeighborFaces(
            hit1.edgeA,
            hit1.edgeB,
            idxA,
            targetF.id,
            nextFaces
          );
        }
        if (hit2.kind === "edge") {
          insertVertIntoEdgeOfNeighborFaces(
            hit2.edgeA,
            hit2.edgeB,
            idxB,
            targetF.id,
            nextFaces
          );
        }

        const posA = expandedLoop.indexOf(idxA);
        const posB = expandedLoop.indexOf(idxB);
        if (posA === -1 || posB === -1 || posA === posB) continue;

        const arcAB: number[] = [];
        for (let i = posA; ; i = (i + 1) % expandedLoop.length) {
          arcAB.push(expandedLoop[i]);
          if (i === posB) break;
        }
        const arcBA: number[] = [];
        for (let i = posB; ; i = (i + 1) % expandedLoop.length) {
          arcBA.push(expandedLoop[i]);
          if (i === posA) break;
        }

        const loop1 = [...arcAB, ...[...midVertIndices].reverse()];
        const loop2 = [...arcBA, ...midVertIndices];
        if (loop1.length < 3 || loop2.length < 3) continue;

        const pts1 = loop1.map((vi) => verts[vi]);
        const pts2 = loop2.map((vi) => verts[vi]);
        const n1 = computePolygonNormal(pts1);
        const n2 = computePolygonNormal(pts2);
        if (computePolygon3DArea(pts1, n1) < 2 || computePolygon3DArea(pts2, n2) < 2) {
          continue;
        }

        const newFaceId1 = targetF.id;
        const newFaceId2 = `${targetF.id}_sp_${stamp}_${++solidSplitFaceCounter}`;
        nextFaces.splice(
          fIdx,
          1,
          { id: newFaceId1, vertexIndices: loop1, normal: n1 },
          { id: newFaceId2, vertexIndices: loop2, normal: n2 }
        );

        const nextFaceMaterials = baseBrep.faceMaterials ? { ...baseBrep.faceMaterials } : undefined;
        if (nextFaceMaterials) {
          const oldFaceMat = nextFaceMaterials[targetF.id];
          if (oldFaceMat) {
            nextFaceMaterials[newFaceId1] = { ...oldFaceMat };
            nextFaceMaterials[newFaceId2] = { ...oldFaceMat };
          } else if (baseBrep.hasCustomMaterial) {
            nextFaceMaterials[newFaceId1] = {
              materialId: baseBrep.materialId,
              surfaceFinish: baseBrep.surfaceFinish,
            };
            nextFaceMaterials[newFaceId2] = {
              materialId: baseBrep.materialId,
              surfaceFinish: baseBrep.surfaceFinish,
            };
          }
        }

        return {
          solid: {
            ...baseBrep,
            vertices: verts,
            faces: nextFaces,
            faceMaterials: nextFaceMaterials,
          },
          didSplit: true,
          consumedLineIds: cand.lines.map((ln) => ln.id),
          splitEdge: [idxA, midVertIndices[0]],
          planeNormal: fn,
          planePoint: v0,
        };
      }
    }
  }

  return { solid, didSplit: false, consumedLineIds: [] };
}

/**
 * Deletes an interior split edge (vIdxA, vIdxB) on a B-Rep solid by merging its two
 * coplanar adjacent faces back into a single face while preserving per-face materials.
 */
export function deleteCoplanarSolidEdge(
  solid: CadSolid,
  vIdxA: number,
  vIdxB: number
): { solid: CadSolid; deleted: boolean; reason?: string } {
  if (solid.kind !== "brep") {
    return {
      solid,
      deleted: false,
      reason: "Außenkanten eines geschlossenen Quaders/Körpers können nicht einzeln gelöscht werden.",
    };
  }

  const incIndices: number[] = [];
  for (let i = 0; i < solid.faces.length; i++) {
    if (faceContainsDirectedOrUndirectedEdge(solid.faces[i].vertexIndices, vIdxA, vIdxB)) {
      incIndices.push(i);
    }
  }
  if (incIndices.length !== 2) {
    return {
      solid,
      deleted: false,
      reason: "Kante ist nicht genau zwischen zwei Flächen geteilt.",
    };
  }

  const f1 = solid.faces[incIndices[0]];
  const f2 = solid.faces[incIndices[1]];
  const n1 = normalizeCadVec(f1.normal);
  const n2 = normalizeCadVec(f2.normal);
  const isSplitFacePair = f1.id.includes("_sp_") || f2.id.includes("_sp_");
  if (dotCadVec(n1, n2) < (isSplitFacePair ? 0.94 : 0.965)) {
    return {
      solid,
      deleted: false,
      reason:
        "3D-Außenkanten können nicht einzeln gelöscht werden (nur Teilungslinien auf derselben Fläche oder Skizzierlinien).",
    };
  }

  const findDirectedPos = (verts: number[], startV: number, endV: number): number => {
    const m = verts.length;
    for (let i = 0; i < m; i++) {
      if (verts[i] === startV && verts[(i + 1) % m] === endV) return i;
    }
    return -1;
  };

  let p1 = findDirectedPos(f1.vertexIndices, vIdxA, vIdxB);
  let p2 = findDirectedPos(f2.vertexIndices, vIdxB, vIdxA);
  if (p1 === -1 || p2 === -1) {
    p1 = findDirectedPos(f1.vertexIndices, vIdxB, vIdxA);
    p2 = findDirectedPos(f2.vertexIndices, vIdxA, vIdxB);
  }
  if (p1 === -1 || p2 === -1) {
    return { solid, deleted: false, reason: "Kantenorientierung konnte nicht zusammengeführt werden." };
  }

  // Merge f1 and f2 by splicing across the shared edge: walk f1 from (p1+1) to p1, then f2 from (p2+1) to p2
  const m1 = f1.vertexIndices.length;
  const m2 = f2.vertexIndices.length;
  const mergedRaw: number[] = [];
  for (let k = 1; k < m1; k++) {
    mergedRaw.push(f1.vertexIndices[(p1 + k) % m1]);
  }
  for (let k = 1; k < m2; k++) {
    mergedRaw.push(f2.vertexIndices[(p2 + k) % m2]);
  }

  // Remove consecutive duplicate indices and check collinear midpoint vertices cleanly
  const dedup: number[] = [];
  for (const vi of mergedRaw) {
    if (dedup.length === 0 || dedup[dedup.length - 1] !== vi) {
      dedup.push(vi);
    }
  }
  if (dedup.length > 2 && dedup[0] === dedup[dedup.length - 1]) {
    dedup.pop();
  }
  if (dedup.length < 3) {
    return { solid, deleted: false, reason: "Zusammengeführte Fläche wäre entartet." };
  }

  const mergedFace: CadBRepFace = {
    id: f1.id,
    vertexIndices: dedup,
    normal: computePolygonNormal(dedup.map((vi) => solid.vertices[vi])),
    ...(f1.surfaceGroupId && f1.surfaceGroupId === f2.surfaceGroupId
      ? { surfaceGroupId: f1.surfaceGroupId }
      : {}),
  };

  const nextFaces: CadBRepFace[] = [];
  for (let i = 0; i < solid.faces.length; i++) {
    if (i === incIndices[0]) {
      nextFaces.push(mergedFace);
    } else if (i !== incIndices[1]) {
      nextFaces.push(solid.faces[i]);
    }
  }

  const nextFaceMats = solid.faceMaterials ? { ...solid.faceMaterials } : undefined;
  if (nextFaceMats) {
    if (!nextFaceMats[mergedFace.id] && nextFaceMats[f2.id]) {
      nextFaceMats[mergedFace.id] = { ...nextFaceMats[f2.id] };
    }
    delete nextFaceMats[f2.id];
  }

  // Clean up collinear midpoint vertices (created during face split on neighbor edges)
  const cleanupVert = (targetV: number, facesList: CadBRepFace[]) => {
    const touching = facesList.filter((fc) => fc.vertexIndices.includes(targetV));
    if (touching.length === 0) return;
    const allCollinear = touching.every((fc) => {
      const vi = fc.vertexIndices;
      const pos = vi.indexOf(targetV);
      if (pos === -1 || vi.length <= 3) return false;
      const pPrev = solid.vertices[vi[(pos - 1 + vi.length) % vi.length]];
      const pCur = solid.vertices[targetV];
      const pNext = solid.vertices[vi[(pos + 1) % vi.length]];
      if (!pPrev || !pCur || !pNext) return false;
      const d1 = normalizeCadVec(subCadVec(pCur, pPrev));
      const d2 = normalizeCadVec(subCadVec(pNext, pCur));
      return dotCadVec(d1, d2) > 0.9992;
    });
    if (allCollinear) {
      for (const fc of touching) {
        fc.vertexIndices = fc.vertexIndices.filter((x) => x !== targetV);
      }
    }
  };
  cleanupVert(vIdxA, nextFaces);
  cleanupVert(vIdxB, nextFaces);

  return {
    solid: {
      ...solid,
      faces: nextFaces,
      faceMaterials: nextFaceMats,
    },
    deleted: true,
  };
}

/**
 * Intersects an infinite 3D line `P(t) = pt + t * unitAxis` with all faces of a Box or B-Rep solid.
 * Returns `[minT, maxT]` entry/exit parameters along `unitAxis`, or null if the ray misses the solid.
 */
export function intersectVerticalLineWithBRep(
  pt: CadVec3,
  unitAxis: CadVec3,
  solid: CadSolidBox | CadSolidBRep
): { minT: number; maxT: number } | null {
  const brep = solid.kind === "box" ? boxToBRep(solid) : solid;
  let minT = Infinity;
  let maxT = -Infinity;

  for (const f of brep.faces) {
    if (f.vertexIndices.length < 3) continue;
    const polyPts = f.vertexIndices.map((idx) => brep.vertices[idx]).filter(Boolean);
    if (polyPts.length < 3) continue;
    const fn = normalizeCadVec(f.normal);
    const denom = dotCadVec(unitAxis, fn);
    if (Math.abs(denom) < 1e-4) continue;
    const t = dotCadVec(subCadVec(polyPts[0], pt), fn) / denom;
    const hitPt: CadVec3 = {
      x: pt.x + unitAxis.x * t,
      y: pt.y + unitAxis.y * t,
      z: pt.z + unitAxis.z * t,
    };
    if (isPointInsidePolygon3D(hitPt, polyPts, fn, 0.15)) {
      minT = Math.min(minT, t);
      maxT = Math.max(maxT, t);
    }
  }

  if (!Number.isFinite(minT) || !Number.isFinite(maxT)) return null;
  return { minT, maxT };
}

/**
 * Automatically extends cylindrical bores (`isHole === true`) whenever their host Box/B-Rep solid
 * is pulled upward (e.g. a split roof ridge raised above the original board thickness) or pushed thinner,
 * so through-holes remain cleanly open across sloped/raised roof faces and blind holes track the new roof height!
 */
export function extendBoresForHostSolids(
  solids: CadSolid[],
  targetCompDefId?: string
): CadSolid[] {
  const hostSolids = solids.filter(
    (s): s is CadSolidBox | CadSolidBRep =>
      !s.isHole &&
      (s.kind === "box" || s.kind === "brep") &&
      (targetCompDefId === undefined || s.componentDefId === targetCompDefId)
  );
  if (hostSolids.length === 0) return solids;

  let changed = false;
  const nextSolids = solids.map((s) => {
    if (s.kind !== "cylinder" || !s.isHole) return s;
    if (targetCompDefId !== undefined && s.componentDefId !== targetCompDefId) return s;

    const matchedHosts = hostSolids.filter((h) => h.componentDefId === s.componentDefId);
    if (matchedHosts.length === 0) return s;

    const { n: hn, u, v } = cadOrthonormalBasis(s.normal);
    const samplePts: CadVec3[] = [s.center];
    const r = Math.max(0.2, s.radiusMm * 0.96);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const cos = Math.cos(a) * r;
      const sin = Math.sin(a) * r;
      samplePts.push({
        x: s.center.x + u.x * cos + v.x * sin,
        y: s.center.y + u.y * cos + v.y * sin,
        z: s.center.z + u.z * cos + v.z * sin,
      });
    }

    let hitMinT = Infinity;
    let hitMaxT = -Infinity;
    for (const host of matchedHosts) {
      const hb = getSolidLocalBounds(host);
      const b = getSolidLocalBounds(s);
      if (
        b.maxX < hb.minX - 2 ||
        b.minX > hb.maxX + 2 ||
        b.maxY < hb.minY - 2 ||
        b.minY > hb.maxY + 2
      ) {
        continue;
      }
      for (const sp of samplePts) {
        const res = intersectVerticalLineWithBRep(sp, hn, host);
        if (res) {
          hitMinT = Math.min(hitMinT, res.minT);
          hitMaxT = Math.max(hitMaxT, res.maxT);
        }
      }
    }

    if (!Number.isFinite(hitMinT) || !Number.isFinite(hitMaxT) || hitMaxT - hitMinT < 0.5) {
      return s;
    }

    let newBaseT = 0;
    let newTopT = s.heightMm;

    if (s.isThrough) {
      const preserveInsetStart = s.id.startsWith("hole-clr-") || hitMinT < -0.5;
      newBaseT = preserveInsetStart ? Math.max(hitMinT, 0) : hitMinT;
      newTopT = hitMaxT;
    } else {
      // Blind hole: if top entry is pushed higher (e.g. roof ridge raised), extend upward to clear slope;
      // floor base stays intact unless host shrunk below base.
      newBaseT = hitMinT > 0 ? hitMinT : 0;
      newTopT = hitMaxT > s.heightMm ? hitMaxT : s.heightMm;
    }

    const newH = Math.max(0.5, newTopT - newBaseT);
    const baseShift = Math.abs(newBaseT);
    const heightDiff = Math.abs(newH - s.heightMm);
    if (baseShift < 0.05 && heightDiff < 0.05) return s;

    changed = true;
    return {
      ...s,
      center: {
        x: s.center.x + hn.x * newBaseT,
        y: s.center.y + hn.y * newBaseT,
        z: s.center.z + hn.z * newBaseT,
      },
      heightMm: newH,
    };
  });

  return changed ? nextSolids : solids;
}

// ============================================================================
// CYLINDRICAL BORE-TO-BORE 3D SADDLE INTERSECTION & CLIPPING
// ============================================================================

function signedDistToHoleCylinderWorld(
  pt: CadVec3,
  hole: CadSolidCylinder,
  holeOffset: CadVec3
): number {
  const hn = normalizeCadVec(hole.normal);
  const cWorld = addCadVec(hole.center, holeOffset);
  const rel = subCadVec(pt, cWorld);
  const ax = dotCadVec(rel, hn);
  const radial = Math.hypot(rel.x - hn.x * ax, rel.y - hn.y * ax, rel.z - hn.z * ax);
  const radialSdf = radial - Math.max(0.2, hole.radiusMm);
  const axialMargin =
    ax < -0.08 ? -0.08 - ax : ax > hole.heightMm + 0.08 ? ax - (hole.heightMm + 0.08) : 0;
  return axialMargin > 0 ? Math.max(radialSdf, axialMargin) : radialSdf;
}

/**
 * Checks whether two cylindrical bores intersect in 3D world space.
 */
export function doHoleCylindersIntersect(
  a: CadSolidCylinder,
  offA: CadVec3,
  b: CadSolidCylinder,
  offB: CadVec3
): boolean {
  const sampleTest = (cyl: CadSolidCylinder, off: CadVec3, other: CadSolidCylinder, otherOff: CadVec3) => {
    const { n, u, v } = cadOrthonormalBasis(cyl.normal);
    const r = Math.max(0.2, cyl.radiusMm);
    const cBase = addCadVec(cyl.center, off);
    const ringCount = 16;
    const axSteps = 12;
    for (let k = 0; k <= axSteps; k++) {
      const t = (k / axSteps) * cyl.heightMm;
      for (let i = 0; i < ringCount; i++) {
        const ang = (i / ringCount) * Math.PI * 2;
        const cos = Math.cos(ang) * r;
        const sin = Math.sin(ang) * r;
        const p: CadVec3 = {
          x: cBase.x + u.x * cos + v.x * sin + n.x * t,
          y: cBase.y + u.y * cos + v.y * sin + n.y * t,
          z: cBase.z + u.z * cos + v.z * sin + n.z * t,
        };
        if (signedDistToHoleCylinderWorld(p, other, otherOff) < -0.05) {
          return true;
        }
      }
      // Also check centerline sample
      const cp: CadVec3 = {
        x: cBase.x + n.x * t,
        y: cBase.y + n.y * t,
        z: cBase.z + n.z * t,
      };
      if (signedDistToHoleCylinderWorld(cp, other, otherOff) < -0.05) {
        return true;
      }
    }
    return false;
  };
  return sampleTest(a, offA, b, offB) || sampleTest(b, offB, a, offA);
}

/**
 * Splits a triangle against SDF = 0 (where d < 0 means INSIDE blocking crossing hole).
 * Emits outer (>= 0) triangles, inner (< 0) remnant triangles, and exact 3D saddle seam segments.
 */
function clipTriangleAgainstHoleSdf(
  pts: [CadVec3, CadVec3, CadVec3],
  norms: [CadVec3, CadVec3, CadVec3],
  ds: [number, number, number],
  outerPos: number[],
  outerNorm: number[],
  innerPos: number[],
  seamPos: number[]
) {
  const inside = [ds[0] < 0, ds[1] < 0, ds[2] < 0];
  const inCount = (inside[0] ? 1 : 0) + (inside[1] ? 1 : 0) + (inside[2] ? 1 : 0);

  const pushTri = (arrPos: number[], arrNorm: number[] | null, a: CadVec3, b: CadVec3, c: CadVec3, na: CadVec3, nb: CadVec3, nc: CadVec3) => {
    arrPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    if (arrNorm) arrNorm.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
  };

  if (inCount === 0) {
    pushTri(outerPos, outerNorm, pts[0], pts[1], pts[2], norms[0], norms[1], norms[2]);
    return;
  }
  if (inCount === 3) {
    pushTri(innerPos, null, pts[0], pts[1], pts[2], norms[0], norms[1], norms[2]);
    return;
  }

  const interpPt = (i: number, j: number): { p: CadVec3; n: CadVec3 } => {
    const denom = ds[i] - ds[j];
    const t = Math.abs(denom) < 1e-8 ? 0.5 : Math.max(0, Math.min(1, ds[i] / denom));
    return {
      p: {
        x: pts[i].x + (pts[j].x - pts[i].x) * t,
        y: pts[i].y + (pts[j].y - pts[i].y) * t,
        z: pts[i].z + (pts[j].z - pts[i].z) * t,
      },
      n: normalizeCadVec({
        x: norms[i].x + (norms[j].x - norms[i].x) * t,
        y: norms[i].y + (norms[j].y - norms[i].y) * t,
        z: norms[i].z + (norms[j].z - norms[i].z) * t,
      }),
    };
  };

  if (inCount === 1) {
    // 1 vertex inside, 2 vertices outside
    const i0 = inside[0] ? 0 : inside[1] ? 1 : 2;
    const i1 = (i0 + 1) % 3;
    const i2 = (i0 + 2) % 3;
    const q1 = interpPt(i0, i1);
    const q2 = interpPt(i0, i2);
    pushTri(innerPos, null, pts[i0], q1.p, q2.p, norms[i0], q1.n, q2.n);
    pushTri(outerPos, outerNorm, q1.p, pts[i1], pts[i2], q1.n, norms[i1], norms[2 === i2 ? 2 : i2]);
    pushTri(outerPos, outerNorm, q1.p, pts[i2], q2.p, q1.n, norms[i2], q2.n);
    seamPos.push(q1.p.x, q1.p.y, q1.p.z, q2.p.x, q2.p.y, q2.p.z);
  } else {
    // 2 vertices inside, 1 vertex outside
    const o0 = !inside[0] ? 0 : !inside[1] ? 1 : 2;
    const o1 = (o0 + 1) % 3;
    const o2 = (o0 + 2) % 3;
    const q1 = interpPt(o0, o1);
    const q2 = interpPt(o0, o2);
    pushTri(outerPos, outerNorm, pts[o0], q1.p, q2.p, norms[o0], q1.n, q2.n);
    pushTri(innerPos, null, q1.p, pts[o1], pts[o2], q1.n, norms[o1], norms[o2]);
    pushTri(innerPos, null, q1.p, pts[o2], q2.p, q1.n, norms[o2], q2.n);
    seamPos.push(q1.p.x, q1.p.y, q1.p.z, q2.p.x, q2.p.y, q2.p.z);
  }
}

export function clipCylinderAgainstHoleCylinders(
  cyl: CadSolidCylinder,
  offset: CadVec3,
  hostSolids: Array<CadSolidBox | CadSolidBRep>,
  blockingHoles: Array<{ hole: CadSolidCylinder; offset: CadVec3 }>,
  radialSteps = 48,
  axialStepsOverride?: number
): {
  outerPositions: number[];
  outerNormals: number[];
  innerPositions: number[];
  seamPositions: number[];
  topRingPts: CadVec3[];
  botRingPts: CadVec3[];
} {
  const steps = radialSteps;
  const axSteps = axialStepsOverride ?? (blockingHoles.length > 0 ? 28 : 1);
  const r = Math.max(0.4, cyl.radiusMm);
  const { n: hn, u, v } = cadOrthonormalBasis(cyl.normal);
  const botPts: CadVec3[] = [];
  const topPts: CadVec3[] = [];
  const radDirs: CadVec3[] = [];

  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const radDir: CadVec3 = {
      x: u.x * cos + v.x * sin,
      y: u.y * cos + v.y * sin,
      z: u.z * cos + v.z * sin,
    };
    radDirs.push(radDir);
    const rimLocal: CadVec3 = {
      x: cyl.center.x + radDir.x * r,
      y: cyl.center.y + radDir.y * r,
      z: cyl.center.z + radDir.z * r,
    };

    let tMin = Infinity;
    let tMax = -Infinity;
    for (const host of hostSolids) {
      const res = intersectVerticalLineWithBRep(rimLocal, hn, host);
      if (res) {
        tMin = Math.min(tMin, res.minT);
        tMax = Math.max(tMax, res.maxT);
      }
    }

    let tBot = 0;
    let tTop = cyl.heightMm;
    if (Number.isFinite(tMin) && Number.isFinite(tMax) && tMax > tMin + 0.3) {
      // Preserve intentional countersink offset below outer surface for hole-clr-* or deeply inset through-bores
      const preserveInsetStart = cyl.id.startsWith("hole-clr-") || tMin < -0.5;
      tBot = cyl.isThrough ? (preserveInsetStart ? Math.max(tMin, 0) : tMin) : 0;
      tTop = cyl.isThrough ? tMax : Math.min(Math.max(tMax, 0.5), cyl.heightMm);
    }

    botPts.push({
      x: rimLocal.x + hn.x * tBot + offset.x,
      y: rimLocal.y + hn.y * tBot + offset.y,
      z: rimLocal.z + hn.z * tBot + offset.z,
    });
    topPts.push({
      x: rimLocal.x + hn.x * tTop + offset.x,
      y: rimLocal.y + hn.y * tTop + offset.y,
      z: rimLocal.z + hn.z * tTop + offset.z,
    });
  }

  const evalSdf = (p: CadVec3): number => {
    let minD = Infinity;
    for (const bh of blockingHoles) {
      const d = signedDistToHoleCylinderWorld(p, bh.hole, bh.offset);
      if (d < minD) minD = d;
    }
    return minD;
  };

  const outerPositions: number[] = [];
  const outerNormals: number[] = [];
  const innerPositions: number[] = [];
  const seamPositions: number[] = [];

  for (let i = 0; i < steps; i++) {
    const next = (i + 1) % steps;
    const b0 = botPts[i];
    const b1 = botPts[next];
    const t1 = topPts[next];
    const t0 = topPts[i];
    const n0 = { x: -radDirs[i].x, y: -radDirs[i].y, z: -radDirs[i].z };
    const n1 = { x: -radDirs[next].x, y: -radDirs[next].y, z: -radDirs[next].z };

    for (let k = 0; k < axSteps; k++) {
      const f0 = k / axSteps;
      const f1 = (k + 1) / axSteps;
      const p00: CadVec3 = {
        x: b0.x + (t0.x - b0.x) * f0,
        y: b0.y + (t0.y - b0.y) * f0,
        z: b0.z + (t0.z - b0.z) * f0,
      };
      const p10: CadVec3 = {
        x: b1.x + (t1.x - b1.x) * f0,
        y: b1.y + (t1.y - b1.y) * f0,
        z: b1.z + (t1.z - b1.z) * f0,
      };
      const p11: CadVec3 = {
        x: b1.x + (t1.x - b1.x) * f1,
        y: b1.y + (t1.y - b1.y) * f1,
        z: b1.z + (t1.z - b1.z) * f1,
      };
      const p01: CadVec3 = {
        x: b0.x + (t0.x - b0.x) * f1,
        y: b0.y + (t0.y - b0.y) * f1,
        z: b0.z + (t0.z - b0.z) * f1,
      };

      if (blockingHoles.length === 0) {
        outerPositions.push(
          p00.x, p00.y, p00.z, p10.x, p10.y, p10.z, p11.x, p11.y, p11.z,
          p00.x, p00.y, p00.z, p11.x, p11.y, p11.z, p01.x, p01.y, p01.z
        );
        outerNormals.push(
          n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n1.x, n1.y, n1.z,
          n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n0.x, n0.y, n0.z
        );
      } else {
        const d00 = evalSdf(p00);
        const d10 = evalSdf(p10);
        const d11 = evalSdf(p11);
        const d01 = evalSdf(p01);

        clipTriangleAgainstHoleSdf(
          [p00, p10, p11],
          [n0, n1, n1],
          [d00, d10, d11],
          outerPositions,
          outerNormals,
          innerPositions,
          seamPositions
        );
        clipTriangleAgainstHoleSdf(
          [p00, p11, p01],
          [n0, n1, n0],
          [d00, d11, d01],
          outerPositions,
          outerNormals,
          innerPositions,
          seamPositions
        );
      }
    }
  }

  const ringPad = cyl.isThrough ? 0 : -0.04;
  const topRingPts = [...topPts, topPts[0]].map((p) => ({
    x: p.x + hn.x * ringPad,
    y: p.y + hn.y * ringPad,
    z: p.z + hn.z * ringPad,
  }));
  const botRingPts = [...botPts, botPts[0]].map((p) => ({
    x: p.x - hn.x * ringPad,
    y: p.y - hn.y * ringPad,
    z: p.z - hn.z * ringPad,
  }));

  return {
    outerPositions,
    outerNormals,
    innerPositions,
    seamPositions,
    topRingPts,
    botRingPts,
  };
}

function buildRemnantBRepFromWorldTriangles(
  id: string,
  name: string,
  worldPositions: number[],
  localOffset: CadVec3,
  sourceCyl: CadSolidCylinder
): CadSolidBRep | null {
  if (worldPositions.length < 9) return null;
  const vertices: CadVec3[] = [];
  const vertMap = new Map<string, number>();
  const faces: CadBRepFace[] = [];

  const getOrAdd = (wx: number, wy: number, wz: number): number => {
    const lx = wx - localOffset.x;
    const ly = wy - localOffset.y;
    const lz = wz - localOffset.z;
    const key = `${Math.round(lx * 100)}_${Math.round(ly * 100)}_${Math.round(lz * 100)}`;
    const existing = vertMap.get(key);
    if (existing !== undefined) return existing;
    const idx = vertices.length;
    vertices.push({ x: lx, y: ly, z: lz });
    vertMap.set(key, idx);
    return idx;
  };

  for (let i = 0; i < worldPositions.length; i += 9) {
    const i0 = getOrAdd(worldPositions[i], worldPositions[i + 1], worldPositions[i + 2]);
    const i1 = getOrAdd(worldPositions[i + 3], worldPositions[i + 4], worldPositions[i + 5]);
    const i2 = getOrAdd(worldPositions[i + 6], worldPositions[i + 7], worldPositions[i + 8]);
    if (i0 === i1 || i1 === i2 || i2 === i0) continue;
    const normal = computePolygonNormal([vertices[i0], vertices[i1], vertices[i2]]);
    faces.push({
      id: `rem-f-${faces.length}`,
      vertexIndices: [i0, i1, i2],
      normal,
    });
  }

  if (faces.length === 0) return null;
  return {
    id,
    kind: "brep",
    name,
    camKind: sourceCyl.camKind,
    vertices,
    faces,
    isHole: true,
    isIntersectionRemnant: true,
    sourceCylinderId: sourceCyl.id,
    includeInCutlist: false,
    materialId: sourceCyl.materialId,
    surfaceFinish: sourceCyl.surfaceFinish,
    componentDefId: sourceCyl.componentDefId,
  };
}

// ============================================================================
// ASSOCIATIVE COMPONENT & SOLID DIMENSION ANCHORS
// ============================================================================

function resolvePlacementTransformForAnchor(
  doc: CadProjectDoc,
  instanceId?: string,
  componentDefId?: string
): { offset: CadVec3; axes?: CadComponentAxes } {
  if (instanceId) {
    const inst = doc.componentInstances.find((i) => i.id === instanceId);
    if (inst) return { offset: inst.offset, axes: inst.axes };
  }
  if (componentDefId) {
    const first = doc.componentInstances.find((i) => i.definitionId === componentDefId);
    if (first) return { offset: first.offset, axes: first.axes };
  }
  return { offset: { x: 0, y: 0, z: 0 }, axes: undefined };
}

function getBoxCornerVertexByIdx(box: CadSolidBox, vIdx: number): CadVec3 | null {
  const x0 = box.origin.x;
  const x1 = box.origin.x + box.sizeX;
  const y0 = box.origin.y;
  const y1 = box.origin.y + box.sizeY;
  const z0 = box.origin.z;
  const z1 = box.origin.z + box.sizeZ;
  const corners: CadVec3[] = [
    { x: x0, y: y0, z: z0 },
    { x: x1, y: y0, z: z0 },
    { x: x1, y: y1, z: z0 },
    { x: x0, y: y1, z: z0 },
    { x: x0, y: y0, z: z1 },
    { x: x1, y: y0, z: z1 },
    { x: x1, y: y1, z: z1 },
    { x: x0, y: y1, z: z1 },
  ];
  return corners[vIdx] ?? null;
}

/**
 * Finds the best parametric anchor attached to a solid vertex, edge point, bore center,
 * or sketch entity near `ptWorld` so dimensions automatically update whenever geometry moves!
 */
export function resolveNearestPointAnchor(
  ptWorld: CadVec3,
  doc: CadProjectDoc,
  editingCompInfo: { defId: string; offset: CadVec3; axes?: CadComponentAxes; instanceId?: string } | null,
  maxTolMm = 2.6
): CadPointAnchor | undefined {
  let bestDist = maxTolMm;
  let bestAnchor: CadPointAnchor | undefined;

  const dist3 = (a: CadVec3, b: CadVec3) =>
    Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  const consider = (candWorld: CadVec3, anchor: CadPointAnchor) => {
    const d = dist3(ptWorld, candWorld);
    if (d <= bestDist) {
      bestDist = d;
      bestAnchor = anchor;
    }
  };

  // Helper returning placements for a componentDefId (prefers actively edited instance first)
  const getPlacements = (
    compDefId?: string
  ): Array<{ instanceId?: string; offset: CadVec3; axes?: CadComponentAxes }> => {
    if (!compDefId) return [{ offset: { x: 0, y: 0, z: 0 } }];
    const insts = doc.componentInstances.filter((i) => i.definitionId === compDefId);
    if (insts.length === 0) return [{ offset: { x: 0, y: 0, z: 0 } }];
    const res = insts.map((i) => ({ instanceId: i.id, offset: i.offset, axes: i.axes }));
    if (editingCompInfo && editingCompInfo.defId === compDefId) {
      res.sort((a, b) => {
        if (editingCompInfo.instanceId) {
          if (a.instanceId === editingCompInfo.instanceId) return -1;
          if (b.instanceId === editingCompInfo.instanceId) return 1;
        }
        const da = dist3(a.offset, editingCompInfo.offset);
        const db = dist3(b.offset, editingCompInfo.offset);
        return da - db;
      });
    }
    return res;
  };

  // 1. Vertices of solids & centers of cylinders (highest priority)
  for (const s of doc.solids) {
    if (s.kind === "brep" && s.isIntersectionRemnant) continue;
    const placements = getPlacements(s.componentDefId);
    for (const pl of placements) {
      if (s.kind === "box" || s.kind === "brep") {
        const { vertices } = getSolidEdgePairs(s);
        for (let vi = 0; vi < vertices.length; vi++) {
          consider(compLocalToWorld(vertices[vi], pl.offset, pl.axes), {
            kind: "solid_vertex",
            solidId: s.id,
            vIdx: vi,
            instanceId: pl.instanceId,
            componentDefId: s.componentDefId,
          });
        }
      } else if (s.kind === "cylinder") {
        const baseW = compLocalToWorld(s.center, pl.offset, pl.axes);
        const hn = normalizeCadVec(compDirToWorld(s.normal, pl.axes));
        const topW: CadVec3 = {
          x: baseW.x + hn.x * s.heightMm,
          y: baseW.y + hn.y * s.heightMm,
          z: baseW.z + hn.z * s.heightMm,
        };
        consider(baseW, {
          kind: "cylinder_center",
          solidId: s.id,
          end: "base",
          instanceId: pl.instanceId,
          componentDefId: s.componentDefId,
        });
        consider(topW, {
          kind: "cylinder_center",
          solidId: s.id,
          end: "top",
          instanceId: pl.instanceId,
          componentDefId: s.componentDefId,
        });
      }
    }
  }

  // 2. Sketch endpoints, centers & midpoints
  for (const l of doc.sketchLines) {
    for (const pl of getPlacements(l.componentDefId)) {
      const p1w = compLocalToWorld(l.p1, pl.offset, pl.axes);
      const p2w = compLocalToWorld(l.p2, pl.offset, pl.axes);
      const midW: CadVec3 = {
        x: (p1w.x + p2w.x) * 0.5,
        y: (p1w.y + p2w.y) * 0.5,
        z: (p1w.z + p2w.z) * 0.5,
      };
      consider(p1w, {
        kind: "sketch_line_pt",
        lineId: l.id,
        end: "p1",
        instanceId: pl.instanceId,
        componentDefId: l.componentDefId,
      });
      consider(p2w, {
        kind: "sketch_line_pt",
        lineId: l.id,
        end: "p2",
        instanceId: pl.instanceId,
        componentDefId: l.componentDefId,
      });
      consider(midW, {
        kind: "sketch_line_pt",
        lineId: l.id,
        end: "mid",
        instanceId: pl.instanceId,
        componentDefId: l.componentDefId,
      });
    }
  }
  for (const c of doc.sketchCircles) {
    for (const pl of getPlacements(c.componentDefId)) {
      consider(compLocalToWorld(c.center, pl.offset, pl.axes), {
        kind: "sketch_circle_center",
        circleId: c.id,
        instanceId: pl.instanceId,
        componentDefId: c.componentDefId,
      });
    }
  }
  for (const arc of doc.sketchArcs) {
    for (const pl of getPlacements(arc.componentDefId)) {
      consider(compLocalToWorld(arc.p1, pl.offset, pl.axes), {
        kind: "sketch_arc_pt",
        arcId: arc.id,
        end: "p1",
        instanceId: pl.instanceId,
        componentDefId: arc.componentDefId,
      });
      consider(compLocalToWorld(arc.p2, pl.offset, pl.axes), {
        kind: "sketch_arc_pt",
        arcId: arc.id,
        end: "p2",
        instanceId: pl.instanceId,
        componentDefId: arc.componentDefId,
      });
      consider(compLocalToWorld(arc.center, pl.offset, pl.axes), {
        kind: "sketch_arc_pt",
        arcId: arc.id,
        end: "center",
        instanceId: pl.instanceId,
        componentDefId: arc.componentDefId,
      });
    }
  }
  for (const sp of doc.sketchSpirals ?? []) {
    const spEnd = computeSpiralEndPoint(sp);
    for (const pl of getPlacements(sp.componentDefId)) {
      consider(compLocalToWorld(sp.startPoint, pl.offset, pl.axes), {
        kind: "sketch_spiral_pt",
        spiralId: sp.id,
        end: "start",
        instanceId: pl.instanceId,
        componentDefId: sp.componentDefId,
      });
      consider(compLocalToWorld(spEnd, pl.offset, pl.axes), {
        kind: "sketch_spiral_pt",
        spiralId: sp.id,
        end: "end",
        instanceId: pl.instanceId,
        componentDefId: sp.componentDefId,
      });
      consider(compLocalToWorld(sp.center, pl.offset, pl.axes), {
        kind: "sketch_spiral_pt",
        spiralId: sp.id,
        end: "center",
        instanceId: pl.instanceId,
        componentDefId: sp.componentDefId,
      });
    }
  }

  if (bestAnchor) return bestAnchor;

  // 3. Solid edge projections (e.g. edge midpoint t = 0.5 or arbitrary point on edge)
  bestDist = maxTolMm;
  for (const s of doc.solids) {
    if (s.kind !== "box" && s.kind !== "brep") continue;
    if (s.kind === "brep" && s.isIntersectionRemnant) continue;
    const { vertices, edges } = getSolidEdgePairs(s);
    for (const pl of getPlacements(s.componentDefId)) {
      for (const [ia, ib] of edges) {
        const a = compLocalToWorld(vertices[ia], pl.offset, pl.axes);
        const b = compLocalToWorld(vertices[ib], pl.offset, pl.axes);
        const ab = subCadVec(b, a);
        const lenSq = dotCadVec(ab, ab);
        if (lenSq < 1e-6) continue;
        let t = Math.max(0, Math.min(1, dotCadVec(subCadVec(ptWorld, a), ab) / lenSq));
        if (Math.abs(t - 0.5) < 0.025) t = 0.5;
        const proj: CadVec3 = {
          x: a.x + ab.x * t,
          y: a.y + ab.y * t,
          z: a.z + ab.z * t,
        };
        consider(proj, {
          kind: "solid_edge_t",
          solidId: s.id,
          vIdxA: ia,
          vIdxB: ib,
          t,
          instanceId: pl.instanceId,
          componentDefId: s.componentDefId,
        });
      }
    }
  }

  if (bestAnchor) return bestAnchor;

  // 4. Parametric box ratio fallback (point lies on interior of a box face)
  for (const s of doc.solids) {
    if (s.kind !== "box") continue;
    for (const pl of getPlacements(s.componentDefId)) {
      const loc = compWorldToLocal(ptWorld, pl.offset, pl.axes);
      if (
        loc.x >= s.origin.x - 1.5 &&
        loc.x <= s.origin.x + s.sizeX + 1.5 &&
        loc.y >= s.origin.y - 1.5 &&
        loc.y <= s.origin.y + s.sizeY + 1.5 &&
        loc.z >= s.origin.z - 1.5 &&
        loc.z <= s.origin.z + s.sizeZ + 1.5
      ) {
        return {
          kind: "solid_box_ratio",
          solidId: s.id,
          rx: (loc.x - s.origin.x) / Math.max(1e-4, s.sizeX),
          ry: (loc.y - s.origin.y) / Math.max(1e-4, s.sizeY),
          rz: (loc.z - s.origin.z) / Math.max(1e-4, s.sizeZ),
          instanceId: pl.instanceId,
          componentDefId: s.componentDefId,
        };
      }
    }
  }

  return undefined;
}

export function resolvePointAnchorWorld(
  anchor: CadPointAnchor,
  doc: CadProjectDoc
): CadVec3 | null {
  const { offset, axes } = resolvePlacementTransformForAnchor(
    doc,
    anchor.instanceId,
    anchor.componentDefId
  );

  if (anchor.kind === "solid_vertex") {
    const s = doc.solids.find((x) => x.id === anchor.solidId);
    if (!s) return null;
    if (s.kind === "box") {
      const c = getBoxCornerVertexByIdx(s, anchor.vIdx);
      return c ? compLocalToWorld(c, offset, axes) : null;
    }
    if (s.kind === "brep") {
      const v = s.vertices[anchor.vIdx];
      return v ? compLocalToWorld(v, offset, axes) : null;
    }
    return null;
  }

  if (anchor.kind === "solid_edge_t") {
    const s = doc.solids.find((x) => x.id === anchor.solidId);
    if (!s) return null;
    let va: CadVec3 | null = null;
    let vb: CadVec3 | null = null;
    if (s.kind === "box") {
      va = getBoxCornerVertexByIdx(s, anchor.vIdxA);
      vb = getBoxCornerVertexByIdx(s, anchor.vIdxB);
    } else if (s.kind === "brep") {
      va = s.vertices[anchor.vIdxA] ?? null;
      vb = s.vertices[anchor.vIdxB] ?? null;
    }
    if (!va || !vb) return null;
    const local: CadVec3 = {
      x: va.x + (vb.x - va.x) * anchor.t,
      y: va.y + (vb.y - va.y) * anchor.t,
      z: va.z + (vb.z - va.z) * anchor.t,
    };
    return compLocalToWorld(local, offset, axes);
  }

  if (anchor.kind === "solid_box_ratio") {
    const s = doc.solids.find((x) => x.id === anchor.solidId);
    if (!s) return null;
    const b = getSolidLocalBounds(s);
    const local: CadVec3 = {
      x: b.minX + (b.maxX - b.minX) * anchor.rx,
      y: b.minY + (b.maxY - b.minY) * anchor.ry,
      z: b.minZ + (b.maxZ - b.minZ) * anchor.rz,
    };
    return compLocalToWorld(local, offset, axes);
  }

  if (anchor.kind === "cylinder_center") {
    const s = doc.solids.find((x) => x.id === anchor.solidId);
    if (!s || s.kind !== "cylinder") return null;
    if (anchor.end === "base") return compLocalToWorld(s.center, offset, axes);
    const hn = normalizeCadVec(s.normal);
    return compLocalToWorld(
      {
        x: s.center.x + hn.x * s.heightMm,
        y: s.center.y + hn.y * s.heightMm,
        z: s.center.z + hn.z * s.heightMm,
      },
      offset,
      axes
    );
  }

  if (anchor.kind === "sketch_line_pt") {
    const l = doc.sketchLines.find((x) => x.id === anchor.lineId);
    if (!l) return null;
    if (anchor.end === "p1") return compLocalToWorld(l.p1, offset, axes);
    if (anchor.end === "p2") return compLocalToWorld(l.p2, offset, axes);
    return compLocalToWorld(
      {
        x: (l.p1.x + l.p2.x) * 0.5,
        y: (l.p1.y + l.p2.y) * 0.5,
        z: (l.p1.z + l.p2.z) * 0.5,
      },
      offset,
      axes
    );
  }

  if (anchor.kind === "sketch_circle_center") {
    const c = doc.sketchCircles.find((x) => x.id === anchor.circleId);
    return c ? compLocalToWorld(c.center, offset, axes) : null;
  }

  if (anchor.kind === "sketch_arc_pt") {
    const a = doc.sketchArcs.find((x) => x.id === anchor.arcId);
    if (!a) return null;
    if (anchor.end === "p1") return compLocalToWorld(a.p1, offset, axes);
    if (anchor.end === "p2") return compLocalToWorld(a.p2, offset, axes);
    return compLocalToWorld(a.center, offset, axes);
  }

  if (anchor.kind === "sketch_spiral_pt") {
    const sp = (doc.sketchSpirals ?? []).find((x) => x.id === anchor.spiralId);
    if (!sp) return null;
    if (anchor.end === "start") return compLocalToWorld(sp.startPoint, offset, axes);
    if (anchor.end === "end") return compLocalToWorld(computeSpiralEndPoint(sp), offset, axes);
    return compLocalToWorld(sp.center, offset, axes);
  }

  return null;
}

/**
 * Updates all associative dimensions in `doc` whose attached geometry points moved.
 * Returns the exact `doc` reference if no dimension changed.
 */
export function updateAssociativeDimensions(doc: CadProjectDoc): CadProjectDoc {
  if (!doc.dimensions || doc.dimensions.length === 0) return doc;
  let anyChanged = false;
  const nextDims = doc.dimensions.map((d) => {
    if (!d.p1Anchor && !d.p2Anchor) return d;
    const np1 = d.p1Anchor ? resolvePointAnchorWorld(d.p1Anchor, doc) ?? d.p1 : d.p1;
    const np2 = d.p2Anchor ? resolvePointAnchorWorld(d.p2Anchor, doc) ?? d.p2 : d.p2;
    const d1 = Math.hypot(np1.x - d.p1.x, np1.y - d.p1.y, np1.z - d.p1.z);
    const d2 = Math.hypot(np2.x - d.p2.x, np2.y - d.p2.y, np2.z - d.p2.z);
    if (d1 < 0.01 && d2 < 0.01) return d;
    anyChanged = true;
    return {
      ...d,
      p1: np1,
      p2: np2,
      distanceMm: Math.hypot(np2.x - np1.x, np2.y - np1.y, np2.z - np1.z),
    };
  });
  return anyChanged ? { ...doc, dimensions: nextDims } : doc;
}

// ============================================================================
// WATERTIGHT PRISM EXTRUSION, HOST PENETRATION CHECK & AI ANALYTICAL ARC PROFILE
// ============================================================================

export function isPointInsideSolidLocal(
  pt: CadVec3,
  solid: CadSolidBox | CadSolidBRep,
  strictMargin = 0.35
): boolean {
  if (solid.kind === "box") {
    return (
      pt.x >= solid.origin.x + strictMargin &&
      pt.x <= solid.origin.x + solid.sizeX - strictMargin &&
      pt.y >= solid.origin.y + strictMargin &&
      pt.y <= solid.origin.y + solid.sizeY - strictMargin &&
      pt.z >= solid.origin.z + strictMargin &&
      pt.z <= solid.origin.z + solid.sizeZ - strictMargin
    );
  }
  const b = getSolidLocalBounds(solid);
  if (
    pt.x <= b.minX + strictMargin ||
    pt.x >= b.maxX - strictMargin ||
    pt.y <= b.minY + strictMargin ||
    pt.y >= b.maxY - strictMargin ||
    pt.z <= b.minZ + strictMargin ||
    pt.z >= b.maxZ - strictMargin
  ) {
    return false;
  }
  // Raycast along irrational direction (1, 0.29, 0.17) against BRep planar face polygons
  const rayDir = normalizeCadVec({ x: 1, y: 0.29, z: 0.17 });
  let hits = 0;
  for (const f of solid.faces) {
    if (f.vertexIndices.length < 3) continue;
    const fPts = f.vertexIndices.map((idx) => solid.vertices[idx]).filter(Boolean);
    if (fPts.length < 3) continue;
    const fn = normalizeCadVec(f.normal);
    const planeDist = Math.abs(dotCadVec(subCadVec(pt, fPts[0]), fn));
    if (planeDist < strictMargin && isPointInsidePolygon3D(pt, fPts, fn, strictMargin)) {
      return false; // Point sits on exterior skin, NOT strictly inside!
    }
    const denom = dotCadVec(rayDir, fn);
    if (Math.abs(denom) < 1e-6) continue;
    const t = dotCadVec(subCadVec(fPts[0], pt), fn) / denom;
    if (t <= 1e-4) continue;
    const hitPt: CadVec3 = {
      x: pt.x + rayDir.x * t,
      y: pt.y + rayDir.y * t,
      z: pt.z + rayDir.z * t,
    };
    if (isPointInsidePolygon3D(hitPt, fPts, fn, 0.02)) {
      hits++;
    }
  }
  return hits % 2 === 1;
}

/**
 * Classifies whether extruding `boundaryLocalPts` along `extrudeDir * signedDelta`
 * penetrates INSIDE any existing non-hole solid (pocket/cutout) rather than extruding
 * into free space beside/outward from a component (even when dragging opposite to viewer normal!).
 */
export function classifySketchExtrusionIsHole(
  boundaryLocalPts: CadVec3[],
  extrudeDir: CadVec3,
  signedDelta: number,
  hostSolids: Array<CadSolidBox | CadSolidBRep>
): boolean {
  if (boundaryLocalPts.length < 3 || Math.abs(signedDelta) < 0.2 || hostSolids.length === 0) {
    return false;
  }
  const unitN = normalizeCadVec(extrudeDir);
  const sign = signedDelta >= 0 ? 1 : -1;
  const centroid = boundaryLocalPts.reduce(
    (acc, p) => ({
      x: acc.x + p.x / boundaryLocalPts.length,
      y: acc.y + p.y / boundaryLocalPts.length,
      z: acc.z + p.z / boundaryLocalPts.length,
    }),
    { x: 0, y: 0, z: 0 }
  );

  // Sample centroid + interior midpoints toward boundary vertices
  const samples: CadVec3[] = [centroid];
  const step = Math.max(1, Math.floor(boundaryLocalPts.length / 4));
  for (let i = 0; i < boundaryLocalPts.length; i += step) {
    const bp = boundaryLocalPts[i];
    samples.push({
      x: centroid.x * 0.45 + bp.x * 0.55,
      y: centroid.y * 0.45 + bp.y * 0.55,
      z: centroid.z * 0.45 + bp.z * 0.55,
    });
  }

  const probeDepths = [
    Math.min(2.0, Math.abs(signedDelta) * 0.3),
    Math.abs(signedDelta) * 0.5,
  ];

  for (const depth of probeDepths) {
    for (const sp of samples) {
      const probe: CadVec3 = {
        x: sp.x + unitN.x * sign * depth,
        y: sp.y + unitN.y * sign * depth,
        z: sp.z + unitN.z * sign * depth,
      };
      for (const host of hostSolids) {
        if (isPointInsideSolidLocal(probe, host, 0.35)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Builds a clean, watertight, guaranteed outward-wound BRep prism from any planar boundary polygon.
 * Deduplicates consecutive near-identical vertices and enforces outward normals relative to centroid.
 */
export function buildWatertightPrismBRep(
  id: string,
  name: string,
  camKind: CadCamKind,
  boundaryLocalPts: CadVec3[],
  extrudeNormal: CadVec3,
  delta: number,
  isHole: boolean,
  materialId: CadMaterialId,
  surfaceFinish: CadSurfaceFinish,
  componentDefId?: string,
  sourceArcCurves?: CadAnalyticalArcMeta[]
): CadSolidBRep | null {
  const cleanRing = deduplicatePolyPts(boundaryLocalPts);
  if (cleanRing.length < 3 || Math.abs(delta) < 0.15) return null;

  const unitN = normalizeCadVec(extrudeNormal);
  const dirVec: CadVec3 = {
    x: unitN.x * delta,
    y: unitN.y * delta,
    z: unitN.z * delta,
  };
  const outDirN: CadVec3 =
    delta >= 0 ? unitN : { x: -unitN.x, y: -unitN.y, z: -unitN.z };

  const rawN = computePolygonNormal(cleanRing);
  const baseRing =
    dotCadVec(rawN, outDirN) >= 0
      ? cleanRing.map((p) => ({ ...p }))
      : [...cleanRing].reverse().map((p) => ({ ...p }));
  const m = baseRing.length;
  const topRing = baseRing.map((p) => addCadVec(p, dirVec));
  const vertices = [...baseRing, ...topRing];

  const makePrismFace = (
    faceId: string,
    indices: number[],
    fallbackNormal: CadVec3
  ): CadSolidBRep["faces"][number] | null => {
    if (indices.length < 3) return null;
    const pts = indices.map((vi) => vertices[vi]);
    let fn = computePolygonNormal(pts);
    const fnLen = Math.hypot(fn.x, fn.y, fn.z);
    if (fnLen < 1e-4) {
      fn = normalizeCadVec(fallbackNormal);
    }
    return {
      id: faceId,
      vertexIndices: indices,
      normal: fn,
    };
  };

  const botIndices = Array.from({ length: m }, (_, i) => m - 1 - i);
  const topIndices = Array.from({ length: m }, (_, i) => m + i);
  const rawFaces: Array<CadSolidBRep["faces"][number] | null> = [
    makePrismFace("f-bot", botIndices, { x: -outDirN.x, y: -outDirN.y, z: -outDirN.z }),
    makePrismFace("f-top", topIndices, { ...outDirN }),
  ];

  for (let i = 0; i < m; i++) {
    const next = (i + 1) % m;
    const sideOut = crossCadVec(subCadVec(vertices[next], vertices[i]), outDirN);
    rawFaces.push(makePrismFace(`f-side-${i}`, [i, next, m + next, m + i], sideOut));
  }

  const faces = rawFaces.filter((f): f is CadSolidBRep["faces"][number] => f !== null);
  if (faces.length < 4) return null;

  // Preserve exact analytical arc curves on bottom & top extruded rims + group cylindrical side faces smoothly
  const brepArcCurves: CadBRepArcCurve[] = [];
  const sideIdxToArcGroup = new Map<number, string>();
  if (sourceArcCurves && sourceArcCurves.length > 0) {
    sourceArcCurves.forEach((arc, arcIdx) => {
      const { n: arcN, u, v } = cadOrthonormalBasis(arc.normal);
      const sweep = arc.endAngleRad - arc.startAngleRad;
      const isFullCircle = Math.abs(sweep) >= Math.PI * 2 - 0.08;
      const radTol = Math.max(0.9, arc.radiusMm * 0.012);
      const matched: Array<{ idx: number; frac: number }> = [];
      const idxToFrac = new Map<number, number>();
      const evalArcPt = (pt: CadVec3): { ok: boolean; frac: number } => {
        const rel = subCadVec(pt, arc.center);
        if (Math.abs(dotCadVec(rel, arcN)) > 0.9) return { ok: false, frac: 0 };
        const rx = dotCadVec(rel, u);
        const ry = dotCadVec(rel, v);
        const r = Math.hypot(rx, ry);
        if (Math.abs(r - arc.radiusMm) > radTol) return { ok: false, frac: 0 };
        const ang = Math.atan2(ry, rx);
        let diff = ang - arc.startAngleRad;
        if (sweep >= 0) {
          while (diff < -0.05) diff += Math.PI * 2;
          while (diff > Math.PI * 2 - 0.05) diff -= Math.PI * 2;
          if (diff <= sweep + 0.05) {
            return { ok: true, frac: diff / (sweep || 1) };
          }
        } else {
          while (diff > 0.05) diff -= Math.PI * 2;
          while (diff < -Math.PI * 2 + 0.05) diff += Math.PI * 2;
          if (diff >= sweep - 0.05) {
            return { ok: true, frac: diff / (sweep || -1) };
          }
        }
        return { ok: false, frac: 0 };
      };

      for (let i = 0; i < m; i++) {
        const res = evalArcPt(baseRing[i]);
        if (res.ok) {
          matched.push({ idx: i, frac: res.frac });
          idxToFrac.set(i, res.frac);
        }
      }
      if (matched.length >= 3) {
        matched.sort((a, b) => a.frac - b.frac);
        const matchedSet = new Set(matched.map((x) => x.idx));
        const cylSgId = `sg-cyl-${id}-${arcIdx}`;
        for (let i = 0; i < m; i++) {
          const next = (i + 1) % m;
          if (!matchedSet.has(i) || !matchedSet.has(next)) continue;
          const fA = idxToFrac.get(i) ?? 0;
          const fB = idxToFrac.get(next) ?? 0;
          if (!isFullCircle && Math.abs(fA - fB) > 0.45) continue;
          const edgeMid: CadVec3 = {
            x: (baseRing[i].x + baseRing[next].x) * 0.5,
            y: (baseRing[i].y + baseRing[next].y) * 0.5,
            z: (baseRing[i].z + baseRing[next].z) * 0.5,
          };
          if (!evalArcPt(edgeMid).ok) continue;
          sideIdxToArcGroup.set(i, cylSgId);
        }
        const botArcIndices = matched.map((x) => x.idx);
        const topArcIndices = matched.map((x) => m + x.idx);
        brepArcCurves.push({
          ...arc,
          id: `${arc.id}-bot`,
          vertexIndices: botArcIndices,
        });
        brepArcCurves.push({
          ...arc,
          id: `${arc.id}-top`,
          center: addCadVec(arc.center, dirVec),
          p1: addCadVec(arc.p1, dirVec),
          p2: addCadVec(arc.p2, dirVec),
          vertexIndices: topArcIndices,
        });
      }
    });
    for (const f of faces) {
      if (f.id.startsWith("f-side-")) {
        const idx = Number(f.id.slice("f-side-".length));
        const cylSgId = sideIdxToArcGroup.get(idx);
        if (cylSgId) {
          f.surfaceGroupId = cylSgId;
          f.surfaceKind = "cylindrical";
        }
      }
    }
  }

  return {
    id,
    kind: "brep",
    name,
    camKind,
    vertices,
    faces,
    arcCurves: brepArcCurves.length > 0 ? brepArcCurves : undefined,
    isHole,
    materialId,
    surfaceFinish,
    componentDefId,
  };
}

/**
 * Converts a closed 2D outline with optional corner fillet radii into exact analytical
 * line + circular arc segments (true circles/arcs, zero polygon faceting in STEP/DXF/DWG/SKP!).
 */
export function convertRoundedOutlineToProfileSegments(
  outlinePoints: Array<{ x: number; y: number; filletRadiusMm?: number }>
): CadProfileSegment[] {
  const n = outlinePoints.length;
  if (n < 3) return [];

  // Ensure CCW winding in XY for outward fillets
  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const a = outlinePoints[i];
    const b = outlinePoints[(i + 1) % n];
    signedArea += a.x * b.y - b.x * a.y;
  }
  const pts = signedArea < 0 ? [...outlinePoints].reverse() : [...outlinePoints];

  interface CornerGeom {
    tIn: CadVec2;
    tOut: CadVec2;
    arcSeg?: Extract<CadProfileSegment, { type: "arc" }>;
  }

  const corners: CornerGeom[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const ePrev = { x: prev.x - curr.x, y: prev.y - curr.y };
    const eNext = { x: next.x - curr.x, y: next.y - curr.y };
    const lenPrev = Math.hypot(ePrev.x, ePrev.y);
    const lenNext = Math.hypot(eNext.x, eNext.y);
    const r = Number(curr.filletRadiusMm ?? 0);

    if (r <= 0.3 || lenPrev < 1e-3 || lenNext < 1e-3) {
      corners.push({
        tIn: { x: curr.x, y: curr.y },
        tOut: { x: curr.x, y: curr.y },
      });
      continue;
    }

    const u1 = { x: ePrev.x / lenPrev, y: ePrev.y / lenPrev };
    const u2 = { x: eNext.x / lenNext, y: eNext.y / lenNext };
    const dot = Math.max(-0.999, Math.min(0.999, u1.x * u2.x + u1.y * u2.y));
    const interiorAng = Math.acos(dot);
    if (interiorAng < 0.08 || Math.PI - interiorAng < 0.05) {
      corners.push({
        tIn: { x: curr.x, y: curr.y },
        tOut: { x: curr.x, y: curr.y },
      });
      continue;
    }

    const tanHalf = Math.tan(interiorAng / 2);
    const maxTrim = Math.min(lenPrev, lenNext) * 0.45;
    let trimDist = r / tanHalf;
    let effR = r;
    if (trimDist > maxTrim) {
      trimDist = maxTrim;
      effR = trimDist * tanHalf;
    }

    const tIn: CadVec2 = { x: curr.x + u1.x * trimDist, y: curr.y + u1.y * trimDist };
    const tOut: CadVec2 = { x: curr.x + u2.x * trimDist, y: curr.y + u2.y * trimDist };

    const bisRaw = { x: u1.x + u2.x, y: u1.y + u2.y };
    const bisLen = Math.hypot(bisRaw.x, bisRaw.y) || 1;
    const bis = { x: bisRaw.x / bisLen, y: bisRaw.y / bisLen };
    const centerDist = Math.hypot(effR, trimDist);
    const center: CadVec2 = {
      x: curr.x + bis.x * centerDist,
      y: curr.y + bis.y * centerDist,
    };

    const a1 = Math.atan2(tIn.y - center.y, tIn.x - center.x);
    let a2 = Math.atan2(tOut.y - center.y, tOut.x - center.x);
    const cross = u1.x * u2.y - u1.y * u2.x; // >0 means right/convex CCW turn => arc sweeps CCW!
    const ccw = cross < 0 ? false : true;
    // Actually: ePrev points *into* prev from curr, eNext points *into* next from curr.
    // Tangent along travel is -u1 -> u2. Cross(-u1, u2) = -(u1 x u2): convex CCW corner has cross(-u1, u2) > 0 => u1 x u2 < 0
    const travelCross = -u1.x * u2.y + u1.y * u2.x;
    const isCcwArc = travelCross > 0;
    if (isCcwArc && a2 <= a1) a2 += Math.PI * 2;
    if (!isCcwArc && a2 >= a1) a2 -= Math.PI * 2;
    void ccw;

    corners.push({
      tIn,
      tOut,
      arcSeg: {
        type: "arc",
        center,
        radiusMm: effR,
        startAngleRad: a1,
        endAngleRad: a2,
        ccw: isCcwArc,
        p1: tIn,
        p2: tOut,
      },
    });
  }

  const segments: CadProfileSegment[] = [];
  for (let i = 0; i < n; i++) {
    const c = corners[i];
    const next = corners[(i + 1) % n];
    if (c.arcSeg) {
      segments.push(c.arcSeg);
    }
    const segLen = Math.hypot(next.tIn.x - c.tOut.x, next.tIn.y - c.tOut.y);
    if (segLen > 0.25) {
    segments.push({ type: "line", p1: c.tOut, p2: next.tIn });
    }
  }
  return segments;
}

export interface LoftStationInput {
  posX: number;
  posY: number;
  posZ: number;
  widthA: number;
  widthB: number;
  cornerRadiusMm?: number;
}

function catmullRomValue(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function buildRoundedRectRing2D(
  halfA: number,
  halfB: number,
  cornerRadius: number,
  useRounded: boolean
): Array<{ u: number; v: number }> {
  const ha = Math.max(1.5, halfA);
  const hb = Math.max(1.5, halfB);
  if (!useRounded) {
    return [
      { u: -ha, v: -hb },
      { u: ha, v: -hb },
      { u: ha, v: hb },
      { u: -ha, v: hb },
    ];
  }
  const r = Math.max(0.4, Math.min(cornerRadius, ha * 0.45, hb * 0.45));
  const corners: Array<{ cx: number; cy: number; a0: number; a1: number }> = [
    { cx: ha - r, cy: -hb + r, a0: -Math.PI / 2, a1: 0 },
    { cx: ha - r, cy: hb - r, a0: 0, a1: Math.PI / 2 },
    { cx: -ha + r, cy: hb - r, a0: Math.PI / 2, a1: Math.PI },
    { cx: -ha + r, cy: -hb + r, a0: Math.PI, a1: (Math.PI * 3) / 2 },
  ];
  const pts: Array<{ u: number; v: number }> = [];
  for (const c of corners) {
    for (let s = 0; s <= 2; s++) {
      const a = c.a0 + ((c.a1 - c.a0) * s) / 2;
      pts.push({ u: c.cx + Math.cos(a) * r, v: c.cy + Math.sin(a) * r });
    }
  }
  return pts;
}

/**
 * Generates a closed, 2-manifold watertight CadSolidBRep along a 3D curved & tapered spine
 * from just 2-7 compact stations (ideal for curved/tapered chair legs, curved ergonomic backrests, rails).
 */
export function buildLoftedBeamBRep(opts: {
  id: string;
  name: string;
  camKind: CadCamKind;
  axis: "z" | "x" | "y";
  stations: LoftStationInput[];
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
  isHole?: boolean;
}): CadSolidBRep {
  const rawStations = opts.stations.map((s) => ({
    posX: Number(s.posX) || 0,
    posY: Number(s.posY) || 0,
    posZ: Number(s.posZ) || 0,
    widthA: Math.max(3, Number(s.widthA) || 24),
    widthB: Math.max(3, Number(s.widthB) || 24),
    cornerRadiusMm: Math.max(0, Number(s.cornerRadiusMm) || 0),
  }));

  if (rawStations.length === 1) {
    const s = rawStations[0];
    rawStations.push({ ...s, posZ: s.posZ + (opts.axis === "z" ? 100 : 0), posX: s.posX + (opts.axis === "x" ? 100 : 0), posY: s.posY + (opts.axis === "y" ? 100 : 0) });
  }

  // Smooth Catmull-Rom interpolation if >= 3 stations
  const dense: LoftStationInput[] = [];
  if (rawStations.length <= 2) {
    dense.push(...rawStations);
  } else {
    const subSteps = rawStations.length <= 5 ? 4 : 3;
    for (let i = 0; i < rawStations.length - 1; i++) {
      const p0 = rawStations[Math.max(0, i - 1)];
      const p1 = rawStations[i];
      const p2 = rawStations[i + 1];
      const p3 = rawStations[Math.min(rawStations.length - 1, i + 2)];
      const steps = i === rawStations.length - 2 ? subSteps : subSteps;
      for (let k = 0; k < steps; k++) {
        const t = k / subSteps;
        dense.push({
          posX: catmullRomValue(p0.posX, p1.posX, p2.posX, p3.posX, t),
          posY: catmullRomValue(p0.posY, p1.posY, p2.posY, p3.posY, t),
          posZ: catmullRomValue(p0.posZ, p1.posZ, p2.posZ, p3.posZ, t),
          widthA: Math.max(3, catmullRomValue(p0.widthA, p1.widthA, p2.widthA, p3.widthA, t)),
          widthB: Math.max(3, catmullRomValue(p0.widthB, p1.widthB, p2.widthB, p3.widthB, t)),
          cornerRadiusMm: Math.max(0, catmullRomValue(p0.cornerRadiusMm ?? 0, p1.cornerRadiusMm ?? 0, p2.cornerRadiusMm ?? 0, p3.cornerRadiusMm ?? 0, t)),
        });
      }
    }
    dense.push(rawStations[rawStations.length - 1]);
  }

  const useRounded = dense.some((d) => (d.cornerRadiusMm ?? 0) > 0.6);

  // Basis for cross-section plane:
  // z: widthA along X, widthB along Y (spine +Z)
  // x: widthA along Y, widthB along Z (spine +X)
  // y: widthA along X, widthB along Z (spine +Y)
  let uVec: CadVec3 = { x: 1, y: 0, z: 0 };
  let vVec: CadVec3 = { x: 0, y: 1, z: 0 };
  if (opts.axis === "x") {
    uVec = { x: 0, y: 1, z: 0 };
    vVec = { x: 0, y: 0, z: 1 };
  } else if (opts.axis === "y") {
    uVec = { x: 0, y: 0, z: 1 };
    vVec = { x: 1, y: 0, z: 0 };
  }

  const first = dense[0];
  const last = dense[dense.length - 1];
  const rawSpine = subCadVec(
    { x: last.posX, y: last.posY, z: last.posZ },
    { x: first.posX, y: first.posY, z: first.posZ }
  );
  const spineLen = Math.hypot(rawSpine.x, rawSpine.y, rawSpine.z);
  const spineDir =
    spineLen > 1e-3
      ? normalizeCadVec(rawSpine)
      : opts.axis === "x"
      ? { x: 1, y: 0, z: 0 }
      : opts.axis === "y"
      ? { x: 0, y: 1, z: 0 }
      : { x: 0, y: 0, z: 1 };

  // Orient (uVec, vVec) so uVec x vVec points along +spineDir
  if (dotCadVec(crossCadVec(uVec, vVec), spineDir) < 0) {
    // Flip vVec vs uVec only in 3D sense by swapping ring reversal after construction
  }

  const vertices: CadVec3[] = [];
  const rings: number[][] = [];
  const needFlipRing = dotCadVec(crossCadVec(uVec, vVec), spineDir) < 0;

  for (const st of dense) {
    const halfA = opts.axis === "y" ? st.widthB / 2 : st.widthA / 2;
    const halfB = opts.axis === "y" ? st.widthA / 2 : st.widthB / 2;
    const ring2D = buildRoundedRectRing2D(halfA, halfB, st.cornerRadiusMm ?? 0, useRounded);
    const ordered2D = needFlipRing ? [...ring2D].reverse() : ring2D;
    const ringIndices: number[] = [];
    for (const pt2 of ordered2D) {
      const idx = vertices.length;
      vertices.push({
        x: st.posX + uVec.x * pt2.u + vVec.x * pt2.v,
        y: st.posY + uVec.y * pt2.u + vVec.y * pt2.v,
        z: st.posZ + uVec.z * pt2.u + vVec.z * pt2.v,
      });
      ringIndices.push(idx);
    }
    rings.push(ringIndices);
  }

  const faces: CadBRepFace[] = [];
  const ring0Pts = rings[0].map((i) => vertices[i]);
  const botIdxs = [...rings[0]].reverse();
  faces.push({
    id: "f-bot",
    vertexIndices: botIdxs,
    normal: computePolygonNormal(botIdxs.map((i) => vertices[i])),
  });

  const lastRing = rings[rings.length - 1];
  faces.push({
    id: "f-top",
    vertexIndices: [...lastRing],
    normal: computePolygonNormal(lastRing.map((i) => vertices[i])),
  });
  void ring0Pts;

  const kLen = rings[0].length;
  for (let r = 0; r < rings.length - 1; r++) {
    const rA = rings[r];
    const rB = rings[r + 1];
    for (let k = 0; k < kLen; k++) {
      const kNext = (k + 1) % kLen;
      const quad = [rA[k], rA[kNext], rB[kNext], rB[k]];
      const qPts = quad.map((i) => vertices[i]);
      faces.push({
        id: `f-side-${r}-${k}`,
        vertexIndices: quad,
        normal: computePolygonNormal(qPts),
      });
    }
  }

  return {
    id: opts.id,
    kind: "brep",
    name: opts.name,
    camKind: opts.camKind,
    vertices,
    faces,
    isHole: Boolean(opts.isHole),
    materialId: opts.materialId,
    surfaceFinish: opts.surfaceFinish,
    componentDefId: opts.componentDefId,
  };
}

export interface SculptedCornerCutout {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface SculptedPlateParams {
  centerX: number;
  frontY: number;
  frontTopZ: number;
  widthFrontMm: number;
  widthBackMm: number;
  depthY: number;
  thicknessMm: number;
  tiltBackDeg: number;
  cornerRadiusMm: number;
  dishDepthMm: number;
  cornerCutouts?: SculptedCornerCutout[];
}

function evalSculptedTopZInternal(
  opts: SculptedPlateParams,
  tU: number,
  tV: number,
  actualY: number
): number {
  const tiltRad =
    (Math.max(-25, Math.min(25, Number(opts.tiltBackDeg) || 0)) * Math.PI) / 180;
  const thick = Math.max(8, Number(opts.thicknessMm) || 26);
  const dishMax = Math.max(0, Math.min(thick * 0.58, Number(opts.dishDepthMm) || 0));
  const zPlane = opts.frontTopZ - (actualY - opts.frontY) * Math.tan(tiltRad);
  if (dishMax <= 0.2) return zPlane;
  const gL = Math.exp(
    -(((tU + 0.4) * (tU + 0.4)) / 0.16 + ((tV - 0.57) * (tV - 0.57)) / 0.13)
  );
  const gR = Math.exp(
    -(((tU - 0.4) * (tU - 0.4)) / 0.16 + ((tV - 0.57) * (tV - 0.57)) / 0.13)
  );
  const thighL =
    Math.exp(-(((tU + 0.42) * (tU + 0.42)) / 0.14 + ((tV - 0.26) * (tV - 0.26)) / 0.08)) *
    0.45;
  const thighR =
    Math.exp(-(((tU - 0.42) * (tU - 0.42)) / 0.14 + ((tV - 0.26) * (tV - 0.26)) / 0.08)) *
    0.45;
  const rearBridge =
    Math.exp(-((tU * tU) / 0.34 + ((tV - 0.68) * (tV - 0.68)) / 0.09)) * 0.58;
  const hollow = Math.min(
    1.0,
    Math.max(gL, gR) + Math.max(thighL, thighR) * 0.35 + rearBridge * 0.42
  );
  const rimU = Math.max(0, 1 - Math.pow(Math.abs(tU), 5));
  const rimV = Math.max(0, 1 - Math.pow(Math.abs(2 * tV - 1), 5));
  const fade = rimU * rimV;
  const frontWaterfall =
    tV < 0.14 ? Math.pow((0.14 - tV) / 0.14, 2) * Math.min(6, dishMax * 0.42) : 0;
  return zPlane - dishMax * hollow * fade - frontWaterfall;
}

export function evalSculptedPlateTopZ(
  opts: SculptedPlateParams,
  worldX: number,
  worldY: number
): number {
  const wf = Math.max(40, Number(opts.widthFrontMm) || 410);
  const wb = Math.max(40, Number(opts.widthBackMm) || 435);
  const depth = Math.max(40, Number(opts.depthY) || 410);
  const tV = Math.max(0, Math.min(1, (worldY - opts.frontY) / depth));
  const halfW = (wf * 0.5) * (1 - tV) + (wb * 0.5) * tV;
  const tU = Math.max(-1, Math.min(1, (worldX - opts.centerX) / Math.max(1e-3, halfW)));
  return evalSculptedTopZInternal(opts, tU, tV, worldY);
}

export function evalSculptedPlateBotZ(
  opts: SculptedPlateParams,
  worldY: number
): number {
  const thick = Math.max(8, Number(opts.thicknessMm) || 26);
  const tiltRad =
    (Math.max(-25, Math.min(25, Number(opts.tiltBackDeg) || 0)) * Math.PI) / 180;
  return opts.frontTopZ - thick - (worldY - opts.frontY) * Math.tan(tiltRad);
}

/**
 * Generates an ergonomic tapered, tilted, optionally Po-contoured (anatomically dished)
 * solid wood seat or sculpted board as a watertight 2-manifold CadSolidBRep,
 * supporting clean rectangular/L-shaped corner cutouts for flush/through legs and joinery.
 */
export function buildSculptedPlateBRep(opts: SculptedPlateParams & {
  id: string;
  name: string;
  camKind: CadCamKind;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
}): CadSolidBRep {
  const wf = Math.max(40, Number(opts.widthFrontMm) || 410);
  const wb = Math.max(40, Number(opts.widthBackMm) || 435);
  const depth = Math.max(40, Number(opts.depthY) || 410);
  const thick = Math.max(8, Number(opts.thicknessMm) || 26);
  const tiltRad = ((Math.max(-25, Math.min(25, Number(opts.tiltBackDeg) || 0))) * Math.PI) / 180;
  const rC = Math.max(0, Math.min(Number(opts.cornerRadiusMm) || 18, Math.min(wf, wb, depth) * 0.32));
  const cutouts = Array.isArray(opts.cornerCutouts)
    ? opts.cornerCutouts.filter(
        (c) =>
          Number.isFinite(c.minX) &&
          Number.isFinite(c.maxX) &&
          Number.isFinite(c.minY) &&
          Number.isFinite(c.maxY) &&
          c.maxX > c.minX + 1 &&
          c.maxY > c.minY + 1
      )
    : [];

  const cornerHasCutout = (isRight: boolean, isBack: boolean): boolean => {
    if (cutouts.length === 0) return false;
    const cornerY = isBack ? opts.frontY + depth : opts.frontY;
    const halfW = isBack ? wb * 0.5 : wf * 0.5;
    const cornerX = opts.centerX + (isRight ? halfW : -halfW);
    const pad = 4;
    return cutouts.some(
      (c) =>
        cornerX >= c.minX - pad &&
        cornerX <= c.maxX + pad &&
        cornerY >= c.minY - pad &&
        cornerY <= c.maxY + pad
    );
  };
  const cutFL = cornerHasCutout(false, false);
  const cutFR = cornerHasCutout(true, false);
  const cutBL = cornerHasCutout(false, true);
  const cutBR = cornerHasCutout(true, true);

  const NX = 16;
  const NY = 12;

  const evalXY = (tU: number, tV: number): { x: number; y: number } => {
    const halfW = (wf * 0.5) * (1 - tV) + (wb * 0.5) * tV;
    let xLocal = tU * halfW;
    let yLocal = tV * depth;

    const worldXRaw = opts.centerX + xLocal;
    const worldYRaw = opts.frontY + yLocal;
    const nearAnyCutout =
      cutouts.length > 0 &&
      cutouts.some(
        (c) =>
          worldXRaw >= c.minX - 2.5 &&
          worldXRaw <= c.maxX + 2.5 &&
          worldYRaw >= c.minY - 2.5 &&
          worldYRaw <= c.maxY + 2.5
      );

    if (rC > 1.5 && !nearAnyCutout) {
      const distXFromEdge = halfW - Math.abs(xLocal);
      const distYFromFront = yLocal;
      const distYFromBack = depth - yLocal;
      const skipFront = xLocal < 0 ? cutFL : cutFR;
      const skipBack = xLocal < 0 ? cutBL : cutBR;
      if (!skipFront && distXFromEdge < rC && distYFromFront < rC) {
        const dx = rC - distXFromEdge;
        const dy = rC - distYFromFront;
        const d = Math.hypot(dx, dy);
        if (d > rC) {
          const sx = xLocal >= 0 ? 1 : -1;
          xLocal = sx * (halfW - rC + (dx / d) * rC);
          yLocal = rC - (dy / d) * rC;
        }
      } else if (!skipBack && distXFromEdge < rC && distYFromBack < rC) {
        const dx = rC - distXFromEdge;
        const dy = rC - distYFromBack;
        const d = Math.hypot(dx, dy);
        if (d > rC) {
          const sx = xLocal >= 0 ? 1 : -1;
          xLocal = sx * (halfW - rC + (dx / d) * rC);
          yLocal = depth - rC + (dy / d) * rC;
        }
      }
    }

    return { x: opts.centerX + xLocal, y: opts.frontY + yLocal };
  };

  const evalTopZ = (tU: number, tV: number, actualY: number): number =>
    evalSculptedTopZInternal(opts, tU, tV, actualY);

  const evalBotZ = (actualY: number): number => {
    return opts.frontTopZ - thick - (actualY - opts.frontY) * Math.tan(tiltRad);
  };

  if (cutouts.length > 0) {
    const mergeBreaks = (
      vals: Array<{ v: number; exact: boolean; pinned?: boolean }>,
      tol = 0.004
    ): number[] => {
      vals.sort(
        (a, b) =>
          a.v - b.v ||
          (a.pinned === b.pinned ? 0 : a.pinned ? -1 : 1) ||
          (a.exact === b.exact ? 0 : a.exact ? -1 : 1)
      );
      const out: Array<{ v: number; exact: boolean; pinned?: boolean }> = [];
      for (const item of vals) {
        const last = out[out.length - 1];
        if (!last) {
          out.push(item);
        } else if (Math.abs(item.v - last.v) < tol) {
          if (item.pinned && !last.pinned) {
            out[out.length - 1] = item;
          } else if (!last.pinned && item.exact && !last.exact) {
            out[out.length - 1] = item;
          }
        } else {
          out.push(item);
        }
      }
      return out.map((o) => o.v);
    };

    const uRaw: Array<{ v: number; exact: boolean; pinned?: boolean }> = [];
    for (let i = 0; i <= NX; i++) {
      uRaw.push({
        v: (2 * i) / NX - 1,
        exact: i === 0 || i === NX,
        pinned: i === 0 || i === NX,
      });
    }
    const vRaw: Array<{ v: number; exact: boolean; pinned?: boolean }> = [];
    for (let j = 0; j <= NY; j++) {
      vRaw.push({
        v: j / NY,
        exact: j === 0 || j === NY,
        pinned: j === 0 || j === NY,
      });
    }
    const uvCutouts: Array<{ u0: number; u1: number; v0: number; v1: number }> = [];
    for (const c of cutouts) {
      const v0 = Math.max(0, Math.min(1, (c.minY - opts.frontY) / depth));
      const v1 = Math.max(0, Math.min(1, (c.maxY - opts.frontY) / depth));
      if (v1 <= v0 + 1e-4) continue;
      vRaw.push({ v: v0, exact: true }, { v: v1, exact: true });
      const vMid = (v0 + v1) * 0.5;
      const halfWMid = (wf * 0.5) * (1 - vMid) + (wb * 0.5) * vMid;
      const u0 = Math.max(-1, Math.min(1, (c.minX - opts.centerX) / Math.max(1e-3, halfWMid)));
      const u1 = Math.max(-1, Math.min(1, (c.maxX - opts.centerX) / Math.max(1e-3, halfWMid)));
      if (u1 <= u0 + 1e-4) continue;
      uRaw.push({ v: u0, exact: true }, { v: u1, exact: true });
      uvCutouts.push({ u0, u1, v0, v1 });
    }

    const uBreaks = mergeBreaks(uRaw);
    const vBreaks = mergeBreaks(vRaw);
    const nu = uBreaks.length - 1;
    const nv = vBreaks.length - 1;

    const active: boolean[][] = [];
    for (let j = 0; j < nv; j++) {
      const vMid = (vBreaks[j] + vBreaks[j + 1]) * 0.5;
      const row: boolean[] = [];
      for (let i = 0; i < nu; i++) {
        const uMid = (uBreaks[i] + uBreaks[i + 1]) * 0.5;
        const insideCutout = uvCutouts.some(
          (c) => uMid >= c.u0 && uMid <= c.u1 && vMid >= c.v0 && vMid <= c.v1
        );
        row.push(!insideCutout);
      }
      active.push(row);
    }

    // Eliminate any diagonal-only vertex pinches so mesh stays strictly 2-manifold
    for (let j = 0; j < nv - 1; j++) {
      for (let i = 0; i < nu - 1; i++) {
        const a = active[j][i];
        const b = active[j][i + 1];
        const c = active[j + 1][i];
        const d = active[j + 1][i + 1];
        if (a && d && !b && !c) {
          active[j][i + 1] = true;
        } else if (!a && !d && b && c) {
          active[j][i] = true;
        }
      }
    }

    const vertices: CadVec3[] = [];
    const topIdx: number[][] = Array.from({ length: nv + 1 }, () =>
      Array(nu + 1).fill(-1)
    );
    const botIdx: number[][] = Array.from({ length: nv + 1 }, () =>
      Array(nu + 1).fill(-1)
    );

    const ensureNode = (i: number, j: number) => {
      if (topIdx[j][i] !== -1) return;
      const tU = uBreaks[i];
      const tV = vBreaks[j];
      const xy = evalXY(tU, tV);
      topIdx[j][i] = vertices.length;
      vertices.push({ x: xy.x, y: xy.y, z: evalTopZ(tU, tV, xy.y) });
      botIdx[j][i] = vertices.length;
      vertices.push({ x: xy.x, y: xy.y, z: evalBotZ(xy.y) });
    };

    const faces: CadBRepFace[] = [];
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        if (!active[j][i]) continue;
        ensureNode(i, j);
        ensureNode(i + 1, j);
        ensureNode(i + 1, j + 1);
        ensureNode(i, j + 1);

        const t00 = topIdx[j][i];
        const t10 = topIdx[j][i + 1];
        const t11 = topIdx[j + 1][i + 1];
        const t01 = topIdx[j + 1][i];
        const b00 = botIdx[j][i];
        const b10 = botIdx[j][i + 1];
        const b11 = botIdx[j + 1][i + 1];
        const b01 = botIdx[j + 1][i];

        const topTri1 = [t00, t10, t11];
        const topTri2 = [t00, t11, t01];
        faces.push({
          id: `f-top-${j}-${i}-a`,
          vertexIndices: topTri1,
          normal: computePolygonNormal(topTri1.map((k) => vertices[k])),
          surfaceGroupId: "sculpted-top",
        });
        faces.push({
          id: `f-top-${j}-${i}-b`,
          vertexIndices: topTri2,
          normal: computePolygonNormal(topTri2.map((k) => vertices[k])),
          surfaceGroupId: "sculpted-top",
        });

        const botTri1 = [b00, b11, b10];
        const botTri2 = [b00, b01, b11];
        faces.push({
          id: `f-bot-${j}-${i}-a`,
          vertexIndices: botTri1,
          normal: computePolygonNormal(botTri1.map((k) => vertices[k])),
          surfaceGroupId: "sculpted-bot",
        });
        faces.push({
          id: `f-bot-${j}-${i}-b`,
          vertexIndices: botTri2,
          normal: computePolygonNormal(botTri2.map((k) => vertices[k])),
          surfaceGroupId: "sculpted-bot",
        });

        if (j === 0 || !active[j - 1][i]) {
          const q = [b00, b10, t10, t00];
          faces.push({
            id: `f-side-f-${j}-${i}`,
            vertexIndices: q,
            normal: computePolygonNormal(q.map((k) => vertices[k])),
          });
        }
        if (i === nu - 1 || !active[j][i + 1]) {
          const q = [b10, b11, t11, t10];
          faces.push({
            id: `f-side-r-${j}-${i}`,
            vertexIndices: q,
            normal: computePolygonNormal(q.map((k) => vertices[k])),
          });
        }
        if (j === nv - 1 || !active[j + 1][i]) {
          const q = [b11, b01, t01, t11];
          faces.push({
            id: `f-side-b-${j}-${i}`,
            vertexIndices: q,
            normal: computePolygonNormal(q.map((k) => vertices[k])),
          });
        }
        if (i === 0 || !active[j][i - 1]) {
          const q = [b01, b00, t00, t01];
          faces.push({
            id: `f-side-l-${j}-${i}`,
            vertexIndices: q,
            normal: computePolygonNormal(q.map((k) => vertices[k])),
          });
        }
      }
    }

    if (faces.length > 0) {
      return {
        id: opts.id,
        kind: "brep",
        name: opts.name,
        camKind: opts.camKind,
        vertices,
        faces,
        materialId: opts.materialId,
        surfaceFinish: opts.surfaceFinish,
        componentDefId: opts.componentDefId,
      };
    }
  }

  const vertices: CadVec3[] = [];
  const topGrid: number[][] = [];
  for (let j = 0; j <= NY; j++) {
    const tV = j / NY;
    const row: number[] = [];
    for (let i = 0; i <= NX; i++) {
      const tU = (2 * i) / NX - 1;
      const xy = evalXY(tU, tV);
      const z = evalTopZ(tU, tV, xy.y);
      row.push(vertices.length);
      vertices.push({ x: xy.x, y: xy.y, z });
    }
    topGrid.push(row);
  }

  // Perimeter ring in CCW order viewed from +Z:
  // bottom edge (j=0, i=0..NX-1) -> right edge (i=NX, j=0..NY-1) -> top edge (j=NY, i=NX..1) -> left edge (i=0, j=NY..1)
  const topPerimeter: number[] = [];
  const botPerimeter: number[] = [];
  const addPerimPt = (i: number, j: number) => {
    const topVIdx = topGrid[j][i];
    const tp = vertices[topVIdx];
    const botVIdx = vertices.length;
    vertices.push({ x: tp.x, y: tp.y, z: evalBotZ(tp.y) });
    topPerimeter.push(topVIdx);
    botPerimeter.push(botVIdx);
  };

  for (let i = 0; i < NX; i++) addPerimPt(i, 0);
  for (let j = 0; j < NY; j++) addPerimPt(NX, j);
  for (let i = NX; i > 0; i--) addPerimPt(i, NY);
  for (let j = NY; j > 0; j--) addPerimPt(0, j);

  const faces: CadBRepFace[] = [];

  // Top triangulated grid (outward +Z normal)
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const v00 = topGrid[j][i];
      const v10 = topGrid[j][i + 1];
      const v11 = topGrid[j + 1][i + 1];
      const v01 = topGrid[j + 1][i];
      const tri1 = [v00, v10, v11];
      const tri2 = [v00, v11, v01];
      faces.push({
        id: `f-top-${j}-${i}-a`,
        vertexIndices: tri1,
        normal: computePolygonNormal(tri1.map((idx) => vertices[idx])),
        surfaceGroupId: "sculpted-top",
      });
      faces.push({
        id: `f-top-${j}-${i}-b`,
        vertexIndices: tri2,
        normal: computePolygonNormal(tri2.map((idx) => vertices[idx])),
        surfaceGroupId: "sculpted-top",
      });
    }
  }

  // Planar tilted bottom cap (reversed perimeter for outward -Z normal)
  const botCapIdxs = [...botPerimeter].reverse();
  faces.push({
    id: "f-bot",
    vertexIndices: botCapIdxs,
    normal: computePolygonNormal(botCapIdxs.map((idx) => vertices[idx])),
  });

  // Side perimeter walls
  const P = topPerimeter.length;
  for (let k = 0; k < P; k++) {
    const kNext = (k + 1) % P;
    const sideQuad = [botPerimeter[k], botPerimeter[kNext], topPerimeter[kNext], topPerimeter[k]];
    faces.push({
      id: `f-side-${k}`,
      vertexIndices: sideQuad,
      normal: computePolygonNormal(sideQuad.map((idx) => vertices[idx])),
    });
  }

  return {
    id: opts.id,
    kind: "brep",
    name: opts.name,
    camKind: opts.camKind,
    vertices,
    faces,
    materialId: opts.materialId,
    surfaceFinish: opts.surfaceFinish,
    componentDefId: opts.componentDefId,
  };
}

/**
 * Builds crisp interlocking finger-joint tenons (Verzinkung) inside a joint bounding region.
 * Parity 0 emits odd bands (0, 2, 4...), Parity 1 emits complementary even bands (1, 3...)
 * with slight anti-Z-fighting flush proud relief so joints remain sharp on seat corners.
 */
export function buildFingerJointBoxes(opts: {
  idPrefix: string;
  name: string;
  originX: number;
  originY: number;
  originZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  toothAxis: "x" | "y" | "z";
  toothCount: number;
  parity: 0 | 1;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
}): CadSolidBox[] {
  const count = Math.max(3, Math.min(9, Math.round(opts.toothCount) || 5));
  const sx = Math.max(4, opts.sizeX);
  const sy = Math.max(4, opts.sizeY);
  const sz = Math.max(4, opts.sizeZ);
  const boxes: CadSolidBox[] = [];
  const bandStep =
    (opts.toothAxis === "x" ? sx : opts.toothAxis === "y" ? sy : sz) / count;
  const proud = opts.parity === 0 ? 0.6 : 0.35;

  for (let i = 0; i < count; i++) {
    if (i % 2 !== (opts.parity === 1 ? 1 : 0)) continue;
    const origin: CadVec3 = {
      x: opts.originX + (opts.toothAxis === "x" ? i * bandStep : -proud * 0.5),
      y: opts.originY + (opts.toothAxis === "y" ? i * bandStep : -proud * 0.5),
      z: opts.originZ + (opts.toothAxis === "z" ? i * bandStep : -proud * 0.5),
    };
    boxes.push({
      id: `${opts.idPrefix}-z-${i}`,
      kind: "box",
      name: `${opts.name} Zinken ${Math.floor(i / 2) + 1}`,
      camKind: "schwalbenschwanz",
      origin,
      sizeX: opts.toothAxis === "x" ? bandStep : sx + proud,
      sizeY: opts.toothAxis === "y" ? bandStep : sy + proud,
      sizeZ: opts.toothAxis === "z" ? bandStep : sz + proud,
      materialId: opts.materialId,
      surfaceFinish: opts.surfaceFinish,
      componentDefId: opts.componentDefId,
    });
  }
  return boxes;
}

/**
 * Builds contoured finger-joint teeth (Verzinkung) whose top and bottom faces conform
 * flush to a host SculptedPlate's local sloped/dished Z surface — guaranteeing zero protrusion
 * above the seat surface.
 */
export function buildClippedFingerJointBReps(opts: {
  idPrefix: string;
  name: string;
  originX: number;
  originY: number;
  originZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  toothAxis: "x" | "y" | "z";
  toothCount: number;
  parity: 0 | 1;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
  clipPlate?: SculptedPlateParams | null;
}): CadSolid[] {
  if (!opts.clipPlate) {
    return buildFingerJointBoxes(opts);
  }
  const plate = opts.clipPlate;
  const count = Math.max(3, Math.min(9, Math.round(opts.toothCount) || 5));
  const sx = Math.max(4, opts.sizeX);
  const sy = Math.max(4, opts.sizeY);
  const sz = Math.max(4, opts.sizeZ);
  const bandStep =
    (opts.toothAxis === "x" ? sx : opts.toothAxis === "y" ? sy : sz) / count;
  const result: CadSolid[] = [];

  for (let i = 0; i < count; i++) {
    if (i % 2 !== (opts.parity === 1 ? 1 : 0)) continue;
    const x0 = opts.originX + (opts.toothAxis === "x" ? i * bandStep : 0);
    const x1 = x0 + (opts.toothAxis === "x" ? bandStep : sx);
    const y0 = opts.originY + (opts.toothAxis === "y" ? i * bandStep : 0);
    const y1 = y0 + (opts.toothAxis === "y" ? bandStep : sy);
    const zMinRaw = opts.originZ + (opts.toothAxis === "z" ? i * bandStep : 0);
    const zMaxRaw = zMinRaw + (opts.toothAxis === "z" ? bandStep : sz);

    const cornersXY: Array<[number, number]> = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    const botZs = cornersXY.map(([cx, cy]) =>
      Math.max(zMinRaw, evalSculptedPlateBotZ(plate, cy))
    );
    const topZs = cornersXY.map(([cx, cy], idx) => {
      const seatTop = evalSculptedPlateTopZ(plate, cx, cy);
      return Math.max(botZs[idx] + 1.2, Math.min(zMaxRaw, seatTop));
    });

    const vertices: CadVec3[] = [
      { x: x0, y: y0, z: botZs[0] }, // 0
      { x: x1, y: y0, z: botZs[1] }, // 1
      { x: x1, y: y1, z: botZs[2] }, // 2
      { x: x0, y: y1, z: botZs[3] }, // 3
      { x: x0, y: y0, z: topZs[0] }, // 4
      { x: x1, y: y0, z: topZs[1] }, // 5
      { x: x1, y: y1, z: topZs[2] }, // 6
      { x: x0, y: y1, z: topZs[3] }, // 7
    ];

    const quads: Array<[string, number[]]> = [
      ["f-bot", [0, 3, 2, 1]],
      ["f-top", [4, 5, 6, 7]],
      ["f-front", [0, 1, 5, 4]],
      ["f-right", [1, 2, 6, 5]],
      ["f-back", [2, 3, 7, 6]],
      ["f-left", [3, 0, 4, 7]],
    ];
    const faces: CadBRepFace[] = quads.map(([fid, idxs]) => ({
      id: fid,
      vertexIndices: idxs,
      normal: computePolygonNormal(idxs.map((k) => vertices[k])),
    }));

    result.push({
      id: `${opts.idPrefix}-z-${i}`,
      kind: "brep",
      name: `${opts.name} Zinken ${Math.floor(i / 2) + 1}`,
      camKind: "schwalbenschwanz",
      vertices,
      faces,
      materialId: opts.materialId,
      surfaceFinish: opts.surfaceFinish,
      componentDefId: opts.componentDefId,
    });
  }
  return result;
}

/**
 * Rotates any CadSolidBRep around its centroid by tiltDegX / tiltDegY (in degrees)
 * and recomputes face normals cleanly.
 */
export function tiltBRepAroundCentroid(
  brep: CadSolidBRep,
  tiltDegX: number,
  tiltDegY: number
): CadSolidBRep {
  const rx = (tiltDegX * Math.PI) / 180;
  const ry = (tiltDegY * Math.PI) / 180;
  if (Math.abs(rx) < 1e-4 && Math.abs(ry) < 1e-4) return brep;

  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const v of brep.vertices) {
    cx += v.x;
    cy += v.y;
    cz += v.z;
  }
  const n = Math.max(1, brep.vertices.length);
  cx /= n;
  cy /= n;
  cz /= n;

  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);

  const vertices = brep.vertices.map((v) => {
    const px = v.x - cx;
    let py = v.y - cy;
    let pz = v.z - cz;
    // Rotate around X
    const py1 = py * cosX - pz * sinX;
    const pz1 = py * sinX + pz * cosX;
    py = py1;
    pz = pz1;
    // Rotate around Y
    const px2 = px * cosY + pz * sinY;
    const pz2 = -px * sinY + pz * cosY;
    return { x: cx + px2, y: cy + py, z: cz + pz2 };
  });

  const faces = brep.faces.map((f) => ({
    ...f,
    normal: computePolygonNormal(f.vertexIndices.map((idx) => vertices[idx])),
  }));

  return { ...brep, vertices, faces };
}

export function rotatePointAroundAxis(
  pt: CadVec3,
  pivot: CadVec3,
  axisUnitRaw: CadVec3,
  angleRad: number
): CadVec3 {
  const k = normalizeCadVec(axisUnitRaw);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const rx = pt.x - pivot.x;
  const ry = pt.y - pivot.y;
  const rz = pt.z - pivot.z;
  const dot = k.x * rx + k.y * ry + k.z * rz;
  const cx = k.y * rz - k.z * ry;
  const cy = k.z * rx - k.x * rz;
  const cz = k.x * ry - k.y * rx;
  return {
    x: pivot.x + rx * cos + cx * sin + k.x * dot * (1 - cos),
    y: pivot.y + ry * cos + cy * sin + k.y * dot * (1 - cos),
    z: pivot.z + rz * cos + cz * sin + k.z * dot * (1 - cos),
  };
}

export function scalePointAroundPivot(
  pt: CadVec3,
  pivot: CadVec3,
  scale: CadVec3
): CadVec3 {
  return {
    x: pivot.x + (pt.x - pivot.x) * scale.x,
    y: pivot.y + (pt.y - pivot.y) * scale.y,
    z: pivot.z + (pt.z - pivot.z) * scale.z,
  };
}

/**
 * Collects unique B-Rep vertex indices referenced by sub-selections (solid_face, solid_edge, solid_arc)
 * belonging to a specific solid. Returns "all" when the entire solid (or no sub-selection) is targeted.
 */
export function collectSolidSubSelectionVertexIndices(
  solid: CadSolid,
  selections: CadSelection[]
): Set<number> | "all" {
  const subSels = selections.filter(
    (
      s
    ): s is Extract<
      NonNullable<CadSelection>,
      { type: "solid_face" | "solid_edge" | "solid_arc" }
    > =>
      Boolean(s) &&
      (s!.type === "solid_face" || s!.type === "solid_edge" || s!.type === "solid_arc") &&
      s!.solidId === solid.id
  );
  if (subSels.length === 0) return "all";
  const brep =
    solid.kind === "brep"
      ? solid
      : solid.kind === "box"
      ? boxToBRep(solid)
      : null;
  if (!brep) return "all";

  const vertSet = new Set<number>();
  for (const sub of subSels) {
    if (sub.type === "solid_face") {
      const face = brep.faces.find((f) => f.id === sub.faceId);
      if (face) {
        for (const vi of face.vertexIndices) vertSet.add(vi);
      }
    } else if (sub.type === "solid_edge") {
      if (sub.vIdxA >= 0 && sub.vIdxA < brep.vertices.length) vertSet.add(sub.vIdxA);
      if (sub.vIdxB >= 0 && sub.vIdxB < brep.vertices.length) vertSet.add(sub.vIdxB);
    } else if (sub.type === "solid_arc") {
      const ac = brep.arcCurves?.find((a) => a.id === sub.arcId);
      if (ac) {
        for (const vi of ac.vertexIndices) vertSet.add(vi);
      }
    }
  }
  return vertSet.size > 0 ? vertSet : "all";
}

function getSelectionScopeTransform(
  doc: CadProjectDoc,
  compDefId: string | undefined,
  instanceId: string | undefined,
  editingCompInfo: { defId: string; offset: CadVec3; axes?: CadComponentAxes } | null
): { offset: CadVec3; axes?: CadComponentAxes } {
  if (instanceId) {
    const inst = doc.componentInstances.find((i) => i.id === instanceId);
    if (inst) return { offset: inst.offset, axes: inst.axes };
  }
  if (editingCompInfo && compDefId === editingCompInfo.defId) {
    return { offset: editingCompInfo.offset, axes: editingCompInfo.axes };
  }
  if (compDefId) {
    const inst = doc.componentInstances.find((i) => i.definitionId === compDefId);
    if (inst) return { offset: inst.offset, axes: inst.axes };
  }
  return { offset: { x: 0, y: 0, z: 0 }, axes: undefined };
}

export function computeSelectionWorldBoundsAndCenter(
  doc: CadProjectDoc,
  selections: CadSelection[],
  editingCompInfo: { defId: string; offset: CadVec3; axes?: CadComponentAxes } | null
): {
  min: CadVec3;
  max: CadVec3;
  center: CadVec3;
  bboxCenter: CadVec3;
  pointCount: number;
} | null {
  const valid = selections.filter((s): s is NonNullable<CadSelection> => Boolean(s));
  if (valid.length === 0) return null;

  const pts: CadVec3[] = [];
  const pushPt = (p: CadVec3, tr: { offset: CadVec3; axes?: CadComponentAxes }) => {
    pts.push(compLocalToWorld(p, tr.offset, tr.axes));
  };
  const pushBoundsCorners = (
    b: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number },
    tr: { offset: CadVec3; axes?: CadComponentAxes }
  ) => {
    for (const x of [b.minX, b.maxX]) {
      for (const y of [b.minY, b.maxY]) {
        for (const z of [b.minZ, b.maxZ]) {
          pushPt({ x, y, z }, tr);
        }
      }
    }
  };

  // Deduplicate sub-selections per solid so e.g. 4 edges + 1 face share the exact 4 vertices
  const touchedSolidIds = new Set<string>();
  for (const s of valid) {
    if (s.type === "solid_face" || s.type === "solid_edge" || s.type === "solid_arc") {
      touchedSolidIds.add(s.solidId);
    }
  }
  for (const sid of touchedSolidIds) {
    const solid = doc.solids.find((x) => x.id === sid);
    if (!solid) continue;
    const subForSolid = valid.filter(
      (x) =>
        (x.type === "solid_face" || x.type === "solid_edge" || x.type === "solid_arc") &&
        x.solidId === sid
    );
    const firstWithInst = subForSolid.find((x) => "instanceId" in x && x.instanceId) as
      | { instanceId?: string }
      | undefined;
    const tr = getSelectionScopeTransform(
      doc,
      solid.componentDefId,
      firstWithInst?.instanceId,
      editingCompInfo
    );
    const brep =
      solid.kind === "brep" ? solid : solid.kind === "box" ? boxToBRep(solid) : null;
    if (!brep) continue;
    const vSet = collectSolidSubSelectionVertexIndices(solid, subForSolid);
    if (vSet === "all") {
      for (const v of brep.vertices) pushPt(v, tr);
    } else {
      for (const vi of vSet) {
        if (brep.vertices[vi]) pushPt(brep.vertices[vi], tr);
      }
    }
  }

  for (const s of valid) {
    if (s.type === "solid") {
      if (touchedSolidIds.has(s.id)) continue;
      const solid = doc.solids.find((x) => x.id === s.id);
      if (!solid) continue;
      const tr = getSelectionScopeTransform(doc, solid.componentDefId, undefined, editingCompInfo);
      if (solid.kind === "brep") {
        for (const v of solid.vertices) pushPt(v, tr);
      } else {
        pushBoundsCorners(getSolidLocalBounds(solid), tr);
      }
    } else if (s.type === "instance") {
      const inst = doc.componentInstances.find((i) => i.id === s.id);
      if (!inst) continue;
      const tr = { offset: inst.offset, axes: inst.axes };
      for (const cs of doc.solids) {
        if (cs.hidden || cs.componentDefId !== inst.definitionId) continue;
        if (cs.kind === "brep") {
          for (const v of cs.vertices) pushPt(v, tr);
        } else {
          pushBoundsCorners(getSolidLocalBounds(cs), tr);
        }
      }
      for (const l of doc.sketchLines) {
        if (l.hidden || l.componentDefId !== inst.definitionId) continue;
        pushPt(l.p1, tr);
        pushPt(l.p2, tr);
      }
      for (const f of doc.sketchFaces) {
        if (f.hidden || f.componentDefId !== inst.definitionId) continue;
        for (const bp of f.boundaryPoints) pushPt(bp, tr);
      }
      for (const r of doc.sketchRects) {
        if (r.hidden || r.componentDefId !== inst.definitionId) continue;
        const { u, v } = cadOrthonormalBasis(r.normal ?? { x: 0, y: 0, z: 1 });
        const uAx = r.uAxis ?? u;
        const vAx = r.vAxis ?? v;
        const wU = r.widthU ?? r.widthX;
        const hV = r.heightV ?? r.lengthY;
        const c0 = r.origin;
        const c1 = { x: c0.x + uAx.x * wU, y: c0.y + uAx.y * wU, z: c0.z + uAx.z * wU };
        const c2 = { x: c1.x + vAx.x * hV, y: c1.y + vAx.y * hV, z: c1.z + vAx.z * hV };
        const c3 = { x: c0.x + vAx.x * hV, y: c0.y + vAx.y * hV, z: c0.z + vAx.z * hV };
        for (const c of [c0, c1, c2, c3]) pushPt(c, tr);
      }
      for (const c of doc.sketchCircles) {
        if (c.hidden || c.componentDefId !== inst.definitionId) continue;
        const { u, v } = cadOrthonormalBasis(c.normal ?? { x: 0, y: 0, z: 1 });
        for (const [du, dv] of [
          [c.radiusMm, 0],
          [-c.radiusMm, 0],
          [0, c.radiusMm],
          [0, -c.radiusMm],
        ]) {
          pushPt(
            {
              x: c.center.x + u.x * du + v.x * dv,
              y: c.center.y + u.y * du + v.y * dv,
              z: c.center.z + u.z * du + v.z * dv,
            },
            tr
          );
        }
      }
      for (const a of doc.sketchArcs) {
        if (a.hidden || a.componentDefId !== inst.definitionId) continue;
        pushPt(a.p1, tr);
        pushPt(a.midPoint, tr);
        pushPt(a.p2, tr);
      }
      for (const sp of doc.sketchSpirals ?? []) {
        if (sp.hidden || sp.componentDefId !== inst.definitionId) continue;
        for (const pt of tessellateSketchSpiral(sp, 36)) pushPt(pt, tr);
      }
      for (const sp of doc.sketchSpirals ?? []) {
        if (sp.hidden || sp.componentDefId !== inst.definitionId) continue;
        for (const pt of tessellateSketchSpiral(sp, 36)) pushPt(pt, tr);
      }
    } else if (s.type === "sketch_line") {
      const l = doc.sketchLines.find((x) => x.id === s.id);
      if (!l) continue;
      const tr = getSelectionScopeTransform(doc, l.componentDefId, undefined, editingCompInfo);
      pushPt(l.p1, tr);
      pushPt(l.p2, tr);
    } else if (s.type === "sketch_face") {
      const f = doc.sketchFaces.find((x) => x.id === s.id);
      if (!f) continue;
      const tr = getSelectionScopeTransform(doc, f.componentDefId, undefined, editingCompInfo);
      for (const bp of f.boundaryPoints) pushPt(bp, tr);
    } else if (s.type === "sketch_rect") {
      const r = doc.sketchRects.find((x) => x.id === s.id);
      if (!r) continue;
      const tr = getSelectionScopeTransform(doc, r.componentDefId, undefined, editingCompInfo);
      const { u, v } = cadOrthonormalBasis(r.normal ?? { x: 0, y: 0, z: 1 });
      const uAx = r.uAxis ?? u;
      const vAx = r.vAxis ?? v;
      const wU = r.widthU ?? r.widthX;
      const hV = r.heightV ?? r.lengthY;
      const c0 = r.origin;
      const c1 = { x: c0.x + uAx.x * wU, y: c0.y + uAx.y * wU, z: c0.z + uAx.z * wU };
      const c2 = { x: c1.x + vAx.x * hV, y: c1.y + vAx.y * hV, z: c1.z + vAx.z * hV };
      const c3 = { x: c0.x + vAx.x * hV, y: c0.y + vAx.y * hV, z: c0.z + vAx.z * hV };
      for (const c of [c0, c1, c2, c3]) pushPt(c, tr);
    } else if (s.type === "sketch_circle") {
      const c = doc.sketchCircles.find((x) => x.id === s.id);
      if (!c) continue;
      const tr = getSelectionScopeTransform(doc, c.componentDefId, undefined, editingCompInfo);
      const { u, v } = cadOrthonormalBasis(c.normal ?? { x: 0, y: 0, z: 1 });
      for (const [du, dv] of [
        [c.radiusMm, 0],
        [-c.radiusMm, 0],
        [0, c.radiusMm],
        [0, -c.radiusMm],
      ]) {
        pushPt(
          {
            x: c.center.x + u.x * du + v.x * dv,
            y: c.center.y + u.y * du + v.y * dv,
            z: c.center.z + u.z * du + v.z * dv,
          },
          tr
        );
      }
    } else if (s.type === "sketch_arc") {
      const a = doc.sketchArcs.find((x) => x.id === s.id);
      if (!a) continue;
      const tr = getSelectionScopeTransform(doc, a.componentDefId, undefined, editingCompInfo);
      pushPt(a.p1, tr);
      pushPt(a.midPoint, tr);
      pushPt(a.p2, tr);
    } else if (s.type === "sketch_spiral") {
      const sp = (doc.sketchSpirals ?? []).find((x) => x.id === s.id);
      if (!sp) continue;
      const tr = getSelectionScopeTransform(doc, sp.componentDefId, undefined, editingCompInfo);
      for (const pt of tessellateSketchSpiral(sp, 36)) pushPt(pt, tr);
    } else if (s.type === "sketch_spiral") {
      const sp = (doc.sketchSpirals ?? []).find((x) => x.id === s.id);
      if (!sp) continue;
      const tr = getSelectionScopeTransform(doc, sp.componentDefId, undefined, editingCompInfo);
      for (const pt of tessellateSketchSpiral(sp, 36)) pushPt(pt, tr);
    }
  }

  if (pts.length === 0) return null;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  let sumX = 0,
    sumY = 0,
    sumZ = 0;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    minZ = Math.min(minZ, p.z);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
    maxZ = Math.max(maxZ, p.z);
    sumX += p.x;
    sumY += p.y;
    sumZ += p.z;
  }
  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
    center: { x: sumX / pts.length, y: sumY / pts.length, z: sumZ / pts.length },
    bboxCenter: { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5, z: (minZ + maxZ) * 0.5 },
    pointCount: pts.length,
  };
}

function copyFaceMaterialsToAutofoldChildren(
  faceMaterials: Record<string, { materialId: CadMaterialId; surfaceFinish: CadSurfaceFinish }> | undefined,
  faces: CadBRepFace[]
): Record<string, { materialId: CadMaterialId; surfaceFinish: CadSurfaceFinish }> | undefined {
  if (!faceMaterials) return undefined;
  const next = { ...faceMaterials };
  for (const nf of faces) {
    if (!next[nf.id]) {
      const baseId = nf.id.replace(/_af\d+$/, "");
      if (next[baseId]) next[nf.id] = { ...next[baseId] };
    }
  }
  return next;
}

export function extrudedShapeToBRepFallback(s: CadSolidExtrudedShape): CadSolidBRep | null {
  const pts2D: CadVec2[] = [];
  const sourceArcs: CadAnalyticalArcMeta[] = [];
  s.segments.forEach((seg, segIdx) => {
    if (seg.type === "line") {
      pts2D.push(seg.p1);
    } else {
      const steps = computeSmoothArcSteps(seg.radiusMm, seg.endAngleRad - seg.startAngleRad, 48, 192);
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        const ang = seg.startAngleRad + (seg.endAngleRad - seg.startAngleRad) * t;
        pts2D.push({
          x: seg.center.x + seg.radiusMm * Math.cos(ang),
          y: seg.center.y + seg.radiusMm * Math.sin(ang),
        });
      }
      sourceArcs.push({
        id: `${s.id}-arc-${segIdx}`,
        center: { x: seg.center.x, y: seg.center.y, z: s.zBottom },
        radiusMm: seg.radiusMm,
        normal: { x: 0, y: 0, z: 1 },
        startAngleRad: seg.startAngleRad,
        endAngleRad: seg.endAngleRad,
        p1: { x: seg.p1.x, y: seg.p1.y, z: s.zBottom },
        p2: { x: seg.p2.x, y: seg.p2.y, z: s.zBottom },
      });
    }
  });
  if (pts2D.length < 3) return null;
  const boundary3D: CadVec3[] = pts2D.map((p) => ({ x: p.x, y: p.y, z: s.zBottom }));
  const brep = buildWatertightPrismBRep(
    s.id,
    s.name,
    s.camKind,
    boundary3D,
    { x: 0, y: 0, z: 1 },
    s.heightMm,
    Boolean(s.isHole),
    s.materialId,
    s.surfaceFinish,
    s.componentDefId,
    sourceArcs.length > 0 ? sourceArcs : undefined
  );
  if (!brep) return null;
  return { ...brep, hasCustomMaterial: s.hasCustomMaterial };
}

/**
 * Scales a whole solid OR a subset of vertices (e.g. 4 edges + 1 face of an object!)
 * around pivotLocal by (scale.x, scale.y, scale.z). Preserves manifoldness via autofold.
 */
export function scaleSolidOrSubset(
  solid: CadSolid,
  affectedVerts: Set<number> | "all",
  pivotLocal: CadVec3,
  scale: CadVec3
): CadSolid {
  const sx = Math.abs(scale.x) < 0.02 ? (scale.x >= 0 ? 0.02 : -0.02) : scale.x;
  const sy = Math.abs(scale.y) < 0.02 ? (scale.y >= 0 ? 0.02 : -0.02) : scale.y;
  const sz = Math.abs(scale.z) < 0.02 ? (scale.z >= 0 ? 0.02 : -0.02) : scale.z;
  const safeScale = { x: sx, y: sy, z: sz };

  if (solid.kind === "box" && affectedVerts === "all" && sx > 0 && sy > 0 && sz > 0) {
    const pMin = scalePointAroundPivot(solid.origin, pivotLocal, safeScale);
    const pMax = scalePointAroundPivot(
      {
        x: solid.origin.x + solid.sizeX,
        y: solid.origin.y + solid.sizeY,
        z: solid.origin.z + solid.sizeZ,
      },
      pivotLocal,
      safeScale
    );
    return {
      ...solid,
      origin: {
        x: Math.min(pMin.x, pMax.x),
        y: Math.min(pMin.y, pMax.y),
        z: Math.min(pMin.z, pMax.z),
      },
      sizeX: Math.max(1, Math.abs(pMax.x - pMin.x)),
      sizeY: Math.max(1, Math.abs(pMax.y - pMin.y)),
      sizeZ: Math.max(1, Math.abs(pMax.z - pMin.z)),
    };
  }

  if (solid.kind === "cylinder" && affectedVerts === "all") {
    const n = normalizeCadVec(solid.normal);
    const nextCenter = scalePointAroundPivot(solid.center, pivotLocal, safeScale);
    const axisScale = Math.abs(n.x * sx) + Math.abs(n.y * sy) + Math.abs(n.z * sz);
    const radScale =
      Math.abs(n.z) >= 0.85
        ? (Math.abs(sx) + Math.abs(sy)) * 0.5
        : Math.abs(n.x) >= 0.85
        ? (Math.abs(sy) + Math.abs(sz)) * 0.5
        : (Math.abs(sx) + Math.abs(sz)) * 0.5;
    return {
      ...solid,
      center: nextCenter,
      radiusMm: Math.max(0.5, solid.radiusMm * Math.max(0.05, radScale)),
      heightMm: Math.max(1, solid.heightMm * Math.max(0.05, axisScale)),
    };
  }

  if (solid.kind === "extruded_shape" && affectedVerts === "all") {
    const z0 = pivotLocal.z + (solid.zBottom - pivotLocal.z) * sz;
    const z1 = pivotLocal.z + (solid.zBottom + solid.heightMm - pivotLocal.z) * sz;
    const uniformXY = Math.abs(Math.abs(sx) - Math.abs(sy)) < 1e-3 && sx > 0 && sy > 0;
    if (uniformXY) {
      return {
        ...solid,
        zBottom: Math.min(z0, z1),
        heightMm: Math.max(1, Math.abs(z1 - z0)),
        segments: solid.segments.map((seg) =>
          seg.type === "line"
            ? {
                ...seg,
                p1: {
                  x: pivotLocal.x + (seg.p1.x - pivotLocal.x) * sx,
                  y: pivotLocal.y + (seg.p1.y - pivotLocal.y) * sy,
                },
                p2: {
                  x: pivotLocal.x + (seg.p2.x - pivotLocal.x) * sx,
                  y: pivotLocal.y + (seg.p2.y - pivotLocal.y) * sy,
                },
              }
            : {
                ...seg,
                radiusMm: Math.max(0.5, seg.radiusMm * sx),
                center: {
                  x: pivotLocal.x + (seg.center.x - pivotLocal.x) * sx,
                  y: pivotLocal.y + (seg.center.y - pivotLocal.y) * sy,
                },
                p1: {
                  x: pivotLocal.x + (seg.p1.x - pivotLocal.x) * sx,
                  y: pivotLocal.y + (seg.p1.y - pivotLocal.y) * sy,
                },
                p2: {
                  x: pivotLocal.x + (seg.p2.x - pivotLocal.x) * sx,
                  y: pivotLocal.y + (seg.p2.y - pivotLocal.y) * sy,
                },
              }
        ),
      };
    }
    const brepFromShape = extrudedShapeToBRepFallback(solid);
    if (brepFromShape) {
      return scaleSolidOrSubset(brepFromShape, affectedVerts, pivotLocal, safeScale);
    }
    return solid;
  }

  const baseBrep =
    solid.kind === "box"
      ? boxToBRep(solid)
      : solid.kind === "brep"
      ? solid
      : null;
  if (!baseBrep) return solid;

  const isWhole = affectedVerts === "all";
  const nextVerts = baseBrep.vertices.map((v, idx) =>
    isWhole || affectedVerts.has(idx)
      ? scalePointAroundPivot(v, pivotLocal, safeScale)
      : { ...v }
  );

  // If negative mirror odd number of axes on whole solid, flip face winding to keep outward normals
  const mirrorParity =
    isWhole && (sx < 0 ? 1 : 0) + (sy < 0 ? 1 : 0) + (sz < 0 ? 1 : 0) === 1;
  const rawFaces = mirrorParity
    ? baseBrep.faces.map((f) => ({ ...f, vertexIndices: [...f.vertexIndices].reverse() }))
    : baseBrep.faces;
  const nextFaces = normalizeAndAutofoldFaces(nextVerts, rawFaces);
  const nextFaceMats = copyFaceMaterialsToAutofoldChildren(baseBrep.faceMaterials, nextFaces);

  let nextArcCurves = baseBrep.arcCurves;
  if (nextArcCurves && nextArcCurves.length > 0) {
    const isUniformAll =
      Math.abs(sx - sy) < 1e-3 && Math.abs(sy - sz) < 1e-3 && sx > 0;
    nextArcCurves = nextArcCurves
      .filter((ac) => {
        const allTouched = isWhole || ac.vertexIndices.every((vi) => affectedVerts.has(vi));
        const noneTouched = !isWhole && ac.vertexIndices.every((vi) => !affectedVerts.has(vi));
        return noneTouched || (allTouched && isUniformAll);
      })
      .map((ac) => {
        const allTouched = isWhole || ac.vertexIndices.every((vi) => affectedVerts.has(vi));
        if (!allTouched) return ac;
        return {
          ...ac,
          center: scalePointAroundPivot(ac.center, pivotLocal, safeScale),
          radiusMm: Math.max(0.5, ac.radiusMm * sx),
          p1: scalePointAroundPivot(ac.p1, pivotLocal, safeScale),
          p2: scalePointAroundPivot(ac.p2, pivotLocal, safeScale),
        };
      });
  }

  return {
    ...baseBrep,
    vertices: nextVerts,
    faces: nextFaces,
    faceMaterials: nextFaceMats,
    arcCurves: nextArcCurves,
  };
}

/**
 * Rotates a whole solid OR a selected subset of vertices (e.g. upper marked part after splitting with lines!)
 * around pivotLocal along axisUnit by angleRad. Supports bending/kinking ("Abknicken") while keeping watertight faces.
 */
export function rotateSolidOrSubset(
  solid: CadSolid,
  affectedVerts: Set<number> | "all",
  pivotLocal: CadVec3,
  axisUnit: CadVec3,
  angleRad: number
): CadSolid {
  if (Math.abs(angleRad) < 1e-6) return solid;
  const k = normalizeCadVec(axisUnit);

  if (solid.kind === "cylinder" && affectedVerts === "all") {
    const nextCenter = rotatePointAroundAxis(solid.center, pivotLocal, k, angleRad);
    const nextNormal = normalizeCadVec(
      rotatePointAroundAxis(solid.normal, { x: 0, y: 0, z: 0 }, k, angleRad)
    );
    return {
      ...solid,
      center: nextCenter,
      normal: nextNormal,
    };
  }

  if (solid.kind === "extruded_shape") {
    const isPureZ = Math.abs(k.z) >= 0.999 && affectedVerts === "all";
    if (isPureZ) {
      const zAng = k.z >= 0 ? angleRad : -angleRad;
      const rot2 = (pt: CadVec2): CadVec2 => {
        const dx = pt.x - pivotLocal.x;
        const dy = pt.y - pivotLocal.y;
        const c = Math.cos(zAng);
        const s = Math.sin(zAng);
        return {
          x: pivotLocal.x + dx * c - dy * s,
          y: pivotLocal.y + dx * s + dy * c,
        };
      };
      return {
        ...solid,
        segments: solid.segments.map((seg) =>
          seg.type === "line"
            ? { ...seg, p1: rot2(seg.p1), p2: rot2(seg.p2) }
            : {
                ...seg,
                center: rot2(seg.center),
                p1: rot2(seg.p1),
                p2: rot2(seg.p2),
                startAngleRad: seg.startAngleRad + zAng,
                endAngleRad: seg.endAngleRad + zAng,
              }
        ),
      };
    }
    const brepFromShape = extrudedShapeToBRepFallback(solid);
    if (brepFromShape) {
      return rotateSolidOrSubset(brepFromShape, affectedVerts, pivotLocal, k, angleRad);
    }
    return solid;
  }

  const baseBrep =
    solid.kind === "box"
      ? boxToBRep(solid)
      : solid.kind === "brep"
      ? solid
      : null;
  if (!baseBrep) return solid;

  const isWhole = affectedVerts === "all";
  const nextVerts = baseBrep.vertices.map((v, idx) =>
    isWhole || affectedVerts.has(idx)
      ? rotatePointAroundAxis(v, pivotLocal, k, angleRad)
      : { ...v }
  );

  const nextFaces = normalizeAndAutofoldFaces(nextVerts, baseBrep.faces);
  const nextFaceMats = copyFaceMaterialsToAutofoldChildren(baseBrep.faceMaterials, nextFaces);

  let nextArcCurves = baseBrep.arcCurves;
  if (nextArcCurves && nextArcCurves.length > 0) {
    nextArcCurves = nextArcCurves
      .filter((ac) => {
        const allTouched = isWhole || ac.vertexIndices.every((vi) => affectedVerts.has(vi));
        const noneTouched = !isWhole && ac.vertexIndices.every((vi) => !affectedVerts.has(vi));
        return allTouched || noneTouched;
      })
      .map((ac) => {
        const allTouched = isWhole || ac.vertexIndices.every((vi) => affectedVerts.has(vi));
        if (!allTouched) return ac;
        const nextCenter = rotatePointAroundAxis(ac.center, pivotLocal, k, angleRad);
        const nextNormal = normalizeCadVec(
          rotatePointAroundAxis(ac.normal, { x: 0, y: 0, z: 0 }, k, angleRad)
        );
        const nextP1 = rotatePointAroundAxis(ac.p1, pivotLocal, k, angleRad);
        const nextP2 = rotatePointAroundAxis(ac.p2, pivotLocal, k, angleRad);
        const { u, v } = cadOrthonormalBasis(nextNormal);
        const r1 = subCadVec(nextP1, nextCenter);
        const r2 = subCadVec(nextP2, nextCenter);
        const startAngleRad = Math.atan2(dotCadVec(r1, v), dotCadVec(r1, u));
        let endAngleRad = Math.atan2(dotCadVec(r2, v), dotCadVec(r2, u));
        const origSweep = ac.endAngleRad - ac.startAngleRad;
        if (origSweep > 0 && endAngleRad <= startAngleRad) endAngleRad += Math.PI * 2;
        if (origSweep < 0 && endAngleRad >= startAngleRad) endAngleRad -= Math.PI * 2;
        return {
          ...ac,
          center: nextCenter,
          normal: nextNormal,
          p1: nextP1,
          p2: nextP2,
          startAngleRad,
          endAngleRad,
        };
      });
  }

  return {
    ...baseBrep,
    vertices: nextVerts,
    faces: nextFaces,
    faceMaterials: nextFaceMats,
    arcCurves: nextArcCurves,
  };
}

/**
 * Realigns a component definition's local coordinate system so that the chosen
 * instance acquires origin `newOriginWorld` and orthonormal right-handed `newAxes`,
 * while keeping EVERY instance's vertices/curves in the exact same world-space positions.
 */
export function reorientComponentLocalAxes(
  doc: CadProjectDoc,
  instanceId: string,
  newOriginWorld: CadVec3,
  newXPointWorld: CadVec3,
  newYPointWorld: CadVec3
): CadProjectDoc {
  const targetInst = doc.componentInstances.find((i) => i.id === instanceId);
  if (!targetInst) return doc;
  const newAxesRaw = realignAxesFromOriginXY(
    newOriginWorld,
    newXPointWorld,
    newYPointWorld
  );
  if (!newAxesRaw) return doc;

  const oldOffset = targetInst.offset;
  const oldAxes = normalizeComponentAxes(targetInst.axes);
  const newAxes = normalizeComponentAxes(newAxesRaw);
  const newAxesStored = isIdentityComponentAxes(newAxes) ? undefined : newAxes;

  const rotationChanged =
    Math.abs(dotCadVec(oldAxes.xAxis, newAxes.xAxis) - 1) > 1e-4 ||
    Math.abs(dotCadVec(oldAxes.yAxis, newAxes.yAxis) - 1) > 1e-4 ||
    Math.abs(dotCadVec(oldAxes.zAxis, newAxes.zAxis) - 1) > 1e-4;

  const xfPt = (pLocal: CadVec3): CadVec3 =>
    compWorldToLocal(
      compLocalToWorld(pLocal, oldOffset, oldAxes),
      newOriginWorld,
      newAxes
    );

  const xfDir = (dLocal: CadVec3): CadVec3 =>
    normalizeCadVec(compDirToLocal(compDirToWorld(dLocal, oldAxes), newAxes));

  const defId = targetInst.definitionId;

  const nextSolids = doc.solids.map((s) => {
    if (s.componentDefId !== defId) return s;
    if (s.kind === "cylinder") {
      return {
        ...s,
        center: xfPt(s.center),
        normal: xfDir(s.normal),
      };
    }
    if (s.kind === "box") {
      if (!rotationChanged) {
        return {
          ...s,
          origin: xfPt(s.origin),
        };
      }
      const brep = boxToBRep(s);
      const nextVerts = brep.vertices.map(xfPt);
      const nextFaces = brep.faces.map((f) => ({
        ...f,
        normal: xfDir(f.normal),
      }));
      return {
        ...brep,
        vertices: nextVerts,
        faces: nextFaces,
      };
    }
    if (s.kind === "extruded_shape") {
      if (!rotationChanged) {
        const dShift = subCadVec(xfPt({ x: 0, y: 0, z: s.zBottom }), {
          x: 0,
          y: 0,
          z: s.zBottom,
        });
        return {
          ...s,
          zBottom: s.zBottom + dShift.z,
          segments: s.segments.map((seg) =>
            seg.type === "line"
              ? {
                  ...seg,
                  p1: { x: seg.p1.x + dShift.x, y: seg.p1.y + dShift.y },
                  p2: { x: seg.p2.x + dShift.x, y: seg.p2.y + dShift.y },
                }
              : {
                  ...seg,
                  center: { x: seg.center.x + dShift.x, y: seg.center.y + dShift.y },
                  p1: { x: seg.p1.x + dShift.x, y: seg.p1.y + dShift.y },
                  p2: { x: seg.p2.x + dShift.x, y: seg.p2.y + dShift.y },
                }
          ),
        };
      }
      const brep = extrudedShapeToBRepFallback(s);
      if (brep) {
        const nextVerts = brep.vertices.map(xfPt);
        const nextFaces = brep.faces.map((f) => ({
          ...f,
          normal: xfDir(f.normal),
        }));
        return {
          ...brep,
          vertices: nextVerts,
          faces: nextFaces,
        };
      }
      return s;
    }
    // brep
    const nextVerts = s.vertices.map(xfPt);
    const nextFaces = s.faces.map((f) => ({
      ...f,
      normal: xfDir(f.normal),
    }));
    const nextArcCurves = s.arcCurves?.map((ac) => {
      const nextCenter = xfPt(ac.center);
      const nextNormal = xfDir(ac.normal);
      const nextP1 = xfPt(ac.p1);
      const nextP2 = xfPt(ac.p2);
      const { u, v } = cadOrthonormalBasis(nextNormal);
      const r1 = subCadVec(nextP1, nextCenter);
      const r2 = subCadVec(nextP2, nextCenter);
      const startAngleRad = Math.atan2(dotCadVec(r1, v), dotCadVec(r1, u));
      let endAngleRad = Math.atan2(dotCadVec(r2, v), dotCadVec(r2, u));
      const origSweep = ac.endAngleRad - ac.startAngleRad;
      if (origSweep > 0 && endAngleRad <= startAngleRad) endAngleRad += Math.PI * 2;
      if (origSweep < 0 && endAngleRad >= startAngleRad) endAngleRad -= Math.PI * 2;
      return {
        ...ac,
        center: nextCenter,
        normal: nextNormal,
        p1: nextP1,
        p2: nextP2,
        startAngleRad,
        endAngleRad,
      };
    });
    return {
      ...s,
      vertices: nextVerts,
      faces: nextFaces,
      arcCurves: nextArcCurves,
    };
  });

  const nextSketchLines = doc.sketchLines.map((l) =>
    l.componentDefId === defId ? { ...l, p1: xfPt(l.p1), p2: xfPt(l.p2) } : l
  );

  const nextSketchRects = doc.sketchRects.map((r) => {
    if (r.componentDefId !== defId) return r;
    const baseN = r.normal ?? { x: 0, y: 0, z: 1 };
    const { u, v } = cadOrthonormalBasis(baseN);
    const nextN = xfDir(baseN);
    const nextU = xfDir(r.uAxis ?? u);
    const nextV = xfDir(r.vAxis ?? v);
    const nextOrigin = xfPt(r.origin);
    return {
      ...r,
      origin: nextOrigin,
      normal: nextN,
      uAxis: nextU,
      vAxis: nextV,
      widthU: r.widthU ?? r.widthX,
      heightV: r.heightV ?? r.lengthY,
    };
  });

  const nextSketchCircles = doc.sketchCircles.map((c) =>
    c.componentDefId === defId
      ? { ...c, center: xfPt(c.center), normal: xfDir(c.normal) }
      : c
  );

  const nextSketchArcs = doc.sketchArcs.map((a) => {
    if (a.componentDefId !== defId) return a;
    const nextCenter = xfPt(a.center);
    const nextNormal = xfDir(a.normal);
    const nextP1 = xfPt(a.p1);
    const nextP2 = xfPt(a.p2);
    const { u, v } = cadOrthonormalBasis(nextNormal);
    const r1 = subCadVec(nextP1, nextCenter);
    const r2 = subCadVec(nextP2, nextCenter);
    const startAngleRad = Math.atan2(dotCadVec(r1, v), dotCadVec(r1, u));
    let endAngleRad = Math.atan2(dotCadVec(r2, v), dotCadVec(r2, u));
    const origSweep = a.endAngleRad - a.startAngleRad;
    if (origSweep > 0 && endAngleRad <= startAngleRad) endAngleRad += Math.PI * 2;
    if (origSweep < 0 && endAngleRad >= startAngleRad) endAngleRad -= Math.PI * 2;
    const midAngle = (startAngleRad + endAngleRad) * 0.5;
    const midPoint: CadVec3 = {
      x: nextCenter.x + (u.x * Math.cos(midAngle) + v.x * Math.sin(midAngle)) * a.radiusMm,
      y: nextCenter.y + (u.y * Math.cos(midAngle) + v.y * Math.sin(midAngle)) * a.radiusMm,
      z: nextCenter.z + (u.z * Math.cos(midAngle) + v.z * Math.sin(midAngle)) * a.radiusMm,
    };
    return {
      ...a,
      center: nextCenter,
      normal: nextNormal,
      p1: nextP1,
      p2: nextP2,
      startAngleRad,
      endAngleRad,
      midPoint,
    };
  });

  const nextSketchSpirals = (doc.sketchSpirals ?? []).map((sp) => {
    if (sp.componentDefId !== defId) return sp;
    return {
      ...sp,
      center: xfPt(sp.center),
      normal: xfDir(sp.normal),
      startPoint: xfPt(sp.startPoint),
    };
  });

  const nextSketchFaces = doc.sketchFaces.map((sf) => {
    if (sf.componentDefId !== defId) return sf;
    return {
      ...sf,
      boundaryPoints: sf.boundaryPoints.map(xfPt),
      planeNormal: xfDir(sf.planeNormal),
      arcCurves: sf.arcCurves?.map((ac) => {
        const nextCenter = xfPt(ac.center);
        const nextNormal = xfDir(ac.normal);
        const nextP1 = xfPt(ac.p1);
        const nextP2 = xfPt(ac.p2);
        const { u, v } = cadOrthonormalBasis(nextNormal);
        const r1 = subCadVec(nextP1, nextCenter);
        const r2 = subCadVec(nextP2, nextCenter);
        const startAngleRad = Math.atan2(dotCadVec(r1, v), dotCadVec(r1, u));
        let endAngleRad = Math.atan2(dotCadVec(r2, v), dotCadVec(r2, u));
        const origSweep = ac.endAngleRad - ac.startAngleRad;
        if (origSweep > 0 && endAngleRad <= startAngleRad) endAngleRad += Math.PI * 2;
        if (origSweep < 0 && endAngleRad >= startAngleRad) endAngleRad -= Math.PI * 2;
        return {
          ...ac,
          center: nextCenter,
          normal: nextNormal,
          p1: nextP1,
          p2: nextP2,
          startAngleRad,
          endAngleRad,
        };
      }),
    };
  });

  // Update target instance & all sibling instances so world coordinates remain invariant!
  const newOriginInOldLocal = compWorldToLocal(newOriginWorld, oldOffset, oldAxes);
  const nextInstances = doc.componentInstances.map((inst) => {
    if (inst.definitionId !== defId) return inst;
    if (inst.id === instanceId) {
      return {
        ...inst,
        offset: { ...newOriginWorld },
        axes: newAxesStored,
      };
    }
    const instOldAxes = normalizeComponentAxes(inst.axes);
    const instNewOffset = compLocalToWorld(
      newOriginInOldLocal,
      inst.offset,
      instOldAxes
    );
    const mapCol = (col: CadVec3) =>
      compDirToWorld(compDirToLocal(col, oldAxes), instOldAxes);
    const instNewAxes = normalizeComponentAxes({
      xAxis: mapCol(newAxes.xAxis),
      yAxis: mapCol(newAxes.yAxis),
      zAxis: mapCol(newAxes.zAxis),
    });
    return {
      ...inst,
      offset: instNewOffset,
      axes: isIdentityComponentAxes(instNewAxes) ? undefined : instNewAxes,
    };
  });

  return {
    ...doc,
    solids: nextSolids,
    sketchLines: nextSketchLines,
    sketchRects: nextSketchRects,
    sketchCircles: nextSketchCircles,
    sketchArcs: nextSketchArcs,
    sketchSpirals: nextSketchSpirals,
    sketchFaces: nextSketchFaces,
    componentInstances: nextInstances,
  };
}

function mirrorArcMetaAcrossPlane(
  ac: CadAnalyticalArcMeta,
  originLocal: CadVec3,
  normalUnit: CadVec3
): CadAnalyticalArcMeta {
  const nextCenter = mirrorPointAcrossPlane(ac.center, originLocal, normalUnit);
  const nextP1 = mirrorPointAcrossPlane(ac.p1, originLocal, normalUnit);
  const nextP2 = mirrorPointAcrossPlane(ac.p2, originLocal, normalUnit);
  const origMidAng = (ac.startAngleRad + ac.endAngleRad) * 0.5;
  const { u: ou, v: ov } = cadOrthonormalBasis(ac.normal);
  const origMid = {
    x: ac.center.x + (ou.x * Math.cos(origMidAng) + ov.x * Math.sin(origMidAng)) * ac.radiusMm,
    y: ac.center.y + (ou.y * Math.cos(origMidAng) + ov.y * Math.sin(origMidAng)) * ac.radiusMm,
    z: ac.center.z + (ou.z * Math.cos(origMidAng) + ov.z * Math.sin(origMidAng)) * ac.radiusMm,
  };
  const nextMid = mirrorPointAcrossPlane(origMid, originLocal, normalUnit);
  const nextNormal = normalizeCadVec(mirrorDirAcrossPlane(ac.normal, normalUnit));
  const { u, v } = cadOrthonormalBasis(nextNormal);
  const r1 = subCadVec(nextP1, nextCenter);
  const rm = subCadVec(nextMid, nextCenter);
  const r2 = subCadVec(nextP2, nextCenter);
  const startAngleRad = Math.atan2(dotCadVec(r1, v), dotCadVec(r1, u));
  const midAngleRaw = Math.atan2(dotCadVec(rm, v), dotCadVec(rm, u));
  const endAngleRaw = Math.atan2(dotCadVec(r2, v), dotCadVec(r2, u));
  const normPos = (ang: number) => {
    let d = ang - startAngleRad;
    while (d < 0) d += Math.PI * 2;
    while (d >= Math.PI * 2) d -= Math.PI * 2;
    return d;
  };
  const dMidPos = normPos(midAngleRaw);
  const dEndPos = normPos(endAngleRaw);
  const endAngleRad =
    dMidPos <= dEndPos + 1e-3
      ? startAngleRad + dEndPos
      : startAngleRad + (dEndPos - Math.PI * 2);
  return {
    ...ac,
    center: nextCenter,
    normal: nextNormal,
    p1: nextP1,
    p2: nextP2,
    startAngleRad,
    endAngleRad,
  };
}

/**
 * Mirrors any CadSolid across a local plane (originLocal, normalLocal) cleanly,
 * reversing polygon vertex winding so outward face normals always point outward.
 */
export function mirrorSolidAcrossPlane(
  solid: CadSolid,
  originLocal: CadVec3,
  normalLocal: CadVec3
): CadSolid {
  const n = normalizeCadVec(normalLocal);
  if (solid.kind === "cylinder") {
    return {
      ...solid,
      center: mirrorPointAcrossPlane(solid.center, originLocal, n),
      normal: normalizeCadVec(mirrorDirAcrossPlane(solid.normal, n)),
    };
  }
  const baseBrep =
    solid.kind === "box"
      ? boxToBRep(solid)
      : solid.kind === "extruded_shape"
      ? extrudedShapeToBRepFallback(solid)
      : solid;
  if (!baseBrep || baseBrep.kind !== "brep") return solid;

  const nextVertices = baseBrep.vertices.map((v) =>
    mirrorPointAcrossPlane(v, originLocal, n)
  );
  const nextFaces: CadBRepFace[] = baseBrep.faces.map((f) => {
    const rev = [...f.vertexIndices].reverse();
    const nPoly = computePolygonNormal(rev.map((vi) => nextVertices[vi]));
    const mirN = normalizeCadVec(mirrorDirAcrossPlane(f.normal, n));
    const finalLoops = dotCadVec(nPoly, mirN) >= 0 ? rev : [...rev].reverse();
    return {
      ...f,
      vertexIndices: finalLoops,
      holeLoops: f.holeLoops?.map((hl) => [...hl].reverse()),
      normal: computePolygonNormal(finalLoops.map((vi) => nextVertices[vi])),
    };
  });
  const nextArcCurves = baseBrep.arcCurves?.map((ac) => ({
    ...mirrorArcMetaAcrossPlane(ac, originLocal, n),
    vertexIndices: [...ac.vertexIndices],
  }));

  return {
    ...baseBrep,
    vertices: nextVertices,
    faces: nextFaces,
    arcCurves: nextArcCurves,
  };
}

/**
 * SketchUp "Make Unique" ("Eigenständig machen"):
 * Detaches selected component instances into newly cloned definitions (solids, sketches, dimensions),
 * and bakes any mirrored axes (det = -1) into local geometry so the unique component returns to right-handed axes (det = +1).
 */
export function makeComponentInstancesUnique(
  doc: CadProjectDoc,
  instanceIds: string[]
): { doc: CadProjectDoc; newDefIds: string[]; updatedInstIds: string[] } {
  const selectedInstIdSet = new Set(instanceIds);
  const selectedInsts = doc.componentInstances.filter((i) =>
    selectedInstIdSet.has(i.id)
  );
  if (selectedInsts.length === 0) {
    return { doc, newDefIds: [], updatedInstIds: [] };
  }

  let nextDefs = [...doc.componentDefs];
  let nextInsts = [...doc.componentInstances];
  let nextSolids = [...doc.solids];
  let nextLines = [...doc.sketchLines];
  let nextFaces = [...doc.sketchFaces];
  let nextRects = [...doc.sketchRects];
  let nextCircles = [...doc.sketchCircles];
  let nextArcs = [...doc.sketchArcs];
  let nextSpirals = [...(doc.sketchSpirals ?? [])];
  let nextDims: CadTapeDimension[] = [...(doc.dimensions ?? [])];
  let nextHardwareItems = (doc.hardwareItems ?? []).map((h) => ({ ...h }));

  const newDefIds: string[] = [];
  const updatedInstIds: string[] = [];
  const stamp = Date.now();
  let cloneSeq = 0;

  const usedDefIds = new Set(nextDefs.map((d) => d.id));
  const usedDefNames = new Set(nextDefs.map((d) => d.definitionName));
  const usedSolidIds = new Set(nextSolids.map((s) => s.id));
  const usedLineIds = new Set(nextLines.map((x) => x.id));
  const usedRectIds = new Set(nextRects.map((x) => x.id));
  const usedCircleIds = new Set(nextCircles.map((x) => x.id));
  const usedArcIds = new Set(nextArcs.map((x) => x.id));
  const usedSpiralIds = new Set(nextSpirals.map((x) => x.id));
  const usedFaceIds = new Set(nextFaces.map((x) => x.id));
  const usedDimIds = new Set(nextDims.map((x) => x.id));
  const allocId = (used: Set<string>, base: string): string => {
    let cand = base;
    let k = 1;
    while (used.has(cand)) {
      k += 1;
      cand = `${base}-${k}`;
    }
    used.add(cand);
    return cand;
  };

  // Group all selected instances of the same definition together so e.g. 2 of 4 selected instances stay linked under one shared new definition
  const groupsMap = new Map<string, typeof selectedInsts>();
  for (const inst of selectedInsts) {
    const arr = groupsMap.get(inst.definitionId) ?? [];
    arr.push(inst);
    groupsMap.set(inst.definitionId, arr);
  }

  for (const grp of groupsMap.values()) {
    const defId = grp[0].definitionId;
    const defObj = nextDefs.find((d) => d.id === defId);
    if (!defObj) continue;
    const allOfDef = nextInsts.filter((i) => i.definitionId === defId);
    const hasMirrored = grp.every((i) => isComponentAxesMirrored(i.axes));
    // Split whenever unselected instances of this definition still exist OR when baking all-mirrored handedness
    if (grp.length >= allOfDef.length && !hasMirrored) {
      continue;
    }

    cloneSeq += 1;
    let newDefId = `${defId}-eigen-${stamp}-${cloneSeq}`;
    while (usedDefIds.has(newDefId)) {
      cloneSeq += 1;
      newDefId = `${defId}-eigen-${stamp}-${cloneSeq}`;
    }
    usedDefIds.add(newDefId);
    newDefIds.push(newDefId);

    const baseName = defObj.definitionName
      .replace(/_E\d+$/, "")
      .replace(/_\d+$/, "")
      .replace(/\s*\(Eigenständig.*\)$/i, "");
    let nameIdx = cloneSeq;
    let nextDefName = `${baseName}_E${nameIdx}`;
    while (usedDefNames.has(nextDefName)) {
      nameIdx += 1;
      nextDefName = `${baseName}_E${nameIdx}`;
    }
    usedDefNames.add(nextDefName);

    nextDefs.push({
      ...defObj,
      id: newDefId,
      definitionName: nextDefName,
    });

    const mirOrig: CadVec3 = { x: 0, y: 0, z: 0 };
    const mirNormX: CadVec3 = { x: 1, y: 0, z: 0 };

    // Clone solids of defId (remapping sourceCylinderId references cleanly)
    const solidIdMap = new Map<string, string>();
    const defSolids = nextSolids.filter((s) => s.componentDefId === defId);
    defSolids.forEach((s, idx) => {
      solidIdMap.set(s.id, allocId(usedSolidIds, `${s.id}-u-${stamp}-${cloneSeq}-${idx}`));
    });
    for (const s of defSolids) {
      const mappedId = solidIdMap.get(s.id)!;
      const clonedBase: CadSolid = {
        ...s,
        id: mappedId,
        componentDefId: newDefId,
        ...(s.kind === "brep" && s.sourceCylinderId && solidIdMap.has(s.sourceCylinderId)
          ? { sourceCylinderId: solidIdMap.get(s.sourceCylinderId) }
          : {}),
      };
      nextSolids.push(
        hasMirrored
          ? { ...mirrorSolidAcrossPlane(clonedBase, mirOrig, mirNormX), id: mappedId, componentDefId: newDefId }
          : clonedBase
      );
    }

    // Clone sketchLines
    for (const l of nextLines.filter((x) => x.componentDefId === defId)) {
      const nid = allocId(usedLineIds, `${l.id}-u-${stamp}-${cloneSeq}`);
      nextLines.push({
        ...l,
        id: nid,
        componentDefId: newDefId,
        p1: hasMirrored ? mirrorPointAcrossPlane(l.p1, mirOrig, mirNormX) : { ...l.p1 },
        p2: hasMirrored ? mirrorPointAcrossPlane(l.p2, mirOrig, mirNormX) : { ...l.p2 },
      });
    }

    // Clone sketchRects
    for (const r of nextRects.filter((x) => x.componentDefId === defId)) {
      const nid = allocId(usedRectIds, `${r.id}-u-${stamp}-${cloneSeq}`);
      const baseN = r.normal ?? { x: 0, y: 0, z: 1 };
      const { u, v } = cadOrthonormalBasis(baseN);
      const uAx = r.uAxis ?? u;
      const vAx = r.vAxis ?? v;
      if (hasMirrored) {
        nextRects.push({
          ...r,
          id: nid,
          componentDefId: newDefId,
          origin: mirrorPointAcrossPlane(r.origin, mirOrig, mirNormX),
          normal: normalizeCadVec(mirrorDirAcrossPlane(baseN, mirNormX)),
          uAxis: normalizeCadVec(mirrorDirAcrossPlane(uAx, mirNormX)),
          vAxis: normalizeCadVec(mirrorDirAcrossPlane(vAx, mirNormX)),
          widthU: r.widthU ?? r.widthX,
          heightV: r.heightV ?? r.lengthY,
        });
      } else {
        nextRects.push({ ...r, id: nid, componentDefId: newDefId });
      }
    }

    // Clone sketchCircles
    for (const c of nextCircles.filter((x) => x.componentDefId === defId)) {
      const nid = allocId(usedCircleIds, `${c.id}-u-${stamp}-${cloneSeq}`);
      nextCircles.push({
        ...c,
        id: nid,
        componentDefId: newDefId,
        center: hasMirrored ? mirrorPointAcrossPlane(c.center, mirOrig, mirNormX) : { ...c.center },
        normal: hasMirrored
          ? normalizeCadVec(mirrorDirAcrossPlane(c.normal, mirNormX))
          : { ...c.normal },
      });
    }

    // Clone sketchArcs
    for (const a of nextArcs.filter((x) => x.componentDefId === defId)) {
      const nid = allocId(usedArcIds, `${a.id}-u-${stamp}-${cloneSeq}`);
      if (hasMirrored) {
        const mirMeta = mirrorArcMetaAcrossPlane(a, mirOrig, mirNormX);
        const { u, v } = cadOrthonormalBasis(mirMeta.normal);
        const midAng = (mirMeta.startAngleRad + mirMeta.endAngleRad) * 0.5;
        const midPoint: CadVec3 = {
          x: mirMeta.center.x + (u.x * Math.cos(midAng) + v.x * Math.sin(midAng)) * mirMeta.radiusMm,
          y: mirMeta.center.y + (u.y * Math.cos(midAng) + v.y * Math.sin(midAng)) * mirMeta.radiusMm,
          z: mirMeta.center.z + (u.z * Math.cos(midAng) + v.z * Math.sin(midAng)) * mirMeta.radiusMm,
        };
        nextArcs.push({
          ...a,
          ...mirMeta,
          p1: mirrorPointAcrossPlane(a.p1, mirOrig, mirNormX),
          p2: mirrorPointAcrossPlane(a.p2, mirOrig, mirNormX),
          id: nid,
          componentDefId: newDefId,
          midPoint,
        });
      } else {
        nextArcs.push({ ...a, id: nid, componentDefId: newDefId });
      }
    }

    // Clone sketchSpirals
    for (const sp of nextSpirals.filter((x) => x.componentDefId === defId)) {
      const nid = allocId(usedSpiralIds, `${sp.id}-u-${stamp}-${cloneSeq}`);
      if (hasMirrored) {
        nextSpirals.push({
          ...sp,
          id: nid,
          componentDefId: newDefId,
          center: mirrorPointAcrossPlane(sp.center, mirOrig, mirNormX),
          normal: normalizeCadVec(mirrorDirAcrossPlane(sp.normal, mirNormX)),
          startPoint: mirrorPointAcrossPlane(sp.startPoint, mirOrig, mirNormX),
          ccw: !(sp.ccw !== false),
        });
      } else {
        nextSpirals.push({
          ...sp,
          id: nid,
          componentDefId: newDefId,
          center: { ...sp.center },
          normal: { ...sp.normal },
          startPoint: { ...sp.startPoint },
        });
      }
    }

    // Clone sketchFaces
    for (const sf of nextFaces.filter((x) => x.componentDefId === defId)) {
      const nid = allocId(usedFaceIds, `${sf.id}-u-${stamp}-${cloneSeq}`);
      if (hasMirrored) {
        nextFaces.push({
          ...sf,
          id: nid,
          componentDefId: newDefId,
          boundaryPoints: [...sf.boundaryPoints.map((pt) => mirrorPointAcrossPlane(pt, mirOrig, mirNormX))].reverse(),
          planeNormal: normalizeCadVec(mirrorDirAcrossPlane(sf.planeNormal, mirNormX)),
          arcCurves: sf.arcCurves?.map((ac) => mirrorArcMetaAcrossPlane(ac, mirOrig, mirNormX)),
        });
      } else {
        nextFaces.push({ ...sf, id: nid, componentDefId: newDefId });
      }
    }

    // Clone component-scoped dimensions
    for (const dm of nextDims.filter((x) => x.componentDefId === defId)) {
      const nid = allocId(usedDimIds, `${dm.id}-u-${stamp}-${cloneSeq}`);
      nextDims.push({
        ...dm,
        id: nid,
        componentDefId: newDefId,
        p1: hasMirrored ? mirrorPointAcrossPlane(dm.p1, mirOrig, mirNormX) : { ...dm.p1 },
        p2: hasMirrored ? mirrorPointAcrossPlane(dm.p2, mirOrig, mirNormX) : { ...dm.p2 },
        offsetVec: dm.offsetVec
          ? hasMirrored
            ? mirrorDirAcrossPlane(dm.offsetVec, mirNormX)
            : { ...dm.offsetVec }
          : undefined,
      });
    }

    // Update target instances to point to newDefId and convert det=-1 axes -> det=+1 if baked
    const grpIdSet = new Set(grp.map((i) => i.id));
    nextInsts = nextInsts.map((inst) => {
      if (!grpIdSet.has(inst.id)) return inst;
      updatedInstIds.push(inst.id);
      if (hasMirrored) {
        const na = normalizeComponentAxes(inst.axes);
        const bakedAxes = normalizeComponentAxes({
          xAxis: { x: -na.xAxis.x, y: -na.xAxis.y, z: -na.xAxis.z },
          yAxis: { ...na.yAxis },
          zAxis: { ...na.zAxis },
        });
        return {
          ...inst,
          definitionId: newDefId,
          axes: isIdentityComponentAxes(bakedAxes) ? undefined : bakedAxes,
        };
      }
      return {
        ...inst,
        definitionId: newDefId,
      };
    });
    // Update hardware provenance referencing split instances/holes
    if (nextHardwareItems.length > 0) {
      nextHardwareItems = nextHardwareItems.map((hw) => {
        const sharesInst = (hw.linkedInstanceIds ?? []).some((iid) => grpIdSet.has(iid));
        if (!sharesInst) return hw;
        const nextLinkedDefs = Array.from(
          new Set((hw.linkedDefIds ?? []).map((did) => (did === defId ? newDefId : did)))
        );
        const nextLinkedHoles = (hw.linkedHoleIds ?? []).map((hid) =>
          solidIdMap.get(hid) ?? hid
        );
        return {
          ...hw,
          linkedDefIds: nextLinkedDefs.length > 0 ? nextLinkedDefs : hw.linkedDefIds,
          linkedHoleIds: nextLinkedHoles.length > 0 ? nextLinkedHoles : hw.linkedHoleIds,
        };
      });
    }
  }

  // Prune any orphaned definitions that lost all instances
  const activeDefIds = new Set(nextInsts.map((i) => i.definitionId));
  nextDefs = nextDefs.filter((d) => activeDefIds.has(d.id));
  nextSolids = nextSolids.filter((s) => !s.componentDefId || activeDefIds.has(s.componentDefId));
  nextLines = nextLines.filter((l) => !l.componentDefId || activeDefIds.has(l.componentDefId));
  nextFaces = nextFaces.filter((f) => !f.componentDefId || activeDefIds.has(f.componentDefId));
  nextRects = nextRects.filter((r) => !r.componentDefId || activeDefIds.has(r.componentDefId));
  nextCircles = nextCircles.filter((c) => !c.componentDefId || activeDefIds.has(c.componentDefId));
  nextArcs = nextArcs.filter((a) => !a.componentDefId || activeDefIds.has(a.componentDefId));
  nextSpirals = nextSpirals.filter((sp) => !sp.componentDefId || activeDefIds.has(sp.componentDefId));
  nextDims = nextDims.filter((dm) => !dm.componentDefId || activeDefIds.has(dm.componentDefId));

  return {
    doc: {
      ...doc,
      componentDefs: nextDefs,
      componentInstances: nextInsts,
      solids: nextSolids,
      sketchLines: nextLines,
      sketchFaces: nextFaces,
      sketchRects: nextRects,
      sketchCircles: nextCircles,
      sketchArcs: nextArcs,
      sketchSpirals: nextSpirals,
      dimensions: nextDims,
      ...(doc.hardwareItems ? { hardwareItems: nextHardwareItems } : {}),
    },
    newDefIds,
    updatedInstIds,
  };
}

export function cleanComponentBaseName(name: string): string {
  return name
    .replace(/\s*\(Eigenständig.*\)$/i, "")
    .replace(/_E\d+$/i, "")
    .replace(/(?:#|_)\d+$/, "")
    .trim();
}

/**
 * Merges component/group definitions that share the exact same base name, material/cutlist settings,
 * and normalized local geometry (including drilled holes and countersinks) back into a single definition
 * so identical Measure-Fill copies don't clutter the Component Manager or Cutlist.
 */
export function deduplicateIdenticalComponentDefs(
  doc: CadProjectDoc
): { doc: CadProjectDoc; mergedCount: number } {
  if (doc.componentDefs.length <= 1) {
    return { doc, mergedCount: 0 };
  }

  const q5 = (v: number): string => (Math.round(v * 2) / 2).toFixed(1);
  const qDir = (v: number): string => (Math.round(v * 20) / 20).toFixed(2);

  interface DefProfile {
    def: (typeof doc.componentDefs)[number];
    cleanName: string;
    primaryMin: CadVec3;
    sigKey: string | null;
  }

  const profiles: DefProfile[] = doc.componentDefs.map((def) => {
    const cleanName = cleanComponentBaseName(def.definitionName) || def.definitionName;
    if (def.id === "comp-verbinder-beschlaege") {
      return { def, cleanName, primaryMin: { x: 0, y: 0, z: 0 }, sigKey: null };
    }
    const insts = doc.componentInstances.filter((i) => i.definitionId === def.id);
    if (insts.length === 0) {
      return { def, cleanName, primaryMin: { x: 0, y: 0, z: 0 }, sigKey: null };
    }

    const childSolids = doc.solids.filter(
      (s) =>
        !s.hidden &&
        !s.id.startsWith("hw-") &&
        s.componentDefId === def.id &&
        !(s.kind === "brep" && s.isIntersectionRemnant)
    );
    const sketchCount =
      doc.sketchLines.filter((x) => x.componentDefId === def.id).length +
      doc.sketchFaces.filter((x) => x.componentDefId === def.id).length +
      doc.sketchRects.filter((x) => x.componentDefId === def.id).length +
      doc.sketchCircles.filter((x) => x.componentDefId === def.id).length +
      doc.sketchArcs.filter((x) => x.componentDefId === def.id).length +
      (doc.sketchSpirals ?? []).filter((x) => x.componentDefId === def.id).length;

    // Only auto-merge solid-based parts without custom sketch entity trees, unless zero geometry
    if (childSolids.length === 0 || sketchCount > 0) {
      return { def, cleanName, primaryMin: { x: 0, y: 0, z: 0 }, sigKey: null };
    }

    const primarySolids = childSolids.filter((s) => !s.isHole);
    const boxSolids = primarySolids.length > 0 ? primarySolids : childSolids;

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    for (const s of boxSolids) {
      const b = getSolidLocalBounds(s);
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      minZ = Math.min(minZ, b.minZ);
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      minZ = 0;
    }

    const normSolidSig = (s: CadSolid): string => {
      if (s.kind === "box") {
        return `box:${s.camKind}:${s.isHole ? 1 : 0}:${q5(s.origin.x - minX)},${q5(s.origin.y - minY)},${q5(s.origin.z - minZ)}:${q5(s.sizeX)}x${q5(s.sizeY)}x${q5(s.sizeZ)}`;
      }
      if (s.kind === "cylinder") {
        return `cyl:${s.camKind}:${s.isHole ? 1 : 0}:${s.isThrough ? 1 : 0}:${q5(s.center.x - minX)},${q5(s.center.y - minY)},${q5(s.center.z - minZ)}:n(${qDir(s.normal.x)},${qDir(s.normal.y)},${qDir(s.normal.z)}):r${q5(s.radiusMm)}:h${q5(s.heightMm)}`;
      }
      const b = getSolidLocalBounds(s);
      if (s.kind === "brep") {
        return `brep:${s.camKind}:${s.isHole ? 1 : 0}:v${s.vertices.length}:f${s.faces.length}:${q5(b.minX - minX)},${q5(b.minY - minY)},${q5(b.minZ - minZ)}..${q5(b.maxX - minX)},${q5(b.maxY - minY)},${q5(b.maxZ - minZ)}`;
      }
      return `ext:${s.camKind}:${s.isHole ? 1 : 0}:p${s.segments.length}:${q5(b.minX - minX)},${q5(b.minY - minY)},${q5(b.minZ - minZ)}..${q5(b.maxX - minX)},${q5(b.maxY - minY)},${q5(b.maxZ - minZ)}`;
    };

    const sortedSolidSigs = childSolids.map(normSolidSig).sort().join("+");
    const sigKey = [
      cleanName,
      def.isGroup ? "G" : "C",
      def.includeInCutlist === false ? "0" : "1",
      def.materialId,
      def.surfaceFinish,
      def.grainAxis,
      q5(def.oversizeLengthMm),
      q5(def.oversizeWidthMm),
      q5(def.oversizeThicknessMm),
      sortedSolidSigs,
    ].join("|");

    return {
      def,
      cleanName,
      primaryMin: { x: minX, y: minY, z: minZ },
      sigKey,
    };
  });

  const groups = new Map<string, DefProfile[]>();
  for (const prof of profiles) {
    if (!prof.sigKey) continue;
    const arr = groups.get(prof.sigKey) ?? [];
    arr.push(prof);
    groups.set(prof.sigKey, arr);
  }

  let mergedCount = 0;
  const defRemap = new Map<string, { targetDefId: string; deltaMin: CadVec3 }>();
  const droppedDefIds = new Set<string>();
  const canonicalRename = new Map<string, string>();
  const usedCleanNames = new Set<string>(
    profiles
      .filter((p) => !p.sigKey)
      .map((p) => p.def.definitionName)
  );

  for (const grp of groups.values()) {
    // Choose canonical def preferring one without _E\d+ suffix
    const sorted = [...grp].sort((a, b) => {
      const aE = /_E\d+$/i.test(a.def.definitionName) ? 1 : 0;
      const bE = /_E\d+$/i.test(b.def.definitionName) ? 1 : 0;
      if (aE !== bE) return aE - bE;
      return 0;
    });
    const canon = sorted[0];
    if (grp.length > 1 || /_E\d+$/i.test(canon.def.definitionName)) {
      let desiredName = canon.cleanName;
      if (usedCleanNames.has(desiredName)) {
        let idx = 2;
        while (usedCleanNames.has(`${desiredName}_${idx}`)) idx += 1;
        desiredName = `${desiredName}_${idx}`;
      }
      usedCleanNames.add(desiredName);
      if (desiredName !== canon.def.definitionName) {
        canonicalRename.set(canon.def.id, desiredName);
      }
    } else {
      usedCleanNames.add(canon.def.definitionName);
    }

    if (grp.length <= 1) continue;
    for (let i = 1; i < sorted.length; i++) {
      const dup = sorted[i];
      droppedDefIds.add(dup.def.id);
      defRemap.set(dup.def.id, {
        targetDefId: canon.def.id,
        deltaMin: {
          x: dup.primaryMin.x - canon.primaryMin.x,
          y: dup.primaryMin.y - canon.primaryMin.y,
          z: dup.primaryMin.z - canon.primaryMin.z,
        },
      });
      mergedCount += 1;
    }
  }

  if (mergedCount === 0 && canonicalRename.size === 0) {
    return { doc, mergedCount: 0 };
  }

  const nextDefs = doc.componentDefs
    .filter((d) => !droppedDefIds.has(d.id))
    .map((d) =>
      canonicalRename.has(d.id)
        ? { ...d, definitionName: canonicalRename.get(d.id)! }
        : d
    );

  const defNameById = new Map(nextDefs.map((d) => [d.id, d.definitionName]));
  const affectedTargetDefIds = new Set<string>([
    ...Array.from(defRemap.values()).map((v) => v.targetDefId),
    ...Array.from(canonicalRename.keys()),
  ]);

  let nextInsts = doc.componentInstances.map((inst) => {
    const remap = defRemap.get(inst.definitionId);
    if (!remap) return inst;
    const worldShift = compDirToWorld(remap.deltaMin, inst.axes);
    return {
      ...inst,
      definitionId: remap.targetDefId,
      offset: {
        x: inst.offset.x + worldShift.x,
        y: inst.offset.y + worldShift.y,
        z: inst.offset.z + worldShift.z,
      },
    };
  });

  // Clean sequential instance numbering on merged/renamed definitions
  const instCounter = new Map<string, number>();
  const instTotalPerDef = new Map<string, number>();
  for (const inst of nextInsts) {
    instTotalPerDef.set(inst.definitionId, (instTotalPerDef.get(inst.definitionId) ?? 0) + 1);
  }
  nextInsts = nextInsts.map((inst) => {
    if (!affectedTargetDefIds.has(inst.definitionId)) return inst;
    const baseName = defNameById.get(inst.definitionId) ?? inst.instanceName;
    const count = (instCounter.get(inst.definitionId) ?? 0) + 1;
    instCounter.set(inst.definitionId, count);
    const total = instTotalPerDef.get(inst.definitionId) ?? 1;
    return {
      ...inst,
      instanceName: total > 1 ? `${baseName}_${count}` : baseName,
    };
  });

  const nextSolids = doc.solids.filter(
    (s) => !s.componentDefId || !droppedDefIds.has(s.componentDefId)
  );
  const nextLines = doc.sketchLines.filter(
    (x) => !x.componentDefId || !droppedDefIds.has(x.componentDefId)
  );
  const nextFaces = doc.sketchFaces.filter(
    (x) => !x.componentDefId || !droppedDefIds.has(x.componentDefId)
  );
  const nextRects = doc.sketchRects.filter(
    (x) => !x.componentDefId || !droppedDefIds.has(x.componentDefId)
  );
  const nextCircles = doc.sketchCircles.filter(
    (x) => !x.componentDefId || !droppedDefIds.has(x.componentDefId)
  );
  const nextArcs = doc.sketchArcs.filter(
    (x) => !x.componentDefId || !droppedDefIds.has(x.componentDefId)
  );
  const nextSpirals = (doc.sketchSpirals ?? []).filter(
    (x) => !x.componentDefId || !droppedDefIds.has(x.componentDefId)
  );
  const nextDims = (doc.dimensions ?? []).filter(
    (dm) => !dm.componentDefId || !droppedDefIds.has(dm.componentDefId)
  );
  const survivingSolidIds = new Set(nextSolids.map((s) => s.id));
  const nextHardwareItems = doc.hardwareItems?.map((hw) => {
    const nextLinkedDefs = hw.linkedDefIds
      ? Array.from(
          new Set(hw.linkedDefIds.map((did) => defRemap.get(did)?.targetDefId ?? did))
        )
      : undefined;
    const nextLinkedHoles = hw.linkedHoleIds
      ? hw.linkedHoleIds.filter((hid) => survivingSolidIds.has(hid))
      : undefined;
    return {
      ...hw,
      ...(nextLinkedDefs ? { linkedDefIds: nextLinkedDefs } : {}),
      ...(nextLinkedHoles ? { linkedHoleIds: nextLinkedHoles } : {}),
    };
  });

  return {
    doc: {
      ...doc,
      componentDefs: nextDefs,
      componentInstances: nextInsts,
      solids: nextSolids,
      sketchLines: nextLines,
      sketchFaces: nextFaces,
      sketchRects: nextRects,
      sketchCircles: nextCircles,
      sketchArcs: nextArcs,
      sketchSpirals: nextSpirals,
      dimensions: nextDims,
      ...(nextHardwareItems ? { hardwareItems: nextHardwareItems } : {}),
    },
    mergedCount,
  };
}

export function isFilletSurfaceFace(f: Pick<CadBRepFace, "id" | "surfaceKind">): boolean {
  return (
    f.surfaceKind === "fillet_cylindrical" ||
    f.surfaceKind === "fillet_spherical" ||
    f.id.startsWith("f-fillet-") ||
    f.id.startsWith("f-corner-fillet-") ||
    f.id.startsWith("f-corner-poly-")
  );
}

/**
 * Consistent edge visibility & pickability across BRep wireframes, raycasting, and marquee selection:
 * - Suppresses internal seams sharing the same smooth surfaceGroupId.
 * - Suppresses tangential fillet-to-planar or fillet-to-corner transitions uniformly (even on split faces
 *   or steep/clamped arcs up to ~70° chord dihedral) while preserving sharp perpendicular end-cap arcs.
 */
export function shouldRenderBRepEdge(f0: CadBRepFace, f1: CadBRepFace): boolean {
  if (f0.surfaceGroupId && f0.surfaceGroupId === f1.surfaceGroupId) {
    return false;
  }
  if (isFilletSurfaceFace(f0) || isFilletSurfaceFace(f1)) {
    const n1 = normalizeCadVec(f0.normal);
    const n2 = normalizeCadVec(f1.normal);
    return dotCadVec(n1, n2) <= 0.35;
  }
  const isSmoothTessId = (id: string) =>
    id.startsWith("f-fillet-") ||
    id.startsWith("f-corner-fillet-") ||
    id.startsWith("f-corner-poly-") ||
    /^f-top-\d+-\d+/.test(id) ||
    /^f-bot-\d+-\d+/.test(id) ||
    /^f-side-\d+-\d+/.test(id) ||
    /^f-side-\d+$/.test(id) ||
    /_af\d+$/.test(id);
  const isUserSplitPair =
    f0.id.includes("_sp_") ||
    f1.id.includes("_sp_") ||
    (!isSmoothTessId(f0.id) && !isSmoothTessId(f1.id));
  if (isUserSplitPair) return true;
  const n1 = normalizeCadVec(f0.normal);
  const n2 = normalizeCadVec(f1.normal);
  return dotCadVec(n1, n2) <= 0.905;
}

function minDistToClosedLoop3D(pt: CadVec3, loop: CadVec3[]): number {
  let minD = Infinity;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const d = pointToSegDist(pt, a, b);
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Collects a drawn sketch_face plus all its enclosing sketch_line and sketch_arc edges
 * (matching explicit edgeIds and geometric boundary proximity on both endpoints + midpoint).
 */
export function collectSketchFaceWithEnclosingEdges(
  doc: CadProjectDoc,
  faceId: string,
  tolMm = 0.9
): CadSelection[] {
  const face = doc.sketchFaces.find((f) => f.id === faceId);
  if (!face) return [];
  const out: CadSelection[] = [{ type: "sketch_face", id: face.id }];
  const seen = new Set<string>([`sketch_face:${face.id}`]);
  const explicitIds = new Set(face.edgeIds ?? []);
  const loop = face.boundaryPoints;
  const scopeId = face.componentDefId ?? undefined;

  const isOnLoop = (p1: CadVec3, p2: CadVec3, mid?: CadVec3): boolean => {
    if (loop.length < 3) return false;
    const m = mid ?? {
      x: (p1.x + p2.x) * 0.5,
      y: (p1.y + p2.y) * 0.5,
      z: (p1.z + p2.z) * 0.5,
    };
    return (
      minDistToClosedLoop3D(p1, loop) <= tolMm &&
      minDistToClosedLoop3D(p2, loop) <= tolMm &&
      minDistToClosedLoop3D(m, loop) <= tolMm
    );
  };

  for (const l of doc.sketchLines) {
    if (l.hidden) continue;
    if ((l.componentDefId ?? undefined) !== scopeId) continue;
    if (explicitIds.has(l.id) || isOnLoop(l.p1, l.p2)) {
      const k = `sketch_line:${l.id}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ type: "sketch_line", id: l.id });
      }
    }
  }
  for (const a of doc.sketchArcs) {
    if (a.hidden) continue;
    if ((a.componentDefId ?? undefined) !== scopeId) continue;
    if (explicitIds.has(a.id) || isOnLoop(a.p1, a.p2, a.midPoint)) {
      const k = `sketch_arc:${a.id}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ type: "sketch_arc", id: a.id });
      }
    }
  }
  return out;
}

export function collectSketchRectWithEnclosingLines(
  doc: CadProjectDoc,
  rectId: string,
  tolMm = 0.9
): CadSelection[] {
  const r = doc.sketchRects.find((x) => x.id === rectId);
  if (!r) return [];
  const { u, v } = cadOrthonormalBasis(r.normal ?? { x: 0, y: 0, z: 1 });
  const uAx = r.uAxis ?? u;
  const vAx = r.vAxis ?? v;
  const wU = r.widthU ?? r.widthX;
  const hV = r.heightV ?? r.lengthY;
  const c0 = r.origin;
  const c1 = { x: c0.x + uAx.x * wU, y: c0.y + uAx.y * wU, z: c0.z + uAx.z * wU };
  const c2 = { x: c1.x + vAx.x * hV, y: c1.y + vAx.y * hV, z: c1.z + vAx.z * hV };
  const c3 = { x: c0.x + vAx.x * hV, y: c0.y + vAx.y * hV, z: c0.z + vAx.z * hV };
  const loop = [c0, c1, c2, c3];
  const scopeId = r.componentDefId ?? undefined;
  const out: CadSelection[] = [{ type: "sketch_rect", id: r.id }];
  for (const l of doc.sketchLines) {
    if (l.hidden) continue;
    if ((l.componentDefId ?? undefined) !== scopeId) continue;
    const mid = {
      x: (l.p1.x + l.p2.x) * 0.5,
      y: (l.p1.y + l.p2.y) * 0.5,
      z: (l.p1.z + l.p2.z) * 0.5,
    };
    if (
      minDistToClosedLoop3D(l.p1, loop) <= tolMm &&
      minDistToClosedLoop3D(l.p2, loop) <= tolMm &&
      minDistToClosedLoop3D(mid, loop) <= tolMm
    ) {
      out.push({ type: "sketch_line", id: l.id });
    }
  }
  return out;
}

/**
 * Applies VCB two-number rectangle dimensions in the direction of the active mouse drag quadrant.
 */
export function resolveRectVcbSignedSizes(
  p1: CadVec3,
  cur: CadVec3,
  uAx: CadVec3,
  vAx: CadVec3,
  valU: number,
  valV: number
): { sx: number; sy: number } {
  const rel = subCadVec(cur, p1);
  const curDu = dotCadVec(rel, uAx);
  const curDv = dotCadVec(rel, vAx);
  const signU = curDu < -0.5 ? -1 : 1;
  const signV = curDv < -0.5 ? -1 : 1;
  return {
    sx: valU > 0 ? valU * signU : valU,
    sy: valV > 0 ? valV * signV : valV,
  };
}

export interface DeformSketchOnMoveResult {
  sketchLines: CadSketchLine[];
  sketchArcs: CadSketchArc[];
  sketchFaces: CadSketchFace[];
  touchedLineIds: string[];
  touchedArcIds: string[];
  touchedFaceIds: string[];
}

function computeUnnormalizedNewellNormal(pts: CadVec3[]): CadVec3 {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
  }
  return { x: nx, y: ny, z: nz };
}

function dedupPolygonLoop3D(pts: CadVec3[], minStepMm = 0.15): CadVec3[] {
  const out: CadVec3[] = [];
  for (const pt of pts) {
    const prev = out[out.length - 1];
    if (
      !prev ||
      Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z) >= minStepMm
    ) {
      out.push({ ...pt });
    }
  }
  while (
    out.length >= 2 &&
    Math.hypot(
      out[0].x - out[out.length - 1].x,
      out[0].y - out[out.length - 1].y,
      out[0].z - out[out.length - 1].z
    ) < minStepMm
  ) {
    out.pop();
  }
  return out;
}

/**
 * Deforms sketch geometry when moving sketch_line / sketch_arc / sketch_face entities:
 * - Translates explicitly selected lines/arcs/faces by their component-scoped delta.
 * - Stretches any adjacent unmoved sketchLines/sketchArcs sharing moved endpoints so contours stay closed.
 * - Updates boundaryPoints of any connected unmoved sketchFaces (and auto-folds non-planar quads/polygons into planar triangles).
 */
export function deformSketchGeometryOnMove(
  sketchLines: CadSketchLine[],
  sketchArcs: CadSketchArc[],
  sketchFaces: CadSketchFace[],
  batchLineIds: Set<string>,
  batchArcIds: Set<string>,
  batchFaceIds: Set<string>,
  toScopedDelta: (compDefId?: string) => CadVec3,
  tolMm = 0.85
): DeformSketchOnMoveResult {
  const movedVertsByScope = new Map<string, CadVec3[]>();
  const scopeKeyFor = (compDefId?: string) => compDefId ?? "__root__";
  const addMovedVert = (compDefId: string | undefined, pt: CadVec3) => {
    const dL = toScopedDelta(compDefId);
    if (Math.hypot(dL.x, dL.y, dL.z) < 1e-4) return;
    const sk = scopeKeyFor(compDefId);
    let arr = movedVertsByScope.get(sk);
    if (!arr) {
      arr = [];
      movedVertsByScope.set(sk, arr);
    }
    if (
      !arr.some(
        (v) => Math.hypot(v.x - pt.x, v.y - pt.y, v.z - pt.z) <= 0.05
      )
    ) {
      arr.push({ ...pt });
    }
  };

  for (const l of sketchLines) {
    if (l.hidden || !batchLineIds.has(l.id)) continue;
    addMovedVert(l.componentDefId, l.p1);
    addMovedVert(l.componentDefId, l.p2);
  }
  for (const a of sketchArcs) {
    if (a.hidden || !batchArcIds.has(a.id)) continue;
    addMovedVert(a.componentDefId, a.p1);
    addMovedVert(a.componentDefId, a.p2);
  }

  const matchesMovedVertex = (
    compDefId: string | undefined,
    pt: CadVec3
  ): boolean => {
    const list = movedVertsByScope.get(scopeKeyFor(compDefId));
    if (!list || list.length === 0) return false;
    return list.some(
      (mv) => Math.hypot(mv.x - pt.x, mv.y - pt.y, mv.z - pt.z) <= tolMm
    );
  };

  const touchedLineIds: string[] = [];
  const touchedArcIds: string[] = [];
  const touchedFaceIds: string[] = [];
  const removedLineIds = new Set<string>();
  const removedArcIds = new Set<string>();

  const nextLines: CadSketchLine[] = [];
  for (const l of sketchLines) {
    if (l.hidden) {
      nextLines.push(l);
      continue;
    }
    const dL = toScopedDelta(l.componentDefId);
    if (batchLineIds.has(l.id)) {
      nextLines.push({
        ...l,
        p1: addCadVec(l.p1, dL),
        p2: addCadVec(l.p2, dL),
      });
      touchedLineIds.push(l.id);
      continue;
    }
    const hit1 = matchesMovedVertex(l.componentDefId, l.p1);
    const hit2 = matchesMovedVertex(l.componentDefId, l.p2);
    if (!hit1 && !hit2) {
      nextLines.push(l);
      continue;
    }
    const np1 = hit1 ? addCadVec(l.p1, dL) : l.p1;
    const np2 = hit2 ? addCadVec(l.p2, dL) : l.p2;
    if (Math.hypot(np2.x - np1.x, np2.y - np1.y, np2.z - np1.z) < 0.15) {
      removedLineIds.add(l.id);
      continue;
    }
    nextLines.push({ ...l, p1: np1, p2: np2 });
    touchedLineIds.push(l.id);
  }

  const nextArcs: CadSketchArc[] = [];
  for (const a of sketchArcs) {
    if (a.hidden) {
      nextArcs.push(a);
      continue;
    }
    const dL = toScopedDelta(a.componentDefId);
    if (batchArcIds.has(a.id)) {
      nextArcs.push({
        ...a,
        center: addCadVec(a.center, dL),
        p1: addCadVec(a.p1, dL),
        p2: addCadVec(a.p2, dL),
        midPoint: addCadVec(a.midPoint, dL),
      });
      touchedArcIds.push(a.id);
      continue;
    }
    const hit1 = matchesMovedVertex(a.componentDefId, a.p1);
    const hit2 = matchesMovedVertex(a.componentDefId, a.p2);
    if (!hit1 && !hit2) {
      nextArcs.push(a);
      continue;
    }
    if (hit1 && hit2) {
      nextArcs.push({
        ...a,
        center: addCadVec(a.center, dL),
        p1: addCadVec(a.p1, dL),
        p2: addCadVec(a.p2, dL),
        midPoint: addCadVec(a.midPoint, dL),
      });
      touchedArcIds.push(a.id);
      continue;
    }
    const np1 = hit1 ? addCadVec(a.p1, dL) : a.p1;
    const np2 = hit2 ? addCadVec(a.p2, dL) : a.p2;
    if (Math.hypot(np2.x - np1.x, np2.y - np1.y, np2.z - np1.z) < 0.15) {
      removedArcIds.add(a.id);
      continue;
    }
    const halfDelta = { x: dL.x * 0.5, y: dL.y * 0.5, z: dL.z * 0.5 };
    const shiftedMid = addCadVec(a.midPoint, halfDelta);
    const refit = computeAnalyticalArcFrom3Points(np1, np2, shiftedMid, a.normal);
    if (refit) {
      nextArcs.push({
        ...a,
        center: refit.center,
        radiusMm: refit.radiusMm,
        startAngleRad: refit.startAngleRad,
        endAngleRad: refit.endAngleRad,
        p1: np1,
        p2: np2,
        midPoint: refit.midPoint,
      });
    } else {
      nextArcs.push({
        ...a,
        p1: np1,
        p2: np2,
        midPoint: shiftedMid,
      });
    }
    touchedArcIds.push(a.id);
  }

  const nextFaces: CadSketchFace[] = [];
  let foldCounter = 0;

  const findOrAddCreaseLineId = (
    a: CadVec3,
    b: CadVec3,
    compDefId?: string
  ): string => {
    const existing = nextLines.find((ln) => {
      if (ln.hidden || (ln.componentDefId ?? undefined) !== (compDefId ?? undefined)) {
        return false;
      }
      const fwd =
        Math.hypot(ln.p1.x - a.x, ln.p1.y - a.y, ln.p1.z - a.z) < 0.5 &&
        Math.hypot(ln.p2.x - b.x, ln.p2.y - b.y, ln.p2.z - b.z) < 0.5;
      const rev =
        Math.hypot(ln.p1.x - b.x, ln.p1.y - b.y, ln.p1.z - b.z) < 0.5 &&
        Math.hypot(ln.p2.x - a.x, ln.p2.y - a.y, ln.p2.z - a.z) < 0.5;
      return fwd || rev;
    });
    if (existing) return existing.id;
    const creaseId = `line-af-${Date.now()}-${++foldCounter}`;
    nextLines.push({
      id: creaseId,
      kind: "line",
      name: "Faltlinie",
      camKind: "kontur",
      p1: { ...a },
      p2: { ...b },
      componentDefId: compDefId,
    });
    touchedLineIds.push(creaseId);
    return creaseId;
  };

  for (const f of sketchFaces) {
    if (f.hidden) {
      nextFaces.push(f);
      continue;
    }
    const dL = toScopedDelta(f.componentDefId);
    if (batchFaceIds.has(f.id)) {
      nextFaces.push({
        ...f,
        boundaryPoints: f.boundaryPoints.map((p) => addCadVec(p, dL)),
        arcCurves: f.arcCurves?.map((ac) => ({
          ...ac,
          center: addCadVec(ac.center, dL),
          p1: addCadVec(ac.p1, dL),
          p2: addCadVec(ac.p2, dL),
        })),
      });
      touchedFaceIds.push(f.id);
      continue;
    }

    let anyPtMoved = false;
    const rawMovedPts = f.boundaryPoints.map((pt) => {
      if (matchesMovedVertex(f.componentDefId, pt)) {
        anyPtMoved = true;
        return addCadVec(pt, dL);
      }
      return pt;
    });

    if (!anyPtMoved) {
      nextFaces.push(f);
      continue;
    }

    const dedupPts = dedupPolygonLoop3D(rawMovedPts, 0.15);
    const keptEdgeIds = (f.edgeIds ?? []).filter(
      (eid) => !removedLineIds.has(eid) && !removedArcIds.has(eid)
    );
    if (dedupPts.length < 3) {
      continue;
    }

    const newell = computeUnnormalizedNewellNormal(dedupPts);
    const twiceArea = Math.hypot(newell.x, newell.y, newell.z);
    if (twiceArea < 0.5) {
      continue;
    }
    const norm: CadVec3 = {
      x: newell.x / twiceArea,
      y: newell.y / twiceArea,
      z: newell.z / twiceArea,
    };

    const p0 = dedupPts[0];
    let maxDev = 0;
    for (let i = 1; i < dedupPts.length; i++) {
      const dev = Math.abs(dotCadVec(subCadVec(dedupPts[i], p0), norm));
      if (dev > maxDev) maxDev = dev;
    }

    if (maxDev <= 0.15 || dedupPts.length === 3) {
      let nextArcCurves = f.arcCurves;
      if (nextArcCurves && nextArcCurves.length > 0) {
        nextArcCurves = nextArcCurves
          .filter((ac) => {
            const h1 = matchesMovedVertex(f.componentDefId, ac.p1);
            const h2 = matchesMovedVertex(f.componentDefId, ac.p2);
            return h1 === h2;
          })
          .map((ac) => {
            if (!matchesMovedVertex(f.componentDefId, ac.p1)) return ac;
            return {
              ...ac,
              center: addCadVec(ac.center, dL),
              p1: addCadVec(ac.p1, dL),
              p2: addCadVec(ac.p2, dL),
            };
          });
      }
      nextFaces.push({
        ...f,
        planeNormal: norm,
        boundaryPoints: dedupPts,
        edgeIds: keptEdgeIds,
        arcCurves: nextArcCurves,
      });
      touchedFaceIds.push(f.id);
      continue;
    }

    if (dedupPts.length === 4) {
      const d02 = Math.hypot(
        dedupPts[2].x - dedupPts[0].x,
        dedupPts[2].y - dedupPts[0].y,
        dedupPts[2].z - dedupPts[0].z
      );
      const d13 = Math.hypot(
        dedupPts[3].x - dedupPts[1].x,
        dedupPts[3].y - dedupPts[1].y,
        dedupPts[3].z - dedupPts[1].z
      );
      const triA =
        d02 <= d13
          ? [dedupPts[0], dedupPts[1], dedupPts[2]]
          : [dedupPts[0], dedupPts[1], dedupPts[3]];
      const triB =
        d02 <= d13
          ? [dedupPts[0], dedupPts[2], dedupPts[3]]
          : [dedupPts[1], dedupPts[2], dedupPts[3]];
      const creaseId = findOrAddCreaseLineId(
        d02 <= d13 ? dedupPts[0] : dedupPts[1],
        d02 <= d13 ? dedupPts[2] : dedupPts[3],
        f.componentDefId
      );
      const idA = f.id;
      const idB = `${f.id}_af${++foldCounter}`;
      nextFaces.push(
        {
          ...f,
          id: idA,
          planeNormal: computePolygonNormal(triA),
          boundaryPoints: triA,
          edgeIds: [...keptEdgeIds, creaseId],
          arcCurves: undefined,
        },
        {
          ...f,
          id: idB,
          planeNormal: computePolygonNormal(triB),
          boundaryPoints: triB,
          edgeIds: [...keptEdgeIds, creaseId],
          arcCurves: undefined,
        }
      );
      touchedFaceIds.push(idA, idB);
      continue;
    }

    // Non-planar n-gon (n >= 5): fan into planar triangles around vertex 0
    for (let i = 1; i + 1 < dedupPts.length; i++) {
      const triPts = [dedupPts[0], dedupPts[i], dedupPts[i + 1]];
      const triNewell = computeUnnormalizedNewellNormal(triPts);
      if (Math.hypot(triNewell.x, triNewell.y, triNewell.z) < 0.5) continue;
      const triId = i === 1 ? f.id : `${f.id}_af${++foldCounter}`;
      nextFaces.push({
        ...f,
        id: triId,
        planeNormal: computePolygonNormal(triPts),
        boundaryPoints: triPts,
        edgeIds: i === 1 ? keptEdgeIds : [],
        arcCurves: undefined,
      });
      touchedFaceIds.push(triId);
    }
  }

  return {
    sketchLines: nextLines,
    sketchArcs: nextArcs,
    sketchFaces: nextFaces,
    touchedLineIds,
    touchedArcIds,
    touchedFaceIds,
  };
}

function computePolygon3DArea(pts: CadVec3[], normal: CadVec3): number {
  if (pts.length < 3) return 0;
  const { u, v } = cadOrthonormalBasis(normal);
  const ref = pts[0];
  const pts2D = pts.map((p) => {
    const rel = subCadVec(p, ref);
    return { x: dotCadVec(rel, u), y: dotCadVec(rel, v) };
  });
  return polygonArea2D(pts2D);
}

/**
 * Checks whether a sketch line lies on the boundary loop of a sketch face
 * (both endpoints and midpoint within tolMm of boundary edges).
 */
export function isSketchLineOnFaceBoundary(
  line: CadSketchLine,
  face: CadSketchFace,
  tolMm = 1.4
): boolean {
  if (face.boundaryPoints.length < 3) return false;
  if ((line.componentDefId ?? undefined) !== (face.componentDefId ?? undefined)) {
    return false;
  }
  const mid: CadVec3 = {
    x: (line.p1.x + line.p2.x) * 0.5,
    y: (line.p1.y + line.p2.y) * 0.5,
    z: (line.p1.z + line.p2.z) * 0.5,
  };
  return (
    minDistToClosedLoop3D(line.p1, face.boundaryPoints) <= tolMm &&
    minDistToClosedLoop3D(line.p2, face.boundaryPoints) <= tolMm &&
    minDistToClosedLoop3D(mid, face.boundaryPoints) <= tolMm
  );
}

/**
 * Splits any existing planar CadSketchFace whose boundary is crossed from one edge/vertex
 * to another edge/vertex by segment (p1Local -> p2Local).
 */
let sketchSplitFaceCounter = 0;

export function trySplitSketchFaceBySegment(
  face: CadSketchFace,
  p1Local: CadVec3,
  p2Local: CadVec3,
  allScopedLines: CadSketchLine[],
  allScopedArcs: CadSketchArc[],
  splitStamp = Date.now()
): { didSplit: boolean; faces: CadSketchFace[]; hitPoints?: [CadVec3, CadVec3] } {
  const pts = face.boundaryPoints;
  const m = pts.length;
  if (m < 3) return { didSplit: false, faces: [face] };
  const fn = normalizeCadVec(face.planeNormal);
  const d1 = Math.abs(dotCadVec(subCadVec(p1Local, pts[0]), fn));
  const d2 = Math.abs(dotCadVec(subCadVec(p2Local, pts[0]), fn));
  if (d1 > 2.2 || d2 > 2.2) return { didSplit: false, faces: [face] };

  type FHit =
    | { kind: "vertex"; pos: number; point: CadVec3 }
    | { kind: "edge"; edgePos: number; point: CadVec3 };

  const findHit = (pt: CadVec3): FHit | null => {
    let bestD = 2.6;
    let best: FHit | null = null;
    for (let k = 0; k < m; k++) {
      const d = Math.hypot(pt.x - pts[k].x, pt.y - pts[k].y, pt.z - pts[k].z);
      if (d <= bestD) {
        bestD = d;
        best = { kind: "vertex", pos: k, point: { ...pts[k] } };
      }
    }
    if (best) return best;
    bestD = 2.6;
    for (let k = 0; k < m; k++) {
      const a = pts[k];
      const b = pts[(k + 1) % m];
      const ab = subCadVec(b, a);
      const lenSq = dotCadVec(ab, ab);
      if (lenSq < 1e-6) continue;
      const t = Math.max(0, Math.min(1, dotCadVec(subCadVec(pt, a), ab) / lenSq));
      const proj = { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t };
      const d = Math.hypot(pt.x - proj.x, pt.y - proj.y, pt.z - proj.z);
      if (d < bestD) {
        bestD = d;
        best = { kind: "edge", edgePos: k, point: proj };
      }
    }
    return best;
  };

  const h1 = findHit(p1Local);
  const h2 = findHit(p2Local);
  if (!h1 || !h2) return { didSplit: false, faces: [face] };

  const hitDist = Math.hypot(
    h2.point.x - h1.point.x,
    h2.point.y - h1.point.y,
    h2.point.z - h1.point.z
  );
  if (hitDist < 2.5) return { didSplit: false, faces: [face] };

  if (h1.kind === "vertex" && h2.kind === "vertex") {
    const diff = Math.abs(h1.pos - h2.pos);
    if (diff <= 1 || diff >= m - 1) return { didSplit: false, faces: [face] };
  }
  if (h1.kind === "edge" && h2.kind === "edge" && h1.edgePos === h2.edgePos) {
    return { didSplit: false, faces: [face] };
  }
  if (
    h1.kind === "vertex" &&
    h2.kind === "edge" &&
    (h1.pos === h2.edgePos || h1.pos === (h2.edgePos + 1) % m)
  ) {
    return { didSplit: false, faces: [face] };
  }
  if (
    h2.kind === "vertex" &&
    h1.kind === "edge" &&
    (h2.pos === h1.edgePos || h2.pos === (h1.edgePos + 1) % m)
  ) {
    return { didSplit: false, faces: [face] };
  }

  const mid = {
    x: (h1.point.x + h2.point.x) * 0.5,
    y: (h1.point.y + h2.point.y) * 0.5,
    z: (h1.point.z + h2.point.z) * 0.5,
  };
  if (!isPointInsidePolygon3D(mid, pts, fn, 0.05)) {
    return { didSplit: false, faces: [face] };
  }
  if (
    face.holes &&
    face.holes.some((hole) => hole.length >= 3 && isPointInsidePolygon3D(mid, hole, fn, -0.05))
  ) {
    return { didSplit: false, faces: [face] };
  }

  // Build expanded loop with h1 and h2 inserted at exact edge positions
  const expanded: Array<{ pt: CadVec3; tag: 0 | 1 | 2 }> = [];
  for (let k = 0; k < m; k++) {
    let tag: 0 | 1 | 2 = 0;
    if (h1.kind === "vertex" && h1.pos === k) tag = 1;
    else if (h2.kind === "vertex" && h2.pos === k) tag = 2;
    expanded.push({ pt: { ...pts[k] }, tag });

    const a = pts[k];
    const b = pts[(k + 1) % m];
    const ab = subCadVec(b, a);
    const lenSq = dotCadVec(ab, ab) || 1;
    const inserts: Array<{ pt: CadVec3; tag: 1 | 2; t: number }> = [];
    if (h1.kind === "edge" && h1.edgePos === k) {
      inserts.push({ pt: h1.point, tag: 1, t: dotCadVec(subCadVec(h1.point, a), ab) / lenSq });
    }
    if (h2.kind === "edge" && h2.edgePos === k) {
      inserts.push({ pt: h2.point, tag: 2, t: dotCadVec(subCadVec(h2.point, a), ab) / lenSq });
    }
    inserts.sort((x, y) => x.t - y.t);
    for (const ins of inserts) {
      expanded.push({ pt: ins.pt, tag: ins.tag });
    }
  }

  const idxA = expanded.findIndex((item) => item.tag === 1);
  const idxB = expanded.findIndex((item) => item.tag === 2);
  if (idxA === -1 || idxB === -1 || idxA === idxB) {
    return { didSplit: false, faces: [face] };
  }

  const loop1: CadVec3[] = [];
  for (let i = idxA; ; i = (i + 1) % expanded.length) {
    loop1.push(expanded[i].pt);
    if (i === idxB) break;
  }
  const loop2: CadVec3[] = [];
  for (let i = idxB; ; i = (i + 1) % expanded.length) {
    loop2.push(expanded[i].pt);
    if (i === idxA) break;
  }
  const clean1 = dedupPolygonLoop3D(loop1, 0.2);
  const clean2 = dedupPolygonLoop3D(loop2, 0.2);
  if (clean1.length < 3 || clean2.length < 3) {
    return { didSplit: false, faces: [face] };
  }
  const n1 = computePolygonNormal(clean1);
  const n2 = computePolygonNormal(clean2);
  if (computePolygon3DArea(clean1, n1) < 2 || computePolygon3DArea(clean2, n2) < 2) {
    return { didSplit: false, faces: [face] };
  }

  const collectMatchingEdgeIds = (poly: CadVec3[]): string[] => {
    const ids: string[] = [];
    for (const l of allScopedLines) {
      if ((l.componentDefId ?? undefined) !== (face.componentDefId ?? undefined)) continue;
      const lMid = {
        x: (l.p1.x + l.p2.x) * 0.5,
        y: (l.p1.y + l.p2.y) * 0.5,
        z: (l.p1.z + l.p2.z) * 0.5,
      };
      if (
        minDistToClosedLoop3D(l.p1, poly) <= 1.8 &&
        minDistToClosedLoop3D(l.p2, poly) <= 1.8 &&
        minDistToClosedLoop3D(lMid, poly) <= 1.8
      ) {
        ids.push(l.id);
      }
    }
    for (const a of allScopedArcs) {
      if ((a.componentDefId ?? undefined) !== (face.componentDefId ?? undefined)) continue;
      if (
        minDistToClosedLoop3D(a.p1, poly) <= 1.8 &&
        minDistToClosedLoop3D(a.p2, poly) <= 1.8 &&
        minDistToClosedLoop3D(a.midPoint, poly) <= 1.8
      ) {
        ids.push(a.id);
      }
    }
    return ids;
  };

  const holes1: CadVec3[][] = [];
  const holes2: CadVec3[][] = [];
  for (const h of face.holes ?? []) {
    if (h.length < 3) continue;
    const hc = h.reduce(
      (acc, p) => ({ x: acc.x + p.x / h.length, y: acc.y + p.y / h.length, z: acc.z + p.z / h.length }),
      { x: 0, y: 0, z: 0 }
    );
    if (isPointInsidePolygon3D(hc, clean1, n1, -0.05)) holes1.push(h);
    else if (isPointInsidePolygon3D(hc, clean2, n2, -0.05)) holes2.push(h);
  }

  const f1: CadSketchFace = {
    ...face,
    id: face.id,
    planeNormal: dotCadVec(n1, fn) >= 0 ? n1 : { x: -n1.x, y: -n1.y, z: -n1.z },
    boundaryPoints: clean1,
    holes: holes1.length > 0 ? holes1 : undefined,
    edgeIds: collectMatchingEdgeIds(clean1),
    arcCurves: undefined,
  };
  const f2: CadSketchFace = {
    ...face,
    id: `${face.id}_sp_${splitStamp}_${++sketchSplitFaceCounter}`,
    planeNormal: dotCadVec(n2, fn) >= 0 ? n2 : { x: -n2.x, y: -n2.y, z: -n2.z },
    boundaryPoints: clean2,
    holes: holes2.length > 0 ? holes2 : undefined,
    edgeIds: collectMatchingEdgeIds(clean2),
    arcCurves: undefined,
  };
  return { didSplit: true, faces: [f1, f2], hitPoints: [h1.point, h2.point] };
}

function getSketchRectCornersLocal(r: CadSketchRect): CadVec3[] {
  const { u, v } = cadOrthonormalBasis(r.normal ?? { x: 0, y: 0, z: 1 });
  const uAx = r.uAxis ?? u;
  const vAx = r.vAxis ?? v;
  const wU = r.widthU ?? r.widthX;
  const hV = r.heightV ?? r.lengthY;
  const c0 = { ...r.origin };
  const c1 = { x: c0.x + uAx.x * wU, y: c0.y + uAx.y * wU, z: c0.z + uAx.z * wU };
  const c2 = { x: c1.x + vAx.x * hV, y: c1.y + vAx.y * hV, z: c1.z + vAx.z * hV };
  const c3 = { x: c0.x + vAx.x * hV, y: c0.y + vAx.y * hV, z: c0.z + vAx.z * hV };
  return wU * hV >= 0 ? [c0, c1, c2, c3] : [c0, c3, c2, c1];
}

function splitSketchLinesAndFacesAtPoints(
  sketchLines: CadSketchLine[],
  sketchFaces: CadSketchFace[],
  compDefId: string | undefined,
  splitMap: Map<string, CadVec3[]>,
  stamp: number
): { nextLines: CadSketchLine[]; nextFaces: CadSketchFace[]; didSplitLine: boolean } {
  let didSplitLine = false;
  const nextFaces = sketchFaces.map((f) => ({
    ...f,
    boundaryPoints: f.boundaryPoints.map((p) => ({ ...p })),
    holes: f.holes?.map((h) => h.map((p) => ({ ...p }))),
    edgeIds: [...(f.edgeIds ?? [])],
  }));
  const nextLines: CadSketchLine[] = [];

  for (const l of sketchLines) {
    const ptsToInsert = splitMap.get(l.id);
    if (!ptsToInsert || ptsToInsert.length === 0) {
      nextLines.push(l);
      continue;
    }
    const ab = subCadVec(l.p2, l.p1);
    const lenSq = dotCadVec(ab, ab) || 1;
    const stops: Array<{ t: number; pt: CadVec3 }> = [
      { t: 0, pt: { ...l.p1 } },
      { t: 1, pt: { ...l.p2 } },
    ];
    for (const sp of ptsToInsert) {
      const t = dotCadVec(subCadVec(sp, l.p1), ab) / lenSq;
      if (t > 0.005 && t < 0.995) {
        stops.push({
          t,
          pt: { x: l.p1.x + ab.x * t, y: l.p1.y + ab.y * t, z: l.p1.z + ab.z * t },
        });
      }
    }
    stops.sort((x, y) => x.t - y.t);
    const dedupStops: Array<{ t: number; pt: CadVec3 }> = [];
    for (const stp of stops) {
      const prev = dedupStops[dedupStops.length - 1];
      if (
        !prev ||
        Math.hypot(stp.pt.x - prev.pt.x, stp.pt.y - prev.pt.y, stp.pt.z - prev.pt.z) > 0.35
      ) {
        dedupStops.push(stp);
      }
    }
    if (dedupStops.length <= 2) {
      nextLines.push(l);
      continue;
    }
    didSplitLine = true;
    const subLines: CadSketchLine[] = [];
    for (let i = 0; i < dedupStops.length - 1; i++) {
      subLines.push({
        ...l,
        id: i === 0 ? l.id : `${l.id}_ts_${stamp}_${++sketchSplitFaceCounter}`,
        p1: dedupStops[i].pt,
        p2: dedupStops[i + 1].pt,
      });
    }
    nextLines.push(...subLines);
    const subIds = subLines.map((sl) => sl.id);
    for (const wf of nextFaces) {
      if ((wf.componentDefId ?? undefined) !== compDefId) continue;
      if ((wf.edgeIds ?? []).includes(l.id)) {
        const expandedIds: string[] = [];
        for (const eid of wf.edgeIds ?? []) {
          if (eid === l.id) expandedIds.push(...subIds);
          else expandedIds.push(eid);
        }
        wf.edgeIds = expandedIds;
        for (let i = 1; i < dedupStops.length - 1; i++) {
          const vp = dedupStops[i].pt;
          const already = wf.boundaryPoints.some(
            (bp) => Math.hypot(bp.x - vp.x, bp.y - vp.y, bp.z - vp.z) < 0.8
          );
          if (!already) {
            for (let k = 0; k < wf.boundaryPoints.length; k++) {
              const ba = wf.boundaryPoints[k];
              const bb = wf.boundaryPoints[(k + 1) % wf.boundaryPoints.length];
              const edgeV = subCadVec(bb, ba);
              const eLenSq = dotCadVec(edgeV, edgeV);
              if (eLenSq < 1e-4) continue;
              const et = dotCadVec(subCadVec(vp, ba), edgeV) / eLenSq;
              if (et > 0.005 && et < 0.995) {
                const proj = {
                  x: ba.x + edgeV.x * et,
                  y: ba.y + edgeV.y * et,
                  z: ba.z + edgeV.z * et,
                };
                if (Math.hypot(vp.x - proj.x, vp.y - proj.y, vp.z - proj.z) <= 2.6) {
                  wf.boundaryPoints.splice(k + 1, 0, vp);
                  break;
                }
              }
            }
          }
        }
      }
    }
  }

  return { nextLines, nextFaces, didSplitLine };
}

function carveInnerFacesAsHoles(
  allFaces: CadSketchFace[],
  candidateInnerFaces: CadSketchFace[],
  compDefId: string | undefined
): { nextFaces: CadSketchFace[]; didCarve: boolean } {
  let didCarve = false;
  const candidateIds = new Set(candidateInnerFaces.map((f) => f.id));
  const nextFaces = allFaces.map((wf) => ({
    ...wf,
    holes: wf.holes ? wf.holes.map((h) => [...h]) : undefined,
  }));

  for (const inf of candidateInnerFaces) {
    if (inf.boundaryPoints.length < 3) continue;
    const infN = normalizeCadVec(inf.planeNormal);
    const infArea = computePolygon3DArea(inf.boundaryPoints, infN);
    if (infArea < 4) continue;

    for (const host of nextFaces) {
      if (host.id === inf.id || candidateIds.has(host.id)) continue;
      if ((host.componentDefId ?? undefined) !== compDefId) continue;
      if (host.boundaryPoints.length < 3) continue;
      const hn = normalizeCadVec(host.planeNormal);
      if (Math.abs(dotCadVec(hn, infN)) < 0.95) continue;
      if (
        Math.abs(dotCadVec(subCadVec(inf.boundaryPoints[0], host.boundaryPoints[0]), hn)) > 1.5
      ) {
        continue;
      }
      const hArea = computePolygon3DArea(host.boundaryPoints, hn);
      if (infArea >= hArea * 0.96) continue;
      const strictlyInside = inf.boundaryPoints.every(
        (bp) =>
          minDistToClosedLoop3D(bp, host.boundaryPoints) > 0.6 &&
          isPointInsidePolygon3D(bp, host.boundaryPoints, hn, -0.15)
      );
      if (!strictlyInside) continue;

      const infCenter = inf.boundaryPoints.reduce(
        (acc, p) => ({
          x: acc.x + p.x / inf.boundaryPoints.length,
          y: acc.y + p.y / inf.boundaryPoints.length,
          z: acc.z + p.z / inf.boundaryPoints.length,
        }),
        { x: 0, y: 0, z: 0 }
      );
      const alreadyHole = (host.holes ?? []).some(
        (h) => h.length >= 3 && isPointInsidePolygon3D(infCenter, h, hn, 0.05)
      );
      if (!alreadyHole) {
        host.holes = [...(host.holes ?? []), inf.boundaryPoints.map((p) => ({ ...p }))];
        didCarve = true;
      }
    }
  }

  return { nextFaces, didCarve };
}

/**
 * Commits a drawn segment (p1Local -> p2Local) in component/root local space:
 * 1) Converts any touched CadSketchRect into selectable edge lines + planar face so it can split/halve.
 * 2) Splits coplanar solid face(s) (single face or multi-face coplanar spans) on Box/BRep solids.
 * 3) Splits existing sketch lines at T-junctions & X-crossings (halving them cleanly), splits any
 *    coplanar CadSketchFace into sub-faces, runs closed-loop detection & inner-hole carving, and
 *    handles multi-segment solid L-cut / U-cut chains.
 */
export function commitSketchLineWithFaceSplits(
  doc: CadProjectDoc,
  p1Local: CadVec3,
  p2Local: CadVec3,
  compDefId: string | undefined,
  materialId: CadMaterialId,
  surfaceFinish: CadSurfaceFinish,
  camKind: CadCamKind,
  lineName = "Linie",
  snapHostSolidId?: string,
  stamp = Date.now()
): {
  nextSolids: CadSolid[];
  nextSketchLines: CadSketchLine[];
  nextSketchFaces: CadSketchFace[];
  nextSketchRects: CadSketchRect[];
  didSplitSolid: boolean;
  didSplitSketchFace: boolean;
  createdFaceCount: number;
  selection: CadSelection;
} {
  const solidCands = doc.solids.filter(
    (s) =>
      !s.isHole &&
      (s.kind === "box" || s.kind === "brep") &&
      (compDefId ? s.componentDefId === compDefId : !s.componentDefId)
  );
  solidCands.sort((a, b) => {
    if (a.id === snapHostSolidId) return -1;
    if (b.id === snapHostSolidId) return 1;
    return 0;
  });

  // 0. Convert any touched CadSketchRects in scope into SketchLines + SketchFace so they split & halve cleanly
  let baseLines = [...doc.sketchLines];
  let baseFaces = [...doc.sketchFaces];
  const nextSketchRects: CadSketchRect[] = [];
  let convertedRect = false;

  for (const r of doc.sketchRects) {
    if ((r.componentDefId ?? undefined) !== compDefId || r.hidden) {
      nextSketchRects.push(r);
      continue;
    }
    const corners = getSketchRectCornersLocal(r);
    const rn = normalizeCadVec(r.normal ?? computePolygonNormal(corners));
    const d1 = Math.abs(dotCadVec(subCadVec(p1Local, corners[0]), rn));
    const d2 = Math.abs(dotCadVec(subCadVec(p2Local, corners[0]), rn));
    const touched =
      d1 <= 2.2 &&
      d2 <= 2.2 &&
      (isPointInsidePolygon3D(p1Local, corners, rn, 2.6) ||
        isPointInsidePolygon3D(p2Local, corners, rn, 2.6) ||
        isPointInsidePolygon3D(
          {
            x: (p1Local.x + p2Local.x) * 0.5,
            y: (p1Local.y + p2Local.y) * 0.5,
            z: (p1Local.z + p2Local.z) * 0.5,
          },
          corners,
          rn,
          2.6
        ));
    if (!touched) {
      nextSketchRects.push(r);
      continue;
    }

    convertedRect = true;
    const rectEdgeIds: string[] = [];
    for (let i = 0; i < 4; i++) {
      const ca = corners[i];
      const cb = corners[(i + 1) % 4];
      const existing = baseLines.find((ln) => {
        if ((ln.componentDefId ?? undefined) !== compDefId) return false;
        const fwd =
          Math.hypot(ln.p1.x - ca.x, ln.p1.y - ca.y, ln.p1.z - ca.z) < 0.6 &&
          Math.hypot(ln.p2.x - cb.x, ln.p2.y - cb.y, ln.p2.z - cb.z) < 0.6;
        const rev =
          Math.hypot(ln.p1.x - cb.x, ln.p1.y - cb.y, ln.p1.z - cb.z) < 0.6 &&
          Math.hypot(ln.p2.x - ca.x, ln.p2.y - ca.y, ln.p2.z - ca.z) < 0.6;
        return fwd || rev;
      });
      if (existing) {
        rectEdgeIds.push(existing.id);
      } else {
        const lid = `rectline-${r.id}-${i}`;
        baseLines.push({
          id: lid,
          kind: "line",
          name: "Rechteck-Kante",
          camKind: r.camKind,
          p1: { ...ca },
          p2: { ...cb },
          componentDefId: r.componentDefId,
        });
        rectEdgeIds.push(lid);
      }
    }
    baseFaces.push({
      id: `face-${r.id}`,
      kind: "face",
      name: r.name,
      camKind: r.camKind,
      planeNormal: rn,
      boundaryPoints: corners,
      edgeIds: rectEdgeIds,
      materialId: r.materialId ?? materialId,
      surfaceFinish: r.surfaceFinish ?? surfaceFinish,
      hasCustomMaterial: r.hasCustomMaterial,
      componentDefId: r.componentDefId,
      hostComponentDefId: r.hostComponentDefId,
      hostSolidId: r.hostSolidId,
    });
  }

  // Snap endpoints onto exact vertex or interior edge projection within 2.6mm so T-junctions align cleanly
  const snapEndpointToTopology = (pt: CadVec3): CadVec3 => {
    let bestVDist = 2.6;
    let bestV: CadVec3 | null = null;
    for (const l of baseLines) {
      if ((l.componentDefId ?? undefined) !== compDefId) continue;
      for (const vp of [l.p1, l.p2]) {
        const d = Math.hypot(pt.x - vp.x, pt.y - vp.y, pt.z - vp.z);
        if (d <= bestVDist) {
          bestVDist = d;
          bestV = { ...vp };
        }
      }
    }
    for (const s of solidCands) {
      const brep = s.kind === "box" ? boxToBRep(s) : s.kind === "brep" ? s : null;
      if (!brep) continue;
      for (const vp of brep.vertices) {
        const d = Math.hypot(pt.x - vp.x, pt.y - vp.y, pt.z - vp.z);
        if (d <= bestVDist) {
          bestVDist = d;
          bestV = { ...vp };
        }
      }
    }
    if (bestV) return bestV;

    let bestEDist = 2.6;
    let bestEProj: CadVec3 | null = null;
    for (const l of baseLines) {
      if ((l.componentDefId ?? undefined) !== compDefId) continue;
      const ab = subCadVec(l.p2, l.p1);
      const lenSq = dotCadVec(ab, ab);
      if (lenSq < 1e-4) continue;
      const t = dotCadVec(subCadVec(pt, l.p1), ab) / lenSq;
      if (t <= 0.005 || t >= 0.995) continue;
      const proj = { x: l.p1.x + ab.x * t, y: l.p1.y + ab.y * t, z: l.p1.z + ab.z * t };
      const d = Math.hypot(pt.x - proj.x, pt.y - proj.y, pt.z - proj.z);
      if (d < bestEDist) {
        bestEDist = d;
        bestEProj = proj;
      }
    }
    for (const s of solidCands) {
      const brep = s.kind === "box" ? boxToBRep(s) : s.kind === "brep" ? s : null;
      if (!brep) continue;
      const edges = getBRepUniqueEdges(brep);
      for (const [ia, ib] of edges) {
        const pa = brep.vertices[ia];
        const pb = brep.vertices[ib];
        if (!pa || !pb) continue;
        const ab = subCadVec(pb, pa);
        const lenSq = dotCadVec(ab, ab);
        if (lenSq < 1e-4) continue;
        const t = dotCadVec(subCadVec(pt, pa), ab) / lenSq;
        if (t <= 0.005 || t >= 0.995) continue;
        const proj = { x: pa.x + ab.x * t, y: pa.y + ab.y * t, z: pa.z + ab.z * t };
        const d = Math.hypot(pt.x - proj.x, pt.y - proj.y, pt.z - proj.z);
        if (d < bestEDist) {
          bestEDist = d;
          bestEProj = proj;
        }
      }
    }
    return bestEProj ?? pt;
  };

  const p1Snapped = snapEndpointToTopology(p1Local);
  const p2Snapped = snapEndpointToTopology(p2Local);

  // 1. Check solid face split edge-to-edge (including multi-face coplanar spans)
  let nextSolids = [...doc.solids];
  let didSplitSolid = false;
  let solidSplitSel: CadSelection = null;
  for (const cand of solidCands) {
    const splitRes = trySplitSolidFaceBySegment(cand, p1Snapped, p2Snapped, stamp);
    if (splitRes.didSplit && splitRes.splitEdge) {
      didSplitSolid = true;
      nextSolids = nextSolids.map((s) => (s.id === cand.id ? splitRes.solid : s));
      if (!solidSplitSel) {
        solidSplitSel = {
          type: "solid_edge",
          solidId: splitRes.solid.id,
          vIdxA: splitRes.splitEdge[0],
          vIdxB: splitRes.splitEdge[1],
        };
      }
    }
  }

  // Refresh solid candidates after potential solid split
  const refreshedSolidCands = nextSolids.filter(
    (s) =>
      !s.isHole &&
      (s.kind === "box" || s.kind === "brep") &&
      (compDefId ? s.componentDefId === compDefId : !s.componentDefId)
  );

  // 2. Collect existing vertices in scope to split the new segment at interior T-junctions if any
  const splitVerts: CadVec3[] = [];
  for (const l of baseLines) {
    if ((l.componentDefId ?? undefined) === compDefId) {
      splitVerts.push(l.p1, l.p2);
    }
  }
  for (const a of doc.sketchArcs) {
    if ((a.componentDefId ?? undefined) === compDefId) {
      splitVerts.push(a.p1, a.p2);
    }
  }
  for (const f of baseFaces) {
    if ((f.componentDefId ?? undefined) === compDefId) {
      splitVerts.push(...f.boundaryPoints);
    }
  }
  for (const s of refreshedSolidCands) {
    const brep = s.kind === "box" ? boxToBRep(s) : s.kind === "brep" ? s : null;
    if (brep) splitVerts.push(...brep.vertices);
  }

  // 3. Detect T-junctions and X-crossings between (p1Snapped->p2Snapped) and existing sketchLines / solid edges
  const existingTJunctionSplits = new Map<string, CadVec3[]>();
  const addSplitPtForLine = (lineId: string, pt: CadVec3) => {
    const arr = existingTJunctionSplits.get(lineId) ?? [];
    arr.push(pt);
    existingTJunctionSplits.set(lineId, arr);
  };

  for (const l of baseLines) {
    if ((l.componentDefId ?? undefined) !== compDefId) continue;
    const ab = subCadVec(l.p2, l.p1);
    const lenSq = dotCadVec(ab, ab);
    if (lenSq < 1e-4) continue;

    // Endpoints landing on interior of existing line l (2.6mm consistent tolerance)
    for (const endPt of [p1Snapped, p2Snapped]) {
      const t = dotCadVec(subCadVec(endPt, l.p1), ab) / lenSq;
      if (t <= 0.005 || t >= 0.995) continue;
      const proj = { x: l.p1.x + ab.x * t, y: l.p1.y + ab.y * t, z: l.p1.z + ab.z * t };
      if (Math.hypot(endPt.x - proj.x, endPt.y - proj.y, endPt.z - proj.z) <= 2.6) {
        addSplitPtForLine(l.id, proj);
      }
    }

    // Closest points between segments (p1Snapped->p2Snapped) and (l.p1->l.p2) for X-crossings
    const uVec = subCadVec(p2Snapped, p1Snapped);
    const vVec = ab;
    const w0 = subCadVec(p1Snapped, l.p1);
    const a = dotCadVec(uVec, uVec);
    const b = dotCadVec(uVec, vVec);
    const c = dotCadVec(vVec, vVec);
    const d = dotCadVec(uVec, w0);
    const e = dotCadVec(vVec, w0);
    const denom = a * c - b * b;
    if (denom > 1e-3 && a > 1e-4 && c > 1e-4) {
      const sc = (b * e - c * d) / denom;
      const tc = (a * e - b * d) / denom;
      if (sc > -0.015 && sc < 1.015 && tc > 0.005 && tc < 0.995) {
        const scClamped = Math.max(0, Math.min(1, sc));
        const ptOnNew = {
          x: p1Snapped.x + uVec.x * scClamped,
          y: p1Snapped.y + uVec.y * scClamped,
          z: p1Snapped.z + uVec.z * scClamped,
        };
        const ptOnOld = {
          x: l.p1.x + vVec.x * tc,
          y: l.p1.y + vVec.y * tc,
          z: l.p1.z + vVec.z * tc,
        };
        if (
          Math.hypot(ptOnNew.x - ptOnOld.x, ptOnNew.y - ptOnOld.y, ptOnNew.z - ptOnOld.z) <= 2.2
        ) {
          const midX = {
            x: (ptOnNew.x + ptOnOld.x) * 0.5,
            y: (ptOnNew.y + ptOnOld.y) * 0.5,
            z: (ptOnNew.z + ptOnOld.z) * 0.5,
          };
          splitVerts.push(midX);
          addSplitPtForLine(l.id, ptOnOld);
        }
      }
    }
  }

  // Also detect X-crossings of (p1Snapped->p2Snapped) across solid edges so new line splits at crossed solid edges
  for (const s of refreshedSolidCands) {
    const brep = s.kind === "box" ? boxToBRep(s) : s.kind === "brep" ? s : null;
    if (!brep) continue;
    for (const [ia, ib] of getBRepUniqueEdges(brep)) {
      const pa = brep.vertices[ia];
      const pb = brep.vertices[ib];
      if (!pa || !pb) continue;
      const uVec = subCadVec(p2Snapped, p1Snapped);
      const vVec = subCadVec(pb, pa);
      const w0 = subCadVec(p1Snapped, pa);
      const a = dotCadVec(uVec, uVec);
      const b = dotCadVec(uVec, vVec);
      const c = dotCadVec(vVec, vVec);
      const d = dotCadVec(uVec, w0);
      const e = dotCadVec(vVec, w0);
      const denom = a * c - b * b;
      if (denom > 1e-3 && a > 1e-4 && c > 1e-4) {
        const sc = (b * e - c * d) / denom;
        const tc = (a * e - b * d) / denom;
        if (sc > 0.005 && sc < 0.995 && tc >= -0.015 && tc <= 1.015) {
          const tcClamped = Math.max(0, Math.min(1, tc));
          const ptOnNew = {
            x: p1Snapped.x + uVec.x * sc,
            y: p1Snapped.y + uVec.y * sc,
            z: p1Snapped.z + uVec.z * sc,
          };
          const ptOnSolid = {
            x: pa.x + vVec.x * tcClamped,
            y: pa.y + vVec.y * tcClamped,
            z: pa.z + vVec.z * tcClamped,
          };
          if (
            Math.hypot(
              ptOnNew.x - ptOnSolid.x,
              ptOnNew.y - ptOnSolid.y,
              ptOnNew.z - ptOnSolid.z
            ) <= 2.2
          ) {
            splitVerts.push(ptOnSolid);
          }
        }
      }
    }
  }

  // Split existing lines that received T-junction / crossing points & update face edgeIds + boundaryPoints
  const splitRes1 = splitSketchLinesAndFacesAtPoints(
    baseLines,
    baseFaces,
    compDefId,
    existingTJunctionSplits,
    stamp
  );
  let workingLines = splitRes1.nextLines;
  let workingFaces = splitRes1.nextFaces;
  const didSplitExistingLine = splitRes1.didSplitLine;

  // Split new segment at existing vertices in splitVerts (2.6mm consistent tolerance)
  const newAb = subCadVec(p2Snapped, p1Snapped);
  const newLenSq = dotCadVec(newAb, newAb) || 1;
  const newStops: Array<{ t: number; pt: CadVec3 }> = [
    { t: 0, pt: { ...p1Snapped } },
    { t: 1, pt: { ...p2Snapped } },
  ];
  for (const vp of splitVerts) {
    const t = dotCadVec(subCadVec(vp, p1Snapped), newAb) / newLenSq;
    if (t <= 0.005 || t >= 0.995) continue;
    const proj = {
      x: p1Snapped.x + newAb.x * t,
      y: p1Snapped.y + newAb.y * t,
      z: p1Snapped.z + newAb.z * t,
    };
    if (Math.hypot(vp.x - proj.x, vp.y - proj.y, vp.z - proj.z) <= 2.6) {
      newStops.push({ t, pt: { ...vp } });
    }
  }
  newStops.sort((x, y) => x.t - y.t);
  const dedupNewStops: Array<{ t: number; pt: CadVec3 }> = [];
  for (const stp of newStops) {
    const prev = dedupNewStops[dedupNewStops.length - 1];
    if (
      !prev ||
      Math.hypot(stp.pt.x - prev.pt.x, stp.pt.y - prev.pt.y, stp.pt.z - prev.pt.z) > 0.35
    ) {
      dedupNewStops.push(stp);
    }
  }

  const addedLines: CadSketchLine[] = [];
  for (let i = 0; i < dedupNewStops.length - 1; i++) {
    addedLines.push({
      id: i === 0 ? `line-${stamp}` : `line-${stamp}-${i}`,
      kind: "line",
      name: lineName,
      camKind,
      p1: dedupNewStops[i].pt,
      p2: dedupNewStops[i + 1].pt,
      componentDefId: compDefId,
    });
  }
  if (addedLines.length === 0) {
    return {
      nextSolids: nextSolids,
      nextSketchLines: didSplitSolid && !didSplitExistingLine ? doc.sketchLines : workingLines,
      nextSketchFaces: didSplitSolid && !didSplitExistingLine ? doc.sketchFaces : workingFaces,
      nextSketchRects,
      didSplitSolid,
      didSplitSketchFace: false,
      createdFaceCount: 0,
      selection: solidSplitSel,
    };
  }

  let nextLines = [...workingLines, ...addedLines];
  let didSplitSketchFace = false;
  let totalCreatedFaces = 0;
  const extraHitLineSplits = new Map<string, CadVec3[]>();

  // 4. Directly split any existing CadSketchFace crossed from boundary to boundary by any added line
  for (const al of addedLines) {
    const nextRoundFaces: CadSketchFace[] = [];
    for (const wf of workingFaces) {
      if ((wf.componentDefId ?? undefined) !== compDefId) {
        nextRoundFaces.push(wf);
        continue;
      }
      const splitF = trySplitSketchFaceBySegment(
        wf,
        al.p1,
        al.p2,
        nextLines,
        doc.sketchArcs,
        stamp
      );
      if (splitF.didSplit) {
        didSplitSketchFace = true;
        nextRoundFaces.push(...splitF.faces);
        if (splitF.hitPoints) {
          for (const hp of splitF.hitPoints) {
            for (const eid of wf.edgeIds ?? []) {
              const lineObj = nextLines.find((ln) => ln.id === eid);
              if (!lineObj) continue;
              const ab = subCadVec(lineObj.p2, lineObj.p1);
              const lSq = dotCadVec(ab, ab);
              if (lSq < 1e-4) continue;
              const t = dotCadVec(subCadVec(hp, lineObj.p1), ab) / lSq;
              if (t <= 0.005 || t >= 0.995) continue;
              const proj = {
                x: lineObj.p1.x + ab.x * t,
                y: lineObj.p1.y + ab.y * t,
                z: lineObj.p1.z + ab.z * t,
              };
              if (Math.hypot(hp.x - proj.x, hp.y - proj.y, hp.z - proj.z) <= 2.6) {
                const arr = extraHitLineSplits.get(lineObj.id) ?? [];
                arr.push(proj);
                extraHitLineSplits.set(lineObj.id, arr);
              }
            }
          }
        }
      } else {
        nextRoundFaces.push(wf);
      }
    }
    workingFaces = nextRoundFaces;
  }

  if (extraHitLineSplits.size > 0) {
    const extraSplitRes = splitSketchLinesAndFacesAtPoints(
      nextLines,
      workingFaces,
      compDefId,
      extraHitLineSplits,
      stamp
    );
    nextLines = extraSplitRes.nextLines;
    workingFaces = extraSplitRes.nextFaces;
  }

  // If solid split succeeded and NO coplanar sketch faces/lines were split or converted, skip adding a duplicate standalone sketch line
  if (didSplitSolid && !didSplitSketchFace && !didSplitExistingLine && !convertedRect) {
    return {
      nextSolids,
      nextSketchLines: doc.sketchLines,
      nextSketchFaces: doc.sketchFaces,
      nextSketchRects,
      didSplitSolid: true,
      didSplitSketchFace: false,
      createdFaceCount: 0,
      selection: solidSplitSel,
    };
  }

  // 5. Run closed-loop detection for each added line (creates new faces, inner loops, or multi-segment partitions!)
  const newlyBuiltFaces: CadSketchFace[] = [];
  for (const al of addedLines) {
    const found = detectClosedLoopsAndBuildFaces(
      nextLines,
      doc.sketchArcs,
      workingFaces,
      al.id,
      compDefId,
      materialId,
      surfaceFinish,
      nextSolids
    );
    if (found.length > 0) {
      workingFaces = [...workingFaces, ...found];
      newlyBuiltFaces.push(...found);
      totalCreatedFaces += found.length;
    }
  }

  // Carve inner closed loops as holes in their enclosing coplanar CadSketchFace
  if (newlyBuiltFaces.length > 0) {
    const holeRes = carveInnerFacesAsHoles(workingFaces, newlyBuiltFaces, compDefId);
    workingFaces = holeRes.nextFaces;
    if (holeRes.didCarve) didSplitSketchFace = true;
  }

  // Multi-segment partition check: if an older coplanar CadSketchFace strictly encloses >= 2 smaller sub-faces
  if (!didSplitSketchFace) {
    const parentsToRemove = new Set<string>();
    const scopedNow = workingFaces.filter((f) => (f.componentDefId ?? undefined) === compDefId);
    for (const parent of scopedNow) {
      if (parent.boundaryPoints.length < 3) continue;
      const pn = normalizeCadVec(parent.planeNormal);
      const pArea = computePolygon3DArea(parent.boundaryPoints, pn);
      if (pArea < 8) continue;

      const children = scopedNow.filter((ch) => {
        if (ch.id === parent.id || ch.boundaryPoints.length < 3) return false;
        const cn = normalizeCadVec(ch.planeNormal);
        if (Math.abs(dotCadVec(pn, cn)) < 0.95) return false;
        if (Math.abs(dotCadVec(subCadVec(ch.boundaryPoints[0], parent.boundaryPoints[0]), pn)) > 1.2) {
          return false;
        }
        const cArea = computePolygon3DArea(ch.boundaryPoints, cn);
        if (cArea >= pArea * 0.94) return false;
        return ch.boundaryPoints.every((bp) =>
          isPointInsidePolygon3D(bp, parent.boundaryPoints, pn, 1.5)
        );
      });
      if (children.length >= 2) {
        const usesAdded = children.some((ch) =>
          addedLines.some((al) => (ch.edgeIds ?? []).includes(al.id))
        );
        const sumArea = children.reduce(
          (acc, ch) => acc + computePolygon3DArea(ch.boundaryPoints, ch.planeNormal),
          0
        );
        if (usesAdded && sumArea >= pArea * 0.9 && sumArea <= pArea * 1.1) {
          parentsToRemove.add(parent.id);
          didSplitSketchFace = true;
        }
      }
    }
    if (parentsToRemove.size > 0) {
      workingFaces = workingFaces.filter((f) => !parentsToRemove.has(f.id));
    }
  }

  // Second pass closed-loop check without blocking parentFace if a multi-segment chain crossed parentFace
  if (!didSplitSketchFace && newlyBuiltFaces.length === 0) {
    const addedIds = new Set(addedLines.map((al) => al.id));
    for (const parent of workingFaces.filter(
      (f) => (f.componentDefId ?? undefined) === compDefId && f.boundaryPoints.length >= 3
    )) {
      const pn = normalizeCadVec(parent.planeNormal);
      const anyOnParent = addedLines.some(
        (al) =>
          Math.abs(dotCadVec(subCadVec(al.p1, parent.boundaryPoints[0]), pn)) <= 1.8 &&
          Math.abs(dotCadVec(subCadVec(al.p2, parent.boundaryPoints[0]), pn)) <= 1.8 &&
          isPointInsidePolygon3D(al.p1, parent.boundaryPoints, pn, 2.2) &&
          isPointInsidePolygon3D(al.p2, parent.boundaryPoints, pn, 2.2)
      );
      if (!anyOnParent) continue;

      const withoutParent = workingFaces.filter((f) => f.id !== parent.id);
      const candidateParts: CadSketchFace[] = [];
      let simFaces = [...withoutParent];
      for (const al of addedLines) {
        const fnd = detectClosedLoopsAndBuildFaces(
          nextLines,
          doc.sketchArcs,
          simFaces,
          al.id,
          compDefId,
          parent.materialId,
          parent.surfaceFinish,
          nextSolids
        );
        if (fnd.length > 0) {
          candidateParts.push(...fnd);
          simFaces = [...simFaces, ...fnd];
        }
      }
      if (candidateParts.length >= 2) {
        const pArea = computePolygon3DArea(parent.boundaryPoints, pn);
        const containedParts = candidateParts.filter((cp) =>
          cp.boundaryPoints.every((bp) => isPointInsidePolygon3D(bp, parent.boundaryPoints, pn, 1.8))
        );
        const sumA = containedParts.reduce(
          (acc, cp) => acc + computePolygon3DArea(cp.boundaryPoints, cp.planeNormal),
          0
        );
        const touchesNew = containedParts.some((cp) =>
          (cp.edgeIds ?? []).some((eid) => addedIds.has(eid))
        );
        if (
          containedParts.length >= 2 &&
          touchesNew &&
          sumA >= pArea * 0.9 &&
          sumA <= pArea * 1.1
        ) {
          const styled = containedParts.map((cp) => ({
            ...cp,
            hasCustomMaterial: parent.hasCustomMaterial,
            hostSolidId: parent.hostSolidId,
            hostComponentDefId: parent.hostComponentDefId,
          }));
          workingFaces = [...withoutParent, ...styled];
          didSplitSketchFace = true;
          totalCreatedFaces += styled.length;
          break;
        }
      }
    }
  }

  // 6. If solid wasn't split by single segment, check multi-segment L-cut / U-cut chains on coplanar solid faces
  if (!didSplitSolid) {
    const scopedLinesNow = nextLines.filter((l) => (l.componentDefId ?? undefined) === compDefId);
    const trigIds = addedLines.map((al) => al.id);
    for (const cand of refreshedSolidCands) {
      const chainRes = trySplitSolidFaceBySketchChain(cand, scopedLinesNow, trigIds, stamp);
      if (chainRes.didSplit) {
        didSplitSolid = true;
        nextSolids = nextSolids.map((s) => (s.id === cand.id ? chainRes.solid : s));
        if (chainRes.splitEdge && !solidSplitSel) {
          solidSplitSel = {
            type: "solid_edge",
            solidId: chainRes.solid.id,
            vIdxA: chainRes.splitEdge[0],
            vIdxB: chainRes.splitEdge[1],
          };
        }
        const consumedSet = new Set(chainRes.consumedLineIds);
        const pn = chainRes.planeNormal;
        const pp = chainRes.planePoint;
        // Remove newly created / redundant sketchFaces sitting on the same split solid plane
        if (pn && pp) {
          workingFaces = workingFaces.filter((wf) => {
            if ((wf.componentDefId ?? undefined) !== compDefId) return true;
            const usesConsumed = (wf.edgeIds ?? []).some((eid) => consumedSet.has(eid));
            if (!usesConsumed) return true;
            const wfn = normalizeCadVec(wf.planeNormal);
            const coplanar =
              Math.abs(dotCadVec(wfn, pn)) >= 0.95 &&
              Math.abs(dotCadVec(subCadVec(wf.boundaryPoints[0] ?? pp, pp), pn)) <= 2.2;
            return !coplanar;
          });
        }
        const stillUsedLineIds = new Set<string>();
        for (const wf of workingFaces) {
          if ((wf.componentDefId ?? undefined) !== compDefId) continue;
          for (const eid of wf.edgeIds ?? []) stillUsedLineIds.add(eid);
        }
        nextLines = nextLines.filter(
          (ln) => !consumedSet.has(ln.id) || stillUsedLineIds.has(ln.id)
        );
        break;
      }
    }
  }

  return {
    nextSolids,
    nextSketchLines: nextLines,
    nextSketchFaces: workingFaces,
    nextSketchRects,
    didSplitSolid,
    didSplitSketchFace,
    createdFaceCount: totalCreatedFaces,
    selection: solidSplitSel ?? { type: "sketch_line", id: addedLines[0].id },
  };
}

/**
 * Commits an oriented rectangle's 4 lines + face while splitting any existing coplanar
 * sketchLines touched at T-junctions/crossings and carving inner holes into enclosing CadSketchFaces.
 */
export function commitSketchRectWithFaceSplits(
  doc: CadProjectDoc,
  corners: CadVec3[],
  rectLines: CadSketchLine[],
  rectFace: CadSketchFace,
  compDefId: string | undefined,
  stamp = Date.now()
): { nextSketchLines: CadSketchLine[]; nextSketchFaces: CadSketchFace[] } {
  const splitMap = new Map<string, CadVec3[]>();
  const addSplit = (lineId: string, pt: CadVec3) => {
    const arr = splitMap.get(lineId) ?? [];
    arr.push(pt);
    splitMap.set(lineId, arr);
  };

  for (const existing of doc.sketchLines) {
    if ((existing.componentDefId ?? undefined) !== compDefId || existing.hidden) continue;
    const ab = subCadVec(existing.p2, existing.p1);
    const lenSq = dotCadVec(ab, ab);
    if (lenSq < 1e-4) continue;

    for (const c of corners) {
      const t = dotCadVec(subCadVec(c, existing.p1), ab) / lenSq;
      if (t <= 0.005 || t >= 0.995) continue;
      const proj = { x: existing.p1.x + ab.x * t, y: existing.p1.y + ab.y * t, z: existing.p1.z + ab.z * t };
      if (Math.hypot(c.x - proj.x, c.y - proj.y, c.z - proj.z) <= 2.6) {
        addSplit(existing.id, proj);
      }
    }

    for (const rl of rectLines) {
      const uVec = subCadVec(rl.p2, rl.p1);
      const w0 = subCadVec(rl.p1, existing.p1);
      const a = dotCadVec(uVec, uVec);
      const b = dotCadVec(uVec, ab);
      const c = lenSq;
      const d = dotCadVec(uVec, w0);
      const e = dotCadVec(ab, w0);
      const denom = a * c - b * b;
      if (denom > 1e-3 && a > 1e-4) {
        const sc = (b * e - c * d) / denom;
        const tc = (a * e - b * d) / denom;
        if (sc >= -0.015 && sc <= 1.015 && tc > 0.005 && tc < 0.995) {
          const scC = Math.max(0, Math.min(1, sc));
          const pN = { x: rl.p1.x + uVec.x * scC, y: rl.p1.y + uVec.y * scC, z: rl.p1.z + uVec.z * scC };
          const pO = { x: existing.p1.x + ab.x * tc, y: existing.p1.y + ab.y * tc, z: existing.p1.z + ab.z * tc };
          if (Math.hypot(pN.x - pO.x, pN.y - pO.y, pN.z - pO.z) <= 2.2) {
            addSplit(existing.id, pO);
          }
        }
      }
    }
  }

  const splitRes = splitSketchLinesAndFacesAtPoints(
    doc.sketchLines,
    doc.sketchFaces,
    compDefId,
    splitMap,
    stamp
  );
  const allFaces = [...splitRes.nextFaces, rectFace];
  const holeRes = carveInnerFacesAsHoles(allFaces, [rectFace], compDefId);
  return {
    nextSketchLines: [...splitRes.nextLines, ...rectLines],
    nextSketchFaces: holeRes.nextFaces,
  };
}

/**
 * Deletes one or more edges from a Box/BRep solid. If all deleted edges can be merged
 * cleanly as coplanar interior split edges, preserves the solid as a watertight BRep.
 * Otherwise (e.g. deleting an edge of a cube component), removes the deleted edge(s) and
 * their adjacent faces and converts the surviving faces + edges into editable CadSketchFaces
 * & CadSketchLines (matching SketchUp's open-shell edge deletion).
 */
export function openSolidByDeletingEdges(
  solid: CadSolid,
  edgePairs: Array<[number, number]>,
  existingLines: CadSketchLine[],
  stamp = Date.now()
): {
  convertedToSketch: boolean;
  nextSolid?: CadSolid;
  addedSketchLines: CadSketchLine[];
  addedSketchFaces: CadSketchFace[];
  deletedCount: number;
} {
  if (solid.kind !== "box" && solid.kind !== "brep") {
    return {
      convertedToSketch: false,
      nextSolid: solid,
      addedSketchLines: [],
      addedSketchFaces: [],
      deletedCount: 0,
    };
  }

  // First try coplanar merges if every requested edge can be cleanly merged in-place
  let curSolid: CadSolid = solid;
  let allCoplanarMerged = curSolid.kind === "brep" && edgePairs.length > 0;
  if (allCoplanarMerged) {
    for (const [vA, vB] of edgePairs) {
      const mRes = deleteCoplanarSolidEdge(curSolid, vA, vB);
      if (!mRes.deleted) {
        allCoplanarMerged = false;
        break;
      }
      curSolid = mRes.solid;
    }
  }
  if (allCoplanarMerged) {
    return {
      convertedToSketch: false,
      nextSolid: curSolid,
      addedSketchLines: [],
      addedSketchFaces: [],
      deletedCount: edgePairs.length,
    };
  }

  // Open the solid into remaining sketch faces + sketch lines (SketchUp cube-edge delete behavior)
  const brep = solid.kind === "box" ? boxToBRep(solid) : solid;
  const delEdgeKeys = new Set(
    edgePairs.map(([a, b]) => (a < b ? `${a}_${b}` : `${b}_${a}`))
  );

  const survivingFaces = brep.faces.filter((f) => {
    const vs = f.vertexIndices;
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i];
      const b = vs[(i + 1) % vs.length];
      const ek = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (delEdgeKeys.has(ek)) return false;
    }
    return true;
  });

  const scopedExisting = existingLines.filter(
    (l) => (l.componentDefId ?? undefined) === (solid.componentDefId ?? undefined)
  );
  const edgeKeyToLineId = new Map<string, string>();
  const addedSketchLines: CadSketchLine[] = [];
  let lineCounter = 0;

  for (const f of survivingFaces) {
    const vs = f.vertexIndices;
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i];
      const b = vs[(i + 1) % vs.length];
      const ek = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (edgeKeyToLineId.has(ek)) continue;
      const pa = brep.vertices[a];
      const pb = brep.vertices[b];
      if (!pa || !pb) continue;
      // Reuse existing coincident sketchLine if already present
      const match = scopedExisting.find((el) => {
        const fwd =
          Math.hypot(el.p1.x - pa.x, el.p1.y - pa.y, el.p1.z - pa.z) < 0.45 &&
          Math.hypot(el.p2.x - pb.x, el.p2.y - pb.y, el.p2.z - pb.z) < 0.45;
        const rev =
          Math.hypot(el.p1.x - pb.x, el.p1.y - pb.y, el.p1.z - pb.z) < 0.45 &&
          Math.hypot(el.p2.x - pa.x, el.p2.y - pa.y, el.p2.z - pa.z) < 0.45;
        return fwd || rev;
      });
      if (match) {
        edgeKeyToLineId.set(ek, match.id);
      } else {
        const nid = `line-open-${stamp}-${++lineCounter}`;
        edgeKeyToLineId.set(ek, nid);
        addedSketchLines.push({
          id: nid,
          kind: "line",
          name: "Kante",
          camKind: solid.camKind ?? "kontur",
          p1: { ...pa },
          p2: { ...pb },
          componentDefId: solid.componentDefId,
        });
      }
    }
  }

  const addedSketchFaces: CadSketchFace[] = [];
  let faceCounter = 0;
  for (const f of survivingFaces) {
    const pts = f.vertexIndices.map((vi) => brep.vertices[vi]).filter(Boolean);
    if (pts.length < 3) continue;
    const edgeIds: string[] = [];
    for (let i = 0; i < f.vertexIndices.length; i++) {
      const a = f.vertexIndices[i];
      const b = f.vertexIndices[(i + 1) % f.vertexIndices.length];
      const ek = a < b ? `${a}_${b}` : `${b}_${a}`;
      const lid = edgeKeyToLineId.get(ek);
      if (lid && !edgeIds.includes(lid)) edgeIds.push(lid);
    }
    const fm = brep.faceMaterials?.[f.id];
    addedSketchFaces.push({
      id: `face-open-${stamp}-${++faceCounter}`,
      kind: "face",
      name: solid.name ? `${solid.name} Fläche` : "Fläche",
      camKind: solid.camKind ?? "kontur",
      planeNormal: normalizeCadVec(f.normal),
      boundaryPoints: pts.map((p) => ({ ...p })),
      edgeIds,
      materialId: fm?.materialId ?? solid.materialId,
      surfaceFinish: fm?.surfaceFinish ?? solid.surfaceFinish,
      hasCustomMaterial: Boolean(fm || solid.hasCustomMaterial),
      componentDefId: solid.componentDefId,
    });
  }

  return {
    convertedToSketch: true,
    addedSketchLines,
    addedSketchFaces,
    deletedCount: edgePairs.length,
  };
}

/**
 * Deletes one or more faces from a Box/BRep solid by removing those faces and
 * converting all surviving faces + their edges into editable CadSketchFaces & CadSketchLines.
 */
export function openSolidByDeletingFaces(
  solid: CadSolid,
  faceIdsToDelete: Set<string>,
  existingLines: CadSketchLine[],
  stamp = Date.now()
): {
  convertedToSketch: boolean;
  addedSketchLines: CadSketchLine[];
  addedSketchFaces: CadSketchFace[];
} {
  if (solid.kind !== "box" && solid.kind !== "brep") {
    return { convertedToSketch: false, addedSketchLines: [], addedSketchFaces: [] };
  }
  const brep = solid.kind === "box" ? boxToBRep(solid) : solid;
  const survivingFaces = brep.faces.filter((f) => !faceIdsToDelete.has(f.id));
  const scopedExisting = existingLines.filter(
    (l) => (l.componentDefId ?? undefined) === (solid.componentDefId ?? undefined)
  );
  const edgeKeyToLineId = new Map<string, string>();
  const addedSketchLines: CadSketchLine[] = [];
  let lineCounter = 0;

  for (const f of survivingFaces) {
    const vs = f.vertexIndices;
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i];
      const b = vs[(i + 1) % vs.length];
      const ek = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (edgeKeyToLineId.has(ek)) continue;
      const pa = brep.vertices[a];
      const pb = brep.vertices[b];
      if (!pa || !pb) continue;
      const match = scopedExisting.find((el) => {
        const fwd =
          Math.hypot(el.p1.x - pa.x, el.p1.y - pa.y, el.p1.z - pa.z) < 0.45 &&
          Math.hypot(el.p2.x - pb.x, el.p2.y - pb.y, el.p2.z - pb.z) < 0.45;
        const rev =
          Math.hypot(el.p1.x - pb.x, el.p1.y - pb.y, el.p1.z - pb.z) < 0.45 &&
          Math.hypot(el.p2.x - pa.x, el.p2.y - pa.y, el.p2.z - pa.z) < 0.45;
        return fwd || rev;
      });
      if (match) {
        edgeKeyToLineId.set(ek, match.id);
      } else {
        const nid = `line-openf-${stamp}-${++lineCounter}`;
        edgeKeyToLineId.set(ek, nid);
        addedSketchLines.push({
          id: nid,
          kind: "line",
          name: "Kante",
          camKind: solid.camKind ?? "kontur",
          p1: { ...pa },
          p2: { ...pb },
          componentDefId: solid.componentDefId,
        });
      }
    }
  }

  const addedSketchFaces: CadSketchFace[] = [];
  let faceCounter = 0;
  for (const f of survivingFaces) {
    const pts = f.vertexIndices.map((vi) => brep.vertices[vi]).filter(Boolean);
    if (pts.length < 3) continue;
    const edgeIds: string[] = [];
    for (let i = 0; i < f.vertexIndices.length; i++) {
      const a = f.vertexIndices[i];
      const b = f.vertexIndices[(i + 1) % f.vertexIndices.length];
      const ek = a < b ? `${a}_${b}` : `${b}_${a}`;
      const lid = edgeKeyToLineId.get(ek);
      if (lid && !edgeIds.includes(lid)) edgeIds.push(lid);
    }
    const fm = brep.faceMaterials?.[f.id];
    addedSketchFaces.push({
      id: `face-openf-${stamp}-${++faceCounter}`,
      kind: "face",
      name: solid.name ? `${solid.name} Fläche` : "Fläche",
      camKind: solid.camKind ?? "kontur",
      planeNormal: normalizeCadVec(f.normal),
      boundaryPoints: pts.map((p) => ({ ...p })),
      edgeIds,
      materialId: fm?.materialId ?? solid.materialId,
      surfaceFinish: fm?.surfaceFinish ?? solid.surfaceFinish,
      hasCustomMaterial: Boolean(fm || solid.hasCustomMaterial),
      componentDefId: solid.componentDefId,
    });
  }

  return { convertedToSketch: true, addedSketchLines, addedSketchFaces };
}

export interface MeasureFillCreatedIds {
  instances: string[];
  solids: string[];
  lines: string[];
  arcs: string[];
  faces: string[];
  rects: string[];
  circles: string[];
  spirals?: string[];
}

export interface MeasureFillPlan {
  dirUnit: CadVec3;
  spanMm: number;
  elementWidthMm: number;
  suggestedCount: number;
  count: number;
  stepMm: number;
  gapMm: number;
  anchorMode: "at_p1" | "at_p2" | "from_p1";
  copyDeltas: CadVec3[];
  previewDeltas: CadVec3[];
}

function translateSolidDeltaLocal(s: CadSolid, dlt: CadVec3): CadSolid {
  if (s.kind === "box") {
    return {
      ...s,
      origin: {
        x: s.origin.x + dlt.x,
        y: s.origin.y + dlt.y,
        z: s.origin.z + dlt.z,
      },
    };
  }
  if (s.kind === "brep") {
    return {
      ...s,
      vertices: s.vertices.map((v) => ({
        x: v.x + dlt.x,
        y: v.y + dlt.y,
        z: v.z + dlt.z,
      })),
    };
  }
  if (s.kind === "cylinder") {
    return {
      ...s,
      center: {
        x: s.center.x + dlt.x,
        y: s.center.y + dlt.y,
        z: s.center.z + dlt.z,
      },
    };
  }
  return {
    ...s,
    zBottom: s.zBottom + dlt.z,
    segments: s.segments.map((seg) =>
      seg.type === "line"
        ? {
            ...seg,
            p1: { x: seg.p1.x + dlt.x, y: seg.p1.y + dlt.y },
            p2: { x: seg.p2.x + dlt.x, y: seg.p2.y + dlt.y },
          }
        : {
            ...seg,
            center: { x: seg.center.x + dlt.x, y: seg.center.y + dlt.y },
            p1: { x: seg.p1.x + dlt.x, y: seg.p1.y + dlt.y },
            p2: { x: seg.p2.x + dlt.x, y: seg.p2.y + dlt.y },
          }
    ),
  };
}

function measureSelectionKey(sel: CadSelection): string {
  if (!sel) return "null";
  if (sel.type === "solid_face") return `solid_face:${sel.solidId}:${sel.faceId}`;
  if (sel.type === "solid_edge") return `solid_edge:${sel.solidId}:${sel.vIdxA}_${sel.vIdxB}`;
  if (sel.type === "solid_arc") return `solid_arc:${sel.solidId}:${sel.arcId}`;
  return `${sel.type}:${sel.id}`;
}

/**
 * Resolves sub-selections (solid faces/edges) to their parent solid and expands
 * sketch faces to include enclosing perimeter edges so array copies stay complete.
 */
export function normalizeDistributableSelections(
  doc: CadProjectDoc,
  selections: CadSelection[]
): CadSelection[] {
  const result: CadSelection[] = [];
  const seen = new Set<string>();
  const push = (sel: CadSelection) => {
    if (!sel || sel.type === "dimension") return;
    const key = measureSelectionKey(sel);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(sel);
    }
  };

  for (const s of selections) {
    if (!s || s.type === "dimension") continue;
    if (s.type === "solid_face" || s.type === "solid_edge" || s.type === "solid_arc") {
      const solid = doc.solids.find((x) => x.id === s.solidId && !x.hidden && !x.isHole);
      if (solid) push({ type: "solid", id: solid.id });
    } else if (s.type === "sketch_face") {
      for (const expanded of collectSketchFaceWithEnclosingEdges(doc, s.id, 0.85)) {
        push(expanded);
      }
      push(s);
    } else {
      push(s);
    }
  }
  return result;
}

/**
 * Projects all world-space points of the selected entities onto `dirRaw` so
 * component width along arbitrary or rotated measurement axes is exact.
 */
export function computeSelectionExtentAlongDir(
  doc: CadProjectDoc,
  selections: CadSelection[],
  dirRaw: CadVec3,
  editingCompInfo: { defId: string; offset: CadVec3; axes?: CadComponentAxes } | null
): {
  dirUnit: CadVec3;
  minProj: number;
  maxProj: number;
  widthMm: number;
  bboxMin: CadVec3;
  bboxMax: CadVec3;
  bboxCenter: CadVec3;
} | null {
  const len = Math.hypot(dirRaw.x, dirRaw.y, dirRaw.z);
  if (len < 1e-6) return null;
  const dirUnit = { x: dirRaw.x / len, y: dirRaw.y / len, z: dirRaw.z / len };

  const worldPts: CadVec3[] = [];
  const pushPt = (p: CadVec3, tr: { offset: CadVec3; axes?: CadComponentAxes }) => {
    worldPts.push(compLocalToWorld(p, tr.offset, tr.axes));
  };
  const pushSolidWorldPts = (
    s: CadSolid,
    tr: { offset: CadVec3; axes?: CadComponentAxes }
  ) => {
    if (s.kind === "brep") {
      for (const v of s.vertices) pushPt(v, tr);
    } else if (s.kind === "cylinder") {
      const { u, v, n } = cadOrthonormalBasis(s.normal);
      for (const h of [0, s.heightMm]) {
        for (let i = 0; i < 16; i++) {
          const ang = (i / 16) * Math.PI * 2;
          const ca = Math.cos(ang) * s.radiusMm;
          const sa = Math.sin(ang) * s.radiusMm;
          pushPt(
            {
              x: s.center.x + n.x * h + u.x * ca + v.x * sa,
              y: s.center.y + n.y * h + u.y * ca + v.y * sa,
              z: s.center.z + n.z * h + u.z * ca + v.z * sa,
            },
            tr
          );
        }
      }
    } else if (s.kind === "extruded_shape") {
      const zTop = s.zBottom + s.heightMm;
      for (const seg of s.segments) {
        const pts2 =
          seg.type === "line" ? [seg.p1, seg.p2] : [seg.p1, seg.p2, seg.center];
        for (const p2 of pts2) {
          pushPt({ x: p2.x, y: p2.y, z: s.zBottom }, tr);
          pushPt({ x: p2.x, y: p2.y, z: zTop }, tr);
        }
      }
    } else {
      const b = getSolidLocalBounds(s);
      for (const x of [b.minX, b.maxX]) {
        for (const y of [b.minY, b.maxY]) {
          for (const z of [b.minZ, b.maxZ]) {
            pushPt({ x, y, z }, tr);
          }
        }
      }
    }
  };

  for (const s of selections) {
    if (!s) continue;
    if (s.type === "instance") {
      const inst = doc.componentInstances.find((i) => i.id === s.id);
      if (!inst) continue;
      const tr = { offset: inst.offset, axes: inst.axes };
      for (const cs of doc.solids) {
        if (cs.hidden || cs.componentDefId !== inst.definitionId) continue;
        pushSolidWorldPts(cs, tr);
      }
      for (const l of doc.sketchLines) {
        if (l.hidden || l.componentDefId !== inst.definitionId) continue;
        pushPt(l.p1, tr);
        pushPt(l.p2, tr);
      }
      for (const f of doc.sketchFaces) {
        if (f.hidden || f.componentDefId !== inst.definitionId) continue;
        for (const bp of f.boundaryPoints) pushPt(bp, tr);
      }
      for (const r of doc.sketchRects) {
        if (r.hidden || r.componentDefId !== inst.definitionId) continue;
        const { u, v } = cadOrthonormalBasis(r.normal ?? { x: 0, y: 0, z: 1 });
        const uAx = r.uAxis ?? u;
        const vAx = r.vAxis ?? v;
        const wU = r.widthU ?? r.widthX;
        const hV = r.heightV ?? r.lengthY;
        const c0 = r.origin;
        const c1 = { x: c0.x + uAx.x * wU, y: c0.y + uAx.y * wU, z: c0.z + uAx.z * wU };
        const c2 = { x: c1.x + vAx.x * hV, y: c1.y + vAx.y * hV, z: c1.z + vAx.z * hV };
        const c3 = { x: c0.x + vAx.x * hV, y: c0.y + vAx.y * hV, z: c0.z + vAx.z * hV };
        for (const c of [c0, c1, c2, c3]) pushPt(c, tr);
      }
      for (const c of doc.sketchCircles) {
        if (c.hidden || c.componentDefId !== inst.definitionId) continue;
        const { u, v } = cadOrthonormalBasis(c.normal ?? { x: 0, y: 0, z: 1 });
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          pushPt(
            {
              x: c.center.x + (u.x * Math.cos(ang) + v.x * Math.sin(ang)) * c.radiusMm,
              y: c.center.y + (u.y * Math.cos(ang) + v.y * Math.sin(ang)) * c.radiusMm,
              z: c.center.z + (u.z * Math.cos(ang) + v.z * Math.sin(ang)) * c.radiusMm,
            },
            tr
          );
        }
      }
      for (const a of doc.sketchArcs) {
        if (a.hidden || a.componentDefId !== inst.definitionId) continue;
        pushPt(a.p1, tr);
        pushPt(a.midPoint, tr);
        pushPt(a.p2, tr);
      }
    } else if (s.type === "solid") {
      const solid = doc.solids.find((x) => x.id === s.id);
      if (!solid) continue;
      const tr = getSelectionScopeTransform(doc, solid.componentDefId, undefined, editingCompInfo);
      pushSolidWorldPts(solid, tr);
    } else if (s.type === "sketch_line") {
      const l = doc.sketchLines.find((x) => x.id === s.id);
      if (!l) continue;
      const tr = getSelectionScopeTransform(doc, l.componentDefId, undefined, editingCompInfo);
      pushPt(l.p1, tr);
      pushPt(l.p2, tr);
    } else if (s.type === "sketch_face") {
      const f = doc.sketchFaces.find((x) => x.id === s.id);
      if (!f) continue;
      const tr = getSelectionScopeTransform(doc, f.componentDefId, undefined, editingCompInfo);
      for (const bp of f.boundaryPoints) pushPt(bp, tr);
    } else if (s.type === "sketch_rect") {
      const r = doc.sketchRects.find((x) => x.id === s.id);
      if (!r) continue;
      const tr = getSelectionScopeTransform(doc, r.componentDefId, undefined, editingCompInfo);
      const { u, v } = cadOrthonormalBasis(r.normal ?? { x: 0, y: 0, z: 1 });
      const uAx = r.uAxis ?? u;
      const vAx = r.vAxis ?? v;
      const wU = r.widthU ?? r.widthX;
      const hV = r.heightV ?? r.lengthY;
      const c0 = r.origin;
      const c1 = { x: c0.x + uAx.x * wU, y: c0.y + uAx.y * wU, z: c0.z + uAx.z * wU };
      const c2 = { x: c1.x + vAx.x * hV, y: c1.y + vAx.y * hV, z: c1.z + vAx.z * hV };
      const c3 = { x: c0.x + vAx.x * hV, y: c0.y + vAx.y * hV, z: c0.z + vAx.z * hV };
      for (const c of [c0, c1, c2, c3]) pushPt(c, tr);
    } else if (s.type === "sketch_circle") {
      const c = doc.sketchCircles.find((x) => x.id === s.id);
      if (!c) continue;
      const tr = getSelectionScopeTransform(doc, c.componentDefId, undefined, editingCompInfo);
      const { u, v } = cadOrthonormalBasis(c.normal ?? { x: 0, y: 0, z: 1 });
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        pushPt(
          {
            x: c.center.x + (u.x * Math.cos(ang) + v.x * Math.sin(ang)) * c.radiusMm,
            y: c.center.y + (u.y * Math.cos(ang) + v.y * Math.sin(ang)) * c.radiusMm,
            z: c.center.z + (u.z * Math.cos(ang) + v.z * Math.sin(ang)) * c.radiusMm,
          },
          tr
        );
      }
    } else if (s.type === "sketch_arc") {
      const a = doc.sketchArcs.find((x) => x.id === s.id);
      if (!a) continue;
      const tr = getSelectionScopeTransform(doc, a.componentDefId, undefined, editingCompInfo);
      pushPt(a.p1, tr);
      pushPt(a.midPoint, tr);
      pushPt(a.p2, tr);
    }
  }

  if (worldPts.length === 0) return null;
  let minProj = Infinity;
  let maxProj = -Infinity;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const p of worldPts) {
    const pr = dotCadVec(p, dirUnit);
    if (pr < minProj) minProj = pr;
    if (pr > maxProj) maxProj = pr;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (p.z > maxZ) maxZ = p.z;
  }

  return {
    dirUnit,
    minProj,
    maxProj,
    widthMm: Math.max(0, maxProj - minProj),
    bboxMin: { x: minX, y: minY, z: minZ },
    bboxMax: { x: maxX, y: maxY, z: maxZ },
    bboxCenter: {
      x: (minX + maxX) * 0.5,
      y: (minY + maxY) * 0.5,
      z: (minZ + maxZ) * 0.5,
    },
  };
}

/**
 * Computes how many elements fit cleanly from `p1` to `p2` and exact copy deltas
 * so the first element starts flush at `p1` and the last ends flush at `p2`.
 */
export function computeMeasureFillPlan(params: {
  p1: CadVec3;
  p2: CadVec3;
  minProj: number;
  maxProj: number;
  elementWidthMm: number;
  requestedCount?: number;
}): MeasureFillPlan {
  const { p1, p2, minProj, maxProj, elementWidthMm, requestedCount } = params;
  const diff = subCadVec(p2, p1);
  const spanMm = Math.hypot(diff.x, diff.y, diff.z);
  const dirUnit = spanMm > 1e-6 ? { x: diff.x / spanMm, y: diff.y / spanMm, z: diff.z / spanMm } : { x: 1, y: 0, z: 0 };
  const w = Math.max(0, elementWidthMm);
  const suggestedCount =
    w >= 0.2
      ? Math.max(1, Math.min(250, Math.floor((spanMm + 0.05) / w)))
      : Math.max(2, Math.min(250, Math.round(spanMm / 100) + 1));

  const count = Math.max(
    1,
    Math.min(250, Math.round(requestedCount ?? suggestedCount))
  );
  const stepMm = count > 1 ? (spanMm - w) / (count - 1) : 0;
  const gapMm = count > 1 ? (spanMm - count * w) / (count - 1) : spanMm - w;

  const p1Proj = dotCadVec(p1, dirUnit);
  const p2Proj = dotCadVec(p2, dirUnit);
  const isAtP1 = Math.abs(p1Proj - minProj) <= 2.5;
  const isAtP2 = !isAtP1 && Math.abs(p2Proj - maxProj) <= 2.5;
  const anchorMode: MeasureFillPlan["anchorMode"] = isAtP1
    ? "at_p1"
    : isAtP2
    ? "at_p2"
    : "from_p1";

  const copyShifts: number[] = [];
  const previewShifts: number[] = [];
  if (anchorMode === "at_p1") {
    for (let k = 0; k < count; k++) {
      const sh = k * stepMm;
      previewShifts.push(sh);
      if (k > 0) copyShifts.push(sh);
    }
  } else if (anchorMode === "at_p2") {
    for (let k = 0; k < count; k++) {
      const sh = -((count - 1 - k) * stepMm);
      previewShifts.push(sh);
      if (k < count - 1) copyShifts.push(sh);
    }
  } else {
    const baseShift = p1Proj - minProj;
    for (let k = 0; k < count; k++) {
      const sh = baseShift + k * stepMm;
      previewShifts.push(sh);
      copyShifts.push(sh);
    }
  }

  const scaleDir = (d: number): CadVec3 => ({
    x: dirUnit.x * d,
    y: dirUnit.y * d,
    z: dirUnit.z * d,
  });

  return {
    dirUnit,
    spanMm,
    elementWidthMm: w,
    suggestedCount,
    count,
    stepMm,
    gapMm,
    anchorMode,
    copyDeltas: copyShifts.map(scaleDir),
    previewDeltas: previewShifts.map(scaleDir),
  };
}

/**
 * Clones all distributable selections across `deltas`, optionally replacing any
 * previously created copies from an earlier confirmation of the same span.
 */
export function cloneDistributableSelectionsByDeltas(
  doc: CadProjectDoc,
  selections: CadSelection[],
  deltas: CadVec3[],
  editingCompInfo: { defId: string; offset: CadVec3; axes?: CadComponentAxes } | null,
  stamp = Date.now(),
  previousCreatedIds?: MeasureFillCreatedIds | null
): {
  nextDoc: CadProjectDoc;
  createdIds: MeasureFillCreatedIds;
  createdSelections: CadSelection[];
} {
  const prevInstSet = new Set(previousCreatedIds?.instances ?? []);
  const prevSolidSet = new Set(previousCreatedIds?.solids ?? []);
  const prevLineSet = new Set(previousCreatedIds?.lines ?? []);
  const prevArcSet = new Set(previousCreatedIds?.arcs ?? []);
  const prevFaceSet = new Set(previousCreatedIds?.faces ?? []);
  const prevRectSet = new Set(previousCreatedIds?.rects ?? []);
  const prevCircleSet = new Set(previousCreatedIds?.circles ?? []);
  const prevSpiralSet = new Set(previousCreatedIds?.spirals ?? []);

  const nextInsts = doc.componentInstances.filter((i) => !prevInstSet.has(i.id));
  const nextSolids = doc.solids.filter((s) => !prevSolidSet.has(s.id));
  const nextLines = doc.sketchLines.filter((l) => !prevLineSet.has(l.id));
  const nextArcs = doc.sketchArcs.filter((a) => !prevArcSet.has(a.id));
  const nextFaces = doc.sketchFaces.filter((f) => !prevFaceSet.has(f.id));
  const nextRects = doc.sketchRects.filter((r) => !prevRectSet.has(r.id));
  const nextCircles = doc.sketchCircles.filter((c) => !prevCircleSet.has(c.id));
  const nextSpirals = (doc.sketchSpirals ?? []).filter((sp) => !prevSpiralSet.has(sp.id));

  const createdIds: MeasureFillCreatedIds = {
    instances: [],
    solids: [],
    lines: [],
    arcs: [],
    faces: [],
    rects: [],
    circles: [],
    spirals: [],
  };
  const createdSelections: CadSelection[] = [];

  const toScopedDelta = (delta: CadVec3, compDefId?: string) => {
    if (!compDefId) return delta;
    const axes =
      editingCompInfo?.defId === compDefId
        ? editingCompInfo.axes
        : nextInsts.find((i) => i.definitionId === compDefId)?.axes;
    return compDirToLocal(delta, axes);
  };

  for (let dIdx = 0; dIdx < deltas.length; dIdx++) {
    const delta = deltas[dIdx];
    const copiedEdgeIdMap = new Map<string, string>();
    let itemIdx = 0;

    // Pass 1: instances, solids, lines, arcs, rects, circles
    for (const item of selections) {
      itemIdx += 1;
      if (!item || item.type === "sketch_face") continue;
      if (item.type === "instance") {
        const orig = doc.componentInstances.find((i) => i.id === item.id);
        if (!orig) continue;
        const nid = `${orig.id}-fill-${stamp}-${dIdx}-${itemIdx}`;
        const sameCount = nextInsts.filter((i) => i.definitionId === orig.definitionId).length;
        nextInsts.push({
          ...orig,
          id: nid,
          instanceName: `${orig.instanceName.replace(/_\d+$/, "")}_${sameCount + 1}`,
          offset: addCadVec(orig.offset, delta),
        });
        createdIds.instances.push(nid);
        createdSelections.push({ type: "instance", id: nid });
      } else if (item.type === "solid") {
        const orig = doc.solids.find((s) => s.id === item.id);
        if (!orig) continue;
        const nid = `${orig.id}-fill-${stamp}-${dIdx}-${itemIdx}`;
        const dL = toScopedDelta(delta, orig.componentDefId);
        nextSolids.push({
          ...translateSolidDeltaLocal(orig, dL),
          id: nid,
        });
        createdIds.solids.push(nid);
        createdSelections.push({ type: "solid", id: nid });
      } else if (item.type === "sketch_line") {
        const orig = doc.sketchLines.find((l) => l.id === item.id);
        if (!orig) continue;
        const nid = `${orig.id}-fill-${stamp}-${dIdx}-${itemIdx}`;
        const dL = toScopedDelta(delta, orig.componentDefId);
        nextLines.push({
          ...orig,
          id: nid,
          p1: addCadVec(orig.p1, dL),
          p2: addCadVec(orig.p2, dL),
        });
        copiedEdgeIdMap.set(orig.id, nid);
        createdIds.lines.push(nid);
        createdSelections.push({ type: "sketch_line", id: nid });
      } else if (item.type === "sketch_arc") {
        const orig = doc.sketchArcs.find((a) => a.id === item.id);
        if (!orig) continue;
        const nid = `${orig.id}-fill-${stamp}-${dIdx}-${itemIdx}`;
        const dL = toScopedDelta(delta, orig.componentDefId);
        nextArcs.push({
          ...orig,
          id: nid,
          center: addCadVec(orig.center, dL),
          p1: addCadVec(orig.p1, dL),
          p2: addCadVec(orig.p2, dL),
          midPoint: addCadVec(orig.midPoint, dL),
        });
        copiedEdgeIdMap.set(orig.id, nid);
        createdIds.arcs.push(nid);
        createdSelections.push({ type: "sketch_arc", id: nid });
      } else if (item.type === "sketch_rect") {
        const orig = doc.sketchRects.find((r) => r.id === item.id);
        if (!orig) continue;
        const nid = `${orig.id}-fill-${stamp}-${dIdx}-${itemIdx}`;
        const dL = toScopedDelta(delta, orig.componentDefId);
        nextRects.push({
          ...orig,
          id: nid,
          origin: addCadVec(orig.origin, dL),
        });
        createdIds.rects.push(nid);
        createdSelections.push({ type: "sketch_rect", id: nid });
      } else if (item.type === "sketch_circle") {
        const orig = doc.sketchCircles.find((c) => c.id === item.id);
        if (!orig) continue;
        const nid = `${orig.id}-fill-${stamp}-${dIdx}-${itemIdx}`;
        const dL = toScopedDelta(delta, orig.componentDefId);
        nextCircles.push({
          ...orig,
          id: nid,
          center: addCadVec(orig.center, dL),
        });
        createdIds.circles.push(nid);
        createdSelections.push({ type: "sketch_circle", id: nid });
      } else if (item.type === "sketch_spiral") {
        const orig = (doc.sketchSpirals ?? []).find((sp) => sp.id === item.id);
        if (!orig) continue;
        const nid = `${orig.id}-fill-${stamp}-${dIdx}-${itemIdx}`;
        const dL = toScopedDelta(delta, orig.componentDefId);
        nextSpirals.push({
          ...orig,
          id: nid,
          center: addCadVec(orig.center, dL),
          startPoint: addCadVec(orig.startPoint, dL),
        });
        createdIds.spirals?.push(nid);
        createdSelections.push({ type: "sketch_spiral", id: nid });
      }
    }

    // Pass 2: sketch faces with remapped edgeIds
    let fIdx = 0;
    for (const item of selections) {
      if (item?.type !== "sketch_face") continue;
      fIdx += 1;
      const orig = doc.sketchFaces.find((f) => f.id === item.id);
      if (!orig) continue;
      const nid = `${orig.id}-fill-${stamp}-${dIdx}-f${fIdx}`;
      const dL = toScopedDelta(delta, orig.componentDefId);
      nextFaces.push({
        ...orig,
        id: nid,
        boundaryPoints: orig.boundaryPoints.map((pt) => addCadVec(pt, dL)),
        holes: orig.holes?.map((h) => h.map((pt) => addCadVec(pt, dL))),
        edgeIds: orig.edgeIds.map((eid) => copiedEdgeIdMap.get(eid) ?? eid),
      });
      createdIds.faces.push(nid);
      createdSelections.push({ type: "sketch_face", id: nid });
    }
  }

  return {
    nextDoc: {
      ...doc,
      componentInstances: nextInsts,
      solids: nextSolids,
      sketchLines: nextLines,
      sketchArcs: nextArcs,
      sketchFaces: nextFaces,
      sketchRects: nextRects,
      sketchCircles: nextCircles,
      sketchSpirals: nextSpirals,
    },
    createdIds,
    createdSelections,
  };
}

export function areEdgeSegmentsEquivalent(
  a1: CadVec3,
  b1: CadVec3,
  a2: CadVec3,
  b2: CadVec3,
  tolMm = 1.0
): boolean {
  const dAA = Math.hypot(a1.x - a2.x, a1.y - a2.y, a1.z - a2.z);
  const dBB = Math.hypot(b1.x - b2.x, b1.y - b2.y, b1.z - b2.z);
  if (dAA <= tolMm && dBB <= tolMm) return true;
  const dAB = Math.hypot(a1.x - b2.x, a1.y - b2.y, a1.z - b2.z);
  const dBA = Math.hypot(b1.x - a2.x, b1.y - a2.y, b1.z - a2.z);
  return dAB <= tolMm && dBA <= tolMm;
}

export function evaluateCollinearEdgeInference(params: {
  refA: CadVec3;
  refB: CadVec3;
  basePoint: CadVec3;
  point: CadVec3;
  collinearTolMm?: number;
}): {
  dir: CadVec3;
  snappedPos: CadVec3;
  tAlongDir: number;
  perpDistToBaseRayMm: number;
  isCollinearWithBase: boolean;
  extensionFrom: CadVec3;
} | null {
  const { refA, refB, basePoint, point, collinearTolMm = 1.5 } = params;
  const dx = refB.x - refA.x;
  const dy = refB.y - refA.y;
  const dz = refB.z - refA.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1.0) return null;
  const dir: CadVec3 = { x: dx / len, y: dy / len, z: dz / len };

  // Check if basePoint lies on infinite line passing through refA along dir
  const abx = basePoint.x - refA.x;
  const aby = basePoint.y - refA.y;
  const abz = basePoint.z - refA.z;
  const projBase = abx * dir.x + aby * dir.y + abz * dir.z;
  const pxB = abx - dir.x * projBase;
  const pyB = aby - dir.y * projBase;
  const pzB = abz - dir.z * projBase;
  const basePerpDist = Math.hypot(pxB, pyB, pzB);
  const isCollinearWithBase = basePerpDist <= collinearTolMm;

  const rx = point.x - basePoint.x;
  const ry = point.y - basePoint.y;
  const rz = point.z - basePoint.z;
  const tAlongDir = rx * dir.x + ry * dir.y + rz * dir.z;
  const px = rx - dir.x * tAlongDir;
  const py = ry - dir.y * tAlongDir;
  const pz = rz - dir.z * tAlongDir;
  const perpDistToBaseRayMm = Math.hypot(px, py, pz);

  const snappedPos: CadVec3 = {
    x: basePoint.x + dir.x * tAlongDir,
    y: basePoint.y + dir.y * tAlongDir,
    z: basePoint.z + dir.z * tAlongDir,
  };

  const dA = Math.hypot(basePoint.x - refA.x, basePoint.y - refA.y, basePoint.z - refA.z);
  const dB = Math.hypot(basePoint.x - refB.x, basePoint.y - refB.y, basePoint.z - refB.z);
  const extensionFrom = dA <= dB ? refA : refB;

  return {
    dir,
    snappedPos,
    tAlongDir,
    perpDistToBaseRayMm,
    isCollinearWithBase,
    extensionFrom,
  };
}

export interface SpiralPathOptions {
  center: CadVec3;
  normal: CadVec3;
  startPoint: CadVec3;
  endRadiusMm?: number;
  turns: number;
  heightMm: number;
  segmentsPerTurn?: number;
  ccw?: boolean;
}

/**
 * Generates ordered 3D points along a cylindrical, conical, or flat 2D Archimedean spiral.
 */
export function buildSpiralPathPoints(opts: SpiralPathOptions): CadVec3[] {
  const { n, u, v } = cadOrthonormalBasis(opts.normal);
  const rel = subCadVec(opts.startPoint, opts.center);
  const dotN = dotCadVec(rel, n);
  const px = dotCadVec(rel, u);
  const py = dotCadVec(rel, v);
  const rStart = Math.max(1, Math.hypot(px, py));
  const rEnd =
    opts.endRadiusMm !== undefined && Number.isFinite(opts.endRadiusMm)
      ? Math.max(0.5, opts.endRadiusMm)
      : rStart;
  const baseAngle = Math.hypot(px, py) > 1e-3 ? Math.atan2(py, px) : 0;
  const turns = Math.max(0.1, Math.min(40, opts.turns || 1));
  const maxR = Math.max(rStart, rEnd);
  const autoPerTurn = Math.max(96, Math.min(240, Math.ceil((2 * Math.PI * maxR) / 2.5)));
  const segPerTurn = opts.segmentsPerTurn
    ? Math.max(24, Math.min(240, Math.round(opts.segmentsPerTurn)))
    : autoPerTurn;
  const totalSteps = Math.max(24, Math.min(1440, Math.round(turns * segPerTurn)));
  const sign = opts.ccw === false ? -1 : 1;
  const heightMm = Number.isFinite(opts.heightMm) ? opts.heightMm : 0;

  const pts: CadVec3[] = [];
  for (let i = 0; i <= totalSteps; i++) {
    const t = i / totalSteps;
    const radius = rStart + (rEnd - rStart) * t;
    const ang = baseAngle + sign * turns * Math.PI * 2 * t;
    const climb = dotN + heightMm * t;
    const ca = Math.cos(ang) * radius;
    const sa = Math.sin(ang) * radius;
    pts.push({
      x: opts.center.x + u.x * ca + v.x * sa + n.x * climb,
      y: opts.center.y + u.y * ca + v.y * sa + n.y * climb,
      z: opts.center.z + u.z * ca + v.z * sa + n.z * climb,
    });
  }
  return pts;
}

export function tessellateSketchSpiral(
  spiral: CadSketchSpiral,
  stepsPerTurn?: number
): CadVec3[] {
  return buildSpiralPathPoints({
    center: spiral.center,
    normal: spiral.normal,
    startPoint: spiral.startPoint,
    endRadiusMm: spiral.endRadiusMm,
    turns: spiral.turns,
    heightMm: spiral.heightMm,
    segmentsPerTurn: stepsPerTurn,
    ccw: spiral.ccw,
  });
}

export function tessellateSketchCircleForPath(
  circle: CadSketchCircle,
  minSteps = 96
): CadVec3[] {
  const { u, v } = cadOrthonormalBasis(circle.normal);
  const steps = computeSmoothCircleSteps(circle.radiusMm, minSteps, 256);
  const pts: CadVec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    const lx = circle.radiusMm * Math.cos(ang);
    const ly = circle.radiusMm * Math.sin(ang);
    pts.push({
      x: circle.center.x + u.x * lx + v.x * ly,
      y: circle.center.y + u.y * lx + v.y * ly,
      z: circle.center.z + u.z * lx + v.z * ly,
    });
  }
  return pts;
}

export interface FollowMePathSegmentInput {
  id?: string;
  pts: CadVec3[];
  isSmoothCurve?: boolean;
}

export interface OrderedFollowMePath {
  points: CadVec3[];
  smoothStepFlags: boolean[];
  isClosedLoop: boolean;
}

export function tessellateSketchArcForPath(arc: CadSketchArc, minSteps = 64): CadVec3[] {
  const { u, v } = cadOrthonormalBasis(arc.normal);
  const sweep = arc.endAngleRad - arc.startAngleRad;
  const steps = computeSmoothArcSteps(arc.radiusMm, sweep, minSteps, 256);
  const pts: CadVec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const ang = arc.startAngleRad + (sweep * i) / steps;
    const lx = arc.radiusMm * Math.cos(ang);
    const ly = arc.radiusMm * Math.sin(ang);
    pts.push({
      x: arc.center.x + u.x * lx + v.x * ly,
      y: arc.center.y + u.y * lx + v.y * ly,
      z: arc.center.z + u.z * lx + v.z * ly,
    });
  }
  if (pts.length >= 2) {
    if (Math.hypot(pts[0].x - arc.p1.x, pts[0].y - arc.p1.y, pts[0].z - arc.p1.z) < 2) {
      pts[0] = { ...arc.p1 };
    }
    const last = pts.length - 1;
    if (Math.hypot(pts[last].x - arc.p2.x, pts[last].y - arc.p2.y, pts[last].z - arc.p2.z) < 2) {
      pts[last] = { ...arc.p2 };
    }
  }
  return pts;
}

/**
 * Orders an unordered pool of sketch lines, tessellated arcs, and/or solid edges
 * into a single continuous path polyline for SketchUp-style Follow Me extrusion.
 */
export function orderSegmentsIntoFollowMePath(
  rawSegments: FollowMePathSegmentInput[],
  preferStartNear?: CadVec3,
  snapTolMm = 2.0,
  profileAnchorPointsWorld?: CadVec3[]
): OrderedFollowMePath | null {
  const segs = rawSegments.filter((s) => s.pts.length >= 2);
  if (segs.length === 0) return null;

  const distSq = (a: CadVec3, b: CadVec3) => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return dx * dx + dy * dy + dz * dz;
  };
  const tolSq = snapTolMm * snapTolMm;

  const distToProfileSq = (pt: CadVec3): number => {
    if (!profileAnchorPointsWorld || profileAnchorPointsWorld.length === 0) {
      return preferStartNear ? distSq(pt, preferStartNear) : Infinity;
    }
    let minD = Infinity;
    for (const ap of profileAnchorPointsWorld) {
      const d = distSq(pt, ap);
      if (d < minD) minD = d;
    }
    for (let k = 0; k < profileAnchorPointsWorld.length; k++) {
      const a = profileAnchorPointsWorld[k];
      const b = profileAnchorPointsWorld[(k + 1) % profileAnchorPointsWorld.length];
      const ab = subCadVec(b, a);
      const lenSq = dotCadVec(ab, ab);
      if (lenSq < 1e-6) continue;
      const t = Math.max(0, Math.min(1, dotCadVec(subCadVec(pt, a), ab) / lenSq));
      const proj = { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t };
      const d = distSq(pt, proj);
      if (d < minD) minD = d;
    }
    return minD;
  };

  // Count how many segment endpoints meet each endpoint to identify open-chain terminal vertices (degree === 1)
  const endpointDegree = (pt: CadVec3) => {
    let deg = 0;
    for (const s of segs) {
      if (distSq(s.pts[0], pt) <= tolSq) deg++;
      if (distSq(s.pts[s.pts.length - 1], pt) <= tolSq) deg++;
    }
    return deg;
  };

  let seedIdx = 0;
  let flipSeed = false;

  // 1. For open chains when profile anchors exist: pick the terminal degree-1 endpoint closest to the profile!
  // This ensures clicking the 2nd line or middle arc still starts the sweep right at the profile face.
  let pickedOpenTerminal = false;
  if (profileAnchorPointsWorld && profileAnchorPointsWorld.length > 0) {
    let bestTermD = Infinity;
    for (let i = 0; i < segs.length; i++) {
      const p0 = segs[i].pts[0];
      const p1 = segs[i].pts[segs[i].pts.length - 1];
      if (endpointDegree(p0) === 1) {
        const d0 = distToProfileSq(p0);
        if (d0 < bestTermD) {
          bestTermD = d0;
          seedIdx = i;
          flipSeed = false;
          pickedOpenTerminal = true;
        }
      }
      if (endpointDegree(p1) === 1) {
        const d1 = distToProfileSq(p1);
        if (d1 < bestTermD) {
          bestTermD = d1;
          seedIdx = i;
          flipSeed = true;
          pickedOpenTerminal = true;
        }
      }
    }
  }

  if (!pickedOpenTerminal) {
    if (profileAnchorPointsWorld && profileAnchorPointsWorld.length > 0) {
      let bestD = Infinity;
      for (let i = 0; i < segs.length; i++) {
        const p0 = segs[i].pts[0];
        const p1 = segs[i].pts[segs[i].pts.length - 1];
        const d0 = distToProfileSq(p0);
        const d1 = distToProfileSq(p1);
        if (d0 < bestD) {
          bestD = d0;
          seedIdx = i;
          flipSeed = false;
        }
        if (d1 < bestD) {
          bestD = d1;
          seedIdx = i;
          flipSeed = true;
        }
      }
    } else if (preferStartNear) {
      let bestD = Infinity;
      for (let i = 0; i < segs.length; i++) {
        const p0 = segs[i].pts[0];
        const p1 = segs[i].pts[segs[i].pts.length - 1];
        const d0 = distSq(p0, preferStartNear);
        const d1 = distSq(p1, preferStartNear);
        if (d0 < bestD) {
          bestD = d0;
          seedIdx = i;
          flipSeed = false;
        }
        if (d1 < bestD) {
          bestD = d1;
          seedIdx = i;
          flipSeed = true;
        }
      }
    } else {
      for (let i = 0; i < segs.length; i++) {
        if (endpointDegree(segs[i].pts[0]) === 1) {
          seedIdx = i;
          flipSeed = false;
          break;
        }
        if (endpointDegree(segs[i].pts[segs[i].pts.length - 1]) === 1) {
          seedIdx = i;
          flipSeed = true;
          break;
        }
      }
    }
  }

  const used = new Set<number>([seedIdx]);
  const seedPts = flipSeed ? [...segs[seedIdx].pts].reverse() : [...segs[seedIdx].pts];
  const points: CadVec3[] = [...seedPts];
  const smoothStepFlags: boolean[] = Array.from(
    { length: seedPts.length - 1 },
    () => Boolean(segs[seedIdx].isSmoothCurve)
  );

  // Extend forward from tail
  while (used.size < segs.length) {
    const tail = points[points.length - 1];
    let bestNext = -1;
    let bestRev = false;
    let bestD = tolSq;
    for (let i = 0; i < segs.length; i++) {
      if (used.has(i)) continue;
      const sPts = segs[i].pts;
      const dStart = distSq(sPts[0], tail);
      const dEnd = distSq(sPts[sPts.length - 1], tail);
      if (dStart <= bestD) {
        bestD = dStart;
        bestNext = i;
        bestRev = false;
      }
      if (dEnd <= bestD) {
        bestD = dEnd;
        bestNext = i;
        bestRev = true;
      }
    }
    if (bestNext < 0) break;
    used.add(bestNext);
    const appendPts = bestRev ? [...segs[bestNext].pts].reverse() : segs[bestNext].pts;
    for (let k = 1; k < appendPts.length; k++) {
      points.push(appendPts[k]);
      smoothStepFlags.push(Boolean(segs[bestNext].isSmoothCurve));
    }
  }

  // Extend backward from head if segments remain (useful when user clicked middle edge!)
  while (used.size < segs.length) {
    const head = points[0];
    let bestPrev = -1;
    let bestRev = false;
    let bestD = tolSq;
    for (let i = 0; i < segs.length; i++) {
      if (used.has(i)) continue;
      const sPts = segs[i].pts;
      const dEnd = distSq(sPts[sPts.length - 1], head);
      const dStart = distSq(sPts[0], head);
      if (dEnd <= bestD) {
        bestD = dEnd;
        bestPrev = i;
        bestRev = false;
      }
      if (dStart <= bestD) {
        bestD = dStart;
        bestPrev = i;
        bestRev = true;
      }
    }
    if (bestPrev < 0) break;
    used.add(bestPrev);
    const prepPts = bestRev ? [...segs[bestPrev].pts].reverse() : segs[bestPrev].pts;
    for (let k = prepPts.length - 2; k >= 0; k--) {
      points.unshift(prepPts[k]);
      smoothStepFlags.unshift(Boolean(segs[bestPrev].isSmoothCurve));
    }
  }

  if (points.length < 2) return null;

  // Check if path forms a closed loop
  const isClosedLoop =
    points.length >= 4 && distSq(points[0], points[points.length - 1]) <= tolSq;
  if (isClosedLoop) {
    points.pop();
    if (smoothStepFlags.length >= points.length) {
      smoothStepFlags.length = points.length;
    }
  }

  // Mark consecutive short smooth spiral/curve steps (< 20° corner angle) so curved bends render smoothly!
  for (let i = 1; i < points.length - 1; i++) {
    const v1 = normalizeCadVec(subCadVec(points[i], points[i - 1]));
    const v2 = normalizeCadVec(subCadVec(points[i + 1], points[i]));
    if (dotCadVec(v1, v2) > 0.93) {
      smoothStepFlags[i - 1] = true;
      if (i < smoothStepFlags.length) smoothStepFlags[i] = true;
    }
  }

  return { points, smoothStepFlags, isClosedLoop };
}

/**
 * Automatically traces a connected chain of sketch lines and sketch arcs starting near a seed point or segment.
 * Supports paths across root world space and component edit context (e.g. face inside component + lines/arcs outside).
 */
export function autoTraceConnectedFollowMePath(
  doc: CadProjectDoc,
  seedPointWorld: CadVec3,
  compDefId?: string,
  axes?: CadComponentAxes,
  offset: CadVec3 = { x: 0, y: 0, z: 0 },
  excludeEdgeIds?: Set<string>,
  profileAnchorPointsWorld?: CadVec3[]
): OrderedFollowMePath | null {
  const pool: FollowMePathSegmentInput[] = [];
  const getWorldTransformsFor = (
    itemDefId?: string
  ): Array<(p: CadVec3) => CadVec3> => {
    if (!itemDefId) {
      return [(p) => p];
    }
    if (compDefId && itemDefId === compDefId) {
      return [(p) => compLocalToWorld(p, offset, axes)];
    }
    // Also allow tracing paths inside placed component instances when picking world paths
    const insts = doc.componentInstances.filter((i) => i.definitionId === itemDefId);
    if (insts.length > 0) {
      return insts.map(
        (inst) => (p: CadVec3) => compLocalToWorld(p, inst.offset, inst.axes)
      );
    }
    return [];
  };

  const distPtToSegSq = (p: CadVec3, a: CadVec3, b: CadVec3) => {
    const ab = subCadVec(b, a);
    const lenSq = dotCadVec(ab, ab);
    if (lenSq < 1e-6) return dotCadVec(subCadVec(p, a), subCadVec(p, a));
    const t = Math.max(0, Math.min(1, dotCadVec(subCadVec(p, a), ab) / lenSq));
    const proj = { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t };
    const d = subCadVec(p, proj);
    return dotCadVec(d, d);
  };

  const isPointOnProfileBoundary = (pt: CadVec3): boolean => {
    if (!profileAnchorPointsWorld || profileAnchorPointsWorld.length < 3) return false;
    for (let k = 0; k < profileAnchorPointsWorld.length; k++) {
      const a = profileAnchorPointsWorld[k];
      const b = profileAnchorPointsWorld[(k + 1) % profileAnchorPointsWorld.length];
      if (distPtToSegSq(pt, a, b) <= 1.2 * 1.2) return true;
    }
    return false;
  };

  const isSeedOnSegment = (pts: CadVec3[]): boolean => {
    for (let k = 0; k < pts.length - 1; k++) {
      if (distPtToSegSq(seedPointWorld, pts[k], pts[k + 1]) <= 6 * 6) return true;
    }
    return false;
  };

  const isSegOwnProfileEdge = (pts: CadVec3[]): boolean => {
    if (!profileAnchorPointsWorld || profileAnchorPointsWorld.length < 3 || pts.length < 2) {
      return false;
    }
    const p0 = pts[0];
    const pMid = pts[Math.floor(pts.length / 2)];
    const p1 = pts[pts.length - 1];
    const endMid = {
      x: (p0.x + p1.x) * 0.5,
      y: (p0.y + p1.y) * 0.5,
      z: (p0.z + p1.z) * 0.5,
    };
    return (
      isPointOnProfileBoundary(p0) &&
      isPointOnProfileBoundary(p1) &&
      (pts.length === 2 ? isPointOnProfileBoundary(endMid) : isPointOnProfileBoundary(pMid))
    );
  };

  const seenSegSig = new Set<string>();
  const addCandidateSeg = (id: string, pts: CadVec3[], isSmoothCurve: boolean) => {
    if (pts.length < 2) return;
    // Skip duplicate overlapping world segments
    const a = pts[0];
    const b = pts[pts.length - 1];
    const k1 = `${Math.round(a.x)}:${Math.round(a.y)}:${Math.round(a.z)}`;
    const k2 = `${Math.round(b.x)}:${Math.round(b.y)}:${Math.round(b.z)}`;
    const sig = k1 < k2 ? `${k1}__${k2}__${pts.length}` : `${k2}__${k1}__${pts.length}`;
    if (seenSegSig.has(sig)) return;
    // Avoid accidentally tracing into the profile face's own perimeter edges unless directly clicked
    if (isSegOwnProfileEdge(pts) && !isSeedOnSegment(pts)) return;
    seenSegSig.add(sig);
    pool.push({ id, pts, isSmoothCurve });
  };

  for (const l of doc.sketchLines) {
    if (l.hidden) continue;
    if (excludeEdgeIds?.has(l.id)) continue;
    for (const toW of getWorldTransformsFor(l.componentDefId)) {
      addCandidateSeg(l.id, [toW(l.p1), toW(l.p2)], false);
    }
  }
  for (const a of doc.sketchArcs) {
    if (a.hidden) continue;
    if (excludeEdgeIds?.has(a.id)) continue;
    const rawPts = tessellateSketchArcForPath(a, 64);
    for (const toW of getWorldTransformsFor(a.componentDefId)) {
      addCandidateSeg(a.id, rawPts.map(toW), true);
    }
  }
  for (const sp of doc.sketchSpirals ?? []) {
    if (sp.hidden) continue;
    if (excludeEdgeIds?.has(sp.id)) continue;
    const rawPts = tessellateSketchSpiral(sp);
    for (const toW of getWorldTransformsFor(sp.componentDefId)) {
      addCandidateSeg(sp.id, rawPts.map(toW), true);
    }
  }
  for (const c of doc.sketchCircles) {
    if (c.hidden) continue;
    if (excludeEdgeIds?.has(c.id)) continue;
    const rawPts = tessellateSketchCircleForPath(c, 96);
    for (const toW of getWorldTransformsFor(c.componentDefId)) {
      addCandidateSeg(c.id, rawPts.map(toW), true);
    }
  }
  if (pool.length === 0) return null;

  let bestIdx = -1;
  let bestDistSq = 18 * 18;
  for (let i = 0; i < pool.length; i++) {
    const s = pool[i];
    for (let k = 0; k < s.pts.length - 1; k++) {
      const d = distPtToSegSq(seedPointWorld, s.pts[k], s.pts[k + 1]);
      if (d < bestDistSq) {
        bestDistSq = d;
        bestIdx = i;
      }
    }
  }
  if (bestIdx < 0) return null;

  // Flood-fill connected segments in pool from bestIdx
  const visited = new Set<number>([bestIdx]);
  const queue = [bestIdx];
  const tolSq = 2.0 * 2.0;
  const endNear = (a: CadVec3, b: CadVec3) => {
    const d = subCadVec(a, b);
    return dotCadVec(d, d) <= tolSq;
  };
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const cPts = pool[cur].pts;
    const c0 = cPts[0];
    const c1 = cPts[cPts.length - 1];
    for (let j = 0; j < pool.length; j++) {
      if (visited.has(j)) continue;
      const jPts = pool[j].pts;
      const j0 = jPts[0];
      const j1 = jPts[jPts.length - 1];
      if (endNear(c0, j0) || endNear(c0, j1) || endNear(c1, j0) || endNear(c1, j1)) {
        visited.add(j);
        queue.push(j);
      }
    }
  }

  const componentSegs = Array.from(visited).map((idx) => pool[idx]);
  return orderSegmentsIntoFollowMePath(
    componentSegs,
    seedPointWorld,
    2.0,
    profileAnchorPointsWorld
  );
}

function rotateVecAroundUnitAxis(v: CadVec3, axis: CadVec3, cosA: number, sinA: number): CadVec3 {
  const kDotV = dotCadVec(axis, v);
  const kCrossV = crossCadVec(axis, v);
  return {
    x: v.x * cosA + kCrossV.x * sinA + axis.x * kDotV * (1 - cosA),
    y: v.y * cosA + kCrossV.y * sinA + axis.y * kDotV * (1 - cosA),
    z: v.z * cosA + kCrossV.z * sinA + axis.z * kDotV * (1 - cosA),
  };
}

/**
 * SketchUp-style Follow Me ("Folge mir") swept extrusion of any planar closed profile
 * along a 2D or 3D polyline path with curves, sharp mitered corners, or 3D spirals/helices.
 * Guarantees outward-facing normals and watertight 2-manifold topology.
 */
export function buildFollowMeSweepBRep(opts: {
  id: string;
  name: string;
  camKind: CadCamKind;
  profileBoundaryLocalPts: CadVec3[];
  profileNormalLocal: CadVec3;
  pathLocalPoints: CadVec3[];
  isClosedLoop: boolean;
  smoothStepFlags?: boolean[];
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
  layerId?: string;
}): CadSolidBRep | null {
  const rawProf = deduplicatePolyPts(opts.profileBoundaryLocalPts);
  if (rawProf.length < 3 || opts.pathLocalPoints.length < 2) return null;

  // Clean duplicate path points
  const pathPts: CadVec3[] = [];
  const rawFlags = opts.smoothStepFlags ?? [];
  const segSmooth: boolean[] = [];
  for (let i = 0; i < opts.pathLocalPoints.length; i++) {
    const pt = opts.pathLocalPoints[i];
    if (pathPts.length === 0) {
      pathPts.push({ ...pt });
    } else {
      const prev = pathPts[pathPts.length - 1];
      const d = Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z);
      if (d > 0.15) {
        segSmooth.push(Boolean(rawFlags[Math.max(0, i - 1)]));
        pathPts.push({ ...pt });
      }
    }
  }
  const closed = opts.isClosedLoop && pathPts.length >= 3;
  if (pathPts.length < 2) return null;

  const N = pathPts.length;
  const segCount = closed ? N : N - 1;
  if (closed && segSmooth.length < segCount) {
    segSmooth.push(Boolean(rawFlags[rawFlags.length - 1]));
  }

  // Unit segment tangents T[s]
  const tangents: CadVec3[] = [];
  for (let s = 0; s < segCount; s++) {
    const pA = pathPts[s];
    const pB = pathPts[(s + 1) % N];
    tangents.push(normalizeCadVec(subCadVec(pB, pA)));
  }

  // Detect 3D helical / non-planar rise so spiral handrails/moldings stay Z-upright without accumulating torsion roll!
  let minZ = Infinity,
    maxZ = -Infinity;
  for (const p of pathPts) {
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const hasVerticalClimb = maxZ - minZ > 8;
  const mostlyNonVertical = tangents.every((t) => Math.hypot(t.x, t.y) > 0.25);
  // Also check if path turns significantly in XY while climbing Z (classic 3D helix)
  const useZUpHelicalFrame =
    hasVerticalClimb &&
    mostlyNonVertical &&
    tangents.some((t, idx) => idx > 0 && dotCadVec(t, tangents[0]) < 0.96);

  // Build right-handed orthonormal frames { U[s], V[s], T[s] } with U x V = T
  const uFrames: CadVec3[] = [];
  const vFrames: CadVec3[] = [];
  const makeFrameFromZUp = (t: CadVec3): { u: CadVec3; v: CadVec3 } => {
    const worldUp = Math.abs(t.z) < 0.94 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
    const u = normalizeCadVec(crossCadVec(worldUp, t));
    const v = normalizeCadVec(crossCadVec(t, u));
    return { u, v };
  };

  if (useZUpHelicalFrame) {
    for (let s = 0; s < segCount; s++) {
      const f = makeFrameFromZUp(tangents[s]);
      uFrames.push(f.u);
      vFrames.push(f.v);
    }
  } else {
    const f0 = makeFrameFromZUp(tangents[0]);
    uFrames.push(f0.u);
    vFrames.push(f0.v);
    for (let s = 1; s < segCount; s++) {
      const tPrev = tangents[s - 1];
      const tCur = tangents[s];
      const d = Math.max(-1, Math.min(1, dotCadVec(tPrev, tCur)));
      if (d > 0.9999) {
        uFrames.push(uFrames[s - 1]);
        vFrames.push(vFrames[s - 1]);
      } else if (d < -0.9999) {
        uFrames.push({ x: -uFrames[s - 1].x, y: -uFrames[s - 1].y, z: -uFrames[s - 1].z });
        vFrames.push({ ...vFrames[s - 1] });
      } else {
        const ax = normalizeCadVec(crossCadVec(tPrev, tCur));
        const sinA = Math.sqrt(Math.max(0, 1 - d * d));
        const uNext = normalizeCadVec(rotateVecAroundUnitAxis(uFrames[s - 1], ax, d, sinA));
        const vNext = normalizeCadVec(crossCadVec(tCur, uNext));
        uFrames.push(uNext);
        vFrames.push(vNext);
      }
    }
  }

  // Align profile onto plane perpendicular to T0 at pathPts[0]
  const t0 = tangents[0];
  const rawProfN = computePolygonNormal(rawProf);
  let orderedProf =
    dotCadVec(rawProfN, t0) >= 0 ? rawProf.map((p) => ({ ...p })) : [...rawProf].reverse().map((p) => ({ ...p }));
  let profN = computePolygonNormal(orderedProf);
  if (Math.hypot(profN.x, profN.y, profN.z) < 1e-4) {
    profN = normalizeCadVec(opts.profileNormalLocal);
    if (dotCadVec(profN, t0) < 0) profN = { x: -profN.x, y: -profN.y, z: -profN.z };
  }

  const profCent = orderedProf.reduce(
    (acc, p) => ({ x: acc.x + p.x / orderedProf.length, y: acc.y + p.y / orderedProf.length, z: acc.z + p.z / orderedProf.length }),
    { x: 0, y: 0, z: 0 }
  );

  // If profile is tilted away from perpendicular to T0 (e.g. a floor circle swept up a spiral),
  // cleanly tilt profile around its centroid onto T0 so cross-section isn't squashed!
  const cosTilt = Math.max(-1, Math.min(1, dotCadVec(profN, t0)));
  if (cosTilt < 0.995) {
    if (cosTilt > -0.995) {
      const rotAx = normalizeCadVec(crossCadVec(profN, t0));
      const sinTilt = Math.sqrt(Math.max(0, 1 - cosTilt * cosTilt));
      orderedProf = orderedProf.map((p) =>
        addCadVec(profCent, rotateVecAroundUnitAxis(subCadVec(p, profCent), rotAx, cosTilt, sinTilt))
      );
    } else {
      const rotAx = uFrames[0];
      orderedProf = orderedProf.map((p) =>
        addCadVec(profCent, rotateVecAroundUnitAxis(subCadVec(p, profCent), rotAx, -1, 0))
      );
    }
    const postN = computePolygonNormal(orderedProf);
    if (dotCadVec(postN, t0) < 0) orderedProf = orderedProf.reverse();
  }

  // Local profile coords (ui, vi) measured in frame (U0, V0) relative to pathPts[0]
  // Note: if profile centroid is very close (< 2 mm) to pathPts[0] OR lies cleanly on the cross-section plane, keep exact offset;
  // if profile was drawn upright at a remote preview center, keep it centered around pathPts[0] only if it touches pathPts[0],
  // otherwise preserve exact SketchUp radial offset!
  const distProfToStart = Math.hypot(
    profCent.x - pathPts[0].x,
    profCent.y - pathPts[0].y,
    profCent.z - pathPts[0].z
  );
  // Check bounding radius of profile
  let maxProfRad = 0;
  for (const p of orderedProf) {
    maxProfRad = Math.max(maxProfRad, Math.hypot(p.x - profCent.x, p.y - profCent.y, p.z - profCent.z));
  }
  // If user offset profile > 8*profileRadius away (clearly separated rather than an architectural radial offset),
  // recenter centroid onto pathPts[0]; otherwise preserve the exact drawn offset (e.g. outer edge / handrail)!
  const useAnchoredOffset = distProfToStart <= Math.max(120, maxProfRad * 4.5);
  const originRef = useAnchoredOffset ? pathPts[0] : profCent;

  const u0 = uFrames[0];
  const v0 = vFrames[0];
  const localUV: Array<{ u: number; v: number }> = orderedProf.map((p) => {
    const rel = subCadVec(p, originRef);
    return { u: dotCadVec(rel, u0), v: dotCadVec(rel, v0) };
  });

  // Ensure CCW in (u, v) plane so u x v = +T -> outward side quads [cur_i, nxt_i, nxt_{i+1}, cur_{i+1}]
  let uvArea = 0;
  const M = localUV.length;
  for (let i = 0; i < M; i++) {
    const a = localUV[i];
    const b = localUV[(i + 1) % M];
    uvArea += a.u * b.v - b.u * a.v;
  }
  if (uvArea < 0) {
    localUV.reverse();
  }

  // Generate station rings at every path vertex
  const ringCount = closed ? N : N;
  const vertices: CadVec3[] = [];

  for (let k = 0; k < ringCount; k++) {
    const pk = pathPts[k];
    if (!closed && k === 0) {
      for (const lv of localUV) {
        vertices.push({
          x: pk.x + uFrames[0].x * lv.u + vFrames[0].x * lv.v,
          y: pk.y + uFrames[0].y * lv.u + vFrames[0].y * lv.v,
          z: pk.z + uFrames[0].z * lv.u + vFrames[0].z * lv.v,
        });
      }
      continue;
    }
    if (!closed && k === N - 1) {
      const lastSeg = segCount - 1;
      for (const lv of localUV) {
        vertices.push({
          x: pk.x + uFrames[lastSeg].x * lv.u + vFrames[lastSeg].x * lv.v,
          y: pk.y + uFrames[lastSeg].y * lv.u + vFrames[lastSeg].y * lv.v,
          z: pk.z + uFrames[lastSeg].z * lv.u + vFrames[lastSeg].z * lv.v,
        });
      }
      continue;
    }

    const sIn = (k - 1 + segCount) % segCount;
    const sOut = k % segCount;
    const tIn = tangents[sIn];
    const tOut = tangents[sOut];
    const dotT = dotCadVec(tIn, tOut);

    if (dotT > 0.9994) {
      const uK = uFrames[sOut];
      const vK = vFrames[sOut];
      for (const lv of localUV) {
        vertices.push({
          x: pk.x + uK.x * lv.u + vK.x * lv.v,
          y: pk.y + uK.y * lv.u + vK.y * lv.v,
          z: pk.z + uK.z * lv.u + vK.z * lv.v,
        });
      }
    } else {
      const sumT = addCadVec(tIn, tOut);
      const sumLen = Math.hypot(sumT.x, sumT.y, sumT.z);
      const miterN =
        sumLen > 1e-4 ? { x: sumT.x / sumLen, y: sumT.y / sumLen, z: sumT.z / sumLen } : uFrames[sIn];
      const denom = dotCadVec(tIn, miterN);
      const uIn = uFrames[sIn];
      const vIn = vFrames[sIn];
      for (const lv of localUV) {
        const off = {
          x: uIn.x * lv.u + vIn.x * lv.v,
          y: uIn.y * lv.u + vIn.y * lv.v,
          z: uIn.z * lv.u + vIn.z * lv.v,
        };
        if (Math.abs(denom) > 0.2) {
          const rawT = -dotCadVec(off, miterN) / denom;
          const clampedT = Math.max(-maxProfRad * 3.5, Math.min(maxProfRad * 3.5, rawT));
          vertices.push({
            x: pk.x + off.x + tIn.x * clampedT,
            y: pk.y + off.y + tIn.y * clampedT,
            z: pk.z + off.z + tIn.z * clampedT,
          });
        } else {
          vertices.push({
            x: pk.x + off.x,
            y: pk.y + off.y,
            z: pk.z + off.z,
          });
        }
      }
    }
  }

  const faces: CadBRepFace[] = [];
  const smoothGroupId = `sg-followme-${opts.id}`;

  // Group contiguous smooth profile edges (circles, semicircles, rounded corners) so side faces shade without stripe creases,
  // while breaking cleanly at sharp profile corners (e.g. semicircle chord corners or rectangle edges).
  const profTangents = localUV.map((pt, i) => {
    const nxt = localUV[(i + 1) % M];
    const dx = nxt.u - pt.u;
    const dy = nxt.v - pt.v;
    const len = Math.hypot(dx, dy) || 1;
    return { u: dx / len, v: dy / len };
  });
  const profGrp: number[] = Array(M).fill(0);
  for (let i = 1; i < M; i++) {
    const dotP =
      profTangents[i - 1].u * profTangents[i].u +
      profTangents[i - 1].v * profTangents[i].v;
    profGrp[i] = dotP > 0.93 ? profGrp[i - 1] : profGrp[i - 1] + 1;
  }
  if (M >= 3) {
    const dotWrap =
      profTangents[M - 1].u * profTangents[0].u +
      profTangents[M - 1].v * profTangents[0].v;
    if (dotWrap > 0.93 && profGrp[M - 1] !== profGrp[0]) {
      const oldLast = profGrp[M - 1];
      for (let i = 0; i < M; i++) {
        if (profGrp[i] === oldLast) profGrp[i] = profGrp[0];
      }
    }
  }

  // Group contiguous smooth path steps so helical/arc sweeps render seamlessly while sharp miters show crisp edges.
  const pathGrp: number[] = Array(segCount).fill(0);
  for (let s = 1; s < segCount; s++) {
    const dotS = dotCadVec(tangents[s - 1], tangents[s]);
    const smoothCont = dotS > 0.93 && (segSmooth[s - 1] || segSmooth[s] || useZUpHelicalFrame);
    pathGrp[s] = smoothCont ? pathGrp[s - 1] : pathGrp[s - 1] + 1;
  }
  if (closed && segCount >= 3) {
    const dotWrap = dotCadVec(tangents[segCount - 1], tangents[0]);
    const smoothWrap =
      dotWrap > 0.93 && (segSmooth[segCount - 1] || segSmooth[0] || useZUpHelicalFrame);
    if (smoothWrap && pathGrp[segCount - 1] !== pathGrp[0]) {
      const oldLast = pathGrp[segCount - 1];
      for (let s = 0; s < segCount; s++) {
        if (pathGrp[s] === oldLast) pathGrp[s] = pathGrp[0];
      }
    }
  }

  // Build side faces for every segment
  for (let s = 0; s < segCount; s++) {
    const rA = s * M;
    const rB = ((s + 1) % ringCount) * M;

    for (let i = 0; i < M; i++) {
      const inext = (i + 1) % M;
      const idx0 = rA + i;
      const idx1 = rB + i;
      const idx2 = rB + inext;
      const idx3 = rA + inext;

      const p0 = vertices[idx0];
      const p1 = vertices[idx1];
      const p2 = vertices[idx2];
      const p3 = vertices[idx3];

      // Check coplanarity of quad [p0, p1, p2, p3]
      const nTri1 = computePolygonNormal([p0, p1, p2]);
      const dev = Math.abs(dotCadVec(subCadVec(p3, p0), nTri1));
      const sg = `${smoothGroupId}-p${profGrp[i]}-s${pathGrp[s]}`;

      if (dev <= 0.04) {
        faces.push({
          id: `f-fm-${s}-${i}`,
          vertexIndices: [idx0, idx3, idx2, idx1],
          normal: computePolygonNormal([p0, p3, p2, p1]),
          surfaceGroupId: sg,
        });
      } else {
        faces.push(
          {
            id: `f-fm-${s}-${i}-a`,
            vertexIndices: [idx0, idx3, idx2],
            normal: computePolygonNormal([p0, p3, p2]),
            surfaceGroupId: sg,
          },
          {
            id: `f-fm-${s}-${i}-b`,
            vertexIndices: [idx0, idx2, idx1],
            normal: computePolygonNormal([p0, p2, p1]),
            surfaceGroupId: sg,
          }
        );
      }
    }
  }

  // Start & end caps for open sweep paths
  if (!closed) {
    const startCap = Array.from({ length: M }, (_, i) => M - 1 - i);
    const endStart = (ringCount - 1) * M;
    const endCap = Array.from({ length: M }, (_, i) => endStart + i);
    faces.push(
      {
        id: "f-start",
        vertexIndices: startCap,
        normal: computePolygonNormal(startCap.map((vi) => vertices[vi])),
      },
      {
        id: "f-end",
        vertexIndices: endCap,
        normal: computePolygonNormal(endCap.map((vi) => vertices[vi])),
      }
    );
  }

  // Verify signed volume and guarantee strict outward winding across all faces!
  let signedVol6 = 0;
  for (const f of faces) {
    const idxs = f.vertexIndices;
    if (idxs.length < 3) continue;
    const p0 = vertices[idxs[0]];
    for (let k = 1; k < idxs.length - 1; k++) {
      const p1 = vertices[idxs[k]];
      const p2 = vertices[idxs[k + 1]];
      signedVol6 += dotCadVec(p0, crossCadVec(p1, p2));
    }
  }
  if (signedVol6 < 0) {
    for (const f of faces) {
      f.vertexIndices = [...f.vertexIndices].reverse();
      f.normal = computePolygonNormal(f.vertexIndices.map((vi) => vertices[vi]));
    }
  }

  return {
    id: opts.id,
    kind: "brep",
    name: opts.name,
    camKind: opts.camKind,
    vertices,
    faces,
    isHole: false,
    materialId: opts.materialId,
    surfaceFinish: opts.surfaceFinish,
    componentDefId: opts.componentDefId,
    ...(opts.layerId ? { layerId: opts.layerId } : {}),
  };
}

interface SketchCornerMatch {
  lineA: CadSketchLine;
  endA: "p1" | "p2";
  farA: CadVec3;
  lineB: CadSketchLine;
  endB: "p1" | "p2";
  farB: CadVec3;
  corner: CadVec3;
}

function findSketchCornersAmongLines(lines: CadSketchLine[], tolMm = 1.8): SketchCornerMatch[] {
  const tolSq = tolMm * tolMm;
  const dSq = (a: CadVec3, b: CadVec3) => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return dx * dx + dy * dy + dz * dz;
  };
  const matches: SketchCornerMatch[] = [];
  const usedLineEnd = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const la = lines[i];
    if (dSq(la.p1, la.p2) < 0.25) continue;
    for (let j = i + 1; j < lines.length; j++) {
      const lb = lines[j];
      if ((la.componentDefId ?? undefined) !== (lb.componentDefId ?? undefined)) continue;
      if (dSq(lb.p1, lb.p2) < 0.25) continue;

      const pairs: Array<{ ea: "p1" | "p2"; eb: "p1" | "p2"; d: number }> = [
        { ea: "p1", eb: "p1", d: dSq(la.p1, lb.p1) },
        { ea: "p1", eb: "p2", d: dSq(la.p1, lb.p2) },
        { ea: "p2", eb: "p1", d: dSq(la.p2, lb.p1) },
        { ea: "p2", eb: "p2", d: dSq(la.p2, lb.p2) },
      ];
      pairs.sort((x, y) => x.d - y.d);
      const best = pairs[0];
      if (best.d > tolSq) continue;

      const kA = `${la.id}:${best.ea}`;
      const kB = `${lb.id}:${best.eb}`;
      if (usedLineEnd.has(kA) || usedLineEnd.has(kB)) continue;

      const pCornerA = best.ea === "p1" ? la.p1 : la.p2;
      const farA = best.ea === "p1" ? la.p2 : la.p1;
      const pCornerB = best.eb === "p1" ? lb.p1 : lb.p2;
      const farB = best.eb === "p1" ? lb.p2 : lb.p1;
      const corner = {
        x: (pCornerA.x + pCornerB.x) * 0.5,
        y: (pCornerA.y + pCornerB.y) * 0.5,
        z: (pCornerA.z + pCornerB.z) * 0.5,
      };
      const u1 = normalizeCadVec(subCadVec(farA, corner));
      const u2 = normalizeCadVec(subCadVec(farB, corner));
      const cosT = dotCadVec(u1, u2);
      if (cosT < -0.998 || cosT > 0.998) continue; // skip collinear straight segments

      usedLineEnd.add(kA);
      usedLineEnd.add(kB);
      matches.push({
        lineA: la,
        endA: best.ea,
        farA,
        lineB: lb,
        endB: best.eb,
        farB,
        corner,
      });
    }
  }
  return matches;
}

/**
 * Counts how many valid corners exist among the selected sketch lines.
 */
export function countConnectedSketchLineCorners(
  doc: CadProjectDoc,
  lineIds: string[]
): number {
  if (lineIds.length < 2) return 0;
  const idSet = new Set(lineIds);
  const lines = doc.sketchLines.filter((l) => !l.hidden && idSet.has(l.id));
  return findSketchCornersAmongLines(lines).length;
}

/**
 * Fillets (Abrunden) or Chamfers (Fasen) one or more corners where selected CadSketchLines meet.
 * Trims both lines cleanly back to the tangent/bevel points, inserts exact analytical CadSketchArc
 * or chamfer CadSketchLine segments, and updates any SketchFace vertices at those corners.
 */
export function bevelConnectedSketchLines(
  doc: CadProjectDoc,
  lineIds: string[],
  mode: "chamfer" | "fillet",
  sizeMm: number
): {
  nextDoc: CadProjectDoc;
  cornerCount: number;
  newSelections: CadSelection[];
} {
  const idSet = new Set(lineIds);
  const targetLines = doc.sketchLines.filter((l) => !l.hidden && idSet.has(l.id));
  const corners = findSketchCornersAmongLines(targetLines);
  if (corners.length === 0) {
    return { nextDoc: doc, cornerCount: 0, newSelections: [] };
  }

  const lineEdits = new Map<string, { newP1?: CadVec3; newP2?: CadVec3 }>();
  const addedLines: CadSketchLine[] = [];
  const addedArcs: CadSketchArc[] = [];
  const faceCornerReplacements: Array<{
    compDefId?: string;
    corner: CadVec3;
    u1: CadVec3;
    u2: CadVec3;
    insertPts: CadVec3[];
  }> = [];

  const stamp = Date.now();
  let seq = 0;

  for (const m of corners) {
    const len1 = Math.hypot(m.farA.x - m.corner.x, m.farA.y - m.corner.y, m.farA.z - m.corner.z);
    const len2 = Math.hypot(m.farB.x - m.corner.x, m.farB.y - m.corner.y, m.farB.z - m.corner.z);
    if (len1 < 0.8 || len2 < 0.8) continue;

    const u1 = normalizeCadVec(subCadVec(m.farA, m.corner));
    const u2 = normalizeCadVec(subCadVec(m.farB, m.corner));
    const cosTheta = Math.max(-0.9995, Math.min(0.9995, dotCadVec(u1, u2)));
    const theta = Math.acos(cosTheta);
    const halfTheta = theta * 0.5;
    const maxTrim = Math.min(len1, len2) * 0.48;

    let tDist: number;
    let effRadius = sizeMm;
    if (mode === "chamfer") {
      tDist = Math.min(sizeMm, maxTrim);
    } else {
      const tanHalf = Math.tan(halfTheta);
      if (tanHalf < 1e-4) continue;
      const idealT = sizeMm / tanHalf;
      tDist = Math.min(idealT, maxTrim);
      effRadius = tDist * tanHalf;
    }
    if (tDist < 0.25 || (mode === "fillet" && effRadius < 0.25)) continue;

    const p1: CadVec3 = {
      x: m.corner.x + u1.x * tDist,
      y: m.corner.y + u1.y * tDist,
      z: m.corner.z + u1.z * tDist,
    };
    const p2: CadVec3 = {
      x: m.corner.x + u2.x * tDist,
      y: m.corner.y + u2.y * tDist,
      z: m.corner.z + u2.z * tDist,
    };

    const editA = lineEdits.get(m.lineA.id) ?? {};
    if (m.endA === "p1") editA.newP1 = p1;
    else editA.newP2 = p1;
    lineEdits.set(m.lineA.id, editA);

    const editB = lineEdits.get(m.lineB.id) ?? {};
    if (m.endB === "p1") editB.newP1 = p2;
    else editB.newP2 = p2;
    lineEdits.set(m.lineB.id, editB);

    seq++;
    const layerId = m.lineA.layerId ?? m.lineB.layerId;
    const compDefId = m.lineA.componentDefId;

    if (mode === "chamfer") {
      addedLines.push({
        id: `line-ch-${stamp}-${seq}`,
        kind: "line",
        name: `Fase ${tDist.toFixed(1)} mm`,
        camKind: "kontur",
        p1,
        p2,
        ...(compDefId ? { componentDefId: compDefId } : {}),
        ...(layerId ? { layerId } : {}),
      });
      faceCornerReplacements.push({
        compDefId,
        corner: m.corner,
        u1,
        u2,
        insertPts: [p1, p2],
      });
    } else {
      const sinHalf = Math.sin(halfTheta);
      if (sinHalf < 1e-4) continue;
      const bisec = normalizeCadVec(addCadVec(u1, u2));
      const distVC = effRadius / sinHalf;
      const center: CadVec3 = {
        x: m.corner.x + bisec.x * distVC,
        y: m.corner.y + bisec.y * distVC,
        z: m.corner.z + bisec.z * distVC,
      };
      const rawCross = crossCadVec(u1, u2);
      const normal =
        Math.hypot(rawCross.x, rawCross.y, rawCross.z) > 1e-5
          ? normalizeCadVec(rawCross)
          : { x: 0, y: 0, z: 1 };
      const { u, v } = cadOrthonormalBasis(normal);
      const r1 = subCadVec(p1, center);
      const r2 = subCadVec(p2, center);
      const a1 = Math.atan2(dotCadVec(r1, v), dotCadVec(r1, u));
      const a2 = Math.atan2(dotCadVec(r2, v), dotCadVec(r2, u));
      let delta = a2 - a1;
      while (delta <= -Math.PI) delta += Math.PI * 2;
      while (delta > Math.PI) delta -= Math.PI * 2;
      const endAngleRad = a1 + delta;
      const midAng = a1 + delta * 0.5;
      const midPoint: CadVec3 = {
        x: center.x + (u.x * Math.cos(midAng) + v.x * Math.sin(midAng)) * effRadius,
        y: center.y + (u.y * Math.cos(midAng) + v.y * Math.sin(midAng)) * effRadius,
        z: center.z + (u.z * Math.cos(midAng) + v.z * Math.sin(midAng)) * effRadius,
      };
      addedArcs.push({
        id: `arc-fil-${stamp}-${seq}`,
        kind: "arc",
        name: `Rundung R${effRadius.toFixed(1)}`,
        camKind: "bogen",
        center,
        normal,
        radiusMm: effRadius,
        startAngleRad: a1,
        endAngleRad,
        p1,
        p2,
        midPoint,
        ...(compDefId ? { componentDefId: compDefId } : {}),
        ...(layerId ? { layerId } : {}),
      });

      const faceArcPts: CadVec3[] = [];
      const steps = 12;
      for (let k = 0; k <= steps; k++) {
        const ang = a1 + (delta * k) / steps;
        faceArcPts.push({
          x: center.x + (u.x * Math.cos(ang) + v.x * Math.sin(ang)) * effRadius,
          y: center.y + (u.y * Math.cos(ang) + v.y * Math.sin(ang)) * effRadius,
          z: center.z + (u.z * Math.cos(ang) + v.z * Math.sin(ang)) * effRadius,
        });
      }
      faceCornerReplacements.push({
        compDefId,
        corner: m.corner,
        u1,
        u2,
        insertPts: faceArcPts,
      });
    }
  }

  if (addedLines.length === 0 && addedArcs.length === 0) {
    return { nextDoc: doc, cornerCount: 0, newSelections: [] };
  }

  const nextLines = doc.sketchLines
    .map((l) => {
      const ed = lineEdits.get(l.id);
      if (!ed) return l;
      return {
        ...l,
        p1: ed.newP1 ?? l.p1,
        p2: ed.newP2 ?? l.p2,
      };
    })
    .filter((l) => {
      if (!lineEdits.has(l.id)) return true;
      return Math.hypot(l.p2.x - l.p1.x, l.p2.y - l.p1.y, l.p2.z - l.p1.z) >= 0.25;
    });

  // Update any SketchFaces whose boundary corners coincide with trimmed line corners
  const nextFaces = doc.sketchFaces.map((f) => {
    const reps = faceCornerReplacements.filter(
      (r) => (r.compDefId ?? undefined) === (f.componentDefId ?? undefined)
    );
    if (reps.length === 0 || f.boundaryPoints.length < 3) return f;
    let changed = false;
    const outPts: CadVec3[] = [];
    const pts = f.boundaryPoints;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const pt = pts[i];
      const rep = reps.find(
        (r) => Math.hypot(pt.x - r.corner.x, pt.y - r.corner.y, pt.z - r.corner.z) <= 1.8
      );
      if (!rep) {
        outPts.push(pt);
        continue;
      }
      const prevPt = pts[(i - 1 + n) % n];
      const nextPt = pts[(i + 1) % n];
      const dPrev = normalizeCadVec(subCadVec(prevPt, pt));
      const dNext = normalizeCadVec(subCadVec(nextPt, pt));
      const forwardOrder = dotCadVec(dPrev, rep.u1) > dotCadVec(dPrev, rep.u2);
      const revOrder = dotCadVec(dNext, rep.u1) > dotCadVec(dNext, rep.u2);
      if (forwardOrder && !revOrder) {
        outPts.push(...rep.insertPts);
        changed = true;
      } else if (revOrder && !forwardOrder) {
        outPts.push(...[...rep.insertPts].reverse());
        changed = true;
      } else {
        outPts.push(pt);
      }
    }
    return changed ? { ...f, boundaryPoints: deduplicatePolyPts(outPts) } : f;
  });

  const nextDoc: CadProjectDoc = {
    ...doc,
    sketchLines: [...nextLines, ...addedLines],
    sketchArcs: [...doc.sketchArcs, ...addedArcs],
    sketchFaces: nextFaces,
  };

  const survivingLineIds = new Set(nextLines.map((l) => l.id));
  const newSelections: CadSelection[] = [
    ...lineIds
      .filter((id) => survivingLineIds.has(id))
      .map((id): CadSelection => ({ type: "sketch_line", id })),
    ...addedLines.map((l): CadSelection => ({ type: "sketch_line", id: l.id })),
    ...addedArcs.map((a): CadSelection => ({ type: "sketch_arc", id: a.id })),
  ];

  return {
    nextDoc,
    cornerCount: addedLines.length + addedArcs.length,
    newSelections,
  };
}

