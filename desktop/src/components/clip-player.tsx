'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clipMediaUrl, huskApi } from '@/lib/husk-api';
import { useDialog } from '@/lib/use-dialog';

type StatusKind = 'info' | 'good' | 'error';

function formatTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return '00:00.0';
  const tenths = Math.round(value * 10);
  const minutes = Math.floor(tenths / 600);
  const seconds = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${String(minutes).padStart(2, '0')}:${seconds}`;
}

function formatWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function fallbackFormatBytes(value: number) {
  if (!Number.isFinite(value) || value < 0) return '0 B';
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
  return `${size >= 10 ? size.toFixed(0) : size.toFixed(1)} ${units[unit]}`;
}

function PlayIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5Z" /></svg>;
}

function PauseIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.5v13M15.5 5.5v13" /></svg>;
}

function SkipBackIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6v12" /><path d="M18 6 9 12l9 6Z" /></svg>;
}

function SkipForwardIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6v12" /><path d="m6 6 9 6-9 6Z" /></svg>;
}

function FrameIcon({ direction }: { direction: 'back' | 'forward' }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="5" width="10" height="14" rx="1.5" />{direction === 'back' ? <path d="M4 5v14M11 12H4" /> : <path d="M20 5v14M13 12h7" />}</svg>;
}

function VolumeIcon({ muted }: { muted: boolean }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4Z" />{muted ? <path d="m16 9 5 6m0-6-5 6" /> : <><path d="M15.5 9a4.2 4.2 0 0 1 0 6" /><path d="M18 6.5a7.5 7.5 0 0 1 0 11" /></>}</svg>;
}

function ChevronIcon({ direction }: { direction: 'left' | 'right' }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={direction === 'left' ? 'm14.5 6-6 6 6 6' : 'm9.5 6 6 6-6 6'} /></svg>;
}

function CloseIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>;
}

export function ClipPlayer({ file, files, formatBytes, onNavigate, onClose, onShowPath, onOpenPath, onDelete, onFileCreated }: {
  file: HuskClipFile;
  files?: HuskClipFile[];
  formatBytes?: (value: number) => string;
  onNavigate?: (file: HuskClipFile) => void;
  onClose: () => void;
  onShowPath: (value: string) => void;
  onOpenPath?: (value: string) => void;
  onDelete?: (file: HuskClipFile) => Promise<void> | void;
  onFileCreated?: (path: string) => void;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialog(dialogRef, onClose);

  const videoRef = useRef<HTMLVideoElement>(null);
  const playRef = useRef<HTMLButtonElement | null>(null);
  const trackRefs = useRef<Array<HTMLAudioElement | null>>([]);
  const stopAtRef = useRef<number | null>(null);
  const audioRequest = useRef(0);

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
  const [exporting, setExporting] = useState<'' | 'trim' | 'frame'>('');
  const [downloading, setDownloading] = useState(false);
  const [lastExport, setLastExport] = useState<{ path: string; mode: 'trim' | 'frame' } | null>(null);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [status, setStatus] = useState('');
  const [statusKind, setStatusKind] = useState<StatusKind>('info');

  const tracksKey = file.audioTracks.join('\n');
  const loadAudio = useCallback(async () => {
    const request = ++audioRequest.current;
    if (!file.isVideo) { setAudio(null); setAudioBusy(false); return; }
    setAudioBusy(true);
    try {
      const result = await huskApi.prepareClipAudio(file.path, file.audioTracks);
      if (request !== audioRequest.current) return;
      setAudio(result);
      setTrackVolumes((current) => result.tracks.map((_, index) => current[index] ?? 1));
      if (result.trackCount > 1 && !result.ok) {
        setStatus(`Could not split every track. ${result.error || 'FFmpeg reported a problem.'}`);
        setStatusKind('error');
      } else if (result.trackCount > 1 && !result.ffmpeg) {
        setStatus(`${result.trackCount} audio tracks found. Download FFmpeg for per-track volume control.`);
        setStatusKind('info');
      } else if (result.tracks.length > 1) {
        setStatus(`Found ${result.trackCount} audio tracks. Use the sliders to balance them.`);
        setStatusKind('info');
      }
    } catch (error) {
      if (request !== audioRequest.current) return;
      setStatus(error instanceof Error ? error.message : 'Could not prepare the audio tracks.');
      setStatusKind('error');
    } finally {
      if (request === audioRequest.current) setAudioBusy(false);
    }
  }, [file.isVideo, file.path, tracksKey]);

  // Start keyboard focus on Play (not the first header button) so Space plays
  // the clip instead of activating "Previous clip". useDialog's effect runs first.
  useEffect(() => {
    if (file.isVideo) playRef.current?.focus();
  }, [file.path, file.isVideo]);

  useEffect(() => {
    audioRequest.current += 1;
    setPosition(0);
    setDuration(0);
    setPlaying(false);
    setMarkIn(-1);
    setMarkOut(-1);
    setStatus('');
    setStatusKind('info');
    setAudio(null);
    setTrackVolumes([]);
    setDimensions(null);
    setLastExport(null);
    setDeleteArmed(false);
    setExporting('');
    setMuted(false);
    setMasterVolume(1);
    setRate(1);
    void loadAudio();
    return () => { audioRequest.current += 1; };
  }, [file.path, loadAudio]);

  const activeTracks = useMemo(() => (useTracks && audio ? audio.tracks : []), [useTracks, audio]);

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

  function currentPosition() {
    return videoRef.current?.currentTime ?? position;
  }

  function setInfo(text: string) {
    setStatus(text);
    setStatusKind('info');
  }

  function setGood(text: string) {
    setStatus(text);
    setStatusKind('good');
  }

  function setError(text: string) {
    setStatus(text);
    setStatusKind('error');
  }

  async function startPlayback(stopAt?: number) {
    const video = videoRef.current;
    if (!video) return;
    stopAtRef.current = stopAt ?? null;
    try {
      await video.play();
      syncTracks(true);
    } catch (error) {
      stopAtRef.current = null;
      setError(error instanceof Error ? error.message : 'Could not play this clip.');
    }
  }

  function toggle() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void startPlayback();
    } else {
      stopAtRef.current = null;
      video.pause();
      syncTracks(false);
    }
  }

  function seek(value: number, keepStop = false) {
    const video = videoRef.current;
    if (!video) return;
    if (!keepStop) stopAtRef.current = null;
    const limit = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration;
    const next = Math.max(0, Math.min(limit || 0, Number.isFinite(value) ? value : 0));
    video.currentTime = next;
    setPosition(next);
    syncTracks(!video.paused);
  }

  function seekBy(delta: number) {
    seek(currentPosition() + delta);
  }

  function step(frames: number) {
    const video = videoRef.current;
    if (!video) return;
    stopAtRef.current = null;
    video.pause();
    syncTracks(false);
    const next = video.currentTime + frames / 30;
    seek(next);
    setInfo(`Frame step ${frames > 0 ? '+' : ''}${frames} at ${formatTime(Math.max(0, next))}`);
  }

  function markInHere() {
    if (!file.isVideo) return;
    const at = currentPosition();
    setMarkIn(at);
    setMarkOut((current) => (current >= 0 && current <= at ? -1 : current));
    setInfo(`IN marked at ${formatTime(at)}`);
  }

  function markOutHere() {
    if (!file.isVideo) return;
    const at = currentPosition();
    if (markIn >= 0 && at <= markIn + 0.005) {
      setError('OUT must be after IN. Move forward, then mark OUT again.');
      return;
    }
    setMarkOut(at);
    setInfo(`OUT marked at ${formatTime(at)}`);
  }

  function clearMarks() {
    setMarkIn(-1);
    setMarkOut(-1);
    setInfo('Trim marks cleared.');
  }

  function playSelection() {
    const video = videoRef.current;
    if (!video) return;
    if (markIn < 0 || markOut <= markIn) {
      setError('Set IN and OUT first. OUT must be after IN.');
      return;
    }
    video.pause();
    syncTracks(false);
    stopAtRef.current = null;
    seek(markIn);
    void startPlayback(markOut);
  }

  function toggleMute() {
    setMuted((value) => {
      setInfo(!value ? 'Audio muted.' : 'Audio unmuted.');
      return !value;
    });
  }

  async function enableFfmpeg() {
    if (downloading) return;
    setDownloading(true);
    setInfo('Downloading FFmpeg (about 80 MB)...');
    try {
      const result = await huskApi.downloadFfmpeg();
      if (!result.ok) { setError(`Download failed. ${result.error || 'No details.'}`); return; }
      setInfo('FFmpeg ready. Preparing audio tracks...');
      await loadAudio();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Download failed.');
    } finally {
      setDownloading(false);
    }
  }

  async function exportClip(mode: 'trim' | 'frame') {
    if (exporting || downloading) return;
    if (mode === 'trim' && (markIn < 0 || markOut <= markIn)) {
      setError('Set IN and OUT first. OUT must be after IN.');
      return;
    }
    setExporting(mode);
    setLastExport(null);
    setInfo(mode === 'trim' ? 'Exporting a new trimmed copy...' : 'Saving frame...');
    try {
      if (mode === 'trim') {
        const volumes = useTracks && audio && audio.tracks.length > 1 ? trackVolumes : [];
        const result = await huskApi.exportClip({
          video: file.path,
          sidecars: file.audioTracks,
          mode,
          start: markIn,
          end: markOut,
          precise,
          volumes,
        });
        if (result.cancelled) setInfo('Export cancelled.');
        else if (result.ok) {
          setLastExport({ path: result.path, mode });
          setGood('Saved a new trimmed copy.');
          onFileCreated?.(result.path);
        } else {
          setError(`Export failed. ${(result.output || '').slice(-240).trim() || 'FFmpeg reported a problem.'}`);
        }
      } else {
        const result = await huskApi.exportClip({
          video: file.path,
          sidecars: file.audioTracks,
          mode,
          position: currentPosition(),
        });
        if (result.cancelled) setInfo('Export cancelled.');
        else if (result.ok) {
          setLastExport({ path: result.path, mode });
          setGood('Saved the frame image.');
          onFileCreated?.(result.path);
        } else {
          setError(`Could not save the frame. ${(result.output || '').slice(-240).trim() || 'FFmpeg reported a problem.'}`);
        }
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Export failed.');
    } finally {
      setExporting('');
    }
  }

  async function handleDelete() {
    if (!onDelete || deleting) return;
    setDeleting(true);
    setInfo('Moving clip to the Recycle Bin...');
    try {
      await onDelete(file);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not delete the clip.');
      setDeleteArmed(false);
    } finally {
      setDeleting(false);
    }
  }

  function navigate(delta: number) {
    if (!files || files.length < 2 || !onNavigate) return;
    const current = files.findIndex((item) => item.path === file.path);
    const next = files[(current + delta + files.length) % files.length];
    if (next && next.path !== file.path) onNavigate(next);
  }

  // Stable keyboard handler reads current actions through a ref so it does not
  // re-register on every timeupdate.
  const actionsRef = useRef({
    toggle,
    seekBy,
    step,
    markInHere,
    markOutHere,
    clearMarks,
    playSelection,
    toggleMute,
    seek,
    getDuration: () => duration,
  });
  actionsRef.current = {
    toggle,
    seekBy,
    step,
    markInHere,
    markOutHere,
    clearMarks,
    playSelection,
    toggleMute,
    seek,
    getDuration: () => duration,
  };

  useEffect(() => {
    if (!file.isVideo) return undefined;
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
      const actions = actionsRef.current;
      const key = event.key;
      if (key === ' ' || key === 'Spacebar') {
        if (target?.closest('button, a, [role="button"], summary')) return;
        event.preventDefault();
        actions.toggle();
        return;
      }
      if (key === 'Escape') return;
      const lower = key.toLowerCase();
      if (lower === 'k') { event.preventDefault(); actions.toggle(); }
      else if (key === 'ArrowLeft' || lower === 'j') { event.preventDefault(); actions.seekBy(event.shiftKey ? -1 : -5); }
      else if (key === 'ArrowRight' || lower === 'l') { event.preventDefault(); actions.seekBy(event.shiftKey ? 1 : 5); }
      else if (key === ',' || key === '<') { event.preventDefault(); actions.step(-1); }
      else if (key === '.' || key === '>') { event.preventDefault(); actions.step(1); }
      else if (lower === 'i') { event.preventDefault(); actions.markInHere(); }
      else if (lower === 'o') { event.preventDefault(); actions.markOutHere(); }
      else if (lower === 'x') { event.preventDefault(); actions.clearMarks(); }
      else if (lower === 'm') { event.preventDefault(); actions.toggleMute(); }
      else if (lower === 'p') { event.preventDefault(); actions.playSelection(); }
      else if (key === 'Home') { event.preventDefault(); actions.seek(0); }
      else if (key === 'End') { event.preventDefault(); actions.seek(actions.getDuration()); }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [file.isVideo]);

  const selected = markIn >= 0 && markOut > markIn;
  const selectedDuration = selected ? markOut - markIn : 0;
  const tracks = audio?.trackCount || file.audioTracks.length;
  const hasFfmpeg = audio?.ffmpeg === true;
  const canMixTracks = (audio?.tracks.length || 0) > 1;
  const sizeLabel = formatBytes ? formatBytes(file.size) : fallbackFormatBytes(file.size);
  const dateLabel = formatWhen(file.date);
  const playerIndex = files ? files.findIndex((item) => item.path === file.path) : -1;
  const canNavigate = !!files && files.length > 1 && !!onNavigate;
  const metaParts = [
    file.isVideo ? 'Video' : 'Image',
    dateLabel,
    sizeLabel,
    dimensions ? `${dimensions.width} x ${dimensions.height}` : '',
    tracks ? `${tracks} audio track${tracks === 1 ? '' : 's'}` : '',
  ].filter(Boolean);

  function trackPosition(value: number) {
    const ratio = duration > 0 ? Math.max(0, Math.min(1, value / duration)) : 0;
    return `calc(7px + (100% - 14px) * ${ratio})`;
  }

  function trackSpan(start: number, end: number) {
    const ratio = duration > 0 ? Math.max(0, Math.min(1, (end - start) / duration)) : 0;
    return `calc((100% - 14px) * ${ratio})`;
  }

  const footerHint = file.isVideo
    ? 'Space/K play/pause · J/L seek · I/O marks · P play selection · M mute · Esc close'
    : 'Image preview. Local file only. Esc closes this viewer.';
  const statusText = audioBusy ? 'Checking audio tracks...' : status || footerHint;

  return <div id="veil" className="on clip-veil" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={dialogRef} className="clip-player" role="dialog" aria-modal="true" aria-labelledby="clip-player-title">
      <header className="clip-player-head">
        <div className="clip-player-title">
          <div className="clip-player-kicker">
            {file.isVideo ? 'Video clip' : 'Image'}{playerIndex >= 0 ? ` · ${playerIndex + 1} of ${files?.length || 1}` : ''}
          </div>
          <strong id="clip-player-title" title={file.name}>{file.name}</strong>
          <span className="clip-player-meta">{metaParts.join(' · ')}</span>
        </div>
        <div className="clip-player-nav">
          {canNavigate && <>
            <button type="button" className="icon-button secondary" aria-label="Previous clip" title="Previous clip" onClick={() => navigate(-1)}><ChevronIcon direction="left" /></button>
            <button type="button" className="icon-button secondary" aria-label="Next clip" title="Next clip" onClick={() => navigate(1)}><ChevronIcon direction="right" /></button>
          </>}
          <button type="button" className="icon-button secondary" aria-label="Close clip player" title="Close (Esc)" onClick={onClose}><CloseIcon /></button>
        </div>
      </header>

      {file.isVideo ? <div className="clip-stage">
        <video
          ref={videoRef}
          src={clipMediaUrl(file.path)}
          preload="metadata"
          playsInline
          title="Click to play or pause"
          onClick={toggle}
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            setDuration(Number.isFinite(video.duration) ? video.duration : 0);
            if (video.videoWidth && video.videoHeight) setDimensions({ width: video.videoWidth, height: video.videoHeight });
          }}
          onTimeUpdate={(event) => {
            const video = event.currentTarget;
            const stopAt = stopAtRef.current;
            if (stopAt !== null && video.currentTime >= stopAt - 0.005) {
              stopAtRef.current = null;
              video.pause();
              video.currentTime = stopAt;
              setPosition(stopAt);
              syncTracks(false);
              setInfo(`Stopped at OUT (${formatTime(stopAt)}).`);
              return;
            }
            setPosition(video.currentTime);
            if (playing) syncTracks(true);
          }}
          onPlay={() => { setPlaying(true); syncTracks(true); }}
          onPause={() => { setPlaying(false); syncTracks(false); }}
          onEnded={() => { setPlaying(false); stopAtRef.current = null; syncTracks(false); }}
          onSeeked={() => syncTracks(!videoRef.current?.paused)}
          onRateChange={(event) => {
            const video = event.currentTarget;
            trackRefs.current.forEach((element) => { if (element) element.playbackRate = video.playbackRate; });
          }}
          onError={() => setError('Windows could not play this file (codec missing?). Use "Show in folder" to open it in another player.')}
        />
        {activeTracks.map((track, index) => <audio
          key={track.url}
          ref={(element) => { trackRefs.current[index] = element; }}
          src={track.url}
          preload="auto"
          onError={() => setError(`Could not load ${track.label.toLowerCase()}.`)}
        />)}
      </div> : <div className="clip-stage image">
        <img
          src={clipMediaUrl(file.path)}
          alt={file.name}
          onLoad={(event) => {
            const image = event.currentTarget;
            if (image.naturalWidth && image.naturalHeight) setDimensions({ width: image.naturalWidth, height: image.naturalHeight });
          }}
          onError={() => setError('Could not open this image.')}
        />
      </div>}

      {file.isVideo && <div className="clip-controls">
        <div className="clip-timeline">
          <div className="clip-timeline-track">
            {selected && <span className="clip-trim-range" aria-hidden="true" style={{
              left: trackPosition(markIn),
              width: trackSpan(markIn, markOut),
            }} />}
            {markIn >= 0 && <span className="clip-marker in" aria-hidden="true" data-label="IN" style={{ left: trackPosition(markIn) }} title={`IN ${formatTime(markIn)}`} />}
            {markOut >= 0 && <span className="clip-marker out" aria-hidden="true" data-label="OUT" style={{ left: trackPosition(markOut) }} title={`OUT ${formatTime(markOut)}`} />}
            <input
              type="range"
              className="clip-scrub"
              min={0}
              max={duration || 0}
              step={0.01}
              value={Math.min(position, duration || 0)}
              aria-label="Clip position"
              aria-valuetext={`${formatTime(position)} of ${formatTime(duration)}`}
              onChange={(event) => seek(Number(event.target.value))}
            />
          </div>
          <span className="clip-time">{formatTime(position)} <small>/ {formatTime(duration)}</small></span>
        </div>

        <div className="clip-buttons clip-transport">
          <button type="button" className="icon-button secondary" onClick={() => seekBy(-5)} title="Back 5 seconds (J)" aria-label="Back 5 seconds"><SkipBackIcon /></button>
          <button type="button" className="icon-button secondary" onClick={() => step(-1)} title="Previous frame (,)" aria-label="Previous frame"><FrameIcon direction="back" /></button>
          <button ref={playRef} type="button" className="icon-button primary clip-play" onClick={toggle} title={playing ? 'Pause (Space)' : 'Play (Space)'} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <PauseIcon /> : <PlayIcon />}</button>
          <button type="button" className="icon-button secondary" onClick={() => step(1)} title="Next frame (.)" aria-label="Next frame"><FrameIcon direction="forward" /></button>
          <button type="button" className="icon-button secondary" onClick={() => seekBy(5)} title="Forward 5 seconds (L)" aria-label="Forward 5 seconds"><SkipForwardIcon /></button>
          <label className="clip-speed">Speed
            <select value={rate} onChange={(event) => setRate(Number(event.target.value))} aria-label="Playback speed">
              {[0.25, 0.5, 1, 1.5, 2].map((value) => <option key={value} value={value}>{value}x</option>)}
            </select>
          </label>
          <div className="clip-volume">
            <button type="button" className={`icon-button subtle ${muted ? 'active' : ''}`} onClick={toggleMute} title={muted ? 'Unmute (M)' : 'Mute (M)'} aria-label={muted ? 'Unmute' : 'Mute'}><VolumeIcon muted={muted} /></button>
            <input type="range" min={0} max={1} step={0.01} value={masterVolume} aria-label="Volume" onChange={(event) => setMasterVolume(Number(event.target.value))} />
            <b>{Math.round(masterVolume * 100)}%</b>
          </div>
        </div>

        <div className="clip-buttons clip-edit-row">
          <button type="button" className="button secondary clip-mark-button" onClick={markInHere} title="Set IN at the current position (I)">Set IN <kbd>I</kbd></button>
          <button type="button" className="button secondary clip-mark-button" onClick={markOutHere} title="Set OUT at the current position (O)">Set OUT <kbd>O</kbd></button>
          <button type="button" className="button secondary clip-mark-button" onClick={playSelection} disabled={!selected || exporting !== ''} title="Play from IN to OUT (P)">Play selection <kbd>P</kbd></button>
          <button type="button" className="icon-button subtle" onClick={clearMarks} disabled={markIn < 0 && markOut < 0} title="Clear trim marks (X)" aria-label="Clear trim marks"><CloseIcon /></button>
          <span className="clip-marks">
            {selected
              ? <>IN <b>{formatTime(markIn)}</b> → OUT <b>{formatTime(markOut)}</b> <em>({selectedDuration.toFixed(1)} s)</em></>
              : markIn >= 0
                ? <>IN <b>{formatTime(markIn)}</b> / OUT <b>--</b></>
                : markOut >= 0
                  ? <>IN <b>--</b> / OUT <b>{formatTime(markOut)}</b></>
                  : 'Set IN and OUT to trim'}
          </span>
        </div>

        <div className="clip-export-row">
          <label className="inline-check clip-precise">
            <input type="checkbox" checked={precise} onChange={(event) => setPrecise(event.target.checked)} disabled={!!exporting || downloading} />
            Precise cut (re-encode)
          </label>
          <div className="clip-export-actions">
            <button type="button" className="button secondary" onClick={() => void exportClip('trim')} disabled={!hasFfmpeg || !selected || !!exporting || downloading}>
              {exporting === 'trim' ? 'Exporting...' : 'Export trim'}
            </button>
            <button type="button" className="button secondary" onClick={() => void exportClip('frame')} disabled={!hasFfmpeg || !!exporting || downloading}>
              {exporting === 'frame' ? 'Saving...' : 'Save frame'}
            </button>
            {!hasFfmpeg && <button type="button" className="button secondary" onClick={() => void enableFfmpeg()} disabled={!!exporting || downloading || audioBusy}>
              {downloading ? 'Downloading...' : 'Download FFmpeg (80 MB)'}
            </button>}
          </div>
        </div>

        {canMixTracks && <div className="clip-track-audio">
          <div className="clip-track-head">
            <label className="clip-track-toggle"><input type="checkbox" checked={useTracks} onChange={(event) => setUseTracks(event.target.checked)} /> Per-track audio levels</label>
            <button type="button" className="button ghost small" onClick={() => setTrackVolumes(audio?.tracks.map(() => 1) ?? [])} disabled={!!exporting}>Reset levels</button>
          </div>
          {useTracks && <div className="clip-track-list">
            {audio?.tracks.map((track, index) => <label key={track.url} className="clip-track-row">
              <span title={track.kind === 'embedded' ? 'Embedded audio track' : 'Sidecar audio file'}>{track.label}</span>
              <input type="range" min={0} max={1} step={0.01} value={trackVolumes[index] ?? 1} aria-label={`${track.label} volume`}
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
      </div>}

      {lastExport && <div className="clip-export-result" role="status">
        <div className="clip-export-copy">
          <strong>{lastExport.mode === 'trim' ? 'Trimmed copy saved' : 'Frame saved'}</strong>
          <span className="path-inline" title={lastExport.path}>{lastExport.path}</span>
        </div>
        <div className="actions">
          <button type="button" className="button secondary small" onClick={() => onShowPath(lastExport.path)}>Show in folder</button>
          {onOpenPath && <button type="button" className="button secondary small" onClick={() => onOpenPath(lastExport.path)}>Open file</button>}
        </div>
      </div>}

      <footer className="clip-player-foot">
        <div className={`clip-foot-status ${status ? `kind-${statusKind}` : ''}`} aria-live="polite">
          {audioBusy && !status ? <span className="spinner" aria-hidden="true" /> : status && <span className="clip-status-dot" aria-hidden="true" />}
          <span>{statusText}</span>
        </div>
        <div className="clip-player-actions">
          {onDelete && (deleteArmed ? <>
            <span className="clip-delete-confirm">Delete clip and sidecars?</span>
            <button type="button" className="button danger small" onClick={() => void handleDelete()} disabled={deleting}>{deleting ? 'Deleting...' : 'Delete'}</button>
            <button type="button" className="button ghost small" onClick={() => setDeleteArmed(false)} disabled={deleting}>Cancel</button>
          </> : <button type="button" className="button secondary small" onClick={() => setDeleteArmed(true)}>Delete</button>)}
          <button type="button" className="button secondary small" onClick={() => onShowPath(file.path)}>Show in folder</button>
          <button type="button" className="button secondary small" onClick={onClose}>Close</button>
        </div>
      </footer>
    </div>
  </div>;
}
