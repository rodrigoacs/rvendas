import { postalCode } from './format.js';

export const emptyAddress = () => ({ postal_code: '', street: '', number: '', complement: '', district: '', city: '', state: '', reference: '' });

/** Endereço com algum campo preenchido vai para a API (que exige rua, cidade e UF); vazio fica de fora. */
export const addressFilled = (a) => Object.values(a).some((v) => typeof v === 'string' && v.trim());

/** Endereço numa linha só, como sai na notinha. */
export const addressLine = (a) =>
  a ? [[a.street, a.number].filter(Boolean).join(', '), a.complement, a.district, `${a.city}/${a.state}`, postalCode(a.postal_code)].filter(Boolean).join(' · ') : '';
