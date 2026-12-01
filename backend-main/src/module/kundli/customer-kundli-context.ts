import { ForbiddenException } from '@nestjs/common';
import type { JWTPayload } from 'jose';

/** The bearer is already verified by SupabaseAuthGuard. Legacy verified
 * Flutter tokens without a portal claim use this personal endpoint normally.
 * An explicit professional/Admin context cannot silently become Customer. */
export function requirePersonalKundliContext(user: JWTPayload) {
  if (user.asp_context !== undefined && user.asp_context !== 'customer') {
    throw new ForbiddenException({
      code: 'CUSTOMER_CONTEXT_REQUIRED',
      message: 'Open your Customer portal to access your personal Kundli.',
    });
  }
}
