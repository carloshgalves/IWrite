"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { Input } from "@/components/ui/input";
import { useRegister } from "@/features/auth/session";
import { ApiError } from "@/lib/api/client";

export const BACKEND_UNAVAILABLE_MESSAGE = "Não conseguimos acessar o IWrite agora. Tente novamente em instantes.";
// Matches AuthMessages/RegistrationMessages on the backend — a frontend constant instead of the
// response body itself, so this stays independent of whatever the backend happens to send.
export const RATE_LIMITED_MESSAGE = "Muitas tentativas de cadastro. Aguarde um momento e tente novamente.";
export const ADMISSION_DENIED_MESSAGE = "Inscrição indisponível. Verifique seu convite ou entre em contato com o suporte do beta.";

const PERSONAS: { value: string; label: string }[] = [
  { value: "WRITER", label: "Escritor(a)" },
  { value: "EDITOR", label: "Editor(a)" },
  { value: "REVIEWER", label: "Revisor(a)" },
  { value: "BETA_READER", label: "Beta reader" },
  { value: "OTHER", label: "Outro" },
];

const FALLBACK_TIME_ZONE = "America/Sao_Paulo";

// Matches users.display_name varchar(255) (backend RegistrationService, RegistrationMessages).
const MAX_DISPLAY_NAME_LENGTH = 255;

/** Best-effort browser detection with a safe, always-valid IANA fallback: registration must never
 *  fail because a sandboxed or unusual environment can't report a time zone. */
export function detectTimeZone(): string {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return detected || FALLBACK_TIME_ZONE;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

export function RegisterForm() {
  const registerMutation = useRegister();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [invitationToken, setInvitationToken] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [primaryPersona, setPrimaryPersona] = useState("WRITER");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [timeZone] = useState(detectTimeZone);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Belt and braces with the disabled button: a second Enter press while the request is in
    // flight must not start another registration.
    if (registerMutation.isPending) {
      return;
    }

    const normalizedDisplayName = javaTrim(displayName);
    const normalizedEmail = javaTrim(email);
    const validation = validate(displayName, email, password, passwordConfirmation);
    setValidationError(validation);
    if (validation) {
      return;
    }

    registerMutation.mutate({
      displayName: normalizedDisplayName,
      email: normalizedEmail,
      password,
      passwordConfirmation,
      primaryPersona,
      timeZone,
      ...(invitationToken ? { invitationToken } : {}),
    });
  }

  const errorMessage = validationError ?? failureMessage(registerMutation.error);

  return (
    <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
      <p className="text-sm text-zinc-600">Beta privado para até dez autores. Use o email autorizado ou seu convite pessoal.</p>
      <div className="grid gap-1 text-sm">
        <label className="font-medium text-zinc-700" htmlFor="displayName">
          Nome de exibição
        </label>
        <Input
          id="displayName"
          name="displayName"
          type="text"
          autoComplete="name"
          autoFocus
          // No maxLength here: the DOM attribute truncates by UTF-16 code unit, not code point, so
          // it would cut off a paste of more than ~127 astral characters (e.g. emoji, each two code
          // units) well before the real 255-code-point limit `validate` below enforces correctly via
          // [...trimmedDisplayName].length. Enforcing both would just make the DOM one wrong first.
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </div>

      <div className="grid gap-1 text-sm">
        <label className="font-medium text-zinc-700" htmlFor="email">
          Email
        </label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>

      <div className="grid gap-1 text-sm">
        <label className="font-medium text-zinc-700" htmlFor="invitationToken">
          Código do convite (se recebido)
        </label>
        <Input
          id="invitationToken"
          name="invitationToken"
          type="password"
          autoComplete="off"
          maxLength={43}
          value={invitationToken}
          onChange={(event) => setInvitationToken(event.target.value)}
        />
      </div>

      <div className="grid gap-1 text-sm">
        <label className="font-medium text-zinc-700" htmlFor="password">
          Senha
        </label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={passwordVisible ? "text" : "password"}
            autoComplete="new-password"
            className="w-full pr-24"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button
            type="button"
            aria-pressed={passwordVisible}
            className="absolute inset-y-0 right-0 rounded-r-md px-3 text-sm font-medium text-zinc-600 underline-offset-2 transition hover:text-zinc-900 focus-visible:underline"
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            {passwordVisible ? "Ocultar" : "Mostrar"}
            <span className="sr-only"> senha</span>
          </button>
        </div>
        <p className="text-xs text-zinc-500">Ao menos 10 caracteres, incluindo letras e números.</p>
      </div>

      <div className="grid gap-1 text-sm">
        <label className="font-medium text-zinc-700" htmlFor="passwordConfirmation">
          Confirme a senha
        </label>
        <Input
          id="passwordConfirmation"
          name="passwordConfirmation"
          type={passwordVisible ? "text" : "password"}
          autoComplete="new-password"
          value={passwordConfirmation}
          onChange={(event) => setPasswordConfirmation(event.target.value)}
        />
      </div>

      <div className="grid gap-1 text-sm">
        <label className="font-medium text-zinc-700" htmlFor="primaryPersona">
          Perfil principal
        </label>
        <select
          id="primaryPersona"
          name="primaryPersona"
          className="min-h-10 rounded-md border border-zinc-300 bg-white px-3 py-2 outline-none transition focus:border-zinc-700"
          value={primaryPersona}
          onChange={(event) => setPrimaryPersona(event.target.value)}
        >
          {PERSONAS.map((persona) => (
            <option key={persona.value} value={persona.value}>
              {persona.label}
            </option>
          ))}
        </select>
      </div>

      {errorMessage ? <FeedbackMessage variant="error">{errorMessage}</FeedbackMessage> : null}

      <Button type="submit" disabled={registerMutation.isPending}>
        {registerMutation.isPending ? "Criando conta…" : "Criar conta"}
      </Button>
    </form>
  );
}

// Mirrors the backend's PasswordPolicy, which tests Unicode letters/digits via
// Character.isLetter/Character.isDigit — not the ASCII-only [a-zA-Z]/[0-9] a plain regex would use.
const PASSWORD_HAS_LETTER = /\p{L}/u;
const PASSWORD_HAS_DIGIT = /\p{Nd}/u;

// Mirrors the backend's containsControlCharacter (RegistrationService#validateEmailFormat /
// #validateDisplayName): category Cc only, never Cf (e.g. ZWJ), so legitimate emoji sequences and
// scripts that lean on format characters keep working.
const CONTROL_CHARACTER = /\p{Cc}/u;
function containsControlCharacter(value: string) {
  return [...value].some((character) => CONTROL_CHARACTER.test(character));
}

// Mirrors the backend's EmailNormalizer.isAscii (#149 review): Java's toLowerCase(Locale.ROOT) and
// PostgreSQL's lower() are not guaranteed to canonicalize every Unicode code point the same way, so
// this slice restricts account emails to ASCII. Email only — displayName and password keep
// accepting any valid Unicode.
const NON_ASCII_CHARACTER = /[^\x00-\x7F]/;
function isAsciiOnly(value: string) {
  return !NON_ASCII_CHARACTER.test(value);
}

// Explicit stand-in for Java's String.trim() (#149 review): the backend trims by stripping every
// leading/trailing *code point* <= U+0020, which JavaScript's own String.prototype.trim() does not
// match (it strips a different, Unicode-whitespace-based set — e.g. it leaves a bare U+0001 in
// place, which Java's trim() would strip, and the two could disagree at the edges of a real email).
// Iterating by code point (not UTF-16 code unit) is still exactly equivalent to Java's char-based
// scan here: every code point <= U+0020 is in the BMP and is always one UTF-16 unit, never half of a
// surrogate pair.
function javaTrim(value: string): string {
  const codePoints = [...value];
  let start = 0;
  let end = codePoints.length;
  while (start < end && (codePoints[start].codePointAt(0) as number) <= 0x20) {
    start++;
  }
  while (end > start && (codePoints[end - 1].codePointAt(0) as number) <= 0x20) {
    end--;
  }
  return codePoints.slice(start, end).join("");
}

// Mirrors the backend's PasswordPolicy.MAX_UTF8_BYTES (#149 review): bcrypt silently ignores any
// UTF-8 byte past the 72nd, so a password must be rejected outright past that limit, never truncated.
const MAX_PASSWORD_UTF8_BYTES = 72;
const textEncoder = new TextEncoder();
function passwordUtf8ByteLength(password: string) {
  return textEncoder.encode(password).length;
}

// Mirrors the backend's BcryptInputPolicy (#149 review, round 7): TextEncoder alone cannot detect
// this — per the WHATWG encoding spec it silently replaces every unpaired surrogate with the same
// U+FFFD substitution, so it would report identical byte lengths for two different malformed
// passwords instead of surfacing the problem. This scans UTF-16 code units directly: a high
// surrogate (0xD800-0xDBFF) is only valid immediately followed by a low surrogate (0xDC00-0xDFFF);
// either half appearing without its other half is malformed. A valid pair is skipped as a unit, so
// it is never mistaken for two lone surrogates.
function hasUnpairedSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      // A high surrogate as the last unit has no next one: charCodeAt(i + 1) then returns NaN, and
      // NaN < x / NaN > x are both false in JS — without the explicit i + 1 >= value.length check,
      // that falls through as if a valid low surrogate had followed.
      if (i + 1 >= value.length) {
        return true;
      }
      const next = value.charCodeAt(i + 1);
      if (next < 0xdc00 || next > 0xdfff) {
        return true;
      }
      i++; // valid pair: skip the low surrogate we just consumed
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      return true; // low surrogate not preceded by a high surrogate we consumed above
    }
  }
  return false;
}

function validate(displayName: string, email: string, password: string, passwordConfirmation: string) {
  // javaTrim, not displayName.trim() (#149 review): the value validated here — and sent in the
  // payload — must be exactly the value the backend will see (RegistrationService#validateDisplayName
  // trims with Java's String.trim() first). JavaScript's trim() strips a different, Unicode-
  // whitespace-based set — e.g. it leaves U+00A0 (no-break space) in place, which Java's trim() does
  // not, so a name only over length once that trailing U+00A0 survives would pass here but fail there.
  const trimmedDisplayName = javaTrim(displayName);
  if (!trimmedDisplayName) {
    return "Informe seu nome de exibição.";
  }
  // Checked first, same order as the backend (#149 review, round 8): an unpaired surrogate is not
  // a control character and would otherwise reach the control-character/length checks unnoticed.
  if (hasUnpairedSurrogate(trimmedDisplayName)) {
    return "Informe um nome de exibição válido.";
  }
  // An embedded control character (e.g. a pasted NUL) is not stripped by trim() and must be
  // rejected before the length check, same order as the backend.
  if (containsControlCharacter(trimmedDisplayName)) {
    return "Informe um nome de exibição válido.";
  }
  if ([...trimmedDisplayName].length > MAX_DISPLAY_NAME_LENGTH) {
    return "O nome de exibição deve ter no máximo 255 caracteres.";
  }
  // javaTrim, not email.trim(): the value validated here must be exactly the value the backend will
  // see and validate (RegistrationService trims with Java's String.trim() before anything else).
  const trimmedEmail = javaTrim(email);
  if (!trimmedEmail) {
    return "Informe seu email.";
  }
  if (containsControlCharacter(trimmedEmail)) {
    return "Informe um email válido.";
  }
  if (!isAsciiOnly(trimmedEmail)) {
    return "Informe um email válido.";
  }
  if (!trimmedEmail.includes("@")) {
    return "Informe um email válido.";
  }
  if (!password) {
    return "Informe uma senha.";
  }
  if ([...password].length < 10 || !PASSWORD_HAS_LETTER.test(password) || !PASSWORD_HAS_DIGIT.test(password)) {
    return "A senha deve ter ao menos 10 caracteres, incluindo letras e números.";
  }
  // Checked ahead of the byte-length check: TextEncoder alone would silently substitute a lone
  // surrogate rather than reveal it, so this must run first (#149 review, round 7).
  if (hasUnpairedSurrogate(password)) {
    return "A senha contém caracteres inválidos.";
  }
  if (passwordUtf8ByteLength(password) > MAX_PASSWORD_UTF8_BYTES) {
    return `A senha deve ter no máximo ${MAX_PASSWORD_UTF8_BYTES} bytes (em UTF-8).`;
  }
  if (password !== passwordConfirmation) {
    return "A confirmação de senha não confere.";
  }
  return null;
}

/**
 * Unlike the login form, registration failures ARE shown as the backend reports them for 400/409:
 * Domain validation helps correct input. Restricted admission uses a single fixed 403 message,
 * independent of email existence, invitation state, or remaining capacity.
 */
function failureMessage(error: unknown) {
  if (!error) {
    return null;
  }
  if (!(error instanceof ApiError)) {
    return BACKEND_UNAVAILABLE_MESSAGE;
  }
  if (error.status === 429) {
    return RATE_LIMITED_MESSAGE;
  }
  if (error.status === 403) {
    return ADMISSION_DENIED_MESSAGE;
  }
  if (error.status === 400 || error.status === 409) {
    return error.message;
  }
  return BACKEND_UNAVAILABLE_MESSAGE;
}
