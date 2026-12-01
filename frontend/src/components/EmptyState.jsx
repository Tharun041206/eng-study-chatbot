import { Cpu, FileUp, Network, Sparkles, Terminal } from "lucide-react";

const STARTER_CARDS = [
  {
    subject: "SEPM",
    title: "COCOMO Cost Model",
    prompt: "Explain Basic and Intermediate COCOMO models in SEPM with a numerical example.",
    icon: Cpu,
    accent: "text-purple-400 bg-purple-500/10",
  },
  {
    subject: "CN",
    title: "OSI vs TCP/IP Layers",
    prompt: "Compare the OSI 7-layer model and TCP/IP suite in a markdown table with protocols at each layer.",
    icon: Network,
    accent: "text-sky-400 bg-sky-500/10",
  },
  {
    subject: "UNIX",
    title: "fork() & awk Scripting",
    prompt: "Explain how fork() and exec() work in UNIX systems programming, and show a practical awk example.",
    icon: Terminal,
    accent: "text-emerald-400 bg-emerald-500/10",
  },
  {
    subject: "UPLOAD",
    title: "Analyze Lecture Slides",
    prompt: null,
    description: "Upload .pdf, .pptx, .docx slides or snap handwritten notes to ask grounded questions.",
    icon: FileUp,
    accent: "text-blue-400 bg-blue-500/10",
  },
];

export default function EmptyState({ onSelectPrompt, onTriggerUpload }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-10">
      <div className="mb-10">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]">
          <Sparkles className="h-3.5 w-3.5 text-blue-400" />
          <span>Engineering Study Assistant · SEPM · CN · UNIX</span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          <span className="gemini-gradient-text">Hello, Engineering Student</span>
        </h1>
        <p className="mt-2 text-lg text-[var(--text-secondary)]">
          Ask me about SEPM, CN, or UNIX — or upload your lecture slides and notes.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {STARTER_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => {
                if (card.prompt) {
                  onSelectPrompt(card.prompt, card.subject);
                } else {
                  onTriggerUpload();
                }
              }}
              className="group flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left transition hover:border-blue-400/50 hover:bg-[var(--bg-surface-hover)]"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-black/10 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[var(--text-secondary)] dark:bg-white/10">
                    {card.subject}
                  </span>
                  <div className={`rounded-xl p-2 ${card.accent}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  {card.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {card.prompt || card.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
