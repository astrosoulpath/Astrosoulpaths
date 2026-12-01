import type { KundliReport as LocalPersonalReport } from './types/kundli-report.type';
import { withStoredKundliAnalysis } from './kundli-stored-analysis';
import { withCustomerKundliEntitlement } from './customer-kundli-entitlement';
import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

import { AstroParams } from '../../common/types/astro-params.type';
import { resolveIanaBirthTime } from '../../common/utils/iana-birth-time.util';
import { generateHash, generateKundliHash } from '../../common/utlis/hash.util';

import { KundliAiService } from './kundli-ai.service';
import { KundliRepository } from './kundli.repository';
import type { IKundliProvider } from './providers/interfaces/kundli-provider.interface';

import { validateProfessionalKundliReport } from './professional-kundli-report.validator';
@Injectable()
export class KundliService {
  private readonly logger = new Logger(KundliService.name);

  constructor(
    private readonly repo: KundliRepository,
    private readonly kundliAiService: KundliAiService,
    private readonly prisma: PrismaService,
    @Inject('KUNDLI_PROVIDER')
    private readonly kundliProvider: IKundliProvider,
  ) {}

  async findByParams(params: AstroParams) {
    const hash = this.languageCacheHash(params);

    return this.repo.findByHash(hash);
  }

  private languageCacheHash(params: AstroParams) {
    // Kundli.data is one-to-one. Never insert a second language into an
    // existing Kundli, overwrite its report, or change historical saved IDs.
    return generateHash(
      {
        birthHash: generateKundliHash(params),
        lang: params.lang?.trim().toLowerCase() || 'en',
      },
      'kundli-local-language-v1',
    );
  }

  private mapToKundliData(params: AstroParams, hash: string) {
    return {
      dob: params.dob,
      tob: params.tob,
      latitude: params.lat,
      longitude: params.lon,
      timezone: params.timezone,
      hash,
    };
  }

  private isCompleteVedicReport(data: unknown): boolean {
    return validateProfessionalKundliReport(data).valid;
  }

  /**
   * Legacy-cache migration check.
   * A Prokerala report generated before D1 house integration
   * must be recalculated once if displayed planetary houses are missing.
   */
  private hasValidSadeSati(data: unknown): boolean {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return false;
    }

    const report = data as Record<string, any>;

    const extended =
      report.extended &&
      typeof report.extended === 'object' &&
      !Array.isArray(report.extended)
        ? (report.extended as Record<string, any>)
        : {};

    const sadeSati = extended.sadeSati ?? report.sadeSati ?? report.sade_sati;

    if (!sadeSati || typeof sadeSati !== 'object' || Array.isArray(sadeSati)) {
      return false;
    }

    const row = sadeSati as Record<string, any>;

    return (
      typeof row.is_in_sade_sati === 'boolean' &&
      'transit_phase' in row &&
      'description' in row
    );
  }
  private hasValidGemSuggestion(data: unknown): boolean {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return false;
    }

    const report = data as Record<string, any>;
    const gem = report.extended?.gemSuggestion;

    if (!gem || typeof gem !== 'object' || Array.isArray(gem)) {
      return false;
    }

    return (
      typeof gem.gemstone === 'string' &&
      gem.gemstone.trim().length > 0 &&
      typeof gem.planet === 'string' &&
      gem.planet.trim().length > 0 &&
      typeof gem.ascendantSign === 'string' &&
      Number.isInteger(gem.ascendantSignNo) &&
      gem.ascendantSignNo >= 1 &&
      gem.ascendantSignNo <= 12 &&
      gem.calculation === 'lagna-lord-primary-gemstone'
    );
  }
  private hasValidTransit(data: unknown): boolean {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return false;
    }

    const report = data as Record<string, any>;
    const transit = report.transit;

    if (!transit || typeof transit !== 'object' || Array.isArray(transit)) {
      return false;
    }

    const planets = Array.isArray(transit.planets) ? transit.planets : [];

    const requiredPlanets = [
      'Sun',
      'Moon',
      'Mercury',
      'Venus',
      'Mars',
      'Jupiter',
      'Saturn',
      'Rahu',
      'Ketu',
    ];

    return (
      transit.calculation === 'local-astronomy-engine-lahiri-transit' &&
      typeof transit.calculatedAt === 'string' &&
      planets.length === 9 &&
      requiredPlanets.every((name) =>
        planets.some(
          (planet: any) =>
            planet?.name === name && Number.isFinite(planet?.longitude),
        ),
      )
    );
  }
  private hasValidImportantYogas(data: unknown): boolean {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return false;
    }

    const report = data as Record<string, any>;

    const groups = Array.isArray(report.yogas)
      ? report.yogas
      : Array.isArray(report.yoga_details)
        ? report.yoga_details
        : [];

    if (groups.length === 0) {
      return false;
    }

    let validProviderItems = 0;

    for (const rawGroup of groups) {
      if (
        !rawGroup ||
        typeof rawGroup !== 'object' ||
        Array.isArray(rawGroup)
      ) {
        continue;
      }

      const group = rawGroup as Record<string, any>;

      const yogaList = Array.isArray(group.yoga_list)
        ? group.yoga_list
        : Array.isArray(group.yogaList)
          ? group.yogaList
          : [];

      for (const rawYoga of yogaList) {
        if (!rawYoga || typeof rawYoga !== 'object' || Array.isArray(rawYoga)) {
          continue;
        }

        const yoga = rawYoga as Record<string, any>;

        const name = typeof yoga.name === 'string' ? yoga.name.trim() : '';

        const hasYogaState =
          typeof yoga.has_yoga === 'boolean' ||
          typeof yoga.hasYoga === 'boolean';

        if (name.length > 0 && hasYogaState) {
          validProviderItems += 1;
        }
      }
    }

    return validProviderItems > 0;
  }
  private hasValidPlanetaryNakshatras(data: unknown): boolean {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return false;
    }

    const report = data as Record<string, any>;

    const positions = Array.isArray(report.planetaryPositions)
      ? report.planetaryPositions
      : [];

    if (positions.length < 9) {
      return false;
    }

    const normalizeName = (planet: Record<string, any>): string => {
      const value =
        planet?.name ??
        planet?.full_name ??
        planet?.fullName ??
        planet?.vedic_name ??
        planet?.vedicName ??
        '';

      return String(value).trim().toLowerCase();
    };

    const hasNakshatra = (planet: Record<string, any>): boolean => {
      const value =
        planet?.nakshatra ?? planet?.nakshatra_name ?? planet?.nakshatraName;

      return typeof value === 'string' && value.trim().length > 0;
    };

    const required: string[][] = [
      ['sun'],
      ['moon'],
      ['mercury'],
      ['venus'],
      ['mars'],
      ['jupiter'],
      ['saturn'],
      ['rahu'],
      ['ketu'],
    ];

    return required.every((aliases) => {
      const planet = positions.find((item: Record<string, any>) =>
        aliases.includes(normalizeName(item)),
      );

      return !!planet && hasNakshatra(planet);
    });
  }
  private hasValidPlanetaryHouses(data: unknown): boolean {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return false;
    }

    const report = data as Record<string, any>;

    const positions = Array.isArray(report.planetaryPositions)
      ? report.planetaryPositions
      : [];

    if (positions.length < 9) {
      return false;
    }

    const normalizeName = (planet: Record<string, any>): string => {
      const value =
        planet?.name ??
        planet?.full_name ??
        planet?.fullName ??
        planet?.vedic_name ??
        planet?.vedicName ??
        '';

      return String(value).trim().toLowerCase();
    };

    const validHouse = (planet: Record<string, any>): boolean => {
      const value =
        planet?.house ?? planet?.houseNumber ?? planet?.house_number;

      const house = Number(value);

      return Number.isInteger(house) && house >= 1 && house <= 12;
    };

    const required: string[][] = [
      ['sun'],
      ['moon'],
      ['mercury'],
      ['venus'],
      ['mars'],
      ['jupiter'],
      ['saturn'],
      ['rahu'],
      ['ketu'],
    ];

    const coreValid = required.every((aliases) => {
      const planet = positions.find((item: Record<string, any>) =>
        aliases.includes(normalizeName(item)),
      );

      return !!planet && validHouse(planet);
    });

    if (!coreValid) {
      return false;
    }

    const ascendant = positions.find((item: Record<string, any>) => {
      const name = normalizeName(item);
      return name === 'ascendant' || name === 'lagna';
    });

    // If Ascendant is part of this report, it must also contain
    // the real provider house. We do not manufacture House 1 locally.
    return !ascendant || validHouse(ascendant);
  }

  async getOrCreateKundli(params: AstroParams, repository = this.repo, ownedHash?: string) {
    const hash = ownedHash ?? this.languageCacheHash(params);

    if (repository !== this.repo) await repository.lockHash(hash);
    let kundli = await repository.findByHash(hash);

    if (!kundli) {
      this.logger.log(`kundli.create hash=${hash}`);

      try {
        kundli = await repository.createKundli(
          this.mapToKundliData(params, hash),
        );
      } catch (error: unknown) {
        // A simultaneous same-input request may have won the unique-hash race.
        // Recover only when that exact cache row can now be confirmed.
        if (
          !error ||
          typeof error !== 'object' ||
          !('code' in error) ||
          error.code !== 'P2002'
        )
          throw error;
        kundli = await repository.findByHash(hash);
        if (!kundli) throw error;
      }
    }

    return kundli;
  }

  async findKundliData(params: AstroParams, lang: string) {
    const kundli = await this.getOrCreateKundli({ ...params, lang });

    if (!kundli?.id) {
      this.logger.error('Kundli not found during cache lookup');

      throw new NotFoundException('Kundli not found');
    }

    return this.repo.findKundliData(kundli.id, lang);
  }

  async saveKundliData(params: AstroParams, data: any, lang: string) {
    const kundli = await this.getOrCreateKundli({ ...params, lang });

    if (!kundli?.id) {
      this.logger.error('Kundli ID missing during save');

      throw new NotFoundException('Kundli ID not found');
    }

    this.logger.log(`kundli.cache.save kundliId=${kundli.id} lang=${lang}`);

    return this.repo.saveKundliData(kundli.id, lang, data);
  }

  /** Read-only: same identity resolution as generation, no locks, AI or claim writes. */
  async getMyKundliAccess(supabaseUserId: string) {
    const normalizedSupabaseId = supabaseUserId?.trim();
    if (!normalizedSupabaseId) throw new ForbiddenException('Authenticated customer is required');
    const mappedIdentity = await this.prisma.userAuthIdentity.findUnique({
      where: {
        provider_providerUserId: {
          provider: 'supabase',

          providerUserId: normalizedSupabaseId,
        },
      },

      select: {
        userId: true,
      },
    });

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(mappedIdentity?.userId ? [{ id: mappedIdentity.userId }] : []),

          { supabaseId: normalizedSupabaseId },

          { id: normalizedSupabaseId },
        ],
      },

      select: {
        id: true,
        isActive: true,
        isBlocked: true,
        isAstrologer: true,
        userProfile: {
          select: {
            id: true,
            fullName: true,
            gender: true,
            dateOfBirth: true,
            timeOfBirth: true,
            latitude: true,
            longitude: true,
            timezone: true,
            timezoneName: true,
            city: true,
            state: true,
            country: true,
          },
        },
        UserPreference: {
          select: {
            chartStyle: true,
            monthType: true,
            darkMode: true,
            hideOuterPlanets: true,
            customCalendar: true,
          },
        },
      },
    });


    if (!user) throw new NotFoundException('Customer account not found');
    if (!user.isActive || user.isBlocked) throw new ForbiddenException('Customer account is inactive or blocked');
    const existing = await this.prisma.$queryRaw<Array<{ response: unknown }>>`
      SELECT response FROM public."CustomerFreeKundli" WHERE "userId" = ${user.id}`;
    // An immutable canonical claim is ownership evidence. Never infer a free
    // allowance or historical ownership from a globally shared birth-chart hash.
    if (existing.length) return { status: 'EXISTING_REPORT', existing: await this.withStoredPersonalAnalysis(existing[0].response) };
    if (process.env.CUSTOMER_PERSONAL_KUNDLI_ENABLED === 'true') {
      const personal = await this.prisma.$queryRawUnsafe<Array<{ response: unknown }>>('SELECT response FROM public."CustomerPersonalKundli" WHERE "userId"=$1 ORDER BY "createdAt" DESC,id DESC LIMIT 1', user.id);
      if (personal.length) return { status: 'EXISTING_REPORT', existing: await this.withStoredPersonalAnalysis(personal[0].response) };
    }
    const eligible = await this.prisma.$queryRaw<Array<{ eligible: number }>>`
      SELECT 1 AS eligible FROM public."User" u
      CROSS JOIN public."CustomerFreeKundliCutover" policy
      WHERE u.id = ${user.id} AND policy.id = true
      AND (u."createdAt" > policy."cutoverAt" OR EXISTS (
        SELECT 1 FROM public."CustomerFreeKundliEligibility" evidence
        WHERE evidence."userId" = u.id AND evidence.decision = 'VERIFIED_UNUSED'
      ))`;
    return { status: eligible.length ? 'ELIGIBLE' : 'HISTORY_REVIEW_REQUIRED', existing: null };
  }

  private withStoredPersonalAnalysis<T>(response: T): Promise<T> {
    return withStoredKundliAnalysis(response, (kundliId, lang) =>
      this.prisma.kundliData.findUnique({
        where: { kundliId_lang: { kundliId, lang } },
        select: { lang: true, vedic: true },
      }),
    );
  }

  async generateMyKundli(
    supabaseUserId: string,
    lang = 'en',
    overrides: {
      tob?: string;
      lat?: number;
      lon?: number;
      timezone?: number;
      place?: string;
    } = {},
  ) {
    const normalizedSupabaseId = supabaseUserId?.trim();

    if (!normalizedSupabaseId) {
      throw new ForbiddenException('Authenticated customer is required');
    }

    /*


     * Canonical customer identity resolution.


     *


     * UserAuthIdentity is authoritative so Phone OTP, Google,


     * and any other linked Supabase identity resolve to the same User.


     * User.supabaseId is kept as a legacy fallback.


     * Internal User.id is supported for local/dev authentication.


     */

    const mappedIdentity = await this.prisma.userAuthIdentity.findUnique({
      where: {
        provider_providerUserId: {
          provider: 'supabase',

          providerUserId: normalizedSupabaseId,
        },
      },

      select: {
        userId: true,
      },
    });

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(mappedIdentity?.userId ? [{ id: mappedIdentity.userId }] : []),

          { supabaseId: normalizedSupabaseId },

          { id: normalizedSupabaseId },
        ],
      },

      select: {
        id: true,
        isActive: true,
        isBlocked: true,
        isAstrologer: true,
        userProfile: {
          select: {
            id: true,
            fullName: true,
            gender: true,
            dateOfBirth: true,
            timeOfBirth: true,
            latitude: true,
            longitude: true,
            timezone: true,
            timezoneName: true,
            city: true,
            state: true,
            country: true,
          },
        },
        UserPreference: {
          select: {
            chartStyle: true,
            monthType: true,
            darkMode: true,
            hideOuterPlanets: true,
            customCalendar: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Customer account not found');
    }

    if (!user.isActive || user.isBlocked) {
      throw new ForbiddenException('Customer account is inactive or blocked');
    }

    // Reading a website-owned report is not another mobile free generation.
    // A changed/unknown input still follows the unchanged legacy mobile policy.
    if (process.env.CUSTOMER_PERSONAL_KUNDLI_ENABLED === 'true' && user.userProfile?.dateOfBirth) {
      const p = user.userProfile;
      const saved = await this.prisma.$queryRawUnsafe<Array<{ response: unknown }>>(
        `SELECT response FROM public."CustomerPersonalKundli" WHERE "userId"=$1 AND response->'profile'->>'dob'=$2 AND response->'profile'->>'tob'=$3 AND (response->'profile'->>'lat')::float8=$4 AND (response->'profile'->>'lon')::float8=$5 AND (response->'profile'->>'timezone')::float8=$6 ORDER BY "createdAt" DESC,id DESC LIMIT 1`,
        user.id, p.dateOfBirth!.toISOString().split('T')[0], overrides.tob ?? p.timeOfBirth,
        overrides.lat ?? p.latitude, overrides.lon ?? p.longitude, overrides.timezone ?? p.timezone,
      );
      if (saved.length) return this.withStoredPersonalAnalysis(saved[0].response as { userId: string; profile: { profileId: string; name: string; gender: string; birthPlace: string; dob: string; tob: string; lat: number; lon: number; timezone: number }; kundli: Awaited<ReturnType<KundliRepository['createKundli']>>; report: LocalPersonalReport; source: string; preferences: { chartStyle: string; monthType: string; darkMode: boolean; hideOuterPlanets: boolean; customCalendar: boolean } });
    }

    const response = await withCustomerKundliEntitlement(
      this.prisma,
      user.id,
      async (transaction) => {
        // Personal eligibility belongs to the canonical Customer identity, not
        // its additional Astrologer profile. The controller enforces personal
        // context; the shared entitlement transaction preserves HOLDs and the
        // one-free-claim rule across clients. Professional routes keep their
        // separate subscription, approval, consultation and consent guards.
        const profile = user.userProfile;

        const preferences = user.UserPreference ?? {
          chartStyle: 'NORTH_INDIAN',
          monthType: 'AMANT',
          darkMode: false,
          hideOuterPlanets: false,
          customCalendar: false,
        };

        if (!profile) {
          throw new BadRequestException({
            code: 'BIRTH_PROFILE_INCOMPLETE',
            message: 'Complete your birth profile to generate your Kundli',
          });
        }

        const fullName = profile.fullName?.trim();
        const birthDate = profile.dateOfBirth;
        const timeOfBirth = profile.timeOfBirth?.trim();

        if (
          !fullName ||
          !birthDate ||
          !timeOfBirth ||
          profile.latitude == null ||
          profile.longitude == null ||
          profile.timezone == null
        ) {
          throw new BadRequestException({
            code: 'BIRTH_PROFILE_INCOMPLETE',
            message:
              'Name, birth date, birth time and complete birth location are required',
          });
        }

        const normalizedLang = lang?.trim().toLowerCase() || 'en';

        const params: AstroParams = {
          dob: birthDate.toISOString().split('T')[0],
          tob: overrides.tob ?? timeOfBirth,
          lat: overrides.lat ?? profile.latitude,
          lon: overrides.lon ?? profile.longitude,
          timezone: overrides.timezone ?? profile.timezone,
          lang: normalizedLang,
          name: fullName,
          gender: profile.gender.toLowerCase() as 'male' | 'female' | 'other',
          place:
            overrides.place ??
            [profile.city, profile.state, profile.country]
              .filter(Boolean)
              .join(', '),
          userId: user.id,
        };

        if (profile.timezoneName && overrides.timezone === undefined && overrides.lat === undefined && overrides.lon === undefined) {
          try { params.timezone = resolveIanaBirthTime(params.dob, params.tob, profile.timezoneName).offsetHours; }
          catch { throw new BadRequestException('Birth time or IANA timezone is invalid or ambiguous. Confirm the birth location and historical time.'); }
        }
        const generated = await this.generateReport(params, normalizedLang, {
          repository: KundliRepository.forTransaction(transaction),
        });

        return {
          userId: user.id,
          profile: {
            profileId: profile.id,
            name: fullName,
            gender: profile.gender,
            birthPlace: params.place,
            dob: params.dob,
            tob: params.tob,
            lat: params.lat,
            lon: params.lon,
            timezone: params.timezone,
          },
          kundli: generated.kundli,
          report: generated.report,
          source: generated.source,
          preferences: {
            chartStyle: preferences.chartStyle,
            monthType: preferences.monthType,
            darkMode: preferences.darkMode,
            hideOuterPlanets: preferences.hideOuterPlanets,
            customCalendar: preferences.customCalendar,
          },
        };
      },
    );
    return this.withStoredPersonalAnalysis(response);
  }
  async generateReport(
    params: AstroParams,
    lang = 'en',
    options?: {
      forceRefresh?: boolean;
      repository?: KundliRepository;
      skipAiAnalysis?: boolean;
      personalCacheOwner?: string;
    },
  ) {
    const repository = options?.repository ?? this.repo;
    const ownedHash = options?.personalCacheOwner ? generateHash({ owner: options.personalCacheOwner, birthHash: generateKundliHash(params), lang }, 'customer-owned-personal-v1') : undefined;
    const kundli = options?.repository
      ? await this.getOrCreateKundli({ ...params, lang }, repository, ownedHash)
      : await this.getOrCreateKundli({ ...params, lang });

    const cached = await repository.findKundliData(kundli.id, lang);

    /*
     * Cache is trusted only when the same professional validator
     * confirms the required D1/D9 core calculation.
     */
    const cachedReport = cached?.vedic as any;

    /*
     * Customer AI Kundli uses the self-hosted Local Vedic engine as the factual source.
     * Never serve a historical external-provider calculation as the current
     * production Kundli merely because it passes completeness validation.
     */
    const isCurrentLocalVedicCache =
      cachedReport?.provider === 'local-vedic' &&
      this.isCompleteVedicReport(cachedReport) &&
      this.hasValidPlanetaryHouses(cachedReport) &&
      this.hasValidPlanetaryNakshatras(cachedReport) &&
      this.hasValidImportantYogas(cachedReport) &&
      this.hasValidSadeSati(cachedReport) &&
      this.hasValidTransit(cachedReport) &&
      this.hasValidGemSuggestion(cachedReport) &&
      typeof cachedReport?.panchang?.sunrise === 'string' &&
      cachedReport.panchang.sunrise.trim().length > 0 &&
      typeof cachedReport?.panchang?.sunset === 'string' &&
      cachedReport.panchang.sunset.trim().length > 0;

    if (!options?.forceRefresh && isCurrentLocalVedicCache) {
      this.logger.log(`kundli.cache.hit kundliId=${kundli.id} lang=${lang}`);

      const report = cached?.vedic as any;

      /*
       * AI interpretation is enrichment only.
       * It never replaces astrology calculations.
       */
      const cachedCustomerPredictionText = [
        report.analysis?.character,
        report.analysis?.career,
        report.analysis?.finance,
        report.analysis?.marriage,
        report.analysis?.health,
      ]
        .map((value) => {
          try {
            return JSON.stringify(value ?? '');
          } catch {
            return '';
          }
        })
        .join(' ');

      const cachedAnalysisUsesTechnicalJargon =
        /\b(?:\d{1,2}(?:st|nd|rd|th)[-\s]+house|ascendant|lagna|nakshatra|mahadasha|antardasha|budha-aditya\s+yoga)\b/i.test(
          cachedCustomerPredictionText,
        );

      const needsAiAnalysis =
        cachedAnalysisUsesTechnicalJargon ||
        !report.analysis?.character ||
        !report.analysis?.career ||
        !report.analysis?.finance ||
        !report.analysis?.marriage ||
        !report.analysis?.health ||
        !Array.isArray(report.analysis?.remedies) ||
        report.analysis.remedies.length === 0 ||
        !report.analysis?.d1Explanation ||
        !report.analysis?.d9Explanation;

      if (needsAiAnalysis && !options?.skipAiAnalysis) {
        try {
          const aiAnalysis =
            await this.kundliAiService.generateAnalysis(report, lang);

          report.analysis = {
            ...(report.analysis ?? {}),
            ...aiAnalysis,
          };

          await repository.saveKundliData(kundli.id, lang, {
            vedic: report,
          });

          this.logger.log(
            `kundli.ai.cache.enriched kundliId=${kundli.id} lang=${lang}`,
          );
        } catch (error: unknown) {
          const message =
            error instanceof Error ? error.message : 'Unknown AI error';

          this.logger.warn(
            `kundli.ai.cache.unavailable kundliId=${kundli.id} lang=${lang} message=${message}`,
          );
        }
      }

      return {
        kundli,
        report,
        source: 'cache' as const,
      };
    }

    this.logger.log(`kundli.cache.miss kundliId=${kundli.id} lang=${lang}`);

    /*
     * CALCULATION SOURCE
     *
     * Real Vedic provider calculation happens first.
     */
    const report = await this.kundliProvider.generate(params, lang);

    /*
     * Strict professional validation.
     *
     * Required Phase-1:
     * - D1 Birth Chart
     * - D9 Navamsa
     * - planets
     * - Dasha
     * - Panchang
     * - Yoga/Dosha
     * - Shadbala
     * - Ashtakavarga
     */
    const providerValidation = validateProfessionalKundliReport(report);

    if (!providerValidation.valid) {
      this.logger.error(
        `kundli.provider.incomplete kundliId=${kundli.id} lang=${lang} missing=${providerValidation.missingSections.join(',')}`,
      );

      throw new BadGatewayException({
        success: false,
        code: 'KUNDLI_REQUIRED_DATA_INCOMPLETE',
        message:
          'Professional Kundli calculation is incomplete. Please try again when the astrology calculation service is available.',
        missingSections: providerValidation.missingSections,
        advancedMissingSections: providerValidation.advancedMissingSections,
        completenessPercent: providerValidation.corePercent,
      });
    }

    /*
     * CRITICAL:
     *
     * Save verified calculation BEFORE AI.
     *
     * If OpenAI/AI interpretation fails, the real paid astrology
     * calculation stays in DB and does not require another
     * provider API call.
     */
    await repository.saveKundliData(kundli.id, lang, {
      vedic: report,
    });

    this.logger.log(
      `kundli.provider.calculation.preserved kundliId=${kundli.id} lang=${lang}`,
    );

    /*
     * AI is interpretation only.
     * Never fabricate missing astrology values.
     */
    if (!options?.skipAiAnalysis) {
    try {
      const aiAnalysis = await this.kundliAiService.generateAnalysis(report, lang);

      report.analysis = {
        ...(report.analysis ?? {}),
        ...aiAnalysis,
      };

      await repository.saveKundliData(kundli.id, lang, {
        vedic: report,
      });

      this.logger.log(
        `kundli.ai.provider.enriched kundliId=${kundli.id} lang=${lang}`,
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unknown AI error';

      this.logger.warn(
        `kundli.ai.provider.unavailable kundliId=${kundli.id} lang=${lang} message=${message}`,
      );
    }

    }

    if (providerValidation.advancedMissingSections.length > 0) {
      this.logger.warn(
        `kundli.advanced_vargas.partial kundliId=${kundli.id} missing=${providerValidation.advancedMissingSections.join(',')}`,
      );
    }

    this.logger.log(
      `kundli.generation.completed kundliId=${kundli.id} lang=${lang}`,
    );

    return {
      kundli,
      report,
      source: 'provider' as const,
    };
  }

  async askMyKundliCategory(
    supabaseUserId: string,
    category: string,
    question: string,
    lang = 'en',
  ) {
    /*
     * Reuse the exact same authenticated customer Kundli pipeline.
     * No client supplied DOB / time / latitude / longitude is trusted here.
     */
    const result = await this.generateMyKundli(supabaseUserId, lang);

    const aiResponse = await this.kundliAiService.generateCategoryAnswer(
      result.report,
      category,
      question,
    );

    return {
      ...aiResponse,
      kundliId: result.kundli.id,
      source: 'LOCAL_VEDIC_KUNDLI',
    };
  }
}
