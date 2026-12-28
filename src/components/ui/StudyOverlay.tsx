import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  GraduationCap,
  HelpCircle,
  Palette,
  RotateCw,
  X,
  XCircle,
} from 'lucide-react';
import { ATLAS_STRUCTURES, LAYER_LABELS, STRUCTURE_BY_ID } from '../../data/atlasCatalog';
import { createInitialCard, formatIntervalPreview } from '../../lib/fsrs';
import { evaluateAnatomyAnswer, generateSmartDistractors } from '../../lib/fuzzyMatch';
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
  const studyTissueExam = useAtlasStore((s) => s.studyTissueExam);
  const studyPinInputMode = useAtlasStore((s) => s.studyPinInputMode);
  const studyTargetId = useAtlasStore((s) => s.studyTargetId);
  const studyFeedback = useAtlasStore((s) => s.studyFeedback);
  const studyFlashcardFlipped = useAtlasStore((s) => s.studyFlashcardFlipped);
  const fsrsCards = useAtlasStore((s) => s.fsrsCards);

  const closeStudy = useAtlasStore((s) => s.closeStudy);
  const setStudyMode = useAtlasStore((s) => s.setStudyMode);
  const setStudyFilterLayer = useAtlasStore((s) => s.setStudyFilterLayer);
  const setStudyTissueExam = useAtlasStore((s) => s.setStudyTissueExam);
  const setStudyPinInputMode = useAtlasStore((s) => s.setStudyPinInputMode);
  const flipFlashcard = useAtlasStore((s) => s.flipFlashcard);
  const nextStudyCard = useAtlasStore((s) => s.nextStudyCard);
  const setStudyFeedback = useAtlasStore((s) => s.setStudyFeedback);
  const rateCurrentStudyCard = useAtlasStore((s) => s.rateCurrentStudyCard);
  const searchRevealStructure = useAtlasStore((s) => s.searchRevealStructure);

  const target = studyTargetId ? STRUCTURE_BY_ID[studyTargetId] : null;

  const mcChoices = useMemo(() => {
    if (!target) return [];
    const distractors = generateSmartDistractors(target, ATLAS_STRUCTURES, 3);
    const list = [target, ...distractors];
    // Deterministic shuffle per target so order doesn't jump on re-render
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [target]);

  if (!studyOpen || !target) return null;

  const currentCard = fsrsCards[target.id] ?? createInitialCard(target.id);
  const reviewedCount = Object.keys(fsrsCards).length;

  const handleMcSelect = async (choiceId: string) => {
    const correct = choiceId === target.id;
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
    const result = evaluateAnatomyAnswer(freeText, target);
    setStudyFeedback({
      correct: result.isCorrect,
      message: result.isCorrect
        ? `Correct! Matched "${result.matchedLabel}" (${Math.round(result.similarity * 100)}%).`
        : `Expected ${target.name}.`,
    });
    await rateCurrentStudyCard(result.isCorrect ? 3 : 1);
  };

  const handleFsrsRate = async (rating: FsrsRating) => {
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
          <span className="study-stat">{reviewedCount} studied</span>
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

        <button
          type="button"
          id="study-tissue-toggle"
          className={`chip-btn ${studyTissueExam ? 'chip-btn--on' : ''}`}
          onClick={() => setStudyTissueExam(!studyTissueExam)}
          title="Exam mode: strip color hints using realistic tissue shading"
        >
          <Palette size={12} /> Tissue Exam
        </button>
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
            <p className="study-hint">
              Tip: Rotate the model and cycle Cortical to Ghost or Hidden to tap midbrain and deep structures directly.
            </p>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => searchRevealStructure(target.id)}
            >
              <Eye size={14} /> Reveal & Focus Target
            </button>
          </div>
        )}

        {/* MODE 3: CLINICAL VIGNETTE -> TAP LESION SITE */}
        {studyMode === 'clinical_vignette' && (
          <div className="study-card-section">
            <p className="study-prompt-label">
              <HelpCircle size={13} /> Clinical Vignette — Tap the lesion site in 3D
            </p>
            <blockquote className="vignette-box">
              {target.vignettePrompt ?? target.clinicalCorrelates}
            </blockquote>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => searchRevealStructure(target.id)}
            >
              <Eye size={14} /> Show Lesion Location
            </button>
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
                  <strong>Blood supply:</strong> {target.bloodSupply}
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
