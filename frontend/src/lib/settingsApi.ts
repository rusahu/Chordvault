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

interface McpConnection {
  id: string;
  name: string;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
}
interface McpToken extends McpConnection { expires_at: string }
const tokensPath = '/api/settings/mcp-tokens';
const appsPath = '/api/settings/mcp-connections';
export const getMcpTokens = (call: ApiCaller) => call<{ enabled: boolean; endpoint: string; tokens: McpToken[] }>('GET', tokensPath);
export async function getMcpSettings(call: ApiCaller) {
  const [tokens, apps] = await Promise.all([
    getMcpTokens(call),
    call<{ connections: McpConnection[]; client_id?: string }>('GET', appsPath),
  ]);
  return { ...tokens, ...apps };
}
export const createMcpToken = (call: ApiCaller, input: { name: string; scopes: string[]; expires_in_days: number }) =>
  call<{ token: McpToken; secret: string }>('POST', tokensPath, input);
export const revokeMcpToken = (call: ApiCaller, id: string) => call('DELETE', tokensPath + '/' + encodeURIComponent(id));
export const registerClient = (call: ApiCaller) => call('POST', appsPath, {});
export const disconnectApp = (call: ApiCaller, id: string) => call('DELETE', appsPath + '/' + encodeURIComponent(id));
