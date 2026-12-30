import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// เติมรายชื่อไฟล์ที่ต้องเก็บไว้ใช้ออฟไลน์ลงใน sw.js
function offlineFiles() {
  return {
    name: 'offline-files',
    apply: 'build',
    writeBundle({ dir }, bundle) {
      const files = ['/', ...Object.keys(bundle).filter((f) => f !== 'index.html').map((f) => `/${f}`)];
      const path = resolve(dir, 'sw.js');
      writeFileSync(path, readFileSync(path, 'utf8')
        .replace('__VERSION__', Date.now().toString(36))
        .replace('__FILES__', JSON.stringify(files)));
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineFiles()],
});
