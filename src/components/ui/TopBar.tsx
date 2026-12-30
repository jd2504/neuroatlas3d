import { useMemo, useRef, useState } from 'react';
import {
  Brain,
  Database,
  GraduationCap,
  HelpCircle,
  Lock,
  Palette,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ATLAS_STRUCTURES,
  LAYER_LABELS,
  SYSTEM_LABELS,
  searchAtlasStructures,
} from '../../data/atlasCatalog';
import { isSchematic } from '../../data/geometrySource';
import { useAtlasStore } from '../../store/useAtlasStore';

const SCHEMATIC_COUNT = ATLAS_STRUCTURES.filter(isSchematic).length;

interface TopBarProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

export function TopBar({ searchInputRef }: TopBarProps) {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const shadingMode = useAtlasStore((s) => s.shadingMode);
  const toggleShadingMode = useAtlasStore((s) => s.toggleShadingMode);
  const searchRevealStructure = useAtlasStore((s) => s.searchRevealStructure);
  const restoreSnapshot = useAtlasStore((s) => s.restoreSnapshot);
  const restorePreviousView = useAtlasStore((s) => s.restorePreviousView);
  const openStudy = useAtlasStore((s) => s.openStudy);
  const studyOpen = useAtlasStore((s) => s.studyOpen);
  const closeStudy = useAtlasStore((s) => s.closeStudy);
  const tier = useAtlasStore((s) => s.tier);
  const setTier = useAtlasStore((s) => s.setTier);
  const canToggleDemoTier = useAtlasStore((s) => s.canToggleDemoTier);
  const billingProviderLabel = useAtlasStore((s) => s.billingProviderLabel);
  const openProUpgradeModal = useAtlasStore((s) => s.openProUpgradeModal);
  const openTutorial = useAtlasStore((s) => s.openTutorial);
  const openBackupModal = useAtlasStore((s) => s.openBackupModal);

  const results = useMemo(() => searchAtlasStructures(query, 10), [query]);

  return (
    <header className="top-bar">
      <div className="brand-block">
        <div className="brand-icon" aria-hidden="true">
          <Brain size={18} />
        </div>
        <div className="brand-text">
          <h1 className="brand-title">NeuroAtlas 3D</h1>
          <span className="brand-subtitle">
            {ATLAS_STRUCTURES.length} structures · {SCHEMATIC_COUNT} schematic
          </span>
        </div>
      </div>

      <div className="search-wrap" ref={wrapRef}>
        <div className="search-input-box">
          <Search size={15} className="search-icon" />
          <input
            ref={searchInputRef}
            id="structure-search-input"
            type="search"
            value={query}
            placeholder="Search gyri, CN I–XII, Weber, Broca, Wallenberg… (/)"
            aria-label="Search anatomical structures"
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="icon-clear-btn"
              aria-label="Clear search"
              onClick={() => setQuery('')}
            >
              <X size={14} />
            </button>
          )}
        </div>

        {searchFocused && query.trim().length > 0 && (
          <div className="search-dropdown" role="listbox" aria-label="Search results">
            {results.length === 0 ? (
              <div className="search-empty">No matching structures or syndromes found.</div>
            ) : (
              results.map(({ structure: item, matchReason }) => (
                <button
                  key={item.id}
                  type="button"
                  className="search-result-row"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    searchRevealStructure(item.id);
                    setQuery('');
                    setSearchFocused(false);
                  }}
                >
                  <span
                    className="color-dot"
                    style={{ backgroundColor: item.atlasColor }}
                  />
                  <span className="search-result-main">
                    <span className="search-result-name">{item.name}</span>
                    <span className="search-result-meta">
                      {LAYER_LABELS[item.layer]} · {SYSTEM_LABELS[item.system]}
                      {isSchematic(item) ? ' · Schematic' : ''}
                      {matchReason ? ` · ${matchReason}` : ''}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="top-actions">
        {restoreSnapshot && (
          <button
            type="button"
            id="restore-view-chip"
            className="action-btn action-btn--accent"
            onClick={restorePreviousView}
            title="Restore previous layer visibility"
            aria-label="Restore view"
          >
            <RotateCcw size={14} />
            <span className="hide-phone">Restore view</span>
          </button>
        )}

        <button
          type="button"
          id="open-tutorial-btn"
          className="action-btn"
          onClick={openTutorial}
          title="Open interactive gesture & workflow guide (?)"
          aria-label="Open gesture and workflow guide"
        >
          <HelpCircle size={14} />
          <span className="hide-xs">Guide</span>
        </button>

        <button
          type="button"
          id="open-backup-btn"
          className="action-btn"
          onClick={openBackupModal}
          title="Export or restore offline JSON backup"
          aria-label="Export or restore offline backup"
        >
          <Database size={14} />
          <span className="hide-xs">Backup</span>
        </button>

        <button
          type="button"
          id="toggle-tissue-btn"
          className={`action-btn ${shadingMode !== 'atlas' ? 'action-btn--active' : ''}`}
          onClick={toggleShadingMode}
          title={
            tier === 'free'
              ? 'Toggle shading: Atlas ↔ Okabe-Ito Color-Safe (T)'
              : 'Cycle shading: Atlas → Realistic Tissue → Color-Safe (T)'
          }
          aria-label={`Cycle shading mode (current: ${
            shadingMode === 'tissue'
              ? 'Tissue'
              : shadingMode === 'colorblind'
                ? 'Color-Safe'
                : 'Atlas'
          })`}
        >
          <Palette size={14} />
          <span className="hide-xs">
            {shadingMode === 'tissue'
              ? 'Tissue'
              : shadingMode === 'colorblind'
                ? 'Color-Safe'
                : 'Atlas'}
          </span>
        </button>

        <button
          type="button"
          id="open-study-btn"
          className={`action-btn ${studyOpen ? 'action-btn--active' : ''}`}
          onClick={() => (studyOpen ? closeStudy() : openStudy())}
          title="Open Interactive Study & FSRS Flashcards"
          aria-label={studyOpen ? 'Exit study mode' : 'Open study and flashcards'}
        >
          {tier === 'free' ? <Lock size={13} /> : <GraduationCap size={15} />}
          <span className="hide-compact-phone">Study</span>
        </button>

        <button
          type="button"
          id="tier-preview-toggle"
          className={`tier-btn ${tier === 'pro' ? 'tier-btn--pro' : ''}`}
          onClick={() => {
            if (canToggleDemoTier) {
              setTier(tier === 'pro' ? 'free' : 'pro');
            } else {
              openProUpgradeModal('study_suite');
            }
          }}
          title={
            canToggleDemoTier
              ? `Toggle Free vs Pro tier preview (${billingProviderLabel})`
              : `${tier === 'pro' ? 'Manage NeuroAtlas Pro' : 'Upgrade to NeuroAtlas Pro'} (${billingProviderLabel})`
          }
          aria-label={
            canToggleDemoTier
              ? `Toggle Free vs Pro preview (current: ${tier === 'pro' ? 'Pro' : 'Free'})`
              : tier === 'pro'
                ? 'Manage NeuroAtlas Pro'
                : 'Upgrade to NeuroAtlas Pro'
          }
        >
          <Sparkles size={13} />
          <span>{tier === 'pro' ? 'Pro' : canToggleDemoTier ? 'Free' : 'Upgrade'}</span>
        </button>
      </div>
    </header>
  );
}
