import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { jwtVerify } from 'jose';
import { ErrorCodes } from '@tenanthub/contracts';
import {
  type AuthenticatedUser,
  IS_PUBLIC_KEY,
} from '../decorators/auth.decorators.js';
import { DomainException } from '../exceptions/domain.exception.js';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();

    const token = this.extractToken(req);
    if (!token) {
      throw new DomainException(
        ErrorCodes.UNAUTHORIZED,
        'Authentication required',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET is not configured');
    }

    try {
      const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
        algorithms: ['HS256'],
      });

      if (
        typeof payload.sub !== 'string' ||
        typeof payload.email !== 'string' ||
        typeof payload.sid !== 'string' ||
        typeof payload.av !== 'number'
      ) {
        throw new DomainException(
          ErrorCodes.UNAUTHORIZED,
          'Invalid access token claims',
          HttpStatus.UNAUTHORIZED,
        );
      }

      req.user = {
        userId: payload.sub,
        email: payload.email,
        sessionId: payload.sid,
        authVersion: payload.av,
      };
      return true;
    } catch (err) {
      if (err instanceof DomainException) throw err;
      throw new DomainException(
        ErrorCodes.TOKEN_EXPIRED,
        'Invalid or expired access token',
        HttpStatus.UNAUTHORIZED,
      );
    }
  }

  private extractToken(req: Request): string | null {
    const authHeader = req.header('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    const cookieToken = (req.cookies as Record<string, string | undefined> | undefined)
      ?.th_access;
    return cookieToken ?? null;
  }
}
