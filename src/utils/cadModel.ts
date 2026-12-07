export interface CadVec3 {
  x: number;
  y: number;
  z: number;
}

export interface CadVec2 {
  x: number;
  y: number;
}

export type CadMaterialId =
  | "eiche"
  | "eiche_rauch"
  | "eiche_weiss"
  | "nussbaum"
  | "nussbaum_ami"
  | "esche"
  | "esche_kern"
  | "ahorn"
  | "buche"
  | "kirsche"
  | "erle"
  | "birke_massiv"
  | "ulme"
  | "wenge"
  | "teak"
  | "mahagoni"
  | "fichte"
  | "laerche"
  | "kiefer"
  | "zirbe"
  | "birke_multiplex"
  | "dreischicht_fichte"
  | "osb"
  | "mdf"
  | "mdf_schwarz"
  | "dekorspan_weiss"
  | "dekorspan_anthrazit"
  | "alu"
  | "edelstahl"
  | "messing"
  | "stahl";

export type CadGrainStyle =
  | "eiche"
  | "esche"
  | "nuss"
  | "wenge"
  | "buche"
  | "nadelholz"
  | "fein"
  | "exot"
  | "multiplex"
  | "dreischicht"
  | "osb"
  | "metall"
  | "unifarbe";

export type CadGrainAxis = "auto" | "X" | "Y" | "Z" | "none";

export type CadSurfaceFinish =
  | "gehobelt_4s"
  | "roh"
  | "geschliffen_k180"
  | "geoelt"
  | "lackiert_seidenmatt"
  | "bekantet_abs";

export type CadCamKind =
  | "kontur"
  | "bohrung"
  | "sackloch"
  | "langloch"
  | "tasche"
  | "nut"
  | "schwalbenschwanz"
  | "saegeschnitt"
  | "bogen";

export type CadToolMode =
  | "select"
  | "line"
  | "rect"
  | "circle"
  | "arc"
  | "spiral"
  | "pushpull"
  | "followme"
  | "move"
  | "scale"
  | "rotate"
  | "mirror"
  | "axes"
  | "measure"
  | "dimension"
  | "paint"
  | "erase"
  | "orbit"
  | "pan";

export interface CadMaterialDef {
  id: CadMaterialId;
  label: string;
  category: "Hartholz" | "Weichholz" | "Plattenwerkstoff" | "Metall";
  baseHex: string;
  grainHex: string;
  endGrainHex?: string;
  grainStyle: CadGrainStyle;
  roughness: number;
  metalness: number;
  densityKgM3: number;
  woodGrain: boolean;
}

export const CAD_MATERIALS: Record<CadMaterialId, CadMaterialDef> = {
  eiche: {
    id: "eiche",
    label: "Eiche massiv",
    category: "Hartholz",
    baseHex: "#BE9260",
    grainHex: "#875D34",
    endGrainHex: "#9C7143",
    grainStyle: "eiche",
    roughness: 0.66,
    metalness: 0.0,
    densityKgM3: 690,
    woodGrain: true,
  },
  eiche_rauch: {
    id: "eiche_rauch",
    label: "Räuchereiche",
    category: "Hartholz",
    baseHex: "#5B4330",
    grainHex: "#362519",
    endGrainHex: "#443020",
    grainStyle: "eiche",
    roughness: 0.64,
    metalness: 0.0,
    densityKgM3: 700,
    woodGrain: true,
  },
  eiche_weiss: {
    id: "eiche_weiss",
    label: "Eiche gekalkt",
    category: "Hartholz",
    baseHex: "#D8C6AB",
    grainHex: "#B59E7E",
    endGrainHex: "#C2AD8E",
    grainStyle: "eiche",
    roughness: 0.62,
    metalness: 0.0,
    densityKgM3: 685,
    woodGrain: true,
  },
  nussbaum: {
    id: "nussbaum",
    label: "Nussbaum Europ.",
    category: "Hartholz",
    baseHex: "#7A543B",
    grainHex: "#4B2F1D",
    endGrainHex: "#593924",
    grainStyle: "nuss",
    roughness: 0.58,
    metalness: 0.0,
    densityKgM3: 640,
    woodGrain: true,
  },
  nussbaum_ami: {
    id: "nussbaum_ami",
    label: "Schwarznuss (Ami)",
    category: "Hartholz",
    baseHex: "#523828",
    grainHex: "#2B1B11",
    endGrainHex: "#3A2518",
    grainStyle: "nuss",
    roughness: 0.56,
    metalness: 0.0,
    densityKgM3: 650,
    woodGrain: true,
  },
  esche: {
    id: "esche",
    label: "Esche massiv",
    category: "Hartholz",
    baseHex: "#DFC9A4",
    grainHex: "#B69564",
    endGrainHex: "#C5A87A",
    grainStyle: "esche",
    roughness: 0.60,
    metalness: 0.0,
    densityKgM3: 690,
    woodGrain: true,
  },
  esche_kern: {
    id: "esche_kern",
    label: "Kernesche (Oliv)",
    category: "Hartholz",
    baseHex: "#C7A678",
    grainHex: "#7C5B37",
    endGrainHex: "#96734A",
    grainStyle: "esche",
    roughness: 0.61,
    metalness: 0.0,
    densityKgM3: 700,
    woodGrain: true,
  },
  ahorn: {
    id: "ahorn",
    label: "Ahorn massiv",
    category: "Hartholz",
    baseHex: "#ECD9BA",
    grainHex: "#CBAE83",
    endGrainHex: "#D7BE96",
    grainStyle: "fein",
    roughness: 0.54,
    metalness: 0.0,
    densityKgM3: 650,
    woodGrain: true,
  },
  buche: {
    id: "buche",
    label: "Buche gedämpft",
    category: "Hartholz",
    baseHex: "#D29B6E",
    grainHex: "#AD6F42",
    endGrainHex: "#BA8052",
    grainStyle: "buche",
    roughness: 0.60,
    metalness: 0.0,
    densityKgM3: 720,
    woodGrain: true,
  },
  kirsche: {
    id: "kirsche",
    label: "Kirschbaum",
    category: "Hartholz",
    baseHex: "#B66A46",
    grainHex: "#824024",
    endGrainHex: "#964F30",
    grainStyle: "fein",
    roughness: 0.55,
    metalness: 0.0,
    densityKgM3: 620,
    woodGrain: true,
  },
  erle: {
    id: "erle",
    label: "Erle massiv",
    category: "Hartholz",
    baseHex: "#CF8E64",
    grainHex: "#A6633D",
    endGrainHex: "#B5734C",
    grainStyle: "fein",
    roughness: 0.62,
    metalness: 0.0,
    densityKgM3: 550,
    woodGrain: true,
  },
  birke_massiv: {
    id: "birke_massiv",
    label: "Birke massiv",
    category: "Hartholz",
    baseHex: "#E8D3B0",
    grainHex: "#C7AB7E",
    endGrainHex: "#D4BA90",
    grainStyle: "fein",
    roughness: 0.58,
    metalness: 0.0,
    densityKgM3: 650,
    woodGrain: true,
  },
  ulme: {
    id: "ulme",
    label: "Ulme / Rüster",
    category: "Hartholz",
    baseHex: "#A9764E",
    grainHex: "#6E4426",
    endGrainHex: "#855635",
    grainStyle: "esche",
    roughness: 0.63,
    metalness: 0.0,
    densityKgM3: 680,
    woodGrain: true,
  },
  wenge: {
    id: "wenge",
    label: "Wenge",
    category: "Hartholz",
    baseHex: "#3C2B22",
    grainHex: "#1E140F",
    endGrainHex: "#2B1E17",
    grainStyle: "wenge",
    roughness: 0.62,
    metalness: 0.0,
    densityKgM3: 870,
    woodGrain: true,
  },
  teak: {
    id: "teak",
    label: "Teak",
    category: "Hartholz",
    baseHex: "#9F6E3D",
    grainHex: "#66401D",
    endGrainHex: "#7A4F26",
    grainStyle: "exot",
    roughness: 0.59,
    metalness: 0.0,
    densityKgM3: 670,
    woodGrain: true,
  },
  mahagoni: {
    id: "mahagoni",
    label: "Mahagoni / Sapeli",
    category: "Hartholz",
    baseHex: "#8C422B",
    grainHex: "#5B2212",
    endGrainHex: "#6E2D1B",
    grainStyle: "exot",
    roughness: 0.55,
    metalness: 0.0,
    densityKgM3: 640,
    woodGrain: true,
  },
  fichte: {
    id: "fichte",
    label: "Fichte / Tanne",
    category: "Weichholz",
    baseHex: "#EED6AE",
    grainHex: "#C9A26B",
    endGrainHex: "#D6B482",
    grainStyle: "nadelholz",
    roughness: 0.66,
    metalness: 0.0,
    densityKgM3: 470,
    woodGrain: true,
  },
  laerche: {
    id: "laerche",
    label: "Lärche",
    category: "Weichholz",
    baseHex: "#DBA66E",
    grainHex: "#A66B36",
    endGrainHex: "#B97D47",
    grainStyle: "nadelholz",
    roughness: 0.64,
    metalness: 0.0,
    densityKgM3: 590,
    woodGrain: true,
  },
  kiefer: {
    id: "kiefer",
    label: "Kiefer",
    category: "Weichholz",
    baseHex: "#E6BC82",
    grainHex: "#B88142",
    endGrainHex: "#C99557",
    grainStyle: "nadelholz",
    roughness: 0.65,
    metalness: 0.0,
    densityKgM3: 520,
    woodGrain: true,
  },
  zirbe: {
    id: "zirbe",
    label: "Zirbe / Arve",
    category: "Weichholz",
    baseHex: "#E7C594",
    grainHex: "#BC894D",
    endGrainHex: "#CC9C63",
    grainStyle: "nadelholz",
    roughness: 0.67,
    metalness: 0.0,
    densityKgM3: 430,
    woodGrain: true,
  },
  birke_multiplex: {
    id: "birke_multiplex",
    label: "Birke Multiplex",
    category: "Plattenwerkstoff",
    baseHex: "#E2C69F",
    grainHex: "#B9976B",
    endGrainHex: "#C7A67A",
    grainStyle: "multiplex",
    roughness: 0.62,
    metalness: 0.0,
    densityKgM3: 680,
    woodGrain: true,
  },
  dreischicht_fichte: {
    id: "dreischicht_fichte",
    label: "3-Schicht Fichte",
    category: "Plattenwerkstoff",
    baseHex: "#EAD2A6",
    grainHex: "#C5A06B",
    endGrainHex: "#D1AE79",
    grainStyle: "dreischicht",
    roughness: 0.65,
    metalness: 0.0,
    densityKgM3: 480,
    woodGrain: true,
  },
  osb: {
    id: "osb",
    label: "OSB / Grobspan",
    category: "Plattenwerkstoff",
    baseHex: "#CFA76E",
    grainHex: "#9E733E",
    endGrainHex: "#AF854E",
    grainStyle: "osb",
    roughness: 0.78,
    metalness: 0.0,
    densityKgM3: 640,
    woodGrain: true,
  },
  mdf: {
    id: "mdf",
    label: "MDF Roh / Grundiert",
    category: "Plattenwerkstoff",
    baseHex: "#B99E7A",
    grainHex: "#A18460",
    grainStyle: "unifarbe",
    roughness: 0.78,
    metalness: 0.0,
    densityKgM3: 750,
    woodGrain: false,
  },
  mdf_schwarz: {
    id: "mdf_schwarz",
    label: "MDF Schwarz",
    category: "Plattenwerkstoff",
    baseHex: "#2F343B",
    grainHex: "#1E2228",
    grainStyle: "unifarbe",
    roughness: 0.74,
    metalness: 0.0,
    densityKgM3: 760,
    woodGrain: false,
  },
  dekorspan_weiss: {
    id: "dekorspan_weiss",
    label: "Dekor Weiß Matt",
    category: "Plattenwerkstoff",
    baseHex: "#F1F3F5",
    grainHex: "#E2E6EA",
    grainStyle: "unifarbe",
    roughness: 0.45,
    metalness: 0.0,
    densityKgM3: 670,
    woodGrain: false,
  },
  dekorspan_anthrazit: {
    id: "dekorspan_anthrazit",
    label: "Dekor Anthrazit",
    category: "Plattenwerkstoff",
    baseHex: "#434A54",
    grainHex: "#313740",
    grainStyle: "unifarbe",
    roughness: 0.48,
    metalness: 0.0,
    densityKgM3: 670,
    woodGrain: false,
  },
  alu: {
    id: "alu",
    label: "Aluminium eloxiert",
    category: "Metall",
    baseHex: "#CBD5E1",
    grainHex: "#94A3B8",
    grainStyle: "metall",
    roughness: 0.30,
    metalness: 0.86,
    densityKgM3: 2700,
    woodGrain: false,
  },
  edelstahl: {
    id: "edelstahl",
    label: "Edelstahl gebürstet",
    category: "Metall",
    baseHex: "#B8C2CC",
    grainHex: "#8793A0",
    grainStyle: "metall",
    roughness: 0.26,
    metalness: 0.92,
    densityKgM3: 7900,
    woodGrain: false,
  },
  messing: {
    id: "messing",
    label: "Messing gebürstet",
    category: "Metall",
    baseHex: "#D4AF5A",
    grainHex: "#A68232",
    grainStyle: "metall",
    roughness: 0.28,
    metalness: 0.88,
    densityKgM3: 8500,
    woodGrain: false,
  },
  stahl: {
    id: "stahl",
    label: "Stahl blank / Beschlag",
    category: "Metall",
    baseHex: "#64748B",
    grainHex: "#475569",
    grainStyle: "metall",
    roughness: 0.36,
    metalness: 0.90,
    densityKgM3: 7850,
    woodGrain: false,
  },
};

export const CAD_SURFACE_FINISHES: Record<
  CadSurfaceFinish,
  { label: string; clearcoat: number; roughnessDelta: number }
> = {
  gehobelt_4s: {
    label: "4-seitig gehobelt (CNC-Längsseite schützen)",
    clearcoat: 0.08,
    roughnessDelta: -0.05,
  },
  roh: {
    label: "Roh / Sägerau",
    clearcoat: 0.0,
    roughnessDelta: 0.14,
  },
  geschliffen_k180: {
    label: "Geschliffen K180",
    clearcoat: 0.05,
    roughnessDelta: -0.08,
  },
  geoelt: {
    label: "Geölt (Natur)",
    clearcoat: 0.28,
    roughnessDelta: -0.14,
  },
  lackiert_seidenmatt: {
    label: "Lackiert (Seidenmatt)",
    clearcoat: 0.65,
    roughnessDelta: -0.22,
  },
  bekantet_abs: {
    label: "Bekantet 2 mm ABS",
    clearcoat: 0.25,
    roughnessDelta: -0.1,
  },
};

export interface CadSketchLine {
  id: string;
  kind: "line";
  name: string;
  camKind: CadCamKind;
  p1: CadVec3;
  p2: CadVec3;
  componentId?: string;
  componentDefId?: string;
  layerId?: string;
  hidden?: boolean;
}

/**
 * True analytical continuous 2D Archimedean spiral or 3D helix curve (no straight-line segments).
 */
export interface CadSketchSpiral {
  id: string;
  kind: "spiral";
  name: string;
  camKind: CadCamKind;
  center: CadVec3;
  normal: CadVec3;
  startPoint: CadVec3;
  startRadiusMm: number;
  endRadiusMm: number;
  turns: number;
  heightMm: number;
  ccw: boolean;
  componentDefId?: string;
  layerId?: string;
  hidden?: boolean;
}

export interface CadSketchRect {
  id: string;
  kind: "rect";
  name: string;
  camKind: CadCamKind;
  origin: CadVec3; // min-corner
  widthX: number;
  lengthY: number;
  normal: CadVec3; // (0,0,1) default
  uAxis?: CadVec3; // optional local U axis for vertical / 3D oriented rectangles
  vAxis?: CadVec3; // optional local V axis for vertical / 3D oriented rectangles
  widthU?: number; // extent along uAxis (signed or positive from origin)
  heightV?: number; // extent along vAxis
  componentId?: string;
  componentDefId?: string;
  hostComponentDefId?: string;
  hostSolidId?: string;
  materialId?: CadMaterialId;
  surfaceFinish?: CadSurfaceFinish;
  hasCustomMaterial?: boolean;
  grainAxis?: CadGrainAxis;
  layerId?: string;
  hidden?: boolean;
}

/**
 * True analytical circle (zero polygon segment approximation in CAD data, STEP AP214, DXF/DWG, and SKP ArcCurve).
 */
export interface CadSketchCircle {
  id: string;
  kind: "circle";
  name: string;
  camKind: CadCamKind;
  center: CadVec3;
  normal: CadVec3;
  radiusMm: number;
  componentId?: string;
  componentDefId?: string;
  hostComponentDefId?: string;
  hostSolidId?: string;
  layerId?: string;
  hidden?: boolean;
}

/**
 * True analytical circular arc (start -> end with exact center, radius, and angular sweep).
 */
export interface CadSketchArc {
  id: string;
  kind: "arc";
  name: string;
  camKind: CadCamKind;
  center: CadVec3;
  normal: CadVec3;
  radiusMm: number;
  startAngleRad: number;
  endAngleRad: number;
  p1: CadVec3;
  p2: CadVec3;
  midPoint: CadVec3;
  componentId?: string;
  componentDefId?: string;
  layerId?: string;
  hidden?: boolean;
}

export type CadProfileSegment =
  | { type: "line"; p1: CadVec2; p2: CadVec2 }
  | {
      type: "arc";
      center: CadVec2;
      radiusMm: number;
      startAngleRad: number;
      endAngleRad: number;
      ccw: boolean;
      p1: CadVec2;
      p2: CadVec2;
    };

export interface CadAnalyticalArcMeta {
  id: string;
  center: CadVec3;
  normal: CadVec3;
  radiusMm: number;
  startAngleRad: number;
  endAngleRad: number;
  p1: CadVec3;
  p2: CadVec3;
}

export interface CadBRepArcCurve extends CadAnalyticalArcMeta {
  vertexIndices: number[];
}

/**
 * SketchUp-style planar closed face (auto-created from closed lines/arcs or split by Intersect With Model).
 * Can be deleted independently without deleting its bounding lines/arcs!
 */
export interface CadSketchFace {
  id: string;
  kind: "face";
  name: string;
  camKind: CadCamKind;
  planeNormal: CadVec3;
  boundaryPoints: CadVec3[];
  holes?: CadVec3[][];
  edgeIds: string[]; // backing sketchLine / sketchArc IDs
  arcCurves?: CadAnalyticalArcMeta[];
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  hasCustomMaterial?: boolean;
  grainAxis?: CadGrainAxis;
  componentDefId?: string;
  hostComponentDefId?: string;
  hostSolidId?: string;
  layerId?: string;
  hidden?: boolean;
}

export interface CadFaceMaterialAssignment {
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
}

export interface CadSolidBox {
  id: string;
  kind: "box";
  name: string;
  camKind: CadCamKind;
  origin: CadVec3; // min-corner: minX, minY, minZ
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  isHole?: boolean;
  includeInCutlist?: boolean;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  hasCustomMaterial?: boolean;
  grainAxis?: CadGrainAxis;
  faceMaterials?: Record<string, CadFaceMaterialAssignment>;
  componentDefId?: string;
  fastenerGroupId?: string;
  layerId?: string;
  hidden?: boolean;
}

export interface CadSolidCylinder {
  id: string;
  kind: "cylinder";
  name: string;
  camKind: CadCamKind;
  center: CadVec3; // base center at start of extrusion
  normal: CadVec3; // unit axis direction (e.g. (0,0,1) or (1,0,0))
  radiusMm: number;
  heightMm: number; // positive extrusion length along normal
  isHole: boolean; // true = machined bore/hole in workpiece; false = positive boss/dowel
  isThrough: boolean;
  countersinkDiaMm?: number; // optional Senkung: Kopf-Ø an der Eintrittsfläche (nur bei Senkschraube)
  countersinkAngleDeg?: number; // optional Senkung-Winkel (Default 90°)
  clippedByHoleIds?: string[];
  includeInCutlist?: boolean;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  hasCustomMaterial?: boolean;
  componentDefId?: string;
  fastenerGroupId?: string;
  layerId?: string;
  hidden?: boolean;
}

export interface CadSolidExtrudedShape {
  id: string;
  kind: "extruded_shape";
  name: string;
  camKind: CadCamKind;
  zBottom: number;
  heightMm: number;
  segments: CadProfileSegment[];
  isHole?: boolean;
  includeInCutlist?: boolean;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  hasCustomMaterial?: boolean;
  grainAxis?: CadGrainAxis;
  componentDefId?: string;
  fastenerGroupId?: string;
  layerId?: string;
  hidden?: boolean;
}

export interface CadBRepFace {
  id: string;
  vertexIndices: number[];
  normal: CadVec3;
  holeLoops?: number[][]; // optional vertex index loops for cut regions
  surfaceGroupId?: string;
  surfaceKind?: "planar" | "fillet_cylindrical" | "fillet_spherical" | "cylindrical";
}

/**
 * Editable SketchUp-style polyhedral B-Rep solid supporting arbitrary moved edges, tilted faces, autofold, and surface intersections.
 */
export interface CadSolidBRep {
  id: string;
  kind: "brep";
  name: string;
  camKind: CadCamKind;
  vertices: CadVec3[];
  faces: CadBRepFace[];
  arcCurves?: CadBRepArcCurve[];
  isHole?: boolean;
  isIntersectionRemnant?: boolean;
  sourceCylinderId?: string;
  includeInCutlist?: boolean;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  hasCustomMaterial?: boolean;
  grainAxis?: CadGrainAxis;
  faceMaterials?: Record<string, CadFaceMaterialAssignment>;
  componentDefId?: string;
  fastenerGroupId?: string;
  layerId?: string;
  hidden?: boolean;
}

export type CadSolid =
  | CadSolidBox
  | CadSolidCylinder
  | CadSolidExtrudedShape
  | CadSolidBRep;

export interface CadComponentDef {
  id: string;
  definitionName: string;
  description: string;
  isGroup?: boolean;
  includeInCutlist?: boolean;
  materialId: CadMaterialId;
  surfaceFinish: CadSurfaceFinish;
  grainAxis: CadGrainAxis;
  oversizeLengthMm: number;
  oversizeWidthMm: number;
  oversizeThicknessMm: number;
}

export interface CadComponentAxes {
  xAxis: CadVec3;
  yAxis: CadVec3;
  zAxis: CadVec3;
}

export interface CadComponentInstance {
  id: string;
  definitionId: string;
  instanceName: string;
  offset: CadVec3; // translation in world space (mm)
  axes?: CadComponentAxes; // optional local orthonormal X/Y/Z axes in world space
  layerId?: string;
  hidden?: boolean;
}

export type CadPointAnchor =
  | {
      kind: "solid_vertex";
      solidId: string;
      vIdx: number;
      instanceId?: string;
      componentDefId?: string;
    }
  | {
      kind: "solid_edge_t";
      solidId: string;
      vIdxA: number;
      vIdxB: number;
      t: number;
      instanceId?: string;
      componentDefId?: string;
    }
  | {
      kind: "solid_box_ratio";
      solidId: string;
      rx: number;
      ry: number;
      rz: number;
      instanceId?: string;
      componentDefId?: string;
    }
  | {
      kind: "cylinder_center";
      solidId: string;
      end: "base" | "top";
      instanceId?: string;
      componentDefId?: string;
    }
  | {
      kind: "sketch_line_pt";
      lineId: string;
      end: "p1" | "p2" | "mid";
      instanceId?: string;
      componentDefId?: string;
    }
  | {
      kind: "sketch_circle_center";
      circleId: string;
      instanceId?: string;
      componentDefId?: string;
    }
  | {
      kind: "sketch_arc_pt";
      arcId: string;
      end: "p1" | "p2" | "center";
      instanceId?: string;
      componentDefId?: string;
    }
  | {
      kind: "sketch_spiral_pt";
      spiralId: string;
      end: "start" | "end" | "center";
      instanceId?: string;
      componentDefId?: string;
    };

export interface CadTapeDimension {
  id: string;
  p1: CadVec3;
  p2: CadVec3;
  distanceMm: number;
  offsetVec?: CadVec3;
  kind?: "tape" | "dimension";
  p1Anchor?: CadPointAnchor;
  p2Anchor?: CadPointAnchor;
  componentDefId?: string;
  layerId?: string;
  hidden?: boolean;
}

export type CadFastenerMaterialGrade = "A2" | "A4" | "verzinkt";

export interface CadHardwareBomItem {
  id: string;
  category:
    | "senkschraube"
    | "duebel"
    | "lamello"
    | "minifix"
    | "schwalbenschwanz"
    | "gewindestange"
    | "unterlegscheibe"
    | "mutter"
    | "sonstiges";
  name: string;
  spec: string;
  quantity: number;
  materialGrade?: CadFastenerMaterialGrade;
  linkedDefIds?: string[];
  linkedInstanceIds?: string[];
  linkedSolidIds?: string[];
  linkedHoleIds?: string[];
  linkedVisualIds?: string[];
}

export const DEFAULT_CAD_LAYER_ID = "layer-default";

export interface CadLayer {
  id: string;
  name: string;
  visible: boolean;
  color?: string;
}

export interface CadProjectDoc {
  projectName: string;
  sketchLines: CadSketchLine[];
  sketchRects: CadSketchRect[];
  sketchCircles: CadSketchCircle[];
  sketchArcs: CadSketchArc[];
  sketchSpirals?: CadSketchSpiral[];
  sketchFaces: CadSketchFace[];
  solids: CadSolid[];
  componentDefs: CadComponentDef[];
  componentInstances: CadComponentInstance[];
  dimensions: CadTapeDimension[];
  hardwareItems?: CadHardwareBomItem[];
  layers?: CadLayer[];
  activeLayerId?: string;
}

export type CadSelection =
  | { type: "solid"; id: string }
  | { type: "solid_edge"; solidId: string; vIdxA: number; vIdxB: number; instanceId?: string }
  | { type: "solid_arc"; solidId: string; arcId: string; instanceId?: string }
  | { type: "solid_face"; solidId: string; faceId: string; instanceId?: string }
  | { type: "sketch_line"; id: string }
  | { type: "sketch_rect"; id: string }
  | { type: "sketch_circle"; id: string }
  | { type: "sketch_arc"; id: string }
  | { type: "sketch_spiral"; id: string }
  | { type: "sketch_face"; id: string }
  | { type: "instance"; id: string }
  | { type: "dimension"; id: string }
  | null;

export function formatMmLabel(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

export function suggestCamFeatureName(
  camKind: CadCamKind,
  opts: {
    diameterMm?: number;
    depthMm?: number;
    widthMm?: number;
    lengthMm?: number;
    radiusMm?: number;
  }
): string {
  const diaStr =
    opts.diameterMm !== undefined ? `${formatMmLabel(opts.diameterMm)}mm` : "10mm";
  switch (camKind) {
    case "bohrung":
      return `${diaStr} Bohrung`;
    case "sackloch":
      return opts.depthMm
        ? `${diaStr} Sackloch T${formatMmLabel(opts.depthMm)}`
        : `${diaStr} Sackloch`;
    case "langloch":
      return opts.widthMm && opts.lengthMm
        ? `Langloch ${formatMmLabel(opts.widthMm)}x${formatMmLabel(opts.lengthMm)}`
        : "Langloch";
    case "tasche":
      return opts.depthMm ? `Tasche T${formatMmLabel(opts.depthMm)}` : "Tasche";
    case "nut":
      return opts.widthMm ? `Nut B${formatMmLabel(opts.widthMm)}` : "Nut";
    case "schwalbenschwanz":
      return "Schwalbenschwanz";
    case "saegeschnitt":
      return "Saegeschnitt";
    case "bogen":
      return opts.radiusMm
        ? `Bogen R${formatMmLabel(opts.radiusMm)}`
        : "Stirnbogen";
    case "kontur":
    default:
      return "Aussenkontur";
  }
}

/**
 * Computes an exact analytical circular arc passing through start p1, end p2, and bulge point pBulge
 * in the horizontal XY (Z=const) plane or vertical plane defined by normal.
 */
export function cadOrthonormalBasis(normalRaw: CadVec3): {
  n: CadVec3;
  u: CadVec3;
  v: CadVec3;
} {
  const len = Math.hypot(normalRaw.x, normalRaw.y, normalRaw.z) || 1;
  const n = { x: normalRaw.x / len, y: normalRaw.y / len, z: normalRaw.z / len };
  let u: CadVec3;
  let v: CadVec3;
  if (Math.abs(n.z) >= 0.99) {
    u = { x: 1, y: 0, z: 0 };
    v = { x: 0, y: n.z >= 0 ? 1 : -1, z: 0 };
  } else if (Math.abs(n.x) >= 0.99) {
    u = { x: 0, y: n.x >= 0 ? 1 : -1, z: 0 };
    v = { x: 0, y: 0, z: 1 };
  } else if (Math.abs(n.y) >= 0.99) {
    u = { x: n.y >= 0 ? -1 : 1, y: 0, z: 0 };
    v = { x: 0, y: 0, z: 1 };
  } else {
    const ref = Math.abs(n.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
    const cx = ref.y * n.z - ref.z * n.y;
    const cy = ref.z * n.x - ref.x * n.z;
    const cz = ref.x * n.y - ref.y * n.x;
    const cl = Math.hypot(cx, cy, cz) || 1;
    u = { x: cx / cl, y: cy / cl, z: cz / cl };
    const vx = n.y * u.z - n.z * u.y;
    const vy = n.z * u.x - n.x * u.z;
    const vz = n.x * u.y - n.y * u.x;
    const vl = Math.hypot(vx, vy, vz) || 1;
    v = { x: vx / vl, y: vy / vl, z: vz / vl };
  }
  return { n, u, v };
}

export const IDENTITY_COMPONENT_AXES: CadComponentAxes = {
  xAxis: { x: 1, y: 0, z: 0 },
  yAxis: { x: 0, y: 1, z: 0 },
  zAxis: { x: 0, y: 0, z: 1 },
};

function normVec3(v: CadVec3, fallback: CadVec3): CadVec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-9) return { ...fallback };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function normalizeComponentAxes(axes?: CadComponentAxes): CadComponentAxes {
  if (!axes) {
    return {
      xAxis: { ...IDENTITY_COMPONENT_AXES.xAxis },
      yAxis: { ...IDENTITY_COMPONENT_AXES.yAxis },
      zAxis: { ...IDENTITY_COMPONENT_AXES.zAxis },
    };
  }
  const x = normVec3(axes.xAxis, IDENTITY_COMPONENT_AXES.xAxis);
  const dotXY = axes.yAxis.x * x.x + axes.yAxis.y * x.y + axes.yAxis.z * x.z;
  const yRaw: CadVec3 = {
    x: axes.yAxis.x - x.x * dotXY,
    y: axes.yAxis.y - x.y * dotXY,
    z: axes.yAxis.z - x.z * dotXY,
  };
  let y = normVec3(yRaw, IDENTITY_COMPONENT_AXES.yAxis);
  if (Math.hypot(yRaw.x, yRaw.y, yRaw.z) < 1e-6) {
    const ref = Math.abs(x.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
    y = normVec3(
      {
        x: ref.y * x.z - ref.z * x.y,
        y: ref.z * x.x - ref.x * x.z,
        z: ref.x * x.y - ref.y * x.x,
      },
      IDENTITY_COMPONENT_AXES.yAxis
    );
  }
  const crossXY: CadVec3 = {
    x: x.y * y.z - x.z * y.y,
    y: x.z * y.x - x.x * y.z,
    z: x.x * y.y - x.y * y.x,
  };
  const rawZ = normVec3(axes.zAxis, crossXY);
  const zSign =
    crossXY.x * rawZ.x + crossXY.y * rawZ.y + crossXY.z * rawZ.z < 0 ? -1 : 1;
  const z = normVec3(
    { x: crossXY.x * zSign, y: crossXY.y * zSign, z: crossXY.z * zSign },
    IDENTITY_COMPONENT_AXES.zAxis
  );
  return { xAxis: x, yAxis: y, zAxis: z };
}

export function isComponentAxesMirrored(axes?: CadComponentAxes): boolean {
  if (!axes) return false;
  const n = normalizeComponentAxes(axes);
  const crossXY = {
    x: n.xAxis.y * n.yAxis.z - n.xAxis.z * n.yAxis.y,
    y: n.xAxis.z * n.yAxis.x - n.xAxis.x * n.yAxis.z,
    z: n.xAxis.x * n.yAxis.y - n.xAxis.y * n.yAxis.x,
  };
  return (
    crossXY.x * n.zAxis.x + crossXY.y * n.zAxis.y + crossXY.z * n.zAxis.z < -1e-4
  );
}

export function mirrorPointAcrossPlane(
  pt: CadVec3,
  origin: CadVec3,
  normalUnit: CadVec3
): CadVec3 {
  const n = normVec3(normalUnit, { x: 1, y: 0, z: 0 });
  const d =
    (pt.x - origin.x) * n.x + (pt.y - origin.y) * n.y + (pt.z - origin.z) * n.z;
  return {
    x: pt.x - 2 * d * n.x,
    y: pt.y - 2 * d * n.y,
    z: pt.z - 2 * d * n.z,
  };
}

export function mirrorDirAcrossPlane(dir: CadVec3, normalUnit: CadVec3): CadVec3 {
  const n = normVec3(normalUnit, { x: 1, y: 0, z: 0 });
  const d = dir.x * n.x + dir.y * n.y + dir.z * n.z;
  return {
    x: dir.x - 2 * d * n.x,
    y: dir.y - 2 * d * n.y,
    z: dir.z - 2 * d * n.z,
  };
}

export function mirrorComponentAxesAcrossPlane(
  axes: CadComponentAxes | undefined,
  normalUnit: CadVec3
): CadComponentAxes {
  const base = normalizeComponentAxes(axes);
  const n = normVec3(normalUnit, { x: 1, y: 0, z: 0 });
  return normalizeComponentAxes({
    xAxis: mirrorDirAcrossPlane(base.xAxis, n),
    yAxis: mirrorDirAcrossPlane(base.yAxis, n),
    zAxis: mirrorDirAcrossPlane(base.zAxis, n),
  });
}

export function isIdentityComponentAxes(axes?: CadComponentAxes): boolean {
  if (!axes) return true;
  const n = normalizeComponentAxes(axes);
  return (
    Math.abs(n.xAxis.x - 1) < 1e-5 &&
    Math.abs(n.xAxis.y) < 1e-5 &&
    Math.abs(n.xAxis.z) < 1e-5 &&
    Math.abs(n.yAxis.x) < 1e-5 &&
    Math.abs(n.yAxis.y - 1) < 1e-5 &&
    Math.abs(n.yAxis.z) < 1e-5 &&
    Math.abs(n.zAxis.x) < 1e-5 &&
    Math.abs(n.zAxis.y) < 1e-5 &&
    Math.abs(n.zAxis.z - 1) < 1e-5
  );
}

export function compDirToWorld(dir: CadVec3, axes?: CadComponentAxes): CadVec3 {
  if (!axes) return { ...dir };
  return {
    x: axes.xAxis.x * dir.x + axes.yAxis.x * dir.y + axes.zAxis.x * dir.z,
    y: axes.xAxis.y * dir.x + axes.yAxis.y * dir.y + axes.zAxis.y * dir.z,
    z: axes.xAxis.z * dir.x + axes.yAxis.z * dir.y + axes.zAxis.z * dir.z,
  };
}

export function compDirToLocal(dir: CadVec3, axes?: CadComponentAxes): CadVec3 {
  if (!axes) return { ...dir };
  return {
    x: dir.x * axes.xAxis.x + dir.y * axes.xAxis.y + dir.z * axes.xAxis.z,
    y: dir.x * axes.yAxis.x + dir.y * axes.yAxis.y + dir.z * axes.yAxis.z,
    z: dir.x * axes.zAxis.x + dir.y * axes.zAxis.y + dir.z * axes.zAxis.z,
  };
}

export function compLocalToWorld(
  pt: CadVec3,
  offset: CadVec3,
  axes?: CadComponentAxes
): CadVec3 {
  if (!axes) {
    return { x: pt.x + offset.x, y: pt.y + offset.y, z: pt.z + offset.z };
  }
  const w = compDirToWorld(pt, axes);
  return { x: w.x + offset.x, y: w.y + offset.y, z: w.z + offset.z };
}

export function compWorldToLocal(
  pt: CadVec3,
  offset: CadVec3,
  axes?: CadComponentAxes
): CadVec3 {
  const rel = { x: pt.x - offset.x, y: pt.y - offset.y, z: pt.z - offset.z };
  return compDirToLocal(rel, axes);
}

function rodriguesRotateVec(v: CadVec3, k: CadVec3, angleRad: number): CadVec3 {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const dot = k.x * v.x + k.y * v.y + k.z * v.z;
  const cx = k.y * v.z - k.z * v.y;
  const cy = k.z * v.x - k.x * v.z;
  const cz = k.x * v.y - k.y * v.x;
  return {
    x: v.x * cos + cx * sin + k.x * dot * (1 - cos),
    y: v.y * cos + cy * sin + k.y * dot * (1 - cos),
    z: v.z * cos + cz * sin + k.z * dot * (1 - cos),
  };
}

export function rotateComponentAxes(
  axes: CadComponentAxes | undefined,
  axisUnit: CadVec3,
  angleRad: number
): CadComponentAxes {
  const base = normalizeComponentAxes(axes);
  const k = normVec3(axisUnit, { x: 0, y: 0, z: 1 });
  return normalizeComponentAxes({
    xAxis: rodriguesRotateVec(base.xAxis, k, angleRad),
    yAxis: rodriguesRotateVec(base.yAxis, k, angleRad),
    zAxis: rodriguesRotateVec(base.zAxis, k, angleRad),
  });
}

export function realignAxesFromOriginXY(
  origin: CadVec3,
  xPoint: CadVec3,
  yPoint: CadVec3
): CadComponentAxes | null {
  const dx = { x: xPoint.x - origin.x, y: xPoint.y - origin.y, z: xPoint.z - origin.z };
  if (Math.hypot(dx.x, dx.y, dx.z) < 0.2) return null;
  const xAxis = normVec3(dx, { x: 1, y: 0, z: 0 });
  const dyRaw = { x: yPoint.x - origin.x, y: yPoint.y - origin.y, z: yPoint.z - origin.z };
  const dot = dyRaw.x * xAxis.x + dyRaw.y * xAxis.y + dyRaw.z * xAxis.z;
  const dyOrth = {
    x: dyRaw.x - xAxis.x * dot,
    y: dyRaw.y - xAxis.y * dot,
    z: dyRaw.z - xAxis.z * dot,
  };
  if (Math.hypot(dyOrth.x, dyOrth.y, dyOrth.z) < 0.2) return null;
  const yAxis = normVec3(dyOrth, { x: 0, y: 1, z: 0 });
  return normalizeComponentAxes({
    xAxis,
    yAxis,
    zAxis: {
      x: xAxis.y * yAxis.z - xAxis.z * yAxis.y,
      y: xAxis.z * yAxis.x - xAxis.x * yAxis.z,
      z: xAxis.x * yAxis.y - xAxis.y * yAxis.x,
    },
  });
}

/**
 * Computes an exact analytical circular arc passing through start p1, end p2, and bulge point pBulge
 * in any planar orientation defined by `normal`.
 */
export function computeAnalyticalArcFrom3Points(
  p1: CadVec3,
  p2: CadVec3,
  pBulge: CadVec3,
  normal: CadVec3 = { x: 0, y: 0, z: 1 }
): {
  center: CadVec3;
  radiusMm: number;
  startAngleRad: number;
  endAngleRad: number;
  midPoint: CadVec3;
  ccw: boolean;
} | null {
  const { n, u, v } = cadOrthonormalBasis(normal);
  const to2D = (p: CadVec3): CadVec2 => {
    const dx = p.x - p1.x;
    const dy = p.y - p1.y;
    const dz = p.z - p1.z;
    return {
      x: dx * u.x + dy * u.y + dz * u.z,
      y: dx * v.x + dy * v.y + dz * v.z,
    };
  };
  const from2D = (pt: CadVec2): CadVec3 => ({
    x: p1.x + u.x * pt.x + v.x * pt.y,
    y: p1.y + u.y * pt.x + v.y * pt.y,
    z: p1.z + u.z * pt.x + v.z * pt.y,
  });

  const a = to2D(p1);
  const b = to2D(p2);
  const c = to2D(pBulge);

  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-4) {
    return null;
  }

  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;

  const ux = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const uy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;

  const radiusMm = Math.hypot(a.x - ux, a.y - uy);
  if (!Number.isFinite(radiusMm) || radiusMm < 0.2 || radiusMm > 50000) {
    return null;
  }

  const startAngleRad = Math.atan2(a.y - uy, a.x - ux);
  let endAngleRad = Math.atan2(b.y - uy, b.x - ux);
  const midAngleRaw = Math.atan2(c.y - uy, c.x - ux);

  const normAng = (ang: number) => {
    let r = ang % (Math.PI * 2);
    if (r < 0) r += Math.PI * 2;
    return r;
  };

  const sN = normAng(startAngleRad);
  const eN = normAng(endAngleRad);
  const mN = normAng(midAngleRaw);

  const ccwDelta = (from: number, to: number) => {
    let diff = to - from;
    if (diff < 0) diff += Math.PI * 2;
    return diff;
  };

  const ccw = ccwDelta(sN, mN) < ccwDelta(sN, eN);
  if (ccw) {
    endAngleRad = startAngleRad + ccwDelta(sN, eN);
  } else {
    const cwSweep = ccwDelta(eN, sN);
    endAngleRad = startAngleRad - cwSweep;
  }

  const midAngle = (startAngleRad + endAngleRad) / 2;
  const mid2D = {
    x: ux + radiusMm * Math.cos(midAngle),
    y: uy + radiusMm * Math.sin(midAngle),
  };

  void n;
  return {
    center: from2D({ x: ux, y: uy }),
    radiusMm,
    startAngleRad,
    endAngleRad,
    midPoint: from2D(mid2D),
    ccw,
  };
}

/**
 * Computes a SketchUp-style Center-Radius Arc from `center`, start point `pStart` (defines radius),
 * and end direction `pEndTarget` (or optional explicit signed sweep angle in radians).
 */
export function computeAnalyticalArcFromCenterStartEnd(
  center: CadVec3,
  pStart: CadVec3,
  pEndTarget: CadVec3,
  normal: CadVec3 = { x: 0, y: 0, z: 1 },
  sweepRadOverride?: number
): {
  center: CadVec3;
  p1: CadVec3;
  p2: CadVec3;
  radiusMm: number;
  startAngleRad: number;
  endAngleRad: number;
  midPoint: CadVec3;
  ccw: boolean;
} | null {
  const { u, v } = cadOrthonormalBasis(normal);
  const to2D = (p: CadVec3): CadVec2 => {
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    const dz = p.z - center.z;
    return {
      x: dx * u.x + dy * u.y + dz * u.z,
      y: dx * v.x + dy * v.y + dz * v.z,
    };
  };
  const from2D = (pt: CadVec2): CadVec3 => ({
    x: center.x + u.x * pt.x + v.x * pt.y,
    y: center.y + u.y * pt.x + v.y * pt.y,
    z: center.z + u.z * pt.x + v.z * pt.y,
  });

  const s2 = to2D(pStart);
  const radiusMm = Math.hypot(s2.x, s2.y);
  if (!Number.isFinite(radiusMm) || radiusMm < 0.2 || radiusMm > 50000) {
    return null;
  }

  const startAngleRad = Math.atan2(s2.y, s2.x);
  let endAngleRad = startAngleRad;

  if (typeof sweepRadOverride === "number" && Math.abs(sweepRadOverride) > 1e-4) {
    endAngleRad = startAngleRad + sweepRadOverride;
  } else {
    const e2 = to2D(pEndTarget);
    if (Math.hypot(e2.x, e2.y) < 0.2) return null;
    const rawEnd = Math.atan2(e2.y, e2.x);
    let diff = rawEnd - startAngleRad;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < 1e-4) return null;
    endAngleRad = startAngleRad + diff;
  }

  const midAngle = (startAngleRad + endAngleRad) * 0.5;
  return {
    center: { ...center },
    p1: from2D({ x: radiusMm * Math.cos(startAngleRad), y: radiusMm * Math.sin(startAngleRad) }),
    p2: from2D({ x: radiusMm * Math.cos(endAngleRad), y: radiusMm * Math.sin(endAngleRad) }),
    radiusMm,
    startAngleRad,
    endAngleRad,
    midPoint: from2D({ x: radiusMm * Math.cos(midAngle), y: radiusMm * Math.sin(midAngle) }),
    ccw: endAngleRad >= startAngleRad,
  };
}

/**
 * Computes an exact circular arc starting at `pStart` strictly tangential to unit direction `tangentDir`
 * and passing through `pEnd` in plane `normal`.
 */
export function computeAnalyticalTangentArc(
  pStart: CadVec3,
  tangentDir: CadVec3,
  pEnd: CadVec3,
  normal: CadVec3 = { x: 0, y: 0, z: 1 }
): {
  center: CadVec3;
  p1: CadVec3;
  p2: CadVec3;
  radiusMm: number;
  startAngleRad: number;
  endAngleRad: number;
  midPoint: CadVec3;
  ccw: boolean;
} | null {
  const { n, u, v } = cadOrthonormalBasis(normal);
  // Project tangentDir onto active plane
  const tProjDotN = tangentDir.x * n.x + tangentDir.y * n.y + tangentDir.z * n.z;
  const tx = tangentDir.x - n.x * tProjDotN;
  const ty = tangentDir.y - n.y * tProjDotN;
  const tz = tangentDir.z - n.z * tProjDotN;
  const tLen = Math.hypot(tx, ty, tz);
  if (tLen < 1e-4) return null;
  const T: CadVec3 = { x: tx / tLen, y: ty / tLen, z: tz / tLen };
  // B = n × T
  const B: CadVec3 = {
    x: n.y * T.z - n.z * T.y,
    y: n.z * T.x - n.x * T.z,
    z: n.x * T.y - n.y * T.x,
  };

  const dx = pEnd.x - pStart.x;
  const dy = pEnd.y - pStart.y;
  const dz = pEnd.z - pStart.z;
  const dt = dx * T.x + dy * T.y + dz * T.z;
  const db = dx * B.x + dy * B.y + dz * B.z;

  if (Math.abs(db) < 0.15) return null;
  const rSigned = (dt * dt + db * db) / (2 * db);
  const radiusMm = Math.abs(rSigned);
  if (!Number.isFinite(radiusMm) || radiusMm < 0.2 || radiusMm > 50000) {
    return null;
  }

  const center: CadVec3 = {
    x: pStart.x + B.x * rSigned,
    y: pStart.y + B.y * rSigned,
    z: pStart.z + B.z * rSigned,
  };

  const to2D = (p: CadVec3): CadVec2 => {
    const rx = p.x - center.x;
    const ry = p.y - center.y;
    const rz = p.z - center.z;
    return {
      x: rx * u.x + ry * u.y + rz * u.z,
      y: rx * v.x + ry * v.y + rz * v.z,
    };
  };
  const from2D = (pt: CadVec2): CadVec3 => ({
    x: center.x + u.x * pt.x + v.x * pt.y,
    y: center.y + u.y * pt.x + v.y * pt.y,
    z: center.z + u.z * pt.x + v.z * pt.y,
  });

  const a2 = to2D(pStart);
  const b2 = to2D(pEnd);
  const startAngleRad = Math.atan2(a2.y, a2.x);
  const rawEnd = Math.atan2(b2.y, b2.x);

  // Tangent direction for increasing angle (CCW in u,v) at startAngleRad
  const ccwTanVec: CadVec3 = {
    x: -Math.sin(startAngleRad) * u.x + Math.cos(startAngleRad) * v.x,
    y: -Math.sin(startAngleRad) * u.y + Math.cos(startAngleRad) * v.y,
    z: -Math.sin(startAngleRad) * u.z + Math.cos(startAngleRad) * v.z,
  };
  const ccw = ccwTanVec.x * T.x + ccwTanVec.y * T.y + ccwTanVec.z * T.z >= 0;

  const normAng = (ang: number) => {
    let r = ang % (Math.PI * 2);
    if (r < 0) r += Math.PI * 2;
    return r;
  };
  const sN = normAng(startAngleRad);
  const eN = normAng(rawEnd);

  let endAngleRad: number;
  if (ccw) {
    let delta = eN - sN;
    if (delta <= 1e-5) delta += Math.PI * 2;
    endAngleRad = startAngleRad + delta;
  } else {
    let delta = sN - eN;
    if (delta <= 1e-5) delta += Math.PI * 2;
    endAngleRad = startAngleRad - delta;
  }

  const midAngle = (startAngleRad + endAngleRad) * 0.5;
  return {
    center,
    p1: from2D({ x: radiusMm * Math.cos(startAngleRad), y: radiusMm * Math.sin(startAngleRad) }),
    p2: from2D({ x: radiusMm * Math.cos(endAngleRad), y: radiusMm * Math.sin(endAngleRad) }),
    radiusMm,
    startAngleRad,
    endAngleRad,
    midPoint: from2D({ x: radiusMm * Math.cos(midAngle), y: radiusMm * Math.sin(midAngle) }),
    ccw,
  };
}

export function getSolidLocalBounds(s: CadSolid): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
} {
  if (s.kind === "box") {
    return {
      minX: s.origin.x,
      maxX: s.origin.x + s.sizeX,
      minY: s.origin.y,
      maxY: s.origin.y + s.sizeY,
      minZ: s.origin.z,
      maxZ: s.origin.z + s.sizeZ,
    };
  }
  if (s.kind === "brep") {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const v of s.vertices) {
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
      minZ = Math.min(minZ, v.z);
      maxZ = Math.max(maxZ, v.z);
    }
    if (!Number.isFinite(minX)) {
      return { minX: 0, maxX: 100, minY: 0, maxY: 100, minZ: 0, maxZ: 45 };
    }
    return { minX, maxX, minY, maxY, minZ, maxZ };
  }
  if (s.kind === "cylinder") {
    const endX = s.center.x + s.normal.x * s.heightMm;
    const endY = s.center.y + s.normal.y * s.heightMm;
    const endZ = s.center.z + s.normal.z * s.heightMm;
    const rx = Math.abs(s.normal.x) > 0.9 ? 0 : s.radiusMm;
    const ry = Math.abs(s.normal.y) > 0.9 ? 0 : s.radiusMm;
    const rz = Math.abs(s.normal.z) > 0.9 ? 0 : s.radiusMm;
    return {
      minX: Math.min(s.center.x, endX) - rx,
      maxX: Math.max(s.center.x, endX) + rx,
      minY: Math.min(s.center.y, endY) - ry,
      maxY: Math.max(s.center.y, endY) + ry,
      minZ: Math.min(s.center.z, endZ) - rz,
      maxZ: Math.max(s.center.z, endZ) + rz,
    };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const seg of s.segments) {
    if (seg.type === "line") {
      minX = Math.min(minX, seg.p1.x, seg.p2.x);
      maxX = Math.max(maxX, seg.p1.x, seg.p2.x);
      minY = Math.min(minY, seg.p1.y, seg.p2.y);
      maxY = Math.max(maxY, seg.p1.y, seg.p2.y);
    } else {
      minX = Math.min(minX, seg.p1.x, seg.p2.x);
      maxX = Math.max(maxX, seg.p1.x, seg.p2.x);
      minY = Math.min(minY, seg.p1.y, seg.p2.y);
      maxY = Math.max(maxY, seg.p1.y, seg.p2.y);
      for (let i = 0; i <= 16; i++) {
        const a =
          seg.startAngleRad +
          ((seg.endAngleRad - seg.startAngleRad) * i) / 16;
        const px = seg.center.x + seg.radiusMm * Math.cos(a);
        const py = seg.center.y + seg.radiusMm * Math.sin(a);
        minX = Math.min(minX, px);
        maxX = Math.max(maxX, px);
        minY = Math.min(minY, py);
        maxY = Math.max(maxY, py);
      }
    }
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 100;
    minY = 0;
    maxY = 100;
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ: s.zBottom,
    maxZ: s.zBottom + s.heightMm,
  };
}

export interface CutlistRow {
  pos: number;
  definitionId: string;
  componentName: string;
  itemKind: "component" | "group" | "loose";
  description: string;
  quantity: number;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  roughLengthMm: number;
  roughWidthMm: number;
  roughThicknessMm: number;
  materialLabel: string;
  materialCategory: string;
  surfaceFinishLabel: string;
  grainAxis: string;
  areaPerPieceM2: number;
  totalAreaM2: number;
  volumeTotalDm3: number;
  camFeaturesSummary: string;
}

export interface CutlistMaterialSummary {
  materialLabel: string;
  thicknessMm: number;
  totalPieces: number;
  totalLengthMeters: number;
  totalAreaM2: number;
  totalVolumeDm3: number;
}

export interface CutlistReport {
  rows: CutlistRow[];
  hardwareRows: CadHardwareBomItem[];
  materialSummaries: CutlistMaterialSummary[];
  totalPartCount: number;
  totalHardwareCount: number;
  totalAreaM2: number;
  totalVolumeDm3: number;
}

export function generateCutlistReport(doc: CadProjectDoc): CutlistReport {
  type PendingCutlistEntry = Omit<CutlistRow, "pos"> & {
    mergeKey: string;
    baseNames: string[];
    featureSet: Set<string>;
  };

  const pendingEntries: PendingCutlistEntry[] = [];

  const q5 = (v: number): string => (Math.round(v * 2) / 2).toFixed(1);

  const solidGeomSig = (s: CadSolid): string => {
    const b = getSolidLocalBounds(s);
    const dims = [
      Math.max(0.1, b.maxX - b.minX),
      Math.max(0.1, b.maxY - b.minY),
      Math.max(0.1, b.maxZ - b.minZ),
    ]
      .sort((a, c) => a - c)
      .map(q5)
      .join("x");
    if (s.kind === "cylinder") {
      return `cyl:${s.camKind}:${s.isHole ? "H" : "S"}:${s.isThrough ? "T" : "B"}:r${q5(s.radiusMm)}:h${q5(s.heightMm)}`;
    }
    if (s.kind === "brep") {
      const edgeLens: number[] = [];
      const seenE = new Set<string>();
      const bevelAngles = new Set<string>();
      for (const f of s.faces) {
        const axMax = Math.max(Math.abs(f.normal.x), Math.abs(f.normal.y), Math.abs(f.normal.z));
        if (axMax > 0.01 && axMax < 0.996) {
          const deg = Math.round((Math.acos(Math.min(1, axMax)) * 180) / Math.PI * 2) / 2;
          bevelAngles.add(deg.toFixed(1));
        }
        const m = f.vertexIndices.length;
        for (let k = 0; k < m; k++) {
          const a = f.vertexIndices[k];
          const b = f.vertexIndices[(k + 1) % m];
          const ek = a < b ? `${a}_${b}` : `${b}_${a}`;
          if (seenE.has(ek)) continue;
          seenE.add(ek);
          const va = s.vertices[a];
          const vb = s.vertices[b];
          if (va && vb) {
            edgeLens.push(Math.round(Math.hypot(vb.x - va.x, vb.y - va.y, vb.z - va.z) * 2) / 2);
          }
        }
      }
      edgeLens.sort((a, b) => a - b);
      const edgeSig = edgeLens.slice(0, 14).map((x) => x.toFixed(1)).join(",");
      const angSig = Array.from(bevelAngles).sort().join(",");
      return `brep:${s.camKind}:${s.isHole ? "H" : "S"}:v${s.vertices.length}:f${s.faces.length}:${dims}:e[${edgeSig}]:a[${angSig}]`;
    }
    if (s.kind === "extruded_shape") {
      return `ext:${s.camKind}:${s.isHole ? "H" : "S"}:p${s.segments.length}:${dims}`;
    }
    return `box:${s.camKind}:${s.isHole ? "H" : "S"}:${dims}`;
  };

  const detectBrepBevelNotes = (solids: CadSolid[]): string[] => {
    const notes: string[] = [];
    for (const ps of solids) {
      if (ps.kind !== "brep" || ps.isHole) continue;
      const b = getSolidLocalBounds(ps);
      const minBoardDim = Math.max(1, Math.min(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ));
      for (const f of ps.faces) {
        if (
          f.surfaceKind === "fillet_cylindrical" ||
          f.surfaceKind === "fillet_spherical" ||
          f.surfaceKind === "cylindrical" ||
          (f.surfaceGroupId &&
            f.surfaceGroupId !== "sculpted-top" &&
            f.surfaceGroupId !== "sculpted-bot") ||
          f.id.startsWith("f-fillet-") ||
          f.id.startsWith("f-corner-fillet-") ||
          f.id.startsWith("f-corner-poly-")
        ) {
          continue;
        }
        const nx = Math.abs(f.normal.x);
        const ny = Math.abs(f.normal.y);
        const nz = Math.abs(f.normal.z);
        const axMax = Math.max(nx, ny, nz);
        if (axMax > 0.01 && axMax < 0.996) {
          const fPts = f.vertexIndices.map((vi) => ps.vertices[vi]).filter(Boolean);
          if (fPts.length >= 3) {
            let bestA = fPts[0];
            let bestB = fPts[1];
            let bestD2 = 0;
            for (let i = 0; i < fPts.length; i++) {
              for (let j = i + 1; j < fPts.length; j++) {
                const d2 =
                  (fPts[j].x - fPts[i].x) ** 2 +
                  (fPts[j].y - fPts[i].y) ** 2 +
                  (fPts[j].z - fPts[i].z) ** 2;
                if (d2 > bestD2) {
                  bestD2 = d2;
                  bestA = fPts[i];
                  bestB = fPts[j];
                }
              }
            }
            const uLen = Math.sqrt(bestD2);
            if (uLen > 1e-4) {
              const ux = (bestB.x - bestA.x) / uLen;
              const uy = (bestB.y - bestA.y) / uLen;
              const uz = (bestB.z - bestA.z) / uLen;
              const nl = Math.hypot(f.normal.x, f.normal.y, f.normal.z) || 1;
              const nnx = f.normal.x / nl;
              const nny = f.normal.y / nl;
              const nnz = f.normal.z / nl;
              const vx = nny * uz - nnz * uy;
              const vy = nnz * ux - nnx * uz;
              const vz = nnx * uy - nny * ux;
              let minV = Infinity;
              let maxV = -Infinity;
              for (const pt of fPts) {
                const pv = pt.x * vx + pt.y * vy + pt.z * vz;
                if (pv < minV) minV = pv;
                if (pv > maxV) maxV = pv;
              }
              if (maxV - minV < Math.max(4.5, minBoardDim * 0.35)) continue;
            }
          }
          const deg = Math.round(((Math.acos(Math.min(1, axMax)) * 180) / Math.PI) * 10) / 10;
          if (deg >= 1 && deg <= 89) {
            notes.push(`Schrägschnitt ${Number.isInteger(deg) ? deg : deg.toFixed(1)}°`);
          }
        }
      }
    }
    return notes;
  };

  const cleanEigenSuffix = (name: string): string =>
    name
      .replace(/\s*\(Eigenständig.*\)$/i, "")
      .replace(/_E\d+$/i, "")
      .replace(/\s*\(Einzelteil\)$/i, "")
      .replace(/\s*(?:#|_)\d+$/, "")
      .trim();

  // Group instances by component/group definition (respecting includeInCutlist selection)
  for (const def of doc.componentDefs) {
    if (def.includeInCutlist === false) continue;
    const defInstances = doc.componentInstances.filter(
      (inst) => !inst.hidden && inst.definitionId === def.id
    );
    if (defInstances.length === 0) continue;
    const qty = defInstances.length;
    const childSolids = doc.solids.filter(
      (s) =>
        !s.hidden &&
        !s.id.startsWith("hw-") &&
        s.componentDefId === def.id &&
        !(s.kind === "brep" && s.isIntersectionRemnant)
    );
    if (childSolids.length === 0) continue;

    // Bounding box of main solids (excluding negative holes if main body exists)
    const primarySolids = childSolids.filter((s) => !s.isHole);
    const boxSolids = primarySolids.length > 0 ? primarySolids : childSolids;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const s of boxSolids) {
      const b = getSolidLocalBounds(s);
      minX = Math.min(minX, b.minX);
      maxX = Math.max(maxX, b.maxX);
      minY = Math.min(minY, b.minY);
      maxY = Math.max(maxY, b.maxY);
      minZ = Math.min(minZ, b.minZ);
      maxZ = Math.max(maxZ, b.maxZ);
    }

    const sx = Math.max(0.1, maxX - minX);
    const sy = Math.max(0.1, maxY - minY);
    const sz = Math.max(0.1, maxZ - minZ);

    // Order Length, Width, Thickness respecting grain axis (Cutlist standard!)
    let lengthMm = Math.max(sx, sy);
    let widthMm = Math.min(sx, sy);
    let thicknessMm = sz;
    const effectiveDefGrain: "X" | "Y" | "Z" | "none" =
      !def.grainAxis || def.grainAxis === "auto"
        ? sx >= sy && sx >= sz
          ? "X"
          : sy >= sz
          ? "Y"
          : "Z"
        : def.grainAxis;
    if (effectiveDefGrain === "X") {
      lengthMm = sx;
      widthMm = sy;
    } else if (effectiveDefGrain === "Y") {
      lengthMm = sy;
      widthMm = sx;
    } else if (effectiveDefGrain === "Z") {
      lengthMm = sz;
      widthMm = Math.max(sx, sy);
      thicknessMm = Math.min(sx, sy);
    }

    const mat = CAD_MATERIALS[def.materialId] ?? CAD_MATERIALS.buche;
    const finish =
      CAD_SURFACE_FINISHES[def.surfaceFinish] ?? CAD_SURFACE_FINISHES.gehobelt_4s;

    const areaPerPieceM2 = (lengthMm * widthMm) / 1_000_000;
    const totalAreaM2 = areaPerPieceM2 * qty;
    const volumeTotalDm3 = ((lengthMm * widthMm * thicknessMm) / 1_000_000) * qty;

    const camFeatures = childSolids
      .filter((s) => s.kind === "cylinder" || s.kind === "extruded_shape" || s.camKind !== "kontur")
      .map((s) => s.name);
    const bevelNotes = detectBrepBevelNotes(primarySolids);

    const looseFeaturesInSameRange = doc.solids.filter((s) => {
      if (s.hidden || s.componentDefId || s.id.startsWith("hw-")) return false;
      if (!s.isHole) return false;
      const b = getSolidLocalBounds(s);
      const cw: CadVec3 = {
        x: (b.minX + b.maxX) / 2,
        y: (b.minY + b.maxY) / 2,
        z: (b.minZ + b.maxZ) / 2,
      };
      return defInstances.some((inst) => {
        const cl = compWorldToLocal(cw, inst.offset, inst.axes);
        return (
          cl.x >= minX - 1 &&
          cl.x <= maxX + 1 &&
          cl.y >= minY - 1 &&
          cl.y <= maxY + 1 &&
          cl.z >= minZ - 2 &&
          cl.z <= maxZ + 2
        );
      });
    });
    const featureLabels = Array.from(
      new Set([
        ...camFeatures,
        ...bevelNotes,
        ...looseFeaturesInSameRange.map((f) => f.name),
      ])
    );

    const primarySigs = primarySolids.map(solidGeomSig).sort().join("+");
    const holeSigs = [
      ...childSolids.filter((s) => s.isHole || s.camKind !== "kontur").map(solidGeomSig),
      ...looseFeaturesInSameRange.map(solidGeomSig),
    ]
      .sort()
      .join("+");

    const lenR = Number(lengthMm.toFixed(1));
    const widR = Number(widthMm.toFixed(1));
    const thkR = Number(thicknessMm.toFixed(1));
    const rLenR = Number((lengthMm + def.oversizeLengthMm).toFixed(1));
    const rWidR = Number((widthMm + def.oversizeWidthMm).toFixed(1));
    const rThkR = Number((thicknessMm + def.oversizeThicknessMm).toFixed(1));
    const grainText =
      effectiveDefGrain === "none" ? "Ohne" : `Faser ${effectiveDefGrain}`;

    const mergeKey = [
      def.isGroup ? "group" : "component",
      lenR.toFixed(1),
      widR.toFixed(1),
      thkR.toFixed(1),
      rLenR.toFixed(1),
      rWidR.toFixed(1),
      rThkR.toFixed(1),
      def.materialId,
      def.surfaceFinish,
      grainText,
      primarySigs,
      holeSigs,
    ].join("|");

    pendingEntries.push({
      mergeKey,
      baseNames: [def.definitionName],
      featureSet: new Set(featureLabels),
      definitionId: def.id,
      componentName: def.definitionName,
      itemKind: def.isGroup ? "group" : "component",
      description: def.description,
      quantity: qty,
      lengthMm: lenR,
      widthMm: widR,
      thicknessMm: thkR,
      roughLengthMm: rLenR,
      roughWidthMm: rWidR,
      roughThicknessMm: rThkR,
      materialLabel: mat.label,
      materialCategory: mat.category,
      surfaceFinishLabel: finish.label,
      grainAxis: grainText,
      areaPerPieceM2,
      totalAreaM2,
      volumeTotalDm3,
      camFeaturesSummary:
        featureLabels.length > 0 ? featureLabels.join(", ") : "Nur Zuschnitt / Kontur",
    });
  }

  // Also include loose (non-component) primary solids if selected for Cutlist
  const loosePrimaries = doc.solids.filter(
    (s) =>
      !s.hidden &&
      !s.id.startsWith("hw-") &&
      !s.componentDefId &&
      !s.isHole &&
      !(s.kind === "brep" && s.isIntersectionRemnant) &&
      s.includeInCutlist !== false
  );
  const looseHoles = doc.solids.filter(
    (s) => !s.hidden && !s.id.startsWith("hw-") && !s.componentDefId && Boolean(s.isHole)
  );
  for (const s of loosePrimaries) {
    const b = getSolidLocalBounds(s);
    const matchedLooseHoles = looseHoles.filter((h) => {
      const hb = getSolidLocalBounds(h);
      const cx = (hb.minX + hb.maxX) * 0.5;
      const cy = (hb.minY + hb.maxY) * 0.5;
      const cz = (hb.minZ + hb.maxZ) * 0.5;
      return (
        cx >= b.minX - 1 &&
        cx <= b.maxX + 1 &&
        cy >= b.minY - 1 &&
        cy <= b.maxY + 1 &&
        cz >= b.minZ - 2 &&
        cz <= b.maxZ + 2
      );
    });
    const sx = Math.max(0.1, b.maxX - b.minX);
    const sy = Math.max(0.1, b.maxY - b.minY);
    const sz = Math.max(0.1, b.maxZ - b.minZ);
    let lengthMm = Math.max(sx, sy);
    let widthMm = Math.min(sx, sy);
    let thicknessMm = sz;
    const looseGrainRaw =
      s.kind === "box" || s.kind === "brep" || s.kind === "extruded_shape"
        ? s.grainAxis
        : undefined;
    const effectiveLooseGrain: "X" | "Y" | "Z" | "none" =
      !looseGrainRaw || looseGrainRaw === "auto"
        ? sx >= sy && sx >= sz
          ? "X"
          : sy >= sz
          ? "Y"
          : "Z"
        : looseGrainRaw;
    if (effectiveLooseGrain === "X") {
      lengthMm = sx;
      widthMm = sy;
    } else if (effectiveLooseGrain === "Y") {
      lengthMm = sy;
      widthMm = sx;
    } else if (effectiveLooseGrain === "Z") {
      lengthMm = sz;
      widthMm = Math.max(sx, sy);
      thicknessMm = Math.min(sx, sy);
    }
    const mat = CAD_MATERIALS[s.materialId] ?? CAD_MATERIALS.buche;
    const finish =
      CAD_SURFACE_FINISHES[s.surfaceFinish] ?? CAD_SURFACE_FINISHES.gehobelt_4s;
    const areaPerPieceM2 = (lengthMm * widthMm) / 1_000_000;
    const volumeTotalDm3 = (lengthMm * widthMm * thicknessMm) / 1_000_000;

    const lenR = Number(lengthMm.toFixed(1));
    const widR = Number(widthMm.toFixed(1));
    const thkR = Number(thicknessMm.toFixed(1));
    const rLenR = Number((lengthMm + 8).toFixed(1));
    const rWidR = Number(widthMm.toFixed(1));
    const rThkR = Number(thicknessMm.toFixed(1));
    const grainText =
      effectiveLooseGrain === "none" ? "Ohne" : `Faser ${effectiveLooseGrain}`;

    const looseHoleSigs = matchedLooseHoles.map(solidGeomSig).sort().join("+");
    const mergeKey = [
      "loose",
      cleanEigenSuffix(s.name),
      lenR.toFixed(1),
      widR.toFixed(1),
      thkR.toFixed(1),
      rLenR.toFixed(1),
      rWidR.toFixed(1),
      rThkR.toFixed(1),
      s.materialId,
      s.surfaceFinish,
      grainText,
      solidGeomSig(s),
      looseHoleSigs,
    ].join("|");

    pendingEntries.push({
      mergeKey,
      baseNames: [s.name],
      featureSet: new Set([s.name, ...matchedLooseHoles.map((h) => h.name)]),
      definitionId: s.id,
      componentName: `${s.name} (Einzelteil)`,
      itemKind: "loose",
      description: "Einzelkörper außerhalb von Gruppen/Komponenten",
      quantity: 1,
      lengthMm: lenR,
      widthMm: widR,
      thicknessMm: thkR,
      roughLengthMm: rLenR,
      roughWidthMm: rWidR,
      roughThicknessMm: rThkR,
      materialLabel: mat.label,
      materialCategory: mat.category,
      surfaceFinishLabel: finish.label,
      grainAxis: grainText,
      areaPerPieceM2,
      totalAreaM2: areaPerPieceM2,
      volumeTotalDm3,
      camFeaturesSummary: s.name,
    });
  }

  // Merge exact identical components / groups / loose parts into unified Cutlist rows
  const mergedMap = new Map<string, PendingCutlistEntry>();
  for (const entry of pendingEntries) {
    const existing = mergedMap.get(entry.mergeKey);
    if (!existing) {
      mergedMap.set(entry.mergeKey, entry);
      continue;
    }
    existing.quantity += entry.quantity;
    existing.totalAreaM2 += entry.totalAreaM2;
    existing.volumeTotalDm3 += entry.volumeTotalDm3;
    existing.definitionId = `${existing.definitionId},${entry.definitionId}`;
    existing.baseNames.push(...entry.baseNames);
    for (const f of entry.featureSet) {
      existing.featureSet.add(f);
    }
  }

  const rows: CutlistRow[] = [];
  let pos = 1;
  for (const entry of mergedMap.values()) {
    let displayName = entry.componentName;
    if (entry.baseNames.length > 1) {
      const cleanedUnique = Array.from(
        new Set(entry.baseNames.map(cleanEigenSuffix).filter(Boolean))
      );
      if (cleanedUnique.length === 1) {
        displayName =
          entry.itemKind === "loose"
            ? `${cleanedUnique[0]} (Einzelteil)`
            : cleanedUnique[0];
      } else if (cleanedUnique.length <= 2) {
        displayName = cleanedUnique.join(" / ");
      } else {
        displayName = `${cleanedUnique[0]} (+${cleanedUnique.length - 1} gleiche)`;
      }
    }
    const featureList = Array.from(entry.featureSet);
    rows.push({
      pos: pos++,
      definitionId: entry.definitionId,
      componentName: displayName,
      itemKind: entry.itemKind,
      description: entry.description,
      quantity: entry.quantity,
      lengthMm: entry.lengthMm,
      widthMm: entry.widthMm,
      thicknessMm: entry.thicknessMm,
      roughLengthMm: entry.roughLengthMm,
      roughWidthMm: entry.roughWidthMm,
      roughThicknessMm: entry.roughThicknessMm,
      materialLabel: entry.materialLabel,
      materialCategory: entry.materialCategory,
      surfaceFinishLabel: entry.surfaceFinishLabel,
      grainAxis: entry.grainAxis,
      areaPerPieceM2: entry.areaPerPieceM2,
      totalAreaM2: entry.totalAreaM2,
      volumeTotalDm3: entry.volumeTotalDm3,
      camFeaturesSummary:
        entry.itemKind === "loose"
          ? displayName
          : featureList.length > 0
          ? featureList.join(", ")
          : "Nur Zuschnitt / Kontur",
    });
  }

  // Material + Thickness summary (Cutlist Sheet/Board Summary)
  const summaryMap = new Map<string, CutlistMaterialSummary>();
  for (const r of rows) {
    const key = `${r.materialLabel}__${r.thicknessMm.toFixed(1)}`;
    const existing = summaryMap.get(key);
    if (existing) {
      existing.totalPieces += r.quantity;
      existing.totalLengthMeters += (r.roughLengthMm / 1000) * r.quantity;
      existing.totalAreaM2 += r.totalAreaM2;
      existing.totalVolumeDm3 += r.volumeTotalDm3;
    } else {
      summaryMap.set(key, {
        materialLabel: r.materialLabel,
        thicknessMm: r.thicknessMm,
        totalPieces: r.quantity,
        totalLengthMeters: (r.roughLengthMm / 1000) * r.quantity,
        totalAreaM2: r.totalAreaM2,
        totalVolumeDm3: r.volumeTotalDm3,
      });
    }
  }

  const includedDefIdSet = new Set<string>();
  const includedLooseSolidIdSet = new Set<string>();
  for (const r of rows) {
    const ids = r.definitionId.split(",").map((x) => x.trim()).filter(Boolean);
    if (r.itemKind === "loose") {
      for (const id of ids) includedLooseSolidIdSet.add(id);
    } else {
      for (const id of ids) includedDefIdSet.add(id);
    }
  }
  const activeIncludedHoleIdSet = new Set<string>();
  for (const s of doc.solids) {
    if (s.hidden || !s.isHole || s.id.startsWith("hw-")) continue;
    if (s.componentDefId) {
      if (includedDefIdSet.has(s.componentDefId)) activeIncludedHoleIdSet.add(s.id);
    } else {
      activeIncludedHoleIdSet.add(s.id);
    }
  }

  const hardwareMap = new Map<string, CadHardwareBomItem>();
  if (rows.length > 0) {
    for (const item of doc.hardwareItems ?? []) {
      if (!item || item.quantity <= 0) continue;
      if (item.linkedDefIds && item.linkedDefIds.length > 0) {
        if (!item.linkedDefIds.every((did) => includedDefIdSet.has(did))) continue;
      }
      if (item.linkedSolidIds && item.linkedSolidIds.length > 0) {
        if (!item.linkedSolidIds.every((sid) => includedLooseSolidIdSet.has(sid))) continue;
      }
      if (item.linkedHoleIds && item.linkedHoleIds.length > 0) {
        if (!item.linkedHoleIds.some((hid) => activeIncludedHoleIdSet.has(hid))) continue;
      }
      const hKey = `${item.category}__${item.name.trim()}__${item.spec.trim()}`;
      const existing = hardwareMap.get(hKey);
      if (existing) {
        existing.quantity += item.quantity;
      } else {
        hardwareMap.set(hKey, { ...item });
      }
    }
  }
  const hardwareRows = Array.from(hardwareMap.values());

  return {
    rows,
    hardwareRows,
    materialSummaries: Array.from(summaryMap.values()),
    totalPartCount: rows.reduce((sum, r) => sum + r.quantity, 0),
    totalHardwareCount: hardwareRows.reduce((sum, h) => sum + h.quantity, 0),
    totalAreaM2: rows.reduce((sum, r) => sum + r.totalAreaM2, 0),
    totalVolumeDm3: rows.reduce((sum, r) => sum + r.volumeTotalDm3, 0),
  };
}

/**
 * Removes orphaned hardware BOM items (and their 3D visual meshes) whenever connected
 * components, instances, solids, or CNC holes have been deleted from the document.
 */
export function reconcileHardwareItemsWithDoc(doc: CadProjectDoc): CadProjectDoc {
  const hwItems = doc.hardwareItems;
  const hasHardwareDef = doc.componentDefs.some((d) => d.id === "comp-verbinder-beschlaege");
  const hasHwSolids = doc.solids.some(
    (s) => s.id.startsWith("hw-") || s.componentDefId === "comp-verbinder-beschlaege"
  );
  if ((!hwItems || hwItems.length === 0) && !hasHardwareDef && !hasHwSolids) {
    return doc;
  }

  const activeInstIds = new Set(
    doc.componentInstances.filter((i) => !i.hidden).map((i) => i.id)
  );
  const instCountByDef = new Map<string, number>();
  for (const inst of doc.componentInstances) {
    if (!inst.hidden) {
      instCountByDef.set(inst.definitionId, (instCountByDef.get(inst.definitionId) ?? 0) + 1);
    }
  }
  const activeDefIds = new Set<string>();
  const primaryCountByDef = new Map<string, number>();
  const activeSolidIds = new Set<string>();
  const activeHoleIds = new Set<string>();
  let totalWoodPrimaries = 0;

  for (const s of doc.solids) {
    if (s.hidden || s.id.startsWith("hw-") || s.componentDefId === "comp-verbinder-beschlaege") {
      continue;
    }
    activeSolidIds.add(s.id);
    if (s.isHole) {
      activeHoleIds.add(s.id);
    } else if (!(s.kind === "brep" && s.isIntersectionRemnant)) {
      if (s.componentDefId) {
        primaryCountByDef.set(s.componentDefId, (primaryCountByDef.get(s.componentDefId) ?? 0) + 1);
        if ((instCountByDef.get(s.componentDefId) ?? 0) > 0) {
          totalWoodPrimaries += 1;
        }
      } else {
        totalWoodPrimaries += 1;
      }
    }
  }
  for (const d of doc.componentDefs) {
    if (
      d.id !== "comp-verbinder-beschlaege" &&
      (instCountByDef.get(d.id) ?? 0) > 0 &&
      (primaryCountByDef.get(d.id) ?? 0) > 0
    ) {
      activeDefIds.add(d.id);
    }
  }

  const keptItems: CadHardwareBomItem[] = [];
  const droppedVisualIds = new Set<string>();
  let changed = false;

  for (const item of hwItems ?? []) {
    if (!item || item.quantity <= 0) {
      changed = true;
      continue;
    }
    let alive = totalWoodPrimaries > 0;
    if (alive && item.linkedSolidIds && item.linkedSolidIds.length > 0) {
      if (!item.linkedSolidIds.every((sid) => activeSolidIds.has(sid))) alive = false;
    }
    if (alive && item.linkedInstanceIds && item.linkedInstanceIds.length > 0) {
      if (!item.linkedInstanceIds.every((iid) => activeInstIds.has(iid))) alive = false;
    }
    if (alive && item.linkedDefIds && item.linkedDefIds.length > 0) {
      if (!item.linkedDefIds.every((did) => activeDefIds.has(did))) alive = false;
    }
    if (alive && item.linkedHoleIds && item.linkedHoleIds.length > 0) {
      if (!item.linkedHoleIds.every((hid) => activeHoleIds.has(hid))) alive = false;
    }

    if (alive) {
      keptItems.push(item);
    } else {
      changed = true;
      for (const vid of item.linkedVisualIds ?? []) {
        droppedVisualIds.add(vid);
      }
    }
  }

  const clearAllHardwareVisuals = totalWoodPrimaries === 0;
  let nextSolids = doc.solids;
  if (droppedVisualIds.size > 0 || clearAllHardwareVisuals) {
    const filtered = doc.solids.filter((s) => {
      if (droppedVisualIds.has(s.id)) return false;
      if (
        clearAllHardwareVisuals &&
        (s.id.startsWith("hw-") || s.componentDefId === "comp-verbinder-beschlaege")
      ) {
        return false;
      }
      return true;
    });
    if (filtered.length !== doc.solids.length) {
      nextSolids = filtered;
      changed = true;
    }
  }

  let nextDefs = doc.componentDefs;
  let nextInsts = doc.componentInstances;
  if (hasHardwareDef) {
    const remainingHwSolids = nextSolids.some(
      (s) => s.componentDefId === "comp-verbinder-beschlaege"
    );
    if (!remainingHwSolids) {
      nextDefs = doc.componentDefs.filter((d) => d.id !== "comp-verbinder-beschlaege");
      nextInsts = doc.componentInstances.filter(
        (i) => i.definitionId !== "comp-verbinder-beschlaege"
      );
      changed = true;
    }
  }

  if (!changed) return doc;
  return {
    ...doc,
    solids: nextSolids,
    componentDefs: nextDefs,
    componentInstances: nextInsts,
    hardwareItems: keptItems,
  };
}

export function generateCutlistCsv(report: CutlistReport): string {
  const header = [
    "Pos",
    "Komponente",
    "Anzahl",
    "Laenge_mm",
    "Breite_mm",
    "Dicke_mm",
    "Roh_Laenge_mm",
    "Roh_Breite_mm",
    "Roh_Dicke_mm",
    "Material",
    "Oberflaeche",
    "Faserrichtung",
    "Flaeche_m2",
    "Volumen_dm3",
    "CAM_Features",
  ].join(";");
  const lines = report.rows.map((r) =>
    [
      r.pos,
      `"${r.componentName.replace(/"/g, '""')}"`,
      r.quantity,
      r.lengthMm.toFixed(1),
      r.widthMm.toFixed(1),
      r.thicknessMm.toFixed(1),
      r.roughLengthMm.toFixed(1),
      r.roughWidthMm.toFixed(1),
      r.roughThicknessMm.toFixed(1),
      `"${r.materialLabel}"`,
      `"${r.surfaceFinishLabel}"`,
      `"${r.grainAxis}"`,
      r.totalAreaM2.toFixed(4),
      r.volumeTotalDm3.toFixed(3),
      `"${r.camFeaturesSummary.replace(/"/g, '""')}"`,
    ].join(";")
  );
  if (report.hardwareRows.length > 0) {
    lines.push("");
    lines.push("VERBINDUNGSMITTEL;Spezifikation;Anzahl");
    for (const h of report.hardwareRows) {
      lines.push(
        [
          `"${h.name.replace(/"/g, '""')}"`,
          `"${h.spec.replace(/"/g, '""')}"`,
          h.quantity,
        ].join(";")
      );
    }
  }
  return [header, ...lines].join("\r\n");
}

export function createDefaultCadLayers(): CadLayer[] {
  return [
    {
      id: DEFAULT_CAD_LAYER_ID,
      name: "Standard (Layer 0)",
      visible: true,
      color: "#0f172a",
    },
  ];
}

export function getDocLayers(doc: CadProjectDoc): CadLayer[] {
  const existing = doc.layers ?? [];
  if (existing.length === 0) {
    return createDefaultCadLayers();
  }
  const hasDefault = existing.some((l) => l.id === DEFAULT_CAD_LAYER_ID);
  if (hasDefault) return existing;
  return [...createDefaultCadLayers(), ...existing];
}

export function getEffectiveActiveLayerId(doc: CadProjectDoc): string {
  const layers = getDocLayers(doc);
  if (doc.activeLayerId && layers.some((l) => l.id === doc.activeLayerId)) {
    return doc.activeLayerId;
  }
  return DEFAULT_CAD_LAYER_ID;
}

export function getAssignableLayerId(doc: CadProjectDoc): string | undefined {
  const active = getEffectiveActiveLayerId(doc);
  return active === DEFAULT_CAD_LAYER_ID ? undefined : active;
}

export function isLayerIdVisible(doc: CadProjectDoc, layerId?: string): boolean {
  const layers = doc.layers;
  if (!layers || layers.length === 0) return true;
  const targetId = layerId || DEFAULT_CAD_LAYER_ID;
  const match = layers.find((l) => l.id === targetId);
  if (match) return match.visible !== false;
  const defLayer = layers.find((l) => l.id === DEFAULT_CAD_LAYER_ID);
  return defLayer ? defLayer.visible !== false : true;
}

export function isInstanceVisibleInDoc(
  doc: CadProjectDoc,
  inst: CadComponentInstance
): boolean {
  return !inst.hidden && isLayerIdVisible(doc, inst.layerId);
}

export function isSolidVisibleInDoc(doc: CadProjectDoc, solid: CadSolid): boolean {
  return !solid.hidden && isLayerIdVisible(doc, solid.layerId);
}

export function assignSelectionsToLayer(
  doc: CadProjectDoc,
  selections: CadSelection[],
  targetLayerId: string
): CadProjectDoc {
  const normalizedLayerId =
    !targetLayerId || targetLayerId === DEFAULT_CAD_LAYER_ID ? undefined : targetLayerId;
  const instIds = new Set<string>();
  const solidIds = new Set<string>();
  const lineIds = new Set<string>();
  const rectIds = new Set<string>();
  const circleIds = new Set<string>();
  const arcIds = new Set<string>();
  const spiralIds = new Set<string>();
  const faceIds = new Set<string>();
  const dimIds = new Set<string>();

  for (const s of selections) {
    if (!s) continue;
    if (s.type === "instance") instIds.add(s.id);
    else if (s.type === "solid") solidIds.add(s.id);
    else if (s.type === "solid_edge" || s.type === "solid_arc" || s.type === "solid_face") {
      if (s.instanceId) instIds.add(s.instanceId);
      else solidIds.add(s.solidId);
    } else if (s.type === "sketch_line") lineIds.add(s.id);
    else if (s.type === "sketch_rect") rectIds.add(s.id);
    else if (s.type === "sketch_circle") circleIds.add(s.id);
    else if (s.type === "sketch_arc") arcIds.add(s.id);
    else if (s.type === "sketch_spiral") spiralIds.add(s.id);
    else if (s.type === "sketch_face") faceIds.add(s.id);
    else if (s.type === "dimension") dimIds.add(s.id);
  }

  return {
    ...doc,
    componentInstances:
      instIds.size > 0
        ? doc.componentInstances.map((i) =>
            instIds.has(i.id) ? { ...i, layerId: normalizedLayerId } : i
          )
        : doc.componentInstances,
    solids:
      solidIds.size > 0
        ? doc.solids.map((sol) =>
            solidIds.has(sol.id) ? { ...sol, layerId: normalizedLayerId } : sol
          )
        : doc.solids,
    sketchLines:
      lineIds.size > 0
        ? doc.sketchLines.map((l) =>
            lineIds.has(l.id) ? { ...l, layerId: normalizedLayerId } : l
          )
        : doc.sketchLines,
    sketchRects:
      rectIds.size > 0
        ? doc.sketchRects.map((r) =>
            rectIds.has(r.id) ? { ...r, layerId: normalizedLayerId } : r
          )
        : doc.sketchRects,
    sketchCircles:
      circleIds.size > 0
        ? doc.sketchCircles.map((c) =>
            circleIds.has(c.id) ? { ...c, layerId: normalizedLayerId } : c
          )
        : doc.sketchCircles,
    sketchArcs:
      arcIds.size > 0
        ? doc.sketchArcs.map((a) =>
            arcIds.has(a.id) ? { ...a, layerId: normalizedLayerId } : a
          )
        : doc.sketchArcs,
    ...(doc.sketchSpirals
      ? {
          sketchSpirals:
            spiralIds.size > 0
              ? doc.sketchSpirals.map((sp) =>
                  spiralIds.has(sp.id) ? { ...sp, layerId: normalizedLayerId } : sp
                )
              : doc.sketchSpirals,
        }
      : {}),
    sketchFaces:
      faceIds.size > 0
        ? doc.sketchFaces.map((f) =>
            faceIds.has(f.id) ? { ...f, layerId: normalizedLayerId } : f
          )
        : doc.sketchFaces,
    dimensions:
      dimIds.size > 0
        ? doc.dimensions.map((d) =>
            dimIds.has(d.id) ? { ...d, layerId: normalizedLayerId } : d
          )
        : doc.dimensions,
  };
}

export function createEmptyCadDocument(projectName = "Neues_Holzprojekt"): CadProjectDoc {
  return {
    projectName,
    sketchLines: [],
    sketchRects: [],
    sketchCircles: [],
    sketchArcs: [],
    sketchSpirals: [],
    sketchFaces: [],
    solids: [],
    componentDefs: [],
    componentInstances: [],
    dimensions: [],
    layers: createDefaultCadLayers(),
    activeLayerId: DEFAULT_CAD_LAYER_ID,
  };
}

/**
 * Default woodworking assembly demonstrating:
 * - Reusable SketchUp-style Component with 2 instances ("Holm_600x90x45")
 * - True analytical circles named for PowerMill CAM ("3mm Bohrung", "10mm Bohrung")
 * - True analytical arc profile ("Kopfstueck_Bogen_240x90x45" with R45 end curve)
 * - Wood materials & surface finishes
 */
export function createDefaultCadDocument(): CadProjectDoc {
  const defHolmId = "comp-holm";
  const defKopfId = "comp-kopf";

  return {
    projectName: "Iten_Holz_Schlitten_Rahmen",
    layers: createDefaultCadLayers(),
    activeLayerId: DEFAULT_CAD_LAYER_ID,
    sketchLines: [],
    sketchRects: [],
    sketchCircles: [],
    sketchArcs: [],
    sketchSpirals: [],
    sketchFaces: [],
    componentDefs: [
      {
        id: defHolmId,
        definitionName: "Holm_600x90x45",
        description: "Längsholm gehobelt mit 3mm Vorbohrung & 10mm Durchgangsbohrung",
        materialId: "buche",
        surfaceFinish: "gehobelt_4s",
        grainAxis: "X",
        oversizeLengthMm: 8,
        oversizeWidthMm: 0,
        oversizeThicknessMm: 0,
      },
      {
        id: defKopfId,
        definitionName: "Kopfstueck_Bogen_240x90x45",
        description: "Abgerundetes Querstück mit echtem Bogen R45 & 8mm Sackloch",
        materialId: "eiche",
        surfaceFinish: "geoelt",
        grainAxis: "X",
        oversizeLengthMm: 8,
        oversizeWidthMm: 0,
        oversizeThicknessMm: 0,
      },
    ],
    componentInstances: [
      {
        id: "inst-holm-1",
        definitionId: defHolmId,
        instanceName: "Holm_Links",
        offset: { x: 0, y: 0, z: 0 },
      },
      {
        id: "inst-holm-2",
        definitionId: defHolmId,
        instanceName: "Holm_Rechts",
        offset: { x: 0, y: 180, z: 0 },
      },
      {
        id: "inst-kopf-1",
        definitionId: defKopfId,
        instanceName: "Kopfstueck_Vorn",
        offset: { x: 640, y: 0, z: 0 },
      },
    ],
    solids: [
      {
        id: "solid-holm-body",
        kind: "box",
        name: "Aussenkontur",
        camKind: "kontur",
        origin: { x: 0, y: 0, z: 0 },
        sizeX: 600,
        sizeY: 90,
        sizeZ: 45,
        materialId: "buche",
        surfaceFinish: "gehobelt_4s",
        componentDefId: defHolmId,
      },
      {
        id: "solid-holm-bore3",
        kind: "cylinder",
        name: "3mm Bohrung",
        camKind: "bohrung",
        center: { x: 45, y: 45, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
        radiusMm: 1.5,
        heightMm: 45,
        isHole: true,
        isThrough: true,
        materialId: "buche",
        surfaceFinish: "gehobelt_4s",
        componentDefId: defHolmId,
      },
      {
        id: "solid-holm-bore10",
        kind: "cylinder",
        name: "10mm Bohrung",
        camKind: "bohrung",
        center: { x: 540, y: 45, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
        radiusMm: 5.0,
        heightMm: 45,
        isHole: true,
        isThrough: true,
        materialId: "buche",
        surfaceFinish: "gehobelt_4s",
        componentDefId: defHolmId,
      },
      {
        id: "solid-kopf-body",
        kind: "extruded_shape",
        name: "Stirnbogen R45",
        camKind: "bogen",
        zBottom: 0,
        heightMm: 45,
        materialId: "eiche",
        surfaceFinish: "geoelt",
        componentDefId: defKopfId,
        segments: [
          { type: "line", p1: { x: 0, y: 0 }, p2: { x: 195, y: 0 } },
          {
            type: "arc",
            center: { x: 195, y: 45 },
            radiusMm: 45,
            startAngleRad: -Math.PI / 2,
            endAngleRad: Math.PI / 2,
            ccw: true,
            p1: { x: 195, y: 0 },
            p2: { x: 195, y: 90 },
          },
          { type: "line", p1: { x: 195, y: 90 }, p2: { x: 0, y: 90 } },
          { type: "line", p1: { x: 0, y: 90 }, p2: { x: 0, y: 0 } },
        ],
      },
      {
        id: "solid-kopf-blind8",
        kind: "cylinder",
        name: "8mm Sackloch T20",
        camKind: "sackloch",
        center: { x: 65, y: 45, z: 25 },
        normal: { x: 0, y: 0, z: 1 },
        radiusMm: 4.0,
        heightMm: 20,
        isHole: true,
        isThrough: false,
        materialId: "eiche",
        surfaceFinish: "geoelt",
        componentDefId: defKopfId,
      },
    ],
    dimensions: [
      {
        id: "dim-1",
        p1: { x: 0, y: 0, z: 0 },
        p2: { x: 600, y: 0, z: 0 },
        offsetVec: { x: 0, y: -38, z: 0 },
        kind: "dimension",
        distanceMm: 600,
      },
    ],
  };
}

/**
 * Resolves effective longitudinal grain direction in solid/component local space.
 * Default ("auto") aligns wood fibers along the longest dimension (Längsrichtung).
 */
export function resolveEffectiveGrainDir(
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
  solidGrainAxis?: CadGrainAxis,
  compGrainAxis?: CadGrainAxis
): CadVec3 | null {
  const axis = solidGrainAxis ?? compGrainAxis ?? "auto";
  if (axis === "none") return null;
  if (axis === "X") return { x: 1, y: 0, z: 0 };
  if (axis === "Y") return { x: 0, y: 1, z: 0 };
  if (axis === "Z") return { x: 0, y: 0, z: 1 };
  const sx = Math.max(0, bounds.maxX - bounds.minX);
  const sy = Math.max(0, bounds.maxY - bounds.minY);
  const sz = Math.max(0, bounds.maxZ - bounds.minZ);
  if (sx >= sy && sx >= sz) return { x: 1, y: 0, z: 0 };
  if (sy >= sz) return { x: 0, y: 1, z: 0 };
  return { x: 0, y: 0, z: 1 };
}

/**
 * Resolves longitudinal grain direction on a 2D planar face (polygon/rectangle).
 * For "auto", chooses the longest boundary edge (or dominant world axis span on the plane).
 */
export function resolvePlanarLongestGrainDir(
  pts3D: CadVec3[],
  normal: CadVec3,
  grainAxis?: CadGrainAxis
): CadVec3 | null {
  if (grainAxis === "none") return null;
  const { n, u } = cadOrthonormalBasis(normal);
  const projectOntoPlane = (dir: CadVec3): CadVec3 | null => {
    const alongN = dir.x * n.x + dir.y * n.y + dir.z * n.z;
    const px = dir.x - n.x * alongN;
    const py = dir.y - n.y * alongN;
    const pz = dir.z - n.z * alongN;
    const len = Math.hypot(px, py, pz);
    if (len < 1e-3) return null;
    return { x: px / len, y: py / len, z: pz / len };
  };
  if (grainAxis === "X") return projectOntoPlane({ x: 1, y: 0, z: 0 }) ?? u;
  if (grainAxis === "Y") return projectOntoPlane({ x: 0, y: 1, z: 0 }) ?? u;
  if (grainAxis === "Z") return projectOntoPlane({ x: 0, y: 0, z: 1 }) ?? u;

  // "auto": pick longest edge projected onto face plane (e.g. 850x50mm -> 850mm edge)
  let bestDir: CadVec3 | null = null;
  let bestLen = 0;
  for (let i = 0; i < pts3D.length; i++) {
    const a = pts3D[i];
    const b = pts3D[(i + 1) % pts3D.length];
    const raw = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const len = Math.hypot(raw.x, raw.y, raw.z);
    if (len > bestLen + 0.5) {
      const proj = projectOntoPlane(raw);
      if (proj) {
        bestLen = len;
        bestDir = proj;
      }
    }
  }
  return bestDir ?? u;
}

