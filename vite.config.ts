import { defineConfig } from 'vite';
import { productionPublic } from './scripts/production-public.mjs';
import { buildIdentity, publicPlatformTarget } from './scripts/build-identity.mjs';

export default defineConfig(({ mode }) => {
  const target = publicPlatformTarget(mode);
  return {
    base: './',
    envDir: false,
    define: { 'import.meta.env.VITE_PLATFORM': JSON.stringify(target) },
    build: { copyPublicDir: false },
    plugins: [productionPublic(), buildIdentity()],
  };
});
