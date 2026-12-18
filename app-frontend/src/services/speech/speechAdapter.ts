import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import * as Speech from 'expo-speech';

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
