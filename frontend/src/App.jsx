import { Dropzone } from './components/Dropzone.jsx';
import { ImageSection } from './components/ImageSection.jsx';
import { useImageUpload } from './hooks/useImageUpload.js';

export default function App() {
  const { groups, addFiles, retry, remove } = useImageUpload();

  return (
    <main className="app">
      <header className="app__header">
        <h1>Upload your photos</h1>
        <p>
          We check every photo automatically: format, resolution, sharpness, duplicates and that it shows just your
          face, clearly.
        </p>
      </header>

      <Dropzone onFiles={addFiles} />

      {groups.inProgress.length > 0 && (
        <ImageSection
          title="In progress"
          tone="neutral"
          items={groups.inProgress}
          onRetry={retry}
          onRemove={remove}
        />
      )}

      <div className="columns">
        <ImageSection
          title="Accepted"
          tone="good"
          items={groups.accepted}
          emptyText="Accepted photos will appear here."
          onRetry={retry}
          onRemove={remove}
        />
        <ImageSection
          title="Rejected"
          tone="bad"
          items={groups.rejected}
          emptyText="Nothing rejected so far."
          onRetry={retry}
          onRemove={remove}
        />
      </div>
    </main>
  );
}
