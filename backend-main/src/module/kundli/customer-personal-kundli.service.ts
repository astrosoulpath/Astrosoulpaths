import { birthParamsToUtc } from './engine/vedic-time.util';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { generateHash, generateKundliHash } from '../../common/utlis/hash.util';
import { resolveIanaBirthTime } from '../../common/utils/iana-birth-time.util';
import type { AstroParams } from '../../common/types/astro-params.type';
import { KundliService } from './kundli.service';
import { KundliRepository } from './kundli.repository';
import { withStoredKundliAnalysis } from './kundli-stored-analysis';
import { CustomerPersonalKundliDto } from './customer-personal-kundli.dto';

type PersonalResponse = {
  userId: string;
  personalReportId: string;
  profile: {
    profileId: string;
    name: string;
    gender: string;
    birthPlace: string;
    dob: string;
    tob: string;
    lat: number;
    lon: number;
    timezone: number;
  };
  kundli: { id: string; [key: string]: unknown };
  report: Record<string, unknown>;
  source: string;
  preferences: Record<string, unknown>;
};
type Row = { id: string; response: PersonalResponse; createdAt: Date };

@Injectable()
export class CustomerPersonalKundliService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly kundli: KundliService,
  ) {}

  private async customer(subject: string) {
    if (process.env.CUSTOMER_PERSONAL_KUNDLI_ENABLED !== 'true')
      throw new ServiceUnavailableException(
        'Personal Kundli is not activated in this environment',
      );
    if (!subject?.trim())
      throw new ForbiddenException('Authenticated Customer required');
    const key = subject.trim();
    const mapping = await this.prisma.userAuthIdentity.findUnique({
      where: {
        provider_providerUserId: { provider: 'supabase', providerUserId: key },
      },
      select: { userId: true },
    });
    const users = await this.prisma.user.findMany({
      where: {
        OR: [
          { id: key },
          { supabaseId: key },
          ...(mapping ? [{ id: mapping.userId }] : []),
        ],
      },
      select: {
        id: true,
        isActive: true,
        isBlocked: true,
        UserPreference: true,
        userProfile: { select: { id: true } },
      },
    });
    if (users.length !== 1 || !users[0].isActive || users[0].isBlocked)
      throw new ForbiddenException(
        'An active, unambiguous Customer identity is required',
      );
    return users[0];
  }

  private enrich(response: PersonalResponse) {
    return withStoredKundliAnalysis(response, (kundliId, lang) =>
      this.prisma.kundliData.findUnique({
        where: { kundliId_lang: { kundliId, lang } },
        select: { lang: true, vedic: true },
      }),
    );
  }

  async access(subject: string) {
    const user = await this.customer(subject);
    const rows = await this.prisma.$queryRawUnsafe<Row[]>(
      'SELECT id,response,"createdAt" FROM public."CustomerPersonalKundli" WHERE "userId"=$1 ORDER BY "createdAt" DESC,id DESC LIMIT 1',
      user.id,
    );
    if (rows.length)
      return {
        status: 'EXISTING_REPORT',
        existing: await this.enrich(rows[0].response),
        policy: 'UNLIMITED_FREE_PERSONAL',
      };
    // Read an already owned historical personal claim without editing it.
    const old = await this.prisma.$queryRawUnsafe<
      Array<{ response: PersonalResponse }>
    >(
      'SELECT response FROM public."CustomerFreeKundli" WHERE "userId"=$1',
      user.id,
    );
    if (old[0]?.response?.userId === user.id)
      return {
        status: 'EXISTING_REPORT',
        existing: await this.enrich(old[0].response),
        policy: 'UNLIMITED_FREE_PERSONAL',
      };
    return {
      status: 'ELIGIBLE',
      existing: null,
      policy: 'UNLIMITED_FREE_PERSONAL',
    };
  }

  async history(subject: string, offset = 0) {
    const user = await this.customer(subject);
    const rows = await this.prisma.$queryRawUnsafe<Row[]>(
      'SELECT id,response,"createdAt" FROM public."CustomerPersonalKundli" WHERE "userId"=$1 ORDER BY "createdAt" DESC,id DESC LIMIT 51 OFFSET $2',
      user.id,
      offset,
    );
    return {
      items: rows.slice(0, 50).map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        name: r.response.profile.name,
        dob: r.response.profile.dob,
        tob: r.response.profile.tob,
      })),
      nextOffset: rows.length > 50 ? offset + 50 : null,
    };
  }

  async read(subject: string, id: string) {
    const user = await this.customer(subject);
    const rows = await this.prisma.$queryRawUnsafe<Row[]>(
      'SELECT id,response,"createdAt" FROM public."CustomerPersonalKundli" WHERE "userId"=$1 AND id=$2',
      user.id,
      id,
    );
    if (!rows.length || rows[0].response.userId !== user.id)
      throw new NotFoundException('Personal report not found');
    return this.enrich(rows[0].response);
  }

  async generate(subject: string, dto: CustomerPersonalKundliDto) {
    const user = await this.customer(subject);
    if (dto.consent !== true)
      throw new BadRequestException('Confirm use of your own birth details');
    const language = dto.lang?.trim().toLowerCase() || 'en';
    const params: AstroParams = {
      dob: dto.dob,
      tob: dto.tob,
      lat: dto.lat,
      lon: dto.lon,
      timezone: dto.timezone,
      lang: language,
      name: dto.name.trim(),
      gender: dto.gender.toLowerCase() as 'male' | 'female' | 'other',
      place: dto.birthPlace.trim(),
      userId: user.id,
    };
    try {
      birthParamsToUtc(params);
    } catch {
      throw new BadRequestException('Birth date, time or timezone is invalid');
    }
    if (dto.timezoneName?.trim()) {
      try {
        const resolved = resolveIanaBirthTime(
          params.dob,
          params.tob,
          dto.timezoneName.trim(),
          params.timezone,
        ).offsetHours;
        if (Math.abs(resolved - params.timezone) > 1e-9)
          throw new Error('Offset conflict');
      } catch {
        throw new BadRequestException(
          'Birthplace or historical timezone offset is invalid or ambiguous',
        );
      }
    }
    const preferences = user.UserPreference ?? {
      chartStyle: 'NORTH_INDIAN',
      monthType: 'AMANT',
      darkMode: false,
      hideOuterPlanets: false,
      customCalendar: false,
    };
    const inputKey = generateHash(
      {
        birth: generateKundliHash(params),
        name: params.name,
        gender: params.gender,
        place: params.place,
        lang: language,
        chartStyle: preferences.chartStyle,
        monthType: preferences.monthType,
        hideOuterPlanets: preferences.hideOuterPlanets,
        engine: 'local-vedic-lahiri-whole-sign-v1',
      },
      'customer-personal-unlimited-v1',
    );
    const response = await this.prisma.$transaction(
      async (tx) => {
        // Owner-scoped transaction lock and unique key deduplicate across workers.
        await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '5000ms'");
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${user.id}, 11931))::text`;
        const existing = await tx.$queryRawUnsafe<Row[]>(
          'SELECT id,response,"createdAt" FROM public."CustomerPersonalKundli" WHERE "userId"=$1 AND "inputKey"=$2',
          user.id,
          inputKey,
        );
        if (existing.length) return existing[0].response;
        const [recent] = await tx.$queryRawUnsafe<Array<{ count: number }>>(
          'SELECT count(*)::int AS count FROM public."CustomerPersonalKundli" WHERE "userId"=$1 AND "createdAt">CURRENT_TIMESTAMP-INTERVAL \'1 minute\'',
          user.id,
        );
        if (recent.count >= 5)
          throw new HttpException(
            'Please wait before creating another different Kundli. Existing reports remain available.',
            429,
          );
        const old = await tx.$queryRawUnsafe<
          Array<{ response: PersonalResponse }>
        >(
          'SELECT response FROM public."CustomerFreeKundli" WHERE "userId"=$1',
          user.id,
        );
        const prior = old[0]?.response;
        const p = prior?.profile;
        const canReuse =
          prior?.userId === user.id &&
          prior.report?.provider === 'local-vedic' &&
          p?.dob === params.dob &&
          p.tob === params.tob &&
          p.lat === params.lat &&
          p.lon === params.lon &&
          p.timezone === params.timezone &&
          prior.report.language === language;
        const generated = canReuse
          ? {
              kundli: prior.kundli,
              report: prior.report,
              source: 'owned-legacy-personal',
            }
          : await this.kundli.generateReport(params, language, {
              repository: KundliRepository.forTransaction(tx),
              skipAiAnalysis: true,
              personalCacheOwner: user.id,
            });
        const id = randomUUID();
        const result: PersonalResponse = {
          userId: user.id,
          personalReportId: id,
          profile: {
            profileId: user.userProfile?.id ?? user.id,
            name: params.name ?? dto.name,
            gender: dto.gender,
            birthPlace: params.place ?? dto.birthPlace,
            dob: params.dob,
            tob: params.tob,
            lat: params.lat,
            lon: params.lon,
            timezone: params.timezone,
          },
          kundli: generated.kundli as PersonalResponse['kundli'],
          report: generated.report as unknown as Record<string, unknown>,
          source: generated.source,
          preferences: {
            chartStyle: preferences.chartStyle,
            monthType: preferences.monthType,
            darkMode: preferences.darkMode,
            hideOuterPlanets: preferences.hideOuterPlanets,
            customCalendar: preferences.customCalendar,
          },
        };
        await tx.$executeRawUnsafe(
          'INSERT INTO public."CustomerPersonalKundli"(id,"userId","inputKey",response) VALUES ($1,$2,$3,$4::jsonb)',
          id,
          user.id,
          inputKey,
          JSON.stringify(result),
        );
        return result;
      },
      { maxWait: 5000, timeout: 60000 },
    );
    return this.enrich(response);
  }
}
