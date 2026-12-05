import type { ReactNode } from 'react';

export interface SectionHeadingProps {
  /** Id of the heading element; the section is labelled by it. */
  id: string;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function SectionHeading({ id, title, description, action }: SectionHeadingProps) {
  return (
    <section aria-labelledby={id}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <h2 id={id} className="text-balance mt-0 text-xl font-semibold tracking-tight">
            {title}
          </h2>
          {description ? (
            <p className="mt-1 max-w-prose text-sm text-[rgb(var(--muted-foreground))]">{description}</p>
          ) : null}
        </div>
        {action ? (
          <div className="flex shrink-0 items-center gap-2">{action}</div>
        ) : null}
      </div>
    </section>
  );
}
