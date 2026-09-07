import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';

export class UpdateProposalStatusDto {
  @ApiProperty({ enum: ProposalStatusEnum })
  @IsEnum(ProposalStatusEnum)
  public status!: string;
}
