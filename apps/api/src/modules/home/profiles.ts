import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  HOME_PROFILES_MAX,
  homeWidgetSchema,
  normalizeHomeWidgets,
  PRIVATE_WIDGET_IDS,
  type HomeProfile,
  type HomeProfilePatch,
  type HomeWidget,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { randomToken, sha256Hex } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { getSetting, setSetting } from '../settings/repo';

const KEY = 'home.profiles';
const storedSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    widgets: z.array(homeWidgetSchema),
    /** SHA-256 of the screen link's secret; null without a link. */
    linkHash: z.string().nullable(),
  }),
);
type StoredProfile = z.infer<typeof storedSchema>[number];

/**
 * Other layouts of the Home, next to the main one (`home.widgets`): each device picks the one it
 * shows, and a profile can have a secret read-only link for a screen without a login. The link's
 * secret is shown once; only its hash is stored.
 */
export class HomeProfileService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly now: () => number,
  ) {}

  private stored(): StoredProfile[] {
    return getSetting(this.database.db, KEY, storedSchema, []);
  }

  private save(profiles: StoredProfile[]): HomeProfile[] {
    setSetting(this.database.db, KEY, profiles, new Date(this.now()));
    return this.list();
  }

  private change(id: string, update: (profile: StoredProfile) => StoredProfile): HomeProfile[] {
    const profiles = this.stored();
    if (!profiles.some((profile) => profile.id === id)) {
      throw new AppError(404, 'NOT_FOUND', 'Profilo non trovato.');
    }
    return this.save(profiles.map((profile) => (profile.id === id ? update(profile) : profile)));
  }

  list(): HomeProfile[] {
    return this.stored().map(({ id, name, widgets, linkHash }) => ({
      id,
      name,
      widgets: normalizeHomeWidgets(widgets),
      hasLink: linkHash !== null,
    }));
  }

  /** Starts as a copy of the main layout. */
  create(name: string, widgets: HomeWidget[]): HomeProfile[] {
    const profiles = this.stored();
    if (profiles.length >= HOME_PROFILES_MAX) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        `Puoi avere al massimo ${String(HOME_PROFILES_MAX)} profili.`,
      );
    }
    return this.save([...profiles, { id: randomUUID(), name, widgets, linkHash: null }]);
  }

  update(id: string, patch: HomeProfilePatch): HomeProfile[] {
    return this.change(id, (profile) => ({
      ...profile,
      name: patch.name ?? profile.name,
      widgets: patch.widgets ? normalizeHomeWidgets(patch.widgets) : profile.widgets,
    }));
  }

  remove(id: string): HomeProfile[] {
    return this.save(this.stored().filter((profile) => profile.id !== id));
  }

  /** A new secret: the previous link, if any, stops working. */
  createLink(id: string): { profiles: HomeProfile[]; secret: string } {
    const secret = randomToken(32);
    const profiles = this.change(id, (profile) => ({
      ...profile,
      linkHash: sha256Hex(secret),
      widgets:
        profile.linkHash === null
          ? normalizeHomeWidgets(profile.widgets).map((widget) =>
              PRIVATE_WIDGET_IDS.includes(widget.id) ? { ...widget, visible: false } : widget,
            )
          : profile.widgets,
    }));
    return { profiles, secret };
  }

  revokeLink(id: string): HomeProfile[] {
    return this.change(id, (profile) => ({ ...profile, linkHash: null }));
  }

  /** The profile a link opens, or null. */
  byLink(secret: string): HomeProfile | null {
    const hash = sha256Hex(secret);
    const id = this.stored().find((profile) => profile.linkHash === hash)?.id;
    return this.list().find((profile) => profile.id === id) ?? null;
  }
}
