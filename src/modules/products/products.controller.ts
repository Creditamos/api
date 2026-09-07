import { Controller, Get, Param } from '@nestjs/common';
import { AdminAuth } from '../../common/decorators/admin-auth.decorator';
import { ProductsService, type ProductListItem } from './products.service';

@AdminAuth()
@Controller('products')
export class ProductsController {
  public constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll(): Promise<ProductListItem[]> {
    return this.productsService.findAll();
  }

  @Get(':id')
  findById(@Param('id') id: string): Promise<ProductListItem | null> {
    return this.productsService.findById(id);
  }
}
