import { CustomerKundliInterpretationService } from './customer-kundli-interpretation.service';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JWTPayload } from 'jose';
import type { Response } from 'express';
import { requirePersonalKundliContext } from './customer-kundli-context';
import {
  CustomerPersonalKundliDto,
  CustomerPersonalInterpretationDto,
} from './customer-personal-kundli.dto';
import { CustomerPersonalKundliService } from './customer-personal-kundli.service';
import { CustomerPersonalKundliPdfService } from './customer-personal-kundli-pdf.service';

@Controller('kundli/personal')
@UseGuards(SupabaseAuthGuard)
export class CustomerPersonalKundliController {
  constructor(
    private readonly personal: CustomerPersonalKundliService,
    private readonly pdf: CustomerPersonalKundliPdfService,
    private readonly interpretations: CustomerKundliInterpretationService,
  ) {}
  private subject(user: JWTPayload) {
    requirePersonalKundliContext(user);
    if (
      user.asp_context !== 'customer' ||
      typeof user.sub !== 'string' ||
      !user.sub.trim()
    )
      throw new ForbiddenException(
        'An authenticated Customer website context is required',
      );
    return user.sub;
  }
  @Get('access')
  @Header('Cache-Control', 'private, no-store')
  async access(@CurrentUser() user: JWTPayload) {
    return {
      success: true,
      data: await this.personal.access(this.subject(user)),
    };
  }
  @Post('generate')
  @Header('Cache-Control', 'private, no-store')
  async generate(
    @CurrentUser() user: JWTPayload,
    @Body() dto: CustomerPersonalKundliDto,
  ) {
    return {
      success: true,
      data: await this.personal.generate(this.subject(user), dto),
    };
  }
  @Get('reports')
  @Header('Cache-Control', 'private, no-store')
  async history(
    @CurrentUser() user: JWTPayload,
    @Query('offset') offset = '0',
  ) {
    if (!/^\d{1,7}$/.test(offset))
      throw new BadRequestException('Invalid history offset');
    return {
      success: true,
      data: await this.personal.history(this.subject(user), Number(offset)),
    };
  }
  @Get('reports/:id/interpretations')
  @Header('Cache-Control', 'private, no-store')
  async interpretationStatus(
    @CurrentUser() user: JWTPayload,
    @Param('id') id: string,
  ) {
    return {
      success: true,
      data: await this.interpretations.status(this.subject(user), id),
    };
  }
  @Post('reports/:id/interpretations')
  @Header('Cache-Control', 'private, no-store')
  async completeInterpretations(
    @CurrentUser() user: JWTPayload,
    @Param('id') id: string,
    @Body() body: CustomerPersonalInterpretationDto,
  ) {
    return {
      success: true,
      data: await this.interpretations.complete(
        this.subject(user),
        id,
        body.accepted,
      ),
    };
  }
  @Get('reports/:id')
  @Header('Cache-Control', 'private, no-store')
  async read(@CurrentUser() user: JWTPayload, @Param('id') id: string) {
    return {
      success: true,
      data: await this.personal.read(this.subject(user), id),
    };
  }
  @Get('reports/:id/pdf')
  @Header('Cache-Control', 'private, no-store')
  async download(
    @CurrentUser() user: JWTPayload,
    @Param('id') id: string,
    @Query('lang') lang = 'en',
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!['en', 'hi'].includes(lang))
      throw new BadRequestException('PDF layout supports English and Hindi');
    const result = await this.personal.read(this.subject(user), id);
    const file = await this.pdf.generateProfileKundliPdf({
      profileId: result.profile.profileId,
      kundliId: result.kundli.id,
      name: result.profile.name,
      gender: result.profile.gender,
      birthPlace: result.profile.birthPlace,
      dob: result.profile.dob,
      tob: result.profile.tob,
      latitude: result.profile.lat,
      longitude: result.profile.lon,
      timezone: result.profile.timezone,
      lang,
      report: result.report,
    });
    response.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="my-kundli-${lang}.pdf"`,
      'Content-Length': file.length.toString(),
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(file);
  }
}
