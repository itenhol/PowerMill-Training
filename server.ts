import express, { Request, Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  AiCadPayload,
  verifyAndRepairAiCadPayload,
} from "./src/utils/aiCadVerifier";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";


interface ChatHistoryItem {
  role: "user" | "model";
  text: string;
}

interface AnalyzeRequestBody {
  question?: string;
  history?: ChatHistoryItem[];
  imageBase64?: string;
  imageMimeType?: string;
  activeContext?: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function getGeminiErrorCode(err: unknown): number | null {
  if (err && typeof err === "object") {
    const anyErr = err as { status?: unknown; code?: unknown; message?: unknown };
    if (typeof anyErr.status === "number") return anyErr.status;
    if (typeof anyErr.code === "number") return anyErr.code;
  }
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (msg.includes("503") || msg.includes("UNAVAILABLE") || msg.includes("high demand")) {
    return 503;
  }
  if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) return 429;
  if (msg.includes("403") || msg.includes("PERMISSION_DENIED")) return 403;
  if (msg.includes("500") || msg.includes("INTERNAL")) return 500;
  if (msg.includes("504") || msg.includes("DEADLINE_EXCEEDED") || msg.includes("TIMEOUT")) return 504;
  return null;
}

function isTransientGeminiError(err: unknown): boolean {
  const code = getGeminiErrorCode(err);
  // 503/500/504 = vorübergehend; 404/400 = Modell nicht verfügbar/Config abgelehnt -> nächstes Modell in der Chain versuchen
  return code === 503 || code === 500 || code === 504 || code === 404 || code === 400;
}

function isPureClearAllCommand(rawPrompt: string): boolean {
  const norm = rawPrompt
    .toLowerCase()
    .replace(/[.,!?;:"'„“‚‘()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!norm || norm.length > 120) return false;
  if (
    /\b(zeichn|erstell|bau|konstruier|mach|gestalt|hinzuf[üu]g|erg[äa]nz|[äa]nder|verschieb|dreh|bohr|fas|rund|stuh|tisch|platte|leiste|zarge|bein|lehne|sitz|kasten|quader|kreis|zylinder)\w*/i.test(
      norm
    ) ||
    /\d+\s*(mm|cm|m|x|×)\b/i.test(norm) ||
    /\b(und\s+dann|danach|stattdessen)\b/i.test(norm)
  ) {
    return false;
  }
  const hasDeleteVerb =
    /\b(l[öo]sch\w*|leere?\w*|entfern\w*|bereinig\w*|zur[üu]cksetz\w*|reset\w*|clear\w*|delete\w*|wipe\w*|weg)\b/i.test(
      norm
    );
  const hasClearAllTarget =
    /\b(alles|alle\s+(?:elemente|objekte|k[öo]rper|teile|bauteile|komponenten|skizzen)|(?:ganze|komplette)\s+(?:szene|modell|zeichnung|arbeitsfl[äa]che|baugruppe)|szene|zeichnung|modell|arbeitsbereich|canvas|everything|all)\b/i.test(
      norm
    );
  return hasDeleteVerb && hasClearAllTarget;
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  requestFactory: (model: string, allowThinkingConfig: boolean) => Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  options?: { primaryTimeoutMs?: number }
) {
  const primaryTimeout = options?.primaryTimeoutMs ?? 24000;
  const attempts: Array<{ model: string; allowThinking: boolean; delayMs: number; timeoutMs: number }> = [
    { model: "gemini-3.5-flash", allowThinking: true, delayMs: 0, timeoutMs: primaryTimeout },
    { model: "gemini-3.1-flash-lite", allowThinking: false, delayMs: 250, timeoutMs: 20000 },
    { model: "gemini-3.1-flash-lite", allowThinking: false, delayMs: 650, timeoutMs: 20000 },
  ];

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const step = attempts[i];
    if (step.delayMs > 0) {
      await sleep(step.delayMs);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const callPromise = ai.models.generateContent(
        requestFactory(step.model, step.allowThinking)
      );
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`504 DEADLINE_EXCEEDED TIMEOUT (${step.timeoutMs}ms)`)),
          step.timeoutMs
        );
      });
      return await Promise.race([callPromise, timeoutPromise]);
    } catch (err: unknown) {
      lastErr = err;
      if (!isTransientGeminiError(err)) {
        throw err;
      }
      console.warn(
        `Gemini Versuch ${i + 1}/${attempts.length} (${step.model}) vorübergehend fehlgeschlagen:`,
        err instanceof Error ? err.message : err
      );
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastErr;
}

async function createServer() {
  const app = express();
  app.set("trust proxy", 1);

  // CORS: Frontend (iten-holz.ch) ruft die API auf Render cross-origin auf
  app.use((req: Request, res: Response, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Einfaches Rate-Limit: schützt die öffentlich erreichbare API vor Key-Missbrauch
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  app.use("/api", (req: Request, res: Response, next) => {
    if (req.path === "/health") return next();
    const ip = req.ip || req.socket.remoteAddress || "unbekannt";
    const now = Date.now();
    let bucket = rateBuckets.get(ip);
    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 0, resetAt: now + 3_600_000 };
      rateBuckets.set(ip, bucket);
    }
    bucket.count += 1;
    if (bucket.count > 60) {
      res.status(429).json({ error: "Zu viele Anfragen. Bitte in einer Stunde erneut versuchen." });
      return;
    }
    next();
  });

  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, service: "powermill-2022-trainer" });
  });

  app.post("/api/cad/ai-draw", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        prompt?: string;
        activeMaterial?: string;
        activeFinish?: string;
        existingSummary?: string;
      };
      const prompt = (body.prompt ?? "").trim();
      if (!prompt) {
        res.status(400).json({
          error: "Bitte beschreiben Sie, was im 3D-CAD gezeichnet werden soll.",
        });
        return;
      }

      // Fast-path for clear-all commands without spending 15-30s on LLM schema decoding
      if (isPureClearAllCommand(prompt)) {
        res.json({
          action: "clear_all",
          assemblyMode: "single_component",
          componentName: "Szene geleert",
          description: "Alle Elemente auf Wunsch gelöscht",
          makeComponent: false,
          elements: [],
        });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error:
            "Der API-Schlüssel (GEMINI_API_KEY) ist auf dem Server nicht konfiguriert.",
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const sysInstruction = `Du bist ein erfahrener CAD/CAM-Konstrukteur und Schreinermeister für hochwertigen Möbelbau und 5-Achs-CNC-Holztechnik (Millimeter-Koordinatensystem wie SketchUp 2017).

GRUNDREGELN:
1. Koordinatensystem (exakt in mm, EIN einheitlicher positiver Bezugsrahmen für ALLE Bauteile):
   - +X = Breite links -> rechts, +Y = Tiefe vorne -> hinten, +Z = Höhe unten -> oben (Boden = Z 0).
   - Platziere das Objekt nahe X >= 0, Y >= 0, Z >= 0. Alle Teile müssen im selben Weltkoordinatensystem nahtlos und maßhaltig aneinander anschließen!
2. Individuelle Konstruktion statt Schablonen-Kopie:
   - Konstruiere JEDES Modell individuell passend zum konkreten Wunsch des Benutzers (Proportionen, Höhe, Breite, Tiefe, Beinschwung, Verjüngung, Lehnenhöhe/-krümmung, Holzart, Verbindungsart). Wiederhole niemals stur ein Standardmuster!
3. Baugruppen & Einzelteile:
   - Bei mehrteiligen Möbeln oder Baugruppen ("aus Einzelteilen", Stühle, Tische, Gestelle, Regale) setze assemblyMode="multi_part" und gib jedem Bauteil einen eindeutigen deutschen partName (z.B. "Vorderbein Links", "Vorderbein Rechts", "Hinterbein Links", "Hinterbein Rechts", "Sitzfläche", "Rückenlehne") sowie partRole ("front_leg" | "rear_leg" | "seat" | "backrest" | "rail" | "apron" | "other").
   - Bei einteiligen Werkstücken (z.B. einzelne Platte, Leiste mit Bohrungen) setze assemblyMode="single_component".

DIE 6 GEOMETRIE-LISTEN (nicht benötigte Listen bleiben []):
1. boxes: Rechteckige Vollkörper, Zargen, Stollen oder Taschen (isHole=true). Pflicht: name, partName, originX, originY, originZ, sizeX, sizeY, sizeZ.
2. cylinders: Analytische Bohrungen (isHole=true, isThrough) oder runde Dübel/Stäbe (isHole=false). Pflicht: name, partName, isHole, isThrough, centerX, centerY, centerZ, normalX, normalY, normalZ, radiusMm, heightMm.
3. extrudedShapes: 2D-Konturen mit Eckenverrundung (filletRadiusMm) und optionaler Neigung (tiltDegX, tiltDegY).
4. loftedBeams: Für geschwungene, schräge, abgewinkelte oder zum Boden hin verjüngte Holzteile (3–5 glatt interpolierte Stationen):
   - axis="z" (Beine/Stollen): widthA = Dicke in X, widthB = Dicke in Y.
     - Verjüngung zum Boden: kleinere widthA/widthB bei posZ=0, kräftiger am oberen Anschluss.
     - Bei ausgestellten oder geschwungenen Beinen ändern sich posX/posY entlang der Stationen fließend.
     - Wenn Hinterbeine bis zur Rückenlehne durchlaufen: unterhalb des Sitzes leicht nach hinten und optional leicht nach außen ausgestellt; bei der Sitzfläche abgewinkelt; oberhalb der Sitzfläche zur Lehne hin leicht nach hinten geneigt, aber X-Abstand konstant ("nicht nach außen versetzt").
   - axis="x" (Rückenlehne, Querzargen): widthA = Dicke in Y, widthB = Höhe in Z.
     - Ergonomische Rückenlehne: leicht nach hinten gewölbtes Brett (3 Stationen entlang X mit verlaufendem posY), sauber dimensionierter Querschnitt (typisch Dicke 20..28 mm, Höhe 95..150 mm je nach Wunsch).
5. sculptedPlates: Für ergonomisch geformte, nach vorne verjüngte, leicht nach hinten geneigte (tiltBackDeg > 0) und anatomisch/Po-förmig ausgefräste (dishDepthMm > 0) Massivholz-Sitzflächen!
   - Lasse cornerCutouts möglichst als [] (die Geometrieprüfung fräst exakte Ausklinkungen automatisch passgenau um die Beinquerschnitte, niemals zu große Ecken wegschneiden).
6. fingerJoints: Echte senkrecht ineinandergreifende Fingerzinken (Verzinkung) an Bauteil-Verbindungen:
   - An JEDER verzinkten Ecke ZWEI Einträge mit identischem Kasten (originX, originY, originZ, sizeX, sizeY, sizeZ):
     - parity=0 mit partName des einen Teils (z.B. Bein),
     - parity=1 mit partName des Gegenteils (z.B. "Sitzfläche").
   - WICHTIG für Bein-Sitz-Verzinkungen: Verwende AUSSCHLIESSLICH toothAxis="x" oder toothAxis="y" (stehende senkrechte Zinken), NIEMALS toothAxis="z" (keine horizontal gestapelten Plättchen)! Ungerade toothCount (z.B. 5).

KRITISCHE KOLLISIONS- UND PASSGENAUIGKEITS-REGELN (ZWINGEND EINHALTEN!):
- ORIENTIERUNG VORNE/HINTEN: -Y (kleines Y ≈ frontY) ist VORNE (Vorderbeine, vordere Wasserfallkante, schmalere widthFrontMm), +Y (großes Y ≈ frontY + depthY) ist HINTEN (Hinterbeine, breitere widthBackMm, tiltBackDeg=2..4° nach hinten geneigt, Rückenlehne).
- RÜCKENLEHNE ↔ HINTERBEINE: Eine Rückenlehne (axis="x") zwischen den Hinterbeinen MUSS exakt an den INNENFLÄCHEN der Hinterbeine anschließen — NICHT dazwischen schweben mit Luftspalt und NICHT außen durchstoßen! Setze stations[0].posX = leftPostX + leftPostWidthA/2 - 2 und stations[last].posX = rightPostX - rightPostWidthA/2 + 2, stations[0].posY = leftPostY(midZ), stations[last].posY = rightPostY(midZ) (ergonomische Wölbung nur in den mittleren Stationen), und widthA <= post.widthB - 2!
- HINTERBEINE ↔ SITZFLÄCHE: Durchgehende Hinterbeine bis zur Lehne stehen sauber an den hinteren Sitzecken (posY ≈ frontY + depthY - 12 mm, nicht tief mitten in der Sitzmulde!) in einer knappen Eckklinkung der Sitzplatte.
- VORDERBEINE SYMMETRISCH & ZINKEN ↔ SITZFLÄCHE:
  - Beide Vorderbeine (Links und Rechts) müssen streng spiegelsymmetrisch um seat.centerX stehen (posX_R = 2*seat.centerX - posX_L), mit IDENTISCHEM posY (satt mindestens 10 mm innerhalb der vorderen/seitlichen Sitzkante: posY >= frontY + widthB/2 + 10, |posX - centerX| <= widthFrontMm/2 - widthA/2 - 10!), IDENTISCHER Höhe posZ und IDENTISCHEM Querschnitt widthA/widthB!
  - Wenn Vorderbeine mit der Sitzfläche verzinkt werden: BEIDE Vorderbein-Profile enden an der Sitz-UNTERKANTE (zBot = frontTopZ - thicknessMm - y*tan(tiltBackDeg)), und an BEIDEN Ecken sitzt je ein senkrechtes fingerJoint-Paar (toothAxis="x" oder "y") EXAKT innerhalb [zBot, localSeatTopZ]! Zinken und Bein-Enden dürfen NIEMALS über die Sitzoberfläche hinausragen!
  - Ohne Verzinkung enden beide Vorderbeine gleich hoch sauber in der Sitzunterseite (z <= localSeatTopZ - 4).

Verfügbare Material-IDs (passe sie präzise an den Benutzerwunsch an):
- Hartholz: "eiche", "eiche_rauch", "eiche_weiss", "nussbaum", "nussbaum_ami", "esche", "esche_kern", "ahorn", "buche", "kirsche", "erle", "birke_massiv", "ulme", "wenge", "teak", "mahagoni"
- Weichholz: "fichte", "laerche", "kiefer", "zirbe"
- Platten/Metall: "birke_multiplex", "dreischicht_fichte", "osb", "mdf", "mdf_schwarz", "dekorspan_weiss", "dekorspan_anthrazit", "alu", "edelstahl", "messing", "stahl"

Szene-Aktion:
- Bei "alles löschen" / "Szene leeren": action="clear_all", alle 6 Listen [].
- Sonst action="add_elements". Maximal 22 Elemente insgesamt, alle Koordinaten präzise berechnet.`;

      const contextText = [
        body.activeMaterial ? `Aktives Standardmaterial: ${body.activeMaterial}` : "",
        body.activeFinish ? `Aktive Oberfläche: ${body.activeFinish}` : "",
        body.existingSummary ? `Bereits vorhandene Szene: ${body.existingSummary}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const baseUserPrompt = `${contextText ? `${contextText}\n\n` : ""}Konstruktionswunsch des Bedieners:\n${prompt}`;

      const drawResponseSchema = {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: "'add_elements' | 'clear_all'" },
          assemblyMode: { type: Type.STRING, description: "'single_component' | 'multi_part'" },
          componentName: { type: Type.STRING },
          description: { type: Type.STRING },
          makeComponent: { type: Type.BOOLEAN },
          boxes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                partName: { type: Type.STRING },
                partRole: { type: Type.STRING },
                camKind: { type: Type.STRING },
                isHole: { type: Type.BOOLEAN },
                materialId: { type: Type.STRING },
                originX: { type: Type.NUMBER },
                originY: { type: Type.NUMBER },
                originZ: { type: Type.NUMBER },
                sizeX: { type: Type.NUMBER },
                sizeY: { type: Type.NUMBER },
                sizeZ: { type: Type.NUMBER },
              },
              required: ["name", "partName", "originX", "originY", "originZ", "sizeX", "sizeY", "sizeZ"],
            },
          },
          cylinders: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                partName: { type: Type.STRING },
                camKind: { type: Type.STRING },
                isHole: { type: Type.BOOLEAN },
                isThrough: { type: Type.BOOLEAN },
                materialId: { type: Type.STRING },
                centerX: { type: Type.NUMBER },
                centerY: { type: Type.NUMBER },
                centerZ: { type: Type.NUMBER },
                normalX: { type: Type.NUMBER },
                normalY: { type: Type.NUMBER },
                normalZ: { type: Type.NUMBER },
                radiusMm: { type: Type.NUMBER },
                heightMm: { type: Type.NUMBER },
              },
              required: ["name", "partName", "isHole", "isThrough", "centerX", "centerY", "centerZ", "normalX", "normalY", "normalZ", "radiusMm", "heightMm"],
            },
          },
          extrudedShapes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                partName: { type: Type.STRING },
                camKind: { type: Type.STRING },
                isHole: { type: Type.BOOLEAN },
                materialId: { type: Type.STRING },
                zBottom: { type: Type.NUMBER },
                heightMm: { type: Type.NUMBER },
                tiltDegX: { type: Type.NUMBER },
                tiltDegY: { type: Type.NUMBER },
                outlinePoints: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      x: { type: Type.NUMBER },
                      y: { type: Type.NUMBER },
                      filletRadiusMm: { type: Type.NUMBER },
                    },
                    required: ["x", "y"],
                  },
                },
              },
              required: ["name", "partName", "zBottom", "heightMm", "outlinePoints"],
            },
          },
          loftedBeams: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                partName: { type: Type.STRING },
                partRole: { type: Type.STRING },
                camKind: { type: Type.STRING },
                materialId: { type: Type.STRING },
                axis: { type: Type.STRING, description: "'z' | 'x' | 'y'" },
                stations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      posX: { type: Type.NUMBER },
                      posY: { type: Type.NUMBER },
                      posZ: { type: Type.NUMBER },
                      widthA: { type: Type.NUMBER },
                      widthB: { type: Type.NUMBER },
                      cornerRadiusMm: { type: Type.NUMBER },
                    },
                    required: ["posX", "posY", "posZ", "widthA", "widthB"],
                  },
                },
              },
              required: ["name", "partName", "axis", "stations"],
            },
          },
          sculptedPlates: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                partName: { type: Type.STRING },
                partRole: { type: Type.STRING },
                camKind: { type: Type.STRING },
                materialId: { type: Type.STRING },
                centerX: { type: Type.NUMBER },
                frontY: { type: Type.NUMBER },
                frontTopZ: { type: Type.NUMBER },
                widthFrontMm: { type: Type.NUMBER },
                widthBackMm: { type: Type.NUMBER },
                depthY: { type: Type.NUMBER },
                thicknessMm: { type: Type.NUMBER },
                tiltBackDeg: { type: Type.NUMBER },
                cornerRadiusMm: { type: Type.NUMBER },
                dishDepthMm: { type: Type.NUMBER },
                cornerCutouts: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      minX: { type: Type.NUMBER },
                      maxX: { type: Type.NUMBER },
                      minY: { type: Type.NUMBER },
                      maxY: { type: Type.NUMBER },
                    },
                    required: ["minX", "maxX", "minY", "maxY"],
                  },
                },
              },
              required: [
                "name",
                "partName",
                "centerX",
                "frontY",
                "frontTopZ",
                "widthFrontMm",
                "widthBackMm",
                "depthY",
                "thicknessMm",
                "tiltBackDeg",
                "cornerRadiusMm",
                "dishDepthMm",
              ],
            },
          },
          fingerJoints: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                partName: { type: Type.STRING },
                partRole: { type: Type.STRING },
                materialId: { type: Type.STRING },
                originX: { type: Type.NUMBER },
                originY: { type: Type.NUMBER },
                originZ: { type: Type.NUMBER },
                sizeX: { type: Type.NUMBER },
                sizeY: { type: Type.NUMBER },
                sizeZ: { type: Type.NUMBER },
                toothAxis: { type: Type.STRING, description: "'x' | 'y' | 'z'" },
                toothCount: { type: Type.NUMBER },
                parity: { type: Type.NUMBER },
              },
              required: [
                "name",
                "partName",
                "originX",
                "originY",
                "originZ",
                "sizeX",
                "sizeY",
                "sizeZ",
                "toothAxis",
                "toothCount",
                "parity",
              ],
            },
          },
        },
        required: [
          "action",
          "assemblyMode",
          "componentName",
          "description",
          "makeComponent",
          "boxes",
          "cylinders",
          "extrudedShapes",
          "loftedBeams",
          "sculptedPlates",
          "fingerJoints",
        ],
      };

      const buildDrawConfig =
        (promptTextToSend: string, thinkingLvl: ThinkingLevel = ThinkingLevel.MEDIUM) =>
        (model: string, allowThinking: boolean) => ({
          model,
          contents: promptTextToSend,
          config: {
            systemInstruction: sysInstruction,
            ...(allowThinking
              ? {
                  thinkingConfig: {
                    thinkingLevel: thinkingLvl,
                  },
                }
              : {}),
            responseMimeType: "application/json",
            responseSchema: drawResponseSchema,
          },
        });

      interface ParsedDrawPayload extends AiCadPayload {
        elements?: Array<Record<string, unknown>>;
      }

      const parseAiJsonSafely = (text?: string): ParsedDrawPayload | null => {
        if (!text) return null;
        const cleaned = text
          .trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();
        if (!cleaned) return null;
        try {
          return JSON.parse(cleaned) as ParsedDrawPayload;
        } catch {
          return null;
        }
      };

      let response = await generateContentWithRetry(
        ai,
        buildDrawConfig(baseUserPrompt, ThinkingLevel.MEDIUM),
        { primaryTimeoutMs: 40000 }
      );
      let parsed = parseAiJsonSafely(response.text);

      // If output truncated or invalid JSON (e.g. MAX_TOKENS), automatically retry once with strict compact reminder
      if (!parsed) {
        const finishReason = response.candidates?.[0]?.finishReason;
        console.warn(
          `/api/cad/ai-draw JSON-Parsing beim 1. Versuch fehlgeschlagen (finishReason=${String(
            finishReason
          )}, len=${response.text?.length ?? 0}). Starte kompakten Wiederholungsversuch.`
        );
        const compactPrompt = `${baseUserPrompt}\n\nWICHTIGER HINWEIS: Halte die Antwort zwingend kompakt (< 7 KB JSON)! Maximal 18 Elemente insgesamt, nutze loftedBeams (3-4 Stationen) für Beine & Lehne, sculptedPlates für Sitzflächen und fingerJoints für Verzinkungen.`;
        response = await generateContentWithRetry(
          ai,
          buildDrawConfig(compactPrompt, ThinkingLevel.LOW),
          { primaryTimeoutMs: 30000 }
        );
        parsed = parseAiJsonSafely(response.text);
      }

      if (!parsed) {
        res.status(502).json({
          error:
            "Die KI-Geometrieantwort wurde wegen Überlänge abgeschnitten oder war syntaktisch unvollständig. Bitte erneut senden oder Detailgrad leicht straffen.",
        });
        return;
      }

      if (parsed.action === "clear_all") {
        res.json({
          action: "clear_all",
          assemblyMode: "single_component",
          componentName: parsed.componentName || "Szene geleert",
          description: parsed.description || "Alle Elemente auf Wunsch gelöscht",
          makeComponent: false,
          elements: [],
        });
        return;
      }

      // Post-generation geometric verification & precision auto-repair
      let { repairedPayload, report } = verifyAndRepairAiCadPayload(parsed, prompt);

      // If structural / connectivity defects were found that require re-planning, run 1 targeted AI critic-revision pass
      if (report.needsAiRevision && report.criticalIssues.length > 0) {
        try {
          const revisionPrompt = `Prüfe und korrigiere das erzeugte 3D-CAD-Modell anhand der automatischen Geometrieprüfung.

Ursprünglicher Konstruktionswunsch:
${prompt}

Erkannte strukturelle Fehler im Entwurf:
${report.criticalIssues.map((iss, i) => `${i + 1}. ${iss}`).join("\n")}

Aktueller JSON-Entwurf:
${JSON.stringify(repairedPayload)}

AUFGABE: Gib ein vollständig korrigiertes CAD-JSON zurück, das ALLE oben genannten Fehler behebt, sauber auf Z=0 steht, keine schwebenden Bauteile hat, und alle Teile passgenau ohne Durchdringung verbindet.`;

          const revResponse = await generateContentWithRetry(
            ai,
            buildDrawConfig(revisionPrompt, ThinkingLevel.LOW),
            { primaryTimeoutMs: 28000 }
          );
          const revParsed = parseAiJsonSafely(revResponse.text);
          if (revParsed && revParsed.action !== "clear_all") {
            const secondPass = verifyAndRepairAiCadPayload(revParsed, prompt);
            repairedPayload = secondPass.repairedPayload;
            report = {
              ...secondPass.report,
              checksRun: Array.from(
                new Set(["KI-Selbstkorrektur nach Modellprüfung", ...secondPass.report.checksRun])
              ),
              fixesApplied: [
                "KI-Nachbesserung anhand der Geometrieprüfung durchgeführt",
                ...secondPass.report.fixesApplied,
              ],
            };
          }
        } catch (revErr) {
          console.warn("KI-Nachbesserung nach Geometrieprüfung übersprungen:", revErr);
        }
      }

      const combinedElements: Array<Record<string, unknown>> = [
        ...(Array.isArray(parsed.elements) ? parsed.elements : []),
        ...(Array.isArray(repairedPayload.sculptedPlates)
          ? repairedPayload.sculptedPlates.map((p) => ({
              ...(p as unknown as Record<string, unknown>),
              kind: "sculpted_plate",
            }))
          : []),
        ...(Array.isArray(repairedPayload.loftedBeams)
          ? repairedPayload.loftedBeams.map((b) => ({
              ...(b as unknown as Record<string, unknown>),
              kind: "lofted_beam",
              loftAxis: b.axis,
            }))
          : []),
        ...(Array.isArray(repairedPayload.extrudedShapes)
          ? repairedPayload.extrudedShapes.map((e) => ({
              ...(e as unknown as Record<string, unknown>),
              kind: "extruded_shape",
            }))
          : []),
        ...(Array.isArray(repairedPayload.boxes)
          ? repairedPayload.boxes.map((b) => ({
              ...(b as unknown as Record<string, unknown>),
              kind: "box",
            }))
          : []),
        ...(Array.isArray(repairedPayload.cylinders)
          ? repairedPayload.cylinders.map((c) => ({
              ...(c as unknown as Record<string, unknown>),
              kind: "cylinder",
            }))
          : []),
        ...(Array.isArray(repairedPayload.fingerJoints)
          ? repairedPayload.fingerJoints.map((j) => ({
              ...(j as unknown as Record<string, unknown>),
              kind: "finger_joint",
            }))
          : []),
      ];

      if (combinedElements.length === 0) {
        res.status(502).json({
          error: "Die KI-Antwort enthielt keine zeichenbaren CAD-Elemente.",
        });
        return;
      }

      res.json({
        action: "add_elements",
        assemblyMode:
          repairedPayload.assemblyMode === "multi_part" ? "multi_part" : "single_component",
        componentName: repairedPayload.componentName || "KI_Bauteil",
        description: repairedPayload.description || "Per KI-Zeichnung erstellt",
        makeComponent: repairedPayload.makeComponent !== false,
        elements: combinedElements,
        verification: report,
      });
    } catch (err: unknown) {
      console.error("Fehler bei /api/cad/ai-draw:", err);
      const message = err instanceof Error ? err.message : "Unbekannter Serverfehler";
      const code = getGeminiErrorCode(err);
      const status = code === 403 ? 403 : code === 429 ? 429 : code === 503 ? 503 : 500;
      res.status(status).json({
        error:
          status === 403
            ? "Zugriff verweigert (GEMINI_API_KEY ungültig oder fehlend)."
            : status === 429
              ? "Anfragelimit erreicht. Bitte kurz warten."
              : status === 503
                ? "Der KI-Zeichenserver ist momentan stark ausgelastet (503). Automatische Wiederholungen und Modell-Fallback blieben leider erfolglos — bitte in wenigen Sekunden erneut versuchen."
                : `KI-Zeichnen fehlgeschlagen: ${message}`,
      });
    }
  });

  app.post("/api/cad/photo-ground-detect", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        imageBase64?: string;
        imageMimeType?: string;
      };
      const imageBase64 = (body.imageBase64 ?? "").trim();
      const imageMimeType = (body.imageMimeType ?? "image/jpeg").trim() || "image/jpeg";
      if (!imageBase64) {
        res.status(400).json({ error: "Bitte zuerst ein Foto übermitteln." });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: "Der API-Schlüssel (GEMINI_API_KEY) ist auf dem Server nicht konfiguriert.",
        });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
      const promptText = `Analysiere dieses Foto präzise für automatisches 3D-CAD Photo-Matching (SketchUp Foto-Abgleich).
Alle Bildkoordinaten {u, v} sind normiert auf das Gesamtbild: u = 0.0 (links) .. 1.0 (rechts), v = 0.0 (oben) .. 1.0 (unten).

AUFGABE 1 — Einheitliches 3D-Koordinaten-Viereck (wie SketchUp):
- Das Boden-Viereck groundQuadNorm = [P0, P1, P2, P3] IST direkt das 3D-Koordinatensystem auf der Boden-/Standfläche Z = 0 (z.B. Terrasse, Pflaster, Rasen, Werkstattboden, Tischplatte):
  - P0 (Index 0) = Ursprung (0, 0, 0) auf einer gut sichtbaren freien Bodenfläche im Vorder-/Mittelgrund (dort wird das CAD-Modell platziert).
  - P0 -> P1 = Rote Achse +X (waagerecht, folgt exakt einer klaren Kante/Fuge/Wandrichtung im Bild).
  - P0 -> P3 = Grüne Achse +Y (im 3D-Raum exakt 90° senkrecht zu P0->P1, in die Tiefe entlang realer paralleler Kanten/Fugen).
  - P2 (Index 2) = hintere rechte Ecke, so dass im 2D-Bild (P0->P1) und (P3->P2) zum GLEICHEN roten Fluchtpunkt und (P0->P3) und (P1->P2) zum GLEICHEN grünen Fluchtpunkt konvergieren!
  - Wichtig: P0, P1, P2, P3 müssen ein echtes, perspektivisch sauberes Rechteck auf dem Boden bilden (Reihenfolge gegen den Uhrzeigersinn auf dem Boden: Vorne-Links, Vorne-Rechts, Hinten-Rechts, Hinten-Links; keine verdrehten oder sich kreuzenden Kanten!).
- placementOriginNorm: Setze exakt gleich P0 (Ursprung des Modells auf Z=0).
- verticalEdge: Eine klare senkrechte Kante im Foto für die Blaue Z-Achse (p1 = Fußpunkt, p2 = oberer Punkt).
- xAxisLines / yAxisLines: Optional je 2 parallele Bodenkanten entlang Rot (+X) und Grün (+Y) zur Unterstützung.

AUFGABE 2 — Erkannte Referenz-Objekte, reale Größen (mm) und Entfernungen (m):
- Identifiziere 1 bis 4 gut sichtbare reale Objekte mit bekannter Standardgröße im Foto (z.B. Tür ~2000mm hoch / ~900mm breit, Terrassenplatte ~400/500/600mm, Pflasterstein ~200mm, Stuhl ~450mm Sitzhöhe, Tisch ~750mm hoch, Europalette ~1200x800mm, PKW ~4500mm lang, Treppenstufe ~180mm hoch, Zaunfeld, Standard-Balken/Werkbank).
- Gib an: label (Deutsch), p1, p2, axisKind ("ground" oder "vertical_z"), realSizeMm, elevationMm (0 wenn ab Boden), distanceFromCameraM, confidence (0..1).

AUFGABE 3 — Kamera & Schätzung:
- cameraHeightMm: Kamerahöhe über Z=0 in mm (z.B. Stehen ~1550mm).
- placementDistanceM: Entfernung Kamera -> P0 in Metern.
- horizonYNorm: Normierte Y-Höhe des Horizonts (typ. 0.25..0.55; negativ wenn Kamera steil nach unten blickt).
- camPitchDeg (Blickwinkel nach unten in Grad, typ. 8..45), camYawDeg (-80..80), camRollDeg (Kamerakippung seitlich in Grad, bei geraden Fotos ~0), fovDeg (typ. 35..55), surfaceType, groundDetected, confidence, note.`;

      const normPointSchema = {
        type: Type.OBJECT,
        properties: {
          u: { type: Type.NUMBER },
          v: { type: Type.NUMBER },
        },
        required: ["u", "v"],
      };

      const segmentSchema = {
        type: Type.OBJECT,
        properties: {
          p1: normPointSchema,
          p2: normPointSchema,
        },
        required: ["p1", "p2"],
      };

      const groundSchema = {
        type: Type.OBJECT,
        properties: {
          groundDetected: { type: Type.BOOLEAN },
          surfaceType: { type: Type.STRING },
          groundQuadNorm: {
            type: Type.ARRAY,
            items: normPointSchema,
          },
          xAxisLines: {
            type: Type.ARRAY,
            items: segmentSchema,
          },
          yAxisLines: {
            type: Type.ARRAY,
            items: segmentSchema,
          },
          verticalEdge: segmentSchema,
          placementOriginNorm: normPointSchema,
          placementDistanceM: { type: Type.NUMBER },
          cameraHeightMm: { type: Type.NUMBER },
          referenceObjects: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                p1: normPointSchema,
                p2: normPointSchema,
                axisKind: { type: Type.STRING },
                realSizeMm: { type: Type.NUMBER },
                elevationMm: { type: Type.NUMBER },
                distanceFromCameraM: { type: Type.NUMBER },
                confidence: { type: Type.NUMBER },
              },
              required: [
                "label",
                "p1",
                "p2",
                "axisKind",
                "realSizeMm",
                "elevationMm",
                "distanceFromCameraM",
                "confidence",
              ],
            },
          },
          estimatedWidthMm: { type: Type.NUMBER },
          horizonYNorm: { type: Type.NUMBER },
          camPitchDeg: { type: Type.NUMBER },
          camYawDeg: { type: Type.NUMBER },
          camRollDeg: { type: Type.NUMBER },
          fovDeg: { type: Type.NUMBER },
          confidence: { type: Type.NUMBER },
          note: { type: Type.STRING },
        },
        required: [
          "groundDetected",
          "surfaceType",
          "groundQuadNorm",
          "placementOriginNorm",
          "placementDistanceM",
          "cameraHeightMm",
          "referenceObjects",
          "estimatedWidthMm",
          "horizonYNorm",
          "camPitchDeg",
          "camYawDeg",
          "camRollDeg",
          "fovDeg",
          "confidence",
          "note",
        ],
      };

      const response = await generateContentWithRetry(
        ai,
        (model, allowThinking) => ({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: imageMimeType,
                  data: cleanedBase64,
                },
              },
              { text: promptText },
            ],
          },
          config: {
            ...(allowThinking
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } }
              : {}),
            responseMimeType: "application/json",
            responseSchema: groundSchema,
          },
        }),
        { primaryTimeoutMs: 26000 }
      );

      const rawText = (response.text ?? "")
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      if (!rawText) {
        res.status(502).json({ error: "Keine auswertbare Bodenerkennung erhalten." });
        return;
      }
      const parsed = JSON.parse(rawText) as {
        groundDetected?: boolean;
        surfaceType?: string;
        groundQuadNorm?: Array<{ u: number; v: number }>;
        xAxisLines?: Array<{ p1?: { u: number; v: number }; p2?: { u: number; v: number } }>;
        yAxisLines?: Array<{ p1?: { u: number; v: number }; p2?: { u: number; v: number } }>;
        verticalEdge?: { p1?: { u: number; v: number }; p2?: { u: number; v: number } };
        placementOriginNorm?: { u: number; v: number };
        placementDistanceM?: number;
        cameraHeightMm?: number;
        referenceObjects?: Array<{
          label?: string;
          p1?: { u: number; v: number };
          p2?: { u: number; v: number };
          axisKind?: string;
          realSizeMm?: number;
          elevationMm?: number;
          distanceFromCameraM?: number;
          confidence?: number;
        }>;
        estimatedWidthMm?: number;
        horizonYNorm?: number;
        camPitchDeg?: number;
        camYawDeg?: number;
        camRollDeg?: number;
        fovDeg?: number;
        confidence?: number;
        note?: string;
      };

      const clamp = (val: number, min: number, max: number) =>
        Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : min;
      const clampPt = (p?: { u?: number; v?: number }) => ({
        u: clamp(Number(p?.u ?? 0.5), 0.01, 0.99),
        v: clamp(Number(p?.v ?? 0.6), 0.01, 0.99),
      });
      const normSegments = (
        arr?: Array<{ p1?: { u: number; v: number }; p2?: { u: number; v: number } }>
      ) =>
        Array.isArray(arr)
          ? arr
              .slice(0, 2)
              .filter((s) => s?.p1 && s?.p2)
              .map((s) => ({ p1: clampPt(s.p1), p2: clampPt(s.p2) }))
          : [];

      const fovDeg = clamp(Number(parsed.fovDeg ?? 44), 20, 75);
      const horizonYNorm = clamp(Number(parsed.horizonYNorm ?? 0.34), -1.5, 0.85);
      const camPitchDeg = clamp(Number(parsed.camPitchDeg ?? 18), 3, 75);
      const camYawDeg = clamp(Number(parsed.camYawDeg ?? -28), -88, 88);
      const camRollDeg = clamp(Number(parsed.camRollDeg ?? 0), -20, 20);
      const estimatedWidthMm = Math.round(clamp(Number(parsed.estimatedWidthMm ?? 2000), 150, 20000));
      const cameraHeightMm = Math.round(clamp(Number(parsed.cameraHeightMm ?? 1550), 250, 12000));
      const placementDistanceM = clamp(Number(parsed.placementDistanceM ?? 3.5), 0.4, 80);
      const quad = Array.isArray(parsed.groundQuadNorm)
        ? parsed.groundQuadNorm.slice(0, 4).map((p) => clampPt(p))
        : [];
      const placementOriginNorm = parsed.placementOriginNorm
        ? clampPt(parsed.placementOriginNorm)
        : quad.length >= 1
        ? quad[0]
        : { u: 0.48, v: 0.72 };
      const xAxisLines = normSegments(parsed.xAxisLines);
      const yAxisLines = normSegments(parsed.yAxisLines);
      const verticalEdge =
        parsed.verticalEdge?.p1 && parsed.verticalEdge?.p2
          ? { p1: clampPt(parsed.verticalEdge.p1), p2: clampPt(parsed.verticalEdge.p2) }
          : null;
      const referenceObjects = Array.isArray(parsed.referenceObjects)
        ? parsed.referenceObjects
            .slice(0, 5)
            .filter((o) => o?.p1 && o?.p2 && Number(o.realSizeMm) >= 15)
            .map((o) => ({
              label: String(o.label || "Referenzobjekt").slice(0, 48),
              p1: clampPt(o.p1),
              p2: clampPt(o.p2),
              axisKind: o.axisKind === "vertical_z" ? ("vertical_z" as const) : ("ground" as const),
              realSizeMm: Math.round(clamp(Number(o.realSizeMm ?? 1000), 20, 30000)),
              elevationMm: Math.round(clamp(Number(o.elevationMm ?? 0), 0, 5000)),
              distanceFromCameraM: clamp(Number(o.distanceFromCameraM ?? 3.5), 0.3, 120),
              confidence: clamp(Number(o.confidence ?? 0.7), 0.05, 1),
            }))
        : [];

      res.json({
        groundDetected: parsed.groundDetected !== false,
        surfaceType: (parsed.surfaceType || "Bodenfläche").slice(0, 60),
        groundQuadNorm: quad,
        xAxisLines,
        yAxisLines,
        verticalEdge,
        placementOriginNorm,
        placementDistanceM,
        cameraHeightMm,
        referenceObjects,
        estimatedWidthMm,
        horizonYNorm,
        camPitchDeg,
        camYawDeg,
        camRollDeg,
        fovDeg,
        confidence: clamp(Number(parsed.confidence ?? 0.8), 0, 1),
        note: (parsed.note || "Koordinatensystem & Objekte automatisch erkannt.").slice(0, 140),
      });
    } catch (err: unknown) {
      console.error("Fehler bei /api/cad/photo-ground-detect:", err);
      const message = err instanceof Error ? err.message : "Unbekannter Serverfehler";
      const code = getGeminiErrorCode(err);
      const status = code === 403 ? 403 : code === 429 ? 429 : code === 503 ? 503 : 500;
      res.status(status).json({
        error:
          status === 403
            ? "Zugriff verweigert (GEMINI_API_KEY ungültig oder fehlend)."
            : status === 429
            ? "Anfragelimit erreicht. Bitte kurz warten."
            : status === 503
            ? "KI-Dienst vorübergehend ausgelastet. Bitte erneut versuchen."
            : `Bodenerkennung fehlgeschlagen: ${message}`,
      });
    }
  });

  // Never allow /api/* routes to fall through to Vite/static HTML error pages
  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ error: "API-Endpunkt nicht gefunden." });
  });

  app.use((err: unknown, req: Request, res: Response, next: (err?: unknown) => void) => {
    if (req.path.startsWith("/api")) {
      const msg = err instanceof Error ? err.message : "Unbekannter Serverfehler";
      res.status(500).json({ error: `API-Fehler: ${msg}` });
      return;
    }
    next(err);
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`PowerMill 2022 Trainingsstudio läuft auf http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Serverstart fehlgeschlagen:", err);
  process.exit(1);
});
