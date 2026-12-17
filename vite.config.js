import { defineConfig } from "vite";
// base "./" so the built files load from disk inside Electron (see electron/main.cjs).
export default defineConfig({ base: "./", clearScreen: false, build: { target: "es2022" } });
