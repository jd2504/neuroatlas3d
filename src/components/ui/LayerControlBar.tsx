import { useMemo, useState } from 'react';
import {
  Bookmark,
  Camera,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Ghost,
  Layers,
  Lock,
  Plus,
  Scissors,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { ATLAS_STRUCTURES, LAYER_LABELS, SYSTEM_LABELS } from '../../data/atlasCatalog';
import { CURATED_VIEWS } from '../../data/curatedViews';
import { isSchematic } from '../../data/geometrySource';
import { triggerLightImpact } from '../../lib/haptics';
import { isQuestionOpen } from '../../lib/studyLogic';
import { findStructuresNearSlice, formatMniSliceCoordinate } from '../../lib/sliceUtils';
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
  { id: 'thalamic_nuclei', note: '12 per side (THOMAS atlas)' },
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
  const [openPopover, setOpenPopover] = useState<'none' | 'systems' | 'slice' | 'views'>('none');
  const [newViewName, setNewViewName] = useState('');

  const layers = useAtlasStore((s) => s.layers);
  const systems = useAtlasStore((s) => s.systems);
  const hemispheres = useAtlasStore((s) => s.hemispheres);
  const ghostOpacity = useAtlasStore((s) => s.ghostOpacity);
  const loadedPacks = useAtlasStore((s) => s.loadedPacks);
  const tier = useAtlasStore((s) => s.tier);
  const cycleLayer = useAtlasStore((s) => s.cycleLayer);
  const setGhostOpacity = useAtlasStore((s) => s.setGhostOpacity);
  const toggleSystem = useAtlasStore((s) => s.toggleSystem);
  const toggleHemisphere = useAtlasStore((s) => s.toggleHemisphere);

  const hideNames = useAtlasStore(isQuestionOpen);
  const sliceAxis = useAtlasStore((s) => s.sliceAxis);
  const sliceOffset = useAtlasStore((s) => s.sliceOffset);
  const sliceFlip = useAtlasStore((s) => s.sliceFlip);
  const setSliceAxis = useAtlasStore((s) => s.setSliceAxis);
  const setSliceOffset = useAtlasStore((s) => s.setSliceOffset);
  const toggleSliceFlip = useAtlasStore((s) => s.toggleSliceFlip);
  const searchRevealStructure = useAtlasStore((s) => s.searchRevealStructure);

  const savedViews = useAtlasStore((s) => s.savedViews);
  const saveCurrentView = useAtlasStore((s) => s.saveCurrentView);
  const applySavedView = useAtlasStore((s) => s.applySavedView);
  const removeSavedView = useAtlasStore((s) => s.removeSavedView);
  const requireFeature = useAtlasStore((s) => s.requireFeature);

  const intersectedStructures = useMemo(() => {
    if (sliceAxis === 'none') return [];
    const active = ATLAS_STRUCTURES.filter(
      (s) => layers[s.layer] !== 'hidden' && systems[s.system],
    );
    return findStructuresNearSlice(sliceAxis, sliceOffset, active);
  }, [sliceAxis, sliceOffset, layers, systems]);

  const togglePopover = (target: 'systems' | 'slice' | 'views') => {
    if (target === 'systems' && !requireFeature('systems_overlays')) return;
    if (target === 'slice' && !requireFeature('slicing_planes')) return;
    setOpenPopover((curr) => (curr === target ? 'none' : target));
  };

  const handleSaveView = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newViewName.trim()) return;
    await saveCurrentView(newViewName);
    setNewViewName('');
  };

  return (
    <div className="floating-dock-wrap">
      {openPopover === 'systems' && (
        <section className="dock-popover" id="systems-drawer" aria-label="Systems and Hemispheres">
          <div className="popover-header">
            <span className="popover-title">
              <SlidersHorizontal size={14} /> Systems, Hemispheres & Ghosting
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

          <div className="opacity-slider-row">
            <span className="hemi-label">
              Ghost Translucency: <code>{Math.round(ghostOpacity * 100)}%</code>
            </span>
            <input
              id="ghost-opacity-slider"
              type="range"
              min={0.08}
              max={0.6}
              step={0.02}
              value={ghostOpacity}
              onChange={(e) => setGhostOpacity(parseFloat(e.target.value))}
            />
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
                  Plane: <code>{formatMniSliceCoordinate(sliceAxis, sliceOffset)}</code>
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
              {intersectedStructures.length > 0 && !hideNames && (
                <div className="slice-intersections">
                  <span className="slice-int-label">Cut by this plane ({intersectedStructures.length}):</span>
                  <div className="slice-int-chips">
                    {intersectedStructures.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className="mini-chip"
                        title={isSchematic(s) ? `${s.name} (Schematic)` : s.name}
                        onClick={() => searchRevealStructure(s.id)}
                      >
                        {s.name}
                        {isSchematic(s) ? ' · Schematic' : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {openPopover === 'views' && (
        <section className="dock-popover" id="views-drawer" aria-label="Curated and Saved 3D Views">
          <div className="popover-header">
            <span className="popover-title">
              <Camera size={14} /> Curated & Saved 3D Views
            </span>
            <button
              type="button"
              className="icon-clear-btn"
              onClick={() => setOpenPopover('none')}
              aria-label="Close views drawer"
            >
              <X size={14} />
            </button>
          </div>

          <form className="save-view-form" onSubmit={(e) => void handleSaveView(e)}>
            <input
              id="save-view-name-input"
              type="text"
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              placeholder="Save current camera, layers & slice…"
            />
            <button
              type="submit"
              id="save-view-submit-btn"
              className="chip-btn chip-btn--on"
              disabled={!newViewName.trim()}
            >
              <Plus size={13} /> Save
            </button>
          </form>

          <div className="views-list">
            {savedViews.map((v) => (
              <div key={v.id} className="view-row">
                <button
                  type="button"
                  className="view-row-main"
                  onClick={() => {
                    applySavedView(v);
                    setOpenPopover('none');
                  }}
                >
                  <Bookmark size={13} className="view-row-icon" />
                  <span>
                    <span className="system-toggle-name">{v.name}</span>
                    <span className="system-toggle-note">{v.description}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-clear-btn"
                  aria-label={`Delete ${v.name}`}
                  onClick={() => void removeSavedView(v.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}

            {CURATED_VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                id={`preset-view-${v.id}`}
                className="system-toggle-row"
                onClick={() => {
                  applySavedView(v);
                  setOpenPopover('none');
                }}
              >
                <span className="system-toggle-name">{v.name}</span>
                <span className="system-toggle-note">{v.description}</span>
              </button>
            ))}
          </div>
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
          title="Systems Overlays, Ghost Opacity & Left/Right Hemispheres"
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

        <button
          type="button"
          id="open-views-btn"
          className={`dock-tool-btn ${openPopover === 'views' ? 'dock-tool-btn--active' : ''}`}
          onClick={() => togglePopover('views')}
          title="Curated Clinical Views & Saved 3D Bookmarks"
        >
          <Camera size={14} />
          <span className="hide-xs">Views</span>
        </button>
      </nav>
    </div>
  );
}
