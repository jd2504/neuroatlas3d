import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  Layers2,
  GraduationCap,
  HelpCircle,
  Lightbulb,
  Palette,
  RotateCw,
  X,
  XCircle,
} from 'lucide-react';
import {
  ATLAS_STRUCTURES,
  LAYER_LABELS,
  STRUCTURE_BY_ID,
  SYSTEM_LABELS,
} from '../../data/atlasCatalog';
import { createInitialCard, formatIntervalPreview } from '../../lib/fsrs';
import { evaluateAnatomyAnswer, generateSmartDistractors } from '../../lib/fuzzyMatch';
import { GEOMETRY_LABELS, geometryKind, geometryNote } from '../../data/geometrySource';
import {
  MASTERY_STREAK,
  formatSafeStudyHint,
  isQuestionOpen,
  isVenousSinus,
  summarizeMastery,
} from '../../lib/studyLogic';
import { useAtlasStore } from '../../store/useAtlasStore';
import type { FsrsRating, PrimaryLayerId, StudyMode } from '../../types/anatomy';

const STUDY_MODES: { id: StudyMode; label: string }[] = [
  { id: 'pin_identify', label: 'Pin & Identify' },
  { id: 'find_on_model', label: 'Find on 3D' },
  { id: 'clinical_vignette', label: 'Vignette' },
  { id: 'flashcards', label: '3D Flashcards' },
];

const FSRS_BUTTONS: { rating: FsrsRating; label: string; tone: string }[] = [
  { rating: 1, label: 'Again', tone: 'again' },
  { rating: 2, label: 'Hard', tone: 'hard' },
  { rating: 3, label: 'Good', tone: 'good' },
  { rating: 4, label: 'Easy', tone: 'easy' },
];

export function StudyOverlay() {
  const [freeText, setFreeText] = useState('');

  const studyOpen = useAtlasStore((s) => s.studyOpen);
  const studyMode = useAtlasStore((s) => s.studyMode);
  const studyFilterLayer = useAtlasStore((s) => s.studyFilterLayer);
  const studyDueOnly = useAtlasStore((s) => s.studyDueOnly);
  const studyTissueExam = useAtlasStore((s) => s.studyTissueExam);
  const studyPinInputMode = useAtlasStore((s) => s.studyPinInputMode);
  const studyTargetId = useAtlasStore((s) => s.studyTargetId);
  const studyFeedback = useAtlasStore((s) => s.studyFeedback);
  const studyFlashcardFlipped = useAtlasStore((s) => s.studyFlashcardFlipped);
  const studyHintShown = useAtlasStore((s) => s.studyHintShown);
  const studySessionStats = useAtlasStore((s) => s.studySessionStats);
  const fsrsCards = useAtlasStore((s) => s.fsrsCards);

  const questionOpen = useAtlasStore(isQuestionOpen);
  const studyPeelMode = useAtlasStore((s) => s.studyPeelMode);
  const hiddenCount = useAtlasStore((s) => s.hiddenStructureIds.length);
  const toggleStudyPeelMode = useAtlasStore((s) => s.toggleStudyPeelMode);
  const unhideAllStructures = useAtlasStore((s) => s.unhideAllStructures);

  const closeStudy = useAtlasStore((s) => s.closeStudy);
  const setStudyMode = useAtlasStore((s) => s.setStudyMode);
  const setStudyFilterLayer = useAtlasStore((s) => s.setStudyFilterLayer);
  const setStudyDueOnly = useAtlasStore((s) => s.setStudyDueOnly);
  const setStudyTissueExam = useAtlasStore((s) => s.setStudyTissueExam);
  const setStudyPinInputMode = useAtlasStore((s) => s.setStudyPinInputMode);
  const revealStudyHint = useAtlasStore((s) => s.revealStudyHint);
  const flipFlashcard = useAtlasStore((s) => s.flipFlashcard);
  const nextStudyCard = useAtlasStore((s) => s.nextStudyCard);
  const setStudyFeedback = useAtlasStore((s) => s.setStudyFeedback);
  const recordStudyAttempt = useAtlasStore((s) => s.recordStudyAttempt);
  const rateCurrentStudyCard = useAtlasStore((s) => s.rateCurrentStudyCard);
  const searchRevealStructure = useAtlasStore((s) => s.searchRevealStructure);

  const target = studyTargetId ? STRUCTURE_BY_ID[studyTargetId] : null;

  const mcChoices = useMemo(() => {
    if (!target) return [];
    const distractors = generateSmartDistractors(target, ATLAS_STRUCTURES, 3);
    const list = [target, ...distractors];
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [target]);

  const masteryByLayer = useMemo(() => {
    const layers: PrimaryLayerId[] = ['cortical', 'midbrain', 'deep'];
    return layers.map((layer) => ({
      layer,
      ...summarizeMastery(
        ATLAS_STRUCTURES.filter((s) => s.layer === layer),
        fsrsCards,
      ),
    }));
  }, [fsrsCards]);

  if (!studyOpen || !target) return null;

  const currentCard = fsrsCards[target.id] ?? createInitialCard(target.id);
  const reviewedCount = Object.keys(fsrsCards).length;
  const accuracyPct =
    studySessionStats.attempted > 0
      ? Math.round((studySessionStats.correct / studySessionStats.attempted) * 100)
      : null;

  const peelControls = (
    <div className="study-peel">
      <div className="study-btn-row">
        <button
          type="button"
          id="study-peel-btn"
          className="secondary-btn"
          aria-pressed={studyPeelMode}
          disabled={!questionOpen}
          onClick={toggleStudyPeelMode}
        >
          <Layers2 size={14} /> {studyPeelMode ? 'Stop peeling' : 'Peel layers'}
        </button>
        <button
          type="button"
          id="study-unpeel-btn"
          className="secondary-btn"
          disabled={hiddenCount === 0}
          onClick={unhideAllStructures}
        >
          <RotateCw size={14} /> Put back
        </button>
      </div>
      <p className="study-peel-note">
        {studyPeelMode
          ? 'Tap structures to remove them. Taps are not graded while peeling.'
          : 'Your first tap is graded. Peel layers to reach deep structures.'}
      </p>
    </div>
  );

  const handleMcSelect = async (choiceId: string) => {
    if (studyFeedback) return;
    const correct = choiceId === target.id;
    recordStudyAttempt(correct);
    setStudyFeedback({
      correct,
      message: correct
        ? `Correct — ${target.name}.`
        : `Not quite. The highlighted structure is ${target.name}.`,
    });
    await rateCurrentStudyCard(correct ? 3 : 1);
  };

  const handleFreeTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (studyFeedback) return;
    const result = evaluateAnatomyAnswer(freeText, target);
    recordStudyAttempt(result.isCorrect);
    setStudyFeedback({
      correct: result.isCorrect,
      message: result.isCorrect
        ? `Correct! ${target.name}.`
        : result.reason === 'too_general'
          ? `Too general: that name covers several structures. This is ${target.name}.`
          : result.reason === 'wrong_side'
            ? `Right structure, wrong side. This is ${target.name}.`
            : `Expected ${target.name}.`,
    });
    await rateCurrentStudyCard(result.isCorrect ? 3 : 1);
  };

  const handleFsrsRate = async (rating: FsrsRating) => {
    recordStudyAttempt(rating >= 3);
    await rateCurrentStudyCard(rating);
    setFreeText('');
    nextStudyCard();
  };

  return (
    <section className="study-panel" id="study-overlay" aria-label="Interactive Study and Quiz Suite">
      <div className="study-header">
        <div className="study-title-row">
          <GraduationCap size={16} />
          <h2>Study & FSRS Deck</h2>
          <span className="study-stat">
            {reviewedCount}/{ATLAS_STRUCTURES.length}
          </span>
          {accuracyPct !== null && (
            <span className="study-stat study-stat--acc">{accuracyPct}%</span>
          )}
        </div>
        <button
          type="button"
          id="study-close-btn"
          className="icon-clear-btn"
          aria-label="Exit study mode"
          onClick={closeStudy}
        >
          <X size={16} />
        </button>
      </div>

      {/* Phase 2: Per-Layer Mastery Progress Bars */}
      <div className="mastery-strip" aria-label="Mastery by layer">
        {masteryByLayer.map((m) => (
          <div
            key={m.layer}
            className="mastery-item"
            title={`${m.mastered} mastered, ${m.learning} still learning. Mastered means recalled correctly in ${MASTERY_STREAK} spaced reviews in a row.`}
          >
            <div className="mastery-meta">
              <span>{LAYER_LABELS[m.layer]}</span>
              <code>
                {m.mastered}/{m.total}
              </code>
            </div>
            <div className="mastery-track">
              <div className="mastery-fill" style={{ width: `${(m.mastered / m.total) * 100}%` }} />
              <div
                className="mastery-fill mastery-fill--learning"
                style={{ width: `${(m.learning / m.total) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="study-mode-tabs" role="tablist">
        {STUDY_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            id={`study-mode-${m.id}`}
            role="tab"
            aria-selected={studyMode === m.id}
            className={`study-tab ${studyMode === m.id ? 'study-tab--active' : ''}`}
            onClick={() => {
              setFreeText('');
              setStudyMode(m.id);
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="study-toolbar">
        <div className="study-filter-group">
          {(['all', 'cortical', 'midbrain', 'deep'] as (PrimaryLayerId | 'all')[]).map((l) => (
            <button
              key={l}
              type="button"
              className={`chip-btn ${studyFilterLayer === l ? 'chip-btn--on' : ''}`}
              onClick={() => {
                setFreeText('');
                setStudyFilterLayer(l);
              }}
            >
              {l === 'all' ? 'All' : LAYER_LABELS[l]}
            </button>
          ))}
        </div>

        <div className="study-filter-group">
          <button
            type="button"
            id="study-due-toggle"
            className={`chip-btn ${studyDueOnly ? 'chip-btn--on' : ''}`}
            onClick={() => setStudyDueOnly(!studyDueOnly)}
            title="Show only FSRS cards due for review"
          >
            <Clock size={12} /> Due
          </button>
          <button
            type="button"
            id="study-tissue-toggle"
            className={`chip-btn ${studyTissueExam ? 'chip-btn--on' : ''}`}
            onClick={() => setStudyTissueExam(!studyTissueExam)}
            title="Exam mode: strip color hints using realistic tissue shading"
          >
            <Palette size={12} /> Tissue
          </button>
        </div>
      </div>

      <div className="study-body">
        {/* MODE 1: PIN & IDENTIFY */}
        {studyMode === 'pin_identify' && (
          <div className="study-card-section">
            <div className="study-prompt-header">
              <p className="study-prompt">Identify the highlighted 3D structure:</p>
              <div className="input-mode-switch">
                <button
                  type="button"
                  className={`mini-switch ${
                    studyPinInputMode === 'multiple_choice' ? 'mini-switch--on' : ''
                  }`}
                  onClick={() => setStudyPinInputMode('multiple_choice')}
                >
                  MC
                </button>
                <button
                  type="button"
                  id="pin-freetext-toggle"
                  className={`mini-switch ${
                    studyPinInputMode === 'free_text' ? 'mini-switch--on' : ''
                  }`}
                  onClick={() => setStudyPinInputMode('free_text')}
                >
                  Type
                </button>
              </div>
            </div>

            {studyPinInputMode === 'multiple_choice' ? (
              <div className="mc-options">
                {mcChoices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    className="mc-choice-btn"
                    disabled={Boolean(studyFeedback)}
                    onClick={() => void handleMcSelect(choice.id)}
                  >
                    {choice.name}
                  </button>
                ))}
              </div>
            ) : (
              <form className="freetext-form" onSubmit={(e) => void handleFreeTextSubmit(e)}>
                <input
                  id="pin-freetext-input"
                  type="text"
                  value={freeText}
                  onChange={(e) => setFreeText(e.target.value)}
                  placeholder="Type anatomical name or synonym…"
                  disabled={Boolean(studyFeedback)}
                />
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={!freeText.trim() || Boolean(studyFeedback)}
                >
                  Check
                </button>
              </form>
            )}
          </div>
        )}

        {/* MODE 2: FIND ON 3D MODEL */}
        {studyMode === 'find_on_model' && (
          <div className="study-card-section">
            <p className="study-prompt-label">Locate and tap on the 3D brain:</p>
            <h3 className="study-target-name">{target.name}</h3>
            {studyHintShown && (
              <div className="study-hint-box">
                <strong>Hint:</strong> {LAYER_LABELS[target.layer]} · {SYSTEM_LABELS[target.system]} — {formatSafeStudyHint(target, 'find_on_model')}
              </div>
            )}
            <div className="study-btn-row">
              <button
                type="button"
                id="study-hint-btn"
                className="secondary-btn"
                onClick={revealStudyHint}
                disabled={studyHintShown}
              >
                <Lightbulb size={14} /> Hint
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => searchRevealStructure(target.id)}
                disabled={!questionOpen}
              >
                <Eye size={14} /> Reveal Target
              </button>
            </div>
            {peelControls}
          </div>
        )}

        {/* MODE 3: CLINICAL VIGNETTE -> TAP LESION SITE */}
        {studyMode === 'clinical_vignette' && (
          <div className="study-card-section">
            <p className="study-prompt-label">
              <HelpCircle size={13} /> Clinical Vignette — Tap the lesion site in 3D
            </p>
            <blockquote className="vignette-box">
              {target.vignettePrompt ??
                'No curated vignette is available for this structure yet. Switch to Pin & Identify or Flashcards, or tap Show Lesion.'}
            </blockquote>
            {studyHintShown && (
              <div className="study-hint-box">
                <strong>Hint:</strong> Look in the <strong>{LAYER_LABELS[target.layer]}</strong> layer ({SYSTEM_LABELS[target.system]}). {formatSafeStudyHint(target, 'clinical_vignette')}
              </div>
            )}
            <div className="study-btn-row">
              <button
                type="button"
                id="study-vignette-hint-btn"
                className="secondary-btn"
                onClick={revealStudyHint}
                disabled={studyHintShown}
              >
                <Lightbulb size={14} /> Hint
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => searchRevealStructure(target.id)}
                disabled={!questionOpen}
              >
                <Eye size={14} /> Show Lesion
              </button>
            </div>
            {peelControls}
          </div>
        )}

        {/* MODE 4: 3D FLASHCARDS WITH FSRS */}
        {studyMode === 'flashcards' && (
          <div className="study-card-section">
            {!studyFlashcardFlipped ? (
              <div className="flashcard-front">
                <p className="study-prompt">
                  Recall the name, blood supply, and clinical lesion syndrome of the pinned 3D structure.
                </p>
                <div className="flashcard-meta">
                  Layer: <strong>{LAYER_LABELS[target.layer]}</strong> · Card reps:{' '}
                  <code>{currentCard.reps}</code>
                </div>
                <button
                  type="button"
                  id="flashcard-flip-btn"
                  className="primary-btn"
                  onClick={flipFlashcard}
                >
                  <RotateCw size={14} /> Flip Card
                </button>
              </div>
            ) : (
              <div className="flashcard-back">
                <h3 className="study-target-name">{target.name}</h3>
                <p className="flashcard-detail">
                  <strong>Function:</strong> {target.function}
                </p>
                <p className="flashcard-detail">
                  <strong>{isVenousSinus(target) ? 'Venous Outflow / Drainage:' : 'Blood supply:'}</strong>{' '}
                  {target.bloodSupply}
                </p>
                <p className="flashcard-detail">
                  <strong>Clinical:</strong> {target.clinicalCorrelates}
                </p>

                <div className="fsrs-rating-row" aria-label="FSRS Spaced Repetition Rating">
                  {FSRS_BUTTONS.map((btn) => (
                    <button
                      key={btn.rating}
                      type="button"
                      id={`fsrs-rate-${btn.rating}`}
                      className={`fsrs-btn fsrs-btn--${btn.tone}`}
                      onClick={() => void handleFsrsRate(btn.rating)}
                    >
                      <span>{btn.label}</span>
                      <small>{formatIntervalPreview(currentCard, btn.rating)}</small>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {!questionOpen && geometryKind(target) !== 'atlas' && (
          <p className="schematic-note">
            <span className="schematic-tag">{GEOMETRY_LABELS[geometryKind(target)]}</span>{' '}
            {geometryNote(target)}
          </p>
        )}

        {studyFeedback && (
          <div
            className={`study-feedback ${
              studyFeedback.correct ? 'study-feedback--ok' : 'study-feedback--err'
            }`}
          >
            <div className="study-feedback-msg">
              {studyFeedback.correct ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
              <span>{studyFeedback.message}</span>
            </div>
            <button
              type="button"
              id="study-next-btn"
              className="primary-btn"
              onClick={() => {
                setFreeText('');
                nextStudyCard();
              }}
            >
              Next <ArrowRight size={14} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
