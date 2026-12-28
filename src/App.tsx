import { Suspense, lazy, useEffect, useRef } from 'react';
import { LAYER_LABELS, STRUCTURE_BY_ID } from './data/atlasCatalog';
import { hasSeenTutorial, markTutorialSeen } from './lib/localPreferences';
import { isQuestionOpen } from './lib/studyLogic';
import { useAtlasStore } from './store/useAtlasStore';
import { BrainViewport } from './components/viewport/BrainViewport';
import { OrientationGizmo } from './components/viewport/OrientationGizmo';
import { TopBar } from './components/ui/TopBar';
import { LayerControlBar } from './components/ui/LayerControlBar';
import { InspectorPanel } from './components/ui/InspectorPanel';

const loadStudyOverlay = () =>
  import('./components/ui/StudyOverlay').then((m) => ({ default: m.StudyOverlay }));
const loadProGateModal = () =>
  import('./components/ui/ProGateModal').then((m) => ({ default: m.ProGateModal }));
const loadFirstRunTutorialModal = () =>
  import('./components/ui/FirstRunTutorialModal').then((m) => ({
    default: m.FirstRunTutorialModal,
  }));
const loadBackupRestoreModal = () =>
  import('./components/ui/BackupRestoreModal').then((m) => ({
    default: m.BackupRestoreModal,
  }));

const StudyOverlay = lazy(loadStudyOverlay);
const ProGateModal = lazy(loadProGateModal);
const FirstRunTutorialModal = lazy(loadFirstRunTutorialModal);
const BackupRestoreModal = lazy(loadBackupRestoreModal);

export function App() {
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const hoveredId = useAtlasStore((s) => s.hoveredId);
  const loadingPacks = useAtlasStore((s) => s.loadingPacks);
  const studyOpen = useAtlasStore((s) => s.studyOpen);
  const proGateFeature = useAtlasStore((s) => s.proGateFeature);
  const tutorialOpen = useAtlasStore((s) => s.tutorialOpen);
  const backupOpen = useAtlasStore((s) => s.backupOpen);
  const hideNames = useAtlasStore(isQuestionOpen);
  const hydrateFsrs = useAtlasStore((s) => s.hydrateFsrs);
  const hydrateUserData = useAtlasStore((s) => s.hydrateUserData);
  const hydrateBilling = useAtlasStore((s) => s.hydrateBilling);
  const cycleLayer = useAtlasStore((s) => s.cycleLayer);
  const toggleShadingMode = useAtlasStore((s) => s.toggleShadingMode);
  const resetView = useAtlasStore((s) => s.resetView);
  const selectStructure = useAtlasStore((s) => s.selectStructure);
  const closeProGate = useAtlasStore((s) => s.closeProGate);
  const openTutorial = useAtlasStore((s) => s.openTutorial);
  const closeTutorial = useAtlasStore((s) => s.closeTutorial);
  const closeBackupModal = useAtlasStore((s) => s.closeBackupModal);

  useEffect(() => {
    void hydrateBilling();
    void hydrateFsrs();
    void hydrateUserData();
    if (!hasSeenTutorial()) {
      openTutorial();
    }
  }, [hydrateBilling, hydrateFsrs, hydrateUserData, openTutorial]);

  // Low-priority idle prefetch so lazy UI chunks are cached by the PWA SW for offline use
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const prefetchLazyPanels = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void loadStudyOverlay().catch(() => {});
      void loadProGateModal().catch(() => {});
      void loadFirstRunTutorialModal().catch(() => {});
      void loadBackupRestoreModal().catch(() => {});
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const idleWindow: {
      requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    } = window;

    if (typeof idleWindow.requestIdleCallback === 'function') {
      const idleId = idleWindow.requestIdleCallback(prefetchLazyPanels, { timeout: 2500 });
      return () => {
        if (typeof idleWindow.cancelIdleCallback === 'function') {
          idleWindow.cancelIdleCallback(idleId);
        }
      };
    }

    const timerId = window.setTimeout(prefetchLazyPanels, 1500);
    return () => {
      window.clearTimeout(timerId);
    };
  }, []);

  // Desktop keyboard shortcuts with strict modal Escape & shortcut suppression precedence
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (tutorialOpen) {
          markTutorialSeen('dismissed');
          closeTutorial();
          return;
        }
        if (backupOpen) {
          closeBackupModal();
          return;
        }
        if (proGateFeature !== null) {
          closeProGate();
          return;
        }
        selectStructure(null);
        return;
      }

      const anyModalOpen = tutorialOpen || backupOpen || proGateFeature !== null;
      if (isTyping || anyModalOpen) return;

      if (e.key === '?') {
        e.preventDefault();
        openTutorial();
      } else if (e.key === '/') {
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
  }, [
    tutorialOpen,
    backupOpen,
    proGateFeature,
    cycleLayer,
    toggleShadingMode,
    resetView,
    selectStructure,
    closeProGate,
    openTutorial,
    closeTutorial,
    closeBackupModal,
  ]);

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

        {studyOpen ? (
          <Suspense
            fallback={
              <section
                className="study-panel"
                aria-label="Loading Study Suite"
                aria-busy="true"
              />
            }
          >
            <StudyOverlay />
          </Suspense>
        ) : (
          <InspectorPanel />
        )}
      </main>

      {proGateFeature !== null && (
        <Suspense fallback={null}>
          <ProGateModal />
        </Suspense>
      )}

      {tutorialOpen && (
        <Suspense fallback={null}>
          <FirstRunTutorialModal />
        </Suspense>
      )}

      {backupOpen && (
        <Suspense fallback={null}>
          <BackupRestoreModal />
        </Suspense>
      )}
    </div>
  );
}

export default App;
