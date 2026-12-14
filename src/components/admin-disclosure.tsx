import type { HTMLAttributes, ReactNode } from 'react';

export function AdminDisclosure({
  title,
  children,
  className = '',
  ...props
}: HTMLAttributes<HTMLDetailsElement> & { title: ReactNode }) {
  return (
    <details className={`panel admin-disclosure ${className}`.trim()} {...props}>
      <summary>
        <h2>{title}</h2>
      </summary>
      <div className="admin-disclosure-content">{children}</div>
    </details>
  );
}
