import {
  ACadVersion,
  Arc,
  BlockRecord,
  CadDocument,
  Circle,
  Color,
  DwgWriter,
  DxfWriter,
  Insert,
  Layer,
  Line,
  LwPolyline,
  LwPolylineVertex,
  TextEntity,
  UnitsType,
  XY,
  XYZ,
} from "@node-projects/acad-ts";
import { ComponentDefinitionBuilder, create as createSkpBuilder, Point3 } from "openskp";
import {
  CAD_MATERIALS,
  CAD_SURFACE_FINISHES,
  CadCamKind,
  CadComponentAxes,
  CadMaterialId,
  CadProfileSegment,
  CadProjectDoc,
  CadSketchFace,
  CadSketchRect,
  CadSolid,
  CadSolidBRep,
  CadSolidBox,
  CadSolidCylinder,
  CadSolidExtrudedShape,
  CadSurfaceFinish,
  CadVec3,
  compDirToLocal,
  compDirToWorld,
  compLocalToWorld,
  compWorldToLocal,
  generateCutlistReport,
  getSolidLocalBounds,
  isComponentAxesMirrored,
  isIdentityComponentAxes,
  normalizeComponentAxes,
} from "./cadModel";

const MM_TO_INCH = 1 / 25.4;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) || 180;
  const g = parseInt(clean.slice(2, 4), 16) || 140;
  const b = parseInt(clean.slice(4, 6), 16) || 100;
  return [r, g, b];
}

function sanitizeStepStr(raw: string): string {
  return raw
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/Ä/g, "Ae")
    .replace(/Ö/g, "Oe")
    .replace(/Ü/g, "Ue")
    .replace(/ß/g, "ss")
    .replace(/[^A-Za-z0-9_.\- ]+/g, "_")
    .trim();
}

function fmtNum(n: number): string {
  const clean = Math.abs(n) < 1e-7 ? 0 : n;
  const s = Number(clean.toFixed(6)).toString();
  return s.includes(".") ? s : `${s}.`;
}

function addVec(a: CadVec3, b: CadVec3): CadVec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function normalizeVec(v: CadVec3): CadVec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function crossVec(a: CadVec3, b: CadVec3): CadVec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function orthonormalBasis(normalRaw: CadVec3): { n: CadVec3; u: CadVec3; v: CadVec3 } {
  const n = normalizeVec(normalRaw);
  const upRef = Math.abs(n.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  const u = normalizeVec(crossVec(upRef, n));
  const v = normalizeVec(crossVec(n, u));
  return { n, u, v };
}

function getCamLayerName(camKind: CadCamKind): string {
  switch (camKind) {
    case "bohrung":
      return "CAM_Bohrung";
    case "sackloch":
      return "CAM_Sackloch";
    case "langloch":
      return "CAM_Langloch";
    case "tasche":
      return "CAM_Tasche";
    case "nut":
      return "CAM_Nut";
    case "schwalbenschwanz":
      return "CAM_Schwalbenschwanz";
    case "saegeschnitt":
      return "CAM_Saegeschnitt";
    case "bogen":
      return "CAM_Bogen";
    case "kontur":
    default:
      return "0_Kontur";
  }
}

function getSolidMaterialAndFinish(
  solid: CadSolid,
  doc: CadProjectDoc
): { materialId: CadMaterialId; surfaceFinish: CadSurfaceFinish } {
  if (solid.componentDefId) {
    const def = doc.componentDefs.find((d) => d.id === solid.componentDefId);
    if (def) {
      return { materialId: def.materialId, surfaceFinish: def.surfaceFinish };
    }
  }
  return { materialId: solid.materialId, surfaceFinish: solid.surfaceFinish };
}

interface PlacedSolidInstance {
  solid: CadSolid;
  offset: CadVec3;
  axes?: CadComponentAxes;
  componentName?: string;
  instanceName?: string;
}

function collectPlacedSolids(doc: CadProjectDoc): PlacedSolidInstance[] {
  const placed: PlacedSolidInstance[] = [];

  for (const s of doc.solids) {
    if (s.kind === "brep" && s.isIntersectionRemnant) continue;
    if (!s.componentDefId) {
      placed.push({ solid: s, offset: { x: 0, y: 0, z: 0 } });
      continue;
    }
    const def = doc.componentDefs.find((d) => d.id === s.componentDefId);
    const instances = doc.componentInstances.filter(
      (i) => i.definitionId === s.componentDefId
    );
    if (instances.length === 0) {
      placed.push({
        solid: s,
        offset: { x: 0, y: 0, z: 0 },
        componentName: def?.definitionName,
      });
    } else {
      for (const inst of instances) {
        placed.push({
          solid: s,
          offset: inst.offset,
          axes: inst.axes,
          componentName: def?.definitionName,
          instanceName: inst.instanceName,
        });
      }
    }
  }

  return placed;
}

// ============================================================================
// 1. REAL ISO 10303-21 STEP AP214 EXPORTER (True analytical Circles, Arcs & B-Rep)
// ============================================================================

export function exportCadToStep(doc: CadProjectDoc): string {
  const lines: string[] = [];
  let nextId = 10;
  const emit = (stmt: string): string => {
    const id = `#${nextId++}`;
    lines.push(`${id}=${stmt};`);
    return id;
  };

  const nowIso = new Date().toISOString().slice(0, 19);
  const projSafe = sanitizeStepStr(doc.projectName || "Wood_CAD_Project");

  // Header & Units (mm)
  const appCtx = emit(
    "APPLICATION_CONTEXT('automotive_design')"
  );
  emit(
    `APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${appCtx})`
  );
  const unitLen = emit("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
  const unitAng = emit(
    "(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))"
  );
  const unitSolidAng = emit(
    "(NAMED_UNIT(*)SOLID_ANGLE_UNIT()SI_UNIT($,.STERADIAN.))"
  );
  const uncert = emit(
    `UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.01),${unitLen},'distance_accuracy_value','confusion accuracy')`
  );
  const geomCtx = emit(
    `(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${uncert}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${unitLen},${unitAng},${unitSolidAng}))REPRESENTATION_CONTEXT('Context3D','3D Context with Unit and Uncertainty'))`
  );

  const originPt = emit("CARTESIAN_POINT('Origin',(0.,0.,0.))");
  const dirZ = emit("DIRECTION('Z',(0.,0.,1.))");
  const dirX = emit("DIRECTION('X',(1.,0.,0.))");
  const rootPlacement = emit(
    `AXIS2_PLACEMENT_3D('RootAxes',${originPt},${dirZ},${dirX})`
  );

  const mkPt = (name: string, p: CadVec3) =>
    emit(
      `CARTESIAN_POINT('${sanitizeStepStr(name)}',(${fmtNum(p.x)},${fmtNum(
        p.y
      )},${fmtNum(p.z)}))`
    );
  const mkDir = (name: string, d: CadVec3) => {
    const n = normalizeVec(d);
    return emit(
      `DIRECTION('${sanitizeStepStr(name)}',(${fmtNum(n.x)},${fmtNum(
        n.y
      )},${fmtNum(n.z)}))`
    );
  };
  const mkAxis = (name: string, origin: CadVec3, zAxis: CadVec3, xAxis?: CadVec3) => {
    const { n, u } = orthonormalBasis(zAxis);
    const refX = xAxis ? normalizeVec(xAxis) : u;
    const cp = mkPt(`${name}_O`, origin);
    const dz = mkDir(`${name}_Z`, n);
    const dx = mkDir(`${name}_X`, refX);
    return emit(`AXIS2_PLACEMENT_3D('${sanitizeStepStr(name)}',${cp},${dz},${dx})`);
  };
  const mkVertex = (name: string, p: CadVec3) => {
    const cp = mkPt(name, p);
    return emit(`VERTEX_POINT('${sanitizeStepStr(name)}',${cp})`);
  };
  const mkLineEdge = (
    name: string,
    v1Id: string,
    v2Id: string,
    p1: CadVec3,
    p2: CadVec3
  ) => {
    const d = normalizeVec({ x: p2.x - p1.x, y: p2.y - p1.y, z: p2.z - p1.z });
    const cp = mkPt(`${name}_P`, p1);
    const dir = mkDir(`${name}_D`, d);
    const vec = emit(`VECTOR('${sanitizeStepStr(name)}_V',${dir},1.)`);
    const line = emit(`LINE('${sanitizeStepStr(name)}_L',${cp},${vec})`);
    return emit(`EDGE_CURVE('${sanitizeStepStr(name)}',${v1Id},${v2Id},${line},.T.)`);
  };
  const mkFace = (
    name: string,
    surfaceId: string,
    outerEdgeIds: Array<{ edgeId: string; sense: boolean }>,
    innerLoops: Array<Array<{ edgeId: string; sense: boolean }>> = [],
    sameSense = true
  ) => {
    const orientedOuter = outerEdgeIds.map((e) =>
      emit(`ORIENTED_EDGE('',*,*,${e.edgeId},${e.sense ? ".T." : ".F."})`)
    );
    const outerLoop = emit(`EDGE_LOOP('',(${orientedOuter.join(",")}))`);
    const bounds: string[] = [
      emit(`FACE_OUTER_BOUND('',${outerLoop},.T.)`),
    ];
    for (const inner of innerLoops) {
      const oEdges = inner.map((e) =>
        emit(`ORIENTED_EDGE('',*,*,${e.edgeId},${e.sense ? ".T." : ".F."})`)
      );
      const loop = emit(`EDGE_LOOP('',(${oEdges.join(",")}))`);
      bounds.push(emit(`FACE_BOUND('',${loop},.T.)`));
    }
    return emit(
      `ADVANCED_FACE('${sanitizeStepStr(name)}',(${bounds.join(
        ","
      )}),${surfaceId},${sameSense ? ".T." : ".F."})`
    );
  };

  const orientStepLoop = (
    edges: Array<{ edgeId: string; sense: boolean }>,
    flip: boolean
  ) =>
    flip
      ? [...edges].reverse().map((e) => ({ edgeId: e.edgeId, sense: !e.sense }))
      : edges;

  const placedSolids = collectPlacedSolids(doc);

  // Separate primary bodies and cylindrical hole features so inner bore loops can punch host faces cleanly
  const brepItems: string[] = [rootPlacement];
  const standAloneCurveItems: string[] = [];

  const holeCylinders = placedSolids.filter(
    (p) => p.solid.kind === "cylinder" && p.solid.isHole
  ) as Array<PlacedSolidInstance & { solid: CadSolidCylinder }>;

  // Build B-Rep faces for a box (including optional top/bottom circular hole FACE_BOUNDs!)
  const emitBoxBrep = (
    box: CadSolidBox,
    offset: CadVec3,
    axes: CadComponentAxes | undefined,
    labelPrefix: string
  ): string => {
    const x0 = box.origin.x;
    const x1 = box.origin.x + box.sizeX;
    const y0 = box.origin.y;
    const y1 = box.origin.y + box.sizeY;
    const z0 = box.origin.z;
    const z1 = box.origin.z + box.sizeZ;

    // 8 local corners -> world space
    const localPts: CadVec3[] = [
      { x: x0, y: y0, z: z0 }, // 0
      { x: x1, y: y0, z: z0 }, // 1
      { x: x1, y: y1, z: z0 }, // 2
      { x: x0, y: y1, z: z0 }, // 3
      { x: x0, y: y0, z: z1 }, // 4
      { x: x1, y: y0, z: z1 }, // 5
      { x: x1, y: y1, z: z1 }, // 6
      { x: x0, y: y1, z: z1 }, // 7
    ];
    const pts = localPts.map((p) => compLocalToWorld(p, offset, axes));
    const verts = pts.map((p, idx) => mkVertex(`${labelPrefix}_V${idx}`, p));

    // 12 edges
    const e01 = mkLineEdge("E01", verts[0], verts[1], pts[0], pts[1]);
    const e12 = mkLineEdge("E12", verts[1], verts[2], pts[1], pts[2]);
    const e23 = mkLineEdge("E23", verts[2], verts[3], pts[2], pts[3]);
    const e30 = mkLineEdge("E30", verts[3], verts[0], pts[3], pts[0]);

    const e45 = mkLineEdge("E45", verts[4], verts[5], pts[4], pts[5]);
    const e56 = mkLineEdge("E56", verts[5], verts[6], pts[5], pts[6]);
    const e67 = mkLineEdge("E67", verts[6], verts[7], pts[6], pts[7]);
    const e74 = mkLineEdge("E74", verts[7], verts[4], pts[7], pts[4]);

    const e04 = mkLineEdge("E04", verts[0], verts[4], pts[0], pts[4]);
    const e15 = mkLineEdge("E15", verts[1], verts[5], pts[1], pts[5]);
    const e26 = mkLineEdge("E26", verts[2], verts[6], pts[2], pts[6]);
    const e37 = mkLineEdge("E37", verts[3], verts[7], pts[3], pts[7]);

    // Check vertical Z holes inside this box local XY range
    const topInnerLoops: Array<Array<{ edgeId: string; sense: boolean }>> = [];
    const botInnerLoops: Array<Array<{ edgeId: string; sense: boolean }>> = [];
    const nLocalZ = compDirToWorld({ x: 0, y: 0, z: 1 }, axes);
    const xLocalX = compDirToWorld({ x: 1, y: 0, z: 0 }, axes);

    for (const h of holeCylinders) {
      const hWorldCenter = compLocalToWorld(h.solid.center, h.offset, h.axes);
      const hc = compWorldToLocal(hWorldCenter, offset, axes);
      const hNorm = compDirToLocal(compDirToWorld(h.solid.normal, h.axes), axes);
      if (
        Math.abs(hNorm.z) > 0.9 &&
        hc.x - h.solid.radiusMm > x0 + 0.5 &&
        hc.x + h.solid.radiusMm < x1 - 0.5 &&
        hc.y - h.solid.radiusMm > y0 + 0.5 &&
        hc.y + h.solid.radiusMm < y1 - 0.5
      ) {
        const hzStart = hc.z;
        const hzEnd = hc.z + hNorm.z * h.solid.heightMm;
        const hMinZ = Math.min(hzStart, hzEnd);
        const hMaxZ = Math.max(hzStart, hzEnd);
        if (hMaxZ >= z1 - 0.5) {
          const seamPt = compLocalToWorld({ x: hc.x + h.solid.radiusMm, y: hc.y, z: z1 }, offset, axes);
          const vSeam = mkVertex(`${h.solid.name}_TopV`, seamPt);
          const ax = mkAxis(`${h.solid.name}_TopAx`, compLocalToWorld({ x: hc.x, y: hc.y, z: z1 }, offset, axes), nLocalZ, xLocalX);
          const cir = emit(`CIRCLE('${sanitizeStepStr(h.solid.name)}',${ax},${fmtNum(h.solid.radiusMm)})`);
          const ec = emit(`EDGE_CURVE('${sanitizeStepStr(h.solid.name)}',${vSeam},${vSeam},${cir},.T.)`);
          topInnerLoops.push([{ edgeId: ec, sense: true }]);
        }
        if (hMinZ <= z0 + 0.5) {
          const seamPt = compLocalToWorld({ x: hc.x + h.solid.radiusMm, y: hc.y, z: z0 }, offset, axes);
          const vSeam = mkVertex(`${h.solid.name}_BotV`, seamPt);
          const ax = mkAxis(`${h.solid.name}_BotAx`, compLocalToWorld({ x: hc.x, y: hc.y, z: z0 }, offset, axes), nLocalZ, xLocalX);
          const cir = emit(`CIRCLE('${sanitizeStepStr(h.solid.name)}',${ax},${fmtNum(h.solid.radiusMm)})`);
          const ec = emit(`EDGE_CURVE('${sanitizeStepStr(h.solid.name)}',${vSeam},${vSeam},${cir},.T.)`);
          botInnerLoops.push([{ edgeId: ec, sense: false }]);
        }
      }
    }

    const mirrored = isComponentAxesMirrored(axes);
    const axBot = mkAxis(`${labelPrefix}_BotPl`, pts[0], compDirToWorld({ x: 0, y: 0, z: -1 }, axes), xLocalX);
    const plBot = emit(`PLANE('',${axBot})`);
    const fBot = mkFace(
      `${labelPrefix}_Unterseite`,
      plBot,
      orientStepLoop(
        [
          { edgeId: e01, sense: true },
          { edgeId: e12, sense: true },
          { edgeId: e23, sense: true },
          { edgeId: e30, sense: true },
        ],
        mirrored
      ),
      botInnerLoops.map((loop) => orientStepLoop(loop, mirrored))
    );

    const axTop = mkAxis(`${labelPrefix}_TopPl`, pts[4], nLocalZ, xLocalX);
    const plTop = emit(`PLANE('',${axTop})`);
    const fTop = mkFace(
      `${labelPrefix}_Oberseite`,
      plTop,
      orientStepLoop(
        [
          { edgeId: e45, sense: true },
          { edgeId: e56, sense: true },
          { edgeId: e67, sense: true },
          { edgeId: e74, sense: true },
        ],
        mirrored
      ),
      topInnerLoops.map((loop) => orientStepLoop(loop, mirrored))
    );

    const axFront = mkAxis(`${labelPrefix}_FrontPl`, pts[0], compDirToWorld({ x: 0, y: -1, z: 0 }, axes), xLocalX);
    const plFront = emit(`PLANE('',${axFront})`);
    const fFront = mkFace(
      `${labelPrefix}_Vorne`,
      plFront,
      orientStepLoop(
        [
          { edgeId: e01, sense: true },
          { edgeId: e15, sense: true },
          { edgeId: e45, sense: false },
          { edgeId: e04, sense: false },
        ],
        mirrored
      )
    );

    const axBack = mkAxis(`${labelPrefix}_BackPl`, pts[2], compDirToWorld({ x: 0, y: 1, z: 0 }, axes), compDirToWorld({ x: -1, y: 0, z: 0 }, axes));
    const plBack = emit(`PLANE('',${axBack})`);
    const fBack = mkFace(
      `${labelPrefix}_Hinten`,
      plBack,
      orientStepLoop(
        [
          { edgeId: e23, sense: true },
          { edgeId: e37, sense: true },
          { edgeId: e67, sense: false },
          { edgeId: e26, sense: false },
        ],
        mirrored
      )
    );

    const axLeft = mkAxis(`${labelPrefix}_LeftPl`, pts[0], compDirToWorld({ x: -1, y: 0, z: 0 }, axes), compDirToWorld({ x: 0, y: 1, z: 0 }, axes));
    const plLeft = emit(`PLANE('',${axLeft})`);
    const fLeft = mkFace(
      `${labelPrefix}_Links`,
      plLeft,
      orientStepLoop(
        [
          { edgeId: e30, sense: true },
          { edgeId: e04, sense: true },
          { edgeId: e74, sense: false },
          { edgeId: e37, sense: false },
        ],
        mirrored
      )
    );

    const axRight = mkAxis(`${labelPrefix}_RightPl`, pts[1], compDirToWorld({ x: 1, y: 0, z: 0 }, axes), compDirToWorld({ x: 0, y: 1, z: 0 }, axes));
    const plRight = emit(`PLANE('',${axRight})`);
    const fRight = mkFace(
      `${labelPrefix}_Rechts`,
      plRight,
      orientStepLoop(
        [
          { edgeId: e12, sense: true },
          { edgeId: e26, sense: true },
          { edgeId: e56, sense: false },
          { edgeId: e15, sense: false },
        ],
        mirrored
      )
    );

    const shell = emit(
      `CLOSED_SHELL('${sanitizeStepStr(labelPrefix)}',(${[
        fBot,
        fTop,
        fFront,
        fBack,
        fLeft,
        fRight,
      ].join(",")}))`
    );
    return emit(
      `MANIFOLD_SOLID_BREP('${sanitizeStepStr(labelPrefix)}',${shell})`
    );
  };

  // True analytical Cylinder B-Rep (CYLINDRICAL_SURFACE + 360-deg CIRCLE edges)
  const emitCylinderBrep = (
    cyl: CadSolidCylinder,
    offset: CadVec3,
    axes: CadComponentAxes | undefined,
    labelPrefix: string
  ): string => {
    const baseC = compLocalToWorld(cyl.center, offset, axes);
    const wNorm = compDirToWorld(cyl.normal, axes);
    const { n, u } = orthonormalBasis(wNorm);
    const topC: CadVec3 = {
      x: baseC.x + n.x * cyl.heightMm,
      y: baseC.y + n.y * cyl.heightMm,
      z: baseC.z + n.z * cyl.heightMm,
    };

    const pBot = {
      x: baseC.x + u.x * cyl.radiusMm,
      y: baseC.y + u.y * cyl.radiusMm,
      z: baseC.z + u.z * cyl.radiusMm,
    };
    const pTop = {
      x: topC.x + u.x * cyl.radiusMm,
      y: topC.y + u.y * cyl.radiusMm,
      z: topC.z + u.z * cyl.radiusMm,
    };

    const vBot = mkVertex(`${labelPrefix}_VB`, pBot);
    const vTop = mkVertex(`${labelPrefix}_VT`, pTop);

    const axCyl = mkAxis(cyl.name, baseC, n, u);
    const axTop = mkAxis(`${cyl.name}_Top`, topC, n, u);
    const cylSurf = emit(
      `CYLINDRICAL_SURFACE('${sanitizeStepStr(cyl.name)}',${axCyl},${fmtNum(
        cyl.radiusMm
      )})`
    );
    const plBot = emit(`PLANE('',${axCyl})`);
    const plTop = emit(`PLANE('',${axTop})`);

    const cirBot = emit(
      `CIRCLE('${sanitizeStepStr(cyl.name)}_BotC',${axCyl},${fmtNum(
        cyl.radiusMm
      )})`
    );
    const cirTop = emit(
      `CIRCLE('${sanitizeStepStr(cyl.name)}_TopC',${axTop},${fmtNum(
        cyl.radiusMm
      )})`
    );

    const eBot = emit(
      `EDGE_CURVE('${sanitizeStepStr(cyl.name)}_BotE',${vBot},${vBot},${cirBot},.T.)`
    );
    const eTop = emit(
      `EDGE_CURVE('${sanitizeStepStr(cyl.name)}_TopE',${vTop},${vTop},${cirTop},.T.)`
    );
    const eSeam = mkLineEdge(`${cyl.name}_Seam`, vBot, vTop, pBot, pTop);

    const fBot = mkFace(`${labelPrefix}_Bot`, plBot, [{ edgeId: eBot, sense: false }]);
    const fTop = mkFace(`${labelPrefix}_Top`, plTop, [{ edgeId: eTop, sense: true }]);
    const fWall = mkFace(
      `${labelPrefix}_Mantel_${sanitizeStepStr(cyl.name)}`,
      cylSurf,
      [
        { edgeId: eBot, sense: true },
        { edgeId: eSeam, sense: true },
        { edgeId: eTop, sense: false },
        { edgeId: eSeam, sense: false },
      ]
    );

    const shell = emit(
      `CLOSED_SHELL('${sanitizeStepStr(labelPrefix)}',(${fBot},${fTop},${fWall}))`
    );
    return emit(
      `MANIFOLD_SOLID_BREP('${sanitizeStepStr(labelPrefix)}',${shell})`
    );
  };

  // True analytical Extruded Shape B-Rep (supports exact CIRCLE + CYLINDRICAL_SURFACE on arcs!)
  const emitExtrudedShapeBrep = (
    shape: CadSolidExtrudedShape,
    offset: CadVec3,
    axes: CadComponentAxes | undefined,
    labelPrefix: string
  ): string => {
    const z0 = shape.zBottom;
    const z1 = shape.zBottom + shape.heightMm;

    const segs = shape.segments;
    if (segs.length === 0) {
      return emitBoxBrep(
        {
          id: shape.id,
          kind: "box",
          name: shape.name,
          camKind: shape.camKind,
          origin: { x: 0, y: 0, z: shape.zBottom },
          sizeX: 100,
          sizeY: 50,
          sizeZ: shape.heightMm,
          materialId: shape.materialId,
          surfaceFinish: shape.surfaceFinish,
        },
        offset,
        axes,
        labelPrefix
      );
    }

    const botVerts: string[] = [];
    const topVerts: string[] = [];
    const vertEdges: string[] = [];
    const botPts: CadVec3[] = [];
    const topPts: CadVec3[] = [];

    for (let i = 0; i < segs.length; i++) {
      const p = segs[i].p1;
      const bp = compLocalToWorld({ x: p.x, y: p.y, z: z0 }, offset, axes);
      const tp = compLocalToWorld({ x: p.x, y: p.y, z: z1 }, offset, axes);
      botPts.push(bp);
      topPts.push(tp);
      const bv = mkVertex(`${labelPrefix}_BV${i}`, bp);
      const tv = mkVertex(`${labelPrefix}_TV${i}`, tp);
      botVerts.push(bv);
      topVerts.push(tv);
      vertEdges.push(mkLineEdge(`${labelPrefix}_VE${i}`, bv, tv, bp, tp));
    }

    const botLoopEdges: Array<{ edgeId: string; sense: boolean }> = [];
    const topLoopEdges: Array<{ edgeId: string; sense: boolean }> = [];
    const sideFaces: string[] = [];

    const mirrored = isComponentAxesMirrored(axes);
    for (let i = 0; i < segs.length; i++) {
      const next = (i + 1) % segs.length;
      const seg = segs[i];
      const bp1 = botPts[i];
      const bp2 = botPts[next];
      const tp1 = topPts[i];
      const tp2 = topPts[next];

      let eBot: string;
      let eTop: string;

      if (seg.type === "line") {
        eBot = mkLineEdge(
          `${labelPrefix}_BE${i}`,
          botVerts[i],
          botVerts[next],
          bp1,
          bp2
        );
        eTop = mkLineEdge(
          `${labelPrefix}_TE${i}`,
          topVerts[i],
          topVerts[next],
          tp1,
          tp2
        );
        const ldx = seg.p2.x - seg.p1.x;
        const ldy = seg.p2.y - seg.p1.y;
        const outN = compDirToWorld({ x: ldy, y: -ldx, z: 0 }, axes);
        const axSide = mkAxis(`${labelPrefix}_SP${i}`, bp1, outN, {
          x: bp2.x - bp1.x,
          y: bp2.y - bp1.y,
          z: bp2.z - bp1.z,
        });
        const plSide = emit(`PLANE('',${axSide})`);
        sideFaces.push(
          mkFace(
            `${labelPrefix}_Side${i}`,
            plSide,
            orientStepLoop(
              [
                { edgeId: eBot, sense: true },
                { edgeId: vertEdges[next], sense: true },
                { edgeId: eTop, sense: false },
                { edgeId: vertEdges[i], sense: false },
              ],
              mirrored
            )
          )
        );
      } else {
        const cBot = compLocalToWorld({ x: seg.center.x, y: seg.center.y, z: z0 }, offset, axes);
        const cTop = compLocalToWorld({ x: seg.center.x, y: seg.center.y, z: z1 }, offset, axes);
        const zNormal = compDirToWorld({ x: 0, y: 0, z: (seg.ccw ? 1 : -1) * (mirrored ? -1 : 1) }, axes);
        const zUp = compDirToWorld({ x: 0, y: 0, z: 1 }, axes);
        const xAxis = {
          x: bp1.x - cBot.x,
          y: bp1.y - cBot.y,
          z: bp1.z - cBot.z,
        };
        const axBotArc = mkAxis(`${labelPrefix}_BA${i}`, cBot, zNormal, xAxis);
        const axTopArc = mkAxis(`${labelPrefix}_TA${i}`, cTop, zNormal, xAxis);
        const cirBot = emit(
          `CIRCLE('${sanitizeStepStr(shape.name)}_ArcB${i}',${axBotArc},${fmtNum(
            seg.radiusMm
          )})`
        );
        const cirTop = emit(
          `CIRCLE('${sanitizeStepStr(shape.name)}_ArcT${i}',${axTopArc},${fmtNum(
            seg.radiusMm
          )})`
        );
        eBot = emit(
          `EDGE_CURVE('${sanitizeStepStr(shape.name)}_BE${i}',${botVerts[i]},${
            botVerts[next]
          },${cirBot},.T.)`
        );
        eTop = emit(
          `EDGE_CURVE('${sanitizeStepStr(shape.name)}_TE${i}',${topVerts[i]},${
            topVerts[next]
          },${cirTop},.T.)`
        );
        const axCyl = mkAxis(`${labelPrefix}_CylA${i}`, cBot, zUp, xAxis);
        const cylSurf = emit(
          `CYLINDRICAL_SURFACE('${sanitizeStepStr(
            shape.name
          )}_ArcSurf${i}',${axCyl},${fmtNum(seg.radiusMm)})`
        );
        sideFaces.push(
          mkFace(
            `${labelPrefix}_Bogen${i}`,
            cylSurf,
            orientStepLoop(
              [
                { edgeId: eBot, sense: true },
                { edgeId: vertEdges[next], sense: true },
                { edgeId: eTop, sense: false },
                { edgeId: vertEdges[i], sense: false },
              ],
              mirrored
            )
          )
        );
      }

      botLoopEdges.push({ edgeId: eBot, sense: true });
      topLoopEdges.push({ edgeId: eTop, sense: true });
    }

    const axBotPl = mkAxis(
      `${labelPrefix}_Bot`,
      botPts[0],
      compDirToWorld({ x: 0, y: 0, z: -1 }, axes),
      compDirToWorld({ x: 1, y: 0, z: 0 }, axes)
    );
    const plBot = emit(`PLANE('',${axBotPl})`);
    const fBot = mkFace(`${labelPrefix}_Bot`, plBot, orientStepLoop(botLoopEdges, mirrored));

    const axTopPl = mkAxis(
      `${labelPrefix}_Top`,
      topPts[0],
      compDirToWorld({ x: 0, y: 0, z: 1 }, axes),
      compDirToWorld({ x: 1, y: 0, z: 0 }, axes)
    );
    const plTop = emit(`PLANE('',${axTopPl})`);
    const fTop = mkFace(`${labelPrefix}_Top`, plTop, orientStepLoop(topLoopEdges, mirrored));

    const shell = emit(
      `CLOSED_SHELL('${sanitizeStepStr(labelPrefix)}',(${[
        fBot,
        fTop,
        ...sideFaces,
      ].join(",")}))`
    );
    return emit(
      `MANIFOLD_SOLID_BREP('${sanitizeStepStr(labelPrefix)}',${shell})`
    );
  };

  const emitPolyBrep = (
    brep: CadSolidBRep,
    offset: CadVec3,
    axes: CadComponentAxes | undefined,
    labelPrefix: string
  ): string => {
    const worldVerts = brep.vertices.map((v) => compLocalToWorld(v, offset, axes));
    const stepVerts = worldVerts.map((p, idx) =>
      mkVertex(`${labelPrefix}_BV${idx}`, p)
    );
    const edgeCache = new Map<string, string>();
    const getOrMakeEdge = (ia: number, ib: number): { edgeId: string; sense: boolean } => {
      const forward = ia < ib;
      const lo = Math.min(ia, ib);
      const hi = Math.max(ia, ib);
      const key = `${lo}_${hi}`;
      let eid = edgeCache.get(key);
      if (!eid) {
        eid = mkLineEdge(
          `${labelPrefix}_BE${lo}_${hi}`,
          stepVerts[lo],
          stepVerts[hi],
          worldVerts[lo],
          worldVerts[hi]
        );
        edgeCache.set(key, eid);
      }
      return { edgeId: eid, sense: forward };
    };

    const mirrored = isComponentAxesMirrored(axes);
    const faceIds: string[] = [];
    for (let fIdx = 0; fIdx < brep.faces.length; fIdx++) {
      const f = brep.faces[fIdx];
      if (f.vertexIndices.length < 3) continue;
      const vertsLoop = mirrored ? [...f.vertexIndices].reverse() : f.vertexIndices;
      const p0 = worldVerts[vertsLoop[0]];
      const p1 = worldVerts[vertsLoop[1]];
      const xVec = { x: p1.x - p0.x, y: p1.y - p0.y, z: p1.z - p0.z };
      const ax = mkAxis(`${labelPrefix}_F${fIdx}Ax`, p0, compDirToWorld(f.normal, axes), xVec);
      const pl = emit(`PLANE('',${ax})`);
      const loopEdges = vertsLoop.map((vA, k) => {
        const vB = vertsLoop[(k + 1) % vertsLoop.length];
        return getOrMakeEdge(vA, vB);
      });
      faceIds.push(mkFace(`${labelPrefix}_F${fIdx}`, pl, loopEdges));
    }

    const shell = emit(
      `CLOSED_SHELL('${sanitizeStepStr(labelPrefix)}',(${faceIds.join(",")}))`
    );
    return emit(
      `MANIFOLD_SOLID_BREP('${sanitizeStepStr(labelPrefix)}',${shell})`
    );
  };

  placedSolids.forEach((item, idx) => {
    const compTag = item.componentName
      ? `${item.componentName}_${item.instanceName ?? idx + 1}_`
      : "";
    const label = `${compTag}${item.solid.name}`;
    if (item.solid.kind === "box") {
      brepItems.push(emitBoxBrep(item.solid, item.offset, item.axes, label));
    } else if (item.solid.kind === "cylinder") {
      brepItems.push(emitCylinderBrep(item.solid, item.offset, item.axes, label));
    } else if (item.solid.kind === "brep") {
      brepItems.push(emitPolyBrep(item.solid, item.offset, item.axes, label));
    } else {
      brepItems.push(emitExtrudedShapeBrep(item.solid, item.offset, item.axes, label));
    }
  });

  const resolveSketchPlacements = (
    compDefId?: string
  ): Array<{ off: CadVec3; axes?: CadComponentAxes }> => {
    if (!compDefId) return [{ off: { x: 0, y: 0, z: 0 } }];
    const insts = doc.componentInstances.filter((i) => i.definitionId === compDefId);
    return insts.length > 0
      ? insts.map((i) => ({ off: i.offset, axes: i.axes }))
      : [{ off: { x: 0, y: 0, z: 0 } }];
  };

  // Standalone analytical Sketch Circles & Arcs & Faces (root + component-scoped!)
  doc.sketchCircles.forEach((c) => {
    resolveSketchPlacements(c.componentDefId).forEach((pl, oi) => {
      const cen = compLocalToWorld(c.center, pl.off, pl.axes);
      const wNorm = compDirToWorld(c.normal, pl.axes);
      const ax = mkAxis(`${c.name}_${oi}`, cen, wNorm);
      const cir = emit(
        `CIRCLE('${sanitizeStepStr(c.name)}',${ax},${fmtNum(c.radiusMm)})`
      );
      const { u } = orthonormalBasis(wNorm);
      const seamPt = {
        x: cen.x + u.x * c.radiusMm,
        y: cen.y + u.y * c.radiusMm,
        z: cen.z + u.z * c.radiusMm,
      };
      const vSeam = mkVertex(`${c.name}_V_${oi}`, seamPt);
      const ec = emit(
        `EDGE_CURVE('${sanitizeStepStr(c.name)}',${vSeam},${vSeam},${cir},.T.)`
      );
      standAloneCurveItems.push(cir, ec);
    });
  });

  doc.sketchArcs.forEach((a) => {
    resolveSketchPlacements(a.componentDefId).forEach((pl, oi) => {
      const cen = compLocalToWorld(a.center, pl.off, pl.axes);
      const p1 = compLocalToWorld(a.p1, pl.off, pl.axes);
      const p2 = compLocalToWorld(a.p2, pl.off, pl.axes);
      const mir = isComponentAxesMirrored(pl.axes);
      const wNormRaw = compDirToWorld(a.normal, pl.axes);
      const wNorm = mir ? { x: -wNormRaw.x, y: -wNormRaw.y, z: -wNormRaw.z } : wNormRaw;
      const xVec = { x: p1.x - cen.x, y: p1.y - cen.y, z: p1.z - cen.z };
      const ax = mkAxis(`${a.name}_${oi}`, cen, wNorm, xVec);
      const cir = emit(
        `CIRCLE('${sanitizeStepStr(a.name)}',${ax},${fmtNum(a.radiusMm)})`
      );
      const v1 = mkVertex(`${a.name}_V1_${oi}`, p1);
      const v2 = mkVertex(`${a.name}_V2_${oi}`, p2);
      const ec = emit(
        `EDGE_CURVE('${sanitizeStepStr(a.name)}',${v1},${v2},${cir},.T.)`
      );
      standAloneCurveItems.push(cir, ec);
    });
  });

  doc.sketchLines.forEach((l) => {
    resolveSketchPlacements(l.componentDefId).forEach((pl, oi) => {
      const p1 = compLocalToWorld(l.p1, pl.off, pl.axes);
      const p2 = compLocalToWorld(l.p2, pl.off, pl.axes);
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z);
      if (len < 1e-4) return;
      const d = normalizeVec({ x: p2.x - p1.x, y: p2.y - p1.y, z: p2.z - p1.z });
      const cp = mkPt(`${l.name}_P_${oi}`, p1);
      const dir = mkDir(`${l.name}_D_${oi}`, d);
      const vec = emit(`VECTOR('',${dir},1.)`);
      const line = emit(`LINE('${sanitizeStepStr(l.name)}',${cp},${vec})`);
      const v1 = mkVertex(`${l.name}_V1_${oi}`, p1);
      const v2 = mkVertex(`${l.name}_V2_${oi}`, p2);
      const ec = emit(
        `EDGE_CURVE('${sanitizeStepStr(l.name)}',${v1},${v2},${line},.T.)`
      );
      standAloneCurveItems.push(line, ec);
    });
  });

  // Closed planar SketchFaces -> export their outer boundary loop edges into GEOMETRIC_CURVE_SET
  doc.sketchFaces.forEach((sf) => {
    if (sf.boundaryPoints.length < 3) return;
    resolveSketchPlacements(sf.componentDefId).forEach((pl, oi) => {
      const wPts = sf.boundaryPoints.map((p) => compLocalToWorld(p, pl.off, pl.axes));
      const verts = wPts.map((p, k) => mkVertex(`${sf.name}_${oi}_V${k}`, p));
      for (let k = 0; k < wPts.length; k++) {
        const next = (k + 1) % wPts.length;
        const p1 = wPts[k];
        const p2 = wPts[next];
        if (Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z) < 0.05) continue;
        standAloneCurveItems.push(
          mkLineEdge(`${sf.name}_${oi}_E${k}`, verts[k], verts[next], p1, p2)
        );
      }
    });
  });

  if (standAloneCurveItems.length > 0) {
    const curveSet = emit(
      `GEOMETRIC_CURVE_SET('Sketch_2D_Curves',(${standAloneCurveItems.join(",")}))`
    );
    brepItems.push(curveSet);
  }

  // Product / Shape wrapper
  const prodCtx = emit(`PRODUCT_CONTEXT('',#10,'mechanical')`);
  const prod = emit(
    `PRODUCT('${projSafe}','${projSafe}','Cutlist & PowerMill CAM Export',(${prodCtx}))`
  );
  const prodDefForm = emit(`PRODUCT_DEFINITION_FORMATION('1','',${prod})`);
  const pdCtx = emit(
    `PRODUCT_DEFINITION_CONTEXT('part definition',#10,'design')`
  );
  const pd = emit(`PRODUCT_DEFINITION('design','',${prodDefForm},${pdCtx})`);
  const pds = emit(`PRODUCT_DEFINITION_SHAPE('','',${pd})`);
  const shapeRep = emit(
    `ADVANCED_BREP_SHAPE_REPRESENTATION('${projSafe}',(${brepItems.join(
      ","
    )}),${geomCtx})`
  );
  emit(`SHAPE_DEFINITION_REPRESENTATION(${pds},${shapeRep})`);

  const header = [
    "ISO-10303-21;",
    "HEADER;",
    `FILE_DESCRIPTION(('${projSafe} - True Analytical Circles/Arcs + CAM Features + Components'),'2;1');`,
    `FILE_NAME('${projSafe}.stp','${nowIso}',('3D-CAD Studio'),('Iten-Holz / PowerMill 2022 Trainer'),'Three.js Analytical CAD Kernel','1.0','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    "ENDSEC;",
    "DATA;",
  ];

  return [...header, ...lines, "ENDSEC;", "END-ISO-10303-21;"].join("\n");
}

// ============================================================================
// 2. REAL AUTOCAD DXF & BINARY DWG EXPORTER (via @node-projects/acad-ts)
// ============================================================================

function ensureLayer(
  cadDoc: CadDocument,
  name: string,
  color: Color
): Layer {
  const layers = cadDoc.layers;
  if (!layers) return new Layer(name);
  for (const existing of layers) {
    if (existing.name === name) return existing;
  }
  const layer = new Layer(name);
  layer.color = color;
  layers.add(layer);
  return layer;
}

function getCamLayerColor(camKind: CadCamKind): Color {
  switch (camKind) {
    case "bohrung":
      return Color.cyan;
    case "sackloch":
      return Color.yellow;
    case "langloch":
      return Color.magenta;
    case "tasche":
    case "nut":
      return Color.red;
    case "bogen":
      return Color.green;
    case "kontur":
    default:
      return Color.blue;
  }
}

function addProfileToBlockOrModel(
  target: BlockRecord,
  segments: CadProfileSegment[],
  zBottom: number,
  heightMm: number,
  layer: Layer,
  color: Color
) {
  // Emit a true analytical LWPolyline (with exact bulge for arcs!) at bottom & top + explicit 3D vertical lines & Arc/Line segments
  const mkLwPoly = (elev: number) => {
    const poly = new LwPolyline();
    poly.isClosed = true;
    poly.elevation = elev;
    poly.layer = layer;
    poly.color = color;
    for (const seg of segments) {
      const v = new LwPolylineVertex(new XY(seg.p1.x, seg.p1.y));
      if (seg.type === "arc") {
        let sweep = seg.endAngleRad - seg.startAngleRad;
        if (seg.ccw && sweep < 0) sweep += Math.PI * 2;
        if (!seg.ccw && sweep > 0) sweep -= Math.PI * 2;
        v.bulge = Arc.getBulgeFromAngle(sweep);
      }
      poly.vertices.push(v);
    }
    return poly;
  };

  target.entities.add(mkLwPoly(zBottom));
  if (heightMm > 0.01) {
    target.entities.add(mkLwPoly(zBottom + heightMm));
  }

  for (const seg of segments) {
    if (seg.type === "line") {
      const lBot = new Line(
        new XYZ(seg.p1.x, seg.p1.y, zBottom),
        new XYZ(seg.p2.x, seg.p2.y, zBottom)
      );
      lBot.layer = layer;
      lBot.color = color;
      target.entities.add(lBot);

      if (heightMm > 0.01) {
        const lTop = new Line(
          new XYZ(seg.p1.x, seg.p1.y, zBottom + heightMm),
          new XYZ(seg.p2.x, seg.p2.y, zBottom + heightMm)
        );
        lTop.layer = layer;
        lTop.color = color;
        target.entities.add(lTop);

        const lVert = new Line(
          new XYZ(seg.p1.x, seg.p1.y, zBottom),
          new XYZ(seg.p1.x, seg.p1.y, zBottom + heightMm)
        );
        lVert.layer = layer;
        lVert.color = color;
        target.entities.add(lVert);
      }
    } else {
      const sAng = seg.ccw ? seg.startAngleRad : seg.endAngleRad;
      const eAng = seg.ccw ? seg.endAngleRad : seg.startAngleRad;
      const arcBot = new Arc(
        new XYZ(seg.center.x, seg.center.y, zBottom),
        seg.radiusMm,
        sAng,
        eAng
      );
      arcBot.layer = layer;
      arcBot.color = color;
      target.entities.add(arcBot);

      if (heightMm > 0.01) {
        const arcTop = new Arc(
          new XYZ(seg.center.x, seg.center.y, zBottom + heightMm),
          seg.radiusMm,
          sAng,
          eAng
        );
        arcTop.layer = layer;
        arcTop.color = color;
        target.entities.add(arcTop);

        const lVert = new Line(
          new XYZ(seg.p1.x, seg.p1.y, zBottom),
          new XYZ(seg.p1.x, seg.p1.y, zBottom + heightMm)
        );
        lVert.layer = layer;
        lVert.color = color;
        target.entities.add(lVert);
      }
    }
  }
}

function addBoxToAcadTarget(
  target: BlockRecord,
  box: CadSolidBox,
  layer: Layer,
  color: Color
) {
  const { x, y, z } = box.origin;
  const x1 = x + box.sizeX;
  const y1 = y + box.sizeY;
  const z1 = z + box.sizeZ;

  const corners: [number, number, number][] = [
    [x, y, z],
    [x1, y, z],
    [x1, y1, z],
    [x, y1, z],
    [x, y, z1],
    [x1, y, z1],
    [x1, y1, z1],
    [x, y1, z1],
  ];

  // Closed LWPolyline outline on top face (standard 2.5D CNC DXF/DWG contour)
  const outline = new LwPolyline();
  outline.isClosed = true;
  outline.elevation = z1;
  outline.layer = layer;
  outline.color = color;
  outline.vertices = [
    new LwPolylineVertex(new XY(x, y)),
    new LwPolylineVertex(new XY(x1, y)),
    new LwPolylineVertex(new XY(x1, y1)),
    new LwPolylineVertex(new XY(x, y1)),
  ];
  target.entities.add(outline);

  const pairs: [number, number][] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  for (const [i, j] of pairs) {
    const line = new Line(new XYZ(...corners[i]), new XYZ(...corners[j]));
    line.layer = layer;
    line.color = color;
    target.entities.add(line);
  }
}

function addCylinderToAcadTarget(
  target: BlockRecord,
  cyl: CadSolidCylinder,
  layer: Layer,
  color: Color
) {
  const n = normalizeVec(cyl.normal);
  const topCenter = {
    x: cyl.center.x + n.x * cyl.heightMm,
    y: cyl.center.y + n.y * cyl.heightMm,
    z: cyl.center.z + n.z * cyl.heightMm,
  };

  const cBot = new Circle(
    new XYZ(cyl.center.x, cyl.center.y, cyl.center.z),
    cyl.radiusMm
  );
  cBot.normal = new XYZ(n.x, n.y, n.z);
  cBot.thickness = cyl.heightMm;
  cBot.layer = layer;
  cBot.color = color;
  target.entities.add(cBot);

  const cTop = new Circle(
    new XYZ(topCenter.x, topCenter.y, topCenter.z),
    cyl.radiusMm
  );
  cTop.normal = new XYZ(n.x, n.y, n.z);
  cTop.layer = layer;
  cTop.color = color;
  target.entities.add(cTop);

  // Add CAM label next to the bore/feature for instant workshop / CNC clarity
  const label = new TextEntity(cyl.name);
  label.insertPoint = new XYZ(
    topCenter.x + cyl.radiusMm + 4,
    topCenter.y + 2,
    topCenter.z
  );
  label.height = 6;
  label.layer = layer;
  label.color = color;
  target.entities.add(label);
}

export function buildAcadDocument(doc: CadProjectDoc): CadDocument {
  // AC1015 (AutoCAD 2000) is universally supported by both DwgWriter and DxfWriter + PowerMill / AutoCAD
  const cadDoc = new CadDocument(ACadVersion.AC1015, true);
  if (cadDoc.header) {
    cadDoc.header.insUnits = UnitsType.Millimeters;
  }

  const modelSpace = cadDoc.modelSpace!;
  const layerMap = new Map<string, Layer>();
  const getOrCreateLayer = (camKind: CadCamKind) => {
    const name = getCamLayerName(camKind);
    let l = layerMap.get(name);
    if (!l) {
      l = ensureLayer(cadDoc, name, getCamLayerColor(camKind));
      layerMap.set(name, l);
    }
    return l;
  };
  const dimLayer = ensureLayer(cadDoc, "Hilfslinien_Masse", Color.lightGray);

  // Create AutoCAD Blocks for SketchUp-style Components & place Inserts!
  const blockByDefId = new Map<string, BlockRecord>();
  doc.componentDefs.forEach((def, idx) => {
    const cleanBlockName =
      def.definitionName.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 60) ||
      `Komponente_${idx + 1}`;
    const blk = new BlockRecord(cleanBlockName);
    blk.units = UnitsType.Millimeters;
    cadDoc.blockRecords?.add(blk);
    blockByDefId.set(def.id, blk);

    const addBRepToAcadTarget = (
      target: BlockRecord,
      brep: CadSolidBRep,
      layer: Layer,
      color: Color
    ) => {
      const seen = new Set<string>();
      for (const f of brep.faces) {
        for (let i = 0; i < f.vertexIndices.length; i++) {
          const ia = f.vertexIndices[i];
          const ib = f.vertexIndices[(i + 1) % f.vertexIndices.length];
          const lo = Math.min(ia, ib);
          const hi = Math.max(ia, ib);
          const key = `${lo}_${hi}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const pa = brep.vertices[lo];
          const pb = brep.vertices[hi];
          const line = new Line(new XYZ(pa.x, pa.y, pa.z), new XYZ(pb.x, pb.y, pb.z));
          line.layer = layer;
          line.color = color;
          target.entities.add(line);
        }
      }
    };

    const addRectToAcadTarget = (
      target: BlockRecord,
      r: CadSketchRect,
      layer: Layer,
      color: Color
    ) => {
      if (r.uAxis && r.vAxis && r.widthU !== undefined && r.heightV !== undefined) {
        const c0 = r.origin;
        const c1 = {
          x: c0.x + r.uAxis.x * r.widthU,
          y: c0.y + r.uAxis.y * r.widthU,
          z: c0.z + r.uAxis.z * r.widthU,
        };
        const c2 = {
          x: c1.x + r.vAxis.x * r.heightV,
          y: c1.y + r.vAxis.y * r.heightV,
          z: c1.z + r.vAxis.z * r.heightV,
        };
        const c3 = {
          x: c0.x + r.vAxis.x * r.heightV,
          y: c0.y + r.vAxis.y * r.heightV,
          z: c0.z + r.vAxis.z * r.heightV,
        };
        const pts = [c0, c1, c2, c3];
        for (let i = 0; i < 4; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % 4];
          const line = new Line(new XYZ(a.x, a.y, a.z), new XYZ(b.x, b.y, b.z));
          line.layer = layer;
          line.color = color;
          target.entities.add(line);
        }
      } else {
        const poly = new LwPolyline();
        poly.isClosed = true;
        poly.elevation = r.origin.z;
        poly.layer = layer;
        poly.color = color;
        poly.vertices = [
          new LwPolylineVertex(new XY(r.origin.x, r.origin.y)),
          new LwPolylineVertex(new XY(r.origin.x + r.widthX, r.origin.y)),
          new LwPolylineVertex(new XY(r.origin.x + r.widthX, r.origin.y + r.lengthY)),
          new LwPolylineVertex(new XY(r.origin.x, r.origin.y + r.lengthY)),
        ];
        target.entities.add(poly);
      }
    };

    const defSolids = doc.solids.filter((s) => s.componentDefId === def.id);
    for (const s of defSolids) {
      const layer = getOrCreateLayer(s.camKind);
      const col = getCamLayerColor(s.camKind);
      if (s.kind === "box") {
        addBoxToAcadTarget(blk, s, layer, col);
      } else if (s.kind === "cylinder") {
        addCylinderToAcadTarget(blk, s, layer, col);
      } else if (s.kind === "brep") {
        addBRepToAcadTarget(blk, s, layer, col);
      } else {
        addProfileToBlockOrModel(blk, s.segments, s.zBottom, s.heightMm, layer, col);
      }
    }

    for (const l of doc.sketchLines.filter((x) => x.componentDefId === def.id)) {
      const line = new Line(new XYZ(l.p1.x, l.p1.y, l.p1.z), new XYZ(l.p2.x, l.p2.y, l.p2.z));
      line.layer = getOrCreateLayer(l.camKind);
      line.color = getCamLayerColor(l.camKind);
      blk.entities.add(line);
    }
    for (const r of doc.sketchRects.filter((x) => x.componentDefId === def.id)) {
      addRectToAcadTarget(blk, r, getOrCreateLayer(r.camKind), getCamLayerColor(r.camKind));
    }
    for (const c of doc.sketchCircles.filter((x) => x.componentDefId === def.id)) {
      const cir = new Circle(new XYZ(c.center.x, c.center.y, c.center.z), c.radiusMm);
      const n = normalizeVec(c.normal);
      cir.normal = new XYZ(n.x, n.y, n.z);
      cir.layer = getOrCreateLayer(c.camKind);
      cir.color = getCamLayerColor(c.camKind);
      blk.entities.add(cir);
    }
    for (const a of doc.sketchArcs.filter((x) => x.componentDefId === def.id)) {
      let startAng = a.startAngleRad;
      let endAng = a.endAngleRad;
      if (endAng < startAng) [startAng, endAng] = [endAng, startAng];
      const arc = new Arc(new XYZ(a.center.x, a.center.y, a.center.z), a.radiusMm, startAng, endAng);
      const n = normalizeVec(a.normal);
      arc.normal = new XYZ(n.x, n.y, n.z);
      arc.layer = getOrCreateLayer(a.camKind);
      arc.color = getCamLayerColor(a.camKind);
      blk.entities.add(arc);
    }
    void addRectToAcadTarget;
  });

  // Place component instances (identity axes use Block Insert; 3D-rotated axes emit transformed world geometry)
  for (const inst of doc.componentInstances) {
    if (isIdentityComponentAxes(inst.axes)) {
      const blk = blockByDefId.get(inst.definitionId);
      if (!blk) continue;
      const ins = new Insert(blk);
      ins.insertPoint = new XYZ(inst.offset.x, inst.offset.y, inst.offset.z);
      ins.layer = getOrCreateLayer("kontur");
      modelSpace.entities.add(ins);
      continue;
    }

    const tx = (p: CadVec3) => compLocalToWorld(p, inst.offset, inst.axes);
    const td = (d: CadVec3) => compDirToWorld(d, inst.axes);

    for (const s of doc.solids.filter((x) => x.componentDefId === inst.definitionId)) {
      const layer = getOrCreateLayer(s.camKind);
      const col = getCamLayerColor(s.camKind);
      if (s.kind === "box") {
        const x = s.origin.x;
        const y = s.origin.y;
        const z = s.origin.z;
        const x1 = x + s.sizeX;
        const y1 = y + s.sizeY;
        const z1 = z + s.sizeZ;
        const corners = [
          tx({ x, y, z }),
          tx({ x: x1, y, z }),
          tx({ x: x1, y: y1, z }),
          tx({ x, y: y1, z }),
          tx({ x, y, z: z1 }),
          tx({ x: x1, y, z: z1 }),
          tx({ x: x1, y: y1, z: z1 }),
          tx({ x, y: y1, z: z1 }),
        ];
        const pairs: [number, number][] = [
          [0, 1], [1, 2], [2, 3], [3, 0],
          [4, 5], [5, 6], [6, 7], [7, 4],
          [0, 4], [1, 5], [2, 6], [3, 7],
        ];
        for (const [i, j] of pairs) {
          const line = new Line(
            new XYZ(corners[i].x, corners[i].y, corners[i].z),
            new XYZ(corners[j].x, corners[j].y, corners[j].z)
          );
          line.layer = layer;
          line.color = col;
          modelSpace.entities.add(line);
        }
      } else if (s.kind === "cylinder") {
        const n = normalizeVec(td(s.normal));
        const botC = tx(s.center);
        const topC = {
          x: botC.x + n.x * s.heightMm,
          y: botC.y + n.y * s.heightMm,
          z: botC.z + n.z * s.heightMm,
        };
        const cBot = new Circle(new XYZ(botC.x, botC.y, botC.z), s.radiusMm);
        cBot.normal = new XYZ(n.x, n.y, n.z);
        cBot.thickness = s.heightMm;
        cBot.layer = layer;
        cBot.color = col;
        modelSpace.entities.add(cBot);

        const cTop = new Circle(new XYZ(topC.x, topC.y, topC.z), s.radiusMm);
        cTop.normal = new XYZ(n.x, n.y, n.z);
        cTop.layer = layer;
        cTop.color = col;
        modelSpace.entities.add(cTop);
      } else if (s.kind === "brep") {
        const seen = new Set<string>();
        for (const f of s.faces) {
          for (let i = 0; i < f.vertexIndices.length; i++) {
            const ia = f.vertexIndices[i];
            const ib = f.vertexIndices[(i + 1) % f.vertexIndices.length];
            const lo = Math.min(ia, ib);
            const hi = Math.max(ia, ib);
            const key = `${lo}_${hi}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const pa = tx(s.vertices[lo]);
            const pb = tx(s.vertices[hi]);
            const line = new Line(new XYZ(pa.x, pa.y, pa.z), new XYZ(pb.x, pb.y, pb.z));
            line.layer = layer;
            line.color = col;
            modelSpace.entities.add(line);
          }
        }
      } else {
        const z0 = s.zBottom;
        const z1 = s.zBottom + s.heightMm;
        const nWorld = normalizeVec(td({ x: 0, y: 0, z: 1 }));
        for (const seg of s.segments) {
          if (seg.type === "line") {
            const b1 = tx({ x: seg.p1.x, y: seg.p1.y, z: z0 });
            const b2 = tx({ x: seg.p2.x, y: seg.p2.y, z: z0 });
            const lBot = new Line(new XYZ(b1.x, b1.y, b1.z), new XYZ(b2.x, b2.y, b2.z));
            lBot.layer = layer;
            lBot.color = col;
            modelSpace.entities.add(lBot);
            if (s.heightMm > 0.01) {
              const t1 = tx({ x: seg.p1.x, y: seg.p1.y, z: z1 });
              const t2 = tx({ x: seg.p2.x, y: seg.p2.y, z: z1 });
              const lTop = new Line(new XYZ(t1.x, t1.y, t1.z), new XYZ(t2.x, t2.y, t2.z));
              lTop.layer = layer;
              lTop.color = col;
              modelSpace.entities.add(lTop);
              const lVert = new Line(new XYZ(b1.x, b1.y, b1.z), new XYZ(t1.x, t1.y, t1.z));
              lVert.layer = layer;
              lVert.color = col;
              modelSpace.entities.add(lVert);
            }
          } else {
            const cBot = tx({ x: seg.center.x, y: seg.center.y, z: z0 });
            const steps = 16;
            for (let k = 0; k < steps; k++) {
              const a0 = seg.startAngleRad + ((seg.endAngleRad - seg.startAngleRad) * k) / steps;
              const a1 = seg.startAngleRad + ((seg.endAngleRad - seg.startAngleRad) * (k + 1)) / steps;
              const pA = tx({ x: seg.center.x + seg.radiusMm * Math.cos(a0), y: seg.center.y + seg.radiusMm * Math.sin(a0), z: z0 });
              const pB = tx({ x: seg.center.x + seg.radiusMm * Math.cos(a1), y: seg.center.y + seg.radiusMm * Math.sin(a1), z: z0 });
              const lb = new Line(new XYZ(pA.x, pA.y, pA.z), new XYZ(pB.x, pB.y, pB.z));
              lb.layer = layer;
              lb.color = col;
              modelSpace.entities.add(lb);
              if (s.heightMm > 0.01) {
                const qA = tx({ x: seg.center.x + seg.radiusMm * Math.cos(a0), y: seg.center.y + seg.radiusMm * Math.sin(a0), z: z1 });
                const qB = tx({ x: seg.center.x + seg.radiusMm * Math.cos(a1), y: seg.center.y + seg.radiusMm * Math.sin(a1), z: z1 });
                const lt = new Line(new XYZ(qA.x, qA.y, qA.z), new XYZ(qB.x, qB.y, qB.z));
                lt.layer = layer;
                lt.color = col;
                modelSpace.entities.add(lt);
              }
            }
            if (s.heightMm > 0.01) {
              const bStart = tx({ x: seg.p1.x, y: seg.p1.y, z: z0 });
              const tStart = tx({ x: seg.p1.x, y: seg.p1.y, z: z1 });
              const lVert = new Line(new XYZ(bStart.x, bStart.y, bStart.z), new XYZ(tStart.x, tStart.y, tStart.z));
              lVert.layer = layer;
              lVert.color = col;
              modelSpace.entities.add(lVert);
            }
            void cBot;
            void nWorld;
          }
        }
      }
    }

    for (const l of doc.sketchLines.filter((x) => x.componentDefId === inst.definitionId)) {
      const p1 = tx(l.p1);
      const p2 = tx(l.p2);
      const line = new Line(new XYZ(p1.x, p1.y, p1.z), new XYZ(p2.x, p2.y, p2.z));
      line.layer = getOrCreateLayer(l.camKind);
      line.color = getCamLayerColor(l.camKind);
      modelSpace.entities.add(line);
    }
    for (const r of doc.sketchRects.filter((x) => x.componentDefId === inst.definitionId)) {
      const layer = getOrCreateLayer(r.camKind);
      const col = getCamLayerColor(r.camKind);
      const pts =
        r.uAxis && r.vAxis && r.widthU !== undefined && r.heightV !== undefined
          ? [
              tx(r.origin),
              tx({
                x: r.origin.x + r.uAxis.x * r.widthU,
                y: r.origin.y + r.uAxis.y * r.widthU,
                z: r.origin.z + r.uAxis.z * r.widthU,
              }),
              tx({
                x: r.origin.x + r.uAxis.x * r.widthU + r.vAxis.x * r.heightV,
                y: r.origin.y + r.uAxis.y * r.widthU + r.vAxis.y * r.heightV,
                z: r.origin.z + r.uAxis.z * r.widthU + r.vAxis.z * r.heightV,
              }),
              tx({
                x: r.origin.x + r.vAxis.x * r.heightV,
                y: r.origin.y + r.vAxis.y * r.heightV,
                z: r.origin.z + r.vAxis.z * r.heightV,
              }),
            ]
          : [
              tx(r.origin),
              tx({ x: r.origin.x + r.widthX, y: r.origin.y, z: r.origin.z }),
              tx({ x: r.origin.x + r.widthX, y: r.origin.y + r.lengthY, z: r.origin.z }),
              tx({ x: r.origin.x, y: r.origin.y + r.lengthY, z: r.origin.z }),
            ];
      for (let i = 0; i < 4; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % 4];
        const line = new Line(new XYZ(a.x, a.y, a.z), new XYZ(b.x, b.y, b.z));
        line.layer = layer;
        line.color = col;
        modelSpace.entities.add(line);
      }
    }
    for (const c of doc.sketchCircles.filter((x) => x.componentDefId === inst.definitionId)) {
      const cen = tx(c.center);
      const cir = new Circle(new XYZ(cen.x, cen.y, cen.z), c.radiusMm);
      const n = normalizeVec(td(c.normal));
      cir.normal = new XYZ(n.x, n.y, n.z);
      cir.layer = getOrCreateLayer(c.camKind);
      cir.color = getCamLayerColor(c.camKind);
      modelSpace.entities.add(cir);
    }
    for (const a of doc.sketchArcs.filter((x) => x.componentDefId === inst.definitionId)) {
      const cen = tx(a.center);
      const steps = 16;
      const layer = getOrCreateLayer(a.camKind);
      const col = getCamLayerColor(a.camKind);
      const pStart = tx(a.p1);
      const u = normalizeVec({ x: pStart.x - cen.x, y: pStart.y - cen.y, z: pStart.z - cen.z });
      const mir = isComponentAxesMirrored(inst.axes);
      const nRaw = normalizeVec(td(a.normal));
      const n = mir ? { x: -nRaw.x, y: -nRaw.y, z: -nRaw.z } : nRaw;
      const v = normalizeVec(crossVec(n, u));
      let sweep = a.endAngleRad - a.startAngleRad;
      if (Math.abs(sweep) < 1e-4) sweep = Math.PI / 2;
      for (let k = 0; k < steps; k++) {
        const ang0 = (sweep * k) / steps;
        const ang1 = (sweep * (k + 1)) / steps;
        const p0 = {
          x: cen.x + (u.x * Math.cos(ang0) + v.x * Math.sin(ang0)) * a.radiusMm,
          y: cen.y + (u.y * Math.cos(ang0) + v.y * Math.sin(ang0)) * a.radiusMm,
          z: cen.z + (u.z * Math.cos(ang0) + v.z * Math.sin(ang0)) * a.radiusMm,
        };
        const p1 = {
          x: cen.x + (u.x * Math.cos(ang1) + v.x * Math.sin(ang1)) * a.radiusMm,
          y: cen.y + (u.y * Math.cos(ang1) + v.y * Math.sin(ang1)) * a.radiusMm,
          z: cen.z + (u.z * Math.cos(ang1) + v.z * Math.sin(ang1)) * a.radiusMm,
        };
        const seg = new Line(new XYZ(p0.x, p0.y, p0.z), new XYZ(p1.x, p1.y, p1.z));
        seg.layer = layer;
        seg.color = col;
        modelSpace.entities.add(seg);
      }
    }
  }

  // Place loose solids
  for (const s of doc.solids) {
    if (s.componentDefId) continue;
    const layer = getOrCreateLayer(s.camKind);
    const col = getCamLayerColor(s.camKind);
    if (s.kind === "box") {
      addBoxToAcadTarget(modelSpace, s, layer, col);
    } else if (s.kind === "cylinder") {
      addCylinderToAcadTarget(modelSpace, s, layer, col);
    } else if (s.kind === "brep") {
      const seen = new Set<string>();
      for (const f of s.faces) {
        for (let i = 0; i < f.vertexIndices.length; i++) {
          const ia = f.vertexIndices[i];
          const ib = f.vertexIndices[(i + 1) % f.vertexIndices.length];
          const lo = Math.min(ia, ib);
          const hi = Math.max(ia, ib);
          const key = `${lo}_${hi}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const pa = s.vertices[lo];
          const pb = s.vertices[hi];
          const line = new Line(new XYZ(pa.x, pa.y, pa.z), new XYZ(pb.x, pb.y, pb.z));
          line.layer = layer;
          line.color = col;
          modelSpace.entities.add(line);
        }
      }
    } else {
      addProfileToBlockOrModel(modelSpace, s.segments, s.zBottom, s.heightMm, layer, col);
    }
  }

  // Place loose analytical sketch geometry
  for (const l of doc.sketchLines) {
    if (l.componentDefId) continue;
    const line = new Line(
      new XYZ(l.p1.x, l.p1.y, l.p1.z),
      new XYZ(l.p2.x, l.p2.y, l.p2.z)
    );
    line.layer = getOrCreateLayer(l.camKind);
    line.color = getCamLayerColor(l.camKind);
    modelSpace.entities.add(line);
  }

  for (const r of doc.sketchRects) {
    if (r.componentDefId) continue;
    const layer = getOrCreateLayer(r.camKind);
    const col = getCamLayerColor(r.camKind);
    if (r.uAxis && r.vAxis && r.widthU !== undefined && r.heightV !== undefined) {
      const c0 = r.origin;
      const c1 = {
        x: c0.x + r.uAxis.x * r.widthU,
        y: c0.y + r.uAxis.y * r.widthU,
        z: c0.z + r.uAxis.z * r.widthU,
      };
      const c2 = {
        x: c1.x + r.vAxis.x * r.heightV,
        y: c1.y + r.vAxis.y * r.heightV,
        z: c1.z + r.vAxis.z * r.heightV,
      };
      const c3 = {
        x: c0.x + r.vAxis.x * r.heightV,
        y: c0.y + r.vAxis.y * r.heightV,
        z: c0.z + r.vAxis.z * r.heightV,
      };
      const pts = [c0, c1, c2, c3];
      for (let i = 0; i < 4; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % 4];
        const line = new Line(new XYZ(a.x, a.y, a.z), new XYZ(b.x, b.y, b.z));
        line.layer = layer;
        line.color = col;
        modelSpace.entities.add(line);
      }
    } else {
      const poly = new LwPolyline();
      poly.isClosed = true;
      poly.elevation = r.origin.z;
      poly.layer = layer;
      poly.color = col;
      poly.vertices = [
        new LwPolylineVertex(new XY(r.origin.x, r.origin.y)),
        new LwPolylineVertex(new XY(r.origin.x + r.widthX, r.origin.y)),
        new LwPolylineVertex(new XY(r.origin.x + r.widthX, r.origin.y + r.lengthY)),
        new LwPolylineVertex(new XY(r.origin.x, r.origin.y + r.lengthY)),
      ];
      modelSpace.entities.add(poly);
    }
  }

  for (const c of doc.sketchCircles) {
    if (c.componentDefId) continue;
    const cir = new Circle(
      new XYZ(c.center.x, c.center.y, c.center.z),
      c.radiusMm
    );
    const n = normalizeVec(c.normal);
    cir.normal = new XYZ(n.x, n.y, n.z);
    cir.layer = getOrCreateLayer(c.camKind);
    cir.color = getCamLayerColor(c.camKind);
    modelSpace.entities.add(cir);

    const lbl = new TextEntity(c.name);
    lbl.insertPoint = new XYZ(
      c.center.x + c.radiusMm + 3,
      c.center.y + 1,
      c.center.z
    );
    lbl.height = 5;
    lbl.layer = cir.layer;
    modelSpace.entities.add(lbl);
  }

  for (const a of doc.sketchArcs) {
    if (a.componentDefId) continue;
    let startAng = a.startAngleRad;
    let endAng = a.endAngleRad;
    if (endAng < startAng) {
      [startAng, endAng] = [endAng, startAng];
    }
    const arc = new Arc(
      new XYZ(a.center.x, a.center.y, a.center.z),
      a.radiusMm,
      startAng,
      endAng
    );
    const n = normalizeVec(a.normal);
    arc.normal = new XYZ(n.x, n.y, n.z);
    arc.layer = getOrCreateLayer(a.camKind);
    arc.color = getCamLayerColor(a.camKind);
    modelSpace.entities.add(arc);
  }

  for (const d of doc.dimensions) {
    const off = d.offsetVec ?? { x: 0, y: 0, z: 0 };
    const q1 = addVec(d.p1, off);
    const q2 = addVec(d.p2, off);
    const dimLine = new Line(
      new XYZ(q1.x, q1.y, q1.z),
      new XYZ(q2.x, q2.y, q2.z)
    );
    dimLine.layer = dimLayer;
    modelSpace.entities.add(dimLine);

    if (Math.hypot(off.x, off.y, off.z) > 0.5) {
      const ext1 = new Line(
        new XYZ(d.p1.x, d.p1.y, d.p1.z),
        new XYZ(q1.x, q1.y, q1.z)
      );
      ext1.layer = dimLayer;
      modelSpace.entities.add(ext1);

      const ext2 = new Line(
        new XYZ(d.p2.x, d.p2.y, d.p2.z),
        new XYZ(q2.x, q2.y, q2.z)
      );
      ext2.layer = dimLayer;
      modelSpace.entities.add(ext2);
    }

    const txt = new TextEntity(`${d.distanceMm.toFixed(1)} mm`);
    txt.insertPoint = new XYZ(
      (q1.x + q2.x) / 2,
      (q1.y + q2.y) / 2 + 4,
      (q1.z + q2.z) / 2
    );
    txt.height = 6;
    txt.layer = dimLayer;
    modelSpace.entities.add(txt);
  }

  return cadDoc;
}

export function exportCadToDxf(doc: CadProjectDoc): string {
  const cadDoc = buildAcadDocument(doc);
  const chunks: string[] = [];
  DxfWriter.writeToStream(
    {
      write(chunk: string) {
        chunks.push(chunk);
      },
    },
    cadDoc,
    false
  );
  return chunks.join("");
}

export function exportCadToDwg(doc: CadProjectDoc): Uint8Array {
  const cadDoc = buildAcadDocument(doc);
  return DwgWriter.writeToBuffer(cadDoc);
}

// ============================================================================
// 3. REAL BINARY SKETCHUP (.skp) EXPORTER (via openskp - True ArcCurve + Components)
// ============================================================================

function toSkpPt(p: CadVec3): Point3 {
  return [p.x * MM_TO_INCH, p.y * MM_TO_INCH, p.z * MM_TO_INCH];
}

function addBoxToSkpTarget(
  target: Pick<ComponentDefinitionBuilder, "addFace">,
  box: CadSolidBox,
  material: number,
  layer: number
) {
  const x0 = box.origin.x * MM_TO_INCH;
  const x1 = (box.origin.x + box.sizeX) * MM_TO_INCH;
  const y0 = box.origin.y * MM_TO_INCH;
  const y1 = (box.origin.y + box.sizeY) * MM_TO_INCH;
  const z0 = box.origin.z * MM_TO_INCH;
  const z1 = (box.origin.z + box.sizeZ) * MM_TO_INCH;

  const opts = {
    material,
    layer,
    attributes: { cam_name: box.name, cam_kind: box.camKind },
    attributeDictName: "dynamic_attributes",
  };

  // Bottom (-Z)
  target.addFace(
    [
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
      [x1, y0, z0],
    ],
    opts
  );
  // Top (+Z)
  target.addFace(
    [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
    opts
  );
  // Front (-Y)
  target.addFace(
    [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ],
    opts
  );
  // Back (+Y)
  target.addFace(
    [
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y1, z1],
      [x1, y1, z1],
    ],
    opts
  );
  // Left (-X)
  target.addFace(
    [
      [x0, y1, z0],
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
    ],
    opts
  );
  // Right (+X)
  target.addFace(
    [
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
      [x1, y0, z1],
    ],
    opts
  );
}

function addCylinderToSkpTarget(
  target: Pick<ComponentDefinitionBuilder, "addCircle" | "addFace">,
  cyl: CadSolidCylinder,
  material: number,
  layer: number
) {
  const { n, u, v } = orthonormalBasis(cyl.normal);
  const rIn = cyl.radiusMm * MM_TO_INCH;
  const hIn = cyl.heightMm * MM_TO_INCH;
  const cBot: Point3 = toSkpPt(cyl.center);
  const cTop: Point3 = [
    cBot[0] + n.x * hIn,
    cBot[1] + n.y * hIn,
    cBot[2] + n.z * hIn,
  ];
  const segments = 32;
  const attrs = {
    cam_name: cyl.name,
    cam_kind: cyl.camKind,
    diameter_mm: `${(cyl.radiusMm * 2).toFixed(1)}`,
    depth_mm: `${cyl.heightMm.toFixed(1)}`,
    is_hole: cyl.isHole ? "1" : "0",
  };

  // True SketchUp ArcCurve circles at bottom & top!
  target.addCircle(cTop, [n.x, n.y, n.z], rIn, {
    numSegments: segments,
    material,
    layer,
    attributes: attrs,
    attributeDictName: "dynamic_attributes",
  });
  target.addCircle(cBot, [-n.x, -n.y, -n.z], rIn, {
    numSegments: segments,
    material,
    layer,
    attributes: attrs,
    attributeDictName: "dynamic_attributes",
  });

  // Smooth side quads connecting bottom & top circle rim
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const cos0 = Math.cos(a0);
    const sin0 = Math.sin(a0);
    const cos1 = Math.cos(a1);
    const sin1 = Math.sin(a1);

    const p0: Point3 = [
      cBot[0] + (u.x * cos0 + v.x * sin0) * rIn,
      cBot[1] + (u.y * cos0 + v.y * sin0) * rIn,
      cBot[2] + (u.z * cos0 + v.z * sin0) * rIn,
    ];
    const p1: Point3 = [
      cBot[0] + (u.x * cos1 + v.x * sin1) * rIn,
      cBot[1] + (u.y * cos1 + v.y * sin1) * rIn,
      cBot[2] + (u.z * cos1 + v.z * sin1) * rIn,
    ];
    const q1: Point3 = [p1[0] + n.x * hIn, p1[1] + n.y * hIn, p1[2] + n.z * hIn];
    const q0: Point3 = [p0[0] + n.x * hIn, p0[1] + n.y * hIn, p0[2] + n.z * hIn];

    target.addFace([p0, p1, q1, q0], {
      material,
      layer,
      softEdges: true,
      smoothEdges: true,
    });
  }
}

function addExtrudedShapeToSkpTarget(
  target: Pick<ComponentDefinitionBuilder, "addFace" | "addArc">,
  shape: CadSolidExtrudedShape,
  material: number,
  layer: number
) {
  const z0 = shape.zBottom * MM_TO_INCH;
  const z1 = (shape.zBottom + shape.heightMm) * MM_TO_INCH;
  const ring2D: Array<[number, number]> = [];

  for (const seg of shape.segments) {
    if (seg.type === "line") {
      ring2D.push([seg.p1.x * MM_TO_INCH, seg.p1.y * MM_TO_INCH]);
    } else {
      const steps = 24;
      for (let i = 0; i < steps; i++) {
        const t =
          seg.startAngleRad + ((seg.endAngleRad - seg.startAngleRad) * i) / steps;
        ring2D.push([
          (seg.center.x + seg.radiusMm * Math.cos(t)) * MM_TO_INCH,
          (seg.center.y + seg.radiusMm * Math.sin(t)) * MM_TO_INCH,
        ]);
      }
      // Also emit true SketchUp ArcCurve metadata for top & bottom edges!
      const cIn: Point3 = [
        seg.center.x * MM_TO_INCH,
        seg.center.y * MM_TO_INCH,
        z1,
      ];
      const cInBot: Point3 = [cIn[0], cIn[1], z0];
      target.addArc(
        cIn,
        [0, 0, 1],
        seg.radiusMm * MM_TO_INCH,
        seg.startAngleRad,
        seg.endAngleRad,
        { numSegments: steps }
      );
      target.addArc(
        cInBot,
        [0, 0, 1],
        seg.radiusMm * MM_TO_INCH,
        seg.startAngleRad,
        seg.endAngleRad,
        { numSegments: steps }
      );
    }
  }

  if (ring2D.length < 3) return;
  const topPts: Point3[] = ring2D.map(([x, y]) => [x, y, z1]);
  const botPts: Point3[] = [...ring2D].reverse().map(([x, y]) => [x, y, z0]);

  const faceOpts = {
    material,
    layer,
    attributes: { cam_name: shape.name, cam_kind: shape.camKind },
    attributeDictName: "dynamic_attributes",
  };
  target.addFace(topPts, faceOpts);
  target.addFace(botPts, faceOpts);

  for (let i = 0; i < ring2D.length; i++) {
    const next = (i + 1) % ring2D.length;
    const [x0, y0] = ring2D[i];
    const [x1, y1] = ring2D[next];
    target.addFace(
      [
        [x0, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x0, y0, z1],
      ],
      { material, layer }
    );
  }
}

function addBRepToSkpTarget(
  target: Pick<ComponentDefinitionBuilder, "addFace">,
  brep: CadSolidBRep,
  material: number,
  layer: number
) {
  const opts = {
    material,
    layer,
    attributes: { cam_name: brep.name, cam_kind: brep.camKind },
    attributeDictName: "dynamic_attributes",
  };
  const addSafeTri = (a: Point3, b: Point3, c: Point3) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz <= 1e-16) return;
    target.addFace([a, b, c], opts);
  };
  for (const f of brep.faces) {
    if (f.vertexIndices.length < 3) continue;
    const pts: Point3[] = f.vertexIndices.map((idx) => toSkpPt(brep.vertices[idx]));
    let isPlanar = true;
    if (pts.length > 3) {
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < pts.length; i++) {
        const p0 = pts[i];
        const p1 = pts[(i + 1) % pts.length];
        nx += (p0[1] - p1[1]) * (p0[2] + p1[2]);
        ny += (p0[2] - p1[2]) * (p0[0] + p1[0]);
        nz += (p0[0] - p1[0]) * (p0[1] + p1[1]);
      }
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen <= 1e-12) {
        isPlanar = false;
      } else {
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;
        const pRef = pts[0];
        for (let i = 1; i < pts.length; i++) {
          const d = Math.abs(
            (pts[i][0] - pRef[0]) * nx +
              (pts[i][1] - pRef[1]) * ny +
              (pts[i][2] - pRef[2]) * nz
          );
          if (d > 5e-7) {
            isPlanar = false;
            break;
          }
        }
      }
    }
    if (isPlanar) {
      try {
        target.addFace(pts, opts);
        continue;
      } catch {
        // Fallback to triangles if openskp plane fit still rejects edge-case polygon
      }
    }
    for (let i = 1; i < pts.length - 1; i++) {
      addSafeTri(pts[0], pts[i], pts[i + 1]);
    }
  }
}

function addSketchFaceToSkpTarget(
  target: Pick<ComponentDefinitionBuilder, "addFace">,
  face: CadSketchFace,
  material: number,
  layer: number
) {
  if (face.boundaryPoints.length < 3) return;
  target.addFace(face.boundaryPoints.map(toSkpPt), {
    material,
    layer,
    attributes: { cam_name: face.name, cam_kind: face.camKind },
    attributeDictName: "dynamic_attributes",
  });
}

function addSketchRectToSkpTarget(
  target: Pick<ComponentDefinitionBuilder, "addFace">,
  r: CadSketchRect,
  material: number,
  layer: number
) {
  const pts: CadVec3[] =
    r.uAxis && r.vAxis && r.widthU !== undefined && r.heightV !== undefined
      ? [
          r.origin,
          {
            x: r.origin.x + r.uAxis.x * r.widthU,
            y: r.origin.y + r.uAxis.y * r.widthU,
            z: r.origin.z + r.uAxis.z * r.widthU,
          },
          {
            x: r.origin.x + r.uAxis.x * r.widthU + r.vAxis.x * r.heightV,
            y: r.origin.y + r.uAxis.y * r.widthU + r.vAxis.y * r.heightV,
            z: r.origin.z + r.uAxis.z * r.widthU + r.vAxis.z * r.heightV,
          },
          {
            x: r.origin.x + r.vAxis.x * r.heightV,
            y: r.origin.y + r.vAxis.y * r.heightV,
            z: r.origin.z + r.vAxis.z * r.heightV,
          },
        ]
      : [
          r.origin,
          { x: r.origin.x + r.widthX, y: r.origin.y, z: r.origin.z },
          { x: r.origin.x + r.widthX, y: r.origin.y + r.lengthY, z: r.origin.z },
          { x: r.origin.x, y: r.origin.y + r.lengthY, z: r.origin.z },
        ];
  target.addFace(pts.map(toSkpPt), {
    material,
    layer,
    attributeDictName: "dynamic_attributes",
    attributes: { cam_name: r.name, cam_kind: r.camKind },
  });
}

export function exportCadToSkp(doc: CadProjectDoc): Uint8Array {
  const builder = createSkpBuilder();
  const cutlist = generateCutlistReport(doc);

  // 1. Register Materials FIRST (openskp strict ordering!)
  const matHandles = new Map<CadMaterialId, number>();
  (Object.keys(CAD_MATERIALS) as CadMaterialId[]).forEach((matId) => {
    const def = CAD_MATERIALS[matId];
    const [r, g, b] = hexToRgb(def.baseHex);
    matHandles.set(matId, builder.addMaterial(def.label, [r, g, b], 1.0));
  });

  // 2. Register Layers SECOND
  const layerHandles = new Map<string, number>();
  const layerSpecs: Array<[string, [number, number, number]]> = [
    ["0_Kontur", [59, 130, 246]],
    ["CAM_Bohrung", [6, 182, 212]],
    ["CAM_Sackloch", [234, 179, 8]],
    ["CAM_Langloch", [217, 70, 239]],
    ["CAM_Tasche", [239, 68, 68]],
    ["CAM_Nut", [249, 115, 22]],
    ["CAM_Schwalbenschwanz", [168, 85, 247]],
    ["CAM_Saegeschnitt", [100, 116, 139]],
    ["CAM_Bogen", [16, 185, 129]],
    ["Hilfslinien_Masse", [148, 163, 184]],
  ];
  layerSpecs.forEach(([name, col]) => {
    layerHandles.set(name, builder.addLayer(name, { color: col }));
  });
  const getLayer = (camKind: CadCamKind) =>
    layerHandles.get(getCamLayerName(camKind)) ?? layerHandles.get("0_Kontur")!;

  // 3. Component Definitions THIRD
  const compBuilders = new Map<string, ComponentDefinitionBuilder>();
  for (const def of doc.componentDefs) {
    const defSolids = doc.solids.filter((s) => s.componentDefId === def.id);
    const defFaces = doc.sketchFaces.filter((f) => f.componentDefId === def.id);
    const defLines = doc.sketchLines.filter((l) => l.componentDefId === def.id);
    const defArcs = doc.sketchArcs.filter((a) => a.componentDefId === def.id);
    const defCircles = doc.sketchCircles.filter((c) => c.componentDefId === def.id);
    const defRects = doc.sketchRects.filter((r) => r.componentDefId === def.id);
    if (
      defSolids.length === 0 &&
      defFaces.length === 0 &&
      defLines.length === 0 &&
      defCircles.length === 0 &&
      defRects.length === 0
    ) {
      continue;
    }

    const cutRow = cutlist.rows.find((r) => r.definitionId === def.id);
    const matHandle = matHandles.get(def.materialId)!;
    const finishLabel =
      CAD_SURFACE_FINISHES[def.surfaceFinish]?.label ?? def.surfaceFinish;

    const compBuilder = builder.addComponentDefinition(
      def.definitionName,
      (defB) => {
        for (const s of defSolids) {
          const { materialId } = getSolidMaterialAndFinish(s, doc);
          const sMat = matHandles.get(materialId) ?? matHandle;
          const sLayer = getLayer(s.camKind);
          if (s.kind === "box") {
            addBoxToSkpTarget(defB, s, sMat, sLayer);
          } else if (s.kind === "cylinder") {
            addCylinderToSkpTarget(defB, s, sMat, sLayer);
          } else if (s.kind === "brep") {
            addBRepToSkpTarget(defB, s, sMat, sLayer);
          } else {
            addExtrudedShapeToSkpTarget(defB, s, sMat, sLayer);
          }
        }
        for (const sf of defFaces) {
          addSketchFaceToSkpTarget(
            defB,
            sf,
            matHandles.get(sf.materialId) ?? matHandle,
            getLayer(sf.camKind)
          );
        }
        for (const r of defRects) {
          addSketchRectToSkpTarget(defB, r, matHandle, getLayer(r.camKind));
        }
        for (const c of defCircles) {
          defB.addCircle(
            toSkpPt(c.center),
            [c.normal.x, c.normal.y, c.normal.z],
            c.radiusMm * MM_TO_INCH,
            { numSegments: 32, material: matHandle, layer: getLayer(c.camKind) }
          );
        }
        for (const a of defArcs) {
          let sAng = a.startAngleRad;
          let eAng = a.endAngleRad;
          if (eAng < sAng) [sAng, eAng] = [eAng, sAng];
          defB.addArc(
            toSkpPt(a.center),
            [a.normal.x, a.normal.y, a.normal.z],
            a.radiusMm * MM_TO_INCH,
            sAng,
            eAng,
            { numSegments: 24 }
          );
        }
        for (const l of defLines) {
          defB.addPolyline([toSkpPt(l.p1), toSkpPt(l.p2)], { closed: false });
        }
      },
      {
        attributeDictName: "dynamic_attributes",
        attributes: {
          cutlist_material: CAD_MATERIALS[def.materialId]?.label ?? def.materialId,
          cutlist_finish: finishLabel,
          cutlist_grain: def.grainAxis,
          cam_features: cutRow?.camFeaturesSummary ?? "",
        },
      }
    );
    compBuilders.set(def.id, compBuilder);
  }

  // 4. Component Instances + Root Geometry LAST
  for (const inst of doc.componentInstances) {
    const cb = compBuilders.get(inst.definitionId);
    if (!cb) continue;
    const def = doc.componentDefs.find((d) => d.id === inst.definitionId);
    const ax = normalizeComponentAxes(inst.axes);
    const matrix3x3 = isIdentityComponentAxes(inst.axes)
      ? undefined
      : ([
          ax.xAxis.x,
          ax.yAxis.x,
          ax.zAxis.x,
          ax.xAxis.y,
          ax.yAxis.y,
          ax.zAxis.y,
          ax.xAxis.z,
          ax.yAxis.z,
          ax.zAxis.z,
        ] as [
          number,
          number,
          number,
          number,
          number,
          number,
          number,
          number,
          number
        ]);
    builder.addInstance(cb, {
      name: inst.instanceName,
      translation: toSkpPt(inst.offset),
      matrix3x3,
      material: def ? matHandles.get(def.materialId) : undefined,
      layer: getLayer("kontur"),
      attributeDictName: "dynamic_attributes",
      attributes: {
        instance_name: inst.instanceName,
        definition: def?.definitionName ?? "",
      },
    });
  }

  // Loose solids
  for (const s of doc.solids) {
    if (s.componentDefId) continue;
    const sMat = matHandles.get(s.materialId)!;
    const sLayer = getLayer(s.camKind);
    if (s.kind === "box") {
      addBoxToSkpTarget(builder, s, sMat, sLayer);
    } else if (s.kind === "cylinder") {
      addCylinderToSkpTarget(builder, s, sMat, sLayer);
    } else if (s.kind === "brep") {
      addBRepToSkpTarget(builder, s, sMat, sLayer);
    } else {
      addExtrudedShapeToSkpTarget(builder, s, sMat, sLayer);
    }
  }

  // Loose analytical sketch circles & arcs & rects & faces & lines
  const defaultMat = matHandles.get("buche")!;
  for (const sf of doc.sketchFaces) {
    if (sf.componentDefId) continue;
    addSketchFaceToSkpTarget(
      builder,
      sf,
      matHandles.get(sf.materialId) ?? defaultMat,
      getLayer(sf.camKind)
    );
  }

  for (const c of doc.sketchCircles) {
    if (c.componentDefId) continue;
    builder.addCircle(
      toSkpPt(c.center),
      [c.normal.x, c.normal.y, c.normal.z],
      c.radiusMm * MM_TO_INCH,
      {
        numSegments: 32,
        material: defaultMat,
        layer: getLayer(c.camKind),
        attributeDictName: "dynamic_attributes",
        attributes: {
          cam_name: c.name,
          cam_kind: c.camKind,
          diameter_mm: `${(c.radiusMm * 2).toFixed(2)}`,
        },
      }
    );
  }

  for (const a of doc.sketchArcs) {
    if (a.componentDefId) continue;
    let sAng = a.startAngleRad;
    let eAng = a.endAngleRad;
    if (eAng < sAng) [sAng, eAng] = [eAng, sAng];
    builder.addArc(
      toSkpPt(a.center),
      [a.normal.x, a.normal.y, a.normal.z],
      a.radiusMm * MM_TO_INCH,
      sAng,
      eAng,
      { numSegments: 24 }
    );
  }

  for (const r of doc.sketchRects) {
    if (r.componentDefId) continue;
    addSketchRectToSkpTarget(builder, r, defaultMat, getLayer(r.camKind));
  }

  for (const l of doc.sketchLines) {
    if (l.componentDefId) continue;
    builder.addPolyline([toSkpPt(l.p1), toSkpPt(l.p2)], { closed: false });
  }

  for (const d of doc.dimensions) {
    const off = d.offsetVec ?? { x: 0, y: 0, z: 0 };
    const offLen = Math.hypot(off.x, off.y, off.z);
    const offInch = offLen > 0.1 ? offLen * MM_TO_INCH : 0.5;
    builder.addDimension(toSkpPt(d.p1), toSkpPt(d.p2), offInch);
  }

  return builder.toBytes();
}

export function getDocumentOverallBoundsMm(doc: CadProjectDoc) {
  const placed = collectPlacedSolids(doc);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const expand = (p: CadVec3) => {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  };
  for (const p of placed) {
    const b = getSolidLocalBounds(p.solid);
    const corners: CadVec3[] = [
      { x: b.minX, y: b.minY, z: b.minZ },
      { x: b.maxX, y: b.minY, z: b.minZ },
      { x: b.maxX, y: b.maxY, z: b.minZ },
      { x: b.minX, y: b.maxY, z: b.minZ },
      { x: b.minX, y: b.minY, z: b.maxZ },
      { x: b.maxX, y: b.minY, z: b.maxZ },
      { x: b.maxX, y: b.maxY, z: b.maxZ },
      { x: b.minX, y: b.maxY, z: b.maxZ },
    ];
    for (const c of corners) {
      expand(compLocalToWorld(c, p.offset, p.axes));
    }
  }
  const sketchPlacements = (compDefId?: string) => {
    if (!compDefId) return [{ off: { x: 0, y: 0, z: 0 }, axes: undefined }];
    const insts = doc.componentInstances.filter((i) => i.definitionId === compDefId);
    return insts.length > 0
      ? insts.map((i) => ({ off: i.offset, axes: i.axes }))
      : [{ off: { x: 0, y: 0, z: 0 }, axes: undefined }];
  };
  for (const c of doc.sketchCircles) {
    for (const pl of sketchPlacements(c.componentDefId)) {
      const wc = compLocalToWorld(c.center, pl.off, pl.axes);
      expand({ x: wc.x - c.radiusMm, y: wc.y - c.radiusMm, z: wc.z - c.radiusMm });
      expand({ x: wc.x + c.radiusMm, y: wc.y + c.radiusMm, z: wc.z + c.radiusMm });
    }
  }
  for (const r of doc.sketchRects) {
    for (const pl of sketchPlacements(r.componentDefId)) {
      expand(compLocalToWorld(r.origin, pl.off, pl.axes));
      if (r.uAxis && r.vAxis && r.widthU !== undefined && r.heightV !== undefined) {
        expand(
          compLocalToWorld(
            {
              x: r.origin.x + r.uAxis.x * r.widthU + r.vAxis.x * r.heightV,
              y: r.origin.y + r.uAxis.y * r.widthU + r.vAxis.y * r.heightV,
              z: r.origin.z + r.uAxis.z * r.widthU + r.vAxis.z * r.heightV,
            },
            pl.off,
            pl.axes
          )
        );
      } else {
        expand(
          compLocalToWorld(
            { x: r.origin.x + r.widthX, y: r.origin.y + r.lengthY, z: r.origin.z },
            pl.off,
            pl.axes
          )
        );
      }
    }
  }
  for (const l of doc.sketchLines) {
    for (const pl of sketchPlacements(l.componentDefId)) {
      expand(compLocalToWorld(l.p1, pl.off, pl.axes));
      expand(compLocalToWorld(l.p2, pl.off, pl.axes));
    }
  }
  for (const sf of doc.sketchFaces) {
    if (sf.hidden) continue;
    for (const pl of sketchPlacements(sf.componentDefId)) {
      for (const pt of sf.boundaryPoints) expand(compLocalToWorld(pt, pl.off, pl.axes));
    }
  }
  for (const sa of doc.sketchArcs) {
    if (sa.hidden) continue;
    for (const pl of sketchPlacements(sa.componentDefId)) {
      expand(compLocalToWorld(sa.p1, pl.off, pl.axes));
      expand(compLocalToWorld(sa.midPoint, pl.off, pl.axes));
      expand(compLocalToWorld(sa.p2, pl.off, pl.axes));
    }
  }
  if (!Number.isFinite(minX)) {
    return {
      minX: 0,
      maxX: 600,
      minY: 0,
      maxY: 270,
      minZ: 0,
      maxZ: 45,
      sizeX: 600,
      sizeY: 270,
      sizeZ: 45,
      center: { x: 300, y: 135, z: 22.5 },
    };
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    sizeX: maxX - minX,
    sizeY: maxY - minY,
    sizeZ: maxZ - minZ,
    center: {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      z: (minZ + maxZ) / 2,
    },
  };
}
