import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RefreshTokenDto, SessionDto, SignInDto, SignUpDto } from '@master-commerce/dto';
import { ApiProblemResponses, Public } from '@master-commerce/service-core';
import type { Response } from 'express';
import { ApiForwardAnswers, relay, Reply } from '../upstream/relay.js';
import { IdentityClient } from './identity.client.js';

// specs/007-identity/contracts/http.md, "Auth (public)": forwarded to identity-service.
@ApiTags('auth')
@Controller('api/v1/auth')
@Public()
@ApiForwardAnswers('identity-service')
export class AuthController {
  constructor(private readonly identity: IdentityClient) {}

  @Post('sign-up')
  @ApiOperation({ summary: 'Create a customer account and sign in' })
  @ApiCreatedResponse({ type: SessionDto })
  @ApiProblemResponses([409, 'This e-mail cannot be used'])
  async signUp(@Body() body: SignUpDto, @Reply() res: Response): Promise<SessionDto> {
    return relay(res, await this.identity.forward('POST', { path: '/auth/sign-up', body }));
  }

  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with e-mail and password' })
  @ApiOkResponse({ type: SessionDto })
  @ApiProblemResponses([401, 'E-mail or password is wrong'])
  async signIn(@Body() body: SignInDto, @Reply() res: Response): Promise<SessionDto> {
    return relay(res, await this.identity.forward('POST', { path: '/auth/sign-in', body }));
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Trade a refresh token for a new pair',
    description:
      'A refresh token is usable once. The latest used token of a sign-in may be used ' +
      'again for 30 seconds; any other reuse ends the whole sign-in.',
  })
  @ApiOkResponse({ type: SessionDto })
  @ApiProblemResponses([401, 'The session has ended; sign in again'])
  async refresh(@Body() body: RefreshTokenDto, @Reply() res: Response): Promise<SessionDto> {
    return relay(res, await this.identity.forward('POST', { path: '/auth/refresh', body }));
  }

  @Post('sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'End the sign-in of a refresh token; an unknown token is no error' })
  @ApiNoContentResponse({ description: 'Signed out' })
  async signOut(@Body() body: RefreshTokenDto, @Reply() res: Response): Promise<void> {
    relay(res, await this.identity.forward('POST', { path: '/auth/sign-out', body }));
  }
}
