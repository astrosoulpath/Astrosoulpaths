import { FxRateService } from '../payments/pricing/fx-rate.service';
import { CurrencyController } from "./currency.controller";
import {
  AccountDeletionController,
  AccountDeletionRequests,
} from './account-deletion.controller';
import { Global, Module } from '@nestjs/common';
import { UserService } from './user.service';
import { UserController } from './user.controller';

@Global()
@Module({
  controllers: [CurrencyController, UserController, AccountDeletionController],
  providers: [UserService, AccountDeletionRequests, FxRateService],
  exports: [UserService],
})
export class UserModule {}
