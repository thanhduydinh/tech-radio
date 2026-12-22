const SAMPLE_RATE = 16_000;
const NUM_CHANNELS = 1;
const BITS_PER_SAMPLE = 16;
const BYTE_RATE = SAMPLE_RATE * NUM_CHANNELS * (BITS_PER_SAMPLE / 8);
const BLOCK_ALIGN = NUM_CHANNELS * (BITS_PER_SAMPLE / 8);
const BEEP_FREQ_HZ = 440;
const AMPLITUDE = 8000;

export function mockSynthesize(text: string): Buffer {
  const durationSec = Math.min(1 + text.length / 30, 8);
  const numSamples = Math.floor(SAMPLE_RATE * durationSec);
  const dataSize = numSamples * BLOCK_ALIGN;
  const buf = Buffer.alloc(44 + dataSize);

  // Header RIFF/WAVE PCM 16-bit mono 16 kHz (44 byte)
  buf.write('RIFF', 0, 4, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 4, 'ascii');
  buf.write('fmt ', 12, 4, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM subchunk size
  buf.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  buf.writeUInt16LE(NUM_CHANNELS, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(BYTE_RATE, 28);
  buf.writeUInt16LE(BLOCK_ALIGN, 32);
  buf.writeUInt16LE(BITS_PER_SAMPLE, 34);
  buf.write('data', 36, 4, 'ascii');
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * BEEP_FREQ_HZ * i) / SAMPLE_RATE) * AMPLITUDE);
    buf.writeInt16LE(sample, 44 + i * 2);
  }

  return buf;
}
