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
// P43: import de valor — com `import type` o ValidationPipe descarta todos os campos.
import { CreateOperatorDto, UpdateOperatorDto } from '../dto/operator.dto';
import type { OperatorResponse } from '../dto/operator-response.dto';
import { OperatorsService, type SupplierCoverage } from '../services/operators.service';

@AdminAuth()
@Controller('operators')
export class OperatorsController {
  public constructor(private readonly operatorsService: OperatorsService) {}

  @Get()
  @Scope('operators:read', 'proposals:read')
  public findAll(
    @Query('active') active?: string,
    @Query('product_id', new ParseUUIDPipe({ optional: true })) productId?: string,
  ): Promise<OperatorResponse[]> {
    const parsed: boolean | undefined = active === undefined ? undefined : active === 'true';
    return this.operatorsService.findAll({ active: parsed, productId });
  }

  /** F06: DDDs sem operador por banco e produto, e bancos sem operador padrão. */
  @Get('coverage')
  @Scope('operators:read')
  public coverage(): Promise<SupplierCoverage[]> {
    return this.operatorsService.coverage();
  }

  @Get(':id')
  @Scope('operators:read')
  public async findOne(@Param('id', ParseUUIDPipe) id: string): Promise<OperatorResponse> {
    const operator = await this.operatorsService.findOne(id);
    if (!operator) {
      throw new HttpException('Operator not found', HttpStatus.NOT_FOUND);
    }
    return operator;
  }

  @Post()
  @Scope('operators:create')
  public create(@Body() createOperatorDto: CreateOperatorDto): Promise<OperatorResponse> {
    return this.operatorsService.create(createOperatorDto);
  }

  @Put(':id')
  @Scope('operators:update')
  public async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateOperatorDto: UpdateOperatorDto,
  ): Promise<OperatorResponse> {
    const operator = await this.operatorsService.update(id, updateOperatorDto);
    if (!operator) {
      throw new HttpException('Operator not found', HttpStatus.NOT_FOUND);
    }
    return operator;
  }

  @Delete(':id')
  @Scope('operators:delete')
  public async deactivate(@Param('id', ParseUUIDPipe) id: string): Promise<{ message: string }> {
    const success = await this.operatorsService.deactivate(id);
    if (!success) {
      throw new HttpException('Operator not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Operator deactivated successfully' };
  }

  @Put(':id/reactivate')
  @Scope('operators:update')
  public async reactivate(@Param('id', ParseUUIDPipe) id: string): Promise<{ message: string }> {
    const success = await this.operatorsService.reactivate(id);
    if (!success) {
      throw new HttpException('Operator not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Operator reactivated successfully' };
  }
}
