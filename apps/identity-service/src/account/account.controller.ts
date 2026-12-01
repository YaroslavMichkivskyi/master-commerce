import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Patch,
  Put,
  UseInterceptors,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ChangePasswordDto, ProfileDto, UpdateProfileDto } from '@master-commerce/dto';
import {
  ApiProblemResponses,
  ApiVersionedWrite,
  type AuthenticatedUser,
  CurrentUser,
  EtagInterceptor,
  expectedVersion,
  SignedIn,
} from '@master-commerce/service-core';
import { AccountService } from './account.service.js';

// The signed-in user's own account; the URL is the usual `/me` (contracts/http.md).
@ApiTags('me')
@Controller('me')
@SignedIn()
@UseInterceptors(EtagInterceptor)
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get()
  @ApiOperation({ summary: 'Read your profile' })
  @ApiOkResponse({ type: ProfileDto })
  profile(@CurrentUser() user: AuthenticatedUser): Promise<ProfileDto> {
    return this.account.profile(user.id);
  }

  @Patch()
  @ApiOperation({ summary: 'Change your name' })
  @ApiOkResponse({ type: ProfileDto })
  @ApiVersionedWrite()
  @ApiProblemResponses(400)
  rename(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('if-match') ifMatch: string | undefined,
    @Body() body: UpdateProfileDto,
  ): Promise<ProfileDto> {
    return this.account.rename(user.id, expectedVersion(ifMatch), body);
  }

  @Put('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Change your password',
    description:
      'Needs the current password and the refresh token of this session: every other ' +
      'sign-in of the account ends.',
  })
  @ApiNoContentResponse({ description: 'Changed; the other sessions are signed out' })
  @ApiProblemResponses([400, 'Invalid input, or currentPassword is wrong'])
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: ChangePasswordDto,
  ): Promise<void> {
    return this.account.changePassword(user.id, body);
  }
}
