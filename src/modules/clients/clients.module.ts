import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { ConsultationLog } from '../whatsapp/entities/consultation-log.entity';
import { ClientsController } from './controllers/clients.controller';
import { Client } from './entities/client.entity';
import { ClientClass } from './entities/client-class.entity';
import { ClientGroup } from './entities/client-group.entity';
import { ClientSubclass } from './entities/client-subclass.entity';
import { ClientSubgroup } from './entities/client-subgroup.entity';
import { ClientsService } from './services/clients.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([
      Client,
      ClientClass,
      ClientSubclass,
      ClientGroup,
      ClientSubgroup,
      ConsultationLog,
    ]),
    StorageModule,
  ],
  controllers: [ClientsController],
  providers: [ClientsService],
  exports: [ClientsService],
})
export class ClientsModule {}
