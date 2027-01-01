import type { ComponentPropsWithoutRef, ReactNode } from 'react';

/** One block of the moderator's console: a title, something small beside it, and the rest below. */
export function Panel({
  title,
  badge,
  className,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<'section'>, 'title'> & { title: ReactNode; badge?: ReactNode }) {
  return (
    <section className={className ? `panel ${className}` : 'panel'} {...rest}>
      <div className="panel-head">
        <h2>{title}</h2>
        {badge}
      </div>
      {children}
    </section>
  );
}
