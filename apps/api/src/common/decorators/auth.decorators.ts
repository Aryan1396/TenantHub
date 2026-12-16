import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { PermissionCode, RequestTenantContext } from '@tenanthub/authorization';
import type { FeatureCode } from '@tenanthub/contracts';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const REQUIRED_PERMISSION_KEY = 'requiredPermission';
export const RequirePermission = (permission: PermissionCode) =>
  SetMetadata(REQUIRED_PERMISSION_KEY, permission);

export const REQUIRED_ENTITLEMENT_KEY = 'requiredEntitlement';
export const RequireEntitlement = (feature: FeatureCode) =>
  SetMetadata(REQUIRED_ENTITLEMENT_KEY, feature);

export interface AuthenticatedUser {
  readonly userId: string;
  readonly email: string;
  readonly authVersion: number;
  readonly sessionId: string;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const req = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    return req.user;
  },
);

export const TenantCtx = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestTenantContext => {
    const req = ctx.switchToHttp().getRequest<{ tenantContext: RequestTenantContext }>();
    return req.tenantContext;
  },
);
