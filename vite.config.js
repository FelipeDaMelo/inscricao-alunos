import { defineConfig } from 'vite'
import { resolve } from 'path'

// https://vitejs.dev/config/
export default defineConfig({
  root: '.', // garante que a raiz do projeto seja usada corretamente
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        pretensoes: resolve(__dirname, 'pretensoes/index.html'),
      },
    },
  },
})
