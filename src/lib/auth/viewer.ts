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
 *
 * The module stays free of runtime dependencies (the Prisma import is type-only, and
 * erased at compile time) so client components can import the type without pulling
 * server code into the browser bundle.
 */
export type Viewer = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly organizationId: string;
  readonly organizationName: string;
};

/**
 * The user fields a {@link Viewer} is built from.
 *
 * Structural rather than `Prisma.UserGetPayload<…>`: it documents the minimum a
 * caller must select, and a query that forgets `organization` fails to compile
 * instead of producing a viewer with an empty organisation name.
 */
export type ViewerSource = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly organizationId: string;
  readonly organization: { readonly name: string };
};

/**
 * Narrows a user record to the presentation shape.
 *
 * One conversion, in one place, so no route can accidentally hand a full `User` row
 * to a component — which is how password hashes and two-factor secrets end up
 * serialised into HTML as part of a server component's props.
 */
export function toViewer(user: ViewerSource): Viewer {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    organizationId: user.organizationId,
    organizationName: user.organization.name,
  };
}
