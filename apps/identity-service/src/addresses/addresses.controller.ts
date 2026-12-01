import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  ADDRESSES_MAX,
  AddressDto,
  AddressListDto,
  CreateAddressDto,
  UpdateAddressDto,
} from '@master-commerce/dto';
import {
  ApiProblemResponses,
  ApiVersionedWrite,
  type AuthenticatedUser,
  CurrentUser,
  EtagInterceptor,
  expectedVersion,
  SignedIn,
} from '@master-commerce/service-core';
import { AddressesService } from './addresses.service.js';

const Id = () => Param('id', new ParseUUIDPipe());

// specs/007-identity/contracts/http.md, "Me": the user's delivery addresses.
@ApiTags('me: addresses')
@Controller('me/addresses')
@SignedIn()
@UseInterceptors(EtagInterceptor)
@ApiProblemResponses(400)
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  @ApiOperation({ summary: 'List your addresses: the default first, then the newest' })
  @ApiOkResponse({ type: AddressListDto })
  async list(@CurrentUser() user: AuthenticatedUser): Promise<AddressListDto> {
    return { items: await this.addresses.list(user.id) };
  }

  @Post()
  @ApiOperation({
    summary: 'Add an address',
    description: `The first one is the default. At most ${String(ADDRESSES_MAX)} per account.`,
  })
  @ApiCreatedResponse({ type: AddressDto })
  @ApiProblemResponses([409, `There are ${String(ADDRESSES_MAX)} addresses already`])
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateAddressDto,
  ): Promise<AddressDto> {
    return this.addresses.create(user.id, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change an address, or make it the default' })
  @ApiOkResponse({ type: AddressDto })
  @ApiVersionedWrite()
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Id() id: string,
    @Headers('if-match') ifMatch: string | undefined,
    @Body() body: UpdateAddressDto,
  ): Promise<AddressDto> {
    return this.addresses.update(user.id, id, expectedVersion(ifMatch), body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete an address',
    description: 'If it was the default, the newest remaining address becomes the default.',
  })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiVersionedWrite()
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Id() id: string,
    @Headers('if-match') ifMatch: string | undefined,
  ): Promise<void> {
    return this.addresses.remove(user.id, id, expectedVersion(ifMatch));
  }
}
