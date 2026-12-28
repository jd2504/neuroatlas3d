import { useEffect, useRef } from 'react';
import { LAYER_LABELS, STRUCTURE_BY_ID } from './data/atlasCatalog';
import { isQuestionOpen } from './lib/studyLogic';
import { useAtlasStore } from './store/useAtlasStore';
import { BrainViewport } from './components/viewport/BrainViewport';
import { OrientationGizmo } from './components/viewport/OrientationGizmo';
import { TopBar } from './components/ui/TopBar';
import { LayerControlBar } from './components/ui/LayerControlBar';
import { InspectorPanel } from './components/ui/InspectorPanel';
import { StudyOverlay } from './components/ui/StudyOverlay';
import { ProGateModal } from './components/ui/ProGateModal';

export function App() {
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const hoveredId = useAtlasStore((s) => s.hoveredId);
  const loadingPacks = useAtlasStore((s) => s.loadingPacks);
  const studyOpen = useAtlasStore((s) => s.studyOpen);
  const hideNames = useAtlasStore(isQuestionOpen);
  const hydrateFsrs = useAtlasStore((s) => s.hydrateFsrs);
  const hydrateUserData = useAtlasStore((s) => s.hydrateUserData);
  const cycleLayer = useAtlasStore((s) => s.cycleLayer);
  const toggleShadingMode = useAtlasStore((s) => s.toggleShadingMode);
  const resetView = useAtlasStore((s) => s.resetView);
  const selectStructure = useAtlasStore((s) => s.selectStructure);
  const closeProGate = useAtlasStore((s) => s.closeProGate);

  useEffect(() => {
    void hydrateFsrs();
    void hydrateUserData();
  }, [hydrateFsrs, hydrateUserData]);

  // Desktop keyboard shortcuts (ignored when typing in inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        selectStructure(null);
        closeProGate();
        return;
      }
      if (isTyping) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '1') {
        cycleLayer('cortical');
      } else if (e.key === '2') {
        cycleLayer('midbrain');
      } else if (e.key === '3') {
        cycleLayer('deep');
      } else if (e.key === 't' || e.key === 'T') {
        toggleShadingMode();
      } else if (e.key === 'r' || e.key === 'R') {
        resetView();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cycleLayer, toggleShadingMode, resetView, selectStructure, closeProGate]);

  const hoveredStructure = hoveredId ? STRUCTURE_BY_ID[hoveredId] : null;
  const activeLoading = Object.entries(loadingPacks)
    .filter(([, isLoading]) => isLoading)
    .map(([id]) => id);

  return (
    <div className="app-shell">
      <TopBar searchInputRef={searchInputRef} />

      <main className="workspace-body">
        <section className="viewport-stage" aria-label="3D Neuroanatomy Workspace">
          <BrainViewport />

          {activeLoading.length > 0 && (
            <div className="pack-loading-hud" role="status" aria-live="polite">
              Loading 3D pack: <code>{activeLoading.join(', ')}</code>…
            </div>
          )}

          {hoveredStructure && !hideNames && (
            <div className="hover-hud" role="status" aria-live="polite">
              <span
                className="color-dot"
                style={{ backgroundColor: hoveredStructure.atlasColor }}
              />
              <span>{hoveredStructure.name}</span>
              <span className="hover-hud-layer">· {LAYER_LABELS[hoveredStructure.layer]}</span>
            </div>
          )}

          <OrientationGizmo />
          <LayerControlBar />
        </section>

        {studyOpen ? <StudyOverlay /> : <InspectorPanel />}
      </main>

      <ProGateModal />
    </div>
  );
}

export default App;
