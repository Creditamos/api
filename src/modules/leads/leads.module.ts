import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { LeadsController } from './controllers/leads.controller';
import { Lead } from './lead.entity';
import { LeadsService } from './services/leads.service';

@Module({
  imports: [MikroOrmModule.forFeature([Lead]), StorageModule],
  controllers: [LeadsController],
  providers: [LeadsService],
})
export class LeadsModule {}
