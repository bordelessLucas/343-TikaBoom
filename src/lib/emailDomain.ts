import { formatEmailInput } from './brPayments';

/** Domínios de teste / descartáveis — aviso no onboarding (Supabase também bloqueia vários). */
const BLOCKED_OR_FAKE = new Set([
  'email.com',
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  'throwaway.email',
  'yopmail.com',
  '10minutemail.com',
  'trashmail.com',
  'sharklasers.com',
]);

const DISPOSABLE_HINTS = [
  'temp',
  'trash',
  'fake',
  'mailinator',
  'guerrilla',
  'throwaway',
  'discard',
];

export type EmailDomainCheck = {
  email: string;
  domain: string;
  /** true = domínio claramente inválido/fake */
  blocked: boolean;
  /** true = parece descartável — só aviso */
  warning: boolean;
  message?: string;
};

export function checkEmailDomain(raw: string): EmailDomainCheck {
  const email = formatEmailInput(raw);
  const domain = (email.split('@')[1] || '').toLowerCase();
  if (!domain || !domain.includes('.')) {
    return {
      email,
      domain,
      blocked: true,
      warning: false,
      message: 'Informe um e-mail com domínio válido (ex.: gmail.com).',
    };
  }

  if (BLOCKED_OR_FAKE.has(domain)) {
    return {
      email,
      domain,
      blocked: true,
      warning: false,
      message: `O domínio @${domain} não é aceito. Use um e-mail real (Gmail, Outlook, etc.).`,
    };
  }

  const looksDisposable = DISPOSABLE_HINTS.some((h) => domain.includes(h));
  if (looksDisposable) {
    return {
      email,
      domain,
      blocked: false,
      warning: true,
      message: `O domínio @${domain} parece temporário. Prefira um e-mail pessoal permanente.`,
    };
  }

  // gmail curto demais (regra conhecida do Supabase)
  const local = email.split('@')[0] || '';
  if (domain === 'gmail.com' && local.replace(/\./g, '').split('+')[0].length < 6) {
    return {
      email,
      domain,
      blocked: false,
      warning: true,
      message: 'Este Gmail parece curto demais e pode ser rejeitado. Confira o endereço.',
    };
  }

  return { email, domain, blocked: false, warning: false };
}
