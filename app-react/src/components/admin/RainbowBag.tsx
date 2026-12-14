import { Icon } from '@/components/ui/Icon';
import s from './RainbowBag.module.css';

/** The white bag in the logo's rainbow: the sign of new orders (the notification, the home page's card). */
export function RainbowBag({ size = 50, className = '' }: { size?: number; className?: string }) {
  return <span className={`${s.bag} ${className}`} style={{ width: size, height: size }} aria-hidden="true"><Icon name="bag" size={Math.round(size * 0.44)} /></span>;
}
