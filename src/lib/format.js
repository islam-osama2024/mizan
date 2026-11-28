import config from '../../brand.config.js';
import { dict } from '../i18n.js';

const nu = config.numerals === 'arab' ? 'arab' : 'latn';
const loc = (lang) => `${dict[lang].locale}-u-nu-${nu}-ca-gregory`;

export const makeFormatters = (lang) => {
  const l = loc(lang);
  const nf = new Intl.NumberFormat(l, { maximumFractionDigits: 2 });
  const cur = config.currency[lang] || config.currency.en;
  const fmtNum = (n) => nf.format(n);
  return {
    num: fmtNum,
    money: (n) => `${fmtNum(n)} ${cur}`,
    currency: cur,
    monthLabel: (m) => {
      const [y, mm] = m.split('-').map(Number);
      return new Intl.DateTimeFormat(l, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, mm - 1, 1)));
    },
    monthShort: (m) => {
      const [y, mm] = m.split('-').map(Number);
      return new Intl.DateTimeFormat(l, { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, mm - 1, 1)));
    },
    date: (iso) => {
      const [y, m, d] = iso.split('-').map(Number);
      return new Intl.DateTimeFormat(l, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
    },
    dateFull: (iso) => {
      const [y, m, d] = iso.split('-').map(Number);
      return new Intl.DateTimeFormat(l, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
    },
    weekday: (iso) => {
      const [y, m, d] = iso.split('-').map(Number);
      return new Intl.DateTimeFormat(l, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
    },
  };
};
