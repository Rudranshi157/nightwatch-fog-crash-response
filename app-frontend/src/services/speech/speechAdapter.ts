import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

import { getEnvConfig, isBackendConfigured } from '../../config/env';
import type { LanguageCode } from '../../types/reporting';
import { getAuthToken } from '../auth/authStorage';

export type MicPermissionResult =
  | { granted: true }
  | { granted: false; canAskAgain: boolean; message: string };

export async function speakPrompt(
  text: string,
  language: LanguageCode,
): Promise<void> {
  try {
    await Speech.stop();
    Speech.speak(text, {
      language: language === 'hi' ? 'hi-IN' : 'en-IN',
      rate: 0.95,
    });
  } catch {
    // TTS failure must never interrupt reporting
  }
}

export async function stopSpeakingPrompt(): Promise<void> {
  try {
    await Speech.stop();
  } catch {
    // Ignore stop errors
  }
}

export async function ensureMicrophonePermission(
  language: LanguageCode,
): Promise<MicPermissionResult> {
  try {
    const current = await getRecordingPermissionsAsync();
    if (current.granted) {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      return { granted: true };
    }

    const requested = await requestRecordingPermissionsAsync();
    if (requested.granted) {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      return { granted: true };
    }

    return {
      granted: false,
      canAskAgain: requested.canAskAgain !== false,
      message:
        language === 'hi'
          ? 'माइक्रोफ़ोन अनुमति नहीं मिली। कृपया नीचे टाइप करें या त्वरित उत्तर चुनें।'
          : 'Microphone permission denied. Please tap a quick answer or type below.',
    };
  } catch {
    return {
      granted: false,
      canAskAgain: false,
      message:
        language === 'hi'
          ? 'माइक्रोफ़ोन उपलब्ध नहीं है। कृपया नीचे टाइप करें।'
          : 'Microphone unavailable. Please type manually below.',
    };
  }
}

export interface SttTranscribeResult {
  ok: boolean;
  transcript?: string;
  message: string;
}

/**
 * Uploads recorded audio to backend STT (e.g. FastAPI /speech/transcribe) if configured.
 * When backend STT is not configured (such as standalone Expo Go testing), returns ok: false
 * with a calm prompt to edit the transcript manually.
 */
export async function transcribeRecordedAudio(
  audioUri: string | null | undefined,
  language: LanguageCode,
): Promise<SttTranscribeResult> {
  const { apiBaseUrl, apiTimeoutMs } = getEnvConfig();

  if (!audioUri) {
    return {
      ok: false,
      message: getSpeechUnavailableMessage(language),
    };
  }

  if (!isBackendConfigured(apiBaseUrl)) {
    return {
      ok: false,
      message:
        language === 'hi'
          ? 'ऑडियो नोट रिकॉर्ड हो गया। ट्रांसक्रिप्शन सेवा जुड़ने तक नीचे संपादित करें या टाइप करें।'
          : 'Audio recorded locally. Edit or type your answer below until backend STT is connected.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), apiTimeoutMs);

  try {
    const token = await getAuthToken();
    const form = new FormData();
    form.append('file', {
      uri: audioUri,
      name: 'voice-note.m4a',
      type: 'audio/m4a',
    } as unknown as Blob);
    form.append('language', language);

    const response = await fetch(`${apiBaseUrl}/speech/transcribe`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: form,
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        message:
          language === 'hi'
            ? 'ऑडियो ट्रांसक्राइब नहीं हो सका। कृपया नीचे स्वयं टाइप करें।'
            : 'Could not transcribe audio. Please type your answer below.',
      };
    }

    const data = (await response.json()) as { text?: string; transcript?: string };
    const transcript = (data.transcript ?? data.text ?? '').trim();
    if (!transcript) {
      return {
        ok: false,
        message: getSpeechUnavailableMessage(language),
      };
    }

    return {
      ok: true,
      transcript,
      message: transcript,
    };
  } catch {
    return {
      ok: false,
      message:
        language === 'hi'
          ? 'ऑफ़लाइन होने से ट्रांसक्रिप्शन नहीं हो सका। कृपया नीचे टाइप करें।'
          : 'Offline — audio saved, please type your answer manually below.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getSpeechUnavailableMessage(lang: LanguageCode): string {
  return lang === 'hi'
    ? 'ऑडियो रिकॉर्ड करने के लिए माइक टैप करें, या नीचे टाइप करें / त्वरित उत्तर चुनें।'
    : 'Tap microphone to record audio, or select a quick answer / type manually below.';
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

type WebSpeechGlobal = typeof globalThis & {
  SpeechRecognition?: SpeechRecognitionConstructorLike;
  webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
  navigator?: {
    mediaDevices?: {
      getUserMedia?: (constraints: { audio: boolean }) => Promise<{
        getTracks?: () => { stop: () => void }[];
      }>;
    };
  };
};

export interface WebSpeechSession {
  stop: () => void;
  abort: () => void;
}

export interface StartWebSpeechOptions {
  language: LanguageCode;
  onInterimResult?: (transcript: string) => void;
  onFinalResult: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd?: () => void;
}

function getWebSpeechConstructor(): SpeechRecognitionConstructorLike | null {
  const g = globalThis as WebSpeechGlobal;
  return g.SpeechRecognition ?? g.webkitSpeechRecognition ?? null;
}

export function isWebSpeechRecognitionSupported(): boolean {
  return Platform.OS === 'web' && getWebSpeechConstructor() !== null;
}

export function mapWebSpeechError(
  errorCode: string | undefined,
  language: LanguageCode,
): string {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return language === 'hi'
        ? 'माइक्रोफ़ोन अनुमति नहीं मिली। कृपया ब्राउज़र में माइक अनुमति दें या नीचे टाइप करें।'
        : 'Microphone permission denied. Allow microphone access in Chrome or type your answer below.';
    case 'no-speech':
      return language === 'hi'
        ? 'कोई आवाज़ नहीं सुनी गई। कृपया फिर से बोलें या नीचे टाइप करें।'
        : 'No speech detected. Please speak clearly or type your answer below.';
    case 'audio-capture':
      return language === 'hi'
        ? 'माइक्रोफ़ोन उपलब्ध नहीं है। कृपया माइक जांचें या नीचे टाइप करें।'
        : 'No microphone available. Check your audio input or type your answer below.';
    case 'network':
      return language === 'hi'
        ? 'वाक् पहचान के लिए नेटवर्क त्रुटि हुई। कृपया कनेक्शन जांचें या नीचे टाइप करें।'
        : 'Speech recognition network error. Check your connection or type your answer below.';
    case 'aborted':
      return language === 'hi'
        ? 'वाक् पहचान रोक दी गई। फिर से प्रयास करें या नीचे टाइप करें।'
        : 'Speech recognition was interrupted. Please try again or type below.';
    default:
      return language === 'hi'
        ? 'ऑडियो ट्रांसक्राइब नहीं हो सका। कृपया नीचे स्वयं टाइप करें।'
        : 'Could not transcribe audio. Please type your answer below.';
  }
}

export async function startWebSpeechRecognition(
  options: StartWebSpeechOptions,
): Promise<WebSpeechSession | null> {
  const { language, onInterimResult, onFinalResult, onError, onEnd } = options;

  await stopSpeakingPrompt();

  const SpeechRec = getWebSpeechConstructor();
  if (!SpeechRec) {
    onError(
      language === 'hi'
        ? 'इस ब्राउज़र में वाक् पहचान समर्थित नहीं है। कृपया Chrome उपयोग करें या नीचे टाइप करें।'
        : 'Speech recognition is not supported in this browser. Please use Chrome or type your answer below.',
    );
    return null;
  }

  const g = globalThis as WebSpeechGlobal;
  const getUserMedia = g.navigator?.mediaDevices?.getUserMedia;
  if (typeof getUserMedia === 'function') {
    try {
      const stream = await getUserMedia.call(g.navigator?.mediaDevices, { audio: true });
      stream.getTracks?.().forEach((track) => track.stop());
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        onError(mapWebSpeechError('audio-capture', language));
      } else {
        onError(mapWebSpeechError('not-allowed', language));
      }
      return null;
    }
  }

  const recognition = new SpeechRec();
  recognition.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalTranscript = '';
  let interimTranscript = '';
  let lastCommittedFinal = '';
  let stoppedByUser = false;
  let hadError = false;
  let finished = false;

  recognition.onresult = (event: SpeechRecognitionEventLike) => {
    let nextFinal = '';
    let nextInterim = '';
    const count = event.results?.length ?? 0;
    for (let i = 0; i < count; i += 1) {
      const result = event.results[i];
      const text = result?.[0]?.transcript ?? '';
      if (!text) continue;
      if (result?.isFinal) {
        nextFinal += `${text} `;
      } else {
        nextInterim += `${text} `;
      }
    }
    finalTranscript = nextFinal.replace(/\s+/g, ' ').trim();
    interimTranscript = nextInterim.replace(/\s+/g, ' ').trim();
    const combined = [finalTranscript, interimTranscript].filter(Boolean).join(' ').trim();
    if (combined) {
      onInterimResult?.(combined);
    }
    if (finalTranscript && finalTranscript !== lastCommittedFinal) {
      lastCommittedFinal = finalTranscript;
      onFinalResult(finalTranscript);
    }
  };

  recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
    if (event.error === 'aborted' && stoppedByUser) {
      return;
    }
    hadError = true;
    onError(mapWebSpeechError(event.error, language));
  };

  recognition.onend = () => {
    if (finished) return;
    finished = true;
    const combined = [finalTranscript, interimTranscript].filter(Boolean).join(' ').trim();
    if (combined) {
      if (combined !== lastCommittedFinal) {
        lastCommittedFinal = combined;
        onFinalResult(combined);
      }
    } else if (!hadError) {
      onError(mapWebSpeechError('no-speech', language));
    }
    onEnd?.();
  };

  try {
    recognition.start();
  } catch {
    onError(mapWebSpeechError('audio-capture', language));
    return null;
  }

  return {
    stop: () => {
      stoppedByUser = true;
      try {
        recognition.stop();
      } catch {
        // Ignore stop errors if recognition already ended
      }
    },
    abort: () => {
      stoppedByUser = true;
      hadError = true;
      try {
        recognition.abort();
      } catch {
        // Ignore abort errors if recognition already ended
      }
    },
  };
}
