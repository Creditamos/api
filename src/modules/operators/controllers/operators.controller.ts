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
  Query,
} from '@nestjs/common';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import type { CreateOperatorDto, UpdateOperatorDto } from '../dto/operator.dto';
import type { OperatorResponse } from '../dto/operator-response.dto';
import { OperatorsService } from '../services/operators.service';

@AdminAuth()
@Controller('operators')
export class OperatorsController {
  public constructor(private readonly operatorsService: OperatorsService) {}

  @Get()
  public findAll(@Query('active') active?: string): Promise<OperatorResponse[]> {
    const parsed: boolean | undefined = active === undefined ? undefined : active === 'true';
    return this.operatorsService.findAll(parsed);
  }

  @Get(':id')
  public async findOne(@Param('id') id: string): Promise<OperatorResponse> {
    const operator = await this.operatorsService.findOne(id);
    if (!operator) {
      throw new HttpException('Operator not found', HttpStatus.NOT_FOUND);
    }
    return operator;
  }

  @Post()
  public create(@Body() createOperatorDto: CreateOperatorDto): Promise<OperatorResponse> {
    return this.operatorsService.create(createOperatorDto);
  }

  @Put(':id')
  public async update(
    @Param('id') id: string,
    @Body() updateOperatorDto: UpdateOperatorDto,
  ): Promise<OperatorResponse> {
    const operator = await this.operatorsService.update(id, updateOperatorDto);
    if (!operator) {
      throw new HttpException('Operator not found', HttpStatus.NOT_FOUND);
    }
    return operator;
  }

  @Delete(':id')
  public async deactivate(@Param('id') id: string): Promise<{ message: string }> {
    const success = await this.operatorsService.deactivate(id);
    if (!success) {
      throw new HttpException('Operator not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Operator deactivated successfully' };
  }

  @Put(':id/reactivate')
  public async reactivate(@Param('id') id: string): Promise<{ message: string }> {
    const success = await this.operatorsService.reactivate(id);
    if (!success) {
      throw new HttpException('Operator not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Operator reactivated successfully' };
  }
}
