import type { ReactNode } from 'react';

export function Doc({ title, children }: { title: string; children: ReactNode }) {
  return <div className="wrap py-14"><title>{`${title}: Novella`}</title><div className="doc">{children}</div></div>;
}
