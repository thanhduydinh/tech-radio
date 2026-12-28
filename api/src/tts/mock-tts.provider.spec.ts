import { MockTtsProvider } from './mock-tts.provider.js';

describe('MockTtsProvider', () => {
  const mock = new MockTtsProvider();

  it('tạo WAV có header 44 byte hợp lệ', async () => {
    const { audio, mime } = await mock.synthesize('Xin chào');
    const dataSize = audio.readUInt32LE(40);

    expect(mime).toBe('audio/wav');
    expect(audio.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(audio.readUInt32LE(4)).toBe(36 + dataSize);
    expect(audio.subarray(8, 16).toString('ascii')).toBe('WAVEfmt ');
    expect(audio.readUInt16LE(20)).toBe(1); // PCM
    expect(audio.readUInt16LE(22)).toBe(1); // mono
    expect(audio.readUInt32LE(24)).toBe(16000);
    expect(audio.readUInt16LE(34)).toBe(16);
    expect(audio.subarray(36, 40).toString('ascii')).toBe('data');
    expect(audio.length).toBe(44 + dataSize);
  });

  it('lời nhắn dài thì tối đa 8 giây', async () => {
    const { audio } = await mock.synthesize('a'.repeat(300));
    expect(audio.readUInt32LE(40)).toBe(16000 * 8 * 2);
  });
});
