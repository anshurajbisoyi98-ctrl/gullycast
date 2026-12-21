import { useSyncExternalStore } from 'react';

/** Off until a fan asks for it. The notes are made here, so there is nothing to download. */
const KEY = 'gullycast.sound';
let on = false;
try { on = localStorage.getItem(KEY) === 'on'; } catch { /* private mode */ }
const listeners = new Set<() => void>();
let audio: AudioContext | undefined;
export type Cue = 'wicket' | 'four' | 'six';
const NOTES: Record<Cue, number[]> = { four: [523, 784], six: [523, 659, 1047], wicket: [220, 147] };
const BUZZ: Record<Cue, number[]> = { four: [40], six: [40, 50, 40], wicket: [140, 70, 140] };

export function cue(kind: Cue) {
  if (!on || document.hidden) return;
  navigator.vibrate?.(BUZZ[kind]);
  audio ??= new AudioContext();
  // Browsers keep a page silent until it has been tapped, so after a reload the first cue may only buzz.
  if (audio.state === 'suspended') void audio.resume();
  NOTES[kind].forEach((note, i) => {
    const at = audio!.currentTime + i * 0.13, voice = audio!.createOscillator(), level = audio!.createGain();
    voice.type = kind === 'wicket' ? 'triangle' : 'sine';
    voice.frequency.value = note;
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(0.16, at + 0.015);
    level.gain.exponentialRampToValueAtTime(0.001, at + 0.34);
    voice.connect(level).connect(audio!.destination);
    voice.start(at);
    voice.stop(at + 0.36);
  });
}
export function toggleSound() {
  on = !on;
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* lasts for this visit */ }
  listeners.forEach((f) => f());
  if (on) cue('four'); // so the fan hears what they have turned on
}
export const useSound = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => on);
