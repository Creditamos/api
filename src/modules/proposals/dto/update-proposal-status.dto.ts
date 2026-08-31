import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString } from 'class-validator';

export class UpdateProposalStatusDto {
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'REVIEW'] })
  @IsString()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED', 'REVIEW'], {
    message: 'status must be PENDING, APPROVED, REJECTED, or REVIEW',
  })
  public status!: string;
}
