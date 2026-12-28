import { RotateCcw } from 'lucide-react';
import { ORIENTATION_PRESETS, useAtlasStore } from '../../store/useAtlasStore';

const DIRECTIONS: (keyof typeof ORIENTATION_PRESETS)[] = ['A', 'P', 'S', 'I', 'L', 'R'];

export function OrientationGizmo() {
  const snapOrientation = useAtlasStore((s) => s.snapOrientation);
  const resetView = useAtlasStore((s) => s.resetView);

  return (
    <aside className="orientation-gizmo" aria-label="Anatomical Orientation Controls">
      <div className="orientation-grid">
        {DIRECTIONS.map((dir) => (
          <button
            key={dir}
            type="button"
            id={`orient-${dir}`}
            className="orient-btn"
            title={`Snap to ${ORIENTATION_PRESETS[dir].label} view`}
            onClick={() => snapOrientation(dir)}
          >
            {dir}
          </button>
        ))}
      </div>
      <button
        type="button"
        id="orient-reset"
        className="orient-reset-btn"
        title="Reset View (R)"
        onClick={resetView}
      >
        <RotateCcw size={13} />
        <span>Reset</span>
      </button>
    </aside>
  );
}
