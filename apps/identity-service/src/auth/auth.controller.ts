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
import {
  EMAIL_UNUSABLE,
  INVALID_REFRESH,
  SessionsService,
  WRONG_CREDENTIALS,
} from './sessions.service.js';

// specs/007-identity/contracts/http.md, "Auth (public)".
@ApiTags('auth')
@Controller('auth')
@Public()
@ApiProblemResponses(400)
export class AuthController {
  constructor(private readonly sessions: SessionsService) {}

  @Post('sign-up')
  @ApiOperation({ summary: 'Create a customer account and sign in' })
  @ApiCreatedResponse({ type: SessionDto })
  @ApiProblemResponses([409, EMAIL_UNUSABLE])
  signUp(@Body() body: SignUpDto): Promise<SessionDto> {
    return this.sessions.signUp(body);
  }

  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with e-mail and password' })
  @ApiOkResponse({ type: SessionDto })
  @ApiProblemResponses([401, WRONG_CREDENTIALS])
  signIn(@Body() body: SignInDto): Promise<SessionDto> {
    return this.sessions.signIn(body);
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
  @ApiProblemResponses([401, INVALID_REFRESH])
  refresh(@Body() body: RefreshTokenDto): Promise<SessionDto> {
    return this.sessions.refresh(body.refreshToken);
  }

  @Post('sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'End the sign-in of a refresh token; an unknown token is no error' })
  @ApiNoContentResponse({ description: 'Signed out' })
  signOut(@Body() body: RefreshTokenDto): Promise<void> {
    return this.sessions.signOut(body.refreshToken);
  }
}
