'use client';

import { useEffect, useRef, useState } from 'react';
import { huskApi } from '@/lib/husk-api';
import { useDialog } from '@/lib/use-dialog';

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function ErrorReportDialog({ onClose, onMessage }: {
  onClose: () => void;
  onMessage: (message: string, kind?: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useDialog(ref, onClose);
  const titleInitialized = useRef(false);
  const [includeLogs, setIncludeLogs] = useState(true);
  const [includeScreenshot, setIncludeScreenshot] = useState(false);
  const [title, setTitle] = useState('Problem report from Husk');
  const [issueBody, setIssueBody] = useState('');
  const [bundle, setBundle] = useState<HuskErrorReportBundleInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savedPath, setSavedPath] = useState('');
  const [savedFilename, setSavedFilename] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    setSavedPath('');
    setSavedFilename('');
    huskApi.previewErrorReport({ includeLogs, includeScreenshot })
      .then((preview) => {
        if (!live) return;
        setIssueBody(preview.issueBody);
        setBundle(preview.bundle);
        if (!titleInitialized.current) {
          setTitle(preview.title);
          titleInitialized.current = true;
        }
      })
      .catch((reason: unknown) => {
        if (live) setError(reason instanceof Error ? reason.message : 'Could not build the problem report.');
      })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [includeLogs, includeScreenshot]);

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(issueBody);
      setNotice('Issue text copied to the clipboard.');
    } catch {
      const area = document.createElement('textarea');
      area.value = issueBody;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      setNotice('Issue text copied to the clipboard.');
    }
  }

  async function persistBundle() {
    const saved = await huskApi.saveErrorReport({ includeLogs, includeScreenshot });
    setSavedPath(saved.path);
    setSavedFilename(saved.filename);
    setBundle({
      filename: saved.filename,
      entries: saved.entries,
      logLines: saved.logLines,
      logBytes: saved.logBytes,
    });
    return saved;
  }

  async function saveBundle() {
    setBusy('save');
    setNotice('');
    try {
      const saved = await persistBundle();
      setNotice(`Saved ${saved.filename}. Attach the zip to the GitHub issue when ready.`);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Could not save the diagnostics bundle.';
      setNotice(message);
      onMessage(message, 'error');
    } finally {
      setBusy('');
    }
  }

  async function openIssue() {
    setBusy('issue');
    setNotice('');
    try {
      let filename = savedFilename;
      if (!savedPath) {
        const saved = await persistBundle();
        filename = saved.filename;
      }
      await huskApi.openErrorReportIssue({ title, body: issueBody });
      setNotice(`Opened a new GitHub issue in your browser. Attach ${filename || 'the saved diagnostics zip'} before submitting.`);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Could not open GitHub.';
      setNotice(message);
      onMessage(message, 'error');
    } finally {
      setBusy('');
    }
  }

  const logSummary = bundle
    ? (bundle.logLines > 0 ? `husk.log · ${bundle.logLines} line${bundle.logLines === 1 ? '' : 's'} · ${formatBytes(bundle.logBytes)}` : 'husk.log not included')
    : '';

  return <div className="dialog-veil" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={ref} className="dialog report-dialog" role="dialog" aria-modal="true" aria-labelledby="report-dialog-title">
      <div className="dialog-head">
        <div>
          <div className="eyebrow">Local problem report</div>
          <h2 id="report-dialog-title">Report a problem</h2>
          <p className="muted">Review this issue text first. Nothing is sent automatically; Husk saves a sanitized diagnostics zip locally for you to attach on GitHub.</p>
        </div>
        <button type="button" className="panel-close" aria-label="Close report dialog" title="Close report dialog" onClick={onClose}>✕</button>
      </div>

      <div className="report-controls">
        <div className="report-toggles">
          <label className="inline-check">
            <input type="checkbox" checked={includeLogs} disabled={loading || !!busy} onChange={(event) => setIncludeLogs(event.target.checked)} />
            Include sanitized activity log (<code>husk.log</code>)
          </label>
          <label className="inline-check">
            <input type="checkbox" checked={includeScreenshot} disabled={loading || !!busy} onChange={(event) => setIncludeScreenshot(event.target.checked)} />
            Include screenshot of this window (may show game names)
          </label>
        </div>
        <label className="report-title-field">
          <span>Issue title</span>
          <input className="text-input" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
        </label>
      </div>

      {error && <div className="notice warn"><strong>Could not build the report</strong><span>{error}</span></div>}
      {loading ? <div className="report-preview loading">Building preview…</div>
        : <textarea className="report-preview" aria-label="GitHub issue preview" readOnly value={issueBody} spellCheck={false} />}

      {bundle && <div className="report-bundle">
        <div className="report-bundle-head">
          <strong>Diagnostics bundle</strong>
          <span className="path-inline" title={bundle.filename}>{bundle.filename}</span>
        </div>
        <div className="bundle-entries">
          {bundle.entries.map((name) => <span key={name} className="bundle-chip">{name}</span>)}
        </div>
        <p className="muted small-note">{logSummary} · Paths, usernames, and secrets are redacted. GitHub cannot attach files from a link — drag the saved zip into the issue after it opens.</p>
      </div>}

      {savedPath && <p className="muted small-note">Saved to <span className="path-inline" title={savedPath}>{savedFilename || savedPath}</span></p>}
      {notice && <p className="settings-status">{notice}</p>}

      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={onClose}>Close</button>
        <div className="sp" />
        <button type="button" className="button secondary" onClick={() => void copyReport()} disabled={loading || !issueBody}>Copy issue text</button>
        <button type="button" className="button secondary" onClick={() => void saveBundle()} disabled={loading || !issueBody || !!busy}>{busy === 'save' ? 'Saving…' : 'Save diagnostics .zip'}</button>
        {savedPath && <button type="button" className="button secondary" onClick={() => void huskApi.showPath(savedPath)} disabled={!!busy}>Show bundle</button>}
        <button type="button" className="button primary" onClick={() => void openIssue()} disabled={loading || !issueBody || !!busy}>{busy === 'issue' ? 'Opening…' : 'Open GitHub issue'}</button>
      </div>
    </div>
  </div>;
}
