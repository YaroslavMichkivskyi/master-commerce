import { Module } from '@nestjs/common';
import { SignInLimiter } from '../auth/sign-in-limiter.js';
import { AccountController } from './account.controller.js';
import { AuthController } from './auth.controller.js';
import { IdentityClient } from './identity.client.js';

@Module({
  controllers: [AuthController, AccountController],
  // The real clock: the constructor's parameter is for tests only.
  providers: [IdentityClient, { provide: SignInLimiter, useFactory: () => new SignInLimiter() }],
})
export class IdentityModule {}
