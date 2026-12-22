import { UnstyledButton } from '@mantine/core';
import type { ReactNode } from 'react';
import { CardTitle } from './CardTitle';

interface CardPrimaryActionProps {
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}

export function CardPrimaryAction({ children, onClick, disabled }: CardPrimaryActionProps) {
  return (
    <CardTitle>
      <UnstyledButton className="card-primary-action" onClick={onClick} disabled={disabled}>
        {children}
      </UnstyledButton>
    </CardTitle>
  );
}
