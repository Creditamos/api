import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import type { ClientsService } from './clients.service';
import type { CreateClientDto } from './dto/create-client.dto';
import type { UpdateClientDto } from './dto/update-client.dto';

@Controller('clients')
export class ClientsController {
  public constructor(private readonly clientsService: ClientsService) {}

  @Get()
  findAll() {
    return this.clientsService.findAll();
  }

  @Get('network')
  getNetwork() {
    return this.clientsService.getNetwork();
  }

  @Get('document/:documentNumber')
  async findByDocument(@Param('documentNumber') documentNumber: string) {
    const client = await this.clientsService.findByDocument(documentNumber);
    if (!client) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return client;
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    const client = await this.clientsService.findOne(id);
    if (!client) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return client;
  }

  @Post()
  create(@Body() createClientDto: CreateClientDto) {
    return this.clientsService.create(createClientDto);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() updateClientDto: UpdateClientDto) {
    const client = await this.clientsService.update(id, updateClientDto);
    if (!client) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return client;
  }

  @Delete(':id')
  async deactivate(@Param('id') id: string) {
    const success = await this.clientsService.deactivate(id);
    if (!success) {
      throw new HttpException('Client not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Client deactivated successfully' };
  }
}
