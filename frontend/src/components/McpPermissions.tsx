import { useI18n } from '../context/I18nContext';
import { Checkbox, Stack, Table, Text } from '@mantine/core';
import { groups, actions, allScopes, type Scope } from '../../../shared/mcpScopes.mjs';

interface Props {
  scopes: Scope[];
  setScopes: (value: Scope[]) => void;
  available?: string[];
}

export function McpPermissions({ scopes, setScopes, available = allScopes }: Props) {
  const { t, tReplace } = useI18n();
  const actionLabels = { read: t('mcp.read'), write: t('mcp.write'), publish: t('mcp.publish') };
  const groupLabels = { songs: t('mcp.songs'), setlists: t('setlist.title') };
  const items = { songs: t('offline.songs'), setlists: t('offline.setlists') };

  function toggle(group: typeof groups[number], index: number, selected: boolean) {
    const next = allScopes.filter(scope => {
      if (!scope.startsWith(group + ':')) return scopes.includes(scope);
      const level = actions.findIndex(action => scope === group + ':' + action);
      return selected ? level <= index || scopes.includes(scope) : level < index && scopes.includes(scope);
    });
    setScopes(next);
  }

  const columns = actions.filter(action => groups.some(group => available.includes(group + ':' + action)));
  return <Stack gap="xs">
    <Table aria-label={t('mcp.permissions')} horizontalSpacing={4} verticalSpacing={4} fz="sm">
      <Table.Thead>
        <Table.Tr>
          <Table.Th scope="col">{t('mcp.library')}</Table.Th>
          {columns.map(action => <Table.Th key={action} scope="col" ta="center">{actionLabels[action]}</Table.Th>)}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {groups.map(group => available.includes(group + ':read') && <Table.Tr key={group}>
          <Table.Th scope="row" fw={500}>{groupLabels[group]}</Table.Th>
          {columns.map(action => {
            const scope = `${group}:${action}` as Scope;
            return <Table.Td key={scope}>
              {available.includes(scope) && <Checkbox size="sm" w="fit-content" mx="auto" my={4}
                aria-label={tReplace('mcp.permissionLabel', { action: actionLabels[action], items: items[group] })} checked={scopes.includes(scope)}
                onChange={event => toggle(group, actions.indexOf(action), event.currentTarget.checked)} />}
            </Table.Td>;
          })}
        </Table.Tr>)}
      </Table.Tbody>
    </Table>
    <Text size="xs" c="dimmed">{t('mcp.permissionHelp')}</Text>
  </Stack>;
}
