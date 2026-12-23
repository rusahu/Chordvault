export const groups: readonly ['songs', 'setlists'];
export const actions: readonly ['read', 'write', 'publish'];
export type Scope = `${typeof groups[number]}:${typeof actions[number]}`;
export const allScopes: Scope[];
export function validateScopes(scopes: unknown): scopes is Scope[];
export function permissionsFor(scopes: Scope[]): Record<string, string[]>;
export function scopesFor(permissions: Record<string, string[]>): Scope[];
