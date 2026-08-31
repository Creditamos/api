import { Controller, Get } from '@nestjs/common';
import type { OperatorListItem, OperatorsService } from './operators.service';

@Controller('operators')
export class OperatorsController {
  public constructor(private readonly operatorsService: OperatorsService) {}

  @Get()
  findAll(): Promise<OperatorListItem[]> {
    return this.operatorsService.findAll();
  }
}
