import * as Tooltip from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';

export function Tip({ label, children, side = 'bottom' }: { label: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <Tooltip.Root delayDuration={250}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side={side}
          sideOffset={8}
          className="z-50 max-w-64 rounded-md bg-lacquer px-3 py-2 text-[13px] leading-snug text-gofun shadow-lg"
        >
          {label}
          <Tooltip.Arrow className="fill-lacquer" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
