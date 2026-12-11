import { supabase } from './supabase';

/* The launch offer, live (public.launch_spots): the Essentiel pack offered to the first sign-ups, with the REAL
   number of spots left. Same words as the current site (launch.js). Nothing shows when the offer is over or the
   count cannot be read. */

interface Spots { active?: boolean; trial?: boolean; spots?: number; left?: number; months?: number; trialMonths?: number }
export interface LaunchOffer { title: string; detail: string; left: string }

const NB = ' ';

export async function launchOffer(): Promise<LaunchOffer | null> {
  try {
    const { data, error } = await supabase().rpc('launch_spots');
    const o = (error ? null : data) as Spots | null;
    if (!o || typeof o !== 'object' || !(o.active || o.trial)) return null;
    const tm = Number(o.trialMonths) || 1;
    const first = tm > 1 ? `${tm}${NB}mois offerts` : '1er mois offert';
    const left = Number(o.left) || 0;
    // the free month comes only with the purchase of a model
    if (!o.active) return { title: `Ton ${first} d’Essentiel avec ton modèle.`, detail: 'À l’achat d’un modèle.', left: '' };
    return {
      // 3 months of Essentiel at 3 500 F = 10 500 F: « plus de 10 000 F » is true
      title: `Gagne plus de 10${NB}000${NB}F${NB}: ${o.months}${NB}mois de pack Essentiel offerts.`,
      detail: `Pour les ${o.spots} premières. Ensuite, 1er mois offert.`,
      left: left <= 20 ? `Plus que ${left} place${left > 1 ? 's' : ''}` : 'Inscris-toi vite avant que les places finissent',
    };
  } catch { return null; }
}

/** The countries Jehre's sellers call from: dial code, flag, name (the first is the default). West Africa first, then
 *  Central Africa and the Maghreb where many clients are, then every other African country (A → Z), then abroad. */
export const COUNTRIES: readonly [string, string, string][] = [
  ['225', '🇨🇮', 'Côte d’Ivoire'], ['221', '🇸🇳', 'Sénégal'], ['223', '🇲🇱', 'Mali'], ['226', '🇧🇫', 'Burkina Faso'],
  ['228', '🇹🇬', 'Togo'], ['229', '🇧🇯', 'Bénin'], ['227', '🇳🇪', 'Niger'], ['224', '🇬🇳', 'Guinée'],
  ['237', '🇨🇲', 'Cameroun'], ['243', '🇨🇩', 'RD Congo'], ['242', '🇨🇬', 'Congo'], ['241', '🇬🇦', 'Gabon'],
  ['212', '🇲🇦', 'Maroc'],
  ['27', '🇿🇦', 'Afrique du Sud'], ['213', '🇩🇿', 'Algérie'], ['244', '🇦🇴', 'Angola'], ['267', '🇧🇼', 'Botswana'],
  ['257', '🇧🇮', 'Burundi'], ['238', '🇨🇻', 'Cap-Vert'], ['236', '🇨🇫', 'Centrafrique'], ['269', '🇰🇲', 'Comores'],
  ['253', '🇩🇯', 'Djibouti'], ['20', '🇪🇬', 'Égypte'], ['291', '🇪🇷', 'Érythrée'], ['268', '🇸🇿', 'Eswatini'],
  ['251', '🇪🇹', 'Éthiopie'], ['220', '🇬🇲', 'Gambie'], ['233', '🇬🇭', 'Ghana'], ['245', '🇬🇼', 'Guinée-Bissau'],
  ['240', '🇬🇶', 'Guinée équatoriale'], ['254', '🇰🇪', 'Kenya'], ['266', '🇱🇸', 'Lesotho'], ['231', '🇱🇷', 'Liberia'],
  ['218', '🇱🇾', 'Libye'], ['261', '🇲🇬', 'Madagascar'], ['265', '🇲🇼', 'Malawi'], ['230', '🇲🇺', 'Maurice'],
  ['222', '🇲🇷', 'Mauritanie'], ['258', '🇲🇿', 'Mozambique'], ['264', '🇳🇦', 'Namibie'], ['234', '🇳🇬', 'Nigeria'],
  ['256', '🇺🇬', 'Ouganda'], ['250', '🇷🇼', 'Rwanda'], ['239', '🇸🇹', 'Sao Tomé-et-Principe'], ['248', '🇸🇨', 'Seychelles'],
  ['232', '🇸🇱', 'Sierra Leone'], ['252', '🇸🇴', 'Somalie'], ['249', '🇸🇩', 'Soudan'], ['211', '🇸🇸', 'Soudan du Sud'],
  ['255', '🇹🇿', 'Tanzanie'], ['235', '🇹🇩', 'Tchad'], ['216', '🇹🇳', 'Tunisie'], ['260', '🇿🇲', 'Zambie'],
  ['263', '🇿🇼', 'Zimbabwe'],
  ['1', '🇨🇦', 'Canada'], ['33', '🇫🇷', 'France'], ['32', '🇧🇪', 'Belgique'], ['41', '🇨🇭', 'Suisse'], ['44', '🇬🇧', 'Royaume-Uni'],
];

/** Every other calling code, for the flag shown next to the code she types (any country, not a fixed list). */
const WORLD: readonly [string, string][] = [
  ['49','DE'],['39','IT'],['34','ES'],['351','PT'],['31','NL'],['352','LU'],['377','MC'],['43','AT'],['45','DK'],['46','SE'],['47','NO'],['358','FI'],
  ['354','IS'],['353','IE'],['30','GR'],['48','PL'],['420','CZ'],['421','SK'],['36','HU'],['40','RO'],['359','BG'],['385','HR'],['386','SI'],
  ['381','RS'],['382','ME'],['387','BA'],['389','MK'],['355','AL'],['383','XK'],['370','LT'],['371','LV'],['372','EE'],['375','BY'],['380','UA'],
  ['373','MD'],['7','RU'],['90','TR'],['357','CY'],['356','MT'],['376','AD'],['378','SM'],['423','LI'],['350','GI'],
  ['52','MX'],['53','CU'],['509','HT'],['1809','DO'],['1876','JM'],['1868','TT'],['1246','BB'],['1242','BS'],['502','GT'],['503','SV'],['504','HN'],
  ['505','NI'],['506','CR'],['507','PA'],['55','BR'],['54','AR'],['56','CL'],['57','CO'],['58','VE'],['51','PE'],['593','EC'],['591','BO'],
  ['595','PY'],['598','UY'],['592','GY'],['597','SR'],['594','GF'],['590','GP'],['596','MQ'],['262','RE'],['508','PM'],['687','NC'],['689','PF'],
  ['86','CN'],['81','JP'],['82','KR'],['852','HK'],['853','MO'],['886','TW'],['91','IN'],['92','PK'],['880','BD'],['94','LK'],['977','NP'],
  ['93','AF'],['98','IR'],['964','IQ'],['963','SY'],['961','LB'],['962','JO'],['972','IL'],['970','PS'],['966','SA'],['971','AE'],['974','QA'],
  ['973','BH'],['965','KW'],['968','OM'],['967','YE'],['60','MY'],['65','SG'],['62','ID'],['63','PH'],['66','TH'],['84','VN'],['855','KH'],
  ['856','LA'],['95','MM'],['61','AU'],['64','NZ'],['679','FJ'],['7','KZ'],['998','UZ'],['996','KG'],['992','TJ'],['993','TM'],['994','AZ'],
  ['995','GE'],['374','AM'],['976','MN'],['960','MV'],['975','BT'],['673','BN'],['670','TL'],['675','PG'],
];
const flagOf = (iso: string) => iso.toUpperCase().replace(/./g, (c) => String.fromCodePoint(127397 + c.charCodeAt(0)));
/** The flag of a calling code she types (« 237 » → 🇨🇲), the longest known code first; '' when unknown. */
export function dialFlag(code: string): string {
  const d = code.replace(/\D/g, '');
  for (let n = Math.min(4, d.length); n > 0; n--) {
    const k = d.slice(0, n);
    const c = COUNTRIES.find((x) => x[0] === k); if (c && k.length === d.length) return c[1];
    const w = WORLD.find((x) => x[0] === k); if (w && k.length === d.length) return flagOf(w[1]);
  }
  return '';
}

