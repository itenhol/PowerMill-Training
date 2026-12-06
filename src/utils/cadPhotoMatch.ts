import * as THREE from "three";
import {
  CadComponentAxes,
  CadVec3,
  IDENTITY_COMPONENT_AXES,
  normalizeComponentAxes,
  rotateComponentAxes,
} from "./cadModel";

export type PhotoRefAxisMode = "horiz_auto" | "vertical_z" | "screen_aligned";

export interface PhotoNormPoint {
  u: number; // 0..1 across natural image width (left -> right)
  v: number; // 0..1 across natural image height (top -> bottom)
}

export interface PhotoContainLayout {
  containerW: number;
  containerH: number;
  naturalW: number;
  naturalH: number;
  drawnW: number;
  drawnH: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Computes the exact CSS `object-fit: contain` rectangle of an image inside a viewport container.
 */
export function computePhotoContainLayout(
  containerW: number,
  containerH: number,
  naturalW: number,
  naturalH: number
): PhotoContainLayout {
  const cw = Math.max(1, containerW);
  const ch = Math.max(1, containerH);
  const nw = Math.max(1, naturalW);
  const nh = Math.max(1, naturalH);
  const scale = Math.min(cw / nw, ch / nh);
  const drawnW = nw * scale;
  const drawnH = nh * scale;
  return {
    containerW: cw,
    containerH: ch,
    naturalW: nw,
    naturalH: nh,
    drawnW,
    drawnH,
    offsetX: (cw - drawnW) * 0.5,
    offsetY: (ch - drawnH) * 0.5,
  };
}

export function clientLocalToPhotoNorm(
  localX: number,
  localY: number,
  layout: PhotoContainLayout
): PhotoNormPoint {
  const u = Math.max(0, Math.min(1, (localX - layout.offsetX) / layout.drawnW));
  const v = Math.max(0, Math.min(1, (localY - layout.offsetY) / layout.drawnH));
  return { u, v };
}

export function photoNormToViewportPx(
  pt: PhotoNormPoint,
  layout: PhotoContainLayout
): { x: number; y: number } {
  return {
    x: layout.offsetX + pt.u * layout.drawnW,
    y: layout.offsetY + pt.v * layout.drawnH,
  };
}

export interface CalibratedPhotoPlacementInput {
  containerW: number;
  containerH: number;
  naturalW: number;
  naturalH: number;
  p1: PhotoNormPoint;
  p2: PhotoNormPoint;
  refLengthMm: number;
  axisMode: PhotoRefAxisMode;
  fovDeg: number;
  camYawDeg: number;
  camPitchDeg: number;
  camRollDeg?: number;
  cameraTarget: CadVec3;
  cameraDistanceFallback?: number;
}

export interface CalibratedPhotoPlacementResult {
  cameraPosition: CadVec3;
  cameraTarget: CadVec3;
  cameraUp: CadVec3;
  fovDeg: number;
  worldMid: CadVec3;
  worldDir: CadVec3;
  alignedAxes: CadComponentAxes;
  depthAlongViewMm: number;
  pixelLength: number;
}

/**
 * Builds a Z-up Three.js PerspectiveCamera from yaw, pitch (elevation above XY plane in degrees),
 * roll, and FOV looking at `target` from distance `camDist`.
 */
export function buildCalibratedCamera(params: {
  fovDeg: number;
  aspect: number;
  camYawDeg: number;
  camPitchDeg: number;
  camRollDeg?: number;
  target: CadVec3;
  camDist: number;
}): { camera: THREE.PerspectiveCamera; upVec: CadVec3; forward: THREE.Vector3 } {
  const fov = Math.max(12, Math.min(95, params.fovDeg));
  const pitchRad = THREE.MathUtils.degToRad(Math.max(-85, Math.min(85, params.camPitchDeg)));
  const yawRad = THREE.MathUtils.degToRad(params.camYawDeg);
  const rollRad = THREE.MathUtils.degToRad(params.camRollDeg ?? 0);

  // Offset direction from target to camera: yaw=0 -> camera on -Y looking +Y (standard Front-Iso)
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const toCamDir = new THREE.Vector3(
    Math.sin(yawRad) * cosP,
    -Math.cos(yawRad) * cosP,
    sinP
  ).normalize();

  const cam = new THREE.PerspectiveCamera(fov, Math.max(0.1, params.aspect), 5, 40000);
  const worldZ = new THREE.Vector3(0, 0, 1);
  const forward = toCamDir.clone().negate().normalize();
  const right0 = new THREE.Vector3().crossVectors(forward, worldZ);
  if (right0.lengthSq() < 1e-6) {
    right0.set(1, 0, 0);
  } else {
    right0.normalize();
  }
  const up0 = new THREE.Vector3().crossVectors(right0, forward).normalize();
  if (Math.abs(rollRad) > 1e-6) {
    up0.applyAxisAngle(forward, rollRad).normalize();
  }

  cam.up.copy(up0);
  cam.position.set(
    params.target.x + toCamDir.x * params.camDist,
    params.target.y + toCamDir.y * params.camDist,
    params.target.z + toCamDir.z * params.camDist
  );
  cam.lookAt(params.target.x, params.target.y, params.target.z);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  return {
    camera: cam,
    upVec: { x: up0.x, y: up0.y, z: up0.z },
    forward,
  };
}

/**
 * Computes exact 3D placement and orientation (`worldMid`, `alignedAxes`) for a part
 * so that a real-world segment of `refLengthMm` centered at `worldMid` projects through the
 * perspective camera onto the exact pixel span `p1 -> p2` drawn on the background photo.
 */
export function computePhotoCalibratedPlacement(
  input: CalibratedPhotoPlacementInput
): CalibratedPhotoPlacementResult {
  const layout = computePhotoContainLayout(
    input.containerW,
    input.containerH,
    input.naturalW,
    input.naturalH
  );
  const px1 = photoNormToViewportPx(input.p1, layout);
  const px2 = photoNormToViewportPx(input.p2, layout);

  const dxPx = px2.x - px1.x;
  const dyPx = px2.y - px1.y;
  const pixelLength = Math.max(6, Math.hypot(dxPx, dyPx));

  const midPxX = (px1.x + px2.x) * 0.5;
  const midPxY = (px1.y + px2.y) * 0.5;
  const ndcMidX = (midPxX / layout.containerW) * 2 - 1;
  const ndcMidY = -((midPxY / layout.containerH) * 2 - 1);

  const camDist = Math.max(200, input.cameraDistanceFallback ?? 1800);
  const { camera, upVec, forward } = buildCalibratedCamera({
    fovDeg: input.fovDeg,
    aspect: layout.containerW / layout.containerH,
    camYawDeg: input.camYawDeg,
    camPitchDeg: input.camPitchDeg,
    camRollDeg: input.camRollDeg,
    target: input.cameraTarget,
    camDist,
  });

  // World ray through the midpoint of the measured photo line
  const rayTarget = new THREE.Vector3(ndcMidX, ndcMidY, 0.5).unproject(camera);
  const rayDir = rayTarget.sub(camera.position).normalize();
  const cosViewRay = Math.max(0.2, rayDir.dot(forward));

  // Camera screen basis in world space
  const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
  const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

  // Desired screen unit direction in viewport (Y up in screen-NDC space)
  const scrDirX = dxPx / pixelLength;
  const scrDirY = -dyPx / pixelLength;

  // Determine 3D world unit vector D_world for the measured photo line
  let worldDirVec = new THREE.Vector3(1, 0, 0);
  const nominalDepth =
    ((Math.max(10, input.refLengthMm) * layout.containerH) /
      (2 * pixelLength * Math.tan(THREE.MathUtils.degToRad(input.fovDeg) * 0.5)));
  const nominalWorldMid = camera.position
    .clone()
    .addScaledVector(rayDir, nominalDepth / cosViewRay);

  const projectPx = (pt: THREE.Vector3): { x: number; y: number } => {
    const p = pt.clone().project(camera);
    return {
      x: (p.x + 1) * 0.5 * layout.containerW,
      y: (1 - p.y) * 0.5 * layout.containerH,
    };
  };

  if (input.axisMode === "vertical_z") {
    worldDirVec.set(0, 0, scrDirY >= 0 ? 1 : -1);
  } else if (input.axisMode === "screen_aligned") {
    worldDirVec
      .copy(camRight)
      .multiplyScalar(scrDirX)
      .addScaledVector(camUp, scrDirY)
      .normalize();
  } else {
    // "horiz_auto": find horizontal unit vector H(phi) in XY whose screen projection at nominalWorldMid aligns with (dxPx, dyPx)
    let bestPhi = 0;
    let bestDot = -Infinity;
    const step = 360;
    for (let i = 0; i < step; i++) {
      const phi = (i / step) * Math.PI * 2;
      const hx = Math.cos(phi);
      const hy = Math.sin(phi);
      const pA = projectPx(
        nominalWorldMid.clone().add(new THREE.Vector3(-hx * 50, -hy * 50, 0))
      );
      const pB = projectPx(
        nominalWorldMid.clone().add(new THREE.Vector3(hx * 50, hy * 50, 0))
      );
      const sx = pB.x - pA.x;
      const sy = pB.y - pA.y;
      const sl = Math.hypot(sx, sy);
      if (sl < 1e-4) continue;
      // Match screen pixel direction (dxPx/L, dyPx/L)
      const d = (sx / sl) * (dxPx / pixelLength) + (sy / sl) * (dyPx / pixelLength);
      if (d > bestDot) {
        bestDot = d;
        bestPhi = phi;
      }
    }
    // Fine search +/- 1.2 deg
    for (let j = -24; j <= 24; j++) {
      const phi = bestPhi + (j / 24) * THREE.MathUtils.degToRad(1.2);
      const hx = Math.cos(phi);
      const hy = Math.sin(phi);
      const pA = projectPx(
        nominalWorldMid.clone().add(new THREE.Vector3(-hx * 50, -hy * 50, 0))
      );
      const pB = projectPx(
        nominalWorldMid.clone().add(new THREE.Vector3(hx * 50, hy * 50, 0))
      );
      const sx = pB.x - pA.x;
      const sy = pB.y - pA.y;
      const sl = Math.hypot(sx, sy);
      if (sl < 1e-4) continue;
      const d = (sx / sl) * (dxPx / pixelLength) + (sy / sl) * (dyPx / pixelLength);
      if (d > bestDot) {
        bestDot = d;
        bestPhi = phi;
      }
    }
    worldDirVec.set(Math.cos(bestPhi), Math.sin(bestPhi), 0).normalize();
  }

  // Exact binary search on view-depth z_c so that |proj(worldMid + L/2*D) - proj(worldMid - L/2*D)| == pixelLength!
  const refLen = Math.max(5, input.refLengthMm);
  const measureAtDepth = (zDepth: number): number => {
    const mid = camera.position.clone().addScaledVector(rayDir, zDepth / cosViewRay);
    const a = projectPx(mid.clone().addScaledVector(worldDirVec, -refLen * 0.5));
    const b = projectPx(mid.clone().addScaledVector(worldDirVec, refLen * 0.5));
    return Math.hypot(b.x - a.x, b.y - a.y);
  };

  let lo = Math.max(40, refLen * 0.25);
  let hi = Math.max(8000, refLen * 25);
  // Ensure bracket covers pixelLength
  for (let k = 0; k < 10 && measureAtDepth(lo) < pixelLength; k++) {
    lo *= 0.5;
  }
  for (let k = 0; k < 10 && measureAtDepth(hi) > pixelLength; k++) {
    hi *= 2;
  }
  for (let iter = 0; iter < 36; iter++) {
    const midZ = 0.5 * (lo + hi);
    const projPxLen = measureAtDepth(midZ);
    if (projPxLen > pixelLength) {
      lo = midZ; // too close -> move farther
    } else {
      hi = midZ; // too far -> move closer
    }
  }
  const exactDepth = 0.5 * (lo + hi);
  const finalMid = camera.position.clone().addScaledVector(rayDir, exactDepth / cosViewRay);

  // Construct clean orthonormal component axes whose local +X axis aligns with worldDirVec
  let alignedAxes: CadComponentAxes;
  if (input.axisMode === "horiz_auto") {
    const xAx: CadVec3 = { x: worldDirVec.x, y: worldDirVec.y, z: 0 };
    const zAx: CadVec3 = { x: 0, y: 0, z: 1 };
    const yAx: CadVec3 = {
      x: zAx.y * xAx.z - zAx.z * xAx.y,
      y: zAx.z * xAx.x - zAx.x * xAx.z,
      z: zAx.x * xAx.y - zAx.y * xAx.x,
    };
    alignedAxes = normalizeComponentAxes({ xAxis: xAx, yAxis: yAx, zAxis: zAx });
  } else if (input.axisMode === "vertical_z") {
    // Rotate existing identity axes by +90° around Y so local X points up along Z
    alignedAxes = rotateComponentAxes(
      IDENTITY_COMPONENT_AXES,
      { x: 0, y: 1, z: 0 },
      -Math.PI / 2
    );
  } else {
    const xAx: CadVec3 = { x: worldDirVec.x, y: worldDirVec.y, z: worldDirVec.z };
    const viewDir: CadVec3 = { x: -forward.x, y: -forward.y, z: -forward.z };
    const zCrossY = new THREE.Vector3()
      .crossVectors(
        new THREE.Vector3(viewDir.x, viewDir.y, viewDir.z),
        worldDirVec
      )
      .normalize();
    const yAx: CadVec3 =
      zCrossY.lengthSq() > 0.1
        ? { x: zCrossY.x, y: zCrossY.y, z: zCrossY.z }
        : { x: 0, y: 1, z: 0 };
    alignedAxes = normalizeComponentAxes({
      xAxis: xAx,
      yAxis: yAx,
      zAxis: {
        x: xAx.y * yAx.z - xAx.z * yAx.y,
        y: xAx.z * yAx.x - xAx.x * yAx.z,
        z: xAx.x * yAx.y - xAx.y * yAx.x,
      },
    });
  }

  return {
    cameraPosition: {
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
    },
    cameraTarget: { ...input.cameraTarget },
    cameraUp: upVec,
    fovDeg: input.fovDeg,
    worldMid: { x: finalMid.x, y: finalMid.y, z: finalMid.z },
    worldDir: { x: worldDirVec.x, y: worldDirVec.y, z: worldDirVec.z },
    alignedAxes,
    depthAlongViewMm: exactDepth,
    pixelLength,
  };
}

/**
 * Converts a normalized horizon Y coordinate (`0` = top of photo, `1` = bottom of photo)
 * inside a `PhotoContainLayout` into the exact camera downward elevation angle `camPitchDeg`.
 */
export function horizonNormToPitchDeg(
  horizonYNorm: number,
  fovDeg: number,
  layout: PhotoContainLayout
): number {
  const vpY = layout.offsetY + horizonYNorm * layout.drawnH;
  const ndcY = 1 - (2 * vpY) / Math.max(1, layout.containerH);
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(Math.max(12, Math.min(95, fovDeg))) * 0.5);
  const pitchRad = Math.atan(ndcY * tanHalf);
  return THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(pitchRad), -60, 82);
}

/**
 * Inverse of `horizonNormToPitchDeg`: returns where `dir.z === 0` projects on the photo (0..1).
 */
export function pitchDegToHorizonNorm(
  pitchDeg: number,
  fovDeg: number,
  layout: PhotoContainLayout
): number {
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(Math.max(12, Math.min(95, fovDeg))) * 0.5);
  const ndcY = Math.tan(THREE.MathUtils.degToRad(pitchDeg)) / Math.max(1e-4, tanHalf);
  const vpY = (1 - ndcY) * 0.5 * layout.containerH;
  return (vpY - layout.offsetY) / Math.max(1, layout.drawnH);
}

export type GroundCalAxisMode = "ground_plane" | "vertical_z";

export interface GroundPlaneCalibrationInput {
  containerW: number;
  containerH: number;
  naturalW: number;
  naturalH: number;
  p1: PhotoNormPoint;
  p2: PhotoNormPoint;
  refLengthMm: number;
  calAxisMode: GroundCalAxisMode;
  fovDeg: number;
  camYawDeg: number;
  camPitchDeg: number;
  camRollDeg?: number;
  alignOriginToP1?: boolean;
}

export interface GroundPlaneCalibrationResult {
  cameraPosition: CadVec3;
  cameraTarget: CadVec3;
  cameraUp: CadVec3;
  fovDeg: number;
  worldP1: CadVec3;
  worldP2: CadVec3;
  usedMode: GroundCalAxisMode;
  scaleNote: string;
}

function rotateVecZ(v: THREE.Vector3, angleRad: number): THREE.Vector3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return new THREE.Vector3(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
}

/**
 * Calibrates the 3D WebGL camera directly against the detected photo ground plane (`Z = 0`)
 * using the user's drawn reference segment `p1 -> p2` and its real-world length `refLengthMm`.
 * Every subsequent CAD entity drawn in millimeters will scale and orient 1:1 with the photo!
 */
export function computeGroundPlaneCalibratedCamera(
  input: GroundPlaneCalibrationInput
): GroundPlaneCalibrationResult {
  const layout = computePhotoContainLayout(
    input.containerW,
    input.containerH,
    input.naturalW,
    input.naturalH
  );
  const px1 = photoNormToViewportPx(input.p1, layout);
  const px2 = photoNormToViewportPx(input.p2, layout);
  const refLen = Math.max(5, input.refLengthMm);

  const ndcFromPx = (px: { x: number; y: number }) => ({
    x: (px.x / Math.max(1, layout.containerW)) * 2 - 1,
    y: 1 - (px.y / Math.max(1, layout.containerH)) * 2,
  });
  const ndc1 = ndcFromPx(px1);
  const ndc2 = ndcFromPx(px2);

  const baseDist = 3000;
  const pitchClamped =
    Math.abs(input.camPitchDeg) < 3 ? (input.camPitchDeg >= 0 ? 4 : -4) : input.camPitchDeg;
  const { camera, upVec } = buildCalibratedCamera({
    fovDeg: input.fovDeg,
    aspect: layout.containerW / Math.max(1, layout.containerH),
    camYawDeg: input.camYawDeg,
    camPitchDeg: pitchClamped,
    camRollDeg: input.camRollDeg ?? 0,
    target: { x: 0, y: 0, z: 0 },
    camDist: baseDist,
  });

  const rayDirForNdc = (nx: number, ny: number): THREE.Vector3 => {
    const pt = new THREE.Vector3(nx, ny, 0.5).unproject(camera);
    return pt.sub(camera.position).normalize();
  };

  const r1 = rayDirForNdc(ndc1.x, ndc1.y);
  const r2 = rayDirForNdc(ndc2.x, ndc2.y);

  const intersectGround = (ray: THREE.Vector3): THREE.Vector3 | null => {
    if (camera.position.z > 0 && ray.z >= -0.025) return null;
    if (camera.position.z < 0 && ray.z <= 0.025) return null;
    const t = -camera.position.z / ray.z;
    if (!Number.isFinite(t) || t <= 10) return null;
    return camera.position.clone().addScaledVector(ray, t);
  };

  const g1 = intersectGround(r1);
  const g2 = intersectGround(r2);

  if (input.calAxisMode === "ground_plane" && g1 && g2 && g1.distanceTo(g2) > 1e-3) {
    const rawSpan = g1.distanceTo(g2);
    const scale = refLen / rawSpan;
    const g1Scaled = g1.clone().multiplyScalar(scale);
    const g2Scaled = g2.clone().multiplyScalar(scale);
    const camScaled = camera.position.clone().multiplyScalar(scale);
    const upVec3 = new THREE.Vector3(upVec.x, upVec.y, upVec.z).normalize();

    if (input.alignOriginToP1 !== false) {
      const segAngle = Math.atan2(g2Scaled.y - g1Scaled.y, g2Scaled.x - g1Scaled.x);
      const camShifted = rotateVecZ(camScaled.clone().sub(g1Scaled), -segAngle);
      const targetShifted = rotateVecZ(g1Scaled.clone().negate(), -segAngle);
      const upShifted = rotateVecZ(upVec3, -segAngle).normalize();
      return {
        cameraPosition: { x: camShifted.x, y: camShifted.y, z: camShifted.z },
        cameraTarget: { x: targetShifted.x, y: targetShifted.y, z: targetShifted.z },
        cameraUp: { x: upShifted.x, y: upShifted.y, z: upShifted.z },
        fovDeg: input.fovDeg,
        worldP1: { x: 0, y: 0, z: 0 },
        worldP2: { x: refLen, y: 0, z: 0 },
        usedMode: "ground_plane",
        scaleNote: `Boden-Maßstab exakt auf ${Math.round(refLen)} mm kalibriert (+X entlang Foto-Linie).`,
      };
    }

    return {
      cameraPosition: { x: camScaled.x, y: camScaled.y, z: camScaled.z },
      cameraTarget: { x: 0, y: 0, z: 0 },
      cameraUp: upVec,
      fovDeg: input.fovDeg,
      worldP1: { x: g1Scaled.x, y: g1Scaled.y, z: 0 },
      worldP2: { x: g2Scaled.x, y: g2Scaled.y, z: 0 },
      usedMode: "ground_plane",
      scaleNote: `Boden-Maßstab exakt auf ${Math.round(refLen)} mm kalibriert.`,
    };
  }

  // Vertical height calibration ("vertical_z") OR fallback if drawn above the detected horizon
  const isP1Lower = px1.y >= px2.y;
  const ndcBot = isP1Lower ? ndc1 : ndc2;
  const ndcTop = isP1Lower ? ndc2 : ndc1;
  const rBot = isP1Lower ? r1 : r2;
  const gBotBase = intersectGround(rBot) ?? rBot.clone().multiplyScalar(baseDist).add(camera.position);

  const pxTargetSpan = Math.max(6, Math.hypot(px2.x - px1.x, px2.y - px1.y));
  const projectPx = (pt: THREE.Vector3, cam: THREE.PerspectiveCamera) => {
    const p = pt.clone().project(cam);
    return {
      x: (p.x + 1) * 0.5 * layout.containerW,
      y: (1 - p.y) * 0.5 * layout.containerH,
    };
  };

  const measureVerticalPxAtScale = (s: number): { spanPx: number; topNdcY: number } => {
    const camTest = camera.clone();
    camTest.position.copy(camera.position).multiplyScalar(s);
    camTest.up.set(upVec.x, upVec.y, upVec.z);
    camTest.lookAt(0, 0, 0);
    camTest.updateMatrixWorld(true);
    const bot = gBotBase.clone().multiplyScalar(s);
    const top = bot.clone().add(new THREE.Vector3(0, 0, refLen));
    const a = projectPx(bot, camTest);
    const b = projectPx(top, camTest);
    return { spanPx: Math.hypot(b.x - a.x, b.y - a.y), topNdcY: ndcTop.y };
  };

  let lo = 0.05;
  let hi = 40;
  for (let k = 0; k < 8 && measureVerticalPxAtScale(lo).spanPx < pxTargetSpan; k++) lo *= 0.5;
  for (let k = 0; k < 8 && measureVerticalPxAtScale(hi).spanPx > pxTargetSpan; k++) hi *= 2;
  for (let it = 0; it < 34; it++) {
    const mid = 0.5 * (lo + hi);
    if (measureVerticalPxAtScale(mid).spanPx > pxTargetSpan) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const bestScale = 0.5 * (lo + hi);
  const botScaled = gBotBase.clone().multiplyScalar(bestScale);
  const camScaledV = camera.position.clone().multiplyScalar(bestScale);
  const botGrounded = { x: botScaled.x, y: botScaled.y, z: 0 };

  if (input.alignOriginToP1 !== false) {
    // Shift so base point sits at (0,0,0) and vertical reference runs along (0,0,0)->(0,0,refLen)
    const camV = camScaledV.clone().sub(new THREE.Vector3(botGrounded.x, botGrounded.y, 0));
    const tgtV = new THREE.Vector3(-botGrounded.x, -botGrounded.y, 0);
    // Notice if rBot didn't hit Z=0 (camera looking up), also preserve ndcBot offset
    if (!intersectGround(rBot)) {
      camV.sub(new THREE.Vector3(0, 0, botScaled.z));
      tgtV.sub(new THREE.Vector3(0, 0, botScaled.z));
    }
    return {
      cameraPosition: { x: camV.x, y: camV.y, z: camV.z },
      cameraTarget: { x: tgtV.x, y: tgtV.y, z: tgtV.z },
      cameraUp: upVec,
      fovDeg: input.fovDeg,
      worldP1: { x: 0, y: 0, z: 0 },
      worldP2: { x: 0, y: 0, z: refLen },
      usedMode: "vertical_z",
      scaleNote:
        input.calAxisMode === "ground_plane"
          ? `Linie lag am/über Horizont – automatisch vertikal auf ${Math.round(refLen)} mm kalibriert.`
          : `Vertikaler Z-Maßstab exakt auf ${Math.round(refLen)} mm kalibriert.`,
    };
  }

  return {
    cameraPosition: { x: camScaledV.x, y: camScaledV.y, z: camScaledV.z },
    cameraTarget: { x: 0, y: 0, z: 0 },
    cameraUp: upVec,
    fovDeg: input.fovDeg,
    worldP1: botGrounded,
    worldP2: { x: botGrounded.x, y: botGrounded.y, z: refLen },
    usedMode: "vertical_z",
    scaleNote: `Vertikaler Z-Maßstab auf ${Math.round(refLen)} mm kalibriert.`,
  };
}

export interface PhotoSegmentNorm {
  p1: PhotoNormPoint;
  p2: PhotoNormPoint;
}

export interface DetectedPhotoObject {
  label: string;
  p1: PhotoNormPoint;
  p2: PhotoNormPoint;
  axisKind: "ground" | "vertical_z";
  realSizeMm: number;
  elevationMm: number;
  distanceFromCameraM: number;
  confidence: number;
}

export interface PerspectiveQuadSolveResult {
  valid: boolean;
  horizonYNorm: number;
  fovDeg: number;
  camPitchDeg: number;
  camYawDeg: number;
  camRollDeg: number;
  vxNorm: PhotoNormPoint | null;
  vyNorm: PhotoNormPoint | null;
}

function intersectLines2D(
  a1: { x: number; y: number },
  a2: { x: number; y: number },
  b1: { x: number; y: number },
  b2: { x: number; y: number },
  maxCoordScale: number
): { x: number; y: number } | null {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const la = Math.hypot(dax, day);
  const lb = Math.hypot(dbx, dby);
  if (la < 2 || lb < 2) return null;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-3 * la * lb) return null;
  const t = ((b1.x - a1.x) * dby - (b1.y - a1.y) * dbx) / denom;
  const ix = a1.x + t * dax;
  const iy = a1.y + t * day;
  if (
    !Number.isFinite(ix) ||
    !Number.isFinite(iy) ||
    Math.hypot(ix, iy) > maxCoordScale
  ) {
    return null;
  }
  return { x: ix, y: iy };
}

function solveCameraFromVanishingEdges(
  xEdgeA: [{ x: number; y: number }, { x: number; y: number }],
  xEdgeB: [{ x: number; y: number }, { x: number; y: number }],
  yEdgeA: [{ x: number; y: number }, { x: number; y: number }],
  yEdgeB: [{ x: number; y: number }, { x: number; y: number }],
  layout: PhotoContainLayout,
  fallback: {
    fovDeg: number;
    camPitchDeg: number;
    camYawDeg: number;
    camRollDeg: number;
    horizonYNorm: number;
  }
): PerspectiveQuadSolveResult {
  const pxToNorm = (p: { x: number; y: number }): PhotoNormPoint => ({
    u: (p.x - layout.offsetX) / Math.max(1, layout.drawnW),
    v: (p.y - layout.offsetY) / Math.max(1, layout.drawnH),
  });

  const cx = layout.containerW * 0.5;
  const cy = layout.containerH * 0.5;
  const maxReach = Math.max(layout.containerW, layout.containerH) * 18;

  const vx = intersectLines2D(xEdgeA[0], xEdgeA[1], xEdgeB[0], xEdgeB[1], maxReach);
  const vy = intersectLines2D(yEdgeA[0], yEdgeA[1], yEdgeB[0], yEdgeB[1], maxReach);

  const distX = vx ? Math.hypot(vx.x - cx, vx.y - cy) : Infinity;
  const distY = vy ? Math.hypot(vy.x - cx, vy.y - cy) : Infinity;

  // Reject spurious 2-pt intersections when one edge pair is nearly parallel and f^2 <= 0
  let useTwoPt = false;
  if (vx && vy) {
    const sep = Math.hypot(vx.x - vy.x, vx.y - vy.y);
    const ax0 = vx.x - cx;
    const ay0 = cy - vx.y;
    const bx0 = vy.x - cx;
    const by0 = cy - vy.y;
    const fSq0 = -(ax0 * bx0 + ay0 * by0);
    const farSpurious =
      fSq0 <= 100 && Math.max(distX, distY) > layout.drawnW * 3.0;
    if (sep > Math.max(40, layout.drawnW * 0.2) && !farSpurious) {
      useTwoPt = true;
    }
  }

  // Case 1: Clean 2-point perspective (both vanishing points finite & orthogonal-consistent)
  if (useTwoPt && vx && vy) {
    const ax = vx.x - cx;
    const ay = cy - vx.y;
    const bx = vy.x - cx;
    const by = cy - vy.y;

    const fSq = -(ax * bx + ay * by);
    let fPx =
      (layout.containerH * 0.5) /
      Math.tan(THREE.MathUtils.degToRad(fallback.fovDeg) * 0.5);
    let solvedFov = fallback.fovDeg;
    if (fSq > 100) {
      const rawF = Math.sqrt(fSq);
      const rawFov = THREE.MathUtils.radToDeg(
        2 * Math.atan((layout.containerH * 0.5) / rawF)
      );
      if (rawFov >= 18 && rawFov <= 78) {
        fPx = rawF;
        solvedFov = Math.round(rawFov * 10) / 10;
      }
    }

    const midX = {
      x: (xEdgeA[0].x + xEdgeA[1].x) * 0.5,
      y: (xEdgeA[0].y + xEdgeA[1].y) * 0.5,
    };
    const dotX =
      (xEdgeA[1].x - xEdgeA[0].x) * (vx.x - midX.x) +
      (xEdgeA[1].y - xEdgeA[0].y) * (vx.y - midX.y);
    const signX = dotX >= 0 ? 1 : -1;

    const midY = {
      x: (yEdgeA[0].x + yEdgeA[1].x) * 0.5,
      y: (yEdgeA[0].y + yEdgeA[1].y) * 0.5,
    };
    const dotY =
      (yEdgeA[1].x - yEdgeA[0].x) * (vy.x - midY.x) +
      (yEdgeA[1].y - yEdgeA[0].y) * (vy.y - midY.y);
    const signY = dotY >= 0 ? 1 : -1;

    const rX = new THREE.Vector3(ax, ay, -fPx).multiplyScalar(signX).normalize();
    const rYRaw = new THREE.Vector3(bx, by, -fPx).multiplyScalar(signY).normalize();
    const rY = rYRaw.clone().addScaledVector(rX, -rYRaw.dot(rX));
    if (rY.lengthSq() > 1e-5) {
      rY.normalize();
      const rZ = new THREE.Vector3().crossVectors(rX, rY);
      if (rZ.lengthSq() > 1e-5) {
        rZ.normalize();
        if (rZ.y < 0) {
          rY.negate();
          rZ.negate();
        }
        const toCamWorld = new THREE.Vector3(rX.z, rY.z, rZ.z).normalize();
        const forwardWorld = toCamWorld.clone().negate();
        const camUpWorld = new THREE.Vector3(rX.y, rY.y, rZ.y).normalize();

        const pitchDeg = THREE.MathUtils.clamp(
          THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(toCamWorld.z, -1, 1))),
          -60,
          82
        );
        const yawDeg = THREE.MathUtils.radToDeg(Math.atan2(toCamWorld.x, -toCamWorld.y));
        const worldZ = new THREE.Vector3(0, 0, 1);
        const right0 = new THREE.Vector3().crossVectors(forwardWorld, worldZ);
        if (right0.lengthSq() < 1e-6) right0.set(1, 0, 0);
        else right0.normalize();
        const up0 = new THREE.Vector3().crossVectors(right0, forwardWorld).normalize();
        const rollDeg = THREE.MathUtils.clamp(
          THREE.MathUtils.radToDeg(Math.atan2(camUpWorld.dot(right0), camUpWorld.dot(up0))),
          -35,
          35
        );
        const horizonYNorm = pitchDegToHorizonNorm(pitchDeg, solvedFov, layout);
        return {
          valid: true,
          horizonYNorm,
          fovDeg: solvedFov,
          camPitchDeg: Math.round(pitchDeg * 10) / 10,
          camYawDeg: Math.round(yawDeg * 10) / 10,
          camRollDeg: Math.round(rollDeg * 10) / 10,
          vxNorm: pxToNorm(vx),
          vyNorm: pxToNorm(vy),
        };
      }
    }
  }

  // Case 2: 1-point perspective (depth edges converge to `vDepth`, cross edges ~parallel)
  const useYAsDepth = vy ? (vx ? distY <= distX : true) : false;
  const vDepth = useYAsDepth ? vy : vx;
  if (vDepth) {
    const fPx =
      (layout.containerH * 0.5) /
      Math.tan(THREE.MathUtils.degToRad(fallback.fovDeg) * 0.5);
    const crossA = useYAsDepth ? xEdgeA[0] : yEdgeA[0];
    const crossB = useYAsDepth ? xEdgeA[1] : yEdgeA[1];
    const dxHoriz = crossB.x - crossA.x;
    const dyHoriz = crossB.y - crossA.y;
    const horizSlope =
      Math.hypot(dxHoriz, dyHoriz) > 4
        ? Math.atan2(dxHoriz >= 0 ? dyHoriz : -dyHoriz, Math.abs(dxHoriz))
        : 0;
    const rollDeg = THREE.MathUtils.clamp(-THREE.MathUtils.radToDeg(horizSlope), -30, 30);

    const relX = vDepth.x - cx;
    const relY = cy - vDepth.y;
    const cosR = Math.cos(horizSlope);
    const sinR = Math.sin(horizSlope);
    const rx = relX * cosR - relY * sinR;
    const ry = relX * sinR + relY * cosR;

    const pitchDeg = THREE.MathUtils.clamp(
      THREE.MathUtils.radToDeg(Math.atan2(ry, fPx)),
      -60,
      82
    );
    const yawDeg = THREE.MathUtils.radToDeg(Math.atan2(rx, fPx));
    const horizonYNorm = pitchDegToHorizonNorm(pitchDeg, fallback.fovDeg, layout);
    return {
      valid: true,
      horizonYNorm,
      fovDeg: fallback.fovDeg,
      camPitchDeg: Math.round(pitchDeg * 10) / 10,
      camYawDeg: Math.round(yawDeg * 10) / 10,
      camRollDeg: Math.round(rollDeg * 10) / 10,
      vxNorm: vx ? pxToNorm(vx) : null,
      vyNorm: vy ? pxToNorm(vy) : null,
    };
  }

  return {
    valid: false,
    horizonYNorm: fallback.horizonYNorm,
    fovDeg: fallback.fovDeg,
    camPitchDeg: fallback.camPitchDeg,
    camYawDeg: fallback.camYawDeg,
    camRollDeg: fallback.camRollDeg,
    vxNorm: null,
    vyNorm: null,
  };
}

/**
 * Solves camera `fovDeg`, `camPitchDeg`, `camYawDeg`, `camRollDeg`, and `horizonYNorm`
 * directly from 4 corners of a horizontal perspective rectangle (`[frontLeft, frontRight, backRight, backLeft]`)
 * using 2-point / 1-point vanishing point geometry.
 */
export function solveCameraFromPerspectiveQuad(
  quad: PhotoNormPoint[],
  containerW: number,
  containerH: number,
  naturalW: number,
  naturalH: number,
  fallback: {
    fovDeg: number;
    camPitchDeg: number;
    camYawDeg: number;
    camRollDeg: number;
    horizonYNorm: number;
  }
): PerspectiveQuadSolveResult {
  const layout = computePhotoContainLayout(containerW, containerH, naturalW, naturalH);
  if (!Array.isArray(quad) || quad.length < 4) {
    return {
      valid: false,
      horizonYNorm: fallback.horizonYNorm,
      fovDeg: fallback.fovDeg,
      camPitchDeg: fallback.camPitchDeg,
      camYawDeg: fallback.camYawDeg,
      camRollDeg: fallback.camRollDeg,
      vxNorm: null,
      vyNorm: null,
    };
  }

  const P0 = photoNormToViewportPx(quad[0], layout);
  const P1 = photoNormToViewportPx(quad[1], layout);
  const P2 = photoNormToViewportPx(quad[2], layout);
  const P3 = photoNormToViewportPx(quad[3], layout);

  return solveCameraFromVanishingEdges(
    [P0, P1],
    [P3, P2],
    [P0, P3],
    [P1, P2],
    layout,
    fallback
  );
}

/**
 * Solves camera perspective angles directly from the unified 4-corner floor coordinate quad
 * (`[Origin, +X, +XY, +Y]`) so the displayed quad and 3D coordinate system always share one truth.
 * Falls back to `xAxisLines`/`yAxisLines` only if the quad corners are degenerate or invalid.
 */
export function solveCameraFromCoordinateSystem(params: {
  quad: PhotoNormPoint[];
  xAxisLines?: PhotoSegmentNorm[];
  yAxisLines?: PhotoSegmentNorm[];
  containerW: number;
  containerH: number;
  naturalW: number;
  naturalH: number;
  fallback: {
    fovDeg: number;
    camPitchDeg: number;
    camYawDeg: number;
    camRollDeg: number;
    horizonYNorm: number;
  };
}): PerspectiveQuadSolveResult {
  const layout = computePhotoContainLayout(
    params.containerW,
    params.containerH,
    params.naturalW,
    params.naturalH
  );
  const minQuadV =
    params.quad.length > 0 ? Math.min(...params.quad.map((q) => q.v)) : 0.5;
  const isPlausible = (r: PerspectiveQuadSolveResult): boolean => {
    if (!r.valid) return false;
    if (r.camPitchDeg < 2 || r.camPitchDeg > 78) return false;
    // Floor horizon cannot lie below the floor quad itself!
    if (r.horizonYNorm > minQuadV + 0.04) return false;
    // Guard against huge roll hallucinated from AI jitter on level photos
    if (
      Math.abs(params.fallback.camRollDeg) <= 4 &&
      Math.abs(r.camRollDeg - params.fallback.camRollDeg) > 14
    ) {
      return false;
    }
    return true;
  };

  const quadRes = solveCameraFromPerspectiveQuad(
    params.quad,
    params.containerW,
    params.containerH,
    params.naturalW,
    params.naturalH,
    params.fallback
  );
  if (isPlausible(quadRes)) {
    return quadRes;
  }

  if (
    params.xAxisLines &&
    params.xAxisLines.length >= 2 &&
    params.yAxisLines &&
    params.yAxisLines.length >= 2
  ) {
    const xA: [{ x: number; y: number }, { x: number; y: number }] = [
      photoNormToViewportPx(params.xAxisLines[0].p1, layout),
      photoNormToViewportPx(params.xAxisLines[0].p2, layout),
    ];
    const xB: [{ x: number; y: number }, { x: number; y: number }] = [
      photoNormToViewportPx(params.xAxisLines[1].p1, layout),
      photoNormToViewportPx(params.xAxisLines[1].p2, layout),
    ];
    const yA: [{ x: number; y: number }, { x: number; y: number }] = [
      photoNormToViewportPx(params.yAxisLines[0].p1, layout),
      photoNormToViewportPx(params.yAxisLines[0].p2, layout),
    ];
    const yB: [{ x: number; y: number }, { x: number; y: number }] = [
      photoNormToViewportPx(params.yAxisLines[1].p1, layout),
      photoNormToViewportPx(params.yAxisLines[1].p2, layout),
    ];
    const segRes = solveCameraFromVanishingEdges(xA, xB, yA, yB, layout, params.fallback);
    if (isPlausible(segRes)) {
      return segRes;
    }
  }

  return quadRes.valid ? quadRes : {
    valid: false,
    horizonYNorm: params.fallback.horizonYNorm,
    fovDeg: params.fallback.fovDeg,
    camPitchDeg: params.fallback.camPitchDeg,
    camYawDeg: params.fallback.camYawDeg,
    camRollDeg: params.fallback.camRollDeg,
    vxNorm: null,
    vyNorm: null,
  };
}

export interface AutoSceneCalibrationInput {
  containerW: number;
  containerH: number;
  naturalW: number;
  naturalH: number;
  quad: PhotoNormPoint[];
  xAxisLines?: PhotoSegmentNorm[];
  placementOriginNorm: PhotoNormPoint;
  placementDistanceM: number;
  cameraHeightMm: number;
  referenceObjects: DetectedPhotoObject[];
  fovDeg: number;
  camYawDeg: number;
  camPitchDeg: number;
  camRollDeg: number;
}

export interface AutoSceneCalibrationResult {
  cameraPosition: CadVec3;
  cameraTarget: CadVec3;
  cameraUp: CadVec3;
  fovDeg: number;
  primaryObject: DetectedPhotoObject | null;
  refLineP1: PhotoNormPoint;
  refLineP2: PhotoNormPoint;
  refLengthMm: number;
  estimatedCameraHeightMm: number;
  estimatedOriginDistanceM: number;
  scaleSummary: string;
}

/**
 * Automatically computes full 3D camera scale, distance, and Z=0 coordinate origin `(0,0,0)`
 * aligned with detected coordinate axes and grounded using detected objects' real sizes and distances.
 */
export function computeAutoSceneCalibrationFromPhoto(
  input: AutoSceneCalibrationInput
): AutoSceneCalibrationResult {
  const layout = computePhotoContainLayout(
    input.containerW,
    input.containerH,
    input.naturalW,
    input.naturalH
  );

  const unitDist = 1000;
  const pitchClamped =
    Math.abs(input.camPitchDeg) < 3 ? (input.camPitchDeg >= 0 ? 4 : -4) : input.camPitchDeg;
  const { camera: unitCam, upVec } = buildCalibratedCamera({
    fovDeg: input.fovDeg,
    aspect: layout.containerW / Math.max(1, layout.containerH),
    camYawDeg: input.camYawDeg,
    camPitchDeg: pitchClamped,
    camRollDeg: input.camRollDeg,
    target: { x: 0, y: 0, z: 0 },
    camDist: unitDist,
  });

  const rayFromNorm = (pt: PhotoNormPoint): THREE.Vector3 => {
    const px = photoNormToViewportPx(pt, layout);
    const nx = (px.x / Math.max(1, layout.containerW)) * 2 - 1;
    const ny = 1 - (px.y / Math.max(1, layout.containerH)) * 2;
    const unp = new THREE.Vector3(nx, ny, 0.5).unproject(unitCam);
    return unp.sub(unitCam.position).normalize();
  };

  const intersectPlaneZ = (
    camPos: THREE.Vector3,
    ray: THREE.Vector3,
    zPlane: number
  ): THREE.Vector3 | null => {
    if (camPos.z > zPlane && ray.z >= -0.025) return null;
    if (camPos.z < zPlane && ray.z <= 0.025) return null;
    const t = (zPlane - camPos.z) / ray.z;
    if (!Number.isFinite(t) || t <= 5) return null;
    return camPos.clone().addScaledVector(ray, t);
  };

  const projectPxCam = (pt: THREE.Vector3, cam: THREE.PerspectiveCamera) => {
    const p = pt.clone().project(cam);
    return {
      x: (p.x + 1) * 0.5 * layout.containerW,
      y: (1 - p.y) * 0.5 * layout.containerH,
    };
  };

  // Scale estimates { scale, weight, obj, impliedDistM }
  const estimates: Array<{
    scale: number;
    weight: number;
    obj: DetectedPhotoObject;
  }> = [];

  for (const obj of input.referenceObjects) {
    if (obj.realSizeMm < 15) continue;
    const pxA = photoNormToViewportPx(obj.p1, layout);
    const pxB = photoNormToViewportPx(obj.p2, layout);
    const pxSpan = Math.hypot(pxB.x - pxA.x, pxB.y - pxA.y);
    if (pxSpan < 5) continue;

    let objScale: number | null = null;
    let objMidUnit: THREE.Vector3 | null = null;

    if (obj.axisKind === "ground" && obj.elevationMm <= 25) {
      const g1 = intersectPlaneZ(unitCam.position, rayFromNorm(obj.p1), 0);
      const g2 = intersectPlaneZ(unitCam.position, rayFromNorm(obj.p2), 0);
      if (g1 && g2) {
        const spanU = g1.distanceTo(g2);
        if (spanU > 1e-2) {
          objScale = obj.realSizeMm / spanU;
          objMidUnit = g1.clone().add(g2).multiplyScalar(0.5);
        }
      }
    } else if (obj.axisKind === "vertical_z" && obj.elevationMm <= 25) {
      const pBot = pxA.y >= pxB.y ? obj.p1 : obj.p2;
      const gBot = intersectPlaneZ(unitCam.position, rayFromNorm(pBot), 0);
      if (gBot) {
        const measurePx = (hU: number): number => {
          const a = projectPxCam(gBot, unitCam);
          const b = projectPxCam(gBot.clone().add(new THREE.Vector3(0, 0, hU)), unitCam);
          return Math.hypot(b.x - a.x, b.y - a.y);
        };
        let lo = 1;
        let hi = 2000;
        for (let k = 0; k < 8 && measurePx(lo) > pxSpan; k++) lo *= 0.5;
        for (let k = 0; k < 8 && measurePx(hi) < pxSpan; k++) hi *= 2;
        for (let it = 0; it < 30; it++) {
          const mid = 0.5 * (lo + hi);
          if (measurePx(mid) < pxSpan) lo = mid;
          else hi = mid;
        }
        const hU = 0.5 * (lo + hi);
        if (hU > 1e-2) {
          objScale = obj.realSizeMm / hU;
          objMidUnit = gBot.clone().add(new THREE.Vector3(0, 0, hU * 0.5));
        }
      }
    } else {
      // Elevated horizontal edge at Z = elevationMm -> binary search on scale `s`
      const r1 = rayFromNorm(obj.p1);
      const r2 = rayFromNorm(obj.p2);
      const minScale = (obj.elevationMm + 120) / Math.max(50, unitCam.position.z);
      const measureAtScale = (s: number): number | null => {
        const cPos = unitCam.position.clone().multiplyScalar(s);
        const g1 = intersectPlaneZ(cPos, r1, obj.elevationMm);
        const g2 = intersectPlaneZ(cPos, r2, obj.elevationMm);
        if (!g1 || !g2) return null;
        return g1.distanceTo(g2);
      };
      let lo = Math.max(0.05, minScale);
      let hi = Math.max(lo * 2, 40);
      for (let k = 0; k < 6; k++) {
        const mHi = measureAtScale(hi);
        if (mHi !== null && mHi >= obj.realSizeMm) break;
        hi *= 2;
      }
      const mLo = measureAtScale(lo);
      const mHi = measureAtScale(hi);
      if (mLo !== null && mHi !== null && mHi >= obj.realSizeMm && mLo <= obj.realSizeMm) {
        for (let it = 0; it < 30; it++) {
          const mid = 0.5 * (lo + hi);
          const m = measureAtScale(mid);
          if (m === null || m < obj.realSizeMm) lo = mid;
          else hi = mid;
        }
        objScale = 0.5 * (lo + hi);
        const cPos = unitCam.position.clone().multiplyScalar(objScale);
        const gMid = intersectPlaneZ(cPos, r1, obj.elevationMm);
        if (gMid) objMidUnit = gMid.clone().divideScalar(objScale);
      }
    }

    if (objScale && Number.isFinite(objScale) && objScale >= 0.05 && objScale <= 100 && objMidUnit) {
      // Cross-check against distanceFromCameraM and physical camera height sanity
      const impliedDistM = (unitCam.position.distanceTo(objMidUnit) * objScale) / 1000;
      const distRatio =
        obj.distanceFromCameraM > 0.2
          ? Math.min(impliedDistM / obj.distanceFromCameraM, obj.distanceFromCameraM / impliedDistM)
          : 0.7;
      const impliedCamHeightMm = Math.abs(unitCam.position.z * objScale);
      const heightPlausible = impliedCamHeightMm >= 220 && impliedCamHeightMm <= 12000 ? 1 : 0.35;
      const w = Math.max(0.05, obj.confidence) * (0.4 + 0.6 * distRatio) * heightPlausible;
      estimates.push({ scale: objScale, weight: w, obj });
    }
  }

  // Fallback scale from placementDistanceM on placementOriginNorm + cameraHeightMm
  const gOriginUnit = intersectPlaneZ(unitCam.position, rayFromNorm(input.placementOriginNorm), 0);
  const scaleFromOriginDist =
    gOriginUnit && input.placementDistanceM >= 0.4
      ? (input.placementDistanceM * 1000) / Math.max(10, unitCam.position.distanceTo(gOriginUnit))
      : null;
  const scaleFromCamHeight =
    unitCam.position.z > 20 && input.cameraHeightMm >= 250
      ? input.cameraHeightMm / unitCam.position.z
      : null;

  let finalScale = 2.0;
  let primaryObject: DetectedPhotoObject | null = null;

  if (estimates.length > 0) {
    estimates.sort((a, b) => b.weight - a.weight);
    primaryObject = estimates[0].obj;
    // Weighted average of estimates agreeing within 1.8x of top estimate
    const topS = estimates[0].scale;
    let wSum = 0;
    let sSum = 0;
    for (const est of estimates) {
      const r = Math.max(est.scale / topS, topS / est.scale);
      if (r <= 1.85) {
        wSum += est.weight;
        sSum += est.scale * est.weight;
      }
    }
    finalScale = wSum > 0 ? sSum / wSum : topS;
  } else if (scaleFromOriginDist && scaleFromCamHeight) {
    finalScale = 0.65 * scaleFromOriginDist + 0.35 * scaleFromCamHeight;
  } else if (scaleFromOriginDist) {
    finalScale = scaleFromOriginDist;
  } else if (scaleFromCamHeight) {
    finalScale = scaleFromCamHeight;
  }
  finalScale = THREE.MathUtils.clamp(finalScale, 0.1, 80);

  // Align world XY axes to detected Red +X vanishing direction
  let segAngle = 0;
  const xSeg: PhotoSegmentNorm | null =
    input.xAxisLines && input.xAxisLines.length >= 1
      ? input.xAxisLines[0]
      : input.quad.length >= 2
      ? { p1: input.quad[0], p2: input.quad[1] }
      : null;
  if (xSeg) {
    const gx1 = intersectPlaneZ(unitCam.position, rayFromNorm(xSeg.p1), 0);
    const gx2 = intersectPlaneZ(unitCam.position, rayFromNorm(xSeg.p2), 0);
    if (gx1 && gx2 && gx1.distanceTo(gx2) > 1e-3) {
      segAngle = Math.atan2(gx2.y - gx1.y, gx2.x - gx1.x);
    }
  }

  // Place coordinate origin (0,0,0) on Z = 0 directly at placementOriginNorm
  const camScaled = unitCam.position.clone().multiplyScalar(finalScale);
  const originWorld = gOriginUnit
    ? gOriginUnit.clone().multiplyScalar(finalScale)
    : new THREE.Vector3(0, 0, 0);

  const upVec3 = new THREE.Vector3(upVec.x, upVec.y, upVec.z).normalize();
  const camShifted = rotateVecZ(camScaled.clone().sub(originWorld), -segAngle);
  const targetShifted = rotateVecZ(originWorld.clone().negate(), -segAngle);
  const upShifted = rotateVecZ(upVec3, -segAngle).normalize();

  const estimatedCameraHeightMm = Math.round(Math.abs(camShifted.z));
  const estimatedOriginDistanceM = Math.round(camShifted.length() / 100) / 10;

  const fallbackP1 =
    primaryObject?.p1 ?? (input.quad.length >= 2 ? input.quad[0] : input.placementOriginNorm);
  const fallbackP2 =
    primaryObject?.p2 ??
    (input.quad.length >= 2
      ? input.quad[1]
      : { u: Math.min(0.95, input.placementOriginNorm.u + 0.2), v: input.placementOriginNorm.v });
  const refLengthMm = primaryObject
    ? primaryObject.realSizeMm
    : (() => {
        const ga = intersectPlaneZ(unitCam.position, rayFromNorm(fallbackP1), 0);
        const gb = intersectPlaneZ(unitCam.position, rayFromNorm(fallbackP2), 0);
        return ga && gb ? Math.max(100, Math.round(ga.distanceTo(gb) * finalScale)) : 2000;
      })();

  const scaleSummary = primaryObject
    ? `Skaliert über „${primaryObject.label}“ (${primaryObject.realSizeMm} mm · ~${primaryObject.distanceFromCameraM.toFixed(1)} m)`
    : `Skaliert über Abstand (~${estimatedOriginDistanceM.toFixed(1)} m) & Kamerahöhe (~${estimatedCameraHeightMm} mm)`;

  return {
    cameraPosition: { x: camShifted.x, y: camShifted.y, z: camShifted.z },
    cameraTarget: { x: targetShifted.x, y: targetShifted.y, z: targetShifted.z },
    cameraUp: { x: upShifted.x, y: upShifted.y, z: upShifted.z },
    fovDeg: input.fovDeg,
    primaryObject,
    refLineP1: fallbackP1,
    refLineP2: fallbackP2,
    refLengthMm,
    estimatedCameraHeightMm,
    estimatedOriginDistanceM,
    scaleSummary,
  };
}

/**
 * Scales a saved/calibrated camera relative to the origin `(0, 0, 0)` by `scaleFactor`.
 * Increasing `scaleFactor` moves the camera farther away so existing 3D parts shrink relative to the photo.
 */
export function scaleCalibratedCameraAroundOrigin(
  cam: { position: CadVec3; target: CadVec3; up: CadVec3; fovDeg: number },
  scaleFactor: number
): { position: CadVec3; target: CadVec3; up: CadVec3; fovDeg: number } {
  const s = Math.max(0.05, Math.min(20, scaleFactor));
  return {
    position: {
      x: cam.position.x * s,
      y: cam.position.y * s,
      z: cam.position.z * s,
    },
    target: {
      x: cam.target.x * s,
      y: cam.target.y * s,
      z: cam.target.z * s,
    },
    up: { ...cam.up },
    fovDeg: cam.fovDeg,
  };
}

export interface QuadCoordinateOverlayProjection {
  originPx: { x: number; y: number };
  xTipPx: { x: number; y: number };
  yTipPx: { x: number; y: number };
  zTipPx: { x: number; y: number };
  topQuadPx: Array<{ x: number; y: number }>;
  zHeightMm: number;
  horizonLinePx: [{ x: number; y: number }, { x: number; y: number }] | null;
}

/**
 * Projects the 3D coordinate triad `(0,0,0)` + `(X,Y,Z)` and vertical Z-risers for the 4 floor quad corners
 * directly through the saved perspective camera so the Z-axis and 3D prism align with the photo.
 */
export function projectQuadCoordinateOverlay(params: {
  containerW: number;
  containerH: number;
  naturalW: number;
  naturalH: number;
  savedCamera: { position: CadVec3; target: CadVec3; up: CadVec3; fovDeg: number };
  quad: PhotoNormPoint[];
  zHeightOverrideMm?: number | null;
}): QuadCoordinateOverlayProjection | null {
  if (params.quad.length < 4) return null;
  const layout = computePhotoContainLayout(
    params.containerW,
    params.containerH,
    params.naturalW,
    params.naturalH
  );
  const aspect = layout.containerW / Math.max(1, layout.containerH);
  const cam = new THREE.PerspectiveCamera(params.savedCamera.fovDeg, aspect, 5, 400000);
  cam.up.set(
    params.savedCamera.up.x,
    params.savedCamera.up.y,
    params.savedCamera.up.z
  ).normalize();
  cam.position.set(
    params.savedCamera.position.x,
    params.savedCamera.position.y,
    params.savedCamera.position.z
  );
  cam.lookAt(
    params.savedCamera.target.x,
    params.savedCamera.target.y,
    params.savedCamera.target.z
  );
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();

  const projectPx = (v: THREE.Vector3) => {
    const p = v.clone().project(cam);
    return {
      x: (p.x + 1) * 0.5 * layout.containerW,
      y: (1 - p.y) * 0.5 * layout.containerH,
    };
  };

  const intersectFloor = (pt: PhotoNormPoint): THREE.Vector3 | null => {
    const px = photoNormToViewportPx(pt, layout);
    const nx = (px.x / Math.max(1, layout.containerW)) * 2 - 1;
    const ny = 1 - (px.y / Math.max(1, layout.containerH)) * 2;
    const unp = new THREE.Vector3(nx, ny, 0.5).unproject(cam);
    const ray = unp.sub(cam.position).normalize();
    if (cam.position.z > 0 && ray.z >= -0.02) return null;
    if (cam.position.z < 0 && ray.z <= 0.02) return null;
    const t = -cam.position.z / ray.z;
    if (!Number.isFinite(t) || t <= 5) return null;
    return cam.position.clone().addScaledVector(ray, t);
  };

  const g0 = intersectFloor(params.quad[0]) ?? new THREE.Vector3(0, 0, 0);
  const g1 = intersectFloor(params.quad[1]) ?? new THREE.Vector3(1000, 0, 0);
  const g2 = intersectFloor(params.quad[2]) ?? new THREE.Vector3(1000, 1000, 0);
  const g3 = intersectFloor(params.quad[3]) ?? new THREE.Vector3(0, 1000, 0);

  const wSpan = g0.distanceTo(g1);
  const dSpan = g0.distanceTo(g3);
  const zHeightMm =
    params.zHeightOverrideMm && params.zHeightOverrideMm >= 80
      ? params.zHeightOverrideMm
      : THREE.MathUtils.clamp(Math.max(wSpan, dSpan, 800) * 0.55, 300, 4000);

  const originPx = projectPx(new THREE.Vector3(0, 0, 0));
  const xTipPx = projectPx(new THREE.Vector3(Math.max(400, wSpan), 0, 0));
  const yTipPx = projectPx(new THREE.Vector3(0, Math.max(400, dSpan), 0));
  const zTipPx = projectPx(new THREE.Vector3(0, 0, zHeightMm));

  const topQuadPx = [g0, g1, g2, g3].map((g) =>
    projectPx(new THREE.Vector3(g.x, g.y, zHeightMm))
  );

  // Project true horizontal (dz = 0) vanishing horizon line including camera roll
  const fwd = new THREE.Vector3(
    params.savedCamera.target.x - params.savedCamera.position.x,
    params.savedCamera.target.y - params.savedCamera.position.y,
    params.savedCamera.target.z - params.savedCamera.position.z
  );
  const fwdHoriz = new THREE.Vector3(fwd.x, fwd.y, 0);
  let horizonLinePx: [{ x: number; y: number }, { x: number; y: number }] | null = null;
  if (fwdHoriz.lengthSq() > 1e-4) {
    fwdHoriz.normalize();
    const rightHoriz = new THREE.Vector3(fwdHoriz.y, -fwdHoriz.x, 0).normalize();
    const farDist = 200000;
    const hLeft = projectPx(
      cam.position.clone().addScaledVector(fwdHoriz, farDist).addScaledVector(rightHoriz, -farDist * 1.4)
    );
    const hRight = projectPx(
      cam.position.clone().addScaledVector(fwdHoriz, farDist).addScaledVector(rightHoriz, farDist * 1.4)
    );
    if (
      Number.isFinite(hLeft.x) &&
      Number.isFinite(hLeft.y) &&
      Number.isFinite(hRight.x) &&
      Number.isFinite(hRight.y)
    ) {
      horizonLinePx = [hLeft, hRight];
    }
  }

  return {
    originPx,
    xTipPx,
    yTipPx,
    zTipPx,
    topQuadPx,
    zHeightMm,
    horizonLinePx,
  };
}

/**
 * Finds the camera roll angle (`-35°..+35°`) so that the projected 3D `+Z` axis from `quad[0]`
 * aligns cleanly with the user's dragged Blue `Z` handle screen direction.
 */
export function solveRollDegForZHandle(params: {
  containerW: number;
  containerH: number;
  fovDeg: number;
  camYawDeg: number;
  camPitchDeg: number;
  originPx: { x: number; y: number };
  zHandlePx: { x: number; y: number };
}): number {
  const vx = params.zHandlePx.x - params.originPx.x;
  const vy = params.zHandlePx.y - params.originPx.y;
  if (Math.hypot(vx, vy) < 8) return 0;
  // Angle clockwise from straight UP (0, -1)
  const targetClockRad = Math.atan2(vx, -vy);
  const aspect = Math.max(0.2, params.containerW / Math.max(1, params.containerH));

  const evalErr = (rollDeg: number): number => {
    const { camera } = buildCalibratedCamera({
      fovDeg: params.fovDeg,
      aspect,
      camYawDeg: params.camYawDeg,
      camPitchDeg: params.camPitchDeg,
      camRollDeg: rollDeg,
      target: { x: 0, y: 0, z: 0 },
      camDist: 3000,
    });
    const p0 = new THREE.Vector3(0, 0, 0).project(camera);
    const p1 = new THREE.Vector3(0, 0, 800).project(camera);
    const sx0 = (p0.x + 1) * 0.5 * params.containerW;
    const sy0 = (1 - p0.y) * 0.5 * params.containerH;
    const sx1 = (p1.x + 1) * 0.5 * params.containerW;
    const sy1 = (1 - p1.y) * 0.5 * params.containerH;
    const curRad = Math.atan2(sx1 - sx0, -(sy1 - sy0));
    let diff = targetClockRad - curRad;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    return Math.abs(diff);
  };

  let bestRoll = 0;
  let bestErr = Infinity;
  for (let r = -32; r <= 32; r += 1) {
    const e = evalErr(r);
    if (e < bestErr) {
      bestErr = e;
      bestRoll = r;
    }
  }
  let lo = Math.max(-35, bestRoll - 1.2);
  let hi = Math.min(35, bestRoll + 1.2);
  for (let it = 0; it < 14; it++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (evalErr(m1) < evalErr(m2)) hi = m2;
    else lo = m1;
  }
  return Math.round(((lo + hi) * 0.5) * 10) / 10;
}




