export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BoundingBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
}

export interface ThroughHoleFeature {
  id: string;
  x: number;
  y: number;
  diameterMm: number;
  depthMm?: number;
  isThrough?: boolean;
  machiningMode?: "bohren" | "fraesen_helikal";
  source: "erkannt" | "manuell";
}

export interface SideSlotFeature {
  id: string;
  side: "links (-X)" | "rechts (+X)";
  yCenter: number;
  zCenter: number;
  lengthMm: number;
  widthMm: number;
  depthMm: number;
  kindLabel?: string;
  source: "erkannt" | "manuell";
}

export interface TopPocketFeature {
  id: string;
  xCenter: number;
  yCenter: number;
  widthXMm: number;
  lengthYMm: number;
  depthMm: number;
  floorZ: number;
  source: "erkannt" | "manuell";
}

export interface DovetailFeature {
  id: string;
  orientation: "laengs (Y)" | "quer (X)" | "vertikal (Z)";
  xCenter: number;
  yCenter: number;
  zTop: number;
  widthMm: number;
  lengthMm: number;
  depthMm: number;
  angleDeg: number;
  source: "erkannt";
}

export interface SawCutFeature {
  id: string;
  axis: "Y" | "X";
  xStart: number;
  yStart: number;
  xEnd: number;
  yEnd: number;
  kerfWidthMm: number;
  depthMm: number;
  lengthMm: number;
  reason: string;
  source: "erkannt";
}

export interface CurvedBlockFeature {
  isDetected: boolean;
  sizeXMm: number;
  sizeYMm: number;
  sizeZMm: number;
  archedZoneHeightMm: number;
  recommendedSideLayNote: string;
}

export interface SpecialFeaturesSummary {
  topPockets: TopPocketFeature[];
  dovetails: DovetailFeature[];
  sawCuts: SawCutFeature[];
  curvedBlock: CurvedBlockFeature | null;
}

export function sanitizeWindowsNcPath(rawPath: string): string {
  return rawPath.trim().replace(/([^\\\/]+)$/, (fn) =>
    fn
      .replace(/ä/g, "ae")
      .replace(/Ä/g, "Ae")
      .replace(/ö/g, "oe")
      .replace(/Ö/g, "Oe")
      .replace(/ü/g, "ue")
      .replace(/Ü/g, "Ue")
      .replace(/ß/g, "ss")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, "_")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
  );
}

export interface VacuumPod {
  id: string;
  name: string;
  xCenter: number;
  yCenter: number;
  widthX: number;
  lengthY: number;
  heightMm: number;
}

export interface RawStepCircle {
  center: Vec3;
  axis: Vec3;
  radiusMm: number;
  isFullCircle?: boolean;
  arcPoints?: Vec3[];
}

export interface RawStepCylinder {
  center: Vec3;
  axis: Vec3;
  radiusMm: number;
  sameSense: boolean;
  hasFullCircleEdge?: boolean;
  facePoints: Vec3[];
}

export interface RawStepFaceLoop {
  isOuterExplicit: boolean;
  points: Vec3[];
  circles: RawStepCircle[];
}

export interface RawStepFace {
  surfaceType: "PLANE" | "CYLINDER" | "CONE" | "OTHER";
  origin: Vec3 | null;
  axisOrNormal: Vec3 | null;
  radiusMm: number;
  sameSense: boolean;
  loops: RawStepFaceLoop[];
  allPoints: Vec3[];
  circles: RawStepCircle[];
}

export interface TopProjectedArc {
  id: string;
  end: "Stirn Y-" | "Stirn Y+";
  centerX: number;
  centerY: number;
  radiusMm: number;
  ptsXY: Array<{ x: number; y: number }>;
}

export interface TopEndPattern {
  zPlane: number;
  arcs: TopProjectedArc[];
  stirnMinYLoop: Array<{ x: number; y: number }>;
  stirnMaxYLoop: Array<{ x: number; y: number }>;
}

export interface StepScanStats {
  totalEntities: number;
  cartesianPoints: number;
  cylindricalSurfaces: number;
  circles: number;
  advancedFaces: number;
  innerLoopsFound: number;
}

export interface ParsedStepModel {
  fileName: string;
  fileSizeKb: number;
  unitFactorToMm: number;
  unitLabel: string;
  totalPoints: number;
  samplePoints: Vec3[];
  rawBounds: BoundingBox;
  rawCylinders: RawStepCylinder[];
  rawCircles: RawStepCircle[];
  rawFaces: RawStepFace[];
  scanStats: StepScanStats;
}

export interface TransformOrientation {
  rotXDeg: number;
  rotYDeg: number;
  rotZDeg: number;
  mirrorX?: boolean;
  mirrorY?: boolean;
}

export interface StepAutomationConfig {
  windowsStepPath: string;
  windowsProjectSavePath: string;
  postProcessorPath: string;
  mtdMachinePath: string;
  importMtdForSimulation: boolean;
  createNcProgram: boolean;
  writeNcFileImmediately: boolean;
  windowsNcOutputPath: string;
  podHeightMm: number;
  podCountMode?: "auto" | 2 | 3;
  workplaneAtPartTop: boolean;
  endfaceAllowanceMm: number;
  protectPlanedSides: boolean;
  skipTopBottomEdgeRadii: boolean; // Oberfrästisch von Hand!
  includeEndfaceRoughing: boolean;
  includeEndfaceFinishing: boolean;
  includeTopEndPattern?: boolean;
  includeTopPockets?: boolean;
  includeSideSlots: boolean;
  includeThroughHoles: boolean;
  includeDovetails?: boolean;
  includeSawCuts?: boolean;
  includeCurvedBlockRoller?: boolean;
  safeZAbovePartMm: number;
  spindleRpm: number;
  feedCutMmMin: number;
  stepdownMm: number;
  endfaceRoughPasses?: number;
  endfaceFinishPasses?: number;
  drillBreakthroughMm: number;
}

function computeBounds(points: Vec3[]): BoundingBox {
  if (points.length === 0) {
    return {
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
      minZ: 0,
      maxZ: 0,
      sizeX: 0,
      sizeY: 0,
      sizeZ: 0,
    };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    sizeX: Math.max(0, maxX - minX),
    sizeY: Math.max(0, maxY - minY),
    sizeZ: Math.max(0, maxZ - minZ),
  };
}

function normalizeVec(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-9) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function rotatePoint(p: Vec3, orient: TransformOrientation): Vec3 {
  let { x, y, z } = p;

  const rx = (orient.rotXDeg * Math.PI) / 180;
  if (rx !== 0) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const ny = y * c - z * s;
    const nz = y * s + z * c;
    y = ny;
    z = nz;
  }

  const ry = (orient.rotYDeg * Math.PI) / 180;
  if (ry !== 0) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const nx = x * c + z * s;
    const nz = -x * s + z * c;
    x = nx;
    z = nz;
  }

  const rz = (orient.rotZDeg * Math.PI) / 180;
  if (rz !== 0) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }

  return { x, y, z };
}

export function applyOrientPoint(p: Vec3, orient: TransformOrientation): Vec3 {
  const r = rotatePoint(p, orient);
  return {
    x: orient.mirrorX ? -r.x : r.x,
    y: orient.mirrorY ? -r.y : r.y,
    z: r.z,
  };
}

export function applyOrientDir(v: Vec3, orient: TransformOrientation): Vec3 {
  const r = rotatePoint(v, orient);
  return normalizeVec({
    x: orient.mirrorX ? -r.x : r.x,
    y: orient.mirrorY ? -r.y : r.y,
    z: r.z,
  });
}

export function detectOptimalYOrientation(
  bounds: BoundingBox,
  samplePoints?: Vec3[]
): TransformOrientation {
  const baseCandidates: TransformOrientation[] = [
    { rotXDeg: 0, rotYDeg: 0, rotZDeg: 0 },
    { rotXDeg: 0, rotYDeg: 0, rotZDeg: 90 },
    { rotXDeg: 90, rotYDeg: 0, rotZDeg: 0 },
    { rotXDeg: 90, rotYDeg: 0, rotZDeg: 90 },
    { rotXDeg: 0, rotYDeg: 90, rotZDeg: 0 },
    { rotXDeg: 0, rotYDeg: 90, rotZDeg: 90 },
  ];

  const corners: Vec3[] = [
    { x: bounds.minX, y: bounds.minY, z: bounds.minZ },
    { x: bounds.maxX, y: bounds.minY, z: bounds.minZ },
    { x: bounds.minX, y: bounds.maxY, z: bounds.minZ },
    { x: bounds.maxX, y: bounds.maxY, z: bounds.minZ },
    { x: bounds.minX, y: bounds.minY, z: bounds.maxZ },
    { x: bounds.maxX, y: bounds.minY, z: bounds.maxZ },
    { x: bounds.minX, y: bounds.maxY, z: bounds.maxZ },
    { x: bounds.maxX, y: bounds.maxY, z: bounds.maxZ },
  ];

  let best = baseCandidates[0];
  let bestScore = -Infinity;

  for (const cand of baseCandidates) {
    const rotated = corners.map((c) => rotatePoint(c, cand));
    const b = computeBounds(rotated);
    // Priority: 1) Longest axis along Y, 2) Wide side flat on X (sizeX >= sizeZ) for vacuum pod suction, 3) Smallest thickness along Z
    let score = b.sizeY * 1000 + b.sizeX * 200 - b.sizeZ * 200;
    if (cand.rotXDeg === 0 && cand.rotYDeg === 0 && cand.rotZDeg === 0) {
      score += 0.01;
    }
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  if (samplePoints && samplePoints.length > 0) {
    const rotNormal = samplePoints.map((p) => rotatePoint(p, best));
    const bNorm = computeBounds(rotNormal);
    const tol = Math.max(1.2, bNorm.sizeZ * 0.04);
    let bottomCount = 0;
    let topCount = 0;
    for (const p of rotNormal) {
      if (p.z <= bNorm.minZ + tol) bottomCount++;
      if (p.z >= bNorm.maxZ - tol) topCount++;
    }
    if (topCount > bottomCount * 1.35 + 4) {
      return {
        rotXDeg: best.rotXDeg,
        rotYDeg: (best.rotYDeg + 180) % 360,
        rotZDeg: best.rotZDeg,
        mirrorX: false,
        mirrorY: false,
      };
    }
  }

  return { ...best, mirrorX: false, mirrorY: false };
}

export function transformStepSamples(
  points: Vec3[],
  orient: TransformOrientation,
  podHeightMm: number
): { points: Vec3[]; bounds: BoundingBox; shiftVector: Vec3 } {
  if (points.length === 0) {
    return {
      points: [],
      bounds: computeBounds([]),
      shiftVector: { x: 0, y: 0, z: 0 },
    };
  }

  const rotated = points.map((p) => applyOrientPoint(p, orient));
  const rotBounds = computeBounds(rotated);

  const shiftX = -(rotBounds.minX + rotBounds.maxX) / 2;
  const shiftY = -(rotBounds.minY + rotBounds.maxY) / 2;
  const shiftZ = podHeightMm - rotBounds.minZ;

  const shifted = rotated.map((p) => ({
    x: p.x + shiftX,
    y: p.y + shiftY,
    z: p.z + shiftZ,
  }));

  return {
    points: shifted,
    bounds: computeBounds(shifted),
    shiftVector: {
      x: Number(shiftX.toFixed(3)),
      y: Number(shiftY.toFixed(3)),
      z: Number(shiftZ.toFixed(3)),
    },
  };
}

function tfPoint(
  p: Vec3,
  orient: TransformOrientation,
  shiftVector: Vec3
): Vec3 {
  const r = applyOrientPoint(p, orient);
  return {
    x: r.x + shiftVector.x,
    y: r.y + shiftVector.y,
    z: r.z + shiftVector.z,
  };
}

export function extractFeaturesAfterTransform(
  parsed: ParsedStepModel,
  orient: TransformOrientation,
  shiftVector: Vec3,
  bounds: BoundingBox
): {
  holes: ThroughHoleFeature[];
  sideSlots: SideSlotFeature[];
  endPattern: TopEndPattern;
  specialFeatures: SpecialFeaturesSummary;
} {
  const holes: ThroughHoleFeature[] = [];
  const sideSlots: SideSlotFeature[] = [];

  const addHoleIfUnique = (
    x: number,
    y: number,
    dia: number,
    depthMm?: number
  ) => {
    if (dia < 2 || dia > 65) return;
    const r = dia / 2;
    // A true bore hole cannot break out past or sit tangent on the beam's outer silhouette edges
    if (
      x - r < bounds.minX + 0.8 ||
      x + r > bounds.maxX - 0.8 ||
      y - r < bounds.minY + 0.8 ||
      y + r > bounds.maxY - 0.8
    ) {
      return;
    }
    const tol = Math.max(3.5, dia * 0.35);
    const existing = holes.find(
      (h) => Math.hypot(h.x - x, h.y - y) < tol && Math.abs(h.diameterMm - dia) < 2.5
    );
    if (existing) {
      if (depthMm && (!existing.depthMm || depthMm > existing.depthMm)) {
        existing.depthMm = Number(depthMm.toFixed(1));
        existing.isThrough = depthMm >= bounds.sizeZ * 0.82;
        existing.machiningMode =
          existing.diameterMm > 14 || existing.isThrough === false
            ? "fraesen_helikal"
            : "bohren";
      }
      return;
    }
    const isThrough = depthMm ? depthMm >= bounds.sizeZ * 0.82 : true;
    const machiningMode: "bohren" | "fraesen_helikal" =
      dia > 14 || !isThrough ? "fraesen_helikal" : "bohren";
    holes.push({
      id: `hole-${holes.length + 1}`,
      x: Number(x.toFixed(1)) || 0,
      y: Number(y.toFixed(1)) || 0,
      diameterMm: Number(dia.toFixed(1)),
      depthMm: depthMm ? Number(depthMm.toFixed(1)) : undefined,
      isThrough,
      machiningMode,
      source: "erkannt",
    });
  };

  // Transform all B-Rep faces once (facePoints & loopPts already contain sampled circular arc & B-spline extrema!)
  const tfFaces = parsed.rawFaces.map((f) => {
    const allPts = f.allPoints.map((p) => tfPoint(p, orient, shiftVector));
    const faceBounds = computeBounds(allPts);
    const normal = f.axisOrNormal
      ? applyOrientDir(f.axisOrNormal, orient)
      : null;
    const origin = f.origin ? tfPoint(f.origin, orient, shiftVector) : null;

    const tfCircle = (c: RawStepCircle) => ({
      center: tfPoint(c.center, orient, shiftVector),
      axis: applyOrientDir(c.axis, orient),
      radiusMm: c.radiusMm,
      isFullCircle: c.isFullCircle,
      arcPoints: c.arcPoints
        ? c.arcPoints.map((p) => tfPoint(p, orient, shiftVector))
        : undefined,
    });

    const loops = f.loops.map((lp) => {
      const pts = lp.points.map((p) => tfPoint(p, orient, shiftVector));
      const lpBounds = computeBounds(pts);
      const circles = lp.circles.map(tfCircle);
      return {
        isOuterExplicit: lp.isOuterExplicit,
        pts,
        bounds: lpBounds,
        areaProxy:
          Math.max(lpBounds.sizeX, 0.1) * Math.max(lpBounds.sizeY, 0.1) +
          Math.max(lpBounds.sizeY, 0.1) * Math.max(lpBounds.sizeZ, 0.1) +
          Math.max(lpBounds.sizeX, 0.1) * Math.max(lpBounds.sizeZ, 0.1),
        circles,
      };
    });

    // Determine outer vs inner loops (if no explicit FACE_OUTER_BOUND, largest loop is outer)
    const hasExplicitOuter = loops.some((l) => l.isOuterExplicit);
    let maxAreaIdx = 0;
    if (!hasExplicitOuter && loops.length > 1) {
      let bestA = -1;
      loops.forEach((l, i) => {
        if (l.areaProxy > bestA) {
          bestA = l.areaProxy;
          maxAreaIdx = i;
        }
      });
    }
    const innerLoops = loops.filter((l, i) =>
      hasExplicitOuter ? !l.isOuterExplicit : loops.length > 1 && i !== maxAreaIdx
    );

    return {
      surfaceType: f.surfaceType,
      normal,
      origin,
      radiusMm: f.radiusMm,
      sameSense: f.sameSense,
      faceBounds,
      allPts,
      innerLoops,
      circles: f.circles.map(tfCircle),
    };
  });

  // -------------------------------------------------------------------------
  // PASS 1: VERTICAL THROUGH-HOLES & BLIND BORES (Zero false outer end fillets!)
  // -------------------------------------------------------------------------

  // 1A: Inner loops on horizontal planar faces (|normal.z| > 0.85)
  for (const face of tfFaces) {
    if (
      face.surfaceType === "PLANE" &&
      face.normal &&
      Math.abs(face.normal.z) > 0.85 &&
      face.innerLoops.length > 0
    ) {
      for (const lp of face.innerLoops) {
        if (lp.circles.length > 0) {
          // Group circle edges by center in case a bore is split into two 180° semicircles
          const zGroups: Array<{ x: number; y: number; r: number }> = [];
          for (const c of lp.circles) {
            if (Math.abs(c.axis.z) > 0.85) {
              const dup = zGroups.find(
                (g) => Math.hypot(g.x - c.center.x, g.y - c.center.y) < 1.5
              );
              if (!dup) {
                zGroups.push({ x: c.center.x, y: c.center.y, r: c.radiusMm });
              }
            }
          }
          for (const g of zGroups) {
            addHoleIfUnique(g.x, g.y, g.r * 2);
          }
        } else if (lp.pts.length >= 6) {
          const dx = lp.bounds.sizeX;
          const dy = lp.bounds.sizeY;
          const maxD = Math.max(dx, dy);
          const minD = Math.min(dx, dy);
          if (minD >= 2.5 && maxD <= 45 && maxD / Math.max(0.1, minD) <= 1.28) {
            addHoleIfUnique(
              (lp.bounds.minX + lp.bounds.maxX) / 2,
              (lp.bounds.minY + lp.bounds.maxY) / 2,
              (dx + dy) / 2
            );
          }
        }
      }
    }
  }

  // 1B: Vertical closed 360° cylinders (rejects 90° corner fillets and 180° rounded bar ends!)
  for (const cyl of parsed.rawCylinders) {
    const rotAxis = applyOrientDir(cyl.axis, orient);
    const cPt = tfPoint(cyl.center, orient, shiftVector);
    const dia = cyl.radiusMm * 2;
    const r = cyl.radiusMm;
    if (Math.abs(rotAxis.z) > 0.85 && dia >= 2 && dia <= 45) {
      const tfPts = cyl.facePoints.map((p) => tfPoint(p, orient, shiftVector));
      const fb = computeBounds(tfPts);
      const depth = tfPts.length >= 2 ? fb.sizeZ : undefined;

      // Full-bore check: either explicit 360° closed seam edge OR arc points span >= 88% of diameter in BOTH X and Y!
      // (A 90° corner fillet only spans 0.5*dia in X and Y; a 180° rounded bar end only spans 0.5*dia along Y!)
      const isFull360Bore =
        Boolean(cyl.hasFullCircleEdge) ||
        (tfPts.length >= 4 && fb.sizeX >= dia * 0.88 && fb.sizeY >= dia * 0.88);

      // Synthetic STEP fallback (no ADVANCED_FACE edge points): require center + radius strictly well inside outer beam walls
      const isStrictSyntheticInner =
        tfPts.length === 0 &&
        cPt.x - r >= bounds.minX + 2.0 &&
        cPt.x + r <= bounds.maxX - 2.0 &&
        cPt.y - r >= bounds.minY + 2.0 &&
        cPt.y + r <= bounds.maxY - 2.0;

      if (isFull360Bore || isStrictSyntheticInner) {
        addHoleIfUnique(cPt.x, cPt.y, dia, depth);
      }
    }
  }

  // 1C: Standalone full-360° vertical circles (or matched 180° semicircle pairs) strictly inside bounds
  const zCircles: Array<{
    x: number;
    y: number;
    z: number;
    r: number;
    isFull: boolean;
  }> = [];
  for (const cir of parsed.rawCircles) {
    const rotAxis = applyOrientDir(cir.axis, orient);
    const cPt = tfPoint(cir.center, orient, shiftVector);
    const dia = cir.radiusMm * 2;
    if (Math.abs(rotAxis.z) > 0.85 && dia >= 2 && dia <= 45) {
      zCircles.push({
        x: cPt.x,
        y: cPt.y,
        z: cPt.z,
        r: cir.radiusMm,
        isFull: Boolean(cir.isFullCircle),
      });
    }
  }
  for (let i = 0; i < zCircles.length; i++) {
    const c = zCircles[i];
    const hasMatchingArcAtCenter =
      c.isFull ||
      zCircles.some(
        (other, j) =>
          j !== i &&
          Math.hypot(other.x - c.x, other.y - c.y) < 0.8 &&
          Math.abs(other.z - c.z) < 0.8 &&
          Math.abs(other.r - c.r) < 0.5
      );
    if (hasMatchingArcAtCenter) {
      addHoleIfUnique(c.x, c.y, c.r * 2);
    }
  }

  // -------------------------------------------------------------------------
  // PASS 2: LATERAL SIDE MILLINGS / ROUNDED LANGLÖCHER / POCKETS (-X & +X)
  // -------------------------------------------------------------------------
  const addOrMergeSideSlot = (cand: Omit<SideSlotFeature, "id">) => {
    if (cand.lengthMm < 2.5 || cand.widthMm < 2.0) return;
    // Ignore features spanning virtually the entire side of the bar (>92% Y & >88% Z)
    if (
      cand.lengthMm > bounds.sizeY * 0.92 &&
      cand.widthMm > bounds.sizeZ * 0.88
    ) {
      return;
    }

    const cY0 = cand.yCenter - cand.lengthMm / 2;
    const cY1 = cand.yCenter + cand.lengthMm / 2;
    const cZ0 = cand.zCenter - cand.widthMm / 2;
    const cZ1 = cand.zCenter + cand.widthMm / 2;

    // Only merge if the two Y-Z rectangles actually overlap substantially (never merge distinct adjacent slots!)
    const existing = sideSlots.find((s) => {
      if (s.side !== cand.side) return false;
      const sY0 = s.yCenter - s.lengthMm / 2;
      const sY1 = s.yCenter + s.lengthMm / 2;
      const sZ0 = s.zCenter - s.widthMm / 2;
      const sZ1 = s.zCenter + s.widthMm / 2;
      const overlapY = Math.min(sY1, cY1) - Math.max(sY0, cY0);
      const overlapZ = Math.min(sZ1, cZ1) - Math.max(sZ0, cZ0);
      const minLen = Math.min(s.lengthMm, cand.lengthMm);
      const minWid = Math.min(s.widthMm, cand.widthMm);
      return (
        overlapY >= Math.min(4.0, minLen * 0.45) &&
        overlapZ >= Math.min(2.5, minWid * 0.45)
      );
    });

    if (existing) {
      // Take geometric UNION in Y & Z so rounded ends & exact center stay centered!
      const sY0 = existing.yCenter - existing.lengthMm / 2;
      const sY1 = existing.yCenter + existing.lengthMm / 2;
      const sZ0 = existing.zCenter - existing.widthMm / 2;
      const sZ1 = existing.zCenter + existing.widthMm / 2;
      const uY0 = Math.min(sY0, cY0);
      const uY1 = Math.max(sY1, cY1);
      const uZ0 = Math.min(sZ0, cZ0);
      const uZ1 = Math.max(sZ1, cZ1);
      existing.yCenter = Number(((uY0 + uY1) / 2).toFixed(1));
      existing.zCenter = Number(((uZ0 + uZ1) / 2).toFixed(1));
      existing.lengthMm = Number((uY1 - uY0).toFixed(1));
      existing.widthMm = Number((uZ1 - uZ0).toFixed(1));
      existing.depthMm = Number(
        Math.max(existing.depthMm, cand.depthMm).toFixed(1)
      );
      if (
        cand.kindLabel === "Langloch" ||
        (cand.kindLabel === "Langloch / Einfräsung" &&
          existing.kindLabel === "Seitl. Fräsung / Tasche")
      ) {
        existing.kindLabel = cand.kindLabel;
      }
      return;
    }

    sideSlots.push({
      ...cand,
      id: `slot-${sideSlots.length + 1}`,
      yCenter: Number(cand.yCenter.toFixed(1)),
      zCenter: Number(cand.zCenter.toFixed(1)),
      lengthMm: Number(cand.lengthMm.toFixed(1)),
      widthMm: Number(cand.widthMm.toFixed(1)),
      depthMm: Number(Math.max(1.5, cand.depthMm).toFixed(1)),
    });
  };

  // Pre-collect recessed side planes (|normal.x| > 0.85 inside minX+1.5 .. maxX-1.5) for exact depth lookup
  const recessedSidePlanes = tfFaces.filter(
    (f) =>
      f.surfaceType === "PLANE" &&
      f.normal &&
      Math.abs(f.normal.x) > 0.85 &&
      f.allPts.length >= 3 &&
      f.faceBounds.maxX > bounds.minX + 1.5 &&
      f.faceBounds.minX < bounds.maxX - 1.5
  );

  // 2A: Inner cutout loops on side planar walls (now with sampled circular arcs & B-splines for exact outer R bounds!)
  for (const face of tfFaces) {
    if (
      face.surfaceType === "PLANE" &&
      face.normal &&
      Math.abs(face.normal.x) > 0.85 &&
      face.innerLoops.length > 0
    ) {
      const fx = (face.faceBounds.minX + face.faceBounds.maxX) / 2;
      const midX = (bounds.minX + bounds.maxX) / 2;
      const onLeftWall = Math.abs(fx - bounds.minX) < 6.0 || fx < midX;
      const side: "links (-X)" | "rechts (+X)" = onLeftWall
        ? "links (-X)"
        : "rechts (+X)";

      for (const lp of face.innerLoops) {
        const yCenter = (lp.bounds.minY + lp.bounds.maxY) / 2;
        const zCenter = (lp.bounds.minZ + lp.bounds.maxZ) / 2;
        let lenY = lp.bounds.sizeY;
        let widZ = lp.bounds.sizeZ;
        if (lp.circles.length > 0 && lenY < 1) {
          const maxR = Math.max(...lp.circles.map((c) => c.radiusMm));
          lenY = maxR * 2;
          widZ = maxR * 2;
        }
        // Match recessed floor plane overlapping this cutout to get exact pocket depth
        let foundFloor = false;
        let depthMm = Math.min(20, bounds.sizeX * 0.25);
        for (const floor of recessedSidePlanes) {
          const overlapY =
            Math.min(floor.faceBounds.maxY, lp.bounds.maxY) -
            Math.max(floor.faceBounds.minY, lp.bounds.minY);
          const overlapZ =
            Math.min(floor.faceBounds.maxZ, lp.bounds.maxZ) -
            Math.max(floor.faceBounds.minZ, lp.bounds.minZ);
          if (overlapY >= Math.min(3, lenY * 0.4) && overlapZ >= Math.min(2, widZ * 0.4)) {
            const flX = (floor.faceBounds.minX + floor.faceBounds.maxX) / 2;
            const d = side === "links (-X)" ? flX - fx : fx - flX;
            if (d >= 1.5 && d < bounds.sizeX * 0.95) {
              depthMm = d;
              foundFloor = true;
              break;
            }
          }
        }
        // Check if matching inner cutout also exists on the opposite side wall with no floor (through-Langloch!)
        const isThroughAcrossX =
          !foundFloor &&
          tfFaces.some(
            (opp) =>
              opp !== face &&
              opp.surfaceType === "PLANE" &&
              opp.normal &&
              Math.abs(opp.normal.x) > 0.85 &&
              Math.abs((opp.faceBounds.minX + opp.faceBounds.maxX) / 2 - fx) >
                bounds.sizeX * 0.7 &&
              opp.innerLoops.some(
                (olp) =>
                  Math.abs((olp.bounds.minY + olp.bounds.maxY) / 2 - yCenter) < 2.5 &&
                  Math.abs((olp.bounds.minZ + olp.bounds.maxZ) / 2 - zCenter) < 2.5
              )
          );
        if (isThroughAcrossX) {
          depthMm = bounds.sizeX;
          // Keep only the first side entry for a through-slot so it is not duplicated as 2 slots
          const dupThrough = sideSlots.some(
            (s) =>
              Math.abs(s.yCenter - yCenter) < 4 &&
              Math.abs(s.zCenter - zCenter) < 3 &&
              s.depthMm >= bounds.sizeX * 0.9
          );
          if (dupThrough) continue;
        }

        const hasRoundedEnds = lp.circles.length >= 2;
        const isRoundBore =
          lp.circles.length > 0 && Math.abs(lenY - widZ) < 1.8;
        addOrMergeSideSlot({
          side,
          yCenter,
          zCenter,
          lengthMm: lenY,
          widthMm: widZ,
          depthMm,
          kindLabel: isThroughAcrossX
            ? "Durchgangs-Langloch"
            : isRoundBore
            ? "Seitenbohrung"
            : hasRoundedEnds
            ? "Langloch"
            : "Langloch / Einfräsung",
          source: "erkannt",
        });
      }
    }
  }

  // 2B: Recessed side pocket floors (PLANE strictly inside beam; exclude open front/rear end shoulders at minY/maxY!)
  for (const floor of recessedSidePlanes) {
    // Reject open tenon shoulders / steps touching the front or back Stirnseite edge
    if (
      floor.faceBounds.minY <= bounds.minY + 0.5 ||
      floor.faceBounds.maxY >= bounds.maxY - 0.5
    ) {
      continue;
    }
    const flX = (floor.faceBounds.minX + floor.faceBounds.maxX) / 2;
    const distFromLeft = flX - bounds.minX;
    const distFromRight = bounds.maxX - flX;

    // Deterministically pick nearer outer wall when clearly asymmetric (avoids flipped sameSense giving 55 mm depth!)
    let side: "links (-X)" | "rechts (+X)";
    if (Math.abs(distFromLeft - distFromRight) > 3.0) {
      side = distFromLeft < distFromRight ? "links (-X)" : "rechts (+X)";
    } else if (floor.normal && Math.abs(floor.normal.x) > 0.85) {
      const effectiveNormalX = floor.sameSense ? floor.normal.x : -floor.normal.x;
      side = effectiveNormalX <= 0 ? "links (-X)" : "rechts (+X)";
    } else {
      side = distFromLeft <= distFromRight ? "links (-X)" : "rechts (+X)";
    }

    const depthMm = side === "links (-X)" ? distFromLeft : distFromRight;
    if (depthMm < 1.5 || depthMm > bounds.sizeX * 0.92) continue;
    if (floor.faceBounds.sizeY < 3 || floor.faceBounds.sizeZ < 3) continue;

    const yCenter = (floor.faceBounds.minY + floor.faceBounds.maxY) / 2;
    const zCenter = (floor.faceBounds.minZ + floor.faceBounds.maxZ) / 2;
    const hasArcs = floor.circles.length >= 2;
    addOrMergeSideSlot({
      side,
      yCenter,
      zCenter,
      lengthMm: floor.faceBounds.sizeY,
      widthMm: floor.faceBounds.sizeZ,
      depthMm,
      kindLabel: hasArcs ? "Langloch" : "Seitl. Fräsung / Tasche",
      source: "erkannt",
    });
  }

  // 2C: Horizontal X-axis cylinders (rounded Langloch end cheeks & side bores)
  // Carefully reject outer edge/corner fillets & Stirnseiten-roundings!
  const xCylCandidates: Array<{
    side: "links (-X)" | "rechts (+X)";
    isThroughX: boolean;
    xMid: number;
    xMin: number;
    xMax: number;
    y: number;
    z: number;
    radiusMm: number;
    depthMm: number;
    arcYMin: number;
    arcYMax: number;
    arcZMin: number;
    arcZMax: number;
    hasFullPoints: boolean;
  }> = [];

  for (const cyl of parsed.rawCylinders) {
    const rotAxis = applyOrientDir(cyl.axis, orient);
    const cPt = tfPoint(cyl.center, orient, shiftVector);
    const dia = cyl.radiusMm * 2;
    if (
      Math.abs(rotAxis.x) > 0.85 &&
      Math.abs(rotAxis.y) < 0.25 &&
      dia >= 3 &&
      dia <= 45
    ) {
      const tfPts = cyl.facePoints.map((p) => tfPoint(p, orient, shiftVector));
      const fb = computeBounds(tfPts);
      const hasPts = tfPts.length >= 2;

      if (hasPts) {
        const atTopOrBotEdge =
          fb.minZ <= bounds.minZ + 0.4 || fb.maxZ >= bounds.maxZ - 0.4;
        const isQuarterFillet = fb.sizeZ < cyl.radiusMm * 1.45;
        const atBeamEndY =
          fb.minY <= bounds.minY + 0.5 || fb.maxY >= bounds.maxY - 0.5;
        const isFullBeamEdge = fb.sizeX > bounds.sizeX * 0.9;
        // Reject top/bottom edge fillets, quarter fillets, and Stirnseite Y-end bevels/noses
        if (atTopOrBotEdge && (isQuarterFillet || isFullBeamEdge)) {
          continue;
        }
        if (atBeamEndY && (isQuarterFillet || fb.sizeX > bounds.sizeX * 0.45)) {
          continue;
        }
      } else {
        // Synthetic fallback: ignore if right on Z edge or Y end
        if (
          cPt.z - cyl.radiusMm <= bounds.minZ + 0.4 ||
          cPt.z + cyl.radiusMm >= bounds.maxZ - 0.4 ||
          cPt.y - cyl.radiusMm <= bounds.minY + 0.5 ||
          cPt.y + cyl.radiusMm >= bounds.maxY - 0.5
        ) {
          continue;
        }
      }

      const isThroughX = hasPts && fb.sizeX >= bounds.sizeX * 0.85;
      const midX = hasPts ? (fb.minX + fb.maxX) / 2 : cPt.x;
      // Keep through-X cylinders consistently on "links (-X)" so both ends of a through-slot always pair!
      const side: "links (-X)" | "rechts (+X)" = isThroughX
        ? "links (-X)"
        : midX <= (bounds.minX + bounds.maxX) / 2
        ? "links (-X)"
        : "rechts (+X)";
      const distWallFromMid =
        side === "links (-X)" ? midX - bounds.minX : bounds.maxX - midX;
      const hasCylinderSpan = hasPts && fb.sizeX > 1.5;
      const depthMm = isThroughX
        ? bounds.sizeX
        : hasCylinderSpan
        ? side === "links (-X)"
          ? Math.max(fb.sizeX, fb.maxX - bounds.minX)
          : Math.max(fb.sizeX, bounds.maxX - fb.minX)
        : distWallFromMid >= 2.0 && distWallFromMid <= bounds.sizeX * 0.92
        ? distWallFromMid
        : Math.min(24, bounds.sizeX * 0.25);

      xCylCandidates.push({
        side,
        isThroughX,
        xMid: midX,
        xMin: hasPts ? fb.minX : cPt.x,
        xMax: hasPts ? fb.maxX : cPt.x,
        y: cPt.y,
        z: cPt.z,
        radiusMm: cyl.radiusMm,
        depthMm,
        arcYMin: hasPts ? Math.min(fb.minY, cPt.y - cyl.radiusMm) : cPt.y - cyl.radiusMm,
        arcYMax: hasPts ? Math.max(fb.maxY, cPt.y + cyl.radiusMm) : cPt.y + cyl.radiusMm,
        arcZMin: hasPts ? fb.minZ : cPt.z - cyl.radiusMm,
        arcZMax: hasPts ? fb.maxZ : cPt.z + cyl.radiusMm,
        hasFullPoints: hasCylinderSpan,
      });
    }
  }

  // Refine already-found slots only with diameter-compatible cheek cylinders
  const usedXCyl = new Set<number>();
  for (let i = 0; i < xCylCandidates.length; i++) {
    const c = xCylCandidates[i];
    const match = sideSlots.find(
      (s) =>
        (s.side === c.side || (c.isThroughX && s.depthMm >= bounds.sizeX * 0.85)) &&
        Math.abs(c.radiusMm * 2 - Math.min(s.widthMm, s.lengthMm)) <= 3.5 &&
        c.y >= s.yCenter - s.lengthMm / 2 - c.radiusMm * 1.4 &&
        c.y <= s.yCenter + s.lengthMm / 2 + c.radiusMm * 1.4 &&
        c.z >= s.zCenter - s.widthMm / 2 - 2.0 &&
        c.z <= s.zCenter + s.widthMm / 2 + 2.0
    );
    if (match) {
      usedXCyl.add(i);
      const mY0 = Math.min(match.yCenter - match.lengthMm / 2, c.arcYMin);
      const mY1 = Math.max(match.yCenter + match.lengthMm / 2, c.arcYMax);
      const mZ0 = Math.min(match.zCenter - match.widthMm / 2, c.arcZMin);
      const mZ1 = Math.max(match.zCenter + match.widthMm / 2, c.arcZMax);
      match.yCenter = Number(((mY0 + mY1) / 2).toFixed(1));
      match.zCenter = Number(((mZ0 + mZ1) / 2).toFixed(1));
      match.lengthMm = Number((mY1 - mY0).toFixed(1));
      match.widthMm = Number((mZ1 - mZ0).toFixed(1));
      if (c.isThroughX || c.hasFullPoints) {
        match.depthMm = Number(Math.max(match.depthMm, c.depthMm).toFixed(1));
      }
      if (match.kindLabel === "Seitl. Fräsung / Tasche") {
        match.kindLabel = "Langloch";
      }
    }
  }

  // Pair remaining X-cylinders by SORTED Y within each (side, z) track — ALWAYS nearest neighbor!
  const remainingIndices = xCylCandidates
    .map((_, idx) => idx)
    .filter((idx) => !usedXCyl.has(idx))
    .sort((i1, i2) => xCylCandidates[i1].y - xCylCandidates[i2].y);

  for (let k = 0; k < remainingIndices.length; k++) {
    const i = remainingIndices[k];
    if (usedXCyl.has(i)) continue;
    const a = xCylCandidates[i];

    let bestPartner = -1;
    let bestDistY = Infinity;
    for (let m = k + 1; m < remainingIndices.length; m++) {
      const j = remainingIndices[m];
      if (usedXCyl.has(j)) continue;
      const b = xCylCandidates[j];
      const dy = b.y - a.y;
      if (dy > Math.min(350, bounds.sizeY * 0.65)) break;
      if (
        a.side === b.side &&
        Math.abs(a.z - b.z) < 1.5 &&
        Math.abs(a.xMid - b.xMid) < 3.5 &&
        Math.abs(a.radiusMm - b.radiusMm) < 1.0 &&
        dy > 3.0 &&
        dy < bestDistY
      ) {
        bestDistY = dy;
        bestPartner = j;
        break;
      }
    }

    if (bestPartner !== -1) {
      usedXCyl.add(i);
      usedXCyl.add(bestPartner);
      const b = xCylCandidates[bestPartner];
      const rMax = Math.max(a.radiusMm, b.radiusMm);
      const minY = Math.min(a.y, b.y) - rMax;
      const maxY = Math.max(a.y, b.y) + rMax;
      addOrMergeSideSlot({
        side: a.side,
        yCenter: (minY + maxY) / 2,
        zCenter: (a.z + b.z) / 2,
        lengthMm: maxY - minY,
        widthMm: rMax * 2,
        depthMm: Math.max(a.depthMm, b.depthMm),
        kindLabel: a.isThroughX ? "Durchgangs-Langloch" : "Langloch",
        source: "erkannt",
      });
    }
  }

  // Unpaired remaining X cylinders (single side dowel bore, or vertical slot pair)
  const stillLeft = remainingIndices.filter((idx) => !usedXCyl.has(idx));
  for (let k = 0; k < stillLeft.length; k++) {
    const i = stillLeft[k];
    if (usedXCyl.has(i)) continue;
    const a = xCylCandidates[i];
    let vertPartner = -1;
    for (let m = k + 1; m < stillLeft.length; m++) {
      const j = stillLeft[m];
      if (usedXCyl.has(j)) continue;
      const b = xCylCandidates[j];
      if (
        a.side === b.side &&
        Math.abs(a.y - b.y) < 1.5 &&
        Math.abs(a.radiusMm - b.radiusMm) < 1.0 &&
        Math.abs(a.z - b.z) > 3.0
      ) {
        vertPartner = j;
        break;
      }
    }
    if (vertPartner !== -1) {
      usedXCyl.add(i);
      usedXCyl.add(vertPartner);
      const b = xCylCandidates[vertPartner];
      const rMax = Math.max(a.radiusMm, b.radiusMm);
      const minZ = Math.min(a.z, b.z) - rMax;
      const maxZ = Math.max(a.z, b.z) + rMax;
      addOrMergeSideSlot({
        side: a.side,
        yCenter: (a.y + b.y) / 2,
        zCenter: (minZ + maxZ) / 2,
        lengthMm: rMax * 2,
        widthMm: maxZ - minZ,
        depthMm: Math.max(a.depthMm, b.depthMm),
        kindLabel: "Langloch (vertikal)",
        source: "erkannt",
      });
    } else if (
      a.z - a.radiusMm > bounds.minZ + 1.0 &&
      a.z + a.radiusMm < bounds.maxZ - 1.0 &&
      a.y - a.radiusMm > bounds.minY + 2.0 &&
      a.y + a.radiusMm < bounds.maxY - 2.0
    ) {
      usedXCyl.add(i);
      addOrMergeSideSlot({
        side: a.side,
        yCenter: a.y,
        zCenter: a.z,
        lengthMm: a.radiusMm * 2,
        widthMm: a.radiusMm * 2,
        depthMm: a.depthMm,
        kindLabel: "Seitenbohrung",
        source: "erkannt",
      });
    }
  }

  // 2D: Standalone horizontal X-circles fallback ONLY for non-B-Rep wireframe STEP files
  // (Prevents false circle-pairing Langlöcher across unrelated edge fillets on real CAD B-Rep solids!)
  if (parsed.rawFaces.length === 0) {
    const xCirCandidates: Array<{
      side: "links (-X)" | "rechts (+X)";
      x: number;
      y: number;
      z: number;
      radiusMm: number;
    }> = [];

    for (const cir of parsed.rawCircles) {
      const rotAxis = applyOrientDir(cir.axis, orient);
      const cPt = tfPoint(cir.center, orient, shiftVector);
      const dia = cir.radiusMm * 2;
      if (Math.abs(rotAxis.x) > 0.85 && dia >= 3 && dia <= 45) {
        const side: "links (-X)" | "rechts (+X)" =
          cPt.x <= (bounds.minX + bounds.maxX) / 2 ? "links (-X)" : "rechts (+X)";
        if (
          cPt.z - cir.radiusMm > bounds.minZ + 0.8 &&
          cPt.z + cir.radiusMm < bounds.maxZ - 0.8 &&
          cPt.y - cir.radiusMm > bounds.minY + 2.0 &&
          cPt.y + cir.radiusMm < bounds.maxY - 2.0
        ) {
          xCirCandidates.push({
            side,
            x: cPt.x,
            y: cPt.y,
            z: cPt.z,
            radiusMm: cir.radiusMm,
          });
        }
      }
    }

    xCirCandidates.sort((a, b) => a.y - b.y);
    const usedXCir = new Set<number>();
    for (let i = 0; i < xCirCandidates.length; i++) {
      if (usedXCir.has(i)) continue;
      const a = xCirCandidates[i];
      const covered = sideSlots.some(
        (s) =>
          s.side === a.side &&
          a.y >= s.yCenter - s.lengthMm / 2 - a.radiusMm &&
          a.y <= s.yCenter + s.lengthMm / 2 + a.radiusMm &&
          a.z >= s.zCenter - s.widthMm / 2 - 2 &&
          a.z <= s.zCenter + s.widthMm / 2 + 2
      );
      if (covered) continue;

      let bestJ = -1;
      for (let j = i + 1; j < xCirCandidates.length; j++) {
        if (usedXCir.has(j)) continue;
        const b = xCirCandidates[j];
        const dy = b.y - a.y;
        if (dy > Math.min(350, bounds.sizeY * 0.65)) break;
        if (
          a.side === b.side &&
          Math.abs(a.z - b.z) < 1.5 &&
          Math.abs(a.radiusMm - b.radiusMm) < 1.0 &&
          dy > 3.0
        ) {
          bestJ = j;
          break;
        }
      }
      if (bestJ !== -1) {
        usedXCir.add(i);
        usedXCir.add(bestJ);
        const b = xCirCandidates[bestJ];
        const rMax = Math.max(a.radiusMm, b.radiusMm);
        const minY = Math.min(a.y, b.y) - rMax;
        const maxY = Math.max(a.y, b.y) + rMax;
        addOrMergeSideSlot({
          side: a.side,
          yCenter: (minY + maxY) / 2,
          zCenter: (a.z + b.z) / 2,
          lengthMm: maxY - minY,
          widthMm: rMax * 2,
          depthMm: Math.max(
            8,
            a.side === "links (-X)" ? a.x - bounds.minX : bounds.maxX - a.x
          ),
          kindLabel: "Langloch",
          source: "erkannt",
        });
      }
    }
  }

  // Sort holes and sideSlots cleanly from beam start (minY) to beam end (maxY)
  holes.sort((a, b) => a.y - b.y || a.x - b.x);
  sideSlots.sort((a, b) => a.yCenter - b.yCenter || a.zCenter - b.zCenter);

  // -------------------------------------------------------------------------
  // PASS 3: STIRNSEITIGE RUNDEN ALS MUSTER (AUF OBERSEITE Z_MAX PROJIZIERT)
  // -------------------------------------------------------------------------
  const endZoneDepth = Math.min(180, bounds.sizeY * 0.28);
  const endArcs: TopProjectedArc[] = [];

  const maybeAddEndArc = (
    centerX: number,
    centerY: number,
    radiusMm: number,
    arcPts?: Array<{ x: number; y: number }>
  ) => {
    if (radiusMm < 1.5 || radiusMm > Math.max(bounds.sizeX, bounds.sizeY)) return;
    // Skip any circle that belongs to an internal drill hole
    if (holes.some((h) => Math.hypot(h.x - centerX, h.y - centerY) < 2.0)) return;
    const isNearMinY = centerY - radiusMm <= bounds.minY + endZoneDepth;
    const isNearMaxY = centerY + radiusMm >= bounds.maxY - endZoneDepth;
    if (!isNearMinY && !isNearMaxY) return;
    const end: "Stirn Y-" | "Stirn Y+" =
      centerY <= (bounds.minY + bounds.maxY) / 2 ? "Stirn Y-" : "Stirn Y+";

    // Deduplicate identical XY arcs projected from bottom/top edges
    const dup = endArcs.find(
      (a) =>
        a.end === end &&
        Math.hypot(a.centerX - centerX, a.centerY - centerY) < 1.5 &&
        Math.abs(a.radiusMm - radiusMm) < 1.0
    );
    if (dup) {
      if (arcPts && arcPts.length > dup.ptsXY.length) {
        dup.ptsXY = arcPts;
      }
      return;
    }

    const ptsXY =
      arcPts && arcPts.length >= 2
        ? arcPts
        : (() => {
            // Build semicircular XY end arc toward the closer Y end (or corner quadrant)
            const pts: Array<{ x: number; y: number }> = [];
            const isFullWidth = radiusMm >= bounds.sizeX * 0.42;
            const startDeg =
              end === "Stirn Y-"
                ? isFullWidth
                  ? 180
                  : centerX < 0
                  ? 180
                  : 270
                : isFullWidth
                ? 0
                : centerX > 0
                ? 0
                : 90;
            const spanDeg = isFullWidth ? 180 : 90;
            for (let s = 0; s <= 12; s++) {
              const rad = ((startDeg + (s / 12) * spanDeg) * Math.PI) / 180;
              pts.push({
                x: Number((centerX + radiusMm * Math.cos(rad)).toFixed(2)),
                y: Number((centerY + radiusMm * Math.sin(rad)).toFixed(2)),
              });
            }
            return pts;
          })();

    endArcs.push({
      id: `endarc-${endArcs.length + 1}`,
      end,
      centerX: Number(centerX.toFixed(2)),
      centerY: Number(centerY.toFixed(2)),
      radiusMm: Number(radiusMm.toFixed(2)),
      ptsXY,
    });
  };

  for (const face of tfFaces) {
    for (const c of face.circles) {
      if (Math.abs(c.axis.z) > 0.85 && !c.isFullCircle) {
        maybeAddEndArc(
          c.center.x,
          c.center.y,
          c.radiusMm,
          c.arcPoints?.map((p) => ({
            x: Number(p.x.toFixed(2)),
            y: Number(p.y.toFixed(2)),
          }))
        );
      }
    }
  }
  for (const cir of parsed.rawCircles) {
    const rotAxis = applyOrientDir(cir.axis, orient);
    if (Math.abs(rotAxis.z) > 0.85 && !cir.isFullCircle) {
      const cPt = tfPoint(cir.center, orient, shiftVector);
      maybeAddEndArc(cPt.x, cPt.y, cir.radiusMm);
    }
  }

  // Build projected top XY end contour polylines from outer boundary points near minY & maxY
  const buildEndPolyline = (isMinYEnd: boolean): Array<{ x: number; y: number }> => {
    const threshY = isMinYEnd
      ? bounds.minY + Math.min(endZoneDepth, bounds.sizeX * 1.1)
      : bounds.maxY - Math.min(endZoneDepth, bounds.sizeX * 1.1);
    const bandPts: Array<{ x: number; y: number }> = [];
    for (const sp of parsed.samplePoints) {
      const p = tfPoint(sp, orient, shiftVector);
      if (isMinYEnd ? p.y <= threshY + 0.5 : p.y >= threshY - 0.5) {
        bandPts.push({ x: p.x, y: p.y });
      }
    }
    for (const a of endArcs) {
      if ((isMinYEnd && a.end === "Stirn Y-") || (!isMinYEnd && a.end === "Stirn Y+")) {
        for (const p of a.ptsXY) bandPts.push(p);
      }
    }
    if (bandPts.length < 3) return [];

    // Sample outer X-envelope across angle/X buckets so polyline traces the front/rear contour cleanly without zigzags
    const numBins = 24;
    const envPts: Array<{ x: number; y: number }> = [];
    const spanX = Math.max(1, bounds.sizeX);
    for (let b = 0; b <= numBins; b++) {
      const xLo = bounds.minX + (b / (numBins + 1)) * spanX;
      const xHi = bounds.minX + ((b + 1) / (numBins + 1)) * spanX;
      let best: { x: number; y: number } | null = null;
      for (const p of bandPts) {
        if (p.x >= xLo - 0.5 && p.x <= xHi + 0.5) {
          if (!best || (isMinYEnd ? p.y < best.y : p.y > best.y)) {
            best = p;
          }
        }
      }
      if (best) envPts.push(best);
    }
    if (!isMinYEnd) envPts.reverse();
    return extendEndContourWithRunInOut(envPts, bounds, 18);
  };

  const extendEndContourWithRunInOut = (
    rawPts: Array<{ x: number; y: number }>,
    box: BoundingBox,
    extensionMm = 18
  ): Array<{ x: number; y: number }> => {
    if (rawPts.length < 2) return rawPts;
    const deduped: Array<{ x: number; y: number }> = [rawPts[0]];
    for (let i = 1; i < rawPts.length; i++) {
      const prev = deduped[deduped.length - 1];
      if (Math.hypot(rawPts[i].x - prev.x, rawPts[i].y - prev.y) >= 0.4) {
        deduped.push(rawPts[i]);
      }
    }
    if (deduped.length < 2) return deduped;

    const midX = (box.minX + box.maxX) / 2;
    const buildTail = (
      endPt: { x: number; y: number },
      adjPt: { x: number; y: number }
    ): Array<{ x: number; y: number }> => {
      const dx = endPt.x - adjPt.x;
      const dy = endPt.y - adjPt.y;
      const len = Math.hypot(dx, dy) || 1;
      const tx = dx / len;
      const ty = dy / len;
      const outSignX = endPt.x <= midX ? -1 : 1;
      const r = (v: number) => Number(v.toFixed(2));

      // If tangent already points clearly outward past the beam width, extend straight along tangent
      if (tx * outSignX >= 0.35) {
        return [
          { x: r(endPt.x + tx * (extensionMm * 0.35)), y: r(endPt.y + ty * (extensionMm * 0.35)) },
          { x: r(endPt.x + tx * extensionMm), y: r(endPt.y + ty * extensionMm) },
        ];
      }

      // Otherwise blend smoothly past the corner tangent without gouging the planed longitudinal side
      const overlapPt = {
        x: r(endPt.x + tx * 4.0 + outSignX * 1.8),
        y: r(endPt.y + ty * 4.0),
      };
      const flarePt = {
        x: r(overlapPt.x + outSignX * (extensionMm - 3.0)),
        y: r(overlapPt.y + ty * 5.0),
      };
      return [overlapPt, flarePt];
    };

    const startTail = buildTail(deduped[0], deduped[1]).reverse();
    const endTail = buildTail(deduped[deduped.length - 1], deduped[deduped.length - 2]);
    return [...startTail, ...deduped, ...endTail];
  };

  const extendedEndArcs = endArcs.map((a) => ({
    ...a,
    ptsXY: extendEndContourWithRunInOut(a.ptsXY, bounds, 18),
  }));

  const endPattern: TopEndPattern = {
    zPlane: Number(bounds.maxZ.toFixed(2)),
    arcs: extendedEndArcs,
    stirnMinYLoop: buildEndPolyline(true),
    stirnMaxYLoop: buildEndPolyline(false),
  };

  // -------------------------------------------------------------------------
  // PASS 4: TASCHEN VON OBEN, SCHWALBENSCHWÄNZE, KREISSÄGE & GEBOGENER BLOCK
  // -------------------------------------------------------------------------
  const topPockets: TopPocketFeature[] = [];
  const dovetails: DovetailFeature[] = [];
  const sawCuts: SawCutFeature[] = [];

  // 4A: Taschen von oben (nur echte nach +Z offene, innenliegende Taschenböden)
  for (const face of tfFaces) {
    if (
      face.surfaceType === "PLANE" &&
      face.normal &&
      Math.abs(face.normal.z) > 0.92 &&
      face.allPts.length >= 3
    ) {
      // Nur Flächen mit nach oben (+Z) zeigender Außennormale (keine Unterseiten / Decken von seitl. Langlöchern!)
      const effectiveNz = face.sameSense ? face.normal.z : -face.normal.z;
      if (effectiveNz < 0.85) continue;

      const zFloor = (face.faceBounds.minZ + face.faceBounds.maxZ) / 2;
      const depthFromTop = bounds.maxZ - zFloor;
      const isStrictlyInteriorXY =
        face.faceBounds.minX >= bounds.minX + 1.5 &&
        face.faceBounds.maxX <= bounds.maxX - 1.5 &&
        face.faceBounds.minY >= bounds.minY + 1.5 &&
        face.faceBounds.maxY <= bounds.maxY - 1.5;

      if (
        isStrictlyInteriorXY &&
        depthFromTop >= 2.0 &&
        zFloor >= bounds.minZ + 2.0 &&
        face.faceBounds.sizeX >= 10.0 &&
        face.faceBounds.sizeY >= 10.0 &&
        face.faceBounds.sizeX < bounds.sizeX - 3.0 &&
        face.faceBounds.sizeY < bounds.sizeY - 3.0
      ) {
        const xCenter = (face.faceBounds.minX + face.faceBounds.maxX) / 2;
        const yCenter = (face.faceBounds.minY + face.faceBounds.maxY) / 2;
        // Skip if already represented by a circular hole
        const isCircularHoleFloor = holes.some(
          (h) =>
            Math.hypot(h.x - xCenter, h.y - yCenter) < Math.max(4, h.diameterMm * 0.65) &&
            Math.max(face.faceBounds.sizeX, face.faceBounds.sizeY) <= h.diameterMm * 1.35
        );
        // Deduplicate same Z level overlapping pocket rectangles
        const dupPocket = topPockets.some((p) => {
          if (Math.abs(p.floorZ - zFloor) >= 1.5) return false;
          const overlapX =
            Math.min(p.xCenter + p.widthXMm / 2, face.faceBounds.maxX) -
            Math.max(p.xCenter - p.widthXMm / 2, face.faceBounds.minX);
          const overlapY =
            Math.min(p.yCenter + p.lengthYMm / 2, face.faceBounds.maxY) -
            Math.max(p.yCenter - p.lengthYMm / 2, face.faceBounds.minY);
          return overlapX > 2 && overlapY > 2;
        });
        if (!isCircularHoleFloor && !dupPocket) {
          topPockets.push({
            id: `pocket-${topPockets.length + 1}`,
            xCenter: Number(xCenter.toFixed(1)),
            yCenter: Number(yCenter.toFixed(1)),
            widthXMm: Number(face.faceBounds.sizeX.toFixed(1)),
            lengthYMm: Number(face.faceBounds.sizeY.toFixed(1)),
            depthMm: Number(depthFromTop.toFixed(1)),
            floorZ: Number(zFloor.toFixed(2)),
            source: "erkannt",
          });
        }
      }
    }
  }

  // 4B: Schwalbenschwänze (paarweise gegenüberliegende Hinterschnitt-/Schrägflanken 10°..33°)
  const angledFlanks = tfFaces.filter((f) => {
    if (f.surfaceType !== "PLANE" || !f.normal || f.allPts.length < 3) return false;
    const absNz = Math.abs(f.normal.z);
    const xyMag = Math.hypot(f.normal.x, f.normal.y);
    return absNz >= 0.17 && absNz <= 0.56 && xyMag >= 0.78 && f.faceBounds.sizeZ >= 4.0;
  });
  const usedFlank = new Set<number>();
  for (let i = 0; i < angledFlanks.length; i++) {
    if (usedFlank.has(i)) continue;
    const f1 = angledFlanks[i];
    if (!f1.normal) continue;
    for (let j = i + 1; j < angledFlanks.length; j++) {
      if (usedFlank.has(j)) continue;
      const f2 = angledFlanks[j];
      if (!f2.normal) continue;
      const dotXY = f1.normal.x * f2.normal.x + f1.normal.y * f2.normal.y;
      if (dotXY > -0.55) continue;
      if (Math.abs(f1.faceBounds.minZ - f2.faceBounds.minZ) > 3.0) continue;
      if (Math.abs(f1.faceBounds.maxZ - f2.faceBounds.maxZ) > 3.0) continue;

      const isAlongY = Math.abs(f1.normal.x) > Math.abs(f1.normal.y);
      const overlapAlong = isAlongY
        ? Math.min(f1.faceBounds.maxY, f2.faceBounds.maxY) -
          Math.max(f1.faceBounds.minY, f2.faceBounds.minY)
        : Math.min(f1.faceBounds.maxX, f2.faceBounds.maxX) -
          Math.max(f1.faceBounds.minX, f2.faceBounds.minX);
      const minSpan = Math.min(
        isAlongY ? f1.faceBounds.sizeY : f1.faceBounds.sizeX,
        isAlongY ? f2.faceBounds.sizeY : f2.faceBounds.sizeX
      );
      if (overlapAlong < Math.min(10, Math.max(4, minSpan * 0.45))) continue;

      const x1 = (f1.faceBounds.minX + f1.faceBounds.maxX) / 2;
      const x2 = (f2.faceBounds.minX + f2.faceBounds.maxX) / 2;
      const y1 = (f1.faceBounds.minY + f1.faceBounds.maxY) / 2;
      const y2 = (f2.faceBounds.minY + f2.faceBounds.maxY) / 2;
      const gap = isAlongY ? Math.abs(x2 - x1) : Math.abs(y2 - y1);
      if (gap < 6 || gap > 75) continue;

      usedFlank.add(i);
      usedFlank.add(j);
      const angleDeg = Math.round(
        (Math.asin(Math.min(0.56, (Math.abs(f1.normal.z) + Math.abs(f2.normal.z)) / 2)) *
          180) /
          Math.PI
      );
      dovetails.push({
        id: `dovetail-${dovetails.length + 1}`,
        orientation: isAlongY ? "laengs (Y)" : "quer (X)",
        xCenter: Number(((x1 + x2) / 2).toFixed(1)),
        yCenter: Number(((y1 + y2) / 2).toFixed(1)),
        zTop: Number(Math.max(f1.faceBounds.maxZ, f2.faceBounds.maxZ).toFixed(1)),
        widthMm: Number(gap.toFixed(1)),
        lengthMm: Number(
          Math.max(
            isAlongY ? f1.faceBounds.sizeY : f1.faceBounds.sizeX,
            isAlongY ? f2.faceBounds.sizeY : f2.faceBounds.sizeX
          ).toFixed(1)
        ),
        depthMm: Number(
          Math.max(f1.faceBounds.sizeZ, f2.faceBounds.sizeZ).toFixed(1)
        ),
        angleDeg: Math.max(10, Math.min(30, angleDeg)),
        source: "erkannt",
      });
      break;
    }
  }

  // 4C: Plattenauftrennung / lange schmale Sägenuten (Kreissäge / DISC)
  const isPlateLike = bounds.sizeX >= 250 && bounds.sizeY >= 250 && bounds.sizeZ <= 70;
  const verticalPlanes = tfFaces.filter((f) => {
    if (f.surfaceType !== "PLANE" || !f.normal || f.allPts.length < 3) return false;
    return Math.abs(f.normal.z) < 0.15 && (f.faceBounds.sizeX >= 160 || f.faceBounds.sizeY >= 160);
  });
  const usedWall = new Set<number>();
  for (let i = 0; i < verticalPlanes.length; i++) {
    if (usedWall.has(i)) continue;
    const w1 = verticalPlanes[i];
    if (!w1.normal) continue;
    for (let j = i + 1; j < verticalPlanes.length; j++) {
      if (usedWall.has(j)) continue;
      const w2 = verticalPlanes[j];
      if (!w2.normal) continue;
      const dot = w1.normal.x * w2.normal.x + w1.normal.y * w2.normal.y;
      if (dot > -0.85) continue;
      const alongY = Math.abs(w1.normal.x) > 0.85;
      const overlapAlong = alongY
        ? Math.min(w1.faceBounds.maxY, w2.faceBounds.maxY) -
          Math.max(w1.faceBounds.minY, w2.faceBounds.minY)
        : Math.min(w1.faceBounds.maxX, w2.faceBounds.maxX) -
          Math.max(w1.faceBounds.minX, w2.faceBounds.minX);
      if (overlapAlong < 140) continue;
      const gap = alongY
        ? Math.abs((w1.faceBounds.minX + w1.faceBounds.maxX) / 2 - (w2.faceBounds.minX + w2.faceBounds.maxX) / 2)
        : Math.abs((w1.faceBounds.minY + w1.faceBounds.maxY) / 2 - (w2.faceBounds.minY + w2.faceBounds.maxY) / 2);
      const len = alongY
        ? Math.min(w1.faceBounds.sizeY, w2.faceBounds.sizeY)
        : Math.min(w1.faceBounds.sizeX, w2.faceBounds.sizeX);
      if (gap >= 2.2 && gap <= 12.0 && len >= 180) {
        usedWall.add(i);
        usedWall.add(j);
        const xMid = (w1.faceBounds.minX + w1.faceBounds.maxX + w2.faceBounds.minX + w2.faceBounds.maxX) / 4;
        const yMid = (w1.faceBounds.minY + w1.faceBounds.maxY + w2.faceBounds.minY + w2.faceBounds.maxY) / 4;
        const minZ = Math.min(w1.faceBounds.minZ, w2.faceBounds.minZ);
        const maxZ = Math.max(w1.faceBounds.maxZ, w2.faceBounds.maxZ);
        sawCuts.push({
          id: `saw-${sawCuts.length + 1}`,
          axis: alongY ? "Y" : "X",
          xStart: Number((alongY ? xMid : Math.min(w1.faceBounds.minX, w2.faceBounds.minX)).toFixed(1)),
          yStart: Number((alongY ? Math.min(w1.faceBounds.minY, w2.faceBounds.minY) : yMid).toFixed(1)),
          xEnd: Number((alongY ? xMid : Math.max(w1.faceBounds.maxX, w2.faceBounds.maxX)).toFixed(1)),
          yEnd: Number((alongY ? Math.max(w1.faceBounds.maxY, w2.faceBounds.maxY) : yMid).toFixed(1)),
          kerfWidthMm: Number(gap.toFixed(1)),
          depthMm: Number((maxZ - minZ).toFixed(1)),
          lengthMm: Number(len.toFixed(1)),
          reason: "Schmale durchgehende Trennfuge / Sägenut erkannt",
          source: "erkannt",
        });
        break;
      }
    }
  }
  // Also flag large raw plate perimeter split if plate-like with inner cutouts/multi-zone geometry
  if (isPlateLike && sawCuts.length === 0 && bounds.sizeX >= 600 && bounds.sizeY >= 600) {
    sawCuts.push({
      id: "saw-plate-split",
      axis: "Y",
      xStart: Number(((bounds.minX + bounds.maxX) / 2).toFixed(1)),
      yStart: Number(bounds.minY.toFixed(1)),
      xEnd: Number(((bounds.minX + bounds.maxX) / 2).toFixed(1)),
      yEnd: Number(bounds.maxY.toFixed(1)),
      kerfWidthMm: 3.2,
      depthMm: Number(bounds.sizeZ.toFixed(1)),
      lengthMm: Number(bounds.sizeY.toFixed(1)),
      reason: "Großformatige Platte erkannt — Kreissäge-Auftrennschnitt optional verfügbar",
      source: "erkannt",
    });
  }

  // 4D: Großer würfelförmiger / hoher gebogener Körper -> Walzenfräser (Hobelkopf) seitlich abgelegt
  let curvedBlock: CurvedBlockFeature | null = null;
  const isBulkyCubeOrTall =
    bounds.sizeZ >= 85 && bounds.sizeX >= 85 && Math.min(bounds.sizeX, bounds.sizeY, bounds.sizeZ) >= 75;
  if (isBulkyCubeOrTall) {
    const topCurvedFaces = tfFaces.filter((f) => {
      if (f.faceBounds.maxZ < bounds.maxZ - bounds.sizeZ * 0.45) return false;
      if (f.surfaceType === "CYLINDER" || f.surfaceType === "OTHER" || f.surfaceType === "CONE") {
        const horizAxis = !f.normal || Math.abs(f.normal.z) < 0.4;
        return horizAxis && Math.max(f.faceBounds.sizeX, f.faceBounds.sizeY) >= bounds.sizeX * 0.45;
      }
      if (f.surfaceType === "PLANE" && f.normal) {
        const absNz = Math.abs(f.normal.z);
        return absNz >= 0.12 && absNz <= 0.94 && Math.max(f.faceBounds.sizeX, f.faceBounds.sizeY) >= 40;
      }
      return false;
    });
    const sideCurvedFaces = tfFaces.filter((f) => {
      const nearSideX =
        f.faceBounds.maxX >= bounds.maxX - bounds.sizeX * 0.35 ||
        f.faceBounds.minX <= bounds.minX + bounds.sizeX * 0.35;
      if (!nearSideX) return false;
      if (f.surfaceType === "CYLINDER" || f.surfaceType === "OTHER" || f.surfaceType === "CONE") {
        return Math.max(f.faceBounds.sizeY, f.faceBounds.sizeZ) >= bounds.sizeZ * 0.45;
      }
      return false;
    });
    if (topCurvedFaces.length > 0) {
      const archedMinZ = Math.min(...topCurvedFaces.map((f) => f.faceBounds.minZ));
      curvedBlock = {
        isDetected: true,
        sizeXMm: Number(bounds.sizeX.toFixed(1)),
        sizeYMm: Number(bounds.sizeY.toFixed(1)),
        sizeZMm: Number(bounds.sizeZ.toFixed(1)),
        archedZoneHeightMm: Number(Math.max(10, bounds.maxZ - archedMinZ).toFixed(1)),
        recommendedSideLayNote:
          "Würfel-/Blockkörper mit gebogener Oberseite erkannt: Am besten um 90° seitlich auf die plane Seitenfläche kippen und Bogen mit großem Walzenfräser (Hobelkopf D63) abzeilen!",
      };
    } else if (sideCurvedFaces.length > 0) {
      curvedBlock = {
        isDetected: true,
        sizeXMm: Number(bounds.sizeX.toFixed(1)),
        sizeYMm: Number(bounds.sizeY.toFixed(1)),
        sizeZMm: Number(bounds.sizeZ.toFixed(1)),
        archedZoneHeightMm: Number((bounds.sizeZ * 0.35).toFixed(1)),
        recommendedSideLayNote:
          "Blockkörper mit seitlicher Bogenkontur erkannt (bereits seitlich abgelegt) — Bogenfläche mit Walzenfräser (Hobelkopf D63) abzeilen.",
      };
    }
  }

  return {
    holes,
    sideSlots,
    endPattern,
    specialFeatures: {
      topPockets,
      dovetails,
      sawCuts,
      curvedBlock,
    },
  };
}

export function checkHolePodCollisions(
  holes: ThroughHoleFeature[],
  pods: VacuumPod[]
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const h of holes) {
    const r = h.diameterMm / 2 + 6;
    const hits: string[] = [];
    for (const pod of pods) {
      const halfX = pod.widthX / 2;
      const halfY = pod.lengthY / 2;
      const overlapX =
        h.x + r >= pod.xCenter - halfX && h.x - r <= pod.xCenter + halfX;
      const overlapY =
        h.y + r >= pod.yCenter - halfY && h.y - r <= pod.yCenter + halfY;
      if (overlapX && overlapY) {
        hits.push(pod.name);
      }
    }
    if (hits.length > 0) {
      result[h.id] = hits;
    }
  }
  return result;
}

export function computeSafePodPositions(
  bounds: BoundingBox,
  holes: ThroughHoleFeature[],
  podHeightMm: number,
  podCountMode: "auto" | 2 | 3 = "auto"
): VacuumPod[] {
  const podWidthX = Math.min(120, Math.max(35, Math.round(bounds.sizeX * 0.85)));
  const podLengthY = Math.min(120, Math.max(50, Math.round(bounds.sizeY * 0.16)));
  const halfPartY = bounds.sizeY / 2;
  const minSafeY = -halfPartY + podLengthY / 2 + 20;
  const maxSafeY = halfPartY - podLengthY / 2 - 20;

  const isYFree = (yCand: number) =>
    holes.every((h) => {
      const r = h.diameterMm / 2 + 10;
      const overlapY =
        h.y + r >= yCand - podLengthY / 2 && h.y - r <= yCand + podLengthY / 2;
      const overlapX =
        h.x + r >= -podWidthX / 2 && h.x - r <= podWidthX / 2;
      return !(overlapX && overlapY);
    });

  const canFitThree = bounds.sizeY >= podLengthY * 3 + 70;
  const wantThree =
    canFitThree &&
    (podCountMode === 3 || (podCountMode === "auto" && bounds.sizeY >= 700));

  if (wantThree) {
    let y1 = Math.max(minSafeY, Math.round(-halfPartY * 0.62));
    for (let cand = minSafeY; cand <= -podLengthY - 25; cand += 15) {
      if (isYFree(cand)) {
        y1 = Math.round(cand);
        break;
      }
    }

    let y3 = Math.min(maxSafeY, Math.round(halfPartY * 0.62));
    for (let cand = maxSafeY; cand >= podLengthY + 25; cand -= 15) {
      if (isYFree(cand)) {
        y3 = Math.round(cand);
        break;
      }
    }

    const midMin = y1 + podLengthY + 20;
    const midMax = y3 - podLengthY - 20;
    let yMid = Math.round((y1 + y3) / 2);
    const maxOffset = Math.max(0, Math.floor((midMax - midMin) / 2));
    for (let offset = 0; offset <= maxOffset; offset += 15) {
      const cPlus = offset;
      if (cPlus >= midMin && cPlus <= midMax && isYFree(cPlus)) {
        yMid = Math.round(cPlus);
        break;
      }
      if (offset > 0) {
        const cMinus = -offset;
        if (cMinus >= midMin && cMinus <= midMax && isYFree(cMinus)) {
          yMid = Math.round(cMinus);
          break;
        }
      }
    }

    return [
      {
        id: "pod-1",
        name: "Sauger 1 (Y-)",
        xCenter: 0,
        yCenter: y1,
        widthX: podWidthX,
        lengthY: podLengthY,
        heightMm: podHeightMm,
      },
      {
        id: "pod-2",
        name: "Sauger 2 (Mitte)",
        xCenter: 0,
        yCenter: yMid,
        widthX: podWidthX,
        lengthY: podLengthY,
        heightMm: podHeightMm,
      },
      {
        id: "pod-3",
        name: "Sauger 3 (Y+)",
        xCenter: 0,
        yCenter: y3,
        widthX: podWidthX,
        lengthY: podLengthY,
        heightMm: podHeightMm,
      },
    ];
  }

  let y1 = Math.max(minSafeY, -halfPartY * 0.55);
  let y2 = Math.min(maxSafeY, halfPartY * 0.55);

  for (let cand = minSafeY; cand <= -podLengthY / 2 - 15; cand += 15) {
    if (isYFree(cand)) {
      y1 = Math.round(cand);
      break;
    }
  }
  for (let cand = maxSafeY; cand >= podLengthY / 2 + 15; cand -= 15) {
    if (isYFree(cand)) {
      y2 = Math.round(cand);
      break;
    }
  }

  return [
    {
      id: "pod-1",
      name: "Sauger 1 (Y-)",
      xCenter: 0,
      yCenter: y1,
      widthX: podWidthX,
      lengthY: podLengthY,
      heightMm: podHeightMm,
    },
    {
      id: "pod-2",
      name: "Sauger 2 (Y+)",
      xCenter: 0,
      yCenter: y2,
      widthX: podWidthX,
      lengthY: podLengthY,
      heightMm: podHeightMm,
    },
  ];
}

// Robust STEP float regex supporting "0.", "10.", ".5", "1.23E-04"
const STEP_NUM = "([-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?)";
const RE_CARTESIAN_3D = new RegExp(
  `CARTESIAN_POINT\\s*\\(\\s*(?:'[^']*'|\\$|\\*)\\s*,\\s*\\(\\s*${STEP_NUM}\\s*,\\s*${STEP_NUM}\\s*,\\s*${STEP_NUM}\\s*\\)\\s*\\)`,
  "i"
);
const RE_DIRECTION_3D = new RegExp(
  `DIRECTION\\s*\\(\\s*(?:'[^']*'|\\$|\\*)\\s*,\\s*\\(\\s*${STEP_NUM}\\s*,\\s*${STEP_NUM}\\s*,\\s*${STEP_NUM}\\s*\\)\\s*\\)`,
  "i"
);
const RE_AXIS2_3D =
  /AXIS2_PLACEMENT_3D\s*\(\s*(?:'[^']*'|\$|\*)\s*,\s*(#\d+)\s*,\s*(#\d+|\$|\*)/i;
const RE_VERTEX_POINT =
  /VERTEX_POINT\s*\(\s*(?:'[^']*'|\$|\*)\s*,\s*(#\d+)\s*\)/i;
const RE_CYL_SURFACE = new RegExp(
  `CYLINDRICAL_SURFACE\\s*\\(\\s*(?:'[^']*'|\\$|\\*)\\s*,\\s*(#\\d+)\\s*,\\s*${STEP_NUM}\\s*\\)`,
  "i"
);
const RE_CONICAL_SURFACE = new RegExp(
  `CONICAL_SURFACE\\s*\\(\\s*(?:'[^']*'|\\$|\\*)\\s*,\\s*(#\\d+)\\s*,\\s*${STEP_NUM}\\s*,`,
  "i"
);
const RE_PLANE = /PLANE\s*\(\s*(?:'[^']*'|\$|\*)\s*,\s*(#\d+)\s*\)/i;
const RE_CIRCLE = new RegExp(
  `CIRCLE\\s*\\(\\s*(?:'[^']*'|\\$|\\*)\\s*,\\s*(#\\d+)\\s*,\\s*${STEP_NUM}\\s*\\)`,
  "i"
);
const RE_EDGE_CURVE =
  /EDGE_CURVE\s*\(\s*(?:'[^']*'|\$|\*)\s*,\s*(#\d+|\*|\$)\s*,\s*(#\d+|\*|\$)\s*,\s*(#\d+)\s*(?:,\s*\.(T|F)\.)?/i;
const RE_ORIENTED_EDGE =
  /ORIENTED_EDGE\s*\(\s*(?:'[^']*'|\$|\*)\s*,\s*(?:#\d+|\*|\$)\s*,\s*(?:#\d+|\*|\$)\s*,\s*(#\d+)/i;
const RE_EDGE_LOOP =
  /EDGE_LOOP\s*\(\s*(?:'[^']*'|\$|\*)\s*,\s*\(([^)]*)\)\s*\)/i;
const RE_FACE_BOUND =
  /(FACE_OUTER_BOUND|FACE_BOUND)\s*\(\s*(?:'[^']*'|\$|\*)\s*,\s*(#\d+)/i;
const RE_ADVANCED_FACE =
  /ADVANCED_FACE\s*\(\s*(?:'[^']*'|\$|\*)\s*,\s*\(([^)]+)\)\s*,\s*(#\d+)\s*,\s*\.(T|F)\./i;

function extractRefIds(listStr: string): string[] {
  return listStr.match(/#\d+/g) ?? [];
}

function crossVec(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function sampleCircleArc(
  cir: RawStepCircle,
  p1: Vec3 | null,
  p2: Vec3 | null,
  edgeSameSense: boolean
): { pts: Vec3[]; isFull: boolean } {
  const n = normalizeVec(cir.axis);
  const r = cir.radiusMm;
  const c = cir.center;

  // Pick a reference U vector orthogonal to axis n
  let ref = p1
    ? {
        x: p1.x - c.x - n.x * ((p1.x - c.x) * n.x + (p1.y - c.y) * n.y + (p1.z - c.z) * n.z),
        y: p1.y - c.y - n.y * ((p1.x - c.x) * n.x + (p1.y - c.y) * n.y + (p1.z - c.z) * n.z),
        z: p1.z - c.z - n.z * ((p1.x - c.x) * n.x + (p1.y - c.y) * n.y + (p1.z - c.z) * n.z),
      }
    : Math.abs(n.x) < 0.8
    ? crossVec(n, { x: 1, y: 0, z: 0 })
    : crossVec(n, { x: 0, y: 1, z: 0 });

  if (Math.hypot(ref.x, ref.y, ref.z) < 1e-5) {
    ref = Math.abs(n.x) < 0.8 ? crossVec(n, { x: 1, y: 0, z: 0 }) : crossVec(n, { x: 0, y: 1, z: 0 });
  }
  const u = normalizeVec(ref);
  const v = normalizeVec(crossVec(n, u));

  const isClosed =
    !p1 ||
    !p2 ||
    Math.hypot(p1.x - p2.x, p1.y - p2.y, p1.z - p2.z) < Math.max(0.05, r * 0.02);

  if (isClosed) {
    const pts: Vec3[] = [];
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pts.push({
        x: c.x + r * (ca * u.x + sa * v.x),
        y: c.y + r * (ca * u.y + sa * v.y),
        z: c.z + r * (ca * u.z + sa * v.z),
      });
    }
    return { pts, isFull: true };
  }

  // Arc from p1 (angle 0 in (u, v)) to p2
  const d2x = p2.x - c.x;
  const d2y = p2.y - c.y;
  const d2z = p2.z - c.z;
  const x2 = d2x * u.x + d2y * u.y + d2z * u.z;
  const y2 = d2x * v.x + d2y * v.y + d2z * v.z;
  let theta2 = Math.atan2(y2, x2);

  if (edgeSameSense) {
    if (theta2 <= 1e-4) theta2 += Math.PI * 2;
  } else {
    if (theta2 >= -1e-4) theta2 -= Math.PI * 2;
  }

  const pts: Vec3[] = [];
  const steps = 8;
  for (let i = 1; i < steps; i++) {
    const a = (i / steps) * theta2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    pts.push({
      x: c.x + r * (ca * u.x + sa * v.x),
      y: c.y + r * (ca * u.y + sa * v.y),
      z: c.z + r * (ca * u.z + sa * v.z),
    });
  }
  return { pts, isFull: false };
}

export function parseStepFileContent(
  rawText: string,
  fileName: string,
  fileSizeBytes: number
): ParsedStepModel {
  // Strip C-style STEP comments /* ... */
  const text = rawText.replace(/\/\*[\s\S]*?\*\//g, " ");

  let unitFactorToMm = 1;
  let unitLabel = "Millimeter (mm)";

  const headerSlice = text.slice(0, 120000).toUpperCase();
  if (
    headerSlice.includes("CONVERSION_BASED_UNIT('INCH'") ||
    headerSlice.includes("CONVERSION_BASED_UNIT(\"INCH\"") ||
    headerSlice.includes("'INCH'")
  ) {
    unitFactorToMm = 25.4;
    unitLabel = "Zoll -> skaliert auf mm (×25,4)";
  } else if (headerSlice.includes("'CENTIMETRE'") || headerSlice.includes("'CM'")) {
    unitFactorToMm = 10;
    unitLabel = "Zentimeter -> skaliert auf mm (×10)";
  } else if (
    /SI_UNIT\s*\(\s*[\$\*]\s*,\s*\.METRE\.\s*\)/i.test(text) &&
    !/SI_UNIT\s*\(\s*\.MILLI\.\s*,\s*\.METRE\.\s*\)/i.test(text)
  ) {
    unitFactorToMm = 1000;
    unitLabel = "Meter -> skaliert auf mm (×1000)";
  }

  // Focus on DATA section if present, else scan full text
  const dataIdx = text.search(/\bDATA\s*;/i);
  const scanBody = dataIdx >= 0 ? text.slice(dataIdx) : text;

  const entityMap = new Map<string, string>();
  const lineRegex = /#(\d+)\s*=\s*([^;]+);/g;
  let entMatch: RegExpExecArray | null;
  while ((entMatch = lineRegex.exec(scanBody)) !== null) {
    entityMap.set(`#${entMatch[1]}`, entMatch[2].replace(/\s+/g, " ").trim());
  }

  const pointById = new Map<string, Vec3>();
  const dirById = new Map<string, Vec3>();
  const allPoints: Vec3[] = [];
  const vertexPointIds = new Set<string>();

  for (const [id, body] of entityMap.entries()) {
    if (/CARTESIAN_POINT/i.test(body)) {
      const m = body.match(RE_CARTESIAN_3D);
      if (m) {
        const pt = {
          x: parseFloat(m[1]) * unitFactorToMm,
          y: parseFloat(m[2]) * unitFactorToMm,
          z: parseFloat(m[3]) * unitFactorToMm,
        };
        if (
          Number.isFinite(pt.x) &&
          Number.isFinite(pt.y) &&
          Number.isFinite(pt.z)
        ) {
          pointById.set(id, pt);
          allPoints.push(pt);
        }
      }
      continue;
    }

    if (/DIRECTION/i.test(body)) {
      const m = body.match(RE_DIRECTION_3D);
      if (m) {
        const d = normalizeVec({
          x: parseFloat(m[1]),
          y: parseFloat(m[2]),
          z: parseFloat(m[3]),
        });
        if (Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.z)) {
          dirById.set(id, d);
        }
      }
      continue;
    }

    if (/VERTEX_POINT/i.test(body)) {
      const m = body.match(RE_VERTEX_POINT);
      if (m) {
        vertexPointIds.add(m[1]);
      }
    }
  }

  // Fallback global CARTESIAN_POINT scan
  if (allPoints.length === 0) {
    const globalPtRe = new RegExp(RE_CARTESIAN_3D.source, "gi");
    let m: RegExpExecArray | null;
    while ((m = globalPtRe.exec(scanBody)) !== null) {
      const x = parseFloat(m[1]) * unitFactorToMm;
      const y = parseFloat(m[2]) * unitFactorToMm;
      const z = parseFloat(m[3]) * unitFactorToMm;
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        allPoints.push({ x, y, z });
      }
    }
  }

  if (allPoints.length === 0) {
    throw new Error(
      "In dieser Datei wurden keine gültigen 3D-STEP-Geometriepunkte (CARTESIAN_POINT) gefunden. Bitte prüfen Sie, ob es sich um eine Standard-ASCII-STEP-Datei (ISO-10303-21) handelt."
    );
  }

  const resolveAxis2 = (
    axisId: string
  ): { center: Vec3; axis: Vec3 } | null => {
    const axBody = entityMap.get(axisId);
    if (!axBody) return null;
    const m = axBody.match(RE_AXIS2_3D);
    if (!m) return null;
    const center = pointById.get(m[1]);
    if (!center) return null;
    const axis =
      m[2] === "$" || m[2] === "*"
        ? { x: 0, y: 0, z: 1 }
        : dirById.get(m[2]) ?? { x: 0, y: 0, z: 1 };
    return { center, axis };
  };

  const resolveVertex = (vpId: string): Vec3 | null => {
    if (!vpId || vpId === "*" || vpId === "$") return null;
    const vpBody = entityMap.get(vpId);
    if (!vpBody) return null;
    const m = vpBody.match(RE_VERTEX_POINT);
    return m ? pointById.get(m[1]) ?? null : null;
  };

  const resolveCircle = (cirId: string): RawStepCircle | null => {
    const cBody = entityMap.get(cirId);
    if (!cBody || !/CIRCLE/i.test(cBody)) return null;
    const m = cBody.match(RE_CIRCLE);
    if (!m) return null;
    const ax = resolveAxis2(m[1]);
    const radiusMm = parseFloat(m[2]) * unitFactorToMm;
    if (!ax || !Number.isFinite(radiusMm) || radiusMm <= 0) return null;
    return { center: ax.center, axis: ax.axis, radiusMm };
  };

  // Track which CIRCLE IDs appear as full 360° closed EDGE_CURVEs
  const fullCircleById = new Set<string>();
  const circleMap = new Map<string, RawStepCircle>();
  for (const id of entityMap.keys()) {
    const cir = resolveCircle(id);
    if (cir) circleMap.set(id, cir);
  }

  // Extract B-Rep ADVANCED_FACEs with loops, sampled circular/spline curve extrema, and surface definitions
  const rawFaces: RawStepFace[] = [];
  const cylinderPointsById = new Map<
    string,
    { sameSense: boolean; hasFullCircleEdge: boolean; pts: Vec3[] }
  >();
  const extraBoundaryPoints: Vec3[] = [];
  let innerLoopsFound = 0;

  for (const body of entityMap.values()) {
    if (!/ADVANCED_FACE/i.test(body)) continue;
    const fm = body.match(RE_ADVANCED_FACE);
    if (!fm) continue;

    const boundIds = extractRefIds(fm[1]);
    const surfId = fm[2];
    const sameSense = fm[3].toUpperCase() === "T";

    const loops: RawStepFaceLoop[] = [];
    const facePoints: Vec3[] = [];
    const faceCircles: RawStepCircle[] = [];
    let faceHasFullCircle = false;

    for (const bId of boundIds) {
      const bBody = entityMap.get(bId);
      if (!bBody) continue;
      const bm = bBody.match(RE_FACE_BOUND);
      if (!bm) continue;
      const isOuterExplicit = bm[1].toUpperCase() === "FACE_OUTER_BOUND";
      const loopBody = entityMap.get(bm[2]);
      if (!loopBody) continue;
      const lm = loopBody.match(RE_EDGE_LOOP);
      if (!lm) continue;

      const oeIds = extractRefIds(lm[1]);
      const loopPts: Vec3[] = [];
      const loopCircles: RawStepCircle[] = [];

      for (const oeId of oeIds) {
        const oeBody = entityMap.get(oeId);
        if (!oeBody) continue;
        const oem = oeBody.match(RE_ORIENTED_EDGE);
        const ecId = oem ? oem[1] : oeId;
        const ecBody = entityMap.get(ecId);
        if (!ecBody) continue;
        const ecm = ecBody.match(RE_EDGE_CURVE);
        if (!ecm) continue;

        const p1 = resolveVertex(ecm[1]);
        const p2 = resolveVertex(ecm[2]);
        const edgeSameSense = (ecm[4] ?? "T").toUpperCase() === "T";

        if (p1) {
          loopPts.push(p1);
          facePoints.push(p1);
        }
        if (p2) {
          loopPts.push(p2);
          facePoints.push(p2);
        }

        const geomId = ecm[3];
        const cir = circleMap.get(geomId) ?? resolveCircle(geomId);
        if (cir) {
          const arc = sampleCircleArc(cir, p1, p2, edgeSameSense);
          if (arc.isFull) {
            fullCircleById.add(geomId);
            faceHasFullCircle = true;
          }
          for (const ap of arc.pts) {
            loopPts.push(ap);
            facePoints.push(ap);
            extraBoundaryPoints.push(ap);
          }
          const orderedArcPts: Vec3[] = [
            ...(p1 ? [p1] : []),
            ...arc.pts,
            ...(p2 && !arc.isFull ? [p2] : []),
          ];
          const enrichedCir: RawStepCircle = {
            ...cir,
            isFullCircle: arc.isFull,
            arcPoints: orderedArcPts,
          };
          loopCircles.push(enrichedCir);
          faceCircles.push(enrichedCir);
        } else {
          // If B_SPLINE_CURVE, also sample its control points so rounded spline slots keep full outer extents!
          const gBody = entityMap.get(geomId);
          if (gBody && /B_SPLINE_CURVE/i.test(gBody)) {
            const cpIds = extractRefIds(gBody);
            for (const cpId of cpIds) {
              const cp = pointById.get(cpId);
              if (cp) {
                loopPts.push(cp);
                facePoints.push(cp);
                extraBoundaryPoints.push(cp);
              }
            }
          }
        }
      }

      if (!isOuterExplicit) innerLoopsFound++;
      loops.push({
        isOuterExplicit,
        points: loopPts,
        circles: loopCircles,
      });
    }

    // Surface classification
    const surfBody = entityMap.get(surfId) ?? "";
    let surfaceType: RawStepFace["surfaceType"] = "OTHER";
    let origin: Vec3 | null = null;
    let axisOrNormal: Vec3 | null = null;
    let radiusMm = 0;

    if (/PLANE/i.test(surfBody)) {
      const pm = surfBody.match(RE_PLANE);
      const ax = pm ? resolveAxis2(pm[1]) : null;
      if (ax) {
        surfaceType = "PLANE";
        origin = ax.center;
        axisOrNormal = ax.axis;
      }
    } else if (/CYLINDRICAL_SURFACE/i.test(surfBody)) {
      const cm = surfBody.match(RE_CYL_SURFACE);
      const ax = cm ? resolveAxis2(cm[1]) : null;
      if (cm && ax) {
        surfaceType = "CYLINDER";
        origin = ax.center;
        axisOrNormal = ax.axis;
        radiusMm = parseFloat(cm[2]) * unitFactorToMm;
        const prev = cylinderPointsById.get(surfId);
        if (prev) {
          prev.pts.push(...facePoints);
          if (faceHasFullCircle) prev.hasFullCircleEdge = true;
        } else {
          cylinderPointsById.set(surfId, {
            sameSense,
            hasFullCircleEdge: faceHasFullCircle,
            pts: [...facePoints],
          });
        }
      }
    } else if (/CONICAL_SURFACE/i.test(surfBody)) {
      const cm = surfBody.match(RE_CONICAL_SURFACE);
      const ax = cm ? resolveAxis2(cm[1]) : null;
      if (cm && ax) {
        surfaceType = "CONE";
        origin = ax.center;
        axisOrNormal = ax.axis;
        radiusMm = parseFloat(cm[2]) * unitFactorToMm;
      }
    }

    rawFaces.push({
      surfaceType,
      origin,
      axisOrNormal,
      radiusMm,
      sameSense,
      loops,
      allPoints: facePoints,
      circles: faceCircles,
    });
  }

  // Finalize rawCircles with full-circle annotations
  const rawCircles: RawStepCircle[] = [];
  for (const [id, cir] of circleMap.entries()) {
    rawCircles.push({
      ...cir,
      isFullCircle: fullCircleById.has(id),
    });
  }

  // Extract all CYLINDRICAL_SURFACEs (paired with traced B-Rep face & arc points)
  const rawCylinders: RawStepCylinder[] = [];
  for (const [id, body] of entityMap.entries()) {
    if (!/CYLINDRICAL_SURFACE/i.test(body)) continue;
    const cm = body.match(RE_CYL_SURFACE);
    if (!cm) continue;
    const ax = resolveAxis2(cm[1]);
    const radiusMm = parseFloat(cm[2]) * unitFactorToMm;
    if (ax && Number.isFinite(radiusMm) && radiusMm > 0) {
      const faceInfo = cylinderPointsById.get(id);
      rawCylinders.push({
        center: ax.center,
        axis: ax.axis,
        radiusMm,
        sameSense: faceInfo ? faceInfo.sameSense : false,
        hasFullCircleEdge: faceInfo ? faceInfo.hasFullCircleEdge : false,
        facePoints: faceInfo ? faceInfo.pts : [],
      });
    }
  }

  // Build crisp 3D preview & lossless bounds points (combining vertices + sampled circle/arc extrema!)
  const vertexSamples: Vec3[] = [];
  for (const pid of vertexPointIds) {
    const pt = pointById.get(pid);
    if (pt) vertexSamples.push(pt);
  }
  const combinedBoundaryPts =
    vertexSamples.length >= 8
      ? [...vertexSamples, ...extraBoundaryPoints]
      : [...allPoints, ...extraBoundaryPoints];

  const rawBounds = computeBounds(combinedBoundaryPts);

  // Include all boundary points up to 12,000 AND guarantee all 6 outer bounding-box extrema are preserved
  const maxSamples = 12000;
  const step = Math.max(1, Math.floor(combinedBoundaryPts.length / maxSamples));
  const samplePoints: Vec3[] = [];
  for (let i = 0; i < combinedBoundaryPts.length; i += step) {
    samplePoints.push(combinedBoundaryPts[i]);
  }
  if (step > 1 && combinedBoundaryPts.length > 0) {
    let minXP = combinedBoundaryPts[0],
      maxXP = combinedBoundaryPts[0],
      minYP = combinedBoundaryPts[0],
      maxYP = combinedBoundaryPts[0],
      minZP = combinedBoundaryPts[0],
      maxZP = combinedBoundaryPts[0];
    for (const p of combinedBoundaryPts) {
      if (p.x < minXP.x) minXP = p;
      if (p.x > maxXP.x) maxXP = p;
      if (p.y < minYP.y) minYP = p;
      if (p.y > maxYP.y) maxYP = p;
      if (p.z < minZP.z) minZP = p;
      if (p.z > maxZP.z) maxZP = p;
    }
    samplePoints.push(minXP, maxXP, minYP, maxYP, minZP, maxZP);
  }

  return {
    fileName,
    fileSizeKb: Math.max(1, Math.round(fileSizeBytes / 1024)),
    unitFactorToMm,
    unitLabel,
    totalPoints: allPoints.length,
    samplePoints,
    rawBounds,
    rawCylinders,
    rawCircles,
    rawFaces,
    scanStats: {
      totalEntities: entityMap.size,
      cartesianPoints: allPoints.length,
      cylindricalSurfaces: rawCylinders.length,
      circles: rawCircles.length,
      advancedFaces: rawFaces.length,
      innerLoopsFound,
    },
  };
}

export function generateDemoTimberStepText(): string {
  // Realistic 1200 x 140 x 45 mm planed timber rail oriented along X,
  // with R20 Stirnseitige Runden (left/right ends), 2 through-holes from top (Z), and 1 side Langloch!
  const lines: string[] = [
    "ISO-10303-21;",
    "HEADER;",
    "FILE_DESCRIPTION(('Holzlatte 1200x140x45mm mit Stirnrunden, Langloch und Durchgangsbohrungen'),'2;1');",
    "FILE_NAME('Holzlatte_Langloch_Bohrung_Beispiel.stp','2026-11-14T09:00:00',('CAM'),('Iten-Holz'),'','','');",
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));",
    "ENDSEC;",
    "DATA;",
    "#10=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));",
    "#11=DIRECTION('Z_DIR',(0.,0.,1.));",
    "#12=DIRECTION('X_DIR',(1.,0.,0.));",
    "#13=DIRECTION('Y_DIR',(0.,1.,0.));",
    "#100=CARTESIAN_POINT('Hole1',(220.,70.,0.));",
    "#101=AXIS2_PLACEMENT_3D('H1_AX',#100,#11,#12);",
    "#102=CYLINDRICAL_SURFACE('Durchgangbohrung_1',#101,5.);",
    "#103=CARTESIAN_POINT('Hole2',(980.,70.,0.));",
    "#104=AXIS2_PLACEMENT_3D('H2_AX',#103,#11,#12);",
    "#105=CYLINDRICAL_SURFACE('Durchgangbohrung_2',#104,5.);",
    "#110=CARTESIAN_POINT('Slot1A',(460.,0.,22.5));",
    "#111=AXIS2_PLACEMENT_3D('S1A_AX',#110,#13,#12);",
    "#112=CYLINDRICAL_SURFACE('Langloch_1A',#111,6.);",
    "#113=CARTESIAN_POINT('Slot1B',(540.,0.,22.5));",
    "#114=AXIS2_PLACEMENT_3D('S1B_AX',#113,#13,#12);",
    "#115=CYLINDRICAL_SURFACE('Langloch_1B',#114,6.);",
    "#120=CARTESIAN_POINT('StirnL1',(20.,20.,45.));",
    "#121=AXIS2_PLACEMENT_3D('StirnL1_AX',#120,#11,#12);",
    "#122=CIRCLE('Stirn_Links_Ecke1',#121,20.);",
    "#123=CARTESIAN_POINT('StirnL2',(20.,120.,45.));",
    "#124=AXIS2_PLACEMENT_3D('StirnL2_AX',#123,#11,#12);",
    "#125=CIRCLE('Stirn_Links_Ecke2',#124,20.);",
    "#126=CARTESIAN_POINT('StirnR1',(1180.,20.,45.));",
    "#127=AXIS2_PLACEMENT_3D('StirnR1_AX',#126,#11,#12);",
    "#128=CIRCLE('Stirn_Rechts_Ecke1',#127,20.);",
    "#129=CARTESIAN_POINT('StirnR2',(1180.,120.,45.));",
    "#130=AXIS2_PLACEMENT_3D('StirnR2_AX',#129,#11,#12);",
    "#131=CIRCLE('Stirn_Rechts_Ecke2',#130,20.);",
  ];
  let id = 200;
  const xs = [0, 35, 300, 600, 900, 1165, 1200];
  const ys = [0, 35, 70, 105, 140];
  const zs = [0, 15, 30, 45];
  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        lines.push(
          `#${id++}=CARTESIAN_POINT('',(${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}));`
        );
      }
    }
  }
  lines.push("ENDSEC;");
  lines.push("END-ISO-10303-21;");
  return lines.join("\n");
}

export type PowerMillToolType =
  | "ENDMILL"
  | "DRILL"
  | "TAPERED"
  | "DISC"
  | "BALLNOSED"
  | "TIPRADIUSED";

export type ToolRoleKey =
  | "rough_endface"
  | "finish_endface"
  | "slot_pocket"
  | "drill"
  | "dovetail"
  | "saw"
  | "roller"
  | "custom";

export interface ShopToolEntry {
  id: string;
  toolNumber: number;
  name: string;
  powermillType: PowerMillToolType;
  roleKey: ToolRoleKey;
  diameterMm: number;
  tipRadiusMm?: number;
  fluteLengthMm: number;
  overhangMm: number;
  thicknessMm?: number;
  taperAngleDeg?: number;
  note?: string;
}

export interface RecommendedToolEntry {
  toolNumber: number;
  name: string;
  powermillType: PowerMillToolType;
  roleKey?: ToolRoleKey;
  diameterMm: number;
  tipRadiusMm?: number;
  fluteLengthMm: number;
  overhangMm: number;
  thicknessMm?: number;
  taperAngleDeg?: number;
  role: string;
  fromLibrary?: boolean;
}

export function createDefaultShopTools(): ShopToolEntry[] {
  return [
    {
      id: "shop-t1",
      toolNumber: 1,
      name: "VHW_Schruppspirale_D16",
      powermillType: "ENDMILL",
      roleKey: "rough_endface",
      diameterMm: 16,
      fluteLengthMm: 60,
      overhangMm: 74,
      note: "Stirnseiten-Schruppen & Zapfen (Hartholz)",
    },
    {
      id: "shop-t2",
      toolNumber: 2,
      name: "Kompressionsfraeser_D12",
      powermillType: "ENDMILL",
      roleKey: "finish_endface",
      diameterMm: 12,
      fluteLengthMm: 58,
      overhangMm: 72,
      note: "Ausrissfreies Stirnseiten-Schlichten",
    },
    {
      id: "shop-t3",
      toolNumber: 3,
      name: "VHW_Langlochfraeser_D8",
      powermillType: "ENDMILL",
      roleKey: "slot_pocket",
      diameterMm: 8,
      fluteLengthMm: 38,
      overhangMm: 54,
      note: "Seitl. Langlöcher, Taschen & Großbohrungen",
    },
    {
      id: "shop-t4",
      toolNumber: 4,
      name: "Holzspiralbohrer_D10",
      powermillType: "DRILL",
      roleKey: "drill",
      diameterMm: 10,
      fluteLengthMm: 65,
      overhangMm: 78,
      note: "Durchgangsbohrungen bis D14",
    },
    {
      id: "shop-t5",
      toolNumber: 5,
      name: "Schwalbenschwanzfraeser_D16_15Grad",
      powermillType: "TAPERED",
      roleKey: "dovetail",
      diameterMm: 16,
      fluteLengthMm: 22,
      overhangMm: 52,
      taperAngleDeg: 15,
      note: "Schwalbenschwanz-Hinterschnitt",
    },
    {
      id: "shop-t6",
      toolNumber: 6,
      name: "Saegeblatt_D200_B3_2",
      powermillType: "DISC",
      roleKey: "saw",
      diameterMm: 200,
      thicknessMm: 3.2,
      fluteLengthMm: 3.2,
      overhangMm: 65,
      note: "Kreissäge zum Plattentrennen",
    },
    {
      id: "shop-t7",
      toolNumber: 7,
      name: "Walzenfraeser_Hobelkopf_D63",
      powermillType: "ENDMILL",
      roleKey: "roller",
      diameterMm: 63,
      fluteLengthMm: 100,
      overhangMm: 130,
      note: "Großer Hobelkopf für seitl. Bogenkörper",
    },
  ];
}

export function recommendToolsForPart(
  bounds: BoundingBox,
  holes: ThroughHoleFeature[],
  sideSlots: SideSlotFeature[],
  specialFeatures?: SpecialFeaturesSummary | null
): RecommendedToolEntry[] {
  const minFlute = Math.max(35, Math.ceil(bounds.sizeZ + 12));
  const overhang = minFlute + 14;

  const minSlotWidth =
    sideSlots.length > 0
      ? Math.min(...sideSlots.map((s) => s.widthMm))
      : 16;
  const slotDia =
    minSlotWidth >= 9.5
      ? 8
      : Math.max(4, Math.floor(minSlotWidth - 1.5));
  const drillCandidate =
    holes.find((h) => h.machiningMode !== "fraesen_helikal") ?? holes[0];
  const drillDia = drillCandidate ? drillCandidate.diameterMm : 10;

  const list: RecommendedToolEntry[] = [
    {
      toolNumber: 1,
      name: "VHW_Schruppspirale_D16",
      powermillType: "ENDMILL",
      roleKey: "rough_endface",
      diameterMm: 16,
      fluteLengthMm: minFlute,
      overhangMm: overhang,
      role: "T1 · Stirnseiten-Schruppen & Zapfen (Längsradien entfallen -> Oberfrästisch)",
    },
    {
      toolNumber: 2,
      name: "Kompressionsfraeser_D12",
      powermillType: "ENDMILL",
      roleKey: "finish_endface",
      diameterMm: 12,
      fluteLengthMm: minFlute,
      overhangMm: overhang,
      role: "T2 · Ausrissfreies Stirnseiten-Schlichten (Pos./Neg.-Drall)",
    },
    {
      toolNumber: 3,
      name: `VHW_Langlochfraeser_D${slotDia}`,
      powermillType: "ENDMILL",
      roleKey: "slot_pocket",
      diameterMm: slotDia,
      fluteLengthMm: 38,
      overhangMm: 52,
      role: "T3 · Seitliche Langlöcher, Taschen & große Bohrungen/Sacklöcher",
    },
    {
      toolNumber: 4,
      name: `Holzspiralbohrer_D${drillDia}`,
      powermillType: "DRILL",
      roleKey: "drill",
      diameterMm: drillDia,
      fluteLengthMm: Math.max(55, Math.ceil(bounds.sizeZ + 18)),
      overhangMm: Math.max(65, Math.ceil(bounds.sizeZ + 28)),
      role: "T4 · Durchgangslöcher bis D14 von oben (Sauger-Positionen beachten!)",
    },
  ];

  if (specialFeatures?.dovetails && specialFeatures.dovetails.length > 0) {
    const dt = specialFeatures.dovetails[0];
    const dtDia = Math.max(12, Math.min(28, Math.round(dt.widthMm * 0.85)));
    list.push({
      toolNumber: list.length + 1,
      name: `Schwalbenschwanzfraeser_D${dtDia}_${dt.angleDeg}Grad`,
      powermillType: "TAPERED",
      roleKey: "dovetail",
      diameterMm: dtDia,
      fluteLengthMm: Math.max(18, Math.ceil(dt.depthMm + 6)),
      overhangMm: Math.max(48, Math.ceil(dt.depthMm + 28)),
      taperAngleDeg: dt.angleDeg,
      role: `T${list.length + 1} · Schwalbenschwanz-Hinterschnitt (${dt.angleDeg}°, B=${dt.widthMm} mm)`,
    });
  }

  if (specialFeatures?.sawCuts && specialFeatures.sawCuts.length > 0) {
    const kerf = specialFeatures.sawCuts[0].kerfWidthMm;
    list.push({
      toolNumber: list.length + 1,
      name: `Saegeblatt_D200_B${kerf.toFixed(1).replace(".", "_")}`,
      powermillType: "DISC",
      roleKey: "saw",
      diameterMm: 200,
      thicknessMm: Math.max(2.2, Math.min(6.0, kerf)),
      fluteLengthMm: Math.max(2.2, Math.min(6.0, kerf)),
      overhangMm: 65,
      role: `T${list.length + 1} · Kreissäge-Auftrennen von Platten / schmalen Nuten`,
    });
  }

  if (specialFeatures?.curvedBlock?.isDetected) {
    list.push({
      toolNumber: list.length + 1,
      name: "Walzenfraeser_Hobelkopf_D63",
      powermillType: "ENDMILL",
      roleKey: "roller",
      diameterMm: 63,
      fluteLengthMm: Math.max(85, Math.ceil(bounds.sizeZ + 12)),
      overhangMm: Math.max(115, Math.ceil(bounds.sizeZ + 32)),
      role: `T${list.length + 1} · Walzenfräser / Hobelkopf für seitlich abgelegten Bogenkörper`,
    });
  }

  return list;
}

export function resolveToolsForPart(
  bounds: BoundingBox,
  holes: ThroughHoleFeature[],
  sideSlots: SideSlotFeature[],
  specialFeatures?: SpecialFeaturesSummary | null,
  shopTools?: ShopToolEntry[],
  useShopTools = false
): RecommendedToolEntry[] {
  const autoList = recommendToolsForPart(bounds, holes, sideSlots, specialFeatures);
  if (!useShopTools || !shopTools || shopTools.length === 0) {
    return autoList;
  }

  const drillCandidate =
    holes.find((h) => h.machiningMode !== "fraesen_helikal") ?? holes[0];
  const targetDrillDia = drillCandidate ? drillCandidate.diameterMm : 10;
  const minSlotWidth =
    sideSlots.length > 0
      ? Math.min(...sideSlots.map((s) => s.widthMm))
      : 16;

  const pickByRole = (
    roleKey: ToolRoleKey,
    fallback: RecommendedToolEntry
  ): RecommendedToolEntry => {
    const candidates = shopTools.filter((st) => st.roleKey === roleKey);
    if (candidates.length === 0) return fallback;
    let chosen = candidates[0];
    if (roleKey === "drill" && candidates.length > 1) {
      chosen = [...candidates].sort(
        (a, b) =>
          Math.abs(a.diameterMm - targetDrillDia) -
          Math.abs(b.diameterMm - targetDrillDia)
      )[0];
    } else if (roleKey === "slot_pocket" && candidates.length > 1) {
      const fitting = candidates.filter((c) => c.diameterMm <= minSlotWidth);
      if (fitting.length > 0) {
        chosen = [...fitting].sort((a, b) => b.diameterMm - a.diameterMm)[0];
      }
    }
    return {
      toolNumber: chosen.toolNumber,
      name: chosen.name,
      powermillType: chosen.powermillType,
      roleKey: chosen.roleKey,
      diameterMm: chosen.diameterMm,
      tipRadiusMm: chosen.tipRadiusMm,
      fluteLengthMm: chosen.fluteLengthMm,
      overhangMm: chosen.overhangMm,
      thicknessMm: chosen.thicknessMm,
      taperAngleDeg: chosen.taperAngleDeg,
      role: chosen.note
        ? `T${chosen.toolNumber} · ${chosen.note} (aus Magazin)`
        : `${fallback.role} (aus Magazin)`,
      fromLibrary: true,
    };
  };

  return autoList.map((item) =>
    item.roleKey ? pickByRole(item.roleKey, item) : item
  );
}

export function formatPowerMillToolCreateLines(t: {
  toolNumber: number;
  name: string;
  powermillType: PowerMillToolType;
  diameterMm: number;
  tipRadiusMm?: number;
  fluteLengthMm: number;
  overhangMm: number;
  thicknessMm?: number;
  taperAngleDeg?: number;
}): string[] {
  const safeName = t.name.trim().replace(/"/g, "_") || `Werkzeug_T${t.toolNumber}`;
  return [
    `CREATE TOOL ; ${t.powermillType}`,
    `RENAME TOOL ; "${safeName}"`,
    `EDIT TOOL ; DIAMETER ${t.diameterMm.toFixed(2)}`,
    ...(t.powermillType === "TIPRADIUSED" && t.tipRadiusMm
      ? [`EDIT TOOL ; TIPRADIUS ${t.tipRadiusMm.toFixed(2)}`]
      : []),
    ...(t.powermillType === "DISC" && t.thicknessMm
      ? [`EDIT TOOL ; THICKNESS ${t.thicknessMm.toFixed(2)}`]
      : []),
    ...(t.powermillType === "TAPERED" && t.taperAngleDeg
      ? [`EDIT TOOL ; TAPER_ANGLE ${t.taperAngleDeg.toFixed(1)}`]
      : []),
    `EDIT TOOL ; LENGTH ${t.fluteLengthMm.toFixed(1)}`,
    `EDIT TOOL ; OVERHANG ${t.overhangMm.toFixed(1)}`,
    `EDIT TOOL ; NUMBER COMMANDFROMUI ${t.toolNumber}`,
    "TOOL ACCEPT",
  ];
}

export function generatePowerMillToolLibraryMacro(shopTools: ShopToolEntry[]): string {
  const sorted = [...shopTools].sort((a, b) => a.toolNumber - b.toolNumber);
  const lines: string[] = [
    "// ==========================================================================",
    "// Autodesk PowerMill 2022 - Werkzeugbibliothek / Magazin Import-Makro (.mac)",
    "// Iten-Holz CNC Uniontech | Syntec F01-610MA-E-5-SEP",
    `// Anzahl Werkzeuge: ${sorted.length}`,
    "// Hinweis: Makro in PowerMill ziehen -> Werkzeuge sind sofort im Explorer",
    "// und können per Rechtsklick 'In Werkzeugdatenbank speichern' gesichert werden.",
    "// ==========================================================================",
    "",
    "DIALOGS MESSAGE OFF",
    "",
  ];

  for (const t of sorted) {
    lines.push(
      `// T${t.toolNumber}: ${t.name} (${t.powermillType}, D=${t.diameterMm} mm, Schneide=${t.fluteLengthMm} mm, Auskragung=${t.overhangMm} mm)`,
      ...formatPowerMillToolCreateLines(t),
      ""
    );
  }

  lines.push(
    "DIALOGS MESSAGE ON",
    `MESSAGE INFO "${sorted.length} Werkzeug(e) aus der Iten-Holz Bibliothek angelegt (inkl. T-Nummern)."`
  );
  return lines.join("\n");
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function generateToolLibraryXml(shopTools: ShopToolEntry[]): string {
  const sorted = [...shopTools].sort((a, b) => a.toolNumber - b.toolNumber);
  const rows = sorted.map((t) =>
    [
      "  <Tool>",
      `    <ToolNumber>${t.toolNumber}</ToolNumber>`,
      `    <Name>${escapeXml(t.name)}</Name>`,
      `    <Type>${t.powermillType}</Type>`,
      `    <RoleKey>${t.roleKey}</RoleKey>`,
      `    <Diameter>${t.diameterMm.toFixed(2)}</Diameter>`,
      ...(t.tipRadiusMm !== undefined
        ? [`    <TipRadius>${t.tipRadiusMm.toFixed(2)}</TipRadius>`]
        : []),
      `    <FluteLength>${t.fluteLengthMm.toFixed(1)}</FluteLength>`,
      `    <Overhang>${t.overhangMm.toFixed(1)}</Overhang>`,
      ...(t.thicknessMm !== undefined
        ? [`    <Thickness>${t.thicknessMm.toFixed(2)}</Thickness>`]
        : []),
      ...(t.taperAngleDeg !== undefined
        ? [`    <TaperAngle>${t.taperAngleDeg.toFixed(1)}</TaperAngle>`]
        : []),
      ...(t.note ? [`    <Note>${escapeXml(t.note)}</Note>`] : []),
      "  </Tool>",
    ].join("\n")
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<PowerMillToolLibrary generator="Iten-Holz-STEP-Studio" target="Autodesk PowerMill 2022">',
    ...rows,
    "</PowerMillToolLibrary>",
  ].join("\n");
}

const VALID_TOOL_TYPES: PowerMillToolType[] = [
  "ENDMILL",
  "DRILL",
  "TAPERED",
  "DISC",
  "BALLNOSED",
  "TIPRADIUSED",
];

function inferRoleKeyFromTool(name: string, type: PowerMillToolType): ToolRoleKey {
  const low = name.toLowerCase();
  if (type === "DRILL" || low.includes("bohr")) return "drill";
  if (type === "TAPERED" || low.includes("schwalb")) return "dovetail";
  if (type === "DISC" || low.includes("saeg") || low.includes("säg")) return "saw";
  if (low.includes("hobel") || low.includes("walzen")) return "roller";
  if (low.includes("schrupp")) return "rough_endface";
  if (low.includes("kompression") || low.includes("schlicht")) return "finish_endface";
  if (low.includes("langloch") || low.includes("tasche")) return "slot_pocket";
  return "custom";
}

export function parseToolLibraryImport(rawContent: string): ShopToolEntry[] {
  const text = rawContent.trim();
  if (!text) return [];

  // 1. JSON array fallback
  if (text.startsWith("[") || text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text);
      const arr = Array.isArray(parsed) ? parsed : parsed.tools;
      if (Array.isArray(arr)) {
        return arr
          .filter((x) => x && typeof x.name === "string")
          .map((x, idx) => {
            const pType: PowerMillToolType = VALID_TOOL_TYPES.includes(x.powermillType)
              ? x.powermillType
              : "ENDMILL";
            return {
              id: typeof x.id === "string" ? x.id : `imp-${Date.now()}-${idx}`,
              toolNumber: Math.max(1, Number(x.toolNumber) || idx + 1),
              name: String(x.name),
              powermillType: pType,
              roleKey: x.roleKey || inferRoleKeyFromTool(String(x.name), pType),
              diameterMm: Math.max(1, Number(x.diameterMm) || 10),
              tipRadiusMm: x.tipRadiusMm ? Number(x.tipRadiusMm) : undefined,
              fluteLengthMm: Math.max(2, Number(x.fluteLengthMm) || 40),
              overhangMm: Math.max(10, Number(x.overhangMm) || 55),
              thicknessMm: x.thicknessMm ? Number(x.thicknessMm) : undefined,
              taperAngleDeg: x.taperAngleDeg ? Number(x.taperAngleDeg) : undefined,
              note: typeof x.note === "string" ? x.note : undefined,
            };
          });
      }
    } catch {
      // fall through
    }
  }

  // 2. XML format (<Tool>...</Tool>)
  if (text.includes("<Tool>")) {
    const out: ShopToolEntry[] = [];
    const blocks = text.match(/<Tool>[\s\S]*?<\/Tool>/gi) ?? [];
    const readTag = (blk: string, tag: string): string | undefined => {
      const m = blk.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? m[1].trim() : undefined;
    };
    blocks.forEach((blk, idx) => {
      const name = readTag(blk, "Name");
      if (!name) return;
      const rawType = (readTag(blk, "Type") || "ENDMILL").toUpperCase() as PowerMillToolType;
      const powermillType: PowerMillToolType = VALID_TOOL_TYPES.includes(rawType)
        ? rawType
        : "ENDMILL";
      const num = parseInt(readTag(blk, "ToolNumber") || "", 10) || idx + 1;
      const dia = parseFloat(readTag(blk, "Diameter") || "10") || 10;
      const flute = parseFloat(readTag(blk, "FluteLength") || "40") || 40;
      const overhang = parseFloat(readTag(blk, "Overhang") || "55") || 55;
      const tipR = parseFloat(readTag(blk, "TipRadius") || "");
      const thick = parseFloat(readTag(blk, "Thickness") || "");
      const taper = parseFloat(readTag(blk, "TaperAngle") || "");
      const roleRaw = readTag(blk, "RoleKey") as ToolRoleKey | undefined;
      out.push({
        id: `xml-${Date.now()}-${idx}`,
        toolNumber: num,
        name,
        powermillType,
        roleKey: roleRaw || inferRoleKeyFromTool(name, powermillType),
        diameterMm: dia,
        tipRadiusMm: Number.isFinite(tipR) ? tipR : undefined,
        fluteLengthMm: flute,
        overhangMm: overhang,
        thicknessMm: Number.isFinite(thick) ? thick : undefined,
        taperAngleDeg: Number.isFinite(taper) ? taper : undefined,
        note: readTag(blk, "Note"),
      });
    });
    if (out.length > 0) return out;
  }

  // 3. PowerMill Macro (.mac) parser: CREATE TOOL ; <TYPE> ... TOOL ACCEPT
  const macTools: ShopToolEntry[] = [];
  let cur: Partial<ShopToolEntry> | null = null;
  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const createM = line.match(/^CREATE\s+TOOL\s*;\s*([A-Z]+)/i);
    if (createM) {
      if (cur && cur.name) {
        macTools.push({
          id: `mac-${Date.now()}-${macTools.length}`,
          toolNumber: cur.toolNumber ?? macTools.length + 1,
          name: cur.name,
          powermillType: cur.powermillType ?? "ENDMILL",
          roleKey: inferRoleKeyFromTool(cur.name, cur.powermillType ?? "ENDMILL"),
          diameterMm: cur.diameterMm ?? 10,
          tipRadiusMm: cur.tipRadiusMm,
          fluteLengthMm: cur.fluteLengthMm ?? 40,
          overhangMm: cur.overhangMm ?? 55,
          thicknessMm: cur.thicknessMm,
          taperAngleDeg: cur.taperAngleDeg,
        });
      }
      const tUpper = createM[1].toUpperCase() as PowerMillToolType;
      cur = {
        powermillType: VALID_TOOL_TYPES.includes(tUpper) ? tUpper : "ENDMILL",
      };
      continue;
    }
    if (!cur) continue;
    const renameM = line.match(/^RENAME\s+TOOL\s*;\s*"([^"]+)"/i);
    if (renameM) {
      cur.name = renameM[1];
      continue;
    }
    const diaM = line.match(/EDIT\s+TOOL\s*;\s*DIAMETER\s+([\d.]+)/i);
    if (diaM) cur.diameterMm = parseFloat(diaM[1]);
    const lenM = line.match(/EDIT\s+TOOL\s*;\s*LENGTH\s+([\d.]+)/i);
    if (lenM) cur.fluteLengthMm = parseFloat(lenM[1]);
    const ovhM = line.match(/EDIT\s+TOOL\s*;\s*OVERHANG\s+([\d.]+)/i);
    if (ovhM) cur.overhangMm = parseFloat(ovhM[1]);
    const numM = line.match(/EDIT\s+TOOL\s*;\s*NUMBER(?:\s+COMMANDFROMUI)?\s+(\d+)/i);
    if (numM) cur.toolNumber = parseInt(numM[1], 10);
    const tipM = line.match(/EDIT\s+TOOL\s*;\s*TIPRADIUS\s+([\d.]+)/i);
    if (tipM) cur.tipRadiusMm = parseFloat(tipM[1]);
    const thkM = line.match(/EDIT\s+TOOL\s*;\s*THICKNESS\s+([\d.]+)/i);
    if (thkM) cur.thicknessMm = parseFloat(thkM[1]);
    const tapM = line.match(/EDIT\s+TOOL\s*;\s*TAPER_ANGLE\s+([\d.]+)/i);
    if (tapM) cur.taperAngleDeg = parseFloat(tapM[1]);
    if (/^TOOL\s+ACCEPT/i.test(line) && cur.name) {
      macTools.push({
        id: `mac-${Date.now()}-${macTools.length}`,
        toolNumber: cur.toolNumber ?? macTools.length + 1,
        name: cur.name,
        powermillType: cur.powermillType ?? "ENDMILL",
        roleKey: inferRoleKeyFromTool(cur.name, cur.powermillType ?? "ENDMILL"),
        diameterMm: cur.diameterMm ?? 10,
        tipRadiusMm: cur.tipRadiusMm,
        fluteLengthMm: cur.fluteLengthMm ?? 40,
        overhangMm: cur.overhangMm ?? 55,
        thicknessMm: cur.thicknessMm,
        taperAngleDeg: cur.taperAngleDeg,
      });
      cur = null;
    }
  }
  if (cur && cur.name) {
    macTools.push({
      id: `mac-${Date.now()}-${macTools.length}`,
      toolNumber: cur.toolNumber ?? macTools.length + 1,
      name: cur.name,
      powermillType: cur.powermillType ?? "ENDMILL",
      roleKey: inferRoleKeyFromTool(cur.name, cur.powermillType ?? "ENDMILL"),
      diameterMm: cur.diameterMm ?? 10,
      tipRadiusMm: cur.tipRadiusMm,
      fluteLengthMm: cur.fluteLengthMm ?? 40,
      overhangMm: cur.overhangMm ?? 55,
      thicknessMm: cur.thicknessMm,
      taperAngleDeg: cur.taperAngleDeg,
    });
  }
  return macTools;
}

function buildAsciiStlBoxLines(
  solidName: string,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number
): string[] {
  const f = (n: number) => n.toFixed(3);
  const tris: Array<{
    n: [number, number, number];
    a: [number, number, number];
    b: [number, number, number];
    c: [number, number, number];
  }> = [
    // Bottom (Z-)
    { n: [0, 0, -1], a: [x0, y0, z0], b: [x1, y1, z0], c: [x1, y0, z0] },
    { n: [0, 0, -1], a: [x0, y0, z0], b: [x0, y1, z0], c: [x1, y1, z0] },
    // Top (Z+)
    { n: [0, 0, 1], a: [x0, y0, z1], b: [x1, y0, z1], c: [x1, y1, z1] },
    { n: [0, 0, 1], a: [x0, y0, z1], b: [x1, y1, z1], c: [x0, y1, z1] },
    // Front (Y-)
    { n: [0, -1, 0], a: [x0, y0, z0], b: [x1, y0, z0], c: [x1, y0, z1] },
    { n: [0, -1, 0], a: [x0, y0, z0], b: [x1, y0, z1], c: [x0, y0, z1] },
    // Back (Y+)
    { n: [0, 1, 0], a: [x1, y1, z0], b: [x0, y1, z0], c: [x0, y1, z1] },
    { n: [0, 1, 0], a: [x1, y1, z0], b: [x0, y1, z1], c: [x1, y1, z1] },
    // Left (X-)
    { n: [-1, 0, 0], a: [x0, y1, z0], b: [x0, y0, z0], c: [x0, y0, z1] },
    { n: [-1, 0, 0], a: [x0, y1, z0], b: [x0, y0, z1], c: [x0, y1, z1] },
    // Right (X+)
    { n: [1, 0, 0], a: [x1, y0, z0], b: [x1, y1, z0], c: [x1, y1, z1] },
    { n: [1, 0, 0], a: [x1, y0, z0], b: [x1, y1, z1], c: [x1, y0, z1] },
  ];

  const stl: string[] = [`solid ${solidName}`];
  for (const t of tris) {
    stl.push(
      `  facet normal ${t.n[0]} ${t.n[1]} ${t.n[2]}`,
      "    outer loop",
      `      vertex ${f(t.a[0])} ${f(t.a[1])} ${f(t.a[2])}`,
      `      vertex ${f(t.b[0])} ${f(t.b[1])} ${f(t.b[2])}`,
      `      vertex ${f(t.c[0])} ${f(t.c[1])} ${f(t.c[2])}`,
      "    endloop",
      "  endfacet"
    );
  }
  stl.push(`endsolid ${solidName}`);
  return stl;
}

export function generatePowerMillMacro(
  parsed: ParsedStepModel,
  orient: TransformOrientation,
  transformedBounds: BoundingBox,
  config: StepAutomationConfig,
  holes: ThroughHoleFeature[],
  sideSlots: SideSlotFeature[],
  pods: VacuumPod[],
  holeCollisions: Record<string, string[]>,
  endPattern?: TopEndPattern | null,
  specialFeatures?: SpecialFeaturesSummary | null,
  shopTools?: ShopToolEntry[],
  useShopTools = false
): string {
  const cleanName = parsed.fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeNcOutputPath = sanitizeWindowsNcPath(config.windowsNcOutputPath);
  const tools = resolveToolsForPart(
    transformedBounds,
    holes,
    sideSlots,
    specialFeatures,
    shopTools,
    useShopTools
  );
  const workplaneZ = config.workplaneAtPartTop
    ? transformedBounds.maxZ.toFixed(3)
    : "0.000";

  const mirrorX = Boolean(orient.mirrorX);
  const mirrorY = Boolean(orient.mirrorY);
  const bothMirror = mirrorX && mirrorY;
  const singleMirrorAxis: "YZ" | "XZ" | null =
    !bothMirror && (mirrorX || mirrorY) ? (mirrorX ? "YZ" : "XZ") : null;
  const effRotZ = (orient.rotZDeg + (bothMirror ? 180 : 0)) % 360;
  const mirrorLabel = bothMirror
    ? "X + Y (180°-Drehung um Z inkl. STEP-Modell)"
    : singleMirrorAxis === "YZ"
    ? "X (Links <-> Rechts, YZ-Werkzeugweg-Spiegelung am G54)"
    : singleMirrorAxis === "XZ"
    ? "Y (Vorne <-> Hinten, XZ-Werkzeugweg-Spiegelung am G54)"
    : "Keine (Original)";

  const flipCalcX = singleMirrorAxis === "YZ";
  const flipCalcY = singleMirrorAxis === "XZ";
  const flipSide = (side: SideSlotFeature["side"]): SideSlotFeature["side"] =>
    flipCalcX ? (side === "links (-X)" ? "rechts (+X)" : "links (-X)") : side;
  const flipEnd = (end: TopProjectedArc["end"]): TopProjectedArc["end"] =>
    flipCalcY ? (end === "Stirn Y-" ? "Stirn Y+" : "Stirn Y-") : end;

  const calcHoles: ThroughHoleFeature[] = singleMirrorAxis
    ? holes.map((h) => ({
        ...h,
        x: flipCalcX ? -h.x : h.x,
        y: flipCalcY ? -h.y : h.y,
      }))
    : holes;

  const calcSideSlots: SideSlotFeature[] = singleMirrorAxis
    ? sideSlots.map((s) => ({
        ...s,
        side: flipSide(s.side),
        yCenter: flipCalcY ? -s.yCenter : s.yCenter,
      }))
    : sideSlots;

  const calcEndPattern: TopEndPattern | null | undefined =
    singleMirrorAxis && endPattern
      ? {
          zPlane: endPattern.zPlane,
          arcs: endPattern.arcs.map((a) => ({
            ...a,
            end: flipEnd(a.end),
            centerX: flipCalcX ? -a.centerX : a.centerX,
            centerY: flipCalcY ? -a.centerY : a.centerY,
            ptsXY: a.ptsXY.map((p) => ({
              x: flipCalcX ? -p.x : p.x,
              y: flipCalcY ? -p.y : p.y,
            })),
          })),
          stirnMinYLoop: (flipCalcY
            ? endPattern.stirnMaxYLoop
            : endPattern.stirnMinYLoop
          ).map((p) => ({
            x: flipCalcX ? -p.x : p.x,
            y: flipCalcY ? -p.y : p.y,
          })),
          stirnMaxYLoop: (flipCalcY
            ? endPattern.stirnMinYLoop
            : endPattern.stirnMaxYLoop
          ).map((p) => ({
            x: flipCalcX ? -p.x : p.x,
            y: flipCalcY ? -p.y : p.y,
          })),
        }
      : endPattern;

  const calcSpecialFeatures: SpecialFeaturesSummary | null | undefined =
    singleMirrorAxis && specialFeatures
      ? {
          ...specialFeatures,
          topPockets: specialFeatures.topPockets.map((pk) => ({
            ...pk,
            xCenter: flipCalcX ? -pk.xCenter : pk.xCenter,
            yCenter: flipCalcY ? -pk.yCenter : pk.yCenter,
          })),
          dovetails: specialFeatures.dovetails.map((dt) => ({
            ...dt,
            xCenter: flipCalcX ? -dt.xCenter : dt.xCenter,
            yCenter: flipCalcY ? -dt.yCenter : dt.yCenter,
          })),
          sawCuts: specialFeatures.sawCuts.map((sc) => ({
            ...sc,
            xStart: flipCalcX ? -sc.xStart : sc.xStart,
            yStart: flipCalcY ? -sc.yStart : sc.yStart,
            xEnd: flipCalcX ? -sc.xEnd : sc.xEnd,
            yEnd: flipCalcY ? -sc.yEnd : sc.yEnd,
          })),
        }
      : specialFeatures;

  const lines: string[] = [
    "// ==========================================================================",
    "// Autodesk PowerMill 2022 Automatisierungs-Makro (.mac)",
    "// Maschine: CNC Uniontech 5-Achs | Syntec F01-610MA-E-5-SEP (echtes RTCP)",
    `// Bauteil: ${parsed.fileName}`,
    `// Abmessungen nach Y-Drehung: X=${transformedBounds.sizeX.toFixed(1)} mm | Y=${transformedBounds.sizeY.toFixed(1)} mm | Z=${transformedBounds.sizeZ.toFixed(1)} mm`,
    `// Spiegelung: ${mirrorLabel}`,
    "// Hinweis: Kantenradien oben/unten werden NICHT mit Kugelfräser gefräst (Oberfrästisch!).",
    "// ==========================================================================",
    "",
    'DIALOGS MESSAGE ON',
    'DIALOGS ERROR ON',
    'GRAPHICS UNLOCK',
    'STRING $Cmd = ""',
    "",
    "// 1. Maschinenmodell (CNC Uniontech) als Erstes laden",
    `STRING $MtdPath = "${config.mtdMachinePath.trim()}"`,
    "IF file_exists($MtdPath) {",
    `    $Cmd = 'IMPORT MACHINETOOL "' + $MtdPath + '"'`,
    "    DOCOMMAND $Cmd",
    "} ELSE {",
    '    STRING $PickedMtd = ""',
    '    $PickedMtd = FILESELECT "Maschinenmodell (.mtd) auswaehlen" "*.mtd" ""',
    '    IF $PickedMtd != "" {',
    `        $Cmd = 'IMPORT MACHINETOOL "' + $PickedMtd + '"'`,
    "        DOCOMMAND $Cmd",
    "    }",
    "}",
    "",
    "// 2. STEP-Modell sicher importieren (falls noch nicht geladen -> Dateipfad pruefen oder CAD-Dateiauswahl oeffnen)",
    `STRING $StepPath = "${config.windowsStepPath.trim()}"`,
    "IF size(folder('Model')) == 0 {",
    "    IF file_exists($StepPath) {",
    `        $Cmd = 'IMPORT MODEL "' + $StepPath + '"'`,
    "        DOCOMMAND $Cmd",
    "    } ELSE {",
    '        STRING $PickedStep = ""',
    '        $PickedStep = FILESELECT "STEP-Datei (.stp/.step) auswaehlen" "*.stp;*.step;*.igs;*.iges;*.dgk" ""',
    '        IF $PickedStep != "" {',
    `            $Cmd = 'IMPORT MODEL "' + $PickedStep + '"'`,
    "            DOCOMMAND $Cmd",
    "        }",
    "    }",
    "}",
    "",
    "IF size(folder('Model')) == 0 {",
    '    MESSAGE INFO "Kein STEP-Modell geladen - Makro wird abgebrochen."',
    "    RETURN",
    "}",
    "",
    "DIALOGS MESSAGE OFF",
    "GRAPHICS LOCK",
    "",
    "// Werkstück-Modellnamen merken (damit Sauger später aus Bohr-Erkennung ausgeklammert bleiben)",
    "STRING LIST $PartModels = {}",
    "FOREACH $mod IN folder('Model') {",
    "    INT $pmOk = add_last($PartModels, $mod.Name)",
    "}",
    "",
    "// 2b. Bauteil in Y-Richtung drehen & auf BREITE Seite legen (max. Sauger-Auflagefläche X*Y)",
  ];

  const rotations: Array<{ type: "ROTATEX" | "ROTATEY" | "ROTATEZ"; deg: number }> = [];
  if (orient.rotXDeg !== 0) rotations.push({ type: "ROTATEX", deg: orient.rotXDeg });
  if (orient.rotYDeg !== 0) rotations.push({ type: "ROTATEY", deg: orient.rotYDeg });
  if (effRotZ !== 0) rotations.push({ type: "ROTATEZ", deg: effRotZ });

  if (rotations.length > 0) {
    lines.push("FOREACH $mod IN folder('Model') {");
    lines.push(`    $Cmd = 'EDIT MODEL "' + $mod.Name + '" SELECT ALL'`);
    lines.push("    DOCOMMAND $Cmd");
    lines.push("    FORM MODELTRANS");
    lines.push(`    $Cmd = 'EDIT MODEL "' + $mod.Name + '" INTERACTIVE'`);
    lines.push("    DOCOMMAND $Cmd");
    for (const rot of rotations) {
      lines.push(`    TRANSFORM TYPE ${rot.type}`);
      lines.push(`    TRANSFORM ANGLE "${rot.deg}"`);
      lines.push(`    $Cmd = 'TRANSFORM MODEL "' + $mod.Name + '"'`);
      lines.push("    DOCOMMAND $Cmd");
      lines.push("    TRANSFORM RESET");
    }
    lines.push("    MODELTRANS ACCEPT");
    lines.push("    EDIT MODEL ALL DESELECT ALL");
    lines.push("}");
    lines.push("");
  }

  const emitAxisMove = (axisPreset: "MOVEX" | "MOVEY" | "MOVEZ", varName: string, distFirst: boolean) => [
    `    IF abs(${varName}) > 0.001 {`,
    "        FORM MODELTRANS",
    `        $Cmd = 'EDIT MODEL "' + $mod.Name + '" INTERACTIVE'`,
    "        DOCOMMAND $Cmd",
    "        TRANSFORM RESET",
    "        TRANSFORM TYPE MOVE",
    ...(distFirst
      ? [
          `        $Cmd = 'TRANSFORM MOVE "' + ${varName} + '"'`,
          "        DOCOMMAND $Cmd",
          `        TRANSFORM ${axisPreset} PRESET`,
          `        $Cmd = 'TRANSFORM MODEL "' + $mod.Name + '"'`,
          "        DOCOMMAND $Cmd",
        ]
      : [
          `        TRANSFORM ${axisPreset} PRESET`,
          `        $Cmd = 'TRANSFORM MODEL "' + $mod.Name + '"'`,
          "        DOCOMMAND $Cmd",
          `        $Cmd = 'TRANSFORM MOVE "' + ${varName} + '"'`,
          "        DOCOMMAND $Cmd",
        ]),
    "        MODELTRANS ACCEPT",
    "    }",
  ];

  lines.push(
    "// 3. Bauteil mittig in XY setzen und auf Saugelemente (+Z) anheben",
    "FORM BLOCK",
    "EDIT BLOCKTYPE BOX",
    "EDIT BLOCK LIMITTYPE MODEL",
    "EDIT BLOCK COORDINATE WORLD",
    'EDIT BLOCK RESETLIMIT "0.0"',
    "EDIT BLOCK RESET",
    "BLOCK ACCEPT",
    "",
    "REAL $cx = ($block.Limits.Xmin + $block.Limits.Xmax) / 2",
    "REAL $cy = ($block.Limits.Ymin + $block.Limits.Ymax) / 2",
    `REAL $shiftZ = ${config.podHeightMm.toFixed(3)} - $block.Limits.Zmin`,
    "REAL $negCx = -$cx",
    "REAL $negCy = -$cy",
    "",
    "FOREACH $mod IN folder('Model') {",
    `    $Cmd = 'EDIT MODEL "' + $mod.Name + '" SELECT ALL'`,
    "    DOCOMMAND $Cmd",
    ...emitAxisMove("MOVEX", "$negCx", true),
    ...emitAxisMove("MOVEY", "$negCy", true),
    ...emitAxisMove("MOVEZ", "$shiftZ", true),
    "    EDIT MODEL ALL DESELECT ALL",
    "}",
    "",
    "// Block in Weltkoordinaten neu berechnen und Zielposition (XY=0, Zmin=Saugerhöhe) verifizieren",
    "FORM BLOCK",
    "EDIT BLOCKTYPE BOX",
    "EDIT BLOCK LIMITTYPE MODEL",
    "EDIT BLOCK COORDINATE WORLD",
    'EDIT BLOCK RESETLIMIT "0.0"',
    "EDIT BLOCK RESET",
    "BLOCK ACCEPT",
    "",
    "REAL $xErr = 0.0 - (($block.Limits.Xmin + $block.Limits.Xmax) / 2)",
    "REAL $yErr = 0.0 - (($block.Limits.Ymin + $block.Limits.Ymax) / 2)",
    `REAL $zErr = ${config.podHeightMm.toFixed(3)} - $block.Limits.Zmin`,
    "IF abs($xErr) > 0.1 OR abs($yErr) > 0.1 OR abs($zErr) > 0.1 {",
    "    FOREACH $mod IN folder('Model') {",
    `        $Cmd = 'EDIT MODEL "' + $mod.Name + '" SELECT ALL'`,
    "        DOCOMMAND $Cmd",
    ...emitAxisMove("MOVEX", "$xErr", false),
    ...emitAxisMove("MOVEY", "$yErr", false),
    ...emitAxisMove("MOVEZ", "$zErr", false),
    "        EDIT MODEL ALL DESELECT ALL",
    "    }",
    "    FORM BLOCK",
    "    EDIT BLOCKTYPE BOX",
    "    EDIT BLOCK LIMITTYPE MODEL",
    "    EDIT BLOCK COORDINATE WORLD",
    '    EDIT BLOCK RESETLIMIT "0.0"',
    "    EDIT BLOCK RESET",
    "    BLOCK ACCEPT",
    "}",
    "",
    "// 4. Haupt-Arbeitsebene (G54) anlegen und aktivieren",
    "DEACTIVATE WORKPLANE",
    `CREATE WORKPLANE "G54_${cleanName}"`,
    `MODE WORKPLANE_EDIT START "G54_${cleanName}"`,
    "MODE WORKPLANE_EDIT POSITION",
    "MODE POSITION WORKSPACE WORLD",
    "MODE POSITION CARTESIAN X 0.0",
    "MODE POSITION CARTESIAN Y 0.0",
    `MODE POSITION CARTESIAN Z ${workplaneZ}`,
    "POSITION APPLY",
    "MODE WORKPLANE_EDIT FINISH ACCEPT",
    `ACTIVATE WORKPLANE "G54_${cleanName}"`,
    "",
    "// 5. Rohteil (Block): VOR Sauger-Import nur um Werkstück berechnen & Maße merken",
    "FORM BLOCK",
    "EDIT BLOCKTYPE BOX",
    "EDIT BLOCK LIMITTYPE MODEL",
    "EDIT BLOCK COORDINATE WORKPLANE",
    'EDIT BLOCK RESETLIMIT "0.0"',
    "EDIT BLOCK RESET",
    "EDIT BLOCK ALL UNLOCK",
    "REAL $fullXmin = $block.Limits.Xmin",
    "REAL $fullXmax = $block.Limits.Xmax",
    `REAL $newYmin = $block.Limits.Ymin - ${config.endfaceAllowanceMm.toFixed(2)}`,
    `REAL $newYmax = $block.Limits.Ymax + ${config.endfaceAllowanceMm.toFixed(2)}`,
    "REAL $fullZmin = $block.Limits.Zmin",
    "REAL $fullZmax = $block.Limits.Zmax",
    `$Cmd = 'EDIT BLOCK YMIN "' + $newYmin + '"'`,
    "DOCOMMAND $Cmd",
    `$Cmd = 'EDIT BLOCK YMAX "' + $newYmax + '"'`,
    "DOCOMMAND $Cmd",
    "BLOCK ACCEPT",
    ""
  );

  if (config.podHeightMm > 0 && pods.length > 0) {
    lines.push(
      "// 6. Sauger als echte 3D-Spannmittel-Modelle (Z = 0 .. Saugerhöhe) erzeugen & laden",
      "STRING $MacroDir = macro_path(0)",
      'IF $MacroDir == "" {',
      '    $MacroDir = "C:\\Temp"',
      "}",
      'STRING $StlLine = ""',
      'STRING $SaugerFile = ""'
    );
    pods.forEach((pod, idx) => {
      const solidName = `ItenHolz_Sauger_${idx + 1}`;
      const x0 = pod.xCenter - pod.widthX / 2;
      const x1 = pod.xCenter + pod.widthX / 2;
      const y0 = pod.yCenter - pod.lengthY / 2;
      const y1 = pod.yCenter + pod.lengthY / 2;
      const stlLines = buildAsciiStlBoxLines(
        solidName,
        x0,
        x1,
        y0,
        y1,
        0,
        pod.heightMm
      );
      lines.push(
        `// ${pod.name}: X=${pod.xCenter} mm, Y=${pod.yCenter} mm (${pod.widthX}x${pod.lengthY} mm, H=${pod.heightMm} mm)`,
        `$SaugerFile = $MacroDir + "\\${solidName}.stl"`,
        "FILE OPEN $SaugerFile FOR WRITE AS saugerstl"
      );
      for (const sLine of stlLines) {
        lines.push(`$StlLine = "${sLine}"`, "FILE WRITE $StlLine TO saugerstl");
      }
      lines.push(
        "FILE CLOSE saugerstl",
        `$Cmd = 'IMPORT MODEL "' + $SaugerFile + '"'`,
        "DOCOMMAND $Cmd",
        ""
      );
    });
  } else {
    lines.push(
      "// 6. Keine Sauger erzeugt (Saugerhöhe = 0 mm -> flache Nesting-/Anschlagpin-Aufspannung)",
      ""
    );
  }

  lines.push(
    "// 7. Holzwerkzeuge inkl. Werkzeugnummern (T1..Tn) anlegen (ohne unnötigen Kugelfräser für Oberfrästisch-Radien)"
  );

  tools.forEach((t) => {
    lines.push(...formatPowerMillToolCreateLines(t), "");
  });

  const topZRel = config.workplaneAtPartTop ? 0 : transformedBounds.maxZ;
  const hasEndPattern =
    config.includeTopEndPattern !== false &&
    calcEndPattern &&
    (calcEndPattern.arcs.length > 0 ||
      calcEndPattern.stirnMinYLoop.length >= 2 ||
      calcEndPattern.stirnMaxYLoop.length >= 2);

  if (hasEndPattern && calcEndPattern) {
    lines.push(
      "// 8a. Muster der stirnseitigen Runden (auf Block-Oberseite projiziert, inkl. ~18 mm An-/Auslauf-Verlängerung)",
      `CREATE PATTERN "Muster_Stirnkontur_Oben"`,
      `ACTIVATE PATTERN "Muster_Stirnkontur_Oben"`,
      "EDIT PATTERN ; CURVEEDITOR START"
    );
    const emitPolylineSegment = (label: string, pts: Array<{ x: number; y: number }>) => {
      if (pts.length < 2) return;
      lines.push(`// ${label} projiziert auf Z = ${topZRel.toFixed(2)} mm`, "CURVEEDITOR MODE LINE_MULTI");
      for (const p of pts) {
        lines.push(
          `MODE COORDINPUT COORDINATES ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${topZRel.toFixed(3)}`
        );
      }
      lines.push("CURVEEDITOR MODE DEFAULT");
    };
    if (calcEndPattern.stirnMinYLoop.length >= 2) {
      emitPolylineSegment("Stirn Y- Kontur (verlängert)", calcEndPattern.stirnMinYLoop);
    }
    if (calcEndPattern.stirnMaxYLoop.length >= 2) {
      emitPolylineSegment("Stirn Y+ Kontur (verlängert)", calcEndPattern.stirnMaxYLoop);
    }
    if (calcEndPattern.stirnMinYLoop.length < 2 && calcEndPattern.stirnMaxYLoop.length < 2) {
      calcEndPattern.arcs.forEach((a, i) => {
        emitPolylineSegment(`Stirn-Bogen ${i + 1} (${a.end}, R=${a.radiusMm} mm, verlängert)`, a.ptsXY);
      });
    }
    lines.push(
      "CURVEEDITOR FINISH ACCEPT",
      "EDIT PATTERN ; DESELECT ALL",
      ""
    );
  }

  const createdToolpaths: string[] = [];
  const appendSafeAreaAndFeeds = (rpm: number, feed: number) => {
    lines.push(
      "FORM FEEDRATE",
      `EDIT RPM "${rpm}"`,
      `EDIT FRATE "${feed}"`,
      "FEEDRATE ACCEPT",
      "EDIT TOOLPATH SAFEAREA MEASURE_FROM BLOCK",
      `EDIT PAR 'Rapid.CalculateDimensions.RapidClearance' "${config.safeZAbovePartMm.toFixed(1)}"`,
      `EDIT PAR 'Rapid.CalculateDimensions.PlungeClearance' "5.0"`,
      "EDIT TOOLPATH SAFEAREA CALCULATE_DIMENSIONS"
    );
  };
  const appendSmoothHorizontalArcLeads = () => {
    lines.push(
      "DIALOGS ERROR OFF",
      "EDIT TOOLPATH LEADS LEADIN HARC",
      'EDIT TOOLPATH LEADS LEADIN ANGLE "90.0"',
      'EDIT TOOLPATH LEADS LEADIN LRAD "8.0"',
      'EDIT TOOLPATH LEADS LEADIN DISTANCE "4.0"',
      "EDIT TOOLPATH LEADS LEADOUT HARC",
      'EDIT TOOLPATH LEADS LEADOUT ANGLE "90.0"',
      'EDIT TOOLPATH LEADS LEADOUT LRAD "8.0"',
      'EDIT TOOLPATH LEADS LEADOUT DISTANCE "4.0"',
      "EDIT TOOLPATH LEADS GOUGECHECK Y",
      "DIALOGS ERROR ON"
    );
  };

  const partZ = Math.max(5, transformedBounds.sizeZ);
  const roughPasses = Math.max(
    1,
    Math.round(
      config.endfaceRoughPasses ?? Math.ceil(partZ / Math.max(4, config.stepdownMm))
    )
  );
  const roughStepdownMm = Math.max(2, partZ / roughPasses + 0.08);
  const finishPasses = Math.max(
    1,
    Math.round(config.endfaceFinishPasses ?? 1)
  );
  const finishStepdownMm = Math.max(2, partZ / finishPasses + 0.08);

  if (config.includeEndfaceRoughing) {
    const roughTpName = `01_Stirn_Schruppen_D${Math.round(tools[0].diameterMm)}`;
    createdToolpaths.push(roughTpName);
    lines.push(
      `// 9a. Stirnseiten-Schruppen (${roughPasses} Z-Durchgang/-gänge à ${roughStepdownMm.toFixed(1)} mm; gehobelte Längsseiten aussparen)`,
      `ACTIVATE TOOL "${tools[0].name}"`,
      'IMPORT TEMPLATE ENTITY TOOLPATH TMPLTSELECTORGUI "3D-Area-Clearance/Model-Area-Clearance.ptf"',
      `RENAME TOOLPATH ; "${roughTpName}"`,
      "EDIT PAR 'Strategy' 'offset_area_clear'",
      "EDIT PAR 'AreaClearance.Offset.Type' 'model'",
      `EDIT PAR 'Tolerance' "0.05"`,
      `EDIT PAR 'Thickness' "0.40"`,
      `EDIT PAR 'Stepover' "${Math.min(11.0, tools[0].diameterMm * 0.6).toFixed(1)}"`,
      `EDIT ZHEIGHTS AUTOMATIC STEPDOWN "${roughStepdownMm.toFixed(2)}"`
    );
    appendSafeAreaAndFeeds(config.spindleRpm, config.feedCutMmMin);
    lines.push("EDIT TOOLPATH ; CALCULATE", "FORM ACCEPT SFAreaClearance", "");
  }

  if (hasEndPattern) {
    const patTpName = `02_Stirnrunden_Muster_Vertikal_D${Math.round(tools[1].diameterMm)}`;
    createdToolpaths.push(patTpName);
    lines.push(
      "// 9b. Stirnseitige Runden entlang verlängertem Muster (1 Vollschnitt-Durchgang + tangentiales An-/Abfahren)",
      `ACTIVATE TOOL "${tools[1].name}"`,
      `ACTIVATE PATTERN "Muster_Stirnkontur_Oben"`,
      'IMPORT TEMPLATE ENTITY TOOLPATH TMPLTSELECTORGUI "Finishing/Pattern-Finishing.ptf"',
      `RENAME TOOLPATH ; "${patTpName}"`,
      `EDIT PAR 'Pattern' "Muster_Stirnkontur_Oben"`,
      "EDIT TOOLAXIS TYPE VERTICAL",
      `EDIT PAR 'Tolerance' "0.015"`,
      `EDIT PAR 'Thickness' "0.00"`
    );
    appendSafeAreaAndFeeds(config.spindleRpm, config.feedCutMmMin);
    appendSmoothHorizontalArcLeads();
    lines.push("EDIT TOOLPATH ; CALCULATE", "FORM ACCEPT SFPatternFinishing", "");
  } else if (config.includeEndfaceFinishing) {
    const finTpName = `02_Stirn_Schlichten_D${Math.round(tools[1].diameterMm)}`;
    createdToolpaths.push(finTpName);
    lines.push(
      `// 9b. Stirnseiten-Schlichten (Konstant-Z, ${finishPasses} Z-Durchgang/-gänge à ${finishStepdownMm.toFixed(1)} mm)`,
      `ACTIVATE TOOL "${tools[1].name}"`,
      'IMPORT TEMPLATE ENTITY TOOLPATH TMPLTSELECTORGUI "Finishing/Constant-Z-Finishing.ptf"',
      `RENAME TOOLPATH ; "${finTpName}"`,
      `EDIT PAR 'Tolerance' "0.015"`,
      `EDIT PAR 'Thickness' "0.00"`,
      `EDIT ZHEIGHTS AUTOMATIC STEPDOWN "${finishStepdownMm.toFixed(2)}"`,
      config.skipTopBottomEdgeRadii
        ? "// Oberfrästisch-Hinweis: Obere und untere Kantenradien über Begrenzung / Komponentendicke aussparen."
        : "// Gesamte Stirnhöhe bearbeiten."
    );
    appendSafeAreaAndFeeds(config.spindleRpm, config.feedCutMmMin);
    appendSmoothHorizontalArcLeads();
    lines.push("EDIT TOOLPATH ; CALCULATE", "FORM ACCEPT SFConstZFinishing", "");
  }

  if (config.includeSideSlots && calcSideSlots.length > 0) {
    lines.push(
      "// 9c. Seitliche Einfräsungen (Langlöcher) über 5-Achs RTCP-Anstellung",
      `ACTIVATE TOOL "${tools[2].name}"`
    );

    calcSideSlots.forEach((slot, idx) => {
      const targetSide = sideSlots[idx]?.side ?? slot.side;
      const wpName = `WP_Langloch_${idx + 1}`;
      const tpName = `03_Langloch_${idx + 1}_${targetSide.startsWith("links") ? "Links" : "Rechts"}`;
      createdToolpaths.push(tpName);
      const sideX =
        slot.side === "links (-X)"
          ? transformedBounds.minX
          : transformedBounds.maxX;
      const rotAngleY = slot.side === "links (-X)" ? -90 : 90;

      const halfW = (slot.widthMm / 2).toFixed(2);
      const halfL = (slot.lengthMm / 2).toFixed(2);
      const isThroughSlot = slot.depthMm >= transformedBounds.sizeX * 0.92;
      const minZSlot = (isThroughSlot ? -(slot.depthMm + 1) : -slot.depthMm).toFixed(2);
      const slotStepdown = Math.max(5.0, config.stepdownMm).toFixed(2);
      const slotStepover = Math.min(6.0, tools[2].diameterMm * 0.65).toFixed(1);

      lines.push(
        "DEACTIVATE WORKPLANE",
        `CREATE WORKPLANE "${wpName}"`,
        `MODE WORKPLANE_EDIT START "${wpName}"`,
        "MODE WORKPLANE_EDIT POSITION",
        "MODE POSITION WORKSPACE WORLD",
        `MODE POSITION CARTESIAN X ${sideX.toFixed(2)}`,
        `MODE POSITION CARTESIAN Y ${slot.yCenter.toFixed(2)}`,
        `MODE POSITION CARTESIAN Z ${slot.zCenter.toFixed(2)}`,
        "POSITION APPLY",
        "MODE WORKPLANE_EDIT TWIST Y",
        `MODE WORKPLANE_EDIT TWIST "${rotAngleY}"`,
        "WPETWIST ACCEPT",
        "MODE WORKPLANE_EDIT FINISH ACCEPT",
        `ACTIVATE WORKPLANE "${wpName}"`,
        `// Langloch #${idx + 1}: L=${slot.lengthMm} mm x B=${slot.widthMm} mm, Tiefe=${slot.depthMm} mm`,
        "// Block exakt auf Taschenöffnung begrenzen (ZMAX=-0.05 mm verhindert Umfahren auf Holzoberfläche!)",
        "FORM BLOCK",
        "EDIT BLOCKTYPE BOX",
        "EDIT BLOCK COORDINATE WORKPLANE",
        "EDIT BLOCK ALL UNLOCK",
        `EDIT BLOCK XMIN "-${halfW}"`,
        `EDIT BLOCK XMAX "${halfW}"`,
        `EDIT BLOCK YMIN "-${halfL}"`,
        `EDIT BLOCK YMAX "${halfL}"`,
        `EDIT BLOCK ZMIN "${minZSlot}"`,
        'EDIT BLOCK ZMAX "-0.05"',
        "BLOCK ACCEPT",
        'IMPORT TEMPLATE ENTITY TOOLPATH TMPLTSELECTORGUI "3D-Area-Clearance/Model-Area-Clearance.ptf"',
        `RENAME TOOLPATH ; "${tpName}"`,
        "EDIT TOOLAXIS TYPE VERTICAL",
        "EDIT PAR 'Strategy' 'offset_area_clear'",
        "EDIT PAR 'AreaClearance.Offset.Type' 'model'",
        `EDIT PAR 'Tolerance' "0.05"`,
        `EDIT PAR 'Thickness' "0.00"`,
        `EDIT PAR 'Stepover' "${slotStepover}"`,
        `EDIT ZHEIGHTS AUTOMATIC STEPDOWN "${slotStepdown}"`
      );
      appendSafeAreaAndFeeds(config.spindleRpm, Math.round(config.feedCutMmMin * 0.7));
      lines.push("EDIT TOOLPATH ; CALCULATE", "FORM ACCEPT SFAreaClearance", "");
    });

    lines.push(
      `ACTIVATE WORKPLANE "G54_${cleanName}"`,
      "// Gespeicherten Werkstück-Block (ohne Sauger) für Bohrungen & Simulation wiederherstellen",
      "FORM BLOCK",
      "EDIT BLOCKTYPE BOX",
      "EDIT BLOCK COORDINATE WORKPLANE",
      "EDIT BLOCK ALL UNLOCK",
      `$Cmd = 'EDIT BLOCK XMIN "' + $fullXmin + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK XMAX "' + $fullXmax + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK YMIN "' + $newYmin + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK YMAX "' + $newYmax + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK ZMIN "' + $fullZmin + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK ZMAX "' + $fullZmax + '"'`,
      "DOCOMMAND $Cmd",
      "BLOCK ACCEPT",
      ""
    );
  }

  const topPockets = calcSpecialFeatures?.topPockets ?? [];
  if (config.includeTopPockets !== false && topPockets.length > 0) {
    lines.push(
      "// 9c-2. Taschen von oben (innenliegende Ausfräsungen)",
      `ACTIVATE WORKPLANE "G54_${cleanName}"`,
      `ACTIVATE TOOL "${tools[2].name}"`
    );
    topPockets.forEach((pk, idx) => {
      const tpName = `03b_Tasche_Oben_${idx + 1}`;
      createdToolpaths.push(tpName);
      const minX = (pk.xCenter - pk.widthXMm / 2).toFixed(2);
      const maxX = (pk.xCenter + pk.widthXMm / 2).toFixed(2);
      const minY = (pk.yCenter - pk.lengthYMm / 2).toFixed(2);
      const maxY = (pk.yCenter + pk.lengthYMm / 2).toFixed(2);
      const zMinRel = config.workplaneAtPartTop
        ? (-pk.depthMm).toFixed(2)
        : pk.floorZ.toFixed(2);
      const zMaxRel = config.workplaneAtPartTop
        ? "-0.05"
        : (transformedBounds.maxZ - 0.05).toFixed(2);
      lines.push(
        `// Tasche #${idx + 1}: X=${pk.xCenter}, Y=${pk.yCenter}, ${pk.widthXMm}x${pk.lengthYMm} mm, Tiefe=${pk.depthMm} mm`,
        "FORM BLOCK",
        "EDIT BLOCKTYPE BOX",
        "EDIT BLOCK COORDINATE WORKPLANE",
        "EDIT BLOCK ALL UNLOCK",
        `EDIT BLOCK XMIN "${minX}"`,
        `EDIT BLOCK XMAX "${maxX}"`,
        `EDIT BLOCK YMIN "${minY}"`,
        `EDIT BLOCK YMAX "${maxY}"`,
        `EDIT BLOCK ZMIN "${zMinRel}"`,
        `EDIT BLOCK ZMAX "${zMaxRel}"`,
        "BLOCK ACCEPT",
        'IMPORT TEMPLATE ENTITY TOOLPATH TMPLTSELECTORGUI "3D-Area-Clearance/Model-Area-Clearance.ptf"',
        `RENAME TOOLPATH ; "${tpName}"`,
        "EDIT TOOLAXIS TYPE VERTICAL",
        "EDIT PAR 'Strategy' 'offset_area_clear'",
        `EDIT PAR 'Tolerance' "0.05"`,
        `EDIT PAR 'Thickness' "0.00"`,
        `EDIT PAR 'Stepover' "${Math.min(6.0, tools[2].diameterMm * 0.65).toFixed(1)}"`,
        `EDIT ZHEIGHTS AUTOMATIC STEPDOWN "${Math.max(5.0, config.stepdownMm).toFixed(2)}"`
      );
      appendSafeAreaAndFeeds(config.spindleRpm, Math.round(config.feedCutMmMin * 0.75));
      lines.push("EDIT TOOLPATH ; CALCULATE", "FORM ACCEPT SFAreaClearance", "");
    });
    lines.push(
      "FORM BLOCK",
      "EDIT BLOCKTYPE BOX",
      "EDIT BLOCK COORDINATE WORKPLANE",
      "EDIT BLOCK ALL UNLOCK",
      `$Cmd = 'EDIT BLOCK XMIN "' + $fullXmin + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK XMAX "' + $fullXmax + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK YMIN "' + $newYmin + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK YMAX "' + $newYmax + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK ZMIN "' + $fullZmin + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK ZMAX "' + $fullZmax + '"'`,
      "DOCOMMAND $Cmd",
      "BLOCK ACCEPT",
      ""
    );
  }

  const drillHoles = calcHoles.filter((h) => h.machiningMode !== "fraesen_helikal");
  const milledHoles = calcHoles.filter((h) => h.machiningMode === "fraesen_helikal");

  if (config.includeThroughHoles && drillHoles.length > 0) {
    const hasPodConflict = Object.keys(holeCollisions).length > 0;
    const drillTipCompMm =
      tools[3].powermillType === "DRILL" ? tools[3].diameterMm * 0.3 : 0;
    const drillDepth = (
      transformedBounds.sizeZ +
      config.drillBreakthroughMm +
      drillTipCompMm
    ).toFixed(2);
    const tpName = "04_Durchgangsloecher_Bohren";
    createdToolpaths.push(tpName);

    lines.push(
      "// 9d. Durchgangslöcher bis D14 von oben bohren (inkl. Sauger-Kollisionsprüfung & voller Durchbohr-Tiefe)",
      ...(hasPodConflict
        ? [
            "// ACHTUNG KOLLISION: Mindestens eine Bohrung liegt über einem Saugelement! Sauger vor Ausführung umsetzen!",
          ]
        : [
            "// Sauger-Prüfung OK: Alle Durchgangslöcher liegen außerhalb der Saugelemente.",
          ]),
      `ACTIVATE WORKPLANE "G54_${cleanName}"`,
      `ACTIVATE TOOL "${tools[3].name}"`,
      ...drillHoles.map((hole, idx) => {
        const conflictPods = holeCollisions[hole.id];
        const comment = conflictPods
          ? ` // WARNUNG: Kollision mit ${conflictPods.join(", ")}!`
          : " // Saugerfrei";
        return `// Bohrung ${idx + 1}: X=${hole.x} mm, Y=${hole.y} mm, D=${hole.diameterMm} mm, Tiefe=${drillDepth} mm (inkl. ${drillTipCompMm.toFixed(1)} mm Bohrerspitze)${comment}`;
      }),
      `CREATE FEATURESET "Durchgangsloecher_Oben"`,
      `ACTIVATE FEATURESET "Durchgangsloecher_Oben"`,
      "EDIT MODEL ALL DESELECT ALL",
      "FOREACH $pm IN $PartModels {",
      `    $Cmd = 'EDIT MODEL "' + $pm + '" SELECT ALL'`,
      "    DOCOMMAND $Cmd",
      "}",
      "EDIT FEATURECREATE TYPE HOLE",
      "EDIT FEATURECREATE CIRCULAR ON",
      "EDIT FEATURECREATE FILTER HOLES",
      "EDIT FEATURECREATE TOPDEFINE ABSOLUTE",
      "EDIT FEATURECREATE BOTTOMDEFINE ABSOLUTE",
      "EDIT FEATURECREATE CREATEHOLES",
      "FORM CANCEL CREATEHOLE",
      "EDIT MODEL ALL DESELECT ALL",
      'IMPORT TEMPLATE ENTITY TOOLPATH TMPLTSELECTORGUI "Drilling/Drilling.ptf"',
      `RENAME TOOLPATH ; "${tpName}"`,
      "EDIT DRILL TYPE DEEP_DRILL",
      'EDIT DRILL TOP "BLOCK"',
      "EDIT DRILL DEPTH USER",
      `EDIT DRILL DEPTH "${drillDepth}"`,
      'EDIT DRILL PECK_DEPTH "8.0"'
    );
    appendSafeAreaAndFeeds(6000, 1800);
    lines.push("EDIT TOOLPATH ; CALCULATE", "FORM ACCEPT SFDrilling", "");
  }

  if (config.includeThroughHoles && milledHoles.length > 0) {
    lines.push(
      "// 9e. Größere Bohrungen (>D14) & Sacklöcher zirkular/helikal fräsen (sauberer Grund statt Spiralbohrer)",
      `ACTIVATE WORKPLANE "G54_${cleanName}"`,
      `ACTIVATE TOOL "${tools[2].name}"`
    );
    milledHoles.forEach((hole, idx) => {
      const tpName = `04b_Bohrung_Fraesen_D${Math.round(hole.diameterMm)}_${idx + 1}`;
      createdToolpaths.push(tpName);
      const r = hole.diameterMm / 2;
      const holeDepth = hole.depthMm ?? transformedBounds.sizeZ + config.drillBreakthroughMm;
      const zMinRel = config.workplaneAtPartTop
        ? (-holeDepth).toFixed(2)
        : (transformedBounds.maxZ - holeDepth).toFixed(2);
      const zMaxRel = config.workplaneAtPartTop
        ? "-0.05"
        : (transformedBounds.maxZ - 0.05).toFixed(2);
      lines.push(
        `// Bohrung/Sackloch #${idx + 1}: D=${hole.diameterMm} mm, Tiefe=${holeDepth.toFixed(1)} mm (${hole.isThrough === false ? "Sackloch" : "Großbohrung"})`,
        "FORM BLOCK",
        "EDIT BLOCKTYPE BOX",
        "EDIT BLOCK COORDINATE WORKPLANE",
        "EDIT BLOCK ALL UNLOCK",
        `EDIT BLOCK XMIN "${(hole.x - r).toFixed(2)}"`,
        `EDIT BLOCK XMAX "${(hole.x + r).toFixed(2)}"`,
        `EDIT BLOCK YMIN "${(hole.y - r).toFixed(2)}"`,
        `EDIT BLOCK YMAX "${(hole.y + r).toFixed(2)}"`,
        `EDIT BLOCK ZMIN "${zMinRel}"`,
        `EDIT BLOCK ZMAX "${zMaxRel}"`,
        "BLOCK ACCEPT",
        'IMPORT TEMPLATE ENTITY TOOLPATH TMPLTSELECTORGUI "3D-Area-Clearance/Model-Area-Clearance.ptf"',
        `RENAME TOOLPATH ; "${tpName}"`,
        "EDIT TOOLAXIS TYPE VERTICAL",
        "EDIT PAR 'Strategy' 'offset_area_clear'",
        `EDIT PAR 'Tolerance' "0.03"`,
        `EDIT PAR 'Thickness' "0.00"`,
        `EDIT PAR 'Stepover' "${Math.min(5.0, tools[2].diameterMm * 0.55).toFixed(1)}"`,
        `EDIT ZHEIGHTS AUTOMATIC STEPDOWN "${Math.max(4.0, config.stepdownMm).toFixed(2)}"`
      );
      appendSafeAreaAndFeeds(config.spindleRpm, Math.round(config.feedCutMmMin * 0.65));
      lines.push("EDIT TOOLPATH ; CALCULATE", "FORM ACCEPT SFAreaClearance", "");
    });
    lines.push(
      "FORM BLOCK",
      "EDIT BLOCKTYPE BOX",
      "EDIT BLOCK COORDINATE WORKPLANE",
      "EDIT BLOCK ALL UNLOCK",
      `$Cmd = 'EDIT BLOCK XMIN "' + $fullXmin + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK XMAX "' + $fullXmax + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK YMIN "' + $newYmin + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK YMAX "' + $newYmax + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK ZMIN "' + $fullZmin + '"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT BLOCK ZMAX "' + $fullZmax + '"'`,
      "DOCOMMAND $Cmd",
      "BLOCK ACCEPT",
      ""
    );
  }

  const dovetails = calcSpecialFeatures?.dovetails ?? [];
  const dovetailTool = tools.find(
    (t) => t.roleKey === "dovetail" || t.powermillType === "TAPERED"
  );
  if (config.includeDovetails !== false && dovetails.length > 0 && dovetailTool) {
    lines.push(
      "// 9f. Schwalbenschwanz-Bearbeitung (Nut vorschruppen + Hinterschnitt mit Schwalbenschwanzfräser)",
      `ACTIVATE WORKPLANE "G54_${cleanName}"`,
      `ACTIVATE TOOL "${dovetailTool.name}"`
    );
    dovetails.forEach((dt, idx) => {
      const patName = `Muster_Schwalbenschwanz_${idx + 1}`;
      const tpName = `05_Schwalbenschwanz_${idx + 1}`;
      createdToolpaths.push(tpName);
      const zCut = config.workplaneAtPartTop
        ? (-dt.depthMm).toFixed(2)
        : (dt.zTop - dt.depthMm).toFixed(2);
      const x1 =
        dt.orientation === "laengs (Y)"
          ? dt.xCenter
          : dt.xCenter - dt.lengthMm / 2 - 15;
      const y1 =
        dt.orientation === "laengs (Y)"
          ? dt.yCenter - dt.lengthMm / 2 - 15
          : dt.yCenter;
      const x2 =
        dt.orientation === "laengs (Y)"
          ? dt.xCenter
          : dt.xCenter + dt.lengthMm / 2 + 15;
      const y2 =
        dt.orientation === "laengs (Y)"
          ? dt.yCenter + dt.lengthMm / 2 + 15
          : dt.yCenter;
      lines.push(
        `// Schwalbenschwanz #${idx + 1}: ${dt.orientation}, Winkel=${dt.angleDeg}°, B=${dt.widthMm} mm, L=${dt.lengthMm} mm, T=${dt.depthMm} mm`,
        `CREATE PATTERN "${patName}"`,
        `ACTIVATE PATTERN "${patName}"`,
        "EDIT PATTERN ; CURVEEDITOR START",
        "CURVEEDITOR MODE LINE_MULTI",
        `MODE COORDINPUT COORDINATES ${x1.toFixed(3)} ${y1.toFixed(3)} ${zCut}`,
        `MODE COORDINPUT COORDINATES ${x2.toFixed(3)} ${y2.toFixed(3)} ${zCut}`,
        "CURVEEDITOR MODE DEFAULT",
        "CURVEEDITOR FINISH ACCEPT",
        'IMPORT TEMPLATE ENTITY TOOLPATH TMPLTSELECTORGUI "Finishing/Pattern-Finishing.ptf"',
        `RENAME TOOLPATH ; "${tpName}"`,
        `EDIT PAR 'Pattern' "${patName}"`,
        "EDIT TOOLAXIS TYPE VERTICAL",
        `EDIT PAR 'Tolerance' "0.02"`,
        `EDIT PAR 'Thickness' "0.00"`
      );
      appendSafeAreaAndFeeds(14000, 3200);
      lines.push("EDIT TOOLPATH ; CALCULATE", "FORM ACCEPT SFPatternFinishing", "");
    });
  }

  const sawCuts = calcSpecialFeatures?.sawCuts ?? [];
  const sawTool = tools.find(
    (t) => t.roleKey === "saw" || t.powermillType === "DISC"
  );
  if (config.includeSawCuts !== false && sawCuts.length > 0 && sawTool) {
    lines.push(
      "// 9g. Kreissäge-Auftrennen (Plattentrennung / schmale Nuten mit Sägeblatt DISC)",
      `ACTIVATE WORKPLANE "G54_${cleanName}"`,
      `ACTIVATE TOOL "${sawTool.name}"`
    );
    sawCuts.forEach((sc, idx) => {
      const patName = `Muster_Kreissaege_${idx + 1}`;
      const tpName = `06_Kreissaege_Schnitt_${idx + 1}`;
      createdToolpaths.push(tpName);
      const zSaw = config.workplaneAtPartTop
        ? (-(sc.depthMm + 1.0)).toFixed(2)
        : (transformedBounds.maxZ - sc.depthMm - 1.0).toFixed(2);
      lines.push(
        `// Sägeschnitt #${idx + 1}: Achse=${sc.axis}, L=${sc.lengthMm} mm, B=${sc.kerfWidthMm} mm (${sc.reason})`,
        `CREATE PATTERN "${patName}"`,
        `ACTIVATE PATTERN "${patName}"`,
        "EDIT PATTERN ; CURVEEDITOR START",
        "CURVEEDITOR MODE LINE_MULTI",
        `MODE COORDINPUT COORDINATES ${sc.xStart.toFixed(3)} ${sc.yStart.toFixed(3)} ${zSaw}`,
        `MODE COORDINPUT COORDINATES ${sc.xEnd.toFixed(3)} ${sc.yEnd.toFixed(3)} ${zSaw}`,
        "CURVEEDITOR MODE DEFAULT",
        "CURVEEDITOR FINISH ACCEPT",
        'IMPORT TEMPLATE ENTITY TOOLPATH TMPLTSELECTORGUI "Finishing/Pattern-Finishing.ptf"',
        `RENAME TOOLPATH ; "${tpName}"`,
        `EDIT PAR 'Pattern' "${patName}"`,
        "EDIT TOOLAXIS TYPE VERTICAL",
        `EDIT PAR 'Tolerance' "0.05"`,
        `EDIT PAR 'Thickness' "0.00"`
      );
      appendSafeAreaAndFeeds(4500, 3800);
      lines.push("EDIT TOOLPATH ; CALCULATE", "FORM ACCEPT SFPatternFinishing", "");
    });
  }

  const curvedBlock = calcSpecialFeatures?.curvedBlock;
  const rollerTool = tools.find(
    (t) => t.roleKey === "roller" || t.name.startsWith("Walzenfraeser")
  );
  if (config.includeCurvedBlockRoller !== false && curvedBlock?.isDetected && rollerTool) {
    const tpName = "07_Walzenfraeser_Hobelkopf_Bogen";
    createdToolpaths.push(tpName);
    lines.push(
      `// 9h. ${curvedBlock.recommendedSideLayNote}`,
      `ACTIVATE WORKPLANE "G54_${cleanName}"`,
      `ACTIVATE TOOL "${rollerTool.name}"`,
      'IMPORT TEMPLATE ENTITY TOOLPATH TMPLTSELECTORGUI "Finishing/Constant-Z-Finishing.ptf"',
      `RENAME TOOLPATH ; "${tpName}"`,
      "EDIT TOOLAXIS TYPE VERTICAL",
      `EDIT PAR 'Tolerance' "0.03"`,
      `EDIT PAR 'Thickness' "0.00"`,
      `EDIT ZHEIGHTS AUTOMATIC STEPDOWN "8.00"`
    );
    appendSafeAreaAndFeeds(12000, 4800);
    lines.push("EDIT TOOLPATH ; CALCULATE", "FORM ACCEPT SFConstZFinishing", "");
  }

  if (singleMirrorAxis && createdToolpaths.length > 0) {
    const axisDesc =
      singleMirrorAxis === "YZ"
        ? "YZ-Ebene (X -> -X, Links <-> Rechts)"
        : "XZ-Ebene (Y -> -Y, Vorne <-> Hinten)";
    lines.push(
      `// 9z. Alle berechneten Werkzeugwege an G54 spiegeln (${axisDesc}, Gleichlauf beibehalten)`,
      "// Berechnung erfolgte zuvor exakt am originalen STEP-Bauteil (kein Luftfräsen).",
      "DIALOGS ERROR OFF",
      "FOREACH $tp IN folder('Toolpath') {",
      `    $Cmd = 'ACTIVATE TOOLPATH "' + $tp.Name + '"'`,
      "    DOCOMMAND $Cmd",
      `    ACTIVATE WORKPLANE "G54_${cleanName}"`,
      "    MODE TOOLPATH_TRANSFORM START ;",
      "    MODE TRANSFORM ORIGIN ACTIVE_WORKPLANE",
      "    MODE TRANSFORM TYPE MIRROR",
      "    MODE TRANSFORM COPY NO",
      "    MODE TOOLPATH_TRANSFORM REVERSE_DIRECTION YES",
      `    MODE TRANSFORM MIRROR ${singleMirrorAxis}`,
      "    MODE TOOLPATH_TRANSFORM FINISH ACCEPT",
      "}",
      "DIALOGS ERROR ON",
      ""
    );
  }

  lines.push(
    "// 10. WICHTIG für CNC Uniontech (Syntec F01-610MA-E-5-SEP): Maschinenmodell vor NC-Ausgabe deaktivieren!",
    "// Grund: MTD (5-ACHH-MTD-250123.mtd) ist nicht synchron mit 5-AC-RTCP.pmoptz.",
    "DEACTIVATE MACHINETOOL",
    "DEACTIVATE WORKPLANE",
    "",
    "// 11. Grafik freigeben & PowerMill-Projekt vor NC-Ausgabe sicher speichern",
    "GRAPHICS UNLOCK",
    "DIALOGS MESSAGE OFF",
    "DIALOGS ERROR ON",
    "ROTATE TRANSFORM ISO1",
    `PROJECT SAVE AS "${config.windowsProjectSavePath}"`,
    ""
  );

  if (config.createNcProgram && createdToolpaths.length > 0) {
    const ncName = `NC_${cleanName.slice(0, 28)}`;
    lines.push(
      "// 12. NC-Programm mit RTCP-Postprozessor (5-AC-RTCP.pmoptz) anlegen & alle Werkzeugwege einfügen",
      "// WICHTIG: DIALOGS ERROR OFF vor dem NC-Dialog setzen und Formular sauber per NCTOOLPATH ACCEPT schließen!",
      "DIALOGS ERROR OFF",
      `STRING $NcTarget = "${ncName}"`,
      "IF entity_exists('ncprogram', $NcTarget) {",
      "    $NcTarget = new_entity_name('ncprogram', $NcTarget)",
      "}",
      "$Cmd = 'CREATE NCPROGRAM \"' + $NcTarget + '\"'",
      "DOCOMMAND $Cmd",
      "IF NOT entity_exists('ncprogram', $NcTarget) {",
      "    CREATE NCPROGRAM ;",
      "    $Cmd = 'RENAME NCPROGRAM ; \"' + $NcTarget + '\"'",
      "    DOCOMMAND $Cmd",
      "}",
      "NCTOOLPATH ACCEPT",
      "$Cmd = 'ACTIVATE NCPROGRAM \"' + $NcTarget + '\"'",
      "DOCOMMAND $Cmd",
      "// Alle berechneten Werkzeugwege anhängen",
      "FOREACH $tp IN folder('Toolpath') {",
      "    $Cmd = 'EDIT NCPROGRAM \"' + $NcTarget + '\" APPEND TOOLPATH \"' + $tp.Name + '\"'",
      "    DOCOMMAND $Cmd",
      "}",
      "IF size(components(entity('ncprogram', $NcTarget))) == 0 {",
      "    FOREACH $tp IN folder('Toolpath') {",
      "        $Cmd = 'EDIT NCPROGRAM ; APPEND TOOLPATH \"' + $tp.Name + '\"'",
      "        DOCOMMAND $Cmd",
      "    }",
      "}",
      "IF size(components(entity('ncprogram', $NcTarget))) == 0 {",
      "    EDIT NCPROGRAM ; APPEND TOOLPATH ALL",
      "}",
      `// NC-Ausgabepfad (ASCII-bereinigt), Ausgabe-Arbeitsebene (SET WORKPLANE) & Postprozessor setzen`,
      `$Cmd = 'EDIT NCPROGRAM "' + $NcTarget + '" FILENAME "${safeNcOutputPath}"'`,
      "DOCOMMAND $Cmd",
      `$Cmd = 'EDIT NCPROGRAM "' + $NcTarget + '" SET WORKPLANE "G54_${cleanName}"'`,
      "DOCOMMAND $Cmd",
      `STRING $PostPath = "${config.postProcessorPath.trim()}"`,
      "IF file_exists($PostPath) {",
      "    $Cmd = 'EDIT NCPROGRAM \"' + $NcTarget + '\" TAPEOPTIONS FILEOPEN \"' + $PostPath + '\"'",
      "    DOCOMMAND $Cmd",
      "}",
      "NCTOOLPATH APPLY",
      "NCTOOLPATH ACCEPT",
      "DEACTIVATE NCPROGRAM",
      "PROJECT SAVE",
      "DIALOGS MESSAGE ON",
      "DIALOGS ERROR ON",
      ""
    );
  } else {
    lines.push(
      "DIALOGS MESSAGE ON",
      "DIALOGS ERROR ON"
    );
  }

  const mirrorInfoTag = bothMirror
    ? " [Gespiegelt: X+Y / 180°]"
    : singleMirrorAxis === "YZ"
    ? " [Gespiegelt: X]"
    : singleMirrorAxis === "XZ"
    ? " [Gespiegelt: Y]"
    : "";

  lines.push(
    `MESSAGE INFO "Setup für ${cleanName}${mirrorInfoTag} abgeschlossen: ${createdToolpaths.length} Werkzeugweg(e) inkl. Werkzeugnummern (T1..T${tools.length}) und NC-Programm erstellt."`
  );

  return lines.join("\n");
}
