import { AlertTriangle, KeyRound, RefreshCw } from "lucide-react";

export default function ApiKeyBanner({ visible, onRetry }) {
  if (!visible) return null;

  return (
    <div className="mx-auto mt-3 w-full max-w-4xl px-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 dark:text-amber-200">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              GEMINI_API_KEY is missing on the backend
            </p>
            <p className="mt-0.5 text-xs text-amber-800/90 dark:text-amber-200/80">
              Add <code className="rounded bg-black/15 px-1.5 py-0.5 font-mono">GEMINI_API_KEY=your_key</code> to{" "}
              <code className="rounded bg-black/15 px-1.5 py-0.5 font-mono">backend/.env</code> (see{" "}
              <code className="rounded bg-black/15 px-1.5 py-0.5 font-mono">backend/.env.example</code>) and restart or re-check.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-900 transition hover:bg-amber-500/30 dark:text-amber-100"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Re-check
        </button>
      </div>
    </div>
  );
}
