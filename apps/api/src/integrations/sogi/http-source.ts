import { sha256Hex } from '../../lib/crypto';
import { fromRomeWallTime, isoInRome } from '../../lib/time';
import { parseLenientJson } from './parse';
import { SchoolLoginError, SchoolSourceError, type SchoolAgendaSource } from './source';

/**
 * The real register (SOGI) read with the owner's account, as the owner's browser does it:
 *
 * 1. GET the register page (SOGI_LOGIN_URL): the server opens a PHP session (cookie);
 * 2. POST `creaCampi.php` next to it with `login=1`, `username`, `password`, `rand` (what the
 *    page's login script sends): `{"login":true,"id":…}`, or `{"login":false,"resto":N,…}`
 *    with the attempts left;
 * 3. POST the register page with `primoLogin=1` (the page's `form_login`, submitted after a good
 *    login): enters the register and sets the class cookie;
 * 4. POST `/_admin/admin_ajax.php` with `op=agendaHomeAlunno`, the class, the subjects and the
 *    date range: the agenda as JSON (raw line breaks inside strings included).
 *
 * The AJAX calls (2 and 4) carry `X-Requested-With: XMLHttpRequest` like jQuery's: without it
 * the register answers an empty page. The session is kept between syncs. When the agenda answer is not an agenda (expired session:
 * a login page, a redirect, an error status) it logs in once more and asks once more; a refused
 * login is never repeated (SchoolLoginError). Credentials are never logged nor put in messages.
 */

export interface SogiHttpConfig {
  /** The register page, e.g. https://suite.sogiscuola.com/registri/<codice>/index.php */
  loginUrl: string;
  username: string;
  password: string;
  classId: string;
  /** The subject ids the agenda asks for, as the register sends them. */
  subjectIds: string[];
}

const TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 3;
/** Larger answers are refused: a real agenda is a few kilobytes. */
const MAX_ANSWER_BYTES = 5 * 1024 * 1024;
const USER_AGENT = 'QG/1.0 (calendario personale)';
export const SOGI_AGENDA_PATH = '/_admin/admin_ajax.php';
/** The login script's address, relative to the register page. */
export const SOGI_LOGIN_SCRIPT = 'creaCampi.php';

/** The session cookies, by name: the register lives on one host. */
class CookieJar {
  private readonly cookies = new Map<string, string>();

  store(response: Response): void {
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(';', 1)[0] ?? '';
      const at = pair.indexOf('=');
      if (at <= 0) continue;
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      const expired = /;\s*max-age=0/i.test(line) || value === '' || value === 'deleted';
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  header(): string | null {
    if (this.cookies.size === 0) return null;
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  clear(): void {
    this.cookies.clear();
  }
}

/** "2026-11-30" → "2026-11-30T00:00:00+01:00" (midnight in Italy, as the register asks it). */
export function sogiRangeBound(date: string): string {
  return isoInRome(fromRomeWallTime(date, 0, 0));
}

/** The session looks expired (or was never opened): log in and ask again. */
class SessionExpired extends Error {}

export class HttpAgendaSource implements SchoolAgendaSource {
  readonly kind = 'http' as const;
  readonly credentialsId: string;
  private readonly jar = new CookieJar();
  private readonly origin: string;
  private readonly agendaUrl: string;
  private readonly loginScriptUrl: string;
  private loggedIn = false;

  constructor(
    private readonly config: SogiHttpConfig,
    private readonly fetchFn: typeof fetch,
  ) {
    const url = new URL(config.loginUrl);
    this.origin = url.origin;
    this.agendaUrl = new URL(SOGI_AGENDA_PATH, url).href;
    this.loginScriptUrl = new URL(SOGI_LOGIN_SCRIPT, url).href;
    this.credentialsId = sha256Hex(`${config.loginUrl}\n${config.username}\n${config.password}`);
  }

  async fetchRange(from: string, to: string): Promise<unknown> {
    if (this.loggedIn) {
      try {
        return await this.agenda(from, to);
      } catch (error) {
        if (!(error instanceof SessionExpired)) throw error;
      }
    }
    await this.login();
    try {
      return await this.agenda(from, to);
    } catch (error) {
      if (!(error instanceof SessionExpired)) throw error;
      this.loggedIn = false;
      throw new SchoolSourceError(
        'Il registro ha accettato l’accesso ma non restituisce l’agenda: controlla SOGI_CLASS_ID e SOGI_SUBJECT_IDS.',
      );
    }
  }

  /** One request to the register, following redirects by hand so every cookie is kept. */
  private async send(
    url: string,
    init: { method: 'GET' | 'POST'; body?: URLSearchParams; ajax?: boolean },
  ): Promise<Response> {
    let target = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const headers: Record<string, string> = {
        Accept: init.method === 'GET' ? 'text/html,*/*' : '*/*',
        'User-Agent': USER_AGENT,
        Referer: this.config.loginUrl,
      };
      // jQuery's $.post sends it, and the register answers nothing to an AJAX call without it.
      if (init.ajax && hop === 0) headers['X-Requested-With'] = 'XMLHttpRequest';
      const cookie = this.jar.header();
      if (cookie) headers.Cookie = cookie;
      if (init.body && hop === 0) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        headers.Origin = this.origin;
      }
      let response: Response;
      try {
        const first = hop === 0;
        response = await this.fetchFn(target, {
          method: first ? init.method : 'GET',
          headers,
          ...(first && init.body ? { body: init.body.toString() } : {}),
          redirect: 'manual',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw new SchoolSourceError('Il registro scolastico non risponde.');
      }
      this.jar.store(response);
      const location = response.headers.get('location');
      if (response.status < 300 || response.status >= 400 || !location) return response;
      const next = new URL(location, target);
      if (next.origin !== this.origin) {
        throw new SchoolSourceError('Il registro rimanda a un altro sito: accesso interrotto.');
      }
      target = next.href;
      // A POST answered with a redirect is the login page sending us away: the caller decides.
      if (init.method === 'POST') return response;
    }
    throw new SchoolSourceError('Il registro rimanda da una pagina all’altra senza fermarsi.');
  }

  private static async text(response: Response): Promise<string> {
    const text = await response.text();
    if (text.length > MAX_ANSWER_BYTES) {
      throw new SchoolSourceError('La risposta del registro è troppo grande.');
    }
    return text;
  }

  private async login(): Promise<void> {
    this.loggedIn = false;
    this.jar.clear();
    const page = await this.send(this.config.loginUrl, { method: 'GET' });
    if (!page.ok) {
      throw new SchoolSourceError(
        `La pagina di accesso del registro non risponde (errore ${String(page.status)}).`,
      );
    }
    await page.body?.cancel();

    const answer = await this.send(this.loginScriptUrl, {
      method: 'POST',
      ajax: true,
      body: new URLSearchParams({
        login: '1',
        username: this.config.username,
        password: this.config.password,
        rand: String(Math.random()),
      }),
    });
    if (!answer.ok) {
      throw new SchoolSourceError(
        `L’accesso al registro non risponde (errore ${String(answer.status)}).`,
      );
    }
    let body: unknown;
    try {
      body = parseLenientJson(await HttpAgendaSource.text(answer));
    } catch (error) {
      if (error instanceof SchoolSourceError) throw error;
      throw new SchoolSourceError('L’accesso al registro ha risposto in un formato inatteso.');
    }
    if (typeof body !== 'object' || body === null || !('login' in body)) {
      throw new SchoolSourceError('L’accesso al registro ha risposto in un formato inatteso.');
    }
    if (body.login === true) {
      await this.enter();
      this.loggedIn = true;
      return;
    }
    const record = body as Record<string, unknown>;
    const field = (name: string): unknown => record[name];
    const left = field('resto');
    const attemptsLeft =
      typeof left === 'number' && Number.isInteger(left)
        ? left
        : typeof left === 'string' && /^\d+$/.test(left)
          ? Number(left)
          : null;
    const text = field('testo');
    const reason =
      field('user') === false
        ? 'Il registro non riconosce il nome utente (SOGI_USERNAME).'
        : field('attivo') === false
          ? 'L’account del registro risulta disattivato.'
          : typeof text === 'string' && text.trim() !== ''
            ? `Il registro ha rifiutato l’accesso: ${text.trim().slice(0, 200)}`
            : 'Il registro ha rifiutato la password (SOGI_PASSWORD).';
    const attempts = attemptsLeft === null ? '' : ` Tentativi rimasti: ${String(attemptsLeft)}.`;
    throw new SchoolLoginError(
      `${reason}${attempts} La sincronizzazione automatica è sospesa: correggi il .env e premi «Sincronizza adesso».`,
      attemptsLeft,
    );
  }

  /** What the page does after a good login: submits `form_login` to enter the register. */
  private async enter(): Promise<void> {
    const response = await this.send(this.config.loginUrl, {
      method: 'POST',
      body: new URLSearchParams({ primoLogin: '1' }),
    });
    await response.body?.cancel();
    if (response.status >= 400) {
      throw new SchoolSourceError(
        `L’ingresso nel registro dopo l’accesso non riesce (errore ${String(response.status)}).`,
      );
    }
  }

  private async agenda(from: string, to: string): Promise<unknown> {
    const response = await this.send(this.agendaUrl, {
      method: 'POST',
      ajax: true,
      body: new URLSearchParams({
        op: 'agendaHomeAlunno',
        id_classe: this.config.classId,
        idMaterieAlunno: this.config.subjectIds.join(','),
        start: sogiRangeBound(from),
        end: sogiRangeBound(to),
      }),
    });
    if (response.status >= 300 && response.status < 400) throw new SessionExpired();
    if (response.status === 401 || response.status === 403) throw new SessionExpired();
    if (!response.ok) {
      throw new SchoolSourceError(
        `L’agenda del registro non risponde (errore ${String(response.status)}).`,
      );
    }
    const text = await HttpAgendaSource.text(response);
    let body: unknown;
    try {
      body = parseLenientJson(text);
    } catch {
      // An HTML page instead of JSON: the login page of an expired session.
      throw new SessionExpired();
    }
    if (!Array.isArray(body)) throw new SessionExpired();
    return body;
  }
}
