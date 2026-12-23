const STATUS_LABEL = {
  queued: 'Waiting…',
  uploading: 'Uploading',
  processing: 'Checking photo…',
  accepted: 'Accepted',
  rejected: 'Rejected',
  error: 'Upload failed',
};

export function ImageCard({ item, onRetry, onRemove }) {
  const src = item.thumbnailUrl || item.previewUrl;
  const busy = item.status === 'uploading' || item.status === 'processing' || item.status === 'queued';

  return (
    <article className={`card card--${item.status}`} aria-busy={busy}>
      <div className="card__media">
        {src ? (
          <img src={src} alt={item.name} loading="lazy" />
        ) : (
          <div className="card__placeholder">{/\.hei[cf]$/i.test(item.name) ? 'HEIC' : 'No preview'}</div>
        )}
        {busy && <div className="card__spinner" aria-hidden />}
      </div>

      <div className="card__body">
        <p className="card__name" title={item.name}>
          {item.name}
        </p>
        <span className={`badge badge--${item.status}`} role="status">
          {STATUS_LABEL[item.status]}
          {item.status === 'uploading' && ` ${Math.round(item.progress * 100)}%`}
        </span>

        {item.status === 'uploading' && (
          <div className="progress" aria-hidden>
            <div className="progress__bar" style={{ width: `${item.progress * 100}%` }} />
          </div>
        )}

        {item.reasons.length > 0 && (
          <ul className="card__reasons">
            {item.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}

        <div className="card__actions">
          {item.status === 'error' && (
            <button type="button" onClick={() => onRetry(item)}>
              Retry
            </button>
          )}
          {!busy && (
            <button type="button" className="link" onClick={() => onRemove(item)}>
              Remove
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
