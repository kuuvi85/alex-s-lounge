import { writeFileSync } from 'node:fs';
import {
  createChromaExtractor, FEATURE_SIZE, FRAME_SIZE, HOP_SIZE, LISTEN_FRAMES, SAMPLE_RATE,
} from '../recognition.mjs';

if (process.stdin.isTTY) {
  console.error(`Pipe mono ${SAMPLE_RATE} Hz f32le audio into this script.`);
  process.exit(1);
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const pcm = Buffer.concat(chunks);
const samples = Float32Array.from({ length: pcm.length / 4 }, (_, index) => pcm.readFloatLE(index * 4));
const extract = createChromaExtractor();
const frameCount = Math.floor((samples.length - FRAME_SIZE) / HOP_SIZE) + 1;
if (frameCount < LISTEN_FRAMES) throw new Error('The reference needs at least 12 seconds of audio.');

const reference = Buffer.alloc(frameCount * FEATURE_SIZE);
for (let frame = 0; frame < frameCount; frame++) {
  const chroma = extract(samples, frame * HOP_SIZE);
  for (let note = 0; note < FEATURE_SIZE; note++) {
    reference.writeInt8(Math.round(chroma[note] * 127), frame * FEATURE_SIZE + note);
  }
}
writeFileSync(new URL('../fidelio-chroma.bin', import.meta.url), reference);
console.log(`Wrote ${frameCount} reference frames.`);
