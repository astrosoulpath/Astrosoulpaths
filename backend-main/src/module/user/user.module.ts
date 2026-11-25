import {
  AccountDeletionController,
  AccountDeletionRequests,
} from './account-deletion.controller';
import { Global, Module } from '@nestjs/common';
import { UserService } from './user.service';
import { UserController } from './user.controller';

@Global()
@Module({
  controllers: [UserController, AccountDeletionController],
  providers: [UserService, AccountDeletionRequests],
  exports: [UserService],
})
export class UserModule {}
