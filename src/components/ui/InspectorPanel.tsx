import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Droplets,
  EyeOff,
  Focus,
  GitBranch,
  GraduationCap,
  NotebookPen,
  Route,
  Stethoscope,
  X,
} from 'lucide-react';
import {
  ATLAS_STRUCTURES,
  LAYER_LABELS,
  STRUCTURE_BY_ID,
  SYSTEM_LABELS,
} from '../../data/atlasCatalog';
import { GEOMETRY_LABELS, geometryKind, geometryNote, isSchematic } from '../../data/geometrySource';
import { getPathwaysForStructure } from '../../data/pathways';
import { isVenousSinus } from '../../lib/studyLogic';
import { useAtlasStore } from '../../store/useAtlasStore';
import type { AnatomicalSystemId, PrimaryLayerId } from '../../types/anatomy';

type SheetDetent = 'peek' | 'half' | 'full';
type BrowseTab = PrimaryLayerId | 'saved';

export function InspectorPanel() {
  const [detent, setDetent] = useState<SheetDetent>('half');
  const [browseTab, setBrowseTab] = useState<BrowseTab>('cortical');
  const [browseSystem, setBrowseSystem] = useState<AnatomicalSystemId | 'all'>('all');
  const dragStartY = useRef<number | null>(null);

  const selectedId = useAtlasStore((s) => s.selectedId);
  const isolatedId = useAtlasStore((s) => s.isolatedId);
  const structureNotes = useAtlasStore((s) => s.structureNotes);
  const selectStructure = useAtlasStore((s) => s.selectStructure);
  const focusStructure = useAtlasStore((s) => s.focusStructure);
  const isolateStructure = useAtlasStore((s) => s.isolateStructure);
  const clearIsolation = useAtlasStore((s) => s.clearIsolation);
  const hideStructure = useAtlasStore((s) => s.hideStructure);
  const searchRevealStructure = useAtlasStore((s) => s.searchRevealStructure);
  const openStudy = useAtlasStore((s) => s.openStudy);
  const toggleBookmark = useAtlasStore((s) => s.toggleBookmark);
  const updateStructureNote = useAtlasStore((s) => s.updateStructureNote);

  const structure = selectedId ? STRUCTURE_BY_ID[selectedId] : null;
  const noteRecord = structure ? structureNotes[structure.id] : undefined;
  const isBookmarked = noteRecord?.bookmarked ?? false;
  const relatedPathways = useMemo(
    () => (structure ? getPathwaysForStructure(structure.id) : []),
    [structure],
  );

  const tabStructures = useMemo(() => {
    if (browseTab === 'saved') {
      return ATLAS_STRUCTURES.filter((s) => {
        const rec = structureNotes[s.id];
        return Boolean(rec?.bookmarked || rec?.note?.trim());
      });
    }
    return ATLAS_STRUCTURES.filter((s) => s.layer === browseTab);
  }, [browseTab, structureNotes]);

  const availableSystems = useMemo(() => {
    const uniq = new Set<AnatomicalSystemId>();
    for (const s of tabStructures) uniq.add(s.system);
    return [...uniq];
  }, [tabStructures]);

  const browseList = useMemo(() => {
    if (browseSystem === 'all') return tabStructures;
    return tabStructures.filter((s) => s.system === browseSystem);
  }, [tabStructures, browseSystem]);

  const handleGrabPointerDown = (e: React.PointerEvent) => {
    dragStartY.current = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleGrabPointerUp = (e: React.PointerEvent) => {
    if (dragStartY.current === null) return;
    const dy = e.clientY - dragStartY.current;
    dragStartY.current = null;
    if (dy < -36) {
      setDetent((d) => (d === 'peek' ? 'half' : 'full'));
    } else if (dy > 36) {
      setDetent((d) => (d === 'full' ? 'half' : 'peek'));
    }
  };

  const cycleDetent = () => {
    setDetent((d) => (d === 'full' ? 'half' : 'full'));
  };

  return (
    <aside
      id="inspector-panel"
      className={`inspector-panel ${structure ? 'inspector-panel--has-selection' : ''} inspector-panel--detent-${detent}`}
      aria-label="Anatomical Structure Inspector"
    >
      {structure ? (
        <div className="inspector-content">
          <div
            className="sheet-grab-bar show-mobile-only"
            onPointerDown={handleGrabPointerDown}
            onPointerUp={handleGrabPointerUp}
            onClick={cycleDetent}
            role="button"
            tabIndex={0}
            aria-label="Drag or tap to resize inspector sheet"
          >
            <span className="sheet-grab-pill" />
          </div>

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
                <span className="schematic-tag">{GEOMETRY_LABELS[geometryKind(structure)]}</span>
              </div>
              <h2 className="inspector-title">{structure.name}</h2>
              {structure.synonyms.length > 0 && (
                <p className="inspector-synonyms">{structure.synonyms.join(' · ')}</p>
              )}
            </div>

            <div className="inspector-header-btns">
              <button
                type="button"
                id="inspector-bookmark-btn"
                className={`icon-clear-btn ${isBookmarked ? 'icon-clear-btn--bookmarked' : ''}`}
                aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark structure'}
                title={isBookmarked ? 'Bookmarked' : 'Bookmark for Saved tab'}
                onClick={() => void toggleBookmark(structure.id)}
              >
                <Bookmark size={15} fill={isBookmarked ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                className="icon-clear-btn show-mobile-only"
                aria-label={detent === 'full' ? 'Collapse sheet' : 'Expand sheet'}
                onClick={cycleDetent}
              >
                {detent === 'full' ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
              </button>
              <button
                type="button"
                id="inspector-close-btn"
                className="icon-clear-btn"
                aria-label="Close inspector"
                onClick={() => {
                  selectStructure(null);
                  setDetent('half');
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
            <p className="schematic-note">{geometryNote(structure)}</p>

            <div className="clinical-section">
              <h3>
                <Activity size={14} /> Primary Function
              </h3>
              <p>{structure.function}</p>
            </div>

            <div className="clinical-section">
              <h3>
                <Droplets size={14} />{' '}
                {isVenousSinus(structure) ? 'Venous Outflow / Drainage' : 'Blood Supply'}
              </h3>
              <p>{structure.bloodSupply}</p>
            </div>

            <div className="clinical-section">
              <h3>
                <GitBranch size={14} /> Key Pathways & Connections
              </h3>
              <p>{structure.pathways}</p>
            </div>

            {relatedPathways.length > 0 && (
              <div className="clinical-section">
                <h3>
                  <Route size={14} /> Interactive Neural Circuits
                </h3>
                <div className="pathway-list">
                  {relatedPathways.map((circuit) => (
                    <div key={circuit.id} className="pathway-card">
                      <div className="pathway-name">{circuit.name}</div>
                      <div className="pathway-nodes">
                        {circuit.nodes.map((nodeId, idx) => {
                          const node = STRUCTURE_BY_ID[nodeId];
                          if (!node) return null;
                          const isCurrent = nodeId === structure.id;
                          return (
                            <span key={nodeId} className="pathway-step">
                              <button
                                type="button"
                                className={`mini-chip ${isCurrent ? 'mini-chip--on' : ''}`}
                                onClick={() => searchRevealStructure(nodeId)}
                              >
                                {node.name.replace(/ \(Left\)| \(Right\)/g, '')}
                              </button>
                              {idx < circuit.nodes.length - 1 && (
                                <span className="pathway-arrow">→</span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="clinical-section clinical-section--highlight">
              <h3>
                <Stethoscope size={14} /> Lesion & Functional Evidence
              </h3>
              <p>{structure.clinicalCorrelates}</p>
            </div>

            {structure.references && structure.references.length > 0 && (
              <div className="clinical-section">
                <h3>
                  <BookOpen size={14} /> References
                </h3>
                <ul className="inspector-references">
                  {structure.references.map((ref) => (
                    <li key={ref}>{ref}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="clinical-section">
              <h3>
                <NotebookPen size={14} /> Personal Study Notes (Saved Offline)
              </h3>
              <textarea
                id="inspector-study-note"
                className="study-note-input"
                rows={3}
                value={noteRecord?.note ?? ''}
                placeholder="Add exam mnemonics, lecture pearls, or lesion reminders…"
                onChange={(e) => void updateStructureNote(structure.id, e.target.value)}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="inspector-browser">
          <div className="browser-header">
            <div className="browser-title-row">
              <h2 className="browser-title">Anatomical Index</h2>
              <span className="browser-count">{browseList.length} shown</span>
            </div>
            <p className="browser-subtitle">
              Tap any structure on the 3D brain—or pick one below to auto-reveal and focus.
            </p>
          </div>

          <div className="browser-tabs browser-tabs--4" role="tablist">
            {(['cortical', 'midbrain', 'deep', 'saved'] as BrowseTab[]).map((tabId) => (
              <button
                key={tabId}
                type="button"
                id={`browse-tab-${tabId}`}
                role="tab"
                aria-selected={browseTab === tabId}
                className={`browser-tab ${browseTab === tabId ? 'browser-tab--active' : ''}`}
                onClick={() => {
                  setBrowseTab(tabId);
                  setBrowseSystem('all');
                }}
              >
                {tabId === 'saved' ? 'Saved' : LAYER_LABELS[tabId]}
              </button>
            ))}
          </div>

          {availableSystems.length > 1 && (
            <div className="browser-system-chips">
              <button
                type="button"
                className={`mini-chip ${browseSystem === 'all' ? 'mini-chip--on' : ''}`}
                onClick={() => setBrowseSystem('all')}
              >
                All
              </button>
              {availableSystems.map((sysId) => (
                <button
                  key={sysId}
                  type="button"
                  className={`mini-chip ${browseSystem === sysId ? 'mini-chip--on' : ''}`}
                  onClick={() => setBrowseSystem(sysId)}
                >
                  {SYSTEM_LABELS[sysId]}
                </button>
              ))}
            </div>
          )}

          <div className="browser-list">
            {browseList.length === 0 ? (
              <div className="search-empty">
                {browseTab === 'saved'
                  ? 'No bookmarked structures yet. Tap the bookmark icon on any structure to save it here.'
                  : 'No structures match this filter.'}
              </div>
            ) : (
              browseList.map((item) => (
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
                    <span className="browser-item-sys">
                      {SYSTEM_LABELS[item.system]}
                      {isSchematic(item) ? ' · Schematic' : ''}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="shortcut-footer">
            <span>
              <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> Cycle layers
            </span>
            <span>
              <kbd>T</kbd> Shading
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
