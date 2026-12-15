import { defineConfig } from "vite";
// Tauri loads the built files from ./dist (see src-tauri/tauri.conf.json).
export default defineConfig({ clearScreen: false, server: { port: 1420, strictPort: true }, build: { target: "es2021" } });
