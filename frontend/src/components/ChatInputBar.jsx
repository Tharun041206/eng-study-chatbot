import { useRef } from "react";
import {
  Camera,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  SendHorizontal,
  X,
} from "lucide-react";

const ACCEPTED_FILE_TYPES =
  ".pdf,.pptx,.ppt,.docx,.doc,.txt,.png,.jpg,.jpeg,.webp";
const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB (104,857,600 bytes)

export default function ChatInputBar({
  input,
  onChangeInput,
  onSend,
  onFileSelected,
  onFileSizeError,
  onOpenCamera,
  pendingAttachment,
  onRemoveAttachment,
  uploading,
  uploadProgress,
  sending,
  disabled,
  fileInputRef,
}) {
  const textareaRef = useRef(null);

  const handleTextareaChange = (e) => {
    onChangeInput(e.target.value);
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!sending && !uploading && (input.trim() || pendingAttachment)) {
        onSend();
        if (textareaRef.current) {
          textareaRef.current.style.height = "auto";
        }
      }
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        onFileSizeError?.(file.name);
      } else {
        onFileSelected(file, "file");
      }
    }
    e.target.value = "";
  };

  const canSend =
    !disabled &&
    !sending &&
    !uploading &&
    Boolean(input.trim() || pendingAttachment);

  const progressPct = uploadProgress?.percent ?? 0;
  const isProcessing = uploadProgress?.phase === "processing";

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4 pt-2">
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-lg transition focus-within:border-blue-400/60">
        {/* Attached file / image preview chip or upload progress bar */}
        {(pendingAttachment || uploading) && (
          <div className="mb-2.5 flex flex-col gap-2 px-1">
            {uploading ? (
              <div className="w-full max-w-md rounded-2xl border border-blue-400/30 bg-blue-500/10 px-3.5 py-2.5 text-xs text-blue-300">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-400" />
                    <span className="truncate font-medium">
                      {isProcessing
                        ? "Processing & verifying subject..."
                        : `Uploading ${uploadProgress?.filename || "file"}...`}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-blue-400">
                    {progressPct}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/20 dark:bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      isProcessing
                        ? "w-full animate-pulse bg-gradient-to-r from-blue-400 via-purple-400 to-blue-400"
                        : "bg-gradient-to-r from-blue-500 to-purple-500"
                    }`}
                    style={{ width: `${isProcessing ? 100 : progressPct}%` }}
                  />
                </div>
              </div>
            ) : (
              pendingAttachment && (
                <div className="inline-flex w-fit items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] py-1.5 pl-2 pr-2.5 text-xs">
                  {pendingAttachment.previewUrl ? (
                    <img
                      src={pendingAttachment.previewUrl}
                      alt={pendingAttachment.filename}
                      className="h-8 w-8 rounded-lg object-cover"
                    />
                  ) : pendingAttachment.is_image ? (
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
                      <ImageIcon className="h-4 w-4" />
                    </div>
                  ) : (
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
                      <FileText className="h-4 w-4" />
                    </div>
                  )}
                  <div className="flex flex-col">
                    <span className="max-w-[200px] truncate font-medium text-[var(--text-primary)]">
                      {pendingAttachment.filename}
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-400">
                      Accepted • Detected Subject: {pendingAttachment.detected_subject}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(pendingAttachment.attachment_id)}
                    title="Remove attachment"
                    className="ml-1 rounded-full p-1 text-[var(--text-secondary)] transition hover:bg-black/15 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
            )}
          </div>
        )}

        {/* Textarea */}
        <textarea
          ref={textareaRef}
          rows={1}
          value={input}
          onChange={handleTextareaChange}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder="Ask about SEPM, CN, or UNIX (Enter to send, Shift+Enter for newline)..."
          className="max-h-44 w-full resize-none bg-transparent px-2 py-1 text-sm text-[var(--text-primary)] placeholder-[var(--text-secondary)]/70 focus:outline-none disabled:opacity-50"
        />

        {/* Bottom action row */}
        <div className="mt-2 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || uploading}
              title="Upload study document or image (.pdf, .pptx, .docx, .txt, .png, .jpg, .webp)"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <Paperclip className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              onClick={onOpenCamera}
              disabled={disabled || uploading}
              title="Capture notes or diagram with camera"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <Camera className="h-4.5 w-4.5" />
            </button>
            <span className="ml-2 hidden text-[11px] text-[var(--text-secondary)] sm:inline">
              PDF, PPTX, DOCX, TXT, Images (up to 100 MB)
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              onSend();
              if (textareaRef.current) {
                textareaRef.current.style.height = "auto";
              }
            }}
            disabled={!canSend}
            title="Send message"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full transition ${
              canSend
                ? "bg-blue-500 text-white shadow hover:bg-blue-600"
                : "bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] opacity-50"
            }`}
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <SendHorizontal className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-[var(--text-secondary)]">
        Responses are restricted to <strong>SEPM</strong>, <strong>CN</strong>, and <strong>UNIX</strong>. Verify critical exam calculations.
      </p>
    </div>
  );
}
