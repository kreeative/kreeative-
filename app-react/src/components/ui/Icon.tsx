import { useId } from 'react';
import { ICONS, type IconName } from './icons';

export type { IconName };

interface IconProps { name: IconName; size?: number; className?: string; title?: string; /** drawn in the logo's full rainbow (the page she is on, in the menu) */ rainbow?: boolean }

/** One of Jehre's icons (Iconly, Curved). It takes the colour of the text around it. */
export function Icon({ name, size = 20, className, title, rainbow }: IconProps) {
  const icon = ICONS[name];
  // the rainbow: the icon itself (white, so its bold or curved shape shows) is the mask of a rainbow square. It
  // stays one <svg>, sized like the others; it works the same in Chromium and WebKit.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const body = rainbow
    ? `<defs><linearGradient id="g${uid}" gradientUnits="userSpaceOnUse" x1="2" y1="3" x2="22" y2="21">${RAINBOW_STOPS}</linearGradient>`
      + `<mask id="m${uid}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><g style="color:#fff">${icon.body}</g></mask></defs>`
      + `<rect width="24" height="24" fill="url(#g${uid})" mask="url(#m${uid})"/>`
    : icon.body;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox={icon.viewBox}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      dangerouslySetInnerHTML={{ __html: body }}
    />
  );
}

/** The logo's rainbow in its readable shades (--rainbow in tokens.css), for an icon. */
const RAINBOW_STOPS = ['#D63A6E', '#DD6A1F', '#B98500', '#10955A', '#1479BA', '#5B3EF0', '#A62BC8']
  .map((c, i) => `<stop offset="${(i / 6).toFixed(3)}" stop-color="${c}"/>`).join('');

/** The Jehre mark: the founder's hand-drawn cloud. In ink, or in the logo's full rainbow (`rainbow`). */
export function Logo({ height = 36, className, rainbow }: { height?: number; className?: string; rainbow?: boolean }) {
  const icon = ICONS.cloud;
  const grad = '<defs><linearGradient id="jehre-rainbow" x1="0" y1="0" x2="1" y2="0.35"><stop offset="0" stop-color="#E8467C"/><stop offset=".17" stop-color="#F08A3C"/><stop offset=".34" stop-color="#F0C414"/><stop offset=".5" stop-color="#22C97E"/><stop offset=".67" stop-color="#1E9BE0"/><stop offset=".84" stop-color="#6A4CFF"/><stop offset="1" stop-color="#C13CE0"/></linearGradient></defs>';
  return (
    <svg
      className={className}
      height={height}
      width={Math.round((height * 600) / 446)}
      viewBox={icon.viewBox}
      role="img"
      aria-label="Jehre"
      focusable="false"
      fill={rainbow ? 'url(#jehre-rainbow)' : 'currentColor'}
      dangerouslySetInnerHTML={{ __html: (rainbow ? grad : '') + icon.body }}
    />
  );
}
