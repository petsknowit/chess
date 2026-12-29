export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeech(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore speech engine cancellation errors
  }
}

export function speakText(text: string, rate = 1.0): void {
  if (!isSpeechSupported()) return;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = Math.max(0.75, Math.min(1.4, rate));
    utterance.pitch = 1.0;
    utterance.lang = 'en-US';
    window.speechSynthesis.speak(utterance);
  } catch {
    // ignore speech playback failures
  }
}
