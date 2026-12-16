import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import {
  type AuthenticatedUser,
  CurrentUser,
  Public,
} from '../../common/decorators/auth.decorators.js';
import { AuthService } from './auth.service.js';

class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsString()
  @MinLength(8)
  password!: string;
}

class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  password!: string;
}

class VerifyEmailDto {
  @IsString()
  token!: string;
}

class RefreshDto {
  @IsString()
  refreshToken?: string;
}

@ApiTags('auth')
@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('auth/register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Post('auth/verify')
  @HttpCode(200)
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto.token);
  }

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login({
      email: dto.email,
      password: dto.password,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });

    this.setAuthCookies(res, result.tokens.accessToken, result.tokens.refreshToken);
    return result;
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(200)
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookieRefresh = (req.cookies as Record<string, string | undefined> | undefined)
      ?.th_refresh;
    const refreshToken = dto.refreshToken ?? cookieRefresh ?? '';
    const tokens = await this.authService.refresh({
      refreshToken,
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });
    this.setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    return tokens;
  }

  @ApiBearerAuth()
  @Post('auth/logout')
  @HttpCode(204)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(user.sessionId, user.userId);
    res.clearCookie('th_access');
    res.clearCookie('th_refresh');
  }

  @ApiBearerAuth()
  @Get('auth/sessions')
  listSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.listSessions(user.userId);
  }

  @ApiBearerAuth()
  @Delete('auth/sessions/:sessionId')
  @HttpCode(204)
  revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ) {
    return this.authService.revokeSession(user.userId, sessionId);
  }

  @ApiBearerAuth()
  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.userId);
  }

  @ApiBearerAuth()
  @Get('me/tenants')
  getMyTenants(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMyTenants(user.userId);
  }

  private setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
    const secure = process.env.COOKIE_SECURE === 'true';
    res.cookie('th_access', accessToken, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      maxAge: Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900) * 1000,
    });
    res.cookie('th_refresh', refreshToken, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/api/v1/auth/refresh',
      maxAge: Number(process.env.JWT_REFRESH_TTL_SECONDS ?? 604800) * 1000,
    });
  }
}
