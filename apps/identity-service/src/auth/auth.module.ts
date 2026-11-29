import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { Clock } from './clock.js';
import { Passwords } from './passwords.js';
import { SessionsService } from './sessions.service.js';
import { AccessTokens } from './tokens.js';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [SessionsService, Passwords, AccessTokens, Clock],
  exports: [Passwords, SessionsService, Clock],
})
export class AuthModule {}
