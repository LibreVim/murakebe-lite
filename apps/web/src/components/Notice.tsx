import type { ReactNode } from 'react';

import { MurakebeMark } from '@/components/MurakebeMark';
import { cn } from '@/lib/utils';

interface NoticeProps {
  eyebrow?: string;
  title: string;
  message?: string;
  action?: ReactNode;
  className?: string;
}

export function Notice({ eyebrow, title, message, action, className }: NoticeProps) {
  return (
    <div
      className={cn(
        'mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center animate-rise sm:py-28',
        className,
      )}
    >
      <MurakebeMark size={76} className="mb-8 opacity-90" />
      {eyebrow ? <p className="eyebrow mb-3">{eyebrow}</p> : null}
      <h2 className="max-w-sm font-serif text-[26px] font-medium leading-tight text-fg sm:text-[30px]">
        {title}
      </h2>
      {message ? (
        <p className="mt-3 max-w-sm text-[13.5px] leading-relaxed text-muted">{message}</p>
      ) : null}
      {action ? <div className="mt-7">{action}</div> : null}
    </div>
  );
}
