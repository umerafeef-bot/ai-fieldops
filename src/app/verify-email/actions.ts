'use server';

import { consumeVerificationToken } from '@/lib/auth/verification-tokens';
import { prisma } from '@/lib/db';

export async function verifyEmail(token: string): Promise<{ verified: boolean; error?: string }> {
  const result = await consumeVerificationToken(token, 'EMAIL_VERIFICATION');

  if (result.status !== 'ok') {
    return { verified: false, error: 'This link is not valid or has expired.' };
  }

  const user = await prisma.user.findUnique({
    where: { id: result.userId },
    select: { emailVerifiedAt: true },
  });

  if (!user || user.emailVerifiedAt !== null) {
    return { verified: false, error: 'This email is already verified.' };
  }

  await prisma.user.update({
    where: { id: result.userId },
    data: { emailVerifiedAt: new Date() },
  });

  return { verified: true };
}
