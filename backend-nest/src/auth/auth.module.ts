import { ConfigModule } from '@nestjs/config';
import { HttpModule } from '@nestjs/axios';
import { requireSecret } from './security.js';
import { Module, type OnModuleInit } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { RegistrationController } from './registration.controller.js';
import { JwtStrategy } from './jwt.strategy.js';
import { KeycloakService } from './keycloak.service.js';
import { ClerkService } from './clerk.service.js';
import { requireWayToSignIn } from './password-sign-in.js';
import { RefreshTokenStore } from './refresh-token.store.js';

@Module({
  imports: [
    HttpModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: () => {
        const secret = requireSecret('JWT_SECRET');
        const refreshSecret = requireSecret('JWT_REFRESH_SECRET');
        if (secret === refreshSecret)
          throw new Error('Access and refresh secrets must differ');
        return {
          secret,
          signOptions: {
            expiresIn: '1h' as const,
            algorithm: 'HS256' as const,
          },
        };
      },
    }),
  ],
  controllers: [AuthController, RegistrationController],
  providers: [AuthService, JwtStrategy, KeycloakService, ClerkService, RefreshTokenStore],
  exports: [
    AuthService,
    JwtStrategy,
    KeycloakService,
    ClerkService,
    RefreshTokenStore,
    PassportModule,
    JwtModule,
  ],
})
export class AuthModule implements OnModuleInit {
  onModuleInit() {
    requireWayToSignIn(process.env);
  }
}
