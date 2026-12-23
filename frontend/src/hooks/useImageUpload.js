import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { deleteImage, eventsUrl, listImages, uploadImage, withSession } from '../lib/api.js';
import { isHeic, validateFile } from '../lib/validateFile.js';

const UPLOAD_CONCURRENCY = 3;

/**
 * One item per file the user picked. `key` is stable for React; `serverId` is set
 * once the API has accepted the upload.
 * status: queued -> uploading -> processing -> accepted | rejected
 *         (or `error` when the upload itself failed: retryable)
 */
function fromServer(img, extra = {}) {
  const status =
    img.status === 'ACCEPTED' ? 'accepted' : img.status === 'PROCESSING' ? 'processing' : 'rejected';
  return {
    key: img.id,
    serverId: img.id,
    name: img.originalName,
    status,
    progress: 1,
    reasons: img.rejectionReasons ?? [],
    thumbnailUrl: withSession(img.thumbnailUrl),
    imageUrl: withSession(img.imageUrl),
    metrics: img.metrics,
    createdAt: img.createdAt,
    ...extra,
  };
}

function reducer(state, action) {
  switch (action.type) {
    case 'LOADED': {
      // Keep local in-flight items, replace everything that came from the server.
      const local = state.filter((i) => !i.serverId);
      return [...local, ...action.images.map((img) => fromServer(img))];
    }
    case 'ADD':
      return [...action.items, ...state];
    case 'PATCH':
      return state.map((i) => (i.key === action.key ? { ...i, ...action.patch } : i));
    case 'UPLOADED': {
      // The SSE result may have arrived before the HTTP response did.
      const existing = state.find((i) => i.serverId === action.image.id && i.key !== action.key);
      const local = state.find((i) => i.key === action.key);
      if (existing) {
        return state
          .filter((i) => i.key !== action.key)
          .map((i) => (i === existing ? { ...i, previewUrl: local?.previewUrl } : i));
      }
      return state.map((i) =>
        i.key === action.key ? fromServer(action.image, { key: i.key, previewUrl: i.previewUrl, file: undefined }) : i,
      );
    }
    case 'SERVER_UPDATE': {
      const idx = state.findIndex((i) => i.serverId === action.image.id);
      if (idx === -1) return [fromServer(action.image), ...state]; // e.g. uploaded from another tab
      const copy = state.slice();
      copy[idx] = fromServer(action.image, { key: copy[idx].key, previewUrl: copy[idx].previewUrl });
      return copy;
    }
    case 'REMOVE':
      return state.filter((i) => i.key !== action.key);
    default:
      return state;
  }
}

export function useImageUpload() {
  const [items, dispatch] = useReducer(reducer, []);
  const queueRef = useRef([]); // { key, file }
  const activeRef = useRef(0);
  const blobUrls = useRef(new Set());

  // Initial load + live updates over SSE. On reconnect, re-sync to catch missed events.
  useEffect(() => {
    let cancelled = false;
    const sync = () =>
      listImages()
        .then((images) => !cancelled && dispatch({ type: 'LOADED', images }))
        .catch((err) => console.error('Failed to load images', err));
    sync();

    const es = new EventSource(eventsUrl());
    let hadError = false;
    es.addEventListener('image', (e) => dispatch({ type: 'SERVER_UPDATE', image: JSON.parse(e.data) }));
    es.onerror = () => (hadError = true);
    es.onopen = () => {
      if (hadError) sync();
      hadError = false;
    };
    return () => {
      cancelled = true;
      es.close();
    };
  }, []);

  // Free object URLs on unmount.
  useEffect(() => () => blobUrls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const pump = useCallback(() => {
    while (activeRef.current < UPLOAD_CONCURRENCY && queueRef.current.length) {
      const { key, file } = queueRef.current.shift();
      activeRef.current++;
      dispatch({ type: 'PATCH', key, patch: { status: 'uploading', progress: 0 } });

      uploadImage(file, { onProgress: (p) => dispatch({ type: 'PATCH', key, patch: { progress: p } }) })
        .then((image) => dispatch({ type: 'UPLOADED', key, image }))
        .catch((err) => dispatch({ type: 'PATCH', key, patch: { status: 'error', reasons: [err.message] } }))
        .finally(() => {
          activeRef.current--;
          pump();
        });
    }
  }, []);

  const addFiles = useCallback(
    (fileList) => {
      const newItems = Array.from(fileList).map((file) => {
        const reason = validateFile(file);
        // Browsers can't render HEIC, so those get a preview once the server has converted them.
        let previewUrl = null;
        if (!reason && !isHeic(file)) {
          previewUrl = URL.createObjectURL(file);
          blobUrls.current.add(previewUrl);
        }
        return {
          key: crypto.randomUUID(),
          serverId: null,
          name: file.name,
          file,
          previewUrl,
          progress: 0,
          status: reason ? 'rejected' : 'queued',
          reasons: reason ? [reason] : [],
          rejectedOnClient: Boolean(reason),
          createdAt: new Date().toISOString(),
        };
      });
      dispatch({ type: 'ADD', items: newItems });
      newItems.filter((i) => i.status === 'queued').forEach((i) => queueRef.current.push({ key: i.key, file: i.file }));
      pump();
    },
    [pump],
  );

  const retry = useCallback(
    (item) => {
      if (!item.file) return;
      dispatch({ type: 'PATCH', key: item.key, patch: { status: 'queued', reasons: [], progress: 0 } });
      queueRef.current.push({ key: item.key, file: item.file });
      pump();
    },
    [pump],
  );

  const remove = useCallback(async (item) => {
    if (item.serverId) {
      try {
        await deleteImage(item.serverId);
      } catch (err) {
        dispatch({ type: 'PATCH', key: item.key, patch: { reasons: [...item.reasons, err.message] } });
        return;
      }
    }
    if (item.previewUrl) {
      URL.revokeObjectURL(item.previewUrl);
      blobUrls.current.delete(item.previewUrl);
    }
    dispatch({ type: 'REMOVE', key: item.key });
  }, []);

  const groups = useMemo(
    () => ({
      inProgress: items.filter((i) => ['queued', 'uploading', 'processing', 'error'].includes(i.status)),
      accepted: items.filter((i) => i.status === 'accepted'),
      rejected: items.filter((i) => i.status === 'rejected'),
    }),
    [items],
  );

  return { items, groups, addFiles, retry, remove };
}
