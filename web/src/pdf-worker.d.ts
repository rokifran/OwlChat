// Deklarasi modul Vite ?url untuk pdf.js worker
declare module 'pdfjs-dist/build/pdf.worker.min.mjs?url' {
  const src: string;
  export default src;
}
