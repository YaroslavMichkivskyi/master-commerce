import { currentUser } from '@master-commerce/service-core';

// Who changed what (ADR 0022 §4, as amended by ADR 0026; TASK-7 spec FR-023): the admin
// the gateway verified and passed on, read from the request context.

/** The id of the user acting, or null when none is (a seed, the data generator). */
export const actorId = (): string | null => currentUser()?.id ?? null;

/** The author columns of a new row. */
export const authored = () => {
  const by = actorId();
  return { createdBy: by, updatedBy: by };
};
