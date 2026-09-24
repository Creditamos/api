import { IsIn } from 'class-validator';

export class AcceptanceDecisionDto {
  @IsIn(['approve', 'reject'])
  public decision!: 'approve' | 'reject';
}
