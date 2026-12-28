import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PluginOption } from 'vite';

export interface DesignDemosPluginOptions {
  demosDir?: string;
  mountPrefix?: string;
}

export type DesignDemosMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) => void;

export function createDesignDemosMiddleware(options?: DesignDemosPluginOptions): DesignDemosMiddleware;
export function designDemosPlugin(options?: DesignDemosPluginOptions): PluginOption;
export default designDemosPlugin;
