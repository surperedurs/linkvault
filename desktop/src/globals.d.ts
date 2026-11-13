declare module "*.css" {
  const css: string;
  export default css;
}

interface WebviewApi {
  postMessage(message: unknown): Promise<any>;
  onMessage(callback: (message: any) => void): void;
}

declare const webviewApi: WebviewApi;