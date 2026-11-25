import { GoogleAuth, OAuth2Client } from 'google-auth-library';
import { assertProviderSafety } from './provider-safety';
export interface Publisher {
  get(token: string): Promise<unknown>;
  order(orderId: string): Promise<unknown>;
  consume(product: string, token: string): Promise<void>;
}
export class GooglePublisher implements Publisher {
  private readonly auth: GoogleAuth;
  constructor(
    private readonly enabled: boolean,
    private readonly packageName: string,
    credentials: { client_email: string; private_key: string },
  ) {
    if (!enabled) throw new Error('PLAY_NETWORK_DISABLED');
    assertProviderSafety(process.env, 'play');
    if (packageName !== 'com.astrosoulpath.astro_soul_path')
      throw new Error('PACKAGE_MISMATCH');
    if (
      !credentials.client_email ||
      !credentials.private_key.includes('PRIVATE KEY')
    )
      throw new Error('PLAY_CREDENTIALS_UNAVAILABLE');
    this.auth = new GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/androidpublisher'],
    });
  }
  private async call(path: string, method: 'GET' | 'POST') {
    if (!this.enabled) throw new Error('PLAY_NETWORK_DISABLED');
    try {
      const client = await this.auth.getClient();
      const response = await client.request({
        url:
          'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' +
          this.packageName +
          path,
        method,
        timeout: 10000,
        retry: false,
      });
      return response.data;
    } catch {
      throw new Error('PLAY_PROVIDER_RETRY');
    } // Never forward provider URLs, tokens or diagnostics.
  }
  get(token: string) {
    return this.call(
      '/purchases/productsv2/tokens/' + encodeURIComponent(token),
      'GET',
    );
  }
  order(orderId: string) {
    return this.call('/orders/' + encodeURIComponent(orderId), 'GET');
  }
  async consume(product: string, token: string) {
    await this.call(
      '/purchases/products/' +
        encodeURIComponent(product) +
        '/tokens/' +
        encodeURIComponent(token) +
        ':consume',
      'POST',
    );
  }
}
export class RtdnAuthenticator {
  constructor(
    private readonly enabled: boolean,
    private readonly audience: string,
    private readonly serviceEmail: string,
    private readonly verifier: Pick<
      OAuth2Client,
      'verifyIdToken'
    > = new OAuth2Client(),
  ) {}
  async verify(bearer: string) {
    if (
      !this.enabled ||
      !this.audience.startsWith('https://') ||
      !this.serviceEmail ||
      !bearer.startsWith('Bearer ')
    )
      throw new Error('RTDN_DISABLED_OR_UNAUTHORIZED');
    try {
      const ticket = await this.verifier.verifyIdToken({
        idToken: bearer.slice(7),
        audience: this.audience,
      });
      const p = ticket.getPayload();
      if (
        !p ||
        !['https://accounts.google.com', 'accounts.google.com'].includes(
          p.iss,
        ) ||
        !p.email_verified ||
        p.email !== this.serviceEmail
      )
        throw Error();
    } catch {
      throw new Error('RTDN_UNAUTHORIZED');
    }
  }
}
