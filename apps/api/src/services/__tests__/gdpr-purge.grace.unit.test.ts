jest.mock('@blobinfini/database', () => ({ clientPrisma: {} }));

import { ACCOUNT_DELETION_GRACE_DAYS, accountAnonymizationThreshold } from '../gdpr-purge.service';

const DAY = 24 * 60 * 60 * 1000;

describe('suppression de compte : anonymisation après le délai de réflexion', () => {
  const now = new Date('2027-01-31T12:00:00Z');

  it('le délai est celui annoncé à la demande de suppression (30 jours)', () => {
    expect(ACCOUNT_DELETION_GRACE_DAYS).toBe(30);
  });

  it("un compte supprimé il y a 10 jours n'est pas encore anonymisable", () => {
    const deletedAt = new Date(now.getTime() - 10 * DAY);
    expect(deletedAt < accountAnonymizationThreshold(now)).toBe(false);
  });

  it('un compte supprimé il y a 31 jours est anonymisable', () => {
    const deletedAt = new Date(now.getTime() - 31 * DAY);
    expect(deletedAt < accountAnonymizationThreshold(now)).toBe(true);
  });
});
