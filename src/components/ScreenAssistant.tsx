import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  ExternalLink,
  ImagePlus,
  Monitor,
  MonitorOff,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { MarkdownMessage } from "./MarkdownMessage";

export interface AssistantMessage {
  id: string;
  role: "user" | "model";
  text: string;
  attachedImagePreview?: string;
  timestamp: string;
}

interface ScreenAssistantProps {
  mediaStream: MediaStream | null;
  screenShareError: string | null;
  onStartScreenShare: () => Promise<void>;
  onStopScreenShare: () => void;
  messages: AssistantMessage[];
  onSetMessages: React.Dispatch<React.SetStateAction<AssistantMessage[]>>;
  pendingPrompt: { text: string; context?: string } | null;
  onClearPendingPrompt: () => void;
}

const QUICK_PROMPTS = [
  "Wie programmiere ich seitliche Langlöcher und Durchgangsbohrungen (mit Sauger-Abstand) über unsere RTCP-Steuerung F01-610MA-E-5-SEP?",
  "Wie spare ich obere/untere Kantenradien (Oberfrästisch) und gehobelte Längsseiten sauber aus?",
  "Warum muss das MTD-Maschinenmodell (5-ACHH-MTD-250123.mtd) vor der NC-Ausgabe deaktiviert werden?",
  "Wie richte ich den zusätzlichen Drehapparat (Arbeitsebene & Rotations-Schlichten) richtig ein?",
];

export const ScreenAssistant: React.FC<ScreenAssistantProps> = ({
  mediaStream,
  screenShareError,
  onStartScreenShare,
  onStopScreenShare,
  messages,
  onSetMessages,
  pendingPrompt,
  onClearPendingPrompt,
}) => {
  const [inputText, setInputText] = useState("");
  const [autoSendScreen, setAutoSendScreen] = useState(true);
  const [pinnedImage, setPinnedImage] = useState<{
    dataUrl: string;
    mimeType: string;
    sourceLabel: string;
  } | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [streamResolution, setStreamResolution] = useState<string>("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const isInIframe =
    typeof window !== "undefined" && window.self !== window.top;
  const currentAppUrl =
    typeof window !== "undefined" ? window.location.href : "/";

  // Bind MediaStream to <video> and force play
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (mediaStream) {
      video.srcObject = mediaStream;
      const onMeta = () => {
        if (video.videoWidth && video.videoHeight) {
          setStreamResolution(`${video.videoWidth} × ${video.videoHeight} px`);
        }
        void video.play().catch(() => {});
      };
      video.addEventListener("loadedmetadata", onMeta);
      void video.play().catch(() => {});
      return () => {
        video.removeEventListener("loadedmetadata", onMeta);
      };
    } else {
      video.srcObject = null;
      setStreamResolution("");
    }
  }, [mediaStream]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const captureVideoFrame = useCallback((): {
    dataUrl: string;
    mimeType: string;
  } | null => {
    const video = videoRef.current;
    if (!video || !mediaStream || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }
    const maxW = 1600;
    const scale = Math.min(1, maxW / video.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
    return { dataUrl, mimeType: "image/jpeg" };
  }, [mediaStream]);

  const sendQuestion = useCallback(
    async (
      rawQuestion: string,
      options?: { forceCapture?: boolean; contextSummary?: string }
    ) => {
      const trimmed = rawQuestion.trim();
      if (!trimmed && !options?.forceCapture && !pinnedImage) return;
      if (isSending) return;

      setApiError(null);

      let imagePayload: {
        dataUrl: string;
        mimeType: string;
      } | null = null;

      if (pinnedImage) {
        imagePayload = {
          dataUrl: pinnedImage.dataUrl,
          mimeType: pinnedImage.mimeType,
        };
      } else if (mediaStream && (autoSendScreen || options?.forceCapture)) {
        imagePayload = captureVideoFrame();
      }

      const displayQuestion =
        trimmed ||
        "Bitte analysiere meinen aktuellen PowerMill-Bildschirm und gib mir hilfreiche Hinweise zu den sichtbaren Einstellungen.";

      const userMsg: AssistantMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        text: displayQuestion,
        attachedImagePreview: imagePayload?.dataUrl,
        timestamp: new Date().toLocaleTimeString("de-DE", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      const historyForApi = messages.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      onSetMessages((prev) => [...prev, userMsg]);
      setInputText("");
      setPinnedImage(null);
      setIsSending(true);

      try {
        const res = await fetch("/api/assistant/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: displayQuestion,
            history: historyForApi,
            imageBase64: imagePayload?.dataUrl,
            imageMimeType: imagePayload?.mimeType,
            activeContext: options?.contextSummary,
          }),
        });

        const data = (await res.json()) as {
          answer?: string;
          error?: string;
        };

        if (!res.ok || !data.answer) {
          throw new Error(
            data.error || "Der Assistent konnte keine Antwort erzeugen."
          );
        }

        const modelMsg: AssistantMessage = {
          id: `m-${Date.now()}`,
          role: "model",
          text: data.answer,
          timestamp: new Date().toLocaleTimeString("de-DE", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        };
        onSetMessages((prev) => [...prev, modelMsg]);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "Verbindung zum Assistenten fehlgeschlagen.";
        setApiError(msg);
      } finally {
        setIsSending(false);
      }
    },
    [
      autoSendScreen,
      captureVideoFrame,
      isSending,
      mediaStream,
      messages,
      onSetMessages,
      pinnedImage,
    ]
  );

  // Trigger pending prompt forwarded from Tutorial or Simulator
  useEffect(() => {
    if (pendingPrompt) {
      const { text, context } = pendingPrompt;
      onClearPendingPrompt();
      void sendQuestion(text, { contextSummary: context });
    }
  }, [pendingPrompt, onClearPendingPrompt, sendQuestion]);

  // Clipboard paste handler (Ctrl+V screenshot)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === "string") {
              setPinnedImage({
                dataUrl: reader.result,
                mimeType: file.type || "image/png",
                sourceLabel: "Aus Zwischenablage eingefügt",
              });
            }
          };
          reader.readAsDataURL(file);
          break;
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPinnedImage({
          dataUrl: reader.result,
          mimeType: file.type || "image/png",
          sourceLabel: file.name,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handlePinFrameFromLiveScreen = () => {
    const frame = captureVideoFrame();
    if (frame) {
      setPinnedImage({
        dataUrl: frame.dataUrl,
        mimeType: frame.mimeType,
        sourceLabel: "Momentaufnahme vom geteilten Bildschirm",
      });
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Stage: Live Screen Share & Screenshot Capture */}
        <section className="lg:col-span-6 space-y-4">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
              <div>
                <h1 className="text-sm font-semibold text-slate-900">
                  PowerMill 2022 Bildschirm-Freigabe
                </h1>
                <p className="text-xs text-slate-500">
                  {mediaStream
                    ? `Live-Übertragung aktiv${streamResolution ? ` · ${streamResolution}` : ""}`
                    : "Teilen Sie Ihr PowerMill-Fenster oder fügen Sie einen Screenshot ein."}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {!mediaStream ? (
                  <button
                    type="button"
                    onClick={() => void onStartScreenShare()}
                    className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 transition-colors whitespace-nowrap"
                  >
                    <Monitor className="h-4 w-4" />
                    Bildschirm teilen
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStopScreenShare}
                    className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800 hover:bg-red-100 transition-colors whitespace-nowrap"
                  >
                    <MonitorOff className="h-4 w-4" />
                    Freigabe beenden
                  </button>
                )}
              </div>
            </div>

            {/* Video Preview or Placeholder (supports Drag & Drop) */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }}
              onDragLeave={() => setIsDraggingOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file && file.type.startsWith("image/")) {
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === "string") {
                      setPinnedImage({
                        dataUrl: reader.result,
                        mimeType: file.type || "image/png",
                        sourceLabel: file.name,
                      });
                    }
                  };
                  reader.readAsDataURL(file);
                }
              }}
              className={`relative aspect-video w-full bg-slate-950 flex items-center justify-center transition-colors ${
                isDraggingOver ? "ring-2 ring-inset ring-sky-400 bg-slate-900" : ""
              }`}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onCanPlay={() => {
                  void videoRef.current?.play().catch(() => {});
                }}
                className={`h-full w-full object-contain ${
                  mediaStream ? "block" : "hidden"
                }`}
              />
              {!mediaStream && (
                <div className="p-6 text-center max-w-lg space-y-4">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-sky-400">
                    <Monitor className="h-6 w-6" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-sm font-semibold text-white">
                      Live-Hilfe direkt zu Ihrer PowerMill-Oberfläche
                    </h2>
                    <p className="text-xs leading-relaxed text-slate-300">
                      {isInIframe
                        ? "Hinweis: In dieser eingebetteten Vorschau blockieren Browser oft das Live-Bildschirmteilen. Öffnen Sie die App in einem eigenen Tab für Live-Video — oder fügen Sie Screenshots direkt hier ein."
                        : "Klicken Sie auf „Bildschirm teilen“ und wählen Sie das Autodesk PowerMill 2022 Fenster aus. Bei jeder Frage sieht der Assistent Ihren aktuellen Dialog oder Werkzeugweg."}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    {isInIframe && (
                      <a
                        href={currentAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 transition-colors"
                      >
                        <ExternalLink className="h-4 w-4" />
                        App in neuem Tab öffnen (Bildschirm teilen)
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void onStartScreenShare()}
                      className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
                        isInIframe
                          ? "border border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700"
                          : "bg-sky-600 text-white hover:bg-sky-700"
                      }`}
                    >
                      <Monitor className="h-4 w-4" />
                      Bildschirm jetzt teilen
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
                    >
                      <ImagePlus className="h-4 w-4" />
                      Screenshot hochladen
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Schnell-Tipp: Unter Windows{" "}
                    <span className="font-mono text-slate-200">
                      Win + Umschalt + S
                    </span>{" "}
                    drücken und hier einfach mit{" "}
                    <span className="font-mono text-slate-200">Strg + V</span>{" "}
                    einfügen (oder Bild hierher ziehen).
                  </p>
                </div>
              )}
            </div>

            {/* Controls below video */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoSendScreen}
                  onChange={(e) => setAutoSendScreen(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
                />
                <span>Bildschirm bei jeder Frage automatisch mitsenden</span>
              </label>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  Bild wählen
                </button>
                {mediaStream && (
                  <>
                    <button
                      type="button"
                      onClick={handlePinFrameFromLiveScreen}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Frame fixieren
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void sendQuestion(
                          "Bitte analysiere diesen aktuellen PowerMill 2022 Bildschirm, benenne geöffnete Dialoge oder Explorer-Elemente und gib konkrete Empfehlungen.",
                          { forceCapture: true }
                        )
                      }
                      disabled={isSending}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition-colors"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Sofort analysieren
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {screenShareError && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    Hinweis zur Bildschirmfreigabe
                  </div>
                  <p className="mt-0.5 text-amber-900">{screenShareError}</p>
                </div>
              </div>
              {isInIframe && (
                <div>
                  <a
                    href={currentAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-950 transition-colors"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    App in neuem Browser-Tab öffnen (Live-Bildschirmfreigabe)
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Quick-Ask Prompts */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">
              Typische Fragen direkt an den PowerMill-Trainer
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {QUICK_PROMPTS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => void sendQuestion(q)}
                  disabled={isSending}
                  className="text-left rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 hover:border-sky-300 hover:bg-sky-50/60 hover:text-sky-950 transition-colors disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right Stage: Multimodal German Expert Chat */}
        <section className="lg:col-span-6 flex flex-col rounded-xl border border-slate-200 bg-white h-[660px]">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 rounded-t-xl">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                PowerMill 2022 KI-Assistent (Hersteller-Dokumentation)
              </h2>
              <p className="text-xs text-slate-500">
                Fragen Sie zu Strategien, Dialogfeldern, Fehlermeldungen oder Kollisionen.
              </p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => onSetMessages([])}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Leeren
              </button>
            )}
          </div>

          {/* Chat Transcript */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-600 space-y-2">
                <div className="font-semibold text-slate-900">
                  Willkommen beim PowerMill 2022 Bildschirm-Assistenten
                </div>
                <p>
                  Teilen Sie Ihren Bildschirm (oder fügen Sie per{" "}
                  <span className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border border-slate-200">
                    Strg + V
                  </span>{" "}
                  einen Screenshot ein) und stellen Sie Ihre Frage auf Deutsch. Ich erkläre Ihnen gezielt die passenden Menüs, Parameter und Richtwerte aus der Autodesk PowerMill 2022 Dokumentation.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-xl border p-3.5 ${
                      msg.role === "user"
                        ? "border-sky-200 bg-sky-50/70 text-slate-900"
                        : "border-slate-200 bg-white text-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 text-[11px] text-slate-500 mb-1.5">
                      <span className="font-semibold text-slate-700">
                        {msg.role === "user" ? "Sie" : "PowerMill-Trainer"}
                      </span>
                      <span className="tabular-nums">{msg.timestamp}</span>
                    </div>

                    {msg.attachedImagePreview && (
                      <div className="mb-2.5 overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
                        <img
                          src={msg.attachedImagePreview}
                          alt="Erfasster Bildschirmausschnitt"
                          className="max-h-44 w-full object-contain"
                        />
                      </div>
                    )}

                    {msg.role === "user" ? (
                      <p className="text-sm leading-relaxed text-slate-800 whitespace-pre-wrap">
                        {msg.text}
                      </p>
                    ) : (
                      <MarkdownMessage content={msg.text} />
                    )}
                  </div>
                </div>
              ))
            )}

            {isSending && (
              <div className="flex items-start">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  Analysiere Anfrage und Bildmaterial nach PowerMill 2022 Dokumentation…
                </div>
              </div>
            )}

            {apiError && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Fehler: </span>
                  {apiError}
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(inputText);
            }}
            className="border-t border-slate-200 bg-slate-50/70 p-3 rounded-b-xl space-y-2.5"
          >
            {pinnedImage && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-sky-200 bg-white p-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={pinnedImage.dataUrl}
                    alt="Angehängter Screenshot"
                    className="h-10 w-16 rounded object-cover border border-slate-200 shrink-0"
                  />
                  <span className="text-xs text-slate-700 truncate">
                    {pinnedImage.sourceLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPinnedImage(null)}
                  className="rounded p-1 text-slate-400 hover:text-slate-700"
                  aria-label="Anhang entfernen"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendQuestion(inputText);
                  }
                }}
                placeholder={
                  mediaStream
                    ? "Frage zu Ihrem geteilten PowerMill-Bildschirm eingeben (Enter zum Senden)…"
                    : "Frage zu PowerMill 2022 eingeben oder Screenshot mit Strg+V einfügen…"
                }
                className="flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={
                  isSending ||
                  (!inputText.trim() && !pinnedImage && !mediaStream)
                }
                className="inline-flex h-[58px] items-center gap-2 rounded-lg bg-sky-600 px-4 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="h-4 w-4" />
                Senden
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};
