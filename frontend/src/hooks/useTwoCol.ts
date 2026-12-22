import { useState } from 'react';
import { useMediaQuery } from '@mantine/hooks';
import { TWO_COL_MIN_WIDTH } from '../lib/displayPreferences';

const OPTIONS = { getInitialValueInEffect: false };

export function useTwoCol() {
  const canUseTwoCol = useMediaQuery(`(min-width: ${TWO_COL_MIN_WIDTH}px)`, undefined, OPTIONS);
  const responsiveDefault = useMediaQuery('(min-width: 768px)', undefined, OPTIONS);
  const [manualChoice, setManualChoice] = useState<boolean | null>(null);
  const twoCol = manualChoice ?? responsiveDefault;
  const toggleTwoCol = () => setManualChoice(!twoCol);
  const setTwoColTo = (value: boolean) => setManualChoice(value);
  return { twoCol, canUseTwoCol, toggleTwoCol, setTwoColTo };
}
