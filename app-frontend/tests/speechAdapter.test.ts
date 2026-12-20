import { requestRecordingPermissionsAsync, getRecordingPermissionsAsync } from 'expo-audio';
import * as Speech from 'expo-speech';

import {
  ensureMicrophonePermission,
  mapWebSpeechError,
  speakPrompt,
  startWebSpeechRecognition,
  stopSpeakingPrompt,
  transcribeRecordedAudio,
} from '../src/services/speech/speechAdapter';

describe('FR-06 Voice TTS, Microphone Permission & Fallback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('speaks prompts in English (en-IN) and Hindi (hi-IN) and stops cleanly', async () => {
    await speakPrompt('Where did the accident happen?', 'en');
    expect(Speech.stop).toHaveBeenCalled();
    expect(Speech.speak).toHaveBeenCalledWith('Where did the accident happen?', {
      language: 'en-IN',
      rate: 0.95,
    });

    await speakPrompt('दुर्घटना कहाँ हुई है?', 'hi');
    expect(Speech.speak).toHaveBeenCalledWith('दुर्घटना कहाँ हुई है?', {
      language: 'hi-IN',
      rate: 0.95,
    });

    await stopSpeakingPrompt();
    expect(Speech.stop).toHaveBeenCalledTimes(3);
  });

  it('handles microphone permission denial gracefully with manual fallback message', async () => {
    (getRecordingPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      granted: false,
      status: 'denied',
      canAskAgain: true,
    });
    (requestRecordingPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      granted: false,
      status: 'denied',
      canAskAgain: false,
    });

    const perm = await ensureMicrophonePermission('en');
    expect(perm.granted).toBe(false);
    if (!perm.granted) {
      expect(perm.canAskAgain).toBe(false);
      expect(perm.message).toContain('Microphone permission denied');
    }
  });

  it('falls back cleanly to manual editing when STT backend is not configured', async () => {
    const res = await transcribeRecordedAudio('file:///voice.m4a', 'en');
    expect(res.ok).toBe(false);
    expect(res.message).toContain('Edit or type');
  });

  it('uses Web Speech API (webkitSpeechRecognition) with continuous=true, language, and error handling', async () => {
    const g = globalThis as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    const origRec = g.SpeechRecognition;
    const origWebkit = g.webkitSpeechRecognition;

    try {
      // Unsupported browser
      delete g.SpeechRecognition;
      delete g.webkitSpeechRecognition;
      const onUnsupported = jest.fn();
      const noneSession = await startWebSpeechRecognition({
        language: 'en',
        onFinalResult: jest.fn(),
        onError: onUnsupported,
      });
      expect(noneSession).toBeNull();
      expect(onUnsupported).toHaveBeenCalledWith(expect.stringContaining('not supported'));

      // Mock webkitSpeechRecognition
      let latestInstance: {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((e: unknown) => void) | null;
        onerror: ((e: unknown) => void) | null;
        onend: (() => void) | null;
        start: jest.Mock;
        stop: jest.Mock;
        abort: jest.Mock;
      } | null = null;

      g.webkitSpeechRecognition = jest.fn(() => {
        latestInstance = {
          lang: '',
          continuous: false,
          interimResults: false,
          onresult: null,
          onerror: null,
          onend: null,
          start: jest.fn(),
          stop: jest.fn(() => {
            latestInstance?.onend?.();
          }),
          abort: jest.fn(),
        };
        return latestInstance;
      });

      const onInterim = jest.fn();
      const onFinal = jest.fn();
      const onErr = jest.fn();
      const onEnd = jest.fn();

      const session = await startWebSpeechRecognition({
        language: 'hi',
        onInterimResult: onInterim,
        onFinalResult: onFinal,
        onError: onErr,
        onEnd,
      });

      expect(session).not.toBeNull();
      expect(latestInstance).not.toBeNull();
      expect(latestInstance!.lang).toBe('hi-IN');
      expect(latestInstance!.continuous).toBe(true);
      expect(latestInstance!.interimResults).toBe(true);
      expect(latestInstance!.start).toHaveBeenCalledTimes(1);

      // Emit interim then final results
      latestInstance!.onresult?.({
        results: {
          length: 2,
          0: { isFinal: true, 0: { transcript: 'केएम 42 पर' }, length: 1 },
          1: { isFinal: false, 0: { transcript: 'दो कार टकराईं' }, length: 1 },
        },
      });
      expect(onInterim).toHaveBeenCalledWith('केएम 42 पर दो कार टकराईं');

      session!.stop();
      expect(onFinal).toHaveBeenCalledWith('केएम 42 पर दो कार टकराईं');
      expect(onErr).not.toHaveBeenCalled();
      expect(onEnd).toHaveBeenCalledTimes(1);

      // Error mapping checks
      expect(mapWebSpeechError('not-allowed', 'en')).toContain('Microphone permission denied');
      expect(mapWebSpeechError('no-speech', 'en')).toContain('No speech detected');
      expect(mapWebSpeechError('network', 'en')).toContain('network error');
      expect(mapWebSpeechError('audio-capture', 'en')).toContain('No microphone available');
    } finally {
      g.SpeechRecognition = origRec;
      g.webkitSpeechRecognition = origWebkit;
    }
  });
});
