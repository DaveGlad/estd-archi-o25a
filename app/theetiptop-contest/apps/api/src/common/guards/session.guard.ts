import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fromNodeHeaders } from 'better-auth/node';
import type { Role } from '@theetiptop-contest/shared';

import { AUTH_INSTANCE, type AuthInstance } from '../../modules/auth/auth.config.js';
import type { AuthenticatedRequest } from '../auth-context.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { API_KEY_CONSUMER_KEY } from '../decorators/api-key.decorator.js';
import { UnauthorizedException } from '../exceptions/domain.exception.js';

/**
 * Resolves the Better Auth session and attaches the caller to the request.
 *
 * Registered globally in `AppModule`: authentication is the default, and every public
 * route carries an explicit `@Public()`. Endpoints reserved for the tills carry
 * `@ApiKeyConsumerOnly()` and are handled by `ApiKeyGuard` instead, this guard steps
 * aside for them rather than demanding a session a till will never have.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTH_INSTANCE) private readonly auth: AuthInstance
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handlers = [context.getHandler(), context.getClass()];

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, handlers)) return true;
    if (this.reflector.getAllAndOverride<boolean>(API_KEY_CONSUMER_KEY, handlers)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    // Better Auth reads the session cookie off a Fetch `Headers`; `fromNodeHeaders`
    // bridges Express's plain object to it.
    const session = await this.auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });

    if (!session?.user) throw new UnauthorizedException();

    const user = session.user as typeof session.user & {
      role?: string | null;
      storeId?: string | null;
      disabledAt?: Date | string | null;
    };

    /**
     * Un compte désactivé n'entre pas, même avec un mot de passe valide.
     *
     * WHY THE CHECK IS HERE AND NOT ONLY AT SIGN-IN.
     *
     * Disabling an employee deletes their sessions, which ends the access they have right
     * now. It does not stop them signing in again: Better Auth checks the password, and
     * knows nothing about this column. Without this guard, a banned employee is one sign-in
     * away from being back.
     *
     * Putting it on every authenticated request rather than on the sign-in route alone also
     * covers the window the other way round: a session opened a second before the
     * disabling, on a replica that had not caught up, stops working on its next call
     * instead of lasting a week.
     *
     * 401 and not 403: the session is no longer valid, so the correct answer is to sign in
     * again -- which will fail too, with a message the sign-in page can explain. A 403
     * would say "you are someone, but not allowed", and that is a different situation.
     */
    if (user.disabledAt) throw new UnauthorizedException();

    request.authUser = {
      id: user.id,
      email: user.email,
      // The column is a Prisma enum, so the value is always one of the three; the cast
      // narrows the `string` the additional-field mechanism hands back.
      role: (user.role ?? 'CUSTOMER') as Role,
      storeId: user.storeId ?? null,
    };

    return true;
  }
}
