import { requestRecordingPermissionsAsync, getRecordingPermissionsAsync } from 'expo-audio';
import * as Speech from 'expo-speech';

import {
  ensureMicrophonePermission,
  speakPrompt,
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
});
