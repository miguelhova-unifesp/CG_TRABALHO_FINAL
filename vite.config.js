import { defineConfig } from 'vite';

export default defineConfig({
  // caminho relativo pro build funcionar em qualquer pasta (github pages, itch, etc)
  base: './',

  // texturas e afins ficam em /public e sao servidos na raiz
  // ex: /public/tex/asfalto.png -> 'tex/asfalto.png'
  publicDir: 'public',

  server: {
    port: 5173,
    open: true,
  },

  preview: {
    port: 4173,
  },

  // deixa importar esses formatos direto no codigo
  assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.hdr', '**/*.ktx2'],

  build: {
    outDir: 'dist',
    target: 'es2022',
    sourcemap: true,
    // so o three ja passa de 500 kB, entao subi o limite pra parar o aviso
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        // three num chunk separado (quase nunca muda, fica no cache)
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },

  // testes rodam no node mesmo, sem browser
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});