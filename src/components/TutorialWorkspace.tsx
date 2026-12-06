import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Compass,
  Play,
  Sliders,
} from "lucide-react";
import {
  SimulatorParams,
  TUTORIAL_MODULES,
  TutorialModule,
} from "../data/powermillCurriculum";

interface TutorialWorkspaceProps {
  completedStepIds: string[];
  passedQuizModuleIds: string[];
  onToggleStepComplete: (stepId: string) => void;
  onPassModuleQuiz: (moduleId: string) => void;
  onOpenInSimulator: (preset: Partial<SimulatorParams>) => void;
  onAskAssistant: (question: string) => void;
}

const CAVITY_IMAGE_PATH = "/src/assets/images/powermill_cnc_cavity_1794676886227.jpg";
const TOOLS_IMAGE_PATH = "/src/assets/images/powermill_tool_assemblies_1794676885838.jpg";

export const TutorialWorkspace: React.FC<TutorialWorkspaceProps> = ({
  completedStepIds,
  passedQuizModuleIds,
  onToggleStepComplete,
  onPassModuleQuiz,
  onOpenInSimulator,
  onAskAssistant,
}) => {
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    TUTORIAL_MODULES[0].id
  );
  const [selectedStepIndex, setSelectedStepIndex] = useState<number>(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState<Record<string, boolean>>({});
  const [imgErrorMap, setImgErrorMap] = useState<Record<string, boolean>>({});

  const activeModule: TutorialModule =
    TUTORIAL_MODULES.find((m) => m.id === selectedModuleId) ?? TUTORIAL_MODULES[0];
  const activeStep =
    activeModule.steps[selectedStepIndex] ?? activeModule.steps[0];

  const totalStepsCount = TUTORIAL_MODULES.reduce(
    (sum, m) => sum + m.steps.length,
    0
  );
  const completedCount = completedStepIds.length;
  const progressPercent = Math.round((completedCount / totalStepsCount) * 100);

  const isToolModule = activeModule.id === "mod-tools";
  const heroImagePath = isToolModule ? TOOLS_IMAGE_PATH : CAVITY_IMAGE_PATH;
  const heroImageAlt = isToolModule
    ? "Technische Schnittdarstellung von Schaftfräser, Torusfräser, Kugelfräser und Werkzeughalter"
    : "Isometrische Darstellung einer CNC-gefrästen Formkavität mit 3D-Werkzeugbahnen";

  const handleSelectModule = (moduleId: string) => {
    setSelectedModuleId(moduleId);
    setSelectedStepIndex(0);
  };

  const handleCheckQuiz = () => {
    setQuizSubmitted((prev) => ({ ...prev, [activeModule.id]: true }));
    const allCorrect = activeModule.quiz.every(
      (q) => quizAnswers[q.id] === q.correctIndex
    );
    if (allCorrect) {
      onPassModuleQuiz(activeModule.id);
    }
  };

  const isStepDone = completedStepIds.includes(activeStep.id);
  const isQuizPassed = passedQuizModuleIds.includes(activeModule.id);
  const hasSubmittedCurrentQuiz = Boolean(quizSubmitted[activeModule.id]);

  return (
    <div className="mx-auto max-w-[1380px] px-6 py-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        {/* Left Navigation Column */}
        <aside className="lg:col-span-4 xl:col-span-3 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Lernpfad PowerMill 2022
              </h2>
              <span className="font-mono text-xs font-medium text-sky-700 tabular-nums">
                {completedCount}/{totalStepsCount} Schritte ({progressPercent} %)
              </span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-sky-600 transition-all duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Abgestimmt auf Ihre 5-Achs Syntec-CNC, Drehapparat, 4 Anschlagpins, erhöhte Sauger und gehobelte Holzlatten nach PowerMill 2022 Dokumentation.
            </p>
          </div>

          <nav aria-label="Trainingsmodule" className="space-y-2">
            {TUTORIAL_MODULES.map((mod) => {
              const isSelected = mod.id === activeModule.id;
              const modDoneSteps = mod.steps.filter((s) =>
                completedStepIds.includes(s.id)
              ).length;
              const modQuizDone = passedQuizModuleIds.includes(mod.id);
              const allDone =
                modDoneSteps === mod.steps.length && modQuizDone;

              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => handleSelectModule(mod.id)}
                  className={`w-full text-left rounded-xl border p-4 transition-colors ${
                    isSelected
                      ? "border-sky-600 bg-sky-50/60"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono font-medium text-slate-600">
                      Modul {mod.index} · {mod.level}
                    </span>
                    <span className="tabular-nums">
                      {allDone ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Abgeschlossen
                        </span>
                      ) : (
                        `${modDoneSteps}/${mod.steps.length} · ${mod.duration}`
                      )}
                    </span>
                  </div>
                  <div
                    className={`mt-1.5 text-sm font-semibold leading-snug ${
                      isSelected ? "text-sky-950" : "text-slate-900"
                    }`}
                  >
                    {mod.title}
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Tutorial Content Column */}
        <main className="lg:col-span-8 xl:col-span-9 space-y-6">
          {/* Module Overview Header */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
              <div className="p-6 md:col-span-7 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>Modul {activeModule.index}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeModule.docReference}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{activeModule.duration}</span>
                  </div>
                  <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
                    {activeModule.title}
                  </h1>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 max-w-2xl">
                    {activeModule.overview}
                  </p>
                </div>

                {/* Step Selector Tabs */}
                <div className="pt-2">
                  <div className="text-xs font-medium text-slate-500 mb-2">
                    Lektionsschritte in diesem Modul
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeModule.steps.map((step, idx) => {
                      const active = idx === selectedStepIndex;
                      const done = completedStepIds.includes(step.id);
                      return (
                        <button
                          key={step.id}
                          type="button"
                          onClick={() => setSelectedStepIndex(idx)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? "border-sky-600 bg-sky-600 text-white"
                              : done
                                ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100/70"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {done && (
                            <CheckCircle2
                              className={`h-3.5 w-3.5 ${
                                active ? "text-white" : "text-emerald-600"
                              }`}
                            />
                          )}
                          <span>
                            Schritt {idx + 1}: {step.title.split(":")[0].slice(0, 34)}
                            {step.title.split(":")[0].length > 34 ? "…" : ""}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="relative min-h-[220px] md:col-span-5 border-t md:border-t-0 md:border-l border-slate-200 bg-slate-900">
                {!imgErrorMap[heroImagePath] ? (
                  <img
                    src={heroImagePath}
                    alt={heroImageAlt}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setImgErrorMap((prev) => ({ ...prev, [heroImagePath]: true }))
                    }
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-slate-300">
                    <Compass className="h-10 w-10 text-sky-400 mb-2" />
                    <span className="text-xs font-medium">{heroImageAlt}</span>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Active Step Detail Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-100 pb-5">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>
                    Schritt {selectedStepIndex + 1} von {activeModule.steps.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-sky-700">
                    {activeStep.ribbonPath}
                  </span>
                </div>
                <h2 className="mt-1.5 text-xl font-semibold text-slate-900">
                  {activeStep.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => onToggleStepComplete(activeStep.id)}
                className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isStepDone
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <CheckCircle2
                  className={`h-4 w-4 ${
                    isStepDone ? "text-emerald-600" : "text-slate-400"
                  }`}
                />
                {isStepDone ? "Schritt abgeschlossen" : "Als erledigt markieren"}
              </button>
            </div>

            <p className="text-sm leading-relaxed text-slate-700 max-w-3xl">
              {activeStep.summary}
            </p>

            {/* Step-by-Step Instructions */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Vorgehensweise in Autodesk PowerMill 2022
              </h3>
              <ol className="space-y-3">
                {activeStep.instructions.map((inst, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3.5 text-sm leading-relaxed text-slate-700"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-medium text-white tabular-nums">
                      {i + 1}
                    </span>
                    <span>{inst}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Parameter Reference Table */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Wichtige Dialogfelder & Richtwerte
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5">PowerMill-Parameter</th>
                      <th className="px-4 py-2.5">Empfohlener Richtwert</th>
                      <th className="px-4 py-2.5">Auswirkung auf Werkzeugweg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {activeStep.parameters.map((param, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                          {param.field}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-sky-800 tabular-nums whitespace-nowrap">
                          {param.recommended}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {param.effect}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Documentation Warning */}
            {activeStep.docWarning && (
              <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-950">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    Praxishinweis aus der Hersteller-Dokumentation
                  </div>
                  <p className="mt-1 leading-relaxed text-amber-900">
                    {activeStep.docWarning}
                  </p>
                </div>
              </div>
            )}

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-3">
                {activeStep.simulatorPreset && (
                  <button
                    type="button"
                    onClick={() => onOpenInSimulator(activeStep.simulatorPreset!)}
                    className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 transition-colors whitespace-nowrap"
                  >
                    <Sliders className="h-4 w-4" />
                    Direkt im Werkzeugweg-Labor testen
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onAskAssistant(
                      `Erkläre mir bitte praxisnah den Schritt "${activeStep.title}" (${activeStep.ribbonPath}) in PowerMill 2022 anhand eines Beispielbauteils.`
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <BookOpen className="h-4 w-4 text-sky-600" />
                  Rückfrage an Assistent stellen
                </button>
              </div>

              {selectedStepIndex < activeModule.steps.length - 1 && (
                <button
                  type="button"
                  onClick={() => {
                    if (!isStepDone) onToggleStepComplete(activeStep.id);
                    setSelectedStepIndex((i) => i + 1);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Nächster Schritt
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </section>

          {/* Module Knowledge Check */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 md:p-8 space-y-5">
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Verständnischeck zu Modul {activeModule.index}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Prüfen Sie Ihr Wissen zu den beschriebenen PowerMill-Funktionen.
                </p>
              </div>
              {isQuizPassed && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Bestanden
                </span>
              )}
            </div>

            <div className="space-y-6">
              {activeModule.quiz.map((q, qIndex) => {
                const chosen = quizAnswers[q.id];
                const isCorrect = chosen === q.correctIndex;
                return (
                  <div key={q.id} className="space-y-3">
                    <div className="text-sm font-medium text-slate-900">
                      {qIndex + 1}. {q.question}
                    </div>
                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => {
                        const selected = chosen === optIdx;
                        let style =
                          "border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
                        if (hasSubmittedCurrentQuiz) {
                          if (optIdx === q.correctIndex) {
                            style =
                              "border-emerald-300 bg-emerald-50 text-emerald-950";
                          } else if (selected && optIdx !== q.correctIndex) {
                            style = "border-red-300 bg-red-50 text-red-900";
                          }
                        } else if (selected) {
                          style = "border-sky-600 bg-sky-50 text-sky-950";
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() =>
                              setQuizAnswers((prev) => ({
                                ...prev,
                                [q.id]: optIdx,
                              }))
                            }
                            className={`w-full text-left rounded-lg border px-4 py-3 text-sm transition-colors ${style}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {hasSubmittedCurrentQuiz && (
                      <div
                        className={`rounded-lg border p-3 text-xs leading-relaxed ${
                          isCorrect
                            ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                            : "border-amber-200 bg-amber-50/70 text-amber-900"
                        }`}
                      >
                        <span className="font-semibold">
                          {isCorrect ? "Richtig: " : "Hinweis: "}
                        </span>
                        {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={handleCheckQuiz}
                disabled={activeModule.quiz.some(
                  (q) => quizAnswers[q.id] === undefined
                )}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                <Play className="h-3.5 w-3.5" />
                Antworten auswerten
              </button>

              {TUTORIAL_MODULES.findIndex((m) => m.id === activeModule.id) <
                TUTORIAL_MODULES.length - 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextIdx =
                      TUTORIAL_MODULES.findIndex(
                        (m) => m.id === activeModule.id
                      ) + 1;
                    handleSelectModule(TUTORIAL_MODULES[nextIdx].id);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-900"
                >
                  Weiter zum nächsten Modul
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
};
