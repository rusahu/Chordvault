import { Group, type GroupProps } from '@mantine/core';

export function SearchRow({ children, ...others }: GroupProps) {
  return <Group className="action-bar search-row" gap={10} mb={20} {...others}>{children}</Group>;
}
