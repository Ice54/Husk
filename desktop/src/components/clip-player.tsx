'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { clipMediaUrl, huskApi } from '@/lib/husk-api';
import { useDialog } from '@/lib/use-dialog';

type StatusKind = 'info' | 'good' | 'error';
type PopoverPosition = { left: number; top: number };

function formatTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return '00:00.0';
  const tenths = Math.round(value * 10);
  const minutes = Math.floor(tenths / 600);
  const seconds = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${String(minutes).padStart(2, '0')}:${seconds}`;
}

function formatClock(value: number) {
  if (!Number.isFinite(value) || value < 0) return '00:00';
  const total = Math.floor(value);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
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

function samePosition(current: PopoverPosition | null, next: PopoverPosition) {
  return !!current && Math.abs(current.left - next.left) < 0.5 && Math.abs(current.top - next.top) < 0.5;
}

function folderLabel(filePath: string) {
  const parts = filePath.split(/[\\/]+/).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] || '' : '';
}

function PlayIcon() {
  return <svg viewBox="0 0 24 24" className="clip-glyph-solid" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5Z" /></svg>;
}

function PauseIcon() {
  return <svg viewBox="0 0 24 24" className="clip-glyph-solid" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>;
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

function EditIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 4.2-1 10.8-10.8a2 2 0 0 0-2.8-2.8L5.4 16.2 4 20Z" /><path d="m13.8 6.8 3.4 3.4" /></svg>;
}

function FolderIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" /></svg>;
}

function TrashIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.8h5V7M7 7l.8 12.2h8.4L17 7M10.2 10.5v5.2M13.8 10.5v5.2" /></svg>;
}

function FilmIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M7.5 5v14M16.5 5v14M3.5 9.5h4M3.5 14.5h4M16.5 9.5h4M16.5 14.5h4" /></svg>;
}

function ImageIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m5 17 4.5-4.2 3.2 2.8 2.4-2.1 3.9 3.5" /></svg>;
}

function AudioLevels({
  audio,
  audioBusy,
  muted,
  masterVolume,
  onMasterVolume,
  onToggleMute,
  useTracks,
  onUseTracks,
  trackVolumes,
  onTrackVolume,
  onResetLevels,
  downloading,
  onDownloadFfmpeg,
}: {
  audio: HuskClipAudio | null;
  audioBusy: boolean;
  muted: boolean;
  masterVolume: number;
  onMasterVolume: (value: number) => void;
  onToggleMute: () => void;
  useTracks: boolean;
  onUseTracks: (value: boolean) => void;
  trackVolumes: number[];
  onTrackVolume: (index: number, value: number) => void;
  onResetLevels: () => void;
  downloading: boolean;
  onDownloadFfmpeg: () => void;
}) {
  const tracks = audio?.tracks || [];
  const canMixTracks = tracks.length > 1;
  const hasFfmpeg = audio?.ffmpeg === true;
  return <div className="clip-audio-panel">
    <div className="clip-slider-row">
      <button type="button" className="clip-mini-icon" onClick={onToggleMute} title={muted ? 'Unmute (M)' : 'Mute (M)'} aria-label={muted ? 'Unmute' : 'Mute'}><VolumeIcon muted={muted} /></button>
      <span className="clip-slider-label">Master</span>
      <input type="range" min={0} max={1} step={0.01} value={masterVolume} aria-label="Master volume" onChange={(event) => onMasterVolume(Number(event.target.value))} />
      <b>{Math.round(masterVolume * 100)}%</b>
    </div>

    {audioBusy && <div className="clip-panel-note"><span className="spinner" aria-hidden="true" /> Checking audio tracks...</div>}

    {!audioBusy && canMixTracks && <>
      <div className="clip-audio-head">
        <label className="clip-track-toggle"><input type="checkbox" checked={useTracks} onChange={(event) => onUseTracks(event.target.checked)} /> Per-track audio levels</label>
        <button type="button" className="button ghost small" onClick={onResetLevels}>Reset</button>
      </div>
      {useTracks && <div className="clip-track-list">
        {tracks.map((track, index) => <label key={track.url} className="clip-track-row">
          <span title={track.kind === 'embedded' ? 'Embedded audio track' : 'Sidecar audio file'}>{track.label}</span>
          <input type="range" min={0} max={1} step={0.01} value={trackVolumes[index] ?? 1} aria-label={`${track.label} volume`}
            onChange={(event) => onTrackVolume(index, Number(event.target.value))} />
          <b>{Math.round((trackVolumes[index] ?? 1) * 100)}%</b>
        </label>)}
      </div>}
    </>}

    {!audioBusy && !canMixTracks && audio && !audio.ok && audio.error && <div className="clip-panel-note kind-error">{audio.error}</div>}

    {!audioBusy && !canMixTracks && audio && audio.ok && !hasFfmpeg && audio.trackCount > 1 && <>
      <div className="clip-panel-note">{audio.trackCount} audio tracks found. Download FFmpeg to split and mix them.</div>
      <button type="button" className="button secondary small" onClick={onDownloadFfmpeg} disabled={downloading}>{downloading ? 'Downloading...' : 'Download FFmpeg (80 MB)'}</button>
    </>}

    {!audioBusy && !canMixTracks && audio && audio.ok && hasFfmpeg && <div className="clip-panel-note">{audio.trackCount > 1 ? `${audio.trackCount} tracks found, but they could not be split.` : 'This clip uses its main audio track.'}</div>}

    {!audioBusy && !audio && <div className="clip-panel-note">Preparing audio...</div>}
  </div>;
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
  const videoRef = useRef<HTMLVideoElement>(null);
  const playRef = useRef<HTMLButtonElement | null>(null);
  const speakerRef = useRef<HTMLButtonElement | null>(null);
  const editRef = useRef<HTMLButtonElement | null>(null);
  const trashRef = useRef<HTMLButtonElement | null>(null);
  const mixerRef = useRef<HTMLDivElement | null>(null);
  const deleteRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const trackRefs = useRef<Array<HTMLAudioElement | null>>([]);
  const stopAtRef = useRef<number | null>(null);
  const scrubbingRef = useRef(false);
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
  const [deleteStyle, setDeleteStyle] = useState<PopoverPosition | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [mixerStyle, setMixerStyle] = useState<PopoverPosition | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [status, setStatus] = useState('');
  const [statusKind, setStatusKind] = useState<StatusKind>('info');

  useDialog(dialogRef, onClose, () => {
    if (mixerOpen) {
      setMixerOpen(false);
      speakerRef.current?.focus();
      return true;
    }
    if (deleteArmed) {
      setDeleteArmed(false);
      trashRef.current?.focus();
      return true;
    }
    if (editing) {
      closeEditor();
      return true;
    }
    return false;
  });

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
        setStatus(`Found ${result.trackCount} audio tracks. Use the audio mixer to balance them.`);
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

  // Start keyboard focus on the dock Play button so Space plays the clip.
  // useDialog's effect runs first, so it focuses the first control only if needed.
  useEffect(() => {
    if (file.isVideo) playRef.current?.focus();
  }, [file.path, file.isVideo]);

  // While the viewer is open it owns the whole window: CSS hides the app title
  // bar, notifications and toasts, and locks background scrolling so nothing
  // from the surrounding app can draw over the viewer or shrink its bounds.
  // useLayoutEffect runs before paint so the title bar never flashes on open.
  useLayoutEffect(() => {
    document.body.classList.add('clip-viewer-open');
    return () => { document.body.classList.remove('clip-viewer-open'); };
  }, []);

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
    setDeleteStyle(null);
    setDeleting(false);
    setEditing(false);
    setMixerOpen(false);
    setMixerStyle(null);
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

  // Info/good toasts dismiss themselves; errors stay until the next action.
  useEffect(() => {
    if (!status || statusKind === 'error') return undefined;
    const timer = window.setTimeout(() => {
      setStatus((current) => (current === status ? '' : current));
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [status, statusKind]);

  // While playing, follow the actual video clock each frame so the playhead is
  // smooth and always reflects real playback (never an eased catch-up).
  useEffect(() => {
    if (!playing || !file.isVideo) return undefined;
    let frame = 0;
    const tick = () => {
      const video = videoRef.current;
      if (video && !video.paused && !scrubbingRef.current) setPosition(video.currentTime);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [playing, file.isVideo]);

  // Popovers live inside the player (absolute positioning), so clamp them to the
  // player box rather than the viewport. This keeps them unclipped at any size.
  const positionPopover = useCallback((anchor: HTMLElement | null, popover: HTMLElement | null, fallbackWidth: number, fallbackHeight: number): PopoverPosition => {
    const player = dialogRef.current;
    const playerRect = player?.getBoundingClientRect();
    const bounds = playerRect
      ? { left: playerRect.left, top: playerRect.top, width: playerRect.width, height: playerRect.height }
      : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const width = Math.min(popover?.offsetWidth || fallbackWidth, Math.max(0, bounds.width - 16));
    const height = Math.min(popover?.offsetHeight || fallbackHeight, Math.max(0, bounds.height - 16));
    const rect = anchor?.getBoundingClientRect();
    const anchorCenter = rect ? rect.left + rect.width / 2 : bounds.left + bounds.width / 2;
    const leftViewport = Math.max(bounds.left + 8, Math.min(anchorCenter - width / 2, bounds.left + bounds.width - width - 8));
    let topViewport = rect ? rect.top - height - 10 : bounds.top + bounds.height - height - 24;
    if (topViewport < bounds.top + 8) topViewport = rect ? rect.bottom + 10 : bounds.top + 8;
    topViewport = Math.max(bounds.top + 8, Math.min(topViewport, bounds.top + bounds.height - height - 8));
    return { left: leftViewport - bounds.left, top: topViewport - bounds.top };
  }, []);

  useLayoutEffect(() => {
    if (!mixerOpen) return undefined;
    const update = () => {
      const next = positionPopover(speakerRef.current, mixerRef.current, 300, 260);
      setMixerStyle((current) => (samePosition(current, next) ? current : next));
    };
    update();
    const observer = new ResizeObserver(update);
    if (mixerRef.current) observer.observe(mixerRef.current);
    if (dialogRef.current) observer.observe(dialogRef.current);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [mixerOpen, positionPopover]);

  useEffect(() => {
    if (!mixerOpen) return undefined;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (mixerRef.current?.contains(target) || speakerRef.current?.contains(target)) return;
      setMixerOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    const first = mixerRef.current?.querySelector<HTMLElement>('input, button');
    first?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [mixerOpen]);

  useLayoutEffect(() => {
    if (!deleteArmed) return undefined;
    const update = () => {
      const next = positionPopover(trashRef.current, deleteRef.current, 248, 150);
      setDeleteStyle((current) => (samePosition(current, next) ? current : next));
    };
    update();
    const observer = new ResizeObserver(update);
    if (deleteRef.current) observer.observe(deleteRef.current);
    if (dialogRef.current) observer.observe(dialogRef.current);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [deleteArmed, positionPopover]);

  useEffect(() => {
    if (!deleteArmed) return undefined;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (deleteRef.current?.contains(target) || trashRef.current?.contains(target)) return;
      setDeleteArmed(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    const cancel = deleteRef.current?.querySelector<HTMLElement>('.clip-delete-cancel');
    cancel?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [deleteArmed]);

  function syncTracks(play: boolean, forceSync = false) {
    const video = videoRef.current;
    if (!video) return;
    activeTracks.forEach((_, index) => {
      const element = trackRefs.current[index];
      if (!element) return;
      if (forceSync || Math.abs(element.currentTime - video.currentTime) > 0.25) element.currentTime = video.currentTime;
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

  // Instant hard seek: clicking or dragging the timeline jumps straight to that
  // frame (NVIDIA-overlay style). No easing or catch-up animation.
  function seek(value: number, keepStop = false) {
    const video = videoRef.current;
    if (!video) return;
    if (!keepStop) stopAtRef.current = null;
    const limit = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration;
    const next = Math.max(0, Math.min(limit || 0, Number.isFinite(value) ? value : 0));
    video.currentTime = next;
    setPosition(next);
    syncTracks(!video.paused, true);
  }

  function seekFromPointer(clientX: number) {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const total = duration || (videoRef.current?.duration ?? 0);
    if (total > 0) seek(ratio * total);
  }

  function handleScrubDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    scrubbingRef.current = true;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    seekFromPointer(event.clientX);
    event.currentTarget.focus({ preventScroll: true });
  }

  function handleScrubMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!scrubbingRef.current) return;
    seekFromPointer(event.clientX);
  }

  function endScrub(event: ReactPointerEvent<HTMLDivElement>) {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* ignore */ }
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

  function openMixer() {
    if (mixerOpen) return;
    setDeleteArmed(false);
    setMixerStyle(positionPopover(speakerRef.current, null, 300, 260));
    setMixerOpen(true);
  }

  function closeMixer(restoreFocus = false) {
    setMixerOpen(false);
    setMixerStyle(null);
    if (restoreFocus) speakerRef.current?.focus();
  }

  function toggleDeleteConfirm() {
    if (deleteArmed) { setDeleteArmed(false); return; }
    setMixerOpen(false);
    setMixerStyle(null);
    setDeleteStyle(positionPopover(trashRef.current, null, 248, 150));
    setDeleteArmed(true);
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

  function closeEditor() {
    setEditing(false);
    editRef.current?.focus();
  }

  function toggleEdit() {
    if (!file.isVideo) return;
    setEditing((value) => !value);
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
    navigate,
    toggleEdit,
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
    navigate,
    toggleEdit,
    getDuration: () => duration,
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
      const key = event.key;
      if (key === 'Escape') return;
      const actions = actionsRef.current;
      if (!file.isVideo) {
        if (key === 'ArrowLeft' || key === 'PageUp') { event.preventDefault(); actions.navigate(-1); }
        else if (key === 'ArrowRight' || key === 'PageDown') { event.preventDefault(); actions.navigate(1); }
        return;
      }
      if (key === ' ' || key === 'Spacebar') {
        if (target?.closest('button, a, [role="button"], summary')) return;
        event.preventDefault();
        actions.toggle();
        return;
      }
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
      else if (lower === 'e') { event.preventDefault(); actions.toggleEdit(); }
      else if (key === 'PageUp') { event.preventDefault(); actions.navigate(-1); }
      else if (key === 'PageDown') { event.preventDefault(); actions.navigate(1); }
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
  const sizeLabel = formatBytes ? formatBytes(file.size) : fallbackFormatBytes(file.size);
  const dateLabel = formatWhen(file.date);
  const title = folderLabel(file.path) || file.name;
  const playerIndex = files ? files.findIndex((item) => item.path === file.path) : -1;
  const canNavigate = !!files && files.length > 1 && !!onNavigate;
  const metaParts = [
    playerIndex >= 0 ? `${playerIndex + 1} of ${files?.length || 1}` : '',
    file.isVideo ? 'Video clip' : 'Image',
    dateLabel,
    tracks ? `${tracks} audio track${tracks === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  const specParts = [
    dimensions ? `${dimensions.width} × ${dimensions.height}` : '',
    sizeLabel,
  ].filter(Boolean);
  const ratio = duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0;
  const inRatio = duration > 0 && markIn >= 0 ? Math.max(0, Math.min(1, markIn / duration)) : 0;
  const outRatio = duration > 0 && markOut >= 0 ? Math.max(0, Math.min(1, markOut / duration)) : 0;
  const scrubAttr = duration > 0 ? Math.min(position, duration) : 0;

  return <div id="veil" className="on clip-veil" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={dialogRef} className="clip-player" role="dialog" aria-modal="true" aria-labelledby="clip-player-title">
      <header className="clip-player-head">
        <div className="clip-head-icon" aria-hidden="true">{file.isVideo ? <FilmIcon /> : <ImageIcon />}</div>
        <div className="clip-player-title">
          <strong id="clip-player-title" title={file.name}>{title}</strong>
          <span className="clip-player-sub" title={file.name}>{file.name}</span>
          <span className="clip-player-meta">{metaParts.join(' · ')}</span>
        </div>
        <div className="clip-head-right">
          {specParts.length > 0 && <span className="clip-head-spec">{specParts.join('  |  ')}</span>}
          <button type="button" className="clip-head-close" aria-label="Close clip player" title="Close (Esc)" onClick={onClose}><CloseIcon /></button>
        </div>
      </header>

      <div className={`clip-player-main${editing && file.isVideo ? ' editing' : ''}`}>
        <div className="clip-preview-col">
          <div className={`clip-stage${file.isVideo ? '' : ' image'}`}>
            {file.isVideo ? <>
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
                  if (!video.paused) syncTracks(true);
                }}
                onPlay={() => { setPlaying(true); syncTracks(true); }}
                onPause={() => { setPlaying(false); syncTracks(false); }}
                onEnded={() => { setPlaying(false); stopAtRef.current = null; syncTracks(false); }}
                onSeeked={() => syncTracks(!videoRef.current?.paused)}
                onRateChange={(event) => {
                  const video = event.currentTarget;
                  trackRefs.current.forEach((element) => { if (element) element.playbackRate = video.playbackRate; });
                }}
                onError={() => setError('Windows could not play this file (codec missing?). Use the folder button to open it in another player.')}
              />
              {!playing && <button type="button" className="clip-stage-play" tabIndex={-1} aria-label="Play" title="Play (Space)" onClick={toggle}><PlayIcon /></button>}
              {activeTracks.map((track, index) => <audio
                key={track.url}
                ref={(element) => { trackRefs.current[index] = element; }}
                src={track.url}
                preload="auto"
                onError={() => setError(`Could not load ${track.label.toLowerCase()}.`)}
              />)}
            </> : <img
              src={clipMediaUrl(file.path)}
              alt={file.name}
              onLoad={(event) => {
                const image = event.currentTarget;
                if (image.naturalWidth && image.naturalHeight) setDimensions({ width: image.naturalWidth, height: image.naturalHeight });
              }}
              onError={() => setError('Could not open this image.')}
            />}

            {canNavigate && <>
              <button type="button" className="clip-stage-nav prev" aria-label="Previous clip" title="Previous clip (PageUp)" onClick={() => navigate(-1)}><ChevronIcon direction="left" /></button>
              <button type="button" className="clip-stage-nav next" aria-label="Next clip" title="Next clip (PageDown)" onClick={() => navigate(1)}><ChevronIcon direction="right" /></button>
            </>}

            <div className={`clip-toast-wrap${status ? ' show' : ''}`} aria-live="polite">
              {status && <div className={`clip-toast kind-${statusKind}`} role="status">
                {statusKind === 'good' ? <span className="clip-status-dot" aria-hidden="true" /> : statusKind === 'error' ? <span className="clip-status-dot" aria-hidden="true" /> : null}
                <span>{status}</span>
              </div>}
            </div>
          </div>

          {file.isVideo ? <div className="clip-dock">
            <button ref={playRef} type="button" className="clip-dock-btn clip-dock-play primary" onClick={toggle} title={playing ? 'Pause (Space)' : 'Play (Space)'} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <PauseIcon /> : <PlayIcon />}</button>

            <div className="clip-timeline">
              <div
                ref={trackRef}
                className="clip-scrub"
                role="slider"
                tabIndex={0}
                aria-label="Clip position"
                aria-valuemin={0}
                aria-valuemax={duration || 0}
                aria-valuenow={scrubAttr}
                aria-valuetext={`${formatClock(position)} of ${formatClock(duration)}`}
                onPointerDown={handleScrubDown}
                onPointerMove={handleScrubMove}
                onPointerUp={endScrub}
                onPointerCancel={endScrub}
                onLostPointerCapture={() => { scrubbingRef.current = false; }}
              >
                <div className="clip-scrub-rail" aria-hidden="true">
                  <span className="clip-scrub-fill" style={{ width: `${ratio * 100}%` }} />
                  {selected && <span className="clip-trim-range" style={{ left: `${inRatio * 100}%`, width: `${Math.max(0, outRatio - inRatio) * 100}%` }} />}
                  {markIn >= 0 && <span className="clip-marker in" data-label="IN" style={{ left: `${inRatio * 100}%` }} title={`IN ${formatTime(markIn)}`} />}
                  {markOut >= 0 && <span className="clip-marker out" data-label="OUT" style={{ left: `${outRatio * 100}%` }} title={`OUT ${formatTime(markOut)}`} />}
                  <span className="clip-scrub-knob" style={{ left: `${ratio * 100}%` }} />
                </div>
              </div>
              <span className="clip-time">{formatClock(position)} <small>/ {formatClock(duration)}</small></span>
            </div>

            <div className="clip-dock-actions">
              <div className="clip-volume-quick">
                <button
                  ref={speakerRef}
                  type="button"
                  className={`clip-dock-btn${muted ? ' active' : ''}`}
                  onClick={toggleMute}
                  onContextMenu={(event) => { event.preventDefault(); openMixer(); }}
                  onKeyDown={(event) => {
                    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                      event.preventDefault();
                      event.stopPropagation();
                      openMixer();
                    }
                  }}
                  title={muted ? 'Unmute (M) · Right-click for audio mixer' : 'Mute (M) · Right-click for audio mixer'}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  aria-haspopup="dialog"
                  aria-expanded={mixerOpen}
                  aria-keyshortcuts="Shift+F10"
                ><VolumeIcon muted={muted || masterVolume === 0} /></button>
                <input type="range" className="clip-master-slider" min={0} max={1} step={0.01} value={masterVolume} aria-label="Volume" onChange={(event) => setMasterVolume(Number(event.target.value))} />
              </div>
              <button ref={editRef} type="button" className={`clip-dock-btn clip-edit-toggle${editing ? ' active' : ''}`} onClick={toggleEdit} aria-pressed={editing} aria-controls="clip-inspector" aria-label="Edit clip" title="Edit clip (E)"><EditIcon /><span className="clip-edit-label">Edit</span></button>
              <button type="button" className="clip-dock-btn" onClick={() => onShowPath(file.path)} aria-label="Show in folder" title="Show in folder"><FolderIcon /></button>
              {onDelete && <button ref={trashRef} type="button" className="clip-dock-btn" onClick={toggleDeleteConfirm} aria-label="Delete clip" aria-haspopup="dialog" aria-expanded={deleteArmed} title="Move to Recycle Bin"><TrashIcon /></button>}
            </div>
          </div> : <div className="clip-dock clip-dock-image">
            <div className="clip-dock-spacer" />
            <div className="clip-dock-actions">
              <button type="button" className="clip-dock-btn" onClick={() => onShowPath(file.path)} aria-label="Show in folder" title="Show in folder"><FolderIcon /></button>
              {onDelete && <button ref={trashRef} type="button" className="clip-dock-btn" onClick={toggleDeleteConfirm} aria-label="Delete image" aria-haspopup="dialog" aria-expanded={deleteArmed} title="Move to Recycle Bin"><TrashIcon /></button>}
            </div>
          </div>}
        </div>

        {editing && file.isVideo && <>
          <button type="button" className="clip-inspector-scrim" aria-label="Close edit panel" onClick={closeEditor} />
          <aside id="clip-inspector" className="clip-inspector" aria-label="Edit clip">
            <header className="clip-inspector-head">
              <strong>Edit clip</strong>
              <button type="button" className="clip-dock-btn small" aria-label="Close edit panel" title="Close edit panel (Esc)" onClick={closeEditor}><CloseIcon /></button>
            </header>
            <div className="clip-inspector-body">
              <section className="clip-panel-section">
                <h3 className="clip-panel-title">Trim</h3>
                <div className="clip-panel-grid">
                  <button type="button" className="button secondary small" onClick={markInHere} title="Set IN at the current position (I)">Set IN <kbd>I</kbd></button>
                  <button type="button" className="button secondary small" onClick={markOutHere} title="Set OUT at the current position (O)">Set OUT <kbd>O</kbd></button>
                </div>
                <div className="clip-trim-times">
                  <div><span>IN</span><b>{markIn >= 0 ? formatTime(markIn) : '--:--.-'}</b></div>
                  <div><span>OUT</span><b>{markOut >= 0 ? formatTime(markOut) : '--:--.-'}</b></div>
                </div>
                <div className="clip-panel-note">{selected ? `${selectedDuration.toFixed(1)} s selected` : 'Set IN and OUT on the timeline to trim.'}</div>
                <div className="clip-panel-actions">
                  <button type="button" className="button secondary small" onClick={playSelection} disabled={!selected || exporting !== ''} title="Play from IN to OUT (P)">Play selection <kbd>P</kbd></button>
                  <button type="button" className="button ghost small" onClick={clearMarks} disabled={markIn < 0 && markOut < 0} title="Clear trim marks (X)">Clear</button>
                </div>
              </section>

              <section className="clip-panel-section">
                <h3 className="clip-panel-title">Audio</h3>
                <AudioLevels
                  audio={audio}
                  audioBusy={audioBusy}
                  muted={muted}
                  masterVolume={masterVolume}
                  onMasterVolume={setMasterVolume}
                  onToggleMute={toggleMute}
                  useTracks={useTracks}
                  onUseTracks={setUseTracks}
                  trackVolumes={trackVolumes}
                  onTrackVolume={(index, value) => setTrackVolumes((current) => {
                    const next = [...current];
                    next[index] = value;
                    return next;
                  })}
                  onResetLevels={() => setTrackVolumes(audio?.tracks.map(() => 1) ?? [])}
                  downloading={downloading}
                  onDownloadFfmpeg={() => void enableFfmpeg()}
                />
              </section>

              <section className="clip-panel-section">
                <h3 className="clip-panel-title">Playback</h3>
                <label className="clip-field-row">
                  <span>Speed</span>
                  <select value={rate} onChange={(event) => setRate(Number(event.target.value))} aria-label="Playback speed">
                    {[0.25, 0.5, 1, 1.5, 2].map((value) => <option key={value} value={value}>{value}x</option>)}
                  </select>
                </label>
                <div className="clip-panel-grid">
                  <button type="button" className="button secondary small clip-frame-btn" onClick={() => step(-1)} title="Previous frame (,)"><FrameIcon direction="back" /> Frame</button>
                  <button type="button" className="button secondary small clip-frame-btn" onClick={() => step(1)} title="Next frame (.)">Frame <FrameIcon direction="forward" /></button>
                </div>
              </section>

              <section className="clip-panel-section">
                <h3 className="clip-panel-title">Export</h3>
                <label className="inline-check clip-precise">
                  <input type="checkbox" checked={precise} onChange={(event) => setPrecise(event.target.checked)} disabled={!!exporting || downloading} />
                  <span>Precise cut (re-encode)</span>
                </label>
                <div className="clip-export-actions">
                  <button type="button" className="button primary small" onClick={() => void exportClip('trim')} disabled={!hasFfmpeg || !selected || !!exporting || downloading}>
                    {exporting === 'trim' ? 'Exporting...' : 'Export trim'}
                  </button>
                  <button type="button" className="button secondary small" onClick={() => void exportClip('frame')} disabled={!hasFfmpeg || !!exporting || downloading}>
                    {exporting === 'frame' ? 'Saving...' : 'Save frame'}
                  </button>
                </div>
                {!hasFfmpeg && (!audioBusy
                  ? <button type="button" className="button secondary small" onClick={() => void enableFfmpeg()} disabled={!!exporting || downloading || audioBusy}>{downloading ? 'Downloading...' : 'Download FFmpeg (80 MB)'}</button>
                  : <div className="clip-panel-note"><span className="spinner" aria-hidden="true" /> Checking tools...</div>)}
                {hasFfmpeg && <div className="clip-panel-note">FFmpeg ready. New files save next to the original.</div>}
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
              </section>

              <section className="clip-panel-section clip-panel-shortcuts">
                <div className="clip-panel-note">Space/K play · J/L seek · I/O marks · P selection · M mute · , . frame step · E edit · PageUp/PageDown previous/next · Esc close</div>
              </section>
            </div>
          </aside>
        </>}
      </div>

      {mixerOpen && file.isVideo && <div ref={mixerRef} className="clip-popover clip-mixer" role="dialog" aria-label="Audio mixer" style={mixerStyle ?? { left: 0, top: 0, visibility: 'hidden' }}>
        <div className="clip-popover-head">
          <strong>Audio mixer</strong>
          <button type="button" className="clip-dock-btn small" aria-label="Close audio mixer" title="Close audio mixer" onClick={() => closeMixer(true)}><CloseIcon /></button>
        </div>
        <AudioLevels
          audio={audio}
          audioBusy={audioBusy}
          muted={muted}
          masterVolume={masterVolume}
          onMasterVolume={setMasterVolume}
          onToggleMute={toggleMute}
          useTracks={useTracks}
          onUseTracks={setUseTracks}
          trackVolumes={trackVolumes}
          onTrackVolume={(index, value) => setTrackVolumes((current) => {
            const next = [...current];
            next[index] = value;
            return next;
          })}
          onResetLevels={() => setTrackVolumes(audio?.tracks.map(() => 1) ?? [])}
          downloading={downloading}
          onDownloadFfmpeg={() => void enableFfmpeg()}
        />
        <div className="clip-panel-note clip-mixer-hint">Click the speaker icon to mute · Right-click it to open this mixer.</div>
      </div>}

      {deleteArmed && onDelete && <div ref={deleteRef} className="clip-popover clip-delete-popover" role="dialog" aria-label="Confirm delete" style={deleteStyle ?? { left: 0, top: 0, visibility: 'hidden' }}>
        <strong>{file.isVideo ? 'Delete clip and sidecars?' : 'Delete this image?'}</strong>
        <p className="clip-panel-note">{file.isVideo ? 'The clip and its sidecar audio files move to the Recycle Bin.' : 'The image moves to the Recycle Bin.'}</p>
        <div className="clip-popover-actions">
          <button type="button" className="button danger small" onClick={() => void handleDelete()} disabled={deleting}>{deleting ? 'Deleting...' : 'Delete'}</button>
          <button type="button" className="button ghost small clip-delete-cancel" onClick={() => { setDeleteArmed(false); trashRef.current?.focus(); }} disabled={deleting}>Cancel</button>
        </div>
      </div>}
    </div>
  </div>;
}
