import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Injectable,
  Module,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { JWTPayload } from 'jose';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { SupabaseService } from '../../infrastructure/supabase/supabase.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { Public } from '../../common/decorators/public.decorator';
import { UserService } from '../user/user.service';
import { UserModule } from '../user/user.module';
import { prismaSql, Sql } from './database';
import { PlayEngine, PLAY_PRODUCTS, BASE_QUOTES } from './play-engine';
import { GooglePublisher, RtdnAuthenticator } from './play-provider';
import { SecretBox } from './secrets';
import { DeletionStore } from './deletion-store';
import { DeletionTrackingProof } from './tracking-proof';
import { verifiedDeletionOwner } from './deletion-principal';
import { registeredErasureSockets } from './erasure-adapters';
import { assertProviderSafety } from './provider-safety';

function privateKey(name: string) {
  const value = process.env[name] ?? '';
  if (!/^[a-f0-9]{64}$/i.test(value))
    throw new Error('PRIVATE_KEY_UNAVAILABLE');
  return Buffer.from(value, 'hex');
}
@Injectable()
export class ComplianceRuntime {
  readonly db: Sql;
  readonly deletions: DeletionStore;
  private engine?: PlayEngine;
  constructor(
    prisma: PrismaService,
    readonly users: UserService,
    readonly supabase: SupabaseService,
  ) {
    this.db = prismaSql(prisma);
    this.deletions = new DeletionStore(this.db);
  }
  play() {
    if (
      process.env.PLAY_SERVER_BILLING_ENABLED !== 'true' ||
      process.env.PLAY_CATALOGUE_APPROVED !== 'true'
    )
      throw new ServiceUnavailableException('Play billing is disabled');
    if (!this.engine) {
      const markets = (process.env.PLAY_APPROVED_MARKETS ?? '')
        .split(',')
        .filter((v) => /^[A-Z]{2}$/.test(v));
      if (!markets.length)
        throw new ServiceUnavailableException('Play markets are not approved');
      const quotes = JSON.parse(
        process.env.PLAY_APPROVED_PRICE_QUOTES_JSON ?? '{}',
      );
      if (!quotes || Array.isArray(quotes) || typeof quotes !== 'object')
        throw new ServiceUnavailableException('Play pricing is not approved');
      this.engine = new PlayEngine(
        this.db,
        new GooglePublisher(true, 'com.astrosoulpath.astro_soul_path', {
          client_email: process.env.PLAY_SERVICE_ACCOUNT_EMAIL ?? '',
          private_key: (
            process.env.PLAY_SERVICE_ACCOUNT_PRIVATE_KEY ?? ''
          ).replace(/\\n/g, '\n'),
        }),
        new SecretBox(privateKey('COMPLIANCE_ENCRYPTION_KEY')),
        privateKey('PLAY_ACCOUNT_BINDING_KEY'),
        true,
        true,
        markets,
        { ...BASE_QUOTES, ...quotes },
      );
    }
    return this.engine;
  }
  async owner(subject: string | undefined) {
    if (!subject) throw new Error('AUTH_REQUIRED');
    const user = await this.users.getUserWithRelations(subject);
    if (
      !user ||
      !user.isActive ||
      user.isBlocked ||
      !['USER', 'CUSTOMER', 'ASTROLOGER'].includes(user.role?.name ?? '')
    )
      throw new Error('ACCOUNT_NOT_ELIGIBLE');
    return user;
  }
  deletionAuth() {
    if (process.env.ACCOUNT_DELETION_REQUESTS_ENABLED !== 'true')
      throw new ServiceUnavailableException('Deletion requests are disabled');
    assertProviderSafety(process.env, 'firebase');
    const projectId = process.env.FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error('FIREBASE_NOT_CONFIGURED');
    const app =
      getApps().find((value) => value.options.projectId === projectId) ??
      initializeApp(
        {
          projectId,
          credential: cert({
            projectId,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: (process.env.FIREBASE_PRIVATE_KEY ?? '').replace(
              /\\n/g,
              '\n',
            ),
          }),
        },
        'asp-compliance',
      );
    return getAuth(app);
  }
  tracking() {
    return new DeletionTrackingProof(privateKey('DELETION_TRACKING_KEY'));
  }
}
@Controller('payments/play')
export class PlayController {
  constructor(private readonly runtime: ComplianceRuntime) {}
  @Get('catalogue')
  @UseGuards(SupabaseAuthGuard)
  async catalogue(@CurrentUser() caller: JWTPayload) {
    const engine = this.runtime.play(),
      user = await this.runtime.owner(caller.sub);
    return {
      owner: user.id,
      binding: await engine.registerBinding(user.id),
      automaticRenewal: false,
      products: Object.entries(PLAY_PRODUCTS)
        .filter(
          ([, p]) =>
            p.role === 'CUSTOMER' ||
            (user.isAstrologer &&
              user.astrologer?.isApproved &&
              user.astrologer?.isVerified),
        )
        .map(([productId, p]) => ({
          productId,
          ...p,
          quotes: engine.quotes(productId),
        })),
    };
  }
  @Post('verify')
  @HttpCode(200)
  @UseGuards(SupabaseAuthGuard)
  async verify(
    @CurrentUser() caller: JWTPayload,
    @Body() body: { purchaseToken?: unknown },
  ) {
    try {
      const engine = this.runtime.play(),
        user = await this.runtime.owner(caller.sub);
      if (
        !body ||
        typeof body.purchaseToken !== 'string' ||
        Object.keys(body).some((k) => k !== 'purchaseToken')
      )
        throw Error();
      return await engine.verify(user.id, body.purchaseToken);
    } catch {
      throw new BadRequestException(
        'Play verification unavailable; no unverified purchase is granted',
      );
    }
  }
  @Post('cancel')
  @HttpCode(200)
  @UseGuards(SupabaseAuthGuard)
  async cancel(
    @CurrentUser() caller: JWTPayload,
    @Body() body: { productId?: unknown },
  ) {
    try {
      const engine = this.runtime.play(),
        user = await this.runtime.owner(caller.sub);
      if (
        !body ||
        typeof body.productId !== 'string' ||
        !Object.hasOwn(PLAY_PRODUCTS, body.productId)
      )
        throw Error();
      return await engine.cancelRenewal(
        user.id,
        body.productId as keyof typeof PLAY_PRODUCTS,
      );
    } catch {
      throw new BadRequestException('Cancellation could not be verified');
    }
  }
  @Post('rtdn')
  @Public()
  @HttpCode(204)
  async rtdn(
    @Headers('authorization') authorization: string,
    @Body() body: { message?: { data?: string } },
  ) {
    try {
      const verifier = new RtdnAuthenticator(
        process.env.PLAY_RTDN_ENABLED === 'true',
        process.env.PLAY_RTDN_AUDIENCE ?? '',
        process.env.PLAY_RTDN_SERVICE_ACCOUNT_EMAIL ?? '',
      );
      await verifier.verify(authorization);
      const encoded = body?.message?.data;
      if (typeof encoded !== 'string' || encoded.length > 32768) throw Error();
      const event = JSON.parse(Buffer.from(encoded, 'base64').toString());
      if (event.packageName !== 'com.astrosoulpath.astro_soul_path')
        throw Error();
      const token =
        event.oneTimeProductNotification?.purchaseToken ??
        event.voidedPurchaseNotification?.purchaseToken;
      if (typeof token !== 'string' || token.length > 8192) throw Error();
      await this.runtime.play().reconcileNotification(token); // Re-fetch Google state and pre-registered account binding; payload never grants/refunds directly.
    } catch {
      throw new ServiceUnavailableException(
        'Notification verification/reconciliation retry required',
      );
    }
  }
}
@Controller('privacy/account')
export class DeletionRecoveryController {
  constructor(private readonly runtime: ComplianceRuntime) {}
  @Post()
  @Public()
  @HttpCode(200)
  async execute(
    @Body()
    body: {
      operation?: unknown;
      firebaseIdToken?: unknown;
      confirmation?: unknown;
      expectedAccount?: unknown;
      trackingProof?: unknown;
    },
  ) {
    try {
      if (process.env.ACCOUNT_DELETION_REQUESTS_ENABLED !== 'true')
        throw Error();
      if (
        !body ||
        Object.keys(body).some(
          (k) =>
            ![
              'operation',
              'firebaseIdToken',
              'confirmation',
              'expectedAccount',
              'trackingProof',
            ].includes(k),
        )
      )
        throw Error();
      if (body.operation === 'TRACK') {
        const id = this.runtime
          .tracking()
          .verify(String(body.trackingProof ?? ''));
        const [status] = await this.runtime.db.query(
          'SELECT state,stage,due_at,completed_at FROM asp_compliance.deletion_request WHERE id=$1',
          [id],
        );
        return { success: true, status: status ?? null };
      }
      const tracking = this.runtime.tracking(); // Validate private configuration before any durable write or provider revocation.
      const auth = this.runtime.deletionAuth(),
        proof = await verifiedDeletionOwner(
          auth,
          this.runtime.users,
          String(body.firebaseIdToken ?? ''),
        );
      if (body.expectedAccount != null && body.expectedAccount !== proof.userId)
        throw Error();
      if (body.operation === 'STATUS')
        return {
          success: true,
          status: await this.runtime.deletions.status(proof.userId),
        };
      if (body.operation === 'CANCEL') {
        if (body.confirmation !== 'CANCEL DELETION REQUEST') throw Error();
        await this.runtime.deletions.cancelBeforeErasure(proof.userId);
        return { success: true, status: 'CANCELLED' };
      }
      if (
        body.operation !== 'REQUEST' ||
        body.confirmation !== 'DELETE MY ACCOUNT'
      )
        throw Error();
      const days = Number(process.env.DELETION_REQUEST_DEADLINE_DAYS ?? '30');
      if (!Number.isInteger(days) || days < 1 || days > 365) throw Error();
      const identities = await this.runtime.db.query<{
        provider: string;
        providerUserId: string;
      }>(
        'SELECT provider,"providerUserId" FROM public.user_auth_identities WHERE "userId"=$1',
        [proof.userId],
      );
      const [canonical] = await this.runtime.db.query<{ supabaseId: string }>(
        'SELECT "supabaseId" FROM public."User" WHERE id=$1',
        [proof.userId],
      );
      if (!canonical) throw Error();
      const row = await this.runtime.deletions.request(
        proof.userId,
        new Date(Date.now() + days * 86400000),
      ); // Configurable proposal, not a legal approval.
      let revoked = true;
      const firebaseIds = new Set([
        proof.uid,
        ...identities
          .filter((v) => v.provider === 'firebase')
          .map((v) => v.providerUserId),
      ]);
      const subjects = new Set([
        canonical.supabaseId,
        ...identities
          .filter((v) => v.provider === 'supabase')
          .map((v) => v.providerUserId),
      ]);
      const jobs = [...firebaseIds].map((id) => auth.revokeRefreshTokens(id));
      for (const id of subjects)
        if (!id.startsWith('firebase:'))
          jobs.push(this.runtime.supabase.revokeAccountSessions(id));
      const revocations = await Promise.allSettled(jobs);
      if (revocations.some((v) => v.status === 'rejected')) revoked = false;
      try {
        await registeredErasureSockets().disconnect(proof.userId, [
          ...subjects,
        ]);
      } catch {
        revoked = false;
      }
      await this.runtime.db.query(
        'INSERT INTO asp_compliance.deletion_event(request_id,event,stage) VALUES($1,$2,0) RETURNING id',
        [row.id, revoked ? 'SESSIONS_REVOKED' : 'SESSION_REVOCATION_RETRY'],
      );
      return {
        success: true,
        status: row.state === 'COMPLETED' ? 'COMPLETED' : 'REQUESTED',
        requestState: row.state,
        accountAccess: 'DISABLED',
        erasureCompleted: row.state === 'COMPLETED',
        providerSessions: revoked ? 'REVOKED' : 'RETRY_REQUIRED',
        trackingProof: tracking.issue(row.id, Date.now() + days * 86400000),
      };
    } catch {
      throw new BadRequestException(
        'Owner verification or request recovery unavailable',
      );
    }
  }
}
@Module({
  imports: [UserModule],
  providers: [ComplianceRuntime],
  controllers: [PlayController, DeletionRecoveryController],
})
export class ComplianceModule {}
