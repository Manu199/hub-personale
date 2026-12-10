import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The school register (SOGI) for tests, as observed in the owner's browser and in the login
 * page's script: GET of the register page opens a PHP session (`sessione` cookie); POST of
 * `creaCampi.php` with `login=1`, username, password and `rand` answers `{"login":true,"id":…}`
 * or `{"login":false,"resto":N,…}`; POST of the register page with `primoLogin=1` enters the
 * register (class cookie); POST of `/_admin/admin_ajax.php` with `op=agendaHomeAlunno` answers
 * the agenda (as text/html, with raw line breaks inside the strings) to a session that entered,
 * the login page otherwise.
 */

export const FAKE_SOGI = {
  loginUrl: 'http://sogi.test/registri/SCUOLA_s/index.php',
  username: 'studente-di-prova',
  password: 'password-di-prova',
  classId: '111',
  subjectIds: ['201', '202', '203'],
} as const;

const LOGIN_PATH = new URL(FAKE_SOGI.loginUrl).pathname;
const LOGIN_SCRIPT_PATH = new URL('creaCampi.php', FAKE_SOGI.loginUrl).pathname;
const AGENDA_PATH = '/_admin/admin_ajax.php';
const LOGIN_PAGE = '<!DOCTYPE html><html><body><form id="login"></form></body></html>';

/** The agenda the owner's register really answered (December 2026). */
export const REAL_AGENDA = fs.readFileSync(
  path.join(import.meta.dirname, 'fixtures', 'sogi', 'agenda-reale.txt'),
  'utf8',
);

export interface SogiAgendaRequest {
  form: Record<string, string>;
  cookies: Record<string, string>;
}

export class FakeSogi {
  offline = false;
  /** Status of every answer, when set (e.g. 500). */
  failWith: number | null = null;
  /** The password the register accepts (change it to simulate a password change). */
  password: string = FAKE_SOGI.password;
  /** Attempts left before the lock ("resto"). */
  attemptsLeft = 10;
  /** The agenda text answered to a logged-in session. */
  agenda = REAL_AGENDA;
  /** Answer the agenda with the login page even when logged in (broken class id…). */
  agendaRefused = false;
  readonly agendaRequests: SogiAgendaRequest[] = [];
  /** Login POSTs received. */
  logins = 0;
  pageLoads = 0;
  /** Session id → how far it got. */
  private readonly sessions = new Map<string, 'anonymous' | 'authenticated' | 'entered'>();

  /** Forgets every session, as the register does after a while. */
  expireSessions(): void {
    this.sessions.clear();
  }

  fetch = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (this.offline) throw new TypeError('fetch failed');
    if (this.failWith !== null) return new Response('Errore', { status: this.failWith });
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input : input.url,
    );
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    const cookies = Object.fromEntries(
      (headers.get('cookie') ?? '')
        .split(';')
        .map((part) => part.trim().split('='))
        .filter((pair) => pair.length === 2)
        .map(([name, value]) => [name ?? '', value ?? '']),
    );
    const session = cookies.sessione;
    const known = session !== undefined && this.sessions.has(session);

    if (url.pathname === LOGIN_PATH && method === 'GET') {
      this.pageLoads += 1;
      if (known) return html(LOGIN_PAGE);
      const id = randomBytes(8).toString('hex');
      this.sessions.set(id, 'anonymous');
      return html(LOGIN_PAGE, { 'Set-Cookie': `sessione=${id}; path=/; secure; HttpOnly` });
    }

    const form = new URLSearchParams(typeof init?.body === 'string' ? init.body : '');
    if (
      method === 'POST' &&
      headers.get('content-type')?.startsWith('application/x-www-form-urlencoded') !== true
    ) {
      return new Response('Bad request', { status: 400 });
    }

    const ajax = headers.get('x-requested-with') === 'XMLHttpRequest';
    // Like the real register: AJAX scripts answer an empty page to a plain request.
    if ((url.pathname === LOGIN_SCRIPT_PATH || url.pathname === AGENDA_PATH) && !ajax) {
      return html('');
    }

    if (url.pathname === LOGIN_SCRIPT_PATH && method === 'POST' && form.get('login') === '1') {
      this.logins += 1;
      if (!known || !/^0\.\d+$/.test(form.get('rand') ?? '')) return html(LOGIN_PAGE);
      const user = form.get('username') === FAKE_SOGI.username;
      if (user && form.get('password') === this.password && this.attemptsLeft > 0) {
        this.sessions.set(session, 'authenticated');
        this.attemptsLeft = 10;
        return json({ login: true, id: 4242 });
      }
      if (user) this.attemptsLeft = Math.max(0, this.attemptsLeft - 1);
      return json({ login: false, testo: '', resto: this.attemptsLeft, user, attivo: true });
    }

    if (url.pathname === LOGIN_PATH && method === 'POST') {
      if (form.get('primoLogin') !== '1' || !known || this.sessions.get(session) === 'anonymous') {
        return html(LOGIN_PAGE);
      }
      this.sessions.set(session, 'entered');
      return new Response(null, {
        status: 302,
        headers: {
          Location: 'index.php',
          'Set-Cookie': `cambiaClasseAlunno=${FAKE_SOGI.classId}; path=/; secure; HttpOnly`,
        },
      });
    }

    if (url.pathname === AGENDA_PATH && method === 'POST') {
      this.agendaRequests.push({ form: Object.fromEntries(form), cookies });
      if (!known || this.sessions.get(session) !== 'entered' || this.agendaRefused) {
        return html(LOGIN_PAGE);
      }
      if (form.get('op') !== 'agendaHomeAlunno') return html('');
      return html(this.agenda);
    }
    return new Response('Not found', { status: 404 });
  }) as typeof fetch;
}

const html = (body: string, headers: Record<string, string> = {}) =>
  new Response(body, { headers: { 'Content-Type': 'text/html; charset=UTF-8', ...headers } });

const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'text/html; charset=UTF-8', ...headers },
  });
