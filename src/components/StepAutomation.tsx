import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileCode2,
  FlipHorizontal2,
  FlipVertical2,
  FolderUp,
  Info,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  ParsedStepModel,
  PowerMillToolType,
  ShopToolEntry,
  SideSlotFeature,
  SpecialFeaturesSummary,
  StepAutomationConfig,
  ThroughHoleFeature,
  ToolRoleKey,
  TopEndPattern,
  TransformOrientation,
  VacuumPod,
  checkHolePodCollisions,
  computeSafePodPositions,
  createDefaultShopTools,
  detectOptimalYOrientation,
  extractFeaturesAfterTransform,
  generateDemoTimberStepText,
  generatePowerMillMacro,
  generatePowerMillToolLibraryMacro,
  generateToolLibraryXml,
  parseStepFileContent,
  parseToolLibraryImport,
  resolveToolsForPart,
  sanitizeWindowsNcPath,
  transformStepSamples,
} from "../utils/stepParser";
import { SimulatorParams } from "../data/powermillCurriculum";

const SHOP_TOOLS_STORAGE_KEY = "iten_holz_powermill_tools_v1";
const USE_SHOP_TOOLS_STORAGE_KEY = "iten_holz_use_shop_tools_v1";

function loadStoredShopTools(): ShopToolEntry[] {
  if (typeof window === "undefined") return createDefaultShopTools();
  try {
    const raw = window.localStorage.getItem(SHOP_TOOLS_STORAGE_KEY);
    if (!raw) return createDefaultShopTools();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore storage parse failure
  }
  return createDefaultShopTools();
}

function loadStoredUseShopTools(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(USE_SHOP_TOOLS_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

const TOOL_TYPE_LABELS: Record<PowerMillToolType, string> = {
  ENDMILL: "Schaftfräser (ENDMILL)",
  TIPRADIUSED: "Radius-Schaftfräser (TIPRADIUSED)",
  BALLNOSED: "Kugelfräser (BALLNOSED)",
  DRILL: "Bohrer (DRILL)",
  TAPERED: "Schwalbenschwanz / Konus (TAPERED)",
  DISC: "Kreissäge / Scheibenfräser (DISC)",
};

const TOOL_ROLE_LABELS: Record<ToolRoleKey, string> = {
  rough_endface: "Stirnseiten-Schruppen (01)",
  finish_endface: "Stirnseiten-Schlichten (02)",
  slot_pocket: "Langlöcher / Taschen (03)",
  drill: "Bohren oben (04)",
  dovetail: "Schwalbenschwanz (05)",
  saw: "Kreissäge / Trennen (06)",
  roller: "Walzenfräser / Hobelkopf (07)",
  custom: "Freies Zusatzwerkzeug",
};

interface StepAutomationProps {
  onOpenInSimulator: (preset: Partial<SimulatorParams>) => void;
  externalStep?: { fileName: string; content: string; nonce: number } | null;
}

function buildInitialDemoState() {
  const demoText = generateDemoTimberStepText();
  const model = parseStepFileContent(
    demoText,
    "Holzlatte_Langloch_Bohrung_Beispiel.stp",
    demoText.length
  );
  const orient = detectOptimalYOrientation(model.rawBounds, model.samplePoints);
  const podHeightMm = 260;
  const transformed = transformStepSamples(model.samplePoints, orient, podHeightMm);
  const features = extractFeaturesAfterTransform(
    model,
    orient,
    transformed.shiftVector,
    transformed.bounds
  );
  const pods = computeSafePodPositions(
    transformed.bounds,
    features.holes,
    podHeightMm,
    "auto"
  );
  return { model, orient, features, pods };
}

export const StepAutomation: React.FC<StepAutomationProps> = ({
  onOpenInSimulator,
  externalStep,
}) => {
  const initialDemo = useMemo(() => buildInitialDemoState(), []);

  const [parsedModel, setParsedModel] = useState<ParsedStepModel | null>(
    initialDemo.model
  );
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedMacro, setCopiedMacro] = useState(false);

  const [orient, setOrient] = useState<TransformOrientation>(initialDemo.orient);
  const [holes, setHoles] = useState<ThroughHoleFeature[]>(
    initialDemo.features.holes
  );
  const [sideSlots, setSideSlots] = useState<SideSlotFeature[]>(
    initialDemo.features.sideSlots
  );
  const [endPattern, setEndPattern] = useState<TopEndPattern | null>(
    initialDemo.features.endPattern
  );
  const [specialFeatures, setSpecialFeatures] =
    useState<SpecialFeaturesSummary | null>(
      initialDemo.features.specialFeatures
    );
  const [pods, setPods] = useState<VacuumPod[]>(initialDemo.pods);

  // Quick-add manual feature inputs
  const [newHoleX, setNewHoleX] = useState("0");
  const [newHoleY, setNewHoleY] = useState("180");
  const [newHoleDia, setNewHoleDia] = useState("10");

  const [newSlotSide, setNewSlotSide] = useState<"links (-X)" | "rechts (+X)">(
    "links (-X)"
  );
  const [newSlotY, setNewSlotY] = useState("0");
  const [newSlotZ, setNewSlotZ] = useState("282.5");
  const [newSlotLen, setNewSlotLen] = useState("80");
  const [newSlotWidth, setNewSlotWidth] = useState("12");
  const [newSlotDepth, setNewSlotDepth] = useState("18");

  const [config, setConfig] = useState<StepAutomationConfig>({
    windowsStepPath: "C:\\CNC\\STEP\\Holzlatte_Langloch_Bohrung_Beispiel.stp",
    windowsProjectSavePath:
      "C:\\CNC\\PowerMill_Projekte\\Holzlatte_Langloch_Bohrung_Beispiel",
    postProcessorPath:
      "D:\\Iten-Holz\\Maschinen\\CNC Uniontech\\PM\\5-AC-RTCP.pmoptz",
    mtdMachinePath:
      "D:\\Iten-Holz\\Maschinen\\CNC Uniontech\\PM\\5-ACHH-MTD-250123\\5-ACHH-MTD-250123.mtd",
    importMtdForSimulation: true,
    createNcProgram: true,
    writeNcFileImmediately: false,
    windowsNcOutputPath:
      "D:\\Iten-Holz\\NC-Programme\\Holzlatte_Langloch_Bohrung_Beispiel.nc",
    podHeightMm: 260,
    podCountMode: "auto",
    workplaneAtPartTop: false,
    endfaceAllowanceMm: 4.0,
    protectPlanedSides: true,
    skipTopBottomEdgeRadii: true,
    includeEndfaceRoughing: true,
    includeEndfaceFinishing: true,
    includeTopEndPattern: true,
    includeTopPockets: true,
    includeSideSlots: true,
    includeThroughHoles: true,
    includeDovetails: true,
    includeSawCuts: true,
    includeCurvedBlockRoller: true,
    safeZAbovePartMm: 30,
    spindleRpm: 18000,
    feedCutMmMin: 5500,
    stepdownMm: 6.0,
    endfaceRoughPasses: 2,
    endfaceFinishPasses: 1,
    drillBreakthroughMm: 2.0,
  });

  const [shopTools, setShopTools] = useState<ShopToolEntry[]>(() =>
    loadStoredShopTools()
  );
  const [useShopTools, setUseShopTools] = useState<boolean>(() =>
    loadStoredUseShopTools()
  );
  const [isToolEditorOpen, setIsToolEditorOpen] = useState(false);
  const [toolFeedback, setToolFeedback] = useState<string | null>(null);
  const toolImportInputRef = useRef<HTMLInputElement | null>(null);

  const [draftToolNumber, setDraftToolNumber] = useState("8");
  const [draftName, setDraftName] = useState("VHW_Kompressionsfraeser_D16");
  const [draftType, setDraftType] = useState<PowerMillToolType>("ENDMILL");
  const [draftRoleKey, setDraftRoleKey] = useState<ToolRoleKey>("finish_endface");
  const [draftDia, setDraftDia] = useState("16");
  const [draftFlute, setDraftFlute] = useState("55");
  const [draftOverhang, setDraftOverhang] = useState("70");
  const [draftTipRadius, setDraftTipRadius] = useState("1");
  const [draftThickness, setDraftThickness] = useState("3.2");
  const [draftTaperAngle, setDraftTaperAngle] = useState("15");
  const [draftNote, setDraftNote] = useState("Eigenes Shop-Werkzeug");

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SHOP_TOOLS_STORAGE_KEY,
        JSON.stringify(shopTools)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [shopTools]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        USE_SHOP_TOOLS_STORAGE_KEY,
        String(useShopTools)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [useShopTools]);

  const [showBeforeTransform, setShowBeforeTransform] = useState(false);
  const [camera, setCamera] = useState({
    yawDeg: 38,
    pitchDeg: 28,
    zoom: 1,
    panX: 0,
    panY: 0,
  });
  const [isPointerDragging, setIsPointerDragging] = useState(false);
  const dragStateRef = useRef<{
    mode: "orbit" | "pan";
    startX: number;
    startY: number;
    startYaw: number;
    startPitch: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const transformed = useMemo(() => {
    if (!parsedModel) return null;
    return transformStepSamples(
      parsedModel.samplePoints,
      orient,
      config.podHeightMm
    );
  }, [parsedModel, orient, config.podHeightMm]);

  // Keep pod height synced with slider without resetting pod XY positions
  useEffect(() => {
    setPods((prev) =>
      prev.map((pod) => ({ ...pod, heightMm: config.podHeightMm }))
    );
  }, [config.podHeightMm]);

  const holeCollisions = useMemo(
    () => checkHolePodCollisions(holes, pods),
    [holes, pods]
  );

  const collidingPodNames = useMemo(() => {
    const names = new Set<string>();
    Object.values(holeCollisions).forEach((list) => {
      list.forEach((n) => names.add(n));
    });
    return names;
  }, [holeCollisions]);

  const recommendedTools = useMemo(() => {
    if (!transformed) return [];
    return resolveToolsForPart(
      transformed.bounds,
      holes,
      sideSlots,
      specialFeatures,
      shopTools,
      useShopTools
    );
  }, [transformed, holes, sideSlots, specialFeatures, shopTools, useShopTools]);

  const macroText = useMemo(() => {
    if (!parsedModel || !transformed) return "";
    return generatePowerMillMacro(
      parsedModel,
      orient,
      transformed.bounds,
      config,
      holes,
      sideSlots,
      pods,
      holeCollisions,
      endPattern,
      specialFeatures,
      shopTools,
      useShopTools
    );
  }, [
    parsedModel,
    orient,
    transformed,
    config,
    holes,
    sideSlots,
    pods,
    holeCollisions,
    endPattern,
    specialFeatures,
    shopTools,
    useShopTools,
  ]);

  const syncFeaturesForOrientation = (
    model: ParsedStepModel,
    nextOrient: TransformOrientation,
    podHeight: number
  ) => {
    const tf = transformStepSamples(model.samplePoints, nextOrient, podHeight);
    const extracted = extractFeaturesAfterTransform(
      model,
      nextOrient,
      tf.shiftVector,
      tf.bounds
    );
    setHoles(extracted.holes);
    setSideSlots(extracted.sideSlots);
    setEndPattern(extracted.endPattern);
    setSpecialFeatures(extracted.specialFeatures);
    setPods(
      computeSafePodPositions(
        tf.bounds,
        extracted.holes,
        podHeight,
        config.podCountMode ?? "auto"
      )
    );
  };

  const getMirrorSuffix = (o: TransformOrientation) => {
    if (o.mirrorX && o.mirrorY) return "_SpiegelXY";
    if (o.mirrorX) return "_SpiegelX";
    if (o.mirrorY) return "_SpiegelY";
    return "";
  };

  const updatePathWithMirrorSuffix = (
    rawPath: string,
    suffix: string,
    ext?: string
  ) => {
    if (ext && rawPath.toLowerCase().endsWith(ext.toLowerCase())) {
      const stem = rawPath
        .slice(0, -ext.length)
        .replace(/_Spiegel(?:XY|X|Y)$/i, "");
      return `${stem}${suffix}${ext}`;
    }
    const cleaned = rawPath.replace(/_Spiegel(?:XY|X|Y)$/i, "");
    return `${cleaned}${suffix}`;
  };

  const applyOrientChange = (nextOrient: TransformOrientation) => {
    setOrient(nextOrient);
    if (parsedModel) {
      syncFeaturesForOrientation(parsedModel, nextOrient, config.podHeightMm);
    }
    const suffix = getMirrorSuffix(nextOrient);
    setConfig((c) => ({
      ...c,
      windowsProjectSavePath: updatePathWithMirrorSuffix(
        c.windowsProjectSavePath,
        suffix
      ),
      windowsNcOutputPath: sanitizeWindowsNcPath(
        updatePathWithMirrorSuffix(c.windowsNcOutputPath, suffix, ".nc")
      ),
    }));
  };

  const loadStepText = (fileName: string, text: string, sizeBytes?: number) => {
    setParseError(null);
    try {
      const parsed = parseStepFileContent(
        text,
        fileName,
        sizeBytes ?? text.length
      );
      const autoOrient = detectOptimalYOrientation(
        parsed.rawBounds,
        parsed.samplePoints
      );
      const cleanBase = fileName.replace(/\.[^.]+$/, "");

      setParsedModel(parsed);
      setOrient(autoOrient);
      syncFeaturesForOrientation(parsed, autoOrient, config.podHeightMm);
      setConfig((prev) => ({
        ...prev,
        windowsStepPath: `C:\\CNC\\STEP\\${fileName}`,
        windowsProjectSavePath: `C:\\CNC\\PowerMill_Projekte\\${cleanBase}`,
        windowsNcOutputPath: sanitizeWindowsNcPath(
          `D:\\Iten-Holz\\NC-Programme\\${cleanBase}.nc`
        ),
      }));
    } catch (err: unknown) {
      setParseError(
        err instanceof Error
          ? err.message
          : "Die STEP-Datei konnte nicht eingelesen werden."
      );
    }
  };

  const loadStepFromFile = async (file: File) => {
    try {
      const text = await file.text();
      loadStepText(file.name, text, file.size);
    } catch (err: unknown) {
      setParseError(
        err instanceof Error
          ? err.message
          : "Die STEP-Datei konnte nicht eingelesen werden."
      );
    }
  };

  const lastExternalNonceRef = useRef<number>(0);
  useEffect(() => {
    if (
      externalStep &&
      externalStep.nonce !== lastExternalNonceRef.current
    ) {
      lastExternalNonceRef.current = externalStep.nonce;
      loadStepText(externalStep.fileName, externalStep.content);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalStep]);

  // Render Isometric 3D Preview Canvas (Part, Pods, Through-Holes, Side Langlöcher)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !parsedModel || !transformed) return;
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

    const activeBounds = showBeforeTransform
      ? parsedModel.rawBounds
      : transformed.bounds;
    const activePoints = showBeforeTransform
      ? parsedModel.samplePoints
      : transformed.points;

    const maxSpan = Math.max(
      120,
      activeBounds.sizeX,
      activeBounds.sizeY,
      activeBounds.sizeZ + (showBeforeTransform ? 0 : config.podHeightMm + 40)
    );
    const scale = ((Math.min(w, h) * 0.58) / maxSpan) * camera.zoom;

    const yaw = (camera.yawDeg * Math.PI) / 180;
    const pitch = (camera.pitchDeg * Math.PI) / 180;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const centerX = (activeBounds.minX + activeBounds.maxX) / 2;
    const centerY = (activeBounds.minY + activeBounds.maxY) / 2;
    const centerZ = showBeforeTransform
      ? (activeBounds.minZ + activeBounds.maxZ) / 2
      : (config.podHeightMm + activeBounds.maxZ) / 2;

    const project = (x: number, y: number, z: number) => {
      const dx = x - centerX;
      const dy = y - centerY;
      const dz = z - centerZ;

      const x1 = dx * cosY - dy * sinY;
      const y1 = dx * sinY + dy * cosY;
      const z1 = dz;

      const y2 = y1 * cosP - z1 * sinP;
      const z2 = y1 * sinP + z1 * cosP;

      return {
        sx: w / 2 + camera.panX + x1 * scale,
        sy: h / 2 + camera.panY - z2 * scale + 14,
        depth: y2,
      };
    };

    const drawLine3D = (
      a: [number, number, number],
      b: [number, number, number],
      color: string,
      width = 1.4,
      dashed = false
    ) => {
      const pa = project(a[0], a[1], a[2]);
      const pb = project(b[0], b[1], b[2]);
      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.lineTo(pb.sx, pb.sy);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dashed ? [4, 4] : []);
      ctx.stroke();
      ctx.setLineDash([]);
    };

    const drawBox3D = (
      x0: number,
      x1: number,
      y0: number,
      y1: number,
      z0: number,
      z1: number,
      color: string,
      width = 1.4,
      dashed = false
    ) => {
      drawLine3D([x0, y0, z0], [x1, y0, z0], color, width, dashed);
      drawLine3D([x1, y0, z0], [x1, y1, z0], color, width, dashed);
      drawLine3D([x1, y1, z0], [x0, y1, z0], color, width, dashed);
      drawLine3D([x0, y1, z0], [x0, y0, z0], color, width, dashed);

      drawLine3D([x0, y0, z1], [x1, y0, z1], color, width, dashed);
      drawLine3D([x1, y0, z1], [x1, y1, z1], color, width, dashed);
      drawLine3D([x1, y1, z1], [x0, y1, z1], color, width, dashed);
      drawLine3D([x0, y1, z1], [x0, y0, z1], color, width, dashed);

      drawLine3D([x0, y0, z0], [x0, y0, z1], color, width, dashed);
      drawLine3D([x1, y0, z0], [x1, y0, z1], color, width, dashed);
      drawLine3D([x1, y1, z0], [x1, y1, z1], color, width, dashed);
      drawLine3D([x0, y1, z0], [x0, y1, z1], color, width, dashed);
    };

    // Draw Nesting Table, Vacuum Pods, Side Slots & Through-Holes in Transformed View
    if (!showBeforeTransform) {
      const tblX = Math.max(240, activeBounds.sizeX * 1.5);
      const tblY = Math.max(320, activeBounds.sizeY * 1.15);
      drawBox3D(
        -tblX / 2,
        tblX / 2,
        -tblY / 2,
        tblY / 2,
        -8,
        0,
        "rgba(100, 116, 139, 0.45)",
        1
      );

      // Actual VacuumPods from state
      if (config.podHeightMm > 0) {
        pods.forEach((pod) => {
          const isColliding = collidingPodNames.has(pod.name);
          drawBox3D(
            pod.xCenter - pod.widthX / 2,
            pod.xCenter + pod.widthX / 2,
            pod.yCenter - pod.lengthY / 2,
            pod.yCenter + pod.lengthY / 2,
            0,
            pod.heightMm,
            isColliding ? "#EF4444" : "#38BDF8",
            isColliding ? 2.0 : 1.5
          );
          const lbl = project(pod.xCenter, pod.yCenter, pod.heightMm * 0.45);
          ctx.font = "500 10px 'IBM Plex Mono', monospace";
          ctx.fillStyle = isColliding ? "#FCA5A5" : "#7DD3FC";
          ctx.fillText(pod.name, lbl.sx + 6, lbl.sy);
        });
      }
    }

    // Draw STEP Points (capped dot count for fluid rendering while bounds stay lossless)
    ctx.fillStyle = showBeforeTransform
      ? "rgba(148, 163, 184, 0.75)"
      : "rgba(251, 191, 36, 0.85)";
    const ptStep = Math.max(1, Math.floor(activePoints.length / 2200));
    for (let i = 0; i < activePoints.length; i += ptStep) {
      const pt = activePoints[i];
      const p = project(pt.x, pt.y, pt.z);
      ctx.fillRect(p.sx - 1.5, p.sy - 1.5, 3, 3);
    }

    // Draw Part Bounding Box
    drawBox3D(
      activeBounds.minX,
      activeBounds.maxX,
      activeBounds.minY,
      activeBounds.maxY,
      activeBounds.minZ,
      activeBounds.maxZ,
      showBeforeTransform ? "#94A3B8" : "#F59E0B",
      1.6
    );

    if (!showBeforeTransform) {
      // Stock Block (with Endface Allowance in Y)
      drawBox3D(
        activeBounds.minX,
        activeBounds.maxX,
        activeBounds.minY - config.endfaceAllowanceMm,
        activeBounds.maxY + config.endfaceAllowanceMm,
        activeBounds.minZ,
        activeBounds.maxZ,
        "rgba(34, 211, 238, 0.65)",
        1.3,
        true
      );

      // Draw Lateral Rounded Langlöcher on side faces (capsule perimeter on wall + recessed pocket floor)
      if (config.includeSideSlots) {
        sideSlots.forEach((slot, idx) => {
          const wallX =
            slot.side === "links (-X)" ? activeBounds.minX : activeBounds.maxX;
          const innerX =
            slot.side === "links (-X)"
              ? wallX + Math.min(slot.depthMm, activeBounds.sizeX * 0.48)
              : wallX - Math.min(slot.depthMm, activeBounds.sizeX * 0.48);

          const halfLen = slot.lengthMm / 2;
          const halfWid = slot.widthMm / 2;
          const rArc = Math.min(halfLen, halfWid);
          const buildCapsuleYZ = (xVal: number): [number, number, number][] => {
            const pts: [number, number, number][] = [];
            if (slot.lengthMm >= slot.widthMm) {
              // Horizontal rounded slot (Y-elongated with semicircular Z-ends)
              const cy1 = slot.yCenter - (halfLen - rArc);
              const cy2 = slot.yCenter + (halfLen - rArc);
              for (let s = 0; s <= 6; s++) {
                const a = Math.PI / 2 + (s / 6) * Math.PI;
                pts.push([xVal, cy1 + rArc * Math.cos(a), slot.zCenter + rArc * Math.sin(a)]);
              }
              for (let s = 0; s <= 6; s++) {
                const a = -Math.PI / 2 + (s / 6) * Math.PI;
                pts.push([xVal, cy2 + rArc * Math.cos(a), slot.zCenter + rArc * Math.sin(a)]);
              }
            } else {
              // Vertical rounded slot (Z-elongated)
              const cz1 = slot.zCenter - (halfWid - rArc);
              const cz2 = slot.zCenter + (halfWid - rArc);
              for (let s = 0; s <= 6; s++) {
                const a = Math.PI + (s / 6) * Math.PI;
                pts.push([xVal, slot.yCenter + rArc * Math.cos(a), cz1 + rArc * Math.sin(a)]);
              }
              for (let s = 0; s <= 6; s++) {
                const a = (s / 6) * Math.PI;
                pts.push([xVal, slot.yCenter + rArc * Math.cos(a), cz2 + rArc * Math.sin(a)]);
              }
            }
            return pts;
          };

          const outerLoop = buildCapsuleYZ(wallX);
          const innerLoop = buildCapsuleYZ(innerX);
          const drawLoop3D = (loop: [number, number, number][], lw: number) => {
            if (loop.length < 2) return;
            ctx.beginPath();
            const p0 = project(...loop[0]);
            ctx.moveTo(p0.sx, p0.sy);
            for (let i = 1; i < loop.length; i++) {
              const p = project(...loop[i]);
              ctx.lineTo(p.sx, p.sy);
            }
            ctx.closePath();
            ctx.lineWidth = lw;
            ctx.strokeStyle = "#C084FC";
            ctx.stroke();
          };
          drawLoop3D(outerLoop, 1.9);
          drawLoop3D(innerLoop, 1.2);
          [0, 3, 6, 7, 10, 13].forEach((k) => {
            if (outerLoop[k] && innerLoop[k]) {
              drawLine3D(outerLoop[k], innerLoop[k], "rgba(192, 132, 252, 0.75)", 1.0);
            }
          });

          const lbl = project(wallX, slot.yCenter, slot.zCenter + halfWid + 6);
          ctx.font = "600 10px 'IBM Plex Mono', monospace";
          ctx.fillStyle = "#E9D5FF";
          ctx.fillText(`Langloch ${idx + 1}`, lbl.sx - 24, lbl.sy - 4);
        });
      }

      // Draw Vertical Through-Holes (1:1 scale diameter)
      if (config.includeThroughHoles) {
        holes.forEach((hole, idx) => {
          const hasConflict = Boolean(holeCollisions[hole.id]);
          const topPt = project(hole.x, hole.y, activeBounds.maxZ);
          const botZ =
            hole.isThrough === false && hole.depthMm
              ? Math.max(activeBounds.minZ, activeBounds.maxZ - hole.depthMm)
              : activeBounds.minZ - config.drillBreakthroughMm;
          const color = hasConflict ? "#EF4444" : "#10B981";

          // Drill axis through part (or to blind depth)
          drawLine3D(
            [hole.x, hole.y, activeBounds.maxZ + 10],
            [hole.x, hole.y, botZ],
            color,
            hasConflict ? 2.2 : 1.7,
            true
          );

          // True-scale circle on top face
          const rPx = Math.max(3, (hole.diameterMm / 2) * scale);
          ctx.beginPath();
          ctx.arc(topPt.sx, topPt.sy, rPx, 0, Math.PI * 2);
          ctx.fillStyle = hasConflict
            ? "rgba(239, 68, 68, 0.35)"
            : "rgba(16, 185, 129, 0.3)";
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = color;
          ctx.stroke();

          ctx.font = "600 10px 'IBM Plex Mono', monospace";
          ctx.fillStyle = hasConflict ? "#FCA5A5" : "#6EE7B7";
          ctx.fillText(
            hasConflict
              ? `B${idx + 1} KOLLISION!`
              : `B${idx + 1} Ø${hole.diameterMm}`,
            topPt.sx + rPx + 4,
            topPt.sy - 4
          );
        });
      }

      // Draw Stirnseitige Runden projected flat onto Block Top Face (Z = activeBounds.maxZ)
      if (config.includeTopEndPattern !== false && endPattern) {
        const zTop = activeBounds.maxZ;
        const zBot = activeBounds.minZ;
        const drawProjectedLoop = (
          ptsXY: Array<{ x: number; y: number }>,
          stroke: string,
          lineWidth: number
        ) => {
          if (ptsXY.length < 2) return;
          ctx.beginPath();
          const p0 = project(ptsXY[0].x, ptsXY[0].y, zTop);
          ctx.moveTo(p0.sx, p0.sy);
          for (let i = 1; i < ptsXY.length; i++) {
            const p = project(ptsXY[i].x, ptsXY[i].y, zTop);
            ctx.lineTo(p.sx, p.sy);
          }
          ctx.lineWidth = lineWidth;
          ctx.strokeStyle = stroke;
          ctx.stroke();
        };

        drawProjectedLoop(endPattern.stirnMinYLoop, "rgba(34, 211, 238, 0.72)", 1.9);
        drawProjectedLoop(endPattern.stirnMaxYLoop, "rgba(34, 211, 238, 0.72)", 1.9);

        endPattern.arcs.forEach((arc) => {
          drawProjectedLoop(arc.ptsXY, "#22D3EE", 2.8);
          if (arc.ptsXY.length >= 2) {
            const pStart = arc.ptsXY[0];
            const pEnd = arc.ptsXY[arc.ptsXY.length - 1];
            drawLine3D(
              [pStart.x, pStart.y, zTop],
              [pStart.x, pStart.y, zBot],
              "rgba(34, 211, 238, 0.35)",
              1.0,
              true
            );
            drawLine3D(
              [pEnd.x, pEnd.y, zTop],
              [pEnd.x, pEnd.y, zBot],
              "rgba(34, 211, 238, 0.35)",
              1.0,
              true
            );
          }
        });

        const minYArcs = endPattern.arcs.filter((a) => a.end === "Stirn Y-");
        const maxYArcs = endPattern.arcs.filter((a) => a.end === "Stirn Y+");
        ctx.font = "600 10px 'IBM Plex Mono', monospace";
        ctx.fillStyle = "#67E8F9";

        if (minYArcs.length > 0 || endPattern.stirnMinYLoop.length >= 2) {
          const anchor =
            minYArcs[0]?.ptsXY[Math.floor(minYArcs[0].ptsXY.length / 2)] ??
            endPattern.stirnMinYLoop[Math.floor(endPattern.stirnMinYLoop.length / 2)];
          if (anchor) {
            const lbl = project(anchor.x, anchor.y - 6, zTop + 2);
            const rStr =
              minYArcs.length > 0
                ? ` R${minYArcs[0].radiusMm}`
                : "";
            ctx.fillText(`Muster Y-${rStr}`, lbl.sx - 28, lbl.sy - 6);
          }
        }
        if (maxYArcs.length > 0 || endPattern.stirnMaxYLoop.length >= 2) {
          const anchor =
            maxYArcs[0]?.ptsXY[Math.floor(maxYArcs[0].ptsXY.length / 2)] ??
            endPattern.stirnMaxYLoop[Math.floor(endPattern.stirnMaxYLoop.length / 2)];
          if (anchor) {
            const lbl = project(anchor.x, anchor.y + 6, zTop + 2);
            const rStr =
              maxYArcs.length > 0
                ? ` R${maxYArcs[0].radiusMm}`
                : "";
            ctx.fillText(`Muster Y+${rStr}`, lbl.sx - 28, lbl.sy - 6);
          }
        }
      }
    }

    // Coordinate Triad at Origin (0,0,0)
    const axisLen = maxSpan * 0.16;
    drawLine3D([0, 0, 0], [axisLen, 0, 0], "#EF4444", 2.2);
    drawLine3D([0, 0, 0], [0, axisLen, 0], "#10B981", 2.2);
    drawLine3D([0, 0, 0], [0, 0, axisLen], "#38BDF8", 2.2);

    const pxLabel = project(axisLen * 1.12, 0, 0);
    const pyLabel = project(0, axisLen * 1.12, 0);
    const pzLabel = project(0, 0, axisLen * 1.12);
    ctx.font = "600 11px 'IBM Plex Mono', monospace";
    ctx.fillStyle = "#FCA5A5";
    ctx.fillText("X", pxLabel.sx, pxLabel.sy);
    ctx.fillStyle = "#6EE7B7";
    ctx.fillText("Y (Längs)", pyLabel.sx, pyLabel.sy);
    ctx.fillStyle = "#7DD3FC";
    ctx.fillText("Z", pzLabel.sx, pzLabel.sy);
  }, [
    parsedModel,
    transformed,
    showBeforeTransform,
    config.podHeightMm,
    config.endfaceAllowanceMm,
    config.includeTopEndPattern,
    config.includeSideSlots,
    config.includeThroughHoles,
    config.drillBreakthroughMm,
    camera,
    pods,
    holes,
    sideSlots,
    endPattern,
    holeCollisions,
    collidingPodNames,
  ]);

  // Attach non-passive wheel listener for smooth SketchUp-like cursor zoom without page scroll
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const w = rect.width;
      const h = rect.height;
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;

      setCamera((prev) => {
        const nextZoom = Math.min(8, Math.max(0.35, prev.zoom * factor));
        const ratio = nextZoom / prev.zoom;
        const relX = mx - (w / 2 + prev.panX);
        const relY = my - (h / 2 + prev.panY + 14);
        return {
          ...prev,
          zoom: nextZoom,
          panX: mx - w / 2 - relX * ratio,
          panY: my - h / 2 - 14 - relY * ratio,
        };
      });
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [parsedModel, transformed]);

  const downloadWindows1252Text = (content: string, filename: string) => {
    // Encode as Windows-1252 (ANSI) + CRLF so German PowerMill 2022 reads umlauts (ä, ö, ü, ß) in Windows paths cleanly
    const normalized = content
      .replace(/\r?\n/g, "\r\n")
      .replace(/[—–]/g, "-")
      .replace(/[„“”]/g, '"');
    const bytes = new Uint8Array(normalized.length);
    for (let i = 0; i < normalized.length; i++) {
      const code = normalized.charCodeAt(i);
      bytes[i] = code <= 0xff ? code : 0x3f;
    }
    const blob = new Blob([bytes], { type: "text/plain;charset=windows-1252" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadMacro = () => {
    if (!parsedModel || !macroText) return;
    const baseName = parsedModel.fileName
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]/g, "_");
    const suffix = getMirrorSuffix(orient);
    downloadWindows1252Text(macroText, `${baseName}${suffix}_powermill2022.mac`);
  };

  const handleExportToolsMacro = () => {
    const mac = generatePowerMillToolLibraryMacro(shopTools);
    downloadWindows1252Text(mac, "ItenHolz_Werkzeugbibliothek_PM2022.mac");
    setToolFeedback(
      `${shopTools.length} Werkzeuge als PowerMill-Makro (.mac) exportiert. In PowerMill per Drag & Drop ausführen und mit 'In Werkzeugdatenbank speichern' dauerhaft ablegen.`
    );
  };

  const handleExportToolsXml = () => {
    const xml = generateToolLibraryXml(shopTools);
    const blob = new Blob([xml], { type: "application/xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ItenHolz_Werkzeugbibliothek_PowerMill.xml";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setToolFeedback(
      `${shopTools.length} Werkzeuge als PowerMill-XML (.xml) gespeichert.`
    );
  };

  const handleImportToolsFile = async (file: File) => {
    try {
      const text = await file.text();
      const imported = parseToolLibraryImport(text);
      if (imported.length === 0) {
        setToolFeedback(
          "Keine gültigen Werkzeuge in der Datei erkannt (unterstützt: .xml, .mac, .json)."
        );
        return;
      }
      setShopTools(imported);
      setUseShopTools(true);
      setToolFeedback(
        `${imported.length} Werkzeuge aus "${file.name}" importiert und für Makros aktiviert.`
      );
    } catch {
      setToolFeedback("Fehler beim Lesen der Werkzeugdatei.");
    }
  };

  const handleAddShopTool = () => {
    const tNum = Math.max(1, parseInt(draftToolNumber, 10) || shopTools.length + 1);
    const cleanToolName = draftName.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
    const dia = Math.max(1, parseFloat(draftDia) || 12);
    const flute = Math.max(2, parseFloat(draftFlute) || 40);
    const overhang = Math.max(flute + 4, parseFloat(draftOverhang) || flute + 15);
    if (!cleanToolName) return;

    const newEntry: ShopToolEntry = {
      id: `shop-${Date.now()}`,
      toolNumber: tNum,
      name: cleanToolName,
      powermillType: draftType,
      roleKey: draftRoleKey,
      diameterMm: dia,
      tipRadiusMm:
        draftType === "TIPRADIUSED"
          ? Math.max(0.2, parseFloat(draftTipRadius) || 1)
          : undefined,
      fluteLengthMm: flute,
      overhangMm: overhang,
      thicknessMm:
        draftType === "DISC"
          ? Math.max(1.5, parseFloat(draftThickness) || 3.2)
          : undefined,
      taperAngleDeg:
        draftType === "TAPERED"
          ? Math.max(2, parseFloat(draftTaperAngle) || 15)
          : undefined,
      note: draftNote.trim() || undefined,
    };

    setShopTools((prev) => [...prev, newEntry]);
    setUseShopTools(true);
    setDraftToolNumber(String(tNum + 1));
    setToolFeedback(
      `Werkzeug T${tNum} (${cleanToolName}) gespeichert und im Magazin aktiviert.`
    );
  };

  const handleCopyMacro = async () => {
    try {
      await navigator.clipboard.writeText(macroText);
      setCopiedMacro(true);
      setTimeout(() => setCopiedMacro(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleAddManualHole = () => {
    const x = parseFloat(newHoleX);
    const y = parseFloat(newHoleY);
    const d = parseFloat(newHoleDia);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(d) || d <= 0) {
      return;
    }
    setHoles((prev) => [
      ...prev,
      {
        id: `hole-${Date.now()}`,
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        diameterMm: Number(d.toFixed(1)),
        isThrough: true,
        machiningMode: d > 14 ? "fraesen_helikal" : "bohren",
        source: "manuell",
      },
    ]);
  };

  const handleAddManualSlot = () => {
    const y = parseFloat(newSlotY);
    const z = parseFloat(newSlotZ);
    const len = parseFloat(newSlotLen);
    const w = parseFloat(newSlotWidth);
    const dep = parseFloat(newSlotDepth);
    if (
      !Number.isFinite(y) ||
      !Number.isFinite(z) ||
      !Number.isFinite(len) ||
      !Number.isFinite(w) ||
      !Number.isFinite(dep) ||
      len <= 0 ||
      w <= 0 ||
      dep <= 0
    ) {
      return;
    }
    setSideSlots((prev) => [
      ...prev,
      {
        id: `slot-${Date.now()}`,
        side: newSlotSide,
        yCenter: Number(y.toFixed(1)),
        zCenter: Number(z.toFixed(1)),
        lengthMm: Number(len.toFixed(1)),
        widthMm: Number(w.toFixed(1)),
        depthMm: Number(dep.toFixed(1)),
        source: "manuell",
      },
    ]);
  };

  const collisionCount = Object.keys(holeCollisions).length;

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8 space-y-6">
      {/* Header / Upload Strip */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7 space-y-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              STEP-Import & Syntec RTCP PowerMill-Automation
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 max-w-2xl">
              Importieren Sie Ihre <span className="font-mono">.stp</span> /{" "}
              <span className="font-mono">.step</span>-Datei. Die App dreht die längste Seite automatisch in{" "}
              <strong>Y-Richtung</strong>, hebt das Bauteil auf Ihre <strong>Saugelemente</strong>, erkennt{" "}
              <strong>seitliche Langlöcher</strong> sowie <strong>Durchgangsbohrungen</strong>, prüft die Sauger-Positionen kollisionsfrei und erzeugt das ausführbare{" "}
              <strong>PowerMill-2022-Makro (`.mac`)</strong> für Ihre Syntec <span className="font-mono">F01-610MA-E-5-SEP</span> (echtes RTCP).
            </p>
            <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-950">
              <Info className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
              <span>
                <strong>Holzbau-Praxis aktiv:</strong> Obere und untere Kantenradien werden{" "}
                <strong>nicht</strong> mit zeitraubenden Kugelfräser-Bahnen geschlichtet (erfolgt viel schneller von Hand am <strong>Oberfrästisch</strong>). Vorgehobelte Längsseiten bleiben ausgespart; das unsynchrone MTD-Maschinenmodell wird vor der NC-Ausgabe automatisch deaktiviert.
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void loadStepFromFile(file);
              }}
              className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
                isDragging
                  ? "border-sky-500 bg-sky-50"
                  : "border-slate-300 bg-slate-50/70 hover:border-slate-400"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".stp,.step,.STP,.STEP"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void loadStepFromFile(f);
                  e.target.value = "";
                }}
                className="hidden"
              />
              <FolderUp className="mx-auto h-7 w-7 text-sky-600 mb-2" />
              <div className="text-sm font-semibold text-slate-900">
                STEP-Datei (`.stp` / `.step`) hier ablegen
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Erkennt Z-Durchgangslöcher und seitliche Langlöcher lokal im Browser.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
                >
                  <FolderUp className="h-3.5 w-3.5" />
                  STEP-Datei wählen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const demo = buildInitialDemoState();
                    setParsedModel(demo.model);
                    setOrient(demo.orient);
                    setHoles(demo.features.holes);
                    setSideSlots(demo.features.sideSlots);
                    setEndPattern(demo.features.endPattern);
                    setSpecialFeatures(demo.features.specialFeatures);
                    setPods(demo.pods);
                    setParseError(null);
                    setConfig((c) => ({
                      ...c,
                      windowsStepPath:
                        "C:\\CNC\\STEP\\Holzlatte_Langloch_Bohrung_Beispiel.stp",
                      windowsProjectSavePath:
                        "C:\\CNC\\PowerMill_Projekte\\Holzlatte_Langloch_Bohrung_Beispiel",
                      windowsNcOutputPath:
                        "D:\\Iten-Holz\\NC-Programme\\Holzlatte_Langloch_Bohrung_Beispiel.nc",
                    }));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  Beispiel mit Langloch & Bohrung laden
                </button>
              </div>
            </div>
            {parseError && (
              <div className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <span>{parseError}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {parsedModel && transformed && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: 3D Preview + Features & Sauger Collision Check + Macro */}
          <div className="lg:col-span-7 space-y-6">
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <div className="text-xs font-mono text-slate-500">
                    {parsedModel.fileName} ·{" "}
                    {parsedModel.totalPoints.toLocaleString("de-DE")} Punkte ·{" "}
                    {parsedModel.unitLabel}
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    {showBeforeTransform
                      ? "Original-Ausrichtung aus STEP"
                      : `In Y ausgerichtet${
                          orient.mirrorX && orient.mirrorY
                            ? " · Gespiegelt X+Y (180°)"
                            : orient.mirrorX
                            ? " · Gespiegelt X (Links ↔ Rechts)"
                            : orient.mirrorY
                            ? " · Gespiegelt Y (Vorne ↔ Hinten)"
                            : ""
                        } · +${config.podHeightMm} mm Sauger · ${holes.length} Bohrung(en) · ${sideSlots.length} Langloch/-löcher`}
                  </div>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
                  <button
                    type="button"
                    onClick={() => setShowBeforeTransform(false)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      !showBeforeTransform
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Nachher (Y + Sauger)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBeforeTransform(true)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      showBeforeTransform
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Vorher (STEP)
                  </button>
                </div>
              </div>

              <div className="relative h-[430px] w-full bg-[#0B1120] select-none">
                <canvas
                  ref={canvasRef}
                  onPointerDown={(e) => {
                    const isPan =
                      e.button === 2 || e.button === 1 || e.shiftKey;
                    dragStateRef.current = {
                      mode: isPan ? "pan" : "orbit",
                      startX: e.clientX,
                      startY: e.clientY,
                      startYaw: camera.yawDeg,
                      startPitch: camera.pitchDeg,
                      startPanX: camera.panX,
                      startPanY: camera.panY,
                    };
                    setIsPointerDragging(true);
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    const drag = dragStateRef.current;
                    if (!drag) return;
                    const dx = e.clientX - drag.startX;
                    const dy = e.clientY - drag.startY;
                    if (drag.mode === "orbit") {
                      setCamera((prev) => ({
                        ...prev,
                        yawDeg: drag.startYaw - dx * 0.55,
                        pitchDeg: Math.max(
                          -85,
                          Math.min(85, drag.startPitch + dy * 0.45)
                        ),
                      }));
                    } else {
                      setCamera((prev) => ({
                        ...prev,
                        panX: drag.startPanX + dx,
                        panY: drag.startPanY + dy,
                      }));
                    }
                  }}
                  onPointerUp={(e) => {
                    dragStateRef.current = null;
                    setIsPointerDragging(false);
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  }}
                  onPointerCancel={() => {
                    dragStateRef.current = null;
                    setIsPointerDragging(false);
                  }}
                  onDoubleClick={() =>
                    setCamera({
                      yawDeg: 38,
                      pitchDeg: 28,
                      zoom: 1,
                      panX: 0,
                      panY: 0,
                    })
                  }
                  onContextMenu={(e) => e.preventDefault()}
                  className={`block h-full w-full touch-none ${
                    isPointerDragging ? "cursor-grabbing" : "cursor-grab"
                  }`}
                  aria-label="Interaktive 3D-Vorschau von Bauteil, Saugern, Langlöchern und Durchgangsbohrungen"
                />

                {/* Top-Right SketchUp-style Camera & Zoom HUD */}
                <div className="absolute top-3 right-3 z-10 flex flex-wrap items-center gap-1 rounded-lg border border-white/15 bg-slate-950/80 p-1 backdrop-blur-sm">
                  {(
                    [
                      { label: "ISO", yaw: 38, pitch: 28 },
                      { label: "Oben", yaw: 0, pitch: 85 },
                      { label: "Seite", yaw: 90, pitch: 8 },
                      { label: "Unten", yaw: 38, pitch: -35 },
                    ] as const
                  ).map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setCamera((prev) => ({
                          ...prev,
                          yawDeg: preset.yaw,
                          pitchDeg: preset.pitch,
                        }))
                      }
                      className="rounded px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap"
                    >
                      {preset.label}
                    </button>
                  ))}
                  <span className="mx-0.5 h-4 w-px bg-white/15" />
                  <button
                    type="button"
                    onClick={() =>
                      setCamera((prev) => ({
                        ...prev,
                        zoom: Math.max(0.35, prev.zoom / 1.25),
                      }))
                    }
                    className="rounded p-1 text-slate-200 hover:bg-white/10 transition-colors"
                    title="Herauszoomen"
                    aria-label="Herauszoomen"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-1 font-mono text-[11px] text-slate-300 tabular-nums">
                    {Math.round(camera.zoom * 100)} %
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCamera((prev) => ({
                        ...prev,
                        zoom: Math.min(8, prev.zoom * 1.25),
                      }))
                    }
                    className="rounded p-1 text-slate-200 hover:bg-white/10 transition-colors"
                    title="Hineinzoomen"
                    aria-label="Hineinzoomen"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCamera({
                        yawDeg: 38,
                        pitchDeg: 28,
                        zoom: 1,
                        panX: 0,
                        panY: 0,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap"
                    title="Ansicht zurücksetzen"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                </div>

                {/* Bottom-Left Subtle Navigation Hint */}
                <div className="pointer-events-none absolute bottom-2.5 left-3 z-10 rounded-md border border-white/10 bg-slate-950/75 px-2.5 py-1 text-[11px] text-slate-300 backdrop-blur-sm">
                  Ziehen: Drehen · Mausrad: Zoom · Rechts / Shift+Ziehen: Verschieben · Doppelklick: Reset
                </div>
              </div>

              {/* Legend & Rotation Controls */}
              <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-3 rounded-xs bg-amber-400 inline-block" />
                  Bauteil
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-3 rounded-xs bg-sky-400 inline-block" />
                  Saugelemente
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 inline-block" />
                  Durchgangsloch (frei)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500 inline-block" />
                  Bohrung auf Sauger (Kollision)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-3 rounded-xs bg-purple-400 inline-block" />
                  Seitl. Langloch
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-3 rounded-xs bg-cyan-400 inline-block" />
                  Muster Stirnrunden (Oberseite projiziert)
                </span>
              </div>

              <div className="border-t border-slate-200 bg-white px-4 py-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-slate-600">
                      90°-Feinkorrektur:
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        applyOrientChange({
                          ...orient,
                          rotXDeg: (orient.rotXDeg + 90) % 360,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCw className="h-3 w-3" />X +90°
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applyOrientChange({
                          ...orient,
                          rotYDeg: (orient.rotYDeg + 90) % 360,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCw className="h-3 w-3" />Y +90°
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applyOrientChange({
                          ...orient,
                          rotZDeg: (orient.rotZDeg + 90) % 360,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCw className="h-3 w-3" />Z +90°
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applyOrientChange(
                          detectOptimalYOrientation(
                            parsedModel.rawBounds,
                            parsedModel.samplePoints
                          )
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100"
                    >
                      <Sparkles className="h-3 w-3" />
                      Auto-Y + Breitseite
                    </button>

                    <span className="mx-1 h-4 w-px bg-slate-200" />

                    <span className="text-xs font-medium text-slate-600">
                      Spiegeln:
                    </span>
                    <button
                      type="button"
                      aria-pressed={Boolean(orient.mirrorX)}
                      onClick={() =>
                        applyOrientChange({
                          ...orient,
                          mirrorX: !orient.mirrorX,
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                        orient.mirrorX
                          ? "border-sky-600 bg-sky-600 text-white hover:bg-sky-700"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                      title="Bauteil & PowerMill-Bearbeitung in X (Links ↔ Rechts) spiegeln"
                    >
                      <FlipHorizontal2 className="h-3.5 w-3.5" />
                      Spiegeln X (Links ↔ Rechts)
                    </button>
                    <button
                      type="button"
                      aria-pressed={Boolean(orient.mirrorY)}
                      onClick={() =>
                        applyOrientChange({
                          ...orient,
                          mirrorY: !orient.mirrorY,
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                        orient.mirrorY
                          ? "border-sky-600 bg-sky-600 text-white hover:bg-sky-700"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                      title="Bauteil & PowerMill-Bearbeitung in Y (Vorne ↔ Hinten) spiegeln"
                    >
                      <FlipVertical2 className="h-3.5 w-3.5" />
                      Spiegeln Y (Vorne ↔ Hinten)
                    </button>
                  </div>

                  <div className="text-xs font-mono text-slate-500 tabular-nums">
                    Drehung: X {orient.rotXDeg}° · Y {orient.rotYDeg}° · Z{" "}
                    {orient.rotZDeg}°
                    {(orient.mirrorX || orient.mirrorY) &&
                      ` · Spiegel: ${
                        orient.mirrorX && orient.mirrorY
                          ? "X+Y (180°)"
                          : orient.mirrorX
                          ? "X"
                          : "Y"
                      }`}
                  </div>
                </div>

                {(orient.mirrorX || orient.mirrorY) && (
                  <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px] leading-snug text-sky-950">
                    <Info className="h-3.5 w-3.5 text-sky-600 shrink-0 mt-0.5" />
                    <span>
                      {orient.mirrorX && orient.mirrorY ? (
                        <>
                          <strong>Spiegelung X+Y (180°) aktiv:</strong> Die STEP-Geometrie, alle erkannten Bearbeitungen sowie die Sauger werden in der App gespiegelt — im PowerMill-Makro wird das STEP-Modell direkt um <code className="font-mono">180°</code> um Z gedreht (STEP-Körper, alle Werkzeugwege und NC-Code sind gespiegelt).
                        </>
                      ) : (
                        <>
                          <strong>
                            Spiegelung{" "}
                            {orient.mirrorX
                              ? "X (Links ↔ Rechts)"
                              : "Y (Vorne ↔ Hinten)"}{" "}
                            aktiv:
                          </strong>{" "}
                          In der App werden STEP-Punktwolke, Features und Sauger direkt gespiegelt. Im PowerMill-Makro werden alle Werkzeugwege (inkl. Gleichlauf) und das NC-Programm über{" "}
                          <code className="font-mono">
                            MODE TRANSFORM MIRROR{" "}
                            {orient.mirrorX ? "YZ" : "XZ"}
                          </code>{" "}
                          gespiegelt (das geladene STEP-Rohteil bleibt in PowerMill für die 3D-Berechnung im Original; für gespiegelte CAD-Ansicht optional{" "}
                          <em>Start &gt; Hilfsprogramme &gt; Projekt spiegeln</em>).
                        </>
                      )}
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Transformed Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="text-xs text-slate-500">
                  Auflage-Breite (X)
                </div>
                <div
                  className={`mt-1 font-mono text-base font-semibold tabular-nums ${
                    transformed.bounds.sizeX >= transformed.bounds.sizeZ
                      ? "text-emerald-700"
                      : "text-red-700"
                  }`}
                >
                  {transformed.bounds.sizeX.toFixed(1)} mm
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="text-xs text-slate-500">Länge (Y-Achse)</div>
                <div className="mt-1 font-mono text-base font-semibold text-emerald-700 tabular-nums">
                  {transformed.bounds.sizeY.toFixed(1)} mm
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="text-xs text-slate-500">Stärke / Höhe (Z)</div>
                <div className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {transformed.bounds.sizeZ.toFixed(1)} mm
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="text-xs text-slate-500">Unterkante auf Z</div>
                <div className="mt-1 font-mono text-base font-semibold text-sky-700 tabular-nums">
                  +{config.podHeightMm.toFixed(1)} mm
                </div>
              </div>
            </div>

            {!showBeforeTransform &&
              transformed.bounds.sizeX < transformed.bounds.sizeZ && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-950">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Zu wenig Ansaugfläche:</strong> Das Bauteil steht hochkant (Breite X ={" "}
                      {transformed.bounds.sizeX.toFixed(1)} mm &lt; Höhe Z ={" "}
                      {transformed.bounds.sizeZ.toFixed(1)} mm). Es muss auf der breiten Seite liegen, damit die Sauger sicher greifen.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      applyOrientChange(
                        detectOptimalYOrientation(
                          parsedModel.rawBounds,
                          parsedModel.samplePoints
                        )
                      )
                    }
                    className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 whitespace-nowrap"
                  >
                    Auf Breitseite drehen
                  </button>
                </div>
              )}

            {/* Saugelemente & Feature-Erkennung (Durchgangsbohrungen + Seitliche Langlöcher) */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Sauger-Positionierung, Durchgangslöcher & seitliche Langlöcher
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Prüft ob Durchgangsbohrungen beim Durchbohren auf einem Saugelement liegen und legt seitliche RTCP-Arbeitsebenen an.
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                    B-Rep-Scan: {parsedModel.scanStats.totalEntities.toLocaleString("de-DE")} STEP-Entitäten ·{" "}
                    {parsedModel.scanStats.advancedFaces.toLocaleString("de-DE")} Flächen ·{" "}
                    {parsedModel.scanStats.innerLoopsFound.toLocaleString("de-DE")} Innenkonturen ·{" "}
                    {parsedModel.scanStats.cylindricalSurfaces.toLocaleString("de-DE")} Zylinder ·{" "}
                    {parsedModel.scanStats.circles.toLocaleString("de-DE")} Kreise
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setPods(
                      computeSafePodPositions(
                        transformed.bounds,
                        holes,
                        config.podHeightMm,
                        config.podCountMode ?? "auto"
                      )
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-900 border border-sky-200 hover:bg-sky-100 transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5 text-sky-600" />
                  Sauger automatisch bohrfrei platzieren
                </button>
              </div>

              {/* Collision Status Banner */}
              {collisionCount > 0 ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-950">
                  <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">
                      Sauger-Bohr-Kollision erkannt ({collisionCount} Bohrung(en)):
                    </span>{" "}
                    Mindestens ein Durchgangsloch liegt über einem Saugelement! Versetzen Sie die Sauger-Y-Position unten oder klicken Sie auf „Sauger automatisch bohrfrei platzieren“.
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs font-medium text-emerald-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>
                    Sauger-Prüfung bestanden: Alle {holes.length} Durchgangslöcher liegen sicher außerhalb der Saugelemente (inkl. +6 mm Sicherheitsrand).
                  </span>
                </div>
              )}

              {/* Vacuum Pods Coordinates */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Positionierte Saugelemente ({pods.length}× in Y entlang der Latte)
                  </div>
                  <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px]">
                    {(
                      [
                        { id: "auto", label: "Auto (3 ab 700 mm)" },
                        { id: 3, label: "3 Sauger" },
                        { id: 2, label: "2 Sauger" },
                      ] as const
                    ).map((opt) => {
                      const active = (config.podCountMode ?? "auto") === opt.id;
                      return (
                        <button
                          key={String(opt.id)}
                          type="button"
                          onClick={() => {
                            setConfig((c) => ({ ...c, podCountMode: opt.id }));
                            setPods(
                              computeSafePodPositions(
                                transformed.bounds,
                                holes,
                                config.podHeightMm,
                                opt.id
                              )
                            );
                          }}
                          className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                            active
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {pods.map((pod) => {
                    const hit = collidingPodNames.has(pod.name);
                    return (
                      <div
                        key={pod.id}
                        className={`rounded-lg border p-3 text-xs space-y-2 ${
                          hit
                            ? "border-red-300 bg-red-50/50"
                            : "border-slate-200 bg-slate-50/70"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {pod.name}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              hit ? "text-red-700" : "text-emerald-700"
                            }`}
                          >
                            {hit ? (
                              <>
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Kollision
                              </>
                            ) : (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                Frei
                              </>
                            )}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <label className="block">
                            <span className="text-[11px] text-slate-500">
                              Y-Mitte (mm)
                            </span>
                            <input
                              type="number"
                              step={10}
                              value={pod.yCenter}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val)) return;
                                setPods((prev) =>
                                  prev.map((p) =>
                                    p.id === pod.id ? { ...p, yCenter: val } : p
                                  )
                                );
                              }}
                              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[11px] text-slate-500">
                              Breite X (mm)
                            </span>
                            <input
                              type="number"
                              min={40}
                              step={10}
                              value={pod.widthX}
                              onChange={(e) => {
                                const val = Math.max(40, Number(e.target.value));
                                if (!Number.isFinite(val)) return;
                                setPods((prev) =>
                                  prev.map((p) =>
                                    p.id === pod.id ? { ...p, widthX: val } : p
                                  )
                                );
                              }}
                              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[11px] text-slate-500">
                              Länge Y (mm)
                            </span>
                            <input
                              type="number"
                              min={40}
                              step={10}
                              value={pod.lengthY}
                              onChange={(e) => {
                                const val = Math.max(40, Number(e.target.value));
                                if (!Number.isFinite(val)) return;
                                setPods((prev) =>
                                  prev.map((p) =>
                                    p.id === pod.id ? { ...p, lengthY: val } : p
                                  )
                                );
                              }}
                              className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Through-Holes List & Manual Add */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Durchgangslöcher von oben ({holes.length})
                  </span>
                </div>
                {holes.length > 0 ? (
                  <div className="space-y-1.5">
                    {holes.map((hole, idx) => {
                      const hits = holeCollisions[hole.id];
                      return (
                        <div
                          key={hole.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                            hits
                              ? "border-red-200 bg-red-50/70 text-red-950"
                              : "border-slate-200 bg-slate-50/60 text-slate-800"
                          }`}
                        >
                          <div className="font-mono tabular-nums">
                            <strong>B{idx + 1}</strong> · X={hole.x} mm · Y=
                            {hole.y} mm{" "}
                            <span className="text-slate-500">
                              (ab Stirn:{" "}
                              {(hole.y - transformed.bounds.minY).toFixed(1)} mm)
                            </span>{" "}
                            · Ø{hole.diameterMm} mm ·{" "}
                            {hole.isThrough === false && hole.depthMm
                              ? `Sackloch T=${hole.depthMm} mm`
                              : "Durchgang"}{" "}
                            ·{" "}
                            <span
                              className={
                                hole.machiningMode === "fraesen_helikal"
                                  ? "text-sky-700 font-semibold"
                                  : "text-slate-600"
                              }
                            >
                              {hole.machiningMode === "fraesen_helikal"
                                ? "Helikal fräsen"
                                : "Bohren"}
                            </span>{" "}
                            <span className="text-slate-500">
                              ({hole.source})
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            {hits ? (
                              <span className="inline-flex items-center gap-1 font-medium text-red-700">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Trifft {hits.join(", ")}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                <Check className="h-3.5 w-3.5" />
                                Saugerfrei
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setHoles((prev) =>
                                  prev.filter((h) => h.id !== hole.id)
                                )
                              }
                              className="text-slate-400 hover:text-red-600"
                              aria-label="Bohrung entfernen"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Keine Z-Durchgangslöcher im STEP erkannt. Bei Bedarf manuell ergänzen:
                  </p>
                )}

                <div className="flex flex-wrap items-end gap-2 pt-1">
                  <label className="text-[11px] text-slate-600">
                    X (mm)
                    <input
                      type="number"
                      value={newHoleX}
                      onChange={(e) => setNewHoleX(e.target.value)}
                      className="mt-0.5 block w-20 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                    />
                  </label>
                  <label className="text-[11px] text-slate-600">
                    Y (mm)
                    <input
                      type="number"
                      value={newHoleY}
                      onChange={(e) => setNewHoleY(e.target.value)}
                      className="mt-0.5 block w-20 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                    />
                  </label>
                  <label className="text-[11px] text-slate-600">
                    Ø (mm)
                    <input
                      type="number"
                      value={newHoleDia}
                      onChange={(e) => setNewHoleDia(e.target.value)}
                      className="mt-0.5 block w-16 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleAddManualHole}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Bohrung hinzufügen
                  </button>
                </div>
              </div>

              {/* Lateral Side Slots / Langlöcher List & Manual Add */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <div className="text-xs font-semibold text-slate-800">
                  Seitliche Einfräsungen / Langlöcher ({sideSlots.length})
                </div>
                {sideSlots.length > 0 ? (
                  <div className="space-y-1.5">
                    {sideSlots.map((slot, idx) => (
                      <div
                        key={slot.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-purple-200 bg-purple-50/50 px-3 py-2 text-xs text-slate-800"
                      >
                        <div className="font-mono tabular-nums">
                          <strong>
                            {slot.kindLabel ?? "Langloch"} {idx + 1}
                          </strong>{" "}
                          ({slot.side}) · Y={slot.yCenter} mm{" "}
                          <span className="text-slate-500">
                            (ab Stirn:{" "}
                            {(slot.yCenter - transformed.bounds.minY).toFixed(1)}{" "}
                            mm)
                          </span>{" "}
                          · Z={slot.zCenter} mm · {slot.lengthMm}×{slot.widthMm}{" "}
                          mm · T={slot.depthMm} mm{" "}
                          <span className="text-slate-500">
                            ({slot.source})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setSideSlots((prev) =>
                              prev.filter((s) => s.id !== slot.id)
                            )
                          }
                          className="text-slate-400 hover:text-red-600"
                          aria-label="Einfräsung entfernen"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Keine seitlichen Einfräsungen im STEP-B-Rep erkannt (geprüft wurden Innenkonturen, Taschenböden, Zylinder & Kreise). Bei reinen Freiformflächen ggf. manuell ergänzen:
                  </p>
                )}

                <div className="flex flex-wrap items-end gap-2 pt-1">
                  <label className="text-[11px] text-slate-600">
                    Seite
                    <select
                      value={newSlotSide}
                      onChange={(e) =>
                        setNewSlotSide(
                          e.target.value as "links (-X)" | "rechts (+X)"
                        )
                      }
                      className="mt-0.5 block rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    >
                      <option value="links (-X)">links (-X)</option>
                      <option value="rechts (+X)">rechts (+X)</option>
                    </select>
                  </label>
                  <label className="text-[11px] text-slate-600">
                    Y (mm)
                    <input
                      type="number"
                      value={newSlotY}
                      onChange={(e) => setNewSlotY(e.target.value)}
                      className="mt-0.5 block w-16 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                    />
                  </label>
                  <label className="text-[11px] text-slate-600">
                    Z (mm)
                    <input
                      type="number"
                      value={newSlotZ}
                      onChange={(e) => setNewSlotZ(e.target.value)}
                      className="mt-0.5 block w-16 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                    />
                  </label>
                  <label className="text-[11px] text-slate-600">
                    L×B×T (mm)
                    <div className="mt-0.5 flex items-center gap-1">
                      <input
                        type="number"
                        value={newSlotLen}
                        onChange={(e) => setNewSlotLen(e.target.value)}
                        className="w-12 rounded border border-slate-300 px-1.5 py-1 font-mono text-xs"
                      />
                      <input
                        type="number"
                        value={newSlotWidth}
                        onChange={(e) => setNewSlotWidth(e.target.value)}
                        className="w-11 rounded border border-slate-300 px-1.5 py-1 font-mono text-xs"
                      />
                      <input
                        type="number"
                        value={newSlotDepth}
                        onChange={(e) => setNewSlotDepth(e.target.value)}
                        className="w-11 rounded border border-slate-300 px-1.5 py-1 font-mono text-xs"
                      />
                    </div>
                  </label>
                  <button
                    type="button"
                    onClick={handleAddManualSlot}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Langloch hinzufügen
                  </button>
                </div>
              </div>

              {/* Top-Projected End Contour Pattern (Stirnseitige Runden als Muster) */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Stirnseitige Runden — Muster auf Block-Oberseite (Z=
                    {(config.workplaneAtPartTop
                      ? 0
                      : transformed.bounds.maxZ
                    ).toFixed(1)}{" "}
                    mm projiziert)
                  </div>
                  <span className="font-mono text-[11px] text-cyan-800 tabular-nums">
                    {endPattern?.arcs.length ?? 0} Stirnbogen/-bögen ·{" "}
                    {config.includeTopEndPattern !== false
                      ? "Vertikal-Muster aktiv"
                      : "deaktiviert"}
                  </span>
                </div>
                {endPattern &&
                (endPattern.arcs.length > 0 ||
                  endPattern.stirnMinYLoop.length >= 2 ||
                  endPattern.stirnMaxYLoop.length >= 2) ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {(["Stirn Y-", "Stirn Y+"] as const).map((endName) => {
                      const arcsForEnd = endPattern.arcs.filter(
                        (a) => a.end === endName
                      );
                      const loopPts =
                        endName === "Stirn Y-"
                          ? endPattern.stirnMinYLoop
                          : endPattern.stirnMaxYLoop;
                      return (
                        <div
                          key={endName}
                          className="rounded-lg border border-cyan-200 bg-cyan-50/50 px-3 py-2 text-slate-800"
                        >
                          <div className="font-semibold text-cyan-950">
                            {endName}
                          </div>
                          {arcsForEnd.length > 0 ? (
                            <div className="mt-1 space-y-0.5 font-mono text-[11px] text-slate-700 tabular-nums">
                              {arcsForEnd.map((a, idx) => (
                                <div key={a.id}>
                                  Bogen {idx + 1}: R={a.radiusMm} mm (X=
                                  {a.centerX}, Y={a.centerY})
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="mt-1 text-[11px] text-slate-600 tabular-nums">
                              Projizierte Endkontur ({loopPts.length} Punkte) auf Oberseite
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Keine stirnseitigen Verrundungen im STEP erkannt — gerade Stirnkontur wird über Konstant-Z bearbeitet.
                  </p>
                )}
              </div>

              {/* Extended STEP Recognition: Top Pockets, Dovetails, Saw Cuts & Curved Block */}
              <div className="space-y-2.5 border-t border-slate-100 pt-4">
                <div className="text-xs font-semibold text-slate-800">
                  Erweiterte STEP-Erkennung (Taschen, Schwalbenschwanz, Kreissäge & Hobelkopf)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
                    <div className="font-semibold text-slate-800">
                      Taschen von oben ({specialFeatures?.topPockets.length ?? 0})
                    </div>
                    {specialFeatures && specialFeatures.topPockets.length > 0 ? (
                      <div className="mt-1 space-y-1 max-h-28 overflow-auto">
                        {specialFeatures.topPockets.map((p, idx) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-700 tabular-nums"
                          >
                            <span>
                              T{idx + 1}: X={p.xCenter}, Y={p.yCenter} · {p.widthXMm}×{p.lengthYMm} mm (T={p.depthMm})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setSpecialFeatures((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        topPockets: prev.topPockets.filter(
                                          (item) => item.id !== p.id
                                        ),
                                      }
                                    : prev
                                )
                              }
                              className="text-slate-400 hover:text-red-600"
                              aria-label="Tasche entfernen"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        Keine innenliegenden Taschen auf Oberseite erkannt.
                      </p>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
                    <div className="font-semibold text-slate-800">
                      Schwalbenschwänze ({specialFeatures?.dovetails.length ?? 0})
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      {specialFeatures && specialFeatures.dovetails.length > 0
                        ? specialFeatures.dovetails
                            .map(
                              (d) =>
                                `${d.orientation}, ${d.angleDeg}°, B=${d.widthMm}×T=${d.depthMm} mm -> Schwalbenschwanzfräser`
                            )
                            .join("; ")
                        : "Keine schrägen Hinterschnitt-Flanken (10°–33°) im B-Rep erkannt."}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
                    <div className="font-semibold text-slate-800">
                      Kreissäge / Plattentrennung ({specialFeatures?.sawCuts.length ?? 0})
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      {specialFeatures && specialFeatures.sawCuts.length > 0
                        ? specialFeatures.sawCuts
                            .map(
                              (s) =>
                                `${s.axis}-Schnitt L=${s.lengthMm} mm, B=${s.kerfWidthMm} mm (Sägeblatt DISC)`
                            )
                            .join("; ")
                        : "Kein schmaler Trennschnitt bzw. keine Großplatte (>250×250 mm) erkannt."}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
                    <div className="font-semibold text-slate-800">
                      Walzenfräser / Gebogener Block (
                      {specialFeatures?.curvedBlock?.isDetected ? "erkannt" : "0"})
                    </div>
                    {specialFeatures?.curvedBlock?.isDetected ? (
                      <div className="mt-1 space-y-1.5 text-[11px] text-amber-950">
                        <p>{specialFeatures.curvedBlock.recommendedSideLayNote}</p>
                        <button
                          type="button"
                          onClick={() =>
                            applyOrientChange({
                              ...orient,
                              rotYDeg: (orient.rotYDeg + 90) % 360,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                        >
                          <RotateCw className="h-3 w-3" />
                          Um 90° seitlich ablegen (Y +90°)
                        </button>
                      </div>
                    ) : (
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        Kein großvolumiger Bogenblock (≥85×85×75 mm) erkannt.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Generated PowerMill 2022 Macro Output */}
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
                <div className="flex items-center gap-2">
                  <FileCode2 className="h-4 w-4 text-sky-600" />
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Generiertes PowerMill 2022 Makro (`.mac`)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Per Drag & Drop in PowerMill 2022 ziehen — inklusive Seiten-Langlöcher, Durchgangsbohrungen & MTD-Deaktivierung.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyMacro()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedMacro ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Kopiert
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Kopieren
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadMacro}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    .mac herunterladen
                  </button>
                </div>
              </div>

              <pre className="max-h-[380px] overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
                <code>{macroText}</code>
              </pre>
            </section>
          </div>

          {/* Right: Automation Parameters & Recommended Tools */}
          <aside className="lg:col-span-5 space-y-5">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-semibold text-slate-900">
                  Syntec RTCP & PowerMill-Parameter
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  CNC Uniontech · Syntec F01-610MA-E-5-SEP (echtes RTCP).
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="win-step-path"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Lokaler Windows-Pfad zur STEP-Datei
                  </label>
                  <input
                    id="win-step-path"
                    type="text"
                    value={config.windowsStepPath}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        windowsStepPath: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">
                    Hinweis: Der Browser kennt Ihren lokalen Windows-Ordner nicht. Wenn Sie die STEP-Datei bereits in PowerMill geöffnet haben, nutzt das Makro diese direkt — sonst öffnet es automatisch die CAD-Dateiauswahl (<code className="font-mono">FILESELECT</code> für <code className="font-mono">.stp/.step</code>).
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="win-proj-path"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Zielpfad für gespeichertes PowerMill-Projekt
                  </label>
                  <input
                    id="win-proj-path"
                    type="text"
                    value={config.windowsProjectSavePath}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        windowsProjectSavePath: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="win-post-path"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Postprozessor (`.pmoptz`)
                  </label>
                  <input
                    id="win-post-path"
                    type="text"
                    value={config.postProcessorPath}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        postProcessorPath: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="win-mtd-path"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Maschinenmodell (`.mtd`)
                  </label>
                  <input
                    id="win-mtd-path"
                    type="text"
                    value={config.mtdMachinePath}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        mtdMachinePath: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="win-nc-out"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    NC-Ausgabedatei
                  </label>
                  <input
                    id="win-nc-out"
                    type="text"
                    value={config.windowsNcOutputPath}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        windowsNcOutputPath: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Numeric Sliders */}
              <div className="space-y-4 border-t border-slate-100 pt-4">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label
                      htmlFor="sl-pod-h"
                      className="font-medium text-slate-700"
                    >
                      Gesamte Aufbauhöhe Konsole + Sauger (+Z)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={450}
                        step={5}
                        value={config.podHeightMm}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isFinite(v)) return;
                          setConfig((c) => ({
                            ...c,
                            podHeightMm: Math.max(0, Math.min(450, v)),
                          }));
                        }}
                        className="w-16 rounded border border-slate-300 px-1.5 py-0.5 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums"
                      />
                      <span className="font-mono text-xs text-slate-600">mm</span>
                    </div>
                  </div>
                  <input
                    id="sl-pod-h"
                    type="range"
                    min={0}
                    max={400}
                    step={5}
                    value={config.podHeightMm}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        podHeightMm: Number(e.target.value),
                      }))
                    }
                    className="cam-slider w-full"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[
                      { h: 250, label: "250 mm" },
                      { h: 260, label: "260 mm (Empfohlen)" },
                      { h: 280, label: "280 mm" },
                      { h: 320, label: "320 mm" },
                    ].map((preset) => (
                      <button
                        key={preset.h}
                        type="button"
                        onClick={() =>
                          setConfig((c) => ({ ...c, podHeightMm: preset.h }))
                        }
                        className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          config.podHeightMm === preset.h
                            ? "border-sky-600 bg-sky-50 text-sky-900"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  {config.podHeightMm > 0 && config.podHeightMm < 235 && (
                    <p className="mt-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-snug text-amber-900">
                      Hinweis CNC Uniontech (Machine Z min = -800 mm): Bei {config.podHeightMm} mm
                      können seitliche 5-Achs-Schwenks das Maschinen-Z-Limit (-800 mm, z. B. -923,95 mm
                      bei 100 mm) unterschreiten. Empfohlen: mindestens <strong>250–260 mm</strong>.
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label
                      htmlFor="sl-end-allow"
                      className="font-medium text-slate-700"
                    >
                      Block-Aufmaß nur an Stirnseiten (Ymin/Ymax)
                    </label>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      +{config.endfaceAllowanceMm.toFixed(1)} mm
                    </span>
                  </div>
                  <input
                    id="sl-end-allow"
                    type="range"
                    min={0}
                    max={30}
                    step={0.5}
                    value={config.endfaceAllowanceMm}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        endfaceAllowanceMm: Number(e.target.value),
                      }))
                    }
                    className="cam-slider w-full"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label
                      htmlFor="sl-drill-break"
                      className="font-medium text-slate-700"
                    >
                      Durchbohr-Überlauf unter Werkstück
                    </label>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      +{config.drillBreakthroughMm.toFixed(1)} mm
                    </span>
                  </div>
                  <input
                    id="sl-drill-break"
                    type="range"
                    min={0.5}
                    max={6.0}
                    step={0.5}
                    value={config.drillBreakthroughMm}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        drillBreakthroughMm: Number(e.target.value),
                      }))
                    }
                    className="cam-slider w-full"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label
                      htmlFor="sl-safez-step"
                      className="font-medium text-slate-700"
                    >
                      Sicherer Z-Abstand über Bauteil
                    </label>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      +{config.safeZAbovePartMm} mm
                    </span>
                  </div>
                  <input
                    id="sl-safez-step"
                    type="range"
                    min={15}
                    max={60}
                    step={5}
                    value={config.safeZAbovePartMm}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        safeZAbovePartMm: Number(e.target.value),
                      }))
                    }
                    className="cam-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <label
                      htmlFor="sl-stepdown-pocket"
                      className="font-medium text-slate-700"
                    >
                      Z-Zustellung Taschen, Langlöcher & Hobelkopf
                    </label>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {config.stepdownMm.toFixed(1)} mm
                    </span>
                  </div>
                  <input
                    id="sl-stepdown-pocket"
                    type="range"
                    min={4}
                    max={20}
                    step={1}
                    value={config.stepdownMm}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        stepdownMm: Number(e.target.value),
                      }))
                    }
                    className="cam-slider w-full"
                  />
                </div>

                {/* Stirnfräsen Hartholz: Z-Durchgänge & Schrupp-Presets */}
                <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-sky-950">
                      Stirnfräsen (Hartholz) — Durchgänge & Tempo
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((c) => ({
                          ...c,
                          includeEndfaceRoughing: false,
                          endfaceFinishPasses: 1,
                        }))
                      }
                      className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                        !config.includeEndfaceRoughing &&
                        (config.endfaceFinishPasses ?? 1) === 1
                          ? "border-sky-600 bg-sky-600 text-white"
                          : "border-sky-200 bg-white text-sky-900 hover:bg-sky-100"
                      }`}
                    >
                      Schnell (Hartholz): Ohne Schruppen + 1× Schlichten
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((c) => ({
                          ...c,
                          includeEndfaceRoughing: true,
                          endfaceRoughPasses: 2,
                          endfaceFinishPasses: 1,
                        }))
                      }
                      className={`rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                        config.includeEndfaceRoughing &&
                        (config.endfaceRoughPasses ?? 2) === 2 &&
                        (config.endfaceFinishPasses ?? 1) === 1
                          ? "border-sky-600 bg-sky-600 text-white"
                          : "border-sky-200 bg-white text-sky-900 hover:bg-sky-100"
                      }`}
                    >
                      Standard: 2× Schruppen + 1× Schlichten
                    </button>
                  </div>

                  {config.includeEndfaceRoughing && (
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <label
                          htmlFor="sl-rough-passes"
                          className="font-medium text-slate-700"
                        >
                          Z-Durchgänge Stirn-Schruppen
                        </label>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {config.endfaceRoughPasses ?? 2}× (je{" "}
                          {(
                            transformed.bounds.sizeZ /
                            Math.max(1, config.endfaceRoughPasses ?? 2)
                          ).toFixed(1)}{" "}
                          mm)
                        </span>
                      </div>
                      <input
                        id="sl-rough-passes"
                        type="range"
                        min={1}
                        max={8}
                        step={1}
                        value={config.endfaceRoughPasses ?? 2}
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            endfaceRoughPasses: Number(e.target.value),
                          }))
                        }
                        className="cam-slider w-full"
                      />
                    </div>
                  )}

                  {config.includeEndfaceFinishing && (
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <label
                          htmlFor="sl-finish-passes"
                          className="font-medium text-slate-700"
                        >
                          Z-Durchgänge Stirn-Schlichten
                        </label>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {config.endfaceFinishPasses ?? 1}× (je{" "}
                          {(
                            transformed.bounds.sizeZ /
                            Math.max(1, config.endfaceFinishPasses ?? 1)
                          ).toFixed(1)}{" "}
                          mm)
                        </span>
                      </div>
                      <input
                        id="sl-finish-passes"
                        type="range"
                        min={1}
                        max={8}
                        step={1}
                        value={config.endfaceFinishPasses ?? 1}
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            endfaceFinishPasses: Number(e.target.value),
                          }))
                        }
                        className="cam-slider w-full"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Checkboxes */}
              <div className="space-y-2.5 border-t border-slate-100 pt-4 text-xs text-slate-800">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.workplaneAtPartTop}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        workplaneAtPartTop: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    Arbeitsebene Z0 auf Werkstück-Oberkante setzen (sonst Nestingtisch Z0)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.protectPlanedSides}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        protectPlanedSides: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    Gehobelte Längsseiten (X) ohne Block-Übermaß belassen
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer rounded-lg border border-amber-200 bg-amber-50/70 p-2.5">
                  <input
                    type="checkbox"
                    checked={config.skipTopBottomEdgeRadii}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        skipTopBottomEdgeRadii: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    <strong>Kantenradien oben/unten aussparen (Oberfrästisch)</strong>{" "}
                    — keine langsamen Kugelfräser-Bahnen berechnen
                  </span>
                </label>

                <div className="pt-1 font-semibold text-slate-900">
                  Automatisch anzulegende Werkzeugwege:
                </div>

                <div>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.includeEndfaceRoughing}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          includeEndfaceRoughing: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    <span>01. Stirnseiten-Schruppen (D16 Spiralschrupper)</span>
                  </label>
                  <p className="pl-6 mt-0.5 text-[11px] text-slate-500">
                    Optional: Bei ≤ 4–5 mm Stirnaufmaß und stabilem Schlichtfräser direkt weglassbar.
                  </p>
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeTopEndPattern !== false}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        includeTopEndPattern: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    02a. Stirnseitige Runden als Muster auf Block-Oberseite (Vertikalfräser)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeEndfaceFinishing}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        includeEndfaceFinishing: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>02b. Konstant-Z Stirnseiten-Schlichten (D12 Kompressionsfräser)</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeSideSlots}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        includeSideSlots: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    03. Seitliche Langlöcher & Seitenbohrungen ({sideSlots.length} erkannt · RTCP)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeTopPockets !== false}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        includeTopPockets: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    03b. Taschen von oben ({specialFeatures?.topPockets.length ?? 0} erkannt)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeThroughHoles}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        includeThroughHoles: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    04/04b. Bohrungen oben: ≤D14 bohren / &gt;D14 & Sacklöcher fräsen ({holes.length} erkannt)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeDovetails !== false}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        includeDovetails: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    05. Schwalbenschwanz-Bearbeitung ({specialFeatures?.dovetails.length ?? 0} erkannt · TAPERED)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeSawCuts !== false}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        includeSawCuts: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    06. Kreissäge-Schnitt / Plattentrennung ({specialFeatures?.sawCuts.length ?? 0} erkannt · DISC)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeCurvedBlockRoller !== false}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        includeCurvedBlockRoller: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    07. Walzenfräser / Hobelkopf D63 ({specialFeatures?.curvedBlock?.isDetected ? "Block erkannt" : "0 erkannt"})
                  </span>
                </label>

                <div className="pt-2 font-semibold text-slate-900">
                  Maschinenmodell & RTCP NC-Ausgabe (CNC Uniontech):
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.importMtdForSimulation}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        importMtdForSimulation: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    MTD-Maschinenmodell zur Sichtprüfung laden (wird vor NC-Code zwingend deaktiviert)
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.createNcProgram}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        createNcProgram: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>
                    NC-Programm mit <code className="font-mono">5-AC-RTCP.pmoptz</code>, Werkzeugnummern (<code className="font-mono">T1..Tn</code>), allen Werkzeugwegen & Ausgabe-Arbeitsebene komplett vorbereiten
                  </span>
                </label>

                {config.createNcProgram && (
                  <p className="pl-6 text-[11px] leading-snug text-slate-500">
                    Dateiname wird automatisch ASCII-bereinigt (ohne Umlaute/Akzente/Leerzeichen), damit PowerMill beim Klick auf <strong>Schreiben</strong> ohne Fehler speichert.
                  </p>
                )}

                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs leading-relaxed text-amber-950">
                  <strong>Schutzregel im Makro verankert:</strong> Vor dem Anlegen und Schreiben des NC-Programms führt das Makro immer{" "}
                  <code className="font-mono bg-white px-1 rounded border border-amber-200">
                    DEACTIVATE MACHINETOOL
                  </code>{" "}
                  aus, damit die unsynchrone MTD-Kinematik den RTCP-Postprozessor der Syntec{" "}
                  <span className="font-mono">F01-610MA-E-5-SEP</span> nicht stört.
                </div>
              </div>
            </div>

            {/* Shop Tool Library & Active Part Tools Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Wrench className="h-4 w-4 text-sky-600" />
                  Werkzeugmagazin & Makro-Werkzeuge
                </h3>
                <button
                  type="button"
                  onClick={() => setIsToolEditorOpen((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    isToolEditorOpen
                      ? "border-sky-600 bg-sky-50 text-sky-900"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {isToolEditorOpen
                    ? "Eingabemaske schließen"
                    : `Werkzeuge eingeben / speichern (${shopTools.length})`}
                </button>
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={useShopTools}
                  onChange={(e) => setUseShopTools(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600"
                />
                <span>
                  <strong>Eigene gespeicherte Werkzeuge im Makro verwenden</strong>{" "}
                  <span className="text-slate-600">
                    (T-Nummer, Name & Maße aus deiner Werkzeug-Eingabemaske statt automatischer Vorschläge)
                  </span>
                </span>
              </label>

              <p className="text-[11px] font-medium text-slate-600">
                Im Makro verwendete Werkzeuge (Teilstärke{" "}
                {transformed.bounds.sizeZ.toFixed(1)} mm · Quelle:{" "}
                {useShopTools ? "Eigenes Magazin" : "Auto-Empfehlung"}):
              </p>

              <div className="space-y-2">
                {recommendedTools.map((t) => (
                  <div
                    key={`${t.toolNumber}-${t.name}`}
                    className={`rounded-lg border p-2.5 text-xs ${
                      t.fromLibrary
                        ? "border-sky-200 bg-sky-50/40"
                        : "border-slate-200 bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        <span className="mr-1.5 inline-block rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-white">
                          T{t.toolNumber}
                        </span>
                        {t.name}
                      </span>
                      <span className="font-mono text-sky-800 tabular-nums">
                        D{t.diameterMm} ·{" "}
                        {t.powermillType === "DISC" && t.thicknessMm
                          ? `B=${t.thicknessMm} mm`
                          : t.powermillType === "TAPERED" && t.taperAngleDeg
                          ? `${t.taperAngleDeg}° · L=${t.fluteLengthMm} mm`
                          : `L=${t.fluteLengthMm} mm`}{" "}
                        · Auskr. {t.overhangMm} mm
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600">{t.role}</p>
                  </div>
                ))}
              </div>

              {isToolEditorOpen && (
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Gespeicherte Shop-Werkzeuge ({shopTools.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportToolsMacro}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
                        title="Erzeugt ein PowerMill-Werkzeugmakro (.mac) zum direkten Import in PowerMill 2022"
                      >
                        <Download className="h-3 w-3 text-sky-600" />
                        PowerMill (.mac)
                      </button>
                      <button
                        type="button"
                        onClick={handleExportToolsXml}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
                        title="Speichert alle Werkzeuge als XML-Bibliothek"
                      >
                        <Save className="h-3 w-3 text-sky-600" />
                        XML speichern
                      </button>
                      <button
                        type="button"
                        onClick={() => toolImportInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <Upload className="h-3 w-3 text-sky-600" />
                        Import (.xml/.mac)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShopTools(createDefaultShopTools());
                          setToolFeedback("Standardwerkzeuge T1–T7 wiederhergestellt.");
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Standard
                      </button>
                    </div>
                    <input
                      ref={toolImportInputRef}
                      type="file"
                      accept=".xml,.mac,.json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleImportToolsFile(f);
                        e.target.value = "";
                      }}
                    />
                  </div>

                  {toolFeedback && (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-900">
                      {toolFeedback}
                    </div>
                  )}

                  {/* Editable Tool Rows */}
                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                    {shopTools.map((tool) => (
                      <div
                        key={tool.id}
                        className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 space-y-2 text-[11px]"
                      >
                        <div className="grid grid-cols-12 gap-1.5 items-center">
                          <label className="col-span-2 block">
                            <span className="text-[10px] text-slate-500">T-Nr.</span>
                            <input
                              type="number"
                              min={1}
                              max={99}
                              value={tool.toolNumber}
                              onChange={(e) => {
                                const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                                setShopTools((prev) =>
                                  prev.map((it) =>
                                    it.id === tool.id ? { ...it, toolNumber: val } : it
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                            />
                          </label>
                          <label className="col-span-9 block">
                            <span className="text-[10px] text-slate-500">
                              PowerMill-Werkzeugname
                            </span>
                            <input
                              type="text"
                              value={tool.name}
                              onChange={(e) => {
                                const val = e.target.value.replace(/[^a-zA-Z0-9_-]/g, "_");
                                setShopTools((prev) =>
                                  prev.map((it) =>
                                    it.id === tool.id ? { ...it, name: val } : it
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                            />
                          </label>
                          <div className="col-span-1 flex justify-end pt-3">
                            <button
                              type="button"
                              onClick={() =>
                                setShopTools((prev) =>
                                  prev.filter((it) => it.id !== tool.id)
                                )
                              }
                              className="text-slate-400 hover:text-red-600"
                              aria-label="Werkzeug löschen"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="block">
                            <span className="text-[10px] text-slate-500">
                              PowerMill-Typ
                            </span>
                            <select
                              value={tool.powermillType}
                              onChange={(e) => {
                                const nextType = e.target.value as PowerMillToolType;
                                setShopTools((prev) =>
                                  prev.map((it) =>
                                    it.id === tool.id
                                      ? { ...it, powermillType: nextType }
                                      : it
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                            >
                              {(Object.keys(TOOL_TYPE_LABELS) as PowerMillToolType[]).map(
                                (k) => (
                                  <option key={k} value={k}>
                                    {TOOL_TYPE_LABELS[k]}
                                  </option>
                                )
                              )}
                            </select>
                          </label>
                          <label className="block">
                            <span className="text-[10px] text-slate-500">
                              Zuweisung / Zweck
                            </span>
                            <select
                              value={tool.roleKey}
                              onChange={(e) => {
                                const nextRole = e.target.value as ToolRoleKey;
                                setShopTools((prev) =>
                                  prev.map((it) =>
                                    it.id === tool.id
                                      ? { ...it, roleKey: nextRole }
                                      : it
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                            >
                              {(Object.keys(TOOL_ROLE_LABELS) as ToolRoleKey[]).map(
                                (rk) => (
                                  <option key={rk} value={rk}>
                                    {TOOL_ROLE_LABELS[rk]}
                                  </option>
                                )
                              )}
                            </select>
                          </label>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5">
                          <label className="block">
                            <span className="text-[10px] text-slate-500">Ø (mm)</span>
                            <input
                              type="number"
                              min={1}
                              step={0.5}
                              value={tool.diameterMm}
                              onChange={(e) => {
                                const val = Math.max(1, parseFloat(e.target.value) || 1);
                                setShopTools((prev) =>
                                  prev.map((it) =>
                                    it.id === tool.id ? { ...it, diameterMm: val } : it
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] text-slate-500">
                              Schneide L (mm)
                            </span>
                            <input
                              type="number"
                              min={1}
                              step={1}
                              value={tool.fluteLengthMm}
                              onChange={(e) => {
                                const val = Math.max(1, parseFloat(e.target.value) || 1);
                                setShopTools((prev) =>
                                  prev.map((it) =>
                                    it.id === tool.id
                                      ? { ...it, fluteLengthMm: val }
                                      : it
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[10px] text-slate-500">
                              Auskr. (mm)
                            </span>
                            <input
                              type="number"
                              min={5}
                              step={1}
                              value={tool.overhangMm}
                              onChange={(e) => {
                                const val = Math.max(5, parseFloat(e.target.value) || 5);
                                setShopTools((prev) =>
                                  prev.map((it) =>
                                    it.id === tool.id ? { ...it, overhangMm: val } : it
                                  )
                                );
                              }}
                              className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                            />
                          </label>
                          {tool.powermillType === "TIPRADIUSED" ? (
                            <label className="block">
                              <span className="text-[10px] text-slate-500">
                                Ecken-R (mm)
                              </span>
                              <input
                                type="number"
                                min={0.1}
                                step={0.5}
                                value={tool.tipRadiusMm ?? 1}
                                onChange={(e) => {
                                  const val = Math.max(
                                    0.1,
                                    parseFloat(e.target.value) || 0.5
                                  );
                                  setShopTools((prev) =>
                                    prev.map((it) =>
                                      it.id === tool.id ? { ...it, tipRadiusMm: val } : it
                                    )
                                  );
                                }}
                                className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                              />
                            </label>
                          ) : tool.powermillType === "DISC" ? (
                            <label className="block">
                              <span className="text-[10px] text-slate-500">
                                Dicke B (mm)
                              </span>
                              <input
                                type="number"
                                min={1}
                                step={0.2}
                                value={tool.thicknessMm ?? 3.2}
                                onChange={(e) => {
                                  const val = Math.max(
                                    1,
                                    parseFloat(e.target.value) || 3.2
                                  );
                                  setShopTools((prev) =>
                                    prev.map((it) =>
                                      it.id === tool.id ? { ...it, thicknessMm: val } : it
                                    )
                                  );
                                }}
                                className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                              />
                            </label>
                          ) : tool.powermillType === "TAPERED" ? (
                            <label className="block">
                              <span className="text-[10px] text-slate-500">
                                Winkel (°)
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={45}
                                step={0.5}
                                value={tool.taperAngleDeg ?? 15}
                                onChange={(e) => {
                                  const val = Math.max(
                                    1,
                                    parseFloat(e.target.value) || 15
                                  );
                                  setShopTools((prev) =>
                                    prev.map((it) =>
                                      it.id === tool.id
                                        ? { ...it, taperAngleDeg: val }
                                        : it
                                    )
                                  );
                                }}
                                className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                              />
                            </label>
                          ) : (
                            <div />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Add New Tool Form */}
                  <div className="rounded-lg border border-dashed border-sky-300 bg-sky-50/40 p-2.5 space-y-2 text-[11px]">
                    <div className="font-semibold text-sky-950">
                      Neues Werkzeug hinzufügen (wird im Browser gespeichert)
                    </div>
                    <div className="grid grid-cols-12 gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={draftToolNumber}
                        onChange={(e) => setDraftToolNumber(e.target.value)}
                        placeholder="T-Nr"
                        aria-label="Neue Werkzeugnummer"
                        className="col-span-2 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                      />
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        placeholder="Werkzeugname (ohne Leerzeichen)"
                        aria-label="Neuer Werkzeugname"
                        className="col-span-10 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={draftType}
                        onChange={(e) =>
                          setDraftType(e.target.value as PowerMillToolType)
                        }
                        aria-label="Neuer Werkzeugtyp"
                        className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                      >
                        {(Object.keys(TOOL_TYPE_LABELS) as PowerMillToolType[]).map(
                          (k) => (
                            <option key={k} value={k}>
                              {TOOL_TYPE_LABELS[k]}
                            </option>
                          )
                        )}
                      </select>
                      <select
                        value={draftRoleKey}
                        onChange={(e) =>
                          setDraftRoleKey(e.target.value as ToolRoleKey)
                        }
                        aria-label="Neuer Verwendungszweck"
                        className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                      >
                        {(Object.keys(TOOL_ROLE_LABELS) as ToolRoleKey[]).map(
                          (rk) => (
                            <option key={rk} value={rk}>
                              {TOOL_ROLE_LABELS[rk]}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      <input
                        type="number"
                        step="0.5"
                        value={draftDia}
                        onChange={(e) => setDraftDia(e.target.value)}
                        placeholder="Ø mm"
                        aria-label="Durchmesser mm"
                        className="rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                      />
                      <input
                        type="number"
                        step="1"
                        value={draftFlute}
                        onChange={(e) => setDraftFlute(e.target.value)}
                        placeholder="L mm"
                        aria-label="Schneidenlänge mm"
                        className="rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                      />
                      <input
                        type="number"
                        step="1"
                        value={draftOverhang}
                        onChange={(e) => setDraftOverhang(e.target.value)}
                        placeholder="Auskr. mm"
                        aria-label="Auskraglänge mm"
                        className="rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                      />
                      {draftType === "TIPRADIUSED" ? (
                        <input
                          type="number"
                          step="0.5"
                          value={draftTipRadius}
                          onChange={(e) => setDraftTipRadius(e.target.value)}
                          placeholder="R mm"
                          aria-label="Eckenradius mm"
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                        />
                      ) : draftType === "DISC" ? (
                        <input
                          type="number"
                          step="0.2"
                          value={draftThickness}
                          onChange={(e) => setDraftThickness(e.target.value)}
                          placeholder="B mm"
                          aria-label="Sägeblattdicke mm"
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                        />
                      ) : draftType === "TAPERED" ? (
                        <input
                          type="number"
                          step="0.5"
                          value={draftTaperAngle}
                          onChange={(e) => setDraftTaperAngle(e.target.value)}
                          placeholder="Winkel °"
                          aria-label="Konuswinkel Grad"
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs"
                        />
                      ) : (
                        <input
                          type="text"
                          value={draftNote}
                          onChange={(e) => setDraftNote(e.target.value)}
                          placeholder="Notiz"
                          aria-label="Notiz"
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleAddShopTool}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Werkzeug ins Magazin speichern
                    </button>
                  </div>
                </div>
              )}

              {/* Machine Tool Length Measurement Explanation */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-700">
                <strong className="text-slate-900">
                  Reale Werkzeuglänge an der Maschine (Werkzeugvermessung):
                </strong>{" "}
                Mit aktiver RTCP-Längenkorrektur auf der Syntec{" "}
                <span className="font-mono">F01-610MA-E-5-SEP</span> gleicht die Steuerung abweichende reale Werkzeuglängen bei 3- und 5-Achs-Bearbeitungen automatisch aus — die Frästiefe am Holz bleibt exakt.{" "}
                <strong className="text-slate-900">Wichtige 3 Grenzen:</strong>{" "}
                (1) Reale <em>Auskraglänge</em> kürzer als in PowerMill → Spannzangen-/Halter-Kollision wird in PM nicht erkannt;{" "}
                (2) Reale <em>Schneidenlänge</em> kürzer als Teilstärke → Schaft drückt/verbrennt im Holz;{" "}
                (3) Deutlich längeres Werkzeug → bei 90°-Schwenks weniger Verfahrweg-Reserve.
              </div>

              <button
                type="button"
                onClick={() =>
                  onOpenInSimulator({
                    setupType:
                      config.podHeightMm > 0 ? "vacuum_pods" : "nesting_pins",
                    strategy: config.includeEndfaceFinishing
                      ? "constant_z"
                      : "endface_bounded",
                    toolId: "compression_12",
                    protectPlanedSides: config.protectPlanedSides,
                    safeZMm: config.safeZAbovePartMm,
                    holderOverhangMm: Math.min(
                      55,
                      recommendedTools[1]?.overhangMm ?? 42
                    ),
                  })
                }
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors"
              >
                <Sliders className="h-4 w-4 text-sky-600" />
                Parameter im Werkzeugweg-Labor simulieren
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
