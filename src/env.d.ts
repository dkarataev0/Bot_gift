/// <reference types="vite/client" />
declare const __BUILD_TIME__: string;
declare module '*.json' {
  const value: Record<string, string>;
  export default value;
}
