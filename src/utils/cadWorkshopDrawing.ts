import {
  CAD_MATERIALS,
  CAD_SURFACE_FINISHES,
  CadComponentAxes,
  CadComponentDef,
  CadComponentInstance,
  CadProjectDoc,
  CadSolid,
  CadSolidBRep,
  CadSolidBox,
  CadSolidCylinder,
  CadTapeDimension,
  CadVec3,
  IDENTITY_COMPONENT_AXES,
  compDirToWorld,
  compLocalToWorld,
  compWorldToLocal,
  formatMmLabel,
  generateCutlistReport,
  getSolidLocalBounds,
  normalizeComponentAxes,
} from "./cadModel";
import {
  extrudedShapeToBRepFallback,
  shouldRenderBRepEdge,
} from "./cadGeometryOps";

export type WorkshopDrawingTarget =
  | { kind: "component"; defId: string; instanceId?: string }
  | { kind: "loose_solid"; solidId: string };

export type WorkshopEntryFace =
  | "Oberseite"
  | "Unterseite"
  | "Durchgang"
  | "Stirnseite L"
  | "Stirnseite R"
  | "Kante U"
  | "Kante O"
  | "Schräg";

export interface WorkshopFeatureSpec {
  id: string;
  code: string; // e.g. B1, B2, F1
  kind: "bore" | "blind_bore" | "countersink_bore" | "slot" | "pocket";
  kindLabel: string;
  uMm: number; // center along Length U (from 0)
  vMm: number; // center along Width V (from 0)
  wMm: number; // center along Thickness W (from 0)
  uSizeMm: number;
  vSizeMm: number;
  wSizeMm: number;
  diameterMm?: number;
  depthMm: number;
  isThrough: boolean;
  countersinkDiaMm?: number;
  countersinkDepthMm?: number;
  countersinkAngleDeg?: number;
  axisUVW: CadVec3; // direction in UVW (normalized)
  entryFace: WorkshopEntryFace;
  summary: string;
  rawSolidIds: string[];
  uMinMm?: number;
  uMaxMm?: number;
  vMinMm?: number;
  vMaxMm?: number;
  wMinMm?: number;
  wMaxMm?: number;
}

export interface WorkshopProjectedEdge {
  a: CadVec3; // in UVW mm
  b: CadVec3; // in UVW mm
  n0UVW?: CadVec3;
  n1UVW?: CadVec3;
  isCrease?: boolean;
  isTangent?: boolean;
}

export interface WorkshopProjectedPolygon {
  pts: CadVec3[]; // in UVW mm
  normal: CadVec3; // in UVW
  faceId?: string;
  surfaceGroupId?: string;
  surfaceKind?: string;
}

export interface WorkshopBevelCutSpec {
  code: string; // e.g. S1, S2
  plane: "UV" | "UW" | "VW";
  sideLabel: string;
  angleDeg: number; // interior angle between cut edge and longitudinal board edge
  cutTiltDeg: number; // saw angle relative to 90° crosscut (0° = square)
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
  wMin: number;
  wMax: number;
  uAtMinCross?: number; // exact plane intersection at V=0 (UV) or W=0 (UW)
  uAtMaxCross?: number; // exact plane intersection at V=widthMm (UV) or W=thicknessMm (UW)
  pStartUVW: CadVec3;
  pEndUVW: CadVec3;
  summary: string;
}

export interface ComponentWorkshopSpec {
  targetKey: string;
  title: string;
  subtitle: string;
  quantity: number;
  materialLabel: string;
  surfaceFinishLabel: string;
  grainLabel: string;
  lengthMm: number; // U
  widthMm: number; // V
  thicknessMm: number; // W
  roughLengthMm: number;
  roughWidthMm: number;
  roughThicknessMm: number;
  uAxisIdx: 0 | 1 | 2;
  vAxisIdx: 0 | 1 | 2;
  wAxisIdx: 0 | 1 | 2;
  localMinUVW: [number, number, number];
  localOrigin: CadVec3;
  uVecLocal: CadVec3;
  vVecLocal: CadVec3;
  wVecLocal: CadVec3;
  polygonsUVW: WorkshopProjectedPolygon[];
  edgesUVW: WorkshopProjectedEdge[];
  features: WorkshopFeatureSpec[];
  bevelCuts: WorkshopBevelCutSpec[];
  filletRadiiMm: number[];
}

function axisVecFromIndex(idx: 0 | 1 | 2): CadVec3 {
  if (idx === 0) return { x: 1, y: 0, z: 0 };
  if (idx === 1) return { x: 0, y: 1, z: 0 };
  return { x: 0, y: 0, z: 1 };
}

function getCoord(v: CadVec3, idx: 0 | 1 | 2): number {
  return idx === 0 ? v.x : idx === 1 ? v.y : v.z;
}

function isHardwareSolid(s: CadSolid): boolean {
  return s.id.startsWith("hw-") || s.name.startsWith("Beschlag:");
}

function resolveTargetSolids(
  doc: CadProjectDoc,
  target: WorkshopDrawingTarget
): {
  targetKey: string;
  title: string;
  subtitle: string;
  def?: CadComponentDef;
  inst?: CadComponentInstance;
  quantity: number;
  primarySolids: CadSolid[];
  holeSolids: CadSolid[];
  materialLabel: string;
  surfaceFinishLabel: string;
  grainLabel: string;
  oversizeL: number;
  oversizeW: number;
  oversizeD: number;
} | null {
  const cutlist = generateCutlistReport(doc);

  if (target.kind === "component") {
    const def = doc.componentDefs.find((d) => d.id === target.defId);
    if (!def) return null;
    const insts = doc.componentInstances.filter(
      (i) => !i.hidden && i.definitionId === def.id
    );
    const inst =
      (target.instanceId
        ? insts.find((i) => i.id === target.instanceId)
        : undefined) ?? insts[0];
    const allSolids = doc.solids.filter(
      (s) => !s.hidden && s.componentDefId === def.id && !isHardwareSolid(s)
    );
    const holeSolids = allSolids.filter((s) => Boolean(s.isHole));
    let primarySolids = allSolids.filter(
      (s) => !s.isHole && s.includeInCutlist !== false
    );
    if (primarySolids.length === 0) {
      primarySolids = allSolids.filter((s) => !s.isHole);
    }
    if (primarySolids.length === 0) return null;

    const cutRow = cutlist.rows.find(
      (r) =>
        r.definitionId === def.id ||
        r.definitionId.split(",").includes(def.id)
    );
    const matDef = CAD_MATERIALS[def.materialId];
    const finishDef = CAD_SURFACE_FINISHES[def.surfaceFinish];
    const grainLabel =
      def.grainAxis === "auto"
        ? "Längsrichtung (Auto)"
        : def.grainAxis === "none"
        ? "Ohne"
        : `Achse ${def.grainAxis}`;

    return {
      targetKey: def.id,
      title: def.definitionName,
      subtitle: def.isGroup ? "Gruppe" : "Komponente",
      def,
      inst,
      quantity: cutRow?.quantity ?? Math.max(1, insts.length),
      primarySolids,
      holeSolids,
      materialLabel: matDef?.label ?? def.materialId,
      surfaceFinishLabel: finishDef?.label ?? def.surfaceFinish,
      grainLabel,
      oversizeL: def.oversizeLengthMm ?? 0,
      oversizeW: def.oversizeWidthMm ?? 0,
      oversizeD: def.oversizeThicknessMm ?? 0,
    };
  } else {
    const solid = doc.solids.find(
      (s) => !s.hidden && s.id === target.solidId && !s.isHole
    );
    if (!solid) return null;
    // Collect any loose holes overlapping its bounding box
    const sb = getSolidLocalBounds(solid);
    const holeSolids = doc.solids.filter((h) => {
      if (h.hidden || !h.isHole || h.componentDefId) return false;
      const hb = getSolidLocalBounds(h);
      return (
        hb.maxX >= sb.minX - 2 &&
        hb.minX <= sb.maxX + 2 &&
        hb.maxY >= sb.minY - 2 &&
        hb.minY <= sb.maxY + 2 &&
        hb.maxZ >= sb.minZ - 2 &&
        hb.minZ <= sb.maxZ + 2
      );
    });
    const matDef = CAD_MATERIALS[solid.materialId];
    const finishDef = CAD_SURFACE_FINISHES[solid.surfaceFinish];
    return {
      targetKey: solid.id,
      title: solid.name,
      subtitle: "Einzelteil (Lose)",
      quantity: 1,
      primarySolids: [solid],
      holeSolids,
      materialLabel: matDef?.label ?? solid.materialId,
      surfaceFinishLabel: finishDef?.label ?? solid.surfaceFinish,
      grainLabel:
        solid.kind !== "cylinder" &&
        solid.grainAxis &&
        solid.grainAxis !== "auto"
          ? `Achse ${solid.grainAxis}`
          : "Längsrichtung (Auto)",
      oversizeL: 0,
      oversizeW: 0,
      oversizeD: 0,
    };
  }
}

function isFilletFaceMeta(f: {
  id?: string;
  surfaceGroupId?: string;
  surfaceKind?: string;
}): boolean {
  if (
    f.surfaceKind === "fillet_cylindrical" ||
    f.surfaceKind === "fillet_spherical" ||
    f.surfaceKind === "cylindrical"
  ) {
    return true;
  }
  if (
    f.surfaceGroupId &&
    f.surfaceGroupId !== "sculpted-top" &&
    f.surfaceGroupId !== "sculpted-bot"
  ) {
    return true;
  }
  if (
    f.id &&
    (f.id.startsWith("f-fillet-") ||
      f.id.startsWith("f-corner-fillet-") ||
      f.id.startsWith("f-corner-poly-"))
  ) {
    return true;
  }
  return false;
}

function isSilhouetteAxis(n0Comp: number, n1Comp: number): boolean {
  const EPS = 1e-4;
  return (
    (n0Comp > EPS && n1Comp <= EPS) ||
    (n1Comp > EPS && n0Comp <= EPS) ||
    (n0Comp < -EPS && n1Comp >= -EPS) ||
    (n1Comp < -EPS && n0Comp >= -EPS)
  );
}

function solidToPolygonsAndEdgesLocal(s: CadSolid): {
  polys: {
    pts: CadVec3[];
    normal: CadVec3;
    faceId?: string;
    surfaceGroupId?: string;
    surfaceKind?: string;
  }[];
  edges: {
    a: CadVec3;
    b: CadVec3;
    n0?: CadVec3;
    n1?: CadVec3;
    isCrease: boolean;
    isTangent: boolean;
  }[];
  filletRadiiMm: number[];
} {
  if (s.kind === "box") {
    const b: CadSolidBox = s;
    const x0 = b.origin.x;
    const y0 = b.origin.y;
    const z0 = b.origin.z;
    const x1 = x0 + b.sizeX;
    const y1 = y0 + b.sizeY;
    const z1 = z0 + b.sizeZ;
    const v: CadVec3[] = [
      { x: x0, y: y0, z: z0 },
      { x: x1, y: y0, z: z0 },
      { x: x1, y: y1, z: z0 },
      { x: x0, y: y1, z: z0 },
      { x: x0, y: y0, z: z1 },
      { x: x1, y: y0, z: z1 },
      { x: x1, y: y1, z: z1 },
      { x: x0, y: y1, z: z1 },
    ];
    const faceIdx: Array<{ idx: number[]; n: CadVec3 }> = [
      { idx: [0, 3, 2, 1], n: { x: 0, y: 0, z: -1 } },
      { idx: [4, 5, 6, 7], n: { x: 0, y: 0, z: 1 } },
      { idx: [0, 1, 5, 4], n: { x: 0, y: -1, z: 0 } },
      { idx: [2, 3, 7, 6], n: { x: 0, y: 1, z: 0 } },
      { idx: [0, 4, 7, 3], n: { x: -1, y: 0, z: 0 } },
      { idx: [1, 2, 6, 5], n: { x: 1, y: 0, z: 0 } },
    ];
    const edgePairs = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    return {
      polys: faceIdx.map((f) => ({ pts: f.idx.map((i) => v[i]), normal: f.n })),
      edges: edgePairs.map(([i, j]) => ({
        a: v[i],
        b: v[j],
        isCrease: true,
        isTangent: false,
      })),
      filletRadiiMm: [],
    };
  }

  if (s.kind === "brep") {
    const br: CadSolidBRep = s;
    const polys = br.faces.map((f) => ({
      pts: f.vertexIndices.map((idx) => br.vertices[idx]).filter(Boolean),
      normal: f.normal,
      faceId: f.id,
      surfaceGroupId: f.surfaceGroupId,
      surfaceKind: f.surfaceKind,
    }));

    const filletRadiiSet = new Set<number>();
    if (br.arcCurves && br.arcCurves.length > 0) {
      for (const ac of br.arcCurves) {
        if (ac.radiusMm > 0.4) {
          filletRadiiSet.add(Math.round(ac.radiusMm * 2) / 2);
        }
      }
    }

    const edgeMap = new Map<
      string,
      { va: number; vb: number; faces: typeof br.faces }
    >();
    for (const f of br.faces) {
      const len = f.vertexIndices.length;
      for (let i = 0; i < len; i++) {
        const a = f.vertexIndices[i];
        const b = f.vertexIndices[(i + 1) % len];
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        const cur = edgeMap.get(key) ?? { va: a, vb: b, faces: [] };
        cur.faces.push(f);
        edgeMap.set(key, cur);
      }
    }
    const edges: {
      a: CadVec3;
      b: CadVec3;
      n0?: CadVec3;
      n1?: CadVec3;
      isCrease: boolean;
      isTangent: boolean;
    }[] = [];
    for (const e of edgeMap.values()) {
      const pa = br.vertices[e.va];
      const pb = br.vertices[e.vb];
      if (!pa || !pb) continue;

      let isCrease = e.faces.length < 2;
      let isTangent = false;
      const n0 = e.faces[0]?.normal;
      const n1 = e.faces[1]?.normal;

      if (e.faces.length >= 2) {
        const f0 = e.faces[0];
        const f1 = e.faces[1];
        isCrease = shouldRenderBRepEdge(f0, f1);

        // Estimate fillet radius from adjacent cylindrical fillet strip chord
        const isCylFace0 =
          (f0.surfaceKind === "fillet_cylindrical" ||
            f0.surfaceKind === "cylindrical" ||
            f0.id.startsWith("f-fillet-")) &&
          f0.surfaceKind !== "fillet_spherical" &&
          !f0.id.includes("corner");
        const isCylFace1 =
          (f1.surfaceKind === "fillet_cylindrical" ||
            f1.surfaceKind === "cylindrical" ||
            f1.id.startsWith("f-fillet-")) &&
          f1.surfaceKind !== "fillet_spherical" &&
          !f1.id.includes("corner");
        if (
          !isCrease &&
          isCylFace0 &&
          isCylFace1 &&
          f0.surfaceGroupId &&
          f0.surfaceGroupId === f1.surfaceGroupId
        ) {
          const l0 = Math.hypot(f0.normal.x, f0.normal.y, f0.normal.z) || 1;
          const l1 = Math.hypot(f1.normal.x, f1.normal.y, f1.normal.z) || 1;
          const nx0 = f0.normal.x / l0;
          const ny0 = f0.normal.y / l0;
          const nz0 = f0.normal.z / l0;
          const nx1 = f1.normal.x / l1;
          const ny1 = f1.normal.y / l1;
          const nz1 = f1.normal.z / l1;
          const dot = Math.max(-1, Math.min(1, nx0 * nx1 + ny0 * ny1 + nz0 * nz1));
          const dTheta = Math.acos(dot);
          if (dTheta > 0.08 && dTheta < 1.1) {
            const ex = pb.x - pa.x;
            const ey = pb.y - pa.y;
            const ez = pb.z - pa.z;
            const eLen = Math.hypot(ex, ey, ez) || 1;
            const tx = ex / eLen;
            const ty = ey / eLen;
            const tz = ez / eLen;
            // Shared axial seam must run along cross(n0, n1)
            const ax = ny0 * nz1 - nz0 * ny1;
            const ay = nz0 * nx1 - nx0 * nz1;
            const az = nx0 * ny1 - ny0 * nx1;
            const aLen = Math.hypot(ax, ay, az) || 1;
            const axisAlign = Math.abs((ax * tx + ay * ty + az * tz) / aLen);
            if (axisAlign >= 0.92) {
              // In-plane perpendicular to edge
              const px = ny0 * tz - nz0 * ty;
              const py = nz0 * tx - nx0 * tz;
              const pz = nx0 * ty - ny0 * tx;
              let minP = Infinity;
              let maxP = -Infinity;
              for (const vi of f0.vertexIndices) {
                const vt = br.vertices[vi];
                if (!vt) continue;
                const val = vt.x * px + vt.y * py + vt.z * pz;
                if (val < minP) minP = val;
                if (val > maxP) maxP = val;
              }
              const stripW = maxP - minP;
              if (stripW > 0.15) {
                const rEst = (stripW * 0.5) / Math.sin(dTheta * 0.5);
                if (rEst >= 0.4 && rEst <= 200) {
                  filletRadiiSet.add(Math.round(rEst * 2) / 2);
                }
              }
            }
          }
        }

        if (!isCrease) {
          const fil0 = isFilletFaceMeta(f0);
          const fil1 = isFilletFaceMeta(f1);
          // Planar-to-fillet boundary edge can be shown as subtle thin tangent line
          if (fil0 !== fil1) {
            isTangent = true;
          }
        }
      }

      const mayBeSil =
        n0 !== undefined &&
        n1 !== undefined &&
        (isSilhouetteAxis(n0.x, n1.x) ||
          isSilhouetteAxis(n0.y, n1.y) ||
          isSilhouetteAxis(n0.z, n1.z));

      if (isCrease || isTangent || mayBeSil) {
        edges.push({ a: pa, b: pb, n0, n1, isCrease, isTangent });
      }
    }
    return {
      polys,
      edges,
      filletRadiiMm: Array.from(filletRadiiSet).sort((a, b) => a - b),
    };
  }

  if (s.kind === "extruded_shape") {
    const converted = extrudedShapeToBRepFallback(s);
    if (converted) {
      return solidToPolygonsAndEdgesLocal(converted);
    }
  }

  // Fallback for cylinder/extruded_shape primary solid -> bounding box
  const b = getSolidLocalBounds(s);
  const boxProxy: CadSolidBox = {
    id: s.id,
    kind: "box",
    name: s.name,
    camKind: s.camKind,
    origin: { x: b.minX, y: b.minY, z: b.minZ },
    sizeX: Math.max(0.1, b.maxX - b.minX),
    sizeY: Math.max(0.1, b.maxY - b.minY),
    sizeZ: Math.max(0.1, b.maxZ - b.minZ),
    materialId: s.materialId,
    surfaceFinish: s.surfaceFinish,
  };
  return solidToPolygonsAndEdgesLocal(boxProxy);
}

function classifyEntryFace(
  centerUVW: CadVec3,
  axisUVW: CadVec3,
  minUVW: CadVec3,
  maxUVW: CadVec3,
  L: number,
  W: number,
  D: number,
  isThrough: boolean
): WorkshopEntryFace {
  const aw = Math.abs(axisUVW.z);
  const au = Math.abs(axisUVW.x);
  const av = Math.abs(axisUVW.y);
  if (aw >= 0.7) {
    if (isThrough || (minUVW.z <= 0.6 && maxUVW.z >= D - 0.6)) {
      return "Durchgang";
    }
    const distTop = Math.abs(maxUVW.z - D);
    const distBot = Math.abs(minUVW.z - 0);
    return distTop <= distBot ? "Oberseite" : "Unterseite";
  }
  if (au >= 0.7) {
    return Math.abs(minUVW.x) <= Math.abs(maxUVW.x - L)
      ? "Stirnseite L"
      : "Stirnseite R";
  }
  if (av >= 0.7) {
    return Math.abs(minUVW.y) <= Math.abs(maxUVW.y - W)
      ? "Kante U"
      : "Kante O";
  }
  void centerUVW;
  return "Schräg";
}

function analyzeCylinderHoleBRep(
  brep: CadSolidBRep,
  toUVW: (v: CadVec3) => CadVec3,
  dirToUVW: (v: CadVec3) => CadVec3
): {
  isCountersinkCone: boolean;
  isCylWall: boolean;
  centerUVW: CadVec3;
  axisUVW: CadVec3;
  diameterMm: number;
  depthMm: number;
  minUVW: CadVec3;
  maxUVW: CadVec3;
} | null {
  const hasCone = brep.faces.some((f) => f.surfaceGroupId === "countersink-cone");
  const hasCylWall = brep.faces.some((f) => f.surfaceGroupId === "cyl-wall");
  if (!hasCone && !hasCylWall && brep.camKind !== "bohrung" && brep.camKind !== "sackloch") {
    return null;
  }

  let minU = Infinity, minV = Infinity, minW = Infinity;
  let maxU = -Infinity, maxV = -Infinity, maxW = -Infinity;
  for (const vt of brep.vertices) {
    const p = toUVW(vt);
    if (p.x < minU) minU = p.x;
    if (p.y < minV) minV = p.y;
    if (p.z < minW) minW = p.z;
    if (p.x > maxU) maxU = p.x;
    if (p.y > maxV) maxV = p.y;
    if (p.z > maxW) maxW = p.z;
  }

  // Axis from cap faces if present, else infer from vertex spans (two equal radial spans)
  let axisUVW: CadVec3 | null = null;
  for (const f of brep.faces) {
    if (
      f.surfaceGroupId === "cyl-top" ||
      f.surfaceGroupId === "cyl-bottom" ||
      f.surfaceGroupId === "cone-top" ||
      f.surfaceGroupId === "cone-bottom"
    ) {
      const n = dirToUVW(f.normal);
      const len = Math.hypot(n.x, n.y, n.z);
      if (len > 1e-4) {
        axisUVW = { x: n.x / len, y: n.y / len, z: n.z / len };
        break;
      }
    }
  }

  const spanU = maxU - minU;
  const spanV = maxV - minV;
  const spanW = maxW - minW;
  if (!axisUVW) {
    const diffUV = Math.abs(spanU - spanV);
    const diffUW = Math.abs(spanU - spanW);
    const diffVW = Math.abs(spanV - spanW);
    if (diffUV <= diffUW && diffUV <= diffVW) axisUVW = { x: 0, y: 0, z: 1 };
    else if (diffUW <= diffUV && diffUW <= diffVW) axisUVW = { x: 0, y: 1, z: 0 };
    else axisUVW = { x: 1, y: 0, z: 0 };
  }

  const aw = Math.abs(axisUVW.z);
  const av = Math.abs(axisUVW.y);
  const diameterMm =
    aw >= 0.7
      ? (spanU + spanV) * 0.5
      : av >= 0.7
      ? (spanU + spanW) * 0.5
      : (spanV + spanW) * 0.5;
  const depthMm =
    aw >= 0.7 ? spanW : av >= 0.7 ? spanV : spanU;

  return {
    isCountersinkCone: hasCone,
    isCylWall: hasCylWall,
    centerUVW: {
      x: (minU + maxU) * 0.5,
      y: (minV + maxV) * 0.5,
      z: (minW + maxW) * 0.5,
    },
    axisUVW,
    diameterMm,
    depthMm,
    minUVW: { x: minU, y: minV, z: minW },
    maxUVW: { x: maxU, y: maxV, z: maxW },
  };
}

export function extractComponentWorkshopSpec(
  doc: CadProjectDoc,
  target: WorkshopDrawingTarget
): ComponentWorkshopSpec | null {
  const resolved = resolveTargetSolids(doc, target);
  if (!resolved) return null;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const s of resolved.primarySolids) {
    const b = getSolidLocalBounds(s);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }

  const spans: Array<{ idx: 0 | 1 | 2; len: number }> = [
    { idx: 0, len: Math.max(0.1, maxX - minX) },
    { idx: 1, len: Math.max(0.1, maxY - minY) },
    { idx: 2, len: Math.max(0.1, maxZ - minZ) },
  ];
  spans.sort((a, b) => b.len - a.len);

  const uAxisIdx = spans[0].idx;
  const vAxisIdx = spans[1].idx;
  const wAxisIdx = spans[2].idx;

  const mins = [minX, minY, minZ];
  const minU0 = mins[uAxisIdx];
  const minV0 = mins[vAxisIdx];
  const minW0 = mins[wAxisIdx];

  const lengthMm = spans[0].len;
  const widthMm = spans[1].len;
  const thicknessMm = spans[2].len;

  const toUVW = (p: CadVec3): CadVec3 => ({
    x: getCoord(p, uAxisIdx) - minU0,
    y: getCoord(p, vAxisIdx) - minV0,
    z: getCoord(p, wAxisIdx) - minW0,
  });

  const dirToUVW = (n: CadVec3): CadVec3 => ({
    x: getCoord(n, uAxisIdx),
    y: getCoord(n, vAxisIdx),
    z: getCoord(n, wAxisIdx),
  });

  const polygonsUVW: WorkshopProjectedPolygon[] = [];
  const edgesUVW: WorkshopProjectedEdge[] = [];
  const filletRadiiSet = new Set<number>();

  for (const s of resolved.primarySolids) {
    const { polys, edges, filletRadiiMm } = solidToPolygonsAndEdgesLocal(s);
    for (const r of filletRadiiMm) filletRadiiSet.add(r);
    for (const p of polys) {
      polygonsUVW.push({
        pts: p.pts.map(toUVW),
        normal: dirToUVW(p.normal),
        faceId: p.faceId,
        surfaceGroupId: p.surfaceGroupId,
        surfaceKind: p.surfaceKind,
      });
    }
    for (const e of edges) {
      edgesUVW.push({
        a: toUVW(e.a),
        b: toUVW(e.b),
        n0UVW: e.n0 ? dirToUVW(e.n0) : undefined,
        n1UVW: e.n1 ? dirToUVW(e.n1) : undefined,
        isCrease: e.isCrease,
        isTangent: e.isTangent,
      });
    }
  }

  interface RawFeatureCandidate {
    solidId: string;
    isCone: boolean;
    isThrough: boolean;
    kind: WorkshopFeatureSpec["kind"];
    centerUVW: CadVec3;
    axisUVW: CadVec3;
    minUVW: CadVec3;
    maxUVW: CadVec3;
    diameterMm?: number;
    depthMm: number;
    uSizeMm: number;
    vSizeMm: number;
    wSizeMm: number;
    entryFace: WorkshopEntryFace;
    name: string;
    camKind: string;
  }

  const rawCandidates: RawFeatureCandidate[] = [];

  for (const hs of resolved.holeSolids) {
    if (hs.kind === "cylinder") {
      const cy: CadSolidCylinder = hs;
      const nUVW = dirToUVW(cy.normal);
      const nLen = Math.hypot(nUVW.x, nUVW.y, nUVW.z) || 1;
      const axisUVW = { x: nUVW.x / nLen, y: nUVW.y / nLen, z: nUVW.z / nLen };
      const pStart = toUVW(cy.center);
      const pEnd = {
        x: pStart.x + axisUVW.x * cy.heightMm,
        y: pStart.y + axisUVW.y * cy.heightMm,
        z: pStart.z + axisUVW.z * cy.heightMm,
      };
      const centerUVW = {
        x: (pStart.x + pEnd.x) * 0.5,
        y: (pStart.y + pEnd.y) * 0.5,
        z: (pStart.z + pEnd.z) * 0.5,
      };
      const r = cy.radiusMm;
      const minUVW = {
        x: Math.min(pStart.x, pEnd.x) - r * (1 - Math.abs(axisUVW.x)),
        y: Math.min(pStart.y, pEnd.y) - r * (1 - Math.abs(axisUVW.y)),
        z: Math.min(pStart.z, pEnd.z) - r * (1 - Math.abs(axisUVW.z)),
      };
      const maxUVW = {
        x: Math.max(pStart.x, pEnd.x) + r * (1 - Math.abs(axisUVW.x)),
        y: Math.max(pStart.y, pEnd.y) + r * (1 - Math.abs(axisUVW.y)),
        z: Math.max(pStart.z, pEnd.z) + r * (1 - Math.abs(axisUVW.z)),
      };

      const clippedDepth =
        Math.abs(axisUVW.z) >= 0.7
          ? Math.min(thicknessMm, Math.max(0, Math.min(maxUVW.z, thicknessMm) - Math.max(minUVW.z, 0)))
          : Math.abs(axisUVW.x) >= 0.7
          ? Math.min(lengthMm, Math.max(0, Math.min(maxUVW.x, lengthMm) - Math.max(minUVW.x, 0)))
          : Math.min(widthMm, Math.max(0, Math.min(maxUVW.y, widthMm) - Math.max(minUVW.y, 0)));

      const effectiveDepth = Math.max(0.5, clippedDepth > 0.2 ? clippedDepth : cy.heightMm);
      const isThrough =
        cy.isThrough ||
        (Math.abs(axisUVW.z) >= 0.7 && minUVW.z <= 0.6 && maxUVW.z >= thicknessMm - 0.6) ||
        (Math.abs(axisUVW.y) >= 0.7 && minUVW.y <= 0.6 && maxUVW.y >= widthMm - 0.6) ||
        (Math.abs(axisUVW.x) >= 0.7 && minUVW.x <= 0.6 && maxUVW.x >= lengthMm - 0.6);

      const entryFace = classifyEntryFace(
        centerUVW,
        axisUVW,
        minUVW,
        maxUVW,
        lengthMm,
        widthMm,
        thicknessMm,
        isThrough
      );

      rawCandidates.push({
        solidId: cy.id,
        isCone: false,
        isThrough,
        kind: isThrough ? "bore" : "blind_bore",
        centerUVW,
        axisUVW,
        minUVW,
        maxUVW,
        diameterMm: r * 2,
        depthMm: effectiveDepth,
        uSizeMm: maxUVW.x - minUVW.x,
        vSizeMm: maxUVW.y - minUVW.y,
        wSizeMm: maxUVW.z - minUVW.z,
        entryFace,
        name: cy.name,
        camKind: cy.camKind,
      });
    } else if (hs.kind === "brep") {
      const analyzed = analyzeCylinderHoleBRep(hs, toUVW, dirToUVW);
      if (analyzed) {
        const clippedBrepDepth =
          Math.abs(analyzed.axisUVW.z) >= 0.7
            ? Math.max(0, Math.min(analyzed.maxUVW.z, thicknessMm) - Math.max(analyzed.minUVW.z, 0))
            : Math.abs(analyzed.axisUVW.y) >= 0.7
            ? Math.max(0, Math.min(analyzed.maxUVW.y, widthMm) - Math.max(analyzed.minUVW.y, 0))
            : Math.max(0, Math.min(analyzed.maxUVW.x, lengthMm) - Math.max(analyzed.minUVW.x, 0));
        const effectiveBrepDepth = Math.max(
          0.5,
          clippedBrepDepth > 0.2 ? clippedBrepDepth : analyzed.depthMm
        );
        const isThrough =
          !analyzed.isCountersinkCone &&
          ((Math.abs(analyzed.axisUVW.z) >= 0.7 &&
            analyzed.minUVW.z <= 0.6 &&
            analyzed.maxUVW.z >= thicknessMm - 0.6) ||
            (Math.abs(analyzed.axisUVW.y) >= 0.7 &&
              analyzed.minUVW.y <= 0.6 &&
              analyzed.maxUVW.y >= widthMm - 0.6) ||
            (Math.abs(analyzed.axisUVW.x) >= 0.7 &&
              analyzed.minUVW.x <= 0.6 &&
              analyzed.maxUVW.x >= lengthMm - 0.6));
        const entryFace = classifyEntryFace(
          analyzed.centerUVW,
          analyzed.axisUVW,
          analyzed.minUVW,
          analyzed.maxUVW,
          lengthMm,
          widthMm,
          thicknessMm,
          isThrough
        );
        rawCandidates.push({
          solidId: hs.id,
          isCone: analyzed.isCountersinkCone,
          isThrough,
          kind: analyzed.isCountersinkCone
            ? "countersink_bore"
            : isThrough
            ? "bore"
            : "blind_bore",
          centerUVW: analyzed.centerUVW,
          axisUVW: analyzed.axisUVW,
          minUVW: analyzed.minUVW,
          maxUVW: analyzed.maxUVW,
          diameterMm: analyzed.diameterMm,
          depthMm: effectiveBrepDepth,
          uSizeMm: analyzed.maxUVW.x - analyzed.minUVW.x,
          vSizeMm: analyzed.maxUVW.y - analyzed.minUVW.y,
          wSizeMm: analyzed.maxUVW.z - analyzed.minUVW.z,
          entryFace,
          name: hs.name,
          camKind: hs.camKind,
        });
      } else {
        let minU = Infinity, minV = Infinity, minW = Infinity;
        let maxU = -Infinity, maxV = -Infinity, maxW = -Infinity;
        for (const vt of hs.vertices) {
          const p = toUVW(vt);
          if (p.x < minU) minU = p.x;
          if (p.y < minV) minV = p.y;
          if (p.z < minW) minW = p.z;
          if (p.x > maxU) maxU = p.x;
          if (p.y > maxV) maxV = p.y;
          if (p.z > maxW) maxW = p.z;
        }
        const uSizeMm = Math.max(0.1, maxU - minU);
        const vSizeMm = Math.max(0.1, maxV - minV);
        const wSizeMm = Math.max(0.1, maxW - minW);
        const centerUVW = {
          x: (minU + maxU) * 0.5,
          y: (minV + maxV) * 0.5,
          z: (minW + maxW) * 0.5,
        };
        const minUVW = { x: minU, y: minV, z: minW };
        const maxUVW = { x: maxU, y: maxV, z: maxW };
        const isEdgeEnteredU = minU <= 0.6 || maxU >= lengthMm - 0.6;
        const isEdgeEnteredV = minV <= 0.6 || maxV >= widthMm - 0.6;
        const isBroadEntered = minW <= 0.6 || maxW >= thicknessMm - 0.6;
        const axisUVW =
          isBroadEntered && wSizeMm <= thicknessMm + 1
            ? { x: 0, y: 0, z: 1 }
            : isEdgeEnteredU && !isBroadEntered
            ? { x: 1, y: 0, z: 0 }
            : isEdgeEnteredV && !isBroadEntered
            ? { x: 0, y: 1, z: 0 }
            : { x: 0, y: 0, z: 1 };
        const isThrough =
          Math.abs(axisUVW.z) >= 0.7 && minW <= 0.6 && maxW >= thicknessMm - 0.6;
        const entryFace = classifyEntryFace(
          centerUVW,
          axisUVW,
          minUVW,
          maxUVW,
          lengthMm,
          widthMm,
          thicknessMm,
          isThrough
        );
        const isSlot =
          hs.camKind === "langloch" ||
          hs.name.toLowerCase().includes("lamello") ||
          hs.name.toLowerCase().includes("nut");
        rawCandidates.push({
          solidId: hs.id,
          isCone: false,
          isThrough,
          kind: isSlot ? "slot" : "pocket",
          centerUVW,
          axisUVW,
          minUVW,
          maxUVW,
          depthMm:
            Math.abs(axisUVW.z) >= 0.7
              ? Math.min(thicknessMm, wSizeMm)
              : Math.abs(axisUVW.x) >= 0.7
              ? uSizeMm
              : vSizeMm,
          uSizeMm,
          vSizeMm,
          wSizeMm,
          entryFace,
          name: hs.name,
          camKind: hs.camKind,
        });
      }
    } else if (hs.kind === "box") {
      const p0 = toUVW(hs.origin);
      const p1 = toUVW({
        x: hs.origin.x + hs.sizeX,
        y: hs.origin.y + hs.sizeY,
        z: hs.origin.z + hs.sizeZ,
      });
      const minUVW = {
        x: Math.min(p0.x, p1.x),
        y: Math.min(p0.y, p1.y),
        z: Math.min(p0.z, p1.z),
      };
      const maxUVW = {
        x: Math.max(p0.x, p1.x),
        y: Math.max(p0.y, p1.y),
        z: Math.max(p0.z, p1.z),
      };
      const uSizeMm = Math.max(0.1, maxUVW.x - minUVW.x);
      const vSizeMm = Math.max(0.1, maxUVW.y - minUVW.y);
      const wSizeMm = Math.max(0.1, maxUVW.z - minUVW.z);
      const centerUVW = {
        x: (minUVW.x + maxUVW.x) * 0.5,
        y: (minUVW.y + maxUVW.y) * 0.5,
        z: (minUVW.z + maxUVW.z) * 0.5,
      };
      const axisUVW = { x: 0, y: 0, z: 1 };
      const isThrough = minUVW.z <= 0.6 && maxUVW.z >= thicknessMm - 0.6;
      const entryFace = classifyEntryFace(
        centerUVW,
        axisUVW,
        minUVW,
        maxUVW,
        lengthMm,
        widthMm,
        thicknessMm,
        isThrough
      );
      rawCandidates.push({
        solidId: hs.id,
        isCone: false,
        isThrough,
        kind: hs.camKind === "langloch" || hs.camKind === "nut" ? "slot" : "pocket",
        centerUVW,
        axisUVW,
        minUVW,
        maxUVW,
        depthMm: Math.min(thicknessMm, wSizeMm),
        uSizeMm,
        vSizeMm,
        wSizeMm,
        entryFace,
        name: hs.name,
        camKind: hs.camKind,
      });
    }
  }

  // Merge concentric countersink cones with matching bores along the same axis
  const consumed = new Set<number>();
  const features: WorkshopFeatureSpec[] = [];

  for (let i = 0; i < rawCandidates.length; i++) {
    if (consumed.has(i)) continue;
    const c = rawCandidates[i];
    if (c.isCone) continue; // match cones onto base bores first

    // Search for a concentric countersink cone
    let matchedConeIdx = -1;
    if (c.diameterMm !== undefined) {
      for (let j = 0; j < rawCandidates.length; j++) {
        if (i === j || consumed.has(j)) continue;
        const cone = rawCandidates[j];
        if (!cone.isCone) continue;
        const axisDot = Math.abs(
          c.axisUVW.x * cone.axisUVW.x +
            c.axisUVW.y * cone.axisUVW.y +
            c.axisUVW.z * cone.axisUVW.z
        );
        if (axisDot < 0.9) continue;
        // Distance perpendicular to axis
        const dx = c.centerUVW.x - cone.centerUVW.x;
        const dy = c.centerUVW.y - cone.centerUVW.y;
        const dz = c.centerUVW.z - cone.centerUVW.z;
        const along =
          dx * c.axisUVW.x + dy * c.axisUVW.y + dz * c.axisUVW.z;
        const px = dx - along * c.axisUVW.x;
        const py = dy - along * c.axisUVW.y;
        const pz = dz - along * c.axisUVW.z;
        const radialDist = Math.hypot(px, py, pz);
        if (radialDist <= 1.2) {
          matchedConeIdx = j;
          break;
        }
      }
    }

    consumed.add(i);
    if (matchedConeIdx >= 0) {
      const cone = rawCandidates[matchedConeIdx];
      consumed.add(matchedConeIdx);
      const dia = c.diameterMm ?? 4.5;
      const csDia = cone.diameterMm ?? dia + 3.5;
      const csDepth = cone.depthMm;
      const isTopSide =
        Math.abs(cone.maxUVW.z - thicknessMm) <= Math.abs(cone.minUVW.z);
      const sideNote =
        c.isThrough && Math.abs(c.axisUVW.z) >= 0.7
          ? isTopSide
            ? "Durchg. (Senk. Oben)"
            : "Durchg. (Senk. Unten)"
          : c.entryFace;
      features.push({
        id: c.solidId,
        code: "",
        kind: "countersink_bore",
        kindLabel: c.isThrough
          ? "Durchgangsbohrung + Senkung"
          : "Sackloch + Senkung",
        uMm: c.centerUVW.x,
        vMm: c.centerUVW.y,
        wMm: c.centerUVW.z,
        uSizeMm: Math.max(c.uSizeMm, cone.uSizeMm),
        vSizeMm: Math.max(c.vSizeMm, cone.vSizeMm),
        wSizeMm: Math.max(c.wSizeMm, cone.wSizeMm),
        diameterMm: dia,
        depthMm: c.depthMm,
        isThrough: c.isThrough,
        countersinkDiaMm: csDia,
        countersinkDepthMm: csDepth,
        countersinkAngleDeg: 90,
        axisUVW: c.axisUVW,
        entryFace:
          Math.abs(c.axisUVW.z) >= 0.7
            ? isTopSide
              ? "Oberseite"
              : "Unterseite"
            : c.entryFace,
        summary: `Ø${formatMmLabel(dia)} ${c.isThrough ? "Durchg." : `T${formatMmLabel(c.depthMm)}`} · Senk. Ø${formatMmLabel(csDia)}×90° (T${formatMmLabel(csDepth)}) · ${sideNote}`,
        rawSolidIds: [c.solidId, cone.solidId],
        uMinMm: Math.max(0, Math.min(lengthMm, c.minUVW.x)),
        uMaxMm: Math.max(0, Math.min(lengthMm, c.maxUVW.x)),
        vMinMm: Math.max(0, Math.min(widthMm, c.minUVW.y)),
        vMaxMm: Math.max(0, Math.min(widthMm, c.maxUVW.y)),
        wMinMm: Math.max(0, Math.min(thicknessMm, c.minUVW.z)),
        wMaxMm: Math.max(0, Math.min(thicknessMm, c.maxUVW.z)),
      });
    } else if (c.diameterMm !== undefined) {
      const isThrough = c.isThrough;
      features.push({
        id: c.solidId,
        code: "",
        kind: isThrough ? "bore" : "blind_bore",
        kindLabel: isThrough ? "Durchgangsbohrung" : "Sacklochbohrung",
        uMm: c.centerUVW.x,
        vMm: c.centerUVW.y,
        wMm: c.centerUVW.z,
        uSizeMm: c.uSizeMm,
        vSizeMm: c.vSizeMm,
        wSizeMm: c.wSizeMm,
        diameterMm: c.diameterMm,
        depthMm: c.depthMm,
        isThrough,
        axisUVW: c.axisUVW,
        entryFace: c.entryFace,
        summary: `Ø${formatMmLabel(c.diameterMm)} · ${
          isThrough ? "Durchgang" : `Tiefe ${formatMmLabel(c.depthMm)} mm`
        }`,
        rawSolidIds: [c.solidId],
        uMinMm: Math.max(0, Math.min(lengthMm, c.minUVW.x)),
        uMaxMm: Math.max(0, Math.min(lengthMm, c.maxUVW.x)),
        vMinMm: Math.max(0, Math.min(widthMm, c.minUVW.y)),
        vMaxMm: Math.max(0, Math.min(widthMm, c.maxUVW.y)),
        wMinMm: Math.max(0, Math.min(thicknessMm, c.minUVW.z)),
        wMaxMm: Math.max(0, Math.min(thicknessMm, c.maxUVW.z)),
      });
    } else {
      const isSlot = c.kind === "slot";
      const planW = Math.min(c.uSizeMm, c.vSizeMm);
      const planL = Math.max(c.uSizeMm, c.vSizeMm);
      features.push({
        id: c.solidId,
        code: "",
        kind: c.kind,
        kindLabel: isSlot
          ? c.name.toLowerCase().includes("lamello")
            ? "Lamello-Nut"
            : "Langloch / Nut"
          : "Tasche / Ausfräsung",
        uMm: c.centerUVW.x,
        vMm: c.centerUVW.y,
        wMm: c.centerUVW.z,
        uSizeMm: c.uSizeMm,
        vSizeMm: c.vSizeMm,
        wSizeMm: c.wSizeMm,
        depthMm: c.depthMm,
        isThrough: c.isThrough,
        axisUVW: c.axisUVW,
        entryFace: c.entryFace,
        summary: `${formatMmLabel(planL)}×${formatMmLabel(planW)} mm · T${formatMmLabel(c.depthMm)} mm`,
        rawSolidIds: [c.solidId],
        uMinMm: Math.max(0, Math.min(lengthMm, c.minUVW.x)),
        uMaxMm: Math.max(0, Math.min(lengthMm, c.maxUVW.x)),
        vMinMm: Math.max(0, Math.min(widthMm, c.minUVW.y)),
        vMaxMm: Math.max(0, Math.min(widthMm, c.maxUVW.y)),
        wMinMm: Math.max(0, Math.min(thicknessMm, c.minUVW.z)),
        wMaxMm: Math.max(0, Math.min(thicknessMm, c.maxUVW.z)),
      });
    }
  }

  // Standalone countersink cones (if any didn't have a matching bore solid)
  for (let i = 0; i < rawCandidates.length; i++) {
    if (consumed.has(i)) continue;
    const cone = rawCandidates[i];
    const dia = cone.diameterMm ?? 8;
    features.push({
      id: cone.solidId,
      code: "",
      kind: "countersink_bore",
      kindLabel: "Senkung 90°",
      uMm: cone.centerUVW.x,
      vMm: cone.centerUVW.y,
      wMm: cone.centerUVW.z,
      uSizeMm: cone.uSizeMm,
      vSizeMm: cone.vSizeMm,
      wSizeMm: cone.wSizeMm,
      diameterMm: dia,
      countersinkDiaMm: dia,
      countersinkDepthMm: cone.depthMm,
      countersinkAngleDeg: 90,
      depthMm: cone.depthMm,
      isThrough: false,
      axisUVW: cone.axisUVW,
      entryFace: cone.entryFace,
      summary: `Senkung Ø${formatMmLabel(dia)}×90° · T${formatMmLabel(cone.depthMm)} mm`,
      rawSolidIds: [cone.solidId],
      uMinMm: Math.max(0, Math.min(lengthMm, cone.minUVW.x)),
      uMaxMm: Math.max(0, Math.min(lengthMm, cone.maxUVW.x)),
      vMinMm: Math.max(0, Math.min(widthMm, cone.minUVW.y)),
      vMaxMm: Math.max(0, Math.min(widthMm, cone.maxUVW.y)),
      wMinMm: Math.max(0, Math.min(thicknessMm, cone.minUVW.z)),
      wMaxMm: Math.max(0, Math.min(thicknessMm, cone.maxUVW.z)),
    });
  }

  // Sort features cleanly: broad face first, then U, then V
  features.sort((a, b) => {
    const aBroad = Math.abs(a.axisUVW.z) >= 0.7 ? 0 : 1;
    const bBroad = Math.abs(b.axisUVW.z) >= 0.7 ? 0 : 1;
    if (aBroad !== bBroad) return aBroad - bBroad;
    if (Math.abs(a.uMm - b.uMm) > 0.5) return a.uMm - b.uMm;
    return a.vMm - b.vMm;
  });

  let boreNum = 1;
  let millNum = 1;
  for (const f of features) {
    if (f.kind === "slot" || f.kind === "pocket") {
      f.code = `F${millNum++}`;
    } else {
      f.code = `B${boreNum++}`;
    }
  }

  // Detect angled bevel / miter cuts ("Schrägschnitte") from flat non-orthogonal B-Rep polygons
  // Excludes rounded edge/corner fillets & narrow chamfer facet strips!
  const bevelCuts: WorkshopBevelCutSpec[] = [];
  const seenBevelKeys = new Set<string>();
  const minBevelDiagMm = Math.max(4, Math.min(widthMm, thicknessMm) * 0.45);
  const minBevelCrossMm = Math.max(4.5, Math.min(widthMm, thicknessMm) * 0.35);
  let bevelNum = 1;

  for (const poly of polygonsUVW) {
    if (poly.pts.length < 3) continue;
    if (
      isFilletFaceMeta({
        id: poly.faceId,
        surfaceGroupId: poly.surfaceGroupId,
        surfaceKind: poly.surfaceKind,
      })
    ) {
      continue;
    }

    const nLen = Math.hypot(poly.normal.x, poly.normal.y, poly.normal.z);
    if (nLen < 1e-6) continue;
    const nx = poly.normal.x / nLen;
    const ny = poly.normal.y / nLen;
    const nz = poly.normal.z / nLen;
    const anx = Math.abs(nx);
    const any = Math.abs(ny);
    const anz = Math.abs(nz);

    // Orthogonal box faces have max component ~1; ignore tiny edge chamfers
    if (Math.max(anx, any, anz) >= 0.996) continue;

    // Verify face has genuine cross-width in its own plane (ignores narrow tessellated fillet/chamfer strips)
    let bestA = poly.pts[0];
    let bestB = poly.pts[1];
    let bestD2 = 0;
    for (let i = 0; i < poly.pts.length; i++) {
      for (let j = i + 1; j < poly.pts.length; j++) {
        const d2 =
          (poly.pts[j].x - poly.pts[i].x) ** 2 +
          (poly.pts[j].y - poly.pts[i].y) ** 2 +
          (poly.pts[j].z - poly.pts[i].z) ** 2;
        if (d2 > bestD2) {
          bestD2 = d2;
          bestA = poly.pts[i];
          bestB = poly.pts[j];
        }
      }
    }
    const uLen2D = Math.sqrt(bestD2);
    if (uLen2D < minBevelDiagMm) continue;
    const uxP = (bestB.x - bestA.x) / uLen2D;
    const uyP = (bestB.y - bestA.y) / uLen2D;
    const uzP = (bestB.z - bestA.z) / uLen2D;
    const vxP = ny * uzP - nz * uyP;
    const vyP = nz * uxP - nx * uzP;
    const vzP = nx * uyP - ny * uxP;
    let minV2D = Infinity;
    let maxV2D = -Infinity;
    for (const pt of poly.pts) {
      const val = pt.x * vxP + pt.y * vyP + pt.z * vzP;
      if (val < minV2D) minV2D = val;
      if (val > maxV2D) maxV2D = val;
    }
    if (maxV2D - minV2D < minBevelCrossMm) continue;

    let uMinP = Infinity, uMaxP = -Infinity;
    let vMinP = Infinity, vMaxP = -Infinity;
    let wMinP = Infinity, wMaxP = -Infinity;
    for (const pt of poly.pts) {
      if (pt.x < uMinP) uMinP = pt.x;
      if (pt.x > uMaxP) uMaxP = pt.x;
      if (pt.y < vMinP) vMinP = pt.y;
      if (pt.y > vMaxP) vMaxP = pt.y;
      if (pt.z < wMinP) wMinP = pt.z;
      if (pt.z > wMaxP) wMaxP = pt.z;
    }
    const diagMm = Math.hypot(uMaxP - uMinP, vMaxP - vMinP, wMaxP - wMinP);
    if (diagMm < minBevelDiagMm) continue;

    let plane: "UV" | "UW" | "VW" = "UV";
    let angleDeg = 45;
    let pStartUVW: CadVec3 = poly.pts[0];
    let pEndUVW: CadVec3 = poly.pts[1];
    let uAtMinCross: number | undefined;
    let uAtMaxCross: number | undefined;
    const clampU = (uVal: number) => Math.max(0, Math.min(lengthMm, uVal));

    if (anz <= 0.35 && anx > 0.04 && any > 0.04) {
      plane = "UV";
      angleDeg = (Math.atan2(anx, any) * 180) / Math.PI;
      const n2Len = Math.hypot(nx, ny) || 1;
      const nx2 = nx / n2Len;
      const ny2 = ny / n2Len;
      const d2 =
        poly.pts.reduce((acc, pt) => acc + pt.x * nx2 + pt.y * ny2, 0) /
        poly.pts.length;
      const rawUV0 = d2 / nx2;
      const rawUVB = (d2 - ny2 * widthMm) / nx2;
      const spansFullWidth =
        vMaxP - vMinP >= widthMm * 0.45 &&
        rawUV0 >= -widthMm &&
        rawUV0 <= lengthMm + widthMm &&
        rawUVB >= -widthMm &&
        rawUVB <= lengthMm + widthMm;
      if (spansFullWidth) {
        uAtMinCross = clampU(rawUV0);
        uAtMaxCross = clampU(rawUVB);
        pStartUVW = { x: uAtMinCross, y: 0, z: thicknessMm };
        pEndUVW = { x: uAtMaxCross, y: widthMm, z: thicknessMm };
      } else {
        const dirX = -ny;
        const dirY = nx;
        let minProj = Infinity;
        let maxProj = -Infinity;
        for (const pt of poly.pts) {
          const proj = pt.x * dirX + pt.y * dirY;
          if (proj < minProj) {
            minProj = proj;
            pStartUVW = { x: pt.x, y: pt.y, z: thicknessMm };
          }
          if (proj > maxProj) {
            maxProj = proj;
            pEndUVW = { x: pt.x, y: pt.y, z: thicknessMm };
          }
        }
      }
      const uMid = (uMinP + uMaxP) * 0.5;
      if ((uMid > lengthMm * 0.5 && pStartUVW.x < pEndUVW.x) || (uMid <= lengthMm * 0.5 && pStartUVW.x > pEndUVW.x)) {
        const tmp = pStartUVW;
        pStartUVW = pEndUVW;
        pEndUVW = tmp;
      }
    } else if (any <= 0.35 && anx > 0.04 && anz > 0.04) {
      plane = "UW";
      angleDeg = (Math.atan2(anx, anz) * 180) / Math.PI;
      const n2Len = Math.hypot(nx, nz) || 1;
      const nx2 = nx / n2Len;
      const nz2 = nz / n2Len;
      const d2 =
        poly.pts.reduce((acc, pt) => acc + pt.x * nx2 + pt.z * nz2, 0) /
        poly.pts.length;
      const rawUW0 = d2 / nx2;
      const rawUWD = (d2 - nz2 * thicknessMm) / nx2;
      const spansFullThick =
        wMaxP - wMinP >= thicknessMm * 0.45 &&
        rawUW0 >= -thicknessMm * 2 &&
        rawUW0 <= lengthMm + thicknessMm * 2 &&
        rawUWD >= -thicknessMm * 2 &&
        rawUWD <= lengthMm + thicknessMm * 2;
      if (spansFullThick) {
        uAtMinCross = clampU(rawUW0);
        uAtMaxCross = clampU(rawUWD);
        pStartUVW = { x: uAtMinCross, y: widthMm, z: 0 };
        pEndUVW = { x: uAtMaxCross, y: widthMm, z: thicknessMm };
      } else {
        const dirX = -nz;
        const dirZ = nx;
        let minProj = Infinity;
        let maxProj = -Infinity;
        for (const pt of poly.pts) {
          const proj = pt.x * dirX + pt.z * dirZ;
          if (proj < minProj) {
            minProj = proj;
            pStartUVW = { x: pt.x, y: widthMm, z: pt.z };
          }
          if (proj > maxProj) {
            maxProj = proj;
            pEndUVW = { x: pt.x, y: widthMm, z: pt.z };
          }
        }
      }
      const uMid = (uMinP + uMaxP) * 0.5;
      if ((uMid > lengthMm * 0.5 && pStartUVW.x < pEndUVW.x) || (uMid <= lengthMm * 0.5 && pStartUVW.x > pEndUVW.x)) {
        const tmp = pStartUVW;
        pStartUVW = pEndUVW;
        pEndUVW = tmp;
      }
    } else if (anx <= 0.35 && any > 0.04 && anz > 0.04) {
      plane = "VW";
      angleDeg = (Math.atan2(any, anz) * 180) / Math.PI;
      const dirY = -nz;
      const dirZ = ny;
      let minProj = Infinity;
      let maxProj = -Infinity;
      for (const pt of poly.pts) {
        const proj = pt.y * dirY + pt.z * dirZ;
        if (proj < minProj) {
          minProj = proj;
          pStartUVW = { x: 0, y: pt.y, z: pt.z };
        }
        if (proj > maxProj) {
          maxProj = proj;
          pEndUVW = { x: 0, y: pt.y, z: pt.z };
        }
      }
    } else {
      continue;
    }

    const cutTiltDeg = Math.abs(90 - angleDeg);
    if (cutTiltDeg < 1.0) continue;

    const planeOffset = Math.round(
      poly.pts[0].x * nx + poly.pts[0].y * ny + poly.pts[0].z * nz
    );
    const dedupKey = `${plane}:${Math.round(anx * 20)}:${Math.round(any * 20)}:${Math.round(anz * 20)}:${Math.round(planeOffset / 2)}`;
    if (seenBevelKeys.has(dedupKey)) continue;
    seenBevelKeys.add(dedupKey);

    const sideLabel =
      plane === "VW"
        ? "Längskante"
        : (uMinP + uMaxP) * 0.5 > lengthMm * 0.5
        ? "Rechts / Stirn +"
        : "Links / Stirn -";

    bevelCuts.push({
      code: `S${bevelNum++}`,
      plane,
      sideLabel,
      angleDeg: Number(angleDeg.toFixed(1)),
      cutTiltDeg: Number(cutTiltDeg.toFixed(1)),
      uMin: uAtMinCross !== undefined && uAtMaxCross !== undefined ? Math.min(uAtMinCross, uAtMaxCross) : uMinP,
      uMax: uAtMinCross !== undefined && uAtMaxCross !== undefined ? Math.max(uAtMinCross, uAtMaxCross) : uMaxP,
      vMin: plane === "UV" && uAtMinCross !== undefined ? 0 : vMinP,
      vMax: plane === "UV" && uAtMaxCross !== undefined ? widthMm : vMaxP,
      wMin: plane === "UW" && uAtMinCross !== undefined ? 0 : wMinP,
      wMax: plane === "UW" && uAtMaxCross !== undefined ? thicknessMm : wMaxP,
      ...(uAtMinCross !== undefined ? { uAtMinCross } : {}),
      ...(uAtMaxCross !== undefined ? { uAtMaxCross } : {}),
      pStartUVW,
      pEndUVW,
      summary: `${sideLabel} · ${formatMmLabel(angleDeg)}° (Säge ${formatMmLabel(cutTiltDeg)}°)`,
    });
  }

  return {
    targetKey: resolved.targetKey,
    title: resolved.title,
    subtitle: resolved.subtitle,
    quantity: resolved.quantity,
    materialLabel: resolved.materialLabel,
    surfaceFinishLabel: resolved.surfaceFinishLabel,
    grainLabel: resolved.grainLabel,
    lengthMm,
    widthMm,
    thicknessMm,
    roughLengthMm: lengthMm + resolved.oversizeL,
    roughWidthMm: widthMm + resolved.oversizeW,
    roughThicknessMm: thicknessMm + resolved.oversizeD,
    uAxisIdx,
    vAxisIdx,
    wAxisIdx,
    localMinUVW: [minU0, minV0, minW0],
    localOrigin: { x: minX, y: minY, z: minZ },
    uVecLocal: axisVecFromIndex(uAxisIdx),
    vVecLocal: axisVecFromIndex(vAxisIdx),
    wVecLocal: axisVecFromIndex(wAxisIdx),
    polygonsUVW,
    edgesUVW,
    features,
    bevelCuts,
    filletRadiiMm: Array.from(filletRadiiSet).sort((a, b) => a - b),
  };
}

function uvwToLocal(
  u: number,
  v: number,
  w: number,
  spec: ComponentWorkshopSpec
): CadVec3 {
  const arr = [0, 0, 0];
  arr[spec.uAxisIdx] = spec.localMinUVW[0] + u;
  arr[spec.vAxisIdx] = spec.localMinUVW[1] + v;
  arr[spec.wAxisIdx] = spec.localMinUVW[2] + w;
  return { x: arr[0], y: arr[1], z: arr[2] };
}

function uvwDirToLocal(
  du: number,
  dv: number,
  dw: number,
  spec: ComponentWorkshopSpec
): CadVec3 {
  const arr = [0, 0, 0];
  arr[spec.uAxisIdx] = du;
  arr[spec.vAxisIdx] = dv;
  arr[spec.wAxisIdx] = dw;
  return { x: arr[0], y: arr[1], z: arr[2] };
}

/**
 * Generates clean non-duplicate 3D CadTapeDimension objects in world coordinates
 * (outer L × B × D plus unique hole center X/U and Y/V edge distances) for the selected component or solid.
 */
export function buildComponent3DDimensions(
  doc: CadProjectDoc,
  target: WorkshopDrawingTarget
): {
  spec: ComponentWorkshopSpec;
  dimensions: CadTapeDimension[];
  autoPrefix: string;
} | null {
  const spec = extractComponentWorkshopSpec(doc, target);
  if (!spec) return null;

  let offset: CadVec3 = { x: 0, y: 0, z: 0 };
  let axes: CadComponentAxes = IDENTITY_COMPONENT_AXES;
  let compDefId: string | undefined;

  if (target.kind === "component") {
    compDefId = target.defId;
    const inst =
      (target.instanceId
        ? doc.componentInstances.find((i) => !i.hidden && i.id === target.instanceId)
        : undefined) ??
      doc.componentInstances.find((i) => !i.hidden && i.definitionId === target.defId);
    if (inst) {
      offset = inst.offset;
      axes = normalizeComponentAxes(inst.axes);
    }
  }

  const toWorldPt = (u: number, v: number, w: number): CadVec3 =>
    compLocalToWorld(uvwToLocal(u, v, w, spec), offset, axes);
  const toWorldDir = (du: number, dv: number, dw: number): CadVec3 =>
    compDirToWorld(uvwDirToLocal(du, dv, dw, spec), axes);

  const autoPrefix = `dim-auto-${spec.targetKey}-`;
  const dims: CadTapeDimension[] = [];
  const L = spec.lengthMm;
  const B = spec.widthMm;
  const D = spec.thicknessMm;

  // 1. Overall Length L along bottom V=0 on top face W=D
  dims.push({
    id: `${autoPrefix}len`,
    kind: "dimension",
    p1: toWorldPt(0, 0, D),
    p2: toWorldPt(L, 0, D),
    distanceMm: L,
    offsetVec: toWorldDir(0, -48, 0),
    ...(compDefId ? { componentDefId: compDefId } : {}),
  });

  // 2. Overall Width B along left U=0 on top face W=D
  dims.push({
    id: `${autoPrefix}wid`,
    kind: "dimension",
    p1: toWorldPt(0, 0, D),
    p2: toWorldPt(0, B, D),
    distanceMm: B,
    offsetVec: toWorldDir(-48, 0, 0),
    ...(compDefId ? { componentDefId: compDefId } : {}),
  });

  // 3. Overall Thickness D at front-right corner U=L, V=0
  dims.push({
    id: `${autoPrefix}thick`,
    kind: "dimension",
    p1: toWorldPt(L, 0, 0),
    p2: toWorldPt(L, 0, D),
    distanceMm: D,
    offsetVec: toWorldDir(28, 0, 0),
    ...(compDefId ? { componentDefId: compDefId } : {}),
  });

  // 4. Unique U distances to bore/feature centers
  const uniqueUs: { u: number; v: number; w: number }[] = [];
  const uniqueVs: { u: number; v: number; w: number }[] = [];

  for (const f of spec.features) {
    if (f.uMm > 0.5 && f.uMm < L - 0.5) {
      if (!uniqueUs.some((x) => Math.abs(x.u - f.uMm) < 0.6)) {
        uniqueUs.push({ u: f.uMm, v: f.vMm, w: Math.abs(f.axisUVW.z) >= 0.7 ? D : f.wMm });
      }
    }
    if (f.vMm > 0.5 && f.vMm < B - 0.5) {
      if (!uniqueVs.some((y) => Math.abs(y.v - f.vMm) < 0.6)) {
        uniqueVs.push({ u: f.uMm, v: f.vMm, w: Math.abs(f.axisUVW.z) >= 0.7 ? D : f.wMm });
      }
    }
  }

  uniqueUs.sort((a, b) => a.u - b.u);
  uniqueVs.sort((a, b) => a.v - b.v);

  uniqueUs.slice(0, 12).forEach((item, idx) => {
    const tierOffset = 18 + (idx % 4) * 14;
    dims.push({
      id: `${autoPrefix}u-${idx}`,
      kind: "dimension",
      p1: toWorldPt(0, item.v, item.w),
      p2: toWorldPt(item.u, item.v, item.w),
      distanceMm: item.u,
      offsetVec: toWorldDir(0, 0, tierOffset),
      ...(compDefId ? { componentDefId: compDefId } : {}),
    });
  });

  uniqueVs.slice(0, 12).forEach((item, idx) => {
    const tierOffset = -18 - (idx % 4) * 14;
    dims.push({
      id: `${autoPrefix}v-${idx}`,
      kind: "dimension",
      p1: toWorldPt(item.u, 0, item.w),
      p2: toWorldPt(item.u, item.v, item.w),
      distanceMm: item.v,
      offsetVec: toWorldDir(tierOffset, 0, 0),
      ...(compDefId ? { componentDefId: compDefId } : {}),
    });
  });

  // 5. Shorter edge dimensions & setbacks for any angled cuts ("Schrägschnitte"),
  // computed from exact cut-plane intersections so edge/corner fillets never distort measurements.
  const uvBevels = spec.bevelCuts.filter(
    (b) => b.plane === "UV" && b.uAtMinCross !== undefined && b.uAtMaxCross !== undefined
  );
  if (uvBevels.length > 0) {
    let uBotLeft = 0;
    let uBotRight = L;
    let uTopLeft = 0;
    let uTopRight = L;
    for (const bc of uvBevels) {
      if ((bc.uMin + bc.uMax) * 0.5 <= L * 0.5) {
        uBotLeft = Math.max(uBotLeft, bc.uAtMinCross!);
        uTopLeft = Math.max(uTopLeft, bc.uAtMaxCross!);
      } else {
        uBotRight = Math.min(uBotRight, bc.uAtMinCross!);
        uTopRight = Math.min(uTopRight, bc.uAtMaxCross!);
      }
    }
    const botSpan = uBotRight - uBotLeft;
    const topSpan = uTopRight - uTopLeft;
    if (Math.abs(botSpan - L) > 1.2 && botSpan > 5) {
      dims.push({
        id: `${autoPrefix}bevel-bot`,
        kind: "dimension",
        p1: toWorldPt(uBotLeft, 0, D),
        p2: toWorldPt(uBotRight, 0, D),
        distanceMm: botSpan,
        offsetVec: toWorldDir(0, -24, 0),
        ...(compDefId ? { componentDefId: compDefId } : {}),
      });
    }
    if (Math.abs(topSpan - L) > 1.2 && topSpan > 5) {
      dims.push({
        id: `${autoPrefix}bevel-top`,
        kind: "dimension",
        p1: toWorldPt(uTopLeft, B, D),
        p2: toWorldPt(uTopRight, B, D),
        distanceMm: topSpan,
        offsetVec: toWorldDir(0, 26, 0),
        ...(compDefId ? { componentDefId: compDefId } : {}),
      });
    }
  } else {
    const uwBevels = spec.bevelCuts.filter(
      (b) => b.plane === "UW" && b.uAtMinCross !== undefined && b.uAtMaxCross !== undefined
    );
    if (uwBevels.length > 0) {
      let uW0Left = 0;
      let uW0Right = L;
      let uWDLeft = 0;
      let uWDRight = L;
      for (const bc of uwBevels) {
        if ((bc.uMin + bc.uMax) * 0.5 <= L * 0.5) {
          uW0Left = Math.max(uW0Left, bc.uAtMinCross!);
          uWDLeft = Math.max(uWDLeft, bc.uAtMaxCross!);
        } else {
          uW0Right = Math.min(uW0Right, bc.uAtMinCross!);
          uWDRight = Math.min(uWDRight, bc.uAtMaxCross!);
        }
      }
      const w0Span = uW0Right - uW0Left;
      const wDSpan = uWDRight - uWDLeft;
      if (Math.abs(w0Span - L) > 1.2 && w0Span > 5) {
        dims.push({
          id: `${autoPrefix}bevel-w0`,
          kind: "dimension",
          p1: toWorldPt(uW0Left, 0, 0),
          p2: toWorldPt(uW0Right, 0, 0),
          distanceMm: w0Span,
          offsetVec: toWorldDir(0, 0, -20),
          ...(compDefId ? { componentDefId: compDefId } : {}),
        });
      }
      if (Math.abs(wDSpan - L) > 1.2 && wDSpan > 5) {
        dims.push({
          id: `${autoPrefix}bevel-wd`,
          kind: "dimension",
          p1: toWorldPt(uWDLeft, 0, D),
          p2: toWorldPt(uWDRight, 0, D),
          distanceMm: wDSpan,
          offsetVec: toWorldDir(0, 0, 20),
          ...(compDefId ? { componentDefId: compDefId } : {}),
        });
      }
    }
  }

  return { spec, dimensions: dims, autoPrefix };
}

function drawDimLine2D(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  offsetPx: number, // positive moves along left-hand normal; for horizontal bottom use +down, for left use -left
  orientation: "horizontal" | "vertical",
  label: string,
  color = "#0f172a"
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.6;

  if (orientation === "horizontal") {
    const lineY = y1 + offsetPx;
    const dir = offsetPx >= 0 ? 1 : -1;
    // Extension lines
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x1, y1 + dir * 4);
    ctx.lineTo(x1, lineY + dir * 8);
    ctx.moveTo(x2, y2 + dir * 4);
    ctx.lineTo(x2, lineY + dir * 8);
    ctx.stroke();

    // Dimension line
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x1, lineY);
    ctx.lineTo(x2, lineY);
    ctx.stroke();

    // Architectural 45° ticks
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x1 - 5, lineY + 5);
    ctx.lineTo(x1 + 5, lineY - 5);
    ctx.moveTo(x2 - 5, lineY + 5);
    ctx.lineTo(x2 + 5, lineY - 5);
    ctx.stroke();

    // Label pill background for crisp legibility
    ctx.font = "600 18px 'IBM Plex Mono', monospace";
    const metrics = ctx.measureText(label);
    const padX = 6;
    const bw = metrics.width + padX * 2;
    const bh = 22;
    const mx = (x1 + x2) * 0.5;
    const my = lineY - (dir > 0 ? 13 : -15);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillRect(mx - bw * 0.5, my - bh * 0.5 - 1, bw, bh);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, mx, my);
  } else {
    const lineX = x1 + offsetPx;
    const dir = offsetPx >= 0 ? 1 : -1;
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x1 + dir * 4, y1);
    ctx.lineTo(lineX + dir * 8, y1);
    ctx.moveTo(x2 + dir * 4, y2);
    ctx.lineTo(lineX + dir * 8, y2);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(lineX, y1);
    ctx.lineTo(lineX, y2);
    ctx.stroke();

    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(lineX - 5, y1 + 5);
    ctx.lineTo(lineX + 5, y1 - 5);
    ctx.moveTo(lineX - 5, y2 + 5);
    ctx.lineTo(lineX + 5, y2 - 5);
    ctx.stroke();

    ctx.save();
    const mx = lineX + (dir < 0 ? -16 : 16);
    const my = (y1 + y2) * 0.5;
    ctx.translate(mx, my);
    ctx.rotate(-Math.PI / 2);
    ctx.font = "600 18px 'IBM Plex Mono', monospace";
    const metrics = ctx.measureText(label);
    const padX = 6;
    const bw = metrics.width + padX * 2;
    const bh = 22;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

function drawAlignedDimLine2D(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  offsetPx: number,
  label: string,
  color = "#0f766e"
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1.5) return;

  // Fast path cleanly aligned horizontal/vertical dims onto crisp orthogonal routine
  if (Math.abs(dy) < 0.75) {
    drawDimLine2D(ctx, x1, y1, x2, y2, offsetPx, "horizontal", label, color);
    return;
  }
  if (Math.abs(dx) < 0.75) {
    drawDimLine2D(ctx, x1, y1, x2, y2, offsetPx, "vertical", label, color);
    return;
  }

  const ux = dx / len;
  const uy = dy / len;
  // Normal perpendicular to segment
  const nx = -uy;
  const ny = ux;
  const dir = offsetPx >= 0 ? 1 : -1;

  const ox1 = x1 + nx * offsetPx;
  const oy1 = y1 + ny * offsetPx;
  const ox2 = x2 + nx * offsetPx;
  const oy2 = y2 + ny * offsetPx;

  ctx.save();
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(x1 + nx * dir * 4, y1 + ny * dir * 4);
  ctx.lineTo(ox1 + nx * dir * 8, oy1 + ny * dir * 8);
  ctx.moveTo(x2 + nx * dir * 4, y2 + ny * dir * 4);
  ctx.lineTo(ox2 + nx * dir * 8, oy2 + ny * dir * 8);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(ox1, oy1);
  ctx.lineTo(ox2, oy2);
  ctx.stroke();

  // Architectural ticks rotated slightly
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(ox1 - 4, oy1 + 4);
  ctx.lineTo(ox1 + 4, oy1 - 4);
  ctx.moveTo(ox2 - 4, oy2 + 4);
  ctx.lineTo(ox2 + 4, oy2 - 4);
  ctx.stroke();

  let angle = Math.atan2(dy, dx);
  if (angle > Math.PI / 2 || angle < -Math.PI / 2) {
    angle += Math.PI;
  }
  const mx = (ox1 + ox2) * 0.5 + nx * (dir > 0 ? 14 : -14);
  const my = (oy1 + oy2) * 0.5 + ny * (dir > 0 ? 14 : -14);

  ctx.translate(mx, my);
  ctx.rotate(angle);
  ctx.font = "600 17px 'IBM Plex Mono', monospace";
  const metrics = ctx.measureText(label);
  const bw = metrics.width + 12;
  const bh = 21;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, 0);
  ctx.restore();
}

function getUserDistanceDimensions(doc: CadProjectDoc): CadTapeDimension[] {
  return (doc.dimensions ?? []).filter(
    (d) =>
      !d.hidden &&
      !d.id.startsWith("dim-auto-") &&
      d.distanceMm > 0.2 &&
      (d.kind === "dimension" || d.kind === "tape" || !d.kind)
  );
}

function drawCenteredCrosshair(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radiusPx: number
) {
  ctx.save();
  ctx.strokeStyle = "#dc2626";
  ctx.lineWidth = 1.1;
  ctx.setLineDash([7, 3, 2, 3]);
  const ext = Math.max(radiusPx + 7, 14);
  ctx.beginPath();
  ctx.moveTo(cx - ext, cy);
  ctx.lineTo(cx + ext, cy);
  ctx.moveTo(cx, cy - ext);
  ctx.lineTo(cx, cy + ext);
  ctx.stroke();
  ctx.restore();
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  code: string,
  color = "#0369a1"
) {
  ctx.save();
  ctx.font = "700 15px 'Plus Jakarta Sans', sans-serif";
  const w = Math.max(30, ctx.measureText(code).width + 12);
  const h = 22;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x - w * 0.5, y - h * 0.5, w, h, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(code, x, y + 0.5);
  ctx.restore();
}

function computeNiceScaleLabel(scalePxPerMm: number): string {
  // 96 DPI approx 3.78 px/mm on A3 (2400px ~ 420mm => ~5.71 px/mm)
  const sheetMmPerPx = 420 / 2400;
  const trueScale = scalePxPerMm * sheetMmPerPx;
  if (trueScale >= 0.95) return "M 1:1";
  if (trueScale >= 0.48) return "M 1:2";
  if (trueScale >= 0.19) return "M 1:5";
  if (trueScale >= 0.095) return "M 1:10";
  if (trueScale >= 0.048) return "M 1:20";
  return `M 1:${Math.max(1, Math.round(1 / Math.max(0.01, trueScale)))}`;
}

export interface WorkshopRenderOptions {
  mode: "component" | "assembly";
  target?: WorkshopDrawingTarget;
}

export function renderWorkshopDrawingToCanvas(
  canvas: HTMLCanvasElement,
  doc: CadProjectDoc,
  options: WorkshopRenderOptions
): { spec: ComponentWorkshopSpec | null } {
  const W = 2400;
  const H = 1700;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;

  const ctx = canvas.getContext("2d");
  if (!ctx) return { spec: null };

  // Pure white sheet background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Outer ISO/DIN drawing frame
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "#475569";
  ctx.strokeRect(36, 36, W - 72, H - 72);

  if (options.mode === "assembly" || !options.target) {
    renderAssemblySheet(ctx, W, H, doc);
    return { spec: null };
  }

  const spec = extractComponentWorkshopSpec(doc, options.target);
  if (!spec) {
    renderAssemblySheet(ctx, W, H, doc);
    return { spec: null };
  }

  renderComponentSheet(ctx, W, H, doc, spec);
  return { spec };
}

function renderComponentSheet(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  doc: CadProjectDoc,
  spec: ComponentWorkshopSpec
) {
  const rightColX = 1490;
  const rightColW = W - 46 - rightColX;
  const maxDrawingRight = rightColX - 38;

  // Vertical divider separating orthographic views (left) and table/titleblock (right)
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rightColX - 16, 36);
  ctx.lineTo(rightColX - 16, H - 36);
  ctx.stroke();

  // Compute uniform scale across Draufsicht (U×V), Vorderansicht (U×W), Stirnansicht (W×V)
  const uniqueUs: number[] = [];
  const uniqueVs: number[] = [];
  const uniqueWs: number[] = [];
  for (const f of spec.features) {
    const isEndU = Math.abs(f.axisUVW.x) >= 0.7;
    const isEdgeV = Math.abs(f.axisUVW.y) >= 0.7;
    const isBroad = Math.abs(f.axisUVW.z) >= 0.7;
    if (!isEndU && f.uMm > 0.4 && f.uMm < spec.lengthMm - 0.4) {
      if (!uniqueUs.some((x) => Math.abs(x - f.uMm) < 0.6)) uniqueUs.push(f.uMm);
    }
    if (!isEdgeV && f.vMm > 0.4 && f.vMm < spec.widthMm - 0.4) {
      if (!uniqueVs.some((y) => Math.abs(y - f.vMm) < 0.6)) uniqueVs.push(f.vMm);
    }
    if (!isBroad && f.wMm > 0.4 && f.wMm < spec.thicknessMm - 0.4) {
      if (!uniqueWs.some((z) => Math.abs(z - f.wMm) < 0.6)) uniqueWs.push(f.wMm);
    }
  }
  uniqueUs.sort((a, b) => a - b);
  uniqueVs.sort((a, b) => a - b);
  uniqueWs.sort((a, b) => a - b);

  // Reserve left, bottom & right-end-view room cleanly for ordinate dims, blind-bore depth dims, diameter callouts, and Stirnansicht
  const hasTopDims = spec.bevelCuts.some((b) => b.plane === "UV") || getUserDistanceDimensions(doc).length > 0;
  const hasStirnBoreCallouts = spec.features.some((f) => f.diameterMm !== undefined);
  const blindBroadDepthCount = spec.features.filter(
    (f) => f.diameterMm !== undefined && Math.abs(f.axisUVW.z) >= 0.7 && !f.isThrough
  ).length;
  const useChainU = uniqueUs.length > 6;
  const useChainV = uniqueVs.length > 5;
  const leftDimMargin = useChainV ? 215 : 155 + Math.max(1, uniqueVs.length) * 42;
  const bottomDimMargin =
    Math.max(
      (useChainU ? 185 : 115 + Math.max(1, uniqueUs.length) * 38) +
        (spec.bevelCuts.length > 0 ? 52 : 0),
      92 + Math.min(4, blindBroadDepthCount) * 38 + (uniqueWs.length > 0 ? 40 : 0)
    );
  const topMargin = hasTopDims ? 182 : 108;
  const viewGap = 88;
  const stirnRightReserve = hasStirnBoreCallouts ? 250 : 220;

  const planX = 56 + leftDimMargin;
  const availWGeo = maxDrawingRight - planX - viewGap - (hasStirnBoreCallouts ? 210 : 28);
  // Reserve space for "STIRNANSICHT" heading text + right-edge bore diameter/depth callouts so nothing slides into STÜCKLISTE
  const availWWithHeader = maxDrawingRight - planX - viewGap - stirnRightReserve;
  const availH = H - 70 - topMargin - bottomDimMargin - viewGap;

  const totalMmX = spec.lengthMm + spec.thicknessMm;
  const totalMmY = spec.widthMm + spec.thicknessMm;
  const scale = Math.min(
    availWGeo / Math.max(10, totalMmX),
    availWWithHeader / Math.max(10, spec.lengthMm),
    availH / Math.max(10, totalMmY)
  );

  const planW = spec.lengthMm * scale;
  const planH = spec.widthMm * scale;
  const thickPx = Math.max(18, spec.thicknessMm * scale);

  const planY = topMargin;
  const frontY = planY + planH + bottomDimMargin;
  const sideX = planX + planW + viewGap;

  // Map helper (U, V) -> canvas (V=0 at bottom of plan view, V=width at top, standard engineering CAD)
  const mapPlan = (u: number, v: number): [number, number] => [
    planX + u * scale,
    planY + planH - v * scale,
  ];
  const mapFront = (u: number, w: number): [number, number] => [
    planX + u * scale,
    frontY + thickPx - w * scale,
  ];
  const mapSide = (w: number, v: number): [number, number] => [
    sideX + w * scale,
    planY + planH - v * scale,
  ];

  // Hard clip guard so no label or dimension line in views can ever cross behind the right table
  ctx.save();
  ctx.beginPath();
  ctx.rect(40, 40, rightColX - 58, H - 80);
  ctx.clip();

  // View Headers placed well above top dimension tracks
  const topHeaderY = hasTopDims ? planY - 112 : planY - 34;
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 22px 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("DRAUFSICHT (BREITSEITE)", planX, topHeaderY);
  ctx.fillText("VORDERANSICHT / SCHNITT", planX, frontY - 22);
  ctx.fillText("STIRNANSICHT (SEITE)", sideX, topHeaderY);

  // Subtle fill matching exact projected polygon silhouettes (so miter cuts & rounded corners are cut away!)
  ctx.save();
  ctx.fillStyle = "#faf7f2";
  ctx.strokeStyle = "#faf7f2";
  ctx.lineWidth = 0.8;
  ctx.lineJoin = "round";
  if (spec.polygonsUVW.length > 0) {
    for (const poly of spec.polygonsUVW) {
      if (poly.pts.length < 3) continue;
      // Draufsicht (U, V)
      ctx.beginPath();
      poly.pts.forEach((pt, idx) => {
        const [px, py] = mapPlan(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Vorderansicht (U, W)
      ctx.beginPath();
      poly.pts.forEach((pt, idx) => {
        const [px, py] = mapFront(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Seitenansicht (W, V)
      ctx.beginPath();
      poly.pts.forEach((pt, idx) => {
        const [px, py] = mapSide(pt.z, pt.y);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else {
    ctx.fillRect(planX, planY, planW, planH);
    ctx.fillRect(planX, frontY, planW, thickPx);
    ctx.fillRect(sideX, planY, thickPx, planH);
  }
  ctx.restore();

  // Pass 1: Subtle thin tangent lines (e.g. start of fillet radius along flat faces)
  ctx.save();
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 0.9;
  ctx.lineJoin = "round";
  for (const e of spec.edgesUVW) {
    if (e.isCrease || !e.isTangent) continue;
    const isPlanBold =
      e.n0UVW && e.n1UVW && isSilhouetteAxis(e.n0UVW.z, e.n1UVW.z);
    if (!isPlanBold) {
      const [ax, ay] = mapPlan(e.a.x, e.a.y);
      const [bx, by] = mapPlan(e.b.x, e.b.y);
      if (Math.hypot(bx - ax, by - ay) > 1.2) {
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }
    const isFrontBold =
      e.n0UVW && e.n1UVW && isSilhouetteAxis(e.n0UVW.y, e.n1UVW.y);
    if (!isFrontBold) {
      const [fax, fay] = mapFront(e.a.x, e.a.z);
      const [fbx, fby] = mapFront(e.b.x, e.b.z);
      if (Math.hypot(fbx - fax, fby - fay) > 1.2) {
        ctx.beginPath();
        ctx.moveTo(fax, fay);
        ctx.lineTo(fbx, fby);
        ctx.stroke();
      }
    }
    const isSideBold =
      e.n0UVW && e.n1UVW && isSilhouetteAxis(e.n0UVW.x, e.n1UVW.x);
    if (!isSideBold) {
      const [sax, say] = mapSide(e.a.z, e.a.y);
      const [sbx, sby] = mapSide(e.b.z, e.b.y);
      if (Math.hypot(sbx - sax, sby - say) > 1.2) {
        ctx.beginPath();
        ctx.moveTo(sax, say);
        ctx.lineTo(sbx, sby);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // Pass 2: Bold primary creases & true orthographic view silhouettes across all 3 views
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  for (const e of spec.edgesUVW) {
    const crease = e.isCrease !== false;
    if (
      crease ||
      (e.n0UVW && e.n1UVW && isSilhouetteAxis(e.n0UVW.z, e.n1UVW.z))
    ) {
      const [ax, ay] = mapPlan(e.a.x, e.a.y);
      const [bx, by] = mapPlan(e.b.x, e.b.y);
      if (Math.hypot(bx - ax, by - ay) > 0.5) {
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }
    if (
      crease ||
      (e.n0UVW && e.n1UVW && isSilhouetteAxis(e.n0UVW.y, e.n1UVW.y))
    ) {
      const [fax, fay] = mapFront(e.a.x, e.a.z);
      const [fbx, fby] = mapFront(e.b.x, e.b.z);
      if (Math.hypot(fbx - fax, fby - fay) > 0.5) {
        ctx.beginPath();
        ctx.moveTo(fax, fay);
        ctx.lineTo(fbx, fby);
        ctx.stroke();
      }
    }
    if (
      crease ||
      (e.n0UVW && e.n1UVW && isSilhouetteAxis(e.n0UVW.x, e.n1UVW.x))
    ) {
      const [sax, say] = mapSide(e.a.z, e.a.y);
      const [sbx, sby] = mapSide(e.b.z, e.b.y);
      if (Math.hypot(sbx - sax, sby - say) > 0.5) {
        ctx.beginPath();
        ctx.moveTo(sax, say);
        ctx.lineTo(sbx, sby);
        ctx.stroke();
      }
    }
  }

  // Draw features in Draufsicht, Vorderansicht & Stirnansicht (inkl. gestrichelter Bohrungen & Tiefen-/Ø-Bemaßung)
  const badgePlacements: Array<{ x: number; y: number; code: string; sub?: string }> = [];
  const stirnCallouts: Array<{
    targetX: number;
    targetY: number;
    label: string;
    color: string;
  }> = [];
  const stirnDepthDims: Array<{
    wStart: number;
    wEnd: number;
    label: string;
    vAnchor: number;
  }> = [];
  const seenStirnDepthKeys = new Set<string>();
  const edgeDepthDims: Array<{
    vStart: number;
    vEnd: number;
    label: string;
    wAnchor: number;
  }> = [];
  const seenEdgeDepthKeys = new Set<string>();
  const endDepthDims: Array<{
    uStart: number;
    uEnd: number;
    label: string;
    wAnchor: number;
  }> = [];
  const seenEndDepthKeys = new Set<string>();
  const placedFrontDepthTags: Array<{ x: number; y: number }> = [];

  for (const f of spec.features) {
    const isBroad = Math.abs(f.axisUVW.z) >= 0.7;
    const isEndU = Math.abs(f.axisUVW.x) >= 0.7;
    const isEdgeV = Math.abs(f.axisUVW.y) >= 0.7;

    if (f.diameterMm !== undefined) {
      const rPx = Math.max(3, (f.diameterMm * 0.5) * scale);
      const csRPx = f.countersinkDiaMm
        ? Math.max(rPx + 2, (f.countersinkDiaMm * 0.5) * scale)
        : 0;
      const boreTagText = f.isThrough
        ? `Ø${formatMmLabel(f.diameterMm)}`
        : `Ø${formatMmLabel(f.diameterMm)} T${formatMmLabel(f.depthMm)}`;

      if (isBroad) {
        const [cx, cy] = mapPlan(f.uMm, f.vMm);
        // Through/blind circle in Draufsicht
        ctx.save();
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Countersink outer circle
        if (csRPx > rPx) {
          ctx.strokeStyle = f.entryFace === "Unterseite" ? "#64748b" : "#0369a1";
          ctx.lineWidth = 1.6;
          if (f.entryFace === "Unterseite") ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.arc(cx, cy, csRPx, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();

        drawCenteredCrosshair(ctx, cx, cy, Math.max(rPx, csRPx));
        badgePlacements.push({
          x: cx + Math.max(rPx, csRPx) + 18,
          y: cy - Math.max(rPx, csRPx) - 10,
          code: `${f.code} ${boreTagText}`,
        });

        const csOffsetW =
          csRPx > rPx && f.countersinkDepthMm
            ? Math.min(spec.thicknessMm * 0.6, f.countersinkDepthMm)
            : 0;
        const fallbackTopW = f.isThrough
          ? f.entryFace === "Oberseite"
            ? Math.max(0, spec.thicknessMm - csOffsetW)
            : spec.thicknessMm
          : f.entryFace === "Unterseite"
          ? Math.min(spec.thicknessMm, f.depthMm)
          : spec.thicknessMm;
        const fallbackBotW = f.isThrough
          ? f.entryFace === "Unterseite"
            ? Math.min(spec.thicknessMm, csOffsetW)
            : 0
          : f.entryFace === "Unterseite"
          ? 0
          : Math.max(0, spec.thicknessMm - f.depthMm);

        const wTop =
          f.wMaxMm !== undefined && f.wMinMm !== undefined && !f.isThrough
            ? Math.min(spec.thicknessMm, f.wMaxMm)
            : fallbackTopW;
        const wBot =
          f.wMaxMm !== undefined && f.wMinMm !== undefined && !f.isThrough
            ? Math.max(0, f.wMinMm)
            : fallbackBotW;

        // 1. Vorderansicht (U × W): dashed hidden bore + V-funnel countersink + centerline
        const [fx] = mapFront(f.uMm, 0);
        const [, yTop] = mapFront(f.uMm, wTop);
        const [, yBot] = mapFront(f.uMm, wBot);

        ctx.save();
        ctx.strokeStyle = "#0369a1";
        ctx.lineWidth = 1.7;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(fx - rPx, yTop);
        ctx.lineTo(fx - rPx, yBot);
        ctx.moveTo(fx + rPx, yTop);
        ctx.lineTo(fx + rPx, yBot);
        if (!f.isThrough) {
          const capY = f.entryFace === "Unterseite" ? yTop : yBot;
          ctx.moveTo(fx - rPx, capY);
          ctx.lineTo(fx + rPx, capY);
        }
        ctx.stroke();

        if (csRPx > rPx && f.countersinkDepthMm) {
          const conePx = Math.max(4, f.countersinkDepthMm * scale);
          const isBot = f.entryFace === "Unterseite";
          const yRim = isBot ? frontY + thickPx : frontY;
          const yNeck = isBot ? yRim - conePx : yRim + conePx;
          ctx.setLineDash([]);
          ctx.strokeStyle = "#0369a1";
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(fx - csRPx, yRim);
          ctx.lineTo(fx - rPx, yNeck);
          ctx.moveTo(fx + csRPx, yRim);
          ctx.lineTo(fx + rPx, yNeck);
          ctx.stroke();
        }
        // Centerline in Vorderansicht
        ctx.setLineDash([7, 3, 2, 3]);
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(fx, frontY - 6);
        ctx.lineTo(fx, frontY + thickPx + 6);
        ctx.stroke();

        if (!f.isThrough) {
          const depthTxt = `T${formatMmLabel(f.depthMm)}`;
          const tagX = fx + rPx + 6;
          const tagY = (yTop + yBot) * 0.5;
          if (!placedFrontDepthTags.some((p) => Math.abs(p.x - tagX) < 52 && Math.abs(p.y - tagY) < 18)) {
            placedFrontDepthTags.push({ x: tagX, y: tagY });
            ctx.setLineDash([]);
            ctx.font = "700 13px 'IBM Plex Mono', monospace";
            const dtw = ctx.measureText(depthTxt).width + 8;
            ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
            ctx.fillRect(tagX, tagY - 9, dtw, 18);
            ctx.fillStyle = "#0369a1";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(depthTxt, tagX + 4, tagY + 0.5);
          }
        }
        ctx.restore();

        // 2. Stirnansicht (W × V): dashed hidden bore horizontally across thickness W!
        const [sxTop, sy] = mapSide(wTop, f.vMm);
        const [sxBot] = mapSide(wBot, f.vMm);
        ctx.save();
        ctx.strokeStyle = "#0369a1";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(sxBot, sy - rPx);
        ctx.lineTo(sxTop, sy - rPx);
        ctx.moveTo(sxBot, sy + rPx);
        ctx.lineTo(sxTop, sy + rPx);
        if (!f.isThrough) {
          const capX = f.entryFace === "Unterseite" ? sxTop : sxBot;
          ctx.moveTo(capX, sy - rPx);
          ctx.lineTo(capX, sy + rPx);
        }
        ctx.stroke();

        if (csRPx > rPx && f.countersinkDepthMm) {
          const conePx = Math.max(4, f.countersinkDepthMm * scale);
          const isBot = f.entryFace === "Unterseite";
          const xRim = isBot ? sideX : sideX + thickPx;
          const xNeck = isBot ? xRim + conePx : xRim - conePx;
          ctx.setLineDash([6, 4]);
          ctx.strokeStyle = "#0369a1";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(xRim, sy - csRPx);
          ctx.lineTo(xNeck, sy - rPx);
          ctx.moveTo(xRim, sy + csRPx);
          ctx.lineTo(xNeck, sy + rPx);
          ctx.stroke();
        }

        // Centerline across Stirnansicht
        ctx.setLineDash([7, 3, 2, 3]);
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sideX - 6, sy);
        ctx.lineTo(sideX + thickPx + 6, sy);
        ctx.stroke();
        ctx.restore();

        const boreDiaMm = f.diameterMm ?? 0;
        const calloutTxt = f.countersinkDiaMm
          ? `${f.code}: Ø${formatMmLabel(boreDiaMm)} / Senk.Ø${formatMmLabel(f.countersinkDiaMm)} ${f.isThrough ? "Durchg." : `T${formatMmLabel(f.depthMm)}`}`
          : `${f.code}: Ø${formatMmLabel(boreDiaMm)} ${f.isThrough ? "Durchg." : `T${formatMmLabel(f.depthMm)}`}`;
        if (!stirnCallouts.some((c) => Math.abs(c.targetY - sy) < 4 && c.label.includes(`Ø${formatMmLabel(boreDiaMm)}`))) {
          stirnCallouts.push({
            targetX: sideX + thickPx,
            targetY: sy,
            label: calloutTxt,
            color: "#0369a1",
          });
        }
        if (!f.isThrough) {
          const dKey = `${Math.round(wBot * 2)}:${Math.round(wTop * 2)}:${Math.round(f.depthMm * 2)}`;
          if (!seenStirnDepthKeys.has(dKey)) {
            seenStirnDepthKeys.add(dKey);
            stirnDepthDims.push({
              wStart: f.entryFace === "Unterseite" ? 0 : spec.thicknessMm,
              wEnd: f.entryFace === "Unterseite" ? wTop : wBot,
              label: `${f.code}: T${formatMmLabel(f.depthMm)} mm`,
              vAnchor: 0,
            });
          }
        }
      } else if (isEndU) {
        // End-grain bore along U -> circle in Stirnansicht, dashed hidden lines in Draufsicht & Vorderansicht!
        const [sx, sy] = mapSide(f.wMm, f.vMm);
        ctx.save();
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#0369a1";
        ctx.lineWidth = 2.0;
        if (f.entryFace === "Stirnseite L" && !f.isThrough) {
          ctx.setLineDash([6, 4]);
        }
        ctx.beginPath();
        ctx.arc(sx, sy, rPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        drawCenteredCrosshair(ctx, sx, sy, rPx);

        const isLeft = f.entryFace === "Stirnseite L";
        const u0 =
          f.uMinMm !== undefined && f.uMaxMm !== undefined
            ? f.uMinMm
            : isLeft
            ? 0
            : Math.max(0, spec.lengthMm - f.depthMm);
        const u1 =
          f.uMinMm !== undefined && f.uMaxMm !== undefined
            ? f.uMaxMm
            : isLeft
            ? Math.min(spec.lengthMm, f.depthMm)
            : spec.lengthMm;

        // Draufsicht hidden cylinder
        const [px0, py] = mapPlan(u0, f.vMm);
        const [px1] = mapPlan(u1, f.vMm);
        ctx.save();
        ctx.strokeStyle = "#0369a1";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(px0, py - rPx);
        ctx.lineTo(px1, py - rPx);
        ctx.moveTo(px0, py + rPx);
        ctx.lineTo(px1, py + rPx);
        if (!f.isThrough) {
          const capX = isLeft ? px1 : px0;
          ctx.moveTo(capX, py - rPx);
          ctx.lineTo(capX, py + rPx);
        }
        ctx.stroke();
        ctx.setLineDash([7, 3, 2, 3]);
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(px0 - 5, py);
        ctx.lineTo(px1 + 5, py);
        ctx.stroke();
        ctx.restore();

        // Vorderansicht (U × W) hidden cylinder along U
        const [fx0, fy] = mapFront(u0, f.wMm);
        const [fx1] = mapFront(u1, f.wMm);
        ctx.save();
        ctx.strokeStyle = "#0369a1";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(fx0, fy - rPx);
        ctx.lineTo(fx1, fy - rPx);
        ctx.moveTo(fx0, fy + rPx);
        ctx.lineTo(fx1, fy + rPx);
        if (!f.isThrough) {
          const capFx = isLeft ? fx1 : fx0;
          ctx.moveTo(capFx, fy - rPx);
          ctx.lineTo(capFx, fy + rPx);
        }
        ctx.stroke();
        ctx.setLineDash([7, 3, 2, 3]);
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(fx0 - 5, fy);
        ctx.lineTo(fx1 + 5, fy);
        ctx.stroke();
        ctx.restore();

        badgePlacements.push({
          x: (px0 + px1) * 0.5,
          y: py - rPx - 14,
          code: `${f.code} ${boreTagText}`,
        });
        stirnCallouts.push({
          targetX: sx + rPx,
          targetY: sy,
          label: `${f.code}: Ø${formatMmLabel(f.diameterMm)} ${f.isThrough ? "Durchg." : `T${formatMmLabel(f.depthMm)} (${isLeft ? "L" : "R"})`}`,
          color: "#0369a1",
        });
        if (!f.isThrough) {
          const eKey = `${isLeft ? "L" : "R"}:${Math.round(f.depthMm * 2)}`;
          if (!seenEndDepthKeys.has(eKey)) {
            seenEndDepthKeys.add(eKey);
            endDepthDims.push({
              uStart: u0,
              uEnd: u1,
              label: `${f.code}: T${formatMmLabel(f.depthMm)} mm`,
              wAnchor: f.wMm,
            });
          }
        }
      } else if (isEdgeV) {
        const isBottom = f.entryFace === "Kante U";
        const v0 =
          f.vMinMm !== undefined && f.vMaxMm !== undefined
            ? f.vMinMm
            : isBottom
            ? 0
            : Math.max(0, spec.widthMm - f.depthMm);
        const v1 =
          f.vMinMm !== undefined && f.vMaxMm !== undefined
            ? f.vMaxMm
            : isBottom
            ? Math.min(spec.widthMm, f.depthMm)
            : spec.widthMm;

        // 1. Draufsicht hidden cylinder
        const [px, py0] = mapPlan(f.uMm, v0);
        const [, py1] = mapPlan(f.uMm, v1);
        ctx.save();
        ctx.strokeStyle = "#0369a1";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(px - rPx, py0);
        ctx.lineTo(px - rPx, py1);
        ctx.moveTo(px + rPx, py0);
        ctx.lineTo(px + rPx, py1);
        if (!f.isThrough) {
          const capPy = isBottom ? py1 : py0;
          ctx.moveTo(px - rPx, capPy);
          ctx.lineTo(px + rPx, capPy);
        }
        ctx.stroke();
        ctx.setLineDash([7, 3, 2, 3]);
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(px, Math.max(py0, py1) + 5);
        ctx.lineTo(px, Math.min(py0, py1) - 5);
        ctx.stroke();
        ctx.restore();

        // 2. Vorderansicht (U × W) bore circle
        const [fx, fw] = mapFront(f.uMm, f.wMm);
        ctx.save();
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#0369a1";
        ctx.lineWidth = 1.9;
        if (!isBottom && !f.isThrough) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(fx, fw, rPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        drawCenteredCrosshair(ctx, fx, fw, rPx);

        // 3. Stirnansicht (W × V) vertical dashed hidden cylinder!
        const [sx, sy0] = mapSide(f.wMm, v0);
        const [, sy1] = mapSide(f.wMm, v1);
        ctx.save();
        ctx.strokeStyle = "#0369a1";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(sx - rPx, sy0);
        ctx.lineTo(sx - rPx, sy1);
        ctx.moveTo(sx + rPx, sy0);
        ctx.lineTo(sx + rPx, sy1);
        if (!f.isThrough) {
          const capSy = isBottom ? sy1 : sy0;
          ctx.moveTo(sx - rPx, capSy);
          ctx.lineTo(sx + rPx, capSy);
        }
        ctx.stroke();
        ctx.setLineDash([7, 3, 2, 3]);
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sx, Math.max(sy0, sy1) + 5);
        ctx.lineTo(sx, Math.min(sy0, sy1) - 5);
        ctx.stroke();
        ctx.restore();

        badgePlacements.push({
          x: px + rPx + 18,
          y: (py0 + py1) * 0.5,
          code: `${f.code} ${boreTagText}`,
        });
        stirnCallouts.push({
          targetX: sx + rPx,
          targetY: (sy0 + sy1) * 0.5,
          label: `${f.code}: Ø${formatMmLabel(f.diameterMm)} ${f.isThrough ? "Durchg." : `T${formatMmLabel(f.depthMm)}`}`,
          color: "#0369a1",
        });
        if (!f.isThrough) {
          const vKey = `${isBottom ? "U" : "O"}:${Math.round(f.depthMm * 2)}`;
          if (!seenEdgeDepthKeys.has(vKey)) {
            seenEdgeDepthKeys.add(vKey);
            edgeDepthDims.push({
              vStart: isBottom ? 0 : spec.widthMm,
              vEnd: isBottom ? v1 : v0,
              label: `T${formatMmLabel(f.depthMm)} mm`,
              wAnchor: f.wMm,
            });
          }
        }
      }
    } else {
      // Slot / pocket
      const hw = Math.max(4, (f.uSizeMm * 0.5) * scale);
      const hh = Math.max(4, (f.vSizeMm * 0.5) * scale);
      const [cx, cy] = mapPlan(f.uMm, f.vMm);
      ctx.save();
      ctx.fillStyle = "rgba(14, 165, 233, 0.14)";
      ctx.strokeStyle = "#0369a1";
      ctx.lineWidth = 2.0;
      if (!isBroad) ctx.setLineDash([6, 4]);
      const rad = f.kind === "slot" ? Math.min(hw, hh) : 2;
      ctx.beginPath();
      ctx.roundRect(cx - hw, cy - hh, hw * 2, hh * 2, rad);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      drawCenteredCrosshair(ctx, cx, cy, Math.max(hw, hh));
      badgePlacements.push({ x: cx + hw + 18, y: cy - hh - 10, code: f.code });

      // Dashed pocket representation in Stirnansicht
      if (isBroad && f.wMinMm !== undefined && f.wMaxMm !== undefined) {
        const [sx0, sy0] = mapSide(f.wMinMm, f.vMm - f.vSizeMm * 0.5);
        const [sx1, sy1] = mapSide(f.wMaxMm, f.vMm + f.vSizeMm * 0.5);
        ctx.save();
        ctx.strokeStyle = "#0369a1";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(
          Math.min(sx0, sx1),
          Math.min(sy0, sy1),
          Math.max(2, Math.abs(sx1 - sx0)),
          Math.max(2, Math.abs(sy1 - sy0))
        );
        ctx.restore();
      }
    }
  }

  // Render collision-nudged feature badges
  const placedBadges: { x: number; y: number }[] = [];
  for (const b of badgePlacements) {
    let bx = b.x;
    let by = b.y;
    for (let attempt = 0; attempt < 8; attempt++) {
      const collides = placedBadges.some(
        (p) => Math.abs(p.x - bx) < 92 && Math.abs(p.y - by) < 24
      );
      if (!collides) break;
      by -= 26;
    }
    placedBadges.push({ x: bx, y: by });
    drawBadge(ctx, bx, by, b.code);
  }

  // Render Stirnansicht hole diameter & depth callouts to the right of Stirnansicht (staggered cleanly without overlap)
  if (stirnCallouts.length > 0) {
    stirnCallouts.sort((a, b) => a.targetY - b.targetY);
    const maxCalloutRight = rightColX - 24;
    const baseLabelX = sideX + thickPx + (edgeDepthDims.length > 0 ? 78 : 26);
    let lastLabelY = -Infinity;
    for (const sc of stirnCallouts) {
      let ly = sc.targetY;
      if (ly < lastLabelY + 28) {
        ly = lastLabelY + 28;
      }
      lastLabelY = ly;
      ctx.save();
      ctx.font = "700 14px 'IBM Plex Mono', monospace";
      const tw = ctx.measureText(sc.label).width + 12;
      const boxX = Math.max(sideX + thickPx + 8, Math.min(baseLabelX, maxCalloutRight - tw));

      ctx.strokeStyle = sc.color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(sc.targetX, sc.targetY);
      ctx.lineTo(Math.max(sc.targetX + 4, boxX - 6), ly);
      ctx.lineTo(boxX, ly);
      ctx.stroke();

      ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
      ctx.fillRect(boxX, ly - 11, tw, 22);
      ctx.strokeStyle = sc.color;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(boxX, ly - 11, tw, 22);
      ctx.fillStyle = sc.color;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(sc.label, boxX + 6, ly + 0.5);
      ctx.restore();
    }
  }

  // Render Stirnansicht blind-hole depth dimensions (T...) and W-thickness coordinates directly below Stirnansicht
  {
    const [, sideBotY] = mapSide(0, 0);
    let stirnTrack = 0;
    for (const sd of stirnDepthDims.slice(0, 4)) {
      const [sx1] = mapSide(sd.wStart, 0);
      const [sx2] = mapSide(sd.wEnd, 0);
      drawDimLine2D(
        ctx,
        Math.min(sx1, sx2),
        sideBotY,
        Math.max(sx1, sx2),
        sideBotY,
        34 + stirnTrack * 36,
        "horizontal",
        sd.label,
        "#0369a1"
      );
      stirnTrack++;
    }
    for (const wPos of uniqueWs.slice(0, 3)) {
      const [wx0] = mapSide(0, 0);
      const [wx1] = mapSide(wPos, 0);
      drawDimLine2D(
        ctx,
        wx0,
        sideBotY,
        wx1,
        sideBotY,
        34 + stirnTrack * 36,
        "horizontal",
        `W ${formatMmLabel(wPos)}`,
        "#0369a1"
      );
      stirnTrack++;
    }
    // Overall Thickness dimension directly on Stirnansicht
    drawDimLine2D(
      ctx,
      sideX,
      sideBotY,
      sideX + thickPx,
      sideBotY,
      34 + stirnTrack * 36 + (stirnTrack > 0 ? 8 : 0),
      "horizontal",
      `${formatMmLabel(spec.thicknessMm)} mm`,
      "#0f172a"
    );
    // Vertical blind-hole depth dimensions for edge-drilled (isEdgeV) blind holes
    edgeDepthDims.slice(0, 3).forEach((ed, idx) => {
      const [, yA] = mapSide(0, ed.vStart);
      const [, yB] = mapSide(0, ed.vEnd);
      drawDimLine2D(
        ctx,
        sideX + thickPx,
        Math.max(yA, yB),
        sideX + thickPx,
        Math.min(yA, yB),
        28 + idx * 36,
        "vertical",
        ed.label,
        "#0369a1"
      );
    });
    // End-grain (isEndU) blind-hole depth dimensions along Vorderansicht
    endDepthDims.slice(0, 3).forEach((ed, idx) => {
      const [fxA] = mapFront(ed.uStart, 0);
      const [fxB] = mapFront(ed.uEnd, 0);
      drawDimLine2D(
        ctx,
        Math.min(fxA, fxB),
        frontY + thickPx,
        Math.max(fxA, fxB),
        frontY + thickPx,
        32 + idx * 34,
        "horizontal",
        ed.label,
        "#0369a1"
      );
    });
  }

  // Ordinate / Chain Dimensions along Bottom (U) and Left (V) — NEVER truncate features!
  const [xOrigin] = mapPlan(0, 0);
  const [xRight, yBot] = mapPlan(spec.lengthMm, 0);
  const [, yTop] = mapPlan(0, spec.widthMm);

  if (!useChainU) {
    uniqueUs.forEach((u, idx) => {
      const [xu] = mapPlan(u, 0);
      drawDimLine2D(
        ctx,
        xOrigin,
        yBot,
        xu,
        yBot,
        36 + idx * 38,
        "horizontal",
        `${formatMmLabel(u)}`,
        "#0369a1"
      );
    });
    drawDimLine2D(
      ctx,
      xOrigin,
      yBot,
      xRight,
      yBot,
      46 + uniqueUs.length * 38,
      "horizontal",
      `${formatMmLabel(spec.lengthMm)} mm`,
      "#0f172a"
    );
  } else {
    const chainPts = [0, ...uniqueUs, spec.lengthMm];
    for (let k = 0; k < chainPts.length - 1; k++) {
      const uA = chainPts[k];
      const uB = chainPts[k + 1];
      const delta = uB - uA;
      if (delta < 0.4) continue;
      const [xa] = mapPlan(uA, 0);
      const [xb] = mapPlan(uB, 0);
      const trackOffset = k % 2 === 0 ? 38 : 78;
      drawDimLine2D(
        ctx,
        xa,
        yBot,
        xb,
        yBot,
        trackOffset,
        "horizontal",
        `${formatMmLabel(delta)}`,
        "#0369a1"
      );
    }
    drawDimLine2D(
      ctx,
      xOrigin,
      yBot,
      xRight,
      yBot,
      126,
      "horizontal",
      `${formatMmLabel(spec.lengthMm)} mm`,
      "#0f172a"
    );
  }

  if (!useChainV) {
    uniqueVs.forEach((v, idx) => {
      const [, yv] = mapPlan(0, v);
      drawDimLine2D(
        ctx,
        xOrigin,
        yBot,
        xOrigin,
        yv,
        -(36 + idx * 42),
        "vertical",
        `${formatMmLabel(v)}`,
        "#0369a1"
      );
    });
    drawDimLine2D(
      ctx,
      xOrigin,
      yBot,
      xOrigin,
      yTop,
      -(46 + uniqueVs.length * 42),
      "vertical",
      `${formatMmLabel(spec.widthMm)} mm`,
      "#0f172a"
    );
  } else {
    const chainVs = [0, ...uniqueVs, spec.widthMm];
    for (let k = 0; k < chainVs.length - 1; k++) {
      const vA = chainVs[k];
      const vB = chainVs[k + 1];
      const delta = vB - vA;
      if (delta < 0.4) continue;
      const [, ya] = mapPlan(0, vA);
      const [, yb] = mapPlan(0, vB);
      const trackOffset = k % 2 === 0 ? -38 : -84;
      drawDimLine2D(
        ctx,
        xOrigin,
        ya,
        xOrigin,
        yb,
        trackOffset,
        "vertical",
        `${formatMmLabel(delta)}`,
        "#0369a1"
      );
    }
    drawDimLine2D(
      ctx,
      xOrigin,
      yBot,
      xOrigin,
      yTop,
      -138,
      "vertical",
      `${formatMmLabel(spec.widthMm)} mm`,
      "#0f172a"
    );
  }

  // Render Schrägschnitt (bevel/miter) edge dimensions & angle callouts across all 3 orthographic views
  if (spec.bevelCuts.length > 0) {
    const drawAngleArcBadge = (
      vx: number,
      vy: number,
      ang1: number,
      ang2: number,
      degLabel: string
    ) => {
      let a1 = ang1;
      let a2 = ang2;
      let diff = a2 - a1;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > Math.PI * 0.96 || Math.abs(diff) < 0.03) return;
      const rArc = 24;
      ctx.save();
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(vx, vy, rArc, a1, a1 + diff, diff < 0);
      ctx.stroke();
      const midA = a1 + diff * 0.5;
      const lx = vx + Math.cos(midA) * (rArc + 20);
      const ly = vy + Math.sin(midA) * (rArc + 20);
      ctx.font = "700 15px 'IBM Plex Mono', monospace";
      const tw = ctx.measureText(degLabel).width + 10;
      ctx.fillStyle = "rgba(255, 251, 235, 0.94)";
      ctx.fillRect(lx - tw * 0.5, ly - 10, tw, 20);
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(lx - tw * 0.5, ly - 10, tw, 20);
      ctx.fillStyle = "#92400e";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(degLabel, lx, ly + 0.5);
      ctx.restore();
    };

    const uvBevels = spec.bevelCuts.filter(
      (b) => b.plane === "UV" && b.uAtMinCross !== undefined && b.uAtMaxCross !== undefined
    );
    if (uvBevels.length > 0) {
      let uBotLeft = 0;
      let uBotRight = spec.lengthMm;
      let uTopLeft = 0;
      let uTopRight = spec.lengthMm;
      for (const bc of uvBevels) {
        if ((bc.uMin + bc.uMax) * 0.5 <= spec.lengthMm * 0.5) {
          uBotLeft = Math.max(uBotLeft, bc.uAtMinCross!);
          uTopLeft = Math.max(uTopLeft, bc.uAtMaxCross!);
        } else {
          uBotRight = Math.min(uBotRight, bc.uAtMinCross!);
          uTopRight = Math.min(uTopRight, bc.uAtMaxCross!);
        }
      }

      const topSpan = uTopRight - uTopLeft;
      const botSpan = uBotRight - uBotLeft;
      if (Math.abs(topSpan - spec.lengthMm) > 1.2 && topSpan > 2) {
        const [tx1, ty1] = mapPlan(uTopLeft, spec.widthMm);
        const [tx2, ty2] = mapPlan(uTopRight, spec.widthMm);
        drawDimLine2D(ctx, tx1, ty1, tx2, ty2, -32, "horizontal", `${formatMmLabel(topSpan)} mm`, "#b45309");
      }
      if (uTopLeft > 1.2 && Math.abs(topSpan - spec.lengthMm) > 1.2) {
        const [ox0] = mapPlan(0, spec.widthMm);
        const [ox1, oy1] = mapPlan(uTopLeft, spec.widthMm);
        drawDimLine2D(ctx, ox0, oy1, ox1, oy1, -68, "horizontal", `${formatMmLabel(uTopLeft)}`, "#b45309");
      }
      if (Math.abs(botSpan - spec.lengthMm) > 1.2 && botSpan > 2) {
        const [bx1, by1] = mapPlan(uBotLeft, 0);
        const [bx2, by2] = mapPlan(uBotRight, 0);
        const baseY = useChainU ? 162 : 84 + uniqueUs.length * 38;
        drawDimLine2D(ctx, bx1, by1, bx2, by2, baseY, "horizontal", `${formatMmLabel(botSpan)} mm`, "#b45309");
      }
    }

    const uwBevels = spec.bevelCuts.filter(
      (b) => b.plane === "UW" && b.uAtMinCross !== undefined && b.uAtMaxCross !== undefined
    );
    if (uwBevels.length > 0) {
      let uW0Left = 0;
      let uW0Right = spec.lengthMm;
      let uWDLeft = 0;
      let uWDRight = spec.lengthMm;
      for (const bc of uwBevels) {
        if ((bc.uMin + bc.uMax) * 0.5 <= spec.lengthMm * 0.5) {
          uW0Left = Math.max(uW0Left, bc.uAtMinCross!);
          uWDLeft = Math.max(uWDLeft, bc.uAtMaxCross!);
        } else {
          uW0Right = Math.min(uW0Right, bc.uAtMinCross!);
          uWDRight = Math.min(uWDRight, bc.uAtMaxCross!);
        }
      }
      const w0Span = uW0Right - uW0Left;
      const wDSpan = uWDRight - uWDLeft;
      if (Math.abs(w0Span - spec.lengthMm) > 1.2 && w0Span > 2) {
        const [fx1, fy1] = mapFront(uW0Left, 0);
        const [fx2, fy2] = mapFront(uW0Right, 0);
        drawDimLine2D(ctx, fx1, fy1, fx2, fy2, 34, "horizontal", `${formatMmLabel(w0Span)} mm`, "#b45309");
      }
      if (Math.abs(wDSpan - spec.lengthMm) > 1.2 && wDSpan > 2) {
        const [fx1, fy1] = mapFront(uWDLeft, spec.thicknessMm);
        const [fx2, fy2] = mapFront(uWDRight, spec.thicknessMm);
        drawDimLine2D(ctx, fx1, fy1, fx2, fy2, -32, "horizontal", `${formatMmLabel(wDSpan)} mm`, "#b45309");
      }
    }

    for (const bc of spec.bevelCuts) {
      if (bc.plane === "UV") {
        const [ax, ay] = mapPlan(bc.pStartUVW.x, bc.pStartUVW.y);
        const [bx, by] = mapPlan(bc.pEndUVW.x, bc.pEndUVW.y);
        const cutAng = Math.atan2(by - ay, bx - ax);
        const inwardDir = (bc.uMin + bc.uMax) * 0.5 > spec.lengthMm * 0.5 ? Math.PI : 0;
        drawAngleArcBadge(ax, ay, cutAng, inwardDir, `${formatMmLabel(bc.angleDeg)}°`);
      } else if (bc.plane === "UW") {
        const [ax, ay] = mapFront(bc.pStartUVW.x, bc.pStartUVW.z);
        const [bx, by] = mapFront(bc.pEndUVW.x, bc.pEndUVW.z);
        const cutAng = Math.atan2(by - ay, bx - ax);
        const inwardDir = (bc.uMin + bc.uMax) * 0.5 > spec.lengthMm * 0.5 ? Math.PI : 0;
        drawAngleArcBadge(ax, ay, cutAng, inwardDir, `${formatMmLabel(bc.angleDeg)}°`);
      } else if (bc.plane === "VW") {
        const [ax, ay] = mapSide(bc.pStartUVW.z, bc.pStartUVW.y);
        const [bx, by] = mapSide(bc.pEndUVW.z, bc.pEndUVW.y);
        const cutAng = Math.atan2(by - ay, bx - ax);
        const inwardDir = Math.PI * 0.5;
        drawAngleArcBadge(ax, ay, cutAng, inwardDir, `${formatMmLabel(bc.angleDeg)}°`);
      }
    }
  }

  // Project any explicit user distance dimensions (`Abstand` / `Maßband`) matching this component/solid
  // Note: ALL `doc.dimensions` store world-space endpoints (d.p1, d.p2), so ALWAYS un-transform by instance offset/axes when mapping to component UVW!
  const userDims = getUserDistanceDimensions(doc);
  if (userDims.length > 0) {
    const defInsts = doc.componentInstances.filter(
      (i) => !i.hidden && i.definitionId === spec.targetKey
    );
    const axisValLocal = (p: CadVec3, idx: 0 | 1 | 2) =>
      idx === 0 ? p.x : idx === 1 ? p.y : p.z;
    const toUVW = (pLocal: CadVec3): CadVec3 => ({
      x: axisValLocal(pLocal, spec.uAxisIdx) - spec.localMinUVW[0],
      y: axisValLocal(pLocal, spec.vAxisIdx) - spec.localMinUVW[1],
      z: axisValLocal(pLocal, spec.wAxisIdx) - spec.localMinUVW[2],
    });
    const inPartRange = (u: number, v: number, w: number) =>
      u >= -40 &&
      u <= spec.lengthMm + 40 &&
      v >= -40 &&
      v <= spec.widthMm + 40 &&
      w >= -40 &&
      w <= spec.thicknessMm + 40;

    let userDimTrack = 0;
    for (const d of userDims) {
      const matchesDef = d.componentDefId === spec.targetKey;
      if (d.componentDefId && !matchesDef) continue;

      let uvw1: CadVec3 | null = null;
      let uvw2: CadVec3 | null = null;

      if (defInsts.length === 0) {
        const c1 = toUVW(d.p1);
        const c2 = toUVW(d.p2);
        if (matchesDef || (inPartRange(c1.x, c1.y, c1.z) && inPartRange(c2.x, c2.y, c2.z))) {
          uvw1 = c1;
          uvw2 = c2;
        }
      } else {
        const anchorInstId =
          (d.p1Anchor && "instanceId" in d.p1Anchor ? d.p1Anchor.instanceId : undefined) ??
          (d.p2Anchor && "instanceId" in d.p2Anchor ? d.p2Anchor.instanceId : undefined);
        const orderedInsts = anchorInstId
          ? [
              ...defInsts.filter((i) => i.id === anchorInstId),
              ...defInsts.filter((i) => i.id !== anchorInstId),
            ]
          : defInsts;
        for (const inst of orderedInsts) {
          const ax = normalizeComponentAxes(inst.axes);
          const c1 = toUVW(compWorldToLocal(d.p1, inst.offset, ax));
          const c2 = toUVW(compWorldToLocal(d.p2, inst.offset, ax));
          if (inPartRange(c1.x, c1.y, c1.z) && inPartRange(c2.x, c2.y, c2.z)) {
            uvw1 = c1;
            uvw2 = c2;
            break;
          }
        }
        // Fallback if dimension belongs explicitly to this defId: check raw local coords (just in case legacy local dim exists)
        if (!uvw1 && matchesDef) {
          const raw1 = toUVW(d.p1);
          const raw2 = toUVW(d.p2);
          if (inPartRange(raw1.x, raw1.y, raw1.z) && inPartRange(raw2.x, raw2.y, raw2.z)) {
            uvw1 = raw1;
            uvw2 = raw2;
          }
        }
      }

      if (!uvw1 || !uvw2) continue;

      const du = Math.abs(uvw2.x - uvw1.x);
      const dv = Math.abs(uvw2.y - uvw1.y);
      const dw = Math.abs(uvw2.z - uvw1.z);
      const label = `${formatMmLabel(d.distanceMm)} mm`;
      const extraOff = 28 + (userDimTrack % 3) * 28;
      userDimTrack++;

      if (Math.hypot(du, dv) >= Math.max(2, dw * 0.7)) {
        const [px1, py1] = mapPlan(uvw1.x, uvw1.y);
        const [px2, py2] = mapPlan(uvw2.x, uvw2.y);
        const avgY = (py1 + py2) * 0.5;
        const planOff = avgY < planY + 26 ? 26 + (userDimTrack % 2) * 26 : -extraOff;
        drawAlignedDimLine2D(ctx, px1, py1, px2, py2, planOff, label, "#0f766e");
      } else if (Math.hypot(du, dw) >= Math.max(2, dv * 0.7)) {
        const [fx1, fy1] = mapFront(uvw1.x, uvw1.z);
        const [fx2, fy2] = mapFront(uvw2.x, uvw2.z);
        drawAlignedDimLine2D(ctx, fx1, fy1, fx2, fy2, extraOff, label, "#0f766e");
      } else if (Math.hypot(dw, dv) >= 2) {
        const [sx1, sy1] = mapSide(uvw1.z, uvw1.y);
        const [sx2, sy2] = mapSide(uvw2.z, uvw2.y);
        drawAlignedDimLine2D(ctx, sx1, sy1, sx2, sy2, -extraOff, label, "#0f766e");
      }
    }
  }

  // Thickness dimension on Vorderansicht
  drawDimLine2D(
    ctx,
    planX,
    frontY + thickPx,
    planX,
    frontY,
    -42,
    "vertical",
    `${formatMmLabel(spec.thicknessMm)} mm`,
    "#0f172a"
  );

  ctx.restore(); // end clipping guard for orthographic views

  // ======================== RIGHT PANEL: PART INFO + HOLE TABLE + TITLE BLOCK ========================
  // 1. Part Specification Box
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1.6;
  ctx.fillRect(rightColX, 54, rightColW, 196);
  ctx.strokeRect(rightColX, 54, rightColW, 196);

  ctx.fillStyle = "#0f172a";
  ctx.font = "700 22px 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`BAUTEIL: ${spec.title}`, rightColX + 18, 90);

  ctx.font = "500 18px 'Plus Jakarta Sans', sans-serif";
  ctx.fillStyle = "#334155";
  ctx.fillText(
    `Fertigmaß: ${formatMmLabel(spec.lengthMm)} × ${formatMmLabel(spec.widthMm)} × ${formatMmLabel(spec.thicknessMm)} mm`,
    rightColX + 18,
    126
  );
  ctx.fillText(
    `Rohmaß (Zuschnitt): ${formatMmLabel(spec.roughLengthMm)} × ${formatMmLabel(spec.roughWidthMm)} × ${formatMmLabel(spec.roughThicknessMm)} mm`,
    rightColX + 18,
    158
  );
  ctx.fillText(
    `Material: ${spec.materialLabel} · Stückzahl: ${spec.quantity} Stk.`,
    rightColX + 18,
    190
  );
  ctx.fillText(
    `Oberfläche: ${spec.surfaceFinishLabel} · Faser: ${spec.grainLabel}${
      spec.filletRadiiMm.length > 0
        ? ` · Radien: ${spec.filletRadiiMm.map((r) => `R${formatMmLabel(r)}`).join("/")}`
        : ""
    }`,
    rightColX + 18,
    222
  );

  // 2. Hole & Machining Table ("Bohr- & Frästabelle")
  const tableTop = 274;
  const titleBlockH = 220;
  const titleBlockY = H - 54 - titleBlockH;
  const tableMaxBottom = titleBlockY - 24;

  ctx.fillStyle = "#0f172a";
  ctx.font = "700 20px 'Plus Jakarta Sans', sans-serif";
  const totalMachCount = spec.features.length + spec.bevelCuts.length;
  ctx.fillText(
    `BOHR- & FRÄSTABELLE (${totalMachCount} Bearbeitungen)`,
    rightColX,
    tableTop
  );

  const cols = [
    { label: "Nr", x: rightColX, w: 60 },
    { label: "Typ", x: rightColX + 60, w: 220 },
    { label: "X (mm)", x: rightColX + 280, w: 92 },
    { label: "Y (mm)", x: rightColX + 372, w: 92 },
    { label: "Bearbeitung / Ø / Senkung", x: rightColX + 464, w: rightColW - 464 },
  ];

  const headerY = tableTop + 16;
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(rightColX, headerY, rightColW, 38);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 15px 'Plus Jakarta Sans', sans-serif";
  for (const c of cols) {
    ctx.fillText(c.label, c.x + 8, headerY + 24);
  }

  let rowY = headerY + 38;
  const rowH = 38;
  if (totalMachCount === 0) {
    ctx.fillStyle = "#64748b";
    ctx.font = "500 16px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText(
      "Keine Bohrungen, Schrägschnitte oder Fräsungen an diesem Bauteil vorhanden.",
      rightColX + 12,
      rowY + 26
    );
  } else {
    let rowIdx = 0;
    for (let i = 0; i < spec.features.length; i++) {
      if (rowY + rowH > tableMaxBottom) {
        ctx.fillStyle = "#64748b";
        ctx.font = "italic 15px 'Plus Jakarta Sans', sans-serif";
        ctx.fillText(
          `... und ${totalMachCount - rowIdx} weitere Bearbeitungen`,
          rightColX + 10,
          rowY + 22
        );
        break;
      }
      const f = spec.features[i];
      ctx.fillStyle = rowIdx % 2 === 0 ? "#ffffff" : "#f8fafc";
      ctx.fillRect(rightColX, rowY, rightColW, rowH);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(rightColX, rowY, rightColW, rowH);

      ctx.fillStyle = "#0369a1";
      ctx.font = "700 15px 'IBM Plex Mono', monospace";
      ctx.fillText(f.code, cols[0].x + 8, rowY + 24);

      ctx.fillStyle = "#0f172a";
      ctx.font = "600 15px 'Plus Jakarta Sans', sans-serif";
      const shortKind =
        f.kind === "countersink_bore"
          ? "Senkbohrung"
          : f.kind === "bore"
          ? "Durchgangsbohr."
          : f.kind === "blind_bore"
          ? "Sackloch"
          : f.kindLabel;
      ctx.fillText(shortKind, cols[1].x + 8, rowY + 24);

      ctx.font = "500 15px 'IBM Plex Mono', monospace";
      ctx.fillText(formatMmLabel(f.uMm), cols[2].x + 8, rowY + 24);
      ctx.fillText(formatMmLabel(f.vMm), cols[3].x + 8, rowY + 24);

      ctx.font = "500 14px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(f.summary.slice(0, 42), cols[4].x + 8, rowY + 24);
      rowY += rowH;
      rowIdx++;
    }
    for (const bc of spec.bevelCuts) {
      if (rowY + rowH > tableMaxBottom) break;
      ctx.fillStyle = rowIdx % 2 === 0 ? "#fffbeb" : "#fef3c7";
      ctx.fillRect(rightColX, rowY, rightColW, rowH);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(rightColX, rowY, rightColW, rowH);

      ctx.fillStyle = "#b45309";
      ctx.font = "700 15px 'IBM Plex Mono', monospace";
      ctx.fillText(bc.code, cols[0].x + 8, rowY + 24);

      ctx.fillStyle = "#0f172a";
      ctx.font = "600 15px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText("Schrägschnitt", cols[1].x + 8, rowY + 24);

      ctx.font = "500 15px 'IBM Plex Mono', monospace";
      ctx.fillText(`${formatMmLabel(bc.uMin)}..${formatMmLabel(bc.uMax)}`, cols[2].x + 8, rowY + 24);
      ctx.fillText(`${formatMmLabel(bc.vMin)}..${formatMmLabel(bc.vMax)}`, cols[3].x + 8, rowY + 24);

      ctx.font = "500 14px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(bc.summary.slice(0, 42), cols[4].x + 8, rowY + 24);
      rowY += rowH;
      rowIdx++;
    }
  }

  // 3. Technical Schriftfeld (Title Block)
  drawTitleBlock(ctx, rightColX, titleBlockY, rightColW, titleBlockH, {
    projectName: doc.projectName || "CAD-Projekt",
    partName: `${spec.title} (${spec.subtitle})`,
    scaleLabel: computeNiceScaleLabel(scale),
    material: spec.materialLabel,
    note: `Ursprung X=0, Y=0 jeweils links unten an Bauteilkante · Alle Maße in mm`,
  });
}

function renderAssemblySheet(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  doc: CadProjectDoc
) {
  const cutlist = generateCutlistReport(doc);
  const rightColX = 1480;
  const rightColW = W - 46 - rightColX;
  const maxDrawingRight = rightColX - 38;

  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rightColX - 16, 36);
  ctx.lineTo(rightColX - 16, H - 36);
  ctx.stroke();

  // Gather all visible primary solids in world space
  interface WorldBox {
    edges: {
      a: CadVec3;
      b: CadVec3;
      wn0?: CadVec3;
      wn1?: CadVec3;
      isCrease: boolean;
    }[];
  }
  const items: WorldBox[] = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const pushPt = (p: CadVec3) => {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (p.z > maxZ) maxZ = p.z;
  };

  for (const inst of doc.componentInstances) {
    if (inst.hidden) continue;
    const axes = normalizeComponentAxes(inst.axes);
    const childSolids = doc.solids.filter(
      (s) => !s.hidden && !s.isHole && s.componentDefId === inst.definitionId && !isHardwareSolid(s)
    );
    for (const cs of childSolids) {
      const { edges } = solidToPolygonsAndEdgesLocal(cs);
      const wEdges = edges.map((e) => {
        const a = compLocalToWorld(e.a, inst.offset, axes);
        const b = compLocalToWorld(e.b, inst.offset, axes);
        pushPt(a);
        pushPt(b);
        return {
          a,
          b,
          wn0: e.n0 ? compDirToWorld(e.n0, axes) : undefined,
          wn1: e.n1 ? compDirToWorld(e.n1, axes) : undefined,
          isCrease: e.isCrease,
        };
      });
      items.push({ edges: wEdges });
    }
  }
  for (const ls of doc.solids) {
    if (ls.hidden || ls.isHole || ls.componentDefId || isHardwareSolid(ls)) continue;
    const { edges } = solidToPolygonsAndEdgesLocal(ls);
    const wEdges = edges.map((e) => {
      pushPt(e.a);
      pushPt(e.b);
      return {
        a: e.a,
        b: e.b,
        wn0: e.n0,
        wn1: e.n1,
        isCrease: e.isCrease,
      };
    });
    items.push({ edges: wEdges });
  }

  const sizeX = Number.isFinite(minX) ? Math.max(10, maxX - minX) : 400;
  const sizeY = Number.isFinite(minY) ? Math.max(10, maxY - minY) : 300;
  const sizeZ = Number.isFinite(minZ) ? Math.max(10, maxZ - minZ) : 200;
  if (!Number.isFinite(minX)) {
    minX = 0; minY = 0; minZ = 0;
  }

  const padL = 148;
  const viewGap = 110;
  const x0 = 56 + padL;
  const availWGeo = maxDrawingRight - x0 - viewGap - 28;
  // Reserve 275 px for "SEITENANSICHT (Y-Z)" heading + right margin so nothing slides behind STÜCKLISTE
  const availWWithHeader = maxDrawingRight - x0 - viewGap - 275;
  const availH = H - 275 - viewGap;
  const scale = Math.min(
    availWGeo / Math.max(10, sizeX + sizeY),
    availWWithHeader / Math.max(10, sizeX),
    availH / Math.max(10, sizeY + sizeZ)
  );

  const topY = 112;
  const planH = sizeY * scale;
  const frontY = topY + planH + viewGap;
  const sideX = x0 + sizeX * scale + viewGap;

  // Hard clip guard so no orthographic geometry/dimension ever crosses into STÜCKLISTE
  ctx.save();
  ctx.beginPath();
  ctx.rect(40, 40, rightColX - 58, H - 80);
  ctx.clip();

  ctx.fillStyle = "#0f172a";
  ctx.font = "700 22px 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("GESAMTMODELL — DRAUFSICHT (X-Y)", x0, topY - 28);
  ctx.fillText("VORDERANSICHT (X-Z)", x0, frontY - 26);
  ctx.fillText("SEITENANSICHT (Y-Z)", sideX, frontY - 26);

  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1.9;
  for (const it of items) {
    for (const e of it.edges) {
      // Top (X, Y)
      if (e.isCrease || (e.wn0 && e.wn1 && isSilhouetteAxis(e.wn0.z, e.wn1.z))) {
        ctx.beginPath();
        ctx.moveTo(x0 + (e.a.x - minX) * scale, topY + planH - (e.a.y - minY) * scale);
        ctx.lineTo(x0 + (e.b.x - minX) * scale, topY + planH - (e.b.y - minY) * scale);
        ctx.stroke();
      }

      // Front (X, Z)
      if (e.isCrease || (e.wn0 && e.wn1 && isSilhouetteAxis(e.wn0.y, e.wn1.y))) {
        ctx.beginPath();
        ctx.moveTo(x0 + (e.a.x - minX) * scale, frontY + sizeZ * scale - (e.a.z - minZ) * scale);
        ctx.lineTo(x0 + (e.b.x - minX) * scale, frontY + sizeZ * scale - (e.b.z - minZ) * scale);
        ctx.stroke();
      }

      // Side (Y, Z)
      if (e.isCrease || (e.wn0 && e.wn1 && isSilhouetteAxis(e.wn0.x, e.wn1.x))) {
        ctx.beginPath();
        ctx.moveTo(sideX + (e.a.y - minY) * scale, frontY + sizeZ * scale - (e.a.z - minZ) * scale);
        ctx.lineTo(sideX + (e.b.y - minY) * scale, frontY + sizeZ * scale - (e.b.z - minZ) * scale);
        ctx.stroke();
      }
    }
  }

  drawDimLine2D(ctx, x0, topY + planH, x0 + sizeX * scale, topY + planH, 42, "horizontal", `${formatMmLabel(sizeX)} mm`);
  drawDimLine2D(ctx, x0, topY + planH, x0, topY, -46, "vertical", `${formatMmLabel(sizeY)} mm`);
  drawDimLine2D(ctx, x0, frontY + sizeZ * scale, x0, frontY, -46, "vertical", `${formatMmLabel(sizeZ)} mm`);

  // Project ALL user-drawn distance dimensions (`Abstand` / `Maßband`) onto Assembly Views
  // Note: doc.dimensions stores p1/p2 directly in world coordinates — NEVER re-transform by component instance offset!
  const assemblyUserDims = getUserDistanceDimensions(doc);
  if (assemblyUserDims.length > 0) {
    const worldDims: Array<{ p1: CadVec3; p2: CadVec3; distanceMm: number }> = [];
    const seenDimKeys = new Set<string>();
    const pushWorldDim = (p1: CadVec3, p2: CadVec3, distanceMm: number) => {
      const k1 = `${Math.round(p1.x)}_${Math.round(p1.y)}_${Math.round(p1.z)}`;
      const k2 = `${Math.round(p2.x)}_${Math.round(p2.y)}_${Math.round(p2.z)}`;
      const key = k1 < k2 ? `${k1}::${k2}` : `${k2}::${k1}`;
      if (seenDimKeys.has(key)) return;
      seenDimKeys.add(key);
      worldDims.push({ p1, p2, distanceMm });
    };

    for (const d of assemblyUserDims) {
      pushWorldDim(d.p1, d.p2, d.distanceMm);
    }

    const mapTop = (p: CadVec3): [number, number] => [
      x0 + (p.x - minX) * scale,
      topY + planH - (p.y - minY) * scale,
    ];
    const mapFrontAsm = (p: CadVec3): [number, number] => [
      x0 + (p.x - minX) * scale,
      frontY + sizeZ * scale - (p.z - minZ) * scale,
    ];
    const mapSideAsm = (p: CadVec3): [number, number] => [
      sideX + (p.y - minY) * scale,
      frontY + sizeZ * scale - (p.z - minZ) * scale,
    ];

    let trackIdx = 0;
    for (const wd of worldDims) {
      const dx = Math.abs(wd.p2.x - wd.p1.x);
      const dy = Math.abs(wd.p2.y - wd.p1.y);
      const dz = Math.abs(wd.p2.z - wd.p1.z);
      const label = `${formatMmLabel(wd.distanceMm)} mm`;
      const stagger = 30 + (trackIdx % 3) * 26;
      trackIdx++;

      // Show in Top view (X-Y) when measurement lies predominantly in X-Y
      if (Math.hypot(dx, dy) >= 1.5 && dz <= Math.max(15, Math.hypot(dx, dy) * 0.7)) {
        const [tx1, ty1] = mapTop(wd.p1);
        const [tx2, ty2] = mapTop(wd.p2);
        const avgTy = (ty1 + ty2) * 0.5;
        const isNearTop = avgTy < topY + 26;
        const isBottomEdge = Math.abs((wd.p1.y + wd.p2.y) * 0.5 - minY) < 20;
        const planOff = isNearTop
          ? 28 + (trackIdx % 2) * 26
          : isBottomEdge
          ? 78 + (trackIdx % 2) * 28
          : -stagger;
        drawAlignedDimLine2D(ctx, tx1, ty1, tx2, ty2, planOff, label, "#0f766e");
      } else if (Math.hypot(dx, dz) >= 1.5 && dy <= Math.max(15, Math.hypot(dx, dz) * 0.7)) {
        const [fx1, fy1] = mapFrontAsm(wd.p1);
        const [fx2, fy2] = mapFrontAsm(wd.p2);
        drawAlignedDimLine2D(ctx, fx1, fy1, fx2, fy2, stagger, label, "#0f766e");
      } else if (Math.hypot(dy, dz) >= 1.5) {
        const [sx1, sy1] = mapSideAsm(wd.p1);
        const [sx2, sy2] = mapSideAsm(wd.p2);
        drawAlignedDimLine2D(ctx, sx1, sy1, sx2, sy2, -stagger, label, "#0f766e");
      }
    }
  }

  ctx.restore(); // end clipping guard for assembly views

  // Right column: Cutlist summary + Title Block
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 22px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText(`STÜCKLISTE (${cutlist.totalPartCount} Teile gesamt)`, rightColX, 86);

  const hdrY = 108;
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(rightColX, hdrY, rightColW, 38);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 15px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText("Pos", rightColX + 8, hdrY + 24);
  ctx.fillText("Bauteil", rightColX + 54, hdrY + 24);
  ctx.fillText("Stk", rightColX + 350, hdrY + 24);
  ctx.fillText("Fertigmaß L×B×D (mm)", rightColX + 410, hdrY + 24);
  ctx.fillText("Material", rightColX + 660, hdrY + 24);

  const titleBlockH = 220;
  const titleBlockY = H - 54 - titleBlockH;
  let ry = hdrY + 38;
  for (let i = 0; i < cutlist.rows.length; i++) {
    if (ry + 38 > titleBlockY - 24) break;
    const r = cutlist.rows[i];
    ctx.fillStyle = i % 2 === 0 ? "#ffffff" : "#f8fafc";
    ctx.fillRect(rightColX, ry, rightColW, 38);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.strokeRect(rightColX, ry, rightColW, 38);

    ctx.fillStyle = "#0f172a";
    ctx.font = "600 15px 'IBM Plex Mono', monospace";
    ctx.fillText(`${r.pos}`, rightColX + 10, ry + 24);
    ctx.font = "600 15px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText(r.componentName.slice(0, 24), rightColX + 54, ry + 24);
    ctx.font = "700 15px 'IBM Plex Mono', monospace";
    ctx.fillText(`${r.quantity}`, rightColX + 356, ry + 24);
    ctx.font = "500 14px 'IBM Plex Mono', monospace";
    ctx.fillText(
      `${formatMmLabel(r.lengthMm)}×${formatMmLabel(r.widthMm)}×${formatMmLabel(r.thicknessMm)}`,
      rightColX + 410,
      ry + 24
    );
    ctx.font = "500 14px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText(r.materialLabel.slice(0, 18), rightColX + 660, ry + 24);
    ry += 38;
  }

  if (cutlist.hardwareRows.length > 0 && ry + 76 <= titleBlockY - 12) {
    ry += 14;
    ctx.fillStyle = "#0f766e";
    ctx.fillRect(rightColX, ry, rightColW, 34);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 14px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText(`VERBINDUNGSMITTEL / BESCHLÄGE (${cutlist.totalHardwareCount} Stk)`, rightColX + 10, ry + 22);
    ctx.fillText("Stk", rightColX + 350, ry + 22);
    ctx.fillText("Spezifikation", rightColX + 410, ry + 22);
    ry += 34;
    for (let j = 0; j < cutlist.hardwareRows.length; j++) {
      if (ry + 34 > titleBlockY - 12) break;
      const hw = cutlist.hardwareRows[j];
      ctx.fillStyle = j % 2 === 0 ? "#ffffff" : "#f0fdfa";
      ctx.fillRect(rightColX, ry, rightColW, 34);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(rightColX, ry, rightColW, 34);
      ctx.fillStyle = "#0f172a";
      ctx.font = "600 13.5px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(hw.name.slice(0, 42), rightColX + 10, ry + 22, 334);
      ctx.font = "700 14px 'IBM Plex Mono', monospace";
      ctx.fillText(`${hw.quantity}`, rightColX + 356, ry + 22);
      ctx.font = "500 12.5px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(hw.spec.slice(0, 56), rightColX + 410, ry + 22, Math.max(120, rightColW - 420));
      ry += 34;
    }
  }

  drawTitleBlock(ctx, rightColX, titleBlockY, rightColW, titleBlockH, {
    projectName: doc.projectName || "CAD-Projekt",
    partName: "Gesamtmodell & Stückliste",
    scaleLabel: computeNiceScaleLabel(scale),
    material: `${cutlist.rows.length} Holzteile (${cutlist.totalPartCount} Stk) · ${cutlist.totalHardwareCount} Verbinder`,
    note: "Zusammengefasste Stückliste inkl. Verbindungsmittel · Maße in mm",
  });
}

function drawTitleBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  info: {
    projectName: string;
    partName: string;
    scaleLabel: string;
    material: string;
    note: string;
  }
) {
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 2.2;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(x, y, w, 46);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 18px 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("WERKSTATTZEICHNUNG · PRODUKTIONSFREIGABE", x + 16, y + 30);

  const dateStr = new Date().toLocaleDateString("de-DE");
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x, y + 106);
  ctx.lineTo(x + w, y + 106);
  ctx.moveTo(x, y + 164);
  ctx.lineTo(x + w, y + 164);
  ctx.moveTo(x + w * 0.62, y + 46);
  ctx.lineTo(x + w * 0.62, y + 164);
  ctx.stroke();

  ctx.fillStyle = "#64748b";
  ctx.font = "600 13px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText("PROJEKT", x + 14, y + 66);
  ctx.fillText("MASSSTAB / EINHEIT", x + w * 0.62 + 14, y + 66);
  ctx.fillText("BAUTEIL / ANSICHT", x + 14, y + 126);
  ctx.fillText("DATUM", x + w * 0.62 + 14, y + 126);

  ctx.fillStyle = "#0f172a";
  ctx.font = "700 18px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText(info.projectName.slice(0, 34), x + 14, y + 92);
  ctx.fillText(`${info.scaleLabel}  |  mm`, x + w * 0.62 + 14, y + 92);
  ctx.fillText(info.partName.slice(0, 34), x + 14, y + 152);
  ctx.fillText(dateStr, x + w * 0.62 + 14, y + 152);

  ctx.fillStyle = "#475569";
  ctx.font = "500 15px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText(`${info.material} · ${info.note}`, x + 14, y + 198);
  ctx.restore();
}

/**
 * Wraps an HTMLCanvasElement as a valid printable PDF 1.4 document (A3 Landscape, 420×297 mm)
 * with embedded high-quality DCTDecode JPEG artwork so printing/saving works reliably without external libs.
 */
export function exportCanvasToPdfBlob(canvas: HTMLCanvasElement): Blob {
  const jpegDataUrl = canvas.toDataURL("image/jpeg", 0.94);
  const commaIdx = jpegDataUrl.indexOf(",");
  const b64 = commaIdx >= 0 ? jpegDataUrl.slice(commaIdx + 1) : jpegDataUrl;
  const binStr = atob(b64);
  const jpegBytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    jpegBytes[i] = binStr.charCodeAt(i);
  }

  const imgW = Math.max(1, canvas.width);
  const imgH = Math.max(1, canvas.height);

  // A3 Landscape in PDF points (1 pt = 1/72 in; 420x297 mm = 1190.55 x 841.89 pt)
  const pageW = 1190.55;
  const pageH = 841.89;
  const margin = 14;
  const scale = Math.min((pageW - margin * 2) / imgW, (pageH - margin * 2) / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const drawX = (pageW - drawW) * 0.5;
  const drawY = (pageH - drawH) * 0.5;

  const contentStreamStr = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm\n/Im0 Do\nQ\n`;
  const encoder = new TextEncoder();
  const contentBytes = encoder.encode(contentStreamStr);

  const chunks: Uint8Array[] = [];
  let totalLen = 0;
  const pushBytes = (arr: Uint8Array) => {
    chunks.push(arr);
    totalLen += arr.length;
  };
  const pushText = (txt: string) => pushBytes(encoder.encode(txt));

  // PDF binary header
  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const offsets: number[] = [];

  offsets.push(totalLen);
  pushText("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  offsets.push(totalLen);
  pushText("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

  offsets.push(totalLen);
  pushText(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  offsets.push(totalLen);
  pushText(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushText("\nendstream\nendobj\n");

  offsets.push(totalLen);
  pushText(`5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
  pushBytes(contentBytes);
  pushText("\nendstream\nendobj\n");

  const xrefStart = totalLen;
  pushText(`xref\n0 ${offsets.length + 1}\n`);
  pushText("0000000000 65535 f \n");
  for (const off of offsets) {
    pushText(`${String(off).padStart(10, "0")} 00000 n \n`);
  }
  pushText(
    `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return new Blob([out], { type: "application/pdf" });
}

/**
 * Converts an arbitrary PNG/JPEG image data URL onto a crisp white canvas and returns a PDF 1.4 Blob.
 */
export async function exportImageDataUrlToPdfBlob(dataUrl: string): Promise<Blob> {
  return await new Promise<Blob>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = Math.max(1, img.naturalWidth || img.width || 2400);
      const h = Math.max(1, img.naturalHeight || img.height || 1700);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
      }
      resolve(exportCanvasToPdfBlob(c));
    };
    img.onerror = () => reject(new Error("Bild konnte nicht in PDF konvertiert werden."));
    img.src = dataUrl;
  });
}
