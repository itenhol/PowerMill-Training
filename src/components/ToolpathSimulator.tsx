import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipForward,
} from "lucide-react";
import {
  ComputedMetrics,
  ExerciseCheckResult,
  LinkMode,
  PRACTICAL_EXERCISES,
  PracticalExercise,
  SETUPS,
  STRATEGIES,
  SetupType,
  SimulatorParams,
  StrategyId,
  TOOLS,
  ToolId,
  computeCamMetrics,
} from "../data/powermillCurriculum";

interface ToolpathSimulatorProps {
  mode: "lab" | "exercises";
  params: SimulatorParams;
  onChangeParams: (next: SimulatorParams) => void;
  solvedExerciseIds: string[];
  onSolveExercise: (exerciseId: string) => void;
  onAskAssistant: (question: string, contextSummary: string) => void;
}

interface PathPoint {
  x: number; // normalized -1..1 (along timber length)
  y: number; // normalized -1..1 (across timber width)
  z: number; // mm relative to part top (0 = top, -32 = bottom of part)
  type: "cut" | "lead" | "rapid";
}

function generateToolpathPoints(params: SimulatorParams): PathPoint[] {
  const pts: PathPoint[] = [];
  const depth = 32 - params.thicknessMm;
  const safeZ = params.safeZMm;

  if (params.strategy === "endface_bounded") {
    // Machined exclusively on left and right Stirnseiten if protectPlanedSides is true,
    // or all around perimeter if unprotected
    const zCount = Math.min(6, Math.max(2, Math.ceil(depth / Math.max(2, params.stepdownMm))));
    const passCount = Math.min(5, Math.max(1, Math.round(6 / Math.max(0.8, params.stepoverMm))));

    if (params.protectPlanedSides) {
      // Left Stirnseite (x ≈ -0.78) + Right Stirnseite (x ≈ +0.78) with tangential arc lead-in/out
      for (const side of [-1, 1]) {
        const xBase = side * 0.78;
        pts.push({ x: xBase + side * 0.14, y: -0.62, z: safeZ, type: "rapid" });
        for (let zi = 1; zi <= zCount; zi++) {
          const z = -Math.min(depth, (zi / zCount) * depth);
          for (let p = 0; p < passCount; p++) {
            const xOff = xBase + side * (passCount - 1 - p) * 0.03;
            const yStart = p % 2 === 0 ? -0.58 : 0.58;
            const yEnd = p % 2 === 0 ? 0.58 : -0.58;
            // Tangential lead-in outside edge
            pts.push({ x: xOff + side * 0.08, y: yStart * 1.15, z, type: "lead" });
            pts.push({ x: xOff, y: yStart, z, type: "cut" });
            pts.push({ x: xOff, y: yEnd, z, type: "cut" });
            // Tangential lead-out outside edge (prevents end-grain tear-out)
            pts.push({ x: xOff + side * 0.08, y: yEnd * 1.15, z, type: "lead" });
          }
          if (params.linkMode === "safe" && zi < zCount) {
            pts.push({ x: xBase + side * 0.12, y: 0, z: safeZ, type: "rapid" });
          }
        }
        pts.push({ x: xBase + side * 0.14, y: 0.62, z: safeZ, type: "rapid" });
      }
    } else {
      // Unprotected: full perimeter including planed longitudinal sides
      for (let zi = 1; zi <= zCount; zi++) {
        const z = -Math.min(depth, (zi / zCount) * depth);
        if (zi === 1 || params.linkMode === "safe") {
          pts.push({ x: -0.84, y: -0.56, z: safeZ, type: "rapid" });
        }
        pts.push({ x: -0.84, y: -0.56, z, type: "lead" });
        pts.push({ x: 0.84, y: -0.44, z, type: "cut" });
        pts.push({ x: 0.84, y: 0.44, z, type: "cut" });
        pts.push({ x: -0.84, y: 0.44, z, type: "cut" });
        pts.push({ x: -0.84, y: -0.44, z, type: "cut" });
      }
      pts.push({ x: -0.84, y: -0.44, z: safeZ, type: "rapid" });
    }
  } else if (params.strategy === "model_area_clearance") {
    // Pocket & tenon roughing on timber beam
    const zCount = Math.min(6, Math.max(1, Math.ceil(depth / Math.max(2, params.stepdownMm))));
    const loops = Math.min(5, Math.max(2, Math.round(28 / Math.max(2, params.stepoverMm))));
    for (let zi = 1; zi <= zCount; zi++) {
      const z = -Math.min(depth, (zi / zCount) * depth);
      const prevZ = zi === 1 ? 2 : -(((zi - 1) / zCount) * depth);
      pts.push({ x: 0, y: 0, z: safeZ, type: "rapid" });
      pts.push({ x: 0, y: 0, z: prevZ + 2, type: "rapid" });
      const rampSpan = Math.min(0.32, Math.max(0.1, 0.22 / Math.max(1, params.rampAngleDeg * 0.25)));
      pts.push({ x: rampSpan, y: 0.08, z: (prevZ + z) / 2, type: "lead" });
      pts.push({ x: 0, y: 0.12, z, type: "lead" });

      const maxX = params.protectPlanedSides ? 0.42 : 0.76;
      const maxY = params.protectPlanedSides ? 0.28 : 0.4;
      for (let li = 1; li <= loops; li++) {
        const f = li / loops;
        pts.push({ x: -maxX * f, y: -maxY * f, z, type: "cut" });
        pts.push({ x: maxX * f, y: -maxY * f, z, type: "cut" });
        pts.push({ x: maxX * f, y: maxY * f, z, type: "cut" });
        pts.push({ x: -maxX * f, y: maxY * f, z, type: "cut" });
        pts.push({ x: -maxX * f, y: -maxY * f, z, type: "cut" });
      }
      if (params.linkMode === "safe") {
        pts.push({ x: -maxX, y: -maxY, z: safeZ, type: "rapid" });
      }
    }
    pts.push({ x: 0, y: 0, z: safeZ, type: "rapid" });
  } else if (params.strategy === "constant_z") {
    const zCount = Math.min(10, Math.max(3, Math.ceil(depth / Math.max(0.8, params.stepdownMm * 1.5))));
    for (let zi = 1; zi <= zCount; zi++) {
      const frac = zi / zCount;
      const z = -frac * depth;
      if (params.protectPlanedSides) {
        for (const side of [-1, 1]) {
          const x = side * (0.82 - frac * 0.08);
          if (zi === 1 || params.linkMode === "safe") {
            pts.push({ x: x + side * 0.08, y: -0.52, z: safeZ, type: "rapid" });
          }
          pts.push({ x: x + side * 0.07, y: -0.5, z, type: "lead" });
          pts.push({ x, y: -0.44, z, type: "cut" });
          pts.push({ x, y: 0.44, z, type: "cut" });
          pts.push({ x: x + side * 0.07, y: 0.5, z, type: "lead" });
        }
      } else {
        const rx = 0.82 - frac * 0.08;
        const ry = 0.44 - frac * 0.04;
        if (zi === 1 || params.linkMode === "safe") {
          pts.push({ x: -rx, y: 0, z: safeZ, type: "rapid" });
        }
        pts.push({ x: -rx, y: -ry, z, type: "cut" });
        pts.push({ x: rx, y: -ry, z, type: "cut" });
        pts.push({ x: rx, y: ry, z, type: "cut" });
        pts.push({ x: -rx, y: ry, z, type: "cut" });
        pts.push({ x: -rx, y: 0, z, type: "cut" });
      }
    }
    pts.push({ x: 0.85, y: 0, z: safeZ, type: "rapid" });
  } else if (params.strategy === "steep_shallow") {
    // 5-axis tilted endface & curved contour finishing
    const passCount = Math.min(10, Math.max(4, Math.round(12 / Math.max(0.6, params.stepoverMm))));
    for (const side of [-1, 1]) {
      pts.push({ x: side * 0.86, y: -0.5, z: safeZ, type: "rapid" });
      for (let i = 0; i <= passCount; i++) {
        const y = -0.44 + (i / passCount) * 0.88;
        const zTop = 0;
        const zBot = -depth;
        const xTop = side * 0.72;
        const xBot = side * 0.84;
        if (i % 2 === 0) {
          pts.push({ x: xTop, y, z: zTop, type: i === 0 ? "lead" : "cut" });
          pts.push({ x: xBot, y, z: zBot, type: "cut" });
        } else {
          pts.push({ x: xBot, y, z: zBot, type: "cut" });
          pts.push({ x: xTop, y, z: zTop, type: "cut" });
        }
      }
      pts.push({ x: side * 0.86, y: 0.5, z: safeZ, type: "rapid" });
    }
    if (!params.protectPlanedSides) {
      // Also sweep shallow top crown
      for (let i = 0; i <= 6; i++) {
        const y = -0.36 + (i / 6) * 0.72;
        pts.push({ x: i % 2 === 0 ? -0.65 : 0.65, y, z: 0, type: "cut" });
        pts.push({ x: i % 2 === 0 ? 0.65 : -0.65, y, z: 0, type: "cut" });
      }
      pts.push({ x: 0.65, y: 0.36, z: safeZ, type: "rapid" });
    }
  } else {
    // rotary_4axis: Helical spiral along rotary X-axis
    const turns = Math.min(28, Math.max(8, Math.round(36 / Math.max(0.6, params.stepoverMm))));
    pts.push({ x: -0.58, y: 0, z: safeZ, type: "rapid" });
    pts.push({ x: -0.58, y: 0, z: 2, type: "lead" });
    const stepsPerTurn = 8;
    const total = turns * stepsPerTurn;
    for (let i = 0; i <= total; i++) {
      const t = i / total;
      const x = -0.58 + t * 1.16;
      const angle = t * turns * Math.PI * 2;
      // Profile radius varies smoothly like a turned table leg
      const profileMod = 0.24 + 0.08 * Math.sin(t * Math.PI * 3);
      const y = Math.sin(angle) * profileMod;
      const z = -16 + Math.cos(angle) * (profileMod * 36);
      pts.push({ x, y, z, type: "cut" });
    }
    pts.push({ x: 0.58, y: 0, z: safeZ, type: "rapid" });
  }

  return pts;
}

export const ToolpathSimulator: React.FC<ToolpathSimulatorProps> = ({
  mode,
  params,
  onChangeParams,
  solvedExerciseIds,
  onSolveExercise,
  onAskAssistant,
}) => {
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>(
    PRACTICAL_EXERCISES[0].id
  );
  const [evaluationResults, setEvaluationResults] = useState<
    ExerciseCheckResult[] | null
  >(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [simProgress, setSimProgress] = useState<number>(0.32);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [viewLayout, setViewLayout] = useState<"combined" | "xy" | "xz">(
    "combined"
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeExercise: PracticalExercise =
    PRACTICAL_EXERCISES.find((e) => e.id === selectedExerciseId) ??
    PRACTICAL_EXERCISES[0];

  const metrics: ComputedMetrics = useMemo(
    () => computeCamMetrics(params),
    [params]
  );
  const pathPoints = useMemo(() => generateToolpathPoints(params), [params]);

  const handleLoadExercise = (ex: PracticalExercise) => {
    setSelectedExerciseId(ex.id);
    onChangeParams({ ...ex.initialParams });
    setEvaluationResults(null);
    setSimProgress(0.25);
  };

  const handleEvaluateExercise = () => {
    const results = activeExercise.evaluate(params, metrics);
    setEvaluationResults(results);
    if (results.every((r) => r.passed)) {
      onSolveExercise(activeExercise.id);
    }
  };

  // Animation loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      setSimProgress((prev) => {
        const next = prev + dt * 0.08 * speedMultiplier;
        return next > 1 ? 0 : next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speedMultiplier]);

  // Draw Toolpath Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;

    ctx.fillStyle = "#0B1120";
    ctx.fillRect(0, 0, w, h);

    // CAD grid
    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;
    for (let gx = 0; gx < w; gx += 28) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy < h; gy += 28) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    const totalSegs = Math.max(1, pathPoints.length - 1);
    const exactIdx = simProgress * totalSegs;
    const idx0 = Math.min(totalSegs - 1, Math.floor(exactIdx));
    const frac = exactIdx - idx0;
    const p0 = pathPoints[idx0] ?? { x: 0, y: 0, z: 0, type: "rapid" };
    const p1 = pathPoints[idx0 + 1] ?? p0;
    const toolX = p0.x + (p1.x - p0.x) * frac;
    const toolY = p0.y + (p1.y - p0.y) * frac;
    const toolZ = p0.z + (p1.z - p0.z) * frac;

    const tool = TOOLS[params.toolId];

    // XY View
    const drawXYView = (bx: number, by: number, bw: number, bh: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, bw, bh);
      ctx.clip();

      ctx.fillStyle = "#94A3B8";
      ctx.font = "500 11px 'IBM Plex Mono', monospace";
      ctx.fillText("XY-DRAUFSICHT (HOLZLATTE & SPANNMITTEL)", bx + 14, by + 22);

      const cx = bx + bw / 2;
      const cy = by + bh / 2 + 8;
      const scaleX = bw * 0.42;
      const scaleY = bh * 0.34;

      if (params.setupType === "rotary_axis") {
        // Draw Rotary Chuck + Tailstock + Turned Blank
        ctx.fillStyle = "#334155";
        ctx.fillRect(cx - scaleX * 0.92, cy - scaleY * 0.55, scaleX * 0.24, scaleY * 1.1);
        ctx.strokeStyle = "#94A3B8";
        ctx.strokeRect(cx - scaleX * 0.92, cy - scaleY * 0.55, scaleX * 0.24, scaleY * 1.1);
        ctx.fillStyle = "#CBD5E1";
        ctx.font = "500 10px 'IBM Plex Mono', monospace";
        ctx.fillText("Futter", cx - scaleX * 0.9, cy - scaleY * 0.65);

        // Tailstock
        ctx.fillStyle = "#334155";
        ctx.beginPath();
        ctx.moveTo(cx + scaleX * 0.65, cy);
        ctx.lineTo(cx + scaleX * 0.85, cy - scaleY * 0.3);
        ctx.lineTo(cx + scaleX * 0.85, cy + scaleY * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Timber blank in rotary
        ctx.fillStyle = "rgba(180, 130, 75, 0.22)";
        ctx.fillRect(cx - scaleX * 0.66, cy - scaleY * 0.34, scaleX * 1.3, scaleY * 0.68);
        ctx.strokeStyle = "#D97706";
        ctx.strokeRect(cx - scaleX * 0.66, cy - scaleY * 0.34, scaleX * 1.3, scaleY * 0.68);
      } else {
        // Timber Beam (Holzlatte)
        const beamW = scaleX * 1.56;
        const beamH = scaleY * 0.88;
        ctx.fillStyle = "rgba(180, 130, 75, 0.16)";
        ctx.fillRect(cx - beamW / 2, cy - beamH / 2, beamW, beamH);

        // Planed longitudinal edges (top and bottom in XY)
        ctx.strokeStyle = params.protectPlanedSides ? "#F59E0B" : "#64748B";
        ctx.lineWidth = params.protectPlanedSides ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - beamW / 2, cy - beamH / 2);
        ctx.lineTo(cx + beamW / 2, cy - beamH / 2);
        ctx.moveTo(cx - beamW / 2, cy + beamH / 2);
        ctx.lineTo(cx + beamW / 2, cy + beamH / 2);
        ctx.stroke();

        // End faces (Stirnseiten)
        ctx.strokeStyle = "#22D3EE";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - beamW / 2, cy - beamH / 2);
        ctx.lineTo(cx - beamW / 2, cy + beamH / 2);
        ctx.moveTo(cx + beamW / 2, cy - beamH / 2);
        ctx.lineTo(cx + beamW / 2, cy + beamH / 2);
        ctx.stroke();

        ctx.fillStyle = params.protectPlanedSides ? "#FCD34D" : "#94A3B8";
        ctx.font = "500 10px 'IBM Plex Mono', monospace";
        ctx.fillText(
          params.protectPlanedSides
            ? "Gehobelte Längsseite (GESCHÜTZT)"
            : "Längsseite (ungeschützt)",
          cx - beamW / 2 + 8,
          cy - beamH / 2 - 8
        );

        // Raised vacuum pods under beam
        if (params.setupType === "vacuum_pods") {
          for (const px of [-0.36, 0.36]) {
            ctx.strokeStyle = "#38BDF8";
            ctx.fillStyle = "rgba(56, 189, 248, 0.12)";
            ctx.lineWidth = 1.4;
            ctx.fillRect(cx + px * scaleX - 24, cy - 22, 48, 44);
            ctx.strokeRect(cx + px * scaleX - 24, cy - 22, 48, 44);
          }
        }

        // 4 Pneumatic positioning pins
        if (params.setupType === "nesting_pins") {
          const pinCoords = [
            { x: cx - beamW / 2 - 8, y: cy - beamH * 0.25 },
            { x: cx + beamW / 2 + 8, y: cy - beamH * 0.25 },
            { x: cx - beamW * 0.28, y: cy + beamH / 2 + 8 },
            { x: cx + beamW * 0.28, y: cy + beamH / 2 + 8 },
          ];
          pinCoords.forEach((pin) => {
            ctx.beginPath();
            ctx.arc(pin.x, pin.y, 5, 0, Math.PI * 2);
            ctx.fillStyle = params.pinsRetracted
              ? "rgba(16, 185, 129, 0.35)"
              : "#EF4444";
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = params.pinsRetracted ? "#34D399" : "#FCA5A5";
            ctx.stroke();
          });
          ctx.fillStyle = params.pinsRetracted ? "#6EE7B7" : "#FCA5A5";
          ctx.font = "500 10px 'IBM Plex Mono', monospace";
          ctx.fillText(
            params.pinsRetracted
              ? "4 Pins: abgesenkt"
              : "WARNUNG: 4 Pins ausgefahren!",
            cx - beamW / 2,
            cy + beamH / 2 + 28
          );
        }
      }

      // Toolpath in XY
      for (let i = 0; i < pathPoints.length - 1; i++) {
        const a = pathPoints[i];
        const b = pathPoints[i + 1];
        const ax = cx + a.x * scaleX;
        const ay = cy + a.y * scaleY;
        const bxPt = cx + b.x * scaleX;
        const byPt = cy + b.y * scaleY;

        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bxPt, byPt);
        const isVisited = i <= idx0;
        if (b.type === "rapid") {
          ctx.strokeStyle = isVisited ? "#EF4444" : "rgba(239, 68, 68, 0.35)";
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.2;
        } else if (b.type === "lead") {
          ctx.strokeStyle = isVisited ? "#22D3EE" : "rgba(34, 211, 238, 0.5)";
          ctx.setLineDash([]);
          ctx.lineWidth = 1.6;
        } else {
          ctx.strokeStyle = isVisited ? "#10B981" : "rgba(16, 185, 129, 0.42)";
          ctx.setLineDash([]);
          ctx.lineWidth = isVisited ? 1.9 : 1.3;
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Active cutter circle
      const cutterPxX = cx + toolX * scaleX;
      const cutterPxY = cy + toolY * scaleY;
      const cutterRadiusPx = Math.max(5, (tool.diameterMm / 16) * 10);
      ctx.beginPath();
      ctx.arc(cutterPxX, cutterPxY, cutterRadiusPx, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#38BDF8";
      ctx.stroke();

      ctx.restore();
    };

    // XZ Cross-section View
    const drawXZView = (bx: number, by: number, bw: number, bh: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, bw, bh);
      ctx.clip();

      ctx.fillStyle = "#94A3B8";
      ctx.font = "500 11px 'IBM Plex Mono', monospace";
      ctx.fillText(
        "XZ-PROFILSCHNITT (SPANNTECHNIK & 5-ACHS-FREIGANG)",
        bx + 14,
        by + 22
      );

      const cx = bx + bw / 2;
      const partTopY =
        params.setupType === "nesting_pins" ? by + bh * 0.52 : by + bh * 0.44;
      const pxPerMmZ = (bh * 0.34) / 36;
      const halfWidthPx = bw * 0.38;

      const mapX = (nx: number) => cx + nx * halfWidthPx;
      const mapZ = (zMm: number) => partTopY - zMm * pxPerMmZ;

      // Safe Z line
      const safeZY = mapZ(Math.min(45, params.safeZMm));
      ctx.strokeStyle = "rgba(239, 68, 68, 0.65)";
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(bx + 16, safeZY);
      ctx.lineTo(bx + bw - 16, safeZY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#FCA5A5";
      ctx.font = "500 10px 'IBM Plex Mono', monospace";
      ctx.fillText(`Sicherer Z (+${params.safeZMm} mm)`, bx + 18, safeZY - 5);

      const partBottomY = mapZ(-32);

      // Setup-specific fixture rendering
      if (params.setupType === "vacuum_pods") {
        // Raised vacuum pods (+65mm visually scaled below timber)
        const podH = 44;
        const tableY = partBottomY + podH;
        // Nesting table
        ctx.fillStyle = "#1E293B";
        ctx.fillRect(bx + 16, tableY, bw - 32, 14);
        ctx.strokeStyle = "#475569";
        ctx.strokeRect(bx + 16, tableY, bw - 32, 14);
        // Pods
        for (const px of [-0.36, 0.36]) {
          ctx.fillStyle = "#0F172A";
          ctx.strokeStyle = "#38BDF8";
          ctx.lineWidth = 1.5;
          ctx.fillRect(mapX(px) - 22, partBottomY, 44, podH);
          ctx.strokeRect(mapX(px) - 22, partBottomY, 44, podH);
        }
        ctx.fillStyle = "#7DD3FC";
        ctx.font = "500 10px 'IBM Plex Mono', monospace";
        ctx.fillText("Erhöhte Sauger (+65 mm)", cx - 64, tableY - 10);
      } else if (params.setupType === "nesting_pins") {
        // Nesting table directly under timber
        ctx.fillStyle = "#1E293B";
        ctx.fillRect(bx + 16, partBottomY, bw - 32, 16);
        ctx.strokeStyle = "#475569";
        ctx.strokeRect(bx + 16, partBottomY, bw - 32, 16);
        // Pneumatic pins at ends
        for (const px of [-0.84, 0.84]) {
          const pinTop = params.pinsRetracted ? partBottomY : partTopY - 4;
          ctx.fillStyle = params.pinsRetracted ? "#10B981" : "#EF4444";
          ctx.fillRect(
            mapX(px) - 4,
            pinTop,
            8,
            partBottomY - pinTop + 6
          );
        }
      } else {
        // Rotary axis centerline + chuck/tailstock
        const centerY = mapZ(-16);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.5)";
        ctx.setLineDash([8, 4]);
        ctx.beginPath();
        ctx.moveTo(bx + 16, centerY);
        ctx.lineTo(bx + bw - 16, centerY);
        ctx.stroke();
        ctx.setLineDash([]);
        // Chuck left
        ctx.fillStyle = "#334155";
        ctx.fillRect(mapX(-0.92), centerY - 26, halfWidthPx * 0.24, 52);
        ctx.strokeStyle = "#94A3B8";
        ctx.strokeRect(mapX(-0.92), centerY - 26, halfWidthPx * 0.24, 52);
      }

      // Timber beam in XZ
      const xLeft = params.setupType === "rotary_axis" ? mapX(-0.66) : mapX(-0.78);
      const xRight = params.setupType === "rotary_axis" ? mapX(0.64) : mapX(0.78);
      ctx.fillStyle = "rgba(180, 130, 75, 0.22)";
      ctx.fillRect(xLeft, partTopY, xRight - xLeft, partBottomY - partTopY);
      ctx.strokeStyle = "#D97706";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(xLeft, partTopY, xRight - xLeft, partBottomY - partTopY);

      // Highlight Stirnseiten in XZ
      ctx.strokeStyle = "#22D3EE";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(xLeft, partTopY);
      ctx.lineTo(xLeft, partBottomY);
      ctx.moveTo(xRight, partTopY);
      ctx.lineTo(xRight, partBottomY);
      ctx.stroke();

      // XZ Toolpath projection
      for (let i = 0; i < pathPoints.length - 1; i++) {
        const a = pathPoints[i];
        const b = pathPoints[i + 1];
        ctx.beginPath();
        ctx.moveTo(mapX(a.x), mapZ(Math.min(45, a.z)));
        ctx.lineTo(mapX(b.x), mapZ(Math.min(45, b.z)));
        if (b.type === "rapid") {
          ctx.strokeStyle = "rgba(239, 68, 68, 0.45)";
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1;
        } else if (b.type === "lead") {
          ctx.strokeStyle = "#22D3EE";
          ctx.setLineDash([]);
          ctx.lineWidth = 1.4;
        } else {
          ctx.strokeStyle = "rgba(16, 185, 129, 0.6)";
          ctx.setLineDash([]);
          ctx.lineWidth = 1.3;
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw Tool + Tilted 5-Axis Holder Assembly at toolX, toolZ
      const tx = mapX(toolX);
      const tz = mapZ(Math.min(45, toolZ));
      const tiltRad =
        ((toolX < 0 ? -1 : 1) * params.tiltAngleDeg * Math.PI) / 180;
      const cutterHalfW = Math.max(4, (tool.diameterMm / 16) * 8);
      const overhangPx = params.holderOverhangMm * pxPerMmZ;
      const flutePx = Math.min(tool.fluteLengthMm, params.holderOverhangMm) * pxPerMmZ;

      ctx.save();
      ctx.translate(tx, tz);
      ctx.rotate(tiltRad);

      // Flute
      ctx.fillStyle = "#38BDF8";
      ctx.fillRect(-cutterHalfW, -flutePx, cutterHalfW * 2, flutePx);

      // Shank
      if (overhangPx > flutePx) {
        ctx.fillStyle = "#94A3B8";
        ctx.fillRect(
          -cutterHalfW * 0.85,
          -overhangPx,
          cutterHalfW * 1.7,
          overhangPx - flutePx
        );
      }

      // Holder nut / HSK cone
      const holderW = cutterHalfW * 3.2;
      ctx.fillStyle = metrics.collisionRisk ? "#EF4444" : "#475569";
      ctx.strokeStyle = metrics.collisionRisk ? "#FCA5A5" : "#CBD5E1";
      ctx.lineWidth = 1.4;
      ctx.fillRect(-holderW * 0.7, -overhangPx - 16, holderW * 1.4, 16);
      ctx.strokeRect(-holderW * 0.7, -overhangPx - 16, holderW * 1.4, 16);
      ctx.fillRect(-holderW, -overhangPx - 36, holderW * 2, 20);
      ctx.strokeRect(-holderW, -overhangPx - 36, holderW * 2, 20);

      ctx.restore();

      // Bottom status readout on XZ
      ctx.fillStyle = metrics.collisionRisk || metrics.pinCrashRisk ? "#FCA5A5" : "#94A3B8";
      ctx.font = "500 10px 'IBM Plex Mono', monospace";
      ctx.fillText(
        `Auskragung: ${params.holderOverhangMm} mm · Neigung: ${params.tiltAngleDeg}° · Bauteilhöhe: 32 mm`,
        bx + 14,
        by + bh - 12
      );

      ctx.restore();
    };

    if (viewLayout === "combined") {
      const splitX = Math.round(w * 0.5);
      drawXYView(0, 0, splitX, h);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, h);
      ctx.stroke();
      drawXZView(splitX, 0, w - splitX, h);
    } else if (viewLayout === "xy") {
      drawXYView(0, 0, w, h);
    } else {
      drawXZView(0, 0, w, h);
    }
  }, [
    pathPoints,
    simProgress,
    params,
    metrics.collisionRisk,
    metrics.pinCrashRisk,
    viewLayout,
  ]);

  const updateParam = <K extends keyof SimulatorParams>(
    key: K,
    value: SimulatorParams[K]
  ) => {
    onChangeParams({ ...params, [key]: value });
  };

  const activeStrategySpec = STRATEGIES[params.strategy];
  const activeToolSpec = TOOLS[params.toolId];
  const activeSetupSpec = SETUPS[params.setupType];

  const contextSummary = `Aufspannung: ${activeSetupSpec.name}, Pins abgesenkt: ${params.pinsRetracted ? "Ja" : "Nein"}, Gehobelte Längsseiten geschützt: ${params.protectPlanedSides ? "Ja" : "Nein"}, Strategie: ${activeStrategySpec.name}, Werkzeug: ${activeToolSpec.name}, RTCP-Neigung (F01-610MA-E-5-SEP): ${params.tiltAngleDeg}°, Aufmaß: ${params.thicknessMm} mm, Zustellung Z: ${params.stepdownMm} mm, Bahnabstand XY: ${params.stepoverMm} mm, Safe-Z: +${params.safeZMm} mm, Auskraglänge: ${params.holderOverhangMm} mm`;

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8 space-y-6">
      {mode === "exercises" && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                Praxis-Übungen: 5-Achs Syntec Holzbearbeitung & Drehapparat
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Trainieren Sie reale Spann- und Stirnseiten-Aufgaben für Nestingtisch, 4 Anschlagpins, Sauger und Drehapparat.
              </p>
            </div>
            <div className="font-mono text-xs font-medium text-slate-600 tabular-nums">
              Gelöst: {solvedExerciseIds.length} / {PRACTICAL_EXERCISES.length} Aufgaben
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {PRACTICAL_EXERCISES.map((ex) => {
              const selected = ex.id === activeExercise.id;
              const solved = solvedExerciseIds.includes(ex.id);
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => handleLoadExercise(ex)}
                  className={`text-left rounded-lg border p-3.5 transition-colors ${
                    selected
                      ? "border-sky-600 bg-sky-50/70"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono">
                      {ex.number} · {ex.difficulty}
                    </span>
                    {solved && (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Gelöst
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-sm font-semibold text-slate-900 line-clamp-1">
                    {ex.title}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Zone: Canvas Stage */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <div className="text-xs text-slate-500 font-mono">
                  {activeSetupSpec.shortName} · {activeStrategySpec.ribbonPath}
                </div>
                <div className="text-sm font-semibold text-slate-900">
                  {activeStrategySpec.name} · {activeToolSpec.name}
                </div>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
                {(
                  [
                    { id: "combined", label: "Kombiniert" },
                    { id: "xy", label: "XY-Draufsicht" },
                    { id: "xz", label: "XZ-Schnitt" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setViewLayout(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      viewLayout === tab.id
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative h-[430px] w-full bg-[#0B1120]">
              <canvas
                ref={canvasRef}
                className="block h-full w-full"
                aria-label="Interaktive PowerMill Holz-Werkzeugweg-Simulation"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 bg-white px-4 py-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-4 rounded-xs bg-emerald-500 inline-block" />
                  Schnittbahn (G1)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-4 rounded-xs bg-cyan-400 inline-block" />
                  An-/Abfahren & Stirn
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-red-500 inline-block" />
                  Eilgang (G0)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-4 rounded-xs bg-amber-500 inline-block" />
                  Gehobelte Seite (Schutz)
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Simulieren
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setSimProgress((p) => (p + 0.08 > 1 ? 0 : p + 0.08));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  Schritt
                </button>
                <button
                  type="button"
                  onClick={() => setSimProgress(0)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setSpeedMultiplier((s) => (s === 1 ? 2.5 : 1))}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs font-medium text-slate-700 hover:bg-slate-100 tabular-nums"
                >
                  {speedMultiplier === 1 ? "1×" : "2,5×"}
                </button>
              </div>
            </div>
          </div>

          {/* Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-xs text-slate-500">Bahnlänge gesamt</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {metrics.pathLengthMm.toLocaleString("de-DE")} mm
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-xs text-slate-500">Z-Ebenen</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {metrics.zSlices}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-xs text-slate-500">Max. Kammhöhe h</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {metrics.cuspHeightMm.toFixed(4)} mm
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-xs text-slate-500">Zeitspanvolumen Q</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {metrics.mrrCm3Min.toFixed(1)} cm³/min
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-xs text-slate-500">Laufzeit (ca.)</div>
              <div className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
                {metrics.estimatedMinutes.toFixed(1)} Min.
              </div>
            </div>
          </div>

          {/* Real-time Engineering Warnings */}
          {metrics.warnings.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  Maschinen- & Kollisionshinweise ({metrics.warnings.length})
                </span>
              </div>
              <ul className="space-y-1 text-xs leading-relaxed text-amber-900 ml-6 list-disc">
                {metrics.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs font-medium text-emerald-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>
                Syntec 5-Achs-Prüfung bestanden: Spanntechnik kollisionsfrei, gehobelte Längsseiten geschützt und sichere Schnittaufteilung.
              </span>
            </div>
          )}

          {mode === "exercises" && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="text-xs font-mono text-slate-500">
                    {activeExercise.number} · Holzart: {activeExercise.material} ·{" "}
                    {activeExercise.difficulty}
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-slate-900">
                    {activeExercise.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleEvaluateExercise}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Werkzeugweg prüfen & auswerten
                </button>
              </div>

              <p className="text-sm leading-relaxed text-slate-700">
                {activeExercise.brief}
              </p>

              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                <div className="text-xs font-semibold text-slate-900 mb-2">
                  Zielvorgaben laut Arbeitsauftrag
                </div>
                <ul className="space-y-1 text-xs text-slate-700 list-disc ml-4">
                  {activeExercise.targetSpecs.map((spec, idx) => (
                    <li key={idx}>{spec}</li>
                  ))}
                </ul>
              </div>

              {evaluationResults && (
                <div className="space-y-2 pt-2">
                  <div className="text-xs font-semibold text-slate-900">
                    Auswertungsergebnis
                  </div>
                  {evaluationResults.map((res, idx) => (
                    <div
                      key={idx}
                      className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                        res.passed
                          ? "border-emerald-200 bg-emerald-50/60 text-emerald-950"
                          : "border-red-200 bg-red-50/60 text-red-950"
                      }`}
                    >
                      {res.passed ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <span className="font-semibold">{res.label}: </span>
                        <span>{res.detail}</span>
                      </div>
                    </div>
                  ))}

                  {evaluationResults.every((r) => r.passed) && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <span className="text-xs font-semibold text-emerald-700">
                        Alle Kriterien erfüllt — Aufgabe erfolgreich abgeschlossen!
                      </span>
                      {PRACTICAL_EXERCISES.findIndex(
                        (e) => e.id === activeExercise.id
                      ) <
                        PRACTICAL_EXERCISES.length - 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextIdx =
                              PRACTICAL_EXERCISES.findIndex(
                                (e) => e.id === activeExercise.id
                              ) + 1;
                            handleLoadExercise(PRACTICAL_EXERCISES[nextIdx]);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                        >
                          Nächste Übung laden
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right Zone: Parameter Deck */}
        <aside className="lg:col-span-5 xl:col-span-4 rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Syntec 5-Achs Setup & PowerMill-Parameter
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Wählen Sie Spanntechnik, Längsseitenschutz und Werkzeugwegparameter.
            </p>
          </div>

          <div className="space-y-4">
            {/* Setup Type */}
            <div>
              <label
                htmlFor="sim-setup"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Aufspannung (Nestingtisch / Sauger / Drehapparat)
              </label>
              <select
                id="sim-setup"
                value={params.setupType}
                onChange={(e) =>
                  updateParam("setupType", e.target.value as SetupType)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                {(Object.keys(SETUPS) as SetupType[]).map((id) => (
                  <option key={id} value={id}>
                    {SETUPS[id].name}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                {activeSetupSpec.description}
              </p>
            </div>

            {/* Checkboxes for Planed Sides & 4 Pins */}
            <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              {params.setupType !== "rotary_axis" && (
                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.protectPlanedSides}
                    onChange={(e) =>
                      updateParam("protectPlanedSides", e.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
                  />
                  <span>
                    <strong className="font-semibold">
                      Gehobelte Längsseiten schützen
                    </strong>{" "}
                    (Begrenzung / Komponentendicke sperrt Längsflächen; nur Stirnseiten fräsen)
                  </span>
                </label>
              )}

              {params.setupType === "nesting_pins" && (
                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={params.pinsRetracted}
                    onChange={(e) =>
                      updateParam("pinsRetracted", e.target.checked)
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
                  />
                  <span>
                    <strong className="font-semibold">
                      4 Positionierpins nach Spannen abgesenkt
                    </strong>{" "}
                    (Pneumatik vor Frässtart eingefahren)
                  </span>
                </label>
              )}
            </div>

            {/* Strategy */}
            <div>
              <label
                htmlFor="sim-strategy"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Werkzeugweg-Strategie
              </label>
              <select
                id="sim-strategy"
                value={params.strategy}
                onChange={(e) =>
                  updateParam("strategy", e.target.value as StrategyId)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                {(Object.keys(STRATEGIES) as StrategyId[]).map((id) => (
                  <option key={id} value={id}>
                    {STRATEGIES[id].category}: {STRATEGIES[id].name}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                {activeStrategySpec.summary}
              </p>
            </div>

            {/* Tool */}
            <div>
              <label
                htmlFor="sim-tool"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Holzwerkzeug
              </label>
              <select
                id="sim-tool"
                value={params.toolId}
                onChange={(e) => updateParam("toolId", e.target.value as ToolId)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                {(Object.keys(TOOLS) as ToolId[]).map((id) => (
                  <option key={id} value={id}>
                    {TOOLS[id].name} — {TOOLS[id].powermillType}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                {activeToolSpec.recommendedRole}
              </p>
            </div>
          </div>

          {/* Numeric Sliders */}
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="sl-tolerance" className="font-medium text-slate-700">
                  Toleranz
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {params.toleranceMm.toFixed(3)} mm
                </span>
              </div>
              <input
                id="sl-tolerance"
                type="range"
                min={0.005}
                max={0.12}
                step={0.005}
                value={params.toleranceMm}
                onChange={(e) =>
                  updateParam("toleranceMm", Number(e.target.value))
                }
                className="cam-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="sl-thickness" className="font-medium text-slate-700">
                  Aufmaß (Thickness)
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {params.thicknessMm.toFixed(2)} mm
                </span>
              </div>
              <input
                id="sl-thickness"
                type="range"
                min={0}
                max={1.0}
                step={0.05}
                value={params.thicknessMm}
                onChange={(e) =>
                  updateParam("thicknessMm", Number(e.target.value))
                }
                className="cam-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="sl-stepdown" className="font-medium text-slate-700">
                  Stufenschnitt Z (Stepdown a_p)
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {params.stepdownMm.toFixed(1)} mm
                </span>
              </div>
              <input
                id="sl-stepdown"
                type="range"
                min={0.4}
                max={14.0}
                step={0.2}
                value={params.stepdownMm}
                onChange={(e) =>
                  updateParam("stepdownMm", Number(e.target.value))
                }
                className="cam-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="sl-stepover" className="font-medium text-slate-700">
                  Bahnabstand XY (Stepover a_e)
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {params.stepoverMm.toFixed(1)} mm
                </span>
              </div>
              <input
                id="sl-stepover"
                type="range"
                min={0.3}
                max={12.0}
                step={0.2}
                value={params.stepoverMm}
                onChange={(e) =>
                  updateParam("stepoverMm", Number(e.target.value))
                }
                className="cam-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="sl-tilt" className="font-medium text-slate-700">
                  5-Achs Werkzeugneigung (RTCP / Anstellung)
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {params.tiltAngleDeg}°
                </span>
              </div>
              <input
                id="sl-tilt"
                type="range"
                min={0}
                max={45}
                step={5}
                value={params.tiltAngleDeg}
                onChange={(e) =>
                  updateParam("tiltAngleDeg", Number(e.target.value))
                }
                className="cam-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="sl-ramp" className="font-medium text-slate-700">
                  Rampenwinkel (Einfahrt)
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {params.rampAngleDeg.toFixed(1)}°
                </span>
              </div>
              <input
                id="sl-ramp"
                type="range"
                min={1.0}
                max={10.0}
                step={0.5}
                value={params.rampAngleDeg}
                onChange={(e) =>
                  updateParam("rampAngleDeg", Number(e.target.value))
                }
                className="cam-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="sl-safez" className="font-medium text-slate-700">
                  Sicherer Z-Bereich (Safe Z)
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  +{params.safeZMm} mm
                </span>
              </div>
              <input
                id="sl-safez"
                type="range"
                min={5}
                max={55}
                step={1}
                value={params.safeZMm}
                onChange={(e) =>
                  updateParam("safeZMm", Number(e.target.value))
                }
                className="cam-slider w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="sl-overhang" className="font-medium text-slate-700">
                  Werkzeug-Auskraglänge (Halterfreiheit)
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {params.holderOverhangMm} mm
                </span>
              </div>
              <input
                id="sl-overhang"
                type="range"
                min={22}
                max={55}
                step={1}
                value={params.holderOverhangMm}
                onChange={(e) =>
                  updateParam("holderOverhangMm", Number(e.target.value))
                }
                className="cam-slider w-full"
              />
            </div>

            <div>
              <div className="text-xs font-medium text-slate-700 mb-1.5">
                Kurze Verbindungen (Links)
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { id: "on_surface", label: "Auf Fläche" },
                    { id: "skim", label: "Gleitend" },
                    { id: "safe", label: "Sicher" },
                  ] as const
                ).map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => updateParam("linkMode", lm.id as LinkMode)}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      params.linkMode === lm.id
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {lm.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() =>
                onAskAssistant(
                  "Bitte prüfe meine aktuellen PowerMill-Einstellungen für unsere 5-Achs-Syntec-Holzbearbeitung (inkl. Längsseitenschutz, Spanntechnik und Ausrisssicherheit an den Stirnseiten).",
                  contextSummary
                )
              }
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors"
            >
              <MessageSquare className="h-4 w-4 text-sky-600" />
              Einstellungen vom KI-Trainer prüfen lassen
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
