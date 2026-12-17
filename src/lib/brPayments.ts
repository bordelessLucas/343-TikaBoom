/**
 * Utilidades de pagamento para o Brasil: máscaras, validações (CPF, cartão, chave Pix)
 * e montagem do "Pix copia e cola" (BR Code EMV com CRC16).
 * Tudo puro e sem dependências, para valer tanto no modo demo quanto com gateway real.
 */

export const onlyDigits = (v: string) => v.replace(/\D/g, '');

/* ---------------------------------- Dinheiro --------------------------------- */

/** Converte o que o usuário digitou (qualquer texto) em centavos, ignorando não-dígitos. */
export function digitsToCents(raw: string, maxCents = 99_999_999): number {
  const d = onlyDigits(raw).replace(/^0+/, '');
  if (!d) return 0;
  const n = Number(d.slice(0, 12));
  return Math.min(n, maxCents);
}

/* ----------------------------------- CPF ------------------------------------- */

export function formatCpf(v: string): string {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function isValidCpf(v: string): boolean {
  const d = onlyDigits(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

/* --------------------------------- Telefone ---------------------------------- */

export function formatPhone(v: string): string {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function isValidPhone(v: string): boolean {
  const d = onlyDigits(v);
  if (d.length === 11) return d[2] === '9' && Number(d.slice(0, 2)) >= 11;
  return false;
}

/* ------------------------------ Data nasc. --------------------------------- */

/** Máscara DD/MM/AAAA enquanto digita. */
export function formatBirthDate(v: string): string {
  const d = onlyDigits(v).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** Converte DD/MM/AAAA → YYYY-MM-DD (ISO) ou null se inválida. */
export function parseBirthDateBr(v: string): string | null {
  const d = onlyDigits(v);
  if (d.length !== 8) return null;
  const day = Number(d.slice(0, 2));
  const month = Number(d.slice(2, 4));
  const year = Number(d.slice(4, 8));
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900) return null;
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) return null;
  if (dt > new Date()) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Idade mínima (padrão 13, alinhado aos Termos). */
export function isMinAge(isoDate: string, minAge = 13, now = new Date()): boolean {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return false;
  const birth = new Date(y, m - 1, d);
  let age = now.getFullYear() - birth.getFullYear();
  const md = now.getMonth() - birth.getMonth();
  if (md < 0 || (md === 0 && now.getDate() < birth.getDate())) age -= 1;
  return age >= minAge;
}

export function formatEmailInput(v: string): string {
  return v.trim().toLowerCase().replace(/\s+/g, '');
}

/* ------------------------------- Chave Pix ----------------------------------- */

export type PixKeyType = 'cpf' | 'phone' | 'email' | 'random';

export const PIX_KEY_TYPES: { id: PixKeyType; label: string; placeholder: string }[] = [
  { id: 'cpf', label: 'CPF', placeholder: '000.000.000-00' },
  { id: 'phone', label: 'Celular', placeholder: '(11) 91234-5678' },
  { id: 'email', label: 'E-mail', placeholder: 'voce@email.com' },
  { id: 'random', label: 'Aleatória', placeholder: 'Cole a chave aleatória' },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function maskPixKey(type: PixKeyType, v: string): string {
  switch (type) {
    case 'cpf':
      return formatCpf(v);
    case 'phone':
      return formatPhone(v);
    case 'email':
      return v.trim().toLowerCase();
    default:
      return v.trim().toLowerCase().slice(0, 36);
  }
}

/** Valor "limpo" que vai para o banco (CPF e celular só com dígitos). */
export function normalizePixKey(type: PixKeyType, v: string): string {
  switch (type) {
    case 'cpf':
    case 'phone':
      return onlyDigits(v);
    default:
      return v.trim().toLowerCase();
  }
}

/** Retorna a mensagem de erro, ou null se a chave é válida. */
export function validatePixKey(type: PixKeyType, v: string): string | null {
  const value = v.trim();
  if (!value) return 'Informe a chave Pix.';
  switch (type) {
    case 'cpf':
      return isValidCpf(value) ? null : 'CPF inválido. Confira os números.';
    case 'phone':
      return isValidPhone(value) ? null : 'Celular inválido. Use DDD e 9 dígitos.';
    case 'email':
      return EMAIL_RE.test(value) ? null : 'E-mail inválido.';
    default:
      return UUID_RE.test(value) ? null : 'Chave aleatória inválida. Ela tem 32 caracteres com hífens.';
  }
}

/** Exibição segura da chave (esconde parte do meio). */
export function displayPixKey(type: PixKeyType | string, key: string): string {
  if (type === 'cpf') {
    const d = onlyDigits(key);
    return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : key;
  }
  if (type === 'phone') {
    const d = onlyDigits(key);
    return d.length === 11 ? `(${d.slice(0, 2)}) *****-${d.slice(7)}` : key;
  }
  if (type === 'email') {
    const [u, host] = key.split('@');
    if (!host) return key;
    return `${u.slice(0, 2)}${'*'.repeat(Math.max(u.length - 2, 2))}@${host}`;
  }
  return key.length > 12 ? `${key.slice(0, 8)}...${key.slice(-4)}` : key;
}

export function pixKeyTypeLabel(type: string): string {
  return PIX_KEY_TYPES.find((t) => t.id === type)?.label ?? type;
}

/* -------------------------------- Cartão ------------------------------------- */

export type CardBrand = 'visa' | 'mastercard' | 'amex' | 'elo' | 'hipercard' | 'unknown';

const ELO_PREFIXES = [
  '4011', '4312', '4389', '4514', '4576', '5041', '5066', '5067', '5090',
  '6277', '6362', '6363', '6500', '6504', '6505', '6507', '6509', '6516', '6550',
];

export function detectCardBrand(number: string): CardBrand {
  const d = onlyDigits(number);
  if (!d) return 'unknown';
  if (ELO_PREFIXES.some((p) => d.startsWith(p))) return 'elo';
  if (d.startsWith('606282') || d.startsWith('3841')) return 'hipercard';
  if (/^3[47]/.test(d)) return 'amex';
  if (/^4/.test(d)) return 'visa';
  if (/^5[1-5]/.test(d)) return 'mastercard';
  const first4 = Number(d.slice(0, 4));
  if (d.length >= 4 && first4 >= 2221 && first4 <= 2720) return 'mastercard';
  return 'unknown';
}

export const CARD_BRAND_LABEL: Record<CardBrand, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  elo: 'Elo',
  hipercard: 'Hipercard',
  unknown: 'Cartão',
};

export const cardNumberLength = (brand: CardBrand) => (brand === 'amex' ? 15 : 16);
export const cardCvvLength = (brand: CardBrand) => (brand === 'amex' ? 4 : 3);

export function formatCardNumber(v: string): string {
  const brand = detectCardBrand(v);
  const d = onlyDigits(v).slice(0, cardNumberLength(brand));
  if (brand === 'amex') {
    return [d.slice(0, 4), d.slice(4, 10), d.slice(10, 15)].filter(Boolean).join(' ');
  }
  return d.replace(/(.{4})/g, '$1 ').trim();
}

export function luhnValid(number: string): boolean {
  const d = onlyDigits(number);
  if (d.length < 13) return false;
  let sum = 0;
  let dbl = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = Number(d[i]);
    if (dbl) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

export function formatExpiry(v: string): string {
  const d = onlyDigits(v).slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)}/${d.slice(2)}`;
}

export function validateExpiry(v: string, now = new Date()): string | null {
  const d = onlyDigits(v);
  if (d.length !== 4) return 'Use o formato MM/AA.';
  const month = Number(d.slice(0, 2));
  const year = 2000 + Number(d.slice(2));
  if (month < 1 || month > 12) return 'Mês inválido.';
  // o cartão vale até o último dia do mês de validade
  const lastDay = new Date(year, month, 0, 23, 59, 59);
  if (lastDay < now) return 'Cartão vencido.';
  if (year > now.getFullYear() + 20) return 'Validade inválida.';
  return null;
}

export type CardFormValues = { number: string; holder: string; expiry: string; cvv: string };
export type CardFormErrors = Partial<Record<keyof CardFormValues, string>>;

export function validateCard(values: CardFormValues): CardFormErrors {
  const errors: CardFormErrors = {};
  const brand = detectCardBrand(values.number);
  const digits = onlyDigits(values.number);

  if (digits.length !== cardNumberLength(brand) && !(brand === 'unknown' && digits.length >= 13)) {
    errors.number = 'Número do cartão incompleto.';
  } else if (!luhnValid(digits)) {
    errors.number = 'Número do cartão inválido.';
  }

  const name = values.holder.trim();
  if (name.length < 3 || !/\s/.test(name)) errors.holder = 'Informe o nome como está no cartão.';

  const exp = validateExpiry(values.expiry);
  if (exp) errors.expiry = exp;

  if (onlyDigits(values.cvv).length !== cardCvvLength(brand)) {
    errors.cvv = `Código com ${cardCvvLength(brand)} dígitos.`;
  }
  return errors;
}

/* ----------------------------- Pix copia e cola ------------------------------ */

const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`;

function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function asciiUpper(v: string, max: number): string {
  return v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .toUpperCase()
    .trim()
    .slice(0, max);
}

/** Monta um BR Code Pix dinâmico (formato "copia e cola"). */
export function buildPixPayload(opts: {
  key: string;
  merchantName: string;
  merchantCity: string;
  amountCents: number;
  txid: string;
}): string {
  const txid = opts.txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const body =
    tlv('00', '01') +
    tlv('01', '12') +
    tlv('26', tlv('00', 'br.gov.bcb.pix') + tlv('01', opts.key)) +
    tlv('52', '0000') +
    tlv('53', '986') +
    tlv('54', (opts.amountCents / 100).toFixed(2)) +
    tlv('58', 'BR') +
    tlv('59', asciiUpper(opts.merchantName, 25) || 'RECEBEDOR') +
    tlv('60', asciiUpper(opts.merchantCity, 15) || 'BRASIL') +
    tlv('62', tlv('05', txid)) +
    '6304';
  return body + crc16(body);
}
