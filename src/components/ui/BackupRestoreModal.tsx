import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Download,
  FileUp,
  Upload,
  X,
} from 'lucide-react';
import {
  applyBackupImport,
  createBackupPayload,
  parseAndValidateBackup,
  serializeBackup,
  type BackupRestoreMode,
  type BackupValidationResult,
} from '../../lib/backupRestore';
import { useAtlasStore } from '../../store/useAtlasStore';

export function BackupRestoreModal() {
  const backupOpen = useAtlasStore((s) => s.backupOpen);
  const closeBackupModal = useAtlasStore((s) => s.closeBackupModal);
  const fsrsCards = useAtlasStore((s) => s.fsrsCards);
  const savedViews = useAtlasStore((s) => s.savedViews);
  const structureNotes = useAtlasStore((s) => s.structureNotes);
  const shadingMode = useAtlasStore((s) => s.shadingMode);
  const ghostOpacity = useAtlasStore((s) => s.ghostOpacity);
  const tier = useAtlasStore((s) => s.tier);
  const applyRestoredData = useAtlasStore((s) => s.applyRestoredData);

  const [rawImport, setRawImport] = useState('');
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge');
  const [copyDone, setCopyDone] = useState(false);
  const [importing, setImporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
    warnings?: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const validation: BackupValidationResult | null = useMemo(() => {
    if (!rawImport.trim()) return null;
    return parseAndValidateBackup(rawImport);
  }, [rawImport]);

  if (!backupOpen) return null;

  const userViewsCount = savedViews.filter((v) => !v.isBuiltIn).length;
  const fsrsCount = Object.keys(fsrsCards).length;
  const notesCount = Object.keys(structureNotes).length;

  const buildSerialized = () =>
    serializeBackup(
      createBackupPayload({
        fsrsCards,
        savedViews,
        structureNotes,
        shadingMode,
        ghostOpacity,
      }),
    );

  const handleDownload = () => {
    const json = buildSerialized();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `neuroatlas-3d-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatusMessage({
      kind: 'success',
      text: `Exported backup (${fsrsCount} FSRS cards, ${userViewsCount} views, ${notesCount} notes).`,
    });
  };

  const handleCopyJson = async () => {
    try {
      const json = buildSerialized();
      await navigator.clipboard.writeText(json);
      setCopyDone(true);
      setTimeout(() => setCopyDone(false), 1800);
    } catch {
      setStatusMessage({
        kind: 'error',
        text: 'Clipboard access unavailable. Use Download JSON instead.',
      });
    }
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setStatusMessage(null);
    const text = await file.text();
    setRawImport(text);
  };

  const handleCommitRestore = async () => {
    if (!validation?.valid || !validation.payload) return;
    setImporting(true);
    setStatusMessage(null);
    try {
      const summary = await applyBackupImport(validation.payload, restoreMode, tier);
      applyRestoredData(summary);
      const allWarnings = [...validation.warnings, ...summary.warnings];
      setStatusMessage({
        kind: 'success',
        text: `Restored (${restoreMode}): ${Object.keys(summary.fsrsCards).length} FSRS cards, ${summary.savedViews.length} saved views, ${Object.keys(summary.structureNotes).length} bookmarks/notes.`,
        warnings: allWarnings.length > 0 ? allWarnings : undefined,
      });
      setRawImport('');
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? `Restore failed and rolled back safely: ${err.message}`
            : 'Restore failed and rolled back safely.',
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeBackupModal();
      }}
    >
      <div className="backup-modal">
        <div className="pro-gate-header">
          <span className="tutorial-step-icon" aria-hidden="true">
            <Database size={16} />
          </span>
          <div className="pro-gate-heading">
            <span className="tutorial-eyebrow">Local Study Data Portability</span>
            <h2 id="backup-modal-title">Offline JSON Backup &amp; Restore</h2>
          </div>
          <button
            type="button"
            id="backup-close-btn"
            className="icon-clear-btn"
            aria-label="Close backup and restore modal"
            onClick={closeBackupModal}
          >
            <X size={16} />
          </button>
        </div>

        <div className="backup-modal-body">
          {/* Export section */}
          <section className="backup-section">
            <div className="backup-section-head">
              <h3>Export On-Device Data</h3>
              <span className="backup-counts-pill">
                {fsrsCount} FSRS · {userViewsCount} Views · {notesCount} Notes
              </span>
            </div>
            <p className="backup-section-desc">
              Downloads a SHA-256 checksum-verified <code>NeuroAtlasBackupV1</code> file containing
              your FSRS spaced-repetition progress, custom 3D views, and bookmarks/notes.
            </p>
            <div className="backup-btn-row">
              <button
                type="button"
                id="backup-export-btn"
                className="primary-btn"
                onClick={handleDownload}
              >
                <Download size={14} /> Download JSON Backup
              </button>
              <button
                type="button"
                id="backup-copy-btn"
                className="secondary-btn"
                onClick={() => void handleCopyJson()}
              >
                {copyDone ? <Check size={14} /> : <Copy size={14} />}
                {copyDone ? 'Copied JSON' : 'Copy JSON'}
              </button>
            </div>
          </section>

          {/* Import section */}
          <section className="backup-section">
            <div className="backup-section-head">
              <h3>Import &amp; Verify Backup</h3>
              <button
                type="button"
                className="secondary-btn secondary-btn--compact"
                onClick={() => fileInputRef.current?.click()}
              >
                <FileUp size={13} /> Choose .json File
              </button>
              <input
                ref={fileInputRef}
                id="backup-file-input"
                type="file"
                accept=".json,application/json"
                className="sr-only-input"
                onChange={(e) => void handleFileSelected(e.target.files?.[0])}
              />
            </div>

            <textarea
              id="backup-paste-input"
              className="backup-textarea"
              rows={4}
              value={rawImport}
              onChange={(e) => {
                setRawImport(e.target.value);
                setStatusMessage(null);
              }}
              placeholder="Paste NeuroAtlasBackupV1 JSON here or choose a .json file above…"
              aria-label="Backup JSON input"
            />

            <div className="backup-mode-row" role="radiogroup" aria-label="Restore mode">
              <label className={`backup-mode-option ${restoreMode === 'merge' ? 'backup-mode-option--active' : ''}`}>
                <input
                  type="radio"
                  name="backup-restore-mode"
                  value="merge"
                  checked={restoreMode === 'merge'}
                  onChange={() => setRestoreMode('merge')}
                />
                <span>
                  <strong>Merge</strong> — keep newer cards &amp; combine views/notes
                </span>
              </label>
              <label className={`backup-mode-option ${restoreMode === 'replace' ? 'backup-mode-option--active' : ''}`}>
                <input
                  type="radio"
                  name="backup-restore-mode"
                  value="replace"
                  checked={restoreMode === 'replace'}
                  onChange={() => setRestoreMode('replace')}
                />
                <span>
                  <strong>Replace</strong> — overwrite local study data with backup
                </span>
              </label>
            </div>

            {validation && !validation.valid && (
              <div className="billing-error-banner" role="alert">
                <AlertTriangle size={14} /> {validation.error}
              </div>
            )}

            {validation?.valid && validation.payload && (
              <div className="backup-preview-box">
                <div className="backup-preview-title">
                  <Check size={14} /> Checksum verified ({validation.payload.exportedAt.slice(0, 10)})
                </div>
                <div className="backup-preview-counts">
                  Ready to {restoreMode}:{' '}
                  <strong>{validation.payload.data.fsrsCards.length}</strong> FSRS cards ·{' '}
                  <strong>{validation.payload.data.savedViews.length}</strong> saved views ·{' '}
                  <strong>{validation.payload.data.structureNotes.length}</strong> notes
                </div>
                {validation.warnings.length > 0 && (
                  <ul className="backup-warning-list">
                    {validation.warnings.slice(0, 4).map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {statusMessage && (
              <div
                className={
                  statusMessage.kind === 'error'
                    ? 'billing-error-banner'
                    : 'backup-success-banner'
                }
                role="status"
              >
                <div>{statusMessage.text}</div>
                {statusMessage.warnings && (
                  <ul className="backup-warning-list">
                    {statusMessage.warnings.slice(0, 3).map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="backup-footer-actions">
              <button type="button" className="secondary-btn" onClick={closeBackupModal}>
                Close
              </button>
              <button
                type="button"
                id="backup-commit-btn"
                className="primary-btn"
                disabled={!validation?.valid || importing}
                onClick={() => void handleCommitRestore()}
              >
                <Upload size={14} />
                {importing ? 'Restoring…' : restoreMode === 'replace' ? 'Replace Local Data' : 'Merge Into Local Data'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
