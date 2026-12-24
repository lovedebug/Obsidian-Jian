import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

/** Mirrors esbuild's `.wasm: binary` loader so Vitest loads the real compiled Rust WASM bytes. */
function wasmBinaryPlugin() {
  return {
    name: 'margin-wasm-binary',
    enforce: 'pre' as const,
    load(id: string) {
      const cleanId = id.split('?')[0];
      if (!cleanId.endsWith('.wasm')) return null;
      const bytes = readFileSync(cleanId);
      const base64 = bytes.toString('base64');
      return `
        const bin = Buffer.from(${JSON.stringify(base64)}, 'base64');
        export default new Uint8Array(bin.buffer, bin.byteOffset, bin.byteLength);
      `;
    },
  };
}

export default defineConfig({
  plugins: [wasmBinaryPlugin()],
  resolve: {
    alias: {
      obsidian: resolve(__dirname, 'tests/mocks/obsidian.ts'),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
