import type { UserRole } from '@prisma/client';

/**
 * The signed-in person, as the interface needs them.
 *
 * A deliberately small, presentation-shaped type rather than the `User` row: the
 * shell needs a name, a role and an organisation, and nothing that renders should
 * be able to reach a password hash or a two-factor secret because it happened to
 * receive a database record.
 *
 * Day 2 populates this from the session. Everything that consumes it — navigation,
 * the user menu, permission checks — is written against this type now, so
 * introducing real sessions changes one function and no components.
 */
export type Viewer = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly organizationId: string;
  readonly organizationName: string;
};
