export const SAMPLE_RATE = 12000;
export const FRAME_SIZE = 4096;
export const HOP_SIZE = 1200;
export const LISTEN_FRAMES = 120;
export const FEATURE_SIZE = 24;
export const MATCH_THRESHOLD = 0.44;

const NOTES = 12;
const BASS_WEIGHT = 0.4;
const FULL_WEIGHT = 1 - BASS_WEIGHT;
const FIRST_BIN = Math.ceil(75 * FRAME_SIZE / SAMPLE_RATE);
const LAST_BIN = Math.floor(4000 * FRAME_SIZE / SAMPLE_RATE);
const hann = Float32Array.from({ length: FRAME_SIZE }, (_, index) =>
  0.5 - 0.5 * Math.cos(2 * Math.PI * index / (FRAME_SIZE - 1)));
const reverse = new Uint16Array(FRAME_SIZE);
for (let index = 1; index < FRAME_SIZE; index++) {
  reverse[index] = (reverse[index >> 1] >> 1) | ((index & 1) * (FRAME_SIZE / 2));
}
const cosine = Float32Array.from({ length: FRAME_SIZE / 2 }, (_, index) =>
  Math.cos(-2 * Math.PI * index / FRAME_SIZE));
const sine = Float32Array.from(cosine, (_, index) => Math.sin(-2 * Math.PI * index / FRAME_SIZE));

export function createChromaExtractor() {
  const real = new Float32Array(FRAME_SIZE);
  const imaginary = new Float32Array(FRAME_SIZE);
  const power = new Float32Array(LAST_BIN + 2);

  return (samples, offset = 0) => {
    const chroma = new Float32Array(FEATURE_SIZE);
    let energy = 0;
    for (let index = 0; index < FRAME_SIZE; index++) {
      const sample = samples[offset + index] * hann[index];
      real[reverse[index]] = sample;
      energy += sample * sample;
    }
    if (energy / FRAME_SIZE < 1e-8) return chroma;
    imaginary.fill(0);

    for (let size = 2; size <= FRAME_SIZE; size *= 2) {
      const half = size / 2;
      const stride = FRAME_SIZE / size;
      for (let start = 0; start < FRAME_SIZE; start += size) {
        for (let index = 0; index < half; index++) {
          const first = start + index;
          const second = first + half;
          const angle = index * stride;
          const realPart = real[second] * cosine[angle] - imaginary[second] * sine[angle];
          const imaginaryPart = real[second] * sine[angle] + imaginary[second] * cosine[angle];
          real[second] = real[first] - realPart;
          imaginary[second] = imaginary[first] - imaginaryPart;
          real[first] += realPart;
          imaginary[first] += imaginaryPart;
        }
      }
    }

    let maxPower = 0;
    for (let bin = FIRST_BIN - 1; bin <= LAST_BIN + 1; bin++) {
      power[bin] = real[bin] ** 2 + imaginary[bin] ** 2;
      maxPower = Math.max(maxPower, power[bin]);
    }
    // Map spectral peaks to notes, folding every octave into the same 12 pitch classes.
    for (let bin = FIRST_BIN; bin <= LAST_BIN; bin++) {
      const peak = power[bin];
      if (peak < maxPower * 0.001 || peak <= power[bin - 1] || peak <= power[bin + 1]) continue;
      const left = Math.log(power[bin - 1] + 1e-20);
      const center = Math.log(peak);
      const right = Math.log(power[bin + 1] + 1e-20);
      const fraction = (left - right) / (2 * (left - 2 * center + right));
      const frequency = (bin + fraction) * SAMPLE_RATE / FRAME_SIZE;
      const pitch = 69 + 12 * Math.log2(frequency / 440);
      const note = Math.round(pitch);
      const weight = Math.sqrt(peak) * (1 - Math.abs(pitch - note)) / Math.sqrt(frequency);
      chroma[note % NOTES] += weight;
      if (frequency < 350) chroma[NOTES + note % NOTES] += weight;
    }

    normalize(chroma, 0, FULL_WEIGHT);
    normalize(chroma, NOTES, BASS_WEIGHT);
    return chroma;
  };
}

function normalize(chroma, offset, weight) {
  let total = 0;
  for (let index = offset; index < offset + NOTES; index++) total += chroma[index];
  if (!total) return;
  const mean = total / NOTES;
  let energy = 0;
  for (let index = offset; index < offset + NOTES; index++) {
    chroma[index] -= mean;
    energy += chroma[index] ** 2;
  }
  if (!energy) return;
  const scale = Math.sqrt(weight / energy);
  for (let index = offset; index < offset + NOTES; index++) chroma[index] *= scale;
}

export function findMatch(query, reference) {
  const length = reference.length / FEATURE_SIZE;
  const rows = Array.from({ length: 3 }, () => new Float32Array(length + 1));
  const similarities = Array.from({ length: 2 }, () => new Float32Array(length + 1));
  rows[2].fill(-Infinity);
  const warpPenalty = 0.08;
  const mean = new Float32Array(FEATURE_SIZE);
  for (const chroma of query) {
    for (let note = 0; note < FEATURE_SIZE; note++) {
      mean[note] += chroma[note] / query.length;
    }
  }
  // Discount pitch classes sustained throughout the excerpt. A shared key or
  // repeated chord carries less evidence than the same sequence of changes.
  const centered = query.map((chroma) => chroma.map((value, note) => value - 0.7 * mean[note]));

  // Subsequence dynamic time warping lets the excerpt start anywhere in the score.
  // Two-to-one and one-to-two steps allow tempo variation while keeping notes in order.
  for (let frame = 0; frame < query.length; frame++) {
    const row = rows[(frame + 1) % 3];
    const previous = rows[frame % 3];
    const beforePrevious = rows[(frame + 2) % 3];
    const similarity = similarities[frame % 2];
    const previousSimilarity = similarities[(frame + 1) % 2];
    row[0] = -Infinity;

    for (let index = 1; index <= length; index++) {
      const offset = (index - 1) * FEATURE_SIZE;
      let dot = 0;
      for (let feature = 0; feature < FEATURE_SIZE; feature++) {
        dot += centered[frame][feature] * reference[offset + feature];
      }
      similarity[index] = dot;
      let score = previous[index - 1] + dot;
      if (index >= 2) {
        score = Math.max(score, previous[index - 2] +
          (dot + similarity[index - 1]) / 2 - warpPenalty);
      }
      if (frame >= 1) {
        score = Math.max(score, beforePrevious[index - 1] +
          dot + previousSimilarity[index] - warpPenalty);
      }
      row[index] = score;
    }
  }

  const lastRow = rows[query.length % 3];
  let endFrame = 0;
  for (let frame = 1; frame <= length; frame++) {
    if (lastRow[frame] > lastRow[endFrame]) endFrame = frame;
  }
  return { score: lastRow[endFrame] / query.length, endFrame };
}
