import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
  createHmac,
} from 'node:crypto';
export const tokenHash = (token: string) =>
  createHash('sha256').update(token).digest('hex');
export class SecretBox {
  constructor(private readonly key: Buffer) {
    if (key.length !== 32) throw new Error('ENCRYPTION_KEY_REQUIRED');
  }
  seal(value: string, context: string) {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(context));
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
  }
  open(value: string, context: string) {
    try {
      const data = Buffer.from(value, 'base64url'),
        decipher = createDecipheriv(
          'aes-256-gcm',
          this.key,
          data.subarray(0, 12),
        );
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(data.subarray(12, 28));
      return Buffer.concat([
        decipher.update(data.subarray(28)),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new Error('PRIVATE_RESOURCE_UNAVAILABLE');
    }
  }
}
export function accountBinding(userId: string, key: Buffer) {
  if (key.length < 32) throw new Error('BINDING_KEY_REQUIRED');
  return createHmac('sha256', key)
    .update('ASP_PLAY_V1:' + userId)
    .digest('hex');
}
