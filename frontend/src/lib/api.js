const SESSION_KEY = 'photo-upload-session-id';

/** Anonymous per-browser id (no auth in scope). Persisted so a refresh keeps your gallery. */
export function getSessionId() {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

const headers = () => ({ 'X-Session-Id': getSessionId() });

async function json(res) {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

export async function listImages() {
  const all = [];
  let cursor = null;
  do {
    const qs = new URLSearchParams({ limit: '100', ...(cursor && { cursor }) });
    const page = await json(await fetch(`/api/images?${qs}`, { headers: headers() }));
    all.push(...page.images);
    cursor = page.nextCursor;
  } while (cursor);
  return all;
}

export async function deleteImage(id) {
  const res = await fetch(`/api/images/${id}`, { method: 'DELETE', headers: headers() });
  if (!res.ok && res.status !== 404) throw new Error('Delete failed');
}

/**
 * XHR instead of fetch: fetch still has no upload-progress events,
 * and a progress bar is part of the "real-time feedback" requirement.
 */
export function uploadImage(file, { onProgress, signal } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/images');
    xhr.setRequestHeader('X-Session-Id', getSessionId());
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      let body = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON error page */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body.images[0]);
      else reject(new Error(body.error || `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Network error. Check your connection and retry.'));
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort());

    const form = new FormData();
    form.append('images', file);
    xhr.send(form);
  });
}

/** Local-storage driver returns API paths (need the session id, since <img> can't send headers); S3 returns presigned URLs. */
export function withSession(url) {
  if (!url || /^https?:/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}sessionId=${getSessionId()}`;
}

export function eventsUrl() {
  return `/api/events?sessionId=${getSessionId()}`;
}
