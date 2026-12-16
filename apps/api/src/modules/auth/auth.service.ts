import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { SignJWT } from 'jose';
import { ErrorCodes } from '@tenanthub/contracts';
import { DomainException } from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { RedisService } from '../../infrastructure/redis.service.js';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  private async signAccessToken(payload: {
    userId: string;
    email: string;
    sessionId: string;
    authVersion: number;
  }): Promise<string> {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) throw new Error('JWT_ACCESS_SECRET is not configured');
    const ttl = Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900);

    return new SignJWT({
      email: payload.email,
      sid: payload.sessionId,
      av: payload.authVersion,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(payload.userId)
      .setIssuedAt()
      .setExpirationTime(`${ttl}s`)
      .sign(new TextEncoder().encode(secret));
  }

  async register(input: {
    email: string;
    name: string;
    password: string;
  }): Promise<{ userId: string; email: string; verificationToken?: string }> {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await hash(input.password);
    const rawVerifyToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawVerifyToken);

    const user = await this.prisma.withGlobal(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email } });
      if (existing) {
        throw new DomainException(
          ErrorCodes.CONFLICT,
          'An account with this email already exists',
          HttpStatus.CONFLICT,
        );
      }

      const created = await tx.user.create({
        data: {
          email,
          name: input.name.trim(),
          passwordHash,
          emailVerified: false,
        },
      });

      await tx.verificationToken.create({
        data: {
          userId: created.id,
          tokenHash,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      return created;
    });

    return {
      userId: user.id,
      email: user.email,
      // Returned in dev/test only so local workflows can verify without scraping Mailpit
      ...(process.env.NODE_ENV !== 'production' ? { verificationToken: rawVerifyToken } : {}),
    };
  }

  async verifyEmail(rawToken: string): Promise<{ verified: boolean }> {
    const tokenHash = this.hashToken(rawToken);
    return this.prisma.withGlobal(async (tx) => {
      const record = await tx.verificationToken.findUnique({ where: { tokenHash } });
      if (!record || record.usedAt || record.expiresAt < new Date()) {
        throw new DomainException(
          ErrorCodes.VALIDATION_ERROR,
          'Invalid or expired verification token',
          HttpStatus.BAD_REQUEST,
        );
      }

      await tx.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });

      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerified: true },
      });

      return { verified: true };
    });
  }

  async login(input: {
    email: string;
    password: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{
    user: { id: string; email: string; name: string; emailVerified: boolean };
    tokens: TokenPair;
  }> {
    const email = input.email.trim().toLowerCase();
    const rate = await this.redis.checkRateLimit(`rl:login:${email}`, 10, 60);
    if (!rate.allowed) {
      throw new DomainException(
        ErrorCodes.RATE_LIMITED,
        'Too many login attempts. Please try again shortly.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.withGlobal((tx) =>
      tx.user.findUnique({ where: { email } }),
    );

    if (!user || !(await verify(user.passwordHash, input.password))) {
      throw new DomainException(
        ErrorCodes.UNAUTHORIZED,
        'Invalid email or password',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const rawRefresh = randomBytes(48).toString('hex');
    const refreshHash = this.hashToken(rawRefresh);
    const refreshTtl = Number(process.env.JWT_REFRESH_TTL_SECONDS ?? 604800);
    const familyId = randomUUID();

    const session = await this.prisma.withGlobal((tx) =>
      tx.authSession.create({
        data: {
          userId: user.id,
          refreshTokenHash: refreshHash,
          familyId,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
          expiresAt: new Date(Date.now() + refreshTtl * 1000),
        },
      }),
    );

    const accessToken = await this.signAccessToken({
      userId: user.id,
      email: user.email,
      sessionId: session.id,
      authVersion: user.authVersion,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        emailVerified: user.emailVerified,
      },
      tokens: {
        accessToken,
        refreshToken: rawRefresh,
        expiresInSeconds: Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900),
      },
    };
  }

  async refresh(input: {
    refreshToken: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<TokenPair> {
    const tokenHash = this.hashToken(input.refreshToken);

    return this.prisma.withGlobal(async (tx) => {
      const existing = await tx.authSession.findUnique({
        where: { refreshTokenHash: tokenHash },
        include: { user: true },
      });

      if (!existing) {
        throw new DomainException(
          ErrorCodes.UNAUTHORIZED,
          'Invalid refresh token',
          HttpStatus.UNAUTHORIZED,
        );
      }

      // Reuse detection: if a previously rotated/revoked token is replayed, revoke entire family!
      if (existing.revokedAt) {
        await tx.authSession.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        throw new DomainException(
          ErrorCodes.SESSION_REVOKED,
          'Refresh token reuse detected; session family revoked',
          HttpStatus.UNAUTHORIZED,
        );
      }

      if (existing.expiresAt < new Date()) {
        throw new DomainException(
          ErrorCodes.TOKEN_EXPIRED,
          'Refresh token expired',
          HttpStatus.UNAUTHORIZED,
        );
      }

      // Rotate token atomically
      const newRawRefresh = randomBytes(48).toString('hex');
      const newHash = this.hashToken(newRawRefresh);
      const refreshTtl = Number(process.env.JWT_REFRESH_TTL_SECONDS ?? 604800);

      await tx.authSession.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });

      const nextSession = await tx.authSession.create({
        data: {
          userId: existing.userId,
          refreshTokenHash: newHash,
          familyId: existing.familyId,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
          expiresAt: new Date(Date.now() + refreshTtl * 1000),
        },
      });

      const accessToken = await this.signAccessToken({
        userId: existing.user.id,
        email: existing.user.email,
        sessionId: nextSession.id,
        authVersion: existing.user.authVersion,
      });

      return {
        accessToken,
        refreshToken: newRawRefresh,
        expiresInSeconds: Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900),
      };
    });
  }

  async logout(sessionId: string, userId: string): Promise<void> {
    await this.prisma.withGlobal((tx) =>
      tx.authSession.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    );
  }

  async listSessions(userId: string) {
    return this.prisma.withGlobal((tx) =>
      tx.authSession.findMany({
        where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
        select: {
          id: true,
          userAgent: true,
          ipAddress: true,
          createdAt: true,
          expiresAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    );
  }

  async revokeSession(userId: string, targetSessionId: string): Promise<void> {
    await this.prisma.withGlobal((tx) =>
      tx.authSession.updateMany({
        where: { id: targetSessionId, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    );
  }

  async getMe(userId: string) {
    return this.prisma.withGlobal(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          name: true,
          avatarUrl: true,
          emailVerified: true,
          createdAt: true,
          platformRoles: { select: { role: true } },
        },
      });
      if (!user) {
        throw new DomainException(ErrorCodes.NOT_FOUND, 'User not found', HttpStatus.NOT_FOUND);
      }
      return {
        ...user,
        platformRoles: user.platformRoles.map((r) => r.role),
      };
    });
  }

  async getMyTenants(userId: string) {
    return this.prisma.withAuthUser(userId, async (tx) => {
      const memberships = await tx.tenantMembership.findMany({
        where: { userId, state: 'ACTIVE' },
        select: {
          id: true,
          tenantId: true,
          state: true,
          joinedAt: true,
        },
      });

      if (memberships.length === 0) return [];

      const tenants = await tx.tenant.findMany({
        where: {
          id: { in: memberships.map((m) => m.tenantId) },
          lifecycle: { not: 'DELETED' },
        },
        select: {
          id: true,
          slug: true,
          name: true,
          lifecycle: true,
          logoUrl: true,
          onboardingComplete: true,
        },
      });

      const tenantMap = new Map(tenants.map((t) => [t.id, t]));
      return memberships
        .map((m) => {
          const tenant = tenantMap.get(m.tenantId);
          if (!tenant) return null;
          return {
            membershipId: m.id,
            tenant,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
    });
  }
}
