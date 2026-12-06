import { CAD_MATERIALS, CadMaterialId } from "./cadModel";
import {
  SculptedCornerCutout,
  SculptedPlateParams,
  evalSculptedPlateBotZ,
  evalSculptedPlateTopZ,
} from "./cadGeometryOps";

export type AiPartRole =
  | "front_leg"
  | "rear_leg"
  | "seat"
  | "backrest"
  | "rail"
  | "apron"
  | "other";

export interface AiBoxItem {
  name: string;
  partName: string;
  partRole?: AiPartRole | string;
  camKind?: string;
  isHole?: boolean;
  materialId?: string;
  originX: number;
  originY: number;
  originZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
}

export interface AiCylinderItem {
  name: string;
  partName: string;
  camKind?: string;
  isHole: boolean;
  isThrough: boolean;
  materialId?: string;
  centerX: number;
  centerY: number;
  centerZ: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  radiusMm: number;
  heightMm: number;
}

export interface AiExtrudedShapeItem {
  name: string;
  partName: string;
  camKind?: string;
  isHole?: boolean;
  materialId?: string;
  zBottom: number;
  heightMm: number;
  tiltDegX?: number;
  tiltDegY?: number;
  outlinePoints: Array<{ x: number; y: number; filletRadiusMm?: number }>;
}

export interface AiLoftStation {
  posX: number;
  posY: number;
  posZ: number;
  widthA: number;
  widthB: number;
  cornerRadiusMm?: number;
}

export interface AiLoftedBeamItem {
  name: string;
  partName: string;
  partRole?: AiPartRole | string;
  camKind?: string;
  materialId?: string;
  axis: "z" | "x" | "y" | string;
  stations: AiLoftStation[];
}

export interface AiSculptedPlateItem extends SculptedPlateParams {
  name: string;
  partName: string;
  partRole?: AiPartRole | string;
  camKind?: string;
  materialId?: string;
}

export interface AiFingerJointItem {
  name: string;
  partName: string;
  partRole?: AiPartRole | string;
  materialId?: string;
  originX: number;
  originY: number;
  originZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  toothAxis: "x" | "y" | "z" | string;
  toothCount: number;
  parity: number;
}

export interface AiCadPayload {
  action?: string;
  assemblyMode?: string;
  componentName?: string;
  description?: string;
  makeComponent?: boolean;
  boxes?: AiBoxItem[];
  cylinders?: AiCylinderItem[];
  extrudedShapes?: AiExtrudedShapeItem[];
  loftedBeams?: AiLoftedBeamItem[];
  sculptedPlates?: AiSculptedPlateItem[];
  fingerJoints?: AiFingerJointItem[];
}

export interface AiVerificationReport {
  passed: boolean;
  needsAiRevision: boolean;
  criticalIssues: string[];
  checksRun: string[];
  fixesApplied: string[];
  warnings: string[];
  summaryText: string;
}

interface AABB3 {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  partName: string;
}

const VALID_MATERIAL_IDS = new Set<string>(Object.keys(CAD_MATERIALS));

function normalizeMaterialId(raw?: string): string | undefined {
  if (!raw) return undefined;
  const k = raw.trim().toLowerCase();
  if (VALID_MATERIAL_IDS.has(k)) return k;
  const aliases: Array<[RegExp, CadMaterialId]> = [
    [/r[äa]ucher.*eich|smoked.*oak/i, "eiche_rauch"],
    [/wei[ßs].*eich|gekalkt|white.*oak/i, "eiche_weiss"],
    [/eiche|oak/i, "eiche"],
    [/ami|schwarz.*nuss|black.*walnut/i, "nussbaum_ami"],
    [/nuss|walnut/i, "nussbaum"],
    [/kern.*esch|oliv.*esch/i, "esche_kern"],
    [/esche|ash/i, "esche"],
    [/ahorn|maple/i, "ahorn"],
    [/buche|beech/i, "buche"],
    [/kirsch|cherry/i, "kirsche"],
    [/erle|alder/i, "erle"],
    [/multiplex|sperrholz|plywood/i, "birke_multiplex"],
    [/birke|birch/i, "birke_massiv"],
    [/ulme|r[üu]ster|elm/i, "ulme"],
    [/wenge/i, "wenge"],
    [/teak/i, "teak"],
    [/mahagoni|sapeli|mahogany/i, "mahagoni"],
    [/3.?schicht|dreischicht/i, "dreischicht_fichte"],
    [/fichte|tanne|spruce|fir/i, "fichte"],
    [/l[äa]rche|larch/i, "laerche"],
    [/kiefer|pine/i, "kiefer"],
    [/zirbe|arve/i, "zirbe"],
    [/osb/i, "osb"],
    [/schwarz.*mdf|black.*mdf/i, "mdf_schwarz"],
    [/mdf/i, "mdf"],
    [/alu/i, "alu"],
    [/edelstahl|inox|stainless/i, "edelstahl"],
    [/messing|brass/i, "messing"],
    [/stahl|steel/i, "stahl"],
  ];
  for (const [rx, id] of aliases) {
    if (rx.test(k)) return id;
  }
  return undefined;
}

function num(val: unknown, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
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

function densifyLoftStations(stations: AiLoftStation[]): AiLoftStation[] {
  if (stations.length <= 2) return stations;
  const subSteps = 6;
  const dense: AiLoftStation[] = [];
  for (let i = 0; i < stations.length - 1; i++) {
    const p0 = stations[Math.max(0, i - 1)];
    const p1 = stations[i];
    const p2 = stations[i + 1];
    const p3 = stations[Math.min(stations.length - 1, i + 2)];
    for (let k = 0; k < subSteps; k++) {
      const t = k / subSteps;
      dense.push({
        posX: catmullRom(p0.posX, p1.posX, p2.posX, p3.posX, t),
        posY: catmullRom(p0.posY, p1.posY, p2.posY, p3.posY, t),
        posZ: catmullRom(p0.posZ, p1.posZ, p2.posZ, p3.posZ, t),
        widthA: Math.max(4, catmullRom(p0.widthA, p1.widthA, p2.widthA, p3.widthA, t)),
        widthB: Math.max(4, catmullRom(p0.widthB, p1.widthB, p2.widthB, p3.widthB, t)),
        cornerRadiusMm: Math.max(
          0,
          catmullRom(
            p0.cornerRadiusMm ?? 0,
            p1.cornerRadiusMm ?? 0,
            p2.cornerRadiusMm ?? 0,
            p3.cornerRadiusMm ?? 0,
            t
          )
        ),
      });
    }
  }
  dense.push(stations[stations.length - 1]);
  return dense;
}

function sampleZBeamAtZ(
  beam: AiLoftedBeamItem,
  targetZ: number
): { posX: number; posY: number; posZ: number; widthA: number; widthB: number } {
  const dense = densifyLoftStations(beam.stations);
  if (dense.length === 0) {
    return { posX: 0, posY: 0, posZ: targetZ, widthA: 24, widthB: 24 };
  }
  if (targetZ <= dense[0].posZ) return dense[0];
  if (targetZ >= dense[dense.length - 1].posZ) return dense[dense.length - 1];
  for (let i = 0; i < dense.length - 1; i++) {
    const a = dense[i];
    const b = dense[i + 1];
    const minZ = Math.min(a.posZ, b.posZ);
    const maxZ = Math.max(a.posZ, b.posZ);
    if (targetZ >= minZ - 1e-4 && targetZ <= maxZ + 1e-4) {
      const span = b.posZ - a.posZ;
      const t = Math.abs(span) > 1e-4 ? Math.max(0, Math.min(1, (targetZ - a.posZ) / span)) : 0;
      return {
        posX: a.posX + (b.posX - a.posX) * t,
        posY: a.posY + (b.posY - a.posY) * t,
        posZ: targetZ,
        widthA: a.widthA + (b.widthA - a.widthA) * t,
        widthB: a.widthB + (b.widthB - a.widthB) * t,
      };
    }
  }
  return dense[dense.length - 1];
}

function getLoftBeamBounds(beam: AiLoftedBeamItem): AABB3 {
  const dense = densifyLoftStations(beam.stations);
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const s of dense) {
    const hx = beam.axis === "x" ? 0 : beam.axis === "y" ? s.widthB * 0.5 : s.widthA * 0.5;
    const hy = beam.axis === "y" ? 0 : s.widthA * 0.5;
    const hyReal = beam.axis === "z" ? s.widthB * 0.5 : beam.axis === "x" ? s.widthA * 0.5 : 0;
    const hz = beam.axis === "z" ? 0 : beam.axis === "x" ? s.widthB * 0.5 : s.widthA * 0.5;
    void hy;
    minX = Math.min(minX, s.posX - hx);
    maxX = Math.max(maxX, s.posX + hx);
    minY = Math.min(minY, s.posY - hyReal);
    maxY = Math.max(maxY, s.posY + hyReal);
    minZ = Math.min(minZ, s.posZ - hz);
    maxZ = Math.max(maxZ, s.posZ + hz);
  }
  return { minX, maxX, minY, maxY, minZ, maxZ, partName: beam.partName };
}

function getSculptedPlateBounds(plate: AiSculptedPlateItem): AABB3 {
  const halfW = Math.max(plate.widthFrontMm, plate.widthBackMm) * 0.5;
  const frontTop = plate.frontTopZ;
  const backBot = evalSculptedPlateBotZ(plate, plate.frontY + plate.depthY);
  const backTop = evalSculptedPlateTopZ(plate, plate.centerX, plate.frontY + plate.depthY);
  const frontBot = evalSculptedPlateBotZ(plate, plate.frontY);
  return {
    minX: plate.centerX - halfW,
    maxX: plate.centerX + halfW,
    minY: plate.frontY,
    maxY: plate.frontY + plate.depthY,
    minZ: Math.min(frontBot, backBot),
    maxZ: Math.max(frontTop, backTop),
    partName: plate.partName,
  };
}

function aabbGap3D(a: AABB3, b: AABB3): number {
  const dx = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const dy = Math.max(0, a.minY - b.maxY, b.minY - a.maxY);
  const dz = Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ);
  return Math.hypot(dx, dy, dz);
}

function shiftPayloadZ(payload: AiCadPayload, dz: number): void {
  if (Math.abs(dz) < 1e-4) return;
  for (const b of payload.boxes ?? []) b.originZ += dz;
  for (const c of payload.cylinders ?? []) c.centerZ += dz;
  for (const e of payload.extrudedShapes ?? []) e.zBottom += dz;
  for (const l of payload.loftedBeams ?? []) {
    for (const st of l.stations) st.posZ += dz;
  }
  for (const p of payload.sculptedPlates ?? []) p.frontTopZ += dz;
  for (const j of payload.fingerJoints ?? []) j.originZ += dz;
}

function mirrorNonSeatY(payload: AiCadPayload, midY: number): void {
  const flipY = (y: number) => 2 * midY - y;
  for (const b of payload.boxes ?? []) {
    b.originY = flipY(b.originY + b.sizeY);
  }
  for (const c of payload.cylinders ?? []) {
    c.centerY = flipY(c.centerY);
    c.normalY = -c.normalY;
  }
  for (const e of payload.extrudedShapes ?? []) {
    for (const pt of e.outlinePoints) pt.y = flipY(pt.y);
  }
  for (const l of payload.loftedBeams ?? []) {
    for (const st of l.stations) st.posY = flipY(st.posY);
    if (l.axis === "y") l.stations.sort((a, b) => a.posY - b.posY);
  }
  for (const j of payload.fingerJoints ?? []) {
    j.originY = flipY(j.originY + j.sizeY);
  }
}

function addCutoutToPlate(plate: AiSculptedPlateItem, cut: SculptedCornerCutout): void {
  if (!Array.isArray(plate.cornerCutouts)) plate.cornerCutouts = [];
  if (cut.maxX <= cut.minX + 1 || cut.maxY <= cut.minY + 1) return;
  // Merge if heavily overlapping existing cutout
  for (const existing of plate.cornerCutouts) {
    const overlapX = Math.min(existing.maxX, cut.maxX) - Math.max(existing.minX, cut.minX);
    const overlapY = Math.min(existing.maxY, cut.maxY) - Math.max(existing.minY, cut.minY);
    if (overlapX > 2 && overlapY > 2) {
      existing.minX = Math.min(existing.minX, cut.minX);
      existing.maxX = Math.max(existing.maxX, cut.maxX);
      existing.minY = Math.min(existing.minY, cut.minY);
      existing.maxY = Math.max(existing.maxY, cut.maxY);
      return;
    }
  }
  plate.cornerCutouts.push({ ...cut });
}

/**
 * Deterministic 3D geometric verification and precision repair for AI-generated CAD assemblies.
 * Detects and fixes:
 *  - Floor grounding offsets (Z = 0)
 *  - Horizontal backrests piercing through vertical rear posts
 *  - Continuous rear legs stabbing through solid un-notched seat plates (carves crisp corner cutouts)
 *  - Front legs / finger joints protruding above contoured/tilted seat surfaces
 *  - Missing complementary finger-joint parity on mating parts
 *  - Structural completeness / disconnected floating parts (flags for AI critic pass)
 */
export function verifyAndRepairAiCadPayload(
  rawPayload: AiCadPayload,
  userPrompt: string
): { repairedPayload: AiCadPayload; report: AiVerificationReport } {
  const payload: AiCadPayload = {
    action: rawPayload.action || "add_elements",
    assemblyMode: rawPayload.assemblyMode === "multi_part" ? "multi_part" : "single_component",
    componentName: rawPayload.componentName || "KI_Bauteil",
    description: rawPayload.description || "",
    makeComponent: rawPayload.makeComponent !== false,
    boxes: (rawPayload.boxes ?? []).map((b) => ({
      ...b,
      materialId: normalizeMaterialId(b.materialId) ?? b.materialId,
      originX: num(b.originX, 0),
      originY: num(b.originY, 0),
      originZ: num(b.originZ, 0),
      sizeX: Math.max(2, num(b.sizeX, 40)),
      sizeY: Math.max(2, num(b.sizeY, 40)),
      sizeZ: Math.max(2, num(b.sizeZ, 20)),
    })),
    cylinders: (rawPayload.cylinders ?? []).map((c) => ({
      ...c,
      materialId: normalizeMaterialId(c.materialId) ?? c.materialId,
      centerX: num(c.centerX, 0),
      centerY: num(c.centerY, 0),
      centerZ: num(c.centerZ, 0),
      normalX: num(c.normalX, 0),
      normalY: num(c.normalY, 0),
      normalZ: num(c.normalZ, 1),
      radiusMm: Math.max(0.5, num(c.radiusMm, 4)),
      heightMm: Math.max(1, num(c.heightMm, 20)),
    })),
    extrudedShapes: (rawPayload.extrudedShapes ?? []).map((e) => ({
      ...e,
      materialId: normalizeMaterialId(e.materialId) ?? e.materialId,
      zBottom: num(e.zBottom, 0),
      heightMm: Math.max(1, num(e.heightMm, 20)),
      tiltDegX: num(e.tiltDegX, 0),
      tiltDegY: num(e.tiltDegY, 0),
      outlinePoints: Array.isArray(e.outlinePoints)
        ? e.outlinePoints.map((pt) => ({
            x: num(pt.x, 0),
            y: num(pt.y, 0),
            filletRadiusMm: Math.max(0, num(pt.filletRadiusMm, 0)),
          }))
        : [],
    })),
    loftedBeams: (rawPayload.loftedBeams ?? [])
      .filter((l) => Array.isArray(l.stations) && l.stations.length >= 2)
      .map((l) => {
        const axis: "z" | "x" | "y" =
          l.axis === "x" || l.axis === "y" || l.axis === "z" ? l.axis : "z";
        const stations = l.stations.map((st) => ({
          posX: num(st.posX, 0),
          posY: num(st.posY, 0),
          posZ: num(st.posZ, 0),
          widthA: Math.max(4, num(st.widthA, 24)),
          widthB: Math.max(4, num(st.widthB, 24)),
          cornerRadiusMm: Math.max(0, num(st.cornerRadiusMm, 0)),
        }));
        if (axis === "z") stations.sort((a, b) => a.posZ - b.posZ);
        else if (axis === "x") stations.sort((a, b) => a.posX - b.posX);
        else stations.sort((a, b) => a.posY - b.posY);
        return {
          ...l,
          axis,
          materialId: normalizeMaterialId(l.materialId) ?? l.materialId,
          stations,
        };
      }),
    sculptedPlates: (rawPayload.sculptedPlates ?? []).map((p) => ({
      ...p,
      materialId: normalizeMaterialId(p.materialId) ?? p.materialId,
      centerX: num(p.centerX, 220),
      frontY: num(p.frontY, 0),
      frontTopZ: num(p.frontTopZ, 455),
      widthFrontMm: Math.max(40, num(p.widthFrontMm, 390)),
      widthBackMm: Math.max(40, num(p.widthBackMm, 435)),
      depthY: Math.max(40, num(p.depthY, 415)),
      thicknessMm: Math.max(8, num(p.thicknessMm, 28)),
      tiltBackDeg: num(p.tiltBackDeg, 3),
      cornerRadiusMm: Math.max(0, num(p.cornerRadiusMm, 22)),
      dishDepthMm: Math.max(0, num(p.dishDepthMm, 14)),
      // Compute tight, millimeter-exact cutouts deterministically from actual leg/joint intersections
      cornerCutouts: [],
    })),
    fingerJoints: (rawPayload.fingerJoints ?? []).map((j) => {
      const rawTc = Math.max(3, Math.min(7, Math.round(num(j.toothCount, 5))));
      const oddTc = rawTc % 2 === 0 ? rawTc + 1 : rawTc;
      return {
        ...j,
        materialId: normalizeMaterialId(j.materialId) ?? j.materialId,
        originX: num(j.originX, 0),
        originY: num(j.originY, 0),
        originZ: num(j.originZ, 0),
        sizeX: Math.max(4, num(j.sizeX, 30)),
        sizeY: Math.max(4, num(j.sizeY, 30)),
        sizeZ: Math.max(4, num(j.sizeZ, 28)),
        toothAxis:
          j.toothAxis === "x" || j.toothAxis === "y" || j.toothAxis === "z" ? j.toothAxis : "x",
        toothCount: oddTc,
        parity: num(j.parity, 0) === 1 ? 1 : 0,
      };
    }),
  };

  const checksRun: string[] = [];
  const fixesApplied: string[] = [];
  const warnings: string[] = [];
  const criticalIssues: string[] = [];

  const allBoxes = payload.boxes ?? [];
  const allBeams = payload.loftedBeams ?? [];
  const allPlates = payload.sculptedPlates ?? [];
  const allJoints = payload.fingerJoints ?? [];

  // 1. Floor grounding check
  checksRun.push("Bodenkontakt (Z = 0)");
  let globalMinZ = Infinity;
  for (const b of allBoxes) if (!b.isHole) globalMinZ = Math.min(globalMinZ, b.originZ);
  for (const e of payload.extrudedShapes ?? []) {
    if (!e.isHole) globalMinZ = Math.min(globalMinZ, e.zBottom);
  }
  for (const l of allBeams) {
    globalMinZ = Math.min(globalMinZ, getLoftBeamBounds(l).minZ);
  }
  for (const p of allPlates) {
    globalMinZ = Math.min(globalMinZ, getSculptedPlateBounds(p).minZ);
  }
  if (Number.isFinite(globalMinZ) && (globalMinZ < -0.5 || (globalMinZ > 0.5 && globalMinZ < 120))) {
    shiftPayloadZ(payload, -globalMinZ);
    fixesApplied.push(`Gesamtmodell auf Bodenebene Z = 0 mm ausgerichtet (Versatz ${(-globalMinZ).toFixed(1)} mm)`);
  }

  // Classify vertical legs (axis === "z", tall >= 150 mm)
  const zBeams = allBeams.filter((b) => b.axis === "z");
  const verticalLegs = zBeams.filter((b) => {
    const bb = getLoftBeamBounds(b);
    return bb.maxZ - bb.minZ >= 140;
  });

  // Snap slightly-lifted leg bottoms to Z = 0
  for (const leg of verticalLegs) {
    const first = leg.stations[0];
    if (first && first.posZ > 0.3 && first.posZ <= 35) {
      first.posZ = 0;
      fixesApplied.push(`Standfuß „${leg.partName}“ bündig auf Boden Z = 0 mm gesetzt`);
    }
  }

  const primarySeat = allPlates[0] ?? null;
  const seatBounds = primarySeat ? getSculptedPlateBounds(primarySeat) : null;
  const seatTopRefZ = seatBounds ? seatBounds.maxZ : 460;

  const rearPosts = verticalLegs.filter((leg) => {
    const isRoleRear = leg.partRole === "rear_leg" || /hinter|back|rear|lehne/i.test(leg.partName);
    const bb = getLoftBeamBounds(leg);
    return isRoleRear || bb.maxZ > seatTopRefZ + 35;
  });
  const frontLegs = verticalLegs.filter((leg) => !rearPosts.includes(leg));

  const horizontalBackrests = allBeams.filter((b) => {
    if (b.axis !== "x") return false;
    const bb = getLoftBeamBounds(b);
    return b.partRole === "backrest" || /lehne|back|r[üu]cken/i.test(b.partName) || bb.minZ > seatTopRefZ + 35;
  });

  // 2. Seat orientation, taper, and leg-to-seat precision alignment (before backrest sync)
  const lowerPromptEarly = userPrompt.toLowerCase();
  const wantsJoinery = /\b(verzink\w*|zinken\w*|fingerzink\w*)\b/i.test(lowerPromptEarly);

  if (primarySeat && seatBounds) {
    checksRun.push("Sitzflächen-Ausrichtung, Bein-Sitz & Zinken (Passgenauigkeit)");

    // 2a. Verify chair frame faces same front-to-back direction as sculptedPlate (-Y = front, +Y = back)
    const seatMidZForY =
      (evalSculptedPlateBotZ(primarySeat, primarySeat.frontY + primarySeat.depthY * 0.5) +
        primarySeat.frontTopZ) *
      0.5;
    if (frontLegs.length > 0 && rearPosts.length > 0) {
      const avgFrontY =
        frontLegs.reduce((acc, l) => acc + sampleZBeamAtZ(l, seatMidZForY).posY, 0) /
        frontLegs.length;
      const avgRearY =
        rearPosts.reduce((acc, l) => acc + sampleZBeamAtZ(l, seatMidZForY).posY, 0) /
        rearPosts.length;
      if (avgFrontY > avgRearY + 40) {
        mirrorNonSeatY(payload, primarySeat.frontY + primarySeat.depthY * 0.5);
        fixesApplied.push(
          "Stuhlgestell und Rückenlehne passend zur Ausrichtung der Sitzfläche (vorne -> hinten) gedreht"
        );
      }
    }

    // 2b. Verify front-taper, back-tilt, and ergonomic dish match request
    if (
      (/\b(verj[üu]ng|schmaler)\b/i.test(lowerPromptEarly) || (frontLegs.length > 0 && rearPosts.length > 0)) &&
      primarySeat.widthFrontMm > primarySeat.widthBackMm + 4
    ) {
      const tmp = primarySeat.widthFrontMm;
      primarySeat.widthFrontMm = primarySeat.widthBackMm;
      primarySeat.widthBackMm = tmp;
      fixesApplied.push(
        `Sitzflächen-Verjüngung korrigiert (vorne ${primarySeat.widthFrontMm} mm, hinten ${primarySeat.widthBackMm} mm)`
      );
    }
    if (/\b(nach\s+hinten\s+geneigt|nicht\s+nach\s+vorne\s+rutschen)\b/i.test(lowerPromptEarly) && primarySeat.tiltBackDeg < 1.2) {
      primarySeat.tiltBackDeg = Math.max(2.5, Math.abs(primarySeat.tiltBackDeg));
      fixesApplied.push(`Sitzneigung nach hinten (${primarySeat.tiltBackDeg}°) korrigiert`);
    }
    if (/\b(po[- ]?f[öo]rmig|ausgefr[äa]st|ergonomisch)\b/i.test(lowerPromptEarly) && primarySeat.dishDepthMm < 6) {
      primarySeat.dishDepthMm = 14;
      fixesApplied.push("Po-förmige Sitzmulde ergänzt (14 mm)");
    }

    const seatHalfWFront = primarySeat.widthFrontMm * 0.5;
    const seatHalfWBack = primarySeat.widthBackMm * 0.5;
    const seatBackY = primarySeat.frontY + primarySeat.depthY;

    // 2c. Symmetrize front legs in X/Y/cross-section and seat them cleanly inside the front corners
    if (frontLegs.length === 2) {
      frontLegs.sort(
        (a, b) =>
          (a.stations[a.stations.length - 1]?.posX ?? 0) -
          (b.stations[b.stations.length - 1]?.posX ?? 0)
      );
      const legL = frontLegs[0];
      const legR = frontLegs[1];
      const topL = legL.stations[legL.stations.length - 1];
      const topR = legR.stations[legR.stations.length - 1];
      if (topL && topR) {
        if (Math.abs(topL.posY - topR.posY) > 0.5 && Math.abs(topL.posY - topR.posY) < 40) {
          const avgY = Math.round(((topL.posY + topR.posY) * 0.5) * 10) / 10;
          topL.posY = avgY;
          topR.posY = avgY;
        }
        const dxL = primarySeat.centerX - topL.posX;
        const dxR = topR.posX - primarySeat.centerX;
        if (dxL > 40 && dxR > 40 && Math.abs(dxL - dxR) > 1.0 && Math.abs(dxL - dxR) < 45) {
          const avgDx = Math.round(((dxL + dxR) * 0.5) * 10) / 10;
          topL.posX = Math.round((primarySeat.centerX - avgDx) * 10) / 10;
          topR.posX = Math.round((primarySeat.centerX + avgDx) * 10) / 10;
        }
        const avgW = Math.round(((topL.widthA + topR.widthA) * 0.5) * 10) / 10;
        const avgD = Math.round(((topL.widthB + topR.widthB) * 0.5) * 10) / 10;
        topL.widthA = avgW;
        topR.widthA = avgW;
        topL.widthB = avgD;
        topR.widthB = avgD;
      }
    }

    for (const fLeg of frontLegs) {
      const topSt = fLeg.stations[fLeg.stations.length - 1];
      if (!topSt) continue;
      let movedXY = false;
      const minCenterY = primarySeat.frontY + topSt.widthB * 0.5 + 10;
      const maxCenterY = primarySeat.frontY + primarySeat.depthY * 0.36;
      if (topSt.posY < minCenterY) {
        topSt.posY = Math.round(minCenterY * 10) / 10;
        movedXY = true;
      } else if (topSt.posY > maxCenterY) {
        topSt.posY = Math.round((minCenterY + 6) * 10) / 10;
        movedXY = true;
      }
      const tV = Math.max(0, Math.min(1, (topSt.posY - primarySeat.frontY) / primarySeat.depthY));
      const seatHalfAtY = seatHalfWFront * (1 - tV) + seatHalfWBack * tV;
      const maxCenterDx = Math.max(20, seatHalfAtY - topSt.widthA * 0.5 - 10);
      const curDx = topSt.posX - primarySeat.centerX;
      if (Math.abs(curDx) > maxCenterDx) {
        const sign = curDx >= 0 ? 1 : -1;
        topSt.posX = Math.round((primarySeat.centerX + sign * maxCenterDx) * 10) / 10;
        movedXY = true;
      }
      if (movedXY) {
        fixesApplied.push(
          `Vorderbein „${fLeg.partName}“ satt und bündig in die vordere Sitzecke gerückt`
        );
      }
    }
    if (frontLegs.length > 0 && primarySeat.cornerRadiusMm > 18) {
      primarySeat.cornerRadiusMm = 18;
    }

    const handledJoints = new Set<AiFingerJointItem>();
    const seatMidY = primarySeat.frontY + primarySeat.depthY * 0.5;
    const frontLegMatches = frontLegs.map((fLeg) => {
      const topSt = fLeg.stations[fLeg.stations.length - 1];
      if (!topSt) return { fLeg, matchingJoints: [] as AiFingerJointItem[] };
      const matchingJoints = allJoints.filter((j) => {
        const jcx = j.originX + j.sizeX * 0.5;
        const jcy = j.originY + j.sizeY * 0.5;
        const distXY = Math.hypot(jcx - topSt.posX, jcy - topSt.posY);
        const isNearestFront =
          jcy < seatMidY + 20 &&
          distXY < 110 &&
          frontLegs.every((other) => {
            if (other === fLeg) return true;
            const oSt = other.stations[other.stations.length - 1];
            return !oSt || distXY <= Math.hypot(jcx - oSt.posX, jcy - oSt.posY);
          });
        return distXY < 65 || isNearestFront || j.partName.toLowerCase() === fLeg.partName.toLowerCase();
      });
      return { fLeg, matchingJoints };
    });

    const anyFrontHasJoint =
      frontLegMatches.some((m) => m.matchingJoints.length > 0) ||
      (wantsJoinery && frontLegs.length > 0);

    for (const { fLeg, matchingJoints } of frontLegMatches) {
      const topSt = fLeg.stations[fLeg.stations.length - 1];
      if (!topSt) continue;
      const lx = topSt.posX;
      const ly = topSt.posY;
      const lwA = topSt.widthA;
      const lwB = topSt.widthB;

      const localBotZ = evalSculptedPlateBotZ(primarySeat, ly);
      const localTopZ = evalSculptedPlateTopZ(primarySeat, lx, ly);

      if (anyFrontHasJoint) {
        const jOriginX = lx - lwA * 0.5;
        const jOriginY = ly - lwB * 0.5;
        const jSizeX = lwA;
        const jSizeY = lwB;
        const vAxis: "x" | "y" = jSizeY > jSizeX * 1.25 ? "y" : "x";
        const cornerTops = [
          evalSculptedPlateTopZ(primarySeat, jOriginX, jOriginY),
          evalSculptedPlateTopZ(primarySeat, jOriginX + jSizeX, jOriginY),
          evalSculptedPlateTopZ(primarySeat, jOriginX + jSizeX, jOriginY + jSizeY),
          evalSculptedPlateTopZ(primarySeat, jOriginX, jOriginY + jSizeY),
        ];
        const minTopZ = Math.min(...cornerTops);
        const maxTopZ = Math.max(...cornerTops);
        const minBotZ = Math.min(
          evalSculptedPlateBotZ(primarySeat, jOriginY),
          evalSculptedPlateBotZ(primarySeat, jOriginY + jSizeY)
        );

        let hadProtrusion = false;
        let hadHorizontalSlice = false;
        let hasLegParity = false;
        let hasSeatParity = false;
        for (const mj of matchingJoints) {
          handledJoints.add(mj);
          if (mj.originZ + mj.sizeZ > minTopZ + 0.5 || mj.originZ < minBotZ - 1.5) {
            hadProtrusion = true;
          }
          if (mj.toothAxis === "z") hadHorizontalSlice = true;
          mj.originX = jOriginX;
          mj.originY = jOriginY;
          mj.sizeX = jSizeX;
          mj.sizeY = jSizeY;
          mj.originZ = minBotZ;
          mj.sizeZ = Math.max(8, maxTopZ - minBotZ);
          mj.toothAxis = vAxis;
          if (mj.parity === 0) hasLegParity = true;
          else hasSeatParity = true;
        }
        if (!hasLegParity) {
          const extra: AiFingerJointItem = {
            name: `${fLeg.partName} Zinken`,
            partName: fLeg.partName,
            materialId: fLeg.materialId ?? primarySeat.materialId,
            originX: jOriginX,
            originY: jOriginY,
            originZ: minBotZ,
            sizeX: jSizeX,
            sizeY: jSizeY,
            sizeZ: Math.max(8, maxTopZ - minBotZ),
            toothAxis: vAxis,
            toothCount: 5,
            parity: 0,
          };
          allJoints.push(extra);
          handledJoints.add(extra);
          fixesApplied.push(`Fehlende senkrechte Zinken für „${fLeg.partName}“ ergänzt`);
        }
        if (!hasSeatParity) {
          const extra: AiFingerJointItem = {
            name: `${primarySeat.partName} Zinken`,
            partName: primarySeat.partName,
            materialId: primarySeat.materialId,
            originX: jOriginX,
            originY: jOriginY,
            originZ: minBotZ,
            sizeX: jSizeX,
            sizeY: jSizeY,
            sizeZ: Math.max(8, maxTopZ - minBotZ),
            toothAxis: vAxis,
            toothCount: 5,
            parity: 1,
          };
          allJoints.push(extra);
          handledJoints.add(extra);
          fixesApplied.push(`Fehlende Sitzflächen-Gegenzinken für „${fLeg.partName}“ ergänzt`);
        }

        // Exact closed mortise pocket matching actual front-leg footprint
        addCutoutToPlate(primarySeat, {
          minX: jOriginX - 0.15,
          maxX: jOriginX + jSizeX + 0.15,
          minY: jOriginY - 0.15,
          maxY: jOriginY + jSizeY + 0.15,
        });

        // Stop front leg shaft cleanly at seat underside so vertical leg finger-teeth rise flush to seat top
        if (Math.abs(topSt.posZ - localBotZ) > 0.8) {
          topSt.posZ = Math.round(localBotZ * 10) / 10;
          fixesApplied.push(
            `Vorderbein „${fLeg.partName}“ einheitlich an Sitzunterkante (${topSt.posZ.toFixed(1)} mm) abgeschlossen`
          );
        }
        if (hadHorizontalSlice) {
          fixesApplied.push(
            `Zinken-Ausrichtung an „${fLeg.partName}“ auf senkrechte Fingerzinken korrigiert`
          );
        } else if (hadProtrusion) {
          fixesApplied.push(
            `Zinken an „${fLeg.partName}“ bündig auf lokale Sitzfläche (${localTopZ.toFixed(1)} mm) gekappt`
          );
        }
      } else {
        // Non-finger-joint front legs: ensure BOTH stop uniformly inside seat underside
        const targetSocketZ = Math.round((localBotZ + 4) * 10) / 10;
        if (topSt.posZ > localTopZ - 0.5 || topSt.posZ < localBotZ - 1) {
          topSt.posZ = targetSocketZ;
          fixesApplied.push(
            `Vorderbein „${fLeg.partName}“ einheitlich in Sitzunterseite (${targetSocketZ} mm) eingepasst`
          );
        }
      }
    }

    // 2d. Rear posts: seat cleanly at back corners (not buried deep inside dish), carve exact notch, clamp joints inside overlap
    const seatMidZAtBack =
      (evalSculptedPlateBotZ(primarySeat, seatBackY) +
        evalSculptedPlateTopZ(primarySeat, primarySeat.centerX, seatBackY)) *
      0.5;

    for (const rPost of rearPosts) {
      // Find or inspect seat-height station
      let seatIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < rPost.stations.length; i++) {
        const d = Math.abs(rPost.stations[i].posZ - seatMidZAtBack);
        if (d < bestDist) {
          bestDist = d;
          seatIdx = i;
        }
      }
      const sp = sampleZBeamAtZ(rPost, seatMidZAtBack);
      const signX = sp.posX < primarySeat.centerX ? -1 : 1;
      const targetRearCornerX =
        primarySeat.centerX + signX * Math.max(40, seatHalfWBack - sp.widthA * 0.5 - 4);
      const minAllowedRearY = seatBackY - sp.widthB * 0.58;
      const maxAllowedRearY = seatBackY + sp.widthB * 0.28;
      let targetY = sp.posY;
      let targetX = sp.posX;
      let adjustedRearPos = false;

      if (sp.posY < minAllowedRearY) {
        targetY = Math.round((seatBackY - sp.widthB * 0.35) * 10) / 10;
        adjustedRearPos = true;
      } else if (sp.posY - sp.widthB * 0.5 > seatBackY + 2) {
        targetY = Math.round((seatBackY - sp.widthB * 0.35) * 10) / 10;
        adjustedRearPos = true;
      } else if (sp.posY > maxAllowedRearY) {
        targetY = Math.round((seatBackY - sp.widthB * 0.3) * 10) / 10;
        adjustedRearPos = true;
      }

      const curAbsDx = Math.abs(sp.posX - primarySeat.centerX);
      if (
        curAbsDx < seatHalfWBack - sp.widthA - 18 ||
        curAbsDx - sp.widthA * 0.5 > seatHalfWBack + 3
      ) {
        targetX = Math.round(targetRearCornerX * 10) / 10;
        adjustedRearPos = true;
      }

      if (adjustedRearPos && seatIdx >= 0 && bestDist < 120) {
        const deltaX = targetX - rPost.stations[seatIdx].posX;
        const deltaY = targetY - rPost.stations[seatIdx].posY;
        rPost.stations[seatIdx].posX = targetX;
        rPost.stations[seatIdx].posY = targetY;
        // Shift upper backrest stations above seat consistently so rear posts keep their intended back-recline without outward offset
        for (let k = seatIdx + 1; k < rPost.stations.length; k++) {
          rPost.stations[k].posX += deltaX;
          rPost.stations[k].posY = Math.max(targetY, rPost.stations[k].posY + deltaY);
        }
        fixesApplied.push(
          `Hinterbein „${rPost.partName}“ sauber an die hintere Sitzecke gesetzt (kein tiefes Durchstechen der Sitzmulde)`
        );
      }
    }

    // Symmetrize rear posts left/right at seat & backrest levels
    if (rearPosts.length === 2) {
      rearPosts.sort(
        (a, b) =>
          (a.stations[a.stations.length - 1]?.posX ?? 0) -
          (b.stations[b.stations.length - 1]?.posX ?? 0)
      );
      const rL = rearPosts[0];
      const rR = rearPosts[1];
      const minSt = Math.min(rL.stations.length, rR.stations.length);
      for (let i = 0; i < minSt; i++) {
        const sL = rL.stations[i];
        const sR = rR.stations[i];
        if (Math.abs(sL.posZ - sR.posZ) < 35) {
          const avgZ = Math.round(((sL.posZ + sR.posZ) * 0.5) * 10) / 10;
          sL.posZ = avgZ;
          sR.posZ = avgZ;
        }
        if (Math.abs(sL.posY - sR.posY) > 0.5 && Math.abs(sL.posY - sR.posY) < 40) {
          const avgY = Math.round(((sL.posY + sR.posY) * 0.5) * 10) / 10;
          sL.posY = avgY;
          sR.posY = avgY;
        }
        const dxL = primarySeat.centerX - sL.posX;
        const dxR = sR.posX - primarySeat.centerX;
        if (dxL > 30 && dxR > 30 && Math.abs(dxL - dxR) > 1 && Math.abs(dxL - dxR) < 45) {
          const avgDx = Math.round(((dxL + dxR) * 0.5) * 10) / 10;
          sL.posX = Math.round((primarySeat.centerX - avgDx) * 10) / 10;
          sR.posX = Math.round((primarySeat.centerX + avgDx) * 10) / 10;
        }
        sL.widthA = sR.widthA = Math.round(((sL.widthA + sR.widthA) * 0.5) * 10) / 10;
        sL.widthB = sR.widthB = Math.round(((sL.widthB + sR.widthB) * 0.5) * 10) / 10;
      }
    }

    // Carve tight, exact rear corner notches matching post footprint & clamp rear finger joints inside the exact overlap
    const rearLegMatches = rearPosts.map((rPost) => {
      const sBot = evalSculptedPlateBotZ(primarySeat, seatBackY);
      const sTop = primarySeat.frontTopZ;
      const samples = [
        sampleZBeamAtZ(rPost, sBot),
        sampleZBeamAtZ(rPost, (sBot + sTop) * 0.5),
        sampleZBeamAtZ(rPost, sTop),
      ];
      let pMinX = Infinity,
        pMaxX = -Infinity,
        pMinY = Infinity,
        pMaxY = -Infinity;
      for (const sp of samples) {
        pMinX = Math.min(pMinX, sp.posX - sp.widthA * 0.5);
        pMaxX = Math.max(pMaxX, sp.posX + sp.widthA * 0.5);
        pMinY = Math.min(pMinY, sp.posY - sp.widthB * 0.5);
        pMaxY = Math.max(pMaxY, sp.posY + sp.widthB * 0.5);
      }
      const pMidX = (pMinX + pMaxX) * 0.5;
      const pMidY = (pMinY + pMaxY) * 0.5;
      const matchingRearJoints = allJoints.filter((j) => {
        if (handledJoints.has(j)) return false;
        const jcx = j.originX + j.sizeX * 0.5;
        const jcy = j.originY + j.sizeY * 0.5;
        const distXY = Math.hypot(jcx - pMidX, jcy - pMidY);
        const isNearestRear =
          jcy >= seatMidY - 20 &&
          distXY < 110 &&
          rearPosts.every((other) => {
            if (other === rPost) return true;
            const oSp = sampleZBeamAtZ(other, (sBot + sTop) * 0.5);
            return distXY <= Math.hypot(jcx - oSp.posX, jcy - oSp.posY);
          });
        return distXY < 75 || isNearestRear || j.partName.toLowerCase() === rPost.partName.toLowerCase();
      });
      return { rPost, pMinX, pMaxX, pMinY, pMaxY, pMidX, pMidY, matchingRearJoints };
    });

    const anyRearHasJoint =
      rearLegMatches.some((m) => m.matchingRearJoints.length > 0) ||
      (wantsJoinery && rearPosts.length >= 2);

    for (const { rPost, pMinX, pMaxX, pMinY, pMaxY, pMidX, pMidY, matchingRearJoints } of rearLegMatches) {
      const tV = Math.max(0, Math.min(1, (pMidY - primarySeat.frontY) / primarySeat.depthY));
      const seatHalfAtY = seatHalfWFront * (1 - tV) + seatHalfWBack * tV;
      const seatLeftX = primarySeat.centerX - seatHalfAtY;
      const seatRightX = primarySeat.centerX + seatHalfAtY;

      const overlapsX = pMaxX > seatLeftX + 1 && pMinX < seatRightX - 1;
      const overlapsY = pMaxY > primarySeat.frontY + 1 && pMinY < seatBackY - 1;

      if (overlapsX && overlapsY) {
        const isLeft = pMidX < primarySeat.centerX;
        const cutMinX = isLeft && pMinX <= seatLeftX + 6 ? seatLeftX - 4 : pMinX - 0.25;
        const cutMaxX = !isLeft && pMaxX >= seatRightX - 6 ? seatRightX + 4 : pMaxX + 0.25;
        const cutMinY = pMinY - 0.25;
        const cutMaxY = pMaxY >= seatBackY - 8 ? seatBackY + 4 : pMaxY + 0.25;
        addCutoutToPlate(primarySeat, {
          minX: cutMinX,
          maxX: cutMaxX,
          minY: cutMinY,
          maxY: cutMaxY,
        });
        fixesApplied.push(
          `Sitzfläche passgenau am Hinterbein „${rPost.partName}“ ausgeklinkt (knappe Eckklinkung)`
        );
      }

      if (anyRearHasJoint && overlapsX && overlapsY) {
        // Strictly inside actual post-seat overlap (never expands cutout or protrudes forward into seat pan)
        const ovMinX = Math.max(pMinX, seatLeftX);
        const ovMaxX = Math.min(pMaxX, seatRightX);
        const ovMinY = Math.max(pMinY, primarySeat.frontY);
        const ovMaxY = Math.min(pMaxY, seatBackY);
        const jSizeX = Math.max(10, ovMaxX - ovMinX);
        const jSizeY = Math.max(10, ovMaxY - ovMinY);
        const jOriginX = ovMinX;
        const jOriginY = ovMinY;
        const vAxis: "x" | "y" = jSizeY > jSizeX * 1.25 ? "y" : "x";

        const cornerTops = [
          evalSculptedPlateTopZ(primarySeat, jOriginX, jOriginY),
          evalSculptedPlateTopZ(primarySeat, jOriginX + jSizeX, jOriginY),
          evalSculptedPlateTopZ(primarySeat, jOriginX + jSizeX, jOriginY + jSizeY),
          evalSculptedPlateTopZ(primarySeat, jOriginX, jOriginY + jSizeY),
        ];
        const minBotZ = Math.min(
          evalSculptedPlateBotZ(primarySeat, jOriginY),
          evalSculptedPlateBotZ(primarySeat, jOriginY + jSizeY)
        );
        const maxTopZ = Math.max(...cornerTops);

        let hasLegP = false;
        let hasSeatP = false;
        for (const rj of matchingRearJoints) {
          handledJoints.add(rj);
          rj.originX = jOriginX;
          rj.originY = jOriginY;
          rj.sizeX = jSizeX;
          rj.sizeY = jSizeY;
          rj.originZ = minBotZ;
          rj.sizeZ = Math.max(8, maxTopZ - minBotZ);
          rj.toothAxis = vAxis;
          if (rj.parity === 0) hasLegP = true;
          else hasSeatP = true;
        }
        if (!hasLegP) {
          const extra: AiFingerJointItem = {
            name: `${rPost.partName} Zinken`,
            partName: rPost.partName,
            materialId: rPost.materialId ?? primarySeat.materialId,
            originX: jOriginX,
            originY: jOriginY,
            originZ: minBotZ,
            sizeX: jSizeX,
            sizeY: jSizeY,
            sizeZ: Math.max(8, maxTopZ - minBotZ),
            toothAxis: vAxis,
            toothCount: 5,
            parity: 0,
          };
          allJoints.push(extra);
          handledJoints.add(extra);
        }
        if (!hasSeatP) {
          const extra: AiFingerJointItem = {
            name: `${primarySeat.partName} Zinken hinten`,
            partName: primarySeat.partName,
            materialId: primarySeat.materialId,
            originX: jOriginX,
            originY: jOriginY,
            originZ: minBotZ,
            sizeX: jSizeX,
            sizeY: jSizeY,
            sizeZ: Math.max(8, maxTopZ - minBotZ),
            toothAxis: vAxis,
            toothCount: 5,
            parity: 1,
          };
          allJoints.push(extra);
          handledJoints.add(extra);
        }
        fixesApplied.push(
          `Hinterbein-Verzinkung „${rPost.partName}“ bündig innerhalb der Eckklinkung eingepasst`
        );
      }
    }

    // Clamp any remaining unmatched finger joints to local seat surface & forbid horizontal Z slicing
    for (const j of allJoints) {
      if (handledJoints.has(j)) continue;
      const jcx = j.originX + j.sizeX * 0.5;
      const jcy = j.originY + j.sizeY * 0.5;
      if (
        jcx >= seatBounds.minX - 15 &&
        jcx <= seatBounds.maxX + 15 &&
        jcy >= seatBounds.minY - 15 &&
        jcy <= seatBounds.maxY + 15
      ) {
        const localBot = evalSculptedPlateBotZ(primarySeat, jcy);
        const localTop = evalSculptedPlateTopZ(primarySeat, jcx, jcy);
        if (j.toothAxis === "z") {
          j.toothAxis = j.sizeY > j.sizeX * 1.25 ? "y" : "x";
          fixesApplied.push(`Zinken „${j.name}“ auf senkrechte Teilung umgestellt`);
        }
        if (j.originZ + j.sizeZ > localTop + 0.5 || j.originZ < localBot - 1.5) {
          j.originZ = localBot;
          j.sizeZ = Math.max(8, localTop - localBot);
          fixesApplied.push(`Zinken „${j.name}“ bündig auf Sitzhöhe gekürzt`);
        }
      }
    }
  }

  // 3. Backrest vs. Rear Posts connection & inner-face trimming (runs AFTER rear-post corner alignment)
  if (horizontalBackrests.length > 0 && rearPosts.length >= 2) {
    checksRun.push("Rückenlehne ↔ Hinterbeine (Anschluss & Durchdringungsprüfung)");
    const sortedPosts = [...rearPosts].sort((a, b) => {
      const aMidX = a.stations[a.stations.length - 1]?.posX ?? 0;
      const bMidX = b.stations[b.stations.length - 1]?.posX ?? 0;
      return aMidX - bMidX;
    });
    const leftPost = sortedPosts[0];
    const rightPost = sortedPosts[sortedPosts.length - 1];

    for (const backrest of horizontalBackrests) {
      const sts = backrest.stations;
      const midZ =
        sts.reduce((acc, s) => acc + s.posZ, 0) / Math.max(1, sts.length);
      const backTopZ = Math.max(...sts.map((s) => s.posZ + s.widthB * 0.5));

      for (const post of [leftPost, rightPost]) {
        const topSt = post.stations[post.stations.length - 1];
        if (topSt && topSt.posZ < backTopZ + 2 && backTopZ - topSt.posZ <= 160) {
          topSt.posZ = Math.round(backTopZ + 4);
          fixesApplied.push(
            `Hinterbein „${post.partName}“ sauber bis Oberkante Rückenlehne (${topSt.posZ} mm) geführt`
          );
        }
      }

      const leftSample = sampleZBeamAtZ(leftPost, midZ);
      const rightSample = sampleZBeamAtZ(rightPost, midZ);
      const leftInnerX = leftSample.posX + leftSample.widthA * 0.5;
      const rightInnerX = rightSample.posX - rightSample.widthA * 0.5;

      const st0 = sts[0];
      const stLast = sts[sts.length - 1];

      if (leftInnerX < rightInnerX - 40) {
        const targetStartX = leftInnerX - 2.5;
        const targetEndX = rightInnerX + 2.5;
        const needsXFix =
          Math.abs(st0.posX - targetStartX) > 1.5 ||
          Math.abs(stLast.posX - targetEndX) > 1.5;
        const needsYFix =
          Math.abs(st0.posY - leftSample.posY) > 1.5 ||
          Math.abs(stLast.posY - rightSample.posY) > 1.5;
        const needsDepthFix =
          st0.widthA > leftSample.widthB - 1.5 ||
          stLast.widthA > rightSample.widthB - 1.5;

        if (needsXFix || needsYFix || needsDepthFix) {
          const origStartX = st0.posX;
          const origEndX = stLast.posX;
          const origStartY = st0.posY;
          const origEndY = stLast.posY;
          const hadGap = st0.posX > leftInnerX + 0.5 || stLast.posX < rightInnerX - 0.5;

          for (let i = 1; i < sts.length - 1; i++) {
            const spanOld = origEndX - origStartX;
            const u =
              Math.abs(spanOld) > 1
                ? (sts[i].posX - origStartX) / spanOld
                : i / (sts.length - 1);
            const linearOldY = origStartY + (origEndY - origStartY) * u;
            const curveDeltaY = sts[i].posY - linearOldY;
            const linearNewY =
              leftSample.posY + (rightSample.posY - leftSample.posY) * u;
            sts[i].posX = targetStartX + (targetEndX - targetStartX) * u;
            sts[i].posY = linearNewY + curveDeltaY;
          }
          st0.posX = targetStartX;
          stLast.posX = targetEndX;
          st0.posY = leftSample.posY;
          stLast.posY = rightSample.posY;
          st0.widthA = Math.min(st0.widthA, Math.max(12, leftSample.widthB - 2));
          stLast.widthA = Math.min(stLast.widthA, Math.max(12, rightSample.widthB - 2));

          fixesApplied.push(
            `Rückenlehne „${backrest.partName}“ bündig an die Innenflächen der Hinterbeine angeschlossen (${
              hadGap ? "Schwebelücke geschlossen" : "Durchdringung entfernt"
            })`
          );
        }
      }
    }
  }

  const boxBackrests = allBoxes.filter(
    (b) =>
      !b.isHole &&
      (b.partRole === "backrest" || /lehne|r[üu]cken/i.test(b.partName)) &&
      b.originZ > seatTopRefZ + 30
  );
  if (boxBackrests.length > 0 && rearPosts.length >= 2) {
    const sortedPosts = [...rearPosts].sort((a, b) => {
      const aMidX = a.stations[a.stations.length - 1]?.posX ?? 0;
      const bMidX = b.stations[b.stations.length - 1]?.posX ?? 0;
      return aMidX - bMidX;
    });
    const leftPost = sortedPosts[0];
    const rightPost = sortedPosts[sortedPosts.length - 1];
    for (const bb of boxBackrests) {
      const midZ = bb.originZ + bb.sizeZ * 0.5;
      const backTopZ = bb.originZ + bb.sizeZ;
      for (const post of [leftPost, rightPost]) {
        const topSt = post.stations[post.stations.length - 1];
        if (topSt && topSt.posZ < backTopZ + 2 && backTopZ - topSt.posZ <= 160) {
          topSt.posZ = Math.round(backTopZ + 4);
        }
      }
      const leftSample = sampleZBeamAtZ(leftPost, midZ);
      const rightSample = sampleZBeamAtZ(rightPost, midZ);
      const leftInnerX = leftSample.posX + leftSample.widthA * 0.5;
      const rightInnerX = rightSample.posX - rightSample.widthA * 0.5;
      if (leftInnerX < rightInnerX - 40) {
        bb.originX = leftInnerX - 2.5;
        bb.sizeX = rightInnerX + 2.5 - bb.originX;
        bb.sizeY = Math.min(bb.sizeY, Math.max(12, Math.min(leftSample.widthB, rightSample.widthB) - 2));
        bb.originY = (leftSample.posY + rightSample.posY) * 0.5 - bb.sizeY * 0.5;
        fixesApplied.push(
          `Rückenlehne „${bb.partName}“ bündig zwischen die Hinterbeine eingepasst`
        );
      }
    }
  }

  // 4. Semantic & Connectivity Audit (decides if AI revision pass is needed)
  checksRun.push("Vollständigkeit & Baugruppen-Konnektivität");
  const lowerPrompt = userPrompt.toLowerCase();
  const isChairPrompt = /\b(stuhl|stühle|armlehnstuhl|esszimmerstuhl|hocker|sessel)\b/i.test(
    lowerPrompt
  );

  if (isChairPrompt) {
    if (verticalLegs.length < 4 && !/freischwinger|kufe|drehstuhl|säule/i.test(lowerPrompt)) {
      criticalIssues.push(
        `Für den Stuhl wurden nur ${verticalLegs.length} Beine erzeugt; ein 4-beiniger Stuhl benötigt 4 Beine (2 Vorderbeine, 2 Hinterbeine).`
      );
    }
    if (!primarySeat && allBoxes.filter((b) => b.sizeX > 220 && b.sizeY > 220).length === 0) {
      criticalIssues.push("Es fehlt eine Sitzfläche (sculptedPlates oder breite Sitzplatte).");
    }
    if (
      /\b(lehne|rückenlehne)\b/i.test(lowerPrompt) &&
      horizontalBackrests.length === 0 &&
      allBoxes.filter((b) => b.originZ > seatTopRefZ + 40).length === 0
    ) {
      criticalIssues.push("Im Wunsch wurde eine Rückenlehne verlangt, sie fehlt jedoch oberhalb der Sitzfläche.");
    }
    if (/\b(verzink\w*|zinken\w*|fingerzink\w*)\b/i.test(lowerPrompt) && allJoints.length < 2) {
      criticalIssues.push(
        "Im Wunsch wurde eine Verzinkung verlangt, es wurden jedoch keine passenden fingerJoints erzeugt."
      );
    }
  }

  // Connectivity graph check across solid bounding boxes (ignore holes & tiny items)
  const solidBounds: AABB3[] = [
    ...allBoxes
      .filter((b) => !b.isHole)
      .map((b) => ({
        minX: b.originX,
        maxX: b.originX + b.sizeX,
        minY: b.originY,
        maxY: b.originY + b.sizeY,
        minZ: b.originZ,
        maxZ: b.originZ + b.sizeZ,
        partName: b.partName || b.name,
      })),
    ...(payload.cylinders ?? [])
      .filter((c) => !c.isHole)
      .map((c) => ({
        minX: c.centerX - c.radiusMm - c.heightMm * 0.5,
        maxX: c.centerX + c.radiusMm + c.heightMm * 0.5,
        minY: c.centerY - c.radiusMm - c.heightMm * 0.5,
        maxY: c.centerY + c.radiusMm + c.heightMm * 0.5,
        minZ: c.centerZ - c.radiusMm - c.heightMm * 0.5,
        maxZ: c.centerZ + c.radiusMm + c.heightMm * 0.5,
        partName: c.partName || c.name,
      })),
    ...(payload.extrudedShapes ?? [])
      .filter((e) => !e.isHole && e.outlinePoints.length >= 3)
      .map((e) => {
        const xs = e.outlinePoints.map((p) => p.x);
        const ys = e.outlinePoints.map((p) => p.y);
        return {
          minX: Math.min(...xs),
          maxX: Math.max(...xs),
          minY: Math.min(...ys),
          maxY: Math.max(...ys),
          minZ: e.zBottom,
          maxZ: e.zBottom + e.heightMm,
          partName: e.partName || e.name,
        };
      }),
    ...allBeams.map(getLoftBeamBounds),
    ...allPlates.map(getSculptedPlateBounds),
    ...allJoints.map((j) => ({
      minX: j.originX,
      maxX: j.originX + j.sizeX,
      minY: j.originY,
      maxY: j.originY + j.sizeY,
      minZ: j.originZ,
      maxZ: j.originZ + j.sizeZ,
      partName: j.partName || j.name,
    })),
  ];

  if (solidBounds.length > 1) {
    for (let i = 0; i < solidBounds.length; i++) {
      let minNeighborDist = Infinity;
      for (let k = 0; k < solidBounds.length; k++) {
        if (i === k) continue;
        minNeighborDist = Math.min(minNeighborDist, aabbGap3D(solidBounds[i], solidBounds[k]));
      }
      if (minNeighborDist > 18) {
        criticalIssues.push(
          `Bauteil „${solidBounds[i].partName}“ schwebt frei (${minNeighborDist.toFixed(0)} mm Abstand zum nächsten Bauteil).`
        );
      }
    }
  }

  const passed = criticalIssues.length === 0;
  const summaryText = passed
    ? fixesApplied.length > 0
      ? `Geometrieprüfung bestanden (${fixesApplied.length} Präzisionskorrektur${fixesApplied.length === 1 ? "" : "en"} angewendet).`
      : "Geometrieprüfung bestanden: Alle Maße, Anschlüsse und Zinken bündig."
    : `Geometrieprüfung: ${criticalIssues.length} strukturelle Auffälligkeit(en) erkannt.`;

  return {
    repairedPayload: payload,
    report: {
      passed,
      needsAiRevision: criticalIssues.length > 0,
      criticalIssues,
      checksRun,
      fixesApplied,
      warnings,
      summaryText,
    },
  };
}
