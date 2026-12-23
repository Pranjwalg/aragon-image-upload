import { useRef, useState } from 'react';
import { ACCEPT_ATTR, MAX_FILE_SIZE } from '../lib/validateFile.js';

export function Dropzone({ onFiles }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
  };

  return (
    <div
      className={`dropzone ${dragging ? 'dropzone--active' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
      role="button"
      tabIndex={0}
      aria-label="Upload photos"
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files.length) onFiles(e.target.files);
          e.target.value = ''; // allow picking the same file again
        }}
      />
      <div className="dropzone__icon" aria-hidden>
        ⬆
      </div>
      <p className="dropzone__title">Drag photos here or click to browse</p>
      <p className="dropzone__hint">
        JPG, PNG or HEIC · up to {MAX_FILE_SIZE / 1024 / 1024} MB each · one person, face clearly visible
      </p>
    </div>
  );
}
