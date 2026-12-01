const BACKEND_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");
const API_BASE = `${BACKEND_URL}/api`;
const UPLOAD_TIMEOUT_MS = 180000; // 180 seconds for large up-to-100MB uploads

export async function fetchHealth() {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return res.json();
}

export function uploadStudyFile({ file, sessionId, source = "file", onProgress }) {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("session_id", sessionId);
    formData.append("source", source);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/upload`, true);
    xhr.timeout = UPLOAD_TIMEOUT_MS;

    xhr.upload.onprogress = (event) => {
      if (!onProgress) return;
      if (event.lengthComputable && event.total > 0) {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        if (percent >= 100) {
          onProgress({ phase: "processing", percent: 100 });
        } else {
          onProgress({ phase: "uploading", percent });
        }
      } else {
        onProgress({ phase: "uploading", percent: 0 });
      }
    };

    xhr.upload.onload = () => {
      onProgress?.({ phase: "processing", percent: 100 });
    };

    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        data = {};
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
        return;
      }

      if (xhr.status === 413) {
        reject(new Error(data.detail || "File exceeds 100MB limit"));
        return;
      }

      reject(new Error(data.detail || `Upload failed (${xhr.status})`));
    };

    xhr.onerror = () => {
      reject(new Error("Network error while uploading file."));
    };

    xhr.ontimeout = () => {
      reject(new Error("Upload timed out after 180 seconds."));
    };

    xhr.send(formData);
  });
}

export async function deleteAttachment(sessionId, attachmentId) {
  await fetch(
    `${API_BASE}/sessions/${encodeURIComponent(sessionId)}/attachments/${encodeURIComponent(attachmentId)}`,
    { method: "DELETE" }
  ).catch(() => {});
}

export async function clearBackendSession(sessionId) {
  await fetch(`${API_BASE}/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  }).catch(() => {});
}

export async function streamChat({
  sessionId,
  message,
  subjectFilter,
  attachmentIds,
  history,
  onDelta,
  signal,
}) {
  const res = await fetch(`${API_BASE}/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: sessionId,
      message,
      subject_filter: subjectFilter,
      attachment_ids: attachmentIds,
      history,
    }),
    signal,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Chat request failed (${res.status})`);
  }

  if (!res.body) {
    throw new Error("Streaming response body missing.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;

      let event;
      try {
        event = JSON.parse(jsonStr);
      } catch {
        continue;
      }

      if (event.type === "delta" && event.text) {
        onDelta(event.text);
      } else if (event.type === "error") {
        throw new Error(event.message || "Streaming failed");
      } else if (event.type === "done") {
        return;
      }
    }
  }
}
