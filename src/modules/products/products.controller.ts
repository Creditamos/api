import { Controller, Get } from '@nestjs/common';
import { ProductsService, ProductListItem } from './products.service';

@Controller('products')
export class ProductsController {
  public constructor(private readonly productsService: ProductsService) {}

  @Get()
  findAll(): Promise<ProductListItem[]> {
    return this.productsService.findAll();
  }
}