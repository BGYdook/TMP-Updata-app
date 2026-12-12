import SparkMD5 from "spark-md5";

export type ChecksumAlgorithm = "md5" | "sha256";

export interface ChecksumHasher {
  update(chunk: ArrayBuffer): void;
  digest(): string;
}

export function checksumAlgorithm(checksum: string): ChecksumAlgorithm {
  return /^[a-f0-9]{64}$/i.test(checksum) ? "sha256" : "md5";
}

export function createMd5Hasher(): ChecksumHasher {
  const hasher = new SparkMD5.ArrayBuffer();
  return {
    update: (chunk) => hasher.append(chunk),
    digest: () => hasher.end().toLowerCase(),
  };
}

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b,
  0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7,
  0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152,
  0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
  0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
  0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const SHA256_INITIAL = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

function rightRotate(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

class Sha256Hasher implements ChecksumHasher {
  private readonly state = new Uint32Array(SHA256_INITIAL);
  private readonly buffer = new Uint8Array(64);
  private bufferLength = 0;
  private bytesHashed = 0;

  update(chunk: ArrayBuffer): void {
    const input = new Uint8Array(chunk);
    this.bytesHashed += input.byteLength;
    let offset = 0;
    if (this.bufferLength) {
      const copied = Math.min(64 - this.bufferLength, input.byteLength);
      this.buffer.set(input.subarray(0, copied), this.bufferLength);
      this.bufferLength += copied;
      offset += copied;
      if (this.bufferLength === 64) {
        this.processBlock(this.buffer, 0);
        this.bufferLength = 0;
      }
    }
    while (offset + 64 <= input.byteLength) {
      this.processBlock(input, offset);
      offset += 64;
    }
    if (offset < input.byteLength) {
      this.buffer.set(input.subarray(offset), 0);
      this.bufferLength = input.byteLength - offset;
    }
  }

  digest(): string {
    const bitLength = this.bytesHashed * 8;
    this.buffer[this.bufferLength] = 0x80;
    this.buffer.fill(0, this.bufferLength + 1);
    if (this.bufferLength >= 56) {
      this.processBlock(this.buffer, 0);
      this.buffer.fill(0);
    }
    const high = Math.floor(bitLength / 0x100000000);
    const low = bitLength >>> 0;
    this.buffer[56] = high >>> 24;
    this.buffer[57] = high >>> 16;
    this.buffer[58] = high >>> 8;
    this.buffer[59] = high;
    this.buffer[60] = low >>> 24;
    this.buffer[61] = low >>> 16;
    this.buffer[62] = low >>> 8;
    this.buffer[63] = low;
    this.processBlock(this.buffer, 0);
    return [...this.state].map((value) => value.toString(16).padStart(8, "0")).join("");
  }

  private processBlock(input: Uint8Array, offset: number): void {
    const words = new Uint32Array(64);
    for (let index = 0; index < 16; index += 1) {
      const position = offset + index * 4;
      words[index] =
        (input[position] << 24) |
        (input[position + 1] << 16) |
        (input[position + 2] << 8) |
        input[position + 3];
    }
    for (let index = 16; index < 64; index += 1) {
      const a = words[index - 15];
      const b = words[index - 2];
      const sigma0 = rightRotate(a, 7) ^ rightRotate(a, 18) ^ (a >>> 3);
      const sigma1 = rightRotate(b, 17) ^ rightRotate(b, 19) ^ (b >>> 10);
      words[index] = (words[index - 16] + sigma0 + words[index - 7] + sigma1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = this.state;
    for (let index = 0; index < 64; index += 1) {
      const sigma1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const choose = (e & f) ^ (~e & g);
      const temp1 = (h + sigma1 + choose + SHA256_K[index] + words[index]) >>> 0;
      const sigma0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sigma0 + majority) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    this.state[0] = (this.state[0] + a) >>> 0;
    this.state[1] = (this.state[1] + b) >>> 0;
    this.state[2] = (this.state[2] + c) >>> 0;
    this.state[3] = (this.state[3] + d) >>> 0;
    this.state[4] = (this.state[4] + e) >>> 0;
    this.state[5] = (this.state[5] + f) >>> 0;
    this.state[6] = (this.state[6] + g) >>> 0;
    this.state[7] = (this.state[7] + h) >>> 0;
  }
}

export function createChecksumHasher(checksum: string): ChecksumHasher {
  return checksumAlgorithm(checksum) === "sha256" ? new Sha256Hasher() : createMd5Hasher();
}

export async function hashFile(file: File, signal?: AbortSignal, expectedChecksum?: string): Promise<string> {
  const hasher = expectedChecksum ? createChecksumHasher(expectedChecksum) : createMd5Hasher();
  const reader = file.stream().getReader();

  try {
    while (true) {
      if (signal?.aborted) throw new DOMException("操作已取消", "AbortError");
      const { done, value } = await reader.read();
      if (done) break;
      const copy = new Uint8Array(value.byteLength);
      copy.set(value);
      hasher.update(copy.buffer);
    }
    return hasher.digest();
  } finally {
    reader.releaseLock();
  }
}
