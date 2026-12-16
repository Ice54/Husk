'use client';

import { useEffect, useRef, useState } from 'react';
import { huskApi } from '@/lib/husk-api';
import { useDialog } from '@/lib/use-dialog';

export function ErrorReportDialog({ onClose, onMessage }: {
  onClose: () => void;
  onMessage: (message: string, kind?: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useDialog(ref, onClose);
  const [includeLogs, setIncludeLogs] = useState(true);
  const [title, setTitle] = useState('Problem report from Husk');
  const [report, setReport] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savedPath, setSavedPath] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    huskApi.previewErrorReport({ includeLogs })
      .then((preview) => {
        if (!live) return;
        setReport(preview.report);
        setTitle(preview.title);
      })
      .catch((reason: unknown) => {
        if (live) setError(reason instanceof Error ? reason.message : 'Could not build the problem report.');
      })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [includeLogs]);

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report);
      setNotice('Report copied to the clipboard.');
    } catch {
      const area = document.createElement('textarea');
      area.value = report;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      setNotice('Report copied to the clipboard.');
    }
  }

  async function saveReport() {
    setBusy('save');
    setNotice('');
    try {
      const saved = await huskApi.saveErrorReport({ includeLogs });
      setSavedPath(saved.path);
      setNotice('Saved the report locally.');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Could not save the report.';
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
      await huskApi.openErrorReportIssue({ title, body: report });
      setNotice('Opened a new GitHub issue in your browser.');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Could not open GitHub.';
      setNotice(message);
      onMessage(message, 'error');
    } finally {
      setBusy('');
    }
  }

  return <div className="dialog-veil" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={ref} className="dialog report-dialog" role="dialog" aria-modal="true" aria-labelledby="report-dialog-title">
      <div className="dialog-head">
        <div>
          <div className="eyebrow">Local problem report</div>
          <h2 id="report-dialog-title">Report a problem</h2>
          <p className="muted">Review this report first. Nothing is sent automatically. Paths, usernames, and secrets are redacted before preview.</p>
        </div>
        <button type="button" className="panel-close" aria-label="Close report dialog" onClick={onClose}>✕</button>
      </div>

      <div className="report-controls">
        <label className="inline-check">
          <input type="checkbox" checked={includeLogs} disabled={loading || !!busy} onChange={(event) => setIncludeLogs(event.target.checked)} />
          Include recent activity logs (sanitized)
        </label>
        <label className="report-title-field">
          <span>Issue title</span>
          <input className="text-input" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
        </label>
      </div>

      {error && <div className="notice warn"><strong>Could not build the report</strong><span>{error}</span></div>}
      {loading ? <div className="report-preview loading">Building preview…</div>
        : <textarea className="report-preview" aria-label="Problem report preview" readOnly value={report} spellCheck={false} />}

      {savedPath && <p className="muted small-note">Saved to <span className="path-inline" title={savedPath}>{savedPath}</span></p>}
      {notice && <p className="settings-status">{notice}</p>}

      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={onClose}>Close</button>
        <div className="sp" />
        <button type="button" className="button secondary" onClick={() => void copyReport()} disabled={loading || !report}>Copy report</button>
        <button type="button" className="button secondary" onClick={() => void saveReport()} disabled={loading || !report || !!busy}>{busy === 'save' ? 'Saving…' : 'Save report'}</button>
        <button type="button" className="button primary" onClick={() => void openIssue()} disabled={loading || !report || !!busy}>{busy === 'issue' ? 'Opening…' : 'Open GitHub issue'}</button>
      </div>
    </div>
  </div>;
}
