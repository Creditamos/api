import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Role } from '../auth/entities/role.entity';
import { User } from '../auth/entities/user.entity';
import { UserRole } from '../auth/entities/user-role.entity';
import { MailModule } from '../mail/mail.module';
import { InvitesController } from './controllers/invites.controller';
import { UsersController } from './controllers/users.controller';
import { UsersService } from './services/users.service';

@Module({
  imports: [MikroOrmModule.forFeature([User, UserRole, Role]), MailModule],
  controllers: [UsersController, InvitesController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
