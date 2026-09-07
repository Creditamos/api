import { Controller, Get } from '@nestjs/common';
import { AdminAuth } from '../../common/decorators/admin-auth.decorator';
import { OperatorsService, type OperatorListItem } from './operators.service';

@AdminAuth()
@Controller('operators')
export class OperatorsController {
  public constructor(private readonly operatorsService: OperatorsService) {}

  @Get()
  findAll(): Promise<OperatorListItem[]> {
    return this.operatorsService.findAll();
  }
}
