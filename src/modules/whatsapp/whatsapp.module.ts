import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { BotSession } from './bot-session.entity';
import { WhatsappEventsController } from './controllers/whatsapp-events.controller';
import { WhatsappStatusController } from './controllers/whatsapp-status.controller';
import { EvolutionManagerService } from './services/evolution-manager.service';
import { WhatsappStateService } from './services/whatsapp-state.service';

@Module({
  imports: [MikroOrmModule.forFeature([BotSession])],
  controllers: [WhatsappEventsController, WhatsappStatusController],
  providers: [EvolutionManagerService, WhatsappStateService],
  exports: [WhatsappStateService],
})
export class WhatsappModule {}
