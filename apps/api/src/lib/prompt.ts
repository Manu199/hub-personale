import readline from 'node:readline';

/** Piped input (scripts, tests): one shared reader, so consecutive prompts get consecutive lines. */
let pipedLines: AsyncIterator<string> | undefined;

async function readPipedLine(): Promise<string> {
  pipedLines ??= readline
    .createInterface({ input: process.stdin, terminal: false })
    [Symbol.asyncIterator]();
  const result = await pipedLines.next();
  if (result.done === true) throw new Error('Nessun input ricevuto.');
  return result.value;
}

/**
 * Asks for a secret on the terminal without echoing it.
 * When stdin is not a TTY (piped input) it reads the next line instead.
 */
export async function promptHidden(question: string): Promise<string> {
  const output = process.stdout;
  if (!process.stdin.isTTY) {
    output.write(question);
    const line = await readPipedLine();
    output.write('\n');
    return line;
  }

  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
    // Swallow everything readline would echo after the question itself.
    let muted = false;
    const writeOriginal = output.write.bind(output);
    output.write = (chunk: string | Uint8Array, ...rest: unknown[]) =>
      muted ? true : writeOriginal(chunk, ...(rest as []));
    rl.question(question, (answer) => {
      output.write = writeOriginal;
      writeOriginal('\n');
      rl.close();
      resolve(answer);
    });
    muted = true;
  });
}
