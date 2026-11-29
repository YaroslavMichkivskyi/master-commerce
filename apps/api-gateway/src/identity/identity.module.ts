import { Module } from '@nestjs/common';
import { AccountController } from './account.controller.js';
import { AuthController } from './auth.controller.js';
import { IdentityClient } from './identity.client.js';

@Module({
  controllers: [AuthController, AccountController],
  providers: [IdentityClient],
})
export class IdentityModule {}
