import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { BotFlowModule } from '../bot-flow/bot-flow.module';
import { StorageModule } from '../storage/storage.module';
import { ConsultationLog } from '../whatsapp/entities/consultation-log.entity';
import { ClassificationsController } from './controllers/classifications.controller';
import { ClientsController } from './controllers/clients.controller';
import { PartnersController } from './controllers/partners.controller';
import { Client } from './entities/client.entity';
import { ClientClass } from './entities/client-class.entity';
import { ClientGroup } from './entities/client-group.entity';
import { ClientProductLine } from './entities/client-product-line.entity';
import { ClientSubclass } from './entities/client-subclass.entity';
import { ClientSubgroup } from './entities/client-subgroup.entity';
import { IndicationRelease } from './entities/indication-release.entity';
import { ClassificationsService } from './services/classifications.service';
import { ClientsService } from './services/clients.service';
import { IndicationReleasesService } from './services/indication-releases.service';
import { PartnersService } from './services/partners.service';
import { ProductLinesService } from './services/product-lines.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([
      Client,
      ClientClass,
      ClientSubclass,
      ClientGroup,
      ClientSubgroup,
      ClientProductLine,
      ConsultationLog,
      IndicationRelease,
    ]),
    StorageModule,
    BotFlowModule,
  ],
  controllers: [ClientsController, ClassificationsController, PartnersController],
  providers: [
    ClientsService,
    ClassificationsService,
    ProductLinesService,
    PartnersService,
    IndicationReleasesService,
  ],
  exports: [ClientsService, ClassificationsService, ProductLinesService],
})
export class ClientsModule {}
