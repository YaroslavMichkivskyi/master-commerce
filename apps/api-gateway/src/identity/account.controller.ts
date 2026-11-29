import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  AddressDto,
  AddressListDto,
  ChangePasswordDto,
  CreateAddressDto,
  ProfileDto,
  UpdateAddressDto,
  UpdateProfileDto,
} from '@master-commerce/dto';
import { ApiProblemResponses, ApiVersionedWrite, SignedIn } from '@master-commerce/service-core';
import type { Response } from 'express';
import { ApiForwardAnswers, Id, IfMatch, relay, Reply } from '../upstream/relay.js';
import { IdentityClient } from './identity.client.js';

// specs/007-identity/contracts/http.md, "Me (signed in)": the signed-in user's account,
// forwarded to identity-service, which gets the user from the token (X-User-Id).
@ApiTags('me')
@Controller('api/v1/me')
@SignedIn()
@ApiForwardAnswers('identity-service')
export class AccountController {
  constructor(private readonly identity: IdentityClient) {}

  @Get()
  @ApiOperation({ summary: 'Read your profile' })
  @ApiOkResponse({ type: ProfileDto })
  async profile(@Reply() res: Response): Promise<ProfileDto> {
    return relay(res, await this.identity.forward('GET', { path: '/me' }));
  }

  @Patch()
  @ApiOperation({ summary: 'Change your name' })
  @ApiOkResponse({ type: ProfileDto })
  @ApiVersionedWrite()
  async rename(
    @Body() body: UpdateProfileDto,
    @IfMatch() ifMatch: string | undefined,
    @Reply() res: Response,
  ): Promise<ProfileDto> {
    return relay(res, await this.identity.forward('PATCH', { path: '/me', body, ifMatch }));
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
  async changePassword(@Body() body: ChangePasswordDto, @Reply() res: Response): Promise<void> {
    relay(res, await this.identity.forward('PUT', { path: '/me/password', body }));
  }

  @Get('addresses')
  @ApiOperation({ summary: 'List your addresses: the default first, then the newest' })
  @ApiOkResponse({ type: AddressListDto })
  async addresses(@Reply() res: Response): Promise<AddressListDto> {
    return relay(res, await this.identity.forward('GET', { path: '/me/addresses' }));
  }

  @Post('addresses')
  @ApiOperation({ summary: 'Add an address; the first one is the default, at most 10' })
  @ApiCreatedResponse({ type: AddressDto })
  @ApiProblemResponses([409, 'There are 10 addresses already'])
  async addAddress(@Body() body: CreateAddressDto, @Reply() res: Response): Promise<AddressDto> {
    return relay(res, await this.identity.forward('POST', { path: '/me/addresses', body }));
  }

  @Patch('addresses/:id')
  @ApiOperation({ summary: 'Change an address, or make it the default' })
  @ApiOkResponse({ type: AddressDto })
  @ApiVersionedWrite()
  async changeAddress(
    @Id() id: string,
    @Body() body: UpdateAddressDto,
    @IfMatch() ifMatch: string | undefined,
    @Reply() res: Response,
  ): Promise<AddressDto> {
    return relay(
      res,
      await this.identity.forward('PATCH', { path: `/me/addresses/${id}`, body, ifMatch }),
    );
  }

  @Delete('addresses/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an address; the newest remaining one becomes the default' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiVersionedWrite()
  async deleteAddress(
    @Id() id: string,
    @IfMatch() ifMatch: string | undefined,
    @Reply() res: Response,
  ): Promise<void> {
    relay(res, await this.identity.forward('DELETE', { path: `/me/addresses/${id}`, ifMatch }));
  }
}
