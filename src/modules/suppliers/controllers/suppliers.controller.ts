import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
import { parseActiveFilter } from '../../../common/utils/active-filter.util';
import { CreateSupplierDto, UpdateSupplierDto } from '../dto/supplier.dto';
import { SuppliersService } from '../services/suppliers.service';

@AdminAuth()
@Controller('suppliers')
export class SuppliersController {
  public constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @Scope('suppliers:read', 'products:read', 'proposals:read')
  /** P49/P51: `?active=all` traz também os inativos; `false`, só os inativos. Padrão: ativos. */
  public findAll(@Query('active') active?: string) {
    return this.suppliersService.findAll(parseActiveFilter(active));
  }

  @Get('classes')
  @Scope('suppliers:read', 'products:read', 'proposals:read')
  public getClasses() {
    return this.suppliersService.getClasses();
  }

  @Get(':id')
  @Scope('suppliers:read')
  public async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const supplier = await this.suppliersService.findOne(id);
    if (!supplier) {
      throw new HttpException('Supplier not found', HttpStatus.NOT_FOUND);
    }
    return supplier;
  }

  @Post()
  @Scope('suppliers:create')
  public create(@Body() createSupplierDto: CreateSupplierDto) {
    return this.suppliersService.create(createSupplierDto);
  }

  @Put(':id')
  @Scope('suppliers:update')
  public async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateSupplierDto: UpdateSupplierDto,
  ) {
    const supplier = await this.suppliersService.update(id, updateSupplierDto);
    if (!supplier) {
      throw new HttpException('Supplier not found', HttpStatus.NOT_FOUND);
    }
    return supplier;
  }

  @Delete(':id')
  @Scope('suppliers:delete')
  public async deactivate(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.suppliersService.deactivate(id);
    if (!success) {
      throw new HttpException('Supplier not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Supplier deactivated successfully' };
  }
}
