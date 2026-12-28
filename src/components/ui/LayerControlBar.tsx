import { useState } from 'react';
import {
  Eye,
  EyeOff,
  FlipHorizontal2,
  Ghost,
  Layers,
  Lock,
  Scissors,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { LAYER_LABELS, SYSTEM_LABELS } from '../../data/atlasCatalog';
import { triggerLightImpact } from '../../lib/haptics';
import { useAtlasStore } from '../../store/useAtlasStore';
import type {
  AnatomicalSystemId,
  LayerVisibilityMode,
  PrimaryLayerId,
  SliceAxis,
} from '../../types/anatomy';

const PRIMARY_LAYERS: PrimaryLayerId[] = ['cortical', 'midbrain', 'deep'];

const OVERLAY_SYSTEMS: { id: AnatomicalSystemId; note: string }[] = [
  { id: 'vasculature', note: '16 Circle of Willis & Sinuses' },
  { id: 'white_matter', note: '16 Callosum, CST & Tracts' },
  { id: 'ventricles', note: 'Lateral, 3rd & 4th Ventricles' },
  { id: 'limbic', note: 'Hippocampus, Amygdala, Fornix' },
  { id: 'basal_ganglia', note: 'Caudate, Putamen, Pallidum, STN' },
  { id: 'diencephalon', note: 'Thalamus, Hypothalamus, Pituitary' },
  { id: 'cranial_nerves', note: 'All 12 Cranial Nerves (CN I–XII)' },
  { id: 'brainstem_cerebellum', note: 'Midbrain, Pons, Medulla, Cerebellum' },
];

const SLICE_AXES: { id: SliceAxis; label: string }[] = [
  { id: 'none', label: 'Off' },
  { id: 'axial', label: 'Axial' },
  { id: 'coronal', label: 'Coronal' },
  { id: 'sagittal', label: 'Sagittal' },
];

function ModeIcon({ mode }: { mode: LayerVisibilityMode }) {
  if (mode === 'solid') return <Eye size={14} />;
  if (mode === 'ghost') return <Ghost size={14} />;
  return <EyeOff size={14} />;
}

export function LayerControlBar() {
  const [openPopover, setOpenPopover] = useState<'none' | 'systems' | 'slice'>('none');

  const layers = useAtlasStore((s) => s.layers);
  const systems = useAtlasStore((s) => s.systems);
  const hemispheres = useAtlasStore((s) => s.hemispheres);
  const loadedPacks = useAtlasStore((s) => s.loadedPacks);
  const tier = useAtlasStore((s) => s.tier);
  const cycleLayer = useAtlasStore((s) => s.cycleLayer);
  const toggleSystem = useAtlasStore((s) => s.toggleSystem);
  const toggleHemisphere = useAtlasStore((s) => s.toggleHemisphere);

  const sliceAxis = useAtlasStore((s) => s.sliceAxis);
  const sliceOffset = useAtlasStore((s) => s.sliceOffset);
  const sliceFlip = useAtlasStore((s) => s.sliceFlip);
  const setSliceAxis = useAtlasStore((s) => s.setSliceAxis);
  const setSliceOffset = useAtlasStore((s) => s.setSliceOffset);
  const toggleSliceFlip = useAtlasStore((s) => s.toggleSliceFlip);
  const requireFeature = useAtlasStore((s) => s.requireFeature);

  const togglePopover = (target: 'systems' | 'slice') => {
    if (target === 'systems' && !requireFeature('systems_overlays')) return;
    if (target === 'slice' && !requireFeature('slicing_planes')) return;
    setOpenPopover((curr) => (curr === target ? 'none' : target));
  };

  return (
    <div className="floating-dock-wrap">
      {openPopover === 'systems' && (
        <section className="dock-popover" id="systems-drawer" aria-label="Systems and Hemispheres">
          <div className="popover-header">
            <span className="popover-title">
              <SlidersHorizontal size={14} /> Systems & Hemispheres
            </span>
            <button
              type="button"
              className="icon-clear-btn"
              onClick={() => setOpenPopover('none')}
              aria-label="Close systems drawer"
            >
              <X size={14} />
            </button>
          </div>

          <div className="hemi-row">
            <span className="hemi-label">Hemispheres</span>
            <div className="hemi-buttons">
              <button
                type="button"
                id="toggle-hemi-left"
                className={`chip-btn ${hemispheres.left ? 'chip-btn--on' : ''}`}
                onClick={() => toggleHemisphere('left')}
              >
                Left {hemispheres.left ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                id="toggle-hemi-right"
                className={`chip-btn ${hemispheres.right ? 'chip-btn--on' : ''}`}
                onClick={() => toggleHemisphere('right')}
              >
                Right {hemispheres.right ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <div className="systems-grid">
            {OVERLAY_SYSTEMS.map((sys) => {
              const active = systems[sys.id];
              return (
                <button
                  key={sys.id}
                  type="button"
                  id={`sys-toggle-${sys.id}`}
                  className={`system-toggle-row ${active ? 'system-toggle-row--on' : ''}`}
                  onClick={() => toggleSystem(sys.id)}
                >
                  <span className="system-toggle-name">{SYSTEM_LABELS[sys.id]}</span>
                  <span className="system-toggle-note">{sys.note}</span>
                </button>
              );
            })}
          </div>

          <div className="pack-telemetry">
            Loaded packs:{' '}
            <code>
              {Object.keys(loadedPacks)
                .filter((k) => loadedPacks[k as keyof typeof loadedPacks])
                .join(', ') || 'loading…'}
            </code>
          </div>
        </section>
      )}

      {openPopover === 'slice' && (
        <section className="dock-popover" id="slicing-drawer" aria-label="3D Slicing Plane">
          <div className="popover-header">
            <span className="popover-title">
              <Scissors size={14} /> Single-Plane 3D Slicing
            </span>
            <button
              type="button"
              className="icon-clear-btn"
              onClick={() => setOpenPopover('none')}
              aria-label="Close slicing drawer"
            >
              <X size={14} />
            </button>
          </div>

          <div className="slice-axis-row">
            {SLICE_AXES.map((axis) => (
              <button
                key={axis.id}
                type="button"
                id={`slice-axis-${axis.id}`}
                className={`chip-btn ${sliceAxis === axis.id ? 'chip-btn--on' : ''}`}
                onClick={() => setSliceAxis(axis.id)}
              >
                {axis.label}
              </button>
            ))}
          </div>

          {sliceAxis !== 'none' && (
            <div className="slice-slider-block">
              <div className="slice-slider-meta">
                <span>
                  Offset ({sliceAxis}): <code>{(sliceOffset * 100).toFixed(0)} mm</code>
                </span>
                <button
                  type="button"
                  id="slice-flip-btn"
                  className={`chip-btn ${sliceFlip ? 'chip-btn--on' : ''}`}
                  onClick={toggleSliceFlip}
                >
                  <FlipHorizontal2 size={13} /> Flip Side
                </button>
              </div>
              <input
                id="slice-offset-slider"
                type="range"
                min={-0.72}
                max={0.72}
                step={0.01}
                value={sliceOffset}
                onChange={(e) => setSliceOffset(parseFloat(e.target.value))}
              />
            </div>
          )}
        </section>
      )}

      <nav className="layer-quick-bar" aria-label="Primary Brain Layers">
        <span className="dock-leading-icon" aria-hidden="true">
          <Layers size={15} />
        </span>

        {PRIMARY_LAYERS.map((layerId, idx) => {
          const mode = layers[layerId];
          const locked = tier === 'free' && layerId !== 'cortical';
          return (
            <button
              key={layerId}
              type="button"
              id={`layer-btn-${layerId}`}
              className={`layer-pill layer-pill--${mode}`}
              onClick={() => {
                void triggerLightImpact();
                cycleLayer(layerId);
              }}
              title={`${LAYER_LABELS[layerId]} layer: ${mode} (press ${idx + 1} to cycle Solid → Ghost → Hidden)`}
            >
              {locked ? <Lock size={13} /> : <ModeIcon mode={mode} />}
              <span className="layer-pill-label">{LAYER_LABELS[layerId]}</span>
              <span className="layer-pill-state">{locked ? 'Pro' : mode}</span>
            </button>
          );
        })}

        <div className="dock-divider" />

        <button
          type="button"
          id="open-systems-btn"
          className={`dock-tool-btn ${openPopover === 'systems' ? 'dock-tool-btn--active' : ''}`}
          onClick={() => togglePopover('systems')}
          title="Systems Overlays & Left/Right Hemispheres"
        >
          {tier === 'free' ? <Lock size={13} /> : <SlidersHorizontal size={14} />}
          <span className="hide-xs">Systems</span>
        </button>

        <button
          type="button"
          id="open-slice-btn"
          className={`dock-tool-btn ${
            openPopover === 'slice' || sliceAxis !== 'none' ? 'dock-tool-btn--active' : ''
          }`}
          onClick={() => togglePopover('slice')}
          title="3D Axial, Coronal, or Sagittal Slicing Plane"
        >
          {tier === 'free' ? <Lock size={13} /> : <Scissors size={14} />}
          <span className="hide-xs">{sliceAxis === 'none' ? 'Slice' : sliceAxis}</span>
        </button>
      </nav>
    </div>
  );
}
