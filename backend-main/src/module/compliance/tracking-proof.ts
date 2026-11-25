import { createHmac, timingSafeEqual } from 'node:crypto';
export class DeletionTrackingProof {
  constructor(private readonly key: Buffer) {
    if (key.length < 32) throw new Error('TRACKING_KEY_REQUIRED');
  }
  issue(requestId: string, expires: number) {
    const body = Buffer.from(
      JSON.stringify({ scope: 'deletion-status-only', requestId, expires }),
    ).toString('base64url');
    return (
      body +
      '.' +
      createHmac('sha256', this.key).update(body).digest('base64url')
    );
  }
  verify(value: string, now = Date.now()) {
    try {
      if (typeof value !== 'string' || value.length > 2048) throw Error();
      const [body, signature, ...rest] = value.split('.');
      const expected = createHmac('sha256', this.key).update(body).digest();
      const actual = Buffer.from(signature, 'base64url');
      if (
        rest.length ||
        actual.length !== expected.length ||
        !timingSafeEqual(actual, expected)
      )
        throw Error();
      const data = JSON.parse(Buffer.from(body, 'base64url').toString());
      if (
        data.scope !== 'deletion-status-only' ||
        typeof data.requestId !== 'string' ||
        !Number.isSafeInteger(data.expires) ||
        data.expires <= now
      )
        throw Error();
      return data.requestId as string;
    } catch {
      throw new Error('TRACKING_PROOF_INVALID');
    }
  }
}
