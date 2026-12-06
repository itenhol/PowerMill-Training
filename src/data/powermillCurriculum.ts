export type StrategyId =
  | "model_area_clearance"
  | "endface_bounded"
  | "constant_z"
  | "steep_shallow"
  | "rotary_4axis";

export type ToolId =
  | "wood_spiral_16"
  | "compression_12"
  | "ball_8_r4"
  | "taper_ball_6_r3";

export type LinkMode = "safe" | "skim" | "on_surface";

export type SetupType = "nesting_pins" | "vacuum_pods" | "rotary_axis";

export interface SimulatorParams {
  setupType: SetupType;
  strategy: StrategyId;
  toolId: ToolId;
  protectPlanedSides: boolean;
  pinsRetracted: boolean;
  toleranceMm: number;
  thicknessMm: number;
  stepdownMm: number;
  stepoverMm: number;
  thresholdAngleDeg: number;
  rampAngleDeg: number;
  safeZMm: number;
  linkMode: LinkMode;
  holderOverhangMm: number;
  tiltAngleDeg: number;
}

export interface ToolSpec {
  id: ToolId;
  name: string;
  powermillType: string;
  diameterMm: number;
  cornerRadiusMm: number;
  fluteLengthMm: number;
  recommendedRole: string;
  maxStepdownMm: number;
  feedMmMin: number;
}

export const TOOLS: Record<ToolId, ToolSpec> = {
  wood_spiral_16: {
    id: "wood_spiral_16",
    name: "VHW-Spiral-Schruppfräser D16",
    powermillType: "Schaftfräser (End Mill)",
    diameterMm: 16,
    cornerRadiusMm: 0,
    fluteLengthMm: 45,
    recommendedRole:
      "Schnelles Ausspanen tiefer Zapfen, Taschen und Konturen in Massivholz",
    maxStepdownMm: 14,
    feedMmMin: 6500,
  },
  compression_12: {
    id: "compression_12",
    name: "Kompressionsfräser D12 (Pos./Neg.)",
    powermillType: "Schaftfräser (End Mill)",
    diameterMm: 12,
    cornerRadiusMm: 0,
    fluteLengthMm: 38,
    recommendedRole:
      "Ausrissfreies Umfahren und Stirnseiten-Schlichten von gehobelten Holzlatten",
    maxStepdownMm: 10,
    feedMmMin: 5500,
  },
  ball_8_r4: {
    id: "ball_8_r4",
    name: "Kugelfräser D8 R4 (Holz-Poliert)",
    powermillType: "Kugelfräser (Ball Nosed)",
    diameterMm: 8,
    cornerRadiusMm: 4,
    fluteLengthMm: 32,
    recommendedRole:
      "5-Achs RTCP-Schlichten von Freiform-Konturen & Drehapparat-Teilen (einfache Kantenradien oben/unten -> Oberfrästisch!)",
    maxStepdownMm: 3.5,
    feedMmMin: 4200,
  },
  taper_ball_6_r3: {
    id: "taper_ball_6_r3",
    name: "Konischer Kugelfräser D6 R3 (Lang)",
    powermillType: "Konischer Kugelfräser (Tapered Ball)",
    diameterMm: 6,
    cornerRadiusMm: 3,
    fluteLengthMm: 48,
    recommendedRole:
      "Tiefe 5-Achs-Bearbeitung an erhöhten Saugern und schmalen Stirnseitennuten",
    maxStepdownMm: 2.5,
    feedMmMin: 3600,
  },
};

export interface StrategySpec {
  id: StrategyId;
  name: string;
  category: "Schruppen" | "Stirnseiten & Schlichten" | "5-Achs / Drehapparat";
  ribbonPath: string;
  summary: string;
  bestFor: string;
}

export const STRATEGIES: Record<StrategyId, StrategySpec> = {
  model_area_clearance: {
    id: "model_area_clearance",
    name: "3D-Modell-Schruppen (Holz-Taschen)",
    category: "Schruppen",
    ribbonPath: "Start > Werkzeugwege > 3D-Modell-Schruppen",
    summary:
      "Trägt grobes Übermaß an Stirnseiten, Zapfen oder Aussparungen ab. Über Begrenzungen bleiben vorgehobelte Längsseiten unberührt.",
    bestFor:
      "Zapfen absetzen, tiefe Ausklinkungen und Schruppen von Massivholz-Rohlingen.",
  },
  endface_bounded: {
    id: "endface_bounded",
    name: "Begrenztes Stirnseiten-Schlichten",
    category: "Stirnseiten & Schlichten",
    ribbonPath:
      "Werkzeugweg > Begrenzung (Ausgewählte Fläche) + Schlichten",
    summary:
      "Bearbeitet ausschließlich die Stirnseiten der gehobelten Holzlatte. Vorgehobelte Längsseiten werden über Begrenzungen / Komponentenschutz gesperrt.",
    bestFor:
      "Vierseitig gehobelte Latten auf den 4 Anschlagpins, bei denen nur die Enden geschlichtet werden.",
  },
  constant_z: {
    id: "constant_z",
    name: "Konstant-Z-Schlichten (Stirnflächen & Zapfen)",
    category: "Stirnseiten & Schlichten",
    ribbonPath: "Start > Werkzeugwege > Schlichten > Konstant-Z-Schlichten",
    summary:
      "Schlichtet senkrechte oder steile Stirnflächen und Zapfenwangen ebenenweise ohne Absatzmarken. Obere/untere Kantenradien werden dabei ausgespart (Oberfrästisch).",
    bestFor: "Steile Stirnseiten, Zapfen und präzise Passflächen im Holzbau.",
  },
  steep_shallow: {
    id: "steep_shallow",
    name: "5-Achs Steil- und Flachschlichten (RTCP)",
    category: "5-Achs / Drehapparat",
    ribbonPath:
      "Start > Werkzeugwege > Schlichten > Steil- und Flachschlichten + Werkzeugachse",
    summary:
      "Kombiniert Konstant-Z und Versatz mit geschwenkter Werkzeugachse (echtes RTCP G43.4 auf Syntec F01-610MA-E-5-SEP) für schräge Stirnseiten und seitliche Anstellungen auf erhöhten Saugern.",
    bestFor:
      "Geschwungene Handläufe, schräge Stirnseiten und komplexe Konturen auf erhöhten Saugelementen.",
  },
  rotary_4axis: {
    id: "rotary_4axis",
    name: "Drehapparat / Rotations-Schlichten",
    category: "5-Achs / Drehapparat",
    ribbonPath:
      "Start > Werkzeugwege > Schlichten > Rotations-Schlichten (Drehachse)",
    summary:
      "Berechnet kontinuierliche Spiral- oder Längsbahnen um eine definierte Rotationsachse für den zusätzlichen Drehapparat auf der Syntec-CNC.",
    bestFor:
      "Gedrechselte oder profilierte Holzstangen, Tischbeine und Rundprofile im Drehapparat.",
  },
};

export interface SetupSpec {
  id: SetupType;
  name: string;
  shortName: string;
  tableOffsetMm: number;
  description: string;
}

export const SETUPS: Record<SetupType, SetupSpec> = {
  nesting_pins: {
    id: "nesting_pins",
    name: "Nestingtisch mit 4 pneumatischen Positionierpunkten",
    shortName: "4 Anschlagpins (Nesting)",
    tableOffsetMm: 0,
    description:
      "Gehobelte Holzlatte liegt plan auf dem Nestingtisch, ausgerichtet an den 4 ausfahrbaren Anschlagbolzen. Nach dem Vakuum-Spannen müssen die Pins abgesenkt werden!",
  },
  vacuum_pods: {
    id: "vacuum_pods",
    name: "Erhöhte Saugelemente auf Nestingtisch (+65 mm)",
    shortName: "Erhöhte Sauger (+65 mm)",
    tableOffsetMm: 65,
    description:
      "Bauteil sitzt 65 mm erhöht auf Vakuumsaugern für seitliche 5-Achs-Anstellungen und freie Stirnseitenbearbeitung ohne Tischtouch.",
  },
  rotary_axis: {
    id: "rotary_axis",
    name: "Zusätzlicher Drehapparat (A-Achse + Reitstock)",
    shortName: "Drehapparat (4./5. Achse)",
    tableOffsetMm: 95,
    description:
      "Holzrohling ist zwischen Spannfutter und Reitstock eingespannt. Die Drehachse liegt mittig im Werkstück (Z0 = Drehmitte).",
  },
};

export interface ParameterRow {
  field: string;
  recommended: string;
  effect: string;
}

export interface TutorialQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface TutorialStep {
  id: string;
  title: string;
  ribbonPath: string;
  summary: string;
  instructions: string[];
  parameters: ParameterRow[];
  docWarning?: string;
  simulatorPreset?: Partial<SimulatorParams>;
}

export interface TutorialModule {
  id: string;
  index: string;
  title: string;
  duration: string;
  level: "Grundlagen" | "Aufbau" | "5-Achs & Syntec";
  docReference: string;
  overview: string;
  steps: TutorialStep[];
  quiz: TutorialQuestion[];
}

export const TUTORIAL_MODULES: TutorialModule[] = [
  {
    id: "mod-setup",
    index: "01",
    title: "Nullpunkte auf Nestingtisch, 4 Anschlagpins & erhöhten Saugern",
    duration: "15 Min.",
    level: "Grundlagen",
    docReference:
      "PowerMill 2022 Dokumentation · Arbeitsebenen, Rohteil & Spannmittel",
    overview:
      "Auf Ihrer 5-Achs-Syntec-CNC entscheidet die saubere Arbeitsebene über Crash oder sichere Serie: Liegt die gehobelte Holzlatte direkt auf den 4 Anschlagpunkten am Nestingtisch, sitzt der Nullpunkt anders als auf erhöhten Saugelementen oder im Drehapparat.",
    steps: [
      {
        id: "mod1-s1",
        title: "Arbeitsebene exakt an den 4 Positionierpunkten ausrichten",
        ribbonPath: "Start > Setup > Arbeitsebene erstellen",
        summary:
          "Wenn Sie eine vierseitig gehobelte Holzlatte an die pneumatisch hochgefahrenen Positionierpunkte anlegen, bilden zwei Anschlagpunkte in X und zwei in Y eine reproduzierbare Anschlagkante.",
        instructions: [
          "Importieren Sie Ihr Holz-Bauteilmodell (STEP/IGES) und prüfen Sie, dass +Z senkrecht nach oben zur Spindel zeigt.",
          "Legen Sie das Rohteil (Block) exakt auf das gehobelte Lattenmaß (z. B. Aufmaß an den Längsseiten = 0,0 mm, Aufmaß an den Stirnseiten = +3 bis +5 mm für sauberes Ablängen/Schlichten).",
          "Erstellen Sie eine Arbeitsebene (z. B. 'G54_Anschlag_Pins') genau an der Ecke der beiden Anschlagachsen und auf Höhe der Nestingtisch-Oberfläche (Z=0) oder Latten-Oberkante — identisch zur Syntec-Einmessung.",
          "Aktivieren Sie diese Arbeitsebene im Explorer per Rechtsklick > Aktivieren, bevor Sie einen Werkzeugweg berechnen.",
        ],
        parameters: [
          {
            field: "Arbeitsebene (Nesting)",
            recommended: "G54_Pins_Ecke (Z0 = Tisch oder Oberkante)",
            effect:
              "Stimmt exakt mit den 4 pneumatischen Anschlagbolzen auf dem Tisch überein.",
          },
          {
            field: "Rohteil-Ausdehnung (Längs)",
            recommended: "+0,0 mm (Endmaß gehobelt)",
            effect:
              "Verhindert unnötige Schrupp- oder Schlichtbahnen entlang der gehobelten Flächen.",
          },
          {
            field: "Rohteil-Ausdehnung (Stirn)",
            recommended: "+3,0 mm bis +8,0 mm",
            effect:
              "Gibt Zugabe für den sauberen Schlichtschnitt an beiden Stirnseiten.",
          },
        ],
        docWarning:
          "Kritisch für den Maschinenablauf: Fahren Sie die 4 pneumatischen Positionierpunkte nach dem Einschalten des Vakuums unbedingt wieder ein (bzw. hinterlegen Sie im Syntec-Startmakro einen M-Befehl zur Kontrolle), bevor der Fräser die Stirnseiten anfährt!",
        simulatorPreset: {
          setupType: "nesting_pins",
          strategy: "endface_bounded",
          pinsRetracted: true,
          protectPlanedSides: true,
          safeZMm: 22,
        },
      },
      {
        id: "mod1-s2",
        title: "Erhöhte Saugelemente als Spannmittel (Klammern) definieren",
        ribbonPath: "Explorer > Modell / Spannmittel > Block / STL importieren",
        summary:
          "Bei Werkstücken auf erhöhten Saugelementen liegt das Holz 50–80 mm über dem Nestingtisch. PowerMill muss die Sauger-Positionen kennen — sowohl für 5-Achs-Schwenkbewegungen als auch beim Durchbohren von oben.",
        instructions: [
          "Legen Sie Ihre Saugelemente als einfaches CAD-Modell (Quader/Zylinder in exakter Saugerhöhe und Position) in einem eigenen Layer oder unter 'Modell' als Spannmittel an.",
          "Prüfen Sie vor dem Bohren von Durchgangslöchern von oben unbedingt, ob kein Saugelement direkt unter den Bohrpunkten liegt — planen Sie mind. +6 mm Sicherheitsabstand zwischen Bohrerradius und Saugerkante ein!",
          "Setzen Sie in den Strategie-Einstellungen unter 'Komponenten-Dicke' (Thickness Sets) die Sauger als 'Klammer / Kollision' mit einem Sicherheitsabstand (z. B. 3,0 bis 5,0 mm).",
          "Achten Sie darauf, dass bei 5-Achs-Kopfneigungen an Stirnseiten oder seitlichen Langlöchern die Sauger weit genug eingerückt sind.",
        ],
        parameters: [
          {
            field: "Spannmittel-Kollisionsabstand",
            recommended: "3,0 mm – 5,0 mm (≥ 6 mm zu Durchgangsbohrungen)",
            effect:
              "Verhindert das Anbohren von Saugern beim Durchbohren sowie Schwenk-Kollisionen.",
          },
          {
            field: "Tisch-Unterkante vs. Bauteil",
            recommended: "Z-Null auf Nestingtisch oder Werkstück-Oberkante festlegen",
            effect:
              "Verhindert Verwechslungen zwischen Nestingtisch-Z0 und Saugerhöhe (+65 mm).",
          },
        ],
        simulatorPreset: {
          setupType: "vacuum_pods",
          strategy: "steep_shallow",
          safeZMm: 25,
          holderOverhangMm: 38,
        },
      },
    ],
    quiz: [
      {
        id: "q1-1",
        question:
          "Wie stellen Sie das Rohteil (Block) in PowerMill 2022 für eine bereits vierseitig exakt gehobelte Holzlatte ein, bei der nur die Stirnseiten zu bearbeiten sind?",
        options: [
          "In alle Richtungen +15 mm Übermaß geben, damit PowerMill die ganze Latte neu abfräst.",
          "An den gehobelten Längsseiten 0,0 mm Ausdehnung belassen und nur an den Stirnseiten (z. B. +3 bis +5 mm) Aufmaß zugeben.",
          "Gar kein Rohteil definieren.",
        ],
        correctIndex: 1,
        explanation:
          "Durch 0,0 mm Aufmaß an den Längsseiten weiß PowerMill, dass dort kein Material abgetragen werden muss, und konzentriert sich auf die Stirnseiten.",
      },
      {
        id: "q1-2",
        question:
          "Warum sollten erhöhte Saugelemente in PowerMill als Spannmittel/Klammern hinterlegt werden?",
        options: [
          "Damit PowerMill bei der Berechnung und Kollisionsprüfung die Saugerkörper und den Schwenkbereich des 5-Achs-Kopfes sicher umfahren kann.",
          "Damit sich die Spindeldrehzahl automatisch verdoppelt.",
          "Nur für die optische Darstellung ohne Einfluss auf die Berechnung.",
        ],
        correctIndex: 0,
        explanation:
          "Als Spannmittel (Klammer) definierte Sauger werden bei der automatischen Kollisionsprüfung und den Verbindungen berücksichtigt.",
      },
    ],
  },
  {
    id: "mod-wood-tools",
    index: "02",
    title: "Holzfräser, Drallrichtung & Halterfreiheit bei 5-Achs-Neigung",
    duration: "16 Min.",
    level: "Grundlagen",
    docReference:
      "PowerMill 2022 Dokumentation · Werkzeuge, Schaft & Haltergeometrie",
    overview:
      "Massivholz reagiert empfindlich auf Faserverlauf und Schnittdruck. Gleichzeitig benötigt der 5-Achs-Fräskopf Ihrer Syntec-Maschine eine exakte Haltergeometrie (z. B. HSK-F63 oder ISO30 Mutter), damit beim Schwenken an Stirnseiten nichts am Bauteil oder Sauger streift.",
    steps: [
      {
        id: "mod2-s1",
        title: "Passende Fräsergeometrie für Längs- und Stirnholz anlegen",
        ribbonPath: "Werkzeug > Erstellen > Schaftfräser / Kugelfräser",
        summary:
          "Während ein VHW-Schruppspiralfräser schnell Volumen abträgt, sorgt ein Kompressionsfräser (positiver Drall unten, negativer Drall oben) an Ober- und Unterkante von Holzlatten für ausrissfreie Schnittkanten.",
        instructions: [
          "Legen Sie im Explorer unter 'Werkzeuge' Ihre realen Holzwerkzeuge mit exaktem Schneidendurchmesser und Nutzlänge an.",
          "Hinterlegen Sie bei konischen Kugelfräsern (für tiefe 5-Achs-Konturen) den Spitzenradius und den exakten Kegelwinkel.",
          "Tragen Sie unter 'Schnittdaten' holzgerechte Vorschübe (z. B. 3.500–7.000 mm/min bei 16.000–20.000 U/min) ein, damit das Holz nicht verbrennt.",
        ],
        parameters: [
          {
            field: "Spindeldrehzahl (Holz)",
            recommended: "16.000 – 20.000 U/min",
            effect: "Sauberer Schnitt ohne Faserquetschen bei hoher Zahnfrequenz.",
          },
          {
            field: "Schnittvorschub (Vorschub)",
            recommended: "4.000 – 7.000 mm/min",
            effect:
              "Verhindert Brandspuren durch zu langes Reiben am selben Punkt.",
          },
          {
            field: "Auskraglänge (Overhang)",
            recommended: "So kurz wie möglich, mind. Bearbeitungs- + Schwenktiefe",
            effect:
              "Vermeidet Vibrationen bei schmalen Holzfräsern und sichert Halterfreigang.",
          },
        ],
      },
      {
        id: "mod2-s2",
        title: "HSK/ISO-Spannmutter im Halter-Dialog exakt abbilden",
        ribbonPath: "Werkzeug-Dialog > Registerkarte Halter & Überhang",
        summary:
          "Bei der 5-Achs-Bearbeitung an Stirnseiten neigt die Spindel bis zu 90°. Ohne reale Halterkontur (Spannzangenmutter + Konus) kann die Spindelmutter an die gehobelte Lattenoberkante oder an ein Nachbarteil schlagen.",
        instructions: [
          "Messen Sie den Außendurchmesser Ihrer Spannzangenmutter (z. B. ER32 = 50 mm) und die Länge bis zum Spindelkörper.",
          "Tragen Sie diese Stufen im Register 'Halter' des PowerMill-Werkzeugs ein.",
          "Aktivieren Sie im Werkzeugweg-Dialog die 'Automatische Kollisionsprüfung' mit Schaftabstand ≥ 0,5 mm und Halterabstand ≥ 2,0 mm.",
        ],
        parameters: [
          {
            field: "Halterabstand",
            recommended: "2,0 mm – 3,0 mm",
            effect: "Schützt Spannmutter und Holzoberfläche bei 5-Achs-RTCP-Wegen.",
          },
          {
            field: "Schaftabstand",
            recommended: "0,5 mm – 1,0 mm",
            effect: "Verhindert Reibung und Brandflecken durch den glatten Schaft.",
          },
        ],
        simulatorPreset: {
          setupType: "vacuum_pods",
          strategy: "constant_z",
          toolId: "taper_ball_6_r3",
          holderOverhangMm: 38,
        },
      },
    ],
    quiz: [
      {
        id: "q2-1",
        question:
          "Was passiert in der Holzbearbeitung, wenn der Schnittvorschub deutlich zu niedrig gewählt wird bei hoher Drehzahl (z. B. 18.000 U/min)?",
        options: [
          "Die Reibungshitze steigt stark an — es entstehen Brandspuren am Holz und die Schneide stumpft vorzeitig ab.",
          "Das Holz wird spiegelglatt ohne Wärmeentwicklung.",
          "Der Vorschub hat keinen Einfluss auf Brandspuren.",
        ],
        correctIndex: 0,
        explanation:
          "Holz benötigt einen ausreichenden Zahnvorschub (Spanabnahme pro Zahn), damit die Schneide schneidet statt reibt und die Wärme mit dem Span abgeführt wird.",
      },
    ],
  },
  {
    id: "mod-planed-sides",
    index: "03",
    title: "Gehobelte Längsseiten schützen & Stirnseiten ausrissfrei schlichten",
    duration: "22 Min.",
    level: "Aufbau",
    docReference:
      "PowerMill 2022 Dokumentation · Begrenzungen, Komponentenschutz & Stirnbearbeitung",
    overview:
      "Ihre zentrale Anforderung: Die Längsseiten der Holzlatten sind bereits gehobelt und maßhaltig — die CNC darf diese nicht mehr berühren oder schlichten. Nur die Stirnseiten (und lokale Konturen) sollen gefräst werden.",
    steps: [
      {
        id: "mod3-s1",
        title: "Methode 1: Begrenzungen (Boundaries) 'Ausgewählte Fläche' nutzen",
        ribbonPath: "Begrenzung > Erstellen > Ausgewählte Fläche",
        summary:
          "Mit einer Flächenbegrenzung schränken Sie jeden 3D-Werkzeugweg exakt auf die gewünschten Stirnflächen ein, sodass die gehobelten Längsseiten vollständig ausgelassen werden.",
        instructions: [
          "Wählen Sie im Grafikbereich per Mausklick (oder Shift+Klick) ausschließlich die zu fräsenden Stirnflächen aus — die gehobelten Längsseiten bleiben abgewählt.",
          "Klicken Sie auf Begrenzung > Erstellen > Ausgewählte Fläche und wählen Sie je nach Werkzeugkontakt 'Innen' oder 'Auf' (Toleranz 0,02 mm).",
          "Weisen Sie diese Begrenzung im Strategie-Dialog unter dem Reiter 'Begrenzung' (Begrenzungstyp: Werkzeugweg innerhalb halten) zu.",
        ],
        parameters: [
          {
            field: "Begrenzungstyp",
            recommended: "Ausgewählte Fläche (Innen / Begrenzt)",
            effect:
              "Sperrt den gesamten Werkzeugweg strikt auf die markierten Stirnbereiche.",
          },
          {
            field: "Aufmaß (Stirnseite Schlichten)",
            recommended: "0,00 mm",
            effect: "Fräst die Stirnseite direkt auf Endmaß.",
          },
        ],
      },
      {
        id: "mod3-s2",
        title: "Oberfrästisch-Praxis: Kantenradien aussparen & Stirnholz ausrissfrei fräsen",
        ribbonPath:
          "Werkzeugweg-Dialog > Komponentendicke / Begrenzung + Z-Limits",
        summary:
          "Noch schneller als jedes Kugelfräser-Schlichten: Obere und untere Kantenradien am Bauteil werden im Holzbau von Hand am Oberfrästisch gefertigt. PowerMill bearbeitet gezielt nur Stirnseiten, Zapfen, seitliche Langlöcher und Durchgangsbohrungen.",
        instructions: [
          "Sparen Sie obere und untere Kantenradien über Z-Grenzen (Max/Min Z) oder den Bearbeitungsmodus 'Ignorieren' in der Komponentendicke komplett aus — Sie sparen dadurch oft 70–80 % Maschinenlaufzeit.",
          "Markieren Sie alle gehobelten Längsflächen und setzen Sie diese im Punkt 'Komponentendicke' auf 'Kollision' (+0,2 mm Sicherheitsabstand), damit beim Stirnfräsen keine Riefe in die gehobelte Seitenfläche gezogen wird.",
          "Legen Sie für Durchgangsbohrungen von oben einen Featureset ('Bohrungen') mit Durchbohr-Zugabe (+2 mm unter Werkstück-Unterkante) an — immer nur dort, wo kein Saugelement darunter sitzt.",
          "Verwenden Sie beim Stirnfräsen als An- und Abfahrbewegung 'Horizontaler Bogen' außerhalb der Werkstückkante, um Faser-Ausrisse am Stirnholz-Eck zu vermeiden!",
        ],
        parameters: [
          {
            field: "Kantenradien oben/unten",
            recommended: "Aussparen (manuell am Oberfrästisch)",
            effect:
              "Ersetzt langsame 3D-Kugelfräser-Durchgänge durch einen schnellen Handarbeitsgang.",
          },
          {
            field: "Einfahrt / Ausfahrt (Stirnholz)",
            recommended: "Horizontaler Bogen (verlängert / tangential)",
            effect:
              "Verhindert das Wegsplittern der Querfaser an der Austrittskante.",
          },
          {
            field: "Durchgangsbohrungen (Z)",
            recommended: "Bohrtiefe = Teilstärke + 2,0 mm (Tiefloch-Zyklus)",
            effect:
              "Sauberer Durchbruch auf der Unterseite ohne Sauger-Beschädigung.",
          },
        ],
        docWarning:
          "Typischer Fehler bei Stirnholz & Radien: Verschwenden Sie keine CNC-Zeit für das Abzeilen einfacher Längs- und Kantenradien mit dem Kugelfräser, und prüfen Sie bei Durchgangslöchern vorab jede Saugerposition!",
        simulatorPreset: {
          setupType: "nesting_pins",
          strategy: "endface_bounded",
          toolId: "compression_12",
          protectPlanedSides: true,
          pinsRetracted: true,
          thicknessMm: 0.0,
          stepdownMm: 4.0,
          stepoverMm: 1.5,
        },
      },
    ],
    quiz: [
      {
        id: "q3-1",
        question:
          "Wie verhindern Sie in PowerMill 2022 zuverlässig, dass eine Schlichtstrategie auch über die bereits gehobelten Längsseiten fährt?",
        options: [
          "Indem Sie eine Begrenzung vom Typ 'Ausgewählte Fläche' nur auf die Stirnseiten legen und/oder die Längsseiten in der Komponentendicke schützen.",
          "Indem Sie die Toleranz auf 5,0 mm setzen.",
          "Das ist in PowerMill nicht möglich; man muss die Längsflächen im NC-Code manuell löschen.",
        ],
        correctIndex: 0,
        explanation:
          "PowerMill erlaubt sowohl präzise Flächenbegrenzungen als auch Komponentendicke-Sets (Ignorieren/Kollision), um vorgehobelte Flächen komplett auszusparen.",
      },
      {
        id: "q3-2",
        question:
          "Welche An- und Abfahrbewegung beugt Faser-Ausrissen beim Stirnseitenfräsen am besten vor?",
        options: [
          "Senkrechtes Einstechen direkt an der Werkstückkante.",
          "Tangentiale Verlängerung / Horizontaler Bogen über die Materialkante hinaus.",
          "Eilgangbewegung direkt bis auf 0,0 mm an die Kante.",
        ],
        correctIndex: 1,
        explanation:
          "Durch tangentiales Ein- und Ausfahren über die Bauteilkante hinaus wird die Querfaser sauber abgeschert statt weggedrückt.",
      },
    ],
  },
  {
    id: "mod-5axis-rotary",
    index: "04",
    title: "5-Achs RTCP (Syntec F01-610MA-E-5-SEP), seitliche Langlöcher & Drehapparat",
    duration: "24 Min.",
    level: "5-Achs & Syntec",
    docReference:
      "PowerMill 2022 Dokumentation · 5-Achs RTCP, Seiten-Arbeitsebenen & Rotationsbearbeitung",
    overview:
      "Ihre Syntec-Steuerung F01-610MA-E-5-SEP beherrscht echtes 5-Achs-RTCP (G43.4, Postprozessor 5-AC-RTCP.pmoptz). Damit fahren Sie sowohl geschwenkte Seitenbearbeitungen (seitliche Langlöcher und schräge Stirnseiten auf erhöhten Saugern) als auch kontinuierliche 5-Achs-Bahnen und den Drehapparat.",
    steps: [
      {
        id: "mod4-s1",
        title: "Seitliche Langlöcher & schräge Stirnseiten mit 5-Achs RTCP",
        ribbonPath:
          "Arbeitsebene > Erstellen (Seitenfläche) + Feature-Taschenfräsen / Werkzeugachse",
        summary:
          "Seitliche Einfräsungen (Langlöcher in den Längsflanken) sitzen bei erhöhten Saugern meist 90° geschwenkt zur Z-Achse. Mit einer lokalen Seiten-Arbeitsebene und dem RTCP-Postprozessor (5-AC-RTCP.pmoptz) verrechnet die Syntec F01-610MA-E-5-SEP die Werkzeugspitze automatisch.",
        instructions: [
          "Erstellen Sie für jedes seitliche Langloch (links -X oder rechts +X) eine Arbeitsebene (z. B. 'WP_Langloch_1'), deren Z-Achse direkt aus der Seitenwand herauszeigt.",
          "Erkennen Sie das Langloch als Feature (Feature-Tasche) oder Begrenzung und fräsen Sie es mit 'Feature-Taschen-Schruppen' bzw. 2D-Kurvenprofil mit passendem VHW-Fräser (z. B. D8).",
          "Für echte 5-Achs-Simultan- oder geschwenkte Stirnbearbeitungen wählen Sie unter 'Werkzeugachse' die Ausrichtung (z. B. Anstellen / Vorangehend) — durch RTCP G43.4 bleibt die Werkzeugspitze unabhängig von der genauen Werkzeuglänge im Postprozessor exakt auf Bahn.",
        ],
        parameters: [
          {
            field: "Syntec RTCP-Modus",
            recommended: "Aktiv (G43.4 über 5-AC-RTCP.pmoptz)",
            effect:
              "Steuerung kompensiert Schwenkdrehpunkt der Spindel direkt an der Werkzeugspitze.",
          },
          {
            field: "Seitliche Langlöcher",
            recommended: "Seiten-Arbeitsebene (±90° um Y) + Feature-Tasche",
            effect:
              "Sauberes horizontales Einfräsen von Beschlag- oder Zapfenlanglöchern.",
          },
        ],
        simulatorPreset: {
          setupType: "vacuum_pods",
          strategy: "steep_shallow",
          toolId: "compression_12",
          tiltAngleDeg: 25,
          safeZMm: 30,
          holderOverhangMm: 42,
        },
      },
      {
        id: "mod4-s2",
        title: "Zusätzlicher Drehapparat: Rotationsbearbeitung in PowerMill 2022",
        ribbonPath:
          "Start > Werkzeugwege > Schlichten > Rotations-Schlichten (oder 4-Achs-Muster)",
        summary:
          "Für gedrehte, tordierte oder rundum profilierte Holzteile spannen Sie das Rohteil in den Drehapparat. In PowerMill definiert eine zentrale Arbeitsebene die Drehachse.",
        instructions: [
          "Legen Sie eine Arbeitsebene exakt auf die Rotationsmitte des Drehapparats (typisch X-Achse = Drehachse für A-Achse, oder Y-Achse für B-Achse — passend zum Syntec-Postprozessor!).",
          "Wählen Sie als Rohteil den Typ 'Zylinder' entlang dieser Drehachse.",
          "Nutzen Sie 'Rotations-Schlichten' (Rotary Finishing) mit Bahntyp 'Spirale' für nahtlose Oberflächen ohne Rückzugsmarken entlang der Holzmaserung.",
          "Halten Sie unter 'Begrenzung' einen klaren Sicherheitsabstand zum Spannfutter und zur Reitstockspitze ein.",
        ],
        parameters: [
          {
            field: "Drehachse (Arbeitsebene)",
            recommended: "Mitte Spannfutter / Reitstock (X oder Y)",
            effect: "Synchronisiert PowerMill mit der realen Achse des Drehapparats.",
          },
          {
            field: "Rotations-Bahntyp",
            recommended: "Spirale (kontinuierlich) oder Linie",
            effect:
              "Vermeidet unnötiges Abheben und reduziert Verweilmarken am Holz.",
          },
          {
            field: "Futter-Sicherheitsabstand",
            recommended: "≥ 25 mm vor Spannbacken",
            effect: "Verhindert sicheren Crash in das Metall-Spannfutter.",
          },
        ],
        simulatorPreset: {
          setupType: "rotary_axis",
          strategy: "rotary_4axis",
          toolId: "ball_8_r4",
          stepoverMm: 1.4,
          safeZMm: 28,
        },
      },
    ],
    quiz: [
      {
        id: "q4-1",
        question:
          "Wie bearbeiten Sie seitliche Einfräsungen (Langlöcher) an einer auf erhöhten Saugern gespannten Holzlatte auf Ihrer Syntec F01-610MA-E-5-SEP am sichersten?",
        options: [
          "Über eine Seiten-Arbeitsebene (Z zeigt aus der Seitenflanke) und Ausgabe über den RTCP-Postprozessor (5-AC-RTCP.pmoptz), nachdem ausreichend Sauger- und Tischabstand geprüft wurde.",
          "Das Langloch von oben mit dem D16-Schrupper quer durch die gehobelte Seitenwand reißen.",
          "Nur mit 3 Achsen ohne Neigung programmieren.",
        ],
        correctIndex: 0,
        explanation:
          "Mit einer auf die Seitenflanke ausgerichteten Arbeitsebene und aktivem RTCP (G43.4) taucht die Spindel sauber horizontal in das Langloch ein.",
      },
    ],
  },
  {
    id: "mod-syntec-safety",
    index: "05",
    title: "Sicherheitshöhen über Saugern, Kollisionsprüfung & Syntec-NC-Ausgabe",
    duration: "18 Min.",
    level: "5-Achs & Syntec",
    docReference:
      "PowerMill 2022 Dokumentation · Eilgangshöhen, Verifizierung & NC-Programme",
    overview:
      "Die größte Unfallquelle bei erhöhten Saugelementen und 5-Achs-Köpfen sind zu niedrig eingestellte Sicherheitshöhen beim Eilgangswechsel (G0) oder ein fehlender Verfahrbereichscheck vor der Syntec-Ausgabe.",
    steps: [
      {
        id: "mod5-s1",
        title: "Sicheren Z-Bereich (Safe Z) über Saugern & Schwenkbereich absichern",
        ribbonPath: "Werkzeugweg > Anfahren und Verbinden > Z-Höhen",
        summary:
          "Bei erhöhten Saugern (+65 mm) und einem langen Werkzeug im 5-Achs-Kopf genügt es nicht, nur 5 mm über dem Bauteil zurückzuziehen — beim Einschwenken taucht der Kopf seitlich ab!",
        instructions: [
          "Setzen Sie den Sicheren Z-Bereich (Safe Z) bei Nesting-Teilen auf mind. +20 mm über Rohteil-Oberkante (bei ausgefahrenen Pins wären selbst +30 mm zu prüfen!).",
          "Erhöhen Sie den Sicheren Z-Bereich bei Teilen auf erhöhten Saugern oder 5-Achs-Schwenkbewegungen auf +30 bis +50 mm über dem höchsten Bauteilpunkt.",
          "Stellen Sie 'Lange Verbindungen' auf 'Sicher' und 'Kurze Verbindungen' innerhalb einer Stirnseite auf 'Gleitend (Skim)' — so sparen Sie Zeit, ohne das Überfahren von Saugern zu riskieren.",
        ],
        parameters: [
          {
            field: "Sicherer Z-Bereich (Safe Z)",
            recommended: "+25 mm bis +50 mm über Werkstück",
            effect:
              "Garantiert kollisionsfreies Schwenken und Verfahren über Sauger und Anschläge.",
          },
          {
            field: "Eintauchsicherheitsabstand",
            recommended: "3,0 mm – 5,0 mm",
            effect:
              "Rechtzeitiges Umschalten von Eilgang (G0) auf Vorschub vor Holzkontakt.",
          },
        ],
      },
      {
        id: "mod5-s2",
        title: "MTD-Modell deaktivieren & RTCP NC-Code für Syntec F01-610MA-E-5-SEP schreiben",
        ribbonPath: "Maschinenwerkzeug > Deaktivieren · Explorer > NC-Programme",
        summary:
          "Für Ihre CNC Uniontech gilt eine eiserne Regel: Das Maschinenmodell (5-ACHH-MTD-250123.mtd) darf beim Generieren des NC-Codes NICHT eingeschaltet sein, da es nicht synchron mit dem RTCP-Postprozessor (5-AC-RTCP.pmoptz) läuft.",
        instructions: [
          "Führen Sie für jeden Werkzeugweg 'Werkzeugweg prüfen' (Kollision & Verletzung) durch und prüfen Sie, ob alle Durchgangslöcher frei von den Saugern liegen.",
          "Schalten Sie das Maschinenmodell im Explorer bzw. über 'Maschinenwerkzeug > Ausblenden & Deaktivieren' (Makro: DEACTIVATE MACHINETOOL + UNDRAW MACHINETOOL) zwingend aus, BEVOR Sie auf 'NC-Programm schreiben' klicken!",
          "Wählen Sie im NC-Programm den Postprozessor '5-AC-RTCP.pmoptz' (D:\\Iten-Holz\\Maschinen\\CNC Uniontech\\PM\\5-AC-RTCP.pmoptz) sowie Ihre G54-Ausgabearbeitsebene.",
        ],
        parameters: [
          {
            field: "Postprozessor (Uniontech)",
            recommended: "5-AC-RTCP.pmoptz (RTCP G43.4 aktiv)",
            effect: "Korrekte 5-Achs-RTCP-Ausgabe für Syntec F01-610MA-E-5-SEP.",
          },
          {
            field: "MTD vor NC-Ausgabe",
            recommended: "Deaktiviert (DEACTIVATE MACHINETOOL)",
            effect: "Verhindert Achsfehler durch unsynchrone MTD-Kinematik.",
          },
        ],
        docWarning:
          "Wichtig bei CNC Uniontech: Ist 5-ACHH-MTD-250123.mtd beim NC-Schreiben noch aktiv, übernimmt PowerMill ggf. fehlerhafte MTD-Kinematikwerte statt der echten RTCP-Postprozessor-Transformation! Achten Sie außerdem auf den ersten Anlauf mit 25 % Override und eingefahrenen 4 Anschlagpins.",
      },
    ],
    quiz: [
      {
        id: "q5-1",
        question:
          "Welche Verbindungs-Einstellung spart Zeit beim Stirnseiten-Schlichten, ohne die Sicherheit beim Wechsel zwischen weit entfernten Werkstücken auf erhöhten Saugern zu gefährden?",
        options: [
          "Kurze Verbindungen auf 'Gleitend (Skim)' und Lange Verbindungen auf 'Sicher'.",
          "Alle Verbindungen auf 'Auf Fläche' stellen und Safe Z auf 1 mm absenken.",
          "Eilgang komplett abschalten.",
        ],
        correctIndex: 0,
        explanation:
          "Gleitend (Skim) hält kurze Übergänge an derselben Stirnseite flach, während 'Sicher' bei weiten Sprüngen über Sauger und Spannmittel auf Safe Z abhebt.",
      },
    ],
  },
];

export interface ExerciseCheckResult {
  passed: boolean;
  label: string;
  detail: string;
}

export interface PracticalExercise {
  id: string;
  number: string;
  title: string;
  material: string;
  difficulty: "Einsteiger" | "Fortgeschritten" | "Prüfungsniveau";
  brief: string;
  targetSpecs: string[];
  initialParams: SimulatorParams;
  evaluate: (
    params: SimulatorParams,
    metrics: ComputedMetrics
  ) => ExerciseCheckResult[];
}

export interface ComputedMetrics {
  pathLengthMm: number;
  zSlices: number;
  cuspHeightMm: number;
  mrrCm3Min: number;
  estimatedMinutes: number;
  collisionRisk: boolean;
  pinCrashRisk: boolean;
  podRisk: boolean;
  sideProtectionWarning: boolean;
  overloadRisk: boolean;
  plungeRisk: boolean;
  warnings: string[];
}

export function computeCamMetrics(params: SimulatorParams): ComputedMetrics {
  const tool = TOOLS[params.toolId];
  const partHeightMm = 32;
  const partWidthMm = 90;
  const partLengthMm = 220;

  const isRoughing = params.strategy === "model_area_clearance";
  const effectiveStepdown = Math.max(0.4, params.stepdownMm);
  const effectiveStepover = Math.max(0.3, params.stepoverMm);

  const zSlices =
    params.strategy === "rotary_4axis"
      ? 1
      : Math.max(1, Math.ceil(partHeightMm / effectiveStepdown));

  let pathLengthMm = 0;
  if (params.strategy === "endface_bounded") {
    // Only both end faces (2 x width)
    const endfacePasses = Math.max(2, Math.ceil(partWidthMm / effectiveStepover));
    pathLengthMm = zSlices * 2 * (partWidthMm + endfacePasses * 18);
  } else if (params.strategy === "constant_z") {
    const facePerimeter = params.protectPlanedSides
      ? 2 * partWidthMm
      : 2 * (partWidthMm + partLengthMm);
    pathLengthMm = zSlices * facePerimeter;
  } else if (params.strategy === "steep_shallow") {
    const steepFactor = (90 - params.thresholdAngleDeg) / 90;
    const areaLen = params.protectPlanedSides
      ? 2 * partWidthMm * 1.4
      : 2 * (partWidthMm + partLengthMm);
    pathLengthMm =
      zSlices * steepFactor * areaLen +
      (partLengthMm / effectiveStepover) * partWidthMm * (1 - steepFactor * 0.5);
  } else if (params.strategy === "rotary_4axis") {
    const spiralTurns = Math.ceil(partLengthMm / effectiveStepover);
    const circumference = Math.PI * 65;
    pathLengthMm = spiralTurns * circumference;
  } else {
    const xyPasses = Math.max(2, Math.ceil(partWidthMm / effectiveStepover));
    pathLengthMm = zSlices * xyPasses * (partLengthMm * 0.45);
  }

  // Theoretical scallop / cusp height
  const radiusForCusp =
    tool.cornerRadiusMm > 0 ? tool.cornerRadiusMm : tool.diameterMm * 0.5;
  let cuspHeightMm = 0;
  if (params.strategy === "constant_z" || params.strategy === "endface_bounded") {
    cuspHeightMm =
      tool.cornerRadiusMm > 0
        ? (effectiveStepdown * effectiveStepdown) / (8 * Math.max(1, radiusForCusp))
        : (effectiveStepover * 0.08);
  } else {
    cuspHeightMm =
      (effectiveStepover * effectiveStepover) / (8 * Math.max(1, radiusForCusp));
  }
  cuspHeightMm = Math.min(2.0, Number(cuspHeightMm.toFixed(4)));

  // MRR in cm³/min
  const mrrCm3Min = Number(
    ((effectiveStepdown * effectiveStepover * tool.feedMmMin) / 1000).toFixed(1)
  );

  const linkOverheadFactor =
    params.linkMode === "safe" ? 1.2 : params.linkMode === "skim" ? 1.09 : 1.04;
  const estimatedMinutes = Number(
    ((pathLengthMm / tool.feedMmMin) * linkOverheadFactor).toFixed(1)
  );

  const warnings: string[] = [];

  // 1. Holder collision risk (32mm part height + clearance + tilt allowance)
  const requiredOverhang =
    partHeightMm + 4 + (params.tiltAngleDeg > 10 ? 6 : 0);
  const collisionRisk = params.holderOverhangMm < requiredOverhang;
  if (collisionRisk) {
    warnings.push(
      `Halter-Kollisionsrisiko: Auskraglänge (${params.holderOverhangMm} mm) unterschreitet benötigten Freigang (${requiredOverhang} mm inkl. Neigungszuschlag).`
    );
  }

  // 2. Pneumatic 4-pin crash risk
  const pinCrashRisk =
    params.setupType === "nesting_pins" && !params.pinsRetracted;
  if (pinCrashRisk) {
    warnings.push(
      "PIN-KOLLISION: Die 4 pneumatischen Positionierpunkte sind noch ausgefahren! Vor dem Stirnseiten-Fräsen müssen die Bolzen abgesenkt werden."
    );
  }

  // 3. Raised vacuum pod safe-Z & clearance risk
  const podRisk =
    params.setupType === "vacuum_pods" &&
    (params.safeZMm < 25 || (params.tiltAngleDeg > 35 && params.holderOverhangMm < 40));
  if (podRisk) {
    warnings.push(
      `Sauger-Risiko: Auf erhöhten Saugelementen ist Safe-Z ≥ 25 mm (aktuell +${params.safeZMm} mm) und ausreichende Werkzeuglänge für Schwenkbewegungen nötig.`
    );
  }

  // 4. Planed sides protection check
  const sideProtectionWarning =
    params.setupType !== "rotary_axis" &&
    !params.protectPlanedSides &&
    params.strategy !== "model_area_clearance";
  if (sideProtectionWarning) {
    warnings.push(
      "Längsseiten nicht geschützt: Die bereits gehobelten Längsseiten werden mitgeschlichtet — aktivieren Sie die Begrenzung auf Stirnseiten!"
    );
  }

  // 5. Overload / Tear-out check
  let overloadRisk = false;
  if (isRoughing) {
    if (params.stepoverMm > tool.diameterMm * 0.78) {
      overloadRisk = true;
      warnings.push(
        `Zu großer Bahnabstand (${params.stepoverMm.toFixed(1)} mm > 75 % D): Es bleiben Holzstege zwischen den Bahnen stehen.`
      );
    }
    if (params.stepdownMm > tool.maxStepdownMm) {
      overloadRisk = true;
      warnings.push(
        `Zu hohe Z-Zustellung (${params.stepdownMm.toFixed(1)} mm > ${tool.maxStepdownMm} mm): Gefahr von Werkzeugablenkung und Brandspuren.`
      );
    }
  } else if (params.strategy === "endface_bounded" && params.stepoverMm > 3.0) {
    warnings.push(
      `Großer Bahnabstand (${params.stepoverMm.toFixed(1)} mm) an der Stirnseite: Erhöhte Gefahr von Faser-Ausrissen.`
    );
  }

  const plungeRisk = isRoughing && params.rampAngleDeg > 6.5;
  if (plungeRisk) {
    warnings.push(
      `Zu steiles Eintauchen (${params.rampAngleDeg.toFixed(1)}°): Verwenden Sie beim Schruppen in Holz eine Rampe ≤ 5,5°.`
    );
  }

  if (params.safeZMm < 15) {
    warnings.push(
      `Sicherer Z-Bereich (+${params.safeZMm} mm) ist sehr niedrig — erhöhen Sie Safe-Z auf mindestens +15 mm (bei Saugern ≥ +25 mm).`
    );
  }

  return {
    pathLengthMm: Math.round(pathLengthMm),
    zSlices,
    cuspHeightMm,
    mrrCm3Min,
    estimatedMinutes,
    collisionRisk,
    pinCrashRisk,
    podRisk,
    sideProtectionWarning,
    overloadRisk,
    plungeRisk,
    warnings,
  };
}

export const PRACTICAL_EXERCISES: PracticalExercise[] = [
  {
    id: "ex-1",
    number: "Übung 01",
    title: "Gehobelte Holzlatte an 4 Anschlagpins: Nur Stirnseiten schlichten",
    material: "Buche gedämpft (vierseitig gehobelt)",
    difficulty: "Einsteiger",
    brief:
      "Die gehobelte Buchenlatte liegt auf dem Nestingtisch an den 4 pneumatischen Positionierpunkten. Senken Sie die Pins für die Bearbeitung ab, schützen Sie die bereits gehobelten Längsseiten und schlichten Sie nur die Stirnseiten auf Nennmaß.",
    targetSpecs: [
      "Aufspannung: 4 Anschlagpins (Nesting) + Pins abgesenkt",
      "Strategie: Begrenztes Stirnseiten-Schlichten",
      "Gehobelte Längsseiten geschützt (aktiv)",
      "Werkzeug: Kompressionsfräser D12 oder Kugelfräser D8",
      "Aufmaß 0,00 mm & Safe-Z ≥ 20 mm",
    ],
    initialParams: {
      setupType: "nesting_pins",
      strategy: "model_area_clearance",
      toolId: "wood_spiral_16",
      protectPlanedSides: false,
      pinsRetracted: false,
      toleranceMm: 0.08,
      thicknessMm: 0.4,
      stepdownMm: 8.0,
      stepoverMm: 4.5,
      thresholdAngleDeg: 35,
      rampAngleDeg: 4.0,
      safeZMm: 10,
      linkMode: "safe",
      holderOverhangMm: 38,
      tiltAngleDeg: 0,
    },
    evaluate: (p, m) => [
      {
        passed: p.setupType === "nesting_pins" && p.pinsRetracted,
        label: "Nestingtisch & Anschlagpins abgesenkt",
        detail:
          p.setupType === "nesting_pins" && p.pinsRetracted
            ? "Positionierpins sind nach dem Spannen sicher eingefahren."
            : "Wählen Sie das Nestingtisch-Setup und setzen Sie die 4 Pins auf 'abgesenkt'.",
      },
      {
        passed: p.strategy === "endface_bounded" && p.protectPlanedSides,
        label: "Nur Stirnseiten bearbeiten (Längsseiten geschützt)",
        detail:
          p.strategy === "endface_bounded" && p.protectPlanedSides
            ? "Begrenzung auf Stirnseiten aktiv — die gehobelten Längsseiten bleiben unberührt."
            : "Wählen Sie 'Begrenztes Stirnseiten-Schlichten' und aktivieren Sie den Längsseitenschutz.",
      },
      {
        passed: p.toolId === "compression_12" || p.toolId === "ball_8_r4",
        label: "Holzgerechtes Schlichtwerkzeug",
        detail:
          p.toolId === "compression_12" || p.toolId === "ball_8_r4"
            ? `${TOOLS[p.toolId].name} sorgt für saubere Kanten am Stirnholz.`
            : "Wechseln Sie auf den Kompressionsfräser D12 oder Kugelfräser D8.",
      },
      {
        passed: p.thicknessMm === 0 && p.safeZMm >= 20 && !m.collisionRisk,
        label: "Fertigmaß (0,00 mm) & Safe-Z ≥ 20 mm",
        detail:
          p.thicknessMm === 0 && p.safeZMm >= 20 && !m.collisionRisk
            ? "Aufmaß 0,00 mm und sichere Eilgangshöhe eingestellt."
            : "Stellen Sie Aufmaß auf 0,00 mm und Safe-Z auf ≥ 20 mm.",
      },
    ],
  },
  {
    id: "ex-2",
    number: "Übung 02",
    title: "Bauteil auf erhöhten Saugelementen mit 5-Achs RTCP schlichten",
    material: "Eiche massiv (vorgehobelt)",
    difficulty: "Fortgeschritten",
    brief:
      "Das Werkstück sitzt auf erhöhten Saugelementen (+65 mm), um eine schräge Stirnfläche mit Ihrer Syntec F01-610MA-E-5-SEP (25° RTCP-Neigung) zu schlichten. Verhindern Sie Sauger- und Halterkollisionen bei gleichzeitig geschützten Längsseiten.",
    targetSpecs: [
      "Aufspannung: Erhöhte Sauger (+65 mm)",
      "Strategie: 5-Achs Steil- und Flachschlichten (RTCP)",
      "Werkzeugneigung (RTCP) ca. 20°–35° & Längsseiten geschützt",
      "Safe-Z ≥ 30 mm & Auskraglänge ≥ 42 mm",
      "Toleranz ≤ 0,02 mm & Aufmaß 0,00 mm",
    ],
    initialParams: {
      setupType: "vacuum_pods",
      strategy: "constant_z",
      toolId: "wood_spiral_16",
      protectPlanedSides: false,
      pinsRetracted: true,
      toleranceMm: 0.06,
      thicknessMm: 0.25,
      stepdownMm: 2.0,
      stepoverMm: 2.5,
      thresholdAngleDeg: 35,
      rampAngleDeg: 3.0,
      safeZMm: 14,
      linkMode: "on_surface",
      holderOverhangMm: 30,
      tiltAngleDeg: 0,
    },
    evaluate: (p, m) => [
      {
        passed: p.setupType === "vacuum_pods" && p.strategy === "steep_shallow",
        label: "Erhöhte Sauger & 5-Achs-RTCP-Strategie",
        detail:
          p.setupType === "vacuum_pods" && p.strategy === "steep_shallow"
            ? "5-Achs Steil- und Flachschlichten (RTCP) auf erhöhten Saugern aktiv."
            : "Stellen Sie Aufspannung auf 'Erhöhte Sauger' und Strategie auf '5-Achs Steil- und Flachschlichten (RTCP)'.",
      },
      {
        passed: p.tiltAngleDeg >= 20 && p.tiltAngleDeg <= 35 && p.protectPlanedSides,
        label: "RTCP-Neigung (20°–35°) & Längsseitenschutz",
        detail:
          p.tiltAngleDeg >= 20 && p.tiltAngleDeg <= 35 && p.protectPlanedSides
            ? `Schwenkwinkel ${p.tiltAngleDeg}° erreicht die schräge Stirnfläche bei geschützten Längsseiten.`
            : "Stellen Sie eine RTCP-Neigung zwischen 20° und 35° ein und schützen Sie die Längsseiten.",
      },
      {
        passed: p.safeZMm >= 30 && p.holderOverhangMm >= 42 && !m.collisionRisk && !m.podRisk,
        label: "Sauger- & Halterfreiheit (Safe-Z ≥ 30 mm, Auskragung ≥ 42 mm)",
        detail:
          p.safeZMm >= 30 && p.holderOverhangMm >= 42 && !m.collisionRisk && !m.podRisk
            ? "Keine Sauger- oder Halterkollision bei geschwenktem 5-Achs-Kopf."
            : "Erhöhen Sie Safe-Z auf ≥ 30 mm und die Auskraglänge auf ≥ 42 mm.",
      },
      {
        passed: p.thicknessMm === 0 && p.toleranceMm <= 0.02,
        label: "Schlichtqualität (Aufmaß 0,00 mm, Toleranz ≤ 0,02 mm)",
        detail:
          p.thicknessMm === 0 && p.toleranceMm <= 0.02
            ? "Präzises Endmaß für die Stirnfläche eingestellt."
            : "Setzen Sie Aufmaß auf 0,00 mm und Toleranz auf ≤ 0,02 mm.",
      },
    ],
  },
  {
    id: "ex-3",
    number: "Übung 03",
    title: "Stirnholz ohne Faser-Ausriss mit Kompressionsfräser schlichten",
    material: "Esche / Lärche (astreich)",
    difficulty: "Einsteiger",
    brief:
      "Bei der Stirnbearbeitung von Lärche kam es zu Kantenausrissen und sichtbaren Riefen. Optimieren Sie Werkzeug, Bahnabstand und Verbindungen für ein sauberes, ausrissfreies Stirnholz-Finish.",
    targetSpecs: [
      "Werkzeug: Kompressionsfräser D12 oder Konischer Kugelfräser D6 R3",
      "Strategie: Begrenztes Stirnseiten-Schlichten oder Konstant-Z",
      "Bahnabstand XY ≤ 1,5 mm & Zustellung Z ≤ 2,5 mm",
      "Längsseiten geschützt & Pins abgesenkt",
    ],
    initialParams: {
      setupType: "nesting_pins",
      strategy: "endface_bounded",
      toolId: "wood_spiral_16",
      protectPlanedSides: true,
      pinsRetracted: true,
      toleranceMm: 0.05,
      thicknessMm: 0.0,
      stepdownMm: 6.0,
      stepoverMm: 4.5,
      thresholdAngleDeg: 35,
      rampAngleDeg: 3.0,
      safeZMm: 22,
      linkMode: "safe",
      holderOverhangMm: 38,
      tiltAngleDeg: 0,
    },
    evaluate: (p, m) => [
      {
        passed: p.toolId === "compression_12" || p.toolId === "taper_ball_6_r3",
        label: "Ausrissarmes Schlichtwerkzeug",
        detail:
          p.toolId === "compression_12" || p.toolId === "taper_ball_6_r3"
            ? `${TOOLS[p.toolId].name} minimiert Faserausrisse an beiden Kanten.`
            : "Wählen Sie den Kompressionsfräser D12 oder den konischen Kugelfräser D6.",
      },
      {
        passed:
          (p.strategy === "endface_bounded" || p.strategy === "constant_z") &&
          p.protectPlanedSides,
        label: "Stirnseiten-Strategie & Längsseitenschutz",
        detail:
          (p.strategy === "endface_bounded" || p.strategy === "constant_z") &&
          p.protectPlanedSides
            ? "Nur Stirnflächen werden geschlichtet."
            : "Wählen Sie Stirnseiten- oder Konstant-Z-Schlichten bei geschützten Längsseiten.",
      },
      {
        passed: p.stepoverMm <= 1.5 && p.stepdownMm <= 2.5 && p.thicknessMm === 0,
        label: "Feiner Bahnabstand (≤ 1,5 mm) & Z-Zustellung (≤ 2,5 mm)",
        detail:
          p.stepoverMm <= 1.5 && p.stepdownMm <= 2.5 && p.thicknessMm === 0
            ? "Geringer Schnittdruck verhindert Faser-Wegdrücken am Stirnholz."
            : "Reduzieren Sie Bahnabstand auf ≤ 1,5 mm und Zustellung Z auf ≤ 2,5 mm bei Aufmaß 0,00 mm.",
      },
      {
        passed: !m.pinCrashRisk && !m.collisionRisk,
        label: "Kollisionsfreie Ausführung",
        detail:
          !m.pinCrashRisk && !m.collisionRisk
            ? "Pins eingefahren und Halterabstand sicher."
            : "Prüfen Sie Pin-Status und Halter-Auskraglänge.",
      },
    ],
  },
  {
    id: "ex-4",
    number: "Übung 04",
    title: "Zapfen & Ausklinkung in Massivholz schnell schruppen",
    material: "Fichte / Tanne Brettschichtholz",
    difficulty: "Fortgeschritten",
    brief:
      "Schruppen Sie ein tiefes Zapfenprofil aus einer auf den 4 Anschlagpins gespannten Holzlatte. Erreichen Sie ein hohes Zeitspanvolumen (Q ≥ 180 cm³/min) bei sicherem Rampen-Eintauchen und ausreichend Schlichtaufmaß für die Stirnflächen.",
    targetSpecs: [
      "Strategie: 3D-Modell-Schruppen (Holz-Taschen)",
      "Werkzeug: VHW-Spiral-Schruppfräser D16",
      "Aufmaß: 0,40 mm bis 0,80 mm",
      "Zeitspanvolumen Q ≥ 180 cm³/min ohne Überlast",
      "Rampenwinkel ≤ 5,0° & Pins abgesenkt",
    ],
    initialParams: {
      setupType: "nesting_pins",
      strategy: "model_area_clearance",
      toolId: "ball_8_r4",
      protectPlanedSides: true,
      pinsRetracted: false,
      toleranceMm: 0.08,
      thicknessMm: 0.1,
      stepdownMm: 3.0,
      stepoverMm: 3.0,
      thresholdAngleDeg: 35,
      rampAngleDeg: 8.0,
      safeZMm: 12,
      linkMode: "safe",
      holderOverhangMm: 36,
      tiltAngleDeg: 0,
    },
    evaluate: (p, m) => [
      {
        passed: p.strategy === "model_area_clearance" && p.toolId === "wood_spiral_16",
        label: "Schruppstrategie & VHW-D16 Schruppfräser",
        detail:
          p.strategy === "model_area_clearance" && p.toolId === "wood_spiral_16"
            ? "Optimale Schruppkombination für Massivholz."
            : "Wählen Sie '3D-Modell-Schruppen' mit dem 'VHW-Spiral-Schruppfräser D16'.",
      },
      {
        passed: m.mrrCm3Min >= 180 && !m.overloadRisk,
        label: "Zerspanvolumen Q ≥ 180 cm³/min ohne Überlast",
        detail:
          m.mrrCm3Min >= 180 && !m.overloadRisk
            ? `Hohe Holz-Abtragleistung Q = ${m.mrrCm3Min.toFixed(1)} cm³/min erreicht.`
            : `Aktuell Q = ${m.mrrCm3Min.toFixed(1)} cm³/min (oder Überlastwarnung aktiv). Passen Sie Zustellung Z und Bahnabstand XY an.`,
      },
      {
        passed: p.thicknessMm >= 0.4 && p.thicknessMm <= 0.8,
        label: "Schlichtaufmaß (0,40–0,80 mm)",
        detail:
          p.thicknessMm >= 0.4 && p.thicknessMm <= 0.8
            ? `Aufmaß ${p.thicknessMm.toFixed(2)} mm sichert saubere Nacharbeit.`
            : "Geben Sie zwischen 0,40 mm und 0,80 mm Schruppaufmaß vor.",
      },
      {
        passed: p.rampAngleDeg <= 5.0 && p.pinsRetracted && p.safeZMm >= 20,
        label: "Rampe ≤ 5,0°, Pins abgesenkt & Safe-Z ≥ 20 mm",
        detail:
          p.rampAngleDeg <= 5.0 && p.pinsRetracted && p.safeZMm >= 20
            ? "Werkzeugschonendes Eintauchen ohne Pin-Kollision."
            : "Reduzieren Sie Rampe auf ≤ 5,0°, senken Sie die 4 Pins ab und setzen Sie Safe-Z ≥ 20 mm.",
      },
    ],
  },
  {
    id: "ex-5",
    number: "Übung 05",
    title: "Rundprofil auf dem zusätzlichen Drehapparat schlichten",
    material: "Nussbaum gedämpft",
    difficulty: "Prüfungsniveau",
    brief:
      "Berechnen Sie einen Spiral-Werkzeugweg für Ihren zusätzlichen Drehapparat (A-Achse). Erzielen Sie eine glatte Holzoberfläche (Kammhöhe ≤ 0,03 mm) bei genügend Abstand von Futter und Halter.",
    targetSpecs: [
      "Aufspannung: Drehapparat (4./5. Achse)",
      "Strategie: Drehapparat / Rotations-Schlichten",
      "Werkzeug: Kugelfräser D8 R4 oder Konischer Kugelfräser D6 R3",
      "Kammhöhe h ≤ 0,030 mm & Aufmaß 0,00 mm",
      "Safe-Z ≥ 25 mm & Halter-Auskragung ≥ 38 mm",
    ],
    initialParams: {
      setupType: "rotary_axis",
      strategy: "constant_z",
      toolId: "wood_spiral_16",
      protectPlanedSides: false,
      pinsRetracted: true,
      toleranceMm: 0.05,
      thicknessMm: 0.2,
      stepdownMm: 2.0,
      stepoverMm: 4.0,
      thresholdAngleDeg: 35,
      rampAngleDeg: 3.0,
      safeZMm: 14,
      linkMode: "safe",
      holderOverhangMm: 28,
      tiltAngleDeg: 0,
    },
    evaluate: (p, m) => [
      {
        passed: p.setupType === "rotary_axis" && p.strategy === "rotary_4axis",
        label: "Drehapparat-Setup & Rotations-Schlichten",
        detail:
          p.setupType === "rotary_axis" && p.strategy === "rotary_4axis"
            ? "Kontinuierliches Rotations-Schlichten für den Drehapparat aktiv."
            : "Wählen Sie das Drehapparat-Setup und die Strategie 'Drehapparat / Rotations-Schlichten'.",
      },
      {
        passed: p.toolId === "ball_8_r4" || p.toolId === "taper_ball_6_r3",
        label: "Kugelfräser für Freiform-Rotation",
        detail:
          p.toolId === "ball_8_r4" || p.toolId === "taper_ball_6_r3"
            ? `${TOOLS[p.toolId].name} erzeugt riefenfreie Rotationskonturen.`
            : "Nutzen Sie für das Rotationsschlichten einen Kugelfräser (D8 R4 oder D6 R3).",
      },
      {
        passed: m.cuspHeightMm <= 0.03 && p.thicknessMm === 0 && p.toleranceMm <= 0.02,
        label: "Oberflächengüte (Kammhöhe ≤ 0,030 mm) & Nennmaß",
        detail:
          m.cuspHeightMm <= 0.03 && p.thicknessMm === 0 && p.toleranceMm <= 0.02
            ? `Kammhöhe ${m.cuspHeightMm.toFixed(4)} mm ergibt eine schleifarme Oberfläche.`
            : `Aktuelle Kammhöhe ${m.cuspHeightMm.toFixed(4)} mm — verringern Sie den Bahnabstand XY, Aufmaß auf 0,00 mm und Toleranz ≤ 0,02 mm.`,
      },
      {
        passed: p.safeZMm >= 25 && p.holderOverhangMm >= 38 && !m.collisionRisk,
        label: "Futter- & Halterfreiheit (Safe-Z ≥ 25 mm, Auskragung ≥ 38 mm)",
        detail:
          p.safeZMm >= 25 && p.holderOverhangMm >= 38 && !m.collisionRisk
            ? "Ausreichender Sicherheitsabstand zu Spannfutter und Reitstock."
            : "Erhöhen Sie Safe-Z auf ≥ 25 mm und die Auskraglänge auf ≥ 38 mm.",
      },
    ],
  },
  {
    id: "ex-6",
    number: "Übung 06",
    title: "Nebenzeit-Optimierung bei erhöhten Saugern ohne Sicherheitsverlust",
    material: "Ahorn europäisch",
    difficulty: "Prüfungsniveau",
    brief:
      "Ein bestehendes 5-Achs-Konstant-Z-Programm für eine tiefe Stirnseite benötigt über 6 Minuten durch übermäßige Safe-Z-Hüpfer und zu enge Z-Schnitte. Optimieren Sie die Laufzeit auf ≤ 2,5 Minuten bei sicherem Saugerabstand und fehlerfreier Kollisionsprüfung.",
    targetSpecs: [
      "Aufspannung: Erhöhte Sauger (+65 mm)",
      "Strategie: Konstant-Z-Schlichten (Stirnflächen & Zapfen)",
      "Geschätzte Laufzeit ≤ 2,5 Min.",
      "Verbindung 'Gleitend' oder 'Auf Fläche' innerhalb der Stirnseite",
      "Safe-Z ≥ 25 mm, Auskraglänge ≥ 38 mm & Längsseiten geschützt",
    ],
    initialParams: {
      setupType: "vacuum_pods",
      strategy: "constant_z",
      toolId: "taper_ball_6_r3",
      protectPlanedSides: true,
      pinsRetracted: true,
      toleranceMm: 0.005,
      thicknessMm: 0.0,
      stepdownMm: 0.4,
      stepoverMm: 0.6,
      thresholdAngleDeg: 35,
      rampAngleDeg: 3.0,
      safeZMm: 48,
      linkMode: "safe",
      holderOverhangMm: 38,
      tiltAngleDeg: 15,
    },
    evaluate: (p, m) => [
      {
        passed: p.setupType === "vacuum_pods" && p.strategy === "constant_z",
        label: "Erhöhte Sauger & Konstant-Z aktiv",
        detail:
          p.setupType === "vacuum_pods" && p.strategy === "constant_z"
            ? "Setup und Strategie beibehalten."
            : "Bleiben Sie beim Sauger-Setup und Konstant-Z-Schlichten.",
      },
      {
        passed: m.estimatedMinutes <= 2.5,
        label: "Laufzeit auf ≤ 2,5 Min. optimiert",
        detail:
          m.estimatedMinutes <= 2.5
            ? `Laufzeit erfolgreich auf ${m.estimatedMinutes.toFixed(1)} Min. verkürzt.`
            : `Aktuelle Laufzeit (${m.estimatedMinutes.toFixed(1)} Min.) noch zu hoch — erhöhen Sie Zustellung Z moderat oder wählen Sie 'Gleitend'-Verbindungen.`,
      },
      {
        passed: p.linkMode === "skim" || p.linkMode === "on_surface",
        label: "Effiziente kurze Verbindungen",
        detail:
          p.linkMode === "skim" || p.linkMode === "on_surface"
            ? "Vermeidet ständiges Hochfahren auf Safe Z zwischen benachbarten Ebenen."
            : "Stellen Sie kurze Verbindungen auf 'Gleitend' oder 'Auf Fläche'.",
      },
      {
        passed:
          p.safeZMm >= 25 &&
          !m.collisionRisk &&
          !m.podRisk &&
          p.protectPlanedSides &&
          p.thicknessMm === 0,
        label: "Saugersicherheit & geschützte Längsseiten",
        detail:
          p.safeZMm >= 25 &&
          !m.collisionRisk &&
          !m.podRisk &&
          p.protectPlanedSides &&
          p.thicknessMm === 0
            ? "Alle Sicherheits- und Oberflächenkriterien erfüllt."
            : "Prüfen Sie Safe-Z (≥ 25 mm), Auskragung (≥ 38 mm), Längsseitenschutz und Aufmaß 0,00 mm.",
      },
    ],
  },
];
