import React from 'react';
import { autoFit } from '../lib/autoFit';
import { fontScaleValue } from '../lib/displayPreferences';
import { showStatusNotification } from '../lib/notifications';

interface ChordSheetProps {
  html: string;
  twoCol?: boolean;
  fontSize?: number;
}

export function fitChordSheet(fontSize: number, twoCol: boolean, t: (key: string) => string) {
  const layout = autoFit();
  if (layout.needsScroll) showStatusNotification(t('display.needsScroll'));
  else if (layout.fontSize === fontSize && layout.twoCol === twoCol) showStatusNotification(t('display.alreadyFits'));
  window.scrollTo(0, 0);
  return layout;
}

export function ChordSheet({ html, twoCol, fontSize }: ChordSheetProps) {
  // Manual/Legacy Scaling Logic
  const manualScale = fontScaleValue(fontSize || 0);

  const style: React.CSSProperties = manualScale ? { '--font-scale': String(manualScale) } as React.CSSProperties : {};

  const cls = `chord-sheet-wrap${twoCol ? ' two-col' : ''}`;

  return (
    <div
      className={cls}
      style={style}
    >
      <div id="chord-output" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
