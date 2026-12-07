import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DesignerSpace } from './DesignerContext';

export const metadata: Metadata = { title: 'Mon espace designer', robots: { index: false, follow: false } };

/** jehre.com/designers/espace/… — the designer's dashboard (its pages share the frame and who she is). */
export default function SpaceLayout({ children }: { children: ReactNode }) {
  return <DesignerSpace>{children}</DesignerSpace>;
}
