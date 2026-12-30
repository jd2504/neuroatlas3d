import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  Database,
  GraduationCap,
  Layers,
  Scissors,
  Search,
  X,
} from 'lucide-react';
import { markTutorialSeen } from '../../lib/localPreferences';
import { useAtlasStore } from '../../store/useAtlasStore';

interface TutorialStep {
  title: string;
  subtitle: string;
  body: string;
  tip: string;
  icon: 'compass' | 'layers' | 'search' | 'slice' | 'study' | 'backup';
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: 'Rotate, Zoom & Orient in 3D',
    subtitle: 'Step 1 of 6 · 179 Structures in 3D',
    body: 'Drag with one finger or left-mouse to orbit the brain, and pinch or scroll to zoom. Each structure says where its shape comes from: a published atlas, an outline on the MNI152 average brain, or a simplified Schematic. Vessels, most tracts, and most cranial nerves are still schematic. Tap A / P / S / I / L / R on the orientation cube for instant standard planes.',
    tip: 'Press R anytime to reset camera and layer visibility.',
    icon: 'compass',
  },
  {
    title: 'Peel Brain Layers & X-Ray Ghosting',
    subtitle: 'Step 2 of 6 · Cortical → Midbrain → Deep',
    body: 'Tap Cortical, Midbrain, or Deep in the bottom dock to cycle each layer through Solid → Ghost → Hidden. Ghosting turns outer cortex into a translucent Fresnel shell while letting clicks pass straight through to inner structures.',
    tip: 'Use keyboard keys 1, 2, 3 to cycle layers, and adjust Ghost Translucency inside Systems.',
    icon: 'layers',
  },
  {
    title: 'Tap Any Gyrus & Search Clinical Syndromes',
    subtitle: 'Step 3 of 6 · Ranked Clinical Lookup',
    body: 'Tap any gyrus, nucleus, tract, or cranial nerve (CN I–XII) to inspect primary function, blood supply, pathways, and lesion correlates. Use the search bar to look up structures or clinical syndromes like Broca, Weber, or Wallenberg—NeuroAtlas automatically ghosts blocking layers and frames the target.',
    tip: 'Press / to jump straight to search, and click Restore view to return afterward.',
    icon: 'search',
  },
  {
    title: 'Slice in 3D & Trace Neural Pathways',
    subtitle: 'Step 4 of 6 · Cross-Sections & Views',
    body: 'Open Slice to sweep axial, coronal, or sagittal clipping planes with MNI152 millimeter coordinates and a list of every structure the plane cuts. Open Views to jump to curated clinical setups or save your own custom 3D camera angles.',
    tip: 'Toggle Atlas, Realistic Tissue, or Okabe-Ito Color-Safe shading with T.',
    icon: 'slice',
  },
  {
    title: 'Master Recall with On-Device FSRS Flashcards',
    subtitle: 'Step 5 of 6 · Active 3D Study Suite',
    body: 'Launch Study to drill Pin & Identify, Find on 3D Model, Clinical Vignettes, and 3D Flashcards. Every review updates an on-device FSRS spaced-repetition schedule with per-layer mastery progress bars.',
    tip: 'Enable Tissue Exam Mode inside Study to remove color hints before practical exams.',
    icon: 'study',
  },
  {
    title: 'Offline-First Privacy & JSON Backup',
    subtitle: 'Step 6 of 6 · Portable Local Data',
    body: 'Once the app has finished loading online for the first time, it also works offline. Your review history, bookmarks, study notes, and saved 3D camera views live locally on your device—no account required. Use Backup in the top bar to export or restore a checksum-verified JSON snapshot whenever you switch devices.',
    tip: 'Press ? or tap Guide in the top bar anytime to replay this tour.',
    icon: 'backup',
  },
];

function StepIcon({ kind }: { kind: TutorialStep['icon'] }) {
  switch (kind) {
    case 'compass':
      return <Compass size={18} />;
    case 'layers':
      return <Layers size={18} />;
    case 'search':
      return <Search size={18} />;
    case 'slice':
      return <Scissors size={18} />;
    case 'study':
      return <GraduationCap size={18} />;
    case 'backup':
      return <Database size={18} />;
  }
}

export function FirstRunTutorialModal() {
  const tutorialOpen = useAtlasStore((s) => s.tutorialOpen);
  const closeTutorial = useAtlasStore((s) => s.closeTutorial);

  const [stepIdx, setStepIdx] = useState(0);
  const primaryBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!tutorialOpen) return;
    // Move keyboard focus inside the dialog when opened
    const raf = requestAnimationFrame(() => primaryBtnRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [tutorialOpen]);

  useEffect(() => {
    if (!tutorialOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setStepIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tutorialOpen]);

  if (!tutorialOpen) return null;

  const step = TUTORIAL_STEPS[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TUTORIAL_STEPS.length - 1;

  const handleDismiss = () => {
    markTutorialSeen('dismissed');
    closeTutorial();
  };

  const handleComplete = () => {
    markTutorialSeen('completed');
    closeTutorial();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleDismiss();
      }}
    >
      <div className="tutorial-modal">
        <div className="pro-gate-header">
          <span className="tutorial-step-icon" aria-hidden="true">
            <StepIcon kind={step.icon} />
          </span>
          <div className="pro-gate-heading">
            <span className="tutorial-eyebrow">{step.subtitle}</span>
            <h2 id="tutorial-modal-title">{step.title}</h2>
          </div>
          <button
            type="button"
            id="tutorial-close-btn"
            className="icon-clear-btn"
            aria-label="Skip tutorial"
            onClick={handleDismiss}
          >
            <X size={16} />
          </button>
        </div>

        <div className="tutorial-progress-dots" role="tablist" aria-label="Tutorial steps">
          {TUTORIAL_STEPS.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              role="tab"
              aria-selected={idx === stepIdx}
              aria-label={`Step ${idx + 1}: ${s.title}`}
              className={`tutorial-dot ${idx === stepIdx ? 'tutorial-dot--active' : idx < stepIdx ? 'tutorial-dot--done' : ''}`}
              onClick={() => setStepIdx(idx)}
            />
          ))}
        </div>

        <div className="pro-gate-body">
          <p className="tutorial-body-copy">{step.body}</p>
          <div className="tutorial-tip-box">
            <BookOpen size={14} />
            <span>{step.tip}</span>
          </div>
        </div>

        <div className="tutorial-actions">
          <button
            type="button"
            id="tutorial-skip-btn"
            className="secondary-btn"
            onClick={handleDismiss}
          >
            Skip Tour
          </button>

          <div className="tutorial-nav-group">
            {!isFirst && (
              <button
                type="button"
                id="tutorial-prev-btn"
                className="secondary-btn"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={14} /> Back
              </button>
            )}
            <button
              ref={primaryBtnRef}
              type="button"
              id={isLast ? 'tutorial-finish-btn' : 'tutorial-next-btn'}
              className="primary-btn"
              onClick={() => {
                if (isLast) {
                  handleComplete();
                } else {
                  setStepIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1));
                }
              }}
            >
              {isLast ? (
                'Start Exploring'
              ) : (
                <>
                  Next <ChevronRight size={14} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
