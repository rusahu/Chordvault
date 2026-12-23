export const groups = ['songs', 'setlists'];
export const actions = ['read', 'write', 'publish'];
export const allScopes = groups.flatMap(group => actions.map(action => group + ':' + action));

export function validateScopes(scopes) {
  if (!Array.isArray(scopes) || !scopes.length || new Set(scopes).size !== scopes.length) return false;
  return scopes.every(scope => {
    if (!allScopes.includes(scope)) return false;
    const [group, action] = scope.split(':');
    return actions.slice(0, actions.indexOf(action)).every(required => scopes.includes(group + ':' + required));
  });
}

export function permissionsFor(scopes) {
  return Object.fromEntries(groups.map(group => [group, actions.filter(action => scopes.includes(group + ':' + action))]));
}

export function scopesFor(permissions) {
  return groups.flatMap(group => (permissions?.[group] || []).map(action => group + ':' + action));
}
