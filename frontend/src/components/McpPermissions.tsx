import { Checkbox, Group, Stack, Text } from '@mantine/core';
import { groups, actions, allScopes, type Scope } from '../../../shared/mcpScopes.mjs';

interface Props {
  scopes: Scope[];
  setScopes: (value: Scope[]) => void;
  available?: string[];
}

export function McpPermissions({ scopes, setScopes, available = allScopes }: Props) {
  function toggle(group: typeof groups[number], index: number, selected: boolean) {
    const next = allScopes.filter(scope => {
      if (!scope.startsWith(group + ':')) return scopes.includes(scope);
      const level = actions.findIndex(action => scope === group + ':' + action);
      return selected ? level <= index || scopes.includes(scope) : level < index && scopes.includes(scope);
    });
    setScopes(next);
  }

  return <Stack gap="xs">
    {groups.map(group => available.includes(group + ':read') && <Group key={group} gap="sm">
      {actions.map((action, index) => {
        const scope = `${group}:${action}` as Scope;
        if (!available.includes(scope)) return null;
        return <Checkbox key={scope} size="sm" label={action[0].toUpperCase() + action.slice(1) + ' ' + group}
          checked={scopes.includes(scope)} onChange={event => toggle(group, index, event.currentTarget.checked)} />;
      })}
    </Group>)}
    <Text size="xs" c="dimmed">Write allows changes to private items. Publish also allows public changes without another prompt.</Text>
  </Stack>;
}
