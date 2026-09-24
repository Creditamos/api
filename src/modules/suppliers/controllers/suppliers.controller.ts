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
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { CreateSupplierDto, UpdateSupplierDto } from '../dto/supplier.dto';
import { SuppliersService } from '../services/suppliers.service';

@AdminAuth()
@Controller('suppliers')
export class SuppliersController {
  public constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  public findAll() {
    return this.suppliersService.findAll();
  }

  @Get('classes')
  public getClasses() {
    return this.suppliersService.getClasses();
  }

  @Get(':id')
  public async findOne(@Param('id') id: string) {
    const supplier = await this.suppliersService.findOne(id);
    if (!supplier) {
      throw new HttpException('Supplier not found', HttpStatus.NOT_FOUND);
    }
    return supplier;
  }

  @Post()
  public create(@Body() createSupplierDto: CreateSupplierDto) {
    return this.suppliersService.create(createSupplierDto);
  }

  @Put(':id')
  public async update(@Param('id') id: string, @Body() updateSupplierDto: UpdateSupplierDto) {
    const supplier = await this.suppliersService.update(id, updateSupplierDto);
    if (!supplier) {
      throw new HttpException('Supplier not found', HttpStatus.NOT_FOUND);
    }
    return supplier;
  }

  @Delete(':id')
  public async deactivate(@Param('id') id: string) {
    const success = await this.suppliersService.deactivate(id);
    if (!success) {
      throw new HttpException('Supplier not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Supplier deactivated successfully' };
  }
}
