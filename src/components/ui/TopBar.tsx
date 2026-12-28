import { useMemo, useRef, useState } from 'react';
import {
  Brain,
  GraduationCap,
  Lock,
  Palette,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ATLAS_STRUCTURES, LAYER_LABELS, SYSTEM_LABELS } from '../../data/atlasCatalog';
import { useAtlasStore } from '../../store/useAtlasStore';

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

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return ATLAS_STRUCTURES.filter((s) => {
      return (
        s.name.toLowerCase().includes(q) ||
        s.synonyms.some((syn) => syn.toLowerCase().includes(q)) ||
        s.clinicalCorrelates.toLowerCase().includes(q) ||
        SYSTEM_LABELS[s.system].toLowerCase().includes(q)
      );
    }).slice(0, 8);
  }, [query]);

  return (
    <header className="top-bar">
      <div className="brand-block">
        <div className="brand-icon" aria-hidden="true">
          <Brain size={18} />
        </div>
        <div className="brand-text">
          <h1 className="brand-title">NeuroAtlas 3D</h1>
          <span className="brand-subtitle">Phase 0 Clinical Explorer</span>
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
            placeholder="Search structures, tracts, syndromes… (/)"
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
              <div className="search-empty">No matching structures found.</div>
            ) : (
              results.map((item) => (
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
          >
            <RotateCcw size={14} />
            <span>Restore view</span>
          </button>
        )}

        <button
          type="button"
          id="toggle-tissue-btn"
          className={`action-btn ${shadingMode === 'tissue' ? 'action-btn--active' : ''}`}
          onClick={toggleShadingMode}
          title="Toggle Color-Coded Atlas vs Realistic Tissue shading (T)"
        >
          {tier === 'free' && shadingMode === 'atlas' ? <Lock size={13} /> : <Palette size={14} />}
          <span className="hide-xs">{shadingMode === 'tissue' ? 'Tissue' : 'Atlas'}</span>
        </button>

        <button
          type="button"
          id="open-study-btn"
          className={`action-btn ${studyOpen ? 'action-btn--active' : ''}`}
          onClick={() => (studyOpen ? closeStudy() : openStudy())}
          title="Open Interactive Study & FSRS Flashcards"
        >
          {tier === 'free' ? <Lock size={13} /> : <GraduationCap size={15} />}
          <span>Study</span>
        </button>

        <button
          type="button"
          id="tier-preview-toggle"
          className={`tier-btn ${tier === 'pro' ? 'tier-btn--pro' : ''}`}
          onClick={() => setTier(tier === 'pro' ? 'free' : 'pro')}
          title="Toggle Free vs Pro tier preview (Entitlement Gate Spike)"
        >
          <Sparkles size={13} />
          <span>{tier === 'pro' ? 'Pro' : 'Free'}</span>
        </button>
      </div>
    </header>
  );
}
