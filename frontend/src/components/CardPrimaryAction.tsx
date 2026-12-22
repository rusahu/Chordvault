import { UnstyledButton } from '@mantine/core';
import type { ReactNode } from 'react';
import { CardTitle } from './CardTitle';

interface CardPrimaryActionProps {
  onClick: () => void;
  children: ReactNode;
}

export function CardPrimaryAction({ children, onClick }: CardPrimaryActionProps) {
  return (
    <CardTitle>
      <UnstyledButton className="card-primary-action" onClick={onClick}>
        {children}
      </UnstyledButton>
    </CardTitle>
  );
}
