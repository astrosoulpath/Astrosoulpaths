import {
  Controller,
  Get,
  Header,
  HttpCode,
  Injectable,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
// Legacy route stays fail closed. New owner-verified requests use /privacy/account.
@Injectable()
export class AccountDeletionRequests {
  async submit() {
    throw new ServiceUnavailableException(
      'Use the verified account privacy request workflow',
    );
  }
}
@Controller('user/account/deletion-requests')
export class AccountDeletionController {
  @Get('availability')
  @Header('Cache-Control', 'no-store')
  availability() {
    return {
      success: true,
      enabled: process.env.ACCOUNT_DELETION_REQUESTS_ENABLED === 'true',
      completedDeletion: false,
    };
  }
  @Post()
  @HttpCode(503)
  submit() {
    throw new ServiceUnavailableException(
      'Use the verified account privacy request workflow',
    );
  }
}
