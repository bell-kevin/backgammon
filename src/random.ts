/** A fair die roll from the browser's cryptographic random source. */
export function rollDie(): number {
  const buf = new Uint8Array(1);
  // Reject 252-255 so every face is equally likely.
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < 252) return (buf[0] % 6) + 1;
  }
}

export const rollDice = (): [number, number] => [rollDie(), rollDie()];
