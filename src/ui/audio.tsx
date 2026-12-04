import { useEffect, useRef } from 'react';
import { useStore } from '../model/store';
import { sceneStart } from '../render/scene';

/** Plays the voiceover/music track in sync with the preview. */
export function AudioPlayer() {
  const audio = useStore((s) => s.project.audio);
  const src = useStore((s) => (s.project.audio ? s.project.assets[s.project.audio.assetId]?.dataUrl : undefined));
  const playing = useStore((s) => s.playing);
  const ref = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!src) { ref.current?.pause(); ref.current = null; return; }
    const a = new Audio(src);
    ref.current = a;
    return () => a.pause();
  }, [src]);

  useEffect(() => {
    const a = ref.current;
    if (!a || !audio) return;
    a.volume = Math.min(1, Math.max(0, audio.volume ?? 1));
    if (playing) {
      const st = useStore.getState();
      const g = typeof st.scene === 'number' ? sceneStart(st.project, st.scene) + st.time : st.time;
      const pos = g - (audio.offset ?? 0);
      if (pos >= 0) { a.currentTime = pos; a.play().catch(() => {}); }
      else {
        const h = setTimeout(() => { a.currentTime = 0; a.play().catch(() => {}); }, -pos * 1000);
        return () => { clearTimeout(h); a.pause(); };
      }
    } else a.pause();
  }, [playing, audio]);
  return null;
}
