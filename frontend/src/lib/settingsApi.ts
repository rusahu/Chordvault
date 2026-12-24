import type { User } from '../types';
import type { ApiCaller } from './api';

export interface OcrModels {
  model: string;
  models: { id: string; label: string }[];
}

export const getLoginMethods = (call: ApiCaller) => call<User>('GET', '/api/auth/session');

export const getLanguages = (call: ApiCaller) =>
  call<{ languages: string[] }>('GET', '/api/settings/languages').then(d => d.languages);

export const getOcrModels = (call: ApiCaller) => call<OcrModels>('GET', '/api/settings/ocr-model');

export const getOcrPrompt = (call: ApiCaller) =>
  call<{ prompt: string | null; defaultPrompt: string }>('GET', '/api/settings/ocr-prompt');

export const getGeminiKeySaved = (call: ApiCaller) =>
  call<{ hasKey: boolean }>('GET', '/api/settings/gemini-key').then(d => d.hasKey);

interface McpAccess {
  id: string;
  name: string;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
}
interface McpConnection extends McpAccess { origins: string[] }
export type TokenLifetime = { expires_in_days: number } | { expires_in_months: number } | { expires_in_years: number } | { never_expires: true };
const tokensPath = '/api/settings/mcp-tokens';
const appsPath = '/api/settings/mcp-connections';
export const getMcpTokens = (call: ApiCaller) => call<{ enabled: boolean; endpoint: string; tokens: McpAccess[] }>('GET', tokensPath);
export async function getMcpSettings(call: ApiCaller) {
  const [tokens, apps] = await Promise.all([
    getMcpTokens(call),
    call<{ connections: McpConnection[] }>('GET', appsPath),
  ]);
  return { ...tokens, ...apps };
}
export const createMcpToken = (call: ApiCaller, input: { name: string; scopes: string[] } & TokenLifetime) =>
  call<{ token: McpAccess; secret: string }>('POST', tokensPath, input);
export const revokeMcpToken = (call: ApiCaller, id: string) => call('DELETE', tokensPath + '/' + encodeURIComponent(id));
export const disconnectApp = (call: ApiCaller, id: string) => call('DELETE', appsPath + '/' + encodeURIComponent(id));
