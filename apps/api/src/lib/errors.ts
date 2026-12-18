import type { ErrorCode } from '@qg/shared';

/**
 * An error that is safe to show to the user: `message` is an Italian sentence and ends up
 * verbatim in the API response. Anything that is not an AppError becomes a generic 500.
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: ErrorCode,
    message: string,
    /** For RATE_LIMITED: seconds until the client may retry. */
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/** Default Italian message for each code, used when a more specific one is not provided. */
export const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  BAD_REQUEST: 'La richiesta non è valida.',
  VALIDATION_FAILED: 'Alcuni dati inviati non sono validi.',
  UNAUTHORIZED: 'Devi accedere per continuare.',
  INVALID_CREDENTIALS: 'Credenziali non corrette.',
  LOGIN_CHALLENGE_EXPIRED: 'La verifica è scaduta. Inserisci di nuovo la password.',
  FORBIDDEN: 'Non hai i permessi per questa operazione.',
  CSRF_REJECTED: 'Richiesta rifiutata per motivi di sicurezza. Ricarica la pagina e riprova.',
  NOT_FOUND: 'Risorsa non trovata.',
  VAULT_LOCKED: 'Le voci private sono bloccate: sbloccale con la passphrase.',
  CONFLICT: 'La risorsa è stata modificata nel frattempo. Ricarica e riprova.',
  PAYLOAD_TOO_LARGE: 'I dati inviati sono troppo grandi.',
  RATE_LIMITED: 'Troppe richieste. Attendi qualche istante e riprova.',
  INTERNAL_ERROR: 'Si è verificato un errore interno. Riprova tra poco.',
  SERVICE_UNAVAILABLE: 'Il servizio non è al momento disponibile.',
  NEXTCLOUD_OFFLINE: 'Nextcloud non è raggiungibile. Il resto del sito funziona: riprova tra poco.',
  NEXTCLOUD_NOT_CONFIGURED:
    'Il Drive non è configurato: imposta NEXTCLOUD_URL, NEXTCLOUD_USER e NEXTCLOUD_APP_PASSWORD nel file .env.',
  INSUFFICIENT_STORAGE: 'Spazio esaurito su Nextcloud.',
  MUSIC_OFFLINE: 'Navidrome non è raggiungibile. Il resto del sito funziona: riprova tra poco.',
  MUSIC_NOT_CONFIGURED:
    'La musica non è configurata: imposta NAVIDROME_URL, NAVIDROME_USER e NAVIDROME_PASSWORD nel file .env.',
  WORK_OFFLINE:
    'Il foglio «Work hours» non risponde. Il resto del sito funziona: riprova tra poco.',
  WORK_NOT_CONFIGURED:
    'Il foglio delle ore non è collegato: mancano le impostazioni WORK_HOURS_* nel .env.',
  SCHOOL_OFFLINE: 'Il registro scolastico non risponde: restano visibili gli eventi già importati.',
  SCHOOL_LOGIN_FAILED:
    'Il registro scolastico ha rifiutato l’accesso: la sincronizzazione automatica è sospesa.',
  SCHOOL_NOT_CONFIGURED: 'Il registro scolastico non è collegato: manca SOGI_SOURCE nel .env.',
  WALLET_OFFLINE: 'Wallet non risponde. Il resto del sito funziona: riprova tra poco.',
  WALLET_NOT_CONFIGURED: 'Wallet non è collegato: manca WALLET_API_TOKEN nel .env.',
};

/** Maps an HTTP status coming from Fastify or a plugin to our error codes. */
export function codeForStatus(statusCode: number): ErrorCode {
  switch (statusCode) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 413:
      return 'PAYLOAD_TOO_LARGE';
    case 429:
      return 'RATE_LIMITED';
    case 503:
      return 'SERVICE_UNAVAILABLE';
    default:
      return statusCode >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST';
  }
}
