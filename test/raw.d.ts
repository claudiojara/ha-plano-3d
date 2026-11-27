// Vite's `?raw` imports (file contents as a string), used by tests to read fixtures without node:fs.
declare module "*?raw" {
  const text: string;
  export default text;
}
