import { Controller, Get, Header } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { HealthService } from './health.service';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  getLiveness() {
    return { status: 'ok' };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  getReadiness() {
    return this.healthService.getHealthStatus();
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  getHealth() {
    return this.healthService.getHealthStatus();
  }
}
