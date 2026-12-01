import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Image as ImageIcon,
  Sparkles,
  User,
} from "lucide-react";

function CodeBlock({ children, className, ...props }) {
  const [copied, setCopied] = useState(false);
  const isBlock = Boolean(className) || String(children).includes("\n");

  if (!isBlock) {
    return (
      <code className={className} {...props}>
        {children}
      </code>
    );
  }

  const extractText = (node) => {
    if (typeof node === "string") return node;
    if (Array.isArray(node)) return node.map(extractText).join("");
    if (node && typeof node === "object" && node.props?.children) {
      return extractText(node.props.children);
    }
    return "";
  };

  const handleCopy = async () => {
    const raw = extractText(children).replace(/\n$/, "");
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const langMatch = /language-(\w+)/.exec(className || "");
  const langLabel = langMatch ? langMatch[1] : "code";

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[#0d1117]">
      <div className="flex items-center justify-between border-b border-white/10 bg-white/5 px-3.5 py-1.5 text-xs text-gray-300">
        <span className="font-mono uppercase tracking-wide text-[11px] text-gray-400">
          {langLabel}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-gray-300 transition hover:bg-white/10 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-sm leading-relaxed text-gray-100">
        <code className={className} {...props}>
          {children}
        </code>
      </pre>
    </div>
  );
}

export default function ChatMessage({ message, isStreaming }) {
  // System / upload status card (accepted or rejected)
  if (message.role === "system") {
    const accepted = message.status === "accepted";
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-1.5">
        <div
          className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${
            accepted
              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
              : "border-rose-500/35 bg-rose-500/10 text-rose-900 dark:text-rose-200"
          }`}
        >
          {accepted ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">
                {accepted
                  ? `Accepted • Detected Subject: ${message.detectedSubject}`
                  : "Upload Rejected • Off-Topic Material"}
              </span>
              {message.filename && (
                <span className="rounded-md bg-black/10 px-2 py-0.5 font-mono text-xs dark:bg-white/10">
                  {message.filename}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs opacity-90">{message.content}</p>
          </div>
        </div>
      </div>
    );
  }

  const isUser = message.role === "user";

  if (isUser) {
    return (
      <div className="mx-auto flex w-full max-w-3xl justify-end px-4 py-2.5">
        <div className="flex max-w-[85%] flex-col items-end gap-2">
          {message.attachments?.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              {message.attachments.map((att) => (
                <div
                  key={att.attachment_id}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                >
                  {att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.filename}
                      className="h-7 w-7 rounded object-cover"
                    />
                  ) : att.is_image ? (
                    <ImageIcon className="h-4 w-4 text-blue-400" />
                  ) : (
                    <FileText className="h-4 w-4 text-blue-400" />
                  )}
                  <span className="max-w-[160px] truncate font-medium">{att.filename}</span>
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                    {att.detected_subject}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-start gap-2.5">
            <div className="rounded-3xl rounded-tr-md bg-[var(--bg-user-bubble)] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap text-[var(--text-primary)] shadow-sm">
              {message.content}
            </div>
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-500/20 text-blue-400">
              <User className="h-4 w-4" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl items-start gap-3.5 px-4 py-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500/25 via-purple-500/25 to-pink-500/25 ring-1 ring-blue-400/30">
        <Sparkles className={`h-4 w-4 text-blue-400 ${isStreaming ? "animate-pulse" : ""}`} />
      </div>
      <div className="min-w-0 flex-1 text-sm text-[var(--text-primary)]">
        {message.content ? (
          <div className="markdown-body">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeHighlight]}
              components={{
                code: CodeBlock,
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 py-2 text-[var(--text-secondary)]">
            <span className="h-2 w-2 animate-bounce rounded-full bg-blue-400 [animation-delay:-0.3s]" />
            <span className="h-2 w-2 animate-bounce rounded-full bg-purple-400 [animation-delay:-0.15s]" />
            <span className="h-2 w-2 animate-bounce rounded-full bg-pink-400" />
            <span className="ml-2 text-xs">Thinking...</span>
          </div>
        )}
      </div>
    </div>
  );
}
