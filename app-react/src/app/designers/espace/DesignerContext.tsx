'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon } from '@/components/ui/Icon';
import { SPACE_LOGIN, SPACE_SIGNUP, type Designer } from '@/lib/gallery';
import { Top } from '../Top';
import { DesignerShell } from './DesignerShell';
import { Profile } from './Profile';
import { useDesigner } from './useDesigner';
import page from '../designers.module.css';
import styles from './espace.module.css';

export interface DesignerCtx { userId: string; email: string; designer: Designer; reload: () => void }
const Ctx = createContext<DesignerCtx | null>(null);
/** The designer of every page of her space (the layout only shows them once she is in). */
export function useDesignerSpace(): DesignerCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDesignerSpace outside the designer space');
  return v;
}

/** Her space: logged out, the door (create it, or log in); a Jehre account without a profile yet, the short profile
 *  form; a designer, her dashboard (the same frame as the sellers' one). */
export function DesignerSpace({ children }: { children: ReactNode }) {
  const [who, reload] = useDesigner();
  if (who.state === 'loading') return <CloudLoader full label="Ouverture de votre espace…" />;
  if (who.state === 'in') return <Ctx.Provider value={{ userId: who.userId, email: who.email, designer: who.designer, reload }}><DesignerShell>{children}</DesignerShell></Ctx.Provider>;
  return (
    <main className={page.page}>
      <Top on="espace" />
      {who.state === 'new' ? <div className={styles.wrap}><Profile userId={who.userId} onDone={reload} /></div>
        : who.state === 'error' ? <Gate title="Mon espace" text="Le serveur n’a pas répondu."><Button variant="secondary" icon="refresh" onClick={reload}>Réessayer</Button></Gate>
        : (
          <Gate title="Votre espace designer" text="Avec votre compte Jehre.">
            <ButtonLink href={SPACE_SIGNUP} block>Créer mon espace</ButtonLink>
            <ButtonLink href={SPACE_LOGIN} variant="secondary" icon="user" block>Se connecter</ButtonLink>
          </Gate>
        )}
    </main>
  );
}

function Gate({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return <div className={styles.wrap}><section className={styles.gate}><Icon name="cloud" size={40} /><h1>{title}</h1><p>{text}</p>{children}</section></div>;
}
