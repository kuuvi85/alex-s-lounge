import {
  createChromaExtractor, FEATURE_SIZE, findMatch, FRAME_SIZE, HOP_SIZE, LISTEN_FRAMES,
  MATCH_THRESHOLD, SAMPLE_RATE,
} from './recognition.mjs';
import { setExpression } from './portrait.mjs';

const button = document.querySelector('#listen');
const status = document.querySelector('#status');
const reveal = document.querySelector('#reveal');
const quotes = reveal.querySelectorAll('p');
const continueNotch = document.querySelector('#continue-notch');
const QUOTE_DURATION_MS = 5000;
const LETTER_INTERVAL_MS = 32;
const SHORT_MATCH_FRAMES = 80;
const SHORT_MATCH_THRESHOLD = 0.46;
let session;
let reference;
let quoteIndex = 0;

async function loadReference() {
  const response = await fetch(new URL('./fidelio-chroma.bin', import.meta.url));
  if (!response.ok) throw new Error('The music reference could not be loaded.');
  const bytes = new Int8Array(await response.arrayBuffer());
  if (bytes.length < LISTEN_FRAMES * FEATURE_SIZE || bytes.length % FEATURE_SIZE !== 0) {
    throw new Error('The music reference is incomplete.');
  }
  return Float32Array.from(bytes, (byte) => byte / 127);
}

function setStatus(message, visible = false) {
  status.classList.toggle('visually-hidden', !visible);
  if (status.textContent !== message) status.textContent = message;
}

function setControl(label) {
  button.setAttribute('aria-label', label);
  button.title = label;
}

function stop(message, error = false) {
  const active = session;
  session = undefined;
  active?.stream?.getTracks().forEach((track) => track.stop());
  active?.context?.close().catch(console.error);
  button.disabled = false;
  setControl('Start listening');
  setStatus(message, error);
  setExpression(0);
}

function showEnding() {
  button.disabled = true;
  button.inert = true;
  setControl('Portrait');
  setExpression(1.38);
  reveal.hidden = false;
  showQuote(Promise.allSettled(reveal.getAnimations().map((animation) => animation.finished)));
}

async function showQuote(appearance) {
  const quote = quotes[quoteIndex];
  quote.hidden = false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    quote.focus();
    waitToAdvance();
    return;
  }

  const original = quote.querySelector('.quote-text');
  const fullText = original.textContent;
  const typed = document.createElement('span');
  const remaining = document.createElement('span');
  typed.setAttribute('aria-hidden', 'true');
  remaining.className = 'quote-untyped';
  remaining.textContent = fullText;
  original.classList.add('visually-hidden');
  original.after(typed, remaining);
  quote.focus();
  await appearance;

  const start = performance.now();
  let shown = 0;
  function typeLetter(now) {
    const count = Math.min(fullText.length, Math.floor((now - start) / LETTER_INTERVAL_MS));
    if (count > shown) {
      typed.textContent = fullText.slice(0, count);
      remaining.textContent = fullText.slice(count);
      shown = count;
    }
    if (shown < fullText.length) {
      requestAnimationFrame(typeLetter);
    } else {
      typed.remove();
      remaining.remove();
      original.classList.remove('visually-hidden');
      waitToAdvance();
    }
  }
  requestAnimationFrame(typeLetter);
}

function waitToAdvance() {
  if (quoteIndex === quotes.length - 1) return;
  window.setTimeout(() => {
    quotes[quoteIndex].append(continueNotch);
    continueNotch.hidden = false;
  }, QUOTE_DURATION_MS);
}

function advanceEnding() {
  if (continueNotch.hidden) return;
  continueNotch.hidden = true;
  quotes[quoteIndex].hidden = true;
  quoteIndex++;
  showQuote();
}

function createListener(active) {
  const extract = createChromaExtractor();
  const samples = new Float32Array(Math.ceil(FRAME_SIZE / HOP_SIZE) * HOP_SIZE);
  const frames = [];
  let position = 0;
  let silenceFrames = 0;
  let elapsedFrames = 0;
  let previousMatch = false;
  let previousShortMatch;
  let smile = 0;

  return (block) => {
    if (!active.receivingAudio) {
      active.receivingAudio = true;
      setStatus('Listening.');
    }
    samples.set(block, position);
    position += block.length;
    if (position < samples.length) return;

    const chroma = extract(samples, samples.length - FRAME_SIZE);
    frames.push(chroma);
    samples.copyWithin(0, HOP_SIZE);
    position -= HOP_SIZE;
    if (frames.length > LISTEN_FRAMES) frames.shift();
    elapsedFrames++;
    silenceFrames = chroma.some(Boolean) ? 0 : silenceFrames + 1;
    if (silenceFrames === 10) {
      previousShortMatch = undefined;
      smile = 0;
      setExpression(smile);
      setStatus('Listening.');
    }
    if (frames.length < 40 || elapsedFrames % 10 !== 0) return;
    const confirming = frames.length === LISTEN_FRAMES && elapsedFrames % 20 === 0;
    if (!confirming && silenceFrames >= 10) return;
    const match = findMatch(frames, reference);
    const { score } = match;
    const matched = score >= MATCH_THRESHOLD;
    let shortMatchConfirmed = false;
    if (silenceFrames < 10 && frames.length >= SHORT_MATCH_FRAMES) {
      const shortMatch = frames.length === SHORT_MATCH_FRAMES ? match :
        findMatch(frames.slice(-SHORT_MATCH_FRAMES), reference);
      if (shortMatch.score >= SHORT_MATCH_THRESHOLD) {
        // The checks are a second apart. Their best alignments must move
        // forward through the score at a plausible tempo.
        if (previousShortMatch !== undefined) {
          const advance = shortMatch.endFrame - previousShortMatch;
          shortMatchConfirmed = advance >= 4 && advance <= 20;
        }
        previousShortMatch = shortMatch.endFrame;
      } else {
        previousShortMatch = undefined;
      }
    }
    if (shortMatchConfirmed || (confirming && matched && previousMatch)) {
      stop('Music recognized.');
      showEnding();
    } else if (silenceFrames < 10) {
      // Short clips can ease the frown while the longer window fills.
      const smileLimit = frames.length < LISTEN_FRAMES ? 0.42 : 1;
      const smileFloor = 0.15;
      const progress = (score - smileFloor) / (MATCH_THRESHOLD - smileFloor);
      const target = smileLimit * Math.max(0, Math.min(1, progress));
      // When the score dips, ease back into a frown over several updates.
      smile += (target - smile) * (target > smile ? 0.65 : 0.30);
      setExpression(smile);
      if (frames.length === LISTEN_FRAMES) {
        setStatus(matched ? 'Strong similarity.' : smile >= 0.5 ? 'Moderate similarity.' : 'Weak similarity.');
      }
    }
    if (confirming) previousMatch = matched;
  };
}

function updateAudioControl(active) {
  if (session !== active) return;
  if (active.context.state === 'running') {
    setControl('Stop listening');
    setStatus(active.receivingAudio ? 'Listening.' : 'Waiting for microphone audio…');
  } else {
    active.receivingAudio = false;
    setControl('Start listening');
    setStatus('Tap the portrait to start listening.', true);
    setExpression(0);
  }
}

function resumeAudio(active) {
  // Browsers may leave this promise pending until a user gesture.
  active.context.resume().catch(() => {
    if (active.connected) updateAudioControl(active);
  });
}

async function start(fromTap = false) {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
    setStatus('Microphone access requires a supported browser and a secure connection.', true);
    return;
  }

  const active = {};
  session = active;
  button.disabled = true;
  setStatus('Waiting for microphone permission…');

  try {
    if (fromTap) {
      active.context = new AudioContext();
      resumeAudio(active);
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    if (session !== active) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    active.stream = stream;
    stream.getAudioTracks()[0].addEventListener('ended', () => {
      if (session === active) stop('The microphone disconnected. Tap the portrait to try again.', true);
    });
    setStatus('Preparing to listen…');
    // Creating the context after capture can allow autoplay without a gesture.
    active.context ??= new AudioContext();
    const [data] = await Promise.all([
      reference ?? loadReference(),
      active.context.audioWorklet.addModule(new URL('./microphone.mjs', import.meta.url)),
    ]);
    if (session !== active) return;
    reference = data;

    const source = active.context.createMediaStreamSource(stream);
    const microphone = new AudioWorkletNode(active.context, 'fidelio-microphone', {
      channelCount: 1,
      channelCountMode: 'explicit',
      processorOptions: { targetRate: SAMPLE_RATE, blockSize: HOP_SIZE },
    });
    const listen = createListener(active);
    microphone.port.onmessage = ({ data: block }) => {
      if (session === active && active.context.state === 'running') listen(block);
    };
    microphone.addEventListener('processorerror', () => {
      if (session === active) stop('Listening was interrupted. Tap the portrait to try again.', true);
    });
    source.connect(microphone).connect(active.context.destination);
    active.connected = true;
    active.context.addEventListener('statechange', () => updateAudioControl(active));
    updateAudioControl(active);
    button.disabled = false;
    if (active.context.state !== 'running') resumeAudio(active);
  } catch (error) {
    if (session !== active) return;
    console.error(error);
    if (error.name === 'NotAllowedError') {
      stop(fromTap ? 'Allow microphone access in your browser and tap the portrait to try again.' :
        'Tap the portrait to allow microphone access.', true);
    } else if (error.name === 'NotFoundError') {
      stop('No microphone was found.', true);
    } else {
      stop('Could not start listening. Check your microphone and try again.', true);
    }
  }
}

button.addEventListener('click', () => {
  if (!session) start(true);
  else if (session.context.state === 'running') stop('Listening stopped.');
  else resumeAudio(session);
});
document.addEventListener('click', advanceEnding);
document.addEventListener('keydown', (event) => {
  if (reveal.hidden || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  if (!event.repeat) advanceEnding();
});
window.addEventListener('pagehide', () => {
  if (session) stop('Listening stopped.');
});

start();
