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
// P43: as DTOs precisam ser import de valor — com `import type` o Nest perde a
// classe no metadata e o ValidationPipe (whitelist) descarta todos os campos.
import {
  CreateProductDto,
  type ProductClassResponse,
  type ProductLineOrderResponse,
  type ProductResponse,
  UpdateLineOrderDto,
  UpdateProductDto,
} from '../dto/product.dto';
import { ProductsService } from '../services/products.service';

@AdminAuth()
@Controller('products')
export class ProductsController {
  public constructor(private readonly productsService: ProductsService) {}

  @Get()
  @Scope('products:read', 'proposals:read')
  public findAll(@Query('active') active?: string): Promise<ProductResponse[]> {
    const parsed = active === undefined ? undefined : active === 'true';
    return this.productsService.findAll(parsed);
  }

  @Get('classes')
  @Scope('products:read', 'proposals:read')
  public getClasses(): Promise<ProductClassResponse[]> {
    return this.productsService.getClasses();
  }

  /** F17: ordem de preferência dos bancos por linha de produto. */
  @Get('line-order')
  @Scope('products:read', 'proposals:read')
  public lineOrder(): Promise<ProductLineOrderResponse[]> {
    return this.productsService.lineOrder();
  }

  @Put('line-order/:subclassId')
  @Scope('products:update')
  public updateLineOrder(
    @Param('subclassId', ParseUUIDPipe) subclassId: string,
    @Body() body: UpdateLineOrderDto,
  ): Promise<ProductLineOrderResponse> {
    return this.productsService.updateLineOrder(subclassId, body.product_ids);
  }

  @Get(':id')
  @Scope('products:read')
  public async findById(@Param('id', ParseUUIDPipe) id: string): Promise<ProductResponse> {
    const product = await this.productsService.findById(id);
    if (!product) {
      throw new HttpException('Product not found', HttpStatus.NOT_FOUND);
    }
    return product;
  }

  @Post()
  @Scope('products:create')
  public create(@Body() createProductDto: CreateProductDto): Promise<ProductResponse> {
    return this.productsService.create(createProductDto);
  }

  @Put(':id')
  @Scope('products:update')
  public async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateProductDto: UpdateProductDto,
  ): Promise<ProductResponse> {
    const product = await this.productsService.update(id, updateProductDto);
    if (!product) {
      throw new HttpException('Product not found', HttpStatus.NOT_FOUND);
    }
    return product;
  }

  @Delete(':id')
  @Scope('products:delete')
  public async deactivate(@Param('id', ParseUUIDPipe) id: string): Promise<{ message: string }> {
    const success = await this.productsService.deactivate(id);
    if (!success) {
      throw new HttpException('Product not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Product deactivated successfully' };
  }
}
