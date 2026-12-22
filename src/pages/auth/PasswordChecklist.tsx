import { Check, Circle } from 'lucide-react';
import passwords from './common-passwords.txt?raw';

// Django's django/contrib/auth/common-passwords.txt.gz, filtered to 8+ characters.
// Keep comparisons local so the password never leaves the form while typing.
const common = new Set(passwords.trim().split('\n'));

export function PasswordChecklist({ password, email }: { password: string; email: string }) {
  const address = email.trim().toLowerCase();
  const normalized = password.toLowerCase();
  const number = /\p{Nd}/u.test(password);
  const symbol = /[\p{P}\p{S}]/u.test(password);
  const rules = [
    { label: 'Contains at least 8 characters', met: password.length >= 8 },
    { label: 'Contains both lowercase (a-z) and uppercase letters (A-Z)', met: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { label: 'Contains at least one number (0-9) or a symbol', met: number || symbol },
    { label: 'Does not contain your email address', met: !!address && !!password && !normalized.includes(address) },
    { label: 'Is not commonly used', met: password.length >= 8 && !common.has(normalized.trim()) },
  ];

  return (
    <div className="ez-auth-help" id="signup-password-help">
      <strong>Create a password that:</strong>
      <ul className="ez-password-rules">
        {rules.map(({ label, met }) => {
          const Icon = met ? Check : Circle;
          return (
            <li key={label} className={met ? 'met' : undefined}>
              <Icon size={met ? 16 : 10} aria-hidden="true" />
              <span><span className="sr-only">{met ? 'Met' : 'Pending'}: </span>{label}</span>
            </li>
          );
        })}
      </ul>
      {(!number || !symbol) && <p>Sign up requires both a number and a symbol.</p>}
    </div>
  );
}
