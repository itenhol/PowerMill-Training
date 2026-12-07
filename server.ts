import express, { Request, Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import {
  AiCadPayload,
  verifyAndRepairAiCadPayload,
} from "./src/utils/aiCadVerifier";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

// ---------------------------------------------------------------------------
// OpenRouter (OpenAI-kompatibel) — Ersatz für Gemini.
// Free-Modelle werden über eine Modell-Chain mit Retry/Fallback angesprochen.
// ---------------------------------------------------------------------------
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

// Gezeichnetes CAD-JSON: schnellstes valides Modell zuerst, dann Fallbacks.
// 07.12.2026: REIN KOSTENLOS (User-Entscheid) — bezahlter Ernie-Slug entfernt.
// Nemotron-Ultra :free live verifiziert: buendige Tisch-Geometrie korrekt, ~15s.
const DRAW_MODEL_CHAIN = [
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "nvidia/nemotron-3.5-lightning:free",
  "liquid/lfm-3-1.7b:free",
];
// Foto-Bodenerkennung braucht ein Vision-Modell (multimodal).
const VISION_MODEL_CHAIN = [
  "nvidia/nemotron-3.5-super-vl:free",
];

interface OrContentPart {
  type: "text" | "image_url";
  text?: string;
  image_url?: { url: string };
}
interface OrMessage {
  role: "system" | "user" | "assistant";
  content: string | OrContentPart[];
}

const TRANSIENT_STATUS = [408, 429, 500, 502, 503, 504];

function openRouterStatus(err: unknown): number | null {
  if (err && typeof err === "object" && typeof (err as { status?: unknown }).status === "number") {
    return (err as { status: number }).status;
  }
  return null;
}

async function openRouterChat(
  messages: OrMessage[],
  opts: { models: string[]; timeoutMs?: number; maxTokens?: number; temperature?: number }
): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("OPENROUTER_API_KEY nicht konfiguriert");
  const timeoutMs = opts.timeoutMs ?? 40000;

  let lastErr: unknown;
  for (const model of opts.models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(OPENROUTER_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://iten-holz.ch",
          "X-Title": "Iten Holz CAD KI",
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: opts.temperature ?? 0.2,
          response_format: { type: "json_object" },
          max_tokens: opts.maxTokens ?? 6000,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        const err = new Error(`OpenRouter ${model} HTTP ${resp.status}: ${errText.slice(0, 160)}`);
        (err as Error & { status?: number }).status = resp.status;
        if (TRANSIENT_STATUS.includes(resp.status)) {
          lastErr = err;
          console.warn(`OpenRouter Versuch mit ${model} vorübergehend fehlgeschlagen (HTTP ${resp.status}), nächstes Modell.`);
          continue;
        }
        if (resp.status === 404) {
          // Modell nicht mehr verfügbar (z.B. Free-Tier eingestellt) -> naechstes Modell, nicht abbrechen.
          lastErr = err;
          console.warn(`OpenRouter ${model}: nicht verfügbar (HTTP 404), nächstes Modell.`);
          continue;
        }
        throw err; // Nicht-transient (401/403/400) -> sofort abbrechen
      }

      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data?.choices?.[0]?.message?.content;
      if (!content || !content.trim()) {
        lastErr = new Error(`OpenRouter ${model} lieferte leere Antwort`);
        console.warn(`OpenRouter ${model}: leere Antwort, nächstes Modell.`);
        continue;
      }
      console.log(`[OR] ${model}: OK (content ${content.length} Zeichen)`);
      return content;
    } catch (err: unknown) {
      clearTimeout(timer);
      const status = openRouterStatus(err);
      if (err instanceof Error && err.name === "AbortError") {
        const timeoutMsg = `OpenRouter ${model} Timeout nach ${timeoutMs}ms`;
        lastErr = new Error(timeoutMsg);
        console.warn(timeoutMsg + ", nächstes Modell.");
        continue;
      }
      if (status !== null && !TRANSIENT_STATUS.includes(status)) throw err;
      lastErr = err;
      console.warn(`OpenRouter ${model} Fehler:`, err instanceof Error ? err.message : err);
    }
  }
  if (lastErr) throw lastErr;
  throw new Error("OpenRouter: alle Modelle in der Chain fehlgeschlagen");
}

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
    res.json({ ok: true, service: "powermill-2022-trainer", provider: "openrouter" });
  });

  app.post("/api/cad/ai-draw", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        prompt?: string;
        activeMaterial?: string;
        activeFinish?: string;
        existingSummary?: string;
        // Detaillierter Zustand der vorhandenen Szene (Element-Liste) für iteratives Editieren
        existingScene?: Array<Record<string, unknown>> | null;
        // Kontext einer Rückfragen-Fortsetzung (Nutzer antwortet auf eine KI-Frage)
        context?: { previousPrompt?: string; previousQuestion?: string } | null;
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

      if (!process.env.OPENROUTER_API_KEY) {
        res.status(503).json({
          error:
            "Der API-Schlüssel (OPENROUTER_API_KEY) ist auf dem Server nicht konfiguriert.",
        });
        return;
      }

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
   - KONVENTION: center = Startfläche der Bohrung, normal zeigt INS Material, heightMm = Bohrtiefe. Bei Durchgangslöchern (isThrough=true): heightMm = VOLLE Materialdicke, damit die Bohrung komplett durchgeht!
   - VERSENKUNG (NUR wenn der Nutzer "versenkt"/"Senkung"/"Senkschraube" sagt): zusätzlich countersinkDiaMm (== Senkung-Kopfdurchmesser, typisch 1.8–2.0 × Lochdurchmesser) und countersinkAngleDeg == 90 setzen. Ohne diesen Wunsch NICHT setzen.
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

Szene-Aktion (WAHLE GENAU DIESE AKTION):
- Bei "alles löschen" / "Szene leeren": action="clear_all", alle 6 Listen [].
- Bei einem NEUEN, unabhängigen Aufbau auf eine (leere) Szene: action="add_elements". Maximal 22 Elemente insgesamt.
- ITERATIVES EDITIEREN (die Szene hat schon Inhalte und der Nutzer will etwas BESTEHENDES verändern — z.B. "mach die Löcher größer", "füge ein Loch hinzu", "ändere die Höhe", "verschiebe X", "eliminiere Y"): action="replace_scene". Gib dabei die VOLLSTÄNDIGE gewünschte Szene zurück: ALLE Elemente, die bleiben sollen (unverändert oder angepasst) PLUS die Änderungen. Nichts vergessen, was erhalten bleiben soll — die Szene wird sonst überschrieben.
- RÜCKFRAGE (nur wenn der Wunsch wirklich unklar genug ist — z.B. fehlende entscheidende Maße, widersprüchliche Angaben, unklare Bezugsobjekte): action="ask" und fülle das Feld "question" mit EINER kurzen, konkreten deutschen Rückfrage. Rate NICHT blind. Wenn der Wunsch aber eindeutig umsetzbar ist, Frage NICHT nach — dann liefern.

ANTWORTFORMAT (zwingend, sonst Ungültig):
Antworte AUSSCHLIESSLICH mit einem einzigen validen JSON-Objekt OHNE Markdown-Codeblöcke, OHNE Präfix/Suffix-Kommentare. Das Objekt MUSS diese Felder exakt enthalten:
{
  "action": "add_elements" | "replace_scene" | "clear_all" | "ask",
  "question": "<nur bei action=ask: kurze konkrete Rückfrage, sonst leer>",
  "assemblyMode": "single_component" | "multi_part",
  "componentName": "<deutsch>",
  "description": "<kurze deutsche Beschreibung>",
  "makeComponent": true | false,
  "boxes": [ { "name": "...", "partName": "...", "partRole": "...", "camKind": "...", "isHole": false, "materialId": "eiche", "originX": 0, "originY": 0, "originZ": 0, "sizeX": 100, "sizeY": 100, "sizeZ": 20 } ],
  "cylinders": [ { "name": "...", "partName": "...", "camKind": "...", "isHole": true, "isThrough": true, "materialId": "eiche", "centerX": 0, "centerY": 0, "centerZ": 0, "normalX": 0, "normalY": 0, "normalZ": 1, "radiusMm": 5, "heightMm": 20 } ],
  "extrudedShapes": [ { "name": "...", "partName": "...", "camKind": "...", "materialId": "eiche", "zBottom": 0, "heightMm": 20, "tiltDegX": 0, "tiltDegY": 0, "outlinePoints": [ { "x": 0, "y": 0, "filletRadiusMm": 0 } ] } ],
  "loftedBeams": [ { "name": "...", "partName": "...", "partRole": "...", "camKind": "...", "materialId": "eiche", "axis": "z", "stations": [ { "posX": 0, "posY": 0, "posZ": 0, "widthA": 40, "widthB": 40, "cornerRadiusMm": 2 } ] } ],
  "sculptedPlates": [ { "name": "...", "partName": "...", "partRole": "...", "camKind": "...", "materialId": "eiche", "centerX": 0, "frontY": 0, "frontTopZ": 450, "widthFrontMm": 450, "widthBackMm": 460, "depthY": 460, "thicknessMm": 28, "tiltBackDeg": 3, "cornerRadiusMm": 20, "dishDepthMm": 8, "cornerCutouts": [] } ],
  "fingerJoints": [ { "name": "...", "partName": "...", "partRole": "...", "materialId": "eiche", "originX": 0, "originY": 0, "originZ": 0, "sizeX": 40, "sizeY": 40, "sizeZ": 20, "toothAxis": "x", "toothCount": 5, "parity": 0 } ]
}
Nicht benötigte Listen sind leere Arrays []. Alle Zahlen in Millimetern.`;

      // Kompakte Serialisierung des vorhandenen Szenen-Zustands für iteratives Editieren.
      // Das Modell soll wissen, welche Elemente existieren, um sie zu erhalten/verändert
      // zurückgeben zu können (action="replace_scene").
      const serializeScene = (
        scene: Array<Record<string, unknown>> | null | undefined
      ): string => {
        if (!Array.isArray(scene) || scene.length === 0) return "";
        const num = (v: unknown): number | undefined => {
          const n = Number(v);
          return Number.isFinite(n) ? Math.round(n * 10) / 10 : undefined;
        };
        const lines: string[] = [];
        const capped = scene.slice(0, 30);
        for (const el of capped) {
          const kind = String(el.kind ?? "?");
          const name = String(el.name ?? el.partName ?? "?");
          const mat = el.materialId != null ? ` Mat=${String(el.materialId)}` : "";
          let desc: string;
          if (kind === "box") {
            desc =
              `Box "${name}" Origin=(${num(el.originX)},${num(el.originY)},${num(el.originZ)}) ` +
              `Groesse=(${num(el.sizeX)}x${num(el.sizeY)}x${num(el.sizeZ)})` +
              `${el.isHole ? " (HOLE/Tasche)" : ""}${mat}`;
          } else if (kind === "cylinder") {
            desc =
              `Zylinder "${name}" Center=(${num(el.centerX)},${num(el.centerY)},${num(el.centerZ)}) ` +
              `Normal=(${num(el.normalX)},${num(el.normalY)},${num(el.normalZ)}) r=${num(el.radiusMm)} h=${num(el.heightMm)}` +
              `${el.isHole ? " (HOLE)" : ""}${el.isThrough ? " DURCHGANG" : ""}` +
              `${el.countersinkDiaMm ? ` SENKUNG Ø${num(el.countersinkDiaMm)} x ${num(el.countersinkAngleDeg) ?? 90}°` : ""}${mat}`;
          } else {
            desc = `${kind} "${name}"${mat}`;
          }
          lines.push("- " + desc);
        }
        if (scene.length > capped.length) {
          lines.push(`- ... und ${scene.length - capped.length} weitere Elemente`);
        }
        return lines.join("\n");
      };

      const sceneText = serializeScene(body.existingScene);
      const contextText = [
        body.activeMaterial ? `Aktives Standardmaterial: ${body.activeMaterial}` : "",
        body.activeFinish ? `Aktive Oberfläche: ${body.activeFinish}` : "",
        body.existingSummary ? `Bereits vorhandene Szene: ${body.existingSummary}` : "",
        sceneText
          ? `AKTUELLER SZENEN-ZUSTAND (vorhandene Elemente — bei action="replace_scene" MUSS alles erhalten bleiben, was nicht geändert werden soll):\n${sceneText}`
          : "",
        body.context?.previousQuestion
          ? `RÜCKFRAGEN-KONTEXT: Du hast zuvor nachgefragt: "${body.context.previousQuestion}". Die aktuelle Eingabe des Nutzers ist die Antwort darauf.`
          : "",
      ]
        .filter(Boolean)
        .join("\n");

      const baseUserPrompt = `${contextText ? `${contextText}\n\n` : ""}Konstruktionswunsch des Bedieners:\n${prompt}`;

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

      const buildMessages = (promptTextToSend: string): OrMessage[] => [
        { role: "system", content: sysInstruction },
        { role: "user", content: promptTextToSend },
      ];

      let responseText = await openRouterChat(buildMessages(baseUserPrompt), {
        models: DRAW_MODEL_CHAIN,
        timeoutMs: 40000,
        maxTokens: 6000,
      });
      let parsed = parseAiJsonSafely(responseText);

      // If output truncated or invalid JSON, automatically retry once with strict compact reminder
      if (!parsed) {
        console.warn(
          `/api/cad/ai-draw JSON-Parsing beim 1. Versuch fehlgeschlagen (len=${responseText?.length ?? 0}). Starte kompakten Wiederholungsversuch.`
        );
        const compactPrompt = `${baseUserPrompt}\n\nWICHTIGER HINWEIS: Halte die Antwort zwingend kompakt (< 7 KB JSON)! Maximal 18 Elemente insgesamt, nutze loftedBeams (3-4 Stationen) für Beine & Lehne, sculptedPlates für Sitzflächen und fingerJoints für Verzinkungen. Antworte NUR mit dem JSON-Objekt.`;
        responseText = await openRouterChat(buildMessages(compactPrompt), {
          models: DRAW_MODEL_CHAIN,
          timeoutMs: 30000,
          maxTokens: 5000,
          temperature: 0.1,
        });
        parsed = parseAiJsonSafely(responseText);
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

      // Rückfrage der KI: wenn sie den Wunsch für unklar hält, fragt sie nach statt zu raten.
      if (parsed.action === "ask") {
        const question =
          (typeof (parsed as { question?: unknown }).question === "string" &&
            (parsed as { question: string }).question.trim()) ||
          "Könnten Sie Ihren Wunsch bitte präzisieren (z.B. Maße, Position, welche Teile betroffen sind)?";
        res.json({
          action: "ask",
          question,
          assemblyMode: "single_component",
          componentName: parsed.componentName || "",
          description: parsed.description || "",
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

AUFGABE: Gib ein vollständig korrigiertes CAD-JSON zurück, das ALLE oben genannten Fehler behebt, sauber auf Z=0 steht, keine schwebenden Bauteile hat, und alle Teile passgenau ohne Durchdringung verbindet. Antworte NUR mit dem JSON-Objekt.`;

          const revResponseText = await openRouterChat(buildMessages(revisionPrompt), {
            models: DRAW_MODEL_CHAIN,
            timeoutMs: 28000,
            maxTokens: 5000,
            temperature: 0.1,
          });
          const revParsed = parseAiJsonSafely(revResponseText);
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
        // replace_scene wird durchgereicht, damit das Frontend die Szene ersetzt (iteratives Editieren)
        action: parsed.action === "replace_scene" ? "replace_scene" : "add_elements",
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
      const status = openRouterStatus(err);
      const httpStatus =
        status === 401 || status === 403 ? 403 : status === 429 ? 429 : status === 503 ? 503 : 500;
      res.status(httpStatus).json({
        error:
          httpStatus === 403
            ? "Zugriff verweigert (OPENROUTER_API_KEY ungültig oder fehlend)."
            : httpStatus === 429
              ? "Anfragelimit erreicht. Bitte kurz warten."
              : httpStatus === 503
                ? "Der KI-Zeichenserver ist momentan stark ausgelastet. Automatische Wiederholungen und Modell-Fallback blieben leider erfolglos — bitte in wenigen Sekunden erneut versuchen."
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
      if (!process.env.OPENROUTER_API_KEY) {
        res.status(503).json({
          error: "Der API-Schlüssel (OPENROUTER_API_KEY) ist auf dem Server nicht konfiguriert.",
        });
        return;
      }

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
- camPitchDeg (Blickwinkel nach unten in Grad, typ. 8..45), camYawDeg (-80..80), camRollDeg (Kamerakippung seitlich in Grad, bei geraden Fotos ~0), fovDeg (typ. 35..55), surfaceType, groundDetected, confidence, note.

ANTWORTFORMAT (zwingend): Antworte AUSSCHLIESSLICH mit einem einzigen validen JSON-Objekt OHNE Markdown-Codeblöcke. Fields: groundDetected (bool), surfaceType (string), groundQuadNorm (array of {u,v}), xAxisLines (array of {p1:{u,v},p2:{u,v}}), yAxisLines (same), verticalEdge ({p1:{u,v},p2:{u,v}}), placementOriginNorm ({u,v}), placementDistanceM (number), cameraHeightMm (number), referenceObjects (array of {label,p1,p2,axisKind,realSizeMm,elevationMm,distanceFromCameraM,confidence}), estimatedWidthMm (number), horizonYNorm (number), camPitchDeg (number), camYawDeg (number), camRollDeg (number), fovDeg (number), confidence (number), note (string).`;

      const visionMessages: OrMessage[] = [
        {
          role: "user",
          content: [
            { type: "text", text: promptText },
            {
              type: "image_url",
              image_url: { url: `data:${imageMimeType};base64,${cleanedBase64}` },
            },
          ],
        },
      ];

      const responseText = await openRouterChat(visionMessages, {
        models: VISION_MODEL_CHAIN,
        timeoutMs: 30000,
        maxTokens: 3000,
      });

      const rawText = responseText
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
      const status = openRouterStatus(err);
      const httpStatus =
        status === 401 || status === 403 ? 403 : status === 429 ? 429 : status === 503 ? 503 : 500;
      res.status(httpStatus).json({
        error:
          httpStatus === 403
            ? "Zugriff verweigert (OPENROUTER_API_KEY ungültig oder fehlend)."
            : httpStatus === 429
            ? "Anfragelimit erreicht. Bitte kurz warten."
            : httpStatus === 503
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