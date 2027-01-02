import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { KeycloakDto } from './dto/keycloak.dto.js';
import { ClerkDto } from './dto/clerk.dto.js';
import { LogoutDto } from './dto/logout.dto.js';
import { NeedsPasswords } from './password-sign-in.js';
import { Public } from '../common/decorators/public.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { LimitRequests } from '../rate-limit/limit-requests.js';
import { PASSWORD_PER_ACCOUNT, SIGN_IN_PER_ADDRESS, SIGN_UP_PER_ADDRESS } from '../rate-limit/rate-limits.js';

/** The token of these routes cannot be guessed, so only the address counts. */
const LimitSignIn = () => LimitRequests({ perAddress: SIGN_IN_PER_ADDRESS });

const LimitPasswordTries = (perAddress = SIGN_IN_PER_ADDRESS) =>
  LimitRequests({
    perAddress,
    perAccount: { ...PASSWORD_PER_ACCOUNT, of: ({ body, user }) => user?.id ?? body?.email },
  });

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Public()
  @LimitPasswordTries(SIGN_UP_PER_ADDRESS)
  @NeedsPasswords()
  @Post('register')
  @ApiOperation({ summary: 'Register a new user account' })
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @LimitPasswordTries()
  @NeedsPasswords()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in and obtain JWT access/refresh token pair' })
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @LimitSignIn()
  @NeedsPasswords()
  @Post('keycloak')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'SSO login and token exchange via Keycloak' })
  async keycloakLogin(@Body() dto: KeycloakDto) {
    return this.authService.keycloakLogin(dto);
  }

  @Public()
  @LimitSignIn()
  @Post('clerk')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'SSO login and token exchange via Clerk' })
  async clerkLogin(@Body() dto: ClerkDto) {
    return this.authService.clerkLogin(dto);
  }

  @Public()
  @LimitSignIn()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh an expired access token' })
  async refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto);
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Log out current session' })
  async logout(@CurrentUser() user: any, @Body() dto: LogoutDto) {
    return this.authService.logout(user, dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Retrieve current authenticated user profile' })
  async me(@CurrentUser('id') userId: number) {
    return this.authService.serializeUser(userId);
  }

  @Post('change-password')
  @LimitPasswordTries() // after the sign-in check below, which tells whose password it is
  @UseGuards(JwtAuthGuard)
  @NeedsPasswords()
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change user password' })
  async changePassword(
    @CurrentUser('id') userId: number,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(userId, dto);
  }
}
