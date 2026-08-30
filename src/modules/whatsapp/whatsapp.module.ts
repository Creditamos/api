import { Module } from '@nestjs/common';
import { EvolutionManagerService } from './services/evolution-manager.service';
import { WhatsappStateService } from './services/whatsapp-state.service';
import { WhatsappEventsController } from './controllers/whatsapp-events.controller';
import { WhatsappStatusController } from './controllers/whatsapp-status.controller';

@Module({
  controllers: [WhatsappEventsController, WhatsappStatusController],
  providers: [EvolutionManagerService, WhatsappStateService],
  exports: [WhatsappStateService],
})
export class WhatsappModule {}
