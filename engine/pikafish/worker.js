/* Pikafish Single-SIMD WebAssembly UCI Worker
 * Uses ningh-o/engine-builds pikafish-20240226 (matched pikafish.data 3.9MB NNUE)
 * Works on ALL modern browsers without requiring SharedArrayBuffer.
 */

let sendCmd = null;

self.addEventListener('message', async (event) => {
  const message = event.data;

  if (message?.type === 'init') {
    try {
      self.postMessage({ type: 'net-progress', loaded: 1, total: 100 });
      importScripts(message.jsUrl);
      const factory = self.Pikafish;
      if (typeof factory !== 'function') {
        throw new Error('Pikafish WASM factory missing');
      }

      const baseDir = message.jsUrl.slice(0, message.jsUrl.lastIndexOf('/') + 1);
      const emitLine = (line) => {
        const text = String(line);
        for (const sub of text.split(/\r?\n/)) {
          if (sub) self.postMessage({ type: 'line', line: sub });
        }
      };

      const module = await factory({
        locateFile: (file) => {
          if (file.endsWith('.wasm')) return message.wasmUrl;
          if (file.endsWith('.data')) return baseDir + 'pikafish.data';
          return baseDir + file;
        },
        read_stdout: emitLine,
        print: emitLine,
        printErr: (line) => self.postMessage({ type: 'stderr', line: String(line) }),
      });

      if (typeof module.send_command === 'function') {
        sendCmd = (cmd) => module.send_command(cmd);
      } else {
        const execUci = module.cwrap('wasm_uci_execute', null, ['string']);
        sendCmd = (cmd) => execUci(cmd);
      }

      self.postMessage({ type: 'net-progress', loaded: 100, total: 100 });
      self.postMessage({ type: 'ready' });
    } catch (error) {
      self.postMessage({
        type: 'error',
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return;
  }

  if (message?.type === 'command' && typeof message.command === 'string') {
    if (!sendCmd) {
      self.postMessage({ type: 'error', error: 'Pikafish worker not ready' });
      return;
    }
    try {
      sendCmd(message.command);
    } catch (error) {
      self.postMessage({
        type: 'error',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
});
