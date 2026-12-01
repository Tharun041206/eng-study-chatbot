import {
  Cpu,
  MessageSquare,
  Network,
  PanelLeftClose,
  Plus,
  Terminal,
  Trash2,
  Layers,
} from "lucide-react";

const SUBJECT_BADGES = [
  { id: "ALL", label: "All Subjects", icon: Layers, color: "text-blue-400" },
  { id: "SEPM", label: "SEPM", full: "Software Eng. & PM", icon: Cpu, color: "text-purple-400" },
  { id: "CN", label: "CN", full: "Computer Networks", icon: Network, color: "text-sky-400" },
  { id: "UNIX", label: "UNIX", full: "Shell & Systems Prog.", icon: Terminal, color: "text-emerald-400" },
];

export default function Sidebar({
  isOpen,
  onToggle,
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  subjectFilter,
  onChangeSubjectFilter,
}) {
  return (
    <aside
      className={`${
        isOpen ? "w-72" : "w-0"
      } flex shrink-0 flex-col overflow-hidden border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-all duration-200 ease-in-out`}
    >
      <div className="flex h-full w-72 flex-col p-3">
        {/* Top controls */}
        <div className="flex items-center justify-between px-1 py-1">
          <button
            type="button"
            onClick={onToggle}
            title="Collapse sidebar"
            className="rounded-full p-2 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <PanelLeftClose className="h-5 w-5" />
          </button>
          <span className="text-xs font-semibold tracking-wider uppercase text-[var(--text-secondary)]">
            Study Scope
          </span>
        </div>

        {/* + New Chat button */}
        <button
          type="button"
          onClick={onNewChat}
          className="mt-3 flex items-center gap-2.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] shadow-sm transition hover:bg-[var(--bg-surface-hover)]"
        >
          <Plus className="h-4 w-4 text-blue-400" />
          <span>New Chat</span>
        </button>

        {/* Subject filter badges */}
        <div className="mt-5">
          <p className="px-2 text-[11px] font-semibold tracking-wider uppercase text-[var(--text-secondary)]">
            Engineering Subjects
          </p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {SUBJECT_BADGES.map((subj) => {
              const Icon = subj.icon;
              const active = subjectFilter === subj.id;
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => onChangeSubjectFilter(subj.id)}
                  title={subj.full || subj.label}
                  className={`flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                    active
                      ? "bg-blue-500/15 text-blue-400 ring-1 ring-blue-500/40"
                      : "bg-[var(--bg-surface)]/60 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${subj.color}`} />
                  <span className="truncate">{subj.id === "ALL" ? "All" : subj.label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 px-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Strictly scoped to <strong>SEPM</strong>, <strong>CN</strong>, and <strong>UNIX</strong>.
          </p>
        </div>

        {/* Chat history */}
        <div className="mt-5 flex min-h-0 flex-1 flex-col">
          <p className="px-2 text-[11px] font-semibold tracking-wider uppercase text-[var(--text-secondary)]">
            Recent Chats
          </p>
          <div className="mt-2 flex-1 space-y-1 overflow-y-auto pr-1">
            {chats.length === 0 ? (
              <p className="px-2 py-4 text-xs text-[var(--text-secondary)]">
                No study sessions yet.
              </p>
            ) : (
              chats.map((chat) => {
                const isActive = chat.id === activeChatId;
                return (
                  <div
                    key={chat.id}
                    className={`group flex items-center justify-between rounded-xl px-3 py-2 text-sm transition ${
                      isActive
                        ? "bg-blue-500/15 font-medium text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectChat(chat.id)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <MessageSquare className="h-4 w-4 shrink-0 opacity-70" />
                      <span className="truncate">{chat.title || "Untitled study chat"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteChat(chat.id);
                      }}
                      title="Delete chat"
                      className="ml-1 rounded-lg p-1 opacity-0 transition hover:bg-red-500/20 hover:text-red-400 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
