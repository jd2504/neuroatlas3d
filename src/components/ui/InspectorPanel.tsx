import { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Droplets,
  EyeOff,
  Focus,
  GitBranch,
  GraduationCap,
  Stethoscope,
  X,
} from 'lucide-react';
import {
  ATLAS_STRUCTURES,
  LAYER_LABELS,
  STRUCTURE_BY_ID,
  SYSTEM_LABELS,
} from '../../data/atlasCatalog';
import { useAtlasStore } from '../../store/useAtlasStore';
import type { PrimaryLayerId } from '../../types/anatomy';

export function InspectorPanel() {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [browseLayer, setBrowseLayer] = useState<PrimaryLayerId>('cortical');

  const selectedId = useAtlasStore((s) => s.selectedId);
  const isolatedId = useAtlasStore((s) => s.isolatedId);
  const selectStructure = useAtlasStore((s) => s.selectStructure);
  const focusStructure = useAtlasStore((s) => s.focusStructure);
  const isolateStructure = useAtlasStore((s) => s.isolateStructure);
  const clearIsolation = useAtlasStore((s) => s.clearIsolation);
  const hideStructure = useAtlasStore((s) => s.hideStructure);
  const searchRevealStructure = useAtlasStore((s) => s.searchRevealStructure);
  const openStudy = useAtlasStore((s) => s.openStudy);

  const structure = selectedId ? STRUCTURE_BY_ID[selectedId] : null;
  const browseList = ATLAS_STRUCTURES.filter((s) => s.layer === browseLayer);

  return (
    <aside
      id="inspector-panel"
      className={`inspector-panel ${structure ? 'inspector-panel--has-selection' : ''} ${
        mobileExpanded ? 'inspector-panel--expanded' : ''
      }`}
      aria-label="Anatomical Structure Inspector"
    >
      {structure ? (
        <div className="inspector-content">
          <div className="inspector-header">
            <div className="inspector-title-group">
              <div className="inspector-breadcrumb">
                <span
                  className="color-dot"
                  style={{ backgroundColor: structure.atlasColor }}
                />
                <span>{LAYER_LABELS[structure.layer]}</span>
                <span>/</span>
                <span>{SYSTEM_LABELS[structure.system]}</span>
                <code className="ontology-tag">{structure.ontologyId}</code>
              </div>
              <h2 className="inspector-title">{structure.name}</h2>
              {structure.synonyms.length > 0 && (
                <p className="inspector-synonyms">{structure.synonyms.join(' · ')}</p>
              )}
            </div>

            <div className="inspector-header-btns">
              <button
                type="button"
                className="icon-clear-btn show-mobile-only"
                aria-label={mobileExpanded ? 'Collapse sheet' : 'Expand sheet'}
                onClick={() => setMobileExpanded((v) => !v)}
              >
                {mobileExpanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
              </button>
              <button
                type="button"
                id="inspector-close-btn"
                className="icon-clear-btn"
                aria-label="Close inspector"
                onClick={() => {
                  selectStructure(null);
                  setMobileExpanded(false);
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="inspector-actions">
            <button
              type="button"
              id="inspector-focus-btn"
              className="inspector-action-btn"
              onClick={() => focusStructure(structure.id)}
            >
              <Crosshair size={14} /> Focus
            </button>
            <button
              type="button"
              id="inspector-isolate-btn"
              className={`inspector-action-btn ${
                isolatedId === structure.id ? 'inspector-action-btn--active' : ''
              }`}
              onClick={() =>
                isolatedId === structure.id
                  ? clearIsolation()
                  : isolateStructure(structure.id)
              }
            >
              <Focus size={14} /> {isolatedId === structure.id ? 'Un-isolate' : 'Isolate'}
            </button>
            <button
              type="button"
              id="inspector-hide-btn"
              className="inspector-action-btn"
              onClick={() => hideStructure(structure.id)}
            >
              <EyeOff size={14} /> Hide
            </button>
            <button
              type="button"
              id="inspector-study-btn"
              className="inspector-action-btn inspector-action-btn--accent"
              onClick={() => openStudy(structure.id, 'flashcards')}
            >
              <GraduationCap size={14} /> Card
            </button>
          </div>

          <div className="inspector-scroll">
            <p className="inspector-summary">{structure.summary}</p>

            <div className="clinical-section">
              <h3>
                <Activity size={14} /> Primary Function
              </h3>
              <p>{structure.function}</p>
            </div>

            <div className="clinical-section">
              <h3>
                <Droplets size={14} /> Blood Supply
              </h3>
              <p>{structure.bloodSupply}</p>
            </div>

            <div className="clinical-section">
              <h3>
                <GitBranch size={14} /> Key Pathways & Connections
              </h3>
              <p>{structure.pathways}</p>
            </div>

            <div className="clinical-section clinical-section--highlight">
              <h3>
                <Stethoscope size={14} /> High-Yield Clinical Correlates
              </h3>
              <p>{structure.clinicalCorrelates}</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="inspector-browser">
          <div className="browser-header">
            <h2 className="browser-title">Anatomical Index</h2>
            <p className="browser-subtitle">
              Tap any structure on the 3D brain—or pick one below to auto-reveal and focus.
            </p>
          </div>

          <div className="browser-tabs" role="tablist">
            {(['cortical', 'midbrain', 'deep'] as PrimaryLayerId[]).map((layerId) => (
              <button
                key={layerId}
                type="button"
                role="tab"
                aria-selected={browseLayer === layerId}
                className={`browser-tab ${browseLayer === layerId ? 'browser-tab--active' : ''}`}
                onClick={() => setBrowseLayer(layerId)}
              >
                {LAYER_LABELS[layerId]}
              </button>
            ))}
          </div>

          <div className="browser-list">
            {browseList.map((item) => (
              <button
                key={item.id}
                type="button"
                className="browser-item"
                onClick={() => searchRevealStructure(item.id)}
              >
                <span
                  className="color-dot"
                  style={{ backgroundColor: item.atlasColor }}
                />
                <span className="browser-item-text">
                  <span className="browser-item-name">{item.name}</span>
                  <span className="browser-item-sys">{SYSTEM_LABELS[item.system]}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="shortcut-footer">
            <span>
              <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> Cycle layers
            </span>
            <span>
              <kbd>T</kbd> Tissue
            </span>
            <span>
              <kbd>R</kbd> Reset
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}
