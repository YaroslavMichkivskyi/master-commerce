import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RefreshTokenDto, SessionDto, SignInDto, SignUpDto } from '@master-commerce/dto';
import { ApiProblemResponses, Public } from '@master-commerce/service-core';
import type { Request, Response } from 'express';
import { SignInLimiter, TooManySignInsError } from '../auth/sign-in-limiter.js';
import { UpstreamProblem } from '../upstream/upstream.errors.js';
import { ApiForwardAnswers, relay, Reply } from '../upstream/relay.js';
import { IdentityClient } from './identity.client.js';

// specs/007-identity/contracts/http.md, "Auth (public)": forwarded to identity-service.
@ApiTags('auth')
@Controller('api/v1/auth')
@Public()
@ApiForwardAnswers('identity-service')
export class AuthController {
  constructor(
    private readonly identity: IdentityClient,
    private readonly limiter: SignInLimiter,
  ) {}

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
  @ApiProblemResponses(
    [401, 'E-mail or password is wrong'],
    [
      429,
      'Too many attempts: 5 failures for one e-mail or 50 of any kind per address in 15 minutes; see Retry-After',
    ],
  )
  async signIn(
    @Body() body: SignInDto,
    @Req() req: Request,
    @Reply() res: Response,
  ): Promise<SessionDto> {
    // The client's address behind the trusted hops (GATEWAY_TRUSTED_PROXIES).
    const address = req.ip ?? 'unknown';
    try {
      this.limiter.admit(body.email, address);
    } catch (error) {
      if (error instanceof TooManySignInsError) {
        res.setHeader('Retry-After', String(error.retryAfterSeconds));
      }
      throw error;
    }
    try {
      const session = relay<SessionDto>(
        res,
        await this.identity.forward('POST', { path: '/auth/sign-in', body }),
      );
      this.limiter.succeeded(body.email, address);
      return session;
    } catch (error) {
      // 401 is a wrong e-mail or password: the failure counted on admission stays.
      if (!(error instanceof UpstreamProblem && error.getStatus() === 401)) {
        this.limiter.released(body.email, address);
      }
      throw error;
    }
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
