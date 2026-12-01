import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Moon, PanelLeftOpen, Sparkles, Sun } from "lucide-react";

import {
  clearBackendSession,
  deleteAttachment,
  fetchHealth,
  streamChat,
  uploadStudyFile,
} from "./api/client";
import ApiKeyBanner from "./components/ApiKeyBanner";
import CameraModal from "./components/CameraModal";
import ChatInputBar from "./components/ChatInputBar";
import ChatMessage from "./components/ChatMessage";
import EmptyState from "./components/EmptyState";
import Sidebar from "./components/Sidebar";

const STORAGE_CHATS_KEY = "eng_study_chats_v1";
const STORAGE_THEME_KEY = "eng_study_theme";

function createNewChat(subjectFilter = "ALL") {
  const id =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    title: "New Study Chat",
    subjectFilter,
    messages: [],
    attachmentIds: [],
    createdAt: Date.now(),
  };
}

function loadStoredChats() {
  try {
    const raw = localStorage.getItem(STORAGE_CHATS_KEY);
    if (!raw) return [createNewChat()];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore corrupted storage
  }
  return [createNewChat()];
}

export default function App() {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    return saved === "light" ? "light" : "dark";
  });
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [chats, setChats] = useState(loadStoredChats);
  const [activeChatId, setActiveChatId] = useState(() => loadStoredChats()[0].id);

  const [health, setHealth] = useState({
    api_key_configured: true,
    model: "gemini-4-hydrogen",
  });
  const [healthError, setHealthError] = useState(false);

  const [input, setInput] = useState("");
  const [pendingAttachment, setPendingAttachment] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({
    phase: "uploading",
    percent: 0,
    filename: "",
  });
  const [sending, setSending] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || chats[0],
    [chats, activeChatId]
  );

  // Sync dark/light class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem(STORAGE_THEME_KEY, theme);
  }, [theme]);

  // Persist chats in localStorage (strip transient object URLs)
  useEffect(() => {
    try {
      const serializable = chats.map((chat) => ({
        ...chat,
        messages: chat.messages.map((m) => ({
          ...m,
          attachments: m.attachments?.map(({ previewUrl, ...rest }) => rest),
        })),
      }));
      localStorage.setItem(STORAGE_CHATS_KEY, JSON.stringify(serializable));
    } catch {
      // Ignore quota errors
    }
  }, [chats]);

  // Auto-scroll chat feed
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeChat?.messages?.length, sending]);

  const checkBackendHealth = useCallback(async () => {
    try {
      const data = await fetchHealth();
      setHealth(data);
      setHealthError(false);
    } catch {
      setHealthError(true);
    }
  }, []);

  useEffect(() => {
    checkBackendHealth();
  }, [checkBackendHealth]);

  const updateChat = useCallback((chatId, updater) => {
    setChats((prev) =>
      prev.map((chat) => (chat.id === chatId ? updater(chat) : chat))
    );
  }, []);

  const handleNewChat = () => {
    const fresh = createNewChat(activeChat?.subjectFilter || "ALL");
    setChats((prev) => [fresh, ...prev]);
    setActiveChatId(fresh.id);
    setPendingAttachment(null);
    setInput("");
  };

  const handleSelectChat = (chatId) => {
    setActiveChatId(chatId);
    setPendingAttachment(null);
  };

  const handleDeleteChat = (chatId) => {
    clearBackendSession(chatId);
    setChats((prev) => {
      const remaining = prev.filter((c) => c.id !== chatId);
      if (remaining.length === 0) {
        const fresh = createNewChat();
        setActiveChatId(fresh.id);
        return [fresh];
      }
      if (chatId === activeChatId) {
        setActiveChatId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleSubjectFilterChange = (subject) => {
    if (!activeChat) return;
    updateChat(activeChat.id, (chat) => ({
      ...chat,
      subjectFilter: subject,
    }));
  };

  const handleFileUpload = async (file, source = "file") => {
    if (!activeChat) return;
    setUploading(true);
    setUploadProgress({ phase: "uploading", percent: 0, filename: file.name });
    try {
      const res = await uploadStudyFile({
        file,
        sessionId: activeChat.id,
        source,
        onProgress: ({ phase, percent }) => {
          setUploadProgress({ phase, percent, filename: file.name });
        },
      });

      if (!res.accepted) {
        updateChat(activeChat.id, (chat) => ({
          ...chat,
          messages: [
            ...chat.messages,
            {
              id: `sys-${Date.now()}`,
              role: "system",
              status: "rejected",
              filename: res.filename,
              detectedSubject: res.detected_subject,
              content: res.reason,
            },
          ],
        }));
        return;
      }

      const previewUrl = res.is_image ? URL.createObjectURL(file) : null;
      setPendingAttachment({
        attachment_id: res.attachment_id,
        filename: res.filename,
        detected_subject: res.detected_subject,
        is_image: res.is_image,
        previewUrl,
      });

      updateChat(activeChat.id, (chat) => ({
        ...chat,
        attachmentIds: [...(chat.attachmentIds || []), res.attachment_id],
        messages: [
          ...chat.messages,
          {
            id: `sys-${Date.now()}`,
            role: "system",
            status: "accepted",
            filename: res.filename,
            detectedSubject: res.detected_subject,
            content: `${res.reason} You can now ask questions grounded in this material.`,
          },
        ],
      }));
    } catch (err) {
      updateChat(activeChat.id, (chat) => ({
        ...chat,
        messages: [
          ...chat.messages,
          {
            id: `sys-${Date.now()}`,
            role: "system",
            status: "rejected",
            filename: file.name,
            detectedSubject: "NONE",
            content: err.message || "Failed to process uploaded file.",
          },
        ],
      }));
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePendingAttachment = async (attachmentId) => {
    if (pendingAttachment?.previewUrl) {
      URL.revokeObjectURL(pendingAttachment.previewUrl);
    }
    setPendingAttachment(null);
    if (activeChat && attachmentId) {
      await deleteAttachment(activeChat.id, attachmentId);
      updateChat(activeChat.id, (chat) => ({
        ...chat,
        attachmentIds: (chat.attachmentIds || []).filter((id) => id !== attachmentId),
      }));
    }
  };

  const sendMessage = async (overrideText = null, overrideSubject = null) => {
    if (!activeChat || sending) return;

    const textToSend = (
      overrideText !== null ? overrideText : input
    ).trim() || (pendingAttachment ? "Please analyze and explain the attached study material." : "");

    if (!textToSend) return;

    const attachedForTurn = pendingAttachment ? [pendingAttachment] : [];
    const currentChatId = activeChat.id;
    const effectiveSubject = overrideSubject && overrideSubject !== "UPLOAD"
      ? overrideSubject
      : activeChat.subjectFilter || "ALL";

    const historyPayload = activeChat.messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.content }));

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;

    if (overrideText === null) {
      setInput("");
    }
    setPendingAttachment(null);
    setSending(true);

    updateChat(currentChatId, (chat) => {
      const isFirstUserMsg = !chat.messages.some((m) => m.role === "user");
      return {
        ...chat,
        subjectFilter: effectiveSubject,
        title: isFirstUserMsg
          ? textToSend.slice(0, 44) + (textToSend.length > 44 ? "..." : "")
          : chat.title,
        messages: [
          ...chat.messages,
          {
            id: userMsgId,
            role: "user",
            content: textToSend,
            attachments: attachedForTurn,
          },
          {
            id: assistantMsgId,
            role: "assistant",
            content: "",
          },
        ],
      };
    });

    try {
      await streamChat({
        sessionId: currentChatId,
        message: textToSend,
        subjectFilter: effectiveSubject,
        attachmentIds: activeChat.attachmentIds || [],
        history: historyPayload,
        onDelta: (chunk) => {
          updateChat(currentChatId, (chat) => ({
            ...chat,
            messages: chat.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, content: m.content + chunk } : m
            ),
          }));
        },
      });
    } catch (err) {
      updateChat(currentChatId, (chat) => ({
        ...chat,
        messages: chat.messages.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                content: `**Error:** ${err.message || "Unable to reach the backend server."}`,
              }
            : m
        ),
      }));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar
        isOpen={sidebarOpen}
        onToggle={() => setSidebarOpen((v) => !v)}
        chats={chats}
        activeChatId={activeChat?.id}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        subjectFilter={activeChat?.subjectFilter || "ALL"}
        onChangeSubjectFilter={handleSubjectFilterChange}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top Navbar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border-subtle)]/70 px-4">
          <div className="flex items-center gap-2.5">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Open sidebar"
                className="rounded-full p-2 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <PanelLeftOpen className="h-5 w-5" />
              </button>
            )}
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-blue-400" />
              <span className="text-base font-semibold tracking-tight">
                Gemini Study
              </span>
              <span className="hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] sm:inline-flex">
                {activeChat?.subjectFilter === "ALL"
                  ? "SEPM · CN · UNIX"
                  : `${activeChat?.subjectFilter} Focus`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {health?.model && (
              <span className="hidden rounded-full bg-[var(--bg-surface)] px-3 py-1 font-mono text-[11px] text-[var(--text-secondary)] md:inline-block">
                {health.model}
              </span>
            )}
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-indigo-500" />
              )}
            </button>
          </div>
        </header>

        {/* Missing API Key or Backend Offline Banner */}
        <ApiKeyBanner
          visible={!health.api_key_configured}
          onRetry={checkBackendHealth}
        />
        {healthError && (
          <div className="mx-auto mt-3 w-full max-w-4xl px-4">
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
              Backend server is unreachable. Start FastAPI on port 8000 and click{" "}
              <button
                type="button"
                onClick={checkBackendHealth}
                className="underline font-semibold"
              >
                retry
              </button>
              .
            </div>
          </div>
        )}

        {/* Chat Feed / Empty State */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {!activeChat?.messages?.length ? (
            <EmptyState
              onSelectPrompt={(prompt, subject) => sendMessage(prompt, subject)}
              onTriggerUpload={() => fileInputRef.current?.click()}
            />
          ) : (
            <div className="py-4">
              {activeChat.messages.map((msg, idx) => {
                const isLast = idx === activeChat.messages.length - 1;
                return (
                  <ChatMessage
                    key={msg.id}
                    message={msg}
                    isStreaming={sending && isLast && msg.role === "assistant"}
                  />
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Floating Bottom Input Bar */}
        <ChatInputBar
          input={input}
          onChangeInput={setInput}
          onSend={() => sendMessage()}
          onFileSelected={(file, source) => handleFileUpload(file, source)}
          onFileSizeError={(filename) => {
            if (!activeChat) return;
            updateChat(activeChat.id, (chat) => ({
              ...chat,
              messages: [
                ...chat.messages,
                {
                  id: `sys-${Date.now()}`,
                  role: "system",
                  status: "rejected",
                  filename,
                  detectedSubject: "NONE",
                  content: "File exceeds 100MB limit.",
                },
              ],
            }));
          }}
          onOpenCamera={() => setCameraOpen(true)}
          pendingAttachment={pendingAttachment}
          onRemoveAttachment={handleRemovePendingAttachment}
          uploading={uploading}
          uploadProgress={uploadProgress}
          sending={sending}
          disabled={!health.api_key_configured}
          fileInputRef={fileInputRef}
        />
      </main>

      <CameraModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onUsePhoto={(file) => handleFileUpload(file, "camera")}
      />
    </div>
  );
}
