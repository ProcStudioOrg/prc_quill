import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      formats: ['es', 'cjs'],
      // .cjs extension is required: package.json has "type": "module",
      // so a CommonJS bundle named .js would be mis-parsed by Node.
      fileName: (format) =>
        format === 'es' ? 'quill-clausula.mjs' : 'quill-clausula.cjs',
    },
    rollupOptions: {
      external: ['quill'],
      output: {
        // 'compat' handles both shapes of require('quill'): the UMD/CJS
        // build (module.exports = Quill) and an ESM namespace ({default}).
        interop: 'compat',
        assetFileNames: 'quill-clausula.[ext]',
      },
    },
  },
});
