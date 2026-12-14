'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { clipMediaUrl, huskApi } from '@/lib/husk-api';

function formatTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return '00:00.0';
  const tenths = Math.round(value * 10);
  const minutes = Math.floor(tenths / 600);
  const seconds = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${String(minutes).padStart(2, '0')}:${seconds}`;
}

export function ClipPlayer({ file, onClose, onShowPath, onDelete }: {
  file: HuskClipFile;
  onClose: () => void;
  onShowPath: (value: string) => void;
  onDelete?: (file: HuskClipFile) => Promise<void> | void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRefs = useRef<Array<HTMLAudioElement | null>>([]);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [masterVolume, setMasterVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [markIn, setMarkIn] = useState(-1);
  const [markOut, setMarkOut] = useState(-1);
  const [precise, setPrecise] = useState(false);
  const [audio, setAudio] = useState<HuskClipAudio | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [useTracks, setUseTracks] = useState(true);
  const [trackVolumes, setTrackVolumes] = useState<number[]>([]);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState('');

  const loadAudio = useCallback(async () => {
    if (!file.isVideo) return;
    setAudioBusy(true);
    try {
      const result = await huskApi.prepareClipAudio(file.path, file.audioTracks);
      setAudio(result);
      setTrackVolumes((current) => result.tracks.map((_, index) => current[index] ?? 1));
      if (result.tracks.length > 1) setStatus(`Found ${result.trackCount} audio tracks. Use the sliders to balance them.`);
      else if (result.trackCount > 1 && !result.ok) setStatus(`Could not split every track. ${result.error}`);
      else if (result.trackCount > 1 && !result.ffmpeg) setStatus(`${result.trackCount} audio tracks found. Download ffmpeg for per-track volume control.`);
      else setStatus('');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not prepare the audio tracks.');
    } finally {
      setAudioBusy(false);
    }
  }, [file.isVideo, file.path, file.audioTracks]);

  useEffect(() => {
    setPosition(0);
    setDuration(0);
    setPlaying(false);
    setMarkIn(-1);
    setMarkOut(-1);
    setStatus('');
    setAudio(null);
    setTrackVolumes([]);
    void loadAudio();
  }, [file.path, loadAudio]);

  const activeTracks = useTracks && audio ? audio.tracks : [];

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.volume = masterVolume;
      // When separate tracks are active, mute the video's own audio to avoid doubling.
      video.muted = muted || activeTracks.length > 0;
      video.playbackRate = rate;
    }
    activeTracks.forEach((_, index) => {
      const element = trackRefs.current[index];
      if (!element) return;
      element.volume = Math.max(0, Math.min(1, masterVolume * (trackVolumes[index] ?? 1)));
      element.muted = muted;
      element.playbackRate = rate;
    });
    if (activeTracks.length === 0) {
      trackRefs.current.forEach((element) => { try { element?.pause(); } catch { /* ignore */ } });
    }
  }, [masterVolume, muted, rate, activeTracks, trackVolumes, file.path]);

  function syncTracks(play: boolean) {
    const video = videoRef.current;
    if (!video) return;
    activeTracks.forEach((_, index) => {
      const element = trackRefs.current[index];
      if (!element) return;
      if (Math.abs(element.currentTime - video.currentTime) > 0.25) element.currentTime = video.currentTime;
      element.playbackRate = video.playbackRate;
      element.volume = Math.max(0, Math.min(1, masterVolume * (trackVolumes[index] ?? 1)));
      element.muted = muted;
      if (play) void element.play().catch(() => { });
      else element.pause();
    });
  }

  function toggle() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch((error: unknown) => setStatus(error instanceof Error ? error.message : 'Could not play this clip.'));
      syncTracks(true);
    } else {
      video.pause();
      syncTracks(false);
    }
  }

  function seek(value: number) {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.max(0, Math.min(Number.isFinite(video.duration) ? video.duration : value, value));
    video.currentTime = next;
    setPosition(next);
    syncTracks(!video.paused);
  }

  function step(frames: number) {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    syncTracks(false);
    seek(video.currentTime + frames / 30);
    setStatus(`Frame step ${frames > 0 ? '+' : ''}${frames}`);
  }

  async function enableFfmpeg() {
    setStatus('Downloading ffmpeg (about 80 MB)...');
    const result = await huskApi.downloadFfmpeg().catch((error: unknown) => ({ ok: false, path: '', error: error instanceof Error ? error.message : 'Download failed.' }));
    if (!result.ok) { setStatus(`Download failed. ${result.error}`); return; }
    setStatus('ffmpeg ready. Preparing audio tracks...');
    await loadAudio();
  }

  async function exportClip(mode: 'trim' | 'frame') {
    if (exporting) return;
    setExporting(true);
    try {
      if (mode === 'trim') {
        if (markIn < 0 || markOut <= markIn) { setStatus('Set IN and OUT first. OUT must be after IN.'); return; }
        setStatus('Exporting a new copy...');
        const volumes = useTracks && audio && audio.tracks.length > 1 ? trackVolumes : [];
        const result = await huskApi.exportClip({ video: file.path, sidecars: file.audioTracks, mode, start: markIn, end: markOut, precise, volumes });
        if (result.cancelled) setStatus('Export cancelled.');
        else setStatus(result.ok ? `Saved: ${result.path}` : `Export failed. ${result.output.slice(-200)}`);
      } else {
        setStatus('Saving frame...');
        const result = await huskApi.exportClip({ video: file.path, sidecars: file.audioTracks, mode, position });
        setStatus(result.ok ? `Saved: ${result.path}` : `Could not save the frame. ${result.output.slice(-200)}`);
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      else if (event.key === ' ' || event.key === 'k') { event.preventDefault(); toggle(); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); const video = videoRef.current; if (video) seek(video.currentTime - 5); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); const video = videoRef.current; if (video) seek(video.currentTime + 5); }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  });

  const selected = markIn >= 0 && markOut > markIn;
  const tracks = audio?.trackCount || file.audioTracks.length;
  const hasFfmpeg = audio?.ffmpeg === true;
  const canMixTracks = (audio?.tracks.length || 0) > 1;

  return <div id="veil" className="on" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="clip-player" role="dialog" aria-modal="true" aria-label={file.name}>
      <header className="clip-player-head">
        <div><strong>{file.name}</strong><span>{new Date(file.date).toLocaleString()}{tracks ? ` - ${tracks} audio track${tracks === 1 ? '' : 's'}` : ''}</span></div>
        <button type="button" className="button secondary" onClick={onClose}>Close</button>
      </header>

      {file.isVideo ? <div className="clip-stage">
        <video
          ref={videoRef}
          src={clipMediaUrl(file.path)}
          preload="metadata"
          playsInline
          onClick={toggle}
          onLoadedMetadata={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
          onTimeUpdate={(event) => {
            const video = event.currentTarget;
            setPosition(video.currentTime);
            if (playing) syncTracks(true);
          }}
          onPlay={() => { setPlaying(true); syncTracks(true); }}
          onPause={() => { setPlaying(false); syncTracks(false); }}
          onEnded={() => { setPlaying(false); syncTracks(false); }}
          onSeeked={() => syncTracks(!videoRef.current?.paused)}
          onRateChange={(event) => {
            const video = event.currentTarget;
            trackRefs.current.forEach((element) => { if (element) element.playbackRate = video.playbackRate; });
          }}
          onError={() => setStatus('Windows could not play this file (codec missing?). Use "Show in folder" to open it in another player.')}
        />
        {activeTracks.map((track, index) => <audio
          key={track.url}
          ref={(element) => { trackRefs.current[index] = element; }}
          src={track.url}
          preload="auto"
          onError={() => setStatus(`Could not load ${track.label.toLowerCase()}.`)}
        />)}
      </div> : <div className="clip-stage image">
        <img src={clipMediaUrl(file.path)} alt={file.name} onError={() => setStatus('Could not open this image.')} />
      </div>}

      {file.isVideo && <div className="clip-controls">
        <div className="clip-timeline">
          <input type="range" min={0} max={duration || 0} step={0.01} value={Math.min(position, duration || 0)}
            onChange={(event) => seek(Number(event.target.value))} aria-label="Clip position" />
          <span>{formatTime(position)} / {formatTime(duration)}</span>
        </div>
        <div className="clip-buttons">
          <button type="button" className="button secondary" onClick={() => seek(position - 5)} title="Back 5 seconds">-5s</button>
          <button type="button" className="button primary" onClick={toggle}>{playing ? 'Pause' : 'Play'}</button>
          <button type="button" className="button secondary" onClick={() => seek(position + 5)} title="Forward 5 seconds">+5s</button>
          <button type="button" className="button secondary" onClick={() => step(-1)} title="Previous frame">Step -</button>
          <button type="button" className="button secondary" onClick={() => step(1)} title="Next frame">Step +</button>
          <label className="clip-speed">Speed <select value={rate} onChange={(event) => setRate(Number(event.target.value))}>
            {[0.25, 0.5, 1, 1.5, 2].map((value) => <option key={value} value={value}>{value}x</option>)}
          </select></label>
          <label className="clip-volume">Master <input type="range" min={0} max={1} step={0.01} value={masterVolume} onChange={(event) => setMasterVolume(Number(event.target.value))} /></label>
          <button type="button" className="button secondary" onClick={() => setMuted((value) => !value)}>{muted ? 'Unmute' : 'Mute'}</button>
        </div>

        {canMixTracks && <div className="clip-track-audio">
          <label className="clip-track-toggle"><input type="checkbox" checked={useTracks} onChange={(event) => setUseTracks(event.target.checked)} /> Per-track audio levels</label>
          {useTracks && <div className="clip-track-list">
            {audio?.tracks.map((track, index) => <label key={track.url} className="clip-track-row">
              <span>{track.label}</span>
              <input type="range" min={0} max={1} step={0.01} value={trackVolumes[index] ?? 1}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setTrackVolumes((current) => {
                    const next = [...current];
                    next[index] = value;
                    return next;
                  });
                }} />
              <b>{Math.round((trackVolumes[index] ?? 1) * 100)}%</b>
            </label>)}
          </div>}
        </div>}

        <div className="clip-buttons marks">
          <button type="button" className="button secondary" onClick={() => setMarkIn(position)}>Mark IN at {formatTime(position)}</button>
          <button type="button" className="button secondary" onClick={() => setMarkOut(position)}>Mark OUT at {formatTime(position)}</button>
          <button type="button" className="button secondary ghost" onClick={() => { setMarkIn(-1); setMarkOut(-1); }} disabled={markIn < 0 && markOut < 0}>Clear marks</button>
          <span className="clip-marks">IN {markIn >= 0 ? formatTime(markIn) : '--'} / OUT {markOut >= 0 ? formatTime(markOut) : '--'}{selected ? ` (${(markOut - markIn).toFixed(1)} s)` : ''}</span>
        </div>
        <div className="clip-buttons marks">
          <label className="clip-speed"><input type="checkbox" checked={precise} onChange={(event) => setPrecise(event.target.checked)} /> Precise cut (re-encode)</label>
          <button type="button" className="button secondary" onClick={() => void exportClip('trim')} disabled={exporting || !hasFfmpeg || !selected}>Export trim</button>
          <button type="button" className="button secondary" onClick={() => void exportClip('frame')} disabled={exporting || !hasFfmpeg}>Save frame</button>
          {!hasFfmpeg && <button type="button" className="button secondary" onClick={() => void enableFfmpeg()} disabled={exporting || audioBusy}>Download ffmpeg (80 MB)</button>}
        </div>
      </div>}

      <footer className="clip-player-foot">
        <span>{audioBusy ? 'Checking audio tracks...' : status || (tracks > 1 ? 'Separate audio tracks can be balanced with the sliders.' : 'Local file playback. Nothing is uploaded. Shortcuts: Space play/pause, arrows seek, I/O marks, M mute.')}</span>
        <div className="actions"><button type="button" className="button secondary small" onClick={() => onShowPath(file.path)}>Show in folder</button>{onDelete && <button type="button" className="button secondary small" onClick={() => { if (confirm('Delete this clip and its sidecar files? This cannot be undone.')) void onDelete(file); }}>Delete</button>}</div>
      </footer>
    </div>
  </div>;
}
