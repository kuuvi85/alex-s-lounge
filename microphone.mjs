class Microphone extends AudioWorkletProcessor {
  count = 0;
  sum = 0;
  position = 0;

  constructor({ processorOptions: { targetRate, blockSize } }) {
    super();
    this.buffer = new Float32Array(blockSize);
    this.step = targetRate / sampleRate;
  }

  process(inputs) {
    const channel = inputs[0][0];
    if (!channel) return true;

    // Average each interval at the target rate, keeping partial samples between calls.
    for (const sample of channel) {
      let remaining = this.step;
      while (remaining > 0) {
        const weight = Math.min(1 - this.position, remaining);
        this.position += weight;
        this.sum += sample * weight;
        remaining -= weight;
        if (this.position >= 1) {
          this.buffer[this.count++] = this.sum;
          this.position = 0;
          this.sum = 0;
          if (this.count === this.buffer.length) {
            const block = this.buffer;
            this.buffer = new Float32Array(block.length);
            this.port.postMessage(block, [block.buffer]);
            this.count = 0;
          }
        }
      }
    }

    return true;
  }
}

registerProcessor('fidelio-microphone', Microphone);
