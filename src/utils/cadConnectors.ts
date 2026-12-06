import {
  CadComponentAxes,
  CadComponentDef,
  CadComponentInstance,
  CadFastenerMaterialGrade,
  CadHardwareBomItem,
  CadMaterialId,
  CadProjectDoc,
  CadSolid,
  CadSolidBRep,
  CadSolidBox,
  CadSolidCylinder,
  CadSurfaceFinish,
  CadVec3,
  cadOrthonormalBasis,
  compDirToLocal,
  compLocalToWorld,
  compWorldToLocal,
  isComponentAxesMirrored,
  normalizeComponentAxes,
  reconcileHardwareItemsWithDoc,
} from "./cadModel";
import {
  addCadVec,
  boxToBRep,
  computePolygonNormal,
  crossCadVec,
  deduplicateIdenticalComponentDefs,
  dotCadVec,
  makeComponentInstancesUnique,
  normalizeCadVec,
  subCadVec,
} from "./cadGeometryOps";

export type CadConnectorType =
  | "senkschraube"
  | "duebel"
  | "lamello"
  | "minifix"
  | "schwalbenschwanz"
  | "gewindestange";

export type CadFastenerMaterial = CadFastenerMaterialGrade;

export const FASTENER_MATERIAL_OPTIONS: Array<{
  id: CadFastenerMaterial;
  label: string;
  shortLabel: string;
  detail: string;
  visualMaterialId: CadMaterialId;
}> = [
  {
    id: "A2",
    label: "Edelstahl A2",
    shortLabel: "A2",
    detail: "Rostfrei (Außenbereich / Terrasse Standard)",
    visualMaterialId: "edelstahl",
  },
  {
    id: "A4",
    label: "Edelstahl A4",
    shortLabel: "A4",
    detail: "Säure- & chloridbeständig (Schwimmbad / Gerbsäure)",
    visualMaterialId: "edelstahl",
  },
  {
    id: "verzinkt",
    label: "Stahl verzinkt",
    shortLabel: "Verzinkt",
    detail: "Galvanisch verzinkt (Innenbereich / überdacht)",
    visualMaterialId: "stahl",
  },
];

export function resolveFastenerMaterialInfo(grade?: CadFastenerMaterial) {
  return (
    FASTENER_MATERIAL_OPTIONS.find((m) => m.id === grade) ??
    FASTENER_MATERIAL_OPTIONS[0]
  );
}

export interface CadConnectorPreset {
  id: string;
  type: CadConnectorType;
  label: string;
  detail: string;
  /** Main shank / dowel / cam diameter (mm) */
  diameterMm: number;
  /** Countersink top head diameter (mm) */
  headDiameterMm?: number;
  /** Through-hole clearance diameter (mm) */
  clearanceDiaMm?: number;
  /** Pilot bore diameter (mm) */
  pilotDiaMm?: number;
  /** Total fastener length or biscuit depth span (mm) */
  lengthMm: number;
  /** Lamello slot length along seam (mm) */
  slotLengthMm?: number;
  /** Lamello slot thickness (mm) */
  slotThicknessMm?: number;
  /** Lamello single-side milling depth (mm) */
  slotDepthHalfMm?: number;
  /** Minifix cam diameter, reach B, depth & fixed bolt offset from cam face (mm) */
  camDiaMm?: number;
  camReachBMm?: number;
  camDepthMm?: number;
  camBoltOffsetMm?: number;
  /** Dovetail slope ratio (e.g. 1/7) */
  dovetailSlope?: number;
  /** Threaded rod washer / hex nut / socket wrench dimensions (mm) */
  washerDiaMm?: number;
  nutSwMm?: number;
  socketOuterDiaMm?: number;
  pocketDiaMm?: number;
  pocketDepthMm?: number;
}

export const CONNECTOR_TYPE_META: Array<{
  type: CadConnectorType;
  label: string;
  shortDesc: string;
}> = [
  {
    type: "senkschraube",
    label: "Senkschraube",
    shortDesc: "90° Versenkung, Durchgangs- & Vorbohrung",
  },
  {
    type: "duebel",
    label: "Holzdübel",
    shortDesc: "Beidseitige verdeckte Sacklöcher",
  },
  {
    type: "lamello",
    label: "Lamello",
    shortDesc: "4 mm Flachdübel-Nut in Stoßfuge",
  },
  {
    type: "minifix",
    label: "Minifix",
    shortDesc: "Ø15 mm Exzenter-Topf + Bolzenbohrung",
  },
  {
    type: "schwalbenschwanz",
    label: "Schwalbenschwanz",
    shortDesc: "Konische Schwalbenschwanz-Fräsung",
  },
  {
    type: "gewindestange",
    label: "Gewindestange",
    shortDesc: "Durchgang + Sackloch Scheibe/Mutter/Nuss",
  },
];

export const CONNECTOR_PRESETS: CadConnectorPreset[] = [
  // Senkschrauben (sorted by diameter & length)
  {
    id: "screw_35_25",
    type: "senkschraube",
    label: "3,5 × 25 mm (Kopf Ø7,0)",
    detail: "Durchgang Ø4,0 · Senkung Ø7,2 · Vorbohrung Ø2,5",
    diameterMm: 3.5,
    headDiameterMm: 7.2,
    clearanceDiaMm: 4.0,
    pilotDiaMm: 2.5,
    lengthMm: 25,
  },
  {
    id: "screw_35_30",
    type: "senkschraube",
    label: "3,5 × 30 mm (Kopf Ø7,0)",
    detail: "Durchgang Ø4,0 · Senkung Ø7,2 · Vorbohrung Ø2,5",
    diameterMm: 3.5,
    headDiameterMm: 7.2,
    clearanceDiaMm: 4.0,
    pilotDiaMm: 2.5,
    lengthMm: 30,
  },
  {
    id: "screw_35_35",
    type: "senkschraube",
    label: "3,5 × 35 mm (Kopf Ø7,0)",
    detail: "Durchgang Ø4,0 · Senkung Ø7,2 · Vorbohrung Ø2,5",
    diameterMm: 3.5,
    headDiameterMm: 7.2,
    clearanceDiaMm: 4.0,
    pilotDiaMm: 2.5,
    lengthMm: 35,
  },
  {
    id: "screw_40_40",
    type: "senkschraube",
    label: "4,0 × 40 mm (Kopf Ø8,0)",
    detail: "Durchgang Ø4,5 · Senkung Ø8,2 · Vorbohrung Ø2,8",
    diameterMm: 4.0,
    headDiameterMm: 8.2,
    clearanceDiaMm: 4.5,
    pilotDiaMm: 2.8,
    lengthMm: 40,
  },
  {
    id: "screw_40_45",
    type: "senkschraube",
    label: "4,0 × 45 mm (Kopf Ø8,0)",
    detail: "Durchgang Ø4,5 · Senkung Ø8,2 · Vorbohrung Ø2,8",
    diameterMm: 4.0,
    headDiameterMm: 8.2,
    clearanceDiaMm: 4.5,
    pilotDiaMm: 2.8,
    lengthMm: 45,
  },
  {
    id: "screw_45_50",
    type: "senkschraube",
    label: "4,5 × 50 mm (Kopf Ø9,0)",
    detail: "Durchgang Ø5,0 · Senkung Ø9,2 · Vorbohrung Ø3,2",
    diameterMm: 4.5,
    headDiameterMm: 9.2,
    clearanceDiaMm: 5.0,
    pilotDiaMm: 3.2,
    lengthMm: 50,
  },
  {
    id: "screw_50_60",
    type: "senkschraube",
    label: "5,0 × 60 mm (Kopf Ø10,0)",
    detail: "Durchgang Ø5,5 · Senkung Ø10,2 · Vorbohrung Ø3,5",
    diameterMm: 5.0,
    headDiameterMm: 10.2,
    clearanceDiaMm: 5.5,
    pilotDiaMm: 3.5,
    lengthMm: 60,
  },
  {
    id: "screw_50_70",
    type: "senkschraube",
    label: "5,0 × 70 mm (Kopf Ø10,0)",
    detail: "Durchgang Ø5,5 · Senkung Ø10,2 · Vorbohrung Ø3,5",
    diameterMm: 5.0,
    headDiameterMm: 10.2,
    clearanceDiaMm: 5.5,
    pilotDiaMm: 3.5,
    lengthMm: 70,
  },
  {
    id: "screw_60_80",
    type: "senkschraube",
    label: "6,0 × 80 mm (Kopf Ø12,0)",
    detail: "Durchgang Ø6,5 · Senkung Ø12,2 · Vorbohrung Ø4,2",
    diameterMm: 6.0,
    headDiameterMm: 12.2,
    clearanceDiaMm: 6.5,
    pilotDiaMm: 4.2,
    lengthMm: 80,
  },

  // Holzdübel
  {
    id: "dowel_6_30",
    type: "duebel",
    label: "Ø6 × 30 mm (Buche geriffelt)",
    detail: "Sackloch Ø6,1 × ca. 16 mm je Seite",
    diameterMm: 6.1,
    lengthMm: 30,
  },
  {
    id: "dowel_8_35",
    type: "duebel",
    label: "Ø8 × 35 mm (Standard Möbelbau)",
    detail: "Sackloch Ø8,1 × ca. 18,5 mm je Seite",
    diameterMm: 8.1,
    lengthMm: 35,
  },
  {
    id: "dowel_10_40",
    type: "duebel",
    label: "Ø10 × 40 mm (Rahmen / Stollen)",
    detail: "Sackloch Ø10,1 × ca. 21 mm je Seite",
    diameterMm: 10.1,
    lengthMm: 40,
  },

  // Lamello
  {
    id: "lamello_0",
    type: "lamello",
    label: "Lamello Gr. 0 (47 × 15 × 4 mm)",
    detail: "Frästiefe je Seite 8,5 mm · Nut 4 mm",
    diameterMm: 4,
    lengthMm: 17,
    slotLengthMm: 47,
    slotThicknessMm: 4,
    slotDepthHalfMm: 8.5,
  },
  {
    id: "lamello_10",
    type: "lamello",
    label: "Lamello Gr. 10 (53 × 19 × 4 mm)",
    detail: "Frästiefe je Seite 10,5 mm · Nut 4 mm",
    diameterMm: 4,
    lengthMm: 21,
    slotLengthMm: 53,
    slotThicknessMm: 4,
    slotDepthHalfMm: 10.5,
  },
  {
    id: "lamello_20",
    type: "lamello",
    label: "Lamello Gr. 20 (56 × 23 × 4 mm)",
    detail: "Frästiefe je Seite 12,5 mm · Nut 4 mm",
    diameterMm: 4,
    lengthMm: 25,
    slotLengthMm: 56,
    slotThicknessMm: 4,
    slotDepthHalfMm: 12.5,
  },

  // Minifix (fester Querbohr-Abstand D von der Exzenter-Einbaufläche!)
  {
    id: "minifix_15_24_16",
    type: "minifix",
    label: "Minifix Ø15 · B = 24 mm · Abstand 7,5 mm (15–16 mm Platte)",
    detail: "Topf Ø15 × 12,5 · Querbohrung fest 7,5 mm ab Topffläche · Bolzen Ø8",
    diameterMm: 8,
    pilotDiaMm: 5,
    lengthMm: 35,
    camDiaMm: 15,
    camReachBMm: 24,
    camDepthMm: 12.5,
    camBoltOffsetMm: 7.5,
  },
  {
    id: "minifix_15_24",
    type: "minifix",
    label: "Minifix Ø15 · B = 24 mm · Abstand 9,5 mm (ab 18 mm Standard)",
    detail: "Topf Ø15 × 13,8 · Querbohrung fest 9,5 mm ab Topffläche · Bolzen Ø8",
    diameterMm: 8,
    pilotDiaMm: 5,
    lengthMm: 35,
    camDiaMm: 15,
    camReachBMm: 24,
    camDepthMm: 13.8,
    camBoltOffsetMm: 9.5,
  },
  {
    id: "minifix_15_34_16",
    type: "minifix",
    label: "Minifix Ø15 · B = 34 mm · Abstand 7,5 mm (15–16 mm Platte)",
    detail: "Topf Ø15 × 12,5 · Querbohrung fest 7,5 mm ab Topffläche · Bolzen Ø8",
    diameterMm: 8,
    pilotDiaMm: 5,
    lengthMm: 45,
    camDiaMm: 15,
    camReachBMm: 34,
    camDepthMm: 12.5,
    camBoltOffsetMm: 7.5,
  },
  {
    id: "minifix_15_34",
    type: "minifix",
    label: "Minifix Ø15 · B = 34 mm · Abstand 9,5 mm (ab 18 mm Standard)",
    detail: "Topf Ø15 × 13,8 · Querbohrung fest 9,5 mm ab Topffläche · Bolzen Ø8",
    diameterMm: 8,
    pilotDiaMm: 5,
    lengthMm: 45,
    camDiaMm: 15,
    camReachBMm: 34,
    camDepthMm: 13.8,
    camBoltOffsetMm: 9.5,
  },

  // Schwalbenschwanz
  {
    id: "dovetail_1_7",
    type: "schwalbenschwanz",
    label: "Schwalbenschwanz 1:7 (konisch)",
    detail: "Konische Schwalbenschwanz-Taschen bzw. Gratnut",
    diameterMm: 12,
    lengthMm: 16,
    dovetailSlope: 1 / 7,
  },
  {
    id: "dovetail_straight",
    type: "schwalbenschwanz",
    label: "Gerade Verzahnung / Zinken",
    detail: "Wechselseitige Zinken-Ausfräsung",
    diameterMm: 12,
    lengthMm: 16,
    dovetailSlope: 0,
  },

  // Gewindestangen (Durchgangsbohrung mit Luft + beidseitige Sacklöcher für Standard-DIN-125-Scheibe, Mutter & Stecknuss)
  {
    id: "rod_m6",
    type: "gewindestange",
    label: "M6 Gewindestange (SW10)",
    detail: "Durchgang Ø7,0 · Sackloch Ø20×10 mm (Scheibe 6,4×12×1,6 / SW10 / Nuss Ø15,5)",
    diameterMm: 6,
    clearanceDiaMm: 7.0,
    lengthMm: 120,
    washerDiaMm: 12.0,
    nutSwMm: 10,
    socketOuterDiaMm: 15.5,
    pocketDiaMm: 20.0,
    pocketDepthMm: 10.0,
  },
  {
    id: "rod_m8",
    type: "gewindestange",
    label: "M8 Gewindestange (SW13)",
    detail: "Durchgang Ø9,5 · Sackloch Ø24×13 mm (Scheibe 8,4×16×1,6 / SW13 / Nuss Ø19,5)",
    diameterMm: 8,
    clearanceDiaMm: 9.5,
    lengthMm: 160,
    washerDiaMm: 16.0,
    nutSwMm: 13,
    socketOuterDiaMm: 19.5,
    pocketDiaMm: 24.0,
    pocketDepthMm: 13.0,
  },
  {
    id: "rod_m10",
    type: "gewindestange",
    label: "M10 Gewindestange (SW17)",
    detail: "Durchgang Ø11,5 · Sackloch Ø30×16 mm (Scheibe 10,5×20×2,0 / SW17 / Nuss Ø24,5)",
    diameterMm: 10,
    clearanceDiaMm: 11.5,
    lengthMm: 200,
    washerDiaMm: 20.0,
    nutSwMm: 17,
    socketOuterDiaMm: 24.5,
    pocketDiaMm: 30.0,
    pocketDepthMm: 16.0,
  },
  {
    id: "rod_m12",
    type: "gewindestange",
    label: "M12 Gewindestange (SW19)",
    detail: "Durchgang Ø13,5 · Sackloch Ø32×18 mm (Scheibe 13×24×2,5 / SW19 / Nuss Ø26,5)",
    diameterMm: 12,
    clearanceDiaMm: 13.5,
    lengthMm: 240,
    washerDiaMm: 24.0,
    nutSwMm: 19,
    socketOuterDiaMm: 26.5,
    pocketDiaMm: 32.0,
    pocketDepthMm: 18.0,
  },
  {
    id: "rod_m16",
    type: "gewindestange",
    label: "M16 Gewindestange (SW24)",
    detail: "Durchgang Ø17,5 · Sackloch Ø40×22 mm (Scheibe 17×30×3,0 / SW24 / Nuss Ø33,5)",
    diameterMm: 16,
    clearanceDiaMm: 17.5,
    lengthMm: 300,
    washerDiaMm: 30.0,
    nutSwMm: 24,
    socketOuterDiaMm: 33.5,
    pocketDiaMm: 40.0,
    pocketDepthMm: 22.0,
  },
];

export type JoinTargetRef =
  | { kind: "instance"; id: string }
  | { kind: "solid"; id: string };

type AxisKey = "x" | "y" | "z";

interface WorldSolidEntry {
  target: JoinTargetRef;
  label: string;
  solid: CadSolidBox | CadSolidBRep;
  componentDefId?: string;
  instance?: CadComponentInstance;
  min: CadVec3;
  max: CadVec3;
  size: CadVec3;
  center: CadVec3;
}

export interface DetectedStackPart {
  target: JoinTargetRef;
  label: string;
  range: [number, number];
  bounds: { min: CadVec3; max: CadVec3 };
  thicknessMm: number;
}

export interface DetectedPartConnection {
  id: string;
  partA: JoinTargetRef;
  partB: JoinTargetRef;
  labelA: string;
  labelB: string;
  contactKind: "overlap" | "contact" | "spaced";
  /** Air gap in mm along normalAxis (> 1.5 mm when contactKind === "spaced", otherwise 0) */
  gapMm: number;
  normalAxis: AxisKey;
  /** +1 or -1 pointing from partA into partB along normalAxis (after reversed check) */
  defaultHeadSide: "A" | "B";
  reversed: boolean;
  enabled: boolean;
  /** World bounding box of overlap/contact zone */
  zoneMin: CadVec3;
  zoneMax: CadVec3;
  /** Seam span perpendicular to normalAxis */
  seamWidthMm: number;
  seamLengthMm: number;
  /** Part thicknesses along normalAxis */
  thicknessAMm: number;
  thicknessBMm: number;
  /** World min/max along normalAxis for A and B */
  rangeA: [number, number];
  rangeB: [number, number];
  /** Full world bounding boxes of part A and part B */
  boundsA: { min: CadVec3; max: CadVec3 };
  boundsB: { min: CadVec3; max: CadVec3 };
  /** Broad face axis for Minifix cam (orthogonal to normalAxis) */
  minifixCamAxis: AxisKey;
  minifixCamDirSign: 1 | -1;
  minifixCamEntryCoord: number;
  /** Non-axis-aligned planar miter face geometry (e.g. 45° Gehrung) */
  isMiter?: boolean;
  miterAngleDeg?: number;
  planeNormal?: CadVec3;
  planePoint?: CadVec3;
  planePointB?: CadVec3;
  seamLongDir?: CadVec3;
  seamShortDir?: CadVec3;
  longRange?: [number, number];
  shortRange?: [number, number];
  seamPolygon3D?: CadVec3[];
  /** Optional aligned multi-part stack for through-going threaded rods (e.g. 4 beams in a row) */
  stackChain?: {
    orderedParts: DetectedStackPart[];
    gaps: Array<{ fromCoord: number; toCoord: number; gapMm: number }>;
    longAxis?: AxisKey;
    shortAxis?: AxisKey;
    unionLongRange?: [number, number];
    commonShortRange?: [number, number];
  };
}

export interface StandardDinWasherSpec {
  din: string;
  innerDiaMm: number;
  outerDiaMm: number;
  thicknessMm: number;
  dimLabel: string;
  label: string;
  spec: string;
}

export interface ComputedWasherStack {
  items: Array<StandardDinWasherSpec & { count: number }>;
  orderedWashers: StandardDinWasherSpec[];
  totalThicknessMm: number;
  remainingGapMm: number;
  summaryText: string;
}

/**
 * Fehr Braunwalder Lagersortiment — günstige DIN 125 / ISO 7089 Standard-Unterlegscheiben
 * (einheitlich für Mutternauflage und Distanzstapel).
 */
const STANDARD_WASHER_CATALOG: Record<number, StandardDinWasherSpec> = {
  6: {
    din: "DIN 125",
    innerDiaMm: 6.4,
    outerDiaMm: 12,
    thicknessMm: 1.6,
    dimLabel: "6,4×12×1,6",
    label: "Scheibe DIN 125 M6 (6,4×12×1,6)",
    spec: "6,4 × 12 × 1,6 mm",
  },
  8: {
    din: "DIN 125",
    innerDiaMm: 8.4,
    outerDiaMm: 16,
    thicknessMm: 1.6,
    dimLabel: "8,4×16×1,6",
    label: "Scheibe DIN 125 M8 (8,4×16×1,6)",
    spec: "8,4 × 16 × 1,6 mm",
  },
  10: {
    din: "DIN 125",
    innerDiaMm: 10.5,
    outerDiaMm: 20,
    thicknessMm: 2.0,
    dimLabel: "10,5×20×2,0",
    label: "Scheibe DIN 125 M10 (10,5×20×2,0)",
    spec: "10,5 × 20 × 2,0 mm",
  },
  12: {
    din: "DIN 125",
    innerDiaMm: 13,
    outerDiaMm: 24,
    thicknessMm: 2.5,
    dimLabel: "13×24×2,5",
    label: "Scheibe DIN 125 M12 (13×24×2,5)",
    spec: "13 × 24 × 2,5 mm",
  },
  16: {
    din: "DIN 125",
    innerDiaMm: 17,
    outerDiaMm: 30,
    thicknessMm: 3.0,
    dimLabel: "17×30×3,0",
    label: "Scheibe DIN 125 M16 (17×30×3,0)",
    spec: "17 × 30 × 3,0 mm",
  },
};

export function getStandardWasherForRod(rodDiaMm: number): StandardDinWasherSpec {
  const catalogKeys = [6, 8, 10, 12, 16];
  const nearestKey = catalogKeys.reduce(
    (best, k) => (Math.abs(k - rodDiaMm) < Math.abs(best - rodDiaMm) ? k : best),
    12
  );
  return STANDARD_WASHER_CATALOG[nearestKey] ?? STANDARD_WASHER_CATALOG[12];
}

function getDinHexNutHeightMm(rodDiaMm: number): number {
  if (rodDiaMm <= 6.5) return 5.0;
  if (rodDiaMm <= 8.5) return 6.5;
  if (rodDiaMm <= 10.5) return 8.0;
  if (rodDiaMm <= 13.0) return 10.0;
  return 13.0;
}

/**
 * Automatically composes a stack of standard DIN 125 / ISO 7089 washers
 * (identical to the nut washers) to bridge an air gap between parts connected by a threaded rod.
 */
export function computeStandardWasherStack(
  gapMm: number,
  rodDiaMm: number
): ComputedWasherStack {
  const cleanGap = Math.max(0, gapMm);
  if (cleanGap <= 0.8) {
    return {
      items: [],
      orderedWashers: [],
      totalThicknessMm: 0,
      remainingGapMm: cleanGap,
      summaryText: "Kein Spalt",
    };
  }

  const washer = getStandardWasherForRod(rodDiaMm);
  const count = Math.min(
    120,
    Math.max(1, Math.floor((cleanGap + 0.4) / washer.thicknessMm))
  );
  const orderedWashers: StandardDinWasherSpec[] = Array.from(
    { length: count },
    () => washer
  );
  const totalThicknessMm = count * washer.thicknessMm;
  const remaining = Math.max(0, cleanGap - totalThicknessMm);
  const items = [{ ...washer, count }];
  const summaryText = `${count}× ${washer.din} (${washer.dimLabel})`;

  return {
    items,
    orderedWashers,
    totalThicknessMm,
    remainingGapMm: remaining,
    summaryText,
  };
}

function axisVal(v: CadVec3, k: AxisKey): number {
  return k === "x" ? v.x : k === "y" ? v.y : v.z;
}

function setAxisVal(v: CadVec3, k: AxisKey, val: number): CadVec3 {
  return {
    x: k === "x" ? val : v.x,
    y: k === "y" ? val : v.y,
    z: k === "z" ? val : v.z,
  };
}

function axisUnitVec(k: AxisKey, sign: 1 | -1): CadVec3 {
  return {
    x: k === "x" ? sign : 0,
    y: k === "y" ? sign : 0,
    z: k === "z" ? sign : 0,
  };
}

function otherAxes(k: AxisKey): [AxisKey, AxisKey] {
  if (k === "x") return ["y", "z"];
  if (k === "y") return ["x", "z"];
  return ["x", "y"];
}

function computeWorldAABBForSolid(
  solid: CadSolidBox | CadSolidBRep,
  instance?: CadComponentInstance
): { min: CadVec3; max: CadVec3; size: CadVec3; center: CadVec3 } {
  const brep = solid.kind === "box" ? boxToBRep(solid) : solid;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const v of brep.vertices) {
    const wp = instance ? compLocalToWorld(v, instance.offset, instance.axes) : v;
    if (wp.x < minX) minX = wp.x;
    if (wp.y < minY) minY = wp.y;
    if (wp.z < minZ) minZ = wp.z;
    if (wp.x > maxX) maxX = wp.x;
    if (wp.y > maxY) maxY = wp.y;
    if (wp.z > maxZ) maxZ = wp.z;
  }
  const min = { x: minX, y: minY, z: minZ };
  const max = { x: maxX, y: maxY, z: maxZ };
  const size = { x: maxX - minX, y: maxY - minY, z: maxZ - minZ };
  const center = {
    x: (minX + maxX) * 0.5,
    y: (minY + maxY) * 0.5,
    z: (minZ + maxZ) * 0.5,
  };
  return { min, max, size, center };
}

function collectWorldEntriesForTargets(
  doc: CadProjectDoc,
  targets: JoinTargetRef[]
): WorldSolidEntry[] {
  const entries: WorldSolidEntry[] = [];
  const seenKeys = new Set<string>();

  for (const t of targets) {
    const key = `${t.kind}:${t.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    if (t.kind === "instance") {
      const inst = doc.componentInstances.find((i) => i.id === t.id && !i.hidden);
      if (!inst) continue;
      const def = doc.componentDefs.find((d) => d.id === inst.definitionId);
      if (!def || def.includeInCutlist === false) continue;
      const solids = doc.solids.filter(
        (s): s is CadSolidBox | CadSolidBRep =>
          !s.hidden &&
          !s.isHole &&
          s.componentDefId === def.id &&
          (s.kind === "box" || s.kind === "brep")
      );
      for (const s of solids) {
        const bb = computeWorldAABBForSolid(s, inst);
        entries.push({
          target: t,
          label: def.definitionName || inst.instanceName,
          solid: s,
          componentDefId: def.id,
          instance: inst,
          ...bb,
        });
      }
    } else {
      const s = doc.solids.find(
        (x): x is CadSolidBox | CadSolidBRep =>
          x.id === t.id && !x.hidden && !x.isHole && (x.kind === "box" || x.kind === "brep")
      );
      if (!s) continue;
      const bb = computeWorldAABBForSolid(s, undefined);
      entries.push({
        target: t,
        label: s.name || "Körper",
        solid: s,
        componentDefId: s.componentDefId,
        ...bb,
      });
    }
  }
  return entries;
}

interface Vec2D {
  x: number;
  y: number;
}

function getWorldBRepData(
  solid: CadSolidBox | CadSolidBRep,
  instance?: CadComponentInstance
): { vertices: CadVec3[]; faces: CadSolidBRep["faces"] } {
  const brep = solid.kind === "box" ? boxToBRep(solid) : solid;
  const vertices = instance
    ? brep.vertices.map((v) => compLocalToWorld(v, instance.offset, instance.axes))
    : brep.vertices;
  const isMir = instance ? isComponentAxesMirrored(instance.axes) : false;
  const faces = brep.faces.map((f) => {
    const idxs = isMir ? [...f.vertexIndices].reverse() : f.vertexIndices;
    const pts = idxs.map((idx) => vertices[idx]).filter(Boolean);
    const n = pts.length >= 3 ? computePolygonNormal(pts) : normalizeCadVec(f.normal);
    return {
      ...f,
      vertexIndices: idxs,
      normal: n,
    };
  });
  return { vertices, faces };
}

function rayTriangleDistance(
  orig: CadVec3,
  dir: CadVec3,
  a: CadVec3,
  b: CadVec3,
  c: CadVec3
): number | null {
  const e1 = subCadVec(b, a);
  const e2 = subCadVec(c, a);
  const pvec = crossCadVec(dir, e2);
  const det = dotCadVec(e1, pvec);
  if (Math.abs(det) < 1e-6) return null;
  const invDet = 1 / det;
  const tvec = subCadVec(orig, a);
  const u = dotCadVec(tvec, pvec) * invDet;
  if (u < -1e-4 || u > 1 + 1e-4) return null;
  const qvec = crossCadVec(tvec, e1);
  const v = dotCadVec(dir, qvec) * invDet;
  if (v < -1e-4 || u + v > 1 + 1e-4) return null;
  const t = dotCadVec(e2, qvec) * invDet;
  return t > 0.05 ? t : null;
}

/**
 * Measures the straight-line wall depth inside a solid along `worldDir` starting near `worldOrigin`.
 * Returns 0 if the ray immediately exits or lies outside the solid.
 */
function measureSolidDepthAlongRay(
  solid: CadSolidBox | CadSolidBRep,
  instance: CadComponentInstance | undefined,
  worldOrigin: CadVec3,
  worldDir: CadVec3
): number {
  const dir = normalizeCadVec(worldDir);
  if (Math.hypot(dir.x, dir.y, dir.z) < 1e-4) return 0;
  // Step 0.25 mm inside the surface so coplanar entry face is skipped cleanly
  const startPt: CadVec3 = {
    x: worldOrigin.x + dir.x * 0.25,
    y: worldOrigin.y + dir.y * 0.25,
    z: worldOrigin.z + dir.z * 0.25,
  };
  const { vertices, faces } = getWorldBRepData(solid, instance);
  let bestExitT = Infinity;
  let exitFaceDot = 0;

  for (const f of faces) {
    const idx = f.vertexIndices;
    if (idx.length < 3) continue;
    const fNorm = normalizeCadVec(f.normal);
    const dn = dotCadVec(fNorm, dir);
    // Only consider exit faces (facing outward along dir) or steep side faces
    if (dn <= 1e-3) continue;
    const p0 = vertices[idx[0]];
    if (!p0) continue;
    for (let k = 1; k < idx.length - 1; k++) {
      const p1 = vertices[idx[k]];
      const p2 = vertices[idx[k + 1]];
      if (!p1 || !p2) continue;
      const t = rayTriangleDistance(startPt, dir, p0, p1, p2);
      if (t !== null && t < bestExitT) {
        bestExitT = t;
        exitFaceDot = dn;
      }
    }
  }

  if (!Number.isFinite(bestExitT) || exitFaceDot <= 0) {
    return 0;
  }
  return bestExitT + 0.25;
}

function clipPolygon2DConvex(subject: Vec2D[], clipper: Vec2D[]): Vec2D[] {
  if (subject.length < 3 || clipper.length < 3) return [];
  const signedArea = (poly: Vec2D[]) => {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      a += p.x * q.y - q.x * p.y;
    }
    return a * 0.5;
  };
  const clip = signedArea(clipper) >= 0 ? clipper : [...clipper].reverse();
  let output = signedArea(subject) >= 0 ? [...subject] : [...subject].reverse();

  for (let i = 0; i < clip.length; i++) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const edgeX = b.x - a.x;
    const edgeY = b.y - a.y;
    const isInside = (p: Vec2D) => edgeX * (p.y - a.y) - edgeY * (p.x - a.x) >= -1e-4;
    const intersect = (p1: Vec2D, p2: Vec2D): Vec2D => {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const denom = edgeX * dy - edgeY * dx;
      if (Math.abs(denom) < 1e-9) return p2;
      const t = (edgeX * (a.y - p1.y) - edgeY * (a.x - p1.x)) / -denom;
      return { x: p1.x + dx * t, y: p1.y + dy * t };
    };

    const input = output;
    output = [];
    if (input.length === 0) break;
    let s = input[input.length - 1];
    for (const e of input) {
      if (isInside(e)) {
        if (!isInside(s)) output.push(intersect(s, e));
        output.push(e);
      } else if (isInside(s)) {
        output.push(intersect(s, e));
      }
      s = e;
    }
  }
  return output;
}

function polygonArea2D(poly: Vec2D[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) * 0.5;
}

function detectMiterConnectionBetweenEntries(
  a: WorldSolidEntry,
  b: WorldSolidEntry,
  idxA: number,
  idxB: number
): DetectedPartConnection | null {
  const dataA = getWorldBRepData(a.solid, a.instance);
  const dataB = getWorldBRepData(b.solid, b.instance);

  const isBevelNormal = (n: CadVec3) =>
    Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)) < 0.992;

  let bestScore = -1;
  let bestCandidate: {
    nA: CadVec3;
    pA0: CadVec3;
    pB0: CadVec3;
    uBase: CadVec3;
    vBase: CadVec3;
    overlap2D: Vec2D[];
    gapMm: number;
    area: number;
  } | null = null;

  for (const fA of dataA.faces) {
    if (fA.vertexIndices.length < 3) continue;
    const nA = normalizeCadVec(fA.normal);
    if (!isBevelNormal(nA)) continue;
    const ptsA = fA.vertexIndices.map((idx) => dataA.vertices[idx]).filter(Boolean);
    if (ptsA.length < 3) continue;
    const pA0 = ptsA[0];
    const { u: uBase, v: vBase } = cadOrthonormalBasis(nA);
    const polyA2D: Vec2D[] = ptsA.map((p) => {
      const rel = subCadVec(p, pA0);
      return { x: dotCadVec(rel, uBase), y: dotCadVec(rel, vBase) };
    });

    for (const fB of dataB.faces) {
      if (fB.vertexIndices.length < 3) continue;
      const nB = normalizeCadVec(fB.normal);
      if (dotCadVec(nA, nB) > -0.985) continue; // Faces must face each other antiparallel
      const ptsB = fB.vertexIndices.map((idx) => dataB.vertices[idx]).filter(Boolean);
      if (ptsB.length < 3) continue;
      const pB0 = ptsB[0];
      const signedDist = dotCadVec(subCadVec(pB0, pA0), nA);
      if (Math.abs(signedDist) > 1.8) continue;

      const polyB2D: Vec2D[] = ptsB.map((p) => {
        const rel = subCadVec(p, pA0);
        return { x: dotCadVec(rel, uBase), y: dotCadVec(rel, vBase) };
      });
      const clipped = clipPolygon2DConvex(polyA2D, polyB2D);
      if (clipped.length < 3) continue;
      const area = polygonArea2D(clipped);
      if (area < 90) continue;

      const score = area / (1 + Math.abs(signedDist));
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = {
          nA,
          pA0,
          pB0,
          uBase,
          vBase,
          overlap2D: clipped,
          gapMm: Math.max(0, signedDist),
          area,
        };
      }
    }
  }

  if (!bestCandidate) return null;

  const { nA, pA0, pB0, uBase, vBase, overlap2D } = bestCandidate;

  // Determine the exact principal edge directions of the clipped miter seam polygon
  // and measure wall-depth variance along candidate axes so seamLongDir ALWAYS follows the miter edge
  // (where thickness/depth stays constant) while seamShortDir crosses the bevel thickness!
  let edgeAngle = 0;
  let maxEdgeLen = -1;
  for (let k = 0; k < overlap2D.length; k++) {
    const q1 = overlap2D[k];
    const q2 = overlap2D[(k + 1) % overlap2D.length];
    const elen = Math.hypot(q2.x - q1.x, q2.y - q1.y);
    if (elen > maxEdgeLen) {
      maxEdgeLen = elen;
      edgeAngle = Math.atan2(q2.y - q1.y, q2.x - q1.x);
    }
  }
  const candDir1 = normalizeCadVec({
    x: uBase.x * Math.cos(edgeAngle) + vBase.x * Math.sin(edgeAngle),
    y: uBase.y * Math.cos(edgeAngle) + vBase.y * Math.sin(edgeAngle),
    z: uBase.z * Math.cos(edgeAngle) + vBase.z * Math.sin(edgeAngle),
  });
  const candDir2 = normalizeCadVec(crossCadVec(nA, candDir1));

  const projectSpan = (dir: CadVec3): [number, number] => {
    let mn = Infinity;
    let mx = -Infinity;
    for (const q of overlap2D) {
      const wp: CadVec3 = {
        x: pA0.x + uBase.x * q.x + vBase.x * q.y,
        y: pA0.y + uBase.y * q.x + vBase.y * q.y,
        z: pA0.z + uBase.z * q.x + vBase.z * q.y,
      };
      const val = dotCadVec(subCadVec(wp, pA0), dir);
      if (val < mn) mn = val;
      if (val > mx) mx = val;
    }
    return [mn, mx];
  };

  const [s1Min, s1Max] = projectSpan(candDir1);
  const [s2Min, s2Max] = projectSpan(candDir2);
  const span1 = s1Max - s1Min;
  const span2 = s2Max - s2Min;
  if (Math.min(span1, span2) < 6 || Math.max(span1, span2) < 12) return null;

  // Test depth variation across 25%..75% of each axis inside solid A (-nA):
  // along the miter bevel slope direction, wall depth changes steeply; along the seam length, it is steady!
  const mid1 = (s1Min + s1Max) * 0.5;
  const mid2 = (s2Min + s2Max) * 0.5;
  const ptAt = (v1: number, v2: number): CadVec3 => ({
    x: pA0.x + candDir1.x * v1 + candDir2.x * v2,
    y: pA0.y + candDir1.y * v1 + candDir2.y * v2,
    z: pA0.z + candDir1.z * v1 + candDir2.z * v2,
  });
  const negNA = { x: -nA.x, y: -nA.y, z: -nA.z };
  const d1Lo = measureSolidDepthAlongRay(a.solid, a.instance, ptAt(s1Min + span1 * 0.25, mid2), negNA);
  const d1Hi = measureSolidDepthAlongRay(a.solid, a.instance, ptAt(s1Min + span1 * 0.75, mid2), negNA);
  const d2Lo = measureSolidDepthAlongRay(a.solid, a.instance, ptAt(mid1, s2Min + span2 * 0.25), negNA);
  const d2Hi = measureSolidDepthAlongRay(a.solid, a.instance, ptAt(mid1, s2Min + span2 * 0.75), negNA);
  const grad1 = Math.abs(d1Hi - d1Lo);
  const grad2 = Math.abs(d2Hi - d2Lo);

  const dir1IsLong =
    Math.abs(grad1 - grad2) > 2.5 ? grad1 < grad2 : span1 >= span2;

  const seamLongDir = dir1IsLong ? candDir1 : candDir2;
  let seamShortDir = normalizeCadVec(crossCadVec(nA, seamLongDir));
  if (dotCadVec(crossCadVec(seamLongDir, seamShortDir), nA) < 0) {
    seamShortDir = { x: -seamShortDir.x, y: -seamShortDir.y, z: -seamShortDir.z };
  }

  const longRange = projectSpan(seamLongDir);
  const shortRange = projectSpan(seamShortDir);
  const seamLengthMm = Math.max(0, longRange[1] - longRange[0]);
  const seamWidthMm = Math.max(0, shortRange[1] - shortRange[0]);
  const overlapPts3D = overlap2D.map((q) => ({
    x: pA0.x + uBase.x * q.x + vBase.x * q.y,
    y: pA0.y + uBase.y * q.x + vBase.y * q.y,
    z: pA0.z + uBase.z * q.x + vBase.z * q.y,
  }));

  let zMinX = Infinity,
    zMinY = Infinity,
    zMinZ = Infinity;
  let zMaxX = -Infinity,
    zMaxY = -Infinity,
    zMaxZ = -Infinity;
  for (const p of overlapPts3D) {
    if (p.x < zMinX) zMinX = p.x;
    if (p.y < zMinY) zMinY = p.y;
    if (p.z < zMinZ) zMinZ = p.z;
    if (p.x > zMaxX) zMaxX = p.x;
    if (p.y > zMaxY) zMaxY = p.y;
    if (p.z > zMaxZ) zMaxZ = p.z;
  }

  const seamMidPt = ptAt(mid1, mid2);
  const depthMidA = measureSolidDepthAlongRay(a.solid, a.instance, seamMidPt, negNA);
  const bProjOrigin = addCadVec(
    seamMidPt,
    {
      x: nA.x * dotCadVec(subCadVec(pB0, pA0), nA),
      y: nA.y * dotCadVec(subCadVec(pB0, pA0), nA),
      z: nA.z * dotCadVec(subCadVec(pB0, pA0), nA),
    }
  );
  const depthMidB = measureSolidDepthAlongRay(b.solid, b.instance, bProjOrigin, nA);

  // Project pB0 onto same nA plane coordinate as planePointB
  const planeOffsetB = dotCadVec(subCadVec(pB0, pA0), nA);
  const planePointB = addCadVec(pA0, {
    x: nA.x * planeOffsetB,
    y: nA.y * planeOffsetB,
    z: nA.z * planeOffsetB,
  });

  const absComps = [Math.abs(nA.x), Math.abs(nA.y), Math.abs(nA.z)];
  const domIdx = absComps[0] >= absComps[1] && absComps[0] >= absComps[2] ? 0 : absComps[1] >= absComps[2] ? 1 : 2;
  const normalAxis: AxisKey = domIdx === 0 ? "x" : domIdx === 1 ? "y" : "z";
  const maxComp = Math.min(1, Math.max(0, absComps[domIdx]));
  const miterAngleDeg = Math.round(((Math.acos(maxComp) * 180) / Math.PI) * 10) / 10;

  return {
    id: `conn-miter-${idxA}-${idxB}-${a.solid.id}-${b.solid.id}`,
    partA: a.target,
    partB: b.target,
    labelA: a.label,
    labelB: b.label,
    contactKind: "contact",
    gapMm: Math.abs(planeOffsetB),
    normalAxis,
    defaultHeadSide: depthMidA <= depthMidB ? "A" : "B",
    reversed: false,
    enabled: true,
    zoneMin: { x: zMinX, y: zMinY, z: zMinZ },
    zoneMax: { x: zMaxX, y: zMaxY, z: zMaxZ },
    seamWidthMm,
    seamLengthMm,
    thicknessAMm: Math.max(6, depthMidA),
    thicknessBMm: Math.max(6, depthMidB),
    rangeA: [0, Math.max(6, depthMidA)],
    rangeB: [0, Math.max(6, depthMidB)],
    boundsA: { min: { ...a.min }, max: { ...a.max } },
    boundsB: { min: { ...b.min }, max: { ...b.max } },
    minifixCamAxis: normalAxis,
    minifixCamDirSign: -1,
    minifixCamEntryCoord: axisVal(b.max, normalAxis),
    isMiter: true,
    miterAngleDeg,
    planeNormal: nA,
    planePoint: pA0,
    planePointB,
    seamLongDir,
    seamShortDir,
    longRange,
    shortRange,
    seamPolygon3D: overlapPts3D,
  };
}

/**
 * Detects all valid overlapping, mitered, or face-to-face contact zones among the marked CAD components / solids.
 */
export function detectPartConnections(
  doc: CadProjectDoc,
  targets: JoinTargetRef[]
): DetectedPartConnection[] {
  const entries = collectWorldEntriesForTargets(doc, targets);
  const connections: DetectedPartConnection[] = [];
  const seenPairs = new Set<string>();

  // Pass 1: Non-axis-aligned planar miter joints (Gehrungsflächen) first, so AABB overlap doesn't misclassify miters!
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.target.kind === b.target.kind && a.target.id === b.target.id) continue;
      const pairKey = `${a.target.kind}:${a.target.id}__${b.target.kind}:${b.target.id}`;
      if (seenPairs.has(pairKey)) continue;
      const miterConn = detectMiterConnectionBetweenEntries(a, b, i, j);
      if (miterConn) {
        seenPairs.add(pairKey);
        connections.push(miterConn);
      }
    }
  }

  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.target.kind === b.target.kind && a.target.id === b.target.id) continue;

      const pairKey = `${a.target.kind}:${a.target.id}__${b.target.kind}:${b.target.id}`;
      if (seenPairs.has(pairKey)) continue;

      const ov: Record<AxisKey, number> = {
        x: Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x),
        y: Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y),
        z: Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z),
      };

      const axes: AxisKey[] = ["x", "y", "z"];
      const spacedAxes = axes.filter((k) => ov[k] < -1.5);
      // Must overlap on at least 2 axes; if separated on 2+ axes, parts have no aligned projection
      if (spacedAxes.length > 1) continue;

      const touchingAxes = axes.filter((k) => ov[k] <= 1.5 && ov[k] >= -1.5);
      if (spacedAxes.length === 0 && touchingAxes.length > 1) continue; // only corner-to-corner or edge-to-edge line touch

      let contactKind: "overlap" | "contact" | "spaced" = "overlap";
      let gapMm = 0;
      let normalAxis: AxisKey = "z";

      if (spacedAxes.length === 1) {
        normalAxis = spacedAxes[0];
        const [uK, vK] = otherAxes(normalAxis);
        if (ov[uK] < 6 || ov[vK] < 6) continue;
        gapMm = -ov[normalAxis];
        if (gapMm > 400) continue; // safety upper bound on air gap for threaded rod bridging

        // Occlusion check: if another selected part sits in the gap between a and b
        // and overlaps the same (uK, vK) cross-section, do NOT link a directly to b across it!
        const aMinN = axisVal(a.min, normalAxis);
        const aMaxN = axisVal(a.max, normalAxis);
        const bMinN = axisVal(b.min, normalAxis);
        const bMaxN = axisVal(b.max, normalAxis);
        const gapLo = Math.min(aMaxN, bMaxN);
        const gapHi = Math.max(aMinN, bMinN);
        const projMinU = Math.max(axisVal(a.min, uK), axisVal(b.min, uK));
        const projMaxU = Math.min(axisVal(a.max, uK), axisVal(b.max, uK));
        const projMinV = Math.max(axisVal(a.min, vK), axisVal(b.min, vK));
        const projMaxV = Math.min(axisVal(a.max, vK), axisVal(b.max, vK));
        let isOccluded = false;
        for (let kIdx = 0; kIdx < entries.length; kIdx++) {
          if (kIdx === i || kIdx === j) continue;
          const c = entries[kIdx];
          const cMinN = axisVal(c.min, normalAxis);
          const cMaxN = axisVal(c.max, normalAxis);
          if (cMaxN <= gapLo + 1.0 || cMinN >= gapHi - 1.0) continue;
          const cOvU = Math.min(projMaxU, axisVal(c.max, uK)) - Math.max(projMinU, axisVal(c.min, uK));
          const cOvV = Math.min(projMaxV, axisVal(c.max, vK)) - Math.max(projMinV, axisVal(c.min, vK));
          if (cOvU >= 5 && cOvV >= 5) {
            isOccluded = true;
            break;
          }
        }
        if (isOccluded) continue;

        contactKind = "spaced";
      } else if (touchingAxes.length === 1) {
        normalAxis = touchingAxes[0];
        const [uK, vK] = otherAxes(normalAxis);
        if (ov[uK] < 6 || ov[vK] < 6) continue;
        contactKind = "contact";
      } else {
        // All 3 axes overlap > 1.5 mm
        const [uCheck, vCheck] = ["x", "y"] as AxisKey[];
        void uCheck;
        void vCheck;
        let bestScore = -Infinity;
        for (const k of axes) {
          const [o1, o2] = otherAxes(k);
          if (ov[o1] < 5 || ov[o2] < 5) continue;
          const areaPerp = ov[o1] * ov[o2];
          const minThick = Math.min(axisVal(a.size, k), axisVal(b.size, k));
          const maxSpan = Math.max(
            axisVal(a.size, o1),
            axisVal(b.size, o1),
            axisVal(a.size, o2),
            axisVal(b.size, o2)
          );
          const centerOffsetRatio =
            Math.abs(axisVal(a.center, k) - axisVal(b.center, k)) /
            Math.max(1, (axisVal(a.size, k) + axisVal(b.size, k)) * 0.5);
          const partialLapBonus =
            ov[k] < minThick * 0.85 ? 2.2 : 1.0;
          const thinBoardBonus =
            minThick <= 45 && maxSpan >= minThick * 2 ? 1.8 : 1.0;
          const zBias = k === "z" ? 1.08 : 1.0;
          const score =
            areaPerp *
            (0.6 + centerOffsetRatio) *
            partialLapBonus *
            thinBoardBonus *
            zBias;
          if (score > bestScore) {
            bestScore = score;
            normalAxis = k;
          }
        }
        if (bestScore <= 0) continue;
      }

      const [seamU, seamV] = otherAxes(normalAxis);
      const ovU = ov[seamU];
      const ovV = ov[seamV];
      if (ovU < 6 || ovV < 6) continue;

      const zoneMin: CadVec3 = {
        x: Math.max(a.min.x, b.min.x),
        y: Math.max(a.min.y, b.min.y),
        z: Math.max(a.min.z, b.min.z),
      };
      const zoneMax: CadVec3 = {
        x: Math.min(a.max.x, b.max.x),
        y: Math.min(a.max.y, b.max.y),
        z: Math.min(a.max.z, b.max.z),
      };
      // Clamp collapsed contact axis min/max to midpoint
      if (axisVal(zoneMax, normalAxis) < axisVal(zoneMin, normalAxis)) {
        const midN =
          (axisVal(zoneMin, normalAxis) + axisVal(zoneMax, normalAxis)) * 0.5;
        zoneMin[normalAxis] = midN;
        zoneMax[normalAxis] = midN;
      }

      const thickA = axisVal(a.size, normalAxis);
      const thickB = axisVal(b.size, normalAxis);
      const centerA = axisVal(a.center, normalAxis);
      const centerB = axisVal(b.center, normalAxis);

      // Prefer entering from the thinner board into the thicker receiving piece; tie-break by upper/outer piece
      let defaultHeadSide: "A" | "B" = "A";
      if (Math.abs(thickA - thickB) > 2) {
        defaultHeadSide = thickA < thickB ? "A" : "B";
      } else {
        defaultHeadSide = centerA >= centerB ? "A" : "B";
      }

      // Pick accessible broad face axis on target part for Minifix cam
      const minifixCamAxis: AxisKey = ovU <= ovV ? seamU : seamV;
      const targetEntry = defaultHeadSide === "A" ? b : a;
      const minifixCamDirSign: 1 | -1 = minifixCamAxis === "z" ? -1 : -1;
      const minifixCamEntryCoord =
        minifixCamDirSign < 0
          ? axisVal(targetEntry.max, minifixCamAxis)
          : axisVal(targetEntry.min, minifixCamAxis);

      seenPairs.add(pairKey);
      connections.push({
        id: `conn-${i}-${j}-${a.solid.id}-${b.solid.id}`,
        partA: a.target,
        partB: b.target,
        labelA: a.label,
        labelB: b.label,
        contactKind,
        gapMm,
        normalAxis,
        defaultHeadSide,
        reversed: false,
        enabled: true,
        zoneMin,
        zoneMax,
        seamWidthMm: Math.min(ovU, ovV),
        seamLengthMm: Math.max(ovU, ovV),
        thicknessAMm: thickA,
        thicknessBMm: thickB,
        rangeA: [axisVal(a.min, normalAxis), axisVal(a.max, normalAxis)],
        rangeB: [axisVal(b.min, normalAxis), axisVal(b.max, normalAxis)],
        boundsA: { min: { ...a.min }, max: { ...a.max } },
        boundsB: { min: { ...b.min }, max: { ...b.max } },
        minifixCamAxis,
        minifixCamDirSign,
        minifixCamEntryCoord,
      });
    }
  }

  return connections;
}

/**
 * Merges collinear chains of non-overlapping adjacent connections along the same clamping axis
 * (e.g. 4 parallel beams stacked side-by-side) into single continuous threaded-rod assemblies
 * so pockets are only drilled on the two outer beams and rods span straight through the whole stack.
 */
export function buildThreadedRodStackConnections(
  connections: DetectedPartConnection[]
): DetectedPartConnection[] {
  const nonStacked: DetectedPartConnection[] = [];
  const candidatesByAxis: Record<AxisKey, DetectedPartConnection[]> = {
    x: [],
    y: [],
    z: [],
  };

  for (const c of connections) {
    if (c.stackChain) {
      nonStacked.push(c);
      continue;
    }
    if (c.contactKind === "overlap") {
      nonStacked.push(c);
    } else {
      candidatesByAxis[c.normalAxis].push(c);
    }
  }

  const targetKey = (t: JoinTargetRef) => `${t.kind}:${t.id}`;
  const result: DetectedPartConnection[] = [...nonStacked];

  for (const axis of ["x", "y", "z"] as AxisKey[]) {
    const pool = candidatesByAxis[axis];
    if (pool.length <= 1) {
      result.push(...pool);
      continue;
    }

    const [uK, vK] = otherAxes(axis);
    const adj = new Map<string, Set<string>>();
    const partInfo = new Map<string, DetectedStackPart>();
    const edgeList: Array<{ kA: string; kB: string; conn: DetectedPartConnection }> = [];

    for (const conn of pool) {
      const kA = targetKey(conn.partA);
      const kB = targetKey(conn.partB);
      if (!partInfo.has(kA)) {
        partInfo.set(kA, {
          target: conn.partA,
          label: conn.labelA,
          range: conn.rangeA,
          bounds: conn.boundsA,
          thicknessMm: conn.thicknessAMm,
        });
      }
      if (!partInfo.has(kB)) {
        partInfo.set(kB, {
          target: conn.partB,
          label: conn.labelB,
          range: conn.rangeB,
          bounds: conn.boundsB,
          thicknessMm: conn.thicknessBMm,
        });
      }
      if (!adj.has(kA)) adj.set(kA, new Set());
      if (!adj.has(kB)) adj.set(kB, new Set());
      adj.get(kA)!.add(kB);
      adj.get(kB)!.add(kA);
      edgeList.push({ kA, kB, conn });
    }

    const visited = new Set<string>();
    const unmergedConns = new Set<DetectedPartConnection>(pool);

    for (const startKey of partInfo.keys()) {
      if (visited.has(startKey)) continue;
      // BFS component
      const compKeys: string[] = [];
      const queue = [startKey];
      visited.add(startKey);
      while (queue.length > 0) {
        const cur = queue.shift()!;
        compKeys.push(cur);
        for (const nxt of adj.get(cur) ?? []) {
          if (!visited.has(nxt)) {
            visited.add(nxt);
            queue.push(nxt);
          }
        }
      }

      if (compKeys.length < 3) continue;
      const compSet = new Set(compKeys);
      const compEdges = edgeList.filter((e) => compSet.has(e.kA) && compSet.has(e.kB));
      // Must be a pure linear chain (N vertices, N-1 edges, max degree 2)
      const degreesOk = compKeys.every((k) => (adj.get(k)?.size ?? 0) <= 2);
      if (!degreesOk || compEdges.length !== compKeys.length - 1) continue;

      const sortedParts = compKeys
        .map((k) => ({ key: k, part: partInfo.get(k)! }))
        .sort(
          (a, b) =>
            (a.part.range[0] + a.part.range[1]) * 0.5 -
            (b.part.range[0] + b.part.range[1]) * 0.5
        );

      let validChain = true;
      const gaps: Array<{ fromCoord: number; toCoord: number; gapMm: number }> = [];
      let commonMinU = -Infinity;
      let commonMaxU = Infinity;
      let commonMinV = -Infinity;
      let commonMaxV = Infinity;
      let unionMinU = Infinity;
      let unionMaxU = -Infinity;
      let unionMinV = Infinity;
      let unionMaxV = -Infinity;

      for (let idx = 0; idx < sortedParts.length; idx++) {
        const cur = sortedParts[idx].part;
        const curMinU = axisVal(cur.bounds.min, uK);
        const curMaxU = axisVal(cur.bounds.max, uK);
        const curMinV = axisVal(cur.bounds.min, vK);
        const curMaxV = axisVal(cur.bounds.max, vK);
        commonMinU = Math.max(commonMinU, curMinU);
        commonMaxU = Math.min(commonMaxU, curMaxU);
        commonMinV = Math.max(commonMinV, curMinV);
        commonMaxV = Math.min(commonMaxV, curMaxV);
        unionMinU = Math.min(unionMinU, curMinU);
        unionMaxU = Math.max(unionMaxU, curMaxU);
        unionMinV = Math.min(unionMinV, curMinV);
        unionMaxV = Math.max(unionMaxV, curMaxV);

        if (idx > 0) {
          const prev = sortedParts[idx - 1].part;
          const prevKey = sortedParts[idx - 1].key;
          const curKey = sortedParts[idx].key;
          if (!adj.get(prevKey)?.has(curKey)) {
            validChain = false;
            break;
          }
          const rawGap = cur.range[0] - prev.range[1];
          if (rawGap < -1.5 || rawGap > 400) {
            validChain = false;
            break;
          }
          gaps.push({
            fromCoord: prev.range[1],
            toCoord: cur.range[0],
            gapMm: Math.max(0, rawGap),
          });
        }
      }

      const commonOvU = commonMaxU - commonMinU;
      const commonOvV = commonMaxV - commonMinV;
      const unionSpanU = unionMaxU - unionMinU;
      const unionSpanV = unionMaxV - unionMinV;
      if (!validChain || unionSpanU < 6 || unionSpanV < 6) continue;

      // Short cross-section axis must overlap >= 6 mm across the whole beam stack;
      // long axis uses the assembly UNION [unionMin, unionMax] so beams of different lengths
      // can receive full-width rods in the 4-beam section and shorter rods where fewer beams meet.
      let stackLongAxis: AxisKey = unionSpanU >= unionSpanV ? uK : vK;
      let stackShortAxis: AxisKey = stackLongAxis === uK ? vK : uK;
      let shortMin = stackShortAxis === uK ? commonMinU : commonMinV;
      let shortMax = stackShortAxis === uK ? commonMaxU : commonMaxV;
      if (shortMax - shortMin < 6) {
        const altShortMin = stackLongAxis === uK ? commonMinU : commonMinV;
        const altShortMax = stackLongAxis === uK ? commonMaxU : commonMaxV;
        if (altShortMax - altShortMin >= 6) {
          const prevLong = stackLongAxis;
          stackLongAxis = stackShortAxis;
          stackShortAxis = prevLong;
          shortMin = altShortMin;
          shortMax = altShortMax;
        } else {
          continue;
        }
      }
      const longMin = stackLongAxis === uK ? unionMinU : unionMinV;
      const longMax = stackLongAxis === uK ? unionMaxU : unionMaxV;
      const seamLen = longMax - longMin;
      const seamWid = shortMax - shortMin;
      if (seamLen < 6 || seamWid < 6) continue;

      for (const e of compEdges) {
        unmergedConns.delete(e.conn);
      }

      const firstPart = sortedParts[0].part;
      const lastPart = sortedParts[sortedParts.length - 1].part;
      const totalGapMm = gaps.reduce(
        (sum, g) => sum + (g.gapMm > 1.5 ? g.gapMm : 0),
        0
      );
      const anySpaced = gaps.some((g) => g.gapMm > 1.5);
      const zoneMin = setAxisVal(
        setAxisVal(setAxisVal({ x: 0, y: 0, z: 0 }, stackLongAxis, longMin), stackShortAxis, shortMin),
        axis,
        firstPart.range[1]
      );
      const zoneMax = setAxisVal(
        setAxisVal(setAxisVal({ x: 0, y: 0, z: 0 }, stackLongAxis, longMax), stackShortAxis, shortMax),
        axis,
        lastPart.range[0]
      );
      const minifixCamAxis: AxisKey = commonOvU <= commonOvV ? uK : vK;

      result.push({
        id: `stack-${axis}-${sortedParts.map((sp) => sp.key).join("__")}`,
        partA: firstPart.target,
        partB: lastPart.target,
        labelA: firstPart.label,
        labelB: lastPart.label,
        contactKind: anySpaced ? "spaced" : "contact",
        gapMm: totalGapMm,
        normalAxis: axis,
        defaultHeadSide: "A",
        reversed: false,
        enabled: compEdges.some((e) => e.conn.enabled),
        zoneMin,
        zoneMax,
        seamWidthMm: seamWid,
        seamLengthMm: seamLen,
        thicknessAMm: firstPart.thicknessMm,
        thicknessBMm: lastPart.thicknessMm,
        rangeA: firstPart.range,
        rangeB: lastPart.range,
        boundsA: firstPart.bounds,
        boundsB: lastPart.bounds,
        minifixCamAxis,
        minifixCamDirSign: -1,
        minifixCamEntryCoord: axisVal(lastPart.bounds.max, minifixCamAxis),
        stackChain: {
          orderedParts: sortedParts.map((sp) => sp.part),
          gaps,
          longAxis: stackLongAxis,
          shortAxis: stackShortAxis,
          unionLongRange: [longMin, longMax],
          commonShortRange: [shortMin, shortMax],
        },
      });
    }

    for (const rem of pool) {
      if (unmergedConns.has(rem)) result.push(rem);
    }
  }

  return result;
}

function buildFrustumHoleBRep(opts: {
  id: string;
  name: string;
  camKind: CadSolidBRep["camKind"];
  topCenterWorld: CadVec3;
  dirIntoMaterialWorld: CadVec3;
  depthMm: number;
  topRadiusMm: number;
  botRadiusMm: number;
  isHole: boolean;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
  fastenerGroupId?: string;
  instance?: CadComponentInstance;
  includeInCutlist?: boolean;
  steps?: number;
}): CadSolidBRep {
  const steps = opts.steps ?? (opts.isHole ? 64 : 32);
  const { n: dir, u, v } = cadOrthonormalBasis(opts.dirIntoMaterialWorld);
  const topR = Math.max(0.4, opts.topRadiusMm);
  const botR = Math.max(0.3, opts.botRadiusMm);
  const depth = Math.max(0.5, opts.depthMm);

  const toLocal = (w: CadVec3): CadVec3 =>
    opts.instance
      ? compWorldToLocal(w, opts.instance.offset, opts.instance.axes)
      : w;

  const vertices: CadVec3[] = [];
  for (let k = 0; k < steps; k++) {
    const ang = (k / steps) * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    vertices.push(
      toLocal({
        x: opts.topCenterWorld.x + (u.x * ca + v.x * sa) * topR,
        y: opts.topCenterWorld.y + (u.y * ca + v.y * sa) * topR,
        z: opts.topCenterWorld.z + (u.z * ca + v.z * sa) * topR,
      })
    );
  }
  const botCenter = {
    x: opts.topCenterWorld.x + dir.x * depth,
    y: opts.topCenterWorld.y + dir.y * depth,
    z: opts.topCenterWorld.z + dir.z * depth,
  };
  for (let k = 0; k < steps; k++) {
    const ang = (k / steps) * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    vertices.push(
      toLocal({
        x: botCenter.x + (u.x * ca + v.x * sa) * botR,
        y: botCenter.y + (u.y * ca + v.y * sa) * botR,
        z: botCenter.z + (u.z * ca + v.z * sa) * botR,
      })
    );
  }

  const isMirrored = opts.instance ? isComponentAxesMirrored(opts.instance.axes) : false;
  const faces: CadSolidBRep["faces"] = [];
  const makeFace = (id: string, idxs: number[], groupId?: string) => {
    const ordered = isMirrored ? [...idxs].reverse() : idxs;
    faces.push({
      id,
      vertexIndices: ordered,
      normal: computePolygonNormal(ordered.map((idx) => vertices[idx])),
      ...(groupId ? { surfaceGroupId: groupId, surfaceKind: "cylindrical" as const } : {}),
    });
  };

  // Top ring (outer entry face, normal = -dir)
  // Note: basis {u, v, n=dir} is right-handed with u x v = dir, so descending k has normal -dir!
  const topIdxs: number[] = [];
  for (let k = steps - 1; k >= 0; k--) topIdxs.push(k);
  makeFace("f-top", topIdxs);

  // Bottom ring (normal = +dir)
  const botIdxs: number[] = [];
  for (let k = 0; k < steps; k++) botIdxs.push(steps + k);
  makeFace("f-bot", botIdxs);

  // Side frustum walls: concave hole faces inward & upward (-radial - dR*dir), positive head faces outward
  for (let k = 0; k < steps; k++) {
    const kn = (k + 1) % steps;
    const wallIdxs = opts.isHole
      ? [kn, k, steps + k, steps + kn]
      : [k, kn, steps + kn, steps + k];
    makeFace(`f-cone-${k}`, wallIdxs, "countersink-cone");
  }

  return {
    id: opts.id,
    kind: "brep",
    name: opts.name,
    camKind: opts.camKind,
    vertices,
    faces,
    isHole: opts.isHole,
    includeInCutlist: opts.includeInCutlist ?? false,
    materialId: opts.materialId,
    surfaceFinish: opts.surfaceFinish,
    componentDefId: opts.componentDefId,
    ...(opts.fastenerGroupId ? { fastenerGroupId: opts.fastenerGroupId } : {}),
  };
}

function buildRoundedSlotOrBoxPocketBRep(opts: {
  id: string;
  name: string;
  camKind: CadSolidBRep["camKind"];
  entryCenterWorld: CadVec3;
  dirIntoMaterialWorld: CadVec3;
  longAxisWorld: CadVec3;
  lengthMm: number;
  widthMm: number;
  depthMm: number;
  roundedEnds: boolean;
  isHole: boolean;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
  fastenerGroupId?: string;
  instance?: CadComponentInstance;
  includeInCutlist?: boolean;
}): CadSolidBRep {
  const n = normalizeCadVec(opts.dirIntoMaterialWorld);
  let u = normalizeCadVec(opts.longAxisWorld);
  const dotUN = dotCadVec(u, n);
  u = normalizeCadVec({
    x: u.x - n.x * dotUN,
    y: u.y - n.y * dotUN,
    z: u.z - n.z * dotUN,
  });
  let v = normalizeCadVec(crossCadVec(n, u));
  // Ensure right-handed {u, v, n}: u x v = n
  if (dotCadVec(crossCadVec(u, v), n) < 0) {
    v = { x: -v.x, y: -v.y, z: -v.z };
  }

  const halfL = Math.max(2, opts.lengthMm * 0.5);
  const halfW = Math.max(1, opts.widthMm * 0.5);
  const depth = Math.max(1, opts.depthMm);

  const profile2D: Array<[number, number]> = [];
  if (opts.roundedEnds && halfL > halfW + 0.5) {
    const r = halfW;
    const straightHalf = halfL - r;
    const arcSteps = 8;
    // Right semicircle (-pi/2 .. +pi/2)
    for (let k = 0; k <= arcSteps; k++) {
      const ang = -Math.PI * 0.5 + (k / arcSteps) * Math.PI;
      profile2D.push([straightHalf + Math.cos(ang) * r, Math.sin(ang) * r]);
    }
    // Left semicircle (+pi/2 .. 3*pi/2)
    for (let k = 0; k <= arcSteps; k++) {
      const ang = Math.PI * 0.5 + (k / arcSteps) * Math.PI;
      profile2D.push([-straightHalf + Math.cos(ang) * r, Math.sin(ang) * r]);
    }
  } else {
    profile2D.push([-halfL, -halfW], [halfL, -halfW], [halfL, halfW], [-halfL, halfW]);
  }

  const toLocal = (w: CadVec3): CadVec3 =>
    opts.instance
      ? compWorldToLocal(w, opts.instance.offset, opts.instance.axes)
      : w;

  const P = profile2D.length;
  const vertices: CadVec3[] = [];
  for (let k = 0; k < P; k++) {
    const [pu, pv] = profile2D[k];
    vertices.push(
      toLocal({
        x: opts.entryCenterWorld.x + u.x * pu + v.x * pv,
        y: opts.entryCenterWorld.y + u.y * pu + v.y * pv,
        z: opts.entryCenterWorld.z + u.z * pu + v.z * pv,
      })
    );
  }
  for (let k = 0; k < P; k++) {
    const [pu, pv] = profile2D[k];
    vertices.push(
      toLocal({
        x: opts.entryCenterWorld.x + u.x * pu + v.x * pv + n.x * depth,
        y: opts.entryCenterWorld.y + u.y * pu + v.y * pv + n.y * depth,
        z: opts.entryCenterWorld.z + u.z * pu + v.z * pv + n.z * depth,
      })
    );
  }

  const isMirrored = opts.instance ? isComponentAxesMirrored(opts.instance.axes) : false;
  const faces: CadSolidBRep["faces"] = [];
  const makeFace = (id: string, idxs: number[], groupId?: string) => {
    const ordered = isMirrored ? [...idxs].reverse() : idxs;
    faces.push({
      id,
      vertexIndices: ordered,
      normal: computePolygonNormal(ordered.map((idx) => vertices[idx])),
      ...(groupId ? { surfaceGroupId: groupId } : {}),
    });
  };

  // Entry cap (coplanar with host outer/interface face -> id="f-top" so CadStudio3D cuts hole loop & hides cap!)
  const topIdxs: number[] = [];
  for (let k = P - 1; k >= 0; k--) topIdxs.push(k);
  makeFace("f-top", topIdxs);

  // Interior floor (blind bottom -> id="f-pocket-floor" so it renders visibly inside the pocket!)
  const botIdxs: number[] = [];
  for (let k = 0; k < P; k++) botIdxs.push(P + k);
  makeFace("f-pocket-floor", botIdxs);

  // Side walls
  for (let k = 0; k < P; k++) {
    const kn = (k + 1) % P;
    makeFace(
      `f-wall-${k}`,
      [k, kn, P + kn, P + k],
      opts.roundedEnds ? "pocket-wall" : undefined
    );
  }

  return {
    id: opts.id,
    kind: "brep",
    name: opts.name,
    camKind: opts.camKind,
    vertices,
    faces,
    isHole: opts.isHole,
    includeInCutlist: opts.includeInCutlist ?? false,
    materialId: opts.materialId,
    surfaceFinish: opts.surfaceFinish,
    componentDefId: opts.componentDefId,
    ...(opts.fastenerGroupId ? { fastenerGroupId: opts.fastenerGroupId } : {}),
  };
}

/**
 * Builds a true circular-arc Half-Moon (Halbmond) Lamello pocket B-Rep (`isHole: true`),
 * with a clean planar entry slot ("f-top") and curved circular crescent floor panels.
 */
function buildLamelloHalfMoonBRep(opts: {
  id: string;
  name: string;
  camKind: CadSolidBRep["camKind"];
  entryCenterWorld: CadVec3;
  dirIntoMaterialWorld: CadVec3;
  longAxisWorld: CadVec3;
  lengthMm: number;
  widthMm: number;
  depthMm: number;
  isHole: boolean;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
  fastenerGroupId?: string;
  instance?: CadComponentInstance;
  includeInCutlist?: boolean;
}): CadSolidBRep {
  const n = normalizeCadVec(opts.dirIntoMaterialWorld);
  let u = normalizeCadVec(opts.longAxisWorld);
  const dotUN = dotCadVec(u, n);
  u = normalizeCadVec({
    x: u.x - n.x * dotUN,
    y: u.y - n.y * dotUN,
    z: u.z - n.z * dotUN,
  });
  let v = normalizeCadVec(crossCadVec(n, u));
  if (dotCadVec(crossCadVec(u, v), n) < 0) {
    v = { x: -v.x, y: -v.y, z: -v.z };
  }

  const halfL = Math.max(8, opts.lengthMm * 0.5);
  const halfW = Math.max(1.0, opts.widthMm * 0.5);
  const depth = Math.max(2.0, opts.depthMm);
  const minTipDepth = 0.45;
  const effSag = Math.max(0.5, depth - minTipDepth);
  const bladeR = (halfL * halfL + effSag * effSag) / (2 * effSag);
  const steps = 12;

  const toLocal = (w: CadVec3): CadVec3 =>
    opts.instance
      ? compWorldToLocal(w, opts.instance.offset, opts.instance.axes)
      : w;

  const ptAt = (pu: number, pv: number, pn: number): CadVec3 =>
    toLocal({
      x: opts.entryCenterWorld.x + u.x * pu + v.x * pv + n.x * pn,
      y: opts.entryCenterWorld.y + u.y * pu + v.y * pv + n.y * pn,
      z: opts.entryCenterWorld.z + u.z * pu + v.z * pv + n.z * pn,
    });

  // Top 4 corners at pn = 0 (strictly planar slot mouth for clean cutout on host faces!)
  // Indices 0..3: (-halfL,-halfW), (+halfL,-halfW), (+halfL,+halfW), (-halfL,+halfW)
  const vertices: CadVec3[] = [
    ptAt(-halfL, -halfW, 0),
    ptAt(halfL, -halfW, 0),
    ptAt(halfL, halfW, 0),
    ptAt(-halfL, halfW, 0),
  ];

  // Bottom crescent curve vertices along -halfW (indices 4 .. 4+steps) and +halfW (indices 4+steps+1 .. 4+2*steps+1)
  const botLeftStart = 4;
  const botRightStart = 4 + (steps + 1);
  for (let side = 0; side < 2; side++) {
    const pv = side === 0 ? -halfW : halfW;
    for (let k = 0; k <= steps; k++) {
      const pu = -halfL + (2 * halfL * k) / steps;
      const rad = Math.max(0, bladeR * bladeR - pu * pu);
      const pn = minTipDepth + Math.max(0, Math.sqrt(rad) - (bladeR - effSag));
      vertices.push(ptAt(pu, pv, pn));
    }
  }

  const isMirrored = opts.instance ? isComponentAxesMirrored(opts.instance.axes) : false;
  const faces: CadSolidBRep["faces"] = [];
  const makeFace = (id: string, idxs: number[], groupId?: string) => {
    const ordered = isMirrored ? [...idxs].reverse() : idxs;
    faces.push({
      id,
      vertexIndices: ordered,
      normal: computePolygonNormal(ordered.map((idx) => vertices[idx])),
      ...(groupId ? { surfaceGroupId: groupId } : {}),
    });
  };

  // Entry cap on host face ("f-top" so CadStudio3D cuts hole mouth & hides cap cleanly)
  makeFace("f-top", [3, 2, 1, 0]);

  // Left wall (v = -halfW): top edge [0, 1] down around curved bottom arc [botLeftStart+steps .. botLeftStart]
  const leftWallIdxs: number[] = [0, 1];
  for (let k = steps; k >= 0; k--) leftWallIdxs.push(botLeftStart + k);
  makeFace("f-wall-left", leftWallIdxs);

  // Right wall (v = +halfW): top edge [2, 3] down around curved bottom arc [botRightStart .. botRightStart+steps]
  const rightWallIdxs: number[] = [2, 3];
  for (let k = 0; k <= steps; k++) rightWallIdxs.push(botRightStart + k);
  makeFace("f-wall-right", rightWallIdxs);

  // Short end cheeks at u = -halfL and u = +halfL
  makeFace("f-end-0", [0, botLeftStart, botRightStart, 3]);
  makeFace("f-end-1", [1, 2, botRightStart + steps, botLeftStart + steps]);

  // Curved circular-arc crescent floor facets (NOT named "f-bot" so interior renders visibly!)
  for (let k = 0; k < steps; k++) {
    makeFace(
      `f-pocket-floor-${k}`,
      [botLeftStart + k, botLeftStart + k + 1, botRightStart + k + 1, botRightStart + k],
      "pocket-wall"
    );
  }

  return {
    id: opts.id,
    kind: "brep",
    name: opts.name,
    camKind: opts.camKind,
    vertices,
    faces,
    isHole: opts.isHole,
    includeInCutlist: opts.includeInCutlist ?? false,
    materialId: opts.materialId,
    surfaceFinish: opts.surfaceFinish,
    componentDefId: opts.componentDefId,
    ...(opts.fastenerGroupId ? { fastenerGroupId: opts.fastenerGroupId } : {}),
  };
}

/**
 * Builds a realistic pressed-beech oval lens-shaped Lamello biscuit visual (`isHole: false`)
 * spanning across the joint seam into both half-moon pockets.
 */
function buildLamelloBiscuitBRep(opts: {
  id: string;
  name: string;
  seamCenterWorld: CadVec3;
  normalDirWorld: CadVec3;
  longAxisWorld: CadVec3;
  lengthMm: number;
  thicknessMm: number;
  depthLeftMm: number;
  depthRightMm: number;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
  fastenerGroupId?: string;
}): CadSolidBRep {
  const n = normalizeCadVec(opts.normalDirWorld);
  let u = normalizeCadVec(opts.longAxisWorld);
  const dotUN = dotCadVec(u, n);
  u = normalizeCadVec({
    x: u.x - n.x * dotUN,
    y: u.y - n.y * dotUN,
    z: u.z - n.z * dotUN,
  });
  let v = normalizeCadVec(crossCadVec(n, u));
  if (dotCadVec(crossCadVec(u, v), n) < 0) {
    v = { x: -v.x, y: -v.y, z: -v.z };
  }

  const halfL = Math.max(7, opts.lengthMm * 0.5);
  const halfW = Math.max(0.8, opts.thicknessMm * 0.5);
  const dL = Math.max(2, opts.depthLeftMm);
  const dR = Math.max(2, opts.depthRightMm);
  const centerN = (dR - dL) * 0.5;
  const halfSpanN = (dL + dR) * 0.5;
  const steps = 16;

  const ptAt = (pu: number, pv: number, pn: number): CadVec3 => ({
    x: opts.seamCenterWorld.x + u.x * pu + v.x * pv + n.x * pn,
    y: opts.seamCenterWorld.y + u.y * pu + v.y * pv + n.y * pn,
    z: opts.seamCenterWorld.z + u.z * pu + v.z * pv + n.z * pn,
  });

  const vertices: CadVec3[] = [];
  for (let side = 0; side < 2; side++) {
    const pv = side === 0 ? -halfW : halfW;
    for (let k = 0; k < steps; k++) {
      const ang = (k / steps) * Math.PI * 2;
      vertices.push(ptAt(Math.cos(ang) * halfL, pv, centerN + Math.sin(ang) * halfSpanN));
    }
  }

  const faces: CadSolidBRep["faces"] = [];
  const makeFace = (id: string, idxs: number[]) => {
    faces.push({
      id,
      vertexIndices: idxs,
      normal: computePolygonNormal(idxs.map((idx) => vertices[idx])),
    });
  };
  makeFace(
    "f-side-l",
    Array.from({ length: steps }, (_, k) => steps - 1 - k)
  );
  makeFace(
    "f-side-r",
    Array.from({ length: steps }, (_, k) => steps + k)
  );
  for (let k = 0; k < steps; k++) {
    const kn = (k + 1) % steps;
    makeFace(`f-rim-${k}`, [k, kn, steps + kn, steps + k]);
  }

  return {
    id: opts.id,
    kind: "brep",
    name: opts.name,
    camKind: "kontur",
    vertices,
    faces,
    isHole: false,
    includeInCutlist: false,
    materialId: opts.materialId,
    surfaceFinish: opts.surfaceFinish,
    componentDefId: opts.componentDefId,
    ...(opts.fastenerGroupId ? { fastenerGroupId: opts.fastenerGroupId } : {}),
  };
}

function buildDovetailTrapPocketBRep(opts: {
  id: string;
  name: string;
  camKind: CadSolidBRep["camKind"];
  originCenterWorld: CadVec3;
  normalDirWorld: CadVec3;
  toothAxisWorld: CadVec3;
  toothWidthOuterMm: number;
  toothWidthInnerMm: number;
  spanPerpMm: number;
  depthMm: number;
  isHole: boolean;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
  fastenerGroupId?: string;
  instance?: CadComponentInstance;
  includeInCutlist?: boolean;
}): CadSolidBRep {
  const n = normalizeCadVec(opts.normalDirWorld);
  let u = normalizeCadVec(opts.toothAxisWorld);
  const dotUN = dotCadVec(u, n);
  u = normalizeCadVec({
    x: u.x - n.x * dotUN,
    y: u.y - n.y * dotUN,
    z: u.z - n.z * dotUN,
  });
  let v = normalizeCadVec(crossCadVec(n, u));
  if (dotCadVec(crossCadVec(u, v), n) < 0) {
    v = { x: -v.x, y: -v.y, z: -v.z };
  }

  const hwOuter = Math.max(1.5, opts.toothWidthOuterMm * 0.5);
  const hwInner = Math.max(1.5, opts.toothWidthInnerMm * 0.5);
  const hv = Math.max(2, opts.spanPerpMm * 0.5);
  const d = Math.max(1.5, opts.depthMm);

  const toLocal = (w: CadVec3): CadVec3 =>
    opts.instance
      ? compWorldToLocal(w, opts.instance.offset, opts.instance.axes)
      : w;

  const mkPt = (cu: number, cv: number, cn: number): CadVec3 =>
    toLocal({
      x: opts.originCenterWorld.x + u.x * cu + v.x * cv + n.x * cn,
      y: opts.originCenterWorld.y + u.y * cu + v.y * cv + n.y * cn,
      z: opts.originCenterWorld.z + u.z * cu + v.z * cv + n.z * cn,
    });

  // 0..3 at outer entry face (cn = 0), 4..7 at inner floor (cn = d)
  const vertices: CadVec3[] = [
    mkPt(-hwOuter, -hv, 0),
    mkPt(hwOuter, -hv, 0),
    mkPt(hwOuter, hv, 0),
    mkPt(-hwOuter, hv, 0),
    mkPt(-hwInner, -hv, d),
    mkPt(hwInner, -hv, d),
    mkPt(hwInner, hv, d),
    mkPt(-hwInner, hv, d),
  ];

  const isMirrored = opts.instance ? isComponentAxesMirrored(opts.instance.axes) : false;
  const faces: CadSolidBRep["faces"] = [];
  const makeFace = (id: string, idxs: number[]) => {
    const ordered = isMirrored ? [...idxs].reverse() : idxs;
    faces.push({
      id,
      vertexIndices: ordered,
      normal: computePolygonNormal(ordered.map((idx) => vertices[idx])),
    });
  };

  makeFace("f-top", [3, 2, 1, 0]);
  makeFace("f-pocket-floor", [4, 5, 6, 7]);
  makeFace("f-front", [0, 1, 5, 4]);
  makeFace("f-right", [1, 2, 6, 5]);
  makeFace("f-back", [2, 3, 7, 6]);
  makeFace("f-left", [3, 0, 4, 7]);

  return {
    id: opts.id,
    kind: "brep",
    name: opts.name,
    camKind: opts.camKind,
    vertices,
    faces,
    isHole: opts.isHole,
    includeInCutlist: opts.includeInCutlist ?? false,
    materialId: opts.materialId,
    surfaceFinish: opts.surfaceFinish,
    componentDefId: opts.componentDefId,
    ...(opts.fastenerGroupId ? { fastenerGroupId: opts.fastenerGroupId } : {}),
  };
}

function buildHexNutBRep(opts: {
  id: string;
  name: string;
  baseCenterWorld: CadVec3;
  extrudeDirWorld: CadVec3;
  wrenchFlatsMm: number;
  heightMm: number;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
  fastenerGroupId?: string;
  instance?: CadComponentInstance;
}): CadSolidBRep {
  const { n: dir, u, v } = cadOrthonormalBasis(opts.extrudeDirWorld);
  const circumRadius = Math.max(2, opts.wrenchFlatsMm / Math.sqrt(3));
  const h = Math.max(1.5, opts.heightMm);
  const toLocal = (w: CadVec3): CadVec3 =>
    opts.instance
      ? compWorldToLocal(w, opts.instance.offset, opts.instance.axes)
      : w;

  const vertices: CadVec3[] = [];
  for (let layer = 0; layer < 2; layer++) {
    const zOff = layer * h;
    for (let k = 0; k < 6; k++) {
      const ang = (k / 6) * Math.PI * 2 + Math.PI / 6;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      vertices.push(
        toLocal({
          x: opts.baseCenterWorld.x + dir.x * zOff + (u.x * ca + v.x * sa) * circumRadius,
          y: opts.baseCenterWorld.y + dir.y * zOff + (u.y * ca + v.y * sa) * circumRadius,
          z: opts.baseCenterWorld.z + dir.z * zOff + (u.z * ca + v.z * sa) * circumRadius,
        })
      );
    }
  }

  const isMirrored = opts.instance ? isComponentAxesMirrored(opts.instance.axes) : false;
  const faces: CadSolidBRep["faces"] = [];
  const makeFace = (id: string, idxs: number[]) => {
    const ordered = isMirrored ? [...idxs].reverse() : idxs;
    faces.push({
      id,
      vertexIndices: ordered,
      normal: computePolygonNormal(ordered.map((idx) => vertices[idx])),
    });
  };

  makeFace("f-bot", [5, 4, 3, 2, 1, 0]);
  makeFace("f-top", [6, 7, 8, 9, 10, 11]);
  for (let k = 0; k < 6; k++) {
    const kn = (k + 1) % 6;
    makeFace(`f-hex-${k}`, [k, kn, 6 + kn, 6 + k]);
  }

  return {
    id: opts.id,
    kind: "brep",
    name: opts.name,
    camKind: "kontur",
    vertices,
    faces,
    isHole: false,
    includeInCutlist: false,
    materialId: opts.materialId,
    surfaceFinish: opts.surfaceFinish,
    componentDefId: opts.componentDefId,
    ...(opts.fastenerGroupId ? { fastenerGroupId: opts.fastenerGroupId } : {}),
  };
}

function makeLocalCylinder(opts: {
  id: string;
  name: string;
  camKind: CadSolidCylinder["camKind"];
  centerWorld: CadVec3;
  normalWorld: CadVec3;
  radiusMm: number;
  heightMm: number;
  isHole: boolean;
  isThrough: boolean;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  componentDefId?: string;
  fastenerGroupId?: string;
  instance?: CadComponentInstance;
  includeInCutlist?: boolean;
}): CadSolidCylinder {
  const nW = normalizeCadVec(opts.normalWorld);
  const center = opts.instance
    ? compWorldToLocal(opts.centerWorld, opts.instance.offset, opts.instance.axes)
    : opts.centerWorld;
  const normal = opts.instance
    ? normalizeCadVec(compDirToLocal(nW, opts.instance.axes))
    : nW;
  return {
    id: opts.id,
    kind: "cylinder",
    name: opts.name,
    camKind: opts.camKind,
    center,
    normal,
    radiusMm: Math.max(0.4, opts.radiusMm),
    heightMm: Math.max(0.5, opts.heightMm),
    isHole: opts.isHole,
    isThrough: opts.isThrough,
    includeInCutlist: opts.includeInCutlist ?? false,
    materialId: opts.materialId,
    surfaceFinish: opts.surfaceFinish,
    componentDefId: opts.componentDefId,
    ...(opts.fastenerGroupId ? { fastenerGroupId: opts.fastenerGroupId } : {}),
  };
}

export interface ApplyConnectionsOptions {
  connectorType: CadConnectorType;
  presetId: string;
  countPerConnection: number;
  includeHardwareVisuals: boolean;
  makeSharedUnique?: boolean;
  fastenerMaterial?: CadFastenerMaterial;
  chainThreadedRods?: boolean;
  endMarginMm?: number;
  minifixBoltOffsetMm?: number;
}

export interface ApplyConnectionsResult {
  nextDoc: CadProjectDoc;
  appliedConnections: number;
  createdHoleCount: number;
  createdHardwareCount: number;
  warnings: string[];
}

function resolveOrCreateHardwareDef(
  doc: CadProjectDoc
): { doc: CadProjectDoc; defId: string } {
  const existing = doc.componentDefs.find(
    (d) => d.id === "comp-verbinder-beschlaege"
  );
  if (existing) {
    return { doc, defId: existing.id };
  }
  const def: CadComponentDef = {
    id: "comp-verbinder-beschlaege",
    definitionName: "Verbinder & Beschläge",
    description: "Automatisch erzeugte Schrauben, Dübel und Beschläge",
    isGroup: true,
    includeInCutlist: false,
    materialId: "edelstahl",
    surfaceFinish: "gehobelt_4s",
    grainAxis: "auto",
    oversizeLengthMm: 0,
    oversizeWidthMm: 0,
    oversizeThicknessMm: 0,
  };
  const inst: CadComponentInstance = {
    id: `inst-verbinder-${Date.now()}`,
    definitionId: def.id,
    instanceName: "Verbinder & Beschläge",
    offset: { x: 0, y: 0, z: 0 },
  };
  return {
    doc: {
      ...doc,
      componentDefs: [...doc.componentDefs, def],
      componentInstances: [...doc.componentInstances, inst],
    },
    defId: def.id,
  };
}

/**
 * Generates exact CNC holes, 90° countersinks, pockets, and optional visible fasteners
 * for all enabled connections and writes them cleanly into each part's local coordinate frame.
 */
export function applyConnectionsToDocument(
  rawDoc: CadProjectDoc,
  connections: DetectedPartConnection[],
  options: ApplyConnectionsOptions
): ApplyConnectionsResult {
  const rawEnabled = connections.filter((c) => c.enabled);
  const filteredRaw =
    options.connectorType === "gewindestange"
      ? rawEnabled
      : rawEnabled.filter((c) => c.contactKind !== "spaced");
  const activeConns =
    options.connectorType === "gewindestange" && options.chainThreadedRods !== false
      ? buildThreadedRodStackConnections(filteredRaw)
      : filteredRaw;
  const skippedSpacedCount = rawEnabled.length - filteredRaw.length;
  const matInfo = resolveFastenerMaterialInfo(options.fastenerMaterial);

  const preset =
    CONNECTOR_PRESETS.find((p) => p.id === options.presetId) ??
    CONNECTOR_PRESETS.find((p) => p.type === options.connectorType) ??
    CONNECTOR_PRESETS[0];

  if (activeConns.length === 0) {
    return {
      nextDoc: rawDoc,
      appliedConnections: 0,
      createdHoleCount: 0,
      createdHardwareCount: 0,
      warnings: [
        skippedSpacedCount > 0
          ? "Teile mit Abstand (ohne Berührung) können nur mit einer Gewindestange verbunden werden."
          : "Keine aktiven Verbindungsstellen ausgewählt.",
      ],
    };
  }

  let curDoc: CadProjectDoc = {
    ...rawDoc,
    solids: [...rawDoc.solids],
    componentDefs: [...rawDoc.componentDefs],
    componentInstances: [...rawDoc.componentInstances],
  };

  // Ensure any connected instance that shares a definition with other instances becomes unique
  // (or mirrored instances bake into right-handed local geometry) so holes never leak onto unrelated copies.
  if (options.makeSharedUnique !== false) {
    const involvedInstIds = new Set<string>();
    for (const c of activeConns) {
      if (c.partA.kind === "instance") involvedInstIds.add(c.partA.id);
      if (c.partB.kind === "instance") involvedInstIds.add(c.partB.id);
      for (const sp of c.stackChain?.orderedParts ?? []) {
        if (sp.target.kind === "instance") involvedInstIds.add(sp.target.id);
      }
    }
    for (const instId of involvedInstIds) {
      const inst = curDoc.componentInstances.find((i) => i.id === instId);
      if (!inst) continue;
      const sameDefCount = curDoc.componentInstances.filter(
        (i) => i.definitionId === inst.definitionId
      ).length;
      if (sameDefCount > 1 || isComponentAxesMirrored(inst.axes)) {
        curDoc = makeComponentInstancesUnique(curDoc, [instId]).doc;
      }
    }
  }

  let hardwareDefId: string | undefined;
  if (options.includeHardwareVisuals) {
    const hwRes = resolveOrCreateHardwareDef(curDoc);
    curDoc = hwRes.doc;
    hardwareDefId = hwRes.defId;
  }

  const resolvePartContext = (
    ref: JoinTargetRef
  ): {
    targetRef: JoinTargetRef;
    componentDefId?: string;
    instance?: CadComponentInstance;
    materialId: CadMaterialId;
    surfaceFinish: CadSurfaceFinish;
  } => {
    if (ref.kind === "instance") {
      const inst = curDoc.componentInstances.find((i) => i.id === ref.id);
      const def = inst
        ? curDoc.componentDefs.find((d) => d.id === inst.definitionId)
        : undefined;
      return {
        targetRef: ref,
        componentDefId: def?.id,
        instance: inst,
        materialId: def?.materialId ?? "buche",
        surfaceFinish: def?.surfaceFinish ?? "gehobelt_4s",
      };
    }
    const sol = curDoc.solids.find((s) => s.id === ref.id);
    return {
      targetRef: ref,
      componentDefId: sol?.componentDefId,
      instance: undefined,
      materialId: sol?.materialId ?? "buche",
      surfaceFinish: sol?.surfaceFinish ?? "gehobelt_4s",
    };
  };

  const addedSolids: CadSolid[] = [];
  const addedHardwareBom: CadHardwareBomItem[] = [];
  const warnings: string[] = [];
  let createdHoleCount = 0;
  let createdHardwareCount = 0;
  const stamp = Date.now();
  let seq = 0;

  interface HardwareProvenance {
    linkedDefIds: string[];
    linkedInstanceIds: string[];
    linkedSolidIds: string[];
    linkedHoleIds: string[];
    linkedVisualIds: string[];
  }

  const buildProvenance = (
    ctxs: Array<ReturnType<typeof resolvePartContext>>,
    holeIds: string[],
    visualIds: string[]
  ): HardwareProvenance => {
    const defSet = new Set<string>();
    const instSet = new Set<string>();
    const solidSet = new Set<string>();
    for (const ctx of ctxs) {
      if (ctx.componentDefId) defSet.add(ctx.componentDefId);
      if (ctx.instance) instSet.add(ctx.instance.id);
      if (ctx.targetRef.kind === "solid") solidSet.add(ctx.targetRef.id);
    }
    return {
      linkedDefIds: Array.from(defSet),
      linkedInstanceIds: Array.from(instSet),
      linkedSolidIds: Array.from(solidSet),
      linkedHoleIds: Array.from(new Set(holeIds)),
      linkedVisualIds: Array.from(new Set(visualIds)),
    };
  };

  const pushHardwareBom = (
    category: CadHardwareBomItem["category"],
    name: string,
    spec: string,
    quantity: number,
    prov: HardwareProvenance,
    provKey: string,
    grade?: CadFastenerMaterial
  ) => {
    if (quantity <= 0) return;
    const key = `${category}__${name}__${spec}__${provKey}`;
    const existing = addedHardwareBom.find(
      (x) => `${x.category}__${x.name}__${x.spec}__${(x as { _provKey?: string })._provKey ?? ""}` === key
    );
    if (existing) {
      existing.quantity += quantity;
      if (prov.linkedDefIds.length > 0) {
        existing.linkedDefIds = Array.from(new Set([...(existing.linkedDefIds ?? []), ...prov.linkedDefIds]));
      }
      if (prov.linkedInstanceIds.length > 0) {
        existing.linkedInstanceIds = Array.from(new Set([...(existing.linkedInstanceIds ?? []), ...prov.linkedInstanceIds]));
      }
      if (prov.linkedSolidIds.length > 0) {
        existing.linkedSolidIds = Array.from(new Set([...(existing.linkedSolidIds ?? []), ...prov.linkedSolidIds]));
      }
      existing.linkedHoleIds = Array.from(new Set([...(existing.linkedHoleIds ?? []), ...prov.linkedHoleIds]));
      existing.linkedVisualIds = Array.from(new Set([...(existing.linkedVisualIds ?? []), ...prov.linkedVisualIds]));
    } else {
      const item: CadHardwareBomItem & { _provKey?: string } = {
        id: `hwbom-${stamp}-${addedHardwareBom.length + 1}`,
        category,
        name,
        spec,
        quantity,
        ...(grade ? { materialGrade: grade } : {}),
        ...(prov.linkedDefIds.length > 0 ? { linkedDefIds: prov.linkedDefIds } : {}),
        ...(prov.linkedInstanceIds.length > 0 ? { linkedInstanceIds: prov.linkedInstanceIds } : {}),
        ...(prov.linkedSolidIds.length > 0 ? { linkedSolidIds: prov.linkedSolidIds } : {}),
        ...(prov.linkedHoleIds.length > 0 ? { linkedHoleIds: prov.linkedHoleIds } : {}),
        ...(prov.linkedVisualIds.length > 0 ? { linkedVisualIds: prov.linkedVisualIds } : {}),
      };
      Object.defineProperty(item, "_provKey", { value: provKey, enumerable: false });
      addedHardwareBom.push(item);
    }
  };

  for (const conn of activeConns) {
    const useAAsHead = conn.reversed
      ? conn.defaultHeadSide !== "A"
      : conn.defaultHeadSide === "A";
    const headRef = useAAsHead ? conn.partA : conn.partB;
    const targetRef = useAAsHead ? conn.partB : conn.partA;
    const headCtx = resolvePartContext(headRef);
    const targetCtx = resolvePartContext(targetRef);

    const findSolidEntry = (ref: JoinTargetRef): WorldSolidEntry | undefined => {
      const candidates = collectWorldEntriesForTargets(curDoc, [ref]);
      return candidates[0];
    };
    const headEntry = findSolidEntry(headRef);
    const targetEntry = findSolidEntry(targetRef);

    // Handle arbitrary angled / mitered planar joints (Gehrungsflächen) cleanly perpendicular to the miter plane!
    if (
      conn.isMiter &&
      conn.planeNormal &&
      conn.planePoint &&
      conn.seamLongDir &&
      conn.seamShortDir &&
      conn.longRange &&
      conn.shortRange
    ) {
      if (options.connectorType !== "duebel" && options.connectorType !== "lamello") {
        warnings.push(
          `Gehrungsfuge (${conn.labelA} ↔ ${conn.labelB}): Für verdeckte Gehrungen bitte Holzdübel oder Lamello (Halbmond) verwenden.`
        );
        continue;
      }

      const dirWorld = useAAsHead
        ? normalizeCadVec(conn.planeNormal)
        : normalizeCadVec({
            x: -conn.planeNormal.x,
            y: -conn.planeNormal.y,
            z: -conn.planeNormal.z,
          });
      const dirIntoHead = { x: -dirWorld.x, y: -dirWorld.y, z: -dirWorld.z };
      const longVec = normalizeCadVec(conn.seamLongDir);
      const shortVec = normalizeCadVec(conn.seamShortDir);
      const basePtHead = useAAsHead ? conn.planePoint : conn.planePointB ?? conn.planePoint;
      const basePtTarget = useAAsHead ? conn.planePointB ?? conn.planePoint : conn.planePoint;
      const planeAnchor = conn.planePoint;

      const longMin = conn.longRange[0];
      const longMax = conn.longRange[1];
      const longSpan = Math.max(1, longMax - longMin);
      const shortMin = conn.shortRange[0];
      const shortMax = conn.shortRange[1];
      const shortSpan = Math.max(1, shortMax - shortMin);

      const ptOnPlane = (origin: CadVec3, u: number, s: number): CadVec3 => {
        const rel = subCadVec(origin, planeAnchor);
        const dn = dotCadVec(rel, conn.planeNormal!);
        return {
          x: planeAnchor.x + conn.planeNormal!.x * dn + longVec.x * u + shortVec.x * s,
          y: planeAnchor.y + conn.planeNormal!.y * dn + longVec.y * u + shortVec.y * s,
          z: planeAnchor.z + conn.planeNormal!.z * dn + longVec.z * u + shortVec.z * s,
        };
      };

      const count = Math.max(1, Math.min(10, Math.round(options.countPerConnection || 1)));
      const WALL_MARGIN = 3.5;

      if (options.connectorType === "duebel") {
        const dDia = preset.diameterMm;
        const dLen = preset.lengthMm;
        const desiredHalfDepth = dLen * 0.5 + 1;
        const edgeClearLong = Math.max(12, dDia * 1.5);
        const safeUsableLong = Math.max(0, longSpan - 2 * edgeClearLong);
        const effCount =
          safeUsableLong < dDia * 1.5
            ? 1
            : Math.min(count, Math.max(1, Math.floor(safeUsableLong / (dDia + 10)) + 1));
        const posLong =
          effCount === 1
            ? [(longMin + longMax) * 0.5]
            : Array.from({ length: effCount }, (_, k) =>
                longMin + edgeClearLong + (safeUsableLong * k) / (effCount - 1)
              );

        const shortMargin = dDia * 0.5 + 3.0;
        const sLow = shortMin + shortMargin;
        const sHigh = shortMax - shortMargin;
        if (sLow > sHigh) {
          warnings.push(
            `Gehrung ${conn.labelA} ↔ ${conn.labelB}: Gehrungsbreite (${shortSpan.toFixed(0)} mm) zu schmal für verdeckten Dübel Ø${dDia.toFixed(0)}.`
          );
          continue;
        }

        const evalSafetyAtS = (uPos: number, sCand: number) => {
          const checkOffsets = [0, -dDia * 0.45, dDia * 0.45];
          let minA = Infinity;
          let minB = Infinity;
          for (const ds of checkOffsets) {
            const dA = headEntry
              ? measureSolidDepthAlongRay(headEntry.solid, headEntry.instance, ptOnPlane(basePtHead, uPos, sCand + ds), dirIntoHead)
              : conn.thicknessAMm;
            const dB = targetEntry
              ? measureSolidDepthAlongRay(targetEntry.solid, targetEntry.instance, ptOnPlane(basePtTarget, uPos, sCand + ds), dirWorld)
              : conn.thicknessBMm;
            if (dA < minA) minA = dA;
            if (dB < minB) minB = dB;
          }
          return { minA, minB, bottleNeck: Math.min(minA, minB) };
        };

        let clampedDepthWarned = false;
        for (let idx = 0; idx < posLong.length; idx++) {
          const uPos = posLong[idx];
          let bestS = (sLow + sHigh) * 0.5;
          let bestEval = evalSafetyAtS(uPos, bestS);
          for (let step = 0; step <= 12; step++) {
            const sc = sLow + ((sHigh - sLow) * step) / 12;
            const ev = evalSafetyAtS(uPos, sc);
            if (ev.bottleNeck > bestEval.bottleNeck + 0.25) {
              bestEval = ev;
              bestS = sc;
            }
          }
          const depthHead = Math.min(desiredHalfDepth, Math.max(4, bestEval.minA - WALL_MARGIN));
          const depthTarget = Math.min(desiredHalfDepth, Math.max(4, bestEval.minB - WALL_MARGIN));
          if (bestEval.minA - WALL_MARGIN < 4.5 || bestEval.minB - WALL_MARGIN < 4.5) {
            warnings.push(
              `Gehrung ${conn.labelA} ↔ ${conn.labelB}: Gehrung zu dünn für verdeckten Dübel Ø${dDia.toFixed(0)} (Restwandstärke < 3,5 mm)!`
            );
            continue;
          }
          if (!clampedDepthWarned && (depthHead < desiredHalfDepth - 1 || depthTarget < desiredHalfDepth - 1)) {
            clampedDepthWarned = true;
            warnings.push(
              `Gehrungs-Randabstandschutz (${conn.labelA} ↔ ${conn.labelB}): Dübeltiefe auf ${Math.min(depthHead, depthTarget).toFixed(1)} mm begrenzt, damit Außenfläche unverletzt bleibt.`
            );
          }

          seq += 1;
          const fgId = `fg-${stamp}-${seq}`;
          const dwAEntry = ptOnPlane(basePtHead, uPos, bestS);
          const dwAFloor = addCadVec(dwAEntry, {
            x: dirIntoHead.x * depthHead,
            y: dirIntoHead.y * depthHead,
            z: dirIntoHead.z * depthHead,
          });
          const dwBEntry = ptOnPlane(basePtTarget, uPos, bestS);
          const dwBFloor = addCadVec(dwBEntry, {
            x: dirWorld.x * depthTarget,
            y: dirWorld.y * depthTarget,
            z: dirWorld.z * depthTarget,
          });
          const dwAId = `hole-dwa-${stamp}-${seq}`;
          const dwBId = `hole-dwb-${stamp}-${seq}`;
          const visualIds: string[] = [];

          addedSolids.push(
            makeLocalCylinder({
              id: dwAId,
              name: `Gehrungs-Dübel Ø${dDia.toFixed(0)} × ${depthHead.toFixed(1)} mm`,
              camKind: "sackloch",
              centerWorld: dwAFloor,
              normalWorld: dirWorld,
              radiusMm: dDia * 0.5,
              heightMm: depthHead,
              isHole: true,
              isThrough: false,
              materialId: headCtx.materialId,
              surfaceFinish: headCtx.surfaceFinish,
              componentDefId: headCtx.componentDefId,
              fastenerGroupId: fgId,
              instance: headCtx.instance,
            }),
            makeLocalCylinder({
              id: dwBId,
              name: `Gehrungs-Dübel Ø${dDia.toFixed(0)} × ${depthTarget.toFixed(1)} mm`,
              camKind: "sackloch",
              centerWorld: dwBFloor,
              normalWorld: dirIntoHead,
              radiusMm: dDia * 0.5,
              heightMm: depthTarget,
              isHole: true,
              isThrough: false,
              materialId: targetCtx.materialId,
              surfaceFinish: targetCtx.surfaceFinish,
              componentDefId: targetCtx.componentDefId,
              fastenerGroupId: fgId,
              instance: targetCtx.instance,
            })
          );
          createdHoleCount += 2;

          if (options.includeHardwareVisuals && hardwareDefId) {
            const dowelStart = addCadVec(dwAEntry, {
              x: dirIntoHead.x * Math.max(2, depthHead - 0.8),
              y: dirIntoHead.y * Math.max(2, depthHead - 0.8),
              z: dirIntoHead.z * Math.max(2, depthHead - 0.8),
            });
            const vId = `hw-dowel-${stamp}-${seq}`;
            visualIds.push(vId);
            addedSolids.push(
              makeLocalCylinder({
                id: vId,
                name: `Holzdübel Ø${dDia.toFixed(0)} × ${Math.min(dLen, Math.round(depthHead + depthTarget - 1.5))}`,
                camKind: "kontur",
                centerWorld: dowelStart,
                normalWorld: dirWorld,
                radiusMm: dDia * 0.48,
                heightMm: Math.max(4, Math.min(dLen, depthHead + depthTarget - 1.5)),
                isHole: false,
                isThrough: false,
                includeInCutlist: false,
                materialId: "buche",
                surfaceFinish: "gehobelt_4s",
                componentDefId: hardwareDefId,
                fastenerGroupId: fgId,
              })
            );
            createdHardwareCount += 1;
          }
          pushHardwareBom(
            "duebel",
            `Holzdübel Ø${dDia.toFixed(0)} × ${dLen.toFixed(0)} mm`,
            `Buche geriffelt · Gehrung rechtwinklig`,
            1,
            buildProvenance([headCtx, targetCtx], [dwAId, dwBId], visualIds),
            conn.id
          );
        }
      } else {
        // Half-moon Lamello milling perpendicular to the miter face!
        const endClearLong = Math.max(12, Math.min(20, longSpan * 0.08));
        const maxSlotForEnds = Math.max(20, longSpan - 2 * Math.max(8, endClearLong));
        const rawSlotL = preset.slotLengthMm ?? 56;
        const slotL = Math.min(rawSlotL, maxSlotForEnds);
        const slotT = Math.min(preset.slotThicknessMm ?? 4, Math.max(2.5, shortSpan - 7));
        const desiredDepth = preset.slotDepthHalfMm ?? 12.5;
        if (slotL < 22 || shortSpan < slotT + 6.5) {
          warnings.push(
            `Gehrung ${conn.labelA} ↔ ${conn.labelB}: Fuge (${longSpan.toFixed(0)} × ${shortSpan.toFixed(0)} mm) zu klein für verdeckte Halbmond-Lamellofräsung.`
          );
          continue;
        }
        if (slotL < rawSlotL - 2) {
          warnings.push(
            `Gehrung ${conn.labelA} ↔ ${conn.labelB}: Lamello-Länge für Randabstand >= ${endClearLong.toFixed(0)} mm auf ${slotL.toFixed(0)} mm angepasst.`
          );
        }

        const safeMinU = longMin + endClearLong + slotL * 0.5;
        const safeMaxU = longMax - endClearLong - slotL * 0.5;
        const usableSpan = Math.max(0, safeMaxU - safeMinU);
        const effCount =
          usableSpan < slotL + 10
            ? 1
            : Math.min(count, Math.max(1, Math.floor(usableSpan / (slotL + 12)) + 1));
        const posLong =
          effCount === 1
            ? [(longMin + longMax) * 0.5]
            : Array.from({ length: effCount }, (_, k) =>
                safeMinU + (usableSpan * k) / (effCount - 1)
              );

        const sMargin = slotT * 0.5 + 3.2;
        const sLow = shortMin + sMargin;
        const sHigh = shortMax - sMargin;

        const evalLamSafetyAtS = (uPos: number, sCand: number) => {
          const checkOffsets = [0, -slotT * 0.5, slotT * 0.5];
          const uSamples = [uPos, uPos - slotL * 0.25, uPos + slotL * 0.25];
          let minA = Infinity;
          let minB = Infinity;
          for (const uc of uSamples) {
            for (const ds of checkOffsets) {
              const dA = headEntry
                ? measureSolidDepthAlongRay(headEntry.solid, headEntry.instance, ptOnPlane(basePtHead, uc, sCand + ds), dirIntoHead)
                : conn.thicknessAMm;
              const dB = targetEntry
                ? measureSolidDepthAlongRay(targetEntry.solid, targetEntry.instance, ptOnPlane(basePtTarget, uc, sCand + ds), dirWorld)
                : conn.thicknessBMm;
              if (dA < minA) minA = dA;
              if (dB < minB) minB = dB;
            }
          }
          return { minA, minB, bottleNeck: Math.min(minA, minB) };
        };

        let clampedDepthWarned = false;
        for (let idx = 0; idx < posLong.length; idx++) {
          const uPos = posLong[idx];
          let bestS = (sLow + sHigh) * 0.5;
          let bestEval = evalLamSafetyAtS(uPos, bestS);
          for (let step = 0; step <= 14; step++) {
            const sc = sLow + ((sHigh - sLow) * step) / 14;
            const ev = evalLamSafetyAtS(uPos, sc);
            if (ev.bottleNeck > bestEval.bottleNeck + 0.2) {
              bestEval = ev;
              bestS = sc;
            }
          }
          const depthA = Math.min(desiredDepth, Math.max(3.5, bestEval.minA - WALL_MARGIN));
          const depthB = Math.min(desiredDepth, Math.max(3.5, bestEval.minB - WALL_MARGIN));
          if (bestEval.minA - WALL_MARGIN < 4.5 || bestEval.minB - WALL_MARGIN < 4.5) {
            warnings.push(
              `Gehrung ${conn.labelA} ↔ ${conn.labelB}: Materialstärke zu gering für verdeckten Lamello (Außenwandabstand < 3,5 mm).`
            );
            continue;
          }
          if (!clampedDepthWarned && (depthA < desiredDepth - 0.8 || depthB < desiredDepth - 0.8)) {
            clampedDepthWarned = true;
            warnings.push(
              `Gehrungs-Randabstandschutz (${conn.labelA} ↔ ${conn.labelB}): Halbmond-Frästiefe auf ${Math.min(depthA, depthB).toFixed(1)} mm begrenzt (Restwandstärke >= 3,5 mm, Außenfläche bleibt verdeckt).`
            );
          }

          seq += 1;
          const fgId = `fg-${stamp}-${seq}`;
          const lamAId = `hole-lama-${stamp}-${seq}`;
          const lamBId = `hole-lamb-${stamp}-${seq}`;
          const visualIds: string[] = [];
          const entryHeadPt = ptOnPlane(basePtHead, uPos, bestS);
          const entryTargetPt = ptOnPlane(basePtTarget, uPos, bestS);

          addedSolids.push(
            buildLamelloHalfMoonBRep({
              id: lamAId,
              name: `Lamello-Halbmond ${slotL.toFixed(0)}×${slotT.toFixed(0)}×${depthA.toFixed(1)} mm`,
              camKind: "nut",
              entryCenterWorld: entryHeadPt,
              dirIntoMaterialWorld: dirIntoHead,
              longAxisWorld: longVec,
              lengthMm: slotL,
              widthMm: slotT,
              depthMm: depthA,
              isHole: true,
              materialId: headCtx.materialId,
              surfaceFinish: headCtx.surfaceFinish,
              componentDefId: headCtx.componentDefId,
              fastenerGroupId: fgId,
              instance: headCtx.instance,
            }),
            buildLamelloHalfMoonBRep({
              id: lamBId,
              name: `Lamello-Halbmond ${slotL.toFixed(0)}×${slotT.toFixed(0)}×${depthB.toFixed(1)} mm`,
              camKind: "nut",
              entryCenterWorld: entryTargetPt,
              dirIntoMaterialWorld: dirWorld,
              longAxisWorld: longVec,
              lengthMm: slotL,
              widthMm: slotT,
              depthMm: depthB,
              isHole: true,
              materialId: targetCtx.materialId,
              surfaceFinish: targetCtx.surfaceFinish,
              componentDefId: targetCtx.componentDefId,
              fastenerGroupId: fgId,
              instance: targetCtx.instance,
            })
          );
          createdHoleCount += 2;

          if (options.includeHardwareVisuals && hardwareDefId) {
            const vId = `hw-lam-${stamp}-${seq}`;
            visualIds.push(vId);
            const seamMidPt = {
              x: (entryHeadPt.x + entryTargetPt.x) * 0.5,
              y: (entryHeadPt.y + entryTargetPt.y) * 0.5,
              z: (entryHeadPt.z + entryTargetPt.z) * 0.5,
            };
            addedSolids.push(
              buildLamelloBiscuitBRep({
                id: vId,
                name: `Lamello Flachdübel (Halbmond)`,
                seamCenterWorld: seamMidPt,
                normalDirWorld: dirWorld,
                longAxisWorld: longVec,
                lengthMm: Math.max(12, slotL - 1),
                thicknessMm: Math.max(2, slotT - 0.2),
                depthLeftMm: Math.max(2.5, depthA - 0.6),
                depthRightMm: Math.max(2.5, depthB - 0.6),
                materialId: "buche",
                surfaceFinish: "gehobelt_4s",
                componentDefId: hardwareDefId,
                fastenerGroupId: fgId,
              })
            );
            createdHardwareCount += 1;
          }
          pushHardwareBom(
            "lamello",
            `Lamello ${preset.label}`,
            `Halbmond-Nut ${slotL.toFixed(0)}×${slotT.toFixed(0)} mm · Gehrung rechtwinklig`,
            1,
            buildProvenance([headCtx, targetCtx], [lamAId, lamBId], visualIds),
            conn.id
          );
        }
      }
      continue;
    }

    const nAxis = conn.normalAxis;
    const headRange = useAAsHead ? conn.rangeA : conn.rangeB;
    const targetRange = useAAsHead ? conn.rangeB : conn.rangeA;
    const headThick = Math.max(4, headRange[1] - headRange[0]);
    const targetThick = Math.max(4, targetRange[1] - targetRange[0]);

    const headMid = (headRange[0] + headRange[1]) * 0.5;
    const targetMid = (targetRange[0] + targetRange[1]) * 0.5;

    // Direction from head outer face INTO target piece
    const dirSign: 1 | -1 = targetMid >= headMid ? 1 : -1;
    const dirWorld = axisUnitVec(nAxis, dirSign);

    // Outer entry coordinate on head part, and interface plane between head and target
    const headOuterCoord = dirSign > 0 ? headRange[0] : headRange[1];
    const headInnerCoord = dirSign > 0 ? headRange[1] : headRange[0];
    const targetEntryCoord = dirSign > 0 ? targetRange[0] : targetRange[1];
    const interfaceCoord =
      conn.contactKind === "contact"
        ? (headInnerCoord + targetEntryCoord) * 0.5
        : dirSign > 0
        ? Math.max(headRange[0] + 1, targetRange[0])
        : Math.min(headRange[1] - 1, targetRange[1]);

    // Determine seam U (longer) and V (shorter) axes in the contact rectangle
    const [k1, k2] = otherAxes(nAxis);
    const span1 = axisVal(conn.zoneMax, k1) - axisVal(conn.zoneMin, k1);
    const span2 = axisVal(conn.zoneMax, k2) - axisVal(conn.zoneMin, k2);
    const longAxis: AxisKey = span1 >= span2 ? k1 : k2;
    const shortAxis: AxisKey = span1 >= span2 ? k2 : k1;
    const longSpan = Math.max(span1, span2);
    const shortSpan = Math.min(span1, span2);
    const longMin = axisVal(conn.zoneMin, longAxis);
    const longMax = axisVal(conn.zoneMax, longAxis);
    const shortMid =
      (axisVal(conn.zoneMin, shortAxis) + axisVal(conn.zoneMax, shortAxis)) * 0.5;

    const count = Math.max(1, Math.min(10, Math.round(options.countPerConnection || 1)));
    const reqEndMarginMm =
      options.connectorType === "gewindestange"
        ? Math.max(0, options.endMarginMm ?? 100)
        : options.connectorType === "lamello"
        ? Math.max(14, Math.min(45, longSpan * 0.08)) + (preset.slotLengthMm ?? 56) * 0.5
        : Math.max(14, Math.min(45, longSpan * 0.08));
    const edgeInset =
      count === 1
        ? 0
        : options.connectorType === "gewindestange"
        ? Math.min(Math.max(0, longSpan * 0.5 - 5), reqEndMarginMm)
        : Math.min(longSpan * 0.35, reqEndMarginMm);
    const positionsLong: number[] =
      count === 1
        ? [(longMin + longMax) * 0.5]
        : Array.from({ length: count }, (_, pIdx) => {
            const usable = Math.max(2, longSpan - 2 * edgeInset);
            return longMin + edgeInset + (usable * pIdx) / (count - 1);
          });

    if (options.connectorType === "schwalbenschwanz") {
      // Dovetail / interlocking finger joint across the contact/overlap region
      const teethCount = count === 1 ? 3 : 2 * count + 1;
      const stepLong = longSpan / teethCount;
      const slope = preset.dovetailSlope ?? 1 / 7;
      const ovDepth = Math.abs(
        axisVal(conn.zoneMax, nAxis) - axisVal(conn.zoneMin, nAxis)
      );

      const dtHoleIds: string[] = [];
      const dtVisualIds: string[] = [];
      if (conn.contactKind === "overlap" && ovDepth >= 4) {
        const zStart = axisVal(conn.zoneMin, nAxis);
        const fjGroupId = `fg-${stamp}-${seq + 1}`;
        for (let t = 0; t < teethCount; t++) {
          seq += 1;
          const uCenter = longMin + (t + 0.5) * stepLong;
          const outerW = Math.max(3, stepLong);
          const innerW = Math.max(2.5, outerW - 2 * slope * ovDepth);
          const entryPt = setAxisVal(
            setAxisVal(
              setAxisVal({ x: 0, y: 0, z: 0 }, longAxis, uCenter),
              shortAxis,
              shortMid
            ),
            nAxis,
            t % 2 === 0 ? axisVal(conn.zoneMin, nAxis) : axisVal(conn.zoneMax, nAxis)
          );
          const cutDir = axisUnitVec(nAxis, t % 2 === 0 ? 1 : -1);
          const targetIsHead = t % 2 === 0;
          const hostCtx = targetIsHead ? headCtx : targetCtx;
          const hId = `hole-fj-${stamp}-${seq}`;
          dtHoleIds.push(hId);
          addedSolids.push(
            buildDovetailTrapPocketBRep({
              id: hId,
              name: `Schwalbenschwanz-Ausfräsung ${t + 1}`,
              camKind: "schwalbenschwanz",
              originCenterWorld: entryPt,
              normalDirWorld: cutDir,
              toothAxisWorld: axisUnitVec(longAxis, 1),
              toothWidthOuterMm: outerW,
              toothWidthInnerMm: innerW,
              spanPerpMm: Math.max(4, shortSpan + 0.2),
              depthMm: Math.max(3, ovDepth + 0.2),
              isHole: true,
              materialId: hostCtx.materialId,
              surfaceFinish: hostCtx.surfaceFinish,
              componentDefId: hostCtx.componentDefId,
              fastenerGroupId: fjGroupId,
              instance: hostCtx.instance,
            })
          );
          createdHoleCount += 1;
        }
        void zStart;
      } else {
        // Face-to-face contact: mill clean dovetail mortises into target piece & matching tenon keys
        const pocketDepth = Math.min(16, Math.max(6, targetThick * 0.55));
        for (let idx = 0; idx < positionsLong.length; idx++) {
          seq += 1;
          const dtGroupId = `fg-${stamp}-${seq}`;
          const uCenter = positionsLong[idx];
          const outerW = Math.min(Math.max(10, shortSpan * 0.45), Math.max(10, longSpan * 0.28));
          const innerW = outerW + 2 * slope * pocketDepth;
          const entryPt = setAxisVal(
            setAxisVal(
              setAxisVal({ x: 0, y: 0, z: 0 }, longAxis, uCenter),
              shortAxis,
              shortMid
            ),
            nAxis,
            targetEntryCoord
          );
          const hId = `hole-dt-${stamp}-${seq}`;
          dtHoleIds.push(hId);
          addedSolids.push(
            buildDovetailTrapPocketBRep({
              id: hId,
              name: `Schwalbenschwanz-Tasche ${idx + 1}`,
              camKind: "schwalbenschwanz",
              originCenterWorld: entryPt,
              normalDirWorld: dirWorld,
              toothAxisWorld: axisUnitVec(longAxis, 1),
              toothWidthOuterMm: outerW,
              toothWidthInnerMm: innerW,
              spanPerpMm: Math.max(6, Math.min(shortSpan - 4, outerW * 1.15)),
              depthMm: pocketDepth,
              isHole: true,
              materialId: targetCtx.materialId,
              surfaceFinish: targetCtx.surfaceFinish,
              componentDefId: targetCtx.componentDefId,
              fastenerGroupId: dtGroupId,
              instance: targetCtx.instance,
            })
          );
          createdHoleCount += 1;

          if (options.includeHardwareVisuals && hardwareDefId) {
            const keyEntryPt = addCadVec(entryPt, {
              x: -dirWorld.x * Math.min(8, headThick * 0.45),
              y: -dirWorld.y * Math.min(8, headThick * 0.45),
              z: -dirWorld.z * Math.min(8, headThick * 0.45),
            });
            const vId = `hw-dt-${stamp}-${seq}`;
            dtVisualIds.push(vId);
            addedSolids.push(
              buildDovetailTrapPocketBRep({
                id: vId,
                name: `Schwalbenschwanz-Feder ${idx + 1}`,
                camKind: "schwalbenschwanz",
                originCenterWorld: keyEntryPt,
                normalDirWorld: dirWorld,
                toothAxisWorld: axisUnitVec(longAxis, 1),
                toothWidthOuterMm: outerW - 0.1,
                toothWidthInnerMm: innerW - 0.1,
                spanPerpMm: Math.max(5.5, Math.min(shortSpan - 4.2, outerW * 1.12)),
                depthMm: pocketDepth + Math.min(8, headThick * 0.45),
                isHole: false,
                includeInCutlist: false,
                materialId: "buche",
                surfaceFinish: "gehobelt_4s",
                componentDefId: hardwareDefId,
                fastenerGroupId: dtGroupId,
              })
            );
            createdHardwareCount += 1;
          }
        }
      }
      pushHardwareBom(
        "schwalbenschwanz",
        `Schwalbenschwanz-Verbindung (${preset.label})`,
        conn.contactKind === "overlap"
          ? `Verzahnung (${teethCount} Zinken)`
          : `Gratleiste / Schwalbenschwanz`,
        conn.contactKind === "overlap" ? 1 : positionsLong.length,
        buildProvenance([headCtx, targetCtx], dtHoleIds, dtVisualIds),
        conn.id
      );
      continue;
    }

    // For point / slot connectors (Senkschraube, Dübel, Lamello, Minifix, Gewindestange)
    const targetOuterCoord = dirSign > 0 ? targetRange[1] : targetRange[0];
    for (let idx = 0; idx < positionsLong.length; idx++) {
      seq += 1;
      const fgId = `fg-${stamp}-${seq}`;
      const uPos = positionsLong[idx];
      const makePointAt = (coordOnN: number, sMid = shortMid): CadVec3 =>
        setAxisVal(
          setAxisVal(
            setAxisVal({ x: 0, y: 0, z: 0 }, longAxis, uPos),
            shortAxis,
            sMid
          ),
          nAxis,
          coordOnN
        );

      if (options.connectorType === "senkschraube") {
        const headDia = preset.headDiameterMm ?? 8.2;
        const clearDia = preset.clearanceDiaMm ?? 4.5;
        const pilotDia = preset.pilotDiaMm ?? 2.8;
        const coneDepth = Math.min(
          Math.max(1.85, (headDia - clearDia) * 0.5 + 0.35),
          Math.max(1.85, headThick - 1.5)
        );
        const outerEntryPt = makePointAt(headOuterCoord);
        const coneBotPt = addCadVec(outerEntryPt, {
          x: dirWorld.x * coneDepth,
          y: dirWorld.y * coneDepth,
          z: dirWorld.z * coneDepth,
        });

        const cskId = `hole-csk-${stamp}-${seq}`;
        const clrId = `hole-clr-${stamp}-${seq}`;
        const pltId = `hole-plt-${stamp}-${seq}`;
        const holeIds = [cskId, clrId, pltId];
        const visualIds: string[] = [];

        addedSolids.push(
          buildFrustumHoleBRep({
            id: cskId,
            name: `Senkung Ø${headDia.toFixed(1)} (${preset.label.split(" ")[0]})`,
            camKind: "tasche",
            topCenterWorld: outerEntryPt,
            dirIntoMaterialWorld: dirWorld,
            depthMm: coneDepth,
            topRadiusMm: headDia * 0.5,
            botRadiusMm: clearDia * 0.5,
            isHole: true,
            materialId: headCtx.materialId,
            surfaceFinish: headCtx.surfaceFinish,
            componentDefId: headCtx.componentDefId,
            fastenerGroupId: fgId,
            instance: headCtx.instance,
          })
        );
        createdHoleCount += 1;

        const throughLen = Math.max(1.5, headThick - coneDepth);
        addedSolids.push(
          makeLocalCylinder({
            id: clrId,
            name: `Durchgang Ø${clearDia.toFixed(1)} mm`,
            camKind: "bohrung",
            centerWorld: coneBotPt,
            normalWorld: dirWorld,
            radiusMm: clearDia * 0.5,
            heightMm: throughLen,
            isHole: true,
            isThrough: true,
            materialId: headCtx.materialId,
            surfaceFinish: headCtx.surfaceFinish,
            componentDefId: headCtx.componentDefId,
            fastenerGroupId: fgId,
            instance: headCtx.instance,
          })
        );
        createdHoleCount += 1;

        const rawPenetration = Math.max(4, preset.lengthMm - headThick);
        const safePilotDepth = Math.min(rawPenetration, Math.max(4, targetThick - 2.5));
        if (preset.lengthMm > headThick + targetThick - 0.5) {
          warnings.push(
            `${conn.labelA} ↔ ${conn.labelB}: Schraubenlänge (${preset.lengthMm} mm) wurde für Gegendicke ${targetThick.toFixed(0)} mm automatisch auf ${safePilotDepth.toFixed(0)} mm Einschraubtiefe begrenzt.`
          );
        }
        const pltEntryPt = makePointAt(targetEntryCoord);
        const pltFloorPt = addCadVec(pltEntryPt, {
          x: dirWorld.x * safePilotDepth,
          y: dirWorld.y * safePilotDepth,
          z: dirWorld.z * safePilotDepth,
        });
        addedSolids.push(
          makeLocalCylinder({
            id: pltId,
            name: `Vorbohrung Ø${pilotDia.toFixed(1)} × ${safePilotDepth.toFixed(0)} mm`,
            camKind: "sackloch",
            centerWorld: pltFloorPt,
            normalWorld: { x: -dirWorld.x, y: -dirWorld.y, z: -dirWorld.z },
            radiusMm: pilotDia * 0.5,
            heightMm: safePilotDepth,
            isHole: true,
            isThrough: false,
            materialId: targetCtx.materialId,
            surfaceFinish: targetCtx.surfaceFinish,
            componentDefId: targetCtx.componentDefId,
            fastenerGroupId: fgId,
            instance: targetCtx.instance,
          })
        );
        createdHoleCount += 1;

        if (options.includeHardwareVisuals && hardwareDefId) {
          const headFlushPt = addCadVec(outerEntryPt, {
            x: dirWorld.x * 0.14,
            y: dirWorld.y * 0.14,
            z: dirWorld.z * 0.14,
          });
          const vHeadId = `hw-screw-head-${stamp}-${seq}`;
          const vShankId = `hw-screw-shank-${stamp}-${seq}`;
          visualIds.push(vHeadId, vShankId);
          addedSolids.push(
            buildFrustumHoleBRep({
              id: vHeadId,
              name: `Senkschraube ${preset.label.split(" ")[0]} (${matInfo.shortLabel})`,
              camKind: "kontur",
              topCenterWorld: headFlushPt,
              dirIntoMaterialWorld: dirWorld,
              depthMm: Math.max(1.2, coneDepth - 0.2),
              topRadiusMm: headDia * 0.475,
              botRadiusMm: preset.diameterMm * 0.5,
              isHole: false,
              includeInCutlist: false,
              materialId: matInfo.visualMaterialId,
              surfaceFinish: "gehobelt_4s",
              componentDefId: hardwareDefId,
              fastenerGroupId: fgId,
              steps: 32,
            })
          );
          addedSolids.push(
            makeLocalCylinder({
              id: vShankId,
              name: `Schraubenschaft ${preset.label.split(" ")[0]} (${matInfo.shortLabel})`,
              camKind: "kontur",
              centerWorld: coneBotPt,
              normalWorld: dirWorld,
              radiusMm: preset.diameterMm * 0.46,
              heightMm: Math.max(4, headThick - coneDepth + safePilotDepth - 1),
              isHole: false,
              isThrough: false,
              includeInCutlist: false,
              materialId: matInfo.visualMaterialId,
              surfaceFinish: "gehobelt_4s",
              componentDefId: hardwareDefId,
              fastenerGroupId: fgId,
            })
          );
          createdHardwareCount += 2;
        }
        pushHardwareBom(
          "senkschraube",
          `Senkschraube ${preset.label.split(" (")[0]} (${matInfo.shortLabel})`,
          `${matInfo.label} · Kopf Ø${headDia.toFixed(1)} · Durchg. Ø${clearDia.toFixed(1)} · Vorbohrung Ø${pilotDia.toFixed(1)}`,
          1,
          buildProvenance([headCtx, targetCtx], holeIds, visualIds),
          conn.id,
          matInfo.id
        );
      } else if (options.connectorType === "duebel") {
        const dDia = preset.diameterMm;
        const dLen = preset.lengthMm;
        const depthHead = Math.min(dLen * 0.5 + 1, Math.max(4, headThick - 3));
        const depthTarget = Math.min(dLen - depthHead + 2, Math.max(4, targetThick - 3));

        const dirIntoHead = { x: -dirWorld.x, y: -dirWorld.y, z: -dirWorld.z };
        const dwAEntry = makePointAt(headInnerCoord);
        const dwAFloor = addCadVec(dwAEntry, {
          x: dirIntoHead.x * depthHead,
          y: dirIntoHead.y * depthHead,
          z: dirIntoHead.z * depthHead,
        });
        const dwBEntry = makePointAt(targetEntryCoord);
        const dwBFloor = addCadVec(dwBEntry, {
          x: dirWorld.x * depthTarget,
          y: dirWorld.y * depthTarget,
          z: dirWorld.z * depthTarget,
        });
        const dwAId = `hole-dwa-${stamp}-${seq}`;
        const dwBId = `hole-dwb-${stamp}-${seq}`;
        const visualIds: string[] = [];
        addedSolids.push(
          makeLocalCylinder({
            id: dwAId,
            name: `Dübelbohrung Ø${dDia.toFixed(0)} × ${depthHead.toFixed(0)} mm`,
            camKind: "sackloch",
            centerWorld: dwAFloor,
            normalWorld: dirWorld,
            radiusMm: dDia * 0.5,
            heightMm: depthHead,
            isHole: true,
            isThrough: false,
            materialId: headCtx.materialId,
            surfaceFinish: headCtx.surfaceFinish,
            componentDefId: headCtx.componentDefId,
            fastenerGroupId: fgId,
            instance: headCtx.instance,
          })
        );
        addedSolids.push(
          makeLocalCylinder({
            id: dwBId,
            name: `Dübelbohrung Ø${dDia.toFixed(0)} × ${depthTarget.toFixed(0)} mm`,
            camKind: "sackloch",
            centerWorld: dwBFloor,
            normalWorld: dirIntoHead,
            radiusMm: dDia * 0.5,
            heightMm: depthTarget,
            isHole: true,
            isThrough: false,
            materialId: targetCtx.materialId,
            surfaceFinish: targetCtx.surfaceFinish,
            componentDefId: targetCtx.componentDefId,
            fastenerGroupId: fgId,
            instance: targetCtx.instance,
          })
        );
        createdHoleCount += 2;

        if (options.includeHardwareVisuals && hardwareDefId) {
          const dowelStartPt = makePointAt(
            interfaceCoord - dirSign * Math.max(2, depthHead - 1)
          );
          const vId = `hw-dowel-${stamp}-${seq}`;
          visualIds.push(vId);
          addedSolids.push(
            makeLocalCylinder({
              id: vId,
              name: `Holzdübel Ø${dDia.toFixed(0)} × ${dLen}`,
              camKind: "kontur",
              centerWorld: dowelStartPt,
              normalWorld: dirWorld,
              radiusMm: dDia * 0.48,
              heightMm: Math.min(dLen, depthHead + depthTarget - 2),
              isHole: false,
              isThrough: false,
              includeInCutlist: false,
              materialId: "buche",
              surfaceFinish: "gehobelt_4s",
              componentDefId: hardwareDefId,
              fastenerGroupId: fgId,
            })
          );
          createdHardwareCount += 1;
        }
        pushHardwareBom(
          "duebel",
          `Holzdübel Ø${dDia.toFixed(0)} × ${dLen.toFixed(0)} mm`,
          "Buche geriffelt",
          1,
          buildProvenance([headCtx, targetCtx], [dwAId, dwBId], visualIds),
          conn.id
        );
      } else if (options.connectorType === "lamello") {
        const endClear = Math.max(12, Math.min(20, longSpan * 0.08));
        const slotL = Math.min(preset.slotLengthMm ?? 56, Math.max(18, longSpan - 2 * Math.min(10, endClear)));
        const slotT = Math.min(preset.slotThicknessMm ?? 4, Math.max(2.5, shortSpan - 5.5));
        const depthA = Math.min(preset.slotDepthHalfMm ?? 12.5, Math.max(4, headThick - 3.5));
        const depthB = Math.min(preset.slotDepthHalfMm ?? 12.5, Math.max(4, targetThick - 3.5));

        const dirIntoHead = { x: -dirWorld.x, y: -dirWorld.y, z: -dirWorld.z };
        const longVec = axisUnitVec(longAxis, 1);

        const lamAId = `hole-lama-${stamp}-${seq}`;
        const lamBId = `hole-lamb-${stamp}-${seq}`;
        const visualIds: string[] = [];

        addedSolids.push(
          buildLamelloHalfMoonBRep({
            id: lamAId,
            name: `Lamello-Halbmond ${slotL.toFixed(0)}×${slotT.toFixed(0)} mm`,
            camKind: "nut",
            entryCenterWorld: makePointAt(headInnerCoord),
            dirIntoMaterialWorld: dirIntoHead,
            longAxisWorld: longVec,
            lengthMm: slotL,
            widthMm: slotT,
            depthMm: depthA,
            isHole: true,
            materialId: headCtx.materialId,
            surfaceFinish: headCtx.surfaceFinish,
            componentDefId: headCtx.componentDefId,
            fastenerGroupId: fgId,
            instance: headCtx.instance,
          })
        );
        addedSolids.push(
          buildLamelloHalfMoonBRep({
            id: lamBId,
            name: `Lamello-Halbmond ${slotL.toFixed(0)}×${slotT.toFixed(0)} mm`,
            camKind: "nut",
            entryCenterWorld: makePointAt(targetEntryCoord),
            dirIntoMaterialWorld: dirWorld,
            longAxisWorld: longVec,
            lengthMm: slotL,
            widthMm: slotT,
            depthMm: depthB,
            isHole: true,
            materialId: targetCtx.materialId,
            surfaceFinish: targetCtx.surfaceFinish,
            componentDefId: targetCtx.componentDefId,
            fastenerGroupId: fgId,
            instance: targetCtx.instance,
          })
        );
        createdHoleCount += 2;

        if (options.includeHardwareVisuals && hardwareDefId) {
          const vId = `hw-lam-${stamp}-${seq}`;
          visualIds.push(vId);
          addedSolids.push(
            buildLamelloBiscuitBRep({
              id: vId,
              name: `Lamello Flachdübel (Halbmond)`,
              seamCenterWorld: makePointAt(interfaceCoord),
              normalDirWorld: dirWorld,
              longAxisWorld: longVec,
              lengthMm: Math.max(12, slotL - 1),
              thicknessMm: Math.max(2, slotT - 0.2),
              depthLeftMm: Math.max(2.5, depthA - 0.6),
              depthRightMm: Math.max(2.5, depthB - 0.6),
              materialId: "buche",
              surfaceFinish: "gehobelt_4s",
              componentDefId: hardwareDefId,
              fastenerGroupId: fgId,
            })
          );
          createdHardwareCount += 1;
        }
        pushHardwareBom(
          "lamello",
          `Lamello ${preset.label}`,
          `Halbmond-Nut ${slotL.toFixed(0)}×${slotT.toFixed(0)} mm (Buche gepresst)`,
          1,
          buildProvenance([headCtx, targetCtx], [lamAId, lamBId], visualIds),
          conn.id
        );
      } else if (options.connectorType === "minifix") {
        const camDia = preset.camDiaMm ?? 15;
        const boltDia = preset.diameterMm;
        const pinDia = preset.pilotDiaMm ?? 5;
        const targetBounds = useAAsHead ? conn.boundsB : conn.boundsA;
        const camNormalAxis = shortAxis;
        const tCamMin = axisVal(targetBounds.min, camNormalAxis);
        const tCamMax = axisVal(targetBounds.max, camNormalAxis);
        const targetCamThick = Math.max(4, tCamMax - tCamMin);

        // Fixed bolt cross-bore offset D measured from the Minifix cam installation surface!
        // (e.g. 9.5 mm for standard >=18 mm housings, 7.5 mm for 15-16 mm thin-board housings — NEVER simply midpoint of thick boards!)
        const defaultBoltOffset = targetCamThick >= 17.5 ? 9.5 : 7.5;
        const boltFromCamFace = Math.max(
          5.0,
          Math.min(
            Math.max(5.5, targetCamThick - 2.5),
            options.minifixBoltOffsetMm ?? preset.camBoltOffsetMm ?? defaultBoltOffset
          )
        );
        const camDepth = Math.min(
          Math.max(preset.camDepthMm ?? 13.5, boltFromCamFace + boltDia * 0.45),
          Math.max(6, targetCamThick - 1.5)
        );
        const reachB = Math.min(
          preset.camReachBMm ?? 34,
          Math.max(14, targetThick - camDia * 0.5 - 3)
        );
        const pinDepth = Math.min(11, Math.max(4, headThick - 3));
        const dirIntoHead = { x: -dirWorld.x, y: -dirWorld.y, z: -dirWorld.z };

        // Evaluate both broad faces of target board along camNormalAxis; pick accessible face whose fixed D offset stays inside the overlap!
        const zoneCamMin = axisVal(conn.zoneMin, camNormalAxis);
        const zoneCamMax = axisVal(conn.zoneMax, camNormalAxis);
        const candMaxAxis = tCamMax - boltFromCamFace;
        const candMinAxis = tCamMin + boltFromCamFace;
        const maxFaceInsideZone =
          candMaxAxis >= zoneCamMin + pinDia * 0.5 + 1.5 &&
          candMaxAxis <= zoneCamMax - pinDia * 0.5 - 1.5;
        const minFaceInsideZone =
          candMinAxis >= zoneCamMin + pinDia * 0.5 + 1.5 &&
          candMinAxis <= zoneCamMax - pinDia * 0.5 - 1.5;
        const distToMax = Math.abs(zoneCamMax - tCamMax);
        const distToMin = Math.abs(zoneCamMin - tCamMin);
        const preferMaxFace = distToMax <= distToMin + 0.5;
        const useMaxCamFace =
          maxFaceInsideZone && minFaceInsideZone
            ? preferMaxFace
            : maxFaceInsideZone
            ? true
            : minFaceInsideZone
            ? false
            : preferMaxFace;

        const camDirSign: 1 | -1 = useMaxCamFace ? -1 : 1;
        const camDirVec = axisUnitVec(camNormalAxis, camDirSign);
        const camEntryCoord = useMaxCamFace ? tCamMax : tCamMin;
        const boltAxisCamCoord = camEntryCoord + camDirSign * boltFromCamFace;

        const pinId = `hole-mfx-pin-${stamp}-${seq}`;
        const boltId = `hole-mfx-bolt-${stamp}-${seq}`;
        const camId = `hole-mfx-cam-${stamp}-${seq}`;
        const visualIds: string[] = [];

        const pinEntry = makePointAt(headInnerCoord, boltAxisCamCoord);
        const pinFloor = addCadVec(pinEntry, {
          x: dirIntoHead.x * pinDepth,
          y: dirIntoHead.y * pinDepth,
          z: dirIntoHead.z * pinDepth,
        });
        addedSolids.push(
          makeLocalCylinder({
            id: pinId,
            name: `Minifix-Dübel Ø${pinDia} × ${pinDepth.toFixed(0)} mm`,
            camKind: "sackloch",
            centerWorld: pinFloor,
            normalWorld: dirWorld,
            radiusMm: pinDia * 0.5,
            heightMm: pinDepth,
            isHole: true,
            isThrough: false,
            materialId: headCtx.materialId,
            surfaceFinish: headCtx.surfaceFinish,
            componentDefId: headCtx.componentDefId,
            fastenerGroupId: fgId,
            instance: headCtx.instance,
          })
        );
        createdHoleCount += 1;

        const boltBoreLen = Math.min(
          reachB + camDia * 0.42,
          Math.max(10, targetThick - 2)
        );
        const boltEntry = makePointAt(targetEntryCoord, boltAxisCamCoord);
        const boltFloor = addCadVec(boltEntry, {
          x: dirWorld.x * boltBoreLen,
          y: dirWorld.y * boltBoreLen,
          z: dirWorld.z * boltBoreLen,
        });
        addedSolids.push(
          makeLocalCylinder({
            id: boltId,
            name: `Minifix-Bolzen Ø${boltDia} × ${boltBoreLen.toFixed(0)} mm (Abst. ${boltFromCamFace.toFixed(1)} mm)`,
            camKind: "sackloch",
            centerWorld: boltFloor,
            normalWorld: dirIntoHead,
            radiusMm: boltDia * 0.5,
            heightMm: boltBoreLen,
            isHole: true,
            isThrough: false,
            materialId: targetCtx.materialId,
            surfaceFinish: targetCtx.surfaceFinish,
            componentDefId: targetCtx.componentDefId,
            fastenerGroupId: fgId,
            instance: targetCtx.instance,
          })
        );
        createdHoleCount += 1;

        const camCenterWorld = setAxisVal(
          setAxisVal(
            setAxisVal({ x: 0, y: 0, z: 0 }, longAxis, uPos),
            nAxis,
            targetEntryCoord + dirSign * reachB
          ),
          camNormalAxis,
          camEntryCoord
        );
        const camFloorWorld = addCadVec(camCenterWorld, {
          x: camDirVec.x * camDepth,
          y: camDirVec.y * camDepth,
          z: camDirVec.z * camDepth,
        });

        addedSolids.push(
          makeLocalCylinder({
            id: camId,
            name: `Minifix-Exzenter Ø${camDia} × ${camDepth.toFixed(1)} mm`,
            camKind: "sackloch",
            centerWorld: camFloorWorld,
            normalWorld: { x: -camDirVec.x, y: -camDirVec.y, z: -camDirVec.z },
            radiusMm: camDia * 0.5,
            heightMm: camDepth,
            isHole: true,
            isThrough: false,
            materialId: targetCtx.materialId,
            surfaceFinish: targetCtx.surfaceFinish,
            componentDefId: targetCtx.componentDefId,
            fastenerGroupId: fgId,
            instance: targetCtx.instance,
          })
        );
        createdHoleCount += 1;

        if (options.includeHardwareVisuals && hardwareDefId) {
          const vCamId = `hw-mfx-cam-${stamp}-${seq}`;
          const vBoltId = `hw-mfx-bolt-${stamp}-${seq}`;
          visualIds.push(vCamId, vBoltId);
          addedSolids.push(
            makeLocalCylinder({
              id: vCamId,
              name: `Minifix Exzenter Ø${camDia}`,
              camKind: "kontur",
              centerWorld: addCadVec(camCenterWorld, {
                x: camDirVec.x * 0.15,
                y: camDirVec.y * 0.15,
                z: camDirVec.z * 0.15,
              }),
              normalWorld: camDirVec,
              radiusMm: camDia * 0.48,
              heightMm: Math.max(6, camDepth - 0.5),
              isHole: false,
              isThrough: false,
              includeInCutlist: false,
              materialId: "alu",
              surfaceFinish: "gehobelt_4s",
              componentDefId: hardwareDefId,
              fastenerGroupId: fgId,
            })
          );
          addedSolids.push(
            makeLocalCylinder({
              id: vBoltId,
              name: `Minifix Verbindungsbolzen`,
              camKind: "kontur",
              centerWorld: makePointAt(
                headInnerCoord - dirSign * Math.max(2, pinDepth - 1),
                boltAxisCamCoord
              ),
              normalWorld: dirWorld,
              radiusMm: 3.0,
              heightMm: Math.max(12, reachB + pinDepth),
              isHole: false,
              isThrough: false,
              includeInCutlist: false,
              materialId: "stahl",
              surfaceFinish: "gehobelt_4s",
              componentDefId: hardwareDefId,
              fastenerGroupId: fgId,
            })
          );
          createdHardwareCount += 2;
        }
        pushHardwareBom(
          "minifix",
          `Minifix Exzenter Ø${camDia} + Bolzen`,
          `Querbohrung Ø${boltDia} (Abst. ${boltFromCamFace.toFixed(1)} mm ab Topffläche) · Topf ${camDepth.toFixed(1)} mm`,
          1,
          buildProvenance([headCtx, targetCtx], [pinId, boltId, camId], visualIds),
          conn.id
        );
      } else if (options.connectorType === "gewindestange") {
        const rodDia = preset.diameterMm;
        const clearDia = preset.clearanceDiaMm ?? rodDia + 1.5;
        const stdWasher = getStandardWasherForRod(rodDia);
        const washerDia = stdWasher.outerDiaMm;
        const washerH = stdWasher.thicknessMm;
        const swMm = preset.nutSwMm ?? Math.round(rodDia * 1.65);
        const socketDia = preset.socketOuterDiaMm ?? swMm * 1.45;
        const pocketDia = preset.pocketDiaMm ?? Math.max(washerDia + 3, socketDia + 4);
        const reqDepth = preset.pocketDepthMm ?? Math.max(10, rodDia * 1.5 + 1);
        const nutH = getDinHexNutHeightMm(rodDia);

        // Build ordered stack of parts along normalAxis (2 parts normally, or N parts if stacked!)
        const rawOrdered: DetectedStackPart[] = conn.stackChain?.orderedParts
          ? conn.stackChain.orderedParts
          : [
              {
                target: useAAsHead ? conn.partA : conn.partB,
                label: useAAsHead ? conn.labelA : conn.labelB,
                range: useAAsHead ? conn.rangeA : conn.rangeB,
                bounds: useAAsHead ? conn.boundsA : conn.boundsB,
                thicknessMm: headThick,
              },
              {
                target: useAAsHead ? conn.partB : conn.partA,
                label: useAAsHead ? conn.labelB : conn.labelA,
                range: useAAsHead ? conn.rangeB : conn.rangeA,
                bounds: useAAsHead ? conn.boundsB : conn.boundsA,
                thicknessMm: targetThick,
              },
            ].sort((p, q) => (p.range[0] + p.range[1]) * 0.5 - (q.range[0] + q.range[1]) * 0.5);

        // Filter to contiguous active sub-stacks at this station uPos so shorter beams end naturally
        // and the longer section continues cleanly with shorter threaded rods across fewer beams!
        const endSafeClear = Math.min(
          Math.max(8, pocketDia * 0.5 + 1),
          Math.max(4, reqEndMarginMm > 0 ? reqEndMarginMm : 18)
        );
        const activeRuns: DetectedStackPart[][] = [];
        let curRun: DetectedStackPart[] = [];
        for (const sp of rawOrdered) {
          const spMinL = axisVal(sp.bounds.min, longAxis);
          const spMaxL = axisVal(sp.bounds.max, longAxis);
          const coversU =
            uPos >= spMinL + endSafeClear - 0.1 && uPos <= spMaxL - endSafeClear + 0.1;
          if (coversU) {
            curRun.push(sp);
          } else {
            if (curRun.length >= 2) activeRuns.push(curRun);
            curRun = [];
          }
        }
        if (curRun.length >= 2) activeRuns.push(curRun);

        if (activeRuns.length === 0) {
          warnings.push(
            `Station bei ${uPos.toFixed(0)} mm wurde übersprungen (weniger als 2 überlappende Balken an dieser Position).`
          );
          continue;
        }

        const stackDirPos = axisUnitVec(nAxis, 1);
        const stackDirNeg = axisUnitVec(nAxis, -1);

        for (let rIdx = 0; rIdx < activeRuns.length; rIdx++) {
          const subParts = activeRuns[rIdx];
          if (rIdx > 0) seq += 1;
          const runFgId = rIdx === 0 ? fgId : `fg-${stamp}-${seq}`;

          // Recompute centered short-axis coordinate for this active sub-stack when beam widths/offsets vary
          let subMinS = -Infinity;
          let subMaxS = Infinity;
          for (const sp of subParts) {
            subMinS = Math.max(subMinS, axisVal(sp.bounds.min, shortAxis));
            subMaxS = Math.min(subMaxS, axisVal(sp.bounds.max, shortAxis));
          }
          const subShortMid =
            subMaxS - subMinS >= 6 ? (subMinS + subMaxS) * 0.5 : shortMid;
          const makeRunPt = (coordOnN: number) => makePointAt(coordOnN, subShortMid);

          const stackGaps: Array<{ fromCoord: number; toCoord: number; gapMm: number }> =
            subParts.length === rawOrdered.length && conn.stackChain?.gaps
              ? conn.stackChain.gaps
              : subParts.slice(1).map((p, k) => ({
                  fromCoord: subParts[k].range[1],
                  toCoord: p.range[0],
                  gapMm: Math.max(0, p.range[0] - subParts[k].range[1]),
                }));

          const partCtxs = subParts.map((sp) => resolvePartContext(sp.target));
          const firstPart = subParts[0];
          const lastPart = subParts[subParts.length - 1];
          const firstCtx = partCtxs[0];
          const lastCtx = partCtxs[partCtxs.length - 1];

          const pocketDepthFirst = Math.min(reqDepth, Math.max(3.5, firstPart.thicknessMm - 4));
          const pocketDepthLast = Math.min(reqDepth, Math.max(3.5, lastPart.thicknessMm - 4));
          if (pocketDepthFirst < reqDepth - 0.5 || pocketDepthLast < reqDepth - 0.5) {
            warnings.push(
              `${firstPart.label} ↔ ${lastPart.label}: Sackloch-Tiefe für M${rodDia} Scheibe/Mutter wurde bei dünnem Bauteil sicher begrenzt (min. 4 mm Restwand).`
            );
          }

          const holeIds: string[] = [];
          const visualIds: string[] = [];

          // 1. First outer part: Sackloch on min outer face + Durchgang from pocket floor to inner face
          const pktAEntry = makeRunPt(firstPart.range[0]);
          const pktAFloor = addCadVec(pktAEntry, {
            x: stackDirPos.x * pocketDepthFirst,
            y: stackDirPos.y * pocketDepthFirst,
            z: stackDirPos.z * pocketDepthFirst,
          });
          const pktAId = `hole-rod-pktA-${stamp}-${seq}`;
          const clrAId = `hole-clr-rodA-${stamp}-${seq}`;
          holeIds.push(pktAId, clrAId);
          addedSolids.push(
            makeLocalCylinder({
              id: pktAId,
              name: `Sackloch Ø${pocketDia.toFixed(0)}×${pocketDepthFirst.toFixed(0)} mm (Scheibe/Mutter/SW${swMm})`,
              camKind: "sackloch",
              centerWorld: pktAFloor,
              normalWorld: stackDirNeg,
              radiusMm: pocketDia * 0.5,
              heightMm: pocketDepthFirst,
              isHole: true,
              isThrough: false,
              materialId: firstCtx.materialId,
              surfaceFinish: firstCtx.surfaceFinish,
              componentDefId: firstCtx.componentDefId,
              fastenerGroupId: runFgId,
              instance: firstCtx.instance,
            })
          );
          addedSolids.push(
            makeLocalCylinder({
              id: clrAId,
              name: `Durchgang Ø${clearDia.toFixed(1)} mm (M${rodDia})`,
              camKind: "bohrung",
              centerWorld: pktAFloor,
              normalWorld: stackDirPos,
              radiusMm: clearDia * 0.5,
              heightMm: Math.max(2, firstPart.thicknessMm - pocketDepthFirst),
              isHole: true,
              isThrough: true,
              materialId: firstCtx.materialId,
              surfaceFinish: firstCtx.surfaceFinish,
              componentDefId: firstCtx.componentDefId,
              fastenerGroupId: runFgId,
              instance: firstCtx.instance,
            })
          );
          createdHoleCount += 2;

          // 2. Intermediate parts (if sub-stack has >= 3 beams): clean full-thickness Durchgang bores
          for (let mIdx = 1; mIdx < subParts.length - 1; mIdx++) {
            const midPart = subParts[mIdx];
            const midCtx = partCtxs[mIdx];
            const clrMidId = `hole-clr-rodM${mIdx}-${stamp}-${seq}`;
            holeIds.push(clrMidId);
            addedSolids.push(
              makeLocalCylinder({
                id: clrMidId,
                name: `Durchgang Ø${clearDia.toFixed(1)} mm (M${rodDia})`,
                camKind: "bohrung",
                centerWorld: makeRunPt(midPart.range[0]),
                normalWorld: stackDirPos,
                radiusMm: clearDia * 0.5,
                heightMm: Math.max(2, midPart.thicknessMm),
                isHole: true,
                isThrough: true,
                materialId: midCtx.materialId,
                surfaceFinish: midCtx.surfaceFinish,
                componentDefId: midCtx.componentDefId,
                fastenerGroupId: runFgId,
                instance: midCtx.instance,
              })
            );
            createdHoleCount += 1;
          }

          // 3. Last outer part: Sackloch on max outer face + Durchgang from pocket floor to inner face
          const pktBEntry = makeRunPt(lastPart.range[1]);
          const pktBFloor = addCadVec(pktBEntry, {
            x: stackDirNeg.x * pocketDepthLast,
            y: stackDirNeg.y * pocketDepthLast,
            z: stackDirNeg.z * pocketDepthLast,
          });
          const pktBId = `hole-rod-pktB-${stamp}-${seq}`;
          const clrBId = `hole-clr-rodB-${stamp}-${seq}`;
          holeIds.push(pktBId, clrBId);
          addedSolids.push(
            makeLocalCylinder({
              id: pktBId,
              name: `Sackloch Ø${pocketDia.toFixed(0)}×${pocketDepthLast.toFixed(0)} mm (Scheibe/Mutter/SW${swMm})`,
              camKind: "sackloch",
              centerWorld: pktBFloor,
              normalWorld: stackDirPos,
              radiusMm: pocketDia * 0.5,
              heightMm: pocketDepthLast,
              isHole: true,
              isThrough: false,
              materialId: lastCtx.materialId,
              surfaceFinish: lastCtx.surfaceFinish,
              componentDefId: lastCtx.componentDefId,
              fastenerGroupId: runFgId,
              instance: lastCtx.instance,
            })
          );
          addedSolids.push(
            makeLocalCylinder({
              id: clrBId,
              name: `Durchgang Ø${clearDia.toFixed(1)} mm (M${rodDia})`,
              camKind: "bohrung",
              centerWorld: pktBFloor,
              normalWorld: stackDirNeg,
              radiusMm: clearDia * 0.5,
              heightMm: Math.max(2, lastPart.thicknessMm - pocketDepthLast),
              isHole: true,
              isThrough: true,
              materialId: lastCtx.materialId,
              surfaceFinish: lastCtx.surfaceFinish,
              componentDefId: lastCtx.componentDefId,
              fastenerGroupId: runFgId,
              instance: lastCtx.instance,
            })
          );
          createdHoleCount += 2;

          // 4. Real air-gap spacer washers (using the SAME economical Fehr Braunwalder DIN 125 washer!)
          let totalSpacerWashersForRod = 0;
          let totalAirGapMm = 0;
          const resolvedGapStacks: Array<{ fromCoord: number; gapMm: number; stack: ComputedWasherStack }> = [];
          for (const g of stackGaps) {
            if (g.gapMm > 1.5) {
              totalAirGapMm += g.gapMm;
              const gs = computeStandardWasherStack(g.gapMm, rodDia);
              if (gs.orderedWashers.length > 0) {
                totalSpacerWashersForRod += gs.orderedWashers.length;
                resolvedGapStacks.push({ fromCoord: g.fromCoord, gapMm: g.gapMm, stack: gs });
              }
            }
          }

          const clampSpanMm = Math.abs(lastPart.range[1] - firstPart.range[0]);
          const rodEffectiveLen = Math.max(
            20,
            Math.ceil((clampSpanMm - pocketDepthFirst - pocketDepthLast + (washerH + nutH) * 2 + 4) / 5) * 5
          );

          if (options.includeHardwareVisuals && hardwareDefId) {
            const rodStartOffset = Math.max(1, pocketDepthFirst - washerH - nutH - 1.5);
            const rodEndSpan = Math.max(
              12,
              clampSpanMm - rodStartOffset - Math.max(1, pocketDepthLast - washerH - nutH - 1.5)
            );
            const vRodId = `hw-rod-${stamp}-${seq}`;
            const vWashAId = `hw-washerA-${stamp}-${seq}`;
            const vNutAId = `hw-nutA-${stamp}-${seq}`;
            const vWashBId = `hw-washerB-${stamp}-${seq}`;
            const vNutBId = `hw-nutB-${stamp}-${seq}`;
            visualIds.push(vRodId, vWashAId, vNutAId, vWashBId, vNutBId);

            addedSolids.push(
              makeLocalCylinder({
                id: vRodId,
                name: `Gewindestange M${rodDia} (${matInfo.shortLabel})`,
                camKind: "kontur",
                centerWorld: addCadVec(pktAEntry, {
                  x: stackDirPos.x * rodStartOffset,
                  y: stackDirPos.y * rodStartOffset,
                  z: stackDirPos.z * rodStartOffset,
                }),
                normalWorld: stackDirPos,
                radiusMm: rodDia * 0.5,
                heightMm: rodEndSpan,
                isHole: false,
                isThrough: false,
                includeInCutlist: false,
                materialId: matInfo.visualMaterialId,
                surfaceFinish: "gehobelt_4s",
                componentDefId: hardwareDefId,
                fastenerGroupId: runFgId,
              })
            );
            addedSolids.push(
              makeLocalCylinder({
                id: vWashAId,
                name: `${stdWasher.label} (${matInfo.shortLabel})`,
                camKind: "kontur",
                centerWorld: pktAFloor,
                normalWorld: stackDirNeg,
                radiusMm: washerDia * 0.5,
                heightMm: washerH,
                isHole: false,
                isThrough: false,
                includeInCutlist: false,
                materialId: matInfo.visualMaterialId,
                surfaceFinish: "gehobelt_4s",
                componentDefId: hardwareDefId,
                fastenerGroupId: runFgId,
              }),
              buildHexNutBRep({
                id: vNutAId,
                name: `Sechskantmutter M${rodDia} SW${swMm} (${matInfo.shortLabel})`,
                baseCenterWorld: addCadVec(pktAFloor, {
                  x: stackDirNeg.x * washerH,
                  y: stackDirNeg.y * washerH,
                  z: stackDirNeg.z * washerH,
                }),
                extrudeDirWorld: stackDirNeg,
                wrenchFlatsMm: swMm,
                heightMm: nutH,
                materialId: matInfo.visualMaterialId,
                surfaceFinish: "gehobelt_4s",
                componentDefId: hardwareDefId,
                fastenerGroupId: runFgId,
              })
            );
            addedSolids.push(
              makeLocalCylinder({
                id: vWashBId,
                name: `${stdWasher.label} (${matInfo.shortLabel})`,
                camKind: "kontur",
                centerWorld: pktBFloor,
                normalWorld: stackDirPos,
                radiusMm: washerDia * 0.5,
                heightMm: washerH,
                isHole: false,
                isThrough: false,
                includeInCutlist: false,
                materialId: matInfo.visualMaterialId,
                surfaceFinish: "gehobelt_4s",
                componentDefId: hardwareDefId,
                fastenerGroupId: runFgId,
              }),
              buildHexNutBRep({
                id: vNutBId,
                name: `Sechskantmutter M${rodDia} SW${swMm} (${matInfo.shortLabel})`,
                baseCenterWorld: addCadVec(pktBFloor, {
                  x: stackDirPos.x * washerH,
                  y: stackDirPos.y * washerH,
                  z: stackDirPos.z * washerH,
                }),
                extrudeDirWorld: stackDirPos,
                wrenchFlatsMm: swMm,
                heightMm: nutH,
                materialId: matInfo.visualMaterialId,
                surfaceFinish: "gehobelt_4s",
                componentDefId: hardwareDefId,
                fastenerGroupId: runFgId,
              })
            );
            createdHardwareCount += 5;

            // Stack identical standard DIN 125 washers cleanly inside each real air gap
            for (let gIdx = 0; gIdx < resolvedGapStacks.length; gIdx++) {
              const rg = resolvedGapStacks[gIdx];
              const startCentering = Math.max(0, (rg.gapMm - rg.stack.totalThicknessMm) * 0.5);
              let cursorCoord = rg.fromCoord + startCentering;
              for (let wIdx = 0; wIdx < rg.stack.orderedWashers.length; wIdx++) {
                const w = rg.stack.orderedWashers[wIdx];
                const vGapWId = `hw-gapw-${stamp}-${seq}-${gIdx}-${wIdx}`;
                visualIds.push(vGapWId);
                addedSolids.push(
                  makeLocalCylinder({
                    id: vGapWId,
                    name: `${w.label} (${matInfo.shortLabel})`,
                    camKind: "kontur",
                    centerWorld: makeRunPt(cursorCoord),
                    normalWorld: stackDirPos,
                    radiusMm: w.outerDiaMm * 0.5,
                    heightMm: Math.max(0.8, w.thicknessMm - 0.08),
                    isHole: false,
                    isThrough: false,
                    includeInCutlist: false,
                    materialId: matInfo.visualMaterialId,
                    surfaceFinish: "gehobelt_4s",
                    componentDefId: hardwareDefId,
                    fastenerGroupId: runFgId,
                  })
                );
                cursorCoord += w.thicknessMm;
                createdHardwareCount += 1;
              }
            }
          }

          const prov = buildProvenance(partCtxs, holeIds, visualIds);
          const subProvKey =
            subParts.length === rawOrdered.length
              ? conn.id
              : `${conn.id}__${subParts.map((p) => `${p.target.kind}:${p.target.id}`).join(",")}`;
          const gapSpecNote =
            totalAirGapMm > 1.5
              ? ` · ${resolvedGapStacks.length}× Spalt (${totalAirGapMm.toFixed(0)} mm)`
              : "";

          pushHardwareBom(
            "gewindestange",
            `Gewindestange M${rodDia} × ${rodEffectiveLen} mm (${matInfo.shortLabel})`,
            `${matInfo.label} · ${subParts.length} Balken · Durchg. Ø${clearDia.toFixed(1)} · Sackloch Ø${pocketDia.toFixed(0)} mm${gapSpecNote}`,
            1,
            prov,
            subProvKey,
            matInfo.id
          );
          // Same Fehr Braunwalder DIN 125 standard washer used both under nuts (2x) AND in all air gaps!
          pushHardwareBom(
            "unterlegscheibe",
            `Scheibe DIN 125 M${rodDia} (${stdWasher.dimLabel} ${matInfo.shortLabel})`,
            `DIN 125 / ISO 7089 · ${matInfo.label} (Mutter & Distanz)`,
            2 + totalSpacerWashersForRod,
            prov,
            subProvKey,
            matInfo.id
          );
          pushHardwareBom(
            "mutter",
            `Sechskantmutter M${rodDia} SW${swMm} (${matInfo.shortLabel})`,
            `DIN 934 · ${matInfo.label} · Stecknuss Ø${socketDia.toFixed(1)} mm`,
            2,
            prov,
            subProvKey,
            matInfo.id
          );
        }
      }
    }
  }
  if (skippedSpacedCount > 0) {
    warnings.push(
      `${skippedSpacedCount} Zone(n) mit Luftspalt wurden übersprungen (nur für Gewindestange verfügbar).`
    );
  }

  const mergedHardware = [...(curDoc.hardwareItems ?? []), ...addedHardwareBom];

  const docWithSolids: CadProjectDoc = {
    ...curDoc,
    solids: [...curDoc.solids, ...addedSolids],
    hardwareItems: mergedHardware,
  };
  const dedupedDoc = reconcileHardwareItemsWithDoc(
    deduplicateIdenticalComponentDefs(docWithSolids).doc
  );

  return {
    nextDoc: dedupedDoc,
    appliedConnections: activeConns.length,
    createdHoleCount,
    createdHardwareCount,
    warnings: Array.from(new Set(warnings)),
  };
}

export interface ScrewFitAssessment {
  preset: CadConnectorPreset;
  minEngagementMm: number;
  maxEngagementMm: number;
  minMarginToExitMm: number;
  protrudes: boolean;
  tooShort: boolean;
  summaryLabel: string;
}

/**
 * Evaluates how deep a countersunk screw engages into target wood parts and whether it protrudes out the back.
 */
export function evaluateScrewPresetFit(
  preset: CadConnectorPreset,
  connections: DetectedPartConnection[]
): ScrewFitAssessment {
  const active = connections.filter((c) => c.enabled && c.contactKind !== "spaced");
  const pool =
    active.length > 0
      ? active
      : connections.filter((c) => c.contactKind !== "spaced");
  if (pool.length === 0) {
    return {
      preset,
      minEngagementMm: 0,
      maxEngagementMm: 0,
      minMarginToExitMm: 0,
      protrudes: false,
      tooShort: false,
      summaryLabel: `${preset.label}`,
    };
  }
  let minEng = Infinity;
  let maxEng = -Infinity;
  let minMargin = Infinity;
  for (const conn of pool) {
    const useAAsHead = conn.reversed
      ? conn.defaultHeadSide !== "A"
      : conn.defaultHeadSide === "A";
    const headThick = useAAsHead ? conn.thicknessAMm : conn.thicknessBMm;
    const targetThick = useAAsHead ? conn.thicknessBMm : conn.thicknessAMm;
    const eng = preset.lengthMm - headThick;
    const margin = targetThick - eng;
    minEng = Math.min(minEng, eng);
    maxEng = Math.max(maxEng, eng);
    minMargin = Math.min(minMargin, margin);
  }
  const protrudes = minMargin < 0.5;
  const tooShort = minEng < 6;
  const engStr =
    Math.abs(maxEng - minEng) < 0.5
      ? `${minEng.toFixed(0)} mm im Holz`
      : `${minEng.toFixed(0)}–${maxEng.toFixed(0)} mm im Holz`;
  const statusTag = protrudes
    ? `ragt ${Math.abs(minMargin).toFixed(0)} mm durch!`
    : tooShort
    ? `zu kurz (${engStr})`
    : `${engStr} · ${minMargin.toFixed(0)} mm Rest`;
  return {
    preset,
    minEngagementMm: minEng,
    maxEngagementMm: maxEng,
    minMarginToExitMm: minMargin,
    protrudes,
    tooShort,
    summaryLabel: `${preset.label} — ${statusTag}`,
  };
}
