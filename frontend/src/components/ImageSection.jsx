import { ImageCard } from './ImageCard.jsx';

export function ImageSection({ title, items, emptyText, tone, onRetry, onRemove }) {
  return (
    <section className={`section section--${tone}`} aria-label={title}>
      <header className="section__header">
        <h2>{title}</h2>
        <span className="section__count">{items.length}</span>
      </header>
      {items.length === 0 ? (
        <p className="section__empty">{emptyText}</p>
      ) : (
        <div className="grid">
          {items.map((item) => (
            <ImageCard key={item.key} item={item} onRetry={onRetry} onRemove={onRemove} />
          ))}
        </div>
      )}
    </section>
  );
}
